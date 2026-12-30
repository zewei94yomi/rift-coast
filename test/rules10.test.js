import test from 'node:test'
import assert from 'node:assert/strict'
import {canPlace,canProduce,canSupport,command,createGame,defFor,maxHp,radarOnline,sightFor,spawn,spottedBy,step,updateBase,visible} from '../public/sim.js'

const run=(g,n)=>{for(let i=0;i<n;i++)step(g)}
const stop=(g,e)=>assert.equal(command(g,e.owner,{kind:'stop',ids:[e.id]}),true)

test('superweapon restrictions cover solo, team and fleet games, including untrusted client orders',()=>{
  assert.throws(()=>createGame({superWeapons:0}),/超级武器/)
  assert.equal(createGame().superWeapons,true)
  for(const options of [{ai:false},{control:true},{mode:'coop'},{seed:8,mode:'custom',teams:[0,0,1,1],fleetStart:true}]){
    const g=createGame({...options,superWeapons:false})
    for(let owner=0;owner<g.players.length;owner++){
      const p=g.players[owner],prev=p.money
      const view=structuredClone(g)
      assert.equal(view.superWeapons,false)
      assert.match(canProduce(view,owner,'superweapon'),/已关闭/)
      assert.equal(canPlace(view,owner,'superweapon',18.5,58.5),false)
      assert.match(command(g,owner,{kind:'build',type:'superweapon'}),/已关闭/)
      assert.equal(p.money,prev)
      assert.equal(p.defenseQueue.length,0)
      spawn(g,owner,'superweapon',18.5,25.5)
      p.superCharge=100
      assert.match(canSupport(g,owner,'super',12,12),/已关闭/)
      assert.match(command(g,owner,{kind:'super',x:12,y:12}),/已关闭/)
      assert.equal(g.strikes.length,0)
      p.superCharge=0
    }
    step(g)
    assert.ok(g.players.every(p=>p.superCharge===0))
  }
})

test('no-super AI skips the weapon, continues expansion and builds a navy',()=>{
  const g=createGame({seed:4,ai:'normal',superWeapons:false})
  g.entities.find(e=>e.owner===0&&e.type==='hq').hp=1e8
  const built=new Set()
  for(let i=0;i<20*600;i++){
    step(g)
    if(i%10)continue
    for(const e of g.entities)if(e.owner===1)built.add(e.type)
    assert.ok(!g.strikes.some(e=>e.kind==='super'))
    assert.ok(!g.players[1].defenseQueue.some(job=>job.type==='superweapon'))
    assert.equal(g.players[1].superCharge,0)
  }
  assert.equal(built.has('superweapon'),false)
  assert.ok(built.has('lab')&&built.has('depot')&&built.has('destroyer'))
  assert.ok(g.entities.filter(e=>e.owner===1&&e.type==='hq').length>=2)
})

test('latecomers take only the remaining lightning strikes and cannot extend the stun deadline',()=>{
  const g=createGame({ai:false})
  const x=36,y=36
  const safe=spawn(g,1,'hq',x-4,y),late=spawn(g,1,'hq',x+12,y)
  const initial=maxHp(g,safe)
  g.strikes.push({kind:'super',x,y,owner:0,time:.05})
  step(g)
  assert.equal(safe.hp,initial-495)
  assert.equal(late.hp,initial)
  safe.x-=7
  late.x=x
  run(g,36)
  assert.equal(safe.hp,initial-495)
  assert.equal(late.hp,initial-450)
  assert.equal(safe.disabledUntil,late.disabledUntil)
  assert.equal(safe.disabledUntil,8.05)
})

