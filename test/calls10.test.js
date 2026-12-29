import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {DEFS} from '../public/sim.js'
import {calls,recordings} from '../public/callbook.js'
import {nextReply} from '../public/comms.js'

test('Unit dispatch covers all 49 roles, keeps action-specific lines and does not repeat at bag boundaries',()=>{
  const selected=new Set()
  for(const f of ['allies','soviet'])for(const [type,d] of Object.entries(DEFS)){
    if(d.kind!=='unit'||d.faction&&d.faction!==f)continue
    const key=f+type
    const role=calls[key]
    assert.ok(role,key)
    selected.add(key)
    assert.deepEqual([...new Set(Object.values(role).flat())].length,Object.keys(role).length*3)
    for(const action of ['select','move','attack',...('job' in role?['job']:[])]){
      assert.equal(role[action].length,3)
      const seen=[]
      for(let i=0;i<30;i++){
        const item=nextReply(f,type,action,()=>i%2?.97:0)
        assert.ok(role[action].includes(item.text))
        assert.notEqual(item.text,seen.at(-1))
        seen.push(item.text)
        assert.ok(item.role===null||item.role===key)
      }
      assert.ok(new Set(seen).size>=2)
    }
  }
  assert.equal(selected.size,49)
})
test('Individual WAV segments that are installed are non-silent, in range, and have their own roles',()=>{
  for(const [key,actions] of Object.entries(recordings)){
    const bytes=readFileSync(new URL('../public/assets/calls/'+key+'.wav',import.meta.url))
    assert.equal(bytes.readUInt32LE(28),48000)
    let end=0
    for(const [start,len] of Object.values(actions).flat().filter(Boolean).sort((a,b)=>a[0]-b[0])){
      assert.ok(start>=end&&len>.25&&len<3,key)
      end=start+len
      assert.ok(44+end*48000<=bytes.length+10,key)
      let peak=0
      for(let i=44+2*Math.round(start*24000);i<44+2*Math.floor(end*24000);i+=2)peak=Math.max(peak,Math.abs(bytes.readInt16LE(i)))
      assert.ok(peak>1250&&peak<32700,key)
    }
  }
})

