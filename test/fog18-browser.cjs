// Verify the actual canvas mask and pick list, including snapshots that
// replace the game before the simulation clock advances.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')

async function check(browser,url,width,height){
  const touch=width<=1024
  const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:touch?2:1})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  try{
    await p.goto(url+'version.js')
    const result=await p.evaluate(async()=>{
      document.head.innerHTML='<meta name="viewport" content="width=device-width,initial-scale=1">'
      document.body.style='margin:0;overflow:hidden'
      document.body.innerHTML='<canvas id="field" style="width:100vw;height:100vh"></canvas>'
      const {FogLayer}=await import('./vision.js')
      const {World,project}=await import('./world.js')
      const {createGame,visible,spawn,surveyTeams}=await import('./sim.js')
      let g=createGame({seed:1,ai:false})
      g.entities=[];g.ores=[];g.events=[]
      const scout=spawn(g,0,'scout',20,20.5),target=spawn(g,1,'tank',22.5,20.5)
      g.ores=[{x:6.5,y:16.5,amount:0},{x:28.5,y:31.5,amount:100}]
      const ally=spawn(g,0,'radar',63,63)
      g={...g,entities:[scout,target]} // Manual snapshots advance outside the simulation.
      const layer=new FogLayer(g,0)
      layer.update(g)
      const ore=layer.ores.map(o=>o.amount)
      const at=(layer,x,y)=>layer.ctx.getImageData(Math.floor(6*x),Math.floor(6*y),1,1).data[3]
      // The simulation can chart ground between two rendered frames.
      // New enemies at the exact centre must still be visible without a
      // scout remaining there, including an update with no new exploration.
      const auth=createGame({seed:1,ai:false})
      const map=new FogLayer(auth,0)
      map.update(auth)
      const x=38.5,y=8.5
      const trail=[at(map,x,y)]
      const recon=spawn(auth,0,'scout',x,y)
      surveyTeams(auth)
      auth.entities=auth.entities.filter(e=>e.id!==recon.id)
      auth.ores=[{x,y,amount:441}]
      map.update(auth)
      trail.push(at(map,x,y),map.ores[0].amount)
      const intruder=spawn(auth,1,'tank',x,y)
      auth.ores[0].amount=376
      auth.time+=.05
      map.update(auth)
      trail.push(map.contacts.includes(intruder),map.ores[0].amount)
      map.destroy()
      const fade=new Set()
      for(let x=33;x<=35;x+=1/6)fade.add(at(layer,x,20.5))
      const centre=project(scout)
      const canvas=document.createElement('canvas')
      canvas.width=canvas.height=72
      const c=canvas.getContext('2d')
      const zoom=[]
      for(const z of [.32,1,2.25]){
        for(const pos of [centre,project({x:44,y:24}),centre]){
          c.setTransform(1,0,0,1,0,0)
          c.clearRect(0,0,72,72)
          c.translate(36,36);c.scale(z,z);c.translate(-pos.x,-pos.y)
          layer.paint(c,0,0,40,20)
          zoom.push(c.getImageData(36,36,1,1).data[3])
        }
      }

      const w=new World(document.getElementById('field'),g,0)
      w.cam=centre
      // Trees on the upper-left shore should never peek outside the fog
      // diamond. Inspect the world-space strip immediately outside the map.
      canvas.width=420;canvas.height=240
      c.translate(2640,-1120)
      w.terrain.draw(c,{left:-2640,top:1120,right:-2220,bottom:1360},1,[],[],true,{reduced:true})
      const strip=c.getImageData(0,0,420,240).data
      let overhang=0
      for(let y=0;y<240;y++)for(let x=0;x<420;x++){
        if(x-2640+2*(1120+y)<-5&&strip[4*(y*420+x)+1]>75)overhang++
      }
      // A caster from a later unit must not darken an earlier unit's hull.
      let inModel=false,overpaint=0
      const drawModel=w.drawModel,drawImage=w.c.drawImage
      w.drawModel=function(...args){
        inModel=true
        try{return drawModel.apply(this,args)}finally{inModel=false}
      }
      w.c.drawImage=function(...args){
        if(inModel){
          const m=this.getTransform()
          if(m.b!==0&&m.b===m.d&&m.a===-m.c)overpaint++
        }
        return drawImage.apply(this,args)
      }
      const b={g,selected:new Set(),reduced:true}
      const seen=()=>{
        w.paint(b,.016)
        return [w.drawn.some(e=>e.id===target.id),w.pick(w.to(target),false)?.id===target.id,at(w.fog,20,20)]
      }
      const contacts=[seen()]
      b.g={...g,entities:[ally,target]}
      contacts.push(seen())
      b.g={...b.g,entities:[{...ally,offline:true},target]}
      contacts.push(seen())
      b.g.ores[1].amount=65
      b.g={...b.g,entities:[{...target,x:44,y:20}]}
      contacts.push(seen())
      ore.push(w.fog.ores[1].amount)
      w.destroy()
      // Force rapid sensor movement, several map borders, radar power flips,
      // loss of all sight and restored survey. Compare every alpha sample
      // against a fresh full raster to detect trails or dirty rectangle seams.
      g.beacon={...g.beacon,disabled:true,owner:0,x:4.5,y:68.5}
      g.entities=[scout,ally]
      let mismatches=0
      const frames=[[.04,.01],[.3,16],[.3,41],[71.99,71.99],[60.1,1.1],[22.1,23.1],[22.3,23.7],[22.2,23.1],[5,5]]
      for(const [i,[x,y]] of frames.entries()){
        scout.x=x;scout.y=y
        scout.rank=i%4
        ally.offline=i%3!==1
        if(i===frames.length-1)g.entities=[]
        g.time+=.05
        layer.update(g)
        const fresh=new FogLayer(g,0)
        fresh.known.set(layer.known)
        fresh.update(g)
        const a=layer.mask.data,d=fresh.mask.data
        for(let k=3;k<a.length;k+=4)if(a[k]!==d[k])mismatches++
        fresh.destroy()
      }
      const noRelay=visible(g,0,g.beacon.x,g.beacon.y)||layer.has(g.beacon.x,g.beacon.y)
      layer.destroy()
      return {trail,contacts,ore,mismatches,zoom,fade:fade.size,noRelay,overhang,overpaint}
    })
    assert.deepEqual(result.trail,[227,0,441,true,376])
    assert.equal(result.overhang,0)
    assert.equal(result.overpaint,0)
    assert.deepEqual(result.ore,[1800,100,65])
    assert.deepEqual(result.contacts,[[true,true,0],[true,true,0],[true,true,0],[false,false,0]])
    assert.deepEqual(result.zoom,[0,227,0,0,227,0,0,227,0])
    assert.ok(result.fade>=6,'the painted boundary must be smoothly graded')
    assert.equal(result.noRelay,false)
    assert.equal(result.mismatches,0)
    assert.deepEqual(errors,[])
    console.log('PASS',width,height,'same-clock contacts, precise ore visibility, feathering, radar, disabled relay, zoom and boundary parity')
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const s=createLanServer()
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  const engine=process.env.BROWSER==='webkit'?webkit:chromium
  const b=await engine.launch(engine===chromium&&process.env.CHANNEL?{channel:process.env.CHANNEL}:{})
  try{
    const url='http://127.0.0.1:'+s.address().port+'/'
    for(const size of [[844,390],[1024,768],[1366,768]])await check(b,url,...size)
  }finally{await b.close();s.closeAllConnections();s.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
