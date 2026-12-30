import {operateWatch} from './watch-driver.js'
import {watches,outposts,assignments,routeBrief,closingWire} from '../public/last-watch.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import {crossroads} from '../public/crossroads.js'
import {requisitions,forwardTeams,fieldTeams,operationBrief,callReserves,selectRoute,createMission,missionPlans,updateMission} from '../public/missions.js'
import {BATTLEFIELDS,campaignMap,createMap,sizeFor,createOreFields,blocksGround} from '../public/map.js'
import {bridgeSpans,terrainTarget} from '../public/demolition.js'
import {canProduce,command,DEFS,spawn,step,occupiedSeats,inSensorRange,visible,relocationSite} from '../public/sim.js'

function advance(g,seconds){
  for(let n=0;n<Math.round(seconds*20)&&g.winner===null;n++){
    step(g)
    updateMission(g,.05)
  }
}

const stayAtHQ=new WeakMap()
const army=g=>g.entities.filter(e=>{
  if(e.id>=stayAtHQ.get(g))return false
  const d=DEFS[e.type]
  return e.owner===0&&d.kind==='unit'&&!d.utility&&!d.naval&&!d.flying
})
function send(g,units,point,kind='attackMove'){
  assert.ok(units.length)
  assert.equal(command(g,0,{kind,ids:units.map(e=>e.id),x:point.x,y:point.y}),true)
}

function orderBranch(g,m){
  const op=m.operation,path=crossroads[m.id].paths[m.route]
  // With the extra easy-mode platoon, leave the rescued soldiers on
  // their route to the pier. Smaller columns need them in the fight.
  const troops=army(g).filter(e=>m.difficulty!=='easy'||!m.returning?.includes(e.id))
  if(!troops.length)return
  if(path.kind==='twin'){
    for(let i=0;i<2;i++){
      const team=troops.filter((_,j)=>j%2===i)
      if(team.length)send(g,team,op.sites[i])
    }
  }else if(path.kind==='intercept'){
    const truck=g.entities.find(e=>e.id===op.truck)
    if(truck&&m.id==='stalingrad')send(g,troops,{x:99,y:89})
    else if(!truck&&m.id==='ardennes'){
      send(g,troops.slice(0,6),m.marker)
      send(g,troops.slice(6),{x:29,y:125})
    }else send(g,troops,truck||m.marker)
  }else if(path.kind==='escort'&&op.linked)send(g,troops,op.sites[1])
  else send(g,troops,m.marker)
}

