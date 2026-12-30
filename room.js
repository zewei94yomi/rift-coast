import {icon} from './icons.js'
import {sizeFor,BATTLEFIELDS,armyCorners,maxPlayers,supportsFleet,isLand} from './map.js'
import {landPresets,openingLevels} from './formations.js'
import {COUNTRIES,countriesFor,countryOf} from './countries.js'
import {teamColors,teamName} from './livery.js'
import {preview} from './minimap.js'

const $=id=>document.getElementById(id)
const names={allies:'盟军',soviet:'苏联'}
const levels={easy:'新兵',normal:'常规',hard:'精锐'}
const option=(value,text,current,disabled=false)=>`<option value="${value}" ${value==current?'selected':''} ${disabled?'disabled':''}>${text}</option>`
const seatSelect=(i,key,label,options,enabled)=>`<select aria-label="席位 ${i+1} ${label}" data-seat="${i}" data-slot="${key}" ${enabled?'':'disabled'}>${options}</select>`
const preset=(name,title,active,disabled='')=>`<button data-act="preset" data-value="${name}" class="${active?'active':''}" ${disabled?'disabled':''} title="${disabled||title}">${title}</button>`
const corners=['西南','东北','东南','西北','南线','北线','西线','东线','东北内侧']
// Keep the native mobile picker. The full country and its unlock remain
// readable in the roster even when a single option would be truncated.
function countryCell(room,i,edit){
  if(!room.countries)return '<div class="seat-country"><span>旧版规则<small>按阵营分配</small></span></div>'
  const id=countryOf(room,i),random=id==='random'
  const country=random?{name:'随机国家',title:'开局揭晓'}:COUNTRIES[id]
  const hint=random?'每局从'+names[room.factions[i]]+'阵营随机抽取一个国家':country.name+' · '+country.title+'，需要'+country.tech
  const options=option('random','随机国家 · '+names[room.factions[i]],id)+countriesFor(room.factions[i]).map(key=>{
    const {name,title}=COUNTRIES[key]
    return option(key,name+' · '+title,id)
  }).join('')
  return `<div class="seat-country" data-country="${id}" title="${hint}">
    <span aria-hidden="true"><strong>${country.name}</strong><small>${country.title}</small></span>
    ${seatSelect(i,'country','国家和专属装备',options,edit)}</div>`
}
export const descriptions=[
 '跨河夺桥，控制两岸矿区。','绕过桥头，从侧翼登陆。','沙漠陆战，无法建造船坞。','沿海峡部署舰队，掩护基地车渡河。',
 '侧翼登陆，抢占群岛矿区。','潜艇伏击，争夺峡湾桥头。','航母压制，争夺环礁内海。',
 '四座军港围绕工业岛，抢占中心枢纽。','十字航道穿过雪原，沿外线包抄敌港。','借礁岛掩护登陆，夺取远海矿区。',
 '装甲部队穿越工业区，沿侧路包抄。','沿环路迂回，抢占通往中心的隘口。','穿越雪松林，控制交叉火力点。'
]
function seatRow(room,i,color,corner){
  const host=room.player===room.host, own=room.player===i, ai=room.slots[i]==='bot'
  const faction=room.factions[i], open=room.slots[i]==='open', online=room.connected[i]
  const edit=own||host&&ai
  const start=`<div class="officer ${open?'vacant':own?'local':''}" style="--signal:${color}"><b class="number">P${i+1}</b>`
  const extra=room.formation||room.duo&&room.teams[i]!==room.teams[room.host]
  if(open)return start+`<span>${extra?'预备席':'等待加入'}</span>${host?`<button data-act="addBot" data-value="${i}">${icon('plus')}添加电脑</button>`:''}</div>`
  const relation=room.teams[i]===room.teams[room.player]?'友军':'敌军'
  const status=ai?'电脑':!online?'重连中':i===room.host?'房主':'玩家'
  const label=own?'你 · '+status:status+' · '+relation
  const control=ai ? seatSelect(i,'bot','电脑难度',Object.entries(levels).map(([k,n])=>option(k,n,room.bots[i])).join('')+(host?option('remove','移除电脑') : ''),host) :
    `<span class="link-status ${online?'':'link-lost'}">${online?'在线':'掉线'}</span>`
  return start+`<span class="call-sign">${label}<small>${corners[corner]}基地</small></span>
    <div class="flag" data-faction="${faction}"><i class="glyph insignia"></i>${seatSelect(i,'faction','阵营',Object.entries(names).map(([k,n])=>option(k,n,faction)).join(''),edit)}</div>
    ${countryCell(room,i,edit)}
    ${seatSelect(i,'team','队伍',room.slots.map((_,t)=>option(t,teamName(t),room.teams[i])).join(''),host||own)}
    ${control}</div>`
}

