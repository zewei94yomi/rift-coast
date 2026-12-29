// Animation uses the shared match clock. Seeds only select visual variants.
import {puff} from './atmosphere.js'
const tau=2*Math.PI
const sat=x=>Math.max(0,Math.min(x,1))
const fract=x=>x-Math.floor(x)
const noise=i=>fract(Math.sin(i*81.41+45)*4571.33)
const buffers=new Map()

// Soft radiance, scorched ground and the thin compression front are cached.
// Never sample the battle canvas, even when the display runs at 3x density.
const ramps={
  fire:[[0,'#ffffd2'],[.14,'#ffd784bf'],[.46,'#ff711147'],[1,'#ec290000']],
  glare:[[0,'#fffffe'],[.18,'#fffeca'],[.4,'#ffc64c9a'],[1,'#ff4f0a00']],
  wave:[[0,'#ff7e1800'],[.67,'#ffa94200'],[.88,'#ffd8933d'],[.91,'#ffebae7c'],[.922,'#fffcdfc9'],[.94,'#ffe7b54a'],[1,'#ffab3e00']],
  fog:[[0,'#dedcd500'],[.76,'#d4cec000'],[.9,'#f8ecd535'],[.925,'#fffad784'],[.95,'#d1c9c224'],[1,'#9a979500']],
  ash:[[0,'#0e0c0ef8'],[.46,'#201612cb'],[.8,'#2715096a'],[1,'#4b221600']]
}
function light(c,kind,x,y,r,alpha,h=r){
  if(alpha<=.003||r<=0)return
  if(!buffers.has(kind)){
    const size=kind==='wave'||kind==='fog'?768:192
    const tex=document.createElement('canvas')
    tex.width=tex.height=size
    const b=tex.getContext('2d'),s=size/2
    const ramp=b.createRadialGradient(s,s,0,s,s,s)
    for(const [offset,color] of ramps[kind])ramp.addColorStop(offset,color)
    b.fillStyle=ramp;b.fillRect(0,0,size,size)
    buffers.set(kind,tex)
  }
  c.save()
  if(kind!=='ash')c.globalCompositeOperation='lighter'
  c.globalAlpha*=sat(alpha)
  c.drawImage(buffers.get(kind),x-r,y-h,2*r,2*h)
  c.restore()
}

let atlas,blend,retryAfter=0
export function releaseNuclear(){
  atlas=null
  if(blend)blend.canvas.width=1
  blend=null
}
export function armNuclear(){
  if(atlas||typeof Image==='undefined'||Date.now()<retryAfter)return
  const sheet=atlas=new Image()
  sheet.decoding='async'
  sheet.onerror=()=>{
    if(sheet!==atlas)return
    retryAfter=Date.now()+30000
    atlas=null
  }
  sheet.src='assets/mushroom.webp'
  sheet.decode?.().catch(()=>{})
}

// These are actual ray-marched frames from tools/volumes.cpp. Sample early
// frames more densely to follow the faster fireball, inverting bake time.
function cloud(c,t,width,alpha,low){
  if(!atlas?.complete||!atlas.naturalWidth){
    puff(c,t<2?'ember':'soot',0,-width*.4*sat(t),width*.47,alpha,.14,2)
    return
  }
  const W=400,H=432,h=width*H/W
  const f=39*Math.sqrt(sat((t-.035)/4.48)),i=Math.floor(f)
  const frame=(b,n,x,y,w,h)=>b.drawImage(atlas,n%8*W,Math.floor(n/8)*H,W,H,x,y,w,h)
  c.save()
  c.globalAlpha*=alpha
  if(low||f-i<.025||i===39)frame(c,Math.round(f),-width*.5,-h*.805,width,h)
  else{
    if(!blend){
      const sheet=document.createElement('canvas')
      sheet.width=W;sheet.height=H
      blend=sheet.getContext('2d')
    }
    // Interpolate premultiplied colors and density together, including edges.
    blend.globalCompositeOperation='source-over'
    blend.clearRect(0,0,W,H)
    blend.globalAlpha=1-(f-i)
    frame(blend,i,0,0,W,H)
    blend.globalCompositeOperation='lighter'
    blend.globalAlpha=f-i
    frame(blend,i+1,0,0,W,H)
    c.drawImage(blend.canvas,-width*.5,-h*.805,width,h)
  }
  c.restore()
}

// A fan of ejecta follows short, independent parabolas, leaving the
// incandescent traces behind it. No per-particle state survives a frame.
function fragments(c,seed,t,r,count,water){
  if(t>1.1)return
  c.save()
  for(let i=0;i<count;i++){
    const j=i+seed,f=noise(j),age=t/(.44+.64*f)
    if(age>=1)continue
    const angle=noise(j+196)*tau,d=r*(.34+noise(j+91)*1.6)
    const vx=Math.cos(angle)*d,vy=Math.sin(angle)*d*.46
    const h=r*(.42+noise(j+173)*3.9),x=vx*age,y=vy*age-h*age*(1-age)
    const k=Math.max(0,age-.06*(1-age))
    c.globalAlpha=sat((1-age)*2.4)
    c.strokeStyle=water?'#f4ffff':i%4===0?'#201e1e':i%2?'#fff69f':'#ff962b'
    c.lineWidth=(.65+f*1.18)*(i%4===0?1.66:1)
    c.beginPath();c.moveTo(vx*k,vy*k-h*k*(1-k));c.lineTo(x,y);c.stroke()
    if(!water&&i%3===1)light(c,'fire',x,y,4+8*f,.88)
  }
  c.restore()
}

