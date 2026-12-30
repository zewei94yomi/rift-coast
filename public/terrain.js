// The continuous height and soil fields follow the collision grid. The ground
// is baked once, at a bounded resolution. Trees, ore and water remain independent.
import {campaignMap, sizeFor, createMap, createOrePillars, roadsFor} from './map.js'
import {finishBridge,Waterways,paintShore} from './waterways.js'
import {DEFS} from './sim.js'
import {bridgeSpans, terrainMap} from './demolition.js'

const tau = 2*Math.PI, tile = 480
// Enough room for every half-resolution tile or 18 high-resolution tiles.
// A fully zoomed-out 4K view must never evict its own visible terrain.
const cacheLimit = 18 * (tile+4)**2
const at = (x,y) => [40*(x-y),20*(x+y)]
const clamp = x => Math.min(1,Math.max(0,x))
const mix = (a,b,t) => a+(b-a)*t
const pad = (n,x) => Math.min(n-1,Math.max(0,x))
const seedRandom = seed => {
  let s=(seed | 0)^0x186f3f7
  return ()=>(s=Math.imul(s,1664525)+1013904223>>>0)/4294967296
}
function surface(w,h) {
  const c=document.createElement('canvas')
  c.width=w
  c.height=h
  return c.getContext('2d')
}
function polygon(g,fill,pts) {
  g.beginPath()
  g.moveTo(pts[0],pts[1])
  for(let i=2;i<pts.length;i+=2) g.lineTo(pts[i],pts[i+1])
  g.closePath()
  g.fillStyle=fill
  g.fill()
}
function line(g,c,w,x,y,a,b) {
  g.strokeStyle=c; g.lineWidth=w
  g.beginPath(); g.moveTo(x,y); g.lineTo(a,b); g.stroke()
}
function oval(g,c,x,y,w,h) {
  g.fillStyle=c; g.beginPath()
  g.ellipse(x,y,w,h,0,0,tau)
  g.fill()
}

function noiseField(rand) {
  const values=new Float32Array(256*256)
  for(let i=0;i<values.length;i++) values[i]=rand()-.5
  return (x,y)=>{
    const u=Math.floor(x),v=Math.floor(y)
    const i=u&255,j=(u+1)&255,k=(v&255)*256,l=((v+1)&255)*256
    const f=x-u
    return mix(mix(values[k+i],values[k+j],f),mix(values[l+i],values[l+j],f),y-v)
  }
}

const wet=t=>t==='water'||t==='bridge'
function heights(map,N) {
  // Signed distance to the river and coastal boundary, in ground tiles.
  const heights=new Float32Array((N+2)*(N+2))
  for(let y=-1;y<=N;y++) for(let x=-1;x<=N;x++) {
    const m=map[pad(N,x)+pad(N,y)*N]
    let dist=3.5
    for(let j=-3;j<=3;j++) for(let i=-3;i<=3;i++) {
      if(wet(map[pad(N,x+i)+pad(N,y+j)*N])!==wet(m)) dist=Math.min(dist,Math.hypot(i,j)-.5)
    }
    if(m==='sand') dist=Math.min(dist,1.03)
    heights[(x+1)+(y+1)*(N+2)]=wet(m) ? -dist : dist
  }
  return heights
}

function ground(map,rand,seed,routes) {
  const N=sizeFor(seed)
  const theme=campaignMap(seed)?.theme??seed
  const islands=theme===2||theme===5||theme===10, desert=theme===3||theme===12, strait=theme===4||theme===8||theme===11
  const fjord=theme===6||theme===9||theme===13, reef=theme===7
  // Keep large maps under WebKit's mobile texture limits. The high
  // resolution foliage, bridges and moving sprites are drawn independently.
  const density=Math.min(40,3840/N), w=N*density,h=w/2,g=surface(w,h)
  const unit=1/density
  const image=g.createImageData(w,h), pixels=image.data
  const noise=noiseField(rand), shore=heights(map,N), stride=N+2
  const dark='#13242b'
  for(let j=0;j<h;j++) {
    const margin=Math.floor(Math.abs(2*j-h))
    for(let i=margin;i<w-margin;i++) {
      const x=(i-h)*unit+(j+.5)*unit*2, y=(j+.5)*unit*2-(i-h)*unit
      const a=Math.floor(x+.5),row=Math.floor(y+.5),k=a+row*stride
      const dx=x+.5-a,dy=y+.5-row
      const f=mix(mix(shore[k],shore[k+1],dx),mix(shore[k+stride],shore[k+stride+1],dx),dy)
      const hummock=noise(i/63,j/34), patch=noise(i/17,j/9), mote=noise(i/5,j/3)
      // A low, raking overcast light. Retain local contrast in the silt,
      // damp ground and broken rock even at phone zoom.
      const fine=rand()-.5, grain=13*patch+21*mote+24*fine
      const level=f+patch*.42+mote*.18+fine*.065
      let r,g,b
      if(level<0) {
        const shelf=clamp(1+level*.56), shallows=shelf*shelf
        const surf=clamp(1+level*5.5+fine*.43+patch*.56)
        const glints=noise(i*.10,j*.77)
        const sparkle=surf*(59+fine*72)+clamp((glints-.3)*6.1)*11
        const sea=glints*13+grain*.31+hummock*14+sparkle
        if(fjord) {
          const floe=clamp(6*(hummock+.55*patch+.19*mote-(seed===9?.41:.49))+shallows*.62)*(seed===9?81:62)
          r=23+66*shallows+sea+floe
          g=50+62*shelf+sea+floe
          b=76+57*shelf+sea+floe
        } else if(reef) {
          const channel=clamp(1.1-Math.hypot(x-N/2,y-N/2)/19)
          r=14+42*shallows+sea
          g=40+74*shelf+sea+channel*35
          b=50+66*shelf+sea+channel*28
        } else if(islands) {
          const shallowsColor=clamp(hummock*2+patch*.6-.16)*15
          const coral=seed===10 ? clamp((hummock+.17*patch+.11)*2.4)*shelf*43 : 0
          r=13+47*shallows+sea
          g=61+67*shelf+sea+shallowsColor+coral
          b=73+55*shelf+sea+shallowsColor*.66+coral*.67
        } else if(strait) {
          r=24+66*shallows+sea
          g=49+58*shelf+sea
          b=67+51*shelf+sea
        } else {
          r=21+70*shallows+sea
          g=59+58*shelf+sea
          b=66+38*shelf+sea
        }
      } else {
        const cloud=noise(i/210,j/132)
        const p=cloud*.69+hummock*.86+patch*.48+mote*.21+fine*.17
        const moss=clamp(.53+p*1.09)
        const soil=clamp((p-.11)*5)
        const beach=clamp((1.5-level+patch*.64+fine*.27)*1.37)
        const damp=clamp((.5-level)*2.7)*45
        const light=cloud*35+grain
        if(fjord) {
          // Windswept snow over blue slate, broken by areas of bare shore.
          const drift=clamp((p+.13+.11*Math.sin(j*.16+i*.022+patch*1.7))*5)
          r=mix(73+moss*28+drift*65,148-damp,beach)+light*.88
          g=mix(84+moss*29+drift*64,151-damp,beach)+light*.91
          b=mix(94+moss*27+drift*63,150-damp,beach)+light
        } else if(reef) {
          const iron=clamp((p+.26)*2+patch*.64)
          r=mix(54+iron*58+soil*16,144-damp,beach)+light
          g=mix(58+iron*40+soil*6,119-damp,beach)+light
          b=mix(60+iron*21,95-damp,beach)+light*.91
        } else if(islands) {
          r=mix(58+moss*64+soil*19,169-damp,beach)+light
          g=mix(79+moss*50-soil*10,154-damp,beach)+light
          b=mix(59+moss*18+soil*8,114-damp,beach)+light*.9
        } else if(desert) {
          // Wind-carved ridges, with smaller ripples on the sunny slopes.
          const crest=i*.028+j*.134+1.9*hummock+.41*patch
          const dune=clamp(.24+p+beach*.35)
          const winds=9*Math.sin(crest)+5*Math.sin(crest*2+.28)
          const ripple=5*Math.sin(crest*6+patch*2)
          const sand=light*.86+dune*(winds+ripple)
          r=mix(93+moss*70+soil*14,168-damp,beach*.5)+sand
          g=mix(73+moss*56+soil*6,123-damp,beach*.5)+sand
          b=mix(58+moss*35+soil*5,84-damp,beach*.5)+sand*.74
        } else if(strait) {
          const ash=clamp(1.3-moss*2+patch)*23
          const rust=seed===8||seed===11 ? 14*clamp(.7+cloud+.74*patch) : 0
          r=mix(66+moss*60+soil*9,130-damp,beach)+light-ash+rust
          g=mix(73+moss*48-soil*6,129-damp,beach)+light-ash-rust*.2
          b=mix(72+moss*27-soil*12,121-damp,beach)+light*.9-ash*.75-rust*.83
        } else {
          r=mix(60+moss*51+soil*22,151-damp,beach)+light
          g=mix(73+moss*46-soil*8,134-damp,beach)+light
          b=mix(48+moss*19+soil*12,102-damp,beach)+light*.87
        }
      }
      const index=(j*w+i)*4
      pixels[index]=r; pixels[index+1]=g; pixels[index+2]=b; pixels[index+3]=255
    }
  }
  g.putImageData(image,0,0)
  g.save()
  g.beginPath();g.moveTo(0,h/2);g.lineTo(w/2,0);g.lineTo(w,h/2);g.lineTo(w/2,h)
  g.closePath();g.clip()
  g.translate(w/2,0); g.scale(density/80,density/80)
  paintShore(g,map,N,seed,theme)
  // Wisps of longer grass, low scrub and occasional beds of pebbles.
  for(let i=0;i<34;i++) {
    const brush=surface(100,54)
    for(let j=0;j<16;j++) {
      const x=50+(rand()-rand())*46,y=29+(rand()-rand())*23
      if (i<6||desert&&i<24) {
        oval(brush,'#423b2860',x,y+1,2.4,1.4)
        oval(brush,desert?'#d69e7277':'#c0b7988c',x-1,y,1.8,1.2)
      } else {
        const c=desert ? '#4a301b58' : i%3===0 ? '#c0b28f45' : '#1f2c2655'
        const h=rand()*5+2
        polygon(brush,c,[x-2,y-1,x-1,y-h,x,y-1,x+2,y-h*.8,x+1,y,x+4,y-h*.35,x+2,y+1,x-1,y+1])
      }
    }
    for(let n=0;n<(desert?98:245);n++) {
      const x=rand()*N,y=rand()*N,m=map[Math.floor(x)+N*Math.floor(y)]
      if(m==='grass'||(m==='sand'&&i<6)||m==='forest') {
        const [u,v]=at(x,y)
        g.drawImage(brush.canvas,u-50,v-27)
      }
    }
  }
  const paths=roads(g,rand,routes,desert,N,bridgeSpans(seed),!!campaignMap(seed))
  if(campaignMap(seed))fieldMarks(g,map,seed)
  const scorch=shelling(g,map,seed)
  // A shaded map boundary remains readable when zoomed all the way out.
  g.transform(40,20,-40,20,0,0)
  for(let i=0;i<4;i++){
    const shade=g.createLinearGradient(0,0,0,1.7)
    shade.addColorStop(0,'#0f212888');shade.addColorStop(1,'#0f212800')
    g.fillStyle=shade
    g.fillRect(0,0,N,1.7)
    g.translate(N,0);g.rotate(Math.PI/2)
  }
  g.restore()
  g.strokeStyle=dark;g.lineWidth=2
  g.beginPath();g.moveTo(0,h/2);g.lineTo(w/2,0);g.lineTo(w,h/2);g.lineTo(w/2,h)
  g.closePath();g.stroke()
  return {base:g.canvas,scorch,paths}
}

