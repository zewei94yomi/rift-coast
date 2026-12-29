// Only this isolated test response exposes a handle. Move a small convoy to
// the river, then issue orders using the normal mouse or touch UI.
const {chromium,webkit}=require('playwright')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const path=require('node:path')

async function check(browser,base,touch){
  const viewport=touch?{width:844,height:390}:{width:1440,height:860}
  const p=await browser.newPage({viewport,hasTouch:touch,isMobile:touch})
  p.setDefaultTimeout(9500)
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.gameplay=()=>battle;'})
  })
  await p.addInitScript(()=>localStorage.setItem('rift.preferences',JSON.stringify({mute:true})))
  const press=(action,value)=>p.locator('[data-act="'+action+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const screenshot=async name=>{
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,(touch?'mobile-':'')+name+'.png')})
  }
  async function locate(type){
    return p.evaluate(({type,touch})=>{
      const b=window.gameplay(),w=b.world
      const e=type==='tree'?{x:15.5,y:48.5}:type==='bridge'?{x:13.5,y:33.5}:b.mine.find(e=>e.type===type)
      const q=w.to(e)
      q.y-=({tree:14,bridge:8,engineer:16,hq:32,tank:12}[type]||0)*w.zoom
      if(e.id&&w.pick(q,touch)?.id!==e.id)throw Error(type+' sprite covered')
      if(!e.id&&w.groundTarget(q,touch)?.type!==type)throw Error(type+' cannot be targeted')
      const layer=document.elementFromPoint(q.x,q.y)
      if(layer!==w.canvas)throw Error(type+' under '+layer?.outerHTML?.slice(0,75))
      return [q.x,q.y]
    },{touch,type})
  }
  const select=async type=>{
    const xy=await locate(type)
    if(touch)await p.touchscreen.tap(...xy)
    else await p.mouse.click(...xy)
    await p.waitForFunction(type=>window.gameplay().selection[0]?.type===type,type)
  }
  const order=async(type,attack=false)=>{
    if(touch){
      if(attack)await press('demolish')
      await p.touchscreen.tap(...await locate(type))
    }else{
      if(attack)await p.keyboard.down('Control')
      await p.mouse.click(...await locate(type),{button:'right'})
      if(attack)await p.keyboard.up('Control')
    }
  }
  try{
    await p.goto(base)
    await press('solo')
    await press('faction','allies')
    await press('seed',1)
    await press('deploy')
    await p.waitForFunction(()=>window.gameplay()?.world.drawn?.length)
    await p.evaluate(async()=>{
      const b=window.gameplay(),g=b.g
      const {step,command}=await import('./sim.js')
      const {project}=await import('./world.js')
      const {terrainTarget}=await import('./demolition.js')
      const issue=cmd=>{const ok=command(g,0,cmd);if(ok!==true)throw Error(ok)}
      issue({kind:'build',type:'barracks'})
      for(let i=0;i<160;i++)step(g)
      issue({kind:'place',x:20,y:59})
      for(let i=0;i<2;i++)issue({kind:'train',type:'engineer'})
      for(let i=0;i<220;i++)step(g)
      const hq=b.mine.find(e=>e.type==='hq')
      hq.hp-=700
      const position=(type,x,y,i=0)=>{
        const e=b.mine.filter(e=>e.type===type)[i]
        Object.assign(e,{x,y})
        issue({kind:'stop',ids:[e.id]})
      }
      position('engineer',17.5,56.5)
      b.world.cam=project({x:15,y:55})
      window.bridgeScene=touch=>{
        position('tank',13.5,38.5)
        position('engineer',14.5,40.5)
        position('rocket',14.5,37.5)
        position('scout',12.5,39.5)
        position('rifle',11.5,38.5,0)
        position('rifle',14.5,39.5,1)
        position('rifle',12.5,36.5,2)
        b.choose([])
        b.world.cam=project({x:14,y:34.5})
        b.world.zoom=touch?.72:1.68
      }
      window.deck=()=>terrainTarget(g,13.5,33.5)
      window.tree=()=>terrainTarget(g,15.5,48.5)
      window.collapse=()=>{for(let i=0;i<360&&window.deck().hp;i++)step(g)}
    })
    await p.waitForTimeout(220)
    await select('engineer')
    await order('hq')
    await p.waitForFunction(()=>{
      const b=window.gameplay()
      return b.mine.find(e=>e.type==='hq').hp===b.def('hq').hp
    })
    await p.evaluate(()=>{const w=window.gameplay().world;w.cam={x:-35*40,y:67*20}})
    await select('tank')
    await order('tree',true)
    await p.waitForFunction(()=>!window.tree())
    await p.evaluate(touch=>window.bridgeScene(touch),touch)
    await p.waitForTimeout(220)
    await select('tank')
    await order('bridge',true)
    await p.waitForFunction(()=>window.deck().hp<window.deck().maxHp)
    await p.waitForTimeout(180)
    await screenshot('bridge')
    await p.evaluate(()=>window.collapse())
    await p.waitForFunction(()=>window.gameplay().world.terrain.bridges.some(e=>e.broken))
    assert.equal(await p.evaluate(()=>window.deck().hp),0)
    await p.waitForTimeout(1200)
    await select('engineer')
    if(!touch)await p.mouse.move(...await locate('bridge'))
    await p.waitForTimeout(180)
    await screenshot('repair')
    await order('bridge')
    await p.waitForFunction(()=>window.deck().hp===window.deck().maxHp&&!window.gameplay().world.terrain.bridges.some(e=>e.broken))
    assert.equal(await p.evaluate(()=>window.gameplay().mine.filter(e=>e.type==='engineer').length),0)
    assert.deepEqual(errors,[])
    console.log('OK',touch?'touch':'mouse','engineer restores HQ, tree clearing, deck destroyed and rebuilt')
  }catch(error){
    await screenshot('bridge-failure')
    throw error
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    const engine=process.env.BROWSER==='webkit'?webkit:chromium
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    for(const touch of [false,true])await check(browser,'http://127.0.0.1:'+server.address().port+'/',touch)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