// Exercise both decisions, complete the bonus condition and verify that
// the original victory has become a turning point. Use WATCH_CROSS=1 for
// full mixed-order runs in addition to the paired-order suite.
for(const id of Object.keys(missionPlans))for(const difficulty of ['easy','normal','hard'])for(const route of [0,1]){
  const watchRoute=process.env.WATCH_CROSS?1-route:route
  test(id+' / '+route+' '+difficulty+' / '+watchRoute+' can be won with ordinary orders and the optional objective',()=>{
    const g=createMission(id,difficulty),m=g.mission
    assert.deepEqual(g.countries,[missionPlans[id].country,'germany'])
    assert.ok(g.players.every(p=>p.power>=p.used))
    if(difficulty!=='easy'){
      for(const type of ['tank','aa','rocket','rocket','scout']) {
        if(!(id==='moscow'&&type==='tank')&&m.supply.allowed.includes(type)&&canProduce(g,0,type)===true)
          assert.equal(command(g,0,{kind:'train',type}),true)
      }
    }
    const messages=new Set(),seen=new Set(),escortIds=new Set()
    let next=0,raidResult
    for(let n=0;n<20*1350&&g.winner===null;n++){
      assert.ok(m.objective&&m.marker?.label&&m.message,m.objective)
      messages.add(m.message)
      if(m.replyBy){
        seen.add(m.stage)
        if(m.lastWatch){
          assert.equal(g.winner,null)
          assert.ok(m.decision?.question&&m.decision.paths.length===2)
          assert.equal(m.route,route)
        }
        const choice=m.lastWatch?watchRoute:route
        if(id==='arnhem'&&!m.usedAid)callReserves(g)
        const kit=m.rearAlarm?(m.rearAlarm.kind==='air'?'shield':'column'):m.id==='britain'||m.beach?'shield':'column'
        const order=forwardTeams(g)&&g.players[0].money>=fieldTeams[kit].cost?kit:''
        assert.equal(selectRoute(g,choice,order),true)
        assert.equal(selectRoute(g,1-choice),false)
      }
      const fresh=!seen.has(m.stage)
      if(fresh){
        seen.add(m.stage)
        if(m.lastWatch?.leg===1&&watchRoute&&['sicily','arnhem'].includes(id))raidResult=m.lastWatch.returned
        for(const vehicle of g.entities.filter(e=>!e.owner&&e.type==='mcv'&&e.missionProtected)){
          if(escortIds.has(vehicle.id))continue
          escortIds.add(vehicle.id)
          assert.ok(vehicle.missionLabel)
          assert.match(command(g,0,{kind:'expand',ids:[vehicle.id]}),/不能展开/)
        }
      }
      if(difficulty!=='easy'&&!m.usedAid){
        if(id==='ardennes'&&m.lastWatch&&g.entities.some(e=>e.id===m.depot&&e.hp<DEFS[e.type].hp*.45))callReserves(g)
        // Moscow's first free drop now arrives after the opening waves.
        // Deploy the winter reserve as the first column comes into sight.
        if(id==='britain'&&m.lastWatch||id==='minsk'&&g.time>28||id==='alamein'&&m.triggered.flank||id==='rhine'&&m.operation||
           id==='moscow'&&g.time>16||id==='berlin'&&m.stage===5||id==='normandy'&&m.stage===5||
           id==='dunkirk'&&m.stage===1){
          assert.equal(callReserves(g),true)
          if(id==='dunkirk'){
            command(g,0,{kind:'drop',x:18,y:140})
            send(g,army(g).filter(e=>e.type!=='scout'),{x:31,y:132})
          }
        }
      }
      if(m.lastWatch){
        if((fresh||g.time>=next)&&m.lastWatch.task){
          operateWatch(g,command,DEFS,inSensorRange)
          // Shorter intervals let the vanguard react to flanking fire at the
          // exposed dual objectives, without granting extra units or funds.
          const exposed=['alamein','berlin'].includes(id)||id==='dunkirk'&&route===1
          const interval=exposed?3:['dunkirk','britain'].includes(id)?4:6
          next=g.time+(difficulty==='hard'?interval:6)
        }
      }else if((fresh||g.time>=next)&&army(g).length){
        next=g.time+5
        if(id==='rhine'&&g.landmarks?.[m.bridgeKey]!==undefined){
          const worker=g.entities.find(e=>e.type==='engineer'&&e.owner===0)
          if(worker&&worker.order!=='engineer')command(g,0,{kind:'engineer',ids:[worker.id],...m.span})
        }
        const supplyPush=['alamein','rhine','minsk','moscow','berlin','normandy','dunkirk'].includes(id)
        if((difficulty!=='easy'&&supplyPush)||(id==='kursk'&&difficulty==='hard')){
          const player=g.players[0]
          if(!m.supply.restricted&&!player.unitQueue.length&&id!=='moscow')command(g,0,{kind:'train',type:'rocket'})
          // For Berlin, save up for artillery unless two streets need
          // simultaneous reinforcements on the hard split route.
          const keepCharge=id==='moscow'||id==='berlin'&&(difficulty!=='hard'||!route)||id==='normandy'&&m.stage<3
          if(player.charge>=60&&army(g).length<22&&!keepCharge){
            const near=army(g).sort((a,b)=>Math.hypot(a.x-m.marker.x,a.y-m.marker.y)-Math.hypot(b.x-m.marker.x,b.y-m.marker.y))[0]
            command(g,0,{kind:'drop',x:near.x,y:near.y})
          }
        }
        if(m.operation){
          if(id==='britain'){
            const planes=g.entities.filter(e=>e.owner===0&&e.type==='fighter')
            if(planes.length)send(g,planes,m.marker)
          }
          if(id==='moscow'&&fresh){
            if(!route)stayAtHQ.set(g,1+Math.max(...g.entities.map(e=>e.id)))
            command(g,0,{kind:'drop',x:18,y:149})
            const hq=g.entities.find(e=>e.id===m.hq)
            if(hq.hp<2950&&!hq.repairing)command(g,0,{kind:'repair',ids:[hq.id]})
            for(let i=0;i<4;i++){
              command(g,0,{kind:'train',type:'rocket'})
              command(g,0,{kind:'train',type:'tank'})
            }
          }
          if(id==='stalingrad'&&fresh&&route===1)command(g,0,{kind:'drop',x:105,y:91})
          orderBranch(g,m)
        }
        else if(id==='minsk'&&m.stage===1){
          const trucks=g.entities.filter(e=>m.cars.includes(e.id)).sort((a,b)=>a.x-b.x)
          if(!trucks.length||command(g,0,{kind:'attack',ids:army(g).map(e=>e.id),target:trucks[0].id})!==true)send(g,army(g),m.exit)
        }
        else if(id==='rhine'&&m.stage===1)send(g,army(g),{x:66,y:88})
        else if(id==='britain'){
          const planes=g.entities.filter(e=>e.owner===0&&e.type==='fighter')
          if(m.stage===1){
            const radar=m.stations.map(id=>g.entities.find(e=>e.id===id))
            const units=army(g)
            const front=units.filter(u=>u.type==='aa'||u.type==='scout')
            const rear=units.filter(u=>!front.includes(u))
            if(front.length&&radar[0])send(g,front,radar[0])
            if(rear.length&&radar[1])send(g,rear,radar[1])
            if(planes.length)send(g,planes,m.marker)
          }else send(g,[...army(g),...planes],m.marker)
        }
        else if(id==='sicily'&&difficulty==='hard'&&m.stage===4){
          // Screen the north approach before the engineer truck arrives.
          send(g,army(g),{x:m.north.x,y:m.north.y-5})
        }
        else if(id==='arnhem'&&m.stage===4){
          if(!m.usedAid)callReserves(g)
          send(g,army(g),m.exit,'move')
        }
        else if(id==='brest'&&m.stage===4)send(g,army(g),{x:58,y:135})
        else if(id==='dnieper'&&m.stage===1){
          if(fresh){
            const boats=g.entities.filter(e=>e.type==='transport'&&!e.owner)
            assert.equal(boats.length,2)
            for(const boat of boats){
              assert.equal(occupiedSeats(boat),8)
              send(g,[boat],m.marker,'unload')
            }
          }
        }
        else if(id==='dunkirk'){
          if(m.stage===1&&fresh){
            const scouts=army(g).filter(u=>u.type==='scout')
            send(g,[scouts[0]],m.markers[0],'move')
            send(g,[scouts[1]],m.markers[1],'move')
          }else if(m.stage===4)send(g,army(g),m.marker)
        }
        else if(id==='normandy'&&m.stage<3){
          if(m.stage===1&&fresh){
            const boats=g.entities.filter(e=>e.type==='transport'&&!e.owner)
            assert.equal(boats.length,2)
            for(const boat of boats){
              assert.equal(occupiedSeats(boat),8)
              send(g,[boat],m.marker,'unload')
            }
          }
          if(m.stage===2){
            if(fresh){
              advance(g,2)
              // The first two craft are needed after the fighting. Pull
              // them out of the beachhead instead of parking under fire.
              send(g,g.entities.filter(e=>m.boats.includes(e.id)),{x:21,y:136},'move')
              send(g,army(g).filter(e=>e.landedAt),m.marker)
              assert.equal(command(g,0,{kind:'paradrop',x:58.5,y:84.5}),true)
            }
            send(g,army(g),m.marker)
          }
        }
        else if(id==='ardennes'&&m.stage===4){
          const escort=army(g).filter(u=>u.y>120)
          send(g,escort.length?escort:army(g),{x:30,y:126})
        }
        else if(id==='moscow'&&m.stage===1){
          if(difficulty!=='easy'&&g.players[0].charge>=60)command(g,0,{kind:'drop',x:21,y:149})
          const hq=g.entities.find(e=>e.id===m.hq)
          if(hq.hp<2950&&!hq.repairing)command(g,0,{kind:'repair',ids:[hq.id]})
          if(m.triggered.snow)send(g,army(g).slice(-4),m.marker)
          else send(g,army(g),{x:18,y:149})
        }
        else if(id==='berlin'&&m.stage===5&&difficulty!=='easy'&&g.time-m.since<15){
          // Rally the two columns before crossing into the turret arcs.
          send(g,army(g),{x:106,y:57})
        }
        else if(id==='berlin'&&m.stage===5){
          if(g.players[0].charge>=80)command(g,0,{kind:'barrage',x:145,y:27})
          send(g,army(g),m.marker)
        }
        else if(id==='kursk'&&m.stage===1){
          const troops=army(g)
          if(!m.secured)send(g,troops.slice(0,3),m.pickets[0])
          else if(g.time<42)send(g,troops,{x:21,y:140})
          else{
            if(!m.usedAid&&g.time>57)callReserves(g)
            send(g,troops,m.marker)
          }
        }
        else if(id==='stalingrad'&&m.stage===1){
          if(fresh){
            const units=army(g)
            for(let i=0;i<2;i++)send(g,units.filter((_,j)=>j%2===i),m.markers[i])
          }
        }
        else send(g,army(g),m.marker)
      }
      advance(g,.05)
    }
    const outcome=[id,route,difficulty,g.time.toFixed(1),army(g).length,m.stage,m.objective,m.progress,m.reason,m.escaped,m.bonusMet,m.priorityShots].join(' ')
    if(process.env.WATCH_REPORT)console.log(outcome,watchRoute,m.rescued,m.lost,m.lastWatch?.raids)
    if(['brest','ladoga','sicily'].includes(id))assert.ok(escortIds.size,id+' has a protected convoy')
    assert.equal(g.winner,0,outcome)
    assert.equal(m.bonusMet,true,outcome)
    assert.ok(!m.escaped,outcome)
    assert.deepEqual(m.routeReward.types,crossroads[id].paths[route].help.split(' '),outcome)
    assert.ok(m.done&&m.reason)
    assert.equal(m.reason,closingWire(id,m.lastWatch.task.kind))
    assert.equal(m.route,route)
    assert.equal(m.watchRoute,watchRoute)
    assert.equal(m.lost+m.rescued,6)
    if(m.lastWatch.rearguard)assert.equal(m.rescued,m.lastWatch.returned?6:4)
    else if(watchRoute&&!m.lastWatch.field)assert.ok(m.lost>=2)
    if(watchRoute&&['sicily','arnhem'].includes(id)){
      assert.equal(typeof raidResult,'boolean')
      assert.equal(m.lastWatch.returned,raidResult)
    }
    if(id==='kursk'&&watchRoute){
      const survivors=g.entities.filter(e=>m.lastWatch.vehicles.includes(e.id)&&e.hp>0)
      assert.equal(m.rescued,survivors.length*2)
    }
    assert.equal(m.lastWatch.leg,2,outcome)
    assert.deepEqual(m.lastWatch.orders,assignments(id,watchRoute))
    assert.ok(m.lastWatch.raids+Number(!!m.lastWatch.prevented)>=2&&m.watchEnding)
    assert.ok(seen.size>=6&&messages.size>=8)
    const result={...m}
    updateMission(g)
    assert.deepEqual(m,result)
  })
}
test('defensive missions require active play and pressure the player',()=>{
  for(const id of ['ardennes','moscow','kursk']){
    const g=createMission(id)
    advance(g,205)
    if(id==='moscow'&&g.winner===null){
      const base=g.entities.find(e=>e.id===g.mission.hq)
      assert.ok(!g.mission.spotter&&!g.mission.route&&g.mission.stage===1)
    }else if(id==='kursk'){
      assert.equal(g.winner,null)
      assert.equal(g.mission.stage,1)
      assert.ok(!g.mission.secured)
    }else{
      assert.equal(g.winner,1)
      assert.ok(g.mission.reason)
    }
  }
})

