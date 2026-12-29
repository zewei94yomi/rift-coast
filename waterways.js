// Shorelines, currents, steelwork and lights use the same projected coordinates
// as the road and collision mesh. All colour and movement here is cosmetic.
function rng(key){
  let s=key^0x682fe289
  return ()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296)
}
function brush(w,h,draw){
  const el=document.createElement('canvas')
  el.width=w;el.height=h
  const c=el.getContext('2d')
  c.translate(w/2,h/2)
  draw(c)
  return el
}
function line(c,col,w,x,y,u,v){
  c.strokeStyle=col;c.lineWidth=w
  c.beginPath();c.moveTo(x,y);c.lineTo(u,v);c.stroke()
}
function oval(c,col,x,y,w,h){
  c.fillStyle=col
  c.beginPath();c.ellipse(x,y,w,h,0,0,Math.PI*2);c.fill()
}
const wet=t=>t==='water'||t==='bridge'
const icy=t=>t===6||t===9||t===13
// Trace the land / water contour between adjacent tile centres, with a
// direction into the water and shorter spans at diagonal corners.
function coastline(map,N,visit){
  for(let i=0;i<map.length;i++){
    const x=i%N,y=(i-x)/N
    if(x===N-1||y===N-1)continue
    const a=+wet(map[i]),b=+wet(map[i+1]),d=+wet(map[i+N]),e=+wet(map[i+N+1])
    if(a===b&&a===d&&a===e)continue
    const dx=b+e-a-d,dy=d+e-a-b
    if(!dx&&!dy)continue
    const f=.5/(dx*dx+dy*dy),s=(2-a-b-e-d)*f
    visit(x+1+dx*s,y+1+dy*s,dx*.5,dy*.5)
  }
}
export function paintShore(dest,map,N,seed,theme){
  const rand=rng(seed),ice=icy(theme)
  const stones=ice?['#2c353c','#4a555c','#75818b','#b5c5d2']:['#3e3b36','#595246','#80735c','#baa683']
  // Bake each shoreline patch just once per compass direction. A long
  // fjord contains hundreds of edges; never re-stipple its pebbles per edge.
  const patches=new Map()
  const stamp=(c,u,v)=>{
    const a=40*(u-v),b=20*(u+v),ox=0,oy=0
    // two layers, dark sand below the surf and a broken band of froth
    const wash=rand()
    for(let k=0;k<21;k++){
      const t=rand()-.5,d=(rand()-.3)*.45
      const px=ox+t*2*b+a*d,py=oy-t*a*.5+b*d
      oval(c,d<0?'#29221a48':k%3?'#c8eee82b':'#05262932',px,py,2+rand()*6,1+rand()*1.2)
      if(k<12&&wash>.3){
        const n=.24+rand()*.16+.08*Math.sin(8*t),u=ox+t*b*2+a*n,v=oy-t*a*.5+b*n
        line(c,'#bcf7f450',1+rand(),u,v,u+rand()*6,v+.6)
      }
    }
    if(wash<.54)return
    const edge=rand()*.5-.25
    for(let k=0;k<17;k++){
      const t=edge+(rand()-rand())*.23,n=(rand()-.63)*.36
      const px=ox+t*b*2+a*n,py=oy-t*a*.5+b*n
      const w=.8+rand()**3*5,h=w*(.44+rand()*.44)
      oval(c,'#161d1f83',px+w*.57,py+.8,w*1.32,h*.65)
      oval(c,stones[0],px,py-h*.42,w,h)
      oval(c,stones[k%2+1],px-.1*w,py-h*.84,w*.91,h*.63)
      line(c,stones[3],.85,px-w*.77,py-h,px,py-h*1.43)
      if(n>0)line(c,'#cbf4edac',1,px-w,py+h*.54,px+w,py+h*.5)
    }
    if(ice||wash<.84)return
    for(let k=0;k<24;k++){
      const t=edge+(rand()-.5)*.38
      const px=ox+t*b*2-a*.24,py=oy-t*a*.5-b*.24,h=3+rand()*10
      line(c,['#383820','#68612b','#97843c','#c4ae65'][k%4],1.5,px,py,px+rand()*7-3,py-h)
    }
  }
  coastline(map,N,(x,y,u,v)=>{
    const key=(u*8+v)*8+Math.floor(rand()*6)
    if(!patches.has(key))patches.set(key,brush(88,56,c=>stamp(c,u,v)))
    dest.drawImage(patches.get(key),40*(x-y)-44,20*(x+y)-28)
  })
  for(const img of patches.values())img.width=1
}

