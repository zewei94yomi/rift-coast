// Campaign scripts run only on the single-player simulation clock. Orders,
// movement, landing craft, fog, damage and logistics use the skirmish rules.
import {watches,outposts,assignments,routeBrief,closingWire} from './last-watch.js'
import {crossroads} from './crossroads.js'
import {canProduce,defFor,isTank,spottedBy,inSensorRange,createGame,command,spawn,step,updateBase,DEFS,maxHp} from './sim.js'
import {allowedSpecial} from './countries.js'
import {blocksGround} from './map.js'
import {bridgeSpans,terrainMap,terrainTarget} from './demolition.js'

// Approximate active game minutes from the route suite. Long emergencies
// and reading time are intentionally outside this estimate.
export const missionPlans={
  britain:{minutes:[3,5],seed:102,country:'uk',bonus:'保住两座雷达站'},
  sicily:{minutes:[3,5],seed:104,country:'uk',bonus:'集结三批失散的空降兵'},
  arnhem:{minutes:[3,5],seed:106,country:'uk',bonus:'撤回至少 8 名原桥头守军'},
  rhine:{minutes:[3,5],seed:108,country:'usa',bonus:'守桥期间不让敌军炸断桥面'},
  brest:{minutes:[3,5],seed:109,country:'ussr',bonus:'三辆疏散车全部离开要塞'},
  ladoga:{minutes:[4,6],seed:112,country:'ussr',bonus:'运粮车抵达时耐久不低于一半'},
  dnieper:{minutes:[3,5],seed:114,country:'ussr',bonus:'在高地会师时保住两艘渡船'},
  minsk:{minutes:[4,6],seed:115,country:'ussr',bonus:'截获全部三辆敌军通信车'},
  dunkirk:{minutes:[3,6],seed:101,country:'uk',bonus:'让 8 名失散士兵全部抵达码头'},
  alamein:{minutes:[4,7],seed:103,country:'uk',bonus:'在 3 分钟内打通防线并夺站'},
  normandy:{minutes:[3,5],seed:105,country:'usa',bonus:'保住首批两艘运输船'},
  ardennes:{minutes:[3,5],seed:107,country:'usa',bonus:'两辆补给车都抵达仓库'},
  moscow:{minutes:[4,6],seed:110,country:'ussr',bonus:'指挥所耐久始终不低于 75%'},
  stalingrad:{minutes:[3,5],seed:111,country:'ussr',bonus:'完成渡口行动后 60 秒内摧毁指挥雷达'},
  kursk:{minutes:[4,6],seed:113,country:'ussr',bonus:'42 秒内接防一处工棚，保住两座快修站'},
  berlin:{minutes:[4,6],seed:116,country:'ussr',bonus:'在 5 分钟内完成总攻'}
}

// Replacement pools are attached to the expedition, not to a mining economy.
// Only the opening deployment is restricted. Recovering the first objective
// opens the rear supply road even if the player delays the radio reply.
const columns={
  light:['轻装连','步兵、侦察车','rifle rocket scout engineer sharpshooter commando heavy mortar'],
  air:['截击联队','防空车、飞机、工兵','aa fighter heli engineer'],
  coast:['渡海梯队','运输船、步兵','transport rifle rocket para mortar engineer'],
  armor:['装甲纵队','装甲、步兵、工兵','tank scout rifle engineer teslaTank'],
  siege:['炮兵营','火炮、火箭兵、工兵','arty rocket mortar engineer'],
  cutOff:['孤军','工兵','engineer'],
  garrison:['守备队','步兵、装甲、防空','rifle rocket engineer mortar aa tank'],
  fast:['机动分队','侦察车、防空车、工兵','scout aa engineer']
}
const deployments={
  dunkirk:'light',britain:'air',alamein:'siege',sicily:'light',
  normandy:'coast',arnhem:'cutOff',ardennes:'armor',rhine:'fast',
  brest:'cutOff',moscow:'garrison',stalingrad:'light',ladoga:'siege',
  kursk:'armor',dnieper:'coast',minsk:'fast',berlin:'siege'
}
const provisions={
  easy:{opening:2250,advance:1100,relayCap:420},
  normal:{opening:1300,advance:750,relayCap:300},
  hard:{opening:820,advance:520,relayCap:240}
}
export function fieldSupply(id,difficulty){
  const [name,rule,types]=columns[deployments[id]]
  // One sortie goes to the airborne landing or a mechanized column.
  // Later sorties are earned at the two breakpoints, never by idling.
  const lifts=id==='moscow'?2:types.includes('tank')||id==='normandy'?1:0
  return {...provisions[difficulty],relayLeft:provisions[difficulty].relayCap,repairs:0,name,rule,allowed:types.split(' '),restricted:true,paid:0,lifts}
}
function resupply(g){
  const m=g.mission,s=m.supply,p=g.players[0]
  s.restricted=false
  s.paid++
  s.relayLeft=s.relayCap
  s.lifts+=m.difficulty==='easy'||m.beach||m.id==='moscow'?2:1
  const funds=s.ferryDebt&&s.paid===1?0:s.advance
  p.money+=funds
  p.stats.income+=funds
  m.message=(funds?'补给 +$'+funds:'首笔补给已抵救援费')+' · 空投余 '+s.lifts+' 架次。'+m.message
}

// The two road convoys share the same finite budget as training. The
// field choice is optional, never implicit in a radio response or a reload.
const independent=new Set(['dunkirk','arnhem','brest','ladoga','sicily'])
export const fieldTeams={
  shield:{name:'防空班',cost:480,units:'aa aa aa rocket rocket',effect:'防空车 ×3，火箭兵 ×2，空投 +1'},
  column:{name:'护卫排',cost:520,units:'tank tank arty rocket',effect:'坦克 ×2、火炮、火箭兵'},
  workshop:{name:'抢修组',cost:360,units:'engineer rocket scout',effect:'工兵、侦察车、火箭兵，保留抢修 ×1'}
}
// An intercepted order tells the player which supply line is at risk.
// They can hold it with a purchased escort, leave their own defenders, or
// build fixed defenses and take the supply money to the front.
const threats={
  britain: ['air',45,81,'后方雷达','东南低空'],
  rhine: ['armor',53,149,'指挥所','铁路侧翼'],
  alamein: ['armor',15,112,'指挥所','北侧洼地'],
  normandy: ['air',93,150,'指挥所','海面'],
  stalingrad: ['armor',54,143,'指挥所','厂区'],
  dnieper: ['air',82,131,'指挥所','河湾'],
  minsk: ['armor',12,108,'指挥所','林间小路'],
  berlin: ['air',55,135,'指挥所','西桥外侧']
}
function rearAlarm(g,m){
  if(m.difficulty==='easy'||!threats[m.id])return
  const [kind,x,y,label,road]=threats[m.id]
  const rear=(m.id==='britain'&&find(g,m.stations[1]))||find(g,m.hq)
  const title=rear.id===m.hq?'指挥所':label
  m.rearAlarm={kind,x,y,title,target:rear.id,road,warning:road+'方向，'+(kind==='air'?'机群':'装甲队')+'将在回电 24 秒后突袭'+title+'。调拨部队留守，也可自行布防。'}
}
function attackRear(g,m){
  const alert=m.rearAlarm
  if(!alert||alert.fired||alert.due==null)return
  const rear=find(g,alert.target)
  if(!rear){alert.fired=true;return}
  if(g.time>=alert.due-10&&!alert.warned){
    alert.warned=true
    m.message=alert.road+'敌情，10 秒后出动！点基地回防'+alert.title+'。'
  }
  if(g.time<alert.due)return
  alert.fired=true
  const force=alert.kind==='air'?'fighter fighter heli':'tank rocket scout tank'
  const approach=alert.kind==='air'?alert:
    [alert,mark(36,124),mark(48,159)].find(p=>!g.entities.some(e=>!e.owner&&near(e,p,10)))
  if(!approach){m.message='斥候封住了后方通道。敌军已经放弃这次迂回。';return}
  wave(g,approach.x,approach.y,force,rear,alert.title+'遭到迂回突袭，请留意后方！')
}
export function forwardTeams(g){
  const m=g.mission
  return !!m?.replyBy&&!independent.has(m.id)&&m.difficulty!=='easy'
}
function teamAnchor(g){
  const m=g.mission,contact=m.lastWatch?.front||m.marker
  // A lost objective cannot be used to teleport troops behind the enemy.
  const front=g.entities.filter(e=>combat(e)).sort((a,b)=>
    Math.hypot(a.x-contact.x,a.y-contact.y)-Math.hypot(b.x-contact.x,b.y-contact.y))[0]||find(g,m.hq)
  const rear=m.rearAlarm&&find(g,m.rearAlarm.target)
  return {point:rear||front,rear:!!rear}
}

// A field workshop is a banked repair order. Quote and execution use the
// same cap and eligibility so wounded escorts and structures count too.
function repairList(g){
  const eligible=[]
  for(const unit of g.entities){
    if(unit.owner||unit.hp<=0||DEFS[unit.type].flying||DEFS[unit.type].naval)continue
    const max=maxHp(g,unit)
    if(unit.hp<max)eligible.push({unit,amount:Math.min(max-unit.hp,Math.ceil(max*.5))})
  }
  return eligible
}
export function teamPreview(g){
  const {point,rear}=teamAnchor(g)
  const wounded=repairList(g)
  const label=rear?g.mission.rearAlarm.title:point.id===g.mission.hq?'指挥所':'前线'
  return {location:label+' ('+Math.floor(point.x)+', '+Math.floor(point.y)+')',
    count:wounded.length,hp:Math.round(wounded.reduce((sum,item)=>sum+item.amount,0))}
}
export function repairTeams(g){
  const m=g.mission
  if(!m?.supply.repairs||g.winner!==null||m.done)return '没有可用的抢修组'
  const wounded=repairList(g)
  if(!wounded.length)return '全线完好，保留抢修机会'
  let hp=0
  for(const {unit,amount} of wounded){
    unit.hp+=amount
    hp+=amount
  }
  m.supply.repairs--
  m.message='全线抢修完成 · '+wounded.length+' 处恢复 '+Math.round(hp)+' 耐久，余 '+m.supply.repairs+' 次。'
  return true
}
function commission(g,key){
  if(!forwardTeams(g)||!Object.hasOwn(fieldTeams,key))return false
  const m=g.mission,p=g.players[0],team=fieldTeams[key]
  if(p.money<team.cost)return false
  const {point,rear}=teamAnchor(g)
  const units=rally(g,team.units,point)
  if(rear)m.rearAlarm.guards=ids(units)
  p.money-=team.cost
  ;(m.supply.receipts??=[]).push({name:team.name,cost:team.cost,at:g.time,ids:ids(units)})
  if(key==='shield')m.supply.lifts++
  if(key==='workshop')m.supply.repairs++
  return true
}

// Use exactly the same country, producer, cash and prerequisite checks as
// the production cards. This also describes changes after a base is lost.
export function requisitions(g){
  const result={ready:[],locked:[]}
  for(const type of g.mission.supply.allowed){
    const why=canProduce(g,0,type),{name,cost}=defFor(g,0,type)
    if(why===true)result.ready.push(name)
    else if(!why.includes('专属')&&!why.includes('水域')){
      const condition=why==='资金不足'?'差 $'+(cost-g.players[0].money):why
      result.locked.push(name+'（'+condition+'）')
    }
  }
  return result
}

// A single emergency call per chapter. These are real units (or repairs of
// living units), never substitutions for a lost escort or a scripted goal.
export const fieldCalls={
  dunkirk:['港口急电','补满支援点，可呼叫弹幕掩护撤退。首令完成后也能在视野内空投。'],
  britain:['夜航中队','从尚存的雷达站起飞两架截击机，优先驰援海岸。'],
  alamein:['沙漠炮群','两门榴炮和一辆坦克赶到最靠近目标的地面部队身边。'],
  sicily:['点亮信标','增派两辆侦察车，分赴尚未接通的降落场。全部接通后改守北桥头。'],
  normandy:['舟艇预备队','在登陆艇附近补入一队重火力。登陆后调用，直接增援滩头。'],
  arnhem:['救护站','为还活着的原桥头守军包扎，恢复全部生命。'],
  ardennes:['抢修油库','修满仓库，恢复在途补给车一半的最大耐久。'],
  rhine:['铁桥工兵','在铁路桥南岸增派工兵、坦克和自行炮。由你决定抢修时机。'],
  brest:['铁道卫队','增援铁路出口，守军会逆向迎接撤离车队。'],
  moscow:['冬季预备队','南侧架设炮塔，投入一辆磁暴坦克、两辆重坦和两组火箭兵。'],
  stalingrad:['两岸渡船','在两翼各投入两组火箭兵，支援分兵合围。'],
  ladoga:['冰上抢修','抢修现役车辆，恢复最大耐久的四成。运粮车如仍在行驶则修满。'],
  kursk:['工棚抢修','修满仍在运转的快修站和周围 10 格内的友军战车。'],
  dnieper:['炮兵渡河','炮兵与重坦抵达滩头，须先让八名先遣队员过河。'],
  minsk:['林间伏兵','两辆重坦与两组火箭兵出现在林区出口，堵截通信车。'],
  berlin:['街垒突击队','两辆磁暴坦克、火箭炮和特工接应离目标最近的地面部队。']
}
export function callReserves(g){
  const m=g.mission
  if(m?.ferryCrisis&&!m.supply.ferryDebt&&!m.done&&g.winner===null)return lastFerry(g,m)
  if(!m||m.done||m.usedAid||g.winner!==null)return '已无法呼叫增援'
  const hq=find(g,m.hq)
  if(!hq)return '指挥中心失联'
  const first=g.entities.filter(combat).sort((a,b)=>Math.hypot(a.x-m.marker.x,a.y-m.marker.y)-Math.hypot(b.x-m.marker.x,b.y-m.marker.y))[0]||hq
  let healed=0
  const restore=(e,fraction=1)=>{
    if(!e||e.hp>=maxHp(g,e))return
    const max=maxHp(g,e)
    e.hp=Math.min(max,e.hp+Math.ceil(max*fraction))
    healed++
  }
  switch(m.id){
    case 'dunkirk':
      if(g.players[0].charge>=100)return '支援点已满，保留急电'
      g.players[0].charge=100
      break
    case 'britain': rally(g,'fighter fighter',remaining(g,m.stations)[0]||hq);break
    case 'alamein': rally(g,'arty arty tank',first);break
    case 'sicily':
      for(let i=0;i<2;i++)issued(g,0,rally(g,'scout',hq),m.drops[i]||m.north)
      break
    case 'normandy':
      rally(g,'para para rocket tank',m.stage===1?hq:m.beach)
      break
    case 'arnhem':
      for(const e of remaining(g,m.garrison))restore(e)
      break
    case 'ardennes':
      restore(find(g,m.depot))
      for(const e of remaining(g,m.convoy||[]))restore(e,.5)
      break
    case 'rhine': rally(g,'engineer tank arty',mark(m.span.x,m.span.y+9));break
    case 'brest': issued(g,0,rally(g,'tank rocket rocket',m.exit),m.gate);break
    case 'moscow': deploy(g,0,'turret',20,153).fieldIssued=true; rally(g,'teslaTank tank tank rocket rocket',mark(hq.x,hq.y+6));break
    case 'stalingrad':
      for(const p of m.flanks)rally(g,'rocket rocket',p)
      break
    case 'ladoga':
      for(const e of g.entities)if(!e.owner&&DEFS[e.type].producer==='factory'&&e.hp>0)restore(e,e.id===m.truck?1:.4)
      break
    case 'kursk':
      for(const depot of remaining(g,m.depots)){
        restore(depot)
        for(const e of g.entities)if(combat(e)&&!DEFS[e.type].infantry&&near(e,depot,10))restore(e)
      }
      break
    case 'dnieper':
      if(m.stage===1)return '先遣队还没过河，保留增援'
      rally(g,'tank arty arty',m.beach)
      break
    case 'minsk': rally(g,'tank tank rocket rocket',m.exit);break
    case 'berlin': rally(g,'teslaTank teslaTank arty commando',first);break
    default:return '未接通后方'
  }
  if(!healed&&['arnhem','ardennes','ladoga','kursk'].includes(m.id))return '暂无可救治或抢修的目标，保留机会'
  m.usedAid=true
  m.message=fieldCalls[m.id][0]+(healed?'完成，救护或抢修 '+healed+' 个目标。':'已响应。')
  return true
}

