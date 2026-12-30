// Optional end-to-end checks, isolated from the live LAN server.
const assert = require('node:assert/strict')
const {once} = require('node:events')
const {setTimeout: wait} = require('node:timers/promises')
const {chromium, webkit} = require('playwright')

// Playwright's touchscreen.tap is single-touch. Send real two-contact input
// through Chromium, then verify picking at the new scale using fixed buildings.
async function verifyPinch(page, press, at) {
  const cdp=await page.context().newCDPSession(page)
  const [x,y]=at(0,0)
  const send=(type,span)=>cdp.send('Input.dispatchTouchEvent',{
    type,touchPoints:span ? [{id:1,x:x-span,y},{id:2,x:x+span,y}] : []
  })
  async function pinch(from,to) {
    await send('touchStart',from)
    for(let i=1;i<=8;i++)await send('touchMove',from+(to-from)*i/8)
    await send('touchEnd')
  }
  try {
    await press('base')
    await pinch(64,112)
    await page.touchscreen.tap(...at(-220*1.75,-120*1.75))
    assert.match(await page.locator('#orders').textContent(),/矿厂/)
    await pinch(112,64)
    assert.match(await page.locator('#orders').textContent(),/矿厂/,'lifting two fingers must not issue a tap')
    await page.touchscreen.tap(...at(-340,-15))
    assert.match(await page.locator('#orders').textContent(),/电站/)
    const swipe=(type,x)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{id:1,x,y}]:[]})
    await swipe('touchStart',x)
    for(let i=1;i<=6;i++)await swipe('touchMove',x+15*i)
    await swipe('touchEnd')
    assert.match(await page.locator('#orders').textContent(),/电站/,'swipe must retain selection')
    await press('base')
    console.log('OK touch · pinch zoom, unit picking, pan and selection retained')
  }finally{
    await cdp.detach()
  }
}

async function verifySupport(page,touch,press,at) {
  const placement=page.locator('#placement')
  const energy=async()=>Number(await page.locator('#energy').textContent())
  const cost=touch?60:80
  await page.waitForFunction(()=>document.querySelector('#beacon small').textContent==='加速')
  const kind=touch?'drop':'barrage'
  await press('support',kind)
  assert.equal(await placement.isVisible(),false,'a call before recharge must not activate placement')
  // Run real simulation ticks instead of waiting well over a minute on the
  // clock. Let the final seconds, placement and reinforcement run in real time.
  const wait=await page.evaluate(async ({kind,cost})=>{
    const {step}=await import('./sim.js')
    const b=window.matchView(),g=b.g
    b.hud()
    const button=document.querySelector('#support [data-value="'+kind+'"]')
    const timer=button.querySelector('small').textContent,boosted=button.classList.contains('boosted')
    const remaining=Math.ceil((cost-b.me.charge)/.4-1e-8)
    for(let i=0;i<(remaining-4)*20&&g.winner===null;i++)step(g)
    b.hud()
    return {timer,remaining,boosted,charge:b.me.charge}
  },{kind,cost})
  assert.equal(wait.timer,wait.remaining+'秒')
  assert.ok(wait.boosted)
  assert.ok(wait.remaining>60&&wait.charge<cost,'relay bonus must not bypass the longer recharge')
  await page.waitForFunction(n=>Number(document.querySelector('#energy').textContent)>=n,cost)
  const before=touch?await page.evaluate(()=>window.matchView().mine.map(e=>e.id)):null
  if(touch){
    await press('support','drop')
    assert.match(await placement.textContent(),/装甲空投/)
    await page.touchscreen.tap(...at(-100,57)) // HQ blocks landing.
    await press('confirm')
    assert.ok(await placement.isVisible())
    assert.ok(await energy()>=cost,'blocked landing must not spend support energy')
    await press('beacon')
    await page.touchscreen.tap(...at(0,0))
    await placement.locator('[data-act=confirm]').waitFor()
    assert.ok(await energy()>=cost,'preview must not spend support energy')
    await press('confirm')
  }else{
    await page.keyboard.press('r')
    await page.keyboard.press('z')
    await placement.waitFor()
    assert.match(await placement.textContent(),/装甲空投/)
    await page.keyboard.press('Escape')
    await placement.waitFor({state:'hidden'})
    assert.ok(await energy()>=cost,'cancelling a drop must not spend support energy')
    await page.keyboard.press('c')
    await placement.waitFor()
    assert.match(await placement.textContent(),/弹幕打击/)
    await page.mouse.click(...at(0,0))
  }
  await placement.waitFor({state:'hidden'})
  await page.waitForFunction(n=>Number(document.querySelector('#energy').textContent)<n,cost)
  assert.ok(await energy()<10,'the full cost must come out of the shared reserve')
  for(const action of ['drop','barrage']){
    const timer=page.locator('#support [data-value="'+action+'"] small')
    assert.ok(parseInt(await timer.textContent())>120,'both abilities need a fresh charge')
  }
  if(touch){
    // Fighting at the relay can now cause losses before the first call.
    // Check the actual reinforcements, independent of survivors.
    await page.waitForFunction(ids=>window.matchView().mine.filter(e=>!ids.includes(e.id)).length===3,before)
    const arrived=await page.evaluate(async ids=>{
      const {population}=await import('./sim.js'),b=window.matchView()
      b.hud()
      return {types:b.mine.filter(e=>!ids.includes(e.id)).map(e=>e.type).sort(),
        shown:document.querySelector('#pop').textContent,total:population(b.g,b.player)}
    },before)
    assert.deepEqual(arrived.types,['rifle','rifle','tank'])
    assert.equal(arrived.shown,arrived.total+'/90')
  }
  console.log('OK relay capture ·',touch?'touch drop preview, confirmation, reinforcements':'R, Z, cancel, C, mouse barrage')
}

