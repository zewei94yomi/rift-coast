import test from 'node:test'
import assert from 'node:assert/strict'
import {command,createGame,spawn,step} from '../public/sim.js'
import {SoundStage,planRound,trimEffects} from '../public/engagement.js'
import {weaponProfile} from '../public/ordnance.js'

const view={left:0,top:0,right:640,bottom:360}

for(const [type,flight] of [['tank',.2],['rocket',.305],['fighter',.55],['carrier',.34]]){
  test(type+' retains the killing event across the snapshot, including the loss report',()=>{
    const g=createGame({ai:false,seed:4,factions:['soviet','allies']})
    const a=spawn(g,0,type,26,53),z=spawn(g,1,'tank',30,53)
    z.hp=1
    assert.equal(command(g,0,{kind:'attack',ids:[a.id],target:z.id}),true)
    for(let i=0;i<100&&z.hp;i++)step(g)
    assert.equal(z.hp,0)
    assert.equal(g.entities.includes(z),false)
    const events=JSON.parse(JSON.stringify(g.events))
    const kill=events.find(e=>e.kind==='explosion'&&e.owner===1)
    assert.equal(kill.angle,z.angle)
    const hit=events.find(e=>e.id===kill.cause)
    assert.equal(hit.type,type)
    assert.equal(hit.kind,type==='carrier'?'bomb':'shot')
    assert.equal(events.find(e=>e.kind==='loss'&&e.source===z.id).cause,kill.cause)
    hit.red=true;hit.p={x:118,y:45};hit.end={x:450,y:240}
    planRound(hit,()=>false)
    assert.equal(hit.flight,flight)
    assert.ok(hit.duration>flight)
  })
}
test('Cue positions update with the camera, never retrigger or play outside hearing distance',()=>{
  const stage=new SoundStage(),heard=[]
  const advance=(t,v=view)=>stage.advance(t,v,(...cue)=>heard.push(cue),1.5)
  const src={x:120,y:164}
  stage.add({time:1,kind:'shot',profile:weaponProfile('tank',false),p:src,end:{x:450,y:180},flight:.2})
  stage.add({time:1.2,kind:'explosion',p:{x:450,y:180},type:'factory'})
  stage.add({time:1.2,kind:'barrage',p:{x:3450,y:180}})
  advance(.95);assert.equal(heard.length,0)
  advance(1);advance(1.1);assert.deepEqual(heard.map(e=>e[0]),['tank'])
  assert.ok(heard[0][1]<0)
  advance(1.2,{...view,left:130,right:770})
  assert.equal(heard[1][1],0)
  advance(1.2);advance(1.74);advance(1.75);advance(2.2)
  assert.deepEqual(heard.map(e=>e[0]),['tank','shell','building','collapse'])
  assert.equal(stage.pending.length,0)
})
test('A volley cannot evict a visible building collapse or ultimate warning',()=>{
  const list=[{kind:'super'},{kind:'explosion',type:'hq'},...Array.from({length:400},(_,id)=>({kind:'shot',id,profile:{kind:'gun'}}))]
  const keep=trimEffects(list)
  assert.equal(keep.length,240)
  assert.equal(keep[0],list[0])
  assert.equal(keep[1],list[1])
  assert.equal(keep.at(-1).id,399)
})
test('Air-to-air attacks keep the correct guns and guided missiles',()=>{
  assert.equal(weaponProfile('fighter',false,'heli').kind,'missile')
  assert.equal(weaponProfile('fighter',true,'heli').kind,'gun')
  for(const type of ['falcon','fighter']){
    const e={kind:'shot',type,red:type==='fighter',targetType:'hq',x:11,y:13,tx:15,ty:14}
    planRound(e,()=>false)
    assert.equal(e.profile.kind,'bomb')
    const stage=new SoundStage()
    stage.add(e)
    const drop=stage.pending.find(c=>c.name==='drop')
    assert.ok(Math.abs(.55/drop.rate-e.flight)<.001)
  }
})
