import {puff} from './atmosphere.js'

// Lighting follows the projected ground plane. A channel holds its geometry
// for its entire discharge, including the faint, slower return stroke.
const R=8*40*Math.SQRT2,TAU=Math.PI*2
const unit=x=>Math.max(0,Math.min(x,1))
const ease=x=>{x=unit(x);return x*x*(3-2*x)}
const roll=n=>{
  let s=n|0
  return ()=>((s=(Math.imul(s,1664525)+1013904223)|0)>>>0)/4294967296
}

// Reusable local light footprints, with no full-screen flash or canvas blur.
const textures=new Map()
const stops={
  shade:['#060e23c9','#071833bd','#07173393','#0b1c4110','#0b1c4100'],
  cloud:['#84c4ffde','#477eff9a','#354ddf50','#2c41ab14','#26329a00'],
  flare:['#fff','#b9fdffdf','#48a8ff87','#4b40f91b','#2828fa00'],
  point:['#fff','#eaffffde','#85eeff78','#168cff24','#2d51c500']
}
function light(c,type,x,y,w,h,alpha){
  if(alpha<.005||w<.1||h<.1)return
  let brush=textures.get(type)
  if(!brush){
    brush=document.createElement('canvas')
    brush.width=brush.height=192
    const dc=brush.getContext('2d'),g=dc.createRadialGradient(96,96,0,96,96,96)
    const at=type==='shade'?[0,.4,.65,.92,1]:[0,.09,.32,.72,1]
    stops[type].forEach((color,i)=>g.addColorStop(at[i],color))
    dc.fillStyle=g
    dc.fillRect(0,0,192,192)
    textures.set(type,brush)
  }
  c.globalAlpha=unit(alpha)
  c.drawImage(brush,x-w,y-h,w*2,h*2)
  c.globalAlpha=1
}

// Unequal intervals and perpendicular displacement produce long sharp bends
// with progressively finer kinks overlaid, without changing either endpoint.
function channel(rand,x,y,u,v,levels){
  const pts=[[x,y]]
  function fork(x1,y1,x2,y2,depth){
    const a=x2-x1,b=y2-y1
    if(depth<=0||a*a+b*b<18){pts.push([x2,y2]);return}
    const p=.38+.24*rand(),n=(rand()-.5)*(depth>4?.35:.56)
    const mx=x1+p*a-n*b,my=y1+p*b+n*a
    fork(x1,y1,mx,my,depth-1)
    fork(mx,my,x2,y2,depth-1)
  }
  fork(x,y,u,v,levels)
  return pts
}
function trace(path,pts,from=0,to=pts.length-1){
  path.moveTo(...pts[from])
  for(let i=from+1;i<=to;i++)path.lineTo(...pts[i])
}
function feathery(rand,start,x,y,stem,filaments){
  const pts=channel(rand,...start,x,y,5)
  const cut=Math.floor(pts.length*.52)
  trace(stem,pts,0,cut)
  trace(filaments,pts,cut)
  if(pts.length>5){
    const i=Math.floor(pts.length*.4),lean=rand()-.5
    trace(filaments,channel(rand,...pts[i],x+lean*70,y+lean*54,4))
  }
}
function channelTree(rand,sx,sy,ex,ey,branches){
  const stem=new Path2D(),veins=new Path2D(),filaments=new Path2D()
  const spine=channel(rand,sx,sy,ex,ey,7)
  trace(stem,spine)
  for(let i=0;i<branches;i++){
    const k=.14+rand()*.79,at=spine[Math.floor(k*(spine.length-1))]
    const dy=Math.min((ey-at[1])*.96,38+rand()*112)
    const dx=(i%2?1:-1)*(.29+.97*rand())*(34+dy*.8)
    feathery(rand,at,at[0]+dx,at[1]+dy,veins,filaments)
  }
  return {stem,veins,filaments,spine}
}

const sheets=new WeakMap()
function geometry(e,wave){
  let batch=sheets.get(e)
  if(!batch){batch=[];sheets.set(e,batch)}
  if(batch[wave])return batch[wave]
  const rand=roll(7919*e.id+wave*87341+909)
  const channels=[]
  const side=wave===1?1:-1
  const offset=rand()*.65-.325
  for(let k=0;k<5;k++){
    const a=offset+.29*wave+k*2.41,d=k?R*(.43+rand()*.41):0
    const x=d*Math.cos(a),y=d*Math.sin(a)/2
    const top=-R*(.675+rand()*.13)
    const sx=x*.43+side*(60+rand()*180)
    const tree=channelTree(rand,sx,top,x,y,k?4:10)
    const roots=new Path2D(),faint=new Path2D()
    for(let j=0;j<(k?3:8);j++){
      const angle=j*2.41+offset+rand()*.36
      const reach=(k?70:210)*(.38+.6*rand())
      feathery(rand,[x,y],x+Math.cos(angle)*reach,y+Math.sin(angle)*reach*.48,roots,faint)
    }
    channels.push({...tree,x,y,roots,faint})
  }
  return batch[wave]=channels
}

