import {FogLayer,observedEvent} from './vision.js'
import {skyAt,skyLight,nightLights,weatherVeil} from './weather.js'
import {Imprints} from './imprints.js'
import {puff} from './atmosphere.js'
import {incoming,strikeRing} from './designator.js'
import {castField,phaseDuration,fieldArmor,deflection} from './phase-effects.js'
import {storm} from './lightning.js'
import {touchdown} from './airlift.js'
import {impact,nuclear,fallingShell,armNuclear,releaseNuclear} from './detonations.js'
import {teamColors,flagColors,slotName} from './livery.js'
import {DEFS,defFor,maxHp,weaponRange,side,allied as friendlyTo,occupiedSeats,landingPoint,visible,canPlace,relocationSite,sealsRefinery,BEACON_RADIUS,activeDropZones,DROP_ZONE_RADIUS,SUPPORT,IRON_TIME,phasePreview,canSupport,barrageShells,superFor,strikeFor} from './sim.js'
import {drawEntity,entityShadow,drawBeacon,muzzle,prepareModels} from './sprites.js'
import {Terrain} from './terrain.js'
import {facing} from './map.js'
import {bridgeSpans, terrainTarget} from './demolition.js'
import {settings,combatSound,windSound} from './audio.js'
import {ruin,ruinFloor} from './ruins.js'
import {ordnance} from './ordnance.js'
import {thrust,bombing,fallingAircraft} from './airpower.js'
import {SoundStage,planRound,trimEffects} from './engagement.js'

const heights={transport:44,submarine:34,carrier:66,shipyard:105,lab:108,phaseLab:144,superweapon:126,flak:63,bunker:38,beamTower:91,depot:72,mcv:49,assault:51,aa:52,fighter:94,cutter:37,destroyer:59,cruiser:61,heavy:36,commando:37,mortar:36,hq:180,power:123,refinery:139,barracks:83,factory:118,radar:115,airfield:134,turret:65,wall:46,heli:80,rifle:34,rocket:34,harvester:39}
Object.assign(heights,{teslaTank:58,blastCar:41,engineer:39,radTrooper:40,siegeGun:84,falcon:101,para:37,sharpshooter:40,saboteur:42,tankHunter:50})
function modelTop(e){
  const h=heights[e.type]||39
  if(e.type!=='siegeGun'&&e.type!=='tankHunter')return h
  // Keep the bar clear when the long barrel points up the screen.
  const tip=muzzle(e.type,e.turretAngle??e.angle)
  return Math.max(h,-tip.y+4-Math.abs(tip.x)*.45)
}
export const project=({x,y})=>({x:40*(x-y),y:20*(x+y)})
const inverse=(x,y)=>({x:y/40+x/80,y:y/40-x/80})
export const clamp=(v,a,b)=>Math.min(b,Math.max(a,v))
export const building=e=>DEFS[e.type].kind==='building'
const tau=2*Math.PI,rt2=Math.SQRT2
function diamond(c,x,y,size){
  c.beginPath()
  c.moveTo(x-40*size,y);c.lineTo(x,y-20*size);c.lineTo(x+40*size,y);c.lineTo(x,y+20*size);c.closePath()
}
function surface(w,h){
  const canvas=document.createElement('canvas')
  canvas.width=w;canvas.height=h
  return canvas.getContext('2d')
}
function line(c,x,y,u,v,stroke,width){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v)
  c.strokeStyle=stroke;c.lineWidth=width;c.stroke()
}
function ellipse(c,x,y,r,fill,stroke,w=1){
  c.beginPath();c.ellipse(x,y,r,r*.5,0,0,tau)
  if(fill){c.fillStyle=fill;c.fill()}
  if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke()}
}
// Most combat callouts persist across dozens of frames. Rasterise each at
// double resolution once instead of measuring and shaping the text per hit.
const labels=new Map()
const fieldFont='bold 12px "PingFang SC","Microsoft YaHei",sans-serif'
function drawLabel(pen,w,text,color){
  pen.font=fieldFont
  pen.textAlign='center';pen.textBaseline='middle'
  pen.fillStyle='#051014d9';pen.fillRect(0,0,2*w,20)
  pen.fillStyle=color;pen.fillRect(0,0,2,20);pen.fillRect(2*w-2,0,2,20)
  pen.fillText(text,w,10.5)
}
function label(c,x,y,z,text,color,live=false){
  // Aim warnings change as units enter the blast circle. Keep these on the
  // active canvas at its native resolution throughout a drag.
  if(live){
    c.save()
    c.font=fieldFont
    const w=Math.ceil(c.measureText(text).width/2)+8
    c.translate(x-w/z,y-10/z);c.scale(1/z,1/z)
    drawLabel(c,w,text,color)
    c.restore()
    return
  }
  const key=color+'|'+text
  let stamp=labels.get(key)
  if(!stamp){
    stamp=document.createElement('canvas')
    const pen=stamp.getContext('2d')
    pen.font=fieldFont
    const w=Math.ceil(pen.measureText(text).width/2)+8
    stamp.width=w*4;stamp.height=40
    pen.scale(2,2)
    drawLabel(pen,w,text,color)
    if(labels.size>=64)labels.delete(labels.keys().next().value)
    labels.set(key,stamp)
  }
  const w=stamp.width/(4*z)
  c.drawImage(stamp,x-w,y-10/z,2*w,20/z)
}

