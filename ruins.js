// Damage here is entirely visual. Debris positions are a function of event
// age, so skipping frames or panning to an old wreck preserves its state.
import {DEFS} from './sim.js'
import {wreckFrames} from './sprites.js'
import {puff} from './atmosphere.js'

const tau=Math.PI*2
const sat=x=>Math.max(0,Math.min(1,x))
const tracked=new Set(['tank','tankHunter','assault','arty','blastTank'])
const states=new WeakMap()
// Packed sprite frames can live for the whole match. Bound this derivative
// cache explicitly, especially on nine-seat maps with many paint schemes.
const charred=new Map()
const floors=new Map()
function stream(seed){
  let n=seed*733+3917
  return ()=>(n=Math.imul(n,1664525)+1013904223>>>0)/4294967296
}
function surface(w,h){
  const cv=document.createElement('canvas')
  cv.width=Math.ceil(w);cv.height=Math.ceil(h)
  return cv.getContext('2d')
}
function oval(c,x,y,rx,ry,col){
  c.fillStyle=col
  c.beginPath();c.ellipse(x,y,rx,ry,0,0,tau);c.fill()
}
function poly(c,col,...points){
  c.fillStyle=col;c.beginPath()
  c.moveTo(points[0],points[1])
  for(let i=2;i<points.length;i+=2)c.lineTo(points[i],points[i+1])
  c.fill()
}
function frame(c,s){
  if(s.cv)c.drawImage(s.cv,s.x,s.y,s.w,s.h)
  else c.drawImage(s.image,s.u,s.v,s.w0,s.h0,s.x,s.y,s.w,s.h)
}
let halo
function glow(c,x,y,r,h,alpha){
  if(alpha<.012)return
  if(!halo){
    const b=surface(128,128)
    const g=b.createRadialGradient(64,64,0,64,64,64)
    g.addColorStop(0,'#fff6ca');g.addColorStop(.15,'#ffbd4cdb')
    g.addColorStop(.38,'#ff761d8a');g.addColorStop(1,'#cf300000')
    b.fillStyle=g;b.fillRect(0,0,128,128)
    halo=b.canvas
  }
  c.save();c.globalCompositeOperation='lighter';c.globalAlpha*=sat(alpha)
  c.drawImage(halo,x-r,y-h,r*2,h*2);c.restore()
}

