// Opposed starts rotate by 180°. The four-port maps mirror each bank as well.
import {campaignMap,paintTheater,theaterSize} from './theaters.js'
export {campaignMap}
export const SIZE = 72
export const BATTLEFIELDS = ['断桥河谷','群岛航道','赤沙盆地','灰烬海峡','风暴列岛','寒潮峡湾','黑潮环礁','铁血群港','冰封十字','珊瑚天堑','焦土防线','荒原围城','雪松前线']
export const FOUR_PORTS=120
export const LAND_SIZE=160
const mainland=seed=>seed===11||seed===12||seed===13
export const maxPlayers=seed=>mainland(seed)?9:sizeFor(seed)===FOUR_PORTS?4:2
export const isLand=seed=>seed===3||mainland(seed)||!!(campaignMap(seed)&&!campaignMap(seed).sea)
export const supportsFleet=seed=>Number.isInteger(seed)&&seed>=5&&seed<=10
export function sizeFor(seed=1) {
  if(campaignMap(seed))return theaterSize
  if(mainland(seed))return LAND_SIZE
  if(seed===8||seed===9||seed===10)return FOUR_PORTS
  return seed===5||seed===6||seed===7 ? 96 : SIZE
}

// The four ports are SW, NE, SE, NW. Leave the host in the original
// corner, an opposing commander on the diagonal, and partners on one bank.
export function armyCorners(teams) {
  const corners=teams.map((_,i)=>i)
  if(teams.length>4){
    // Follow the outside roads in team order, reserving the diagonal
    // opposite the host for the other half of a balanced match.
    const groups=Array.from(new Set(teams),t=>corners.filter(i=>teams[i]===t))
    const starts={
      5:groups[0].length===2?[0,2,1,5,3]:[0,4,2,1,3],
      6:[0,4,2,1,5,3],
      7:groups[0].length===4?[0,4,2,7,1,5,3]:[0,4,2,1,5,3,6],
      8:[0,4,2,7,1,5,3,6],
      9:[0,4,2,7,8,1,5,3,6]
    }[teams.length]
    groups.flat().forEach((owner,i)=>{corners[owner]=starts[i]})
    return corners
  }
  const pair=teams.find(t=>teams.indexOf(t)!==teams.lastIndexOf(t))
  if(pair===undefined || teams.length<=2)return corners
  const group=teams.map((_,i)=>i).filter(i=>teams[i]===pair)
  const others=corners.filter(i=>!group.includes(i))
  const seats=group[0]===0 ? [...group,...others] : [...others,...group]
  const split=group[0]===0 ? group.length : others.length
  const layout=split===1 ? [0,1,3,2] : split===3 ? [0,2,3,1] : [0,2,1,3]
  seats.forEach((i,k)=>{corners[i]=layout[k]})
  return corners
}
// Mid-field commanders use the same inward-facing construction plans as
// the adjacent corner. The ninth garrison starts at the inner north-east pass.
const inlandStarts=[[80,144,0],[80,16,1],[14,80,0],[146,80,1],[118,48,1]]
export const facing=corner=>inlandStarts[corner-4]?.[2]??corner
export function cornerPoint(size,corner,x,y) {
  const start=inlandStarts[corner-4]
  if(start){
    const scale=start[2]===1?-1:1
    return {x:start[0]+(x-14)*scale,y:start[1]+(y-size+16)*scale}
  }
  return {x:corner===1||corner===2?size-x:x, y:corner===1||corner===3?size-y:y}
}
const N = SIZE
export const ROADS = [
  [13, 20, 13, 52, 2],
  [35, 30, 35, 41, 2],
  [14, 52, 35, 41],
  [35, 41, 49, 51],
  [49, 51, 58, 51],
  [13, 20, 22, 20],
  [5, 55, 12, 55],
  [16, 56, 21, 61]
]

const islandRoads = [
  [4, 34, 4, 46, 2], [10, 14, 10, 27, 2],
  [27, 39, 27, 55, 2], [39, 41, 39, 55, 2],
  [5, 34, 11, 27], [5, 46, 13, 46], [13, 46, 13, 52],
  [14, 52, 28, 55], [28, 55, 61, 55],
  [28, 39, 36, 36], [39, 41, 36, 36],
  [5, 55, 12, 55], [16, 56, 21, 61]
]
const basinRoads = [
  [13, 52, 18, 51], [18, 51, 32, 39], [32, 39, 35, 36],
  [18, 51, 18, 38], [18, 38, 9, 31], [9, 31, 9, 21],
  [9, 21, 14, 13], [14, 13, 34, 11], [34, 11, 47, 14],
  [47, 14, 53, 20], [5, 55, 12, 55], [16, 56, 21, 61]
]
const straitRoads = [
  [12,37,12,47,2],[31,37,31,52,2],
  [12,37,20,38],[20,38,32,37],[32,37,36,35],
  [13,47,14,52],[14,52,32,52],
  [5,55,12,55],[16,56,21,61]
]

