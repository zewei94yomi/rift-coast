import {teamColors,flagColors,slotName} from './livery.js'
import {radarOnline,DEFS,defFor,maxHp,weaponRange,sightFor,side,allied as friendlyTo,spottedBy,occupiedSeats,landingPoint,visible,canPlace,BEACON_RADIUS,BEACON_SIGHT,SUPPORT,canSupport,barrageShells,superFor,strikeFor} from './sim.js'
import {drawEntity,drawBeacon,muzzle,prepareModels} from './sprites.js'
import {Terrain} from './terrain.js'
import {facing} from './map.js'
import {bridgeSpans, terrainTarget} from './demolition.js'
import {settings} from './audio.js'
const heights={transport:44,submarine:34,carrier:66,shipyard:105,lab:108,superweapon:126,flak:63,bunker:38,beamTower:91,depot:72,mcv:49,assault:51,aa:52,fighter:94,cutter:37,destroyer:59,cruiser:61,heavy:36,commando:37,sniper:36,hq:180,power:123,refinery:139,barracks:83,factory:118,radar:115,airfield:134,turret:65,wall:46,heli:80,rifle:34,rocket:34,harvester:39}
Object.assign(heights,{blastTank:43,blastCar:41,engineer:39,radTrooper:40,siegeGun:84,falcon:101,para:37,sharpshooter:40,grenadier:42,saboteur:42,tankHunter:50})
function modelTop(e){
  const h=heights[e.type]||39
  if(e.type!=='siegeGun'&&e.type!=='grenadier'&&e.type!=='tankHunter')return h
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
function label(c,x,y,z,text,color){
  c.save()
  c.translate(x,y);c.scale(1/z,1/z)
  c.textAlign='center';c.textBaseline='middle'
  c.font='bold 12px "PingFang SC","Microsoft YaHei",sans-serif'
  const w=Math.ceil(c.measureText(text).width/2)+8
  c.fillStyle='#051014d9';c.fillRect(-w,-10,2*w,20)
  c.fillStyle=color;c.fillRect(-w,-10,2,20);c.fillRect(w-2,-10,2,20)
  c.fillText(text,0,.5)
  c.restore()
}

// The same soft stamps serve every shell, plume and sight disc. Reusing alpha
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
    sight:[[0,'#000'],[.78,'#000'],[.9,'#000000b4'],[1,'#0000']],
    ash:[[0,'#211915ec'],[.52,'#402c23d7'],[.84,'#48271d6f'],[1,'#3c241900']]
  }
  const n=name==='sight'?128:36, c=surface(n*2,n*2)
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
    stamp(c,'smoke',x+wind,y-age*(size*3+29),size*(.54+age*.96),.74*(1-age))
  }
  stamp(c,'flame',x,y,size*.88,.95,size*1.3)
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
// Short twin impressions stay in place as tracked vehicles turn. The age
// buckets allow one stroke per shade, independent of the number of tanks.
function tracks(c,list,t,show){
  let bucket=-1
  c.save()
  c.lineWidth=4
  c.strokeStyle='#3a2a13'
  for(const s of list){
    if(!show(s,36))continue
    const age=Math.floor(t-s.time)
    if(age!==bucket){
      if(bucket>=0)c.stroke()
      c.beginPath();bucket=age
      c.globalAlpha=.16-.03*age
    }
    for(const dir of [-1,1]){
      const x=s.x+dir*s.sideX,y=s.y+dir*s.sideY
      c.moveTo(x,y);c.lineTo(x+s.dx,y+s.dy)
    }
  }
  if(bucket>=0)c.stroke()
  c.restore()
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
  const p={x:origin.x+tip.x,y:origin.y+tip.y}
  const end={x:d.x,y:d.y-(['fighter','falcon'].includes(e.targetType)?68:e.targetType==='heli'?55:DEFS[e.targetType]?.kind==='building'?34:14)}
  if(e.kind==='link')end.y=d.y+tip.y
  const discharge=red&&(type==='turret'||type==='commando')
  const light=['rifle','para','sharpshooter','scout','harvester','mcv'].includes(type)||!red&&['commando','bunker','cutter'].includes(type)
  const arc=type==='grenadier'?clamp(Math.hypot(d.x-p.x,d.y-p.y)*.39,27,96):
    type==='arty'||type==='siegeGun'||red&&['sniper','cruiser','assault'].includes(type)?Math.min(150,Math.hypot(d.x-p.x,d.y-p.y)*.46):
    ['rocket','destroyer'].includes(type)||!red&&['aa','flak','fighter','falcon'].includes(type)||red&&type==='heli'?31:0
  const beam=!red&&(weapon.pierce||type==='heavy'||type==='sniper')
  return {...e,discharge,red,p,end,light,arc,beam,flame:!!weapon.cone,pierce:weapon.pierce||0,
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
  c.lineCap='round'
  // The violet feeds meet at the crown. A thicker cyan ray leaves it.
  if(!low)line(c,p.x,p.y,x,y,relay?'#7033ff33':'#1463ff40',9*core)
  line(c,p.x,p.y,x,y,relay?'#957fffbb':'#10dfff99',3.1*core)
  line(c,p.x,p.y,x,y,relay?'#fbecff':'#fcffff',core)
  c.restore()
  stamp(c,'ion',p.x,p.y,relay?23:42,intensity)
  stamp(c,'ion',x,y,relay?30:51,intensity)
  if(!low){
    stamp(c,'ion',p.x,p.y,relay?32:64,intensity,3)
    if(!relay)stamp(c,'flash',x,y,20,intensity)
  }
}
function tracer(c,e,t,low){
  if(e.type==='beamTower')return opticalPulse(c,e,t,low)
  const {p,end,flight,light,arc}=e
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
  if(e.type==='submarine'){
    const a=clamp(t/.42,0,1),x=p.x+a*dx,y=p.y+a*dy
    if(a===1){splash(c,end,(t-.42)/.28,e.id,low);return}
    for(const dir of [-1,1])line(c,x,y,x-dx*.18+dy*.02*dir,y-dy*.18-dx*.006*dir,'#b3f2ffb3',2)
    line(c,x,y,x-dx*.035,y-dy*.035,'#e1fbff',4)
    return
  }
  if(t<flight){
    if(e.beam){
      const dist=Math.max(1,Math.hypot(dx,dy*2)),extend=e.pierce*rt2*40/dist
      const r=e.type==='sniper'?1:e.type==='heavy'?2.4:e.type==='cruiser'?6:4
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
        stamp(c,f>.88?'smoke':'flame',x,y,6+f*25,(1-.61*f)*.92)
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
    const x=p.x+dx*k,y=p.y+dy*k-4*arc*k*(1-k)
    const left=Math.max(0,k-Math.min(.4,(light?28:39)/(Math.hypot(dx,dy)+1)))
    const a=p.x+dx*left,b=p.y+dy*left-4*arc*left*(1-left)
    if(arc&&!low)for(let j=0;j<8;j++){
      const f=k*j/8
      stamp(c,'steam',p.x+dx*f,p.y+dy*f-4*arc*f*(1-f),7-j*.49,.13+j*.062)
    }
    if(e.type==='tankHunter'){
      // A straight, thin white-hot dart with a short golden wake.
      line(c,a,b,x,y,'#ffc3459e',6)
      line(c,a,b,x,y,'#fffbe7',2.2)
      stamp(c,'flash',x,y,9)
      if(t<.085)stamp(c,'flash',p.x,p.y,39,1-t/.085)
      if(!low)stamp(c,'smoke',p.x,p.y-9*k,10+18*k,.6*(1-k))
      return
    }
    if(e.type==='grenadier'){
      line(c,a,b,x,y,'#ffda747f',2.3)
      c.beginPath();c.arc(x,y,3.5,0,tau)
      c.fillStyle='#ffce54';c.fill()
      c.strokeStyle='#412e21';c.lineWidth=1.5;c.stroke()
      if(t<.08)stamp(c,'flash',p.x,p.y,17,1-t/.08)
      return
    }
    line(c,a,b,x,y,light?'#ffb43da8':'#d64c16a6',light?3:6)
    line(c,a,b,x,y,'#fff5ae',light?1.5:2.7)
    stamp(c,'flash',x,y,light?6:12)
    if(e.salvo){
      const offset=arc?12:7
      line(c,a+offset,b+4,x+offset,y+4,'#ed7031bd',4)
      line(c,a+offset,b+4,x+offset,y+4,'#fffacd',1.7)
      stamp(c,'flash',x+offset,y+4,10)
    }
    if(t<.105)stamp(c,'flash',p.x,p.y,(light?15:33)*(1-t/.17))
  }else{
    const u=(t-flight)/.21
    if(u>=1)return
    if(e.type==='grenadier'){
      const r=(.3+.7*u)*DEFS.grenadier.splash*40*rt2
      stamp(c,'dust',end.x,end.y,r,.66*(1-u),r*.5)
      if(!low)stamp(c,'smoke',end.x,end.y-22*u,12+18*u,.74*(1-u))
    }
    stamp(c,'flash',end.x,end.y,(light?17:31)*(1-u*.65),1-u)
    if(!light&&!low){
      for(let j=0;j<5;j++){
        const a=j*2.4+e.id,dx=31*Math.cos(a),dy=23*Math.sin(a)-16
        line(c,end.x+dx*u,end.y+dy*u,end.x+dx*(u+.16),end.y+dy*(u+.16),'#ffe279',1.6)
      }
    }
  }
}
function wreck(c,e,t,low){
  if(e.water||t<0)return
  const {x,y}=e.p
  const type=DEFS[e.type],big=type?.kind==='building',ground=e.kind==='barrage'
  const r=ground?37:type?.infantry?13:(type?.size||1)*29
  const alpha=clamp((e.duration-t)/2,0,1)
  stamp(c,'ash',x,y,r*1.35,alpha,r*.68)
  if(type?.infantry)return
  c.save()
  c.translate(x,y);c.globalAlpha=alpha
  for(let i=0;i<(low?4:big?24:9);i++){
    const a=i*2.4+e.id,dist=r*(.36+.52*Math.sin(i*5.2))
    const px=Math.cos(a)*dist,py=Math.sin(a)*dist*.5,size=r*(.03+(i%4)*.022)
    c.fillStyle=i%2?'#302f2e':'#181e22';c.fillRect(px,py,size*1.8,size)
    c.fillStyle='#76604e';c.fillRect(px,py,size,1.5)
  }
  if(!big&&!ground){
    // A low broken hull, with the barrel resting off-axis.
    c.rotate(.18*Math.cos(e.id))
    c.fillStyle='#272827';c.fillRect(-17,-8,34,11)
    c.fillStyle='#554b40';c.fillRect(-13,-14,26,8)
    c.fillStyle='#312b28';c.fillRect(-8,-17,15,8)
    line(c,2,-14,17,-9,'#1e2424',3)
    line(c,-15,-9,-7,-9,'#ac6938',1.5)
  }
  c.restore()
  if(!ground&&t<3.3)plume(c,x,y-12,(1-t/3.3)*Math.min(19,r*.36),t,e.id,low)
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


// Cargo swings below an inflated canopy. All offsets are world-space, so the
// landing footprint and shadow stay fixed while the camera moves underneath.
function chute(c,x,y,size,left,color,crate){
  const h=left*116
  ellipse(c,x,y,25*size,'#16242960')
  c.save()
  c.translate(x+Math.sin(3*left)*11*left,y-h)
  c.scale(size,size)
  const sway=Math.sin(left*4.9)*.11
  c.rotate(sway)
  for(let j=-3;j<=3;j++)line(c,j*13,-58,j*3,-10,'#e6dfbc',1.2)
  for(let i=-3;i<3;i++){
    const u=i*13
    c.beginPath()
    c.moveTo(u,-58);c.lineTo(u,-58-Math.sqrt(Math.max(0,39*39-u*u))*.8)
    c.lineTo(u+13,-58-Math.sqrt(Math.max(0,39*39-(u+13)**2))*.8)
    c.lineTo(u+13,-58);c.quadraticCurveTo(u+6,-65,u,-58)
    c.closePath();c.fillStyle=(i===-2||i===1)?color:i<0?'#ebdfc1':'#baad92';c.fill()
    c.lineWidth=.85;c.strokeStyle='#312b2877';c.stroke()
  }
  if(crate){
    c.fillStyle='#483824';c.fillRect(-18,-20,36,21)
    c.fillStyle='#ab7f47';c.fillRect(-16,-18,32,14)
    c.fillStyle='#dbc390';c.fillRect(-16,-18,32,4)
    c.fillStyle=color;c.fillRect(-10,-19,4,18);c.fillRect(6,-19,4,18)
  }else{
    c.fillStyle='#202d30';c.fillRect(-6,-23,12,19);c.fillRect(-4,-4,3,6);c.fillRect(1,-4,3,6)
    c.fillStyle=color;c.fillRect(-5,-21,9,6)
  }
  c.restore()
}
function strikeRing(c,p,r,z,time,color,bomb,left){
  const rad=r*40*rt2
  c.save()
  ellipse(c,p.x,p.y,rad,color+'22','#11201dd4',3/z)
  ellipse(c,p.x,p.y,rad,null,color,1.5/z)
  c.setLineDash([9/z,6/z]);c.lineDashOffset=time*10/z
  ellipse(c,p.x,p.y,rad*.94,null,color,1.5/z)
  c.setLineDash([])
  if(left!=null){
    const pulse=left%1
    ellipse(c,p.x,p.y,rad*(.14+pulse*.78),null,color+'c4',2/z)
  }
  for(const s of [-1,1]){
    line(c,p.x+s*rad*.65,p.y,p.x+s*(rad+10),p.y,color,2/z)
    line(c,p.x,p.y+s*rad*.33,p.x,p.y+s*(rad*.5+7),color,2/z)
  }
  const a=(bomb?11:7)/z
  line(c,p.x-a,p.y,p.x+a,p.y,'#fff1c6',2/z)
  line(c,p.x,p.y-a,p.x,p.y+a,'#fff1c6',2/z)
  c.restore()
}
function incoming(c,e,p,z,t,owner,teams,g){
  const ultimate=e.kind==='super'
  const d=strikeFor(g,e.kind,e.owner),left=Math.max(0,e.time-t),bomb=e.kind!=='drop'&&e.kind!=='paradrop'
  const allied=friendlyTo(e.owner,owner,g)
  const color=allied&&!d.friendlyFire?(bomb?'#ffd15f':'#80ebd2'):'#ff6742'
  strikeRing(c,p,d.radius,z,t,color,bomb,left)
  if(ultimate&&left<1.5){
    if(g.factions[e.owner]==='soviet'){
      const h=left*520
      const x=p.x+h*.32,y=p.y-h
      line(c,x,y,x+12,y-38,'#100d11',12)
      line(c,x,y,x+12,y-38,'#b5492c',7)
      line(c,x+12,y-38,x+39,y-133,'#fe9535d8',7)
      stamp(c,'flash',x+14,y-41,36)
    }else{
      for(let i=0;i<4;i++){
        const a=t*3+i*tau/4,r=left*92
        const x=p.x+Math.cos(a)*r,y=p.y+Math.sin(a)*r*.5
        line(c,x,y,x,y-1300,'#5aeaffaf',2/z)
        stamp(c,'ion',x,y,32)
      }
    }
  }
  if(!bomb&&left<2.4){
    const shade=teams[e.owner]
    chute(c,p.x-48,p.y-9,.62,left*1.05,shade,false)
    chute(c,p.x+46,p.y+14,.62,left*.92,shade,false)
    if(e.kind==='paradrop'){
      chute(c,p.x-79,p.y+18,.58,left*.88,shade,false)
      chute(c,p.x+82,p.y-16,.58,left*1.09,shade,false)
      chute(c,p.x,p.y,.68,left,shade,false)
    }else chute(c,p.x,p.y,1,left,shade,true)
  }
  const army=e.owner===owner?'己方':allied?'友军':'敌方'
  const info=d.friendlyFire?' · '+d.radius+' 格':''
  label(c,p.x,p.y+(d.friendlyFire?-44/z:d.radius*20*rt2+17/z),z,army+d.name+info+'   '+left.toFixed(1)+'s',color)
}

function fallingShell(c,e,left){
  if(left<0||left>.7)return
  const side=e.owner===1?1:-1
  const x=e.x+side*left*184,y=e.y-left*(760-176*left)
  const a=x+side*15,b=y-62+left*27
  c.save()
  c.globalAlpha=clamp((.7-left)*9,0,1)
  line(c,x,y,a,b,'#e44a18a8',8)
  line(c,x,y,a,b,'#fff5bd',2.7)
  if(left<.6)stamp(c,'flash',x,y,18)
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
// Each payload has its own ground wave and atmospheric after-effect. The
// warning circle is the physical blast radius and persists until impact.
function ultimateEffect(c,e,age,z,low){
  const {x,y}=e.p
  const r=e.radius*40*rt2
  const wave=Math.sqrt(Math.min(1,age/1.3))
  const tint=e.red?'#ffb56c':'#42e4ff'
  c.save()
  if(wave<1){
    c.globalAlpha=(1-wave)*.9
    ellipse(c,x,y,r*wave,tint+'55',tint,9/z)
    ellipse(c,x,y,r*wave*.87,null,'#fff7cc',3/z)
    c.globalAlpha=1
  }
  if(e.red){
    // Main fireball followed by a spreading crown of smoke and incandescent debris.
    if(age<1.65)burst(c,e.p,138,age/1.65,e.id,low)
    const life=Math.min(1,age/3.8)
    const rise=(1-(1-life)**3)*204
    for(let j=0;j<(low?12:30);j++){
      const a=j*2.4+e.id,unit=(j%9)/9,k=Math.min(1,age*(.75+unit*.36))
      const dx=Math.cos(a)*k*(67+65*unit),dy=Math.sin(a)*k*(20+32*unit)
      const size=k*(40+24*unit)
      stamp(c,'smoke',x+dx*.18+age*14,y-rise*unit,size*.74,.86*(1-life))
      stamp(c,'smoke',x+dx+age*14,y+dy-rise,size,.93*(1-life))
      if(age<1.4)stamp(c,'flame',x+dx*.78,y+dy-rise+17,size*.96,1-age/1.4)
      if(age<1.7)stamp(c,'dust',x+r*wave*Math.cos(a),y+r*wave*Math.sin(a)*.5,size*.68,.8*(1-age/1.7))
    }
    if(age<.65)stamp(c,'flash',x,y-26,310,1-age/.65)
  }else{
    // Each fork follows one of the three simulation discharges.
    for(let strike=0;strike<3;strike++){
      const phase=age-strike*.9
      if(phase<0||phase>.82)continue
      const strength=(1-phase/.82)**2
      for(let k=0;k<(low?3:7);k++){
        const seed=e.id+strike*17+k*47
        const angle=seed*2.4,offset=k===0?0:r*(.36+.09*k)
        const X=x+Math.cos(angle)*offset,Y=y+.5*Math.sin(angle)*offset
        let px=X,py=Y
        for(let i=1;i<=19;i++){
          const tx=X+Math.sin(seed+i*17+Math.floor(phase*10))*31+Math.cos(seed)*i*7
          const ty=Y-i*54
          c.globalAlpha=strength
          line(c,px,py,tx,ty,'#528eff78',17/z)
          line(c,px,py,tx,ty,'#c8faff',3.5/z)
          if(i%4===2)line(c,tx,ty,tx+Math.cos(seed+i)*78,ty+35,'#81deff',1.5/z)
          px=tx;py=ty
        }
        c.globalAlpha=1
        stamp(c,'ion',X,Y,(k?74:184)*strength,.97)
      }
    }
    const arcs=low?6:12
    for(let i=0;i<arcs&&age<1.72;i++){
      const angle=i*tau/arcs+e.id
      let a=x,b=y
      for(let j=1;j<=8;j++){
        const t=j/8,h=Math.sin(e.id+i*11+j*14+Math.floor(age*15)*1.86)
        const u=x+Math.cos(angle)*wave*r*t+h*19,v=y+Math.sin(angle)*wave*r*.5*t+Math.cos(i+j)*14*t
        c.globalAlpha=1-age/1.72
        line(c,a,b,u,v,'#16a5ff92',7)
        line(c,a,b,u,v,'#e8ffff',2)
        a=u;b=v
      }
      stamp(c,'ion',a,b,28,.75*(1-age/1.72))
    }
    c.globalAlpha=1
    for(let i=0;i<(low?20:53)&&age<2.8;i++){
      const a=i*2.4,v=(i%11)*.06+.33,dist=v*r*wave
      const px=x+Math.cos(a)*dist,py=y+Math.sin(a)*dist*.5-v*age*82
      c.globalAlpha=Math.max(0,1-age/2.8)
      line(c,px,py,px,py-12*v,'#7dfaff',2)
    }
  }
  c.restore()
}
const eventDuration={loss:.85,link:.33,detonation:1.6,collapse:1.5,cleared:.86,restored:1.8,bomb:1,intercept:.7,landed:.65,super:4,shot:.62,explosion:10,barrage:6,capture:1.4,veteran:1.4,deposit:1.6,build:.85,drop:.86}
function effect(c,e,t,z,low,teams){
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
    case 'super':return ultimateEffect(c,e,age,z,low)
    case 'detonation':{
      const k=age/e.duration,r=DEFS[e.type].splash*40*rt2
      c.save()
      c.globalAlpha=1-k
      ellipse(c,p.x,p.y,r*Math.sqrt(k),'#ffc23235','#ffe2a2',4/z)
      for(let j=0;j<8;j++){
        const a=j*.785
        stamp(c,'flame',p.x+r*Math.cos(a)*k*.7,p.y+r*Math.sin(a)*k*.35-k*47,18+38*k,1-k)
      }
      c.restore()
      return
    }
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
    case 'shot':return tracer(c,e,age,low)
    case 'intercept':return burst(c,{x:p.x,y:p.y-65},29,age/.7,e.id,low)
    case 'landed':return dust(c,p,age/.65,26,low)
    case 'bomb':
    case 'barrage':
      if(e.water)return splash(c,p,age/.96,e.id,low)
      return burst(c,p,51,age/.85,e.id,low)
    case 'explosion':{
      if(e.water)splash(c,p,age/1.2,e.id,low)
      const d=DEFS[e.type]
      return burst(c,p,d.infantry?17:d.size*39,age/(d.size>1?1.1:.79),e.id,low)
    }
    case 'drop':return dust(c,p,age/e.duration,72,low)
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
    this.fog=document.createElement('canvas')
    this.fog.width=this.size*10
    this.fog.height=this.size*5
    const explored=surface(this.fog.width,this.fog.height)
    this.explored=explored.canvas
    explored.fillStyle='#0b1622'
    explored.fillRect(0,0,this.fog.width,this.fog.height)
    explored.globalCompositeOperation='destination-out'
    this.lastFog=-1
    this.lastEvent=0
    this.effects=[]
    this.tracks=[]
    this.shells=new Map()
    this.recoil=new Map()
    this.coarse=!!window.matchMedia?.('(pointer:coarse)').matches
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
  pick(p,touch){
    let result=null,barrel=null,best=1
    for(const e of this.drawn){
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
    this.fog.width=this.explored.width=this.canvas.width=1
    this.history.clear()
    this.recoil.clear()
  }
  // Simulation snapshots arrive at 20Hz offline and 10Hz over LAN. Render
  // between consecutive authoritative positions using a separate frame clock.
  update(b,delta){
    const g=b.g,newTick=this.tick!==g.time
    this.game=g
    this.terrain.sync(g)
    if(newTick){
      // An early LAN packet can arrive halfway through the previous move.
      // Continue from the in-flight position instead of jumping to its end.
      const blend=b.send&&this.span?clamp(this.fraction+delta*1.5/this.span,.35,1):1
      this.span=clamp(g.time-(this.tick??g.time),.05,.17)
      this.tick=g.time
      this.elapsed=0
      this.alive=b.send?g.entities:g.entities.filter(e=>spottedBy(g,this.owner,e))
      const present=new Set()
      this.tracks=this.tracks.filter(s=>g.time-s.time<5)
      for(const e of this.alive){
        if(building(e))continue
        present.add(e.id)
        const prev=this.history.get(e.id)
        // Snap after a jump, e.g. a long disconnect or visual contact regained.
        const smooth=prev&&Math.abs(prev.x-e.x)+Math.abs(prev.y-e.y)<2
        if(smooth&&e.moving&&(['tank','tankHunter','arty','harvester','assault','aa','blastTank','blastCar'].includes(e.type))){
          const a=project(prev),pos=project(e),dx=pos.x-a.x,dy=pos.y-a.y,len=Math.hypot(dx,2*dy)
          if(len>1&&len<40&&this.terrain.map[Math.floor(e.x)+this.size*Math.floor(e.y)]!=='bridge'){
            const offset=14/len
            this.tracks.push({...a,time:g.time,dx,dy,sideX:-2*dy*offset,sideY:dx*.5*offset})
          }
        }
        this.history.set(e.id,{
          fromX:smooth?prev.fromX+(prev.x-prev.fromX)*blend:e.x,
          fromY:smooth?prev.fromY+(prev.y-prev.fromY)*blend:e.y,
          x:e.x,y:e.y
        })
      }
      if(this.tracks.length>320)this.tracks.splice(0,this.tracks.length-320)
      for(const id of this.history.keys())if(!present.has(id))this.history.delete(id)
      for(const [id,t] of this.recoil)if(g.time-t>.3)this.recoil.delete(id)
      // The strike marker expires on the first impact. Keep the remaining
      // six trajectories until their individual scheduled landing times.
      for(const [id,shells] of this.shells)if(shells[shells.length-1].time<g.time)this.shells.delete(id)
      for(const s of g.strikes||[])if(s.kind==='barrage'&&!this.shells.has(s.id)){
        this.shells.set(s.id,barrageShells(s).map(k=>({...project(k),owner:k.owner,time:k.time})))
      }
      this.effects=this.effects.filter(e=>g.time-e.time<e.duration)
      for(const e of g.events){
        if(e.id<=this.lastEvent)continue
        this.lastEvent=e.id
        const duration=eventDuration[e.kind]
        if(!duration||e.kind==='loss'&&!settings.damageNumbers||e.kind==='deposit'&&(e.owner!==this.owner||!e.value))continue
        if(e.kind!=='super'&&e.kind!=='capture'&&e.kind!=='barrage'&&e.kind!=='drop'&&e.owner!==this.owner&&
           !visible(g,this.owner,e.x,e.y)&&(e.tx==null||!visible(g,this.owner,e.tx,e.ty)))continue
        const item=e.kind==='shot'||e.kind==='link'?shotEvent(e,g):{...e,p:project(e),red:g.factions[e.owner]==='soviet'}
        if(e.kind==='loss'){
          item.friendly=friendlyTo(e.owner,this.owner,g)
          item.offset=(e.id%3)-1
        }
        if(e.kind==='super')item.radius=superFor(g,e.owner).radius
        if(e.kind==='shot')this.recoil.set(e.source,e.time)
        if(['barrage','explosion','super','bomb'].includes(e.kind))item.water=this.terrain.map[Math.floor(e.x)+this.size*Math.floor(e.y)]==='water'
        item.duration=duration
        this.effects.push(item)
      }
      // Bound work even when many units are firing simultaneously.
      if(this.effects.length>240)this.effects.splice(0,this.effects.length-240)
    }else this.elapsed+=delta*(b.send?1.5:1)
    this.fraction=b.send?clamp(this.elapsed/this.span,0,1):clamp((b.accum??this.elapsed)/.05,0,1)
    this.time=g.time+this.fraction*(b.send?this.span:.05)
  }
  fogOfWar(g){
    if(g.time-this.lastFog>.09){
      this.lastFog=g.time
      const f=this.fog.getContext('2d'),seen=this.explored.getContext('2d')
      const stamp=brush('sight')
      const reveal=(e,r)=>{
        const x=(e.x-e.y)*5+this.size*5,y=(e.x+e.y)*2.5
        seen.drawImage(stamp,x-r,y-r/2,2*r,r)
        f.drawImage(stamp,x-r,y-r/2,2*r,r)
      }
      f.globalCompositeOperation='copy'
      const lit=radarOnline(g,this.owner)
      f.fillStyle=lit?'#00000000':'#0b1b2998';f.fillRect(0,0,this.fog.width,this.fog.height)
      f.globalCompositeOperation='destination-out'
      for(const e of g.entities)if(friendlyTo(e.owner,this.owner,g))reveal(e,sightFor(g,e)*7.8)
      if(g.beacon?.owner===side(this.owner,g))reveal(g.beacon,BEACON_SIGHT*7.8)
      f.globalCompositeOperation='source-over'
      f.globalAlpha=lit?.85:.6
      f.drawImage(this.explored,0,0)
      f.globalAlpha=1
      // Outside the isometric world, leave the entire nav grid unobscured.
      f.globalCompositeOperation='destination-in'
      diamond(f,this.fog.width/2,this.fog.height/2,this.size/8)
      f.fillStyle='#fff';f.fill()
      f.globalCompositeOperation='source-over'
    }
    this.c.globalAlpha=.81
    this.c.drawImage(this.fog,-this.size*40,0,this.size*80,this.size*40)
    this.c.globalAlpha=1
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
  placement(g,type,point){
    const c=this.c,s=DEFS[type].size
    const {x,y}=project(point)
    const valid=canPlace(g,this.owner,type,point.x,point.y)
    c.save()
    const def=defFor(g,this.owner,type)
    if(def.range)this.ring(point,def.range)
    if(def.repairRadius)this.repairZone(point,def.repairRadius,false)
    if(valid&&def.linkRange)this.towerLinks(g,point)
    c.lineWidth=1.5/this.zoom
    for(let i=0;i<s;i++)for(let j=0;j<s;j++){
      diamond(c,x+(i-j)*40,y+(i+j-s+1)*20,1)
      c.fillStyle=valid?'#70ffe880':'#ff332999';c.strokeStyle=valid?'#bdfff9':'#ffd4cd'
      c.fill();c.stroke()
    }
    c.translate(x,y)
    c.globalAlpha=.63
    drawEntity(c,{type},g.time,this.teams[this.owner],false,g.factions[this.owner])
    c.restore()
  }
  health(e,b){
    const {x,y}=project(e),z=this.zoom,c=this.c,def=defFor(b.g,e.owner,e.type)
    const r=clamp(e.hp/maxHp(b.g,e),0,1)
    const w=Math.max(23/z,building(e)?def.size*34:def.infantry?25:37),h=4/z
    const top=y-modelTop(e)-10/z
    c.fillStyle='#0d1820';c.fillRect(x-w/2-1/z,top-1/z,w+2/z,h+2/z)
    c.fillStyle=r>.55?'#82f574':r>.25?'#fac251':'#f35539';c.fillRect(x-w/2,top,w*r,h)
    c.fillStyle='#ffffff55';c.fillRect(x-w/2,top,w*r,1/z)
    if(building(e)&&(b.hover===e.id||b.selected.has(e.id))){
      const role={hq:'建造',power:'供电',refinery:'收矿',barracks:'步兵',factory:'战车',radar:'侦察',airfield:'航空',depot:'维修',lab:'科技',shipyard:'海军',superweapon:'超武'}[e.type]
      const name=def.name+(role&&!def.name.includes(role)?'  /  '+role:'')
      c.save();c.translate(x,top);c.scale(1/z,1/z)
      c.font='bold 12px system-ui';c.textAlign='center';c.textBaseline='middle'
      const width=c.measureText(name).width+14
      c.fillStyle='#0c1217ed';c.fillRect(-width/2,-24,width,20)
      c.fillStyle=friendlyTo(e.owner,this.owner,b.g)?'#9ae2da':'#ff957e'
      c.fillRect(-width/2,-24,2,20);c.fillText(name,0,-14)
      c.restore()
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
  drawModel(e,b,low,forceHover){
    const c=this.c,z=this.zoom,t=this.time
    const {x,y}=project(e),d=defFor(b.g,e.owner,e.type),sel=b.selected.has(e.id)
    c.save()
    if(d.naval)this.terrain.clipUnderBridges?.(c)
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
        line(c,0,0,target.x-x,target.y-y,'#eafff4ad',1.25/z)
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
    if(e.type==='superweapon')model={...model,chargeRatio:(b.g.players[e.owner]?.superCharge||0)/100}
    if(e.type==='mcv'&&this.terrain.map[Math.floor(e.x)+Math.floor(e.y)*this.size]==='water')model={...model,afloat:true}
    if(e.type==='submarine')model={...model,dived:!(e.revealedUntil>t)}
    if(e.type==='transport')model={...model,ashore:!['water','bridge'].includes(this.terrain.map[Math.floor(e.x)+Math.floor(e.y)*this.size])}
    drawEntity(c,model,t,this.teams[e.owner],low,b.g.factions[e.owner])
    if(e.type==='transport'&&e.owner===this.owner&&(sel||e.cargoIds?.length||e.order==='loading')){
      const title=e.order==='loading'?'登船 ':e.order==='unload'?'登陆 ':'舱位 '
      label(c,0,-(heights.transport+24/z),z,title+occupiedSeats(e)+'/8','#a9f9ed')
    }
    if(e.disabledUntil>t){
      const h=heights[e.type]||38
      const angle=t*7+e.id
      for(let i=0;i<3;i++){
        const a=angle+i*2.09
        const u=Math.cos(a)*(d.size*16),v=-h*.62+Math.sin(a)*h*.36
        line(c,u,v,u+5,v+6,'#59f6ff',2/z)
        line(c,u+5,v+6,u-2,v+11,'#bcdcff',1.4/z)
      }
      if(sel||building(e))label(c,0,-h-26/z,z,'瘫痪 '+Math.ceil(e.disabledUntil-t)+'s','#92eeff')
    }else if(e.offline)label(c,0,-(heights[e.type]||46),z,'断电','#ffae71')
    if(e.hp<maxHp(b.g,e)*.47&&!d.infantry)plume(c,0,-d.size*14-(d.flying?42:0),7+5*d.size,t,e.id,low)
    c.restore()
  }
  fieldOrders(b,show,forceHover){
    const c=this.c,g=b.g,z=this.zoom,v=this.view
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
  paint(b,delta=0){
    const g=b.g,c=this.c,z=this.zoom,v=this.view
    this.update(b,delta)
    const t=this.time, low=!!b.interacting||!!b.pinch||z<.4
    const show=(p,pad=196)=>p.x>v.left-pad&&p.x<v.right+pad&&p.y>v.top-pad&&p.y<v.bottom+pad
    c.setTransform(this.dpr,0,0,this.dpr,0,0)
    c.save()
    c.scale(z,z);c.translate(-v.left,-v.top)
    this.terrain.draw(c,v,t,g.ores,this.alive,low)
    if(z>.4&&this.tracks.length)tracks(c,this.tracks,t,show)
    const fx=this.effects.filter(e=>show(e.p,e.kind==='super'?e.radius*40*rt2:196)||(e.end&&show(e.end)))
    for(const e of fx)if(e.kind==='explosion'||e.kind==='barrage')wreck(c,e,t-e.time,low)
    else if(e.kind==='super'&&e.red&&!e.water)stamp(c,'ash',e.p.x,e.p.y,170,Math.max(0,1-(t-e.time)/4),85)
    this.fogOfWar(g)
    for(const field of g.radiation||[]){
      const p=project(field),r=field.radius*40*rt2
      if(!show(p,r)||!friendlyTo(field.owner,this.owner,g)&&!visible(g,this.owner,field.x,field.y))continue
      c.save()
      c.globalAlpha=clamp((field.until-t)*2,0,1)
      ellipse(c,p.x,p.y,r,'#7fa91b47','#c2ff58a6',1.5/z)
      for(let i=0;i<(low?8:23);i++){
        const a=i*2.4+t*.14,k=(t*.6+i*.31)%1,h=r*(.2+.78*(i%7)/7)
        const x=p.x+Math.cos(a)*h,y=p.y+Math.sin(a)*h*.5-k*40
        ellipse(c,x,y,6+14*k,'#c2ed4224')
        ellipse(c,x,y,2.5*(1-k),'#daff8b')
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
      if(!show(project(e),220))continue
      const prev=this.history.get(e.id)
      list.push(!prev?e:{...e,
        x:prev.fromX+(prev.x-prev.fromX)*this.fraction,
        y:prev.fromY+(prev.y-prev.fromY)*this.fraction})
    }
    list.sort((a,b)=>(DEFS[a.type].flying?1e3:0)-(DEFS[b.type].flying?1e3:0)+a.x+a.y-b.x-b.y)
    this.drawn=list
    if(g.beacon&&show(project(g.beacon),258))beacon(c,g.beacon,z,t,low,list,this.flags)
    const forceHover=b.forceHover
    for(const e of list)this.drawModel(e,b,low,forceHover)
    for(const f of g.flights){
      if(f.start>t||!show(project(f),108)||!friendlyTo(f.owner,this.owner,g)&&!visible(g,this.owner,f.x,f.y))continue
      const a=Math.max(0,Math.min(.06,t-g.time)),pos=project({x:f.x+10.5*a*Math.cos(f.angle),y:f.y+10.5*a*Math.sin(f.angle)})
      const h=Math.min(1,(t-f.start)*2.6)
      c.save()
      c.translate(pos.x,pos.y-29*h)
      c.scale(.57,.57)
      drawEntity(c,{...f,moving:true},t,this.teams[f.owner],low,g.factions[f.owner])
      c.restore()
    }
    // Batch particles before bars and command feedback, so health and orders
    // are readable even during the seven impacts of a support strike.
    for(const shells of this.shells.values())for(const s of shells)if(show(s,430))fallingShell(c,s,s.time-t)
    for(const e of fx)if(e.kind!=='loss')effect(c,e,t,z,low,e.kind==='capture'?this.flags:this.teams)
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
      if(b.selected.has(e.id)||b.hover===e.id||settings.bars||e.hp<maxHp(g,e)||e.repairing||e.servicedUntil>t||e.rank>0)this.health(e,b)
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
      if(show(p,e.kind==='super'?Math.max(420,superFor(g,e.owner).radius*40*rt2):420))incoming(c,e,p,z,t,this.owner,this.teams,g)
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
    if(b.place&&b.ghost)this.placement(g,b.place,b.ghost)
    if(b.mode==='unload'&&(b.aim||b.pointer)){
      const point=b.aim||this.from(b.pointer),land=landingPoint(g,point.x,point.y),p=project(land||point)
      strikeRing(c,p,1.9,z,t,land?'#7affcd':'#ff725c',false)
      label(c,p.x,p.y-48-15/z,z,land?'登陆点':'需要陆地空位',land?'#b7ffd6':'#ffbba7')
    }
    this.fieldOrders(b,show,forceHover)
    if(SUPPORT[b.mode]&&(b.aim||b.pointer)){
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
      const color=result!==true||own+allies?'#ff6742':d.friendlyFire?'#ffbd61':'#84ffc2'
      strikeRing(c,p,d.radius,z,t,color,b.mode!=='drop'&&b.mode!=='paradrop')
      if(d.friendlyFire){
        const warn=own+allies?'己方 '+own+' · 队友 '+allies:'可伤及友军'
        const info=result!==true?result:'半径 '+d.radius+' 格 · '+warn
        const y=p.y-44/z<v.top+32/z?p.y+44/z:p.y-44/z
        if(show(p,0))label(c,clamp(p.x,v.left+107/z,v.right-107/z),y,z,info,color)
      }else if(result!==true){
        const gap=(result.length*6+12)/z,dy=d.radius*20*rt2+16/z
        const x=clamp(p.x,v.left+gap,v.right-gap)
        label(c,x,p.y-dy<v.top+63/z?p.y+dy:p.y-dy,z,result,'#ffac83')
      }
    }
    c.restore()
    if(g.mission&&!low&&!b.reduced){
      const snow=['moscow','ardennes'].includes(g.mission.id)
      const ash=['stalingrad','berlin','dunkirk'].includes(g.mission.id)
      if(snow||ash){
        c.save()
        c.fillStyle=snow?'#ebfbff':'#ffb168'
        const speed=snow?44:-18
        const n=Math.min(165,Math.ceil(this.w*this.h/7200))
        for(let i=0;i<n;i++){
          const depth=.6+(i%7)*.17
          const x=(this.w+i*257+(18*t+Math.sin(t*.86+i)*11)*depth)%this.w
          const y=((this.h+i*233+speed*t*depth)%this.h+this.h)%this.h
          c.globalAlpha=.28+.17*Math.sin(t*2+i*1.36)
          c.fillRect(x,y,depth,depth*1.5)
        }
        c.restore()
      }
    }
    if(b.box){
      const {a,p}=b.box
      c.fillStyle='#6af3dd26';c.strokeStyle='#b1ffdb';c.lineWidth=1.5
      c.fillRect(a.x,a.y,p.x-a.x,p.y-a.y);c.strokeRect(a.x,a.y,p.x-a.x,p.y-a.y)
    }
  }
}