// The same soft stamps serve every shell and plume. Reusing alpha
// textures avoids allocating dozens of gradients for every frame of a firefight.
const brushes=new Map()
function brush(name){
  if(brushes.has(name))return brushes.get(name)
  const colors={
    ion:[[0,'#faffff'],[.16,'#a8faff'],[.37,'#23dfffab'],[.69,'#008cfe51'],[1,'#1655ff00']],
    flash:[[0,'#ffffff'],[.16,'#fffde1'],[.28,'#ffe784'],[.54,'#ffa735bd'],[1,'#fe380000']],
    flame:[[0,'#fff6a4'],[.29,'#ffbd42'],[.62,'#ff591dca'],[1,'#bd220100']],
    smoke:[[0,'#52504d'],[.44,'#3b3837e3'],[.7,'#343338ac'],[1,'#2a2b2e00']],
    dust:[[0,'#d6c091'],[.46,'#c3aa86b9'],[1,'#c6a57b00']],
    steam:[[0,'#fffcec'],[.5,'#fff9e7a3'],[1,'#c8b39700']],
    ash:[[0,'#211915ec'],[.52,'#402c23d7'],[.84,'#48271d6f'],[1,'#3c241900']]
  }
  const n=36, c=surface(n*2,n*2)
  const gradient=c.createRadialGradient(n,n,0,n,n,n)
  for(const [fraction,color] of colors[name])gradient.addColorStop(fraction,color)
  c.fillStyle=gradient;c.fillRect(0,0,n*2,n*2)
  brushes.set(name,c.canvas)
  return c.canvas
}
function stamp(c,name,x,y,r,alpha=1,h=r){
  if(r<=0||alpha<=0)return
  c.globalAlpha=alpha
  c.drawImage(brush(name),x-r,y-h,r*2,h*2)
  c.globalAlpha=1
}
function plume(c,x,y,size,t,phase,low){
  const count=low?4:9
  for(let i=0;i<count;i++){
    const age=(t*.7+i/count)%1
    const wind=age*(size*1.6+18)+Math.sin(i*7+phase)*size*.56
    puff(c,'soot',x+wind,y-age*(size*3+29),size*(1.08+age*1.4),.85*(1-age),age*.8,i,1.17)
  }
  puff(c,'ember',x,y-size*.41,size*1.22,.97,Math.cos(t*4+phase)*.25,phase,1.54)
  if(!low)stamp(c,'flash',x+2,y+3,size*(.86+.21*Math.sin(phase+13*t)),.76)
}
function dust(c,p,age,r,low){
  if(age<0||age>=1)return
  const n=low?7:15
  for(let i=0;i<n;i++){
    const a=tau*i/n,dx=r*(.5+.54*Math.sqrt(age))*(.93+.1*Math.sin(i*55))
    stamp(c,'dust',p.x+Math.cos(a)*dx,p.y+Math.sin(a)*dx*.5-age*19,8+age*r*.21,.79*(1-age))
  }
}
function burst(c,p,r,age,id,low){
  if(age<0||age>=1)return
  const {x,y}=p
  c.save()
  // Horizontal shock front on the ground, hot column moving upward.
  if(age<.54){
    const wave=Math.sqrt(age/.54)
    c.globalAlpha=1-wave
    ellipse(c,x,y,r*1.92*wave,'#f5cf6520','#ffedb2ad',r*.15*(1-wave)+1)
    c.globalAlpha=1
  }
  if(age<.22)stamp(c,'flash',x,y-7,r*1.95,1-age/.22)
  const steps=low?5:11
  for(let i=0;i<steps;i++){
    const a=2.4*i+id,scale=.61+Math.sin(4*a)*.21
    const vx=Math.cos(a)*scale*r,vy=Math.sin(a)*scale*r*.5
    const u=x+vx*Math.sqrt(age),v=y+vy*Math.sqrt(age)-r*(.12+age*(.7+scale*.35))
    const width=r*(.19+age*.4)*(.8+scale*.35)
    stamp(c,'smoke',u,v,width,(1-age)*.92)
    if(age<.68){
      const q=1-age/.68
      stamp(c,'flame',u,v,r*(q*.3+.16),q)
    }
    // Sparks and fragments use the same gravity and different polar speeds.
    const flight=age*(1.26+.25*Math.sin(i))
    if(flight>=1)continue
    const px=x+vx*flight*2.4,py=y+vy*flight*2.4-r*flight*(1-flight)*4.7
    c.globalAlpha=1-flight
    line(c,px,py,px-vx*.12,py-vy*.12+r*(1-2*flight)*.19,i%3?'#ffd354':'#282626',i%3?2:4)
  }
  if(age<.48)stamp(c,'flash',x,y-age*r*.7,r*(1.4-age*2),1-age/.48)
  c.restore()
}
function shotEvent(e,g){
  const origin=project(e),d=project({x:e.tx,y:e.ty})
  const angle=Math.atan2(e.ty-e.y,e.tx-e.x)
  const red=g.factions[e.owner]==='soviet',type=e.type,weapon=defFor(g,e.owner,type)
  const tip=muzzle(type,angle,red)
  const p=e.jump?{x:origin.x,y:origin.y-(DEFS[e.jumpFrom]?.kind==='building'?34:14)}:{x:origin.x+tip.x,y:origin.y+tip.y}
  const end={x:d.x,y:d.y-(['fighter','falcon'].includes(e.targetType)?68:e.targetType==='heli'?55:e.targetType==='wall'?22:DEFS[e.targetType]?.kind==='building'?34:14)}
  if(e.kind==='link')end.y=d.y+tip.y
  const discharge=red&&(type==='turret'||type==='commando')
  const light=['rifle','para','sharpshooter','scout','harvester','mcv'].includes(type)||!red&&['commando','bunker','cutter'].includes(type)
  const arc=type==='arty'||type==='siegeGun'||red&&['mortar','cruiser'].includes(type)?Math.min(150,Math.hypot(d.x-p.x,d.y-p.y)*.46):
    ['rocket','destroyer'].includes(type)||!red&&['aa','flak','fighter','falcon'].includes(type)||red&&type==='heli'?31:0
  const beam=!red&&(weapon.pierce||type==='heavy')
  return {...e,discharge,red,p,end,light,arc,beam,flame:!!weapon.cone,pierce:e.targetType==='wall'?0:weapon.pierce||0,
    salvo:type==='arty'&&red,flight:weapon.cone?.38:beam?.22:light?.11:arc>42?.39:arc?.285:.185}
}
function opticalPulse(c,e,t,low){
  const relay=e.kind==='link',{p,end}=e
  const u=clamp(t/(relay?.33:.51),0,1)
  if(u===1)return
  const intensity=1-u*u,core=(relay?2:4)*(1-u*.7)
  const f=Math.min(1,6*u)
  const x=p.x+(end.x-p.x)*f,y=p.y+(end.y-p.y)*f
  c.save()
  c.globalAlpha=intensity
  c.globalCompositeOperation='lighter'
  c.lineCap='round'
  if(!low){
    const blend=c.createLinearGradient(p.x,p.y,x,y)
    blend.addColorStop(0,relay?'#a655ff94':'#23acff87')
    blend.addColorStop(.36,'#12175514')
    blend.addColorStop(1,'#38b8ff66')
    line(c,p.x,p.y,x,y,blend,core*5)
  }
  // The violet feeds meet at the crown. A thicker cyan ray leaves it.
  if(!low)line(c,p.x,p.y,x,y,relay?'#7033ff33':'#1463ff40',9*core)
  line(c,p.x,p.y,x,y,relay?'#957fffbb':'#10dfff99',3.1*core)
  line(c,p.x,p.y,x,y,relay?'#fbecff':'#fcffff',core)
  c.restore()
  stamp(c,'ion',p.x,p.y,relay?23:42,intensity)
  stamp(c,'ion',x,y,relay?30:51,intensity)
  if(!low){
    stamp(c,'ion',p.x,p.y,relay?32:64,intensity,3)
    if(!relay){
      stamp(c,'flash',x,y,20,intensity)
      c.save()
      c.globalAlpha=intensity
      c.globalCompositeOperation='lighter'
      for(let i=0;i<12;i++){
        const a=i*2.4+e.id,k=18+(i%4)*9,dx=Math.cos(a)*k,dy=Math.sin(a)*k*.68-16
        line(c,x+dx*u,y+dy*u,x+dx*(u+.13),y+dy*(u+.13),'#9cffff',1.7)
      }
      c.restore()
    }
  }
}
// A fast ionisation front, a second pulse and a fine, fading corona.
// Sample the same path for the halo and filament. Branches use the hit
// position as their source, so the secondary arc never returns to the coil.
function coilArc(c,e,t,low,reduced){
  const {p,end,jump}=e
  const age=t-(jump?.055:0)
  if(age<0||age>.37)return
  const dx=end.x-p.x,dy=end.y-p.y,L=Math.hypot(dx,dy)||1
  const seed=e.id*73+(reduced?0:Math.floor(age*23)*49)
  const n=clamp(Math.ceil(L/(low?13:5)),7,68)
  const size=jump?.65:1,fade=(1-age/.37)**1.6
  const pulse=reduced?1:.77+.23*Math.cos(age*61)
  c.save()
  c.globalCompositeOperation='lighter'
  c.lineJoin=c.lineCap='round'
  // A slow bow with high-frequency kinks and thin, irregular side
  // streamers. All levels are drawn from the same tick and event number.
  const core=new Path2D(),streamers=new Path2D()
  core.moveTo(p.x,p.y)
  for(let i=1;i<=n;i++){
    const f=i/n,k=seed+i*16.27
    const bend=(Math.sin(k*k)*4.2+Math.cos(k*.018)*10+Math.sin(k*.006)*15)*size*Math.sin(f*Math.PI)
    const x=p.x+dx*f-bend*dy/L,y=p.y+dy*f+bend*dx/L
    core.lineTo(x,y)
    if(!low&&!jump&&i>4&&i<n-5&&Math.cos(k*k)>.92){
      const v=(i%2?1:-1)*.68
      streamers.moveTo(x,y)
      for(let j=1;j<8;j++){
        const u=j*5+Math.sin(k*j)*4,w=j*v*7+Math.cos(k+j*j)*6
        streamers.lineTo(x+(dx*u-dy*w)/L,y+(dy*u+dx*w)/L)
      }
    }
  }
  c.globalAlpha=fade*pulse
  function channel(color,w,path=core){c.lineWidth=w*size;c.strokeStyle=color;c.stroke(path)}
  if(!low){
    channel('#4538ea20',20)
    channel('#403afa34',11)
    channel('#504dff66',3,streamers)
    channel('#a8deff',.75,streamers)
  }
  channel('#294dffa3',5.4)
  channel('#63bfff',2.6)
  channel('#efffff',1.15)
  stamp(c,'ion',p.x,p.y,38*size,.66*fade*pulse)
  stamp(c,'ion',end.x,end.y,64*size,.6*fade)
  stamp(c,'flash',end.x,end.y,17*size,.7*fade*pulse)
  c.globalAlpha=fade
  if(!low&&!reduced)for(let i=0;i<9;i++){
    const a=e.id+i*2.4,v=(80+i*18)*size,x=end.x+Math.cos(a)*v*age,y=end.y+Math.sin(a)*v*age+240*age*age
    line(c,x,y,x+Math.cos(a)*6,y+Math.sin(a)*6,'#a9eaff',1.5)
  }
  c.restore()
}
function tracer(c,e,t,low,reduced){
  if(e.type==='teslaTank')return coilArc(c,e,t,low,reduced)
  if(e.profile?.kind==='bomb')return bombing(c,e,t,low,reduced)
  if(ordnance(c,e,t,low,reduced))return
  if(e.type==='beamTower')return opticalPulse(c,e,t,low)
  const {p,end,flight}=e
  const k=clamp(t/flight,0,1),dx=end.x-p.x,dy=end.y-p.y
  if(e.type==='radTrooper'){
    c.save()
    c.globalAlpha=1-k*.87
    line(c,p.x,p.y,end.x,end.y,'#8af62880',7)
    line(c,p.x,p.y,end.x,end.y,'#dfffa7',2)
    ellipse(c,end.x,end.y,6+22*k,'#caff3230','#d5ff52',2)
    c.restore()
    return
  }
  if(t<flight){
    if(e.beam){
      const dist=Math.max(1,Math.hypot(dx,dy*2)),extend=e.pierce*rt2*40/dist
      const r=e.type==='heavy'?2.4:e.type==='cruiser'?6:4
      const travel=Math.min(1,k*4)*(1+extend),x=p.x+dx*travel,y=p.y+dy*travel
      c.save()
      c.globalAlpha=Math.max(0,1-k*k)
      line(c,p.x,p.y,x,y,'#267bff58',6*r)
      line(c,p.x,p.y,x,y,'#00d2ffa6',2.8*r)
      line(c,p.x,p.y,x,y,'#fcffff',r)
      c.restore()
      stamp(c,'ion',p.x,p.y,12*r,1-k)
      stamp(c,'ion',x,y,10*r,1-k)
      return
    }
    if(e.flame){
      const n=low?8:19
      for(let j=0;j<n;j++){
        const f=k*1.6-j/n*.76
        if(f<0||f>1.1)continue
        const a=j*2.4+e.id
        const x=p.x+dx*f+Math.cos(a)*24*f
        const y=p.y+dy*f+Math.sin(a)*15*f-16*f*f
        puff(c,f>.88?'soot':'ember',x,y,8+f*33,(1-.56*f)*.95,a,j)
        if(!low)stamp(c,'flash',x,y,3+f*11,.71*(1-f))
      }
      return
    }
    if(e.discharge){
      let a=p.x,b=p.y
      for(let i=1;i<=14;i++){
        const f=i/14,u=i===14?0:Math.sin(i*17+Math.floor(t*37)*56+e.id)*10
        const x=p.x+dx*f+u,y=p.y+dy*f-u*.76
        line(c,a,b,x,y,'#3876ff9c',10)
        line(c,a,b,x,y,'#85d9ffec',4.5)
        line(c,a,b,x,y,'#f5ffff',1.7)
        a=x;b=y
      }
      stamp(c,'flash',p.x,p.y,22)
      stamp(c,'flash',end.x,end.y,20)
      return
    }
  }else{
    const u=(t-flight)/.21
    if(u<1)stamp(c,'flash',end.x,end.y,23*(1-u*.65),1-u)
  }
}
function wreck(c,e,t,low){
  if(t<0||e.water||DEFS[e.type]?.flying)return
  if(e.kind==='explosion'&&!DEFS[e.type].infantry)return ruinFloor(c,e,t,low)
  const {x,y}=e.p
  const ground=e.kind==='barrage',r=ground?37:13
  const alpha=clamp((e.duration-t)/2,0,1)
  stamp(c,'ash',x,y,r*1.35,ground?alpha*.16:alpha,r*.68)
  if(!ground)return
  c.save()
  c.translate(x,y);c.globalAlpha=alpha
  for(let i=0;i<(low?4:9);i++){
    const a=i*2.4+e.id,dist=r*(.64+.32*Math.sin(i*4.6+e.id))
    const px=Math.cos(a)*dist,py=Math.sin(a)*dist*.5,size=r*(.03+(i%4)*.022)
    c.fillStyle=i%2?'#302f2e':'#181e22';c.fillRect(px,py,size*1.8,size)
    c.fillStyle='#76604e';c.fillRect(px,py,size,1.5)
  }
  c.restore()
}
function rankMark(c,x,y,z,rank){
  c.save();c.translate(x,y);c.scale(1/z,1/z)
  for(let i=0;i<rank;i++){
    c.beginPath();c.moveTo(-4,-i*4);c.lineTo(0,-i*4-2.5);c.lineTo(4,-i*4)
    c.strokeStyle='#241e12';c.lineWidth=4;c.stroke()
    c.strokeStyle=rank===3?'#fff09c':'#fbc756';c.lineWidth=2;c.stroke()
  }
  c.restore()
}


