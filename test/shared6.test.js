import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame, command, step, canPlace, canProduce, expansionSite, queueFor} from '../public/sim.js'
import {cornerPoint} from '../public/map.js'

const match=(options={})=>createGame({mode:'custom',teams:[3,1,1,3],seed:8,...options})
const issue=(g,owner,c)=>assert.equal(command(g,owner,c),true)
function until(g,condition){
  for(let i=0;i<600&&!condition();i++)step(g)
  assert.ok(condition())
}
function build(g,owner,type,x,y){
  issue(g,owner,{kind:'build',type})
  until(g,()=>g.players[owner][queueFor(type)+'Queue'][0]?.progress===1)
  issue(g,owner,{kind:'place',x,y})
  return g.entities.find(e=>e.type===type&&e.owner===owner&&e.x===x&&e.y===y)
}

test('allied human and AI builders may use one another’s bases and coasts, regardless of faction',()=>{
  for(const seed of [8,9,10]){
    const g=match({seed,bots:[null,null,'easy','normal']})
    for(const state of [g,structuredClone(g)])for(let i=0;i<4;i++){
      for(const [type,x,y] of [['barracks',20,107],['shipyard',16.5,94.5]]){
        const point=cornerPoint(state.size,state.corners[i],x,y)
        for(let owner=0;owner<4;owner++)
          assert.equal(canPlace(state,owner,type,point.x,point.y),state.teams[owner]===state.teams[i])
      }
    }
  }
})

test('a shared site is paid for, powered and controlled only by the commander who placed it',()=>{
  const g=match(),friend=g.players[3]
  const partnerLoad=friend.used
  const barracks=build(g,0,'barracks',100,107)
  assert.ok(barracks)
  assert.equal(g.players[0].stats.built,1)
  assert.equal(friend.stats.built,0)
  assert.equal(friend.used,partnerLoad)
  assert.equal(canProduce(g,0,'rifle'),true)
  assert.notEqual(canProduce(g,3,'rifle'),true)
  assert.notEqual(command(g,3,{kind:'sell',ids:[barracks.id]}),true)
  assert.equal(canPlace(g,3,'power',100,107),false)
  const port=build(g,0,'shipyard',103.5,94.5)
  assert.ok(port)
  assert.equal(canProduce(g,0,'destroyer'),true)
  assert.notEqual(canProduce(g,3,'destroyer'),true)
  assert.equal(canPlace(g,3,'shipyard',103.5,94.5),false)
})

test('allied buildings extend the zone until sold, whereas walls never extend it',()=>{
  const g=match()
  assert.equal(canPlace(g,3,'power',28,107),false)
  const post=build(g,0,'barracks',20,107)
  assert.equal(canPlace(g,3,'power',28,107),true)
  issue(g,0,{kind:'sell',ids:[post.id]})
  assert.equal(canPlace(g,3,'power',28,107),false)
  build(g,0,'wall',20.5,107.5)
  assert.equal(canPlace(g,3,'power',28,107),false)
})

test('an allied MCV extends the zone only after deployment and withdrawing removes its zone',()=>{
  const g=match()
  build(g,0,'barracks',20,107)
  build(g,0,'factory',16.5,110.5)
  issue(g,0,{kind:'train',type:'mcv'})
  const getTruck=()=>g.entities.find(e=>e.type==='mcv')
  until(g,getTruck)
  const truck=getTruck()
  issue(g,0,{kind:'move',ids:[truck.id],x:39.5,y:99.5})
  until(g,()=>truck.order!=='move')
  assert.ok(expansionSite(g,truck))
  const allowed=()=>canPlace(g,3,'power',35,99)
  assert.equal(allowed(),false)
  issue(g,0,{kind:'expand',ids:[truck.id]})
  assert.equal(allowed(),true)
  issue(g,0,{kind:'surrender'})
  assert.equal(g.winner,null)
  assert.equal(allowed(),false)
  assert.equal(canPlace(g,0,'power',100,107),false)
})
