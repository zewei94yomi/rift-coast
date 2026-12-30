import {reactor} from './phase-effects.js'

// Rift Coast. Orthographic miniatures are baked once per pose. One ground tile
// measures 40 model units on each side, projecting to an 80 × 40 diamond.
export const MINIATURES = ['hq','power','barracks','refinery','factory','turret','radar','airfield',
  'wall','rifle','rocket','scout','tank','harvester','arty','heli',
  'shipyard','lab','superweapon','flak','bunker','depot','mortar','heavy',
  'commando','mcv','assault','aa','fighter','cutter','destroyer','cruiser',
  'transport','submarine','carrier']
const TAU = Math.PI * 2
const SIZE = { phaseLab:3, beamTower:1, siegeGun:2, shipyard:3, lab:2, superweapon:3, flak:1, bunker:1, depot:2, relay: 1.5, hq: 4, refinery: 3, factory: 3, airfield: 3, power: 2, barracks: 2, radar: 2, turret: 1, wall: 1 }
const black = 0x121a1f, rubber = 0x292e31, dark = 0x414847, steel = 0x6a746f
const grey = 0x9da299, zinc = 0xbcbfae, ivory = 0xeee9d9, sand = 0xb7b199
const gold = 0xeba330, glass = 0x153c52, sky = 0x66e3ff, red = 0xff5028
const glow = 0x1000000
const sunX = -.68, sunY = .32

function tint(c, amount) {
  return (Math.min(255, (c >> 16 & 255) * amount) << 16)
    | (Math.min(255, (c >> 8 & 255) * amount) << 8)
    | (Math.min(255, (c & 255) * amount) | 0)
}
const project = (x,y,z) => [x-y, .5*(x+y)-z]

// Geometry in local coordinates. Rendering a depth map makes small details
// such as catwalks, wheels, window mullions and aerials occlude correctly.
class Model {
  faces = []
  fx = []
  ca = 1
  sa = 0
  turn(a) { this.ca = Math.cos(a); this.sa = Math.sin(a) }
  point(x,y,z) { return [x*this.ca-y*this.sa,x*this.sa+y*this.ca,z] }
  effect(kind, x, y, z, arg) { this.fx.push([kind,...project(...this.point(x,y,z)),arg]) }
  face(points, color) {
    this.faces.push([points, color])
  }
  // Rings run counterclockwise viewed from above.
  loft(a,b,c,top = c) {
    const n = a.length
    for (let i=0; i<n; i++) {
      const j=(i+1)%n
      this.face([a[i],a[j],b[j],b[i]],c)
    }
    if (top !== null) this.face(b,top)
  }
  box(x,y,z,w,d,h,c,cut=0,inset=0,top=c) {
    const ring = (a,b,k) => {
      const bevel = Math.min(cut,a*.95,b*.95)
      const pts = bevel ? [
        [a,b-bevel],[a-bevel,b],[-a+bevel,b],[-a,b-bevel],
        [-a,-b+bevel],[-a+bevel,-b],[a-bevel,-b],[a,-b+bevel]
      ] : [[a,b],[-a,b],[-a,-b],[a,-b]]
      return pts.map(([u,v])=>this.point(x+u,y+v,k))
    }
    this.loft(ring(w/2,d/2,z),ring(w/2-inset,d/2-inset,z+h),c,top)
  }
  drum(x,y,z,r,h,c,rt=r,top=c,n=16) {
    const ring = (rad,k) => Array.from({length:n},(_,i) => {
      const a=TAU*(i+.5)/n
      return this.point(x+rad*Math.cos(a),y+rad*Math.sin(a),k)
    })
    this.loft(ring(r,z),ring(rt,z+h),c,top)
  }
  // Round pipes or rectangular trusses of arbitrary orientation.
  rod(x,y,z,u,v,w,r,c,n=8) {
    const a=Math.atan2(v-y,u-x)
    const b=Math.atan2(w-z,Math.hypot(u-x,v-y))
    const ring=(x,y,z) => Array.from({length:n},(_,i)=>{
      const t=TAU*(i+.5)/n, m=Math.cos(t)*r, q=Math.sin(t)*r
      return this.point(x-m*Math.sin(a)-q*Math.sin(b)*Math.cos(a),
        y+m*Math.cos(a)-q*Math.sin(b)*Math.sin(a),z+q*Math.cos(b))
    })
    const base=ring(x,y,z)
    this.loft(base, ring(u,v,w), c)
    this.face(base.reverse(),c)
  }
  // Quarter-turn local workspace for accessories on the other facade.
  side(fn) { const {ca,sa}=this; this.ca=-sa; this.sa=ca; fn(); this.ca=ca; this.sa=sa }
}

// Triangle scan conversion, shared between the sun view and the camera.
function raster(depth, colors, width, a, b, c, color) {
  if (a[1] > b[1]) [a,b]=[b,a]
  if (b[1] > c[1]) [b,c]=[c,b]
  if (a[1] > b[1]) [a,b]=[b,a]
  const abx=b[0]-a[0], acx=c[0]-a[0], aby=b[1]-a[1], acy=c[1]-a[1]
  const det=abx*acy-acx*aby
  if (Math.abs(det)<1e-5) return
  const dzdx=((b[2]-a[2])*acy-(c[2]-a[2])*aby)/det
  const dzdy=(abx*(c[2]-a[2])-acx*(b[2]-a[2]))/det
  for (let y=Math.ceil(a[1]); y<c[1]; y++) {
    const dy=y-a[1]
    const x1=a[0]+acx*dy/acy
    const x2=y<b[1] ? a[0]+abx*dy/aby : b[0]+(c[0]-b[0])*(y-b[1])/(c[1]-b[1])
    const left=Math.ceil(Math.min(x1,x2)), right=Math.max(x1,x2)
    let z=a[2]+dzdy*dy+dzdx*(left-a[0])
    for (let x=left,i=y*width+x; x<right; x++,i++,z+=dzdx) {
      if (depth[i]<=z+.002) {
        depth[i]=z
        if (colors) colors[i]=color
      }
    }
  }
}
function bake(model, scale) {
  const faces=model.faces
  let x0=Infinity, x1=-Infinity, y0=Infinity, y1=-Infinity
  let sx0=Infinity, sx1=-Infinity, sy0=Infinity, sy1=-Infinity
  for (const [p] of faces) for (const [x,y,z] of p) {
    const u=x-y, v=(x+y)*.5-z, a=x-z*sunX, b=y-z*sunY
    x0=Math.min(x0,u); x1=Math.max(x1,u)
    y0=Math.min(y0,v); y1=Math.max(y1,v)
    sx0=Math.min(sx0,a); sx1=Math.max(sx1,a)
    sy0=Math.min(sy0,b); sy1=Math.max(sy1,b)
  }
  x0=Math.floor(x0)-2; y0=Math.floor(y0)-2
  const width=Math.ceil((x1-x0+2)*scale), height=Math.ceil((y1-y0+2)*scale)
  const stride=Math.ceil((sx1-sx0+4)*scale)
  const light=new Float32Array(stride*Math.ceil((sy1-sy0+4)*scale)).fill(-Infinity)
  const depth=new Float32Array(width*height).fill(-Infinity)
  const colors=new Uint32Array(width*height)
  for (const [p,color] of faces) {
    const l=p.map(([x,y,z])=>[(x-z*sunX-sx0+2)*scale,(y-z*sunY-sy0+2)*scale,z])
    for (let i=2;i<p.length;i++) raster(light,null,stride,l[0],l[i-1],l[i],0)
    const [a,b,c]=p
    const u=b[0]-a[0], v=b[1]-a[1], w=b[2]-a[2]
    const m=c[0]-a[0], n=c[1]-a[1], k=c[2]-a[2]
    const nx=v*k-n*w,ny=w*m-u*k,nz=u*n-m*v
    if (nx+ny+nz<=0) continue
    const norm=Math.hypot(nx,ny,nz)
    const incident=(-nx*.49+ny*.52+nz*.78)/norm
    // A broad key leaves facets readable in the shadow. Hard materials
    // catch a narrow highlight on bevels and cylinders facing the sky.
    const spec=Math.max(0,(.055*nx+.651*ny+.756*nz)/norm)
    const gloss=model.fabric?.045:color===glass?.31:.15
    const brightness=.61+.55*Math.max(0,incident)+.18*incident+gloss*spec**12
    const fill=color>=glow ? color : tint(color,brightness)
    const q=p.map(([x,y,z])=>[(x-y-x0)*scale,((x+y)*.5-z-y0)*scale,x+y+z*(2/3)])
    for (let i=2;i<p.length;i++) raster(depth,colors,width,q[0],q[i-1],q[i],fill)
  }
  const cv=document.createElement('canvas')
  cv.width=width; cv.height=height
  const g=cv.getContext('2d'), bitmap=g.createImageData(width,height), pixels=bitmap.data
  const radius=Math.ceil(scale*1.36), near=radius*width
  const reach=Math.round(scale*2.5), far=width*reach
  const contact=1.35/scale
  for(let row=1;row<height-1;row++) for(let col=1, i=row*width+1;col<width-1;col++,i++) {
    const d=depth[i], j=4*i
    if (d===-Infinity) {
      if (depth[i-1]>-Infinity || depth[i+1]>-Infinity || depth[i-width]>-Infinity || depth[i+width]>-Infinity) {
        pixels[j]=8; pixels[j+1]=15; pixels[j+2]=25; pixels[j+3]=185
      }
      continue
    }
    const u=col/scale+x0,v=row/scale+y0
    const z=.375*(d-2*v), x=v+z+u*.5, y=v+z-u*.5
    const a=Math.round((x-z*sunX-sx0+2)*scale), b=Math.round((y-z*sunY-sy0+2)*scale)
    const c=colors[i], lit=c>=glow
    // Filter shadow edges in the light's coordinate system. A second
    // wider band gives the undersides of decks and eaves a soft falloff.
    const v0=b*stride+a, test=z+contact
    const shade=((light[v0]>test)*4+(light[v0-1]>test)+(light[v0+1]>test)
      +(light[v0-stride]>test)+(light[v0+stride]>test))*.125
    const step=4/scale
    const occ=(depth[i-radius]>d+3)+(depth[i+radius]>d+3)
      +(depth[i-near]>d+3)+(depth[i+near]>d+3)
    const broad=(depth[i-far-reach]>d+7)+(depth[i-far+reach]>d+7)
      +(depth[i+far-reach]>d+7)+(depth[i+far+reach]>d+7)
    const rim=(depth[i-width]<d-step || depth[i-1]<d-step)
    // Worn cast metal. Noise is anchored to the local model to keep the
    // surface stable when a unit pivots or the camera moves over the scene.
    const xu=x*model.ca+y*model.sa+256, yu=y*model.ca-x*model.sa+256
    const grain=(Math.imul((xu*2|0)*29993 ^ (yu*2|0)*836863 ^ (z*2|0)*191373,1713717193)>>>27)-15
    const streak=(Math.imul((xu*.8|0)*381737 ^ (yu*.8|0)*917361 ^ (z*.087|0)*837217,1231314159)>>>28)-7
    const oxide=streak<-5 && !model.fabric ? (grain+22)*.8 : 0
    const grime=.82+.18*Math.min(1,z*.08)
    const edge=depth[i+width]<d-step || depth[i+1]<d-step
    const mul=lit ? 1 : (1-shade*(model.fabric?.14:.27))*(1-.085*occ-.032*broad)*grime
    const add=lit ? 0 : (model.fabric?grain*.44+streak*.76:grain*.61+streak*1.13)+(rim?(49-31*shade):edge?-12:0)
    pixels[j]=(c>>16&255)*mul+add+(4-shade*9)+oxide*.31
    pixels[j+1]=(c>>8&255)*mul+add-oxide*.30
    pixels[j+2]=(c&255)*mul+add+(shade*11-4)-oxide*.84
    pixels[j+3]=255
  }
  g.putImageData(bitmap,0,0)
  // Ground contact shadow in the same light space as the surface shading.
  const sw=Math.ceil(stride/scale), sh=Math.ceil(light.length/stride/scale)
  const shadow=document.createElement('canvas')
  shadow.width=sw; shadow.height=sh
  const sc=shadow.getContext('2d'), sm=sc.createImageData(sw,sh)
  for(let y=0;y<sh;y++) for(let x=0;x<sw;x++) {
    const i=Math.round(y*scale)*stride+Math.round(x*scale)
    if(light[i]>0) sm.data[4*(y*sw+x)+3]=92
  }
  sc.putImageData(sm,0,0)
  return {cv,x:x0,y:y0,w:width/scale,h:height/scale,
    shadow,sx:sx0-2,sy:sy0-2,fx:model.fx}
}

function deck(m,size,team) {
  const w=size*40-3, r=w/2
  m.box(0,0,0,w,w,3,rubber,8,.5)
  m.box(0,0,3,w-1,w-1,2,steel,6,1,grey)
  m.box(0,0,5,w-7,w-7,.25,steel,4)
  const tiles=size*2, cell=(w-7)/tiles
  for(let i=0;i<tiles;i++) for(let j=0;j<tiles;j++) {
    const x=(i+.5-tiles/2)*cell,y=(j+.5-tiles/2)*cell
    m.box(x,y,5.25,cell-.65,cell-.65,.2,(i*3+j*2)%4 ? 0x8d9090 : 0x999c99,1)
  }
  for(let i=0;i<4;i++) {
    for(const s of [-1,1]) {
      m.box(r-2,s*(r-11),3,4,10,3.6,dark,1)
      m.box(r-.5,s*(r-11),4,1.4,7,2.5,team)
      m.box(r-2,s*(r-11),6.6,1.3,6,.6,glow+gold)
    }
    // Bollards and inset edge lighting break up broad concrete pads.
    if(size>=2){
      const n=size===4?3:size===3?2:1
      for(let j=0;j<n;j++){
        const y=(j-(n-1)/2)*(w-24)/n
        m.box(r-1.7,y,3,4,9,3,rubber,.5)
        m.box(r-.3,y,5.6,1.2,6,.8,glow+gold)
        for(const side of [-1,1])m.box(r-2.6,y+7*side,4,3,1.5,1.8,grey)
      }
      if(i<2)for(const s of [-1,1]){
        const q=s*(r-17)
        m.box(r-3.8,q,5,4,3,4,steel,.6)
        m.box(r-3.8,q,9,4,3,1.5,gold)
      }
    }
    m.turn((i+1)*Math.PI/2)
  }
  m.turn(0)
}

function vents(m,x,y,z,w,d,count=5) {
  m.box(x,y,z,w,d,1.2,black,1)
  for(let i=0;i<count;i++) m.box(x,y+((i+.5)/count-.5)*d,z+1.2,w-1,d/count*.41,1,steel)
}

function fan(m,x,y,z,r) {
  m.box(x,y,z,2*r+2,2*r+2,3.5,steel,1,.8,zinc)
  m.drum(x,y,z+3.5,r,.7,dark,r-.5,black)
  for(let i=0;i<6;i++){
    const a=i*TAU/6
    const p=(t,f)=>m.point(x+Math.cos(a+t)*r*f,y+Math.sin(a+t)*r*f,z+4.3)
    m.face([p(-.5,.2),p(.12,.88),p(.76,.8),p(.3,.2)],steel)
  }
  m.drum(x,y,z+4.3,r*.23,1,grey)
}

function beacon(m,x,y,z) {
  m.drum(x,y,z,1.6,3,dark)
  m.drum(x,y,z+3,1.15,2,glow+red)
  m.effect('lamp',x,y,z+5)
}

function pole(m,x,y,z,h,flag=false) {
  m.drum(x,y,z,2.8,4,steel,2)
  m.drum(x,y,z+4,1.15,h-4,zinc,.5)
  if(flag) {
    m.effect('flag',x,y,z+h,h>41?1.28:1)
    m.drum(x,y,z+h,.9,1.5,gold)
  } else beacon(m,x,y,z+h)
}

// Visor glazing with split reflective bands and regularly spaced mullions.
function visor(m,x,y,z,w,d,h,team) {
  m.box(x,y,z,w+1,d+1,2,rubber,5)
  m.box(x,y,z+2,w,d,h,glass,4,-1)
  m.box(x,y,z+3,w+2,d+2,h*.33,0x207faa,4)
  m.box(x,y,z+h,w+2,d+2,1,glow+0x60d2f5,4)
  for (const s of [-1,1]) {
    const n=Math.max(2,Math.floor((w-8)/7)), k=Math.max(2,Math.floor((d-8)/7))
    for(let i=0;i<=n;i++) m.box(x+(i/n-.5)*(w-8),y+s*d/2,z+2,1.35,3,h,dark)
    for(let i=0;i<=k;i++) m.box(x+s*w/2,y+(i/k-.5)*(d-8),z+2,3,1.35,h,dark)
  }
  m.box(x,y,z+h+2,w+5,d+5,2,dark,5)
  m.box(x,y,z+h+4,w+5,d+5,3,team,5,1)
  m.box(x,y,z+h+7,w+2,d+2,2,grey,4,.7,zinc)
}

// Outward-facing garage kit. x is the plane of the facade.
function hangar(m,x,y,z,w,h,team,open=false) {
  m.box(x,y,z,3,w+6,h+3,rubber,1)
  m.box(x+1,y,z,2,w,h,black)
  const num=Math.floor(h/3)
  for(let i=0;i<num;i++) {
    if(open && i<num*.64) continue
    m.box(x+2,y,z+(i+.18)*h/num,1.3,w-2,h/num*.84,steel)
  }
  for(let s of [-1,1]) {
    m.box(x+1.8,y+s*(w/2+1.5),z,5,5,h+4,grey,.65)
    m.box(x+1.8,y+s*(w/2+1.5),z,5.7,5.8,6,team,.5)
    m.box(x+4.5,y+s*(w/2+1.5),z+h-5,1,1.65,4,glow+gold)
  }
  m.box(x+2,y,z+h,6,w+4,3,black)
  for(let i=-w/2+2;i<w/2-1;i+=5) {
    m.rod(x+5.2,y+i,z+h+.3,x+5.2,y+i-2,z+h+3,1.2,gold,4)
  }
  m.box(x+1,y,z+h+3,9,w+7,2,team,1)
  m.box(x+3,y,z+h+5,3,w,1,grey)
}

function stairs(m,x,y,z,w,n) {
  for(let i=0;i<n;i++) m.box(x+i*2,y,z,2.3,w,(n-i)*1.45,dark,0,0,grey)
  for(const s of [-1,1]) {
    m.box(x,y+w/2*s,z,2,1.5,n*1.45+5,steel)
    m.box(x+2*n,y+w/2*s,z,2,1.5,6,steel)
    m.rod(x,y+w/2*s,z+n*1.45+5,x+2*n,y+w/2*s,z+6,1,gold,5)
  }
}

function chimney(m,x,y,z,r,h) {
  m.drum(x,y,z,r+1,h*.24,dark,r)
  m.drum(x,y,z+h*.24,r,h*.76,grey,r*.78)
  m.drum(x,y,z+h*.56,r,h*.16,red,r*.95)
  m.drum(x,y,z+h*.89,r,.08*h,rubber)
  m.drum(x,y,z+h*.97,r*.97,h*.04,zinc,r*.85,black)
  m.effect('smoke',x,y,z+h,r)
}

function silo(m,x,y,z,r,h,team) {
  m.drum(x,y,z,r+1,4,dark)
  m.drum(x,y,z+4,r,h-4,zinc)
  m.drum(x,y,z+h*.39,r+.2,h*.27,team)
  for(const k of [.2,.7,.94]) m.drum(x,y,z+h*k,r+.6,1.4,steel)
  m.drum(x,y,z+h,r+1,3,grey,r-1,zinc)
  m.drum(x,y,z+h+3,r*.65,1.3,grey)
  m.drum(x,y,z+h+4.3,r*.33,1.3,dark)
  for(const s of [-1,1]) m.box(x+r,y+s*1.7,z+4,1,1,h-.5,rubber)
  for(let k=6;k<h;k+=3) m.box(x+r+.4,y,z+k,1,4,1,sand)
}


// Small modular details on the exterior only. Raised surfaces catch directional
// light, while recessed plates below them collect stains and contact shadows.
function parapet(m,x,y,z,w,t) {
  m.box(x,y,z,5,w,6,steel,1,.8)
  m.box(x,y,z+6,4,w,1,zinc,.6)
  for(let i=-.5;i<=.5;i+=.5) m.box(x+2,y+i*(w-2),z,2,1.8,7,dark)
  for(const s of [-1,1]) m.box(x+2.4,y+s*w*.25,z+3,.8,w*.29,1.6,t)
}
function hatch(m,x,y,z,r,t) {
  m.drum(x,y,z,r,1.7,rubber,r-.25,steel,10)
  m.drum(x,y,z+1.7,r-1,1.8,dark,r-1.6,t,10)
  m.box(x,y,z+3.5,r*.28,r,1,rubber)
  m.box(x,y,z+4,r*.17,r,.45,zinc)
}
function antenna(m,x,y,z,h) {
  m.drum(x,y,z,4,6,dark,2,steel,8)
  m.rod(x,y,z+4,x,y,z+h,.72,rubber,5)
  m.rod(x,y,z+h-6,x,y,z+h,.8,zinc,5)
  m.drum(x,y,z+10,1.6,6,steel,1.4,steel,6)
}
function hazard(m,x,y,z,w,h){
  m.box(x,y,z,.8,w,h,black)
  for(let i=-w/2+2;i<w/2-3;i+=5.4) m.face([
    m.point(x+.47,y+i,z),m.point(x+.47,y+i+2.6,z),m.point(x+.47,y+i+5.3,z+h),m.point(x+.47,y+i+2.7,z+h)
  ],gold)
}
function powerline(m,x,y,z,u,v,h,slack){
  const a=[x,y,z]
  for(let i=1;i<=6;i++){
    const p=i/6
    const b=[x+(u-x)*p,y+(v-y)*p,z+(h-z)*p-slack*4*p*(1-p)]
    m.rod(...a,...b,.76,rubber,4)
    a.splice(0,3,...b)
  }
}
function headquarters(m,t) {
  if(m.red)return citadel(m,t)
  const copper=0xa37245, concrete=0x9ba4a0
  // Blast-resistant lower ring with a recessed central receiving ramp.
  m.box(-5,-5,5,118,118,9,dark,18,2)
  m.box(-5,-5,14,115,115,17,concrete,17,3)
  m.box(-5,-5,31,109,109,5,t,16,1)
  m.box(-5,-5,36,110,110,4,rubber,14,1,steel)
  m.box(-5,-5,40,102,102,3,concrete,11,1,dark)
  for(let k=0;k<2;k++){
    m.turn(k*TAU/4)
    for (const s of [-1,1]){
      const y=36*s
      m.box(51,y,5.5,33,26,13,rubber,5,1)
      m.box(51,y,18.5,31,26,9,concrete,4,2.5)
      m.box(51,y,27.5,26,22,14,steel,3,1)
      m.box(51,y,40,26,22,5,t,3,1)
      m.box(51,y,45,24,20,2,dark,2,0,grey)
      m.box(63,y,15,10,14,16,dark,2,2.5)
      for(const a of [-1,1]){
        m.box(66,y+a*5,19,3,2.5,13,copper,.5)
        m.rod(64,y+a*6,32,61,y+a*6,42,1.1,dark,4)
        m.box(63.4,y+a*4,36,1.1,4,2,glow+gold)
        m.box(59,y+a*12,9,10,3,8,steel)
      }
      m.box(68,y,9,2,11,5,rubber,.5)
      hazard(m,69,y,11,11,3)
      vents(m,51,y,47,15,14,5)
      m.box(63,y,32,2,13,2,zinc)
      m.box(40,s*14,43,9,20,5,grey,1,.6)
      m.box(46,s*14,15,7,9,27,t,2,1)
      m.rod(40,s*7,49,40,s*21,49,1,copper)
      m.rod(40,s*21,49,40,s*28,42,1,copper)
    }
    for(const s of [-1,1]){
      m.box(55,21*s,5.7,19,6,7,dark,1)
      m.box(56,21*s,12,14,6,1.6,gold)
      m.box(63,50*s,5,12,7,10,steel,2,1)
      m.box(63,50*s,15,11,6,3,t)
      m.box(69,50*s,12,1,4,2,glow+gold)
      m.box(47,0,35,7,37,2,steel,2)
    }
    if(k===0){
      m.box(60,0,5.55,33,36,.4,dark)
      for (const s of [-1,1]) {
        m.box(62,s*15,5.99,27,1.6,.2,gold)
        for(let i=0;i<3;i++)m.box(58+i*6,s*8,6,2,5,.28,grey)
      }
      hangar(m,52,0,6,33,24,t,true)
    }else{
      m.box(53,0,14,5,29,17,dark)
      m.box(56,0,14,2,23,15,glass)
      for(let i=-1;i<=1;i++)m.box(57,10*i,14,2,1.3,16,grey)
      for(let i=0;i<3;i++)m.box(57,0,16+3*i,1.4,18,1.1,steel)
      m.box(57,0,29,15,35,2,rubber,2)
      m.box(57,0,31,16,35,2,t,2)
      m.box(64,0,30,2,21,1.6,glow+gold)
      stairs(m,56,0,5.5,25,6)
    }
    for(const y of [-26,25])fan(m,29,y,43,7)
    parapet(m,47,0,42,36,t)
  }
  m.turn(0)
  // Two projecting operations balconies with buttresses and illuminated bays.
  m.box(-4,-4,43,64,64,8,steel,15,3)
  m.box(-4,-4,51,56,56,12,concrete,12,-1)
  for(let k=0;k<2;k++){
    m.turn(k*TAU/4)
    for(const s of [-1,1]){
      m.rod(35,s*9,45,25,s*9,67,4,steel,4)
      m.rod(35,s*9,47,27,s*9,63,1.6,t,4)
    }
    m.box(26,0,51,2,13,12,dark,1)
    for(let i=0;i<4;i++)m.box(27,0,52+i*2.4,1,10,1,steel)
  }
  m.turn(0)
  m.box(-5,-5,63,68,68,4,rubber,15,-2)
  m.box(-5,-5,67,72,72,4,t,16,1)
  // An octagonal bridge with faceted blue-green armoured glass.
  m.box(-5,-5,71,68,68,11,glass,17,-2)
  m.box(-5,-5,73,70,70,3,0x337c8d,17,-.5)
  m.box(-5,-5,79,72,72,1.6,glow+0xb7e6da,17)
  m.box(-5,-5,82,76,76,3,dark,18)
  m.box(-5,-5,85,75,75,4,concrete,18,3,zinc)
  m.box(-5,-5,89,65,65,2,steel,16,1,grey)
  for(let k=0;k<2;k++){
    m.turn(k*TAU/4)
    for(let i=-2;i<=2;i++)m.box(29,i*8-4,70,5,1.75,12,rubber,.3)
    for(const s of [-1,1]){
      m.box(30,11*s-5,69,5,4,14,steel)
      m.box(32,11*s-5,81,4,6,1.6,gold)
    }
  }
  m.turn(0)
  m.drum(-8,-8,91,17,4,dark,16,steel,8)
  m.drum(-8,-8,95,15,7,t,12,zinc,8)
  m.drum(-8,-8,102,10,2,steel)
  hatch(m,13,1,91,6,concrete)
  vents(m,-6,16,91,19,6,3)
  {
    antenna(m,-22,9,91,25)
    antenna(m,-17,10,91,16)
    m.box(6,-18,91,15,8,4,steel,1)
    m.box(6,-18,95,15,8,3,t,1)
    m.box(6,-18,98,14,7,1,grey,1)
    for(const s of [-1,1])m.box(6+s*4,-18,99,1.5,6,1,zinc)
  }
  pole(m,-8,-8,104,42,true)
  // Communications masts and suspended cables over the rear service annexes.
  for(let k=0;k<2;k++){
    m.turn(k*TAU/4)
    const s=k?1:-1,y=51*s
    m.box(27,y,5,61,28,11,dark,3,1)
    m.box(28,y,16,57,26,14,steel,2,1)
    m.box(28,y,30,54,24,5,t,2,1)
    m.box(28,y,35,52,23,3,dark,3,1,grey)
    m.box(16,y,38,29,20,7,steel,2,1)
    vents(m,16,y,45,22,14,5)
    for(let i=0;i<4;i++){
      m.box(17+i*7,y+s*12,17,3,4,16,dark)
      m.box(17+i*7,y+s*14,21,2,2,6,glow+gold)
    }
    const a=46,b=50*s
    m.drum(a,b,38,13,7,rubber,12)
    m.drum(a,b,45,12,6,t,11)
    m.drum(a,b,51,11,4,zinc,10,steel)
    for(const dir of [-1,1]){
      m.rod(a+dir*8,b,55,a+dir*3,b,86,1.45,grey,4)
      for(let i=0;i<4;i++){
        const w=8-i*1.25
        m.rod(a+dir*w,b,55+i*7.75,a-dir*(w-1.25),b,62.75+i*7.75,.92,steel,4)
      }
    }
    m.box(a,b,84,10,11,3,t,1)
    powerline(m,a,b,84,12,29*s,78,7)
    {
      m.rod(a,b,89,a-4,b+3*s,108,2.7,grey)
      m.rod(a,b,89,a-4,b+3*s,102,3.6,t)
      beacon(m,a-4,b+3*s,108)
    }
    m.box(a,b,87,8,9,3,grey,1)
    antenna(m,34,b,39,36)
    antenna(m,38,b,39,26)
  }
  m.turn(0)
  // Armoured corner turret-sized bunker at the foreground.
  m.box(54,54,6,25,25,9,dark,6,1)
  m.box(54,54,15,22,22,16,concrete,5,2)
  m.box(54,54,31,20,20,4,t,4,1)
  m.box(54,54,35,19,19,3,steel,3,1)
  for(const s of [-1,1])m.box(54+s*6,63,22,3,2,5,rubber)
  hatch(m,54,54,38,7,zinc)
  beacon(m,55,35,49)
  beacon(m,35,55,49)
}
function power(m,t) {
  if(m.red)return steamStation(m,t)
  // Hyperbolic cooling tower on a braced steel collar.
  const x=-9,y=-10
  m.drum(x,y,5,24,6,dark)
  m.drum(x,y,11,20,10,rubber)
  for(let i=0;i<16;i++) {
    const a=i*TAU/16
    for(const s of [-1,1]) m.rod(x+21*Math.cos(a),y+21*Math.sin(a),11,
      x+20*Math.cos(a+s*.2),y+20*Math.sin(a+s*.2),21,1.1,grey,4)
  }
  m.drum(x,y,21,23,4,t)
  m.drum(x,y,25,22,16,sand,16)
  m.drum(x,y,41,16,10,zinc,14)
  m.drum(x,y,51,14,11,zinc,14.4)
  m.drum(x,y,59,14.5,11,t,16)
  m.drum(x,y,70,16,5,zinc,17)
  m.drum(x,y,75,18,3,dark,18,black)
  m.drum(x,y,78,16,.5,steel,16,0x244554)
  m.drum(x,y,78.5,10,.55,dark,10,0x111e25)
  for(let j=0;j<8;j++){
    const a=j*TAU/8
    const vertex=(r,b,h)=>m.point(x+Math.cos(a+b)*r,y+Math.sin(a+b)*r,h)
    m.face([vertex(2,0,79.3),vertex(13,0,79.3),vertex(12,.49,79.3),vertex(2,.16,79.3)],0x6c9599)
    m.rod(x+19*Math.cos(a),y+19*Math.sin(a),31,x+14*Math.cos(a),y+14*Math.sin(a),50,.6,grey,4)
  }
  m.drum(x,y,79.3,4,1,grey,3.2,t)
  m.drum(x,y,37,18,.9,steel,18)
  m.drum(x,y,56,14.7,1,steel)
  m.drum(x,y,68,16,1,gold)
  m.effect('cool',x,y,80)
  m.effect('smoke',x,y,79,11)
  beacon(m,x-12,y+11,78)
  // Transformers and distribution shed.
  for(let i=0;i<2;i++) {
    const dir=i===0 ? 1 : -1
    m.box(24,-7*dir,5,18,42,5,dark,3)
    m.box(24,-7*dir,10,17,42,12,steel,3,1)
    m.box(24,-7*dir,22,17,42,3,t,2)
    for(const k of [-21*dir,-10*dir,1*dir]) {
      m.box(24,k,25,12,8,3,zinc,1)
      for(const dx of [-3,3]) {
        m.drum(24+dx,k,28,1.2,8,rubber)
        for(let j=0;j<3;j++) m.drum(24+dx,k,29+2*j,2,1,sand)
        m.drum(24+dx,k,36,1.1,1.6,gold)
      }
    }
    for(let j=-21;j<7;j+=3) m.box(32.5,j*dir,12,1.5,1.5,8,black)
    m.rod(22,9*dir,24,14,9*dir,42,2,gold)
    m.rod(14,9*dir,42,0,0,42,2,gold)
    // Insulator strings at the ends of a suspended three-phase line.
    for(const k of [-21,1]){
      m.drum(24,k*dir,35,1.5,9,dark)
      m.drum(24,k*dir,44,2.3,2,t)
      m.drum(24,k*dir,46,1.7,1,gold)
      powerline(m,24,k*dir,47,6,(k-2)*dir,61,6)
    }
    powerline(m,24,-21*dir,47,24,1*dir,47,3)
    m.turn(Math.PI/2)
  }
  m.turn(0)
  m.box(22,22,5,23,23,21,grey,3,2)
  m.box(22,22,26,20,20,3,dark,3)
  m.box(22,22,29,16,16,1,gold,2)
  for(let i=0;i<2;i++){
    m.turn(i*TAU/4)
    for(let s=-1;s<=1;s++){
      const y=(22+s*5)*(i?-1:1)
      m.box(32,y,13,3,3.7,10,rubber)
      m.box(33.6,y,14,1.2,2.8,6,0x496c79)
      m.box(33.6,y,19,1.2,2.8,1.2,glow+sky)
    }
  }
  m.turn(0)
}

