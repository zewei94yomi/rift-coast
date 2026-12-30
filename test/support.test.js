import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BEACON_RADIUS, BEACON_SIGHT, SUPPORT, DEFS, defFor, barrageShells, canSupport, command,
  createGame, createMap, step, visible, inSensorRange, spawn, updateBase
} from '../public/sim.js'

const wait=(g,seconds)=>{
  for (let i=0;i<Math.round(seconds*20);i++) step(g)
}
const issue=(g,owner,cmd)=>assert.equal(command(g,owner,cmd),true)
const unit=(g,type,owner=0)=>g.entities.find(e=>e.type===type && e.owner===owner)
const halt=(g,e,x=e.x,y=e.y)=>{
  Object.assign(e,{x,y})
  issue(g,e.owner,{kind:'stop',ids:[e.id]})
}
const fresh=(seed=1,control=false)=>{
  const g=createGame({ai:false,seed,control,relay:true})
  for (const e of g.entities) if (e.type==='harvester') halt(g,e)
  return g
}

test('a five-second capture pauses on contact and transfers sight, income and charge',()=>{
  const g=fresh(), b=g.beacon, [a,z]=g.players
  const left=unit(g,'rifle'), right=unit(g,'rifle',1)
  const aY=b.y-BEACON_RADIUS+.5, bY=b.y+BEACON_RADIUS-.5
  assert.equal(visible(g,0,b.x,b.y),false)
  halt(g,left,b.x-.5,aY)
  wait(g,2.5)
  assert.equal(b.capturing,0)
  assert.ok(Math.abs(b.progress-.5)<.001)
  const progress=b.progress
  halt(g,right,b.x+.5,bY)
  wait(g,3)
  assert.equal(b.contested,true)
  assert.equal(b.progress,progress)
  assert.equal(b.owner,null)
  halt(g,right,58,20)
  wait(g,2.5)
  assert.equal(b.contested,false)
  assert.equal(b.owner,0)
  assert.equal(a.charge,68/3)
  assert.ok(g.events.some(e=>e.kind==='capture' && e.owner===0))
  halt(g,left,14,52)
  assert.equal(inSensorRange(g,0,b.x+BEACON_SIGHT,b.y),true)
  assert.equal(inSensorRange(g,0,b.x+BEACON_SIGHT+.1,b.y),false)
  wait(g,5)
  assert.deepEqual([a.money,z.money],[6000,6000])
  assert.deepEqual([a.charge,z.charge],[74/3,73/3])
  wait(g,5)
  assert.deepEqual([a.money,z.money],[6020,6000])
  assert.deepEqual([a.charge,z.charge],[80/3,26])
  halt(g,right,b.x+.5,bY)
  wait(g,5)
  assert.equal(b.owner,1)
  assert.equal(inSensorRange(g,0,b.x,b.y),false)
  assert.equal(visible(g,0,b.x,b.y),true)
  assert.equal(a.money,6020)
  wait(g,10)
  assert.equal(z.money,6020)
  wait(g,220)
  assert.equal(a.charge,100)
  assert.equal(z.charge,100)
})

test('harvesters cannot take the transmitter and leaving a capture resets progress',()=>{
  const g=fresh()
  halt(g,unit(g,'harvester'),35.5,35.5)
  wait(g,6)
  assert.equal(g.beacon.owner,null)
  const scout=unit(g,'scout')
  halt(g,scout,36.5,36.5)
  wait(g,3)
  assert.ok(g.beacon.progress>.5)
  halt(g,scout,13.5,49.5)
  step(g)
  assert.equal(g.beacon.progress,0)
  assert.equal(g.beacon.capturing,null)
})

