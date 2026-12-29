import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,command,canPlace,canSupport,defFor,createMap} from '../public/sim.js'
import {bridgeSpans,terrainMap,terrainTarget} from '../public/demolition.js'

const own=(g,type,owner=0)=>g.entities.find(e=>e.type===type&&e.owner===owner)
const issue=(g,cmd)=>assert.equal(command(g,0,cmd),true,JSON.stringify(cmd))
const wait=(g,done,ticks=500)=>{
  for(let n=0;n<ticks&&!done();n++)step(g)
  assert.ok(done(),'unmet condition at '+g.time)
}
const crossing={x:13.5,y:33.5}
const bridge=g=>terrainTarget(g,crossing.x,crossing.y)
const fresh=(settings={})=>createGame({ai:false,seed:1,...settings})
function demolish(g,unit) {
  issue(g,{kind:'demolish',ids:[unit.id],...crossing})
  wait(g,()=>!bridge(g).hp)
}

test('one deck per span, no orphan cells or shared HP between maps',()=>{
  for(let seed=1;seed<=13;seed++){
    const map=createMap(seed),spans=bridgeSpans(seed)
    assert.equal(new Set(spans.flatMap(s=>s.tiles)).size,map.filter(t=>t==='bridge').length)
    for(const span of spans)for(const i of span.tiles)assert.equal(map[i],'bridge')
  }
})

test('a cleared forest opens ground movement and local and network building previews',()=>{
  const g=fresh(),tank=own(g,'tank'),tree={x:15.5,y:48.5}
  const order={kind:'demolish',ids:[tank.id],...tree}
  assert.equal(canPlace(g,0,'wall',tree.x,tree.y),false)
  assert.notEqual(command(g,0,{...order,x:-1}),true)
  assert.notEqual(command(g,0,{...order,x:14,y:56}),true)
  issue(g,order)
  step(g)
  const partial=terrainTarget(g,tree.x,tree.y)
  assert.ok(partial.hp>0&&partial.hp<partial.maxHp)
  wait(g,()=>!terrainTarget(g,tree.x,tree.y))
  assert.notEqual(command(g,0,order),true)
  for(const view of [g,structuredClone(g)]){
    assert.equal(terrainMap(view)[15+48*g.size],'grass')
    assert.equal(canPlace(view,0,'wall',tree.x,tree.y),true)
  }
  assert.equal(terrainMap(fresh())[15+48*g.size],'forest')
  issue(g,{kind:'move',ids:[tank.id],...tree})
  wait(g,()=>Math.hypot(tank.x-tree.x,tank.y-tree.y)<.1)
})

test('a collapsed deck blocks infantry and drops ground occupants but leaves ships and aircraft intact',()=>{
  const g=fresh()
  const tank=Object.assign(own(g,'tank'),{x:13.5,y:38.5})
  const infantry=Object.assign(own(g,'rocket'),crossing)
  const ship=Object.assign(own(g,'scout'),{type:'cutter',x:14.5,y:32.5})
  const aircraft=Object.assign(own(g,'rifle'),{type:'heli',x:14.5,y:34.5})
  issue(g,{kind:'stop',ids:[infantry.id,ship.id,aircraft.id]})
  const span=bridge(g)
  demolish(g,tank)
  assert.equal(infantry.hp,0)
  assert.ok(ship.hp&&aircraft.hp)
  assert.equal(g.players[0].stats.destroyed,0)
  assert.equal(g.players[0].stats.lost,1)
  g.players[0].charge=100
  for(const view of [g,structuredClone(g)]){
    for(const i of span.tiles)assert.equal(terrainMap(view)[i],'water')
    assert.notEqual(canSupport(view,0,'drop',crossing.x,crossing.y),true)
    assert.equal(terrainTarget(view,35.5,35.5).hp,span.maxHp)
  }
  issue(g,{kind:'move',ids:[tank.id],x:13.5,y:28.5})
  for(let i=0;i<95;i++){
    step(g)
    assert.ok(!span.tiles.includes(Math.floor(tank.x)+g.size*Math.floor(tank.y)))
  }
  assert.ok(tank.y>30.5)
})

