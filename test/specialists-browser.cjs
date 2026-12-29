// Stage the late game through production orders, then verify mouse and touch
// placement, air support and national units on the actual combat screen.
const {chromium,webkit}=require('playwright')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const path=require('node:path')

async function check(browser,base,touch){
  const viewport=touch?{width:844,height:390}:{width:1440,height:860}
  const p=await browser.newPage({viewport,hasTouch:touch,isMobile:touch})
  p.setDefaultTimeout(9500)
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.gameplay=()=>battle;'})
  })
  await p.addInitScript(()=>localStorage.setItem('rift.preferences',JSON.stringify({mute:true})))
  const press=(action,value)=>p.locator('[data-act="'+action+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const screenshot=async name=>{
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,(touch?'mobile-':'')+name+'.png')})
  }

  const field=async({x,y})=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y)
  const card=t=>p.locator('#catalog [data-value='+t+']')
  try{
    await p.goto(base)
    await press('settings')
    const numbers=p.locator('[data-setting=damageNumbers]')
    assert.equal(await numbers.isChecked(),false)
    await numbers[touch?'tap':'click']()
    await press('back')
    await press('solo')
    await press('faction','allies')
    await press('country','usa')
    await press('seed',11)
    await press('deploy')
    await p.waitForSelector('#catalog button')
    await p.evaluate(async()=>{
      const {createGame,command,step,queueFor,canPlace,DEFS}=await import('./sim.js')
      const b=window.gameplay(),g=createGame({seed:11,ai:false,countries:b.g.countries})
      b.snapshot(g)
      g.players[0].money=80000
      const hq=b.mine.find(e=>e.type==='hq')
      const issue=c=>{const ok=command(g,0,c);if(ok!==true)throw Error(ok+' '+JSON.stringify(c))}
      window.site=type=>{
        const off=DEFS[type].size%2/2
        for(let r=2;r<15;r++)for(let x=hq.x-r+off;x<=hq.x+r;x++)for(let y=hq.y-r+off;y<=hq.y+r;y++){
          if(canPlace(g,0,type,x,y))return {x,y}
        }
        throw Error('no space for '+type)
      }
      window.advance=ticks=>{for(let i=0;i<ticks;i++)step(g);b.hud()}
      for(const type of ['barracks','power','factory','radar','power','airfield']){
        issue({kind:'build',type})
        window.advance(400)
        issue({kind:'place',queue:queueFor(type),...window.site(type)})
      }
      b.hud()
    })
    await press('produce','power')
    await press('tab','defense')
    assert.equal(await card('siegeGun').count(),0)
    await press('produce','bunker')
    await p.evaluate(()=>window.advance(400))
    await p.waitForSelector('#line-defense.ready')
    await p.waitForSelector('#line-build.ready')
    await screenshot('dual-ready')
    for(const [queue,type] of [['defense','bunker'],['build','power']]){
      await press('queue',queue)
      const q=await p.evaluate(async type=>{
        const b=window.gameplay(),w=b.world
        if(b.place!==type)throw Error('placing '+b.place+' instead of '+type)
        w.cam=(await import('./world.js')).project(window.site(type))
        return w.to(window.site(type))
      },type)
      await field(q)
      if(touch)await press('confirm')
      await p.waitForFunction(q=>!window.gameplay().me[q+'Queue'].length,queue)
    }
    await press('tab','unit')
    assert.equal(await card('radTrooper').count(),0)
    assert.equal(await card('sharpshooter').count(),0)
    for(const t of ['grenadier','mortar','sniper','sharpshooter','teslaTank'])assert.equal(await card(t).count(),0)
    for(const type of ['engineer','para'])await press('produce',type)
    await press('tab','vehicle')
    assert.equal(await card('blastTank').count(),0)
    assert.equal(await card('falcon').count(),0)
    await press('produce','heli')
    await p.evaluate(async()=>{
      const b=window.gameplay()
      window.advance(400)
      b.world.cam=(await import('./world.js')).project(b.mine.find(e=>e.type==='airfield'))
    })
    for(const type of ['engineer','para','heli','bunker']){
      assert.ok(await p.evaluate(type=>window.gameplay().mine.some(e=>e.type===type),type),type)
    }
    await p.waitForFunction(()=>window.gameplay().world.drawn.some(e=>e.type==='airfield'))
    const aim=await p.evaluate(touch=>{
      const b=window.gameplay(),w=b.world,e=b.mine.find(e=>e.type==='airfield')
      for(const h of [34,50,10,0]){
        const q=w.to(e)
        q.y-=h*w.zoom
        if(w.pick(q,touch)?.id===e.id)return q
      }
      throw Error('unselectable airfield')
    },touch)
    await field(aim)
    await p.waitForSelector('#orders [data-act=paradrop]')
    await press('paradrop')
    const drop=await p.evaluate(async()=>{
      const b=window.gameplay(),w=b.world,{canSupport}=await import('./sim.js')
      for(let x=w.w*.4;x<w.w*.8;x+=8)for(let y=w.h*.4;y<w.h*.75;y+=8){
        const q=w.from({x,y})
        if(document.elementFromPoint(x,y)===w.canvas&&canSupport(b.g,0,'paradrop',q.x,q.y)===true)return {x,y}
      }
      throw Error('no landing zone')
    })
    await field(drop)
    if(touch)await press('confirm')
    await p.waitForFunction(()=>window.gameplay().g.strikes.some(s=>s.kind==='paradrop'))
    await p.waitForTimeout(1750)
    await screenshot('airdrop')
    await p.waitForFunction(()=>window.gameplay().mine.filter(e=>e.type==='para').length===6)
    await press('tab','unit')
    await card('para').scrollIntoViewIfNeeded()
    await screenshot('rangers')
    await press('tab','defense')
    await press('produce','beamTower')
    if(!touch)await p.mouse.move(600,200)
    await p.evaluate(()=>window.advance(300))
    await p.waitForSelector('#line-defense.ready')
    assert.equal(await p.evaluate(()=>window.gameplay().readyFor('defense')),'beamTower')
    // Frame a volley on the eastern approach. Freeze just the test clock so
    // even a slow screenshot sees all the tethers and the damage readout.
    await p.evaluate(async touch=>{
      const b=window.gameplay(),g=b.g,w=b.world
      const {settings}=await import('./audio.js')
      const {project}=await import('./world.js')
      const {DEFS,command}=await import('./sim.js')
      settings.speed=0
      const point=window.site('beamTower')
      if(command(g,0,{kind:'place',queue:'defense',...point})!==true)throw Error('tower placement')
      const tower=b.mine.find(e=>e.type==='beamTower')
      const infantry=b.mine.filter(e=>e.type==='rifle')
      const towers=[tower,...infantry.slice(0,2)]
      for(const [i,[x,y]] of [[22.5,138.5],[18.5,137.5],[21.5,141.5]].entries()){
        Object.assign(towers[i],{x,y,type:'beamTower',hp:DEFS.beamTower.hp})
      }
      Object.assign(infantry[2],{x:24.5,y:140.5,type:'bunker',hp:DEFS.bunker.hp})
      const foe=g.entities.find(e=>e.type==='tank'&&e.owner===1)
      Object.assign(foe,{x:28.5,y:134.5})
      b.choose([tower])
      w.cam=project({x:24.5,y:137.5})
      w.zoom=touch?.82:1.48
      window.advance(4)
    },touch)
    await p.waitForFunction(()=>window.gameplay().world.effects.some(e=>e.kind==='loss'))
    const impact=await p.evaluate(()=>{
      const w=window.gameplay().world
      return {links:w.effects.filter(e=>e.kind==='link').length,loss:w.effects.filter(e=>e.kind==='loss').map(e=>e.value)}
    })
    assert.equal(impact.links,2)
    assert.ok(impact.loss.includes(640))
    await screenshot('linked-towers')
    assert.deepEqual(errors,[])
    console.log('PASS',touch?'touch':'mouse','parallel deployments, national units, airport, five paratroopers, towers and damage labels')
  }catch(e){
    await screenshot('specialists-failure')
    console.log(errors,await p.locator('#toast').textContent())
    throw e
  }finally{await p.close()}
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
   for(const touch of [false,true])await check(b,base,touch)
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
