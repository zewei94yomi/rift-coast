import assert from 'node:assert/strict'
import test from 'node:test'
import {COUNTRIES,countriesFor,resolveCountry,validCountry} from '../public/countries.js'
import {createGame,step,DEFS} from '../public/sim.js'

test('country defaults rotate within each army, invalid combinations never enter gameplay',()=>{
  const g=createGame({seed:11,mode:'custom',teams:[0,0,0,1,1,1,1,1,1]})
  assert.deepEqual(g.countries,['usa','ussr','france','libya','uk','iraq','korea','cuba','germany'])
  for(const country of ['iraq','constructor','none',['usa']]){
    assert.throws(()=>createGame({countries:[country],factions:['allies']}),RangeError)
  }
  const picks=['libya','uk','iraq']
  const coop=createGame({mode:'coop',seed:11,countries:picks})
  assert.deepEqual(coop.factions,['soviet','allies','soviet'])
  picks[1]='usa'
  assert.deepEqual(coop.countries,['libya','uk','iraq'])
})

test('random rolls every commander once within their own faction, leaving lobby choices intact', t=>{
  const factions=['soviet','allies','soviet','allies'], picks=['random','random','libya','random']
  const rng=t.mock.method(Math,'random',()=>.9999)
  for(const faction of ['allies','soviet']){
    assert.equal(validCountry('random',faction),false)
    const list=countriesFor(faction)
    assert.equal(resolveCountry('random',faction),list.at(-1))
    for(const [k,id] of list.entries()){
      rng.mock.mockImplementation(()=>(k+.5)/list.length)
      assert.equal(resolveCountry('random',faction),id)
    }
  }
  const options={mode:'custom',seed:11,teams:[0,0,1,1],bots:[null,'normal','hard','easy'],countries:picks,factions}
  rng.mock.mockImplementation(()=>.99999)
  const game=createGame(options)
  assert.deepEqual(game.countries,['cuba','germany','libya','germany'])
  rng.mock.mockImplementation(()=>0)
  const rematch=createGame(options)
  assert.deepEqual(rematch.countries,['ussr','usa','libya','usa'])
  rng.mock.restore()
  step(game)
  assert.deepEqual(game.countries,['cuba','germany','libya','germany'])
  assert.deepEqual(picks,['random','random','libya','random'])
})

// Ordinary starting credits, no instant technology and no staged units. Keep
// the human HQ alive to observe each AI's national technology after opening.
for(const [id,{special,troop=special}] of Object.entries(COUNTRIES))for(const seed of [5,11]){
  test(id+' AI fields its own specialty on '+(seed===5?'a naval map':'a land map'),()=>{
    const g=createGame({seed,ai:'normal',countries:['usa',id]})
    g.entities.find(e=>e.type==='hq'&&!e.owner).hp=1e8
    const built=new Set()
    let airborne=false
    for(let tick=0;tick<4600;tick++){
      step(g)
      if(tick%5!==0)continue
      if(g.strikes.some(s=>s.owner===1&&s.kind==='paradrop'))airborne=true
      for(const e of g.entities){
        if(e.owner!==1)continue
        if(DEFS[e.type].country)assert.ok(e.type===special||e.type===troop)
        built.add(e.type)
      }
      if(built.has(special)&&built.has(troop)&&(id!=='usa'||airborne))break
    }
    assert.ok(built.has(special))
    assert.ok(built.has(troop))
    assert.equal(DEFS[troop].kind,'unit')
    if(id==='france')assert.ok(built.has('siegeGun')&&built.has('grenadier'))
    assert.equal(airborne,id==='usa')
    assert.ok(g.players[1].stats.trained>1)
    assert.ok(built.has('factory')&&built.has('radar'))
    if(seed===5)assert.ok(built.has('shipyard'))
  })
}

for(const [id,event] of [['germany','shot'],['cuba','detonation']]){
  for(const seed of [5,11])test(id+' AI sends its specialist into combat on battlefield '+seed,()=>{
    const g=createGame({seed,ai:'normal',countries:['usa',id]})
    for(const e of g.entities)if(!e.owner&&DEFS[e.type].kind==='building')e.hp=1e8
    const type=COUNTRIES[id].special
    for(let tick=0;tick<20*360;tick++){
      step(g)
      if(g.events.some(e=>e.owner===1&&e.type===type&&e.kind===event))return
    }
    assert.fail('The AI kept its '+type+' at home')
  })
}
