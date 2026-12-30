// Real LAN rooms, two separate sessions. Only this test may opt into the
// fixed local 8089 instance. No addresses are accepted from the environment.
const {once}=require('node:events')
const path=require('node:path')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright')

async function client(browser,touch,errors) {
  const viewport=touch?{width:844,height:390}:{width:1366,height:768}
  const p=await browser.newPage({viewport,isMobile:touch,hasTouch:touch})
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{
    const url=new URL(r.url())
    if(url.pathname.startsWith('/api/')&&!r.ok())errors.push(url.pathname+' '+r.status())
  })
  // Capture money and the actual troops on the first server frame before
  // any mining or unit orders. No mutation of room or simulation state.
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+`
      window.viewRoom=()=>room
      window.viewBattle=()=>battle
      window.leaveRoom=()=>net.leave()
      window.forfeit=()=>net.send({kind:'surrender'})
      window.starts={}
      const observe=net.onState
      net.onState=g=>{
        if(!window.starts[room.round]){
          const army=g.entities.filter(e=>e.owner===room.owner&&DEFS[e.type].kind==='unit')
          window.starts[room.round]={
            player:room.owner,time:g.time,money:g.players[room.owner].money,
            forces:army.filter(e=>!DEFS[e.type].naval&&e.type!=='harvester').length,
            ships:army.filter(e=>DEFS[e.type].naval).length,
            harvesters:army.filter(e=>e.type==='harvester').length
          }
        }
        observe(g)
      }
      window.unknown=false
      new MutationObserver(()=>{if(document.getElementById('toast').textContent.includes('未知房间设置'))window.unknown=true})
        .observe(document.getElementById('toast'),{childList:true,subtree:true,characterData:true})
    `})
  })
  const press=(k,v)=>p.locator('[data-act="'+k+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first()[touch?'tap':'click']()
  const shot=async name=>{
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,'coral-'+viewport.width+'-'+name+'.png')})
  }
  return {p,press,shot}
}

async function inspect({p,shot},player,round,fleet){
  await p.waitForFunction(round=>window.viewBattle()?.round===round&&window.viewBattle().g.time>.6,round)
  const result=await p.evaluate(round=>{
    const b=window.viewBattle(),g=b.g,w=b.world,f=w.fog
    w.paint(b,0)
    const allies=g.entities.filter(e=>g.teams[e.owner]===g.teams[b.player])
    const dark=allies.filter(e=>!f.has(e.x,e.y)||f.ctx.getImageData(Math.floor(e.x*6),Math.floor(e.y*6),1,1).data[3]!==0)
    return {first:window.starts[round],seed:g.seed,size:g.size,teams:g.teams,countries:g.countries,bots:g.bots,
      rules:[g.startFunds,g.startForces,g.superWeapons,!g.beacon.disabled,!!g.fleetStart],
      bases:allies.filter(e=>e.type==='hq').length,dark:dark.map(e=>e.type),night:w.sky.night,unknown:window.unknown}
  },round)
  assert.deepEqual(result.first,{player,time:0,money:fleet?12000:6000,forces:fleet?3:6,ships:fleet?2:0,harvesters:1})
  assert.deepEqual([result.seed,result.size,result.bases,result.night,result.dark,result.unknown],[10,120,2,0,[],false])
  assert.deepEqual(result.teams,[0,0,1,1])
  assert.deepEqual(result.countries,['usa','usa','france','libya'])
  assert.deepEqual(result.bots,[null,null,'normal','normal'])
  assert.deepEqual(result.rules,fleet?['high','low',false,true,true]:['medium','medium',true,false,false])
  assert.equal(await p.locator('#beacon').isVisible(),fleet)
  await shot('round-'+round)
  console.log('PASS 珊瑚天堑',round,player,result.first,'relay',fleet,'night',result.night,'dark',result.dark)
}

async function run(browser,base){
  const errors=[]
  const host=await client(browser,false,errors),guest=await client(browser,true,errors)
  const players=[host,guest]
  const synced=(key,value)=>Promise.all(players.map(({p})=>p.waitForFunction(([key,value])=>
    JSON.stringify(window.viewRoom()?.[key])===JSON.stringify(value),[key,value])))
  const select=async(c,key,i,v)=>{
    await c.p.locator('[data-slot="'+key+'"][data-seat="'+i+'"]').selectOption(v)
    await Promise.all(players.map(({p})=>p.waitForFunction(([key,i,v])=>
      window.viewRoom()[key==='country'?'countries':key+'s'][i]===v,[key,i,v])))
  }
  const switches=async fleet=>{
    for(const [key,v] of Object.entries(fleet?
        {startFunds:'high',startForces:'low',superWeapons:false,relay:true}:
        {startFunds:'medium',startForces:'medium',superWeapons:true,relay:false})){
      const id='#room'+key[0].toUpperCase()+key.slice(1)
      const value=typeof v==='boolean'?(v?'on':'off'):v
      await host.p.locator(id).selectOption(value)
      await synced(key,v)
      assert.equal(await guest.p.inputValue(id),value)
      assert.ok(await guest.p.locator(id).isDisabled())
    }
    await host.press('opening',fleet?'fleet':'classic')
    await synced('fleetStart',fleet)
  }
  try{
    await host.p.goto(base)
    await host.press('lan');await host.press('create')
    await host.press('preset','2v2')
    await host.p.waitForSelector('.expanded-roster [data-value="2v2"].active')
    await host.p.locator('#warMap').selectOption('10')
    await host.p.waitForFunction(()=>window.viewRoom().seed===10)
    assert.match(await host.p.locator('#warMap option:checked').innerText(),/珊瑚天堑/)
    const code=await host.p.locator('.room-code').innerText()
    await guest.p.goto(base+'/?room='+code)
    await guest.press('join')
    await synced('slots',['human','human','bot','bot'])
    await select(guest,'faction',1,'allies')
    await select(guest,'country',1,'usa')
    await select(host,'country',2,'france')
    await select(host,'country',3,'libya')
    await select(host,'bot',2,'normal')
    await select(host,'bot',3,'normal')
    await synced('teams',[0,0,1,1])
    await synced('countries',['usa','usa','france','libya'])
    await switches(true)
    await switches(false)
    await Promise.all(players.map(c=>c.shot('lobby')))
    for(const round of [1,2]){
      if(round===2){
        for(const {p} of players)assert.equal(await p.evaluate(()=>window.forfeit()),true)
        await host.press('reopen')
        await synced('phase','lobby')
        await switches(true)
      }
      await host.press('start')
      await Promise.all(players.map((c,i)=>inspect(c,i,round,round===2)))
      assert.deepEqual(errors,[])
    }
  }catch(e){
    console.error(errors)
    await Promise.all(players.map(c=>c.shot('failure').catch(()=>{})))
    throw e
  }finally{
    for(const {p} of players)await p.evaluate(()=>window.leaveRoom?.()).catch(()=>{})
  }
}

;(async()=>{
  let server,browser,base='http://localhost:8089'
  try{
    if(process.env.TEST_8089!=='1'){
      const {createLanServer}=await import('../server.js')
      server=createLanServer()
      server.listen(0,'127.0.0.1')
      await once(server,'listening')
      base='http://127.0.0.1:'+server.address().port
    }
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    await run(browser,base)
  }finally{
    await browser?.close()
    server?.closeAllConnections()
    server?.close()
  }
})().catch(e=>{console.error(e);process.exitCode=1})
