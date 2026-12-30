// Combat is resolved by the simulation immediately. The presentation clock
// keeps each lethal hit, visible wreck and stereo cue on the same frame.
import {DEFS} from './sim.js'
import {weaponProfile} from './ordnance.js'
import {airProfile,deckBomb} from './airpower.js'

export function planRound(e,waterAt){
  const profile=airProfile(e,e.red)||weaponProfile(e.type,e.red,e.targetType)
  if(!profile)return
  e.profile=profile
  e.flight=profile.flight
  e.duration=profile.duration
  if(e.kind==='bomb')deckBomb(e)
  e.water=!DEFS[e.targetType]?.flying&&waterAt(e.tx??e.x,e.ty??e.y)
  if(profile.kind==='bomb'){
    if(e.kind==='shot'){
      e.p={x:(e.x-e.y)*40,y:(e.x+e.y)*20-62}
      e.end={x:(e.tx-e.ty)*40,y:(e.tx+e.ty)*20}
    }
    e.detonation={id:e.id,p:e.end,water:e.water}
  }
}

function planAudio(e,push){
  const d=DEFS[e.type]
  const cue=(name,offset=0,p=e.p)=>push({name,time:e.time+offset,p,rate:name==='drop'?.55/e.flight:1})
  if(e.deflected)cue('deflect',e.flight,e.end)
  if(e.profile){
    if(e.profile.kind==='bomb'&&e.kind!=='bomb')cue('flyby')
    cue(e.profile.launch)
    cue(e.water&&!d?.infantry?'water':e.profile.hit,e.flight,e.end)
  }else if(e.kind==='shot'){
    if(e.jump)return
    cue(e.type==='teslaTank'?'tesla':e.flame?'flame':e.discharge||e.type==='radTrooper'?'arc':'laser')
  }else if(e.kind==='chronoOut'||e.kind==='chronoIn'||e.kind==='curtain')cue(e.kind)
  else if(e.kind==='sortie')cue('flyby')
  else if(e.kind==='barrage')cue(e.water?'water':'blast')
  else if(e.kind==='detonation')cue('blast')
  else if(e.kind==='collapse'){cue('collapse');cue('water',.28)}
  else if(e.kind==='cleared')cue('hit')
  else if(e.kind==='intercept'||e.kind==='explosion'){
    if(d?.infantry)return
    if(d?.flying){cue('intercept');cue(e.water?'water':'wreck',.56)}
    else if(d?.kind==='building'&&e.type!=='wall'){cue('building');cue('collapse',.55)}
    else cue(e.water?'water':e.type==='wall'?'blast':'wreck')
  }
}

export class SoundStage{
  constructor(){this.pending=[]}
  add(e){
    planAudio(e,item=>this.pending.push(item))
    // A very large LAN snapshot may arrive all at once after a reconnect.
    if(this.pending.length>512)this.pending.splice(0,128)
  }
  advance(t,view,play,speed){
    const q=this.pending
    if(!q.length)return
    let n=0
    for(const item of q){
      if(item.time>t+1e-6){q[n++]=item;continue}
      if(t-item.time>.24)continue
      const x=(item.p.x-view.left)*2/(view.right-view.left)-1
      const y=(item.p.y-view.top)*2/(view.bottom-view.top)-1
      const distance=Math.hypot(x,y)
      if(distance<=1.65)play(item.name,Math.max(-1,Math.min(1,x)),distance,speed*item.rate)
    }
    q.length=n
  }
}

// Keep the first hit, mortars, buildings and active payloads even when a
// formation fires at once. Old debris and ordinary tracers go first.
export function trimEffects(list,limit=240){
  if(list.length<=limit)return list
  const tiers=[[],[],[],[]]
  for(const e of list){
    const key=e.kind
    const tier=key==='super'||key==='chronoOut'||key==='chronoIn'||key==='curtain'||key==='drop'||key==='barrage'?3:
      (key==='explosion'&&DEFS[e.type].kind==='building')||key==='bomb'||e.profile?.kind==='bomb'?2:
      key==='loss'||e.profile?.kind==='gun'?0:1
    tiers[tier].push(e)
  }
  const kept=new Set()
  for(let i=tiers.length-1;i>=0&&kept.size<limit;i--){
    const batch=tiers[i]
    for(let j=batch.length-1;j>=0&&kept.size<limit;j--)kept.add(batch[j])
  }
  return list.filter(item=>kept.has(item))
}
