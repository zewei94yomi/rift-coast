import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,DEFS,defFor,step,command,canPlace,canProduce,canSupport,queueFor} from '../public/sim.js'
import {COUNTRIES} from '../public/countries.js'
import {terrainTarget} from '../public/demolition.js'

const fresh=()=>createGame({ai:false,seed:11})
const first=(g,owner,type)=>g.entities.find(e=>e.owner===owner&&e.type===type)
const run=(g,count)=>{for(let i=0;i<count;i++)step(g)}
const issue=(g,owner,c)=>assert.equal(command(g,owner,c),true,JSON.stringify(c))
// Keep each actor's order and world index intact when staging range tests.
function stage(g,owner,type,x,y,source='rifle'){
  const e=first(g,owner,source)
  Object.assign(e,{type,x,y,hp:defFor(g,owner,type).hp})
  if(defFor(g,owner,type).kind==='unit')issue(g,owner,{kind:'stop',ids:[e.id]})
  return e
}
for(const [id,{faction,special,troop=special}] of Object.entries(COUNTRIES))test(id+' unlocks only its own national equipment, common troops stay available',()=>{
  const g=createGame({ai:false,seed:11,countries:[id],factions:[faction]})
  const p=g.players[0]
  const own=new Set([special,troop])
  for(const type of [...own,'engineer'])assert.match(canProduce(g,0,type),/需要/)
  const buildings=['airfield','radar','lab','factory','barracks']
  for(const [i,type] of buildings.entries())stage(g,0,type,28+i*5,25,['rifle','rifle','rifle','tank','scout'][i])
  for(const type of ['engineer','tank','rifle','sniper','fighter','bunker'])assert.equal(canProduce(g,0,type),true,type)
  assert.equal(canProduce(g,0,'beamTower')===true,faction==='allies')
  assert.equal(canPlace(g,0,'siegeGun',18,148),id==='france')
  for(const [type,{faction:army,country}] of Object.entries(DEFS)){
    if(!country||own.has(type))continue
    const funds=p.money
    const msg=army===faction?/专属装备/:/其他阵营/
    assert.match(canProduce(structuredClone(g),0,type),msg)
    assert.match(command(g,0,{kind:type==='siegeGun'?'build':'train',type}),msg)
    assert.equal(p.money,funds)
    assert.equal(p[queueFor(type)+'Queue'].length,0)
  }
  p.charge=100
  assert.equal(canSupport(g,0,'paradrop',19.5,146.5)===true,id==='usa')
  for(const type of own){
    issue(g,0,{kind:DEFS[type].kind==='building'?'build':'train',type})
    assert.equal(p[queueFor(type)+'Queue'][0].type,type)
  }
})

test('German tank hunters seek armour in transit without switching off their route',()=>{
  const g=createGame({seed:11,ai:false,countries:['germany','ussr']})
  const hunter=stage(g,0,'tankHunter',72.5,80.5,'tank')
  const tank=stage(g,1,'tank',81.5,80.5,'tank')
  const rifle=stage(g,1,'rifle',75.5,80.5)
  const air=stage(g,1,'heli',72.5,79.5,'scout')
  rifle.disabledUntil=tank.disabledUntil=air.disabledUntil=10
  const order={kind:'attack',ids:[hunter.id]}
  assert.notEqual(command(g,0,{...order,target:air.id}),true)
  issue(g,0,{kind:'move',ids:[hunter.id],x:78.5,y:80.5})
  step(g)
  assert.equal(tank.hp,defFor(g,1,'tank').hp-173)
  assert.equal(rifle.hp,defFor(g,1,'rifle').hp)
  assert.ok(hunter.moving)
  assert.equal(hunter.order,'move')
  issue(g,0,{...order,target:rifle.id})
  run(g,47)
  assert.equal(rifle.hp,defFor(g,1,'rifle').hp-18)
})

