import {allied,side,BEACON_SIGHT,sightFor,visible,spottedBy,radarOnline} from './sim.js'

// Ore locations are public. Only a live sensor can refresh a deposit.
// Radar lights the terrain but never reveals an unseen enemy's mining.
export function oreReport(previous,ores,inSight){
  if(!previous||previous.length!==ores.length)
    previous=ores.map(o=>({...o,amount:1800}))
  for(let i=0;i<ores.length;i++){
    const ore=ores[i]
    if(previous[i].amount!==ore.amount&&inSight(ore))previous[i].amount=ore.amount
  }
  return previous
}

// One bit per sample. A 168×168 campaign uses 126 KiB of exploration
// history. The server sends only the team's terrain memory on reconnection.
const scale=6
export class Survey {
  constructor(size){
    this.width=size*scale
    this.stride=Math.ceil(this.width/32)
    this.known=new Uint32Array(this.width*this.stride)
  }
  reveal(game,player,bits=this.known){
    for(const e of game.entities){
      if(e.hp>0&&allied(e.owner,player,game))this.circle(e,sightFor(game,e),bits)
    }
    if(game.beacon?.owner===side(player,game))this.circle(game.beacon,BEACON_SIGHT,bits)
  }
  circle({x,y},radius,bits){
    // Fill sample centres inside the simulation circle. Repeated coverage
    // of a stationary unit or overlapping armies must never grow its radius.
    const u=x*scale-.5,v=y*scale-.5,r=radius*scale,edge=this.width-1
    const end=Math.min(edge,Math.floor(v+r))
    for(let row=Math.max(0,Math.ceil(v-r));row<=end;row++){
      const d=Math.sqrt(Math.max(0,r*r-(row-v)**2))
      const a=Math.max(0,Math.ceil(u-d)),b=Math.min(edge,Math.floor(u+d))
      if(b<a)continue
      const start=row*this.stride+(a>>5),finish=row*this.stride+(b>>5)
      const left=-1<<(a&31),right=0xffffffff>>>(31-(b&31))
      if(start===finish)bits[start]|=left&right
      else{
        bits[start]|=left
        bits[finish]|=right
        if(start+1<finish)bits.fill(0xffffffff,start+1,finish)
      }
    }
  }
  restore(encoded){
    if(!encoded||encoded.length!==Math.ceil(this.known.byteLength/3)*4)return
    const bytes=atob(encoded)
    if(bytes.length!==this.known.byteLength)return
    const target=new Uint8Array(this.known.buffer)
    for(let i=0;i<target.length;i++)target[i]|=bytes.charCodeAt(i)
  }
}

const unknown=227,remembered=124
export class FogLayer extends Survey {
  constructor(game,player){
    super(game.size)
    this.player=player
    this.live=new Uint32Array(this.known.length)
    this.next=new Uint32Array(this.known.length)
    this.canvas=document.createElement('canvas')
    this.canvas.width=this.canvas.height=this.width
    this.ctx=this.canvas.getContext('2d')
    this.mask=this.ctx.createImageData(this.width,this.width)
    const pixels=this.mask.data
    for(let i=0;i<pixels.length;i+=4){
      pixels[i]=9;pixels[i+1]=21;pixels[i+2]=33;pixels[i+3]=unknown
    }
    // A LAN snapshot can be replaced before the first animation frame.
    if(game.exploration)this.update(game)
  }
  update(game){
    if(game.exploration&&game.exploration!==this.restored){
      this.restore(game.exploration)
      this.lit=null
      this.restored=game.exploration
    }else if(game.time===this.tick)return
    this.tick=game.time
    const lit=radarOnline(game,this.player),refresh=lit!==this.lit
    this.lit=lit
    const {next,live,known,stride,width,mask}=this
    next.fill(0)
    this.reveal(game,this.player,next)
    let first=width,last=-1
    for(let i=0;i<next.length;i++){
      const surveyed=known[i],now=next[i]
      known[i]|=now
      // With power, only newly surveyed ground changes the mask.
      let diff=refresh?known[i]:lit?(now&~surveyed):(live[i]^now)
      if(!diff)continue
      const row=(i/stride)|0,start=row*width+(i-row*stride)*32
      first=Math.min(row,first);last=Math.max(row,last)
      while(diff){
        const bit=31-Math.clz32(diff)
        mask.data[(start+bit)*4+3]=lit||(now&(1<<bit))?0:remembered
        diff^=1<<bit
      }
    }
    this.live=next;this.next=live
    if(game.ores)this.ores=game.oreReport?game.ores:oreReport(this.ores,game.ores,o=>{
      const x=Math.floor(o.x*scale),y=Math.floor(o.y*scale)
      return next[y*stride+(x>>5)]&(1<<(x&31))
    })
    if(refresh)this.ctx.putImageData(mask,0,0)
    else if(first<=last)this.ctx.putImageData(mask,0,0,0,first,width,last-first+1)
  }
  // Both maps project this exact square grid. Current sight, old terrain
  // and unknown terrain are disjoint even on the frame radar power changes.
  paint(ctx,x,y,sx,sy){
    ctx.save()
    ctx.transform(sx/scale,sy/scale,-sx/scale,sy/scale,x,y)
    ctx.drawImage(this.canvas,0,0)
    ctx.restore()
  }
  destroy(){this.canvas.width=1}
}

// Team snapshots and World already have the current contacts. Reuse them
// instead of scanning every sonar again. Ready and shot endpoints have no
// unit ID, so require a contact at that point or sonar covering the point.
function subContact(g,owner,contacts,enemy,id,x,y){
  if(id==null&&spottedBy(g,owner,{owner:enemy,type:'submarine',x,y}))return true
  return (contacts??g.entities).some(a=>a.type==='submarine'&&a.hp>0&&
    (id!=null?a.id===id:a.x===x&&a.y===y)&&(contacts!=null||spottedBy(g,owner,a)))
}

// Seeing one end of a tracer does not entitle the other army to the
// coordinates of the hidden gun. Retain just the local hit warning.
export function observedEvent(g,owner,e,contacts){
  if(e.kind==='capture'||e.kind==='barrage'||e.kind==='drop'||e.kind==='super'||allied(e.owner,owner,g))return e
  // A raw hit duplicates the shot without target identity and would
  // disclose a hidden submarine to a third party even if the shot was cut.
  if(e.kind==='hit')return null
  if(e.targetType==='submarine'&&!subContact(g,owner,contacts,e.owner,null,e.tx,e.ty))return null
  // Firing exposes the boat. A sinking is visible even after removal.
  if(e.type==='submarine'&&e.kind!=='shot'&&e.kind!=='explosion'&&
     !subContact(g,owner,contacts,e.owner,e.source,e.x,e.y))return null
  const impact=e.tx!=null&&visible(g,owner,e.tx,e.ty)
  if(!visible(g,owner,e.x,e.y)){
    if(e.kind!=='shot'||!impact)return null
    const {id,time,owner:enemy,tx,ty,targetType}=e
    return {id,time,owner:enemy,kind:'incoming',x:tx,y:ty,tx,ty,targetType}
  }
  if(e.tx!=null&&!impact)return null
  return e
}