function refinery(m,t) {
  if(m.red)return foundry(m,t)
  // Ore intake and segmented incline conveyor.
  m.box(-20,-12,5,53,66,11,dark,6)
  m.box(-20,-12,16,50,64,20,steel,4)
  m.box(-20,-12,36,53,66,5,t,5)
  m.box(-20,-12,41,48,61,5,dark,3,0,grey)
  for(const [x,y,h] of [[-32,-28,58],[-11,-31,46]]) chimney(m,x,y,46,6,h)
  m.drum(-17,1,46,17,12,rubber,15)
  m.drum(-17,1,58,16,3,gold)
  m.drum(-17,1,61,16,5,dark,16,0x96310e)
  m.drum(-17,1,66,13,.35,0xe86610,13,glow+0xff7f19)
  for(let i=0;i<12;i++) m.drum(-17+6*Math.sin(i*2.5),1+8*Math.cos(i*1.2),66,3,1,glow+gold,1)
  m.effect('forge',-17,1,68)
  m.box(26,0,5.5,50,29,.4,dark)
  for(const s of [-1,1]) {
    const y=13*s
    m.box(26,y,6,50,3,4,gold)
    m.box(10,y,6,7,4,40,sand)
    m.rod(-2,y,65,46,y,11,2.4,dark,4)
    m.rod(-2,y,67,46,y,13,1.1,gold,4)
  }
  for(let i=0;i<17;i++) {
    m.box(45-2.9*i,0,10+3.25*i,4,22,3.5,rubber)
    m.box(46-2.9*i,0,13.5+3.25*i,1.6,22,.75,steel)
  }
  m.effect('belt',45,0,14)
  // Furnace gas manifold and pressure-relief stacks.
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const x=5+i*10, y=14*s, z=61-i*11
      m.rod(x,y,z-2,x,y,z+5,.76,dark,4)
      m.rod(x,y,z+5,x+10,y,z-6,.88,gold,4)
    }
    m.box(43,s*19,5.5,13,8,7,steel,1)
    m.box(43,s*19,12.5,13,8,3,t,1)
    m.box(43,s*19,16,8,6,2,dark,1)
    m.box(47,s*19,16,2,4,1,glow+gold)
  }
  for(const [x,y,z,h,r] of [[-31,-28,77,21,7],[-11,-31,70,12,6]]){
    m.drum(x,y,z,8,2,dark,8,grey)
    for (const s of [-1,1]){
      m.box(x+r,y+s*2,z,1,1,h,steel)
      for(let j=0;j<h;j+=3)m.box(x+r+.3,y,z+j,1,5,1,gold)
    }
  }
  m.rod(-40,5,45,-40,22,60,3.6,0xa76d3c)
  m.rod(-40,22,60,-40,33,60,3.6,0xd78e43)
  m.rod(-40,33,60,-33,33,50,3.6,0xb87742)
  for(const [x,y,h] of [[-32,33,45],[-9,35,35],[22,-32,36]]) silo(m,x,y,5,12,h,t)
  m.rod(-27,13,36,-27,33,36,2.2,gold)
  m.rod(-32,33,27,-9,33,27,2.2,dark)
  m.box(24,31,5,33,27,8,dark,4)
  m.box(24,31,13,30,25,14,sand,3)
  visor(m,24,31,27,28,23,6,t)
  fan(m,24,31,42,7)
  beacon(m,35,41,42)
  m.box(42,-30,5,10,26,14,dark,2)
  vents(m,42,-30,19,8,22)
  // A protected secondary ore-loading terminal.
  m.box(15,-32,5,31,37,7,dark,4)
  m.box(15,-32,12,28,37,3,t,3)
  m.box(30,-32,10,7,33,9,steel,2)
  hazard(m,34,-32,14,27,4)
  m.box(37,29,5,8,15,11,dark,1)
  hazard(m,42,29,8,15,4)
  m.rod(-10,35,41,4,35,42,2.4,0xc4854b)
  antenna(m,15,38,42,18)
}

function factory(m,t) {
  if(m.red)return ironworks(m,t)
  m.box(-7,0,5,92,96,8,dark,5)
  m.box(-7,0,13,90,93,21,grey,4)
  m.box(-7,0,34,93,95,5,t,4)
  m.box(-7,0,39,92,94,3,rubber,4,0,steel)
  m.box(46,0,5.5,22,54,.5,dark)
  hangar(m,39,0,6,47,26,t,true)
  for(const s of [-1,1]) {
    m.box(35,s*37,6,25,24,11,rubber,2)
    m.box(35,s*37,17,24,24,24,zinc,2,2)
    m.box(35,s*37,41,21,21,6,t,2)
    fan(m,35,s*37,47,8)
    for(let k=-1;k<2;k++) m.box(46,s*37+k*5,24,2,2,15,dark)
    m.box(48,s*37,12,2,17,3,gold)
    beacon(m,43,s*45,47)
    // Sawtooth workshop roof.
    for(let x=-39;x<20;x+=19) {
      m.box(x,s*25,42,15,38,4,rubber)
      m.box(x-1,s*25,46,13,38,6,glass)
      m.rod(x-6,s*45,52,x-6,s*5,52,1,sky,4)
      for(let y=7;y<45;y+=5) m.rod(x-8,s*y,54,x+9,s*y,44,3.6,grey,4)
      m.box(x+7,s*47,9,4,6,31,dark)
      m.box(x+7,s*50,13,3,2,18,steel)
    }
  }
  m.side(()=>hangar(m,47,9,6,20,17,t))
  chimney(m,-40,34,53,5,37)
  chimney(m,-40,20,53,5,30)
  // Gantry crane over the vehicle assembly hall.
  m.box(-21,0,42,20,20,7,dark,3)
  m.box(-21,0,49,15,15,23,gold,2,2)
  m.box(-21,0,72,18,18,4,rubber,2)
  m.box(-29,0,76,25,14,10,steel,2)
  m.box(-28,0,86,21,13,3,gold)
  for(const s of [-1,1]) {
    for(const h of [76,86]) m.box(12,s*5,h,67,2,2,gold)
    for(let i=0;i<7;i++) m.rod(i*9-18,s*5,77+(i%2)*10,i*9-9,s*5,87-(i%2)*10,1.25,gold,4)
  }
  m.box(44,0,76,5,13,12,gold)
  m.rod(44,0,76,44,0,59,.8,black)
  m.box(44,0,57,5,5,4,dark)
  m.box(-18,9,74,14,10,12,steel,1)
  m.box(-17,10,80,15,10,5,glass,1)
  m.box(-17,10,84,15,10,1,glow+sky)
  m.box(-17,10,85,17,12,3,gold,1)
  for(const s of [-1,1]) {
    m.rod(-21,s*3,86,-21,s*3,100,1.3,dark,4)
    m.rod(-21,s*3,100,42,s*5,87,.68,rubber,4)
    m.rod(-21,s*3,100,-39,s*5,88,.68,rubber,4)
    m.box(48,s*21,6,16,3,2,gold)
    for(let i=0;i<3;i++)m.box(47,s*21+i*5*s,14,1.9,2,1.9,glow+ivory)
  }
  m.rod(-21,3,100,-21,-3,100,1.4,grey,4)
  m.box(-21,0,100,3,9,2,gold)
  beacon(m,-21,0,102)
  beacon(m,44,0,88)
  m.effect('weld',43,0,13)
}

function barracks(m,t) {
  if(m.red){
    // Brick parade hall, floodlit sentry post and a square watchtower.
    m.box(-6,-7,5,55,50,6,rubber,3)
    m.box(-6,-7,11,53,48,19,0xa26447,1.6)
    m.box(-6,-7,30,55,51,4,t,1.5)
    for(let i=-2;i<3;i++){
      m.box(21,i*9-7,13,2.3,3,16,sand)
      m.box(i*10-6,18,13,3,2.2,16,sand)
      m.box(i*10-2,17,18,5,2,7,glass)
      m.box(i*10-2,18,24,5,1,1.6,glow+gold)
    }
    for(let k=0;k<11;k++)m.box(-6,-7,34+k,57,54-k*4,1.4,k%3?dark:steel,1)
    m.box(-6,-7,45,58,11,2,t,1)
    m.box(23,-7,8,5,15,19,rubber)
    m.box(24,-7,27,9,19,2,grey)
    stairs(m,26,-7,5,15,4)
    m.box(10,21,5,21,22,32,dark,2,2)
    m.box(10,21,37,18,19,23,sand,1,1.3)
    for(const x of [5,15])m.box(x,30,38,2,1,20,steel)
    visor(m,10,21,58,17,17,7,t)
    m.box(10,21,74,24,25,5,t,2,4)
    beacon(m,10,21,79)
    pole(m,-24,26,5,65,true)
    for(const s of [-1,1])m.box(28,-7+s*14,6,11,9,10,0x8f764a,1)
    return
  }
  // Paired corrugated, barrel-roof dormitories with individual entry doors.
  for(const y of [-16,15]) {
    m.box(-3,y,5,54,28,5,rubber,2)
    m.box(-3,y,10,52,25,12,sand)
    m.rod(-30,y,21,23,y,21,12.7,0x7a8471,18)
    for(let i=-29;i<24;i+=4) m.rod(i,y,21,i+1,y,21,13.1,steel,18)
    for(const i of [-30,-6,19]) m.rod(i,y,21,i+5,y,21,13.5,t,18)
    m.box(24,y,9,2,12,15,dark)
    m.box(25,y,9,2,9,13,rubber)
    m.box(26,y,23,7,15,2,grey)
    m.box(27,y,21,1.5,5,1.5,glow+gold)
    stairs(m,26,y,5.5,12,3)
    for(let i=-23;i<16;i+=11) {
      m.box(i,y+12,14,8,2,6,rubber)
      m.box(i,y+13,15,6,1,4,glass)
      m.box(i,y+14,18.5,6,1,1,sky)
    }
  }
  pole(m,25,0,5,40,true)
  m.box(-17,20,26,17,18,11,dark,2)
  visor(m,-17,20,37,16,17,5,t)
  pole(m,-17,20,51,13)
  m.box(-17,20,51,17,19,2,dark,2)
  m.box(-17,20,53,16,18,2,t,2)
  m.box(-17,20,55,15,17,2,grey,2,1)
  for(const y of [-16,15]){
    m.box(18,y,33,7,8,3,steel,.6)
    m.box(18,y,36,8,9,1,grey)
    for(let i=-2;i<=2;i++)m.box(16+i,y,37,1,7,1,i%2?steel:grey)
    m.box(-9,y,33,6,13,1.5,t,1)
    for(let i=-2;i<=2;i++){
      m.box(-7+i*9,y,34,2,4,.5,steel)
    }
    for(const s of [-1,1]){
      m.box(32,y+s*10,5.4,8,7,6,0x7c643c,.6)
      m.box(32,y+s*10,11.4,8,7,1,0xbd9553)
      for (const dx of [-2,2])m.box(32+dx,y+s*10,12.4,1.1,7,.7,dark)
    }
  }
  m.box(24,30,6,15,5,8,dark,1)
  hazard(m,31.6,30,9,5,3)
  antenna(m,-22,20,57,18)
}

function airfield(m,t) {
  if(m.red)return strip(m,t)
  // Flight deck markings and recessed landing lights.
  m.drum(10,10,5.5,43,.5,dark,43,dark,32)
  m.drum(10,10,6,37,.3,ivory,37,ivory,32)
  m.drum(10,10,6.3,34,.3,steel,34,steel,32)
  for(const s of [-1,1]) m.box(10+s*12,10,6.6,7,36,.3,ivory)
  m.box(10,10,6.6,22,6,.3,ivory)
  for(let i=0;i<16;i++) {
    const x=10+40*Math.cos(i*TAU/16),y=10+40*Math.sin(i*TAU/16)
    m.drum(x,y,6,1.3,1.2,glow+gold)
    if(i%4===0) m.effect('light',x,y,7.2)
  }
  for(let i=0;i<2;i++) {
    m.box(-41,-3,5.5,22,90,9,dark,3)
    m.box(-41,-3,14.5,22,90,8,grey,3)
    m.box(-41,-3,22.5,22,90,4,t,3)
    m.box(-41,-3,26.5,20,88,2,zinc,2)
    for(let j=-15;j<=36;j+=10){
      m.box(-30,j,14,1,7,6,glass)
      m.box(-30,j,19,1,7,1,sky)
    }
    vents(m,-41,0,28.5,14,24)
    fan(m,-41,-19,28.5,6)
    m.turn(Math.PI/2)
  }
  m.turn(0)
  m.box(-36,-36,5.5,32,32,7,rubber,4)
  m.box(-36,-36,12.5,30,30,37,grey,4,5)
  m.box(-36,-36,49.5,23,23,5,rubber,4,-3)
  visor(m,-36,-36,54.5,31,31,9,t)
  pole(m,-36,-36,72.5,16)
  antenna(m,-45,-36,72.5,23)
  antenna(m,-37,-46,72.5,17)
  for(let j=0;j<2;j++) {
    m.turn(j*TAU/4)
    for(let i=0;i<4;i++)m.box(-23,-43+i*4,14,6,1.4,32,steel)
    m.box(-22,-36,42,6,18,3,t,1)
    m.box(-23,-36,49,6,18,3,steel,1)
    m.box(-41,13,28.5,16,21,4,dark)
    vents(m,-41,13,32.5,13,17)
  }
  m.turn(0)
  for(let i=-2;i<=2;i++){
    m.box(50,10+i*7,6,14,3,1,gold)
    m.box(10+i*7,50,6,3,14,1,gold)
  }
  for(const [x,y] of [[50,-30],[-30,50]]){
    m.box(x,y,6,9,9,8,rubber,1.5)
    m.box(x,y,14,8,8,4,t,1)
    m.box(x,y,18,7,7,3,grey,1)
    beacon(m,x,y,21)
  }
  for(let j=0;j<2;j++) {
    const y=j? -30:30
    m.box(-41,y,28.5,18,18,4,dark,2)
    beacon(m,-41,y,32.5)
    m.turn(Math.PI/2)
  }
  m.turn(0)
}

function radar(m,t) {
  if(m.red)return screenHouse(m,t)
  m.box(0,0,5,59,59,10,dark,7)
  m.box(0,0,15,57,57,14,zinc,7,4)
  m.box(0,0,29,51,51,5,t,6)
  m.box(0,0,34,52,52,2,rubber,6,0,grey)
  for(let i=0;i<2;i++) {
    m.box(26,0,15,5,31,9,dark)
    for(let j=-12;j<=12;j+=4) m.box(28.5,j,16,1,2,7,black)
    m.box(30,0,5.5,9,34,5,steel,1)
    vents(m,30,0,10.5,7,30,9)
    fan(m,17,-16,36,5.5)
    m.turn(Math.PI/2)
  }
  m.turn(0)
  m.drum(0,0,36,17,7,dark,14)
  m.drum(0,0,43,15,4,t)
  m.drum(0,0,47,13,16,grey,7)
  m.rod(-10,0,63,10,0,63,4,rubber)
  antenna(m,-23,16,36,33)
  antenna(m,-20,11,36,19)
  m.rod(0,0,39,23,0,17,2.6,gold)
  m.rod(0,0,39,0,23,17,2.6,gold)
}

function dish(m) {
  // Concave receive array, tilted toward the horizon.
  const vertex=(a,r,d)=>m.point(.67*d-.74*Math.sin(a)*r,Math.cos(a)*r,
    70+.74*d+.67*Math.sin(a)*r)
  const n=20
  for(let i=0;i<n;i++) {
    const a=i*TAU/n,b=(i+1)*TAU/n
    for(let j=0;j<3;j++) {
      const l=j*9,r=l+9,d=j*j,f=(j+1)*(j+1)
      const p=[vertex(a,l,d),vertex(a,r,f),vertex(b,r,f),vertex(b,l,d)]
      if(j===0) p.pop()
      m.face(p,i%2 ? zinc : ivory)
      m.face([...p].reverse(),i%2 ? steel : grey)
    }
    const p1=vertex(a,27,9),p2=vertex(b,27,9)
    const rib=vertex(a,17,3.75),ribNext=vertex(b,17,3.75)
    const ca=m.ca,sa=m.sa
    m.turn(0)
    m.rod(...p1,...p2,1.19,i%2?steelBlue:marine,5)
    m.rod(...rib,...ribNext,.52,steel,5)
    if(!(i%2)){
      m.rod(0,0,70,...rib,.49,steel,5)
      m.rod(...rib,...p1,.64,steelBlue,5)
    }
    if(i%5===0) {
      m.rod(...p1,ca*18,sa*18,90,.75,dark,5)
      m.rod(...p1,0,0,68,1.1,steel,5)
    }
    m.ca=ca; m.sa=sa
  }
  m.rod(0,0,70,18,0,90,1.1,steel)
  m.rod(16,0,88,20,0,92,2.6,red)
  m.rod(20,0,92,21,0,93,1.81,glow+gold)
}

function turret(m,t,a) {
  if(m.red) {
    // Exposed induction coil with insulators and grounded return leads.
    for(let i=0;i<4;i++){
      m.turn(i*TAU/4)
      m.box(13,0,6,8,9,10,basalt,1,.31)
      m.box(14,0,16,7,9,2,t,.67)
      for(let j=-1;j<=1;j++)m.box(17.29,j*2.31,8,.96,1.13,6,dark)
      m.rod(14,0,18,11,0,27,1.23,brass)
      m.rod(11,0,27,6,0,46,.93,brass)
      m.drum(12,0,22,2.3,1.9,grey)
      m.drum(11.34,0,25,2,1.31,ivory)
      m.drum(10.46,0,28,2,1.31,ivory)
    }
    m.turn(0)
    m.drum(0,0,49,7,1.81,glow+sky)
    m.drum(0,0,56,10.23,.86,dark)
    m.drum(0,0,61,2.61,2.17,ivory,1.86,glow+sky)
    m.effect('corona',0,0,62,10)
    m.drum(0,0,5,19,9,steel,16,t,8)
    m.drum(0,0,14,16,5,t,14,dark,8)
    m.drum(0,0,19,11,12,rubber,8)
    for(let i=0;i<5;i++)m.drum(0,0,22+4*i,12-i*.6,2,i%2?0xc58642:t)
    m.drum(0,0,40,6,14,0xc47e32,4)
    for(const s of [-1,1]){
      m.rod(0,0,32,10*s,0,45,2.6,grey)
      m.drum(10*s,0,44,4,4,dark)
      m.drum(10*s,0,48,3.3,2,glow+sky)
    }
    m.drum(0,0,50,5,4,0xd98734,10)
    m.drum(0,0,54,10,4,0xffb459,9)
    m.drum(0,0,58,9,3,0xd47741,4,glow+sky)
    return
  }
  m.drum(0,0,5,16,8,dark,13)
  m.drum(0,0,13,13,4,t)
  m.drum(0,0,17,12,4,rubber,10)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(12,0,6,9,13,7,steelBlue,.83,1.4)
    m.box(13,0,13,6,11,2,t,.7,.4)
    m.box(16,0,9,2,8,2,rubber)
    m.box(16.91,0,9,1,4,1,glow+sky)
  }
  m.turn(a)
  m.box(0,0,21,20,17,9,grey,3,2)
  m.box(-2,0,30,12,10,2,t,2)
  for(const s of [-1,1]) {
    m.box(0,s*8,23,15,5,8,t,1,1)
    m.rod(3,s*7,26,22,s*7,28,2.25,dark)
    m.rod(20,s*7,28,29,s*7,29,1.45,rubber)
    m.rod(26,s*7,28.5,31,s*7,29.2,2.15,steel)
  }
  m.box(6,0,29,4,5,3,glass,1)
  m.box(8,0,30,1,3,1,glow+sky)
  m.box(-3,0,32,9,9,1.48,marine,1)
  m.drum(-3,0,33.42,3.43,1.87,steel,3,t)
  for(const side of [-1,1]){
    m.box(-5,side*9,25,6.31,4.4,6.32,panel,.56)
    m.box(-5,side*9,31,5.32,4,1.35,t)
    m.rod(4,side*7,26.28,9,side*7,26.67,2.88,marine)
    m.rod(11,side*7,26.86,13,side*7,27.11,2.51,steel)
    m.rod(23,side*7,28.11,25,side*7,28.37,1.96,t)
    m.rod(30.94,side*7,29.17,31.4,side*7,29.2,1.37,black)
  }
  m.rod(-6,-4,32,-7,-5,40,.54,black,5)
}

function wall(m,t) {
  if(m.red)return barrier(m,t)
  m.box(0,0,0,40,40,5,rubber,2)
  m.box(0,0,5,40,40,9,grey,1,4)
  m.box(0,0,14,32,32,10,steel,1)
  m.box(0,0,24,34,34,4,t,2)
  m.box(0,0,28,34,34,3,grey,2,1)
  m.box(0,0,31,26,26,1,dark,1)
  m.box(0,0,32,22,22,1,steel,1)
  vents(m,0,0,33,15,15,4)
  m.box(0,0,34,4,19,2,t)
  for(let i=0;i<2;i++) {
    for(let j=-1;j<=1;j++) m.box(16.5,j*11,14,2,4,10,dark)
    m.turn(Math.PI/2)
  }
}

// Webbing, field equipment and clothing. All coordinates are in the
// soldier's local frame, so the load follows the torso during a stride.
function fieldKit(m,t,type,rocket,pose,cloth,vest){
  const light=!type||type==='mortar'||type==='para'
  const leather=m.red?0x5c3825:0x394437
  const trim=m.red?brass:ice
  for(const s of [-1,1]){
    const y=s*4.8
    m.box(-1.2,y,11,3,1.57,2.1,leather,.26)
    m.box(-1.2,5.66*s,12,1.36,.3,.72,trim)
    // The shoulder flash remains visible from behind, even with a pack.
    m.rod(-.4,6.23*s,20.7,1.3,6.44*s,19.26,1.23,t,6)
    m.box(.09,7.33*s,20.13,1.3,.34,.62,ivory)
    if(!light)continue
    m.rod(1.12,s*3.76,23.92,3.42,s*1.67,22.4,.58,leather,6)
    m.rod(-3.86,2.76*s,22.75,-2.21,4.34*s,20.93,1.06,vest,6)
    m.rod(-2.36,y,10.36,-2.36,y,14.4,1.24,cloth,7)
    m.drum(-2.36,y,14.39,.72,.78,dark)
  }
  if(rocket){
    m.box(5.75,3,24.2,4,2.4,4.1,black,.53)
    m.rod(5.06,3,28,8,3,28,1.63,steel,8)
    m.rod(8,3,28,8.3,3,28,1.05,glow+gold,8)
    for(const x of [-6,2,9]){
      if(m.red)m.rod(x,5,22.1+x*.14,x+.8,5,22.2+x*.14,3.79,t,9)
      else m.box(x,6,19+x*.06,1,5.28,9.27,marine,.36)
    }
  }else if(!type||type==='para'){
    // Canted bedroll, blanket straps, cartridge bag and field radio.
    m.rod(-4.61,-5.2,22,-4.58,5.2,22,2.26,m.red?0x9e7756:0x79846a,9)
    for(const y of [-3,2.2])m.rod(-4.6,y,22,-4.6,y+.85,22,2.5,leather,9)
    m.box(-6.75,-.7,14,1.92,6.61,6.2,tint(vest,.88),.56)
    m.box(-7.07,-.7,18,1.88,6.73,1.78,vest,.3)
    m.box(-8.1,-.7,17.4,.28,1.35,1.46,trim)
    m.rod(-1,5,20,-6,7,14+pose,.73,leather,6)
    m.rod(-6,7,14+pose,-7,2,12,.73,leather,6)
    if(m.red){
      m.rod(-3.3,-3.3,21.6,-7.4,-5.57,16.1+pose,1.55,0xd5341a,4)
      for(let k=0;k<5;k++)m.rod(2+k,4.4,21-k*.6,2+k,4.4,22.5-k*.6,.61,brass,5)
      m.box(0,-4.3,32,5.9,1.62,1.77,0x5e493d,.34)
      m.rod(5.8,-.95,28.4,5.8,.9,30.9,.52,ivory,4)
    }else{
      m.box(9,3,20,5,3.42,1.27,tint(steel,.9),.32)
      for(let i=0;i<3;i++)m.box(11.5+1.2*i,3,22,.55,2.17,1.04,steel)
      m.rod(18.67,3,21.57,19.54,3,21.57,1.05,black)
      m.rod(7,3,24.23,10.1,3,24.23,1.22,panel)
      m.rod(10.1,3,24.23,10.54,3,24.23,.9,glow+sky)
    }
  }
  if(type==='heavy'||type==='commando'){
    // Replace the exposed chin with a respirator on armoured suits.
    m.box(4.31,0,21.75,3.52,7.75,3.27,panel,1.43,.13)
    m.rod(5,0,23,7,0,23,2,steel,9)
    m.rod(7,0,23,7.4,0,23,1.41,black,9)
    for(const side of [-1,1]){
      m.rod(5,side*2.2,23,3,side*5,21,1.17,dark,6)
      m.box(0,side*6,19,6,3,4.2,t,.4)
      m.box(-2,side*6,22,1.14,3.23,1.65,trim)
    }
  }
}

// A shared articulated skeleton keeps both hands on the actual equipment.
// Team patch and the identifying gear are deliberately visible from above.
function infantry(m,t,rocket,pose,type) {
  const tech=type==='engineer',marks=type==='sharpshooter',jump=type==='para'
  const rad=type==='radTrooper'
  const khaki=0x988463,field=0x4d6153,slate=0x516071,web=0x554737
  const vest=tech?(m.red?0xc3772d:0xdb9631):rad?0xc4a832:marks?field:jump?khaki:m.red?0x826342:field
  const cloth=tech?(m.red?0x544539:0x445669):rad?0x7e7334:marks?0x515a36:jump?0x777459:m.red?khaki:slate
  const stride=pose?5.35*pose:1.8
  const gear=m.red?brass:ice
  for(const s of [-1,1]){
    const boot=s*stride,step=pose===s?2.7:0,knee=boot*.54+1.45
    const y=s*2.45
    m.box(boot+.85,y,step,5.8,3.4,1.25,black,.8)
    m.box(boot+.85,y,step+1.25,5.5,3.4,1.6,0x4a3930,.9,.28)
    m.rod(boot,y,step+2,knee,y,7.6,1.74,cloth,7)
    m.rod(knee,y,7.45,s*.3,y*.88,13.2,2.25,cloth,8)
    m.rod(boot,y,step+1.9,boot*.62+knee*.38,y,step+3.7,1.88,0x594738,7)
    m.box(knee+.88,y,5.9,2.75,3.5,3.5,tint(cloth,.74),.6,.32)
    m.box(knee+2,y,6.4,.69,2,1.83,steel,.25)
    m.box(0,s*4.1,9.4,3.85,1.95,3.9,tint(cloth,1.2),.36)
    m.box(.3,s*4.1,12,3.82,2.14,.65,web)
  }
  m.box(0,0,11.8,6.4,8.85,2.6,web,1.2)
  m.box(3.3,0,12.1,1.2,2.4,1.6,brass,.2)
  m.box(.4,0,14,6.8,8.4,6.9,vest,1.6,-.34)
  m.box(.35,0,20.9,7.6,9.2,1.8,cloth,1.65,1.25)
  m.box(-4.3,0,14,3.6,7.5,8.2,tint(cloth,.74),.9)
  m.box(-5.2,0,15,2.5,6.8,5.7,t,.6)
  for(const s of [-1,1]){
    m.rod(2.2,3.5*s,22,4,2.1*s,14.1,.79,tech?ivory:web,5)
    m.box(4.2,2.6*s,14,1.65,3.35,3.5,tech?0xbc5723:tint(vest,1.15),.4)
    m.box(4.2,2.6*s,16.6,1.85,3.44,.59,tech?ivory:web)
    m.box(-5.3,s*2.5,14,2.7,.8,7.4,web)
    const elbow=tech?[1.5,6*s,16.8]:[2.3,6.2*s,16.55]
    const grip=tech?(s===1?[3.9,7.7,15.8]:[8.73,-6.4,19.35]):s===1?[6,3.6,19]:[9.18,1.64,19.7]
    m.rod(.3,s*4.6,20.8,...elbow,2.2,cloth,7)
    m.rod(...elbow,...grip,1.67,cloth,8)
    const sleeve=p=>grip.map((v,i)=>elbow[i]+(v-elbow[i])*p)
    m.rod(...elbow,...sleeve(.22),1.93,tint(cloth,.69),7)
    m.rod(...sleeve(.68),...sleeve(.79),1.91,web,7)
    m.rod(...sleeve(.8),...grip,1.72,tint(web,.73),8)
    m.rod(0,s*4.9,21.4,1.04,s*5.5,19.4,2.37,t,7)
    m.rod(1.04,s*5.52,19.6,1.26,s*5.69,18.85,2.29,tech?ivory:tint(cloth,.62),7)
    m.rod(...grip,grip[0]+1,grip[1],grip[2]+.34,1.8,web,7)
    m.box(.7,5.5*s,21.9,1.1,2,.5,gear)
  }
  fieldKit(m,t,type,rocket,pose,cloth,vest)
  const skin=m.red?0xce8961:0xd5976d
  m.drum(.66,0,21.6,3,2.55,skin)
  m.drum(1.8,0,22.8,2.42,2.9,skin,3.42)
  m.drum(1.2,0,24.5,3.63,4.8,skin,3.41)
  m.box(5,0,24.2,1.3,1.72,1.9,tint(skin,1.1),.51)
  m.box(4.39,0,23.7,1,2.24,.47,web)
  m.drum(1.5,0,25.3,4.03,1.85,0x322e2d)
  for(const s of [-1,1]){
    m.box(4.8,s*1.74,25.1,1.34,3.55,2.35,rubber,.61)
    m.box(5.41,s*1.74,25.5,.42,2.6,1.48,glow+(rocket||m.red?0xffab4b:0x7ecadc),.21)
    m.box(.32,s*3.92,23.4,3.14,1.45,4.16,tint(cloth,.68),.5)
    m.rod(.53,s*4.35,25.6,.53,s*4.89,25.6,1.36,steel,8)
  }
  if(m.red&&!tech){
    m.drum(.45,0,21.8,4.52,1.32,0xab3026)
    if(!type&&!rocket){
      m.box(-1,0,8.4,9,11.4,6.32,0x8a6c4f,2,1.4)
      m.box(-1,0,13,9.3,11.42,1.85,basalt,1)
      m.rod(-2,-5,22,4,4,14,.96,brass)
      m.rod(0,5,20,-7,5,14,1.5,t)
      m.drum(.5,0,27.3,5.8,4.4,0x44342b,5.32)
      m.box(0,0,30.5,10.8,10.2,3.03,t,2,.49,0x957452)
      m.box(5.76,0,28.14,1.75,4.86,3.6,t)
      m.box(6.73,0,29,.31,1.84,1.77,glow+gold)
      for(const s of [-1,1])m.box(0,s*4.75,23.1,5.6,2.1,6.8,0x49352e,.6)
    }
  }
  if(tech||rad||marks||type==='saboteur')return
  if(!jump&&(type||rocket||!m.red)){
    // Shaped combat helmet with a rolled lip, liner, rocker clips and
    // pressed longitudinal ribs. Keep the team stripe around the rim.
    m.drum(.48,0,27.22,5.44,.75,rubber,5.8)
    m.drum(.48,0,27.97,5.81,.69,t,5.26)
    m.drum(.43,0,28.66,5.26,1.76,t,4.9)
    m.drum(.31,0,30.42,4.91,1.47,cloth,4.13)
    m.drum(.24,0,31.89,4.12,.98,tint(cloth,1.16),2.6)
    m.drum(.21,0,32.87,2.62,.47,tint(cloth,1.28),1.15)
    m.box(4.43,0,27.62,3.52,6.43,.67,panel,1,.13)
    m.box(5.21,0,28.18,1.96,2.41,1.79,steel,.42)
    m.box(6.18,0,28.61,.32,1.69,.87,glow+ivory)
    for(const s of [-1,1]){
      m.rod(-3.83,s*2.22,30.3,-1,s*1.83,33,.54,gear,5)
      m.rod(-1,s*1.83,33,2.17,s*1.81,32.91,.54,gear,5)
      m.rod(2.17,s*1.81,32.91,4.57,s*2.22,30.37,.54,gear,5)
      m.box(-.73,s*4.8,27.82,2.09,1.44,2.9,panel,.42)
      m.box(-.73,s*5.54,28.3,1.18,.23,1.24,gear)
    }
  }
  if(type&&!jump)return specialist(m,t,pose,type)


  if(rocket&&!m.red){
    for(const z of [20,25]){
      m.rod(-10,6,z,15,6,z+1.5,3.1,steelBlue,4)
      m.rod(-8,6,z,-5,6,z+.2,3.5,t,4)
      m.rod(12,6,z+1.5,16,6,z+1.6,3.45,panel,4)
      m.rod(16,6,z+1.6,19,6,z+1.8,1.9,ivory)
      m.rod(19,6,z+1.8,21,6,z+2,1.5,red)
    }
    m.box(-4,6,21,5,6,8,t,1)
    m.box(-4,6,29,4,4,1,ice)
  }else if(rocket){
    m.rod(-9,5,21,13,5,24,3.4,rubber)
    m.rod(-9,5,21,-4,5,21.6,3.9,steel)
    m.rod(-3,5,21.8,6,5,23.1,3.5,vest)
    m.rod(9,5,23.5,13,5,24,3.8,steel)
    m.rod(12,5,24,17,5,24.6,2.9,gold)
    m.rod(17,5,24.6,21,5,25.1,2.2,red)
    for(const y of [-2,2]){
      m.drum(-6,y,14,2.1,10,dark)
      m.drum(-6,y,24,2.1,3,gold,1)
    }
  }else{
    m.box(7,3,19.5,12.5,3,3.7,rubber,.45)
    m.box(14,3,20.4,7.3,1.6,2.1,black)
    m.box(17.7,3,20,3,2.5,2.8,steel)
    m.box(7,3,23,5,1.5,1.9,black)
    m.box(9,3,16,3,2,4,dark)
    if(m.red){
      m.drum(10,3,17,3.1,4,basalt)
      m.rod(9,3,22,15,3,22,1.35,0x976046)
    }else m.rod(-5,3,22,-6,3,29,.45,black,4)
  }
}

