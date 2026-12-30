import {portrait as unitPortrait} from './portraits.js'
import {nextReply} from './comms.js'
import {createCombatMixer} from './combat-sound.js'
import {lines} from './lines.js'
let context,sfx,combat,music,voice,track,active=false,transmission
const samples={},played={},recent={}
export const edgeSpeedRange={min:1.5,max:3.5,step:.1,initial:2.5}
export const settings={music:26,effects:62,voice:78,mute:false,speed:1.5,bars:false,damageNumbers:false,edge:true,edgeSpeed:edgeSpeedRange.initial,
  touchSpeed:1,touchInertia:1,weather:'auto'}
try {
  const saved=JSON.parse(localStorage.getItem('rift.preferences'))
  Object.assign(settings,saved)
  if(!saved?.speedV9){
    if(!saved?.speed||saved.speed===1)settings.speed=1.5
    if(saved?.edgeSpeed===1.5)settings.edgeSpeed=edgeSpeedRange.initial
  }
  if(![.75,1,1.5,2].includes(settings.speed))settings.speed=1.5
  // Older builds saved edge:false on every unrelated settings change.
  if(!saved?.edgeScrollV2)settings.edge=true
  if(!Number.isFinite(settings.edgeSpeed)||settings.edgeSpeed<edgeSpeedRange.min||settings.edgeSpeed>edgeSpeedRange.max)
    settings.edgeSpeed=edgeSpeedRange.initial
  if(!Number.isFinite(settings.touchSpeed)||settings.touchSpeed<.5||settings.touchSpeed>2.5)settings.touchSpeed=1
  if(!Number.isFinite(settings.touchInertia)||settings.touchInertia<0||settings.touchInertia>2)settings.touchInertia=1
} catch {}
function mix(){
  if(!context)return
  if(settings.mute||!settings.effects||document.hidden)stopCombat()
  const volume=m=>settings.mute||document.hidden ? 0 : m/100
  const duck=transmission&&settings.voice>0
  sfx.gain.setTargetAtTime(volume(settings.effects)*(duck?.44:.73),context.currentTime,.035)
  music.gain.setTargetAtTime(active?volume(settings.music)*(duck?.34:.61):0,context.currentTime,.12)
  voice.gain.setTargetAtTime(volume(settings.voice)*.93,context.currentTime,.02)
}
export function updateAudio(){
  try {localStorage.setItem('rift.preferences',JSON.stringify({...settings,speedV9:true,edgeScrollV2:true}))} catch {}
  mix()
  if(active)queueMusic()
}
let loadingMusic=false
function queueMusic(){
  if(!context||samples.battle||loadingMusic||!settings.music||settings.mute)return
  loadingMusic=true
  fetch('assets/battle.wav',{priority:'low'}).then(r=>r.arrayBuffer()).then(data=>context.decodeAudioData(data))
    .then(buffer=>{samples.battle=buffer;musicOn(active)}).catch(()=>{}).finally(()=>{loadingMusic=false})
}
export function musicOn(enabled){
  active=enabled
  if(active&&!samples.battle)setTimeout(()=>{if(active)queueMusic()},1500)
  if(!enabled)stopWind()
  if(!enabled||!samples.battle){
    if(track){track.stop();track=null}
  }else if(!track){
    track=context.createBufferSource()
    track.buffer=samples.battle
    track.loop=true
    track.connect(music)
    track.start()
  }
  mix()
}
export function unlock(){
  if(!context){
    const AC=window.AudioContext||window.webkitAudioContext
    if(!AC)return
    context=new AC()
    sfx=context.createGain()
    combat=createCombatMixer(context,sfx,{mobile:!!window.matchMedia?.('(pointer:coarse)').matches})
    if(!settings.mute&&settings.effects)combat.warm()
    voice=context.createGain()
    music=context.createGain()
    const master=context.createDynamicsCompressor()
    master.threshold.value=-8
    master.ratio.value=5
    master.connect(context.destination)
    sfx.connect(master);music.connect(master)
    const filter=context.createBiquadFilter()
    filter.type='highpass';filter.frequency.value=215
    voice.connect(filter);filter.connect(master)
    mix()
    for(const key of ['ops',...Object.keys(effects)]){
      const dir=['blast','battle'].includes(key)?'assets/':'assets/audio/'
      fetch(dir+key+'.wav',{priority:'low'}).then(r=>r.arrayBuffer()).then(b=>context.decodeAudioData(b)).then(sample=>{
        samples[key]=sample
        if(transmission?.role===key)playLine(transmission)
      }).catch(()=>{})
    }
  }
  if(context.state!=='running')context.resume().catch(()=>{})
}

