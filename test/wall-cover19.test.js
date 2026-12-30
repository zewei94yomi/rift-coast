import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGame,createMap,spawn,updateBase,step,command,DEFS,maxHp,defFor,
  saveSimulation,resumeSimulation,acceptsTarget,blockingWall
} from '../public/sim.js'
import {compatibleSave} from '../public/checkpoint.js'

const order=(g,u,target,kind='attack')=>command(g,u.owner,{kind,ids:[u.id],target:target.id})
const advance=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const fresh=()=>createGame({ai:false})
const loss=(g,e)=>g.events.find(a=>a.kind==='loss'&&a.source===e.id)

test('both wall designs halve their HP, old saves retain their damage ratio only once',()=>{
  const g=fresh()
  const wall=spawn(g,0,'wall',24.5,47.5),other=spawn(g,1,'wall',25.5,47.5)
  assert.deepEqual([wall.hp,other.hp],[525,600])
  assert.deepEqual([maxHp(g,wall),maxHp(g,other)],[525,600])
  assert.equal(defFor(g,1,'wall').cost,55)
  // Saved before the balance update. Uneven damage rounds toward survival.
  wall.hp=1050;other.hp=549
  for(const version of ['16.0','17.0','18.0']){
    assert.ok(compatibleSave(version))
    const copy=resumeSimulation(structuredClone({...saveSimulation(g),version}))
    const current=resumeSimulation(structuredClone({...saveSimulation(copy),version:'18.1'}))
    assert.deepEqual(current.entities.filter(e=>e.type==='wall').map(e=>e.hp),[525,275])
  }
})

test('every infantry type rejects hostile and friendly wall orders; mixed selection assigns only valid guns',()=>{
  for(const side of [0,1]){
    for(const type of Object.keys(DEFS).filter(k=>DEFS[k].infantry)){
      const g=fresh()
      const u=spawn(g,side,type,23.5,46.5)
      const wall=spawn(g,1-side,'wall',25.5,46.5)
      const own=spawn(g,side,'wall',24.5,47.5)
      updateBase(g)
      assert.equal(acceptsTarget(u,wall,g),false,type)
      assert.match(order(g,u,wall),/步兵无法攻击围墙/,type)
      assert.match(order(g,u,own,'forceAttack'),/步兵无法攻击围墙/,type)
      const first=wall.hp
      advance(g,20)
      assert.equal(wall.hp,first,type)
      const tank=spawn(g,side,'tank',24.5,45.5)
      assert.equal(command(g,side,{kind:'attack',ids:[u.id,tank.id],target:wall.id}),true)
      assert.equal(tank.order,'attack')
      assert.equal(u.order,'guard')
      step(g)
      assert.ok(wall.hp<first,type)
    }
  }
})

test('blast, flame, chain, splash and piercing infantry weapons do not damage walls indirectly',()=>{
  for(const [side,type] of [[0,'heavy'],[1,'heavy'],[1,'commando'],[1,'mortar'],[1,'saboteur'],[1,'radTrooper']]){
    const g=fresh(),u=spawn(g,side,type,24.5,46.5)
    const target=spawn(g,1-side,'power',26,46)
    const wall=spawn(g,1-side,'wall',27.5,46.5)
    const hp=target.hp
    updateBase(g)
    assert.equal(order(g,u,target),true)
    advance(g,30)
    assert.ok(target.hp<hp,type)
    assert.equal(wall.hp,maxHp(g,wall),type)
    assert.ok(!g.events.some(a=>a.kind==='shot'&&a.source===u.id&&a.targetType==='wall'))
  }
})

