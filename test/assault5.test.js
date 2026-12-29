import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGame, createMap, command, canProduce, defFor, step, queueFor, population, seats,
  occupiedSeats, boardingParty, landingPoint, visible, spottedBy
} from '../public/sim.js'

// All ships are commissioned through actual build and training orders. For
// combat drills, stage the finished vessels on known waters of Ash Strait.
const chart=createMap(4)
const find=(g,type,owner=0)=>g.entities.find(e=>e.owner===owner && e.type===type)
const tile=(g,e)=>Math.floor(e.x)+g.size*Math.floor(e.y)
function issue(g,c,owner=0) {
  assert.equal(command(g,owner,c),true,JSON.stringify({owner,...c}))
}
function until(g,check,seconds=30) {
  for(let i=0;i<seconds*20&&!check();i++)step(g)
  assert.ok(check(),'timed out at '+g.time)
}
function advance(g,seconds) {
  for(let i=0;i<Math.round(seconds*20);i++)step(g)
}
function scenario(faction='allies') {
  const g=createGame({seed:4,ai:false,factions:[faction,faction==='allies'?'soviet':'allies']})
  for(const [owner,p] of g.players.entries()){
    p.money=50000
    issue(g,{kind:'stop',ids:g.entities.filter(e=>e.owner===owner).map(e=>e.id)},owner)
  }
  return g
}
function build(g,type,x,y,owner=0) {
  issue(g,{kind:'build',type},owner)
  until(g,()=>g.players[owner][queueFor(type)+'Queue'][0].progress===1)
  issue(g,{kind:'place',x:owner?g.size-x:x,y:owner?g.size-y:y},owner)
}
function port(g,owner=0,research=false) {
  build(g,'shipyard',16.5,46.5,owner)
  if(!research)return
  build(g,'barracks',20,59,owner)
  build(g,'factory',16.5,62.5,owner)
  build(g,'power',8,60,owner)
  build(g,'radar',21,55,owner)
}
function commission(g,type,owner=0) {
  issue(g,{kind:'train',type},owner)
  assert.equal(g.players[owner].navyQueue[0].type,type)
  until(g,()=>!g.players[owner].navyQueue.length)
  const ship=find(g,type,owner)
  assert.equal(chart[tile(g,ship)],'water')
  issue(g,{kind:'stop',ids:[ship.id]},owner)
  return ship
}
function stage(g,u,x,y) {
  Object.assign(u,{x,y})
  issue(g,{kind:'stop',ids:[u.id]},u.owner)
}
const board=(ship,units)=>({kind:'load',target:ship.id,ids:units.map(u=>u.id)})
const unload=(ship,x,y)=>({kind:'unload',ids:[ship.id],x,y})
const attack=(unit,enemy)=>({kind:'attack',ids:[unit.id],target:enemy.id})

