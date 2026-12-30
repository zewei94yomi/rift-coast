// Exercise the real IndexedDB transactions and page reloads in a fresh
// browser context. Only the test response exposes the active battle.
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright')
const engine=process.env.BROWSER==='webkit'?webkit:chromium

async function inspect(browser,url,width,height,inset=0){
  const touch=width<=1024
  const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch})
  p.setDefaultTimeout(8500)
  const errors=[]
  p.on('pageerror',err=>errors.push(err.message))
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.battleView=()=>battle;'})
  })
  const hit=locator=>locator[touch?'tap':'click']()
  const act=(key,value)=>hit(p.locator('[data-act="'+key+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first())
  const load=async()=>{
    await p.goto(url)
    await p.waitForFunction(()=>!!window.battleView)
    await p.evaluate(inset=>{
      for(const side of ['left','right'])document.documentElement.style.setProperty('--'+side,inset+'px')
      if(inset)document.documentElement.style.setProperty('--bottom','21px')
    },inset)
  }
  const stats=()=>p.evaluate(()=>{
    const b=battleView(),g=b.g,m=g.mission
    return {time:g.time,seed:g.seed,tab:b.tab,selected:[...b.selected],groups:b.groups,
      known:b.world.fog.known.reduce((n,v)=>n+Number(v!==0),0),jobs:b.me.buildQueue.map(item=>item.type),
      mission:m?.id,stage:m?.stage,route:m?.route,reply:!!m?.replyBy}
  })
  const waitForSlot=slot=>p.waitForFunction(async slot=>{
    const {slots}=await import('./checkpoint.js')
    return (await slots()).some(meta=>meta.slot===slot)
  },slot)
  const restore=async slot=>{
    await waitForSlot(slot)
    await load()
    await p.waitForSelector('#continueSlot:visible')
    const stored=await p.evaluate(async slot=>{
      const {slots,loadSlot}=await import('./checkpoint.js')
      const meta=(await slots()).find(row=>row.slot===slot)
      const {game,view}=await loadSlot(slot)
      return [meta.time===game.time,meta.seed===game.seed,meta.stage===game.mission?.stage,
        view.known instanceof Uint32Array,view.selected.every(id=>game.entities.some(unit=>unit.id===id))]
    },slot)
    assert.ok(stored.every(Boolean),'stored metadata, selection and fog must match the saved game')
    await act('saves')
    await p.waitForSelector('#saveSlots .slot-entry')
    const visible=await p.evaluate(()=>{
      const dialog=document.getElementById('dialog')
      return dialog.scrollWidth<=dialog.clientWidth+2&&[...dialog.querySelectorAll('.slot-entry')].every(el=>{
        const r=el.getBoundingClientRect()
        return r.width>80&&r.height>=40&&r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1
      })
    })
    assert.ok(visible,'all slots must be legible and fit the viewport at '+width)
    await act('resumeSlot',slot)
    await p.waitForFunction(()=>!!battleView())
    return stats()
  }
  try{
    await load()
    assert.equal(await p.evaluate(async()=>(await (await import('./checkpoint.js')).slots()).length),0)
    assert.equal(await p.locator('#continueSlot').isVisible(),false)
    await act('solo');await act('seed','11');await act('deploy')
    await p.waitForFunction(()=>battleView()?.g.time>.3)
    await act('all')
    await p.keyboard.press('Control+Digit3')
    await act('produce','power');await act('produce','barracks');await act('tab','vehicle')
    await act('pause')
    const prior=await stats()
    assert.ok(prior.selected.length>=2&&prior.known>0)
    assert.deepEqual(prior.groups[3],prior.selected)
    assert.deepEqual(prior.jobs,['power','barracks'])
    await act('saveSlot')
    await waitForSlot('solo')
    const restored=await restore('manual')
    for(const k of ['tab','selected','groups','jobs','seed'])assert.deepEqual(restored[k],prior[k])
    assert.ok(restored.known>=prior.known&&restored.time>=prior.time)
    await p.waitForFunction(t=>battleView().g.time>t+.1,restored.time)
    await load()
    await act('campaign');await act('front','west');await act('chapter','dunkirk');await act('challenge','easy')
    await act('launch')
    await hit(p.locator('#skipCinema'))
    await p.waitForFunction(()=>battleView()?.g.time>.5)
    await p.evaluate(async()=>{
      const b=battleView(),g=b.g,{step,command}=await import('./sim.js'),{updateMission}=await import('./missions.js')
      const scouts=b.mine.filter(e=>e.type==='scout')
      for(let i=0;i<2;i++)command(g,0,{kind:'move',ids:[scouts[i].id],...g.mission.markers[i]})
      for(let i=0;i<1200&&!g.mission.replyBy;i++){step(g);updateMission(g,.05)}
    })
    await p.waitForSelector('.fork')
    const priorWire=await stats()
    assert.ok(priorWire.reply)
    await waitForSlot('wire')
    await act('flankOrder','1')
    await p.waitForFunction(()=>battleView().g.mission.route===1)
    const wire=await restore('wire')
    await p.waitForSelector('.fork')
    assert.equal(wire.stage,priorWire.stage)
    assert.ok(wire.reply)
    await p.waitForTimeout(130)
    assert.equal((await stats()).time,wire.time)
    await act('flankOrder','0')
    await p.waitForFunction(()=>battleView().g.mission.route===0)
    // Wait for the write transaction itself; a successful tap only
    // changes the live state, the autosave happens in the next frame.
    await p.evaluate(async()=>{
      const {loadSlot}=await import('./checkpoint.js')
      const limit=performance.now()+6000
      while((await loadSlot('campaign')).game.mission.route!==0){
        if(performance.now()>limit)throw Error('branch was not saved')
        await new Promise(done=>setTimeout(done,70))
      }
    })
    const chapter=await restore('campaign')
    assert.equal(chapter.mission,'dunkirk')
    assert.equal(chapter.route,0)
    assert.equal(chapter.reply,false)
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),width,height,'menu, manual snapshot, fog, teams, queues, radio pause, branch and autosave')
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js'),server=createLanServer()
  server.listen(0,'127.0.0.1');await once(server,'listening')
  let browser
  try{
    browser=await engine.launch({channel:engine===chromium?process.env.CHANNEL:undefined})
    const url='http://127.0.0.1:'+server.address().port+'/'
    for(const dim of [[568,320],[844,390,47],[1024,768],[1366,768]])await inspect(browser,url,...dim)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