test('engineer on the near bank restores the full span after a far-end click, reopening the crossing',()=>{
  const g=fresh()
  const tank=Object.assign(own(g,'tank'),{x:13.5,y:38.5})
  const engineer=Object.assign(own(g,'rifle'),{type:'engineer',x:14.5,y:40.5})
  issue(g,{kind:'stop',ids:[engineer.id]})
  const repair={kind:'engineer',ids:[engineer.id],x:13.5,y:31.5}
  assert.notEqual(command(g,0,repair),true)
  demolish(g,tank)
  issue(g,repair)
  step(g)
  assert.equal(bridge(g).hp,0)
  wait(g,()=>bridge(g).hp===bridge(g).maxHp,70)
  assert.ok(engineer.y>=36)
  assert.ok(!g.entities.includes(engineer))
  assert.equal(g.players[0].stats.lost,0)
  assert.ok(g.events.some(e=>e.kind==='restored'&&e.type==='bridge'))
  for(const i of bridge(g).tiles)assert.equal(terrainMap(structuredClone(g))[i],'bridge')
  issue(g,{kind:'move',ids:[tank.id],x:13.5,y:28.5})
  wait(g,()=>tank.y<29,100)
})

test('trained engineers fully restore own and allied structures once, with no enemy or healthy targets',()=>{
  const g=fresh({mode:'coop',factions:['allies','soviet','soviet']})
  issue(g,{kind:'build',type:'barracks'})
  wait(g,()=>g.players[0].buildQueue[0].progress>=1)
  issue(g,{kind:'place',x:20,y:59})
  for(let n=0;n<2;n++)issue(g,{kind:'train',type:'engineer'})
  const engineers=()=>g.entities.filter(e=>e.type==='engineer'&&e.owner===0)
  wait(g,()=>engineers().length===2)
  const task=target=>({kind:'engineer',ids:engineers().map(e=>e.id),target:target.id})
  const hostile=own(g,'power',1)
  hostile.hp=30
  assert.notEqual(command(g,0,task(hostile)),true)
  assert.notEqual(command(g,0,task(own(g,'power'))),true)
  for(const owner of [2,0]){
    const site=own(g,'hq',owner)
    site.hp=1
    const count=engineers().length
    issue(g,task(site))
    wait(g,()=>site.hp===defFor(g,owner,'hq').hp)
    assert.equal(engineers().length,count-1)
  }
  assert.equal(g.players[0].stats.lost,0)
})

test('warheads, demolition vehicles and naval fire can break bridges',()=>{
  for(const type of ['blastTank','blastCar','carrier','submarine','super']){
    const g=fresh({factions:['soviet','allies']})
    if(type==='super'){
      g.strikes.push({kind:type,owner:0,time:.05,...crossing})
      step(g)
      assert.equal(bridge(g).hp,0)
    }else{
      const unit=Object.assign(own(g,'tank'),{type},type.startsWith('blast')?{x:13.5,y:38.5}:{x:8.5,y:33.5})
      demolish(g,unit)
      if(type.startsWith('blast'))assert.equal(unit.hp,0)
    }
  }
})

test('regular and veteran AI pay for a bridge crew on the relay route while recruits leave it closed',()=>{
  for(const ai of ['easy','normal','hard']){
    const g=fresh({ai,factions:['soviet','soviet']})
    g.strikes.push({owner:0,time:.05,kind:'super',x:36,y:36})
    step(g)
    const deck=()=>terrainTarget(g,36,36)
    assert.equal(deck().hp,0)
    let queued=false,moving=false
    for(let i=0;i<1300&&!deck().hp;i++){
      step(g)
      queued||=g.players[1].unitQueue.some(q=>q.type==='engineer')
      moving||=g.entities.some(e=>e.owner===1&&e.order==='engineer')
    }
    assert.equal(queued,ai!=='easy')
    assert.equal(moving,ai!=='easy')
    assert.equal(deck().hp,ai==='easy'?0:deck().maxHp)
  }
})
