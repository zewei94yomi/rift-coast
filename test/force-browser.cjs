// Use the real pointer handlers. Only the test response exposes the game,
// to locate the sprites and check the resulting orders without a debug API.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')
async function verifyWalls(page){
  await page.evaluate(async()=>{
    const b=window.matchHandle(),g=b.g
    const {settings}=await import('./audio.js')
    const {project}=await import('./world.js')
    const {spawn,updateBase,step}=await import('./sim.js')
    settings.speed=0
    const enemy=spawn(g,1,'wall',20.5,53.5)
    spawn(g,0,'wall',20.5,50.5)
    updateBase(g)
    step(g)
    b.world.cam=project(enemy)
    b.choose([b.mine.find(e=>e.type==='rocket')])
  })
  await page.waitForFunction(()=>window.matchHandle().world.drawn.filter(e=>e.type==='wall').length===2)
  const location=owner=>page.evaluate(owner=>{
    const w=window.matchHandle().world,e=w.drawn.find(e=>e.type==='wall'&&e.owner===owner)
    const pt=w.to(e),r=w.canvas.getBoundingClientRect()
    pt.y-=8*w.zoom
    if(w.pick(pt,true)?.id!==e.id)throw Error('covered wall')
    return [r.x+pt.x,r.y+pt.y]
  },owner)
  const orders=()=>page.evaluate(()=>window.matchHandle().selection.map(e=>[e.type,e.order]))
  const original=await orders()
  const target=await location(1)
  await page.mouse.move(...target)
  await page.waitForSelector('#view[data-cursor=blocked]')
  assert.match(await page.locator('#contact').textContent(),/步兵无法攻击围墙/)
  await page.mouse.click(...target,{button:'right'})
  assert.match(await page.locator('#toast').textContent(),/步兵无法攻击围墙/)
  await page.keyboard.down('Control')
  await page.mouse.click(...await location(0),{button:'right'})
  await page.keyboard.up('Control')
  assert.deepEqual(await orders(),original)

  await page.setViewportSize({width:844,height:390})
  await page.waitForFunction(()=>window.matchHandle().world.w<844)
  const mobile=await location(1)
  await page.touchscreen.tap(...mobile)
  assert.deepEqual(await orders(),original)
  await page.evaluate(()=>{
    const b=window.matchHandle()
    b.choose([b.mine.find(e=>e.type==='tank')],true)
  })
  await page.touchscreen.tap(...mobile)
  assert.deepEqual((await orders()).sort(),[...original,['tank','attack']])
  console.log('OK wall targeting, blocked cursor, forced attack, touch and mixed squad')
}

// Same line of fire for a Soviet tank, a rifleman, a rocket team and a
// carrier offshore. All four receive the building as the intended target.
async function verifyCover(page){
  const id=await page.evaluate(async()=>{
    const {spawn,command,updateBase,step}=await import('./sim.js')
    const b=window.matchHandle(),g=b.g
    const power=spawn(g,1,'power',22,54)
    spawn(g,0,'carrier',8.5,46.5)
    updateBase(g)
    const guns=['tank','rocket','rifle','carrier'].map(type=>b.mine.find(e=>e.type===type))
    command(g,0,{kind:'attack',ids:guns.map(e=>e.id),target:power.id})
    step(g)
    b.choose([guns[0]])
    return power.id
  })
  await page.waitForFunction(id=>window.matchHandle().world.drawn.some(e=>e.id===id),id)
  const {pos,hits,flights}=await page.evaluate(id=>{
    const b=window.matchHandle(),w=b.world,e=w.drawn.find(e=>e.id===id)
    const pt=w.to(e),r=w.canvas.getBoundingClientRect()
    pt.y-=34*w.zoom
    if(w.pick(pt,true)?.id!==e.id)throw Error('covered target')
    const hits=w.effects.filter(e=>e.kind==='shot'&&e.time===b.g.time).map(
      e=>[e.type,e.profile?.kind,e.targetType,e.tx,e.ty,e.end.y,e.arc])
    return {pos:[r.x+pt.x,r.y+pt.y],hits,flights:b.g.flights.map(f=>f.target)}
  },id)
  assert.deepEqual(hits.find(h=>h[0]==='tank'),['tank','shell','wall',20.5,53.5,20*74-22,0])
  assert.deepEqual(hits.find(h=>h[0]==='rocket'),['rocket','missile','power',22,54,20*76-34,31])
  assert.ok(!hits.some(h=>h[0]==='rifle'&&h[2]==='wall'))
  assert.ok(flights.length&&flights.every(target=>target===id))
  const select=(...types)=>page.evaluate(types=>{
    const b=window.matchHandle()
    b.choose(types.map(type=>b.mine.find(e=>e.type===type)))
  },types)
  await page.mouse.move(...pos)
  await page.waitForSelector('#view[data-cursor=cover]')
  assert.match(await page.locator('#contact').textContent(),/直射先击墙/)
  if(process.env.PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PREVIEW_DIR,'cover.png')})
  for(const [units,tip] of [[['tank','rocket'],/部分火力受阻/],[['rifle'],/步兵需绕墙/],[['rocket'],/攻坚/],[['carrier'],/攻坚/]]){
    await select(...units)
    await page.touchscreen.tap(...pos)
    assert.match(await page.locator('#contact').textContent(),tip)
  }
  console.log('OK wall interception, missile impact, carrier sortie, mouse & touch fire previews')
}

