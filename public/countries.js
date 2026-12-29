// Stable IDs travel with each seat and its army. Common equipment follows the
// faction. Only the listed specialties require a particular national roster.
export const COUNTRIES=Object.freeze({
  usa:{name:'美国',faction:'allies',special:'para',title:'伞兵',role:'步兵 · 五人伞降',tech:'兵营和机场'},
  france:{name:'法国',faction:'allies',special:'siegeGun',troop:'grenadier',title:'巨炮 · 掷弹兵',role:'防御 · 曲射火力',tech:'雷达',troopTech:'兵营和雷达'},
  uk:{name:'英国',faction:'allies',special:'sharpshooter',title:'狙击手',role:'步兵 · 远程狙击',tech:'兵营和雷达'},
  korea:{name:'韩国',faction:'allies',special:'falcon',title:'玄鹰战机',role:'载具 · 对地突袭',tech:'机场'},
  germany:{name:'德国',faction:'allies',special:'tankHunter',title:'坦克杀手',role:'载具 · 远程反装甲',tech:'工厂和雷达'},
  ussr:{name:'苏联',faction:'soviet',special:'blastTank',title:'自爆坦克',role:'载具 · 重装爆破',tech:'工厂和设计院'},
  libya:{name:'利比亚',faction:'soviet',special:'blastCar',title:'自爆车',role:'载具 · 高速爆破',tech:'工厂和雷达'},
  iraq:{name:'伊拉克',faction:'soviet',special:'radTrooper',title:'辐射兵',role:'步兵 · 区域压制',tech:'兵营和雷达'},
  cuba:{name:'古巴',faction:'soviet',special:'saboteur',title:'自爆兵',role:'步兵 · 近身爆破',tech:'兵营和雷达'}
})
const ids=Object.keys(COUNTRIES)
const national=new Map()
for(const id of ids){
  const {special,troop}=COUNTRIES[id]
  national.set(special,id)
  if(troop)national.set(troop,id)
}
export const countriesFor=faction=>ids.filter(id=>COUNTRIES[id].faction===faction)
// Keep the random choice in the lobby. Only the match creator rolls a seat.
export function resolveCountry(id,faction){
  if(id!=='random')return id
  const choices=countriesFor(faction)
  return choices[Math.floor(Math.random()*choices.length)]
}
export function defaultCountry(faction,index=0){
  const list=countriesFor(faction)
  return list[index%list.length]
}
export const validCountry=(country,faction)=>typeof country==='string'&&Object.hasOwn(COUNTRIES,country)&&COUNTRIES[country].faction===faction
export const allowedSpecial=(country,type)=>!national.has(type)||national.get(type)===country
export const countryOf=(g,owner)=>g.countries?.[owner]??defaultCountry(g.factions[owner])
