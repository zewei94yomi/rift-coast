import test from 'node:test'
import assert from 'node:assert/strict'
import {command,createGame,defFor,spawn,step,updateBase,weaponRange} from '../public/sim.js'
import {BATTLEFIELDS,createOrePillars} from '../public/map.js'

const run=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const order=(g,u,kind,parameters={})=>assert.equal(command(g,u.owner,{kind,ids:[u.id],...parameters}),true)
const attack=(g,u,target)=>order(g,u,'attack',{target:target.id})
const pos=({x,y})=>({x,y})
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const battlefield=()=>createGame({seed:11,mode:'custom',teams:[2,8,2]})

// The guard and patrol begin outside personal sight of the attacker. The
// attacker can only be reached by leaving the guard post or patrol route.
test('own guard and allied patrol relieve an attacked building and return to their original duties',()=>{
  const g=battlefield()
  const site=spawn(g,0,'power',20,10)
  const enemy=spawn(g,1,'tank',25.5,9.5)
  const guard=spawn(g,0,'tank',9.5,9.5),post=pos(guard)
  const patrol=spawn(g,2,'tank',9.5,7.5),waypoint={x:4.5,y:6.5}
  updateBase(g)
  order(g,patrol,'patrol',waypoint)
  attack(g,enemy,site)
  const shots=new Set()
  for(let i=0;i<220;i++){
    step(g)
    for(const event of g.events)if(event.kind==='shot'&&event.tx===enemy.x)shots.add(event.source)
    if(i===30){
      assert.ok(guard.x>13&&patrol.x>13)
      assert.equal(guard.order,'guard')
      assert.deepEqual(patrol.goal,waypoint)
    }
  }
  assert.ok(shots.has(guard.id)&&shots.has(patrol.id))
  assert.equal(enemy.hp,0)
  assert.ok(site.hp>0&&site.hp<defFor(g,0,'power').hp)
  run(g,65)
  assert.ok(dist(guard,post)<1.4)
  assert.equal(patrol.order,'patrol')
  assert.ok(dist(patrol,waypoint)<2)
})

test('responders respect a 12-cell call radius, work assignments, weapon class, and a new hold order',()=>{
  const g=battlefield()
  const site=spawn(g,2,'power',20,10),plane=spawn(g,1,'heli',25.5,9.5)
  const air=spawn(g,0,'aa',8,10),distant=spawn(g,0,'aa',7.9,8.5)
  const stopped=spawn(g,0,'rocket',10.5,7.5),ground=spawn(g,0,'tank',10.5,12.5)
  const moving=spawn(g,0,'scout',12.5,5.5)
  updateBase(g)
  attack(g,plane,site)
  order(g,stopped,'stop')
  order(g,moving,'move',{x:4.5,y:5.5})
  run(g,14)
  assert.ok(air.x>10)
  assert.equal(distant.x,7.9)
  assert.equal(ground.x,10.5)
  assert.equal(stopped.x,10.5)
  assert.equal(moving.order,'move')
  assert.ok(moving.x<11)
  order(g,air,'stop')
  const at=pos(air)
  run(g,36)
  assert.deepEqual(pos(air),at)
  assert.equal(air.order,'stop')
  assert.ok(site.hp<defFor(g,2,'power').hp)
})

test('a call cannot redirect logistics, demolition units or an explicit attack, even during prolonged fire',()=>{
  const g=battlefield()
  const site=spawn(g,0,'power',20,10),enemy=spawn(g,1,'tank',25.5,9.5)
  const utility=spawn(g,0,'mcv',10.5,7.5),bomb=spawn(g,0,'blastCar',14.5,16.5)
  const firing=spawn(g,2,'tank',12.5,9.5),target=spawn(g,1,'harvester',6.5,9.5)
  updateBase(g)
  order(g,target,'stop')
  attack(g,firing,target)
  attack(g,enemy,site)
  run(g,65)
  assert.equal(utility.x,10.5)
  assert.equal(bomb.x,14.5)
  assert.equal(firing.order,'attack')
  assert.equal(firing.x,12.5)
  assert.ok(target.hp<defFor(g,1,'harvester').hp)
  assert.equal(enemy.hp,defFor(g,1,'tank').hp)
})

test('friendly fire never raises a false alarm',()=>{
  const g=battlefield()
  const site=spawn(g,0,'power',20,10),gun=spawn(g,2,'tank',25.5,9.5)
  const shield=spawn(g,0,'tank',9.5,9.5)
  updateBase(g)
  order(g,gun,'forceAttack',{target:site.id})
  run(g,50)
  assert.ok(site.hp<defFor(g,0,'power').hp)
  assert.equal(shield.x,9.5)
  assert.equal(gun.hp,defFor(g,2,'tank').hp)
})

