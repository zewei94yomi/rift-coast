import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createGame, canProduce, canSupport, command, step, queueFor, defFor,
  sightFor, visible, inSensorRange, productionRate, canPlace
} from '../public/sim.js'

const issue=(g,c)=>assert.equal(command(g,0,c),true,JSON.stringify(c))
const wait=(g,seconds)=>{for(let i=0;i<Math.round(seconds*20);i++)step(g)}
const own=(g,t,owner=0)=>g.entities.filter(e=>e.owner===owner && e.type===t)
const sell=(g,...buildings)=>issue(g,{kind:'sell',ids:buildings.map(b=>b.id)})
const train=(g,type)=>issue(g,{kind:'train',type})
const build=(g,type,x,y)=>{
  issue(g,{kind:'build',type})
  const d=defFor(g,0,type)
  wait(g,d.time)
  if(x==null){
    // Place extra production facilities in the first legal cells near HQ.
    const offset=(d.size%2)*.5
    outer: for(let a=10;a<=22;a++) for(let b=57;b<=66;b++) {
      if(!canPlace(g,0,type,a+offset,b+offset))continue
      x=a+offset;y=b+offset
      break outer
    }
  }
  issue(g,{kind:'place',x,y})
  return own(g,type).at(-1)
}
function industry(faction='allies'){
  const g=createGame({ai:false,factions:[faction,'soviet']})
  issue(g,{kind:'stop',ids:[own(g,'harvester')[0].id]})
  g.players[0].money=30000
  build(g,'barracks',20,59)
  build(g,'factory',16.5,62.5)
  return g
}

for(const faction of ['allies','soviet']){
  test(faction+' simultaneously builds a power station, trains infantry and manufactures a tank',()=>{
    const g=industry(faction), p=g.players[0], start=p.money
    const cost=id=>defFor(g,0,id).cost
    const duration=id=>defFor(g,0,id).time
    assert.equal(p.faction,faction)
    issue(g,{kind:'build',type:'power'})
    train(g,'tank')
    train(g,'rifle')
    train(g,'rocket')
    assert.equal(p.money,start-cost('power')-cost('tank')-cost('rifle')-cost('rocket'))
    wait(g,1)
    for(const id of ['power','rifle','tank']){
      const item=p[queueFor(id)+'Queue'][0]
      assert.equal(item.type,id)
      assert.ok(Math.abs(item.progress-1/duration(id))<1e-9)
    }
    assert.equal(p.unitQueue[1].progress,0)
    issue(g,{kind:'cancel',queue:'unit',index:1})
    assert.equal(p.money,start-cost('power')-cost('tank')-cost('rifle'))
    wait(g,Math.max(duration('power'),duration('tank'))-1)
    assert.equal(p.buildQueue[0].progress,1)
    assert.equal(p.vehicleQueue.length,0)
    assert.equal(p.unitQueue.length,0)
    assert.equal(p.stats.trained,2)
    assert.equal(own(g,'tank').at(-1).hp,defFor(g,0,'tank').hp)
    assert.equal(own(g,'rifle').at(-1).hp,defFor(g,0,'rifle').hp)
  })
}

test('additional factories and barracks accelerate only their own lines, with a cap',()=>{
  const g=industry(),p=g.players[0]
  build(g,'power',8,60)
  build(g,'power')
  const second=build(g,'factory')
  assert.equal(productionRate(g,0,'tank'),1.5)
  assert.equal(productionRate(g,0,'rifle'),1)
  for(const speed of [1.5,1.8,2,2]){
    build(g,'barracks')
    assert.equal(productionRate(g,0,'rifle'),speed)
  }
  train(g,'rifle');train(g,'tank')
  wait(g,1.25)
  assert.equal(p.unitQueue.length,0)
  assert.ok(Math.abs(p.vehicleQueue[0].progress-.25)<1e-9)
  sell(g,second)
  assert.equal(productionRate(g,0,'tank'),1)
  wait(g,1.5)
  assert.ok(Math.abs(p.vehicleQueue[0].progress-.45)<1e-9)
  const balance=p.money,first=own(g,'factory')[0]
  sell(g,first)
  assert.equal(p.vehicleQueue.length,0)
  assert.equal(p.money,balance+defFor(g,0,'tank').cost+defFor(g,0,'factory').cost/2)
})

