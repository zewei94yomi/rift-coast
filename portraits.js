import {MINIATURES} from './sprites.js'
import {DEFS} from './sim.js'
const corps={sharpshooter:2,para:3,falcon:4,tankHunter:5,siegeGun:6,beamTower:7,
  saboteur:9,blastCar:11,radTrooper:12}
export const portrait=(t,faction)=>{
  if(t==='phaseLab')return '<i class="elite-portrait" style="background:url(assets/phase-'+(faction==='soviet'?'soviet':'allies')+'.webp) center/cover"></i>'
  if(t==='teslaTank')return '<i class="elite-portrait" style="background:url(assets/tesla.webp) center/cover"><em>苏联</em></i>'
  if(!MINIATURES.includes(t)){
    const country=DEFS[t].country
    const cell=t==='engineer'?(faction==='soviet'?8:0):corps[t]
    return `<i class="elite-portrait" style="--cx:${cell%4*100/3}%;--cy:${Math.floor(cell/4)*100/3}%">${country?'<em>'+country+'</em>':''}</i>`
  }
  const i=MINIATURES.indexOf(t),j=i<16?i-1:i-16
  if(i>=32)return `<i class="portrait fleet-icon" style="--cx:${(i-32)*50}%"></i>`
  return `<i class="portrait${i>=16?' extra':''}" style="--cx:${j%4*100/3}%;--cy:${Math.floor(j/4)*100/3}%"></i>`
}