test('breaching a wall immediately reopens the shot; its defenders stay at their posts',()=>{
  const g=fresh()
  const u=spawn(g,0,'tank',23.5,46.5),wall=spawn(g,1,'wall',25.5,46.5)
  const target=spawn(g,1,'power',28,46)
  const guard=spawn(g,1,'rifle',34.5,46.5)
  wall.hp=1
  updateBase(g)
  assert.equal(order(g,u,wall),true)
  step(g)
  assert.equal(wall.hp,0)
  assert.equal(u.experience,undefined)
  assert.equal(order(g,u,target),true)
  advance(g,25)
  assert.equal(guard.moving,false)
  advance(g,8)
  assert.equal(guard.moving,true,'defend the power plant once it actually comes under fire')
  assert.equal(loss(g,target).value,73)
})

test('a tank ignores lone walls but a shot at a screened building hits the first wall, then the gap',()=>{
  const g=fresh(),far=spawn(g,1,'wall',26.5,46.5),near=spawn(g,1,'wall',25.5,46.5)
  const u=spawn(g,0,'tank',23.5,46.5)
  updateBase(g)
  advance(g,50)
  assert.deepEqual([near.hp,far.hp],[600,600])
  const target=spawn(g,1,'power',28,46)
  updateBase(g)
  near.hp=far.hp=10
  assert.equal(order(g,u,target),true)
  step(g)
  const shot=g.events.find(e=>e.kind==='shot'&&e.source===u.id)
  assert.deepEqual([shot.targetType,shot.tx,shot.ty],['wall',near.x,near.y])
  assert.deepEqual([near.hp,far.hp,target.hp],[0,10,900])
  advance(g,31)
  assert.deepEqual([far.hp,target.hp],[0,900])
  advance(g,31)
  assert.equal(loss(g,target).value,73)
  assert.equal(u.order,'attack')
})

function fire(type,side,layout=[],restore=false,victim='power'){
  let g=fresh()
  const u=spawn(g,side,type,23.5,46.5),target=spawn(g,1-side,victim,28,46)
  const walls=layout.map(([x,y,owner=1-side])=>spawn(g,owner,'wall',x,y))
  updateBase(g)
  assert.equal(order(g,u,target),true,type)
  if(restore)g=resumeSimulation(structuredClone(saveSimulation(g)))
  const hp=unit=>g.entities.find(e=>e.id===unit.id)?.hp||0
  advance(g,type==='carrier'?45:1)
  return [maxHp(g,target)-hp(target),...walls.map(w=>maxHp(g,w)-hp(w))]
}

test('direct fire follows the segment, including team cover and snapshots without runtime state',()=>{
  const section=[25.5,46.5]
  assert.deepEqual(fire('tank',0),[73])
  assert.deepEqual(fire('tank',0,[section]),[0,73])
  assert.deepEqual(fire('tank',0,[[26.5,46.5],section],true),[0,0,73])
  assert.deepEqual(fire('tank',0,[[25.5,47.5]]),[73,0])
  assert.deepEqual(fire('tank',0,[[22.5,46.5],[29.5,46.5]]),[73,0,0])
  assert.deepEqual(fire('tank',0,[[...section,0]]),[73,0])
  const g=createGame({ai:false,mode:'coop'})
  const u=spawn(g,1,'tank',28.5,46.5),b=spawn(g,0,'power',23,46)
  const w=spawn(g,2,'wall',25.5,46.5)
  updateBase(g)
  assert.equal(blockingWall(g,u,b),w)
  assert.equal(blockingWall(structuredClone(g),u,b).id,w.id)
  assert.equal(order(g,u,b),true)
  step(g)
  assert.equal(w.hp,525-51)
  assert.equal(b.hp,800)
})

test('heavy rounds, flak and piercing beams cannot splash or pierce through a wall, including at point blank',()=>{
  for(const [type,side] of [['tank',1],['aa',1],['tankHunter',0],['assault',0],['assault',1],['teslaTank',1]]){
    const [behind,front]=fire(type,side,[[26.5,46.5]],false,'tank')
    assert.equal(behind,0,type)
    assert.ok(front>0,type)
  }
})

