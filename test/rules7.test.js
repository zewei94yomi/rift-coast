import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,step,canPlace,queueFor,DEFS,defFor} from '../public/sim.js'

// Build, sell and fire through the normal order path. No injected damage,
// money or unit types, so defeat must run at the actual last casualty.
const own=(g,i,type)=>g.entities.find(e=>e.owner===i&&e.type===type)
const issue=(g,i,c)=>assert.equal(command(g,i,c),true,JSON.stringify(c))
const run=(g,seconds)=>{for(let n=0;n<seconds*20;n++)step(g)}
function until(g,done,description) {
  for(let n=0;n<2400&&!done()&&g.winner===null;n++)step(g)
  assert.ok(done(),description)
}
function place(g,i,type,base=i){
  const h=own(g,base,'hq'),offset=DEFS[type].size%2/2
  for(let y=h.y-5+offset;y<=h.y+5;y++)for(let x=h.x-5+offset;x<=h.x+5;x++){
    if(!canPlace(g,i,type,x,y))continue
    issue(g,i,{kind:'place',queue:queueFor(type),x,y})
    const building=g.entities.find(e=>e.owner===i&&e.x===x&&e.y===y&&e.type===type)
    assert.ok(building,type+' deployed on the requested cell')
    return building
  }
  assert.fail('No placement cell for '+type)
}
function construct(g,i,type,base=i){
  issue(g,i,{kind:'build',type})
  until(g,()=>g.players[i][queueFor(type)+'Queue'][0]?.progress===1,type+' ready')
  return place(g,i,type,base)
}
function fire(g,i,target) {
  const ids=g.entities.filter(e=>e.owner===i&&['rocket','tank','rifle','scout'].includes(e.type)).map(e=>e.id)
  issue(g,i,{kind:'forceAttack',ids,target:target.id})
  until(g,()=>target.hp===0,'destroy '+target.type)
}

test('last economic building keeps a commander alive, while a live MCV, walls and gun tower cannot',()=>{
  const g=createGame({seed:4,ai:false})
  const barracks=construct(g,0,'barracks'),factory=construct(g,0,'factory')
  const turret=construct(g,0,'turret'),wall=construct(g,0,'wall')
  until(g,()=>g.players[0].money>=defFor(g,0,'mcv').cost,'saved enough for a mobile base')
  issue(g,0,{kind:'train',type:'mcv'})
  until(g,()=>own(g,0,'mcv'),'mobile construction vehicle ready')
  const mcv=own(g,0,'mcv')
  issue(g,0,{kind:'sell',ids:[barracks.id,factory.id,own(g,0,'power').id]})
  fire(g,0,own(g,0,'hq'))
  const depot=own(g,0,'refinery')
  assert.ok(depot.hp>0)
  assert.equal(g.winner,null)
  assert.ok(mcv.hp>0 && turret.hp>0 && wall.hp>0)
  fire(g,0,depot)
  assert.equal(g.winner,1)
  assert.ok(mcv.hp>0 && turret.hp>0 && wall.hp>0)
})

test('custom teams keep playing after one seat loses all main structures; the last seat decides victory',()=>{
  const g=createGame({mode:'custom',seed:11,teams:[4,7,7,4]})
  for(const i of [0,3]){
    construct(g,i,'wall')
    issue(g,i,{kind:'sell',ids:[own(g,i,'refinery').id]})
    fire(g,i,own(g,i,'hq'))
    assert.equal(g.winner,null)
    assert.equal(g.eliminated[i],false)
    assert.ok(own(g,i,'power')&&own(g,i,'wall'))
    fire(g,i,own(g,i,'power'))
    assert.equal(g.eliminated[i],true)
    assert.ok(!g.entities.some(e=>e.owner===i))
    if(i===0){
      assert.equal(g.winner,null)
      assert.equal(g.eliminated[3],false)
      assert.notEqual(command(g,0,{kind:'build',type:'barracks'}),true)
    }
  }
  assert.equal(g.winner,7)
  assert.deepEqual(g.eliminated,[true,false,false,true])
})

for(const first of ['defense','build'])test('parallel structures can deploy '+first+' first while the other completed plan waits',()=>{
  const g=createGame({seed:4,ai:false}),p=g.players[0]
  const type={defense:'wall',build:'barracks'},other=first==='defense'?'build':'defense'
  issue(g,0,{kind:'build',type:type[first]})
  issue(g,0,{kind:'build',type:type[other]})
  run(g,1)
  assert.ok(Math.abs(p.defenseQueue[0].progress-1/DEFS.wall.time)<1e-9)
  assert.ok(Math.abs(p.buildQueue[0].progress-1/DEFS.barracks.time)<1e-9)
  run(g,8)
  assert.equal(p.defenseQueue[0].progress,1)
  assert.equal(p.buildQueue[0].progress,1)
  place(g,0,type[first])
  assert.equal(p[first+'Queue'].length,0)
  assert.deepEqual(p[other+'Queue'],[{id:2,type:type[other],progress:1}])
  place(g,0,type[other])
  assert.equal(p[other+'Queue'].length,0)
  assert.equal(p.stats.built,2)
})

test('canceling either building line refunds only that item and preserves the other line’s progress',()=>{
  const g=createGame({seed:4,ai:false,factions:['soviet','allies']}),p=g.players[0]
  for(const type of ['barracks','wall','power','wall'])issue(g,0,{kind:'build',type})
  run(g,1)
  for(const [queue,index] of [['defense',0],['build',1],['build',0],['defense',0]]){
    const active=p[queue+'Queue'],other=p[queue==='build'?'defenseQueue':'buildQueue']
    const saved=structuredClone(other),refund=defFor(g,0,active[index].type).cost,balance=p.money
    issue(g,0,{kind:'cancel',queue,index})
    assert.equal(p.money,balance+refund)
    assert.deepEqual(other,saved)
  }
  assert.equal(p.money,6000+p.stats.income)
  assert.equal(p.buildQueue.length+p.defenseQueue.length,0)
})

test('a deliberate teammate kill grants no experience or kill credit and provokes no friendly retaliation',()=>{
  const g=createGame({mode:'custom',seed:11,teams:[3,8,3]})
  const site=construct(g,2,'barracks',0)
  issue(g,2,{kind:'train',type:'rifle'})
  const original=new Set(g.entities.map(e=>e.id))
  const recruit=()=>g.entities.find(e=>e.owner===2&&e.type==='rifle'&&!original.has(e.id))
  until(g,recruit,'teammate trained a unit near our army')
  const victim=recruit(),gun=own(g,0,'tank'),hp=gun.hp
  const ids=[gun.id]
  assert.notEqual(command(g,0,{kind:'attack',ids,target:victim.id}),true)
  issue(g,0,{kind:'forceAttack',ids,target:victim.id})
  until(g,()=>victim.hp===0,'forced attack kills teammate unit')
  issue(g,0,{kind:'forceAttack',ids,target:site.id})
  until(g,()=>site.hp===0,'forced attack destroys teammate building')
  assert.equal(g.players[2].stats.lost,2)
  assert.equal(g.players[0].stats.destroyed,0)
  assert.equal(gun.kills??0,0)
  assert.equal(gun.rank,0)
  assert.equal(gun.hp,hp)
  assert.equal(g.winner,null)
})
