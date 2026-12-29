// Use the real pointer handlers. Only the test response exposes the game,
// to locate the sprites and check the resulting orders without a debug API.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')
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