// Static ground plates are shared by size. Retaining a large field of
// craters costs one blit per wreck instead of re-drawing hundreds of chips.
function floor(size,variant){
  const key=size*2+variant
  if(floors.has(key))return floors.get(key)
  const r=size?size*39:32,rand=stream(key+773)
  const w=Math.ceil(3.6*r),b=surface(w,w*.6)
  b.translate(w/2,b.canvas.height*.5)
  b.save();b.scale(1,.5)
  const stain=b.createRadialGradient(0,0,1,0,0,r*1.53)
  stain.addColorStop(0,'#151315f8');stain.addColorStop(.5,'#231915e8')
  stain.addColorStop(.77,'#2a1e16aa');stain.addColorStop(1,'#48332100')
  b.fillStyle=stain;b.fillRect(-2*r,-2*r,4*r,4*r)
  for(let i=0;i<56;i++){
    const angle=rand()*tau,d=(.55+rand()*.92)*r
    b.save();b.rotate(angle)
    poly(b,'#22181144',0,0,d,-rand()*2,d*.7,rand()*8)
    b.restore()
  }
  b.restore()
  if(size){
    // Subfloor sections with a broken front lip and sunlit left edges.
    for(let y=0;y<size*2;y++)for(let x=0;x<size*2;x++){
      if(rand()<.23)continue
      const u=19*(x-y),v=9.5*(x+y-size*2+1)+rand()*4
      poly(b,'#151316',u-19,v,u,v-9,u+19,v,u+18,v+4,u,v+14,u-19,v+4)
      poly(b,rand()<.5?'#473b32':'#39332f',u-19,v,u,v-9,u+19,v,u,v+9)
      poly(b,'#786752',u-19,v,u,v-9,u-16,v)
    }
  }
  const rubble=['#353134','#493c32','#5d5042','#2d2724','#332b27']
  const count=(size||.23)*94
  for(let j=0;j<count;j++){
    const a=rand()*tau,d=r*(size?Math.pow(rand(),.89)*1.22:.48+rand()*.85)
    const x=Math.cos(a)*d,y=Math.sin(a)*d*.54
    const s=(.45+rand()**2*4.1)*(size?1+size*.38:.85)
    const shade=rubble[Math.floor(rand()*rubble.length)]
    b.save();b.translate(x,y);b.rotate((rand()-.5)*1.52);b.translate(-x,-y)
    poly(b,'#161517bc',x-s,y,x-1.1*s,y-s*.72,x+2*s,y-.3*s,x+s,y+.42*s)
    poly(b,shade,x-s,y-.39*s,x-.41*s,y-s*1.19,x+s,y-.5*s,x+.23*s,y+.24*s)
    poly(b,rand()<.39?'#9b8366':'#6b6054',x-s,y-.46*s,x-.48*s,y-1.22*s,x+.65*s,y-.69*s,x-.27*s,y-.83*s)
    b.restore()
    if(j%8===0){
      b.fillStyle='#cc5421';b.fillRect(x,y,2,1)
      b.fillStyle='#ffb236';b.fillRect(x+2,y+1,1,1)
    }
  }
  // Folded siding, torn concrete, cable bundles and snapped support beams.
  for(let i=0;i<size*4;i++){
    const a=rand()*tau,d=r*(.09+rand()*.64)
    b.save();b.translate(Math.cos(a)*d,Math.sin(a)*d*.46)
    b.rotate((rand()-.5)*1.87)
    const l=3+rand()*r*.13
    poly(b,'#171611',-l,2,l*.5,-l,l*1.1,-3,l*.7,3)
    poly(b,'#564f46',-l,0,l*.29,-l,l*.89,-5,l*.67,-1)
    b.lineWidth=1
    for(let j=-4;j<=4;j++){
      b.strokeStyle=j%2?'#272423':'#756c5b'
      b.beginPath()
      b.moveTo(j*l*.15+3,-l*.64)
      b.lineTo(j*l*.15,l*.06-1)
      b.stroke()
    }
    b.restore()
  }
  for(let i=0;i<size*4;i++){
    const a=rand()*tau,d=r*(.18+rand()*.5)
    b.save();b.translate(Math.cos(a)*d,Math.sin(a)*d*.47)
    b.rotate((rand()-.5)*1.5)
    const l=6+rand()*r*.21
    b.fillStyle='#1c1b1a';b.fillRect(-l,-3,l*2,6)
    b.fillStyle='#6a5445';b.fillRect(-l,-4,l*2,2)
    b.fillStyle='#92836d';b.fillRect(-l,-4,l*1.6,.8)
    b.fillStyle='#594636';b.fillRect(-l,1,l*2,1)
    for(let x=-l+2;x<l-2;x+=6){
      b.fillStyle='#080c0e';b.fillRect(x,-1,2,1.5)
    }
    b.restore()
  }
  if(size){
    b.lineWidth=1.4
    for(let i=0;i<size*5;i++){
      b.save()
      b.translate(r*(rand()-.5)*1.53,r*(rand()-.5)*.64);b.rotate(rand()*tau)
      b.strokeStyle='#191818';b.beginPath();b.moveTo(0,0)
      b.bezierCurveTo(-17,-3,-17,-15,-3,-18)
      b.quadraticCurveTo(10,-17,19,-6)
      b.stroke()
      b.restore()
    }
  }
  floors.set(key,b.canvas)
  return b.canvas
}