// Packed earth shoulders and parallel wheel ruts along the road network.
function roads(g,rand,routes,desert,N,spans,campaign) {
  const paths=[]
  for(const [a,b,c,d,width=1] of routes) for(const reflect of campaign?[false]:[false,true]) {
    if(a+c+width===N && b+d+1===N && reflect) continue
    const x=a+width*.5, y=b+.5
    // The two halves of the basin road meet between diagonal tile centres.
    const join=desert && c+d+1===N && Math.abs(c-d)===1 ? Math.SQRT1_2 : 0
    paths.push([reflect?N-x:x,reflect?N-y:y,Math.atan2(d-b,c-a)+(reflect?Math.PI:0),Math.hypot(c-a,d-b)+join,width,b>=55])
  }
  g.save();g.transform(40,20,-40,20,0,0)
  // Do not bake a permanent asphalt road into the water under the deck.
  // When a bridge falls the gap must read as open water at every zoom.
  if(spans.length){
    g.beginPath()
    g.rect(0,0,N,N)
    for(const {cx,top,bottom} of spans)g.rect(cx-1.82,top,3.64,bottom-top)
    g.clip('evenodd')
  }
  g.lineCap='round'
  const layers=desert ?
    [[1.55,'#41251b26'],[1.33,'#4d392848'],[1.15,'#644f4174'],[1,'#77614eab'],[.89,'#886f59bf']] :
    [[1.56,'#3228162e'],[1.32,'#2d241f45'],[1.13,'#97877056'],[1,'#302e2eaa'],[.89,'#5d5c54e8']]
  for(const [size,c] of layers) {
    for(const [x,y,a,len,w] of paths) {
      g.save();g.translate(x,y);g.rotate(a)
      line(g,c,size*w,0,0,len,0)
      g.restore()
    }
  }
  for(const [x,y,a,len,w,terminus] of paths) {
    g.save();g.translate(x,y);g.rotate(a)
    for(let i=0;i<w;i++) for(let s of [-1,1]) {
      const dy=i-(w-1)/2+s*.22
      line(g,'#16191a46',.16,0,dy,len,dy)
      line(g,'#1d16134d',.066,0,dy,len,dy)
      line(g,'#b9ab8589',.05,0,dy+s*.09,len,dy+s*.09)
      if(terminus) {
        for(const [u,dir] of [[0,-1],[len,1]]) {
          for(let j=0;j<7;j++) {
            g.globalAlpha=1-j/7
            line(g,'#3b3025a6',.13,u+dir*j*.12,dy,u+dir*(j+1)*.12,dy)
          }
          g.globalAlpha=1
        }
      }
    }
    for(let i=0;i<len*55*w;i++){
      const px=(len+.6)*rand()-.3,py=(rand()-.5)*w*1.3
      g.fillStyle=i%2 ? '#17161957' : '#f9e6bd32'
      g.fillRect(px,py,rand()*.16+.025,rand()*.052+.025)
    }
    if(w===2) {
      for(let i=.5;i<len-.6;i+=1) line(g,'#ebd59fa8',.075,i,0,i+.5,0)
      for(let side of [-.82,.82])line(g,'#e0dfc765',.045,0,side,len,side)
    }
    // Expansion joints, broken asphalt and scuffed shoulders.
    if(!desert)for(let i=.7;i<len;i+=1.2+rand()*1.6){
      let px=i,py=-.44*w
      for(let q=0;q<7;q++){
        const x=px+(rand()-.5)*.17,y=py+w*.126
        line(g,'#2423239c',.038,px,py,x,y)
        line(g,'#efdcaf55',.024,px+.035,py,x+.035,y)
        px=x;py=y
      }
    }
    for(let i=0;i<len*10;i++) {
      const x=rand()*len, y=(i%2?1:-1)*(rand()*.28+.44)*w
      g.fillStyle=i%3?'#271e1759':'#b9ab9191'
      g.fillRect(x,y,.03+rand()*.23,.03+rand()*.09)
    }
    g.restore()
  }
  g.restore()
  return paths
}

// Earth thrown out of a shell hole is brightest on its north-west edge.
// Broken lips, soot, ejecta and fragments are baked into the soil once.
function impactStamp(random,arid){
  const c=surface(144,80),image=c.createImageData(144,80)
  const noise=noiseField(random),p=image.data
  for(let y=0;y<80;y++)for(let x=0;x<144;x++){
    const a=(x-72)/32,b=(y-40)/16,t=Math.atan2(b,a),d=Math.hypot(a,b)
    const n=noise(x*.13,y*.25), grit=random()-.5
    const r=d*(1+.15*n+.085*noise(x*.27,y*.46)+.045*Math.sin(7*t)+.027*Math.cos(17*t))
    const ray=noise(Math.cos(t)*20,Math.sin(t)*20)
    const ash=clamp(1.5-r*.82+ray*.81+n*.54+grit*.25)
    const lip=clamp(1-Math.abs(r-.74)*6.8)
    const plate=clamp((r-.33)*2.9)
    const ramp=clamp((a*.5+b)*.7+.5)
    const light=32+16*n+16*grit+plate*(17+ramp*31+grit*35+n*45)+lip*(14+55*(1-ramp)+grit*58)
    const q=(x+y*144)*4
    p[q]=light*(arid?1.22:1.05)
    p[q+1]=light*.92
    p[q+2]=light*(arid?.69:.85)
    p[q+3]=224*ash*clamp(1.32-r*.47)
  }
  c.putImageData(image,0,0)
  for(let j=0;j<172;j++) {
    const a=random()*tau,r=22+random()**2*39,dir=Math.cos(a),dy=Math.sin(a)*.5
    const x=72+r*dir,y=40+r*dy,l=1+random()*3
    if(j%4===0)line(c,'#1c1a1973',.6+random(),x,y,x+dir*l*3,y+dy*l*3)
    line(c,'#261c15c1',1+random()*1.6,x,y,x+l,y)
    line(c,'#e6ceaa8c',.75,x-.5,y-1,x+l-.5,y-1)
  }
  return c.canvas
}


// Ground marks are stamped once at terrain creation. They stay below
// moving units and don't turn into invisible collisions or false targets.
function fieldMarks(g,map,seed){
  const N=sizeFor(seed),r=seedRandom(seed*11+706)
  g.save()
  g.transform(40,20,-40,20,0,0)
  const strip=(x,y,angle,length,kind)=>{
    g.save()
    g.translate(x,y)
    g.rotate(angle)
    if(kind==='runway'){
      const width=3.6
      g.fillStyle='#262c2ad4'
      g.fillRect(0,-width/2,length,width)
      for(const sign of [-1,1]){
        line(g,'#c2baa0ac',.05,0,sign*1.55,length,sign*1.55)
        for(let j=0;j<5;j++)for(const end of [.6,length-2.4]){
          const dy=sign*(.31+j*.23)
          line(g,'#f3eecaad',.125,end,dy,end+1.65,dy)
        }
      }
      for(let i=3;i<length-3;i+=1.4)line(g,'#f3eeca93',.095,i,0,i+.8,0)
      for(let i=0;i<1400;i++){
        const x=r()*length,y=(r()-.5)*width
        line(g,i%2?'#e2dab620':'#18171240',.025,x,y,x+.22*r(),y)
      }
    }else if(kind==='rail'){
      line(g,'#2d262363',1.15,0,0,length,0)
      for(let i=0;i<length;i+=.225)line(g,i%2?'#302721b9':'#362e28b9',.112,i,-.45,i,.45)
      for(const y of [-.255,.255]){
        line(g,'#181a19',.1,0,y,length,y)
        line(g,'#b9b9a6',.046,0,y-.02,length,y-.02)
      }
    }else if(kind==='jetty'){
      g.fillStyle='#2c2920a6'
      g.fillRect(.13,-1.05,length,2.3)
      for(let t=0;t<length;t+=.205){
        line(g,r()>.4?'#80664f':'#665640',.175,t,-1.1,t,1.1)
        for(const s of [-1,1])line(g,'#211b1a',.08,t,s*.88,t,s*.94)
      }
      for(let t=0;t<length;t+=1)for(const s of [-1,1])oval(g,'#372d21',t,s*1.1,.11,.11)
    }else if(kind==='earthwork'){
      for(let j=0;j<length;j+=1.15){
        const upper=Math.floor(j/2.3)%2?.32:-.32
        line(g,'#31281c99',.57,j,upper,j+1.05,-upper)
        line(g,'#d4b385a5',.28,j,upper-.24,j+1.05,-upper-.24)
        line(g,'#191819b2',.22,j,upper,j+1.05,-upper)
        for(let k=0;k<6;k++){
          const u=j+k*.18,v=upper-.32-k*.062*Math.sign(upper)
          line(g,'#6c6044ec',.08,u,v,u+.16,v-.056*Math.sign(upper))
        }
      }
    }else if(kind==='orchard'){
      for(let j=-4;j<=4;j+=.65){
        line(g,'#3c2c1672',.32,0,j,length,j)
        line(g,'#e6dca343',.12,0,j+.11,length,j+.11)
      }
    }
    g.restore()
  }
  // Each feature follows the actual operational axis rather than the
  // rotated road pairs of a multiplayer level.
  const landmarks={
    101:[[10,141,0,8,'jetty'],[15,108,1.57,6,'jetty']],
    102:[[26,139,0,18,'runway'],[94,124,0,23,'runway']],
    103:[[39,83,.12,14,'earthwork'],[91,123,-.1,12,'earthwork'],[75,80,-.2,14,'earthwork']],
    104:[[25,124,0,17,'orchard'],[56,143,0,22,'orchard'],[90,130,0,18,'orchard']],
    105:[[39,81,-.065,17,'earthwork'],[66,79,-.04,24,'earthwork'],[103,70,.14,17,'earthwork']],
    106:[[66,92,-.08,17,'earthwork'],[60,127,0,14,'jetty']],
    107:[[51,106,-.82,15,'rail'],[45,110,-.82,15,'rail']],
    108:[[66,88,Math.PI/2,10.65,'rail'],[66,117.65,Math.PI/2,16,'rail']],
    109:[[45,114,0,13,'earthwork'],[58,114,0,13,'earthwork']],
    110:[[28,141,-.15,35,'rail'],[28,143,-.15,35,'rail'],[33,149,-.37,22,'earthwork']],
    111:[[33,81,-.24,26,'rail'],[62,55,-.58,32,'rail'],[69,57,-.58,32,'rail']],
    112:[[33,125,-.34,56,'rail'],[85,106,-.73,30,'rail']],
    113:[[28,136,.03,41,'orchard'],[36,107,.08,43,'orchard'],[25,116,.05,23,'earthwork']],
    114:[[19,146,0,11,'jetty'],[47,91,0,11,'jetty'],[50,70,-.16,17,'earthwork']],
    115:[[26,94,.21,44,'rail'],[26,96,.21,44,'rail'],[61,115,-.65,69,'rail']],
    116:[[44,101,-.35,48,'rail'],[90,85,-.1,44,'rail'],[80,48,-.25,42,'rail']]
  }
  for(const args of landmarks[seed])strip(...args)
  // Scattered stores and rubble around occupied streets, not bright
  // glowing targets. Restrict them to actual ground outside the roadway.
  if([106,109,111,116].includes(seed))for(let n=0;n<4400;n++){
    const x=r()*N,y=r()*N,i=Math.floor(x)+N*Math.floor(y)
    if(!['grass','sand'].includes(map[i])||![i-1,i+1,i-N,i+N].some(j=>map[j]==='rock'))continue
    for(let a=0;a<8;a++){
      const u=x+r()*.72,v=y+r()*.34
      line(g,a%2?'#1e1919a9':'#7257479a',.06,u,v,u+r()*.12,v+.04)
    }
  }
  g.restore()
}

