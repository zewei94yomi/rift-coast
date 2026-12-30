import { SIZE, FOUR_PORTS, LAND_SIZE, maxPlayers, isLand, supportsFleet, facing, sizeFor, armyCorners, cornerPoint, createMap, createOreFields, blocksGround } from './map.js'
import {bridgeSpans, deckAt, terrainMap, terrainTarget, setDurability, nearestSection, repairSite} from './demolition.js'
import {COUNTRIES,allowedSpecial,countryOf,defaultCountry,resolveCountry,validCountry} from './countries.js'
import {Grid} from './exploration.js'
import {openingLevels,validOpeningLevel} from './formations.js'
import {INITIAL_SUPPORT,recharge,supportRate,supportTip} from './support-clock.js'
export { SIZE, createMap }

export const BEACON_RADIUS = 4
export const BEACON_SIGHT = 5
export const SUPPORT = {
  drop: {name:'装甲空投', cost:60, delay:3, radius:2,
    desc:'在视野内的空地投送一辆本阵营坦克和两名步兵'},
  paradrop:{name:'伞兵突降',cost:70,delay:4,radius:2,desc:'美国 · 从机场呼叫 5 名伞兵，在视野内空降，消耗 70 支援'},
  barrage: {name:'弹幕打击', cost:80, delay:3, radius:3.5,
    desc:'向视野内的目标发射七枚炮弹，打击敌方地面部队和建筑'},
  phase: {name:'战术超武',cost:100,radius:1.5,delay:0},
  super: {name:'超级武器',cost:100,delay:5,radius:8,desc:'需要建造超级武器，独立充能 90 秒，可打击地图任意位置'}
}
const ultimates = {
  allies:{...SUPPORT.super,name:'闪电风暴',waves:[0,.9,1.8],desc:'8 格内三轮落雷，停火、停产并切断发电 8 秒。首轮命中电站或超武扣除敌方超武 35 充能，不伤友军'},
  soviet:{...SUPPORT.super,name:'核弹',radius:15,friendlyFire:true,desc:'爆炸半径 15 格，己方与队友同样受伤。可打击未探索区域'}
}
export const PHASE_TIME=75, IRON_TIME=12
const phases={
  allies:{...SUPPORT.phase,name:'超时空传送',desc:'选取 3×3 区域，再选落点。车辆、舰船和舱内乘员随行，裸露步兵与海陆错置的载具会损失。'},
  soviet:{...SUPPORT.phase,name:'铁幕',desc:'3×3 区内的建筑和载具免疫伤害 12 秒。能保护敌人，也会杀伤双方步兵。'}
}
export const phaseFor=(g,owner)=>phases[g.factions[owner]]
export const superFor = (g,owner)=>ultimates[g.factions[owner]]
export const strikeFor = (g,kind,owner)=>kind==='super'?superFor(g,owner):kind==='phase'?phaseFor(g,owner):SUPPORT[kind]
const DROP_GROUP = ['tank','rifle','rifle']
const PARATROOPERS=Array(5).fill('para')
const airlift=kind=>kind==='paradrop'?PARATROOPERS:kind==='drop'?DROP_GROUP:null
const CAPTURE_SECONDS = 5
export const DROP_ZONE_RADIUS=8

const structure = (name, desc, size, hp, cost, time, power, requires = [], sight = 9, weapon = {}) =>
  ({name, desc, kind: 'building', size, hp, cost, time, power, requires, sight, range: 0, ...weapon})
const unit = (name, desc, hp, cost, time, producer, requires, speed, sight, range, damage, interval, extra = {}) =>
  ({name, desc, kind: 'unit', size: 1, hp, cost, time, power: 0, producer, requires, speed, sight,
    range, damage, interval, ...extra})

export const DEFENSE = ['turret','wall','bunker','flak','superweapon','siegeGun','beamTower','phaseLab']
export const DEFS = {
  engineer: unit('工程师','抵达后一次修满己方或队友建筑、桥梁，完成任务后离队。右键或轻点受损目标',85,360,5,'barracks',[],3.15,9,0,0,1,{infantry:true,utility:true}),
  siegeGun: structure('巨炮','法国 · 射程 16 格，重炮压制装甲集群。射速慢，需配机枪堡防步兵',2,1650,1680,19,-90,['radar'],18,
    {faction:'allies',country:'法国',clearsWalls:true,range:16,damage:215,interval:4,splash:2.7,vsArmor:1.2,vsInfantry:.4,vsBuilding:.85}),
  beamTower: structure('联光塔','单发击倒一名步兵，五发摧毁普通坦克。6 格内最多三座友方塔协同对付载具，双塔可一击摧毁普通坦克',1,850,1200,14,-60,['radar'],11,
    {faction:'allies',range:9,damage:110,interval:2.2,linkRange:6,vsInfantry:3.5}),
  sharpshooter: unit('狙击手','英国 · 射程 14 格，优先狙杀步兵。难以击穿载具和建筑',92,570,7,'barracks',['radar'],2.85,17,14,34,2.65,
    {faction:'allies',country:'英国',infantry:true,vsInfantry:9,vsArmor:.23,vsBuilding:.15}),
  para: unit('伞兵','美国 · 三连发反步兵，可独立训练或从机场呼叫五人伞降。对装甲、建筑伤害减半',145,195,3.6,'barracks',['airfield'],3.35,10,5.7,11,1.15,
    {faction:'allies',country:'美国',infantry:true,burst:3,vsInfantry:1.25,vsArmor:.5,vsBuilding:.5}),
  falcon: unit('玄鹰战机','韩国 · 高速对地突击机，双弹齐射，擅长摧毁建筑和装甲',320,1520,15,'airfield',[],8.6,16,9.5,104,3.2,
    {faction:'allies',country:'韩国',flying:true,burst:2,vsBuilding:1.48,splash:1.35}),
  tankHunter: unit('坦克杀手','德国 · 优先猎杀坦克，移动射击。对坦克 187、步兵 10、建筑 14 点基础伤害，需步兵掩护',390,930,10,'factory',['radar'],2.85,13,9.25,72,2.35,
    {faction:'allies',country:'德国',vsTank:2.6,vsArmor:1.35,vsInfantry:.14,vsBuilding:.2,mobileGun:true}),
  saboteur: unit('自爆兵','古巴 · 快速冲入敌阵，近身自爆。波及 2.65 格内友军和桥梁，被击倒后不会爆炸',110,295,4,'barracks',['radar'],4.1,9,1.1,495,1,
    {faction:'soviet',country:'古巴',infantry:true,suicide:true,splash:2.65}),
  teslaTank: unit('磁暴坦克','苏联 · 移动放电，强攻步兵和建筑。电弧可跳到 2.6 格内的另一名敌人。慎防远程反装甲火力',395,1120,11,'factory',['radar'],3.32,11,6.6,98,2.1,
    {faction:'soviet',country:'苏联',mobileGun:true,vsInfantry:1.55,vsArmor:.91,vsBuilding:1.26,chain:1,jumpRange:2.6,jumpFactor:.38}),
  blastCar: unit('自爆车','利比亚 · 高速突入敌阵后自爆。半径 3.5 格，波及友军和桥梁',185,630,7,'factory',['radar'],5.15,10,1.35,770,1,
    {faction:'soviet',country:'利比亚',suicide:true,splash:3.5}),
  radTrooper: unit('辐射兵','伊拉克 · 命中后留下 5 秒辐射区，持续伤害地面敌人，尤其克制步兵',185,610,8,'barracks',['radar'],2.15,11,7.5,36,2.6,
    {faction:'soviet',country:'伊拉克',infantry:true,radiation:true,vsInfantry:1.5}),
  hq: structure('指挥中心', '拖动迁移，途中暂停本部供电与建造，到达后自动展开', 4, 2800, 5000, 0, 35, [], 13),
  power: structure('电站', '提供 120 点电力，保障生产与防御', 2, 800, 450, 8, 120),
  refinery: structure('矿厂', '自动处理金矿和彩矿，建成时附赠矿车', 3, 1450, 1200, 16, -35, ['power']),
  barracks: structure('兵营', '训练游骑兵与导弹兵，多座兵营可加速训练', 2, 950, 500, 7, -20, ['power']),
  factory: structure('战车厂', '制造战车、火炮和采矿车，多座工厂可加速生产', 3, 1600, 1100, 14, -55, ['refinery','barracks']),
  turret: structure('速射塔', '高射速双用机炮，对空伤害提高 40%，缺电停火', 1, 660, 500, 8, -30, ['barracks'], 10,
    {range: 8, damage: 23, interval: .45, antiAir: true, vsAir: 1.4}),
  radar: structure('相控雷达', '侦察 21 格，断电降至 5 格。全队探明的区域永久可视', 2, 850, 850, 11, -40, ['factory'], 21),
  airfield: structure('机场', '部署直升机与战机，多座机场可加速生产', 3, 1300, 1350, 16, -55, ['radar']),
  wall: structure('合金墙', '双向拦截坦克炮与枪弹。导弹、曲射和空袭能越墙。步兵不能拆墙。横竖 6 格连墙，每段 $55', 1, 525, 55, 1, 0, [], 3),
  shipyard: structure('船坞','在 18 格内水域建造，部署舰艇。至少覆盖 3 格水面，桥下可通航',3,1450,950,11,-35,['refinery'],12),
  lab: structure('研究所','解锁磁轨枪兵、棱光战车和巡洋舰等高级装备',2,920,1200,14,-45,['radar'],10),
  phaseLab: structure('时空枢纽','超时空传送 · 先选部队再选落点。敌我车辆、舰船能传送，步兵会损失。独立充能 75 秒',3,1450,2000,21,-90,['lab'],11),
  superweapon: structure('风暴塔','覆盖 8 格，瘫痪敌军、生产和发电 8 秒。首轮命中电站或超武扣除敌方超武 35 充能。不伤友军，充能 90 秒',3,1500,2200,23,-95,['lab'],11),
  flak: structure('防空塔','远程防空，连续发射两枚拦截导弹，缺电停火',1,660,650,8,-25,['barracks'],13,
    {range:11,damage:60,interval:1.9,burst:2,antiAir:true,airOnly:true}),
  bunker: structure('机枪堡','占地 1 格，机枪连射压制地面步兵，缺电停火',1,1350,620,9,-15,['barracks'],9,
    {range:6.3,damage:13,interval:1.35,burst:4,vsInfantry:1.65}),
  depot: structure('维修站','自动修复 6 格内友军车辆、舰船和飞机，缺电停机',2,980,700,9,-25,['factory'],8,
    {repairRadius:6,heal:14}),
  mortar: unit('迫击炮兵','曲射榴弹压制密集步兵，难以穿透坦克装甲',97,350,5,'barracks',['factory'],2.25,13,8.7,58,2.55,
    {faction:'soviet',infantry:true,clearsWalls:true,splash:2.1,vsInfantry:1.4,vsArmor:.55}),
  heavy: unit('磁轨枪兵','磁轨穿甲弹穿透首个目标，打击后方敌军',170,460,6,'barracks',['lab'],2,10,7,56,1.8,
    {infantry:true,pierce:3.5}),
  commando: unit('特工','高速突击，连射四发破拆弹，擅长摧毁建筑',235,850,9,'barracks',['lab'],3.9,11,6,25,1.75,
    {infantry:true,burst:4,vsBuilding:2.2}),
  mcv: unit('基地车','两栖越河，选中后在陆地展开为指挥中心，配短程自卫机枪',890,5000,14,'factory',[],2.65,10,4.3,10,.8,
    {utility:true,amphibious:true}),
  assault: unit('棱光战车','长程光束贯穿目标并灼烧后排，擅长击穿密集阵线',500,1120,12,'factory',['lab'],3.1,12,9.4,125,2.5,
    {pierce:4.5,mobileGun:true}),
  aa: unit('导弹车','机动防空，连射三枚导弹，对装甲和建筑伤害减半',285,540,6,'factory',[],4.25,12,7.5,16,1.9,
    {clearsWalls:true,antiAir:true,burst:3,vsAir:2.85,vsArmor:.5,vsBuilding:.5,mobileGun:true}),
  fighter: unit('截击机','双发导弹，擅长拦截敌机和袭击舰船，对地威力较低',270,1260,12,'airfield',['lab'],7.4,14,8,46,1.7,
    {antiAir:true,burst:2,vsAir:1.75,vsShip:1.35,vsArmor:.65,vsBuilding:.55,flying:true}),
  cutter: unit('快艇','高速侦察快艇，机枪扫射，可防空',285,440,5,'shipyard',[],5.4,15,6.5,13,.34,
    {naval:true,antiAir:true,vsInfantry:1.6,mobileGun:true}),
  destroyer: unit('驱逐舰','双发巡航导弹，远距离对空对海，支援沿岸部队',730,940,10,'shipyard',[],3.55,15,11.5,50,1.9,
    {naval:true,clearsWalls:true,antiAir:true,vsAir:1.7,burst:2,mobileGun:true}),
  cruiser: unit('巡洋舰','超远距离棱光主炮，可贯穿多重目标，兼顾防空',1250,1700,18,'shipyard',['lab'],2.45,18,15,190,3,
    {naval:true,antiAir:true,pierce:4.5,vsBuilding:1.4,mobileGun:true}),
  transport: unit('运输船','两栖气垫船，载量 8 格。步兵占 1 格，战车占 3 格，可直接驶上陆地',585,800,8,'shipyard',[],4.5,11,4.5,10,.54,
    {naval:true,amphibious:true,utility:true,mobileGun:true,capacity:8}),
  submarine: unit('潜艇','潜航时隐蔽，连续发射两枚鱼雷。只能攻击舰艇和船坞，开火后短暂暴露',415,1050,11,'shipyard',['radar'],3.85,14,10.5,102,3.9,
    {naval:true,torpedoes:true,burst:2,mobileGun:true}),
  carrier: unit('航母','派出三架舰载机突击海面与陆上目标。敌方防空可拦截机群',1550,2000,18,'shipyard',['airfield'],2.05,20,19,101,7.2,
    {naval:true,wing:3,mobileGun:true}),
  rifle: unit('游骑兵', '远程反步兵，对装甲和工事穿透力弱', 105, 100, 2.5, 'barracks', [], 2.55, 8, 5.1, 11, .56,
    {infantry: true, vsArmor:.6}),
  rocket: unit('导弹兵', '远程导弹攻击装甲，对飞机额外造成 50% 伤害', 90, 230, 4.2, 'barracks', [], 2.25, 9, 6.8, 44, 1.7,
    {infantry: true, clearsWalls:true, antiAir: true, vsAir: 1.5, vsArmor:1.32, vsInfantry:.85}),
  scout: unit('侦察车', '高速广域侦察，可防空，克制步兵', 230, 360, 5, 'factory', [], 4.65, 14, 5, 14, .42,
    {antiAir: true, vsArmor:.75}),
  tank: unit('主战坦克', '长射程稳定炮，可在移动中精准打击单体目标', 490, 640, 7.5, 'factory', [], 3.15, 9, 6.8, 64, 1.55),
  arty: unit('榴炮', '超远距离精确轰击，对建筑额外造成 55% 伤害', 235, 850, 10, 'factory', ['radar'], 2.05, 12, 11.5, 105, 3.5,
    {clearsWalls:true,splash: 1.7}),
  harvester: unit('矿车', '高机动矿车，采集金矿或彩矿，配短程自卫机枪', 630, 700, 9, 'factory', [], 2.9, 7, 4, 8, .72, {utility:true}),
  heli: unit('直升机', '快速穿越河流和树林，兼顾拦截与对地猎袭', 295, 960, 11, 'airfield', [], 5.5, 11, 6.5, 33, .83,
    {antiAir: true, flying: true, vsAir:1.25})
}

// A seat always owns its own army, resources and production. Objective and
// victory IDs refer to teams, independent of a commander's seat or colour.
// The fallback also covers legacy two-player and cooperative snapshots.
export const side = (owner,g) => g?.teams?.[owner] ?? (owner===2 ? 0 : owner)
export const allied = (a,b,g) => side(a,g)===side(b,g)
const validOwner = (g,owner) => Number.isInteger(owner) && owner>=0 && owner<g.players.length

// Type IDs are common to both armies so orders and paths stay portable.
// Weapon, armour, cost and industrial data always come from the owner's army.
const sovietDefs = {
  hq: {...DEFS.hq,name:'指挥所',hp:2950},
  power: {...DEFS.power,name:'热电站',desc:'提供 150 电力，保障重工业和电弧防御',power:150,hp:900},
  barracks: {...DEFS.barracks,name:'兵营',desc:'训练卫兵和火箭兵，多座兵营可加速训练',hp:1050,power:-25},
  refinery: {...DEFS.refinery,name:'矿厂',desc:'处理金矿和彩矿，建成时附赠装甲矿车',power:-40,hp:1600},
  factory: {...DEFS.factory,name:'重工厂',desc:'制造装甲车辆，多座工厂可加速生产',power:-60,hp:1800},
  turret: {...DEFS.turret,name:'电弧塔',desc:'高压放电，溅射周围地面敌军，可对空，缺电停火',
    power:-45,range:7.25,damage:77,splash:1.5,interval:1.6,hp:730,vsAir:1},
  radar: {...DEFS.radar,name:'预警雷达',desc:'侦察 19 格，断电降至 5 格。全队探明的区域永久可视',sight:19,hp:1050},
  airfield: {...DEFS.airfield,name:'机场',desc:'部署武直，多座机场可加速生产',hp:1450,power:-60},
  wall: {...DEFS.wall,name:'钢墙',hp:600},
  shipyard: {...DEFS.shipyard,name:'船坞',hp:1700,power:-40},
  lab: {...DEFS.lab,name:'设计院',desc:'解锁喷火卫兵、破城坦克和战列舰等高级装备',hp:1100,power:-50},
  phaseLab: {...DEFS.phaseLab,name:'铁幕装置',hp:1600,desc:'铁幕 · 3×3 区内敌我车辆、舰船和建筑无敌 12 秒，步兵会损失。独立充能 75 秒'},
  superweapon: {...DEFS.superweapon,name:'核弹井',desc:'核弹半径 15 格，建筑受外围冲击较轻。会误伤己方。充能 90 秒，缺电暂停',hp:1700,power:-115},
  flak: {...DEFS.flak,name:'高炮',desc:'对空发射破片炮弹，打击成群飞机，缺电停火',
    hp:750,range:9.6,burst:1,splash:2.8,damage:69,interval:1.1},
  bunker: {...DEFS.bunker,name:'喷火堡',desc:'占地 1 格，喷射火焰焚烧前方地面敌军，缺电停火',
    hp:1600,range:5,damage:23,burst:1,interval:.56,vsInfantry:1.45,cone:true},
  depot: {...DEFS.depot,name:'快修站',desc:'快速修复 5 格内友军车辆、舰船和飞机，缺电停机',hp:1150,repairRadius:5,heal:18},
  heavy: {...DEFS.heavy,name:'喷火卫兵',desc:'近距离扇形喷火，迅速烧毁步兵与建筑',
    hp:220,cost:400,speed:2.35,range:4.3,interval:.55,damage:21,pierce:0,cone:true,vsInfantry:1.5,vsBuilding:1.4},
  commando: {...DEFS.commando,name:'电弧禁卫',desc:'穿戴绝缘装甲，每次电击可连续跳跃到两名额外敌人',
    hp:275,cost:890,speed:2.6,range:6.8,burst:1,damage:95,interval:1.85,chain:2,vsBuilding:1.1},
  mcv: {...DEFS.mcv,name:'基地车',hp:1100,speed:2.3,damage:16,interval:1.05},
  assault: {...DEFS.assault,name:'破城坦克',desc:'重装攻坚，巨型榴弹对建筑和地面集群造成高伤害',
    hp:845,cost:1280,time:14,range:7,speed:1.94,damage:140,interval:3,pierce:0,splash:2.2,vsBuilding:1.5},
  aa: {...DEFS.aa,name:'高炮车',desc:'双联高炮扫射机群，对装甲和建筑伤害减半',clearsWalls:false,hp:345,speed:3.75,range:6.4,
    damage:13,burst:2,interval:.78,vsAir:2.05,splash:1.2},
  fighter: {...DEFS.fighter,name:'轰炸机',desc:'大范围高爆炸弹轰炸地面，配防御机炮拦截飞机',
    hp:435,cost:1340,speed:5.95,range:6.6,damage:130,interval:2.65,splash:2.55,vsArmor:.88,vsBuilding:1.3,burst:1,vsShip:1,vsAir:.6},
  cutter: {...DEFS.cutter,name:'炮艇',desc:'装甲炮艇，小口径榴弹打击沿岸目标，可防空',
    hp:390,speed:4.4,damage:34,interval:.91,vsInfantry:1.1,splash:1.1},
  destroyer: {...DEFS.destroyer,name:'导弹舰',desc:'射程 13.65 格，三发齐射覆盖海岸，可拦截空中威胁',
    hp:800,speed:3.15,range:13.65,damage:45,interval:2.65,vsAir:1,burst:3,splash:1.45},
  cruiser: {...DEFS.cruiser,name:'战列舰',desc:'重甲战列舰，双联主炮对沿岸工事致命，可防空',
    clearsWalls:true,hp:1400,speed:2.2,range:14,damage:112,interval:3.6,burst:2,pierce:0,splash:2.3,vsBuilding:1.5},
  transport: {...DEFS.transport,name:'登陆船',desc:'重装履带登陆船，载量 8 格。步兵占 1 格，战车占 3 格，可直接驶上陆地',hp:765,speed:3.8,damage:18,interval:.78},
  submarine: {...DEFS.submarine,name:'重潜艇',desc:'潜航伏击，重型鱼雷重创舰艇与船坞。开火后短暂暴露',hp:515,speed:3.4,range:11,damage:275,burst:1,interval:4.7},
  carrier: {...DEFS.carrier,name:'重航母',desc:'派出双机编队进行范围轰炸。敌方防空可拦截机群',hp:1880,speed:1.8,range:18,damage:158,interval:7.8,wing:2,splash:2.25},
  rifle: {...DEFS.rifle,name:'卫兵',desc:'低价快速动员，擅长近距离压制步兵，对装甲与工事威力低',
    hp:105,cost:85,time:2,range:4,damage:11,interval:.55},
  rocket: {...DEFS.rocket,name:'火箭兵',desc:'大口径破甲弹，可对空并打击成群地面目标',
    cost:260,time:4.5,speed:2.1,range:6.2,vsArmor:1.18,damage:52,interval:1.9,splash:1.05,vsAir:1},
  scout: {...DEFS.scout,name:'机炮车',desc:'装甲更厚，机炮能拦截飞机并压制步兵',
    hp:280,cost:395,time:5.5,speed:4.25,sight:12,damage:20,interval:.6},
  tank: {...DEFS.tank,name:'重坦',desc:'重装双炮，可边走边打，炮弹对地面集群造成溅射',
    hp:640,cost:790,time:9,speed:2.42,range:5.9,damage:45,burst:2,interval:1.95,splash:1.35},
  arty: {...DEFS.arty,name:'火箭炮',desc:'火箭弹大范围覆盖，擅长轰击密集阵线，对建筑额外造成 55% 伤害',
    hp:265,cost:910,time:11,speed:1.95,sight:11,range:9.6,damage:89,interval:3.3,splash:2.75},
  harvester: {...DEFS.harvester,name:'装甲矿车',desc:'装有短程自卫机枪，适合在交火区采集高价值彩矿',hp:810,speed:2.45,damage:13,interval:1},
  heli: {...DEFS.heli,name:'武直',desc:'装甲武直，携带对地溅射火箭，兼顾对空',
    hp:345,cost:1040,time:12,speed:4.55,range:5.75,damage:48,interval:1.2,splash:1.3,vsAir:1}
}

export function defFor(g,owner,type) {
  const faction=g.factions?.[owner]??g.players?.[owner]?.faction
  return (faction==='soviet' && sovietDefs[type]) || DEFS[type]
}

// All bonuses are additive against the base unit. Keep fire cadence constant
// so +30% damage also means +30% output, not a second attack-speed bonus.
export const rankFactor=e=>1+Math.min(3,e.rank||0)/10
export const maxHp=(g,e)=>Math.round(defFor(g,e.owner,e.type).hp*rankFactor(e))
export const weaponRange=(g,e)=>defFor(g,e.owner,e.type).range*rankFactor(e)
export function sightFor(g,e) {
  if (e.type==='radar' && (e.offline || e.disabledUntil>g.time)) return 5
  return defFor(g,e.owner,e.type).sight*rankFactor(e)
}

// Radar power only changes the radius of new exploration.
export function radarOnline(g,owner) {
  return g.entities.some(e=>e.type==='radar' && living(e) && allied(e.owner,owner,g) &&
    !e.offline && !(e.disabledUntil>g.time))
}

export function queueFor(type) {
  const d=DEFS[type]
  return DEFENSE.includes(type) ? 'defense' : d.kind==='building' ? 'build' : d.infantry ? 'unit' : d.naval ? 'navy' : 'vehicle'
}

export const producerTypes=['barracks','factory','airfield','shipyard']

// The preferred exit is chosen per producer, not per queue. Aircraft and
// armour can share one queue without ever sharing an exit or rally point.
export function productionSite(g,owner,type) {
  const preferred=g.players[owner]?.primary?.[type]
  let first
  for(const e of g.entities){
    if(e.owner!==owner||e.type!==type||!living(e)||e.disabledUntil>g.time)continue
    if(preferred==null||e.id===preferred)return e
    first??=e
  }
  return first
}
export function productionCostWarning(g,owner,type){
  const d=defFor(g,owner,type)
  return '资金不足 · '+d.name+'还差 $'+Math.ceil(d.cost-g.players[owner].money)
}

export function productionRate(g,owner,type) {
  const p=g.players[owner], d=defFor(g,owner,type)
  // Generators can always be rebuilt at full speed during a brownout.
  let rate=1
  if (p.used>p.power && type!=='power') rate=Math.max(.34,2*p.power/p.used-1)
  if (!d.producer) return rate
  let sites=0
  for (const e of g.entities) {
    if (e.owner===owner && e.type===d.producer && living(e) && !(e.disabledUntil>g.time)) sites++
  }
  return rate*[0,1,1.5,1.8,2][Math.min(4,sites)]
}

const runtime = new WeakMap()
const sq = x => x * x
const distance2 = (a,b) => sq(a.x-b.x)+sq(a.y-b.y)
const building = e => DEFS[e.type].kind === 'building'
const living = e => e.hp > 0
const validPoint = (g,x,y) => Number.isFinite(x) && Number.isFinite(y) && x>=0 && x<g.size && y>=0 && y<g.size
const tile = (g,x,y) => Math.floor(x) + g.size * Math.floor(y)
const cell = (g,i) => ({x: i % g.size + .5, y: Math.floor(i / g.size) + .5})

function commander(faction='allies',funds=openingLevels.medium.funds) {
  return {faction,money: funds, charge: INITIAL_SUPPORT, power: 0, used: 0, buildQueue: [], defenseQueue: [], unitQueue: [], vehicleQueue: [], navyQueue: [], superCharge:0, phaseCharge:0,
    stats: {income: 0, built: 0, trained: 0, destroyed: 0, lost: 0}}
}

export function spawn(g, owner, type, x, y) {
  const state = runtime.get(g), def = defFor(g,owner,type), angle = [-.78,2.35,-2.35,.78][facing(g.corners[owner])]
  const e = {id: state.next++, owner, type, x, y, hp: def.hp, angle, rank:0}
  if (type==='transport'){e.cargoIds=[];e.cargoTypes=[]}
  if (type==='submarine')e.revealedUntil=0
  if (type === 'harvester') e.cargo = e.gems = 0
  if (def.range) e.turretAngle = angle
  g.entities.push(e)
  if(type==='wall')(state.walls??=new Set()).add(e)
  state.entities.set(e.id, e)
  if (def.kind === 'unit') e.order = type === 'harvester' ? 'harvest' : 'guard'
  state.orders.set(e.id, {cooldown: 0, home: {x,y}})
  return e
}

// Coordinates in base plans are measured from the south-west 72-cell corner.
// Mirror the same plan for each seat so the direction of docks, landings,
// production exits and AI openings depends on location, not team number.
function atBase(g,owner,x=14,y=56) {
  return cornerPoint(g.size,g.corners[owner],x,y+g.size-SIZE)
}

