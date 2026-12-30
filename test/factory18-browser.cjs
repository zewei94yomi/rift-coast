// Only instrument the ephemeral response. Exercise real buttons and map hit targets.
const {strict:assert}=require('node:assert')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const engine=process.env.BROWSER==='webkit'?webkit:chromium

async function check(browser,url,width,height){
  const touch=width<=1024
  const page=await browser.newPage({hasTouch:touch,isMobile:touch,viewport:{width,height}})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.setDefaultTimeout(9000)
  await page.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.battleView=()=>battle;'})
  })
  const hit=(k,v)=>page.locator('[data-act="'+k+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first()
  const act=(...args)=>hit(...args)[touch?'tap':'click']()
  const shot=async key=>{
    if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/factory-'+width+'-'+key+'.png'})
  }
  const ev=(fn,...args)=>page.evaluate(fn,...args)
  try{
    await page.goto(url)
    await act('solo')
    await act('seed','1')
    await act('deploy')
    await page.waitForFunction(()=>window.battleView?.()?.g.time>0)
    const target=await ev(async()=>{
      const b=battleView(),g=b.g,w=b.world
      const {spawn,command,updateBase}=await import('./sim.js')
      const {project}=await import('./world.js')
      command(g,0,{kind:'stop',ids:b.mine.filter(e=>e.type==='harvester').map(e=>e.id)})
      spawn(g,0,'barracks',4,60)
      spawn(g,0,'power',11,64)
      spawn(g,0,'factory',1.5,48.5)
      const site=spawn(g,0,'factory',16.5,59.5)
      w.cam=project(site)
      updateBase(g)
      b.hud()
      return site.id
    })
    await page.waitForFunction(id=>battleView().world.drawn.some(e=>e.id===id),target)
    const pos=await ev(id=>{
      const b=battleView(),w=b.world,pt=w.to(b.mine.find(e=>e.id===id)),r=w.canvas.getBoundingClientRect()
      return [Math.round(pt.x+r.x),Math.round(pt.y+r.y-24*w.zoom)]
    },target)
    if(touch)await page.touchscreen.tap(...pos)
    else await page.mouse.click(...pos)
    assert.equal(await hit('primary').getAttribute('aria-pressed'),'false')
    await act('tab','vehicle')
    await act('produce','tank')
    if(touch)await act('primary')
    else await page.keyboard.press('Shift+B')
    assert.equal(await hit('primary').getAttribute('aria-pressed'),'true')
    assert.equal(await ev(()=>battleView().me.primary.factory),target)
    assert.equal(await ev(()=>battleView().me.vehicleQueue.length),1)
    await shot('exit')
    await ev(async()=>{
      const b=battleView(),{step}=await import('./sim.js')
      for(let i=0;i<140&&b.me.vehicleQueue.length;i++)step(b.g)
      b.me.money=b.def('tank').cost-8
      b.hud()
    })
    assert.ok(await ev(id=>{
      const b=battleView(),e=b.mine.find(e=>e.id===id),tank=b.mine.filter(e=>e.type==='tank').at(-1)
      return Math.hypot(tank.x-e.x,tank.y-e.y)<5
    },target))
    await act('produce','tank')
    await act('produce','tank')
    assert.match(await page.locator('#toast').innerText(),/资金不足.*还差 \$8/)
    assert.equal(await ev(()=>battleView().me.vehicleQueue.length),0)
    assert.ok(await hit('produce','tank').evaluate(el=>el.classList.contains('no-credit')))
    await shot('funds')
    await act('tab','build')
    await ev(()=>{const b=battleView();b.me.money=20;b.hud()})
    if(touch)await act('produce','power')
    else await page.keyboard.press('Alt+Digit1')
    assert.match(await page.locator('#toast').innerText(),/资金不足.*还差 \$430/)
    assert.equal(await ev(()=>battleView().me.buildQueue.length),0)
    assert.ok(await page.locator('.credits.no-credit').isVisible())
    await act('sell')
    assert.deepEqual(await ev(id=>{
      const b=battleView()
      return [b.mine.some(e=>e.id===id),b.me.money,b.selected.size]
    },target),[false,570,0])
    await act('tab','defense')
    await act('produce','wall')
    await page.waitForFunction(()=>battleView().me.defenseQueue[0]?.progress===1)
    await act('produce','wall')
    const end=await ev(async()=>{
      const b=battleView(),w=b.world
      const {spawn,updateBase}=await import('./sim.js')
      const {project}=await import('./world.js')
      spawn(b.g,0,'wall',5.5,55.5)
      updateBase(b.g)
      w.cam=project({x:9.5,y:55.5})
      const p=w.to({x:11.5,y:55.5}),r=w.canvas.getBoundingClientRect()
      return [Math.round(p.x+r.x),Math.round(p.y+r.y)]
    })
    const point=()=>touch?page.touchscreen.tap(...end):page.mouse.move(...end)
    await point()
    await page.waitForFunction(()=>battleView().wallQuote?.cost===275)
    assert.match(await page.locator('#placement strong').innerText(),/另付 \$275/)
    await shot('wall')
    await ev(()=>{battleView().me.money=274})
    await page.waitForFunction(()=>battleView().wallQuote?.short)
    if(touch)await act('confirm')
    else await page.mouse.click(...end)
    assert.match(await page.locator('#toast').innerText(),/连墙资金不足.*还差 \$1/)
    assert.equal(await ev(()=>battleView().me.defenseQueue[0].progress),1)
    await ev(()=>{battleView().me.money=515})
    await act('wallMode')
    await point()
    assert.match(await page.locator('#placement strong').innerText(),/单段/)
    await act('wallMode')
    await point()
    await page.waitForFunction(()=>battleView().wallQuote?.cost===275)
    if(touch)await act('confirm')
    else await page.mouse.click(...end)
    await page.waitForFunction(()=>battleView().mine.filter(e=>e.type==='wall').length===7)
    assert.equal(await ev(()=>battleView().me.money),240)
    await shot('linked')
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),width,'primary exit, mid-queue switch, shortfall, single-tap sale and wall linking')
  }catch(e){
    await shot('failure')
    throw e
  }finally{await page.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    browser=await engine.launch({channel:engine===chromium?process.env.CHANNEL:undefined})
    const url='http://127.0.0.1:'+server.address().port+'/'
    for(const dim of [[1366,768],[568,320],[844,390],[1024,768]])await check(browser,url,...dim)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
