// Render the actual battlefield. Playwright exposes state only in the test response.
const {once}=require('node:events')
const assert=require('node:assert/strict')
const path=require('node:path')
const {chromium,webkit}=require('playwright')
async function inspect(browser,url,width,height,padding,country,formation){
 const touch=width<=1024
 const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
 const errors=[]
 p.setDefaultTimeout(6000)
 p.on('pageerror',e=>errors.push(e.message))
 await p.route('**/app.js',async route=>{
   const response=await route.fetch()
   await route.fulfill({response,body:await response.text()+'\nwindow.battleView=()=>battle;'})
 })
 const press=(a,v)=>p.locator('[data-act="'+a+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first()[touch?'tap':'click']()
 const shot=async suffix=>{
   if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+suffix+'.png')})
 }
 try{
  await p.goto(url)
  await p.evaluate(n=>{
    for(const side of ['left','right'])document.documentElement.style.setProperty('--'+side,n+'px')
    document.documentElement.style.setProperty('--bottom',n?'21px':'0px')
  },padding)
  await press('settings')
  assert.equal(await p.locator('#edgeSpeed').inputValue(),'2.5')
  assert.equal(await p.locator('[data-act=speed].active').getAttribute('data-value'),'1.5')
  await press('back')
  await press('solo')
  await press('faction',country==='cuba'?'soviet':'allies')
  await press('country',country)
  await press('formation',formation)
  await press('deploy')
  await p.waitForSelector('#situation')
  if(touch)await press('situation')
  else await p.keyboard.press('F2')
  const rows=p.locator('#report-seats .commander-row')
  assert.equal(await rows.count(),formation==='1v8'?9:4)
  assert.equal(await p.locator('#report-seats .hostile').count(),formation==='1v8'?8:2)
  assert.match(await rows.first().innerText(),country==='cuba'?/古巴/:/英国/)
  assert.equal(await p.locator('#dialog').evaluate(d=>d.scrollWidth-d.clientWidth),0)
  await shot('report')
  await press('back')
  assert.equal(await p.locator('#queues:visible').count(),0)
  assert.equal(await p.locator('#batch:visible').count(),0)
  const edge=await p.locator('.bank').evaluate(el=>innerWidth-el.getBoundingClientRect().right)
  assert.ok(edge<=7,'dock right gap '+edge)
  await press('produce','power')
  await p.waitForSelector('[data-value=barracks].waiting')
  assert.equal(await p.locator('#catalog button.waiting').count(),7)
  await press('produce','barracks')
  assert.equal(await p.locator('#catalog [data-value=barracks] .sweep').textContent(),'排队')
  await shot('production')
  await p.evaluate(async()=>{
    const b=window.battleView(),{step}=await import('./sim.js')
    for(let i=0;i<180;i++)step(b.g)
    b.hud()
  })
  await p.waitForSelector('#line-build.ready')
  assert.ok(await p.locator('#tabs .complete').count())
  assert.ok(await p.locator('#catalog [data-value=power].ready').count())
  await shot('ready')
  await press('tab','unit')
  assert.equal(await p.locator('#batch').count(),0)
  const art=await p.locator('.elite-portrait').evaluateAll(list=>list.map(el=>[getComputedStyle(el).backgroundImage,getComputedStyle(el).backgroundPosition]))
  assert.equal(art.length,2)
  assert.equal(new Set(art.map(a=>a[1])).size,2)
  assert.ok(art.every(a=>a[0].includes('corps.webp')))
  await p.evaluate(async()=>{
    const b=window.battleView(),{spawn}=await import('./sim.js'),{stopRadio}=await import('./audio.js')
    stopRadio()
    const base=b.mine.find(e=>e.type==='hq')
    spawn(b.g,0,'barracks',base.x+6,base.y+2)
    spawn(b.g,0,'factory',base.x+7,base.y-2)
    spawn(b.g,0,'radar',base.x-2,base.y+7)
    const man=spawn(b.g,0,'engineer',base.x+4,base.y+1)
    b.choose([man]);b.hud()
  })
  await p.waitForSelector('#radio:not([hidden])')
  assert.match(await p.locator('#radio strong').textContent(),/工程师/)
  await shot('engineer')
  if(touch){
    const start=await p.locator('#catalog [data-value=rocket]').boundingBox()
    const x=start.x+start.width*.7,y=start.y+start.height*.5
    if(process.env.BROWSER!=='webkit'){
      const c=await p.context().newCDPSession(p)
      const drag=(type,x)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{id:7,x,y}]:[]})
      await drag('touchStart',x);await drag('touchMove',x-30)
      await drag('touchMove',x-59);await drag('touchEnd')
    }else{
      await p.locator('#catalog [data-value=rocket]').evaluate((el,{x,y})=>{
        el.setPointerCapture=()=>{}
        for(const [type,dx] of [['pointerdown',0],['pointermove',-32],['pointerup',-62]]){
          el.dispatchEvent(new PointerEvent(type,{clientX:x+dx,clientY:y,bubbles:true,button:0,pointerId:101,pointerType:'touch',isPrimary:true}))
        }
      },{x,y})
    }
    await p.waitForSelector('#catalog[data-tab=vehicle]')
    assert.equal(await p.evaluate(()=>window.battleView().me.unitQueue.length),0)
  }
  const issued=await p.evaluate(async touch=>{
    const b=window.battleView(),w=b.world,{spawn}=await import('./sim.js')
    const tank=b.mine.find(e=>e.type==='tank')
    b.choose([tank]);b.order({x:tank.x+6,y:tank.y})
    const enemy=spawn(b.g,b.g.teams.findIndex(t=>t!==b.side),'scout',tank.x+2,tank.y)
    const out=[],issue=b.issue.bind(b)
    b.issue=c=>{out.push(c);return issue(c)}
    const canvas=document.querySelector('#view')
    const oldCapture=canvas.setPointerCapture
    canvas.setPointerCapture=()=>{}
    for(const mode of [null,'attackMove']){
      b.mode=mode
      const marker={...enemy},pt=w.to(marker)
      w.drawn=[marker]
      const send=type=>canvas.dispatchEvent(new PointerEvent(type,{clientX:pt.x,clientY:pt.y-12*w.zoom,button:touch||mode?0:2,pointerId:99,pointerType:touch?'touch':'mouse'}))
      send('pointerdown');marker.x+=4;send('pointerup')
    }
    canvas.setPointerCapture=oldCapture
    return out.map(c=>[c.kind,c.target===enemy.id])
  },touch)
  assert.deepEqual(issued,[['attack',true],['attack',true]])
  assert.deepEqual(errors,[])
  console.log('PASS',width,height,'gap',edge,'report, ready, grey queue, voice, moving target')
 }catch(e){console.error(errors);await shot('failed');throw e}
 finally{await p.close()}
}
;(async()=>{
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 let browser
 try{
   browser=await (process.env.BROWSER==='webkit'?webkit:chromium).launch({headless:true,channel:process.env.CHANNEL})
   for(const row of [[1366,768,0,'uk','1v8'],[874,402,64,'uk','2v2'],[568,320,0,'cuba','1v8'],[1024,768,0,'cuba','2v2']])
     await inspect(browser,'http://127.0.0.1:'+server.address().port+'/',...row)
 }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
