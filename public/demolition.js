import {createMap, sizeFor} from './map.js'

// A bridge is the uninterrupted stretch of deck between two banks. A road
// through an island therefore has two independent spans. The first tile
// is the same stable key on the server and on a newly joined client.
const layouts=new Map()
const previews=new WeakMap()

function layout(seed) {
  if(layouts.has(seed))return layouts.get(seed)
  const N=sizeFor(seed),map=createMap(seed),decks=new Map(),spans=[]
  for(let i=0;i<map.length;i++){
    if(map[i]!=='bridge'||decks.has(i))continue
    const tiles=[i],span={key:i,type:'bridge',tiles,maxHp:550}
    decks.set(i,span)
    let left=N,right=0,top=N,bottom=0
    for(const j of tiles){
      const x=j%N,y=Math.floor(j/N)
      left=Math.min(left,x);right=Math.max(right,x+1)
      top=Math.min(top,y);bottom=Math.max(bottom,y+1)
      for(const k of [j-N,j+N,j-1,j+1]){
        if(map[k]!=='bridge'||Math.abs(k%N-x)>1||decks.has(k))continue
        decks.set(k,span)
        tiles.push(k)
      }
    }
    Object.assign(span,{cx:(left+right)/2,cy:(top+bottom)/2,top,bottom})
    spans.push(span)
  }
  const info={map,decks,spans}
  layouts.set(seed,info)
  return info
}

export const bridgeSpans=seed=>layout(seed).spans
export const deckAt=(seed,i)=>layout(seed).decks.get(i)

export function terrainTarget(g,x,y){
  if(!(x>=0&&x<g.size&&y>=0&&y<g.size))return null
  x=Math.floor(x)+.5
  y=Math.floor(y)+.5
  const i=Math.floor(x)+Math.floor(y)*g.size,{map,decks}=layout(g.seed)
  const span=decks.get(i)
  if(span)return {...span,x,y,hp:g.landmarks?.[span.key]??span.maxHp}
  if(map[i]!=='forest'||g.landmarks?.[i]===0)return null
  return {key:i,type:'tree',x,y,hp:g.landmarks?.[i]??95,maxHp:95}
}

// Only altered HP crosses the wire. Reconstruct the terrain at most once
// per snapshot to keep placement, landing and movement previews consistent.
export function terrainMap(g){
  if(!g.landVersion)return layout(g.seed).map
  const cached=previews.get(g)
  if(cached?.version===g.landVersion)return cached.map
  const source=layout(g.seed),map=source.map.slice()
  for(const [key,hp] of Object.entries(g.landmarks)){
    if(hp!==0)continue
    const span=source.decks.get(+key)
    if(span)for(const i of span.tiles)map[i]='water'
    else map[key]=g.seed===3||g.seed===12?'sand':'grass'
  }
  previews.set(g,{version:g.landVersion,map})
  return map
}

export function setDurability(g,s,target,hp) {
  const state=g.landmarks??={}
  const previous=state[target.key]??target.maxHp
  if(hp>=target.maxHp)delete state[target.key]
  else state[target.key]=hp
  if((previous===0)===(hp===0))return
  g.landVersion=(g.landVersion||0)+1
  s.revision++
  // A ship may still sail under a restored span. Neither the naval nor
  // torpedo grid changes. The original footprint stays reserved for repairs.
  if(target.type==='bridge'){
    for(const i of target.tiles){
      s.map[i]=hp?'bridge':'water'
      s.terrain[i]=s.blocked[i]=hp?0:1
    }
  }else{
    const i=target.key
    s.map[i]=g.seed===3||g.seed===12?'sand':'grass'
    s.terrain[i]=s.blocked[i]=s.shoreline[i]=s.amphibious[i]=0
  }
}

// Fire at the nearest section, not necessarily the middle of a long span.
export function nearestSection(g,span,from){
  if(!span.tiles)return span
  let best=Infinity,x=span.x,y=span.y
  for(const i of span.tiles){
    const a=i%g.size+.5,b=Math.floor(i/g.size)+.5
    const d=(a-from.x)**2+(b-from.y)**2
    if(d<best){best=d;x=a;y=b}
  }
  return {...span,x,y}
}

// Find a reachable bank, even if the click was near the far end of a
// destroyed bridge. Walk the same non-diagonal-cutting grid as infantry.
export function repairSite(s,unit,target,size){
  const N=s.size,sites=new Set()
  if(target.tiles){
    for(const i of target.tiles)for(const j of [i-N,i+N,i-1,i+1]){
      if(j>=0&&j<N*N&&Math.abs(j%N-i%N)<=1&&!s.blocked[j]&&s.map[j]!=='bridge')sites.add(j)
    }
  }else{
    const r=(size+1)/2
    for(let k=-r;k<=r;k++){
      for(const [u,v] of [[k,r],[k,-r],[-r,k],[r,k]]){
        const x=target.x+u,y=target.y+v
        if(x<0||x>=N||y<0||y>=N)continue
        const i=Math.floor(x)+Math.floor(y)*N
        if(!s.blocked[i])sites.add(i)
      }
    }
  }
  if(!sites.size)return null
  const first=Math.floor(unit.x)+Math.floor(unit.y)*N
  const visited=new Uint8Array(N*N),queue=[first]
  visited[first]=1
  for(const i of queue){
    const x=i%N,y=Math.floor(i/N)
    if(sites.has(i))return {x:x+.5,y:y+.5}
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      const j=i+dx+N*dy
      if(x+dx<0||x+dx>=N||y+dy<0||y+dy>=N||visited[j]||s.blocked[j])continue
      if(dx&&dy&&(s.blocked[i+dx]||s.blocked[i+N*dy]))continue
      queue.push(j)
      visited[j]=1
    }
  }
  return null
}
