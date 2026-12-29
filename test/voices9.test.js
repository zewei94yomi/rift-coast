import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {calls,recordings} from '../public/callbook.js'
import {nextReply} from '../public/comms.js'

test('English unit radio stays in character on every channel even when only captions are available',()=>{
  const audio=readFileSync(new URL('../public/audio.js',import.meta.url),'utf8')
  assert.doesNotMatch(audio,/respond\.js|'ops','field'|\bspeechSynthesis\b/)
  assert.ok(Object.keys(recordings).length>0)
  for(const [role,script] of Object.entries(calls)){
    for(const [action,lines] of Object.entries(script)){
      for(const line of lines)assert.match(line,/^[A-Za-z][A-Za-z ,.?!'’-]*$/)
      for (let j=0;j<12;j++){
        const cue=nextReply(role.slice(0,6),role.slice(6),action)
        assert.ok(lines.includes(cue.text))
        assert.equal(cue.role,recordings[role]?.[action]?.[lines.indexOf(cue.text)]?role:null)
      }
    }
  }
})