// The longer diagonals leave room for a fleet to manoeuvre around both
// bridgeheads. Keep the first shore consistent so scout and ore routes can
// be learned once. Each approach has a different pair of navigable bays.
const coastRoads = [[5,79,12,79],[16,80,21,85],[14,76,24,76],[24,76,31,74]]
const stormRoads = [
  ...coastRoads,
  [31,49,31,74,2],[58,48,58,76,2],
  [31,74,42,78],[42,78,59,76],[31,49,46,48],[46,48,58,48],
  [7,74,14,76]
]
const fjordRoads = [
  ...coastRoads,
  [34,47,34,75,2],[65,28,65,70,2],
  [31,74,35,74],[35,74,55,76],[55,76,66,70],
  [34,47,48,47],[66,28,63,20],
  [45,75,46,86],[46,86,63,86]
]
const reefRoads = [
  ...coastRoads,
  [38,46,38,77,2],
  [31,74,39,77],[39,77,57,80],[39,47,48,47],
  [39,62,31,58],[31,58,26,48],[26,48,31,38],[31,38,39,33],
  [12,76,8,81],[8,81,9,91]
]

// The renderers add each road's 180° counterpart. Include the other
// southern port here, reflecting both lanes together at each bridge.
const bothPorts=routes=>{
  const quarter=[[5,103,12,103],[16,104,21,109],[14,100,24,100],...routes]
  return [...quarter,...quarter.map(([x,y,u,v,w=1])=>[FOUR_PORTS-w-x,y,FOUR_PORTS-w-u,v,w])]
}
const portRoads=bothPorts([
  [24,100,36,98],[36,98,50,101],[50,101,60,101],
  [36,59,36,98,2],[50,65,50,101,2],
  [37,60,50,65],[50,65,59,60],[36,80,51,80]
])
const glacierRoads=bothPorts([
  [24,100,34,97],[34,97,40,89],[40,89,46,81],
  [46,60,46,81,2],[46,60,60,60],
  [3,60,3,75,2],[3,75,6,81],[6,102,6,81]
])
const coralRoads=bothPorts([
  [24,100,34,103],[34,61,34,103,2],[34,61,48,60],[48,60,59,59],
  [35,80,46,80],[46,60,46,80,2]
])

// Each road has a 180° counterpart. The last junction on each spoke
// connects with the other half across the four central relay tiles.
function route(...points){
  return points.slice(1).map((p,i)=>[...points[i],...p])
}
const landRoads={
  // Three broken east-west ridges with a bypass at either end.
  11:[
    ...route([14,140],[26,140],[42,133],[80,140],[119,133],[145,140]),
    ...route([14,140],[26,126],[26,98],[18,76],[24,52],[24,26],[14,19]),
    ...route([42,133],[46,108],[46,88],[57,79],[79,79]),
    ...route([80,140],[79,112],[79,79]),
    ...route([119,133],[113,108],[113,88],[102,79],[80,79]),
    ...route([26,98],[46,108],[79,112],[113,108],[135,107]),
    ...route([18,76],[57,79])
  ],
  // A bypass inside the outer crater wall links four pairs of passes.
  12:[
    ...route([14,140],[28,134],[46,108],[60,99],[79,80]),
    ...route([145,140],[127,133],[111,110],[99,100],[80,80]),
    ...route([14,140],[14,116],[18,92],[18,76],[12,54],[14,19]),
    ...route([28,134],[57,143],[80,140],[104,144],[127,133]),
    ...route([18,76],[36,79],[58,76],[79,80]),
    ...route([80,140],[80,123],[75,105],[79,80]),
    ...route([36,79],[46,108],[80,123],[111,110],[123,80])
  ],
  // Switchbacks up the western flank and two branching forest trails.
  13:[
    ...route([14,140],[31,135],[46,141],[62,136],[80,140],[105,137],[124,143],[145,140]),
    ...route([31,135],[28,119],[46,108],[54,93],[46,80],[33,71],[18,76]),
    ...route([28,119],[13,107],[18,76],[30,58],[17,35],[14,19]),
    ...route([46,108],[67,116],[84,106],[97,115],[121,102],[146,111],[145,140]),
    ...route([80,140],[67,116],[72,99],[61,88],[80,80]),
    ...route([97,115],[104,95],[92,84],[80,80]),
    ...route([46,80],[61,88]),
    ...route([121,102],[113,79])
  ]
}

