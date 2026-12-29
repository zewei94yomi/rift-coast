import {COUNTRIES,countriesFor,defaultCountry} from './countries.js'
import {landPresets} from './formations.js'
import {miniature} from './battle.js'
import {icon} from './icons.js'

const factions={allies:'盟军',soviet:'苏联'}
const levels={easy:'新兵',normal:'常规',hard:'精锐'}
const randomIcon='<i class="miniature random-die" aria-hidden="true"><svg viewBox="0 0 44 44" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linejoin="round"><path d="m22 3 18 9v20l-18 9-18-9V12Z" fill="#102632"/><path d="M4 12l18 9 18-9M22 21v20"/><g fill="currentColor" stroke="none"><ellipse cx="22" cy="12" rx="3.2" ry="2.25"/><circle cx="10" cy="20" r="2.05"/><circle cx="16" cy="31" r="2.05"/><circle cx="35" cy="19" r="2.05"/><circle cx="31" cy="25" r="2.05"/><circle cx="27" cy="31" r="2.05"/></g></svg></i>'

// Custom choices belong to a role on a side, not an absolute player index.
// Adding a teammate must not transfer an enemy's chosen equipment to the ally.
export function rosterFor(country,formation,difficulty,overrides,own=COUNTRIES[country].faction){
  const [us,them]=landPresets[formation]||[1,1]
  const other=own==='allies'?'soviet':'allies'
  const count={allies:0,soviet:0}
  count[own]=countriesFor(own).indexOf(country)+1
  const slots=[{country,faction:own,team:0,level:null}]
  for(const team of [0,1]){
    for(let n=team?0:1;n<(team?them:us);n++){
      const key=(team?'enemy':'ally')+n
      const faction=(team+n)%2?other:own
      const choice=overrides.get(key)
      const automatic=defaultCountry(faction,count[faction]++)
      // The combined bot picker records the faction independently of the
      // eventual draw. Editing difficulty must never reroll any country.
      const [id,randomFaction]=(choice?.country||automatic).split(':')
      slots.push({team,key,country:id,faction:id==='random'?randomFaction||faction:COUNTRIES[id].faction,level:choice?.level||difficulty})
    }
  }
  return slots
}

export function nationBar(country,faction=COUNTRIES[country].faction){
  const choices=[...countriesFor(faction),'random']
  return '<div class="nations" role="group" aria-label="选择国家">'+choices.map(id=>{
    const random=id==='random',active=country===id
    const c=random?{name:'随机国家',title:'开局揭晓'}:COUNTRIES[id]
    const hint=random?'每局从'+factions[faction]+'阵营随机抽取一个国家':c.name+' · '+c.role+' · 需要'+c.tech
    return `<button class="nation ${active?'active':''}" data-act="country" data-value="${id}" aria-pressed="${active}" title="${hint}">
      ${random?randomIcon:miniature(c.special,c.faction)}<span><b>${c.name}</b><small>${c.title}</small></span>
    </button>`
  }).join('')+'</div>'
}
function options(current,faction,mode){
  const item=(id,text)=>`<option value="${id}" ${id===current?'selected':''}>${text}</option>`
  const prefix=mode==='cpuCountry'?item('random','随机国家 · 房主对方阵营'):''
  return prefix+Object.entries(factions).map(([key,label])=>{
    if(mode==='country'&&faction!==key)return ''
    const random=mode==='cpuCountry'?'':item(mode==='country'?'random':'random:'+key,label+' · 随机国家')
    const items=countriesFor(key).map(id=>item(id,COUNTRIES[id].name+' · '+COUNTRIES[id].title)).join('')
    return `<optgroup label="${label}">${random}${items}</optgroup>`
  }).join('')
}

export function countryPicker(key,country,faction){
  return `<label class="legacy-country">${key==='cpuCountry'?'电脑国家':'我的国家'}<select data-pick="${key}">${options(country,faction,key)}</select></label>`
}

export function botSummary(slots){
  const n=slots.length-1
  const name=n===1?COUNTRIES[slots[1].country]?.name||factions[slots[1].faction]+'随机':n+' 席'
  return `<button data-act="configureBots" class="ai-config">${icon('gear')}<b>电脑国家</b><span>${name}</span>${icon('next')}</button>`
}
export function botMenu(slots){
  return `<section class="ai-list">${slots.slice(1).map((slot,i)=>{
    const {country,level,key,team,faction}=slot,c=COUNTRIES[country]
    const label=(team?'敌军':'友军')+' P'+(i+2)
    const difficulty=Object.entries(levels).map(([k,name])=>`<option value="${k}" ${level===k?'selected':''}>${name}</option>`)
    return `<div class="ai-slot" data-id="${key}" data-team="${team}" data-faction="${faction}">
      <b>${label}</b>
      <span class="army-code"><i class="glyph insignia"></i>${factions[faction]}</span>
      ${c?miniature(c.special,faction):randomIcon}
      <select aria-label="${label} 国家" data-bot="country">${options(c?country:'random:'+faction,faction,'bot')}</select>
      <select aria-label="${label} 难度" data-bot="level">${difficulty.join('')}</select>
    </div>`
  }).join('')}</section>
  <div class="row"><button data-act="resetBots" class="action">恢复自动分配</button><button data-act="randomBots" class="action" title="保留各席阵营和难度，每局随机选择国家">电脑全随机</button><button class="action hot" data-act="back">完成</button></div>`
}
