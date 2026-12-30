// Exercise real input and the live combat renderer. A test-only HTTP route
// exposes the current match to build a late-game scenario quickly. The app
// shipped to users never publishes a game handle or a cheat console.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')
async function check(browser,base,red){
  const touch=!!process.env.MOBILE||!!process.env.TABLET, faction=red?'soviet':'allies',errors=[]
  const context=await browser.newContext({viewport:process.env.TABLET?{width:1180,height:820}:touch?{width:844,height:390}:{width:1440,height:840},hasTouch:touch,isMobile:touch})
  const p=await context.newPage()
  p.setDefaultTimeout(11000)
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
    assert.equal(await p.locator('#support .payload-art').count(),5)
    await p.evaluate(async()=>{
      const {project}=await import('./world.js')
      const {superFor,barrageShells}=await import('./sim.js')
      const b=window.currentMatch(),g=b.g,w=b.world
      b.advance=()=>{}
      b.pointer=null;b.hover=null;b.accum=0
      const hq=b.mine.find(e=>e.type==='hq')
      const pos={x:hq.x+4,y:hq.y-3}
      const center=project(pos)
      w.zoom=w.w<850?.63:1.11
      w.cam={x:center.x-32,y:center.y-(w.w<850?57:115)}
      g.events=[]
      for(const key of ['radio','toast'])document.getElementById(key).hidden=true
      const plate=document.querySelector('#ultimate')
      plate.hidden=false
      plate.querySelector('small').textContent='85s'
      window.frameAt=(kind,age,options={})=>{
        const s={...pos,id:13,owner:0,kind,time:10}
        g.time=10+age
        document.querySelector('#clock').textContent='00:'+String(Math.floor(g.time)).padStart(2,'0')
        g.strikes=age<0?[s]:[]
        w.shells.clear()
        w.tick=null
        const barrage=kind==='barrage',all=barrage?barrageShells(s):[s]
        if(barrage)w.shells.set(13,all.map(e=>({...e,...project(e)})))
        w.effects=all.filter(e=>e.time<=g.time).map((e,i)=>({
          ...e,id:21+i,kind:kind==='paradrop'?'drop':kind,duration:kind==='super'?4.8:barrage?6:1.4,
          p:project(e),radius:superFor(g,0).radius,red:g.factions[0]==='soviet',water:!!options.water
        }))
        b.reduced=!!options.reduced
        b.interacting=!!options.low
        w.paint(b)
        const ctx=w.c,tx=ctx.getTransform()
        if(ctx.globalAlpha!==1||ctx.globalCompositeOperation!=='source-over'||tx.e||tx.f)throw Error('canvas state leaked')
      }
      window.frameAt('super',-3.5)
      await Promise.all(['vapor','mushroom'].map(name=>{
        const img=new Image()
        img.src='assets/'+name+'.webp'
        return img.decode()
      }))
    })
    const snap=async(kind,age,name,options)=>{
      await p.evaluate(args=>window.frameAt(...args),[kind,age,options])
      if(name)await save(name)
    }
    // Compare two render passes with the same map and clock. A missing or
    // empty visual effect should fail the check even if Canvas never throws.
    const changed=await p.evaluate(()=>{
      const b=window.currentMatch(),w=b.world
      const sample=()=>{
        const d=document.createElement('canvas')
        d.width=160;d.height=92
        const ctx=d.getContext('2d')
        ctx.drawImage(w.c.canvas,0,0,160,92)
        return ctx.getImageData(0,0,160,92).data
      }
      return [['super',.32],['super',1.05],['drop',-1.4],['paradrop',-1.5],['barrage',.51]].map(([k,t])=>{
        window.frameAt(k,t)
        const a=sample()
        w.effects=[];w.shells.clear();b.g.strikes=[]
        w.paint(b)
        const base=sample()
        let total=0
        for(let i=0;i<a.length;i+=4)if(Math.abs(a[i]-base[i])+Math.abs(a[i+1]-base[i+1])+Math.abs(a[i+2]-base[i+2])>52)total++
        return total
      })
    })
    assert.ok(changed.every(n=>n>28),'missing visual layer '+changed)
    await snap('super',-.35,'incoming')
    await snap('super',.31,'impact')
    await snap('super',1.04,'strike')
    await snap('super',2.08,'cloud')
    await snap('super',3.29,'ash')
    await snap('super',1.01,'reduced',{reduced:true,low:true})
    await snap('super',4.9)
    if(!red){
      await snap('drop',-2.34,'flyover')
      await snap('drop',-1.28,'drop')
      await snap('paradrop',-1.88,'paradrop')
      await snap('drop',.12,'touchdown')
      await snap('barrage',-.13,'shell')
      await snap('barrage',.48,'barrage')
      await snap('barrage',.63,'water',{water:true})
      await snap('barrage',1.3,'craters')
      for(const kind of ['drop','barrage','paradrop'])await snap(kind,-.85,null,{low:true,reduced:true})
    }
    assert.deepEqual(errors,[])
    console.log('OK',faction,touch?'touch':'desktop','payload icons, countdown, strike, residuals, reduced motion')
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
   for(const red of [false,true])await check(b,base,red)
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