// Mine, building and vehicle footprints repeat at every spawn. Keep the
// unused mirror of the ninth post as a capturable mining plateau.
function highlands(seed,put,rnd){
  const n=LAND_SIZE,m=n/2-.5
  const bases=Array.from({length:9},(_,i)=>cornerPoint(n,i,14,n-16))
  bases.push({x:n-bases[8].x,y:n-bases[8].y})
  for(let y=n/2;y<n;y++)for(let x=0;x<n;x++){
    const u=x-m,v=y-m,dist=Math.hypot(u,v)
    const clear=dist<8 || bases.some(b=>Math.abs(x+.5-b.x)<13&&Math.abs(y+.5-b.y)<13)
    const lump=Math.sin(.21*x+.07*y)+Math.cos(.31*y-.08*x)+.58*Math.sin(.52*x+.41*y)
    const flake=rnd()-.5
    let t='grass'
    if(seed===11){
      const wall=v+Math.sin(u*.19)*2.4+lump*.72+flake
      const seam=2.4+Math.cos(u*.28)*.84
      if(!clear){
        if((Math.abs(wall-15)<seam || Math.abs(wall-40)<seam) && lump>-.94)t='rock'
        else if(lump+flake<-1.42 || rnd()<.016)t='forest'
        else if(lump>1.88)t='sand'
      }
    }else if(seed===12){
      const rim=dist+1.65*lump+Math.sin(.11*x+.32*y)+flake
      const mesa=Math.cos(.31*x)*Math.cos(.24*y)+.18*flake
      if(!clear && (Math.abs(rim-31)<2.5 || Math.abs(rim-56)<2.7 || mesa>.86))t='rock'
      else if(!clear && (mesa<-.86 || rnd()<.017))t='forest'
      else if(lump>-.47)t='sand'
    }else if(!clear){
      const fold=u+Math.sin(v*.17)*6.4+Math.cos(v*.27)*3.5
      if(Math.abs(Math.abs(fold)-21+lump)<2.1 && lump+flake>-.67)t='rock'
      else if(lump+.54*Math.sin(.28*x-.43*y)+flake>.9 || rnd()<.043)t='forest'
    }
    put(x,y,t)
  }
}

// All three coastlines use the same unobstructed 16-tile stretch of
// beach so that the deployment order and the first mining run are fair.
function fourPorts(seed,put,rnd) {
  const N=FOUR_PORTS
  for(let y=N/2;y<N;y++)for(let x=0;x<N/2;x++){
    const u=N/2-.5-x,v=y+.5-N/2
    const island=(a,b,w,h)=>Math.min(w,h)*(1-Math.hypot((x-a)/w,(y-b)/h))
    const breakwater=(a,b,w,h)=>Math.min(w-Math.abs(a-x),h-Math.abs(b-y))
    const surf=.54*Math.cos(x*.59-y*.74)+.49*Math.sin(x*.41+y*.62)+(rnd()-.5)*.46
    let h
    if(seed===8){
      // The south highway supports a partner without crossing a bridge.
      // Two piers lead to a shared staging island, then to the long port.
      const coast=y-97+Math.sin(.29*x)*2.2
      h=Math.max(coast,breakwater(37,95,4,6),breakwater(50,98,4,6),
        Math.min(33-u,9.7-v),island(37,60,12,10),island(58,62,13,11),
        island(42,80,13,6.2),island(35,80,5,5),island(50,80,6,4.9),
        island(7,69,5,8),island(10,80,5,4))+surf*.81
    }else if(seed===9){
      // Two deep intersecting straits. The outer ice road bypasses the
      // relay, while four bays connect the bases to the main channel.
      const shelf=Math.min(u-6+Math.sin(y*.34)*2.2,v-6+Math.cos(x*.35)*1.8)
      const bay=Math.min(11+2.5*Math.sin(y*.25)-Math.abs(x-21),y-79)
      const inlet=3.7-Math.abs(x-19+Math.sin(y*.28)*4)
      h=Math.max(Math.min(shelf,-Math.max(bay,inlet)),
        island(59.5,59.5,21,8),island(46,60,6,6.5))+surf
      // A winding fjord joins the port to the open sea. Keep the east-west
      // channel open under both bridge approaches around the relay island.
      if(y<96)h=Math.min(h,Math.abs(x-19+Math.sin(y*.28)*4)-3.1)
      if(x>=16)h=Math.min(h,Math.abs(v-12.8)-3.3)
    }else{
      // Long coral shelves break up each approach. Tanks must choose
      // a fork on the middle island. Carriers may flank the outer beach.
      h=Math.max(island(13,107,30,22),island(34,102,10.5,9),
        island(59.5,59.5,30,7.5),island(37,60,8.5,7),
        island(40,80,13,7.2),island(31,82,7,5),
        island(9,63,7,9),island(15,69,6,5),island(8,77,5,3.5),
        island(58,90,5.7,7),island(55,97,3,5),island(49,111,4,6))+surf*1.5
    }
    if(x<34&&y>=96)h=Math.max(h,y-95.5)
    if(x<12&&y>=94)h=Math.max(h,y-93)
    if(x>=14&&x<29&&y>=86)h=y-95.5
    const centre=u<9&&v<5
    if(centre)h=Math.max(h,2)
    if(h<0){put(x,y,'water');continue}
    let t=h<1.3+rnd()*.64?'sand':'grass'
    if(!(centre||x<34&&y>=96)&&h>1.25){
      const relief=Math.sin(x*.37+y*.16)+Math.cos(y*.46-x*.19)+Math.sin(y*.87-x*.28)
      if(relief>1.63+rnd()*.51 || seed===9&&h<2.35&&relief>.2)t='rock'
      else if(relief<-1.26-rnd()*.71||rnd()<.036)t='forest'
    }
    put(x,y,t)
  }
}