const mark=(x,y,label)=>({x,y,label})
const at=(e,label)=>mark(e.x,e.y,label)
const near=(e,p,r)=>Math.hypot(e.x-p.x,e.y-p.y)<=r
const find=(g,id)=>g.entities.find(e=>e.id===id&&e.hp>0)
const clock=(g,m)=>g.time-m.since
const sec=n=>Math.max(0,Math.ceil(n-1e-6))+' 秒'
const combat=e=>e.owner===0&&e.hp>0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility&&!DEFS[e.type].flying&&!DEFS[e.type].naval
const occupied=(g,p,r=5)=>g.entities.some(e=>combat(e)&&near(e,p,r))
const ids=units=>units.map(e=>e.id)
const issued=(g,owner,units,dest,kind='attackMove')=>units.length&&command(g,owner,{kind,ids:ids(units),x:dest.x,y:dest.y})
const rally=(g,types,point)=>squad(g,0,point.x,point.y,types)
const remaining=(g,ids)=>ids.map(id=>find(g,id)).filter(Boolean)
const point=(m,markers)=>{
  m.markers=markers
  m.marker=markers[0]??null
}
function phase(g,stage,objective,markers,message){
  Object.assign(g.mission,{stage,objective,message,progress:'',since:g.time})
  point(g.mission,markers)
}
function missed(g,text,at=g.time){
  g.mission.medalLoss??={at,text}
}
// Save the first irreversible loss. Later repairs and replacements can
// preserve the main objective but cannot rewrite the field report.
function recordHandOver(g,m){
  if(m.bonusMet||m.medalLoss)return
  switch(m.id){
    case 'dunkirk':missed(g,'最后一班船出港时，到港 '+m.saved+'/8 人');break
    case 'sicily':missed(g,'渡桥前未接应'+m.drops.map(p=>p.label).join('、')+'的空降兵');break
    case 'arnhem':missed(g,'登船结束，原桥头守军归队 '+remaining(g,m.garrison).filter(e=>near(e,m.exit,9)).length+'/8 人');break
    case 'ardennes':missed(g,'补给车抵达仓库 '+m.delivered.length+'/2 辆');break
    case 'brest':missed(g,'疏散车驶出要塞 '+m.escapedTrucks.length+'/3 辆');break
    case 'ladoga':{
      const truck=find(g,m.truck)
      missed(g,'粮车抵达时耐久只剩 '+Math.floor(100*truck.hp/maxHp(g,truck))+'%，要求 50%')
      break
    }
    case 'minsk':missed(g,'漏过 '+m.leaks.length+' 辆通信车');break
    default: missed(g,'未达成「'+m.bonus+'」')
  }
}
function finish(g,won,reason){
  if(won&&!g.mission.lastWatch)return turn(g,g.mission)
  g.winner=won?0:1
  Object.assign(g.mission,{done:true,reason,message:reason})
}
function once(m,key,condition){
  if(!condition||m.triggered[key])return false
  m.triggered[key]=true
  return true
}

// Search outward from a road or rally point. A player may have fortified
// that point or destroyed the bridge next to it before a later wave arrives.
function fieldUnit(g,owner,type,x,y){
  const d=DEFS[type]
  if((d.faction&&g.factions[owner]!==d.faction)||!allowedSpecial(g.countries[owner],type))throw Error('战役部署兵种与国家不符 '+type)
  return spawn(g,owner,type,x,y)
}
function deploy(g,owner,type,x,y){
  const d=DEFS[type],b=d.kind==='building',size=b?d.size:1,offset=(size%2)*.5
  const ax=Math.floor(x)+offset,ay=Math.floor(y)+offset,map=terrainMap(g)
  const ok=(x,y)=>{
    const r=size/2
    if(x<r||y<r||x>g.size-r||y>g.size-r)return false
    for(let i=x-r;i<x+r;i++)for(let j=y-r;j<y+r;j++){
      const t=map[i+j*g.size]
      if(d.naval?t!=='water':blocksGround(t)||t==='bridge')return false
      if(b&&(t==='road'||g.ores.some(o=>o.x===i+.5&&o.y===j+.5)))return false
    }
    if(!g.beacon.disabled&&near(g.beacon,{x,y},r+1))return false
    return !g.entities.some(e=>{
      const u=DEFS[e.type]
      const gap=r+(u.kind==='building'?u.size/2:.32)
      return Math.abs(x-e.x)<gap&&Math.abs(y-e.y)<gap
    })
  }
  for(let r=0;r<=18;r++){
    for(let j=-r;j<=r;j++)for(let i=-r;i<=r;i++){
      if(Math.max(Math.abs(i),Math.abs(j))===r&&ok(ax+i,ay+j))
        return fieldUnit(g,owner,type,ax+i,ay+j)
    }
  }
  throw Error('无法部署战役单位 '+type)
}
// Only vehicles issued as cargo for a scripted objective lose deployment.
// The field HQ in Berlin and every player-built MCV retain that command.
function missionTruck(e,missionLabel){
  return Object.assign(e,{missionProtected:true,missionLabel})
}
function squad(g,owner,x,y,types){
  return types.split(' ').map(type=>deploy(g,owner,type,x,y))
}
function wave(g,x,y,types,target,line){
  const m=g.mission
  const list=types.split(' ')
  if(m.difficulty==='easy'&&list.length>2)list.pop()
  if(m.difficulty==='hard')list.push(list.length<4?'rocket':'tank')
  const units=squad(g,1,x,y,list.join(' '))
  issued(g,1,units,target)
  m.groups.push({ids:ids(units),goal:at(target)})
  if(line)m.message=line
  return ids(units)
}

// Each dispatch pauses in the UI. If the player defers a choice, the battle
// resumes and the decision stays open until they explicitly answer.
function requestOrder(g,m,focus){
  delete m.sight
  m.replyBy=true
  phase(g,m.stage+1,'点电报，选择行动方案',[focus],'请在电报中决定下一步。暂缓后仍可随时回复。')
  m.progress='等待指令'
  resupply(g)
}
const branchFor=m=>crossroads[m.id].paths[m.route]
export function selectRoute(g,index,kit=''){
  const m=g.mission
  if(!m?.replyBy||g.winner!=null||m.done||![0,1].includes(index))return false
  if(kit&&!commission(g,kit))return false
  if(m.lastWatch)return watchOrder(g,m,index)
  delete m.replyBy
  m.route=index
  const p=branchFor(m),sites=p.sites.map(s=>mark(...s))
  const op=m.operation={sites,elapsed:0,leg:0}
  let goal=sites,title
  if(p.kind==='escort'||p.kind==='intercept'){
    const escort=p.kind==='escort'
    const truck=deploy(g,escort?0:1,'mcv',sites[0].x,sites[0].y)
    if(escort)missionTruck(truck,sites[0].label)
    op.truck=truck.id
    sites[0]=at(truck,sites[0].label)
    title=escort?'地面队接应'+sites[0].label:'拦截'+sites[0].label
    if(escort){
      goal=[sites[0]]
      op.crew=ids(squad(g,0,truck.x,truck.y,'rocket rifle'))
    }else squad(g,1,truck.x,truck.y,'scout rocket')
  }else if(p.kind==='breach'){
    title='摧毁两处敌军据点'
    op.posts=sites.map((s,i)=>{
      const site=deploy(g,1,i?'turret':'bunker',s.x,s.y)
      squad(g,1,s.x,s.y,i?'tank rifle':'rocket scout')
      sites[i]=at(site,s.label)
      return site.id
    })
    updateBase(g)
  }else if(p.kind==='relay'){
    title='依次接通信号'
    goal=[sites[0]]
  }else title=p.kind==='twin'?'同时守住两处标记':'守住'+sites[0].label
  phase(g,m.stage+1,title,goal,p.name+'。'+p.task)
  m.progress='地面部队执行'
  return true
}
function playOrder(g,m){
  if(m.replyBy){
    m.progress='电报待回复'
    return
  }
  const p=branchFor(m),o=m.operation,t=clock(g,m)
  const {sites}=o
  let done=false,goal=sites[0]
  if(p.kind==='escort'||p.kind==='intercept'){
    const escort=p.kind==='escort',truck=find(g,o.truck)
    if(!truck&&escort)return finish(g,false,sites[0].label+'已被摧毁。')
    if(!truck){
      if(!o.captured){
        o.captured=true
        m.objective='守住车辆残骸，回收电文'
        m.message='敌车已经抛锚。守住残骸八秒，让译电员抄下那页密码！'
        point(m,[at(o.lastSeen||sites[0],'电文')])
      }
      const close=occupied(g,m.marker)
      if(close)o.elapsed+=m.dt
      m.progress=(close?'抄收':'靠近残骸')+' · '+sec(8-o.elapsed)
      done=o.elapsed>=8-1e-6
    }else{
      o.lastSeen=at(truck,sites[0].label)
      const dest=sites[1]
      if(escort&&!o.linked&&g.entities.some(e=>combat(e)&&near(e,truck,6)&&!o.crew.includes(e.id))){
        o.linked=g.time
        m.objective='守住车辆，清理前路'
        m.message='接应成功！司机正在预热。派一路先遣队清出前路，留一路保护车辆。'
      }
      const depart=escort?o.linked&&g.time>=o.linked+10:t>=22
      if(!o.departed&&depart){
        o.departed=true
        issued(g,escort?0:1,[truck],dest,'move')
        if(escort){
          m.objective='掩护车辆到'+dest.label
          m.message=sites[0].label+'已出发。沿途掩护，在路口提前清障。'
        }else m.message='敌车已经出发！在出口前拦住它，别让它呼叫援兵。'
      }
      if(o.departed){
        const distance=Math.hypot(truck.x-dest.x,truck.y-dest.y)
        point(m,[dest,at(truck,sites[0].label)])
        m.progress='距'+dest.label+' '+Math.ceil(distance)+' 格'
        if(distance<5){
          done=true
          if(!escort)m.escaped=true
        }else if(truck.order==='guard')issued(g,escort?0:1,[truck],dest,'move')
      }else if(o.linked){
        point(m,[at(truck,sites[0].label),dest])
        m.progress='出发 '+sec(10-(g.time-o.linked))
      }else m.progress=escort?'靠近车辆':'敌车出发 '+sec(22-t)
    }
  }else if(p.kind==='breach'){
    const active=remaining(g,o.posts)
    done=!active.length
    if(!done){
      goal=active[0]
      point(m,active.map(e=>sites[o.posts.indexOf(e.id)]))
      m.progress='摧毁 '+(2-active.length)+'/2'
    }
  }else{
    const target=p.kind==='relay'?[sites[o.leg]]:sites
    const enemyAt=q=>g.entities.some(e=>e.owner===1&&e.hp>0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility&&near(e,q,4))
    const weak=target.filter(q=>!occupied(g,q)||enemyAt(q))
    // A brief incursion pauses the link but preserves both teams’ work.
    if(!weak.length)o.elapsed+=m.dt
    point(m,weak.length?weak:target)
    goal=m.marker
    const label=p.kind==='relay'?o.leg+1+'/2':p.kind==='twin'?(2-weak.length)+'/2':''
    m.progress=(weak.some(enemyAt)?'驱离守军':weak.length?'待进驻':'坚守')+label+' · '+sec(p.seconds-o.elapsed)
    if(o.elapsed>=p.seconds-1e-6){
      if(p.kind==='relay'&&!o.leg){
        o.leg=1
        o.elapsed=0
        point(m,[sites[1]])
        m.message='第一段接通！转进'+sites[1].label+'，把信号传下去。'
        wave(g,...p.raid,sites[1])
      }else done=true
    }
  }
  if(done){
    if(m.escaped)wave(g,...p.raid,sites[1])
    else{
      const rallyPoint=p.kind==='intercept'?m.marker:sites.at(-1)
      const force=rally(g,p.help,rallyPoint)
      m.routeReward={at:g.time,ids:ids(force),types:force.map(e=>e.type)}
    }
    delete m.operation
    scripts[m.id].resume(g,m)
    m.message=(m.escaped?'敌车逃脱，援兵逼近！':p.name+'完成，增援已到。')+m.message
    return
  }
  // Once contact is made, the counterattack seeks the least defended
  // objective, or cuts across the route in front of an exposed escort.
  if(!o.counter&&t>=(p.kind==='escort'?14:8)){
    o.counter=true
    const [x,y,types]=p.raid
    if(p.kind==='escort')goal=sites[1]
    if(p.kind==='twin'||p.kind==='breach'){
      const cover=q=>g.entities.filter(e=>combat(e)&&near(e,q,10)&&observed(g,e)).length
      goal=[...m.markers].sort((a,b)=>cover(a)-cover(b))[0]
    }
    if(p.kind==='intercept')goal=o.captured?m.marker:sites[1]
    wave(g,x,y,types,goal,'敌军反击，正向'+(goal.label||'前线')+'移动。')
  }
}

// Both sides keep the explored map. Scripted artillery, coordinated
// attacks and reserve dispatches additionally require a live forward
// observer. A retreating squad should not call down fire forever.
function observed(g,e){
  return inSensorRange(g,1,e.x,e.y)&&spottedBy(g,1,e)
}
function commandGroups(g,m){
  if(g.time<(m.thinkAt||0)||m.difficulty==='easy')return
  const hard=m.difficulty==='hard'
  m.thinkAt=g.time+(hard?1.6:2.8)
  const targets=g.entities.filter(e=>e.owner===0&&e.hp>0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].flying&&!DEFS[e.type].naval&&observed(g,e))
  // The observer needs a dense, visible group and enough real support.
  // Players can move, split up, or knock out the spotter before the shot.
  if(!m.replyBy&&g.players[1].charge>=80&&g.time>(m.scanAfter||0)){
    const crowded=q=>targets.filter(u=>near(u,q,3.5)&&combat(u)).length
    if(m.sight){
      const spot=m.sight
      if(g.time>=spot.time){
        if(crowded(spot)>=3&&command(g,1,{kind:'barrage',x:spot.x,y:spot.y})===true){
          m.message='敌炮开火！立即离开红圈！'
        }else m.message='观察哨失去目标。敌方炮击取消。'
        m.scanAfter=g.time+27
        delete m.sight
      }
    }else{
      const group=targets.find(e=>combat(e)&&crowded(e)>=(hard?6:8))
      if(group){
        m.sight={x:group.x,y:group.y,time:g.time+6}
        m.message='截获敌军炮击坐标！分散密集部队，撤离标记区。'
      }
    }
  }
  m.groups=m.groups.filter(group=>{
    const units=remaining(g,group.ids)
    if(!units.length)return false
    for(const e of units){
      if(e.order==='attack')continue
      const hunter=e.type==='tankHunter',fast=e.type==='scout'
      let best=null,score=0
      for(const other of targets){
        const range=Math.hypot(e.x-other.x,e.y-other.y)
        if(range>DEFS[e.type].range+(hard?4:2))continue
        const weight=hunter&&isTank(other.type)?40:other.type==='arty'?26:other.type==='mcv'?20:hunter&&DEFS[other.type].producer==='factory'?17:
          fast&&DEFS[other.type].infantry?13:other.hp<maxHp(g,other)*.35?14:0
        if(weight-range>score){score=weight-range;best=other}
      }
      if(best){
        command(g,1,{kind:'attack',ids:[e.id],target:best.id})
        m.priorityShots++
      }else if(e.order==='guard'&&!near(e,group.goal,5))issued(g,1,[e],group.goal)
    }
    return true
  })
}

