// Short mono effects are baked once at phone-speaker bandwidth. No sample
// downloads, live noise oscillators or convolution per weapon. Each launch
// has a separate impact, positioned and timed by the match clock.
const hz=24000, tau=Math.PI*2
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))

// seconds, trim, minimum interval, priority. Reserve space for falling
// structures and aircraft even in a crowded field of automatic weapons.
const cues={
  tank:     [1.02,1.00,.078,2],
  heavy:    [1.36,1.05,.115,2],
  rocket:   [ .86, .84,.094,2],
  rifle:    [ .44, .54,.062,0],
  hit:      [ .34, .35,.086,0],
  shell:    [ .78, .74,.084,1],
  blast:    [1.12, .89,.095,1],
  wreck:    [1.42,1.00,.143,3],
  building: [1.22, .95,.19,3],
  collapse: [2.04,1.03,.22,3],
  flyby:    [1.60, .68,.90,3],
  drop:     [ .55, .68,.165,2],
  bomb:     [1.54,1.01,.14,3],
  water:    [1.16, .78,.13,1],
  intercept:[ .56, .63,.118,1],
  laser:    [ .31, .59,.108,1],
  tesla:    [ .59, .86,.100,2],
  arc:      [ .38, .71,.093,1],
  flame:    [ .57, .69,.183,1],
  sonar:    [ .81, .54,.255,1],
  chronoOut:[1.68, .98,.18,3],
  chronoIn: [1.94,1.04,.18,3],
  curtain:  [2.13,1.12,.25,3],
  deflect:  [ .49, .68,.102,2]
}