export function createGame({fieldSupply = false, startFunds='medium', startForces='medium', relay = false, seed = 1, ai = 'normal', control = false, fleetStart = false, superWeapons = true, mode = 'pvp', factions = [], countries = [], teams, bots=[]} = {}) {
  const N=sizeFor(seed), area=N*N, shift=N-SIZE
  if(!validOpeningLevel(startFunds)||!validOpeningLevel(startForces))throw new RangeError('请选择有效的开局资金和部队档位')
  if (typeof relay!=='boolean') throw new RangeError('请选择有效的中继站规则')
  if (typeof superWeapons!=='boolean') throw new RangeError('请选择有效的超级武器规则')
  const custom=mode==='custom'
  if (custom && (!Array.isArray(teams) || teams.length<2 || teams.length>maxPlayers(seed) ||
      teams.some(t=>!Number.isInteger(t)||t<0||t>8) || new Set(teams).size<2 ||
      (teams.length>2 && N<FOUR_PORTS))) throw new RangeError('请为各席位指定有效队伍和战场')
  const sides = custom ? [...teams] : mode==='coop' ? [0,1,0] : [0,1]
  if (!Array.isArray(countries)) throw new RangeError('请为各席位指定有效国家')
  const armies = sides.map((_,i) => ['allies','soviet'].includes(factions[i]) ? factions[i] :
    COUNTRIES[countries[i]]?.faction ?? (i%2?'soviet':'allies'))
  // Resolve once, so a rematch or reordered LAN seats cannot borrow an
  // ally's equipment. Older callers without countries still get one each.
  const assigned={allies:0,soviet:0}
  const nations=armies.map((f,i)=>{
    const index=assigned[f]++
    const country=resolveCountry(countries[i]??defaultCountry(f,index),f)
    if(!validCountry(country,f))throw new RangeError('国家与阵营不匹配')
    return country
  })
  const levels=sides.map((_,i)=>custom ? bots[i]||null : i===1&&ai ? ai : null)
  const sharedCoast=mode==='coop' && N<FOUR_PORTS
  const corners=sharedCoast ? [0,1,0] : armyCorners(sides)
  const g = {seed, size:N, mode, superWeapons, startFunds, startForces, factions:armies, countries:nations, teams:sides, corners, bots:levels, eliminated:sides.map(()=>false),
    time: 0, players: armies.map(f=>commander(f,openingLevels[startFunds].funds)), entities: [], ores: createOreFields(seed), flights:[], radiation:[], events: [], winner: null,
    beacon:{disabled:!(relay||control),x:N/2,y:N/2,owner:null,capturing:null,progress:0,contested:false}, strikes:[]}
  if (control) g.control={scores:Array(Math.max(...sides)+1).fill(0),target:120}
  const map = createMap(seed)
  // Each bot has independent production, memory and timers. Pathfinding,
  // collision grids and authoritative orders stay in the match runtime.
  const brains=levels.flatMap((ai,owner)=>ai ? [{
    owner,ai,aiTick:0,home:atBase(g,owner),team:sides[owner],nation:COUNTRIES[nations[owner]]
  }] : [])
  runtime.set(g, {map, size:N, brains, priority:[], next: 1, event: 1, storms: [], jobs:sides.map(()=>0), entities: new Map(), orders: new Map(), hold:new Map(), hits: [], shells: [], kills:[], beaconClock:0,
    terrain: Uint8Array.from(map, blocksGround), blocked: new Uint8Array(area),
    water: Uint8Array.from(map,t=>t!=='water' && t!=='bridge'), naval: new Uint8Array(area),
    shoreline: Uint8Array.from(map,t=>t!=='water' && blocksGround(t)), amphibious: new Uint8Array(area),
    losses:new Map(), alarms:new Map(), oreTick:0, revision: 0, seen: new Uint32Array(area), closed: new Uint32Array(area),
    cost: new Uint32Array(area), prev: new Int16Array(area), search: 0})
  // Use fixed, mirrored clear cells so changing the army cannot strand a
  // harvester or shift any buildings. Medium keeps the original spawn order.
  const landForce=(add,second=false)=>{
    const post=(type,x,y,u,v)=>second?add(type,u,v):add(type,x,y)
    post('tank', 16.5,51.5,24.5,54.5)
    post('scout',13.5,49.5,25.5,52.5)
    if(startForces!=='low'){
      post('rifle',18.5,52.5,23.5,55.5)
      post('rifle',17.5,53.5,24.5,55.5)
      post('rifle',18.5,54.5,25.5,55.5)
    }
    post('rocket',15.5,52.5,26.5,54.5)
    if(startForces==='high'){
      post('tank', 14.5,51.5,22.5,54.5)
      post('tank', 18.5,51.5,24.5,52.5)
      post('scout',16.5,49.5,22.5,52.5)
      post('rifle',16.5,53.5,22.5,55.5)
      post('rifle',17.5,52.5,23.5,53.5)
      post('rocket',14.5,52.5,25.5,53.5)
    }
  }
  for (let owner=0;owner<sides.length;owner++) {
    if (sharedCoast && owner===2) continue
    const add = (t,x,y) => {
      const p=atBase(g,owner,x,y)
      spawn(g,owner,t,p.x,p.y)
    }
    add('hq', 14, 56)
    add('power', 10, 58)
    if (!fieldSupply || owner!==0) {
      add('refinery', 8.5, 53.5)
      add('harvester', 9.5, 51.5)
    }
    landForce(add)
  }
  if (sharedCoast) {
    // Two independent human bases on the same shore. The second ore field
    // funds each side's extra refinery. The computer defends a single HQ.
    spawn(g,2,'hq',26,59+shift)
    for (const owner of [2,1]) {
      const add=(type,x,y)=>spawn(g,owner,type,owner===1?N-x:x,owner===1?SIZE-y:y+shift)
      add('power',30,60)
      add('refinery',29.5,63.5)
      add('harvester',27.5,62.5)
      landForce(add,true)
    }
  }
  // Optional symmetric scenario. These vessels are starting units, replacing
  // one after a loss still requires the normal technology and naval queues.
  if(fleetStart && supportsFleet(seed) && !control){
    g.fleetStart=true
    for(let owner=0;owner<sides.length;owner++){
      const ships=sharedCoast && owner===2 ?
        [['shipyard',26.5,46.5],['transport',23.5,47.5],['carrier',26.5,42.5],
          ['destroyer',27.5,40.5],['submarine',24.5,40.5]] :
        [['shipyard',16.5,46.5],['transport',19.5,47.5],['carrier',17.5,42.5],
          ['destroyer',21.5,42.5],['submarine',22.5,39.5]]
      if(startForces==='high')ships.push(...sharedCoast&&owner===2?
        [['destroyer',28.5,42.5],['submarine',26.5,39.5]]:
        [['destroyer',19.5,43.5],['submarine',21.5,40.5]])
      for(const [type,x,y] of ships){
        if(startForces==='low'&&(type==='carrier'||type==='submarine'))continue
        const p=atBase(g,owner,x,y)
        spawn(g,owner,type,p.x,p.y)
      }
    }
  }
  updateBase(g)
  return g
}

// Persist the team's exploration in simulation time, including routes between
// rendered frames. Only the local team's chart is ever sent to a LAN seat.
export function explorationFor(g,owner){
  return g.chart??runtime.get(g)?.charts?.get(side(owner,g))
}
export function surveyTeams(g){
  const s=runtime.get(g)
  if(!s)return
  if(!s.charts)s.charts=new Map(g.teams.map(team=>[team,new Grid(g.size)]))
  const scans=s.scans??=new WeakMap()
  for(const e of g.entities){
    if(!living(e))continue
    const chart=s.charts.get(side(e.owner,g))
    if(!chart)continue
    const r=sightFor(g,e),prev=scans.get(e)
    if(prev&&prev.x===e.x&&prev.y===e.y&&prev.r===r&&prev.chart===chart)continue
    const scan=prev??{}
    scan.x=e.x;scan.y=e.y;scan.r=r;scan.chart=chart
    if(!prev)scans.set(e,scan)
    chart.circle(e,r)
  }
  if(!g.beacon?.disabled&&g.beacon.owner!=null&&s.lastBeacon!==g.beacon.owner){
    s.charts.get(g.beacon.owner)?.circle(g.beacon,BEACON_SIGHT)
    s.lastBeacon=g.beacon.owner
  }
}
export function visible(g, owner, x, y) {
  return !!explorationFor(g,owner)?.has(x,y)||inSensorRange(g,owner,x,y)
}
export function inSensorRange(g,owner,x,y){
  if (!g.beacon?.disabled && g.beacon?.owner === side(owner,g) && sq(g.beacon.x-x) + sq(g.beacon.y-y) <= sq(BEACON_SIGHT)) return true
  return g.entities.some(e => allied(e.owner,owner,g) && living(e) && sq(e.x-x) + sq(e.y-y) <= sq(sightFor(g,e)))
}

export function canPlace(g,owner,type,x,y) {
  if (!validOwner(g,owner) || g.eliminated?.[owner] || typeof type!=='string' || !Object.hasOwn(DEFS,type) || type==='hq') return false
  if ((type==='superweapon'||type==='phaseLab') && g.superWeapons===false) return false
  return footprint(g,owner,type,x,y)
}

// The queued section is already paid for. Each uninterrupted arm must be
// valid in its entirety. Validate again on the host, with the same quote.
export function wallPlan(g,owner,x,y,single=false) {
  const arms=[0,0,0,0], extra=[]
  let blocked=false
  if(!single && canPlace(g,owner,'wall',x,y)){
    for(const e of g.entities){
      if(e.type!=='wall'||e.owner!==owner||!living(e))continue
      const dx=e.x-x,dy=e.y-y,d=Math.abs(dx+dy)
      if(dx&&dy||!Number.isInteger(d)||d<1||d>6)continue
      const i=dx>0?0:dx<0?1:dy>0?2:3
      if(!arms[i]||arms[i]>d)arms[i]=d
    }
    for(let i=0;i<4;i++){
      const arm=[]
      for(let step=1;step<arms[i];step++){
        const a=x+(i===0?step:i===1?-step:0),b=y+(i===2?step:i===3?-step:0)
        if(!canPlace(g,owner,'wall',a,b)){arm.length=0;blocked=true;break}
        arm.push({x:a,y:b})
      }
      arms[i]=arm.length
      extra.push(...arm)
    }
  }
  return {extra,blocked,key:arms.join(''),cost:extra.length*defFor(g,owner,'wall').cost}
}

// A harvester may unload from any free cell just outside the footprint.
// Preview uses the visible terrain/buildings only, including on LAN clients.
function refineryDocks(g,depot,free) {
  const radius=DEFS.refinery.size/2+.5, docks=[]
  for(let dx=-radius;dx<=radius;dx++)for(let dy=-radius;dy<=radius;dy++){
    if(Math.max(Math.abs(dx),Math.abs(dy))!==radius)continue
    const x=depot.x+dx,y=depot.y+dy
    if(validPoint(g,x,y)&&free(x,y))docks.push({x,y})
  }
  return docks
}

export function sealsRefinery(g,owner,type,x,y,extra=[]){
  const r=DEFS[type].size/2
  const covered=(d,margin=0)=>Math.max(Math.abs(d.x-x),Math.abs(d.y-y))<r+margin||
    extra.some(a=>Math.max(Math.abs(d.x-a.x),Math.abs(d.y-a.y))<r+margin)
  const nearby=g.entities.filter(e=>e.type==='refinery'&&living(e)&&allied(e.owner,owner,g)&&covered(e,2))
  if(!nearby.length)return false
  const grid=runtime.get(g)?.blocked, map=grid?null:terrainMap(g)
  const free=(a,b)=>{
    const i=tile(g,a,b)
    return grid?!grid[i]:!blocksGround(map[i])&&!g.entities.some(e=>building(e)&&living(e)&&
      Math.max(Math.abs(a-e.x),Math.abs(b-e.y))<DEFS[e.type].size/2)
  }
  return nearby.some(e=>{
    const docks=refineryDocks(g,e,free)
    return docks.length>0&&docks.every(d=>covered(d))
  })
}

// Shared with LAN clients. Only the MCV being consumed can overlap its new HQ.
function footprint(g,owner,type,x,y,vehicle) {
  const N=g.size
  const d=DEFS[type], r=d.size/2, yard=type==='shipyard'
  if (d.faction && (d.faction!==g.factions[owner] || !allowedSpecial(countryOf(g,owner),type))) return false
  if (d.kind !== 'building' || !validPoint(g,x,y)
      || !Number.isInteger(x-r) || !Number.isInteger(y-r)
      || x<r || y<r || x+r>N || y+r>N) return false
  if (g.beacon && !g.beacon.disabled && Math.abs(g.beacon.x-x)<r+1 && Math.abs(g.beacon.y-y)<r+1) return false
  let linked=!!vehicle
  for (const e of g.entities) {
    if (!living(e)||e.id===vehicle?.id) continue
    const b = building(e), pad = r + (b ? DEFS[e.type].size/2 : .21)
    if (!DEFS[e.type].flying && Math.abs(x-e.x)<pad && Math.abs(y-e.y)<pad) return false
    // Only the placement radius is pooled. Production and control stay with the builder.
    if (!linked && b && e.type!=='wall' && allied(e.owner,owner,g) && sq(e.x-x)+sq(e.y-y)<=sq((yard?18:7)+pad)) linked=true
  }
  if (!linked || g.ores.some(o => o.amount > 0 && Math.abs(x-o.x)<r && Math.abs(y-o.y)<r)) return false
  const map = runtime.get(g)?.map ?? terrainMap(g)
  let wet=0
  for (let i=x-r;i<x+r;i++) for (let j=y-r;j<y+r;j++) {
    const t = map[i+j*N]
    if (yard && t==='water' && !deckAt(g.seed,i+j*N)) wet++
    else if (blocksGround(t) || t === 'bridge') return false
  }
  if (!yard) return true
  return wet>=3 && !!launchTile(g,x,y)
}

// A coast sealed behind another building is not a valid launch zone.
// Try free berths first. A unit temporarily at the exit can be nudged aside.
function launchTile(g,x,y,occupied) {
  const map=runtime.get(g)?.map ?? terrainMap(g)
  let fallback
  for(const d of [0,-1,1]) for(const [dx,dy] of [[d,-2],[d,2],[2,d],[-2,d]]) {
    const a=x+dx,b=y+dy
    if (!validPoint(g,a,b) || map[tile(g,a,b)]!=='water') continue
    if (g.entities.some(e=>building(e) && living(e) && Math.max(Math.abs(a-e.x),Math.abs(b-e.y))<DEFS[e.type].size/2)) continue
    if (!occupied?.has(tile(g,a,b))) return {x:a,y:b}
    fallback={x:a,y:b}
  }
  return fallback
}

// A packed command centre keeps its identity, damage, orders paid for and
// defeat status. Purchased expansion vehicles still use the regular rules.
export function relocationSite(g,e,x,y) {
  if(!e||!living(e)||e.missionSite||e.missionProtected||g.mission?.hq===e.id||
     e.disabledUntil>g.time||e.phaseUntil>g.time||e.type!=='hq'&&!e.packedHQ)return false
  if(e.type==='hq'&&Math.hypot(x-e.x,y-e.y)<2)return false
  return footprint(g,e.owner,'hq',x,y,e)
}

function relocate(g,e,x,y){
  if(!relocationSite(g,e,x,y))return '需要一块 4×4 陆地 · 避开矿区、部队和建筑'
  const s=runtime.get(g), start=tile(g,e.x,e.y), to=tile(g,x,y)
  const grid=s.amphibious.slice()
  // Check for a complete route before the base loses its footprint.
  if(e.type==='hq')for(let j=e.y-2;j<e.y+2;j++)grid.fill(0,j*g.size+e.x-2,j*g.size+e.x+2)
  if(start!==to&&findPath(s,start,to,grid)[0]!==to)return '搬迁路线被阻断'
  if(e.type==='hq'){
    const ratio=e.hp/maxHp(g,e)
    e.type='mcv'
    e.packedHQ=true
    stopRepair(e)
    e.turretAngle=e.angle
    e.hp=Math.max(1,Math.floor(maxHp(g,e)*ratio))
    e.unpackLimit=ratio
    updateBase(g)
  }
  assign(s,e,'relocate',{x,y})
  return true
}

// A truck can nudge an idle guard into the reserved footprint on approach.
// Let that squad step aside on a real path. Never commandeer another player,
// a combatant, a stationary fire order, a utility vehicle or a mission asset.
function clearUnpackSite(g,truck,site){
  const s=runtime.get(g)
  let taken
  for(const u of g.entities){
    if(u.owner!==truck.owner||u.order!=='guard'||u.missionProtected||u.missionSite||
      u.moving||!living(u)||u.disabledUntil>g.time||Math.abs(u.x-site.x)>=2.21||Math.abs(u.y-site.y)>=2.21)continue
    const d=DEFS[u.type],order=s.orders.get(u.id)
    if(building(u)||d.flying||d.naval||d.utility||order.target||order.aid||order.cooldown>0)continue
    taken??=new Set(g.entities.map(a=>tile(g,a.x,a.y)))
    const blocked=movementGrid(s,d)
    const dest=nearby(s,u,32,blocked,taken).find(p=>
      (Math.abs(p.x-site.x)>2.21||Math.abs(p.y-site.y)>2.21)&&
      distance2(u,p)<=16&&findPath(s,tile(g,u.x,u.y),tile(g,p.x,p.y),blocked)[0]===tile(g,p.x,p.y))
    if(dest){
      taken.add(tile(g,dest.x,dest.y))
      assign(s,u,'move',dest)
    }
  }
}

function unfold(g,e,site){
  const s=runtime.get(g),ratio=e.hp/maxHp(g,e)
  const hq=defFor(g,e.owner,'hq')
  // No free healing from repeatedly packing and unpacking a damaged base.
  const limit=e.unpackLimit??1
  const restored=e.hp===Math.max(1,Math.floor(maxHp(g,e)*limit))?limit:ratio
  e.type='hq'
  e.hp=Math.max(1,Math.round(hq.hp*restored))
  e.x=site.x;e.y=site.y
  assign(s,e,undefined)
  for(const k of ['packedHQ','unpackLimit','order','goal','turretAngle','moving','routeBlocked'])delete e[k]
  updateBase(g)
  emit(g,'build',e)
}

export function expansionSite(g,e) {
  if (!e || e.type!=='mcv' || !living(e)) return null
  const map=runtime.get(g)?.map ?? terrainMap(g)
  const terrain=map[tile(g,e.x,e.y)]
  if (terrain==='water'||terrain==='bridge') return null
  let best=null,limit=9.01
  for (let y=Math.ceil(e.y-3);y<=e.y+3;y++) for (let x=Math.ceil(e.x-3);x<=e.x+3;x++) {
    const d=sq(e.x-x)+sq(e.y-y)
    if (d>=limit || !footprint(g,e.owner,'hq',x,y,e)) continue
    best={x,y}
    limit=d
  }
  return best
}

export function step(g, dt=.05) {
  if (g.winner!==null || !Number.isFinite(dt) || dt<=0) return
  const s=runtime.get(g)
  if(!s.charts)surveyTeams(g)
  g.time+=dt
  // Preserve each crossed production interval, even on an irregular step.
  const oreTick=Math.floor((g.time+1e-8)/12)
  if (oreTick>s.oreTick) {
    for (let i=s.oreTick;i<oreTick;i++) if (!growOre(g,s)) break
    s.oreTick=oreTick
  }
  while (g.events.length && g.events[0].time<g.time-.6) g.events.shift()
  for (const ai of s.brains) if (!g.eliminated[ai.owner] && g.time>=ai.aiTick) aiThink(g,ai)
  for (let owner=0;owner<g.players.length;owner++) production(g,owner,dt)
  for (const e of g.entities) if (living(e)) act(g,e,dt)
  if(s.hold.size)g.entities=g.entities.filter(e=>!s.hold.has(e.id))
  // Resolve simultaneous shots together so the first seat has no firing advantage.
  for (const shot of s.hits) {
    s.cause=shot.eventId
    impact(g,shot)
  }
  s.cause=undefined
  s.hits.length=0
  if(g.flights.length)flyWings(g,s,dt)
  resolveSupport(g,s)
  if(g.radiation.length)tickRadiation(g)
  if(s.alarms.size)rallyDefenders(g,s)
  // Combine simultaneous impacts and report actual HP removed, excluding overkill.
  for(const [target,{value,cause}] of s.losses)emit(g,'loss',{...target,value},undefined,cause)
  s.losses.clear()
  // Award field repairs only after simultaneous shots and bombardments resolve.
  for (const {source,victim} of s.kills) if (living(source)) creditKill(g,source,victim)
  s.kills.length=0
  if (s.deaths) { removeDead(g); s.deaths=false }
  if (g.winner===null) updateBeacon(g,s,dt)
  s.frame=(s.frame||0)+1
  if (!(s.frame%2)) spaceUnits(g)
  surveyTeams(g)
}

const owns = (g, owner, type) => g.entities.some(e => living(e) && e.type === type && e.owner === owner)
const teamUnits = (g, owner) => g.entities.filter(e => living(e) && e.owner === owner && !building(e))
const MAX_UNITS = 90
const incoming = (g,owner) => g.strikes.reduce((n,s) => n+(s.owner===owner ? airlift(s.kind)?.length||0 : 0),0)
const committed = (g,owner) => population(g,owner) + incoming(g,owner)
  + g.players[owner].unitQueue.length + g.players[owner].vehicleQueue.length + g.players[owner].navyQueue.length

// Only armed ground troops can claim the transmitter. Air support can clear the
// area, but cannot capture it alone. A contested station freezes its benefits.
function updateBeacon(g,s,dt) {
  const b=g.beacon
  if(b.disabled){
    // Normal support accrues even on battlefields without a capturable site.
    for(let i=0;i<g.players.length;i++){
      const p=g.players[i]
      if(!g.eliminated[i]&&p.charge<100)p.charge=recharge(p.charge,dt)
    }
    return
  }
  const previous=b.owner
  let present=0
  for (const e of g.entities) {
    const d=defFor(g,e.owner,e.type)
    if (d.range && !d.flying && !d.utility && !d.naval && !building(e) && distance2(e,b)<=sq(BEACON_RADIUS)) {
      present|=1<<side(e.owner,g)
      if (present & (present-1)) break
    }
  }
  b.contested=!!(present & (present-1))
  if (!b.contested) {
    const challenger=present ? Math.log2(present) : null
    if (challenger===null || challenger===b.owner || challenger!==b.capturing) {
      b.progress=0
      b.capturing=challenger===b.owner ? null : challenger
    }
    if (b.capturing!==null) {
      b.progress+=dt/CAPTURE_SECONDS
      if (b.progress>=1-1e-9) {
        b.owner=b.capturing
        b.capturing=null
        b.progress=0
        s.beaconClock=0
        emit(g,'capture',b)
        for(let i=0;i<g.players.length;i++)recordTurn(g,i,'relay',side(i,g)===b.owner?'我方夺取中继站':'敌方占领中继站',b)
      }
    }
  }
  const team=b.owner
  const active=team!==null && previous===team && !b.contested && b.capturing===null
  // Advance the team clock only once, even with two friendly bases.
  if (active && g.control) {
    const {scores,target}=g.control
    s.heldSeconds??=scores.map(()=>0)
    s.heldSeconds[team]+=dt
    scores[team]=Math.min(target,Math.floor(s.heldSeconds[team]+1e-9))
    if (scores[team]===target) g.winner=team
  }
  if (active) s.beaconClock+=dt
  const payday=active && s.beaconClock>=10-1e-9
  if (payday) s.beaconClock-=10
  for (let i=0;i<g.players.length;i++) {
    if (g.eliminated[i]) continue
    const p=g.players[i], held=active && side(i,g)===team
    p.charge=recharge(p.charge,dt,held)
    if (payday && held) {
      // Dispatches reopen a finite requisition budget. Radio charge remains independent.
      const supply=i===0&&g.mission?.supply
      const grant=supply?Math.min(20,supply.relayLeft):20
      if(supply)supply.relayLeft-=grant
      p.money+=grant
      p.stats.income+=grant
    }
  }
}

// The browser previews the same landing rule from a snapshot without access
// to pathfinding state. Moving vehicles change the preferred slots, not validity.
function landingSites(g,x,y) {
  const radius=SUPPORT.drop.radius, map=runtime.get(g)?.map ?? terrainMap(g)
  const ok=(u,v)=>{
    if (!validPoint(g,u,v) || blocksGround(map[tile(g,u,v)])) return false
    return !g.entities.some(e=>building(e) && Math.max(Math.abs(e.x-u),Math.abs(e.y-v))<DEFS[e.type].size/2)
  }
  if (!ok(x,y)) return []
  const spots=[]
  for (let u=Math.floor(x-radius)+.5;u<=x+radius;u++) {
    for (let v=Math.floor(y-radius)+.5;v<=y+radius;v++) {
      const d=sq(u-x)+sq(v-y)
      if (d>sq(radius) || !ok(u,v) || !g.beacon.disabled&&Math.hypot(u-g.beacon.x,v-g.beacon.y)<1) continue
      const occupied=g.entities.some(e=>!DEFS[e.type].flying && tile(g,u,v)===tile(g,e.x,e.y))
      spots.push({x:u,y:v,score:d+(occupied ? 10 : 0)})
    }
  }
  return spots.sort((a,b)=>a.score-b.score)
}

export function expeditionLiftLock(g,owner,kind){
  const expedition=owner===0&&g.mission?.supply
  if(expedition&&airlift(kind)){
    if(expedition.restricted&&airlift(kind).some(type=>!expedition.allowed.includes(type)))return '完成首令后开放此空投编制'
    if(!expedition.lifts)return '本阶段空投架次已用完 · 可改用弹幕'
  }
  return ''
}

export function activeDropZones(g,owner) {
  const p=g.players[owner]
  if(!g.control||!p)return []
  // v16 saves contain only the most recent drop.
  return (p.dropZones??(p.dropZone?[p.dropZone]:[])).filter(z=>z.until>g.time+1e-6)
}

export function phaseReady(g,owner){
  if(g.superWeapons===false)return '本局已关闭超级武器'
  const p=g.players[owner]
  const lab=g.entities.find(e=>e.type==='phaseLab'&&e.owner===owner&&living(e))
  if(!lab)return '需要'+defFor(g,owner,'phaseLab').name
  if(p.used>p.power)return '缺电，暂停充能与发射'
  if(lab.disabledUntil>g.time)return '装置瘫痪中'
  return p.phaseCharge>=100||phaseFor(g,owner).name+'还需 '+Math.ceil((100-(p.phaseCharge||0))*PHASE_TIME/100)+' 秒'
}

// Both the host and the touch preview use the same tile-centred footprint.
// A building is covered when any occupied cell intersects the field.
function inPhaseArea(e,p){
  const r=building(e)?(3+DEFS[e.type].size)/2:1.5
  return building(e)?Math.abs(e.x-p.x)<r&&Math.abs(e.y-p.y)<r:
    Math.abs(Math.floor(e.x)-Math.floor(p.x))<=1&&Math.abs(Math.floor(e.y)-Math.floor(p.y))<=1
}
export function phasePreview(g,owner,x,y,from=null){
  const chrono=g.factions[owner]==='allies'
  const snap=(a,b)=>({x:Math.floor(a)+.5,y:Math.floor(b)+.5})
  const result={kind:chrono?'chrono':'curtain',x,y,from:null,units:[],losses:[],error:null}
  const fail=msg=>{result.error=msg;return result}
  if(!validPoint(g,x,y)||from&&(!chrono||!validPoint(g,from.x,from.y)))return fail('请选择地图内的位置')
  Object.assign(result,snap(x,y))
  if(from)result.from=snap(from.x,from.y)
  const src=result.from||result
  if(!visible(g,owner,src.x,src.y)||!visible(g,owner,result.x,result.y))return fail('请先侦察目标区域')
  if(from&&src.x===result.x&&src.y===result.y)return fail('请选择另一个落点')
  const {units,losses}=result
  for(const e of g.entities){
    const d=DEFS[e.type]
    if(!living(e)||d.flying||e.order==='embarked'||e.missionProtected||e.missionSite||
       e.ironUntil>g.time||e.phaseUntil>g.time||chrono&&building(e)||
       !inPhaseArea(e,src)||!spottedBy(g,owner,e))continue
    units.push(e)
    if(d.infantry)losses.push(e)
  }
  if(!units.length)return fail(chrono?'源区内没有可传送的地面部队或舰艇':'范围内没有可受影响的目标')
  if(!from)return result
  const map=runtime.get(g)?.map??terrainMap(g)
  for(const u of units){
    const d=DEFS[u.type]
    if(d.infantry)continue
    const a=u.x+(result.x-src.x),b=u.y+(result.y-src.y)
    if(!validPoint(g,a,b))return fail('编队会移出战场，请调整落点')
    if(!visible(g,owner,a,b))return fail('请先侦察落点')
    const t=map[tile(g,a,b)]
    if(!d.amphibious && (d.naval?t!=='water'&&t!=='bridge':t==='water')){
      losses.push(u)
      continue
    }
    if(t!=='water'&&blocksGround(t))return fail('岩石、树林或矿柱挡住落点')
    for(const other of g.entities){
      if(!living(other)||units.includes(other)||DEFS[other.type].flying)continue
      const size=DEFS[other.type].size/2
      const blocked=building(other)?Math.abs(Math.floor(a)+.5-other.x)<size&&Math.abs(Math.floor(b)+.5-other.y)<size:
        sq(other.x-a)+sq(other.y-b)<.36
      if(blocked&&spottedBy(g,owner,other))return fail('落点被占用，请调整位置')
    }
  }
  return result
}
function launchPhase(g,owner,c){
  const ready=phaseReady(g,owner)
  if(ready!==true)return ready
  const chrono=g.factions[owner]==='allies'
  if(chrono?!c.from:c.from!=null)return '请按本国超武的步骤选择目标'
  const field=phasePreview(g,owner,c.x,c.y,c.from)
  if(field.error)return field.error
  const s=runtime.get(g)
  g.players[owner].phaseCharge=0
  const flash=(kind,p)=>emit(g,kind,{owner,x:p.x,y:p.y,type:'phaseLab'})
  if(chrono)flash('chronoOut',field.from)
  flash(chrono?'chronoIn':'curtain',field)
  recordTurn(g,owner,'strike',phaseFor(g,owner).name+' · '+field.units.length+' 个目标',field)
  for(const e of field.units){
    if(field.losses.includes(e)){
      damage(g,owner,e,1e7)
    }else if(chrono){
      e.x+=field.x-field.from.x
      e.y+=field.y-field.from.y
      e.phaseUntil=g.time+1.2
      assign(s,e,e.type==='harvester'?'harvest':'guard')
      if(e.type==='transport'){
        for(const u of g.entities)if(u.boarding===e.id)assign(s,u,'guard')
      }
    }else e.ironUntil=g.time+IRON_TIME
  }
  if(s.deaths){removeDead(g);s.deaths=false}
  surveyTeams(g)
  return true
}

