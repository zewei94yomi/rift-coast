// The slot keeps its colour across empty slots, bot changes and rematches.
export const blue='#28c8db',red='#ef5540',green='#5ee24b',violet='#c68bff'
const extra=['#ffd34c','#f77dc2','#83a1ff','#ff9429','#c6fced']
const blueFirst=[blue,red,green,violet,...extra],redFirst=[red,blue,green,violet,...extra]
export function teamColors(g){
  const palette=g.mode!=='custom'&&g.factions?.[0]==='soviet'?redFirst:blueFirst
  return g.seats ? g.seats.map(seat=>palette[seat]) : palette
}
// A team's marker uses the colour of its first commander, even for 3v1.
export function flagColors(g){
  const colors=teamColors(g)
  if(!g.teams)return colors
  const flags=[]
  g.teams.forEach((team,i)=>flags[team]??=colors[i])
  return flags
}
export const teamName=team=>'ABCDEFGHI'[team]+' 队'
export const slotName=(g,owner)=>'P'+((g.seats?.[owner]??owner)+1)
