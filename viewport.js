import {isAppleMobile,isFull} from './fullscreen.js'
import {settings} from './audio.js'

// The browser can draw translucent controls over the layout viewport. Keep
// the entire playing surface inside the visual viewport, on a solid backing.
let installed=false,requested=false
export function fitViewport(){
  const root=document.documentElement.style,v=window.visualViewport
  const ios=isAppleMobile()
  const full=isFull()||navigator.standalone||matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches
  const height=v?.height||innerHeight
  const auto=ios&&innerWidth>height?(height>=520?28:full?20:14):0
  const n=Number(settings.clearance)
  const inset=Number.isFinite(n)?Math.min(56,Math.max(0,n)):auto
  root.setProperty('--guard',inset+'px')
  root.setProperty('--vp-offset',Math.max(0,v?.offsetTop||0)+'px')
  root.setProperty('--vp-height',Math.round(height)+'px')
  if(installed)return
  installed=true
  function redraw(){
    if(requested)return
    requested=true
    requestAnimationFrame(()=>{requested=false;fitViewport()})
  }
  for(const ob of [window,v])ob?.addEventListener('resize',redraw)
  v?.addEventListener('scroll',redraw)
  for(const key of ['orientationchange','fullscreenchange','webkitfullscreenchange','pageshow'])
    window.addEventListener(key,()=>{redraw();setTimeout(redraw,360)},true)
}