test('a destroyed port or lost initial HQ ends the mission even if other structures survive',()=>{
  const g=createMission('dunkirk')
  assert.match(command(g,0,{kind:'sell',ids:[g.mission.port]}),/任务/)
  g.entities.find(e=>e.id===g.mission.port).hp=0
  advance(g,.05)
  assert.equal(g.winner,1)
  assert.match(g.mission.reason,/码头/)
  const g2=createMission('kursk')
  assert.equal(command(g2,0,{kind:'forceAttack',target:g2.mission.hq,ids:army(g2).map(e=>e.id)}),true)
  advance(g2,30)
  assert.equal(g2.winner,1)
  assert.match(g2.mission.reason,/指挥中心/)
})

test('holding only one flank never completes the encirclement',()=>{
  const g=createMission('stalingrad'),m=g.mission
  send(g,army(g),m.markers[0])
  advance(g,35)
  assert.equal(m.stage,1)
  assert.equal(m.held,0)
  assert.match(m.progress,/1\/2/)
})

test('campaign settings reject invalid chapters and difficulty',()=>{
  assert.throws(()=>createMission('constructor'),RangeError)
  assert.throws(()=>createMission('moscow','invalid'),RangeError)
  for(const id of Object.keys(missionPlans)){
    const g=createMission(id,'easy')
    assert.ok(g.players[0].money>createMission(id,'hard').players[0].money)
    assert.equal(g.mission.stage,1)
  }
})


