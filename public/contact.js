import {repairProblem,repairCost,DEFS,allied,defFor,maxHp,seats,acceptsTarget,blockingWall} from './sim.js'

const glyphs={
  attack:'<circle cx="16" cy="16" r="9"/><path d="M16 2v9m0 10v9M2 16h9m10 0h9"/>',
  siege:'<path d="M12 5H5v7m15-7h7v7M5 20v7h7m8 0h7v-7M11 11l10 10m-10 0 10-10"/>',
  antiAir:'<path d="M3 24l13-18 13 18-13-6zM16 17v10"/>',
  cover:'<path d="M5 13h22v14H5zM5 20h22m-11-7v7m-6 0v7m12-7v7M16 2v7m-4-4 4 4 4-4"/>',
  blocked:'<circle cx="16" cy="16" r="11"/><path d="M8 8l16 16"/>',
  repair:'<path d="M13 4h6v9h9v6h-9v9h-6v-9H4v-6h9z"/>',
  embark:'<path d="M16 2v19m-7-7 7 7 7-7M5 20v7h22v-7"/>',
  mine:'<path d="M3 12l6-7h14l6 7-13 15zM4 12h24m-12 15-5-15 5-7 5 7z"/>',
  friend:'<path d="M5 13V6h7m8 0h7v7M5 19v7h7m8 0h7v-7"/><circle cx="16" cy="16" r="2"/>',
  move:'<path d="M8 17l8-8 8 8m-16 7 8-8 8 8"/>'
}
const tints={attack:'#ff785d',siege:'#ffad59',antiAir:'#ff9770',cover:'#ffd175',blocked:'#e1e6df',repair:'#7dffc3',embark:'#8adfff',mine:'#ffd765',friend:'#7ddcff',move:'#9ff2ad'}
const cursors={}
for(const [k,shape] of Object.entries(glyphs)){
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" stroke-linejoin="round" stroke-linecap="round" fill="none"><g stroke="#071217" stroke-width="4">${shape}</g><g stroke="${tints[k]}" stroke-width="2">${shape}</g></svg>`
  cursors[k]='url("data:image/svg+xml,'+encodeURIComponent(svg)+'") 16 16, crosshair'
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
export function contextFor(b,p,touch){
  const w=b.world,g=b.g,who=b.player,units=b.selection,position=w.from(p)
  const maintaining=b.mode==='maintenance'
  const e=w.pick(p,touch,maintaining)
  if(!touch)b.hover=e?.id
  if(maintaining){
    if(!e)return ['repair','']
    const reason=repairProblem(g,who,e)
    if(reason)return ['blocked',reason]
    const name=defFor(g,e.owner,e.type).name
    if(e.repairing)return ['repair','停止维修 · '+name]
    return ['repair',(e.owner===who?'维修':'替队友维修')+' · '+name+'  $'+repairCost(g,e)+'/次']
  }
  const ctrl=b.ctrlHeld&&!touch,repair=units.some(u=>u.type==='engineer'),mine=units.some(u=>u.type==='harvester')
  if(e){
    const d=defFor(g,e.owner,e.type),friendly=allied(e.owner,who,g)
    if(!friendly||ctrl&&units.some(u=>u.id!==e.id)){
      // Use the simulation position, not the interpolated sprite. An unseen
      // section must never be disclosed by the cursor, even in a LAN game.
      const walls=!d.flying&&w.alive?.some(v=>v.type==='wall')
      const target=walls?w.alive.find(v=>v.id===e.id)??e:e
      let clear=false,barrier,breach=false,friendlyWall=false
      for(const u of units){
        if(u.id===e.id||!acceptsTarget(u,target,g))continue
        const wall=walls&&blockingWall(g,u,target)
        if(!wall||!w.alive?.some(v=>v.id===wall.id))clear=true
        else if(!barrier||!breach&&!DEFS[u.type].infantry){
          barrier={id:wall.id,source:u.id,target:e.id,x:wall.x,y:wall.y}
          friendlyWall=allied(wall.owner,who,g)
          breach=!DEFS[u.type].infantry
        }
        if(clear&&(!walls||barrier))break
      }
      if(barrier)return ['cover',(clear?'部分火力受阻':friendlyWall?'友方墙体挡射线':breach?'直射先击墙':'步兵需绕墙')+' · '+d.name,barrier]
      if(!clear)return ['blocked',e.type==='wall'&&units.some(u=>DEFS[u.type].infantry)?'步兵无法攻击围墙':'无法攻击 · '+d.name]
      return [d.flying?'antiAir':d.kind==='building'?'siege':'attack',friendly?'Ctrl + 右键 · 强攻'+(e.owner===who?'己方':'队友')+d.name:(d.flying?'拦截':d.kind==='building'?'攻坚':'攻击')+' · '+d.name]
    }
    if(repair&&d.kind==='building'&&e.hp<maxHp(g,e))return ['repair','抢修 · '+d.name]
    if(e.owner===who&&e.type==='transport'&&units.some(u=>seats(u.type)))return ['embark','登船']
    if(e.owner===who&&e.type==='refinery'&&mine)return ['mine','卸矿']
    return ['friend',(e.owner===who?'己方':'队友')+' · '+d.name]
  }
  const ob=w.groundTarget(p,touch)
  if(ob){
    const bridge=ob.type==='bridge'
    if(bridge&&repair&&!ctrl&&ob.hp<ob.maxHp)return ['repair','抢修断桥']
    if((ctrl||b.mode==='demolish')&&ob.hp)return ['siege',(bridge?'炸桥':'清障')+' · '+ob.hp+'/'+ob.maxHp]
    return [bridge&&ob.hp?'move':'blocked',bridge?(ob.hp?'桥面':'断桥'):'树林']
  }
  if((w?.fog?.ores??g.ores).some(o=>o.amount>0&&distance(o,position)<1.25)||b.pillars.some(o=>distance(o,position)<1.16))
    return ['mine',mine?'采集':'矿区']
  if(g.beacon&&!g.beacon.disabled&&distance(g.beacon,position)<1.4)return ['friend','中继站']
  return b.mode==='attackMove'?['attack','突击']:['move','']
}
export function contact(b,p,touch=false){
  const el=document.getElementById('contact'),w=b.world
  if(!p||!b.selected.size&&b.mode!=='maintenance'||b.place||b.mode&&!['attackMove','demolish','maintenance'].includes(b.mode)||b.drag&&!touch){
    if(!b.touchUntil||performance.now()>b.touchUntil||p){el.hidden=true;b.fireBarrier=null}
    if(w.canvas.style.cursor){w.canvas.style.cursor='';delete w.canvas.dataset.cursor}
    return
  }
  const [kind,text,barrier]=contextFor(b,p,touch)
  b.fireBarrier=barrier
  if(!touch&&(w.canvas.dataset.cursor!==kind||!w.canvas.style.cursor)){
    w.canvas.dataset.cursor=kind
    w.canvas.style.cursor=cursors[kind]
  }
  if(!text){el.hidden=true;return}
  const key=kind+text+touch
  if(el.dataset.key!==key){
    el.dataset.key=key
    el.innerHTML='<svg viewBox="0 0 32 32">'+glyphs[kind]+'</svg><span></span>'
    el.lastChild.textContent=text
    el.style.color=tints[kind]
  }
  el.hidden=false
  const width=el.offsetWidth
  const x=Math.max(3,Math.min(w.w-width-3,p.x-width/2))
  const above=p.y-(touch?73:50),below=p.y+(touch?44:26)
  let y=p.y<(touch?100:62)?below:above
  if(barrier){
    const at=w.to(barrier),height=el.offsetHeight
    if(at.x>=x-44*w.zoom&&at.x<=x+width+44*w.zoom&&at.y>=y-4*w.zoom&&at.y<=y+height+42*w.zoom){
      const other=y===above?below:above
      if(other>3&&other+height<w.h-42)y=other
    }
  }
  el.style.transform='translate('+Math.round(x)+'px,'+Math.round(y)+'px)'
  if(touch)b.touchUntil=performance.now()+780
}
