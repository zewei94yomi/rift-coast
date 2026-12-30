import {saveSimulation,resumeSimulation} from './sim.js'
import {RULES_VERSION} from './version.js'

// The same github.io origin can host other builds. Separate their slots.
const name='rift-coast/save/'+new URL('.',import.meta.url).pathname
let openDB
function database(){
  if(!openDB)openDB=new Promise((resolve,reject)=>{
    const request=indexedDB.open(name,1)
    request.onupgradeneeded=()=>{
      request.result.createObjectStore('states')
      request.result.createObjectStore('index')
    }
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>resolve(request.result)
  }).catch(e=>{openDB=null;throw e})
  return openDB
}
async function read(table,key){
  const db=await database()
  return new Promise((ok,fail)=>{
    const store=db.transaction(table).objectStore(table)
    const r=key?store.get(key):store.getAll()
    r.onsuccess=()=>ok(r.result)
    r.onerror=()=>fail(r.error)
  })
}
export async function slots(){
  return (await read('index')).sort((a,b)=>b.at-a.at)
}
export async function loadSlot(slot){
  const data=await read('states',slot)
  if(!data||data.version!==RULES_VERSION)throw Error('旧版存档不能在当前版本继续')
  const game=resumeSimulation(data)
  const {view}=data
  if(!view||view.known.length!==game.size*6*Math.ceil(game.size*6/32))throw Error('存档视野不完整')
  return {game,view}
}
export function restoreView(b,v){
  const w=b.world
  w.cam=v.cam;w.zoom=v.zoom
  w.fog.known.set(v.known)
  w.fog.ores=v.ores
  w.fog.tick=undefined;w.fog.lit=null
  w.fog.update(b.g)
  b.groups=v.groups;b.selected=new Set(v.selected)
  b.lastEvent=v.lastEvent
  if(b.tabs.includes(v.tab))b.catalog(v.tab)
  b.orders()
}
export async function saveSlot(b,slot){
  const db=await database()
  if(!b.world?.fog||b.send||b.over||b.g.winner!=null)return false
  const {g,world:w}=b
  const version=RULES_VERSION
  const meta={version,slot,at:Date.now(),time:g.time,chapter:g.mission?.id,stage:g.mission?.stage,
    seed:g.seed,objective:g.mission?.objective||'',difficulty:g.mission?.difficulty}
  const snapshot={...saveSimulation(g),version,view:{cam:w.cam,zoom:w.zoom,known:w.fog.known,
    ores:w.fog.ores,groups:b.groups,selected:[...b.selected],tab:b.tab,lastEvent:b.lastEvent}}
  return new Promise((ok,fail)=>{
    const tx=db.transaction(['index','states'],'readwrite')
    tx.oncomplete=()=>ok(true)
    tx.onabort=()=>fail(tx.error||Error('存档中断'))
    try{
      tx.objectStore('states').put(snapshot,slot)
      tx.objectStore('index').put(meta,slot)
    }catch(error){tx.abort();fail(error)}
  })
}
export function autoSlot(b){
  return b.g.mission?'campaign':'solo'
}
export function checkpoint(b,notify,force=false){
  if(!b||b.send||b.over||b.g.winner!=null||b.saveFailed&&!force)return
  const g=b.g,m=g.mission
  const stage=m?[m.id,m.stage,m.route,m.watchRoute,!!m.replyBy].join('/'):''
  const changed=m&&stage!==b.savedStage
  if(!force&&!changed&&g.time<(b.savedAt??-18)+25)return
  b.savedAt=g.time
  b.savedStage=stage
  // Do not overwrite the last radio decision with a subsequent routine save.
  const key=changed&&m.replyBy?'wire':autoSlot(b)
  saveSlot(b,key).then(ok=>{if(ok)b.saveFailed=false}).catch(()=>{
    if(!b.saveFailed)notify('自动存档不可用，请检查浏览器存储权限和空间')
    b.saveFailed=true
  })
}
