import {checkpoint,slots,saveSlot,loadSlot,restoreView,compatibleSave,rematchOptions} from './checkpoint.js'
import {flankOrder,chapters,brief,archive,debrief,orders,aid,locate,missionSettings,startMission} from './story.js'
import {dossier} from './china.js'
import {prologue} from './cinema.js'
import {createMission} from './missions.js'
import {stopStory} from './audio.js'
import {COUNTRIES,countryOf} from './countries.js'
import {rosterFor,nationBar,botSummary,botMenu,countryPicker} from './deployment.js'
import { RULES_VERSION } from './version.js'
import {isFull, toggleScreen, isAppleDesktop, isAppleMobile} from './fullscreen.js'
import {icon} from './icons.js'
import {warmRole,sound,musicOn,radio,settings,updateAudio,edgeSpeedRange} from './audio.js'
import {createGame,side,defFor,DEFS} from './sim.js'
import {warRoom,slotChange,descriptions,superSetting,openingSettings} from './room.js'
import {teamName,slotName,teamColors} from './livery.js'
import {landPresets} from './formations.js'
import {BATTLEFIELDS,sizeFor,supportsFleet,armyCorners,maxPlayers} from './map.js'
import {LanClient} from './net.js'
import {pagesMode,showDownloads} from './pages.js'
import {preview} from './minimap.js'
import {fitViewport} from './viewport.js'
fitViewport()
import {Battle,clock,types,miniature} from './battle.js'

const $=id=>document.getElementById(id)
const menu=$('menu'), game=$('match'), overlay=$('overlay'), dialog=$('dialog')
const launchedOnMac=isAppleDesktop()&&new URLSearchParams(location.search).get('desktop')==='1'
const desktopMode=matchMedia('(display-mode: fullscreen)')
const independentWindow=()=>launchedOnMac&&desktopMode.matches&&!isFull()
const exitHint='独立全屏窗口 · 按 ⌘Q 退出，日常 Chrome 窗口会保留'
const coarse=matchMedia('(any-pointer: coarse)').matches
const levels={easy:['新兵','主力约 4 分 15 秒后出动，前期适合安心发展。'],normal:['常规','主力约 2 分 35 秒后出动，注意前期侦察和小队骚扰。'],hard:['精锐','主力约 54 秒后出动，舰队会更早出击。']}
const armies={allies:'盟军',soviet:'苏联'}
const armySelect=chosen=>`<div class="army-select">${Object.entries(armies).map(([key,name])=>`<button data-act="faction" data-value="${key}" aria-pressed="${chosen===key}" data-faction="${key}" class="${chosen===key?'active':''}"><i class="glyph insignia"></i><div><b>${name}</b><small>${key==='allies'?'机动突袭 · 远程防空':'重甲推进 · 范围火力'}</small></div></button>`).join('')}</div>`
const difficulty=selected=>seg('level',Object.fromEntries(Object.entries(levels).map(([k,[v]])=>[k,v])),selected)
let faction='allies'
const playerCountry={allies:'usa',soviet:'ussr'}
const botChoices=new Map()
const lineup=()=>rosterFor(playerCountry[faction],formation,ai,botChoices,faction)
let superWeapons=true,relay=false
const soloStart={startFunds:'medium',startForces:'medium'}
let battle=null, control=false, fleetStart=false, ai='easy', room=null, mode='',seed=11,formation='1v1', toastTimer,clockTime=0
const chooseField=(selection=seed)=>seg('seed',Object.fromEntries(BATTLEFIELDS.map((label,i)=>[i+1,label])),selection)
let invite=new URLSearchParams(location.search).get('room')?.toUpperCase()||''
const act=(key,title,hot=false,disabled=false)=>`<button class="action ${hot?'hot':''}" data-act="${key}" ${disabled?'disabled':''}>${title}</button>`
const seg=(key,options,val)=>`<div class="seg">${Object.entries(options).map(([value,label])=>`<button data-act="${key}" data-value="${value}" class="${val==value?'active':''}">${label}</button>`).join('')}</div>`
const net=pagesMode?null:new LanClient({
  onRoom(info){
    room=info
    if(!room){home();return}
    if(room.phase==='lobby'){
      if(battle){battle.destroy();battle=null;game.hidden=true;menu.hidden=false;musicOn(false)}
      if(room.mode==='custom')warRoom(room,show)
      else lobby()
    }
    if(room.phase==='playing'&&battle) connection()
    if(room.phase==='ended'&&battle?.over) result()
  },
  onState(state){
    if(!battle||battle.round!==room.round) begin(state,room.owner,room.round)
    else battle.snapshot(state)
  },
  onStatus:toast, onError:(err,cmd)=>{
    if(battle&&cmd?.kind==='place'&&err.startsWith('连墙资金不足'))return battle.shortFunds('wall',err)
    if(battle&&cmd?.type&&err.startsWith('资金不足'))return battle.shortFunds(cmd.type,err)
    toast(err);sound('warn')
  }
})

