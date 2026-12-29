// Start real skirmishes via the deployment screen. Only the test harness
// can inspect the running battle. Touch gestures use the browser's input stack.
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

async function gestures(p,act){
  const cdp=await p.context().newCDPSession(p)
  const finger=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{id:1,x,y}]})
  const selected=()=>p.evaluate(()=>Array.from(window.gameplay().selected))
  const hold=async q=>{
    await finger('touchStart',q.x,q.y)
    await p.waitForTimeout(425)
    await finger('touchEnd')
  }
  const targets=await p.evaluate(()=>{
    const b=window.gameplay(),w=b.world,targets=[]
    for(const e of b.mine.filter(u=>['scout','tank','rifle'].includes(u.type))){
      for(const h of [12,6,0,17]){
        const q=w.to(e)
        q.y-=w.zoom*h
        if(document.elementFromPoint(q.x,q.y)===w.canvas&&w.pick(q,true)?.id===e.id){
          targets.push({...q,id:e.id});break
        }
      }
    }
    return targets
  })
  assert.ok(targets.length>=2,'Two starting units visible to the player')
  const [one,two]=targets
  await p.touchscreen.tap(one.x,one.y)
  assert.deepEqual(await selected(),[one.id])
  await hold(two)
  assert.deepEqual(await selected(),[one.id,two.id])
  await hold(two)
  assert.deepEqual(await selected(),[one.id])
  await act('tab','build')
  await act('produce','power')
  await p.evaluate(async()=>{
    const b=window.gameplay(),{step}=await import('./sim.js')
    for(let i=0;i<300;i++)step(b.g)
    b.hud()
  })
  await act('queue','build')
  const {x,y,right,cam}=await p.evaluate(()=>{
    const {world:w}=window.gameplay()
    return {x:w.w*.48,y:w.h*.6,right:w.w-4,cam:w.cam.x}
  })
  await finger('touchStart',x,y)
  await p.waitForFunction(()=>window.gameplay().drag?.precise)
  await finger('touchMove',right,y)
  await p.waitForFunction(cam=>window.gameplay().world.cam.x>cam+15,cam)
  await finger('touchEnd')
  assert.equal(await p.evaluate(()=>{
    const b=window.gameplay()
    return !!b.ghost&&b.place==='power'&&b.readyFor('build')==='power'
  }),true,'Drag release must not place the building')
  await act('close')
  await cdp.detach()
  console.log('PASS touch toggle, precision drag, map edge panning, release without committing')
}