function wheels(m,track,width,r) {
  for (const s of [-1,1])for(const x of track){
    m.rod(x,s*(width-5),r,x,s*width,r,r,black,12)
    m.rod(x,s*width,r,x,s*(width+.5),r,r*.66,steel,10)
    m.rod(x,s*(width+.5),r,x,s*(width+1),r,r*.48,dark,10)
    m.rod(x,s*(width+1),r,x,s*(width+1.2),r,r*.27,grey,8)
  }
}

function scout(m,t,antiAir=false) {
  if(m.red){
    m.box(0,0,8,34,21,8,0x8e7d5e,3,1.5)
    for(const s of [-1,1]){
      m.box(-2,s*11,12,27,4,6,t,1,1)
      for(const x of [-11,-4,3,10])m.box(x,s*11,12,2,4.4,6,steel)
      m.box(13,s*7,11,8,8,6,0x977b56,1,1)
    }
    m.box(-12,0,12,10,18,8,steel,1)
    m.rod(-13,0,20,-16,0,28,1.8,rubber)
  }
  // Six-wheel reconnaissance sled with a wraparound armoured windshield.
  wheels(m,[-11,-1.5,11],11.5,4.6)
  m.box(0,0,5,30,19,6,dark,2)
  m.box(0,0,11,30,19,3,t,2,1)
  m.box(2,0,14,19,16,5,glass,2,2.2)
  m.box(2,0,18,17,14,1,0x4b8ca7,2)
  m.box(2,0,19,17,15,1.5,steel,1)
  m.box(14,0,6,4,16,3,rubber,1)
  m.box(10,0,13,8,10,1.5,grey,1)
  m.box(9,0,14,3,2,6,dark,.6)
  for(const s of [-1,1]){
    m.box(15,6*s,9,2,3,2,glow+ivory)
    m.box(4,s*10,9.5,21,3.5,3.6,t,.4)
    m.box(-3,7*s,14,2,2,6,steel)
    m.box(-9,s*9,9.5,9,5,3,steel,1)
    m.box(-14,s*8,10,1.7,3,2,glow+red)
  }
  m.box(-10,0,12,7,15,4,dark,1)
  vents(m,-10,0,16,6,13,4)
  m.rod(-10,6,16,-11,6,28,.7,rubber,4)
  m.drum(0,0,20.5,5,1.2,rubber)
  // The air defence truck carries a rear sensor box and flank panniers.
  // The patrol car has a spare tyre, a roll cage and a low bumper guard.
  if(antiAir){
    m.box(-12,0,8,12,22,9,dark,1)
    m.box(-12,0,17,13,23,3,t,1,.8)
    vents(m,-12,0,20,9,15,5)
    for(const s of [-1,1]){
      m.box(-4,s*12,11,19,5,7,m.red?basalt:marine,1,.4)
      for(const i of [-1,0,1]){
        m.box(-4+6*i,s*12,17,4.87,5,1.93,t,.5)
        m.box(-4+6*i,s*14.35,12,2,.8,4,steel)
      }
      m.rod(-15,s*9,20,-16,s*9,28,1.1,steel,6)
      m.rod(-15,s*9,27,-16,s*9,34,.6,black,5)
      m.box(15.9,s*8,13,1.5,2.6,1.56,glow+gold)
    }
  }else{
    m.rod(-18,0,11.6,-14,0,11.6,5.17,black,14)
    m.rod(-18.3,0,11.6,-17.7,0,11.6,3.11,steel,10)
    m.rod(-18.6,0,11.6,-18.3,0,11.6,1.41,panel,8)
    m.rod(17,-9,9,17,9,9,1.32,dark,4)
    m.rod(17,-6,13,17,6,13,.89,steel,6)
    for(const s of [-1,1]){
      m.rod(17,4*s,7,17,4*s,13,.85,grey,5)
      m.rod(-7,8*s,20,8,8*s,20,.93,steel,5)
      m.rod(8,8*s,20,11.7,9*s,14,.95,dark,5)
      m.box(5.81,s*8.87,16.04,6.81,.71,1.2,glow+(m.red?gold:0x83c1cc))
      if(m.red){
        m.rod(18,7*s,15,18,7*s,17,1.21,glow+ivory)
        m.rod(17,-9,9,17,9,9,1.43,basalt,4)
      }
    }
  }
}

function scoutMount(m,t) {
  if(m.red){
    m.drum(0,0,20,7,8,t,6,steel,8)
    for(const y of [-2,2])m.rod(3,y,24,21,y,25,1.6,dark)
    return
  }
  m.box(0,0,21,9,8,4,t,1)
  m.box(4,0,25,2,6,1,grey)
  m.box(13,0,23,15,2,1.9,rubber)
  m.box(7,0,22,8,3.4,4,steel)
  m.box(19,0,22.5,4,3,3,black)
}

function tracked(m,t,arty,assault=false) {
  const w=arty?40:m.red?41:37
  const armor=arty ? 0xa29977 : m.red ? 0x9a8d7a : 0x82938a
  for(const s of [-1,1]){
    const y=s*11
    // Recessed bogies, continuous tracks, modular skirt and a forward light.
    m.box(0,y,0,w-5,6,5,rubber,1,-2)
    m.box(0,y,4,w,8,5,black,1)
    for(let i=-3;i<=3;i++){
      const x=i*(w-6)/6
      m.rod(x,y,4.8,x,15.2*s,4.8,3.3,dark)
      m.rod(x,y,4.8,x,15.5*s,4.8,2.6,steel)
      m.rod(x,y,4.8,x,15.9*s,4.8,1.4,rubber)
    }
    for(let i=-5;i<=5;i++)m.box(i*(w-3)/11,y,1,1.4,9.6,1.5,steel)
    m.box(-.5,y,9,w+1,8,3,armor,1,.6)
    for(let i=-2;i<=2;i++){
      m.box(i*w/5,s*13,8.5,w/5-.6,5.2,4.7,i===0||i===1?t:armor,.75,.5)
      m.box(i*w/5,s*13.7,11.2,3.7,4,1,dark)
    }
    m.box(w/2-2,y,11,4,5,2,t,.5)
    m.box(w/2,y,10,1.5,3,1.7,glow+ivory)
    m.box(1-w/2,y,11,1.5,4,1.5,glow+red)
    for(let i=0;i<3;i++)m.box(w/2,y,4+i*2,1.2,7,.8,steel)
    if(arty)m.box(-w/2+1,y,6,4,9,9,steel,.6)
  }
  m.box(0,0,4,w-2,19,6,dark,3)
  m.box(-.2,0,10,w,21,5,armor,3,3)
  m.box(15,0,12,7,7,2,t,1,.7)
  m.box(12,0,15,4,6,1,dark,1)
  m.box(13,0,16,2,4,1,glow+sky)
  vents(m,-13,0,15,6,15,5)
  for(const s of [-1,1]){
    m.box(-12,10*s,12,8,4,3.2,steel,.8)
    m.rod(-16,7*s,12,-20,7*s,13,1.6,rubber,6)
    m.rod(-14,10*s,13,-7,10*s,13,1.8,t,6)
    m.rod(17,s*7,11,13,s*7,15,1,zinc)
  }
  m.drum(0,0,15,10,2,rubber)
  m.drum(0,0,17,9.5,.8,dark)
  // Split the silhouettes below the turret. The assault vehicle gets
  // vertical cheek armour, artillery a cradle and a pair of jack legs.
  for(const s of [-1,1]){
    const y=s*13
    if(assault){
      m.box(-1,y,6,38,9,6,steel,2,.4)
      for(let i=-1;i<=1;i++){
        const x=i*11
        m.box(x,y,10,10.4,10,5,t,1.31,.76)
        m.box(x,s*17.4,9,8,1.37,4.6,panel,.42)
        m.box(x,s*18,11,4.3,.7,.85,m.red?buff:ice)
        m.box(x,y,15,6,4.6,.7,m.red?basalt:marine,.3)
      }
      m.box(17,10*s,7,7.8,13,6,armor,1.13,1.06)
      m.box(20.9,10*s,8,1,7,2.15,glow+ivory)
      m.box(18.3,10*s,13,3.7,8,1.65,t,.7)
      m.rod(20.4,0,8,20.4,15*s,8,1.39,dark,4)
    }else if(arty){
      m.box(-17,s*14,9,9,6,8,steel,1)
      m.rod(-14,s*12,15,-22,s*17,5,2.2,t,6)
      m.rod(-18,s*14.4,10,-24,s*18.5,4,1.24,zinc,6)
      m.box(-24,s*18,2,6,6,2.43,black,.6)
      m.box(12,s*12,13,11,7,3,armor,.8)
      m.box(12,s*12,16,10,6,.9,dark)
      for(let i=-1;i<=1;i++)m.box(12+i*3,s*12,16.9,1,6,.8,grey)
      m.box(-3,y,13,15,5.5,2.84,t,1,.4)
    }else if(m.red){
      // Ribbed stand-off skirts, angled nose armour and rear fuel tanks.
      m.box(-.45,15*s,7,36,4.5,5.6,basalt,1)
      for(let i=-2;i<=2;i++){
        const x=i*7
        m.box(x,s*16,8,6.4,4.3,5.77,i%2?0xad916c:t,.57,.42)
        m.box(x,s*18.1,9,1.27,.7,3.43,grey)
      }
      m.rod(-20,2*s,11,-20,13*s,11,3.65,0x785a37,10)
      for(const y of [3,10])m.rod(-20,y*s,11,-20,(y+1.32)*s,11,3.92,dark,10)
      m.rod(20.52,1.5*s,12,20.52,13*s,12,1.55,t,4)
      m.box(20.5,11*s,11.55,.71,3,1.87,glow+ivory)
    }else{
      // Tapered prow and slatted side screens on the light hull.
      m.rod(18.5,s*11,7,21,0,8,1.75,marine,5)
      m.rod(18.5,s*8,10,15.5,s*7,14.4,1.59,t,4)
      for(const x of [-14,-7,0,7,14]){
        m.box(x,s*15.6,9.2,5.6,1.14,2.67,marine,.23,.21)
        m.box(x,s*16.1,10.3,3.23,.36,.81,ice)
      }
      m.rod(-17,s*3,13,-17,s*10,13,1.9,panel,6)
      m.box(-16,11*s,13,5,5,2.26,marine,.63)
      m.box(-16,11*s,15.2,4.1,4.1,.96,t,.47)
    }
    // Shackle loops under the driver's position.
    m.rod(w*.5-1,s*3.8,7,w*.5+1,s*4.3,6,.73,steel,6)
    m.rod(w*.5+1,s*4.3,6,w*.5-1,s*5.6,7,.73,grey,6)
  }
}

function trackedMount(m,t,arty){
  if(m.red&&arty){
    // Articulated bank of eight launch rails.
    m.drum(0,0,17,12,6,rubber)
    m.box(-2,0,23,15,20,4,t,2)
    for(const s of [-1,1]){
      m.rod(-6,s*10,20,5,s*10,32,1.8,steel)
      m.rod(9,s*9,18,5,s*9,32,1.3,zinc)
    }
    for(const y of [-9,-3,3,9])for(const h of [0,6]){
      m.rod(-14,y,24+h,16,y,36+h,4,0x59614f,4)
      m.rod(-11,y,25+h,-8,y,26+h,4.2,t,4)
      m.rod(13,y,35+h,16,y,36+h,4.35,t,4)
      m.rod(15,y,36+h,17,y,36.5+h,3.3,black,6)
      m.rod(17,y,36.5+h,18,y,37+h,1.65,gold)
    }
    return
  }
  if(m.red){
    m.box(-2,0,17,31,25,8,0x7a7262,4,1.5)
    m.box(-3,0,25,26,23,4,t,3,1)
    m.box(-3,0,29,22,19,2,0x9a8d76,2,1)
    for(const s of [-1,1]){
      m.box(-3,s*11,19,21,5,7,t,1,1)
      m.box(6,s*10,24,7,4,4,steel,1)
      for(let j=0;j<3;j++)m.box(-9+j*4,s*13,20,2,2,5,grey)
      m.rod(7,s*4.3,23,19,s*4.3,23.5,3.45,dark)
      m.rod(17,s*4.3,23,35,s*4.3,24,2.24,grey)
      m.rod(16,s*4.3,23,19,s*4.3,23,3,t)
      m.rod(32,s*4.3,24,38,s*4.3,24.35,2.74,rubber)
      m.rod(32,s*4.3,24,34,s*4.3,24.1,2.9,gold)
    }
    m.drum(-6,3,31,5.2,1.2,rubber)
    m.drum(-6,3,32,4,1,t)
    m.box(3,-4,31,6,5,1.8,dark)
    m.box(5,-4,32,2,4,1,glow+gold)
    antenna(m,-11,-6,29,9)
    // Armoured mantlet sleeves and a commander’s periscope.
    for(const side of [-1,1]){
      m.box(11,side*5,21,5,8,6,0x847968,1.26,.75)
      m.rod(24,side*4.3,23.78,25.82,side*4.3,23.8,2.5,steel)
      m.rod(38,side*4.3,24.34,38.3,side*4.3,24.36,1.45,black,8)
      m.rod(-16,side*7,25,-16,side*11,25,2.5,basalt,8)
      for(let i=0;i<3;i++)m.rod(1+i*3,side*11,26,3+i*3,side*13,29,1.17,rubber,7)
    }
    m.drum(-6,3,33,3.1,1.5,basalt)
    m.box(-4,3,34,2,4.8,2.11,grey,.36)
    m.box(-2.91,3,34.8,.4,3,1.12,glow+gold)
    vents(m,-8,-5,31,6,7,3)
    return
  }
  const armor=arty?0xa29977:m.red?0xa8947e:0x879b95
  if(arty){
    m.box(-3,0,17,19,19,7,armor,2,.7)
    for (const s of [-1,1]){
      m.box(-2,s*8,19,17,5,8,t,1,1)
      m.rod(-3,6*s,24,6,6*s,27,2.4,dark)
      m.box(-7,s*7,27,7,6,3,armor,1)
      m.rod(4,5*s,24,15,4*s,31,1.5,zinc)
    }
    m.rod(0,0,25,17,0,32,4.2,dark)
    m.rod(9,0,29,34,0,38,2.65,grey)
    m.rod(27,0,35.5,30,0,36.6,3.2,t)
    m.rod(32,0,37,39,0,40,3.6,rubber)
    m.rod(33,0,37.5,35,0,38.5,3.9,gold)
    m.box(-8,0,24,8,10,6,dark,1)
    m.box(-8,0,30,6,9,1,steel,.6)
    antenna(m,-8,-6,26,12)
  }else{
    // Sloped plates over a broad turret basket with independently aimed gun.
    m.box(-2,0,17,25,21,6,t,4,2)
    m.box(-2,0,23,21,17,3,armor,3,1.75)
    for(const s of [-1,1]){
      m.box(-4,s*9,19,16,4,4.5,t,1,.8)
      m.box(-10,s*6,22,5,4,4.5,steel,.6)
      m.box(5,s*7,23,5,5,3,t,1,.9)
      m.rod(4,s*8,23,7,s*9,25,1.3,dark)
      m.rod(6,s*8,22,9,s*9,24,1.2,dark)
    }
    m.drum(-4,2,26,4.4,1.6,rubber)
    m.drum(-4,2,27.6,3.6,1.3,grey)
    m.drum(-4,2,28.9,2.5,.6,t)
    m.rod(6,0,21,15,0,22,3.8,dark)
    m.rod(11,0,21.5,18,0,22.3,3.1,steel)
    m.rod(13,0,22,15,0,22.2,3.35,t)
    m.rod(17,0,22.3,34,0,23.7,2.1,grey)
    m.rod(29,0,23.2,32,0,23.5,2.4,steel)
    m.rod(32,0,23.5,37,0,24,2.8,rubber)
    m.box(3,-3,26,4,5,2,dark,.6)
    m.box(4.5,-3,27,1.4,4,1.2,glow+sky)
    m.rod(-8,-6,25,-9,-7,35,.62,rubber,5)
    m.box(-13,0,21,4,13,4,steel,1)
    m.box(-13,0,25,4,15,1.47,marine,.5)
    m.box(-13,0,26.47,2,9,.85,t)
    for(const y of [-6,6])m.box(-13,y,25,1.27,1.6,2.31,zinc)
    m.rod(19.8,0,22.5,21.71,0,22.61,2.51,marine,8)
    m.rod(34,0,23.66,35,0,23.84,3.03,t,8)
    m.rod(36.9,0,24,37.36,0,24,1.76,black,8)
    m.rod(-5,2,29.7,-4,2,33.31,1.15,dark)
    m.box(-3.66,2,32.2,6.43,2.63,1.86,marine,.46)
    m.rod(-1,2,33,5.79,2,33,.79,rubber,6)
    m.box(-5.89,4.03,31.26,3.46,1.86,2.93,t,.42)
  }
}

function harvest(m,t,loaded) {
  if(m.red)for(const s of [-1,1]){
    m.box(0,s*15,10,37,3,8,0x67564a,1,1)
    m.box(-1,s*13,3,40,6,7,rubber,1)
    for(let i=-3;i<=3;i++){
      m.rod(5*i,s*13,5,5*i,s*16.3,5,3.1,dark)
      m.rod(5*i,s*16.3,5,5*i,s*16.8,5,2.1,steel)
    }
    for(let i=0;i<3;i++)m.box(14-i,s*9,14+i*3,10,4,2,0x846b4c,1)
    for(let j=-2;j<=2;j++)m.box(7*j,s*16,11,6,2,6,j%2?t:0xb79d7c,1)
  }
  wheels(m,[-12,-2,11],13,5)
  m.box(0,0,6,36,22,5,dark,2)
  m.box(11,0,11,12,22,4,t,1)
  m.box(10,0,15,10,20,6,glass,1,1.5)
  m.box(15,0,15,1,17,2,0x5193b1)
  m.box(15,0,15,1.5,1,6,steel)
  m.box(16,0,10,1.5,9,4,rubber)
  for(let i=-1;i<=1;i++)m.box(17,i*2.5,10,.75,.75,3.4,steel)
  for(const s of [-1,1]) {
    m.box(16,s*7,14,1.5,2,7,gold)
    m.box(17,s*9,10,2,4,3,glow+ivory)
    m.box(7,s*10,14,3,1.6,8,gold)
    m.rod(1,s*12,10,1,s*12,25,1.2,steel)
    m.drum(1,s*12,22,1.7,3,dark,1.7,rubber,8)
    m.rod(12,s*11,11,20,s*11,5,1.1,grey)
    m.box(10,s*10,10,8,4,3,t,.5)
    m.box(12,s*10,13,3,1.5,4,steel)
    m.box(-18,s*7,10,3,4,6,dark)
    m.box(-19,s*7,14,2,3,2,glow+red)
  }
  m.box(11,0,21,12,21,2,t,1)
  vents(m,8,0,23,4,13,4)
  m.box(13,0,23,3,8,1.7,gold)
  for(const s of [-1,1]){
    m.rod(17,s*10,15,14,s*8,21,1.15,dark,6)
    m.rod(7,s*10,19,8,s*13,20,.79,steel)
    m.box(8,s*13,18,2.12,1.74,3.23,panel,.34)
    m.drum(13,s*7.9,23,1.67,1.18,black)
    m.drum(13,s*7.9,24.18,1.44,1.84,glow+gold)
    m.rod(7,s*10,11,18,s*13,4,1.33,dark)
    m.rod(18,s*13,4,22,s*13,4,1.61,gold)
  }
  m.box(-8,0,11,19,20,7,gold,1,-2)
  m.box(-8,0,18,24,25,3,t,1)
  m.box(-8,0,21,20,21,.6,rubber,1)
  for(const s of [-1,1]) for(let j=0;j<4;j++) m.box(-16+5.5*j,s*11.8,13,2,2,6,steel)
  if(loaded) for(let j=0;j<15;j++) {
    const x=(j%4)*4.4-6,y=Math.floor(j/4)*4.6-7
    const h=9-Math.hypot(x,y)*.55+1.6*Math.sin(11*j)
    const ore=loaded===2?[0x65e2cf,0xf372f7,0x547cff][j%3]:gold
    m.drum(-8+x,y,21.5,3,h,tint(ore,.7),1.8,ore,5)
    m.drum(-8+x,y,21.5+h,1.8,2,ore,.6,ivory,5)
  }
  m.box(2,0,20,6,18,7,dark,1)
  m.drum(0,0,26,5,3,t,4)
  if(m.red){
    m.box(22,0,4,4,31,9,basalt,1)
    m.box(24,0,10,3,31,4,t,1)
    for(let j=-3;j<=3;j++)m.box(24,j*4,1,4,2,6,steel,1)
    return
  }
  m.rod(20,-12,5,20,12,5,4.6,steel)
  for(let y=-11;y<=11;y+=4.4) m.rod(20,y,5,20,y+1.3,5,5,gold)
}

function harvesterGun(m,t){
  m.drum(0,0,29,4.8,4,t,4,steel,8)
  m.rod(3,0,30,14,0,31,1.15,rubber)
  m.rod(4,0,30,8,0,30.3,1.75,steel)
  if(m.red)m.box(-2,0,32,5,7,2,black,1)
  m.box(1,-1,33,4,3,2,panel,.53)
  m.box(2.67,-1,33.48,.92,2,1.12,glow+gold)
}

function helicopter(m,t) {
  // Curved windshield frames and a chin-mounted sight on both airframes.
  const front=m.red?21:18
  for(const q of [-1,1]){
    m.rod(front-6,4.1*q,17.2,front,3.5*q,11,.89,steel,5)
    m.rod(front-8,4.1*q,17.4,front-5.54,4.1*q,17.38,.92,m.red?gold:ice,5)
    m.rod(front-1,4.1*q,8,front-6,5.8*q,9,.78,t,5)
    m.rod(-11,q*8,15,-6,q*8,15,1.8,panel,6)
  }
  m.rod(front-1,0,9,front+2.22,0,9,2.94,panel)
  m.rod(front+2.22,0,9,front+2.64,0,9,1.68,glow+(m.red?gold:sky))
  if(m.red){
    // Armoured coaxial rotorcraft. Twin booms carry the tailplanes,
    // counter-rotating rotor discs eliminate the vulnerable tail rotor.
    m.box(-1,0,4,34,17,11,0x7e755c,4,1)
    m.box(-2,0,12,30,18,5,t,3,1)
    m.box(12,0,8,20,17,10,glass,4,2)
    m.box(11,0,18,12,13,2,basalt,3)
    m.box(20,0,12,2,11,2,0xfbb55e)
    m.box(19,0,8,5,14,3,t,1)
    m.box(21,0,10,2,6,2,brass)
    m.rod(17,0,8,26,0,7,2.2,basalt)
    for(const s of [-1,1]){
      m.rod(18,7*s,10,15,6*s,19,1.1,grey)
      m.rod(-18,s*6,15,3,s*6,15,4,0x817866)
      m.rod(-19,s*6,15,-13,s*6,15,4.3,basalt)
      m.rod(-20,s*6,15,-18,s*6,15,3,black)
      m.rod(-7,s*6,15,-2,s*6,15,4.3,t)
      m.rod(-10,s*6,9,-32,s*7,13,2.2,steel)
      m.box(-30,s*7,12,8,4,9,t,1,1)
      m.box(-31,s*7,21,6,3,2,brass)
      m.box(0,s*14,9,11,19,3,0x9d9078,2)
      m.box(-1,s*22,10,9,5,3,t,1)
      m.box(0,s*23,13,3,2,1,glow+(s===1?red:sky))
      for(const offset of [13,20]){
        const y=s*offset
        m.rod(-5,y,7,10,y,7,3.8,basalt)
        m.rod(3,y,7,8,y,7,4.25,t)
        m.rod(8,y,7,11,y,7,3.9,rubber)
        for(const dy of [-1.5,1.5])m.rod(11,y+dy,7,12,y+dy,7,1.4,0xdf912a)
      }
      for(const x of [-10,11]){
        m.rod(x,s*5,6,x,s*9,3,1.1,black)
        m.rod(x,s*8,2.7,x,s*10,2.7,2.7,black)
      }
    }
    m.box(-29,0,13,7,21,2,0x8b8165,1)
    m.drum(0,0,15,2.6,17,steel)
    m.drum(0,0,23,4,2,t)
    m.drum(0,0,31,4,2,brass)
    m.effect('rotor',0,0,24,-1)
    m.effect('rotor',0,0,32,1)
    return
  }
  m.box(-1,0,3,28,13,7,dark,4,-1)
  m.box(-2,0,10,27,16,6,t,4,1)
  m.box(10,0,8,17,13,9,glass,4,2)
  m.box(9,0,17,10,9,2,steel,2)
  m.box(15,0,16,3,7,1,sky)
  m.box(18,0,9,1,8,3,0x4b8599)
  m.rod(19,0,8,16,0,17,.8,steel,4)
  m.box(17,0,5,5,10,4,grey,1)
  m.box(19,0,7,2,4,2,glow+ivory)
  m.drum(18,0,3,2.8,3,dark,2.8,black,8)
  m.rod(14,0,5,24,0,4,1.55,rubber)
  m.rod(-8,0,10,-34,0,14,3.2,steel)
  m.box(-33,0,14,8,3,10,t,1,1)
  m.box(-33,0,24,6,2,2,gold)
  m.box(-30,0,14,5,20,2,dark,1)
  m.rod(-28,0,13,-25,0,12.5,3.4,t)
  m.rod(-24,0,12.5,-22,0,12,3.4,ivory)
  m.effect('tail',-33,2,19)
  for(const s of [-1,1]) {
    m.rod(4,s*7,9,6,s*5,18,.86,steel,4)
    m.rod(12,s*6,9,12,s*5,17,.75,grey,4)
    m.box(-2,s*11,9,9,17,2,grey,1)
    m.box(-2,s*11,11,8,4,1,t,.5)
    m.rod(-8,s*17,8,8,s*17,8,2.6,dark)
    m.rod(3,s*17,8,7,s*17,8,2.75,t)
    m.rod(7,s*17,8,9,s*17,8,2.5,steel)
    m.rod(9,s*17,8,10,s*17,8,1.4,black)
    m.rod(-7,s*13,7,7,s*13,7,1.5,ivory,6)
    m.rod(7,s*13,7,9,s*13,7,1.4,red,6)
    m.box(-3,s*19,11,2,2,1.7,glow+(s===1?red:sky))
    m.rod(-13,s*5,16,4,s*5,16,3.5,grey)
    m.rod(-15,s*5,16,-11,s*5,16,2.7,rubber)
    m.rod(-13,s*5,16,-11,s*5,16,3.4,t)
    m.rod(-10,s*5,16,-5,s*5,16,3.7,steel)
    m.rod(4,s*5,16,5,s*5,16,2.6,rubber)
    for(const x of [-9,9]) m.rod(x,s*4,5,x,s*8,0,.9,rubber)
    m.rod(-12,s*8,0,12,s*8,0,1,rubber)
  }
  m.drum(0,0,15,2.5,8,rubber)
  m.drum(0,0,23,4,2,grey)
  m.effect('rotor',0,0,25)
}


// Heavy industry uses brick, dark rolled steel, inset bands and amber lighting.
// In mirror matches the architecture stays put while the paint changes.
const masonry=0x915342, basalt=0x514948, buff=0xc6b79a, brass=0xb67938
const steelBlue=0x748693, marine=0x52606c, ice=0x93b0bc, panel=0x2b3943
function warehouse(m,x,y,z,w,d,h,c,t){
  const cut=Math.min(4,w*.14,d*.14)
  m.box(x,y,z,w+2,d+2,5,dark,cut,1)
  m.box(x,y,z+5,w,d,h-11,c,cut)
  m.box(x,y,z+h-6,w+1,d+1,4,t,cut)
  m.box(x,y,z+h-2,w+3,d+3,2,basalt,cut,0,grey)
  m.box(x,y,z+h,w-4,d-4,.3,steel,cut)
  for(let dir=0;dir<2;dir++){
    const r=(dir?d:w)/2, span=dir?w:d, n=Math.max(1,Math.floor((span-4)/9)),step=(span-2*cut)/n
    const put=(u,v,k,a,b,j,paint)=>m.box(x+(dir?v:u),y+(dir?u:v),z+k,dir?b:a,dir?a:b,j,paint)
    for(let i=0;i<n;i++){
      const pos=(i+.5-n*.5)*step
      put(r,pos-step/2,5,2.5,2,h-10,m.red?sand:steel)
      for(let j=h-15;j>=5;j-=11){
        put(r,pos,j,1.7,step*.63,6.1,black)
        put(r+.7,pos,j+1,1,step*.54,4.5,m.red?0x9d5832:glass)
        put(r+.9,pos,j+4,1,step*.54,1.6,glow+(m.red?0xffb345:sky))
        put(r+1.1,pos,j+.4,1,.7,5.6,basalt)
      }
    }
  }
}

function railing(m,x,y,z,w,paint=gold){
  for(const h of [3.6,7])m.rod(x,y-w/2,z+h,x,y+w/2,z+h,.61,paint,4)
  const n=Math.ceil(w/9)
  for(let j=0;j<=n;j++)m.rod(x,y+w*(j/n-.5),z,x,y+w*(j/n-.5),z+7,.72,dark,4)
}
function hoist(m,x,y,z,h,r,c){
  const n=Math.ceil(h/11)
  for(const s of [-1,1]){
    const v=y+s*r
    for(const d of [-1,1])m.box(x+d*r,v,z,2,2,h,c)
    for(let i=0;i<n;i++){
      const side=(i%2?1:-1)*r
      m.rod(x-side,v,z+i*h/n,x+side,v,z+(i+1)*h/n,1,c,4)
      m.rod(x+s*r,y-side,z+i*h/n,x+s*r,y+side,z+(i+1)*h/n,1,c,4)
    }
  }
  m.box(x,y,z+h,2*r+4,2*r+4,3,dark,1,0,grey)
}
function ridgedRoof(m,x,y,z,w,d,r,c,t){
  const step=d/14
  for(let k=0;k<14;k++){
    const v=(k+.5)*step-d/2, h=r*Math.sqrt(1-4*v*v/d/d)
    m.box(x,y+v,z,w,step+.6,h,k%2?c:tint(c,.85))
  }
  for(let i=-2;i<=2;i++){
    const a=x+i*(w-4)/4
    for(let j=0;j<12;j++){
      const p=b=>[a,y+Math.cos(b*Math.PI/12)*d/2,z+r*Math.sin(b*Math.PI/12)]
      m.rod(...p(j),...p(j+1),2,i%2?grey:t,5)
    }
  }
}
function guard(m,x,y,z,h,w,t){
  m.box(x,y,z,w+4,w+4,7,basalt,2,2)
  m.box(x,y,z+7,w,w,h-12,masonry,2,1)
  for(const s of [-1,1]){
    m.box(x+w/2,y+s*w*.33,z+5,3,3,h-8,grey,1,1)
    m.box(x+s*w*.33,y+w/2,z+5,3,3,h-8,grey,1,1)
  }
  m.box(x,y,z+h-6,w+2,w+2,4,t,2)
  m.box(x,y,z+h-2,w+4,w+4,2,dark,3)
  m.box(x,y,z+h,w,w,7,black,2)
  m.box(x,y,z+h+3,w+.4,w+.4,2.2,glow+gold,2)
  for(let j=-1;j<=1;j++)for(const a of [0,1]){
    m.box(x+(a?w*.5:j*w*.33),y+(a?j*w*.33:w*.5),z+h,2,2,7,basalt)
  }
  m.box(x,y,z+h+7,w+5,w+5,3,steel,3,1)
  m.box(x,y,z+h+10,w+3,w+3,7,t,2,w*.33,brass)
  beacon(m,x,y,z+h+17)
}

