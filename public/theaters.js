// Campaign maps are one-way marches. No mirrored shores, duplicate objectives
// or multiplayer spawn locations. Keep the tile index below Int16 capacity.
export const theaterSize=168
const road=(...stops)=>stops.slice(1).map((p,i)=>[...stops[i],...p])
const span=(x,y,v)=>[x,y,x,v,2]
const {abs,min,max,sin,cos,hypot}=Math
const river=(y,centre,r)=>abs(y-centre)-r
const disk=(x,y,a,b,w,h=w)=>(1-hypot((x-a)/w,(y-b)/h))*min(w,h)
const ridge=(n,w=2)=>abs(n)<w
const gates=(x,y)=>min(abs(x-54),abs(x-89),abs(x-131))>4&&min(abs(y-49),abs(y-97),abs(y-127))>3
const blocks=(x,y,s=13)=>x%s>3&&x%s<s-2&&y%(s-1)>3&&y%(s-1)<s-3
const fronts={
 // Evacuation beaches to the west. Dunes shelter two parallel approaches
 // to the mole. A tidal canal separates the survivors from the harbour.
 101:{theme:1,sea:true,
  height:(x,y)=>min(x-7-3*sin(y*.11)-max(0,83-y)*.5,
    max(river(y,122+2*sin(x*.1),2.1),x-113),y-11-7*cos(x*.13)),
  rock:(x,y,n)=>x>50&&y<106&&blocks(x,y,11)&&n>-.1,
  roads:[...road([16,142],[18,132]),span(18,132,106),...road([18,106],[14,92],[35,81],[69,80],[84,84],[99,53],[140,23]),
    ...road([18,132],[59,133],[88,143],[136,133],[154,76],[140,23]),
    span(58,133,110),...road([58,110],[70,100],[84,84]),...road([18,106],[41,96],[70,100],[98,98],[122,72])]},
 // Chain Home faces the sea. The civilian road from the aerodrome branches
 // inland to a hill radar and runs northeast behind a long chalk ridge.
 102:{theme:1,
  height:(x,y)=>x-7-sin(y*.16)*4-max(0,107-y)*.66,
  rock:(x,y,n)=>ridge(y+.64*x-145+4*sin(x*.12)+n)&&x>33&&x<137,
  roads:[...road([14,147],[35,141],[52,121],[71,107],[84,84],[120,71],[141,37],[149,20]),
    ...road([35,141],[73,142],[105,129],[120,71]),...road([52,121],[43,89],[74,65],[141,37]),
    ...road([74,65],[84,84],[105,129])]},
 // A corridor between the Mediterranean and a depression cut by three
 // escarpments. Open defiles are wide enough to split armour and infantry.
 103:{theme:3,
  height:(x,y)=>y-8-4*sin(.08*x)-max(0,71-x)*.41,
  rock:(x,y,n)=>x>28&&x<145&&(ridge(x+.17*y-69+n,3)||ridge(x+.49*y-147+n,3)||ridge(y+.19*x-161+n,4))&&gates(x,y),
  roads:[...road([14,147],[27,125],[45,90],[56,64],[91,44],[121,35],[147,24]),
    ...road([27,125],[61,120],[96,127],[121,113],[138,84],[147,24]),
    ...road([45,90],[84,84],[104,68],[121,35]),...road([61,120],[84,84],[96,127],[131,150]),
    ...road([56,64],[104,68],[138,84])]},
 // The Catania plain, with terraced orchards on the near bank and a hill
 // behind the main crossing. The second bridge is a longer eastern detour.
 104:{theme:1,groves:true,
  height:(x,y)=>min(165-x+sin(.14*y)*2+max(0,49-y),river(y,100+4*sin(x*.08),3)),
  rock:(x,y,n)=>ridge(hypot(x-76,y-45)-24+n,3)&&x<91,
  roads:[...road([15,147],[34,128],[62,116],[99,124],[125,113]),span(62,116,86),span(125,113,88),
    ...road([62,86],[81,76],[102,54],[125,29],[147,21]),...road([62,86],[84,84],[125,88],[134,58],[147,21]),
    ...road([34,128],[28,113],[62,116],[67,146],[100,152],[125,113])]},
 // The ships enter from the south. The whole middle third is open water.
 // A west causeway carries eventual reinforcements through the bocage.
 105:{theme:1,sea:true,beach:6,
  height:(x,y)=>max(89-y+3*sin(x*.11)+2*cos(x*.19),y-143.5+max(0,x-35)*.11,7-x),
  rock:(x,y,n)=>y<78&&x>42&&ridge((x+y)%24-12,1.6)&&n>.48,
  roads:[...road([15,147],[5,146],[4,86],[27,77],[55,82],[84,84],[114,77],[151,67]),
    ...road([27,77],[38,54],[77,57],[95,44],[122,51],[151,22]),
    ...road([55,82],[77,57],[84,84],[95,44]),...road([114,77],[122,51],[108,18],[151,22])]},
 // A single road bridge, terraced houses and the orchard withdrawal route.
 106:{theme:4,
  height:(x,y)=>river(y,108+5*sin(x*.063),6),
  rock:(x,y,n)=>y<99&&x>45&&blocks(x,y,10)&&n>-.67,
  roads:[...road([16,147],[42,135],[72,128],[96,134],[135,120]),span(72,128,91),
    ...road([17,84],[41,74],[72,91],[84,84],[108,84],[136,66],[148,28]),
    ...road([41,74],[54,46],[93,52],[108,84]),...road([72,91],[77,68],[93,52],[148,28])]},
 // A snowbound road junction. The trails double back through dense trees
 // between two folds of higher ground. The depot occupies the second fork.
 107:{theme:6,woods:.78,
  rock:(x,y,n)=>ridge(y-130+27*sin(.056*x)+n,2)||ridge(x-108+12*cos(y*.053)+n),
  roads:[...road([14,147],[30,135],[56,104],[76,109],[84,84],[119,60],[146,26]),
    ...road([30,135],[14,112],[30,104],[39,88],[56,104],[90,135],[134,137]),
    ...road([56,104],[49,67],[81,51],[119,60]),...road([76,109],[128,91],[134,137])]},
 // A damaged rail crossing and a northern approach cut into the far slope.
 108:{theme:4,
  height:(x,y)=>river(y,107+4*cos(.075*x),9),
  rock:(x,y,n)=>ridge(y-68-8*sin(.19*x)+n,3)&&x>20&&x<154,
  roads:[...road([15,147],[39,133],[65,128],[97,132],[129,140]),span(65,128,88),
    ...road([65,88],[84,84],[104,69],[114,39],[149,20]),...road([25,63],[44,77],[65,88],[65,41],[114,39]),
    ...road([84,84],[115,88],[140,65],[149,20])]},
 // Western Bug tributaries ring the citadel. A narrow gate opens south.
 109:{theme:4,
  height:(x,y)=>min(river(y,130+5*sin(.079*x),3),river(y,65+6*cos(.09*x),3.5)),
  rock:(x,y,n)=>ridge(hypot(x-58,(y-98)*1.4)-29,2.2)&&abs(x-58)>4&&abs(y-98)>4,
  roads:[...road([14,146],[37,147],[58,141],[99,150]),span(58,141,117),span(111,141,115),
    ...road([58,117],[58,97],[58,79]),...road([14,95],[58,97],[84,84],[111,95],[111,115]),
    span(58,79,49),span(111,95,44),...road([58,49],[92,33],[111,44],[148,20])]},
 // Frozen switch yard with two roads out of the gun line.
 110:{theme:6,woods:1.1,
  rock:(x,y,n)=>ridge(x-.41*y+18+n,2)&&x<70||ridge(y-.12*x-92+n,2)&&x>35,
  roads:[...road([14,147],[36,142],[56,130],[83,137],[109,127],[142,99],[148,20]),
    ...road([14,147],[27,122],[54,105],[84,84],[120,54],[148,20]),
    ...road([36,142],[46,155],[83,137],[84,84]),...road([54,105],[56,130],[109,127],[120,54])]},
 // The city hugs the Volga to the east. Rail yards are reached via two
 // bridges over an industrial cut. The south road avoids the river.
 111:{theme:4,
  height:(x,y)=>min(max(136-x+5*sin(.1*y),x-154+max(0,40-y)),max(river(y,104+3*sin(x*.09),4.5),x-132)),
  rock:(x,y,n)=>x>48&&blocks(x,y)&&n>-.42,
  roads:[...road([14,147],[30,131],[59,123],[96,128],[120,115]),span(30,131,83),span(96,128,86),
    ...road([30,83],[50,68],[84,84],[96,86],[123,65],[138,32],[148,24]),
    ...road([30,83],[35,49],[82,39],[123,65]),...road([84,84],[82,39],[107,15])]},
 // A narrow pass south of Lake Ladoga. Fortified woods cover the south
 // and the shore road crosses the mouths of two small inlets.
 112:{theme:6,woods:1.05,
  height:(x,y)=>-disk(x,y,56,19,80,65)-1.8*sin(.2*x),
  rock:(x,y,n)=>y>114&&x>38&&ridge(y-128-13*cos(x*.096)+n,4),
  roads:[...road([14,147],[31,127],[53,108],[83,108],[109,88],[129,62],[150,20]),
    ...road([31,127],[63,138],[83,108],[118,140],[144,73],[129,62]),...road([53,108],[70,121],[109,88])]},
 // Open fields, zigzagging anti-tank ridgelines and railway embankment.
 113:{theme:1,woods:1.85,
  rock:(x,y,n)=>x>23&&ridge((x+2*y+7*sin(x*.1))%49-23,2.75)&&n>-.25,
  roads:[...road([16,147],[32,140],[58,134],[94,136],[133,111],[148,24]),
    ...road([16,147],[26,126],[28,110],[32,87],[64,68],[99,48],[148,24]),
    ...road([28,110],[46,100],[84,84],[133,111]),...road([32,140],[46,100],[58,134],[84,84],[99,48])]},
 // The Dnieper has no road crossing. A ferry from the south must gain
 // a foothold beneath the bluffs before reinforcements can follow.
 114:{theme:1,sea:true,
  height:(x,y)=>max(97-y+3*cos(x*.103),y-143.5+max(0,x-36)*.22),
  rock:(x,y,n)=>ridge(y-73+8*cos(.13*x)+n,3)&&gates(x,y),
  roads:[...road([14,148],[38,151],[67,145],[100,147],[128,137]),
    ...road([12,75],[37,85],[53,94],[84,84],[105,83],[135,60],[151,22]),
    ...road([37,85],[44,60],[75,44],[93,62],[105,83]),
    ...road([53,94],[57,65],[75,44],[112,22],[151,22])]},
 // Two converging escape roads cross birch woods around a rail junction.
 115:{theme:1,woods:.98,
  rock:(x,y,n)=>ridge(x+y*.75-144+n,2.1)&&n>-.4,
  roads:[...road([14,148],[40,133],[63,118],[84,84],[109,58],[148,24]),
    ...road([40,133],[28,96],[51,68],[84,84],[109,110],[141,108]),
    ...road([63,118],[84,137],[109,110],[109,58]),...road([28,96],[63,118],[109,110])]},
 // Ring streets, the canal and two crossings before the final square.
 116:{theme:4,
  height:(x,y)=>river(y,71+3*sin(.083*x),4),
  rock:(x,y,n)=>blocks(x,y,12)&&n>-.94,
  roads:[...road([14,147],[30,135],[46,107],[60,98],[84,84],[110,89],[146,89]),
    ...road([30,135],[79,135],[110,89]),...road([15,89],[46,107],[79,135],[138,122],[146,89]),
    span(80,89,49),span(117,89,43),...road([26,41],[80,49],[117,43],[149,23]),
    ...road([43,18],[82,20],[110,15],[149,23]),...road([80,49],[82,20],[117,43],[142,56],[149,23])]}
}
export const campaignMap=seed=>Number.isInteger(seed)?fronts[seed]:undefined

