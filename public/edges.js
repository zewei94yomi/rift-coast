import {settings} from './audio.js'

const idle={x:0,y:0}
const band=14
const axis=(n,limit)=>n<band ? (n-band)/band : n>limit-band ? (n-limit+band)/band : 0

// The HUD and production dock sit above and beside the canvas. Use the
// viewport's outside edges, including when the dock is folded or expanded.
export class EdgeScroll {
  constructor(battle){
    this.battle=battle
    this.match=document.getElementById('match')
    this.chart=document.getElementById('chart')
    this.alert=document.getElementById('alert')
    const stop=()=>this.release()
    stop()
    battle.listen(window,'pointermove',e=>{
      if(e.pointerType!=='mouse'||e.buttons||!this.match.contains(e.target)||this.blocked())return stop()
      const x=axis(e.clientX,window.innerWidth)
      const bounds=this.match.getBoundingClientRect()
      const y=axis(e.clientY-bounds.top,bounds.height)
      if(!x&&!y)return stop()
      if(this.x*x<0||this.y*y<0)this.age=0
      this.x=x
      this.y=y
    },{capture:true,passive:true})
    for(const event of ['pointerdown','pointercancel','wheel','resize','blur'])
      battle.listen(window,event,stop,{capture:true,passive:true})
    battle.listen(document.documentElement,'pointerleave',stop)
    battle.listen(document,'visibilitychange',stop)
  }
  blocked(){
    return !settings.edge||this.battle.drag||this.battle.pointers.size>0||
      this.match.hidden||this.match.inert||!this.chart.hidden||!this.alert.hidden||
      document.hidden||!document.hasFocus()
  }
  release(){
    this.x=this.y=this.age=0
  }
  update(delta){
    if(!this.x&&!this.y)return idle
    if(this.blocked()){
      this.release()
      return idle
    }
    // Ramp up on entry and stop immediately on exit. Clamp long frames
    // so a tab transition cannot move the camera an entire screen.
    const dt=Math.min(delta,.06)
    this.age+=dt
    const speed=900*settings.edgeSpeed*Math.min(1,this.age/.12)/Math.max(1,Math.hypot(this.x,this.y))
    return {x:this.x*speed*dt,y:this.y*speed*dt}
  }
}