test('Cuban saboteurs are infantry, injure nearby troops on both sides and leave distant troops unharmed',()=>{
  const g=createGame({seed:11,ai:false,countries:['germany','cuba']})
  assert.equal(queueFor('saboteur'),'unit')
  const bomb=stage(g,1,'saboteur',80.5,80.5)
  const ally=stage(g,1,'engineer',80.5,82.5)
  const safe=stage(g,0,'engineer',80.5,77.5)
  const target=stage(g,0,'tank',79.5,80.5,'tank')
  target.disabledUntil=10
  issue(g,1,{kind:'attack',ids:[bomb.id],target:target.id})
  step(g)
  assert.equal(bomb.hp,0)
  assert.equal(ally.hp,0)
  assert.ok(target.hp>0&&target.hp<DEFS.tank.hp/2)
  assert.equal(safe.hp,DEFS.engineer.hp)
  assert.equal(g.events.filter(e=>e.kind==='detonation').length,1)
})

test('intercepting a Cuban saboteur at range prevents its blast',()=>{
  const g=createGame({seed:11,ai:false,countries:['uk','cuba']})
  stage(g,0,'sharpshooter',72.5,80.5)
  const bomb=stage(g,1,'saboteur',80.5,80.5)
  const ally=stage(g,1,'engineer',80.5,82.5)
  step(g)
  assert.equal(bomb.hp,0)
  assert.equal(ally.hp,DEFS.engineer.hp)
  assert.equal(g.events.filter(e=>e.kind==='detonation').length,0)
})

test('French grenadiers train with a radar, splash nearby enemies and spare aircraft and friendly troops',()=>{
  const g=createGame({seed:11,ai:false,countries:['france','ussr']})
  stage(g,0,'barracks',12,150)
  assert.match(canProduce(g,0,'grenadier'),/雷达/)
  stage(g,0,'radar',16,150)
  issue(g,0,{kind:'train',type:'grenadier'})
  run(g,111)
  const gunner=first(g,0,'grenadier')
  assert.ok(gunner)
  Object.assign(gunner,{x:72.5,y:80.5})
  const main=stage(g,1,'engineer',80.5,80.5)
  const nearby=stage(g,1,'engineer',81.5,80.5)
  const distant=stage(g,1,'engineer',82.5,80.5)
  const aircraft=stage(g,1,'heli',80.5,81.5,'scout')
  aircraft.disabledUntil=10
  const ally=stage(g,0,'engineer',80.5,79.5)
  const order={kind:'attack',ids:[gunner.id]}
  assert.notEqual(command(g,0,{...order,target:aircraft.id}),true)
  issue(g,0,{...order,target:main.id})
  step(g)
  assert.equal(main.hp,DEFS.engineer.hp-Math.round(52*1.45))
  assert.ok(nearby.hp>main.hp&&nearby.hp<DEFS.engineer.hp)
  assert.equal(distant.hp,DEFS.engineer.hp)
  assert.equal(ally.hp,DEFS.engineer.hp)
  assert.equal(aircraft.hp,defFor(g,1,'heli').hp)
})

test('US squad requires a friendly airfield, reserves five seats and arrives after four seconds',()=>{
  const g=fresh(),p=g.players[0]
  const pos={kind:'paradrop',x:19.5,y:146.5}
  p.charge=100
  assert.match(command(g,0,pos),/机场/)
  const airport=stage(g,0,'airfield',15.5,151.5)
  assert.equal(canSupport(g,0,pos.kind,pos.x,pos.y),true)
  issue(g,0,pos)
  assert.equal(p.charge,30)
  assert.equal(g.strikes.length,1)
  p.charge=100
  // 6 troops + 75 committed + both squads would exceed the 90 cap.
  p.unitQueue=Array(75).fill({type:'rifle'})
  assert.match(command(g,0,pos),/空余部队/)
  p.unitQueue=[]
  run(g,79)
  assert.equal(first(g,0,'para'),undefined)
  step(g)
  assert.equal(g.entities.filter(e=>e.owner===0&&e.type==='para').length,5)
  assert.equal(g.strikes.length,0)
  assert.ok(airport.hp>0)
  g.players[1].charge=100
  stage(g,1,'airfield',149.5,22.5)
  assert.match(command(g,1,{...pos,x:149.5,y:19.5}),/仅美国/)
})

test('UK sniper eliminates an infantry target from 14 tiles at rest',()=>{
  const g=fresh()
  const sniper=stage(g,0,'sharpshooter',66.5,80.5)
  const infantry=stage(g,1,'heavy',80.5,80.5)
  step(g)
  assert.equal(infantry.hp,0)
  assert.equal(sniper.kills,1)
})