function stroke(c,path,color,width,alpha){
  if(alpha<.015)return
  c.strokeStyle=color;c.lineWidth=width;c.globalAlpha=unit(alpha)
  if(path)c.stroke(path)
  else c.stroke()
  c.globalAlpha=1
}
function arc(c,b,gain,s,low){
  if(gain<.025)return
  c.lineJoin='round'
  c.lineCap='round'
  if(!low){
    for(let j=1;j<b.spine.length;j+=6){
      const pt=b.spine[j]
      light(c,'cloud',pt[0],pt[1],66*s,84*s,gain*.24)
    }
    stroke(c,b.filaments,'#91afff',.92*s,gain*.81)
    stroke(c,b.veins,'#456dff',6*s,gain*.25)
  }
  stroke(c,b.veins,'#bcdfff',1.43*s,gain*.93)
  if(!low){
    stroke(c,b.stem,'#413eef',36*s,gain*.065)
    stroke(c,b.stem,'#4757ff',24*s,gain*.092)
    stroke(c,b.stem,'#4fa8ff',10*s,gain*.22)
  }
  stroke(c,b.stem,'#377bff',15*s,gain*(low?.29:.17))
  stroke(c,b.stem,'#45acff',6*s,gain*.59)
  stroke(c,b.stem,'#f3ffff',2.7*s,gain*1.8)
}

// The same bank of distant thunderclouds persists across the warning and the hit.
// Ambient illumination stays confined to the target and its immediate vicinity.
function sky(c,t,density,charge,low,reduced){
  light(c,'shade',0,-R*.2,R*1.5,R*.95,density*(reduced?.66:1))
  const wind=reduced?0:t*32
  for(let j=0;j<(low?6:11);j++){
    const lane=j%6,dx=lane<3?1:-1,slot=lane%3
    const x=(slot+.26)*dx*166+wind*.41+Math.cos(j*3.8)*40
    const y=-R*(.67+Math.sin(j*11.3)*.095)+(j>=6?-64:0)
    puff(c,'storm',x,y,193+30*Math.sin(j*3),.7*density,-dx*.09+wind*.0006,j%3,.62)
    if(j<6&&charge>.05)light(c,'cloud',x,y+31,200,103,charge*(.22+(j%3===0?.4:0)))
  }
  if(reduced||density<.1)return
  c.beginPath()
  for(let i=0;i<(low?56:158);i++){
    const h=(t*(.83+.07*(i%7))+i*.618033+6)%1
    const x=R*((i*3.76)%2-1)+h*75-37
    const y=(h-.63)*571+(i%13)*7
    c.moveTo(x,y)
    c.lineTo(x+1.5,y+11)
  }
  stroke(c,undefined,'#b4e0ff',1,.21*density)
}

let cloudBranches
export function gathering(c,p,left,z,low,reduced,seed){
  if(left>2.6||left<0)return
  const t=-left,density=ease(1-left/2.6)
  const current=density*(.35+.58*ease(1-left/.81))
  c.save()
  c.translate(p.x,p.y)
  sky(c,t,density,current,low,reduced)
  c.globalCompositeOperation='lighter'
  light(c,'cloud',0,-108,161,174,.32*current)
  light(c,'flare',0,0,120,40,current*.76)
  if(!reduced){
    if(!cloudBranches){
      const random=roll(289)
      cloudBranches=[channelTree(random,-471,-357,73,-195,7),channelTree(random,352,-425,-48,-233,5)]
    }
    const nudge=(seed&1)*.13
    for(let k=0;k<2;k++){
      const glow=ease(1-Math.abs(left-(1.33-.88*k+nudge))/.43)
      if(!glow)continue
      const branch=cloudBranches[k]
      arc(c,branch,glow*.48,.5,low)
      for(const point of [branch.spine[0],branch.spine[branch.spine.length-1]]){
        light(c,'cloud',point[0],point[1],138,69,glow*.9)
      }
    }
    c.beginPath()
    for(let j=0;j<(low?12:35);j++){
      const a=j*2.4,frac=(j*.651+2.5-left*.69)%1,r=105*(1-frac)
      const x=Math.cos(a)*r,y=Math.sin(a)*r*.5-frac*frac*93
      c.moveTo(x,y);c.lineTo(x-Math.cos(a)*2,y-2-4*frac)
    }
    stroke(c,undefined,'#9adfff',1.3/Math.max(z,.65),density*.76)
  }
  c.restore()
}