test('control scoring is opt-in and keeps partial seconds through contests and recaptures',()=>{
  const regular=fresh()
  halt(regular,unit(regular,'rifle'),35.5,35.5)
  wait(regular,130)
  assert.equal(regular.beacon.owner,0)
  assert.ok(!('control' in regular))
  assert.equal(regular.winner,null)

  const g=fresh(1,true), left=unit(g,'rifle'),right=unit(g,'rifle',1)
  assert.deepEqual(g.control,{scores:[0,0],target:120})
  const {scores}=g.control
  halt(g,left,35.5,32.5)
  wait(g,5)
  assert.equal(g.beacon.owner,0)
  assert.deepEqual(scores,[0,0])
  wait(g,2.6)
  halt(g,right,35.5,39.5)
  wait(g,3)
  assert.equal(g.beacon.contested,true)
  assert.deepEqual(scores,[2,0])
  halt(g,left,18.5,52.5)
  wait(g,5)
  assert.equal(g.beacon.owner,1)
  assert.deepEqual(scores,[2,0])
  wait(g,2.3)
  halt(g,right,53.5,19.5)
  halt(g,left,35.5,32.5)
  wait(g,5.4)
  assert.deepEqual(scores,[3,2])
  wait(g,116.95)
  assert.equal(g.winner,null)
  assert.deepEqual(scores,[119,2])
  step(g)
  assert.equal(g.winner,0)
  assert.deepEqual(scores,[120,2])
  const time=g.time
  step(g)
  assert.equal(g.time,time)
})

test('losing the final base preempts a control victory on the same tick',()=>{
  const g=fresh(1,true)
  halt(g,unit(g,'rifle'),35.5,35.5)
  wait(g,124.95)
  assert.deepEqual(g.control.scores,[119,0])
  for(const e of g.entities) if(!e.owner && DEFS[e.type].kind==='building') e.hp=e.type==='hq'?1:0
  halt(g,unit(g,'tank',1),17.5,56.5)
  issue(g,1,{kind:'attack',ids:[unit(g,'tank',1).id],target:unit(g,'hq').id})
  step(g)
  assert.equal(g.winner,1)
  assert.deepEqual(g.control.scores,[119,0])
})

test('control AI recaptures a lost station, keeps a garrison and wins by holding it',()=>{
  const responses=[]
  for(const ai of ['easy','normal','hard']){
    const g=createGame({ai,control:true})
    wait(g,33)
    assert.equal(g.beacon.owner,1)
    const near=(e,r)=>Math.hypot(e.x-36,e.y-36)<=r
    const soldiers=()=>g.entities.filter(e=>e.owner && !DEFS[e.type].flying &&
      DEFS[e.type].kind==='unit' && DEFS[e.type].range)
    // Isolate a change of control by withdrawing the first defensive line.
    for (const e of soldiers()) {
      if (near(e,9) || e.goal && near(e.goal,9)) halt(g,e,60.5,20.5)
    }
    halt(g,unit(g,'rifle'),35.5,35.5)
    wait(g,5)
    assert.equal(g.beacon.owner,0)
    const incoming=()=>soldiers().some(e=>e.goal && near(e.goal,BEACON_RADIUS))
    for(let n=0;n<140 && !incoming();n++) step(g)
    assert.ok(incoming(),ai+' did not counterattack')
    responses.push(g.time)
    wait(g,40)
    assert.equal(g.beacon.owner,1)
    assert.ok(soldiers().filter(e=>near(e,BEACON_RADIUS)).length>=2)
    if(ai==='easy'){
      wait(g,120)
      assert.equal(g.winner,1)
      assert.equal(g.control.scores[1],120)
    }
  }
  assert.ok(responses[0]>responses[1] && responses[1]>responses[2])
})

