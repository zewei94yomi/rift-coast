// Drive the normal skirmish menu. A test-only response hook reads the active
// game to check CPU seats, mine runs and camera jumps without changing state.
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

async function run(browser,base,width,height,seed,formation,faction){
  const touch=width<=1024
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.setDefaultTimeout(12000)
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.landBattle=()=>battle;'})
  })
  const act=(key,value)=>p.locator('[data-act="'+key+'"]'+(value!=null?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const shot=async name=>{
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+formation+'-'+name+'.png')})
  }
  try{
    await p.goto(base)
    await act('solo')
    const funds=p.locator('#soloStartFunds'),forces=p.locator('#soloStartForces')
    assert.equal(await funds.inputValue(),'medium')
    assert.equal(await forces.inputValue(),'medium')
    const selected=width===568?['low','high']:['high','low']
    await funds.selectOption(selected[0])
    await forces.selectOption(selected[1])
    const superRule=p.locator('#soloSuperWeapons')
    assert.equal(await superRule.isChecked(),true)
    if (width!==568) await superRule.uncheck()
    await act('faction',faction)
    if(!touch){
      await act('seed',8)
      await act('rules','fleet')
    }
    const station=p.locator('#soloRelay')
    assert.equal(await station.isChecked(),false)
    await act('rules','control')
    assert.ok(await station.isChecked()&&await station.isDisabled())
    if (width===844)await act('rules','classic')
    await act('formation',formation)
    await act('seed',seed)
    assert.equal(await p.locator('[data-act=formation].active').getAttribute('data-value'),formation)
    assert.equal(await p.locator('[data-act=rules].active').getAttribute('data-value'),'classic')
    assert.equal(await p.locator('[data-act=rules][data-value=fleet]:visible').count(),0)
    assert.ok(await station.isEnabled()&&!await station.isChecked())
    await station.check()
    await station.uncheck()
    assert.equal(await superRule.isChecked(),width===568)
    assert.deepEqual([await funds.inputValue(),await forces.inputValue()],selected)
    await shot('menu')
    const overflow=await p.locator('#dialog').evaluate(el=>el.scrollWidth-el.clientWidth)
    assert.ok(overflow<2,'Skirmish menu overflowed horizontally by '+overflow)
    await act('deploy')
    await p.waitForSelector('#catalog button')
    await p.waitForFunction(()=>window.landBattle()?.g.time>.4)
    const [us,them]=formation.split('v').map(Number)
    const snapshot=await p.evaluate(()=>{
      const b=window.landBattle(),g=b.g
      return {opening:[g.startFunds,g.startForces],seed:g.seed,teams:g.teams,bots:g.bots,faction:g.factions[0],slots:b.world.teams.slice(0,g.teams.length),
        superRule:[g.superWeapons,b.catalogues.defense.includes('superweapon')],
        hq:g.entities.filter(e=>e.type==='hq').length,naval:b.tabs.includes('navy')||b.catalogues.build.includes('shipyard')}
    })
    assert.equal(snapshot.seed,seed)
    assert.ok(await p.evaluate(()=>window.landBattle().g.beacon.disabled&&!window.landBattle().g.control))
    assert.equal(await p.locator('#beacon').isVisible(),false)
    await act('all')
    assert.equal(await p.locator('#orders [data-act=rush]:visible').count(),0)
    assert.deepEqual(snapshot.opening,selected)
    assert.deepEqual(snapshot.superRule,[width===568,width===568])
    assert.equal(snapshot.faction,faction)
    assert.deepEqual(snapshot.teams,[...Array(us).fill(0),...Array(them).fill(1)])
    assert.deepEqual(snapshot.bots,[null,...Array(us+them-1).fill('easy')])
    assert.equal(snapshot.hq,us+them)
    assert.equal(new Set(snapshot.slots).size,us+them)
    assert.equal(snapshot.naval,false)
    assert.equal(await p.locator('#tabs [data-value=navy]:visible,#catalog [data-value=shipyard]:visible,#line-navy:visible').count(),0)
    await shot('start')
    await p.locator('#chartToggle')[touch?'tap':'click']()
    await p.waitForSelector('#theatre')
    const roster=p.locator('#alliance [data-act=homeport]')
    assert.equal(await roster.count(),us+them)
    assert.equal(await roster.filter({hasText:'友军'}).count(),us-1)
    assert.equal(await roster.filter({hasText:'敌军'}).count(),them)
    await shot('chart')
    const destination=us+them-1
    await act('homeport',destination)
    await p.waitForSelector('#chart',{state:'hidden'})
    assert.equal(await p.evaluate(i=>{
      const b=window.landBattle(),home=b.g.entities.find(e=>e.type==='hq'&&e.owner===i)
      return b.world.cam.x===40*(home.x-home.y)&&b.world.cam.y===20*(home.x+home.y)
    },destination),true)
    await act('base')
    await act('produce','barracks')
    await p.waitForSelector('#line-build:not(.empty)')
    await p.waitForFunction(()=>window.landBattle().g.players.every(p=>p.stats.income>0))
    assert.deepEqual(errors,[])
    console.log('PASS',width,height,formation,'map',seed,'no navy, CPU seats, chart, camera, production and mining')
  }catch(e){
    await shot('failure')
    throw e
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const base='http://127.0.0.1:'+server.address().port+'/'
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    await run(browser,base,1366,768,11,'1v8','soviet')
    await run(browser,base,844,390,12,'4v4','allies')
    await run(browser,base,568,320,13,'3v3','soviet')
  }finally{
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
})().catch(e=>{console.error(e);process.exitCode=1})