function skirt(c,t,r,seed,n,kind,opacity,front){
  for(let i=0;i<n;i++){
    const a=(i+noise(i+seed)*.75)*Math.PI/n+(front?0:Math.PI)
    const k=noise(i+seed+20)
    const d=r*(.78+k*.26),x=Math.cos(a)*d,y=Math.sin(a)*d*.5
    const size=(.18+.25*k)*r+28
    puff(c,kind,x,y-size*(.15+.24*k),size,opacity*(.6+.4*k),.22*Math.sin(2*a)+.1*t,i,.43+k*.41)
  }
}

export function nuclear(c,e,t,z,low,reduced){
  armNuclear()
  const {x,y}=e.p,seed=e.id,r=e.radius*40*Math.SQRT2
  const billows=low?10:21
  const hot=Math.exp(-1.65*t),fade=sat((4.8-t)/1.3)
  const width=524
  c.save();c.translate(x,y)
  // The incandescent flash is local, leaving the HUD and health layer alone.
  if(!reduced){
    const progress=Math.min(1,t/1.52)
    const front=r*Math.pow(progress,.72)
    const haze=(1-progress**2)*sat(t*14)
    if(haze>0){
      light(c,'wave',0,0,front/.92,haze*(.94-.62*progress),front/1.84)
      light(c,'fog',0,0,front*.86,haze*.62,front*.43)
      for(let i=0;i<billows*3;i++){
        const k=noise(seed+i),a=tau*(i+k*.5)/(billows*3),d=front*(.79+k*.22)
        const size=(.06+.086*k)*front+10
        puff(c,e.water?'steam':'dust',Math.cos(a)*d,Math.sin(a)*d*.5-6,size,haze*(.4+.43*k),Math.sin(2*a)*.34,i,.51)
      }
    }
  }
  const base=52+199*(1-Math.exp(-1.2*t))
  const haze=fade*sat(t*5)
  const smoke=e.water?'steam':'dust'
  skirt(c,t,base,seed,billows,smoke,haze,false)
  light(c,'fire',0,-15,Math.min(r,248+t*1020),hot*(reduced?.35:1.09),Math.min(475,160+t*530))
  light(c,'fire',0,-71-130*sat(t),380,.65*Math.exp(-.72*t))
  if(!low&&!reduced)fragments(c,seed,t/1.55,230,63,e.water)
  // Dust rolls inward at the base, then drifts out under the cap.
  for(let i=0;i<(low?4:11);i++){
    const a=i*2.4+seed,d=base*(.23+.31*noise(seed+i))
    puff(c,smoke,Math.cos(a)*d,Math.sin(a)*d*.37-13*t,51+27*t,haze*.66,.18*t+i,i,.96)
  }
  cloud(c,t,width,fade,low)
  if(t<2.4)light(c,'fire',0,-35-181*(1-Math.exp(-1.08*t)),215,.22*sat(1-t/2.4))
  skirt(c,t,base,seed,billows,smoke,haze*.88,true)
  if(t<2.5){
    light(c,'glare',0,-12,190,hot*.83,46)
    if(!reduced){
      const flash=Math.exp(-t*5.1)
      light(c,'glare',0,-44,530,flash*.97,303)
      light(c,'glare',0,-52,820,flash*.91,13)
      fragments(c,seed+17,t/1.9,146,low?13:53,e.water)
    }
  }
  c.restore()
}