// Fracture a static building along shared, irregular seams. Bake each part
// once into a single sheet. While collapsing, every part is a rigid body
// rotating around its own centre with independent flight and ground contact.
function fracture(frames,rand,size,low){
  const layers=frames.filter(Boolean)
  const x=Math.floor(Math.min(...layers.map(s=>s.x)))
  const y=Math.floor(Math.min(...layers.map(s=>s.y)))
  const w=Math.ceil(Math.max(...layers.map(s=>s.x+s.w)))-x
  const h=Math.ceil(Math.max(...layers.map(s=>s.y+s.h)))-y
  const cols=size>2?4:3,rows=size>1?3:2
  const cw=w/cols,ch=h/rows,sw=Math.ceil(cw*1.44)+4,sh=Math.ceil(ch*1.44)+4
  const scale=low?.64:1
  const b=surface(cols*sw*scale,rows*sh*scale),pieces=[]
  b.scale(scale,scale)
  const grid=Array.from({length:rows+1},(_,j)=>Array.from({length:cols+1},(_,i)=>[
    x+cw*(i+(i&&i<cols?(rand()-.5)*.38:0)),
    y+ch*(j+(j&&j<rows?(rand()-.5)*.38:0))
  ]))
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const centreX=x+(i+.5)*cw,centreY=y+(j+.5)*ch
    const sx=i*sw,sy=j*sh
    b.save()
    b.translate(sx+sw/2-centreX,sy+sh/2-centreY)
    b.beginPath()
    b.moveTo(...grid[j][i]);b.lineTo(...grid[j][i+1])
    b.lineTo(...grid[j+1][i+1]);b.lineTo(...grid[j+1][i])
    b.closePath();b.clip()
    for(const layer of layers)frame(b,layer)
    b.globalCompositeOperation='source-atop'
    b.strokeStyle='#1c100cc9';b.lineWidth=2.2;b.stroke()
    b.strokeStyle='#ffb97fac';b.lineWidth=.82;b.stroke()
    b.restore()
    const lower=j===rows-1
    const start=.035+rand()*.12+j*.028
    const fall=.41+rand()*.29-j*.026
    const dir=Math.sign(centreX)||1
    pieces.push({sx,sy,x:centreX,y:centreY,start,fall,
      dx:dir*(.19+rand()*.6)*cw,dy:lower?8+rand()*10:-centreY-ch*(.16+rand()*.36),
      launch:lower?5+rand()*7:rand()*ch*.55,
      roll:dir*(.36+rand()*.91)*(lower?.46:1)})
  }
  return {sheet:b.canvas,sw,sh,pieces,scale}
}
function collapsing(c,parts,t,reduced){
  const {sheet,pieces,sw,sh,scale}=parts
  for(const p of pieces){
    const f=sat((t-p.start)/p.fall)
    const settle=sat((t-p.start-p.fall)/.27)
    if(settle===1)continue
    const x=p.x+p.dx*f,y=p.y+p.dy*f*f-4*p.launch*f*(1-f)
    c.save()
    c.globalAlpha*=1-settle*.94-f*.06
    c.translate(reduced?p.x:x,reduced?p.y+p.dy*f*f*.28:y)
    if(!reduced)c.rotate(p.roll*f*f)
    c.drawImage(sheet,p.sx*scale,p.sy*scale,sw*scale,sh*scale,-sw/2,-sh/2,sw,sh)
    c.restore()
  }
}