test('Korean strike aircraft hits armour twice but cannot target an aircraft',()=>{
  const g=fresh()
  const jet=stage(g,0,'falcon',72.5,80.5)
  const tank=stage(g,1,'tank',80.5,80.5,'tank')
  const heli=stage(g,1,'heli',80.5,81.5)
  const attack={kind:'attack',ids:[jet.id]}
  assert.notEqual(command(g,0,{...attack,target:heli.id}),true)
  const start=tank.hp
  issue(g,0,{...attack,target:tank.id})
  run(g,5)
  assert.equal(start-tank.hp,208)
  assert.equal(heli.hp,defFor(g,1,'heli').hp)
})

test('French artillery inflicts blast damage on adjacent armour at 16 tiles',()=>{
  const g=fresh()
  const gun=stage(g,0,'siegeGun',64.5,80.5)
  const tank=stage(g,1,'tank',80.5,80.5,'tank')
  const near=stage(g,1,'scout',80.5,82.5,'scout')
  const start=tank.hp,hp=near.hp
  issue(g,0,{kind:'attack',ids:[gun.id],target:tank.id})
  step(g)
  assert.equal(start-tank.hp,215)
  assert.ok(near.hp<hp)
})

test('Iraqi radiation lingers for five seconds, spares aircraft and friendly infantry',()=>{
  const g=fresh()
  const shooter=stage(g,1,'radTrooper',73.5,80.5)
  const tank=stage(g,0,'tank',80.5,80.5,'tank')
  const air=stage(g,0,'heli',81.5,80.5)
  const ally=stage(g,1,'engineer',80.5,82.5)
  const victim=stage(g,0,'engineer',80.5,78.5)
  // Isolate field damage from automatic fire on the nearby allied engineer.
  tank.disabledUntil=air.disabledUntil=10
  issue(g,1,{kind:'attack',ids:[shooter.id],target:tank.id})
  step(g)
  assert.equal(g.radiation.length,1)
  const hp=tank.hp
  shooter.x=48.5
  issue(g,1,{kind:'stop',ids:[shooter.id]})
  run(g,10)
  assert.equal(hp-tank.hp,6)
  assert.equal(victim.hp,defFor(g,0,'engineer').hp-18)
  run(g,90)
  assert.equal(victim.hp,0)
  assert.equal(ally.hp,defFor(g,1,'engineer').hp)
  assert.equal(air.hp,defFor(g,0,'heli').hp)
  assert.equal(g.radiation.length,0)
})
for(const type of ['blastCar','blastTank']){
  test(type+' explodes on contact, hurting both sides but sparing aircraft',()=>{
    const g=fresh()
    const bomb=stage(g,1,type,79.5,80.5)
    const target=stage(g,0,'tank',80.5,80.5,'tank')
    const ally=stage(g,1,'engineer',79.5,82.5)
    const air=stage(g,1,'heli',80.5,81.5)
    issue(g,1,{kind:'attack',ids:[bomb.id],target:target.id})
    step(g)
    assert.equal(bomb.hp,0)
    assert.equal(target.hp,0)
    assert.equal(ally.hp,0)
    assert.ok(air.hp>0)
    assert.equal(g.players[1].stats.destroyed,1)
    assert.equal(g.players[1].stats.lost,2)
    assert.equal(g.events.filter(e=>e.kind==='detonation').length,1)
  })
  test(type+' can hit a large building diagonally',()=>{
    const g=fresh(),hq=first(g,1,'hq')
    const bomb=stage(g,1,type,hq.x-2.5,hq.y-2.5)
    const start=hq.hp
    issue(g,1,{kind:'forceAttack',ids:[bomb.id],target:hq.id})
    step(g)
    assert.equal(bomb.hp,0)
    assert.ok(hq.hp<start)
  })
  test(type+' can sever a bridge',()=>{
    const g=createGame({ai:false,seed:1})
    const bomb=stage(g,1,type,13.5,32.5)
    issue(g,1,{kind:'demolish',ids:[bomb.id],x:13.5,y:33.5})
    run(g,2)
    assert.equal(bomb.hp,0)
    assert.equal(terrainTarget(g,13.5,33.5).hp,0)
  })
}