// Native pickers provide a large touch surface. The concise summary remains
// visible to guests and shows the exact budget and combat roster per base.
function openingText(key,level,fleet){
  const {label,funds,army,ships}=openingLevels[level]
  const amount=key==='startFunds'?'$'+funds:fleet?army+'陆+'+ships+'舰':army+' 单位'
  return label+' · '+amount
}
export function openingSettings({startFunds='medium',startForces='medium',fleetStart},scope,disabled=false){
  const picker=(key,label,current)=>{
    const choices=Object.keys(openingLevels).map(id=>option(id,openingText(key,id,fleetStart),current)).join('')
    return `<label><span>${label}</span><b>${openingText(key,current,fleetStart)}</b>
      <select id="${scope}${key==='startFunds'?'StartFunds':'StartForces'}" data-opening="${key}" aria-label="开局${label}" ${disabled?'disabled':''}>${choices}</select></label>`
  }
  return `<div class="opening-picker">${picker('startFunds','资金',startFunds)}${picker('startForces','部队',startForces)}</div>`
}

export function superSetting(room) {
  const host=room.player===(room.host??0)
  const state=room.superWeapons===false?'off':'on'
  return `<div class="match-options"><select id="roomSuperWeapons" aria-label="超级武器" title="闪电风暴、超时空传送、核弹和铁幕，开局后锁定" ${host?'':'disabled'}>
    ${option('on','超武 · 开',state)}${option('off','超武 · 关',state)}</select>
    <select id="roomRelay" aria-label="中继站" title="${host?'占领后支援加快 20%，每 10 秒 +$20':'仅房主可更改中继站规则'}" ${host?'':'disabled'}>
      ${option('off','中继站 · 关',room.relay?'on':'off')}${option('on','中继站 · 开',room.relay?'on':'off')}</select></div>`
}

