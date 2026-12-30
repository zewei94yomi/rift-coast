import {Grid} from './exploration.js'
import {allied,side,BEACON_SIGHT,sightFor,visible,spottedBy,radarOnline,explorationFor} from './sim.js'

// Deposits in surveyed territory stay live, even with no powered radar.
// An unknown field still shows only its initial public location and estimate.
export function oreReport(previous,ores,inSight){
  if(!previous||previous.length!==ores.length)
    previous=ores.map(o=>({...o,amount:1800}))
  for(let i=0;i<ores.length;i++){
    const ore=ores[i]
    if(previous[i].amount!==ore.amount&&inSight(ore))previous[i].amount=ore.amount
  }
  return previous
}

export class Survey extends Grid {
  reveal(game,player,bits=this.known,scans){
    // LAN frames replace entity objects. Cache the last geometry, bounded
    // by active sensors. Changing order only causes an extra circle fill.
    let index=0
    const scan=(e,r)=>{
      if(scans){
        const prior=scans[index]??={}
        index++
        if(prior.x===e.x&&prior.y===e.y&&prior.r===r)return
        prior.x=e.x;prior.y=e.y;prior.r=r
      }
      this.circle(e,r,bits)
    }
    for(const e of game.entities){
      if(e.hp>0&&allied(e.owner,player,game))scan(e,sightFor(game,e))
    }
    if(!game.beacon?.disabled&&game.beacon?.owner===side(player,game))scan(game.beacon,BEACON_SIGHT)
    if(scans)scans.length=index
  }
}

const scale=6,unknown=227
// Feather only the final paint, never the survey or a contact. Recompute a
// 8 x 8 patch only if the seven-tap kernel touches a changed sample. Source
// edges are clamped, so the rim never swallows sight or bleeds across rows.
function soften(src,rgba,w,x0,y0,scratch){
  const x1=Math.min(w,x0+8),y1=Math.min(w,y0+8)
  for(let y=y0-3,j=0;y<y1+3;y++,j+=8){
    const row=Math.min(w-1,Math.max(y,0))*w
    if(x0>=3&&x1+3<=w){
      for(let x=x0,i=row+x0;x<x1;x++,i++){
        scratch[j+x-x0]=10*src[i]+8*(src[i-1]+src[i+1])+4*(src[i-2]+src[i+2])+src[i-3]+src[i+3]
      }
      continue
    }
    for(let x=x0,i=row+x0;x<x1;x++,i++){
      const a=Math.min(x,3),b=Math.min(w-1-x,3)
      scratch[j+x-x0]=10*src[i]+8*(src[i-Math.min(1,a)]+src[i+Math.min(1,b)])+
        4*(src[i-Math.min(2,a)]+src[i+Math.min(2,b)])+src[i-a]+src[i+b]
    }
  }
  for(let y=y0,j=24;y<y1;y++,j+=8){
    for(let x=x0,i=j,k=4*(y*w+x0)+3;x<x1;x++,i++,k+=4){
      rgba[k]=(10*scratch[i]+8*(scratch[i-8]+scratch[i+8])+
        4*(scratch[i-16]+scratch[i+16])+scratch[i-24]+scratch[i+24])/1296
    }
  }
}

