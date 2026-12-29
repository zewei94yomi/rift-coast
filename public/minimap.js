import { campaignMap, LAND_SIZE, cornerPoint, sizeFor, roadsFor, createMap, createOreFields, createOrePillars } from './map.js'
import { radarOnline, DEFS, visible, spottedBy, strikeFor, BEACON_SIGHT, allied, side, sightFor } from './sim.js'
import { teamColors,flagColors } from './livery.js'
import { bridgeSpans } from './demolition.js'

const basesFor = n => Array.from({length:n===LAND_SIZE?9:4},(_,corner)=>{
  const {x,y}=cornerPoint(n,corner,14,n-16)
  return [x,y]
})
const gold = '#ffce49'
const tau = 2 * Math.PI
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

// Projection is shared by the map, camera outline and the inverse touch transform.
function geometry(width, height, size, preview = false) {
  const pad = preview ? 6 : 2
  const w = preview ? Math.min(width, height * 2.45) : width
  const sx = (w / 2 - pad) / size, sy = (height / 2 - pad) / size
  const cx = width / 2
  return {
    width, height, size, cx, pad, sx, sy,
    point: (x, y) => [cx + (x - y) * sx, pad + (x + y) * sy],
  }
}

function prepare(canvas, size, preview = false) {
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return null
  const g = geometry(rect.width, rect.height, size, preview)
  const dpr = Math.min(3, globalThis.devicePixelRatio || 1)
  const width = Math.round(g.width * dpr), height = Math.round(g.height * dpr)
  if (canvas.width !== width) canvas.width = width
  if (canvas.height !== height) canvas.height = height
  const c = canvas.getContext('2d')
  c.setTransform(width / g.width, 0, 0, height / g.height, 0, 0)
  return {g, c}
}

function layer(w, h = w) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas
}

function outline(c, g) {
  const {size}=g
  c.beginPath()
  c.moveTo(...g.point(0, 0))
  c.lineTo(...g.point(size, 0))
  c.lineTo(...g.point(size, size))
  c.lineTo(...g.point(0, size))
  c.closePath()
}