function splash(c,p,age,id,low){
  if(age>1)return
  const u=Math.sqrt(age)
  c.save()
  c.globalAlpha=1-age
  ellipse(c,p.x,p.y,68*u,'#defbff32','#e4ffff',3)
  ellipse(c,p.x,p.y,53*u,null,'#b7f9ff',1.5)
  for(let j=0;j<(low?6:15);j++){
    const a=id+j*2.4,x=p.x+Math.cos(a)*56*age
    const y=p.y+Math.sin(a)*28*age-age*(1-age)*(212+Math.sin(3*a)*125)
    stamp(c,'steam',x,y,7+age*4,.86*(1-age),18)
  }
  c.restore()
}

function beacon(c,b,z,t,low,units,teams){
  const p=project(b),r=BEACON_RADIUS*40*rt2
  const ownerColor=teams[b.owner]||'#f8c353'
  const color=b.contested?'#ff744b':teams[b.capturing]||ownerColor
  const active=b.owner!=null&&!b.contested&&b.capturing==null
  c.save()
  ellipse(c,p.x,p.y,r,color+'14','#121b22a8',3/z)
  c.setLineDash([12/z,6/z])
  ellipse(c,p.x,p.y,r,null,color+'bf',1.5/z)
  c.setLineDash([])
  if(!low){
    const wave=t*.41%1
    c.globalAlpha=.68*(1-wave)
    ellipse(c,p.x,p.y,r*(.28+.7*wave),null,color,2/z)
    c.globalAlpha=1
  }
  if(b.progress>0){
    c.beginPath()
    c.ellipse(p.x,p.y,r,r*.5,0,-tau*.25,tau*(b.progress-.25))
    c.strokeStyle=color;c.lineWidth=4/z;c.stroke()
  }
  c.translate(p.x,p.y-7)
  // This tower spans a passable crossing. Fade it slightly while the army
  // moves through its footprint, keeping the capture indicator readable.
  if(units.some(e=>{
    const q=project(e)
    return Math.abs(q.x-p.x)<40&&q.y>p.y-105&&q.y<p.y+31
  }))c.globalAlpha=.65
  drawBeacon(c,t,ownerColor,b.progress,active)
  c.globalAlpha=1
  const status=b.contested?'争夺中':b.capturing!=null?'占领 '+Math.floor(b.progress*100)+'%':'中继站'
  label(c,0,-124-12/z,z,status,color)
  c.restore()
}
const eventDuration={...phaseDuration,loss:.85,link:.33,detonation:1.6,collapse:1.5,cleared:.86,restored:1.8,bomb:1.6,intercept:2.2,landed:.65,super:4.8,shot:.62,explosion:10,barrage:6,capture:1.4,veteran:1.4,deposit:1.6,build:.85,drop:1.4}
function effect(c,e,t,z,low,teams,reduced=false,faction){
  const age=t-e.time,p=e.p
  if(age<0||age>=e.duration)return
  switch(e.kind){
    case 'loss':{
      if(!settings.damageNumbers)return
      const f=age/e.duration
      c.save()
      c.translate(p.x,p.y-modelTop(e))
      c.scale(1/z,1/z)
      c.globalAlpha=Math.min(1,(1-f)*3)
      c.lineJoin='round';c.textAlign='center'
      c.font='bold 13px system-ui,sans-serif'
      c.lineWidth=3;c.strokeStyle='#0b0d13e6'
      c.fillStyle=e.friendly?'#ffa296':'#ffe48a'
      const value='−'+e.value,x=e.offset*12*f,y=e.labelY
      c.strokeText(value,x,y);c.fillText(value,x,y)
      c.restore()
      return
    }
    case 'chronoIn':case 'chronoOut':case 'curtain':return castField(c,e,age,low,reduced)
    case 'super':return (e.red?nuclear:storm)(c,e,age,z,low,reduced)
    case 'detonation':return impact(c,e,age,DEFS[e.type].splash*30,low,reduced)
    case 'cleared':return burst(c,p,28,age/e.duration,e.id,low)
    case 'collapse':{
      const u=age/e.duration
      burst(c,p,74,u,e.id,low)
      for(const j of [-1,0,1])splash(c,{x:p.x+54*j,y:p.y-27*j},u,e.id+j,low)
      return
    }
    case 'restored':{
      const u=age/e.duration
      c.save()
      c.globalAlpha=Math.min(1,(1-u)*3)
      ellipse(c,p.x,p.y,45+u*57,null,'#6dfdb5',2/z)
      label(c,p.x,p.y-(e.type==='bridge'?20:heights[e.type]||60)-(15+30*u)/z,z,
        e.type==='bridge'?'桥梁已恢复通行':'建筑已修复','#a6ffb2')
      c.restore()
      return
    }
    case 'link':
    case 'shot':
      tracer(c,e,age,low,reduced)
      if(e.deflected)deflection(c,e,age,low,reduced)
      return
    case 'intercept':return fallingAircraft(c,e,age,low,reduced,teams[e.owner],faction)
    case 'landed':return dust(c,p,age/.65,26,low)
    case 'bomb':return bombing(c,e,age,low,reduced)
    case 'barrage':return impact(c,e,age,57,low,reduced)
    case 'explosion':{
      const d=DEFS[e.type]
      if(d.infantry)return burst(c,p,17,age/.79,e.id,low)
      if(d.flying)return fallingAircraft(c,e,age,low,reduced,teams[e.owner],faction)
      if(e.water&&d.kind!=='building')return impact(c,e,age,58,low,reduced)
      return ruin(c,e,age,low,reduced,teams[e.owner],faction)
    }
    case 'drop':return touchdown(c,e,age,z,low,reduced)
    case 'capture':{
      const u=age/e.duration
      c.save();c.globalAlpha=1-u
      ellipse(c,p.x,p.y,BEACON_RADIUS*40*rt2*u,null,teams[e.owner],4/z)
      c.restore()
      break
    }
    case 'build':{
      const size=DEFS[e.type].size,u=age/e.duration
      dust(c,p,u,size*38,low)
      c.save();c.globalAlpha=1-u
      diamond(c,p.x,p.y,size+.22*u)
      c.strokeStyle='#adffda';c.lineWidth=3/z;c.stroke()
      c.restore()
      break
    }
    case 'deposit':{
      const u=age/e.duration
      c.save()
      c.globalAlpha=Math.min(1,(1-u)*3)
      label(c,p.x,p.y-36-(13+20*u)/z,z,'+$'+Math.round(e.value),e.gems?'#ffa2fe':'#ffe274')
      c.restore()
      break
    }
    case 'veteran':{
      const u=age/e.duration
      c.save();c.globalAlpha=Math.min(1,(1-u)*2.3)
      label(c,p.x,p.y-44-(20+26*u)/z,z,'晋升 '+e.rank+' 级','#ffda63')
      c.restore()
    }
  }
}

