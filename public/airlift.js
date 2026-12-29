// Tactical transports and rigging. Everything follows the strike's simulation clock.
// The projected wing and cockpit lighting is baked once per team, not once per frame.
import {puff} from './atmosphere.js'

const tau=Math.PI*2, sat=x=>Math.max(0,Math.min(1,x))
function smooth(t){ t=sat(t); return t*t*(3-2*t) }
function ramp(c,x,y,u,v,...colors){
  const g=c.createLinearGradient(x,y,u,v)
  colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col))
  return g
}
function shape(c,path,fill,edge,width=1){
  const d=new Path2D(path)
  if(fill){c.fillStyle=fill;c.fill(d)}
  if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke(d)}
}
function ellipse(c,x,y,a,b,fill,edge,width=1){
  c.beginPath();c.ellipse(x,y,a,b,0,0,tau)
  if(fill){c.fillStyle=fill;c.fill()}
  if(edge){c.strokeStyle=edge;c.lineWidth=width;c.stroke()}
}
function stroke(c,x,y,u,v,color,width=1){
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v)
  c.strokeStyle=color;c.lineWidth=width;c.stroke()
}
function bake(w,h,draw){
  const el=document.createElement('canvas')
  el.width=w*2;el.height=h*2
  const c=el.getContext('2d')
  c.scale(2,2);c.translate(w/2,h/2)
  c.lineJoin='round';c.lineCap='round'
  draw(c)
  return el
}
function paint(c,image,x=0,y=0){
  const w=image.width/2,h=image.height/2
  c.drawImage(image,x-w*.5,y-h*.5,w,h)
}

