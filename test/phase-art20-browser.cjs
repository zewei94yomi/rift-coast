// Deterministic live map and real orders. The test harness is served on a
// throwaway path so no simulation or drawing controls are exposed in play.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const fs=require('node:fs')
const path=require('node:path')
const {chromium,webkit}=require('playwright')

async function check(browser,url,army){
  const mobile=army==='soviet',width=mobile?844:1152,height=mobile?390:620
  const page=await browser.newPage({viewport:{width,height},isMobile:mobile,hasTouch:mobile})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
  try{
    await page.route(url,r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;overflow:hidden"><canvas style="width:100vw;height:100vh;display:block"></canvas>'}))
    await page.goto(url)
    const result=await page.evaluate(async army=>{
      const {createGame,command,updateBase,spawn,step}=await import('./sim.js')
      const {World,project}=await import('./world.js')
      const {createCombatMixer}=await import('./combat-sound.js')
      const {portrait}=await import('./portraits.js')
      const {trimEffects}=await import('./engagement.js')
      const {phaseDuration}=await import('./phase-effects.js')
      const expected=army==='allies'?['chronoOut','chronoIn']:['curtain']
      const g=createGame({seed:11,ai:false,factions:[army]})
      spawn(g,0,'phaseLab',75.5,77.5)
      spawn(g,0,'power',73,73)
      const units=[[78.5,81.5],[79.5,81.5],[78.5,82.5]].map(([x,y])=>spawn(g,0,'tank',x,y))
      updateBase(g);step(g)
      g.players[0].phaseCharge=100
      const source={x:78.5,y:81.5},dest={x:82.5,y:78.5}
      const ally=army==='allies',target=ally?{...dest,from:source}:source
      const w=new World(document.querySelector('canvas'),g,0)
      const b={g,selected:new Set(),reduced:false,accum:0}
      const centre=project(ally?{x:80,y:80}:source)
      w.zoom=Math.min(w.w/772,w.h/392)
      w.cam={x:centre.x,y:centre.y-68}
      const cues=[]
      const advance=w.stage.advance.bind(w.stage)
      w.stage.advance=(t,v,play,speed)=>advance(t,v,name=>cues.push(name),speed)
      const card=new Image()
      card.src=portrait('phaseLab',army).match(/url\(([^)]*)\)/)[1]
      await card.decode()
      const thumbs={}
      function draw(key){
        w.paint(b,1/60)
        const c=w.c
        if(c.globalAlpha!==1||c.globalCompositeOperation!=='source-over')throw Error('canvas state leak')
        if(key)thumbs[key]=c.canvas.toDataURL('image/jpeg',.92)
      }
      const sample=document.createElement('canvas')
      sample.width=256;sample.height=124
      const ctx=sample.getContext('2d',{willReadFrequently:true})
      function read(){
        ctx.drawImage(w.canvas,0,0,sample.width,sample.height)
        return ctx.getImageData(0,0,sample.width,sample.height).data
      }
      function delta(scene){
        const pixels=read()
        let count=0
        for(let i=0;i<scene.length;i+=4)if(Math.abs(scene[i]-pixels[i])+Math.abs(scene[i+1]-pixels[i+1])+Math.abs(scene[i+2]-pixels[i+2])>65)count++
        return count
      }
      draw()
      const base=read()
      b.mode='phase';b.aim=source
      draw('source')
      const marked=delta(base)
      if(ally){
        b.phaseFrom=source;b.aim=dest
        draw('landing')
      }
      b.mode=b.aim=b.phaseFrom=null
      const ok=command(g,0,{kind:'phase',...target})
      if(ok!==true)throw Error(ok)
      step(g)
      draw()
      for(let i=0;i<7;i++)step(g)
      draw('active')
      const active=read()
      const effects=w.effects
      w.effects=[]
      draw()
      const cast=delta(active)
      w.effects=effects
      b.reduced=b.interacting=true
      draw('lean')
      b.reduced=b.interacting=false
      for(let i=0;i<46;i++)step(g)
      draw('after')
      const expired=w.effects.every(e=>!phaseDuration[e.kind])
      const after=read()
      const timer=units[0].ironUntil
      for(const u of units)u.ironUntil=u.phaseUntil=0
      draw()
      const tint=delta(after)
      let reflected=0
      if(!ally){
        for(const u of units)u.ironUntil=timer
        const enemy=spawn(g,1,'tank',82.5,79.5),victim=units[1]
        const hp=victim.hp
        updateBase(g)
        command(g,1,{kind:'attack',ids:[enemy.id],target:victim.id})
        step(g)
        draw()
        const shell=w.effects.find(e=>e.deflected&&e.source===enemy.id)
        if(!shell||victim.hp!==hp)throw Error('Shield did not intercept shell')
        for(let i=0;i<6;i++){step(g);draw()}
        draw('reflection')
        const impact=read()
        shell.deflected=false
        draw()
        reflected=delta(impact)
        expected.push('deflect')
      }
      w.destroy()
      // Offline audio test proves each time-aligned cue is audible even
      // without autoplay permissions or a physical audio device.
      const energy=[]
      for(const name of expected){
        const Ctx=window.OfflineAudioContext||window.webkitOfflineAudioContext
        const ac=new Ctx(2,48000,24000)
        const mixer=createCombatMixer(ac,ac.destination)
        if(!mixer.play(name,.2,.15,1))throw Error(name+' missing')
        const buffer=await ac.startRendering()
        const data=buffer.getChannelData(0)
        energy.push(data.reduce((sum,x)=>sum+x*x,0))
      }
      const burst=expected.filter(kind=>phaseDuration[kind]).map(kind=>({kind}))
      const scene=trimEffects([...burst,...Array.from({length:290},()=>({kind:'shot'}))])
      return {thumbs,marked,cast,tint,expired,reflected,cues:cues.filter(key=>expected.includes(key)),energy,kept:burst.every(e=>scene.includes(e)),card:card.naturalWidth}
    },army)
    if(process.env.PREVIEW_DIR){
      fs.mkdirSync(process.env.PREVIEW_DIR,{recursive:true})
      for(const [name,src] of Object.entries(result.thumbs)){
        fs.writeFileSync(path.join(process.env.PREVIEW_DIR,'phase-'+army+'-'+name+'.jpg'),Buffer.from(src.split(',')[1],'base64'))
      }
    }
    delete result.thumbs
    console.log(browser.browserType().name(),army,result)
    assert.deepEqual(errors,[])
    assert.equal(result.card,320)
    assert.ok(result.marked>80&&result.cast>180)
    assert.ok(result.expired&&result.kept)
    if(army==='soviet')assert.ok(result.tint>40&&result.reflected>3)
    assert.deepEqual(result.cues,army==='allies'?['chronoOut','chronoIn']:['curtain','deflect'])
    assert.ok(result.energy.every(n=>Number.isFinite(n)&&n>1))
  }finally{await page.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let b
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    b=await engine.launch({channel:process.env.CHANNEL||undefined})
    const url='http://127.0.0.1:'+server.address().port+'/'
    for(const army of ['allies','soviet'])await check(b,url,army)
  }finally{
    await b?.close()
    server.closeAllConnections()
    server.close()
  }
})().catch(e=>{console.error(e);process.exitCode=1})