// A pair of palm-fringed staging islands splits each bridge into short
// spans. Cut through the outer channels to avoid the relay's sight radius.
function storm(x,y) {
  const shore=70.3+3.9*Math.sin(.115*x)-2.8*Math.cos(.24*x+.5)
  return Math.max(y-shore,
    9.5-Math.hypot((x-47.5)*.48,y-47.5),
    5.6-Math.hypot(x-32,(y-61)*1.24),
    5.1-Math.hypot((x-59)*.73,(y-63)*1.07),
    5-Math.hypot((x-12)*.68,y-39),
    4-Math.hypot(x-9,(y-49)*.57),
    3-Math.hypot(x-18,(y-57)*1.3),
    3.2-Math.hypot((x-29)*.69,y-16))
}

// Deep channels cut through long, steep spurs on either side of a pocket
// of deep water. The short centre crossing is exposed to ships on both sides.
function fjord(x,y) {
  const c=y-69+2.6*Math.sin(x*.46)
  const spur=(cx,tip,slope,width)=>Math.min(y-tip,width-Math.abs(x-cx+slope*(y-tip)+1.35*Math.sin(y*.38)))
  return Math.max(c,
    spur(9,32,.12,5.2),spur(21,51,.33,3.2),
    spur(40,56,.28,7),spur(54,53,.22,3.5),
    spur(72,44,.34,7.5),spur(88,38,.21,6.3),
    7.4-Math.hypot((x-47.5)*.4,y-47.5+(x-47.5)*.21))
}

// A half-submerged volcanic rim, breached on the north and south. A defended
// central island can be flanked by sailing directly into the caldera.
function reef(x,y) {
  const u=x-47.5,v=y-47.5, radius=Math.hypot(u*.91,v)
  const cap=75+3.7*Math.sin(x*.14-.7)+2.2*Math.sin(x*.31)
  const rim=Math.min(4.25-Math.abs(radius-20),Math.abs(u)-5.7)
  return Math.max(y-cap, rim, 8-Math.hypot(u*.62,v),
    5-Math.hypot((x-7)*.65,(y-44)*.79),
    3.8-Math.hypot((x-19)*.81,y-29),
    4.5-Math.hypot((x-17)*.89,y-62),
    4.8-Math.hypot((x-75)*.81,y-63))
}

