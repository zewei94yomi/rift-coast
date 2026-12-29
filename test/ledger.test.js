import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {dispatches,isWatch,latest,roll,trace,homecoming} from '../public/ledger.js'
import {watches} from '../public/last-watch.js'
import {missionPlans} from '../public/missions.js'

const ids=Object.keys(missionPlans).sort((a,b)=>missionPlans[a].seed-missionPlans[b].seed)
test('All 16 operations have distinct turning points, field reports and diverging scenes',()=>{
  assert.equal(ids.length,16)
  assert.deepEqual(new Set(ids),new Set(Object.keys(dispatches)))
  const lines=new Set()
  for(const id of ids){
    const d=dispatches[id]
    for(const text of [d.heading,d.voice,d.after,d.clear,d.missing,...d.echo||[]]){
      assert.ok(text&&text.length>=4&&!lines.has(text),id+' '+text)
      lines.add(text)
    }
    assert.equal(watches[id].dispatches.length,4)
    if(!['rhine','berlin'].includes(id)){
      assert.equal(d.echo.length,2)
      assert.notEqual(trace(id,{[id]:{rescued:6,watchRoute:0}}),trace(id,{[id]:{rescued:4,watchRoute:1}}))
    }
    assert.equal(trace(id,{}),'')
    assert.equal(trace(id,{[id]:{time:10,paths:3,medal:true}}),'')
  }
})

test('Old and malformed records cannot change the communications roll or invent a flashback',()=>{
  for(const r of [null,{},true,{rescued:-1,watchRoute:1},{rescued:5.25,watchRoute:0},{rescued:52,watchRoute:1},{rescued:0,watchRoute:2}]){
    assert.equal(isWatch(r),false)
    assert.deepEqual(latest(r),{})
  }
  const history={a:{watchRoute:1,rescued:3},b:{watchRoute:0,rescued:0},c:{time:133},d:{watchRoute:0,rescued:6}}
  assert.deepEqual(roll(['a','b','c','d'],history),{rescued:9,missing:9,count:3})
})

for(const [key,list] of [['west',ids.slice(0,8)],['east',ids.slice(8)]])test(key+' finale carries personal losses and counts only the local front',()=>{
  assert.ok(existsSync(new URL('../public/assets/story/'+key+'11.webp',import.meta.url)))
  const records=Object.fromEntries(ids.map(id=>[id,{watchRoute:0,rescued:6}]))
  const safe=homecoming(key,list,records)
  assert.match(safe[1][2],/48 人归队/)
  records[list[6]]={watchRoute:1,rescued:3}
  const losses=homecoming(key,list,records)
  assert.match(losses[1][2],/45 人归队。仍有 3 人下落不明/)
  assert.notEqual(losses[0][2],safe[0][2])
  assert.notEqual(losses[3][2],safe[3][2])
})