async function run(browser,base,countries,country,width,height,formation,faction=countries[country].faction){
  const touch=width<=1024,random=country==='random'
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
  p.setDefaultTimeout(8000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.gameplay=()=>battle;'})
  })
  await p.addInitScript(()=>localStorage.setItem('rift.preferences',JSON.stringify({mute:true})))
  const act=(key,value)=>p.locator('[data-act="'+key+'"]'+(value!=null?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const shot=async name=>{
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,name+'.png')})
  }
  const bot=(id,key)=>p.locator('.ai-slot[data-id='+id+'] [data-bot='+key+']')
  const fit=async()=>{
    const overflow=await p.locator('#dialog').evaluate(el=>el.scrollWidth-el.clientWidth)
    assert.ok(overflow<=1,'horizontal overflow '+overflow)
  }
  try{
    await p.goto(base)
    await act('solo')
    await act('faction',faction)
    await act('country',country)
    await act('formation',formation)
    if(country==='korea')await act('seed',5)
    await fit()
    assert.equal(await p.locator('.nation.active').getAttribute('data-value'),country)
    assert.equal(await p.locator('.nation').count(),1+Object.values(countries).filter(c=>c.faction===faction).length)
    const overflow=await p.locator('.nation').evaluateAll(items=>items.map(el=>el.scrollWidth-el.clientWidth))
    assert.ok(overflow.every(px=>px<=1),'country card overflow '+overflow)
    if(random)await shot('random-'+width)
    if(country==='germany'||country==='cuba')await shot(country)
    if(country==='france'||country==='iraq')await shot(country==='france'?'solo':'phone')
    await act('configureBots')
    await fit()
    const cpu=country==='france'?'libya':'france'
    await bot('enemy0','country').selectOption(cpu)
    await bot('enemy0','level').selectOption('hard')
    if(formation==='1v8'){
      await bot('enemy7','country').selectOption('uk')
      await bot('enemy7','level').selectOption('normal')
    }
    if(formation==='4v4'){
      await bot('ally1','country').selectOption('iraq')
      if(!random)await shot('bots')
    }
    if(random){
      await act('randomBots')
      assert.ok(await p.locator('.ai-slot').evaluateAll(els=>els.every(el=>el.querySelector('[data-bot=country]').value==='random:'+el.dataset.faction)))
      await bot('enemy0','country').selectOption('random:soviet')
      await bot('ally1','country').selectOption('random:allies')
      await shot('random-bots-'+width)
    }
    await act('back')
    await act('configureBots')
    assert.equal(await bot('enemy0','country').inputValue(),random?'random:soviet':cpu)
    assert.equal(await bot('enemy0','level').inputValue(),'hard')
    const slots=await p.locator('.ai-slot').evaluateAll(els=>els.map(el=>({
      country:el.querySelector('[data-bot=country]').value,level:el.querySelector('[data-bot=level]').value})))
    await act('back')
    await act('deploy')
    await p.waitForFunction(()=>window.gameplay()?.g.time>.3)
    const state=await p.evaluate(()=>{
      const b=window.gameplay(),g=b.g
      return {countries:g.countries,factions:g.factions,bots:g.bots,catalog:Object.values(b.catalogues).flat()}
    })
    if(random){
      assert.deepEqual(state.factions,[faction,...slots.map(s=>s.country.split(':')[1])])
      assert.ok(state.countries.every(id=>Object.hasOwn(countries,id)))
    }else assert.deepEqual(state.countries,[country,...slots.map(s=>s.country)])
    assert.deepEqual(state.bots,[null,...slots.map(s=>s.level)])
    assert.deepEqual(state.factions,state.countries.map(id=>countries[id].faction))
    const rolled=state.countries[0],def=countries[rolled]
    for(const [id,c] of Object.entries(countries)){
      assert.equal(state.catalog.includes(c.special),id===rolled,c.special)
    }
    assert.equal(await p.locator('#nation').textContent(),def.name)
    await act('national')
    const card=p.locator('#catalog .national-focus')
    assert.equal(await card.getAttribute('data-value'),def.special)
    const inside=await card.evaluate(el=>{
      const r=el.getBoundingClientRect(),c=el.parentElement.getBoundingClientRect()
      return r.top>=c.top-1&&r.bottom<=c.bottom+1
    })
    assert.ok(inside,'National shortcut should reveal the card')
    assert.equal(state.catalog.includes('sniper'),false)
    assert.equal(state.catalog.includes('mortar'),def.faction==='soviet')
    assert.equal(state.catalog.includes('grenadier')||state.catalog.includes('blastTank'),false)
    await act('national')
    assert.equal(await card.getAttribute('data-value'),def.special)
    assert.equal(await p.evaluate(()=>Object.entries(window.gameplay().me).some(([k,q])=>k.endsWith('Queue')&&q.length)),false)
    if(country==='iraq'||country==='libya')await shot(country==='iraq'?'shortcut':'compact')
    if(country==='iraq'&&browser.browserType()===chromium)await gestures(p,act)
    assert.deepEqual(errors,[])
    console.log('PASS',width,height,formation,country,def.special,'selection, CPU seats, exclusive catalogue, shortcut')
  }catch(e){
    await shot('failure-'+country)
    console.error(country,errors)
    throw e
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const {COUNTRIES}=await import('../public/countries.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    for(const row of [['random',568,320,'4v4','allies'],['random',844,390,'4v4','soviet'],
      ['germany',844,390,'2v2'],['cuba',1366,768,'1v1'],
      ['france',1440,860,'4v4'],['iraq',844,390,'2v2'],['libya',568,320,'1v8'],
      ['uk',568,320,'1v1'],['korea',1024,768,'1v1'],['usa',1366,768,'1v3'],['ussr',812,375,'3v3']]){
      await run(browser,'http://127.0.0.1:'+server.address().port+'/',COUNTRIES,...row)
    }
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