test('vehicle queue includes aircraft and losing a factory only refunds its own jobs',()=>{
  const g=industry('soviet'),p=g.players[0]
  build(g,'power',8,60)
  build(g,'radar',21,55)
  build(g,'airfield',10.5,63.5)
  const start=p.money
  train(g,'tank');train(g,'heli');train(g,'scout')
  assert.deepEqual(p.vehicleQueue.map(i=>i.type),['tank','heli','scout'])
  issue(g,{kind:'cancel',queue:'vehicle',index:2})
  sell(g,...own(g,'factory'))
  assert.deepEqual(p.vehicleQueue.map(i=>i.type),['heli'])
  assert.equal(p.money,start-defFor(g,0,'heli').cost+defFor(g,0,'factory').cost/2)
  wait(g,defFor(g,0,'heli').time)
  assert.equal(own(g,'heli').length,1)
})

test('production queues have independent limits and reserve population together with pending drops',()=>{
  const g=industry(),p=g.players[0]
  for(let n=0;n<12;n++)train(g,'rifle')
  assert.match(canProduce(g,0,'rocket'),/队列/)
  assert.equal(canProduce(g,0,'tank'),true)
  train(g,'tank')
  const snapshot=structuredClone(g)
  // 7 starting units + 13 jobs + 67 extra riflemen + one pending drop = 90.
  for(let i=0;i<67;i++)snapshot.entities.push({...own(g,'rifle')[0],id:200+i})
  snapshot.players[0].charge=100
  assert.equal(canSupport(snapshot,0,'drop',20.5,57.5),true)
  snapshot.strikes.push({owner:0,kind:'drop'})
  assert.match(canProduce(snapshot,0,'tank'),/上限/)
  assert.match(canSupport(snapshot,0,'drop',20.5,57.5),/名额/)
  issue(g,{kind:'cancel',queue:'vehicle',index:0})
  assert.equal(p.unitQueue.length,12)
  assert.notEqual(command(g,0,{kind:'cancel',queue:'vehicle',index:0}),true)
})

test('overload shortens radar range, keeps explored ground visible and scales production except generators',()=>{
  const g=industry(),p=g.players[0]
  const radar=build(g,'radar',21,55)
  assert.equal(sightFor(g,radar),21)
  assert.ok(visible(g,0,39,55))
  const turret=build(g,'turret',21.5,51.5)
  const slowdown=productionRate(g,0,'tank')
  assert.equal(p.used,180)
  assert.equal(p.power,155)
  assert.ok(slowdown>.34 && slowdown<1)
  assert.equal(turret.offline,true)
  assert.equal(sightFor(g,radar),5)
  assert.equal(visible(g,0,39,55),true) // Already surveyed while the radar was powered.
  assert.equal(inSensorRange(g,0,39,55),false)
  sell(g,...own(g,'power'))
  assert.equal(productionRate(g,0,'tank'),.34)
  assert.equal(productionRate(g,0,'power'),1)
  build(g,'power',8,60)
  build(g,'power')
  assert.equal(productionRate(g,0,'tank'),1)
  assert.equal(turret.offline,false)
  assert.equal(visible(g,0,39,55),true)
})

test('different tank designs change range, durability and collateral damage in a real shot',()=>{
  const shoot=faction=>{
    const g=createGame({ai:false,factions:[faction,'allies']})
    const tank=own(g,'tank')[0], [target,near]=own(g,'rifle',1)
    Object.assign(tank,{x:30.5,y:45.5})
    Object.assign(target,{x:35.5,y:45.5})
    Object.assign(near,{x:36.5,y:45.5})
    issue(g,{kind:'attack',ids:[tank.id],target:target.id})
    const before=near.hp
    step(g)
    assert.ok(target.hp<before)
    return {splash:near.hp<before,def:defFor(g,0,'tank')}
  }
  const a=shoot('allies'),s=shoot('soviet')
  assert.ok(!a.splash && s.splash)
  assert.ok(a.def.range>s.def.range && a.def.speed>s.def.speed)
  assert.ok(s.def.hp>a.def.hp && s.def.cost>a.def.cost)
})

test('both AI factions train infantry and vehicles concurrently while developing their base',()=>{
  for(const faction of ['allies','soviet']){
    const g=createGame({ai:'normal',factions:['allies',faction]}),p=g.players[1]
    let concurrent=false
    for(let i=0;i<1200;i++){
      step(g)
      if(p.unitQueue.length && p.vehicleQueue.length && p.buildQueue.length)concurrent=true
      assert.ok(p.money>=0)
    }
    assert.ok(concurrent)
  }
})
