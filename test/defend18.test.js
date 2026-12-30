import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,spawn,command,DEFS,canPlace,saveSimulation,spottedBy} from '../public/sim.js'

const advance=(g,n)=>{for(let i=0;i<n*20&&g.winner===null;i++)step(g)}

test('a concealed formation or a lone scout cannot trigger a mass recall',()=>{
  const g=createGame({seed:3,ai:'hard'})
  const s=saveSimulation(g).state.brains[0]
  const tanks=Array.from({length:10},(_,i)=>spawn(g,0,'tank',13+i,53))
  spawn(g,0,'scout',s.home.x-7,s.home.y)
  advance(g,2)
  assert.ok(tanks.every(e=>!spottedBy(g,1,e)))
  assert.ok(!s.counter&&!s.holdUntil&&!s.defenseTurns)
})

test('seen formations change actual purchases and firing lines only on normal and hard',()=>{
  for(const ai of ['easy','normal','hard'])for(const [type,kind,vehicle,crew,gun] of [
    ['tank','armor','tank','rocket','turret'],
    ['heli','air','aa','rocket','flak'],
    ['rifle','infantry','arty','mortar','bunker']
  ]){
    const g=createGame({seed:3,ai,superWeapons:false,countries:['usa','ussr']})
    const s=saveSimulation(g).state.brains[0]
    const {x,y}=s.home
    spawn(g,1,'barracks',x+4,y-6)
    spawn(g,1,'factory',x,y-6)
    spawn(g,1,'radar',x-4,y-6)
    for(let i=0;i<6;i++)spawn(g,0,type,x-7,y+1+i)
    advance(g,2)
    if(ai==='easy'){
      assert.ok(!s.counter&&!s.defenseTurns)
      continue
    }
    assert.equal(s.counter.kind,kind)
    assert.ok(s.defenseTurns>0&&s.holdUntil>g.time)
    assert.ok(s.line?.length)
    const p=g.players[1]
    assert.deepEqual([p.vehicleQueue,p.unitQueue,p.defenseQueue].map(q=>q[0]?.type),[vehicle,crew,gun])
  }
})

// No resource injection, synthetic troops or time jumps. Both sides start
// on the same high-funds preset to buy 40+ troops before the first wave
// even with the slower mine cycle. Attack once both lines have ramped up.
test('a normal defender can stop a double-factory mixed push and keep the HQ',()=>{
  const g=createGame({seed:3,ai:'normal',startFunds:'high',superWeapons:false,countries:['usa','ussr']})
  const s=saveSimulation(g).state.brains[0]
  const p=g.players[0]
  assert.equal(p.money,g.players[1].money)
  const plan=['barracks','factory','refinery','power','barracks','factory']
  const issue=(kind,p)=>command(g,0,{kind,...p})===true
  let trained=0
  for(let n=0;n<260;n++){
    const type=plan[0],job=p.buildQueue[0]
    if(type&&!job)issue('build',{type})
    if(type&&job?.progress===1){
      const off=DEFS[type].size%2/2
      outer:for(let y=g.size-22;y<g.size-5;y+=4)for(let x=20;x>=5;x-=4){
        if(!canPlace(g,0,type,x+off,y+off))continue
        if(issue('place',{queue:'build',x:x+off,y:y+off})){plan.shift();break outer}
      }
    }
    if(!p.vehicleQueue.length)issue('train',{type:'tank'})
    if(!p.unitQueue.length&&issue('train',{type:trained%2?'rocket':'rifle'}))trained++
    advance(g,.5)
  }
  assert.equal(plan.length,0)
  const ids=g.entities.filter(e=>e.owner===0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility).map(e=>e.id)
  assert.ok(ids.length>=40)
  assert.equal(issue('attackMove',{ids,...s.home}),true)
  advance(g,55)
  assert.ok(s.defenseTurns>0)
  assert.ok(g.entities.some(e=>e.owner===1&&e.type==='hq'))
  assert.ok(g.entities.filter(e=>ids.includes(e.id)).length<ids.length/4)
})
