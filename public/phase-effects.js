// Projected field effects. The baked sprites supply the exact silhouettes,
// including alternate hulls and the current turret orientation. Nothing
// here alters world state or requires reading pixels from the game view.
import {puff} from './atmosphere.js'
const tau=2*Math.PI
const sat=x=>Math.max(0,Math.min(1,x))
const smooth=x=>sat(x)**2*(3-2*sat(x))
const fract=x=>x-Math.floor(x)
const stamps=new Map()
const tones={
  violet:['#fffaff','#aa8ffaec','#6d29e698','#2708a000'],
  frost:['#efffff','#8eeaffee','#1e6dffa0','#360bd300'],
  ice:['#ffffff','#7effffda','#00a8ff60','#005aff00'],
  lava:['#fff6cb','#ff9a42ed','#ff2d00a6','#ff030000'],
  ruby:['#fff7f2','#ff566ce0','#ff002685','#ca000000']
}
function glow(c,name,x,y,r,h,alpha){
  if(alpha<.005||r<.05||h<.05)return
  let canvas=stamps.get(name)
  if(!canvas){
    canvas=document.createElement('canvas')
    canvas.width=canvas.height=144
    const pen=canvas.getContext('2d'),gradient=pen.createRadialGradient(72,72,0,72,72,72)
    for(const [i,stop] of [0,.13,.37,1].entries())gradient.addColorStop(stop,tones[name][i])
    pen.fillStyle=gradient;pen.fillRect(0,0,144,144)
    stamps.set(name,canvas)
  }
  const a=c.globalAlpha
  c.globalAlpha=a*sat(alpha)
  c.drawImage(canvas,x-r,y-h,r*2,h*2)
  c.globalAlpha=a
}
function stroke(c,color,width){
  c.lineWidth=width;c.strokeStyle=color;c.stroke()
}
function ring(c,x,y,r,h,color,width=1,a=0,b=tau){
  c.beginPath();c.ellipse(x,y,r,h,0,a,b)
  stroke(c,color,width)
}
function bolt(c,t,ax,ay,bx,by,red=false){
  c.beginPath();c.moveTo(ax,ay)
  const phase=Math.floor(t*14)*1.764
  for(let k=1;k<9;k++){
    const u=k/9, jitter=4*Math.sin(u*Math.PI)
    c.lineTo(ax+(bx-ax)*u+jitter*Math.sin(phase+7.95*k),ay+(by-ay)*u+jitter*Math.cos(k*11-phase))
  }
  c.lineTo(bx,by)
  stroke(c,red?'#ff35167d':'#0678ff89',4.5)
  stroke(c,red?'#ffab45':'#39ddff',2)
  stroke(c,'#fcffff',.77)
}

// The gate and the exposed collector share their anchor points with
// phaseLab() in sprites.js and with their painted production cards.
export function reactor(c,t,east,ratio=.7,lean=false){
  const charge=sat(ratio),strength=.18+.82*charge,spin=lean?.1:t
  c.save()
  c.translate(0,east?-90:-86)
  c.globalCompositeOperation='lighter'
  if(east){
    for(const s of [-1,1]){
      glow(c,'lava',s*51,-9,18,17,strength)
      if(!lean&&charge>.18)bolt(c,spin+s*1.67,s*51,-9,s*29,-4,true)
      if(charge>.66&&!lean)bolt(c,spin-s*.28,s*51,-9,s*24,13,true)
    }
    glow(c,'ruby',0,1,68,39,.42*strength)
    glow(c,'lava',0,7,34,7,.87*strength)
    ring(c,0,2,33,15,'#ffc48e9b',1.4,.15,tau*.48)
    for(let j=0;j<12;j++){
      const a=(j/12+spin*.1)*tau
      if(Math.sin(a)<0)continue
      glow(c,'lava',Math.cos(a)*33,Math.sin(a)*15+2,4,4,strength)
    }
    if(charge>=.99)glow(c,'ruby',0,-48,22,22,.75+.15*Math.cos(spin*6))
  }else{
    const r=30.5
    c.globalCompositeOperation='source-over'
    c.globalAlpha*=strength
    c.beginPath();c.arc(0,0,r,0,tau);c.fillStyle='#061739f0';c.fill()
    c.globalCompositeOperation='lighter'
    glow(c,'frost',0,0,51,51,.46)
    for(let j=0;j<(lean?6:17);j++){
      const q=fract(j*.457-spin*.52),a=j*2.4-spin*2.6+q
      const radius=3+q*r*.9
      ring(c,0,0,radius,radius*.97,j%3?'#1797ff98':'#9bf7ffbf',.5+q,a,a+.08+q*.9)
    }
    ring(c,0,0,r,r,'#579bffb8',4)
    ring(c,0,0,r+1,r+1,'#caffffdf',1)
    glow(c,'ice',0,0,21,21,.94)
    glow(c,'ice',0,0,62,2.3,charge)
    if(!lean&&charge>.8)for(const side of [-1,1])bolt(c,spin+side*.6,0,0,31*side,4)
  }
  c.restore()
}