// The secondary truss, deck patina and gusset plates are baked into each
// independent span. The severed halves inherit the same material and detail.
export function finishBridge(c,len,seed,key){
  const r=rng(key),snow=icy(seed),rail=seed===108,special=seed===106||rail
  const point=(u,v,h)=>[40*(u-v),20*(u+v)-h]
  const post=(color,w,x,a,b,h)=>line(c,color,w,...point(x,a,b),...point(x,a,h))
  const girder=(color,w,x,a,h,b,z)=>line(c,color,w,...point(x,a,h),...point(x,b,z))
  const paint=snow?'#657781':seed===4||seed===8?'#80604a':'#526255'
  const cap=snow?'#c3d2d4':'#abae97'
  c.save()
  // Dull, scuffed tarmac with damp ruts, slag and transverse steel plates.
  c.save();c.transform(40,20,-40,20,0,-8)
  c.beginPath();c.rect(-.85,0,1.7,len);c.clip()
  const shade=c.createLinearGradient(-.85,0,.85,0)
  for(const [s,col] of [[0,'#0d141abf'],[.27,'#12202736'],[.61,'#15192221'],[1,'#1519226e']])shade.addColorStop(s,col)
  c.fillStyle=shade;c.fillRect(-1,0,2,len)
  for(let i=0;i<len*245;i++) {
    const x=r()*1.7-.85,y=r()*len
    c.fillStyle=i%3?'#211b1744':snow?'#cfe9f392':'#dfdfbe44'
    c.fillRect(x,y,.015+r()*.024,.02+r()*.024)
  }
  if(!rail){
    for(const k of [-1,1]){
      for(let i=0;i<20;i++){
        c.fillStyle='#11171925'
        const x=k*(.26+r()*.3)
        c.fillRect(x,r()*len,.018+r()*.04,len*.27)
      }
    }
    // Raised campaign arches cross the deck in screen space. Keep the
    // transverse expansion joints from overpainting their steel ribs.
    if(!special)for(let i=1.2;i<len-.44;i+=2.4){
      c.fillStyle='#2a3230';c.fillRect(-1,i,2,.051)
      c.fillStyle='#b6b3a3';c.fillRect(-1,i+.05,2,.027)
      for(let x=-.75;x<.8;x+=.1){c.fillStyle='#16181a';c.fillRect(x,i,.028,.043)}
    }
  }
  if(!special)for(let i=.1;i<len;i+=.75)line(c,'#15161b50',.054,-.9,i,-.18,i-.47)
  c.restore()
  // Cantilevered concrete footings. Their tops sit below the deck edge.
  for(let i=1.35;i<len-.9;i+=2.4){
    const [x,y]=point(1,i,0)
    oval(c,'#03121d8a',x+9,y+11,22,6)
    for(let n=0;n<4;n++)line(c,'#d0fbff6e',1,x-11+r()*7,y+9+n*2,x+13+r()*7,y+9+n*2)
    line(c,'#253135',20,x,y-2,x,y+10)
    line(c,'#4c5654',7,x-4,y-2,x-4,y+9)
    line(c,'#7e8276',2,x-7,y-2,x-7,y+9)
    line(c,'#222728',5,x-12,y+4,x+12,y-8)
    line(c,'#77837a',2,x-12,y+2,x+12,y-10)
  }
  for(const x of [-.97,.97]){
    const arches=Math.max(1,Math.round(len/7)),n=arches*Math.ceil(len/(arches*.88))
    const height=t=>22+(x<0?26:18)*Math.abs(Math.sin(Math.PI*t*arches))
    for(let i=0;i<=n;i++){
      const a=len*i/n,b=len*(i+1)/n,h=height(i/n),z=height((i+1)/n)
      if(i<n&&!special){
        girder('#162126',5,x,a,h,b,z)
        girder(paint,3.6,x,a,h+1,b,z+1)
        girder(cap,1,x,a,h+2,b,z+2)
        girder('#233031',3,x,a,i%2?11:h,b,i%2?z:11)
        girder('#8c8c78',1,x,a,i%2?12:h+1,b,i%2?z+1:12)
      }
      if(!special&&i>0&&i<n){
        post('#1a2324',5,x,a,11,h)
        post(paint,3,x,a,11,h)
        post('#b5ab90',.87,x-.036,a,11,h)
        const [u,v]=point(x,a,h)
        oval(c,'#202221',u,v,3.2,2.8)
        oval(c,'#9b947c',u,v-1,2.3,1.7)
        oval(c,'#39382f',u,v-.8,1,1)
      }
      const [u,v]=point(x,a,11)
      if(x>0){
        line(c,'#182129',5,u,v-2,u,v+10)
        line(c,'#6a706b',3,u,v-2,u,v+10)
        line(c,'#c4afa1',1,u-2,v-2,u-2,v+10)
      }
      if(i>0&&i<n){
        line(c,'#51331e',5,u,v-1,u,v+2)
        line(c,'#d99e3f',3,u,v-1,u,v+1)
      }
    }
  }
  c.restore()
}

