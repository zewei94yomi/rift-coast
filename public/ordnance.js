import {puff} from './atmosphere.js'

// Shared cue sheets, in simulation seconds. Both the audio mixer and the
// renderer consult these timings; no animation ever modifies game state.
const profile=(kind,flight,tail,power,launch,hit)=>({kind,flight,duration:flight+tail,power,launch,hit})
const rifle=profile('gun',.105,.12,.48,'rifle','hit')
const burst=profile('gun',.105,.15,.71,'rifle','hit')
const marksman=profile('gun',.12,.2,1,'rifle','hit')
const shell=(flight,power)=>profile('shell',flight,.61,power,power>1.15?'heavy':'tank','shell')
const rocket=(flight,power)=>profile('missile',flight,.71,power,'rocket','shell')
const flak=(flight,power)=>profile('flak',flight,.52,power,power>.8?'tank':'rifle','shell')
const ships=rocket(.415,.98),armor=rocket(.315,.75),interceptor=rocket(.285,.78)
const common={
  rifle,para:rifle,sharpshooter:marksman,scout:burst,transport:burst,harvester:rifle,mcv:rifle,
  tank:shell(.20,1),tankHunter:shell(.155,1.09),siegeGun:shell(.46,1.53),
  grenadier:shell(.34,.68),rocket:rocket(.305,.84),destroyer:ships,
  submarine:profile('torpedo',.43,.54,.94,'sonar','water')
}
const west={...common,arty:shell(.4,1.23),aa:armor,flak:armor,cutter:burst,commando:rifle,
  fighter:interceptor,turret:burst,heli:burst,bunker:burst}
const east={...common,arty:rocket(.46,1.19),assault:shell(.335,1.34),cruiser:shell(.43,1.37),
  flak:flak(.19,.91),aa:flak(.142,.61),heli:rocket(.28,.83),cutter:shell(.20,.73),sniper:shell(.39,.83)}
const air=t=>t==='fighter'||t==='falcon'||t==='heli'
const navy=new Set(['cutter','transport','submarine','destroyer','carrier','cruiser','shipyard'])
const armorPlate=new Set(['tank','tankHunter','assault','arty','mcv','aa','scout','blastTank','harvester','turret'])
export function weaponProfile(type,red,targetType){
  if(type==='fighter'&&red)return air(targetType)?burst:null
  if(type==='falcon')return air(targetType)?interceptor:null
  return (red?east:west)[type]??null
}

const sat=v=>v<0?0:v>1?1:v
const ease=t=>1-(1-t)*(1-t)
function noise(i){
  let n=Math.imul(i^0x4f94ab45,0x51ac712b)
  n=Math.imul(n^n>>>15,0x52f9186d)
  return ((n^n>>>16)>>>0)/4294967296
}