test('deferred radio dispatch never chooses a branch for the player',()=>{
  const g=createMission('dunkirk','easy'),m=g.mission
  assert.equal(selectRoute(g,0),false)
  const scouts=army(g).filter(e=>e.type==='scout')
  for(let i=0;i<2;i++)send(g,[scouts[i]],m.markers[i],'move')
  advance(g,32)
  assert.equal(m.replyBy,true)
  assert.equal(selectRoute(g,2),false)
  advance(g,85)
  assert.equal(m.route,undefined)
  assert.equal(selectRoute(g,1),true)
  assert.equal(selectRoute(g,0),false)
  assert.equal(m.route,1)
})

test('a radio choice does not suspend the loss condition on the port',()=>{
  const g=createMission('dunkirk','easy'),m=g.mission
  const scouts=army(g).filter(e=>e.type==='scout')
  for(let i=0;i<2;i++)send(g,[scouts[i]],m.markers[i],'move')
  advance(g,32)
  assert.equal(selectRoute(g,1),true)
  assert.match(command(g,0,{kind:'sell',ids:[m.port]}),/任务/)
  g.entities.find(e=>e.id===m.port).hp=0
  advance(g,.1)
  assert.equal(g.winner,1)
  assert.match(m.reason,/码头/)
})

function sightedFormation(){
  const g=createMission('berlin','normal'),m=g.mission
  // First hostile barrage now needs 60 more points. Test the warning
  // after the actual cooldown has elapsed with an observer on station.
  assert.equal(g.players[1].charge,20)
  advance(g,175)
  assert.ok(g.players[1].charge<80)
  const units=Array.from({length:9},(_,i)=>spawn(g,0,'tank',40+i%3,60+Math.floor(i/3)))
  const scout=spawn(g,1,'scout',53,61)
  assert.equal(command(g,0,{kind:'stop',ids:units.map(e=>e.id)}),true)
  for(let n=0;n<200&&!m.sight;n++)advance(g,.05)
  assert.ok(m.sight&&m.markers.some(p=>p.threat)&&!g.strikes.length)
  assert.ok(g.players[1].charge>=80&&m.sight.time-g.time>5)
  return {g,m,units,scout}
}

