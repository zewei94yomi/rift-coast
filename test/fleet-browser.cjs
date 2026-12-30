// Optional full-playthrough smoke test using only HUD actions and battlefield
// coordinates. The isolated room server never touches the live game process.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const path=require('node:path')
const {chromium,webkit}=require('playwright')

async function verify(browser,url,touch) {
  const faction=touch?'soviet':'allies'
  const page=await browser.newPage({
    viewport:touch?{width:844,height:390}:{width:1366,height:768},
    hasTouch:touch,isMobile:touch
  })
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',error=>errors.push(error))
  const press=(act,value)=>page.locator('[data-act="'+act+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const visible=selector=>page.locator(selector).waitFor({state:'visible'})
  const read=selector=>page.locator(selector).textContent()
  const expectText=(selector,value)=>page.waitForFunction(({selector,value})=>document.querySelector(selector)?.textContent===value,{selector,value})
  const shot=async name=>{
    if(process.env.PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PREVIEW_DIR,faction+'-'+name+'.png')})
  }
  // The HUD clock is in simulation seconds. Both speed changes and actual
  // rendering performance can make wall-time waits unreliable.
  const clock=()=>read('#clock').then(t=>t.split(':').reduce((s,n)=>60*s+Number(n),0))
  const elapsed=async n=>{
    const end=await clock()+n
    await page.waitForFunction(end=>document.querySelector('#clock').textContent.split(':').reduce((s,n)=>60*s+Number(n),0)>=end,end)
  }
  try{
    await page.goto(url)
    await press('settings')
    await press('speed','2.0')
    await press('back')
    await press('solo')
    await press('seed',4)
    await press('faction',faction)
    await press('level','easy')
    await page.locator('#soloRelay').check();await press('deploy')
    await visible('#catalog [data-value=shipyard]')
    const {width:w,height:h}=await page.locator('#view').boundingBox()
    const z=Math.max(.51,Math.min(1.48,w/965,h/680))
    const field=async (dx,dy,order=false)=>{
      const x=Math.round(w/2+dx*z),y=Math.round(h/2+dy*z)
      assert.equal(await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.id,[x,y]),'view','battlefield hit at '+[x,y])
      if(touch)await page.touchscreen.tap(x,y)
      else await page.mouse.click(x,y,{button:order?'right':'left'})
    }
    async function build(type,grid,dx,dy) {
      await press('produce',type)
      await visible('#line-build.ready')
      await press('queue','build')
      await visible('#placement')
      if(type==='shipyard'){
        assert.match(await read('#placement'),/船坞/)
        await shot('harbour-preview')
        if(touch)await press('confirm')
        else await page.keyboard.press('Enter')
      }else{
        await field(dx,dy)
        if(touch)await press('confirm')
      }
      await expectText('#power',grid)
    }
    await build('shipyard',touch?'80/185':'70/155')
    await page.locator('#line-navy.empty[hidden]').waitFor({state:'attached'})
    await press('tab','navy')
    await press('produce','destroyer')
    await visible('#line-navy:not(.empty)')
    await press('produce','cutter')
    await press('dockyard')
    assert.match(await read('#orders'),/船坞/)
    await expectText('#pop','8/90')
    // The nearest valid yard at the start of map 4 is (17.5,48.5).
    // The first ship exits the northern berth at (17.5,46.5).
    await field(80,-52)
    const vessel=touch?'导弹舰':'驱逐舰'
    assert.match(await read('#orders'),new RegExp(vessel))
    await field(200,20,true)
    await press('close')
    await expectText('#pop','9/90')
    // Pick the first ship again at (20.5,46.5), clear of the new cutter.
    await field(200,8)
    assert.match(await read('#orders'),new RegExp(vessel))
    await shot('fleet')
    await press('close')
    await press('base')
    await press('tab','build')
    await build('barracks',touch?'105/185':'90/155',-220,157)
    await build('factory',touch?'165/185':'145/155',140,197)
    await press('tab','vehicle')
    // Keep medium opening funds. Slower deliveries can leave the commander
    // short after buying two ships and a factory. Wait for real deposits.
    const enough=()=>Number(document.getElementById('money').textContent.replace(/[^0-9]/g,''))>=5000
    await page.waitForFunction(enough,null,{timeout:95000})
    await press('produce','mcv')
    await visible('#line-vehicle:not(.empty)')
    await page.locator('#line-vehicle.empty[hidden]').waitFor({state:'attached'})
    // Factory at (20.5,56.5) exits onto (22.5,54.5).
    await field(300,185)
    assert.match(await read('#orders'),/基地车/)
    await press('beacon')
    // Target (25.5,35.5) on the opposite bank, west of the bridge.
    await field(-400,-220,true)
    await elapsed(13)
    await press('close')
    await field(-400,-232)
    assert.match(await read('#orders'),/基地车.*可展开/)
    await press('close')
    await press('base')
    if(touch)await press('locateMCV')
    else await page.keyboard.press('h')
    await visible('#orders .can-expand')
    assert.match(await read('#orders'),/基地车.*可展开/)
    await page.waitForTimeout(300)
    await shot('mcv')
    if(touch)await press('expand')
    else await page.keyboard.press('h')
    await expectText('#power',touch?'165/220':'145/190')
    await visible('#catalog[data-tab=build]')
    await page.locator('#findMCV').waitFor({state:'hidden'})
    await shot('expansion')
    await field(0,-35)
    assert.match(await read('#orders'),/指挥中心|指挥所/)
    assert.deepEqual(errors,[])
    console.log('OK',faction,touch?'touch':'mouse','automatic yard site, destroyer sortie, cutter, amphibious MCV crossing, locator and second HQ')
  }catch(error){
    await shot('fleet-failure')
    console.error(faction,'clock',await read('#clock'),'power',await read('#power'),'orders',await read('#orders'),'toast',await read('#toast'),errors)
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
    const results=await Promise.allSettled([verify(browser,url,false),verify(browser,url,true)])
    for(const result of results)if(result.status==='rejected')throw result.reason
  }finally{
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
