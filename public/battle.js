import {observedEvent} from './vision.js'
import {dressSupport} from './payloads.js'
import {NORMAL_RATE,supportRate,secondsTo,supportTip,stationTip} from './support-clock.js'
import {portrait} from './portraits.js'
import {contact} from './contact.js'
import {updateMission} from './missions.js'
import {missionHud} from './story.js'
import {COUNTRIES,allowedSpecial,countryOf} from './countries.js'
import {repairProblem,repairCost,acceptsTarget,activeDropZones,DEFS, DEFENSE, maxHp, population, occupiedSeats, boardingParty, landingPoint, seats, canPlace, wallPlan, canProduce, step, command, SUPPORT, canSupport, expeditionLiftLock, defFor, productionRate, producerTypes as rallyTypes, productionSite, productionCostWarning, queueFor, side, allied, expansionSite, superFor,phaseFor,phasePreview,phaseReady,PHASE_TIME} from './sim.js'
import {MINIATURES,drawIcon} from './sprites.js'
import {icon, button} from './icons.js'
import {teamColors,teamName,slotName} from './livery.js'
import {World,clamp,project,building} from './world.js'
import {Minimap} from './minimap.js'
import {EdgeScroll} from './edges.js'
import {createOrePillars,cornerPoint,isLand} from './map.js'
import {warmRole,sound,settings,radio,respond,stopRadio,stopCombat} from './audio.js'


const $=id=>document.getElementById(id)
const label=(el,value)=>{if(el.textContent!==String(value))el.textContent=value}
// The dossier shows the model, while production uses painted unit portraits.
const badges=new Map()
function badge(type,faction){
  const key=faction+type
  if(!badges.has(key)){
    const canvas=document.createElement('canvas')
    canvas.width=180;canvas.height=156
    const red=faction==='soviet'
    drawIcon(canvas.getContext('2d'),type,5,2,170,146,red?'#ef5540':'#28c8db',faction,true)
    badges.set(key,canvas.toDataURL())
  }
  return badges.get(key)
}
export function miniature(type,faction){
  const i=MINIATURES.indexOf(type)
  if(i<0)return '<img class="miniature extra-model" alt="" src="'+badge(type,faction)+'">'
  const slot=i+(faction==='soviet'?40:0)
  return '<i class="miniature" style="background-position:'+slot%8*100/7+'% '+Math.floor(slot/8)*100/9+'%"></i>'
}
const vehicle=t=>DEFS[t]?.producer==='factory'
export const types={
  build:['power','barracks','refinery','factory','radar','airfield','shipyard','depot','lab'],
  defense:DEFENSE,
  unit:['rifle','rocket','mortar','heavy','commando','engineer','sharpshooter','para','radTrooper','saboteur'],
  vehicle:['scout','tank','harvester','mcv','assault','aa','arty','heli','fighter','falcon','blastCar','teslaTank','tankHunter'],
  navy:['cutter','destroyer','cruiser','transport','submarine','carrier']
}
const queueNames={build:'建造',defense:'防御',unit:'步兵',vehicle:'载具',navy:'海军'}
const baseTitles={barracks:'主兵营',factory:'主工厂',airfield:'主机场',shipyard:'主船坞'}
const setTitles={barracks:'设主营',factory:'设主厂',airfield:'设主场',shipyard:'设主港'}
const tabFor=type=>types.defense.includes(type)?'defense':queueFor(type)
const multiplier=n=>Number(n.toFixed(2))+'×'
const names={skipPoint:'跳过',route:'路线',undoPoint:'撤点',demolish:'破障',paradrop:'伞降',load:'接兵',unload:'登陆',follow:'跟随',expand:'展开',rush:'抢站',attackMove:'突击',guard:'警戒',stop:'停止',patrol:'巡逻',move:'移动',rally:'集结',sell:'出售',repair:'维修',harvest:'采矿',close:'取消',box:'框选'}
export const clock=seconds=>[Math.floor(seconds/60),Math.floor(seconds%60)].map(n=>(''+n).padStart(2,'0')).join(':')
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const center=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2})
const inside=(n,a,b)=>n>=Math.min(a,b)&&n<=Math.max(a,b)
const valid=(p,n)=>p.x>=0&&p.x<n&&p.y>=0&&p.y<n
const point=e=>{
  if(e.currentTarget!==$('view'))return {x:e.clientX,y:e.clientY}
  const {left,top}=e.currentTarget.getBoundingClientRect()
  return {x:e.clientX-left,y:e.clientY-top}
}
const branches={
  infantry:['步兵','I',d=>d.infantry],
  armor:['装甲','K',d=>!d.infantry&&!d.naval&&!d.flying],
  navy:['舰队','N',d=>d.naval],
  air:['空军','O',d=>d.flying]
}
const friendly=e=>DEFS[e.type].range>0&&!building(e)&&!DEFS[e.type].utility
const snap=(p,type)=>{
  const offset=DEFS[type].size%2/2
  return {x:Math.round(p.x-offset)+offset,y:Math.round(p.y-offset)+offset}
}