export class World {
  constructor(canvas,game,owner){
    this.game=game
    this.canvas=canvas
    this.c=canvas.getContext('2d',{alpha:false})
    this.owner=owner
    this.size=game.size
    this.teams=teamColors(game)
    this.flags=flagColors(game)
    prepareModels(this.teams,game.factions)
    this.terrain=new Terrain(game.seed)
    this.fog=new FogLayer(game,owner)
    this.lastEvent=0
    this.effects=[]
    this.stage=new SoundStage()
    this.pendingLoss=[]
    this.finishTime=0
    this.waterAt=(x,y)=>this.terrain.map[Math.floor(x)+this.size*Math.floor(y)]==='water'
    this.budget=0
    this.recovery=0
    this.throttle=false
    this.shells=new Map()
    this.recoil=new Map()
    this.coarse=!!window.matchMedia?.('(pointer:coarse)').matches
    this.imprints=new Imprints(this.coarse)
    this.marks=[]
    this.drawn=[]
    this.history=new Map()
    this.resize()
    // Avoid forcing synchronous layout on every animation frame during a drag.
    if(typeof ResizeObserver==='function'){
      this.watchSize=new ResizeObserver(()=>this.resize())
      this.watchSize.observe(canvas)
    }
    this.zoom=clamp(Math.min(this.w/965,this.h/680),.51,1.48)
    this.base(game)
  }
  resize(){
    const {clientWidth:w,clientHeight:h}=this.canvas
    const dpr=Math.min(window.devicePixelRatio||1,this.coarse?1.5:1.65,Math.sqrt((this.coarse?1900000:8300000)/(w*h)))
    if(!w||!h||this.w===w&&this.h===h&&this.dpr===dpr)return
    this.w=w;this.h=h;this.dpr=dpr
    this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr)
  }
  base(g){
    const hq=g.entities.find(e=>e.owner===this.owner&&e.type==='hq')||g.entities.find(e=>e.owner===this.owner)
    if(hq){
      this.cam=project(hq)
      const corner=facing(g.corners?.[this.owner]??side(this.owner,g))
      this.cam.x+=[100,-89,-6,6][corner]
      this.cam.y-=[57,2,88,-88][corner]
    }else this.cam=project(g.beacon)
  }
  pan(dx,dy){
    const pos=inverse(this.cam.x+dx/this.zoom,this.cam.y+dy/this.zoom)
    this.cam=project({x:clamp(pos.x,0,this.size),y:clamp(pos.y,0,this.size)})
  }
  scale(f,p){
    const old=this.zoom
    this.zoom=clamp(this.zoom*f,.32,2.25)
    this.pan((p.x-this.w/2)*(this.zoom/old-1),(p.y-this.h/2)*(this.zoom/old-1))
  }
  from(p){return inverse((p.x-this.w/2)/this.zoom+this.cam.x,(p.y-this.h/2)/this.zoom+this.cam.y)}
  to(e){
    const p=project(e)
    return {x:(p.x-this.cam.x)*this.zoom+this.w/2,y:(p.y-this.cam.y)*this.zoom+this.h/2}
  }
  get view(){const dx=this.w/2/this.zoom,dy=this.h/2/this.zoom
    return {left:this.cam.x-dx,top:this.cam.y-dy,right:this.cam.x+dx,bottom:this.cam.y+dy}}
  groundTarget(p,touch=false){
    const g=this.game
    const sample=(dx,dy)=>{
      const pos=this.from({x:p.x+dx,y:p.y+dy})
      return terrainTarget(g,pos.x,pos.y)
    }
    // The deck is elevated eight pixels. A click in a tree's crown should
    // reach the trunk even when its bitmap extends past the cell diamond.
    const deck=sample(0,8*this.zoom),base=sample(0,0)
    if(deck?.type==='bridge')return deck
    if(base)return base
    for(const height of [22,39,54]){
      const t=sample(0,height*this.zoom)
      if(t?.type==='tree'&&Math.abs(this.to(t).x-p.x)<21*this.zoom+(touch?8:0))return t
    }
    if(touch)for(const [x,y] of [[0,11],[0,-11],[-11,0],[11,0]]){
      const t=sample(x,y)
      if(t)return t
    }
    return null
  }
  pick(p,touch,buildingsOnly=false){
    let result=null,barrel=null,best=1
    for(const e of this.drawn){
      if(buildingsOnly&&!building(e))continue
      const s=this.to(e),d=DEFS[e.type],b=building(e),z=this.zoom
      const dy=(p.y-s.y)/z,dx=(p.x-s.x)/z
      if(b){
        const pad=touch&&d.size===1?6/z:0
        const w=40*d.size+3+pad
        if(Math.abs(dx)<w&&dy<w/2-Math.abs(dx)*.46&&dy>-(heights[e.type]||45)-pad+Math.abs(dx)*.5&&best>=1)result=e
      }else{
        const minimum=(touch?21:10)/z
        const rx=Math.max(minimum,d.infantry?13:e.type==='carrier'?62:d.naval||e.type==='falcon'?42:31)
        const ry=Math.max(minimum,e.type==='falcon'?32:d.flying?29:21)
        const score=(dx/rx)**2+((dy+(d.flying?(e.type==='heli'?52:68):d.infantry?16:12))/ry)**2
        if(score<best){best=score;result=e}
      }
      // Only use the barrel when no unit itself occupies the touched point.
      if((e.type==='siegeGun'||e.type==='tankHunter')&&!result){
        const h=e.type==='siegeGun'?48:21
        const {x,y}=muzzle(e.type,e.turretAngle??e.angle),vy=y+h
        const f=clamp((dx*x+(dy+h)*vy)/(x*x+vy*vy||1),0,1)
        if(Math.hypot(dx-f*x,dy+h-f*vy)<(touch?13:8))barrel=e
      }
    }
    return result||barrel
  }
  destroy(){
    this.watchSize?.disconnect()
    this.terrain.destroy()
    releaseNuclear()
    this.fog.destroy()
    this.canvas.width=1
    this.history.clear()
    this.recoil.clear()
  }
  // Simulation snapshots arrive at 20Hz offline and 10Hz over LAN. Render
  // between consecutive authoritative positions using a separate frame clock.
  update(b,delta){
    const g=b.g
    this.fog.update(g)
    const newTick=this.contactRevision!==this.fog.revision
    this.contactRevision=this.fog.revision
    this.game=g
    this.terrain.sync(g)
    if(newTick){
      // An early LAN packet can arrive halfway through the previous move.
      // Continue from the in-flight position instead of jumping to its end.
      const blend=b.send&&this.span?clamp(this.fraction+delta*1.5/this.span,.35,1):1
      this.span=clamp(g.time-(this.tick??g.time),.05,.17)
      this.tick=g.time
      this.elapsed=0
      this.alive=this.fog.contacts
      const present=new Set()
      for(const e of this.alive){
        if(building(e))continue
        present.add(e.id)
        const prev=this.history.get(e.id)
        // Snap after a jump, e.g. a long disconnect or visual contact regained.
        const smooth=prev&&!(e.phaseUntil>g.time)&&Math.abs(prev.x-e.x)+Math.abs(prev.y-e.y)<2
        if(smooth&&e.moving)this.imprints.travel(e,prev,g.time,this.terrain)
        this.history.set(e.id,{
          fromX:smooth?prev.fromX+(prev.x-prev.fromX)*blend:e.x,
          fromY:smooth?prev.fromY+(prev.y-prev.fromY)*blend:e.y,
          x:e.x,y:e.y,gap:smooth?prev.gap:null,odd:smooth?prev.odd:null
        })
      }
      this.imprints.trim(g.time)
      for(const id of this.history.keys())if(!present.has(id))this.history.delete(id)
      for(const [id,t] of this.recoil)if(g.time-t>.3)this.recoil.delete(id)
      // The strike marker expires on the first impact. Keep the remaining
      // six trajectories until their individual scheduled landing times.
      for(const [id,shells] of this.shells)if(shells[shells.length-1].time<g.time)this.shells.delete(id)
      // Start decoding during the five-second warning, even if the player
      // pans to the target only after launch.
      if(g.strikes?.some(s=>s.kind==='super'&&g.factions[s.owner]==='soviet'))armNuclear()
      for(const s of g.strikes||[])if(s.kind==='barrage'&&!this.shells.has(s.id)){
        this.shells.set(s.id,barrageShells(s).map(k=>({...project(k),owner:k.owner,time:k.time})))
      }
      this.effects=this.effects.filter(e=>g.time-e.time<e.duration)
      this.pendingLoss=this.pendingLoss.filter(hit=>hit.time>g.time)
      const arrivals=new Map()
      for(const e of g.events){
        if(e.id<=this.lastEvent)continue
        this.lastEvent=e.id
        const duration=eventDuration[e.kind]
        if((!duration&&e.kind!=='sortie')||e.kind==='deposit'&&(e.owner!==this.owner||!e.value))continue
        if(observedEvent(g,this.owner,e,this.alive)!==e)continue
        const item=e.kind==='shot'||e.kind==='link'?shotEvent(e,g):{...e,p:project(e),red:g.factions[e.owner]==='soviet'}
        if(e.kind==='sortie'){this.stage.add(item);continue}
        item.duration=duration
        if(e.kind==='shot'||e.kind==='bomb'){
          planRound(item,this.waterAt)
          arrivals.set(e.id,item)
        }else if(e.cause!=null){
          const round=arrivals.get(e.cause)
          if(round?.profile)item.time+=round.flight
        }
        if(e.kind==='loss'){
          if(item.time>g.time)this.pendingLoss.push(item)
          if(!settings.damageNumbers)continue
          item.friendly=friendlyTo(e.owner,this.owner,g)
          item.offset=(e.id%3)-1
        }
        if(e.kind==='super')item.radius=superFor(g,e.owner).radius
        if(e.kind==='shot')this.recoil.set(e.source,e.time)
        if(e.kind==='barrage'||e.kind==='explosion'||e.kind==='super'||e.kind==='intercept')item.water=this.waterAt(e.x,e.y)
        this.stage.add(item)
        if(!item.deflected)this.imprints.hit(item,this.terrain)
        this.effects.push(item)
      }
      // Bound work even when many units are firing simultaneously.
      this.effects=trimEffects(this.effects)
    }else this.elapsed+=delta*(b.send?1.5:1)
    this.fraction=b.send?clamp(this.elapsed/this.span,0,1):clamp((b.accum??this.elapsed)/.05,0,1)
    this.time=g.time+(this.finishTime||this.fraction*(b.send?this.span:.05))
  }
  fogOfWar(g){
    this.fog.paint(this.c,0,0,40,20)
  }
  buildArea(g,type,interacting=false){
    // A teammate can deploy an HQ or sell a building while we pan. Refresh
    // immediately for those changes and when jumping to a different base.
    const anchors=g.entities.filter(e=>building(e)&&e.hp>0&&e.type!=='wall'&&friendlyTo(e.owner,this.owner,g))
    const anchorIds=(g.landVersion||0)+'/'+anchors.map(e=>e.id).join(','),v=this.view,old=this.grid
    if(old?.type!==type||old.anchorIds!==anchorIds||!interacting&&g.time-old.time>.25||
       v.left<old.left+40||v.right>old.right-40||v.top<old.top+20||v.bottom>old.bottom-20){
      // Skip offscreen footprints on distant allied shores. Keep a margin
      // around the camera so a continuous drag can reuse the current path.
      const left=v.left-400,right=v.right+400,top=v.top-200,bottom=v.bottom+200
      const size=DEFS[type].size, shift=size%2*.5, cells=new Set(), path=new Path2D()
      for(const e of anchors){
        const r=(type==='shipyard'?18:7)+(size+DEFS[e.type].size)/2
        const center=project(e)
        if(center.x+80*r<left||center.x-80*r>right||center.y+40*r<top||center.y-40*r>bottom)continue
        for(let j=Math.ceil(e.y-r-shift);j<=e.y+r-shift;j++)for(let i=Math.ceil(e.x-r-shift);i<=e.x+r-shift;i++){
          if(i<0||j<0||i>=this.size||j>=this.size)continue
          if((i-j)*40<left||(i-j)*40>right||(i+j+2*shift)*20<top||(i+j+2*shift)*20>bottom)continue
          const key=j*this.size+i
          if(cells.has(key))continue
          cells.add(key)
          const x=i+shift,y=j+shift
          if(type==='shipyard'){
            // The three water tiles may be corners of the 3×3 footprint.
            const map=this.terrain.map
            let wet=0
            for(let row=key-this.size;row<=key+this.size;row+=this.size)
              wet+=(map[row-1]==='water')+(map[row]==='water')+(map[row+1]==='water')
            if(wet<3)continue
          }
          if(!canPlace(g,this.owner,type,x,y))continue
          const p=project({x,y})
          path.moveTo(p.x-38,p.y);path.lineTo(p.x,p.y-19);path.lineTo(p.x+38,p.y);path.lineTo(p.x,p.y+19);path.closePath()
        }
      }
      this.grid={type,path,time:g.time,anchorIds,left,right,top,bottom}
    }
    this.c.fillStyle='#4dffe229';this.c.strokeStyle='#c5fff980'
    this.c.lineWidth=.8/this.zoom
    this.c.fill(this.grid.path);this.c.stroke(this.grid.path)
  }
  repairZone(e,range,off){
    const c=this.c,z=this.zoom,p=project(e),r=range*40*rt2
    const color=off?'#ffbb72':'#7cffe0'
    c.save()
    c.beginPath();c.ellipse(p.x,p.y,r,r/2,0,0,tau)
    c.fillStyle=color+'13';c.fill();c.strokeStyle=color;c.lineWidth=1.7/z
    c.setLineDash([10/z,5/z]);c.stroke()
    c.fillStyle=color
    for(let i=0;i<8;i++){
      const x=p.x+Math.cos(i*tau/8)*r,y=p.y+Math.sin(i*tau/8)*r/2
      c.fillRect(x-5/z,y-1.5/z,10/z,3/z)
      c.fillRect(x-1.5/z,y-5/z,3/z,10/z)
    }
    label(c,p.x,p.y+r/2-16/z,z,(off?'停机 · ':'')+'维修半径 '+range+' 格',color)
    c.restore()
  }
  ring(e,r){
    const {x,y}=project(e),c=this.c
    c.save()
    c.beginPath();c.ellipse(x,y,Math.SQRT2*40*r,Math.SQRT2*20*r,0,0,tau)
    c.fillStyle='#ebd8850c';c.fill()
    c.strokeStyle='#fff2acbd';c.setLineDash([7,6]);c.lineWidth=1.5/this.zoom;c.stroke()
    c.restore()
  }
  towerLinks(g,point){
    const {linkRange}=DEFS.beamTower
    const eligible=e=>e.type==='beamTower'&&e.id!==point.id&&friendlyTo(e.owner,this.owner,g)&&
      !e.offline&&!(e.disabledUntil>g.time)&&Math.hypot(e.x-point.x,e.y-point.y)<=linkRange
    const c=this.c,p=project(point),z=this.zoom,h=muzzle('beamTower').y
    c.save()
    c.setLineDash([4/z,6/z]);c.lineDashOffset=-g.time*21/z
    for(const e of g.entities)if(eligible(e)){
      const q=project(e)
      line(c,q.x,q.y+h,p.x,p.y+h,'#afeaffdb',1.5/z)
    }
    c.restore()
  }
  // Only bridge adjacent sections already in the visible draw list. No
  // stale connection or hidden neighbour is retained when a wall falls.
  wallSeams(e,seen){
    const c=this.c,p=project(e),i=e.y*this.size+e.x
    seen.set(i,e.owner)
    for(const dir of [-1,1]){
      if((dir<0?e.x:e.y)<1||seen.get(i-(dir<0?1:this.size))!==e.owner)continue
      const x=p.x+dir*20,y=p.y-43
      line(c,x-dir*11,y+6,x+dir*11,y-5,'#161a1d',11)
      line(c,x-dir*10,y+4,x+dir*10,y-6,'#a29e88',8)
      line(c,x-dir*10,y+4,x+dir*10,y-6,'#474b48',5)
      line(c,x-dir*9,y+3,x+dir*9,y-6,this.teams[e.owner],2.5)
    }
  }
  placement(g,type,point,movingHQ=null,walls=null){
    const c=this.c,s=DEFS[type].size
    const {x,y}=project(point)
    const valid=movingHQ?relocationSite(g,movingHQ,point.x,point.y):canPlace(g,this.owner,type,point.x,point.y)
    const blocked=valid&&sealsRefinery(g,this.owner,type,point.x,point.y,walls?.extra)
    if(walls?.cost){
      c.save()
      for(const cell of walls.extra){
        const a=project(cell)
        diamond(c,a.x,a.y,1)
        c.fillStyle=walls.short?'#fa6b4990':blocked?'#ffaf358f':'#70ffe880'
        c.strokeStyle=walls.short?'#ffa589':blocked?'#ffcb77':'#bdfff9'
        c.lineWidth=1.5/this.zoom;c.fill();c.stroke()
        c.save();c.translate(a.x,a.y);c.globalAlpha=.52
        drawEntity(c,{type},g.time,this.teams[this.owner],true,g.factions[this.owner])
        c.restore()
      }
      c.restore()
      label(c,x,y-40-14/this.zoom,this.zoom,walls.short?'还差 $'+Math.ceil(walls.cost-walls.money):'补 '+walls.extra.length+' 段 · $'+walls.cost,walls.short?'#ff9976':'#afffeb')
    }
    c.save()
    const def=defFor(g,this.owner,type)
    if(def.range)this.ring(point,def.range)
    if(def.repairRadius)this.repairZone(point,def.repairRadius,false)
    if(valid&&def.linkRange)this.towerLinks(g,point)
    c.lineWidth=1.5/this.zoom
    for(let i=0;i<s;i++)for(let j=0;j<s;j++){
      diamond(c,x+(i-j)*40,y+(i+j-s+1)*20,1)
      c.fillStyle=blocked?'#ffaf358f':valid?'#70ffe880':'#ff332999';c.strokeStyle=blocked?'#ffcb77':valid?'#bdfff9':'#ffd4cd'
      c.fill();c.stroke()
    }
    c.translate(x,y)
    c.globalAlpha=.63
    drawEntity(c,{type},g.time,this.teams[this.owner],false,g.factions[this.owner])
    c.restore()
    if(movingHQ){
      const origin=project(movingHQ),color=valid?'#9fffd5':'#ff977a'
      c.save();c.setLineDash([8/this.zoom,6/this.zoom]);line(c,origin.x,origin.y,x,y,color,2/this.zoom);c.restore()
      const v=this.view,z=this.zoom
      label(c,clamp(x,v.left+62/z,v.right-62/z),clamp(y-119-16/z,v.top+55/z,v.bottom-55/z),
        z,valid?'松开后自动迁移':'需要 4×4 陆地',color,true)
    }else if(blocked)label(c,x,y+20*s+17/this.zoom,this.zoom,'将封住矿厂入口','#ffcb77')
  }
  productionPennant(e){
    const {x,y}=project(e),z=this.zoom,c=this.c
    // Keep the pennant just outside the health bar and its repair marker.
    c.save()
    c.translate(x-Math.max(11.5/z,DEFS[e.type].size*17)-14/z,y-modelTop(e)-6/z)
    c.scale(1/z,1/z)
    c.beginPath();c.moveTo(-6,7);c.lineTo(-6,-10);c.lineTo(8,-10)
    c.lineTo(4,-5);c.lineTo(8,0);c.lineTo(-4,0);c.lineTo(-4,7);c.closePath()
    c.lineWidth=3;c.strokeStyle='#141916';c.stroke()
    c.fillStyle='#ffd67a';c.fill()
    c.fillStyle='#573805';c.fillRect(-3,-7,6,2)
    c.restore()
  }
  health(e,b){
    const {x,y}=project(e),z=this.zoom,c=this.c,def=defFor(b.g,e.owner,e.type)
    let hp=e.hp
    for(const hit of this.pendingLoss)if(hit.source===e.id&&hit.time>this.time)hp+=hit.value
    const r=clamp(hp/maxHp(b.g,e),0,1)
    const w=Math.max(23/z,building(e)?def.size*34:def.infantry?25:37),h=4/z
    const top=y-modelTop(e)-10/z
    c.fillStyle='#0d1820';c.fillRect(x-w/2-1/z,top-1/z,w+2/z,h+2/z)
    c.fillStyle=r>.55?'#82f574':r>.25?'#fac251':'#f35539';c.fillRect(x-w/2,top,w*r,h)
    c.fillStyle='#ffffff55';c.fillRect(x-w/2,top,w*r,1/z)
    if(building(e)&&(b.hover===e.id||b.selected.has(e.id))){
      const role={hq:'建造',power:'供电',refinery:'收矿',barracks:'步兵',factory:'战车',radar:'侦察',airfield:'航空',depot:'维修',lab:'科技',shipyard:'海军',superweapon:'超武',phaseLab:'超武'}[e.type]
      const main=e.owner===this.owner&&b.exits?.get(e.type)===e.id
      const name=def.name+(main?'  /  主力出兵':role&&!def.name.includes(role)?'  /  '+role:'')
      c.save();c.translate(x,top);c.scale(1/z,1/z)
      c.font='bold 12px system-ui';c.textAlign='center';c.textBaseline='middle'
      const width=c.measureText(name).width+14
      c.fillStyle='#0c1217ed';c.fillRect(-width/2,-24,width,20)
      c.fillStyle=friendlyTo(e.owner,this.owner,b.g)?'#9ae2da':'#ff957e'
      c.fillRect(-width/2,-24,2,20);c.fillText(name,0,-14)
      c.restore()
    }
    if(e.ironUntil>this.time||e.phaseUntil>this.time){
      const iron=e.ironUntil>this.time,left=(iron?e.ironUntil:e.phaseUntil)-this.time
      c.fillStyle=iron?'#ff864d':'#69f6ff'
      c.fillRect(x-w/2,top-3/z,w*clamp(left/(iron?IRON_TIME:1.2),0,1),2/z)
      if(b.hover===e.id||b.selected.size===1&&b.selected.has(e.id)){
        label(c,x,top-(building(e)?38:16)/z,z,iron?'铁幕 '+Math.ceil(left)+'s':'传送稳定中',iron?'#ffb47a':'#a6f8ff')
      }
    }
    if(e.rank>0)rankMark(c,x-w/2-7/z,top+h,z,e.rank)
    if(e.repairing||e.servicedUntil>b.g.time){
      c.fillStyle='#bcff9c'
      c.fillRect(x+w/2+4/z,top,10/z,3/z);c.fillRect(x+w/2+7.5/z,top-3.5/z,3/z,10/z)
    }
    if(e.cargo&&b.selected.has(e.id)){
      c.fillStyle='#211d17';c.fillRect(x-w/2,top+5/z,w,4/z)
      c.fillStyle='#ffca4f';c.fillRect(x-w/2,top+6/z,w*e.cargo/300,2/z)
      if(e.gems){
        c.fillStyle='#f989fc'
        c.fillRect(x-w/2+w*(e.cargo-e.gems)/300,top+6/z,w*e.gems/300,2/z)
      }
    }
  }
  drawModel(e,b,low,forceHover,frames){
    const c=this.c,z=this.zoom,t=this.time
    const {x,y}=project(e),d=defFor(b.g,e.owner,e.type),sel=b.selected.has(e.id)
    c.save()
    if(d.naval)this.terrain.clipUnderBridges?.(c,this.view)
    c.translate(x,y)
    if(sel||b.hover===e.id){
      const friendly=friendlyTo(e.owner,this.owner,b.g)
      if(building(e))diamond(c,0,0,d.size+.08)
      else ellipse(c,0,0,d.infantry?18:39)
      c.strokeStyle='#042123';c.lineWidth=3.6/z;c.stroke()
      c.strokeStyle=friendly&&forceHover!==e.id?'#87ffaf':'#ff7946';c.lineWidth=1.7/z;c.stroke()
      if(sel&&(e.rally||e.goal)){
        const target=project(e.rally||e.goal)
        c.save();c.setLineDash([7,9]);c.lineDashOffset=-t*24
        line(c,0,0,target.x-x,target.y-y,e.routeBlocked?'#ff914f':'#eafff4ad',1.25/z)
        if(e.routeBlocked){
          c.save();c.setLineDash([])
          const dx=target.x-x,dy=target.y-y,r=6/z
          for(const sign of [-1,1])line(c,dx-r,dy-r*sign,dx+r,dy+r*sign,'#ff9747',3/z)
          c.restore()
        }
        if(e.route?.length){
          let from=target
          for(const point of e.route){
            const to=project(point)
            line(c,from.x-x,from.y-y,to.x-x,to.y-y,'#88edffdc',1.35/z)
            c.fillStyle='#94ebff'
            c.fillRect(to.x-x-3/z,to.y-y-3/z,6/z,6/z)
            from=to
          }
        }
        if(e.rally){
          c.setLineDash([])
          line(c,target.x-x,target.y-y,target.x-x,target.y-y-31,'#e3ead5',2/z)
          c.fillStyle=this.teams[e.owner]
          c.fillRect(target.x-x,target.y-y-31,19,11)
        }
        c.restore()
      }
    }
    const fireTime=this.recoil.get(e.id)
    let model=fireTime==null?e:{...e,recoil:clamp(1-(t-fireTime)/.15,0,1)}
    if(e.type==='phaseLab')model={...model,chargeRatio:(b.g.players[e.owner]?.phaseCharge||0)/100,staticField:b.reduced}
    if(e.type==='superweapon')model={...model,chargeRatio:(b.g.players[e.owner]?.superCharge||0)/100}
    if(e.type==='mcv'&&this.terrain.map[Math.floor(e.x)+Math.floor(e.y)*this.size]==='water')model={...model,afloat:true}
    if(e.type==='submarine')model={...model,dived:!(e.revealedUntil>t)}
    if(e.type==='transport')model={...model,ashore:!['water','bridge'].includes(this.terrain.map[Math.floor(e.x)+Math.floor(e.y)*this.size])}
    if(d.flying)thrust(c,e,t,b.g.factions[e.owner]==='soviet',low,b.reduced)
    drawEntity(c,model,t,this.teams[e.owner],low,b.g.factions[e.owner],this.sky,frames)
    if(e.ironUntil>t||e.phaseUntil>t)fieldArmor(c,e,t,frames,low,b.reduced)
    if(!low&&!b.reduced&&(e.repairing||e.servicedUntil>t)){
      const f=(t*2.34+e.id*.43)%1
      const u=d.size*16*Math.sin(e.id+t*1.87),v=-d.size*12+7*Math.cos(t*3.47)
      stamp(c,'ion',u,v,17,(1-f)*.86)
      for(let i=0;i<6;i++){
        const dx=Math.sin(i*51+e.id)*f*21,dy=f*(f*30-i*5)
        line(c,u+dx,v+dy,u+dx*1.18,v+dy*1.18,'#ffdb829f',1.4)
      }
    }
    if(e.type==='transport'&&e.owner===this.owner&&(sel||e.cargoIds?.length||e.order==='loading')){
      const title=e.order==='loading'?'登船 ':e.order==='unload'?'登陆 ':'舱位 '
      label(c,0,-(heights.transport+24/z),z,title+occupiedSeats(e)+'/8','#a9f9ed')
    }
    if(e.disabledUntil>t){
      const h=heights[e.type]||38
      const angle=(b.reduced?0:t*4)+e.id
      for(let i=0;i<3;i++){
        const a=angle+i*2.09
        const u=Math.cos(a)*(d.size*16),v=-h*.62+Math.sin(a)*h*.36
        const jitter=b.reduced?1:Math.cos(Math.floor(t*11)+e.id+i)
        stamp(c,'ion',u,v,16,.54+.12*jitter)
        c.beginPath();c.moveTo(u-7,v-5);c.lineTo(u+2*jitter,v-1);c.lineTo(u-3,v+2);c.lineTo(u+7,v+7*jitter)
        c.strokeStyle='#5099ff98';c.lineWidth=3/z;c.stroke()
        c.strokeStyle='#e2ffff';c.lineWidth=1/z;c.stroke()
      }
      if(sel||building(e))label(c,0,-h-26/z,z,'瘫痪 '+Math.ceil(e.disabledUntil-t)+'s','#92eeff')
    }else if(e.offline)label(c,0,-(heights[e.type]||46),z,'断电','#ffae71')
    if(e.hp<maxHp(b.g,e)*.47&&!d.infantry)plume(c,0,-d.size*14-(d.flying?42:0),7+5*d.size,t,e.id,low)
    c.restore()
  }
  phaseAim(b,point){
    const {c,zoom:z,view:v,owner}=this,g=b.g
    const locked=b.phaseFrom&&Math.floor(point.x)===Math.floor(b.phaseFrom.x)&&Math.floor(point.y)===Math.floor(b.phaseFrom.y)
    const field=phasePreview(g,owner,point.x,point.y,locked?null:b.phaseFrom)
    const p=project(field),src=field.from&&project(field.from)
    const iron=field.kind==='curtain'
    const color=field.error?'#ff9470':iron?'#ffb25e':'#73f2ff'
    const lost=new Set(field.losses)
    const grid=(q,tint)=>{
      diamond(c,q.x,q.y,3)
      c.fillStyle=tint+'22';c.fill()
      c.strokeStyle='#04131bd0';c.lineWidth=4/z;c.stroke()
      c.strokeStyle=tint;c.lineWidth=1.6/z;c.stroke()
      for(const s of [-1,1]){
        line(c,q.x+20*s-60,q.y+s*10+30,q.x+20*s+60,q.y+s*10-30,tint+'70',1/z)
        line(c,q.x+20*s-60,q.y-s*10-30,q.x+20*s+60,q.y-s*10+30,tint+'70',1/z)
      }
      for(let n=0;n<4;n++){
        const a=n*tau/4
        const x=q.x+120*Math.cos(a),y=q.y+60*Math.sin(a)
        for(const s of [-1,1])line(c,x,y,x-21*Math.cos(a)+s*21*Math.sin(a),
          y-10.5*Math.sin(a)-s*10.5*Math.cos(a),'#fffde7',2.5/z)
      }
    }
    c.save()
    if(src){
      grid(src,'#98d4ff')
      c.save()
      c.setLineDash([10/z,8/z]);c.lineDashOffset=b.reduced?0:-this.time*31/z
      line(c,src.x,src.y,p.x,p.y,'#a1f6ffc0',1.8/z)
      c.restore()
    }
    grid(p,color)
    for(const u of field.units){
      const a=project(u),risk=lost.has(u),tint=risk?'#ff5430':color
      const r=DEFS[u.type].infantry?15:building(u)?Math.max(21,DEFS[u.type].size*34):30
      const x=src?p.x+a.x-src.x:a.x,y=src?p.y+a.y-src.y:a.y
      if(src)ellipse(c,a.x,a.y,r,null,tint,1.4/z)
      ellipse(c,x,y,r,tint+'50','#101b21',3.4/z)
      ellipse(c,x,y,r,null,tint,1.55/z)
      if(risk){
        for(const s of [-1,1]){
          line(c,x-6/z,y-s*6/z,x+6/z,y+s*6/z,'#201009',4/z)
          line(c,x-6/z,y-s*6/z,x+6/z,y+s*6/z,'#ff7142',2.3/z)
        }
      }else if(src){
        c.save();c.translate(x,y);c.globalAlpha=.65
        drawEntity(c,u,this.time,this.teams[u.owner],true,g.factions[u.owner])
        c.restore()
      }
    }
    const step=iron?'铁幕':src?'传送落点':locked?'已锁定':'传送源区'
    const who=field.losses.filter(u=>friendlyTo(owner,u.owner,g)).length
    const warn=lost.size?' · '+(who?'友方损失 '+who:'敌方损失 '+lost.size):''
    const info=field.error||step+' '+field.units.length+' 个目标'+warn
    c.font=fieldFont
    const gap=(c.measureText(info).width/2+13)/z
    const y=p.y-72-18/z<v.top+55/z?p.y+65+14/z:p.y-72-18/z
    label(c,clamp(p.x,v.left+gap,v.right-gap),clamp(y,v.top+42/z,v.bottom-50/z),z,info,who?'#ff9671':color,true)
    c.restore()
  }
  fieldOrders(b,show,forceHover){
    const c=this.c,g=b.g,z=this.zoom,v=this.view
    const marker=b.fireBarrier
    if(marker&&b.selected.has(marker.source)&&this.drawn.some(e=>e.id===marker.target)){
      const wall=this.drawn.find(e=>e.id===marker.id)
      const gun=this.drawn.find(e=>e.id===marker.source)
      if(wall){
        const p=project(wall)
        c.save()
        if(gun){
          const a=project(gun)
          c.setLineDash([5/z,4/z])
          line(c,a.x,a.y-16,p.x,p.y-22,'#ffcf73c0',1.5/z)
          c.setLineDash([])
        }
        diamond(c,p.x,p.y-18,1.08)
        c.fillStyle='#ffba4128';c.fill()
        c.strokeStyle='#271905cc';c.lineWidth=4/z;c.stroke()
        c.strokeStyle='#ffd175';c.lineWidth=1.8/z;c.stroke()
        c.restore()
      }
    }
    const engineer=b.selected.size&&g.entities.some(e=>e.type==='engineer'&&b.selected.has(e.id))
    const demolish=b.mode==='demolish'||b.ctrlHeld&&b.selected.size
    const aiming=b.pointer&&!b.place&&(!b.mode||b.mode==='demolish')
    const hit=aiming&&(demolish||engineer)?this.drawn.find(e=>e.id===b.hover):null
    const ground=aiming&&!hit&&(demolish||engineer)?this.groundTarget(b.pointer):null
    for(const span of bridgeSpans(g.seed)){
      const hp=g.landmarks?.[span.key]
      if(hp==null||ground?.key===span.key)continue
      const p=project({x:span.cx,y:span.cy})
      if(!show(p,64))continue
      if(!hp){
        label(c,p.x,p.y,z,engineer?'断桥 · 抢修':'断桥',engineer?'#a4ffb9':'#ffc066')
      }else{
        const y=p.y-26/z
        c.fillStyle='#100e0c';c.fillRect(p.x-26/z,y,52/z,6/z)
        c.fillStyle=hp<span.maxHp*.4?'#ff7746':'#f9cc61'
        c.fillRect(p.x-25/z,y+1/z,hp/span.maxHp*50/z,4/z)
      }
    }
    if(!aiming)return
    let text,color='#ff9874'
    if(forceHover!=null){
      text=hit?.owner===this.owner?'Ctrl + 右键 · 强攻己方':'Ctrl + 右键 · 强攻队友'
    }else if(ground&&(demolish||ground.type==='bridge')){
      const p=project(ground),bridge=ground.type==='bridge'
      const repair=engineer&&!demolish&&bridge&&ground.hp<ground.maxHp
      color=repair?'#adffbd':!ground.hp?'#ffcd77':'#ff9874'
      diamond(c,p.x,p.y-(bridge&&ground.hp?8:0),1)
      c.fillStyle=color+'42';c.fill()
      c.strokeStyle=color;c.lineWidth=1.7/z;c.stroke()
      text=repair?'工程师 · 抢修桥梁':!ground.hp?'断桥 · 需要工程师':
        (bridge?'桥梁':'树林')+' '+ground.hp+'/'+ground.maxHp+(demolish?' · 强攻':'')
    }else if(engineer&&!demolish&&hit&&building(hit)&&friendlyTo(hit.owner,this.owner,g)&&
      hit.hp<maxHp(g,hit)){
      text='工程师 · 抢修建筑';color='#adffbd'
    }
    if(text&&document.getElementById('contact')?.hidden!==false){
      const p=project(this.from(b.pointer))
      label(c,clamp(p.x,v.left+88/z,v.right-88/z),p.y-34/z<v.top+18/z?p.y+36/z:p.y-34/z,z,text,color)
    }
  }
  visibleCollapse(){
    const v=this.view
    return this.effects.some(e=>e.kind==='explosion'&&DEFS[e.type].kind==='building'&&e.type!=='wall'&&
      e.time>=this.game.time-.12&&e.p.x>=v.left&&e.p.x<=v.right&&e.p.y>=v.top&&e.p.y<=v.bottom)
  }
  paint(b,delta=0){
    const g=b.g,c=this.c,z=this.zoom,v=this.view
    this.update(b,delta)
    const t=this.time
    this.stage.advance(t,v,combatSound,b.send?1.5:settings.speed)
    // Hysteresis avoids changing detail back and forth around a single slow frame.
    if(delta>0&&delta<.16){
      // A missed 60 Hz frame lasts 33 ms. Smooth brief bursts and require
      // a quiet second before turning the fine particles back on.
      const slow=delta>(this.coarse?.026:.038)
      this.budget=clamp(this.budget+(slow?2:-.25),0,18)
      this.recovery=slow?0:this.recovery+delta
      if(this.budget>=8)this.throttle=true
      else if(this.budget<=2&&this.recovery>1)this.throttle=false
    }
    const crowded=this.coarse&&(this.effects.length>42||this.alive.length>110&&this.effects.length>16)
    const low=crowded||this.throttle||!!b.interacting||!!b.pinch||z<.4
    const show=(p,pad=196)=>p.x>v.left-pad&&p.x<v.right+pad&&p.y>v.top-pad&&p.y<v.bottom+pad
    c.setTransform(this.dpr,0,0,this.dpr,0,0)
    c.save()
    c.scale(z,z);c.translate(-v.left,-v.top)
    // One damped impulse for the strongest nearby heavy impact. Never
    // accumulate recoil across a salvo or disturb a targeting gesture.
    if(!b.reduced&&!low&&!b.drag&&!b.mode&&!b.place&&!b.box){
      let force=0,phase=0
      for(const e of this.effects){
        const buildingFall=e.kind==='explosion'&&DEFS[e.type].kind==='building'&&e.type!=='wall'
        const bomb=e.profile?.kind==='bomb'
        if(!buildingFall&&!bomb&&e.kind!=='detonation')continue
        const age=t-e.time-(buildingFall?.55:bomb?e.flight:0)
        const at=bomb?e.end:e.p
        if(age<0||age>.33||!show(at,0))continue
        const strength=(buildingFall?2.2:bomb?1.5:1.85)*Math.exp(-age*10)
        if(strength>force){force=strength;phase=age*62}
      }
      if(force>.02)c.translate(Math.sin(phase*.67)*force/z,-Math.cos(phase)*force/z)
    }
    const sky=skyAt(g.seed,t,settings.weather,b.reduced,z,!!g.mission)
    this.sky=sky
    this.terrain.draw(c,v,t,this.fog.ores??g.ores,this.alive,low,sky)
    this.imprints.draw(c,t,this.terrain,show,sky,low)
    windSound(sky)
    const fx=this.effects.filter(e=>show(e.p,e.kind==='super'?Math.max(540,e.radius*40*rt2):196)||(e.end&&
      (show(e.end)||Math.max(e.p.x,e.end.x)>=v.left&&Math.min(e.p.x,e.end.x)<=v.right&&
      Math.max(e.p.y,e.end.y)>=v.top&&Math.min(e.p.y,e.end.y)<=v.bottom+150)))
    // Long-lived craters are cheap. Reduce airborne debris only for dense
    // concurrent bursts, without thinning the sight or suppressing a strike.
    let bursts=0,shots=0
    for(const e of fx){
      if(e.kind==='shot')shots++
      if(t-e.time<1.6&&(e.kind==='bomb'||e.kind==='barrage'||e.kind==='explosion'||e.kind==='detonation'))bursts++
    }
    const sparse=low||bursts>(this.coarse?7:15)||shots>(this.coarse?22:40)
    for(const e of fx)if(e.kind==='explosion'||e.kind==='barrage')wreck(c,e,t-e.time,sparse)
    else if(e.kind==='super'&&e.red&&!e.water)stamp(c,'ash',e.p.x,e.p.y,170,Math.max(0,1-(t-e.time)/4),85)
    skyLight(c,v,sky,low)
    this.fogOfWar(g)
    for(const field of g.radiation||[]){
      const p=project(field),r=field.radius*40*rt2
      if(!show(p,r)||!friendlyTo(field.owner,this.owner,g)&&!visible(g,this.owner,field.x,field.y))continue
      c.save()
      c.globalAlpha=clamp((field.until-t)*2,0,1)
      ellipse(c,p.x,p.y,r,'#86ae1733','#c2ff589c',1.2/z)
      const clock=b.reduced?0:t
      for(let i=0;i<(low?9:24);i++){
        const a=i*2.4+clock*.12,k=(clock*.41+i*.31)%1,h=r*(.12+.76*(i%7)/7)
        const x=p.x+Math.cos(a)*h,y=p.y+Math.sin(a)*h*.5-k*40
        puff(c,'gas',x,y,r*(.31+k*.26),.74*Math.sin(Math.PI*k),.21*Math.cos(a),i,.63)
        ellipse(c,x-11,y-9,2.3*(1-k),'#daff8bdf')
      }
      c.restore()
    }
    if(b.place)this.buildArea(g,b.place,b.interacting)
    else if(b.site){
      const a=project(b.site)
      diamond(c,a.x,a.y,4)
      c.fillStyle='#7bff9326';c.fill()
      c.strokeStyle='#b4fb98';c.lineWidth=1.3/z;c.stroke()
      label(c,a.x,a.y+84+10/z,z,this.coarse?'可展开基地':'可展开基地 · H','#b6f799')
    }else if(b.selected.size===1){
      const e=this.alive.find(e=>b.selected.has(e.id))
      if(e?.type==='depot')this.repairZone(e,defFor(g,e.owner,e.type).repairRadius,e.offline||e.disabledUntil>t)
      if(e&&DEFS[e.type].range){
        const d=defFor(g,e.owner,e.type)
        this.ring(e,weaponRange(g,e))
        if(d.linkRange&&!e.offline&&!(e.disabledUntil>t))this.towerLinks(g,e)
        if(d.suicide){
          const p=project(e)
          ellipse(c,p.x,p.y,d.splash*40*rt2,'#ff784b18','#ff8253',1.5/z)
          label(c,p.x,p.y-55/z,z,'自爆半径 '+d.splash+' 格 · 警惕误伤','#ffbe76')
        }
      }
    }
    const list=[]
    for(const e of this.alive){
      if(!show(project(e),building(e)||b.selected.has(e.id)?220:DEFS[e.type].infantry?74:130))continue
      const prev=this.history.get(e.id)
      list.push(!prev?e:{...e,
        x:prev.fromX+(prev.x-prev.fromX)*this.fraction,
        y:prev.fromY+(prev.y-prev.fromY)*this.fraction})
    }
    list.sort((a,b)=>(DEFS[a.type].flying?1e3:0)-(DEFS[b.type].flying?1e3:0)+a.x+a.y-b.x-b.y)
    this.drawn=list
    const shadows=[]
    for(const e of list){
      const p=project(e),ship=DEFS[e.type].naval
      if(ship){c.save();this.terrain.clipUnderBridges?.(c,v)}
      shadows.push(entityShadow(c,e,t,this.teams[e.owner],g.factions[e.owner],sky,p.x,p.y))
      if(ship)c.restore()
    }
    if(g.beacon&&!g.beacon.disabled&&show(project(g.beacon),258))beacon(c,g.beacon,z,t,low,list,this.flags)
    const forceHover=b.forceHover
    let walls
    for(let i=0;i<list.length;i++){
      const e=list[i]
      this.drawModel(e,b,low,forceHover,shadows[i])
      if(e.type==='wall')this.wallSeams(e,walls??=new Map())
    }
    // Casualties no longer take orders, but their last pose remains visible
    // during shell travel. They never enter the live hit-test list.
    for(const e of fx)if(e.time>t&&(e.kind==='explosion'||e.kind==='intercept')){
      c.save()
      c.translate(e.p.x,e.p.y)
      if(e.kind==='intercept'){c.translate(0,-29);c.scale(.57,.57)}
      drawEntity(c,e,t,this.teams[e.owner],true,g.factions[e.owner])
      c.restore()
    }
    for(const f of g.flights){
      if(f.start>t||!show(project(f),108)||!friendlyTo(f.owner,this.owner,g)&&!visible(g,this.owner,f.x,f.y))continue
      const a=Math.max(0,Math.min(.06,t-g.time)),pos=project({x:f.x+10.5*a*Math.cos(f.angle),y:f.y+10.5*a*Math.sin(f.angle)})
      const h=Math.min(1,(t-f.start)*2.6)
      c.save()
      c.translate(pos.x,pos.y-29*h)
      c.scale(.57,.57)
      const plane={...f,moving:true}
      thrust(c,plane,t,g.factions[f.owner]==='soviet',sparse,b.reduced)
      drawEntity(c,plane,t,this.teams[f.owner],low,g.factions[f.owner])
      c.restore()
    }
    nightLights(c,v,sky,list,DEFS,t,low)
    weatherVeil(c,v,sky,low,this.coarse)
    // Batch particles before bars and command feedback, so health and orders
    // are readable even during the seven impacts of a support strike.
    for(const shells of this.shells.values())for(const s of shells)if(show(s,430))fallingShell(c,s,s.time-t,low,b.reduced)
    for(const e of fx)if(e.kind!=='loss')effect(c,e,t,z,sparse,e.kind==='capture'?this.flags:this.teams,b.reduced,g.factions[e.owner])
    // Leave enough vertical space for separate hits in a short burst.
    if(settings.damageNumbers&&fx.length){
      const latest=new Map()
      for(let i=fx.length-1;i>=0;i--){
        const e=fx[i]
        if(e.kind!=='loss'||t<e.time||t-e.time>=e.duration)continue
        e.labelY=Math.min(-18-39*(t-e.time)/e.duration,(latest.get(e.source)??0)-15)
        latest.set(e.source,e.labelY)
        effect(c,e,t,z,low,this.teams)
      }
    }
    for(const e of list){
      if(e.owner===this.owner&&b.exits?.get(e.type)===e.id)this.productionPennant(e)
      if(e.ironUntil>t||e.phaseUntil>t||b.selected.has(e.id)||b.hover===e.id||settings.bars||e.hp<maxHp(g,e)||e.repairing||e.servicedUntil>t||e.rank>0)this.health(e,b)
    }
    this.marks=this.marks.filter(m=>t-m.t<.65)
    for(const m of this.marks){
      const p=project(m),u=clamp((t-m.t)/.65,0,1)
      c.save();c.globalAlpha=1-u
      ellipse(c,p.x,p.y,(12+u*31)/z,null,m.color,2.5/z)
      for(const s of [-1,1])for(const r of [-1,1]){
        const k=(6+u*12)/z
        line(c,p.x+s*k,p.y+r*k*.5,p.x+s*(k+7/z),p.y+r*(k*.5+4/z),m.color,2/z)
      }
      c.restore()
    }
    for(const ping of g.pings||[]){
      const p=project(ping),color=this.teams[ping.owner]
      if(!show(p,140))continue
      const ring=(t-ping.time)*1.5%1
      ellipse(c,p.x,p.y,(18+ring*31)/z,color+'2c',color,2/z)
      line(c,p.x,p.y,p.x,p.y-30/z,color,2/z)
      label(c,p.x,p.y-41/z,z,slotName(g,ping.owner)+' 集结',color)
    }
    for(const e of g.strikes||[]){
      const p=project(e)
      if(show(p,e.kind==='super'?Math.max(420,superFor(g,e.owner).radius*40*rt2):800))incoming(c,e,p,z,t,this.owner,this.teams,g,low,b.reduced,v)
    }
    if(g.mission&&!b.place&&b.mode!=='unload'&&!SUPPORT[b.mode])for(const goal of g.mission.markers){
      const p=project(goal)
      if(!show(p,70))continue
      const ring=b.reduced?.45:(t*.76)%1
      const tint=goal.threat?'#ff624b':'#ffda59'
      ellipse(c,p.x,p.y,(19+ring*25)/z,tint+'2a',tint,1.7/z)
      const dy=(30+(b.reduced?0:Math.sin(t*3)*3))/z
      for(const dx of [-1,1]){
        line(c,p.x,p.y-dy,p.x+dx*8/z,p.y-dy-7/z,'#23190b',6/z)
        line(c,p.x,p.y-dy,p.x+dx*8/z,p.y-dy-7/z,tint,3/z)
      }
      label(c,p.x,p.y-dy-21/z,z,goal.label,goal.threat?'#ff896b':'#ffe078')
    }
    if(b.drag?.relocating&&b.drag.site)this.placement(g,'hq',b.drag.site,b.drag.relocating)
    else if(b.place&&b.ghost)this.placement(g,b.place,b.ghost,null,b.place==='wall'?b.wallQuote:null)
    if(b.mode==='unload'&&(b.aim||b.pointer)){
      const point=b.aim||this.from(b.pointer),land=landingPoint(g,point.x,point.y),p=project(land||point)
      strikeRing(c,p,1.9,z,land?'#7affcd':'#ff725c',false)
      label(c,p.x,p.y-48-15/z,z,land?'登陆点':'需要陆地空位',land?'#b7ffd6':'#ffbba7')
    }
    this.fieldOrders(b,show,forceHover)
    if(g.control&&(b.mode==='drop'||b.mode==='paradrop'))for(const zone of activeDropZones(g,this.owner)){
      const p=project(zone), radius=DROP_ZONE_RADIUS*40*rt2
      c.save()
      c.setLineDash([7/z,6/z])
      ellipse(c,p.x,p.y,radius,'#ff963214','#ffad67bd',1.5/z)
      c.restore()
      if(show(p,0))label(c,p.x,p.y-30/z,z,'空域恢复 '+Math.ceil(zone.until-g.time-1e-6)+' 秒','#ffbd78')
    }
    if(b.mode==='phase'){
      const point=b.aim||(b.pointer&&this.from(b.pointer))
      if(point)this.phaseAim(b,point)
      else if(b.phaseFrom)this.phaseAim(b,b.phaseFrom)
    }else if(SUPPORT[b.mode]&&(b.aim||b.pointer)){
      const target=b.aim||this.from(b.pointer)
      const result=canSupport(g,this.owner,b.mode,target.x,target.y)
      const p=project(target),d=strikeFor(g,b.mode,this.owner)
      let own=0,allies=0
      if(d.friendlyFire){
        for(const e of g.entities){
          if(e.hp<=0||!friendlyTo(e.owner,this.owner,g)||Math.hypot(e.x-target.x,e.y-target.y)>d.radius+1e-9)continue
          if(e.owner===this.owner)own++
          else allies++
        }
      }
      const color=result!==true||own+allies?'#ff6742':d.friendlyFire?'#ffbd61':b.mode==='super'?'#91dfff':b.mode==='barrage'?'#ffc75a':'#84ffc2'
      strikeRing(c,p,d.radius,z,color,b.mode!=='drop'&&b.mode!=='paradrop')
      if(d.friendlyFire){
        const warn=own+allies?'己方 '+own+' · 队友 '+allies:'可伤及友军'
        const info=result!==true?result:'半径 '+d.radius+' 格 · '+warn
        const y=p.y-44/z<v.top+32/z?p.y+44/z:p.y-44/z
        if(show(p,0))label(c,clamp(p.x,v.left+107/z,v.right-107/z),y,z,info,color,true)
      }else if(result!==true){
        const gap=(result.length*6+12)/z,dy=d.radius*20*rt2+16/z
        const x=clamp(p.x,v.left+gap,v.right-gap)
        label(c,x,p.y-dy<v.top+63/z?p.y+dy:p.y-dy,z,result,'#ffac83')
      }
    }
    c.restore()
    if(b.box){
      const {a,p}=b.box
      c.fillStyle='#6af3dd26';c.strokeStyle='#b1ffdb';c.lineWidth=1.5
      c.fillRect(a.x,a.y,p.x-a.x,p.y-a.y);c.strokeRect(a.x,a.y,p.x-a.x,p.y-a.y)
    }
  }
}