test('support validates charge, sight, terrain, population and eligibility on snapshots',()=>{
  const g=fresh(), p=g.players[0]
  const valid={kind:'drop',x:20.5,y:57.5}
  assert.match(command(g,0,valid),/能量/)
  wait(g,120)
  assert.equal(p.charge,SUPPORT.drop.cost)
  const before=structuredClone(g)
  for(const [x,y] of [[58,16],[14,56],[Infinity,55],[NaN,55],[-2,1],[72,0],[undefined,4]]) {
    assert.equal(typeof command(g,0,{kind:'drop',x,y}),'string')
  }
  assert.deepEqual(g,before)
  assert.equal(canSupport(before,0,'drop',valid.x,valid.y),true)
  assert.match(canSupport(before,0,'constructor',valid.x,valid.y),/未知/)
  before.players[0].unitQueue=Array(81)
  assert.match(canSupport(before,0,'drop',valid.x,valid.y),/名额/)
  const scout=unit(g,'scout')
  halt(g,scout,36.5,35.5)
  assert.match(command(g,0,{kind:'drop',x:34.5,y:35.5}),/开阔地/)
  const cells=createMap(g.seed)
  assert.equal(cells[35*72+34],'water')
})

for (const seed of [1,2,3]) test('map '+seed+' supports a timed centre drop onto separate passable tiles',()=>{
  const g=fresh(seed), p=g.players[0], map=createMap(seed)
  halt(g,unit(g,'scout'),35.5,35.5)
  wait(g,101)
  const cost=SUPPORT.drop.cost, charge=p.charge
  const {x,y}=g.beacon
  const before=g.entities.length
  issue(g,0,{kind:'drop',x,y})
  assert.equal(p.charge,charge-cost)
  assert.equal(g.strikes.length,1)
  assert.equal(g.strikes[0].time,g.time+SUPPORT.drop.delay)
  assert.match(command(g,0,{kind:'drop',x,y}),/能量/)
  wait(g,SUPPORT.drop.delay-.05)
  assert.equal(g.entities.length,before)
  step(g)
  assert.equal(g.strikes.length,0)
  assert.ok(g.events.some(e=>e.kind==='drop' && e.owner===0 && e.x===x && e.y===y))
  const delivered=g.entities.slice(before)
  assert.deepEqual(delivered.map(e=>e.type),['tank','rifle','rifle'])
  const tiles=delivered.map(e=>Math.floor(e.x)+72*Math.floor(e.y))
  assert.equal(new Set(tiles).size,3)
  assert.ok(tiles.every(t=>!['rock','water'].includes(map[t])))
})

test('construction obstructing the drop refunds its energy',()=>{
  const g=fresh(), p=g.players[0]
  issue(g,0,{kind:'build',type:'barracks'})
  wait(g,120)
  const x=20,y=59
  issue(g,0,{kind:'drop',x,y})
  issue(g,0,{kind:'place',x,y})
  wait(g,SUPPORT.drop.delay)
  assert.equal(p.charge,61)
  assert.ok(g.events.some(e=>e.kind==='dropBlocked'))
  assert.equal(g.entities.filter(e=>e.type==='tank').length,2)
})

test('seven shells land after public warning, retreating and friendly units survive',()=>{
  const g=fresh()
  wait(g,180)
  const scout=unit(g,'scout',1)
  halt(g,scout,32.5,46.5)
  issue(g,1,{kind:'move',ids:[scout.id],x:46.5,y:46.5})
  // Disable the trucks' defensive guns so only barrage damage is measured.
  const truck=unit(g,'harvester',1), safe=unit(g,'harvester')
  halt(g,truck,32.5,46.5)
  halt(g,safe,33.5,46.5)
  truck.disabledUntil=safe.disabledUntil=g.time+5
  const {x,y}=truck
  assert.match(command(g,0,{kind:'barrage',x:58,y:16}),/视野/)
  issue(g,0,{kind:'barrage',x,y})
  assert.equal(g.strikes[0].time,g.time+SUPPORT.barrage.delay)
  const schedule=barrageShells(g.strikes[0])
  assert.equal(schedule.length,7)
  assert.deepEqual(schedule[0],{x,y,time:g.strikes[0].time,owner:0})
  for(let n=1;n<schedule.length;n++){
    const shell=schedule[n]
    assert.ok(Math.abs(Math.hypot(shell.x-x,shell.y-y)-2)<1e-9)
    assert.equal(shell.time,schedule[0].time+.12*n)
  }
  wait(g,SUPPORT.barrage.delay-.05)
  assert.equal(truck.hp,defFor(g,truck.owner,truck.type).hp)
  assert.equal(g.strikes.length,1)
  const hits=new Map()
  for(let i=0;i<20;i++){
    step(g)
    for (const e of g.events) if (e.kind==='barrage') hits.set(e.id,e)
  }
  assert.equal(hits.size,7)
  for(const [n,e] of [...hits.values()].entries()){
    const shell=schedule[n]
    assert.deepEqual([e.x,e.y,e.owner],[shell.x,shell.y,shell.owner])
    assert.ok(e.time>=shell.time-1e-9 && e.time<shell.time+.05)
  }
  assert.equal(g.strikes.length,0)
  assert.ok(truck.hp<defFor(g,truck.owner,truck.type).hp)
  assert.equal(safe.hp,defFor(g,safe.owner,safe.type).hp)
  assert.ok(Math.hypot(scout.x-x,scout.y-y)>SUPPORT.barrage.radius)
  assert.equal(scout.hp,defFor(g,scout.owner,scout.type).hp)
})