test('the observer warns before firing, loses sight of moving troops and spends real support on static groups',()=>{
  for(const dodge of [false,true]){
    const {g,m,units,scout}=sightedFormation()
    if(dodge)send(g,units,{x:20,y:61},'move')
    advance(g,9)
    assert.ok(!m.markers.some(p=>p.threat))
    assert.equal(g.strikes.some(s=>s.owner===1&&s.kind==='barrage'),!dodge)
    assert.equal(g.players[1].charge>=80,dodge)
    assert.ok(scout.hp>0)
  }
})

test('a recorded target stays visible after the last observer is lost, but the barrage is cancelled',()=>{
  const {g,scout}=sightedFormation()
  const point=g.mission.sight
  assert.ok(point&&inSensorRange(g,1,point.x,point.y))
  scout.hp=0
  advance(g,9)
  assert.equal(visible(g,1,point.x,point.y),true)
  assert.equal(inSensorRange(g,1,point.x,point.y),false)
  assert.ok(!g.mission.sight&&!g.strikes.some(s=>s.owner===1&&s.kind==='barrage'))
  assert.ok(g.players[1].charge>=80)
})

test('only three operations require a relay and the original command post cannot relocate',()=>{
  for(const id of Object.keys(missionPlans)){
    const g=createMission(id)
    assert.equal(g.beacon.disabled,!['alamein','berlin','normandy'].includes(id),id)
    const hq=g.entities.find(e=>e.id===g.mission.hq)
    const x=hq.x-8,y=hq.y-2
    // This is legal terrain for an ordinary command centre.
    assert.ok(relocationSite(g,{...hq,id:-1},x,y),id)
    assert.equal(relocationSite(g,hq,x,y),false,id)
    assert.notEqual(command(g,0,{kind:'relocate',ids:[hq.id],x,y}),true,id)
    assert.equal(hq.type,'hq')
  }
})