const graphite='#131f26'
const heading=.248
const engines=[[-24,19],[16,-21]]
function joint(c,path){
  // Flush seams catch the light on one edge. Rivets follow the same curvature.
  c.save()
  shape(c,path,null,'#071418a8',.85)
  c.translate(.65,.85)
  shape(c,path,null,'#e0e6ceb0',.6)
  c.translate(.5,.65)
  c.setLineDash([.24,2.7])
  shape(c,path,null,'#132023bf',.92)
  c.restore()
}
let patina
function weather(c){
  // Stipple and streaks in a single reusable tile, applied only while baking the plane.
  if(!patina){
    patina=document.createElement('canvas')
    patina.width=patina.height=128
    const g=patina.getContext('2d'),map=g.createImageData(128,128)
    let seed=349
    const rnd=()=>(seed=Math.imul(seed,16807)>>>0)/4294967296
    for(let i=0;i<map.data.length;i+=4){
      const light=rnd()>.52
      map.data[i]=light?255:17
      map.data[i+1]=light?243:20
      map.data[i+2]=light?203:23
      map.data[i+3]=rnd()**2*74
    }
    g.putImageData(map,0,0)
    for(let i=0;i<270;i++){
      const x=rnd()*128,y=rnd()*128
      stroke(g,x,y,x+1+rnd()*6,y+rnd(),rnd()<.55?'#1a170f5c':'#ffeedb66',rnd()+.5)
    }
  }
  c.save()
  c.globalCompositeOperation='source-atop'
  c.globalAlpha=.78
  c.rotate(heading);c.scale(.7,.57)
  c.fillStyle=c.createPattern(patina,'repeat')
  c.fillRect(-240,-210,480,420)
  c.restore()
}
function wing(c,side,color){
  c.save()
  // Foreshortening of the far wing, then the projected engine nacelle.
  c.transform(.93,.236,-.48*side,.48*side,0,0)
  const section='M-26 12L-38 115Q-38 124 -31 125L-17 125Q-9 124 -8 118L33 12Z'
  shape(c,section,ramp(c,-38,38,16,62,'#263036','#4d5e59','#727f76','#586659','#899486','#b5b3a1'),graphite,.97)
  c.save()
  c.clip(new Path2D(section))
  shape(c,'M-33 51L20 51L13 62L-31 62ZM-30 81L10 81L1 105L-35 105Z','#dce2ce34')
  shape(c,'M-32 16L-10 16L-16 124L-39 124Z','#0c161e35')
  for(const y of [22,36,51,62,82,105,120])joint(c,'M-44 '+y+'h81')
  joint(c,'M-13 16L-22 82L-26 119')
  shape(c,'M-30 17L33 17L29 30L-32 30Z',ramp(c,0,14,0,30,'#0a1825ab','#101e2400'))
  for(let j=0;j<3;j++)stroke(c,-40,64+j*6,19,64+j*6,j===1?'#252a27':'#eee0b6',5.6)
  joint(c,'M-22 14L-33 128M26 12L-12 128')
  stroke(c,32,14,-10,120,'#faf1d1',2)
  shape(c,'M-28 22L-32 58L-28 101L-28 123',null,'#242c29',1.2)
  ellipse(c,-18,95,9.2,9.2,graphite,'#f8eccc',1.7)
  shape(c,'M-23 89L-12 95L-23 101L-19 95Z',color)
  stroke(c,-36,117,-4,117,color,6)
  c.restore()
  shape(c,'M-80 3L-87 44Q-84 50 -76 49L-69 49L-52 4Z',
    ramp(c,-82,32,-64,36,'#374342','#8a9480','#657568','#bdbca2'),graphite,.9)
  joint(c,'M-79 10L-83 45M-82 24L-63 24')
  stroke(c,-84,34,-66,34,color,5)
  stroke(c,-78,10,-81,43,'#2f3631',1.4)
  c.restore()
  const [x,y]=engines[side>0?0:1]
  c.save();c.translate(x,y);c.rotate(heading)
  ellipse(c,-1,4,22,10,'#08131980')
  shape(c,'M-25 0Q-20 -10 12 -10L26 -10Q34 0 26 10L7 10Q-18 10 -25 0Z',
    ramp(c,0,-10,0,10,'#737a6b','#cacebb','#7d8a80','#434f4b','#384348','#28343a','#122127'),graphite,.85)
  shape(c,'M-13 -6Q-2 -9 19 -8L18 -6L-4 -5Z','#fff8da94')
  joint(c,'M-9 -7Q-13 -2 -9 8M2 -10Q-1 -1 3 10M19 -10Q15 0 19 10M-22 1L17 1')
  shape(c,'M22 -10L27 -10L26 10L22 10Q17 0 22 -10Z',
    ramp(c,0,-10,0,10,'#293b43','#eee9da','#5c6e71','#263032','#97a09b'))
  stroke(c,-6,4,-2,4,'#fdc335',1.6)
  stroke(c,-6,6,0,6,'#d5cfae',.7)
  for(const x of [7,10,13,16]){
    stroke(c,x+1,-4,x+2,3,'#bdc8ae',1.2)
    stroke(c,x,-4,x+1,3,'#162023',1.75)
  }
  ellipse(c,26,0,5,10,'#2c3636','#c7bea2',1.7)
  ellipse(c,28,0,3.6,8,graphite)
  ellipse(c,31,0,5,3,'#b5ae95',graphite)
  c.restore()
}
function transport(c,color){
  wing(c,-1,color)
  c.save();c.rotate(heading)
  shape(c,'M-91 3L-56 -7L47 -16Q65 -17 77 -7Q99 0 90 9Q80 18 59 19L-17 17L-82 10Z',
    ramp(c,0,-15,0,18,'#656e69','#abb098','#7e8772','#546355','#3b4d49','#263638','#102129'),graphite,.9)
  shape(c,'M-32 -7L-14 -9L-12 10L-31 11ZM15 -12L29 -13L32 16L18 16Z','#192c332f')
  shape(c,'M60 -14Q77 -8 81 -3L74 10L62 10Z','#eff3de2d')
  joint(c,'M-62 -4Q-66 1 -60 12M-14 -10Q-16 1 -12 16M15 -12Q13 4 18 16M29 -14Q28 2 32 17M60 -14Q60 1 64 17M-46 5L40 7M-26 -5L41 -8')
  stroke(c,0,-11,36,-14,'#fbf3dc',.95)
  shape(c,'M-87 4Q-17 -8 42 -12Q52 -13 59 -11L10 -7L-34 -2Z','#e5e3c8a8')
  shape(c,'M-53 8L41 12L80 11M-6 -9L-4 16M43 -14L45 18',null,'#1626299c',.85)
  for(const x of [-46,-41,-36])stroke(c,x,-6,x+2,12,x===-41?graphite:'#d8d4b4',4.5)
  shape(c,'M-30 0L-16 -1L-14 13L-29 12Z','#151e22','#aea884',1)
  for(const y of [3,6,9])stroke(c,-28,y,-17,y,'#3c4843')
  for(let i=0;i<8;i++)ellipse(c,-9+i*7,1,2,2.4,'#122935','#a6ac8f',.8)
  shape(c,'M48 -12L64 -12L75 -4L49 -4Z','#182c37','#d2cea7')
  shape(c,'M51 -11L61 -11L62 -8L51 -6ZM65 -10L69 -7L66 -6Z','#96bbca')
  stroke(c,57,-12,58,-5,'#a9ad91')
  shape(c,'M46 -1L70 0L75 6L47 6Z',color)
  joint(c,'M42 -8L45 14M74 -8Q82 -1 77 14M46 5L76 6')
  stroke(c,48,0,66,1,'#f5fbe48c',1)
  stroke(c,63,-10,68,-6,'#fffde8',.85)
  stroke(c,50,8,54,8,'#e2bb5f',1.3)
  stroke(c,50,10,58,10,'#f7f4d7',.65)
  stroke(c,35,5,39,5,'#ede7ca',1)
  shape(c,'M78 -6Q99 3 88 11L80 14Z',ramp(c,0,-6,0,14,'#859293','#4c6060','#1e3035','#0f1a21'))
  stroke(c,80,-3,87,1,'#e7efde90',1)
  ellipse(c,87,5,1,1,'#fff3dd')
  shape(c,'M14 -13L12 -22L15 -23L20 -14Z','#2e3633','#d2d5bd',.6)
  shape(c,'M-82 6L-102 -28Q-99 -33 -87 -32L-50 0Z',
    ramp(c,-83,-32,-69,3,'#b4bda9','#788673','#3d4944'),graphite,.85)
  joint(c,'M-97 -27L-81 2M-95 -17L-72 -18M-87 -5L-57 -6')
  stroke(c,-88,-31,-56,-4,'#f9f5d785',1.1)
  shape(c,'M-100 -26L-82 -26L-77 -21L-97 -21Z',color)
  shape(c,'M-85 -16L-73 -9L-83 -7L-80 -11Z','#f1e4bf')
  stroke(c,-95,-25,-81,0,'#323c33',.7)
  shape(c,'M-77 -14h1v4h-1ZM-74 -14h3v4h-3l0 -1h2v-2h-2Z','#eee8d4')
  c.restore()
  wing(c,1,color)
  weather(c)
}
function plane(c,sheet,t,low){
  if(!low){
    for(const [u,v] of engines){
      const wake=ramp(c,u,v,u-175,v-43,'#aab2ab80','#afb9b124','#e0eaef00')
      shape(c,'M'+u+' '+v+'l-175 -30l7 -23Z',wake)
    }
  }
  paint(c,sheet.plane)
  for(const [u,v] of engines){
    c.save();c.translate(u,v);c.rotate(heading);c.translate(33,0)
    ellipse(c,0,0,9,23,'#e2e9d925','#e2e6d57c',.9)
    ellipse(c,0,0,7,20,null,'#18262832',3)
    if(!low)for(let j=0;j<3;j++){
      const a=t*32+j*tau/3,dx=Math.cos(a),dy=Math.sin(a)
      stroke(c,0,0,8*dx,21*dy,'#12181660',3)
      stroke(c,7*dx,19*dy,8*dx,21*dy,'#fbe6a177',2)
    }
    ellipse(c,0,0,3,3,'#e3d4a4')
    c.restore()
  }
  ellipse(c,-83,54,2,1.6,'#98ffd1')
  ellipse(c,34,-66,2,1.6,'#ff8974')
}

