import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,step,visible,spawn,saveSimulation,resumeSimulation,updateBase} from '../public/sim.js'
import {bridgeSpans,terrainTarget} from '../public/demolition.js'
import {LanClient} from '../public/net.js'
import {compatibleSave,rematchOptions} from '../public/checkpoint.js'

const pick=(g,type,i=0)=>g.entities.find(u=>u.owner===i&&u.type===type)
const tick=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const issue=(g,unit,kind,opts={})=>assert.equal(command(g,unit.owner,{kind,ids:[unit.id],...opts}),true,kind)

test('An unreachable waypoint survives a save, resumes after bridge repairs or can be skipped',()=>{
  const g=createGame({seed:1,ai:false}),tank=pick(g,'tank')
  for(const span of bridgeSpans(1)){
    const x=span.key%72+.5,y=Math.floor(span.key/72)+.5
    issue(g,tank,'demolish',{x,y})
    for(let i=0;i<1200&&terrainTarget(g,x,y).hp;i++)step(g)
    assert.equal(terrainTarget(g,x,y).hp,0)
  }
  issue(g,tank,'move',{x:13.5,y:41.5})
  tick(g,960)
  const a={x:13.5,y:27.5},b={x:17.5,y:45.5}
  issue(g,tank,'move',a)
  issue(g,tank,'move',{...b,append:true})
  tick(g,700)
  assert.deepEqual(tank.goal,a)
  assert.deepEqual(tank.route,[b])
  assert.ok(tank.routeBlocked&&!tank.moving)
  const copy=resumeSimulation(structuredClone(saveSimulation(g)))
  issue(g,tank,'skipPoint')
  tick(g,200)
  assert.equal(tank.order,'guard')
  assert.ok(!tank.routeBlocked)
  const crew=spawn(copy,0,'engineer',13.5,40.5)
  issue(copy,crew,'engineer',{x:13.5,y:31.5})
  const other=pick(copy,'tank')
  let closest=100
  for(let i=0;i<650;i++){
    step(copy)
    closest=Math.min(closest,Math.hypot(other.x-a.x,other.y-a.y))
  }
  assert.ok(closest<.2&&!other.routeBlocked)
  assert.equal(other.order,'guard')
  assert.ok(Math.hypot(other.x-b.x,other.y-b.y)<.2)
})

test('The same fogged harvest order draws the same course whether the unseen opponent mined or stopped',()=>{
  for(const seed of [3,11]){
    const paths=[]
    for(const idle of [false,true]){
      const g=createGame({seed,ai:false}),truck=pick(g,'harvester')
      if(idle)issue(g,pick(g,'harvester',1),'stop')
      const point={x:g.size-7.5,y:22.5}
      tick(g,20*70)
      assert.equal(visible(g,0,point.x,point.y),false)
      assert.equal(!!g.ores.find(a=>a.x===point.x&&a.y===point.y).amount,idle)
      issue(g,truck,'harvest',point)
      assert.deepEqual(truck.goal,point)
      tick(g,40)
      paths.push([truck.goal,truck.x,truck.y])
    }
    assert.deepEqual(...paths)
  }
})

test('19 wall sections isolate the gold field. A miner reroutes or waits for a gate exactly once',()=>{
  for(const seed of [3,11]){
    const g=createGame({seed,ai:false}),u=pick(g,'harvester'),off=g.size-72
    issue(g,u,'stop')
    for(let y=46;y<=50;y++)for(let x=3;x<=9;x++){
      if((y>46&&y<50&&x>3&&x<9)||(y===49&&x===9))continue
      issue(g,u,'build',{type:'wall'})
      tick(g,22)
      issue(g,u,'place',{queue:'defense',single:true,x:x+.5,y:y+.5+off})
    }
    const goal={x:7.5,y:49.5+off}
    const isolated=resumeSimulation(structuredClone(saveSimulation(g)))
    isolated.ores=isolated.ores.filter(o=>o.x===goal.x&&o.y===goal.y)
    const h=pick(isolated,'harvester')
    issue(isolated,h,'harvest',goal)
    tick(isolated,250)
    assert.ok(h.mineBlocked)
    assert.equal(isolated.players[0].highlights.filter(k=>k.kind==='mining').length,1)
    issue(isolated,isolated.entities.find(w=>w.x===7.5&&w.y===50.5+off&&w.type==='wall'),'sell')
    tick(isolated,600)
    assert.ok(!h.mineBlocked&&isolated.players[0].stats.income>0)
    issue(g,u,'harvest',goal)
    let last,swaps=0
    for(let i=0;i<1200;i++){
      step(g)
      if(u.goal?.x!==last?.x||u.goal?.y!==last?.y)swaps++
      last=u.goal
    }
    assert.ok(swaps<20&&g.players[0].stats.income>=900)
  }
})

test('Urgent stop skips obsolete unsent routes but preserves other squads, in-flight orders and purchase barriers',async()=>{
  const net=new LanClient(),out=[]
  net.session={};net.info={round:1}
  let unlock
  net.request=async(_,p)=>{
    out.push(p.cmd)
    if(out.length===1)await new Promise(done=>unlock=done)
  }
  const move=(id,x,append=false)=>({kind:'move',ids:[id],x,y:3,append})
  const first=net.send(move(1,1))
  await Promise.resolve()
  const stop={kind:'stop',ids:[1]},buy={kind:'build',type:'power'},cancel={kind:'cancel',type:'power'}
  const actions=[move(1,2),move(2,3),move(1,4,true),move(2,5),stop,buy,move(1,6),cancel,stop]
  const all=Promise.all([first,...actions.map(cmd=>net.send(cmd))])
  unlock()
  assert.ok((await all).every(Boolean))
  assert.deepEqual(out,[move(1,1),stop,move(2,5),buy,move(1,6),cancel,stop])
})

test('First outage and strike sites survive on the private timeline and a 16.0 game can rematch',()=>{
  const g=createGame({seed:8,fleetStart:true,ai:'hard',countries:['iraq','uk']})
  tick(g,5)
  pick(g,'power').disabledUntil=30
  updateBase(g);updateBase(g)
  const site=pick(g,'refinery')
  g.strikes.push({id:1,time:g.time,x:site.x,y:site.y,kind:'super',owner:1})
  tick(g,3)
  const log=g.players[0].highlights
  assert.equal(log.filter(e=>e.kind==='blackout').length,1)
  assert.equal(log.find(e=>e.kind==='strike').x,Math.floor(site.x))
  assert.ok(compatibleSave('16.0')&&!compatibleSave('15.0'))
  const next=createGame(rematchOptions(g))
  for(const k of ['countries','seed','bots','fleetStart'])assert.deepEqual(next[k],g[k])
})
