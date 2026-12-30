import test from 'node:test'
import assert from 'node:assert/strict'
import {SIZE as N,createMap,createOrePillars,roadsFor,blocksGround} from '../public/map.js'
import {DEFS,createGame,canSupport,canPlace,command,step} from '../public/sim.js'

const tile=({x,y})=>Math.floor(y)*N+Math.floor(x)
const unit=(game,type)=>game.entities.find(e=>e.owner===0&&e.type===type)
const issue=(game,u,kind,target={})=>assert.equal(command(game,u.owner,{
  kind,ids:[u.id],x:target.x,y:target.y
}),true)
const run=(game,ticks)=>{for(let i=0;i<ticks;i++)step(game)}
function sandbox(seed=1){
  const g=createGame({ai:false,seed})
  for(const e of g.entities)if(e.type==='harvester')issue(g,e,'stop')
  return g
}

test('blocked forests and drills leave every ore field accessible from all co-op spawns',()=>{
  // 42 and 48 both have procedural groves that would enclose minerals.
  for(const seed of [1,2,3,4,21,42,48]){
    const game=createGame({seed,mode:'coop',ai:false}),map=createMap(seed)
    assert.deepEqual(map,map.slice().reverse())
    const drills=createOrePillars()
    assert.equal(drills.length,6)
    assert.equal(map.filter(t=>t==='pillar').length,6)
    for(const p of drills){
      assert.equal(p.kind,'gold')
      assert.equal(map[tile(p)],'pillar')
    }
    for(const e of game.entities) {
      assert.ok(!blocksGround(map[tile(e)]))
      if(DEFS[e.type].kind!=='building')continue
      const r=DEFS[e.type].size/2
      for(let y=e.y-r;y<e.y+r;y++) for(let x=e.x-r;x<e.x+r;x++) {
        assert.ok(!blocksGround(map[y*N+x]))
        map[y*N+x]='rock'
      }
    }
    const open=new Set([tile(unit(game,'harvester'))])
    for(const i of open)for(const j of [i-N,i+N,i+1,i-1]) {
      if(j>=0&&j<map.length&&Math.abs(i%N-j%N)<=1&&!blocksGround(map[j]))open.add(j)
    }
    for(const ore of game.ores) {
      assert.equal(drills.some(p=>p.field===ore.field),ore.kind==='gold')
      assert.ok(open.has(tile(ore)),JSON.stringify({seed,ore}))
    }
    for(const e of game.entities.filter(e=>e.type==='harvester'))assert.ok(open.has(tile(e)))
    assert.ok(open.has(tile(game.beacon)))
  }
})

test('ground traffic goes around trunks and drills, aircraft can fly over them',()=>{
  const map=createMap(1)
  for(const obstacle of [{x:4.5,y:47.5,type:'forest'},{...createOrePillars()[0],type:'pillar'}]){
    assert.equal(map[tile(obstacle)],obstacle.type)
    const {x,y}=obstacle
    for(const type of ['tank','rifle','harvester','heli']){
      const g=sandbox()
      const e=unit(g,type==='heli'?'scout':type)
      Object.assign(e,{x:x-2,y,type})
      const dest={x:x+2,y}
      let over=false
      issue(g,e,'move',dest)
      for(let i=0;i<150;i++){
        step(g)
        if(tile(e)===tile(obstacle))over=true
        if(type!=='heli')assert.equal(blocksGround(map[tile(e)]),false)
      }
      assert.equal(over,type==='heli')
      assert.ok(Math.hypot(e.x-dest.x,e.y-dest.y)<.5)
    }
  }
})

test('building and landing previews reject trees and ore pillars, including over LAN',()=>{
  const g=sandbox()
  g.players[0].charge=100
  for(const model of [g,structuredClone(g)]){
    for(const {x,y} of [{x:4.5,y:47.5},createOrePillars()[0]]){
      assert.equal(canPlace(model,0,'wall',x,y),false)
      assert.match(canSupport(model,0,'drop',x,y),/开阔地/)
    }
  }
})