function bake(ctx,key){
  const frames=Math.round(cues[key][0]*hz)
  const buffer=ctx.createBuffer(1,frames,hz),out=buffer.getChannelData(0)
  let state=frames+643
  const rand=()=>(state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296
  // A difference of two low-pass poles isolates the requested band. Scale
  // by its white-noise variance so low rumbles retain the same energy.
  function noise(start,attack,decay,lo,hi,level){
    const i0=Math.round(hz*start),n=Math.min(frames-i0,Math.ceil(hz*(attack+decay*5)))
    const a=1-Math.exp(-tau*lo/hz),b=1-Math.exp(-tau*hi/hz)
    const variance=(a/(2-a)+b/(2-b)-2*a*b/(a+b-a*b))/3
    const ramp=1/Math.max(1,attack*hz),release=Math.exp(-1/(decay*hz))
    let gain=level/Math.sqrt(variance),slow=0,fast=0,air=0
    for(let i=0;i<n;i++){
      const x=rand()*2-1
      slow+=a*(x-slow)
      fast+=b*(x-fast)
      air+=b*(fast-slow-air)
      out[i0+i]+=air*gain*Math.min(1,i*ramp)
      if(i*ramp>=1)gain*=release
    }
  }
  // Inharmonic metal resonances, turbine whine and pressure transients.
  function ring(start,len,from,to,level,attack=.001,decay=.20){
    const offset=Math.round(hz*start),n=Math.min(frames-offset,Math.round(len*hz))
    const ramp=1/Math.max(1,attack*hz),release=Math.exp(-1/(len*hz*decay))
    let phase=0,step=tau*from/hz
    const drift=(to/from)**(1/(hz*len))
    for(let i=0;i<n;i++){
      out[offset+i]+=level*Math.sin(phase)*Math.min(1,i*ramp,(n-i)/100)
      phase+=step;step*=drift
      if(i*ramp>=1)level*=release
    }
  }
  function pressure(t,power,depth=1){
    noise(t,.0007,.012,570,8300,.53*power)
    noise(t,.002,.057*depth,126,1400,.44*power)
    ring(t,.058*depth,220/depth,62/depth,.45*power,.001,.47)
    ring(t+.006,.33*depth,97/depth,35/depth,.65*power,.004,.32)
    noise(t+.009,.017,.18*depth,35,181,.47*power)
    noise(t+.033,.025,.23*depth,160,749,.18*power)
  }
  function fragments(t,span,count,metal){
    for(let i=0;i<count;i++){
      const f=rand(),offset=t+span*f*f,vol=(1-f*.77)*(.12+.21*rand())
      const pitch=metal?653+2490*rand():124+640*rand()
      noise(offset,.0006,.005+.012*rand(),pitch*.58,pitch*3,vol)
      ring(offset,metal?.16:.056,pitch,pitch*(metal?.968:.79),vol*.73)
      if(metal)ring(offset,.12,pitch*1.62,pitch*1.58,vol*.36)
    }
  }
  switch(key){
    case 'tank':
    case 'heavy':{
      const siege=key==='heavy'
      pressure(0,1.1,siege?1.30:1)
      noise(.008,.007,.076,231,3180,.37)
      // Recoil stop, then a shorter breech clack under the open-air tail.
      for(const offset of [.084,siege?.31:.228]){
        noise(offset,.001,.024,176,2290,.26)
        ring(offset,.16,521,480,.14)
        ring(offset+.006,.14,1365,1328,.092)
      }
      if(siege)noise(.12,.044,.24,58,428,.28)
      break
    }
    case 'rocket':
      pressure(0,.55,.72)
      noise(.022,.034,.156,250,5800,.36)
      noise(.027,.057,.18,116,841,.43)
      ring(.018,.46,1530,435,.099,.05,.33)
      ring(.02,.51,523,183,.082,.05,.46)
      break
    case 'rifle':
      for(const t of [0,.093]){
        noise(t,.0004,.019,700,7500,.69)
        noise(t,.001,.032,153,1707,.49)
        ring(t,.094,302,149,.5)
        noise(t+.033,.004,.042,170,2146,.24)
      }
      break
    case 'hit':
      noise(0,.0004,.022,855,8450,.39)
      ring(.001,.093,4256,1905,.24)
      ring(.004,.128,2364,1817,.19)
      fragments(.008,.105,3,true)
      break
    case 'shell':
      pressure(0,.78,.84)
      noise(0,.001,.034,950,6594,.39)
      ring(.004,.32,659,615,.25)
      ring(.003,.195,1235,1241,.16)
      fragments(.016,.38,10,true)
      break
    case 'blast':
      pressure(0,1,.94)
      noise(.029,.008,.118,172,3907,.28)
      fragments(.034,.6,11,false)
      break
    case 'wreck':
      pressure(0,.92,1.06)
      noise(.046,.023,.24,114,1565,.34)
      pressure(.166,.66,.78)
      ring(.09,.48,462,211,.17,.02)
      fragments(.091,.96,23,true)
      break
    case 'building':
      pressure(0,.78,1.17)
      // Stress cracking in the frame, with a beam folding under load.
      ring(.045,.52,236,102,.25,.14,.68)
      ring(.051,.49,398,194,.105,.12,.41)
      noise(.039,.165,.19,179,970,.21)
      for(const t of [.022,.101,.178,.19,.251]){
        noise(t,.0008,.021,271,4803,.36)
        noise(t,.004,.033,80,515,.30)
      }
      fragments(.14,.59,17,false)
      break
    case 'collapse':
      pressure(0,.73,1.37)
      noise(.011,.07,.42,33,190,.48)
      noise(.037,.052,.39,94,819,.37)
      noise(.081,.065,.34,521,4298,.20)
      pressure(.188,.42,.76)
      pressure(.329,.32,1.07)
      fragments(.012,1.58,66,false)
      fragments(.31,1.43,19,true)
      break
    case 'flyby':
      noise(.01,.64,.253,70,318,.31)
      noise(.052,.61,.192,255,1605,.29)
      noise(.398,.29,.113,570,6700,.28)
      for(const f of [224,462,1091]){
        ring(.061,.636,f*1.13,f,.072,.56,.71)
        ring(.675,.734,f,f*.65,.073,.027,.31)
      }
      break
    case 'drop':
      ring(0,.546,1295,550,.137,.414,.94)
      ring(.012,.53,1683,687,.064,.42,.84)
      noise(.021,.48,.04,331,4151,.159)
      break
    case 'bomb':
      pressure(0,1.1,1.31)
      noise(.044,.012,.23,271,1940,.39)
      noise(.098,.047,.33,59,259,.34)
      fragments(.073,.97,21,false)
      break
    case 'water':
      pressure(0,.78,.92)
      noise(.013,.03,.145,353,7600,.29)
      noise(.149,.174,.199,1824,8726,.139)
      for(let n=0;n<19;n++){
        const pitch=170+650*rand()
        ring(.078+rand()*.7,.035,pitch,pitch*1.42,.045,.003,.32)
      }
      break
    case 'laser':
      // Capacitor snap, then two descending ion harmonics.
      noise(0,.001,.009,2270,8500,.46)
      ring(.001,.187,1392,174,.38,.002,.46)
      ring(.003,.232,2462,275,.16,.005,.28)
      ring(.007,.198,266,81,.36,.012,.36)
      noise(.025,.008,.072,225,1541,.19)
      break
    case 'tesla':
      ring(0,.38,179,49,.56,.003,.48)
      ring(.002,.24,708,113,.25,.002,.28)
      for(const t of [0,.026,.058,.115,.157]){
        noise(t,.0008,.022,542,9900,.46)
        ring(t,.085,1760-5500*t,405,.19)
      }
      noise(.042,.012,.133,134,845,.36)
      break
    case 'arc':
      for(const t of [0,.036,.082,.132]){
        const pitch=1380-5592*t
        noise(t,.0006,.018,784,9390,.36)
        ring(t,.094,pitch,pitch*.27,.28)
        ring(t,.072,pitch*3,pitch*.94,.11)
      }
      noise(.014,.016,.082,89,498,.42)
      break
    case 'flame':
      noise(0,.002,.021,350,3901,.33)
      noise(.018,.037,.155,82,482,.49)
      noise(.036,.06,.114,416,3087,.35)
      ring(.028,.22,181,67,.21,.021,.38)
      fragments(.015,.38,19,false)
      break
    case 'chronoOut':
      // Pressure falls away, then the rising charge shears off.
      noise(0,.21,.19,90,1240,.41)
      ring(0,.41,47,423,.41,.29,.5)
      ring(.014,.375,392,1596,.17,.26,.3)
      noise(.044,.23,.05,1390,6520,.26)
      pressure(.36,.56,1.03)
      ring(.365,.84,919,88,.21,.004,.17)
      noise(.391,.065,.29,315,3100,.13)
      break
    case 'chronoIn':
      // A bright collapsing glass transient, then the hull settles back.
      noise(0,.015,.17,298,4830,.29)
      ring(0,.47,1810,104,.21,.027,.53)
      ring(.021,.63,599,38,.35,.043,.48)
      pressure(.09,.74,1.24)
      for(const f of [.18,.26,.39,.48,.57]){
        const pitch=830+rand()*1830
        ring(f,.41,pitch,pitch*.64,.093,.008,.24)
        noise(f,.004,.012,640,8200,.24)
      }
      noise(.18,.11,.37,50,467,.27)
      break
    case 'deflect':
      noise(0,.001,.021,675,8920,.28)
      ring(.001,.25,2678,2480,.22)
      ring(.002,.37,847,809,.31)
      ring(.03,.25,561,217,.19)
      break
    case 'curtain':
      // Steel shutters close in staggered banks with a heavy induction thump.
      pressure(0,.86,1.3)
      ring(.004,.68,518,93,.26,.004,.38)
      noise(.012,.084,.27,450,2283,.19)
      for(const t of [.065,.147,.226]){
        noise(t,.001,.019,480,7020,.43)
        ring(t,.65,804,732,.16)
        ring(t,.83,359,322,.24)
        ring(t,.45,142,83,.39)
      }
      ring(.173,1.43,89,58,.37,.023,.41)
      noise(.27,.041,.41,71,344,.29)
      noise(.31,.088,.25,1600,6597,.09)
      break
    case 'sonar':
      noise(.002,.008,.094,130,1302,.29)
      ring(.007,.28,113,76,.42,.009)
      for(const t of [0,.273]){
        const level=t?.081:.265
        ring(t,.49,1294,1120,level,.006,.24)
        ring(t,.32,2335,1953,level*.31,.005,.21)
      }
      break
    case 'intercept':
      noise(.001,.002,.028,720,6300,.46)
      noise(.003,.009,.082,146,1857,.33)
      ring(.007,.111,271,129,.26)
      fragments(.019,.35,7,true)
      break
  }
  // Dispersed reflections and a DC blocker. Bake them into the same source
  // as the attack so sound-node counts do not multiply in a large exchange.
  let dc=0,reflected=0
  const echoes=key!=='drop'&&key!=='flyby'
  for(let i=0;i<frames;i++){
    if(echoes&&i>1717){
      reflected+=.35*(out[i-851]*.24-out[i-1717]*.18-reflected)
      out[i]+=reflected
    }
    dc+=.006*(out[i]-dc)
    const x=out[i]-dc
    out[i]=x/Math.sqrt(1+x*x)*Math.min(1,(frames-i)/720)
  }
  return buffer
}

export function createCombatMixer(ctx,output,{mobile=false}={}){
  const bank=new Map(),last=new Map(),playing=new Set()
  const limit=mobile?10:16
  const bus=ctx.createDynamicsCompressor()
  bus.threshold.value=-10
  bus.knee.value=9
  bus.ratio.value=5
  bus.attack.value=.003
  bus.release.value=.19
  bus.connect(output)
  const distant=ctx.createBiquadFilter()
  distant.type='lowpass';distant.frequency.value=3200
  distant.Q.value=-3
  distant.connect(bus)
  let state=7349
  const random=()=>(state=(Math.imul(state,16807)>>>0))/4294967296

  function sample(key){
    if(!bank.has(key))bank.set(key,bake(ctx,key))
    return bank.get(key)
  }
  function warm(){
    // Build one buffer per idle slice, in order of likely first use.
    const keys=Object.keys(cues)
    function next(){
      if(!keys.length)return
      if(globalThis.requestIdleCallback)requestIdleCallback(run,{timeout:500})
      else setTimeout(run,70)
    }
    function run(){
      sample(keys.shift())
      next()
    }
    next()
  }
  function play(key,pan=0,distance=0,speed=1,at=ctx.currentTime){
    if(!Object.hasOwn(cues,key)||distance>1.7)return false
    const [seconds,trim,gap,priority]=cues[key]
    if(at-(last.get(key)??-1)<gap)return false
    for(const item of playing)if(item.end<=at)playing.delete(item)
    if(playing.size>=limit-3+priority)return false
    last.set(key,at)
    const src=ctx.createBufferSource(),gain=ctx.createGain()
    src.buffer=sample(key)
    const travel=key==='flyby'||key==='drop'
    const rate=travel?clamp(speed,.75,key==='drop'?3.25:2):.932+.136*random()
    src.playbackRate.value=rate
    const level=trim*(.93+random()*.12)/(1+.59*distance*distance)
    gain.gain.value=level/Math.sqrt(1+playing.size*.13)
    src.connect(gain)
    const target=distance>.95?distant:bus
    const stereo=ctx.createStereoPanner?.()
    if(stereo){
      const left=clamp(pan,-.84,.84)
      if(key==='flyby'){
        stereo.pan.setValueAtTime(-.85,at)
        stereo.pan.linearRampToValueAtTime(left*.54,at+.68/rate)
        stereo.pan.linearRampToValueAtTime(.89,at+seconds/rate)
      }else stereo.pan.value=left
      gain.connect(stereo);stereo.connect(target)
    }else gain.connect(target)
    const item={src,gain,end:at+seconds/rate}
    playing.add(item)
    src.onended=()=>{
      playing.delete(item)
      src.disconnect();gain.disconnect();stereo?.disconnect()
    }
    src.start(at)
    return true
  }
  function stop(){
    const t=ctx.currentTime
    for(const {src,gain} of playing){
      gain.gain.setTargetAtTime(0,t,.007)
      src.stop(t+.035)
    }
    playing.clear()
    last.clear()
  }
  return {play,warm,stop}
}