// Burning paint tints the original model but keeps contours, wheel hubs
// and faction-specific armour. A mounting ring replaces a detached turret.
function scorch(s,ring,shadow=false){
  const cached=charred.get(s)
  if(cached)return cached
  const scale=1.5
  const b=surface((s.w+2)*scale,(s.h+2)*scale)
  b.scale(scale,scale)
  b.translate(1-s.x,1-s.y)
  frame(b,s)
  b.globalCompositeOperation='source-atop'
  b.fillStyle='#180f0db8'
  b.fillRect(s.x,s.y,s.w,s.h)
  if(ring){
    oval(b,0,-16,13,7,'#100e0d')
    oval(b,0,-17,11.6,6,'#865136')
    oval(b,0,-17,9.5,4.5,'#1c1110')
    b.fillStyle='#f58b2d';b.fillRect(-8,-15,4,1.5)
  }
  const result={canvas:b.canvas,x:s.x-1,y:s.y-1,w:b.canvas.width/scale,h:b.canvas.height/scale}
  if(shadow){
    const g=surface(result.w,result.h)
    g.drawImage(result.canvas,0,0,result.w,result.h)
    g.globalCompositeOperation='source-in'
    g.fillStyle='#18111194';g.fillRect(0,0,result.w,result.h)
    result.shadow=g.canvas
  }
  if(charred.size>=64)charred.delete(charred.keys().next().value)
  charred.set(s,result)
  return result
}
function wreckParts(e,color,faction){
  const [body,top]=wreckFrames(e,color,faction)
  const track=tracked.has(e.type)
  const seed=stream(e.id+713)
  const side=seed()<.5?1:-1
  return {hull:scorch(body,track&&top),turret:top&&scorch(top,false,true),track,
    tilt:(seed()-.5)*.3,dx:side*(45+26*seed()),dy:8+seed()*19,
    throw:63+seed()*39,spin:side*(1.82+seed()*1.6),bearing:e.angle||0}
}
let chain,wheel
function steel(){
  const b=surface(42,21)
  // Four individually offset shoes with teeth still on their hinges.
  b.translate(21,10)
  b.lineWidth=4;b.strokeStyle='#171817'
  b.beginPath();b.moveTo(-15,-4);b.lineTo(-8,1);b.lineTo(6,2);b.lineTo(14,-2);b.stroke()
  for(let i=-3;i<=3;i++){
    b.save();b.translate(i*4.5,2-i*i*.67);b.rotate(-i*.28)
    b.fillStyle='#101212';b.fillRect(-2.3,-4,4.5,8)
    b.fillStyle='#514c45';b.fillRect(-1.6,-3.8,3.2,6)
    b.fillStyle='#7c7369';b.fillRect(-1.2,-3.9,2.5,1)
    b.fillStyle='#211f1d';b.fillRect(-1,-1,2,2.4)
    b.restore()
  }
  chain=b.canvas
  const d=surface(18,18)
  oval(d,9,9,6.8,5.6,'#1b1918')
  oval(d,9,8.4,5.1,4.1,'#595349')
  oval(d,9,8.8,4.5,3.7,'#322f2a')
  for(let i=0;i<6;i++)oval(d,9+Math.sin(i*tau/6)*3.1,8.8+Math.cos(i*tau/6)*2.7,1,.9,'#161411')
  oval(d,9,8.4,1.9,1.5,'#886d51')
  oval(d,9,8,1.1,.55,'#d4bf93')
  wheel=d.canvas
}
function debris(c,t,part,reduced){
  const u=sat(t/.78),v=sat((t-.78)/.23)
  const f=reduced?1:u*.91+v*.09
  const h=reduced?0:part.throw*(u*(1-u)*4+v*(1-v)*.43)
  if(part.turret){
    const {canvas,shadow,x,y,w,h:height}=part.turret
    const dx=part.dx*f,dy=part.dy*f
    c.save()
    c.globalAlpha*=.82-h*.004
    c.translate(dx+6+h*.36,dy+3)
    c.scale(1,.62);c.rotate(part.spin*f)
    c.drawImage(shadow,x,y+24,w,height)
    c.restore()
    if(h>1){
      puff(c,'soot',dx*.76,dy-h*.85-12,17,.75,u,3,1.3)
    }
    c.save();c.translate(dx,dy-h-24+16*f);c.rotate(part.spin*f)
    c.drawImage(canvas,x,y+24,w,height)
    c.restore()
    if(h>1)glow(c,dx,dy-h-12,20,16,.52*(1-u))
  }
  if(!part.track||f===0)return
  c.save()
  c.globalAlpha*=sat(f*8)
  // The idler wheel and sheared links follow lower, shorter arcs.
  if(!chain)steel()
  const side=part.dx<0?1:-1
  const x=side*(11+f*26),y=7+f*11
  const a=side*(13+f*44),b=8+f*14
  if(h<12){
    oval(c,x,y+1,12,3,'#19161963')
    oval(c,a,b+3,6,3,'#19161973')
  }
  c.save();c.translate(x,y-h*.37)
  c.rotate(-side*f*3.9+part.bearing)
  c.drawImage(chain,-21,-10)
  c.restore()
  c.drawImage(wheel,a-9,b-10-h*.46)
  c.restore()
}
function chassis(c,part,age){
  const body=part.hull
  c.save();c.rotate(part.tilt);c.drawImage(body.canvas,body.x,body.y+3,body.w,body.h);c.restore()
  if(age>=1.01)debris(c,1.01,part,true)
}