// Fine incandescent dirt, a cyan reflection across the surface and a hot core.
// Sparks travel ballistically; secondary channels produce smaller splashes.
function touchdown(c,b,age,gain,main,low,seed){
  const {x,y}=b,scale=main?1:.6
  const burn=Math.max(0,1-age/1.06)
  const power=burn*burn*.52+gain
  if(!low){
    stroke(c,b.faint,'#8696ff',1,.48*power)
    stroke(c,b.roots,'#2f60fd',5*scale,.45*power)
  }
  stroke(c,b.roots,'#62d7ff',1.46*scale,.88*power)
  light(c,'flare',x,y,193*scale,89*scale,power*.82)
  light(c,'point',x,y-3,96*scale,63*scale,power)
  light(c,'point',x,y-4,169*scale,3.2*scale,power*.8)
  light(c,'point',x,y-22,12*scale,75*scale,gain)
  if(age>.86)return
  for(let i=0;i<(main?(low?12:36):(low?4:13));i++){
    const a=i*2.4+seed,weight=(i*7%17)/17
    const u=age/(.38+weight*.49)
    if(u>=1)continue
    const spread=(43+weight*63)*scale,h=(.24+.72*(i%9)/9)*scale*287
    const vx=spread*Math.cos(a),vy=spread*.5*Math.sin(a)
    const tx=x+u*vx,ty=y+u*vy-u*(1-u)*h
    const tail=Math.min(.066,u)
    c.beginPath();c.moveTo(tx-tail*vx,ty-tail*(vy-h*(1-2*u)));c.lineTo(tx,ty)
    stroke(c,undefined,i%4?'#b5f2ff':'#ffdc9e',i%3?1.65:2.25,1-u)
  }
}

export function storm(c,e,age,z,low,reduced){
  if(age<0||age>=4.8)return
  const wave=Math.min(2,Math.floor(age/.9)),phase=age-wave*.9
  const density=1-ease((age-2.14)/2.66)
  const energy=reduced?.3*density:Math.max(.21*density,1-ease(phase/.74))
  c.save()
  c.translate(e.p.x,e.p.y)
  sky(c,age,density,energy,low,reduced)
  for(let n=Math.max(0,wave-1);n<=wave;n++){
    const dt=age-n*.9
    if(dt>2.5)continue
    const paths=geometry(e,n)
    c.globalCompositeOperation='source-over'
    if(!reduced){
      for(let i=0;i<(low?2:5);i++){
        const b=paths[i],life=(dt-i*.072)/2.2
        if(life<0||life>=1)continue
        const width=(i?48:84)*(1+life*.65),alpha=ease(life/.16)*(1-life)*.51
        const x=b.x+life*66,y=b.y-13-life*95
        puff(c,e.water?'steam':'mist',x,y,width,alpha,.32-life*.59,i%3,.58+life*.43)
      }
    }
    c.globalCompositeOperation='lighter'
    for(let i=(reduced?1:low?3:5)-1;i>=0;i--){
      const b=paths[i],time=dt-i*.072
      if(time<0||time>=1.07)continue
      const power=reduced?.42*(1-ease(time/.9)):
        (.78+.22*ease(1-Math.abs(time-.22)/.13))*(1-ease(time/(i?.65:.84)))
      const width=(i?.58:1.1)*Math.min(1.6,Math.max(.84,1/Math.sqrt(z)))
      if(reduced)light(c,'flare',b.x,b.y,118,60,power)
      else touchdown(c,b,time,power,!i,low,e.id+i)
      arc(c,b,power,width,low||reduced)
      const [x,y]=b.spine[0]
      light(c,'cloud',x,y,141,89,power*.92)
      c.globalCompositeOperation='source-over'
      puff(c,'storm',x,y-28,135,power*.74,-.07,i%4,.65)
      c.globalCompositeOperation='lighter'
    }
  }
  if(!reduced&&density>.02){
    c.globalCompositeOperation='lighter'
    for(let i=0;i<(low?20:65);i++){
      const d=R*(.09+.81*((i*.174)%1)),a=e.id+i*2.4
      const u=(age*(.42+.09*(i%5))+i*.627)%1
      const x=d*Math.cos(a)+u*u*31,y=d*Math.sin(a)/2-u*u*132
      light(c,'point',x,y,3+2*(i%3),4+2*(i%3),density*(1-u)*.8)
    }
  }
  c.restore()
}
