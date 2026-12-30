// Decals are local to the renderer. Only observed movements and effects reach
// this layer; the map, movement costs and network state remain untouched.
import {DEFS} from './sim.js'

const weights={tank:1,assault:1.14,arty:1,tankHunter:1.05,teslaTank:1.05,harvester:1.04,aa:.85,mcv:1.19}
const ground=new Set(['grass','road','sand'])
const pitch=10, directions=32
let tread
function treadSheet(){
  const canvas=document.createElement('canvas')
  canvas.width=directions*48;canvas.height=56
  const c=canvas.getContext('2d')
  // A paired footprint is one sprite, even on a diagonal. A wider second
  // row lets the small-scale renderer skip alternating samples.
  for(let i=0;i<directions;i++)for(let row=0;row<2;row++){
    c.save();c.translate(i*48+24,14+row*28);c.scale(1,.5);c.rotate(i*Math.PI/directions)
    const l=5.25+5*row
    for(const y of [-13,13]){
      c.fillStyle='#21181278';c.fillRect(-l,y-3.6,2*l,7.2)
      c.fillStyle='#f2d9b65f';c.fillRect(-l,y+3.1,2*l,1.1)
      for(let x=-l+1;x<l-.5;x+=5){
        c.fillStyle='#110e0bce';c.fillRect(x,y-3.2,2.45,6.4)
        c.fillStyle='#ddc7a55b';c.fillRect(x+2.55,y-3.1,1,6.2)
      }
    }
    c.restore()
  }
  return canvas
}
export class Imprints{
  constructor(mobile){
    this.mobile=mobile
    this.treads=new Set()
    this.limit=mobile?2600:4800
    this.prints=[]
    this.pits=[]
  }
  travel(e,prev,now,terrain){
    const scale=weights[e.type]
    if(!scale)return
    const x=40*(prev.x-prev.y),y=20*(prev.x+prev.y)
    const u=40*(e.x-e.y)-x,v=40*(e.x+e.y)-2*y,len=Math.hypot(u,v)
    if(!len||len>42)return
    const width=scale*pitch,dir=(Math.round(Math.atan2(v,u)*directions/Math.PI)+directions)%directions
    let d=prev.gap??width/2,odd=prev.odd??false
    for(;d<len;d+=width){
      const f=d/len
      const key=Math.floor(prev.x+(e.x-prev.x)*f)+terrain.size*Math.floor(prev.y+(e.y-prev.y)*f)
      if(!ground.has(terrain.map[key]))continue
      this.prints.push({x:x+u*f,y:y+.5*v*f,scale,dir,time:now,odd,road:terrain.map[key]==='road'})
      odd=!odd
    }
    prev.odd=odd;prev.gap=d-len
  }
  hit(e,terrain){
    let size=0,x=e.x,y=e.y,time=e.time
    if(e.kind==='shot'||e.kind==='bomb'){
      const kind=e.profile?.kind
      if(!['shell','missile','bomb'].includes(kind)||DEFS[e.targetType]?.flying)return
      size=kind==='bomb'?1.18:.53*(e.profile.power||1)
      time+=e.flight
      x=e.tx??x;y=e.ty??y
    }else if(e.kind==='barrage')size=1.03
    else if(e.kind==='super')size=e.red?2.35:1.06
    else if(e.kind==='detonation')size=1.36
    else if(e.kind==='cleared')size=.58
    else if(e.kind==='explosion'){
      const d=DEFS[e.type]
      if(!d||d.infantry||d.flying||d.naval||e.type==='wall')return
      size=d.kind==='building'?1.34:.72
    }else return
    const key=Math.floor(x)+Math.floor(y)*terrain.size
    if(e.water||!ground.has(terrain.map[key]))return
    const u=40*(x-y),v=20*(x+y)
    // Shots at the same armour plate deepen one crater. Don't let repeated
    // fire evict every older mark or reveal a kill before its shell arrives.
    const list=this.pits
    for(let i=list.length-1;i>=0;i--){
      const p=list[i]
      if(Math.abs(p.x-u)<11&&Math.abs(p.y-v)<6&&p.time<=time){
        if(p.size>=size*.95&&time-p.time<15)return
        if(p.size>size)size=p.size
        list.splice(i,1)
        break
      }
    }
    list.push({x:u,y:v,time,size,key,id:e.id})
    if(list.length>250)list.shift()
  }
  trim(t){
    let n=Math.max(0,this.prints.length-this.limit)
    while(n<this.prints.length&&t-this.prints[n].time>=82)n++
    if(n)this.prints.splice(0,n)
    while(this.pits.length&&t-this.pits[0].time>=260)this.pits.shift()
  }
  draw(c,t,terrain,show,weather,low){
    c.save()
    const fast=low||weather.lean||weather.zoom<.63||this.prints.length>1900
    if(this.prints.length&&!tread)tread=treadSheet()
    // Convoys often retrace the same road. Keep the freshest footprint at
    // each location when rendering in the reduced mobile effects budget.
    const compact=this.mobile&&fast&&this.prints.length>140
    if(compact)this.treads.clear()
    for(let i=this.prints.length-1;i>=0;i--){
      const p=this.prints[i]
      if((fast&&p.odd)||!show(p,28))continue
      if(compact){
        const key=Math.round(p.x/12)+4096*Math.round(p.y/6)
        if(this.treads.has(key))continue
        this.treads.add(key)
      }
      const age=t-p.time
      if(age<0||age>=82)continue
      c.globalAlpha=(p.road?.48:.77)*(1-age/82)*(.96+.04*weather.wet)
      const s=p.scale
      c.drawImage(tread,p.dir*48,fast?28:0,48,28,p.x-24*s,p.y-14*s,48*s,28*s)
    }
    const atlas=terrain.scorch
    if(atlas)for(const p of this.pits){
      const age=t-p.time
      if(age<0||age>=260||!show(p,74*p.size)||!ground.has(terrain.map[p.key]))continue
      const a=atlas[p.id%atlas.length],w=144*p.size,h=80*p.size
      c.globalAlpha=Math.min(1,(260-age)/50)*Math.max(.58,1-age/320)
      c.drawImage(a,p.x-w/2,p.y-h/2,w,h)
      if(!low&&weather.wet>.1&&p.size>.7){
        c.globalAlpha*=weather.wet*.44
        c.fillStyle='#849fab';c.beginPath();c.ellipse(p.x,p.y+1,w*.074,h*.059,0,0,6.284);c.fill()
        c.fillStyle='#def6ff';c.fillRect(p.x-w*.04,p.y+1,w*.055,1)
      }
    }
    c.restore()
  }
}
