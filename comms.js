import {calls,recordings} from './callbook.js'

// Each speaker has independent shuffle bags for selection, travel, combat and work.
const bags=new Map()
export function nextReply(faction,type,action='select',random=Math.random){
  const role=faction+type,words=calls[role]?.[action]
  if(!words)return null
  const key=role+'/'+action,slots=recordings[role]?.[action]
  let state=bags.get(key)
  if(!state){state={left:[],last:-1};bags.set(key,state)}
  if(!state.left.length){
    const all=words.map((_,i)=>i),voiced=all.filter(i=>slots?.[i])
    const pool=state.left=voiced.length>=2?voiced:all
    for(let i=pool.length-1;i>0;i--){
      const j=Math.floor(random()*(i+1))
      ;[pool[i],pool[j]]=[pool[j],pool[i]]
    }
    if(pool[pool.length-1]===state.last)pool.unshift(pool.pop())
  }
  const i=state.last=state.left.pop()
  return {key:key+'/'+i,role:slots?.[i]?role:null,text:words[i],timing:slots?.[i]||[0,1.32]}
}
