// Export a field reference directly from the current meshes and stats.
const {chromium}=require('playwright')
const {once}=require('node:events')
const {writeFile,mkdir}=require('node:fs/promises')
const path=require('node:path')
;(async()=>{
  const {createLanServer}=await import('../server.js')
  const s=createLanServer()
  s.listen(0,'127.0.0.1')
  await once(s,'listening')
  let b
  try{
    b=await chromium.launch({headless:true,channel:process.env.CHANNEL||undefined})
    const page=await b.newPage()
    await page.goto('http://127.0.0.1:'+s.address().port+'/')
    const png=await page.evaluate(async()=>{
      const {DEFS}=await import('./sim.js'),{drawIcon}=await import('./sprites.js')
      const canvas=document.createElement('canvas')
      const W=canvas.width=1095,H=canvas.height=1256,c=canvas.getContext('2d')
      const ink='#f7efdc',gold='#f5ca7d',grey='#b0c0ca'
      function rect(x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
      function label(t,x,y,size,color=ink,align='left',weight=600){
        c.font=weight+' '+size+'px "PingFang SC",system-ui,sans-serif'
        c.textAlign=align;c.fillStyle=color;c.fillText(t,x,y)
      }
      const units=[
        ['tankHunter','载具  /  工厂、雷达','优先击穿坦克，难以对付步兵建筑'],
        ['sharpshooter','步兵  /  兵营、雷达','射程 14 格，擅长狙杀敌方步兵'],
        ['falcon','载具  /  机场','双弹齐射，专攻地面与建筑'],
        ['para','步兵  /  兵营、机场','选中机场，花 70 支援伞降 5 人'],
        ['teslaTank','载具  /  工厂、雷达','移动放电，电弧跳到附近另一名敌人'],
        ['saboteur','步兵  /  兵营、雷达','近身爆破，波及附近友军和桥梁'],
        ['blastCar','载具  /  工厂、雷达','高速自爆，半径 3.5 格，可炸桥'],
        ['radTrooper','步兵  /  兵营、雷达','留下 5 秒辐射区，压制地面部队'],
        ['siegeGun','防御  /  雷达','射程 16 格，炮弹溅射地面目标']
      ]
      rect(0,0,W,H,'#0b1117')
      rect(38,40,6,46,gold)
      label('裂岸行动',64,74,38)
      label('九国专属装备',268,74,33,grey)
      label('RIFT COAST    /    15.0',W-38,73,21,gold,'right',700)
      for(const [i,[t,req,desc]] of units.entries()){
        const d=DEFS[t],soviet=d.faction==='soviet',faction=d.faction||'allies'
        const accent=soviet?'#ff9674':d.faction?'#7adff4':'#92e0a7'
        const x=38+i%3*345,y=122+Math.floor(i/3)*372
        rect(x,y,329,353,'#172129')
        const grad=c.createRadialGradient(x+164,y+137,9,x+164,y+137,235)
        grad.addColorStop(0,soviet?'#814236':d.faction?'#255164':'#2f5445')
        grad.addColorStop(1,'#101822')
        rect(x,y,329,219,grad)
        for(let j=0;j<10;j++)rect(x+16+j*33,y,1,219,'#ffffff08')
        for(let j=0;j<7;j++)rect(x,y+8+j*33,329,1,'#ffffff08')
        rect(x,y,329,3,accent)
        label(d.country?(soviet?'苏联阵营':'盟军')+'   /   '+d.country:'两军通用',x+19,y+33,17,accent)
        label('$'+d.cost,x+310,y+33,18,gold,'right',700)
        c.save()
        c.shadowColor='#000b';c.shadowBlur=9;c.shadowOffsetY=8
        drawIcon(c,t,x+28,y+48,273,155,soviet?'#ef5540':d.faction?'#28c8db':'#5ee24b',faction,true)
        c.restore()
        label(d.name,x+18,y+259,27)
        label(req,x+18,y+294,18,accent)
        label(desc,x+18,y+330,17,grey,'left',500)
      }
      return canvas.toDataURL().split(',')[1]
    })
    const dir=path.resolve(__dirname,'../previews/v15')
    await mkdir(dir,{recursive:true})
    await writeFile(path.join(dir,'specialists.png'),Buffer.from(png,'base64'))
  }finally{await b?.close();s.closeAllConnections();s.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
