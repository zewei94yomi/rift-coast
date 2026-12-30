// The dates and places are historical. Characters, radio traffic and all
// field orders are fictional. The two timelines track different signals units.
import {dispatches,latest,isWatch,roll,trace,homecoming} from './ledger.js'
import {playReel,still,plate} from './reel.js'
import {routeBrief} from './last-watch.js'
import {crossroads} from './crossroads.js'
import {requiresRelay,operationBrief,rearguards,fieldDilemma,missionPlans,selectRoute,fieldCalls,fieldTeams,forwardTeams,createMission,requisitions,callReserves,teamPreview,repairTeams} from './missions.js'
import {icon} from './icons.js'
import {sound,storySound,settings} from './audio.js'
import {COUNTRIES} from './countries.js'
import {defFor,DEFS} from './sim.js'
import {project} from './world.js'
import {preview} from './minimap.js'

export const fronts={
 west:{name:'盟军',title:'灯塔频率',callsign:'灯塔',years:'1940 — 1945',ids:['dunkirk','britain','alamein','sicily','normandy','arnhem','ardennes','rhine']},
 east:{name:'苏军',title:'雪线以东',callsign:'白桦',years:'1941 — 1945',ids:['brest','moscow','stalingrad','ladoga','kursk','dnieper','minsk','berlin']}
}
export const chapters={
 britain:{
  date:'1940.09',place:'英格兰南岸',name:'海面以下',kind:'防空截击',weather:3,
  history:'1940 年夏秋，德国空军试图夺取英国上空的制空权。英国雷达、地面观察哨、指挥部和战斗机中队共同构成防空网。',
  story:'粉笔在地图上画过海峡。九个光点，十七个，四十一个。艾琳认出了弟弟麦克的中队。她必须把最后两架预备机派往雷达站，弟弟说他能自己回家。',
  voice:'敌机贴着海面过来了。先保天线，再去找那些掉队的飞机。',
  order:'海岸部署防空，保住一座雷达，摧毁敌前进机场。',
  tip:'编队 1 是战斗机，编队 2 是防空车。两座雷达相距很远，在后方电站旁增设防空塔，随警报切换拦截方向。',
  after:'那天夜里，艾琳把弟弟的餐具留在桌上。第二天她将勺子装进军装口袋，带着它渡过了半个地球。'},
 sicily:{
  date:'1943.07',place:'西西里',name:'无声的机群',kind:'空降集结',weather:0,
  history:'1943 年 7 月，盟军进攻西西里。滑翔机和伞兵在登陆前后争夺关键桥梁，夜色、强风与火力使一些队伍偏离降落地点。',
  story:'艾琳在耳机里等到凌晨。没有发动机声，只有树枝折断的声响。一个男孩捡起滑翔机上的话筒，用她听不懂的话拼命重复一个数字。三。',
  voice:'三处落点。桥还在，让地面部队跟着信号找人。',
  order:'接应两批空降兵，攻占北桥头，掩护工兵车过桥并守 30 秒。',
  tip:'先搜橄榄园和干河床，再去磨坊。队员会在落点现身。让榴炮跟着过桥，保住工兵车。',
  after:'男孩领他们去看一排歪斜的树。第三棵后面，机组用床布缝了一个信号旗。旗下面是一封没写完的家书。'},
 arnhem:{
  date:'1944.09',place:'阿纳姆',name:'桥从这里断开',kind:'后卫撤离',weather:3,
  history:'1944 年 9 月，盟军发动「市场花园」行动。英国空降部队在阿纳姆地区苦战，地面部队未能及时与之会合，余部撤至下莱茵河南岸。',
  story:'北岸说，弹药还能撑半小时。电话另一头，救护兵正在把止痛药分成半份。乔递来一纸撤退令，纸上没有一个字说明伤员怎么办。',
  voice:'增援赶不上了。掩护救护所，把还能走的弟兄送回南岸。',
  order:'守救护所 60 秒，完成紧急电报，再撤回至少六名原守军。',
  tip:'编队 1 是原守军，增援无法代替他们。派 2 队越桥接防，收到撤退令后选 1 队直接移动到南岸。',
  after:'最后一个过桥的人回头看了一眼。整个北岸只剩一扇窗还亮着。那是医生答应给他们留的灯。'},
 rhine:{
  date:'1945.03',place:'雷马根',name:'对岸没有回音',kind:'工兵抢修',weather:0,
  history:'1945 年 3 月 7 日，美军在雷马根夺取一座尚未被炸断的铁路桥，建立莱茵河东岸桥头堡。受损的桥梁后来坍塌。',
  story:'五年前敦刻尔克留下的那盏灯又亮了。工兵站在桥中央，一手举灯，一手示意乔停下。整座桥像在呼吸。保住这段铁路，就不必再让下一批人坐木船过河。',
  voice:'先修钢梁。把炮兵赶下北坡，给担架留出一条路。',
  order:'修满铁路桥、攻占北桥头，消灭敌炮并维持通车 35 秒。',
  tip:'选 1 队工程师，右击或轻触受损桥面。修完再让装甲守北岸。炮击后可能要再次派工程师，兵营可以补充。',
  after:'战后艾琳打开那盏灯。灯罩里面刻着十几个名字，最后一个是她弟弟的呼号。她把灯放回窗台，亮了一整夜。'},
 brest:{
  date:'1941.06',place:'布列斯特',name:'水壶里的信',kind:'突围疏散',weather:3,
  history:'1941 年 6 月 22 日凌晨，德军进攻苏联。位于两河交汇处的布列斯特要塞遭到突袭，守军在被切断联系后继续抵抗。',
  story:'第一发炮弹落下时，米沙正在修一只怀表。玻璃碎在表盘上，秒针没停。弟弟科利亚跑来要他的扳手。要塞南门卡死，门后是一整队抬担架的人。',
  voice:'先把门打开！车队要从南桥出来，别让路口被封死。',
  order:'增援部队抵达南门，接通内线，护送至少两辆伤员车出城。',
  tip:'2 队从南岸过桥，靠近金色标记。疏散车每九秒出发一辆。分兵保护出口。',
  after:'最后一个伤员下车时，科利亚还在门边喊人的名字。火车开动了，米沙才看清，弟弟举着的水壶上有个弹孔。'},
 ladoga:{
  date:'1943.01',place:'拉多加湖',name:'一炉面包',kind:'冰岸领航',weather:2,
  history:'1943 年 1 月，苏军在拉多加湖南侧打通通往列宁格勒的陆上走廊。这条走廊改善了补给，但城市仍未完全解围。',
  story:'运粮单上有个指印。米沙把纸对着火光，才发现指印是面粉。车队里没有一辆车亮灯。冰面裂开时，司机只说了一句，「别停，面包房已经生火了。」',
  voice:'第一辆车看不清路。带人走在前面，到路口打信号。',
  order:'摧毁两处封锁哨，依次到装粮站、冰岸和面包房引导粮车。',
  tip:'每到一处，地面部队先靠近金色标记。司机看到信号才向前开。分兵压住南面林道，战车受损可呼叫一次抢修。',
  after:'第一炉面包出炉了。排队的人把它切成很薄的片，每人只拿一片。轮到司机时，他咬了一小口，剩下的留在了掌心。'},
 dnieper:{
  date:'1943.09',place:'第聂伯河',name:'河水没有名字',kind:'强渡夺高',weather:0,
  history:'1943 年秋，苏军向第聂伯河推进。先遣部队借助渡船和临时筏子越过宽阔水面，抢占桥头阵地并抵挡反击。',
  story:'夜里，科利亚数着木桨入水的声音。第十七下过后，左边那条船再没有动静。河对岸的照明弹升了起来，米沙看见弟弟还在往上游望。',
  voice:'上岸立即散开。炮位在坡顶，后面还有人等着过河。',
  order:'至少八个单位在滩头会合，扫清两处炮位，守住高地 40 秒。',
  tip:'编队 1、2 是满载的渡船。分别选择「登陆」并确认，两队在标记 12 格内集结。北岸没有公路桥，增援需要渡船。',
  after:'战斗停下来以后，科利亚顺流走了很远。他在芦苇里捡起一根木桨。桨柄上有两个小小的手印。'},
 minsk:{
  date:'1944.07',place:'明斯克',name:'铁轨的回声',kind:'合围截击',weather:1,
  history:'1944 年夏，苏军在白俄罗斯发动大规模攻势。7 月初，苏军进入明斯克，大批撤退的德军在城东陷入包围。',
  story:'米沙以为自己终于回到熟悉的车站。时刻表还在墙上，下面一排排全是找人的纸条。三辆通信车正沿林间公路撤退，它们知道封锁线后还有谁活着。',
  voice:'别追车尾！占住林区出口，截住他们的电台。',
  order:'拦住三辆通信车中的至少两辆，再切断林中电台。',
  tip:'车队在第 55 秒开始分批撤离。先把坦克放在西侧出口，侦察车在道口截击。炮兵向前压，防范反坦克车。',
  after:'科利亚在车站的墙上找到了母亲的字。日期是三年前。纸条上说，「去找你的哥哥。他什么都能修好。」'},
 dunkirk:{
  date:'1940.05',place:'敦刻尔克',name:'最后一班船',kind:'救援撤离',weather:0,
  history:'1940 年 5 月下旬，英法等盟军退到法国北部海岸。5 月 26 日，「发电机」撤运行动开始，军舰和民船共同参与救援。',
  story:'报务员艾琳在防波堤上听见一串微弱的呼号。两支小队还在滩头，船长已经把跳板收了一半。她把手按在发报键上，回了一个字。等。',
  voice:'滩头还有两支小队。船长说，他等到最后一个人。',
  order:'接应两队散兵，救回至少 6 人，恢复引航灯并守住码头 45 秒。',
  tip:'点编队 1、2 各选一辆侦察车分头接应，散兵会自行返回。点「电报」决定如何点亮港口。留坦克守码头。',
  after:'船离岸时，一个获救的工兵把黄铜信号灯塞给了艾琳。「下次换我们接你。」她在灯底刻下自己的呼号。'},
 alamein:{
  date:'1942.10',place:'阿拉曼',name:'风沙里的灯',kind:'火力突破',weather:1,
  history:'1942 年 10 月 23 日，英国第八集团军在埃及发起第二次阿拉曼战役。雷区和反坦克防线限制了装甲部队的推进。',
  story:'两年后，黄铜灯又回到了艾琳手里。沙尘中，一辆油罐车反复呼叫她的旧呼号。那个声音她记得。是答应下次来接她的工兵。',
  voice:'沙暴快到了。把两翼的火力点拔掉，我们就能冲出去。',
  order:'拔掉两翼地堡，选择掩护油车或反击观测所，夺站 25 秒。',
  tip:'让坦克在前面吸引火力，榴炮在后方逐个拔点。两翼清除后让步兵进入中继站圆圈。',
  after:'凌晨，车队沿着灯光穿过沙脊。一张新的频率表交到了艾琳手中。下一次，她将和海峡对岸的美军共用频道。'},
 normandy:{
  date:'1944.06',place:'诺曼底',name:'潮水以西',kind:'两栖登陆',weather:0,
  history:'1944 年 6 月 6 日，盟军在法国诺曼底实施海空协同登陆。部队在五个海滩上岸，开始建立滩头阵地。',
  story:'艾琳把黄铜灯交给美军通信兵乔。海浪把他的第一条呼叫撕得粉碎。下一批登陆艇仍在雾里，它们要等到岸上的确认信号才敢转向。',
  voice:'跳板一落就往前冲！抢下电台，给后面的船发信号。',
  order:'在滩头 7 格内卸兵，夺站、甄别假灯号，顶住 45 秒反击。',
  tip:'点编队 1 或 2 选船，点「登陆」自动定位滩头，微调落点并确认。美军可选机场呼叫伞降。',
  after:'乔用灯打出三个短闪。浓雾深处，一盏、两盏、十几盏灯先后亮起。后续艇队终于看见了岸。'},
 ardennes:{
  date:'1944.12',place:'阿登',name:'穿过雪夜',kind:'车队护送',weather:2,
  history:'1944 年 12 月，德军在阿登发动反攻。巴斯托涅守军一度被围，12 月 26 日，美军援兵打通了通往城镇的道路。',
  story:'医务站每晚都报一次药品余量。今晚同一个口令响了两回。一个催乔快走，一个求他调头。雪地上已经没有回程的车辙了。',
  voice:'镇里只剩最后一箱药。无论如何，让车队开进去。',
  order:'接应仓库，守路或截车，护送至少一车补给并坚守 30 秒。',
  tip:'先派装甲冲到仓库。车队会自动行驶，留一队沿途护卫。货车经过林道时优先处理反坦克车。',
  after:'灯塔，这是医务站。药箱已收到。听筒里传来一阵欢呼。乔关掉发射机，把黄铜灯挂到门外。这一次，它照着回家的路。'},
 moscow:{
  date:'1941.12',place:'莫斯科',name:'第一个冬天',kind:'防守反击',weather:2,
  history:'1941 年冬，德军一度逼近莫斯科。12 月，苏军发起反攻，将德军从首都外围击退。',
  story:'修理工米沙把车间的钟拨快了五分钟，赶在弟弟去前哨前塞给他一双手套。交班的钟又响了。雪地里，回来的是一排陌生的履带。',
  voice:'听见钟声了吗？再往后，就是莫斯科。守住这里！',
  order:'挡住三波进攻，查明前哨情况，反攻摧毁前线工厂。',
  tip:'在指挥中心前方部署地堡，分散反装甲步兵。工厂出现后，集结装甲和远程火力反攻。',
  after:'工厂熄了火。米沙收拾工具时，发现那只快了五分钟的钟还在走。他将机芯装进了随身的铁盒。'},
 stalingrad:{
  date:'1942.11',place:'斯大林格勒',name:'两岸同刻',kind:'两翼合围',weather:3,
  history:'1942 年 11 月 19 日，苏军在斯大林格勒地区发起反攻，从南北两翼推进，包围城内及附近的轴心国部队。',
  story:'河这边的白桦一号一直在等河对岸的回音。米沙取出铁盒，按滴答声报时。两路部队只有同时到位，才能截断最后一条补给线。',
  voice:'河面快封冻了。两翼同时合拢，别让他们跑了。',
  order:'两翼同时封锁 12 秒，处理渡口危机，摧毁敌军指挥雷达。',
  tip:'编队 1 和 2 已就绪，分头占住两个金色标记。先到的那队原地警戒，等另一队就位。切勿用「全军」把两队一起调走。',
  after:'第二路的呼号准时响起。电台旁的人松开攥紧的拳头，发现手心里留下了齿轮的印子。'},
 kursk:{
  date:'1943.07',place:'库尔斯克',name:'钢铁麦浪',kind:'装甲会战',weather:1,
  history:'1943 年 7 月，德军向库尔斯克突出部发动攻势。苏军依托纵深防御抵挡装甲突击，随后转入反攻。',
  story:'六月还齐腰高的麦子已经被压成两条宽路。米沙沿公路布下两座抢修工棚。他给车组的承诺很简单，能拖回来，就能再开出去。',
  voice:'履带声，两个方向！让坦克散开，等他们靠近。',
  order:'接防任一工棚，阻击两路装甲，歼灭反坦克预备队。',
  tip:'42 秒内派小队接防，修好重坦后从该侧反击。若先死守，战后接防可换一次全线抢修。',
  after:'黄昏时，两条车辙终于不再向东延伸。修理班给铁盒换上了新发条。下一次上路，车头朝西。'},
 berlin:{
  date:'1945.04',place:'柏林',name:'静默之前',kind:'城区总攻',weather:3,
  history:'1945 年 4 月，苏军向柏林发动最后攻势，随后包围并攻入市区。柏林战役在 5 月初结束。',
  story:'停火广播已写好，街口的电缆却断了。科利亚在铁盒上敲了两下。米沙这次没有回敲，他把盒子打开，把最后一根铜线拆了下来。',
  voice:'前面就是最后一座电台。拿下它，让所有人听见停火令。',
  order:'突破外围，占电台，恢复城区广播，攻克敌军指挥中心。',
  tip:'用火箭炮拆除路口火力点，再派地面部队占站。第二梯队到达后，展开基地车建立前沿补给。',
  after:'电台里终于传来停火的消息。米沙听完，打开铁盒，把快了四年的钟拨回五分钟。街上有人推开了窗。'}
}
const $=id=>document.getElementById(id)
const difficulties={easy:'新兵',normal:'常规',hard:'精锐'}
const ranks=Object.keys(difficulties)
const memoryKey='rift.story.1'
const pad=n=>String(n).padStart(2,'0')
const time=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))
let front='west',difficulty='normal',records={},last={},saved=true,superWeapons=true,relay=false
try{
  const data=JSON.parse(localStorage.getItem(memoryKey))
  if(data){
    if(data.superWeapons===false)superWeapons=false
    if(Object.hasOwn(fronts,data.front))front=data.front
    if(ranks.includes(data.difficulty))difficulty=data.difficulty
    for(const [key,side] of Object.entries(fronts))if(side.ids.includes(data.last?.[key]))last[key]=data.last[key]
    for(const id of Object.keys(chapters)){
      const r=data.records?.[id]
      if(r&&Number.isFinite(r.time)&&r.time>0&&ranks.includes(r.difficulty))
        records[id]={time:r.time,difficulty:r.difficulty,medal:r.medal===true,paths:(r.paths||0)&3,...latest(r)}
    }
  }
}catch{}
function save(){
  try{localStorage.setItem(memoryKey,JSON.stringify({records,last,front,difficulty,superWeapons}));saved=true}catch{saved=false}
}
export function carryOver(id){
  const ids=fronts[front].ids
  const prev=ids[ids.indexOf(id)-1],text=trace(prev,records)
  if(!text)return null
  const r=records[prev]
  const plan=operationBrief(prev)
  return {text,route:r.watchRoute?plan.raid:plan.rescue,rescued:r.rescued}
}
export const chapterId=()=>last[front]||fronts[front].ids.find(id=>!isWatch(records[id]))||fronts[front].ids[0]
export const missionSettings=()=>[chapterId(),difficulty,superWeapons,relay]
const atlases={
  west:['dunkirk','alamein','normandy','ardennes'],
  east:['moscow','stalingrad','kursk','berlin'],
  west10:['britain','sicily','arnhem','rhine'],
  east10:['brest','ladoga','dnieper','minsk']
}
export function sceneFor(id){
  const [file,ids]=Object.entries(atlases).find(([,ids])=>ids.includes(id))
  const index=ids.indexOf(id)
  return {url:'assets/story/'+file+'.webp',col:index%2,row:index>>1}
}
function art(index){
  const {url,col,row}=sceneFor(fronts[front].ids[index])
  return `<div aria-hidden="true" class="scene-art${url.includes('10.')?' widescreen':''}" style="--scene:url(${url});--col:${col};--row:${row}"><div></div></div>`
}
const stamp=id=>isWatch(records[id])?(records[id].medal?'★':'✓'):records[id]?'◇':''
function panel(show,screen,title,inner,close='back'){
  show(screen,title,inner,true,close)
  const d=$('dialog')
  d.dataset.front=front
  d.dataset.faction=front==='west'?'allies':'soviet'
}
// Compute one immutable briefing per scenario/rank, using the same rules
// as the actual production cards. Never retain a second live battlefield.
const supplies=new Map()
function manifest(id,level){
  const key=id+'-'+level
  if(!supplies.has(key)){
    const g=createMission(id,level)
    supplies.set(key,{...g.mission.supply,...requisitions(g),rewards:crossroads[id].paths.map(path=>manifestLabel(g,path))})
  }
  return supplies.get(key)
}
function manifestLabel(g,path){
  const list=new Map()
  for(const type of path.help.split(' '))list.set(type,1+(list.get(type)||0))
  return [...list].map(([type,n])=>defFor(g,0,type).name+' ×'+n).join('、')
}
function supplyText(g){
  const m=g.mission,s=m.supply
  const {ready,locked}=requisitions(g)
  const items=ready.length?ready.join('、'):'无'
  const receipts=(s.receipts||[]).map(r=>r.name+' −$'+r.cost).join('，')
  return `<div class="dispatch-note supply-status"><b>${s.name}　·　$${g.players[0].money}</b>　空投剩 ${s.lifts} 架次
    <br>${s.restricted?'现可补 '+items+(locked.length?'。'+locked.join('、'):''):'增援兵种已开放'}
    <br>无采矿，预置工事拆除不返款。两封急电各发 $${s.advance}，已到 ${s.paid}/2。${s.ferryDebt?'首笔已抵船费。':''}
    ${g.beacon.disabled?'':`<br>驻站军费余 $${s.relayLeft} / $${s.relayCap}，${s.paid<2?'下封急电重置。':'本阶段不再追加。'}支援点照常恢复。`}${receipts?'<br>前线调拨　'+receipts:''}</div>`
}
export function brief(show,action='',value=''){
  if(action==='front'&&Object.hasOwn(fronts,value))front=value
  const side=fronts[front]
  if(action==='chapter'&&side.ids.includes(value))last[front]=value
  if(action==='challenge'&&ranks.includes(value))difficulty=value
  const id=chapterId(),c=chapters[id],plan=missionPlans[id],i=side.ids.indexOf(id),r=records[id]
  save()
  const line=side.ids.map((key,j)=>{
    const e=chapters[key]
    return `<button class="episode ${key===id?'selected':''}" data-act="chapter" data-value="${key}" aria-pressed="${key===id}">
    ${art(j)}<span><small>${pad(j+1)}　${e.date}</small><strong>${e.place}</strong></span><em>${stamp(key)}</em></button>`
  }).join('')
  const count=side.ids.filter(key=>isWatch(records[key])).length
  const speed=settings.speed,[low,high]=plan.minutes,supply=manifest(id,difficulty)
  const playtime='约 '+Math.round(low/speed)+'–'+Math.round(high/speed)+' 分钟'
  const frontsNav=Object.entries(fronts).map(([key,f])=>`<button class="route ${key===front?'selected':''}" aria-pressed="${key===front}" data-act="front" data-value="${key}"><i class="glyph insignia"></i>${f.name}<span>${f.title}</span></button>`).join('')
  panel(show,'story','剧情战役',`
    <section class="route-switch">${frontsNav}<button class="route draft" data-act="china">${icon('book')}中国抗战构思</button><small>${saved?count+' / '+side.ids.length+'　已完成':'仅本次有效'}</small></section>
    <section class="atlas">
      <div class="itinerary">${line}</div>
      <div class="dispatch">
        <div class="vista">${art(i)}
          <div class="playtime" title="不含暂停与过场，实际用时取决于战术和路线"><b>约 ${low}–${high} 游戏分钟</b><span>${speed}× 实际${playtime}</span></div>
          <div class="caption"><small>${c.date}　 /　${COUNTRIES[plan.country].name}　 /　${c.kind}</small>
          <strong>${c.name}</strong></div>
          <button class="history-link" data-act="archive">${icon('book')}史实与档案</button>
        </div>
        <div class="context">
          <p>${c.story}</p>
          <p class="fine"><b>${supply.name} · $${supply.opening}</b>　现可补 ${supply.ready.join('、')||'无'}。<button class="stock-link" data-act="archive">补给明细</button></p>
          <div class="directive">${icon('rally')}<b>首令　${c.order}</b></div>
          <div class="commend">★　${plan.bonus}${r?(isWatch(r)?'　·　纪录 ':'　·　旧版 ')+time(r.time):''}</div>
        </div>
      </div>
    </section>
    <div class="sortie"><div>${ranks.map(k=>`<button data-act="challenge" data-value="${k}" class="${k===difficulty?'active':''}">${difficulties[k]}</button>`).join('')}</div>
      <label title="${requiresRelay(id)?'本章任务需要占领中继站':'支援恢复加快 20%'}" class="campaign-rule"><input type="checkbox" id="campaignRelay" ${relay||requiresRelay(id)?'checked':''} ${requiresRelay(id)?'disabled':''}>中继站</label>
      <label class="campaign-rule"><input type="checkbox" id="campaignSuperWeapons" ${superWeapons?'checked':''}>超级武器</label>
      <button class="action hot" data-act="launch">${icon('play')}${r?'再次出战':'开始任务'}</button>
    </div>`)
  $('campaignRelay').addEventListener('change',e=>{relay=e.currentTarget.checked})
  $('campaignSuperWeapons').addEventListener('change',e=>{
    superWeapons=e.currentTarget.checked
    save()
  })
  const current=$('dialog').querySelector('.episode.selected')
  const list=current.parentElement
  list.scrollTop=Math.max(0,current.offsetTop-(list.clientHeight-current.offsetHeight)/2)
  const lineId=atlases.west.indexOf(id)
  if(action!=='challenge')storySound(c.weather,lineId>=0?lineId:null)
}
export function archive(show){
  const id=chapterId(),c=chapters[id],side=fronts[front],r=records[id]
  const s=manifest(id,difficulty),dilemma=fieldDilemma(id)
  panel(show,'file',c.place+'　/　'+c.date,`
    <section class="campaign-map">
      <figure><canvas id="theaterMap" aria-label="${c.place}地形和双方基地分布"></canvas><figcaption>${c.place}　·　168 × 168</figcaption></figure>
      <div><h3>地形与行动</h3><p>${c.tip}</p><p class="fine">左侧为己方基地。初始指挥中心必须存活。</p></div>
    </section>
    <h3>补给明细 · ${s.name}　$${s.opening}</h3>
    <p><b>当前可补</b>　${s.ready.join('、')||'无'}。无采矿，两封急电各补 $${s.advance}。${relay||requiresRelay(id)?`驻站每 10 秒 +$20，本阶段限 $${s.relayCap}，收到急电时重置。`:''}</p>
    ${id==='normandy'||id==='dnieper'?'<p><b>断援时</b>　若现役、在建和军费都凑不齐渡河部队，首笔补给可换一次满编舟艇救援。点「电报」决定。</p>':''}
    <p><b>解锁条件</b>　${s.locked.length?s.locked.join('、')+'。':''}完成首令解除编制限制，仍需满足设施和军费条件。</p>
    <p><b>场外支援</b>　${fieldCalls[id][0]}（一次）。${fieldCalls[id][1]} 开局${s.lifts?(id==='normandy'?'伞降':'装甲空投')+'可用 '+s.lifts+' 架次':'暂无空投架次'}，推进任务追加架次，仍需支援点。</p>
    <h3>历史背景</h3><p>${c.history}</p>
    <h3>${side.callsign}频道　·　虚构电文</h3><p>「${c.voice}」</p>
    <h3>两封急电　·　两次抉择</h3>
    <p>两封急电均会自动暂停。暂缓后战斗继续，点「电报」可随时回复。当前 ${settings.speed} 倍速，每 1 秒推进 ${settings.speed} 个游戏秒，过场与暂停不计时。</p>
    ${crossroads[id].paths.map((p,i)=>`<p><b>${r?.paths&(1<<i)?'✓':'○'}　${p.name}</b>　${p.task} 成功增援　${s.rewards[i]}</p>`).join('')}
    <p>第二封急电决定最后的任务路线。选定一路，另一条线交给友军。</p>
    <p><b>甲　${operationBrief(id).rescue}</b>　${routeBrief(id,0)}。${dilemma?.paths[0]||'救回至少五人，补满支援点。'}</p>
    <p><b>乙　${operationBrief(id).raid}</b>　${routeBrief(id,1)}。${dilemma?.paths[1]||operationBrief(id).effect+(rearguards[id]||'两名班长断后，敌军反击减弱。')}</p>
    ${r?`<h3>战后记录　·　最高难度 ${difficulties[r.difficulty]}　·　最快 ${time(r.time)}</h3>`:''}
    ${isWatch(r)?`${crewLine(id,r)}<p>${dispatches[id].after}</p><p>${outcome(id,r)}</p><button class="action" id="replayLetter">重看尾声</button>`:r?`<p>早期档案　·　${c.after}</p>`:''}
    ${fieldLog(side)}
    <p class="fine">战役取材于第二次世界大战。人物、电文、地图与行动均为虚构，装备沿用《裂岸行动》的架空设定。</p>
    <div class="row"><button class="action" data-act="campaign">返回</button><button class="action hot" data-act="launch">开始任务</button></div>`)
  $('replayLetter')?.addEventListener('click',()=>ending(show,id,()=>archive(show)))
  preview($('theaterMap'),missionPlans[id].seed,'pvp',front==='west'?'allies':'soviet',null,relay||requiresRelay(id))
}

