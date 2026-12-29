import {DEFS} from './sim.js'
import {wreckFrames,frameImage} from './sprites.js'
import {puff} from './atmosphere.js'
import {impact} from './detonations.js'

const sat=x=>Math.min(1,Math.max(0,x))
const runs={
  heavy:{kind:'bomb',launch:'drop',hit:'bomb',flight:.55,duration:2.29,r:77},
  guided:{kind:'bomb',launch:'drop',hit:'bomb',flight:.46,duration:2.14,r:52},
  deck:{kind:'bomb',launch:'drop',hit:'bomb',flight:.34,duration:1.96,r:53}
}
export function airProfile(e,red){
  if(e.kind==='bomb')return runs.deck
  if(DEFS[e.targetType]?.flying)return null
  if(red&&e.type==='fighter')return runs.heavy
  if(e.type==='falcon')return runs.guided
  return null
}

// Direction vectors use the same isometric projection as the voxel models.
function direction(angle){
  const a=Math.cos(angle),b=Math.sin(angle)
  return {x:a-b,y:(a+b)*.5}
}
const sparks={}
function gleam(c,x,y,r,h,alpha,warm){
  const key=warm?'hot':'jet'
  if(!sparks[key]){
    const el=document.createElement('canvas')
    el.width=el.height=96
    const ctx=el.getContext('2d'),g=ctx.createRadialGradient(48,48,0,48,48,48)
    g.addColorStop(0,'#ffffff')
    g.addColorStop(.19,warm?'#ffda83':'#c6faff')
    g.addColorStop(.49,warm?'#ff771060':'#79ceff69')
    g.addColorStop(1,warm?'#cb330000':'#006bff00')
    ctx.fillStyle=g;ctx.fillRect(0,0,96,96)
    sparks[key]=el
  }
  c.save()
  c.globalCompositeOperation='lighter'
  c.globalAlpha*=sat(alpha)
  c.drawImage(sparks[key],x-r,y-h,r*2,h*2)
  c.restore()
}
export function thrust(c,e,t,red,low,reduced){
  if(e.type==='heli'||reduced)return
  const a=direction(e.angle)
  const size=e.type==='falcon'?1.1:1
  const h=-63+2*Math.sin(t*2.8)
  const glow=.78+.12*Math.sin(42*t+e.id)
  for(const sign of [-1,1]){
    const off=sign*(red?10:7)*size
    const x=-a.x*22*size-2*a.y*off,y=h-a.y*22*size+a.x*.5*off
    if(!low&&e.moving){
      const reach=(46+glow*15)*size
      const tail=c.createLinearGradient(x,y,x-reach*a.x,y-reach*a.y)
      tail.addColorStop(0,red?'#bf9a6eab':'#c8ecfcb8')
      tail.addColorStop(.42,red?'#72645e73':'#cfe4e753')
      tail.addColorStop(1,'#cad4d800')
      c.fillStyle=tail;c.beginPath();c.moveTo(x,y)
      c.lineTo(x-a.x*reach-a.y*6,y-a.y*reach+a.x*3)
      c.lineTo(x-a.x*reach+a.y*6,y-a.y*reach-a.x*3)
      c.closePath();c.fill()
    }
    gleam(c,x,y,10,8,e.moving?glow:glow*.5,red)
  }
}

export function deckBomb(e){
  const a=direction(e.angle??0),end=e.p
  e.p={x:end.x-a.x*41,y:end.y-a.y*41-64}
  e.end=end
}
function glide(c,e,age,offset,along,wide,low,reduced){
  const u=age/e.flight
  if(u<0||u>=1)return
  const a=e.p,b=e.end
  const dx=b.x-a.x,dy=b.y-a.y-66
  const length=Math.hypot(dx,dy)||1,ux=dx/length,uy=dy/length
  const bend=offset*(1-u)+wide*u
  const x=a.x+(dx+along)*u-uy*bend
  const groundY=a.y+66+dy*u+ux*bend
  const y=groundY-66*(1-u*u)-Math.sin(u*Math.PI)*19
  if(!low){
    c.fillStyle='#180e0c67'
    c.beginPath();c.ellipse(x+12*(1-u),groundY,3+5*u,1.4+1.7*u,0,0,2*Math.PI);c.fill()
    if(!reduced){
      for(let i=1;i<=6;i++){
        const k=u-i*.026
        if(k<0)break
        const d=offset*(1-k)+wide*k
        puff(c,'steam',a.x+(dx+along)*k-uy*d,a.y+dy*k+ux*d+66*k*k-Math.sin(k*Math.PI)*19,
          4+i*1.45,.35-.05*i,k*2,i,.72)
      }
    }
  }
  c.save()
  c.translate(x,y)
  c.rotate(Math.atan2(dy+132*u-Math.cos(Math.PI*u)*60+ux*(wide-offset),dx+along-uy*(wide-offset)))
  const scale=e.type==='carrier'?.77:e.type==='falcon'?.91:1.1
  c.scale(scale,scale)
  c.fillStyle='#141a20'
  c.beginPath()
  c.moveTo(-8,-1.6);c.lineTo(-13,-5);c.lineTo(-7,-5);c.lineTo(-3,-3)
  c.lineTo(4,-3);c.quadraticCurveTo(15,0,4,3)
  c.lineTo(-3,3);c.lineTo(-7,5);c.lineTo(-13,5);c.lineTo(-8,1.6);c.closePath();c.fill()
  c.fillStyle='#89928c';c.fillRect(-6,-2,11,1.8)
  c.fillStyle='#ffbf43';c.fillRect(3,-2.5,2,5)
  c.fillStyle='#fefaff';c.fillRect(-6,-2,9,.7)
  if(!low)gleam(c,7,-1,7,5,.78,true)
  if(e.type==='falcon')gleam(c,-12,0,13,4,.86,true)
  c.restore()
}