test('harvesters earn twice as much for gems and retain the premium in a mixed load',()=>{
  for(const [first,second,value] of [['gold','gold',300],['gem','gem',600],['gold','gem',450]]){
    const g=sandbox(),truck=unit(g,'harvester'),p=g.players[0]
    const initial=p.money
    for(const [i,kind] of [first,second].entries()) {
      const target=g.ores.find(o=>o.kind===kind)
      Object.assign(truck,{x:target.x,y:target.y})
      issue(g,truck,'harvest',target)
      for(let j=0;j<100;j++)step(g,.04)
      assert.equal(truck.cargo,150*(i+1))
      assert.equal(p.money,initial)
    }
    assert.equal(truck.gems,value-300)
    for(let i=0;i<500&&p.money===initial;i++)step(g)
    assert.equal(p.stats.income,value)
    assert.equal(p.money,initial+value)
    assert.equal(truck.gems,0)
    const receipt=g.events.find(e=>e.kind==='deposit')
    assert.equal(receipt.value,value)
    assert.equal(receipt.gems,value-300)
  }
})

test('only gold mines have replenishing pillars and gem fields stay depleted',()=>{
  const g=sandbox()
  for(const ore of g.ores)ore.amount=0
  run(g,239)
  assert.equal(g.ores.reduce((s,o)=>s+o.amount,0),0)
  step(g)
  for(const {field} of createOrePillars()) {
    const plots=g.ores.filter(o=>o.field===field)
    assert.equal(plots.reduce((s,o)=>s+o.amount,0),100)
    assert.equal(plots.filter(o=>o.amount>0).length,1)
  }
  run(g,240)
  assert.equal(g.ores.filter(o=>o.amount===100).length,12)
  assert.ok(g.ores.every(o=>o.kind!=='gem'||!o.amount))
})

test('fleet maps offer all commanders a harbour on the same navigable water',()=>{
  for(const seed of [1,2,4]) {
    const game=createGame({seed,mode:'coop',ai:false}),map=createMap(seed)
    const [x,y]=seed===1?[19.5,43.5]:[16.5,46.5]
    const north={x:N-x,y:N-y}
    for (const state of [game,structuredClone(game)]) {
      assert.equal(canPlace(state,0,'shipyard',x,y),true)
      assert.equal(canPlace(state,2,'shipyard',x,y),true)
      assert.equal(canPlace(state,1,'shipyard',north.x,north.y),true)
    }
    const sea=new Set([tile({x,y})])
    for(const i of sea)for(const j of [i-N,i+N,i+1,i-1]){
      if(Math.abs(i%N-j%N)<=1 && ['water','bridge'].includes(map[j]))sea.add(j)
    }
    assert.ok(sea.has(tile(north)),'navigation from one harbour to the other')
    assert.ok([...sea].some(i=>map[i]==='bridge'))
    // The renderer projects a deck and masks naval units for every two-wide
    // crossing. An access road must never create an unrendered bridge tile.
    const crossings=roadsFor(seed).filter(r=>r[4]===2)
    for(const i of sea)if(map[i]==='bridge'){
      assert.ok(crossings.some(([x,y,,end])=>[i,N*N-1-i].some(j=>
        (x===j%N||x+1===j%N) && y<=Math.floor(j/N) && end>=Math.floor(j/N))))
    }
    if(seed===4){
      assert.ok(sea.size>N*N/5)
      assert.ok(map.every((t,i)=>t!=='water'||sea.has(i)))
    }
  }
})

test('the strait has a continuous land route across the bridges to both gem mines',()=>{
  const g=sandbox(4),map=createMap(4)
  for(const owner of [0,1]){
    const miner=g.entities.find(e=>e.owner===owner&&e.type==='harvester')
    const goal=g.ores.find(o=>o.x===(owner?46.5:25.5)&&o.y===(owner?29.5:42.5))
    issue(g,miner,'harvest',goal)
    let crossed=false
    for(let t=0;t<1400&&g.players[owner].stats.income===0;t++) {
      step(g)
      if(map[tile(miner)]==='bridge')crossed=true
      assert.ok(!blocksGround(map[tile(miner)]))
    }
    assert.ok(crossed)
    assert.equal(g.players[owner].stats.income,600)
    issue(g,miner,'stop')
  }
})