// Small reusable textures. Alpha, falloff and tint are baked at first use;
// a broadside needs no per-shot gradient, readback, filter or live particles.
let glow,jet,round,rocketBody,shade
function bake(w,h,paint){
  const sheet=document.createElement('canvas')
  sheet.width=w;sheet.height=h
  paint(sheet.getContext('2d'))
  return sheet
}
function ramp(g,stops){
  for(const [u,color] of stops)g.addColorStop(u,color)
  return g
}
function turbulence(x,y){
  const ix=Math.floor(x),iy=Math.floor(y),j=ix+iy*53
  const u=x-ix,v=y-iy
  return ((1-u)*noise(j)+u*noise(j+1))*(1-v)+((1-u)*noise(j+53)+u*noise(j+54))*v
}
function prepare(){
  glow=bake(128,128,b=>{
    b.fillStyle=ramp(b.createRadialGradient(64,64,0,64,64,64),[
      [0,'#fffff6'],[.083,'#ffedbbef'],[.2,'#ffaa49c1'],[.38,'#ff681765'],[.72,'#fa330c1e'],[1,'#f6330000']])
    b.fillRect(0,0,128,128)
  })
  shade=bake(48,48,b=>{
    b.fillStyle=ramp(b.createRadialGradient(24,24,0,24,24,24),[[0,'#100d15b8'],[1,'#231c1b00']])
    b.fillRect(0,0,48,48)
  })
  jet=bake(144,72,b=>{
    // A turbulent jet with a narrow hot core and diffusing pressure lobes.
    // Stretch the outer noise parallel to the bore, as in the tracer wake.
    const pixels=b.createImageData(144,72),data=pixels.data
    for(let i=0;i<144*72;i++){
      const x=(i%144)/144,y=(Math.floor(i/144)-35.5)/36
      const q=turbulence(x*5,y*6)-.5,g=turbulence(x*11,y*18)-.5
      const radius=.12+.54*(1-(2*x-1)**2)
      const r=y/radius
      const density=sat(1.18-x-.8*r*r+.48*q+.26*g)
      const core=sat(1.25-x-5*r*r+.32*q)
      const f=sat(density*.72+core*.56)
      const fade=sat((1-x)*6)*sat(x*18)*sat(6-6*Math.abs(y))
      data[i*4]=255
      data[i*4+1]=66+212*f
      data[i*4+2]=14+233*f*f
      data[i*4+3]=255*f*fade
    }
    b.putImageData(pixels,0,0)
  })
  round=bake(164,24,b=>{
    // A tight white streak surrounds the point, cooling to a short amber wake.
    const pixels=b.createImageData(164,24),data=pixels.data
    for(let i=0;i<164*24;i++){
      const u=(i%164)/164,v=(Math.floor(i/164)-11.5)/12
      const heat=sat((u-.25)*1.6)
      const fall=sat(1-v*v/(.19+.22*u))
      const tip=sat((1-u)*19)
      data[i*4]=255
      data[i*4+1]=101+heat*154
      data[i*4+2]=20+heat**3*232
      data[i*4+3]=255*sat(u*1.2)*tip*fall
    }
    b.putImageData(pixels,0,0)
  })
  rocketBody=bake(108,44,b=>{
    b.fillStyle='#4f5156';b.strokeStyle='#1e2126';b.lineWidth=2
    b.beginPath()
    b.moveTo(6,22);b.lineTo(2,2);b.lineTo(33,16)
    b.lineTo(33,28);b.lineTo(2,42);b.closePath()
    b.fill();b.stroke()
    b.fillStyle=ramp(b.createLinearGradient(0,12,0,31),[
      [0,'#525e68'],[.22,'#fffbe4'],[.44,'#cac7ba'],[.71,'#626163'],[1,'#19181e']])
    b.beginPath()
    b.moveTo(6,13);b.lineTo(78,13);b.lineTo(106,22);b.lineTo(78,31);b.lineTo(6,31)
    b.closePath();b.fill();b.stroke()
    b.fillStyle='#cc4a24';b.fillRect(62,14,10,15)
    b.fillStyle='#ffdc86';b.fillRect(62,14,10,3)
    b.fillStyle='#393739';b.fillRect(26,13,5,17)
    b.fillStyle='#ffb654';b.fillRect(2,14,7,16)
  })
}
function light(c,x,y,w,h,alpha){
  if(alpha<=.005)return
  c.globalAlpha=sat(alpha)
  c.drawImage(glow,x-w,y-h,2*w,2*h)
  c.globalAlpha=1
}
function streak(c,x,y,angle,length,width,alpha){
  c.save();c.translate(x,y);c.rotate(angle)
  c.globalAlpha=sat(alpha)
  c.drawImage(round,-length,-width,length,width*2)
  c.restore()
}

