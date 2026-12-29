import test from 'node:test'
import assert from 'node:assert/strict'
import {
  BATTLEFIELDS, LAND_SIZE, armyCorners, blocksGround, cornerPoint, createMap,
  createOreFields, createOrePillars, facing, isLand, maxPlayers, sizeFor, supportsFleet
} from '../public/map.js'
import {slotName, teamColors, teamName} from '../public/livery.js'
import {Minimap} from '../public/minimap.js'
import {canProduce, createGame, DEFS, step} from '../public/sim.js'

const n=LAND_SIZE
const index=({x,y})=>Math.floor(x)+n*Math.floor(y)
const hq=corner=>cornerPoint(n,corner,14,n-16)

test('2v2, 3v3, 4v4 have opposite starts even if seats interleave',()=>{
  for(const players of [4,6,8]){
    const teams=Array.from({length:players},(_,i)=>i%2)
    const corners=armyCorners(teams)
    assert.equal(corners[0],0)
    for(let i=0;i<players;i+=2){
      const a=hq(corners[i]),b=hq(corners[i+1])
      assert.equal(a.x+b.x,n)
      assert.equal(a.y+b.y,n)
    }
  }
})

test('all nine commanders have distinct starts, map colours, team names and camera destinations',()=>{
  const seats=Array.from({length:9},(_,i)=>i)
  for(const teams of [seats,[0,1,1,1,1,1,1,1,1],[0,1,1,1],[0,1,2,0,1],[0,1,2,1,2,0,2]]){
    const corners=armyCorners(teams)
    assert.equal(new Set(corners.map(i=>index(hq(i)))).size,teams.length)
  }
  const palette=teamColors({mode:'custom',seats})
  assert.equal(new Set(palette).size,9)
  for(const seat of seats){
    assert.match(palette[seat],/^#[a-f0-9]{6}$/)
    assert.equal(teamName(seat),'ABCDEFGHI'[seat]+' 队')
    assert.equal(slotName({seats},seat),'P'+(seat+1))
    const {x,y}=hq(seat)
    assert.ok(facing(seat)>=0&&facing(seat)<=3)
    const rect={width:228,height:68,left:480,top:44}
    const map={size:n,canvas:{getBoundingClientRect:()=>rect}}
    const u=rect.left+rect.width/2+(x-y)*(rect.width/2-2)/n
    const v=rect.top+2+(x+y)*(rect.height/2-2)/n
    const point=Minimap.prototype.point.call(map,u,v)
    assert.ok(Math.hypot(point.x-x,point.y-y)<1e-9)
  }
})

for(const seed of [11,12,13]){
  test(BATTLEFIELDS[seed-1]+' leaves all spawns and deposits accessible with nine occupied bases',()=>{
    const map=createMap(seed)
    assert.equal(sizeFor(seed),160)
    assert.equal(maxPlayers(seed),9)
    assert.equal(isLand(seed),true)
    assert.equal(supportsFleet(seed),false)
    assert.equal(map.length,n*n)
    assert.deepEqual(map,map.slice().reverse())
    assert.deepEqual(map,createMap(seed))
    assert.ok(!map.includes('water')&&!map.includes('bridge'))
    const teams=[0,1,1,1,1,1,1,1,1]
    const g=createGame({seed,mode:'custom',teams,fleetStart:true})
    assert.equal(g.players.length,9)
    assert.ok(!g.fleetStart&&!g.entities.some(e=>DEFS[e.type].naval))
    for(const [owner,corner] of g.corners.entries()){
      const home=g.entities.find(e=>e.type==='hq'&&e.owner===owner)
      assert.deepEqual({x:home.x,y:home.y},hq(corner))
      assert.notEqual(canProduce(g,owner,'shipyard'),true)
    }
    for(const e of g.entities){
      assert.ok(Number.isFinite(e.angle))
      const d=DEFS[e.type]
      if(d.kind!=='building')continue
      const r=d.size/2
      for(let j=e.y-r;j<e.y+r;j++)for(let i=e.x-r;i<e.x+r;i++){
        assert.ok(!blocksGround(map[i+j*n]))
        map[i+j*n]='rock'
      }
    }
    const reachable=new Set([index(g.beacon)])
    for(const i of reachable)for(const j of [i-1,i+1,i-n,i+n]){
      if(j>=0&&j<map.length&&Math.abs(i%n-j%n)<=1&&!blocksGround(map[j]))reachable.add(j)
    }
    assert.equal(reachable.size,map.filter(t=>!blocksGround(t)).length)
    for(const e of g.entities)if(DEFS[e.type].kind==='unit')assert.ok(reachable.has(index(e)))
    const drills=createOrePillars(seed)
    assert.deepEqual(g.ores,createOreFields(seed))
    assert.equal(new Set(g.ores.map(index)).size,g.ores.length)
    for(const p of drills)assert.equal(map[index(p)],'pillar')
    for(const ore of g.ores){
      assert.ok(reachable.has(index(ore)))
      assert.equal(drills.some(p=>p.field===ore.field),ore.kind==='gold')
    }
    for(let i=0;i<240;i++)step(g)
    const returns=g.players.map(p=>p.stats.income)
    assert.ok(returns[0]>0)
    assert.equal(new Set(returns).size,1)
  })
}
