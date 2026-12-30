import test from 'node:test'
import assert from 'node:assert/strict'
import {skyAt} from '../public/weather.js'
import {BATTLEFIELDS} from '../public/map.js'
import {Imprints} from '../public/imprints.js'
import {planRound} from '../public/engagement.js'

const land={size:12,map:Array(144).fill('grass')}
function shot(targetType='tank'){
  const event={id:77,kind:'shot',time:10,type:'tank',tx:4.5,ty:5.5,targetType}
  planRound(event,()=>false)
  return event
}
test('Skirmish maps stay sunlit for every weather preference, even when loading a late snapshot',()=>{
  for(let seed=1;seed<=BATTLEFIELDS.length;seed++){
    for(const quality of ['auto','lite','day']){
      let peak=0
      for(let t=0;t<288;t++){
        const w=skyAt(seed,t,quality)
        assert.equal(w.night+w.sun,0)
        assert.equal(w.dawn,false)
        peak=Math.max(peak,w.squall)
      }
      assert.equal(peak,quality==='day'?0:1)
      const late=skyAt(seed,288*25+156,quality,true,.4,false)
      assert.equal(late.night+late.sun,0)
    }
  }
  // The live match type takes precedence over the map for restored games.
  assert.equal(skyAt(107,156,'auto',false,1,false).night,0)
  assert.equal(skyAt(1,186,'auto',false,1,true).night,1)
})
test('Campaigns retain their full day cycle, deterministic weather and local seasons',()=>{
  for(let seed=101;seed<=116;seed++){
    const samples=Array.from({length:288},(_,t)=>skyAt(seed,t))
    assert.deepEqual(samples[99],skyAt(seed,99))
    for(const k of ['night','sun','squall']){
      assert.ok(samples.some(w=>w[k]>.94)&&samples.some(w=>!w[k]),seed+' '+k)
    }
    assert.ok(samples.every(w=>w.wind>=0&&w.wind<=1))
    assert.ok(samples.every(w=>!w.wet||!w.snow&&!w.arid))
  }
  assert.ok(skyAt(107,60).snow)
  assert.ok(skyAt(103,42).arid)
})
test('Reduced motion disables flashes, wind and movement without changing the match clock',()=>{
  assert.ok(skyAt(1,46).flash>0)
  assert.equal(skyAt(1,46,'auto',true).flash,0)
  assert.equal(skyAt(1,100,'lite').lean,true)
  for(const t of [0,45,99,156,204,220,370]){
    const calm=skyAt(107,t,'auto',true),day=skyAt(107,t,'day')
    assert.equal(calm.night,skyAt(107,t).night)
    assert.equal(calm.wind+calm.clock+day.night+day.sun+day.wet,0)
  }
})
test('Impact stamps use the target ground position and wait for the flight, including one-shot kills',()=>{
  const ink=new Imprints(true)
  const event=shot()
  ink.hit(event,land)
  const [pit]=ink.pits
  assert.deepEqual([pit.x,pit.y,pit.time],[-40,200,10+event.flight])
  const spy={save(){},restore(){},drawImage(){this.stamps++},stamps:0}
  const field={...land,scorch:[{}]}
  ink.draw(spy,10,field,()=>true,{},false)
  assert.equal(spy.stamps,0)
  ink.draw(spy,10.5,field,()=>true,{},false)
  assert.equal(spy.stamps,1)
  ink.hit({kind:'explosion',type:'tank',x:4.5,y:5.5,id:78,time:pit.time},land)
  assert.equal(ink.pits.length,1)
  ink.trim(135);assert.equal(ink.pits.length,1)
  ink.trim(271);assert.equal(ink.pits.length,0)
})
test('No airborne, bridge or water marks. Disconnected tracks never join across a teleport.',()=>{
  const ink=new Imprints(true)
  ink.hit(shot('fighter'),land)
  for(const tile of ['bridge','water','forest','pillar']){
    const field={size:12,map:land.map.map(()=>tile)}
    ink.hit(shot(),field)
    ink.travel({type:'tank',x:4.88,y:5},{x:4.25,y:5},11,field)
  }
  ink.travel({type:'tank',x:9,y:4},{x:1,y:2},12,land)
  assert.equal(ink.prints.length+ink.pits.length,0)
})
test('Track spacing is independent of snapshot frequency and capped for touch devices',()=>{
  function count(n){
    const ink=new Imprints(true),e={type:'tank',x:2,y:5}
    for(let i=1;i<=n;i++){
      const end={...e,x:2+i*6/n}
      ink.travel(end,e,i/n,land);e.x=end.x
    }
    return ink
  }
  const ink=count(20)
  assert.equal(ink.prints.length,count(120).prints.length)
  assert.ok(ink.prints.length>25)
  ink.trim(45);assert.ok(ink.prints.length>25)
  for(let i=0;i<1100;i++)ink.travel({type:'tank',x:4.7,y:5},{x:4,y:5},50,land)
  ink.trim(60);assert.equal(ink.prints.length,2600)
  ink.trim(135);assert.equal(ink.prints.length,0)
})