test('missiles, artillery and air attacks including real carrier sorties keep full damage over walls',()=>{
  const weapons=['rocket','destroyer','carrier','fighter','heli','arty']
  for(const side of [0,1]){
    for(const type of weapons.concat(side?['mortar','cruiser']:['aa','falcon','siegeGun'])){
      const normal=fire(type,side)[0]
      assert.ok(normal>0,type)
      assert.deepEqual(fire(type,side,[[24.5,46.5]]),[normal,0],type+' '+side)
    }
  }
  assert.deepEqual(fire('scout',0,[[25.5,46.5]],false,'heli'),[8,0])
})

test('a clear target draws fire before an obstructed one, and rifle fire cannot leak through a wall',()=>{
  const g=fresh()
  const wall=spawn(g,1,'wall',25.5,46.5),u=spawn(g,0,'tank',23.5,46.5)
  const foot=spawn(g,0,'rifle',23.5,46.5)
  const hidden=spawn(g,1,'tank',27.5,46.5)
  const open=spawn(g,1,'power',23,51)
  updateBase(g)
  step(g)
  assert.equal(wall.hp,600)
  assert.equal(hidden.hp,640)
  assert.ok(open.hp<=900-73)
  assert.ok(!g.events.some(a=>a.kind==='shot'&&a.source===foot.id&&a.tx===hidden.x))
  assert.ok(g.events.some(a=>a.kind==='shot'&&a.source===u.id&&a.tx===open.x))
})

test('Ash Strait shore batteries intercept carrier aircraft, while walls alone cannot stop ships',()=>{
  const chart=createMap(4)
  for(const side of [0,1])for(const type of ['destroyer','carrier'])for(const defended of type==='carrier'?[false,true]:[false]){
    const g=createGame({seed:4,ai:false})
    const shooter=spawn(g,side,type,30.5,26.5),target=spawn(g,1-side,'power',31,36)
    const wall=spawn(g,1-side,'wall',30.5,32.5)
    assert.equal(chart[26*g.size+30],'water')
    assert.notEqual(chart[32*g.size+30],'water')
    if(defended)for(let i=0;i<4;i++)spawn(g,1-side,'flak',29.5+i,33.5)
    updateBase(g)
    const before=target.hp
    assert.equal(order(g,shooter,target),true)
    const events=new Set()
    for(let i=0;i<40;i++){
      step(g)
      for(const e of g.events)if(e.kind===(defended?'intercept':'bomb'))events.add(e.id)
    }
    if(type==='carrier')assert.equal(events.size,defFor(g,side,type).wing)
    assert.equal(before-target.hp,defended?0:type==='carrier'?[303,316][side]:[150,135][side])
    assert.equal(wall.hp,maxHp(g,wall))
  }
})

test('an ordered rifle squad can find a firing angle without damaging the wall or losing focus',()=>{
  const g=createGame({seed:11,ai:false})
  const u=spawn(g,0,'rifle',77.5,80.5),b=spawn(g,1,'power',82,80),w=spawn(g,1,'wall',79.5,80.5)
  updateBase(g)
  assert.equal(order(g,u,b),true)
  assert.equal(blockingWall(g,u,b),w)
  step(g)
  assert.equal(b.hp,900)
  assert.ok(u.moving)
  advance(g,18)
  assert.ok(b.hp<900)
  assert.equal(u.order,'attack')
  assert.equal(blockingWall(g,u,b),null)
  assert.equal(w.hp,600)
})

test('clicking the inner wall cannot force direct shells through the outer one',()=>{
  const g=fresh(),tank=spawn(g,0,'tank',23.5,46.5)
  const back=spawn(g,1,'wall',26.5,46.5),front=spawn(g,1,'wall',25.5,46.5)
  updateBase(g)
  assert.equal(blockingWall(g,tank,back),front)
  assert.equal(blockingWall(g,tank,front),null)
  assert.equal(order(g,tank,back),true)
  front.hp=20
  step(g)
  assert.deepEqual([front.hp,back.hp],[0,600])
  advance(g,31)
  assert.equal(back.hp,527)
})