function shelling(g,map,seed){
  const N=sizeFor(seed), delta=N-72
  const r=seedRandom(seed+987),desert=seed===3||seed===12||campaignMap(seed)?.theme===3
  const stamps=Array.from({length:6},()=>impactStamp(r,desert))
  const dry=(x,y)=>Math.min(x,y,N-x,N-y)>1.2 && ['grass','sand','road'].includes(map[Math.floor(x)+Math.floor(y)*N])
  const mark=(x,y,f)=>{
    if(!dry(x,y))return
    const [u,v]=at(x,y)
    g.drawImage(stamps[Math.floor(r()*stamps.length)],u-72*f,v-40*f,144*f,80*f)
  }
  // Clustered, uneven impacts with clearer approaches to assembly areas.
  for(let i=0;i<88;i++){
    const x=r()*N,y=r()*N
    if(!dry(x,y))continue
    const road=map[Math.floor(x)+Math.floor(y)*N]==='road'
    const hue=road?.76:1
    mark(x,y,(.72+r()*.9)*hue)
    for(let j=0;j<2;j++)mark(x+(r()-.5)*6,y+(r()-.5)*6,(.27+r()*.57)*hue)
  }
  for(const [a,b,k] of [[16.4,58.1,.61],[17.6,59.2,1.05],[5.9,58.2,1.12],
    [13.9,50,.8],[12.3,51.3,.53],[19.8,53.6,1.29],[22,56,.69],
    [9.4,60.9,.53],[10.8,60.5,1.12],[24.4,50.9,1.03],[26.3,55,.77],
    [34.2,32.9,1.3],[34.5,34.2,.58],[37.6,33.4,.9],[38.7,34.2,.57]]){
    const u=a+(a>30?delta/2:0),v=b+(a>30?delta/2:delta)
    mark(u,v,k)
    mark(N-u,N-v,k)
  }
  // Old caterpillar tracks. Both treads follow the same wandering heading.
  g.save()
  g.transform(40,20,-40,20,0,0)
  const treads=(x,y,heading,length)=>{
    const bend=(r()-.5)*.024
    for(let j=0;j<length;j++){
      const a=heading+j*bend,dx=Math.cos(a),dy=Math.sin(a)
      x+=dx*.12;y+=dy*.12
      if(!dry(x,y))continue
      g.globalAlpha=Math.min(1,(length-j)/10,j/8)*(.3+r()*.69)
      for(const s of [-.24,.24]){
        const px=x+s*dy,py=y-s*dx
        line(g,'#1c15156a',.093,px-dy*.073,py+dx*.073,px+dy*.073,py-dx*.073)
        line(g,'#d2b39248',.042,px-dy*.073+.06*dx,py+dx*.073+.06*dy,px+dy*.073+.06*dx,py-dx*.073+.06*dy)
      }
    }
  }
  for(let i=0;i<104;i++)treads(r()*N,r()*N,r()*tau,32+r()*86)
  for(const [x,y,a] of [[9.4,55,-.46],[16,57,.65],[21,60,-1.8],[8,49,.97],[24,62,-1.65]]){
    treads(x,y+delta,a,66)
    treads(N-x,N-y-delta,a+Math.PI,66)
  }
  g.restore()
  return stamps
}

function bridge(g,x,y,length,seed) {
  // A local (x, y, z) basis along the bridge deck, in tile units.
  g.save()
  g.translate(...at(x,y))
  const p=(a,b,h=0)=>[40*(a-b),20*(a+b)-h]
  const quad=(c,a,b,w,d,h)=>polygon(g,c,[...p(a,b,h),...p(a+w,b,h),...p(a+w,b+d,h),...p(a,b+d,h)])
  const girder=(c,w,a,b,z,u,v,h)=>line(g,c,w,...p(a,b,z),...p(u,v,h))
  quad('#101f2d48',-.8,.43,2.2,length-.86,-4)
  // Bridge piers, cross braces and reflected highlights below deck level.
  for(let k=1;k<length;k+=2){
    const [u,v]=p(.86,k,-10)
    oval(g,'#112c3982',u+3,v,16,6)
    for(let i=0;i<3;i++)line(g,'#ccfbf578',1,u-12+i*6,v+3+i*1.4,u-2+i*6,v+3+i*1.4)
    girder('#273541',19,.86,k,-9,.86,k,7)
    girder('#657068',6,.76,k,-9,.76,k,8)
  }
  polygon(g,'#17232b',[...p(1,0,-2),...p(1,length,-2),...p(1,length,8),...p(1,0,8)])
  girder('#41515a',2,1,0,-1,1,length,-1)
  for(let k=0;k<length;k+=.5){
    const m=Math.min(length,k+.5)
    girder('#59636b',1.8,1,k,6,1,(k+m)/2,0)
    girder('#36444b',1.8,1,(k+m)/2,0,1,m,6)
  }
  quad('#334652',-1,0,2,length,8)
  quad('#777e78',-.92,0,1.84,length,8)
  const n=Math.ceil(length*2)
  const random=seedRandom(31)
  for(let i=0;i<n;i++) {
    const y=length*i/n
    quad(i%2?'#797d77':'#85877e',-.89,y,1.78,length/n-.03,8)
    for(let k=0;k<48;k++){
      const a=random()*1.65-.85,b=y+random()*.45
      quad(k%2?'#332d2929':'#fff8cd37',a,b,.02+.06*random(),.02,8)
    }
    for(const s of [-1,1]){
      quad('#bac1b3',s*.84,y,.035,length/n-.015,8)
      quad('#50565a',s*.77,y,.035,length/n-.015,8)
      quad('#313f41',s*.66,y,.065,.065,8)
      quad('#c4c8aa',s*.66,y,.032,.032,8)
    }
    quad('#3b444436',-.57,y,.17,length/n,8)
    quad('#3b444436',.41,y,.17,length/n,8)
    if(seed===108){
      for(const offset of [0,.25])quad('#463c31be',-.64,y+offset,1.28,.13,8)
    }else quad('#eed699',-.035,y,.07,length/n*.6,8)
  }
  if(seed===108)for(const sign of [-1,1]){
    girder('#1d211f',5,sign*.29,0,8,sign*.29,length,8)
    girder('#bab9a8',2.4,sign*.29,0,10,sign*.29,length,10)
  }
  // Scars on the deck and exposed reinforcing bars by the guard rail.
  for(let i=0;i<length*4;i++){
    const k=random()*(length-.58)+.24,u=(random()-.5)*1.7
    for(let j=0;j<13;j++){
      const a=u+(random()-.5)*.2,b=k+(random()-.5)*.16
      quad(j%2?'#28251fc0':'#4c3d3573',a,b,.02+.09*random(),.03,8)
    }
    girder('#272b2e80',1,u,k,8,u-.08,k+.04,8)
    girder('#ebd3a860',.8,u,k+.016,8,u-.08,k+.056,8)
  }
  for(const y of [0,length-.34]) {
    quad('#263038',-1.04,y,2.08,.34,9)
    for(let j=-1;j<.9;j+=.21) polygon(g,'#dfaf47',
      [...p(j,y,9),...p(j+.105,y,9),...p(j+.24,y+.34,9),...p(j+.135,y+.34,9)])
  }
  for(const s of [-1,1]) {
    const x=s*.97,posts=Math.ceil(length)
    girder('#222e39',7,x,0,10,x,length,10)
    girder('#abb3ae',4,x,0,12,x,length,12)
    for(let i=0;i<=posts;i++) {
      const y=i*length/posts
      const end=i===0||i===posts
      const h=end ? 25 : 18
      girder('#222e34',end?9:5,x,y,7,x,y,h)
      girder('#87919a',end?5:2,x-.03,y,9,x-.03,y,h)
      if(end) {
        girder('#e8ae31',8,x,y,h-6,x,y,h)
        oval(g,'#fff6c9',...p(x,y,h+1),3,1.8)
      }
    }
    girder('#2f4049',3,x,0,19,x,length,19)
    girder('#c8cbb9',1.2,x,0,21,x,length,21)
    if(seed===106||seed===108){
      const cap=t=>seed===106?20+36*Math.sin(t*Math.PI):25+29*Math.min(1,6*t,6-6*t)
      for(let j=0;j<posts;j++){
        const a=j/posts,b=(j+1)/posts,h=cap(a),z=cap(b)
        const ink=seed===108?'#354039':'#413636'
        girder('#1b2323',6,x,a*length,h,x,b*length,z)
        girder(seed===108?'#738376':'#9d7765',3.5,x,a*length,h+2,x,b*length,z+2)
        girder(ink,3,x,a*length,16,x,a*length,h)
        girder('#aca38a',1,x-.02,a*length,16,x-.02,a*length,h)
        if(seed===108)girder('#3f4741',3,x,a*length,j%2?h:16,x,b*length,j%2?16:z)
        oval(g,'#191d1d',...p(x,a*length,h),2.7,2.2)
        oval(g,'#c5b695',...p(x,a*length,h+1),1.3,1.2)
      }
    }
  }
  g.restore()
}

// Keep short, jagged abutments on the banks. The empty part exposes the
// original water texture, so naval units can travel through the breach.
function wreckedDeck(b){
  const {len,image}=b,k=Math.ceil(40*len)
  const g=surface(image.width,image.height)
  g.translate(k+55,65)
  const p=(a,v,h=0)=>[40*(a-v),20*(a+v)-h]
  const rand=seedRandom(b.key)
  for(let v=1.75;v<len-1.5;v+=1.9){
    const [u,w]=p(.65,v)
    oval(g,'#142227bf',u+3,w+5,14,5)
    line(g,'#26323b',14,u,w+4,u,w-4)
    line(g,'#746852',4,u-3,w+1,u-3,w-6)
    for(let i=0;i<3;i++)line(g,'#bbd4d1a9',1,u-12+i*3,w+4+i*1.4,u+i*4,w+4+i*1.4)
  }
  for(const side of [1,-1]){
    const near=side===1?0:len
    const edge=a=>p(a,near+side*(.68+rand()*.38),7)
    g.save()
    g.beginPath()
    g.moveTo(...p(-2.2,near-2*side))
    for(let i=-11;i<=11;i++)g.lineTo(...edge(i/5))
    g.lineTo(...p(2.2,near-2*side))
    g.closePath()
    g.clip()
    g.drawImage(image,-k-55,-65)
    g.restore()
    for(let i=-10;i<10;i++){
      const a=i/10,v=near+side*(.56+rand()*.24),z=rand()*8
      const [u,w]=p(a,v+side*(.22+rand()*.41),z)
      const [x,y]=p(a,v,9)
      line(g,'#2e2b29',8,x,y+2,u,w+3)
      line(g,i%2?'#504d45':'#6a675e',6,x,y,u,w)
      line(g,'#aaa08c',1,x-2,y-2,u-2,w-2)
      for(let j=0;j<4;j++){
        const dx=rand()*10-4,dy=rand()*8-3
        oval(g,j%2?'#292e31':'#7e7769',u+dx,w+dy,rand()*2+1,1.2)
      }
      if(rand()<.65){
        const ex=u-side*(5+rand()*12),ey=w+rand()*9
        line(g,'#34251e',2,u,w,ex,ey)
        line(g,'#b78762',.9,u,w-1,ex,ey-1)
      }
      if(rand()<.55)line(g,'#d8e8db99',1.2,u-4,w+8,u+7,w+8)
    }
    for(const a of [-.95,.95]){
      line(g,'#303840',5,...p(a,near,20),...p(a,near+side*.96,8))
      line(g,'#b4ada1',2,...p(a,near,22),...p(a,near+side*.96,10))
    }
  }
  return g.canvas
}