for(const faction of ['soviet','allies']){
  test(faction+' online radar shares terrain memory but never tracks unseen enemies',()=>{
    const g=createGame({mode:'custom',teams:[1,1,3],seed:8,factions:[faction,faction]})
    const enemy=g.entities.find(e=>e.owner===2&&e.type==='tank')
    assert.equal(radarOnline(g,1),false)
    const site=spawn(g,0,'radar',24,38)
    updateBase(g)
    assert.equal(radarOnline(g,0),true)
    assert.equal(radarOnline(structuredClone(g),1),true)
    assert.equal(radarOnline(g,2),false)
    assert.equal(visible(g,1,enemy.x,enemy.y),false)
    assert.equal(spottedBy(g,1,enemy),false)
    const radius=defFor(g,0,'radar').sight
    assert.equal(visible(g,1,site.x+radius,38),true)
    site.disabledUntil=1
    assert.equal(radarOnline(g,0),false)
    assert.equal(sightFor(g,site),5)
    run(g,21)
    assert.equal(radarOnline(g,0),true)
    const generator=g.entities.find(e=>e.owner===0&&e.type==='power')
    generator.hp=0
    updateBase(g)
    assert.equal(radarOnline(g,1),false)
    assert.equal(sightFor(g,site),5)
    generator.hp=maxHp(g,generator)
    updateBase(g)
    assert.equal(radarOnline(g,1),true)
    site.hp=0
    assert.equal(radarOnline(g,1),false)
  })

  test(faction+' cost-matched AT and AA counters retain their roles',()=>{
    const inspect=(a,n,b,m,d)=>{
      const g=createGame({ai:false,seed:11,factions:[faction,faction]})
      function squad(owner,type,count,x){
        return Array.from({length:count},(_,i)=>{
          const e=spawn(g,owner,type,x,80.5+(i-(count-1)/2)*1.8)
          stop(g,e)
          return e
        })
      }
      const one=squad(0,a,n,80.5-d),two=squad(1,b,m,80.5)
      run(g,400)
      return [one.some(e=>e.hp>0),two.some(e=>e.hp>0)]
    }
    assert.deepEqual(inspect('tank',1,'aa',1,4),[true,false])
    assert.deepEqual(inspect('aa',1,'heli',1,5),[true,false])
    assert.deepEqual(inspect('aa',2,'fighter',1,5),[true,false])
    assert.deepEqual(inspect('rocket',4,'tank',1,4),[true,false])
    assert.deepEqual(inspect('rifle',2,'rocket',1,3),[true,false])
    assert.deepEqual(inspect('scout',1,'rifle',3,3.5),[true,false])
  })

  test(faction+' repair measurement uses inclusive Euclidean radius and own faction settings',()=>{
    const g=createGame({mode:'custom',seed:11,teams:[0,0,1],factions:[faction]})
    const site=spawn(g,0,'depot',80,80),d=defFor(g,0,'depot')
    assert.equal(d.repairRadius,faction==='allies'?6:5)
    const units=[
      spawn(g,0,'tank',80+d.repairRadius,80),
      spawn(g,1,'heli',80-d.repairRadius,80),
      spawn(g,0,'tank',80,80+d.repairRadius+.01),
      spawn(g,1,'rifle',80,78)
    ]
    for(const e of units){e.hp=30;stop(g,e)}
    updateBase(g)
    step(g)
    assert.deepEqual(units.map(e=>e.hp),[30+d.heal,30+d.heal,30,30])
  })
}

test('a stale cancel cannot remove the wrong item, even with adjacent identical units',()=>{
  const g=createGame({ai:false})
  spawn(g,0,'factory',21.5,57.5)
  const p=g.players[0]
  for(const type of ['scout','tank','tank'])assert.equal(command(g,0,{kind:'train',type}),true)
  const [first,middle,last]=structuredClone(p.vehicleQueue)
  run(g,101)
  assert.deepEqual(p.vehicleQueue.map(e=>e.id),[middle.id,last.id])
  const cancel=itemId=>command(g,0,{kind:'cancel',queue:'vehicle',index:1,itemId})
  const balance=p.money
  assert.notEqual(cancel(first.id),true)
  assert.equal(cancel(middle.id),true)
  assert.notEqual(cancel(middle.id),true)
  assert.equal(p.money,balance+defFor(g,0,'tank').cost)
  assert.deepEqual(p.vehicleQueue.map(e=>e.id),[last.id])
})
