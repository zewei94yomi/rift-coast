import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,spawn,command,updateBase,saveSimulation,resumeSimulation,blockingWall,
        defFor,DEFS,spottedBy} from '../public/sim.js'
import {contextFor} from '../public/contact.js'

const advance=(g,seconds)=>{for(let n=0;n<seconds*20&&g.winner===null;n++)step(g)}
const tile=(g,e)=>Math.floor(e.x)+g.size*Math.floor(e.y)
const aim=(g,e,t,kind='attack')=>command(g,e.owner,{kind,ids:[e.id],target:t.id})

test('own and teammate walls block direct fire both ways without unauthorised friendly fire',()=>{
  for(const owner of [0,2]){
    const g=createGame({mode:'coop',seed:11,ai:false})
    const gun=spawn(g,0,'tank',76.5,80.5),wall=spawn(g,owner,'wall',78.5,80.5)
    const enemy=spawn(g,1,'tank',81.5,80.5),hp=wall.hp
    updateBase(g)
    command(g,1,{kind:'stop',ids:[enemy.id]})
    assert.equal(blockingWall(g,gun,enemy),wall)
    assert.equal(blockingWall(g,enemy,gun),wall)
    assert.equal(blockingWall(structuredClone(g),gun,enemy).id,wall.id)
    const mock={g,world:{alive:g.entities,pick:()=>enemy,from:p=>p},player:0,selection:[gun]}
    for(const touch of [false,true]){
      const [kind,text,barrier]=contextFor(mock,{x:0,y:0},touch)
      assert.equal(kind,'cover')
      assert.match(text,/友方墙/)
      assert.equal(barrier.id,wall.id)
    }
    advance(g,.5)
    assert.equal(enemy.hp,defFor(g,1,'tank').hp)
    assert.equal(gun.hp,defFor(g,0,'tank').hp)
    assert.ok(wall.hp<hp,'incoming enemy rounds hit the screening wall')
    assert.ok(!g.events.some(e=>e.source===gun.id&&e.kind==='shot'))
    assert.equal(aim(g,gun,enemy),true)
    step(g)
    assert.equal(enemy.hp,defFor(g,1,'tank').hp)
    assert.equal(aim(g,gun,wall,'forceAttack'),true)
    const before=wall.hp
    step(g)
    assert.equal(wall.hp,before-73)
  }
})

test('an enclosed direct gun holds its fire, a rocket team can fire out, and a gate restores the lock',()=>{
  const g=createGame({seed:11,ai:false})
  const gun=spawn(g,0,'tank',78.5,80.5),b=spawn(g,1,'power',82,80)
  let gate
  for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++){
    if(!x&&!y)continue
    const w=spawn(g,0,'wall',78.5+x,80.5+y)
    if(x===1&&!y)gate=w
  }
  updateBase(g)
  const hp=b.hp
  assert.equal(aim(g,gun,b),true)
  advance(g,2)
  assert.equal(b.hp,hp)
  assert.equal(gate.hp,525)
  const crew=spawn(g,0,'rocket',78.5,80.5)
  assert.equal(aim(g,crew,b),true)
  step(g)
  assert.equal(b.hp,hp-50)
  assert.equal(command(g,0,{kind:'sell',ids:[gate.id]}),true)
  step(g)
  assert.equal(b.hp,hp-50-73)
})

// Independent flood fill of the live walkability graph, starting from the
// first mining truck. Every ground unit and producer gate must still connect.
function checkExits(g,side){
  const own=g.entities.filter(e=>e.owner===side),s=saveSimulation(g).state,n=g.size
  const walls=own.filter(e=>e.type==='wall')
  const hq=own.find(e=>e.type==='hq')
  assert.ok(walls.some(e=>Math.max(Math.abs(e.x-hq.x),Math.abs(e.y-hq.y))===2.5))
  const enemy=s.brains.find(ai=>ai.owner===side).enemy
  const from=g.entities.find(e=>e.owner===enemy&&e.type==='hq')
  const dx=from.x-hq.x,dy=from.y-hq.y,f=6/Math.hypot(dx,dy)
  const gun={type:'tank',owner:enemy,x:hq.x+dx*f,y:hq.y+dy*f}
  assert.equal(blockingWall(g,gun,hq)?.owner,side,'protect the approach from the opposing HQ')
  const open=new Set([tile(g,own.find(e=>e.type==='harvester'))])
  for(const i of open)for(const d of [1,-1,n,-n]){
    const j=i+d
    if(j>=0&&j<s.blocked.length&&!s.blocked[j]&&Math.abs(j%n-i%n)<=1)open.add(j)
  }
  assert.ok(g.players[side].stats.income>2000)
  for(const t of ['factory','barracks','refinery']){
    const sites=own.filter(e=>e.type===t)
    assert.ok(sites.length,t)
    for(const site of sites){
      const r=DEFS[t].size/2+.5
      let exits=0
      for(let x=site.x-r;x<=site.x+r;x++)for(let y=site.y-r;y<=site.y+r;y++){
        if(Math.max(Math.abs(x-site.x),Math.abs(y-site.y))===r&&open.has(tile(g,{x,y})))exits++
      }
      assert.ok(exits>=2,t)
    }
  }
  for(const e of own){
    const d=DEFS[e.type]
    if(!d.flying&&!d.naval&&d.kind==='unit')assert.ok(open.has(tile(g,e)),e.type)
  }
}