function canopy(c,color){
  // Each front gore has curved radial seams and a scalloped hem.
  ellipse(c,0,-1,46,10,'#403d30')
  const count=9, foot=i=>[46*Math.sin((i/count-.5)*Math.PI),9*Math.cos((i/count-.5)*Math.PI)]
  for(let i=0;i<count;i++){
    const [x,y]=foot(i),[u,v]=foot(i+1),mid=(x+u)*.5
    const accent=i===2||i===7
    const panel=new Path2D()
    panel.moveTo(-1,-36)
    panel.bezierCurveTo(x*.61,-36,x*1.035,-16,x,y)
    panel.quadraticCurveTo(mid,(y+v)*.5-6,u,v)
    panel.bezierCurveTo(u*1.035,-16,u*.61,-36,-1,-36)
    const at=mid*.943,s=(u-x)*.46
    c.fillStyle=accent?color:ramp(c,at-s,-10,at+s,-10,'#aa9977','#f2e4bb','#fff9da','#fff2cd','#b3aa86')
    c.fill(panel)
    c.strokeStyle='#584e4080';c.lineWidth=.65;c.stroke(panel)
    c.save();c.clip(panel)
    c.fillStyle=ramp(c,-33,-27,24,9,'#ffffe825','#71553805','#312e28a6')
    c.fillRect(-49,-40,99,52)
    c.fillStyle=ramp(c,0,-35,0,9,'#fff5df91','#fff3d400','#3735231a','#4536238a')
    c.fillRect(-49,-40,99,52)
    shape(c,'M-49 -14Q0 6 49 -14L49 -11Q0 9 -49 -11Z','#342c2933')
    stroke(c,mid*.82,-14,mid,(v+y)*.5-4,'#55514369',.65)
    stroke(c,mid*.83+1,-14,mid+1,(v+y)*.5-4,'#ffffd978',.7)
    c.restore()
  }
  ellipse(c,-1,-35.9,5.5,1.4,'#635f49','#fff6da',.9)
}
function cargo(c,color){
  // A shock-absorbing pallet, reinforcement bands, padlocks and webbing.
  shape(c,'M-24 -27L6 -33L25 -24L25 -4L-5 3L-24 -5Z','#484534',graphite,2)
  shape(c,'M-23 -26L-6 -19L-6 2L-23 -5Z','#5f5e48')
  shape(c,'M-6 -19L24 -24L24 -6L-6 1Z',
    ramp(c,0,-24,0,2,'#b39f6a','#887347','#594c34'))
  shape(c,'M-24 -27L6 -33L25 -24L-5 -18Z','#b8a773','#ddc997',.95)
  for(const y of [-15,-10,-5])stroke(c,-6,y,23,y-5,'#3e372bb3')
  for(const x of [1,17]){
    const y=-19-x*.18
    stroke(c,x-18,y-8,x,y,graphite,3.5)
    stroke(c,x,y,x,y+19,graphite,4)
    stroke(c,x,y+4,x,y+8,'#d1c29b',3)
  }
  stroke(c,-2,-27,14,-20,color,5)
  stroke(c,10,-20,10,-4,color,4)
  shape(c,'M-25 -7L-6 -1L26 -7L26 -3L-6 4L-25 -3Z','#202a29','#958758')
  for(const x of [-20,-14,19])stroke(c,x,-5,x+1,-3,'#cdb891',2)
}
function jumper(c,color){
  // Boots forward and knees bent in the seat harness, hands above the head.
  for(const s of [-1,1]){
    const x=s*4,y=s*1.6
    stroke(c,x,-16,x+4,-9+y,graphite,7)
    stroke(c,x+4,-9+y,x+3,-2+y,graphite,5)
    stroke(c,x+3,-2+y,x+8,-2+y,'#11191a',5)
    stroke(c,x,-16,x+4,-9+y,'#71735a',4)
    stroke(c,x+4,-9+y,x+3,-5+y,'#666950',3)
  }
  shape(c,'M-8 -30L5 -31L8 -16L-6 -12Z','#555f44',graphite,2)
  shape(c,'M-12 -29L-6 -30L-4 -15L-11 -16Z','#403c2c',graphite)
  for(const s of [-1,1]){
    stroke(c,0,-15,s*5,-29,'#c1aa79',2)
    stroke(c,s*5,-26,s*11,-33,graphite,7)
    stroke(c,s*4,-27,s*11,-34,'#69715a',4)
    stroke(c,s*11,-34,s*9,-41,graphite,4)
    ellipse(c,s*9,-41,2.2,2.4,'#ddac75',graphite)
  }
  ellipse(c,1,-32,5,6,'#996844',graphite)
  shape(c,'M-6 -32Q-7 -42 1 -42Q8 -42 8 -34L10 -33Z','#6b765b',graphite,1.6)
  stroke(c,-5,-35,7,-35,color,3)
  stroke(c,-6,-34,9,-34,graphite,1)
  stroke(c,3,-32,6,-32,'#b2d0bd',1.3)
  stroke(c,-7,-19,7,-20,graphite,3)
}