// Keep a pair of lightweight rim and lacquer masks per current texture
// frame. Weak keys let the renderer discard them with an unused atlas.
const rims=[new WeakMap(),new WeakMap()]
function lacquer(frame,red){
  const map=rims[+red]
  if(map.has(frame))return map.get(frame)
  const layer=document.createElement('canvas')
  layer.width=Math.ceil(frame.w)+6;layer.height=Math.ceil(frame.h)+6
  const c=layer.getContext('2d')
  const paint=(x,y)=>{
    if(frame.cv)c.drawImage(frame.cv,x,y,frame.w,frame.h)
    else c.drawImage(frame.image,frame.u,frame.v,frame.w0,frame.h0,x,y,frame.w,frame.h)
  }
  for(const [dx,dy] of [[0,-2],[-1.6,0],[1.6,0],[0,1.2]])paint(3+dx,3+dy)
  c.globalCompositeOperation='source-in'
  c.fillStyle=red?'#ffb25a':'#a0ffff'
  c.fillRect(0,0,layer.width,layer.height)
  c.globalCompositeOperation='destination-out'
  paint(3,3)
  c.globalCompositeOperation='source-over'
  paint(3,3)
  c.globalCompositeOperation='source-atop'
  const k=c.createLinearGradient(0,0,0,layer.height)
  k.addColorStop(0,red?'#ffcf9fa8':'#cbfffdc9')
  k.addColorStop(.42,red?'#e21615a5':'#36caffbb')
  k.addColorStop(1,red?'#9e0028c8':'#1e58ffcc')
  c.fillStyle=k;c.fillRect(3,3,frame.w,frame.h)
  map.set(frame,layer)
  return layer
}
export function fieldArmor(c,e,t,pose,low,reduced){
  const red=e.ironUntil>t
  const left=(red?e.ironUntil:e.phaseUntil)-t
  if(!pose||!(left>0))return
  const body=pose.s
  const w=Math.max(19,body.w*.54),h=body.h*.6,y=body.y+body.h*.51
  const level=reduced?1:.9+.1*Math.sin(t*4)
  c.save()
  c.globalAlpha*=sat(.38+left*2)*level
  const opacity=c.globalAlpha
  for(const frame of [body,pose.gun]){
    if(!frame)continue
    const layer=lacquer(frame,red)
    c.drawImage(layer,frame.x-3,frame.y-3)
  }
  c.globalCompositeOperation='lighter'
  if(!low&&!reduced){
    const q=fract(t*.84+e.id*.57)
    const off=y+h*(1-q*2)
    glow(c,red?'ruby':'ice',0,off,w*.94,5,Math.sin(q*Math.PI)*.55)
  }
  c.globalAlpha=opacity
  ring(c,0,0,w,w*.39,red?'#ff632a75':'#54eaff78',1.4,0,Math.PI)
  glow(c,red?'ruby':'frost',0,y,w*1.35,h*1.65,.14)
  c.restore()
}

