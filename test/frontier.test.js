import test from 'node:test'
import assert from 'node:assert/strict'
import {
  SIZE, DEFS, defFor, createMap, createGame, command, canPlace, canProduce,
  canSupport, step, expansionSite, queueFor, superFor
} from '../public/sim.js'

const waiting=(g,t)=>{for(let i=0;i<Math.round(20*t);i++) step(g)}
const get=(g,type,owner=0)=>g.entities.find(e=>e.type===type && e.owner===owner)
const all=(g,type,owner=0)=>g.entities.filter(e=>e.type===type && e.owner===owner)
const issue=(g,c,owner=0)=>assert.equal(command(g,owner,c),true,JSON.stringify(c))
const set=(e,x,y)=>Object.assign(e,{x,y})
const train=(g,type)=>issue(g,{kind:'train',type})
const pos=(map,e)=>map[Math.floor(e.x)+SIZE*Math.floor(e.y)]
const stop=(g,e)=>issue(g,{kind:'stop',ids:[e.id]},e.owner)
const fresh=(seed=1,faction='allies')=>{
  const g=createGame({seed,ai:false,factions:[faction,'allies']})
  g.players[0].money=100000
  stop(g,get(g,'harvester'))
  stop(g,get(g,'harvester',1))
  return g
}

function firstSite(g,type) {
  const off=(DEFS[type].size%2)/2
  for(let y=56+off;y<69;y++) for(let x=5+off;x<27;x++)
    if(canPlace(g,0,type,x,y))return {x,y}
  throw Error('missing '+type+' site')
}

function build(g,type,x,y) {
  issue(g,{kind:'build',type})
  for(let n=0;n<1600 && g.players[0][queueFor(type)+'Queue'][0].progress<1;n++)step(g)
  const site=x==null ? firstSite(g,type) : {x,y}
  issue(g,{kind:'place',...site})
  return all(g,type).at(-1)
}

function industry(g){
  build(g,'barracks',20,59)
  build(g,'factory',16.5,62.5)
  build(g,'power',8,60)
}
function research(g) {
  industry(g)
  build(g,'radar',21,55)
  build(g,'power')
  build(g,'lab')
}

for(const seed of [1,2,4]) {
  test('fleet crosses water and bridge spans with four concurrent lines on map '+seed,()=>{
    const g=fresh(seed), p=g.players[0], map=createMap(seed)
    const x=seed===1?19.5:16.5, y=seed===1?43.5:46.5
    assert.equal(canPlace(structuredClone(g),0,'shipyard',x,y),true)
    assert.equal(canPlace(g,0,'shipyard',16.5,62.5),false)
    const yard=build(g,'shipyard',x,y)
    industry(g)
    issue(g,{kind:'build',type:'power'})
    for(const type of ['rifle','tank','destroyer','cutter'])train(g,type)
    waiting(g,.5)
    for(const queue of ['build','unit','vehicle','navy'])assert.ok(p[queue+'Queue'][0].progress>0)
    assert.equal(queueFor('destroyer'),'navy')
    const before=p.money
    issue(g,{kind:'cancel',queue:'navy',index:1})
    assert.equal(p.money,before+DEFS.cutter.cost)
    waiting(g,10)
    const ship=get(g,'destroyer')
    assert.equal(pos(map,ship),'water')
    issue(g,{kind:'move',ids:[ship.id],x:SIZE-x,y:SIZE-y})
    const tiles=new Set()
    for(let i=0;i<900&&ship.order==='move';i++){
      step(g)
      tiles.add(pos(map,ship))
    }
    assert.deepEqual(tiles,new Set(['water','bridge']))
    assert.equal(ship.x,SIZE-x)
    assert.equal(ship.y,SIZE-y)
    train(g,'cutter')
    issue(g,{kind:'sell',ids:[yard.id]})
    assert.equal(p.navyQueue.length,0)
    assert.equal(canProduce(g,0,'cutter')===true,false)
  })

  test('mobile HQ opens a new building area after crossing the river on map '+seed,()=>{
    const g=fresh(seed),map=createMap(seed)
    industry(g)
    train(g,'mcv')
    waiting(g,15)
    const m=get(g,'mcv'), expand={kind:'expand',ids:[m.id]}
    assert.notEqual(command(g,1,expand),true)
    issue(g,{kind:'move',ids:[m.id],x:34.5,y:31.5})
    let crossed=false
    for(let i=0;i<660&&m.order==='move';i++){
      step(g)
      const kind=pos(map,m)
      assert.ok(!['forest','rock','pillar'].includes(kind))
      if(kind==='water'){
        crossed=true
        assert.equal(expansionSite(g,m),null)
        assert.notEqual(command(g,0,expand),true)
      }
    }
    assert.ok(crossed)
    const snapshot=structuredClone(g)
    const site=expansionSite(g,m)
    assert.ok(site)
    assert.deepEqual(expansionSite(snapshot,get(snapshot,'mcv')),site)
    assert.equal(canPlace(g,0,'hq',site.x,site.y),false)
    issue(g,expand)
    assert.equal(all(g,'hq').length,2)
    assert.equal(all(g,'mcv').length,0)
    assert.notEqual(command(g,0,expand),true)
    let allowed=false
    for(let x=26;x<=42;x++) for(let y=22;y<=37;y++)
      if(canPlace(g,0,'power',x,y)&&!canPlace(snapshot,0,'power',x,y))allowed=true
    assert.ok(allowed)
  })
}