// The bomber's two flanking blasts are fragments of one hit. All damage
// still comes from the engine, including the Falcon's distinct second shot.
export function bombing(c,e,age,low,reduced){
  const t=age-e.flight,heavy=e.profile===runs.heavy
  if(t<0){
    glide(c,e,age,e.type==='falcon'?((e.id%3)-1)*10:0,0,0,low,reduced)
    if(heavy&&!reduced){
      glide(c,e,age-.056,13,9,34,low,reduced)
      glide(c,e,age-.11,-13,-12,-31,low,reduced)
    }
    return
  }
  const {x,y}=e.end
  impact(c,e.detonation,t,e.profile.r,low,reduced)
  if(heavy&&!reduced){
    const ax=e.end.x-e.p.x,ay=e.end.y-e.p.y-66,len=Math.hypot(ax,ay)||1
    for(const i of [-1,1]){
      const dt=t-(i===1?.056:.11)
      if(dt<0)glide(c,e,age-(t-dt),13*i,i>0?9:-12,i>0?34:-31,low,reduced)
      else if(dt<1.4){
        const px=x+i*(10-ay/len*33),py=y+i*ax/len*33
        const rise=Math.sqrt(dt)
        puff(c,e.water?'steam':'soot',px+12*dt,py-71*rise,29+35*rise,.77*(1-dt/1.4),i*.44,i+1,1.56)
        if(!e.water&&dt<.5){
          puff(c,'ember',px,py-42*rise,39+20*rise,1-dt*2,dt*i,i+1,1.38)
          gleam(c,px,py-5,65,31,.62*Math.exp(-dt*8),true)
        }
      }
    }
  }
  if(!e.water&&!low&&t<1.54){
    for(let j=0;j<4;j++){
      const u=t/1.54,a=j*2.391+e.id,k=Math.sqrt(u)
      puff(c,'soot',x+39*Math.sin(a)*k+18*u,y-132*k+22*Math.cos(a),33+33*k,.61*Math.sin(Math.PI*u),-k,j,1.32)
    }
  }
}

export function fallingAircraft(c,e,age,low,reduced,color,faction){
  const a=direction(e.angle||0),small=e.kind==='intercept'
  const length=reduced?0:small?48:76
  const u=sat(age/.56),h=e.type==='heli'?47:64
  const x=e.p.x+length*a.x*u,y=e.p.y+length*a.y*u-h*(1-u*u)
  if(age<1.14){
    for(let i=0;i<(low?4:10);i++){
      const t=age-i*.065
      if(t<0||t>.56)continue
      const k=t/.56
      puff(c,'soot',e.p.x+length*a.x*k+i*1.3,e.p.y+length*a.y*k-h*(1-k*k)-i*3,
        16+i*2.7,.89-i*.076,t*3,i,1.24)
    }
  }
  if(age<.56){
    c.save()
    c.translate(x,y)
    c.rotate(reduced?0:u*u*3.6)
    const scale=(small?.58:1)*(1-.39*u)
    c.scale(scale,scale)
    const [body]=wreckFrames(e,color,faction)
    frameImage(c,body)
    c.restore()
    puff(c,'ember',x,y-6,25,.91,age*3,e.id,1.3)
    gleam(c,x,y,56,38,.65*(1-u),true)
  }else{
    e.crash??={id:e.id,p:{x,y},water:e.water}
    impact(c,e.crash,age-.56,small?40:57,low,reduced)
  }
}