export const phaseDuration={chronoOut:1.95,chronoIn:2.12,curtain:2.24}
function portal(c,depart,age,low,reduced){
  // A disk folds inward at the point of departure. At the destination
  // the direction of every orbit reverses as the hulls rematerialise.
  const life=age/(depart?phaseDuration.chronoOut:phaseDuration.chronoIn)
  const time=reduced?.25:age
  const opening=smooth(age*9),fade=1-smooth((life-.45)/.55)
  const radius=reduced?75:depart?94*(1-smooth(life*.96))+5:54+49*smooth(life*4)
  const sign=depart?-1:1,primary=depart?'violet':'frost',rim=depart?'#c4adff':'#88ffff'
  c.save()
  c.globalAlpha*=fade
  for(let i=0;i<(low?3:8);i++){
    const a=i*2.4+sign*time*.79
    puff(c,'mist',Math.cos(a)*radius*.82,Math.sin(a)*radius*.39-7,47,.53*opening,a,i,.59)
  }
  c.globalCompositeOperation='lighter'
  const burst=reduced?.14:(1-smooth(life*2.6))*(.58+.42*opening)
  glow(c,primary,0,-14,185,96,.27*fade)
  glow(c,primary,0,-32,88,84,.43*burst)
  glow(c,'ice',0,-29,222,4.3,.92*burst)
  glow(c,primary,0,-161,37,360,.72*burst)
  glow(c,'ice',0,-124,4.5,245,.88*burst)
  const r0=85+88*smooth(time*.94)
  ring(c,0,-5,r0,r0*.5,'#297eff78',4*(1-life)+.2)
  ring(c,0,-5,r0-1,r0*.5-1,rim,1)
  for(let i=0;i<(low?11:24);i++){
    const phase=i*2.4+sign*time*(1.8+.05*i)
    const q=fract(i*.423+time*.6)
    const r=radius*(.66+q*.46),y=-7-38*(1-q)**2
    ring(c,0,y,r,.5*r,i%3?(depart?'#8557ffbb':'#17acffa4'):rim,1+q,phase,phase+.25+q*1.1)
    const x=Math.cos(phase)*r,v=Math.sin(phase)*.5*r+y
    if(i%2===0)glow(c,'ice',x,v,6,6,.8)
    if(i%5===0&&!reduced){
      const end=-115-70*q
      glow(c,'ice',x,end*.5+v,1.2,Math.abs(end)*.64,.65)
    }
  }
  if(!reduced){
    for(let i=0;i<(low?24:62);i++){
      const q=fract(i*.537+sign*time*.83),a=i*2.4+sign*time*2.75+q
      const r=(.25+.85*q)*radius
      c.fillStyle=i%4?rim:'#edffff'
      const x=Math.cos(a)*r,y=Math.sin(a)*r*.5-132*q*q
      c.fillRect(x,y,1.4,1+q*(2+2*Math.cos(i*1.34)))
    }
    for(let i=0;i<(low?2:4);i++){
      const a=i*2.4+time*2,r=radius*.86
      bolt(c,time+i,0,-86+36*Math.cos(a),r*Math.cos(a),r*.46*Math.sin(a)-10)
    }
  }
  c.restore()
}

