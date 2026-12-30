import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,step,command,saveSimulation,resumeSimulation} from '../public/sim.js'

test('gold and gem loads take eight seconds on site across step sizes, factions and a checkpoint',()=>{
  for(const dt of [.01,.04,.05,.08,.125])for(const kind of ['gold','gem']){
    const g=createGame({seed:3,ai:false})
    const truck=g.entities.find(e=>e.type==='harvester'&&e.owner===Number(kind==='gem'))
    const ore=g.ores.find(o=>o.kind===kind&&o.amount>=300)
    const start=ore.amount
    for(const e of g.entities)if(e.type==='harvester')command(g,e.owner,{kind:'stop',ids:[e.id]})
    Object.assign(truck,{x:ore.x,y:ore.y})
    assert.equal(command(g,truck.owner,{kind:'harvest',ids:[truck.id],x:ore.x,y:ore.y}),true)
    for(let n=0;n<4/dt;n++)step(g,dt)
    assert.equal(truck.cargo,150)
    assert.equal(ore.amount,start-150)
    step(g,dt)
    const saved=resumeSimulation(structuredClone(saveSimulation(g)))
    for(let n=1;n<4/dt-1;n++){
      step(g,dt)
      step(saved,dt)
    }
    assert.ok(truck.cargo<300)
    step(g,dt)
    step(saved,dt)
    assert.equal(truck.cargo,300)
    assert.equal(ore.amount,start-300)
    assert.equal(truck.gems,kind==='gem'?300:0)
    assert.equal(g.players[truck.owner].stats.income,0)
    assert.deepEqual(saved,g)
  }
})

test('normal commanders keep early defenses but stage paid research, aircraft and both superweapon sites even on high funds',()=>{
  for(const options of [
    {seed:3,ai:'normal'},
    {seed:11,mode:'custom',teams:[0,1],bots:[null,'normal'],countries:['ussr','usa']}
  ]){
    const g=createGame({...options,startFunds:'high'})
    const p=g.players[1],starts={}
    g.entities.find(e=>e.owner===0&&e.type==='hq').hp=1e8
    for(let tick=0;tick<20*500&&!starts.phaseLab;tick++){
      step(g)
      for(const job of [...p.buildQueue,...p.defenseQueue])starts[job.type]??=Math.floor(g.time)
      assert.ok(p.money>=0)
    }
    assert.ok(starts.barracks<10&&starts.factory<30&&starts.turret<60)
    const gates={radar:150,lab:200,airfield:184,superweapon:265,phaseLab:310}
    for(const [type,earliest] of Object.entries(gates))assert.ok(starts[type]>=earliest,type+' started at '+starts[type])
  }
})

test('easy and hard retain distinct radar development times',()=>{
  for(const [ai,earliest] of [['easy',205],['hard',56]]){
    const g=createGame({seed:3,ai,startFunds:'high'})
    g.entities.find(e=>e.owner===0&&e.type==='hq').hp=1e8
    for(let i=0;i<20*(earliest+8)&&!g.players[1].buildQueue.some(j=>j.type==='radar');i++)step(g)
    assert.ok(g.time>=earliest&&g.players[1].buildQueue.some(j=>j.type==='radar'))
  }
})
