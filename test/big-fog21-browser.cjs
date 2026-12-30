// Exercise the actual LAN lobby, stream decoder, canvas and minimap. Drop
// just the chart fields in the test browser, leaving the host untouched.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')

async function run(browser,url,{seed,formation,width,height,drop=false,solo=false}){
  const touch=width<=1024
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,deviceScaleFactor:2})
  const errors=[]
  p.setDefaultTimeout(15000)
  p.on('pageerror',e=>errors.push(e.stack||e.message))
  const press=(act,value)=>p.locator('[data-act="'+act+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  try{
    if(drop)await p.addInitScript(()=>{
      window.lost=0
      const parse=JSON.parse
      JSON.parse=(...args)=>{
        const msg=parse(...args)
        if(msg?.game?.terrainDelta||msg?.game?.exploration){
          delete msg.game.terrainDelta
          delete msg.game.exploration
          window.lost++
        }
        return msg
      }
    })
    await p.route('**/app.js',async route=>{
      const response=await route.fetch()
      await route.fulfill({response,body:await response.text()+'\nwindow.gameHandle=()=>battle;'})
    })
    await p.goto(url)
    if(solo){
      await press('solo')
      await press('formation',formation)
      await press('seed',seed)
      await press('deploy')
    }else{
      await press('lan')
      await press('create')
      await press('preset',formation)
      await p.waitForSelector('[data-act=preset][data-value="'+formation+'"].active')
      await p.locator('#warMap').selectOption(String(seed))
      await p.waitForFunction(seed=>document.getElementById('warMap').value===String(seed),seed)
      await press('start')
    }
    await p.waitForFunction(()=>window.gameHandle()?.g.time>.6)
    const result=await p.evaluate(async solo=>{
      const {cornerPoint}=await import('./map.js')
      const {allied,step,explorationFor}=await import('./sim.js')
      const b=window.gameHandle(),g=b.g,w=b.world,f=w.fog
      if(solo)while(g.time<13)step(g,.05)
      const at=e=>f.ctx.getImageData(Math.floor(6*e.x),Math.floor(6*e.y),1,1).data[3]
      const maps=[]
      const paint=f.paint
      f.paint=function(ctx,...args){
        maps.push(ctx.canvas===w.canvas?'world':ctx.canvas.id)
        return paint.call(this,ctx,...args)
      }
      w.paint(b,0)
      b.mini.draw(g,b.player,w.view,b.selected,null,f)
      f.paint=paint
      const allies=g.entities.filter(e=>e.hp>0&&allied(e.owner,b.player,g))
      const far=cornerPoint(g.size,g.corners[g.teams.findIndex(t=>t!==g.teams[b.player])],14,g.size-16)
      return {maps,seed:g.seed,size:g.size,bases:allies.filter(e=>e.type==='hq').length,
        dark:allies.filter(e=>at(e)!==0||!f.has(e.x,e.y)).map(e=>e.id),far:at(far),
        chart:explorationFor(g,b.player)?.known.some(Boolean),lost:window.lost||0,night:w.sky.night}
    },solo)
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,'fog-'+seed+'-'+formation+'.png')})
    assert.equal(result.seed,seed)
    assert.equal(result.size,160)
    assert.equal(result.bases,Number(formation[0]))
    assert.deepEqual(result.dark,[])
    assert.equal(result.far,227)
    assert.equal(result.chart,!drop)
    assert.equal(result.lost>0,drop)
    assert.equal(result.night,0)
    assert.ok(result.maps.includes('world')&&result.maps.includes('mini'))
    if(drop&&formation==='2v2')await partialUpdates(p)
    assert.deepEqual(errors,[])
    console.log('PASS',solo?'solo':'LAN',width,formation,result)
  }finally{await p.close()}
}

async function partialUpdates(p){
  const result=await p.evaluate(async()=>{
    const {FogLayer}=await import('./vision.js')
    const {Grid}=await import('./exploration.js')
    const g=window.gameHandle().g
    const own=g.entities.find(e=>e.type==='scout'&&e.owner===0)
    const scout={...own,x:30.5,y:32.5},ally={...own,id:101,owner:1,x:110.5,y:32.5}
    const stranger={...own,id:102,owner:2,x:70.5,y:32.5}
    const sub={...stranger,id:103,type:'submarine',x:37.5}
    const base={...g,entities:[scout,ally,stranger,sub],beacon:{disabled:true,owner:0,x:80,y:85}}
    const fog=new FogLayer(base,0)
    const at=(x,y)=>fog.ctx.getImageData(Math.floor(x*6),Math.floor(y*6),1,1).data[3]
    const frame=chart=>fog.update({...base,chart,entities:base.entities.map(e=>({...e}))})
    frame(undefined)
    const opening=[at(30.5,32.5),at(110.5,32.5),at(70.5,32.5),at(80,85),fog.contacts.length]
    const chart=new Grid(g.size)
    chart.centres=null
    frame(chart)
    const before=fog.version
    for(let i=0;i<40;i++)frame(chart)
    const stationary=fog.version===before
    scout.x=22.5;scout.y=110.5;ally.y=109.5
    frame(chart)
    const moved=[at(30.5,32.5),at(110.5,32.5),at(22.5,110.5),at(110.5,109.5),at(70.5,32.5),at(110.5,70.5)]
    const host=new Grid(g.size)
    host.circle({x:87.5,y:136.5},7)
    chart.known.set(host.known)
    chart.version++
    frame(chart)
    base.entities=[stranger]
    frame(new Grid(g.size))
    const resumed=[at(87.5,136.5),fog.has(87.5,136.5),at(22.5,110.5),at(110.5,109.5),at(70.5,32.5),fog.contacts.length]
    base.beacon.disabled=false
    frame(undefined)
    const owned=at(80,85)
    base.beacon.owner=1
    frame(undefined)
    const retained=at(80,85)
    fog.destroy()
    return {opening,stationary,moved,resumed,owned,retained}
  })
  assert.deepEqual(result,{opening:[0,0,227,227,2],stationary:true,moved:[0,0,0,0,227,227],
    resumed:[0,true,0,0,227,0],owned:0,retained:0})
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const engine=process.env.BROWSER==='webkit'?webkit:chromium
  let browser
  try{
    browser=await engine.launch(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})
    for(const opts of [
      {seed:12,formation:'2v2',width:1920,height:1080,drop:true},
      {seed:12,formation:'1v3',width:844,height:390,drop:true},
      {seed:11,formation:'4v4',width:1024,height:768},
      {seed:13,formation:'1v8',width:1366,height:768,solo:true}
    ])await run(browser,'http://127.0.0.1:'+server.address().port+'/',opts)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
