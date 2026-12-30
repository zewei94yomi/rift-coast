import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame, createMap, DEFS, saveSimulation, resumeSimulation, step} from '../public/sim.js'
import {maxPlayers, supportsFleet, blocksGround, BATTLEFIELDS} from '../public/map.js'
import {compatibleSave, rematchOptions} from '../public/checkpoint.js'

const tiers=['low','medium','high']
const count=(g,i,match)=>g.entities.filter(e=>e.owner===i&&match(e)).length
function verify(g,startFunds,startForces){
  const f=tiers.indexOf(startForces)
  assert.equal(g.startFunds,startFunds)
  assert.equal(g.startForces,startForces)
  for(const [i,p] of g.players.entries()){
    assert.equal(p.money,[3000,6000,12000][tiers.indexOf(startFunds)])
    // In the legacy two-against-one mode both shores have two detachments.
    const detachments=g.mode==='coop'&&g.size<120&&i===1?2:1
    assert.equal(count(g,i,e=>e.type==='harvester'),detachments)
    assert.equal(count(g,i,e=>DEFS[e.type].kind==='unit'&&!DEFS[e.type].naval&&e.type!=='harvester'),[3,6,12][f]*detachments)
    assert.equal(count(g,i,e=>DEFS[e.type].naval),g.fleetStart?[2,4,6][f]:0)
    assert.equal(count(g,i,e=>e.type==='shipyard'),g.fleetStart?1:0)
    assert.equal(count(g,i,e=>e.type==='carrier'),g.fleetStart&&f>0?1:0)
  }
}

test('budget and force tiers are independent and apply to humans and AI equally',()=>{
  for(const startFunds of tiers)for(const startForces of tiers){
    for(const settings of [{seed:11,mode:'custom',teams:[0,0,1,1],bots:[null,'hard','easy','normal']},
      {seed:1,control:true},{mode:'coop',seed:5,fleetStart:true},{seed:4}]){
      verify(createGame({...settings,startFunds,startForces}),startFunds,startForces)
    }
  }
  assert.deepEqual(createGame(),createGame({startFunds:'medium',startForces:'medium'}))
  for(const value of [null,1,{},['high'],'toString','custom'])for(const key of ['startFunds','startForces']){
    assert.throws(()=>createGame({[key]:value}),/开局/)
  }
})

test('the largest starting army and fleet occupy unique, valid cells on all skirmish maps',()=>{
  for(let seed=1;seed<=BATTLEFIELDS.length;seed++){
    const teams=Array.from({length:maxPlayers(seed)},(_,i)=>i)
    for(const setup of [{mode:'custom',teams},{mode:'coop',ai:false}]){
      const g=createGame({...setup,seed,startForces:'high',fleetStart:true})
      assert.equal(!!g.fleetStart,supportsFleet(seed))
      verify(g,'medium','high')
      const chart=createMap(seed),occupied=new Set()
      for(const e of g.entities){
        const d=DEFS[e.type],r=d.kind==='building'?d.size/2:.5
        for(let x=e.x-r;x<e.x+r;x++)for(let y=e.y-r;y<e.y+r;y++){
          const i=x+g.size*y,label=seed+' '+e.owner+' '+e.type+' ('+x+', '+y+')'
          assert.ok(!occupied.has(i),label)
          occupied.add(i)
          assert.ok(d.naval||e.type==='shipyard'?chart[i]==='water':!blocksGround(chart[i]),label)
        }
      }
      for(let n=0;n<450&&!g.players.every(p=>p.stats.income>0);n++)step(g)
      assert.ok(g.players.every(p=>p.stats.income>0),'harvesters can unload on map '+seed)
    }
  }
})

test('save, resume, and rematch preserve opening rules and support legacy settings',()=>{
  const options={startFunds:'high',startForces:'low',fleetStart:true,seed:8}
  for(const copy of [false,true]){
    const game=createGame(options)
    if(copy)game.opening=options
    const saved=structuredClone(saveSimulation(game))
    const restored=resumeSimulation(saved)
    verify(restored,'high','low')
    restored.players[0].money=270
    const next=createGame(rematchOptions(restored))
    verify(next,'high','low')
    assert.equal(next.fleetStart,true)
  }
  const old=createGame()
  delete old.startFunds
  delete old.startForces
  assert.ok(compatibleSave('18.1'))
  verify(createGame(rematchOptions(old)),'medium','medium')
})
