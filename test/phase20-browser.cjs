// Drive the actual controls. Only the local Playwright response exposes the
// current match so the exercise can start with two charged facilities.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')

async function run(browser,url,width,height,red){
  const touch=width<=1024,faction=red?'soviet':'allies'
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
  const errors=[]
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.stack||e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  const snap=async name=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,'test-'+width+'-'+faction+'-'+name+'.png')})}
  const click=c=>p.locator(c).first()[touch?'tap':'click']()
  const press=(act,value)=>click('[data-act="'+act+'"]'+(value?'[data-value="'+value+'"]':'')+':visible')
  const fire=()=>touch?click('#phaseAction'):p.keyboard.press('Shift+v')
  const aim=async(x,y)=>{
    const coords=await p.evaluate(({x,y})=>{
      const w=window.gameHandle().world,pt=w.to({x,y}),box=w.canvas.getBoundingClientRect()
      return [pt.x+box.x,pt.y+box.y]
    },{x,y})
    await (touch?p.touchscreen.tap(...coords):p.mouse.click(...coords))
  }
  const state=()=>p.evaluate(()=>{
    const b=window.gameHandle()
    return [b.mode,!!b.phaseFrom,b.me.phaseCharge,b.me.superCharge]
  })
  try{
    await p.route('**/app.js',async route=>{
      const response=await route.fetch()
      await route.fulfill({response,body:await response.text()+'\nwindow.gameHandle=()=>battle;'})
    })
    await p.goto(url)
    await press('solo')
    await press('faction',faction)
    await press('seed',11)
    await press('deploy')
    await p.waitForFunction(()=>window.gameHandle()?.g.time>.4)
    await p.evaluate(async()=>{
      const {settings}=await import('./audio.js')
      const {project}=await import('./world.js')
      const {spawn,step,updateBase}=await import('./sim.js')
      const b=window.gameHandle(),g=b.g,w=b.world
      settings.speed=0
      spawn(g,0,'power',70,73)
      spawn(g,0,'power',70,75)
      spawn(g,0,'lab',71,79)
      spawn(g,0,'phaseLab',75.5,83.5)
      spawn(g,0,'superweapon',75.5,74.5)
      spawn(g,0,'tank',77.5,80.5)
      spawn(g,0,'tank',77.5,79.5)
      updateBase(g)
      step(g)
      b.me.phaseCharge=b.me.superCharge=100
      w.cam=project({x:79.5,y:80.5})
      w.zoom=w.w<500?.54:w.w<930?.73:1.07
      b.lastHUD=-1
    })
    await p.waitForSelector('#phaseAction.available:visible')
    await press('tab','defense')
    await p.waitForSelector('#catalog [data-value=phaseLab]')
    await fire()
    await p.waitForSelector('#placement:visible')
    if(touch)await click('#placement [data-act=close]')
    else await p.keyboard.press('Escape')
    assert.deepEqual(await state(),[null,false,100,100])
    await fire()
    await aim(77.5,80.5)
    if(touch){
      assert.deepEqual(await state(),['phase',false,100,100])
      await click('#placement [data-act=confirm]')
    }
    if(!red){
      assert.deepEqual(await state(),['phase',true,100,100])
      await click('#placement [data-act=relock]')
      assert.deepEqual(await state(),['phase',false,100,100])
      await aim(77.5,80.5)
      if(touch)await click('#placement [data-act=confirm]')
      if(touch)await aim(81.5,80.5)
      await snap('target')
      if(touch)await click('#placement [data-act=confirm]')
      else await aim(81.5,80.5)
    }
    assert.deepEqual(await state(),[null,false,0,100])
    const affected=await p.evaluate(async red=>{
      const b=window.gameHandle(),g=b.g
      const {step}=await import('./sim.js')
      for(let i=0;i<8;i++)step(g)
      return b.mine.filter(e=>red?e.ironUntil:e.phaseUntil).map(e=>e.x)
    },red)
    assert.deepEqual(affected,red?[77.5,77.5]:[81.5,81.5])
    await p.waitForTimeout(180)
    await snap('active')
    assert.deepEqual(errors,[])
    console.log('PASS',width,height,faction,'production, cancel, reselect, target, activation and separate charge')
  }catch(e){
    await snap('fail')
    console.log(width,errors.slice(0,2),await p.locator('#toast').textContent().catch(()=>null))
    throw e
  }finally{await p.close()}
}
;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const engine=process.env.BROWSER==='webkit'?webkit:chromium
  const b=await engine.launch(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})
  try{
    for(const [width,height] of [[1366,768],[844,390],[1024,768],[568,320]])
      for(const red of [false,true])await run(b,'http://127.0.0.1:'+server.address().port+'/',width,height,red)
  }finally{await b.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