test('a retreat into fog cannot kite a responder indefinitely',()=>{
  const g=battlefield()
  const site=spawn(g,0,'power',20,10),gun=spawn(g,1,'heli',25.5,9.5)
  const unit=spawn(g,2,'scout',10.5,9.5),post=pos(unit)
  updateBase(g)
  attack(g,gun,site)
  step(g)
  order(g,gun,'move',{x:75.5,y:9.5})
  let far=0
  for(let i=0;i<270;i++){step(g);far=Math.max(far,unit.x)}
  assert.ok(far>15&&far<=30)
  assert.ok(dist(unit,post)<1.4)
  assert.ok(gun.x>60)
})

test('focus fire brakes a moving tank, retains its cooldown and abandons the old waypoint',()=>{
  const g=battlefield()
  const tank=spawn(g,0,'tank',10.5,8.5),decoy=spawn(g,1,'harvester',13.5,8.5)
  const target=spawn(g,1,'harvester',16.5,8.5)
  for(const u of [target,decoy])order(g,u,'stop')
  order(g,tank,'move',{x:20.5,y:7.5})
  step(g)
  assert.ok(tank.moving&&decoy.hp<defFor(g,1,'harvester').hp)
  const before=target.hp,location=pos(tank),other=decoy.hp
  attack(g,tank,target)
  run(g,29)
  assert.deepEqual(pos(tank),location)
  assert.equal(tank.moving,false)
  assert.equal(target.hp,before)
  assert.deepEqual(tank.goal,pos(target))
  run(g,3)
  assert.ok(target.hp<before)
  assert.equal(other,decoy.hp)
  assert.deepEqual(pos(tank),location)
})

test('explicit pursuit fires and brakes on the first in-range tick, even after a reverse move',()=>{
  const g=battlefield()
  const tank=spawn(g,0,'tank',10.5,8.5),target=spawn(g,1,'harvester',18.5,8.5)
  order(g,target,'stop')
  order(g,tank,'move',{x:4.5,y:8.5})
  run(g,3)
  assert.ok(tank.x<10.5&&tank.moving)
  attack(g,tank,target)
  let n=0
  while(dist(tank,target)>weaponRange(g,tank)&&n++<20)step(g)
  assert.ok(n>1&&n<=20)
  assert.equal(tank.moving,false)
  assert.ok(target.hp<defFor(g,1,'harvester').hp)
  const first=pos(tank)
  run(g,15)
  assert.deepEqual(pos(tank),first)
})

function depleted(seed) {
  const g=createGame({seed,ai:false})
  for(const u of g.entities)if(u.type==='harvester')order(g,u,'stop')
  for(const ore of g.ores)ore.amount=0
  return g
}

test('every gold pillar on every battlefield produces 100 every 12s over five minutes, never gems',()=>{
  for(let seed=1;seed<=BATTLEFIELDS.length;seed++){
    const g=depleted(seed)
    const fields=new Set(createOrePillars(seed).map(p=>p.field))
    assert.ok(g.ores.every(o=>fields.has(o.field)===(o.kind==='gold')))
    for(let n=1;n<=25;n++){
      run(g,239)
      assert.equal(g.ores.reduce((s,o)=>s+o.amount,0),fields.size*(n-1)*100)
      step(g)
      const totals={}
      for(const o of g.ores)totals[o.field]=(totals[o.field]||0)+o.amount
      for(const field of fields)assert.equal(totals[field],100*n)
      assert.ok(g.ores.every(o=>o.kind!=='gem'||!o.amount))
    }
  }
})

test('a drill skips covered plots, honours the half-full threshold and catches up missed intervals',()=>{
  const g=depleted(1)
  const [first,...rest]=g.ores.filter(o=>o.field===0)
  spawn(g,0,'wall',first.x,first.y)
  updateBase(g)
  step(g,36.01)
  assert.equal(first.amount,0)
  assert.equal(rest.reduce((sum,o)=>sum+o.amount,0),300)
  for(const o of rest)o.amount=901
  rest[1].amount=900
  step(g,24)
  assert.equal(rest[1].amount,1000)
  assert.ok(rest.every(o=>o===rest[1]||o.amount===901))
  assert.equal(first.amount,0)
})

test('an automatic harvester resumes work after complete depletion and deposits regrown gold',()=>{
  const g=createGame({seed:1,ai:false})
  for(const o of g.ores)o.amount=0
  const truck=g.entities.find(e=>e.type==='harvester'&&e.owner===0)
  order(g,g.entities.find(e=>e.type==='harvester'&&e.owner===1),'stop')
  run(g,239)
  assert.equal(truck.cargo,0)
  assert.equal(g.players[0].stats.income,0)
  run(g,60)
  assert.ok(truck.cargo>0)
  run(g,700)
  // Partial loads now come home before a long trip to another field.
  // Require the full old payout and account for every regrown credit.
  const income=g.players[0].stats.income
  const drills=new Set(g.ores.filter(o=>o.kind==='gold').map(o=>o.field)).size
  assert.ok(income>=300)
  assert.equal(income+truck.cargo+g.ores.reduce((sum,o)=>sum+o.amount,0),drills*400)
  assert.equal(truck.order,'harvest')
})