// Earth and water use the same event clock but throw different materials.
export function impact(c,e,t,r,low,reduced){
  if(t>=1.6)return
  const wet=e.water,seed=e.id,life=t/1.6
  const ground=wet?'steam':'dust',soot=wet?'mist':'soot'
  const hot=Math.exp(-5.5*t),u=1-Math.exp(-t*6.8)
  c.save()
  c.translate(e.p.x,e.p.y)
  if(!wet)light(c,'ash',0,0,r*1.4,.98*(1-life),r*.64)
  if(!reduced)light(c,wet?'fog':'wave',0,0,r*u*2.18,sat(1-t*1.9)*(wet?.73:.37),r*u*1.09)
  for(let i=0;i<(low?4:8);i++){
    const a=seed+i*2.39996,f=noise(i+seed)
    const d=r*(.44+f*.7)*u
    puff(c,ground,Math.cos(a)*d,Math.sin(a)*d*.45-life*19,r*(.25+life*.62),.76*(1-life)**2,.27*Math.sin(a*2),i,.67)
  }
  // Streaks of earth give each shell a different silhouette.
  // Spray jets rise above the surface, thinning as the tips fall back.
  if(wet&&t<1.14){
    for(let i=0;i<(low?4:9);i++){
      const f=noise(seed+i),tilt=(noise(seed+i+71)-.5)*1.42
      const h=r*(1.21+1.63*f)*Math.sin(Math.sqrt(t/1.14)*Math.PI)
      const x=h*tilt*.65
      c.save()
      c.rotate(Math.atan2(x,h))
      const foam=c.createLinearGradient(0,0,0,-h)
      foam.addColorStop(0,'#7aaabb28');foam.addColorStop(.42,'#94d5ed94')
      foam.addColorStop(.89,'#e2ffffc7');foam.addColorStop(1,'#ffffff00')
      c.fillStyle=foam;c.globalAlpha=sat(1-t*.87)
      c.beginPath();c.moveTo(-9,0);c.lineTo(0,-h);c.lineTo(8,0);c.closePath();c.fill()
      puff(c,'steam',0,-h*.84,9+t*11,1-t,.04,i,2)
      c.restore()
    }
  }
  const lift=.35+noise(seed+14)
  for(let i=0;i<(low?3:6);i++){
    const j=i+seed,f=noise(j+61),v=(f-.5)*1.84
    const h=r*(.55+lift*.6+.48*noise(j+3))
    const end=Math.sin(Math.min(1,t*1.5)*2.1)*h*(wet?1.38:1)
    const opacity=sat(1-t*1.26)
    puff(c,wet?'steam':'soot',v*end*.49,-end*.53,r*(.085+t*.22),opacity,Math.atan(v),j,2.83)
    const rise=r*(u*.38+(.52+lift*.31)*t+f*.47)
    const x=r*(v*.54*u+life*.53)
    puff(c,soot,x,-rise,r*(.37+.41*life+f*.3),sat(t*8)*(1-life)*.92,.2*t+f,j,1.18)
    if(!wet&&t<.76){
      puff(c,'ember',v*r*u*.44,-rise*.62,r*(.54+.4*f),sat(1-t*1.71),f+t*.7,j,1+.66*u)
    }
  }
  if(!wet)light(c,'fire',0,-r*.55,r*2.7,hot*(reduced?.27:.66))
  if(!reduced){
    light(c,'glare',0,-r*.38,r*1.46,hot*.77,r*.89)
    fragments(c,seed,t,r,low?8:27,wet)
  }
  c.restore()
}

// Incline the entire missile assembly along the tangent to its flight.
export function missile(c,p,left,low,reduced){
  if(left>1.95||reduced)return
  const h=left*(651-87*left),dx=.293
  c.save();c.translate(p.x,p.y)
  light(c,'fire',0,0,135,.83*sat(1-left*2.4),52)
  c.translate(h*dx,-h);c.rotate(Math.atan(dx))
  for(let i=low?12:24;i>=0;i--){
    const d=low?i*2:i
    puff(c,i<4?'steam':'soot',Math.sin(d*50)*d*.31,-69-d*14,14+d*2.1,.77*(1-d/25),d,i,1.45)
  }
  light(c,'fire',0,-89,28,.97,76)
  light(c,'glare',0,-89,10,1,42)
  const metal=c.createLinearGradient(-9,0,9,0)
  ;['#2c323b','#8a9699','#fdf3d8','#a8a098','#44424b','#15101a'].forEach((v,i)=>metal.addColorStop(i/5,v))
  c.fillStyle=metal;c.strokeStyle='#2d221f';c.lineWidth=1
  c.beginPath()
  c.moveTo(0,0);c.lineTo(-8,-18);c.lineTo(-8,-46);c.lineTo(-18,-70);c.lineTo(-6,-65)
  c.lineTo(6,-65);c.lineTo(18,-70);c.lineTo(8,-46);c.lineTo(8,-18);c.closePath()
  c.fill();c.stroke()
  c.fillStyle='#241b20'
  for(const y of [-59,-53,-31,-20])c.fillRect(-8,y,16,2)
  c.fillStyle='#ae201b';c.fillRect(-8,-29,16,6)
  c.fillStyle='#ff9a39';c.fillRect(-7,-28,3,4)
  light(c,'glare',0,0,17,1)
  c.restore()
}

export function fallingShell(c,e,left,low,reduced){
  if(left<0||left>.7)return
  const sign=e.owner%2?1:-1
  const x=e.x+sign*left*184,y=e.y-left*(760-176*left)
  c.save();c.translate(x,y);c.rotate(Math.atan(sign*184/(760-352*left)))
  c.globalAlpha=sat((.7-left)*10)
  if(!low&&!reduced)for(let i=1;i<=7;i++)puff(c,'soot',0,-i*20,8+i*2,.3-i*.04,0,i,1.89)
  const trail=c.createLinearGradient(0,0,0,-124)
  trail.addColorStop(0,'#fffacb');trail.addColorStop(.18,'#ffa034');trail.addColorStop(1,'#ff411000')
  c.beginPath();c.moveTo(-3,1);c.lineTo(0,-124);c.lineTo(3,1);c.closePath()
  c.fillStyle=trail;c.fill()
  light(c,'fire',0,-14,13,.83,56)
  light(c,'glare',0,0,11,.98,15)
  c.restore()
}
