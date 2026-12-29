// Issue real player orders. The browser smoke test uses this same function
// after clicking through the second dispatch, so keep it self-contained.
export function operateWatch(g,command,DEFS){
  const m=g.mission,o=m.lastWatch.task,p=g.players[0]
  let units=g.entities.filter(e=>e.owner===0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility&&!DEFS[e.type].naval)
  const send=(team,point)=>{
    if(team.length)command(g,0,{kind:'attackMove',ids:team.map(u=>u.id),x:point.x,y:point.y})
  }
  if(m.beach){
    // There is no road onto the Dnieper bridgehead. Keep two ferries
    // rotating between the real barracks and a clear landing site.
    const reserve=units.filter(u=>u.y>110)
    const boats=g.entities.filter(u=>!u.owner&&u.type==='transport')
    if(boats.length<2&&!p.navyQueue.length)command(g,0,{kind:'train',type:'transport'})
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
  if(rear&&units.length>13){
    const base=g.entities.find(e=>e.id===rear)||g.entities.find(e=>e.id===m.hq)
    if(base.hp<DEFS[base.type].hp&&!base.repairing)command(g,0,{kind:'repair',ids:[base.id]})
    const sorted=units.slice().sort((a,b)=>Math.hypot(a.x-base.x,a.y-base.y)-Math.hypot(b.x-base.x,b.y-base.y))
    const guards=sorted.slice(0,9)
    if(m.id==='kursk'){
      const north=g.entities.find(e=>e.id===m.depots[1])
      if(north&&north.hp<DEFS[north.type].hp&&!north.repairing)command(g,0,{kind:'repair',ids:[north.id]})
      send(guards.slice(0,4),base)
      send(guards.slice(4),north||base)
    }else send(guards,base)
    units=units.filter(u=>!guards.includes(u))
  }
  if(o.kind==='convoy'){
    const truck=g.entities.find(e=>o.trucks.includes(e.id))
    if(truck&&units.length>8){
      send(units.filter((_,i)=>!(i%3)),truck)
      units=units.filter((_,i)=>i%3)
    }
  }
  const pair=o.kind==='pair'?o.sites:o.rear&&o.index===o.sites.length-1?[o.sites.at(-1),o.rear]:null
  if(pair){
    send(units.filter((_,i)=>!(i%2)),pair[0])
    send(units.filter((_,i)=>i%2),pair[1])
  }else send(units,m.marker)
  if(p.charge>=60&&units.length<32){
    const site=pair&&pair.find(s=>units.filter(u=>Math.hypot(s.x-u.x,s.y-u.y)<10).length<5)||m.marker
    const dest=m.id==='normandy'&&p.charge>=70&&units.length<16?m.beach:site
    const result=command(g,0,{kind:dest===m.beach?'paradrop':'drop',x:dest.x,y:dest.y})
    if(result!==true&&m.beach){
      // A shore party out of contact cannot see the inland objective.
      // Drop fresh troops at the nearest position held by the party.
      const near=units[0]||g.entities.find(e=>!e.owner&&e.type==='transport')
      if(near)command(g,0,{kind:'drop',x:near.x,y:near.y})
    }
  }
}
