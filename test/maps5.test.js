import assert from 'node:assert/strict'
import test from 'node:test'
import {BATTLEFIELDS, SIZE, sizeFor, blocksGround, createMap, createOreFields, createOrePillars, roadsFor} from '../public/map.js'
import {DEFS, canPlace, createGame, step} from '../public/sim.js'
import {Minimap} from '../public/minimap.js'

const wet=t=>t==='water'||t==='bridge'
function flood(map,n,start,allowed) {
  const reached=new Set([start])
  for(const i of reached)for(const j of [i-1,i+1,i-n,i+n]){
    if(j>=0 && j<map.length && Math.abs(j%n-i%n)<=1 && allowed(map[j]))reached.add(j)
  }
  return reached
}

for (const seed of [5,6,7]) {
  test(BATTLEFIELDS[seed-1]+' has a continuous shipping lane and symmetric co-op landing beaches',()=>{
    const n=sizeFor(seed), tile=({x,y})=>Math.floor(x)+n*Math.floor(y)
    const map=createMap(seed), game=createGame({seed,mode:'coop',ai:false})
    assert.equal(n,96)
    assert.equal(game.size,n)
    assert.equal(map.length,n*n)
    assert.deepEqual(map,map.slice().reverse())
    assert.equal(game.beacon.x,n/2)
    assert.equal(game.beacon.y,n/2)
    const home=16+70*n
    const sea=flood(map,n,home,wet)
    assert.ok(sea.size>n*n*.2)
    assert.ok(sea.has(n*n-1-home))
    assert.equal(sea.size,map.filter(wet).length)
    for(const state of [game,structuredClone(game)]){
      assert.ok(canPlace(state,0,'shipyard',16.5,70.5))
      assert.ok(canPlace(state,2,'shipyard',16.5,70.5))
      assert.ok(canPlace(state,1,'shipyard',79.5,25.5))
    }
    for(const i of [26+71*n,n*n-1-(26+71*n)])assert.ok(sea.has(i))
    // Every bridge must belong to a two-lane road. Other roads must
    // remain land so a unit cannot cross a channel with no rendered deck.
    const bridges=roadsFor(seed).filter(r=>r[4]===2)
    for(const i of sea)if(map[i]==='bridge'){
      assert.ok(bridges.some(([x,y,,end])=>[i,n*n-1-i].some(j=>
        (j%n===x||j%n===x+1)&&Math.floor(j/n)>=y&&Math.floor(j/n)<=end)))
    }
    const occupied=map.slice()
    for(const e of game.entities){
      assert.ok(!blocksGround(map[tile(e)]))
      const d=DEFS[e.type]
      if(d.kind!=='building')continue
      const half=d.size/2
      for(let y=e.y-half;y<e.y+half;y++)for(let x=e.x-half;x<e.x+half;x++){
        assert.ok(!blocksGround(occupied[x+y*n]))
        occupied[x+y*n]='rock'
      }
    }
    const land=flood(occupied,n,tile(game.beacon),t=>!blocksGround(t))
    for(const i of [26+72*n,n*n-1-(26+72*n)])assert.ok(land.has(i))
    const drills=createOrePillars(seed)
    assert.equal(drills.length,8)
    assert.equal(map.filter(t=>t==='pillar').length,drills.length)
    assert.deepEqual(game.ores,createOreFields(seed))
    for(const p of drills)assert.equal(map[tile(p)],'pillar')
    for(const ore of game.ores){
      assert.ok(land.has(tile(ore)))
      assert.equal(drills.some(p=>p.field===ore.field),ore.kind==='gold')
    }
    for(const e of game.entities)if(e.type==='harvester')assert.ok(land.has(tile(e)))
    for(let j=0;j<240;j++)step(game)
    assert.ok(game.players.every(p=>p.stats.income>0))
  })
}

test('phone and desktop minimap gestures invert the projection on small and large battlefields',()=>{
  for(const seed of [1,5,4,6,3,7,2]){
    const size=sizeFor(seed)
    assert.equal(size,seed<=4?SIZE:96)
    for(const [width,height] of [[228,68],[275,141]]){
      const rect={width,height,left:610,top:30}
      const map={size,canvas:{getBoundingClientRect:()=>rect}}
      for(const [x,y] of [[14,size-16],[size/2,size/2],[size-14,16],[.5,size-.5],[size-.5,size-.5]]){
        const u=rect.left+width/2+(x-y)*(width/2-2)/size
        const v=rect.top+2+(x+y)*(height/2-2)/size
        const p=Minimap.prototype.point.call(map,u,v)
        assert.ok(Math.abs(p.x-x)<1e-9&&Math.abs(p.y-y)<1e-9)
      }
    }
  }
})