function radial(c,stops,r){
  const g=c.createRadialGradient(0,0,0,0,0,r)
  for(const [at,col] of stops)g.addColorStop(at,col)
  return g
}

function spray(r,bank){
  // Several asymmetric wavelets per stamp so ripples stay fine without
  // issuing a separate draw call for each broken crest.
  return brush(92,46,c=>{
    c.save();c.scale(1,.47)
    oval(c,radial(c,[[0,bank?'#8ce2d785':'#7fc3c33f'],[1,'#afffef00']],44),0,0,44,44)
    c.restore()
    if(bank){
      // Broken whitewater follows the direction of the bank. Avoid long
      // vertical streaks even if a crossing faces directly into the camera.
      const phi=r()*6.28
      for(let j=0;j<14;j++){
        const x=(j-6.5)*5,y=4*Math.sin(j*.7+phi)+r()*3
        const w=2+r()*4
        oval(c,'#ceffef38',x,y,w*1.2,w*.82)
        for(let k=0;k<11;k++){
          const dx=x+(r()-r())*7,dy=y+(r()-r())*9
          oval(c,k%2?'#d8f5f5c3':'#b4f7e982',dx,dy,.6+r()*1.3,.35+r()*1.55)
        }
      }
      return
    }
    for(let n=0;n<18;n++){
      const x=(r()-.5)*64,y=(r()-.5)*29
      const size=1.2+r()*10
      const wave=(color,width,dy)=>{
        c.strokeStyle=color;c.lineWidth=width;c.beginPath()
        c.moveTo(x-size,y+dy+1)
        c.bezierCurveTo(x-size*.36,y+dy-2,x+size*.48,y+dy+1.6,x+size,y+dy)
        c.stroke()
      }
      wave('#021c2f6f',1.7,1.42)
      wave('#75c6d874',.86,0)
      if(n%3===0)continue
      for(let i=0;i<3;i++){
        const a=x+(r()-.5)*size*2,b=y+r()*2.3
        line(c,i===0?'#fffbd7d8':'#cef6f8ae',.56+r()*.85,a,b,a+1+r()*4,b-.21)
      }
    }
  })
}
function scar(r){
  return brush(108,66,c=>{
    c.scale(1,.54)
    oval(c,radial(c,[[0,'#251c10f5'],[.45,'#151412cc'],[1,'#30261c00']],42),0,0,42,42)
    for(let i=0;i<10;i++){
      let x=0,y=0
      for(let j=0;j<5;j++){
        const u=x+Math.sin(i*2.4)*8+r()*10-5,v=y+Math.cos(i*2.4)*8+r()*10-5
        line(c,'#dcc39c8c',1.7,x,y+1.4,u,v+1.4)
        line(c,'#191e20bf',2-j*.3,x,y,u,v);x=u;y=v
      }
    }
    for(let k=0;k<130;k++){
      const x=(r()-r())*37,y=(r()-r())*33
      c.fillStyle='#15151087'
      c.fillRect(x,y,2+r()*4,2+r()*2)
      c.fillStyle=k%2?'#62645699':'#333333'
      c.fillRect(x-.5,y-.5,r()*3+.4,1+r()*2)
    }
  })
}

