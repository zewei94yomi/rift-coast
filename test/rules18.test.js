import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,spawn,defFor,command,maxHp,relocationSite,saveSimulation,resumeSimulation,
  visible,inSensorRange,spottedBy,surveyTeams,explorationFor} from '../public/sim.js'
import {createMission} from '../public/missions.js'

const base=g=>g.entities.find(e=>e.owner===0&&e.id===1)
const wait=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const move=(g,x=22,y=52,owner=0)=>command(g,owner,{kind:'relocate',ids:[1],x,y})

test('relay is absent by default, optional outside mandatory objectives',()=>{
  for(const seed of [1,3,4,11]){
    const g=createGame({seed,ai:false})
    const {x,y}=g.beacon
    spawn(g,0,'rifle',x,y)
    wait(g,320)
    assert.equal(g.beacon.disabled,true)
    assert.equal(g.beacon.owner,null)
    assert.ok(Math.abs(g.players[0].charge-(20+16/3))<1e-7)
    assert.equal(createGame({seed,relay:true}).beacon.disabled,false)
    assert.equal(createGame({seed,control:true}).beacon.disabled,false)
  }
  assert.throws(()=>createGame({relay:'false'}))
  assert.equal(createMission('dunkirk').beacon.disabled,true)
  assert.equal(createMission('dunkirk','normal',true,true).beacon.disabled,false)
  for(const id of ['alamein','normandy','berlin'])assert.equal(createMission(id).beacon.disabled,false)
})

test('relocating an HQ is an actual trip, preserves identity, pauses construction and survives a save',()=>{
  for(const faction of ['allies','soviet']){
    let g=createGame({seed:3,ai:false,factions:[faction,'allies']})
    let h=base(g)
    assert.equal(defFor(g,0,'hq').cost,5000)
    assert.equal(defFor(g,0,'mcv').cost,5000)
    assert.equal(command(g,0,{kind:'build',type:'barracks'}),true)
    wait(g,8)
    const p=g.players[0],before=p.buildQueue[0].progress
    const hp=h.hp-=733
    assert.ok(relocationSite(g,h,22,52))
    assert.notEqual(move(g,22,52,1),true)
    for(const x of [NaN,2.5,-1,g.size,Infinity])assert.notEqual(move(g,x),true)
    assert.equal(h.type,'hq')
    assert.equal(move(g),true)
    assert.equal(h.type,'mcv')
    assert.ok(h.packedHQ)
    assert.equal(h.x,14)
    wait(g,19)
    assert.notEqual(h.x,14)
    assert.equal(p.buildQueue[0].progress,before)
    g=resumeSimulation(structuredClone(saveSimulation(g)))
    wait(g,220)
    h=base(g)
    assert.deepEqual([h.type,h.x,h.y,h.hp],['hq',22,52,hp])
    assert.ok(g.players[0].buildQueue[0].progress>before)
    assert.equal(g.winner,null)
    assert.equal(move(g,14,56),true)
    h.hp-=60
    const expected=Math.round(h.hp/maxHp(g,h)*defFor(g,0,'hq').hp)
    wait(g,220)
    assert.deepEqual([h.type,h.x,h.y,h.hp],['hq',14,56,expected])
    assert.ok(h.hp<hp)
  }
})

test('blocked destinations, stop and fixed objectives never teleport the HQ',()=>{
  const g=createGame({seed:3,ai:false}), h=base(g)
  g.mission={hq:1}
  assert.notEqual(move(g),true)
  delete g.mission
  const blocker=spawn(g,0,'rifle',22.5,52.5)
  assert.notEqual(move(g),true)
  blocker.x=29
  command(g,0,{kind:'stop',ids:[blocker.id]})
  assert.equal(move(g),true)
  wait(g,14)
  assert.equal(command(g,0,{kind:'stop',ids:[h.id]}),true)
  wait(g,100)
  assert.equal(h.type,'mcv')
  assert.equal(move(g),true)
  blocker.x=22.5
  wait(g,170)
  assert.equal(h.type,'mcv')
  blocker.x=29
  wait(g,30)
  assert.equal(h.type,'hq')
})

test('scouted ground keeps live team intel, hidden submarines still need detection',()=>{
  const g=createGame({ai:false,mode:'coop',seed:1})
  const scout=spawn(g,2,'scout',35,35)
  surveyTeams(g)
  scout.x=9;scout.y=58
  const target=spawn(g,1,'tank',36.5,35.5)
  const sub=spawn(g,1,'submarine',36.5,35.5)
  for(const state of [g,resumeSimulation(structuredClone(saveSimulation(g)))]){
    assert.equal(inSensorRange(state,0,target.x,target.y),false)
    assert.equal(visible(state,0,target.x,target.y),true)
    assert.equal(spottedBy(state,0,target),true)
    assert.equal(spottedBy(state,2,target),true)
    assert.equal(spottedBy(state,0,sub),false)
    assert.equal(explorationFor(state,0).has(22,35),true)
    assert.equal(explorationFor(state,1).has(22,35),false)
    assert.equal(visible(state,0,68,69),false)
  }
})

test('cheap infantry kills only grant half the experience of comparable armour',()=>{
  const g=createGame({ai:false})
  const tank=g.entities.find(e=>e.type==='tank'&&!e.owner)
  Object.assign(tank,{x:33.5,y:46.5})
  for(let n=1;n<=6;n++){
    const victim=spawn(g,1,'rifle',36.5,46.5)
    victim.hp=1;victim.disabledUntil=g.time+3
    assert.equal(command(g,0,{kind:'attack',ids:[tank.id],target:victim.id}),true)
    for(let i=0;i<55&&victim.hp>0;i++)step(g)
    assert.equal(tank.experience,n/2)
    assert.equal(tank.rank,n===6?1:0)
  }
})

test('a relocating last base prevents defeat, and idle guards clear the chosen site',()=>{
  const g=createGame({seed:3,ai:false})
  step(g)
  assert.equal(move(g,21,54),true)
  const rest=g.entities.filter(e=>!e.owner&&['power','refinery'].includes(e.type))
  assert.ok(rest.length>=2)
  assert.equal(command(g,0,{kind:'sell',ids:rest.map(e=>e.id)}),true)
  assert.equal(g.winner,null)
  wait(g,250)
  assert.equal(g.winner,null)
  const h=base(g)
  assert.deepEqual([h.type,h.x,h.y],['hq',21,54])
  assert.ok(g.entities.filter(e=>e.type==='rifle').every(u=>Math.max(Math.abs(u.x-h.x),Math.abs(u.y-h.y))>=2.21))
})

test('a pre-18 saved map restores half-tile contacts even when the scout has left',()=>{
  const g=createGame({ai:false,seed:1}),scout=spawn(g,0,'scout',37,36)
  surveyTeams(g)
  const view={known:explorationFor(g,0).known}
  scout.x=12;scout.y=50
  const saved=structuredClone({...saveSimulation(g),view})
  delete saved.state.charts
  const loaded=resumeSimulation(saved)
  assert.equal(inSensorRange(loaded,0,36.5,36.5),false)
  assert.equal(visible(loaded,0,36.5,36.5),true)
  assert.equal(visible(loaded,1,36.5,36.5),false)
})