export class FogLayer extends Survey {
  constructor(game,player){
    super(game.size)
    this.player=player
    this.revision=0
    this.scans=[]
    this.painted=new Uint32Array(this.known.length)
    this.canvas=document.createElement('canvas')
    this.canvas.width=this.canvas.height=this.width
    this.ctx=this.canvas.getContext('2d')
    this.mask=this.ctx.createImageData(this.width,this.width)
    this.alpha=new Uint8Array(this.width*this.width).fill(unknown)
    this.blocks=Math.ceil(this.width/8)
    this.dirty=new Uint8Array(this.blocks*this.blocks)
    this.scratch=new Uint16Array(14*8)
    const pixels=this.mask.data
    for(let i=0;i<pixels.length;i+=4){
      pixels[i]=9;pixels[i+1]=21;pixels[i+2]=33;pixels[i+3]=unknown
    }
    // A LAN snapshot can be replaced before the first animation frame.
    if(game.exploration)this.update(game)
  }
  update(game){
    const lit=radarOnline(game,this.player)
    const relay=!game.beacon?.disabled&&game.beacon?.owner===side(this.player,game)
    const incoming=explorationFor(game,this.player)
    const chart=incoming?.width===this.width&&incoming.known?.length===this.known.length?incoming:null
    const remote=game.oreReport||!!game.chart
    const prior=this.version
    const refresh=this.tick===undefined
    const changes=refresh||chart!==this.chart||chart?.version!==this.chartVersion
    if(!chart?.version&&game.exploration&&game.exploration!==this.restored){
      this.restore(game.exploration)
      this.restored=game.exploration
    }else if(!changes&&this.source===game&&game.time===this.tick&&game.entities===this.entities&&
      this.count===game.entities.length&&this.event===game.events?.at(-1)?.id&&
      this.lit===lit&&this.relay===relay)return
    this.chart=chart
    this.chartVersion=chart?.version
    this.source=game
    this.entities=game.entities
    this.count=game.entities.length
    this.event=game.events?.at(-1)?.id
    this.tick=game.time
    this.relay=relay
    this.revision++
    this.lit=lit
    // An empty or stalled LAN chart cannot be the only source of sight.
    // Union live friendly scans with the history and server deltas. Never
    // interpolate a lost route or use an enemy contact to uncover terrain.
    if(remote||!chart)this.reveal(game,this.player,this.known,this.scans)
    if(changes||this.version!==prior)this.merge(changes?chart:null,refresh)

    // The host already culls enemies, but a missing terrain packet must not
    // show a marker in the dark. Only narrow its list, never invent contacts.
    const sensors={...game,chart:remote||!chart?this:chart,entities:game.oreReport?game.entities:
      game.entities.filter(e=>e.hp>0&&allied(e.owner,this.player,game))}
    this.contacts=game.entities.filter(e=>e.hp>0&&spottedBy(sensors,this.player,e))
    if(game.oreReport)this.ores=game.ores
    else if(game.ores)this.ores=oreReport(this.ores,game.ores,o=>visible(sensors,this.player,o.x,o.y))
  }
  merge(chart,refresh){
    const {painted,known,stride,width,mask,alpha,dirty,blocks}=this
    let first=width,last=-1,left=width,right=-1
    for(let i=0;i<known.length;i++){
      if(chart)known[i]|=chart.known[i]
      let diff=known[i]&~painted[i]
      if(!diff)continue
      painted[i]=known[i]
      const row=(i/stride)|0,col=(i-row*stride)*32,start=row*width+col
      const x0=Math.max(0,col+31-Math.clz32(diff&-diff)-3)>>3
      const x1=Math.min(width-1,col+31-Math.clz32(diff)+3)>>3
      const y0=Math.max(0,row-3)>>3,y1=Math.min(width-1,row+3)>>3
      for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++)dirty[y*blocks+x]=1
      first=Math.min(first,y0);last=Math.max(last,y1)
      left=Math.min(left,x0);right=Math.max(right,x1)
      // Match Grid.restoreCentres without rescanning a 160×160 map on
      // each incremental update. Local scans already keep exact centres.
      const centreRow=chart&&row%scale===scale/2?Math.floor(row/scale)*(width/scale):-1
      while(diff){
        const bit=31-Math.clz32(diff)
        alpha[start+bit]=0
        if(centreRow>=0&&(col+bit)%scale===scale/2)this.centres[centreRow+Math.floor((col+bit)/scale)]=1
        diff^=1<<bit
      }
    }
    for(let y=first;y<=last;y++)for(let x=left;x<=right;x++){
      const slot=y*blocks+x
      if(!dirty[slot])continue
      dirty[slot]=0
      soften(alpha,mask.data,width,x*8,y*8,this.scratch)
    }
    if(refresh)this.ctx.putImageData(mask,0,0)
    else if(first<=last)this.ctx.putImageData(mask,0,0,left*8,first*8,(right-left+1)*8,(last-first+1)*8)
  }
  // Both maps use the same persistent boundary. A lost radar stops
  // exploration beyond the boundary but cannot darken surveyed ground.
  paint(ctx,x,y,sx,sy){
    ctx.save()
    ctx.imageSmoothingEnabled=true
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
