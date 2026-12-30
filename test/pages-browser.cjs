// Exercise the exact published files through a read-only host, without the LAN API.
const assert=require('node:assert/strict')
const {createServer}=require('node:http')
const {once}=require('node:events')
const {readFileSync,createReadStream}=require('node:fs')
const {resolve,extname}=require('node:path')
const {chromium,webkit}=require('playwright')
const dist=resolve(__dirname,'../dist')
const pack=JSON.parse(readFileSync(resolve(dist,'offline-pack.json')))
const files=new Set([...pack.files.map(f=>f.path),'offline-pack.json','sw.js'])
const scope='/pages-test/rift-coast/'
const types={'.webmanifest':'application/manifest+json','.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.json':'application/json','.wav':'audio/wav','.mp3':'audio/mpeg'}
const unexpected=[]
const server=createServer((req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost')
  const path=pathname.slice(scope.length)||'index.html'
  if(!pathname.startsWith(scope)||req.method!=='GET'||!files.has(path)){
    unexpected.push(req.url)
    res.writeHead(404).end()
    return
  }
  res.setHeader('Content-Type',types[extname(path)]||'text/plain')
  res.setHeader('Cache-Control','no-store')
  createReadStream(resolve(dist,path)).pipe(res)
})

async function play(browser,width,height,front,id,offline){
  const touch=width<=1024
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
  const url='http://127.0.0.1:'+server.address().port+scope
  p.setDefaultTimeout(12000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url())})
  const shot=async key=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:resolve(process.env.PREVIEW_DIR,'pages-'+width+'-'+key+'.png')})}
  const hit=locator=>locator[touch?'tap':'click']()
  const press=(key,value)=>hit(p.locator('[data-act="'+key+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first())
  async function loaded(){
    await p.waitForFunction(()=>document.getElementById('sys').textContent==='单人模式')
    assert.equal(await p.locator('#menu nav').getAttribute('inert'),null)
  }
  const ticking=()=>p.waitForFunction(()=>/^00:0[1-9]$/.test(document.getElementById('clock').textContent))
  async function quit(){
    await press('pause')
    await press('exit')
    await press('leave')
    await p.waitForSelector('#menu:visible')
  }
  try{
    await p.addInitScript(()=>sessionStorage.setItem('rift-coast.lan',JSON.stringify({code:'ABCD',token:'test'})))
    await p.goto(url+'?room=ABCD')
    await loaded()
    await press('lan')
    assert.equal(await p.locator('[data-act=create], [data-act=join]').count(),0)
    await p.waitForSelector('#saveGame:enabled')
    await shot('help')
    if(offline){
      await hit(p.locator('#saveGame'))
      await p.waitForFunction(()=>/已保存|重试/.test(document.getElementById('saveGame').textContent),null,{timeout:90000})
      assert.match(await p.locator('#saveGame').textContent(),/可离线游玩/)
      assert.equal(await p.evaluate(async()=> (await navigator.serviceWorker.ready).scope),url)
      await p.waitForFunction(()=>!!navigator.serviceWorker.controller)
      // Disconnect the origin, including keep-alive connections. WebKit's
      // network emulation can abort navigation before firing a fetch event.
      server.closeAllConnections()
      await new Promise(resolve=>server.close(resolve))
      if(browser.browserType().name()==='chromium')await p.context().setOffline(true)
      await p.goto(url)
      await loaded()
      await press('lan')
      await p.waitForFunction(()=>document.getElementById('saveGame').textContent.includes('可离线游玩'))
    }
    await press('back')
    await press('solo')
    await press('deploy')
    await ticking()
    await press('produce','power')
    await p.waitForSelector('.cancel-one[data-item=power]:visible')
    await shot('play')
    await quit()
    await press('campaign')
    await press('front',front)
    await press('chapter',id)
    assert.equal(await p.locator('.episode').count(),8)
    await press('launch')
    await hit(p.locator('#skipCinema'))
    await ticking()
    await press('objective')
    await press('wires')
    await p.waitForSelector('.comm-log')
    await shot('campaign')
    assert.deepEqual(errors,[])
    console.log('PASS',width,id,offline?'offline':'online','static subpath, production, campaign')
  }catch(error){
    console.error(errors,unexpected)
    await shot('failure')
    throw error
  }finally{await p.close()}
}
;(async()=>{
  for(const file of files)assert.doesNotMatch(file,/^\.*\/|\.dat$|^(?:server\.js|source-audio|respond\.js|assets\/audio\/(?:allies|soviet)\.wav)/)
  const {recordings}=await import('../public/callbook.js')
  for(const role of Object.keys(recordings))assert.ok(files.has('assets/radio/'+role+'.mp3'),role)
  assert.ok(![...files].some(f=>f.startsWith('assets/calls/')))
  const manifest=JSON.parse(readFileSync(resolve(dist,'game.webmanifest')))
  assert.equal(manifest.start_url,'./')
  assert.equal(manifest.scope,'./')
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    browser=await (process.env.BROWSER==='webkit'?webkit:chromium).launch({headless:true,channel:process.env.CHANNEL})
    await play(browser,1366,768,'west','dunkirk',false)
    await play(browser,874,402,'east','stalingrad',true)
    assert.deepEqual(unexpected,[])
  }finally{await browser?.close();if(server.listening){server.closeAllConnections();server.close()}}
})().catch(e=>{console.error(e);process.exitCode=1})
