// Exercise real input and the live combat renderer. A test-only HTTP route
// exposes the current match to build a late-game scenario quickly. The app
// shipped to users never publishes a game handle or a cheat console.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')
async function check(browser,base){
  const touch=!!process.env.MOBILE||!!process.env.TABLET, faction='allies',errors=[]
  const context=await browser.newContext({deviceScaleFactor:touch?2:1,viewport:process.env.TABLET?{width:1180,height:820}:touch?{width:844,height:390}:{width:1480,height:820},hasTouch:touch,isMobile:touch})
  const p=await context.newPage()
  p.setDefaultTimeout(18000)
  if(process.env.THROTTLE){
    const session=await context.newCDPSession(p)
    await session.send('Emulation.setCPUThrottlingRate',{rate:Number(process.env.THROTTLE)})
  }
  const press=(action,value)=>p.locator('[data-act="'+action+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const save=async name=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,faction+'-'+name+'.png')})}
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    const body=(await response.text())+'\nwindow.currentMatch=()=>battle;'
    await route.fulfill({response,body})
  })
  try{
    await p.goto(base)
    await press('solo')
    await press('faction',faction)
    await press('seed',4)
    await press('deploy')
    await p.waitForSelector('#catalog button')
    await p.waitForFunction(()=>window.currentMatch()?.g.time>.4)
    await p.evaluate(async()=>{
      const {project}=await import('./world.js')
      const {spawn}=await import('./sim.js')
      const b=window.currentMatch(),g=b.g,w=b.world
      b.advance=()=>{}
      b.pointer=null;b.hover=null;b.accum=0
      b.send=()=>{} // Feed timed snapshots, as a LAN client receives them.
      g.factions=['allies','soviet']
      const origin={x:21.5,y:55.5},center=project(origin)
      w.cam={x:center.x,y:center.y-53}
      w.zoom=Math.min(w.w/660,w.h/407,1.84)
      for(const key of ['toast','radio'])document.getElementById(key).hidden=true
      const point=(x,y)=>({x:origin.x+x/80+y/40,y:origin.y-x/80+y/40})
      let units,events,uid
      window.tape=[]
      const play=w.stage.advance.bind(w.stage)
      w.stage.advance=(t,v,send,speed)=>play(t,v,(name,pan,distance,rate)=>{
        window.tape.push({name,pan,distance,rate,t:t-50})
        send(name,pan,distance,rate)
      },1)
      window.setup=(scene)=>{
        w.tick=null;w.history.clear();w.recoil.clear();w.imprints.prints=[];w.imprints.pits=[]
        w.stage.pending=[];w.lastEvent=0;w.effects=[];w.lastFog=-1
        units=[];events=[];uid=300;g.entities=[];g.events=[]
        window.tape=[]
        const unit=(type,owner,x,y,bearing)=>{
          const pos=point(x,y)
          const e=spawn(g,owner,type,pos.x,pos.y)
          e.angle=e.turretAngle=bearing??(owner?2.35:-.78)
          units.push(e)
          return e
        }
        const shoot=(time,a,z,kill=false)=>{
          events.push({time:50+time,kind:'shot',type:a.type,x:a.x,y:a.y,tx:z.x,ty:z.y,targetType:z.type,
            owner:a.owner,source:a.id,kill:kill?z:null})
        }
        const target=unit(scene==='building'?'factory':'tank',1,125,-10)
        if(scene==='coil'){
          target.owner=0
          const coil=unit('teslaTank',1,-142,12,-.78)
          const scout=unit('scout',0,179,41)
          unit('rocket',0,229,25)
          unit('tank',1,-235,50,-.78)
          unit('rifle',1,-203,-62)
          shoot(.2,coil,target)
          shoot(.2,coil,scout)
          Object.assign(events.at(-1),{x:target.x,y:target.y,jump:1,jumpFrom:'tank'})
          shoot(.84,target,coil)
        }else if(scene==='armor'){
          const a=unit('tank',0,-155,16),b=unit('tank',0,-191,-61),d=unit('tankHunter',0,-96,95)
          const enemy=unit('assault',1,233,76)
          shoot(.21,a,target);shoot(.51,target,b);shoot(.87,b,target)
          shoot(1.08,enemy,b);shoot(1.42,d,enemy);shoot(1.86,a,target,true)
          shoot(2.36,enemy,a);shoot(2.65,d,enemy,true)
        }else if(scene==='missiles'){
          const a=unit('aa',0,-190,11),b=unit('rocket',0,-114,-70),truck=unit('arty',1,229,65)
          const c=unit('aa',0,-152,99)
          for(let j=0;j<3;j++){shoot(.22+j*.15,a,target);shoot(.75+j*.15,c,truck)}
          shoot(.45,truck,a);shoot(1.18,b,target);shoot(1.68,target,c);shoot(2.17,truck,c,true)
          for(let j=0;j<3;j++)shoot(2.28+j*.15,a,truck,j===2)
        }else if(scene==='air'){
          target.owner=0
          const plane=unit('fighter',1,-173,-20,-.61)
          const scout=unit('scout',0,34,59,2.45)
          const tank=unit('tank',0,225,75,2.46)
          const jet=unit('falcon',0,183,-103,2.93)
          const truck=unit('arty',1,-69,70,-.63)
          shoot(.49,plane,target,true);shoot(.84,truck,tank)
          shoot(1.72,jet,truck);shoot(1.87,jet,truck,true)
          shoot(2.58,plane,scout,true)
        }else if(scene==='building'){
          const left=unit('tank',0,-165,9),big=unit('siegeGun',0,-256,101,-.97)
          const second=unit('arty',0,-109,-111,-.22)
          unit('power',1,22,-155);unit('barracks',1,202,120)
          shoot(.15,left,target);shoot(.61,second,target);shoot(1.31,big,target,true)
        }else if(scene==='stress'){
          units=[];g.entities=[]
          for(let i=0;i<72;i++)unit(['tank','aa','tank','rocket','rifle','assault'][i%6],i%2,
            (i%2?1:-1)*(52+38*(Math.floor(i/2)%6)),Math.floor(i/12)*58-156)
          for(let j=0;j<9;j++)for(let i=0;i<units.length;i++){
            shoot((j+i%13/13)*1.08,units[i],units[(71-i)])
          }
        }
        // Give every simulated event a stable number, and retain the round
        // that kills each casualty for the delayed presentation check.
        const ordered=[]
        for(const shot of events.sort((a,b)=>a.time-b.time)){
          const z=shot.kill
          delete shot.kill;shot.id=++uid
          ordered.push(shot)
          if(z){
            z.died=shot.time
            ordered.push({id:++uid,cause:shot.id,time:shot.time,kind:'explosion',x:z.x,y:z.y,type:z.type,
              owner:z.owner,angle:z.angle,turretAngle:z.turretAngle})
          }
        }
        events=ordered
      }
      let last=0
      window.drawAt=(t,stress=false)=>{
        const start=performance.now()
        g.time=50+t
        g.events=events.filter(e=>e.time<=g.time&&e.time>=g.time-.6)
        g.entities=units.filter(e=>!e.died||e.died>g.time)
        if(!stress)for(const e of g.entities){
          const shot=events.find(s=>s.source===e.id&&s.time>=g.time-.43)
          if(shot){
            e.turretAngle=Math.atan2(shot.ty-e.y,shot.tx-e.x)
            if(e.type==='fighter'||e.type==='falcon')e.angle=e.turretAngle
          }
        }
        const span=stress?Math.min(.14,Math.max(.001,(start-last)*.001)):1/60
        last=start
        w.paint(b,span)
        if(w.c.globalAlpha!==1||w.c.globalCompositeOperation!=='source-over')throw Error('state leak')
        return [performance.now()-start,w.effects.length]
      }
    })
    for(const [scene,times] of Object.entries({coil:[.28,.38,1.23],armor:[.28,1.17,2.20,2.53,3.8],missiles:[.475,.94,2.5],air:[.8,1.17,2.19,2.56],building:[1.87,2.19,2.74,4.2]})){
      await p.evaluate(name=>window.setup(name),scene)
      let prev=0
      for(const time of times){
        await p.evaluate(([from,t])=>{
          for(let n=from+.05;n<t;n+=.05)window.drawAt(n)
          window.drawAt(t)
        },[prev,time])
        prev=time
        await save(scene+'-'+time)
      }
      const tape=await p.evaluate(()=>window.tape)
      assert.ok(tape.length>1,scene+' did not trigger combat audio')
      if(scene==='coil')assert.equal(tape.filter(e=>e.name==='tesla').length,1)
      if(scene==='building'){
        const at=name=>tape.find(e=>e.name===name)?.t
        assert.ok(Math.abs(at('building')-1.77)<.06)
        assert.ok(Math.abs(at('collapse')-2.32)<.06)
      }
      if(scene==='air')assert.ok(tape.some(e=>e.name==='drop')&&tape.some(e=>e.name==='bomb'))
      console.log(scene,tape.map(e=>e.name).join(' '))
    }
    const stats=await p.evaluate(async()=>{
      window.setup('stress')
      const frames=[],costs=[]
      let last,peak=0
      for(let i=0;i<145;i++){
        const timestamp=await new Promise(resolve=>requestAnimationFrame(resolve))
        const [cost,count]=window.drawAt(i/25,true)
        if(i>24){frames.push(timestamp-last);costs.push(cost)}
        peak=Math.max(peak,count)
        last=timestamp
      }
      const at=(arr,k)=>Math.round(arr.sort((a,b)=>a-b)[Math.floor(arr.length*k)]*10)/10
      const fps=Math.round(1000*frames.length/frames.reduce((a,b)=>a+b,0))
      return {peak,fps,medianFrame:at(frames,.5),p95Frame:at(frames,.95),p95Render:at(costs,.95)}
    })
    console.log('72-unit crossfire',stats)
    assert.ok(stats.peak<=240&&stats.peak>20)
    await save('stress')
    // A final on-screen building must get its collapse before the modal,
    // even when the server no longer sends simulation time.
    await p.evaluate(()=>{
      window.setup('building')
      for(let i=0;i<=27;i++)window.drawAt(i*.05)
      const b=window.currentMatch()
      b.reduced=false
      b.g.winner=0
    })
    await p.waitForSelector('[data-screen=result]')
    assert.ok(await p.evaluate(()=>window.currentMatch().world.finishTime>1))
    await save('finish')
    assert.deepEqual(errors,[])
  }catch(e){
    await save('failure')
    console.log('browser errors',errors)
    throw e
  }finally{await context.close()}
}
;(async()=>{
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const base='http://127.0.0.1:'+server.address().port+'/'
 let b
 try{
   const engine=process.env.BROWSER==='webkit'?webkit:chromium
   b=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
   await check(b,base)
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