test('landing craft reserves seats while loading and preserves every veteran on the far shore',()=>{
  const g=scenario()
  assert.notEqual(canProduce(g,0,'transport'),true)
  port(g)
  assert.notEqual(canProduce(g,0,'submarine'),true)
  assert.notEqual(canProduce(g,0,'carrier'),true)
  const ship=commission(g,'transport')
  const [a,b,spare]=g.entities.filter(u=>u.type==='rifle'&&!u.owner)
  const tank=find(g,'tank'),car=find(g,'scout')
  const party=[tank,car,a,b],before=population(g,0)
  assert.deepEqual(party.map(u=>seats(u.type)),[3,3,1,1])
  tank.rank=2
  tank.hp-=115
  const manifest=party.map(({id,hp,type,owner,rank})=>({id,hp,type,owner,rank}))
  assert.notEqual(command(g,0,unload(ship,34.5,31.5)),true)
  assert.notEqual(command(g,0,board(ship,[find(g,'harvester')])),true)
  assert.notEqual(command(g,1,board(ship,[find(g,'tank',1)])),true)
  issue(g,board(ship,party))
  assert.equal(ship.cargoIds.length,0,'troops must physically reach the ship')
  assert.deepEqual(boardingParty(g,ship,[a,spare]),[])
  assert.notEqual(command(g,0,board(ship,[spare])),true)
  until(g,()=>ship.cargoIds.length===4)
  assert.equal(occupiedSeats(ship),8)
  assert.equal(population(g,0),before)
  assert.ok(g.entities.includes(spare))
  assert.equal(g.entities.some(u=>ship.cargoIds.includes(u.id)),false)
  assert.notEqual(command(g,0,{kind:'stop',ids:[tank.id]}),true)
  for(const [x,y] of [[22.5,47.5],[12.5,43.5],[9.5,49.5],[14,56]]){
    assert.equal(landingPoint(g,x,y),null)
    assert.notEqual(command(g,0,unload(ship,x,y)),true)
  }
  assert.notEqual(command(g,1,unload(ship,34.5,31.5)),true)
  issue(g,unload(ship,34.5,31.5))
  let crossed=false
  for(let n=0;n<600&&ship.cargoIds.length;n++){
    step(g)
    if(chart[tile(g,ship)]==='water'){
      crossed=true
      assert.equal(ship.cargoIds.length,4)
    }
  }
  assert.ok(crossed)
  assert.equal(ship.cargoTypes.length,0)
  assert.equal(occupiedSeats(ship),0)
  assert.equal(population(g,0),before)
  assert.ok(g.events.some(e=>e.kind==='unloaded'&&e.source===ship.id))
  const sites=new Set()
  for(const passenger of manifest){
    const u=g.entities.find(e=>e.id===passenger.id)
    assert.ok(u && u.landedAt<=g.time)
    assert.deepEqual({id:u.id,hp:u.hp,type:u.type,owner:u.owner,rank:u.rank},passenger)
    assert.ok(landingPoint(g,u.x,u.y))
    assert.ok(Math.hypot(u.x-34.5,u.y-31.5)<5)
    sites.add(tile(g,u))
  }
  assert.equal(sites.size,4)
  issue(g,{kind:'move',ids:party.map(u=>u.id),x:36,y:36})
})

test('cancelling a pickup releases its seats, and an obstructed beach keeps troops aboard',()=>{
  const g=scenario('soviet')
  port(g)
  const ship=commission(g,'transport'),troops=[find(g,'tank'),find(g,'rifle')]
  issue(g,board(ship,troops))
  issue(g,{kind:'stop',ids:[ship.id]})
  step(g)
  assert.ok(troops.every(u=>!u.boarding))
  assert.equal(occupiedSeats(ship),0)
  issue(g,board(ship,troops))
  until(g,()=>ship.cargoIds.length===2)
  issue(g,{kind:'build',type:'barracks'})
  until(g,()=>g.players[0].buildQueue[0].progress===1)
  issue(g,unload(ship,20.5,59.5))
  issue(g,{kind:'place',x:20,y:59})
  step(g)
  assert.equal(occupiedSeats(ship),4)
  assert.ok(g.events.some(e=>e.kind==='crowded'))
  issue(g,unload(ship,34.5,31.5))
  until(g,()=>!ship.cargoIds.length)
  assert.ok(troops.every(t=>g.entities.some(e=>e.id===t.id)))
})

test('a torpedo sinking a loaded ship also removes its passengers from population',()=>{
  const g=scenario()
  port(g,0);port(g,1,true)
  const ship=commission(g,'transport'),sub=commission(g,'submarine',1)
  const party=[find(g,'tank'),find(g,'rifle')]
  issue(g,board(ship,party))
  until(g,()=>ship.cargoIds.length===party.length)
  issue(g,{kind:'move',ids:[ship.id],x:22.5,y:47.5})
  until(g,()=>ship.order!=='move')
  assert.equal(chart[tile(g,ship)],'water')
  stage(g,sub,29.5,47.5)
  const before=population(g,0),losses=g.players[0].stats.lost
  ship.hp=1
  issue(g,attack(sub,ship),1)
  step(g)
  assert.equal(ship.hp,0)
  assert.equal(population(g,0),before-3)
  assert.equal(g.players[0].stats.lost,losses+3)
  assert.ok(!g.entities.some(e=>[ship,...party].includes(e)))
  assert.notEqual(command(g,0,unload(ship,34.5,31.5)),true)
})