async function check(browser,base){
  const page=await browser.newPage({viewport:{width:1440,height:860},hasTouch:true})
  page.setDefaultTimeout(8000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.matchHandle=()=>battle;'})
  })
  const act=(key,value)=>page.locator('[data-act="'+key+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first().click()
  await page.goto(base)
  await act('solo')
  await act('faction','soviet')
  await act('seed',4)
  await act('deploy')
  await page.waitForSelector('#catalog button')
  await page.waitForFunction(()=>window.matchHandle().world.drawn?.length)
  const locate=type=>page.evaluate(type=>{
    const b=window.matchHandle(),w=b.world,e=b.mine.find(e=>e.type===type)
    const p=w.to(e)
    p.y-=(type==='hq'?34:12)*w.zoom
    if(w.pick(p,false)?.id!==e.id)throw Error('Sprite covered: '+type)
    return [p.x,p.y]
  },type)
  const state=()=>page.evaluate(()=>{
    const b=window.matchHandle(),own=type=>b.mine.find(e=>e.type===type)
    return {hp:own('hq').hp,order:own('tank').order,hover:b.forceHover,target:own('hq').id}
  })
  const mouse=page.mouse,keys=page.keyboard,right={button:'right'}
  const target=await locate('hq'),hp=(await state()).hp
  await mouse.click(...await locate('tank'))
  await mouse.click(...target,right)
  assert.notEqual((await state()).order,'attack')
  await keys.press('x')
  await keys.down('Control')
  await mouse.click(...target)
  await keys.up('Control')
  assert.notEqual((await state()).order,'attack')
  await mouse.click(...await locate('tank'))
  await keys.down('Control')
  await page.touchscreen.tap(...target)
  await keys.up('Control')
  assert.notEqual((await state()).order,'attack')
  await mouse.click(...await locate('tank'))
  await mouse.move(...target)
  await keys.down('Control')
  await mouse.down(right)
  await keys.up('Control')
  await mouse.up(right)
  assert.notEqual((await state()).order,'attack')
  assert.equal((await state()).hp,hp)
  await keys.down('Control')
  const before=await state()
  assert.equal(before.hover,before.target)
  if(process.env.PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PREVIEW_DIR,'force.png')})
  await mouse.click(...target,right)
  await keys.up('Control')
  assert.equal((await state()).order,'attack')
  await page.waitForFunction(hp=>window.matchHandle().mine.find(e=>e.type==='hq').hp<hp,hp)
  await keys.press('x')
  const after=await state()
  assert.equal(after.order,'stop')
  await page.waitForTimeout(2050)
  assert.equal((await state()).hp,after.hp)
  await verifyWalls(page)
  await verifyCover(page)
  assert.deepEqual(errors,[])
  console.log('OK mouse, Ctrl+left, touch, interrupted chord, Ctrl+right, damage, X cancels')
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
    await check(browser,'http://127.0.0.1:'+server.address().port+'/')
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
