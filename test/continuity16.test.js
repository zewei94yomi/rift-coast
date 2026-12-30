import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,spawn,step,command,saveSimulation,resumeSimulation} from '../public/sim.js'
import {createMission,missionPlans,updateMission} from '../public/missions.js'
import {oreReport} from '../public/vision.js'
import {LanClient} from '../public/net.js'
import {calls,recordings} from '../public/callbook.js'
const run=(g,steps)=>{
  for(let i=0;i<steps&&g.winner===null;i++){
    step(g)
    if(g.mission)updateMission(g)
  }
}
const restore=g=>resumeSimulation(structuredClone(saveSimulation(g)))
const issue=(g,id,kind,options={})=>command(g,0,{kind,ids:[id],...options})

test('A checkpoint preserves simulation references, orders, CPU state and cargo through the next 100 ticks',()=>{
  const games=[createGame({seed:11,ai:'hard'}),createGame({seed:8,fleetStart:true}),...Object.keys(missionPlans).map(id=>createMission(id))]
  for(const g of games){
    run(g,g.mission?220:410)
    if(!g.mission)assert.equal(command(g,0,{kind:'build',type:'power'}),true)
    const copy=restore(g)
    assert.deepEqual(copy,g)
    run(copy,100);run(g,100)
    assert.deepEqual(copy,g)
  }
})
test('Waypoints are bounded, individually undoable, executed and replaced by a conflicting command',()=>{
  const g=createGame({ai:false,seed:11}),e=g.entities.find(e=>e.owner===0&&e.type==='tank')
  const first={x:24.5,y:143.5},last={x:24.5,y:147.5}
  for(const pt of [first,last,{...last,x:29}])assert.equal(issue(g,e.id,'move',{...pt,append:true}),true)
  assert.equal(e.route.length,2)
  assert.equal(issue(g,e.id,'undoPoint'),true)
  assert.equal(e.route.length,1)
  let reached=false
  for(let i=0;i<300;i++){
    step(g)
    if(Math.hypot(e.x-first.x,e.y-first.y)<1)reached=true
  }
  assert.ok(reached&&Math.hypot(e.x-last.x,e.y-last.y)<1)
  for(let i=0;i<12;i++)assert.equal(issue(g,e.id,'move',{...first,append:true}),true)
  assert.notEqual(issue(g,e.id,'move',{...last,append:true}),true)
  issue(g,e.id,'stop')
  assert.equal(e.route,undefined)
})
test('Protected trucks cannot deploy. Escort follows, rejects enemies and cycles, and can be cancelled',()=>{
  const g=createGame({ai:false,seed:11})
  const lead=spawn(g,0,'mcv',22.5,144.5),guard=spawn(g,0,'tank',25.5,144.5)
  lead.missionProtected=true
  const foe=g.entities.find(e=>e.owner===1&&e.type==='tank')
  assert.match(issue(g,lead.id,'expand'),/护送/)
  assert.notEqual(issue(g,guard.id,'escort',{target:foe.id}),true)
  assert.equal(issue(g,guard.id,'escort',{target:lead.id}),true)
  assert.notEqual(issue(g,lead.id,'escort',{target:guard.id}),true)
  issue(g,lead.id,'move',{x:32.5,y:144.5})
  run(g,220)
  assert.ok(guard.x>28&&Math.hypot(guard.x-lead.x,guard.y-lead.y)<3)
  issue(g,guard.id,'guard')
  assert.equal(guard.following,undefined)
})
test('A team sees baseline ore before contact, current amounts during contact and last sighting thereafter',()=>{
  const g=createGame({seed:11}),o=g.ores[0]
  o.amount=390
  const memory=oreReport(null,g.ores,()=>false)
  assert.equal(memory[0].amount,1800)
  oreReport(memory,g.ores,t=>t===o)
  assert.equal(memory[0].amount,390)
  o.amount=0
  oreReport(memory,g.ores,()=>false)
  assert.equal(memory[0].amount,390)
  oreReport(memory,g.ores,()=>true)
  assert.equal(memory[0].amount,0)
})
test('Emergency stop coalesces pending moves without crossing a purchase, a waypoint or a change of squad',async()=>{
  const net=new LanClient(),sent=[]
  net.session={};net.info={round:2}
  net.request=async(_,payload)=>sent.push(payload.cmd)
  const move=(id,x)=>({kind:'move',ids:[id],x,y:5})
  const batch=[move(1,3),move(1,4),{...move(1,6),append:true},move(1,8),move(2,6),{kind:'build',type:'power'},move(2,7),move(2,8),{kind:'stop',ids:[2]}]
  assert.ok((await Promise.all(batch.map(cmd=>net.send(cmd)))).every(Boolean))
  assert.deepEqual(sent,[1,2,3,4,5,8].map(i=>batch[i]))
})
test('Every role has at least two recorded variations per action',()=>{
  for(const [key,role] of Object.entries(calls))for(const action of Object.keys(role))
    assert.ok(recordings[key][action].filter(Boolean).length>=2,key+' '+action)
})
