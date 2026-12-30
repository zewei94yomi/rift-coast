// Render real, stationary sensors at terrain and contact boundaries. The
// browser harness is the only place with manual clock/position overrides.
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
async function check(browser,url,width,height){
 const touch=width<1024
 const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 const save=async key=>{
   if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+key+'.jpg')})
 }
 await p.goto(url+'version.js')
 await p.evaluate(async()=>{
   document.head.innerHTML='<meta name="viewport" content="width=device-width,initial-scale=1">'
   document.body.style='margin:0;overflow:hidden'
   document.body.innerHTML='<canvas id="field" style="width:100vw;height:100vh"></canvas><canvas id="chart" style="position:fixed;right:0;top:0;width:27vw;height:14vw"></canvas>'
   const {World,project}=await import('./world.js')
   const {Minimap}=await import('./minimap.js')
   const {FogLayer}=await import('./vision.js')
   const {createGame,spawn,visible,sightFor}=await import('./sim.js')
   let g=createGame({seed:1,ai:false})
   g.entities=[];g.events=[];g.ores=[]
   const scout=spawn(g,0,'scout',13.5,51.5)
   const s=sightFor(g,scout)
   const enemy=spawn(g,1,'tank',scout.x+s/Math.SQRT2-.5,scout.y-s/Math.SQRT2+.5)
   const radar=spawn(g,0,'radar',60,60)
   radar.offline=true
   g={...g} // Detached from the simulator. Advance sensors explicitly in this harness.
   const field=document.getElementById('field'),chart=document.getElementById('chart')
   const w=new World(field,g,0),m=new Minimap(chart,g.seed)
   const focus=project(scout)
   w.zoom=Math.min(field.clientWidth/1750,field.clientHeight/980)
   w.cam={x:focus.x+71,y:focus.y-34}
   const b={g,selected:new Set()}
   const arriving={x:13.5,y:51.5}
   window.resume=()=>{
     enemy.x=45;enemy.y=18
     // Restore a survey without the disconnected scout still at that spot.
     const bytes=new Uint8Array(w.fog.known.buffer)
     const exploration=btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''))
     const fresh=new FogLayer({...g,exploration},0)
     g.time+=.05
     fresh.update(g)
     const at=(x,y)=>fresh.ctx.getImageData(Math.floor(x*6),Math.floor(y*6),1,1).data[3]
     const result=[at(enemy.x,enemy.y),at(13.5,51.5)]
     radar.offline=false
     g.time+=.05
     fresh.update(g)
     result.push(at(13.5,51.5))
     scout.x=15;scout.y=13
     g.time+=.05
     fresh.update(g)
     result.push(at(15,13),at(enemy.x,enemy.y))
     fresh.destroy()
     return result
   }
   window.observe=(state)=>{
     if(state==='edge'){enemy.x+=1;enemy.y-=1}
     if(state==='left'){scout.x=50;scout.y=60}
     if(state==='radar')radar.offline=false
     if(state==='power')radar.offline=true
     if(state==='arrival')Object.assign(enemy,arriving)
     const result=[]
     for(let i=0;i<(state==='edge'?65:1);i++){
       g.time+=.05
       m.draw(g,0,w.view,b.selected,null,w.fog)
       w.paint(b,.016)
       const pixel=(x,y)=>w.fog.ctx.getImageData(Math.floor(x*6),Math.floor(y*6),1,1).data[3]
       const at=pixel(enemy.x,enemy.y),past=pixel(13.5,51.5)
       result.push([visible({...g,chart:w.fog},0,enemy.x,enemy.y),w.drawn.some(e=>e.id===enemy.id),!!w.pick(w.to(enemy),false),at,past])
     }
     // No phantom red enemy marker on the map.
     const map=chart.getContext('2d').getImageData(0,0,chart.width,chart.height).data
     let reds=0
     for(let i=0;i<map.length;i+=4)if(map[i]>200&&map[i+1]<125&&map[i+2]<115)reds++
     return {result,reds}
   }
 })
 for(const state of ['inside','edge','left','radar','power','arrival']){
   const {result,reds}=await p.evaluate(s=>window.observe(s),state)
   const expected=state==='inside'||state==='arrival'
   for(const [seen,drawn,pick,at,past] of result){
     assert.equal(seen,expected)
     assert.equal(drawn,seen)
     assert.equal(pick,seen)
     assert.equal(at,expected?0:227)
     assert.equal(past,0)
   }
   if(expected)assert.ok(reds)
   else assert.equal(reds,0)
   await save(state)
 }
 assert.deepEqual(await p.evaluate(()=>window.resume()),[227,0,0,0,227])
 assert.deepEqual(errors,[])
 await p.close()
 console.log('PASS',width,height,'exact sight, persistent survey, powered radar, power loss, contact filtering')
}
;(async()=>{
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const url='http://127.0.0.1:'+server.address().port+'/'
 let b
 try{
   const engine=process.env.BROWSER==='webkit'?webkit:chromium
   b=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
   for(const dims of [[1366,768],[844,390]])await check(b,url,...dims)
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