export function canSupport(g,owner,kind,x,y,from=null) {
  if (!g || g.winner!==null || !validOwner(g,owner)) return '对局未开始或已结束'
  if (g.eliminated?.[owner]) return '当前席位已退出作战'
  if (typeof kind!=='string' || !Object.hasOwn(SUPPORT,kind)) return '未知支援类型'
  if (kind==='paradrop' && !allowedSpecial(countryOf(g,owner),'para')) return '仅美国可呼叫伞降'
  const lock=expeditionLiftLock(g,owner,kind)
  if(lock)return lock
  const p=g.players[owner], d=SUPPORT[kind]
  if(kind==='phase'){
    const ready=phaseReady(g,owner)
    return ready===true?phasePreview(g,owner,x,y,from).error||true:ready
  }
  if (kind==='super') {
    if (g.superWeapons===false) return '本局已关闭超级武器'
    const battery=g.entities.find(e=>e.owner===owner && e.type==='superweapon' && living(e))
    if (!battery) return '需要'+defFor(g,owner,'superweapon').name
    if (p.used>p.power) return '缺电，暂停充能与发射'
    if (battery.disabledUntil>g.time) return '雷击导致武器瘫痪，暂时无法发射'
    if (p.superCharge<d.cost) return '超级武器尚未就绪'
    return validPoint(g,x,y) ? true : '请选择地图内的位置'
  }
  if (p.charge<d.cost) return '支援能量不足 · '+supportTip(d,p.charge,supportRate(g.beacon,side(owner,g)))
  if (!validPoint(g,x,y)) return '请选择地图内的位置'
  if (!visible(g,owner,x,y)) return '请选择己方视野内的位置'
  const team=airlift(kind)
  if (team) {
    // Timed control games reward a second landing on the flank. Each
    // commander has their own landing exclusion, not a global ability lock.
    const zone=activeDropZones(g,owner).reverse().find(z=>distance2(z,{x,y})<=sq(DROP_ZONE_RADIUS))
    if(zone){
      return '此处空域恢复中 · '+Math.ceil(zone.until-g.time-1e-6)+' 秒后再投，或移到 8 格外'
    }
    if(kind==='paradrop' && !owns(g,owner,'airfield')) return '需要盟军机场'
    if (committed(g,owner)+team.length>MAX_UNITS) return '空投需要 '+team.length+' 个空余部队名额'
    if (landingSites(g,x,y).length<team.length) return '请在可通行的开阔地空投'
  }
  return true
}

// Both the artillery simulation and flight animation follow this impact schedule.
export function barrageShells({x,y,time,owner}) {
  const shells=[{x,y,time,owner}]
  for (let n=0;n<6;n++) {
    const a=n*Math.PI/3
    shells.push({x:x+Math.cos(a)*2,y:y+Math.sin(a)*2,owner,time:time+.12*(n+1)})
  }
  return shells
}

// Lightning strikes a fixed area. Resample after movement on every wave so
// retreating saves units, and a late arrival never resets the disable timer.
function lightning(g,strike,first) {
  const {radius}=superFor(g,strike.owner)
  const drained=first?new Set():null
  let outage=false
  for (const target of g.entities) {
    if (!living(target) || target.ironUntil>g.time || allied(target.owner,strike.owner,g)) continue
    const distance=Math.sqrt(distance2(target,strike))
    if (distance>radius+1e-9) continue
    const falloff=1-distance/radius
    if(target.type==='power'&&!(target.disabledUntil>g.time))outage=true
    // A surge through several generators is still one discharge per power
    // grid. Later waves can disable latecomers but cannot drain them again.
    if(first&&(target.type==='superweapon'||target.type==='phaseLab'||target.type==='power')&&!drained.has(target.owner)){
      drained.add(target.owner)
      const player=g.players[target.owner]
      player.superCharge=Math.max(0,player.superCharge-35)
      player.phaseCharge=Math.max(0,(player.phaseCharge||0)-35)
    }
    target.disabledUntil=Math.max(target.disabledUntil||0,strike.time+8)
    damage(g,strike.owner,target,first ? 190+610*falloff : 65+160*falloff)
  }
  if(outage)updateBase(g)
}

function resolveSupport(g,s) {
  if(g.time>=s.restorePowerAt)updateBase(g)
  // Countdown markers are public. Damage and airdrop troops are created on
  // arrival only, after this frame's movement so an ordered retreat can work.
  for (let i=g.strikes.length-1;i>=0;i--) {
    const strike=g.strikes[i]
    if (strike.time>g.time+1e-9) continue
    g.strikes.splice(i,1)
    const {kind,owner,x,y}=strike
    if (kind==='super') {
      if (g.superWeapons===false) continue
      const {radius,waves}=superFor(g,owner)
      emit(g,'super',strike)
      for(let i=0;i<g.players.length;i++){
        if(i===owner||g.entities.some(e=>e.owner===i&&living(e)&&distance2(e,strike)<=radius*radius))
          recordTurn(g,i,'strike',(owner===i?'发射':allied(owner,i,g)?'友方':'敌方')+(waves?'闪电风暴':'核弹')+'落点',strike)
      }
      if (waves) {
        lightning(g,strike,true)
        s.storms.push({strike,waves,index:1})
      } else {
        blastTerrain(g,strike,radius,1620,320)
        for (const target of g.entities) {
          if (!living(target)) continue
          const distance=Math.sqrt(distance2(target,strike))
          if (distance>radius+1e-9) continue
          // Peak and edge remain dangerous to both teams at the full 15
          // cells. Structures resist the diffuse outer shock more than units.
          const falloff=Math.max(0,1-distance/radius)
          damage(g,owner,target,320+1300*(building(target)?falloff**4:falloff**3))
        }
      }
    } else if (airlift(kind)) {
      const spots=landingSites(g,x,y),team=airlift(kind)
      if (spots.length<team.length) {
        // Construction may have obstructed the landing zone during the warning.
        const p=g.players[owner]
        p.charge=Math.min(100,p.charge+SUPPORT[kind].cost)
        if(owner===0&&g.mission?.supply)g.mission.supply.lifts++
        emit(g,'dropBlocked',strike)
        continue
      }
      team.forEach((type,n)=>spawn(g,owner,type,spots[n].x,spots[n].y))
      if(g.control)g.players[owner].dropZones=[...activeDropZones(g,owner),{x,y,until:strike.time+35}]
      emit(g,'drop',strike)
    } else s.shells.push(...barrageShells(strike))
  }
  for (let i=s.storms.length-1;i>=0;i--) {
    const storm=s.storms[i], {strike,waves}=storm
    while (storm.index<waves.length && strike.time+waves[storm.index]<=g.time+1e-9) {
      lightning(g,strike,false)
      storm.index++
    }
    if (storm.index===waves.length) s.storms.splice(i,1)
  }
  for (let i=s.shells.length-1;i>=0;i--) {
    const shell=s.shells[i]
    if (shell.time>g.time+1e-9) continue
    s.shells.splice(i,1)
    emit(g,'barrage',shell)
    blastTerrain(g,shell,1.5,165,72)
    for (const target of g.entities) {
      if (allied(target.owner,shell.owner,g) || !living(target) || DEFS[target.type].flying) continue
      const r=Math.sqrt(distance2(target,shell))
      if (r<=1.5) damage(g,shell.owner,target,165-62*r)
    }
  }
}

// One entry per turning point. Keep only owner-visible information so a
// reconnect cannot disclose an unseen enemy's position or power losses.
function recordTurn(g,owner,kind,label,site){
  if(g.mission||!g.players[owner])return
  const log=g.players[owner].highlights??=[]
  const old=log.findIndex(event=>event.kind===kind)
  if(old>=0){
    if(kind==='blackout'||kind==='mining')return
    log.splice(old,1)
  }
  log.push({kind,label,time:g.time,x:site&&Math.floor(site.x),y:site&&Math.floor(site.y)})
}

export function updateBase(g) {
  const N=g.size
  const s = runtime.get(g)
  s.revision++
  s.blocked.set(s.terrain)
  s.naval.set(s.water)
  s.amphibious.set(s.shoreline)
  for (const p of g.players) p.used = p.power = 0
  s.restorePowerAt=Infinity
  for (const e of g.entities) {
    if (!living(e) || !building(e)) continue
    const d = defFor(g,e.owner,e.type), p = g.players[e.owner], r = d.size / 2
    if(e.type==='power'&&e.disabledUntil>g.time)s.restorePowerAt=Math.min(s.restorePowerAt,e.disabledUntil)
    else if (d.power >= 0) p.power += d.power
    else p.used -= d.power
    for (let y=e.y-r; y<e.y+r; y++) for (const grid of [s.blocked,s.naval,s.amphibious]) {
      grid.fill(1,y*N+e.x-r,y*N+e.x+r)
    }
  }
  for(const [owner,p] of g.players.entries()){
    if(p.used>p.power&&g.time>0)recordTurn(g,owner,'blackout','首次缺电 · '+p.used+' / '+p.power,
      g.entities.find(e=>e.owner===owner&&building(e)&&living(e)&&defFor(g,owner,e.type).power<0))
  }
  // Equipment state travels with the entity, including visible enemy sites.
  for (const e of g.entities) {
    if (!['radar','turret','superweapon','phaseLab','flak','bunker','depot','siegeGun','beamTower'].includes(e.type)) continue
    const p=g.players[e.owner]
    e.offline=p.used>p.power
  }
}

function emit(g, kind, e, target, cause) {
  const {type, owner, x, y} = e
  const event = {id: runtime.get(g).event++, kind, type, owner, time: g.time, x, y}
  if (kind==='shot' || kind==='link' || kind==='veteran' || kind==='unloaded') event.source=e.id
  if (kind==='shot' && e.jump) {event.jump=e.jump;event.jumpFrom=e.jumpFrom}
  if (kind==='veteran') event.rank=e.rank
  if (kind==='loss'){
    event.value=e.value
    event.source=e.id
  }
  if (kind==='deposit') {
    event.value=e.cargo+e.gems
    event.gems=e.gems
  }
  if (target) {
    event.tx = target.x
    event.ty = target.y
    event.targetType = target.type
    if(kind==='shot' && target.ironUntil>g.time)event.deflected=true
  }
  // Clients can keep the visible target until the lethal round arrives.
  // Only refer to an event number. This adds no extra target coordinates.
  if(cause!=null)event.cause=cause
  if(kind==='explosion'||kind==='intercept'||kind==='bomb'){
    event.angle=e.angle
    if(kind==='explosion')event.turretAngle=e.turretAngle
  }
  g.events.push(event)
  return event.id
}

export function canProduce(g, owner, type) {
  if (typeof type !== 'string' || !Object.hasOwn(DEFS,type) || type === 'hq') return '无法生产此项目'
  if (!g || g.winner !== null || !validOwner(g,owner)) return '对局未开始或已结束'
  const p = g.players[owner], d = defFor(g,owner,type), isUnit = d.kind === 'unit'
  if ((type==='superweapon'||type==='phaseLab') && g.superWeapons===false) return '本局已关闭超级武器'
  if (d.faction && d.faction!==g.factions[owner]) return '其他阵营的专属装备'
  if (d.country && !allowedSpecial(countryOf(g,owner),type)) return d.country+'专属装备'
  if (isLand(g.seed) && (type==='shipyard'||d.naval)) return g.seed===3?'赤沙盆地没有可用水域':'陆战地图没有可用水域'
  const supply=owner===0 && g.mission?.supply
  if (supply) {
    if (type==='refinery'||type==='harvester') return '战役依靠任务补给，无法采矿'
    if (isUnit && supply.restricted && !supply.allowed.includes(type)) return '完成首令后解锁 · '+supply.rule
  }
  for (const t of [d.producer || 'hq', ...d.requires]) {
    if (supply && t==='refinery') continue
    if (!owns(g,owner,t)) return '需要' + defFor(g,owner,t).name
  }
  if ((type==='superweapon'||type==='phaseLab') && (owns(g,owner,type)||p.defenseQueue.some(a=>a.type===type))) return '每种超级武器限建一座'
  if (p.money < d.cost) return '资金不足'
  if (isUnit && committed(g,owner) >= MAX_UNITS) return '已达部队上限'
  if (p[queueFor(type)+'Queue'].length >= (!isUnit ? 6 : d.infantry ? 12 : 32)) return '生产队列已满'
  return true
}

// Tile navigation. The priority queue stores (octile distance + travel cost, tile)
// as a single number. Search epochs avoid clearing the whole map for each unit.
function findPath(s, from, to, blocked, cuts=null) {
  const N=s.size, area=N*N
  const {cost, prev, seen, closed} = s
  const mark = ++s.search, heap = [from]
  const tx = to%N, ty = (to/N)|0
  const estimate = i => {
    const dx=Math.abs(i%N-tx), dy=Math.abs(((i/N)|0)-ty)
    return 10*Math.max(dx,dy) + 4*Math.min(dx,dy)
  }
  let nearest = from, remaining = estimate(from)
  seen[from] = mark
  cost[from] = 0
  while (heap.length) {
    const i = heap[0] % area, top = heap.pop()
    if (heap.length) {
      let k = 0
      while (2*k+1 < heap.length) {
        let a = 2*k+1
        if (heap[a+1] < heap[a]) a++
        if (heap[a] >= top) break
        heap[k] = heap[a]
        k = a
      }
      heap[k] = top
    }
    if (closed[i] === mark) continue
    closed[i] = mark
    const h = estimate(i)
    if (h < remaining) { nearest = i; remaining = h }
    if (i === to) break
    const x = i%N, y = (i/N)|0
    for (let dy=-1; dy<=1; dy++) for (let dx=-1; dx<=1; dx++) {
      if (x+dx<0 || x+dx>=N || y+dy<0 || y+dy>=N) continue
      const j = i+dx+dy*N
      if (closed[j] === mark || blocked[j] && !cuts?.has(j)) continue
      if (dx && dy && (blocked[i+dx] || blocked[i+dy*N])) continue
      // A simulated cut costs more than any simple walking route.
      const c = cost[i] + (dx && dy ? 14 : 10) + (blocked[j] ? 14*area : 0)
      if (seen[j] === mark && cost[j] <= c) continue
      seen[j] = mark
      cost[j] = c
      prev[j] = i
      const key = (c+estimate(j))*area+j
      let k = heap.length
      while (k && heap[(k-1)>>1] > key) {
        heap[k] = heap[(k-1)>>1]
        k = (k-1)>>1
      }
      heap[k] = key
    }
  }
  // An unreachable order stops on the closest reachable tile.
  const path = []
  while (nearest !== from) {
    path.push(nearest)
    nearest = prev[nearest]
  }
  return path
}

// Sorted goals keep formations compact and keep ground units off blocked cells.
const movementGrid=(s,d)=>d.flying ? null : d.amphibious ? s.amphibious : d.naval ? s.naval : s.blocked

function nearby(s, at, count, blocked=s.blocked, occupied=null) {
  const list = []
  for (let r=0; r<s.size; r++) {
    for (let dx=-r;dx<=r;dx++) for (let dy=-r;dy<=r;dy++) {
      if (Math.max(Math.abs(dx),Math.abs(dy)) !== r) continue
      const x = Math.floor(at.x)+dx, y = Math.floor(at.y)+dy
      if (!validPoint(s,x,y)) continue
      const i = tile(s,x,y)
      if (blocked?.[i] || occupied?.has(i)) continue
      list.push(cell(s,i))
    }
    if (list.length >= count) break
  }
  return list.sort((a,b) => distance2(at,a)-distance2(at,b))
}

function deploy(g, source, type) {
  const s = runtime.get(g), d = DEFS[type], corner=facing(g.corners[source.owner])
  const r = DEFS[source.type].size/2 + .5
  const at = {x:source.x + (corner===1||corner===2?-r:r), y:source.y + (corner===1||corner===3?r:-r)}
  if (!validPoint(g,at.x,at.y)) { at.x = source.x; at.y = source.y }
  const occupied = new Set(g.entities.filter(e => !building(e)).map(e => tile(g,e.x,e.y)))
  const blocked=movementGrid(s,d)
  const spot = d.naval ? launchTile(g,source.x,source.y,occupied)
    : nearby(s,at,1,blocked,occupied)[0] ?? nearby(s,at,1,blocked)[0]
  if (!spot) return false
  const u = spawn(g,source.owner,type,spot.x,spot.y)
  if (source.rally && type !== 'harvester') {
    const destination=nearby(s,source.rally,1,blocked)[0]
    if (destination) assign(s,u,'move',destination)
  }
  g.players[source.owner].stats.trained++
  emit(g,'ready',u)
  return true
}

function assign(s, e, order, goal, target) {
  if(e.routeBlocked)delete e.routeBlocked
  if(e.mineBlocked)delete e.mineBlocked
  if(e.route)delete e.route
  if(e.following)delete e.following
  if(e.unloadBlocked)delete e.unloadBlocked
  const {cooldown,salvo} = s.orders.get(e.id)
  if(e.boarding)delete e.boarding
  e.order = order
  e.goal = goal ? {x:goal.x, y:goal.y} : undefined
  e.moving = false
  s.orders.set(e.id, {cooldown, salvo, home:{x:e.x,y:e.y}, target})
}

function advancePoint(s,e){
  const [next,...rest]=e.route||[]
  if(!next)return assign(s,e,'guard')
  assign(s,e,'move',next)
  if(rest.length)e.route=rest
}

// Embarked troops are absent from the battlefield and all targeting indexes.
// Keep their identities, health, rank and weapon cooldown until they disembark.
export function seats(type) {
  const d=DEFS[type]
  return d?.infantry ? 1 : d?.producer==='factory'&&!d.utility ? 3 : 0
}
export const occupiedSeats=ship=>ship.cargoTypes?.reduce((n,t)=>n+seats(t),0)||0
export const population=(g,owner)=>teamUnits(g,owner).reduce((n,e)=>n+1+(e.cargoIds?.length||0),0)

export function boardingParty(g,ship,units) {
  if(ship?.type!=='transport')return []
  const waiting=g.entities.filter(u=>u.boarding===ship.id && u.order==='board' && living(u))
  let free=DEFS.transport.capacity-occupiedSeats(ship)-waiting.reduce((n,u)=>n+seats(u.type),0)
  const accepted=[]
  for(const u of units){
    const cost=seats(u.type)
    if(!cost||cost>free||u.owner!==ship.owner||!living(u)||waiting.includes(u))continue
    free-=cost
    accepted.push(u)
  }
  return accepted
}

// One click summons the ferry to the unit group's bank. No remote boarding.
function loadShip(g,s,ship,units) {
  if(!units.length||!ship||ship.type!=='transport'||!living(ship)||ship.owner!==units[0].owner)return '请选择己方运输船'
  const party=boardingParty(g,ship,units)
  if(!party.length)return units.some(u=>seats(u.type))?'舱位已满或不足，步兵占 1 格，战车占 3 格':'请选择步兵或战车登船'
  let dock=ship.order==='loading'&&ship.goal
  if(!dock){
    const lead=party.reduce((a,b)=>distance2(ship,a)<distance2(ship,b)?a:b)
    dock=cell(s,tile(s,lead.x,lead.y))
    assign(s,ship,'loading',dock)
    s.orders.get(ship.id).deadline=g.time+65
  }
  for(const u of party){
    assign(s,u,'board',dock,ship.id)
    u.boarding=ship.id
  }
  return true
}

// Both the targeting preview and the server check the real landing terrain.
// A building put on this tile while underway will stop the landing safely.
export function landingPoint(g,x,y){
  if(!validPoint(g,x,y))return null
  const i=tile(g,x,y),terrain=(runtime.get(g)?.map??terrainMap(g))[i]
  if(blocksGround(terrain)||terrain==='bridge')return null
  const p=cell(g,i)
  if(g.entities.some(e=>building(e)&&living(e)&&Math.max(Math.abs(e.x-p.x),Math.abs(e.y-p.y))<DEFS[e.type].size/2))return null
  return p
}
function landShip(g,s,ship,x,y){
  if(!ship?.cargoIds?.length)return '运输船还没有载员'
  const p=landingPoint(g,x,y)
  if(!p)return '请在岸上选择空地，避开桥梁和障碍'
  const start=tile(g,ship.x,ship.y), end=tile(g,x,y)
  if(start!==end&&findPath(s,start,end,s.amphibious)[0]!==end)return '运输船无法抵达这里'
  assign(s,ship,'unload',p)
  return true
}
function disembark(g,s,ship) {
  const used=new Set(g.entities.filter(u=>!DEFS[u.type].flying).map(u=>tile(s,u.x,u.y)))
  // Flood only the connected beach. Never place cargo through water or walls.
  const origin=tile(s,ship.x,ship.y), open=[origin], seen=new Set(open)
  for(let i=0;i<open.length&&ship.cargoIds.length;i++){
    const a=open[i],p=cell(s,a)
    if(!used.has(a)&&s.map[a]!=='bridge'){
      const id=ship.cargoIds.shift(),unit=s.hold.get(id)
      ship.cargoTypes.shift()
      s.hold.delete(id)
      unit.x=p.x;unit.y=p.y
      unit.landedAt=g.time
      s.entities.set(id,unit)
      g.entities.push(unit)
      assign(s,unit,'guard')
      emit(g,'landed',unit)
    }
    for(const b of [a-1,a+1,a-s.size,a+s.size]){
      if(b<0||b>=s.map.length||Math.abs(b%s.size-a%s.size)>1||seen.has(b)||s.blocked[b]||s.map[b]==='bridge'||distance2(ship,cell(s,b))>18)continue
      seen.add(b);open.push(b)
    }
  }
  assign(s,ship,'guard')
  emit(g,ship.cargoIds.length?'crowded':'unloaded',ship)
}
function ferryOrders(g,s,e,o,dt){
  if(e.order==='board'){
    const ship=s.entities.get(o.target)
    if(!ship||ship.order!=='loading'||!living(ship))return assign(s,e,'guard')
    if(distance2(ship,e)<=4.84){
      if(occupiedSeats(ship)+seats(e.type)>DEFS.transport.capacity)return assign(s,e,'guard')
      ship.cargoIds.push(e.id)
      ship.cargoTypes.push(e.type)
      assign(s,e,'embarked')
      s.entities.delete(e.id)
      s.hold.set(e.id,e)
      return
    }
    if(distance2(e,e.goal)>1.3)navigate(g,e,o,e.goal,dt)
  }else if(e.order==='loading'){
    if(g.time>o.deadline||!g.entities.some(u=>u.boarding===e.id&&u.order==='board'&&living(u))){
      assign(s,e,'guard')
      if(e.cargoIds.length)emit(g,'loaded',e)
      return
    }
    if(distance2(e,e.goal)>.25)navigate(g,e,o,e.goal,dt)
  }else{
    const dest=e.goal
    if(!landingPoint(g,dest.x,dest.y)){
      emit(g,'crowded',e)
      return assign(s,e,'guard')
    }
    if(tile(s,e.x,e.y)===tile(s,dest.x,dest.y))return disembark(g,s,e)
    if(navigate(g,e,o,dest,dt)&&tile(s,e.x,e.y)!==tile(s,dest.x,dest.y)){
      emit(g,'crowded',e)
      return assign(s,e,'guard')
    }
  }
  const enemy=acquire(g,e,o,true)
  if(enemy)attack(g,e,o,enemy,dt)
}


// A surfaced submarine is visible under normal fog rules. Submerged contacts
// require an allied sonar source. Keep UI, AI, manual attacks and LAN identical.
function detected(g,owner,e){
  if(e.type!=='submarine'||e.revealedUntil>g.time)return true
  return g.entities.some(a=>{
    if(!allied(a.owner,owner,g)||!living(a)||a.disabledUntil>g.time)return false
    const range=a.type==='destroyer'?14:a.type==='submarine'?10:a.type==='heli'?8:a.type==='shipyard'?7:2.5
    return distance2(a,e)<=sq(range)
  })
}
export const spottedBy=(g,owner,e)=>allied(owner,e.owner,g)||(visible(g,owner,e.x,e.y)&&detected(g,owner,e))
function torpedoLine(g,a,b){
  const s=runtime.get(g),map=s?null:terrainMap(g)
  const n=Math.max(1,Math.ceil(Math.sqrt(distance2(a,b))*2))
  for(let i=1;i<=n;i++){
    const x=a.x+(b.x-a.x)*i/n,y=a.y+(b.y-a.y)*i/n
    if(b.type==='shipyard'&&Math.max(Math.abs(x-b.x),Math.abs(y-b.y))<1.51)break
    const k=tile(g,x,y)
    if(s?s.water[k]:map[k]!=='water'&&map[k]!=='bridge')return false
  }
  return true
}
function launchWing(g,s,e,target){
  const d=defFor(g,e.owner,e.type)
  for(let i=0;i<d.wing;i++){
    const flight={id:s.next++,type:'fighter',owner:e.owner,x:e.x,y:e.y,angle:e.turretAngle,
      start:g.time+i*.21,slot:i,carrier:e.id,target:target.id,hp:83,returning:false}
    if(target.key!=null)flight.ground={x:target.x,y:target.y}
    g.flights.push(flight)
  }
  emit(g,'sortie',e)
}
// Each aircraft can deliver one bomb. Anti-air weapons spend their actual
// firing cooldown, so an escort can saturate a defended approach.
function flyWings(g,s,dt){
  for(const f of g.flights){
    if(f.start>g.time)continue
    const base=s.entities.get(f.carrier)
    if(!base||!living(base)){f.hp=0;continue}
    const enemy=f.ground?terrainTarget(g,f.ground.x,f.ground.y):s.entities.get(f.target)
    if(!enemy||!living(enemy)||enemy.order==='embarked'||(!f.ground&&!spottedBy(g,f.owner,enemy)))f.returning=true
    const dest=f.returning?base:enemy
    const range=Math.sqrt(distance2(f,dest))
    const spread=(f.slot-(defFor(g,base.owner,'carrier').wing-1)/2)*Math.min(.42,range*.12)
    const angle=Math.atan2(dest.y-f.y,dest.x-f.x)
    f.angle=angle+spread*.35
    const v=Math.min(range,dt*10.5)
    f.x+=v*Math.cos(f.angle);f.y+=v*Math.sin(f.angle)
    for(const a of g.entities){
      if(!living(a)||allied(a.owner,f.owner,g)||a.offline||a.disabledUntil>g.time)continue
      const d=defFor(g,a.owner,a.type)
      if(!d.antiAir||distance2(a,f)>sq(weaponRange(g,a)))continue
      const weapon=s.orders.get(a.id)
      if(weapon.cooldown>1e-6)continue
      a.turretAngle=Math.atan2(f.y-a.y,f.x-a.x)
      weapon.cooldown=d.interval/(d.burst||1)
      f.hp-=d.damage*rankFactor(a)*(d.vsAir||1)
      const shotId=emit(g,'shot',a,f)
      if(f.hp<=0){emit(g,'intercept',f,undefined,shotId);break}
    }
    if(f.hp<=0||range>1.05)continue
    if(f.returning){f.hp=0;continue}
    const shot={e:base,target:enemy,x:enemy.x,y:enemy.y}
    s.cause=emit(g,'bomb',{...enemy,owner:f.owner,type:'carrier',angle:f.angle})
    impact(g,shot)
    s.cause=undefined
    f.returning=true
  }
  g.flights=g.flights.filter(f=>f.hp>0)
}


export function acceptsTarget(e,target,g) {
  const d=DEFS[e?.type],t=DEFS[target?.type]
  if (!d || !t || (target.type==='wall'&&d.infantry)) return false
  if (e.type==='submarine') {
    if(!t.naval&&target.type!=='shipyard')return false
    if(!g)return true
    // A distant ship can be approached around an island. Check that the
    // endpoint is wet now, then require the full line in firing range.
    const from=distance2(e,target)>sq(rangeTo(g,e,target))?target:e
    return torpedoLine(g,from,target)
  }
  return d.range>0 && (t.flying ? !!d.antiAir : !d.airOnly)
}

