import test from 'node:test'
import assert from 'node:assert/strict'
import {supportRate,secondsTo,supportTip,stationTip} from '../public/support-clock.js'
import {createGame,step,SUPPORT,canSupport,command,saveSimulation,resumeSimulation} from '../public/sim.js'

test('Support countdown matches the game clock and contested bonuses switch off',()=>{
  for(const held of [true,false]){
    const g=createGame({ai:false,relay:true}),p=g.players[0]
    p.charge=0
    g.beacon.owner=held?0:null
    const rate=supportRate(g.beacon,0)
    const n=held?150:180
    assert.equal(secondsTo(60,0,rate),n)
    for(let t=0;t<n*20;t++){
      assert.equal(secondsTo(60,p.charge,rate),Math.ceil(n-t/20))
      step(g)
    }
    assert.equal(p.charge,60)
    assert.equal(secondsTo(60,p.charge,rate),0)
    assert.equal(secondsTo(80,p.charge,rate),held?50:60)
    assert.match(supportTip(SUPPORT.drop,p.charge,rate),/可以呼叫/)
    assert.match(stationTip(g.beacon,0),/180 秒.*150 秒/)
  }
  for(const b of [{owner:0,contested:true},{owner:0,capturing:1},{owner:1}])assert.equal(supportRate(b,0),1/3)
})

test('regular and LAN clocks agree on the first call, shared spending and recharge from zero',()=>{
  for(const dt of [.05,.075])for(const [kind,first,full] of [['drop',120,180],['barrage',180,240]]){
    let g=createGame({ai:false}),p=g.players[0]
    const call={kind,x:20.5,y:57.5}
    assert.equal(p.charge,20)
    assert.equal(secondsTo(SUPPORT[kind].cost,p.charge,supportRate(g.beacon,0)),first)
    for(let n=1;n<Math.round(first/dt);n++)step(g,dt)
    assert.match(canSupport(g,0,kind,call.x,call.y),/还需 1 秒/)
    step(g,dt)
    assert.equal(p.charge,SUPPORT[kind].cost)
    assert.equal(command(g,0,call),true)
    assert.equal(p.charge,0)
    assert.equal(secondsTo(SUPPORT[kind].cost,p.charge,supportRate(g.beacon,0)),full)
    assert.match(command(g,0,{...call,kind:kind==='drop'?'barrage':'drop'}),/不足/)
    g=resumeSimulation(structuredClone(saveSimulation(g)))
    for(let n=0;n<Math.round(full/dt);n++)step(g,dt)
    assert.equal(g.players[0].charge,SUPPORT[kind].cost)
    assert.equal(g.players[1].charge,100)
  }
})