// Build the terrain in square tile space, then project it as one image. This avoids
// antialiasing seams between neighboring diamonds, especially on high-DPI panels.
function terrain(seed, preview) {
  const map = createMap(seed), size = sizeFor(seed)
  const cells = preview ? 9 : 5
  const span = size * cells
  const canvas = layer(span)
  const c = canvas.getContext('2d')
  const palette = {
    1: {grass:[104,116,75], sand:[158,141,110], forest:[41,71,52], rock:[98,98,91],
      water:[26,73,90], shore:[61,107,113], road:'#b59f75'},
    2: {grass:[89,121,86], sand:[182,160,118], forest:[41,88,64], rock:[93,105,97],
      water:[19,83,104], shore:[46,134,135], road:'#c1a37f'},
    3: {grass:[154,115,77], sand:[174,131,94], forest:[91,95,59], rock:[110,72,53],
      water:[61,138,134], shore:[87,181,164], road:'#d4ac78'},
    4: {grass:[110,113,99], sand:[143,141,130], forest:[64,73,63], rock:[90,83,75],
      water:[22,57,80], shore:[61,103,123], road:'#bbad92'},
    5: {grass:[101,126,85], sand:[179,164,118], forest:[44,85,60], rock:[97,100,99],
      water:[14,73,93], shore:[68,147,143], road:'#cfbb91'},
    6: {grass:[145,159,170], sand:[168,172,171], forest:[59,82,80], rock:[90,99,119],
      water:[29,67,105], shore:[99,141,162], road:'#bda883'},
    7: {grass:[110,90,75], sand:[159,129,99], forest:[58,64,52], rock:[68,68,72],
      water:[14,54,69], shore:[56,128,115], road:'#d3ac7f'},
  }
  const rgb = palette[campaignMap(seed)?.theme||({8:4,9:6,10:5,11:4,12:3,13:6})[seed]||seed] || palette[1]
  const image = c.createImageData(span, span)
  let state = seed | 0
  const noise = () => ((state = Math.imul(state, 1664525) + 1013904223 >>> 0) / 4294967296)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, type = map[i]
    const water = type === 'water' || type === 'bridge'
    const edge = water && [i - 1, i + 1, i - size, i + size].some(n =>
      map[n] && map[n] !== 'water' && map[n] !== 'bridge')
    const color = water ? (edge ? rgb.shore : rgb.water) : (type === 'road' || type === 'pillar' ? rgb.grass : rgb[type])
    const relief = Math.sin(x * .41 + y * .25) + Math.cos(y * .51 - x * .17)
    const light = (water ? relief * 3 - 5 : relief * 7) + 10 * (noise() - .5)
    for (let py = 0; py < cells; py++) for (let px = 0; px < cells; px++) {
      const j = 4 * ((y * cells + py) * span + (x * cells + px))
      let shade = light + (noise() - .5) * (water ? 12 : 20)
      if (type === 'forest') shade += noise() * 38 - (py > px ? 35 : 9)
      if (type === 'rock') shade += px + py < cells ? 36 : -32
      if (water && edge && noise() < .15) shade += 43
      image.data[j] = color[0] + shade
      image.data[j + 1] = color[1] + shade
      image.data[j + 2] = color[2] + shade
      image.data[j + 3] = 255
    }
  }
  c.putImageData(image, 0, 0)
  c.scale(cells, cells)
  c.lineCap = 'round'
  for (let side = 0; side < (campaignMap(seed)?1:2); side++) {
    for (const [x1, y1, x2, y2, width = 1] of roadsFor(seed)) {
      c.beginPath()
      c.moveTo(x1 + width / 2, y1 + .5)
      c.lineTo(x2 + width / 2, y2 + .5)
      stroke(c, '#785c42a1', width + .22)
      stroke(c, rgb.road, width)
    }
    if(!campaignMap(seed))c.transform(-1, 0, 0, -1, size, size)
  }
  // Cross-river bridges sit above the roads.
  for (let i = 0; i < map.length; i++) {
    if (map[i] !== 'bridge') continue
    const x = i % size, y = Math.floor(i / size)
    c.fillStyle = '#716c61'
    c.fillRect(x, y, 1, 1)
    c.fillStyle = '#d7ceb5'
    c.fillRect(x, y + .09, 1, .78)
  }
  return canvas
}

function stroke(c, color, width = 1) {
  c.strokeStyle = color
  c.lineWidth = width
  c.stroke()
}

function chart(canvas, g, texture, preview) {
  const back = layer(canvas.width, canvas.height)
  const c = back.getContext('2d')
  const {width:w, height:h, size, pad, cx, sx, sy} = g
  c.setTransform(back.width / w, 0, 0, back.height / h, 0, 0)
  const glow = c.createRadialGradient(cx, h * .5, 0, cx, h * .5, w * .56)
  glow.addColorStop(0, '#25504c')
  glow.addColorStop(.74, '#102a30')
  glow.addColorStop(1, '#09171c')
  c.fillStyle = glow
  c.fillRect(0, 0, w, h)
  c.beginPath()
  const spacing = Math.max(11, h / 9)
  for (let x = cx % spacing; x < w; x += spacing) {
    c.moveTo(x, 0); c.lineTo(x, h)
  }
  for (let y = h * .5 % spacing; y < h; y += spacing) {
    c.moveTo(0, y); c.lineTo(w, y)
  }
  stroke(c, '#89d4d625', .7)
  c.beginPath()
  for (let i = 1; i < 4; i++) {
    c.moveTo(cx + i * h * .28, h * .5)
    c.arc(cx, h * .5, i * h * .28, 0, tau)
  }
  stroke(c, '#6ab5c130', .7)
  c.save()
  c.transform(sx, sy, -sx, sy, cx, pad)
  c.imageSmoothingQuality = 'high'
  c.drawImage(texture, 0, 0, size, size)
  c.restore()

  c.beginPath()
  for (let n = 12; n < size; n += 12) {
    c.moveTo(...g.point(n, 0)); c.lineTo(...g.point(n, size))
    c.moveTo(...g.point(0, n)); c.lineTo(...g.point(size, n))
  }
  stroke(c, '#fff7cf52', .65)
  outline(c, g)
  stroke(c, '#071619b0', 2.5)
  stroke(c, '#c0e8d8b8', .8)
  c.fillStyle = '#a0d9d895'
  for (let i = 1; i < 20; i++) {
    const len = i % 5 ? 2 : 5
    c.fillRect(i * w / 20, 0, 1, len)
    c.fillRect(i * w / 20, h - len, 1, len)
  }
  c.fillStyle = '#02111713'
  for (let i = 1; i < h; i += 3) c.fillRect(0, i, w, .75)
  if (preview) compass(c, g)
  return back
}

