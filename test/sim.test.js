import test from 'node:test'
import assert from 'node:assert/strict'
import { SIZE, DEFS, defFor, queueFor, createMap, createGame, visible, canPlace, canProduce, command, step } from '../public/sim.js'
import { BATTLEFIELDS, roadsFor } from '../public/map.js'

const fresh=(seed=1)=>createGame({seed,ai:false})
const mine=(g,type,owner=0)=>g.entities.find(e=>e.type===type && e.owner===owner)
const position=(m,e)=>m[Math.floor(e.x)+Math.floor(e.y)*SIZE]
const wait=(g,seconds)=>{
  for (let i=0;i<Math.round(seconds*20) && g.winner===null;i++) step(g,.05)
}
const issue=(g,c,owner=0)=>assert.equal(command(g,owner,c),true)
const build=(g,type,x,y)=>{
  issue(g,{kind:'build',type})
  wait(g,DEFS[type].time)
  assert.equal(g.players[0][queueFor(type)+'Queue'][0].progress,1)
  issue(g,{kind:'place',x,y})
}

test('the original valley retains its three crossings for all procedural variants',()=>{
  for (const seed of [-1,1,21,301,32000]) {
    const g=fresh(seed), map=createMap(seed)
    assert.equal(map.length,SIZE*SIZE)
    assert.deepEqual(map,map.slice().reverse())
    assert.deepEqual(map,createMap(seed))
    for (const x of [13,14,35,36,57,58]) {
      assert.ok(map.some((t,i)=>i%SIZE===x && t==='bridge'))
    }
    assert.ok(g.ores.every(o=>position(map,o)==='sand'))
    assert.ok(g.entities.every(e=>!['rock','water'].includes(position(map,e))))
    assert.equal(visible(g,0,14,56),true)
    assert.equal(visible(g,1,14,56),false)
  }
})

function components(map,withoutBridges=false) {
  const group=new Int16Array(map.length)
  let total=0
  const walkable=i=>i>=0 && i<map.length && !group[i] && map[i]!=='water' && map[i]!=='rock'
    && !(withoutBridges && map[i]==='bridge')
  for (let start=0;start<map.length;start++) {
    if (!walkable(start)) continue
    const work=[start]
    group[start]=++total
    for (let j=0;j<work.length;j++) {
      const i=work[j]
      for (const n of [i-1,i+1,i-SIZE,i+SIZE]) {
        if (walkable(n) && Math.abs(n%SIZE-i%SIZE)<=1) {
          group[n]=total
          work.push(n)
        }
      }
    }
  }
  return {group,total}
}

for (const seed of [1,2,3]) {
  const name=BATTLEFIELDS[seed-1]
  test(name+' connects both bases to all minerals, including past the starting buildings',()=>{
    const g=fresh(seed),map=createMap(seed)
    assert.deepEqual(map,map.slice().reverse())
    assert.equal(components(map).total,1)
    assert.equal(components(map,true).total,[2,5,1][seed-1])
    const spans=roadsFor(seed).filter(r=>r[4]===2)
    assert.equal(spans.length,[2,4,0][seed-1])
    if (seed===3) assert.ok(!map.includes('water') && !map.includes('bridge'))
    for (const e of g.entities) {
      const d=DEFS[e.type]
      if (d.kind!=='building') continue
      for (let y=e.y-d.size/2;y<e.y+d.size/2;y++) for (let x=e.x-d.size/2;x<e.x+d.size/2;x++) {
        assert.ok(!['water','rock','bridge'].includes(map[y*SIZE+x]))
        map[y*SIZE+x]='rock'
      }
    }
    const {group}=components(map)
    const start=position(group,mine(g,'harvester'))
    assert.ok(start>0)
    assert.equal(position(group,mine(g,'harvester',1)),start)
    assert.equal(g.ores.length,72)
    assert.ok(g.ores.every(o=>position(map,o)==='sand' && position(group,o)===start))
  })
  test(name+' allows a full trip to a contested deposit and back on both sides',()=>{
    const g=fresh(seed), map=createMap(seed)
    const targets=[g.ores.find(o=>o.x===25.5 && o.y===42.5),g.ores.find(o=>o.x===46.5 && o.y===29.5)]
    const trucks=targets.map((o,owner)=>mine(g,'harvester',owner))
    for (const [owner,{x,y}] of targets.entries()) issue(g,{kind:'harvest',ids:[trucks[owner].id],x,y},owner)
    for (let i=0;i<1200 && g.players.some(p=>p.money===6000);i++) {
      step(g)
      for (const truck of trucks) assert.ok(!['rock','water'].includes(position(map,truck)))
    }
    assert.ok(g.players.every(p=>p.money>=6300))
    assert.ok(targets.every(o=>o.amount<=1500))
  })
}

