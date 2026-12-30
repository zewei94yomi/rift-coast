// Real World renderer with timed, repeatable snapshots. No test hooks shipped.
const {chromium,webkit}=require('playwright')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')

async function check(browser,url){
  const mobile=!!(process.env.MOBILE||process.env.TABLET)
  const viewport=process.env.TABLET?{width:1180,height:820}:mobile?{width:844,height:390}:{width:1152,height:648}
  const p=await browser.newPage({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  if(process.env.THROTTLE){
    const session=await p.context().newCDPSession(p)
    await session.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.THROTTLE)})
  }
  await p.goto(url+'version.js')
  await p.evaluate(async()=>{
    document.head.innerHTML='<meta name="viewport" content="width=device-width,initial-scale=1">'
    document.body.style='margin:0;overflow:hidden'
    document.body.innerHTML='<canvas style="width:100vw;height:100vh;display:block"></canvas>'
    const {World,project}=await import('./world.js')
    const {spawn,createGame}=await import('./sim.js')
    const {bridgeSpans}=await import('./demolition.js')
    const {createMission}=await import('./missions.js')
    const {settings}=await import('./audio.js')
    const canvas=document.querySelector('canvas')
    let world
    window.scene=mode=>{
      world?.destroy()
      const base=mode==='night'||mode==='daylight'
      const start={bridge:0,tracks:98,downpour:49,night:156,daylight:186,snow:99,dust:16,stress:182}[mode]
      const g=mode==='night'?createMission('ardennes'):createGame({seed:{snow:6,dust:3}[mode]||1,ai:false,factions:['allies','soviet']})
      const {seed}=g
      const b={g,send:g.mission?null:()=>{},selected:new Set(),reduced:false}
      const w=world=new World(canvas,g,0)
      window.data={w,g,b,settings}
      // The camera team sees the entire controlled test scene.
      w.fogOfWar=()=>{}
      const bridge=mode==='bridge'||mode==='downpour'||mode==='snow'
      const convoy=bridge||mode==='tracks'||mode==='dust'||mode==='stress'
      const span=bridgeSpans(seed)[0]
      const centre=bridge?{x:span.cx,y:span.cy}:{x:15.5,y:56.5}
      const focus=project(centre)
      g.beacon=null
      g.events=[]
      if(convoy){g.entities=[];g.ores=[]}
      const move=[]
      if(base){
        const hq=g.entities.find(e=>e.type==='hq'&&!e.owner)
        Object.assign(focus,project(hq));focus.y-=46
        for(let i=0;i<3;i++)move.push(spawn(g,0,'tank',hq.x+3+i*1.6,hq.y+2-i*.4))
      }else{
        const n=mode==='stress'?60:bridge?4:3
        for(let i=0;i<n;i++)move.push(spawn(g,0,i===1?'tankHunter':'tank',centre.x,centre.y))
      }
      const anchor=move.map(e=>({x:e.x,y:e.y}))
      const scale=Math.min(w.w/750,w.h/410)
      let id=50,last=-1
      window.paintAt=(t,delta=1/60)=>{
        g.time=t+start
        w.cam={x:focus.x+(t-2)*18,y:focus.y-(t-2)*7}
        w.zoom=scale
        for(let i=0;i<move.length;i++){
          const e=move[i]
          e.moving=true
          if(bridge){
            e.x=centre.x+(i%2?.42:-.42)
            e.y=centre.y+1.3+i*1.85-t*2.24
            e.angle=-Math.PI/2
          }else if(base){
            e.x=anchor[i].x+.34*t;e.y=anchor[i].y-1.67*t
            e.angle=-1.37
          }else if(mode==='stress'){
            const a=(i%10-5)*1.37+Math.sin(t*.79)*4,d=(Math.floor(i/10)-2)*2.1
            e.x=centre.x+(a+d)*.707;e.y=centre.y+(d-a)*.707;e.angle=Math.cos(t*.79)>0?-.785:2.355
          }else{
            const r=1.38*i
            e.x=centre.x+r-1+t*.64
            e.y=centre.y+4+r-t*2.53+Math.sin(t*1.3)*.6
            e.angle=Math.atan2(-2.53+.78*Math.cos(t*1.3),.64)
          }
          e.turretAngle=e.angle
        }
        g.events=[]
        if(mode==='tracks')for(const [sec,dx,dy] of [[.05,-3,2.4],[.27,-1.9,-.76],[.51,1.2,3.4],[1.52,3.6,1.8]]){
          if(last<sec&&t>=sec)g.events.push({kind:'barrage',x:centre.x+dx,y:centre.y+dy,time:g.time,id:++id,owner:0})
        }
        last=t
        w.paint(b,delta)
        if(w.c.globalAlpha!==1||w.c.globalCompositeOperation!=='source-over')throw Error('Canvas state leak')
        return [w.imprints.prints.length,w.imprints.pits.length]
      }
    }
  })
  const save=async name=>{
    if(!process.env.PREVIEW_DIR)return
    const jpeg=await p.evaluate(()=>document.querySelector('canvas').toDataURL('image/jpeg',.952))
    fs.writeFileSync(path.join(process.env.PREVIEW_DIR,name+'.jpg'),Buffer.from(jpeg.split(',')[1],'base64'))
  }
  for(const mode of ['bridge','downpour','tracks','night','daylight','snow','dust']){
    await p.evaluate(x=>window.scene(x),mode)
    const counts=await p.evaluate(()=>{
      for(let i=0;i<70;i++)window.paintAt(i*.05)
      return window.paintAt(3.5)
    })
    console.log(mode,counts)
    if(mode==='tracks'){assert.ok(counts[0]>50);assert.ok(counts[1]>=2)}
    await save(mode)
    const sky=await p.evaluate(()=>window.data.w.sky)
    if(mode==='night')assert.equal(sky.night,1)
    else assert.equal(sky.night+sky.sun,0)
    if(mode==='daylight'){
      assert.equal(sky.wet,1)
      // Same frame as the former midnight downpour. Compare actual canvas
      // luminance against clear weather to catch stacked dark overlays.
      const ratio=await p.evaluate(()=>{
        const {w,settings}=window.data
        const brightness=()=>{
          const {width,height}=w.c.canvas
          const {data}=w.c.getImageData(0,0,width,height)
          let sum=0
          for(let i=0;i<data.length;i+=16)sum+=data[i]*.21+data[i+1]*.72+data[i+2]*.07
          return sum
        }
        const rain=brightness()
        settings.weather='day'
        window.paintAt(3.5)
        settings.weather='auto'
        return rain/brightness()
      })
      console.log('Storm brightness vs clear sky',ratio)
      assert.ok(ratio>.85)
    }
  }
  const report=await p.evaluate(async()=>{
    window.scene('stress')
    for(let i=0;i<130;i++)window.paintAt(i*.05)
    const costs=[],frames=[]
    let prev,n=0
    for(let i=0;i<144;i++){
      const tick=await new Promise(requestAnimationFrame),start=performance.now()
      n=window.paintAt(6.5+i/30)[0]
      if(i>23){costs.push(performance.now()-start);frames.push(tick-prev)}
      prev=tick
    }
    const p95=a=>a.sort((x,y)=>x-y)[Math.floor(a.length*.95)].toFixed(1)
    return {prints:n,frame95:p95(frames),draw95:p95(costs),fps:Math.round(1000*frames.length/frames.reduce((a,b)=>a+b,0))}
  })
  console.log('60 moving vehicles in a daytime storm',report)
  assert.ok(report.prints>1500&&report.prints<=(mobile?2600:4800))
  assert.deepEqual(errors,[])
  await save('stress')
  await p.evaluate(()=>window.data.w.destroy())
}
;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    browser=await (process.env.BROWSER==='webkit'?webkit:chromium).launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    await check(browser,'http://127.0.0.1:'+server.address().port+'/')
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