test('paid defensive walls leave multiple factory and mine exits in solo, team and resumed matches',()=>{
  for(const seed of [3,4,8,11]){
    const teams=seed<8?[0,1]:[0,1,0,1]
    let g=createGame(seed===3?{seed,ai:'normal'}:
      {seed,mode:'custom',teams,bots:Array(teams.length).fill('normal')})
    advance(g,29)
    assert.ok(g.entities.some(e=>e.type==='wall'))
    g=resumeSimulation(structuredClone(saveSimulation(g)))
    advance(g,61)
    for(const {owner} of saveSimulation(g).state.brains)checkExits(g,owner)
  }
})

function screen(faction,guard=false){
  const g=createGame({seed:11,ai:'normal',superWeapons:false,factions:['soviet',faction]})
  const wall=[]
  for(let x=70;x<=90;x++)wall.push(spawn(g,0,'wall',x+.5,73.5))
  const b=spawn(g,0,'power',81,77)
  const aa=guard?spawn(g,0,'flak',80.5,75.5):null
  updateBase(g)
  return {g,b,wall,aa}
}

test('scouted wall changes paid orders to rocket teams, artillery then aircraft for both armies',()=>{
  for(const faction of ['allies','soviet'])for(const observed of [true,false]){
    const {g,b}=screen(faction)
    spawn(g,1,'radar',observed?81:120,68)
    for(const [t,x,y] of [['barracks',147,20],['factory',150.5,22.5],['lab',150,14],
          ['airfield',150.5,9.5],['power',147,15],['power',147,11]])spawn(g,1,t,x,y)
    updateBase(g)
    const p=g.players[1]
    step(g)
    assert.equal(spottedBy(g,1,b),observed)
    assert.equal(p.vehicleQueue[0].type==='arty',observed)
    if(!observed)continue
    advance(g,27)
    const count=t=>g.entities.filter(e=>e.owner===1&&e.type===t).length
    assert.ok(count('rocket')>=3 && count('arty')>=1 && count('fighter')>=1)
    assert.ok(p.money>=0)
  }
})

test('artillery, missiles and air strikes clear a defended site while the armour spares the wall',()=>{
  for(const faction of ['allies','soviet'])for(const guarded of [false,true]){
    const {g,b,wall,aa}=screen(faction,guarded)
    const group=['rocket','arty','fighter','tank'].map((t,i)=>spawn(g,1,t,79.5+i,71.5))
    updateBase(g)
    const shots=new Map()
    for(let i=0;i<400&&b.hp>0;i++){
      step(g)
      if(!i){
        assert.equal(group[0].goal.x,(aa??b).x)
        assert.equal(group[1].goal.x,(aa??b).x)
        assert.equal(group[2].order,guarded?'move':'attack')
      }
      for(const e of g.events)if(e.kind==='shot'&&e.owner===1)shots.set(e.id,e)
    }
    const used=new Set([...shots.values()].filter(e=>e.targetType==='power').map(e=>e.type))
    assert.deepEqual(used,new Set(['rocket','arty','fighter']))
    assert.equal(b.hp,0)
    if(guarded)assert.equal(aa.hp,0)
    // Nearby positions can receive splash from a bomb on the flak gun.
    assert.ok(wall.every(w=>guarded?w.hp>0:w.hp===600))
    assert.ok(![...shots.values()].some(e=>e.targetType==='wall'))
  }
})
