// Issue real player orders. The browser smoke test uses this same function
// after clicking through the second dispatch, so keep it self-contained.
export function operateWatch(g,command,DEFS,inSensorRange){
  const m=g.mission,o=m.lastWatch.task,p=g.players[0]
  let units=g.entities.filter(e=>e.owner===0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility&&!DEFS[e.type].naval)
  const send=(team,point)=>{
    if(team.length)command(g,0,{kind:'attackMove',ids:team.map(u=>u.id),x:point.x,y:point.y})
  }
  if(m.rearAlarm?.guards&&g.time<m.rearAlarm.due+65){
    units=units.filter(e=>!m.rearAlarm.guards.includes(e.id))
  }
  if(m.beach){
    // There is no road onto the Dnieper bridgehead. Keep two ferries
    // rotating between the real barracks and a clear landing site.
    const reserve=units.filter(u=>u.y>110)
    const boats=m.id==='dnieper'?g.entities.filter(u=>!u.owner&&u.type==='transport'):[]
    if(m.id==='dnieper'&&boats.length<2&&!p.navyQueue.length)command(g,0,{kind:'train',type:'transport'})
    for(const ship of boats.filter(e=>e.order==='guard')){
      if(ship.cargoIds.length){
        command(g,0,{kind:'unload',ids:[ship.id],x:m.beach.x,y:m.beach.y})
      }else if(reserve.length){
        const ids=reserve.filter(e=>e.order!=='board').map(e=>e.id)
        if(ids.length)command(g,0,{kind:'load',target:ship.id,ids})
      }
    }
    units=units.filter(u=>u.y<=110)
  }
  if(units.length<30){
    if(!p.unitQueue.length)command(g,0,{kind:'train',type:'rocket'})
    if(!p.vehicleQueue.length){
      const type=o.kind==='air'?'aa':units.filter(u=>u.type==='arty').length<3?'arty':'tank'
      command(g,0,{kind:'train',type})
    }
  }
  // Keep a home guard where a mandatory objective remains at risk.
  const rear=['moscow','alamein','stalingrad'].includes(m.id)?m.hq:
    m.id==='ardennes'?m.depot:m.id==='kursk'?m.depots[0]:m.id==='dunkirk'?m.port:m.id==='britain'?m.stations[0]:null
  const protectDepot=m.id==='ardennes'&&o.kind==='armor'
  // A small shore guard must remain even when the rest of the squad
  // leaves to light the runway. Keep enough units for the relay itself.
  const protectCoast=m.id==='britain'&&o.kind==='relay'
  if(rear&&!(m.id==='alamein'&&o.kind==='pair')&&units.length>(protectDepot||protectCoast?6:13)&&!(m.id==='dunkirk'&&o.kind==='pair')){
    const base=g.entities.find(e=>e.id===rear)||g.entities.find(e=>e.id===m.hq)
    if(base.hp<DEFS[base.type].hp&&!base.repairing)command(g,0,{kind:'repair',ids:[base.id]})
    const sorted=units.slice().sort((a,b)=>Math.hypot(a.x-base.x,a.y-base.y)-Math.hypot(b.x-base.x,b.y-base.y))
    const escort=m.id==='kursk'&&o.kind==='convoy'
    const guards=sorted.slice(0,protectCoast?4:protectDepot?Math.min(9,Math.ceil(units.length*.45)):escort?5:9)
    if(m.id==='kursk'){
      const north=g.entities.find(e=>e.id===m.depots[1])
      if(north&&north.hp<DEFS[north.type].hp&&!north.repairing)command(g,0,{kind:'repair',ids:[north.id]})
      send(guards.slice(0,escort?2:4),base)
      send(guards.slice(escort?2:4),north||base)
    }else send(guards,base)
    units=units.filter(u=>!guards.includes(u))
  }
  // A convoy is faster than a heavy escort. Halt it until the advance
  // guard has made contact, and only then take the trucks through.
  if(o.kind==='convoy'&&m.id==='kursk'&&o.index===1){
    const ids=o.trucks.filter(id=>g.entities.some(e=>e.id===id))
    if(g.time-m.since<23)command(g,0,{kind:'stop',ids})
    else if(g.time-m.since<30)command(g,0,{kind:'move',ids,x:m.marker.x,y:m.marker.y})
  }
  if(o.kind==='convoy'&&m.id!=='stalingrad'){
    const truck=g.entities.find(e=>o.trucks.includes(e.id))
    if(truck&&units.length>8&&(m.id!=='kursk'||g.time-m.since>=23)){
      send(units.filter((_,i)=>!(i%3)),truck)
      units=units.filter((_,i)=>i%3)
    }
  }
  const pair=o.plan==='race'&&m.id==='ardennes'&&!o.done.length?o.sites:o.kind==='pair'||o.recovery==='wire'||o.recovery==='convoy'?o.sites:o.rear&&o.index===o.sites.length-1?[o.sites.at(-1),o.rear]:null
  if(pair&&m.id==='alamein'){
    // Keep armor at its nearest post even when a casualty changes the
    // order of the formation. Do not send both wings across the desert.
    const relative=e=>Math.hypot(e.x-pair[0].x,e.y-pair[0].y)-Math.hypot(e.x-pair[1].x,e.y-pair[1].y)
    const line=units.slice().sort((a,b)=>relative(a)-relative(b))
    send(line.slice(0,Math.ceil(line.length/2)),pair[0])
    send(line.slice(Math.ceil(line.length/2)),pair[1])
  }else if(pair&&m.id==='dunkirk'){
    if(g.time-m.since<56){
      for(let i=0;i<2;i++)send(units.filter(e=>e.id%2===i),pair[i])
    }else{
      // Once an approach is clear leave a sentry and relieve the other wing.
      const clear=pair.find(s=>!g.entities.some(e=>e.owner===1&&Math.hypot(e.x-s.x,e.y-s.y)<9))
      const guard=clear&&units.find(e=>Math.hypot(e.x-clear.x,e.y-clear.y)<6)
      if(guard)send([guard],clear)
      send(units.filter(e=>e!==guard),guard?pair.find(s=>s!==clear):m.marker)
    }
  }else if(pair){
    send(units.filter((_,i)=>!(i%2)),pair[0])
    send(units.filter((_,i)=>i%2),pair[1])
  }else send(units,m.marker)
  if(p.charge>=60&&units.length<32){
    const site=pair&&pair.find(s=>units.filter(u=>Math.hypot(s.x-u.x,s.y-u.y)<10).length<5)||m.marker
    const cover=protectDepot?g.entities.find(e=>e.id===m.depot):
      m.id==='kursk'&&o.kind==='convoy'?g.entities.find(e=>o.trucks.includes(e.id)):null
    const dest=cover||(m.id==='normandy'&&p.charge>=70&&units.length<16?m.beach:site)
    // Reinforce a field position that still has spotters. A previously
    // explored site can now be deep in hostile territory.
    const covered=!inSensorRange||inSensorRange(g,0,dest.x,dest.y)
    const result=covered&&command(g,0,{kind:dest===m.beach?'paradrop':'drop',x:dest.x,y:dest.y})
    if(result!==true&&m.beach){
      // A shore party out of contact cannot see the inland objective.
      // Drop fresh troops at the nearest position held by the party.
      const near=units[0]||g.entities.find(e=>!e.owner&&e.type==='transport')
      if(near)command(g,0,{kind:'drop',x:near.x,y:near.y})
    }
  }
}
