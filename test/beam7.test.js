import test from 'node:test'
import assert from 'node:assert/strict'
import {DEFS,createGame,defFor,step,command,canProduce,canPlace,queueFor,maxHp} from '../public/sim.js'

const issue=(g,owner,order)=>assert.equal(command(g,owner,order),true,JSON.stringify(order))
const wait=(g,ticks)=>{for(let n=0;n<ticks;n++)step(g)}
const own=(g,i,type)=>g.entities.find(e=>e.owner===i&&e.type===type)
const events=(g,kind)=>g.events.filter(e=>e.kind===kind&&e.type==='beamTower')
const period=DEFS.beamTower.interval*20

// Keep the original entity IDs indexed, move the participants away from
// the starting battle groups and use the normal attack and order paths.
function range(count=1,faction='soviet',teammate=false){
  const g=createGame({seed:11,ai:false,factions:['allies',faction,'allies'],
    ...(teammate?{mode:'custom',teams:[0,1,0]}:{})})
  const towers=g.entities.filter(e=>e.owner===0&&e.type==='rifle').slice(0,count)
  if(teammate)towers[1]=own(g,2,'rifle')
  towers.forEach((t,i)=>Object.assign(t,{type:'beamTower',x:72.5-3*i,y:80.5,hp:DEFS.beamTower.hp}))
  const tank=own(g,1,'tank')
  Object.assign(tank,{x:80.5,y:80.5})
  issue(g,1,{kind:'stop',ids:[tank.id]})
  return {g,towers,tank}
}

for(const faction of ['allies','soviet']){
  test('a single tower destroys an ordinary '+faction+' tank on exactly shot five',()=>{
    const {g,tank}=range(1,faction)
    const hp=tank.hp
    for(let n=1;n<=5;n++){
      wait(g,n===1?1:period)
      assert.equal(events(g,'shot').length,1)
      assert.equal(events(g,'link').length,0)
      assert.equal(tank.hp,hp-n*hp/5)
    }
    assert.equal(g.players[0].stats.destroyed,1)
  })
}

for(const count of [2,3]){
  test(count+' powered towers pool into one discharge and share the full cooldown',()=>{
    const {g,tank,towers}=range(count)
    step(g)
    assert.equal(tank.hp,0)
    assert.equal(events(g,'shot').length,1)
    assert.deepEqual(events(g,'link').map(l=>l.source),towers.slice(1).map(t=>t.id))
    assert.ok(events(g,'link').every(l=>l.tx===towers[0].x&&l.ty===towers[0].y))
    // A new target and stop order cannot reset a supporter's recharge.
    const next=own(g,1,'scout')
    Object.assign(next,{x:towers.at(-1).x,y:towers[0].y+3})
    issue(g,1,{kind:'stop',ids:[next.id]})
    issue(g,0,{kind:'stop',ids:towers.map(t=>t.id)})
    const hp=next.hp
    wait(g,period-1)
    assert.equal(next.hp,hp)
    step(g)
    assert.equal(events(g,'link').length,count-1)
    assert.equal(next.hp,0)
  })
}

test('one beam kills one infantryman, without linking, jumping or splashing',()=>{
  const {g,tank}=range(2)
  const [heavy,other]=g.entities.filter(e=>e.type==='rifle'&&e.owner===1)
  Object.assign(heavy,{type:'heavy',x:79.5,y:80.5,rank:3})
  heavy.hp=maxHp(g,heavy)
  Object.assign(other,{x:80.5,y:81.5})
  const hp=other.hp
  step(g)
  assert.equal(heavy.hp,0)
  assert.equal(other.hp,hp)
  assert.equal(tank.hp,maxHp(g,tank))
  assert.equal(events(g,'link').length,0)
  assert.equal(events(g,'shot').length,1)
})

test('disabled, disconnected, or out-of-range towers cannot participate',()=>{
  for(const failure of ['disabled','unpowered','separated']){
    const {g,tank,towers}=range(2)
    const hp=tank.hp
    if(failure==='disabled')towers[1].disabledUntil=5
    if(failure==='unpowered')g.players[0].used=g.players[0].power+1
    if(failure==='separated')towers[1].x=towers[0].x-DEFS.beamTower.linkRange-1
    step(g)
    assert.equal(events(g,'link').length,0)
    assert.equal(tank.hp,failure==='unpowered'?hp:hp*.8)
  }
})

test('same-team towers can link, but a forced shot only involves selected guns',()=>{
  const {g,tank}=range(2,'soviet',true)
  step(g)
  assert.equal(tank.hp,0)
  assert.equal(events(g,'link')[0].owner,2)
  const {g:local,tank:foe,towers:guns}=range(2)
  foe.x+=30
  const friend=own(local,0,'tank'),hp=friend.hp
  Object.assign(friend,{x:76.5,y:80.5})
  issue(local,0,{kind:'forceAttack',ids:[guns[0].id],target:friend.id})
  step(local)
  assert.equal(events(local,'link').length,0)
  assert.equal(friend.hp,hp*.8)
  issue(local,0,{kind:'stop',ids:[guns[0].id]})
  wait(local,period)
  issue(local,0,{kind:'forceAttack',ids:guns.map(e=>e.id),target:friend.id})
  step(local)
  assert.equal(events(local,'link').length,1)
  assert.equal(friend.hp,0)
  assert.equal(local.players[0].stats.destroyed,0)
})

test('ally radar gates the tower, both factions place one-cell bunkers beside a wall',()=>{
  const g=createGame({seed:11,ai:false})
  assert.equal(queueFor('beamTower'),'defense')
  assert.match(canProduce(g,0,'beamTower'),/雷达/)
  assert.match(canProduce(g,1,'beamTower'),/其他阵营/)
  for(const i of [0,1]){
    assert.equal(defFor(g,i,'bunker').size,1)
    const q=own(g,i,'hq')
    const dir=i===0?1:-1
    const build=(type,dx,dy)=>{
      const x=q.x+dir*dx,y=q.y+dir*dy,queue=queueFor(type)
      assert.equal(canPlace(g,i,type,x,y),true,type)
      issue(g,i,{kind:'build',type})
      wait(g,300)
      issue(g,i,{kind:'place',queue,x,y})
    }
    build('barracks',0,4)
    build('bunker',3.5,.5)
    build('wall',4.5,.5)
  }
})
