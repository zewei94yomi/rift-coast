// Full UI voyage, with a test-only read handle to assert troop identity and
// crossing. No production shortcuts, teleports or timing changes beyond settings.
const {chromium,webkit}=require('playwright')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const path=require('node:path')
async function voyage(browser,url,seed,touch,width,height){
 const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 p.setDefaultTimeout(18500)
 const press=(k,v)=>p.locator('[data-act="'+k+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first()[touch?'tap':'click']()
 const tap=(x,y)=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y)
 const shot=async n=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+n+'.png')})}
 await p.route('**/app.js',async route=>{
   const response=await route.fetch()
   await route.fulfill({response,body:await response.text()+'\nwindow.matchState=()=>battle;'})
 })
 try{
   await p.goto(url)
   await press('settings')
   await press('speed','2.0')
   await press('back')
   await press('solo')
   await press('level','easy')
   await press('faction',touch?'soviet':'allies')
   await press('seed',seed)
   await shot('select')
   assert.equal(await p.locator('[data-act=seed]').count(),13)
   await press('deploy')
   await p.waitForSelector('#catalog button')
   await press('produce','shipyard')
   await p.waitForSelector('#line-build.ready')
   await press('queue','build')
   await press('confirm')
   await press('tab','navy')
   assert.equal(await p.locator('[data-act=produce]').count(),6)
   await press('produce','transport')
   await press('dockyard')
   await p.waitForSelector('#findFerry:not([hidden])')
   await press('locateFerry')
   await shot('port')
   await press('load')
   await p.waitForFunction(()=>window.matchState().selection[0]?.order==='guard'&&window.matchState().selection[0]?.cargoIds?.length)
   const {manifest,ids,size}=await p.evaluate(()=>{
     const b=window.matchState(),f=b.selection[0]
     return {manifest:f.cargoTypes,ids:f.cargoIds,size:b.g.size}
   })
   assert.equal(size,96)
   assert.ok(manifest.includes('tank')&&manifest.includes('rifle'),JSON.stringify(manifest))
   await shot('board')
   await press('unload')
   if(await p.locator('#chart').isHidden())await p.keyboard.press('m')
   await p.waitForSelector('#theatre')
   await shot('chart')
   const r=await p.locator('#theatre').boundingBox()
   const a=seed===5?32.5:47.5,b=seed===5?61.5:48.5
   await tap(r.x+r.width/2+(a-b)*(r.width/2-2)/96,r.y+2+(a+b)*(r.height/2-2)/96)
   await p.waitForSelector('#chart',{state:'hidden'})
   const [x,y]=await p.evaluate(async([a,b])=>{
     const battle=window.matchState(),{landingPoint}=await import('./sim.js')
     for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
       const dest=landingPoint(battle.g,a+i,b+j)
       if(!dest)continue
       const {x,y}=battle.world.to(dest)
       if(document.elementFromPoint(x,y)?.id==='view')return [x,y]
     }
     throw Error('No beach visible')
   },[a,b])
   if(touch){
     await tap(x,y)
     await shot('target')
     await press('confirm')
   }else await tap(x,y)
   await p.waitForFunction(()=>{
     const b=window.matchState(),f=b.selection[0]
     return f?.order==='unload'&&b.world.terrain.map[Math.floor(f.x)+Math.floor(f.y)*b.g.size]==='water'
   })
   await shot('crossing')
   await p.waitForFunction(()=>window.matchState().selection.some(u=>u.landedAt!=null))
   assert.deepEqual(await p.evaluate(()=>window.matchState().selection.map(u=>u.id).sort()),ids.sort())
   await p.waitForTimeout(420)
   await shot('landing')
   assert.deepEqual(errors,[])
   console.log('PASS',seed,width,height,manifest.join('+'),'charted and landed, selection preserved')
 }catch(e){
   await shot('fail')
   console.error(await p.evaluate(()=>({ui:document.querySelector('#toast')?.textContent,units:window.matchState?.()?.selection?.map(u=>[u.type,u.order,u.x,u.y,u.cargoIds])})))
   throw e
 }finally{await p.close()}
}
async function opening(browser,url,width,height,seed){
  const p=await browser.newPage({viewport:{width,height},isMobile:true,hasTouch:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(10000)
  const act=(k,v)=>p.locator('[data-act="'+k+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first().tap()
  const shot=async n=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+n+'.png')})}
  try{
    await p.goto(url)
    await act('solo')
    await act('seed',seed)
    await act('rules','fleet')
    await shot('opening')
    await act('deploy')
    await p.waitForSelector('#orders [data-act=load]')
    await p.waitForTimeout(380)
    await shot('fleet')
    assert.equal(await p.locator('#pop').textContent(),'11/90')
    assert.deepEqual(await p.locator('#catalog button').evaluateAll(nodes=>nodes.filter(b=>b.scrollWidth>b.clientWidth+2).map(e=>e.dataset.value)),[])
    await act('load')
    await p.waitForFunction(()=>!document.querySelector('#orders [data-act=load]')?.classList.contains('can-expand')&&document.querySelector('#orders [data-act=unload]')?.classList.contains('can-expand'))
    await act('unload')
    await p.waitForSelector('#theatre')
    await p.locator('#chart [data-act=chart]').tap()
    await p.locator('#placement [data-act=close]').tap()
    await act('fleet')
    assert.match(await p.locator('#orders').textContent(),/已选择 3/)
    assert.deepEqual(errors,[])
    console.log('PASS',width,height,'fleet start, boarding, map, escort selection')
  }catch(e){await shot('error');console.error(errors);throw e}
  finally{await p.close()}
}


;(async()=>{
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const base='http://127.0.0.1:'+server.address().port+'/'
 let b
 try{
   b=await (process.env.BROWSER==='webkit'?webkit:chromium).launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
   await opening(b,base,568,320,5)
   await opening(b,base,1024,768,6)
   if(process.env.QUICK_ONLY)return
   for(const args of [[5,true,844,390],[7,false,1366,768],[6,true,1024,768]])await voyage(b,base,...args)
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
