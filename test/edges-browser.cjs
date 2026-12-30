// Edge scrolling needs real browser coordinates, including the HUD, not
// just canvas events. The test route exposes only a camera position reader.
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')

async function check(browser,base){
  const width=1366,height=768
  const page=await browser.newPage({viewport:{width,height},hasTouch:true})
  const errors=[]
  page.on('pageerror',error=>errors.push(error))
  page.setDefaultTimeout(7000)
  await page.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.camera=()=>({...battle.world.cam})'})
  })
  const act=key=>page.locator('[data-act="'+key+'"]:visible').first().click()
  const cam=()=>page.evaluate(()=>window.camera())
  const stay=async cause=>{
    const at=await cam()
    await page.waitForTimeout(210)
    assert.deepEqual(await cam(),at,cause)
  }
  const center=()=>page.mouse.move(620,400)
  const scroll=async (x,y,dx,dy)=>{
    const before=await cam()
    await page.mouse.move(x,y)
    await page.waitForFunction(({before,dx,dy})=>{
      const pos=window.camera()
      return (!dx||dx*(pos.x-before.x)>40)&&(!dy||dy*(pos.y-before.y)>40)
    },{before,dx,dy},{timeout:2200})
    const after=await cam()
    if(!dx)assert.ok(Math.abs(after.x-before.x)<1e-5)
    if(!dy)assert.ok(Math.abs(after.y-before.y)<1e-5)
    await center()
    await stay('moving back to the centre must stop the camera')
  }
  try{
    await page.goto(base)
    await act('settings')
    const toggle=page.locator('[data-setting=edge]')
    const numbers=page.locator('[data-setting=damageNumbers]')
    const speed=page.locator('[data-setting=edgeSpeed]')
    const checkSpeed=async n=>{
      assert.equal(Number(await speed.inputValue()),n)
      assert.equal(await page.locator('#edgeSpeedValue').textContent(),n.toFixed(1)+'×')
      // Probe steady-state movement without relying on browser frame rate.
      const travel=await page.evaluate(async()=>{
        const {EdgeScroll}=await import('./edges.js')
        const next=(x,y)=>EdgeScroll.prototype.update.call({x,y,age:1,blocked:()=>false},.05)
        return [next(1,0),next(1,1)]
      })
      for(const {x,y} of travel)assert.ok(Math.abs(Math.hypot(x,y)-45*n)<1e-6)
    }
    assert.ok(await toggle.isChecked())
    assert.equal(await numbers.isChecked(),false)
    await checkSpeed(2.5)
    await page.evaluate(()=>localStorage.setItem('rift.preferences',JSON.stringify({edge:false,voice:32,mute:true})))
    await page.reload()
    await act('settings')
    assert.ok(await toggle.isChecked(),'migrate legacy edge:false')
    assert.equal(await page.locator('[data-setting=voice]').inputValue(),'32')
    await numbers.check()
    await checkSpeed(2.5)
    if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/edge-settings.png'})
    await speed.press('Home')
    await checkSpeed(1.5)
    await speed.press('End')
    await checkSpeed(3.5)
    await speed.press('ArrowLeft')
    await checkSpeed(3.4)
    assert.ok(await page.locator('[data-setting=mute]').isChecked(),'camera settings must not unmute audio')
    for(const [w,h] of [[844,390],[568,320]]){
      await page.setViewportSize({width:w,height:h})
      const overflow=await page.locator('#dialog').evaluate(d=>[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight])
      assert.deepEqual(overflow,[0,0],'settings overflow on '+w+'×'+h)
      if(process.env.PREVIEW_DIR){
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
        await page.screenshot({path:process.env.PREVIEW_DIR+'/edge-settings-'+w+'.png'})
      }
    }
    await page.setViewportSize({width,height})
    await page.reload()
    await act('settings')
    assert.ok(await numbers.isChecked())
    await checkSpeed(3.4)
    await act('back')
    await act('solo')
    await page.locator('#soloRelay').check();await act('deploy')
    await act('beacon')
    await center()
    await scroll(0,340,-1,0)
    await scroll(width-1,340,1,0)
    await scroll(605,0,0,-1)
    await scroll(605,height-1,0,1)
    await scroll(width-1,1,1,-1)
    const field=await page.locator('#view').boundingBox()
    await page.mouse.move(field.width-1,320)
    await stay('the inside seam of the production dock is not the edge of the window')
    await center()
    await page.mouse.down()
    await page.mouse.move(1,400)
    await stay('box selection must not trigger scrolling')
    await page.mouse.up()
    await center()
    await page.touchscreen.tap(1,400)
    await stay('touch at the edge must not move the camera')
    await page.keyboard.press('m')
    await page.mouse.move(2,400)
    await stay('chart open')
    await page.keyboard.press('m')
    await stay('chart closed')
    await act('panel')
    await scroll(width-2,400,1,0)
    await page.mouse.move(1,400)
    await page.evaluate(()=>window.dispatchEvent(new Event('blur')))
    await stay('window blur')
    await act('pause')
    await act('settings')
    await checkSpeed(3.4)
    await speed.press('Home')
    await checkSpeed(1.5)
    await toggle.uncheck()
    assert.ok(await speed.isDisabled())
    await act('back')
    await act('back')
    await page.mouse.move(1,400)
    await stay('user disabled scrolling')
    const before=await cam()
    await page.keyboard.down('d')
    await page.waitForFunction(x=>window.camera().x>x+35,before.x)
    await page.keyboard.up('d')
    await stay('keyboard camera controls remain independent')
    await page.reload()
    await act('settings')
    assert.equal(await toggle.isChecked(),false,'preserve a new explicit opt-out')
    assert.ok(await numbers.isChecked())
    assert.ok(await speed.isDisabled())
    await toggle.check()
    assert.ok(await speed.isEnabled())
    await checkSpeed(1.5)
    assert.deepEqual(errors,[])
    console.log('PASS edge speed, damage display setting, saved preferences, HUD, corners, stopping, touch, chart, blur and keyboard')
  }finally{await page.close()}
}

async function main(){
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    await check(browser,'http://127.0.0.1:'+server.address().port)
  }finally{
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