function launch(c,e,t,a,scale,low,reduced){
  const {p,profile}=e
  const rifle=profile.kind==='gun',rocket=profile.kind==='missile'
  if(t>(rifle?.1:low?.39:.61))return
  const hot=sat(1-t/(rifle?.105:rocket?.154:.175))
  // The flash is attached to the barrel and the pressure wave to the hull.
  // The hull position remains fixed at ignition even on a moving tank.
  const x=(e.x-e.y)*40,y=(e.x+e.y)*20
  if(!rifle&&!reduced&&!low&&!air(e.type)&&!navy.has(e.type)){
    const u=sat(t/.49),r=scale*(21+ease(u)*48)
    const strength=(1-u)*Math.min(1,u*9)*.88
    if(strength>.02){
      const dx=Math.cos(a),dy=Math.sin(a)
      for(let side=-1;side<2;side+=2){
        const sx=x+(.23*dx-side*dy)*r,sy=y+(.23*dy+side*dx)*r*.5
        puff(c,'dust',sx,sy,scale*(25+u*39),strength,side*.14,e.id+side,.64)
      }
    }
  }
  c.save();c.translate(p.x,p.y);c.rotate(rocket?a+Math.PI:a)
  if(!rifle){
    const u=sat(t/.61),d=(5+ease(u)*41)*scale
    const r=(13+u*22)*scale
    puff(c,'steam',d,0,r*(rocket?1.58:1.37),.71*(1-u),-.06,e.id,.74)
    if(!low&&u<.82){
      puff(c,'soot',d*.68,3,r*.92,.51*(1-u),.24,e.id+1,.87)
      if(!rocket&&u<.49){
        const step=2+d*.55
        puff(c,'steam',3,step,step,.45-u,.17,e.id,.74)
        puff(c,'steam',3,-step,step,.45-u,-.17,e.id+2,.74)
      }
    }
  }
  if(hot>0){
    const s=scale*(rifle?.53:1)*(.55+hot*.51)
    c.globalCompositeOperation='lighter'
    c.globalAlpha=hot*(reduced?.46:1)
    c.drawImage(jet,-6*s,-29*s,77*s,58*s)
    if(!rifle&&!low&&!rocket&&!reduced){
      // Twin muzzle brake vents outlive the tip of the cone.
      c.save();c.rotate(Math.PI*.57)
      c.drawImage(jet,-4*s,-9*s,33*s,18*s)
      c.rotate(-Math.PI*1.14);c.drawImage(jet,-4*s,-9*s,33*s,18*s)
      c.restore()
    }
    light(c,11*s,0,63*s,37*s,hot*(reduced?.32:.74))
    c.globalCompositeOperation='source-over'
  }
  c.restore()
  if(!rifle&&hot>.02&&!reduced){
    c.globalCompositeOperation='lighter'
    const midX=p.x+(x-p.x)*.46,midY=p.y+(y-p.y)*.25
    light(c,midX,midY,78*scale,47*scale,hot*.60)
    if(!low)light(c,p.x,p.y,58*scale,2.6*scale,hot*.81)
    c.globalCompositeOperation='source-over'
  }
}

// The smoke ages at the point actually crossed by the motor. Even the first
// and last wisps remain on that path as a projectile accelerates and pitches.
function missile(c,e,t,k,dx,dy,arc,side,s,low,reduced){
  const {p,flight=e.profile.flight}=e
  const f=k*(.47+.53*k),dist=Math.hypot(dx,dy)
  const mx=dist?-dy*side/dist:0,my=dist?dx*side/dist:0
  const u=4*f*(1-f)
  const x=p.x+dx*f+mx*u,y=p.y+dy*f+(my-arc)*u
  if(t<flight+.46){
    const n=low||reduced?7:Math.min(23,7+Math.floor((dist+arc)*.04))
    const width=(dist+arc)/(1.52*n)
    for(let i=0;i<n;i++){
      const a=i/n
      if(a>=f)break
      const age=t-flight*(Math.sqrt(.2209+2.12*a)-.47)/1.06
      const life=sat(age/.46)
      if(life>=1)continue
      const r=s*(9+life*24+noise(i)*4),length=r+width
      const w=4*a*(1-a)
      const drift=low?0:life*(8*noise(e.id+i*3)-4)
      const sx=p.x+dx*a+mx*w+life*9,sy=p.y+dy*a+(my-arc)*w-life*18+drift
      const a1=Math.atan2(dy+4*(my-arc)*(1-2*a),dx+4*mx*(1-2*a))
      puff(c,'steam',sx,sy,length,.61*(1-life)*(low?.81:1),a1,i,r/length)
    }
  }
  if(t>=flight)return
  // The tangent, including the lateral spread and pitch, drives the fins.
  const a=Math.atan2(dy+(my-arc)*4*(1-2*f),dx+mx*4*(1-2*f))
  if(!low&&!reduced){
    const groundY=(e.x+e.y)*20+(e.tx+e.ty-e.x-e.y)*20*f
    c.globalAlpha=.5-.3*u
    c.drawImage(shade,x-19,groundY-8,38,16)
    c.globalAlpha=1
  }
  c.save();c.translate(x,y);c.rotate(a)
  const size=s*(1-.15*u)
  c.scale(size,size)
  const tail=(low?25:34)+6*Math.sin(t*93+e.id)
  c.globalCompositeOperation='lighter'
  light(c,-18,0,tail,13,reduced?.35:.93)
  c.drawImage(round,-tail-10,-5,tail,10)
  c.globalCompositeOperation='source-over'
  c.drawImage(rocketBody,-14,-6,30,12)
  c.restore()
}