test('sixteen independent hand-authored theaters keep their approaches navigable',()=>{
  const signatures=new Set(),seeds=new Set()
  for(const [id,plan] of Object.entries(missionPlans)){
    const {seed}=plan,n=sizeFor(seed),map=createMap(seed)
    assert.ok(n>160&&n*n<32768)
    assert.equal(map.length,n*n)
    assert.equal(BATTLEFIELDS[seed-1],undefined)
    assert.ok(campaignMap(seed))
    assert.deepEqual(map,createMap(seed))
    signatures.add(map.map(t=>t[0]).join(''))
    seeds.add(seed)
    for(const span of bridgeSpans(seed)){
      assert.equal(span.tiles.length,2*(span.bottom-span.top),id)
      assert.ok(!blocksGround(map[span.cx+n*(span.top-1)]))
      assert.ok(!blocksGround(map[span.cx+n*span.bottom]))
    }
    const g=createMission(id),m=g.mission
    const position=(x,y)=>Math.floor(x)+n*Math.floor(y)
    const ground=new Set([position(14,n-16)])
    // The two landing missions can also reach the far bank by boat.
    if(m.beach)ground.add(position(m.beach.x,m.beach.y))
    for(const i of ground)for(const j of [i+n,i-n,i+1,i-1]){
      if(j<0||j>=n*n||Math.abs(j%n-i%n)>1||blocksGround(map[j]))continue
      ground.add(j)
    }
    const locations=[...createOreFields(seed),...m.markers,g.beacon,...watches[id].sites,
      ...crossroads[id].paths.flatMap(p=>p.sites).map(([x,y])=>({x,y}))]
    for(const {x,y} of locations)assert.ok(ground.has(position(x,y)),id+' unreachable '+x+','+y)
    for(const e of g.entities.filter(e=>!DEFS[e.type].naval&&!DEFS[e.type].flying)){
      assert.ok(ground.has(position(e.x,e.y)),id+' stranded '+e.type+' '+e.x+','+e.y)
    }
  }
  assert.equal(signatures.size,16)
  assert.equal(seeds.size,16)
})

test('the railway crossing cannot be captured by tanks without an engineer',()=>{
  const g=createMission('rhine'),m=g.mission
  send(g,army(g),{x:66,y:88})
  advance(g,47)
  assert.equal(m.stage,1)
  assert.equal(terrainTarget(g,m.span.x,m.span.y).hp,140)
  const units=g.entities.filter(e=>e.type==='engineer')
  assert.equal(command(g,0,{kind:'engineer',ids:units.map(e=>e.id),...m.span}),true)
  advance(g,28)
  assert.ok(m.replyBy)
  const target=terrainTarget(g,m.span.x,m.span.y)
  assert.equal(target.hp,target.maxHp)
  assert.equal(g.entities.filter(e=>e.type==='engineer').length,units.length-1)
})

test('losing both British radar posts ends the interception even if the HQ is intact',()=>{
  const g=createMission('britain')
  for(const id of g.mission.stations){
    assert.match(command(g,0,{kind:'sell',ids:[id]}),/任务/)
    g.entities.find(e=>e.id===id).hp=0
  }
  advance(g,.1)
  assert.equal(g.winner,1)
  assert.match(g.mission.reason,/雷达/)
})

test('the Minsk convoy escapes when the player fails to cover the exit',()=>{
  const g=createMission('minsk')
  advance(g,140)
  assert.equal(g.winner,1)
  assert.ok(g.mission.leaks.length>=2)
})