function citadel(m,t){
  // Tiered command keep, offset staff wing and the two gatehouses.
  warehouse(m,-13,-15,5,96,92,36,masonry,t)
  for(let i=0;i<2;i++){
    m.turn(i*TAU/4)
    const sy=i?-1:1
    warehouse(m,9,sy*46,5,92,28,27,masonry,t)
    for(const x of [-12,23])fan(m,x,sy*46,32,8)
    for(let j=0;j<5;j++)m.box(-27+15*j,sy*60,5,6,6,22,basalt,1,1)
    m.box(12,sy*60,27,75,4,3,grey,1)
    m.box(63,sy*9,5.6,23,49,.6,rubber)
    for(let j=-1;j<=1;j++)m.box(61,sy*9+j*12,6.2,20,2,.5,gold)
    guard(m,47,-sy*42,5,53,26,t)
    powerline(m,47,-sy*42,72,4,-sy*30,94,12)
    for(let j=0;j<4;j++){
      const x=4+j*7,y=-sy*50
      m.drum(x,y,42,3.25,9,steel)
      m.drum(x,y,51,3.4,2,black)
    }
    railing(m,55,-sy*7,35,40,brass)
  }
  m.turn(0)
  // Main frontage in dressed stone with recessed vertical slit windows.
  warehouse(m,22,17,5,59,64,38,0x985844,t)
  m.box(21,18,43,51,54,5,basalt,5,1,steel)
  hangar(m,52,9,6,31,21,t,true)
  m.box(53,9,31,12,43,4,dark,1,1,grey)
  for(const s of [-1,1])m.box(58,9+s*18,6,7,7,26,buff,1,1)
  m.side(()=>{
    hangar(m,50,-10,13,24,15,t)
    stairs(m,54,-10,5,27,6)
  })
  guard(m,52,52,5,39,26,t)
  hatch(m,15,36,48,6,t)
  vents(m,36,5,48,14,25,7)
  m.box(-13,-14,39,68,67,9,basalt,7,3)
  m.box(-13,-14,48,61,58,31,masonry,4,2)
  m.box(-13,-14,79,60,57,5,t,3,1)
  m.box(-13,-14,84,63,60,4,steel,5,2,buff)
  m.box(-13,-14,88,51,50,6,basalt,5,2)
  for(let j=0;j<2;j++){
    m.turn(j*TAU/4)
    const q=j?13:-14
    for(let k=-3;k<=3;k++){
      const y=q+8*k
      m.box(16,y,49,6,3,31,sand,.6,.7)
      if(k===3)continue
      m.box(16,y+4,52,3,5,23,0x301c16)
      m.box(17.5,y+4,54,1,2,19,glow+0xffb347)
      for(let h=58;h<75;h+=6)m.box(18,y+4,h,1,4,1.25,dark)
    }
    m.box(17,q,73,5,20,8,basalt,2)
    m.box(20,q,74,1,8,6,t)
    m.box(21,q,76,1,11,1.5,gold)
    railing(m,14,q,88,53,buff)
  }
  m.turn(0)
  // Signal spire with four shoulder turrets and a narrow enamel roof.
  m.box(-13,-14,94,39,39,13,0x8c4532,3,1)
  for(let j=0;j<4;j++){
    const x=-13+(j&1?20:-20),y=-14+(j&2?20:-20)
    m.box(x,y,89,10,10,17,masonry,1,1)
    m.box(x,y,106,10,10,7,t,1,3)
    m.drum(x,y,113,1.6,4,gold,.5)
  }
  m.box(-13,-14,107,40,40,4,basalt,3,-1,grey)
  m.box(-13,-14,111,39,39,6,t,3,3)
  m.box(-13,-14,117,34,34,3,buff,3,3)
  m.box(-13,-14,120,27,27,14,t,3,10)
  m.drum(-13,-14,134,4,4,brass,3)
  pole(m,-13,-14,138,33,true)
  for(let i=0;i<2;i++){
    m.turn(i*TAU/4)
    m.box(6,i?13:-14,96,2,24,10,black)
    for(let k=-2;k<=2;k++)m.box(7,(i?13:-14)+k*4.5,98,1,2.7,6,glow+0xffca77)
  }
  m.turn(0)
}

function steamStation(m,t){
  // Three striped economiser stacks on a low boiler hall.
  warehouse(m,-7,-9,5,49,46,24,masonry,t)
  for(const [x,y,h] of [[-23,2,52],[-14,-19,72],[6,-14,51]]){
    m.drum(x,y,29,10.5,8,dark,9)
    m.drum(x,y,37,9.5,3,t)
    for(let j=0;j<7;j++){
      m.drum(x,y,40+j*h/7,8.5-.45*j,h/7,j%2?buff:t,8.05-.45*j)
    }
    m.drum(x,y,40+h,6,2,steel,6,black)
    m.effect('smoke',x,y,h+42,5)
    beacon(m,x+4,y-1,h+40)
  }
  for(const y of [-18,4,25]){
    m.drum(23,y,5,10,5,basalt)
    m.drum(23,y,10,9,20,brass,8)
    for(let j=0;j<5;j++)m.drum(23,y,12+j*4,9.3,1.6,steel)
    m.drum(23,y,30,9,5,t,6,grey)
    m.drum(23,y,35,4,3,dark)
    if(y===25)continue
    m.rod(23,y,37,23,y,46,2.4,brass)
    m.rod(23,y,46,7,y,46,2.4,brass)
    m.rod(7,y,46,7,y,29,2.4,brass)
    m.box(32,y,10,3,4,16,rubber)
    m.box(34,y,13,1,2,10,glow+0xffae1b)
  }
  warehouse(m,-9,24,5,41,17,19,basalt,t)
  for(let j=-24;j<=8;j+=8){
    m.drum(j,24,24,2,10,black)
    for(let i=0;i<3;i++)m.drum(j,24,27+i*3,3.4,1,sand)
    m.drum(j,24,34,1.6,3,gold)
    if(j<8)powerline(m,j,24,37,j+8,24,37,2)
  }
  m.box(23,25,36,18,18,3,gold,2)
}

function foundry(m,t){
  // Bellied blast furnace with hot metal channel and a bank of stoves.
  warehouse(m,-19,-17,5,65,57,31,masonry,t)
  const x=-16,y=-7
  m.drum(x,y,35,28,9,rubber,30)
  m.drum(x,y,44,28,29,0x994721,20)
  m.drum(x,y,73,21,5,t,23)
  m.drum(x,y,78,22,8,brass,16)
  m.drum(x,y,86,18,3,grey,18,black)
  m.drum(x,y,89,13,1,red,13,glow+0xff8718)
  m.effect('forge',x,y,90)
  for(let i=0;i<12;i++){
    const a=i*TAU/12, dx=Math.cos(a),dy=Math.sin(a)
    m.rod(x+28*dx,y+28*dy,44,x+20*dx,y+20*dy,75,1.7,dark)
    m.rod(x+31*dx,y+31*dy,34,x+29*dx,y+29*dy,53,1.4,steel)
    m.drum(x+29*dx,y+29*dy,54,2,2,glow+gold)
  }
  m.drum(x,y,53,30,4,dark,29)
  m.drum(x,y,62,24,3,t)
  for(const [a,b,h] of [[-39,24,66],[-40,41,53],[10,-42,60],[30,-42,41]]){
    m.drum(a,b,5,10.2,h,0x88513b,9)
    for(let j=1;j<5;j++)m.drum(a,b,4+j*h*.22,10,2,j%2?dark:t)
    m.drum(a,b,h+5,9,5,basalt,6)
    chimney(m,a,b,h+10,5,31)
    m.rod(a,b,h, x,y,67,3.4,steel)
  }
  for(const s of [-1,1]){
    m.box(31,2+s*14,5,47,8,9,basalt)
    m.box(31,2+s*14,14,48,8,4,t)
    m.box(17,2+s*14,18,8,8,29,steel)
    m.rod(5,2+s*8,51,45,2+s*8,15,2,dark)
    m.box(34,2+s*17,18,27,1.6,2,gold)
  }
  for(let j=0;j<17;j++){
    m.box(5+j*2.5,2,47-j*2.15,3.5,14,4,0x8c270b,0,0,glow+(j%2?0xffa316:0xff6906))
  }
  m.drum(43,2,6,11,10,rubber,13)
  m.drum(43,2,16,11,1,gold,11,glow+0xff9e21)
  m.effect('forge',43,2,17)
  warehouse(m,1,36,5,53,27,28,masonry,t)
  vents(m,-3,36,33,29,17)
  fan(m,19,36,33,6)
  hoist(m,40,-23,5,47,7,steel)
  beacon(m,40,-23,55)
  hangar(m,28,36,6,16,15,t)
}

function ironworks(m,t){
  warehouse(m,-3,-10,5,89,71,36,masonry,t)
  ridgedRoof(m,-3,-10,41,92,74,23,0x585858,t)
  hangar(m,42,-10,6,41,29,t,true)
  m.box(50,-10,5.5,17,47,.8,dark)
  for(const s of [-1,1]){
    m.box(49,-10+s*18,6,17,2,1,gold)
    m.box(50,-10+s*26,6,10,8,21,steel,1)
    m.box(50,-10+s*26,27,9,8,5,t,1)
    m.box(55,-10+s*26,23,2,5,3,glow+gold)
    for(let i=0;i<6;i++)m.box(i*3+42,-10+s*11,6.5,1,5,.5,zinc)
  }
  warehouse(m,-8,38,5,80,22,23,masonry,t)
  for(const x of [-33,-10,13]){
    m.drum(x,38,28,9,6,steel,7)
    chimney(m,x,38,33,6,61-x*.34)
    m.drum(x,38,54,7,2,t)
    if(x<13)m.rod(x,38,37,x+23,38,37,3.6,brass)
    m.rod(x,38,46,x,27,46,3,steel)
    m.rod(x,27,46,x,17,55,3,steel)
  }
  for(let j=-1;j<=1;j++){
    const x=4+24*j
    m.box(x,-10,64,14,20,5,basalt,1)
    vents(m,x,-10,69,11,18,5)
  }
  guard(m,39,38,5,39,22,t)
  m.effect('weld',48,-14,17)
  m.effect('weld',46,-4,14)
  railing(m,39,-10,43,46)
  pole(m,-40,-39,44,47,true)
}

function strip(m,t){
  warehouse(m,-15,-36,5,69,30,24,masonry,t)
  ridgedRoof(m,-15,-36,29,69,32,9,basalt,t)
  guard(m,-39,25,5,49,23,t)
  for(const x of [-14,24]){
    m.box(x,15,5.5,37,75,1,basalt,3)
    m.box(x,15,6.6,34,71,.5,dark,3)
    m.box(x,-10,7.1,27,2,.3,ivory)
    for(let k=-2;k<3;k++)m.box(x+k*5,46,7.1,2.5,6,.4,ivory)
    for(let k=-2;k<3;k++){
      for(const s of [-1,1]){
        m.box(x+s*15,16+12*k,7,2,2,.8,glow+gold)
      }
      m.box(x,16+k*10,7,1.5,5,1,grey)
    }
    m.box(x,13,8,14,3,1,t)
    for(const d of [-1,1])m.rod(x+d*6,13,8,x,23,8,1.7,t,4)
  }
  m.side(()=>hangar(m,-20,14,6,31,17,t,true))
  silo(m,39,-37,5,10,31,t)
  silo(m,18,-37,5,9,23,t)
  antenna(m,-37,27,69,19)
  beacon(m,48,45,6)
}

function screenHouse(m,t){
  warehouse(m,0,0,5,56,54,25,masonry,t)
  for(let i=0;i<2;i++){
    m.turn(i*TAU/4)
    for(const s of [-1,1])m.rod(21,s*7,30,5,s*5,61,1.6,steel)
    m.box(25,0,6,14,26,7,dark,1)
    m.box(25,0,13,14,26,3,t,1)
  }
  m.turn(0)
  m.drum(0,0,30,13,7,basalt,10)
  hoist(m,0,0,37,25,7,brass)
  m.drum(0,0,65,13,4,t)
  antenna(m,17,-18,30,25)
  beacon(m,23,23,30)
}
function arrayPanel(m){
  for(const s of [-1,1]){
    m.box(s*3,0,72,4,55,24,steel)
    m.box(s*5,0,73,1.5,53,22,glass)
    for(let i=-4;i<=4;i++){
      m.box(s*6,i*6,72,1.5,1,24,grey)
      for(let j=0;j<4;j++)m.box(s*6,i*6+2,74+5*j,1,3.5,2,0x9d8361)
    }
    for(let j=0;j<4;j++)m.box(s*6,0,73+j*7,1.2,54,1,steel)
    m.rod(s*4,-27,96,s*4,27,96,1.5,sand)
  }
  for(const s of [-1,1]){
    m.box(0,26.8*s,68,10,4.5,30,basalt,1.4)
    m.box(0,26.8*s,74,11,5.5,7,brass,.64)
    m.box(0,26.8*s,91,11,5.5,3.4,brass,.64)
    m.rod(0,26.8*s,97,0,26.8*s,103,1.21,grey)
    m.drum(0,26.8*s,103,1.31,1.66,glow+red)
    m.rod(0,5*s,66,0,26.8*s,71,1.23,steel)
    m.rod(0,26.8*s,98,0,5*s,98,1.07,grey)
  }
  m.box(0,0,68,8,14,6,rubber)
  beacon(m,0,0,96)
}
function barrier(m,t){
  m.box(0,0,0,40,40,6,basalt,1,1)
  m.box(0,0,6,37,37,17,masonry,1,2)
  m.box(0,0,23,36,36,4,t,1)
  m.box(0,0,27,38,38,3,buff,1)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(16,15,5,7,7,25,grey,1,1)
    m.rod(15,-15,30,15,15,37,1,dark)
    m.rod(15,15,30,15,-15,37,1,dark)
    m.box(15,15,30,3,3,9,dark)
  }
  m.turn(0)
}



// The berth itself has open water down the middle, clear of the quay.
function dock(m,t){
  const paint=m.red?0x8a513b:steelBlue,truss=m.red?0xc58734:ice
  for(const s of [-1,1]){
    const y=s*39
    m.box(0,y,0,113,29,8,dark,4)
    m.box(0,y,7,112,30,4,grey,4,.8)
    m.box(0,y,11,105,25,1,steel,3)
    for(let j=-3;j<=3;j++){
      const x=15*j
      for(const a of [-1,1]){
        m.drum(x,y+a*15,0,3,8,rubber)
        m.drum(x,y+a*11,11,2.2,4,black)
        m.drum(x,y+a*11,15,3,1.3,gold)
      }
      m.box(x,y,12,7,2,.25,sand)
    }
    // Quayside supply crates, cable reels and vertical mooring tyres.
    const px=m.red?-4:9
    for(let j=0;j<2;j++){
      const x=px+12*j
      m.box(x,y,12,11,16,9,j?t:paint,.6)
      m.box(x,y,21,11,16,1.4,grey,.4)
      for(const q of [-1,1])m.box(x+q*3.41,y,12,1.26,16.5,11,steel)
      m.rod(x,s*55,8,x,s*57.4,8,4.64,black,11)
      m.rod(x,s*57.4,8,x,s*57.61,8,2.32,steel,10)
    }
    for(const [x,z] of [[39,19],[31,20]]){
      m.drum(x,y,12,4.67,1.55,panel)
      m.drum(x,y,13.55,3.93,z-13.55,gold)
      m.drum(x,y,z,4.67,1.22,steel,4.67,grey)
      m.drum(x,y,z+1.22,2,1,black)
    }
    for(const u of [24,54]){
      m.rod(18,s*u,19,46,s*u,19,.87,truss,5)
      for(let i=0;i<=3;i++)m.rod(18+9*i,s*u,12,18+9*i,s*u,19,.71,steel,4)
    }
    m.box(50,y,11,8,19,6,t,2)
    beacon(m,49,y,17)
    if(m.red){
      hoist(m,22,y,12,54,7,t)
      m.box(22,y,68,14,17,8,steel,1,0,t)
    }else{
      m.drum(-4,y,12,10,7,rubber,9)
      m.drum(-4,y,19,8,32,grey,5)
      m.drum(-4,y,51,9,4,t)
      m.box(-4,y,55,13,19,9,steelBlue,2)
      m.box(-4,y,60,14,18,3,glass)
      m.box(-4,y,64,17,22,2,t,1)
      for(const x of [-8,0]){
        m.rod(x,s*50,60,x,s*12,85,2,truss)
        m.rod(x,s*35,66,x,s*12,85,1.2,steel)
        m.rod(x,s*50,60,x,s*42,77,1,black)
        m.rod(x,s*42,77,x,s*12,85,.9,black)
      }
      m.box(-4,s*12,84,12,6,3,t)
      m.rod(-4,s*12,85,-4,s*12,45,.85,black)
      m.box(-4,s*12,43,5,6,5,gold)
      beacon(m,-4,s*12,87)
    }
    for(let i=0;i<3;i++){
      const u=m.red?-17:26,v=s*(36+i*5)
      m.rod(u-9,v,14,u+8,v,14,2.35,i===1?t:grey)
    }
  }
  m.box(-38,0,0,34,90,12,dark,3)
  warehouse(m,-39,0,12,27,76,23,paint,t)
  if(m.red){
    for(const x of [17,27]){
      for(const h of [69,79])m.box(x,0,h,2,101,3,truss)
      for(let k=0;k<10;k++)m.rod(x,k*10-50,k%2?80:70,x,k*10-40,k%2?70:80,1.4,truss,4)
    }
    m.box(22,3,66,14,16,7,t,1)
    for(const x of [18,26])m.rod(x,3,66,x,3,33,.8,black)
    m.box(22,3,31,11,5,4,gold)
    guard(m,-37,-12,35,23,19,t)
    for(const s of [-1,1])beacon(m,22,48*s,82)
    chimney(m,-37,18,35,5,38)
  }else{
    visor(m,-37,10,35,25,29,8,t)
    antenna(m,-40,10,52,32)
    pole(m,-33,10,52,29,true)
    for(const y of [-23,29])fan(m,-39,y,35,7)
  }
  m.effect('weld',18,24,13)
}
function globe(m,x,y,z,r,c){
  for(let i=0;i<6;i++){
    const u=i*Math.PI/12,v=(i+1)*Math.PI/12
    m.drum(x,y,z+r*Math.sin(u),r*Math.cos(u),r*(Math.sin(v)-Math.sin(u)),c,r*Math.cos(v),c,20)
  }
}
function lab(m,t){
  if(m.red){
    warehouse(m,0,-6,5,62,50,31,masonry,t)
    guard(m,-17,-10,36,34,21,t)
    for(const i of [0,1]){
      const x=6+i*14
      silo(m,x,-10,36,6.6,24,t)
      m.rod(x,-10,65,x,-10,77,1.4,dark)
      m.rod(x,-10,77,x,-19,77,1.4,brass)
      m.rod(x,-19,77,x,-19,34,1.4,brass)
    }
    warehouse(m,-5,26,5,54,14,16,basalt,t)
    railing(m,24,-4,37,41,brass)
    m.box(0,10,36,44,11,8,basalt,1)
    for(const s of [-1,1])vents(m,10*s,10,44,12,10)
    hangar(m,31,-7,6,17,17,t)
    m.side(()=>hangar(m,33,0,6,10,9,t))
    antenna(m,-20,-12,85,16)
    return
  }
  m.box(0,0,5,61,63,15,steelBlue,10,4)
  m.box(0,0,20,55,57,5,t,9)
  visor(m,-4,-3,25,48,49,8,t)
  m.drum(-4,-3,42,23,4,marine,22)
  m.drum(-4,-3,46,21,2,glow+sky)
  globe(m,-4,-3,48,20,0x5699b3)
  for(let i=0;i<12;i++){
    const a=i*TAU/12
    const p=k=>[-4+Math.cos(a)*21*Math.cos(k*Math.PI/10),-3+Math.sin(a)*21*Math.cos(k*Math.PI/10),48+21*Math.sin(k*Math.PI/10)]
    for(let k=0;k<5;k++)m.rod(...p(k),...p(k+1),.85,ice,4)
  }
  m.drum(-4,-3,68,6,2,marine,5,t)
  for(const s of [-1,1]){
    m.box(23*s,-21*s,6,15,16,34,steelBlue,3,2)
    m.box(23*s,-21*s,40,15,14,4,t,2)
    antenna(m,23*s,-21*s,44,s===1?31:42)
    beacon(m,23*s,-21*s,44+(s===1?31:42))
  }
  hangar(m,29,4,6,18,13,t)
  fan(m,21,21,25,7)
}
function strategic(m,t){
  const c=m.red?brass:ice
  m.drum(0,0,5,51,7,dark,48)
  m.drum(0,0,12,48,5,t,47,grey)
  m.drum(0,0,17,42,3,rubber)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(42,42,5,21,21,12,steel,3,2)
    m.box(42,42,17,18,18,4,t,3)
    fan(m,42,42,21,6)
    beacon(m,49,47,22)
    m.box(43,0,9,23,42,11,steel,4,2)
    hazard(m,54,0,12,32,6)
    if(m.red){
      m.box(35,0,20,24,31,9,basalt,2,1)
      for(let j=-2;j<=2;j++)m.box(30+4*j,0,29,2,30,2,grey)
      hoist(m,28,-28,5,67,5,brass)
      m.box(28,-28,74,13,13,7,t,2)
      m.rod(28,-28,76,8,-8,66,1.9,basalt)
      m.rod(28,-28,56,10,-10,48,1.9,steel)
      beacon(m,28,-28,81)
    }else{
      for(const d of [-1,1]){
        m.rod(44,d*6,20,29,d*5,52,4,steelBlue,6)
        m.rod(31,d*5,47,37,d*5,77,3.5,panel,6)
        m.rod(37,d*5,74,24,d*4,98,3.5,grey,6)
        m.rod(32,d*4,77,24,d*4,92,1.5,glow+sky)
      }
      m.box(35,0,73,14,17,7,t,2)
      m.box(24,0,95,10,15,8,ice,2,2)
      m.box(22,0,103,8,12,3,glow+sky,1)
      m.effect('glare',22,0,106,8)
      m.box(28,0,45,13,17,10,ice,2)
      m.box(30,0,48,14,18,4,t,1)
    }
  }
  m.turn(0)
  if(m.red){
    m.drum(0,0,20,26,3,black)
    m.drum(0,0,23,18,6,basalt,16)
    m.drum(0,0,29,15,41,buff,13)
    m.drum(0,0,70,14,10,t,13)
    m.drum(0,0,80,13,8,ivory,12)
    m.drum(0,0,88,12,27,t,2)
    m.drum(0,0,115,2,4,gold,.5)
    for(let i=0;i<4;i++){
      m.turn(i*TAU/4)
      m.box(15,0,28,7,2,17,dark,1)
      m.box(13.4,0,53,2,5,11,basalt)
      m.box(13.4,0,64,2,5,5,red)
    }
    m.turn(0)
    m.effect('smoke',14,13,27,9)
    m.effect('smoke',-11,14,26,9)
  }else{
    m.drum(0,0,20,22,17,steelBlue,14)
    for(let i=0;i<6;i++){
      m.drum(0,0,37+i*8,13,6,marine,12,c,10)
      m.drum(0,0,43+i*8,11,2,glow+sky)
    }
    m.drum(0,0,85,11,12,t,17)
    m.drum(0,0,97,17,5,ice,15,panel)
    m.drum(0,0,102,10,7,glow+sky,12)
    globe(m,0,0,109,12,glow+0xacf9ff)
    m.effect('glare',0,0,115,23)
  }
}
function rocketPod(m,x,y,z,t,up=9){
  const p=(k)=>[x+k,y,z+up*k/22]
  m.rod(...p(-11),...p(11),4,steel,4)
  m.rod(...p(-9),...p(-3),4.4,t,4)
  m.rod(...p(10),...p(12),4.2,dark,4)
  m.rod(...p(12),...p(15),2.2,ivory)
  m.rod(...p(15),...p(17),1.9,red)
}
function flak(m,t,a){
  m.drum(0,0,5,17,13,m.red?basalt:steelBlue,13,t,8)
  m.drum(0,0,17,14,4,t,13)
  m.drum(0,0,21,12,4,black)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(14,0,6,8,10,8,m.red?basalt:marine,1,.82)
    m.box(14,0,14,7,11,3,t,1,.34)
    m.rod(17,0,9,10,0,21,1.27,grey,6)
    m.drum(14,0,16,2.2,2,steel,2)
  }
  m.turn(a)
  m.box(0,0,25,14,15,11,grey,2,1)
  for(const s of [-1,1]){
    if(m.red){
      m.box(0,s*8,26,15,7,8,t,1)
      for(const dy of [-2,2]){
        m.rod(5,s*8+dy,31,14,s*8+dy,38,2,dark)
        m.rod(14,s*8+dy,38,26,s*8+dy,47,1.35,grey)
        m.rod(23,s*8+dy,45,26,s*8+dy,47,1.75,black)
      }
    }else{
      rocketPod(m,4,s*8,39,t,17)
      rocketPod(m,4,s*13,39,t,17)
    }
  }
  m.box(2,0,35,7,9,2,steel,.61)
  m.box(5.7,0,35,1.6,6.1,1.57,glow+(m.red?gold:sky))
  if(m.red){
    antenna(m,-5,0,36,14)
    m.box(-5,0,45,2,13,1.3,brass)
    for(const y of [-6,6])m.box(-5,y,45,1.4,2,3,glow+gold,.3)
    for(const s of [-1,1]){
      m.box(-4,s*8,34,7,6,1.3,basalt)
      for(const x of [-6,-3,0])m.box(x,s*11.48,27,1.27,1.35,5.31,steel)
    }
  }else{
    globe(m,-5,0,35,6,ice)
    for(const s of [-1,1]){
      m.rod(-1,s*6,33,2,s*9,39,1.22,marine)
      m.rod(-5,s*8,30,-5,s*13,30,1.81,steelBlue)
      m.rod(3,s*8,44,3,s*13,44,.92,panel)
      for(const y of [8,13])m.rod(-5,s*y,32,-3,s*y,33.46,4.17,marine,4)
    }
  }
}
// Two angled optical arms hold an open aperture over an armoured power stack.
const lensHeight=76
function beamTower(m,t){
  m.box(0,0,5,33,33,8,steelBlue,5,2)
  m.box(0,0,13,30,30,3,t,5,1)
  m.drum(0,0,16,14,5,panel,12,ice,8)
  m.drum(0,0,21,10,29,marine,6,panel,8)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(14,0,8,4,13,6,dark,1)
    for(const j of [-4,0,4])m.box(16,j,9,1,2,4,ice)
    m.rod(10,10,14,5,5,42,2.7,ice,4)
    m.rod(11,11,14,8,8,27,2,t,4)
    m.rod(9.4,0,22,5.8,0,46,1.15,glow+0x47c6eb,5)
  }
  m.turn(Math.PI/4)
  m.drum(0,0,42,9,5,t,8,panel,8)
  for(let i=0;i<3;i++)m.drum(0,0,47+i*3,8+i,1.4,ice,8+i,steelBlue,10)
  m.drum(0,0,55,11,4,marine,9,t,8)
  m.drum(0,0,59,8,3,gold,6,panel,8)
  for(const s of [-1,1]){
    m.rod(0,s*4,57,0,s*14,72,3.7,ice,4)
    m.rod(0,s*14,72,0,s*10,86,2.7,steelBlue,4)
    m.rod(2,s*6,58,2,s*14,71,1.7,t,4)
    m.box(0,s*13,71,7,5,8,t,1)
    m.box(0,s*13,78,7,5,2,gold,1)
    m.rod(0,s*10,85,0,s*7,89,2,ivory,4)
    m.rod(0,s*11,lensHeight,0,s*6,lensHeight,1.8,gold)
  }
  m.drum(0,0,62,2,8,brass,4)
  m.drum(0,0,66,2,8,0x419ecc,7,ice,6)
  m.drum(0,0,74,7,4,glow+0x9fffff,7,sky,6)
  m.drum(0,0,78,7,10,0x76deff,.4,ivory,6)
  m.effect('glare',0,0,lensHeight,12)
}
function fort(m,t){
  if(m.red){
    m.drum(0,0,5,17,9,basalt,14,sand,8)
    m.drum(0,0,14,15,3,t,14,basalt,8)
    for(const s of [-1,1]){
      const a=9*s
      m.drum(-a,a,9,4.8,11,dark,4.6)
      m.drum(-a,a,12,5,5,t)
      m.drum(-a,a,20,4,2,brass,2.8)
      m.rod(-a,a,21,0,0,16,1.3,brass)
    }
  }else{
    m.box(0,0,5,33,33,7,grey,5,3)
    m.box(0,0,12,28,28,4,t,4)
    m.box(0,0,16,28,28,2,marine,4)
    for(let i=0;i<4;i++){
      m.turn(i*TAU/4)
      m.box(14,0,12,1.4,10,2,black)
      vents(m,11,0,18,4,10,3)
      m.box(10,10,17,7,7,3,ice,1)
      m.box(10,10,20,5,5,1.5,t,1)
    }
    m.turn(0)
  }
  m.drum(0,0,17,9,4,dark)
}
function fortGun(m,t){
  for(const s of [-1,1]){
    m.box(4,s*6.3,26,6,4.5,3,t,.49)
    m.box(6,s*6.42,27,2.36,3.1,.94,glow+(m.red?gold:sky))
    m.box(-4,s*7,24,4.71,3.2,6,steel,.49)
    m.box(-4,s*7,29,4.71,3.2,2.3,t,.56)
  }
  m.box(-2,-5.4,30,4.3,3.6,3.47,marine,.63)
  m.box(.1,-5.4,31.8,1.2,2.5,1.45,glow+gold)
  m.box(0,0,21,15,15,7,m.red?basalt:steelBlue,3,1)
  m.box(0,0,28,13,13,2.5,t,2,1)
  hatch(m,-1,0,30.5,3.5,steel)
  if(m.red){
    m.rod(6,0,24,15,0,25,3.6,brass)
    m.rod(14,0,25,20,0,26,2.5,dark)
    m.rod(20,0,26,22,0,26,2.5,glow+0xff9a2d)
  }else for(const s of [-1,1]){
    m.rod(5,s*3,24,13,s*3,25,2,panel)
    m.rod(12,s*3,25,23,s*3,26,1.2,steel)
  }
}
function service(m,t){
  const c=m.red?brass:ice
  m.box(0,0,5.5,66,48,2,dark,2)
  for(const s of [-1,1]){
    m.box(1,s*12,7.5,65,9,1,grey)
    for(let j=-5;j<=5;j++)m.box(6*j,s*12,8.5,2,8,.7,steel)
    m.box(0,s*24,5,63,12,9,steel,2)
    m.box(0,s*24,14,61,11,4,t,1)
    if(m.red){
      hoist(m,-17,s*24,18,25,4,c)
      m.box(-12,s*24,45,35,8,6,t,1)
      m.rod(5,s*24,49,12,s*5,22,2.4,brass)
    }else{
      m.rod(-20,s*24,18,1,s*24,36,4,c,6)
      m.rod(2,s*24,34,9,s*9,18,3,marine)
      m.drum(1,s*24,35,5,3,t)
      m.rod(12,s*24,18,12,s*24,34,2,ice)
    }
    beacon(m,27,s*24,18)
  }
  m.box(-17,0,45,10,57,6,c,1)
  if(!m.red)for(const s of [-1,1])m.box(-17,24*s,18,8,8,30,ice,2)
  m.box(-17,0,51,14,17,2,t,1)
  for(const w of [3,11])m.box(-17,0,53,w,14-w,1,ivory)
  m.effect('weld',10,6,17)
}



