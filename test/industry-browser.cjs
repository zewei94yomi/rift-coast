// Optional end-to-end production regression. Uses the live HUD and battlefield
// exclusively. Same Playwright / CHANNEL / BROWSER options as test/browser.cjs.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const path=require('node:path')
const {chromium,webkit}=require('playwright')

async function verify(browser,url,faction,touch) {
  const viewport=touch?{width:844,height:390}:{width:1366,height:768}
  const page=await browser.newPage({viewport,isMobile:touch,hasTouch:touch})
  const errors=[]
  page.setDefaultTimeout(15_000)
  page.on('pageerror',error=>errors.push(error))
  const selector=(action,value)=>'[data-act="'+action+'"]'+(value?'[data-value="'+value+'"]':'')
  const press=(action,value)=>page.locator(selector(action,value)+':visible').first()[touch?'tap':'click']()
  const shown=selector=>page.locator(selector).waitFor({state:'visible'})
  const read=selector=>page.locator(selector).textContent()
  const tab=async key=>{
    await press('tab',key)
    await shown('#catalog[data-tab="'+key+'"]')
  }
  const credits=async()=>Number((await read('#money')).replaceAll(',',''))
  const screenshot=async name=>{
    if(process.env.PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PREVIEW_DIR,faction+'-'+name+'.png')})
  }
  const checkSweep=async type=>{
    const sel='#catalog [data-value="'+type+'"] .sweep'
    await shown(sel)
    const start=await page.locator(sel).evaluate(el=>({
      background:getComputedStyle(el).backgroundImage,
      angle:parseFloat(el.style.getPropertyValue('--angle'))
    }))
    assert.match(start.background,/conic-gradient/)
    await page.waitForFunction(({sel,angle})=>{
      const el=document.querySelector(sel)
      const next=parseFloat(el?.style.getPropertyValue('--angle'))
      return el&&!el.hidden&&next>angle&&next<360
    },{sel,angle:start.angle})
  }
  try{
    await page.goto(url)
    await press('settings')
    await press('speed','2.0')
    await press('back')
    await press('solo')
    await press('seed',5)
    await press('faction',faction)
    await press('level','easy')
    await press('deploy')
    await shown('#catalog [data-value="barracks"]')
    assert.equal(await page.locator('#tabs button').count(),5)
    const red=faction==='soviet'
    assert.equal(await page.locator('#match').getAttribute('data-faction'),faction)
    assert.equal(await read('#faction'),red?'苏联':'盟军')
    const {width:w,height:h}=await page.locator('#view').boundingBox()
    const z=Math.max(.51,Math.min(1.48,w/965,h/680))
    async function build(type,dx,dy,grid) {
      await press('produce',type)
      await checkSweep(type)
      await shown('#line-build.ready')
      await press('queue','build')
      const x=Math.round(w/2+dx*z),y=Math.round(h/2+dy*z)
      if(touch){
        await page.touchscreen.tap(x,y)
        await press('confirm')
      }else await page.mouse.click(x,y)
      await page.waitForFunction(expected=>document.querySelector('#power').textContent===expected,grid)
    }
    // The screen coordinates are relative to the opening camera on map 1.
    await build('barracks',-220,157,red?'65/185':'55/155')
    await build('factory',140,197,red?'125/185':'110/155')
    await build('barracks',-60,197,red?'150/185':'130/155')
    await build('power',-380,117,red?'150/335':'130/275')
    await build('factory',340,137,red?'210/335':'185/275')
    await press('pause')
    await press('settings')
    await press('speed','0.75')
    await press('back')
    await press('back')
    await tab('defense')
    await press('produce','turret')
    await tab('vehicle')
    await press('produce','tank')
    await press('produce','scout')
    await checkSweep('tank')
    assert.equal(await read('#catalog [data-value="scout"] .sweep'),'排队')
    await tab('unit')
    await press('produce','rocket')
    await checkSweep('rocket')
    for (const line of ['unit','vehicle']){
      assert.equal(await read('#line-'+line+' em'),'1.5×')
      assert.ok(await page.locator('#line-'+line+' em').isVisible())
    }
    assert.equal(await page.locator('#tabs .pending').count(),3)
    assert.match(await read('#line-unit b'),red?/火箭兵/:/导弹兵/)
    assert.match(await read('#line-vehicle b'),red?/重坦/:/主战坦克/)
    const progress=()=>page.locator('#queues .line:not(.empty) button span').evaluateAll(list=>list.map(e=>parseInt(e.textContent)))
    const before=await progress()
    assert.equal(before.length,3)
    assert.ok(before.every(q=>q>0&&q<100))
    await press('queue','vehicle')
    await checkSweep('tank')
    await page.waitForFunction(start=>[...document.querySelectorAll('#queues .line:not(.empty) button span')]
      .every((e,n)=>parseInt(e.textContent)>start[n]),before)
    await page.waitForFunction(()=>parseFloat(document.querySelector('[data-value="tank"] .sweep').style.getPropertyValue('--angle'))>=100)
    await screenshot('industry')
    const built=await credits()
    await press('cancel','defense')
    await page.locator('#line-defense.empty[hidden]').waitFor({state:'attached'})
    // Harvesters can also unload while a cancellation is in flight.
    assert.ok(await credits()>=built+500)
    await page.locator('#line-unit.empty[hidden]').waitFor({state:'attached'})
    await page.waitForSelector('#line-vehicle b',{state:'visible'})
    await page.waitForFunction(()=>/侦察车|机炮车/.test(document.querySelector('#line-vehicle b').textContent))
    const vehicles=await credits()
    await press('cancel','vehicle')
    await page.locator('#line-vehicle.empty[hidden]').waitFor({state:'attached'})
    assert.ok(await credits()>=vehicles+(red?395:360))
    assert.equal(await page.locator('#catalog .sweep:visible').count(),0)
    assert.equal(await page.locator('#tabs .pending').count(),0)
    assert.deepEqual(errors,[])
    console.log('OK',faction,touch?'touch':'mouse','5 tabs, 3 concurrent lines, 1.5×, radial sweeps, production and refunds')
  }catch(error){
    await screenshot('failure')
    console.error(faction,'power',await read('#power'),'queues',await read('#queues'),'toast',await read('#toast'),errors)
    throw error
  }finally{
    await page.close()
  }
}

async function run(){
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    const url='http://127.0.0.1:'+server.address().port+'/'
    const results=await Promise.allSettled([verify(browser,url,'allies',false),verify(browser,url,'soviet',true)])
    for(const result of results)if(result.status==='rejected')throw result.reason
  }finally{
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
