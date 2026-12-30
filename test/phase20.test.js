import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,step,saveSimulation,resumeSimulation,spawn,canProduce,canPlace,queueFor,
  phaseReady,phasePreview,canSupport,updateBase,maxHp,createMap,PHASE_TIME,IRON_TIME,defFor} from '../public/sim.js'

const ticks=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const clone=g=>resumeSimulation(structuredClone(saveSimulation(g)))
function rig(owner,options={}){
  const g=createGame({ai:false,seed:11,...options})
  spawn(g,owner,'power',67,66)
  spawn(g,owner,'phaseLab',72.5,70.5)
  updateBase(g)
  g.players[owner].phaseCharge=100
  return g
}
const jump=(g,x,y,a,b)=>command(g,0,{kind:'phase',from:{x,y},x:a,y:b})
const curtain=(g,x,y)=>command(g,1,{kind:'phase',x,y})

test('one of each device, separate clocks, disabled games and old saves',()=>{
  const off=createGame({ai:false,superWeapons:false})
  for(const type of ['superweapon','phaseLab']){
    assert.match(canProduce(off,0,type),/关闭/)
    assert.equal(canPlace(off,0,type,16.5,52.5),false)
  }
  assert.match(jump(off,8,56,8,51),/关闭/)
  const g=createGame({ai:false,seed:11})
  const p=g.players[0]
  assert.equal(queueFor('phaseLab'),'defense')
  assert.match(canProduce(g,0,'phaseLab'),/研究所/)
  spawn(g,0,'lab',70,65)
  assert.equal(command(g,0,{kind:'build',type:'phaseLab'}),true)
  assert.match(canProduce(g,0,'phaseLab'),/限建/)
  assert.equal(canProduce(g,0,'superweapon'),true)
  assert.equal(command(g,0,{kind:'build',type:'superweapon'}),true)
  assert.deepEqual(p.defenseQueue.map(e=>e.type),['phaseLab','superweapon'])
  p.defenseQueue.length=0
  const lab=spawn(g,0,'phaseLab',76.5,68.5)
  spawn(g,0,'superweapon',72.5,79.5)
  updateBase(g)
  assert.ok(p.used>p.power)
  ticks(g,30)
  assert.equal(p.phaseCharge,0)
  assert.match(phaseReady(g,0),/缺电/)
  spawn(g,0,'power',65,72)
  spawn(g,0,'power',67,72)
  updateBase(g)
  ticks(g,PHASE_TIME*20-1)
  assert.ok(p.phaseCharge<100)
  step(g)
  assert.equal(phaseReady(g,0),true)
  assert.ok(p.superCharge>83&&p.superCharge<84)
  assert.equal(command(g,0,{kind:'sell',ids:[lab.id]}),true)
  assert.equal(p.phaseCharge,0)
  assert.ok(p.superCharge>83)
  delete p.phaseCharge
  assert.equal(clone(g).players[0].phaseCharge,0)
})

test('chrono moves a formation, clears stale routes and excludes aircraft, buildings, protected assets and the next cell',()=>{
  const g=rig(0),p=g.players[0]
  const a=spawn(g,0,'tank',77.25,79.75),b=spawn(g,1,'scout',78.5,80.5)
  const out=spawn(g,0,'tank',79.01,80.5),air=spawn(g,1,'heli',77.5,80.5)
  const protectedUnit=spawn(g,0,'mcv',76.5,80.5)
  protectedUnit.missionProtected=true
  const infantry=spawn(g,0,'rifle',76.5,79.5)
  const structure=spawn(g,1,'turret',77.5,81.5)
  const from={x:77.5,y:80.5}
  updateBase(g)
  command(g,0,{kind:'move',ids:[a.id],x:90,y:90})
  const field=phasePreview(g,0,83,81,from)
  assert.deepEqual(field.units,[a,b,infantry])
  assert.deepEqual(field.losses,[infantry])
  assert.equal(p.phaseCharge,100)
  assert.equal(jump(g,77,80,83,81),true)
  assert.deepEqual([a.x,a.y,b.x,b.y],[83.25,80.75,84.5,81.5])
  assert.deepEqual([out.x,air.x,protectedUnit.x,structure.x],[79.01,77.5,76.5,77.5])
  assert.equal(infantry.hp,0)
  assert.equal(a.order,'guard')
  assert.equal(p.phaseCharge,0)
  assert.ok(g.events.some(e=>e.kind==='chronoIn'&&e.x===83.5))
  const saved=clone(g)
  ticks(saved,12)
  assert.equal(saved.entities.find(e=>e.id===a.id).phaseUntil,1.2)
  assert.ok(!saved.events.some(e=>e.kind==='shot'&&e.source===a.id))
  ticks(saved,17)
  assert.ok(saved.events.some(e=>e.kind==='shot'&&e.source===a.id))
})

