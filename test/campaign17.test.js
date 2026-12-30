import test from 'node:test'
import assert from 'node:assert/strict'
import {createMission,callReserves,migrateMission16,repairTeams,selectRoute,teamPreview,updateMission} from '../public/missions.js'
import {canProduce,command,DEFS,maxHp,resumeSimulation,saveSimulation,spawn,step} from '../public/sim.js'

function play(g,seconds,until=()=>false){
  for(let i=0;i<seconds*20&&g.winner===null&&!until();i++){
    step(g)
    updateMission(g)
  }
}
const own=(g,type)=>g.entities.filter(e=>!e.owner&&e.type===type&&e.hp>0)
const ids=list=>list.map(e=>e.id)
const troops=g=>g.entities.filter(e=>!e.owner&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility&&!DEFS[e.type].naval)
function order(g,kind,props){
  assert.equal(command(g,0,{kind,...props}),true)
}

test('mission facilities block the entire sale; ordinary workshops remain tradable',()=>{
  for(const level of ['easy','normal','hard'])for(const [id,count] of Object.entries({britain:2,arnhem:1,ardennes:1,dunkirk:1,kursk:2})){
    const g=createMission(id,level),p=g.players[0],cash=p.money
    const tagged=g.entities.filter(e=>e.missionSite)
    assert.equal(tagged.length,count,id)
    const depot=spawn(g,0,'depot',16,136)
    for(const site of tagged){
      for(const list of [[site],[depot,site],[site,depot]]){
        assert.match(command(g,0,{kind:'sell',ids:ids(list)}),/任务设施/)
        assert.ok(depot.hp>0&&site.hp>0)
        assert.equal(p.money,cash)
      }
    }
    order(g,'sell',{ids:[depot.id]})
    assert.ok(p.money>cash)
  }
})

test('v16 saves keep original craft, protected facilities and accepted handovers',()=>{
  for(const id of ['dunkirk','normandy','kursk']){
    const original=createMission(id,'normal'),old=original.mission
    for(const e of original.entities)delete e.missionSite
    const keys=['repairs','relayLeft','relayCap']
    for(const k of keys)delete old.supply[k]
    if(id==='kursk')old.secured=old.pickets[1]
    const g=resumeSimulation(structuredClone(saveSimulation(original)))
    migrateMission16(g)
    const m=g.mission
    assert.equal(m.supply.relayLeft,300)
    if(id==='dunkirk')assert.match(command(g,0,{kind:'sell',ids:[m.port]}),/任务设施/)
    if(id==='normandy')assert.deepEqual(m.boats,old.boats)
    if(id==='kursk')assert.ok(m.earlyPicket&&m.bonusMet)
  }
})

for(const id of ['normandy','dnieper'])test(id+' grants a last loaded craft in exchange for the next dispatch, only once',()=>{
  const g=createMission(id,'hard'),m=g.mission,p=g.players[0]
  // Keep both boats in the turret's firing lane. At (44, 63) the
  // formation can shelter one craft, delaying the automatic relief boat.
  const target=id==='dnieper'?{x:46,y:65}:{x:95,y:75}
  order(g,'train',{type:'transport'})
  order(g,'move',{ids:m.boats,...target})
  play(g,70)
  for(let k=0;k<2&&own(g,'transport').length;k++){
    order(g,'move',{ids:ids(own(g,'transport')),...target})
    play(g,70)
  }
  assert.equal(p.money,20)
  if(id==='dnieper')assert.equal(m.triggered.relief,true)
  assert.equal(own(g,'transport').length,0)
  assert.equal(canProduce(g,0,'transport'),'资金不足')
  assert.match(m.progress,/最后救援/)
  assert.equal(callReserves(g),true)
  play(g,1)
  const [ship]=own(g,'transport')
  assert.equal(ship.cargoIds.length,id==='dnieper'?8:4)
  assert.ok(!m.boats.includes(ship.id)&&!m.bonusMet&&m.supply.ferryDebt)
  const retry=resumeSimulation(structuredClone(saveSimulation(g)))
  order(retry,'move',{ids:[ship.id],...target})
  play(retry,70)
  assert.match(retry.mission.progress,/重新登陆/)
  assert.equal(own(retry,'transport').length,0)
  order(g,'unload',{ids:[ship.id],...m.beach})
  play(g,40,()=>m.stage!==1)
  assert.equal(m.stage,2)
  if(id==='dnieper'){
    assert.equal(callReserves(g),true)
    for(let k=0;k<40&&!m.replyBy;k++){
      order(g,'attackMove',{ids:ids(troops(g)),...m.marker})
      play(g,5,()=>m.replyBy)
    }
    assert.equal(m.supply.paid,1)
    assert.equal(p.money,20)
    assert.equal(p.stats.income,0)
  }
})