// Shape elevation and terrain independently. Grow orchards and blocks of
// ruins, leaving unobstructed road shoulders for manoeuvres in a column.
export function paintTheater(seed,map,random,ores,pillars){
  const N=theaterSize,d=campaignMap(seed)
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const i=x+y*N
    if((x<32&&y>=N-24)||(x>=N-32&&y<24)||hypot(x+.5-N/2,y+.5-N/2)<7)continue
    const h=d.height?.(x,y)??30
    if(h<0){map[i]='water';continue}
    if(h<(d.beach||1.4)+random()*.6){map[i]='sand';continue}
    const n=sin(x*.22+y*.14)+cos(y*.32-x*.105)+.53*sin(.68*x+.41*y)+random()*.72-.36
    if(d.rock(x,y,n))map[i]='rock'
    else if(d.theme===3)map[i]=n< -2.33&&random()<.17?'forest':n>-.98?'sand':'grass'
    else if(d.groves&&y>86&&x%4===0&&y%4===0||n>(d.woods??1.57)&&random()<.61||random()<.01)map[i]='forest'
    else if(d.theme===4&&n<-.85)map[i]='sand'
  }
  // All bridge decks use two vertical lanes. The same tiles drive ship
  // navigation, bridge destruction, repair orders and the field renderer.
  const clear=d.theme===3?'sand':'grass'
  for(const [x,y,u,v,w=1] of d.roads){
    const len=max(abs(u-x),abs(v-y))
    for(let k=0;k<=len;k++){
      const a=Math.round(x+(u-x)*k/len),b=Math.round(y+(v-y)*k/len),i=a+b*N
      if(w===2&&(map[i]==='water'||map[i+1]==='water')){
        map[i]=map[i+1]='bridge'
        continue
      }
      for(let dx=-2;dx<=w+1;dx++)for(let dy=-2;dy<=2;dy++){
        const j=i+dx+dy*N
        if(map[j]==='rock'||map[j]==='forest')map[j]=clear
      }
      for(let dx=0;dx<w;dx++)map[i+dx]='road'
    }
  }
  for(const {x,y} of ores)map[Math.floor(x)+Math.floor(y)*N]='sand'
  for(const {x,y} of pillars)map[Math.floor(x)+Math.floor(y)*N]='pillar'
  return map
}
