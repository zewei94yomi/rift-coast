// The harness reads actual camera coordinates. Chromium's input channel also
// exercises native touch moves, coasting and the two-finger gesture path.
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')

async function run(browser,url){
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
  p.setDefaultTimeout(6500)
  const errors=[]
  p.on('pageerror',e=>errors.push(e))
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+
      '\nwindow.cam=()=>({...battle.world.cam,zoom:battle.world.zoom,coasting:!!battle.inertia})'})
  })
  const act=action=>p.locator('[data-act="'+action+'"]:visible').first().tap()
  const speed=p.locator('#touchSpeed'),inertia=p.locator('#touchInertia')
  const cam=()=>p.evaluate(()=>window.cam())
  const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1.2,actual+' expected '+expected)
  try{
    await p.goto(url)
    await p.evaluate(()=>localStorage.setItem('rift.preferences',JSON.stringify({
      touchSpeed:-5,touchInertia:'bad setting',mute:true,edge:false,edgeScrollV2:true
    })))
    await p.reload()
    await act('settings')
    assert.equal(await speed.inputValue(),'1')
    assert.equal(await inertia.inputValue(),'1')
    assert.equal(await p.locator('#edgeSpeed').isDisabled(),true)
    const weather=p.locator('[data-setting=weather]')
    assert.equal(await weather.inputValue(),'auto')
    await weather.selectOption('lite')
    await speed.press('End')
    await inertia.press('Home')
    assert.equal(await p.locator('#touchSpeedValue').innerText(),'2.5×')
    assert.equal(await p.locator('#touchInertiaValue').innerText(),'关闭')
    assert.ok(await p.locator('[data-setting=mute]').isChecked())
    for(const [width,height,inset,bottom] of [[568,320,0,0],[812,375,44,21],[1024,768,0,0],[844,390,47,21]]){
      await p.setViewportSize({width,height})
      await p.evaluate(async([inset,bottom])=>{
        for(const side of ['left','right'])document.documentElement.style.setProperty('--'+side,inset+'px')
        document.documentElement.style.setProperty('--bottom',bottom+'px')
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
      },[inset,bottom])
      const overflow=await p.locator('#dialog').evaluate(d=>[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight])
      if(process.env.PREVIEW_DIR)await p.screenshot({path:process.env.PREVIEW_DIR+'/touch-speed-'+width+'.png'})
      assert.deepEqual(overflow,[0,0],'settings overflow '+width)
    }
    await p.reload()
    await act('settings')
    assert.equal(await weather.inputValue(),'lite')
    await weather.selectOption('day')
    assert.equal(await speed.inputValue(),'2.5')
    assert.equal(await inertia.inputValue(),'0')
    await act('back')
    await act('solo')
    await p.locator('#soloRelay').check();await act('deploy')
    await act('beacon')
    // A mouse drag still tracks the pointer exactly with touch speed at 2.5×.
    const before=await cam()
    await p.evaluate(()=>{
      window.addEventListener('pointerdown',e=>{window.mousePressX=e.clientX},{capture:true,once:true})
    })
    await p.mouse.move(340,195)
    await p.mouse.down({button:'middle'})
    await p.mouse.move(288,195,{steps:4})
    await p.mouse.up({button:'middle'})
    const outside=await p.evaluate(()=>window.mousePressX<0||window.mousePressX>=innerWidth)
    // On a multi-display Mac, mobile WebKit may supply native middle-button
    // positions in screen space (negative clientX). Only replay that case.
    if(browser.browserType()===webkit&&outside){
      console.log('Mobile WebKit reported a mouse press outside the viewport. Replaying pointer events at CSS coordinates.')
      await p.evaluate(()=>{
        const canvas=document.querySelector('#view')
        if(document.elementFromPoint(340,195)!==canvas)throw Error('Mouse drag hit an overlay')
        canvas.setPointerCapture=()=>{}
        try{
          for(const [type,x] of [['pointerdown',340],['pointermove',327],['pointermove',314],['pointermove',301],['pointermove',288],['pointerup',288]]){
            canvas.dispatchEvent(new PointerEvent(type,{bubbles:true,isPrimary:true,pointerType:'mouse',button:1,buttons:type==='pointerup'?0:4,pointerId:1,clientX:x,clientY:195}))
          }
        }finally{delete canvas.setPointerCapture}
      })
    }
    near(((await cam()).x-before.x)*before.zoom,52)
    if(browser.browserType()===chromium){
      const cdp=await p.context().newCDPSession(p)
      const send=(type,...xs)=>cdp.send('Input.dispatchTouchEvent',{
        type,touchPoints:xs.map((x,i)=>({id:i+1,x,y:192}))
      })
      const swipe=async()=>{
        await send('touchStart',342)
        await send('touchMove',315)
        await send('touchMove',267)
        await send('touchEnd')
      }
      const drag=await cam()
      await swipe()
      const stopped=await cam()
      near((stopped.x-drag.x)*drag.zoom,75*2.5)
      assert.equal(stopped.coasting,false)
      await p.waitForTimeout(280)
      assert.deepEqual(await cam(),stopped,'disabled inertia must not drift')
      await send('touchStart',240,350)
      await send('touchMove',210,320)
      await send('touchEnd')
      const parallel=await cam()
      near((parallel.x-stopped.x)*parallel.zoom,30)
      near(parallel.zoom*100,stopped.zoom*100)
      await act('pause')
      await act('settings')
      await speed.press('Home')
      await inertia.press('End')
      await act('back')
      await act('back')
      const slow=await cam()
      await send('touchStart',342)
      await send('touchMove',267)
      near(((await cam()).x-slow.x)*slow.zoom,75*.5)
      await send('touchMove',225)
      await send('touchEnd')
      await p.waitForFunction(x=>window.cam().x>x,slow.x+65/slow.zoom)
      await cdp.detach()
      console.log('PASS 2.5× and 0.5× touch movement, no drift, two-finger tracking and coast')
    }
    assert.deepEqual(errors,[])
    console.log('PASS settings validation, persistence, mute, safe insets and mouse independence')
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    await run(browser,'http://127.0.0.1:'+server.address().port+'/')
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1})