export function ruinFloor(c,e,age,low){
  if(age<0||age>=e.duration)return
  const d=DEFS[e.type],size=d.kind==='building'?d.size:0
  const fade=sat((e.duration-age)/2)
  const plate=floor(size,e.id&1)
  c.save();c.translate(e.p.x,e.p.y)
  c.globalAlpha*=fade*(size?sat(age*2.5):1)
  c.drawImage(plate,-plate.width*.5,-plate.height*.5)
  if(!size){
    const part=states.get(e)
    if(part)chassis(c,part,age)
  }
  c.restore()
}

// Directional sparks and torn plates. The same trajectories run at all
// frame rates. Downsample by dropping the last few shards on busy frames.
function fragments(c,id,x,y,r,t,low){
  if(t<0||t>1.09)return
  const rand=stream(id)
  c.save()
  for(let i=0;i<(low?6:22);i++){
    const a=rand()*tau,f=rand(),d=(.62+rand())*r
    const u=t/(.42+.66*f)
    if(u>=1)continue
    const vx=Math.cos(a)*d,vy=Math.sin(a)*d*.5
    const h=r*(1.15+f*3.56),px=x+vx*u,py=y+vy*u-h*u*(1-u)
    c.globalAlpha=sat((1-u)*5)
    if(i%3===0){
      c.save()
      c.translate(px,py);c.rotate(a+u*6)
      const k=1+f*2.6
      poly(c,'#252023',-k,-k,k*1.7,-k*.6,k*.3,k,-k,k*.6)
      poly(c,'#a78a6e',-k,-k,k*1.7,-k*.6,-k,-k*.39)
      c.restore()
    }else{
      const v=Math.max(0,u-.061*(1-u))
      c.strokeStyle=i%2?'#ffd371':'#ff8526';c.lineWidth=.8+f
      c.beginPath();c.moveTo(x+vx*v,y+vy*v-h*v*(1-v));c.lineTo(px,py);c.stroke()
      if(i%4===1)glow(c,px,py,9,9,.81)
    }
  }
  c.restore()
}
function detonate(c,id,x,y,r,age,low,reduced){
  if(age<0||age>1.14)return
  const rise=1-Math.exp(-age*6.3)
  const seed=stream(id)
  const flash=Math.exp(-age*7)
  for(let i=0;i<(low?3:6);i++){
    const a=i*2.4+id,d=(.29+seed()*.56)*r*rise
    const dx=x+Math.cos(a)*d,dy=y+Math.sin(a)*d*.48
    const lift=(.8+seed()*1.27)*rise*r
    puff(c,'soot',dx,dy-lift,r*(.62+age*.66),sat(1-age*.87)*sat(11*age),a*.15+age,i,1.26)
    puff(c,'ember',dx,dy-lift*.67,r*(.58+rise*.42),sat(1-age*1.47),a*.23+age,i,1.38)
  }
  glow(c,x,y-r*.35,3.35*r,r*2,flash*(reduced?.28:.97))
  if(!reduced){
    glow(c,x,y,1.9*r,7,flash)
    fragments(c,id,x,y,r*1.31,age,low)
  }
}
function dustFront(c,id,r,t,low,reduced){
  if(t<0||t>=1.53)return
  const rand=stream(id)
  const growth=1-Math.exp(-3.5*t),alpha=sat(t*10)*sat(1-t*.65)
  const count=low?7:16
  for(let i=0;i<count;i++){
    const a=i*2.4+id,f=rand(),d=r*(.47+(reduced?.37:growth)*(.51+f*.34))
    const x=Math.cos(a)*d,y=Math.sin(a)*d*.49-t*r*.17
    puff(c,'dust',x,y,(.18+f*.3+growth*.28)*r,alpha,.3*Math.sin(a*2),i,.62)
  }
}
function remnants(c,e,r,t,low,reduced){
  if(t<0||t>3.82)return
  const fade=sat(t*5)*sat((3.82-t)*.48)
  const size=Math.sqrt(r)*4.8,seed=stream(e.id)
  for(let i=0;i<(low?2:5);i++){
    const d=(seed()-.5)*r*.94
    const y=-seed()*12
    const u=(t*.47+i*.206+e.id*.581)%1
    const lift=u*(45+size*1.67)
    const wind=lift*.36+Math.sin(u*5+e.id)*4
    puff(c,'soot',d+wind,y-lift,size*(.51+u*.98),fade*(1-u)*1.13,u*.55+i,i,1.3)
    if(i<2){
      const f=fade*(reduced?.72:.81+.17*Math.sin(t*13+i*17))
      const strength=sat((2.98-t)*.62)*f
      puff(c,'ember',d,y-9,size*.49,strength,.17*Math.cos(t*6),i,1.5)
      glow(c,d,y-6,size*.91,size*.84,strength*.68)
    }
    if(!low&&!reduced)oval(c,d+wind*.84,y-lift*.92,fade*1.4*(1-u),fade*2*(1-u),'#ffb251')
  }
}