function issueOrders(g,owner,c,units) {
  const s=runtime.get(g), {kind,x,y}=c
  const hasPoint = validPoint(g,x,y)
  if (kind==='demolish') {
    const target=hasPoint&&terrainTarget(g,x,y)
    if (!target?.hp) return '请指定完好的桥面或树林'
    const guns=units.filter(e=>{
      const d=defFor(g,owner,e.type)
      return d.range && !d.airOnly && (!d.torpedoes || target.type==='bridge') &&
        (!building(e) || distance2(e,nearestSection(g,target,e))<=sq(d.range))
    })
    if (!guns.length) return '所选部队无法攻击该地形'
    for(const e of guns)assign(s,e,kind,nearestSection(g,target,e))
    return true
  }
  if (kind==='engineer') {
    const site=c.target!=null ? s.entities.get(c.target) : hasPoint&&terrainTarget(g,x,y)
    if (!site) return '请选择受损的己方建筑、友军建筑或桥梁'
    if (c.target!=null) {
      if (!living(site)||!building(site)||!allied(site.owner,owner,g))return '只能抢修己方或友军建筑'
      if (site.hp>=defFor(g,site.owner,site.type).hp)return '建筑完好'
    } else if (site.type!=='bridge'||site.hp>=site.maxHp)return '请选择受损或炸断的桥梁'
    const workers=units.filter(e=>e.type==='engineer').sort((a,b)=>distance2(a,site)-distance2(b,site))
    if(!workers.length)return '请选择工程师'
    for(const e of workers){
      const goal=repairSite(s,e,site,DEFS[site.type]?.size)
      if(!goal)continue
      assign(s,e,kind,site,site.id)
      Object.assign(s.orders.get(e.id),{repairGoal:goal,repairRevision:s.revision})
      return true
    }
    return '工程师无法抵达，请从另一侧接近'
  }
  if(kind==='primary'){
    const site=units[0]
    if(c.ids.length!==1||!producerTypes.includes(site.type))return '请选择一座己方生产建筑'
    if(site.disabledUntil>g.time)return '建筑瘫痪中，请等待恢复'
    const primary=g.players[owner].primary??={}
    primary[site.type]=site.id
    return true
  }
  if (kind === 'repair') {
    if(c.active!==undefined&&typeof c.active!=='boolean')return '维修指令无效'
    let changed=false,reason='请点受损的己方或队友建筑'
    for(const site of units){
      const problem=repairProblem(g,owner,site)
      if(problem){reason=problem;continue}
      // Duplicate taps in the same LAN frame must never invert an order.
      const active=c.active??!site.repairing
      if(!active)stopRepair(site)
      else if(!site.repairing){
        site.repairing=true
        site.repairBy=owner
      }
      changed=true
    }
    return changed||reason
  }
  if (kind === 'sell' || kind === 'rally') {
    const sites = units.filter(building)
    if (!sites.length) return '请先选择己方建筑'
    if (kind === 'rally' && !hasPoint) return '请选择集结点'
    if (kind==='sell') {
      const site=sites.find(e=>e.missionSite)
      if (site) return site.missionSite+'是任务设施，不能出售'
    }
    let changed = false
    for (const e of sites) {
      const d=defFor(g,e.owner,e.type)
      if (kind === 'sell') {
        if (e.type === 'hq') continue
        // Loaned campaign installations may be demolished, never cashed out.
        if (!e.fieldIssued) g.players[owner].money += Math.floor(.5 * d.cost * e.hp / d.hp)
        e.hp=0
        emit(g,'sell',e)
      } else {
        if (!producerTypes.includes(e.type)) continue
        e.rally={x,y}
      }
      changed = true
    }
    if (kind === 'sell') removeDead(g)
    if (changed) return true
    return {sell:'指挥中心无法出售', rally:'请选择生产部队的建筑'}[kind]
  }
  const mobile=units.filter(e => !building(e))
  if(kind==='load')return loadShip(g,s,s.entities.get(c.target),mobile)
  if(kind==='unload')return landShip(g,s,mobile.find(e=>e.type==='transport'),x,y)
  if (kind === 'attack' || kind === 'forceAttack') {
    const target=s.entities.get(c.target)
    if (!target || !living(target) || !spottedBy(g,owner,target)) return '目标不在视野内'
    if (kind==='forceAttack') {
      if (!allied(target.owner,owner,g)) return '请选择己方或队友目标'
    } else if (allied(target.owner,owner,g)) return '不能攻击己方或友军目标'
    const attackers=units.filter(e => e!==target && acceptsTarget(e,target,g) &&
      (!building(e) || distance2(e,target)<=sq(rangeTo(g,e,target))))
    if (!attackers.length) return target.type==='wall'&&units.some(e=>DEFS[e.type].infantry)
      ? '步兵无法攻击围墙 · 请调动坦克或火炮' : '所选部队无法攻击该目标'
    for (const e of attackers) assign(s,e,'attack',target,target.id)
    return true
  }
  if (kind === 'stop' || kind === 'guard') {
    const armed=units.filter(e=>!building(e)||DEFS[e.type].range)
    if(!armed.length)return '请选择部队或防御建筑'
    for (const e of armed) assign(s,e,kind)
    return true
  }
  if (!mobile.length) return '请先选择己方部队'
  if(kind==='skipPoint'){
    for(const e of mobile)if(e.routeBlocked)advancePoint(s,e)
    return true
  }
  if(kind==='undoPoint'){
    for(const e of mobile){
      if(e.route?.length)e.route.pop()
      else if(['move','escort'].includes(e.order))assign(s,e,'guard')
    }
    return true
  }
  if(kind==='escort'){
    const lead=s.entities.get(c.target)
    if(!lead||!living(lead)||building(lead)||!allied(lead.owner,owner,g))
      return '请选择要跟随的友方单位'
    const followers=mobile.filter(e=>e!==lead)
    if(!followers.length)return '不能跟随自身'
    const seen=new Set(followers.map(e=>e.id))
    for(let u=lead;u;u=s.entities.get(u.following)){
      if(seen.has(u.id))return '不能相互跟随'
      seen.add(u.id)
    }
    for(const e of followers){
      assign(s,e,'escort',lead)
      e.following=lead.id
    }
    return true
  }
  if (!hasPoint) return '请选择地图内的位置'
  if (kind === 'harvest') {
    const trucks = mobile.filter(e=>e.type==='harvester')
    if (!trucks.length) return '请先选择采矿车'
    const depot = g.entities.find(e=>e.owner===owner && e.type==='refinery' &&
      Math.max(Math.abs(x-e.x),Math.abs(y-e.y))<=1.5)
    const ore = g.ores.filter(o=>knownOre(g,s,owner,o)).sort((a,b)=>distance2(c,a)-distance2(c,b))[0]
    if (!ore && !trucks.some(e=>e.cargo)) return '矿石已采尽'
    for (const e of trucks) {
      assign(s,e,kind,ore)
      const o=s.orders.get(e.id)
      o.ore=ore
      if (depot && e.cargo>0) {
        o.returning=true
        o.depot=depot
      }
    }
    return true
  }
  if (!['move','attackMove','patrol'].includes(kind)) return '未知指令'
  if(c.append && kind==='move' && mobile.some(e=>e.route?.length>=11))return '路线最多 12 个点'
  for (const blocked of [s.blocked,s.amphibious,s.naval,null]) {
    const group = mobile.filter(e=>movementGrid(s,DEFS[e.type])===blocked)
    if (!group.length) continue
    let goals = nearby(s,c,group.length,blocked)
    if(blocked===s.naval&&group.length>1){
      // Give each hull its own berth, with the lead vessels closest to the click.
      const formation=[]
      for(const p of nearby(s,c,group.length*10,blocked)){
        if(formation.every(a=>distance2(a,p)>=5))formation.push(p)
        if(formation.length>=group.length)break
      }
      if(formation.length===group.length)goals=formation
    }
    for (const goal of goals) {
      let nearest=0
      for (let i=1;i<group.length;i++) {
        if (distance2(group[i],goal)<distance2(group[nearest],goal)) nearest=i
      }
      const [e]=group.splice(nearest,1)
      if(c.append && kind==='move' && e.goal && (e.order==='move'||e.order==='attackMove')){
        (e.route??=[]).push({x:goal.x,y:goal.y})
      }else assign(s,e,kind,goal)
      if (!group.length) break
    }
  }
  return true
}

export function command(g, owner, c) {
  if (g.winner!==null) return '对局已结束'
  if (!validOwner(g,owner) || !c || typeof c.kind!=='string') return '无效指令'
  if (g.eliminated[owner]) return '当前席位已退出作战'
  const s=runtime.get(g), p=g.players[owner]
  const {kind,type,x,y}=c
  if (Object.hasOwn(SUPPORT,kind)) {
    if(kind==='phase')return launchPhase(g,owner,c)
    const why=canSupport(g,owner,kind,x,y)
    if (why!==true) return why
    if (kind==='super') p.superCharge=0
    else p.charge-=SUPPORT[kind].cost
    if(owner===0&&g.mission?.supply&&airlift(kind))g.mission.supply.lifts--
    g.strikes.push({id:s.event++,kind,owner,x,y,time:g.time+SUPPORT[kind].delay})
    return true
  }
  if (kind==='surrender') {
    if (g.mode==='custom') {
      for (const e of g.entities) if (e.owner===owner) e.hp=0
      removeDead(g)
    } else g.winner=1-side(owner,g)
    return true
  }
  if (kind==='build' || kind==='train') {
    const why = canProduce(g,owner,type)
    if (why!==true) return why
    const d=defFor(g,owner,type), isUnit = kind==='train'
    if (isUnit !== (d.kind==='unit')) return '生产类别错误'
    p.money -= d.cost
    const queue = p[queueFor(type)+'Queue']
    queue.push({id:++s.jobs[owner],type,progress:0})
    return true
  }
  if (kind==='cancel') {
    const queue = ['build','defense','unit','vehicle','navy'].includes(c.queue) ? p[c.queue+'Queue'] : null
    if (!queue || !Number.isSafeInteger(c.index) || c.index<0 || c.index>=32) return '项目不在队列中'
    // Training may finish while a cancel order is in transit. With the new
    // per-order ticket, never refund an adjacent or identically named unit.
    const index=c.itemId===undefined?c.index:queue.findIndex(item=>item.id===c.itemId)
    if (!queue[index]) return '项目不在队列中'
    p.money += defFor(g,owner,queue.splice(index,1)[0].type).cost
    return true
  }
  if (kind==='place') {
    if(c.queue!=null&&!['build','defense'].includes(c.queue))return '建造队列无效'
    const queue=c.queue==='defense'||(!c.queue&&p.buildQueue[0]?.progress!==1&&p.defenseQueue[0]?.progress===1)?p.defenseQueue:p.buildQueue
    const item = queue[0]
    if (!item || item.progress < 1) return '建筑尚未完成'
    if (!canPlace(g,owner,item.type,x,y)) return item.type==='shipyard' ? '在己方或队友建筑附近选有出海口的水域，避开桥梁' : '在己方或队友建筑附近的空地部署'
    if (!owns(g,owner,'hq')) return '指挥中心已损毁'
    const walls=item.type==='wall'&&wallPlan(g,owner,x,y,c.single===true)
    if(walls&&c.wallLinks!=null&&c.wallLinks!==walls.key)return '连墙范围有变，请重新部署'
    if(walls&&p.money<walls.cost)return '连墙资金不足 · 还差 $'+Math.ceil(walls.cost-p.money)+'，可切到单段'
    queue.shift()
    const e = spawn(g,owner,item.type,x,y)
    if(walls){
      p.money-=walls.cost
      for(const cell of walls.extra)spawn(g,owner,'wall',cell.x,cell.y)
      p.stats.built+=walls.extra.length
    }
    updateBase(g)
    p.stats.built++
    emit(g,'build',e)
    if (item.type==='refinery' && committed(g,owner)<MAX_UNITS) deploy(g,e,'harvester')
    return true
  }
  if (!Array.isArray(c.ids) || !c.ids.length || c.ids.length>512) return '请选择单位'
  const units = [...new Set(c.ids)].map(id=>s.entities.get(id)).filter(e=>e && living(e) && (e.owner===owner||kind==='repair'&&allied(e.owner,owner,g)))
  if (!units.length) return '请选择己方单位'
  if(kind==='relocate'){
    if(units.length!==1)return '请选择一座主基地'
    return relocate(g,units[0],x,y)
  }
  if (kind==='expand') {
    const vehicle=units.find(e=>e.type==='mcv')
    if (!vehicle) return '请先选择一辆基地车'
    if(vehicle.phaseUntil>g.time)return '传送稳定中，稍后展开'
    if (vehicle.missionProtected) return (vehicle.missionLabel||'任务车')+'需要护送，不能展开'
    const site=expansionSite(g,vehicle)
    if (!site) return '开到陆地，附近需要 4×4 空地'
    if(vehicle.packedHQ){unfold(g,vehicle,site);return true}
    // Retire the vehicle without registering a casualty or checking for a
    // temporary defeat when the original headquarters has been destroyed.
    g.entities.splice(g.entities.indexOf(vehicle),1)
    s.entities.delete(vehicle.id)
    s.orders.delete(vehicle.id)
    const hq=spawn(g,owner,'hq',site.x,site.y)
    hq.hp=Math.ceil(hq.hp*vehicle.hp/maxHp(g,vehicle))
    if(vehicle.ironUntil>g.time)hq.ironUntil=vehicle.ironUntil
    updateBase(g)
    p.stats.built++
    emit(g,'build',hq)
    return true
  }
  return issueOrders(g,owner,c,units)
}

// Mark the casualties before pruning so a simultaneous knockout remains a
// draw. Team games eliminate a base independently of the other teammates.
function stillFighting(units) {
  return units.some(e=>e.packedHQ || building(e) && queueFor(e.type)==='build')
}

function removeDead(g) {
  const s=runtime.get(g)
  const remaining=new Set()
  if (g.mode==='custom' || g.mode==='coop') {
    for (let i=0;i<g.players.length;i++) {
      if (g.eliminated[i]) continue
      const army=g.entities.filter(e=>e.owner===i && living(e))
      if (stillFighting(army)) remaining.add(side(i,g))
      else {
        g.eliminated[i]=true
        for (const e of army) e.hp=0
        g.strikes=g.strikes.filter(s=>s.owner!==i)
        g.flights=g.flights.filter(f=>f.owner!==i)
        s.shells=s.shells.filter(shell=>shell.owner!==i)
      }
    }
    if (g.beacon.owner!==null && !remaining.has(g.beacon.owner)) {
      g.beacon.owner=null
      s.beaconClock=0
    }
  } else {
    for (const team of [0,1]) {
      if (stillFighting(g.entities.filter(e=>side(e.owner,g)===team && living(e)))) remaining.add(team)
    }
  }
  if (remaining.size<2) g.winner=remaining.size ? remaining.values().next().value : -1
  let anyStructure=false
  g.entities=g.entities.filter(e=>{
    if (living(e)) return true
    for(const id of e.cargoIds||[]){
      s.hold.delete(id)
      s.orders.delete(id)
      g.players[e.owner].stats.lost++
    }
    if(e.type==='wall')s.walls?.delete(e)
    s.entities.delete(e.id)
    s.orders.delete(e.id)
    if (building(e)) {
      anyStructure=true
      const primary=g.players[e.owner].primary
      if(primary?.[e.type]===e.id)delete primary[e.type]
    }
    return false
  })
  if (anyStructure) {
    updateBase(g)
    for (let owner=0;owner<g.players.length;owner++) {
      const p=g.players[owner]
      if (!owns(g,owner,'superweapon')) p.superCharge=0
      if (!owns(g,owner,'phaseLab')) p.phaseCharge=0
      // Immediately free up the queue whenever its last production site is lost.
      for (const queue of [p.unitQueue,p.vehicleQueue,p.navyQueue,p.buildQueue,p.defenseQueue]) {
        for (let i=queue.length-1;i>=0;i--) {
          const d=defFor(g,owner,queue[i].type)
          if (owns(g,owner,d.producer||'hq')||!d.producer&&g.entities.some(u=>u.owner===owner&&u.packedHQ)) continue
          p.money+=d.cost
          queue.splice(i,1)
        }
      }
    }
  }
}

function production(g, owner, dt) {
  const p=g.players[owner]
  for (const queue of [p.buildQueue,p.defenseQueue,p.unitQueue,p.vehicleQueue,p.navyQueue]) {
    const item=queue[0]
    if (!item) continue
    const d=defFor(g,owner,item.type)
    if(d.kind==='building'&&!owns(g,owner,'hq'))continue
    const increment=dt*productionRate(g,owner,item.type)/d.time
    item.progress = Math.min(1,item.progress+increment)
    if (item.progress < 1-1e-9) continue
    item.progress=1
    if (d.kind==='building' || population(g,owner)+incoming(g,owner)>=MAX_UNITS) continue
    const site=productionSite(g,owner,d.producer)
    if(!site)continue
    // A blocked berth should not prevent ships launching from another yard.
    if(deploy(g,site,item.type)||g.entities.some(e=>e!==site&&e.owner===owner&&
      e.type===d.producer&&living(e)&&!(e.disabledUntil>g.time)&&deploy(g,e,item.type)))queue.shift()
  }
}

export function repairProblem(g,owner,site) {
  if(!site||!living(site)||!building(site)||!allied(site.owner,owner,g))return '请点受损的己方或队友建筑'
  if(site.hp>=maxHp(g,site))return '建筑完好'
  // The owner can always stop repairs. A third seat cannot interrupt or
  // redirect payments, even if that seat shares the same team.
  if(site.repairing&&site.owner!==owner&&site.repairBy!==owner)return '队友正在维修'
  return ''
}
function stopRepair(e){
  e.repairing=false
  delete e.repairBy
}
export function repairCost(g,e) {
  const d=defFor(g,e.owner,e.type)
  const restored=Math.min(Math.max(0,maxHp(g,e)-e.hp),16)
  return Math.ceil((d.cost||2000)*.45*restored/d.hp)
}
function repair(g,e,order,dt) {
  const payer=e.repairBy??e.owner
  if(g.eliminated[payer]||!allied(e.owner,payer,g)||e.hp>=maxHp(g,e))return stopRepair(e)
  const p=g.players[payer]
  order.repairTime=(order.repairTime||0)-dt
  if (order.repairTime>0) return
  order.repairTime=.4
  const cost=repairCost(g,e)
  if (cost<=p.money) {
    p.money-=cost
    const full=maxHp(g,e)
    e.hp=Math.min(e.hp+16,full)
    if (e.hp>=full) stopRepair(e)
  }
}

// A failed search visits an entire connected region. A column pressing
// the same closed perimeter can reuse that proof until the map changes,
// routing to the closest reachable tile instead of repeating a map flood.
function columnPath(s,from,to){
  const region=s.frontier
  if(region?.revision===s.revision&&region.open[from]&&!region.open[to]){
    const N=s.size,tx=to%N,ty=Math.floor(to/N)
    const fx=from%N,fy=Math.floor(from/N)
    let nearest=from,best=Infinity,tie=Infinity
    for(const i of region.edge){
      const x=i%N,y=Math.floor(i/N),dx=Math.abs(tx-x),dy=Math.abs(ty-y)
      const d=10*Math.max(dx,dy)+4*Math.min(dx,dy)
      // An equal approach on the far side must not turn a column around.
      if(d<best||d===best&&sq(x-fx)+sq(y-fy)<tie){
        best=d;tie=sq(x-fx)+sq(y-fy);nearest=i
      }
    }
    return findPath(s,from,nearest,s.blocked)
  }
  const path=findPath(s,from,to,s.blocked)
  if(from!==to && path[0]!==to && !s.blocked[from]){
    const open=new Uint8Array(s.closed.length),edge=[]
    for(let i=0;i<open.length;i++)if(s.closed[i]===s.search){
      open[i]=1
      if(s.blocked[i-1]||s.blocked[i+1]||s.blocked[i-s.size]||s.blocked[i+s.size])edge.push(i)
    }
    s.frontier={revision:s.revision,open,edge}
  }
  return path
}

// Route to a specific open point. Pursuit and mining may retarget while moving.
function navigate(g,e,o,dest,dt) {
  const s=runtime.get(g), d=defFor(g,e.owner,e.type)
  const at=tile(g,e.x,e.y), to=tile(g,dest.x,dest.y)
  const blocked=movementGrid(s,d)
  if (blocked && (o.to!==to || o.revision!==s.revision)) {
    const column=s.walls?.size&&g.bots[e.owner]&&blocked===s.blocked&&!d.utility&&
      (e.order==='attackMove'||e.order==='attack'||e.order==='move')
    o.path = column?columnPath(s,at,to):findPath(s,at,to,blocked)
    o.to = to
    o.revision = s.revision
  }
  if (o.path?.length>1 && o.path.at(-1)===at && distance2(e,cell(g,at))<.19) o.path.pop()
  const i = o.path?.at(-1)
  if (!d.flying && i===undefined && at!==to) return true
  const point = i===undefined ? dest : cell(g,i)
  const dx=point.x-e.x, dy=point.y-e.y, len=Math.hypot(dx,dy)
  const t=s.map[at]
  const speed=d.speed*rankFactor(e)*(d.flying ? 1 : (t==='road'||t==='bridge') ? 1.1 : t==='forest' ? .85 : 1)
  if (len>.01) {
    e.moving=true
    e.angle=Math.atan2(dy,dx)
    e.turretAngle=e.angle
  }
  const fraction=len>0 ? Math.min(1,speed*dt/len) : 1
  const nx=e.x+dx*fraction, ny=e.y+dy*fraction
  // A neighbour can push us off our original route in a crowded passage.
  // Replan before cutting a corner or stepping onto an invalid tile.
  if (blocked && (blocked[tile(g,nx,ny)] || blocked[tile(g,nx,e.y)] || blocked[tile(g,e.x,ny)])) {
    o.to=undefined
    e.moving=false
    return false
  }
  e.x=nx
  e.y=ny
  if (fraction===1) {
    if (i!==undefined) o.path.pop()
    return !o.path?.length && (at!==to || distance2(e,dest)<.001)
  }
  return false
}

function approach(g,e,o,target,dt) {
  const s=runtime.get(g), blocked=movementGrid(s,DEFS[e.type])
  if (!blocked || !blocked[tile(g,target.x,target.y)]) return navigate(g,e,o,target,dt)
  const key=tile(g,target.x,target.y)
  if (o.approachId!==target.id || o.approachCell!==key || o.revision!==s.revision || !o.dock) {
    const r=DEFS[target.type].size/2+.5
    let dock
    for (let x=target.x-r;x<=target.x+r;x++) for (let y=target.y-r;y<=target.y+r;y++) {
      if (!validPoint(g,x,y) || blocked[tile(g,x,y)]) continue
      const spot={x,y}
      if (!dock || distance2(e,spot)<distance2(e,dock)) dock=spot
    }
    o.dock=dock ?? nearby(s,target,1,blocked)[0]
    o.approachId=target.id
    o.approachCell=key
  }
  return !o.dock || navigate(g,e,o,o.dock,dt)
}

// Each drill feeds its most depleted open patch. It only starts backfilling
// at half capacity, never under a building or beyond the original field.
function growOre(g,s) {
  const lowest=[]
  for(const ore of g.ores) {
    if(ore.kind!=='gold' || ore.amount>900 || s.blocked[tile(g,ore.x,ore.y)]) continue
    const patch=lowest[ore.field]
    if(!patch || ore.amount<patch.amount) lowest[ore.field]=ore
  }
  for(const ore of lowest) if(ore) ore.amount+=100
  return lowest.length>0
}

// A failed A* search exhausts the reachable component. Use that search's
// closed set to choose another dock instead of trying every island each tick.
function deliveryRoute(g,e,o,s){
  const start=tile(g,e.x,e.y)
  o.deliveryRevision=s.revision
  o.destination=undefined
  const depots=g.entities.filter(d=>d.owner===e.owner&&d.type==='refinery'&&living(d))
    .sort((a,b)=>a===o.depot?-1:b===o.depot?1:distance2(a,e)-distance2(b,e))
  let component=0
  for(const depot of depots){
    const docks=refineryDocks(g,depot,(x,y)=>!s.blocked[tile(g,x,y)])
      .sort((a,b)=>distance2(a,e)-distance2(b,e))
    for(const dock of docks){
      const to=tile(g,dock.x,dock.y)
      if(component&&s.closed[to]!==component)continue
      const path=findPath(s,start,to,s.blocked)
      if(to!==start&&path[0]!==to){
        component=s.search
        continue
      }
      Object.assign(o,{destination:depot,dock,path,to,revision:s.revision})
      return
    }
  }
}

// Orders, including automatic retargeting, must not inspect unseen deposits.
function knownOre(g,s,owner,ore){
  const team=side(owner,g)
  const empty=(s.emptyOre??={})[team]??=new Set()
  if(ore.amount&&!empty.has(ore))return true
  if(visible(g,owner,ore.x,ore.y)){
    if(ore.amount)empty.delete(ore)
    else empty.add(ore)
  }
  return !empty.has(ore)
}

function miningRoute(g,e,o,s){
  if(o.mineRevision!==s.revision){
    o.mineRevision=s.revision
    o.excluded=null
    o.retry=0
  }
  if(!o.ore&&o.retry>g.time&&o.retryTick===s.oreTick)return
  // One unsuccessful A* exhausts this connected component. Reuse its marks
  // for every other deposit until a real change in passability.
  for(let pass=0;pass<2;pass++){
    if(!o.ore || !knownOre(g,s,e.owner,o.ore)){
      let best=Infinity
      o.ore=null
      for(const ore of g.ores){
        const d=distance2(ore,e)
        if(d>=best||o.excluded?.has(ore)||!knownOre(g,s,e.owner,ore))continue
        // Stay by a depleted, regenerating field rather than driving blind
        // into enemy territory. A sealed field warrants scouting a new one.
        if(!o.excluded&&!visible(g,e.owner,ore.x,ore.y))continue
        if(e.cargo&&d>144)continue
        best=d
        o.ore=ore
      }
      e.goal=o.ore ? {x:o.ore.x,y:o.ore.y} : undefined
    }
    if(!o.ore)break
    const to=tile(g,o.ore.x,o.ore.y)
    if(o.to!==to||o.revision!==s.revision){
      const start=tile(g,e.x,e.y), path=findPath(s,start,to,s.blocked)
      if(start!==to&&path[0]!==to){
        o.excluded=new Set(g.ores.filter(a=>s.closed[tile(g,a.x,a.y)]!==s.search))
        o.ore=null
        continue
      }
      Object.assign(o,{path,to,revision:s.revision})
    }
    if(e.mineBlocked)delete e.mineBlocked
    return
  }
  e.goal=undefined
  if(o.excluded?.size){
    if(!e.mineBlocked)recordTurn(g,e.owner,'mining','采矿路线中断',e)
    e.mineBlocked=true
  }else delete e.mineBlocked
  o.retry=g.time+2
  o.retryTick=s.oreTick
}

function harvest(g,e,o,dt) {
  if(!o.returning&&e.cargo<300)miningRoute(g,e,o,runtime.get(g))
  if (e.cargo>=300 || (e.cargo && !o.ore)) o.returning=true
  if (o.returning) {
    const s=runtime.get(g)
    if(o.deliveryRevision!==s.revision||o.destination&&!living(o.destination))deliveryRoute(g,e,o,s)
    const depot=o.destination
    if(!depot){
      e.goal=undefined
      if(!e.unloadBlocked)recordTurn(g,e.owner,'mining','矿车无法卸货',e)
      e.unloadBlocked=true
      return
    }
    if(e.unloadBlocked)delete e.unloadBlocked
    if (e.goal?.x!==depot.x || e.goal?.y!==depot.y) e.goal={x:depot.x,y:depot.y}
    if (Math.max(Math.abs(e.x-depot.x),Math.abs(e.y-depot.y))>2.08) {
      navigate(g,e,o,o.dock,dt)
      return
    }
    // Mixed loads keep their premium even when the driver is redirected.
    const value=e.cargo+e.gems
    g.players[e.owner].money+=value
    g.players[e.owner].stats.income+=value
    emit(g,'deposit',e)
    e.cargo=e.gems=0
    o.returning=false
    o.depot=o.destination=o.deliveryRevision=undefined
    e.goal=o.ore ? {x:o.ore.x,y:o.ore.y} : undefined
    return
  }
  if (!o.ore) return
  if (distance2(o.ore,e)>.3) {
    if (navigate(g,e,o,o.ore,dt) && distance2(o.ore,e)>.3) {
      o.to=undefined
    }
    return
  }
  // Bank fractional work on this order so a short tick cannot generate a
  // free unit of ore. A 300-unit load takes eight seconds on the deposit.
  // Scripted missions retain their original 20 Hz supply rate.
  const effort=(o.miningCredit||0)+(g.mission?80:37.5)*dt
  const whole=Math.floor(effort+1e-9)
  o.miningCredit=effort-whole
  const n=Math.min(whole,300-e.cargo,o.ore.amount)
  o.ore.amount-=n
  e.cargo+=n
  if (o.ore.kind==='gem') e.gems+=n
}

function rangeTo(g,e,target) {
  const d=defFor(g,e.owner,e.type)
  const extension=target.key==null&&building(target) ? DEFS[target.type].size*.45 : 0
  // Keep the edge inclusive after subtracting fractional world coordinates.
  const factor=rankFactor(e)
  // Bombing a gun emplacement requires crossing its defensive perimeter,
  // even for a veteran pilot. Other bombing runs retain their full reach.
  if (d.flying && target.type==='flak') {
    return Math.min(d.range*factor,defFor(g,target.owner,'flak').range)+1e-9
  }
  return Math.min(d.sight*factor,d.range*factor+extension)+1e-9
}

const tankHulls=new Set(['tank','assault','teslaTank','tankHunter'])
export const isTank=type=>tankHulls.has(type)
function acquire(g,e,o,moving=false) {
  const d=defFor(g,e.owner,e.type), s=runtime.get(g), maxSight=sq(sightFor(g,e))
  const priority=d.country ? s.priority[e.owner] : null
  // Firing now always beats chasing a distant contact. Turrets and stationary
  // vehicles in particular must not fixate on an enemy just outside range.
  const pursue=!moving && !building(e) && !d.utility && e.order!=='stop'
  const previous=s.entities.get(o.focus)
  const canFollow=a=>pursue && (e.order!=='guard' || distance2(o.home,a)<=maxSight || o.revengeUntil>g.time && a.id===o.aggressor)
  if (o.scan>g.time && (!previous || (previous.type!=='wall' && living(previous) && (!d.torpedoes||torpedoLine(g,e,previous)) && detected(g,e.owner,previous) && distance2(e,previous)<=maxSight &&
      (distance2(e,previous)<=sq(rangeTo(g,e,previous)) || canFollow(previous))))) return previous
  o.scan=g.time+.15
  let best=Infinity, chosen, covered
  for (const a of g.entities) {
    if (a.type==='wall' || allied(a.owner,e.owner,g) || !living(a) || !acceptsTarget(e,a)) continue
    const dist=distance2(e,a)
    if (dist>maxSight||!detected(g,e.owner,a)||d.torpedoes&&!torpedoLine(g,e,a)) continue
    const inRange=dist<=sq(rangeTo(g,e,a))
    if (!inRange && !canFollow(a)) continue
    const target=DEFS[a.type]
    const rank=(inRange ? 0 : 300)+(target.range && !target.utility ? 0 : 45)
    const preferred=(d.vsAir>1 && target.flying) || (d.vsInfantry>1 && target.infantry) ||
      (d.vsArmor>1 && target.producer==='factory')
    const returnFire=o.aggressor===a.id && o.revengeUntil>g.time
    // A scout or a rifleman drawing return fire must not distract the gun
    // from an exposed tank. An explicit attack order still overrides this.
    const specialist=d.vsTank||e.type==='sharpshooter'
    const ideal=d.vsTank?isTank(a.type):e.type==='sharpshooter'&&target.infantry
    // Interceptors favour visible armour in the announced landing area,
    // but cannot chase an aircraft marker or fire through fog.
    const covering=o.cover?.until>g.time&&inRange&&distance2(a,o.cover)<=sq(3)
    const bonus=(priority?.get(a.id)??0)+(covering?(isTank(a.type)?100:40):0)
    if (d.suicide && bonus<0) continue
    const score=rank+dist*.15-bonus-(o.focus===a.id ? 5 : 0)-(ideal?135:preferred?35:0)-(returnFire?(specialist?24:120):0)
    // A visible, clear shot takes priority over firing into cover. Direct
    // infantry weapons cannot open a breach, even when returning fire.
    const screen=inRange && blockingWall(g,e,a)
    if (screen && (d.infantry || allied(e.owner,screen.owner,g))) continue
    const blocked=!!screen
    if (!chosen || (covered && !blocked) || (covered===blocked && score<best)) {
      chosen=a; best=score; covered=blocked
    }
  }
  o.focus=chosen?.id
  return chosen
}