function tracer(c,e,k,dx,dy,arc,scale,low,reduced){
  const {p,profile}=e,gun=profile.kind==='gun',flak=profile.kind==='flak'
  const x=p.x+dx*k,y=p.y+dy*k-4*arc*k*(1-k)
  const a=Math.atan2(dy-4*arc*(1-2*k),dx)
  const d=Math.hypot(dx,dy)
  const length=Math.min(d*k+6,(gun?43:flak?54:68)*scale)
  c.globalCompositeOperation='lighter'
  streak(c,x,y,a,length,gun?2.8*scale:3.9*scale,reduced?.67:1)
  if(!gun||!low)light(c,x,y,scale*(gun?9:18),scale*(gun?8:15),reduced?.48:.92)
  if(!low&&!reduced&&flak&&e.type==='aa'){
    const h=Math.sin(a)*-4,v=Math.cos(a)*4
    streak(c,x+h-dx*.053,y+v-dy*.053,a,length*.89,scale*3.4,.92)
  }
  c.globalCompositeOperation='source-over'
}

// One bounded fan, with gravity and drag; the brightest fragments are at
// the leading edge. Each spoke has independent speed and residual heat.
function spall(c,e,t,size,angle,steel,wet,low){
  const count=low?4:steel?15:10
  if(t>=.42)return
  const back=angle+Math.PI
  c.save();c.globalCompositeOperation='lighter'
  c.lineCap='round'
  for(let i=0;i<count;i++){
    const seed=e.id+i*13,f=noise(seed)
    const u=t/(.17+f*.25)
    if(u>=1)continue
    const theta=steel&&i%3!==1?back+(noise(seed+20)-.5)*2.6:i*2.4+e.id
    const v=size*(.65+f*1.82),vx=v*Math.cos(theta),vy=v*Math.sin(theta)*.61
    const rise=size*(1.15+noise(seed+17)*3.1)
    const a=ease(u),prev=Math.max(0,u-.094),a0=ease(prev)
    const x=vx*a,y=vy*a-rise*u*(1-u)
    c.globalAlpha=sat(1.25-u*1.38)
    c.lineWidth=.86+f
    c.strokeStyle=wet?'#c4efff':i%4===0?'#ff6b24':i%3===0?'#ffca53':'#fff7cb'
    c.beginPath()
    c.moveTo(vx*a0,vy*a0-rise*prev*(1-prev));c.lineTo(x,y);c.stroke()
    if(!low&&!wet&&i%3===0)light(c,x,y,8,7,.88*(1-u))
  }
  c.restore()
}