async function verify(browser, base, touch, width, height, seed) {
  const page = await browser.newPage({viewport:{width,height}, isMobile:touch, hasTouch:touch})
  const errors = []
  page.setDefaultTimeout(15_000)
  page.on('pageerror', e=>errors.push(e))
  const ui = (action,value) => page.locator(`[data-act="${action}"]${value?'[data-value="'+value+'"]':''}:visible`).first()
  const press = async (action,value)=> ui(action,value)[touch?'tap':'click']()
  // Compact layouts hide the text beside the action icons.
  const orders = ()=>page.locator('#orders').textContent()

  await page.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.matchView=()=>battle;'})
  })
  await page.goto(base)
  await press('full')
  await page.waitForFunction(()=>document.fullscreenElement || document.webkitFullscreenElement || document.querySelector('#dialog').dataset.screen==='fullscreen')
  if(browser.browserType()===chromium)assert.ok(await page.evaluate(()=>!!document.fullscreenElement))
  if (await page.locator('#dialog').isVisible()) await press('back')
  else { await press('full'); await page.waitForFunction(()=>!document.fullscreenElement&&!document.webkitFullscreenElement) }
  await press('settings')
  await press('speed','2.0')
  await press('back')
  await press('solo')
  await press('seed',seed)
  await press('level','easy')
  if(touch)await press('rules','control')
  else await page.locator('#soloRelay').check()
  await press('deploy')
  // The terrain loading indicator precedes the match HUD.
  await page.waitForSelector('#match #catalog button:visible')
  assert.equal(await page.locator('#control').isVisible(),touch)
  const opening=await page.evaluate(()=>{
    const b=window.matchView()
    b.hud()
    return {time:b.g.time,charge:b.me.charge,timers:['drop','barrage'].map(kind=>
      document.querySelector('#support [data-value="'+kind+'"] small').textContent)}
  })
  assert.ok(Math.abs(opening.charge-20-opening.time/3)<1e-6)
  assert.deepEqual(opening.timers,[120,180].map(n=>Math.ceil(n-opening.time-1e-8)+'秒'))
  if(browser.browserType()===chromium){
    await press('full')
    await page.waitForFunction(()=>document.fullscreenElement)
    await press('full')
    await page.waitForFunction(()=>!document.fullscreenElement)
    console.log('OK page and in-game Fullscreen API, enter and exit')
  }
  await page.waitForSelector('#radio:not([hidden])')
  assert.match(await page.locator('#radio').textContent(),/频道已接通/)
  await page.waitForSelector('#catalog button')
  const [w,h] = await page.locator('#view').evaluate(c=>[c.clientWidth,c.clientHeight])
  const zoom = Math.max(.51,Math.min(1.48,w/965,h/680))
  const at = (dx,dy)=>[Math.round(w/2+dx*zoom),Math.round(h/2+dy*zoom)]
  const click = (x,y)=>touch ? page.touchscreen.tap(x,y) : page.mouse.click(x,y)
  await press('produce','barracks')
  await click(...at(180,3))
  assert.match(await orders(),/主战坦克/)
  if (!touch) {
    await page.mouse.move(...at(20,-120))
    await page.mouse.down()
    await page.mouse.move(...at(280,155),{steps:6})
    await page.mouse.up()
    await page.keyboard.press('Control+1')
    await page.keyboard.press('Escape')
    await page.keyboard.press('1')
    await page.mouse.click(...at(325,40),{button:'right'})
  } else {
    await press('all')
    await click(...at(325,40))
  }
  assert.match(await orders(),/已选择 6/)
  if(!touch){
    await page.keyboard.press('Escape')
    await page.keyboard.press('q')
    assert.match(await orders(),/已选择 6/)
  }
  await press('rush')
  await press('base')
  await page.waitForSelector('#line-build.ready')
  await press('queue','build')
  await click(...at(-220,154))
  if(touch)await press('confirm')
  await page.waitForFunction(()=>document.querySelector('#power').innerText==='55/155')
  await press('tab','unit')
  await press('produce','rifle')
  await page.waitForFunction(()=>document.querySelector('#pop').textContent==='8/90')
  await verifySupport(page,touch,press,at)
  if(touch)assert.ok(Number(await page.locator('#control b').first().textContent())>0)
  if(touch&&browser.browserType()===chromium)await verifyPinch(page,press,at)
  await press('pause')
  await press('exit')
  await press('leave')
  await page.waitForSelector('#menu')
  assert.deepEqual(errors,[])
  console.log('OK',width,height,touch?'touch':'mouse','map',seed)
  return {page,press,errors}
}