// Air strikes, arcing shells and guided missiles fly above ground cover.
// A shared chassis can have a completely different weapon in the other army.
function overWalls(d){
  return d.clearsWalls || d.flying || d.wing || d.torpedoes || d.suicide
}

// Clip the ray against each 1x1 section and pick the earliest entry,
// not the first segment built. The touch cursor also runs on LAN snapshots
// without a runtime index. All walls block both directions of fire.
export function blockingWall(g,e,target){
  const state=runtime.get(g)
  if(state ? !state.walls?.size : !g.entities?.length)return null
  const d=defFor(g,e.owner,e.type)
  if(!d?.range || DEFS[target.type]?.flying || overWalls(d))return null
  const dx=target.x-e.x,dy=target.y-e.y
  const hx=Math.sign(dx)*.5,hy=Math.sign(dy)*.5
  const left=Math.min(e.x,target.x)-.5,right=Math.max(e.x,target.x)+.5
  const top=Math.min(e.y,target.y)-.5,bottom=Math.max(e.y,target.y)+.5
  let first=null,limit=1
  for(const w of state?.walls??g.entities){
    if(w.type!=='wall'||w.id===target.id||w.x<left||w.x>right||w.y<top||w.y>bottom||!living(w))continue
    const x=w.x-e.x,y=w.y-e.y
    const enter=Math.max(0,dx?(x-hx)/dx:0,dy?(y-hy)/dy:0)
    const leave=Math.min(1,dx?(x+hx)/dx:1,dy?(y+hy)/dy:1)
    if(enter<=leave && leave>0 && enter<limit){ first=w;limit=enter }
  }
  return first
}

function hit(g,e,target,multiplier,direct=false) {
  if (!direct && blockingWall(g,e,target)) return
  const d=defFor(g,e.owner,e.type), t=DEFS[target.type]
  let amount=d.damage*multiplier*rankFactor(e)
  if (t.flying) amount*=d.vsAir??1
  if (t.infantry) amount*=d.vsInfantry??1
  if (t.naval) amount*=d.vsShip??1
  if (t.producer==='factory') amount*=isTank(target.type) ? d.vsTank??d.vsArmor??1 : d.vsArmor??1
  if (building(target)) amount*=d.vsBuilding??1
  if (e.type==='rifle' || e.type==='scout') amount*=t.infantry ? 1.25 : building(target) ? .38 : .56
  if (e.type==='rocket' || e.type==='tank') amount*=t.infantry ? .62 : 1.14
  if (e.type==='arty' && building(target)) amount*=1.55
  damage(g,e.owner,target,amount,e)
}

function damage(g,owner,target,amount,source) {
  if(target.ironUntil>g.time)return
  // Piercing rounds, flame cones and splash must respect the infantry rule too.
  if(target.type==='wall'&&source&&DEFS[source.type]?.infantry)return
  const friendly=allied(owner,target.owner,g)
  const loss=Math.min(target.hp,Math.round(amount/rankFactor(target)))
  if(loss<=0)return
  const s=runtime.get(g)
  const previous=s.losses.get(target)
  s.losses.set(target,{value:(previous?.value||0)+loss,cause:s.cause})
  // Combine volleys against the same building before dispatching help.
  if (!friendly && source && target.type!=='wall' && building(target)) {
    if (!s.alarms.has(target)) s.alarms.set(target,new Set())
    s.alarms.get(target).add(source)
  }
  target.hp-=loss
  if (target.hp) {
    // Remember who fired, even on a direct move order. The driver's route and
    // a manual focus-fire order remain intact. Invalid targets never lock aim.
    if (!friendly && source && living(source) && acceptsTarget(target,source,g)) {
      const o=runtime.get(g).orders.get(target.id)
      o.aggressor=source.id
      o.revengeUntil=g.time+4
      o.scan=0
      if (target.order==='guard' && distance2(target,source)>sq(sightFor(g,target))) {
        o.lastHit={x:source.x,y:source.y}
      }
    }
    return
  }
  if (!friendly) g.players[owner].stats.destroyed++
  g.players[target.owner].stats.lost++
  if(target.type==='harvester'||['hq','refinery','factory','barracks','shipyard','airfield','superweapon'].includes(target.type)){
    const kind=target.type==='harvester'?'mining':target.type==='hq'?'base':'production'
    const name=defFor(g,target.owner,target.type).name
    recordTurn(g,target.owner,kind,name+'被摧毁',target)
    if(!friendly&&visible(g,owner,target.x,target.y))recordTurn(g,owner,'breach','摧毁敌军'+name,target)
  }
  emit(g,'explosion',target,undefined,s.cause)
  s.deaths=true
  if (!friendly && source && !building(source) && target.type!=='wall') s.kills.push({source,victim:target})
}

// Defend nearby team structures without replacing a patrol's destination,
// guard post or reload timer. A new order discards the response immediately.
function rallyDefenders(g,s) {
  for (const [site,guns] of s.alarms) {
    if (!living(site)) continue
    const calls=[]
    for (const gun of guns) {
      // A drone strike does not disclose the location of its unseen carrier.
      if (!living(gun) || gun.type==='carrier' && !spottedBy(g,site.owner,gun)) continue
      calls.push({gun,site,x:gun.x,y:gun.y,until:g.time+8})
    }
    if (!calls.length) continue
    for (const unit of g.entities) {
      if ((unit.order!=='guard' && unit.order!=='patrol') || !living(unit) ||
          !allied(unit.owner,site.owner,g) || distance2(unit,site)>sq(12)) continue
      const d=DEFS[unit.type]
      // Do not pull miners or landing craft out of position, or detonate a
      // demolition unit inside the base. Hold-position is always respected.
      if (building(unit) || d.utility || d.suicide) continue
      const o=s.orders.get(unit.id)
      const active=o.aid && living(o.aid.site) && living(o.aid.gun) && o.aid.until>g.time
      let best=Infinity
      for (const call of calls) {
        if (active && o.aid.gun!==call.gun || !acceptsTarget(unit,call.gun,g)) continue
        const dist=distance2(unit,call)
        if (dist<best) { o.aid=call; best=dist }
      }
    }
  }
  s.alarms.clear()
}

function defendSite(g,s,e,o,d,dt) {
  const call=o.aid,{site,gun}=call
  if (call.until<=g.time || !living(site) || !living(gun) || !s.entities.has(gun.id) ||
      distance2(e,site)>sq(16)) return false
  // Allies share a single sight check per contact per tick. Artillery in
  // fog can only be investigated at its last firing or observed position.
  if (call.checked!==g.time) {
    call.checked=g.time
    call.visible=spottedBy(g,e.owner,gun)
    if (call.visible) { call.x=gun.x; call.y=gun.y }
  }
  if (distance2(call,site)>sq(20)) return false
  const ready=call.visible && inReach(g,e,gun,d)
  const contact=ready ? gun : acquire(g,e,o,true)
  if (contact) attack(g,e,o,contact,dt)
  else if (call.visible) {
    if (approach(g,e,o,gun,dt) && !inReach(g,e,gun,d)) return false
  } else if (distance2(e,call)<1 || navigate(g,e,o,call,dt)) return false
  return true
}

export const promotionMarks=[0,3,8,16]
function creditKill(g,unit,victim) {
  unit.kills=(unit.kills??0)+1
  if(unit.rank>=3)return
  // Cheap targets and repeated structure farming give less experience.
  // Older saves have kill counts but no XP. Preserve earned stars.
  const value=defFor(g,victim.owner,victim.type).cost
  const weight=building(victim)||value<defFor(g,unit.owner,unit.type).cost*.5 ? .5 : 1
  unit.experience=Math.max(unit.experience??0,promotionMarks[unit.rank])+weight
  if(unit.experience<promotionMarks[unit.rank+1])return
  const previous=maxHp(g,unit)
  unit.rank++
  // Gain the new maximum's increase once. Missing hit points stay missing.
  unit.hp+=maxHp(g,unit)-previous
  emit(g,'veteran',unit)
}

// A charge can reach the edge of a large building even at a diagonal.
function chargeDistance(e,t){
  if(t.key!=null || !building(t))return Math.sqrt(distance2(e,t))
  const half=DEFS[t.type].size/2
  return Math.hypot(Math.max(0,Math.abs(t.x-e.x)-half),Math.max(0,Math.abs(t.y-e.y)-half))
}

// A demolition charge is consumed on contact. Intercepted carriers never fire.
function detonate(g,e){
  if(!living(e))return
  const d=defFor(g,e.owner,e.type)
  e.hp=0
  g.players[e.owner].stats.lost++
  runtime.get(g).deaths=true
  emit(g,'detonation',e)
  emit(g,'explosion',e)
  blastTerrain(g,e,d.splash,d.damage)
  for(const u of g.entities){
    if(!living(u)||DEFS[u.type].flying)continue
    const r=chargeDistance(e,u)
    if(r<=d.splash&&!(u.type==='wall'&&d.infantry))damage(g,e.owner,u,d.damage*(1-.75*r/d.splash))
  }
}

function tickRadiation(g){
  const hit=new Set()
  for(const field of g.radiation){
    if(g.time+1e-9<field.next)continue
    field.next+=.5
    for(const e of g.entities){
      if(!living(e)||allied(e.owner,field.owner,g)||DEFS[e.type].flying||building(e)||hit.has(e.id))continue
      if(distance2(e,field)>sq(field.radius))continue
      hit.add(e.id)
      damage(g,field.owner,e,DEFS[e.type].infantry?18:6,runtime.get(g).entities.get(field.source))
    }
  }
  g.radiation=g.radiation.filter(f=>f.until>g.time+1e-9&&!g.eliminated[f.owner])
}

// A shared deadline makes every participant available on the same tick,
// regardless of whether a supporting tower has already acted this frame.
function beamVolley(g,e,d,target) {
  e.beamReady=g.time+d.interval
  if(target.key!=null || building(target) || DEFS[target.type].infantry)return 1
  const s=runtime.get(g),friendly=allied(e.owner,target.owner,g)
  const candidates=g.entities.filter(a=>{
    if(a===e || a.type!=='beamTower' || !living(a) || !allied(e.owner,a.owner,g))return false
    if(a.beamReady>g.time+1e-6 || a.disabledUntil>g.time || a.offline || g.players[a.owner].used>g.players[a.owner].power)return false
    if(distance2(e,a)>sq(d.linkRange) || a.order==='demolish')return false
    // Don't conscript an idle tower to shoot its own side or override a
    // different attack order. A force command applies to selected guns only.
    return a.order==='attack' ? s.orders.get(a.id).target===target.id : !friendly
  }).sort((a,b)=>distance2(e,a)-distance2(e,b)).slice(0,2)
  for(const a of candidates){
    a.beamReady=e.beamReady
    a.turretAngle=Math.atan2(e.y-a.y,e.x-a.x)
    emit(g,'link',a,e)
  }
  // Both stock tank hulls take five hits. Extra health and armour from
  // veterancy still apply because this uses stock HP and normal damage.
  const base=target.type==='tank'?defFor(g,target.owner,target.type).hp/5:d.damage
  return base/d.damage*[1,5,7][candidates.length]
}

function inReach(g,e,target,d) {
  if (d.suicide) return chargeDistance(e,target)<=d.range
  return distance2(e,target)<=sq(rangeTo(g,e,target)) && (!d.torpedoes||torpedoLine(g,e,target))
}

function attack(g,e,o,target,dt) {
  const d=defFor(g,e.owner,e.type)
  if (!inReach(g,e,target,d)) {
    if (building(e) || e.order==='stop' || d.utility && e.order!=='attack') return
    approach(g,e,o,target,dt)
    // An explicit focus order brakes on the first in-range tick, even if
    // still reloading. Ordinary drive-by fire never cancels a waypoint.
    if (e.order!=='attack' || !inReach(g,e,target,d)) return
    e.moving=false
  }
  if (e.disabledUntil>g.time) return
  // Intercept before emitting the shot. Aim, hit position, damage and LAN
  // replays now agree. Keep the actual order so a gap restores fire at once.
  const blockedBy=blockingWall(g,e,target)
  if (blockedBy) {
    // Never turn a blocked shot into unrequested friendly fire. A mobile
    // shooter with a focus order may step out through a friendly gun port.
    if (g.bots?.[e.owner] || d.infantry || allied(e.owner,blockedBy.owner,g))
      return aiFlank(g,e,o,target,dt,blockedBy)
    target=blockedBy
  }
  e.turretAngle=Math.atan2(target.y-e.y,target.x-e.x)
  if (d.infantry || d.flying) e.angle=e.turretAngle
  if (o.cooldown>1e-6 || e.beamReady>g.time+1e-6) return
  let multiplier=1
  if(d.linkRange)multiplier=beamVolley(g,e,d,target)
  else {
    o.salvo=(o.salvo||d.burst||1)-1
    o.cooldown=o.salvo ? .15 : d.interval-((d.burst||1)-1)*.15
  }
  if(d.suicide)return detonate(g,e)
  if(d.wing)return launchWing(g,runtime.get(g),e,target)
  if(d.torpedoes)e.revealedUntil=g.time+2.8
  const eventId=emit(g,'shot',e,target)
  emit(g,'hit',{x:target.x,y:target.y,owner:e.owner,type:e.type})
  runtime.get(g).hits.push({e,target,eventId,x:target.x,y:target.y,multiplier})
}

function impact(g,shot) {
  const {e,target}=shot, d=defFor(g,e.owner,e.type)
  if (target.key!=null) {
    damageTerrain(g,e,target,d.damage*rankFactor(e)*(d.vsBuilding??1))
    return
  }
  if(target.order==='embarked')return
  if (living(target)) hit(g,e,target,shot.multiplier??1,true)
  // An intercepted round is spent at the wall. Neither a second barrel's
  // splash nor a beam's piercing continuation can leak into the compound.
  if(target.type==='wall' && !overWalls(d))return
  if(d.radiation){
    const near=g.radiation.find(f=>f.owner===e.owner && distance2(f,shot)<1)
    if(near)near.until=g.time+5
    else g.radiation.push({x:shot.x,y:shot.y,radius:2.8,owner:e.owner,source:e.id,next:g.time+.5,until:g.time+5})
  }
  if (d.chain) {
    // Diminishing arcs. A jump never bounces back onto the first victim.
    const struck=new Set([target])
    let previous=target
    for (let n=1;n<=d.chain;n++) {
      let next, nearest=sq(d.jumpRange??4)
      for (const a of g.entities) {
        if (a.type==='wall' || struck.has(a) || !living(a) || allied(a.owner,e.owner,g) || DEFS[a.type].flying) continue
        const dist=distance2(previous,a)
        if (dist<=nearest && spottedBy(g,e.owner,a) && !blockingWall(g,e,a)) { next=a; nearest=dist }
      }
      if (!next) break
      struck.add(next)
      const arc=emit(g,'shot',{...e,x:previous.x,y:previous.y,jump:n,jumpFrom:previous.type},next)
      const origin=runtime.get(g).cause
      runtime.get(g).cause=arc
      hit(g,e,next,(d.jumpFactor??.6)**n)
      runtime.get(g).cause=origin
      previous=next
    }
  } else if (d.splash) {
    for (const a of g.entities) {
      if (a===target || allied(a.owner,e.owner,g) || !living(a) || !!DEFS[a.type].flying!==!!DEFS[target.type].flying) continue
      const r=Math.sqrt(distance2(shot,a))
      if (r<=d.splash) {
        // Two shells already land on the intended target. Secondary spray
        // should pressure a formation without replacing dedicated howitzers.
        const spread=e.type==='tank' ? .68 : 1
        hit(g,e,a,spread*(.8-.4*r/d.splash))
      }
    }
  } else if (d.pierce || d.cone) {
    const r=Math.hypot(shot.x-e.x,shot.y-e.y)||1
    const ux=(shot.x-e.x)/r, uy=(shot.y-e.y)/r
    for (const a of g.entities) {
      if (a===target || allied(a.owner,e.owner,g) || !living(a) || DEFS[a.type].flying) continue
      const x=a.x-e.x, y=a.y-e.y
      const along=x*ux+y*uy, lateral=Math.abs(x*uy-y*ux)
      if (along<=0) continue
      if (d.cone && x*x+y*y<=sq(weaponRange(g,e)) && lateral<along*.52) hit(g,e,a,.86)
      if (d.pierce && along<=r+d.pierce && lateral<=.45+DEFS[a.type].size*.25) hit(g,e,a,.65)
    }
  }
}

function service(g,e,d,o,dt) {
  o.timer=(o.timer||0)-dt
  if (o.timer>0) return
  o.timer+=1
  for (const a of g.entities) {
    const unit=defFor(g,a.owner,a.type)
    if (!allied(a.owner,e.owner,g)||!living(a)||building(a)||unit.infantry||
        a.hp>=maxHp(g,a)||distance2(e,a)>sq(d.repairRadius)) continue
    a.hp=Math.min(maxHp(g,a),a.hp+d.heal)
    a.servicedUntil=g.time+1
  }
}

function damageTerrain(g,source,target,amount){
  // Several simultaneous shots may have captured the same pre-impact HP.
  const before=g.landmarks?.[target.key]??target.maxHp
  if(before<=0)return
  const hp=Math.max(0,before-Math.round(amount))
  setDurability(g,runtime.get(g),target,hp)
  if(hp)return
  if(target.type==='tree'){
    emit(g,'cleared',{...target,owner:source.owner})
    return
  }
  emit(g,'collapse',{type:'bridge',x:target.cx,y:target.cy,owner:source.owner})
  for(const u of g.entities){
    if(!living(u)||!target.tiles.includes(tile(g,u.x,u.y)))continue
    const d=DEFS[u.type]
    if(!d.flying&&!d.naval&&!d.amphibious)damage(g,source.owner,u,Infinity)
  }
}

// A blast hits each deck once, using its nearest affected tile. A long
// bridge must not take dozens of hits from a single shell.
function blastTerrain(g,source,radius,power,edge=power*.25){
  const touched=new Set()
  for(let x=Math.max(0,Math.floor(source.x-radius));x<=Math.min(g.size-1,source.x+radius);x++){
    for(let y=Math.max(0,Math.floor(source.y-radius));y<=Math.min(g.size-1,source.y+radius);y++){
      const part=terrainTarget(g,x,y)
      if(!part?.hp||touched.has(part.key))continue
      touched.add(part.key)
      const d=Math.sqrt(distance2(source,nearestSection(g,part,source)))
      if(d<=radius)damageTerrain(g,source,part,power-(power-edge)*d/radius)
    }
  }
}

function engineerOrder(g,s,e,o,dt){
  const site=o.target!=null?s.entities.get(o.target):terrainTarget(g,e.goal.x,e.goal.y)
  const bridge=site?.type==='bridge'
  if(!site || (bridge ? site.hp>=site.maxHp :
      !living(site)||!allied(e.owner,site.owner,g)||site.hp>=defFor(g,site.owner,site.type).hp))
    return assign(s,e,'guard')
  if(o.repairRevision!==s.revision){
    o.repairGoal=repairSite(s,e,site,DEFS[site.type]?.size)
    o.repairRevision=s.revision
    if(!o.repairGoal)return assign(s,e,'guard')
  }
  if(e.disabledUntil>g.time)return
  if(distance2(e,o.repairGoal)>.25){
    navigate(g,e,o,o.repairGoal,dt)
    return
  }
  if(bridge)setDurability(g,s,site,site.maxHp)
  else{
    site.hp=defFor(g,site.owner,site.type).hp
    stopRepair(site)
    site.servicedUntil=g.time+2
  }
  emit(g,'restored',{owner:e.owner,type:site.type,x:site.cx??site.x,y:site.cy??site.y})
  // Completing the repair expends one engineer, without a kill or casualty.
  e.hp=0
  s.deaths=true
}

function act(g,e,dt) {
  if(e.phaseUntil>g.time)return
  const s=runtime.get(g), p=g.players[e.owner], o=s.orders.get(e.id), d=defFor(g,e.owner,e.type)
  if (building(e)) {
    if (e.disabledUntil>g.time) return
    if (e.repairing) repair(g,e,o,dt)
    if (p.used>p.power) return
    if (e.type==='phaseLab' && g.superWeapons!==false) {
      const next=(p.phaseCharge||0)+dt*100/PHASE_TIME
      p.phaseCharge=next>=100-1e-8?100:next
    }
    if (e.type==='superweapon' && g.superWeapons!==false) {
      const next=p.superCharge+dt*100/90
      p.superCharge=next>=100-1e-8 ? 100 : next
    }
    if (e.type==='depot') service(g,e,d,o,dt)
    if (!d.range) return
  } else e.moving=false
  o.cooldown=Math.max(0,o.cooldown-dt)
  if(e.packedHQ&&e.order==='relocate'){
    const site=e.goal
    if(distance2(e,site)<.1||navigate(g,e,o,site,dt)){
      if(distance2(e,site)<.64&&footprint(g,e.owner,'hq',site.x,site.y,e)){
        unfold(g,e,site)
      }else{
        e.moving=false
        e.routeBlocked=true
        if(distance2(e,site)<.64&&!(o.recheck>g.time)){
          o.recheck=g.time+.6
          clearUnpackSite(g,e,site)
        }
      }
    }else if(e.routeBlocked)delete e.routeBlocked
    return
  }
  if (o.aid) {
    if (defendSite(g,s,e,o,d,dt)) return
    o.aid=null
    o.scan=0
  }
  // Some side entrances require briefly leaving weapon range. Don't
  // reverse towards the centre of the wall as soon as range is lost.
  const flank=o.flank
  if(flank?.site&&flank.revision===s.revision){
    const target=s.entities.get(flank.target)
    if(!target||!living(target)||!spottedBy(g,e.owner,target)||tile(g,target.x,target.y)!==flank.cell||
       distance2(target,flank.site)>sq(rangeTo(g,e,target)))delete o.flank
    else if(!inReach(g,e,target,d)&&(e.order==='attack'||!clearTarget(g,e,d))){
      navigate(g,e,o,flank.site,dt)
      return
    }
  }
  // A temporary firing opportunity, never a new movement or focus order.
  // Real weapons keep their reload times. A gate coming down or a new
  // reachable target immediately releases the gun back to its normal role.
  const opening=o.opening
  if(opening&&opening.until>g.time&&opening.revision===s.revision&&opening.to===o.to&&o.cooldown<=1e-6){
    const wall=s.entities.get(opening.wall)
    if(wall&&living(wall)&&inReach(g,e,wall,d)&&!clearTarget(g,e,d))
      return attack(g,e,o,wall,dt)
  }
  if(e.order==='board'||e.order==='loading'||e.order==='unload')return ferryOrders(g,s,e,o,dt)
  if(e.order==='engineer')return engineerOrder(g,s,e,o,dt)
  if(e.order==='escort'){
    const lead=s.entities.get(e.following)
    if(!lead||!living(lead)||s.hold.has(lead.id))return assign(s,e,'guard')
    const gap=d.naval?3.6:d.infantry?1.55:2.1
    if(!o.trackAt||g.time>=o.trackAt){
      o.trackAt=g.time+.45
      e.goal={x:lead.x,y:lead.y}
    }
    if(distance2(e,lead)>gap*gap)navigate(g,e,o,e.goal,dt)
    if(d.range){
      const target=acquire(g,e,o,true)
      if(target)attack(g,e,o,target,dt)
    }
    return
  }
  if(e.order==='demolish'){
    const target=terrainTarget(g,e.goal.x,e.goal.y)
    if(!target?.hp)return assign(s,e,'guard')
    // The light demolition car must be close enough for its full charge
    // to sever the deck instead of leaving it with a sliver of health.
    const reach=d.suicide?Math.min(1.25,d.range):rangeTo(g,e,target)
    const inRange=distance2(e,target)<=sq(reach)&&(!d.torpedoes||torpedoLine(g,e,target))
    if(!inRange){
      if(building(e)||navigate(g,e,o,target,dt))assign(s,e,'guard')
      return
    }
    return attack(g,e,o,target,dt)
  }
  if (e.order==='attack') {
    const target=s.entities.get(o.target)
    if (!target || !living(target) || building(e) && distance2(e,target)>sq(rangeTo(g,e,target))) {
      assign(s,e,'guard')
      return
    }
    if (!spottedBy(g,e.owner,target)) {
      // Never follow an unseen unit. Search its last known position instead.
      assign(s,e,building(e) ? 'guard' : 'attackMove',e.goal)
      return
    }
    // A beaching transport can invalidate an otherwise valid focus order.
    if (!acceptsTarget(e,target,g)) return assign(s,e,'guard')
    e.goal={x:target.x,y:target.y}
    return attack(g,e,o,target,dt)
  }
  if (e.order==='harvest') {
    harvest(g,e,o,dt)
    const target=acquire(g,e,o,true)
    if (target) attack(g,e,o,target,dt)
    return
  }
  // Independent weapons preserve their driver's waypoint. Even a normal move
  // can return fire after taking a hit, and every arrival enables auto-fire.
  const transit=e.order==='move'||e.order==='attackMove'||e.order==='patrol'
  const mobileGun=d.mobileGun || d.utility || e.type==='tank'
  // A tank on assault keeps its waypoint, but stops for contacts already in
  // effective range. Never let a retreating scout pull it off the route.
  const engage=e.order==='attackMove' && isTank(e.type)
  if (!transit || engage || !mobileGun && e.order!=='move') {
    const target=acquire(g,e,o,engage)
    // Logistics are targets of opportunity, not a reason to halt an assault.
    if (target&&(!engage||!DEFS[target.type].utility)) return attack(g,e,o,target,dt)
  }
  if (building(e)) return
  if (transit) {
    const arrived=navigate(g,e,o,e.goal,dt)
    if (mobileGun || o.revengeUntil>g.time || !e.moving) {
      const target=acquire(g,e,o,true)
      if (target) attack(g,e,o,target,dt)
    }
    // The last reachable cell of a partial path is not a waypoint.
    if(arrived && tile(g,e.x,e.y)!==tile(g,e.goal.x,e.goal.y)){
      e.routeBlocked=true
      e.moving=false
      return
    }
    if(e.routeBlocked)delete e.routeBlocked
    if (!arrived) return
    if(e.route?.length){
      advancePoint(s,e)
    }else if (e.order==='patrol') {
      const old=e.goal
      e.goal=o.home
      o.home=old
    } else assign(s,e,'guard')
  } else if (e.order==='guard') {
    // When a distant artillery piece fires from fog, investigate only the
    // launch position. Do not track the gun's subsequent hidden movement.
    if (!d.utility && o.lastHit && o.revengeUntil>g.time) navigate(g,e,o,o.lastHit,dt)
    else if (distance2(e,o.home)>(d.naval?6:1.7)) navigate(g,e,o,o.home,dt)
  }
}

const hullRadius={carrier:1.6,cruiser:1.16,destroyer:1,submarine:.9,transport:.85,cutter:.74}
// Soft spacing keeps mixed formations readable while letting traffic pass on bridges.
function spaceUnits(g) {
  const N=g.size
  const s=runtime.get(g), buckets=new Map()
  const push=(u,dx,dy)=>{
    const x=u.x+dx, y=u.y+dy
    if (!validPoint(g,x,y)) return
    const blocked=movementGrid(s,DEFS[u.type])
    if (blocked && (blocked[tile(g,x,y)] || blocked[tile(g,u.x,y)] || blocked[tile(g,x,u.y)])) return
    u.x=x
    u.y=y
  }
  for (const e of g.entities) {
    if (building(e) || !living(e)) continue
    const i=tile(g,e.x,e.y), ed=DEFS[e.type]
    const radius=ed.naval?Math.ceil(hullRadius[e.type]+1.6):1
    for (let row=-N*radius;row<=N*radius;row+=N) for (let dx=-radius;dx<=radius;dx++) {
      const local=buckets.get(i+row+dx)
      if (!local) continue
      for (const a of local) {
        const ad=DEFS[a.type]
        if (!!ed.flying!==!!ad.flying || !!ed.naval!==!!ad.naval && s.map[i]==='bridge') continue
        const ships=ed.naval&&ad.naval
        const limit=ships?hullRadius[e.type]+hullRadius[a.type]:ed.infantry && ad.infantry ? .6 : .93
        if (distance2(e,a)>=sq(limit)) continue
        const vx=e.x-a.x || .001, vy=e.y-a.y || .001
        const len=Math.hypot(vx,vy)
        // Slow lateral separation lets large ships pass each other in a channel.
        const amount=Math.min(ships?.34:1,(limit-len)*(a.moving||e.moving?(ships?.115:.17):.35))/len
        push(e,vx*amount,vy*amount)
        push(a,-vx*amount,-vy*amount)
      }
    }
    if (!buckets.has(i)) buckets.set(i,[])
    buckets.get(i).push(e)
  }
}

// The AI uses the same costs, build queues, fog-of-war checks and orders as a
// player. Difficulty changes its reaction time, economy and reserve doctrine.
const doctrines = {
  easy:   {think:3,   first:255, wave:110, keep:6, max:16, mines:1, guns:1, radar:205, air:280, scout:36, raid:130, squad:1, support:100, reinforce:26, sortie:130, super:420},
  normal: {think:1.5, first:155, wave:68,  keep:6, max:26, mines:2, guns:2, radar:150, air:230, scout:26, raid:72,  squad:2, support:62,  reinforce:18, sortie:75,  super:350, lab:200, silo:265, phase:310},
  hard:   {think:.7,  first:54,  wave:37,  keep:2, max:56, mines:3, guns:3, radar:56,  air:84,  scout:8,  raid:29,  squad:3, support:25,  reinforce:12, sortie:20,  super:0}
}

const sitePlans = {
  power: [[64,11],[58,7],[52,5]],
  refinery: [[63.5,18.5],[49.5,12.5],[49.5,16.5]],
  barracks: [[52,16],[52,11]],
  factory: [[56.5,11.5],[61.5,7.5]],
  turret: [[54.5,23.5],[49.5,19.5],[59.5,25.5]],
  radar: [[60,10]],
  airfield: [[51.5,7.5]],
  shipyard: [[55.5,25.5]],
  depot: [[59,21]],
  bunker: [[48.5,20.5]],
  beamTower: [[51.5,23.5],[55.5,21.5]],
  flak: [[54.5,18.5]],
  lab: [[62,13]],
  siegeGun: [[54,20]], superweapon: [[56.5,5.5]], phaseLab: [[65.5,21.5]]
}