function specialist(m,t,pose,type){
  if(type==='mortar'){
    if(m.red){
      m.drum(.5,0,30,6,3,0x807458,4)
      m.rod(8,4,8,16,4,36,3.3,dark)
      m.rod(15,4,32,17,4,38,3.9,steel)
      m.rod(17,4,38,17.4,4,39,3.4,black)
      for(const s of [-1,1]){
        m.rod(13,4,24,16,4+s*7,1,1.3,steel)
        m.rod(-6,s*3,11,-6,s*3,25,2,0x686247)
        m.drum(-6,s*3,25,2.3,3,brass)
      }
      m.box(7,4,5,7,7,4,steel,1)
    }else{
      m.box(-3,0,12,8,13,12,0x536252,2,2)
      m.drum(.5,0,27,7.8,2.8,0x5e6751,6)
      m.drum(.5,0,29,6,4,0x818369,4)
      m.drum(.5,0,29,6.3,1.5,t)
      m.box(9,3,19,14,3.5,4,0x9f9460)
      m.rod(12,3,21,30,3,22,1.15,rubber)
      m.rod(26,3,22,32,3,22,1.5,steel)
      m.rod(5,3,24,15,3,24,1.4,black)
      m.rod(13,3,24,15,3,24,2,marine)
      m.rod(15,3,24,16,3,24,1.25,glow+sky)
    }
  }else if(type==='heavy'){
    m.drum(0,0,26,6.6,5,m.red?0x903822:marine,5.8)
    m.drum(0,0,31,5.8,3,t,4,grey)
    for(const s of [-1,1]){
      m.box(0,s*6,17,7,5,7,m.red?basalt:steelBlue,1,.8)
      m.box(0,s*6,24,6,5,2,t,1)
      m.drum(-7,3*s,12,3.1,13,m.red?brass:steelBlue)
      m.drum(-7,3*s,17,3.4,5,t)
      m.drum(-7,3*s,25,2.8,3,steel,1.6)
    }
    if(m.red){
      m.box(5,0,21,4,6,6,black,1)
      m.rod(-7,5,14,8,6,19,1.4,black)
      m.rod(7,4,21,22,4,21,2.8,brass)
      m.rod(18,4,21,24,4,21,1.8,rubber)
      m.rod(24,4,21,27,4,21,1.4,glow+gold)
    }else{
      m.box(14,3,18,22,4,6,marine,1)
      for(const z of [19,23])m.box(20,3,z,17,4,1.5,ice)
      for(const y of [1,5])m.box(18,y,21,12,1,1.5,glow+sky)
      m.rod(23,3,21,30,3,21,1.7,panel)
    }
  }else if(m.red){
    m.box(0,0,11,11,15,12,basalt,2,1)
    m.drum(.5,0,27,6,5,brass,4,grey)
    for(const s of [-1,1]){
      m.drum(-4,6*s,16,3.3,13,black)
      for(let j=0;j<3;j++)m.drum(-4,6*s,21+j*3,3.8,1.6,t)
      m.drum(-4,6*s,29,2,6,brass)
      m.drum(-4,6*s,35,2.7,2.6,glow+sky)
    }
    m.rod(9,3,21,21,3,21,3.6,brass)
    for(let i=0;i<4;i++)m.rod(10+i*3,3,21,12+i*3,3,21,3.9,steel)
    m.rod(21,3,21,23,3,21,2.8,glow+sky)
  }else{
    m.drum(0,0,27,6.1,4,panel,5.8)
    m.drum(-1,0,30,6.8,4,t,5.7)
    m.box(5,0,31,2,3,2,gold)
    m.rod(-7,0,18,-7,0,36,.8,black)
    for(const s of [-1,1]){
      m.box(0,s*6,14,4,3,6,marine,1)
      m.box(0,s*6,20,5,3,4,t,1)
      m.rod(6,s*5,19,17,s*5,21,2,rubber)
      m.rod(16,s*5,21,20,s*5,21,1.4,grey)
    }
  }
}
function fieldCar(m,t){
  const c=m.red?0x8e795a:steelBlue
  if(m.red){
    for(const s of [-1,1]){
      m.box(0,s*14,0,47,10,5,rubber,2,-2)
      m.box(0,s*14,5,51,11,7,black,2)
      for(let i=-3;i<=3;i++){
        m.rod(7*i,s*15,6,7*i,s*20,6,3.7,steel,10)
        m.rod(7*i,s*20,6,7*i,s*20.5,6,2.2,basalt)
      }
      m.box(0,s*14,12,51,11,4,t,2)
    }
  }else{
    wheels(m,[-18,-6,6,18],18,6)
    for(const s of [-1,1])m.box(-1,s*15,11,49,9,5,t,2,1)
  }
  m.box(0,0,6,48,29,9,dark,3)
  m.box(-7,0,15,34,28,12,c,2)
  m.box(-7,0,27,34,28,3,t,2)
  m.box(16,0,15,14,26,5,t,3)
  m.box(16,0,20,14,26,7,glass,1,2)
  m.box(22,0,22,1.6,21,1.6,0x72b7da)
  m.box(23,0,19,1.5,1.5,8,dark)
  m.box(16,0,27,13,25,2,c,2)
  for(const s of [-1,1]){
    m.box(23,s*10,12,3,5,3,glow+ivory)
    m.box(25,s*6,8,4,11,2,grey)
    m.box(-7,s*15,16,31,3,9,steel,1)
    for(const x of [-19,-9,1]){
      m.box(x,s*15,16,3,5,11,c)
      m.box(x,s*16,21,3,4,4,t)
    }
    m.rod(-19,11*s,30,19,11*s,m.red?32:30,2.8,gold,4)
    for(let j=0;j<3;j++)m.rod(-19+j*10,s*11,30,-14+j*10,s*11,30,3.1,black,4)
    m.box(19,s*11,28,6,5,5,brass)
  }
  m.box(-16,0,30,8,12,4,grey,1)
  vents(m,-16,0,34,7,11)
  m.drum(0,0,30,8,3,basalt)
  m.rod(-19,9,30,-21,9,45,.75,black)
  // Folded outriggers line the mobile headquarters and remain visible
  // from the overhead camera, even when crossing a shallow inlet.
  for(const s of [-1,1]){
    m.box(13,9*s,29,6,5,1.82,dark,.34)
    m.drum(13,s*9,30.82,1.79,2,glow+gold)
    m.rod(22,s*8,18,20,s*7,27,.96,grey,5)
    m.rod(24,s*11,16,24,s*11,25,1.02,steel)
    m.box(24,s*11,24,2.47,2,3,panel,.21)
    m.rod(-20,s*16,17,1,s*16,26,1.51,t,5)
    m.rod(-20,s*16,25,1,s*16,17,1.51,t,5)
    m.rod(-21,s*16,17,-21,s*19,25,2.2,gold)
    m.rod(-21,s*19,25,-21,s*21,25,3.7,panel,8)
    m.rod(-21,s*21,25,-21,s*21.5,25,1.93,steel)
    m.rod(-14,s*13,32,8,s*13,32,1.31,grey,5)
    m.box(-21,s*8,15,8,6,7,basalt,.65)
    m.box(-24.7,s*8,18,1.8,4,1.75,glow+red)
  }
  m.box(19,0,30,4.7,14,1.23,panel,.34)
  for(let i=-2;i<=2;i++)m.box(19,i*2.56,31,2.91,1.22,.6,m.red?gold:ice)
  m.rod(-20.56,9,42,-19,-4,42,.63,dark,5)
  m.box(-19,0,42,2.4,7.13,1.05,t)
}
function fieldGun(m,t){
  m.box(0,0,33,12,11,6,t,2,1)
  m.box(-1,0,39,8,8,1,grey,1)
  m.rod(3,0,36,20,0,36,1.8,rubber)
  m.box(8,0,34,9,5,4,steel)
}
function lance(m,t){
  m.drum(0,0,17,12,5,panel,11)
  if(m.red){
    m.box(-2,0,21,32,29,10,basalt,4,2)
    m.box(-4,0,31,25,24,5,t,3,1)
    m.rod(6,0,27,23,0,32,7.6,steel)
    m.rod(18,0,31,31,0,35,5.2,dark)
    m.rod(27,0,34,32,0,36,6.4,t)
    m.rod(31,0,35,33,0,36,4.1,black)
    for(const s of [-1,1])m.rod(-10,s*12,28,4,s*12,29,3.1,brass)
    hatch(m,-5,5,36,5,grey)
  }else{
    m.box(0,0,22,17,19,5,t,4,2)
    m.drum(0,0,27,6,8,steelBlue,5)
    m.drum(0,0,35,9,4,t,7)
    m.drum(0,0,39,7,7,glow+sky,3)
    for(const s of [-1,1]){
      m.rod(-4,8*s,23,5,8*s,38,2.5,grey)
      m.rod(4,8*s,36,15,4*s,41,1.7,ice)
      m.rod(8,s*3,38,18,s*3,40,1,glow+sky)
    }
    m.rod(-6,0,36,9,0,39,4,marine)
    m.rod(8,0,39,16,0,40,2.6,glow+sky)
  }
}
function mobileFlak(m,t){
  m.drum(0,0,21,8,4,steel)
  m.box(0,0,25,10,15,5,t,2)
  if(m.red){
    for(const s of [-1,1]){
      m.box(-2,s*6,27,15,6,6,basalt,1)
      m.rod(4,s*6,30,24,s*6,39,2.3,dark)
      m.rod(12,s*6,34,25,s*6,40,1.4,grey)
      m.rod(21,s*6,38,25,s*6,40,1.8,rubber)
    }
    m.box(-8,0,33,6,13,3,brass,1)
  }else{
    for(const y of [-8,0,8])rocketPod(m,-1,y,32,t,13)
  }
}
function fighter(m,t){
  // Slim single turbine delta and twin-engine swept bomber.
  const wing=m.red?32:24, tail=m.red?-26:-19, nose=m.red?27:30
  const c=m.red?0x9f957f:marine
  for(const sign of [-1,1]){
    const wingBox=(p,h,paint)=>{
      const ring=z=>p.map(([x,y])=>m.point(x,sign*y,z))
      const a=ring(h),b=ring(h+1.9)
      m.loft(sign>0?a:a.reverse(),sign>0?b:b.reverse(),paint,paint)
    }
    wingBox([[16,3],[-12,wing],[-18,wing],[m.red?-10:-17,3]],7,c)
    wingBox([[6,10],[-12,wing],[-16,wing],[-1,10]],9,t)
    wingBox([[-12,2],[tail,14],[tail-4,14],[tail,2]],10,steelBlue)
    m.rod(-14,5*sign,11,tail,8*sign,24,2.6,c,5)
    m.rod(-21,7*sign,19,tail,8*sign,24,2.9,t,5)
    const y=sign*(m.red?10:4)
    m.rod(tail,y,7,6,y,7,m.red?4:3,panel,10)
    m.rod(tail-1,y,7,tail+4,y,7,3.4,t,8)
    m.rod(tail-2,y,7,tail-1,y,7,2.5,glow+(m.red?gold:sky))
    m.rod(-12,sign*18,6,3,sign*18,6,m.red?2.8:1.6,m.red?basalt:ice)
    m.rod(1,sign*18,6,4,sign*18,6,m.red?2.2:1.5,t)
    m.box(-13,sign*wing,9,4,2,1,glow+(sign<0?red:sky))
  }
  // Tapered fuselage and curved tandem canopy. Independent cross
  // sections keep the radome, rear fairing and canopy coaming distinct.
  const shell=sections=>{
    let last
    for(const [x,r,h,z,paint] of sections){
      const ring=Array.from({length:12},(_,i)=>m.point(x,Math.cos(TAU*i/12)*r,z+Math.sin(TAU*i/12)*h))
      if(last)m.loft(last,ring,paint,null)
      else m.face([...ring].reverse(),panel)
      last=ring
    }
    m.face(last,black)
  }
  shell([[tail+1,2.2,2.1,8],[-11,5.9,4.5,8,c],[-2,6.5,5.6,8,c],
    [11,5.5,4.8,8,c],[15,4.5,4.5,8,t],[18,4.3,4,8,c],[nose-6,3.2,2.94,7.6,c],
    [nose,1,.63,7.6,panel],[nose+1,.2,.2,7.58,steel]])
  shell([[-5,1.61,1.21,12],[1,3.3,3.1,12,c],[4,3.65,3.87,12.1,steel],
    [9,3.67,4.3,12.3,glass],[9.67,3.68,4.36,12.34,grey],
    [13,3.11,3.43,12,0x336887],[17,1.52,1.46,11,glass]])
  m.rod(5,1,16.14,12,.68,15.8,.56,glow+0xa5d2e2)
  for(const s of [-1,1]){
    m.rod(-13,s*6,11,-5,s*6.28,11.25,.88,steel)
    m.rod(-5,s*6.28,11.25,2,s*5.47,11,.89,t)
    m.rod(-12,s*(wing-3),11,4,s*12,11,.7,m.red?buff:ice,5)
    m.rod(-15,s*(wing-6),11,-11,s*(wing-6),11,.76,ivory,5)
    m.rod(-12,s*18,5,-9,s*18,5,1.87,t)
    m.rod(3,s*18,6,6,s*18,6,1.12,ivory)
    m.rod(4.79,s*6,8,5.98,s*6,8,2.45,dark,4)
    m.rod(5.98,s*6,8,6.47,s*6,8,1.82,black,4)
    if(m.red)m.rod(tail,s*11,9,-13,s*11,9,1.6,brass)
  }
}

function hull(m,t,role){
  const cutter=role==='cutter',flagship=role==='cruiser'
  const w=(cutter?21:flagship?41:32)+(m.red?2:0), r=(cutter?8:flagship?13:10)+(m.red?1:0)
  const c=m.red?0x736a5e:steelBlue
  const ring=(z,s)=>[[w,0],[w*.48,r],[-w*.78,r],[-w,r*.66],[-w,-r*.66],[-w*.78,-r],[w*.48,-r]].map(([x,y])=>m.point(x*s,y*s,z))
  m.loft(ring(0,.82),ring(4,.98),m.red?0x812923:panel)
  m.loft(ring(4,.98),ring(8,1),c)
  m.loft(ring(8,1),ring(10,1),t,c)
  m.loft(ring(10,1),ring(10.7,.89),dark,m.red?0x8e7860:grey)
  m.drum(0,0,10,Math.min(r,11),4,dark)
  // Bulwarks follow the actual bow taper. Deck bollards, chain leads
  // and the boot stripe remain visible with the gun trained abeam.
  const edge=m.red?buff:ice
  for(const s of [-1,1]){
    const y=s*r
    m.rod(w,0,10.5,w*.48,y,10.5,.81,edge,5)
    m.rod(w*.48,y,10.5,-w*.77,y,10.5,.81,edge,5)
    m.rod(-w*.77,y,10.5,-w,y*.66,10.5,.81,edge,5)
    m.rod(w*.52,y*.49,11,w*.81,y*.15,11,.76,panel,5)
    m.drum(w*.66,.32*y,10.9,1.36,1.56,steel,1.24)
    for(let j=0;j<4;j++){
      const x=w*(.45-.34*j)
      m.rod(x,y,10.7,x,y,14,.46,grey,4)
      if(j<3)m.rod(x,y,14,x-w*.34,y,14,.47,grey,4)
      m.box(x,y*.994,6,cutter?2.4:3.45,.66,1.7,panel)
    }
    if(!cutter){
      m.rod(w*.47,y,14,w*.92,y*.15,13.3,.52,edge,4)
      m.box(-w*.46,y,12,w*.33,4.13,3.14,0xcb6d38,1.58,.25,ivory)
      m.box(-w*.46,y,15.14,w*.22,2.96,1.11,steel,.32)
      for(let j=-1;j<=1;j++)m.box(-w*(.46+j*.09),y,14,1.21,4.3,1.93,edge)
      m.rod(-w*.74,y,4,-w*.22,y,4,.74,t,4)
    }
  }
  m.drum(w*.81,0,10.9,1.38,1.21,dark)
  for(const s of [-1,1]){
    m.box(-w*.62,r*s,6,w*.38,1.4,4,t)
    m.box(-w*.8,s*r*.59,10.7,3,3,2,grey)
    m.box(-w*.8,s*r*.59,12.7,2,2,1,glow+(s===1?red:sky))
  }
  if(cutter){
    m.box(-6,0,19,2.5,12,2.3,glass)
    for(let i=-1;i<=1;i++)m.box(-4.7,i*4,20,1.12,2.1,1.23,glow+(m.red?gold:sky))
    for(const s of [-1,1])m.rod(-17,s*7.2,11,-16.3,s*7.2,21,.63,steel,4)
    if(m.red){
      m.box(-10,0,10,13,16,9,c,2,1)
      m.box(-10,0,19,12,14,5,t,2,1)
      m.box(-10,0,24,10,12,3,basalt,1)
      m.box(-5,0,21,2,9,2,glow+gold)
      m.rod(-14,0,25,-15,0,33,.8,dark)
      for(const s of [-1,1])m.rod(-16,s*7,13,-5,s*7,14,2.4,basalt)
      return
    }
    m.box(-10,0,10,9,14,7,c,1,1)
    m.box(-10,0,17,9,13,4,glass,1)
    m.box(-10,0,21,10,13,2,t,1)
    m.rod(-12,0,23,-13,0,31,.7,black)
    for(const s of [-1,1])m.rod(-19,s*9,5,9,s*9,4,2.1,ice)
    return
  }
  const x=flagship?-17:-14
  m.box(x,0,10,17,r*1.63,9,c,2,1)
  m.box(x,0,19,14,r*1.53,5,t,2,.6)
  m.box(x,0,24,14,r*1.45,5,glass,2,-1)
  m.box(x,0,27,16,r*1.53,1.5,glow+(m.red?gold:sky),2)
  m.box(x,0,29,17,r*1.65,2,grey,2)
  m.box(x,0,31,11,12,4,c,2,1)
  for(const s of [-1,1]){
    m.box(x+7,s*4,24,2,1.6,6,basalt)
    m.drum(x-10,5*s,10,4,13,dark)
    m.drum(x-10,5*s,23,4,4,t)
    m.drum(x-10,5*s,27,4,2,steel,4,black)
    m.box(11,s*6,10,8,4,5,t,1)
    m.box(12,s*6,15,7,4,1,grey)
  }
  if(m.red){
    for(const y of [-5,5]){
      m.drum(x-9,y,27,3.4,8,basalt,3)
      m.drum(x-9,y,35,3,4,t)
      m.drum(x-9,y,39,3,3,steel,3,black)
    }
    m.box(x,0,35,12,10,6,basalt,2)
    m.box(x,0,41,12,10,2,t,1)
  }
  m.rod(x,0,35,x-2,0,49,1.2,steel)
  m.box(x-1,0,40,2,15,2,t)
  m.box(x-2,0,45,3,9,2,grey)
  for(const side of [-1,1]){
    m.rod(x-2,side*6,39,x-2,side*3,46,.73,edge,4)
    m.rod(x,side*6,31,x-2,side*3.6,42,.83,marine,5)
    m.rod(x,side*7,39,x,side*7,44,.64,dark,5)
    m.drum(x,side*7,44,.87,1.1,glow+(side>0?red:sky))
    for(const j of [-1,0,1])m.box(x+j*4,side*r*.77,24,1.12,1.34,5,marine)
  }
  m.box(x-2,0,46,2.41,11.56,2.12,t,.32)
  beacon(m,x-2,0,49)
  if(flagship){
    m.box(-31,0,11,13,13,5,c,2)
    m.box(-32,0,16,10,11,4,t,1)
    for(const s of [-1,1]){
      m.rod(-35,3*s,18,-47,3*s,21,1.5,dark)
      if(!m.red)m.rod(-35,3*s,18,-41,3*s,20,2,ice)
      m.box(-16,s*10,13,19,5,4,c,1)
      for(let j=0;j<3;j++)m.box(-20+j*5,s*10,17,3,3,2,t)
    }
    m.drum(20,0,10.7,6,4,dark)
    m.box(20,0,14,10,11,6,t,2,1)
    for(const s of [-1,1])m.rod(23,s*2,16,34,s*2,20,1.45,grey)
    if(!m.red)globe(m,x+1,0,35,5,ice)
  }else{
    for(const s of [-1,1])m.box(18,s*3.5,10,6,4,3,marine,1)
  }
}
function navalGun(m,t,role){
  if(role==='cutter'){
    m.box(0,0,13,12,11,6,t,2,1)
    if(m.red){
      m.rod(5,0,16,19,0,19,2.8,basalt)
      m.rod(16,0,18,22,0,20,2.1,steel)
    }else{
      for(const s of [-1,1])m.rod(4,s*2.5,16,19,s*2.5,18,1.3,rubber)
    }
  }else if(role==='destroyer'){
    m.box(0,0,14,13,16,7,t,1)
    for(const y of (m.red?[-7,0,7]:[-5,5]))rocketPod(m,0,y,24,t,m.red?10:15)
  }else if(m.red){
    m.box(.5,0,14,22,22,10,basalt,3,1)
    m.box(-1,0,24,18,20,5,t,3,1,grey)
    for(const s of [-1,1]){
      m.rod(9,s*4,21,22,s*4,25,3.4,dark)
      m.rod(21,s*4,25,37,s*4,30,2.3,grey)
      m.rod(32,s*4,28,38,s*4,30,2.6,black)
    }
  }else{
    m.drum(0,0,14,10,4,t,9)
    lance(m,t)
  }
}


// The landing craft carries a recessed vehicle bay between the two drive units.
// Loaded hulls are baked separately so the cargo stays behind the bow door.
function transport(m,t,loaded){
  const redTeam=m.red, coat=redTeam?0x867766:steelBlue
  const trim=redTeam?brass:ice, cab=redTeam?-15:-14
  m.box(-1,0,.2,59,32,4,black,5,-1)
  m.box(0,0,4,61,34,3.5,coat,3,1)
  m.box(8,0,7,40,22,1,panel)
  for(const dir of [-1,1]){
    const y=dir*14
    // Continuous tracks on the armoured barge, rubber skirts and two ducted
    // lift fans on the air cushion craft.
    if(redTeam){
      m.box(-1,y,0,60,9,8,rubber,3)
      for(let x=-28;x<=26;x+=4.5){
        m.box(x,y,0,3.1,9.7,8,dark,1,.5,grey)
        m.box(x,y+dir*4.85,1.6,2.9,.6,3.8,steel)
      }
      m.box(-1,y,8,61,9,2,coat,2,.5)
      m.box(-23,y,10,10,8,9,basalt,1.5,1)
      m.drum(-23,y,18,3,7,basalt)
      m.drum(-23,y,24,3,3.5,t)
      m.drum(-23,y,27.5,3.2,2,steel,3.2,black)
    }else{
      m.box(0,y,1,62,11,6,rubber,4,-.8)
      m.box(0,y,7,63,12,4,0x34404b,4,2)
      for(let x=-25;x<29;x+=6)m.box(x,y+dir*5.5,3,1.5,1.4,5,steel,0,.4)
      m.box(-24,y*.74,9,11,10,8,panel,1)
      const iy=y*.76
      m.rod(-30,iy,19,-22,iy,19,9.6,t,16)
      for(const s of [-1,1]){
        const a=s===1?-21:-31
        m.rod(a-s*1.5,iy,19,a,iy,19,9.7,ice,16)
        m.rod(a,iy,19,a+s*.4,iy,19,8,black,16)
        for(let i=0;i<6;i++){
          const p=i*TAU/6
          m.rod(a+s*.6,iy,19,a+s*.6,iy+Math.cos(p)*7.5,19+Math.sin(p)*7.5,1.05,steelBlue,4)
        }
        m.rod(a+s*.6,iy,19,a+s*2,iy,19,2.4,t,8)
      }
    }
    m.box(4,y,10,49,8,6.4,coat,2,.55,t)
    m.box(4,y+3.8*dir,11,45,1,3,t,0,.2)
    for(let x=-12;x<18;x+=7)m.box(x,y+3.9*dir,10,1.5,1.2,5,trim)
    m.box(7,y,16.4,22,5,1.1,coat,1)
    for(let x=0;x<17;x+=3)m.box(x,y,17.5,1.3,4,.5,panel)
    m.box(23,y,16.4,6,5,2,trim,1,.4)
    m.box(26,y,17,1.4,3,1.5,glow+(redTeam?gold:sky))
    m.rod(16,y,17,28,dir*10,10,.7,rubber)
    // Parallel guide rails and non-slip strips on the floor.
    m.box(9,dir*6.3,8,37,4,.5,steel)
    for(let x=-8;x<27;x+=3)m.box(x,dir*6.3,8.5,1.5,4,.6,dark)
    for(let x=-4;x<=20;x+=9)m.rod(x,dir*3.3,8.5,x+3,0,8.5,.96,gold,4)
  }
  // Hinged bow ramp with alternating warning plates.
  m.box(28.5,0,7,3.2,21,9,coat,.7,.1,t)
  m.box(30.1,0,7,1,21,8,panel)
  for(let i=-4;i<=4;i++){
    m.box(30.6,2.25*i,7,1,1.3,8.5,steel)
    m.box(29.5,2.25*i,15,5,2.25,2,i%2?gold:black)
  }
  m.rod(31,-10,7,31,10,7,1.15,trim)
  m.box(cab-2,0,7,14,24,11,coat,2,1)
  m.box(cab,0,18,11,22,3,t,1)
  m.box(cab,0,21,10,21,4,glass,2,-1)
  m.box(cab,0,23,12,22,1,glow+(redTeam?gold:sky),2)
  for(let i=-2;i<=2;i++)m.box(cab+6,i*4,21,1.5,1.2,4,panel)
  m.box(cab,0,25,13,24,2,trim,1,.2,t)
  m.drum(cab,-5,27,4,1.7,coat,3.4,trim)
  m.rod(cab,6,27,cab-2,6,37,.75,steel)
  m.rod(cab-1,1,33,cab-1,10,33,.75,trim)
  m.box(cab-1,6,34,2,8,1.34,t,.27)
  for(const side of [-1,1]){
    const y=side*17.26
    m.rod(-11,y,19.6,17,y,19.6,.63,trim,5)
    for(const x of [-11,-4,3,10,17])m.rod(x,y,16,x,y,19.6,.6,panel,4)
    m.drum(21,side*13,17.62,1.53,2,panel)
    m.drum(21,side*13,19.62,1.24,1.2,glow+(side>0?red:sky))
    m.box(-6,side*13.5,16.41,7.3,5,2.95,0xb8612d,.81,.27)
    for(const x of [-8,-4])m.box(x,side*13.5,19.36,.92,5,.56,ivory)
  }
  beacon(m,cab-2,6,37)
  if(loaded===1){
    // Lashed equipment on both sides of an armoured cargo fairing.
    for(const dir of [-1,1])m.box(8,dir*7.4,9,25,5,6,rubber,2,.5)
    m.box(8,0,10,23,16,7,redTeam?0x655349:marine,3,1.3,t)
    m.box(7,0,17,12,12,5,coat,3,1,t)
    m.rod(12,0,19,24,0,21,1.6,dark)
    m.rod(22,0,20.6,25,0,21.2,1.9,trim)
    m.drum(5,-2,22,2.6,1,trim)
  }else if(loaded===2){
    // Troop compartment. The canvas roof and tied kit identify an infantry
    // load even when the individual riders are too small to see.
    m.box(7,0,9,26,14,6,dark,2,1)
    m.box(7,0,15,26,16,4,redTeam?0x88734a:0x657d72,2,1)
    for(const x of [-3,7,17]){
      m.box(x,0,19,1.7,13,.9,trim)
      for(const s of [-1,1])m.rod(x,s*7,19,x,s*8,15,.85,trim,4)
    }
    for(const s of [-1,1]){
      m.box(23,4*s,9,5,7,6,coat,1,0,t)
      m.box(23,4*s,15,5,1,.6,steel)
    }
  }
}

// Vary longitudinal sections to model a tapered pressure hull. The wider
// missile boat leaves room for two parallel rows of launch cells.
function submarine(m,t){
  const redTeam=m.red, coat=redTeam?0x534e4a:0x3d5060
  const width=redTeam?10.5:8.3, h=redTeam?9:8
  const section=(x,f)=>Array.from({length:18},(_,i)=>{
    const a=i*TAU/18
    return m.point(x,width*f*Math.cos(a),Math.max(0,.5+f*h*Math.sin(a)))
  })
  const ribs=[[-39,.13,steel],[-34,.4,t],[-31,.58,coat],[-20,.94,panel],
    [-17,.98,coat],[-11,1,t],[13,1,coat],[20,.99,t],[24,.91,coat],[29,.8,panel],
    [33,.59,dark],[35,.35,dark],[36,.08,dark]]
  for(let i=1;i<ribs.length;i++){
    const [x,f,c]=ribs[i]
    m.loft(section(...ribs[i-1]),section(x,f),c,i===ribs.length-1?c:null)
  }
  // Stern planes, sail rudder and forward diving planes.
  for(const dir of [-1,1]){
    m.rod(-29,0,3,-34,dir*14,3,2.3,coat,4)
    m.rod(-33,dir*10,3,-34,dir*14,3,2.4,t,4)
    m.rod(17,dir*6,2,redTeam?15:11,dir*(redTeam?14:16),2,2.1,panel,4)
    m.box(16,dir*9,2,8,6,2,coat,2,.6)
    m.rod(28,dir*5,3,32,dir*5,3,1.65,black)
    m.rod(32,dir*5,3,33,dir*5,3,1.2,steel)
  }
  for(const y of redTeam?[-4,4]:[0]){
    m.rod(-29,y,2,-33,y,12,2.5,coat,4)
    m.rod(-32,y,9,-34,y,14,2.7,t,4)
  }
  const x=redTeam?-7:-1
  m.box(x,0,h-1,redTeam?17:13,10,6,coat,3,.8)
  m.box(x,0,h+5,redTeam?16:12,8.5,4,t,2,1)
  m.box(x,0,h+9,redTeam?14:10,7,3,glass,2)
  m.box(x,0,h+10,redTeam?14.5:10.5,7.5,1,glow+(redTeam?gold:sky),2)
  m.box(x,0,h+12,redTeam?15:11,8,1.6,steel,2,0,t)
  m.rod(x-3,1,h+12,x-3,1,h+20,.85,grey)
  m.rod(x+2,0,h+12,x+2,0,h+24,1.25,dark)
  m.rod(x+2,0,h+24,x+5,0,h+24,1.35,grey)
  m.box(x+5,0,h+23,1.6,2,2,glow+(redTeam?red:sky))
  m.rod(x-3,-4,h+18,x-3,5.5,h+18,.73,steel)
  m.box(x-3,.75,h+18.5,1.76,8,1.4,t,.32)
  for(const side of [-1,1]){
    m.rod(-21,side*width*.68,h*.78,19,side*width*.68,h*.78,.67,steel,4)
    m.rod(21,side*width*.48,h*.84,28,side*width*.3,h*.76,.57,grey,4)
    for(let j=0;j<5;j++)m.box(-20+2.41*j,side*.7*width,h*.65,1.22,1.34,1.64,black)
    m.rod(x-5,side*4,h+12,x+4,side*4,h+12,.64,grey,5)
    m.box(x,side*4,h+9,1.32,1.15,3.21,panel)
  }
  if(redTeam){
    m.box(9,0,6,17,14,3.6,coat,2,.4)
    for(const dir of [-1,1])for(let n=0;n<3;n++){
      m.drum(3.5+5.5*n,dir*3,9.6,2.4,1.2,black)
      m.drum(3.5+5.5*n,dir*3,10.8,1.85,.7,t)
    }
  }else{
    m.box(10,0,7.9,9,4,1,steel,1)
    for(let n=0;n<4;n++)m.box(7+n*2,0,8.9,.9,4,.6,black)
    for(const dir of [-1,1])m.rod(-3,dir*3,13,-5,dir*10,13,1.35,t,4)
  }
  m.drum(-17,0,h-.8,3.3,1.35,steel,3.1,black)
  m.drum(-17,0,h+.6,2.1,.5,grey)
}

// Small embarked jets with separate tails, swept wings and glazed canopy.
function deckJet(m,x,y,z,t){
  const coat=m.red?buff:ivory
  m.rod(x-6,y,z+1.5,x+5,y,z+1.5,1.5,coat,6)
  m.rod(x+4,y,z+1.5,x+8,y,z+1.5,.8,coat,5)
  m.rod(x+1,y,z+3,x+4,y,z+3,1,glass,6)
  for(const side of [-1,1]){
    const wing=dz=>[[3,0],[-3,7],[-5,7],[-3,0]].map(([u,v])=>m.point(x+u,y+side*v,z+dz))
    const a=wing(1.4),b=wing(2.2)
    m.loft(side===1?a:a.reverse(),side===1?b:b.reverse(),steel,coat)
    m.rod(x-3,y+side*4,z+2,x-4,y+side*6,z+2,1.2,t,4)
    m.rod(x-4,y+side,z+2,x-6,y+2*side,z+5,.95,t,4)
    m.box(x-5,y+side*2,z+2,3.5,3,.65,coat)
  }
}

