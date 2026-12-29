// Exercise real input and the live combat renderer. A test-only HTTP route
// exposes the current match to build a late-game scenario quickly. The app
// shipped to users never publishes a game handle or a cheat console.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const path=require('node:path')
async function check(browser,base,red){
  const touch=red, faction=red?'soviet':'allies',errors=[]
  const context=await browser.newContext({viewport:touch?{width:844,height:390}:{width:1400,height:820},hasTouch:touch,isMobile:touch})
  const p=await context.newPage()
  p.setDefaultTimeout(11000)
  const press=(action,value)=>p.locator('[data-act="'+action+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const save=async name=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,faction+'-'+name+'.png')})}
  p.on('pageerror',e=>errors.push(e.message))
  p.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    const body=(await response.text())+'\nwindow.currentMatch=()=>battle;'
    await route.fulfill({response,body})
  })
  try{
    await p.goto(base)
    await press('solo')
    await press('faction',faction)
    await press('seed',4)
    await press('deploy')
    await p.waitForSelector('#catalog button')
    await press('situation')
    assert.match(await p.locator('#report-resources').innerText(),/支援\s*\d+ \/ 100/)
    await press('back')
    await p.evaluate(async()=>{
      const {createGame,command,canPlace,step,DEFS,queueFor}=await import('./sim.js')
      const b=window.currentMatch(),g=createGame({ai:false,seed:4,factions:b.g.factions})
      b.snapshot(g)
      g.players[0].money=80000
      const issue=c=>{const result=command(g,0,c);if(result!==true)throw Error(result+' '+JSON.stringify(c))}
      const build=(type,x,y)=>{
        issue({kind:'build',type})
        for(let i=0;i<2500&&g.players[0][queueFor(type)+'Queue'][0].progress<1;i++)step(g)
        if(x==null){
          const off=DEFS[type].size%2/2
          find:for(let j=56+off;j<68;j++)for(let i=6+off;i<26;i++){
            if(canPlace(g,0,type,i,j)){x=i;y=j;break find}
          }
        }
        issue({kind:'place',x,y})
      }
      build('shipyard',16.5,46.5)
      build('barracks',20,59)
      build('factory',16.5,62.5)
      build('power',8,60)
      build('radar',21,55)
      build('power');build('lab');build('power');build('superweapon')
      for(let i=0;i<1830;i++)step(g)
      b.hud()
    })
    await p.waitForSelector('#ultimate.available')
    await press('tab','vehicle')
    const tile=p.locator('#catalog [data-value=tank]')
    const count=async n=>assert.equal(await tile.locator('.count').textContent(),String(n))
    const bounds=await tile.boundingBox(),x=bounds.x+bounds.width*.5,y=bounds.y+bounds.height*.43
    for(let i=1;i<=7;i++){
      if(touch)await p.touchscreen.tap(x,y)
      else await p.mouse.click(x,y,{clickCount:1})
      await count(i)
    }
    await press('produce','tank')
    await count(8)
    if(!touch){
      await tile.click({modifiers:['Shift']})
      await count(9)
      await tile.click({button:'right'})
      await count(8)
    }
    const xButton=p.locator('.cancel-one[data-item=tank]')
    for(let i=7;i>=5;i--){
      await xButton[touch?'tap':'click']()
      await count(i)
    }
    await press('tab','navy')
    await press('produce','cruiser')
    await press('produce','destroyer')
    await press('produce','cutter')
    await press('tab','unit')
    await press('produce','heavy')
    await press('tab','defense')
    await press('produce','flak')
    await press('tab','vehicle')
    assert.equal(await p.locator('#queues .line:not(.empty)').count(),4)
    await save('four-lines')
    await press('tab','navy')
    await press('dockyard')
    await p.evaluate(async()=>{
      const b=window.currentMatch(),{step}=await import('./sim.js')
      for(let i=0;i<710;i++)step(b.g)
    })
    await p.waitForTimeout(400)
    await save('coast')
    await press('tab','defense')
    await press('base')
    await press('support','super')
    assert.match(await p.locator('#placement').textContent(),red?/核弹/:/闪电风暴/)
    const [a,c]=await p.locator('#view').evaluate(el=>[el.clientWidth/2,el.clientHeight/2])
    const before=await p.evaluate(()=>window.currentMatch().mine.find(e=>e.type==='hq').hp)
    if(touch){
      // Check the painted labels and projected radii, not just the aim state.
      await p.evaluate(()=>{
        const b=window.currentMatch(),view=b.world.c,mini=b.mini.canvas.getContext('2d')
        const text=view.fillText
        view.fillText=function(label,...args){
          if(/^半径 15 格 · 己方 [1-9]/.test(label))window.blastWarning=label
          return text.call(this,label,...args)
        }
        for(const [key,ctx,sx] of [['main',view,40],['map',mini,(b.mini.canvas.getBoundingClientRect().width/2-2)/b.g.size]]){
          const ellipse=ctx.ellipse
          ctx.ellipse=function(x,y,rx,...rest){
            if(Math.abs(rx-15*Math.SQRT2*sx)<.001)window[key+'RadiusOK']=true
            return ellipse.call(this,x,y,rx,...rest)
          }
        }
      })
      await p.touchscreen.tap(a,c)
      await p.waitForFunction(()=>window.blastWarning&&window.mainRadiusOK&&window.mapRadiusOK)
      assert.equal(await p.evaluate(()=>window.currentMatch().g.strikes.length),0)
      await save('target')
      await press('confirm')
    }
    else await p.mouse.click(a,c)
    await p.waitForFunction(()=>window.currentMatch().g.strikes.some(e=>e.kind==='super'))
    assert.ok(await p.evaluate(()=>window.currentMatch().me.superCharge<2))
    await p.waitForTimeout(750)
    if(red)assert.match(await p.locator('#alarm').textContent(),/己方核弹.*撤离/)
    await save('warning')
    await p.waitForFunction(()=>window.currentMatch().g.events.some(e=>e.kind==='super'))
    await p.waitForTimeout(275)
    await save('impact')
    const after=await p.evaluate(()=>window.currentMatch().mine.find(e=>e.type==='hq').hp)
    if(red)assert.ok(after<before,'own HQ takes blast damage')
    else assert.equal(after,before,'allied pulse spares own HQ')
    // Charging restarted at launch, 5s prior to impact.
    assert.ok(await p.evaluate(()=>window.currentMatch().me.superCharge>=5&&window.currentMatch().me.superCharge<10))
    assert.deepEqual(errors,[])
    console.log('OK',faction,'rapid clicks, single-order production, four production lines, fleet, targeting and super weapon')
  }catch(e){
    await save('failure')
    console.log('browser errors',errors)
    throw e
  }finally{await context.close()}
}
;(async()=>{
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 const base='http://127.0.0.1:'+server.address().port+'/'
 let b
 try{
   const engine=process.env.BROWSER==='webkit'?webkit:chromium
   b=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
   for(const red of [false,true])await check(b,base,red)
 }finally{await b?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
