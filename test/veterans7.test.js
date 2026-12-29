import assert from 'node:assert/strict'
import test from 'node:test'
import {command,createGame,defFor,maxHp,rankFactor,sightFor,step,weaponRange} from '../public/sim.js'

const fresh=faction=>createGame({ai:false,seed:11,factions:[faction,faction]})
function tank(g,owner,rank,x,y){
  const t=g.entities.find(e=>e.owner===owner&&e.type==='rifle')
  Object.assign(t,{type:'tank',x,y,rank,kills:[0,1,3,6][rank]})
  t.hp=maxHp(g,t)
  assert.equal(command(g,owner,{kind:'stop',ids:[t.id]}),true)
  return t
}
for(const faction of ['allies','soviet']){
  for(const rank of [0,1,2,3]){
    test(faction+' rank '+rank+' gains exactly 10% per star, including armour, damage and maximum HP',()=>{
      const g=fresh(faction), d=defFor(g,0,'tank')
      const a=tank(g,0,rank,75.5,80.5),b=tank(g,1,0,80.5,80.5)
      const factor=1+.1*rank
      assert.equal(rankFactor(a),factor)
      assert.equal(a.hp,Math.round(d.hp*factor))
      assert.equal(weaponRange(g,a),d.range*factor)
      assert.equal(sightFor(g,a),d.sight*factor)
      step(g)
      const taken=Math.round(d.damage*1.14/factor),dealt=Math.round(d.damage*1.14*factor)
      assert.equal(a.hp,maxHp(g,a)-taken)
      assert.equal(b.hp,d.hp-dealt)
      assert.equal(g.events.find(e=>e.kind==='loss'&&e.source===a.id)?.value,taken)
      assert.equal(g.events.find(e=>e.kind==='loss'&&e.source===b.id)?.value,dealt)
    })
  }
  for(const n of [2,3]){
    test(n+' spaced '+faction+' tanks defeat one full three-star tank in a head-on exchange',()=>{
      const g=fresh(faction),elite=tank(g,0,3,75.5,80.5)
      const normal=[-2,2,0].slice(0,n).map(y=>tank(g,1,0,80.5,80.5+y))
      for(let t=0;t<400&&elite.hp;t++)step(g)
      assert.equal(elite.hp,0)
      assert.ok(normal.some(e=>e.hp>0))
    })
  }
}

test('three-star service restores to the ranked cap, not base HP',()=>{
  const g=fresh('allies'),e=tank(g,0,3,78.5,79.5)
  const depot=g.entities.find(e=>e.owner===0&&e.type==='power')
  Object.assign(depot,{type:'depot',x:80,y:80})
  e.hp-=20
  for(let t=0;t<45;t++)step(g)
  assert.equal(e.hp,637)
})

test('simultaneous damage numbers are combined and capped at actual HP loss',()=>{
  const g=fresh('allies'),a=tank(g,0,0,75.5,80.5)
  tank(g,1,0,80.5,78.5)
  tank(g,1,0,80.5,82.5)
  a.hp=92
  step(g)
  assert.equal(a.hp,0)
  assert.deepEqual(g.events.filter(e=>e.kind==='loss'&&e.source===a.id).map(e=>e.value),[92])
})