function carrier(m,t){
  const redTeam=m.red, coat=redTeam?0x76675e:steelBlue
  const deck=redTeam?0x776e60:0x53616d, edge=redTeam?buff:ice
  const shape=[[58,1],[43,14],[27,16],[-36,16],[-53,13],[-53,-13],[-36,-16],[27,-16],[43,-14]]
  const ring=(z,f)=>shape.map(([x,y])=>m.point(x*f,y*f,z))
  m.loft(ring(0,.89),ring(4,.94),redTeam?0x722c20:panel)
  m.loft(ring(4,.94),ring(10,1),coat)
  m.loft(ring(10,1),ring(13,1),t)
  m.loft(ring(13,1),ring(16,1.01),panel)
  for(const s of [-1,1]){
    // Recessed hangar flanks, launch boats, elevator housings and sponsons.
    for(const x of [-34,-3,26]){
      m.box(x,15*s,7,14,6,9,coat,1,-.5)
      m.box(x,18*s,9,10,2,6,panel)
      m.box(x,19*s,13,8,.8,1.4,glow+(redTeam?gold:sky))
      for(const y of [-2,2])m.box(x+y,19*s,9,1,1,6,edge)
    }
    for(const x of [-18,12]){
      m.box(x,16*s,8,11,4,3,0xb75d29,1,-.3,ivory)
      m.box(x,16*s,11,5,4,2,edge,1)
    }
    for(const x of [-43,38]){
      m.box(x,s*18,9,10,8,7,coat,2,0,t)
      m.drum(x,s*19.5,16,3,3,panel)
      m.drum(x,s*19.5,19,2.5,3,edge,2)
      m.rod(x,s*21,20,x+3,s*25,22,.86,dark)
    }
  }
  const outline=redTeam?
    [[55,9],[44,18],[-37,21],[-55,17],[-55,-17],[-45,-21],[30,-21],[55,-12]]:
    [[55,9],[44,19],[0,21],[-35,22],[-55,16],[-55,-17],[-31,-21],[12,-24],[55,-15]]
  const shell=(z,f)=>outline.map(([x,y])=>m.point(x*f,y*f,z))
  m.loft(shell(15,1),shell(18,1),t)
  m.loft(shell(18,1),shell(19,1),edge)
  m.loft(shell(19,.98),shell(19.5,.98),panel,deck)
  // Contrast lanes and deck-level markings make the runway legible at 1×.
  const paint=(x,y,a,b,r,col)=>m.rod(x,y,20,a,b,20,r,col,4)
  const y1=redTeam?1:5,y2=redTeam?1:-4.5
  for(const s of [-1,1]){
    paint(-53,y1+s*7,53,y2+s*7,1.05,ivory)
    paint(-50,y1+s*9,34,y2+s*9, .57,gold)
    for(let n=0;n<4;n++)paint(-50+n*3,y1+s*1.5,-50+n*3,y1+s*6,.92,ivory)
    for(let n=0;n<3;n++)paint(19+n*6,y2+s*4,23+n*6,y2,.93,gold)
  }
  for(let n=0;n<10;n++){
    const x=-36+8.4*n,y=y1+(x+53)/106*(y2-y1)
    paint(x,y,x+4,y,.78,ivory)
  }
  if(redTeam){
    // Rising ski-jump bow with steel reinforcement ribs and twin launch arrows.
    m.loft([[36,-7],[54,-7],[54,9],[36,9]].map(([x,y])=>m.point(x,y,19.5)),
      [[36,-7],[54,-7],[54,9],[36,9]].map(([x,y])=>m.point(x,y,x===36?20:25)),t,deck)
    for(const y of [-5,7])m.rod(36,y,20.5,54,y,25.5,1,ivory,4)
    for(const s of [-1,1])m.rod(42,1+s*3.5,22.5,48,1,24,.96,gold,4)
  }else{
    for(const s of [-1,1])paint(36,y2+3*s,52,y2+3*s,.86,black)
    m.box(38,10,19.5,13,9,.65,marine,1,0,t)
    for(let n=-1;n<=1;n++)paint(37+n*3,7,37+n*3,13,1,ivory)
  }
  // Offset island, bridge with dark seam glazing and a separate mast.
  const x=redTeam?-2:-7, y=redTeam?-14:-15
  m.box(x,y,20,26,12,8,coat,2,1)
  m.box(x,y,28,24,11,3,t,2)
  m.box(x+2,y,31,18,10,5,glass,2,-1)
  m.box(x+2,y,33,20,12,1.8,glow+(redTeam?gold:sky),2)
  for(let i=-2;i<=2;i++)for(const s of [-1,1])m.box(x+2+i*3,y+s*6,31,1.3,1.3,5,panel)
  m.box(x+2,y,36,21,13,2,edge,2,0,t)
  m.box(x+3,y,38,12,10,6,coat,2,1,t)
  m.rod(x+4,y,44,x+2,y,57,1,grey)
  m.box(x+3,y,49,1.6,14,1.5,edge)
  m.box(x+3,y,54,2.2,10,1.8,panel)
  beacon(m,x+2,y,56)
  for(const side of [-1,1]){
    m.rod(x+4,y+side*4.5,44,x+2,y+side*2.6,53,.64,edge,4)
    m.rod(x+3,y+side*6,49,x+3,y+side*6,55,.63,dark,5)
    m.box(x+3,y+side*6,55,1.63,1.63,1.32,glow+(side>0?red:sky))
    m.rod(x+11,y+side*6,33,x+14,y+side*6,40,.76,edge,4)
    for(const x of [-42,-30,-18,-6,6,18,30]){
      const y=y1+(x+53)/106*(y2-y1)
      m.drum(x,y+side*8,19.84,.68,.57,glow+0xb8f3e6)
    }
  }
  m.box(x+3,y,50,2,13,2,t)
  if(redTeam){
    for(const s of [-1,1]){
      m.drum(x-9,y+s*3,30,3.1,12,basalt)
      m.drum(x-9,y+s*3,42,3.1,4,t)
      m.drum(x-9,y+s*3,46,3.35,1.6,edge,3.3,black)
    }
    m.box(x+3,y,46,4,11,6,basalt,1)
    m.box(x+5,y,47,1,10,3,t)
  }else{
    m.drum(x-8,y,38,3,3,panel)
    globe(m,x-8,y,41,4.5,ivory)
  }
  for(const px of redTeam?[-34,-15,7,26]:[-16,2,20])deckJet(m,px,redTeam?13:12,20,t)
  deckJet(m,-36,-10,20,t)
}

// Front-line formations. The undercarriages, boots and body armour are
// shared with the regular armies. Each crew has its own equipment and silhouette.
function sapper(m,t,pose){
  infantry(m,t,false,pose,'engineer')
  const enamel=m.red?0xf89919:0xffbd25,casePaint=m.red?0xb5391e:0xe7952d
  // Ribbed hardhat, split headlight and a welder's face shield.
  m.drum(.52,0,27.4,6.64,1.26,0xb96212,6.28,enamel)
  m.box(5.5,0,27.7,5.3,8.3,1.2,enamel,1.6,.51)
  m.drum(.5,0,28.67,5.46,2.35,enamel,5.1)
  m.drum(.5,0,31,5.1,2.57,enamel,3.2)
  m.drum(.5,0,33.5,3.2,.85,enamel,2)
  for(const y of [-2,0,2]){
    const z=y?33.6:34.65
    m.rod(-3.82,y,31.45,-1.71,y,z,.58,0xffcf5a,5)
    m.rod(-1.71,y,z,3.1,y,z,.66,0xffcf5a,5)
    m.rod(3.1,y,z,5.33,y,30.5,.52,0xffdc7d,5)
  }
  m.drum(.5,0,29.1,5.61,1.24,0x45362c,5.48)
  m.rod(5.4,0,29.7,6.8,0,29.7,1.99,steel)
  m.rod(6.8,0,29.7,7.05,0,29.7,1.37,glow+ivory)
  m.box(-5.8,0,12.8,4.74,9.48,10.36,t,1,.4)
  m.box(-8.05,0,15.1,.91,7.23,4.7,panel,.26)
  for(const s of [-1,1]){
    m.box(-6,s*3.32,13,5.2,.98,10.58,0x433834)
    m.box(-8.49,s*2.7,21.13,.61,2.28,1,ivory)
    m.rod(4.8+s*2.8,7.72,12.2,4.8+s*2.2,7.72,15.9,.59,black,6)
  }
  // Stamped steel tool case and raised, open-ended spanner.
  m.rod(2.6,7.72,15.87,7,7.72,15.87,.61,black)
  m.box(4.8,7.72,5.12,13,6.7,7.94,casePaint,1,.35)
  m.box(4.8,7.72,11.6,13.53,7.27,1.96,casePaint,.89,.68)
  m.box(4.8,7.72,10.33,13.34,7.1,1.21,rubber,.93)
  for(const k of [-1,1]){
    m.box(4.8+3.92*k,7.72,5,1.12,7.34,8.53,steel)
    m.box(4.8+3.92*k,11.48,9.4,1.53,.45,2.64,zinc)
  }
  m.box(4.8,11.16,6.54,5.32,.28,1.39,ivory)
  m.box(4.8,11.16,5.55,1.34,.31,3.81,ivory)
  const sway=5+pose*.75
  m.rod(5,-6.4,14.4,12.5+sway,-6.4,28.4,1.11,zinc,7)
  m.rod(5.51,-6.4,15.1,11.3,-6.4,21.62,1.43,0x6c4632)
  m.rod(11.66+sway,-6.4,27.67,13+sway,-6.4,29.33,2.29,steel)
  m.rod(12.6+sway,-6.4,28.72,16.13+sway,-6.4,29.8,1.39,zinc)
  m.rod(16.13+sway,-6.4,29.8,17.12+sway,-6.4,32.23,1.28,grey)
  m.rod(12.6+sway,-6.4,28.72,11.33+sway,-6.4,32.12,1.39,zinc)
  m.rod(11.33+sway,-6.4,32.12,12.43+sway,-6.4,34.12,1.28,grey)
}

function marksman(m,t,pose){
  infantry(m,t,false,pose,'sharpshooter')
  const leaf=[0x475637,0x93845d,0x796e4a,0x576448,0x989052]
  // Net hood drapes over a shoulder cape. Patches follow the cloth.
  m.drum(.1,0,27.4,6.48,4.09,0x52634c,5.6)
  m.drum(.2,0,31.49,5.6,2.5,leaf[3],3.3)
  m.drum(.35,0,27.12,7.21,1.67,leaf[3],6)
  m.box(-3.9,0,10.1,7.89,14.74,13.1,leaf[0],2,1.46)
  for(let i=0;i<17;i++){
    const a=(i+.5)*TAU/17,x=Math.cos(a),y=Math.sin(a),z=26.3+i%3
    m.rod(.4+x*3.82,y*3.82,33.86,.4+x*6,y*6,30.13,1.12,leaf[i%5],4)
    if(x<.55)m.rod(x*6.12,y*6.12,30.14,x*7.22,y*7.26,z,1.14,leaf[(i+2)%5],4)
    if(x<.49)m.rod(x*5-2,y*6.81,23.5,x*7-4,y*9.5,9+i%3*2,1.49,leaf[(i+3)%5],4)
  }
  m.rod(-4,5,22,1,5,22,1.72,t)
  m.box(9,3,18.4,15,3.35,3.86,0x987041,.5)
  m.box(7.5,3,21.25,9.43,3.53,2.1,black,.44)
  m.box(9.9,3,15.9,3.8,2.87,3.64,panel)
  m.rod(12,3,21,39,3,22,1.18,black)
  for(let i=0;i<7;i++)m.rod(14+2*i,3,21+2*i/27,16+2*i,3,21+2*(i+1)/27,1.7,leaf[i%5],6)
  m.rod(32,3,22,39,3,22,1.66,panel)
  for(const y of [-1,1])m.rod(20,3,21,24,3+y*3.48,17,0.64,black)
  m.rod(4.9,3,24.3,18.5,3,24.3,1.39,panel)
  m.rod(13.5,3,24.3,18.5,3,24.3,2.13,black)
  m.rod(18.5,3,24.3,19,3,24.3,1.47,glow+red)
  m.rod(10,3,24,10,3,26.5,1.47,steel)
}

function fallout(m,t,pose){
  infantry(m,t,false,pose,'radTrooper')
  const lime=glow+0x9feb33
  // Sealed pressure hood, charcoal filters and ribbed feed hoses.
  m.drum(.35,0,22,6.7,8.9,0xdba626,6.28)
  m.drum(.35,0,30.9,6.28,3.63,0xf2cf49,4.01)
  m.drum(.35,0,34.53,4.01,.92,0xb79a41,2.56,0x8d7434,10)
  m.box(5,0,23,5.2,11,8.87,0x8c6831,1.81)
  m.box(6.18,0,23.63,4.2,10.39,7.21,rubber,1.64)
  m.box(8.02,0,25.64,1,8.01,3.84,0x215239)
  m.box(8.4,0,27.64,.66,7.88,1.6,lime)
  m.box(8.49,-1.16,25.81,.65,.49,3.53,black)
  for(const side of [-1,1]){
    m.box(-1,side*5.24,13,9,5.2,10,0xaf8430,1,.48)
    m.box(-1,side*6.64,18,8.23,3.46,4.89,t,1,.58)
    m.box(-1,side*7.78,16,7.51,1.27,1.14,black)
    m.drum(-7,side*4,11,3.4,15,steel)
    m.drum(-7,side*4,19,3.7,5,lime)
    m.drum(-7,side*4,26,3.4,4,t,2)
    for(const z of [12,18,24,27])m.drum(-7,side*4,z,3.63,.96,black)
    m.rod(6,side*3,23,9.4,side*3.8,22.34,2.16,steel)
    m.rod(9.4,side*3.8,22.34,9.89,side*3.98,22.19,1.5,black)
    m.rod(-6,side*7,15,0,side*8,16,1.5,black)
    m.rod(0,side*8,16,7,side*4,22,1.48,black)
    for(let j=1;j<6;j++)m.rod(j,side*(8-j*.54),16+j*.85,j+.41,side*(8-(j+.41)*.54),16+(j+.41)*.85,1.62,steel)
  }

  m.rod(5,4,20,22,4,20,3.6,panel)
  for(let i=0;i<3;i++)m.rod(11+i*4,4,20,13+i*4,4,20,3.9,lime)
  m.rod(22,4,20,25,4,20,2.6,lime)
  for(let i=0;i<4;i++){
    const y=4+Math.cos(i*TAU/4)*3.7,z=20+Math.sin(i*TAU/4)*3.7
    m.rod(8,y,z,23,y,z,.85,rubber,4)
  }
  m.rod(21.92,4,20,23.62,4,20,4.2,steel,8)
  m.rod(23.62,4,20,24,4,20,3.6,black,8)
}
function paratrooper(m,t,pose){
  infantry(m,t,false,pose,'para')
  // Bulging folded rig, risers with metal buckles, maroon jump beret.
  m.box(-6.9,0,11.25,6.61,12.85,12.55,0x95805c,1.72,.53)
  m.box(-7.03,0,23.8,5.62,11.75,1.84,0xb19c70,1.72,.66)
  for(const side of [-1,1]){
    m.box(-7,side*3.7,11,7.03,1.48,14.6,0x44392d,.42)
    m.box(-10.4,side*3.7,16.26,.74,2.67,2.23,grey)
    m.box(-10.8,side*3.7,17,.42,1.52,.77,black)
    m.rod(-6.6,side*3.7,25.35,1,side*4.55,22,.98,0x725d40,5)
    m.rod(1,side*4.55,22,5,side*1.21,14.5,.96,ivory,6)
    m.box(.5,side*5.8,17.91,4.85,3.8,3,t,.8)
  }
  m.drum(.5,0,27.22,5.01,1.59,black)
  m.drum(.5,-.91,28.43,5.92,2.79,0x92241f,6.34,0xc34931)
  m.drum(.5,-1.24,31.12,6.41,2.24,0xb9342b,4.7,0xe14c35)
  m.box(5.95,1.71,29.14,.88,2.63,2.4,brass,.21)
  m.box(6.47,1.71,30.1,.38,3.88,.8,ivory)
  m.box(3,3,17,6,3,4,t,.41)
  m.rod(10,3,24,15,3,24,1.45,steel)
  m.rod(15,3,24,15.5,3,24,1.25,glow+sky)
  m.box(16,3,22.11,1,1.55,1.91,black)
  for(let j=0;j<4;j++)m.box(10+j*1.85,3.86,20.6,.71,.74,1.5,steel)
}

function saboteur(m,t,pose){
  infantry(m,t,false,pose,'saboteur')
  // Olive patrol cap, red neckerchief, bright team armbands and a pulse
  // pack. The white chevrons and amber lamp remain legible on a small map.
  const olive=0x77854b,scarlet=0xdb361c
  m.drum(.35,0,27.2,5.39,1.17,0x43442b)
  m.drum(.35,0,28.37,5.69,3.51,olive,5.51,0x97a663,10)
  m.drum(.35,0,31.88,5.51,.89,0x8a9251,4.8,0x77874d,10)
  for(const s of [-1,1])m.rod(3.36,s*3.36,32.87,-3.46,s*2.47,32.91,.36,0x666837,4)
  m.rod(-2,4,22,-7,10,18+pose,1.57,scarlet,4)
  m.rod(-7,10,18+pose,-12,11,16+pose,1.2,scarlet,4)
  m.box(5.4,0,27,7.2,10,1.8,olive,2.6,.6)
  m.box(6,0,29,1.4,3,2.8,ivory)
  m.box(6.8,0,29.7,.5,2,1.4,red)
  m.drum(1,0,21.5,6.3,2.2,scarlet)
  m.rod(2,-4,23,-7,-9,21+pose,1.6,scarlet,4)
  m.box(-7,0,11,7.5,13,15.5,black,1.6,1.25)
  m.box(-7,0,12,8,14,10,t,1)
  for(const s of [-1,1]){
    m.box(-7,s*5,12,6,4.7,14,0xf09a24,1,.6)
    m.box(-7,s*5,17,6.4,5.1,3.2,steel,.9)
    m.box(0,s*6,17,6,3.5,5,t,.8)
    m.rod(2,s*4,21,4,s*3,14,1.4,0x565d3b,6)
    m.rod(-11.2,0,15,-11.2,4*s,19,1,ivory)
  }
  m.box(9,3,14,6,9,9,0xbc3f26,1)
  m.box(12,3,15,1,7,6,black,.3)
  for(let i=0;i<3;i++)m.box(12.54,1+i*2,16,1,1.18,3.72,i===2?glow+gold:steel)
  m.box(9,3,18,6.5,9.3,2,dark)
  m.box(10,3,23,4,6,1.4,glow+gold)
  m.drum(-8,0,26,3.2,1.6,steel)
  m.drum(-8,0,27.6,2.4,2.8,glow+red,1.9)
  beacon(m,-8,0,30)
}
function hunterBody(m,t){
  tracked(m,t,false)
  // Spaced armour skirts step down toward the nose of the wedge hull.
  const slate=0x536875
  for(const s of [-1,1]){
    m.box(-1,s*14,9,37,6,5,slate,1.5,1)
    for(let i=-2;i<=2;i++){
      const x=i*7.4,y=s*16.3
      m.box(x,y,6,7,2.6,8,i===-1||i===2?t:steelBlue,.5,.35)
      m.box(x,y,13.6,5,2.6,1,grey)
      m.box(x,s*13.5,13,6.8,4,1.7,i%2?t:slate,.6)
    }
    m.box(18,s*8,10,6,12,4,slate,1.5,1)
    m.box(21,s*10,10,1,3.5,1.6,glow+ivory)
    m.box(-19,s*7,11,6,7,4,rubber,.7)
    m.rod(-17,s*7,12,-23,s*7,14,1.9,dark,8)
  }
  m.box(17,0,10,11,15,5.5,steelBlue,1,.95)
  m.box(17,0,15.5,9,5,.95,t)
  m.box(15,0,16.5,4.5,6,.8,glass)
}
function hunterGun(m,t){
  // Broad, low turret, recessed commander cupola and a long striped muzzle.
  m.box(-3,0,16.5,29,24,5.5,marine,4,1.8)
  m.box(-4,0,22,25,20,4.75,steelBlue,3,2,0x697d88)
  m.box(-15,0,19,6,20,5,t,1.4,.8)
  for(const s of [-1,1]){
    m.box(-2,s*10,18,22,6,6,t,2,1)
    m.rod(-11,s*11,22,-6,s*11,25,1.6,grey)
    m.rod(-7,s*11,22,-2,s*11,25,1.6,grey)
    m.rod(3,s*5,20.5,14,s*4,21,2.5,black)
    m.box(6,s*6,21,10,5,4,marine,1,.6)
  }
  m.drum(-7,-3.6,26.2,4.7,1.8,rubber)
  m.drum(-7,-3.6,28,3.9,1.4,t)
  m.box(-3,4,26.2,8,5,4,dark,.6)
  m.box(.9,4,27.2,1.1,4,2,glow+red)
  // Offset thermal optic, mantlet actuators, ERA tiles and crew rails.
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      m.box(2+i*3.02,7.79*s,24.26,2.82,4.71,1.93,i===1?steelBlue:marine,.42,.14)
      m.box(2+i*3.02,7.79*s,26.13,2.39,.61,.41,steel)
    }
    m.rod(-14,s*10.41,25,0,s*10.41,25,.48,zinc,5)
    for(let j=0;j<3;j++)m.rod(-14+j*7,s*10.41,22,-14+j*7,s*10.41,25,.55,steel,5)
    m.rod(11,s*3.84,23,23,s*3.47,23.22,1.29,dark,6)
    m.rod(17,s*3.84,23,23.1,s*3.47,23.22,1.37,grey,6)
  }
  m.box(-3.5,4,30.11,7.33,4.48,.85,ice,.4)
  m.box(-7,-3.42,29.41,1.23,6.44,.55,panel)
  m.rod(-1.2,-5.17,26.6,-1.2,-5.17,29.57,1.47,steel)
  m.rod(-1.2,-5.17,29.57,1.48,-5.17,29.57,1.53,dark)
  m.rod(1.48,-5.17,29.57,1.83,-5.17,29.57,1.16,glow+sky)
  antenna(m,-11,7,24,10)
  m.rod(5,0,21,19,0,22,4.7,steelBlue,10)
  m.rod(10,0,21.4,16,0,21.9,5,t,10)
  m.rod(18,0,22,46,0,24,2.5,zinc,10)
  m.rod(19,0,22,28,0,22.7,2.95,dark,10)
  m.rod(39,0,23.55,42,0,23.8,2.85,t,10)
  m.rod(44,0,23.86,52,0,24.4,3.55,black,8)
  m.rod(45,0,23.9,47.4,0,24.1,3.75,ivory,8)
  m.rod(49,0,24.2,51,0,24.34,3.75,ivory,8)
}
// Insulated skirts feed two outboard capacitor banks. The copper ring stack
// and porcelain baffles are broad enough to read on a phone at default zoom.
function teslaTank(m,t){
  tracked(m,t,false)
  const alloy=0x35435a,gunmetal=0x222a39,copper=0xda7939,ceramic=0xd3e4ee
  const cell=glow+0x62cfff
  for(const s of [-1,1]){
    const y=s*15
    // Recessed blue capacitor cells, armoured lids and retaining straps.
    m.box(0,y,8,39,8,7,gunmetal,1.3,.4)
    for(let j=-2;j<=2;j++){
      const x=j*7.7
      m.box(x,y,11.7,7.25,8,4.2,j===0||Math.abs(j)===2?t:alloy,.81,.5)
      m.box(x,19*s,9.2,6.8,1.25,4.28,j%2?marine:t,.56,.16)
      m.box(x,19.6*s,10,4.71,.5,2.43,black,.25)
      m.box(x,20*s,10.53,3.66,.52,1.36,cell)
      m.rod(x+2.34,16*s,15.92,x+2.34,13*s,15.92,.63,zinc,5)
    }
    m.rod(10,15*s,16,-13,15*s,16,1.38,copper,7)
    for(let j=-1;j<=1;j++)m.rod(j*8-2,y,16,j*8,y,16,1.63,black,7)
    // Ceramic posts and grounded conductors behind the cage.
    const x=-14
    m.box(x,y,14,10,8.5,4,alloy,1)
    m.drum(x,y,18,4.1,4,t,3.55,steel,10)
    m.drum(x,y,22,2.05,8,gunmetal)
    for(let i=0;i<3;i++)m.drum(x,y,22+2.3*i,3.71,1.24,ceramic,2.76,ice,10)
    m.drum(x,y,29,2.93,1.7,copper,2.85)
    m.drum(x,y,30.7,2.92,1.5,cell,1.86,glow+ivory,10)
    m.rod(-12,12*s,18,-6,8*s,22,1.72,copper)
    m.rod(-11,12*s,18,-5.5,12*s,21,1.5,gunmetal)
    m.rod(-5.5,12*s,21,4,12*s,21,1.5,gunmetal)
    m.rod(4,12*s,21,7,9*s,23,1.5,copper)
    for(const a of [-4.5,-3.24,1.46,2.72])m.rod(a,12*s,21,a+.7,12*s,21,1.68,grey,7)
    m.box(15.67,11*s,16.1,5.9,8.17,1.61,gunmetal,.44)
    for(let n=0;n<4;n++)m.box(14+n*1.22,11*s,17.63,.63,6.13,.69,steelBlue)
    for(const a of [-7,7]){
      m.rod(a,16*s,16,a,16*s,19.5,.48,zinc,5)
      m.rod(a,16*s,19.5,a-1,15*s,19.7,.44,steel,5)
    }
    m.rod(-7,16*s,19.5,7,16*s,19.5,.48,zinc,5)
    m.box(18,11*s,12,6.5,10,5,t,1.2,.9)
    m.box(21.25,11*s,13,2.1,7,3.5,gunmetal,.7)
    m.box(22.39,11*s,14,.58,5.32,1.29,glow+ivory)
    m.rod(23,1*s,7,21,15*s,7,1.4,steelBlue,5)
    m.box(18,16*s,10,4,5,3,brass,.5)
  }
  m.box(15,0,13,12.5,18,5.5,alloy,2,1)
  m.box(13.9,0,18.5,7.36,14,3.9,t,1.7,1)
  m.box(17.8,0,18.7,1.74,10,2.13,glass,.27)
  m.box(18.8,0,19.66,.4,9,1.05,cell)
  m.box(22.2,0,9,2,13,4.61,gunmetal,.7)
  for(let i=-1;i<=1;i++)m.rod(23.4,4*i-1.18,9.74,23.4,4*i+1.18,13.62,.89,gold,5)
  // Crown of an air-core winding. The terminal is axisymmetric, so changing
  // targets never needs a second rotating atlas or a barrel kick.
  m.drum(0,0,16.5,13,4.35,gunmetal,11.87,t,12)
  m.drum(0,0,20.8,11.65,2.2,t,10.5)
  m.drum(0,0,23,10.15,2.1,dark,8.77)
  m.drum(0,0,25,5.86,15.6,cell,5.36)
  for(let k=0;k<12;k++){
    const u=k*TAU/12,x=Math.cos(u),y=Math.sin(u)
    m.drum(x*9.95,y*9.95,22.61,.93,1.14,k%3===0?brass:zinc,.82,steel,6)
    m.rod(x*9.81,y*9.81,21.5,x*11.92,y*11.92,18.31,.72,steel,5)
  }
  for(let i=0;i<4;i++){
    const z=24.85+4.08*i,r=9.1-i*.55
    m.drum(0,0,z,r-.55,1.09,0x784022,r)
    m.drum(0,0,z+1.09,r,1.33,copper,r-.9,0xffc985)
    m.drum(0,0,z+2.42,r-.4,.99,glow+0x64bfe9,r-.78)
  }
  m.drum(0,0,40,6.3,2.12,ceramic,5.26)
  m.drum(0,0,42,5.7,3,alloy,7)
  m.drum(0,0,45,7,1.29,cell,7,cell)
  m.drum(0,0,46.29,7,1.6,steelBlue,6.42)
  for(let i=0;i<6;i++){
    const a=i*TAU/6,x=Math.cos(a),y=Math.sin(a)
    m.rod(6.7*x,6.7*y,43,7.4*x,7.4*y,46.2,.76,gunmetal,5)
    m.rod(7.4*x,7.4*y,46.2,4.7*x,4.7*y,49.5,.74,brass,5)
  }
  globe(m,0,0,47.89,5.75,0x709ebe)
  m.drum(0,0,52.78,2.9,1.14,glow+0xbbf4ff,2,glow+ivory)
  m.effect('inductor',0,0,52.5,[-15,15].map(y=>project(...m.point(-14,y,31.9))))
}


function breach(m,t){
  wheels(m,[-13,-5,12],13,5)
  m.box(0,0,5,39,20,5,steel,2)
  m.box(12,0,10,14,19,12,t,2,1.4)
  m.box(18,0,14,2,16,5,glass,1)
  m.box(12,0,20,13,18,2,sand,1)
  m.box(20,0,7,3,22,4,rubber,1)
  for(const side of [-1,1])m.box(20,7*side,10,2,4,2,glow+ivory)
  const base=10,x=-8
  m.box(x,0,base-2,25,24,4,panel,2)
  for(const sign of [-1,1]){
    const y=sign*6
    m.rod(x-11,y,base+7,x+11,y,base+7,6.1,0xcd612e,12)
    for(const dx of [-10,-6,6,10])m.rod(x+dx-1,y,base+7,x+dx+1,y,base+7,6.45,Math.abs(dx)>8?steel:gold,12)
    m.rod(x-12,y,base+7,x-11,y,base+7,4,black)
    m.box(x,sign*12,base+4,12,2.5,7,t,1)
    for(let i=-1;i<=1;i++)m.rod(x+i*4-1.6,sign*13.5,base+5,x+i*4+1,sign*13.5,base+10,1.2,gold)
  }
  m.box(x,0,base+11,11,11,3,black,2)
  m.drum(x,0,base+14,4,2,gold)
  m.drum(x,0,base+16,2.7,3,glow+red)
  beacon(m,x,0,base+19)
  // Squared diesel cab, paired canvas rolls, reinforced grille and spares.
  m.box(19,0,10.5,1.78,10.2,4.15,panel,.21)
  m.box(19.1,0,14,1.03,15.24,5.19,glass,.27)
  m.box(19.7,0,17.35,.38,15.5,.95,0x97c3bf)
  m.box(19.89,0,14,.54,1.03,5.04,zinc)
  for(let i=-2;i<=2;i++)m.box(19.98,i*1.73,10,.43,.9,4.26,steel)
  for(const s of [-1,1]){
    m.box(13,s*9.31,15,8.78,1.11,4.14,glass,.27)
    m.box(13,s*9.82,17.61,9.27,.55,.75,0x74acb7)
    m.box(13,s*9.3,13.56,9,.68,1.12,0x83401e)
    m.rod(18.2,s*7.3,17,18.2,s*12.13,17.61,.58,dark)
    m.box(18.2,s*12.13,16.03,2.5,1.3,3.42,steel,.44)
    m.box(11.59,s*10,9,13.3,6.3,1.82,basalt,.54)
    m.box(-10,s*12,9.48,23,4.87,1.37,0x89582c,.4)
    m.rod(-19.4,s*9,15,-23,s*9,15,4.5,rubber,10)
    m.rod(-19.4,s*9,15,-23.28,s*9,15,2.67,steel,10)
    m.rod(4.3,s*10.89,8,4.3,s*10.89,25,1.45,dark)
    m.rod(4.3,s*10.89,14,4.3,s*10.89,21,1.57,grey)
    m.rod(6,s*7.8,22,17.43,s*7.8,22,.53,rubber,5)
    m.rod(14,s*4,22.64,15,s*4,22.64,1.27,glow+gold)
  }
  m.box(10.31,0,22,6.69,14,1.1,0x725d40,.62)
  for(let i=-1;i<=1;i++)m.rod(8.1+i*2.27,-6,23,8.1+i*2.27,6,23,1.11,0xb1986b)
  for(const y of [-4,4])m.box(10.31,y,22,7.36,1.28,2.53,rubber)
}