// All scenery shares a small sprite bank. Irregular clumps and broken edges
// keep trees and boulders legible at a distance without external textures.
function sprite(draw,rand,variant) {
  const g=surface(160,124)
  g.translate(68,106)
  draw(g,rand,variant)
  return g.canvas
}
// Layered whorls of spruce boughs. Each branch has a sunlit crest,
// shadowed hanging needles and, on alpine maps, a broken mantle of snow.
function needle(g,r,j,snow) {
  const h=50+r()*38,lean=(r()-.5)*13,wide=h*(.18+r()*.13)
  const p=[
    ['#0c1b17','#112219','#1c3227','#324d30','#546642','#878956','#b3aa70'],
    ['#0a171a','#112325','#16312c','#294337','#3e6048','#6a8663','#8fa773'],
    ['#131a17','#19251d','#293021','#415131','#6a703a','#958f54','#b3a16a']
  ][j%3]
  oval(g,'#10181258',0,0,17,6)
  for(let k=0;k<15;k++){
    const d=h*.76*k/15
    oval(g,'#0b190f29',d,4+d*.06,6,(.6+r()*.4)*(9-7*k/15))
  }
  polygon(g,'#241b15',[-3,0,lean-1,-h,lean+1,-h,3,0])
  line(g,'#826443',1.5,-1.8,0,lean-.7,-h*.94)
  const branch=(i,angle,back)=>{
    const t=(i+.76*r())/13,x=lean*t,y=-h*(.26+t*.73)
    const len=wide*(1.13-t)*(.67+r()*.61)
    const dx=Math.cos(angle)*len,dy=len*(.33+Math.sin(angle)*.33+r()*.37)
    const curl=1+r()*3
    const tier=clamp(.63+t*.27+(dx<0?.16:0)-.3*back)
    const frost=snow?clamp(.4+.67*t-.27*back+r()*.65-.39):0
    for(let k=0;k<12;k++){
      const q=k/12
      const a=x+dx*q,b=y+q*dy+q*(1-q)*curl
      const f=(1-q*.64)*(.58+.5*(1-t)),tooth=f*(3.8+r()*6)
      const tip=a+Math.cos(angle)*tooth*.61+(r()-.5)*2
      const lit=Math.floor(clamp(q*tier+.04+r()*.3)*4.91)
      line(g,p[Math.max(0,lit-2)],3.2*f,a,b,tip,b+tooth)
      line(g,p[lit],2.7*f,a,b-1,tip,b+tooth*.52)
      line(g,p[lit+1],1.25*f,a,b-2,tip,b+tooth*.21)
      if(r()<.47)line(g,p[lit+2],1,a-.8,b-.8,tip+.5,b-1.85)
      if(frost>.1&&r()<frost){
        const d=.8+frost*2.8*f
        line(g,'#6d8792',d,a-1,b+1,tip,b+.61)
        line(g,back?'#92a8af':'#c0d3db',d*.8,a-1,b-1,tip,b+.25)
        if(dx<0||r()<.4)line(g,'#e7f0ed',1.1,a-1,b-2,tip,b-1.41)
      }
    }
  }
  for(let i=0;i<13;i++){
    const a=r()*1.41-.62
    branch(i,a-1.56,1)
    branch(i,a,0)
    branch(i,a+3.14,0)
    branch(i,a+1.56,0)
  }
}
function leaves(g,r,j,shrub=false,snow=false) {
  const h=shrub?0:15+r()*10, size=shrub ? 8+r()*7 : 17+r()*8
  const palette=[
    ['#222b1c','#313d21','#445729','#536632','#7f823a','#9b9c5c'],
    ['#1d271e','#283926','#3e502c','#566433','#737f41','#9da068'],
    ['#292820','#393723','#585128','#716232','#8e783c','#b0986a'],
    ['#1f2720','#2f3a26','#384e2e','#56673f','#77814a','#a8aa6c']
  ][j%4]
  oval(g,'#121e1952',size*.26,0,size*1.03,size*.38)
  if(!shrub) {
    oval(g,'#101a1959',size*1.05,4,size*.96,size*.51)
    line(g,'#2b231c',6,0,0,-1,-h-4)
    line(g,'#8d7156',1.7,-1,0,-2,-h-4)
    for(let i=0;i<7;i++){
      const x=(r()-.5)*size*1.26,y=-h-size*.75*r()
      line(g,'#342b21',2+r(),-1,-h*.34,x,y)
      line(g,'#745f42',1,-2,-h*.34,x-1,y)
    }
  }
  for(let i=0;i<23;i++) {
    const a=2.4*i+r()*.45,v=(1-i/25)*(.73+r()*.43)
    const x=Math.cos(a)*size*v,y=-h-size*(.41+i*.045)+Math.sin(a)*size*v*.72
    const rad=size*(.25+r()*.23)
    const c=i<8?0:i<16?1:2
    oval(g,palette[c],x,y,rad,rad*.91)
    // Stippled clumps on the lit side of each irregular crown.
    for(let k=0;k<43;k++) {
      const a=r()*tau,s=rad*Math.sqrt(r())*1.27,dx=Math.cos(a)*s,dy=Math.sin(a)*s
      const hue=Math.min(5,c+Math.round(clamp(.34-(dx+dy)/(rad*2)+r()*.38)*3))
      const w=.8+r()*2.7
      g.fillStyle=snow?['#16282f','#27322f','#51625a','#79908a','#a5b7c3','#d2e1eb'][hue]:palette[hue]
      g.fillRect(x+dx-w*.5,y+dy-rad*.15,w,.8+r()*2)
      if(!shrub&&r()<.3)line(g,palette[Math.max(0,hue-1)],1,x+dx,y+dy,x+dx+2,y+dy+2)
    }
  }
}

// Fire-stripped branches and splintered timber remain solid obstructions.
function snag(g,r,j){
  const h=42+r()*28,lean=(r()-.7)*17
  polygon(g,'#0d121568',[-10,2,4,-7,h*.87,10,12,7])
  oval(g,'#0f171497',0,0,20,6)
  for(let k=0;k<41;k++){
    const x=(r()-.5)*44,y=(r()-.5)*15
    line(g,k%3?'#1c201d':'#615044',1+r()*2,x,y,x+r()*5,y+r()*2)
  }
  const limb=(x,y,a,b,w)=>{
    line(g,'#1b1b19',w,x,y,a,b)
    line(g,'#594735',w*.36,x-w*.26,y,a-w*.26,b)
    line(g,'#ba9563',.81,a-w*.42,b,a+w*.35,b+1)
  }
  let u=0,v=0
  for(let i=1;i<=8;i++){
    const x=lean*i/8+r()*4-2,y=-h*i/8
    limb(u,v,x,y,8-i*.76)
    if(i>1&&i<8){
      const side=i%2?1:-1
      let a=x,b=y,theta=-r()*1.2-.05
      for(let f=0;f<4;f++){
        theta+=r()*1.3-.76
        const dx=(3+r()*6)*side*Math.cos(theta),dy=6*Math.sin(theta)
        limb(a,b,a+dx,b+dy,3.7-f*.94)
        if(f>0){
          const tx=a+side*(r()*7-1),ty=b-r()*10-3
          limb(a,b,tx,ty,1.33)
          if(r()<.58)limb(tx,ty,tx+side*6,ty+r()*5-3,.85)
        }
        a+=dx;b+=dy
      }
    }
    u=x;v=y
  }
  if(j%2)limb(-9,4,-17,-15,4)
}

function stone(g,r,x,y,w,h,p) {
  const summit=x+w*(r()-.5)*.54, left=x-w*.64,right=x+w*.69
  const l=y-h*.84, peak=y-h, front=x+w*(r()-.54)*.64
  polygon(g,p[0],[x-w,y, left,l, summit,peak, right,l+1, x+w,y-2, x+w*.38,y+w*.24,x-w*.58,y+w*.17])
  polygon(g,p[1],[left,l,front,y-h*.55,front+w*.1,y+w*.19,x-w*.64,y+w*.13,x-w,y-2])
  polygon(g,p[2],[left,l,summit,peak,right,l+1,front,y-h*.55])
  polygon(g,p[3],[left,l,summit,peak,summit+w*.2,peak+1,front,y-h*.58])
  line(g,p[2],1,left,l,x-w,y-2)
  if(w<8)return
  // Broken faces and mineral seams in the rock sprites.
  const random=seedRandom(x*73+w*109+h*185)
  const brow=y-h*.55
  polygon(g,'#181f2352',[front,brow,right,l+1,x+w*.84,y-h*.43,x+w*.43,y-h*.35])
  polygon(g,'#32353450',[front,brow,front-w*.29,y-h*.21,x-w*.57,y-h*.32,left,l])
  line(g,'#fff5cc73',1,left,l,front,brow)
  for(let i=0;i<44;i++){
    const dx=(random()-.5)*1.36,dy=random()*.68+.08
    const a=x+w*dx,b=y-h*dy
    line(g,i%2?'#fff9d83d':'#191c1982',random()+.4,a,b,a+w*random()*.21,b+random()-.6)
  }
  for(let k=0;k<3;k++){
    const a=front+(x+w*.7-front)*random(),b=brow-h*.1*random()
    line(g,'#131a1763',1.3,a,b,a-w*.12,b+h*.22)
    line(g,'#131a1763',1,a-w*.12,b+h*.22,a-w*.04,b+h*.36)
  }
}
// A small, irregular height field per outcrop. Paint back to front along
// y so the ledges hide one another. The light follows the actual slope,
// allowing snow to settle on the shelf and leaving fissures dark.
function rocks(g,r,j,snow) {
  const w=88,h=64,field=new Float32Array(w*h),cracks=new Float32Array(w*h)
  const stoneColor=[[.89,.93,.94],[1,.94,.84],[.92,.94,.88],[.87,.92,1]][j%4]
  const noise=new Float32Array(4096)
  for(let k=0;k<4096;k++)noise[k]=r()-.5
  const n=(x,y)=>{
    const ix=Math.floor(x),iy=Math.floor(y),i=ix&63,l=(ix+1)&63,b=64*(iy&63),t=64*((iy+1)&63)
    return mix(mix(noise[i+b],noise[l+b],x-ix),mix(noise[i+t],noise[l+t],x-ix),y-iy)
  }
  const tilt=r()*.86-.4,lean=r()*1.6-.8,high=13+r()*14
  for(let v=1;v<h-1;v++)for(let u=1;u<w-1;u++){
    const x=u-w/2,y=v-h/2
    const a=x+tilt*y,b=y-x*.12
    const large=n(x*.084,y*.079),fine=n(a*.36,b*.23),dust=r()-.5
    const edge=(a*a/1170+b*b/466)**.63-large*.24-fine*.11
    if(edge>1.04)continue
    const s=a*lean*.64+b+large*5+fine*1.4
    const f=s*(j%2?.073:.044)+1.7,e=(a+lean*.49*b+large*4)*.059+3.24
    const gap=Math.min(Math.abs(f-Math.round(f)),Math.abs(e-Math.round(e)))
    const seam=clamp(.83-gap*7+fine*.55)
    const ridge=high*clamp(1.17-edge*.99+lean*a*.012)+9*large+fine*3.5
    const z=(ridge-4*seam+4*(f-Math.floor(f)))*(1-.28*seam)+1.4*dust
    const i=v*w+u
    field[i]=Math.max(0,z*(clamp(1.92-1.86*edge)+.1))
    cracks[i]=seam
  }
  const mask=surface(w,80),image=mask.createImageData(w,80),p=image.data
  for(let v=1;v<h-1;v++)for(let u=1;u<w-1;u++){
    const i=v*w+u,z=field[i]
    if(z<.8)continue
    const dx=field[i+1]-field[i-1],dy=field[i+w]-field[i-w]
    const diffuse=(3+dx+dy*.35)/Math.sqrt(10+dx*dx+dy*dy)
    const occ=clamp(.59+(4*z-field[i+1]-field[i-1]-field[i-w]-field[i+w])*.063)
    const light=clamp(.33+.33*diffuse+.4*occ-.31*cracks[i]+n(u*.17,v*.23)*.36)
    const face=21+light*(61+clamp(z*.056)*85)
    const snowpack=snow?clamp(6.8-Math.abs(dx)-Math.abs(dy)-6*cracks[i]+n(u*.12,v*.12)*4)*clamp(z*.09):0
    const top=Math.floor(51+v*.46-z),base=51+v*.46
    for(let y=Math.max(0,top);y<base;y++){
      const q=(y*w+u)*4,depth=y-top
      const vein=depth?clamp(.61+.28*n(u*.27+y*.11,y*.48)+.33*r()):1
      const shade=face*vein*(1-.19*clamp(depth*.18))+(r()-.5)*21
      const ice=snowpack*clamp(1.52-depth*.71)
      p[q]=mix(shade*stoneColor[0],183+light*35,ice)
      p[q+1]=mix(shade*stoneColor[1],197+light*34,ice)
      p[q+2]=mix(shade*stoneColor[2],212+light*32,ice)
      p[q+3]=255
    }
  }
  mask.putImageData(image,0,0)
  oval(g,'#171a1c43',13,1,38,12)
  oval(g,'#17171977',2,-1,35,12)
  g.drawImage(mask.canvas,-44,-66)
  mask.canvas.width=1
  const colors=snow?['#252a31','#454a51','#848d93','#e6e7e5']:['#1f2625','#42423c','#767666','#a49a7e']
  for(let i=0;i<28;i++)stone(g,r,(r()-.5)*64,8+r()*7,1+r()*3.5,1+r()*3.7,colors)
}
function ore(g,r,j) {
  const dark=['#372612','#5a3913','#956637','#b79c62']
  const ore=['#59340b','#b27314','#edaa1e','#fbd451']
  oval(g,'#37281282',3,0,31,12)
  for(let i=0;i<7;i++) {
    const x=((i%3)-1)*13+r()*7,y=-3+i*1.7,h=10+r()*8
    stone(g,r,x,y,9+r()*6,h,i%2?dark:ore)
    for(let n=0;n<8;n++){
      const u=x+(r()-.57)*17,v=y-r()*h*.84
      line(g,n%3?'#e09b0e':'#ffec8a',1+r()*1.6,u,v,u-r()*6,v+r()*3)
    }
  }
  for(let i=0;i<29;i++) {
    const x=(r()-.5)*54,y=(i/29-.5)*16
    stone(g,r,x,y,2+r()*5,3+r()*5,i%4===0?dark:ore)
  }
  for(let k=0;k<32;k++){
    const x=(r()-.5)*45,y=r()*14-4
    line(g,k%2?'#ffe778':'#e1a024',.8+r()*2,x,y,x+r()*2.8,y-r()*2.3)
  }
}

