import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,step,spawn,DEFS,defFor,spottedBy} from '../public/sim.js'

const run=(g,ticks)=>{for(let i=0;i<ticks;i++)step(g)}
const issue=(g,e,kind,orders={})=>assert.equal(command(g,e.owner,{kind,ids:[e.id],...orders}),true)
const firingRange=(country,ai=false)=>{
  const g=createGame({seed:11,ai,countries:['usa',country]})
  const unit=(owner,type,x,y)=>spawn(g,owner,type,x+.5,y+.5)
  const target=(type,x,y)=>{
    const t=unit(0,type,x,y)
    t.disabledUntil=30
    if(DEFS[type].kind==='unit')issue(g,t,'stop')
    return t
  }
  return {g,gun:(type,x=68,y=80)=>unit(1,type,x,y),target}
}

test('Soviet coil fires twice from the same hull, arcs once, skips friendlies and aircraft',()=>{
  const {g,gun,target}=firingRange('ussr')
  const tank=gun('teslaTank'),main=target('tank',74,80),second=target('tank',76,80)
  const extra=target('tank',78,80),ally=gun('engineer',74,81),jet=target('heli',74,79)
  const hp=main.hp
  issue(g,tank,'attack',{target:main.id})
  step(g)
  assert.equal(hp-main.hp,89)
  assert.equal(hp-second.hp,34)
  assert.equal(extra.hp,hp)
  assert.equal(ally.hp,DEFS.engineer.hp)
  assert.equal(jet.hp,DEFS.heli.hp)
  const arcs=g.events.filter(e=>e.kind==='shot'&&e.jump)
  assert.equal(arcs.length,1)
  assert.deepEqual([arcs[0].x,arcs[0].tx,arcs[0].jumpFrom],[main.x,second.x,'tank'])
  run(g,43)
  assert.equal(hp-main.hp,178)
  assert.equal(tank.hp,DEFS.teslaTank.hp)
  assert.equal(g.players[1].stats.lost,0)
})

test('on the move a Tesla tank attacks without abandoning its route',()=>{
  const {g,gun,target}=firingRange('ussr')
  const coil=gun('teslaTank',72),dest=target('power',78,80)
  issue(g,coil,'move',{x:76.5,y:80.5})
  step(g)
  assert.equal(coil.order,'move')
  assert.ok(coil.moving)
  assert.equal(DEFS.power.hp-dest.hp,123)
})

test('German damage is specific to tank chassis, not all vehicles',()=>{
  for(const [type,expected] of Object.entries({tank:187,assault:187,scout:97,rifle:10,power:14})){
    const {g,gun,target}=firingRange('germany')
    const hunter=gun('tankHunter'),victim=target(type,75,80),hp=victim.hp
    issue(g,hunter,'attack',{target:victim.id})
    step(g)
    assert.equal(hp-victim.hp,expected,type)
  }
})

for(const [country,gunType,prey,bait] of [
  ['germany','tankHunter','tank','rifle'],['uk','sharpshooter','rifle','tank'],
  ['france','siegeGun','tank','rifle'],['korea','falcon','power','rifle']
])test(country+' selects its intended counter over close bait in AI combat',()=>{
  const {g,gun,target}=firingRange(country,'normal')
  if(country==='france')gun('power',66,76)
  const unit=gun(gunType),decoy=target(bait,71,80),enemy=target(prey,76,80)
  step(g)
  assert.ok(g.events.some(e=>e.kind==='shot'&&e.source===unit.id&&e.tx===enemy.x))
  assert.equal(decoy.hp,defFor(g,0,bait).hp)
})

test('lost contact breaks a carrier lock, including delayed launches',()=>{
  const {g,gun,target}=firingRange('ussr')
  const carrier=gun('carrier'),scout=target('scout',86,80)
  issue(g,carrier,'attack',{target:scout.id})
  step(g)
  assert.equal(g.flights.length,defFor(g,carrier.owner,'carrier').wing)
  scout.x=93
  assert.equal(spottedBy(g,1,scout),false)
  run(g,60)
  assert.equal(scout.hp,DEFS.scout.hp)
  assert.equal(g.flights.length,0)
})
test('chain lightning cannot reveal a third soldier hidden in fog',()=>{
  const {g,gun,target}=firingRange('ussr')
  const coil=gun('commando'),front=target('rifle',74,80),middle=target('rifle',77.7,80),rear=target('rifle',81.4,80)
  assert.ok(spottedBy(g,1,middle)&&!spottedBy(g,1,rear))
  issue(g,coil,'attack',{target:front.id})
  step(g)
  assert.ok(middle.hp<DEFS.rifle.hp)
  assert.equal(rear.hp,DEFS.rifle.hp)
  assert.ok(!g.events.some(e=>e.kind==='shot'&&e.tx===rear.x))
})