function forge(c,age,low,reduced){
  const u=age/phaseDuration.curtain,time=reduced?.28:age
  const fade=1-smooth((u-.5)*2),open=smooth(time*3)
  c.save()
  c.globalAlpha*=fade
  const r=87+13*open,collapse=1-smooth((time-.75)*.8)
  const h=24+110*collapse
  for(let i=0;i<(low?4:10);i++){
    const a=i*2.4
    puff(c,'dust',Math.cos(a)*r,Math.sin(a)*r*.5-4,39,.56*open,a,i,.58)
  }
  c.globalCompositeOperation='lighter'
  const blast=reduced?.1:1-smooth(u*2.9)
  glow(c,'ruby',0,-41,176,126,.23+.12*blast)
  glow(c,'lava',0,-8,157,49,.38*blast)
  glow(c,'lava',0,-7,208,3.5,.76*blast)
  const wave=r+68*smooth(.94*time)
  ring(c,0,-3,wave,wave*.5,'#fc48246e',5-4*u)
  ring(c,0,-3,wave-1,wave*.5-1,'#ffb95b',1)
  // A curved honeycomb curtain is projected from a cylinder, rear panels
  // dimmer than the front. The rim contracts around the marked armour.
  const n=low?12:18, rows=low?3:5
  for(let j=0;j<n;j++){
    const a=tau*j/n+time*.25,front=(Math.sin(a)+1)*.5
    const x=Math.cos(a)*r,y=Math.sin(a)*r*.5
    for(let row=0;row<rows;row++){
      const b=a+row%2*Math.PI/n,k=row/rows
      c.beginPath()
      for(let i=0;i<6;i++){
        const angle=i*Math.PI/3+Math.PI*.5
        const turn=b+Math.cos(angle)*tau/(n*1.732)
        c.lineTo(r*Math.cos(turn),r*.5*Math.sin(turn)-h*(k+.5/rows+Math.sin(angle)*.666/rows))
      }
      c.closePath()
      const lit=Math.sin(10*k+4*a-time*7)
      c.globalAlpha=fade*(.22+.55*front)*(.75+.25*lit)
      if(lit>.5){c.fillStyle='#ff1b1418';c.fill()}
      stroke(c,lit>.6?'#ffad5ebf':'#f02418b0',1.25)
    }
    c.globalAlpha=fade
    if(j%3===0){
      glow(c,'lava',x,y-h*.5,3,h*.71,.64)
      glow(c,'ruby',x,y-h,17,16,.92)
      if(!reduced&&j%6===0)bolt(c,time+j,x,y-h,x*.68,y-6,true)
    }
  }
  ring(c,0,-h,r,r*.5,'#ff340c96',5)
  ring(c,0,-h,r,r*.5,'#ffdf8acf',1.5)
  ring(c,0,0,r,r*.5,'#ff923f98',2.5)
  if(!reduced)for(let i=0;i<(low?19:54);i++){
    const a=i*2.4,q=fract(i*.96+time*.72)
    const radius=r*(.84+q*.47)
    const x=radius*Math.cos(a),y=radius*.5*Math.sin(a)-q*q*191
    c.fillStyle=i%3?'#fc5a1fb4':'#ffd989'
    c.fillRect(x,y,1.4,1+4*q)
  }
  c.restore()
}
export function castField(c,e,age,low,reduced){
  c.save()
  c.translate(e.p.x,e.p.y)
  if(e.kind==='curtain')forge(c,age,low,reduced)
  else portal(c,e.kind==='chronoOut',age,low,reduced)
  c.restore()
}

// A protected hull reflects the flash back towards the incoming round.
// Use the same time of flight as the impact plume and metal transient.
export function deflection(c,e,age,low,reduced){
  const dt=age-e.flight
  if(dt<0||dt>.38)return
  const k=dt/.38, a=Math.atan2(e.p.y-e.end.y,e.p.x-e.end.x)
  const r=(e.targetType==='hq'?52:25)+(reduced?0:22*k)
  c.save()
  c.translate(e.end.x,e.end.y)
  c.rotate(a)
  c.globalCompositeOperation='lighter'
  c.globalAlpha=(1-k)**1.45
  ring(c,0,0,r,r*1.24,'#ff181abb',6,-1.09,1.09)
  ring(c,0,0,r,r*1.24,'#ffc678',1.72,-.87,.87)
  glow(c,'ruby',r,0,r*.77,r*1.68,.8)
  if(!reduced&&!low)for(let i=0;i<9;i++){
    const theta=1.42*Math.sin(i*77.2+e.id*1.75)
    const u=Math.cos(theta),v=Math.sin(theta)
    const dist=k*(71+19*Math.sin(i*2.4+e.id))
    c.beginPath()
    c.moveTo(r+u*dist,v*dist)
    c.lineTo(r+u*(dist+9),v*(dist+9))
    stroke(c,i%2?'#ff4019':'#ffc960',1.25)
  }
  c.restore()
}
