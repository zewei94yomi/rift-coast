// Verify the visible controls and persisted data using a fresh browser profile.
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright'),{once}=require('node:events')
const wk=process.env.BROWSER==='webkit'
;(async()=>{
  const {createLanServer}=await import('../server.js'),server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port+'/'
  const browser=await (wk?webkit:chromium).launch(wk||!process.env.CHANNEL?{}:{channel:process.env.CHANNEL})
  const p=await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true})
  const act=(key,v)=>p.locator('[data-act="'+key+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first().tap()
  const ready=()=>p.waitForFunction(()=>window.bView?.()?.g.time>0&&!bView().over)
  const waitSlot=slot=>p.waitForFunction(async k=>(await (await import('./checkpoint.js')).slots()).some(r=>r.slot===k),slot)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(13000)
  await p.route('**/app.js',async r=>{
    const response=await r.fetch()
    await r.fulfill({response,body:await response.text()+'\nwindow.bView=()=>battle;'})
  })
  try{
    await p.goto(url)
    await act('solo');await act('seed','8')
    await act('rules','fleet');await act('faction','soviet');await act('country','iraq');await act('level','hard')
    await act('deploy');await ready()
    const read=()=>p.evaluate(()=>{
      const {seed,fleetStart,control,countries,mode,bots,superWeapons}=bView().g
      return {seed,fleetStart,control:!!control,countries,mode,bots,superWeapons}
    })
    const selected=await read()
    assert.ok(selected.seed===8&&selected.fleetStart&&selected.countries[0]==='iraq'&&selected.bots[1]==='hard')
    await act('pause');await act('saveSlot');await waitSlot('manual')
    await p.reload();await act('saves');await act('resumeSlot','manual');await ready()
    assert.deepEqual(await read(),selected)
    await p.evaluate(()=>{
      const g=bView().g
      g.players[0].highlights=[{kind:'mining',time:57,x:7,y:51,label:'矿车无法卸货'}]
      g.winner=1
    })
    await p.locator('[data-screen=result]').waitFor()
    assert.match(await p.locator('.turning-points').innerText(),/矿车无法卸货/)
    if(process.env.PREVIEW_DIR)await p.screenshot({path:process.env.PREVIEW_DIR+'/result.jpg'})
    await act('deploy');await ready()
    assert.deepEqual(await read(),selected)
    await act('pause');await act('saveSlot')
    await p.locator('[data-screen=overwrite]').waitFor()
    await act('back')
    assert.ok(await p.locator('[data-screen=pause]').isVisible())
    await act('saveSlot');await act('overwrite')
    await waitSlot('manualPrevious')
    await act('exit');await act('leave')
    for(const id of ['dunkirk','normandy']){
      await act('campaign');await act('front','west');await act('chapter',id)
      await act('launch');await p.locator('#skipCinema').tap();await ready()
      await p.waitForFunction(async id=>(await (await import('./checkpoint.js')).slots()).find(r=>r.slot==='campaign')?.chapter===id,id)
      await act('pause');await act('exit');await act('leave')
    }
    await act('saves');await act('savePage','old')
    await p.locator('[data-value=campaignPrevious]').waitFor()
    if(process.env.PREVIEW_DIR)await p.screenshot({path:process.env.PREVIEW_DIR+'/saves.jpg'})
    await act('resumeSlot','campaignPrevious');await ready()
    assert.equal(await p.evaluate(()=>bView().g.mission.id),'dunkirk')
    assert.deepEqual(errors,[])
    console.log('Manual confirmation, previous campaign, timeline and fleet rematch passed')
  }finally{await browser.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