test('landlocked maps reject shipyards and consecutive tank orders reserve exact money',()=>{
  const g=fresh(3),p=g.players[0]
  assert.match(canProduce(g,0,'shipyard'),/水域/)
  industry(g)
  const initial=p.money
  for(let i=0;i<32;i++)train(g,'tank')
  assert.equal(p.vehicleQueue.length,32)
  assert.equal(p.money,initial-DEFS.tank.cost*32)
  assert.match(command(g,0,{kind:'train',type:'tank'}),/队列/)
  for(let i=31;i>=0;i--)issue(g,{kind:'cancel',queue:'vehicle',index:i})
  assert.equal(p.money,initial)
})

for(const faction of ['allies','soviet']){
  test(faction+' superweapon independently charges, pauses on low power, warns and strikes through fog',()=>{
    const g=fresh(1,faction),p=g.players[0]
    const target=get(g,'hq',1)
    const strike={kind:'super',x:target.x,y:target.y}
    assert.notEqual(command(g,0,strike),true)
    research(g)
    const battery=build(g,'superweapon')
    assert.match(canProduce(g,0,'superweapon'),/限建/)
    assert.equal(superFor(g,0).name,faction==='allies'?'闪电风暴':'核弹')
    assert.ok(p.power>=p.used)
    waiting(g,45)
    assert.ok(Math.abs(p.superCharge-50)<.01)
    while (p.used<=p.power) issue(g,{kind:'sell',ids:[all(g,'power').at(-1).id]})
    assert.ok(p.used>p.power)
    const before=p.superCharge
    waiting(g,10)
    assert.equal(p.superCharge,before)
    assert.notEqual(command(g,0,strike),true)
    build(g,'power')
    waiting(g,45)
    assert.equal(p.superCharge,100)
    assert.equal(canSupport(structuredClone(g),0,'super',strike.x,strike.y),true)
    const initial=target.hp, support=p.charge
    issue(g,strike)
    assert.equal(p.superCharge,0)
    assert.equal(p.charge,support)
    assert.notEqual(command(g,0,strike),true)
    assert.equal(g.strikes[0].kind,'super')
    waiting(g,4.95)
    assert.equal(target.hp,initial)
    step(g)
    assert.ok(g.events.some(e=>e.kind==='super'&&e.owner===0))
    assert.equal(initial-target.hp,faction==='allies'?800:1620)
    assert.equal(target.disabledUntil>g.time,faction==='allies')
    issue(g,{kind:'sell',ids:[battery.id]})
    assert.equal(p.superCharge,0)
  })
}

test('all armed infantry, armour, aircraft, ships and utility vehicles autonomously fire on stop',()=>{
  for(const faction of ['allies','soviet'])for(const type of Object.keys(DEFS).filter(k=>DEFS[k].kind==='unit' && DEFS[k].range && !DEFS[k].suicide && (!DEFS[k].faction||DEFS[k].faction===faction))){
    const g=fresh(1,faction), actor=get(g,'scout'), foe=get(g,'harvester',1)
    Object.assign(actor,{type,x:35.5,y:44.5})
    set(foe,38.5,44.5)
    if(type==='submarine'){
      set(actor,19.5,39.5)
      Object.assign(foe,{type:'destroyer',x:19.5,y:41.5})
    }
    stop(g,actor)
    step(g)
    if(type==='carrier')assert.ok(g.flights.some(a=>a.carrier===actor.id))
    else assert.ok(g.events.some(e=>e.kind==='shot' && e.source===actor.id),faction+' '+type)
    assert.equal(actor.x,type==='submarine'?19.5:35.5)
    assert.equal(actor.y,type==='submarine'?39.5:44.5)
  }
})

