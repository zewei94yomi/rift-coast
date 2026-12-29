import assert from 'node:assert/strict'
import test from 'node:test'
import {BATTLEFIELDS, armyCorners, cornerPoint, blocksGround, createMap,
  createOreFields, createOrePillars, roadsFor, sizeFor} from '../public/map.js'
import {DEFS, canPlace, command, createGame, step} from '../public/sim.js'

const wet=t=>t==='water'||t==='bridge'
function reachable(map,n,start,allows) {
  const seen=new Set([start])
  for(const i of seen)for(const j of [i+1,i-1,i+n,i-n]){
    if(j>=0&&j<map.length&&Math.abs(i%n-j%n)<=1&&allows(map[j]))seen.add(j)
  }
  return seen
}

test('the host retains the original corner, partners share a bank regardless of lobby order',()=>{
  assert.deepEqual(armyCorners([3,2]),[0,1])
  assert.deepEqual(armyCorners([0,1,2,3]),[0,1,2,3])
  for(const teams of [[2,1,2,1],[3,3,1,1],[3,1,1,3],[1,2,3,2],[3,1,1],[2,1,2],[2,2,1]]){
    const corners=armyCorners(teams)
    assert.equal(corners[0],0)
    assert.equal(new Set(corners).size,teams.length)
    for(const t of new Set(teams)){
      const pair=corners.filter((_,i)=>teams[i]===t)
      if(pair.length===2)assert.equal(pair[0]%2,pair[1]%2)
    }
  }
})

for(const seed of [8,9,10]){
  test(BATTLEFIELDS[seed-1]+' supports four simultaneous landings from the fleet opening',()=>{
    const g=createGame({seed,mode:'custom',teams:[1,2,1,2],fleetStart:true})
    const ferries=g.entities.filter(e=>e.type==='transport')
    const staging={8:[41.5,80.5],9:[41.5,87.5],10:[39.5,80.5]}[seed]
    const troops=ferries.map(ship=>['tank','scout','rocket','rifle'].map(type=>
      g.entities.find(u=>u.owner===ship.owner&&u.type===type)))
    for(const [i,ship] of ferries.entries()){
      const ids=troops[i].map(u=>u.id)
      assert.equal(command(g,ship.owner,{kind:'load',target:ship.id,ids}),true)
    }
    for(let tick=0;tick<240;tick++)step(g)
    for(const ship of ferries){
      assert.equal(ship.cargoIds.length,4)
      const p=cornerPoint(g.size,g.corners[ship.owner],...staging)
      assert.equal(command(g,ship.owner,{kind:'unload',ids:[ship.id],...p}),true)
    }
    for(let tick=0;tick<520;tick++)step(g)
    for(const [i,ship] of ferries.entries()){
      assert.equal(ship.cargoIds.length,0)
      assert.ok(troops[i].every(u=>u.landedAt&&g.entities.includes(u)))
    }
  })

  test(BATTLEFIELDS[seed-1]+' has mirrored ports, mine routes, unobstructed fleets and working bridges',()=>{
    const n=sizeFor(seed),map=createMap(seed)
    assert.equal(n,120)
    assert.equal(map.length,n*n)
    assert.deepEqual(map,createMap(seed))
    const tile=({x,y})=>Math.floor(y)*n+Math.floor(x)
    const decks=roadsFor(seed).filter(r=>r[4]===2)
    for(let i=0;i<map.length;i++){
      assert.equal(map[i],map[n*n-1-i])
      assert.equal(map[i],map[i+n-1-2*(i%n)])
      if(map[i]==='bridge'){
        // Ground units use the two lanes on deck, ships sail underneath.
        assert.ok(decks.some(([x,y,,end])=>[i,n*n-1-i].some(j=>
          Math.floor(j/n)>=y&&Math.floor(j/n)<=end&&[x,x+1].includes(j%n)&&
          map[j-j%n+x]==='bridge'&&map[j-j%n+x+1]==='bridge')))
      }
    }
    const cfg={seed,mode:'custom',teams:[3,2,2,3]}
    const standard=createGame(cfg),fleet=createGame({...cfg,fleetStart:true})
    const occupied=map.slice()
    for(let owner=0;owner<4;owner++){
      const port=cornerPoint(n,fleet.corners[owner],16.5,n-25.5)
      for(const game of [standard,structuredClone(standard)])assert.ok(canPlace(game,owner,'shipyard',port.x,port.y))
      const units=fleet.entities.filter(e=>e.owner===owner)
      for(const name of ['hq','refinery','shipyard','carrier','destroyer','transport','submarine']){
        assert.equal(units.filter(e=>e.type===name).length,1)
      }
      for(const e of units){
        const d=DEFS[e.type]
        if(d.kind!=='building')continue
        const r=d.size/2
        for(let y=e.y-r;y<e.y+r;y++)for(let x=e.x-r;x<e.x+r;x++){
          const i=x+y*n
          assert.ok(e.type==='shipyard'?occupied[i]==='water':!blocksGround(occupied[i]))
          occupied[i]='rock'
        }
      }
    }
    const carrier=fleet.entities.find(e=>e.type==='carrier')
    const sea=reachable(occupied,n,tile(carrier),wet)
    const land=reachable(occupied,n,tile(fleet.beacon),t=>!blocksGround(t))
    assert.equal(sea.size,occupied.filter(wet).length)
    assert.ok(sea.size>n*n*.3)
    for(const e of fleet.entities){
      const d=DEFS[e.type]
      if(d.kind==='unit')assert.ok((d.naval?sea:land).has(tile(e)),e.owner+' '+e.type)
    }
    const drills=createOrePillars(seed)
    assert.equal(drills.length,12)
    assert.equal(map.filter(t=>t==='pillar').length,drills.length)
    for(const p of drills)assert.equal(map[tile(p)],'pillar')
    for(const ore of createOreFields(seed)){
      assert.ok(land.has(tile(ore)))
      assert.equal(drills.some(p=>p.field===ore.field),ore.kind==='gold')
    }
    for(let tick=0;tick<240;tick++)step(fleet)
    const payouts=fleet.players.map(p=>p.stats.income)
    assert.ok(payouts[0]>0)
    assert.equal(new Set(payouts).size,1)
  })
}
