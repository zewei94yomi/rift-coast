import {storySound,stopStory,sound} from './audio.js'

export const plate=(side,index)=>({url:'assets/story/'+side+'11.webp',col:index%2,row:index>>1})
export const still=({url,col,row})=>`<div class="scene-art${url.includes('10.')||url.includes('11.')?' widescreen':''}" aria-hidden="true" style="--scene:url(${url});--col:${col};--row:${row}"><div></div></div>`

// A reel pauses simulation. We only read local illustrations. No late image
// or sound callbacks can advance a scene after the player dismissed it.
export function playReel(show,finishAction,{frames,weather,slate,title,closing=false}){
  show('cinema','',`<section id="reel" class="${closing?'closing':'opening'}">
    <div class="stills">${[...new Map(frames.map(f=>[still(f.photo),f.photo])).keys()].join('')}</div>
    <canvas aria-hidden="true"></canvas><div class="shade"></div>
    <div class="slate"><small>${slate}</small><h1>${title}</h1></div>
    <div class="subtitles"><small></small><div aria-live="polite"></div></div>
    <div class="film-controls"><button id="previousFrame">上一幕</button><button id="holdCinema">暂停</button><button id="nextFrame">下一幕</button><button id="skipCinema">${closing?'战报':'进入战场'}　›</button></div>
    <div class="reel-bar">${'<i></i>'.repeat(frames.length)}</div>
  </section>`,true,'')
  const reel=document.getElementById('reel'),canvas=reel.querySelector('canvas'),ctx=canvas.getContext('2d')
  const shots=[...reel.querySelectorAll('.scene-art')],plates=[...new Set(frames.map(f=>still(f.photo)))]
  const rail=[...reel.querySelectorAll('.reel-bar i')],caption=reel.querySelector('.subtitles')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
  const hold=reel.querySelector('#holdCinema'),previous=reel.querySelector('#previousFrame')
  let elapsed=0,frame=0,prev=performance.now(),stop=false,paused=false,ticket
  const controller=new AbortController()
  const on=(el,k,listener)=>el.addEventListener(k,listener,{capture:true,signal:controller.signal})
  const finish=()=>{
    if(stop)return
    stop=true;cancelAnimationFrame(ticket);controller.abort();stopStory()
    finishAction()
  }
  const duration=()=>Math.max(3600,frames[frame].text.length*168)
  function cut(){
    if(frame>=frames.length)return finish()
    const shot=frames[frame]
    previous.disabled=frame===0
    const ix=plates.indexOf(still(shot.photo))
    shots.forEach((p,i)=>p.classList.toggle('current',i===ix))
    reel.dataset.effect=shot.effect||'field'
    caption.firstElementChild.textContent=shot.label
    caption.lastElementChild.textContent=shot.text
    if(!reduced)caption.animate([{opacity:0},{opacity:1}],{duration:360})
    reel.dataset.frame=frame
    if(!paused&&shot.cue)sound(shot.cue,frame===1?.32:-.14)
    for(const [i,part] of rail.entries())part.style.setProperty('--pct',i<frame?'100%':'0%')
    elapsed=0
  }
  function tick(at){
    if(!reel.isConnected||stop){controller.abort();return}
    if(!paused&&!document.hidden){
      elapsed+=Math.max(0,Math.min(100,at-prev))
      if(elapsed>=duration()){frame++;cut();if(stop)return}
      rail[frame].style.setProperty('--pct',100*elapsed/duration()+'%')
      if(!reduced){
        const w=reel.clientWidth,h=reel.clientHeight
        if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
        ctx.clearRect(0,0,w,h)
        const memory=frames[frame].effect==='memory'
        const snow=!memory&&weather===2,rain=!memory&&weather===3
        for(let i=0;i<(memory?30:95);i++){
          const speed=.25+(i%7)/6,drift=(frame*4+elapsed/1000)*speed
          const x=((i*153.31+drift*(rain?-38:27))%w+w)%w,y=((i*39.47+drift*(rain?270:snow?48:-28))%h+h)%h
          ctx.fillStyle=rain?'#badae733':snow?'#edf9ff9c':'#ffbd6b97'
          ctx.fillRect(x,y,speed*1.5,rain?11:speed*1.6)
        }
      }
    }
    prev=at;ticket=requestAnimationFrame(tick)
  }
  function toggle(){
    paused=!paused;hold.textContent=paused?'继续':'暂停'
    if(paused)stopStory();else if(!closing)storySound(weather)
  }
  on(hold,'click',toggle)
  on(previous,'click',()=>{frame=Math.max(0,frame-1);cut()})
  on(reel.querySelector('#nextFrame'),'click',()=>{frame++;cut()})
  on(reel.querySelector('#skipCinema'),'click',finish)
  on(window,'keydown',e=>{
    if(!['Escape','Enter','Space','ArrowRight','ArrowLeft'].includes(e.code))return
    e.stopImmediatePropagation();e.preventDefault()
    if(e.repeat)return
    if(e.code==='Space')toggle()
    else if(e.code==='ArrowRight'){frame++;cut()}
    else if(e.code==='ArrowLeft'){frame=Math.max(0,frame-1);cut()}
    else finish()
  })
  if(!closing)storySound(weather)
  cut()
  ticket=requestAnimationFrame(tick)
}