// The optional objective also changes the last line of the field record.
// Avoid treating buildings and vehicles in the combat ledger as soldiers.
const lastWire={
  dunkirk:m=>m.saved+' 个名字被逐一划去。船长把剩下的 '+(8-m.saved)+' 个又念了一遍，甲板上没有人答应。',
  britain:()=> '一座雷达站没能再上线。交接班时，艾琳在空白航区画了一道虚线。',
  alamein:()=> '车队迟到了。沙坡上的人把最后一壶水传了一圈，谁也没有喝完。',
  sicily:()=> '第三处落点还没有回音。一个拿着白旗的孩子沿着田埂，往海边走了。',
  normandy:()=> '出海的船少了。乔用拇指抹去舷窗上的水汽，没人说出那条船的名字。',
  arnhem:()=> '医生写下了最后几个人的姓名和血型，把纸折好，贴在窗上。',
  ardennes:()=> '医务站收到了一车药。护士把清单撕成两半，留出另一半的位置。',
  rhine:()=> '担架队在缺口前停了很久。等桥再接上，最前面的两个人已经换了肩。',
  brest:()=> '一辆疏散车没有抵达。米沙把水壶贴在耳边摇了摇，纸片还在里面。',
  moscow:()=> '炮弹穿透了指挥所的屋顶。大家挪了挪椅子，让雪落在桌子旁。',
  stalingrad:()=> '那座电台多响了一阵子。科利亚拆下听筒，才发觉自己握得太久，手已经松不开了。',
  ladoga:()=> '车身的破洞里漏出一线面粉。有人跟着白色的细线，一直走到了面包房。',
  kursk:()=> '没能回到工棚的修理班把工具摊在麦田里。下一辆车就在那里修。',
  dnieper:()=> '返航的船没能排成出发时的队形。等在岸边的人依然举着手里的灯。',
  minsk:()=> '一辆车穿过了林子。站台上，有人将寻人的纸条又往外挪了一尺。',
  berlin:()=> '广播来得晚了一点。一个孩子睡着了，母亲替他听完了最后一句。'
}
function outcome(id,r){
  if(!r.rescued&&id==='berlin')return '愿意帮忙念名单的人排到了街口。六个空格，一时谁也没有填。'
  return dispatches[id][r.rescued===6?'clear':'missing']
}
function crewLine(id,r){
  return `<div class="watch-status">${r.watchRoute?operationBrief(id).raid:operationBrief(id).rescue}　·　${r.rescued} 人归队　·　${6-r.rescued} 人失联</div>`
}
function fieldLog(side){
  const t=roll(side.ids,records)
  if(!t.count)return ''
  return `<section class="station-log"><h3>${side.callsign}　/　通信班点名册</h3>
    <p class="fine">按最近一次通关记录。失联者去向未明。共 ${t.rescued} 人归队，${t.missing} 人仍未取得联系。</p>
    ${side.ids.filter(id=>isWatch(records[id])).map(id=>`<div><b>${chapters[id].place}</b>${crewLine(id,records[id])}</div>`).join('')}
    </section>`
}
function ending(show,id,done){
  const side=fronts[front],r=records[id],chapter=dispatches[id]
  const frames=[
    {label:'回电　/　'+chapters[id].place,text:chapter.after,photo:sceneFor(id),cue:'radio'},
    {label:'通信班　/　归队 '+r.rescued+'　失联 '+(6-r.rescued),text:outcome(id,r),photo:plate(front,chapter.photo),effect:'memory'}
  ]
  if(side.ids.at(-1)===id){
    for(const [index,label,text] of homecoming(front,side.ids,records)){
      frames.push({photo:plate(front,index),text,label,effect:'memory'})
    }
  }
  playReel(show,done,{frames,weather:chapters[id].weather,closing:true,title:chapter.heading,slate:side.title+'　/　尾声'})
}
export function debrief(show,g){
  const m=g.mission,id=m.id,won=g.winner===0,c=chapters[id]
  const side=fronts[front],i=side.ids.indexOf(id),next=side.ids[i+1],r=records[id]
  if(won){
    // Preserve old completion flags but never compare a short v10 time with
    // the extended scenario. The roll call reflects the last successful run.
    records[id]={paths:(r?.paths||0)|(m.escaped?0:1<<m.route),medal:m.bonusMet||!!r?.medal,
      time:Math.min(isWatch(r)?r.time:Infinity,g.time),...latest(m),
      difficulty:r&&ranks.indexOf(r.difficulty)>ranks.indexOf(m.difficulty)?r.difficulty:m.difficulty}
    last[front]=next||side.ids.find(k=>!isWatch(records[k]))||id
    save()
  }
  const complete=side.ids.every(k=>isWatch(records[k]))
  const report=()=>panel(show,'debrief',won?(complete?side.title+' · 全线终章':'任务完成'):'任务失败',`
    <div class="vista">${art(i)}<div class="caption"><small>${c.place}　 /　${difficulties[m.difficulty]}　 /　${time(g.time)}</small><strong>${c.name}</strong></div></div>
    <h3>${m.reason}</h3>
    <p class="fine">投入训练 ${g.players[0].stats.trained}　·　我方损失 ${g.players[0].stats.lost}　·　余款 $${g.players[0].money}${m.supply.receipts?.length?'　·　'+m.supply.receipts.map(r=>r.name).join(' / '):''}</p>
    ${won?`${crewLine(m.id,m)}
      <p class="dispatch-note"><b>${crossroads[id].paths[m.route].name}</b>　${m.escaped?'那辆车从检查站冲过去了。天亮时，公路旁又多了几副空弹壳。':crossroads[id].paths[m.route].end}</p>
      <p>${m.watchEnding||''}</p>`:`<p>${m.hint||c.tip}</p>`}
    ${!m.bonusMet&&m.medalLoss?`<p class="missed-wire"><b>${time(m.medalLoss.at)}　勋章未达成</b>　${m.medalLoss.text}。${won?'<br>'+lastWire[id](m):''}</p>`:''}
    <div class="commend">${won&&m.bonusMet?'★ 获得勋章':'☆ 额外目标'}　${m.bonus}${saved?'':'　·　无法保存纪录'}</div>
    <div class="row"><button class="action" data-act="campaign">章节目录</button><button class="action" data-act="restart">重新挑战</button>
    ${won&&next?`<button class="action hot" data-act="nextChapter" data-value="${next}">下一章 ${icon('next')}</button>`:`<button class="action hot" data-act="leave">主菜单</button>`}</div>`,'')
  if(won&&isWatch(m))return ending(show,id,report)
  sound('radio')
  report()
}