// Lower priority acknowledgements yield to orders, then battle alerts.
let pendingOrder
export function stopRadio(){
  clearTimeout(pendingOrder)
  if(!transmission)return
  clearTimeout(transmission.timer)
  const {source,gain}=transmission
  if(source){
    gain.gain.setTargetAtTime(0,context.currentTime,.008)
    source.stop(context.currentTime+.04)
  }
  transmission=null
  document.getElementById('radio').hidden=true
  mix()
}
function playLine(msg){
  if(!samples[msg.role]||msg.source||performance.now()-msg.at>(msg.unit?1250:700))return
  const source=context.createBufferSource()
  source.buffer=samples[msg.role]
  source.playbackRate.value=msg.speed
  const gain=msg.gain=context.createGain()
  source.connect(gain);gain.connect(voice)
  source.start(0,msg.start,msg.duration)
  document.getElementById('radio').dataset.voiced='true'
  msg.source=source
  clearTimeout(msg.timer)
  msg.timer=setTimeout(stopRadio,1000*msg.duration/msg.speed+240)
}
// Load only the selected speakers, with bounded audio memory on mobile.
const loading=new Map(),cache=[]
export function warmRole(faction,type){return loadRole(faction+type)}
function loadRole(role){
  if(!context||!role||samples[role]||settings.mute||!settings.voice)return
  if(loading.has(role))return loading.get(role)
  const get=fetch('assets/radio/'+role+'.mp3',{priority:'high'}).then(r=>{
    if(!r.ok)throw Error('voice unavailable')
    return r.arrayBuffer()
  }).then(b=>context.decodeAudioData(b)).then(buffer=>{
    if(cache.length>=10)delete samples[cache.shift()]
    samples[role]=buffer;cache.push(role)
    if(transmission?.role===role)playLine(transmission)
  }).catch(()=>{}).finally(()=>loading.delete(role))
  loading.set(role,get)
  return get
}
export function respond(faction,type,title,action='select',arrival=false){
  if(document.hidden||transmission?.priority>=2)return
  if(arrival&&transmission)return
  clearTimeout(pendingOrder)
  const now=performance.now(),age=now-(transmission?.at||0)
  // Prevent rapid target changes from stacking several unfinished responses.
  if(transmission?.unit&&age<270){
    pendingOrder=setTimeout(()=>respond(faction,type,title,action),280-age)
    return
  }
  const cue=nextReply(faction,type,action)
  if(!cue)return
  loadRole(cue.role)
  radio(cue.key,arrival?0:1,{title,type,faction,phrase:[cue.role,...cue.timing,cue.text],action})
}
export function radio(keys,priority=0,unit=null){
  const now=performance.now()
  if(document.hidden)return
  if(!unit&&transmission){
    // A move right after selecting a unit should not cut off its callsign.
    const age=now-transmission.at
    if(transmission.priority>=priority||transmission.unit&&priority===1&&age<700)return
  }
  const choices=unit?[keys]:(Array.isArray(keys)?keys:[keys]).filter(k=>lines[k]&&now-(recent[k]??-Infinity)>(priority>=3?0:priority===1?2300:9000))
  if(!choices.length)return
  const key=choices[Math.floor(Math.random()*choices.length)]
  const [role,start,duration,subtitle]=unit?.phrase||lines[key],field=role==='field'||role==='soviet'
  stopRadio()
  recent[key]=now
  const el=document.getElementById('radio')
  el.querySelector('strong').textContent=unit?.title||(field?'前线队长':'指挥中心')
  el.dataset.action=unit?.action||'alert'
  el.dataset.voiced='false'
  el.querySelector('span').textContent=subtitle
  const portrait=el.querySelector('.portrait')
  portrait.innerHTML=unit?unitPortrait(unit.type,unit.faction):''
  portrait.style.setProperty('--cx',field?'66.66667%':'33.33333%')
  portrait.style.setProperty('--cy','100%')
  el.hidden=false
  const msg=transmission={role,start,duration,at:now,priority,unit:!!unit,title:unit?.title,speed:unit?1:.985}
  msg.timer=setTimeout(stopRadio,1000*duration/msg.speed+300)
  mix()
  if(settings.voice>0)sound('radio')
  playLine(msg)
}