function seaFront(seed,put,rnd) {
  const N=sizeFor(seed)
  const coastline=seed===5?storm:seed===6?fjord:reef
  for(let y=N/2;y<N;y++)for(let x=0;x<N;x++){
    const noise=Math.sin(.76*x+.32*y)*.54+Math.cos(.58*x-.71*y)*.42+(rnd()-.5)*.8
    const landing=x>=14&&x<30&&y>=65
    const coast=Math.max(coastline(x,y),coastline(N-1-x,N-1-y))
    let h=landing ? y-71.5 : coast+noise
    if(seed===6){
      // The submarine channel bends around the relay and joins both fjords.
      const cut=(a,b,c,d,r)=>{
        const f=Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2)))
        return Math.hypot(a+f*(c-a)-x,b+f*(d-b)-y)-r
      }
      h=Math.min(h,cut(0,52,21,55,2.2),cut(21,55,35,55,2),cut(35,55,49,57,2.4),cut(49,57,68,54,2.3),
        cut(68,54,95,51,2.4),cut(71,54,71,47,2.6),cut(24,55,24,47,2.4),
        cut(17,69,24,62,3.2),cut(24,62,26,55,3))
    } else if(seed===7) {
      // Cut a shipping lane around the exterior of the ring. Keep both
      // entrances to the lagoon wide enough for an entire convoy.
      const radius=Math.hypot((x-47.5)*.91,y-47.5)
      const lane=27.4+Math.cos(x*.42)*.48
      if (radius>lane-2.1 && radius<lane+2.1) h=-1
      if (Math.abs(x-47.5)<4 && y>=57 && y<=76)h=-1
      if (y>=67 && y<=71 && x>=18 && x<=32)h=-1
    }
    if (x<=32 && y>=72) h=Math.max(h,y-71.5)
    if (x<=11 && y>=70) h=Math.max(h,y-69)
    if (x>=33 && x<62 && y>=76) h=Math.max(h,y-75)
    const centre=Math.abs(x-47.5)<9 && y<53
    if(centre)h=Math.max(h,2.1)
    if(h<0) {put(x,y,'water');continue}
    const safe=centre || x<=33&&y>=72
    let terrain=h<1.4+rnd()*.7?'sand':'grass'
    if(!safe && h>1.4){
      const ridge=Math.sin(x*.41)+Math.cos(y*.52+.24*x)+Math.sin(y*.89-x*.27)+noise*.28
      if(ridge>1.45+rnd()*.55 || seed===6 && h<2.25 && ridge>.36)terrain='rock'
      else if(ridge<-1.18-rnd()*.94 || rnd()<.027)terrain='forest'
    }
    put(x,y,terrain)
  }
}

// Width-two segments carry vertical bridge decks. Every segment also has
// a rotated counterpart for the other player.
export function roadsFor(seed = 1) {
  if(campaignMap(seed))return campaignMap(seed).roads
  if(mainland(seed))return landRoads[seed]
  if(seed===8)return portRoads
  if(seed===9)return glacierRoads
  if(seed===10)return coralRoads
  if(seed===5)return stormRoads
  if(seed===6)return fjordRoads
  if(seed===7)return reefRoads
  return seed === 2 ? islandRoads : seed === 3 ? basinRoads : seed === 4 ? straitRoads : ROADS
}

function valley(map,put,rnd) {
  const bend = 1.5 + rnd() * 2
  const river = x => 35.5 + (x - 35.5) * .16 + bend * Math.sin((x - 35.5) / 6.2)
  for (let x = 0; x < N; x++) {
    for (let y = 0; y < river(x) + 6; y++) {
      const bank = Math.abs(y - river(x)) - 2.1 - Math.cos((x - 35.5) / 4) * .65
      const shore = x + y + 2 * Math.cos(x * .6) - 12
      const d = Math.min(bank, shore)
      if (d < 0) put(x, y, 'water')
      else if (map[x + y * N] === 'grass' && d < .7 + rnd() * .75) put(x, y, 'sand')
    }
  }
  for (let i = 0; i < 55; i++) {
    const x = rnd() * N, y = rnd() * 36, t = i % 3 === 0 ? 'rock' : 'forest'
    const r = t === 'rock' ? .65 + rnd() * 1.1 : .9 + rnd() * 2.5
    for (let dx = -4; dx <= 4; dx++) for (let dy = -4; dy <= 4; dy++) {
      const a = Math.floor(x + dx), b = Math.floor(y + dy)
      if (Math.hypot(dx, dy) > r + rnd() - .6 || map[a + N * b] !== 'grass') continue
      if (Math.hypot(a - 57, b - 15) < 12 || Math.hypot(a - 14, b - 56) < 12) continue
      put(a, b, t)
    }
  }
}

// An irregular mainland on each shore, a contested central island and two
// isolated mining islands. The eight bridges provide four independent routes.
function archipelago(put,rnd) {
  function mainland(x,y) {
    const headland=(x-61)/8
    const coast=43.6+8.7/(1+Math.exp((18-x)/4))+2.4*Math.exp(-headland*headland)
    return Math.max(y-53.7,y-coast-.9*Math.sin(.37*x)-.44*Math.sin(.91*x))
  }
  function island(x,y) {
    return 8.2-Math.hypot((x-8)*1.1,(y-30)*.91)
  }
  for (let y=0;y<N/2;y++) for (let x=0;x<N;x++) {
    const a=N-1-x,b=N-1-y
    const middle=11.2-Math.hypot((x-35.5)*.65,y-35.5)
    const wave=.57*Math.sin(y*.8+x*.41)+.42*Math.cos(y*.4-x*.78)+.18*Math.sin(x*y)
    const land=Math.max(mainland(x,y),mainland(a,b),middle,island(x,y),island(a,b))+wave
    if (land<0) put(x,y,'water')
    else if (land<1.5+rnd()*.6) put(x,y,'sand')
    else if (Math.hypot(x-57,y-15)>12) {
      const grove=Math.sin(x*.31)+Math.cos(y*.7+x*.13)+Math.sin(y*.55-x*.35)
      if (grove>1.1+rnd()*.6) put(x,y,'forest')
      else if (grove<-2.12-rnd()*.35) put(x,y,'rock')
    }
  }
}

