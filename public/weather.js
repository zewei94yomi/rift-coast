import {campaignMap} from './map.js'
import {puff} from './atmosphere.js'

const tau=Math.PI*2,clamp=x=>Math.min(1,Math.max(0,x))
const smooth=x=>{x=clamp(x);return x*x*(3-2*x)}
const wave=(t,centre,width)=>smooth(1-Math.abs(t-centre)/width)
const mod=(n,a)=>(n%a+a)%a

// Derive the sky from simulation time. Pausing, reconnecting and jumping to
// another sector never advance the forecast or change combat visibility.
export function skyAt(seed,t,quality='auto',reduced=false,zoom=1,campaign=!!campaignMap(seed)){
  const theme=campaignMap(seed)?.theme??seed
  const snow=[6,9,13].includes(theme),arid=theme===3||theme===12
  const ash=[101,109,111,116].includes(seed)
  const fixed=quality==='day',still=reduced,lean=quality==='lite'||fixed||still
  // Only campaigns cycle through dawn, dusk and night. Skirmishes retain
  // local weather, but cap the combined tint of clouds, rain and wet lights.
  const phase=campaign?mod(t+([101,105,114].includes(seed)?246:ash?102:(seed*13)%49),288):0
  const shade=campaign?1:.32
  const night=fixed?0:smooth((phase-116)/43)*smooth((251-phase)/49)
  const sun=fixed?0:wave(phase,110,48)+wave(phase,250,36)
  const cycle=mod(t+(seed*17)%121,143)
  const squall=fixed?0:smooth((cycle-23)/29)*smooth((119-cycle)/38)
  const wind=still?0:clamp(.25+.16*Math.cos(t*.105+seed)+.55*squall+.07*Math.sin(t*.51))
  const wet=arid||snow?0:squall
  const flash=lean?0:wet*(wave(cycle,63,.43)+.55*wave(cycle,80,.52))
  return {zoom,night,sun,shade,wet,wind,snow,arid,ash,cycle,flash,squall,reduced:still,lean,
    dawn:phase>200,fixed,clock:still?0:t}
}