function strike(c,e,t,angle,scale,low,reduced){
  const {end,profile,id}=e,gun=profile.kind==='gun'
  c.save();c.translate(end.x,end.y)
  if(gun){
    const life=t/(profile.duration-profile.flight)
    if(!reduced&&!low)spall(c,e,t*2.3,10*scale,angle,true,false,true)
    c.globalCompositeOperation='lighter'
    light(c,0,0,26*scale,21*scale,(reduced?.45:.99)*(1-life))
    c.restore()
    return
  }
  const wet=e.water||profile.kind==='torpedo'||navy.has(e.targetType)
  const steel=armorPlate.has(e.targetType)
  const sky=profile.kind==='flak'||air(e.targetType)
  const u=sat(t/(profile.duration-profile.flight))
  const radius=(sky?29:steel?25:32)*scale
  const h=radius*(.32+ease(u)*1.23)
  const hot=sat(1-t/(sky?.2:.27)),smoke=(1-u)*sat(t*19)
  if(wet){
    puff(c,'steam',-h*.36,-h*.82,h*.58,1-u,-.46,id,1.95)
    puff(c,'steam',h*.36,-h*.97,h*.77,1-u,.44,id+1,2.24)
    puff(c,'mist',0,0,radius*(1+u),1-u,0,id+2,.38)
  }else{
    if(!sky&&!low)puff(c,'dust',0,10,radius*(.57+1.65*ease(u)),.74*smoke,0,id+1,.43)
    puff(c,'soot',10*u,-h*.75,radius*(.62+u),smoke,0,id,1.11)
    if(!low){
      const dx=(noise(id)-.5)*radius*1.4
      puff(c,'soot',dx,-h*.91,radius*(.52+.64*u),smoke,-.31,id+2,1.23)
      if(sky)puff(c,'soot',-dx,h*.05,radius*(.71+.52*u),smoke,.23,id+1)
    }
    if(hot>.02)puff(c,'ember',0,-h*.46,radius*(.75+.35*hot),hot,0,id,1.12)
  }
  if(hot>.01){
    c.globalCompositeOperation='lighter'
    light(c,0,-3,radius*2.26,radius*1.86,hot*(reduced?.33:.92))
    if(!low&&!reduced)light(c,0,-4,radius*2.53,radius*.14,hot)
    c.globalCompositeOperation='source-over'
  }
  if(!reduced)spall(c,e,t,radius*1.13,angle,steel,wet,low)
  c.restore()
}

function torpedo(c,e,k,dx,dy,low){
  const x=e.p.x+dx*k,y=e.p.y+dy*k
  c.save();c.translate(x,y);c.rotate(Math.atan2(dy,dx))
  const length=Math.min(95,Math.hypot(dx,dy)*k)
  const n=low?4:10
  for(let i=1;i<=n;i++){
    const u=i/n,v=length*u
    const w=(u*2.8+1.7)*(i%2?1:-1)
    puff(c,'steam',-v,w,12+u*14,.86*(1-u),0,i,.23+u*.46)
  }
  c.lineWidth=1.2;c.strokeStyle='#c8f3ff80'
  c.beginPath();c.moveTo(-length,length*.13);c.quadraticCurveTo(-5,6,4,0)
  c.quadraticCurveTo(-5,-6,-length,-length*.13);c.stroke()
  c.fillStyle='#b6dfed';c.fillRect(-16,-1.2,20,2.4)
  c.fillStyle='#34535c';c.fillRect(-14,-1,16,1.3)
  c.restore()
}

export function ordnance(c,e,age,low,reduced){
  const profile=e.profile
  if(!profile||profile.kind==='bomb')return false
  if(age<0||age>=profile.duration)return true
  if(!glow)prepare()
  const {p,end,flight=profile.flight}=e
  const dx=end.x-p.x,dy=end.y-p.y
  const k=sat(age/flight),s=profile.power
  const guided=profile.kind==='missile'
  const arc=guided?Math.min(e.type==='arty'?140:e.type==='destroyer'?83:48,Math.hypot(dx,dy)*.22):(e.arc||0)
  const angle=Math.atan2(dy-4*arc,dx)
  c.save()
  if(profile.kind==='torpedo'){
    if(age<flight)torpedo(c,e,k,dx,dy,low)
  }else{
    if(age<.61)launch(c,e,age,angle,s,low,reduced)
    if(guided){
      const offset=(e.id%2?-1:1)*(e.salvo?20:11)
      missile(c,e,age,k,dx,dy,arc,offset,s,low,reduced)
      if(e.salvo&&!low)missile(c,e,age,k,dx,dy,arc*.93,-offset,s*.86,false,reduced)
    }else if(age<flight)tracer(c,e,k,dx,dy,arc,s,low,reduced)
  }
  if(age>=flight)strike(c,e,age-flight,Math.atan2(dy+4*arc,dx),s,low,reduced)
  c.restore()
  return true
}