export function ruin(c,e,age,low,reduced,teamColor,faction){
  if(age<0||age>=e.duration)return
  if(age>=3.85&&(states.has(e)||DEFS[e.type].kind==='building'))return
  const d=DEFS[e.type],building=d.kind==='building'
  const r=building?d.size*34:tracked.has(e.type)?44:35
  const id=e.id
  c.save();c.translate(e.p.x,e.p.y)
  let part=states.get(e)
  if(building){
    if(age<1.14){
      if(!part){
        part=fracture(wreckFrames(e,teamColor,faction),stream(id),d.size,low)
        states.set(e,part)
      }
      collapsing(c,part,age,reduced)
    }else if(part){
      part.sheet.width=1
      states.delete(e)
    }
    const direction=id%2?1:-1
    detonate(c,id,direction*r*.32,-r*.41,r*.64,age,low,reduced)
    if(!low&&d.size>1)detonate(c,id+44,-direction*r*.45,-r*.27,r*.51,age-.24,false,reduced)
    detonate(c,id+55,0,-4,r*.53,age-.55,low,reduced)
    dustFront(c,id,r,age-.47,low,reduced)
    remnants(c,e,r,age-.46,low,reduced)
  }else{
    if(!part){
      part=wreckParts(e,teamColor,faction)
      states.set(e,part)
      // The floor pass runs first. Draw once here when a newly visible
      // wreck has not yet cached its original team-coloured chassis.
      c.globalAlpha*=sat((e.duration-age)/2)
      chassis(c,part,age)
    }
    detonate(c,id,0,-15,r*.83,age,low,reduced)
    dustFront(c,id,r,age,low,reduced)
    remnants(c,e,r*.69,age-.1,low,reduced)
    if(age<1.01)debris(c,age,part,reduced)
    if(age<.27)glow(c,0,-16,37,20,(reduced?.25:.78)*(1-age/.27))
  }
  c.restore()
}