const sheets=new Map()
function sprites(color){
  if(sheets.has(color))return sheets.get(color)
  const plane=bake(260,178,c=>transport(c,color))
  const shade=bake(260,178,c=>{
    paint(c,plane)
    c.globalCompositeOperation='source-in'
    c.fillStyle='#101618'
    c.fillRect(-130,-89,260,178)
  })
  const set={plane,shade,canopy:bake(98,88,c=>canopy(c,color)),
    crate:bake(60,80,c=>cargo(c,color)),man:bake(40,96,jumperCtx=>jumper(jumperCtx,color))}
  sheets.set(color,set)
  return set
}

function suspended(c,x,y,scale,open,sway,heavy,sheet,low){
  c.save()
  c.translate(x,y);c.scale(scale,scale)
  const h=heavy?83:91,ax=h*Math.sin(sway),ay=-h*Math.cos(sway)
  const spread=.14+.86*open,stretch=1.2-.2*open
  const tilt=sway*.62,cos=Math.cos(tilt),sin=Math.sin(tilt)
  const roll=sway*.45,rx=Math.cos(roll),ry=Math.sin(roll)
  for(let i=0;i<=9;i++){
    if(low&&i%2&&i<9)continue
    const phi=(i/9-.5)*Math.PI
    const dx=46*Math.sin(phi)*spread,dy=9*Math.cos(phi)*stretch
    const u=ax+dx*cos-dy*sin,v=ay+dx*sin+dy*cos
    const base=i<5?-1:1
    const bx=heavy?base*17:base*9,by=heavy?(base<0?-25:-26):-41
    const a=bx*rx-by*ry,b=bx*ry+by*rx
    stroke(c,a,b,u,v,'#241e1999',2.3)
    stroke(c,a,b,u,v,i<5?'#efe7c5':'#d3caaa',1.04)
  }
  c.save()
  c.translate(ax,ay);c.rotate(tilt)
  c.scale(spread,stretch)
  paint(c,sheet.canopy)
  c.restore()
  c.rotate(roll)
  paint(c,heavy?sheet.crate:sheet.man)
  c.restore()
}

