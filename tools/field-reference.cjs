// Generate a recognition chart from the meshes used on the battlefield.
// Uses the same optional drawing dependency as tools/bake-machines.cjs.
const {createCanvas}=require('@napi-rs/canvas')
const {mkdirSync,writeFileSync}=require('node:fs')
const path=require('node:path')
global.document={createElement:()=>createCanvas(1,1)}
const {drawIcon}=require('../public/sprites.js')
const {defFor}=require('../public/sim.js')
const dir=path.join(__dirname,'../previews/v10')
mkdirSync(dir,{recursive:true})
const units=[
 ['hq','指挥部','门楼双箭头与通信桅杆'],
 ['radar','侦察','抛物面天线与矩形阵列'],
 ['superweapon','战略打击','放电电极与发射架'],
 ['turret','阵地防御','双联炮与感应线圈'],
 ['flak','防空','倾斜发射架与四管高炮'],
 ['bunker','近距防御','前置射孔与沙袋工事'],
 ['rifle','步兵','战术目镜、行军毯与肩章'],
 ['rocket','反装甲','双管发射器与单管重弹'],
 ['heavy','重步兵','呼吸面罩与背负式气瓶'],
 ['scout','侦察车','护杠、备胎与挡风框'],
 ['tank','主战装甲','斜面炮盾与双管炮塔'],
 ['arty','火力支援','液压支腿与炮架'],
 ['mcv','基地展开','折叠支架与通信设备'],
 ['fighter','空中突击','收尖机首与弧面座舱'],
 ['destroyer','舰队火力','舷墙、舷灯与救生艇']
]
const cols=3,rows=5,margin=42,cw=510,ch=266,top=128
const W=margin*2+cw*cols,H=top+rows*ch+margin
const cv=createCanvas(W,H),c=cv.getContext('2d')
const game={factions:['allies','soviet']},paint=['#28c8db','#ef5540']
const ink='#f1eadb',muted='#a4b2b9',gold='#e9c079',hi=['#87d7e6','#f2a284']
function box(x,y,w,h,tint){c.fillStyle=tint;c.fillRect(x,y,w,h)}
function label(x,y,text,size,tint=ink,align='left',font='Hiragino Sans GB'){
  c.font='bold '+size+'px "'+font+'"'
  c.fillStyle=tint;c.textAlign=align
  c.fillText(text,x,y)
}
box(0,0,W,H,'#10171a')
box(margin,32,7,58,gold)
label(margin+25,75,'裂岸行动',42)
label(margin+232,73,'战场识别手册',30,muted)
label(W-margin,47,'FIELD RECOGNITION     /     10',17,gold,'right','Menlo')
label(W-margin-210,86,'左侧   盟军',21,hi[0],'right')
label(W-margin,86,'右侧   苏军',21,hi[1],'right')
box(margin,106,W-2*margin,1,'#718184')
for(const [j,[type,role,note]] of units.entries()){
  const x=margin+cw*(j%cols),y=top+ch*Math.floor(j/cols),w=cw-10,h=ch-10
  box(x,y,w,h,'#192328')
  label(x+16,y+31,String(j+1).padStart(2,'0'),18,gold,'left','Menlo')
  label(x+59,y+31,role,21)
  label(x+w-15,y+31,note,16,muted,'right')
  for(const side of [0,1]){
    const cx=x+w*(.25+.5*side),cy=y+133
    const g=c.createRadialGradient(cx,cy,0,cx,cy,143)
    g.addColorStop(0,side?'#503e32':'#2b4654')
    g.addColorStop(1,'#192328')
    box(cx-w*.25,y+43,w*.5,162,g)
    c.save()
    c.beginPath();c.rect(cx-w*.25,y+43,w*.5,166);c.clip()
    c.translate(cx,cy+43);c.transform(1,.5,-1,.5,0,0)
    for(let i=-8;i<=8;i++){
      box(-230,i*18,460,.85,'#d6d4ba12')
      box(i*18,-230,.85,460,'#d6d4ba12')
    }
    c.restore()
    c.save()
    c.shadowColor='#040708b0';c.shadowOffsetY=5;c.shadowBlur=6
    drawIcon(c,type,cx-106,y+46,212,158,paint[side],game.factions[side],true)
    c.restore()
    label(cx,y+h-15,defFor(game,side,type).name,19,hi[side],'center')
  }
  box(x+15,y+218,w-30,1,'#70818959')
}
writeFileSync(path.join(dir,'models.png'),cv.toBuffer('image/png'))