function siegeBase(m,t){
  m.box(0,0,6,74,74,12,steelBlue,14,4)
  m.drum(0,0,18,31,11,marine,28,ivory,16)
  m.drum(0,0,28,27,5,t,27,steel,16)
  m.drum(0,0,33,24,5,panel)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(26,0,14,18,23,9,grey,2,2)
    m.box(29,0,21,12,17,4,t,2)
    for(let j=-2;j<=2;j++)m.box(31,3*j,25,7,1.6,1,dark)
    m.drum(22,22,14,7,6,black)
    m.drum(22,22,20,5,3,gold,4)
  }
}
function siegeBarrel(m,t){
  m.box(-4,0,36,48,37,17,steelBlue,7,3,ice)
  m.box(-8,0,50,34,27,6,t,4,2)
  m.drum(-12,0,56,8,3,panel)
  m.drum(-12,0,59,6.2,2,grey)
  for(const s of [-1,1]){
    m.box(9,s*12,44,22,10,13,marine,3,1)
    m.box(10,s*12,55,18,8,4,t,1)
    m.rod(10,s*7,45,35,s*7,53,2.6,black)
    m.rod(24,s*7,49,35,s*7,53,2.9,zinc)
  }
  m.rod(7,0,49,39,0,60,7.4,dark)
  m.rod(19,0,53,32,0,57.5,8.3,t)
  m.rod(34,0,58,70,0,71,4.8,steel)
  m.rod(61,0,68,73,0,72,6.3,panel)
  m.rod(68,0,70,70,0,71,6.6,gold)
  m.rod(73,0,72,74,0,72.3,4,black)
  // Separate recoil dampers, range-finding binoculars and turret walkway.
  for(const s of [-1,1]){
    m.rod(12,13*s,49,12,22*s,49,6.89,panel,12)
    m.rod(12,22*s,49,12,23*s,49,5.88,steelBlue,12)
    m.rod(12,23*s,49,12,24*s,49,3.89,t,12)
    m.rod(0,9.5*s,41,-18,9.5*s,41,2.1,black)
    m.rod(-21,15*s,43,-21,15*s,54,1,grey)
    m.rod(-21,15*s,54,-1,15*s,54,1,grey)
    m.rod(-1,15*s,54,-1,15*s,43,1,grey)
    for(let j=0;j<4;j++)m.rod(-16+j*4,18*s,41,-16+j*4,20*s,48,1.35,steel)
    m.box(7,10*s,58.86,11,5.63,4.5,marine,.64)
    m.box(12.64,10*s,59.9,.61,4.41,2.31,glow+sky)
    m.rod(20,s*4.25,54,43,s*4.25,61.83,1.17,brass)
  }
  vents(m,-4,0,56,6,16)
  antenna(m,-18,-10,55,14)
  for(let j=0;j<5;j++)m.rod(40+j*3,0,60.47+j*1.07,41.12+j*3,0,60.87+j*1.07,5.11,grey,12)
  m.rod(55,0,65.7,60,0,67.52,5.77,t,12)
}
function falcon(m,t){
  const graphite=0x364253,paint=0x707d8b
  // Mirrored planform, hardpoint rails, elevons and navigation lights.
  for(const s of [-1,1]){
    const wing=(pts,z,h,c)=>{
      const ring=k=>pts.map(([x,y])=>m.point(x,s*y,k))
      const a=ring(z),b=ring(z+h)
      m.loft(s===1?a:a.reverse(),s===1?b:b.reverse(),c)
    }
    wing([[22,3],[-10,34],[-19,31],[-16,3]],6,2.6,graphite)
    wing([[16,5],[-10,33],[-13,32],[8,5]],8.6,.47,paint)
    wing([[-3,26],[-10,34],[-17,31],[-12,24]],9,.62,t)
    wing([[-11.5,12],[-13.5,28],[-17,27],[-15,13]],8.64,.77,0x545f6c)
    wing([[-14,5],[-27,20],[-33,16],[-25,2]],8,2,steelBlue)
    wing([[-22,14],[-27,20],[-33,16],[-26,11]],10,.63,t)
    m.rod(-25,6*s,8,4,6*s,8,4.2,graphite,12)
    m.rod(-23,6*s,8,-5,6*s,8,4.41,0x555e6a,12)
    m.rod(-28,6*s,8,-23,6*s,8,4.5,panel)
    m.rod(-29,6*s,8,-28,6*s,8,3,glow+sky)
    for(let j=0;j<3;j++)m.rod(-26.74+j*1.46,6*s,8,-26.09+j*1.46,6*s,8,4.64,steel)
    const blade=(dy,pts)=>pts.map(([x,y,z])=>m.point(x,s*(y+dy),z))
    const fin=(pts,c)=>{
      const a=blade(-1,pts),b=blade(1,pts)
      m.loft(a,b,c)
      m.face([...a].reverse(),c)
    }
    fin([[-12,6,10],[-24,6,10],[-29,11,22],[-22,11,22]],graphite)
    fin([[-19.9,9,19],[-28,9,19],[-29.4,11,22],[-22,11,22]],t)
    m.rod(-16,18*s,5,5,18*s,5,2.6,ivory)
    m.rod(3,18*s,5,6,18*s,5,2.32,red)
    m.rod(-16,27*s,5,-1,27*s,5,1.39,ice)
    m.rod(-1,27*s,5,1,27*s,5,1.32,rubber)
    m.drum(-11.87,32*s,8.91,.89,1.28,glow+(s>0?red:0x64ffc3))
    m.box(-3,15*s,8.65,4.83,2.77,.61,ice,.2)
  }
  // Tapered radome and canopy made from successive airfoil stations.
  const section=(x,w,h,z)=>Array.from({length:12},(_,i)=>{
    const a=TAU*(i+.5)/12
    return m.point(x,Math.cos(a)*w,z+Math.sin(a)*h)
  })
  const fuselage=rows=>{
    let ring
    for(const [x,w,h,z,c] of rows){
      const next=section(x,w,h,z)
      if(ring)m.loft(ring,next,c,null)
      else m.face([...next].reverse(),graphite)
      ring=next
    }
    m.face(ring,panel)
  }
  fuselage([[-23,4,2,8],[-12,7.21,4.85,9,graphite],[6,8.23,6.55,9.19,paint],[16,6.31,5.75,8.56,steelBlue],[20,5.25,4.58,8.2,t],[23,4.59,3.78,8.2,ice],[34,1.28,1.06,7.69,graphite],[38,.3,.3,7.4,panel]])
  fuselage([[-6,2,1,13],[3,4.21,4.53,14.88,graphite],[7,4.64,5.46,14.67,glass],[8,4.71,5.57,14.56,ice],[13,3.63,4.26,14.12,0x356280],[17.62,1.66,1.31,13,glass]])
  m.rod(4,1.5,19.19,13,1.4,18.05,.57,glow+0xb8f0fc)
  for(const s of [-1,1]){
    m.rod(-15,s*6.88,11.88,-2,s*7.85,11.79,.59,grey,5)
    m.rod(-5,s*8.28,12.14,4,s*7.17,12.23,.83,t,5)
    m.rod(4,s*7.12,10,6,s*7.12,10,2.73,panel,4)
    m.rod(6,s*7.12,10,6.55,s*7.12,10,2.03,black,4)
  }
}

// Large fixed landmarks remain readable when the view is far out. All
// silhouettes live in the same depth and cast-shadow passes as the buildings.
function regimentalCrest(m,t){
  // Raised enamelled helmet over ceremonial crossed rifles at the parapet.
  m.turn(TAU/8)
  const x=m.red?0:1,y=m.red?-16:0,z=m.red?46:35
  const c=m.red?0xb38d53:0x90a5aa
  for(const s of [-1,1]){
    m.rod(x,y+11*s,z-5,x,y+8*s,z+10,1.7,steel,5)
    m.rod(x+1,y+s*15,z+3,x+1,y-s*13,z+28,1.6,black,6)
    m.rod(x+1,y+s*15,z+3,x+1,y-s*8,z+23,1.81,c,6)
    m.rod(x+1,y+s*16,z+2,x+1,y+s*9,z+8,2.6,brass,5)
    m.rod(x+1,y-s*10,z+25,x+1,y-s*15,z+30,1.25,ivory,5)
  }
  m.box(x,y,z,9,29,4,steel,1)
  m.box(x+.42,y,z+4,8,25,4,t,1)
  m.drum(x,y,z+8,8.62,3,dark)
  m.drum(x,y,z+11,11.71,1.95,panel,11.21)
  m.drum(x,y,z+12.95,11.45,1.48,glow+0xeac77b,10.41)
  m.drum(x,y,z+14.43,9.57,5.65,c,8.25)
  m.drum(x,y,z+20.08,8.25,3.63,c,5.3)
  m.drum(x,y,z+23.71,5.3,1.27,c,2)
  m.rod(x-5.72,y,z+23.34,x+6.31,y,z+23.34,1.45,zinc)
  m.box(x+8.6,y,z+15,2.42,6.66,4.21,t,1)
  m.box(x+9.9,y,z+16,.48,4.23,1.67,ivory)
  m.turn(0)
}
function switchgear(m,t){
  m.turn(TAU/8)
  const x=32,z=m.red?38:26
  for(const s of [-1,1]){
    m.rod(x-4,s*10,z-19,x,s*10,z+18,1.52,dark,5)
    m.rod(x-6,s*9,z-4,x,s*10,z+2,1.22,brass)
    m.box(x,s*10,z+3,5,2.5,16,t,.4)
    m.drum(x,s*10,z+17,1.8,2,glow+0xc6ffac)
  }
  m.box(x+1,0,z,6,22,22,panel,2,.33)
  m.box(x+3.41,0,z+1.51,2,19.42,18.77,0x444324,1.49)
  const hot=glow+0xffdf47
  const plate=points=>m.face(points.map(([u,v])=>m.point(x+4.86,-u,z+v)),hot)
  plate([[1,19],[-6,10],[.2,10],[5.2,19]].reverse())
  plate([[-6,10],[-1,9],[6,12]].reverse())
  plate([[-6,9],[-6,10],[6,12],[6,10]])
  plate([[-1,9],[-4,2],[6,10]].reverse())

  m.turn(0)
}
function cargoHopper(m,t){
  const x=m.red?0:-20,y=m.red?36:34,z=m.red?32:52
  // A visible stockpile of angular ore on a steel staging rack.
  m.box(x,y,z,35,20,4,rubber,1)
  m.box(x,y,z+4,34,20,3,0x805332,1.1)
  for(const s of [-1,1]){
    m.box(x,y+s*10,z+3,35,1.81,6,t,1)
    m.box(x,y+s*10,z+9,36,2.11,1,grey)
    m.box(x+s*17,y,z+3,1.81,22,6,steel,.56)
    for(let i=-2;i<=2;i++)m.box(x+8*i,y+s*11,z+1,1.52,2.11,9.47,brass)
  }
  for(let i=0;i<22;i++){
    const j=Math.floor(i/7),a=i%7
    const r=2.69+(i*11%9)*.24,h=5+(13*i%8)
    const level=z+5.1+(3-Math.abs(a-3))*(j===1?2.3:1.03)
    const u=x+4.02*(a-3),v=y+(j-1)*5.5
    m.drum(u,v,level-4,r*.71,h*.53,0xbc691f,r,gold,5)
    m.drum(u,v,level-4+h*.53,r,h*.62,[0xffb531,0xe58f1f,0xf7c936,0xffda60][i%4],.88,glow+0xffef8d,5)
  }
}
function assemblyRig(m,t){
  // Cantilever gantry carries a tracked chassis over the main bay.
  const y=m.red?-10:0,x=45
  if(m.red){
    hoist(m,-28,-10,63,26,6,brass)
    m.box(-19,-10,90,49,15,12,0xcd8d2c,1.3)
    m.box(-28,-10,89,16,18,13,t,1.5)
    for(const s of [-1,1]){
      for(const z of [89,99])m.box(19,y+5*s,z,58,2,2,gold)
      for(let j=0;j<7;j++)m.rod(j*8-10,y+5*s,90+(j%2)*9,j*8-2,y+5*s,99-j%2*9,1.38,gold,4)
    }
    m.box(x,y,89,6,13,12,gold)
    m.box(-5,y,94,12,17,6,glass,.44)
    m.box(-5,y,100,14,17,2,steel)
    m.rod(-27,y,102,-27,y,114,1.44,black)
    m.rod(-27,y,113,45,y,101,.84,black)
    beacon(m,x,y,101)
  }
  const h=m.red?68:53
  for(const s of [-1,1]){
    m.rod(x,y+4*s,h+1,x,y+4*s,m.red?90:77,1.01,black)
    m.rod(x,y+4*s,h+3,x,y+11*s,h-8,1.06,black)
  }
  m.box(x,y,h,5,13,5,gold,.61)
  hazard(m,x+2.7,y,h,13,5)
  m.box(x,y,h-12,13,22,6,0x62746a,1.46)
  for(let i=0;i<2;i++){
    const v=x+(i?5.31:-5.31)
    m.box(v,y,h-14,4.4,25,6,black,1.23)
    for(let j=-2;j<=2;j++){
      m.rod(v+1.3,y+j*4.51,h-11,v+2.6,y+j*4.51,h-11,2.01,grey,7)
      m.rod(v+2.6,y+j*4.51,h-11,v+2.91,y+j*4.51,h-11,1.17,panel,6)
    }
  }
  m.box(x,y,h-7,16,21,2.9,t,2.63)
  m.box(x,y,h-4.1,9,11,4,steel,1.98,1)
  m.rod(x+1,y-1,h-1,x+1,y+17,h,1.66,dark)
}
function workshop(m,t){
  // Pair of articulated repair arms and a bronze spanner on the crossbeam.
  for(const s of [-1,1]){
    const a=m.red?0xde9543:0xe0b64f
    m.rod(27,s*23,18,19,s*23,39,2.79,panel,6)
    m.rod(20,s*24,18,19,s*24,39,3.87,a,6)
    m.rod(19,s*24,39,14,s*9,26,2.47,steel,6)
    m.rod(19,s*24,39,16,s*16,32,3.14,a,6)
    m.rod(19,s*20,39,19,s*28,39,4.76,panel)
    m.rod(19,s*27,39,19,s*29,39,2.89,t)
    m.rod(14,s*9,26,11,s*6,18,2.26,brass)
    m.rod(11,s*6,18,10,s*6,17,1.42,glow+sky)
    m.box(-17,s*20,48,9,21,4,0x725c31)
    hazard(m,-12.1,s*20,48,20,4)
    for(let j=0;j<5;j++)m.box(j*11-23,s*30.31,13,6.74,.56,1.65,glow+0x93ffd4)
  }
  m.turn(TAU/8)
  for(const s of [-1,1])m.rod(-13,11.66+s*8,49,-13,11.66+s*8,59,1.1,steel)
  m.rod(-13,4,55,-13,18,69,3.1,0xf9c855)
  m.rod(-13,18,49,-13,18,68,1.7,dark)
  m.rod(-13,5,55,-13,18,55,1.7,dark)
  m.rod(-13,4,55,-13,4,55.08,4.54,brass)
  m.rod(-13,18,69,-13,24,69,3,0xf9c855)
  m.rod(-13,24,69,-13,26,74,2.2,0xf9c855)
  m.rod(-13,18,69,-13,18,75,3,0xf9c855)
  m.rod(-13,18,75,-13,22,77,2.1,0xf9c855)
  m.turn(0)
}
function apron(m,t){
  // Folded-wing aircraft at the deck edge, fabric windsock on a striped mast.
  const x=m.red?24:15,y=m.red?17:13,z=m.red?8:7
  m.drum(x,y,z,2.88,1.5,black)
  for(const s of [-1,1]){
    m.rod(x+4,y,z+4,x-7,y+s*14,z+4,2.81,grey,4)
    m.rod(x-7,y+s*14,z+4,x-9,y+s*14,z+4.4,2.96,t,4)
    m.rod(x-8,y,z+5,x-12,y+s*6,z+7,2,steel)
    m.rod(x-9,y+s*2,z+4,x-13,y+s*2,z+10,1.34,t,5)
  }
  m.rod(x-11,y,z+4,x+8,y,z+4,3.47,m.red?buff:ice)
  m.rod(x+8,y,z+4,x+14,y,z+4,1.73,steel)
  m.rod(x+2,y,z+6,x+6,y,z+6,2.32,glass)
  const a=m.red?-41:-36,b=m.red?24:-36,h=m.red?72:73
  m.rod(a,b,h,a,b,h+30,1,steel)
  for(let j=0;j<5;j++)m.rod(a-j*5,b,h+29-j*1.4,a-5-j*5,b,h+27.6-j*1.4,4.56-j*.51,j%2?ivory:0xe95122)
}
function induction(m,t){
  if(m.red){
    // Distinguish the research institute from the refinery by its green
    // induction rings and suspended test core.
    for(let j=0;j<2;j++){
      const x=6+j*14,y=-10
      m.drum(x,y,44,7.44,12,0x166658)
      for(let k=0;k<3;k++)m.drum(x,y,44+4*k,7.79,2.1,glow+0x48edb3)
    }
    m.drum(1,11,44,10,4,steel,9)
    m.drum(1,11,48,7,10,glass,4)
    m.drum(1,11,57,5,7,glow+0x53e6bd,2)
    for(const s of [-1,1]){
      const point=i=>{
        const a=i*TAU/20
        return [1+13*Math.cos(a),11+8*s*Math.cos(a),65+16*Math.sin(a)]
      }
      for(let i=0;i<20;i++)m.rod(...point(i),...point(i+1),1.17,brass,5)
    }
    globe(m,1,11,62,4.74,glow+0xa6ffdc)
    m.effect('glare',1,11,66,7)
  }else{
    for(const s of [-1,1])for(let i=0;i<5;i++){
      const q=6*i-10
      m.box(s>0?28:q,s>0?q:29,14,s>0?2:4,s>0?4:2,2,glow+0x79deff)
    }
    m.drum(-4,-3,70,4,4,t,2.5)
    m.rod(-4,-3,74,-4,-3,85,1.5,ice)
    m.effect('glare',-4,-3,85,8)
    for(const d of [-1,1])m.rod(-4,-3,79,-4+11*d,-3-11*d,77,1.2,brass)
  }
}
function trenches(m,t){
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    for(let row=0;row<2;row++)for(let j=0;j<3-row;j++){
      const y=(j-1+row*.5)*8.73
      m.box(15.8-row*.85,y,5.4+row*3.42,6.78,8.66,3.65,row?0xb3a37c:0x968465,1.34,.36)
    }
    for(let j=0;j<3;j++){
      m.rod(18.56,8.73*j-11.74,7.32,18.56,8.73*j-5.72,7.32,.45,0x766346,5)
      m.box(15.86,8.73*j-8.73,8.77,6.53,6.28,.52,0xb6a77d,.56)
    }
    for(let j=0;j<2;j++){
      m.rod(17.96,8.73*j-7.45,10.56,17.96,8.73*j-1.28,10.56,.35,0x766346,5)
      m.box(15.21,8.73*j-4.38,11.92,5.26,4.53,.41,0xb6a77d,.48)
    }
    m.box(13.52,0,12.3,1.97,8.89,2.11,t,.27)
  }
  m.turn(0)
}
// The forward gate is the command post's point of recognition, with
// paired enamel chevrons over the receiving ramp at both scales.
function commandGates(m,t){
  const x=54,y=m.red?9:0,z=m.red?35:39
  for(const k of [0,1]){
    m.turn(k*TAU/4)
    const center=k?(m.red?-10:0):y
    m.box(x,center,z-6,10,27,15,panel,1,.6)
    m.box(x+5,center,z-4,1.5,24,12.74,t,.34)
    for(const s of [-1,1]){
      m.box(x+5.8,center+11*s,z-4,1.22,2,12.7,m.red?brass:ice)
      for(const h of [z-3.6,z+1.4])m.rod(x+6.4,center+s*7.6,h,x+6.4,center,h+4.78,1.33,glow+ivory,5)
      m.rod(x+1,center+s*14,z-6,x+1,center+s*22,z-6,1.84,dark)
      m.rod(x+1,center+s*19,z-6,x+4.61,center+s*19,z-6,1.74,glow+gold)
    }
  }
  m.turn(0)
  if(m.red){
    // Turret windows and slatted stonework break up the broad red roof.
    for(const i of [0,1]){
      m.turn(i*TAU/4)
      const y=i?13:-14
      for(const a of [-1,1]){
        m.rod(1,y+8*a,119,-10,y+1.9*a,133,1.06,brass,4)
        m.box(14,y+18*a,63,2.48,6.51,18.41,t,.3)
        m.rod(15,y+a*20,84,22,y+a*20,93,1.44,brass)
      }
      m.box(8,y,109,3,21,2.67,brass,.31)
      m.rod(8,y-10,102,8,y+10,102,.72,glow+gold)
      m.rod(19,y-23,87,19,y+23,87,1.2,grey)
    }
    m.turn(0)
    // Two guyed radio masts and a weathered emergency generator.
    for(const [x,y] of [[-51,19],[19,-51]]){
      hoist(m,x,y,41,34,4,basalt)
      m.drum(x,y,75,5.2,5,t)
      antenna(m,x,y,80,19)
      beacon(m,x,y,99)
      powerline(m,x,y,80,-13,-14,115,9.6)
    }
  }else{
    // External armour ribs on the front slope, paired roof sensors.
    for(const i of [0,1]){
      m.turn(i*TAU/4)
      const y=i?5:-5
      for(const a of [-1,1]){
        m.rod(26,y+10*a,88,13,y+5*a,97,2.01,steelBlue,5)
        m.rod(32,y+14*a,75,36,y+14*a,60,1.56,ice,5)
        m.rod(36,y+14*a,60,38,y+14*a,50,1.29,t,5)
      }
      m.rod(30,y-13,84,30,y+13,84,1.36,t,5)
      m.rod(30,y-12,86,30,y+12,86,.8,glow+0x8ddaea,5)
      m.box(16,y+1,90,11,14,6,panel,2,.8)
      m.box(16,y+1,96,10,12,3,t,1,.74)
      m.rod(19,y+1,96,22,y+1,96,3.41,grey)
      m.rod(22,y+1,96,23,y+1,96,2.32,glow+sky)
    }
  }
  m.turn(0)
}

// Reinforced feed cables, separate waveguides and an operator's gallery
// connect the rotating array to its fixed signal processing building.
function radarGallery(m,t){
  const h=m.red?30:36
  for(const i of [0,1]){
    m.turn(i*TAU/4)
    const high=m.red?54:52
    for(const s of [-1,1]){
      const y=s*14
      m.rod(22,y,h,8,s*5,high,1.92,m.red?brass:marine)
      m.rod(22,y,h,22,y,h+4,1.5,t)
      m.box(23,y,h,4.4,5.2,4,t,.72)
      m.box(23,y,h+4,4.1,5.4,1.45,steel)
      m.box(24,y,h+5.4,1.2,4.81,.91,glow+(m.red?gold:sky))
      m.box(28,s*10,13,3,2,11,m.red?basalt:steelBlue)
    }
    m.box(27,0,h-12,6,22,7,rubber,.42)
    m.box(30,0,h-11,1.01,19,5,glass)
    for(let j=-2;j<=2;j++)m.box(30.66,j*3.71,h-10,1.12,2.26,2.15,glow+(m.red?gold:sky))
    m.box(27,0,h-5,8,22,2,t,.46)
    railing(m,23,0,h,23,m.red?brass:ice)
  }
  m.turn(0)
  const x=-20,y=20
  m.box(x,y,h,10,11,5,steel,1)
  m.drum(x,y,h+5,4.71,3,t)
  m.drum(x,y,h+8,3.3,6,dark)
  m.drum(x,y,h+14,2,17,steel,1.02)
  for(let i=0;i<3;i++)m.rod(x,y-5,h+18+i*6,x,y+5,h+18+i*6,.76,m.red?buff:ice,6)
  beacon(m,x,y,h+31)
  m.drum(20,20,h,5.5,4,dark,4.7)
  m.drum(20,20,h+4,4.4,1.6,t)
  globe(m,20,20,h+5.6,4.34,m.red?buff:ivory)
}

function launchWorks(m,t){
  // All four aerials are separate pieces. Their electrical discharge
  // follows the same four projected anchor points in the drawing pass.
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    if(m.red){
      for(const s of [-1,1]){
        m.rod(27,-28+s*4,73,13,-11+s*4,68,1.21,brass,6)
        m.rod(28,-28+s*4,59,27,-28+s*4,73,.87,buff,6)
        m.box(28,-28+s*5,72,8,2.41,6,steel,.51)
      }
      m.rod(20,-20,62,20,-20,71,1.35,brass)
      m.rod(28,-28,49,28,-28,41,5.72,t,4)
      m.rod(13.3,0,53,13.3,0,69,.85,steel)
      m.box(13.73,0,71,1.5,6.7,5,t)
      m.box(14.41,0,73,.52,5.2,1.57,ivory)
      m.rod(24,-17,23,39,-18,36,1.71,brass)
      m.box(40,-19,22,11,7,12,dark,1)
      m.box(40,-19,34,11,7,3,t,1)
      m.drum(40,-19,37,2,2,glow+gold)
      for(const y of [-8,0,8])m.box(43,y,24,10,5.4,5,t,.75)
    }else{
      for(const d of [-1,1]){
        m.rod(32,d*7,59,40,d*7,35,1.75,ice)
        m.rod(40,d*7,35,43,d*7,24,1.81,t)
        m.rod(35,d*7,72,38,d*7,81,1.51,ice)
        m.rod(36,d*7,80,27,d*6,94,1.24,t)
        m.rod(25,d*6,100,21,d*4,109,1.73,steelBlue)
        m.rod(21,d*4,109,19,d*3,111,1.39,glow+sky)
      }
      m.box(33,0,51,8,15,3,panel,1)
      m.box(35,0,54,3.43,10,1.87,glow+sky,.36)
      m.drum(28,-28,16,7.22,11,steelBlue,6.4)
      m.drum(28,-28,27,6.4,3,t)
      m.drum(28,-28,30,6.4,5,grey,4)
      m.drum(28,-28,35,3.31,5,glow+sky,2)
      for(let j=0;j<3;j++)m.drum(28,-28,21+4*j,7.13,1.35,panel)
    }
  }
  m.turn(0)
  if(m.red){
    m.drum(0,0,86,12.12,1.81,brass)
    m.drum(0,0,87.7,12.31,1.21,grey)
    m.drum(0,0,104,6.46,1.51,ivory,5.81)
    m.drum(0,0,111,3.71,1.28,brass,3.04)
  }
}
// The two installations share a reinforced foundation. The alliance gate
// is a standing split torus; the eastern inductor holds a suspended anode
// between two banks of individually wound magnetic poles.
function phaseLab(m,t){
  const alloy=m.red?basalt:marine, trim=m.red?brass:ice
  m.box(0,0,5,97,97,11,alloy,12,3,trim)
  m.box(0,0,16,88,88,4,t,12,1)
  m.drum(0,0,20,43,4,black,42,panel)
  for(let i=0;i<4;i++){
    m.turn(i*TAU/4)
    m.box(40,40,5,24,24,20,alloy,3,3)
    m.box(40,40,21,20,20,5,t,3,1,trim)
    fan(m,40,40,26,6.5)
    if(i<2)beacon(m,47,47,26)
    m.box(45,0,6,14,40,12,dark,3,1)
    hazard(m,52,0,8,28,5)
    vents(m,44,0,18,10,25)
    for(const side of [-1,1]){
      m.box(47,21*side,6,13,9,15,alloy,2,1,trim)
      m.box(53,21*side,10,1,5,6,t)
      m.rod(38,21*side,21,24,19*side,32,2.6,trim)
    }
  }
  m.turn(0)
  if(m.red){
    m.drum(0,0,24,32,13,basalt,26,steel,12)
    m.drum(0,0,37,25,4,black,24,red)
    m.drum(0,0,41,20,25,brass,15)
    for(let k=0;k<4;k++){
      m.drum(0,0,41+6*k,21-k,4,basalt,19-k,buff,12)
      m.drum(0,0,45+6*k,17-k,2,glow+0xf85827)
    }
    // Heat-shield petals around the armature.
    for(let i=0;i<8;i++){
      m.turn((i+.5)*TAU/8)
      m.box(33,0,24,16,13,10,t,2,2)
      m.rod(34,0,32,23,0,53,6,basalt,6)
      m.rod(37,0,32,26,0,53,2.2,brass)
      m.box(24,0,52,10,10,6,grey,2,1)
      m.box(24,0,58,7,6,1.3,glow+red,1)
    }
    m.turn(0)
    // Red-hot segmented sphere, a tall spindle, and a riveted equatorial collar.
    for(let j=-4;j<4;j++){
      const a=j*Math.PI/8,b=(j+1)*Math.PI/8
      m.drum(0,0,90+24*Math.sin(a),Math.max(1,22*Math.cos(a)),
        24*(Math.sin(b)-Math.sin(a)),j%2?0xb1261a:0xe1401e,Math.max(1,22*Math.cos(b)),null,24)
    }
    m.drum(0,0,85,23,8,black,23,steel,20)
    m.drum(0,0,87,23.6,3,glow+0xff7420,23.6,brass,20)
    for(let i=0;i<10;i++){
      m.turn((i+.5)*TAU/10)
      m.rod(9,0,113,19,0,104,1.08,brass,6)
      m.rod(19,0,104,22,0,94,1.1,brass,6)
      m.rod(22,0,85,18,0,75,1.1,brass,6)
      m.rod(18,0,75,10,0,68,1,brass,6)
      m.box(23,0,83,3,4,12,basalt,.4)
      m.box(24.5,0,87,1,2,4,glow+0xffc065,.25)
    }
    m.turn(0)
    m.drum(0,0,111,11,6,basalt,8,steel)
    m.drum(0,0,117,6,17,brass,1.6)
    beacon(m,0,0,133)
    for(let side=0;side<2;side++){
      m.turn(-TAU/8+side*Math.PI)
      m.box(46,0,22,20,28,20,basalt,4,2)
      m.box(46,0,42,17,21,8,t,2)
      m.drum(46,0,50,7,34,rubber,6)
      for(let j=0;j<5;j++)m.drum(46,0,50+j*6,9,3.4,brass,9,buff)
      m.drum(46,0,80,10,5,t,9,steel)
      m.rod(46,0,84,39,0,99,4.5,brass)
      m.rod(39,0,99,36,0,99,3.1,glow+0xffca74)
      for(const s of [-1,1])m.rod(48,s*10,37,48,s*6,75,1.6,grey)
    }
  }else{
    for(const side of [-1,1]){
      m.turn(-TAU/8)
      m.box(38*side,0,21,30,36,14,steelBlue,6,2)
      m.box(38*side,0,35,26,32,7,t,4,2)
      for(const s of [-1,1]){
        m.rod(44*side,11*s,40,35*side,6*s,80,4.8,panel,6)
        m.rod(45*side,s*12,43,38*side,s*8,79,2.6,ice)
      }
      m.turn(side===1?0:Math.PI/2)
      m.box(29,18,12,24,28,19,marine,5,2)
      visor(m,29,18,30,20,24,6,t)
      vents(m,29,18,45,12,16)
    }
    m.turn(-TAU/8)
    m.drum(0,0,24,19,14,marine,13)
    m.drum(0,0,38,14,6,glow+sky,12)
    // Segmented, stepped hoop. Each plate has an emissive inlay and
    // visible fasteners on both sides of the bearing.
    const torus=(a,r,d)=>[33*Math.cos(a)*r,d,86+45*Math.sin(a)*r]
    for(let j=0;j<28;j++){
      const a=j*TAU/28,b=(j+1)*TAU/28
      m.rod(...torus(a,1,0),...torus(b,1,0),9.1,marine,8)
      m.rod(...torus(a,.83,2),...torus(b,.83,2),2.8,glow+sky)
      m.rod(...torus(a+.01,1,6),...torus(b-.01,1,6),5,j%7<2?t:ice,6)
      m.rod(...torus(a,1.14,4),...torus(b,1.14,4),1.7,panel)
      if(j%2===0)m.rod(...torus(a,1,10),...torus(a,1,12),1.5,glow+0xeaffff,6)
    }
    for(const side of [-1,1]){
      m.box(34*side,0,75,14,27,23,steelBlue,3,2)
      m.box(34*side,0,80,15,28,11,t,2)
      m.box(34*side,14,83,10,2,5,glow+sky,1)
      m.rod(37*side,0,92,40*side,0,109,2.4,ivory)
      beacon(m,40*side,0,109)
    }
    m.box(0,0,20,38,48,10,ice,4,1)
    m.box(0,0,30,35,44,8,t,4,3)
    vents(m,0,13,38,15,10)
  }
  m.turn(0)
}

const landmarks={hq:commandGates,radar:radarGallery,superweapon:launchWorks,
  barracks:regimentalCrest,power:switchgear,refinery:cargoHopper,factory:assemblyRig,
  depot:workshop,airfield:apron,lab:induction,bunker:trenches}


const crew=type=>(m,t,pose)=>infantry(m,t,false,pose,type)
const models = {
  engineer:sapper,sharpshooter:marksman,para:paratrooper,radTrooper:fallout,saboteur,
  tankHunter:hunterBody,tankHunterGun:hunterGun,
  blastCar:breach,teslaTank,
  siegeGun:siegeBase,siegeBarrel,falcon,beamTower,
  transport,submarine,carrier,
  shipyard:dock,lab,phaseLab,superweapon:strategic,flak,bunker:fort,bunkerGun:fortGun,depot:service,
  mortar:crew('mortar'),heavy:crew('heavy'),commando:crew('commando'),
  mcv:fieldCar,mcvGun:fieldGun,assault:(m,t)=>tracked(m,t,true,true),assaultGun:lance,
  aa:(m,t)=>scout(m,t,true),aaGun:mobileFlak,fighter,arrayPanel,
  hq:headquarters,power,refinery,factory,barracks,radar,airfield,wall,turret,dish,relay,
  rifle:(m,t,pose)=>infantry(m,t,false,pose),
  rocket:(m,t,pose)=>infantry(m,t,true,pose),
  tank:(m,t)=>tracked(m,t,false),arty:(m,t)=>tracked(m,t,true),
  tankGun:(m,t)=>trackedMount(m,t,false),artyGun:(m,t)=>trackedMount(m,t,true),
  scoutGun:scoutMount, harvester:harvest,harvesterGun,scout,heli:helicopter
}
const mounts={siegeGun:'siegeBarrel',tank:'tankGun',tankHunter:'tankHunterGun',arty:'artyGun',scout:'scoutGun',mcv:'mcvGun',
  harvester:'harvesterGun',aa:'aaGun',bunker:'bunkerGun',assault:'assaultGun'}
