import test from 'node:test'
import assert from 'node:assert/strict'
import { command, createGame, defFor, step, superFor } from '../public/sim.js'

const match=(faction,fleetStart=false)=>createGame({
  mode:'custom',seed:8,teams:[3,1,1,3],factions:['allies','allies','soviet',faction],fleetStart
})
const get=(g,owner,type)=>g.entities.find(e=>e.owner===owner && e.type===type)
const stop=(g,e)=>assert.equal(command(g,e.owner,{kind:'stop',ids:[e.id]}),true)

function beforeImpact(faction) {
  const g=match(faction)
  get(g,3,'refinery').type='superweapon'
  g.players[3].superCharge=100
  assert.equal(command(g,3,{kind:'super',x:60,y:60}),true)
  // Position targets on the last countdown tick, after any movement or mining.
  for(let i=0;i<99;i++)step(g)
  assert.equal(g.strikes.length,1)
  return g
}

function position(g,owner,type,dx,dy) {
  const e=get(g,owner,type)
  Object.assign(e,{x:60+dx,y:60+dy})
  const hp=e.hp
  return {e,damage:()=>hp-e.hp}
}

test('Soviet super hits all sides through 15 tiles, crediting only enemy losses',()=>{
  const g=beforeImpact('soviet')
  assert.equal(superFor(g,3).radius,15)
  const center=position(g,1,'hq',0,0)
  const own=position(g,3,'power',15,0)
  const ally=position(g,0,'power',-9,-12)
  const enemy=position(g,1,'power',0,-15)
  const outside=position(g,2,'hq',0,15.01)
  for(const [owner,x,y] of [[3,9,0],[0,-9,0],[2,0,9]]) {
    stop(g,position(g,owner,'rifle',x,y).e)
  }
  step(g)
  assert.equal(center.damage(),1620)
  for(const target of [own,ally,enemy])assert.equal(target.damage(),320)
  assert.equal(outside.damage(),0)
  assert.deepEqual(g.players.map(p=>p.stats.lost),[1,0,1,1])
  assert.equal(g.players[3].stats.destroyed,1)
})

test('Allied lightning storm hits enemies for three waves within eight tiles',()=>{
  const g=beforeImpact('allies')
  assert.equal(superFor(g,3).radius,8)
  const center=position(g,1,'hq',0,0)
  const edge=position(g,1,'power',0,8)
  const outside=position(g,2,'power',0,-8.01)
  const own=position(g,3,'power',-4,0)
  const ally=position(g,0,'power',4,0)
  step(g)
  assert.equal(center.damage(),800)
  assert.equal(edge.damage(),190)
  const restored=g.time+8
  for(const target of [center,edge])assert.ok(Math.abs(target.e.disabledUntil-restored)<1e-8)
  for(let i=0;i<18;i++)step(g)
  assert.equal(center.damage(),1025)
  assert.equal(edge.damage(),255)
  for(let i=0;i<18;i++)step(g)
  assert.equal(center.damage(),1250)
  assert.equal(edge.damage(),320)
  for(const target of [center,edge])assert.ok(Math.abs(target.e.disabledUntil-restored)<1e-8)
  for(const target of [outside,own,ally]) {
    assert.equal(target.damage(),0)
    assert.ok(!(target.e.disabledUntil>g.time))
  }
})

for(const [distance,damage] of [[13.65,45],[13.66,0]]) {
  test('Stationary Soviet missile ship at '+distance+' tiles from an enemy transport',()=>{
    const g=match('soviet',true)
    assert.equal(defFor(g,3,'destroyer').range,13.65)
    assert.equal(defFor(g,1,'destroyer').range,11.5)
    const ship=get(g,3,'destroyer'), target=get(g,1,'transport')
    Object.assign(ship,{x:52.5,y:32.5})
    Object.assign(target,{x:ship.x+distance,y:ship.y})
    stop(g,ship)
    stop(g,target)
    const hp=target.hp
    step(g)
    assert.equal(hp-target.hp,damage)
    assert.equal(g.events.some(e=>e.kind==='shot' && e.source===ship.id),damage>0)
  })
}

test('force fire respects air, land and naval restrictions and does not hurt other friendly targets',()=>{
  const g=createGame({mode:'custom',seed:8,teams:[0,0,1,1],factions:['soviet'],fleetStart:true})
  const unit=type=>get(g,0,type)
  const order=(source,target)=>command(g,0,{kind:'forceAttack',ids:[source.id],target:target.id})
  const hp=new Map(g.entities.map(e=>[e.id,e.hp]))
  const transport=unit('transport'),ship=unit('destroyer')
  assert.notEqual(order(unit('submarine'),unit('tank')),true)
  assert.equal(order(unit('submarine'),get(g,1,'transport')),true)
  assert.equal(order(unit('submarine'),transport),true)
  assert.equal(order(unit('carrier'),ship),true)
  for(let i=0;i<30;i++)step(g)
  assert.ok(transport.hp<hp.get(transport.id))
  assert.ok(ship.hp<hp.get(ship.id))
  for(const e of g.entities)if(e!==transport&&e!==ship)assert.equal(e.hp,hp.get(e.id))
  const ground=unit('tank'),plane=unit('scout')
  plane.type='heli'
  assert.notEqual(order(ground,plane),true)
  assert.equal(order(unit('rocket'),plane),true)
  step(g)
  assert.ok(plane.hp<hp.get(plane.id))
})

test('a powered defensive tower can focus a friendly target until stopped',()=>{
  const g=createGame({seed:4,ai:false})
  const tower=get(g,0,'power'),hq=get(g,0,'hq'),before=hq.hp
  tower.type='turret'
  const cmd={ids:[tower.id],target:hq.id}
  assert.notEqual(command(g,0,{...cmd,kind:'attack'}),true)
  assert.equal(command(g,0,{...cmd,kind:'forceAttack'}),true)
  step(g)
  assert.ok(hq.hp<before)
  const damaged=hq.hp
  stop(g,tower)
  for(let i=0;i<30;i++)step(g)
  assert.equal(hq.hp,damaged)
})
