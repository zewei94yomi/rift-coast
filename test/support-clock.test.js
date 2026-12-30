import test from 'node:test'
import assert from 'node:assert/strict'
import {supportRate,secondsTo,supportTip,stationTip} from '../public/support-clock.js'
import {createGame,step,SUPPORT} from '../public/sim.js'

test('Support countdown matches the game clock and contested bonuses switch off',()=>{
  for(const held of [true,false]){
    const g=createGame({ai:false,relay:true}),p=g.players[0]
    p.charge=0
    g.beacon.owner=held?0:null
    const rate=supportRate(g.beacon,0)
    const n=held?50:60
    assert.equal(secondsTo(60,0,rate),n)
    for(let t=0;t<n*20;t++){
      assert.equal(secondsTo(60,p.charge,rate),Math.ceil(n-t/20))
      step(g)
    }
    assert.equal(p.charge,60)
    assert.equal(secondsTo(60,p.charge,rate),0)
    assert.equal(secondsTo(80,p.charge,rate),held?17:20)
    assert.match(supportTip(SUPPORT.drop,p.charge,rate),/可以呼叫/)
    assert.match(stationTip(g.beacon,0),/60 秒.*50 秒/)
  }
  for(const b of [{owner:0,contested:true},{owner:0,capturing:1},{owner:1}])assert.equal(supportRate(b,0),1)
})
