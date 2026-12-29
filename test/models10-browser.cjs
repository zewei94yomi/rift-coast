// Check both the texture-only path and the extra-seat livery path in a
// real browser. No game globals or debug controls ship in the application.
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright')
const path=require('node:path')
const fs=require('node:fs/promises')

async function run(){
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,channel:process.env.CHANNEL||undefined})
    const p=await browser.newPage({viewport:{width:874,height:402},isMobile:true,hasTouch:true})
    const errors=[]
    p.on('pageerror',e=>errors.push(e.message))
    const origin='http://127.0.0.1:'+server.address().port
    await p.route(origin+'/',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><title>Model checks</title>'}))
    await p.route('**/sprites.js',async r=>{
      const response=await r.fetch()
      await r.fulfill({response,body:await response.text()+'\nexport {cache,atlases,repainted,paintPixels};'})
    })
    await p.goto(origin)
    const data=await p.evaluate(async()=>{
      const s=await import('./sprites.js')
      const {DEFS}=await import('./sim.js')
      const {teamColors}=await import('./livery.js')
      const factions=['allies','soviet','allies','soviet','allies','soviet','allies','soviet','soviet']
      const colors=teamColors({mode:'custom',factions})
      s.prepareModels(colors,factions)
      const cv=document.createElement('canvas')
      cv.width=1536;cv.height=533
      const c=cv.getContext('2d',{willReadFrequently:true})
      const draw=(type,i,x,y,scale=1,props={})=>{
        c.save()
        c.translate(x,y);c.scale(scale,scale)
        s.drawEntity(c,{type,...props},.45,colors[i],false,factions[i])
        c.restore()
      }
      for(let i=0;i<9;i++)draw('shipyard',i,0,0)
      for(let step=0;step<300&&[...s.atlases.values()].includes(null);step++)await new Promise(resolve=>setTimeout(resolve,50))
      if([...s.atlases.values()].includes(null))throw Error('model sheet missing')
      s.cache.clear()
      for(let i=0;i<9;i++){
        for(const [type,d] of Object.entries(DEFS)){
          if(d.faction&&d.faction!==factions[i])continue
          draw(type,i,140,160,1,{angle:1.2,turretAngle:-.7,moving:true,cargo:60,gems:30})
        }
      }
      const cold=[...s.cache.keys()]
      const count=s.repainted.size
      c.fillStyle='#171e20';c.fillRect(0,0,cv.width,cv.height)
      const samples=[]
      for(let i=0;i<9;i++){
        const x=88+170*i
        c.fillStyle=colors[i];c.fillRect(x-71,16,142,4)
        c.font='bold 17px Menlo,monospace'
        c.textAlign='center';c.fillText('P'+(i+1),x,44)
        draw('tank',i,x,162,1.85,{angle:0,turretAngle:0})
        draw('rifle',i,x,271,2.13)
        draw('destroyer',i,x,361,1.28,{angle:-.4,turretAngle:-.4})
        const data=c.getImageData(x-71,64,142,119).data
        let hash=0
        for(let j=0;j<data.length;j+=4)hash=(Math.imul(hash,31)+(data[j]<<16)+(data[j+1]<<8)+data[j+2])|0
        samples.push(hash)
      }
      const card=new Image()
      card.src='assets/tesla.webp'
      await card.decode()
      c.drawImage(card,21,392,134,134)
      for(let i=1;i<9;i++){
        if(factions[i]!=='soviet')continue
        draw('teslaTank',i,88+170*i,490,1.75,{angle:i*Math.PI/4})
      }
      const before=s.repainted.size
      draw('tank',8,-500,-300,1,{angle:0,turretAngle:0})
      return {cold,count,colors:samples.length,unique:new Set(samples).size,stable:before===s.repainted.size,
        pixels:s.paintPixels,sheets:s.atlases.size,png:cv.toDataURL()}
    })
    if(process.env.PREVIEW_DIR){
      await fs.mkdir(process.env.PREVIEW_DIR,{recursive:true})
      await fs.writeFile(path.join(process.env.PREVIEW_DIR,'liveries.png'),Buffer.from(data.png.split(',')[1],'base64'))
    }
    delete data.png
    assert.deepEqual(data.cold,[])
    assert.equal(data.colors,9)
    assert.equal(data.unique,9)
    assert.equal(data.stable,true)
    assert.ok(data.count>30&&data.pixels<=1800000)
    assert.deepEqual(errors,[])
    console.log(engine.name(),data)
  }finally{
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