// Ground offsets, size, ejection order. Keep the rear jumpers higher in the stack.
const team=[[-44,-32,.68,1],[44,-32,.7,3],[-88,16,.7,0],[88,16,.7,4],[0,30,.73,2]]
const supplies=[[-85,-10,.7,0],[85,-5,.72,4],[0,10,1.04,2,true]]
export function airlift(c,e,p,left,z,low,reduced,color){
  const para=e.kind==='paradrop', t=(para?4:3)-left
  if(t<0||left<0)return
  if(z<.58)low=true
  const sheet=sprites(color||'#9decef')
  c.save();c.translate(p.x,p.y)
  if(t<1.55&&!reduced){
    const x=(t-.64)*884,y=-192+x*.253
    c.save()
    c.globalAlpha=smooth(t*7)*smooth((1.55-t)*4)
    c.scale(1.16,1.16)
    c.globalAlpha*=.19
    paint(c,sheet.shade,(x+85)/1.16,(y+228)/1.16)
    c.restore()
  }
  for(const [dx,dy,size,order,heavy] of para?team:supplies){
    const depart=.7+(order-2)*.047, f=t-depart
    if(f<0)continue
    const phase=(e.id??0)*.37+order*1.9
    const q=left/((para?4:3)-depart)
    const opening=reduced?1:smooth((f-.05)*3.6)
    const altitude=187*q+(heavy?0:(2-order)*3*q)
    const drift=reduced?0:(Math.sin(phase+f*3.4)*8-22)*smooth(q*2)
    const x=dx*(1+.08*q)+drift
    const y=dy-altitude
    const sway=reduced?0:Math.sin(phase+f*3.66)*(.044+.095*q)
    const sizeNow=size*(.965+.035*q)
    c.save();c.globalAlpha=smooth(f*9)
    c.save();c.translate(x+altitude*.32,dy+altitude*.15)
    c.scale(sizeNow,sizeNow)
    ellipse(c,0,0,41,17,'#0c161e30')
    ellipse(c,0,0,34,14,'#0c161e20')
    c.globalAlpha*=1-q
    ellipse(c,0,0,heavy?26:17,heavy?11:6,'#0d141a8a')
    c.restore()
    if(left<.28&&!reduced)puff(c,'dust',dx,dy,38,(1-left/.28)*.46,0,order,.45)
    suspended(c,x,y,sizeNow,opening,sway,heavy,sheet,low)
    c.restore()
  }
  if(t<1.55&&!reduced){
    const x=(t-.64)*884
    c.save();c.translate(x,-192+x*.253)
    c.scale(1.16,1.16)
    c.globalAlpha=smooth(t*7)*smooth((1.55-t)*4)
    plane(c,sheet,t,low)
    c.restore()
  }
  c.restore()
}

export function touchdown(c,e,age,z,low,reduced){
  const u=age/1.4
  if(u<0||u>=1)return
  const opacity=(1-u)*(1-u)
  c.save();c.translate(e.p.x,e.p.y)
  const n=low||reduced?5:12
  for(let i=0;i<n;i++){
    const a=(e.id??0)+i*tau/n
    const r=28+(reduced ? .5 : Math.sqrt(u))*(53+Math.cos(a*5)*17)
    const x=Math.cos(a)*r+u*17,y=Math.sin(a)*r*.42-u*9
    puff(c,'dust',x,y,20+u*31,opacity*.67,Math.sin(a)*.27,i,.65)
    if(!low&&!reduced&&u<.38){
      const h=u/.38
      const dx=x+Math.cos(a)*20*h,dy=y-h*(1-h)*(72+30*Math.sin(a*11))
      stroke(c,dx,dy,dx+2,dy+1,'#5f5133a1',1.25)
    }
  }
  c.restore()
}
