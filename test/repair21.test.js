import test from 'node:test'
import assert from 'node:assert/strict'
import {command,createGame,spawn,step,maxHp,repairCost,saveSimulation,resumeSimulation,DEFS} from '../public/sim.js'
import {compatibleSave} from '../public/checkpoint.js'

const repair=(g,owner,site,active=true)=>command(g,owner,{kind:'repair',ids:[site.id],active})
const wait=(g,n)=>{for(let i=0;i<n;i++)step(g)}

test('All structures including walls and naval yards repair to full, then stop charging',()=>{
  for(const faction of ['allies','soviet']){
    for(const [type,d] of Object.entries(DEFS)){
      if(d.kind!=='building')continue
      const g=createGame({factions:[faction],ai:false})
      const e=spawn(g,0,type,35,35),max=maxHp(g,e)
      const p=g.players[0],cash=p.money
      e.hp=max-15
      const cost=repairCost(g,e)
      assert.ok(cost>0)
      assert.equal(repair(g,0,e),true,type)
      assert.equal(repair(g,0,e),true,type)
      wait(g,14)
      assert.equal(e.hp,max,type)
      assert.equal(e.repairing,false,type)
      assert.equal(p.money,cash-cost,type)
      assert.notEqual(repair(g,0,e),true)
    }
  }
})

test('Friendly repair charges only the clicking seat and cannot be hijacked',()=>{
  const g=createGame({mode:'custom',teams:[0,0,0,1],seed:12})
  const e=g.entities.find(a=>a.owner===1&&a.type==='power')
  e.hp-=100
  const cash=g.players.map(p=>p.money),cost=repairCost(g,e)
  assert.notEqual(repair(g,3,e),true)
  assert.notEqual(repair(g,1,g.entities.find(a=>a.owner===1&&a.type==='tank')),true)
  assert.equal(repair(g,0,e),true)
  assert.notEqual(repair(g,2,e,false),true)
  assert.notEqual(repair(g,0,e,42),true)
  assert.notEqual(command(g,0,{kind:'sell',ids:[e.id]}),true)
  step(g)
  assert.equal(e.repairBy,0)
  assert.deepEqual(g.players.map(p=>p.money),[cash[0]-cost,...cash.slice(1)])
  assert.equal(repair(g,1,e,false),true)
  assert.equal(e.repairing,false)
  assert.equal(e.repairBy,undefined)
  assert.equal(repair(g,1,e,true),true)
  assert.notEqual(repair(g,0,e,false),true)
})

test('Empty balance and disabled sites pause safely, saved repairs resume and stop on completion',()=>{
  assert.ok(compatibleSave('19.0'))
  const g=createGame({ai:false})
  const e=g.entities.find(a=>a.owner===0&&a.type==='hq')
  const max=e.hp
  e.hp-=35
  g.players[0].money=0
  assert.equal(repair(g,0,e),true)
  wait(g,12)
  assert.equal(e.hp,max-35)
  e.disabledUntil=g.time+1.2
  g.players[0].money=100
  wait(g,12)
  assert.equal(e.hp,max-35)
  assert.equal(g.players[0].money,100)
  const next=resumeSimulation(structuredClone(saveSimulation(g)))
  const site=next.entities.find(a=>a.id===e.id)
  wait(next,42)
  assert.equal(site.hp,max)
  assert.equal(site.repairing,false)
  assert.ok(next.players[0].money<100)
})