// Broken escarpments frame the open basin. Gaps in the ring favour direct
// armour pushes, and the outside roads offer routes around the high ground.
function basin(put,rnd) {
  for (let y=0;y<N/2;y++) for (let x=0;x<N;x++) {
    const dx=x-35.5,dy=y-35.5
    const ridge=Math.hypot(dx*.89,dy*1.08)+Math.sin(x*.31+y*.12)*1.7+Math.cos(y*.51)
    const pass=Math.min(Math.abs(dx+dy)*.75,Math.abs(dx-dy)*.7,Math.abs(dx)*1.2)<4.1
    const buttress=Math.hypot(dx+5,dy+4)<3+Math.sin(x*3)*.7
    const rim=x+y+Math.sin(x*.39)*2.1
    const wall=(Math.abs(ridge-19)<1.9+rnd()*.75 && !pass) ||
      (Math.abs(rim-20)<2.2 && Math.abs(x-y)>4) || buttress || rim<6
    const dunes=Math.sin(x*.15+y*.27)+Math.cos(x*.27-y*.36)*.4+Math.sin(x*.18-y*.24)
    if (wall && Math.hypot(x-57,y-15)>12) put(x,y,'rock')
    else if (ridge<13 || dunes>-.15) put(x,y,'sand')
    else if (dunes<-1.9 && rnd()<.41) put(x,y,'forest')
  }
}

// Two industrial shores flank a wind-scoured basalt spine. Both channels
// meet at the headlands so a fleet can sail behind the other shore, while
// the land routes converge on the island's relay and crystal mines.
function strait(put,rnd) {
  const shore=(x,y)=>Math.max(
    y-46-5.65*Math.exp(-(((x-32)/13)**2))-.82*Math.sin(x*.4)-.58*Math.cos(x*.82),
    4-Math.hypot(x-6,y-49),4.5-Math.hypot(x-65,y-49))
  for(let y=0;y<N/2;y++)for(let x=0;x<N;x++){
    const dx=x-35.5,dy=y-35.5
    const crest=6.5-Math.hypot(dx*.23,dy+3*Math.sin(dx*.124))
    const inlet=.48*Math.sin(x*.75+y*.31)+.34*Math.cos(x*.43-y*.78)+.21*Math.sin(x*y)
    // Keep both access roads on land up to the vertical bridge abutments.
    const h=Math.max(19.55-y,
      Math.max(shore(x,y),shore(N-1-x,N-1-y),crest,3.3-Math.hypot(x-46,y-29))+inlet)
    if (h<0)put(x,y,'water')
    else if (h<1.2+rnd()*.68)put(x,y,'sand')
    else {
      const shelf=Math.cos(x*.52+y*.61)+Math.cos(y*.48-x*.13)+Math.sin(x*.24+y*.1)
      if(shelf>1.95+rnd()*.2)put(x,y,'rock')
      else if(shelf<-1.24-rnd()*.54)put(x,y,'forest')
    }
  }
}