test('harvesting conserves ore, credits return only on delivery, orders can redirect trucks',()=>{
  const g=fresh(), p=g.players[0], truck=mine(g,'harvester')
  issue(g,{kind:'stop',ids:[mine(g,'harvester',1).id]},1)
  const oreLeft=()=>g.ores.reduce((sum,o)=>sum+o.amount,0)
  const total=oreLeft(), initial=p.money
  wait(g,2)
  assert.ok(truck.cargo>0 && truck.cargo<300)
  assert.equal(p.money,initial)
  const partial=truck.cargo
  issue(g,{kind:'harvest',ids:[truck.id],x:8.5,y:53.5})
  wait(g,1)
  assert.equal(p.money,initial+partial)
  const far=g.ores.find(o=>o.x>22 && o.x<26 && o.y>60)
  issue(g,{kind:'harvest',ids:[truck.id],x:far.x,y:far.y})
  wait(g,33)
  assert.ok(far.amount<1800)
  assert.equal(oreLeft()+truck.cargo+p.money,total+initial)
  issue(g,{kind:'stop',ids:[truck.id]})
  const balance=p.money
  wait(g,10)
  assert.equal(p.money,balance)
})

test('orders reject hidden targets, foreign units, invalid data and duplicate refunds',()=>{
  const g=fresh(), me=mine(g,'tank'), enemy=mine(g,'tank',1)
  const before=structuredClone(g)
  for (const c of [
    null, {}, {kind:'build',type:'constructor'}, {kind:'build',type:'hq'},
    {kind:'build',type:'tank'}, {kind:'train',type:'barracks'}, {kind:'train',type:'rifle'},
    {kind:'attack',ids:[me.id],target:enemy.id}, {kind:'sell',ids:[mine(g,'hq').id]},
    {kind:'move',ids:[enemy.id],x:20,y:20}, {kind:'move',ids:[me.id],x:NaN,y:2},
    {kind:'cancel',queue:'build',index:-1}, {kind:'place',x:2,y:1}
  ]) assert.equal(typeof command(g,0,c),'string')
  assert.deepEqual(g,before)
  issue(g,{kind:'build',type:'power'})
  const cancel={kind:'cancel',queue:'build',index:0}
  issue(g,cancel)
  assert.equal(typeof command(g,0,cancel),'string')
  assert.equal(g.players[0].money,before.players[0].money)
})

test('placement requires a valid footprint, a nearby structure and completed work',()=>{
  const g=fresh(), snapshot=JSON.parse(JSON.stringify(g))
  assert.equal(canPlace(snapshot,0,'barracks',20,59),true)
  for (const [x,y] of [[14,56],[8,49],[14.5,58],[-1,10],[44,10],[18,53]]) {
    assert.equal(canPlace(g,0,'barracks',x,y),false)
  }
  assert.equal(typeof canProduce(g,0,'tank'),'string')
  issue(g,{kind:'build',type:'barracks'})
  issue(g,{kind:'build',type:'power'})
  assert.notEqual(command(g,0,{kind:'place',x:20,y:59}),true)
  wait(g,10)
  assert.deepEqual(g.players[0].buildQueue.map(e=>e.progress),[1,0])
  assert.notEqual(command(g,0,{kind:'place',x:14,y:56}),true)
  issue(g,{kind:'place',x:20,y:59})
  assert.equal(canProduce(g,0,'rifle'),true)
  assert.equal(canPlace(g,0,'barracks',20,59),false)
  assert.equal(g.players[0].used,55)
  const barracks=mine(g,'barracks')
  issue(g,{kind:'rally',ids:[barracks.id],x:25,y:58})
  issue(g,{kind:'train',type:'rifle'})
  wait(g,2.5)
  assert.equal(g.entities.at(-1).order,'move')
  assert.ok(g.players[0].buildQueue[0].progress>0)
})

