import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,spawn,step,command,acceptsTarget,saveSimulation,canSupport,
        activeDropZones,updateBase,maxHp} from '../public/sim.js'
import {contextFor} from '../public/contact.js'

const wait=(g,seconds)=>{for(let i=0;i<20*seconds;i++)step(g)}
const order=(g,e,kind,p={})=>command(g,e.owner,{kind,ids:[e.id],...p})
const attack=(g,e,victim)=>order(g,e,'attack',{target:victim.id})

test('submarines drop a beached target, fire at a ship and can lock the returning target',()=>{
  const g=createGame({seed:5,ai:false})
  const sub=spawn(g,0,'submarine',31.5,21.5)
  const target=spawn(g,1,'transport',34.5,21.5)
  const other=spawn(g,1,'transport',27.5,21.5)
  assert.equal(attack(g,sub,target),true)
  target.x=39.5
  assert.equal(acceptsTarget(sub,target,g),false)
  assert.match(attack(g,sub,target),/无法攻击/)
  const view=structuredClone(g)
  const client={g:view,player:0,selection:[sub],world:{pick:()=>target,from:p=>p}}
  for(const touch of [false,true])assert.equal(contextFor(client,target,touch)[0],'blocked')
  const hp=other.hp
  wait(g,1)
  assert.ok(other.hp<hp)
  assert.equal(target.hp,maxHp(g,target))
  target.x=34.5
  assert.equal(contextFor(client,target,false)[0],'attack')
  assert.equal(attack(g,sub,target),true)
  wait(g,5)
  assert.ok(target.hp<maxHp(g,target))
})

test('powered AA can answer an attacking Falcon from multiple bearings at every rank',()=>{
  for(const faction of ['ussr','usa'])for(const rank of [0,1,2,3]){
    for(const angle of [0,Math.PI/4,Math.PI/2,Math.PI,Math.PI*1.5]){
      const g=createGame({seed:11,countries:['korea',faction],ai:false})
      const turret=spawn(g,1,'flak',38.5,110.5)
      const jet=spawn(g,0,'falcon',38.5+12*Math.cos(angle),110.5+12*Math.sin(angle))
      jet.rank=rank
      const hp=jet.hp=maxHp(g,jet)
      updateBase(g)
      assert.ok(!turret.offline)
      assert.equal(attack(g,jet,turret),true)
      wait(g,2)
      assert.ok(jet.hp<hp&&turret.hp<maxHp(g,turret))
    }
  }
})

test('each landing protects its own area until expiry and overlapping clocks show the longer wait',()=>{
  const g=createGame({ai:false,control:true})
  const p=g.players[0]
  const call=x=>{
    p.charge=100
    assert.equal(command(g,0,{kind:'drop',x,y:57.5}),true)
    wait(g,3)
  }
  call(20.5)
  call(11.5)
  p.charge=100
  const why=x=>canSupport(g,0,'drop',x,57.5)
  assert.equal(activeDropZones(g,0).length,2)
  assert.equal(activeDropZones(g,1).length,0)
  assert.match(why(20.5),/32 秒/)
  assert.match(why(16.5),/35 秒/)
  const old=structuredClone(g)
  old.players[0].dropZone=p.dropZones[0]
  delete old.players[0].dropZones
  assert.match(canSupport(old,0,'drop',20.5,57.5),/32 秒/)
  wait(g,32)
  assert.equal(why(20.5),true)
  assert.match(why(11.5),/3 秒/)
  wait(g,3)
  assert.equal(why(11.5),true)
})

test('assault tanks brake at contact then resume, while move orders drive past firing',()=>{
  for(const country of ['usa','ussr'])for(const type of ['tank','assault']){
    const g=createGame({ai:false,seed:11,countries:[country,country]})
    const a=spawn(g,0,type,25.5,110.5),b=spawn(g,1,type,37.5,110.5)
    order(g,b,'stop')
    const point={x:46.5,y:110.5}
    assert.equal(order(g,a,'attackMove',point),true)
    wait(g,4)
    const held=a.x
    assert.ok(held<b.x && b.hp<maxHp(g,b))
    wait(g,1)
    assert.equal(a.x,held)
    b.hp=0
    wait(g,12)
    assert.ok(Math.abs(a.x-point.x)<1)
    a.hp=maxHp(g,a)
    const enemy=spawn(g,1,type,37.5,110.5)
    order(g,enemy,'stop')
    assert.equal(order(g,a,'move',{x:25.5,y:110.5}),true)
    wait(g,10)
    assert.ok(a.x<enemy.x&&enemy.hp<maxHp(g,enemy),country+' '+type+' '+a.x+' '+a.hp+' '+enemy.hp)
  }
})

test('control AI reacts once to the public drop marker and keeps a guard in the ring',()=>{
  const g=createGame({seed:1,ai:'normal',control:true})
  const {x,y}=g.beacon,brain=saveSimulation(g).state.brains[0]
  spawn(g,0,'scout',x,y+6)
  const guard=spawn(g,1,'tank',x,y)
  const reserve=spawn(g,1,'rocket',x+8,y)
  g.players[0].charge=100
  assert.equal(command(g,0,{kind:'drop',x,y:y+4.25}),true)
  wait(g,2)
  assert.equal(brain.interceptions,1)
  assert.equal(reserve.order,'attackMove')
  assert.ok(Math.hypot(guard.x-x,guard.y-y)<4)
})

test('a screened carrier holds aircraft range and the missile escort moves to the threatened side',()=>{
  const g=createGame({seed:5,ai:'normal',fleetStart:true})
  const ship=type=>g.entities.find(e=>e.owner===1&&e.type===type)
  const carrier=ship('carrier'),escort=ship('destroyer')
  const enemy=spawn(g,0,'destroyer',carrier.x-16,carrier.y)
  order(g,enemy,'stop')
  g.time=76
  step(g)
  assert.equal(carrier.order,'stop')
  assert.equal(escort.order,'move')
  assert.ok(escort.goal.x<carrier.x)
  assert.ok(g.flights.some(f=>f.carrier===carrier.id))
})

test('an intact enemy line triggers a paid siege and a flanking route after several waves',()=>{
  const g=createGame({seed:11,ai:'normal',superWeapons:false})
  const brain=saveSimulation(g).state.brains[0]
  const guards=g.entities.filter(e=>e.owner===0)
  for(const e of guards)e.hp=100000
  for(let i=0;i<20*560&&!brain.flanks&&g.winner===null;i++)step(g)
  assert.ok(brain.flanks>0&&brain.encircle)
  assert.ok(g.entities.some(e=>e.owner===1&&e.route?.length))
  assert.ok(g.players[1].money>=0)
})
