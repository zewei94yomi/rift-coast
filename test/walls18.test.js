import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,spawn,command,step,updateBase,wallPlan,canPlace,sealsRefinery} from '../public/sim.js'

function match(){
  const g=createGame({seed:1,ai:false})
  assert.equal(command(g,0,{kind:'stop',ids:g.entities.filter(e=>!e.owner&&e.type==='harvester').map(e=>e.id)}),true)
  return g
}
function ready(g){
  assert.equal(command(g,0,{kind:'build',type:'wall'}),true)
  for(let i=0;i<22;i++)step(g)
  assert.equal(g.players[0].defenseQueue[0].progress,1)
}
const drop=(g,x,y,params)=>command(g,0,{kind:'place',queue:'defense',x,y,...params})
const walls=g=>g.entities.filter(e=>e.type==='wall'&&e.owner===0)

test('Six-cell uninterrupted wall run charges for each section, leaves a real opening when sold',()=>{
  const g=match(), p=g.players[0], balance=p.money
  ready(g)
  assert.equal(drop(g,5.5,50.5),true)
  ready(g)
  const plan=wallPlan(g,0,11.5,50.5)
  assert.deepEqual([plan.cost,plan.extra.length,plan.key],[275,5,'0500'])
  assert.equal(drop(g,11.5,50.5,{wallLinks:plan.key}),true)
  assert.equal(p.money,balance-385)
  assert.equal(walls(g).length,7)
  assert.equal(p.stats.built,7)
  const mid=walls(g).find(e=>e.x===8.5)
  assert.ok(!canPlace(g,0,'wall',mid.x,mid.y))
  assert.equal(command(g,0,{kind:'sell',ids:[mid.id]}),true)
  assert.equal(walls(g).length,6)
  assert.ok(p.money>balance-385&&p.money<balance-330)
  assert.ok(canPlace(g,0,'wall',mid.x,mid.y))
})

test('Unaffordable links and stale quotes leave prepaid wall and cash intact. Manual mode builds just one',()=>{
  const g=match(),p=g.players[0]
  spawn(g,0,'wall',5.5,50.5)
  updateBase(g)
  ready(g)
  p.money=274
  assert.match(drop(g,11.5,50.5,{wallLinks:'0000'}),/范围有变/)
  assert.match(drop(g,11.5,50.5),/资金不足.*\$1/)
  assert.deepEqual([p.money,p.defenseQueue.length,walls(g).length],[274,1,1])
  assert.equal(drop(g,11.5,50.5,{single:true,wallLinks:'0000'}),true)
  assert.deepEqual([p.money,p.defenseQueue.length,walls(g).length],[274,0,2])
})

test('Wall branches connect in four directions, never across a unit or out of range',()=>{
  const g=match()
  for(const [x,y] of [[2.5,55.5],[8.5,55.5],[5.5,52.5],[5.5,58.5]])spawn(g,0,'wall',x,y)
  updateBase(g)
  assert.equal(wallPlan(g,0,5.5,55.5).key,'2222')
  spawn(g,0,'rifle',6.5,55.5)
  updateBase(g)
  const plan=wallPlan(g,0,5.5,55.5)
  assert.deepEqual([plan.blocked,plan.key,plan.cost],[true,'0222',330])
  assert.equal(wallPlan(g,0,15.5,55.5).key,'0000')
})

test('Other teams and allied players cannot anchor my wall. A nearer foreign wall blocks my own',()=>{
  for(const team of [0,1]){
    const g=match()
    g.teams=[0,team]
    spawn(g,1,'wall',7.5,50.5)
    updateBase(g)
    assert.equal(wallPlan(g,0,11.5,50.5).key,'0000')
    spawn(g,0,'wall',6.5,50.5)
    updateBase(g)
    const blocked=wallPlan(g,0,11.5,50.5)
    assert.deepEqual([blocked.key,blocked.blocked],['0000',true])
  }
})

test('Local and LAN clients warn when the extra wall sections seal a refinery',()=>{
  const g=match()
  const truck=g.entities.find(e=>!e.owner&&e.type==='harvester')
  truck.x=2.5;truck.y=48.5
  const plant=g.entities.find(e=>!e.owner&&e.type==='refinery')
  for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))===2&&(dy!==2||dx===-2))
      spawn(g,0,'wall',plant.x+dx,plant.y+dy)
  }
  updateBase(g)
  for(const state of [g,structuredClone(g)]){
    const x=plant.x+2,y=plant.y+2,plan=wallPlan(state,0,x,y)
    assert.equal(plan.extra.length,3)
    assert.equal(sealsRefinery(state,0,'wall',x,y),false)
    assert.equal(sealsRefinery(state,0,'wall',x,y,plan.extra),true)
  }
})
