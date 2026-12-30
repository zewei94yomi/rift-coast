import test from 'node:test'
import assert from 'node:assert/strict'
import {allied, canSupport, command, createGame, createMap, side, spottedBy, step, visible} from '../public/sim.js'

const match=(params={})=>createGame({mode:'custom',seed:8,teams:[3,2,2,3],...params})
const get=(g,owner,type)=>g.entities.find(e=>e.owner===owner && e.type===type)
const advance=(g,seconds)=>{
  for(let i=0;i<seconds*20 && g.winner===null;i++)step(g)
}
const issue=(g,owner,c)=>assert.equal(command(g,owner,c),true)
const stopAt=(g,owner,type,x,y)=>{
  const e=Object.assign(get(g,owner,type),{x,y})
  issue(g,owner,{kind:'stop',ids:[e.id]})
  return e
}

test('team IDs are independent from seats, factions, vision and direct command authority',()=>{
  const g=match({factions:Array(4).fill('allies'),fleetStart:true})
  assert.deepEqual(g.bots,[null,null,null,null])
  for(const state of [g,structuredClone(g)])for(let i=0;i<4;i++){
    assert.equal(side(i,state),g.teams[i])
    for(let j=0;j<4;j++){
      const friend=g.teams[i]===g.teams[j]
      const hq=get(g,j,'hq')
      assert.equal(allied(i,j,state),friend)
      assert.equal(visible(state,i,hq.x,hq.y),friend)
      assert.equal(spottedBy(state,i,get(g,j,'submarine')),friend)
    }
  }
  const partner=get(g,3,'tank')
  assert.notEqual(command(g,0,{kind:'stop',ids:[partner.id]}),true)
  assert.notEqual(command(g,0,{kind:'attack',ids:[get(g,0,'tank').id],target:partner.id}),true)
  assert.notEqual(command(g,0,{kind:'load',ids:[get(g,0,'tank').id],target:get(g,3,'transport').id}),true)
  const enemy=stopAt(g,2,'tank',partner.x+1,partner.y)
  g.players[0].charge=100
  const hp=partner.hp
  enemy.hp=1
  // Isolate the barrage: direct return fire and promotions also change HP.
  for(const e of g.entities)e.disabledUntil=5
  issue(g,0,{kind:'barrage',x:partner.x,y:partner.y})
  advance(g,4)
  assert.equal(enemy.hp,0)
  assert.equal(partner.hp,hp)
  assert.equal(g.players[0].stats.destroyed,1)
  assert.ok(g.players.every(p=>p.stats.built===0 && !p.buildQueue.length))
})

test('the third and fourth team IDs capture, share income and contest a single relay clock',()=>{
  const g=match({control:true})
  for (let owner=0;owner<4;owner++)issue(g,owner,{kind:'stop',ids:[get(g,owner,'harvester').id]})
  stopAt(g,3,'tank',60.5,60.5)
  stopAt(g,0,'tank',59.5,60.5)
  advance(g,5)
  assert.equal(g.events.find(e=>e.kind==='capture').owner,3)
  advance(g,10)
  assert.equal(g.beacon.owner,3)
  assert.deepEqual(g.control.scores,[0,0,0,10])
  assert.deepEqual(g.players.map(p=>p.money),[6020,6000,6000,6020])
  stopAt(g,1,'tank',61.5,59.5)
  advance(g,1)
  assert.equal(g.beacon.contested,true)
  assert.deepEqual(g.control.scores,[0,0,0,10])
  issue(g,0,{kind:'surrender'})
  assert.equal(g.beacon.owner,3)
  issue(g,3,{kind:'surrender'})
  assert.equal(g.winner,2)
})

test('withdrawal removes only one army and its pending support, free-for-all lasts until one team remains',()=>{
  const g=match({teams:[3,2,0,1]})
  const hq=get(g,1,'hq')
  g.players[1].charge=100
  issue(g,1,{kind:'drop',x:hq.x+4,y:hq.y})
  issue(g,1,{kind:'build',type:'barracks'})
  issue(g,1,{kind:'surrender'})
  assert.deepEqual(g.eliminated,[false,true,false,false])
  assert.equal(g.winner,null)
  assert.equal(g.strikes.length,0)
  assert.notEqual(canSupport(g,1,'drop',hq.x,hq.y),true)
  assert.notEqual(command(g,1,{kind:'surrender'}),true)
  advance(g,5)
  assert.equal(g.entities.some(e=>e.owner===1),false)
  issue(g,2,{kind:'surrender'})
  assert.equal(g.winner,null)
  issue(g,3,{kind:'surrender'})
  assert.equal(g.winner,3)
})