const dunkirk={
  setup(g,m){
    const port=deploy(g,0,'depot',16,142)
    m.port=port.id
    m.pickups=[mark(18.5,109.5,'西堤失散队'),mark(59.5,132.5,'东桥失散队')]
    m.returning=[]
    m.saved=0
    squad(g,0,17,143,'scout tank sharpshooter engineer')
    phase(g,1,'派地面部队接应两队散兵',m.pickups,'堤岸来电。两支小队被困，派侦察车靠近标记，他们会自己跑回码头！')
  },
  resume(g,m){
    const port=find(g,m.port)
    phase(g,4,'保卫码头维修站 45 秒',[at(port,'码头')],'汽笛响了！守住维修站，给拖船留出四十五秒。')
    wave(g,52,106,'scout tank rifle rocket',port)
  },
  tick(g,m){
    const port=find(g,m.port)
    const aboard=new Set(g.entities.flatMap(e=>e.cargoIds||[]))
    const markers=[...m.pickups]
    for(const id of [...m.returning]){
      const e=find(g,id)
      if(!e&&aboard.has(id))continue
      if(!e||near(e,port,5)){
        if(e)m.saved++
        m.returning=m.returning.filter(v=>v!==id)
      }else{
        if(e.order==='guard')issued(g,0,[e],port,'move')
        if(!markers.length)markers.push(at(e,'撤离中'))
      }
    }
    if(m.saved+4*m.pickups.length+m.returning.length<6)return finish(g,false,'撤离队伍伤亡过重，不足六人。')
    if(m.stage===1){
      for(const p of m.pickups){
        if(!occupied(g,p))continue
        const men=rally(g,'rifle rifle rifle rocket',p)
        issued(g,0,men,port,'move')
        m.returning.push(...ids(men))
        m.pickups=m.pickups.filter(q=>q!==p)
        markers.splice(markers.indexOf(p),1)
        m.message=p.label.slice(0,2)+'接头成功，四名步兵正奔向码头。掩护他们！'
      }
      if(once(m,'bridge',g.time>=32))
        wave(g,85,113,'rifle scout rocket',port,'追兵已踏上东桥。别让他们冲进码头！')
      if(once(m,'road',g.time>=58))
        wave(g,25,77,'tank rifle rifle',port,'西堤传来发动机声。把后卫拉回港口。')
      point(m,[...markers,at(port,'码头')])
      m.progress='接应 '+(2-m.pickups.length)+'/2 · 归队 '+m.saved+'/6'
      if(m.saved>=6){
        requestOrder(g,m,at(port,'码头'))
      }
    }else{
      const t=clock(g,m)
      m.progress='归队 '+m.saved+'/8 · '+sec(45-t)
      if(once(m,'rear',t>=18))wave(g,19,103,'tank scout rocket rifle',port,'最后一队追兵压上西堤。码头还在装船！')
      if(t>=45)finish(g,true,'最后一艘船已离岸。海峡对面收到信号，撤离成功。')
    }
    m.bonusMet=m.saved===8
  }
}

const alamein={
  setup(g,m){
    const west=deploy(g,1,'bunker',45,90),east=deploy(g,1,'bunker',96,127)
    m.posts=[west.id,east.id]
    squad(g,1,45,90,'rifle tank rocket')
    squad(g,1,96,127,'rifle rifle tankHunter')
    squad(g,0,24,143,'tank tank arty arty sharpshooter rocket')
    phase(g,1,'击毁沙脊两翼地堡',[at(west,'西翼地堡'),at(east,'东翼地堡')],'探照灯扫过沙脊。用榴炮敲掉两翼地堡，再从中路突进。')
  },
  resume(g,m){
    phase(g,4,'夺取中继站并控制 25 秒',[at(g.beacon,'中继站')],'通道已开。占住电台，等装甲旅穿过缺口。')
    wave(g,121,65,'tankHunter tank rifle rocket',g.beacon)
  },
  tick(g,m){
    m.bonusMet=g.time<=180
    if(m.stage===1){
      const sites=remaining(g,m.posts)
      point(m,sites.map(e=>at(e,e.id===m.posts[0]?'西翼地堡':'东翼地堡')))
      m.progress='已摧毁 '+(2-sites.length)+'/2'
      if(once(m,'flank',sites.length===1))
        wave(g,98,44,'tank tank scout rocket',sites[0],'敌装甲从山口回援。注意剩下那座地堡。')
      if(!sites.length){
        requestOrder(g,m,at(g.beacon,'中继站'))
      }
    }else defendRelay(g,m,25,'敌军退向西方。车队驶过缺口，追击开始。')
  }
}

function defendRelay(g,m,duration,reason){
  const b=g.beacon
  if(b.owner===0&&b.capturing===null&&!b.contested)m.held+=m.dt
  m.progress=(b.contested?'争夺中':b.owner===0?'控制中':'待占领')+' · '+sec(duration-m.held)
  if(m.held>=duration-1e-6)finish(g,true,reason)
}

// Both crossing objectives count passengers who have actually disembarked.
// A body on the Dnieper's near bank still needs a boat. In Normandy a road
// around the estuary also lets a disembarked squad reach the beach on foot.
function stranded(g,m){
  const p=g.players[0],need=m.id==='dnieper'?8:1
  const own=g.entities.filter(e=>e.owner===0&&e.hp>0)
  const troops=own.filter(combat)
  if(troops.filter(e=>e.landedAt&&(need===1||e.y<110)).length>=need)return ''
  const boats=own.filter(e=>e.type==='transport')
  const embarked=boats.reduce((n,b)=>n+b.cargoTypes.filter(type=>!DEFS[type].utility).length,0)
  if(boats.length&&troops.length+embarked>=need)return ''
  const has=type=>own.some(e=>e.type===type)||p.buildQueue.some(item=>item.type===type)
  const cost=type=>defFor(g,0,type).cost
  // A pending vessel is already paid for. If the shipyard is gone, include
  // its replacement. A second journey costs no extra fuel.
  const hull=boats.length?0:(has('shipyard')?0:cost('shipyard'))+
    (p.navyQueue.some(job=>job.type==='transport')?0:cost('transport'))
  const recruits=p.unitQueue.filter(job=>!DEFS[job.type].utility).length
  const reserves=need===1&&(!m.usedAid||(m.supply.lifts&&has('airfield')))?1:0
  const missing=Math.max(0,need-troops.length-embarked-recruits-reserves)
  const crew=missing?missing*cost('rifle')+(has('barracks')?0:cost('barracks')):0
  const balance=p.money+(g.beacon.owner===0?m.supply.relayLeft:0)
  if(hull+crew<=balance)return ''
  return [hull?'缺渡船':'',missing?'缺 '+missing+' 名战斗员':''].filter(Boolean).join('、')
}
function checkCrossing(g,m){
  if(!m.beach)return
  if(m.stage!==1){
    if(m.ferryCrisis)delete m.ferryCrisis
    return
  }
  const reason=stranded(g,m)
  if(reason){
    const action=m.supply.ferryDebt?'重新登陆':'最后救援'
    if(!m.ferryCrisis)m.message=reason+'。点电报可选「'+action+'」，也可回收军费自行补员。'
    m.ferryCrisis=reason
    m.progress='点电报 · '+action
  }else if(m.ferryCrisis)delete m.ferryCrisis
}
function lastFerry(g,m){
  if(m.stage!==1||!stranded(g,m))return '渡河编制已恢复'
  const river=m.id==='dnieper'
  const boat=deploy(g,0,'transport',river?26:19,139)
  const manifest=river?'rocket rocket mortar mortar rifle rifle rifle rifle':'tank para para rocket'
  const team=manifest.split(' ').map(type=>fieldUnit(g,0,type,boat.x,boat.y))
  command(g,0,{kind:'load',ids:ids(team),target:boat.id})
  m.supply.ferryDebt=true
  delete m.ferryCrisis
  m.message='首笔补给抵作船费。最后一艘船在港口装载 '+team.length+' 名战斗员，护送他们登陆！'
  return true
}

const normandy={
  setup(g,m){
    deploy(g,0,'shipyard',16.5,142.5)
    const first=deploy(g,0,'transport',19,139)
    deploy(g,0,'destroyer',21,136)
    const second=deploy(g,0,'transport',13,140)
    m.boats=[first.id,second.id]
    // Board through the real ferry logic before handing over both craft.
    for(const ship of [first,second]){
      const cargo=['tank','tank','para','para'].map(t=>fieldUnit(g,0,t,ship.x,ship.y))
      command(g,0,{kind:'load',ids:ids(cargo),target:ship.id})
    }
    step(g)
    step(g)
    deploy(g,1,'bunker',95,75)
    squad(g,1,99,72,'rifle rifle rocket scout')
    m.beach=mark(55.5,84.5,'登陆滩头')
    phase(g,1,'运输船在滩头 7 格内登陆',[m.beach],'两艘艇已经满载。点「运兵」找到船，选「登陆」，在滩头标记附近放下部队。')
  },
  resume(g,m){
    phase(g,5,'控制中继站 45 秒',[at(g.beacon,'中继站')],'反击来了！敌装甲正从两条岔道逼近。舰炮和空投都可以支援。')
    wave(g,37,56,'scout tank tank rifle rocket',g.beacon)
  },
  tick(g,m){
    if(m.stage===1){
      const count=g.entities.filter(e=>combat(e)&&e.landedAt&&near(e,m.beach,7)).length
      m.progress=count?'已登陆':'等待载员上岸'
      if(!g.entities.some(e=>e.owner===0&&e.type==='transport')&&once(m,'rescue',true)){
        deploy(g,0,'transport',19,139)
        m.message='后备运输船抵港。选中船点「接兵」，再把部队送到滩头。'
      }
      if(count){
        phase(g,2,'夺取滩头中继站',[at(g.beacon,'中继站')],'滩头已接通！向内陆推进，占领中继站，给后续梯队指路。')
        wave(g,110,46,'scout rifle rifle',g.beacon)
      }
    }else if(m.stage===2){
      m.progress=g.beacon.contested?'争夺中':'占领 '+Math.floor(g.beacon.progress*100)+'%'
      if(g.beacon.owner===0){
        requestOrder(g,m,at(g.beacon,'中继站'))
      }
    }else{
      if(once(m,'east',clock(g,m)>=18))
        wave(g,125,64,'tankHunter scout tank rocket',g.beacon,'东侧路口发现反坦克车，别让它们架好炮。')
      defendRelay(g,m,45,'第二梯队上岸。海滩公路恢复通行。')
    }
  }
}

const ardennes={
  setup(g,m){
    const depot=deploy(g,0,'depot',56,104)
    m.depot=depot.id
    m.delivered=[]
    squad(g,0,55,107,'para para rocket')
    squad(g,0,23,144,'tank tank scout para rocket arty')
    phase(g,1,'派地面部队驰援被围仓库',[at(depot,'仓库')],'北面侦察队将在 46 秒后进攻。先派侦察车穿林接应，装甲沿公路增援。')
    m.garrison=ids(g.entities.filter(e=>combat(e)&&near(e,depot,8)))
  },
  resume(g,m){
    const depot=find(g,m.depot)
    const trucks=squad(g,0,17,144,'mcv mcv').map(e=>missionTruck(e,'补给车'))
    const escort=squad(g,0,18,143,'tank para rocket')
    issued(g,0,escort,depot)
    m.convoy=ids(trucks)
    issued(g,0,trucks,depot,'move')
    phase(g,4,'护送补给车到仓库',[at(trucks[0],'补给车'),at(depot,'仓库')],'两辆补给车已自动出发。护送至少一辆抵达，沿途用侦察车探路。')
    wave(g,14,112,'scout tank tankHunter',mark(30,135))
  },
  tick(g,m){
    const depot=find(g,m.depot)
    if(m.stage===1){
      if(once(m,'siege',g.time>=46))
        wave(g,49,76,'rifle rifle scout rocket',depot,'林子里有动静！守军正在接敌。')
      if(once(m,'shells',g.time>=83))
        wave(g,82,108,'tank arty rocket scout',depot,'仓库附近出现炮兵。再不打通林道就来不及了！')
      m.progress=(g.time<46?'北袭 '+sec(46-g.time)+' · ':'')+'仓库 '+Math.ceil(depot.hp*100/maxHp(g,depot))+'%'
      if(g.entities.some(e=>combat(e)&&!m.garrison.includes(e.id)&&near(e,depot,7))){
        requestOrder(g,m,at(depot,'仓库'))
      }
    }else{
      const trucks=remaining(g,m.convoy)
      for(const e of trucks){
        if(m.delivered.includes(e.id))continue
        if(near(e,depot,5))m.delivered.push(e.id)
        else if(e.order==='guard')issued(g,0,[e],depot,'move')
      }
      if(once(m,'ambush',clock(g,m)>=9&&m.stage===4))
        wave(g,65,127,'tank scout rocket',mark(30,135),'林道南面还有伏兵，保护车队！')
      m.bonusMet=m.delivered.length===2
      if(m.stage===4){
        if(!trucks.length)return finish(g,false,'补给车全部损失，仓库得不到补给。')
        m.progress='抵达 '+m.delivered.length+'/2'
        point(m,[...trucks.map(e=>at(e,'补给车')),at(depot,'仓库')])
        if(m.delivered.length){
          phase(g,5,'守住仓库直到卸货完成',[at(depot,'仓库')],'货到了！再坚持三十秒，别让他们炸掉仓库。')
          wave(g,68,116,'tankHunter tank tank rifle rocket',depot)
        }
      }else{
        m.progress='抵达 '+m.delivered.length+'/2 · '+sec(30-clock(g,m))
        if(clock(g,m)>=30)finish(g,true,'车队卸货完毕。被围守军重新领到了燃料和弹药。')
      }
    }
  }
}