export class Battle {
  constructor(g,player,round,send,toast){
    Object.assign(this,{g,player,round,send,toast})
    this.pillars=createOrePillars(g.seed)
    $('contact').hidden=true
    this.chart(false)
    this.world=new World($('view'),g,player)
    this.mini=new Minimap($('mini'),g.seed)
    this.selected=new Set()
    this.keys=new Set()
    this.pointers=new Map()
    this.groups={}
    this.accum=0
    this.lastHUD=-200
    this.lastEvent=0
    this.lastAlarm=-30
    this.lastStrike=0
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    $('match').style.setProperty('--team',teamColors(g)[player])
    this.side=side(player,g)
    this.def=type=>defFor(this.g,this.player,type)
    this.faction=g.factions[player]
    dressSupport(this.faction)
    this.country=countryOf(g,player)
    const nation=COUNTRIES[this.country]
    label($('nation'),nation.name)
    const national=$('nation').closest('button')
    national.title=nation.name+' · 定位'+nation.title+' · 需要'+nation.tech
    national.setAttribute('aria-label',national.title)
    $('match').dataset.country=this.country
    this.super=superFor(g,player)
    this.phaseWeapon=phaseFor(g,player)
    this.phaseFrom=null
    $('phaseAction').querySelector('span').textContent=this.faction==='allies'?'时空':'铁幕'
    $('phaseAction').title=this.phaseWeapon.name+' · '+this.phaseWeapon.desc+' (Shift + V)'
    this.cards=[]
    this.exits=new Map()
    this.refunding=new Map()
    this.mobileBar=matchMedia('(max-height:510px)')
    $('ultimate').querySelector('span').textContent=this.super.name
    $('ultimate').title=this.super.desc+' (V)'
    $('match').dataset.faction=this.faction
    label($('faction'),this.faction==='soviet'?'苏联':'盟军')
    $('partner').hidden=g.mode!=='custom'&&g.mode!=='coop'
    label($('partner'),g.mode==='custom'?slotName(g,player)+' · '+teamName(this.side):player===2?'己方绿色':'友军绿色')
    $('partner').title='战术地图与队伍 (M)'
    $('lastPing').hidden=$('detachments').hidden=true
    this.hasPartner=!!this.send&&g.mode==='custom'&&g.teams.some((t,i)=>t===this.side&&i!==player&&!g.bots[i])
    this.canPing=this.hasPartner&&!g.eliminated[player]
    this.land=isLand(g.seed)
    this.catalogues=Object.fromEntries(Object.entries(types).map(([tab,list])=>[tab,list.filter(t=>
      (!g.mission?.supply||t!=='harvester'&&t!=='refinery')&&
      (g.superWeapons!==false||!['superweapon','phaseLab'].includes(t))&&allowedSpecial(this.country,t)&&(!DEFS[t].faction||DEFS[t].faction===this.faction)&&(!this.land||t!=='shipyard'&&!DEFS[t].naval))]))
    this.tabs=Object.keys(types).filter(tab=>this.catalogues[tab].length)
    $('tabs').querySelector('[data-value=navy]').hidden=this.land
    this.completed={}
    for(const [i,tab] of [...$('tabs').children].entries())tab.title=tab.textContent.trim()+' (Shift + '+(i+1)+')'
    this.abort=new AbortController()
    this.listen=(target,event,fn,opts={})=>target.addEventListener(event,fn,{...opts,signal:this.abort.signal})
    $('control').hidden=!g.control
    $('beacon').hidden=!!g.beacon.disabled
    $('orders').innerHTML=''
    $('groups').innerHTML=Array.from({length:5},(_,i)=>`<button title="长按保存编队 ${i+1}" data-act="group" data-value="${i+1}">${i+1}<b></b></button>`).join('')
    $('groups').insertAdjacentHTML('beforeend','<div id="locators"><button data-act="locators" aria-label="展开或收起载具定位" aria-expanded="true">‹</button></div>')
    $('locators').insertAdjacentHTML('beforeend','<button hidden id="findMCV" title="定位基地车 (H)" data-act="locateMCV" aria-label="定位基地车">'+icon('expand')+'<span>基地车</span></button>')
    $('locators').insertAdjacentHTML('beforeend','<button hidden id="findFerry" title="定位运输船 (J)" data-act="locateFerry" aria-label="定位运输船">'+icon('navy')+'<span>运兵</span></button>')
    $('quick').innerHTML=button('base','基地')+button('all','全军')+button('box','框选')
    $('quick').querySelector('[data-act=all]').title='全军 (Q) · 点按可按兵种筛选'
    $('queues').innerHTML=Object.keys(queueNames).map(k=>`<div class="line" id="line-${k}"><button data-act="queue" data-value="${k}"><i></i><b></b><em></em><span></span></button><button data-act="cancel" data-value="${k}" aria-label="取消${queueNames[k]}队首">${icon('close')}</button></div>`).join('')
    for(const k of Object.keys(queueNames)){
      const line=$('line-'+k)
      line.lastElementChild.title='取消队首并全额退款'
      line.lastElementChild.insertAdjacentHTML('beforebegin','<button class="manage" data-act="queueList" data-value="'+k+'" title="管理'+queueNames[k]+'队列" aria-label="管理'+queueNames[k]+'队列">'+icon('roster')+'</button>')
    }
    this.openQueue(null)
    // A tap outside the order sheet dismisses it. Keep the canvas pointer
    // alive so a drag or pinch still pans the map without giving an order.
    this.listen(window,'pointerdown',e=>{
      this.dismissPointer=null
      if(!this.queueOpen||e.target.closest('#queueList,#queues'))return
      this.openQueue(null)
      // Explicit HUD buttons still respond normally. Only the map would
      // otherwise interpret the same dismissal as a second military order.
      if(e.target===this.world.canvas)this.dismissPointer=e.pointerId
    },{capture:true})
    this.listen(window,'click',e=>{
      if(this.dismissPointer==null||!e.detail)return
      this.dismissPointer=null
      e.preventDefault()
      e.stopPropagation()
    },{capture:true})
    this.connect()
    this.catalog('build')
    this.hud()
  }
  snapshot(g){
    this.g=g
    if(g.exploration)this.world.fog.update(g)
    // A burst of cancellation taps may precede the next LAN snapshot.
    for(const [id,{queue,until}] of this.refunding){
      if(!this.me[queue+'Queue'].some(i=>i.id===id)||until<performance.now())this.refunding.delete(id)
    }
  }
  destroy(){
    this.release()
    this.abort.abort()
    this.clearFunds()
    $('placement').hidden=$('hint').hidden=true
    // Release large backing stores before allocating another battlefield on mobile.
    this.world.destroy()
    stopCombat()
    stopRadio()
    $('alarm').hidden=true
    $('catalog').replaceChildren()
  }
  release(){
    this.edges?.release()
    this.ctrlHeld=false
    this.groupPress=null;this.touchCard=null;this.draggingCatalog=false
    if(this.mapDrag?.targeting)this.aim=null
    this.mapDrag=null
    this.inertia=null;this.interacting=false
    $('gesture').hidden=true
    this.pointers.clear();this.keys.clear();this.drag=this.box=this.pinch=this.pointer=null
    clearTimeout(this.hold);clearTimeout(this.holdHint);clearTimeout(this.groupHold);clearTimeout(this.itemHold)
  }
  get me(){return this.g.players[this.player]}
  dismissReady(line,id){
    const notice=this.readyNotice
    if(notice?.line!==line||notice.id!==id)return
    if($('toast').textContent===notice.text)$('toast').hidden=true
    this.readyNotice=null
  }
  readyFor(line){
    const first=this.me[line+'Queue']?.[0]
    return (line==='build'||line==='defense')&&first?.progress===1?first.type:null
  }
  get mine(){return this.g.entities.filter(e=>e.owner===this.player)}
  get selection(){return this.mine.filter(e=>this.selected.has(e.id))}
  get forceHover(){
    if(!this.ctrlHeld||this.hover==null||this.place||this.mode||!this.pointer||!this.selected.size)return null
    if(this.selected.size===1&&this.selected.has(this.hover))return null
    if(!this.g.entities.some(e=>e.id===this.hover&&allied(e.owner,this.player,this.g)))return null
    return this.selection.some(e=>e.id!==this.hover&&this.def(e.type).range)?this.hover:null
  }
  issue(cmd){
    if(this.over||this.g.winner!=null)return false
    if(this.send){this.send(cmd);return true}
    const result=command(this.g,this.player,cmd)
    if(result!==true){this.toast(result);sound('warn');return false}
    // Terrain-dependent unit replacements can occur between simulation ticks.
    // Hit-testing must see the new HQ even if the next tap precedes the next frame.
    if(['relocate','expand','place','sell','phase'].includes(cmd.kind)){
      this.world.tick=null
      this.world.drawn=this.world.drawn.filter(e=>e.owner!==this.player).concat(this.mine)
    }
    this.lastHUD=-1
    return true
  }
  choose(units,add=false){
    $('detachments').hidden=true
    this.follow=null
    this.inertia=null
    if(!add||units.some(building)||this.selection.some(building))this.selected.clear()
    for(const e of units){
      if(e.owner!==this.player)continue
      if(add&&units.length===1&&this.selected.has(e.id))this.selected.delete(e.id)
      else this.selected.add(e.id)
    }
    this.mode=this.aim=null
    if(this.selected.size){
      sound('select')
      const selected=this.selection[0],t=selected?.type
      if(t==='hq'&&!selected.missionSite&&this.g.mission?.hq!==selected.id)
        this.toast('迁移基地 · 鼠标拖动或长按后拖动，松开选择 4×4 陆地',2700)
      if(t&&DEFS[t].kind==='unit'){
        respond(this.faction,t,this.def(t).name)
      }
    }
    this.orders()
  }
  answer(action,type=this.selection[0]?.type){
    if(type&&DEFS[type].kind==='unit')respond(this.faction,type,this.def(type).name,action)
  }
  group(n,save=false){
    const current=this.selection
    if(save){
      if(!current.length)return this.toast('先选择要编组的部队')
      this.groups[n]=current.map(e=>e.id)
      this.toast(`编队 ${n} 已保存 · ${current.length} 个单位`)
      return
    }
    const units=this.mine.filter(e=>this.groups[n]?.includes(e.id))
    if(units.length){
      this.choose(units)
      if(this.lastGroup===n&&performance.now()-this.groupTime<420)this.world.cam=project(units[0])
      this.lastGroup=n;this.groupTime=performance.now()
    }else this.toast('选中部队，长按数字保存编队')
  }
  openQueue(key){
    this.queueOpen=key
    this.queueSignature=''
    $('queueList').hidden=!key
    this.refundNote=null
    if(key){$('toast').hidden=true;this.drawQueue()}
  }
  drawQueue(){
    const key=this.queueOpen,items=this.me[key+'Queue']
    if(!items?.length)return this.openQueue(null)
    const panel=$('queueList'),signature=items.map(i=>i.id+':'+i.type).join(',')
    if(signature!==this.queueSignature){
      const scroll=this.queueSignature?panel.querySelector('section').scrollTop:0
      this.queueSignature=signature
      panel.innerHTML='<header>'+queueNames[key]+'队列 · '+items.length+'<button data-act="dismissQueue" aria-label="关闭队列">'+icon('close')+'</button></header><section>'+items.map(({type,id},index)=>{
        const d=this.def(type)
        return '<div><em>'+(index+1)+'</em><b>'+d.name+'</b><small>+$'+d.cost+'</small><button data-act="refund" data-value="'+key+'/'+index+'/'+id+'" aria-label="取消第'+(index+1)+'项'+d.name+'">撤销</button></div>'
      }).join('')+'</section><footer role="status">撤销即退回全部造价</footer>'
      panel.querySelector('section').scrollTop=scroll
    }
    const note=this.refundNote
    label(panel.querySelector('footer'),note&&performance.now()<note.until?note.text:'撤销即退回全部造价')
    panel.querySelector('em').textContent=this.readyFor(key)?'就绪':Math.floor(items[0].progress*100)+'%'
  }
  cancelOne(type){
    const key=queueFor(type),items=this.me[key+'Queue']
    for(let index=items.length-1;index>=0;index--){
      const item=items[index]
      if(item.type===type&&!this.refunding.has(item.id))return this.cancelItem(key,index,item.id)
    }
  }
  cancelItem(key,index,itemId){
    const items=this.me[key+'Queue']
    if(Number.isFinite(itemId))index=items.findIndex(i=>i.id===itemId)
    const item=items[index]
    if(!item||this.refunding.has(item.id))return
    if(index===0&&this.place&&key===queueFor(this.place))this.place=this.ghost=null
    if(this.issue({kind:'cancel',queue:key,index,itemId:item.id})){
      this.dismissReady(key,item.id)
      if(this.send)this.refunding.set(item.id,{queue:key,until:performance.now()+3500})
      const d=this.def(item.type)
      const text=(this.send?'申请撤销 ':'已撤销 ')+d.name+' · 退款 $'+d.cost
      if(this.queueOpen&&this.me[this.queueOpen+'Queue'].length){
        this.refundNote={text,until:performance.now()+2400}
        this.drawQueue()
      }else this.toast(text)
      this.hud()
    }
  }
  cancel(){
    if(this.drag?.relocating){this.drag=null;this.box=null;return true}
    if(this.queueOpen){this.openQueue(null);return true}
    $('detachments').hidden=true
    if(!$('chart').hidden){this.chart(false);return true}
    if(this.place||this.mode){
      this.phaseFrom=this.phaseRisk=null
      this.place=this.mode=this.ghost=this.aim=null
      this.orders()
      return true
    }
    if(this.selected.size){this.choose([]);return true}
    return false
  }
  orders(){
    const maintaining=this.mode==='maintenance'
    $('maintenance').setAttribute('aria-pressed',String(maintaining))
    const units=this.selection,e=units[0],support=this.mode==='super'?this.super:SUPPORT[this.mode],landing=this.mode==='unload'&&e?.type==='transport',block=maintaining||!!this.place||!!support||landing
    if(!e&&!block&&this.mode!=='box'){
      if(this.mode==='unload')this.chart(false)
      this.mode=null
    }
    $('placement').hidden=!block
    $('orders').hidden=$('quick').hidden=block
    $('quick').querySelector('[data-act=box]').classList.toggle('active',this.mode==='box')
    const stuck=units.filter(u=>u.routeBlocked)
    const canSet=units.length===1&&this.exits.has(e.type)
    const preferred=canSet&&this.exits.get(e.type)===e.id
    const key=[this.place,this.singleWall,!!this.phaseFrom,this.mode,e?.id,e?.type,canSet,preferred,e?.missionSite,e?.missionLabel,units.length,!!stuck.length,!!e?.repairing,e&&building(e)&&['attack','demolish'].includes(e.order)].join('/')
    if(key!==this.orderKey){
      this.orderKey=key
      $('orders').scrollLeft=0
      if(block){
        if(maintaining){
          $('placement').innerHTML='<strong>点建筑付费维修 · 再点停修</strong>'+button('close','退出')
        }else if(this.mode==='phase'){
          const first=this.faction==='allies'&&!this.phaseFrom
          const prompt=this.faction==='soviet'?'铁幕 · 选保护区':first?'① 选传送区':'② 选落点'
          $('placement').innerHTML='<strong>'+prompt+'</strong>'+button('chart','地图','map')+
            (this.phaseFrom?button('relock','重选','route'):'')+button('confirm',first?'锁定':'施放','check')+button('close','取消')
        }else if(this.place==='wall'){
          $('placement').innerHTML='<strong></strong>'+button('wallMode',this.singleWall?'连墙':'单段','wallMode')+button('confirm','部署','check')+button('close','取消')
          $('placement').querySelector('[data-act=wallMode]').title=this.singleWall?'开启自动连墙':'关闭自动连墙，只部署一段'
          this.wallQuote=null
          this.previewWall()
        }else $('placement').innerHTML=landing?'<strong>登陆 · 指定陆地</strong>'+button('chart','地图','map')+button('confirm','登陆','check')+button('close','取消'):support?`<strong>${support.name} · ${support.friendlyFire?'半径 '+support.radius+' 格':'选择目标'}</strong>`+button('confirm','确认','check')+button('close','取消'):`<strong>${this.def(this.place).name} · 选择空地</strong>`+button('confirm','部署','check')+button('close','取消')
      }else if(!e){
        $('orders').innerHTML=this.mode?button('close','取消'+names[this.mode]):''
      }else{
        let actions
        if(building(e)){
          actions=rallyTypes.includes(e.type)?['rally','repair']:['repair']
          if(['attack','demolish'].includes(e.order))actions.unshift('stop')
          if(e.type==='airfield'&&this.country==='usa')actions.unshift('paradrop')
          if(canSet)actions.unshift('primary')
          if(e.type!=='hq'&&!e.missionSite)actions.push('sell')
        }else if(units.every(u=>u.type==='engineer'))actions=['stop']
        else if(units.every(u=>u.type==='harvester')) actions=['harvest','stop']
        else if(units.length===1&&e.type==='transport')actions=['load','unload','follow','stop']
        else if(units.length===1&&e.type==='mcv')actions=e.missionProtected?['guard','stop']:['expand','guard','stop']
        else actions=this.g.beacon.disabled||units.every(u=>DEFS[u.type].naval||DEFS[u.type].flying)?['attackMove','patrol','guard','stop']:['rush','attackMove','patrol','guard','stop']
        if(units.some(u=>this.def(u.type).range&&!this.def(u.type).airOnly)){
          actions.push('demolish')
        }
        if(!building(e))actions=this.mode==='route'?['route','undoPoint','stop']:[...actions,'route']
        if(stuck.length&&!(e.packedHQ&&e.order==='relocate'))actions.unshift('skipPoint')
        $('orders').innerHTML=`<div class="summary"><b>${units.length===1?e.missionSite||(e.missionProtected?icon('convoy')+(e.missionLabel||'任务车'):this.def(e.type).name):`已选择 ${units.length}`}</b><small></small></div>`+
          [...actions,'close'].map(a=>button(a,a==='primary'?(preferred?baseTitles:setTitles)[e.type]:a==='route'&&this.mode==='route'?'完成':a==='repair'&&e.repairing?'停止维修':names[a],a==='rush'?'tower':a==='paradrop'?'drop':a)).join('')
        for(const btn of $('orders').querySelectorAll('button')){
          if(btn.dataset.act==='primary'){
            btn.setAttribute('aria-pressed',String(preferred))
            btn.title='设为'+baseTitles[e.type]+' · 已排队部队也优先从这里出发 (Shift + B)'
          }
          const hint={skipPoint:'跳过受阻路点 · 仅对受阻部队生效',route:'路线 · 追加路点或点友军护送 (Shift + R)',undoPoint:'撤回最后一个路点',attackMove:'突击 · 坦克遇敌停车，清场继续。点敌锁定 (E)',demolish:'破障 · 只攻击树木或桥面',guard:'警戒 · 留守并响应附近建筑求援 (G)',stop:'停止 · 取消当前指令 (X)'}[btn.dataset.act]
          if(hint)btn.title=hint
        }
        $('orders').querySelector(`[data-act="${this.mode}"]`)?.classList.add('active')
      }
    }
    if(!block&&e&&building(e)){
      const sell=$('orders').querySelector('[data-act=sell]')
      if(sell){
        const refund=e.fieldIssued?'立即拆除借调建筑 · 不退款':'立即出售 · 返还 $'+Math.floor(.5*this.def(e.type).cost*e.hp/this.def(e.type).hp)
        if(sell.title!==refund)sell.title=refund
      }
    }
    if(units.length===1&&e.type==='mcv'&&!e.missionProtected){
      this.site=expansionSite(this.g,e)
      const btn=$('orders').querySelector('[data-act=expand]')
      if(btn)btn.classList.toggle('can-expand',!!this.site)
    }else this.site=null
    const el=$('orders').querySelector('small')
    if(el&&units.length===1&&e.packedHQ&&e.routeBlocked)return label(el,'选址受阻 · 拖动改道')
    if(el&&stuck.length)return label(el,units.length===1?'路线受阻 · 待开路':stuck.length+' 支受阻')
    if(el&&units.length===1&&e.packedHQ&&e.order==='relocate')return label(el,'迁移 · 到达后展开')
    if(el&&units.length===1&&e.mineBlocked)return label(el,'无路采矿')
    if(units.length===1&&e.type==='transport'&&el){
      const used=occupiedSeats(e)
      const title=e.order==='loading'?'接兵中':e.order==='unload'?'登陆中':used?'载员':'空舱'
      const infantry=e.cargoTypes.filter(t=>seats(t)===1).length
      label(el,used&&e.order==='guard'?'兵 '+infantry+'  车 '+(e.cargoTypes.length-infantry):title+' '+used+'/8')
      const buttons=$('orders')
      buttons.querySelector('[data-act=load]')?.classList.toggle('can-expand',!used)
      buttons.querySelector('[data-act=unload]')?.classList.toggle('can-expand',used>0&&e.order!=='loading')
      return
    }
    if(units.length===1&&el&&e.missionProtected)return label(el,'护送 · '+Math.ceil(e.hp)+'/'+maxHp(this.g,e))
    if(units.length===1&&el&&e.unloadBlocked)return label(el,'无路卸货')
    if(units.length===1&&e.type==='engineer'&&el)return label(el,e.order==='engineer'?'赶赴抢修':'点受损建筑或桥')
    if(units.length===1&&e.type==='submarine'&&el)return label(el,e.revealedUntil>this.g.time?'暴露 '+Math.ceil(e.revealedUntil-this.g.time)+' 秒':'潜航 · 鱼雷')
    if(units.length===1&&e.type==='carrier'&&el){
      const flights=this.g.flights.filter(f=>f.carrier===e.id).length
      return label(el,flights?'出动 '+flights+' 架':'舰载机待命')
    }
    if(el&&e)label(el,units.length===1?
      (e.type==='mcv'?(this.site?'可展开':'需要空地'):e.type==='harvester'?`矿 ${Math.round(e.cargo)}/300${e.gems?' · 彩 '+Math.round(e.gems):''}`:`${'★'.repeat(e.rank||0)} ${Math.ceil(e.hp)}/${maxHp(this.g,e)}`):
      `${Math.ceil(100*units.reduce((v,u)=>v+u.hp,0)/units.reduce((v,u)=>v+maxHp(this.g,u),0))}% HP`)
  }
  catalog(tab){
    if(!this.tabs.includes(tab))return
    this.tab=tab
    this.line=queueFor(types[tab][0])
    $('hint').hidden=true
    for(const el of $('tabs').children)el.classList.toggle('active',el.dataset.value===tab)
    $('catalog').dataset.tab=tab
    $('catalog').innerHTML=this.catalogues[tab].map(t=>`<div class="production-card"><button data-act="produce" data-value="${t}" aria-label="${this.def(t).name}">${portrait(t,this.faction)}<i class="sweep" hidden></i><div class="item-name">${t==='transport'?'<span class="long-name">'+this.def(t).name+'</span><span class="short-name">两栖运输船</span>':this.def(t).name}<small>$${this.def(t).cost}</small></div><i class="lock" hidden>${icon('lock')}</i><b class="count" hidden></b><i class="mark" hidden></i></button><button type="button" hidden class="cancel-one" data-act="cancelOne" data-item="${t}" aria-label="取消一个${this.def(t).name}" title="撤销最后一个${this.def(t).name}并退款">${icon('close')}</button></div>`).join('')
    if(tab==='navy'){
      $('catalog').insertAdjacentHTML('beforeend',`<section class="naval-guide">${this.g.seed===3?'<b>赤沙盆地 · 陆战区</b>':'<button data-act="dockyard" aria-label="定位船坞">船坞</button><button data-act="locateFerry">运兵船</button><button data-act="fleet">舰队</button>'}</section>`)
    }
    this.cards=[...$('catalog').querySelectorAll('[data-act=produce]')]
    this.cards.forEach((el,i)=>{
      if(i>9){el.title='生产'+this.def(el.dataset.value).name;return}
      const digit=(i+1)%10
      el.title='Alt + '+digit+' · 生产'+this.def(el.dataset.value).name
      el.insertAdjacentHTML('beforeend','<kbd>'+digit+'</kbd>')
    })
    $('catalog').scrollTop=0
    this.focusCard=this.tab==='vehicle'?'tank':this.tab==='navy'?'destroyer':this.tab==='defense'&&this.g.superWeapons!==false?'superweapon':types[tab][0]
    this.intelKey=''
    this.lastHUD=-200
    this.hud()
  }
  productionReason(type,why){
    const d=this.def(type)
    if(why==='资金不足')return productionCostWarning(this.g,this.player,type)
    if(typeof why!=='string'||!why.startsWith('需要'))return why
    const mine=this.mine
    const missing=[d.producer||'hq',...d.requires].filter(t=>
      !(this.g.mission?.supply&&t==='refinery')&&!mine.some(e=>e.type===t&&e.hp>0))
    return missing.length?'需要'+missing.map(t=>this.def(t).name).join('、'):why
  }
  showInfo(type,hint=false,y=0){
    const d=this.def(type),rate=productionRate(this.g,this.player,type)
    const ok=this.productionReason(type,canProduce(this.g,this.player,type))
    const key=[type,rate,ok].join('/')
    if(!hint&&key===this.intelKey)return
    const data=`${Math.round(10*d.time/(rate||1))/10} 秒${rate&&rate!==1?' · '+multiplier(rate):''}${d.power?' · 电力 '+(d.power>0?'+':'')+d.power:''}`
    const html=`<header>${miniature(type,this.faction)}<div><strong>${d.name}</strong><small>$${d.cost} · ${data}</small></div></header><p>${d.desc}</p>${ok===true?'':'<b>'+ok+'</b>'}`
    const el=hint?$('hint'):$('intel')
    el.innerHTML=html
    if(hint){
      el.hidden=false
      el.style.right=($('dock').offsetWidth+8)+'px'
      el.style.top=Math.max(3,Math.min(y-34-document.body.getBoundingClientRect().top,document.body.clientHeight-el.offsetHeight-6))+'px'
    }else this.intelKey=key
  }
  clearFunds(){
    clearTimeout(this.fundsTimer)
    this.fundsTimer=null
    this.shortCard?.classList.remove('no-credit')
    this.shortCard=null
    for(const el of [$('money'),$('reserve')])el.parentNode.classList.remove('no-credit')
  }
  shortFunds(type,warning=productionCostWarning(this.g,this.player,type)){
    // The card and cash readout remain marked even if a combat alert
    // replaces the toast. Keep the cancel-one control usable throughout.
    this.clearFunds()
    this.shortCard=this.cards.find(c=>c.dataset.value===type)
    this.shortCard?.classList.add('no-credit')
    for(const el of [$('money'),$('reserve')])el.parentNode.classList.add('no-credit')
    this.fundsTimer=setTimeout(()=>this.clearFunds(),1650)
    this.toast(warning,3000)
    const now=performance.now()
    if(!this.lastFundsAt||now-this.lastFundsAt>1000){
      this.lastFundsAt=now
      radio('money',1)
      sound('warn')
    }
  }
  produce(type){
    const line=queueFor(type),building=DEFS[type].kind==='building'
    if(type===this.readyFor(line))return this.button('queue',line)
    this.focusCard=type
    const why=canProduce(this.g,this.player,type)
    if(why===true&&this.issue({kind:building?'build':'train',type})){
      if(this.fundsTimer)this.clearFunds()
      if(!building)warmRole(this.faction,type)
      sound('click')
      const el=this.cards.find(b=>b.dataset.value===type)
      if(el&&!this.reduced)el.animate?.([{outline:'2px solid #ffed87',outlineOffset:'-2px'},{outline:'2px solid transparent',outlineOffset:'-2px'}],{duration:230})
    }else if(why==='资金不足'){
      this.shortFunds(type)
    }else if(why!==true){
      this.toast(this.productionReason(type,why)+' · '+this.def(type).name)
      sound('warn')
    }
    this.hud()
  }
  previewYard(){
    const w=this.world,center=w.from({x:w.w/2,y:w.h/2})
    let best=null,score=Infinity
    const ground=w.terrain.map
    for(let i=0;i<ground.length;i++){
      if(ground[i]!=='water')continue
      const x=i%this.g.size+.5,y=Math.floor(i/this.g.size)+.5
      const distance=(x-center.x)**2+(y-center.y)**2
      if(distance>=score||!canPlace(this.g,this.player,'shipyard',x,y))continue
      best={x,y};score=distance
    }
    if(!best)return this.toast('船坞需覆盖至少 3 格水面 · 可用基地车在岸边扩建')
    w.cam=project(best)
    this.pointer=null
    this.ghost=best
    this.toast('已定位可建水域 · 可更换位置或点部署确认')
  }
  hud(){
    const me=this.me,g=this.g,mine=this.mine
    if(g.eliminated[this.player]&&!this.out){
      this.out=true
      this.canPing=false
      this.place=this.ghost=null
      this.choose([])
      this.toast('主建筑已全部摧毁 · 你已出局，可以继续观战',5400)
    }
    // Only show the preferred exit while a meaningful choice exists.
    this.exits.clear()
    const seen=new Set()
    for(const e of mine){
      if(!rallyTypes.includes(e.type)||e.hp<=0)continue
      if(seen.has(e.type)&&!this.exits.has(e.type))
        this.exits.set(e.type,productionSite(g,this.player,e.type)?.id)
      seen.add(e.type)
    }
    const ids=new Set(mine.map(e=>e.id))
    for(const n of this.selected)if(!ids.has(n))this.selected.delete(n)
    $('findFerry').hidden=!mine.some(u=>u.type==='transport')
    const stranded=mine.find(u=>u.unloadBlocked)
    if(stranded&&!this.harvestBlocked)this.toast('矿车无路卸货 · 打开矿厂入口或另建矿厂',3400)
    this.harvestBlocked=!!stranded
    const noMine=mine.some(u=>u.mineBlocked),noPath=mine.some(u=>u.routeBlocked)
    if(noMine&&!this.noMine)this.toast('矿车无路采矿 · 打通道路或指定其他矿区',3400)
    if(noPath&&!this.noPath)this.toast('路线受阻 · 可修桥、改令或跳过受阻路点',3400)
    this.noMine=noMine;this.noPath=noPath
    $('findMCV').hidden=!mine.some(u=>u.type==='mcv'&&!u.missionProtected)
    for(const el of $('groups').querySelectorAll('[data-act=group]')){
      const n=el.dataset.value
      const count=this.groups[n]?.filter(i=>ids.has(i)).length||0
      label(el.querySelector('b'),count||'')
      el.classList.toggle('active',count>0)
    }
    label($('clock'),clock(g.time))
    const balance=Math.floor(me.money).toLocaleString('en-US')
    label($('money'),balance);label($('reserve'),balance)
    const pop=population(g,this.player)
    label($('pop'),pop+'/90')
    $('strength').classList.toggle('near',pop>=80)
    const grid=me.used+'/'+me.power
    if(grid!==this.lastGrid){
      this.lastGrid=grid
      label($('power'),grid)
      const capacity=Math.max(180,Math.ceil(Math.max(me.power,me.used)/100)*100)
      const meter=$('meter')
      meter.style.setProperty('--supply',me.power/capacity*100+'%')
      meter.style.setProperty('--demand',me.used/capacity*100+'%')
      meter.classList.toggle('low',me.used>me.power)
      meter.classList.toggle('near',me.used<=me.power&&me.used>me.power*.85)
      meter.title='发电 '+me.power+' · 用电 '+me.used+' · 余量 '+(me.power-me.used)
    }
    const energy=Math.floor(me.charge),b=g.beacon,station=$('beacon')
    const rate=supportRate(b,this.side)
    label($('energy'),energy)
    if(energy!==this.energy){
      $('charge').style.setProperty('--level',energy+'%')
      if(this.energy<60&&energy>=60&&!expeditionLiftLock(g,this.player,'drop')){radio('charged');this.toast('空投就绪 · 在视野内投送坦克和步兵')}
      if(this.energy<80&&energy>=80){sound('ready');this.toast('弹幕就绪 · 瞄准敌军集结处')}
      this.energy=energy
    }
    for(const el of $('support').querySelectorAll('[data-act=support]')){
      const kind=el.dataset.value,d=SUPPORT[kind],lock=expeditionLiftLock(g,this.player,kind)
      const available=!lock&&energy>=d.cost
      if(kind==='phase')continue
      if(kind!=='super'){
        const wait=secondsTo(d.cost,me.charge,rate),lifts=kind==='drop'?g.mission?.supply?.lifts:null
        const status=lock?(lock.includes('首令')?'首令后':'无架次'):wait?wait+'秒':lifts!=null?'余'+lifts+'次':'就绪'
        label(el.querySelector('small'),status)
        el.classList.toggle('boosted',!lock&&rate>NORMAL_RATE&&!available)
        const title=lock||supportTip(d,me.charge,rate)+(lifts!=null?' · 余 '+lifts+' 架次':'')+(kind==='drop'?' (Z)':' (C)')
        if(el.title!==title)el.title=title
      }
      el.classList.toggle('active',kind===this.mode)
      el.classList.toggle('available',available)
      el.classList.toggle('unavailable',!available)
      el.style.setProperty('--fill',lock?0:Math.min(1,energy/d.cost))
    }
    const battery=mine.find(e=>e.type==='superweapon'),ultimate=$('ultimate')
    ultimate.hidden=!battery
    const charged=me.superCharge>=100
    if(battery){
      const off=me.used>me.power||battery.disabledUntil>g.time
      const status=off?'暂停':charged?'就绪':Math.ceil((100-me.superCharge)*.9)+'s'
      label(ultimate.querySelector('small'),status)
      ultimate.classList.toggle('available',!off&&charged)
      ultimate.classList.toggle('unavailable',off||!charged)
      ultimate.style.setProperty('--fill',me.superCharge/100)
      if(!off&&charged&&!this.armed){this.toast(this.super.name+'就绪 · 选择目标区域');sound('armed')}
      this.armed=!off&&charged
    }else if(this.mode==='super')this.cancel()
    const phase=mine.find(e=>e.type==='phaseLab'),plate=$('phaseAction')
    plate.hidden=!phase
    if(phase){
      const energy=me.phaseCharge||0,off=me.used>me.power||phase.disabledUntil>g.time
      const ready=!off&&energy>=100
      label(plate.querySelector('small'),off?'暂停':ready?'就绪':Math.ceil((100-energy)*PHASE_TIME/100)+'秒')
      plate.style.setProperty('--fill',energy/100)
      plate.classList.toggle('active',this.mode==='phase')
      plate.classList.toggle('available',ready)
      plate.classList.toggle('unavailable',!ready)
      if(ready&&!this.phaseArmed){this.toast(this.phaseWeapon.name+'就绪 · Shift + V');sound('armed')}
      this.phaseArmed=ready
    }else{
      this.phaseArmed=false
      if(this.mode==='phase')this.cancel()
    }
    this.showInfo(this.focusCard)
    const who=b.capturing??b.owner
    label(station.querySelector('small'),b.contested?'交战':b.capturing!=null?Math.floor(100*b.progress)+'%':b.owner==null?'中立':b.owner===this.side?'加速':'敌方')
    station.style.setProperty('--fill',b.capturing!=null?b.progress:b.owner!=null?1:0)
    station.style.setProperty('--bar',who==null?'#ffd46b':who===this.side?'#84e8cb':'#ff8775')
    $('power').parentElement.classList.toggle('bad',me.used>me.power)
    if(!this.short&&me.used>me.power){radio('power',2);this.toast('电力不足 · 防御塔停火，雷达受限，优先建电站')}
    this.short=me.used>me.power
    if(g.control){
      const [us,them]=g.control.scores.map(Math.floor)
      label($('control').firstElementChild,us)
      label($('control').lastElementChild,them)
      if(this.controlScore?.[1]<90&&them>=90){
        this.toast('敌军只差 30 秒 · 立即抢站打断计时')
        sound('siren')
      }else if(this.controlScore?.[0]<90&&us>=90)this.toast('再控制 30 秒获胜 · 守住中继站！')
      this.controlScore=[us,them]
    }
    for(const line of ['build','defense']){
      const next=this.readyFor(line),id=next&&me[line+'Queue'][0].id
      if(this.completed[line]!==id){
        this.dismissReady(line,this.completed[line])
        if(next){
          const text=this.def(next).name+'已就绪 · 点右栏“部署”选择位置'
          this.readyNotice={line,id,text}
          this.toast(text)
          sound('ready');radio('building',1)
        }
        this.completed[line]=id
      }
    }
    const ready=this.readyFor(this.line)
    if(this.place&&this.place!==this.readyFor(queueFor(this.place)))this.place=this.ghost=null
    for(const k of Object.keys(queueNames)){
      const list=me[k+'Queue']||[],item=list[0],line=$('line-'+k),deploy=!!this.readyFor(k)
      const cls='line '+(deploy?'ready':item?'':'empty')
      if(line.className!==cls)line.className=cls
      line.hidden=!item
      const speed=productionRate(g,this.player,item?.type||types[k][0])
      const summary=item?this.def(item.type).name+(list.length>1?' +'+(list.length-1):''):queueNames[k]
      label(line.querySelector('b'),deploy?(item.type==='radar'?'雷达':this.def(item.type).name):summary)
      label(line.querySelector('em'),speed&&speed!==1?multiplier(speed):'')
      line.querySelector('em').classList.toggle('slow',speed<1)
      const struck=item&&!speed&&mine.some(e=>e.type===this.def(item.type).producer&&e.hp>0&&e.disabledUntil>g.time)
      const halted=(!item||speed||deploy)?'':struck?'雷击停产':'缺厂'
      line.classList.toggle('halted',!!halted)
      line.querySelector('[data-act=queue]').title=summary+' · '+(speed?multiplier(speed):struck?'雷击停产，恢复后自动继续':'需要生产建筑')
      label(line.querySelector('span'),item?(deploy?'部署':halted||Math.floor(item.progress*100)+'%'):k==='navy'&&!speed?(g.seed===3?'陆战':'需船坞'):'空闲')
      line.querySelector('i').style.width=(item?.progress||0)*100+'%'
      line.lastElementChild.disabled=!item
      const manage=line.querySelector('.manage')
      manage.hidden=!deploy||list.length<2
      if(!manage.hidden&&manage.dataset.count!==String(list.length))manage.dataset.count=list.length
    }
    if(this.queueOpen)this.drawQueue()
    const queue=me[this.line+'Queue']||[]
    for(const tab of $('tabs').children){
      const pending=me[tab.dataset.value+'Queue']||[]
      tab.classList.toggle('pending',pending.some(q=>tabFor(q.type)===tab.dataset.value))
      tab.classList.toggle('complete',!!this.readyFor(tab.dataset.value))
    }
    for(const el of this.cards){
      const t=el.dataset.value, q=queue.filter(i=>i.type===t&&!this.refunding.has(i.id)).length
      const reason=t===ready?true:canProduce(g,this.player,t),locked=reason!==true
      el.classList.toggle('waiting',!!queue.length&&queue[0].type!==t)
      el.classList.toggle('ready',t===ready)
      el.classList.toggle('locked',locked)
      const state=reason==='资金不足'?'funds':reason==='生产队列已满'?'full':
        reason==='已达部队上限'?'cap':locked&&reason.startsWith('需要')?'tech':locked?'lock':'open'
      const shortage=state==='funds'?Math.ceil(this.def(t).cost-me.money):0
      const key=reason+'/'+shortage
      if(el.requirement!==key){
        el.requirement=key
        el.dataset.limit=state
        const tile=el.querySelector('.lock')
        tile.innerHTML=icon(state==='tech'?'build':'lock')
        const price=el.querySelector('.item-name small')
        label(price,state==='full'?'队列满':state==='cap'?'兵力满':shortage?'差$'+shortage:'$'+this.def(t).cost)
        el.setAttribute('aria-description',locked?this.productionReason(t,reason):'')
      }
      el.querySelector('.lock').hidden=q>0||state!=='lock'&&state!=='tech'
      const cross=el.nextElementSibling
      cross.hidden=!q
      el.querySelector('.count').hidden=!q
      const badge=el.querySelector('.count')
      label(badge,t===ready?(q>1?'部署 '+q:'部署'):q)
      if(t===ready&&badge.dataset.count!==String(q))badge.dataset.count=q
      const sweep=el.querySelector('.sweep'),current=queue[0]
      sweep.hidden=!q||t===ready
      if(!sweep.hidden){
        const fraction=current.type===t?current.progress:0
        sweep.style.setProperty('--angle',(360*fraction).toFixed(2)+'deg')
        label(sweep,current.type===t?(productionRate(g,this.player,t)?Math.floor(fraction*100)+'%':'暂停'):'排队')
      }
      el.querySelector('.mark').hidden=t!==ready
    }
    this.orders()
  }
  // A mobile commander can call the transport to the troops or let the
  // transport gather the nearest mixed squad. Both issue the same LAN order.
  board(ship,units){
    const party=boardingParty(this.g,ship,units)
    if(!party.length)return this.toast(occupiedSeats(ship)>=8?'舱位已满 · 选择登陆点':'没有能登船的部队 · 步兵占 1 格，战车占 3 格')
    if(!this.issue({kind:'load',target:ship.id,ids:party.map(e=>e.id)}))return
    this.choose([ship])
    const tanks=party.filter(e=>seats(e.type)===3).length
    this.toast('前往接应 · 步兵 '+(party.length-tanks)+' · 战车 '+tanks)
    this.follow=ship.id
    this.waitUntil=this.g.time+.7
    sound('horn')
  }
  disembark(p){
    const ship=this.selection[0]
    if(!p||!ship?.cargoIds?.length)return this.toast('先选一处陆地作为登陆点')
    const dest=landingPoint(this.g,p.x,p.y)
    if(!dest)return this.toast('请点岸上空地，避开水面、桥梁和障碍物')
    if(this.issue({kind:'unload',ids:[ship.id],...dest})){
      this.aim=this.mode=null
      this.landing={ship:ship.id,ids:[...ship.cargoIds]}
      this.world.marks.push({...dest,t:this.g.time,color:'#90ffbf'})
      this.follow=ship.id
      this.waitUntil=this.g.time+.7
      this.orders()
      sound('order')
      this.answer('job','transport')
      this.toast('前往登陆点 · 拖动战场解除跟随')
    }
  }
  selectBranch(type){
    const [name,,filter]=branches[type]
    const units=this.mine.filter(u=>friendly(u)&&filter(DEFS[u.type]))
    if(!units.length)return this.toast('没有可选的'+name)
    const center=units.length===this.selected.size&&units.every(u=>this.selected.has(u.id))
    this.choose(units)
    if(center||!units.some(e=>{
      const p=this.world.to(e)
      return p.x>0&&p.x<this.world.w&&p.y>0&&p.y<this.world.h
    }))this.world.cam=project(units[0])
  }
  showBranches(){
    const army=this.mine.filter(friendly)
    const choices=Object.entries(branches).map(([key,[name,k,filter]])=>{
      const n=army.filter(u=>filter(DEFS[u.type])).length
      return `<button data-act="branch" data-value="${key}" title="${name} (${k})" ${n?'':'disabled'}>${name}<b>${n}</b></button>`
    })
    $('detachments').innerHTML=choices.join('')
    $('detachments').hidden=!army.length
    this.branchesUntil=performance.now()+4200
  }
  chart(open){
    this.pinging=false
    $('detachments').hidden=true
    $('chart').hidden=!open
    $('chartToggle').setAttribute('aria-expanded',String(open))
    if(!open)return
    this.follow=this.inertia=null
    this.pointer=null
    this.keys.clear()
    const heading=this.mode==='unload'?'选择登陆海岸':SUPPORT[this.mode]?'选择支援区域':this.g.mode==='custom'?'战术地图':'战术地图 · '+this.g.factions.map((_,i)=>COUNTRIES[countryOf(this.g,i)].name).join(' / ')
    label($('chartTitle'),heading+' · 点地图定位，再微调')
    const g=this.g,colors=teamColors(g)
    const row=$('alliance')
    row.hidden=g.mode!=='custom'
    if(!row.hidden){
      row.innerHTML=g.teams.map((team,i)=>{
        const status=g.eliminated[i]?'出局':i===this.player?'我方':team===this.side?'友军':'敌军'
        const name=slotName(g,i)
        const nation=COUNTRIES[countryOf(g,i)]
        return `<button style="--signal:${colors[i]}" data-act="homeport" data-value="${i}" title="定位 ${name} 初始基地 · ${nation.title}"><b>${name}</b><span class="seat-nation"><span>${teamName(team)} · ${status}</span><small>${nation.name}</small></span></button>`
      }).join('')+(this.canPing?button('ping','标记','rally'):'')
    }
    this.chartMap??=new Minimap($('theatre'),this.g.seed)
    this.chartMap.draw(this.g,this.player,this.world.view,this.selected,null,this.world.fog)
  }

