import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,createMap,command,step,DEFS} from '../public/sim.js'

// Keep the human HQ, dock and a moored ship alive so the match lasts long
// enough for air operations. The AI gets its normal resources and fog rules.
for (const seed of [1,2,4,5,6,7]) {
  const faction=seed%2 ? 'allies' : 'soviet'
  test('AI lands armour and infantry, launches torpedoes and bombs from a carrier on map '+seed,()=>{
    const g=createGame({seed,ai:'normal',factions:['allies',faction]})
    const terrain=createMap(seed)
    const human=type=>g.entities.find(e=>e.owner===0 && e.type===type)
    const issue=c=>assert.equal(command(g,0,c),true)
    human('hq').hp=1e8
    issue({kind:'build',type:'shipyard'})
    while(g.time<15 && g.players[0].buildQueue[0].progress<1)step(g)
    const port=seed===1 ? {x:19.5,y:43.5} : {x:16.5,y:g.size-25.5}
    issue({kind:'place',...port})
    human('shipyard').hp=1e8
    issue({kind:'train',type:'transport'})
    while(g.time<25 && !human('transport'))step(g)
    const target=human('transport')
    target.hp=1e8
    issue({kind:'stop',ids:[target.id]})

    const carried=new Set(), landed=new Set(), actions=new Set()
    for (let tick=0;tick<20*480 && actions.size<5;tick++) {
      step(g)
      if (tick%4) continue
      for (const e of g.entities) {
        if (e.owner!==1) continue
        if (e.type==='transport' && terrain[Math.floor(e.x)+g.size*Math.floor(e.y)]==='water') {
          for(const id of e.cargoIds)carried.add(id)
        }
        if (e.landedAt && carried.has(e.id) && e.y>g.size*.6) {
          landed.add(e.id)
          if (e.type==='tank')actions.add('tank')
          if (DEFS[e.type].infantry)actions.add('infantry')
        }
      }
      for (const e of g.events) {
        if (e.owner!==1) continue
        if (e.kind==='shot' && e.type==='submarine' && ['transport','shipyard'].includes(e.targetType))actions.add('torpedo')
        if (e.kind==='shot' && landed.has(e.source))actions.add('assault')
        if (e.kind==='bomb' && e.type==='carrier')actions.add('strike')
      }
    }
    assert.deepEqual(actions,new Set(['infantry','tank','assault','torpedo','strike']))
  })
}