const moscow={
  setup(g,m){
    const target=deploy(g,1,'factory',83,137)
    m.target=target.id
    m.waves=0
    m.bonusMet=true
    squad(g,0,18,147,'tank tank rocket rocket engineer')
    squad(g,1,83,137,'tankHunter rocket scout')
    phase(g,1,'守住指挥所，抵挡三波进攻',[at(find(g,m.hq),'指挥所')],'雪线尽头响起履带声。还有时间修工事，别让他们摸到指挥所。')
  },
  resume(g,m){
    const target=find(g,m.target)
    if(!target)return finish(g,true,'敌人已经失去前进基地，最后一波进攻被击退。')
    phase(g,4,'反攻，摧毁敌前线工厂',[at(target,'前线工厂')],'敌军攻势衰竭。越过雪线，摧毁前线工厂，结束围攻。')
  },
  tick(g,m){
    const hq=find(g,m.hq)
    if(m.stage===1){
      const t=g.time
      if(once(m,'recon',t>=63)){
        // A ridge patrol exploits an exposed base entrance while the second
        // column is fighting. Use only defenders seen by the German scouts.
        const north=g.entities.filter(e=>combat(e)&&observed(g,e)&&e.y<hq.y).length
        const south=g.entities.filter(e=>combat(e)&&observed(g,e)&&e.y>=hq.y).length
        wave(g,37,north<south?121:160,'tank scout rocket',hq,north<south?'北坡还有一队敌军，快封住路口！':'一队装甲绕到南坡，掩护指挥所！')
      }
      if(once(m,'first',t>=14)){
        wave(g,43,137,'scout tank rifle rocket',hq,'第一波沿公路突进。前沿哨位开火！')
        m.waves++
      }
      if(once(m,'second',t>=45)){
        wave(g,55,154,'tank tankHunter rocket rocket tank arty',hq,'第二波从南侧绕行，注意反坦克车。')
        m.waves++
      }
      if(once(m,'third',t>=78)){
        wave(g,46,133,'tankHunter tank tank rocket scout arty tankHunter tank',hq,'最后一波！预备队从后方赶到，稳住阵脚。')
        squad(g,0,12,158,'tank tank arty rocket rocket mortar')
        m.waves++
      }
      m.progress=(m.waves?'第 '+m.waves+'/3 波':'准备防御')+' · '+sec(105-t)
      if(t>=105){
        if(!m.spotter){
          const p=mark(33,139,'雪线观察点')
          if(!occupied(g,p,4)){
            point(m,[p])
            m.objective='派地面兵侦察雪线'
            m.progress='侦察敌工厂方向'
            if(once(m,'snow',true))m.message='侦察员在公路尽头发现新履带。派地面兵到雪线观察点确认反击方向！'
            return
          }
          m.spotter=true
        }
        if(m.usedAid)rally(g,'tank rocket arty',hq)
        requestOrder(g,m,at(hq,'指挥所'))
      }
    }else{
      const target=find(g,m.target)
      if(!target)return finish(g,true,'敌军前线工厂陷落，首都保卫战告捷。')
      m.progress='工厂耐久 '+Math.ceil(target.hp*100/maxHp(g,target))+'%'
    }
  }
}

const stalingrad={
  setup(g,m){
    m.flanks=[mark(39.5,75.5,'北线'),mark(96.5,128.5,'南线')]
    const command=deploy(g,1,'radar',82,39)
    m.target=command.id
    squad(g,1,40,75,'rifle rifle rocket')
    squad(g,1,96,128,'scout rifle rocket')
    deploy(g,1,'turret',78,40)
    squad(g,1,82,39,'tankHunter tank rocket rifle tankHunter scout')
    squad(g,0,19,144,'tank tank tank arty rocket rocket scout engineer')
    phase(g,1,'地面部队同时封锁两翼 12 秒',m.flanks,'北线过桥，南线沿河。两路必须同时站住，才能掐断敌军的补给。')
  },
  resume(g,m){
    const target=find(g,m.target)
    if(!target){
      m.bonusMet=true
      return finish(g,true,'补给线已断，敌前线指挥所已经沉默。')
    }
    phase(g,4,'摧毁敌指挥雷达',[at(target,'指挥雷达')],'包围圈已闭合。北翼获增援，突袭敌军指挥雷达！')
    squad(g,0,43,73,'assault tank arty')
  },
  tick(g,m){
    if(m.stage===1){
      const open=m.flanks.filter(p=>!occupied(g,p))
      if(open.length)m.held=0
      else m.held+=m.dt
      point(m,open.length?open:m.flanks)
      m.progress='封锁 '+(2-open.length)+'/2 · '+sec(12-m.held)
      if(once(m,'breakout',open.length===1)){
        wave(g,85,79,'scout rocket tank',m.flanks.find(p=>p!==open[0]),'封锁了一侧！留下守军，派另一支部队压住另一侧。')
      }
      if(m.held>=12-1e-6){
        requestOrder(g,m,at(g.beacon,'河岸'))
      }
    }else{
      m.bonusMet=clock(g,m)<=60
      const target=find(g,m.target)
      if(!target)return finish(g,true,'电台停止呼叫。包围圈内的敌军失去指挥。')
      m.progress='雷达耐久 '+Math.ceil(target.hp*100/maxHp(g,target))+'%'
    }
  }
}

const kursk={
  setup(g,m){
    const east=deploy(g,0,'depot',32,140),north=deploy(g,0,'depot',26,126)
    m.depots=[east.id,north.id]
    m.pickets=[at(east,'东侧工棚'),at(north,'北侧工棚')]
    m.tanks=[]
    squad(g,0,21,143,'tank tank tank arty arty rocket rocket assault')
    phase(g,1,'接防任一工棚，歼灭两路装甲群',[at(east,'东侧快修站'),at(north,'北侧快修站')],'42 秒内派小队进入一处工棚 5 格，救出一辆重坦并由该侧反击。留守指挥所、战后接防则改获一次全线抢修。')
  },
  resume(g,m){
    // A timely patrol opens its flank for the counterattack. A late patrol
    // salvages the repair tools but has to bring reinforcements from HQ.
    const flank=m.earlyPicket?m.secured:mark(23,134,'指挥所')
    m.counterFlank=flank.label
    const detachment=rally(g,m.earlyPicket?'tank tank rocket rocket mortar':'tank rocket rocket mortar',flank)
    m.counterTeam=ids(detachment)
    const reserve=m.difficulty==='easy'?'tankHunter tankHunter tank tank':
      m.difficulty==='hard'?'tankHunter tankHunter tankHunter tankHunter tank tank tank':'tankHunter tankHunter tankHunter tank tank'
    m.tanks=ids(squad(g,1,46,100,reserve))
    squad(g,1,44,99,'rocket rocket scout')
    phase(g,4,'击毁敌反坦克预备队',[mark(46,100,'反坦克预备队')],m.counterFlank+'增援到位。派步兵和火箭炮掩护坦克反击！')
  },
  tick(g,m){
    const base=find(g,m.hq)
    // Even if the base guns win both engagements, a road must be inspected.
    if(m.stage===1&&!m.secured){
      m.secured=m.pickets.find(p=>g.entities.some(e=>combat(e)&&near(e,p,5)&&
        ['move','attackMove','patrol'].includes(e.order)))
      if(m.secured){
        m.picketTime=g.time
        m.earlyPicket=g.time<=42+1e-6&&!!find(g,m.depots[m.pickets.indexOf(m.secured)])
        m.bonusMet=m.earlyPicket&&remaining(g,m.depots).length===2
        if(!m.earlyPicket)m.supply.repairs++
        m.message=m.secured.label+(m.earlyPicket?'及时接防！重坦归队，反击部队将在此集结。':'清点完毕，重坦未能修复。电报可用一次全线抢修。')
      }
    }
    if(once(m,'east',g.time>=12))
      m.tanks.push(...wave(g,65,138,'tank tank tankHunter tank',base,'第一路沿东侧公路冲击工棚。把炮兵放在坦克后面！'))
    if(once(m,'north',g.time>=42))
      m.tanks.push(...wave(g,26,93,'tank tank tank tankHunter tankHunter',base,'第二路从北侧山口压下来了！'))
    const alive=remaining(g,m.tanks)
    if(alive.length){
      const nearest=alive.sort((a,b)=>Math.hypot(a.x-base.x,a.y-base.y)-Math.hypot(b.x-base.x,b.y-base.y))
      point(m,nearest.map(e=>at(e,e.type==='tankHunter'?'坦克杀手':'突击坦克')))
    }else if(!m.triggered.north&&m.triggered.east)point(m,[mark(26,126,'北侧山口')])
    if(m.stage===1){
      m.progress=(!m.triggered.north?'下一波 '+sec((m.triggered.east?42:12)-g.time):'残敌 '+alive.length+' 辆')
      if(!m.secured&&g.time<42)m.progress+=' · 接防余 '+sec(42-g.time)
      if(m.triggered.north&&!alive.length){
        if(!m.secured){
          point(m,m.pickets)
          m.progress='派兵接防任一工棚'
          return
        }
        requestOrder(g,m,at(base,'指挥所'))
      }
    }else{
      m.progress='残敌 '+alive.length+' 辆'
      if(!alive.length)finish(g,true,'最后一辆敌车停止射击。公路重新回到我方手里。')
    }
  }
}

const berlin={
  setup(g,m){
    m.posts=[deploy(g,1,'bunker',46,107).id,deploy(g,1,'turret',60,98).id]
    m.target=g.entities.find(e=>e.type==='hq'&&e.owner===1).id
    deploy(g,1,'turret',145,27)
    deploy(g,1,'turret',149,34)
    deploy(g,1,'bunker',111,49)
    squad(g,1,48,106,'tank rifle rocket scout')
    squad(g,1,76,79,'tankHunter tank rifle rocket')
    squad(g,1,113,48,'tankHunter rocket tank arty tankHunter arty')
    squad(g,1,98,60,'scout tank rocket arty')
    squad(g,1,138,24,'tankHunter tank rifle scout')
    squad(g,0,22,144,'assault assault tank tank tank arty arty rocket rocket mortar commando engineer')
    phase(g,1,'扫清两座外围火力点',remaining(g,m.posts).map(e=>at(e,'外围火力点')),'外围炮位封住了进城的路。集中火箭炮逐个拔掉，别在路口挤成一团。')
  },
  resume(g,m){
    const target=find(g,m.target)
    if(!target)return finish(g,true,'电台发来最后一封电报。城中火力已全部沉寂。')
    phase(g,5,'攻克敌军指挥中心',[at(target,'敌军指挥中心')],'电台已转交我军。工兵送来一辆基地车，第二梯队抵达。向敌军指挥中心总攻！')
    squad(g,0,75,88,'mcv assault assault tank tank arty arty commando rocket rocket')
    wave(g,127,31,'tank tankHunter rifle scout tank tank',g.beacon)
  },
  tick(g,m){
    m.bonusMet=g.time<=300
    if(m.stage===1){
      const posts=remaining(g,m.posts)
      point(m,posts.map(e=>at(e,'外围火力点')))
      m.progress='已摧毁 '+(2-posts.length)+'/2'
      if(!posts.length){
        phase(g,2,'夺取城中电台',[at(g.beacon,'城中电台')],'外线失守，守军正向电台集结。占领电台，联络第二梯队。')
        wave(g,99,61,'tankHunter tank rocket scout',g.beacon)
      }
    }else if(m.stage===2){
      m.progress=g.beacon.contested?'争夺中':'占领 '+Math.floor(g.beacon.progress*100)+'%'
      if(g.beacon.owner===0){
        requestOrder(g,m,at(g.beacon,'电台'))
      }
    }else{
      const target=find(g,m.target)
      if(!target)return finish(g,true,'指挥中心陷落。城中的电台终于可以广播停火消息。')
      m.progress='目标耐久 '+Math.ceil(target.hp*100/maxHp(g,target))+'%'
      if(once(m,'last',target.hp<maxHp(g,target)*.6))
        wave(g,144,12,'tankHunter rocket scout',target,'后方还有装甲车。别停下，掩护炮兵完成最后一轮射击！')
    }
  }
}

// The rear garrison sends patrols if the advance stalls. Hitting its HQ
// shuts down this route, while the frontline mission still has to be won.
const reserves={
  dunkirk:[100,'scout tank rocket','码头收到警报，后方又有敌人追上来了。'],
  alamein:[80,'tank tankHunter rocket rifle','北方升起沙尘。敌军后方有装甲车驶出。'],
  normandy:[90,'tank rifle rifle rocket','公路上发现增援。敌人要夺回滩头。'],
  moscow:[155,'tank tank scout rocket','前线工厂还在运转，新的战车正开往我方基地。'],
  stalingrad:[74,'tank scout rifle rocket','补给车队已出城，敌军试图冲开包围圈。'],
  berlin:[134,'tank tankHunter rocket scout arty','空中侦察报告，敌人又派出了一支守备队。']
}
function sendReserves(g,m){
  const route=reserves[m.id]
  if(!route||m.done||clock(g,m)<8)return
  const [delay,types,line]=route
  const factor=m.difficulty==='easy'?1.5:m.difficulty==='hard'?.8:1
  // The Moscow column must clear the south road before it can leave
  // the factory. A first counterattack never pre-empts the wire itself.
  if(m.id==='moscow'&&!m.nextPatrol&&g.time<212&&m.usedAid)return
  if(g.time<(m.nextPatrol??delay*factor))return
  m.nextPatrol=g.time+65*factor
  const source=m.id==='moscow'?find(g,m.target):g.entities.find(e=>e.owner===1&&e.type==='hq')
  if(!source||g.entities.filter(e=>e.owner===1&&DEFS[e.type].kind==='unit').length>=28)return
  const target=m.id==='dunkirk'?find(g,m.port):
    m.id==='normandy'||m.id==='berlin'?g.beacon:find(g,m.hq)
  wave(g,source.x,source.y,types,target,line)
}


// Air raid squadrons come from the coast. The last one changes its route
// when the air scouts have seen AA vehicles massed around the forward post.
const britain={
  setup(g,m){
    deploy(g,0,'power',24,153)
    deploy(g,0,'airfield',27,144)
    const rear=g.entities.find(e=>e.owner===0&&e.type==='radar')
    const coast=deploy(g,0,'radar',52,121)
    m.stations=[coast.id,rear.id]
    m.intercept=at(coast,'海岸防线')
    m.airfield=deploy(g,1,'airfield',105,129).id
    m.squadrons=[]
    deploy(g,0,'flak',49,120)
    deploy(g,0,'flak',21,153)
    squad(g,0,19,143,'fighter fighter aa aa aa rocket rocket')
    phase(g,1,'海岸设防，拦截三轮空袭',[at(coast,'海岸雷达'),at(rear,'后方雷达')],'将 1 队飞机或 2 队防空车派往海岸雷达 7 格内，至少守住一座雷达。')
  },
  resume(g,m){
    const field=find(g,m.airfield)
    if(!field)return finish(g,true,'敌军前进机场已经被摧毁。警报解除。')
    squad(g,0,52,121,'fighter tank arty aa')
    phase(g,4,'摧毁敌机前进机场',[at(field,'前进机场')],'空勤班找到最后一张航图。趁敌机正在补充燃料，摧毁跑道尽头的机库！')
    wave(g,108,126,'fighter fighter',field)
  },
  tick(g,m){
    if(m.stage===4){
      const field=find(g,m.airfield)
      if(!field)return finish(g,true,'雷达屏幕上最后一个航迹也消失了。解除灯火管制。')
      m.progress='机场耐久 '+Math.ceil(100*field.hp/maxHp(g,field))+'%'
      return
    }
    const posts=remaining(g,m.stations)
    if(!m.deployed&&g.entities.some(e=>!e.owner&&(e.type==='fighter'||e.type==='aa'||e.type==='rocket')&&near(e,m.intercept,7))){
      m.deployed=true
      m.message='沿岸拦截线已接通，留意后方的回波。'
    }
    for(const [i,start] of [10,38,71].entries()){
      if(!once(m,'raid'+i,g.time>=start))continue
      const far=posts[0]
      const mobile=g.entities.filter(e=>!e.owner&&e.type==='aa'&&near(e,far,12)&&observed(g,e)).length
      const station=i===1||i===2&&mobile>1?posts.at(-1):far
      const size=[3,3,5][i]+({easy:-1,normal:0,hard:1})[m.difficulty]
      const planes=squad(g,1,i===1?43:82,i===1?68:83,Array(size).fill('fighter').join(' '))
      issued(g,1,planes,station)
      m.squadrons.push(...ids(planes))
      m.message='第 '+(i+1)+' 批敌机飞向'+(station===far?'海岸！':'后方！')+' 调动防空车，别让机群靠近天线。'
      point(m,[at(station,'空袭目标'),...posts.filter(e=>e!==station).map(e=>at(e,'雷达'))])
    }
    const n=remaining(g,m.squadrons).length
    m.progress='敌机 '+n+' 架 · '+sec(90-g.time)
    if(g.time>=90){
      if(!m.deployed){
        point(m,[m.intercept])
        m.progress='派对空部队到海岸'
        return
      }
      squad(g,0,30,138,'aa aa rocket tank')
      requestOrder(g,m,at(posts[0],'雷达站'))
    }
  }
}