test('a teammate can fight on after losing a base and simultaneous eliminations are a draw',()=>{
  const g=match()
  const defeat=(owner,attacker)=>{
    const hq=get(g,owner,'hq')
    for(const e of g.entities)if(e.owner===owner && e.type!=='tank')e.hp=e===hq?1:0
    const tank=stopAt(g,attacker,'tank',hq.x+3.5,hq.y)
    issue(g,attacker,{kind:'attack',ids:[tank.id],target:hq.id})
  }
  defeat(0,1); defeat(2,3); step(g)
  assert.equal(g.winner,null)
  assert.deepEqual(g.eliminated,[true,false,true,false])
  // Let both turrets complete the previous salvo and reload.
  advance(g,4)
  defeat(1,3); defeat(3,1); step(g)
  assert.equal(g.winner,-1)
})

test('cooperative fleet start gives each guest an independent navigable harbour on earlier large maps',()=>{
  for(const seed of [5,6,7]){
    const g=createGame({mode:'coop',seed,ai:false,fleetStart:true}),map=createMap(seed)
    for(let owner=0;owner<3;owner++){
      for(const type of ['shipyard','carrier','destroyer','submarine','transport']){
        const ship=get(g,owner,type)
        assert.equal(map[Math.floor(ship.x)+Math.floor(ship.y)*g.size],'water')
      }
      issue(g,owner,{kind:'train',type:'transport'})
    }
    advance(g,10)
    assert.ok(g.players.every(p=>p.stats.trained===1))
  }
})

for (const seed of [8,9,10])test('map '+seed+': two allied AIs independently train and operate fleets against two idle commanders',()=>{
  const g=match({seed,teams:[2,2,3,3],fleetStart:true,bots:[null,null,'normal','normal']})
  const ships=[2,3].map(i=>get(g,i,'carrier'))
  advance(g,72)
  for (const e of ships)assert.equal(e.order,'guard')
  assert.equal(g.players[0].stats.lost+g.players[1].stats.lost,0)
  // Even fleet openings must save the full cost; allies keep separate balances.
  assert.deepEqual(g.players.slice(2).map(p=>p.charge),[44,44])
  let firstSupport=false
  const landed=new Set(),torpedoes=new Set(),strikes=new Set()
  for (let frame=0;frame<20*230 && g.winner===null;frame++) {
    step(g)
    if(!firstSupport&&g.strikes.some(a=>a.owner>=2&&a.kind!=='super')){
      assert.ok(g.time>=120)
      const before=Math.min(100,20+g.time/3)
      assert.equal(g.players.slice(2).filter(p=>p.charge<before-1).length,1)
      firstSupport=true
    }
    if (frame%5)continue
    for(const e of g.events){
      if(!g.bots[e.owner])continue
      if(e.kind==='unloaded')landed.add(e.owner)
      if(e.kind==='shot' && e.type==='submarine')torpedoes.add(e.owner)
      if(e.kind==='bomb')strikes.add(e.owner)
    }
  }
  assert.ok(firstSupport)
  for (const p of g.players.slice(2))assert.ok(p.stats.built>4 && p.stats.trained>5)
  assert.ok(landed.size>=1 && torpedoes.size>=1 && strikes.size>=1)
  assert.equal(g.winner,3)
  assert.deepEqual(g.eliminated,[true,true,false,false])
})

test('different difficulty settings can coexist on a human team and opposing AI teams',()=>{
  const g=match({teams:[2,1,2,3],bots:[null,'easy','hard','normal'],fleetStart:true})
  const home=g.teams.map((_,i)=>get(g,i,'carrier')).map(({x,y})=>({x,y}))
  advance(g,28)
  assert.ok(g.players.slice(1).every(p=>p.stats.built>0))
  assert.equal(g.players[0].stats.trained,0)
  for(let i=0;i<4;i++){
    const c=get(g,i,'carrier')
    assert.equal(Math.hypot(c.x-home[i].x,c.y-home[i].y)>8,i===2)
  }
})