test('repairs, sale, brownouts and refunds for lost production facilities',()=>{
  const g=fresh(),p=g.players[0], hq=mine(g,'hq')
  build(g,'barracks',20,59)
  hq.hp-=80
  const money=p.money
  issue(g,{kind:'repair',ids:[hq.id]})
  wait(g,.1)
  assert.ok(hq.hp>DEFS.hq.hp-80)
  assert.ok(p.money<money)
  wait(g,2)
  assert.equal(hq.hp,DEFS.hq.hp)
  assert.equal(hq.repairing,false)
  issue(g,{kind:'sell',ids:[mine(g,'power').id]})
  assert.ok(p.power<p.used)
  issue(g,{kind:'train',type:'rifle'})
  wait(g,2.5)
  assert.ok(Math.abs(p.unitQueue[0].progress-.34)<.001)
  const b=mine(g,'barracks'), balance=p.money
  issue(g,{kind:'sell',ids:[b.id,b.id]})
  assert.equal(p.money,balance+DEFS.rifle.cost+DEFS.barracks.cost/2)
  assert.equal(p.unitQueue.length,0)
  assert.equal(p.power,p.used)
})

test('formation crosses the river without walking through rocks, water or buildings',()=>{
  const g=fresh(20), map=createMap(g.seed)
  const troops=g.entities.filter(e=>e.owner===0 && DEFS[e.type].kind==='unit' && e.type!=='harvester')
  issue(g,{kind:'move',ids:troops.map(e=>e.id),x:29,y:21})
  assert.equal(new Set(troops.map(e=>JSON.stringify(e.goal))).size,troops.length)
  const crossed=new Set()
  for (let i=0;i<620;i++) {
    step(g,.05)
    for (const e of troops) {
      const t=position(map,e)
      if (t==='bridge') crossed.add(e.id)
      assert.ok(t!=='water' && t!=='rock')
      assert.ok(!g.entities.some(b=>DEFS[b.type].kind==='building' &&
        Math.max(Math.abs(b.x-e.x),Math.abs(b.y-e.y)) < DEFS[b.type].size/2))
    }
  }
  assert.equal(crossed.size,troops.length)
  assert.ok(troops.every(e=>Math.hypot(e.x-29,e.y-21)<3))
})

test('patrol turns around, guard and stop cancel it',()=>{
  const g=fresh(), scout=mine(g,'scout'), ids=[scout.id]
  const x=scout.x
  issue(g,{kind:'patrol',ids,x:23,y:49})
  wait(g,3)
  assert.equal(scout.goal.x,x)
  issue(g,{kind:'guard',ids})
  assert.equal(scout.order,'guard')
  issue(g,{kind:'stop',ids})
  const before=scout.x
  wait(g,5)
  assert.equal(scout.x,before)
})

test('advanced tech unlocks artillery and air units, helicopters can cross water',()=>{
  const g=fresh(),map=createMap(g.seed)
  build(g,'barracks',20,59)
  build(g,'factory',16.5,62.5)
  assert.equal(canProduce(g,0,'tank'),true)
  assert.notEqual(canProduce(g,0,'arty'),true)
  build(g,'power',8,60)
  build(g,'radar',21,55)
  assert.equal(canProduce(g,0,'arty'),true)
  build(g,'airfield',10.5,63.5)
  issue(g,{kind:'train',type:'heli'})
  wait(g,11)
  const heli=mine(g,'heli')
  issue(g,{kind:'move',ids:[heli.id],x:4,y:20})
  let flew=false
  for(let i=0;i<200;i++) {
    step(g,.05)
    if (position(map,heli)==='water') flew=true
  }
  assert.equal(flew,true)
  assert.ok(heli.y<22)
})

