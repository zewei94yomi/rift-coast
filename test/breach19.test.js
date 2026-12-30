import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,spawn,command,updateBase,saveSimulation,spottedBy} from '../public/sim.js'

// The central plain on map 11 is passable on all four sides. Force only the
// first wave timer; the AI must select its own objective, route and shooters.
function perimeter({ai='normal',gap=false,near=false,infantry=false,friendly=false,missiles=false}={}){
  const g=createGame({seed:11,ai,superWeapons:false,factions:missiles?['soviet','allies']:[]})
  const brain=saveSimulation(g).state.brains[0]
  const walls=[]
  for(let x=68;x<=94;x++)for(let y=73;y<=86;y++){
    if(x!==68&&x!==94&&y!==73&&y!==86)continue
    if(gap&&x===75&&y===73)continue
    walls.push(spawn(g,Number(friendly),'wall',x+.5,y+.5))
  }
  const site=spawn(g,0,'power',81,near?77:80)
  const squad=Array.from({length:6},(_,i)=>spawn(g,1,missiles?'aa':infantry||i%3===0?'rifle':'tank',78.5+i,72.5))
  updateBase(g)
  if(brain)brain.nextWave=0
  const shots=[]
  let last=0
  const advance=seconds=>{
    for(let i=0;i<20*seconds;i++){
      step(g)
      for(const e of g.events){
        if(e.id<=last)continue
        last=e.id
        if(e.kind==='shot'&&e.owner===1)shots.push(e)
      }
    }
  }
  return {g,site,squad,walls,advance,shots,cuts:()=>shots.filter(e=>e.targetType==='wall')}
}

test('a mixed column takes a side entrance without shooting any walls',()=>{
  const {site,squad,advance,cuts}=perimeter({gap:true})
  advance(22)
  assert.equal(site.hp,0)
  assert.equal(cuts().length,0)
  assert.ok(squad.some(e=>e.type==='rifle'&&e.y>74))
})

test('all difficulties concentrate at most two guns on one necessary opening, then resume the advance',()=>{
  for(const ai of ['easy','normal','hard']){
    const {g,site,squad,walls,advance,cuts}=perimeter({ai})
    advance(22)
    const shots=cuts()
    assert.equal(new Set(shots.map(e=>[e.tx,e.ty].join())).size,1)
    assert.ok(shots.every(e=>e.type==='tank'))
    assert.ok(new Set(shots.map(e=>e.source)).size<=2)
    assert.equal(walls.filter(e=>!e.hp).length,1)
    assert.ok(walls.filter(e=>!e.hp).every(e=>spottedBy(g,1,e)))
    assert.ok(squad.some(e=>e.type==='rifle'&&e.y>74))
    assert.equal(site.hp,0)
  }
})

test('guided missiles ignore the screen and a cleared compound does not attract fire',()=>{
  const {site,advance,cuts,shots,squad}=perimeter({near:true,missiles:true})
  advance(20)
  assert.equal(site.hp,0)
  assert.ok(shots.some(e=>e.targetType==='power'))
  assert.equal(cuts().length,0)
  assert.ok(squad.some(e=>e.x<68))
})

test('already in range, tanks go round to find a firing angle before considering a breach',()=>{
  for(const gap of [true,false]){
    const {site,walls,advance,cuts,shots}=perimeter({near:true,gap})
    advance(20)
    assert.equal(site.hp,0)
    assert.ok(shots.some(e=>e.targetType==='power'))
    assert.equal(walls.filter(e=>!e.hp).length,gap?0:1)
    assert.equal(new Set(cuts().map(e=>[e.tx,e.ty].join())).size,gap?0:1)
    assert.ok(new Set(cuts().map(e=>e.source)).size<=2)
    assert.ok(cuts().every(e=>e.type==='tank'))
  }
})

test('a focused rifleman waits for an opening, then takes the side route without a second order',()=>{
  const {g,site,squad,walls,advance,cuts}=perimeter({near:true,ai:false,infantry:true})
  const u=squad[3],hp=site.hp
  assert.equal(command(g,1,{kind:'attack',ids:[u.id],target:site.id}),true)
  advance(3)
  assert.equal(site.hp,hp)
  assert.equal(u.order,'attack')
  assert.equal(u.y,72.5)
  const gate=walls.find(e=>e.x===75.5&&e.y===73.5)
  assert.equal(command(g,0,{kind:'sell',ids:[gate.id]}),true)
  advance(8)
  assert.ok(u.y>74)
  assert.ok(site.hp<hp)
  assert.equal(u.order,'attack')
  assert.equal(cuts().length,0)
})

test('a second defensive line is hit only through the first opening, not through solid walls',()=>{
  const {g,site,advance,cuts}=perimeter()
  for(let x=69;x<94;x++)spawn(g,0,'wall',x+.5,74.5)
  updateBase(g)
  advance(34)
  assert.equal(site.hp,0)
  assert.deepEqual([...new Set(cuts().map(e=>e.ty))],[73.5,74.5])
  assert.equal(new Set(cuts().map(e=>e.tx)).size,1)
})

test('a newly opened side gate cancels the breach before another salvo',()=>{
  const {g,site,walls,advance,cuts}=perimeter()
  advance(2)
  const before=cuts().length
  assert.ok(before>0)
  const gate=walls.find(e=>e.x===75.5&&e.y===73.5)
  assert.equal(command(g,0,{kind:'sell',ids:[gate.id]}),true)
  advance(20)
  assert.equal(cuts().length,before)
  assert.equal(site.hp,0)
})

test('an infantry platoon and crews blocked by friendly walls never attempt a breach',()=>{
  for(const options of [{infantry:true},{friendly:true}]){
    const {site,advance,cuts}=perimeter(options)
    advance(12)
    assert.equal(cuts().length,0)
    assert.ok(site.hp>0)
  }
})


test('a defender driving into range takes precedence even in the middle of a burst',()=>{
  const {g,advance,cuts,shots}=perimeter()
  advance(2)
  const before=cuts().length
  assert.ok(before>0)
  const defender=spawn(g,0,'tank',80.5,70.5)
  defender.hp=3000
  advance(3)
  assert.ok(defender.hp>0)
  assert.ok(shots.some(e=>e.targetType==='tank'))
  assert.equal(cuts().length,before)
})

test('an unrelated visible enemy wall is spared when removing it cannot open the route',()=>{
  const {g,advance,cuts}=perimeter({friendly:true})
  const decoy=spawn(g,0,'wall',81.5,70.5)
  updateBase(g)
  const hp=decoy.hp
  advance(10)
  assert.equal(spottedBy(g,1,decoy),true)
  assert.equal(decoy.hp,hp)
  assert.equal(cuts().length,0)
})