test('both routes together cover all four assignments with distinct endings and a navigable split defense',()=>{
  const routes=new Set()
  for(const id of Object.keys(missionPlans)){
    const p=watches[id]
    assert.equal(p.dispatches.length,4)
    const branches=[0,1].map(index=>assignments(id,index))
    assert.ok(branches.every(list=>list.length===2&&list.every(Boolean)))
    assert.deepEqual(new Set(branches.flat()),new Set(p.dispatches))
    assert.notEqual(routeBrief(id,0),routeBrief(id,1))
    const ending=branches.map(list=>closingWire(id,list.at(-1).kind))
    assert.ok(ending.every(Boolean)&&ending[0]!==ending[1])
    const order=p.dispatches.map(s=>s.kind).join('/')
    assert.ok(!routes.has(order),id+' repeated the same sequence')
    routes.add(order)
    const post=outposts[id]
    const task=p.dispatches.find(s=>s.kind===(post?.kind||'pair'))
    assert.ok(task,id+' no split defense')
    const a=task.sites.at(-1),b=post?p.sites[post.index]:task.sites[0]
    assert.ok(Math.hypot(a.x-b.x,a.y-b.y)>12,id+' same unit can cover both sites')
    assert.ok(p.rescue.every(a=>p.raid.every(b=>a!==b)),id+' identical decision')
  }
})
function signalFromTheMole(){
  const g=createMission('dunkirk','easy'),m=g.mission
  const scouts=army(g).filter(u=>u.type==='scout')
  for(let i=0;i<2;i++)send(g,[scouts[i]],m.markers[i],'move')
  advance(g,32)
  assert.equal(selectRoute(g,0),true)
  for(let i=0;!m.lastWatch&&g.winner===null&&i<40;i++){
    send(g,army(g),m.marker)
    advance(g,4)
  }
  assert.equal(g.winner,null)
  assert.ok(m.lastWatch&&m.replyBy)
  return g
}
test('the return trip cannot recover crews who miss the last boat',()=>{
  const g=signalFromTheMole(),m=g.mission
  assert.equal(selectRoute(g,0),true)
  assert.equal(m.lost,0)
  send(g,army(g),g.entities.find(e=>e.id===m.port))
  advance(g,209)
  assert.equal(g.winner,null)
  assert.equal(m.lost,0)
  assert.match(m.progress,/失联前/)
  advance(g,2)
  assert.equal(m.lost,6)
  assert.equal(m.lastWatch.task.kind,'convoy')
  assert.equal(m.rescued,0)
  assert.equal(selectRoute(g,1),false)
})
test('the raid sacrifices two signalmen, leaving the first dispatch intact',()=>{
  const g=signalFromTheMole(),m=g.mission
  assert.equal(selectRoute(g,1),true)
  assert.deepEqual([m.route,m.watchRoute,m.lost],[0,1,2])
  assert.equal(m.lastWatch.task.posts.length,2)
  assert.equal(selectRoute(g,0),false)
  assert.match(m.hint,/测距车/)
})


test('late battery destruction counts at range without a compulsory occupation timer',()=>{
  const g=signalFromTheMole(),m=g.mission
  assert.equal(selectRoute(g,1),true)
  const posts=m.lastWatch.task.posts.map(id=>g.entities.find(e=>e.id===id))
  for(const post of posts){
    assert.ok(!army(g).some(e=>Math.hypot(post.x-e.x,post.y-e.y)<6))
    post.hp=0
  }
  updateMission(g)
  assert.equal(m.lastWatch.task.kind,'hunt')
  assert.equal(m.rescued,4)
  assert.equal(m.lost,2)
})
test('lost contact advances to the convoy, which moves without repeated escort orders',()=>{
  const g=signalFromTheMole(),m=g.mission
  selectRoute(g,0)
  // The second crossing only departs once.
  g.time=m.lastWatch.limit
  updateMission(g)
  assert.equal(m.lost,6)
  const task=m.lastWatch.task
  assert.equal(task.kind,'convoy')
  advance(g,1)
  const trucks=g.entities.filter(e=>task.trucks.includes(e.id))
  assert.equal(trucks.length,2)
  assert.ok(trucks.every(t=>t.order==='move'))
  assert.equal(g.winner,null)
})

test('field columns have limited funds, no ore economy and no resale exploit',()=>{
  for(const id of Object.keys(missionPlans)){
    const g=createMission(id),s=g.mission.supply,p=g.players[0]
    assert.equal(p.money,1300)
    assert.ok(!g.entities.some(e=>e.owner===0&&['refinery','harvester'].includes(e.type)))
    assert.match(canProduce(g,0,'harvester'),/采矿/)
    assert.match(canProduce(g,0,'refinery'),/采矿/)
    if(!s.allowed.includes('tank'))assert.match(canProduce(g,0,'tank'),/首令/)
    const base=g.entities.find(e=>!e.owner&&e.type==='factory')
    assert.equal(command(g,0,{kind:'sell',ids:[base.id]}),true)
    assert.equal(p.money,1300)
    assert.deepEqual(structuredClone(s),s)
  }
})