// Keep individual rail members and torn plates visible in the wake without
// covering the cut that allows ships to sail between the jagged approaches.
function wreckage(r,k){
  return brush(104,78,c=>{
    const sign=k%2?1:-1
    c.scale(sign,1)
    oval(c,'#08172064',1,1,25,9)
    for(let i=0;i<26;i++){
      const u=r()*48-24,v=r()*18-12
      line(c,i%2?'#15333377':'#76868053',1.7,u,v,u+8+r()*6,v-.36)
    }
    if(k!==1){
      c.save()
      c.translate(0,-6);c.rotate(k===3?-.25:.29)
      const run=18+r()*25,fall=k===2?-11:13
      for(let i=0;i<2;i++){
        line(c,'#0d1a23',5,-2,i*7,run,fall+i*4)
        line(c,'#675748',3,-2,i*7,run,fall+i*4)
        line(c,'#c5ad85',.8,-3,i*7-1,run,fall+i*4-1)
      }
      for(let j=0;j<4;j++){
        const a=j/4,b=a+.25
        line(c,'#584635',2,run*a,a*fall+7*(j%2),run*b,b*fall+6*(1-j%2))
      }
      c.restore()
    }
    for(let j=0;j<10;j++){
      const x=r()*22-11,y=r()*9-10
      c.fillStyle=j%2?'#4a4035':'#242f34'
      c.fillRect(x,y,3+r()*7,3+r()*3)
      c.fillStyle='#9d8f77';c.fillRect(x,y,3+r()*4,1.4)
      if(j%3===0)line(c,'#785635',1.5,x,y,x+r()*12-6,y-r()*13)
    }
    for(let i=0;i<9;i++){
      const x=r()*37-10,y=r()*5+1
      line(c,'#8eb6ac91',1.2,x,y,x+r()*11,y)
    }
  })
}

function lamp(danger){
  return brush(64,64,c=>{
    const colors=danger?['#fff5db','#ff4b28e5','#ff382683','#e1271500']:['#fffdee','#ffda6bea','#ffa83462','#fda14200']
    oval(c,radial(c,[[0,colors[0]],[.13,colors[1]],[.31,colors[2]],[1,colors[3]]],32),0,0,32,32)
    oval(c,'#fff9dc',0,0,3,2.2)
  })
}

// Split only the local deck into falling facets. Never allocate a screen-size
// intermediate buffer or animate a collapse when loading a destroyed span.
function fall(c,b,t,low,surf){
  const n=low?3:Math.ceil(b.len/1.5),span=b.len-1.72
  for(let i=0;i<n;i++){
    const sign=i%2?1:-1,delay=Math.abs((i+.5)/n-.5)*.44
    const u=Math.min(1,Math.max(0,(t-delay)/.6))
    const a=.86+span*i/n,d=a+span/n
    const mx=b.deckX-20*(a+d),my=b.deckY+10*(a+d)
    c.save()
    if(u<1){
      c.translate(mx+sign*10*u*u,my+47*u*u)
      c.rotate(sign*.49*u*u)
      c.translate(-mx,-my)
      c.beginPath()
      // Each fracture shares its outline with the neighbouring segment.
      for(let k=0;k<=10;k++){
        const dx=13*k-74,dv=(k%2?-1:1)*Math.sin(k*5+i*9)*3
        c.lineTo(b.deckX-40*a+dx+dv,b.deckY+20*a+dx*.5-dv)
      }
      for(let k=10;k>=0;k--){
        const dx=13*k-74,dv=(k%2?-1:1)*Math.sin(k*5+(i+1)*9)*3
        c.lineTo(b.deckX-40*d+dx+dv,b.deckY+20*d+dx*.5-dv)
      }
      c.clip()
      c.globalAlpha=Math.min(1,(1-u)*2.9)
      c.drawImage(b.image,b.u,b.v)
    }
    c.restore()
    const v=(t-delay-.28)/.82
    if(v>0&&v<1){
      const w=44+123*v
      c.globalAlpha=1-v
      c.drawImage(surf,mx-w*.5,my-w*.28,w,w*.64)
      c.globalAlpha=1
    }
  }
}