// Scattered glider parties can be found in any order. Pushing for the
// bridge before the third rescue trades the medal for an earlier foothold.
const sicily={
  setup(g,m){
    m.drops=[mark(34,128,'橄榄园'),mark(67,146,'干河床'),mark(99,124,'磨坊')]
    m.north=mark(62,86,'北桥头')
    squad(g,0,18,144,'scout tank tank rocket sharpshooter engineer')
    squad(g,1,62,85,'tank rifle rocket scout')
    phase(g,1,'接应至少两批空降兵，再夺北桥头',m.drops,'滑翔机落在了三处不同的田里。地面部队靠近后，空降兵会从隐蔽处出来。')
  },
  resume(g,m){
    m.convoy=[missionTruck(deploy(g,0,'mcv',61,119),'工兵车').id]
    issued(g,0,remaining(g,m.convoy),m.north,'move')
    phase(g,4,'守住车队渡桥通道',[m.north],'工兵车正驶过大桥。掩护它到北岸，再守住桥头三十秒！')
    wave(g,100,56,'tank tankHunter rifle rocket',m.north)
  },
  tick(g,m){
    if(m.stage===1){
      for(const site of m.drops){
        if(!occupied(g,site))continue
        m.drops=m.drops.filter(p=>p!==site)
        rally(g,'rocket commando rifle',site)
        m.message='找到'+site.label+'的弟兄了。他们手上还有武器！'
      }
      m.bonusMet=!m.drops.length
      if(once(m,'guard',m.drops.length<=1)){
        wave(g,124,91,'scout tank rifle',m.north,'敌军也发现了信号，从东桥绕过来了！')
      }
      if(m.drops.length<=1&&occupied(g,m.north)){
        requestOrder(g,m,m.north)
        return
      }
      point(m,m.drops.length>1?m.drops:[...m.drops,m.north])
      m.progress='接应 '+(3-m.drops.length)+'/3 · '+(m.drops.length<=1?'可过桥':'继续搜索')
    }else{
      const truck=find(g,m.convoy[0])
      if(!truck)return finish(g,false,'工兵车已损失，无法架设通路。')
      if(near(truck,m.north,6)&&occupied(g,m.north))m.held+=m.dt
      if(!near(truck,m.north,6)&&truck.order==='guard')issued(g,0,[truck],m.north,'move')
      if(once(m,'last',m.held>13))wave(g,47,60,'tank rocket scout',m.north,'北坡有敌人。工兵还在排除路障！')
      m.progress=(truck.y<100?'北岸':'渡桥中')+' · '+sec(30-m.held)
      if(m.held>=30)finish(g,true,'第一辆补给车已过河。桥面刚够下一辆车通过。')
    }
  }
}

// Only members of the original bridge garrison count. Fresh troops cannot
// be swapped in to claim an evacuation. Survivors may retreat before the
// rear guard if the advance parties can hold the depot without them.
const arnhem={
  setup(g,m){
    const post=deploy(g,0,'depot',72,88)
    m.post=post.id
    m.exit=mark(72,128,'南岸集结地')
    m.garrison=ids(squad(g,0,71,91,'rifle rifle rocket rocket rifle rocket sharpshooter commando rifle rocket rifle rifle sharpshooter rifle rocket commando'))
    squad(g,0,39,134,'tank tank arty scout rocket engineer')
    deploy(g,0,'turret',77,86)
    phase(g,1,'守住北岸救护所 60 秒',[at(post,'救护所')],'敌军沿着街垒向河岸推进。编队 1 是北岸守军，2 队装甲从南岸过桥接应。')
  },
  resume(g,m){
    phase(g,4,'撤回至少六名原守军',[m.exit],'上级撤回了最后的增援。选编队 1 退回南岸，把守军带回去！')
    wave(g,41,74,'tank scout rifle rocket',mark(72,91))
  },
  tick(g,m){
    if(m.stage===1){
      const post=find(g,m.post)
      if(once(m,'push1',g.time>=9))wave(g,108,84,'tank scout rifle rocket',post,'东北侧的街垒已经失守！')
      if(once(m,'push2',g.time>=33))wave(g,54,46,'tank tankHunter rifle arty',post,'敌人在废墟后架炮，提前堵住路口！')
      m.progress='救护所 '+Math.ceil(post.hp*100/maxHp(g,post))+'% · '+sec(60-g.time)
      if(g.time>=60)requestOrder(g,m,at(post,'救护所'))
    }else{
      const team=remaining(g,m.garrison)
      const home=team.filter(e=>near(e,m.exit,9))
      m.bonusMet=home.length>=8
      m.progress='归队 '+home.length+'/6 · 生还 '+team.length
      const stray=team.find(e=>!home.includes(e))
      if(stray)point(m,[m.exit,at(stray,'待撤守军')])
      if(home.length>=6){
        m.boatAt??=g.time+12
        m.progress='归队 '+home.length+'/6 · '+sec(m.boatAt-g.time)
        if(home.length>=8||g.time>=m.boatAt)finish(g,true,'余部已抵达南岸。失守的桥头仍在燃烧。')
      }else delete m.boatAt
    }
  }
}

// The damaged span is initially standing. Its existing hit points require
// no grid edits. Standard engineer and demolition orders handle every later
// transition, including a second collapse while the task force is crossing.
const rhine={
  setup(g,m){
    const bridge=bridgeSpans(g.seed)[0]
    m.span=mark(bridge.cx,bridge.cy,'铁路桥')
    m.bridgeKey=bridge.key
    g.landmarks={[bridge.key]:140}
    m.bonusMet=true
    squad(g,0,32,139,'engineer engineer tank tank arty para para')
    squad(g,1,63,83,'rifle rifle scout rocket')
    phase(g,1,'派工程师修满铁路桥，再占北桥头',[m.span],'桥腹还有一段钢梁悬着。选工程师点桥面抢修，再派装甲夺下对岸。')
  },
  resume(g,m){
    phase(g,4,'清除敌炮，铁路桥完好通车 35 秒',[m.span],'守军正炮击桥面！截住敌方炮兵，工程师补满耐久后通行计时继续。')
    squad(g,0,58,126,'engineer tank arty')
    const attackers=squad(g,1,95,65,m.difficulty==='hard'?'arty arty tank rocket':'arty tank rocket')
    m.shellers=ids(attackers.filter(e=>e.type==='arty'))
    command(g,1,{kind:'demolish',ids:m.shellers,x:m.span.x,y:m.span.y})
    issued(g,1,attackers.filter(e=>e.type!=='arty'),mark(66,88))
  },
  tick(g,m){
    const bridge=terrainTarget(g,m.span.x,m.span.y),intact=bridge.hp===bridge.maxHp
    const north=mark(66,88,'北桥头')
    if(m.stage===1){
      point(m,intact?[north]:[m.span,north])
      m.progress=intact?'桥梁已修复':'桥梁耐久 '+Math.ceil(100*bridge.hp/bridge.maxHp)+'%'
      if(intact&&occupied(g,north))requestOrder(g,m,north)
    }else{
      const guns=remaining(g,m.shellers)
      point(m,[...guns.map(e=>at(e,'敌炮')),intact?north:m.span])
      if(intact&&occupied(g,north))m.held+=m.dt
      m.progress=(!intact?'需抢修':!occupied(g,north)?'守北岸':'敌炮 '+guns.length)+' · '+sec(35-m.held)
      if(m.held>=35&&intact&&!guns.length)finish(g,true,'列车没有来。第一批渡河的是步兵，他们把担架一副副抬过桥。')
    }
  }
}

const brest={
  setup(g,m){
    m.gate=mark(58,117,'要塞南门')
    m.exit=mark(37,147,'铁路出口')
    m.escapedTrucks=[]
    m.garrison=ids(squad(g,0,57,116,'rifle rifle rocket rocket'))
    squad(g,0,22,144,'tank tank arty scout rocket engineer')
    phase(g,1,'夺回南门，接通要塞内线',[m.gate],'电话只剩一阵忙音。派新部队过南桥，找到守门的通信班。')
  },
  resume(g,m){
    m.trucks=ids(squad(g,0,58,97,'mcv mcv mcv').map(e=>missionTruck(e,'疏散车')))
    phase(g,4,'掩护至少两辆疏散车离开',[m.gate,m.exit],'伤员车依次出门。第一辆上桥后敌军会从两翼追击。')
    wave(g,27,91,'rifle scout rocket',m.gate)
  },
  tick(g,m){
    if(m.stage===1){
      if(once(m,'assault',g.time>=10))wave(g,111,95,'scout rifle rifle',m.gate,'桥头已经遭到射击，守门班在等你。')
      m.progress='突破南桥'
      if(g.entities.some(e=>combat(e)&&!m.garrison.includes(e.id)&&near(e,m.gate,6)))requestOrder(g,m,m.gate)
    }else{
      const t=clock(g,m),moving=[]
      for(const [i,id] of m.trucks.entries()){
        if(m.escapedTrucks.includes(id))continue
        const truck=find(g,id)
        if(!truck)continue
        if(near(truck,m.exit,6)){m.escapedTrucks.push(id);continue}
        moving.push(truck)
        if(t>i*9&&truck.order==='guard')issued(g,0,[truck],m.exit,'move')
      }
      const n=m.escapedTrucks.length
      point(m,[...moving.map(e=>at(e,'疏散车')),m.exit])
      m.progress='抵达 '+n+'/3 · 待撤 '+moving.length
      if(once(m,'ambush',t>13))wave(g,88,137,'tank scout rifle',mark(58,141),'南桥外发现敌军。派先头部队护住出口！')
      if(n+moving.length<2)return finish(g,false,'伤员车损失过多，守门班已失去联络。')
      if(!moving.length){
        m.bonusMet=n===3
        finish(g,true,'车厢里的伤员听到了汽笛。南门的电话从此再也没有响过。')
      }
    }
  }
}

const ladoga={
  setup(g,m){
    m.posts=[deploy(g,1,'bunker',53,108).id,deploy(g,1,'turret',109,88).id]
    squad(g,0,24,144,'tank tank tank rocket mortar arty arty scout')
    squad(g,1,51,110,'rifle rifle tank')
    squad(g,1,109,88,'tankHunter scout rocket')
    phase(g,1,'拔除湖岸两座封锁哨',remaining(g,m.posts).map(e=>at(e,'封锁哨')),'铁路以南全是哨所。用远程火力开路，一旦两个哨所都失守，敌人就会退回林子。')
  },
  resume(g,m){
    const truck=missionTruck(deploy(g,0,'mcv',31,127),'运粮车')
    m.truck=truck.id
    m.stops=[mark(53,108,'装粮站'),mark(83,108,'冰岸'),mark(109,88,'面包房')]
    m.leg=0
    squad(g,0,32,129,'tank rifle rocket rocket')
    phase(g,4,'带队领航，护送粮车进城',[m.stops[0],at(truck,'粮车')],'车灯全部关闭。地面部队先到标记处打信号，司机看见后才会前进。')
  },
  tick(g,m){
    if(m.stage===1){
      const targets=remaining(g,m.posts)
      if(!targets.length)return requestOrder(g,m,mark(83,108,'湖岸'))
      point(m,targets.map(e=>at(e,'封锁哨')))
      m.progress='突破 '+(2-targets.length)+'/2'
      if(once(m,'ice',targets.length===1))wave(g,135,73,'tank tankHunter scout',targets[0],'敌军正赶去另一处哨所。绕开正面的火线！')
    }else{
      const truck=find(g,m.truck)
      if(!truck)return finish(g,false,'运粮车已损失，城里等不到这批面粉了。')
      const stop=m.stops[m.leg]
      if(occupied(g,stop)&&truck.order==='guard')issued(g,0,[truck],stop,'move')
      point(m,[stop,at(truck,'粮车')])
      m.progress=(m.leg+1)+'/3 · '+(truck.order==='guard'?'待引导':'行驶中')+' '+Math.ceil(truck.hp*100/maxHp(g,truck))+'%'
      if(near(truck,stop,5)){
        m.leg++
        if(m.leg===3){
          m.bonusMet=truck.hp>=maxHp(g,truck)*.5
          return finish(g,true,'车轮碾过最后一段冰壳。面包房的炉子重新生起了火。')
        }
        const target=m.stops[m.leg]
        wave(g,69+m.leg*26,134,m.leg===1?'scout rifle rocket':'tank tankHunter rocket',target,'树林里有发动机声。赶到'+target.label+'，给司机打信号！')
      }
    }
  }
}

const dnieper={
  setup(g,m){
    deploy(g,0,'shipyard',16.5,142.5)
    const boats=squad(g,0,26,139,'transport transport')
    m.boats=ids(boats)
    for(const ship of boats){
      const group=['tank','rocket','rocket','rifle','rifle','mortar'].map(t=>fieldUnit(g,0,t,ship.x,ship.y))
      command(g,0,{kind:'load',ids:ids(group),target:ship.id})
    }
    step(g)
    step(g)
    m.beach=mark(53,93,'滩头')
    m.posts=[deploy(g,1,'turret',44,60).id,deploy(g,1,'bunker',93,62).id]
    squad(g,1,57,66,'scout rocket rifle')
    phase(g,1,'卸下两船先遣队，至少八人上岸',[m.beach],'两船满载。选编队 1、2 分别登陆，务必让八个作战单位登上河岸。')
  },
  resume(g,m){
    m.hill=mark(75,44,'高地')
    rally(g,'assault tank arty rocket rifle',mark(57,65))
    phase(g,5,'守住高地，引导炮兵过河',[m.hill],'北岸信号升起。留一队警戒，派地面部队登上高地。四十秒后，炮兵就能跟上来！')
    wave(g,111,22,'tank scout tankHunter rifle',m.hill)
  },
  tick(g,m){
    if(m.stage===1){
      const landed=g.entities.filter(e=>combat(e)&&e.landedAt&&e.y<98&&near(e,m.beach,12))
      m.progress='河岸集结 '+landed.length+'/8'
      if(landed.length>=8){
        phase(g,2,'夺取河岸上方的两处炮位',remaining(g,m.posts).map(e=>at(e,'炮位')),'先遣队已经上岸。远离水边，清掉坡上的火力点！')
        rally(g,'tank arty arty rocket',m.beach)
      }
      if(!g.entities.some(e=>e.owner===0&&e.type==='transport')&&once(m,'relief',true)){
        deploy(g,0,'transport',26,139)
        m.message='增援渡船就绪。选船接兵，补足登陆部队。'
      }
    }else if(m.stage===2){
      const targets=remaining(g,m.posts)
      if(!targets.length)return requestOrder(g,m,mark(57,65,'山口'))
      point(m,targets.map(e=>at(e,'炮位')))
      m.progress='炮位 '+(2-targets.length)+'/2'
    }else{
      if(occupied(g,m.hill))m.held+=m.dt
      if(once(m,'last',m.held>14))wave(g,122,51,'tank tankHunter scout rifle',m.hill,'最后一波反击！坡顶至少留一支小队。')
      m.progress=(occupied(g,m.hill)?'坚守':'待占领')+' · '+sec(40-m.held)
      if(m.held>=40)finish(g,true,'对岸亮起灯火。夜渡结束，后续梯队开始登岸。')
    }
  }
}

