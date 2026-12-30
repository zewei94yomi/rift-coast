// Estimates use simulation seconds, including the fractional balance between HUD updates.
// All ordinary calls share a reserve. Three seconds per point normally,
// five seconds per two points while holding an uncontested relay.
export const INITIAL_SUPPORT=20
export const NORMAL_RATE=1/3
const boosted=2/5
export function recharge(balance,dt,held=false){
  // A third of a point is not a whole number of thousandths. Accumulate
  // in thirds of a thousandth to keep both .05 and .075 second ticks exact.
  return Math.min(100,Math.round((balance+dt*(held?boosted:NORMAL_RATE))*3000)/3000)
}
export function supportRate(beacon,team) {
  return !beacon.disabled&&beacon.owner===team&&!beacon.contested&&beacon.capturing==null?boosted:NORMAL_RATE
}
export function secondsTo(cost,charge,rate) {
  return Math.max(0,Math.ceil((cost-charge)/rate-1e-8))
}
export function supportTip(ability,charge,rate) {
  const wait=secondsTo(ability.cost,charge,rate)
  const status=!wait?'可以呼叫':rate>NORMAL_RATE?'占站加速中，约 '+wait+' 秒后可用':'还需 '+wait+' 秒'
  return ability.name+'需 '+ability.cost+' 点，现有 '+Math.floor(charge)+' 点 · '+status
}
export function stationTip(beacon,team,supply) {
  if(supply){
    const state=beacon.contested||beacon.capturing!=null?'争夺中，收益暂停':beacon.owner===team?'我方控制':'地面驻守 5 秒占领'
    const budget=supply.relayLeft?'本阶段余 $'+supply.relayLeft:'本阶段补给已领完'
    return state+' · '+budget+' · 守住后每 5 秒恢复 2 点支援'
  }
  const intro=beacon.contested?'交战中，加速暂停':beacon.capturing!=null?'占领中，加速暂停':beacon.owner===team?'我方控制，每 10 秒多收 $20':'派地面部队驻守 5 秒'
  return intro+' · 从零攒一次空投，平时 180 秒，守住这里需要 150 秒。'
}