function chooseSite(g,s,type,count) {
  const forward=g.entities.filter(e=>e.owner===s.owner && e.type==='hq' && living(e))[1]
  const dispersed=g.superWeapons&&g.factions[s.enemy]==='soviet'
  const fallback=sitePlans[type][count]||sitePlans[type][0]
  const [xPlan,yPlan]=type==='shipyard'&&g.seed===1?[52.5,28.5]:
    dispersed&&type==='superweapon'?[46.5,4.5]:
    dispersed&&type==='power'&&count>1?[[64,25],[47,8],[47,21],[68,5]][count%4]:fallback
  const offset=DEFS[type].size%2/2
  const {x:x0,y:y0}=forward && ['bunker','depot'].includes(type) ? {x:forward.x-3+offset,y:forward.y+3+offset} :
    atBase(g,s.owner,SIZE-xPlan,SIZE-yPlan)
  for (let r=0;r<14;r++) for (let dx=-r;dx<=r;dx++) for (let dy=-r;dy<=r;dy++) {
    if (Math.max(Math.abs(dx),Math.abs(dy))!==r) continue
    const x=x0+dx,y=y0+dy
    if (!canPlace(g,s.owner,type,x,y)) continue
    if (r<6 && g.entities.some(e=>building(e) && Math.max(Math.abs(x-e.x),Math.abs(y-e.y))<
        (DEFS[type].size+DEFS[e.type].size)/2+1)) continue
    return {x,y}
  }
}

// Closing one square is safe if its open cardinal neighbours can still
// reach each other. Our pathfinder forbids cutting across a blocked corner.
// A bounded local proof rejects long detours as well as completely sealed
// exits, even when an ally has already built against this side of the base.
function keepsLane(s,x,y){
  const n=s.size,key=tile(s,x,y),dirs=[1,-1,n,-n]
  const open=(i,j)=>j>=0&&j<s.blocked.length&&!s.blocked[j]&&Math.abs(j%n-i%n)<=1
  const neighbours=dirs.map(d=>key+d).filter(i=>open(key,i))
  if(neighbours.length<2)return false
  const seen=new Set([key,neighbours[0]]),queue=[neighbours[0]]
  for(const i of queue){
    for(const d of dirs){
      const j=i+d
      if(seen.has(j)||!open(i,j)||Math.abs(j%n+.5-x)>4||Math.abs(Math.floor(j/n)+.5-y)>4)continue
      seen.add(j)
      queue.push(j)
    }
    if(neighbours.every(j=>seen.has(j)))return true
  }
  return false
}

// Short parapets back up the front line; never make a closed ring. Retest
// each cell as it leaves the regular defence queue. Do not auto-link across
// a gate, cover a loading berth or build on an active harvester route.
function parapet(g,ai){
  const s=runtime.get(g),owner=ai.owner
  const friends=g.entities.filter(e=>living(e)&&allied(e.owner,owner,g))
  const priority=['superweapon','phaseLab','hq','power','lab','radar']
  const sites=friends.filter(e=>e.owner===owner&&priority.includes(e.type))
    .sort((a,b)=>priority.indexOf(a.type)-priority.indexOf(b.type))
  const logistics=friends.filter(e=>producerTypes.includes(e.type)||e.type==='refinery')
  const routes=new Set()
  for(const truck of friends)if(truck.type==='harvester'){
    for(const i of s.orders.get(truck.id)?.path??[])routes.add(i)
  }
  const front=atBase(g,ai.enemy)
  for(const site of sites){
    const size=DEFS[site.type].size,r=size/2+.5
    const sx=Math.sign(front.x-site.x)||1,sy=Math.sign(front.y-site.y)||1
    const axes=[[sx,0],[0,sy]]
    if(Math.abs(front.y-site.y)>Math.abs(front.x-site.x))axes.reverse()
    const offsets=size===2?[-.5,.5]:size===3?[0,-1,1]:[.5,-.5,1.5,-1.5]
    for(const [a,b] of axes){
      // Bias an odd number of panels toward the incoming diagonal.
      const positions=offsets.map(t=>({x:site.x+a*r+Math.abs(b)*sx*t,y:site.y+b*r+Math.abs(a)*sy*t}))
      const occupied=positions.filter(p=>friends.some(w=>w.type==='wall'&&distance2(w,p)<.1)).length
      if(occupied>=Math.min(3,size))break
      for(const p of positions){
        if(!canPlace(g,owner,'wall',p.x,p.y)||routes.has(tile(g,p.x,p.y)))continue
        if(logistics.some(e=>Math.max(Math.abs(e.x-p.x),Math.abs(e.y-p.y))<=DEFS[e.type].size/2+1))continue
        if(keepsLane(s,p.x,p.y))return {...p,single:true}
      }
      if(occupied)break
    }
  }
}

function aiWalls(g,ai,count,reserve){
  const p=g.players[ai.owner]
  if(g.time<14||g.time<(ai.nextWall||0)||!count('hq')||!count('barracks')||!count('harvester')||
     p.defenseQueue.length||p.power<p.used||p.money<reserve+850)return
  const cap=ai.ai==='easy'?5:ai.ai==='hard'?14:10
  // Reserve construction room for the two strategic sites on long matches.
  const later=ai.ai==='easy'||!g.superWeapons ? 0 : 2*['superweapon','phaseLab'].filter(t=>!count(t)).length
  if(count('wall')>=Math.min(cap-later,count('lab')?cap:count('factory')?6:3))return
  ai.nextWall=g.time+(ai.ai==='easy'?10:4)
  if(parapet(g,ai))command(g,ai.owner,{kind:'build',type:'wall'})
}

function aiBuild(g,s,policy,count,danger) {
  const p=g.players[s.owner], queued=p.buildQueue[0],defense=p.defenseQueue[0]
  if (defense?.progress===1) {
    const spot=defense.type==='wall'?parapet(g,s):chooseSite(g,s,defense.type,count(defense.type))
    command(g,s.owner,spot ? {kind:'place',queue:'defense',...spot} : {kind:'cancel',queue:'defense',index:0})
  }
  if (queued) {
    if (queued.progress===1) {
      const spot=chooseSite(g,s,queued.type,count(queued.type))
      command(g,s.owner,spot ? {kind:'place',queue:'build',...spot} : {kind:'cancel',queue:'build',index:0})
    }
    return 0
  }
  if (!count('hq')) return 0
  const have=t=>count(t)||Number(defense?.type===t)
  // A wall can change the army mix, but should not fast-track a normal
  // opponent through radar and aviation before the first wave.
  const rush=s.ai!=='normal' && policy.screen
  const stormPlan=g.superWeapons && g.factions[s.owner]==='allies'
  const research=policy.lab??policy.radar+(stormPlan?20:30)
  const aviation=count('shipyard') || policy.screen&&!policy.screen.guards.length ||
    s.nation.special==='falcon' || s.nation.special==='para'
  let next
  if (!count('power') || p.used>p.power) next='power'
  else if (!count('refinery')) next='refinery'
  else if (!count('barracks')) next='barracks'
  else if (danger && !have('turret')) next='turret'
  else if (!count('factory')) next='factory'
  else if (!have('turret')) next='turret'
  else if (count('refinery')<policy.mines && (count('refinery')<2 || g.time>135)) next='refinery'
  else if (policy.regroup&&count('radar')) return 0
  else if (policy.regroup&&g.time>=policy.radar&&!count('radar'))next='radar'
  else if (!isLand(g.seed) && !count('shipyard') && g.time>policy.radar*.74) next='shipyard'
  else if ((rush||g.time>policy.radar) && !count('radar')) next='radar'
  else if (rush && !count('airfield') && count('radar') && !rush.guards.length) next='airfield'
  else if (danger && DEFS[danger.type].flying && !have('flak')) next='flak'
  else if (s.nation.special==='siegeGun' && count('radar') && !have('siegeGun') && !defense && g.time>=policy.air) next='siegeGun'
  else if (stormPlan && count('radar') && g.time>=research && !count('lab')) next='lab'
  else if (aviation && count('radar') && !count('airfield') && g.time>=policy.air*.8) next='airfield'
  else if (count('radar') && g.time>=research && !count('lab')) next='lab'
  else if (policy.airOrder) return 0
  else if (g.superWeapons!==false && count('lab') && g.time>(policy.silo??policy.air+16) && !have('superweapon')) next='superweapon'
  else if (g.superWeapons && count('lab') && count('superweapon') &&
    g.time>(policy.phase??policy.air+38) && !have('phaseLab') && !defense && !danger && g.time>=(s.investUntil||0) &&
    (p.money>=defFor(g,s.owner,'phaseLab').cost+500 || s.expanded || g.time>policy.air+178)) next='phaseLab'
  else if (g.time<s.investUntil&&!s.counter&&!s.expanded&&!count('mcv'))return 0
  else if ((g.mode==='coop' || g.time>90 && p.money>2000) && count('barracks')<2) next='barracks'
  else if (have('turret')<policy.guns&&!defense) next='turret'
  else if (g.time>policy.air && !count('airfield')) next='airfield'
  else if ((g.mode==='coop' || g.time>120 && p.money>2200) && count('factory')<2) next='factory'
  else if (g.time>policy.air && !count('depot')) next='depot'
  else if (!have('bunker') && g.time>policy.air+30) next='bunker'
  else if (!have('flak') && g.time>policy.air+50) next='flak'
  else if(g.factions[s.owner]==='allies'&&count('radar')&&have('beamTower')<Math.min(policy.guns,2)&&g.time>policy.air+85)next='beamTower'
  if (!next || defense && DEFENSE.includes(next)) return 0
  if (p.power+defFor(g,s.owner,next).power<p.used) next='power'
  return command(g,s.owner,{kind:'build',type:next})===true ? 0 : defFor(g,s.owner,next).cost
}

// Keep a separate fleet budget so a stream of inexpensive infantry cannot
// indefinitely postpone the landing craft or its escort. All purchases still
// use the ordinary build queues, prerequisites, money and global unit cap.
function aiTrain(g,s,policy,count,reserve,airThreat,seaThreat,demand) {
  const p=g.players[s.owner]
  const stalled=s.breach&&!policy.regroup
  const counter=stalled?null:s.counter?.kind
  if(policy.airOrder){
    const type=policy.airOrder,d=defFor(g,s.owner,type)
    if(p.money<reserve+d.cost)return
    if(!p[queueFor(type)+'Queue'].length && command(g,s.owner,{kind:'train',type})===true){
      if(type==='falcon')s.nextSpecial=g.time+d.time+12
      if(type==='fighter')s.nextFlight=g.time+58
      if(type==='carrier')s.firstCarrier=true
    }
  }
  // With a secure home front, save part of a surplus for a second HQ.
  // A raid immediately frees the budget. A short time limit prevents
  // the AI waiting forever when its ore field runs dry.
  if (count('factory') && !count('mcv') && count('harvester')) {
    const cost=type=>defFor(g,s.owner,type).cost
    const rebuild=!count('hq')
    const expand=count('lab')&&!s.expanded&&!policy.regroup&&!s.counter&&g.time>policy.air&&
      (s.nation.special!=='falcon'||s.nextSpecial)&&count('harvester')>=count('refinery')
    const budget=reserve+cost('mcv')+(rebuild?0:cost('tank')+cost('rocket'))
    if ((rebuild||expand)&&!p.vehicleQueue.length&&p.money>=budget){
      command(g,s.owner,{kind:'train',type:'mcv'})
    }else if(expand&&!g.control&&!g.mission&&!g.fleetStart&&s.ai!=='easy'&&
        (!g.superWeapons||count('superweapon'))&&committed(g,s.owner)>=18&&p.money>=1800){
      if(g.time>=(s.nextInvestment||0)){
        s.investUntil=g.time+(s.ai==='normal'?85:55)
        s.nextInvestment=g.time+100
      }
      if(g.time<s.investUntil)return
    }
  }
  const target=policy.max-(s.nextSupport ? 0 : DROP_GROUP.length)
  // Budget the next air wing or siege battery before replacing a lost boat.
  // Reserve credits once, including when the vehicle line is already busy.
  const airMission=count('airfield')&&count('lab')&&!count('fighter')&&
    (g.fleetStart||stalled&&seaThreat)&&g.time>=(s.nextFlight||0)
  const battery=stalled&&count('radar')&&count('factory')&&count('arty')<(s.encircle?4:2)&&
    (count('tank')>=1||s.encircle&&count('arty')<2)
  const lineBreaker=g.factions[s.owner]==='allies'&&count('lab')&&count('factory')&&
    count('assault')<2&&count('tank')>0&&g.time>=policy.first&&
    (!count('shipyard')||count('carrier')||g.fleetStart||stalled)
  const response=counter==='air'&&count('aa')<3?'aa':
    counter==='infantry'&&count('radar')&&count('arty')<3?'arty':
    counter==='armor'&&count('tank')<5?'tank':null
  // On a fleet opening, reserve the first shore-based sortie as soon as
  // the runway opens. Distant sightings must not monopolize the shared
  // vehicle line with replacement tanks while the carrier goes unescorted.
  const coverFleet=airMission&&g.fleetStart&&!s.nextFlight&&
    (!policy.regroup||p.money>=reserve+defFor(g,s.owner,'fighter').cost+900)
  // Build a balanced fire section before ordering more direct-fire armour.
  const firePlan=policy.screen && !policy.regroup
  const batteryGoal=firePlan&&count('radar')&&count('factory')&&count('arty')<2
  const strikeWing=firePlan&&!policy.screen.guards.length&&count('airfield')&&
    !count('fighter')&&!count('heli')&&!count('falcon')
  const siegeOrder=batteryGoal&&!count('arty')?'arty':strikeWing?(count('lab')?'fighter':'heli'):batteryGoal?'arty':null
  const priority=coverFleet?'fighter':siegeOrder||
    (response&&count('factory')?response:
    airMission?'fighter':s.encircle&&battery?'arty':lineBreaker?'assault':battery?'arty':null)
  if(priority&&count('harvester')>=count('refinery')&&!p.vehicleQueue.length){
    const cost=defFor(g,s.owner,priority).cost
    if(p.money>=reserve+cost){
      if(command(g,s.owner,{kind:'train',type:priority})===true&&priority==='fighter')s.nextFlight=g.time+58
    }else reserve+=cost
  }
  const fleetSize=g.entities.filter(e=>e.owner===s.owner && DEFS[e.type].naval).length
  const openSea=g.fleetStart&&s.ai!=='easy'
  const fleetLimit=openSea?5:stalled?(seaThreat?3:1):4+policy.squad
  if (!policy.regroup && !p.navyQueue.length && count('shipyard') && fleetSize<fleetLimit) {
    const orders=[
      // Replace the air wing while it still has cover. Waiting for every
      // lost small boat first can starve the deck budget indefinitely.
      ...(openSea ? ['destroyer','carrier','submarine','transport','cruiser'] : []),
      ...(seaThreat ? ['destroyer','submarine'] : []),
      'transport','destroyer','submarine','carrier','cutter','cruiser'
    ]
    // Save the cost of the deck group rather than spending it on a
    // cruiser immediately before the runway opens.
    const deck=!count('carrier') && count('destroyer') && count('submarine') &&
      (count('airfield') || p.buildQueue.some(job=>job.type==='airfield'))
    const type=deck ? 'carrier' : orders.find(type=>!count(type) && defFor(g,s.owner,type).requires.every(count)) ||
      (seaThreat && count('submarine')<policy.squad ? 'submarine' : count('destroyer')<policy.squad ? 'destroyer' : null)
    if (type) {
      const {cost}=defFor(g,s.owner,type)
      if (p.money>=reserve+cost) command(g,s.owner,{kind:'train',type})
      else reserve+=cost
    }
  }
  // An entrenched opponent may leave the ground force at its soft cap.
  // Keep one aircraft available to support the strike group in that case.
  if (count('carrier') && count('airfield') && !count('heli') && !count('fighter') &&
      !p.vehicleQueue.length && p.money>=reserve+1700) {
    command(g,s.owner,{kind:'train',type:airThreat && count('lab') ? 'fighter' : 'heli'})
  }
  // Field one specialist after the unlock. A concentration of visible
  // counters can justify extra crews. Replacements cost time and money.
  const special=s.nation.special, def=DEFS[special]
  const unlocked=def.kind==='unit' && count(def.producer) && def.requires.every(count)
  const wanted=unlocked && count(special)<demand && g.time>=(s.nextSpecial||0)
  if (wanted && !p[queueFor(special)+'Queue'].length && p.money>=reserve+def.cost &&
      count('harvester')>=count('refinery') && (!airThreat || count('aa') || count('rocket'))) {
    if (command(g,s.owner,{kind:'train',type:special})===true) s.nextSpecial=g.time+def.time+(special==='para'?28:12)
  }
  if (firePlan && count('barracks') && !p.unitQueue.length && count('rocket')<policy.squad+2 &&
      p.money>=reserve+defFor(g,s.owner,'rocket').cost)command(g,s.owner,{kind:'train',type:'rocket'})
  if (committed(g,s.owner)>=target) return
  // Run both lines, but keep cash for the next vehicle instead of exhausting
  // a narrow mining income on riflemen before each tank can be ordered.
  if (!p.vehicleQueue.length && (count('factory') || count('airfield'))) {
    const cycle=stalled ? ['tank','assault','arty','tank','aa','assault','heli'] :
      count('lab') ? ['assault','arty','fighter','tank','aa','heli','assault'] :
      s.siege ? ['arty','tank','heli','arty','scout','tank'] :
      ['tank','scout','tank','arty','heli','tank','arty','heli']
    const priority=count('harvester')<count('refinery') ? 'harvester' :
      airThreat && count('aa')<3 ? 'aa' : cycle[(s.vehicles||0)%cycle.length]
    for (const type of new Set([priority,'tank','scout','heli'])) {
      const {cost,producer,requires}=defFor(g,s.owner,type)
      if (!count(producer) || !requires.every(count)) continue
      if (p.money<cost+reserve) {
        reserve=Math.max(reserve,cost)
        continue
      }
      if (command(g,s.owner,{kind:'train',type})===true) {
        s.vehicles=(s.vehicles||0)+1
        break
      }
    }
  }
  if (p.unitQueue.length || committed(g,s.owner)>=target || !count('barracks')) return
  const fireSupport=g.factions[s.owner]==='soviet'?'mortar':'rocket'
  const recruits=counter==='armor'||counter==='air'?['rocket','rocket','rifle']:
    counter==='infantry'&&count('factory')?[fireSupport,'rifle',fireSupport,'rocket']:
    stalled&&count('lab')?['rocket','commando',fireSupport,'heavy']:
    count('lab') ? ['rocket',fireSupport,'heavy','rifle','commando','heavy'] :
    count('factory') && g.time>policy.first ? ['rocket',fireSupport,'rifle'] : ['rocket','rifle','rifle']
  const intercept=g.control&&s.ai!=='easy'&&g.beacon.owner!==s.team&&count('rocket')<3
  const recruit=intercept || airThreat && count('rocket')<6 ? 'rocket' : recruits[(s.recruits||0)%recruits.length]
  if (p.money>=defFor(g,s.owner,recruit).cost+reserve && command(g,s.owner,{kind:'train',type:recruit})===true)
    s.recruits=(s.recruits||0)+1
}

// Diversify after local ore depletion. One truck stays with the mine, the
// other may try a distant deposit marked on the same map as the player.
// Remember attempted destinations, not unseen ore amounts or enemy positions.
function aiProspect(g,s,own,spotted){
  if(!s.encircle||g.time<(s.nextProspect||0))return
  s.nextProspect=g.time+15
  const trucks=own.filter(e=>e.type==='harvester'&&e.order==='harvest')
  const truck=trucks.find(e=>!e.goal&&!e.cargo&&!e.unloadBlocked)
  if(!truck||!trucks.some(e=>e!==truck&&distance2(e,s.home)<sq(17)))return
  const state=runtime.get(g),probes=s.probes??=[]
  let best=Infinity,goal
  for(const ore of g.ores){
    const d=distance2(ore,s.home)
    if(d<sq(15)||d>sq(g.size*.62)||!knownOre(g,state,s.owner,ore))continue
    const score=d*(ore.kind==='gem'?.58:1)
    if(score>=best||probes.some(p=>distance2(ore,p)<sq(4)))continue
    if(spotted.some(e=>distance2(e,ore)<sq(12)&&DEFS[e.type].range))continue
    best=score
    goal=ore
  }
  if(!goal){s.probes=[];return}
  probes.push({x:goal.x,y:goal.y})
  command(g,s.owner,{kind:'harvest',ids:[truck.id],x:goal.x,y:goal.y})
}

// Recover from a raid on the economy before spending the remaining credits
// on combat troops. A new refinery includes a truck if the factory was lost.
function aiRecovery(g,s,count,sites) {
  const p=g.players[s.owner]
  if (count('refinery') && count('harvester')) return false
  if (!g.ores.some(o=>knownOre(g,runtime.get(g),s.owner,o))) return false
  const train=count('refinery') && count('factory')
  if (!train && !count('hq')) return false
  const type=train ? 'harvester' : count('power') ? 'refinery' : 'power'
  if (p.vehicleQueue[0]?.type==='harvester' || p.buildQueue[0]?.type==='refinery' ||
      (!count('power') && p.buildQueue[0]?.type==='power')) return true
  const cost=defFor(g,s.owner,type).cost
  const surplus=['phaseLab','superweapon','lab','depot','shipyard','flak','beamTower','siegeGun','bunker','airfield','radar','turret','power','refinery','barracks']
  const sellable=sites.filter(e=>surplus.includes(e.type) &&
    (!['power','refinery'].includes(e.type) || count(e.type)>1))
    .sort((a,b)=>surplus.indexOf(a.type)-surplus.indexOf(b.type))
  const value=e=>Math.floor(defFor(g,s.owner,e.type).cost*.5*e.hp/defFor(g,s.owner,e.type).hp)
  const funds=[...p.unitQueue,...p.vehicleQueue,...p.navyQueue,...p.buildQueue,...p.defenseQueue].reduce((sum,item)=>sum+defFor(g,s.owner,item.type).cost,p.money)
  if (sellable.reduce((sum,e)=>sum+value(e),funds)<cost) return false
  if (p.unitQueue.length) command(g,s.owner,{kind:'cancel',queue:'unit',index:0})
  if (p.vehicleQueue.length) command(g,s.owner,{kind:'cancel',queue:'vehicle',index:0})
  if (p.navyQueue.length) command(g,s.owner,{kind:'cancel',queue:'navy',index:0})
  if (p.buildQueue.length) command(g,s.owner,{kind:'cancel',queue:'build',index:0})
  if (p.defenseQueue.length) command(g,s.owner,{kind:'cancel',queue:'defense',index:0})
  for (const site of sellable) {
    if (p.money>=cost) break
    command(g,s.owner,{kind:'sell',ids:[site.id]})
  }
  command(g,s.owner,{kind:train ? 'train' : 'build',type})
  return true
}

function scoutGrid(size,enemyBase) {
  const width=Math.floor(size/10), stride=size/width
  return Array.from({length:width*width},(_,i)=>({
    x:(.5+i%width)*stride,y:(.5+Math.floor(i/width))*stride
  })).sort((a,b)=>distance2(a,enemyBase)-distance2(b,enemyBase))
}

function coversBeacon(e,b) {
  return !DEFS[e.type].flying && (distance2(e,b)<=sq(BEACON_RADIUS) ||
    (e.goal && distance2(e.goal,b)<=sq(BEACON_RADIUS)))
}

// In control matches keep a garrison, reinforcing earlier when the point falls.
// Only the public station state and orders of our own troops are used here.
function aiControl(g,s,policy,troops,reserve) {
  const b=g.beacon
  if (s.lastOwner===s.team && b.owner!==s.team) s.nextRecon=Math.min(s.nextRecon,g.time+policy.think)
  s.lastOwner=b.owner
  if (g.time<s.nextRecon) return
  if(b.owner===s.team&&!b.contested&&b.capturing!==null&&s.ai!=='hard')return
  const pressure=b.owner!==s.team || b.contested || b.capturing!==null
  const defenders=troops.filter(e=>coversBeacon(e,b))
  const contested=pressure&&s.ai!=='easy'
  const needed=policy.squad*2+1+(pressure ? policy.squad+1 : 0)+(contested?4:0)-defenders.length
  if (needed<=0) return
  const squad=reserve.filter(e=>!coversBeacon(e,b))
    .slice(0,Math.min(needed,policy.squad+2))
  if (!squad.length) return
  // Send a blocking vehicle inside the ring first, but let slower infantry
  // form a second line before a counterattack on a fortified relay.
  if(contested&&b.owner!==s.team&&squad.length===1&&defenders.length===0&&
      (g.control.scores[b.owner]||0)<90&&g.time<(s.assembleUntil??=g.time+6))return
  s.assembleUntil=undefined
  // Push one unit inside the ring to stop the enemy clock while escorts fight
  // on the approach. Attack-move alone can leave the entire force outside.
  if (pressure && !defenders.length) {
    const lead=squad.find(e=>e.type==='tank') || squad[0]
    command(g,s.owner,{kind:'move',ids:[lead.id],x:b.x,y:b.y})
  }
  const ids=squad.filter(e=>e.order==='guard').map(e=>e.id)
  if (ids.length) command(g,s.owner,{kind:'attackMove',ids,x:b.x,y:b.y})
  s.nextRecon=g.time+policy.reinforce*(contested ? .43 : 1)
}

// A public parachute warning is a chance to cut off the reinforcements.
// Send a small reserve to the approach, leaving a defender in the ring.
// Selection uses only our own units and the same warning seen by a human.
function aiInterceptDrop(g,s,troops) {
  if(!g.control||s.ai==='easy')return
  const b=g.beacon
  for(const strike of g.strikes){
    if(!airlift(strike.kind)||allied(strike.owner,s.owner,g)||distance2(strike,b)>sq(12))continue
    if(s.lastDropWarning>=strike.id)continue
    s.lastDropWarning=strike.id
    const guard=troops.find(e=>distance2(e,b)<=sq(BEACON_RADIUS)&&!DEFS[e.type].flying)
    const score=e=>Math.sqrt(distance2(e,strike))/defFor(g,s.owner,e.type).speed
    const reserve=troops.filter(e=>e!==guard&&e.order!=='attack'&&e.order!=='move'&&
      !DEFS[e.type].airOnly&&!DEFS[e.type].flying&&score(e)<=10)
      .sort((a,c)=>score(a)-score(c)).slice(0,s.ai==='hard'?3:2)
    // Approach from the inside, so bait drops cannot lure the whole line
    // away from the objective. Assault stops at first contact.
    const x=strike.x*.6+b.x*.4,y=strike.y*.6+b.y*.4
    if(reserve.length&&command(g,s.owner,{kind:'attackMove',ids:reserve.map(e=>e.id),x,y})===true){
      const orders=runtime.get(g).orders
      for(const e of reserve)orders.get(e.id).cover={x:strike.x,y:strike.y,until:strike.time+8}
      s.interceptions=(s.interceptions||0)+1
    }
    if(g.players[s.owner].charge>=80&&(!reserve.length||s.ai==='hard')&&
      command(g,s.owner,{kind:'barrage',x:strike.x,y:strike.y})===true){
      s.interdictFire=(s.interdictFire||0)+1
      s.nextSupport=g.time+18
    }
    if(b.owner!==s.team)s.nextRecon=Math.min(s.nextRecon??Infinity,g.time+2)
  }
}

// Send a small reconnaissance party well before committing the main force.
// The centre is public, so no knowledge of hidden enemy positions is needed.
function aiRecon(g,s,policy,troops) {
  // In the timed mode, keep the first scouting run early enough that both
  // sides have a chance to intervene before most of the clock has elapsed.
  const scout=g.control ? (s.ai==='easy'?16:s.ai==='hard'?0:4) : policy.scout
  if (g.time<scout) return
  const b=g.beacon
  if(b.disabled){
    if(g.time<(s.nextRecon||0))return
    const scout=troops.find(e=>e.type==='scout'&&e.order==='guard')
    const unit=scout||troops.find(e=>e.type==='rifle'&&e.order==='guard')
    if(!unit)return
    // Alternating observation posts give an incoming mass a chance to be
    // spotted even on a map with no central objective. Raid on the old clock.
    const raid=g.time>=policy.raid
    const right=(s.reconLeg||0)%2
    const point=raid ? atBase(g,s.enemy,right?19.5:22.5,right?49.5:58.5) :
      atBase(g,s.owner,right?14.5:30.5,right?36.5:45.5)
    if(command(g,s.owner,{kind:'move',ids:[unit.id],...point})===true){
      s.reconLeg=(s.reconLeg||0)+1
      s.nextRecon=raid?g.time+policy.support:Math.min(policy.raid,g.time+24)
    }
    return
  }
  const reserve=troops.filter(e=>e.order==='guard' && !DEFS[e.type].flying)
    .sort((a,c)=>distance2(a,b)-distance2(c,b))
  // On a timed objective the raiders depart from home, leaving the garrison
  // intact. Set off a little earlier to cover the longer route.
  const secure=g.control ? (b.owner===s.team && b.capturing===null || b.capturing===s.team && b.progress>=.5) : b.owner===s.team
  if (!s.raided && g.time>=policy.raid-(g.control?10:0) && secure && !b.contested) {
    s.raided=true
    const ids=reserve.filter(e=>e.type==='scout'||e.type==='rifle')
      .filter(e=>!g.control || !coversBeacon(e,b))
      .slice(0,policy.squad).map(e=>e.id)
    if (ids.length) command(g,s.owner,{kind:'move',ids,...atBase(g,s.enemy,20.5,50.5)})
    return
  }
  if (g.control && s.nextRecon) return aiControl(g,s,policy,troops,reserve)
  if (b.owner===s.team || g.time<(s.nextRecon||0)) return
  const team=reserve.filter(e=>distance2(e,b)>sq(BEACON_RADIUS))
  // The fast vehicle claims the initial lead. Follow-ups bring heavier guns.
  if (!s.nextRecon) team.sort((a,c)=>defFor(g,c.owner,c.type).speed-defFor(g,a.owner,a.type).speed)
  const ids=team.slice(0,policy.squad+(g.control&&s.ai!=='easy'?3:1)).map(e=>e.id)
  if (ids.length) {
    if(g.control&&s.ai!=='easy'){
      command(g,s.owner,{kind:'move',ids:ids.slice(0,1),x:b.x,y:b.y})
      command(g,s.owner,{kind:'attackMove',ids:ids.slice(1),x:b.x,y:b.y})
    }else command(g,s.owner,{kind:'move',ids,x:b.x,y:b.y})
    s.nextRecon=g.time+(g.control ? policy.reinforce : policy.support)
  }
}