// Prismatic faces, dark host rock, and pin-point highlights keep valuable
// crystal fields distinct even at the smallest phone zoom.
function gems(g,r,j) {
  const rock=['#252a4a','#383555','#70619a','#b5b1dc']
  const colors=[
    ['#143a81','#116ccc','#35daff','#dbfcff'],
    ['#164750','#00a583','#58ffc0','#e1ffef'],
    ['#70255b','#dc317e','#ff7dd8','#fff3fb'],
    ['#3b258f','#823bd8','#c69aff','#f8f7ff'],
    ['#862f2f','#e34449','#ff8981','#fff2c4']
  ]
  oval(g,'#25234380',1,0,29,12)
  for(let i=0;i<16;i++)
    stone(g,r,(r()-.5)*46,(r()-.5)*16,4+r()*4,5+r()*5,rock)
  for(let i=0;i<11;i++) {
    const x=i<3 ? (i-1)*14+r()*6 : (i%2?1:-1)*(5+r()*15)
    const y=i*1.7-7,w=r()*3.9+3,h=(16-i)*.87+6*r(),tilt=x*.36
    const p=colors[(i+j)%colors.length],b=y-h
    const a=x+tilt
    polygon(g,p[0],[x-w,y,a-w,b+5,a,b-3,a+w,b+5,x+w,y,x,y+2])
    polygon(g,p[2],[x-w,y-1,a-w,b+5,a,b+7,x,y])
    polygon(g,p[1],[x,y,a,b+7,a+w,b+5,x+w,y-1])
    polygon(g,p[3],[a-w,b+5,a,b-3,a,b+7])
    polygon(g,p[2],[a,b-3,a+w,b+5,a,b+7])
    line(g,'#fff8ffb0',1,a,b+7,x,y)
  }
  for(let i=0;i<6;i++)
    stone(g,r,(r()-.5)*40,7+r()*3,2+r()*3,3+r()*4,colors[(i+j)%5])
}

function drill(g) {
  const paint='#ffc34b',shade='#b66713'
  const iron='#202833',steel='#77858d',light='#c3c9bb'
  const pad=(y,w,h,top,left,right)=>{
    const a=w*.44
    polygon(g,left,[-w,y,-w,y+h,0,y+a+h,0,y+a])
    polygon(g,right,[0,y+a,0,y+a+h,w,y+h,w,y])
    polygon(g,top,[-w,y,0,y-a,w,y,0,y+a])
    line(g,'#fff6d577',1,-w,y,0,y+a)
    line(g,'#12141b9c',1,0,y+a,w,y)
  }
  oval(g,'#251e2494',0,0,30,13)
  polygon(g,'#241d2553',[0,0,15,-9,81,5,61,14])
  pad(-6,27,7,steel,'#454c51',iron)
  pad(-8,23,3,'#414850','#96998f','#4c5353')
  oval(g,iron,0,-9,17,7)
  for(let i=0;i<12;i++){
    const t=i*tau/12
    oval(g,light,Math.cos(t)*21,-7+Math.sin(t)*8,1.3,.8)
  }
  // Hydraulic feet, raised drive head and a steel tube wrapped in braces.
  for(const s of [-1,1]){
    line(g,iron,8,s*19,-5,s*7,-36)
    line(g,shade,4,s*19,-5,s*7,-36)
    line(g,paint,1.5,s*19-2,-6,s*7-2,-36)
    oval(g,iron,s*18,-6,5,2.5)
    oval(g,steel,s*18,-7,3.5,1.6)
  }
  const metal=g.createLinearGradient(-9,0,9,0)
  const stops=[iron,steel,light,steel,'#41474d',iron]
  stops.forEach((c,i)=>metal.addColorStop(i/5,c))
  g.fillStyle=metal
  g.fillRect(-9,-64,18,55)
  oval(g,metal,0,-9,9,3)
  for(let n=0;n<3;n++){
    const y=-14-n*12
    line(g,iron,3,-9,y,9,y-7)
    line(g,light,1.5,-9,y-1,9,y-8)
    line(g,'#252933aa',1,-9,y-7,9,y)
  }
  for(const y of [-44,-55]){
    pad(y,13,4,steel,paint,shade)
    for(let i=0;i<3;i++)line(g,iron,2,-11+4*i,y+1.5+1.7*i,-10+4*i,y+5+1.7*i)
  }
  pad(-65,14,6,light,'#52565a',iron)
  pad(-67,11,2,iron,paint,shade)
  for(const s of [-1,1]){
    g.fillStyle=iron; g.fillRect(s*11-1,-62,2,21)
    g.fillStyle=paint;g.fillRect(s*11-1,-61,1,12)
  }
  oval(g,'#040f1b',0,-68,7,3)
  oval(g,paint,0,-69,5,2.2)
  polygon(g,iron,[-5,-26,0,-29,5,-26,5,-13,0,-10,-5,-13])
  for(let i=0;i<3;i++){
    const y=-23+i*4
    line(g,paint,1.8,-3,y,0,y+1.5)
    line(g,paint,1.8,3,y,0,y+1.5)
  }
}

// Abandoned roadside stores. Their low silhouettes leave space for vehicles.
function supply(g,r,j) {
  const crate=(x,y,h)=>{
    oval(g,'#2a221955',x+3,y,15,5)
    polygon(g,'#604327',[x-10,y-5,x,y,x,y-h,x-10,y-h-5])
    polygon(g,'#473220',[x+10,y-5,x,y,x,y-h,x+10,y-h-5])
    polygon(g,'#b99556',[x,y-h,x+10,y-h-5,x,y-h-10,x-10,y-h-5])
    for(const s of [-1,1]) {
      for(const dx of [2,9]) line(g,'#977447',1,x+s*dx,y-dx/2,x+s*dx,y-h-dx/2)
      line(g,'#a37c49',1.5,x+s*2,y-2,x+s*9,y-h-4)
      line(g,'#e0b76c',1,x,y-h,x+s*10,y-h-5)
      line(g,'#835a35',1,x+s*4,y-h-2,x-s*6,y-h-7)
    }
  }
  crate(-11,0,9)
  crate(0,6,10)
  if(j%2) crate(11,1,8)
  for(let i=0;i<2;i++) {
    const x=i*9+9,y=j%2?-4:7
    oval(g,'#24232255',x+2,y,6,3)
    g.fillStyle='#4f5c60';g.fillRect(x-4,y-11,8,11)
    g.fillStyle='#262f31';g.fillRect(x+1,y-11,3,11)
    g.fillStyle='#b98035';g.fillRect(x-4,y-8,8,3)
    oval(g,'#a2a892',x,y-11,4,2)
  }
  // Sandbags abut the cache on the road shoulder.
  for(let row=0;row<2;row++)for(let i=0;i<4-row;i++){
    const x=-23+9*i+row*4.5,y=11-Math.abs(2.5-i-row*.5)*3-row*3.4
    oval(g,'#28211b',x,y,5.6,3.5)
    oval(g,'#7b6a48',x-.5,y-1,5.1,2.9)
    oval(g,'#a99671',x-1.3,y-1.9,4,1.6)
    line(g,'#514124',.8,x+1,y-2,x+2,y+1)
  }
}
// Fine fractured paving and a chipped shoulder pass. Cache this at the
// foliage resolution, where a 160-cell map still has single-pixel cracks.
function roadWear(g,p) {
  const random=seedRandom(p.i*379+p.u)
  const w=p.width
  g.save()
  g.translate(p.u,p.v)
  g.transform(40,20,-40,20,0,0)
  g.rotate(p.a)
  for(const dir of [-1,1]){
    const dy=dir*w*.44
    line(g,'#221e183f',.029,-.5,dy,.5,dy)
    const nx=dy+.037*dir
    line(g,'#e6d4b240',.02,-.5,nx,.5-random()*.2,nx)
    for(let i=0;i<13;i++) {
      const y=dy+dir*(random()-.2)*.16
      const a=random()-.5
      g.fillStyle=i%2?'#c9b79958':'#1e191969'
      g.fillRect(a,y,.024+random()*.045,.02+random()*.05)
    }
  }
  if(!p.desert&&random()<.59){
    let x=(random()-.5)*.65,y=-w*.42
    for(let i=0;i<14;i++){
      const a=x+(random()-.5)*.145,b=y+w*.06
      line(g,'#16181788',.026,x,y,a,b)
      if(i%3)line(g,'#c7c0a56e',.017,x+.025,y,a+.025,b)
      if(i===7)line(g,'#1a211e63',.023,a,b,a+.12,b-.08)
      x=a;y=b
    }
  }
  g.restore()
}
function marker(g,r,j){
  oval(g,'#27251e64',5,1,8,2.2)
  g.rotate(j?.12:-.04)
  polygon(g,'#211f1c',[-2,0,-2,-12,0,-13,2,-12,2,0,0,1])
  polygon(g,'#b1a78d',[-1.9,0,-1.9,-12,0,-11,0,.7])
  polygon(g,'#645d4c',[0,0,0,-11,1.9,-12,1.9,0])
  g.fillStyle='#282924';g.fillRect(-2,-10,4,4)
  g.fillStyle=j?'#ffb45b':'#ebdbad';g.fillRect(-1.6,-9.5,2.7,1.8)
  g.fillStyle='#dfd4af';g.fillRect(-2,-12,3,1)
}
function sign(g,r,j) {
  const s=j%2?1:-1
  oval(g,'#1f271959',3,1,9,2.5)
  line(g,'#47351e',3,0,0,0,-23)
  line(g,'#ac8962',1.25,-1,0,-1,-23)
  polygon(g,'#36362e',[-10*s,-21,6*s,-22,12*s,-17,6*s,-12,-10*s,-12])
  polygon(g,'#e9b14e',[-9*s,-20,6*s,-21,10*s,-17,6*s,-13,-9*s,-13])
  line(g,'#27271c',1.5,-6*s,-17,5*s,-17)
  polygon(g,'#27271c',[2*s,-20,7*s,-17,2*s,-14])
}
// Ground details are painted once into the same LRU tiles as foliage.
// Fine blades, pea gravel and a litter of broken twigs survive zooming
// in on a large map without allocating a larger base texture.
function floorPatch(g,r,j,desert,snow) {
  const soil=j<4
  if(soil){
    g.save()
    g.scale(1,.46)
    const shade=g.createRadialGradient(1,0,3,4,0,47)
    shade.addColorStop(0,snow?'#19273794':desert?'#521f115c':'#11191494')
    shade.addColorStop(.55,snow?'#24333b41':'#29201155')
    shade.addColorStop(1,'#1b221e00')
    oval(g,shade,4,0,47,47)
    g.restore()
  }
  const shadow=desert?'#4624127f':snow?'#2738446b':'#18190e84'
  const light=desert?'#d1a36a70':snow?'#d4e0e56e':'#bead7060'
  for(let i=0;i<78;i++){
    const x=(r()-r())*43,y=(r()-r())*18
    const l=.65+r()*2.9,d=r()*1.6
    if(soil&&i%9===0){
      const end=x+6+r()*7
      line(g,shadow,1.3,x,y,end,y+d*3-4)
      line(g,light,.7,x,y-1,end,y+d*3-5)
    }else{
      g.fillStyle=shadow
      g.fillRect(x,y,l,d)
      g.fillStyle=light
      g.fillRect(x-.85,y-.87,l*.72,.98)
    }
  }
}
function grass(g,r,j,desert=false,snow=false) {
  for(let i=0;i<50;i++) {
    const x=(r()-r())*35,y=(r()-r())*19
    const h=2+r()*(snow?3:7)
    const c=desert?'#493a2ea1':j%3 ? '#3039269f' : '#4a472998'
    polygon(g,c,[x-2,y,x-3,y-h*.6,x-1,y-1,x+1,y-h,x+1,y-1,x+3,y-h*.54,x+2,y])
    line(g,desert?'#edc08a61':snow?'#d8dada94':'#b9bd806f',1,x,y,x-.6,y-h)
    if(j%3===0&&r()<.25){
      const a=x+r()*4,b=y-h*1.7
      line(g,'#463923ab',1.3,x,y,a,b)
      line(g,desert?'#bd8b4f':snow?'#ac9265':'#bdaf70',1.45,a,b,a+1,b-3)
    }
    if(j%4===0 && i%5===0) {
      g.fillStyle=i%2?'#9d865a':'#b0ab7f'
      g.fillRect(x,y-h,2.3,1.8)
    }
  }
}