let amber,red,beam,sweep,cloud
const patterns=new WeakMap()
function sheet(w,h,fn){
  const el=document.createElement('canvas')
  el.width=w;el.height=h;fn(el.getContext('2d'));return el
}
function lamp(color){
  return sheet(96,96,c=>{
    const a=c.createRadialGradient(48,48,0,48,48,48)
    for(const [i,k] of [[0,'#ffffee'],[.06,'#fff2b7fb'],[.16,color+'ad'],[.46,color+'45'],[1,color+'00']])a.addColorStop(i,k)
    c.fillStyle=a;c.fillRect(0,0,96,96)
  })
}
function cone(long){
  // Soft penumbra on the outer edges, hotter in the centre.
  return sheet(144,80,c=>{
    for(let i=0;i<9;i++){
      const g=c.createLinearGradient(0,0,144,0)
      g.addColorStop(0,long?'#b6e5ff18':'#fff1b02b')
      g.addColorStop(.66,long?'#dbf3ff10':'#ffda820c')
      g.addColorStop(1,'#ffeac100')
      c.beginPath();c.moveTo(0,38);c.lineTo(144,i*4);c.lineTo(144,80-i*4);c.lineTo(0,42)
      c.fillStyle=g;c.fill()
    }
  })
}
function lights(){
  if(amber)return
  amber=lamp('#ffb647');red=lamp('#ff3a0d');beam=cone(false);sweep=cone(true)
}
// A slow, seamless field of cloud shadows. It is anchored to the terrain,
// not the viewport. No offscreen surface scales with map size.
function shadowTile(){
  return sheet(160,96,c=>{
    const image=c.createImageData(160,96)
    for(let y=0,k=0;y<96;y++)for(let x=0;x<160;x++,k+=4){
      const u=x*tau/160,v=y*tau/96
      const a=Math.sin(u*2+Math.cos(v*2)+.34*Math.cos(u*5+v*7))+.66*Math.cos(u+v*2)+.25*Math.sin(v*4-u*3)+.18*Math.sin(7*u+3*v)
      image.data[k]=8;image.data[k+1]=21;image.data[k+2]=38;image.data[k+3]=smooth((a+.76)/2.16)*255
    }
    c.putImageData(image,0,0)
  })
}
export function skyLight(c,v,w,low){
  if(w.fixed)return
  const {night,sun,squall,arid,wet,clock}=w
  const dx=v.right-v.left,dy=v.bottom-v.top
  c.save()
  if(!w.lean&&!low&&night<.85){
    cloud??=shadowTile()
    if(!patterns.has(c))patterns.set(c,c.createPattern(cloud,'repeat'))
    const x=clock*12,y=clock*3
    c.globalAlpha=(.15+.1*squall)*(1-night)*w.shade
    c.save()
    c.fillStyle=patterns.get(c);c.translate(x,y);c.scale(9,9)
    c.fillRect((v.left-x-3)/9,(v.top-y-3)/9,(dx+6)/9,(dy+6)/9)
    c.restore()
  }
  if(sun>.005){
    c.globalAlpha=sun*(1-wet*.57)
    const g=c.createLinearGradient(w.dawn?v.right:v.left,v.top,w.dawn?v.left:v.right,v.bottom)
    g.addColorStop(0,w.dawn?'#ffcf8e75':'#ff933870')
    g.addColorStop(.57,'#c6573529');g.addColorStop(1,'#391d463b')
    c.fillStyle=g;c.fillRect(v.left-3,v.top-3,dx+6,dy+6)
  }
  if(squall>.01){
    c.globalAlpha=.15*squall*w.shade
    c.fillStyle=arid?'#ce7c36':w.snow?'#cfeaff':'#112842'
    c.fillRect(v.left-3,v.top-3,dx+6,dy+6)
  }
  if(night>.01){
    c.globalAlpha=.31*night;c.fillStyle='#061837'
    c.fillRect(v.left-3,v.top-3,dx+6,dy+6)
  }
  c.restore()
}
function shine(c,img,x,y,r,h,alpha){
  c.globalAlpha=alpha
  c.drawImage(img,x-r,y-h,2*r,2*h)
}
function projectBeam(c,source,rotation,length,wide,alpha){
  c.save();c.scale(1,.5);c.rotate(rotation);c.globalAlpha=alpha
  c.drawImage(source,0,-wide,length,wide*2);c.restore()
}
// Lamps belong to already drawn, functioning models only. A power cut is
// readable in the scene even before checking the power gauge.
export function nightLights(c,v,w,units,defs,t,low){
  const {clock,night,wet,sun}=w
  if(night<.01&&wet<.12&&sun<.3)return
  c.save()
  c.globalAlpha=night*.36+wet*.075*w.shade
  c.fillStyle='#041736'
  c.fillRect(v.left-3,v.top-3,v.right-v.left+6,v.bottom-v.top+6)
  const l=clamp(night+wet*.21+sun*.33)
  if(l>.06){
    lights()
    c.globalCompositeOperation='lighter'
    let beams=0
    for(const e of units){
      if(e.offline||e.disabledUntil>t||e.hp<=0)continue
      const d=defs[e.type]
      if(d.infantry||e.type==='wall'||e.type==='submarine')continue
      const x=(e.x-e.y)*40,y=(e.x+e.y)*20
      if(x<v.left-140||x>v.right+140||y<v.top-140||y>v.bottom+140)continue
      if(d.kind==='building'){
        const r=d.size*19
        const gate=y+r*.64
        shine(c,amber,x,gate,r*1.55,r*.68,l*.42)
        if(d.size>=2){
          for(const side of [-1,1])shine(c,amber,x+r*.42*side,gate-r*.31,15,12,l*.95)
          if(['radar','power','airfield','hq','superweapon'].includes(e.type)){
            const pulse=w.reduced?1:.24+.76*Math.pow(.5+.5*Math.cos(clock*4+e.id),4)
            shine(c,red,x+r*.71,y-r*.58,16,14,l*pulse)
          }
        }
        if(!low&&!w.lean&&night>.08&&(e.type==='hq'||e.type==='radar')&&beams++<5){
          const a=clock*.48+e.id*2
          c.save();c.translate(x,gate)
          projectBeam(c,sweep,a,218,35,night*.7)
          shine(c,amber,Math.cos(a)*175,Math.sin(a)*87.5,56,28,night*.23)
          c.restore()
        }
      }else if(!d.flying&&!d.naval&&(e.moving||!low&&units.length<40)){
        const a=(e.angle||0)+Math.PI/4,dx=Math.cos(a),dy=Math.sin(a)
        const sx=x+dx*25,sy=y+dy*12.5-6
        if(e.moving&&!low&&beams++<24){
          c.save();c.translate(sx,sy)
          projectBeam(c,beam,a,93,36,l*.68)
          c.restore()
        }
        if(!low||e.moving)for(const i of [-9,9])shine(c,amber,sx-dy*i,sy+dx*i*.5,10,7,l)
      }
    }
  }
  c.restore()
}

