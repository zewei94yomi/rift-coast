// Estimates use simulation seconds, including the fractional balance between HUD updates.
export function supportRate(beacon,team) {
  return beacon.owner===team&&!beacon.contested&&beacon.capturing==null?3:1
}
export function secondsTo(cost,charge,rate) {
  return Math.max(0,Math.ceil((cost-charge)/rate))
}
export function supportTip(ability,charge,rate) {
  const wait=secondsTo(ability.cost,charge,rate)
  const status=!wait?'可以呼叫':rate===3?'占站加速中，约 '+wait+' 秒后可用':'还需 '+wait+' 秒'
  return ability.name+'需 '+ability.cost+' 点，现有 '+Math.floor(charge)+' 点 · '+status
}
export function stationTip(beacon,team,supply) {
  if(supply){
    const state=beacon.contested||beacon.capturing!=null?'争夺中，收益暂停':beacon.owner===team?'我方控制':'地面驻守 5 秒占领'
    const budget=supply.relayLeft?'本阶段余 $'+supply.relayLeft:'本阶段补给已领完'
    return state+' · '+budget+' · 守住后支援每秒 +3'
  }
  const intro=beacon.contested?'交战中，加速暂停':beacon.capturing!=null?'占领中，加速暂停':beacon.owner===team?'我方控制，每 5 秒多收 $60':'派地面部队驻守 5 秒'
  return intro+' · 从零攒一次空投，平时 60 秒，守住这里仅需 20 秒。'
}