for(const faction of ['allies','soviet']){
  test(faction+' submarine hides in plain sight, reveals on firing, and can be reacquired by sonar',()=>{
    const g=scenario(faction)
    port(g,0,true);port(g,1)
    const sub=commission(g,'submarine'),scout=find(g,'scout',1)
    const cutter=commission(g,'cutter',1),escort=commission(g,'destroyer',1)
    stage(g,sub,22.5,26.5)
    stage(g,scout,21.5,23.5)
    assert.ok(visible(g,1,sub.x,sub.y))
    assert.ok(spottedBy(g,0,sub))
    assert.equal(spottedBy(g,1,sub),false)
    assert.notEqual(command(g,1,attack(scout,sub)),true)
    assert.notEqual(command(g,0,attack(sub,scout)),true)
    const health=sub.hp
    advance(g,.5)
    assert.equal(sub.hp,health)
    stage(g,cutter,31.5,26.5)
    const old=cutter.hp,weapon=defFor(g,0,'submarine')
    issue(g,attack(sub,cutter))
    advance(g,.3)
    assert.equal(old-cutter.hp,weapon.damage*(weapon.burst||1))
    assert.ok(spottedBy(g,1,sub))
    advance(g,3)
    assert.equal(spottedBy(g,1,sub),false)
    stage(g,escort,32.5,26.5)
    assert.ok(spottedBy(g,1,sub))
    const hp=sub.hp
    issue(g,attack(escort,sub),1)
    advance(g,.3)
    assert.ok(sub.hp<hp)
  })

  for(const defended of [false,true]){
    test(faction+' carrier sorties '+(defended?'can be shot down before releasing bombs':'deliver a bomb per aircraft and return'),()=>{
      const g=scenario(faction)
      port(g,0,true)
      assert.notEqual(canProduce(g,0,'carrier'),true)
      build(g,'airfield',12.5,62.5)
      if(defended){
        build(g,'barracks',20,59,1)
        build(g,'power',8,60,1)
        for(const x of [16.5,17.5,18.5,19.5])build(g,'flak',x,56.5,1)
        assert.ok(g.players[1].power>=g.players[1].used)
      }
      const ship=commission(g,'carrier')
      // Only fixed AA can interfere with this isolated exercise.
      for(const u of g.entities.filter(e=>e.owner===1&&defFor(g,1,e.type).kind==='unit'))stage(g,u,68.5,2.5+u.id%10)
      stage(g,ship,43.5,23.5)
      const hq=find(g,'hq',1),hp=hq.hp,d=defFor(g,0,'carrier')
      issue(g,attack(ship,hq))
      step(g)
      assert.equal(g.flights.length,d.wing)
      assert.ok(g.flights.every(f=>f.carrier===ship.id&&f.target===hq.id))
      advance(g,.5)
      assert.equal(hq.hp,hp,'launch itself does not deal damage')
      const seen=new Set()
      let returning=false
      for(let t=0;t<95&&g.flights.length;t++){
        step(g)
        for(const e of g.events)if(e.kind===(defended?'intercept':'bomb'))seen.add(e.id)
        if(g.flights.some(f=>f.returning))returning=true
      }
      assert.equal(g.flights.length,0)
      assert.equal(seen.size,d.wing)
      assert.equal(returning,!defended)
      assert.equal(hp-hq.hp,defended?0:d.damage*d.wing)
    })
  }
}

test('a submarine cannot hit an enemy ship through the central island',()=>{
  const g=scenario()
  port(g,0,true);port(g,1)
  const sub=commission(g,'submarine'),victim=commission(g,'cutter',1)
  stage(g,sub,10.5,32.5)
  stage(g,victim,10.5,40.5)
  assert.ok(spottedBy(g,0,victim))
  assert.ok(defFor(g,0,'submarine').range>8)
  const hp=victim.hp
  advance(g,1)
  assert.equal(victim.hp,hp)
})

test('aircraft recall when their target boards a transport before impact',()=>{
  const g=scenario()
  port(g,0,true);port(g,1)
  build(g,'airfield',12.5,62.5)
  const ship=commission(g,'carrier'),ferry=commission(g,'transport',1)
  const tank=find(g,'tank',1),hp=tank.hp
  stage(g,ship,43.5,23.5)
  stage(g,ferry,55.5,21.5)
  issue(g,attack(ship,tank))
  advance(g,.45)
  assert.ok(g.flights.length>0&&g.flights.every(f=>!f.returning))
  issue(g,board(ferry,[tank]),1)
  step(g)
  assert.deepEqual(ferry.cargoIds,[tank.id])
  assert.ok(g.flights.some(f=>f.returning))
  until(g,()=>!g.flights.length,2)
  assert.equal(tank.hp,hp)
  assert.ok(!g.events.some(e=>e.kind==='bomb'))
})