const minsk={
  setup(g,m){
    m.exit=mark(28,96,'林区出口')
    m.cars=ids(squad(g,1,137,109,'mcv mcv mcv'))
    m.leaks=[]
    squad(g,0,21,144,'tank tank scout scout arty rocket rocket')
    squad(g,1,87,97,'scout rocket tank')
    phase(g,1,'拦截通信车，至少截停两辆',[m.exit,mark(63,118,'铁路道口')],'通信车 55 秒后从东侧货场出发。首车走南线铁路道口，第二辆绕北线，全都会经过林区出口。')
  },
  resume(g,m){
    const field=deploy(g,1,'radar',109,58)
    m.target=field.id
    squad(g,1,109,58,'tankHunter arty rifle rocket scout')
    squad(g,0,65,115,'assault tank arty rocket')
    phase(g,4,'切断林地最后一处通信',[at(field,'林中电台')],'车里的地图上还有一根红线。沿着铁轨追过去，找到最后一座电台。')
  },
  tick(g,m){
    if(m.stage===1){
      const active=remaining(g,m.cars).filter(e=>!m.leaks.includes(e.id))
      for(const truck of active){
        const i=m.cars.indexOf(truck.id)
        if(g.time<55+i*10)continue
        if(near(truck,m.exit,4)){
          m.leaks.push(truck.id)
          missed(g,'第 '+(i+1)+' 辆通信车冲过封锁线')
          continue
        }
        if(truck.order==='guard'){
          const path=i===1?mark(84,84):mark(63,118)
          issued(g,1,[truck],truck.x>path.x+4?path:m.exit,'move')
        }
      }
      if(once(m,'rear',g.time>60))wave(g,107,106,'tank tankHunter rocket',mark(63,118),'敌军派出装甲车开路，拦住通信车！')
      if(m.leaks.length>=2)return finish(g,false,'两辆车逃出包围，敌方重新接上了通信。')
      if(!active.length){
        m.bonusMet=!m.leaks.length
        return requestOrder(g,m,m.exit)
      }
      if(g.time>=55)point(m,[m.exit,...active.map(e=>at(e,'通信车'))])
      m.progress=g.time<55?'东侧车队出发 '+sec(55-g.time):'截停 '+(3-active.length-m.leaks.length)+'/3 · 漏网 '+m.leaks.length
    }else{
      const target=find(g,m.target)
      if(!target)return finish(g,true,'敌军指挥频道一片静默。站台上，疏散的人在等待第一班车。')
      m.progress='电台耐久 '+Math.ceil(target.hp*100/maxHp(g,target))+'%'
    }
  }
}

// The second act keeps the player's real army, damage, ordnance, buildings,
// bridges, support and bank balance. Decisions never undo the first dispatch.
const rules={
  easy:{rate:1.3,deadline:210,reserves:4},
  normal:{rate:1,deadline:105,reserves:1},
  hard:{rate:.84,deadline:75,reserves:1}
}
// Radio navigation, extraction and clearing a contested site call for
// different formations. The same six names carry into the campaign ledger.
const rescueOrders={
  wire:{title:'双台测向',seconds:9,help:'分两队同时守两处 9 秒，交叉测向定位通信班。失守暂停。'},
  rush:{title:'抢救伤员',seconds:5,help:'每处清场 5 秒。只有护卫火力被压制，担架才能出来。'},
  convoy:{title:'护送救护车',seconds:6,help:'两辆救护车自动前往两地。地面部队与车在每处会合 6 秒。毁车将失去该班。'},
  rescue:{title:'分队搜救',seconds:12,help:'两地各守 12 秒，可以并行。'}
}
export function recoveryFor(id){
  return ['britain','stalingrad','minsk','berlin'].includes(id)?'wire':
    ['ardennes','brest','ladoga','kursk'].includes(id)?'convoy':
    ['sicily','normandy','arnhem','dnieper'].includes(id)?'rush':'rescue'
}
// The second order describes the tactical opportunity before the player
// commits. All assault variants allow either target to be hit from range.
const operations={
  dunkirk:['回港灯号','接他们回来','掩护大队','cut'],
  britain:['夜航失联','校准航道','静默岬角','power'],
  alamein:['沙里的水壶','循迹寻人','夺取水车','cache'],
  sicily:['橄榄林疑兵','抢救机组','两翼齐攻','race'],
  normandy:['滩头求援','救护艇靠岸','截断炮讯','cut'],
  arnhem:['桥下的担架','抢救桥头','夺取药库','cache'],
  ardennes:['失温警报','双路救护','雪夜奇袭','race'],
  rhine:['南岸求救','搜寻桥工','切断电网','power'],
  brest:['铁轨下的敲击','分车救人','突袭北哨','race'],
  moscow:['报时中断','寻回钟表匠','瘫痪电网','power'],
  stalingrad:['包围圈内的回声','交叉测向','切断调度','cut'],
  ladoga:['冰下的回声','冰面接驳','夺回粮车','cache'],
  kursk:['车组被困','分路抢修','夹击北坡','race'],
  dnieper:['桨声中断','救回渡工','打哑炮台','power'],
  minsk:['铁道密电','定位电台','阻断追兵','cut'],
  berlin:['最后的接线员','循声搜救','夺取印刷厂','cache']
}
export function operationBrief(id){
  const [title,rescue,raid,kind]=operations[id],sites=watches[id].raid
  const first=sites[kind==='power'?1:0].label
  const effect={
    cut:'前 24 秒内摧毁'+first+'可阻止敌军增援。',
    race:'首座失守后，另一处将在 24 秒后得到装甲增援。',
    power:'先打掉'+first+'，另一处火力瘫痪 30 秒。',
    cache:'先摧毁'+first+'，在另一处被摧毁前派地面部队清场 5 秒，可取回 $400。'
  }[kind]
  return {title,rescue,raid,kind,effect}
}
function assaultWindow(g,m,o){
  const kind=o.plan
  const done=o.done
  if(kind==='cut'&&done.includes(0)&&!o.wave&&!o.silenced&&g.time<o.next){
    o.silenced=true
    m.message='呼叫被截断，增援未能出发。'
  }else if(kind==='power'&&done.includes(1)&&!o.outage){
    const target=find(g,o.posts[0])
    if(target){
      o.outage=g.time+30
      target.disabledUntil=Math.max(target.disabledUntil||0,o.outage)
      m.message=o.sites[0].label+'停电，30 秒内无法还击！'
    }
  }else if(kind==='cache'&&done.includes(0)&&!o.recovered){
    if(safeArea(g,o.sites[0]))o.capture=(o.capture||0)+m.dt
    if(o.capture>=5-1e-6){
      g.players[0].money+=400
      g.players[0].stats.income+=400
      o.recovered=true
      m.message=o.sites[0].label+'物资已归队，补给 +$400。'
    }
    if(o.capture&&!o.recovered)return '搜集 '+sec(5-o.capture)
  }else if(kind==='race'&&done.length&&!o.alert){
    o.alert=g.time+24
    o.next=o.alert
    m.message='另一处正在呼叫装甲车！24 秒内摧毁据点可阻止增援。'
  }
  if(o.outage>g.time)return '停电 '+sec(o.outage-g.time)
  if(o.silenced)return '增援已截断'
  if(!o.wave&&(o.alert||kind==='cut'))return '援敌 '+sec(o.next-g.time)
  return ''
}

function startRecovery(g,m,o,front){
  o.recovery=recoveryFor(m.id)
  const plan=rescueOrders[o.recovery]
  m.hint=plan.help+groundHint+' 逾时每 30 秒失联一人。'
  m.compact=plan.title
  if(o.recovery==='convoy'){
    o.cars=o.sites.map(site=>{
      const team=rally(g,'mcv rocket',front)
      missionTruck(team[0],'救护车')
      issued(g,0,[team[0]],site,'move')
      issued(g,0,[team[1]],site)
      return team[0].id
    })
  }
  if(o.recovery==='rush'){
    for(const site of o.sites)squad(g,1,site.x,site.y,m.difficulty==='easy'?'rifle':'scout rocket')
  }
}

// The last pair of operators can return on the fast route when an escort,
// interception or diversion succeeds. Keep only plain data in checkpoints.
export const rearguards={
  britain:'两座原雷达站坚持到最后，领航员能把断后班引回来。',
  stalingrad:'封锁渡口后拦下全部三辆广播车，断后班才能穿过封锁线。',
  minsk:'拦住三辆假冒广播车，断后班将搭上末班列车。',
  berlin:'两辆白旗车都抵达终点，两名传令兵才有座位。',
  normandy:'保住首批两艘运输船至终局，留船接回断后班。',
  dnieper:'第二座敌哨先倒，趁 30 秒停电拿下第一座，水上的两人就能登岸。',
  sicily:'推平第一个哨所后 24 秒内解决第二处，滑翔机组可以赶在追兵前撤离。',
  arnhem:'趁另一哨还在，清场搜回药库的物资，断后两人的伤口才能止住血。'
}
function rearguardReport(g,m,o){
  const w=m.lastWatch
  if(o.kind==='raid'){
    if(m.id==='sicily')w.returned=!o.alert||g.time<=o.alert
    if(m.id==='arnhem')w.returned=!!o.recovered
    if(m.id==='dnieper')w.returned=g.time<=(o.outage??-1)
  }
  // Sicily and Arnhem also have a pursuit after their raid. Keep the
  // result earned by the glider crew / medical team on the first leg.
  if(o.kind==='hunt'&&['stalingrad','minsk'].includes(m.id))w.returned=o.leaks===0
  if(o.kind==='convoy')w.returned=remaining(g,o.trucks).filter(e=>near(e,o.sites[2],7)).length===2
  if(w.leg===w.orders.length){
    if(m.id==='britain')w.returned=remaining(g,m.stations).length===2
    if(m.id==='normandy')w.returned=remaining(g,m.boats).length===2
    headcount(m,w.returned?6:4)
    m.watchEnding=w.returned?'点名册的末尾，两行铅笔字又用墨水描了一次。断后班两人归队。':'四个人沿着路基走回来了。最后两个呼号没有回音。'
  }
}

// Two chapters keep the six-name campaign ledger, but score it from the
// actual return journey or surviving reserve vehicles, not a generic timer.
export function fieldDilemma(id){
  if(id==='dunkirk')return {
    question:'接驳船还够再跑一趟。把两批人送上救护车，得冒着潮水第二次回港。也可以先切断敌军的测距线，再让断后的两人搭最后一班船。',
    paths:[
      '两路救援后护送两辆班车，每辆三席。双线放灯指引船只回港。误潮的人和途中损失的座位无法补回。',
      '先夺炮位，四人先走。24 秒内切断闸门且拦住全部测距车，船长会冒险再接两人。'
    ]
  }
  if(id==='kursk')return {
    question:'拖车棚里只剩三副还能转的变速箱。是留在修理站等伤员送到，还是现在就把三辆坦克开上防线？',
    paths:[
      '先救两处车组。每接回一班，终局在拖车棚修复一辆重坦。回程须保住两辆运兵车，每车三人。',
      '立即投入三辆预备重坦，先夹击北坡，再分守工棚。每辆载两名通信员，打到最后还能开动的才算归队。'
    ]
  }
}
function headcount(m,n){
  m.rescued=Math.min(6,Math.max(0,n))
  m.lost=6-m.rescued
}
function fieldReport(g,m,o){
  const w=m.lastWatch
  if(m.id==='dunkirk'){
    if(o.kind==='raid')w.cut=o.silenced||clock(g,m)<=24
    if(o.kind==='convoy'){
      w.trips=remaining(g,o.trucks).filter(e=>near(e,o.sites[2],7)).length
      headcount(m,Math.min(m.rescued,w.trips*3))
    }
    if(o.kind==='hunt'){
      w.trips=w.cut&&!o.leaks?2:1
      headcount(m,w.trips===2?6:4)
    }
    if(w.leg===2){
      m.watchEnding='船长跑了 '+w.trips+' 趟。'+m.rescued+' 人踏上跳板。'+(m.lost?'甲板上还留了 '+m.lost+' 个空位。':'两盏灯都熄了，这次名单上没有空格。')
    }
  }
  if(m.id==='kursk'){
    if(o.kind==='rescue')w.repaired=Math.floor(m.rescued/3)
    if(o.kind==='convoy')headcount(m,Math.min(m.rescued,remaining(g,o.trucks).filter(e=>near(e,o.sites[2],7)).length*3))
    if(w.leg===2){
      if(w.vehicles){
        const tanks=remaining(g,w.vehicles).length
        headcount(m,tanks*2)
        m.watchEnding='提前投入的三辆重坦，有 '+tanks+' 辆开回工棚。米沙在车体上敲了 '+m.rescued+' 下，替活着的车组报到。'
      }else m.watchEnding='拖车班修好了 '+w.repaired+' 辆重坦。'+m.rescued+' 人随车回到快修站，门口那盏检修灯整夜都没关。'
    }
  }
}