function compass(c, g) {
  const {size}=g
  const r = clamp(g.height * .073, 6, 15)
  c.save()
  c.translate(2.25 * r, 2.9 * r)
  c.fillStyle = '#d8f4ef'
  c.font = `bold ${Math.max(9, r * .9)}px monospace`
  c.textAlign = 'center'
  c.fillText('N', 1.2 * r, -1.05 * r)
  c.rotate(Math.PI / 4)
  c.beginPath()
  c.arc(0, 0, r, 0, tau)
  c.moveTo(-1.24 * r, 0); c.lineTo(1.24 * r, 0)
  c.moveTo(0, 0); c.lineTo(0, 1.2 * r)
  stroke(c, '#bddfdf99', .9)
  c.beginPath()
  c.moveTo(0, -1.15 * r)
  c.lineTo(.48 * r, .61 * r)
  c.lineTo(0, .27 * r)
  c.lineTo(-.48 * r, .61 * r)
  c.fill()
  c.restore()

  const x = g.width - 10, y = g.height - 9
  c.fillStyle = '#cee4dc'
  c.font = 'bold 10px monospace'
  c.textAlign = 'right'
  c.fillText(`${size} × ${size}`, x, y - 6)
  for (let n = 0; n < 4; n++) {
    c.fillStyle = n % 2 ? '#64a2a7' : '#d2f2e7'
    c.fillRect(x - (n + 1) * 10, y - 1, 10, 2)
  }
}

function minerals(c, g, ores, pillars) {
  const deposits = []
  for (const ore of ores) if (ore.amount > 0) deposits[ore.field] ??= ore
  const r = clamp(g.sx * 1.82, 2.6, 6)
  // Keep drills on the map after depletion, so players can find them again.
  const s = Math.max(1, r * .48)
  for (const p of pillars) {
    const [x,y] = g.point(p.x,p.y)
    c.fillStyle = '#111522'
    c.fillRect(x-s,y-2*s,2*s,3*s)
    c.fillStyle = '#fff4af'
    c.fillRect(x-s*.65,y-1.6*s,1.3*s,1.3*s)
  }
  for (const ore of deposits) {
    if (!ore) continue
    const [x, y] = g.point(ore.x, ore.y)
    const gem = ore.kind==='gem'
    c.beginPath()
    c.moveTo(x - r, y)
    c.lineTo(x, y - r)
    c.lineTo(x + r, y)
    c.lineTo(x, y + r)
    c.closePath()
    stroke(c, gem?'#420954':'#694011', 1.65)
    c.fillStyle = gem?'#ff54d7':gold
    c.fill()
    c.beginPath()
    c.moveTo(x - r * .75, y)
    c.lineTo(x, y - r * .75)
    c.lineTo(x + r * .75, y)
    c.fillStyle = gem?'#87ffff':'#fff6ae'
    c.fill()
  }
}