async function run(){
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const engine=process.env.BROWSER==='webkit'?webkit:chromium
  let browser
  try{
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    const base='http://127.0.0.1:'+server.address().port+'/'
    const host=await verify(browser,base,false,1366,768,1)
    const guest=await verify(browser,base,true,844,390,2)
    await guest.page.setViewportSize({width:568,height:320})
    await guest.press('solo')
    await guest.press('deploy')
    await guest.press('all')
    await guest.press('beacon')
    await guest.page.waitForSelector('#radio:not([hidden])')
    await guest.page.waitForSelector('#toast:not([hidden])')
    const fits=await guest.page.evaluate(()=>{
      const rect=id=>document.querySelector(id).getBoundingClientRect()
      const view=rect('#view')
      const blocks=['#radio','#toast','#orders','#quick'].map(rect)
      for(const timer of document.querySelectorAll('#support [data-act=support]:not([hidden]) small')){
        const t=timer.getBoundingClientRect(),button=timer.closest('button').getBoundingClientRect()
        if(t.left<button.left||t.right>button.right||timer.scrollWidth>timer.clientWidth+1)return false
      }
      const apart=(a,b)=>a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top
      return blocks.every((a,i)=>a.width>0&&a.height>0&&a.left>=view.left&&a.right<=view.right&&
        a.top>=view.top&&a.bottom<=view.bottom&&blocks.slice(i+1).every(b=>apart(a,b)))
    })
    assert.ok(fits,'small screen subtitles, hints and commands must not overlap')
    await guest.press('pause');await guest.press('exit');await guest.press('leave')
    console.log('OK compact · 568×320, objective, radio and status message')
    await guest.page.setViewportSize({width:1024,height:768})
    await host.press('lan');await host.press('create')
    await host.page.waitForSelector('#warMap')
    await host.page.locator('#warMap').selectOption('3')
    const invite=new URL(await host.page.locator('#invite').textContent())
    await guest.page.goto(base+invite.search)
    await guest.press('join')
    await host.page.waitForSelector('[data-act=start]:enabled')
    await guest.page.locator('[data-slot=faction][data-seat="1"]').selectOption('allies')
    await host.page.waitForFunction(()=>document.querySelector('[data-slot=faction][data-seat="1"]').value==='allies')
    await host.page.locator('#roomRelay').selectOption('on')
    await guest.page.waitForFunction(()=>document.querySelector('#roomRelay')?.value==='on')
    await host.press('start')
    for(const {page,press} of [host,guest]){
      await page.waitForSelector('#catalog button')
      assert.equal(await page.locator('#faction').textContent(),'盟军')
      assert.equal(await page.locator('#match').evaluate(e=>e.style.getPropertyValue('--team')),page===host.page?'#28c8db':'#ef5540')
      await press('all')
      assert.match(await page.locator('#orders').textContent(),/已选择 6/)
      await press('rush')
    }
    await guest.page.reload()
    await guest.page.waitForSelector('#catalog button')
    await guest.press('pause');await guest.press('exit');await guest.press('leave')
    await host.page.waitForSelector('[data-act=start]:disabled')
    assert.match(await host.page.locator('#dialog').innerText(),/作战胜利[\s\S]*赤沙盆地/)
    await host.press('leave')
    await wait(100)
    assert.deepEqual([...host.errors,...guest.errors],[])
    console.log('OK LAN · desktop and tablet, mirror match with separate colours, rush, refresh, surrender, result')
  }finally{
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