export class Waterways {
  constructor(map,N,seed,theme){
    // Spatial bins make the animation cost follow visible water. Roughly
    // 1% of a four-player map is visible at a typical phone zoom.
    this.cells=[]
    if(!map.includes('water')&&!map.includes('bridge'))return
    const r=rng(seed),cells=new Map()
    const add=(x,y,bank,u,v,scale=1)=>{
      const a=40*(x-y),b=20*(x+y),cx=Math.floor(a/384),cy=Math.floor(b/384)
      const id=cx+256*cy
      let cell=cells.get(id)
      if(!cell){
        cell={x:cx*384,y:cy*384,surf:[],ripples:[]}
        this.cells.push(cell);cells.set(id,cell)
      }
      const band=bank?cell.surf:cell.ripples
      band.push({x:a,y:b,phase:r()*6.28,size:(.5+r()*.74)*scale,idx:Math.floor(r()*4),u,v})
    }
    coastline(map,N,(x,y,u,v)=>{
      const a=40*(u-v),b=20*(u+v)
      add(x+.26*u,y+.26*v,true,a,b)
    })
    for(let i=0;i<map.length;i++){
      if(!wet(map[i]))continue
      const a=i%N,b=(i-a)/N
      // Don't let a moving glint drift across dry ground or past the chart.
      if(a===0||b===0||a===N-1||b===N-1)continue
      const deep=wet(map[i-1])&&wet(map[i+1])&&wet(map[i-N])&&wet(map[i+N])
      if(deep)add(a+.18+r()*.64,b+.18+r()*.64,false,0,0)
      else add(a+.5,b+.5,false,0,0,.4)
    }
    this.ice=icy(theme)
    this.sun=brush(96,48,c=>{
      c.scale(1,.5)
      oval(c,radial(c,[[0,'#fac8786b'],[1,'#fbbc6600']],45),0,0,45,45)
      for(let j=0;j<31;j++){
        const x=(r()-r())*39,y=(r()-r())*34
        line(c,j%3?'#f9c577ba':'#fffae9f9',1+2*r(),x-5,y,x+6*r(),y-.33)
      }
    })
    this.ripples=Array.from({length:4},()=>spray(r,false))
    this.surf=Array.from({length:4},()=>spray(r,true))
    this.lamps=[lamp(false),lamp(true)]
    this.scars=Array.from({length:3},()=>scar(r))
    this.ruins=Array.from({length:6},(_,i)=>wreckage(r,i))
    this.rings=brush(48,24,c=>{
      c.strokeStyle='#bcdee9';c.lineWidth=1.75
      c.beginPath();c.ellipse(0,0,21,9,0,0,Math.PI*2);c.stroke()
      c.strokeStyle='#11374a'
      c.beginPath();c.ellipse(0,1,17,7,0,0,Math.PI);c.stroke()
    })
  }
  draw(c,view,time,low,{wind=.4,wet:rain=0,night=0,zoom=1,reduced=false,sun=0,lean=false}={}){
    if(!this.cells.length)return
    low=low||lean
    const l=view.left-60,t=view.top-60,r=view.right+60,b=view.bottom+60
    const step=(low?3:1)*(zoom<.57?5:zoom<.87?2:1)
    const clock=reduced?0:time
    const chop=(.47+.24*wind)*(1-.32*night)
    for(const cell of this.cells){
      if(cell.x>r||cell.y>b||cell.x+384<l||cell.y+384<t)continue
      for(let i=0;i<cell.ripples.length;i+=step){
        const {x,y,phase,idx,size}=cell.ripples[i]
        if(x<l||x>r||y<t||y>b)continue
        const surge=Math.sin(x*.017+y*.03-clock*1.42+phase*.4)
        const light=Math.sin(phase*3.2-clock*2.46)
        const w=65*size*(1+.14*surge),h=w*(.43+wind*.21)
        const intensity=chop*(.46+.36*surge+.23*light)
        if(intensity>.08){
          c.globalAlpha=Math.min(1,intensity)
          const shimmer=sun>.1&&!low?sun*(.5+.5*Math.sin(x*.009+y*.003))**3:0
          c.drawImage(shimmer>.15?this.sun:this.ripples[idx],x-w*.5+light*5,y-h*.5+surge*3,w,h)
        }
        if(!low&&rain>.15&&!reduced&&!this.ice){
          const k=(clock*1.43+phase)%1
          c.globalAlpha=.52*rain*(1-k)
          c.drawImage(this.rings,x-12*k,y-6*k,24*k,12*k)
        }
      }
      for(let i=0;i<cell.surf.length;i+=Math.min(step,3)){
        const {x,y,phase,idx,u,v}=cell.surf[i]
        if(x<l||x>r||y<t||y>b)continue
        const p=(clock*.29+x*.001+y*.006+phase*.048+120)%1
        const swell=Math.sin(p*Math.PI),d=.38-.63*p
        c.save();c.translate(x+u*d,y+v*d)
        c.transform(v/20,-u/80,u/40,v/20,0,0)
        c.globalAlpha=chop*swell*(.54+wind*.46)
        c.drawImage(this.surf[idx],-29,-16,58,32)
        c.restore()
      }
    }
    c.globalAlpha=1
  }
  crossing(c,b,time,low,{night=0,wet=0,reduced=false,lean=false}={}){
    low=low||lean
    const {len,deckX:x,deckY:y,broken}=b,damage=1-(b.hp??550)/550
    const t=reduced?0:time
    c.save()
    if(broken&&b.wasIntact===true&&time>=b.drawnAt&&time-b.drawnAt<.4)b.brokeAt=time
    if(!broken||reduced)b.brokeAt=null
    b.wasIntact=!broken
    b.drawnAt=time
    if(!broken&&damage>0){
      for(let i=0;i<3;i++){
        const pos=len*(i===0?.47:i===1?.75:.23),s=Math.min(1,damage*3-i)
        if(s<=0)break
        const w=57*s+14
        c.drawImage(this.scars[i],x-40*pos-w*.5,y+20*pos-w*.31-8,w,w*.62)
      }
    }
    // Backwash wraps around the pier foot and continues after a demolition.
    const gap=broken?1.9:2.4,start=broken?1.75:1.35
    for(let i=start;i<len-(broken?1.5:.9);i+=gap){
      const u=x-40*i+(broken?30:49),v=y+20*i+(broken?19:32)
      c.globalAlpha=1
      if(broken){
        const idx=(b.key+Math.floor(i*7.3))%6
        c.drawImage(this.ruins[idx],u-56,v-45)
      }
      const p=(t*.52+i*.81)%1,w=24+34*p
      c.globalAlpha=.18*(1-p)
      c.drawImage(this.rings,u-w*.5,v-w*.22,w,w*.44)
      if(!low){
        c.globalAlpha=.42+.16*Math.sin((i+1.2)*7+t*2)
        c.drawImage(this.surf[1],u-23+4*Math.sin(i-t*2),v-10,50,22)
      }
    }
    if(broken&&b.brokeAt!=null&&!reduced&&time-b.brokeAt<1.36)fall(c,b,time-b.brokeAt,low,this.surf[2])
    // Lamps double as visible damage indicators. Beam spill and the neutral
    // wet-deck sheen are decals only, never overlays on units or the HUD.
    if(!low&&wet>.12&&!broken){
      c.globalAlpha=wet*.13
      for(let j=.9;j<len-.68;j+=1.27){
        c.drawImage(this.ripples[(b.key+Math.floor(j))%4],x-40*j-21,y+20*j-18,42,19)
      }
    }
    const danger=broken||damage>.54
    const pulse=danger?.8+.19*Math.sin(t*4):.14+night*.84
    const lamp=this.lamps[+danger],size=26+28*pulse
    for(const side of [-1,1])for(const end of [0,len]){
      const u=x+40*(side*.97-end),v=y+20*(side*.97+end)-26
      c.globalAlpha=pulse
      c.drawImage(lamp,u-size*.5,v-size*.5,size,size)
      if(night>.1&&!low){
        c.globalAlpha=.25*night*pulse
        c.drawImage(lamp,u-20,v+9,40,18)
        if(wet>.1){
          c.globalAlpha=.42*wet*night*pulse
          c.drawImage(lamp,u-5,v+15,10,28)
        }
      }
    }
    c.restore()
  }
  destroy(){
    this.cells.length=0
    if(!this.rings)return
    for(const canvas of [...this.surf,...this.ripples,...this.lamps,...this.scars,...this.ruins,this.rings,this.sun])canvas.width=1
  }
}