// Gain, pitch, minimum interval. A common gate per sound avoids clipping in volleys.
const effects={
  blast:[.71,.93,.135],
  deploy:[.86,1,.5],diesel:[.52,1,2.6],radio:[.26,1.18,.65],flyby:[.98,1,1.8]
}
// Long support effects can contain more than 100k samples at device rate.
// Keep their envelopes at 24 kHz and reuse them across battles.
const sweeps={
  pulse:[2.55,380,38,.34,.16],impact:[1.48,130,24,.51,.78],
  horn:[.66,146,143,.22,.016],armed:[.7,380,730,.17,0]
}
function sweepBuffer(key){
  const [seconds,from,to,amp,hiss]=sweeps[key],rate=24000
  const size=Math.round(rate*seconds)
  const buffer=context.createBuffer(1,size,rate),channel=buffer.getChannelData(0)
  let phase=0,smooth=0
  for(let i=0;i<size;i++){
    const u=i/size,sec=u*seconds,v=Math.exp(-6*u)
    phase+=(to+(from-to)*v)*2*Math.PI/rate
    smooth+=(Math.random()*2-1-smooth)*(key==='impact'?.18:.42)
    const tone=Math.sin(phase)+.32*Math.sin(2.01*phase)+.18*Math.cos(3*phase)
    const flutter=key==='pulse'?.7+.3*Math.cos(26*sec):1
    const tail=key==='horn'?Math.min(1,4*(1-u)):Math.exp(-4.7*u)
    channel[i]=(tone*amp*flutter+hiss*smooth)*tail*Math.min(1,sec*(key==='horn'?24:180))
  }
  return buffer
}
export function stopCombat(){
  combat?.stop()
  stopWind()
}
export function combatSound(cue,pan=0,distance=0,speed=settings.speed){
  if(!combat||settings.mute||!settings.effects||document.hidden||context.state!=='running')return false
  return combat.play(cue,pan,distance,speed)
}
export function sound(key='click',pan=0){
  if(key==='heavy'||key==='fire'||key==='rocket'||key==='arc'||key==='flame'||key==='laser'||key==='sonar')
    return combatSound(key==='fire'?'rifle':key,pan)
  if(!context||settings.mute||!settings.effects||document.hidden)return
  const t=context.currentTime,fx=effects[key]
  const interval=fx?.[2]??(key==='impact'?.35:sweeps[key]?.12:.05)
  if(t-(played[key]??-10)<interval)return
  if(fx&&!samples[key])return
  played[key]=t
  const gain=context.createGain()
  if((pan||key==='flyby')&&context.createStereoPanner){
    const stereo=context.createStereoPanner()
    stereo.pan.value=key==='flyby'?-.9:Math.min(.85,Math.max(-.85,pan))
    if(key==='flyby')stereo.pan.linearRampToValueAtTime(.95,t+2.65)
    gain.connect(stereo);stereo.connect(sfx)
  }else gain.connect(sfx)
  if(fx){
    const source=context.createBufferSource()
    source.buffer=samples[key]
    source.playbackRate.value=fx[1]*(.91+Math.random()*.18)
    gain.gain.value=fx[0]
    source.connect(gain)
    source.start()
    return
  }
  if(sweeps[key]){
    if(!samples[key])samples[key]=sweepBuffer(key)
    const src=context.createBufferSource()
    src.buffer=samples[key];src.connect(gain);src.start()
    if(key==='impact')sound('blast',pan)
    return
  }
  const [a,b,len]=({click:[1170,185,.04],ready:[525,1410,.22],order:[780,1350,.1],warn:[290,140,.19],select:[630,450,.09],money:[1450,1710,.082],siren:[455,943,.49]})[key]||[440,550,.07]
  const osc=context.createOscillator()
  osc.type='triangle'
  osc.frequency.setValueAtTime(a,t)
  osc.frequency.exponentialRampToValueAtTime(b,t+len)
  gain.gain.setValueAtTime(.0001,t)
  gain.gain.linearRampToValueAtTime(key==='siren'?.42:.29,t+.005)
  gain.gain.exponentialRampToValueAtTime(.0001,t+len)
  osc.connect(gain)
  osc.start(t)
  osc.stop(t+len)
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopRadio();mix()})
window.addEventListener('pointerdown',unlock,{capture:true})
window.addEventListener('keydown',unlock,{capture:true})

