import test from 'node:test'
import assert from 'node:assert/strict'
import {SIZE, createMap, createGame, command, step, visible, defFor, allied, side} from '../public/sim.js'

const start = (options = {}) => createGame({mode:'coop',ai:false,...options})
const get = (g,owner,type) => g.entities.find(e=>e.owner===owner && e.type===type)
const run = (g,seconds) => {
  for(let frame=0;frame<Math.round(seconds*20) && g.winner===null;frame++) step(g)
}
const at = (e,x,y) => Object.assign(e,{x,y})

test('both co-op bases can mine, build and reach the centre on each map',()=>{
  for (const seed of [1,2,3]) {
    const g=start({seed,relay:true,factions:['soviet','allies','soviet']})
    const terrain=createMap(seed)
    for(const e of g.entities){
      const d=defFor(g,e.owner,e.type)
      assert.equal(e.hp,d.hp)
      const r=d.size/2
      for(let i=e.x-r;i<e.x+r;i++) for(let j=e.y-r;j<e.y+r;j++)
        assert.ok(['road','sand','grass'].includes(terrain[i+SIZE*j]),'starting tile '+e.type)
    }
    for (const owner of [0,2]) {
      const id=get(g,owner,'tank').id
      assert.equal(command(g,owner,{kind:'move',ids:[id],x:36,y:36}),true)
      assert.equal(command(g,owner,{kind:'build',type:'barracks'}),true)
    }
    run(g,35)
    for (const owner of [0,2]) {
      const tank=get(g,owner,'tank')
      assert.ok(Math.hypot(tank.x-36,tank.y-36)<4)
      assert.ok(g.players[owner].stats.income>0)
      assert.equal(g.players[owner].buildQueue[0].progress,1)
    }
    assert.equal(g.beacon.owner,0)
    assert.equal(g.beacon.contested,false)
  }
})

test('co-op shares vision and capture without doubling the team clock',()=>{
  const g=start({control:true})
  assert.equal(side(2),0)
  assert.equal(allied(0,2),true)
  assert.equal(allied(2,1),false)
  assert.equal(visible(g,2,5,49),true)
  assert.equal(visible(g,0,33,61),true)
  assert.equal(visible(g,1,26,59),false)
  const a=get(g,0,'tank'),b=get(g,2,'tank')
  at(a,36.5,36.5);at(b,35.5,35.5)
  for(const e of [a,b])assert.equal(command(g,e.owner,{kind:'stop',ids:[e.id]}),true)
  for(const p of g.players) p.money=0
  for(const e of g.entities.filter(e=>e.type==='harvester')) command(g,e.owner,{kind:'stop',ids:[e.id]})
  run(g,15)
  assert.equal(g.beacon.owner,0)
  assert.equal(g.beacon.contested,false)
  assert.deepEqual(g.control.scores,[10,0])
  assert.equal(g.players[0].money,20)
  assert.equal(g.players[2].money,20)
  assert.equal(g.players[0].charge,g.players[2].charge)
  const c=get(g,1,'tank')
  at(c,36.5,35.5)
  step(g)
  assert.equal(g.beacon.contested,true)
})

test('allies cannot target, auto-fire or splash each other, but shared vision allows a support strike',()=>{
  const g=start({factions:['allies','allies','soviet']})
  const a=get(g,0,'tank'),b=get(g,2,'tank'),enemy=get(g,1,'harvester')
  at(a,26.5,65.5);at(b,26.5,66.5)
  for(const e of [a,b]) assert.equal(command(g,e.owner,{kind:'stop',ids:[e.id]}),true)
  assert.equal(command(g,2,{kind:'attack',ids:[b.id],target:a.id})===true,false)
  run(g,2)
  assert.equal(a.hp,defFor(g,0,'tank').hp)
  assert.equal(b.hp,defFor(g,2,'tank').hp)
  // Line up a Soviet splash hit next to the allied tank.
  at(enemy,25.5,65.5)
  enemy.disabledUntil=g.time+1 // Isolate friendly splash from the truck's new defensive gun.
  assert.equal(command(g,1,{kind:'stop',ids:[enemy.id]}),true)
  assert.equal(command(g,2,{kind:'attack',ids:[b.id],target:enemy.id}),true)
  assert.equal(command(g,0,{kind:'stop',ids:[a.id]}),true)
  step(g)
  assert.ok(enemy.hp<defFor(g,1,'harvester').hp)
  assert.ok(g.events.some(e=>e.kind==='shot' && e.source===b.id))
  assert.equal(a.hp,defFor(g,0,'tank').hp)
  g.players[2].charge=100
  const hq=get(g,0,'hq')
  assert.equal(command(g,2,{kind:'barrage',x:hq.x,y:hq.y}),true)
  run(g,4)
  assert.equal(hq.hp,defFor(g,0,'hq').hp)
  assert.equal(command(g,0,{kind:'stop',ids:[b.id]})===true,false)
})

test('one destroyed ally does not end the round, team victory is attributed to side 0',()=>{
  const g=start()
  const strike=owner=>{
    for(const e of g.entities) if (e.owner===owner) e.hp=e.type==='hq'?1:0
    const hq=get(g,owner,'hq')
    g.players[2].charge=100
    const tank=get(g,2,'tank')
    at(tank,hq.x+3.5,hq.y)
    if (owner===0) {
      const enemy=get(g,1,'tank')
      at(enemy,hq.x-3.5,hq.y)
      assert.equal(command(g,1,{kind:'attack',ids:[enemy.id],target:hq.id}),true)
    } else assert.equal(command(g,2,{kind:'attack',ids:[tank.id],target:hq.id}),true)
    step(g)
  }
  strike(0)
  assert.deepEqual(g.eliminated,[true,false,false])
  assert.equal(get(g,0,'hq'),undefined)
  assert.equal(g.winner,null)
  strike(1)
  assert.equal(g.winner,0)
})

test('computer in a co-op match acquires and attacks both human owners',()=>{
  const g=start({ai:'hard'})
  run(g,180)
  assert.ok(g.players[0].stats.lost>0)
  assert.ok(g.players[2].stats.lost>0)
  assert.equal(g.winner,1)
})
