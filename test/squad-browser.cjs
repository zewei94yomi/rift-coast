// Exercise real room changes, per-seat ownership, ally pings and rematches.
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')
const errors=[]
async function client(browser,width,height,touch){
 const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
 p.setDefaultTimeout(14000)
 p.on('pageerror',e=>{errors.push(e);console.error('page:',e.message)})
 p.on('console',m=>{if(m.type()==='error')console.error('console:',m.text().slice(0,180))})
 await p.route('**/app.js',async route=>{
   const r=await route.fetch()
   await route.fulfill({response:r,body:await r.text()+'\nwindow.readBattle=()=>battle;window.readRoom=()=>room;'})
 })
 const snap=async name=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+name+'.png')})}
 const press=(k,v)=>p.locator('[data-act="'+k+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first()[touch?'tap':'click']()
 async function select(slot,key,value){
   await p.locator('[data-slot="'+key+'"][data-seat="'+slot+'"]').selectOption(value)
   await p.waitForFunction(([slot,key,value])=>window.readRoom()[key==='country'?'countries':key+'s'][slot]==value,[slot,key,value])
 }
 async function lobby(name){
   await p.waitForSelector('.briefing')
   await snap(name)
   const layout=await p.locator('#dialog').evaluate(d=>[d.scrollWidth-d.clientWidth,d.scrollHeight-d.clientHeight,d.getBoundingClientRect().height])
   console.log(width,'lobby overflow',layout)
   assert.ok(layout[0]<=1&&layout[1]<=2)
 }
 async function leave(){await press('pause');await press('exit');await press('leave')}
 return {p,snap,press,select,lobby,leave}
}
async function main(){
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const base='http://127.0.0.1:'+server.address().port
 const browser=await (process.env.BROWSER==='webkit'?webkit:chromium).launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
 try{
   const host=await client(browser,1366,768,false),friends=[host]
   await host.p.goto(base)
   // A running old host may still serve the current page on any port.
   await host.p.route('**/game.webmanifest',route=>route.fulfill({status:200,headers:{'X-Rift-Version':'17.0'}}))
   await host.press('lan')
   await host.p.waitForSelector('#dialog [data-act=lan]')
   assert.match(await host.p.locator('#dialog p').innerText(),/17.0.*端口/)
   assert.equal(await host.p.locator('#dialog [data-act=create],#dialog [data-act=join]').count(),0)
   await host.snap('stale')
   await host.p.unroute('**/game.webmanifest')
   await host.p.locator('#dialog [data-act=lan]').click()
   await host.press('create');await host.lobby('empty')
   const funds=host.p.locator('#roomStartFunds'),forces=host.p.locator('#roomStartForces')
   assert.equal(await funds.inputValue(),'medium')
   assert.equal(await forces.inputValue(),'medium')
   await funds.selectOption('high')
   await forces.selectOption('low')
   await host.press('opening','fleet')
   await host.press('preset','duo')
   await host.p.waitForFunction(()=>window.readRoom().bots.filter(Boolean).length===2)
   await host.lobby('duo')
   await host.press('invite')
   const url=base+new URL(await host.p.locator('#invite').textContent()).search
   await host.snap('invite')
   await host.p.locator('#invitePanel [data-act=invite]').click()
   for(const [w,h] of [[844,390],[1024,768],[568,320]]){
     if(friends.length===2){
       for(const i of [2,3]){
         await host.p.locator('[data-slot=bot][data-seat="'+i+'"]').selectOption('remove')
         await host.p.waitForFunction(n=>window.readRoom().slots[n]==='open',i)
       }
       await host.press('preset','ffa')
     }
     const c=await client(browser,w,h,true)
     friends.push(c)
     await c.p.goto(url);await c.press('join')
     await c.lobby('guest')
     assert.equal(await c.p.locator('[data-opening]:disabled').count(),2)
     assert.equal(await c.p.inputValue('#roomStartFunds'),'high')
     assert.equal(await c.p.inputValue('#roomStartForces'),'low')
     await c.select(friends.length-1,'faction','allies')
     const id=friends.length-1, country=['usa','france','korea','uk'][id]
     assert.equal(await c.p.locator('[data-slot=country]:enabled').count(),1)
     assert.ok(await c.p.locator('[data-slot=country]').evaluateAll(rows=>rows.every(el=>getComputedStyle(el).opacity==='0'&&el.parentNode.querySelector('strong').innerText)))
     await c.select(id,'country',country)
     await host.p.waitForFunction(([i,c])=>window.readRoom().countries[i]===c,[id,country])
     assert.ok(await host.p.locator('[data-slot=country][data-seat="'+id+'"]').isDisabled())
     if(w===844)await host.lobby('ready')
   }
   await funds.selectOption('medium')
   await forces.selectOption('medium')
   for(const c of friends)await c.p.waitForFunction(()=>['#roomStartFunds','#roomStartForces'].every(id=>document.querySelector(id)?.value==='medium'))
   await friends[3].select(3,'team','0')
   await host.select(2,'team','1')
   await host.p.locator('#warMap').selectOption('10')
   await host.p.waitForFunction(()=>window.readRoom().seed===10 && window.readRoom().teams.join('')==='0110')
   await host.lobby('squad')
   assert.deepEqual(errors,[])
   if(process.env.LOBBY_ONLY)return
   const relay=host.p.locator('#roomRelay')
   assert.equal(await relay.inputValue(),'off')
   assert.ok(await friends[1].p.locator('#roomRelay').isDisabled())
   for(const state of ['on','off']){
     await relay.selectOption(state)
     for(const c of friends)await c.p.waitForFunction(value=>window.readRoom().relay===(value==='on')&&document.querySelector('#roomRelay')?.value===value,state)
   }
   await host.press('start')
   for(const [i,c] of friends.entries()){
     await c.p.waitForFunction(()=>window.readBattle()?.g.beacon.disabled)
     assert.equal(await c.p.locator('#beacon').isVisible(),false)
     await c.p.waitForSelector('#orders [data-act=load]')
     assert.deepEqual(await c.p.evaluate(()=>window.readBattle().g.countries.slice(1)),['france','korea','uk'])
     const state=await c.p.evaluate(()=>{
       const b=window.readBattle()
       return [b.player,b.g.size,b.g.fleetStart,b.mine.length,b.g.teams.join(''),b.selection[0]?.type,b.g.entities.some(e=>e.owner!==b.player&&e.type==='hq')]
     })
     assert.deepEqual(state,[i,120,true,15,'0110','transport',true])
     await c.snap('fleet')
     await c.press('chart')
     await c.snap('chart')
     if(i===3){
       await c.press('ping')
       const t=await c.p.locator('#theatre').boundingBox()
       await c.p.touchscreen.tap(t.x+t.width*.52,t.y+t.height*.48)
     }else await c.p.locator('#chart [data-act=chart]').click()
   }
   await host.p.waitForFunction(()=>window.readBattle().g.pings?.some(p=>p.owner===3))
   assert.equal(await friends[1].p.evaluate(()=>window.readBattle().g.pings?.length||0),0)
   await host.snap('message')
   await host.press('lastPing')
   await host.snap('point')
   await friends[2].p.reload()
   await friends[2].p.waitForSelector('#catalog button')
   assert.equal(await friends[2].p.evaluate(()=>window.readBattle().player),2)
   assert.equal(await friends[2].p.locator('#beacon').isVisible(),false)
   await friends[1].leave()
   await host.p.waitForFunction(()=>window.readBattle().g.eliminated[1])
   assert.equal(await host.p.evaluate(()=>window.readBattle().g.winner),null)
   await friends[2].leave()
   await host.p.waitForSelector('[data-act=reopen]')
   assert.match(await host.p.locator('#dialog h2').innerText(),/胜利/)
   await host.snap('victory')
   await host.press('reopen')
   await host.press('preset','duo')
   await host.p.waitForFunction(()=>window.readRoom().bots.filter(Boolean).length===2)
   await relay.selectOption('on')
   await friends[3].p.waitForFunction(()=>window.readRoom().relay===true)
   await host.press('start')
   await friends[3].p.waitForSelector('#beacon')
   await friends[3].p.waitForSelector('#orders [data-act=load]')
   assert.equal(await friends[3].p.evaluate(()=>window.readBattle().g.bots.filter(Boolean).length),2)
   assert.deepEqual(errors,[])
   console.log('PASS four live commanders, teams, fleet, ping, reconnect, surrender and 2 + 2 bots')
 }finally{await browser.close();server.closeAllConnections();server.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
