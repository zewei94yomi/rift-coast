// Drive the actual controls. Only the local Playwright response exposes the
// current match so the exercise can start with damaged structures.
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
  try{
    await p.route('**/app.js',async route=>{
      const response=await route.fetch()
      await route.fulfill({response,body:await response.text()+'\nwindow.gameHandle=()=>battle;'})
    })
    await p.goto(url)
    await press('solo')
    await press('faction',faction)
    await press('seed',12)
    await press('deploy')
    await p.waitForFunction(()=>window.gameHandle()?.g.time>.4)
    const points=await p.evaluate(async()=>{
      const {settings}=await import('./audio.js')
      const b=window.gameHandle(),w=b.world
      settings.speed=0
      const where=type=>{
        const e=b.mine.find(e=>e.type===type)
        if(type!=='refinery')e.hp-=180
        const pt=w.to(e),box=w.canvas.getBoundingClientRect()
        return [pt.x+box.x,pt.y+box.y-16*w.zoom]
      }
      return ['hq','power','refinery'].map(where)
    })
    const tap=async pos=>touch?p.touchscreen.tap(...pos):p.mouse.click(...pos)
    const repairs=()=>p.evaluate(()=>window.gameHandle().mine.filter(e=>e.repairing).map(e=>e.type).sort())
    const active=()=>p.locator('#maintenance').getAttribute('aria-pressed')
    await click('#maintenance')
    assert.equal(await active(),'true')
    const fits=await p.evaluate(()=>{
      const rect=id=>document.getElementById(id).getBoundingClientRect()
      const btn=rect('maintenance'),bar=rect('placement'),panel=rect('dock')
      return btn.height>25&&btn.width>=30&&btn.x>0&&btn.right<=panel.left+1&&bar.x>=0&&bar.right<=panel.left+1
    })
    assert.ok(fits,'repair control or prompt outside the battlefield at '+width)
    if(!touch){
      await p.mouse.move(...points[0])
      await p.waitForSelector('[data-cursor=repair]')
    }
    await tap(points[0])
    assert.deepEqual(await repairs(),['hq'])
    await tap(points[1])
    assert.deepEqual(await repairs(),['hq','power'])
    await snap('repair')
    await tap(points[2])
    assert.deepEqual(await repairs(),['hq','power'])
    await tap(points[0])
    assert.deepEqual(await repairs(),['power'])
    if(!touch)await p.mouse.click(...points[1],{button:'right'})
    else await click('#placement [data-act=close]')
    assert.equal(await active(),'false')
    assert.deepEqual(await repairs(),['power'])
    if(!touch)await p.keyboard.press('Shift+h')
    else await click('#maintenance')
    assert.equal(await active(),'true')
    await tap(points[0])
    assert.deepEqual(await repairs(),['hq','power'])
    if(!touch)await p.keyboard.press('Escape')
    else await click('#maintenance')
    assert.equal(await active(),'false')
    const result=await p.evaluate(async()=>{
      const {step,maxHp}=await import('./sim.js')
      const b=window.gameHandle(),cash=b.me.money
      for(let i=0;i<125;i++)step(b.g)
      return [b.mine.filter(e=>['hq','power'].includes(e.type)).every(e=>e.hp===maxHp(b.g,e)&&!e.repairing),b.me.money<cash]
    })
    assert.deepEqual(result,[true,true])
    assert.deepEqual(errors,[])
    console.log('PASS',width,height,faction,'multi-repair, intact building, stop, exit, full and paid')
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