test('field promotions at three, eight and sixteen equal-value kills restore health and boost attack',()=>{
  const g=fresh(), tank=unit(g,'tank')
  halt(g,tank,33.5,46.5)
  tank.hp=150
  const ranks=Array.from({length:16},(_,i)=>i<2?0:i<7?1:i<15?2:3)
  const hp=()=>150+tank.rank*Math.round(.10*DEFS.tank.hp)
  for (const n of ranks.keys()) {
    const victim=spawn(g,1,'tank',36.5,46.5)
    // Suppress return fire so the only health change is the veteran bonus.
    victim.disabledUntil=g.time+3
    halt(g,victim,36.5,46.5)
    issue(g,1,{kind:'move',ids:[victim.id],x:23.5,y:46.5})
    victim.hp=1
    issue(g,0,{kind:'attack',ids:[tank.id],target:victim.id})
    for(let i=0;i<40&&victim.hp;i++)step(g)
    assert.equal(tank.rank,ranks[n])
    assert.equal(tank.hp,hp())
    assert.equal(tank.kills,n+1)
    if ([2,7,15].includes(n)) assert.ok(g.events.some(e=>e.kind==='veteran' && e.rank===tank.rank && e.source===tank.id))
  }
  const truck=unit(g,'harvester',1)
  halt(g,truck,36.5,46.5)
  issue(g,0,{kind:'attack',ids:[tank.id],target:truck.id})
  wait(g,1.55)
  assert.equal(truck.hp,defFor(g,truck.owner,truck.type).hp-Math.round(DEFS.tank.damage*1.14*1.30))
  assert.ok(g.events.some(e=>e.kind==='shot' && e.source===tank.id))
})

test('all AI doctrines contest the station and use support, with a longer opening for beginners',()=>{
  for(const [ai,raid] of [['easy',130],['normal',72],['hard',29]]) for(const seed of [1,2,3]){
    const g=createGame({seed,ai,relay:true})
    // An undefended base can fall before the new support cooldown expires.
    if(ai==='hard'){
      for(const x of [16.5,18.5,20.5])spawn(g,0,'turret',x,49.5)
      spawn(g,0,'power',9,54)
      updateBase(g)
    }
    let shot, captured=false, assisted
    for(let i=0;i<200*20&&g.winner===null;i++){
      step(g)
      for(const e of g.events){
        if (e.kind==='shot') shot??=e.time
        if (e.kind==='capture' && e.owner===1) captured=true
        if (['drop','barrage'].includes(e.kind) && e.owner===1) assisted??=e.time
      }
    }
    assert.ok(shot>=raid && shot<=raid+20,ai+' first shot at '+shot+' on map '+seed)
    assert.ok(captured && assisted>=103,ai+' map '+seed)
  }
})