function palm(g,r,j) {
  const h=40+r()*33,lean=(r()-.5)*28
  const trunk=q=>[q*lean+4*Math.sin(q*3.14),-q*h]
  oval(g,'#162e2344',1,1,13,4)
  line(g,'#12291e47',4,0,0,h*.67,7)
  for(let i=0;i<8;i++) {
    const a=i*tau/8
    polygon(g,'#1634273c',[h*.67,7,h*.67+12*Math.cos(a-.48),7+5*Math.sin(a-.48),h*.67+26*Math.cos(a),7+9*Math.sin(a),h*.67+13*Math.cos(a+.22),7+6*Math.sin(a+.22)])
  }
  for(let i=0;i<12;i++){
    const q=i/12,[x,y]=trunk(q),[u,v]=trunk(q+1/12)
    line(g,'#281d18',6.8-q*2,x,y,u,v)
    line(g,'#503d26',4.5-q*2,x-1,y,u-1,v)
    line(g,i%3===0?'#a29168':'#78664a',1.95,x-1,y-1.2,u-1,v)
  }
  g.translate(lean,-h)
  const palette=j%2 ? ['#132b20','#253e2a','#456038','#849248'] : ['#0d2e28','#1c4a34','#3b624a','#5e7a40']
  // Each tapered frond curves down from the crown and splits along a midrib.
  for(const tier of [-1,1]) for(const dir of [-1,1]) for(let i=0;i<2;i++) {
    const x=(i===0?23+r()*15:4+r()*21)*dir
    const y=(i===0?7:17)*tier+5+r()*14,bend=4+r()*11
    const node=(q,width=0)=>{
      const dy=y-bend*4*(1-2*q),d=Math.hypot(x,dy)
      return [x*q-width*dy/d, q*y-bend*4*q*(1-q)+width*x/d]
    }
    for(const s of [-1,1]) {
      const tone=s*dir===1 ? (tier===1?0:1) : (tier===1?2:3)
      const edge=[]
      for(let k=0;k<9;k++) {
        const q=k/9, w=s*(4+r()*2)*Math.sin(q*2.8+.16)
        edge.push(...node(q,w*.41),...node(q+.09,w))
      }
      edge.push(...node(1))
      for(let k=9;k>=0;k--) edge.push(...node(k/9,-s*.42))
      polygon(g,palette[tone],edge)
    }
    for(let k=0;k<18;k++){
      const q=k/18,w=Math.sin(q*2.8+.16)
      for(const s of [-1,1]){
        const a=node(q,s*w*1.1),b=node(q+.16,s*w*(4.7+r()*3.5))
        b[1]+=w*4
        line(g,s*dir>0?'#0d201cc9':'#97a85698',.94,...a,...b)
      }
      line(g,'#99a16d',.81,...node(q),...node(q+1/18))
    }
  }
  for(let k=0;k<3;k++) oval(g,k%2?'#b97928':'#785028',k*3-3,k%2?4:2,2.3,2.7)
}
function fanPlant(g,r,j,arid=false) {
  const colors=arid ? ['#433324','#64522e','#8e7443','#af9764'] :
    ['#1b2c1f','#394528','#586539','#84884b']
  oval(g,'#24301855',3,1,13,5)
  for(let k=0;k<16;k++) {
    const x=(r()-.5)*31,y=-4-r()*18,w=arid?2:4
    polygon(g,colors[k%2],[0,2,x*.56-w,y*.6,x,y,x*.6+w,y*.52])
    polygon(g,colors[2+k%2],[0,2,x*.56-w,y*.6,x,y])
  }
  if(j%3===1) for(let k=0;k<3;k++) {
    const x=-4+k*4,y=-16-k%2*4
    line(g,colors[0],1,0,1,x,y)
    oval(g,arid?'#b98848':'#b2471f',x,y,2.3,2.6)
    oval(g,'#ddbf7a',x-1,y-1,1.3,1.1)
  }
}
function cactus(g,r,j) {
  const h=32+r()*24
  oval(g,'#462d215e',h*.25,3,h*.49,5)
  const colors=j%2 ? ['#282d1d','#444728','#535c31','#868147'] : ['#273024','#3b4731','#515c39','#838556']
  g.lineCap='round'
  const arm=(x,y,a,b,d)=>{
    for(let i=0;i<4;i++) {
      const w=d*(1-i*.24)
      line(g,colors[i],w,x-i*.56,y,a-i*.52,b)
    }
    for(let k=0;k<8;k++){
      const t=r(),u=mix(x,a,t)-d*.28,v=mix(y,b,t)
      line(g,'#ccb98e91',.7,u,v,u+r()-.5,v-1-r()*2)
    }
  }
  for(let k=0;k<3;k++){
    const dir=k%2?1:-1,root=k===0?0:dir*(6+r()*8)
    const height=h*(k===0?1:.33+r()*.36)
    const cx=root+(r()-.5)*7
    arm(root,1,cx,-height,5+r()*2.8)
    if(k===0 || r()>.56) {
      const x=cx+dir*(6+r()*7),y=-height*(.33+r()*.27)
      arm((root+cx)/2,y,x,y-r()*6,5)
      arm(x,y-2,x+dir*r()*4,y-height*.32,4+r()*2)
    }
  }
  for(let k=0;k<8;k++)stone(g,r,(r()-.5)*32,3+r()*4,2+r()*4,3+r()*5,['#483528','#725033','#856044','#b58d5b'])
}
function mesa(g,r,j) {
  const h=24+r()*35, wind=(r()-.5)*16
  const p=j%3===1 ? ['#39291f','#66412b','#945e3e','#b38458'] :
    j%3===0 ? ['#352a25','#594434','#855d43','#aa8059'] : ['#3a2722','#613d32','#83503a','#b57950']
  oval(g,'#5e33265e',15,3,39,12)
  // Layered broken sandstone ledges. Adjacent columns vary in angle and
  // height, with exposed cap rock, vertical fissures and a scree apron.
  const edge=[[-1,0],[-.73,-.65],[.33,-.75],[.94,-.4],[1,.28],[.66,.81],[-.32,.96],[-.88,.57]]
    .map(([x,y])=>[x+r()*.34-.17,y+r()*.36-.18,r()*.32-.14])
  const wear=j%3===1?.24:j%3===2?-.13:0
  const slope=(r()-.5)*h*.46
  const rim=(q,scale)=>edge.map(([x,y,offset])=>[
    x*36*(scale-q*wear)+q*wind+(r()-.5)*3,
    y*11*scale-h*q*(1+offset)+q*x*slope+r()*1.8-.9])
  let base=rim(0,1.08)
  for(const [q,scale,shade] of [[.14,1,.78],[.23,.8,1],[.34,.84,1.14],[.53,.74,.9],[.65,.76,1.12],[.71,.72,.84],[.81,.59,.92],[.86,.61,1.2],[.99,.56,1]]) {
    const top=rim(q,scale)
    for(let i=3;i<8;i++) {
      const b=(i+1)%8
      const pts=[...base[i],...base[b],...top[b],...top[i]]
      polygon(g,[p[0],'#49382d',p[1],p[2],'#775635'][i-3],pts)
      if(shade!==1) polygon(g,shade>1?'#dcb48245':'#21191759',pts)
      line(g,'#dfac7296',1,...top[i],...top[b])
      for(let k=0;k<14;k++){
        const a=r(),u=mix(top[i][0],top[b][0],a),v=mix(top[i][1],top[b][1],a)
        const x=mix(base[i][0],base[b][0],a),y=mix(base[i][1],base[b][1],a)
        line(g,k%2?'#231f1c49':'#e4b88839',.8+r()*.7,u,v,x,y)
        if(k%3===2)line(g,'#261d1796',.84,u,v,u-1.7,v+1+r()*4)
      }
    }
    base=top
  }
  polygon(g,p[3],base.flat())
  for(let i=0;i<35;i++){
    const f=r(),[x,y]=base[i%8],a=mix(wind,x,f),b=mix(-h,y,f)
    line(g,i%2?'#3e221784':'#f8db9c7b',1,a,b,a+2+r()*3,b-.5)
  }
  if(j%2)stone(g,r,wind,-h,8+r()*5,6+r()*8,p)
  else stone(g,r,wind-5,-h,9+r()*4,5+r()*5,p)
  stone(g,r,17,6,10+r()*5,h*.32,p)
  stone(g,r,-18,8,8+r()*4,h*.28,p)
  if(j%2===0) stone(g,r,-5,7,7+r()*8,h*.46,p)
  for(let k=0;k<9;k++) stone(g,r,(r()-.5)*55,8+r()*5,2+r()*3,2+r()*5,p)
}

function shale(g,r,j) {
  const palette=['#39291f','#66412b','#945e3e','#b38458']
  oval(g,'#5a322446',4,0,29,10)
  for(let k=0;k<6;k++) stone(g,r,(r()-.5)*37,2*k-6,6+r()*10,5+r()*12,palette)
}

// Unmarked wrecks sit on solid cells only. Bent track plates, fractured
// hatches and burnt optics distinguish the hulls from playable units.
function wreck(g,r,j){
  const soot=g.createRadialGradient(0,0,4,0,0,40)
  soot.addColorStop(0,'#121414c9');soot.addColorStop(1,'#171b1b00')
  oval(g,soot,2,-2,39,16)
  polygon(g,'#1413176a',[-21,-4,7,-16,50,2,29,11,0,14])
  if(j%2)g.scale(-1,1)
  for(let k=0;k<36;k++){
    const x=(r()-.5)*64,y=(r()-.5)*25
    const d=3+5*r()
    line(g,'#261e19',1+r()*3,x,y,x+d,y-d*.3)
    line(g,'#75523b',1,x,y-1,x+d,y-d*.3-1)
  }
  for(const s of [-1,1]){
    const x=s*7,y=s*4
    polygon(g,'#211f1c',[x-21,y-2,x-16,y+4,x+22,y-8,x+18,y-18])
    for(let n=0;n<7;n++){
      const a=x-15+5.2*n,b=y-1.55*n
      oval(g,'#0d1316',a,b,3.8,4.3)
      oval(g,n===1||n===4?'#673e28':'#483b32',a,b-1,2.9,3)
      oval(g,'#191e1e',a+.4,b-.5,1.8,1.8)
    }
    for(let i=0;i<13;i++){
      if(i===j+3||i===11)continue
      const a=x-18+i*3,b=y-7-.91*i
      line(g,'#171a19',2.7,a,b-1,a+3,b+2)
      line(g,'#79583a',1,a,b-1,a+2,b+1)
    }
  }
  polygon(g,'#362c28',[-23,-9,10,-20,24,-15,22,-13,-11,-2])
  polygon(g,'#614332',[-23,-10,10,-21,24,-16,-11,-5])
  polygon(g,'#2c2623',[-18,-11,13,-19,20,-16,-11,-7])
  for(let n=0;n<6;n++)line(g,'#946745',1,-14+2*n,-12-.55*n,-9+2*n,-9-.55*n)
  // Open turret ring, dislocated main gun and bent radio aerial.
  oval(g,'#151919',6,-15,12,6)
  oval(g,'#624331',6,-17,12,5)
  oval(g,'#111618',6,-17,9,3.8)
  line(g,'#1b1b1b',4,-1,-14,-31,-4)
  line(g,'#925532',1.5,-1,-15,-31,-5)
  line(g,'#1c1e21',5,-30,-4,-36,-4)
  line(g,'#262325',1.2,16,-17,24,-29)
  line(g,'#262325',1,24,-29,31,-32)
  polygon(g,'#302a26',[11,-18,15,-27,22,-24,17,-16])
  line(g,'#945e3f',1,15,-27,22,-24)
  for(let i=0;i<16;i++){
    const x=r()*14-2,y=-17+r()*4
    line(g,i%3?'#d949118c':'#ffb323ac',1,x,y,x+2,y+r())
  }
}

