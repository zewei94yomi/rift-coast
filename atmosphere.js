// Pre-lit volume atlas. Coordinates and radii are in projected world units.
const rows={storm:0,mist:1,ember:2,soot:3,dust:4,steam:5,gas:6}
const gas=typeof Image==='undefined'?null:new Image()
if(gas)gas.src='assets/vapor.webp'
export function puff(c,type,x,y,r,opacity,rotation=0,variant=0,aspect=1){
  if(!(r>.1&&opacity>.004&&aspect>0)||!gas?.naturalWidth)return
  const n=gas.naturalWidth/4,sy=(rows[type]??3)*n,sx=(variant&3)*n
  c.save()
  c.globalAlpha*=Math.min(1,opacity)
  c.translate(x,y)
  if(rotation)c.rotate(rotation)
  c.drawImage(gas,sx,sy,n,n,-r,-r*aspect,r*2,r*aspect*2)
  c.restore()
}
