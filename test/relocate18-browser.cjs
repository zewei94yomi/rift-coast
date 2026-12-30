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
    if(process.env.PREVIEW_DIR)await page.screenshot({path:process.env.PREVIEW_DIR+'/hq-'+width+'-'+key+'.png'})
  }
  const ev=(fn,...args)=>page.evaluate(fn,...args)
  try{
    await page.goto(url)
    await act('solo')
    await act('seed','3')
    assert.equal(await page.locator('#soloRelay').isChecked(),false)
    await act('deploy')
    await page.waitForFunction(()=>window.battleView?.()?.world.drawn.some(e=>e.id===1))
    assert.equal(await page.locator('#beacon').isVisible(),false)
    const {from,to,site}=await ev(async()=>{
      const b=battleView(),w=b.world,g=b.g,h=b.mine.find(e=>e.type==='hq')
      const {relocationSite}=await import('./sim.js')
      const r=w.canvas.getBoundingClientRect()
      const screen=(e,dy=0)=>{
        const p=w.to(e)
        return {x:Math.round(r.x+p.x),y:Math.round(r.y+p.y+dy*w.zoom)}
      }
      const from=screen(h,-27)
      const options=[]
      for(let x=h.x-7;x<=h.x+7;x++)for(let y=h.y-7;y<=h.y+7;y++){
        if(!relocationSite(g,h,x,y))continue
        const to=screen({x,y})
        if(to.x<45||to.y<46||to.x>r.right-44||to.y>r.bottom-44||
           document.elementFromPoint(to.x,to.y)!==w.canvas)continue
        const dist=Math.hypot(x-h.x,y-h.y)
        if(dist>=4.3&&dist<=7.5)options.push({from,to,site:{x,y},score:Math.abs(dist-5.8)+Math.abs(y-h.y+x-h.x)})
      }
      return options.sort((a,b)=>a.score-b.score)[0]??{from}
    })
    assert.ok(to,'missing free site at '+width)
    let end
    if(touch&&engine===chromium){
      const client=await page.context().newCDPSession(page)
      const dispatch=(type,p)=>client.send('Input.dispatchTouchEvent',{type,touchPoints:p?[p]:[]})
      if(width===844)await page.touchscreen.tap(from.x,from.y)
      await dispatch('touchStart',from)
      if(width!==844)await page.waitForTimeout(390)
      await dispatch('touchMove',to)
      end=()=>dispatch('touchEnd')
    }else{
      if(touch)await page.touchscreen.tap(from.x,from.y)
      await page.mouse.move(from.x,from.y)
      await page.mouse.down()
      await page.mouse.move(to.x,to.y,{steps:5})
      end=()=>page.mouse.up()
    }
    await page.waitForFunction(()=>battleView().drag?.relocating?.id===1)
    assert.deepEqual(await ev(()=>battleView().drag.site),site)
    await shot('route')
    await end()
    await page.waitForFunction(()=>battleView().mine.some(e=>e.id===1&&e.packedHQ))
    await page.waitForFunction(pos=>battleView().mine.some(e=>e.id===1&&e.type==='hq'&&e.x===pos.x&&e.y===pos.y),site)
    await shot('arrived')
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),width,site,'relay off, drag, travel and redeploy')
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
