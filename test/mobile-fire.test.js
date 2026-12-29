import test from 'node:test'
import assert from 'node:assert/strict'
import {createGame,command,step} from '../public/sim.js'

for (const kind of ['move','attackMove','patrol']) {
  test('tank fires from moving hull and keeps its '+kind+' order',()=>{
    const g=createGame({ai:null})
    const tank=g.entities.find(e=>e.owner===0&&e.type==='tank')
    const truck=g.entities.find(e=>e.owner===1&&e.type==='harvester')
    Object.assign(truck,{x:tank.x,y:tank.y-3})
    const before=truck.hp,at=tank.x
    assert.equal(command(g,1,{kind:'stop',ids:[truck.id]}),true)
    assert.equal(command(g,0,{kind,ids:[tank.id],x:at+8,y:tank.y}),true)
    const goal={...tank.goal}
    step(g)
    assert.equal(tank.moving,true)
    assert.notEqual(tank.turretAngle,tank.angle)
    assert.ok(truck.hp<before)
    assert.equal(tank.order,kind)
    assert.deepEqual(tank.goal,goal)
    for(let i=0;i<10;i++)step(g)
    assert.ok(tank.x>at+1,'drives forward even during reload')
  })
}