// Chipped concrete with exposed steel reinforcing bars.
function pillbox(g,r,j){
  if(j%2)g.scale(-1,1)
  polygon(g,'#181b1c8c',[-31,-7,1,-19,54,-4,26,12,-16,11])
  for(let i=0;i<30;i++){
    const x=(r()-.5)*58,y=(r()-.5)*19
    stone(g,r,x,y,3+r()*5,3+r()*5,['#2a2b28','#57504a','#7d7462','#948a72'])
  }
  const wall=(x,y,w,s,base,tone)=>{
    const ridge=[0,r()*.23,.55,r()*.6,.37,.68,.72,.44,.14].map(n=>(1-n)*base)
    for(let i=0;i<8;i++){
      const u=x+i*w/8,v=y+s*i*w/16,a=u+w/8,b=v+s*w/16
      const p=v-ridge[i],q=b-ridge[i+1]
      polygon(g,tone,[u,v,u,p,a,q,a,b])
      polygon(g,'#938d7a',[u,p,u-3*s,p-2,a-3*s,q-2,a,q])
      if(i%2){
        line(g,'#2f211b',.95,u,p,u-1,p-4-r()*6)
        line(g,'#4d3931',.8,u+2,p,u+4,p-4)
      }
      for(let k=0;k<11;k++){
        const f=r(),m=mix(u,a,f),n=mix(p,q,f)
        line(g,k%2?'#1d1b1a5f':'#bcb59246',.9,m,n+1,m,n+2+r()*5)
      }
    }
  }
  wall(-27,-5,25,-1,23,'#534c42')
  wall(-2,-17.5,28,1,20,'#383835')
  wall(-25,-3,24,1,12,'#6b6659')
  wall(-1,9,26,-1,9,'#35352e')
  for(let i=0;i<22;i++) {
    const x=(r()-.5)*56,y=10-Math.abs(x*.34)+r()*5
    stone(g,r,x,y,2+r()*6,2+r()*5,['#292827','#54534a','#797263','#a59d8a'])
  }
}

function emberSmoke(g,r,j){
  for(let i=0;i<28;i++){
    const x=(r()-.5)*39,y=-29+r()*39,rad=r()*14+8
    const smoke=g.createRadialGradient(x,y,0,x,y,rad)
    smoke.addColorStop(0,j?'#10181c67':'#32343356')
    smoke.addColorStop(1,'#23242400')
    oval(g,smoke,x,y,rad,rad*.94)
  }
}

let atlas,atlasKey
function scenery(seed) {
  const key=[6,9,13].includes(seed)?6:seed===5||seed===10?2:seed===7||seed===8||seed===11?4:seed===12?3:[2,3,4].includes(seed)?seed:1
  if(atlas && key===atlasKey) return atlas
  atlasKey=key
  const rand=seedRandom(91)
  const variants=(n,draw)=>Array.from({length:n},(_,i)=>sprite(draw,rand,i))
  const islands=key===2, desert=key===3, snow=key===6
  atlas={
    pine:variants(12,islands?palm:desert?cactus:(g,r,j)=>needle(g,r,j,snow)),
    tree:variants(10,desert?cactus:snow?snag:leaves),snag:variants(7,snag),
    bush:variants(12,(g,r,j)=>key===1||key===4||snow?leaves(g,r,j,true,snow):fanPlant(g,r,j,desert)),
    post:variants(2,marker),soil:variants(10,(g,r,j)=>floorPatch(g,r,j,desert,snow)),
    grass:variants(10,(g,r,j)=>grass(g,r,j,desert,snow)), sign:variants(2,sign), supply:variants(2,supply),
    rock:variants(desert?22:15,desert?mesa:(g,r,j)=>rocks(g,r,j,snow)),ore:variants(10,ore),
    wreck:variants(6,wreck),ruin:variants(6,pillbox),smoke:variants(2,emberSmoke),
    shale:desert?variants(8,shale):null,
    gem:variants(10,gems),drill:variants(1,drill)
  }
  return atlas
}

export class Terrain {
  constructor(seed=1) {
    const N=sizeFor(seed),span=N*40
    this.size=N
    this.span=span
    const map=createMap(seed),rand=seedRandom(seed)
    this.map=map
    const theme=campaignMap(seed)?.theme??seed
    const routes=roadsFor(seed), islands=theme===2||theme===5||theme===10, desert=theme===3||theme===12
    const industrial=theme===4||theme===7||theme===8||theme===11
    const {base,scorch,paths}=ground(map,rand,seed,routes)
    this.base=base
    this.scorch=scorch
    this.props=[]
    this.trees=[]
    this.reflectors=[]
    const scatter=seedRandom(seed*59+27)
    const undergrowth=[]
    this.streams=new Waterways(map,N,seed,theme)
    this.fires=[]
    this.bridges=[]
    this.pillars=createOrePillars(seed)
    this.occupied=new Uint8Array(N*N)
    this.atlas=scenery(theme)
    const add=(type,x,y,scale)=>{
      if(x<.1||y<.1||x>N-.1||y>N-.1) return
      if(wet(map[Math.floor(x)+N*Math.floor(y)])) return
      const images=desert && type==='rock' && scale<.5 ? this.atlas.shale : this.atlas[type]
      const [u,v]=at(x,y)
      const image=images[Math.floor(rand()*images.length)]
      if(type==='grass' && Math.min(x,y,N-x,N-y)<.65) return
      const i=Math.floor(x)+N*Math.floor(y)
      const item={i,u,v,scale,image}
      // Only exposed trees sway. Interior trees stay in their cached tiles,
      // including their shadows and any foreground wreckage.
      if((type==='pine'||type==='tree')&&!desert&&scale>.79&&
          ![i+1,i+N,i+1+N].some(k=>map[k]==='rock'||map[k]==='forest')){
        this.trees.push(item)
      }else this.props.push(item)
    }
    // An island can split one road into several spans. Only paint and clip
    // the wet portions, preserving any beaches and landing zones in between.
    for(const {key,cx,top,bottom} of bridgeSpans(seed)){
      const len=bottom-top+1.3,k=Math.ceil(40*len)
      const bg=surface(k+120,Math.ceil(k/2)+123)
      bg.translate(k+55,65)
      bridge(bg,0,0,len,seed)
      finishBridge(bg,len,seed,key)
      const [u,v]=at(cx,top-.65)
      this.bridges.push({key,u:u-k-55,v:v-65,image:bg.canvas,deckX:u,deckY:v,len})
    }
    const crash=15+(N-24)*N,ruin=16+(N-25)*N
    for(let y=0;y<N;y++) for(let x=0;x<N;x++) {
      const i=y*N+x, t=map[i]
      const solid=t==='rock'||t==='forest'
      if(Math.min(x,y,N-1-x,N-1-y)>0&&(solid||t==='grass'&&scatter()<.29)){
        const [u,v]=at(x+.5,y+.5)
        const variant=solid?Math.floor(scatter()*4):4+Math.floor(scatter()*6)
        undergrowth.push({i,u,v,scale:.8+scatter()*.44,image:this.atlas.soil[variant]})
      }
      if(t==='rock'&&[106,109,111,116].includes(seed)&&rand()<.56){
        add('ruin',x+.5,y+.5,.86+.25*rand())
      } else if((t==='forest'||t==='rock') &&
          (i===crash||N*N-1-i===crash ||
           ([i-1,i+1,i-N,i+N].some(n=>map[n]==='road') && rand()<.31) ||
           rand()<(industrial?.082:.044))){
        const main=i===crash||N*N-1-i===crash
        const type=main || (i!==ruin&&N*N-1-i!==ruin&&rand()<.48)?'wreck':'ruin'
        add(type,x+.5,y+.5,.89+.18*rand())
        if(type==='wreck'){
          const [u,v]=at(x+.5,y+.5)
          this.fires.push({i,u,v,phase:rand()*6})
        }
      } else if(t==='forest') {
        // Solid trunk at the centre of the blocked cell. A second trunk is
        // confined to the same footprint, never overhanging a clear road.
        const group=rand()<(industrial?.46:.21)?'snag':rand()<(islands?.86:theme===6||theme===9||theme===13?.96:.68)?'pine':'tree'
        add(group,x+.5,y+.5,.82+rand()*.33)
        if(!desert && group!=='snag' && rand()<.59) {
          const shift=rand()<.5?.19:-.19
          add(group,x+.5+shift,y+.5-shift,.52+rand()*.26)
        }
        add('bush',x+rand(),y+rand(),.38+rand()*.36)
      } else if(t==='rock') {
        if(desert) add('rock',x+.35+.3*rand(),y+.33+.34*rand(),.74+rand()*.55)
        else add('rock',x+.48,y+.5,.81+rand()*.4)
        if(rand()<.8) add('bush',x+rand(),y+rand(),.48+rand()*.37)
      } else if(desert && t==='sand') {
        const n=rand()
        if(n<.1) add('rock',x+rand(),y+rand(),.11+rand()*.14)
        else if(n<.14) add('bush',x+rand(),y+rand(),.28+rand()*.47)
      } else if(t==='sand') {
        if(rand()<.28) add('rock',x+rand(),y+rand(),.15+rand()*.2)
        if(rand()<.14) add('bush',x+rand(),y+rand(),.3+rand()*.41)
      } else if(t==='grass') {
        const n=rand()
        if(n<.075) add('bush',x+rand(),y+rand(),.3+rand()*.47)
        else if(n<.107) add('rock',x+rand(),y+rand(),.14+rand()*.18)
        else if(n<.14) add('grass',x+rand(),y+rand(),.5+rand()*.36)
      }
    }
    for(let i=0;i<N*N;i++) if(map[i]==='grass' && rand()<(desert?.035:.23)) {
      add('grass',i%N+rand(),Math.floor(i/N)+rand(),.5+rand()*.55)
    }
    for(const [x,y,kind] of [
      [5.3,54.7,'supply'],[12.25,52.4,'supply'],[21,60,'supply'],[15.95,58.6,'supply'],
      [16.8,49.8,'sign'],[12.45,43.6,'sign'],[21.8,62.55,'sign'],[4.9,56,'sign'],
      [34.1,42.2,'sign'],[12.55,19.55,'supply'],[36.9,41.4,'supply']
    ]) {
      const shift=N-72
      const a=x+(x>=34?shift/2:0),b=y+(x>=34?shift/2:y>40?shift:0)
      add(kind,a,b,1)
      add(kind,N-a,N-b,1)
    }
    // Broken concrete road markers alternate along the actual road axes.
    // Keep junctions, bridge approaches and open water completely clear.
    for(const [x,y,a,len,width] of paths){
      const dx=Math.cos(a),dy=Math.sin(a)
      const r=seedRandom(x*731+y*193)
      for(let d=.5;d<len;d++){
        const px=x+d*dx,py=y+d*dy
        const i=Math.floor(px)+Math.floor(py)*N
        if(map[i]!=='road')continue
        const [u,v]=at(px,py)
        undergrowth.push({u,v,i,a,width,desert,scale:1.6})
      }
      for(let d=1.6;d<len-1.4;d+=2.6+r()*1.5){
        const px=x+d*dx,py=y+d*dy
        const k=Math.floor(px)+Math.floor(py)*N
        if(map[k]!=='road')continue
        for(const dir of [-1,1]){
          const off=dir*width*.6
          const sx=px+off*dy,sy=py-off*dx
          const i=Math.floor(sx)+Math.floor(sy)*N
          if(sx<.8||sx>N-.8||sy<.8||sy>N-.8||!['sand','grass','road'].includes(map[i]))continue
          if(r()<.35)continue
          const [u,v]=at(sx,sy)
          const image=this.atlas.post[dir>0?0:1]
          this.props.push({i,u,v,scale:1,image})
          this.reflectors.push({i,u,v})
        }
      }
    }
    this.props.sort((a,b)=>a.v-b.v)
    this.trees.sort((a,b)=>a.v-b.v)
    this.cells=[]
    this.chunks=new Map()
    this.tileArea=0
    this.occupancyNext=new Uint8Array(N*N)
    // Bins overlap by the actual sprite bounds. Two texels beyond each edge
    // let adjacent tiles share bilinear samples while the camera is moving.
    const cols=Math.ceil(2*span/tile),rows=Math.ceil(span/tile)
    const bin=p=>{
      const lo=Math.max(0,Math.floor((p.u-68*p.scale-4+span)/tile))
      const hi=Math.min(cols-1,Math.floor((p.u+92*p.scale+4+span)/tile))
      const top=Math.max(0,Math.floor((p.v-(p.image?106*p.scale:52)-4)/tile))
      const bottom=Math.min(rows-1,Math.floor((p.v+(p.image?18*p.scale:52)+4)/tile))
      for(let j=top;j<=bottom;j++)for(let i=lo;i<=hi;i++){
        const id=j*cols+i
        const cell=this.cells[id]??={u:i*tile-span,v:j*tile,props:[],id,revision:0}
        cell.props.push(p)
      }
    }
    // Preserve painter's order while visiting only intersecting chunks.
    undergrowth.forEach(bin)
    this.props.forEach(bin)
    this.cells=this.cells.filter(Boolean)
    this.props.length=0
  }