function aiSupport(g,s,policy,spotted,troops,threat) {
  const p=g.players[s.owner]
  const objective=g.control&&s.ai!=='easy'
  const follow=g.time<(s.stormUntil||0)
  if (p.charge<SUPPORT.drop.cost || !follow&&g.time<(s.nextSupport??(objective?20:policy.support))) return
  // Two computers on the same clock otherwise drop crews on top of each
  // other or fire simultaneous barrages at the same group of defenders.
  if (g.strikes.some(strike=>allied(strike.owner,s.owner,g))) {
    s.nextSupport=g.time+policy.support/4
    return
  }
  const usa=s.nation.special==='para' && owns(g,s.owner,'airfield')
  const relay=g.beacon.owner===s.team
  const next=objective?18:relay&&s.breach?21:policy.support
  // Reserve enough charge to reinforce the relay once with the national
  // airborne squad, even if the starting army reached its tactical target.
  // The normal population cap and visible landing requirements still apply.
  const firstFlight=usa && !s.airborne && !threat && (!objective||g.beacon.owner===s.team)
  if(firstFlight && p.charge<SUPPORT.paradrop.cost)return
  // Once the front reaches a surveyed site, land behind its guns. At
  // least one scout must have made it there and still be providing sight.
  if(s.breach&&!threat){
    const sites=spotted.filter(e=>['power','refinery','hq','factory'].includes(e.type))
      .sort((a,b)=>distance2(a,s.home)-distance2(b,s.home))
    const kind=usa&&!s.airborne&&p.charge>=SUPPORT.paradrop.cost?'paradrop':'drop'
    for(const site of sites.slice(0,2)){
      const angle=Math.atan2(site.y-s.home.y,site.x-s.home.x)
      for(const offset of [0,1.5,-1.5,Math.PI]){
        const x=site.x+4*Math.cos(angle+offset),y=site.y+4*Math.sin(angle+offset)
        if(command(g,s.owner,{kind,x,y})===true){
          if(kind==='paradrop')s.airborne=true
          s.nextSupport=g.time+next
          return
        }
      }
    }
  }
  // Prefer groups over individual targets. Avoid wasting an expensive salvo
  // on a moving scout or an airborne formation.
  const targets=spotted.filter(e=>!DEFS[e.type].flying && e.type!=='wall')
  // Keep one salvo ready after reconnaissance confirms a large gathering;
  // release it as the column reaches the defensive line.
  if(s.counter?.strength>=9&&!threat&&!firstFlight&&!s.breach&&g.time<policy.first)return
  if(s.breach&&!threat&&g.time>=(s.nextWave??0)-25&&g.time<=(s.nextWave??0)+10&&!follow)return
  if (!firstFlight && p.charge>=SUPPORT.barrage.cost && targets.length) {
    let best=null, power=0
    for (const e of targets) {
      const score=targets.reduce((value,t)=>distance2(t,e)>sq(3) ? value :
        value+(t.moving ? (threat&&s.counter?.kind? .55:.2) : building(t) ? (t.disabledUntil>g.time?3:1.25) : 1),0)
      if (score>power) { best=e; power=score }
    }
    if (power>=1.25 || p.charge>=100 && power>=1) {
      if (command(g,s.owner,{kind:'barrage',x:best.x,y:best.y})===true) {
        s.nextSupport=g.time+next
        return
      }
    }
  }
  const delivery=usa && (!s.airborne||troops.some(e=>isTank(e.type))&&!threat) && p.charge>=SUPPORT.paradrop.cost ? 'paradrop':'drop'
  if (!firstFlight && troops.length+airlift(delivery).length>policy.max) return
  if (!firstFlight && targets.length && !threat && p.charge<SUPPORT.barrage.cost && (!objective||g.beacon.owner!==s.team)) return
  const centre=g.beacon
  const nearBase=atBase(g,s.owner,19.5,52.5)
  if(objective&&!threat&&centre.owner!==s.team&&!visible(g,s.owner,centre.x,centre.y)){
    // Save a barrage until the first scout gets a view of an entrenched
    // enemy. Blind drops in a rear reserve turn into a staggered trickle.
    if(g.time<90||troops.length>5)return
  }
  const focus=threat||centre.disabled ? nearBase : centre
  const locations=[focus,...troops].sort((a,b)=>distance2(a,focus)-distance2(b,focus))
  for (const e of locations) {
    if (command(g,s.owner,{kind:delivery,x:e.x,y:e.y})===true) {
      if(delivery==='paradrop')s.airborne=true
      s.nextSupport=g.time+next
      return
    }
  }
}

function avoidBarrage(g,s,troops,own) {
  if (s.ai==='easy') return
  const grid=runtime.get(g)
  if(s.evacuations?.length){
    s.evacuations=s.evacuations.filter(plan=>{
      if(plan.resume>g.time)return true
      const truck=own.find(e=>e.id===plan.id)
      if(truck)command(g,s.owner,{kind:'harvest',ids:[truck.id],x:plan.x,y:plan.y})
      return false
    })
  }
  for (const strike of g.strikes) {
    const {radius,friendlyFire}=strikeFor(g,strike.kind,strike.owner)
    if (airlift(strike.kind) || (!friendlyFire && allied(strike.owner,s.owner,g)) || strike.id===s.dodged) continue
    const remaining=strike.time-g.time
    if (remaining>(friendlyFire?4.95:s.ai==='hard'?2.4:1.75)) continue
    s.dodged=strike.id
    const endangered=troops.filter(e=>(strike.kind==='super'||!DEFS[e.type].flying) && distance2(e,strike)<=sq(radius))
    if(friendlyFire){
      for(const e of own){
        if(e.type==='harvester'&&e.order==='harvest'&&distance2(e,strike)<=sq(radius))endangered.push(e)
      }
    }
    for (const e of endangered) {
      // Try the nearest exit first, then rotate until a traversable tile is found.
      const angle=Math.atan2(e.y-strike.y,e.x-strike.x)
      for (const turn of [0,1,-1,2,-2,3,-3,4]) {
        const theta=angle+turn*Math.PI/4
        const x=strike.x+Math.cos(theta)*(radius+1.5), y=strike.y+Math.sin(theta)*(radius+1.5)
        if (!validPoint(g,x,y) || movementGrid(grid,DEFS[e.type])?.[tile(g,x,y)]) continue
        if(e.type==='harvester'){
          s.evacuations??=[]
          s.evacuations.push({id:e.id,resume:strike.time+.25,x:e.goal?.x??e.x,y:e.goal?.y??e.y})
        }
        command(g,s.owner,{kind:'move',ids:[e.id],x,y})
        break
      }
    }
  }
}

// Water approaches are fixed map features. Human buildings and troops are
// never inspected to pick a beach. The amphibious leg can cross land as
// well, so steer through a point just offshore before giving the unload order.
function aiLanding(g,s,ship,own,known,spotted) {
  const grid=runtime.get(g)
  const home=atBase(g,s.owner,18.5,51.5)
  let beach=s.beach??(g.size>SIZE ? atBase(g,s.enemy,26.5,48.5) : atBase(g,s.enemy,20.5,g.seed===1 ? 46.5 : 50.5))
  const passengers=own.filter(e=>e.landedAt>=s.lastBeachTime)
  if (passengers.length) {
    const goal=known.slice().sort((a,b)=>distance2(a,beach)-distance2(b,beach))[0] || g.beacon
    command(g,s.owner,{kind:'attackMove',ids:passengers.map(e=>e.id),...goal})
  }
  s.lastBeachTime=g.time
  if (!ship || ship.order!=='guard') return
  const ids=[ship.id]
  if (ship.cargoIds?.length) {
    const first=(doctrines[s.ai]||doctrines.normal).first
    if (s.crossing!==ship.id) {
      // Time the first landing with the opening land offensive. Hold on the
      // friendly bank rather than waiting under hostile fire at the beach.
      if(g.fleetStart&&s.ai!=='easy'){
        // An exposed landing several cells inland is often fatal. Pick a
        // secondary beach from the chart, using only observed firing arcs.
        const options=[[27,48],[35,51],[24,41],[39,56]].map(([x,y])=>
          nearby(grid,atBase(g,s.enemy,x,y),1,grid.terrain)[0]).filter(Boolean)
        const guns=[...spotted.filter(e=>!building(e)),...known].filter(e=>DEFS[e.type]?.range&&!DEFS[e.type].airOnly)
        const risk=p=>guns.reduce((sum,e)=>sum+Number(distance2(p,e)<sq(defFor(g,e.owner,e.type).range+4)),0)
        beach=options.sort((a,b)=>risk(a)-risk(b)||distance2(ship,a)-distance2(ship,b))[0]??beach
      }
      const voyage=Math.sqrt(distance2(ship,beach))/defFor(g,ship.owner,ship.type).speed
      if (g.time+voyage<first-1) return
      const approach=nearby(grid,{x:beach.x,y:beach.y+(beach.y>g.size/2 ? -3 : 3)},1,grid.naval)[0]
      s.crossing=ship.id
      s.beach=beach
      if (approach) {
        command(g,s.owner,{kind:'move',ids,...approach})
        return
      }
    }
    if (g.time<first) return
    // A newly placed wall can block the planned beach. Try another tile
    // within the same approach, using the same landing checks as a player.
    for (const spot of nearby(grid,beach,12,grid.terrain)) {
      if (command(g,s.owner,{kind:'unload',ids,...spot})===true) break
    }
    return
  }
  s.crossing=s.beach=null
  if (distance2(ship,home)>sq(14)) {
    command(g,s.owner,{kind:'move',ids,...home})
    return
  }
  // One armoured vehicle and up to five infantry. Do not divert an active
  // wave or take the defenders away from the relay.
  const troops=own.filter(e=>e.order==='guard' && !DEFS[e.type].utility && !DEFS[e.type].naval &&
      !DEFS[e.type].flying && !building(e) && distance2(e,home)<sq(20))
    .sort((a,b)=>distance2(a,home)-distance2(b,home))
  const infantry=troops.filter(e=>DEFS[e.type].infantry)
  if (troops.length<2) return
  const armourPriority=e=>e.type==='tankHunter'?2:e.type==='tank'?1:0
  const armour=troops.filter(e=>!DEFS[e.type].infantry).sort((a,b)=>armourPriority(b)-armourPriority(a))
  const squad=boardingParty(g,ship,[...armour.slice(0,1),...infantry,...armour.slice(1)])
  if (squad.length) command(g,s.owner,{kind:'load',target:ship.id,ids:squad.map(e=>e.id)})
}

function aiSorties(g,s,fleet,spotted,known,policy) {
  const grid=runtime.get(g)
  // Keep allies on separate fronts instead of sending both fleets toward
  // the first human in the lobby. A visible naval contact still takes priority.
  const front=known.filter(e=>e.owner===s.enemy)
  const objectives=front.length ? front : known
  // Early ships screen their own harbour before pressing the enemy coast.
  // In fleet openings a carrier should not arrive before a novice can build.
  const targets=spotted.filter(e=>DEFS[e.type].naval || e.type==='shipyard')
  const priority=e=>e.type==='carrier' ? 3 : e.type==='transport' ? 2 : e.type==='shipyard' ? 0 : 1
  const carrier=g.fleetStart&&s.ai!=='easy'&&fleet.find(e=>e.type==='carrier')
  const screen=carrier&&fleet.find(e=>e.type==='destroyer')
  // Keep one missile ship between the deck and the nearest observed
  // threat. The other boats remain free to raid and escort a landing.
  const contact=carrier&&targets.filter(e=>e.type!=='shipyard'&&e.type!=='transport')
    .sort((a,b)=>distance2(a,carrier)-distance2(b,carrier))[0]
  for (const ship of fleet) {
    if (ship.type==='transport' || !['guard','move','stop'].includes(ship.order)) continue
    const order=grid.orders.get(ship.id)
    if (order.nextSortie>g.time) continue
    const def=defFor(g,s.owner,ship.type)
    const enemy=targets.filter(e=>acceptsTarget(ship,e,g)&&(!def.torpedoes||torpedoLine(g,ship,e))).sort((a,b)=>
      priority(b)-priority(a) || distance2(ship,a)-distance2(ship,b))[0]
    if (g.time<policy.sortie && (!enemy || distance2(enemy,s.home)>sq(22))) continue
    if(ship===screen&&g.time>=policy.sortie){
      const p=contact||carrier.goal||objectives[0]||g.beacon
      const f=Math.min(1,8/Math.max(.1,Math.sqrt(distance2(carrier,p))))
      const goal=nearby(grid,{x:carrier.x+(p.x-carrier.x)*f,y:carrier.y+(p.y-carrier.y)*f},1,grid.naval)[0]
      if(goal&&distance2(goal,ship)>4&&(!ship.goal||distance2(goal,ship.goal)>4)){
        command(g,s.owner,{kind:'move',ids:[ship.id],...goal})
      }else if(ship.order==='guard')command(g,s.owner,{kind:'stop',ids:[ship.id]})
      continue
    }
    if(ship===carrier&&contact&&distance2(ship,contact)<=sq(def.range)){
      const dist=Math.max(.1,Math.sqrt(distance2(ship,contact)))
      if(dist<def.range-(def.wing===3?2.5:4)){
        const f=(def.range-1)/dist
        const goal=nearby(grid,{x:contact.x+(ship.x-contact.x)*f,y:contact.y+(ship.y-contact.y)*f},1,grid.naval)[0]
        if(goal&&distance2(goal,ship)>2){
          command(g,s.owner,{kind:'move',ids:[ship.id],...goal})
          continue
        }
      }
      if(ship.order!=='stop')command(g,s.owner,{kind:'stop',ids:[ship.id]})
      continue
    }
    if (enemy && def.torpedoes) {
      command(g,s.owner,{kind:'attack',ids:[ship.id],target:enemy.id})
      continue
    }
    if (def.wing && enemy && distance2(ship,enemy)<=sq(def.range*.9)) {
      if(ship.order==='move')command(g,s.owner,{kind:'guard',ids:[ship.id]})
      continue
    }
    if (ship.order==='move' && !enemy || enemy && distance2(ship,enemy)<=sq(def.range)) continue
    // Submarines ambush the opponent's harbour approaches when no visible
    // vessel can be engaged. Carriers stay offshore at aircraft range.
    const harbour=atBase(g,s.enemy,16.5,46.5)
    const objective=enemy || (def.torpedoes ? harbour : objectives[ship.id%Math.max(1,objectives.length)]) || g.beacon
    let destination=objective
    if (def.wing) {
      const dist=Math.sqrt(distance2(ship,objective))
      if (dist<=def.range*.9) continue
      const f=def.range*.8/dist
      destination={x:objective.x+(ship.x-objective.x)*f,y:objective.y+(ship.y-objective.y)*f}
    }
    const goal=nearby(grid,destination,1,grid.naval)[0]
    if (!goal || distance2(ship,goal)<4) {order.nextSortie=g.time+5;continue}
    command(g,s.owner,{kind:'move',ids:[ship.id],...goal})
    grid.orders.get(ship.id).nextSortie=g.time+(ship===carrier?2:8)
  }
}

// The commander knows the spawn points. New strategic targets come only
// from shared vision and previously confirmed buildings, never hidden units.
function aiPursuit(g,s,spotted,troops,policy){
  if(g.time<policy.first||g.time<(s.nextPursuit||0)||g.control)return
  s.nextPursuit=g.time+(s.encircle?2:4)
  const air=policy.screen?[]:troops.filter(e=>e.type==='fighter')
  if(air.length){
    const defense=spotted.filter(e=>DEFS[e.type].antiAir&&!e.offline&&!(e.disabledUntil>g.time))
    const targets=spotted.filter(e=>e.type!=='wall')
    const score=t=>{
      const priority=DEFS[t.type].flying?10:t.type==='transport'||t.type==='carrier'?8:
        t.type==='harvester'||t.type==='power'?7:t.type==='shipyard'?6:2
      const cover=defense.filter(d=>distance2(t,d)<sq(weaponRange(g,d))).length
      return priority-cover*3-Math.sqrt(distance2(air[0],t))*.04
    }
    const enemy=targets.sort((a,b)=>score(b)-score(a))[0]
    if(enemy&&score(enemy)>0){
      // A distant lock would carry a whole wing through a flak screen
      // without returning fire. Engage contacts en route, and commit to
      // the actual target only after closing to weapons range.
      const direct=[],screen=[]
      for(const e of air){
        if(g.fleetStart&&distance2(e,enemy)>sq(rangeTo(g,e,enemy)))screen.push(e.id)
        else direct.push(e.id)
      }
      if(screen.length)command(g,s.owner,{kind:'attackMove',ids:screen,x:enemy.x,y:enemy.y})
      if(direct.length)command(g,s.owner,{kind:'attack',target:enemy.id,ids:direct})
    }else{
      // Scout a coast on public map coordinates, never hidden vessels.
      const scouts=air.filter(e=>e.order==='guard')
      if(scouts.length)command(g,s.owner,{kind:'attackMove',ids:scouts.map(e=>e.id),...atBase(g,s.enemy,17.5,47.5)})
    }
  }
  const assault=s.breach||g.time<(s.stormUntil||0)
  if(!assault||policy.screen)return
  const objectives=spotted.filter(t=>building(t)&&!DEFENSE.includes(t.type))
  if(!objectives.length)return
  const priority=t=>(t.disabledUntil>g.time?7:0)+(s.encircle ?
    (1-t.hp/maxHp(g,t))*8+({power:6,refinery:7,factory:5,barracks:4}[t.type]||1) :
    ({power:4,refinery:5,hq:6,factory:3}[t.type]||1))
  objectives.sort((a,b)=>priority(b)-priority(a))
  // Siege weapons hit the economy while the rest of the line screens them.
  for(const gun of troops){
    if(!['arty','assault','tank','commando','heli'].includes(gun.type)||gun.order==='attack')continue
    const reach=weaponRange(g,gun)
    const site=objectives.find(e=>distance2(e,gun)<sq(reach+(gun.type==='arty'?6:3)))
    if(site)command(g,s.owner,{kind:'attack',target:site.id,ids:[gun.id]})
  }
}

// A strategic reserve is committed only from known ground. Try a few
// different flanks, never spend a charge on friendly infantry or a bad landing.
function tacticalReserve(g,s,own,spotted){
  const owner=s.owner
  if(g.players[owner].phaseCharge<100||g.time<(s.nextPhase??0)||phaseReady(g,owner)!==true)return
  s.nextPhase=g.time+3
  const enemy=spotted.filter(e=>e.type!=='wall'&&living(e)&&!(e.ironUntil>g.time))
  if(g.factions[owner]==='soviet'){
    let best=0,chosen
    for(const a of own){
      if(!isTank(a.type)&&!['factory','hq','superweapon','phaseLab','refinery','carrier','destroyer','arty'].includes(a.type))continue
      const salvo=g.strikes.some(k=>k.kind==='super'&&distance2(k,a)<sq(superFor(g,k.owner).radius)&&
        (!allied(owner,k.owner,g)||superFor(g,k.owner).friendlyFire))
      if(!salvo&&!enemy.some(t=>DEFS[t.type].range&&distance2(a,t)<sq(10)))continue
      const plan=phasePreview(g,owner,a.x,a.y)
      if(plan.error||plan.losses.some(e=>allied(e.owner,owner,g))||
        plan.units.some(e=>!DEFS[e.type].infantry&&!allied(e.owner,owner,g)))continue
      const value=plan.units.reduce((v,e)=>v+(isTank(e.type)?5:e.type==='wall'?0:building(e)?4:2),salvo?25:0)
      if(value>best){best=value;chosen=plan}
    }
    if(chosen)command(g,owner,{kind:'phase',x:chosen.x,y:chosen.y})
    return
  }
  const priorities={superweapon:9,phaseLab:8,power:7,factory:6,refinery:5,hq:4}
  const sites=enemy.filter(t=>priorities[t.type]).sort((a,b)=>priorities[b.type]-priorities[a.type])
  if(!sites.length)return
  const groups=[]
  for(const a of own){
    if(!isTank(a.type)||a.boarding)continue
    const plan=phasePreview(g,owner,a.x,a.y)
    if(!plan.error&&plan.units.length>=2&&plan.units.every(e=>e.owner===owner&&
        !e.boarding&&(isTank(e.type)||['aa','arty','scout'].includes(e.type))))groups.push(plan)
  }
  groups.sort((a,b)=>b.units.length-a.units.length)
  for(const source of groups.slice(0,2))for(const t of sites.slice(0,3)){
    if(distance2(t,source)<sq(13))continue
    const from={x:source.x,y:source.y}
    for(const [dx,dy] of [[4,0],[-4,0],[0,4],[0,-4],[3,3],[-3,-3],[3,-3],[-3,3]]){
      const x=t.x+dx,y=t.y+dy
      if(enemy.some(a=>DEFS[a.type].range&&building(a)&&distance2(a,{x,y})<36))continue
      const field=phasePreview(g,owner,x,y,from)
      if(field.error||field.losses.length||field.units.some(e=>blockingWall(g,
        {...e,x:e.x+field.x-from.x,y:e.y+field.y-from.y},t)))continue
      if(command(g,owner,{kind:'phase',from,x,y})===true){
        command(g,owner,{kind:'attack',ids:source.units.map(e=>e.id),target:t.id})
        return
      }
    }
  }
}

function aiStrategic(g,s,fleet,spotted,own,policy) {
  tacticalReserve(g,s,own,spotted)
  const known=[...s.contacts.values()]
  if (g.superWeapons!==false && g.time>=policy.super && g.players[s.owner].superCharge>=100) {
    const {radius,friendlyFire}=superFor(g,s.owner)
    const targets=[...known,...spotted.filter(e=>!building(e)&&!e.moving)]
    // The initial generator's position is public. Avoid repeating a blind
    // strike after the opponent has had time to move its generation sites.
    if(!friendlyFire&&!known.some(e=>e.type==='power')&&g.mode!=='coop'){
      const initial=atBase(g,s.enemy,10,58)
      if(!visible(g,s.owner,initial.x,initial.y)&&!s.probedGrid){
        targets.push({...initial,type:'power'})
        s.probedGrid=true
      }
    }
    const friends=friendlyFire ? g.entities.filter(e=>allied(s.owner,e.owner,g)) : []
    let chosen, best=0
    function consider(candidate) {
      if (!validPoint(g,candidate.x,candidate.y)) return
      // Even at the edge, the blast still does a fifth of its peak damage.
      const weight=distance=>distance>radius ? 0 : radius*1.25-distance
      let score=0
      for (const target of targets){
        // The smaller storm suppresses guns and cuts repair for eight
        // seconds. Prefer a confirmed power/production cluster to a scout.
        const worth=friendlyFire?1:({power:6,superweapon:15,refinery:3,lab:2.5,factory:2,hq:2}[target.type]||1)
        score+=worth*weight(Math.sqrt(distance2(target,candidate)))
      }
      if (score<=best) return
      for (const e of friends) {
        const distance=Math.sqrt(distance2(e,candidate))
        if (distance>radius) continue
        if (e.type==='hq') return
        // Only count on retreating our own mobile forces during the warning.
        // Allied players, buildings and transports may have other orders.
        const d=defFor(g,e.owner,e.type)
        const escape=e.owner===s.owner && s.ai!=='easy' && !building(e) && !d.utility &&
          e.type!=='transport' && e.order!=='board' && !(e.disabledUntil>g.time) &&
          distance+2*d.speed>radius+1
        score-=weight(distance)*(escape ? .08 : 1)
        if (score<=best) return
      }
      best=score
      chosen=candidate
    }
    for (const target of targets) consider(target)
    // Approach from the free side of a besieged base. The garrison can
    // remain in the outer blast ring while most of our troops stay clear.
    if (friendlyFire && best<radius) {
      for (const target of known) for (let i=0;i<12;i++) {
        const angle=i*Math.PI/6,offset=radius-.5
        consider({x:target.x+Math.cos(angle)*offset,y:target.y+Math.sin(angle)*offset})
      }
    }
    if(chosen&&command(g,s.owner,{kind:'super',x:chosen.x,y:chosen.y})===true&&!friendlyFire){
      s.stormUntil=g.time+SUPPORT.super.delay+8
      // Give the closest ground group and aircraft a head start on the
      // countdown. The same charge, range and vision limits apply to both.
      const group=own.filter(e=>!building(e)&&!DEFS[e.type].utility&&!DEFS[e.type].naval&&
        e.order!=='board'&&distance2(e,chosen)<=sq(defFor(g,s.owner,e.type).speed*11+8))
      if(group.length)command(g,s.owner,{kind:'attackMove',ids:group.map(e=>e.id),x:chosen.x,y:chosen.y})
    }
  }
  aiLanding(g,s,fleet.find(e=>e.type==='transport'),own,known,spotted)
  aiSorties(g,s,fleet,spotted,known,policy)
  const mcv=own.find(e=>e.type==='mcv')
  if (mcv && mcv.order==='guard') {
    const established=own.some(e=>e.type==='hq' && distance2(e,mcv)<sq(12))
    if (!established && command(g,s.owner,{kind:'expand',ids:[mcv.id]})===true) s.expanded=true
    else {
      const places=g.size===LAND_SIZE ? [[-7,6],[6,7],[-5,-7],[7,-6]].map(([x,y])=>({x:g.size/2+x,y:g.size/2+y})) : g.size>=FOUR_PORTS ? [[8,3],[4,6],[7,1],[4,4]].map(([x,y])=>
        cornerPoint(g.size,g.corners[s.owner],g.size/2-x,g.size/2+y)) : g.size>SIZE ? [{x:52.5,y:46.5},{x:48.5,y:44.5},{x:50.5,y:48.5}] :
        [{x:37.5,y:29.5},{x:34.5,y:31.5},{x:40.5,y:29.5},{x:35.5,y:30.5}]
      s.nextBase=((s.nextBase??-1)+1)%places.length
      command(g,s.owner,{kind:'move',ids:[mcv.id],...places[s.nextBase]})
    }
  }
}

// Try a firing angle before asking for a breach. The nearest clear cell
// may be inside a sealed compound. One failed path identifies the entire
// accessible exterior, including for the next vehicle in the column.
function firingSite(g,e,target){
  const s=runtime.get(g),from=tile(g,e.x,e.y),r=rangeTo(g,e,target)
  if(s.blocked[from])return null
  for(let pass=0;pass<2;pass++){
    const open=s.frontier?.revision===s.revision&&s.frontier.open[from]?s.frontier.open:null
    let site=null,best=Infinity
    for(let x=Math.max(0,Math.floor(target.x-r));x<g.size&&x+.5<=target.x+r;x++){
      for(let y=Math.max(0,Math.floor(target.y-r));y<g.size&&y+.5<=target.y+r;y++){
        const i=x+y*g.size
        if(s.blocked[i]||open&&!open[i])continue
        const point=cell(g,i),dist=distance2(e,point)
        if(dist>=best||distance2(point,target)>sq(r))continue
        if(blockingWall(g,{...point,owner:e.owner,type:e.type},target))continue
        site=point;best=dist
      }
    }
    if(!site||open)return site
    const to=tile(g,site.x,site.y)
    if(from===to||columnPath(s,from,to)[0]===to)return site
  }
  return null
}

// A focus order stays intact even when the only option is to wait for
// armour. Never hijack a waypoint, move a sentry, or move twice on a tick.
function aiFlank(g,e,o,target,dt,blockedBy){
  const s=runtime.get(g),d=defFor(g,e.owner,e.type)
  if(e.moving||building(e)||d.utility||movementGrid(s,d)!==s.blocked||o.aid||
     !target.type||(e.order!=='attack'&&e.order!=='attackMove'))return
  const cellId=tile(g,target.x,target.y)
  let f=o.flank
  if(!f||f.revision!==s.revision||f.target!==target.id||f.cell!==cellId||
      f.site&&distance2(e,f.site)<.001){
    f=o.flank={target:target.id,cell:cellId,revision:s.revision,site:firingSite(g,e,target)}
  }
  f.wall=blockedBy.id
  f.time=g.time
  if(f.site)navigate(g,e,o,f.site,dt)
}

function clearTarget(g,e,d){
  return g.entities.some(t=>t.type!=='wall'&&living(t)&&!allied(t.owner,e.owner,g)&&
    acceptsTarget(e,t,g)&&inReach(g,e,t,d)&&spottedBy(g,e.owner,t)&&!blockingWall(g,e,t))
}