test('both dispatches grant field supplies once and unlock production',()=>{
  const g=signalFromTheMole(),s=g.mission.supply
  assert.equal(s.paid,2)
  assert.equal(s.restricted,false)
  assert.equal(canProduce(g,0,'tank'),true)
  assert.equal(g.players[0].stats.income,s.advance*2)
  assert.equal(selectRoute(g,0),true)
  assert.equal(selectRoute(g,1),false)
  assert.equal(s.paid,2)
})

test('chapter reserve is single-use, does not burn an empty repair and fields national units',()=>{
  const g=createMission('kursk')
  assert.notEqual(callReserves(g),true)
  const t=g.entities.find(e=>g.mission.depots.includes(e.id)),hp=t.hp
  t.hp--
  assert.equal(callReserves(g),true)
  assert.equal(t.hp,hp)
  assert.notEqual(callReserves(g),true)
  const winter=createMission('moscow')
  assert.equal(callReserves(winter),true)
  assert.equal(winter.entities.filter(e=>!e.owner&&e.type==='teslaTank').length,1)
})

test('each second dispatch names its own dilemma and has a concrete raid condition',()=>{
  const briefs=Object.keys(missionPlans).map(operationBrief)
  for(const key of ['title','rescue','raid'])assert.equal(new Set(briefs.map(b=>b[key])).size,16)
  assert.deepEqual(new Set(briefs.map(b=>b.kind)),new Set(['power','race','cache','cut']))
  for(const b of briefs)assert.doesNotMatch(b.effect,/undefined/)
})
test('cutting the canal post stops the call for reinforcements, leaving the second post active',()=>{
  const g=signalFromTheMole(),m=g.mission
  selectRoute(g,1)
  const o=m.lastWatch.task
  assert.equal(o.plan,'cut')
  g.entities.find(e=>e.id===o.posts[0]).hp=0
  updateMission(g)
  assert.equal(o.silenced,true)
  g.time=o.next+1
  updateMission(g)
  assert.equal(o.wave,0)
  assert.equal(m.lastWatch.task,o)
})


test('expedition lifts cannot import restricted tanks or exceed the available sorties',()=>{
  const g=createMission('sicily','hard'),hq=g.entities.find(e=>e.id===g.mission.hq)
  const tankIds=()=>g.entities.filter(e=>!e.owner&&e.type==='tank').map(e=>e.id)
  const startingTanks=tankIds()
  for(let round=0;round<36;round++){
    advance(g,10)
    assert.match(command(g,0,{kind:'drop',x:hq.x+1,y:hq.y-5}),/首令/)
  }
  assert.equal(g.mission.stage,1)
  assert.equal(g.players[0].money,820)
  assert.deepEqual(tankIds(),startingTanks)
  const n=createMission('normandy','hard'),base=n.entities.find(e=>e.id===n.mission.hq)
  const jump={kind:'paradrop',x:base.x+1,y:base.y-5}
  assert.match(command(n,0,{...jump,kind:'drop'}),/首令/)
  assert.equal(command(n,0,jump),true)
  advance(n,29)
  assert.match(command(n,0,jump),/架次已用完/)
  assert.equal(n.mission.supply.lifts,0)
})

test('holding still does not choose a defensive line for the player',()=>{
  for(const id of ['britain','kursk']){
    const g=createMission(id,'hard')
    advance(g,180)
    assert.equal(g.winner,null)
    assert.equal(g.mission.stage,1)
    assert.ok(!g.mission.replyBy)
  }
})

test('the first dispatch stays open and commissions a reserve at most once',()=>{
  const g=createMission('britain','hard'),m=g.mission,p=g.players[0]
  assert.deepEqual(requisitions(g),{ready:['导弹车','工程师'],locked:['截击机（需要研究所）','直升机（差 $140）']})
  send(g,army(g).filter(e=>e.type==='aa'),m.intercept)
  advance(g,91)
  assert.equal(m.replyBy,true)
  advance(g,41)
  assert.equal(m.replyBy,true)
  const funds=p.money,lifts=m.supply.lifts
  assert.equal(selectRoute(g,0,'unknown'),false)
  assert.equal(p.money,funds)
  assert.equal(selectRoute(g,0,'shield'),true)
  assert.equal(selectRoute(g,1,'column'),false)
  assert.equal(p.money,funds-fieldTeams.shield.cost)
  assert.equal(m.supply.lifts,lifts+1)
  assert.equal(m.supply.receipts.length,1)
  assert.equal(m.supply.receipts[0].ids.length,5)
})