test('a ship in production and a surviving beach party are both viable',()=>{
  const g=createMission('dnieper','normal'),m=g.mission
  order(g,'train',{type:'transport'})
  m.triggered.relief=true
  for(const e of own(g,'transport'))e.hp=0
  play(g,.5)
  assert.equal(g.players[0].navyQueue.length,1)
  assert.equal(m.ferryCrisis,undefined)
  const n=createMission('normandy','hard')
  n.mission.triggered.rescue=true
  n.players[0].money=0
  for(const boat of own(n,'transport'))boat.hp=0
  const party=spawn(n,0,'rifle',42,80)
  party.landedAt=1
  play(n,1)
  assert.equal(n.mission.ferryCrisis,undefined)
  order(n,'move',{ids:[party.id],...n.mission.beach})
  play(n,10)
  assert.equal(n.mission.stage,2)
})

test('sinking an initial transport after the second wire revokes the medal, including on reload',()=>{
  for(const level of ['normal','hard']){
    const g=createMission('normandy',level),m=g.mission
    m.stage=6
    m.replyBy=true
    m.lastWatch={leg:-1}
    play(g,1)
    assert.ok(m.bonusMet)
    spawn(g,0,'transport',20,140)
    own(g,'transport')[0].hp=0
    play(g,.2)
    assert.equal(own(g,'transport').length,2)
    assert.equal(m.bonusMet,false)
    assert.match(m.medalLoss.text,/第 1 艘/)
    const copy=resumeSimulation(structuredClone(saveSimulation(g)))
    play(copy,1)
    assert.deepEqual(copy.mission.medalLoss,m.medalLoss)
    assert.equal(copy.mission.bonusMet,false)
  }
})

test('station income runs out before the first dispatch even under unopposed occupation',()=>{
  for(const id of ['sicily','rhine','ladoga']){
    const g=createMission(id,'hard',true,true),p=g.players[0],s=g.mission.supply
    order(g,'attackMove',{ids:ids(troops(g)),x:g.beacon.x,y:g.beacon.y})
    play(g,360)
    assert.equal(s.paid,0,id)
    assert.equal(s.relayLeft,0,id)
    assert.equal(p.money,s.opening+s.relayCap,id)
    p.charge=0
    play(g,5)
    assert.equal(p.charge,6)
    assert.equal(p.money,s.opening+s.relayCap)
  }
})

test('a paid workshop can wait, heal a hurt convoy and buildings together and never repair twice',()=>{
  const g=createMission('britain','hard'),m=g.mission
  order(g,'attackMove',{ids:ids(own(g,'aa')),...m.intercept})
  play(g,100,()=>m.replyBy)
  assert.ok(m.replyBy)
  const preview=teamPreview(g)
  assert.ok(preview.count&&preview.hp)
  assert.equal(selectRoute(g,0,'workshop'),true)
  assert.equal(m.supply.repairs,1)
  assert.equal(teamPreview(g).hp,preview.hp)
  for(const e of g.entities.filter(e=>!e.owner))e.hp=maxHp(g,e)
  assert.notEqual(repairTeams(g),true)
  assert.equal(m.supply.repairs,1)
  const radar=own(g,'radar')[0],truck=spawn(g,0,'mcv',34,145)
  truck.missionProtected=true
  radar.hp--
  truck.hp=5
  const hp=teamPreview(g)
  assert.equal(hp.count,2)
  assert.equal(hp.hp,1+Math.ceil(maxHp(g,truck)/2))
  const before=radar.hp+truck.hp
  assert.equal(repairTeams(g),true)
  assert.equal(radar.hp+truck.hp-before,hp.hp)
  assert.equal(m.supply.repairs,0)
  assert.notEqual(repairTeams(g),true)
})

test('Kursk actively scouting either flank saves a tank, delaying salvages a repair order',()=>{
  for(const mode of ['east','north','late']){
    const g=createMission('kursk','normal'),m=g.mission
    if(mode==='late')play(g,43)
    const point=m.pickets[mode==='east'?0:1]
    order(g,'move',{ids:ids(own(g,'scout')),...point})
    play(g,10,()=>m.secured)
    assert.equal(m.secured?.label,point.label)
    assert.equal(m.earlyPicket,mode!=='late')
    assert.equal(m.bonusMet,mode!=='late')
    if(mode==='late'){
      assert.equal(m.medalLoss.at,42)
      assert.equal(m.supply.repairs,1)
    }
  }
})