function turn(g,m){
  recordHandOver(g,m)
  const plan=rescueOrders[recoveryFor(m.id)]
  const {rescue,raid,question}=watches[m.id]
  const brief=operationBrief(m.id)
  const deadline=rules[m.difficulty].deadline
  m.lastWatch={leg:-1,relief:rules[m.difficulty].reserves,front:m.marker||at(find(g,m.hq),'指挥所'),raids:0}
  m.rescued=m.lost=0
  rearAlarm(g,m)
  m.decision={question,title:brief.title,paths:[
    {name:brief.rescue,route:routeBrief(m.id,0),task:`${rescue[0].label}、${rescue[1].label}。${plan.help}${deadline} 秒后开始失联。最多救六人，五人归队补满支援点。`,end:'后卫把耳机传了一圈，轮流报出自己的名字。'},
    {name:brief.raid,route:routeBrief(m.id,1),task:`摧毁${raid[0].label}和${raid[1].label}。${brief.effect}两人断后，至多救四人，获得炮兵。`,end:'担架都送上了车。两个班长留在路口，没能一起上车。'}
  ]}
  delete m.sight
  if(m.id==='alamein')m.decision.paths[0].task+=' 五人归队还能引导护卫排赶赴最后两处阵地。'
  if(rearguards[m.id])m.decision.paths[1].task='摧毁两处火力点，先接回四人。'+brief.effect+rearguards[m.id]
  const dilemma=fieldDilemma(m.id)
  if(dilemma){
    m.decision.question=dilemma.question
    m.decision.paths.forEach((p,i)=>{p.task=dilemma.paths[i]})
    m.lastWatch.field=true
  }
  m.replyBy=true
  phase(g,m.stage+1,'新电报 · '+brief.title,rescue,'点电报决定下一步。'+plan.help)
  m.progress='待回复 · '+brief.rescue
  resupply(g)
}
function watchOrder(g,m,index){
  delete m.replyBy
  m.watchRoute=index
  if(m.rearAlarm)m.rearAlarm.due=g.time+24
  const w=m.lastWatch,p=watches[m.id],drop=p[index?'raid':'rescue']
  w.orders=assignments(m.id,index)
  w.limit=g.time+rules[m.difficulty].deadline
  if(index&&rearguards[m.id])w.rearguard=rearguards[m.id]
  if(index&&m.id!=='kursk'&&!w.rearguard)m.lost=2
  if(index&&m.id==='kursk'){
    w.vehicles=ids(rally(g,'tank tank tank',w.front))
    headcount(m,6)
  }
  // The choice brings a local platoon, so landing parties cut off from the
  // original barracks still have an alternative to a new naval crossing.
  const here=w.front
  if(['moscow','alamein','stalingrad'].includes(m.id)){
    // The local guard stays with the threatened command post while the
    // reserve platoon is moved to the new branch.
    rally(g,m.id==='alamein'?'tank tank rocket rocket':'tank rocket rocket',find(g,m.hq))
  }
  if(m.id==='dunkirk'&&m.difficulty!=='easy'){
    const port=find(g,m.port)
    rally(g,'rocket tank',port)
    if(m.saved===8){deploy(g,0,'turret',port.x+3,port.y-2).fieldIssued=true;updateBase(g)}
  }
  if(m.escaped){
    rally(g,'tank rocket aa',here)
  }else{
    // A paid road convoy brings the operational detachment with it.
    if(m.difficulty==='easy'||independent.has(m.id)||m.supply.receipts?.length)rally(g,m.route?'tank tank arty aa rocket':'tank aa rocket rocket scout',here)
    else if(m.beach)rally(g,'rocket scout',here)
  }
  openLeg(g,m,{kind:index?'raid':'rescue',sites:drop,message:index?
    operationBrief(m.id).effect:
    rescueOrders[recoveryFor(m.id)].help})
  return true
}
const instructions={
  rescue:['分队搜救','两地各守 12 秒，可以并行。逾时每 30 秒再失联一人，全部失联后自动转入下一任务。'],
  raid:['拔点掩护','摧毁两座火力点即可。可用远程炮火，无需进驻。逾时每 30 秒再失联一人。'],
  hunt:['拦截车队','截停三辆通信车即可。若有漏网，出口会来追兵，地面部队须封锁出口 15 秒。'],
  convoy:['护送车队','任务车自动出发。随车掩护或派先遣队开路。在两个标记依次接应至少一辆车，每站掩护 6 秒。两车尽失将失败。'],
  pair:['两地联防','两处须同时有守军，累计 28 秒。失守时暂停，重新接防可接着计时。'],
  relay:['抢接线路','任意顺序接通三站，分兵可并行。每站派地面部队掩护 8 秒。'],
  battery:['拔除两处阵地','消灭两座观测哨即可。可用远程炮火，无需进驻。'],
  stand:['守住最后阵地','守住标记 48 秒。守满 12 秒后全歼来袭部队，可提前完成。'],
  armor:['弹性防御','依次守两道防线各 25 秒。守满 8 秒后全歼该线来敌，可提前转进。'],
  air:['转场防空','依次坚守两处各 24 秒。敌机逼近会暂停，守满 8 秒后击落本轮全部来袭部队可提前转场。']
}
const groundHint=' 己方地面战斗单位进入 6 格，清除 4 格内敌军。'
function openLeg(g,m,leg){
  const w=m.lastWatch,{kind,message}=leg
  w.leg++
  const sites=leg.sites.map(p=>({...p}))
  const o=w.task={kind,sites,index:0,held:sites.map(()=>0),done:[],wave:0,next:g.time+8}
  m.compact=instructions[kind][0]
  m.hint=instructions[kind][1]+(kind==='battery'||kind==='raid'?'':groundHint)
  if(kind==='rescue')startRecovery(g,m,o,w.front)
  if(kind==='raid'){
    const {kind:plan,effect,raid}=operationBrief(m.id)
    o.plan=plan
    if(plan==='cut')o.next=g.time+24
    m.compact=raid
    m.hint=effect+' '+m.hint
  }
  let focus=sites.slice(),title=m.compact
  const initial=sites[0],outpost=outposts[m.id]
  if(outpost?.kind===kind){
    o.rear=watches[m.id].sites[outpost.index]
    o.call=outpost.call
    m.hint+=' '+o.call+' 最后一段需分兵同时控制'+o.rear.label+'和'+sites.at(-1).label+'。'
  }
  if(kind==='raid'||kind==='battery'){
    o.posts=sites.map((p,i)=>{
      const post=deploy(g,1,i?'turret':'bunker',p.x,p.y)
      sites[i]=at(post,p.label)
      squad(g,1,p.x,p.y,i?'tank rocket scout':'tankHunter rifle rocket')
      return post.id
    })
    updateBase(g)
  }else if(kind==='hunt'){
    const gate=sites[2]
    focus=[gate,initial]
    title='拦截通信车 · '+gate.label
    o.trucks=ids(squad(g,1,initial.x,initial.y,'mcv mcv mcv'))
    o.arrived=[]
    o.leaks=0
    o.depart=g.time+20
  }else if(kind==='convoy'){
    const cargo=m.id==='dunkirk'?'接驳车':m.id==='kursk'?'车组运输车':'补给车'
    const t=rally(g,'mcv mcv',initial).map(e=>missionTruck(e,cargo))
    if(m.id==='kursk'&&w.repaired){
      const repairBay=sites[1]
      rally(g,w.repaired===2?'tank tank':'tank',repairBay)
      m.hint+=' 修复的重坦已在'+repairBay.label+'接应。'
    }
    o.trucks=ids(t)
    o.escort=ids(rally(g,'rocket rocket tank tank',initial))
    o.index=1
    focus=[sites[1],at(t[0],'车队')]
    title='护送至'+sites[1].label
  }else if(!['pair','rescue','relay'].includes(kind)){
    focus=[initial]
    title+=' · '+initial.label
    if(o.rear&&sites.length===1){
      focus.push(o.rear)
      m.compact=title='分守'+initial.label+'和'+o.rear.label
    }
    if(kind==='air')rally(g,'aa aa rocket rocket',initial)
  }
  // The front line does not reset on an order. Recon patrols can be engaged
  // before reaching the next site. Preserve a reduced line for a short army.
  if(kind==='pair'&&m.id==='alamein'&&m.rescued>=5){
    for(const point of sites)rally(g,'tank rocket rocket',point)
    m.hint+=' 获救的向导把护卫排分送到了两条防线。'
  }
  if(kind==='pair'&&m.id==='dunkirk'&&m.saved===8){
    rally(g,'tank arty rocket',find(g,m.port))
    m.hint+=' 获救的港口守军已回防码头。'
  }
  if(w.leg&&(m.difficulty==='easy'||independent.has(m.id)||m.supply.receipts?.length===2)){
    const troops=g.entities.filter(e=>combat(e)&&(!m.beach||e.y<110)).length
    const bonus=kind==='air'?'rocket aa':kind==='armor'?'rocket arty':'scout rocket'
    if(troops<15)rally(g,bonus,w.front)
    if(troops<8)rally(g,'tank tank arty',w.front)
  }
  if(w.field){
    const task=m.decision.paths[m.watchRoute].task
    if(!w.leg)m.hint=task+' '+(kind==='raid'?operationBrief(m.id).effect:o.recovery==='convoy'?rescueOrders.convoy.help:rescueOrders.rescue.help)
    else m.hint+=' '+task
  }
  if(w.rearguard){
    if(kind==='raid')m.hint=operationBrief(m.id).effect+' 摧毁两处火力点，无需进驻。'
    m.hint+=' '+w.rearguard
  }
  phase(g,m.stage+1,title,focus,message+(o.rear&&sites.length===1?o.call:''))
  m.progress='进入作战区'
}
function completeLeg(g,m,o){
  const w=m.lastWatch
  w.front=o.kind==='hunt'?o.sites[2]:o.sites[o.done.at(-1)??o.index]
  if(w.field)fieldReport(g,m,o)
  if(w.rearguard)rearguardReport(g,m,o)
  if(!w.leg){
    if(o.kind==='raid' && !o.wave && (o.silenced||o.plan==='race'||o.plan==='cut'))w.prevented=true
    m.watchEnding=m.rescued?m.decision.paths[m.watchRoute].end:'电话还在响。点名册上没有人答到。'
    if(m.watchRoute)rally(g,independent.has(m.id)||m.difficulty==='easy'?'tank arty rocket':'arty',w.front)
    else if(m.rescued>=5){
      if(m.difficulty==='easy'||independent.has(m.id))rally(g,'scout rocket',w.front)
      g.players[0].charge=100
    }
  }
  if(w.leg===w.orders.length){
    m.progress='目标达成'
    return finish(g,true,closingWire(m.id,o.kind))
  }
  const next=w.orders[w.leg]
  openLeg(g,m,next)
  if(w.leg===1){
    const reward=m.rescued>=5?'通信恢复，支援点已满！':m.watchRoute?'炮兵已到。':''
    if(w.field){
      const status=w.vehicles?'预备重坦已投入，保住车组。':m.id==='kursk'?'修复 '+w.repaired+' 辆重坦，回程接应。':m.watchRoute?'首批已离港，拦截测距车。':'等待上船 '+m.rescued+' 人，护送接驳车。'
      m.message=status+m.message
    }else if(w.rearguard)m.message='四人归队，断后班仍在外面。'+w.rearguard+m.message
    else m.message='归队 '+m.rescued+' 人，失联 '+m.lost+' 人。'+reward+m.message
  }
}
function safeArea(g,p){
  return occupied(g,p,6)&&!g.entities.some(e=>e.owner===1&&e.hp>0&&DEFS[e.type].kind==='unit'&&!DEFS[e.type].utility&&!DEFS[e.type].flying&&near(e,p,4))
}
function linkPoints(g,m,o){
  const {kind,sites}=o,w=m.lastWatch
  const seconds=kind==='rescue'?rescueOrders[o.recovery].seconds:8
  const linked=o.recovery!=='wire'||sites.every(site=>safeArea(g,site))
  const watching=kind==='rescue'||kind==='raid'
  const deadline=watching&&!w.rearguard&&(!w.field||kind==='rescue')
  const left=[]
  for(const [i,p] of sites.entries()){
    if(o.done.includes(i))continue
    const post=o.posts&&find(g,o.posts[i])
    const car=o.cars&&find(g,o.cars[i])
    if(o.cars&&!car){
      o.done.push(i)
      m.lost+=Math.min(3,6-m.lost-m.rescued)
      m.message=p.label+'的救护车未能抵达。其余队员继续撤离。'
      continue
    }
    if(car&&!near(car,p,6)&&car.order==='guard')issued(g,0,[car],p,'move')
    if(!o.posts&&linked&&(!car||near(car,p,6))&&safeArea(g,p))o.held[i]+=m.dt
    if(o.posts?!post:o.held[i]+1e-6>=seconds){
      o.done.push(i)
      w.front=p
      if(watching)m.rescued+=Math.min(kind==='rescue'?3:2,6-m.rescued-m.lost)
      m.message=p.label+(o.posts?'据点已摧毁。':'已接通。')+(watching?'目前归队 '+m.rescued+' 人。':'转向下一处。')
    }else left.push({p,time:Math.ceil(seconds-o.held[i]),post})
  }
  if(!left.length)return completeLeg(g,m,o)
  point(m,left.map(({p})=>p))
  const first=left[0]
  m.compact=o.recovery==='wire'?'双台同时测向':(first.post?'摧毁':kind==='relay'?'接通':o.cars?'护送至':'掩护')+first.p.label
  m.objective=m.compact+' · '+o.done.length+'/'+sites.length
  if(deadline&&g.time>=w.limit-15&&!o.warned){
    o.warned=true
    m.message=(w.field?'最后十五秒，未接回人员将失联！':'信号减弱，十五秒后开始失联！')+(o.posts?'优先打掉据点。':'派侦察车或空降兵抢救剩余队员。')
  }
  if(w.field&&deadline&&g.time>=w.limit){
    headcount(m,m.rescued)
    return completeLeg(g,m,o)
  }
  if(deadline&&g.time>=w.limit&&m.lost+m.rescued<6){
    w.limit+=30
    m.lost++
    m.message='一个呼号不再应答。还有 '+(6-m.lost-m.rescued)+' 人没有回来。'
  }
  if(kind==='rescue'&&m.rescued+m.lost===6)return completeLeg(g,m,o)
  const extra=kind==='raid'?assaultWindow(g,m,o):''
  const counts=extra||left.map(row=>row.post?'据点':row.time+'秒').join(' / ')
  m.progress=counts+(deadline&&m.rescued+m.lost<6?' · 失联前 '+Math.ceil(w.limit-g.time)+'秒':'')
}
function holdLine(g,m,o){
  const {kind,sites,index}=o
  const pair=kind==='pair',positions=pair?sites:[sites[index]]
  if(o.rear&&index===sites.length-1)positions.push(o.rear)
  const needed={pair:28,stand:48,armor:25,air:24}[kind]
  const raid=kind==='air'&&g.entities.some(e=>e.owner===1&&DEFS[e.type].flying&&positions.some(p=>near(e,p,8)))
  const missing=positions.filter(p=>!safeArea(g,p))
  const clear=!missing.length&&!raid
  if(clear)o.held[index]+=m.dt
  point(m,missing.length?[...missing,...positions.filter(p=>!missing.includes(p))]:positions)
  const tag=positions.length>1?'就位 '+(2-missing.length)+'/2':(index+1)+'/'+sites.length
  m.progress=tag+' · '+(raid?'拦截敌机 ':missing.length?'待进驻 ':'坚守 ')+sec(needed-o.held[index])
  if(o.held[index]+1e-6<needed){
    // A routed assault ends this defense early only after the line was held.
    // Never auto-win an empty point, a no-spawn window or a split defense.
    if(pair||!clear||o.held[index]+1e-6<(kind==='stand'?12:8)||!o.assault?.length)return
    if(g.entities.some(e=>e.hp>0&&o.assault.includes(e.id)))return
  }
  if(pair||index===sites.length-1)return completeLeg(g,m,o)
  m.lastWatch.front=sites[index]
  const next=sites[++o.index]
  m.objective=m.compact+' · '+next.label
  m.message=sites[index].label+'交接完毕。'+(kind==='air'?'第二波飞机正在转向！':'')+'立刻赶去'+next.label+'。'
  o.next=g.time+4
  o.assault=[]
  if(kind==='air'){
    rally(g,'aa aa rocket rocket',next)
    m.message+='防空班已先行部署。'
  }
  if(o.rear){
    m.message+=' '+o.call
    m.objective=m.compact='分守'+next.label+'和'+o.rear.label
    point(m,[next,o.rear])
  }else point(m,[next])
}
function guideConvoy(g,m,o){
  const trucks=remaining(g,o.trucks),goal=o.sites[o.index]
  if(!trucks.length)return finish(g,false,'车队已全部损失。最后一辆车的司机没能说完自己的名字。')
  // A live escort starts moving automatically. Players can still take
  // over the trucks, clear a roadblock, or get to the junction in advance.
  if(o.started!==o.index){
    o.started=o.index
    issued(g,0,remaining(g,o.escort),goal)
  }
  if(g.time>=(o.driveAt||0)){
    for(const truck of trucks)if(truck.order==='guard'&&!near(truck,goal,5))issued(g,0,[truck],goal,'move')
    o.driveAt=g.time+2
  }
  const ready=trucks.some(e=>near(e,goal,7)),guarded=safeArea(g,goal)
  if(ready&&guarded)o.held[o.index]+=m.dt
  // A surviving second bus gets a short window to reach the pier. Never
  // trap the player if one truck is stuck or deliberately held back.
  if(o.index===2&&['berlin','dunkirk','kursk'].includes(m.id)&&ready&&guarded&&trucks.some(e=>!near(e,goal,7))){
    o.collectBy??=g.time+15
    if(g.time<o.collectBy){
      point(m,[goal,...trucks.map(e=>at(e,e.missionLabel))])
      m.progress='接应第二辆 · '+sec(o.collectBy-g.time)
      return
    }
  }
  point(m,[goal,...trucks.map(e=>at(e,'车队'))])
  const status=!ready?'行驶中':!guarded?(occupied(g,goal,6)?'驱离敌军':'等待接应'):'掩护 '+sec(6-o.held[o.index])
  m.progress=o.index+'/2 · '+trucks.length+'车 · '+status
  if(o.held[o.index]+1e-6<6)return
  if(o.index===2)return completeLeg(g,m,o)
  m.lastWatch.front=goal
  const next=o.sites[++o.index]
  m.objective='护送至'+next.label
  m.compact='护送至'+next.label
  m.message='车队继续向'+next.label+'行驶，沿路掩护！'
  o.next=g.time+4
  point(m,[next,...trucks.map(e=>at(e,'车队'))])
}
function cutRoad(g,m,o){
  const [,cross,exit]=o.sites
  const active=[]
  for(const [i,id] of o.trucks.entries()){
    const truck=find(g,id)
    if(!truck||o.arrived.includes(id))continue
    if(near(truck,exit,5)){
      o.arrived.push(id)
      o.leaks++
      m.message='漏过一辆！敌军得到了增援信号。'
      continue
    }
    const when=o.depart+i*10
    if(g.time>=when&&truck.order==='guard'){
      if(near(truck,cross,5)||g.time>when+44)o['past'+i]=true
      issued(g,1,[truck],o['past'+i]?exit:cross,'move')
    }
    active.push(at(truck,'通信车'))
  }
  point(m,[exit,...active])
  if(active.length){
    m.progress=g.time<o.depart?'出发 '+sec(o.depart-g.time):'敌车 '+active.length+' · 逃脱 '+o.leaks
    return
  }
  if(!o.leaks)return completeLeg(g,m,o)
  if(!o.closed){
    o.closed=true
    m.objective='封锁'+exit.label
    m.compact=m.objective
    o.next=g.time+1
    m.message='漏网车辆叫来了追兵。布防出口！'
  }
  if(safeArea(g,exit))o.held[2]+=m.dt
  m.progress='逃脱 '+o.leaks+' · 封锁 '+sec(15-o.held[2])
  if(o.held[2]+1e-6>=15)completeLeg(g,m,o)
}
// Counterattacks follow actual roads. A visible mass of armor draws tank
// hunters, a cluster of planes gets mobile AA. Scouts turn up at a different
// junction when the player covers the original approach.
function counterattack(g,m,w,o){
  const difficulty=rules[m.difficulty]
  if(g.time<o.next||o.silenced||o.plan==='race'&&!o.alert)return
  const {kind,sites}=o
  // Every detachment has a finite reserve. Surviving the first exchange
  // opens a window to rebuild, ferry in troops, and take lost ground back.
  const moving=kind==='air'||kind==='armor'||kind==='convoy'
  // Keep one fresh assault per stop. A slow ferry or stragglers should
  // not burn the next destination’s entire wave budget.
  if(moving&&o.lastAssault===o.index)return
  const budget=moving?2:(m.watchRoute?1:2)+(kind==='hunt'&&o.closed&&o.leaks?1:0)
  if(o.wave>=budget)return
  const multi=['pair','battery','rescue','raid','relay'].includes(kind)
  const targets=multi?sites.filter((_,i)=>!o.done.includes(i)):[sites[kind==='hunt'?2:o.index]]
  if(o.rear&&o.index===sites.length-1)targets.push(o.rear)
  const visible=g.entities.filter(e=>e.owner===0&&DEFS[e.type].kind==='unit'&&observed(g,e))
  const screen=p=>visible.filter(u=>near(u,p,14)).length
  const goal=targets.sort((a,b)=>screen(a)-screen(b))[0]
  const home=find(g,m.hq)
  const roads=watches[m.id].sites.filter(p=>!near(p,goal,23)&&!near(p,home,20))
  // Spawn exclusion is a map constraint. Even a hidden sentry must
  // never have a fresh convoy appear directly on top of it.
  const lanes=roads.filter(p=>!g.entities.some(u=>u.owner===0&&near(u,p,12)))
  if(!lanes.length){o.next=g.time+8;return}
  const distance=p=>Math.hypot(p.x-goal.x,p.y-goal.y)
  lanes.sort((a,b)=>distance(a)-distance(b))
  const source=lanes[w.raids%Math.min(lanes.length,3)]
  const fly=kind==='air'
  const armor=kind==='armor'||visible.filter(u=>combat(u)&&!DEFS[u.type].infantry).length>=5
  const planes=visible.filter(u=>DEFS[u.type].flying).length
  const last=kind==='stand'||w.leg===w.orders.length
  const army=g.entities.filter(e=>e.owner===1&&DEFS[e.type].kind==='unit')
  if(army.length>47){o.next=g.time+14;return}
  let force=fly?'fighter heli fighter':armor?'tankHunter tank rifle rocket':planes>2?'aa aa tank rocket':
    ['scout rocket rifle tank','tank rifle scout rocket','tank rocket scout arty'][w.raids%3]
  if(o.plan==='race')force='tank tank scout rocket'
  if(!fly&&!m.watchRoute&&o.wave%2===0)force+=' rocket'
  if(!fly&&(last||kind==='hunt'&&o.leaks))force+=' tank'
  if(kind==='hunt'&&o.closed&&o.leaks>=2)force+=' tankHunter'
  if(kind==='armor'&&o.wave===0)force+=' tank'
  const active=visible.filter(combat).length
  const attackers=[]
  if(m.difficulty!=='easy'&&!fly){
    if(active>14)force+=' arty'
    if(active>23)force+=' tank rocket'
    if(active>32&&lanes.length>=2){
      const flank=source===lanes[0]?lanes[1]:lanes[0]
      attackers.push(...wave(g,flank.x,flank.y,'tankHunter rocket scout',goal))
    }
  }
  if(!fly&&(kind==='pair'||o.rear)&&o.wave>0&&targets.length===2&&m.difficulty!=='easy'){
    attackers.push(...wave(g,source.x,source.y,'scout rifle rocket',targets[1]))
  }
  o.lastAssault=o.index
  attackers.push(...wave(g,source.x,source.y,force,goal))
  if(['air','stand','armor'].includes(kind))(o.assault??=[]).push(...attackers)
  if(!o.wave||kind==='air'||last)m.message=source.label+'方向来敌！'+(fly?'机群逼近':armor?'反坦克车正逼近':'目标是')+goal.label+'。'
  o.wave++
  w.raids++
  o.next=g.time+(m.watchRoute?35:29)*difficulty.rate
}
function nightWatch(g,m){
  const w=m.lastWatch
  if(m.replyBy){
    m.progress='电报待回复'
    return
  }
  attackRear(g,m)
  const o=w.task
  if(o.kind==='hunt')cutRoad(g,m,o)
  else if(o.kind==='convoy')guideConvoy(g,m,o)
  else if(['rescue','raid','battery','relay'].includes(o.kind))linkPoints(g,m,o)
  else holdLine(g,m,o)
  if(m.done||o!==w.task)return
  counterattack(g,m,w,o)
  if(w.vehicles){
    const live=remaining(g,w.vehicles).length
    headcount(m,2*live)
    m.progress+=' · 预备车 '+live+'/3'
  }
  if(g.time>=(w.checkAt||0)){
    w.checkAt=g.time+5
    if(w.relief&&g.entities.filter(e=>combat(e)&&(!m.beach||e.y<110)).length<6){
      w.relief--
      w.checkAt=g.time+65
      rally(g,m.difficulty==='easy'||independent.has(m.id)?'tank tank rocket rocket arty aa':'tank rocket arty',w.front)
      m.message='接应队抵达'+(w.front.label||'上一路口')+'。余下预备队 '+w.relief+' 支。'
    }
  }
}


