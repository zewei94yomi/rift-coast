import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame, step, command, canPlace, canSupport, defFor, sealsRefinery,
        spawn, updateBase, DROP_ZONE_RADIUS} from '../public/sim.js'

const wait=(g,seconds)=>{for(let i=0;i<seconds*20;i++)step(g)}
const own=(g,type)=>g.entities.find(e=>e.type===type&&e.owner===0)
const order=(g,kind,options)=>assert.equal(command(g,0,{kind,...options}),true)

function sealMine(){
  const g=createGame({seed:11,ai:false})
  const truck=own(g,'harvester'),plant=own(g,'refinery')
  order(g,'move',{ids:[truck.id],x:7.5,y:134.5})
  wait(g,5)
  order(g,'stop',{ids:[truck.id]})
  const walls=[]
  for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==2)continue
    const x=plant.x+dx,y=plant.y+dy
    assert.ok(canPlace(g,0,'wall',x,y))
    for(const view of [g,structuredClone(g)]){
      assert.equal(sealsRefinery(view,0,'wall',x,y),walls.length===15)
    }
    walls.push(spawn(g,0,'wall',x,y))
    updateBase(g)
  }
  truck.cargo=300
  truck.gems=120
  order(g,'harvest',{ids:[truck.id],x:plant.x,y:plant.y})
  wait(g,1)
  assert.equal(truck.unloadBlocked,true)
  assert.equal(g.players[0].stats.income,0)
  return {g,truck,walls}
}

test('a sealed refinery warns on its last open tile and resumes a mixed load after an opening',()=>{
  const {g,truck,walls}=sealMine()
  order(g,'sell',{ids:[walls[2].id]})
  wait(g,4)
  assert.equal(g.players[0].stats.income,420)
  assert.ok(!truck.unloadBlocked)
})

test('a loaded miner waiting for a dock automatically switches to a reachable refinery',()=>{
  const {g,truck}=sealMine()
  assert.ok(canPlace(g,0,'refinery',17.5,137.5))
  spawn(g,0,'refinery',17.5,137.5)
  updateBase(g)
  step(g)
  assert.equal(truck.goal.x,17.5)
  assert.ok(!truck.unloadBlocked)
  wait(g,5)
  assert.equal(g.players[0].stats.income,420)
})

test('control landing cooldown is local to the successful drop and permits flanking',()=>{
  const g=createGame({ai:false,control:true})
  const p=g.players[0],point={x:20.5,y:57.5}
  p.charge=100
  order(g,'drop',point)
  assert.equal(p.dropZone,undefined)
  wait(g,3)
  p.charge=100
  assert.match(canSupport(g,0,'drop',point.x,point.y),/空域/)
  assert.equal(canSupport(g,0,'drop',point.x-DROP_ZONE_RADIUS-1,point.y),true)
  assert.equal(canSupport(g,0,'barrage',point.x,point.y),true)
  assert.equal(canSupport({...g,control:null},0,'drop',point.x,point.y),true)
  assert.equal(g.players[1].dropZone,undefined)
  wait(g,35)
  assert.equal(canSupport(g,0,'drop',point.x,point.y),true)
})

test('anti-armour missiles, concentrated shell fire and siege guns keep distinct roles',()=>{
  const g=createGame({countries:['usa','ussr'],ai:false})
  const rocket=defFor(g,0,'rocket'),heavy=defFor(g,1,'rocket')
  assert.ok(rocket.vsArmor>heavy.vsArmor&&rocket.range>heavy.range&&heavy.splash>0)
  const gun=spawn(g,0,'arty',28.5,35.5),site=spawn(g,1,'power',38,35)
  const initial=site.hp
  order(g,'attack',{ids:[gun.id],target:site.id})
  step(g)
  assert.equal(initial-site.hp,Math.round(defFor(g,0,'arty').damage*1.55))
})

test('both fleet commanders budget shore-based aircraft and actually launch combat sorties',()=>{
  const g=createGame({mode:'custom',teams:[0,1],bots:['normal','normal'],countries:['usa','ussr'],seed:5,fleetStart:true})
  const owners=new Set()
  for(let tick=0;tick<12000&&g.winner===null&&owners.size<2;tick++){
    step(g)
    for(const e of g.events)if(e.kind==='shot'&&e.type==='fighter')owners.add(e.owner)
  }
  assert.deepEqual(owners,new Set([0,1]))
})

test('the first lightning pulse drains one grid only once and production resumes after recovery',()=>{
  const g=createGame({ai:false})
  const power=spawn(g,1,'power',26,28)
  spawn(g,1,'power',26,32)
  spawn(g,1,'factory',35.5,30.5)
  updateBase(g)
  const p=g.players[1],normal=p.power,job={id:1,type:'tank',progress:0}
  p.vehicleQueue.push(job)
  p.superCharge=80
  g.strikes.push({kind:'super',owner:0,x:31,y:30,time:.05})
  step(g)
  const progress=job.progress
  assert.equal(p.superCharge,45)
  assert.equal(p.power,normal-2*defFor(g,1,'power').power)
  wait(g,7)
  assert.ok(power.hp>0)
  assert.equal(job.progress,progress)
  assert.equal(p.superCharge,45)
  wait(g,1.5)
  assert.equal(p.power,normal)
  assert.ok(job.progress>progress)
})

test('the nuclear core and rim remain dangerous but a structure resists the outer blast better',()=>{
  const g=createGame({ai:false})
  const targets=[spawn(g,0,'hq',31,30),spawn(g,0,'hq',41,30),spawn(g,0,'hq',46,30),spawn(g,0,'hq',47,30)]
  g.strikes.push({kind:'super',owner:1,x:31,y:30,time:.05})
  const before=targets.map(e=>e.hp)
  step(g)
  const loss=targets.map((e,i)=>before[i]-e.hp)
  assert.equal(loss[0],1620)
  assert.ok(loss[1]>320&&loss[1]<500)
  assert.equal(loss[2],320)
  assert.equal(loss[3],0)
})