export function warRoom(room,show){
  const {seed,code,player,teams,slots,fleetStart,urls}=room
  const host=player===room.host
  const active=slots.flatMap((s,i)=>s==='open'?[]:[i])
  const colors=teamColors(room), grouped=active.map(i=>teams[i])
  const starts=seed>=8?armyCorners(grouped):[0,1]
  const live=slots.filter(s=>s==='human').length, bots=active.length-live
  const count=active.length
  const duo=room.duo
  const ffa=count>=2&&new Set(grouped).size===count
  const pairs=count>=4&&!room.formation&&!duo&&new Set(grouped).size===2&&Math.abs(grouped.filter(t=>t===grouped[0]).length*2-count)<=1
  const choices=BATTLEFIELDS.map((label,j)=>{
    const cap=maxPlayers(j+1)
    const detail=cap===9?'陆战 · 9 席':sizeFor(j+1)+'²'
    return option(j+1,label+'　'+detail,seed,count>cap||cap<9&&active.some(i=>i>=4))
  }).join('')
  const large=slots.length>4
  const landButtons=Object.entries(landPresets).map(([name,[a,b]])=>
    preset(name,name,room.formation===name,live>a+b?'当前真人数量太多':'')).join('')
  const landStart=host?`<div class="land-start"><b>陆战预设</b><div>${landButtons}</div></div>`:''
  const botLevels=[...new Set(room.bots.filter(Boolean))]
  const uniform=botLevels.length>1?'':botLevels[0]||room.ai
  const opening=host&&isLand(seed)?`<div class="land-setting"><strong>纯陆战</strong>
    <select id="allBots" aria-label="统一电脑难度">${option('', '混合难度',uniform,true)}${Object.entries(levels).map(([k,n])=>option(k,'全设'+n,uniform)).join('')}</select></div>`:
    `<div class="seg opening">${[false,true].map(f=>`<button data-act="opening" data-value="${f?'fleet':'classic'}" class="${f===fleetStart?'active':''}" ${!host||f&&!supportsFleet(seed)?'disabled':''}>${icon(f?'navy':'base')}${f?'舰队':'基地'}开局</button>`).join('')}</div>`
  const roster=slots.map((_,i)=>seatRow(room,i,colors[i],starts[active.indexOf(i)])).join('')
  const randomBots=bots?preset('randomBots','电脑全随机',room.bots.every((bot,i)=>!bot||room.countries[i]==='random')):''
  const settings=host?`<div class="roster-presets">
    ${preset('duo','双人打两电脑',duo,live>2?'最多两位真人':'')}
    ${preset('pairs','两队对抗',pairs)}${preset('ffa','自由混战',ffa)}${randomBots}
  </div>`:`<div class="mission">${BATTLEFIELDS[seed-1]}　/　${fleetStart?'舰队开局':'基地开局'}　·　同队共享视野和建造范围</div>`
  const scroll=$('dialog').scrollTop
  const previous=$('officers')?.scrollTop
  const focus=document.activeElement?.matches('#officers select:focus-visible')?document.activeElement.dataset:null
  const expanded=$('invitePanel')&&!$('invitePanel').hidden
  const address=$('addresses')?.value||'0'
  const allySlot=room.bots.findIndex((bot,i)=>bot&&teams[i]===teams[room.host])
  const next=allySlot>=0?allySlot:room.bots.findIndex(Boolean)
  const joinTip=next<0?'席位已满':'下一位好友将接替 '+teamName(teams[next])+' P'+(next+1)+' 的电脑。'
  const hasRandom=active.some(i=>room.countries?.[i]==='random')
  const info=room.reason||(hasRandom?'每局在所选阵营内随机抽取。':host&&room.formation&&bots?joinTip:host?'可为自己和电脑选择阵营与国家。':'阵营、国家和队伍自选，中继站由房主设置。')
  show('lobby',`作战室 <b class="room-code">${code}</b> <small>${live} 真人　${bots} 电脑${large?'<span class="more-slots">　↕ 9 席</span>':''}</small>`,`
    <div class="briefing ${large?'expanded-roster':''}">
      <section class="map-panel">
        <select id="warMap" aria-label="选择战场" ${host?'':'disabled'}>${choices}</select>
        <canvas id="warPreview" class="map" aria-label="出生位置预览"></canvas>
        <div class="map-caption">${descriptions[seed-1]}</div>
        ${opening}
        ${superSetting(room)}
        ${landStart}
      </section>
      <section class="squadron">
        ${settings}
        <div class="roster-head"><span></span><span>指挥官</span><span>阵营</span><span>国家 / 专属装备</span><span>队伍</span><span>状态 / 难度</span></div>
        <div id="officers" aria-label="指挥官席位">${roster}</div>
      </section>
    </div>
    <div class="room-footer">
      <button data-act="invite" class="action small-qr">${icon('lan')}扫码邀请</button>
      <button data-act="copy" class="action">${icon('copy')}复制链接</button>
      <span id="roomTip">${info}</span>
      ${host?`<button class="action hot" data-act="start" ${room.canStart?'':'disabled'}>${icon('play')}开始作战</button>`:'<button data-act="leave" class="action">离开房间</button>'}
    </div>
    <aside id="invitePanel" ${expanded?'':'hidden'}><div>
      <canvas id="qr"></canvas><section><h3>局域网邀请　${code}</h3><p>连接同一局域网后，扫码加入作战室。</p>
        ${urls.length>1?`<select id="addresses" aria-label="选择局域网地址">${urls.map((u,i)=>option(i,new URL(u).hostname,address)).join('')}</select>`:''}
        <div id="invite"></div><button class="action" data-act="copy">${icon('copy')}复制链接</button>
        <button class="action hot" data-act="invite">返回房间</button>
      </section></div></aside>`,true,'leave')
  $('dialog').scrollTop=scroll
  const list=$('officers')
  if(previous!=null)list.scrollTop=previous
  else if(large)list.querySelector('.local')?.scrollIntoView({block:'nearest'})
  if(focus)list.querySelector(`[data-slot="${focus.slot}"][data-seat="${focus.seat}"]`)?.focus({preventScroll:true})
  $('dialog').querySelector('header button').setAttribute('aria-label','离开房间')
  const draw=()=>preview($('warPreview'),seed,'custom',room.factions[0],{starts,colors:active.map(i=>colors[i]),seats:active},room.relay)
  draw()
  const refresh=()=>{
    const url=urls[Number($('addresses')?.value||0)]
    $('invite').textContent=url
    const qr=window.qrcode(0,'M')
    qr.addData(url);qr.make()
    const c=$('qr'),ctx=c.getContext('2d'),n=qr.getModuleCount()
    c.width=c.height=(n+8)*6
    ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height)
    ctx.fillStyle='#091417'
    for(let r=0;r<n;r++)for(let k=0;k<n;k++) if(qr.isDark(r,k))ctx.fillRect((k+4)*6,(r+4)*6,6,6)
  }
  refresh()
  if($('addresses'))$('addresses').onchange=refresh
}

export function slotChange(el){
  if(el.dataset.opening)return {[el.dataset.opening]:el.value}
  if(el.id==='warMap')return {seed:Number(el.value)}
  if(el.id==='allBots')return {ai:el.value}
  if(el.id==='roomRelay')return {relay:el.value==='on'}
  if(el.id==='roomSuperWeapons')return {superWeapons:el.value==='on'}
  const key=el.dataset.slot
  if(!key)return
  const value=key==='team'?Number(el.value):el.value==='remove'?null:el.value
  return {seat:Number(el.dataset.seat),[key]:value}
}