  button(key,value){
    // Choosing another command dismisses the temporary squad picker, so
    // its panel cannot cover the next command's feedback.
    if(key!=='all'&&key!=='branch')$('detachments').hidden=true
    if(['base','beacon','alarm','group','close','expand','dockyard','queue','support'].includes(key))this.follow=null
    const w=this.world
    this.inertia=null
    switch(key){
      case 'maintenance':
        this.follow=this.phaseFrom=this.phaseRisk=this.aim=this.place=this.ghost=null
        this.openQueue(null)
        this.mode=this.mode==='maintenance'?null:'maintenance'
        this.orders()
        if(this.pointer)contact(this,this.pointer)
        return
      case 'route':
        if(!this.selection.length||building(this.selection[0])||this.place)return
        this.mode=this.mode==='route'?null:'route'
        if(this.mode)this.toast('点地追加路线 · 点友军跟随 · 完成后继续行军',3800)
        this.orders();return
      case 'skipPoint':{
        const ids=this.selection.filter(u=>u.routeBlocked).map(u=>u.id)
        if(ids.length&&this.issue({kind:'skipPoint',ids})){this.orders();sound('order')}
        return
      }
      case 'undoPoint':
        if(this.mode==='route')this.issue({kind:'undoPoint',ids:[...this.selected]})
        return
      case 'national':{
        const nation=COUNTRIES[this.country]
        const {special,tech}=nation
        this.openTab(tabFor(special))
        const card=this.cards.find(el=>el.dataset.value===special)
        if(!card)return
        this.focusCard=special
        this.showInfo(special)
        const grid=$('catalog')
        grid.scrollTop+=card.getBoundingClientRect().top-grid.getBoundingClientRect().top-(grid.clientHeight-card.offsetHeight)/2
        card.classList.add('national-focus')
        setTimeout(()=>card.classList.remove('national-focus'),2600)
        const hint=this.country==='usa'?'，选机场可呼叫伞降':''
        this.toast(nation.name+' · '+this.def(special).name+' · 需要'+tech+hint,3400)
        return
      }
      case 'chart':return this.chart($('chart').hidden)
      case 'ping':{
        if(!this.canPing)return
        if($('chart').hidden)this.chart(true)
        this.pinging=!this.pinging
        $('alliance').querySelector('[data-act=ping]').classList.toggle('active',this.pinging)
        label($('chartTitle'),this.pinging?'点地图标记集结点 · 仅队友可见，保留 6 秒':'战术地图 · 点地图定位')
        return
      }
      case 'homeport':{
        const i=Number(value)
        w.cam=project(cornerPoint(this.g.size,this.g.corners[i],14,this.g.size-16))
        this.chart(false)
        return
      }
      case 'lastPing':
        if(this.lastPing){this.follow=null;w.cam=project(this.lastPing)}
        return
      case 'branch':return this.selectBranch(value)
      case 'locators':{
        const toggle=$('locators').firstElementChild
        const closed=$('locators').classList.toggle('closed')
        toggle.setAttribute('aria-expanded',String(!closed))
        label(toggle,closed?'›':'‹')
        return
      }
      case 'locateFerry':{
        const ships=this.mine.filter(e=>e.type==='transport')
        if(!ships.length)return this.toast('从海军栏生产两栖运输船')
        const boat=ships[(ships.findIndex(u=>this.selected.has(u.id))+1)%ships.length]
        this.place=this.ghost=null
        this.choose([boat])
        this.focusCard='transport'
        w.cam=project(boat)
        if(boat.moving)this.follow=boat.id
        return
      }
      case 'fleet':{
        const fleet=this.mine.filter(e=>DEFS[e.type].naval&&!DEFS[e.type].utility)
        if(!fleet.length)return this.toast('暂时没有作战舰艇')
        this.choose(fleet)
        w.cam=project(fleet[0])
        return
      }
      case 'load':{
        const boat=this.selection[0]
        if(boat?.type!=='transport')return
        const nearby=this.mine.filter(u=>seats(u.type)&&!u.boarding&&dist(u,boat)<26)
        nearby.sort((a,b)=>dist(a,boat)-dist(b,boat))
        if(!nearby.length)return this.toast('26 格内没有步兵或战车 · 也可选中部队点船')
        const tank=nearby.find(u=>u.type==='tank')||nearby.find(u=>seats(u.type)===3)
        const troops=nearby.filter(u=>u!==tank)
        return this.board(boat,tank?[tank,...troops]:troops)
      }
      case 'follow':{
        const ship=this.selection[0]
        if(!ship)return
        w.cam=project(ship)
        this.follow=ship.id
        return
      }
      case 'unload':{
        const ship=this.selection[0]
        if(!ship?.cargoIds?.length)return this.toast('先接兵 · 选中运输船点“接兵”，或选部队点船')
        if(ship.order==='loading')return this.toast('部队正在登船 · 先按停止可提前出发')
        this.follow=this.aim=this.ghost=this.place=null
        this.mode='unload'
        $('toast').hidden=true
        this.orders()
        if(this.g.mission?.beach&&this.g.mission.stage===1){
          const {x,y}=this.g.mission.beach
          this.aim={x,y};w.cam=project(this.aim)
          this.toast('已对准登陆滩头 · 可微调落点，点对勾确认')
          return
        }
        if(this.mobileBar.matches||matchMedia('(pointer:coarse)').matches)this.chart(true)
        else this.toast('在陆地指定登陆点 · 可点小地图定位')
        return
      }

      case 'energy':
        this.toast('支援 '+Math.floor(this.me.charge)+'/100 · 空投 60，'+(this.country==='usa'?'机场伞降 70，':'')+'弹幕 80，共用点数。'+(supportRate(this.g.beacon,this.side)>NORMAL_RATE?'控站每 5 秒恢复 2 点。':'每 3 秒恢复 1 点。'),4000)
        break
      case 'dockyard':{
        if(this.land)return this.toast('本图仅限陆空作战')
        const yard=this.mine.find(e=>e.type==='shipyard')
        if(yard){w.cam=project(yard);this.choose([yard]);return}
        this.catalog('build')
        if(this.readyFor('build')==='shipyard')return this.button('queue','build')
        const card=this.cards.find(b=>b.dataset.value==='shipyard')
        card.scrollIntoView({block:'nearest'})
        this.focusCard='shipyard'
        this.toast('点选'+this.def('shipyard').name+' · 完工后自动定位可建水域')
        return
      }
      case 'locateMCV':{
        const trucks=this.mine.filter(u=>u.type==='mcv'&&!u.missionProtected)
        if(!trucks.length)return this.toast('工厂可生产两栖基地车')
        const mcv=trucks[(trucks.findIndex(u=>this.selected.has(u.id))+1)%trucks.length]
        this.place=this.ghost=null
        this.choose([mcv]);w.cam=project(mcv)
        if(mcv.moving)this.follow=mcv.id
        w.marks.push({x:mcv.x,y:mcv.y,t:this.g.time,color:'#ffee87'})
        return
      }
      case 'expand':{
        const mcv=this.selection.find(u=>u.type==='mcv')
        if(mcv?.missionProtected)return this.toast((mcv.missionLabel||'任务车')+'需护送，无法展开')
        if(!mcv)return this.toast('选中一辆基地车后可展开')
        const site=expansionSite(this.g,mcv)
        if(!site)return this.toast('请将基地车驶上陆地 · 需要 4×4 空地')
        if(this.issue({kind:'expand',ids:[mcv.id]})){
          this.choose(this.mine.filter(u=>u.type==='hq'&&dist(u,site)<.1));w.cam=project(site)
          this.catalog('build')
          sound('deploy')
          this.answer('job','mcv')
          this.toast('基地车展开 · 可在新基地周围建造')
        }
        break
      }
      case 'grid':{
        const p=this.me
        const note=p.used>p.power?'停火 · 补建电站':p.used>.85*p.power?'电量偏低':'运转正常'
        this.toast(`供电 ${p.power} · 用电 ${p.used} · ${note} · 生产 ${multiplier(productionRate(this.g,this.player,'barracks'))}`)
        break
      }
      case 'beacon':
        if(this.g.beacon.disabled)return
        w.cam=project(this.g.beacon)
        this.toast(stationTip(this.g.beacon,this.side,this.g.mission?.supply),4600)
        break
      case 'rush':{
        if(this.g.beacon.disabled)return
        const ids=this.selection.filter(e=>friendly(e)&&!DEFS[e.type].naval).map(e=>e.id)
        const {x,y}=this.g.beacon
        if(!ids.length)return
        if(this.issue({kind:'attackMove',x,y,ids})){
          this.mode=null
          w.marks.push({x,y,t:this.g.time,color:'#ffd25c'})
          this.answer('move');sound('order');this.orders()
          this.toast('全速突击中继站 · 点击中继站按钮查看战况')
        }
        break
      }
      case 'alarm':if(this.alarm)w.cam=project(this.alarm);break
      case 'paradrop':return this.button('support','paradrop')
      case 'support':{
        const d=value==='super'?this.super:value==='phase'?this.phaseWeapon:SUPPORT[value]
        if(!d)return
        const lock=expeditionLiftLock(this.g,this.player,value)
        if(lock){this.toast(lock);return sound('warn')}
        if(value==='phase'){
          const ok=phaseReady(this.g,this.player)
          if(ok!==true){this.toast(ok);return sound('warn')}
        }else if(value==='super'){
          const ok=canSupport(this.g,this.player,'super',36,36)
          if(ok!==true){this.toast(ok+' · '+d.name);return sound('warn')}
        }else if(this.me.charge<d.cost){
          this.toast(supportTip(d,this.me.charge,supportRate(this.g.beacon,this.side)),3100)
          return sound('warn')
        }
        this.phaseFrom=this.phaseRisk=this.aim=this.place=this.ghost=null
        this.mode=this.mode===value?null:value
        if(this.mode){
          const zones=activeDropZones(this.g,this.player)
          const lift=value==='drop'||value==='paradrop'
          const note=lift&&zones.length?' · '+zones.length+' 处空域冷却中，避开标记或等 '+Math.ceil(zones[0].until-this.g.time-1e-6)+' 秒':
            lift&&this.g.mission?.supply?' · 余 '+this.g.mission.supply.lifts+' 架次':''
          this.toast(d.desc+note)
        }
        this.orders();this.lastHUD=-1
        break
      }
      case 'panel':$('match').classList.toggle('fold');w.resize();break
      case 'base':{
        const hqs=this.mine.filter(e=>e.type==='hq')
        const now=performance.now()
        this.baseIndex=now-this.lastBaseTime<900?(this.baseIndex+1)%Math.max(1,hqs.length):0
        this.lastBaseTime=now
        if(this.baseIndex)w.cam=project(hqs[this.baseIndex])
        else w.base(this.g)
        break
      }
      case 'all':{
        const show=$('detachments').hidden
        this.choose(this.mine.filter(friendly))
        if(show&&value!=='keyboard')this.showBranches()
        break
      }
      case 'close':this.cancel();break
      case 'group':
        if(this.skipGroup===value){this.skipGroup=null;break}
        this.group(value);break
      case 'tab':this.catalog(value);break
      case 'produce':return this.produce(value)
      case 'cancel':return this.cancelItem(value,0)
      case 'queueList':return this.openQueue(value)
      case 'dismissQueue':return this.openQueue(null)
      case 'refund':{
        const [key,index,id]=value.split('/')
        return this.cancelItem(key,+index,Number(id))
      }
      case 'queue':
        this.openQueue(null)
        if(this.readyFor(value)){
          this.mode=null
          this.place=this.readyFor(value)
          this.ghost=null
          if(this.place==='shipyard')this.previewYard()
          this.orders()
        }else{
          const q=this.me[value+'Queue']
          this.catalog(q.length?tabFor(q[0].type):value)
          if(q.length)this.openQueue(value)
        }
        break
      case 'wallMode':
        if(this.place!=='wall')return
        this.singleWall=!this.singleWall
        this.orders()
        break
      case 'relock':
        if(this.mode!=='phase')return
        this.phaseFrom=this.aim=this.phaseRisk=null
        this.orders()
        return
      case 'confirm':
        if(this.mapDrag||this.mode==='maintenance')return
        if(this.mode==='unload')return this.disembark(this.aim||(this.pointer?w.from(this.pointer):null))
        if(SUPPORT[this.mode])return this.cast(this.aim||(this.pointer?w.from(this.pointer):null))
        if(!this.ghost){this.toast('轻点基地附近的空地预览');break}
        this.deploy(this.ghost)
        break
      case 'demolish':case 'box':case 'attackMove':case 'patrol':case 'rally':case 'harvest':
        this.mode=this.mode===key?null:key
        if(this.mode)this.toast(({box:'拖动框选部队',attackMove:'突击 · 坦克遇敌停车，清场继续。点敌锁定',demolish:'破障 · 只攻击树木或桥面'})[key]||names[key]+' · 选择目标位置')
        this.orders()
        break
      case 'primary':{
        const [site]=this.selection
        if(this.selection.length!==1||!this.exits.has(site.type))return this.toast('请选择有多座同类厂房的生产建筑')
        if(this.exits.get(site.type)===site.id&&(!this.me.primary?.[site.type]||this.me.primary[site.type]===site.id))return this.toast(baseTitles[site.type]+' · 现有队列优先从这里出发')
        if(this.issue({kind:'primary',ids:[site.id]})){
          this.mode=null
          this.hud()
          this.toast(this.send?'已请求切换'+baseTitles[site.type]:'已设为'+baseTitles[site.type]+' · 队列保留')
          sound('order')
        }
        return
      }
      case 'sell':{
        if(this.selection.some(e=>e.missionSite))return this.toast('任务建筑必须保留')
        const balance=this.me.money
        if(this.issue({kind:'sell',ids:[...this.selected]})){
          this.choose([])
          this.hud()
          if(!this.send){
            const returned=Math.floor(this.me.money-balance)
            this.toast(returned?'已出售 · 返还 $'+returned:'已拆除 · 无退款')
          }
          sound('order')
        }
        return
      }
      case 'stop':case 'guard':case 'repair':
        if(this.issue({kind:key,ids:[...this.selected]})){sound('order');if(key==='guard'||key==='patrol')this.answer('select')}
        this.mode=null;break
    }
  }
  // Preview a missile's actual footprint before accepting a launch. Use
  // the same centre/radius test as the renderer, including team allies.
  strikePreview(p){
    if(this.mode!=='super'||!this.super.friendlyFire)return ''
    const hit=this.g.entities.filter(u=>u.hp>0&&allied(this.player,u.owner,this.g)&&dist(u,p)<=this.super.radius+1e-9)
    if(!hit.length)return ''
    const kinds=new Map()
    for(const u of hit){
      const name=(u.owner===this.player?'':'友军')+(u.missionSite||defFor(this.g,u.owner,u.type).name)
      kinds.set(name,(kinds.get(name)||0)+1)
    }
    const summary=[...kinds].slice(0,3).map(([name,n])=>name+(n>1?' ×'+n:'')).join('、')
    return '将误伤 '+summary+(kinds.size>3?'等':'')+' · 共 '+hit.length+' 个'
  }
  setTarget(p){
    this.aim=p
    if(this.mode==='phase')return this.targetPhase(p,true)
    const warning=this.strikePreview(p)
    if(warning){
      this.world.cam=project(p)
      this.toast(warning+' · 确认将发射',4200)
    }else if(this.strikeWarning&&$('toast').textContent.startsWith('将误伤'))$('toast').hidden=true
    this.strikeWarning=warning
  }
  targetPhase(p,preview){
    if(!p)return this.toast('请在地图上选择区域')
    const plan=phasePreview(this.g,this.player,p.x,p.y,this.phaseFrom)
    const {x,y,from,units,losses,error}=plan
    if(error){this.phaseRisk=null;this.toast(error);return sound('warn')}
    const first=plan.kind==='chrono'&&!from
    const risks=losses.filter(e=>allied(this.player,e.owner,this.g))
    const enemy=plan.kind==='curtain'?units.filter(e=>!losses.includes(e)&&!allied(this.player,e.owner,this.g)):[]
    const warning=[risks.length?'我军或队友损失 '+risks.length:'',enemy.length?'敌方受保护 '+enemy.length:''].filter(Boolean).join(' · ')
    const key=[x,y,...risks.map(e=>e.id),-1,...enemy.map(e=>e.id)].join('/')
    if(preview||!first&&warning&&this.phaseRisk!==key){
      this.phaseRisk=key
      this.aim={x,y}
      this.toast((warning||('范围内 '+units.length+' 个目标'))+(first?' · 点锁定':' · 点施放确认'),3900)
      if(warning)sound('warn')
      return
    }
    if(first){
      this.phaseFrom={x,y}
      this.aim=this.phaseRisk=null
      this.orders()
      this.toast('已锁定源区 · 在已侦察区域选择落点')
      return sound('select')
    }
    if(!this.issue({kind:'phase',x,y,...(from?{from}:{})}))return
    this.aim=this.mode=this.phaseFrom=this.phaseRisk=null
    this.lastHUD=-1
    this.orders()
    sound('order')
  }
  cast(p){
    if(!p)return this.toast('轻点视野内的目标位置预览')
    const {x,y}=p,kind=this.mode
    if(kind==='phase')return this.targetPhase(p,false)
    const ok=canSupport(this.g,this.player,kind,x,y)
    if(ok!==true){this.toast(ok);sound('warn');return}
    const pos=this.world.to(p)
    const hidden=pos.x<0||pos.y<0||pos.x>this.world.w||pos.y>this.world.h
    const warning=this.strikePreview(p)
    if(hidden||warning&&(p!==this.aim||warning!==this.strikeWarning)){
      this.world.cam=project(p)
      this.setTarget(p)
      if(!warning)this.toast('已返回落点 · 再次确认后发射')
      sound('warn')
      return
    }
    if(this.issue({kind,x,y})){
      this.aim=this.mode=null
      this.lastHUD=-1
      this.orders()
      sound('order')
      if(kind==='super')this.toast(this.super.name+'已发射 · 5 秒后命中')
      else radio(kind==='barrage'?'barrage':'drop',2)
    }
  }
  previewWall(){
    const g=this.g,point=this.ghost,prev=this.wallQuote
    const el=$('placement').querySelector('strong')
    if(!el)return
    if(!point){
      this.wallQuote=null
      label(el,this.singleWall?'单段 · 已付款':'自动连墙 · 6 格内')
      return
    }
    if(prev&&prev.time===g.time&&prev.x===point.x&&prev.y===point.y&&prev.money===this.me.money)return
    const plan=wallPlan(g,this.player,point.x,point.y,this.singleWall)
    const short=plan.cost>this.me.money
    this.wallQuote={...plan,...point,time:g.time,money:this.me.money,short}
    el.style.color=short?'#ffad87':''
    label(el,plan.cost?'补 '+plan.extra.length+' 段 · '+(short?'差 $'+Math.ceil(plan.cost-this.me.money):'另付 $'+plan.cost):this.singleWall?'单段 · 已付款':plan.blocked?'有阻挡 · 不连':'自动连墙 · 6 格内')
  }
  deploy(p){
    if(!this.place||!canPlace(this.g,this.player,this.place,p.x,p.y)){
      this.toast(this.place==='shipyard'?'船坞至少覆盖 3 格水面 · 避开桥梁和其他建筑':'选在己方或队友建筑周围的空地')
      return
    }
    const line=queueFor(this.place)
    const order={kind:'place',queue:line,...p}
    if(this.place==='wall'){
      const plan=wallPlan(this.g,this.player,p.x,p.y,this.singleWall)
      const preview=this.wallQuote
      if(preview&&preview.x===p.x&&preview.y===p.y&&preview.key!==plan.key)
        return this.toast('连墙范围有变，请重新部署')
      if(plan.cost>this.me.money)return this.shortFunds('wall','连墙资金不足 · 还差 $'+Math.ceil(plan.cost-this.me.money)+'，可切到单段')
      order.single=!!this.singleWall
      order.wallLinks=plan.key
    }
    if(this.issue(order)){
      this.dismissReady(line,this.completed[line])
      if(!this.send)this.completed[line]=null
      this.place=this.ghost=null
      this.orders()
      sound('deploy')
    }
  }
  order(p,target=null,force=false){
    $('detachments').hidden=true
    const focus=target&&!allied(target.owner,this.player,this.g)&&(!this.mode||this.mode==='attackMove')
    if(force&&target||focus)p={x:target.x,y:target.y}
    if(!valid(p,this.g.size))return this.toast('请选择地图内的位置')
    const units=this.selection
    if(!units.length)return
    let kind=focus?'attack':this.mode
    if(kind==='box')return
    if(force){
      if(!target)return this.toast('强攻需要点中一个目标')
      if(units.every(e=>e.id===target.id))return this.toast('不能攻击单位自身')
      kind=allied(target.owner,this.player,this.g)?'forceAttack':'attack'
    }else if(!kind){
      if(target?.owner===this.player&&target.type==='transport'&&units.some(u=>seats(u.type)))return this.board(target,units)
      if(target&&!allied(target.owner,this.player,this.g))kind='attack'
      else if(units.some(u=>u.type==='harvester')&&(target?.type==='refinery'||(this.world.fog?.ores??this.g.ores).some(o=>o.amount>0&&dist(o,p)<1.25)||this.pillars.some(o=>dist(o,p)<1.16)))kind='harvest'
      else if(building(units[0]))kind='rally'
      else kind='move'
    }
    if(target?.type==='wall'&&(kind==='attack'||kind==='forceAttack')&&
      units.some(u=>DEFS[u.type].infantry)&&!units.some(u=>acceptsTarget(u,target,this.g))){
      sound('warn')
      return this.toast('步兵无法攻击围墙 · 请调动坦克或火炮')
    }
    if(kind==='harvest'&&target?.type==='refinery')p={x:target.x,y:target.y}
    if(this.issue({kind,ids:units.map(u=>u.id),...p,target:target?.id})){
      const forced=kind==='forceAttack'
      this.world.marks.push({...p,t:this.g.time,color:forced||kind.startsWith('attack')?'#ff643c':'#97ffae'})
      if(forced)this.toast((target.owner===this.player?'强攻己方':'强攻队友')+defFor(this.g,target.owner,target.type).name+' · 按 X 停火')
      sound('order')
      if(kind==='harvest')this.answer('job','harvester')
      else if(forced||kind.startsWith('attack')){
        const lead=units.find(u=>this.def(u.type).range>0&&(!target||acceptsTarget(u,target,this.g)))
        if(lead)this.answer('attack',lead.type)
      }else if(['move','patrol'].includes(kind))this.answer('move',units[0].type)
      if(units.some(u=>vehicle(u.type)))sound('diesel')
      this.mode=null
      this.orders()
    }
  }
  waypoint(p,hit){
    if(!valid(p,this.g.size))return this.toast('请选择地图内的位置')
    if(hit&&!allied(hit.owner,this.player,this.g)){
      this.mode=null
      return this.order(p,hit)
    }
    const escort=hit&&!building(hit)
    if(this.issue({kind:escort?'escort':'move',append:true,ids:[...this.selected],x:p.x,y:p.y,target:hit?.id})){
      this.world.marks.push({...p,t:this.g.time,color:'#7ce7f6'})
      if(escort){
        this.mode=null
        this.toast('护送 · '+(hit.missionLabel||defFor(this.g,hit.owner,hit.type).name)+' · 停止可解除')
      }
      this.answer('move');sound('order');this.orders()
    }
  }
  tap(p,touch,right,add,force=false,enemyId=null){
    const w=this.world, location=w.from(p)
    if(touch)contact(this,p,true)
    if(right&&(this.place||this.mode&&!(this.mode==='attackMove'&&enemyId!=null))){this.cancel();return}
    if(this.mode==='maintenance'){
      // Units standing in a doorway must not steal a repair tap.
      const e=w.pick(p,touch,true),reason=repairProblem(this.g,this.player,e)
      if(reason){if(!touch||!e)this.toast(reason,1100);return}
      const active=!e.repairing
      if(this.issue({kind:'repair',ids:[e.id],active})){
        sound('order')
        const name=defFor(this.g,e.owner,e.type).name
        const message=!active?'已停修':e.disabledUntil>this.g.time?'停机结束后维修':
          this.me.money<repairCost(this.g,e)?'资金不足 · 到账后自动续修':e.owner===this.player?'维修中':'正在为队友维修'
        w.marks.push({x:e.x,y:e.y,t:this.g.time,color:active?'#76ffbb':'#ffbc73'})
        this.toast(name+' · '+message,1200)
      }
      return
    }
    if(this.mode==='unload'){
      if(!touch)return this.disembark(location)
      this.aim=location
      sound('select')
      return
    }
    if(SUPPORT[this.mode]){
      if(!touch)this.cast(location)
      else {this.setTarget(location);sound('select')}
      return
    }
    if(this.place){
      this.ghost=snap(location,this.place)
      if(!touch)this.deploy(this.ghost)
      return
    }
    // Resolve the initial enemy in the current snapshot. Never convert a
    // vanished target into a move order or transfer it to the unit behind.
    if(!force&&this.selected.size&&(this.mode==='route'||right&&add&&!this.mode)){
      return this.waypoint(location,w.pick(p,touch))
    }
    if(enemyId!=null){
      const target=this.g.entities.find(e=>e.id===enemyId&&e.hp>0)
      if(!target||!w.drawn.some(e=>e.id===enemyId)||allied(target.owner,this.player,this.g))
        return this.toast('目标已脱离视野或被摧毁')
      return this.order(location,target,force)
    }
    const hit=w.pick(p,touch),owned=hit&&hit.owner===this.player
    const clearing=this.mode==='demolish'
    const repair=!force&&!this.mode&&(right||touch)&&this.selection.some(e=>e.type==='engineer')
    const terrain=clearing||!hit&&(force||repair)?w.groundTarget(p,touch):null
    if(clearing&&!terrain)return this.toast('请指定树木或桥面，取消可退出破障')
    if((force||clearing)&&terrain){
      if(!terrain.hp)return this.toast('桥梁已断，派工程师抢修')
      const {x,y}=terrain
      if(this.issue({kind:'demolish',ids:[...this.selected],x,y})){
        this.mode=null
        this.world.marks.push({x,y,t:this.g.time,color:'#ff643c'})
        this.answer('attack')
        sound('order');this.toast(terrain.type==='bridge'?(touch?'攻击桥梁 · 点「停止」停火':'攻击桥梁 · 按 X 停火'):'清除树木')
        this.orders()
      }
      return
    }
    if(repair){
      const bridge=terrain?.type==='bridge'&&terrain.hp<terrain.maxHp
      const structure=hit&&building(hit)&&allied(hit.owner,this.player,this.g)&&hit.hp<defFor(this.g,hit.owner,hit.type).hp
      if(bridge||structure){
        const cmd=bridge?{x:terrain.x,y:terrain.y}:{target:hit.id}
        if(this.issue({kind:'engineer',ids:[...this.selected],...cmd})){
          this.answer('attack','engineer')
          sound('order');this.toast('工程师已出发 · 到达后修复'+(bridge?'桥梁':'建筑'))
          this.world.marks.push({x:(terrain||hit).x,y:(terrain||hit).y,t:this.g.time,color:'#90ffba'})
        }
        return
      }
    }
    if(this.mode==='box')return
    if(right||this.mode)return this.order(location,hit,force)
    if(owned){
      if(touch&&hit.type==='transport'&&this.selection.some(u=>seats(u.type)))return this.board(hit,this.selection)
      if(touch&&hit.type==='refinery'&&this.selection.some(u=>u.type==='harvester'))return this.order(location,hit)
      const now=performance.now()
      if(this.lastTap===hit.id&&now-this.lastTapAt<360&&!building(hit)){
        this.choose(this.mine.filter(e=>{
          const s=w.to(e)
          return e.type===hit.type&&s.x>=0&&s.x<w.w&&s.y>=0&&s.y<w.h
        }),add)
      }else this.choose([hit],add)
      this.lastTap=hit.id;this.lastTapAt=now
    }else{
      const first=this.selection[0]
      if(first&&(hit||touch&&(!building(first)||rallyTypes.includes(first.type))))this.order(location,hit)
      else this.choose([])
    }
  }
  openTab(tab){
    if($('match').classList.contains('fold'))this.button('panel')
    this.catalog(tab)
  }
  key(e){
    const code=e.code
    if(e.key==='Control')this.ctrlHeld=true
    if(!$('chart').hidden){
      if(code==='KeyM'&&!e.repeat&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
        if(e.shiftKey)this.button('ping')
        else this.chart(false)
      }
      return
    }
    if(/^Digit[0-9]$/.test(code)){
      e.preventDefault()
      if(e.repeat)return
      const digit=Number(code.slice(-1))
      if(e.ctrlKey||e.metaKey)return this.group(String(digit),true)
      if(e.altKey){
        const type=this.catalogues[this.tab][(digit||10)-1]
        if(type)this.produce(type)
        else this.toast('本栏没有该编号')
      }else if(e.shiftKey){
        if(this.tabs[digit-1])this.openTab(this.tabs[digit-1])
      }else this.group(String(digit))
      return
    }
    if(e.ctrlKey||e.metaKey||e.altKey)return
    if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD'].includes(code)){
      e.preventDefault();this.keys.add(code);return
    }
    if(['Equal','Minus','NumpadAdd','NumpadSubtract'].includes(code)){
      e.preventDefault()
      const zoomOut=code==='Minus'||code==='NumpadSubtract'
      this.world.scale(zoomOut ? .87 : 1/.87,{x:this.world.w/2,y:this.world.h/2})
      return
    }
    if(e.repeat)return
    if(code==='Tab'){
      e.preventDefault()
      const i=this.tabs.indexOf(this.tab)+(e.shiftKey?-1:1)
      return this.openTab(this.tabs[(i+this.tabs.length)%this.tabs.length])
    }
    if(code==='Backspace'){
      e.preventDefault()
      const index=this.me[this.line+'Queue'].length-1
      if(index>=0){
        this.cancelItem(this.line,index)
        this.hud()
      }else this.toast('当前队列为空')
      return
    }
    if(code==='Backquote'){
      e.preventDefault()
      const line=this.readyFor(this.line)?this.line:this.readyFor('build')?'build':'defense'
      if(this.readyFor(line))this.button('queue',line)
      else this.toast('建筑完工后可快速部署')
      return
    }
    if(code==='KeyM'&&e.shiftKey&&this.canPing){e.preventDefault();return this.button('ping')}
    if(code==='KeyR'&&e.shiftKey){
      e.preventDefault()
      if(!e.repeat)this.button('route')
      return
    }
    if(code==='KeyH'&&e.shiftKey){e.preventDefault();return this.button('maintenance')}
    if(code==='KeyB'&&e.shiftKey){
      e.preventDefault()
      if(!this.place&&!SUPPORT[this.mode])this.button('primary')
      return
    }
    if(code==='KeyY'){
      e.preventDefault()
      if(this.alarm)this.button('alarm')
      else if(this.lastPing)this.button('lastPing')
      else this.toast('暂时没有警报或集结点')
      return
    }
    if(code==='Backslash'&&this.selection.length){
      e.preventDefault()
      this.follow=this.inertia=null
      this.world.cam=project(this.selection[0])
      return
    }
    if(code==='KeyZ'||code==='KeyC'||code==='KeyV'){
      e.preventDefault();this.button('support',code==='KeyZ'?'drop':code==='KeyV'?(e.shiftKey?'phase':'super'):'barrage');return
    }
    const action={KeyM:'chart',KeyJ:'locateFerry',KeyL:'load',KeyU:'unload',KeyH:this.selection.length===1&&this.selection[0].type==='mcv'?'expand':'locateMCV',Space:'base',KeyR:'beacon',KeyT:'rush',KeyQ:'all',KeyE:'attackMove',KeyP:'patrol',KeyX:'stop',KeyG:'guard',KeyB:'panel',Enter:'confirm'}[code]
    const targeting=this.place||SUPPORT[this.mode]||this.mode==='unload'
    const branch={KeyI:'infantry',KeyK:'armor',KeyN:'navy',KeyO:'air'}[code]
    if(branch&&!targeting){e.preventDefault();return this.button('branch',branch)}
    if(action==='confirm'&&!targeting)return
    if(targeting&&!['chart','confirm','base','panel','beacon'].includes(action))return
    if(action&&(['chart','locateFerry','base','all','panel','beacon','locateMCV'].includes(action)||this.selected.size||targeting)){
      e.preventDefault();this.button(action,action==='all'?'keyboard':undefined)
    }
  }
  precisionTarget(p){
    const v=this.world.from({x:p.x,y:Math.max(8,p.y-49)})
    if(this.place)this.ghost=snap(v,this.place)
    else if(SUPPORT[this.mode]||this.mode==='unload')this.aim=v
  }
  connect(){
    this.edges=new EdgeScroll(this)
    const w=this.world,c=w.canvas
    this.listen(window,'resize',()=>{
      const wasPortrait=w.h>w.w
      w.resize()
      if(wasPortrait&&w.w>w.h)w.zoom=clamp(Math.min(w.w/965,w.h/680),.51,1.48)
    })
    this.listen(window,'keyup',e=>{
      this.keys.delete(e.code)
      if(e.key==='Control'){
        this.ctrlHeld=e.ctrlKey
        if(this.drag?.force&&!e.ctrlKey)this.drag.cancelForce=true
      }
    })
    this.listen(window,'blur',()=>this.release())
    this.listen(c,'wheel',e=>{
      this.follow=null
      e.preventDefault()
      this.inertia=null
      w.scale(Math.exp(-clamp(e.deltaY,-140,140)*.0018),point(e))
    },{passive:false})
    const clearHold=()=>{
      clearTimeout(this.hold)
      clearTimeout(this.holdHint)
      $('gesture').hidden=true
    }
    const beginPinch=()=>{
      const [a,b]=this.pointers.values()
      this.pinch={d:Math.max(12,dist(a,b)),p:center(a,b)}
      this.drag=this.box=null
      this.interacting=true
    }
    const drag=(p,time,touch,pan)=>({a:p,p,touch,pan,time,vx:0,vy:0,moved:false,
      gain:touch&&pan?settings.touchSpeed:1})
    this.listen(c,'pointerdown',e=>{
      if(e.button>2)return
      const dismiss=this.dismissPointer===e.pointerId
      if(!dismiss)this.follow=null
      e.preventDefault()
      c.setPointerCapture(e.pointerId)
      const p=point(e),touch=e.pointerType!=='mouse'
      if(touch)this.pointer=this.hover=null
      const braking=touch&&this.inertia&&Math.hypot(this.inertia.x,this.inertia.y)>245
      this.inertia=null
      this.pointers.set(e.pointerId,p)
      clearHold()
      if(this.pointers.size>=2)return beginPinch()
      const d=this.drag=drag(p,e.timeStamp,touch,dismiss||e.button===1||this.mode==='maintenance'||touch&&this.mode!=='box')
      if(dismiss){d.braking=true;return}
      d.startedAt=e.timeStamp
      d.boxMode=this.mode==='box'&&e.button===0
      d.add=e.shiftKey;d.right=e.button===2;d.braking=braking
      d.force=!touch&&d.right&&e.ctrlKey
      if(!this.place&&!this.mode&&e.button===0&&!e.shiftKey&&!e.ctrlKey&&!braking){
        const h=w.pick(p,touch)
        if(h?.owner===this.player&&(h.type==='hq'||h.packedHQ)&&this.g.mission?.hq!==h.id&&!h.missionSite){
          d.baseId=h.id
          // Touch panning is unchanged until the player holds the building
          // or has explicitly selected it before beginning the drag.
          d.grab=!touch||this.selected.has(h.id)&&this.selected.size===1
        }
      }
      if(!this.place&&(!this.mode||this.mode==='attackMove')&&this.selected.size&&e.button!==1){
        const hit=w.pick(p,touch)
        if(hit&&!allied(hit.owner,this.player,this.g)){
          d.enemyId=hit.id
          d.braking=false
        }
      }
      if(touch&&(!this.mode||SUPPORT[this.mode]||this.mode==='unload')){
        // Capture the initially touched unit even if it moves during the hold.
        const target=!this.place&&!this.mode?w.pick(p,true):null
        const toggle=target?.owner===this.player&&!building(target)
        this.holdHint=setTimeout(()=>{
          const ring=$('gesture')
          ring.style.left=p.x+'px';ring.style.top=p.y+'px';ring.hidden=false
        },90)
        this.hold=setTimeout(()=>{
          if(this.drag===d&&!d.moved){
            d.pan=false;d.moved=true
            if(this.place||SUPPORT[this.mode]||this.mode==='unload'){
              d.precise=true
              this.precisionTarget(p)
            }else if(d.baseId){
              d.grab=true
              this.toast('拖动选址 · 松开迁移',950)
            }else if(toggle){
              d.toggled=true
              const unit=this.mine.find(e=>e.id===target.id)
              if(unit){
                this.lastTap=null
                this.choose([unit],true)
                this.toast((this.selected.has(unit.id)?'已加选':'已移出')+this.def(unit.type).name+' · 已选 '+this.selected.size,1200)
              }
            }else this.box={a:p,p}
            sound('select')
            $('gesture').hidden=true
          }
        },300)
      }
    })
    this.listen(c,'pointermove',e=>{
      const p=point(e)
      if(e.pointerType==='mouse'){
        this.ctrlHeld=e.ctrlKey
        this.pointer=p
        if(this.place)this.ghost=snap(w.from(p),this.place)
        if(!this.drag){
          if(!this.selected.size||this.place||this.mode)this.hover=w.pick(p,false)?.id
          contact(this,p)
        }
      }
      if(!this.pointers.has(e.pointerId))return
      this.pointers.set(e.pointerId,p)
      if(this.pinch&&this.pointers.size>=2){
        const [a,b]=this.pointers.values(),d=Math.max(12,dist(a,b)),m=center(a,b)
        w.pan(this.pinch.p.x-m.x,this.pinch.p.y-m.y)
        w.scale(d/this.pinch.d,m)
        this.pinch={d,p:m}
        return
      }
      const d=this.drag
      if(!d||d.right||d.toggled)return
      if(!d.moved&&dist(d.a,p)<(d.touch?8:4))return
      if(!d.moved)clearHold()
      d.moved=true
      if(d.grab){
        if($('toast').textContent.match(/迁移基地|拖动选址/))$('toast').hidden=true
        d.pan=false
        d.relocating=this.mine.find(u=>u.id===d.baseId)
        d.site=snap(w.from(p),'hq')
      }else if(d.precise)this.precisionTarget(p)
      else if(d.pan){
        this.follow=null
        const dx=d.p.x-p.x,dy=d.p.y-p.y
        const dt=clamp(e.timeStamp-d.time,4,90),weight=1-Math.exp(-dt/32)
        d.vx+=(dx*1000/dt-d.vx)*weight
        d.vy+=(dy*1000/dt-d.vy)*weight
        d.time=e.timeStamp
        this.interacting=true
        w.pan(dx*d.gain,dy*d.gain)
      }else if(!this.place&&!SUPPORT[this.mode]&&this.mode!=='unload')this.box={a:d.a,p}
      d.p=p
    })
    const finish=e=>{
      if(!this.pointers.delete(e.pointerId))return
      clearHold()
      if(this.pointers.size>=2)return beginPinch()
      this.pinch=null
      if(this.pointers.size===1){
        // Keep tracking the remaining finger, without interpreting its lift as a tap.
        this.drag=drag(this.pointers.values().next().value,e.timeStamp,true,true)
        this.drag.moved=true
        return
      }
      this.interacting=false
      const d=this.drag
      this.box=this.drag=null
      if(!d||d.toggled||e.type!=='pointerup')return
      if(d.grab&&dist(point(e),d.a)>=(d.touch?10:6)){
        const h=this.mine.find(u=>u.id===d.baseId)
        const end=point(e)
        if(!h||end.x<0||end.x>w.w||end.y<0||end.y>w.h)return
        const site=snap(w.from(end),'hq')
        if(this.issue({kind:'relocate',ids:[h.id],...site})){
          this.choose([h])
          this.toast('基地车前往选址 · 到达后自动展开',2100)
        }
        return
      }
      if(d.grab&&d.moved)return
      if(d.precise){
        this.precisionTarget(point(e))
        if(SUPPORT[this.mode])this.setTarget(this.aim)
        return
      }
      // A box gesture never falls through to tap-to-move, even if the last
      // sample was coalesced or another finger disabled selection meanwhile.
      if(d.boxMode){
        if(this.mode!=='box')return
        d.p=point(e)
        if(Math.abs(d.a.x-d.p.x)<7||Math.abs(d.a.y-d.p.y)<7){
          this.toast('拖出选框选择部队 · 轻点框选可退出',1600)
          return
        }
        d.moved=true
      }
      // Mobile browsers can coalesce a quick swipe into just down and up.
      // Apply the missing displacement and never issue a tap-to-move order.
      if(d.touch&&d.pan){
        const end=point(e),dx=d.p.x-end.x,dy=d.p.y-end.y
        if(!d.moved&&Math.hypot(dx,dy)>=8){
          w.pan(dx*d.gain,dy*d.gain)
          return
        }
        if(d.moved&&(dx||dy))w.pan(dx*d.gain,dy*d.gain)
      }
      if(d.braking&&!d.moved)return
      if(d.moved&&d.pan&&d.touch&&settings.touchInertia&&!this.reduced&&e.timeStamp-d.time<65){
        // Flick detection stays in physical screen pixels. Apply the user's
        // camera speed only after distinguishing a flick from a slow drag.
        const speed=Math.hypot(d.vx,d.vy),k=Math.min(d.gain,2100/speed)*settings.touchInertia
        if(speed>155)this.inertia={x:d.vx*k,y:d.vy*k}
      }else if(d.moved&&!d.pan&&!this.place&&!SUPPORT[this.mode]&&this.mode!=='unload'){
        if(d.touch){
          d.p=point(e)
          if(Math.abs(d.a.x-d.p.x)<7||Math.abs(d.a.y-d.p.y)<7){
            if(!this.mode&&e.timeStamp-d.startedAt>=650&&dist(d.a,d.p)<7&&this.selection.length&&
                !building(this.selection[0])&&!w.pick(d.p,true))this.waypoint(w.from(d.p),null)
            return
          }
        }
        const list=this.mine.filter(u=>{
          if(building(u))return false
          const p=w.to(u);p.y-=(DEFS[u.type].flying?58:11)*w.zoom
          return inside(p.x,d.a.x,d.p.x)&&inside(p.y,d.a.y,d.p.y)
        })
        const units=list.filter(friendly)
        this.choose(units.length?units:list,d.add)
      }else if(!d.moved&&e.button!==1){
        // The modifier must be held for the whole secondary-button click.
        // A cancelled chord must not turn into a move or boarding order.
        if(d.force&&(d.cancelForce||!e.ctrlKey||e.button!==2||dist(d.a,point(e))>6))return
        this.tap(point(e),d.touch,d.right,d.add,d.force,d.enemyId)
      }
    }
    for(const event of ['pointerup','pointercancel','lostpointercapture'])this.listen(c,event,finish)
    this.listen(c,'pointerleave',()=>{this.pointer=null;this.hover=null;contact(this,null)})
    const theatre=$('theatre')
    const inspect=(e)=>{
      if(this.pinging)return
      const p=this.chartMap.point(e.clientX,e.clientY)
      w.cam=project(p)
      if(this.mode==='unload'||SUPPORT[this.mode])this.aim=p
    }
    this.listen(theatre,'pointerdown',e=>{
      if(!e.isPrimary)return
      e.preventDefault()
      theatre.setPointerCapture(e.pointerId)
      this.mapDrag={id:e.pointerId,targeting:!this.pinging&&!!(this.mode==='unload'||SUPPORT[this.mode])}
      inspect(e)
    })
    this.listen(theatre,'pointermove',e=>{if(this.mapDrag?.id===e.pointerId)inspect(e)})
    const cancelMap=e=>{
      if(this.mapDrag?.id!==e.pointerId)return
      if(this.mapDrag.targeting)this.aim=null
      this.mapDrag=null
    }
    this.listen(theatre,'pointerup',e=>{
      if(this.mapDrag?.id!==e.pointerId)return
      this.mapDrag=null
      if(this.pinging){
        const target=this.chartMap.point(e.clientX,e.clientY)
        if(this.issue({kind:'ping',...target})){
          sound('order')
          this.toast('已发送集结标记 · 仅队友可见')
        }
      }else{
        inspect(e)
        if(SUPPORT[this.mode])this.setTarget(this.aim)
      }
      this.chart(false)
    })
    const small=$('mini')
    // On radar a drag scouts; only a short tap may dispatch troops. For
    // strike/landing previews the final pointer-up sample owns the aim.
    const moveMap=(e,end=false)=>{
      const d=this.mapDrag
      if(d?.id!==e.pointerId)return
      if(end)this.mapDrag=null
      if(d.mode!==this.mode)return
      if(dist(d.a,point(e))>=7)d.moved=true
      const p=this.mini.point(e.clientX,e.clientY)
      if(d.targeting){
        if(d.right){if(end)this.cancel();return}
        w.cam=project(p)
        if(end)this.setTarget(p)
        else this.aim=p
      }else if(d.moved||!d.right&&(!this.mode||this.mode==='box')){
        w.cam=project(p)
      }else if(end){
        this.tap(w.to(p),e.pointerType!=='mouse',d.right,d.add)
      }
    }
    this.listen($('radar'),'pointerdown',e=>{
      if(this.mapDrag||![0,2].includes(e.button))return
      // Chrome may redirect a touch near the radar's bottom-right corner
      // to the expand key. Trust its visible bounds, not touch adjustment.
      if(e.target!==small){
        if(e.pointerType!=='touch'||!e.target.closest('#chartToggle'))return
        const {left,top,right,bottom}=$('chartToggle').getBoundingClientRect()
        if(inside(e.clientX,left,right)&&inside(e.clientY,top,bottom))return
        e.preventDefault()
      }
      this.follow=this.inertia=null
      small.setPointerCapture(e.pointerId)
      this.mapDrag={id:e.pointerId,a:point(e),mode:this.mode,targeting:!!(SUPPORT[this.mode]||this.mode==='unload'),right:e.button===2,add:e.shiftKey}
      moveMap(e)
    })
    this.listen(small,'pointermove',e=>moveMap(e))
    this.listen(small,'pointerup',e=>moveMap(e,true))
    for(const map of [small,theatre])for(const type of ['pointercancel','lostpointercapture'])this.listen(map,type,cancelMap)
    const groups=$('groups')
    this.listen(groups,'pointerdown',e=>{
      const button=e.target.closest('[data-act=group]')
      if(!button||!e.isPrimary||e.button!==0)return
      const key=button.dataset.value
      this.skipGroup=null
      const press=this.groupPress={id:e.pointerId,key,p:point(e),rect:button.getBoundingClientRect()}
      this.groupHold=setTimeout(()=>{
        if(this.groupPress!==press)return
        this.groupPress=null
        this.group(key,true)
        this.skipGroup=key
      },450)
    })
    const groupMotion=e=>{
      const press=this.groupPress
      if(!press||e.pointerId!==press.id)return
      const r=press.rect
      if(e.type==='pointermove'&&dist(press.p,point(e))<=10&&e.clientX>=r.left&&e.clientX<r.right&&e.clientY>=r.top&&e.clientY<r.bottom)return
      if(e.type!=='pointerup'||dist(press.p,point(e))>10)this.skipGroup=press.key
      this.groupPress=null
      clearTimeout(this.groupHold)
    }
    for(const event of ['pointermove','pointerup','pointercancel'])this.listen(window,event,groupMotion,{capture:true})
    const cat=$('catalog')
    const card=e=>e.target.closest('[data-act="produce"]')
    this.listen(cat,'pointerover',e=>{
      const el=card(e)
      if(!el||e.pointerType!=='mouse')return
      this.focusCard=el.dataset.value
      this.showInfo(this.focusCard)
      if($('intel').clientHeight<129)this.showInfo(this.focusCard,true,e.clientY)
    })
    this.listen(cat,'pointerout',e=>{
      if(e.pointerType==='mouse')$('hint').hidden=true
    })
    // A progress overlay can appear between down and up. Route the gesture
    // to the original tile, independently of animation, focus and click count.
    // Pointer actions are committed once on release. The browser may
    // retarget the following synthetic click to a newly visible cancel key.
    // Keyboard and screen-reader clicks (detail === 0) still reach app.js.
    this.listen(cat,'click',e=>{
      if(!e.detail||!e.target.closest('.production-card'))return
      e.preventDefault()
      e.stopPropagation()
    },{capture:true})
    this.listen(cat,'pointerdown',e=>{
      const cancel=e.target.closest('[data-act=cancelOne]'),el=cancel||card(e)
      // Primary touch is device-wide. A thumb on the field must not
      // suppress the single independent production gesture in the catalog.
      if(!el||this.touchCard||!e.isPrimary&&!(e.pointerType==='touch'&&this.pointers.size===1))return
      const type=cancel?el.dataset.item:el.dataset.value
      if(e.button===2)return this.cancelOne(type)
      if(e.button!==0)return
      const d=this.touchCard={el,cancel,type,p:point(e),id:e.pointerId,touch:e.pointerType==='touch',scroll:cat.scrollTop}
      el.setPointerCapture(e.pointerId)
      if(!cancel&&e.pointerType!=='mouse'){
        clearTimeout(this.itemHold)
        this.itemHold=setTimeout(()=>{
          if(this.touchCard!==d)return
          d.held=true
          this.showInfo(type,true,e.clientY)
          sound('select')
        },420)
      }
    })
    this.listen(cat,'pointermove',e=>{
      const d=this.touchCard
      if(d?.id===e.pointerId&&dist(d.p,point(e))>12){
        clearTimeout(this.itemHold)
        d.dragged=true
        $('hint').hidden=true
      }
    })
    for(const event of ['pointerup','pointercancel','lostpointercapture'])this.listen(cat,event,e=>{
      const d=this.touchCard
      if(!d||d.id!==e.pointerId)return
      this.touchCard=null
      clearTimeout(this.itemHold)
      if(d.held)$('hint').hidden=true
      if(event!=='pointerup'||d.held||!d.el.isConnected)return
      const dx=e.clientX-d.p.x,dy=e.clientY-d.p.y
      if(d.touch&&Math.abs(dx)>48&&Math.abs(dx)>2*Math.abs(dy)&&Math.abs(cat.scrollTop-d.scroll)<5){
        const i=this.tabs.indexOf(this.tab)
        this.catalog(this.tabs[(i+this.tabs.length-Math.sign(dx))%this.tabs.length])
        sound('click')
        return
      }
      if(d.dragged||dist(d.p,point(e))>14||Math.abs(cat.scrollTop-d.scroll)>5)return
      if(d.cancel){
        if(!d.cancel.hidden){this.cancelOne(d.type);sound('click')}
      }else this.produce(d.type)
    })
  }
  warn(point,message,seconds){
    this.alarm={x:point.x,y:point.y,message,until:this.g.time+seconds}
    $('alarm').hidden=false
    sound('siren')
  }
  battlefield(){
    const g=this.g,w=this.world,t=g.time
    for(const ping of g.pings||[]){
      if(this.lastPing?.time>=ping.time||ping.owner===this.player)continue
      this.lastPing=ping
      const indicator=$('lastPing')
      indicator.hidden=false
      indicator.style.setProperty('--signal',w.teams[ping.owner])
      label(indicator,slotName(g,ping.owner)+' 集结 · 定位')
      sound('select')
    }
    if(this.lastPing&&t-this.lastPing.time>=6)$('lastPing').hidden=true
    for(const s of g.strikes){
      if(s.id<=this.lastStrike)continue
      this.lastStrike=s.id
      if(s.kind==='drop'||s.kind==='paradrop')sound('flyby')
      const friend=allied(s.owner,this.player,g)
      if(s.kind==='super'){
        const d=superFor(g,s.owner)
        if(friend&&!d.friendlyFire)continue
        this.warn(s,friend?(s.owner===this.player?'己方':'队友')+'核弹 · 撤离':d.name+'来袭',s.time-t)
        radio('incoming',4)
        continue
      }
      if(friend)continue
      const barrage=s.kind==='barrage'
      this.warn(s,barrage?'撤离炮击区':'敌军空投',s.time-t)
      if(barrage)radio('incoming',4)
    }
    for(const e of g.events){
      if(e.id<=this.lastEvent)continue
      this.lastEvent=e.id
      const mine=e.owner===this.player,friend=e.kind==='capture'?e.owner===this.side:allied(e.owner,this.player,g)
      if(e.kind==='capture'){
        radio(friend?'capture':'lost',2)
        const held=g.mission?.supply?'已占站 · 本阶段余 $'+g.mission.supply.relayLeft+' · 支援每 5 秒 +2':'已占站 · 每 10 秒多收 $20，空投从零恢复需 150 秒'
        this.toast(friend?held:'敌军控制了中继站 · 选中部队后点抢站')
        continue
      }
      if(e.kind==='curtain'||e.kind==='chronoIn'){
        this.toast((mine?'我方':friend?'友军':'敌军')+(e.kind==='curtain'?'铁幕展开 · 12 秒':'超时空传送完成'))
        continue
      }
      if(e.kind==='super'){
        sound(g.factions[e.owner]==='soviet'?'impact':'pulse')
        this.toast(superFor(g,e.owner).name+'命中 · '+(g.factions[e.owner]==='soviet'?'冲击波扩散':'目标武器瘫痪 8 秒'))
        continue
      }
      if(!observedEvent(g,this.player,e))continue
      if(mine&&e.kind==='restored'){sound('deploy');this.toast(e.type==='bridge'?'桥梁修复 · 恢复通行':'工程师已修复建筑')}
      if(e.kind==='collapse')this.toast('桥梁已断 · 派工程师抢修')
      if(mine&&e.kind==='dropBlocked')this.toast('空投区被封锁，已退还支援能量')
      if(mine&&e.kind==='veteran'){
        radio('ace',1)
        this.toast(this.def(e.type).name+'  '+ '★'.repeat(e.rank)+'  ·  全属性 +'+10*e.rank+'%')
      }
      if(mine&&e.kind==='loaded'&&!(this.g.mission?.beach&&e.time<.5)){this.toast('接兵完成 · 点“登陆”选择目的地');sound('horn')}
      if(mine&&e.kind==='crowded')this.toast('登陆区受阻 · 重新指定陆地')
      if(mine&&e.kind==='unloaded'){
        const land=this.landing
        if(land&&e.source===land.ship&&this.selected.has(land.ship)){
          const units=this.mine.filter(u=>land.ids.includes(u.id))
          if(units.length)this.choose(units)
          this.landing=null
        }
        this.toast('部队已登陆');sound('deploy')
      }
      if(mine&&e.kind==='ready'){
        if(e.type==='transport')this.toast('运输船就绪 · 左侧“运兵”可定位')
        if(e.type==='mcv')this.toast('基地车就绪 · 左侧可定位')
        if(DEFS[e.type]?.naval)sound('horn')
        respond(this.faction,e.type,this.def(e.type).name,'select',true)
        sound('ready')
      }
      if((e.kind==='shot'||e.kind==='incoming')&&!friend&&!this.alarm&&t-this.lastAlarm>14){
        const base=DEFS[e.targetType]?.kind==='building'
        this.lastAlarm=t
        this.warn({x:e.tx,y:e.ty},base?'基地遇袭':'前线交火',4)
        radio(base?'alarm':'attack',3)
      }
      if(e.kind==='deposit'&&mine){
        const p=w.to(e)
        if(p.x>=-100&&p.y>=-100&&p.x<=w.w+100&&p.y<=w.h+100)sound('money',2*p.x/w.w-1)
      }
    }
    if(this.alarm){
      const left=Math.ceil(this.alarm.until-t)
      if(left<=0){this.alarm=null;$('alarm').hidden=true}
      else label($('alarm').querySelector('span'),this.alarm.message+(this.alarm.message.includes('撤离')||this.alarm.message.endsWith('来袭')?' '+left+'s':' · 定位'))
    }
  }
  advance(delta,ms){
    const w=this.world
    if(!w.watchSize)w.resize()
    if(!this.send){
      this.accum+=delta*settings.speed
      while(this.accum>=.05){
        step(this.g,.05)
        if(this.g.mission)updateMission(this.g,.05)
        this.accum-=.05
      }
    }
    const move=(a,b)=>Number(this.keys.has(a)||this.keys.has(b))
    const edge=this.edges.update(delta)
    const x=(move('KeyD','ArrowRight')-move('KeyA','ArrowLeft'))*delta*680+edge.x
    const y=(move('KeyS','ArrowDown')-move('KeyW','ArrowUp'))*delta*680+edge.y
    if(x||y){
      this.follow=null
      this.inertia=null
      w.pan(x,y)
    }
    if(this.pointer&&!this.drag&&(x||y||this.ctrlHeld))this.hover=w.pick(this.pointer,false)?.id
    if(this.inertia){
      const v=this.inertia,decay=Math.exp(-delta/.125)
      w.pan(v.x*.125*(1-decay),v.y*.125*(1-decay))
      v.x*=decay;v.y*=decay
      if(Math.hypot(v.x,v.y)<30)this.inertia=null
    }
    // A held placement glides beyond the visible area without a second hand.
    // Track the fingertip in screen space and resnap the preview as the map moves.
    const precise=this.drag?.touch&&this.drag.precise
    if((precise||this.drag?.relocating)&&!this.pinch){
      const p=this.drag.p, margin=34
      const drift=(pos,lo,hi)=>clamp((pos-hi+margin)/margin,0,1)-clamp((lo+margin-pos)/margin,0,1)
      const dx=drift(p.x,0,w.w),dy=drift(p.y,$('top').offsetHeight,w.h)
      if(dx||dy){
        const step=clamp(delta,0,.05)*330/Math.max(1,Math.hypot(dx,dy))
        w.pan(dx*step,dy*step)
        if(precise)this.precisionTarget(p)
      }
    }
    if(this.drag?.relocating)this.drag.site=snap(w.from(this.drag.p),'hq')
    this.interacting=!!(this.inertia||this.pinch||this.drag?.relocating||this.drag?.pan&&this.drag.moved||precise||x||y)
    if(this.follow){
      const target=this.g.entities.find(e=>e.id===this.follow)
      if(target){
        const goal=project(target),k=1-Math.exp(-delta*14)
        w.cam.x+=(goal.x-w.cam.x)*k
        w.cam.y+=(goal.y-w.cam.y)*k
      }
      if(!target?.moving&&target?.order!=='loading'&&target?.order!=='unload'&&this.g.time>(this.waitUntil||0))this.follow=null
    }
    this.battlefield()
    if(this.place&&this.pointer&&!this.drag)this.ghost=snap(w.from(this.pointer),this.place)
    if(!$('detachments').hidden&&(ms>this.branchesUntil||this.mode||this.place))$('detachments').hidden=true
    if(ms-this.lastHUD>=(this.interacting?175:100)||this.lastHUD<0){
      const aim=this.mode==='super'?(this.aim||(this.pointer?w.from(this.pointer):null)):null
      if(!$('chart').hidden)this.chartMap.draw(this.g,this.player,w.view,this.selected,aim,w.fog)
      if(!$('match').classList.contains('fold'))this.mini.draw(this.g,this.player,w.view,this.selected,aim,w.fog)
      this.hud()
      if(this.g.mission)missionHud(this)
      this.lastHUD=ms
    }
    if(this.place==='wall')this.previewWall()
    w.paint(this,delta)
    if(this.pointer&&(!this.checkCursor||ms-this.checkCursor>70)){contact(this,this.pointer);this.checkCursor=ms}
    if(!this.pointer&&this.touchUntil&&performance.now()>this.touchUntil){this.touchUntil=null;contact(this,null)}
  }
}