// Only stalled assaults can request a breach. Normal A* already tried
// every open detour. Reuse its walkability rules; only a confirmed enemy
// wall can be considered for a cut. No speculative path is walked.
function planOpening(g,ai,spotted,troops){
  const walls=spotted.filter(e=>e.type==='wall')
  if(!walls.length)return
  const s=runtime.get(g)
  const guns=[],released=[],screens=[]
  for(const e of troops){
    const d=DEFS[e.type]
    if(d.flying||e.moving||e.disabledUntil>g.time)continue
    if(e.order!=='attackMove'&&e.order!=='move'&&e.order!=='attack')continue
    const o=s.orders.get(e.id)
    const f=o.flank
    const screen=f&&!f.site&&f.revision===s.revision&&g.time-f.time<.2&&
      spotted.some(t=>t.id===f.target)&&walls.find(w=>w.id===f.wall)
    if(o.aid||!screen&&(o.revision!==s.revision||o.path?.length!==0||o.to===tile(g,e.x,e.y)))continue
    const sight=sq(sightFor(g,e))
    if(!walls.some(w=>distance2(e,w)<=sight))continue
    // The original objective may have fallen to artillery or aircraft.
    // Don't waste shots breaching an already empty compound.
    if(e.order==='attackMove'&&ai.lastWave?.includes(e.id)&&visible(g,ai.owner,e.goal.x,e.goal.y)&&
       (!g.control||distance2(e.goal,g.beacon)>sq(6))&&
       !spotted.some(t=>t.type!=='wall'&&distance2(t,e.goal)<=sq(6))){
      released.push(e.id)
    }else if(!d.infantry&&!d.suicide&&!clearTarget(g,e,d)){
      if(screen)screens.push(screen)
      guns.push(e)
    }
  }
  if(released.length){
    const next=[...ai.contacts.values()].find(t=>!DEFENSE.includes(t.type))
    command(g,ai.owner,next?{kind:'attackMove',ids:released,x:next.x,y:next.y}:{kind:'guard',ids:released})
  }
  if(!guns.length)return
  // One search per commander at most. Reuse a proven opening while the
  // same front is pinned; rotate past a dead end such as a destroyed bridge.
  const last=ai.opening
  let wall=last&&s.entities.get(last.wall)
  const pinned=wall&&guns.find(e=>s.orders.get(e.id).to===last.to&&inReach(g,e,wall,DEFS[e.type]))
  if(screens.length){
    wall=screens.find(w=>w.id===last?.wall)??screens[0]
    ai.opening={wall:wall.id,revision:s.revision}
  }else if(!pinned||last.revision!==s.revision){
    const lead=pinned||guns[(ai.probe??0)%guns.length],goal=s.orders.get(lead.id).to
    ai.probe=(ai.probe??0)+1
    // A thinner wall seen by a distant scout is not a firing opportunity
    // for this column. Keep the speculative cuts local to the lead vehicle.
    const radius=sq(sightFor(g,lead))
    const cuts=new Map(walls.filter(w=>distance2(w,lead)<=radius).map(w=>[tile(g,w.x,w.y),w]))
    const path=findPath(s,tile(g,lead.x,lead.y),goal,s.blocked,cuts)
    if(path[0]!==goal)return
    wall=cuts.get(path.findLast(i=>cuts.has(i)))
    if(!wall||!inReach(g,lead,wall,DEFS[lead.type]))return
    ai.opening={wall:wall.id,to:goal,revision:s.revision}
  }
  // Even a deliberate breach must hit the front face of a double wall.
  const centre={x:wall.x,y:wall.y}
  const ready=guns.filter(e=>inReach(g,e,wall,DEFS[e.type])&&
      (overWalls(defFor(g,e.owner,e.type))||blockingWall(g,e,centre)===wall))
    .sort((a,b)=>DEFS[b.type].damage-DEFS[a.type].damage||a.id-b.id)
  for(const gun of ready.slice(0,2)){
    const o=s.orders.get(gun.id)
    o.opening={wall:wall.id,to:o.to,revision:s.revision,until:ai.aiTick}
  }
}

// Only restore public crossings close to a route to the relay or enemy
// starting position. Pay for a single engineer after ordinary purchases.
function aiBridgeRepair(g,s,own,spotted,goal,reserve,policy){
  if(!g.landVersion||s.ai==='easy'||g.time<(s.nextBridgeCheck??24))return
  s.nextBridgeCheck=g.time+4
  const p=g.players[s.owner],worker=own.find(e=>e.type==='engineer')
  if(worker?.order==='engineer'||p.unitQueue.some(q=>q.type==='engineer'))return
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
  let best,nearest=Infinity
  for(const {key,cx:x,cy:y} of bridgeSpans(g.seed)){
    if(g.landmarks[key]!==0)continue
    const point={x,y},reach=distance(s.home,point)
    if(reach>=nearest||![g.beacon,goal].some(t=>!t.disabled&&reach+distance(point,t)<distance(s.home,t)*1.12+1))continue
    if(spotted.some(e=>DEFS[e.type].range&&distance(e,point)<8))continue
    if(g.entities.some(e=>e.order==='engineer'&&e.goal&&allied(e.owner,s.owner,g)&&
      deckAt(g.seed,tile(g,e.goal.x,e.goal.y))?.key===key))continue
    best=point
    nearest=reach
  }
  if(!best)return
  if(worker){
    command(g,s.owner,{kind:'engineer',ids:[worker.id],...best})
    s.nextBridgeCheck=g.time+24
  }else if(p.money>=reserve+DEFS.engineer.cost+800&&committed(g,s.owner)<policy.max){
    command(g,s.owner,{kind:'train',type:'engineer'})
  }
}

// Score only current contacts at the commander's normal reaction cadence.
// The weapon still checks live sight, sonar, order and range at firing time.
// Use a bounded bonus so a distant formation never prevents fire in range.
function nationalTargets(g,s,spotted){
  const type=s.nation.special,d=DEFS[type]
  const table=new Map(),ground=spotted.filter(e=>!DEFS[e.type].flying && e.type!=='wall')
  runtime.get(g).priority[s.owner]=table
  const allies=d.suicide?g.entities.filter(e=>allied(s.owner,e.owner,g)&&!DEFS[e.type].flying&&e.type!==type):[]
  const flak=type==='falcon'?spotted.filter(e=>DEFS[e.type].antiAir&&!e.offline):[]
  let demand=0
  for(const t of ground){
    const td=DEFS[t.type],tank=isTank(t.type)
    const group=r=>ground.some(a=>a!==t && distance2(a,t)<=sq(r))
    let value=0
    switch(type){
      case 'tankHunter': value=tank?75:td.producer==='factory'?28:0;break
      case 'sharpshooter': value=td.infantry?(td.range>=7?80:60):0;break
      case 'para': value=td.infantry?66:0;break
      case 'siegeGun': value=(td.producer==='factory'?65:0)+(group(d.splash)?39:0);break
      case 'teslaTank': value=(td.infantry?25:building(t)?55:0)+(group(d.jumpRange)?64:0);break
      case 'radTrooper': value=(td.infantry?38:0)+(group(2.8)?68:0);break
      case 'falcon':
        value=flak.some(a=>distance2(a,t)<sq(DEFS[a.type].range))?-45:
          ['refinery','factory','power','radar'].includes(t.type)?125:tank?56:0
        break
      case 'saboteur':
      case 'blastCar':
        value=allies.some(a=>distance2(a,t)<sq(d.splash))?-120:
          (building(t)?80:tank?52:0)+(group(d.splash)?51:0)
        break
    }
    if(value>=50)demand++
    if(value)table.set(t.id,value)
  }
  return 1+Math.min(2,Math.floor(demand/2))
}

// Count actual contacts, never the opponent's queues, money or unseen army.
// Only a brief composition report survives contact loss. Exact positions are
// recomputed every think, so a feint can draw the reserve off the real flank.
function readAttack(g,s,spotted,sites,policy){
  if(g.mission || g.control || s.ai==='easy')return []
  const formations=spotted.filter(e=>!building(e)&&!DEFS[e.type].utility&&!DEFS[e.type].naval)
  const local=formations.filter(e=>sites.some(site=>distance2(site,e)<=sq(20)))
  const seen=local.length>=4?local:formations
  if(seen.length>=(local.length>=4?4:8)){
    let air=0,armor=0
    for(const e of seen){
      if(DEFS[e.type].flying)air++
      else if(!DEFS[e.type].infantry)armor++
    }
    const kind=air>=3&&air*3>=seen.length?'air':armor>=3&&armor*3>=seen.length?'armor':'infantry'
    if(!s.counter||s.counter.kind!==kind||s.counter.until<=g.time)s.counters=(s.counters||0)+1
    s.counter={kind,until:g.time+(s.ai==='hard'?48:38),strength:Math.max(seen.length,s.counter?.strength||0)}
  }else if(s.counter?.until<=g.time)s.counter=null
  if(s.counter){
    policy.max=Math.max(policy.max,Math.min(68,34+s.counter.strength))
    policy.keep=Math.max(policy.keep,Math.min(13,4+Math.ceil(s.counter.strength*.45)))
  }
  if(local.length>=4)s.holdUntil=g.time+7
  return local
}

// Select a counter independently of the civil construction line. A queued
// gun still costs full price, takes time and needs electricity when deployed.
function fortify(g,s,count){
  if(!s.counter||!count('barracks')||!count('hq'))return
  const p=g.players[s.owner],building=p.buildQueue[0]
  if(p.defenseQueue.length||building?.type==='power')return
  const kind=s.counter.kind
  const type=kind==='air'&&!count('flak')?'flak':
    kind==='infantry'&&!count('bunker')?'bunker':
    kind==='armor'&&g.factions[s.owner]==='allies'&&count('radar')&&count('beamTower')<2?'beamTower':
    count('turret')<3?'turret':null
  if(!type)return
  const d=defFor(g,s.owner,type)
  const load=building?defFor(g,s.owner,building.type).power:0
  if(p.money<d.cost+450)return
  if(p.power+load+d.power<p.used){
    if(!building)command(g,s.owner,{kind:'build',type:'power'})
  }else command(g,s.owner,{kind:'build',type})
}

// Screen the threatened approach without pulling everyone toward a single
// scout. The front line fires in place and returning troops converge under
// cover. Far-away squads continue their attack instead of marching home.
function fightAtHome(g,s,troops,local,sites){
  if(local.length<4||g.time<(s.nextDefense||0))return
  const nearest=local.reduce((a,b)=>distance2(a,s.home)<distance2(b,s.home)?a:b)
  const cluster=local.filter(e=>distance2(e,nearest)<sq(10))
  const center={x:0,y:0}
  for(const e of cluster){center.x+=e.x/cluster.length;center.y+=e.y/cluster.length}
  const post=sites.filter(e=>DEFS[e.type].range&&!e.offline&&!DEFS[e.type].airOnly)
    .sort((a,b)=>distance2(a,center)-distance2(b,center))[0]||s.home
  const meet={x:post.x*.65+center.x*.35,y:post.y*.65+center.y*.35}
  const reserve=[],hold=[]
  for(const e of troops){
    const d=defFor(g,s.owner,e.type)
    if(d.suicide||distance2(e,post)>sq(s.ai==='hard'?36:29))continue
    const enemies=local.filter(t=>acceptsTarget(e,t,g))
    if(!enemies.length)continue
    if(enemies.some(t=>distance2(e,t)<=sq(weaponRange(g,e))&&!blockingWall(g,e,t))){
      if(e.order!=='stop')hold.push(e.id)
    }else if(distance2(e,meet)>sq(2.5)||e.order==='stop'){
      if(e.order!=='attackMove'||!e.goal||distance2(e.goal,meet)>sq(5))reserve.push(e.id)
    }
  }
  if(hold.length&&command(g,s.owner,{kind:'stop',ids:hold})===true)
    s.line=[...new Set([...(s.line||[]),...hold])]
  if(reserve.length)command(g,s.owner,{kind:'attackMove',ids:reserve,...meet})
  s.nextDefense=g.time+(s.ai==='hard'?.9:1.5)
  s.defenseTurns=(s.defenseTurns||0)+1
}

// Commit a siege section only against a confirmed target behind a confirmed
// enemy screen. One isolated decoy or an unseen enclosure cannot influence
// production. Project from the approach, ignoring distant unrelated walls.
function screenedSite(g,s,spotted,troops){
  const walls=new Set(spotted.filter(e=>e.type==='wall'))
  if(!walls.size)return
  const value={phaseLab:9,superweapon:9,power:7,refinery:6,hq:6,factory:5,radar:4,barracks:3,lab:3}
  let site,best=-Infinity
  for(const t of spotted){
    if(!value[t.type])continue
    let lead=s.home
    for(const u of troops){
      if(!DEFS[u.type].flying&&distance2(u,t)<distance2(lead,t))lead=u
    }
    const r=Math.sqrt(distance2(t,lead))
    if(!r)continue
    const f=Math.min(1,10/r)
    const from={x:t.x+(lead.x-t.x)*f,y:t.y+(lead.y-t.y)*f,type:'tank',owner:s.owner}
    if(!walls.has(blockingWall(g,from,t)))continue
    const score=value[t.type]+(1-t.hp/maxHp(g,t))*3-Math.min(6,.08*r)
    if(score>best){site=t;best=score}
  }
  if(!site)return
  const guards=spotted.filter(a=>building(a)&&DEFS[a.type].antiAir&&!a.offline&&
    !(a.disabledUntil>g.time)&&distance2(a,site)<sq(weaponRange(g,a)))
    .sort((a,b)=>distance2(a,s.home)-distance2(b,s.home))
  return {site,guards}
}

// Missiles and guns suppress the first active AA installation. Aircraft
// hold back until the target is open. Retain existing locks so a new think
// never resets pathfinding, volleys, loading, evasion or rally points.
function bombardScreen(g,s,policy,troops){
  const waiting=s.orbit
  s.orbit=null
  if(!policy.screen)return
  const {site,guards}=policy.screen,orders=runtime.get(g).orders
  const ready=troops.filter(e=>!['board','stop','escort'].includes(e.order)&&
    (e.order!=='move'||waiting?.includes(e.id)&&!g.strikes.length)&&
    !(e.disabledUntil>g.time)&&!orders.get(e.id).aid&&
    (!g.control||!coversBeacon(e,g.beacon))&&
    (distance2(e,site)<=sq(18)||waiting?.includes(e.id)||s.lastWave?.includes(e.id)||g.time>=policy.first))
    .sort((a,b)=>distance2(a,site)-distance2(b,site))
  const section=new Set()
  function assignGroup(types,n,target){
    for(const u of ready){
      if(!types.includes(u.type)||!overWalls(defFor(g,u.owner,u.type)))continue
      if(u.order!=='attack'||orders.get(u.id).target!==target.id){
        if(command(g,s.owner,{kind:'attack',ids:[u.id],target:target.id})!==true)continue
      }
      section.add(u.id)
      if(--n<=0)break
    }
  }
  const suppress=guards[0]??site
  assignGroup(['arty'],2,suppress)
  assignGroup(['rocket','mortar','aa'],policy.squad+1,suppress)
  if(!guards.length)assignGroup(['fighter','falcon','heli'],2,site)
  else if(section.size){
    // A guard order can pursue a turret up to sight range. Orbit just
    // outside that radius until the guns have suppressed the batteries.
    s.orbit=[]
    for(const u of troops){
      if(!DEFS[u.type].flying||orders.get(u.id).aid||u.order==='escort')continue
      const gun=guards.find(a=>distance2(a,u)<sq(sightFor(g,u)+1))
      if(!gun&&!waiting?.includes(u.id))continue
      if(gun&&u.order!=='move'){
        const angle=Math.atan2(u.y-gun.y,u.x-gun.x),r=sightFor(g,u)+2
        for(const turn of [0,1,-1,2,-2,3,-3,4]){
          const a=angle+turn*Math.PI/4,x=gun.x+r*Math.cos(a),y=gun.y+r*Math.sin(a)
          if(validPoint(g,x,y)&&guards.every(t=>distance2(t,{x,y})>sq(r-1))&&
            command(g,s.owner,{kind:'move',ids:[u.id],x,y})===true)break
        }
      }
      s.orbit.push(u.id)
      section.add(u.id)
    }
  }
  return section
}

function aiThink(g,s) {
  const standard=doctrines[s.ai]||doctrines.normal
  // The computer faces two production lines. It can field larger forces in
  // co-op, but pays for every soldier and still has the same 90-unit limit.
  const policy=g.mode==='coop' ? {...standard, max:Math.ceil(standard.max*1.5), squad:standard.squad+1} : {...standard}
  s.aiTick=g.time+policy.think
  const home=s.home
  // Attack the closest active enemy coast. Only public initial locations,
  // elimination notices and sightings are used to choose an opponent.
  const opponents=g.teams.map((_,i)=>i).filter(i=>!g.eliminated[i]&&!allied(i,s.owner,g))
    .sort((a,b)=>distance2(home,atBase(g,a))-distance2(home,atBase(g,b)))
  if (!opponents.length) return
  s.enemy=opponents[0]
  const enemyBase=atBase(g,s.enemy)
  const own=g.entities.filter(e=>e.owner===s.owner)
  const sites=own.filter(e=>building(e)&&e.type!=='wall')
  const troops=own.filter(e=>!building(e) && e.order!=='board' && !DEFS[e.type].utility && !DEFS[e.type].naval && DEFS[e.type].range)
  const fleet=own.filter(e=>DEFS[e.type].naval)
  const count=type=>own.filter(e=>e.type===type).length
  const spotted=g.entities.filter(e=>!allied(e.owner,s.owner,g) && spottedBy(g,s.owner,e))
  const demand=nationalTargets(g,s,spotted)
  if(!g.control&&!g.mission&&!g.fleetStart&&s.ai!=='easy'){
    // Leave room for emergency recruits and garrison a mixed reserve. This
    // is only a production target. Ordinary cash and unit limits still apply.
    if(g.players[s.owner].money>3800)policy.max=Math.max(policy.max,36)
    policy.keep=Math.max(policy.keep,6)
  }
  const localThreats=readAttack(g,s,spotted,sites,policy)
  const engaged=s.holdUntil>g.time
  if(s.counter&&troops.length<18&&g.time>=(s.nextRegroup||0)){
    s.regroupUntil=g.time+32
    s.nextRegroup=g.time+64
  }
  // Suspend discretionary purchases briefly after a costly assault. Never
  // abandon mining recovery, radar or anti-air for an endless stockpile.
  policy.regroup=engaged||!!s.counter&&g.time<s.regroupUntil&&troops.length<20
  if(!engaged&&s.line?.length){
    const ids=troops.filter(e=>e.order==='stop'&&s.line.includes(e.id)).map(e=>e.id)
    if(ids.length)command(g,s.owner,{kind:'guard',ids})
    s.line=null
  }
  const threat=spotted.filter(e=>DEFS[e.type].range && !DEFS[e.type].utility && sites.some(b=>distance2(e,b)<(s.holdUntil>g.time?225:144)))
    .sort((a,b)=>distance2(a,home)-distance2(b,home))[0]
  // Escalate only after failed assaults or a long impasse. A confirmed
  // loss of an enemy production site calls off the expensive siege plan.
  s.breach=!g.control&&g.time>policy.first+policy.wave&&
    g.time-(s.breakthrough??policy.first)>(s.siege?policy.wave:policy.wave*2)
  // Only prolonged skirmishes justify committing extra guns and risking a
  // wider flanking manoeuvre. Stop as soon as a site is confirmed lost.
  s.encircle=s.breach&&!g.mission&&s.ai!=='easy'&&
    g.time-(s.breakthrough??policy.first)>policy.wave*(g.fleetStart?5:3)
  if(!threat&&!engaged)policy.screen=screenedSite(g,s,spotted,troops)
  // Give the first air wing a chance to accrue its fee before optional
  // purchases. Skip this in combat, with interrupted income or after the
  // opening, so a failed sortie never stalls production indefinitely.
  if(s.ai==='normal' && !threat && count('airfield') && count('hq') && count('refinery') &&
      count('harvester')>=count('refinery') && committed(g,s.owner)<MAX_UNITS &&
      g.time>policy.radar && g.time<policy.air+180 &&
      own.some(e=>e.type==='harvester'&&e.order==='harvest'&&!e.mineBlocked&&!e.unloadBlocked&&e.goal)){
    if(g.fleetStart && count('lab') && !s.nextFlight && !count('fighter'))policy.airOrder='fighter'
    else if(s.nation.special==='falcon' && !s.nextSpecial)policy.airOrder='falcon'
    else if(!g.fleetStart && !s.firstCarrier && !count('carrier') && count('shipyard') &&
        (count('submarine') || count('destroyer')))policy.airOrder='carrier'
  }
  const recovering=aiRecovery(g,s,count,sites)
  if(!recovering)fortify(g,s,count)
  const reserve=!recovering || g.players[s.owner].buildQueue.length ? aiBuild(g,s,policy,count,threat) : 0
  if (!recovering) aiTrain(g,s,policy,count,reserve,spotted.some(e=>DEFS[e.type].flying),
    spotted.some(e=>DEFS[e.type].naval || e.type==='shipyard'),demand)
  if(!recovering&&!threat){
    if(!engaged){
      aiProspect(g,s,own,spotted)
      if(g.time>=(s.investUntil||0))aiWalls(g,s,count,reserve)
    }
    aiBridgeRepair(g,s,own,spotted,enemyBase,reserve,policy)
  }
  for (const e of sites) {
    if (e.hp<defFor(g,e.owner,e.type).hp*.8 && !e.repairing && g.players[s.owner].money>reserve+150)
      command(g,s.owner,{kind:'repair',ids:[e.id]})
  }
  if(localThreats.length>=4)fightAtHome(g,s,troops,localThreats,sites)
  else if (threat && (s.nextDefense||0)<=g.time) {
    const local=troops.filter(e=>distance2(e,threat)<sq(20) && acceptsTarget(e,threat,g))
    // Leave specialists free to fire at their best target. A forced
    // focus order would send a demolition truck into its own garrison.
    const ids=local.filter(e=>e.type!==s.nation.special).map(e=>e.id)
    if (ids.length) command(g,s.owner,{kind:'attack',ids,target:threat.id})
    for(const e of local)if(e.type===s.nation.special&&!DEFS[e.type].suicide){
      command(g,s.owner,{kind:'attackMove',ids:[e.id],x:threat.x,y:threat.y})
    }
    s.nextDefense=g.time+3
  }
  if (!threat&&!engaged) aiRecon(g,s,policy,troops)
  if (!threat) aiInterceptDrop(g,s,troops)
  aiSupport(g,s,policy,spotted,troops,threat)
  avoidBarrage(g,s,[...troops,...fleet.filter(e=>e.type!=='transport')],own)
  if (!s.contacts) {
    s.contacts=new Map()
    for (const i of opponents) {
      const pos=i===2 && g.mode==='coop' && g.size<FOUR_PORTS ? {x:26,y:g.size-13} : atBase(g,i)
      s.contacts.set(-i,{...pos,owner:i})
    }
  }
  for (const e of spotted) {
    if (building(e) && e.type!=='wall') s.contacts.set(e.id,{x:e.x,y:e.y,owner:e.owner,type:e.type})
  }
  for (const [id,pos] of s.contacts) {
    if (g.eliminated[pos.owner] || visible(g,s.owner,pos.x,pos.y) && !spotted.some(e=>e.id===id)){
      s.contacts.delete(id)
      if(pos.type&&!DEFENSE.includes(pos.type))s.breakthrough=g.time
    }
  }
  planOpening(g,s,spotted,troops)
  aiStrategic(g,s,fleet,spotted,own,policy)
  if(!engaged&&(!threat||s.encircle))aiPursuit(g,s,spotted,troops,policy)
  // Do not leave every reserve parked beside the headquarters under nuclear
  // threat. Two forward pickets cover opposite approaches and preserve sight.
  if(!threat&&!g.control&&g.superWeapons&&g.factions[s.enemy]==='soviet'&&
      g.time>policy.first&&g.time>=(s.nextPicket||0)&&troops.length>=6){
    const reserve=troops.filter(e=>e.order==='guard'&&distance2(home,e)<sq(10)&&!DEFS[e.type].flying)
    if(reserve.length>=3){
      for(const [index,[x,y]] of [[25.5,46.5],[14.5,40.5]].entries()){
        const post=atBase(g,s.owner,x,y)
        if(!troops.some(e=>distance2(e,post)<sq(4)))command(g,s.owner,{kind:'attackMove',ids:[reserve[index].id],...post})
      }
    }
    s.nextPicket=g.time+15
  }
  if (s.lastWave) {
    const alive=s.lastWave.filter(id=>runtime.get(g).entities.has(id)).length
    if (alive*3<=s.lastWave.length) {
      s.siege=true
      s.lastWave=null
    }
  }
  const section=bombardScreen(g,s,policy,troops)
  const deadline=s.nextWave??policy.first
  if (g.time<deadline||engaged) return
  if (g.control && (g.beacon.owner!==s.team || g.beacon.contested || g.beacon.capturing!==null)) return
  const force=troops.filter(e=>!section?.has(e.id) && e.order!=='board' && (!g.control || !coversBeacon(e,g.beacon)) && (distance2(e,home)>sq(20) || !threat))
    .sort((a,b)=>distance2(a,enemyBase)-distance2(b,enemyBase))
  if (!force.length) return
  const keep=count('hq') && (s.counter||g.time<deadline+policy.wave) ? (s.breach?Math.ceil(policy.keep/2):policy.keep) : 0
  const needed=s.breach?Math.min(policy.max-keep,policy.squad*4+3):s.counter?Math.min(14,Math.max(7,s.counter.strength)):3
  if (keep && force.length<keep+needed && count('barracks') && g.time<deadline+2*policy.wave) return
  const contacts=[...s.contacts.values()]
  let goal=contacts.sort((a,b)=>distance2(a,force[0])-distance2(b,force[0]))[0]
  if(s.breach){
    s.attempt=(s.attempt||0)+1
    const order=s.attempt%2?['refinery','power','factory','hq']:['hq','barracks','factory','power']
    goal=order.map(type=>contacts.find(c=>c.type===type&&c.owner===s.enemy)).find(Boolean)??goal
  }
  const wave=force.slice(0,Math.max(1,force.length-keep))
  // The newest specialist often spawns behind the six home defenders.
  // Rotate one into the assault without changing wave size or timing.
  const specialty=s.nation.special
  const specialist=force.find(e=>e.type===specialty)
  if(specialist&&!wave.includes(specialist))wave[wave.length-1]=specialist
  const ids=wave.map(e=>e.id)
  // Keep guns behind the main group and send a fast detachment past
  // static fire to the mineral line. Its vision can open an airdrop window.
  if(s.breach&&goal&&ids.length>=6){
    const miners=contacts.find(c=>c.owner===s.enemy&&c.type==='refinery')
    const raid=miners||atBase(g,s.enemy,8.5,53.5)
    const flank=wave.filter(e=>['tank','scout','heli','commando','fighter'].includes(e.type)).slice(0,Math.ceil(ids.length*.3))
    const main=wave.filter(e=>!flank.includes(e))
    if(flank.length){
      const ids=flank.map(e=>e.id)
      let append=false
      if(s.encircle){
        // Alternate sides outside the defended approaches. These are
        // ordinary waypoints and the raid can still be intercepted.
        const side=(s.flanks||0)%2
        const post=atBase(g,s.enemy,side?34.5:6.5,side?63.5:36.5)
        append=command(g,s.owner,{kind:'move',ids,...post})===true
        if(append)s.flanks=(s.flanks||0)+1
      }
      command(g,s.owner,{kind:'move',ids,append,x:raid.x,y:raid.y})
    }
    command(g,s.owner,{kind:'attackMove',ids:main.map(e=>e.id),x:goal.x,y:goal.y})
    s.lastWave=ids
    s.nextWave=g.time+policy.wave
    return
  }
  if (goal) {
    // Against two separate bases, detach a wing to threaten the other
    // commander. Targets only come from starting positions and known sites.
    const second=g.mode==='coop' && ids.length>=12 &&
      [...s.contacts.values()].find(point=>distance2(goal,point)>=sq(10))
    if (second) {
      const split=Math.ceil(ids.length*.6)
      command(g,s.owner,{kind:'attackMove',ids:ids.slice(0,split),...goal})
      command(g,s.owner,{kind:'attackMove',ids:ids.slice(split),...second})
    } else command(g,s.owner,{kind:'attackMove',ids,...goal})
    s.lastWave=ids
  } else {
    // Split the remaining troops into reconnaissance groups, prioritizing
    // unexplored areas near the opponent's starting location.
    const groups=Math.min(ids.length,3)
    const sweep=s.searchGrid??=scoutGrid(g.size,enemyBase)
    s.sweep??=0
    for (let i=0;i<groups;i++) {
      const scouting=ids.filter((_,j)=>j%groups===i)
      command(g,s.owner,{kind:'attackMove',ids:scouting,...sweep[s.sweep++%sweep.length]})
    }
  }
  s.nextWave=g.time+(goal ? policy.wave*(s.breach ? .7 : 1) : 19)
}

// Keep the graph together. Orders can refer to the very same ore patch,
// transport passenger or structure as the canonical simulation tables.
// IndexedDB clones those references, Maps and typed arrays atomically.
export function saveSimulation(g){
  const state=runtime.get(g)
  if(!state||g.winner!==null)throw Error('只能保存进行中的单人战局')
  const {map,seen,closed,cost,prev,search,scans,walls,frontier,...persistent}=state
  return {game:g,state:persistent}
}
export function resumeSimulation({game:g,state:s,view,version}){
  if(!s||g.winner!==null||sizeFor(g.seed)!==g.size||!Array.isArray(g.entities)||
    !(s.orders instanceof Map)||!(s.entities instanceof Map)||s.size!==g.size||
    g.entities.some(e=>s.entities.get(e.id)!==e||!s.orders.has(e.id)||!DEFS[e.type]))throw Error('存档数据不完整')
  const n=g.size*g.size
  Object.assign(s,{map:terrainMap(g).slice(),seen:new Uint32Array(n),closed:new Uint32Array(n),
    cost:new Uint32Array(n),prev:new Int16Array(n),search:0})
  // IndexedDB preserves typed arrays and Maps but not user-defined prototypes.
  // Older matches used double wall HP. Preserve the fraction still standing.
  for(const p of g.players)p.phaseCharge??=0
  s.walls=new Set(g.entities.filter(e=>e.type==='wall'))
  if(['16.0','17.0','18.0'].includes(version)){
    for(const wall of s.walls)wall.hp=Math.ceil(wall.hp/2)
  }
  const legacy=!s.charts
  for(const [team,chart] of s.charts??[])s.charts.set(team,Object.assign(new Grid(g.size),chart))
  runtime.set(g,s)
  surveyTeams(g)
  const chart=explorationFor(g,0)
  if(view?.known?.length===chart?.known.length){
    for(let i=0;i<view.known.length;i++)chart.known[i]|=view.known[i]
    if(legacy)chart.restoreCentres()
    chart.version++
  }
  return g
}
