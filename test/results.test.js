import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,step} from '../public/sim.js'

test('results count income, deployed buildings and trained units',()=>{
  const g=createGame({ai:false})
  const run=seconds=>{for(let n=0;n<seconds*20;n++)step(g)}
  const act=cmd=>assert.equal(command(g,0,cmd),true)
  act({kind:'build',type:'barracks'})
  run(8)
  act({kind:'place',x:14,y:61})
  act({kind:'train',type:'rifle'})
  run(4)
  const {stats,money}=g.players[0]
  assert.equal(stats.built,1)
  assert.equal(stats.trained,1)
  assert.ok(stats.income>0)
  assert.equal(money,5400+stats.income)
})
test('losing both final bases in the same tick is a draw',()=>{
  const g=createGame({ai:false})
  for(const e of g.entities){
    if(e.type==='hq')e.hp=1
    else if(e.type==='tank'){
      e.x=e.owner ? 17.5 : 54.5
      e.y=e.owner ? 56.5 : 16.5
    }else e.hp=0
  }
  step(g)
  assert.equal(g.winner,-1)
  for(const {stats} of g.players){
    assert.equal(stats.lost,1)
    assert.equal(stats.destroyed,1)
  }
})