// Load mission assets on demand. Stale fetches must never start playback
// in a different chapter or after closing the campaign.
const sceneSamples=new Map()
let sceneToken=0
const sceneSources=new Set()
function cueSample(key){
  if(!sceneSamples.has(key))sceneSamples.set(key,fetch('assets/story/'+key+'.wav')
    .then(r=>r.arrayBuffer()).then(b=>context.decodeAudioData(b))
    .catch(()=>{sceneSamples.delete(key);return null}))
  return sceneSamples.get(key)
}
export function stopStory(){
  sceneToken++
  for(const {src,gain} of sceneSources){
    gain.gain.setTargetAtTime(0,context.currentTime,.045)
    src.stop(context.currentTime+.2)
  }
  sceneSources.clear()
}
export function storySound(weather,line=null,inPlay=false){
  stopStory()
  if(!context)return
  const token=sceneToken
  async function start(key,bus,level,loop=false){
    const buffer=await cueSample(key)
    if(!buffer||token!==sceneToken)return
    const src=context.createBufferSource(),gain=context.createGain()
    src.buffer=buffer
    src.loop=loop
    gain.gain.value=0
    gain.gain.setTargetAtTime(level,context.currentTime,loop?.4:.03)
    src.connect(gain);gain.connect(bus)
    const entry={src,gain}
    sceneSources.add(entry)
    src.onended=()=>{sceneSources.delete(entry);gain.disconnect()}
    src.start()
  }
  start('front'+weather,sfx,inPlay?.5:1.05,true)
  if(line!=null)start('west'+line,voice,.91)
}

// One low-level, band-limited wind bed, generated once on demand. Automating
// the tail to silence also covers paused campaigns where no frames arrive.
let breeze,airBuffer,windNext=0
function stopWind(){
  if(!breeze)return
  breeze.gain.gain.setTargetAtTime(0,context.currentTime,.04)
  breeze.source.stop(context.currentTime+.2)
  breeze=null;windNext=0
}
export function windSound(w){
  if(!active||!context||context.state!=='running'||settings.mute||!settings.effects||document.hidden||w.lean||w.squall<.07){
    if(breeze)stopWind()
    return
  }
  const time=context.currentTime
  if(time<windNext)return
  windNext=time+.16
  if(!breeze){
    if(!airBuffer){
      airBuffer=context.createBuffer(1,48000,16000)
      const samples=airBuffer.getChannelData(0)
      let a=0,b=0
      for(let i=0;i<samples.length;i++){
        const x=Math.random()*2-1
        a+=.11*(x-a);b+=.036*(a-b)
        samples[i]=(a-b+.19*x)*Math.min(1,i/250,(47999-i)/250)
      }
    }
    const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain()
    source.buffer=airBuffer;source.loop=true;source.connect(filter);filter.connect(gain);gain.connect(sfx)
    filter.type='lowpass';gain.gain.value=0;source.start()
    breeze={source,filter,gain}
  }
  const {source,filter,gain}=breeze
  source.playbackRate.setTargetAtTime(.81+w.wind*.25,time,.24)
  filter.frequency.setTargetAtTime(480+3700*w.wet+350*w.wind,time,.21)
  gain.gain.cancelScheduledValues(time)
  gain.gain.setTargetAtTime(w.squall*(.066+.06*w.wind),time,.16)
  gain.gain.setTargetAtTime(0,time+.26,.11)
}