test('return fire does not cancel a march or an active mining order',()=>{
  const g=fresh(),rifle=get(g,'rifle'), enemy=get(g,'rifle',1)
  set(rifle,22.5,52.5)
  set(enemy,22.5,49.5)
  stop(g,enemy)
  issue(g,{kind:'move',ids:[rifle.id],x:26.5,y:52.5})
  step(g)
  const before=enemy.hp
  step(g)
  assert.ok(enemy.hp<before)
  assert.equal(rifle.order,'move')
  const driver=get(g,'harvester'), invader=get(g,'harvester',1)
  set(driver,6.5,48.5)
  set(invader,6.5,46.5)
  issue(g,{kind:'harvest',ids:[driver.id],x:6.5,y:48.5})
  waiting(g,.25)
  assert.ok(driver.cargo>0 && invader.hp<DEFS.harvester.hp)
  assert.equal(driver.order,'harvest')
})

test('piercing beams, Soviet flame cones and chain lightning hit additional enemies only',()=>{
  for(const [faction,type] of [['allies','assault'],['soviet','heavy'],['soviet','commando']]){
    const g=fresh(1,faction), actor=get(g,'tank')
    Object.assign(actor,{type,x:33.5,y:44.5})
    stop(g,actor)
    const [near,far]=all(g,'rifle',1), friend=get(g,'rifle')
    set(near,35.5,44.5);set(far,37.5,44.5);set(friend,36.5,44.5)
    for(const a of [near,far,friend]){a.disabledUntil=5;stop(g,a)}
    issue(g,{kind:'attack',target:near.id,ids:[actor.id]})
    step(g)
    assert.ok(near.hp<105&&far.hp<105,type)
    assert.equal(friend.hp,defFor(g,0,'rifle').hp)
  }
})

test('powered workshop heals armour but not infantry and AA turret shoots only aircraft',()=>{
  const g=fresh(), tank=get(g,'tank'), soldier=get(g,'rifle')
  industry(g)
  const depot=build(g,'depot')
  set(tank,depot.x+2,depot.y);stop(g,tank)
  set(soldier,depot.x+3,depot.y);stop(g,soldier)
  tank.hp=soldier.hp=50
  waiting(g,2)
  assert.ok(tank.hp>50)
  assert.equal(soldier.hp,50)
  const flak=build(g,'flak')
  const foe=get(g,'scout',1)
  set(foe,flak.x+4,flak.y)
  stop(g,foe)
  waiting(g,.35)
  assert.ok(!g.events.some(e=>e.kind==='shot'&&e.source===flak.id))
  foe.type='fighter'
  waiting(g,.35)
  assert.ok(g.events.some(e=>e.kind==='shot'&&e.source===flak.id))
})

test('AI uses a navy, forward base and a charged superweapon if a fortified opponent holds out',()=>{
  const g=createGame({seed:4,ai:'normal'})
  get(g,'hq').hp=1e8
  const uses=new Set()
  for(let i=0;i<20*600&&uses.size<3;i++) {
    step(g)
    if(i%10) continue
    if(get(g,'destroyer',1))uses.add('navy')
    if(all(g,'hq',1).length>=2)uses.add('expand')
    if(g.strikes.some(s=>s.kind==='super'&&s.owner===1))uses.add('super')
  }
  assert.deepEqual(uses,new Set(['navy','expand','super']))
})

test('fleet opening is symmetrical on large maps and preserves regular openings',()=>{
  for(let seed=1;seed<=7;seed++){
    const standard=createGame({seed,ai:false}),g=createGame({seed,ai:false,fleetStart:true})
    assert.equal(g.entities.length-standard.entities.length,seed>4?10:0)
    if(seed<5)continue
    const map=createMap(seed)
    for(const type of ['shipyard','transport','carrier','destroyer','submarine']){
      const a=get(g,type),b=get(g,type,1)
      assert.equal(a.x+b.x,96)
      assert.equal(a.y+b.y,96)
      if(type!=='shipyard')assert.equal(map[Math.floor(a.x)+Math.floor(a.y)*96],'water')
    }
    assert.notEqual(canProduce(g,0,'carrier'),true)
    assert.equal(canProduce(g,0,'transport'),true)
    waiting(g,3)
    assert.equal(g.winner,null)
  }
})