test('rejected casts are atomic, never disclosing unseen locations or consuming charge',()=>{
  const g=rig(0)
  const u=spawn(g,0,'tank',77.5,80.5)
  spawn(g,1,'wall',80.5,80.5)
  updateBase(g)
  assert.match(command(g,0,{kind:'phase',x:80.5,y:80.5}),/步骤/)
  assert.match(jump(g,77.5,80.5,80,80),/占用/)
  assert.match(jump(g,77,80,77,80),/另一个/)
  assert.match(jump(g,77,80,-1,80),/地图/)
  assert.match(jump(g,77,80,NaN,80),/地图/)
  assert.match(jump(g,77,80,90,117),/侦察/)
  assert.match(jump(g,78,76,79,81),/源区/)
  assert.equal(g.players[0].phaseCharge,100)
  assert.equal(u.x,77.5)
  assert.equal(g.events.length,0)
  assert.equal(canSupport(g,0,'phase',77.5,80.5),true)
  assert.equal(jump(g,77,80,83,80),true)
  assert.match(jump(g,83,80,77,80),/还需/)
})

test('land and sea mismatch destroys tanks or ships, amphibious units and embarked cargo travel together',()=>{
  for(const type of ['destroyer','tank','mcv','transport']){
    const g=rig(0,{seed:4})
    const ship=type==='destroyer'||type==='transport'
    const x=30.5,y=ship?26.5:36.5,b=ship?36.5:26.5
    const map=createMap(4)
    assert.equal(map[26*g.size+30],'water')
    assert.notEqual(map[36*g.size+30],'water')
    spawn(g,0,'heli',30.5,31.5)
    const u=spawn(g,type==='transport'?0:1,type,x,y)
    if(type==='transport'){
      const foot=spawn(g,0,'rifle',x,y)
      assert.equal(command(g,0,{kind:'load',ids:[foot.id],target:u.id}),true)
      ticks(g,3)
      assert.deepEqual(u.cargoIds,[foot.id])
    }
    assert.equal(jump(g,x,y,x,b),true,type)
    if(defFor(g,u.owner,type).amphibious){
      assert.equal(u.y,b)
      assert.ok(u.hp>0)
      if(type==='transport')assert.equal(u.cargoIds.length,1)
    }else assert.equal(u.hp,0)
  }
})

test('iron field kills exposed infantry of both teams, protects allied and enemy vehicles and overlapping structures, then expires',()=>{
  const g=rig(1)
  const a=spawn(g,1,'tank',77.5,80.5),b=spawn(g,0,'tank',78.5,80.5)
  const inf=spawn(g,0,'rifle',77.5,79.5),own=spawn(g,1,'rocket',78.5,79.5)
  const foe=spawn(g,0,'power',76,82)
  const air=spawn(g,0,'heli',77.5,80.5)
  const far=spawn(g,0,'tank',79.5,81.5)
  updateBase(g)
  assert.equal(curtain(g,77,80),true)
  assert.deepEqual([own.hp,inf.hp],[0,0])
  for(const e of [a,b,foe])assert.equal(e.ironUntil,IRON_TIME)
  for(const e of [air,far])assert.equal(e.ironUntil,undefined)
  assert.equal(command(g,0,{kind:'attack',ids:[b.id],target:a.id}),true)
  const save=clone(g),tank=save.entities.find(e=>e.id===a.id)
  step(save)
  assert.ok(save.events.some(e=>e.kind==='shot'&&e.deflected))
  ticks(save,IRON_TIME*20-2)
  assert.equal(tank.hp,maxHp(save,tank))
  ticks(save,45)
  assert.ok(tank.hp<maxHp(save,tank))
})

test('iron stops nuclear damage, lightning and chrono, preserving the second charge',()=>{
  for(const owner of [0,1]){
    const g=rig(1)
    spawn(g,0,'phaseLab',80.5,75.5)
    spawn(g,0,'power',70,67)
    const a=spawn(g,1,'tank',77.5,80.5)
    updateBase(g)
    g.players[0].phaseCharge=100
    assert.equal(curtain(g,77,80),true)
    assert.match(jump(g,77,80,80,80),/源区/)
    assert.equal(g.players[0].phaseCharge,100)
    g.strikes.push({kind:'super',owner,time:g.time+.1,x:77.5,y:80.5,id:999})
    ticks(g,45)
    assert.equal(a.hp,maxHp(g,a))
    assert.equal(a.disabledUntil,undefined)
  }
})

for(const faction of ['allies','soviet'])test('AI uses '+faction+' tactical weapon to support a real engagement',()=>{
  const g=rig(1,{ai:'hard',factions:['soviet',faction]})
  const tanks=[0,1,2].map(i=>spawn(g,1,'tank',75.5,79.5+i))
  if(faction==='allies'){
    spawn(g,0,'power',96,80)
    spawn(g,1,'scout',88,80)
  }else spawn(g,0,'tank',81,80)
  updateBase(g)
  step(g)
  assert.ok(g.players[1].phaseCharge<1)
  if(faction==='allies')assert.ok(tanks.every(e=>e.x>88&&e.order==='attack'))
  else assert.ok(tanks.every(e=>e.ironUntil>g.time))
})