function marker(c, [x, y], color, radius, base) {
  c.save()
  c.translate(x, y)
  c.beginPath()
  c.arc(0, 0, radius, 0, tau)
  c.fillStyle = base ? '#071d26e6' : '#30141955'
  c.fill()
  for (const s of [-radius, radius]) {
    c.moveTo(0, s * .75); c.lineTo(0, s * 1.38)
    c.moveTo(s * .75, 0); c.lineTo(s * 1.38, 0)
  }
  stroke(c, '#031118c9', 3.2)
  stroke(c, color, 1.65)
  c.fillStyle = base ? color : '#fff2d9'
  if (base) {
    c.scale(radius, radius)
    for (const y of [-.56, -.04]) {
      c.beginPath()
      c.moveTo(0, y)
      c.lineTo(.5, y + .3)
      c.lineTo(.5, y + .61)
      c.lineTo(0, y + .31)
      c.lineTo(-.5, y + .61)
      c.lineTo(-.5, y + .3)
      c.fill()
    }
  } else c.fillRect(-1, -1, 2, 2)
  c.restore()
}

function tower(c,g,teams,b={x:g.size/2,y:g.size/2}) {
  const [x,y]=g.point(b.x,b.y)
  const r=clamp(g.width*.024,3.5,8)
  c.save()
  c.translate(x,y)
  c.rotate(Math.PI/4)
  c.beginPath()
  c.rect(-r*.75,-r*.75,r*1.5,r*1.5)
  c.fillStyle='#141a1f'
  c.fill()
  stroke(c,b.contested?'#fff':teams[b.owner]||gold,2)
  c.fillStyle='#fffcda'
  c.fillRect(-1,-1,2,2)
  c.restore()
}

// Orientation, team or faction changes reuse the last terrain. Drop the
// old backing store when another battlefield is selected on WebKit.
let lastPreview
export function preview(canvas, seed = 1, mode='pvp', faction='allies', assignment=null) {
  const size=sizeFor(seed), bases=basesFor(size)
  const frame = prepare(canvas, size, true)
  if (!frame) return
  const {g, c} = frame
  const teams=teamColors({factions:[faction]})
  if(lastPreview?.seed!==seed){
    if(lastPreview)lastPreview.texture.width=1
    lastPreview={seed,texture:terrain(seed,true)}
  }
  const background=chart(canvas,g,lastPreview.texture,true)
  c.drawImage(background,0,0,g.width,g.height)
  background.width=1
  minerals(c, g, createOreFields(seed), createOrePillars(seed))
  tower(c,g,teams)
  const radius = clamp(g.height * (mode==='coop'?.043:.051), 5, 12)
  if(mode==='coop'&&size<120)bases[2]=[26,size-13]
  if(assignment){
    assignment.starts.forEach((index,i)=>{
      const p=g.point(...bases[index])
      const r=size===LAND_SIZE?clamp(g.height*.047,6,11):clamp(radius+2,7,14)
      c.fillStyle=assignment.colors[i]
      c.beginPath();c.arc(...p,r,0,tau);c.fill();stroke(c,'#041213',2)
      c.fillStyle='#081719';c.textBaseline='middle';c.textAlign='center'
      c.font='bold '+Math.round(1.45*r)+'px sans-serif'
      c.fillText(assignment.seats[i]+1,p[0],p[1]+.5)
    })
  }else bases.slice(0,mode==='coop'?3:2).forEach((xy, i) => marker(c, g.point(...xy), teams[i], radius, true))
}