const scripts={britain,sicily,arnhem,rhine,brest,ladoga,dnieper,minsk,dunkirk,alamein,normandy,ardennes,moscow,stalingrad,kursk,berlin}
export const requiresRelay=id=>['alamein','normandy','berlin'].includes(id)
export function createMission(id,difficulty='normal',superWeapons=true,relay=false){
  if(!Object.hasOwn(missionPlans,id))throw new RangeError('未知战役')
  if(!['easy','normal','hard'].includes(difficulty))throw new RangeError('未知战役难度')
  const {seed,country,bonus}=missionPlans[id]
  // Fixed formations and scripted reinforcements replace the sandbox CPU.
  const g=createGame({seed,relay:requiresRelay(id)||relay,fieldSupply:true,ai:false,countries:[country,'germany'],fleetStart:false,superWeapons})
  const hq=g.entities.find(e=>e.type==='hq'&&e.owner===0)
  if(id==='normandy')g.players[0].charge=75
  const m=g.mission={id,difficulty,hq:hq.id,stage:1,groups:[],priorityShots:0,held:0,bonus,bonusMet:false,triggered:{},done:false,reason:''}
  m.supply=fieldSupply(id,difficulty)
  g.players[0].money=m.supply.opening
  for(const owner of [0,1]){
    const base=g.entities.find(e=>e.type==='hq'&&e.owner===owner)
    const d=owner?-1:1
    deploy(g,owner,'power',base.x+3*d,base.y+5*d)
    if(owner===0){
      deploy(g,0,'barracks',base.x+4,base.y)
      deploy(g,0,'factory',base.x+8,base.y+3)
      deploy(g,0,'radar',base.x-2,base.y+6)
      if(country==='usa')deploy(g,0,'airfield',base.x+8,base.y-4)
    }
  }
  if(difficulty==='easy')squad(g,0,hq.x+6,hq.y-2,'tank rocket rocket')
  scripts[id].setup(g,m)
  protectSites(g)
  for(const e of g.entities)if(e.owner===0&&DEFS[e.type].kind==='building')e.fieldIssued=true
  updateBase(g)
  updateMission(g,0)
  return g
}

function protectSites(g){
  const m=g.mission
  const tag=(id,name)=>{const e=find(g,id);if(e)e.missionSite=name}
  switch(m.id){
    case 'dunkirk': tag(m.port,'码头维修站');break
    case 'ardennes': tag(m.depot,'补给仓库');break
    case 'arnhem': tag(m.post,'救护所');break
    case 'britain': m.stations.forEach(id=>tag(id,'防空雷达'));break
    case 'kursk': m.depots.forEach(id=>tag(id,'前沿快修站'));break
  }
}

// v16 stores the original vessel IDs and the two pickets. Never bind their
// awards to a replacement ship or a newly constructed repair depot.
export function migrateMission16(g){
  const m=g.mission,s=m.supply
  s.relayCap??=provisions[m.difficulty].relayCap
  s.relayLeft??=s.relayCap
  s.repairs??=0
  protectSites(g)
  if(m.id==='normandy'){
    m.bonusMet=remaining(g,m.boats).length===2
    if(!m.bonusMet)m.medalLoss??={at:g.time,text:'读档时已有首批运输船沉没，替补船不计入勋章'}
  }
  if(m.id==='kursk'){
    m.bonus=missionPlans.kursk.bonus
    // Legacy saves have no arrival timestamp. Honor a completed handover.
    if(m.secured&&m.earlyPicket==null)m.earlyPicket=true
    m.bonusMet=!!m.earlyPicket&&remaining(g,m.depots).length===2
  }
}

export function updateMission(g,dt=.05){
  const m=g.mission
  if(!m||m.done)return
  const home=find(g,m.hq)
  if(!home)return finish(g,false,'我方初始指挥中心已经失守。')
  if(g.winner===1||g.winner===-1)return finish(g,false,'我方部队撤出战场。')
  // A deep raid on the rear base must not skip an evacuation or a rescue.
  // All objectives remain achievable without the enemy headquarters.
  if(g.winner===0)g.winner=null
  if(m.markers.at(-1)?.threat)point(m,m.markers.slice(0,-1))
  m.dt=dt
  if(m.id==='dunkirk'&&!find(g,m.port))return finish(g,false,'码头维修站被毁，最后一艘船无法靠岸。')
  if(m.id==='ardennes'&&!find(g,m.depot))return finish(g,false,'仓库被毁，增援失去了补给站。')
  if(m.id==='normandy'||(m.id==='dnieper'&&!m.lastWatch)){
    m.bonusMet=remaining(g,m.boats).length===2
    if(!m.bonusMet)missed(g,'首批第 '+(1+m.boats.findIndex(id=>!find(g,id)))+' 艘运输船沉没，替补船不计入勋章')
  }
  if(m.id==='kursk'){
    const lost=m.depots.findIndex(id=>!find(g,id))
    if(lost>=0)missed(g,m.pickets[lost].label+'失守')
    if(g.time>42+1e-6&&!m.earlyPicket)missed(g,'第二路装甲抵达前，未在 42 秒内接防工棚',42)
    m.bonusMet=!!m.earlyPicket&&lost===-1
  }
  if(m.id==='moscow'&&home.hp<.75*maxHp(g,home)){
    missed(g,'指挥所耐久降至 '+Math.floor(home.hp*100/maxHp(g,home))+'%，低于 75%')
    m.bonusMet=false
  }
  if(!m.lastWatch&&!m.medalLoss){
    if(m.id==='alamein'&&g.time>180+1e-6)missed(g,'3 分钟内未完成中继站控制',180)
    if(m.id==='berlin'&&g.time>300+1e-6)missed(g,'5 分钟内未攻克指挥中心',300)
    if(m.id==='stalingrad'&&m.stage===4&&clock(g,m)>60+1e-6)missed(g,'反攻 60 秒后指挥雷达仍在运作',m.since+60)
  }
  if(m.id==='britain'){
    const left=remaining(g,m.stations).length
    if(!left)return finish(g,false,'两座雷达站全部沉默，海岸防空网已经失效。')
    m.bonusMet=left===2
    if(!m.bonusMet)missed(g,(find(g,m.stations[0])?'后方':'海岸')+'雷达站失守')
  }
  if(m.id==='arnhem'&&!m.lastWatch){
    if(m.stage<4&&!find(g,m.post))return finish(g,false,'守军撤离前，救护所失守。')
    const aboard=g.entities.flatMap(e=>e.cargoIds||[])
    if(m.garrison.filter(id=>find(g,id)||aboard.includes(id)).length<6)return finish(g,false,'原守军伤亡过重，已不足六人。')
  }
  if(m.id==='rhine'&&g.landmarks?.[m.bridgeKey]===0){
    missed(g,'铁路桥桥面被炸断')
    m.bonusMet=false
  }
  if(m.lastWatch)nightWatch(g,m)
  else if(m.replyBy||m.operation)playOrder(g,m)
  else scripts[m.id].tick(g,m)
  if(m.done)return
  checkCrossing(g,m)
  if(!m.lastWatch)sendReserves(g,m)
  commandGroups(g,m)
  if(m.sight){
    const spot=m.sight
    point(m,[...m.markers,{x:spot.x,y:spot.y,label:'敌炮瞄准',threat:true}])
  }
}
