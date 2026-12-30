import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,spawn,step,updateBase,defFor,productionSite,productionRate,queueFor,saveSimulation,resumeSimulation} from '../public/sim.js'

const ok=(g,kind,args)=>assert.equal(command(g,0,{kind,...args}),true,kind)
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function fixture(type){
  const g=createGame({seed:1,ai:false})
  const sites=type==='shipyard'?[[2.5,33.5],[17.5,41.5]]:type==='barracks'?[[1,48],[16,59]]:[[1.5,48.5],[16.5,59.5]]
  for(const [x,y] of sites)spawn(g,0,type,x,y)
  spawn(g,0,'power',11,64)
  spawn(g,0,'power',20,66)
  if(type==='airfield')spawn(g,0,'lab',9.5,66.5)
  updateBase(g)
  return g
}
const own=(g,type)=>g.entities.filter(e=>!e.owner&&e.type===type)
for(const [type,unit] of Object.entries({factory:'tank',airfield:'fighter',barracks:'rifle',shipyard:'cutter'})){
  test(type+' changes its live exit without losing progress, speed or funds on reload',()=>{
    const g=fixture(type)
    const [a,b]=own(g,type),p=g.players[0]
    assert.equal(productionSite(g,0,type),a)
    assert.equal(productionRate(g,0,unit),1.5)
    ok(g,'train',{type:unit})
    step(g)
    const line=queueFor(unit)+'Queue'
    const paid=p.money,progress=p[line][0].progress
    assert.ok(progress>0&&progress<1)
    ok(g,'primary',{ids:[b.id]})
    const game=resumeSimulation(structuredClone(saveSimulation(g)))
    assert.equal(productionSite(game,0,type).id,b.id)
    assert.equal(game.players[0].money,paid)
    assert.equal(game.players[0][line][0].progress,progress)
    assert.equal(productionRate(game,0,unit),1.5)
    const n=own(game,unit).length
    for(let i=0;i<300&&own(game,unit).length===n;i++)step(game)
    assert.equal(own(game,unit).length,n+1)
    const trained=own(game,unit).at(-1)
    assert.ok(dist(b,trained)<5&&dist(a,trained)>10)
  })
}

test('factory and barracks keep independent rally points; brownout recovery, sale and destruction reassign exits',()=>{
  const g=fixture('factory'),[a,b]=own(g,'factory')
  const c=spawn(g,0,'barracks',4,60),d=spawn(g,0,'barracks',13,47)
  updateBase(g)
  for(const site of [d,b])ok(g,'primary',{ids:[site.id]})
  assert.equal(productionSite(g,0,c.type),d)
  ok(g,'rally',{ids:[b.id],x:21.5,y:52.5})
  ok(g,'train',{type:'tank'})
  g.players[0].vehicleQueue[0].progress=1
  step(g)
  assert.equal(own(g,'tank').at(-1).order,'move')
  b.disabledUntil=g.time+.2
  assert.equal(productionSite(g,0,b.type),a)
  for(let i=0;i<6;i++)step(g)
  assert.equal(productionSite(g,0,b.type),b)
  const p=g.players[0],money=p.money
  ok(g,'sell',{ids:[b.id]})
  assert.equal(p.money,money+defFor(g,0,'factory').cost/2)
  assert.equal(productionSite(g,0,'factory'),a)
  assert.equal(p.primary.factory,undefined)
  d.hp=0
  step(g)
  assert.equal(productionSite(g,0,'barracks'),c)
  assert.notEqual(command(g,0,{kind:'primary',ids:[a.id,c.id]}),true)
  assert.notEqual(command(g,0,{kind:'primary',ids:[g.entities.find(e=>e.owner===1).id]}),true)
  assert.notEqual(command(g,0,{kind:'primary',ids:[own(g,'power')[0].id]}),true)
})