function warning(c,g,strike,time,friendly,d){
  const [x,y]=g.point(strike.x,strike.y)
  const accent=friendly&&!d.friendlyFire?'#a1ffb7':'#ff5731'
  const pulse=(Math.sin(time*9)+1)*.5
  if(strike.kind!=='super'){
    c.beginPath()
    c.arc(x,y,4+pulse*4,0,tau)
    stroke(c,'#171613',3.5)
    stroke(c,accent,2)
    return
  }
  // The ellipse is the physical blast footprint. An outer reticle and a
  // countdown stay legible when the phone HUD compresses the vertical axis.
  const radius=d.radius*Math.SQRT2
  const size=clamp(radius*g.sx+3,12,19)
  const seconds=Math.max(1,Math.ceil(strike.time-time))
  c.save()
  c.beginPath()
  c.ellipse(x,y,radius*g.sx,radius*g.sy,0,0,tau)
  c.fillStyle=accent+'58'
  c.fill()
  stroke(c,'#141415',3)
  stroke(c,accent,1.4)
  c.beginPath()
  for(let i=0;i<4;i++){
    const a=i*tau/4,dx=Math.cos(a),dy=Math.sin(a)
    const d=size+pulse*3
    c.moveTo(x+dx*d,y+dy*d)
    c.lineTo(x+dx*(d-5),y+dy*(d-5))
    c.moveTo(x+Math.cos(a+.24)*d,y+Math.sin(a+.24)*d)
    c.arc(x,y,d,a+.24,a+Math.PI*.5-.24)
  }
  stroke(c,'#110f0e',3)
  stroke(c,pulse>.62?'#ffe4b0':accent,1.5)
  c.font='bold 12px monospace'
  c.textBaseline='middle'
  c.textAlign='center'
  c.lineWidth=3
  c.strokeStyle='#171511'
  c.strokeText(String(seconds),x,y+.8)
  c.fillStyle='#fff3b4'
  c.fillText(String(seconds),x,y+.8)
  c.restore()
}

export class Minimap {
  constructor(canvas, seed = 1) {
    this.size=sizeFor(seed)
    this.bases=basesFor(this.size)
    this.pillars=createOrePillars(seed)
    this.canvas = canvas
    this.texture = terrain(seed, false)
  }

  point(clientX, clientY) {
    const size=this.size
    const rect = this.canvas.getBoundingClientRect()
    if (!rect.width || !rect.height) return {x:size / 2, y:size / 2}
    const g = geometry(rect.width, rect.height, size)
    const diff = (clientX - rect.left - g.cx) / g.sx
    const sum = (clientY - rect.top - g.pad) / g.sy
    const limit = n => clamp(n, .01, size - .01)
    return {x:limit((sum + diff) / 2), y:limit((sum - diff) / 2)}
  }