test('combat visibility and weapon targeting, power-dependent turrets, unique events',()=>{
  const g=fresh()
  build(g,'barracks',20,59)
  build(g,'turret',21.5,51.5)
  const tank=mine(g,'tank',1), turret=mine(g,'turret')
  tank.x=28.5
  tank.y=51.5
  issue(g,{kind:'stop',ids:[tank.id]},1)
  issue(g,{kind:'attack',ids:[turret.id],target:tank.id})
  step(g)
  assert.ok(tank.hp<defFor(g,tank.owner,tank.type).hp)
  assert.ok(g.events.some(e=>e.kind==='shot' && e.type==='turret' && e.tx===tank.x))
  assert.ok(g.events.some(e=>e.kind==='hit'))
  assert.equal(g.events.length,new Set(g.events.map(e=>e.id)).size)
  issue(g,{kind:'sell',ids:[mine(g,'power').id]})
  const hp=tank.hp
  wait(g,2)
  assert.equal(tank.hp,hp)
  assert.ok(g.events.every(e=>g.time-e.time<=.61))
})

test('surrender freezes the simulation',()=>{
  const g=fresh()
  issue(g,{kind:'surrender'})
  assert.equal(g.winner,1)
  const snapshot=structuredClone(g)
  wait(g,1)
  step(g)
  assert.equal(typeof command(g,1,{kind:'surrender'}),'string')
  assert.deepEqual(g,snapshot)
})

for (const seed of [1,2,3,21]) for (const [ai,first] of [['easy',255],['normal',155],['hard',54]]) {
  test((BATTLEFIELDS[seed-1]||'procedural valley')+' AI develops its economy and completes a match on '+ai,()=>{
    const g=createGame({ai,seed})
    wait(g,first-2)
    assert.ok(mine(g,'barracks',1) && mine(g,'factory',1))
    assert.ok(g.entities.filter(e=>e.owner===1).length>12)
    assert.ok(!g.entities.some(e=>e.owner===1 && e.order==='attackMove'))
    assert.equal(g.winner,null)
    wait(g,120)
    assert.equal(g.winner,1)
  })
}

test('both seats can fire a lethal shot in the same simulation tick',()=>{
  const g=fresh()
  const tanks=[mine(g,'tank'),mine(g,'tank',1)]
  tanks[0].x=12.5
  tanks[0].y=41.5
  tanks[1].x=15.5
  tanks[1].y=41.5
  for (const tank of tanks) {
    tank.hp=20
    issue(g,{kind:'attack',ids:[tank.id],target:tanks[1-tank.owner].id},tank.owner)
  }
  step(g)
  assert.ok(!g.entities.some(e=>e.type==='tank'))
  assert.equal(g.events.filter(e=>e.kind==='explosion').length,2)
})

test('AI can replace a lost truck without a free cash injection',()=>{
  const g=createGame({ai:'normal'})
  const p=g.players[1]
  wait(g,48)
  assert.ok(mine(g,'factory',1))
  while (p.unitQueue.length) issue(g,{kind:'cancel',queue:'unit',index:0},1)
  while (p.vehicleQueue.length) issue(g,{kind:'cancel',queue:'vehicle',index:0},1)
  while (p.buildQueue.length) issue(g,{kind:'cancel',queue:'build',index:0},1)
  for(const truck of g.entities.filter(e=>e.owner===1 && e.type==='harvester'))truck.hp=0
  issue(g,{kind:'sell',ids:[mine(g,'turret',1).id]},1)
  assert.ok(!mine(g,'harvester',1))
  p.money=500
  wait(g,3)
  assert.equal(g.entities.filter(e=>e.owner===1 && e.type==='power').length,1)
  assert.equal(p.vehicleQueue[0].type,'harvester')
  // With a parallel defence line the second refinery is already deployed.
  assert.equal(g.entities.filter(e=>e.owner===1&&e.type==='refinery').length,1)
  assert.equal(p.money,500+defFor(g,1,'refinery').cost/2-defFor(g,1,'harvester').cost)
  wait(g,10)
  assert.ok(mine(g,'harvester',1))
})