export function createMap(seed = 1) {
  const N=sizeFor(seed), large=N>SIZE, four=N===FOUR_PORTS
  let s = (seed | 0) ^ 0x41a7386
  const rnd = () => ((s = Math.imul(1664525, s) + 1013904223 >>> 0) / 4294967296)
  const map = Array(N * N).fill('grass')
  if(campaignMap(seed))return paintTheater(seed,map,rnd,createOreFields(seed),createOrePillars(seed))
  const put = (x, y, t) => {
    if (x < 0 || x >= N || y < 0 || y >= N) return
    const i = x + y * N
    map[i] = map[N * N - 1 - i] = t
    if(four)map[N-1-x+y*N]=map[x+(N-1-y)*N]=t
  }
  if (mainland(seed)) highlands(seed,put,rnd)
  else if (four) fourPorts(seed,put,rnd)
  else if (large) seaFront(seed,put,rnd)
  else if (seed === 2) archipelago(put,rnd)
  else if (seed === 3) basin(put,rnd)
  else if (seed === 4) strait(put,rnd)
  else valley(map,put,rnd)
  // Roads and bridge decks share the layout used by both renderers.
  const wet = t => t === 'water' || t === 'bridge'
  const road = (x0, y0, x1, y1, width = 1) => {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))
    for (let i = 0; i <= steps; i++) for (let w = 0; w < width; w++) {
      const x = Math.round(x0 + (x1 - x0) * i / steps) + w
      const y = Math.round(y0 + (y1 - y0) * i / steps)
      if (seed===3 || seed===4 || large) {
        // Leave shoulders on both sides of a cut through the escarpment.
        // A diagonal chain of road tiles alone is impassable for ground units.
        for (const [a,b] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
          if (map[a+b*N]==='rock'||large&&map[a+b*N]==='forest') put(a,b,seed===3?'sand':'grass')
        }
      }
      const crossing = large ?
        width===2 && (wet(map[x+y*N]) || wet(map[x0+1-w+y*N])) :
        wet(map[x+y*N]) || ((seed===2 || seed===4) && width===2 && wet(map[x0+1-w+y*N]))
      put(x, y, crossing ? 'bridge' : 'road')
    }
  }
  for (const r of roadsFor(seed)) road(...r)
  // Trunks have a real navigation footprint. Decide the location once in
  // world space, including isolated palms, instead of scattering sprites on
  // otherwise walkable ground in the renderer. Preserve both pairs of bases.
  if (!large) for(let y=0;y<N/2;y++) for(let x=0;x<N;x++) {
    const t=map[y*N+x]
    const reserve=(x>=39 && x<=49 && y>=6 && y<=19) || Math.hypot(x-57,y-15)<12
    if(reserve || Math.hypot(x-35.5,y-35.5)<5) {
      if(t==='rock'||t==='forest')put(x,y,seed===3?'sand':'grass')
      continue
    }
    if((t==='grass' && rnd()<.022) || (t==='sand' && seed===2 && rnd()<.10))put(x,y,'forest')
  }
  // Small tree lines border the starting bases without blocking either
  // refinery's loading area or the roads towards the centre.
  for(const corner of mainland(seed)?[0,2,4,6,8]:[0]){
    for(const [u,v] of [[9,61],[10,60],[15,48],[16,47],[14,66],[15,67]]) {
      const p=cornerPoint(N,corner,u+.5,v+.5+N-SIZE),x=Math.floor(p.x),y=Math.floor(p.y)
      if(['grass','sand'].includes(map[y*N+x]))put(x,y,'forest')
    }
  }
  // A tidal inlet connects both starting positions to the navigable
  // river. Keep the ore on the east bank and the road south of the bay.
  if (seed===1) for(let y=32;y<47;y++)for(let x=15;x<25;x++) {
    const d=Math.hypot(x-19.6-.64*Math.sin(y*.45),Math.max(0,y-41)*.8)
    const bank=3.35+.34*Math.cos(.75*y+.55*x)
    if(d<bank)put(x,y,'water')
    else if(d<bank+1.1 && !wet(map[x+y*N]))put(x,y,'sand')
  }
  for(const p of createOrePillars(seed)) put(Math.floor(p.x),Math.floor(p.y),'pillar')
  for (const {x, y} of createOreFields(seed)) {
    const a = Math.floor(x), b = Math.floor(y)
    if (map[a + b * N] !== 'water') put(a, b, 'sand')
  }
  if (large && !mainland(seed)) {
    // Remove closed pools where the placement preview could strand a ship.
    const sea=new Set([16+(N-26)*N])
    for(const i of sea)for(const j of [i+1,i-1,i+N,i-N]) {
      if(Math.abs(j%N-i%N)<=1 && wet(map[j]))sea.add(j)
    }
    for(let i=0;i<map.length;i++) if(wet(map[i])&&!sea.has(i))
      map[i]=map[i]==='bridge'?'road':'sand'
  }
  openForestPaths(map,put,seed)
  return map
}

// A grove against a cliff can strand an ore patch or create a tiny pocket
// that would trap a newly deployed unit. Flood open ground, then trace the
// shortest connecting cuts through trees only. Never move a bridge or cliff.
function openForestPaths(map,put,seed) {
  const N=sizeFor(seed)
  const prev=new Int16Array(map.length).fill(-1)
  const work=[14+(N-16)*N]
  prev[work[0]]=work[0]
  let cursor=0
  for (const throughTrees of [false,true]) {
    cursor=0
    while(cursor<work.length){
      const i=work[cursor++]
      for(const j of [i-N,i+N,i-1,i+1]){
        if(prev[j]!==-1 || Math.abs(j%N-i%N)>1) continue
        if(blocksGround(map[j]) && !(throughTrees && map[j]==='forest')) continue
        prev[j]=i
        work.push(j)
      }
    }
    if (!throughTrees) {
      // The second search starts at the entire frontier, not just the HQ.
      for (const i of work) prev[i]=i
    }
  }
  for (const i of work) if(!blocksGround(map[i])){
    for(let j=i;prev[j]!==j;j=prev[j]){
      if(map[j]==='forest')put(j%N,Math.floor(j/N),seed===3?'sand':'grass')
    }
  }
  // Close tiny holes encircled entirely by inaccessible rock. Otherwise a
  // player could order an infantry drop onto a tile with no route back out.
  if(mainland(seed))for(let i=0;i<map.length;i++){
    if(prev[i]===-1 && !blocksGround(map[i]))put(i%N,Math.floor(i/N),'rock')
  }
}