  draw(game, player, view, selected, aim=null, explored=null) {
    const frame = prepare(this.canvas, this.size)
    if (!frame) return
    const teams=teamColors(game)
    const {c, g} = frame
    const {width:w, height:h, sx, sy} = g
    if (this.back?.width !== this.canvas.width || this.back?.height !== this.canvas.height) {
      if(this.back)this.back.width=1
      this.back = chart(this.canvas, g, this.texture, false)
    }
    c.drawImage(this.back, 0, 0, w, h)
    c.save()
    outline(c, g)
    c.clip()
    if(explored&&radarOnline(game,player)){
      c.globalAlpha=.62
      c.drawImage(explored,g.cx-g.sx*this.size,g.pad,g.sx*this.size*2,g.sy*this.size*2)
      c.globalAlpha=1
    }else{
      c.fillStyle = '#02162383'
      c.fillRect(0, 0, w, h)
    }
    c.beginPath()
    for (const e of game.entities) {
      if (!allied(e.owner,player,game) || e.hp <= 0) continue
      const [x, y] = g.point(e.x, e.y)
      const sight = sightFor(game,e) * Math.SQRT2
      c.moveTo(x + sight * sx, y)
      c.ellipse(x, y, sight * sx, sight * sy, 0, 0, tau)
    }
    if(game.beacon?.owner===side(player,game)){
      const [x,y]=g.point(game.beacon.x,game.beacon.y)
      const r=BEACON_SIGHT*Math.SQRT2
      c.moveTo(x+r*sx,y)
      c.ellipse(x,y,r*sx,r*sy,0,0,tau)
    }
    c.clip()
    c.drawImage(this.back, 0, 0, w, h)
    c.restore()

    const scan = (game.time * .17 % 1) * (h + 16)
    const sweep = c.createLinearGradient(0, scan - 16, 0, scan)
    sweep.addColorStop(0, '#5af9ca00')
    sweep.addColorStop(1, '#5af9ca26')
    c.fillStyle = sweep
    c.fillRect(0, scan - 16, w, 16)
    minerals(c, g, game.ores, this.pillars)
    const bases=this.bases
    game.factions.forEach((_,enemy)=>{
      if(allied(enemy,player,game)||game.eliminated?.[enemy])return
      const home=bases[game.corners?.[enemy]??enemy]
      if (!visible(game, player, ...home)) marker(c, g.point(...home), teams[enemy], clamp(w * .027, 4, 8), false)
    })
    for (const e of game.entities) {
      if (e.hp <= 0 || !spottedBy(game,player,e)) continue
      const [x, y] = g.point(e.x, e.y)
      const def = DEFS[e.type]
      if(e.owner===player && selected?.has(e.id)) {
        const small=selected.size>8
        const radius=def.naval ? (def.wing?1.28:1)*clamp(sx*2.1,3.3,5.2)+2 :
          def.kind==='building'?clamp(def.size*sx,4,10)+1 : e.type==='mcv'?7 : clamp(sx*1.55,2.4,4.7)
        c.beginPath()
        c.arc(x,y,radius,0,tau)
        stroke(c,'#062627',small?2.2:3.2)
        stroke(c,'#b3ffad',small?1.1:1.65)
        if(def.capacity && e.goal && (e.order==='unload'||e.order==='loading')){
          const [u,v]=g.point(e.goal.x,e.goal.y)
          c.save()
          c.setLineDash([3,3])
          c.beginPath()
          c.moveTo(x,y)
          c.lineTo(u,v)
          stroke(c,'#0a2124',2.8)
          stroke(c,'#d7ff9e',1.3)
          c.restore()
          c.beginPath()
          c.arc(u,v,4,0,tau)
          stroke(c,'#0a2124',3.4)
          stroke(c,'#d7ff9e',1.6)
        }
      }
      if(e.type==='mcv'){
        const r=clamp(sx*2.8,3.7,5.8)
        c.beginPath()
        c.moveTo(x,y-r)
        c.lineTo(x+r,y-.6)
        c.lineTo(x+r*.74,y+r*.77)
        c.lineTo(x-r*.74,y+r*.77)
        c.lineTo(x-r,y-.6)
        c.closePath()
        stroke(c,'#041319',3)
        stroke(c,'#fff9b4',1.3)
        c.fillStyle=teams[e.owner]
        c.fill()
        continue
      }
      if(def.naval){
        const r=clamp(sx*2.1,3.3,5.2)*(def.wing?1.28:1)
        const a=(e.angle||0)+Math.PI/4
        const u=sx*Math.cos(a),v=sy*Math.sin(a),scale=r/Math.hypot(u,v)
        const dx=u*scale,dy=v*scale
        c.beginPath()
        c.moveTo(x+dx*1.25,y+dy*1.25)
        c.lineTo(x-dx*.85-dy*.76,y-dy*.85+dx*.76)
        c.lineTo(x-dx*.52,y-dy*.52)
        c.lineTo(x-dx*.85+dy*.76,y-dy*.85-dx*.76)
        c.closePath()
        stroke(c,'#041319',1.8)
        c.fillStyle=teams[e.owner]
        c.fill()
        if (def.wing||def.capacity||def.torpedoes) {
          // Headings remain visible even on a 68px-high phone radar.
          c.beginPath()
          if(def.torpedoes)c.arc(x,y,r*.99,0,tau)
          else if(def.capacity)c.rect(x-r*.89,y-r*.89,r*1.78,r*1.78)
          else {c.moveTo(x-dx*.52,y-dy*.52);c.lineTo(x+dx*.85,y+dy*.85)}
          stroke(c,'#10232a',2.2)
          stroke(c,def.capacity?'#ffdc8d':'#d2f6ff',1.1)
          if(def.capacity && e.cargoIds?.length){
            c.fillStyle='#fff6a0'
            c.fillRect(x-1,y-1,2,2)
          }
        }
        continue
      }
      const size = def.kind === 'building' ? clamp(def.size * sx * 1.4, 3, 12) : clamp(sx * 1.42, 2.1, 4)
      c.fillStyle = '#041319'
      c.fillRect(x - size / 2 - .65, y - size / 2 - .65, size + 1.3, size + 1.3)
      c.fillStyle = teams[e.owner]
      c.fillRect(x - size / 2, y - size / 2, size, size)
      if (e.type === 'hq') {
        c.fillStyle = '#fffce2'
        c.fillRect(x - size / 5, y - size / 5, size * .4, size * .4)
      }
    }

    for(const f of game.flights||[]) {
      if(f.start>game.time || f.hp<=0 || !spottedBy(game,player,f))continue
      const [x,y]=g.point(f.x,f.y)
      const a=f.angle+Math.PI/4, u=sx*Math.cos(a),v=sy*Math.sin(a),scale=3/Math.hypot(u,v)
      c.beginPath()
      c.moveTo(x-u*scale,y-v*scale)
      c.lineTo(x+u*scale,y+v*scale)
      stroke(c,'#101820',3.1)
      stroke(c,teams[f.owner],1.8)
      c.fillStyle='#fffbe2'
      c.fillRect(x+u*scale-1,y+v*scale-1,2,2)
    }
    tower(c,g,flagColors(game),game.beacon)
    if(game.landVersion)for(const {key,cx,cy} of bridgeSpans(game.seed)){
      if(game.landmarks?.[key]!==0)continue
      const [x,y]=g.point(cx,cy),r=clamp(sx*1.45,3,6)
      c.beginPath()
      c.moveTo(x-r,y-r);c.lineTo(x+r,y+r)
      c.moveTo(x+r,y-r);c.lineTo(x-r,y+r)
      stroke(c,'#22100a',4)
      stroke(c,'#ff9136',2)
    }
    const left = g.cx + view.left / 40 * sx, top = g.pad + view.top / 20 * sy
    const width = (view.right - view.left) / 40 * sx, height = (view.bottom - view.top) / 20 * sy
    c.beginPath()
    c.rect(left, top, width, height)
    stroke(c, '#001017a0', 2.7)
    stroke(c, '#ffffee', 1.1)
    if(aim){
      const d=strikeFor(game,'super',player),r=d.radius*Math.SQRT2
      const color=d.friendlyFire?'#ff9055':'#90ffc7'
      c.beginPath()
      c.ellipse(...g.point(aim.x,aim.y),r*g.sx,r*g.sy,0,0,tau)
      c.fillStyle=color+'40';c.fill()
      stroke(c,'#160f0e',3);stroke(c,color,1.5)
    }
    for(const strike of game.strikes||[])warning(c,g,strike,game.time,allied(strike.owner,player,game),strikeFor(game,strike.kind,strike.owner))
    for(const p of game.mission?.markers||[]){
      const [x,y]=g.point(p.x,p.y),r=5+1.5*Math.sin(game.time*4)
      c.beginPath()
      c.moveTo(x-r,y);c.lineTo(x,y-r);c.lineTo(x+r,y);c.lineTo(x,y+r);c.closePath()
      stroke(c,'#22120b',4);stroke(c,'#ffd555',2)
      c.fillStyle='#fffad6';c.fillRect(x-1.5,y-1.5,3,3)
    }
    for(const ping of game.pings||[]){
      const radius=6+((game.time-ping.time)*1.5%1)*10
      marker(c,g.point(ping.x,ping.y),teams[ping.owner],radius,false)
    }
  }
}