const ships=['cutter','destroyer','cruiser']
const fleet=new Set(['transport','submarine','carrier'])
for(const type of ships){
  models[type]=(m,t)=>hull(m,t,type)
  models[type+'Gun']=(m,t)=>navalGun(m,t,type)
  mounts[type]=type+'Gun'
}
const infantryTypes=new Set(['engineer','sharpshooter','para','radTrooper','saboteur','rifle','rocket','mortar','heavy','commando'])
const fixedSeat=type=>type==='turret'||type==='flak'
const rotating=type=>type==='dish'||type==='arrayPanel'
const cache=new Map()
const sector=(a,n)=>((Math.round(a*n/TAU)%n)+n)%n
const directions=type=>type==='siegeGun'?1:fixedSeat(type)||type==='siegeBarrel'||type.endsWith('Gun')||rotating(type) ? 24 : SIZE[type] ? 1 : 16
const variants=type=>infantryTypes.has(type)?[0,1,-1]:type==='harvester'||type==='transport'?[0,1,2]:[0]
// Both teams' full pose sets are packed ahead of time. If the texture is
// unavailable (e.g. offline model preview), the exact same procedural meshes
// work on demand. Animated barrels use a second layer to avoid N² poses.
// A unit's body comes from its faction. Paint identifies the player even in
// mirror matches. Extra texture sheets are lazy for the two uncommon cases.
const atlases=new Map()
function preload(group){
  if(typeof Image==='undefined'||typeof window==='undefined'||atlases.has(group))return
  atlases.set(group,null)
  const img=new Image(),base='assets/machines'+group
  img.fetchPriority='low'
  img.src=base+'.webp'
  Promise.all([fetch(base+'.json').then(r=>r.json()),img.decode()]).then(([frames])=>{
    for(const f of Object.values(frames))f.image=img
    if(!atlases.has(group))return
    atlases.set(group,frames)
    cache.clear()
  }).catch(()=>{})
}
preload('')
const defaultFaction=color=>color==='#ef5540'?'soviet':'allies'
const expansion=new Set(MINIATURES.slice(16,32).flatMap(type=>mounts[type]?[type,mounts[type]]:[type]))
const packFor=(color,faction,type='')=>{
  const skin=color==='#c68bff'?'-violet':color==='#5ee24b'?'-team':faction!==defaultFaction(color)?'-mirror':''
  if(type==='phaseLab')return '-phase'
  if(type==='teslaTank')return '-tesla'
  if(fleet.has(type))return skin+'-fleet'
  return skin+(skin&&faction==='allies'?'-allies':'')+(expansion.has(type)?'-extra':'')
}
const basePaint={allies:'#28c8db',soviet:'#ef5540'}
const finishes=['#28c8db','#ef5540','#5ee24b','#c68bff']
const guides=new Map(),repainted=new Map()
let paintPixels=0,canSample=true
export function prepareModels(colors,factions){
  const used=new Set(['','-extra','-phase'])
  const add=(color,faction)=>{
    const pack=packFor(color,faction)
    used.add(pack)
    used.add(pack+'-extra')
    used.add(packFor(color,faction,'transport'))
  }
  if(factions.includes('soviet'))used.add('-tesla')
  guides.clear()
  repainted.clear()
  paintPixels=0
  for(const f of new Set(factions)){
    const active=colors.filter((_,i)=>factions[i]===f)
    for(const c of active)if(finishes.includes(c))add(c,f)
    if(active.some(c=>!finishes.includes(c))){
      // Prefer an already requested second livery of this faction.
      const partner=c=>c!==basePaint[f]
      const guide=finishes.find(c=>partner(c)&&active.includes(c))||finishes.find(partner)
      guides.set(f,guide)
      add(guide,f)
      add(basePaint[f],f)
    }
  }
  for(const name of atlases.keys())if(!used.has(name))atlases.delete(name)
  // Large naval poses are unnecessary on dry maps and during the opening.
  // A shipyard in sight starts decoding before the first ship leaves port.
  for(const name of used)if(!name.endsWith('-fleet')&&!name.endsWith('-extra'))preload(name)
}

function poseKey(type,color,idx,pose,faction){
  // Earlier atlases contain the two-tile bunker and its longer barrels.
  if(type==='bunkerGun')type+='-1x1'
  if(landmarks[type]||infantryTypes.has(type))type+='-field'
  // The Soviet mortar team was baked under a legacy atlas key in v10.
  if(type==='mortar-field')type='sniper-field'
  return faction+'/'+type+'/'+color+'/'+idx+'/'+pose+'/10'
}

function buildFrame(type,color,idx,pose,faction,scale=SIZE[type]?1.5:2){
  const m=new Model(), team=Number.parseInt(color.slice(1),16)
  m.red=faction==='soviet'
  m.fabric=infantryTypes.has(type)
  if(SIZE[type]&&type!=='wall'&&type!=='shipyard')deck(m,SIZE[type],team)
  const angle=idx*TAU/directions(type)
  m.turn(fixedSeat(type)?0:angle)
  models[type](m,tint(team,.9),fixedSeat(type)?angle:pose)
  if(m.fabric&&pose){
    // Counter-rotate the shoulders over the advancing knee. Preserve
    // contact at both boots and the two ends of a deployed mortar stand.
    const sin=Math.sin(.126*pose), cos=Math.cos(.126*pose)
    const seen=new Set()
    for(const [face] of m.faces)for(const p of face){
      if(p[2]<=9||seen.has(p))continue
      seen.add(p)
      const f=Math.min(1,(p[2]-9)*.1)
      const x=p[0], y=p[1]
      p[0]+=f*((cos-1)*x-y*sin+m.ca*.65)
      p[1]+=f*((cos-1)*y+x*sin+m.sa*.65)
      p[2]-=.81*f
    }
  }
  if(landmarks[type]){
    m.turn(0)
    landmarks[type](m,tint(team,.9))
  }
  return bake(m,scale)
}

// Seats five through nine need only their active poses. Comparing two
// finished renders of the same mesh isolates the painted panels without
// changing bare metal, glass, smoke, shadows or the other side's geometry.
function repaint(source,guide,a,b,c,key){
  const {w0:w,h0:h}=source
  if(!canSample||w!==guide.w0||h!==guide.h0)return
  const cv=document.createElement('canvas')
  cv.width=w;cv.height=h
  const ctx=cv.getContext('2d',{willReadFrequently:true})
  const sample=f=>{
    ctx.drawImage(f.image,f.u,f.v,w,h,0,0,w,h)
    return ctx.getImageData(0,0,w,h)
  }
  let first,last
  try{
    first=sample(source)
    ctx.clearRect(0,0,w,h)
    last=sample(guide)
  }catch{
    // A browser with pixel reads disabled can still bake its own mesh.
    canSample=false
    return
  }
  const rgb=s=>[1,3,5].map(i=>Number.parseInt(s.slice(i,i+2),16))
  const base=rgb(a),delta=rgb(b).map((v,i)=>v-base[i]),tint=rgb(c).map((v,i)=>v-base[i])
  const [r,g,z]=delta,den=r*r+g*g+z*z
  const p=first.data,q=last.data
  for(let i=0;i<p.length;i+=4){
    if(!p[i+3])continue
    const f=((q[i]-p[i])*r+(q[i+1]-p[i+1])*g+(q[i+2]-p[i+2])*z)/den
    if(f<.07)continue
    p[i]+=f*tint[0]
    p[i+1]+=f*tint[1]
    p[i+2]+=f*tint[2]
  }
  ctx.putImageData(first,0,0)
  const result={...source,cv}
  paintPixels+=w*h
  while(repainted.size&&(repainted.size>=360||paintPixels>1800000)){
    const oldest=repainted.keys().next().value,old=repainted.get(oldest)
    paintPixels-=old.w0*old.h0
    repainted.delete(oldest)
  }
  repainted.set(key,result)
  return result
}

function sprite(type,color,angle=0,pose=0,faction=defaultFaction(color)){
  const idx=sector(angle,directions(type))
  const key=poseKey(type,color,idx,pose,faction)
  const guide=guides.get(faction)
  const paint=guide&&type!=='relay'&&!rotating(type)&&!finishes.includes(color)
  const base=paint?basePaint[faction]:color
  const pack=packFor(base,faction,type)
  if(type==='shipyard'||fleet.has(type)){
    preload(packFor(base,faction,'transport'))
    if(paint)preload(packFor(guide,faction,'transport'))
  }
  if(pack.endsWith('-extra')){
    preload(pack)
    if(paint)preload(packFor(guide,faction,type))
  }
  const packed=atlases.get(pack)?.[key]
  if(packed)return packed
  if(cache.has(key))return cache.get(key)
  if(paint){
    const previous=repainted.get(key)
    if(previous){
      repainted.delete(key)
      repainted.set(key,previous)
      return previous
    }
    const a=atlases.get(pack)?.[poseKey(type,base,idx,pose,faction)]
    const b=atlases.get(packFor(guide,faction,type))?.[poseKey(type,guide,idx,pose,faction)]
    const painted=a&&b&&repaint(a,b,base,guide,color,key)
    if(painted)return painted
  }
  const item=buildFrame(type,color,idx,pose,faction)
  if(cache.size>=240)cache.delete(cache.keys().next().value)
  cache.set(key,item)
  return item
}

// Omit unplayable faction/equipment combinations from the texture sheets.
// Nonstandard previews can still render their meshes via the procedural path.
const nationalMeshes={
  sharpshooter:'allies',para:'allies',falcon:'allies',siegeGun:'allies',siegeBarrel:'allies',
  tankHunter:'allies',tankHunterGun:'allies',beamTower:'allies',radTrooper:'soviet',saboteur:'soviet',
  blastCar:'soviet',teslaTank:'soviet',mortar:'soviet'
}
export function forEachModelFrame(write,group=''){
  for(const type of Object.keys(models)){
    const shared=rotating(type)||type==='relay'
    if(shared&&group)continue
    const colors=rotating(type)?['#ffffff']:type==='relay'?['#28c8db','#ef5540','#f8c353']:finishes
    for(const color of colors)for(const faction of shared?[defaultFaction(color)]:['allies','soviet']){
      if(packFor(color,faction,type)!==group)continue
      if(nationalMeshes[type]&&nationalMeshes[type]!==faction)continue
      for(const pose of variants(type))for(let i=0;i<directions(type);i++){
        // Supersample only when precomputing the cache. A phone rendering
        // a missing pose on demand keeps the cheaper native resolution.
        const scale=infantryTypes.has(type)?4:SIZE[type]?2:3
        write(poseKey(type,color,i,pose,faction),buildFrame(type,color,i,pose,faction,scale),type)
      }
    }
  }
}

function circle(g,x,y,r,c) {
  g.fillStyle=c
  g.beginPath(); g.arc(x,y,r,0,TAU); g.fill()
}

function flash(g,x,y,r,color) {
  plume(g,x,y,r,color,.74)
}

// Soft alpha sprites are reused by exhaust, dust and cooling-tower steam.
const plumes=new Map()
function plume(g,x,y,r,color,alpha) {
  if(!plumes.has(color)) {
    const c=document.createElement('canvas')
    c.width=40;c.height=40
    const pen=c.getContext('2d')
    const cloud=pen.createRadialGradient(20,20,0,20,20,20)
    cloud.addColorStop(0,color+'ff')
    cloud.addColorStop(.56,color+'9e')
    cloud.addColorStop(1,color+'00')
    pen.fillStyle=cloud;pen.fillRect(0,0,40,40)
    plumes.set(color,c)
  }
  const orig=g.globalAlpha
  g.globalAlpha=orig*alpha
  g.drawImage(plumes.get(color),x-r,y-r,r*2,r*2)
  g.globalAlpha=orig
}

// Reuse the animated fabric across all bases and outposts of one side.
const pennants=new Map()
function pennant(ctx,t,color,scale){
  const index=sector(t*4.5,20)
  const key=color+'/'+index
  let img=pennants.get(key)
  if(!img){
    img=document.createElement('canvas')
    img.width=64; img.height=56
    const g=img.getContext('2d')
    g.translate(64,6)
    g.scale(2,2)
    const wave=index*TAU/20, w=31, h=16
    for(let i=0;i<w;i++) {
      const top=Math.sin(wave-i*.25)*i*.095+i*.09
      g.fillStyle=color
      g.fillRect(-i-1,top,1.2,h)
      g.fillStyle='rgba(0,10,25,'+(.16+.14*Math.cos(wave-i*.25))+')'
      g.fillRect(-i-1,top,1.2,h)
      if(i>3 && i<15) {
        g.fillStyle='#fff7d9'
        g.fillRect(-i-1,top+4+Math.abs(9-i)*.8,1.2,2.3)
      }
      g.fillStyle='#ffffff60'
      g.fillRect(-i-1,top,1.2,1)
    }
    if(pennants.size>=80)pennants.delete(pennants.keys().next().value)
    pennants.set(key,img)
  }
  ctx.drawImage(img,-32*scale,-3*scale,32*scale,28*scale)
}

// Endpoints stay locked to the electrode pins. Sample at twelve ticks
// per second so discharges animate identically on slow and fast displays.
function discharge(g,t,x,y,u,v,power,phase){
  const tick=Math.floor(t*12)+phase, steps=8
  g.beginPath()
  g.moveTo(x,y)
  for(let j=1;j<steps;j++){
    const f=j/steps,r=(2+power*1.65)*Math.sin(f*Math.PI)
    g.lineTo(x+(u-x)*f+r*Math.sin(9.41*j+3.1*tick),
      y+(v-y)*f+r*Math.cos(4.37*j+2.18*tick))
  }
  g.lineTo(u,v)
  g.strokeStyle='rgba(20,155,255,.58)'
  g.lineWidth=2.2+1.3*power
  g.stroke()
  g.strokeStyle='rgba(206,254,255,.96)'
  g.lineWidth=.66+.65*power
  g.stroke()
}

function chargeLights(g,t,faction,level){
  const live=Math.max(0,Math.min(1,level??.5))
  g.save()
  if(faction==='soviet'){
    // Four synchronized amber warning lamps above the service galleries.
    const u=(Math.sin(t*(live>.95?11:4))*.5+.5)
    const n=Math.floor(live*4)
    for(let i=0;i<n;i++){
      const a=i*TAU/4
      const x=Math.cos(a)*40+Math.sin(a)*19,y=Math.sin(a)*40-Math.cos(a)*19
      const [sx,sy]=project(x,y,39)
      flash(g,sx,sy,6+u*4,'#ff5800')
      circle(g,sx,sy,1.64,'#ffe7af')
    }
    if(live>.97){
      flash(g,0,-119,10*u+7,'#ff4817')
      circle(g,0,-119,1.65,'#ffebe0')
    }
  }else{
    const tick=Math.floor(t*4.2)
    const first=((tick%4)+4)%4
    for(let i=0;i<1+Math.floor(live*3);i++){
      const j=(first+i)%4
      const a=j*TAU/4
      const [x,y]=project(Math.cos(a)*19,Math.sin(a)*19,111)
      discharge(g,t,x,y,x*.31,-114+y*.025,live,j*7)
    }
    flash(g,0,-114,14+14*live+3*Math.sin(t*8),'#71e8ff')
  }
  g.restore()
}

function effects(g,frame,color,t,icon,lean) {
  for (const [kind,x,y,arg] of frame.fx) {
    if(lean && kind!=='flag' && kind!=='rotor' && kind!=='tail')continue
    g.save()
    g.translate(x,y)
    if(kind==='flag') {
      pennant(g,t,color,arg||1)
    } else if(kind==='cool'&&!icon) {
      g.scale(1,.5)
      g.rotate(t*2.2)
      g.fillStyle='#a5d4e28a'
      for(let i=0;i<6;i++){
        g.rotate(TAU/6)
        g.fillRect(4,-.75,12,1.5)
      }
    } else if(kind==='weld'&&!icon) {
      const u=t*.64%1
      if(u<.36) {
        const x=u*32-6
        flash(g,x,0,10+Math.sin(62*t)*3,'#7ceaff')
        circle(g,x,0,2,'#f7ffef')
        for(let i=1;i<=7;i++){
          const a=(t*3+i*.21)%1
          g.fillStyle=a>.62?'#f7891b':'#ffe979'
          g.fillRect(x+Math.cos(i*4)*a*13,7*a*a-16*a*Math.sin(i),1.2,2)
        }
      }
    } else if(kind==='smoke' && !icon) {
      for(let i=0;i<9;i++) {
        const phase=(t*.41+i/9+(x-y)*.05+20)%1
        plume(g,-phase*27+Math.sin(i*47.5)*arg*.65,-phase*47,
          arg*(.91+phase*1.55),arg>8?'#edf2f5':'#383c41',.48*(1-phase))
      }
    } else if(kind==='belt') {
      for(let j=0;j<9;j++) {
        const phase=(t*.36+j/9)%1
        const v=j%2 ? 4 : -4
        const px=-phase*46-v,py=-phase*75+.5*v
        g.fillStyle='#7c3b0e';g.fillRect(px-2,py-3,5,6)
        g.fillStyle='#cf8016';g.fillRect(px-3,py-4,4,5)
        g.fillStyle='#efb42d';g.fillRect(px-2,py-6,5,4)
        g.fillStyle='#ffe482';g.fillRect(px-2,py-6,3,1.5)
      }
    } else if(kind==='forge') {
      flash(g,0,0,28+3*Math.cos(12*t),'#ff820b')
      if(!icon) for(let i=0;i<9;i++) {
        const h=(t+Math.sin(i*192)+1)%1
        g.fillStyle=h>.5?'#ee5904':'#fff084'
        g.fillRect(Math.sin(i*475)*12-h*6,-h*24,1.5,2.1)
      }
    } else if(kind==='inductor'){
      const charge=icon?.94:.62+.21*Math.cos(t*5)
      plume(g,0,1,13,'#2872ff',charge*.55)
      plume(g,0,0,6,'#8aedff',charge)
      circle(g,0,0,1.45,'#f4ffff')
      const phase=t*1.42
      if(icon||phase%1<.27){
        const [u,v]=arg[icon?1:Math.floor(phase)%2]
        if(Math.abs(u-x)>7)discharge(g,t,0,0,u-x,v-y,.24,6)
      }
    } else if(kind==='corona'&&!icon&&t){
      const a=Math.floor(t*4)*2.47
      if(t*4%1<.54)discharge(g,t,0,0,Math.cos(a)*arg,4+Math.sin(a)*arg*.45,.52,3)
    } else if(kind==='glare'){
      flash(g,0,0,arg*(1+.2*Math.sin(t*6)),'#40e4ff')
      circle(g,0,0,arg*.21,'#eaffff')
    } else if(kind==='lamp' || kind==='light') {
      if((t+x*.002)%1.65<.48 || icon) {
        flash(g,0,0,icon?4:kind==='light'?7:9,kind==='light'?'#ffba12':'#ff2607')
        circle(g,0,0,1.1,'#ffdd99')
      }
    } else if(kind==='rotor') {
      const blades=arg?3:4
      g.scale(1,.5)
      g.rotate((arg||1)*(icon?.52:t*28))
      if(!icon) circle(g,0,0,49,'#cee6eb25')
      for(let j=0;j<blades;j++) {
        g.rotate(TAU/blades)
        g.fillStyle=icon?'#637583':'#13222ed0'
        g.fillRect(1,-1.7,48,3.4)
        g.fillStyle='#ffcf39'; g.fillRect(45,-1.7,3,3.4)
      }
      circle(g,0,0,5,'#304250')
      circle(g,0,0,3,color)
    } else if(kind==='tail') {
      g.scale(.65,1); g.rotate(t*32)
      g.fillStyle='#213039';g.fillRect(-9,-1,18,2);g.fillRect(-1,-9,2,18)
    }
    g.restore()
  }
}

export function frameImage(g,s,dx=0,dy=0){
  if(s.cv)g.drawImage(s.cv,s.x+dx,s.y+dy,s.w,s.h)
  else g.drawImage(s.image,s.u,s.v,s.w0,s.h0,s.x+dx,s.y+dy,s.w,s.h)
}
function frameShadow(g,s){
  if(s.shadow)g.drawImage(s.shadow,s.sx,s.sy)
  else if(s.sw)g.drawImage(s.image,s.su,s.sv,s.sw0||s.sw,s.sh0||s.sh,s.sx,s.sy,s.sw,s.sh)
}

const antennaFrame=(faction,t)=>sprite(faction==='soviet'?'arrayPanel':'dish','#ffffff',t)
// A wreck keeps the victim's last bearing and equipment. Exclude the live
// model's shadow, pennants and engine effects when breaking it into parts.
export function wreckFrames(e,color,faction){
  const type=e.type,aim=e.turretAngle??e.angle??0
  const body=sprite(type,color,fixedSeat(type)?aim:e.angle||0,0,faction)
  const top=mounts[type]?sprite(mounts[type],color,aim,0,faction):
    type==='radar'?antennaFrame(faction,(e.time||0)*.72):null
  return [body,top]
}
function render(g,frame,type,t,color,icon,lean=false,faction=defaultFaction(color)) {
  frameImage(g,frame)
  if (type==='radar') frameImage(g,antennaFrame(faction,icon?1.37:t*.72))
  if(frame.fx.length)effects(g,frame,color,t,icon,lean)
}

// A sun shadow belongs on the ground, not on the hull or roof drawn just
// before it. Share the exact bearing and animation frame between both passes.
export function entityShadow(ctx,e,t,color,faction,sky,x=0,y=0) {
  const {type,angle=0,turretAngle=angle,id=0,moving,cargo}=e
  faction??=defaultFaction(color)
  if(!Object.hasOwn(models,type))return
  const time=t+id*.319
  let pose=0
  if(type==='harvester'&&cargo>15)pose=e.gems>cargo*.25?2:1
  if(type==='transport'&&e.cargoIds?.length)pose=e.cargoTypes?.every(t=>infantryTypes.has(t))?2:1
  const soldier=infantryTypes.has(type)
  const flying=type==='heli'||type==='fighter'||type==='falcon'
  if(soldier&&moving)pose=Math.floor(time*8)%2 ? 1 : -1
  const face=(soldier||flying)&&!moving||fixedSeat(type) ? turretAngle : angle
  const s=sprite(type,color,face,pose,faction)
  const gun=mounts[type]&&sprite(mounts[type],color,turretAngle,0,faction)
  ctx.save()
  if(type==='submarine'&&(e.dived??!(e.revealedUntil>t)))ctx.globalAlpha*=.45
  if(sky)ctx.globalAlpha*=(1-.52*(sky.night||0))*(1-.2*(sky.wet||0))
  ctx.transform(1,.5,-1,.5,x,y)
  frameShadow(ctx,s)
  if(gun||type==='radar'){
    ctx.globalAlpha*=.84
    frameShadow(ctx,gun||antennaFrame(faction,e.offline?0:time*.72))
  }
  ctx.restore()
  return {s,gun,face}
}

export function drawEntity(ctx,e,t=0,color='#28c8db',lowDetail=false,faction,sky,frames) {
  const {type,angle=0,turretAngle=angle,id=0,moving,recoil=0}=e
  faction??=defaultFaction(color)
  const pose=frames??entityShadow(ctx,e,t,color,faction,sky)
  if(!pose)return
  const {s,gun,face}=pose,time=t+id*.319
  const soldier=infantryTypes.has(type)
  const flying=type==='heli'||type==='fighter'||type==='falcon', submerged=type==='submarine'&&e.dived
  const vessel=ships.includes(type)||fleet.has(type)&&!e.ashore||type==='mcv'&&e.afloat
  if(vessel&&moving&&!lowDetail){
    ctx.save()
    ctx.transform(1,.5,-1,.5,0,0)
    ctx.rotate(angle)
    ctx.lineCap='round'
    const length=type==='carrier'?55:type==='cruiser'?44:type==='submarine'?37:type==='destroyer'?35:type==='transport'?31:22
    for(let i=0;i<6;i++){
      const age=(time*1.35+i/6)%1
      ctx.globalAlpha=(submerged?.14:.6)*(1-age)
      ctx.lineWidth=1.1+age*2.6
      ctx.strokeStyle='#bde7e9'
      ctx.beginPath()
      const x=length*.79-age*length*2.8,off=(type==='transport'?17:length*.2)+age*16
      for(const sign of [-1,1]){
        ctx.moveTo(x,sign*off)
        ctx.lineTo(x-length*.43,sign*(off+3))
      }
      ctx.stroke()
    }
    ctx.restore()
  }
  if(moving&&!vessel&&!lowDetail&&(gun||type==='teslaTank'||type==='harvester'||type==='transport')){
    const dx=Math.cos(angle),dy=Math.sin(angle)
    for(let i=0;i<5;i++){
      const age=(time*1.7+i/5)%1
      const back=16+age*31,side=i%2?10:-10
      const [x,y]=project(-dx*back-dy*side,-dy*back+dx*side,age*8)
      const spray=sky?.wet||0
      plume(ctx,x,y,6+age*9,sky?.snow?'#e6f6ff':spray>.51?'#aeb6bb':'#e2c99b',(.44-spray*.24)*(1-age))
      if(spray>.36&&!sky.lean){
        ctx.fillStyle='#d3eaff66'
        ctx.fillRect(x+side*age,y-14*age*(1-age),1.65,1.1)
      }
    }
  }
  const bounceMove=!lowDetail&&moving&&(soldier||gun||type==='teslaTank'||type==='harvester'||fleet.has(type))
  if(submerged){
    ctx.save()
    ctx.globalAlpha*=.52
    ctx.translate(0,4)
  }
  if(flying){
    ctx.save()
    ctx.translate(0,(type==='heli'?-42:-60)+2*Math.sin(time*2.8))
  }
  if(bounceMove){
    ctx.save()
    const bounce=vessel?.7*Math.sin(time*5):soldier?1.7*Math.abs(Math.sin(time*8*Math.PI)):.76*Math.sin(time*39)
    ctx.translate(0,-bounce)
  }
  render(ctx,s,type,e.offline?0:time,color,false,lowDetail||type==='teslaTank'&&(sky?.lean||e.disabledUntil>t),faction)
  if(type==='phaseLab'&&!e.offline&&!(e.disabledUntil>t))reactor(ctx,time,faction==='soviet',e.chargeRatio,lowDetail||e.staticField)
  if(type==='superweapon'&&!lowDetail&&!e.offline&&!(e.disabledUntil>t)){
    chargeLights(ctx,time,faction,e.chargeRatio)
  }
  if(gun){
    const kick=recoil*(type==='siegeGun'?8:type==='arty'||type==='tankHunter'?4.3:type==='tank'?2.9:1.15)
    const [dx,dy]=project(-Math.cos(turretAngle)*kick,-Math.sin(turretAngle)*kick,-kick*(type==='arty'?.42:.07))
    frameImage(ctx,gun,dx,dy)
  }
  if(flying||bounceMove)ctx.restore()
  if(submerged){
    ctx.restore()
    if(!lowDetail)for(let i=0;i<5;i++){
      const age=(time*.5+i*.2)%1
      const d=-19+Math.sin(i*6.87)*9
      const [u,v]=project(Math.cos(face)*d,Math.sin(face)*d,age*13)
      circle(ctx,u+Math.sin(time*4+i)*4,v,1.1+age*.8,'#b6dfea69')
    }
  }
}

export function drawIcon(ctx,type,x,y,w,h,color='#28c8db',faction=defaultFaction(color),hires=false){
  if(!Object.hasOwn(models,type))return
  const closeup=type==='heli'||type==='fighter'||type==='falcon'||type==='rocket'||type==='heavy'
  const angle=closeup?-.45:infantryTypes.has(type)&&!['rifle','commando','para'].includes(type)?1.57:ships.includes(type)?-.39:-.13
  const frame=(key,pose)=>hires ?
    buildFrame(key,color,sector(angle,directions(key)),pose,faction,infantryTypes.has(type)?6:SIZE[type]>=2?2:4) :
    sprite(key,color,angle,pose,faction)
  const s=frame(type,variants(type).length>1?1:0),gun=mounts[type]&&frame(mounts[type],0)
  const top=type==='radar'?-111:type==='heli'?-59:
    type==='barracks'||type==='airfield'||type==='hq'?s.y-6:gun?Math.min(s.y,gun.y):s.y
  let left=type==='heli'?-52:gun?Math.min(s.x,gun.x):s.x
  for(const [kind,x,,r] of s.fx)if(kind==='flag')left=Math.min(left,x-32*r)
  const right=type==='heli'?52:gun?Math.max(s.x+s.w,gun.x+gun.w):s.x+s.w
  const height=s.y+s.h-top,width=right-left
  const scale=Math.min(w/width,h/height)
  ctx.save()
  ctx.translate(x+w*.5,y+h*.5)
  ctx.scale(scale,scale)
  ctx.translate(-left-width*.5,-top-height*.5)
  ctx.imageSmoothingEnabled=true
  ctx.imageSmoothingQuality='high'
  render(ctx,s,type,1.7,color,true,false,faction)
  if(type==='phaseLab')reactor(ctx,1.7,faction==='soviet',1)
  if(gun)frameImage(ctx,gun)
  ctx.restore()
}

// End of the weapon barrel in projected canvas units relative to entity origin.
const altTips={arty:[18,39],mortar:[17,38,4],heavy:[27,21,4],commando:[23,21,3],
  turret:[0,61],flak:[26,47],bunker:[22,26],assault:[33,36],aa:[25,40],cruiser:[38,30]}
const tips={siegeGun:[74,72],teslaTank:[0,52.5],radTrooper:[25,20,4],para:[19,21,3],sharpshooter:[39,22,3],falcon:[20,67],submarine:[31,3],transport:[12,18],carrier:[5,22],harvester:[14,31],mortar:[32,22,3],heavy:[30,21,3],commando:[20,21,5],fighter:[18,67],mcv:[20,36],
  tankHunter:[52,24.4],beamTower:[0,lensHeight],flak:[21,52],bunker:[23,26],assault:[16,40],aa:[16,42],cutter:[20,18],destroyer:[17,34],cruiser:[16,40],tank:[37,24], arty:[39,40], rifle:[19,21,3], rocket:[21,25,5], scout:[21,24], heli:[24,46],turret:[31,29]}
export function muzzle(type,angle=0,soviet=false) {
  const [r,h,y=0]=soviet&&altTips[type]||tips[type]||[0,18]
  const steps=directions(mounts[type]||type)
  const direction=sector(angle,steps)*TAU/steps
  const a=Math.cos(direction), b=Math.sin(direction)
  const [u,v]=project(r*a-y*b,r*b+y*a,h)
  return {x:u,y:v}
}

function relay(m,t){
  m.box(0,0,5,48,48,7,dark,9,3)
  m.box(0,0,12,43,43,4,t,8,1)
  for(let j=0;j<4;j++){
    m.turn(j*TAU/4)
    m.box(20,0,6,9,22,9,rubber,2)
    for(let s=-1;s<=1;s++)m.box(24,s*6,8,1.5,3,4,steel)
    m.box(15,15,14,10,10,5,steel,1,1)
    m.box(15,15,19,8,8,3,gold)
    m.rod(-16,16,21,-4,4,83,1.4,zinc,4)
    for(let i=0;i<4;i++){
      const x=16-3*i,h=21+i*15.5
      m.rod(-x,x,h,x,x,h,1.2,steel,4)
      m.rod(-x,x,h,x-3,x-3,h+15.5,.85,i%2?t:grey,4)
      m.rod(x,x,h,3-x,x-3,h+15.5,.85,i%2?t:grey,4)
    }
  }
  m.turn(0)
  m.drum(0,0,16,10,39,dark,6)
  m.drum(0,0,51,14,4,rubber,16)
  m.drum(0,0,55,16,6,steel,14)
  m.drum(0,0,61,14,3,t,14)
  m.drum(0,0,64,14,2,dark)
  for(let j=0;j<4;j++){
    m.turn(j*TAU/4)
    m.box(9,0,65,4,9,21,grey,1)
    m.box(11,0,66,2,7,19,zinc,1)
    m.box(11.6,0,69,2,7,4,t)
    m.box(2,0,83,8,12,3,steel,2)
  }
  m.turn(0)
  m.drum(0,0,86,7,3,t,5)
  pole(m,0,0,89,18,true)
  beacon(m,0,0,106)
}

export function drawBeacon(ctx,t=0,color='#f8c353',progress=0,active=false) {
  const s=sprite('relay',color)
  ctx.save()
  ctx.transform(1,.5,-1,.5,0,0)
  frameShadow(ctx,s)
  ctx.restore()
  render(ctx,s,'relay',t,color,false)
  const phase=(t*.65)%1
  ctx.save()
  ctx.translate(0,-110)
  if(active||progress>0) {
    ctx.strokeStyle=color
    ctx.lineWidth=2
    ctx.globalAlpha*=.86*(1-phase)
    ctx.beginPath();ctx.ellipse(0,0,9+phase*26,4+phase*13,0,0,TAU);ctx.stroke()
  }
  ctx.restore()
}