export function flankOrder(b,index){
  const kit=b.fieldKit
  b.fieldKit=''
  if(!selectRoute(b.g,index,kit))return b.toast('无法调拨，请重新打开电报。')
  if(kit)b.g.mission.message=fieldTeams[kit].name+'已到，扣除 $'+fieldTeams[kit].cost+'。'+b.g.mission.message
  locate(b,0)
  missionHud(b)
}
function teamPicker(g){
  if(!forwardTeams(g))return ''
  const cash=g.players[0].money,offer=teamPreview(g)
  return `<fieldset class="wire-teams">
    <legend>前线调拨　·　余款 $${cash}　·　回电即到${offer.location}</legend>
    <label><input type="radio" name="fieldTeam" value="" checked><span>保留军费<small>留给基地生产</small></span></label>
    ${Object.entries(fieldTeams).map(([k,t])=>`<label><input type="radio" name="fieldTeam" value="${k}" ${cash<t.cost?'disabled':''}>
      <span>${t.name} $${t.cost}<small>${t.effect}${k==='workshop'?`<b>现可修 ${offer.count} 处 · +${offer.hp}</b>`:''}</small></span></label>`).join('')}
    </fieldset>`
}
function chooseOrder(m,g){
  const d=m.decision||crossroads[m.id],chapter=dispatches[m.id]
  const interception=m.decision?`<section class="intercept">
    <div>${still(plate(front,chapter.photo))}</div>
    <div><b>${chapter.heading}</b><p>${chapter.voice}</p></div></section>`:''
  return `${interception}<section class="fork"><p>${d.question||d.call}</p>
    ${m.rearAlarm?'<p class="wire-alert">'+m.rearAlarm.warning+'</p>':''}
    ${teamPicker(g)}
    <div>${d.paths.map((path,i)=>`<button type="button" data-act="flankOrder" data-value="${i}">
      <strong>${i?'乙':'甲'}　${path.name}</strong>${path.route?`<span><b>${path.route}</b></span>`:''}<span>${path.task}</span>${path.help?`<small>成功增援　${manifestLabel(g,path)}</small>`:''}
    </button>`).join('')}</div>
    <small>战斗已暂停　·　点选即执行　·　暂缓后战斗继续，电报保留</small></section>`
}
// Map buttons keep ordinary objective indices. Negative values select
// detachments from the paused battle without consuming a control group.
function detachments(g){
  const m=g.mission,units=g.entities.filter(e=>e.hp>0&&e.owner===0)
  const trips=units.filter(e=>e.missionProtected)
  const reserves=units.filter(e=>m.lastWatch?.vehicles?.includes(e.id))
  const hired=(m.supply.receipts||[]).map((r,i)=>({
    name:r.name+(i?' Ⅱ':' Ⅰ'),members:units.filter(e=>r.ids.includes(e.id))
  }))
  return [{name:trips[0]?.missionLabel,members:trips},{name:'预备重坦',members:reserves},...hired].filter(t=>t.members.length)
}
export function orders(show,b){
  const g=b.g,m=g.mission,c=chapters[m.id]
  const history=(m.log||[]).slice(-8).reverse().map(([t,line])=>`<p><b>${time(t)}</b>　${line}</p>`).join('')
  if(m.replyBy){
    b.fieldKit=''
    panel(show,'orders',c.place+(m.decision?'　/　第二封急电　·　'+m.decision.title:'　·　紧急来电'),`
    ${chooseOrder(m,g)}
    <div class="row"><button class="action" data-act="back">暂缓回复，返回战场</button></div>`)
    $('dialog').querySelector('.wire-teams')?.addEventListener('change',e=>{b.fieldKit=e.target.value})
    return
  }
  panel(show,'orders',c.place+'　·　作战电报',`
    <h3>${m.stage}　${m.objective}　${m.progress}</h3>
    ${m.operation&&!m.lastWatch?`<p class="dispatch-note"><b>${crossroads[m.id].paths[m.route].name}</b>　${crossroads[m.id].paths[m.route].task} 成功增援　${manifestLabel(g,crossroads[m.id].paths[m.route])}</p>`:''}
    ${m.lastWatch?`<div class="watch-status">${m.lastWatch.leg===2?'最后任务':'后段 '+(m.lastWatch.leg+1)+' / 3'}　·　${routeBrief(m.id,m.watchRoute)}<br>已归队 ${m.rescued}　·　失联 ${m.lost}　·　待接应 ${6-m.rescued-m.lost}</div>`:''}
    <p>${m.hint||c.tip} 初始指挥中心必须存活。</p>
    ${m.rearAlarm&&!m.rearAlarm.fired?'<p class="wire-alert">'+m.rearAlarm.title+'将遭到突袭 · '+Math.ceil(m.rearAlarm.due-g.time)+' 秒</p>':''}
    ${fieldCommands(g)}
    ${supplyText(g)}
    <div class="comm-log">${history}</div>
    <div class="commend">${m.bonusMet?'★':'☆'}　${m.bonus}${m.medalLoss?'　·　'+time(m.medalLoss.at)+' '+m.medalLoss.text:''}</div>
    <div class="waypoints">${m.markers.map((p,i)=>`<button class="action" data-act="goMarker" data-value="${i}">${icon('follow')}${p.label}</button>`).join('')}
      ${detachments(g).map((t,i)=>`<button class="action" data-act="goMarker" data-value="${-1-i}">选中${t.name} · ${t.members.length}</button>`).join('')}</div>
    ${m.ferryCrisis?'':'<div class="reserve-help">本章限用一次　·　'+fieldCalls[m.id][1]+'</div>'}
    <div class="row">${m.ferryCrisis?'':`<button class="action" data-act="storyAid" ${m.usedAid?'disabled':''}>${m.usedAid?'已调用':fieldCalls[m.id][0]}</button>`}
    <button class="action hot" data-act="back">继续作战</button></div>`)
}
function fieldCommands(g){
  const m=g.mission,s=m.supply
  if(m.ferryCrisis){
    const help=s.ferryDebt?'已用过最后救援。可从本章起点重新登陆，当前战斗将结束。':
      '以首笔急电军费 $'+s.advance+' 换一次载兵救援船。'+(m.id==='dnieper'?'8 名步兵':'坦克和 3 名步兵')+'在本方港口登船。'
    return `<p class="wire-alert">${m.ferryCrisis}。可自行撤单筹款。 ${help}</p>
      <button class="action" data-act="${s.ferryDebt?'restart':'storyAid'}">${s.ferryDebt?'重新登陆':'最后救援'}</button>`
  }
  if(!s.repairs)return ''
  const {count,hp}=teamPreview(g)
  return `<div class="field-repair"><span>全线抢修 · 余 ${s.repairs} 次<br>地面部队和建筑各恢复至多 50%，可留待下一波。</span>
    <button class="action" data-act="storyRepair" ${count?'':'disabled'}>${count?'修复 '+count+' 处 · +'+hp:'全线完好'}</button></div>`
}
export function aid(b,kind){
  const result=kind==='repair'?repairTeams(b.g):callReserves(b.g)
  if(result!==true)return b.toast(result)
  sound('deploy')
  missionHud(b)
}
export function locate(b,index){
  const m=b.g.mission
  if(index<0){
    const team=detachments(b.g)[-1-index]
    if(!team)return
    b.choose(team.members)
    b.world.cam=project(team.members[0])
    for(const {x,y} of team.members)b.world.marks.push({x,y,t:b.g.time,color:'#ffe49a'})
    return
  }
  if(!m.markers.length)return
  const i=index??(b.nextMarker||0)%m.markers.length
  const p=m.markers[i]||m.marker
  b.nextMarker=i+1
  b.follow=b.inertia=null
  b.world.cam=project(p)
  b.world.marks.push({...p,t:b.g.time,color:'#ffe49a'})
  sound('order')
}
const compactGoals={
  britain:['海岸部署防空','摧毁机场'],
  sicily:['集结并过桥','守住北桥头'],
  arnhem:['守救护所','原守军撤退'],
  rhine:['修桥，夺北岸','清敌炮，守桥'],
  brest:['接应南门','掩护疏散车'],
  ladoga:['摧毁封锁哨','粮车领航'],
  dnieper:['两船登陆','摧毁两炮位','守住高地'],
  minsk:['截停通信车','摧毁电台'],
  dunkirk:['接应两队散兵','坚守码头'],
  alamein:['摧毁两翼地堡','控制中继站'],
  normandy:['滩头附近登陆','夺取中继站','守住中继站'],
  ardennes:['驰援仓库','护送补给车','掩护卸货'],
  moscow:['抵挡三波进攻','摧毁前线工厂'],
  stalingrad:['同时封锁两翼','摧毁指挥雷达'],
  kursk:['击退两路装甲','歼灭预备队'],
  berlin:['摧毁外围火力点','夺取城中电台','攻克指挥中心']
}
export function missionHud(b){
  const m=b.g.mission
  if(!m)return
  if(b.stage!==m.stage||b.lastObjective!==m.objective){
    b.lastObjective=m.objective
    $('storyHud').classList.toggle('decision',!!m.replyBy)
    b.stage=m.stage;b.nextMarker=0
    const title=$('objective').querySelector('strong')
    title.textContent=m.objective
    const initial=compactGoals[m.id]
    const job=m.operation&&crossroads[m.id].paths[m.route].kind
    const compact=m.replyBy?'点电报决策':m.id==='moscow'&&m.triggered.snow&&m.stage===1?'侦察雪线':job?({
      hold:'坚守阵地',relay:'接通信号',twin:'同时守两点',breach:'摧毁两据点',
      escort:m.operation.departed?'护送车辆':m.operation.linked?'清理前路':'接应车辆',
      intercept:m.operation.captured?'回收电文':'拦截敌车'
    })[job]:initial[m.stage-1-(m.route!=null?2:0)]
    title.dataset.compact=m.compact||compact||m.objective
    $('objective').title=m.objective+' · 点按切换目标 (.)'
    if(m.stage>1)sound('ready')
  }
  // Keep the dispatch accessible after a reserve purchase or a lost
  // crossing even on phones where the objective uses its compact caption.
  const notice=m.ferryCrisis?'救援':m.supply.repairs?'抢修 '+m.supply.repairs:''
  if(b.fieldNotice!==notice){
    b.fieldNotice=notice
    const wires=$('storyHud').querySelector('[data-act=wires]')
    wires.classList.toggle('field-ready',!!notice)
    wires.title=notice?'作战电报 · '+notice:'作战电报与特殊支援'
    wires.setAttribute('aria-label',wires.title)
  }
  const line=$('objective').querySelector('small')
  const number=m.lastWatch?.task?(m.lastWatch.leg===2?'终局':'后 '+(m.lastWatch.leg+1)+'/3'):pad(m.stage)
  const text=(b.world.w<460&&number!=='终局'?'':number+'　')+m.progress
  if(line.textContent!==text)line.textContent=text
  if(m.message!==b.lastWire){
    b.lastWire=m.message
    ;(m.log??=[]).push([b.g.time,m.message])
    if(m.log.length>16)m.log.shift()
    sound('radio')
    b.toast(m.message,Math.max(5200,m.message.length*172))
  }
  // Allow the current pointer gesture to finish, but do not let a held
  // finger (or a lost pointerup) suppress either incoming dispatch.
  if(m.replyBy&&b.intercepted!==m.stage&&b.readWire&&b.g.winner==null&&
    ((!b.drag&&!b.pinch)||b.g.time-m.since>=1)){
    b.intercepted=m.stage
    b.readWire()
  }
}
export function startMission(b,show,restored=false){
  const m=b.g.mission
  $('storyHud').hidden=!m
  if(!m)return
  if(show)b.readWire=()=>orders(show,b)
  storySound(chapters[m.id].weather,null,true)
  if(restored){
    front=Object.keys(fronts).find(key=>fronts[key].ids.includes(m.id))||front
    last[front]=m.id
    difficulty=m.difficulty
    superWeapons=b.g.superWeapons!==false
    if(m.log?.at(-1)?.[1]===m.message)b.lastWire=m.message
    missionHud(b)
    return
  }
  // Number keys also give a one-tap selection on phones. Players can
  // reassign either group using the ordinary hold/Ctrl gesture.
  const troops=b.mine.filter(u=>{
    const d=DEFS[u.type]
    return d.kind==='unit'&&!d.utility&&!d.flying&&!d.naval&&!m.garrison?.includes(u.id)
  })
  if(m.id==='britain'||m.id==='rhine'){
    const types=m.id==='rhine'?['engineer']:['fighter','aa']
    for(const [i,t] of types.entries())b.groups[i+1]=b.mine.filter(e=>e.type===t).map(e=>e.id)
    if(m.id==='rhine')b.groups[2]=troops.map(e=>e.id)
    b.group(1)
  }else if(m.id==='arnhem'||m.id==='brest'){
    b.groups[1]=[...m.garrison]
    b.groups[2]=troops.map(e=>e.id)
    b.group(2)
  }else if(m.beach||m.id==='dunkirk'){
    const type=m.beach?'transport':'scout'
    b.mine.filter(e=>e.type===type).slice(0,2).forEach((e,i)=>b.groups[i+1]=[e.id])
    if(m.beach){b.catalog('navy');b.button('locateFerry')}
    else b.group(1)
  }else{
    for(let i=0;i<2;i++)b.groups[i+1]=troops.filter((_,j)=>j%2===i).map(u=>u.id)
  }
  const intro={dunkirk:'侦察车已编为 1、2 队，分头靠近两个金色标记，散兵会自己返回码头。',normandy:'运输船已编为 1、2 队，点「登陆」定位滩头，再确认卸兵。',stalingrad:'编队 1 去北线，编队 2 去南线，同时封锁两翼 12 秒。'}
  if(intro[m.id])m.message=intro[m.id]
  missionHud(b)
}