  sync(g){
    for(const b of this.bridges)b.hp=g.landmarks?.[b.key]??550
    if(this.landVersion===(g.landVersion||0))return
    this.landVersion=g.landVersion||0
    this.map=terrainMap(g)
    this.cleared=[]
    for(const [key,hp] of Object.entries(g.landmarks||{})){
      if(hp===0&&this.map[key]!=='water')this.cleared.push(+key)
    }
    for(const b of this.bridges)b.broken=g.landmarks?.[b.key]===0
  }

  // Flagships pass under the deck. Cut its projected silhouette out of
  // the ship layer, preserving any fog and infantry already on the bridge.
  clipUnderBridges(ctx,view){
    const span=this.span
    let hasDeck=false
    for(const {u,v,image,deckX:x,deckY:y,len,broken} of this.bridges){
      if(broken)continue
      if(view && (u>view.right||v>view.bottom||u+image.width<view.left||v+image.height<view.top))continue
      if(!hasDeck){
        ctx.beginPath()
        ctx.rect(-span-320,-320,span*2+640,span+640)
        hasDeck=true
      }
      const k=len*40
      ctx.moveTo(x-40,y-30)
      ctx.lineTo(x+40,y+10)
      ctx.lineTo(x+40,y+21)
      ctx.lineTo(x+40-k,y+21+k*.5)
      ctx.lineTo(x-40-k,y-30+k*.5)
      ctx.closePath()
    }
    if(hasDeck)ctx.clip('evenodd')
  }

  occupancy(entities){
    const N=this.size
    const next=this.occupancyNext,prev=this.occupied
    next.fill(0)
    for(const i of this.cleared||[])next[i]=1
    for(const e of entities){
      const def=DEFS[e.type]
      if(def?.kind!=='building'||e.hp===0)continue
      const s=def.size
      for(let j=0;j<s;j++){
        const row=e.x-s/2+N*(e.y-s/2+j)
        next.fill(1,row,row+s)
      }
    }
    for(let i=0;i<next.length;i++)if(next[i]!==prev[i]){
      for(const cell of this.cells)if(cell.props.some(p=>next[p.i]!==prev[p.i]))cell.revision++
      this.occupied=next
      this.occupancyNext=prev
      return
    }
  }

  foliage(cell,res,budget){
    const key=2*cell.id+res,size=tile*res+4
    let record=this.chunks.get(key)
    if(record)this.chunks.delete(key)
    else{
      let canvas
      while(this.tileArea+size*size>budget){
        const oldest=this.chunks.keys().next().value
        const stale=this.chunks.get(oldest).canvas
        this.chunks.delete(oldest)
        this.tileArea-=stale.width*stale.height
        if(!canvas&&stale.width===size)canvas=stale
        else stale.width=1
      }
      record={canvas:canvas||surface(size,size).canvas,revision:-1}
      this.tileArea+=size*size
    }
    this.chunks.set(key,record)
    if(record.revision!==cell.revision){
      const g=record.canvas.getContext('2d')
      g.setTransform(1,0,0,1,0,0)
      g.clearRect(0,0,size,size)
      g.setTransform(res,0,0,res,2-cell.u*res,2-cell.v*res)
      for(const p of cell.props)if(!this.occupied[p.i]){
        if(!p.image){if(res===1)roadWear(g,p);continue}
        const {u,v,image,scale}=p
        g.drawImage(image,u-68*scale,v-106*scale,160*scale,124*scale)
      }
      record.revision=cell.revision
    }
    return record.canvas
  }

  destroy(){
    this.streams.destroy()
    for(const stamp of this.scorch)stamp.width=1
    this.base.width=1
    for(const tile of this.chunks.values())tile.canvas.width=1
    for(const b of this.bridges){
      b.image.width=1
      if(b.ruin)b.ruin.width=1
    }
    this.chunks.clear()
  }

  draw(ctx,view,time=0,ores=[],entities=[],lowDetail=false,weather={}){
    if(weather.reduced)time=1
    const {left,top,right,bottom}=view, span=this.span
    const inside=(u,v,pad=12)=>u>=left-pad&&u<=right+pad&&v>=top-pad&&v<=bottom+pad
    ctx.save()
    ctx.fillStyle='#12272a'
    ctx.fillRect(left-1,top-1,right-left+2,bottom-top+2)
    if(Math.max(Math.abs(left),Math.abs(right))+2*Math.max(Math.abs(top-span/2),Math.abs(bottom-span/2))>span){
      ctx.beginPath()
      for(const s of [-1,1]){
        const start=Math.floor((top-Math.max(left*s,right*s)*.5)/40)*40
        const end=bottom-Math.min(left*s,right*s)*.5
        for(let i=start;i<end;i+=40){
          ctx.moveTo(left,i+left*s*.5)
          ctx.lineTo(right,i+right*s*.5)
        }
      }
      ctx.strokeStyle='#1e383d'
      ctx.lineWidth=1.25
      ctx.stroke()
      // Static props can overhang the outermost row of cells. The fog only
      // covers the map diamond, so outside this clip they would glow in shroud.
      ctx.beginPath()
      ctx.moveTo(0,0);ctx.lineTo(span,span/2);ctx.lineTo(0,span)
      ctx.lineTo(-span,span/2);ctx.closePath();ctx.clip()
    }
    ctx.imageSmoothingEnabled=true
    ctx.imageSmoothingQuality='low'
    const pixel=2*span/this.base.width
    const x0=Math.max(0,Math.floor((left+span)/pixel)-2),x1=Math.min(this.base.width,Math.ceil((right+span)/pixel)+2)
    const y0=Math.max(0,Math.floor(top/pixel)-2),y1=Math.min(this.base.height,Math.ceil(bottom/pixel)+2)
    if(x1>x0&&y1>y0)ctx.drawImage(this.base,x0,y0,x1-x0,y1-y0,x0*pixel-span,y0*pixel,(x1-x0)*pixel,(y1-y0)*pixel)
    this.streams.draw(ctx,view,time,lowDetail,weather)
    this.occupancy(entities)
    const {a:scale,e:ox,f:oy}=ctx.getTransform()
    // A stationary camera never reallocates a tile. Both detail levels share
    // a bounded LRU so quick pinch reversals can reuse the previous tiles.
    const coverage=(Math.ceil((right-left)/tile)+1)*(Math.ceil((bottom-top)/tile)+1)
    const res=coverage<=18&&scale>.65?1:.5
    const budget=Math.max(cacheLimit,Math.min(coverage,this.cells.length)*(tile*res+4)**2)
    for(const cell of this.cells){
      const {u,v}=cell
      if(u>right||v>bottom||u+tile<left||v+tile<top)continue
      const image=this.foliage(cell,res,budget)
      // Round destination edges to physical pixels, compensating the source
      // by the same fractional distance. This prevents hairline seams.
      const x=u*scale+ox,y=v*scale+oy,dx=Math.round(x),dy=Math.round(y)
      const w=(Math.round(x+tile*scale)-dx)/scale,h=(Math.round(y+tile*scale)-dy)/scale
      const du=(dx-x)/scale,dv=(dy-y)/scale
      ctx.drawImage(image,2+du*res,2+dv*res,w*res,h*res,u+du,v+dv,w,h)
    }
    if((weather.night>.08||weather.wet>.25)&&!lowDetail&&!weather.lean){
      const l=Math.min(1,(weather.night||0)+(weather.wet||0)*.25)
      for(const {i,u,v} of this.reflectors){
        if(this.occupied[i]||!inside(u,v))continue
        ctx.globalAlpha=.21*l
        oval(ctx,'#ffad44',u,v-8,5,4)
        ctx.globalAlpha=l
        ctx.fillStyle='#ffe497'
        ctx.fillRect(u-1.6,v-9.5,3,2)
      }
      ctx.globalAlpha=1
    }
    // A shear keeps the trunk rooted and the cast shadow almost still.
    // The same projected gust reaches neighbouring crowns in succession.
    const wind=weather.wind??.35
    const sway=!weather.reduced&&!weather.lean&&!lowDetail&&scale>.46
    for(const {i,u,v,image,scale:s} of this.trees){
      if(this.occupied[i]||!inside(u,v,124))continue
      const wave=sway?Math.sin(time*1.84-.013*u+.024*v)+.45*Math.sin(time*3.2+.07*u):0
      const shear=wave*(.009+.043*wind)
      if(shear)ctx.setTransform(scale,0,-scale*shear,scale,ox+v*scale*shear,oy)
      ctx.drawImage(image,u-68*s,v-106*s,160*s,124*s)
      if(shear)ctx.setTransform(scale,0,0,scale,ox,oy)
    }
    for(const b of this.bridges) {
      const {u,v,image}=b
      if(u>=right||v>=bottom||u+image.width<=left||v+image.height<=top)continue
      if(b.broken&&!b.ruin)b.ruin=wreckedDeck(b)
      ctx.drawImage(b.broken?b.ruin:image,u,v)
      this.streams.crossing(ctx,b,time,lowDetail,weather)
    }
    if(!lowDetail&&scale>.41){
      for(const {i,u,v,phase} of this.fires){
        if(this.occupied[i]||!inside(u,v,120))continue
        const ember=1+Math.sin(time*8+phase)+Math.cos(time*5+phase)*.46
        oval(ctx,'#d8481c85',u,v-15,5+ember,2.3+ember*.42)
        oval(ctx,'#ffb92f',u,v-16,2+ember*.5,1.23)
        for(let i=0;i<7;i++){
          const t=(time*.35+i/7+phase)%1
          const x=u+t*(12+phase*2+wind*23)+Math.sin(time*1.9+i)*4*t,y=v-17-t*73
          const s=.22+.9*t
          ctx.globalAlpha=.72*(1-t)
          ctx.drawImage(this.atlas.smoke[i%2],x-68*s,y-99*s,160*s,124*s)
        }
        ctx.globalAlpha=1
      }
    }
    for(const {x,y,amount,kind} of ores) {
      if(amount<=0) continue
      const [u,v]=at(x,y)
      if(!inside(u,v,45)) continue
      const k=Math.floor(x*73+y),s=.48+.52*clamp(amount/850)
      const images=kind==='gem'?this.atlas.gem:this.atlas.ore
      ctx.drawImage(images[k%10],u-68*s,v-106*s,160*s,124*s)
      const flash=Math.sin(time*2.9+k*8.1)
      if(flash>.84) {
        const h=1+(flash-.84)*27, a=u+Math.sin(k)*10,b=v-11*s
        ctx.fillStyle='#fffcd4e0'
        ctx.fillRect(a-.9,b-h,1.8,h*2)
        ctx.fillRect(a-h,b-.9,h*2,1.8)
      }
    }
    for(const {x,y} of this.pillars){
      const [u,v]=at(x,y)
      if(!inside(u,v,98))continue
      const c='#ffe861'
      ctx.drawImage(this.atlas.drill[0],u-68,v-106)
      const pulse=1+Math.cos(time*5+x+y)
      oval(ctx,'#ffc54855',u,v-71,7+3*pulse,5+3*pulse)
      oval(ctx,c,u,v-71,4,3)
      oval(ctx,'#ffffff',u-1,v-72,2,1.7)
      if(lowDetail)continue
      // A pulse of dust and shards accompanies the periodic replenishment.
      const phase=time%12
      if(phase<.78){
        const t=phase/.78
        for(let j=0;j<12;j++){
          const a=tau*j/12+x
          const p=u+Math.cos(a)*(6+33*t),q=v-69+69*t-4*t*(1-t)*(21+12*Math.sin(j))+Math.sin(a)*t*11
          oval(ctx,c,p,q,1.8,2.5)
        }
      }
    }
    ctx.restore()
  }
}
