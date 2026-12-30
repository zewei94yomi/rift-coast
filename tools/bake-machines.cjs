#!/usr/bin/env node
// Rebuild the optional local pose cache after changing public/sprites.js.
// No dependency is needed by the game. For this tool use Node 22+ with
// npm install --no-save --package-lock=false @napi-rs/canvas@0.1.100 sharp@0.35.6
// node tools/bake-machines.cjs
// For a faction comparison sheet use node tools/bake-machines.cjs --sheet
// For just the new landing fleet and its art sheet add --fleet
// For all land and aircraft poses, including national units, add --field
const {createCanvas,loadImage} = require('@napi-rs/canvas')
const sharp = require('sharp')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
global.document = {createElement: () => createCanvas(1,1)}
const {forEachModelFrame,drawIcon,MINIATURES} = require('../public/sprites.js')
const assets = path.resolve(__dirname,'../public/assets')
async function build(pack){
  const frames={}, rects=[]
  const shadows=new Map()
  const pad=1, width=2048

  // Keep silhouettes separate for faction-specific meshes.
  forEachModelFrame((key,f,type)=>{
    const {x,y,w,h,sx,sy,fx}=f
    const soldier=['rifle','rocket','mortar','heavy','commando','engineer','sharpshooter','radTrooper','saboteur','para'].includes(type)
    const ratio=type==='teslaTank'?1.46:pack.endsWith('-fleet') ? 1.46 : soldier ? 1.33 : w>140 ? 1.33 :
      type.endsWith('Gun')||type==='tank'||type==='arty'||type==='heli' ? 1.3 : 1.1
    const scaling=Math.min(1,ratio*w/f.cv.width)
    const w0=Math.ceil(f.cv.width*scaling),h0=Math.ceil(f.cv.height*scaling)
    const item=frames[key]={x,y,w,h,w0,h0,fx}
    rects.push({w:w0,h:h0,canvas:f.cv,place:(u,v)=>Object.assign(item,{u,v})})
    const id=key.replace(/#[a-f0-9]+/,'team')
    const unique=type==='hq'?key:id
    if(!shadows.has(unique)){
      const sw=f.shadow.width, sh=f.shadow.height
      const sample=w>140 ? .56 : soldier ? .49 : .43
      const sw0=Math.ceil(sw*sample),sh0=Math.ceil(sh*sample)
      const group={sw,sh,frames:[]}
      shadows.set(unique,group)
      rects.push({w:sw0,h:sh0,canvas:f.shadow,place:(su,sv)=>{
        for(const dst of group.frames) Object.assign(dst,{su,sv,sw,sh,sw0,sh0})
      }})
    }
    const group=shadows.get(unique)
    assert.equal(group.sw,f.shadow.width)
    assert.equal(group.sh,f.shadow.height)
    Object.assign(item,{sx,sy})
    group.frames.push(item)
  },pack)
  const shelves=[]
  let height=0
  rects.sort((a,b)=>b.h-a.h||b.w-a.w)
  for(const r of rects){
    let shelf=shelves.find(s=>width-s.start>=r.w+2*pad)
    if(!shelf){
      shelf={start:0,y:height}
      height+=r.h+2*pad
      shelves.push(shelf)
    }
    r.x=shelf.start+pad
    r.y=shelf.y+pad
    shelf.start+=r.w+2*pad
    r.place(r.x,r.y)
  }
  assert(height<=4096,'Atlas too tall for compact device textures')
  for(const [key,f] of Object.entries(frames)){
    assert(f.u>0 && f.v>0 && f.u+f.w0<width && f.v+f.h0<height,'Invalid pose '+key)
    assert(f.su>0 && f.sv>0 && f.su+f.sw0<width && f.sv+f.sh0<height,'Invalid shadow '+key)
  }
  const output=createCanvas(width,height)
  const ctx=output.getContext('2d')
  ctx.imageSmoothingEnabled=true
  ctx.imageSmoothingQuality='high'
  for(const {canvas,x,y,w,h} of rects)ctx.drawImage(canvas,x,y,w,h)
  console.log(Object.keys(frames).length+' poses, '+width+'×'+height+' px, '+(width*height/262144).toFixed(2)+' MiB decoded')
  const bytes=await sharp(output.toBuffer('image/png')).webp({quality:94,alphaQuality:100,smartSubsample:true,effort:5}).toBuffer()
  const data=JSON.stringify(frames,(_,v)=>typeof v==='number'?Math.round(v*1000)/1000:v)
  fs.writeFileSync(path.join(assets,'machines'+pack+'.webp'),bytes)
  fs.writeFileSync(path.join(assets,'machines'+pack+'.json'),data)
  console.log(bytes.length+' bytes image, '+data.length+' bytes index')
}

// One national card, kept outside the original grid so older card addresses
// remain stable. Render once at build time, including an electrical storm.
async function inductorCard(){
  const out=createCanvas(320,320),c=out.getContext('2d')
  let seed=821
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const sky=c.createLinearGradient(0,0,0,320)
  for(const [t,color] of [[0,'#0e1f3d'],[.28,'#526993'],[.46,'#ff7943'],[.51,'#ffdfa8'],[.61,'#452c30'],[1,'#0b121c']])sky.addColorStop(t,color)
  c.fillStyle=sky;c.fillRect(0,0,320,320)
  for(let i=0;i<310;i++){
    const x=random()*380-30,y=random()*230-20
    c.fillStyle=y>135?'#0e172539':random()<.53?'#fbe9e00d':'#0d0c1727'
    c.beginPath();c.ellipse(x,y,random()*47+7,random()*9+2,-.26,0,2*Math.PI);c.fill()
  }
  for(let i=0;i<12000;i++){
    c.fillStyle=random()<.5?'#190d144d':'#fff0d029'
    c.fillRect(random()*320,random()*320,random()*2,random()*1.7)
  }
  c.save();c.translate(160,152);c.rotate(-.12)
  const glow=c.createRadialGradient(0,-113,5,0,-113,173)
  glow.addColorStop(0,'#d2fdff');glow.addColorStop(.25,'#5ba6fad7');glow.addColorStop(1,'#047fff00')
  c.fillStyle=glow;c.fillRect(-200,-200,400,400)
  for(const side of [-1,1]){
    c.beginPath();c.moveTo(0,-113)
    for(let j=1;j<28;j++){
      const x=j*side*7,y=-113+Math.sin(j*.37*side)*16+j*1.2+random()*20
      c.lineTo(x,y)
      if(j%7===0){
        for(let k=1;k<=5;k++)c.lineTo(x+side*(k*10+random()*13),y-12*k)
        c.moveTo(x,y)
      }
    }
    c.lineJoin='round'
    for(const [w,color] of [[11,'#1866ff66'],[4,'#65c3ff'],[1.8,'#edffff']]){
      c.strokeStyle=color;c.lineWidth=w;c.stroke()
    }
  }
  c.shadowColor='#02050b';c.shadowBlur=19;c.shadowOffsetY=9
  drawIcon(c,'teslaTank',-166,-136,332,303,'#ef5540','soviet',true)
  c.restore()
  for(let i=0;i<90;i++){
    const x=random()*320,y=random()*195+110
    if(x>67&&x<271&&y<220)continue
    c.strokeStyle=random()<.5?'#ff682d80':'#ffdc74a9'
    c.lineWidth=random()*1.7
    c.beginPath();c.moveTo(x,y);c.lineTo(x+random()*6,y-random()*10);c.stroke()
  }
  await sharp(out.toBuffer('image/png')).webp({quality:92,smartSubsample:true,effort:5})
    .toFile(path.join(assets,'tesla.webp'))
}

async function comparison(){
  const {defFor}=require('../public/sim.js')
  const g={factions:['allies','soviet']}
  const order=['hq','power','barracks','refinery','factory','radar','lab','superweapon',
  'airfield','shipyard','depot','wall','turret','bunker','flak','mcv','rifle','rocket','mortar','heavy',
  'commando','harvester','scout','aa','tank','arty','assault','heli','fighter','cutter','destroyer','cruiser',
  'transport','submarine','carrier']
  const w=218,h=174,pad=32,gap=28,width=pad*2+10*w+gap,height=7*h+154
  const out=createCanvas(width,height)
  const c=out.getContext('2d')
  const box=(x,y,w,h,col)=>{c.fillStyle=col;c.fillRect(x,y,w,h)}
  const label=(x,y,t,col,size,align='left',font='Heiti TC')=>{
    c.fillStyle=col;c.font='bold '+size+'px "'+font+'"'
    c.textAlign=align
    c.fillText(t,x,y)
  }
  const atlas=await loadImage(path.join(assets,'miniatures.webp'))
  box(0,0,width,height,'#0b1015')
  label(pad,49,'裂岸行动   /   阵营装备图鉴','#f4f0d8',29)
  label(width-pad,49,'RIFT  COAST     /     FIELD  MANUAL','#797f86',16,'right','Menlo')
  for(let side=0;side<2;side++){
    const ox=pad+side*(w*5+gap)
    const hi=side?'#fa8b60':'#76d9ee'
    box(ox,72,5*w-3,45,side?'#4d2c27':'#173847')
    box(ox,72,6,45,hi)
    label(ox+18,103,side?'苏联':'盟军',hi,24)
    label(ox+5*w-19,102,side?'重甲突击   /   火力覆盖':'机动穿插   /   精确打击','#fbf1e1',19,'right')
    order.forEach((key,i)=>{
      if(key==='mortar'&&!side)key='sharpshooter'
      const def=defFor(g,side,key),idx=MINIATURES.indexOf(key)+40*side
      const x=ox+(i%5)*w,y=121+Math.floor(i/5)*h
      const bg=c.createRadialGradient(x+w/2,y+h*.5,4,x+w*.5,y+h*.35,127)
      bg.addColorStop(0,side?'#463d38':'#364550')
      bg.addColorStop(1,side?'#242224':'#17222b')
      box(x,y,w-3,h-3,bg)
      const dark=def.kind==='building'||def.naval
      const sw=dark?180:152,sh=sw/1.4
      c.save()
      c.translate(x+w/2,y+69)
      c.beginPath()
      c.ellipse(4,sh*.37,sw*.31,sh*.078,0,0,Math.PI*2)
      c.fillStyle='#00000033';c.fill()
      if(key==='sharpshooter')drawIcon(c,key,-sw/2,-sh/2,sw,sh,'#28c8db','allies',true)
      else c.drawImage(atlas,(idx%8)*224,Math.floor(idx/8)*160,224,160,-sw/2,-sh/2,sw,sh)
      c.restore()
      label(x+w/2,y+155,def.name,'#f0ebdc',19,'center')
    })
  }
  const dir=path.resolve(__dirname,'../previews/v5')
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(path.join(dir,'models.png'),out.toBuffer('image/png'))
}


// Tactical plate drawn from the game's actual meshes and combat definitions.
function navalSheet(){
  const {defFor}=require('../public/sim.js')
  const {drawEntity}=require('../public/sprites.js')
  const g={factions:['allies','soviet']}
  const types=['transport','submarine','carrier']
  const traits=[
    ['气垫推进，快速抢滩','装甲履带，掩护登陆'],
    ['双鱼雷连射','重型鱼雷单发'],
    ['三机编队，远程突击','双机编队，范围轰炸']
  ]
  const width=1752,height=1104,margin=36,w=830,h=290
  const out=createCanvas(width,height),c=out.getContext('2d')
  const box=(x,y,w,h,paint)=>{c.fillStyle=paint;c.fillRect(x,y,w,h)}
  const label=(x,y,text,paint,size,align='left',font='Heiti TC')=>{
    c.font='bold '+size+'px "'+font+'"'
    c.textAlign=align
    c.fillStyle=paint
    c.fillText(text,x,y)
  }
  const ink='#f6f0dd',muted='#aeb9ba',gold='#f9cc75'
  box(0,0,width,height,'#0b1015')
  label(margin,58,'裂岸行动   /   海军装备图鉴',ink,36)
  label(width-margin,56,'RIFT COAST     /     NAVAL COMMAND     05','#7b8a93',17,'right','Menlo')
  for(let side=0;side<2;side++){
    const army=g.factions[side],colour=side?'#ef5540':'#28c8db'
    const hi=side?'#ff9776':'#75dbe8',ox=margin+side*(w+20)
    box(ox,87,w,59,side?'#492b28':'#173948')
    box(ox,87,7,59,hi)
    label(ox+24,127,side?'苏联':'盟军',hi,29)
    label(ox+w-28,124,side?'重装登陆   /   区域压制':'快速投送   /   远程突击',ink,21,'right')
    types.forEach((key,i)=>{
      const d=defFor(g,side,key)
      c.save()
      c.translate(ox,151+i*(h+6))
      c.beginPath();c.rect(0,0,w,h);c.clip()
      const bg=c.createRadialGradient(198,138,0,198,138,366)
      bg.addColorStop(0,side?'#54403a':'#365762')
      bg.addColorStop(1,side?'#221f22':'#142029')
      box(0,0,w,h,bg)
      // Range rings and reticle marks sit behind the silhouette.
      c.lineWidth=1
      for(const r of [58,102,147]){
        c.strokeStyle=hi+'27'
        c.beginPath();c.arc(202,146,r,0,Math.PI*2);c.stroke()
      }
      for(let j=0;j<60;j++){
        const a=j*Math.PI/30
        c.save();c.translate(202,146);c.rotate(a)
        box(147,-.5,j%5?4:11,1,hi+'66')
        c.restore()
      }
      box(22,145,360,1,hi+'23')
      box(201,0,1,h,hi+'23')
      label(22,34,'0'+(i+1),hi,16,'left','Menlo')
      c.save()
      c.shadowColor='#02050cb3'
      c.shadowOffsetY=9
      c.shadowBlur=9
      drawIcon(c,key,12,22,380,245,colour,army,true)
      c.restore()
      const left=420
      label(left,61,d.name,ink,34)
      label(w-27,61,'$'+d.cost,gold,24,'right','Menlo')
      box(left,84,w-left-28,1,'#d1e6e639')
      label(left,127,traits[i][side],hi,23)
      const stats=['耐久 '+d.hp, key==='transport'?'舱位 '+d.capacity:'射程 '+d.range, '建造 '+d.time+' 秒']
      label(left,165,stats.join('   /   '),muted,19)
      c.save()
      c.translate(left+103,key==='carrier'?253:245)
      const scale=key==='carrier'?1.04:1.19
      c.scale(scale,scale)
      drawEntity(c,{type:key,angle:-Math.PI/4},1,colour,false,army)
      c.restore()
      const unlock=d.requires[0]||d.producer
      label(w-27,218,'解锁条件',muted,16,'right')
      label(w-27,250,defFor(g,side,unlock).name,ink,21,'right')
      c.restore()
    })
  }
  label(margin,1074,'装载步兵占 1 格，战车占 3 格。运输船可以直接驶上海滩部署部队。',muted,20)
  label(width-margin,1074,'所有舰艇均需先建造船坞。',muted,20,'right')
  const dir=path.resolve(__dirname,'../previews/v5')
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(path.join(dir,'ships.png'),out.toBuffer('image/png'))
}

async function icons(){
  const w=224,h=160,columns=8
  const output=createCanvas(w*columns,h*10)
  const c=output.getContext('2d')
  for(let seat=0;seat<2;seat++){
    const color=seat?'#ef5540':'#28c8db',faction=seat?'soviet':'allies'
    MINIATURES.forEach((type,i)=>{
      const x=i%columns*w,y=(Math.floor(i/columns)+seat*5)*h
      c.save()
      c.beginPath()
      c.rect(x,y,w,h)
      c.clip()
      drawIcon(c,type,x+8,y+6,w-16,h-12,color,faction,true)
      c.restore()
    })
  }
  const pixels=output.toBuffer('image/png')
  await sharp(pixels).webp({quality:94,alphaQuality:100,smartSubsample:true,effort:5})
    .toFile(path.join(assets,'miniatures.webp'))
}
// Separate portraits let existing saved icon indices remain stable. Render
// the actual mesh under a backlit sky with the laboratory running at charge.
async function phaseCards(){
  for(const faction of ['allies','soviet']){
    const red=faction==='soviet',team=red?'#ef5540':'#28c8db'
    const out=createCanvas(320,320),c=out.getContext('2d')
    let seed=red?683:7721
    const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
    const sky=c.createLinearGradient(0,0,46,320)
    const palette=red?['#251623','#801e24','#ef6431','#ffda86','#3a1718','#160c18']:
      ['#060b32','#19446d','#50b2e3','#f7f4d8','#172436','#101629']
    for(const [i,t] of [0,.23,.42,.55,.82,1].entries())sky.addColorStop(t,palette[i])
    c.fillStyle=sky;c.fillRect(0,0,320,320)
    for(let i=0;i<350;i++){
      const x=random()*380-30,y=random()*210
      c.fillStyle=i%2?'#250e281f':'#ededff0f'
      c.beginPath();c.ellipse(x,y,random()*54+12,random()*12+2,red?.19:-.3,0,2*Math.PI);c.fill()
    }
    // Rim-lit dust, high clouds, flecks lifted by the field.
    for(let i=0;i<10000;i++){
      c.fillStyle=i%2?'#ffe3c53c':'#06152a48'
      c.fillRect(random()*320,random()*320,random()*2,random()*1.8)
    }
    c.save()
    c.globalCompositeOperation='lighter'
    const light=c.createRadialGradient(164,103,6,164,103,151)
    light.addColorStop(0,'#fee8bb')
    light.addColorStop(.34,red?'#ec3312ac':'#007cfaad')
    light.addColorStop(1,'#26081200')
    c.fillStyle=light;c.fillRect(0,0,320,320)
    for(let i=0;i<32;i++){
      const a=random()*Math.PI*2, r=random()*128+58
      const y=102+Math.sin(a)*r,x=160+Math.cos(a)*r
      c.beginPath();c.moveTo(x,y)
      c.lineTo(x+Math.cos(a)*23,y+Math.sin(a)*23)
      c.strokeStyle=i%5?'#fee3cf2b':'#e1ffffff'
      c.lineWidth=random()*1.9;c.stroke()
    }
    c.restore()
    c.translate(160,121)
    c.rotate(red?.077:-.115)
    drawIcon(c,'phaseLab',-209,-112,418,362,team,faction,true)
    c.setTransform(1,0,0,1,0,0)
    const vignette=c.createRadialGradient(160,106,56,160,106,206)
    vignette.addColorStop(0,'#06132100')
    vignette.addColorStop(1,'#040817ac')
    c.fillStyle=vignette;c.fillRect(0,0,320,320)
    for(let i=0;i<130;i++){
      const x=random()*320,y=random()*260
      c.fillStyle=red?'#ffac609a':'#b8fcff96'
      c.fillRect(x,y,1.1,random()*3)
    }
    await sharp(out.toBuffer('image/png')).webp({quality:91,effort:5}).toFile(path.join(assets,'phase-'+faction+'.webp'))
  }
}

async function main(){
  const packs=['','-team','-mirror','-team-allies','-mirror-allies','-violet','-violet-allies'].flatMap(s=>[s,s+'-extra'])
  packs.push('-phase','-tesla','-fleet','-team-fleet','-mirror-fleet','-violet-fleet')
  const selected=process.argv[2]
  if(selected==='--sheet')return comparison()
  if(selected==='--ships')return navalSheet()
  if(selected==='--violet'){
    for(const name of packs.filter(name=>name.startsWith('-violet')))await build(name)
    return
  }
  if(selected&&!['--field','--fleet'].includes(selected))assert(packs.some(s=>'machines'+s===selected),'Unknown atlas name')
  if(!['machines-phase','machines-tesla'].includes(selected))await icons()
  for(const group of packs){
    if(selected==='--field' && group.endsWith('-fleet'))continue
    if(selected==='--fleet' && !group.endsWith('-fleet'))continue
    if(selected?.startsWith('machines') && 'machines'+group!==selected)continue
    console.log('machines'+group)
    await build(group)
    if(group==='-tesla')await inductorCard()
    if(group==='-phase')await phaseCards()
  }
  if(selected==='--fleet')await navalSheet()
}
main().catch(e=>{console.error(e);process.exitCode=1})