// Weather is composited before health bars, mission markers and the HUD.
// Streaks of the same depth share a path, including their impact splashes.
export function weatherVeil(c,v,w,low,coarse){
  if(w.lean)return
  const {clock:t,wind,snow,arid,squall,wet,night,ash,zoom:z}=w
  const width=(v.right-v.left)*z,height=(v.bottom-v.top)*z
  const count=Math.min(coarse?122:208,Math.ceil(width*height/3800))*(low?.35:1)
  c.save()
  c.translate(v.left,v.top);c.scale(1/z,1/z)
  if(w.flash>.01){
    c.fillStyle='#dbeaff';c.globalAlpha=.12*w.flash;c.fillRect(-3,-3,width+6,height+6)
  }
  if(!low&&(squall>.14||w.dawn&&w.sun>.04)){
    const layers=coarse?3:6
    for(let i=0;i<layers;i++){
      const x=mod(i*411+t*(12+i*2)-v.left*z*.9,width+660)-330
      const y=mod(i*137+35*Math.sin(i*.74+t*.28)-v.top*z*.91,height+95)-50
      puff(c,arid?'dust':'mist',x,y,260+i*12,(arid?.34:.155)*squall+(w.dawn?w.sun*.18:0),-.045,i,.26)
    }
  }
  if(wet>.015){
    c.strokeStyle='#d6edff'
    for(let j=0;j<3;j++){
      const speed=(360+j*145),dx=wind*.35+.1
      const len=(9+j*5)*(.55+wet*.6)
      c.globalAlpha=wet*(.22+.047*j)
      c.lineWidth=.68+.21*j
      c.beginPath()
      for(let i=0;i<count*(.62-j*.11);i++){
        const k=i*3+j,layer=.94+.08*j
        const variation=.76+.021*(k*7%19)
        const y=mod(t*speed*variation+k*173.77-v.top*z*layer,height+50)-25
        const x=mod(t*speed*variation*.36+481.13*k+44*Math.sin(k*29)-v.left*z*layer,width+50)-25
        c.moveTo(x,y);c.lineTo(x+len*dx*variation,y+len*variation)
        if(i%3===0&&!low){
          const u=mod(t*3.1+k*.54,1)
          if(u>.6)continue
          const px=mod(179.52*k+521*Math.sin(i*13)-v.left*z,width),py=mod(k*107.3-v.top*z,height)
          c.moveTo(px-4*u,py);c.quadraticCurveTo(px,py+4*u,px+4*u,py)
        }
      }
      c.stroke()
    }
  }
  if((snow||arid)&&squall>.01||ash){
    const embers=ash&&!snow
    const n=count*(snow?1.8:arid?.69:.32)
    c.fillStyle=snow?'#e5f6ff':embers?'#ffae61':'#f0c593'
    for(let i=0;i<n;i++){
      const d=.63+(i%11)*(snow?.176:.113)
      const x=mod(i*297.4+(t*(arid?148:39)+Math.sin(.82*t+i*11)*15)*d-v.left*z,width)
      const y=mod(i*153.1+(snow?61:arid?10:-21)*t*d-v.top*z,height)
      c.globalAlpha=(.35+.26*Math.sin(t*2.2+i*1.36))*(embers?1-wet*.72:squall)
      c.fillRect(x,y,d*(arid?4.2:1.12),d*(arid?.7:1.34))
    }
  }
  // Occasional flock with individual wingbeats, only in clear daylight.
  if(!low&&!arid&&night<.05&&squall<.2){
    const f=mod(t+29,63)/13
    if(f<1){
      c.strokeStyle='#0d171b';c.lineWidth=1.55;c.globalAlpha=.66;c.beginPath()
      for(let i=-3;i<=3;i++){
        const x=f*(width+230)-62-Math.abs(i)*31,y=height*(.67-f*.4)+i*14+Math.sin(1.4*t+i)*4
        const h=Math.sin(t*10+i*24)*3.7
        c.moveTo(x-5,y+h);c.quadraticCurveTo(x-3,y-2,x,y+1);c.quadraticCurveTo(x+3,y-2,x+5,y+h)
      }
      c.stroke()
    }
  }
  c.restore()
}