// Coordinates of the field, number of deposits, facing-side drill position.
// The same field ID travels with each patch in the simulation and LAN state.
const fields = [
  [6,48,9,9,49,'gold'], [24,62,7,22,62,'gold'],
  [25,42,6,23,42,'gem'], [47,58,8,49,58,'gold'], [6,23,6,7,25,'gem']
]
export const blocksGround = t=>t==='water'||t==='rock'||t==='forest'||t==='pillar'
function fieldsFor(seed){
  if(campaignMap(seed)){
    const n=theaterSize
    return [[6,n-23,9,9,n-23,'gold'],[24,n-10,7,22,n-10,'gold'],[30,n-19,6,0,0,'gem']]
  }
  if(sizeFor(seed)===SIZE)return fields
  if(mainland(seed)){
    const deposits=[]
    for(const corner of [0,2,4,6,8]){
      const dir=corner===2?-1:1
      // Use one member of each rotational pair facing to the north.
      const start=cornerPoint(LAND_SIZE,corner,14,LAND_SIZE-16)
      const [x,y]=corner===8?[LAND_SIZE-start.x,LAND_SIZE-start.y]:[start.x,start.y]
      const col=x-(dir<0?1:0)
      deposits.push([col-8*dir,y-8,9,col-5*dir,y-7,'gold',dir],
        [col+10*dir,y+6,7,col+8*dir,y+6,'gold',dir])
    }
    const gems={
      11:[[63,80],[35,94],[86,112],[123,78]],
      12:[[65,94],[36,80],[111,115],[80,123]],
      13:[[66,89],[32,116],[92,110],[42,77]]
    }
    return [...deposits,...gems[seed].map(([x,y])=>[x,y,7,0,0,'gem'])]
  }
  if(sizeFor(seed)===FOUR_PORTS){
    const deposits=[[6,96,9,9,97,'gold'],[24,110,7,22,110,'gold'],[54,63,5,0,0,'gem']]
    if(seed===8)deposits.push([44,84,6,0,0,'gem'],[31,64,7,33,64,'gold'])
    if(seed===9)deposits.push([7,71,6,0,0,'gem'],[42,94,7,44,94,'gold'])
    if(seed===10)deposits.push([31,78,6,0,0,'gem'],[42,83,7,44,83,'gold'])
    return [...deposits,...deposits.map(([x,y,n,u,v,t])=>[FOUR_PORTS-1-x,y,n,FOUR_PORTS-1-u,v,t,-1])]
  }
  const start=[[6,72,9,9,73,'gold'],[24,86,7,22,86,'gold']]
  const middle=[[43,44,6,0,0,'gem']]
  if(seed===5)return [...start,...middle,[34,61,6,0,0,'gem'],[56,63,7,54,63,'gold'],[50,84,8,53,84,'gold']]
  if(seed===6)return [...start,...middle,[63,59,6,0,0,'gem'],[37,62,7,39,62,'gold'],[50,84,8,53,84,'gold']]
  return [...start,...middle,[27,54,6,0,0,'gem'],[33,63,7,35,64,'gold'],[50,84,8,53,84,'gold']]
}

export function createOrePillars(seed=1){
  const N=sizeFor(seed)
  return fieldsFor(seed).flatMap(([,,,u,v,kind],i)=>kind!=='gold'?[]:[
    {x:u+.5,y:v+.5,kind,field:i*2}, {x:N-u-.5,y:N-v-.5,kind,field:i*2+1}
  ])
}

export function createOreFields(seed=1) {
  const N=sizeFor(seed)
  const ores = []
  const points = [[0,0],[-1,0],[1,0],[0,-1],[0,1],[1,1],[-1,-1],[-2,1],[2,-1]]
  for (const [i,[cx,cy,n,,,kind,dir=1]] of fieldsFor(seed).entries()) {
    for (const [dx, dy] of points.slice(0, n)) {
      const x = cx + dx*dir + .5, y = cy + dy + .5
      ores.push({x,y,amount:1800,kind,field:i*2}, {x:N-x,y:N-y,amount:1800,kind,field:i*2+1})
    }
  }
  return ores
}
