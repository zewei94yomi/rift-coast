import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,spawn,step,command,inSensorRange,sightFor,spottedBy,BEACON_SIGHT} from '../public/sim.js'
import {Survey,observedEvent} from '../public/vision.js'

function setup(){
  const g=createGame({seed:1,ai:false,mode:'coop',relay:true})
  g.beacon.owner=-1
  g.entities=[]
  return g
}
function knownAt(field,x,y){
  const col=Math.floor(x*6),row=Math.floor(y*6)
  return !!(field.known[row*field.stride+(col>>5)]&(1<<(col&31)))
}
test('Exploration never grows at rest and agrees with real sight at every sample',()=>{
  const g=setup(),s=new Survey(g.size)
  spawn(g,0,'scout',16.3,12.7).rank=2
  spawn(g,2,'tank',68.9,5.15)
  spawn(g,1,'radar',24,24)
  spawn(g,0,'radar',56,58).offline=true
  spawn(g,0,'fighter',20,66).hp=0
  g.beacon.owner=0
  s.reveal(g,0)
  const initial=s.known.slice()
  for(let n=0;n<72;n++)s.reveal(g,2)
  assert.deepEqual(s.known,initial)
  for(let x=.5;x<s.width;x++)for(let y=.5;y<s.width;y++){
    const a=x/6,b=y/6
    assert.equal(knownAt(s,a,b),inSensorRange(g,0,a,b))
  }
  assert.equal(knownAt(s,g.beacon.x-BEACON_SIGHT+.35,g.beacon.y),true)
  assert.equal(knownAt(s,g.beacon.x-BEACON_SIGHT-.35,g.beacon.y),false)
})
test('A restored chart exposes new enemies and structures to allies without radar',()=>{
  const g=setup(),survey=new Survey(g.size)
  const scout=spawn(g,2,'scout',15,53)
  const enemy=spawn(g,1,'tank',16,53)
  assert.ok(spottedBy(g,0,enemy))
  survey.reveal(g,0)
  scout.x=50
  survey.reveal(g,0)
  const restored=new Survey(g.size)
  restored.restore(Buffer.from(survey.known.buffer).toString('base64'))
  assert.deepEqual(restored.known,survey.known)
  assert.ok(knownAt(restored,enemy.x,enemy.y))
  const view={...g,chart:restored}
  assert.equal(spottedBy(view,0,enemy),true)
  assert.equal(spottedBy(view,2,spawn(g,1,'barracks',17,53)),true)
  assert.equal(spottedBy(view,0,spawn(g,1,'tank',18,53)),true)
  assert.equal(spottedBy(view,0,spawn(g,1,'tank',30,5)),false)
  assert.equal(knownAt(restored,30,5),false)
})
test('Hidden batteries report only the visible point of impact and never a firing origin',()=>{
  const g=setup(),rifle=spawn(g,0,'rifle',23,55)
  const shell={kind:'shot',type:'arty',source:8,id:15,time:1,owner:1,x:24+sightFor(g,rifle),y:55,tx:23,ty:55,targetType:'rifle'}
  assert.deepEqual(observedEvent(g,0,shell),{id:15,time:1,owner:1,kind:'incoming',x:23,y:55,tx:23,ty:55,targetType:'rifle'})
  assert.equal(observedEvent(g,0,{...shell,tx:65}),null)
  assert.equal(observedEvent(g,0,{...shell,kind:'explosion'}),null)
  assert.equal(observedEvent(g,0,{...shell,x:24,tx:66}),null)
  const warning={kind:'super',owner:1,x:65,y:55}
  assert.equal(observedEvent(g,0,warning),warning)
  spawn(g,2,'radar',shell.x,53)
  assert.equal(observedEvent(g,0,shell),shell)
})
test('Splash damage, launch and rank events cannot disclose a submerged boat; firing and sinking remain visible',()=>{
  const g=createGame({mode:'coop',seed:4,ai:false})
  g.entities=g.entities.filter(e=>e.type==='hq')
  const battery=spawn(g,1,'cruiser',17.5,26.5)
  const ship=spawn(g,0,'transport',29.5,26.5)
  const sub=spawn(g,0,'submarine',31.5,26.5)
  assert.equal(command(g,0,{kind:'stop',ids:[sub.id,ship.id]}),true)
  step(g,.05)
  const loss=g.events.find(e=>e.kind==='loss'&&e.source===sub.id)
  assert.ok(loss?.value>0)
  assert.ok(inSensorRange(g,1,sub.x,sub.y))
  assert.ok(!spottedBy(g,1,sub))
  const ready={kind:'ready',type:sub.type,owner:0,x:sub.x,y:sub.y}
  const promotion={...ready,kind:'veteran',source:sub.id}
  for(const event of [loss,ready,promotion]){
    assert.equal(observedEvent(g,1,event),null)
    assert.equal(observedEvent(g,0,event),event)
    assert.equal(observedEvent(g,2,event),event)
  }
  battery.x=23.5
  for(let i=0;i<4;i++)step(g,.05)
  const shot=g.events.find(e=>e.kind==='shot'&&e.source===sub.id)
  assert.ok(shot&&spottedBy(g,1,sub))
  assert.equal(observedEvent(g,1,shot),shot)
  assert.equal(observedEvent(g,1,loss),loss)
  sub.revealedUntil=g.time
  assert.equal(observedEvent(g,1,loss),null)
  spawn(g,1,'destroyer',24.5,26.5)
  assert.equal(observedEvent(g,1,loss),loss)
  assert.equal(observedEvent(g,1,ready),ready)
  g.entities=g.entities.filter(e=>e!==sub)
  const sinking={...ready,kind:'explosion'}
  assert.equal(observedEvent(g,1,sinking),sinking)
})
