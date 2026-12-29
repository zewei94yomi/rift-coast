import {allied,strikeFor} from './sim.js'
import {gathering} from './lightning.js'
import {airlift} from './airlift.js'
import {missile} from './detonations.js'
const tau=2*Math.PI
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b))

// The outer graduated edge always follows the actual simulation radius.
// Fine geometry is drawn in CSS pixels so that the sight survives zooming.
export function strikeRing(c,p,r,z,color,bomb,progress=null){
  const radius=r*40*Math.SQRT2
  c.save()
  c.translate(p.x,p.y)
  c.beginPath();c.ellipse(0,0,radius,radius/2,0,0,tau)
  c.lineWidth=3/z;c.strokeStyle='#0d161a99';c.stroke()
  const R=radius*z
  c.scale(1/z,.5/z)
  c.strokeStyle=color+'af';c.lineWidth=1.55;c.stroke()
  const fill=c.createRadialGradient(0,0,0,0,0,R)
  fill.addColorStop(0,color+'20')
  fill.addColorStop(.36,color+'07')
  fill.addColorStop(.84,color+'13')
  fill.addColorStop(1,color+'54')
  c.fillStyle=fill;c.fill()
  const ticks=R>250?128:R>96?64:32
  c.beginPath()
  for(let i=0;i<ticks;i++){
    const a=i*tau/ticks,u=Math.cos(a),v=Math.sin(a),s=R-(i%8===0?10:i%2?3:5)
    c.moveTo((R-1)*u,(R-1)*v);c.lineTo(s*u,s*v)
  }
  c.strokeStyle=color+'c9';c.lineWidth=1.45;c.stroke()
  c.strokeStyle=color;c.lineWidth=3
  for(let i=0;i<4;i++){
    const mid=tau*i/4,arc=Math.min(.21,26/R)
    c.beginPath();c.arc(0,0,R+1,mid-arc,mid+arc);c.stroke()
  }
  if(progress!=null){
    c.beginPath();c.arc(0,0,R+4,-tau/4,tau*(progress-.25))
    c.strokeStyle='#fffce6db';c.lineWidth=2;c.stroke()
  }
  c.scale(1,2)
  // Corner brackets frame the exact impact point without hiding the unit.
  const k=bomb?13:10
  for(let i=0;i<4;i++){
    c.rotate(tau/4)
    c.beginPath()
    c.moveTo(k-6,k);c.lineTo(k,k);c.lineTo(k,k-6)
    c.moveTo(0,k-5);c.lineTo(0,k+3)
    c.lineWidth=3;c.strokeStyle='#051113b0';c.stroke()
    c.lineWidth=1.45;c.strokeStyle=color;c.stroke()
  }
  c.fillStyle='#fffbe5';c.fillRect(-1.5,-1.5,3,3)
  c.restore()
}

function countdown(c,x,y,z,text,color,left,amount,v){
  if(x<v.left||x>v.right||y<v.top||y>v.bottom)return
  c.save()
  c.font='bold 12px "PingFang SC","Microsoft YaHei",sans-serif'
  const w=Math.ceil(c.measureText(text).width/2)+34
  c.translate(clamp(x,v.left+(w+5)/z,v.right-(w+5)/z),y)
  c.scale(1/z,1/z)
  c.beginPath();c.moveTo(-w,-12);c.lineTo(w-5,-12);c.lineTo(w,-7)
  c.lineTo(w,12);c.lineTo(-w,12);c.closePath()
  c.fillStyle='#061013ed';c.fill()
  c.strokeStyle=color+'88';c.lineWidth=1;c.stroke()
  c.fillStyle=color;c.fillRect(-w,10,amount*w*2,2)
  c.textBaseline='middle';c.textAlign='left'
  c.fillStyle='#f3eee1';c.fillText(text,-w+10,0)
  c.font='bold 13px monospace'
  c.textAlign='right';c.fillStyle=color;c.fillText(left.toFixed(1)+'s',w-9,0)
  c.restore()
}

export function incoming(c,e,p,z,t,owner,teams,g,low,reduced,v){
  const d=strikeFor(g,e.kind,e.owner),left=Math.max(0,e.time-t)
  const bomb=e.kind!=='drop'&&e.kind!=='paradrop',ultimate=e.kind==='super'
  const friend=allied(e.owner,owner,g)
  const color=!friend||d.friendlyFire?'#ff8056':!bomb?'#85ffcf':ultimate?'#91dfff':'#ffc75a'
  const amount=clamp(left/d.delay,0,1)
  if(ultimate&&!d.friendlyFire)gathering(c,p,left,z,low,reduced,e.id)
  strikeRing(c,p,d.radius,z,color,bomb,amount)
  if(d.friendlyFire){
    missile(c,p,left,low,reduced)
  }else if(!bomb)airlift(c,e,p,left,z,low,reduced,teams[e.owner])
  const army=e.owner===owner?'己方':friend?'友军':'敌方'
  const info=d.friendlyFire?' · '+d.radius+' 格':''
  const gap=Math.min(98,d.radius*20*Math.SQRT2*z+20)/z
  const y=p.y+gap>v.bottom-42/z?p.y-40/z:p.y+gap
  countdown(c,p.x,y,z,army+d.name+info,color,left,amount,v)
}