const paused=()=>room&&(room.paused??!room.connected.every(Boolean))
function connection(){
  $('alert').hidden=!paused()
  $('alert').textContent='连接中断，对局暂停 · 等待重连'
}
function toast(msg,ms=2450){
  clearTimeout(toastTimer)
  const target=battle&&!mode?$('field'):document.body
  if($('toast').parentNode!==target)target.append($('toast'))
  $('toast').textContent=msg
  $('toast').hidden=false
  toastTimer=setTimeout(()=>$('toast').hidden=true,ms)
}
function show(name,title,html,wide=false,back='back'){
  mode=name
  $('toast').hidden=true
  dialog.dataset.screen=name
  dialog.dataset.faction=battle?.faction||room?.factions[room.player]||faction
  dialog.className=wide?'wide':''
  const opening=name==='solo'?openingSettings({...soloStart,fleetStart},'solo'):
    name==='lobby'?openingSettings(room,'room',room.player!==(room.host??0)):''
  dialog.innerHTML=`<header><h2>${title}</h2>${opening}${back?`<button aria-label="返回" data-act="${back}">${icon('close')}</button>`:''}</header>${html}`
  overlay.hidden=false
  dialog.scrollTop=0
  $('hint').hidden=true
  battle?.release()
  menu.inert=game.inert=true
}
function hide(){
  overlay.hidden=true
  menu.inert=game.inert=false
  mode=''
  dialog.innerHTML=''
}
async function refreshSlots(){
  try{$('continueSlot').hidden=!(await slots()).length}catch{$('continueSlot').hidden=true}
}
function saveTitle(record){
  const {chapter,stage,seed,time}=record
  return (chapter?chapters[chapter]?.place+' / 第 '+stage+' 阶段':BATTLEFIELDS[seed-1])+' · '+clock(time)
}
async function savedGames(history=false){
  let records
  try{records=await slots()}catch{return toast('无法读取本机存档')}
  const labels={solo:'遭遇战',campaign:'战役',wire:'电报决策前',manual:'手动'}
  const hasHistory=records.some(m=>m.slot.endsWith('Previous'))
  show('saves','继续作战',`${hasHistory?seg('savePage',{now:'当前进度',old:'上次对局'},history?'old':'now'):'<p>存档仅保存在此浏览器</p>'}<div class="stack" id="saveSlots"></div>`)
  records=records.filter(m=>m.slot.endsWith('Previous')===history)
  for(const record of records){
    const {chapter,slot,time,stage,seed,at,objective,version}=record
    const el=document.createElement('button')
    el.className='action slot-entry'
    el.dataset.act='resumeSlot';el.dataset.value=slot
    const title=document.createElement('b'),note=document.createElement('small')
    title.textContent=labels[slot.replace(/Previous$/,'')]+' · '+saveTitle(record)
    el.disabled=!compatibleSave(version)
    note.textContent=el.disabled?'版本 '+version+' 与当前规则不兼容':(objective?objective+'　':'')+new Date(at).toLocaleString()
    el.append(title,note);$('saveSlots').append(el)
  }
}
function home(){
  refreshSlots()
  stopStory()
  battle?.destroy()
  battle=null
  room=null
  game.hidden=true
  menu.hidden=false
  $('hint').hidden=$('toast').hidden=true
  musicOn(false)
  hide()
  invite=''
  if(location.search) history.replaceState({},'',location.pathname)
}
function back(){
  if(mode==='china'||mode==='file')return brief(show)
  if(mode==='story'){stopStory();return hide()}
  if(mode==='debrief')return
  if(mode==='orders')return hide()
  if(mode==='botMenu')return solo()
  if(mode==='arsenal')return guide(lastDevice)
  if(mode==='lobby'||mode==='result'){
    if($('invitePanel'))$('invitePanel').hidden=true
    return
  }
  if((mode==='overwrite'||mode==='settings'||mode==='guide'||mode==='exit'||mode==='fullscreen')&&battle)return pause()
  hide()
}
function soloOptions(){
  const slots=lineup()
  const selection={seed,...soloStart,superWeapons,relay:control||relay,countries:slots.map(s=>s.country),factions:slots.map(s=>s.faction)}
  if(formation==='1v1')return {...selection,ai:slots[1].level,control,fleetStart}
  return {...selection,mode:'custom',teams:slots.map(s=>s.team),bots:slots.map(s=>s.level)}
}
function editBots(){
  const scroll=dialog.querySelector('.ai-list')?.scrollTop||0
  const focus=dialog.querySelector('.ai-list select:focus-visible')
  const id=focus?.closest('[data-id]').dataset.id
  const slots=lineup()
  show('botMenu','电脑国家与难度',botMenu(slots),true)
  dialog.querySelector('.ai-list').scrollTop=scroll
  if(id)dialog.querySelector(`[data-id="${id}"] [data-bot="${focus.dataset.bot}"]`)?.focus({preventScroll:true})
}
function drawSolo(){
  const {teams}=soloOptions()
  const assignment=teams?{starts:armyCorners(teams),seats:teams.map((_,i)=>i),colors:teams.map(t=>t?'#ff815e':'#69e1ee')}:null
  preview($('preview'),seed,'pvp',faction,assignment,control||relay)
}
function solo(){
  const [friends,enemies]=landPresets[formation]||[1,1]
  const briefing=(friends===1?'独自迎战':'与 '+(friends-1)+' 名电脑队友一起迎战')+' '+enemies+' 名敌军。'
  const slots=lineup()
  const custom=slots.some(s=>s.level&&s.level!==ai)
  show('solo','单人遭遇战',`<section class="commanders">${armySelect(faction)}${nationBar(playerCountry[faction],faction)}</section>
    <div class="brief">
    <div><canvas class="map" id="preview"></canvas><div class="map-choices">${chooseField()}</div></div>
    <div><h3>电脑难度</h3>${difficulty(custom?'':ai)}
    <p id="difficulty">${custom?'已单独设置电脑难度，选上方难度可统一调整。':levels[ai][1]}</p><h3>作战模式</h3>${seg('rules',{classic:'基地歼灭',control:'据点争夺',...(supportsFleet(seed)?{fleet:'舰队开局'}:{})},control?'control':fleetStart?'fleet':'classic')}
    <div class="switch-rule match-options">
      <label title="闪电风暴 / 超时空传送 / 核弹 / 铁幕"><input type="checkbox" id="soloSuperWeapons" ${superWeapons?'checked':''}>超级武器</label>
      <label title="占领后支援加快 20%，每 10 秒 +$20"><input type="checkbox" id="soloRelay" ${control||relay?'checked':''} ${control?'disabled':''}>中继站${control?' · 必选':''}</label>
    </div>
    <section class="land-match"><b>陆战编组</b>${seg('formation',Object.fromEntries(['1v1',...Object.keys(landPresets)].map(k=>[k,k])),formation)}</section>
    <p>${formation!=='1v1'?briefing:fleetStart?'自带船坞，中档和多档另有航母。':control?'先累计控制中继站 120 秒或歼灭敌军的一方获胜。':(sizeFor(seed)+' × '+sizeFor(seed)+' · '+descriptions[seed-1])}</p></div>
    </div><div class="row deploy-row">${botSummary(slots)}${act('deploy',icon('play')+' 开始作战',true)}</div>`,true)
  drawSolo()
}
function lan(){
  if(pagesMode)return showDownloads(show)
  show('lan','局域网联机',`<p>陆战大图最多 9 席，支持自由组队和电脑补位。连接同一局域网后，朋友可以扫码或输入房间码加入。</p>
    ${act('create',icon('plus')+' 创建房间',true)}
    <h3>通过房间码加入</h3>
    <small>请先用房主电脑的局域网地址打开本页。</small>
    <div class="row"><input id="code" type="text" maxlength="4" placeholder="房间码" aria-label="房间码" autocapitalize="characters" autocomplete="off" spellcheck="false">${act('join','加入房间',!!invite)}</div>`)
  if(['8089','8090','8091'].includes(location.port)){
    const createButton=dialog.querySelector('[data-act=create]')
    const joinButton=dialog.querySelector('[data-act=join]')
    createButton.disabled=joinButton.disabled=true
    fetch('game.webmanifest',{method:'HEAD',cache:'no-store'}).then(response=>{
      if(!createButton.isConnected)return
      if(response.ok&&response.headers.get('X-Rift-Version')===RULES_VERSION){
        createButton.disabled=joinButton.disabled=false
        return
      }
      const newHost=new URL(location.href)
      newHost.port='8088'
      newHost.searchParams.delete('room')
      newHost.searchParams.set('lan','1')
      dialog.querySelector('p').textContent='此端口仍在运行旧版服务。请和队友一起到 8088 开房或加入，新版支持逐席选择国家。'
      const link=document.createElement('a')
      link.href=newHost.href
      link.className='new-host'
      link.textContent='进入新版作战室 · V'+RULES_VERSION
      dialog.querySelectorAll('h3,small,.row').forEach(el=>el.remove())
      createButton.replaceWith(link)
    }).catch(()=>{
      if(createButton.isConnected)dialog.querySelector('p').textContent='无法连接服务器，请刷新页面，或使用房主的 8088 地址。'
    })
  }
  if(/^[A-Z0-9]{4}$/.test(invite))$('code').value=invite
  $('code').onkeydown=e=>{if(e.key==='Enter')dialog.querySelector('[data-act=join]').click()}
}
function lobby(){
  const {code,player,connected,urls,factions,ai,seed,mode:matchMode}=room
  const host=player===(room.host??0),coop=matchMode==='coop'
  const options=host?`${seg('matchMode',{pvp:'双方对战',coop:'组队打电脑'},matchMode)}
    ${coop?difficulty(ai):''}${chooseField(seed)}`:
    `<h3>${coop?'组队打电脑 · '+levels[ai][0]:'双方对战'}　/　${BATTLEFIELDS[seed-1]}</h3>`
  const slots=connected.map((online,i)=>`<div class="slot ${coop?'ally':''}">${player===i?'你':coop?'队友':'对手'} · ${online?(room.countries?.[i]==='random'?'随机国家':COUNTRIES[room.countries?.[i]]?.name||armies[factions[i]]):'等待加入'}</div>`).join('')
  const scroll=dialog.scrollTop
  show('lobby','作战室　'+code,`<div class="room-grid">
    <div class="room-invite"><canvas id="qr"></canvas><div id="invite"></div>
      ${urls.length>1?`<select id="addresses" aria-label="选择局域网地址">${urls.map((u,i)=>`<option value="${i}">${new URL(u).hostname}</option>`).join('')}</select>`:''}
      ${act('copy',icon('copy')+'复制邀请链接')}</div>
    <div class="room-config">
      <div class="seats">${slots}</div>
      ${armySelect(factions[player])}
      ${room.countries?countryPicker('country',room.countries[player],factions[player]):''}
      ${coop&&host&&room.cpuCountry?countryPicker('cpuCountry',room.cpuCountry):''}
      ${options}${superSetting(room)}
      <small>${coop?'共享视野和建造范围。退出会使全队投降。':host?'同一局域网扫码加入，房主选择地图。':'选好阵营，等待房主开战。'}</small>
    </div></div>
    <div class="row">${act('leave','离开房间')}${host?act('start','开始作战',true,!connected.every(Boolean)):''}</div>`,true,'leave')
  dialog.scrollTop=scroll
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
async function copy(){
  const str=$('invite').textContent
  try{await navigator.clipboard.writeText(str)}
  catch{
    // LAN HTTP often lacks navigator.clipboard. A selection inside a
    // hidden QR overlay cannot be copied, so show it for the fallback.
    const panel=$('invitePanel'),restore=panel?.hidden
    if(restore)panel.hidden=false
    const range=document.createRange();range.selectNodeContents($('invite'))
    const s=getSelection();s.removeAllRanges();s.addRange(range)
    let copied=false
    try{copied=document.execCommand('copy')}catch{}
    if(!copied)return toast('已选中地址，请手动复制')
    s.removeAllRanges()
    if(restore)panel.hidden=true
  }
  toast('邀请链接已复制')
}
let lastDevice=coarse
function arsenal(category='vehicle'){
  const group={build:'建筑',defense:'防御',unit:'步兵',vehicle:'载具',navy:'海军'}
  const catalogue={factions:['allies','soviet']}
  const cell=(t,side)=>{
    const d=defFor(catalogue,side,t)
    const req=[d.producer,...d.requires].filter(Boolean).map(v=>defFor(catalogue,side,v).name)
    const parts=['耐久 '+d.hp]
    if(d.range)parts.push('射程 '+d.range,'火力 '+d.damage+(d.wing?'×'+d.wing:d.burst?'×'+d.burst:''))
    else if(d.power)parts.push('电力 '+(d.power>0?'+':'')+d.power)
    return `<article data-faction="${catalogue.factions[side]}">
      ${miniature(t,catalogue.factions[side])}
      <div><strong>${d.name}</strong> <em>${t==='hq'?'基地车展开':'$'+d.cost+' · '+d.time+' 秒'}</em>
      <small>${parts.join(' · ')}</small><p>${d.desc}</p>
      ${req.length?' <small>需要 '+req.join('、')+'</small>':''}</div></article>`
  }
  const items=category==='build'?['hq',...types[category]]:types[category]
  const columns=catalogue.factions.map(f=>items.filter(t=>!DEFS[t].faction||DEFS[t].faction===f))
  const rows=Array.from({length:Math.max(...columns.map(c=>c.length))},(_,i)=>columns.map((c,j)=>c[i]?cell(c[i],j):'<div></div>').join('')).join('')
  show('arsenal','装备图鉴',seg('arsenal',group,category)+`<div class="comparison"><div>盟军</div><div>苏联</div>${rows}</div>`,true)
  dialog.querySelector('header button').setAttribute('aria-label','返回作战手册')
}
function guide(touch=coarse){
  lastDevice=touch
  const phone=[
    ['连墙','在己方墙的横竖 6 格内落点，补齐中间空地。每补一段 $55，可点「单段」关闭。'],
    ['指定出兵','建好两座同类生产建筑后，选中一座点金旗。已排队的部队也优先从这里出发。出售建筑只需点一次。'],
    ['快速分兵','点“全军”后，可按步兵、装甲、舰队或空军筛选。点战术地图下方的席位，快速查看各方出生点。'],
    ['队友集结','联机时打开战术地图，点“标记”再轻触目标位置。队友点彩色集结提示即可定位。'], 
    ['路线与护送','选中部队后点“路线”，再点空地连续追加路点，或点一支友军跟随护送。长按空地约 0.7 秒松开也能追加。点“撤点”移除末段，点“完成”退出编辑。'],
    ['点选 / 框选','轻点己方单位，长按己方部队可加选或取消选择。长按空地再拖动，或点“框选”后拖动。双击单位选取屏内同类。'],
    ['移动 / 攻击','选中后点空地下令移动，点敌人会在射程内停车集火。点“突击”再点地面会沿途交战。“破障”只攻击树或桥。'],
    ['支援','启用中继站后，可选中部队点“抢站”。能量足够时点空投或弹幕，轻点视野内的位置预览，再点确认。红色警报可点按定位。'],
    ['登陆','选运输船点“接兵”，也可先选步兵和坦克再点船。登船后点“登陆”，在战术地图选海岸，轻触空地微调，再确认。'],
    ['地图 / 分组','单指拖地图，松手滑行，轻触即停。双指捏合缩放。点小地图跳转。长按数字保存编队，轻点选取，双击定位。'],
    ['建造','点右栏建筑开始建造。完成后点“部署”，轻点空地预览，或按住后拖动微调，靠近边缘可滚屏，点对勾确认。点叉号退出部署。']
  ]
  const keys=[
    ['快速选兵','I 步兵，K 装甲，N 舰队，O 空军。再按一次定位。反斜杠键定位当前选择。'],
    ['连墙','横竖 6 格内自动连到己方墙，预览显示额外费用。点「单段」只放一段。'],
    ['指定出兵','有多座同类生产建筑时，选中一座，按 Shift + B 或点金旗按钮。已排队的部队也优先从这里出发。'],
    ['快速生产','Shift + 1 至 5 切换建筑、防御、步兵、载具和海军。Tab 向后翻栏，Shift + Tab 向前翻栏。'],
    ['路线与护送','Shift + 右键连续追加路点，点友方单位跟随。按 Shift + R 打开路线模式可以撤点。普通移动或停止会清空路线。'],
    ['下单与部署','Alt（Mac 上为 ⌥）+ 1 至 9 或 0 按图标编号生产。退格取消当前队尾。数字 1 左侧的反引号键部署完工建筑。'],
    ['战术指挥','Shift + M 标记集结点，Y 定位警报或集结点，− 和 = 缩放，/ 打开快捷键表。'],
    ['左键 / 右键','左键点选或拖框，Shift 加选，双击选屏内同类。右键移动、攻击、采矿或设置生产建筑的集结点。'],
    ['强攻与破障','按住 Ctrl 并右键点击己方或队友的单位、建筑、树林或桥梁。松开 Ctrl 后攻击继续，按 X 停火。'],
    ['地图','鼠标靠近窗口四边或四角滚屏，也可用 WASD 或方向键移动，滚轮缩放，中键拖动。点击小地图定位，右键下达命令。空格回基地。'],
    ['支援','Z 空投，C 弹幕。开启中继站后，T 抢站，R 定位。左键确认目标，右键或 Esc 取消。'],
    ['登陆','J 定位运输船，L 接兵，U 登陆。也可选部队右键点船。M 放大战术地图，拖动定位。'],
    ['部队','Q 全选作战部队，E 突击，P 巡逻，G 警戒，X 停止。Ctrl 或 ⌘ 加数字保存编队，双击数字定位。'],
    ['建造','点生产栏开始建造，完工后点“部署”，左键在基地附近落位。右键或 Esc 取消操作。F 全屏。']
  ]
  show('guide','作战手册',`${seg('device',{pc:'键鼠操作',touch:'触屏操作'},touch?'touch':'pc')}
    <button class="action manual-link" data-act="arsenal">${icon('tank')} 装备图鉴 · 两军装备与国家特色 ${icon('next')}</button>
    <dl>${(touch?phone:keys).map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>
    <h3>中继站与支援</h3><p>空投、弹幕和伞降共用支援点。普通开局有 20 点，每 3 个游戏秒恢复 1 点，最多 100 点。装甲空投消耗 60 点，送来一辆坦克和两名步兵。弹幕消耗 80 点，3 秒后落下 7 发炮弹。首次空投需等 120 秒，首次弹幕需等 180 秒。用完一种，另一种也要等。中继站默认关闭，据点争夺和指定剧情需要开启。稳定控站后每 5 秒恢复 2 点。据点争夺中，同一落区周围 8 格需要 35 秒恢复，可转投侧翼。战役架次受当前任务限制。</p><p>派地面作战部队在中继站周围驻守 5 秒即可占领。控制期间，全队每人每 10 个游戏秒额外收入 20 资金。双方争夺时额外收入和支援加速暂停。中继站不加快生产和超级武器充能。</p>
    <h3>战况与援防</h3><p>点左上角「战况」或按 F2 查看各席的国家、队伍和敌我关系。围墙以外的建筑遇袭时，附近 12 格内可还击的警戒与巡逻部队会赶来。脱战后回岗。</p><h3>抢修与破障</h3><p>选中作战部队点「破障」，再点树木或桥梁。断桥会阻断车辆与步兵。兵营训练工程师，选中后右键或轻点受损的己方建筑、友军建筑或桥面。抵达后立即修满，一次消耗一名工程师。</p>
    <h3>剧情战役</h3><p>两条路线各八章，可直接选关。点金色目标栏或按句点键切换目标，点「电报」暂停并查看提示。每章有一次专属增援，空投限架次。两封急电都会暂停，暂缓后不替你决定。战役中继站每段资金有限，推进急电后补足，支援充能持续。保住初始指挥中心，完成额外目标并取胜可获得勋章。通关纪录保存在本浏览器中。</p>
    <h3>国家特色</h3><p>选好阵营后再选国家，每支军队仅能生产本国的专属装备。点右栏上方的国名可定位专属图标并查看科技要求。法国独有巨炮，适合架设在装甲部队的必经之路。其余盟军可选德国坦克杀手、英国狙击手、韩国玄鹰或美国伞兵。只有美国能选中机场点「伞降」，用 70 支援空降五人。苏联阵营可选苏联磁暴坦克、利比亚自爆车、古巴自爆兵或伊拉克辐射兵。磁暴坦克可移动放电，电弧能跳到邻近敌人。自爆车和自爆兵会波及友军，辐射区能持续压制地面敌人。</p>
    <h3>渡河与扩建</h3><p>工厂可生产两栖基地车。左侧“基地车”或 H 键定位车辆，命令它驶过河流。在对岸留出 4×4 平地，出现绿色轮廓时点“展开”或按 H，车辆会变为新的指挥中心。连续点“基地”或按空格可切换基地。</p>
    <h3>舰队</h3><p>推荐选择“风暴列岛”。在建筑栏造船坞，完工后点“部署”会预选一处水域，按回车或点对勾落位。船坞至少要覆盖 3 格水面。舰艇能从桥下通行。赤沙盆地没有水路。</p>
    <h3>开局配置</h3><p>单人遭遇战及联机房主可独立设置资金和部队，默认都选中档。资金少、中、多分别是 $3000、$6000、$12000。每支起始陆战部队有 3、6 或 12 个作战单位，另有矿车。电脑和玩家遵守相同档位。战役按各章剧本配给。</p>
    <h3>舰队开局</h3><p>单人和局域网可在 96 × 96 或 120 × 120 地图选择“舰队开局”。每人另有一座船坞。少档配运输船、驱逐舰各一艘，中档加一艘潜艇和一艘航母，多档再加一艘驱逐舰和一艘潜艇。损失后按正常科技条件重建，胜利条件与基地歼灭相同。</p>
    <h3>两栖登陆</h3><p>每艘运输船有 8 格舱位。步兵占 1 格，战车占 3 格。运输船接到命令会驶上陆地接兵，也能直接驶过海峡，在目标空地放下部队。接兵途中点“停止”可提前出发。船沉时船上部队会一同损失。海军栏底部有船坞、运兵船和舰队定位键。</p>
    <h3>潜艇与航空母舰</h3><p>船坞和雷达解锁潜艇，鱼雷专攻海面舰艇和船坞。潜艇开火后暴露 2.8 秒。驱逐舰可探测 14 格内的潜艇，潜艇、直升机和船坞分别能探测 10、8、7 格。建成机场后解锁航空母舰，盟军每波起飞三架精确打击机，苏联每波起飞两架范围轰炸机。防空火力能拦截舰载机。</p>
    <h3>超级武器</h3><p>在防御栏建造超武设施，每种限一座，独立充能。闪电风暴和核弹需供电 90 秒，点击右上方的专属按钮或按 V，选择地图上任意目标。5 秒后盟军闪电风暴在 8 格内连续落雷三次并瘫痪武器与生产设施 8 秒，第一轮命中电站或敌方超武，会削减对方超级武器 35 点充能，同轮不叠加，苏联核弹会伤及半径 15 格内的敌我双方，包括自己的部队、队友和建筑。外围冲击随距离衰减，边缘建筑承受的伤害更低。与支援能量分开计时。</p><h3>时空枢纽与铁幕</h3><p>保持供电 75 秒，点时空或铁幕按钮，也可按 Shift + V。在已侦察范围内瞄准 3×3 格。盟军先选源区，再选落点，可移动敌我车辆、舰船及舱内乘员。陆车入水或战舰上岸会损失，两栖单位除外。抵达后需 1.2 秒稳定。苏军铁幕让范围内敌我载具和建筑免疫伤害 12 秒，保护随单位移动。两种超武都会杀伤范围内未登船的步兵，飞机不受影响。触屏先轻点预览，再按下方锁定或施放。</p>
    <h3>联光塔与地堡</h3><p>盟军建好雷达后，在防御栏建联光塔。单塔每发击倒一名普通步兵，五发摧毁一辆普通坦克。将两三座塔建在彼此 6 格内，保持供电，一轮联射就能摧毁普通坦克。两军的地堡都只占 1 格。</p>
    <h3>老兵</h3><p>累计 3、8、16 点战功分别晋升一、二、三星。击毁敌军通常得 1 点，目标造价不足自身一半或为建筑时只得半点。围墙和友军不计。每颗星使耐久、装甲、火力、速度、视野、射程增加基础值的 10%，三星共增加 30%。装甲越高，单次受伤越少。两三辆普通坦克分散站位、集中射击就能对抗三星坦克。可在设置中开启「受击显示伤害值」。</p>
    <h3>兵种与机动</h3><p>盟军擅长远程防空和高速穿插。苏联重甲与火箭炮擅长打击密集队列。所有单位在静止时会自动攻击能命中的敌人，遭到攻击也会还击。坦克能在行驶中开火，矿车和基地车有自卫机枪。树木、岩石与矿柱会阻挡地面部队。</p>
    <h3><i class="glyph ore-icon"></i> 采矿</h3><p>采矿车会自动往返矿区与冶炼厂。选中矿车，右键点击或轻触矿石、矿柱来指定采矿区。金矿满载收入 300，彩矿满载收入 600。金矿矿柱每 12 秒补充贫矿。彩矿没有矿柱，采完即止。</p>
    <h3>迁移基地</h3><p>基地车造价 $5,000。拖动主基地到 4×4 陆地，松开后自动收车、行驶并展开。手机长按再拖，或先点选再拖。迁移期间本部不供电，若无其他基地，建筑与防御队列暂停。点停止可改道，再点展开。战役固定指挥所不可迁移。</p>
    <h3>基地发展</h3><p>先建兵营，再建工厂和雷达。主建筑、防御、步兵、载具、海军各自独立生产。手机可在生产卡上左右滑动切换分类。点图下单。点图标右上角的 × 每次撤销一个同类订单，优先撤最后排队的。点下方进度条或清单按钮可逐项撤销，右键点生产卡撤销最后一件同类订单。长按或悬停图标查看详情。拥有 2、3、4 座同类生产建筑可分别达到 1.5、1.8、2 倍速度。点击竖向电量表查看供需。缺电时生产变慢，防御塔停火、雷达断电，建电站保持全速。点队列的 × 可取消队首并退款。点维修站看覆盖范围。</p>
    <h3>出兵与布防</h3><p>有多座同类兵营、工厂、船坞或机场时，选中一座点金旗或按 Shift+B，下一支部队就优先从这里出发。围墙会向横竖 6 格内的己方墙段自动连接，按每段 $55 补差价，可切换为单段。步兵不能拆墙。坦克炮、机枪等直射火力会打在最前面的围墙上，己方和盟友的墙同样会挡住出射火力。不会自动误伤友方墙体，可用 Ctrl 加右键强拆。试着绕到侧面，或改用导弹、迫击炮、榴炮和舰载机越墙打击。出售立即生效，按剩余耐久返款。指挥中心和任务设施受保护。</p>
    <h3>战场视野</h3><p>全队已探明的区域永久可视。侦察部队撤离或雷达断电后，仍能看到新到的敌人、建筑和采矿变化。雷达能扩大侦察范围。潜艇潜航时仍需探测。</p>
    <h3>电脑与国家</h3><p>单人开局时点「电脑国家」逐席指定敌友的国家和难度，选择国家时同时确定所属阵营。局域网对局中真人选自己的国家，房主可以配置电脑。更换阵营会切换到新阵营的国家。选「随机国家」时，每局在该阵营内重新抽取。开战后本局国家固定。</p>
    <h3>多人联机</h3><p>请使用房主启动的局域网版。开房后选择“双人打两电脑”会为朋友预留席位，给敌队增加两台新兵电脑。也可自由设置 A 至 I 队。160 × 160 的陆战图最多 9 席，支持 2v2 至 4v4、1v3 与 1v8。队友共享视野、建造范围和胜负，各自管理资金、科技和生产。中途离开只会使自己投降。点战术地图下方的指挥官可定位其初始基地。</p>
    <h3>取胜条件</h3><p>单人“据点争夺”中，率先累计控站 120 秒即可获胜。所有模式都可以通过歼灭敌军取胜。摧毁对手建筑栏中的全部主建筑（含指挥中心）即淘汰该席。迁移中的主基地仍计入。防御设施和新造但尚未展开的基地车不计入。最后存活的队伍取胜。</p>
    <p class="credits">部分图标来自 <a href="https://game-icons.net/" target="_blank" rel="noopener noreferrer">Game-icons.net</a> 的 Lorc、Delapouite 和 Skoll，采用 <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener noreferrer">CC BY 3.0</a> 许可。</p>`,true)
}
function shortcuts(){
  if(mode==='shortcuts')return hide()
  if(!battle||mode)return
  const sections=[
    ['选择部队',[['Q','全军'],['I','步兵'],['K','装甲'],['N','作战舰艇'],['O','空军'],['Ctrl / ⌘ + 数字','保存编队'],['数字 × 2','定位编队']]],
    ['路线与护送',[['Shift + 右键','追加路点或跟随友军'],['Shift + R','编辑路线与撤点']]],
    ['生产建造',[[ 'Shift + 1–5','直达生产栏'],['Tab','下一栏'],['Shift + Tab','上一栏'],['Alt / ⌥ + 1–9、0','按编号生产'],['Shift + B','指定出兵建筑'],['退格','取消队尾'],['反引号','部署建筑']]],
    ['战术指挥',[['F2','战况与队伍'],['E / P','突击 / 巡逻'],['G / X','警戒 / 停止'],['T / R','抢站 / 定位'],['Z / C / V','空投 / 弹幕 / 超武'],['Shift + V','时空传送 / 铁幕'],['J / L / U','运输船 / 接兵 / 登陆'],['H','基地车 / 展开'],['Shift + M','队内标记'],['Ctrl + 右键','强攻 / 破障']]],
    ['战场视角',[['空格','切换基地'],['W A S D','移动视角'],['鼠标贴边','八向滚屏'],['− / =','缩小 / 放大'],['M / Y','战术地图 / 警报'],['反斜杠','定位所选'],['B / F','生产栏 / 全屏'],['Esc / 斜杠','关闭快捷键']]]
  ]
  const panels=sections.map(([heading,items])=>`<section><h3>${heading}</h3>${items.map(([key,name])=>`<div><kbd>${key}</kbd><span>${name}</span></div>`).join('')}</section>`).join('')
  show('shortcuts','指挥快捷键',`<div class="key-grid">${panels}</div><p>${room?'联机对局仍在进行。':'已暂停。'} 按 / 返回战场，按数字 1 左侧的反引号键部署就绪的建筑。</p>`,true)
}
function showEdgeSpeed(){
  $('edgeSpeed').disabled=!settings.edge
  for(const key of ['edgeSpeed','touchSpeed','touchInertia']){
    const value=settings[key]===0?'关闭':settings[key].toFixed(1)+'×'
    $(key).setAttribute('aria-valuetext',value)
    $(key+'Value').textContent=value
  }
}
function preferences(){
  const slider=(key,title)=>`<label class="row"><span>${title}</span><input type="range" data-setting="${key}" min="0" max="100" value="${settings[key]}"></label>`
  const check=(key,title)=>`<label class="row"><span>${title}</span><input type="checkbox" data-setting="${key}" ${settings[key]?'checked':''}></label>`
  const camera=(key,title,{min,max,step=.1})=>`<div class="row edge-setting">
    <span><label for="${key}">${title}</label> <output for="${key}" id="${key}Value"></output></span>
    <input id="${key}" type="range" data-setting="${key}" min="${min}" max="${max}" step="${step}" value="${settings[key]}">
  </div>`
  show('settings','游戏设置',`<div class="settings-controls">
    ${check('mute','全部静音')}${slider('music','战场音乐')}${slider('effects','操作与战斗音效')}${slider('voice','兵种与战场电台')}
    ${check('bars','始终显示血条')}${check('damageNumbers','受击显示伤害值')}${check('edge','鼠标移至边缘滚屏')}
    ${camera('edgeSpeed','鼠标滚屏速度',edgeSpeedRange)}
    ${camera('touchSpeed','单指拖图速度',{min:.5,max:2.5})}
    ${camera('touchInertia','松手滑行惯性',{min:0,max:2})}</div>
    <div class="sky-options"><label class="safe-choice">环境<select data-setting="weather" aria-label="战场环境">
      ${[['auto','动态'],['lite','精简'],['day','常昼']].map(([k,v])=>'<option value="'+k+'" '+(settings.weather===k?'selected':'')+'>'+v+'</option>').join('')}</select></label>
    <label class="safe-choice">顶部避让<select data-setting="clearance" id="clearance">${['auto','0','16','24','32','44','56'].map((n,i)=>'<option value="'+n+'" '+(String(settings.clearance??'auto')===n?'selected':'')+'>'+(!i?'自动':i===1?'仅系统安全区':n+' 像素')+'</option>').join('')}</select></label></div>
    <h3>单人游戏速度</h3>${seg('speed',{'0.75':'0.75×','1.0':'1×','1.5':'1.5×','2.0':'2×'},settings.speed)}
    <div class="row">${act('back','完成',true)}</div>`)
  showEdgeSpeed()
}
function pause(){
  if(!battle||battle.over)return
  if(!room)checkpoint(battle,toast,true)
  show('pause',room?'对战菜单':'战局暂停',`${room?'<p>联机战局仍在继续。</p>':''}
    <div class="stack">${act('back','继续作战',true)}${room?'':act('saveSlot','保存当前进度')}${battle.g.mission?act('wires','任务目标与支援'):''}${act('guide','作战手册')}${act('settings','游戏设置')}${act('exit','退出对局')}</div>`)
}
let reportAt=0
function situation(){
  if(mode==='situation')return hide()
  show('situation','战况总览　·　'+battle.g.factions.length+' 席',`
    <div class="report-key"><b id="report-map"></b><span id="report-clock"></span></div>
    <div class="report-resources" id="report-resources"></div>
    <section id="report-seats"></section>
    <div class="report-actions"><small>${room?'局域网对局仍在进行':'战场已暂停'} · F2</small>
      ${act('specialty','定位本国专属')}${act('back','返回战场',true)}</div>`,true)
  refreshReport()
}
function refreshReport(){
  const {g,me,player}=battle,colors=teamColors(g)
  reportAt=performance.now()
  $('report-map').textContent=g.mission?chapters[g.mission.id].place+' · '+chapters[g.mission.id].name:BATTLEFIELDS[g.seed-1]
  $('report-clock').textContent=clock(g.time)+'　'+(room?1.5:settings.speed)+'×'
  $('report-resources').innerHTML=[['电力',me.used+' / '+me.power],['兵力',$('pop').textContent],['支援',Math.floor(me.charge)+' / 100'],['资金','$'+Math.floor(me.money).toLocaleString('en-US')]]
    .map(([title,value])=>`<div><small>${title}</small><b>${value}</b></div>`).join('')
  const rows=g.factions.map((f,i)=>{
    const owner=i===player,friend=side(i,g)===battle.side,team=side(i,g)
    const nation=COUNTRIES[countryOf(g,i)]
    const cpu=g.mission&&!owner?g.mission.difficulty:g.bots?.[i]
    const peer=room?.owners?.indexOf(i)
    const offline=peer>=0&&!room.connected[peer]
    const role=owner?'你':cpu?'电脑 · '+levels[cpu][0]:room?.host===peer?'房主':'玩家'
    const status=g.eliminated[i]?'已出局':offline?'断线':owner?'我方':friend?'盟友':'敌对'
    const army=g.mission&&!owner?'德军':armies[f]===nation.name?'苏军':armies[f]
    return `<div class="commander-row ${owner?'self':friend?'friendly':'hostile'}" style="--signal:${colors[i]}">
      <strong>${slotName(g,i)}</strong><span>${role}</span><b>${nation.name}<small>${army}</small></b>
      <span class="specialty">${nation.title}</span><span>${teamName(team)}</span><em>${status}</em></div>`
  })
  const list=$('report-seats'),html=rows.join('')
  if(list.dataset.snapshot!==html){list.dataset.snapshot=html;list.innerHTML=html}
}
function turningPoints(events=[]){
  if(!events.length)return ''
  return `<section class="turning-points" aria-label="战局转折">${events.map(e=>
    `<div><time>${clock(e.time)}</time><span>${e.label}</span><small>${e.x==null?'':'坐标 '+e.x+' · '+e.y}</small></div>`
  ).join('')}</section>`
}
function result(){
  if(battle.g.mission){
    stopStory()
    return debrief(show,battle.g)
  }
  const won=battle.g.winner===side(battle.player,battle.g)
  const custom=battle.g.mode==='custom',host=room&&(room.host??0)===room.player
  const g=battle.g, colors=teamColors(g)
  const recap=custom?g.teams.map((t,i)=>`<div class="outcome" style="--signal:${colors[i]}"><b>${slotName(g,i)}</b><span>${teamName(t)}</span>${COUNTRIES[countryOf(g,i)].name}<span>${i===battle.player?'你':g.bots?.[i]?levels[g.bots[i]][0]+'电脑':'玩家'}</span>${t===g.winner?'胜利':g.winner===-1?'平局':'战败'}</div>`).join(''):''
  $('alert').hidden=true
  if(battle.g.winner!==-1)radio(won?'win':'defeat',5)
  const stats=battle.me.stats
  const difficulties=[...new Set(g.bots?.filter(Boolean))]
  const difficultyLabel=difficulties.length>1?'混合难度':levels[difficulties[0]??ai][0]+'难度'
  show('result',battle.g.winner===-1?'战局平局':won?'作战胜利':'作战失败',`<p>${BATTLEFIELDS[battle.g.seed-1]||'断桥河谷'}　·　${clock(battle.g.time)}　·　${armies[battle.faction]} · ${COUNTRIES[battle.country].name}　·　${room?(room.mode==='coop'?'合作迎敌':'局域网对战'):difficultyLabel}</p>
    ${battle.g.control?`<p>据点争夺　我方 ${Math.floor(battle.g.control.scores[0])} 秒　/　敌方 ${Math.floor(battle.g.control.scores[1])} 秒</p>`:''}
    ${stats?`<div class="results">${Object.entries({income:'总收入',built:'建造',trained:'生产',destroyed:'摧毁',lost:'损失'}).map(([k,l])=>`<div><small>${l}</small><b>${stats[k].toLocaleString()}</b></div>`).join('')}</div>`:''}
    ${turningPoints(battle.me.highlights)}${recap}${room&&!host?'<p>等待房主发起下一局。</p>':''}
    <div class="row">${act('leave','返回主菜单')}${host?act('reopen','返回房间'):''}${room?(host?act('start','再战一局',true,!(room.canStart??room.connected.every(Boolean))):''):act('deploy','再战一局',true)}</div>`,false,'')
}
// Let the browser present the order before building a large isometric map.
// LAN snapshots must remain synchronous so that a later packet cannot race it.
async function deployLocal(create,view=null){
  const plate=document.createElement('div')
  plate.className='preparing'
  plate.setAttribute('role','status')
  plate.innerHTML='<span><i></i>正在展开战术地图</span>'
  document.body.append(plate)
  const screen=mode
  try{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))
    if(mode!==screen||room)return
    const state=create()
    const red=state.factions[0]==='soviet'
    const first=state.entities.find(e=>e.owner===0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility)
    const call=first&&warmRole(state.factions[0],first.type)
    const cards=(red?['portraits-red','reinforce-red']:['portraits','reinforce-blue']).map(file=>{
      const href='assets/'+file+'.webp'
      // A preload is consumed by the CSS request, even on no-store hosts.
      // A separate Image.decode() here can trigger two full downloads.
      return new Promise(done=>{
        let link=document.querySelector('link[rel=preload][href="'+href+'"]')
        if(link){
          if(link.dataset.ready||performance.getEntriesByName(link.href).length)return done()
        }else{
          link=document.createElement('link')
          Object.assign(link,{rel:'preload',as:'image',href,fetchPriority:'high'})
        }
        link.onload=link.onerror=()=>{link.dataset.ready=1;done()}
        if(!link.isConnected)document.head.append(link)
      })
    })
    // Prepare the starting squad's calls under the existing time limit. Connectivity problems must never
    // prevent a local game with readable labels and working controls.
    await Promise.race([Promise.all([...cards,call]),new Promise(done=>setTimeout(done,3000))])
    if(mode===screen&&!room)begin(state,0,0,view)
  }finally{plate.remove()}
}
function begin(state,player=0,round=0,view=null){
  hide()
  battle?.destroy()
  menu.hidden=true
  game.hidden=false
  game.classList.remove('fold')
  battle=new Battle(state,player,round,room?c=>net.send(c):null,toast)
  connection()
  const first=battle.mine.find(e=>DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility)
  if(first)warmRole(battle.faction,first.type)
  musicOn(true)
  if(view){
    restoreView(battle,view)
    startMission(battle,show,true)
    battle.world.paint(battle,0)
    if(state.mission?.replyBy&&!mode)orders(show,battle)
    toast('进度已恢复 · '+clock(state.time))
    return
  }
  startMission(battle,show)
  if(state.mission)return
  if(state.winner==null){
    if(state.time>4)toast('已恢复对局 · '+clock(state.time))
    else{
      radio('start',1)
      if(state.fleetStart){
        battle.catalog('navy')
        battle.button('locateFerry')
        const corner=state.corners?.[player]??0
        battle.world.pan([70,-70,-26,26][corner]*battle.world.zoom,[-48,48,-54,54][corner]*battle.world.zoom)
        toast('点“接兵”装载部队 · 点“登陆”指定海岸',4200)
      }else toast(state.mode==='custom'?slotName(state,player)+' · '+teamName(battle.side)+' · 打开战术地图查看队伍':state.mode==='coop'?'与队友共享视野和建造范围':state.control?'全军 → 抢站 · 累计控站 120 秒获胜':state.beacon.disabled?'先造兵营和工厂 · 摧毁敌方所有主建筑获胜':'全军 → 抢站 · 支援恢复加快 20%')
    }
  }
}
function refreshTools(){
  const dedicated=independentWindow(), full=dedicated||isFull()
  const label=dedicated?'退出说明':full?'退出全屏':'全屏'
  document.querySelectorAll('[data-act=full]:not(#rotate button)').forEach(b=>{
    b.innerHTML=icon(full?'shrink':'full')+`<span>${label}</span>`
    b.setAttribute('aria-label',label)
    b.setAttribute('aria-pressed',String(full))
    b.title=dedicated?exitHint:label+' (F)'
  })
  document.querySelectorAll('[data-act=audio]').forEach(b=>b.innerHTML=icon(settings.mute?'mute':'sound'))
}
function fullscreen(){
  if(independentWindow())return toast(exitHint,4800)
  return toggleScreen(reason=>{
    const action=isAppleMobile()?'用 Safari 的“共享”添加到主屏幕，选择“作为网页 App 打开”。':
      isAppleDesktop()?'在 Mac 上按 Fn + F，或从 Chrome 的“显示”菜单进入全屏。若仍显示标签页，取消勾选“在全屏模式下始终显示工具栏”。':'请尝试按 F11，或使用浏览器菜单中的全屏按钮。'
    if(mode&&mode!=='pause'||matchMedia('(orientation:portrait) and (pointer:coarse)').matches)return toast(reason+' · '+action)
    show('fullscreen',reason,`<p>${action}</p>${act('retryFull','重试全屏',true)}${act('back','返回')}`)
  })
}
// Handle both toolbar buttons before general UI handlers and audio feedback.
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act="full"],[data-act="retryFull"]')
  if(!b)return
  e.stopImmediatePropagation()
  if(b.dataset.act==='retryFull')hide()
  fullscreen()
},true)
async function handle(b){
  const {act:key,value}=b.dataset
  switch(key){
    case 'saves':return savedGames()
    case 'savePage':return savedGames(value==='old')
    case 'resumeSlot':{
      try{
        const {game,view}=await loadSlot(value)
        if(mode==='saves'&&!battle&&!room)return deployLocal(()=>game,view)
      }catch{toast('无法恢复该存档，请查看版本与浏览器存储权限')}
      return
    }
    case 'saveSlot':case 'overwrite':{
      const current=battle
      if(!current||room)return
      try{
        if(key==='saveSlot'){
          const old=(await slots()).find(s=>s.slot==='manual')
          if(mode!=='pause'||current!==battle)return
          if(old&&(old.matchId!==current.matchId||old.time>current.g.time)){
            show('overwrite','替换手动存档？',`<p id="oldSaveTitle"></p><p>被替换的对局会保留在「续战 → 上次对局」。</p><div class="row">${act('back','保留原档')}${act('overwrite','确认保存',true)}</div>`)
            $('oldSaveTitle').textContent=saveTitle(old)+' · '+new Date(old.at).toLocaleString()
            return
          }
        }else pause()
        if(await saveSlot(current,'manual'))toast('进度已保存 · 主菜单点「续战」恢复')
      }catch{toast('保存失败，请检查可用存储空间')}
      return
    }
    case 'campaign':
      if(battle)home()
      return brief(show)
    case 'front':case 'challenge':case 'chapter':return brief(show,key,value)
    case 'archive':return archive(show)
    case 'nextChapter':
      home()
      return brief(show,'chapter',value)
    case 'china':
      stopStory()
      return show('china','中国抗战 · 退信请转',dossier,true,'campaign')
    case 'launch':{
      const options=missionSettings()
      return prologue(show,options[0],()=>deployLocal(()=>createMission(...options)))
    }
    case 'restart':return deployLocal(()=>createMission(battle.g.mission.id,battle.g.mission.difficulty,battle.g.superWeapons,!battle.g.beacon.disabled))
    case 'wires':return orders(show,battle)
    case 'objective':return locate(battle)
    case 'goMarker':hide();return locate(battle,Number(value))
    case 'flankOrder':hide();return flankOrder(battle,Number(value))
    case 'situation':return situation()
    case 'specialty':hide();return battle.button('national')
    case 'storyAid':hide();return aid(battle)
    case 'storyRepair':hide();return aid(battle,'repair')
    case 'solo':return solo()
    case 'seed':
      if(mode==='lobby')return net.configure({seed:Number(value)})
      seed=Number(value)
      if(!supportsFleet(seed))fleetStart=false
      if(maxPlayers(seed)<9)formation='1v1'
      return solo()
    case 'faction':
      if(mode==='lobby')return net.configure({faction:value})
      faction=value
      return solo()
    case 'country':
      playerCountry[faction]=value
      return solo()
    case 'configureBots':return editBots()
    case 'randomBots':
      for(const {key,faction} of lineup().slice(1))botChoices.set(key,{...botChoices.get(key),country:'random:'+faction})
      return editBots()
    case 'resetBots':
      for(const {key} of lineup().slice(1))botChoices.delete(key)
      return editBots()
    case 'matchMode':return net.configure({mode:value})
    case 'level':
      if(mode==='lobby')return net.configure({ai:value})
      for(const choice of botChoices.values())delete choice.level
      ai=value;return solo()
    case 'formation':
      formation=value
      if(formation!=='1v1'){
        if(maxPlayers(seed)<9)seed=11
        control=fleetStart=false
      }
      return solo()
    case 'rules':control=value==='control';fleetStart=value==='fleet';if(control||fleetStart)formation='1v1';return solo()
    case 'deploy':{
      const opening=battle?.over&&!room?rematchOptions(battle.g):soloOptions()
      return deployLocal(()=>Object.assign(createGame(opening),{opening}))
    }
    case 'lan':return lan()
    case 'join':return net.join($('code').value)
    case 'create':return net.create({mode:'custom',faction,country:playerCountry[faction]})
    case 'invite':$('invitePanel').hidden=!$('invitePanel').hidden;return
    case 'preset':return net.configure({preset:value})
    case 'addBot':return net.configure({seat:Number(value),bot:room.ai||'easy'})
    case 'opening':return net.configure({fleetStart:value==='fleet'})
    case 'reopen':return net.configure({lobby:true})
    case 'copy':return copy()
    case 'start':return net.start()
    case 'guide':return guide()
    case 'arsenal':return arsenal(value)
    case 'device':return guide(value==='touch')
    case 'shortcuts':return shortcuts()
    case 'settings':return preferences()
    case 'speed':settings.speed=Number(value);updateAudio();return preferences()
    case 'pause':return pause()
    case 'back':return back()
    case 'audio':settings.mute=!settings.mute;updateAudio();return refreshTools()
    case 'exit':return show('exit','确认撤离？',`<p>${room?.mode==='coop'?'确认退出后，两位指挥官将一起投降。':room?'退出后你的席位将投降，其他队友可以继续作战。':battle.saveFailed?'自动存档不可用，离开会丢失未保存的进度。':'离开后可从主菜单「续战」恢复上次存档。'}</p><div class="row">${act('back','取消')}${act('leave','确认退出',true)}</div>`)
    case 'leave':net?.leave();return home()
    default:if(!mode)battle?.button(key,value)
  }
}
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]')
  if(!b||b.disabled)return
  if(b.dataset.act==='cancelOne'){
    b.blur()
    if(battle&&!mode){battle.cancelOne(b.dataset.item);sound('click')}
    return
  }
  if(b.dataset.act==='produce'){
    if(e.detail===0&&battle&&!mode){battle.produce(b.dataset.value);b.blur()}
    return
  }
  if(b.dataset.busy)return
  b.blur()
  sound('click')
  b.dataset.busy='1'
  try{await handle(b)}catch(err){toast(err.message);console.error(err)}
  finally{delete b.dataset.busy}
})
dialog.addEventListener('change',async e=>{
  const el=e.target
  if(mode==='botMenu'&&el.dataset.bot){
    const key=el.closest('[data-id]').dataset.id
    botChoices.set(key,{...botChoices.get(key),[el.dataset.bot]:el.value})
    sound('click')
    return editBots()
  }
  if(mode==='solo'&&el.dataset.opening){
    soloStart[el.dataset.opening]=el.value
    el.previousElementSibling.textContent=el.selectedOptions[0].textContent
    sound('click')
    return
  }
  if(mode==='solo'&&el.id==='soloRelay'){relay=el.checked;drawSolo();return}
  if(mode==='solo'&&el.id==='soloSuperWeapons'){superWeapons=el.checked;return}
  if(mode!=='lobby')return
  const update=room.mode==='custom'||el.dataset.opening||el.id==='roomSuperWeapons'||el.id==='roomRelay'?slotChange(el):el.dataset.pick?{[el.dataset.pick]:el.value}:null
  if(!update)return
  try{await net.configure(update);sound('click')}
  catch(error){if(room?.phase==='lobby')room.mode==='custom'?warRoom(room,show):lobby();toast(error.message)}
})
dialog.addEventListener('input',e=>{
  const el=e.target, key=el.dataset.setting
  if(!key)return
  if(key==='weather'){settings.weather=el.value;updateAudio();return}
  if(key==='clearance'){
    settings.clearance=el.value
    fitViewport();updateAudio();return
  }
  settings[key]=el.type==='range'?Number(el.value):el.checked
  if(key==='edge'||key==='edgeSpeed'||key==='touchSpeed'||key==='touchInertia')showEdgeSpeed()
  else if(el.type==='range'){
    settings.mute=false
    dialog.querySelector('[data-setting="mute"]').checked=false
  }
  updateAudio();refreshTools()
})
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'){
    if(mode)back()
    else if(battle&&!battle.cancel())pause()
    return
  }
  if(e.target.matches('input, select'))return
  if(battle&&(!mode||mode==='situation')&&e.code==='F2'&&!e.repeat){e.preventDefault();return situation()}
  if(battle&&(!mode||mode==='shortcuts')&&e.code==='Slash'&&!e.repeat&&!e.metaKey&&!e.ctrlKey){e.preventDefault();shortcuts();return}
  if(e.code==='KeyF'&&!e.repeat&&!e.metaKey&&!e.ctrlKey){e.preventDefault();fullscreen();return}
  if(battle&&!mode&&battle.g.mission&&e.code==='Period'&&!e.repeat&&!e.ctrlKey&&!e.metaKey){
    e.preventDefault();return locate(battle)
  }
  if(battle&&!mode)battle.key(e)
})
let screenCheck
function screenChanged(){
  refreshTools()
  requestAnimationFrame(()=>battle?.world.resize())
  clearTimeout(screenCheck)
  // Wait for the macOS fullscreen animation. Heights in CSS pixels can vary
  // with page zoom, so compare aspect ratios for a screen-sized window.
  if(isFull()&&isAppleDesktop())screenCheck=setTimeout(()=>{
    if(!isFull())return
    if(outerWidth<screen.width-32||outerHeight<screen.height-42)
      toast(pagesMode?'窗口未铺满屏幕 · 试按 Fn + F':'窗口未铺满屏幕 · 试按 Fn + F，或用项目里的 Chrome全屏.command 启动',6000)
    else if(innerHeight*screen.width/innerWidth<screen.height-45)
      toast('若仍显示标签页，在 Chrome「显示」菜单取消勾选「在全屏模式下始终显示工具栏」',6000)
  },1600)
}
desktopMode.addEventListener?.('change',screenChanged)
document.addEventListener('fullscreenchange',screenChanged)
document.addEventListener('webkitfullscreenchange',screenChanged)
window.addEventListener('pagehide',()=>{if(!room)checkpoint(battle,toast,true)})
window.addEventListener('beforeunload',e=>{
  if(!room&&battle&&!battle.over&&battle.saveFailed){e.preventDefault();e.returnValue=true}
})
document.addEventListener('visibilitychange',()=>{if(document.hidden&&!room&&!mode)pause()})
const portrait=matchMedia('(orientation:portrait) and (pointer:coarse)')
function orientationChanged(){
  if(portrait.matches&&!room&&!mode)pause()
  if(!portrait.matches&&mode==='solo')requestAnimationFrame(()=>{
    if(mode==='solo')drawSolo()
  })
}
window.addEventListener('resize',()=>{
  orientationChanged()
  if(mode==='lobby'&&room?.mode==='custom')requestAnimationFrame(()=>{
    if(mode==='lobby'&&room?.mode==='custom')warRoom(room,show)
  })
})
portrait.addEventListener?.('change',orientationChanged)
document.addEventListener('contextmenu',e=>{if(!e.target.closest('#invite,input'))e.preventDefault()})
document.addEventListener('gesturestart',e=>e.preventDefault(),{passive:false})
function frame(ms){
  const delta=Math.min(.2,(ms-clockTime)/1000)
  clockTime=ms
  if(battle&&!battle.over){
    if(portrait.matches&&!room&&!mode)pause()
    if(battle.endFrame){
      // Finish only the visible final collapse. The winning snapshot, game
      // clock, score and LAN state remain fixed while the debris settles.
      battle.world.finishTime+=(room?1.5:settings.speed)*delta
      battle.world.paint(battle,delta)
    }else if((!mode||room)&&(!paused()||battle.g.winner!=null))battle.advance(delta,ms)
    if(!room)checkpoint(battle,toast)
    if(mode==='situation'&&room&&ms-reportAt>500)refreshReport()
    if(battle.g.winner!=null){
      if(!battle.endFrame&&!mode&&!battle.reduced&&battle.world.visibleCollapse())battle.endFrame=ms+1700
      if(!battle.endFrame||battle.world.finishTime>=1.61||ms>=battle.endFrame||mode){
        battle.over=true;musicOn(false);result()
      }
    }
  }
  requestAnimationFrame(frame)
}
if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
  for(let i=0;i<36;i++){
    const p=document.createElement('i')
    const w=1+Math.random()*2
    p.style.cssText=`width:${w}px;height:${w}px;left:${22+Math.random()*75}%;top:${72+Math.random()*32}%;animation-duration:${3+Math.random()*6}s;animation-delay:-${Math.random()*10}s`
    $('sparks').append(p)
  }
}
refreshTools()
refreshSlots()
if(pagesMode){
  menu.querySelector('[data-act=campaign] span').textContent='剧情战役'
  menu.querySelector('nav').inert=false
  $('sys').textContent='单人模式'
}
if(independentWindow())toast(exitHint,4500)
requestAnimationFrame(frame)
if(net&&!await net.resume() && (invite||new URLSearchParams(location.search).has('lan')) && !mode && !battle)lan()
