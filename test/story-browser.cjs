const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path')

async function play(browser,url,width,height,side,id){
  const touch=width<=1024
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch})
  const errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  p.setDefaultTimeout(6000)
  const {operateWatch}=await import('./watch-driver.js')
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.gaming=()=>battle;window.watchDuty='+operateWatch.toString()})
  })
  const press=(key,value)=>p.locator('[data-act="'+key+'"]'+(value!=null?'[data-value="'+value+'"]':'')+':visible').first()[touch?'tap':'click']()
  const shot=async key=>{if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,width+'-'+key+'.png')})}
  try{
    await p.goto(url)
    await shot('title')
    assert.equal(await p.locator('#menu nav .choice span').evaluateAll(els=>els.every(e=>e.getBoundingClientRect().height<=e.parentNode.offsetHeight)),true)
    await press('campaign')
    if(id==='dunkirk'||id==='stalingrad'){
      await press('china')
      await p.waitForSelector('.china-folio')
      await shot('china')
      assert.equal(await p.locator('.china-folio details summary b').filter({hasText:/^0[1-8]$/}).count(),8)
      await p.locator('#dialog [data-act=campaign]').first()[touch?'tap':'click']()
    }
    await press('front',side)
    await press('chapter',id)
    assert.equal(await p.locator('.episode').count(),8)
    await p.locator('#campaignSuperWeapons').uncheck()
    await press('challenge','easy')
    assert.equal(await p.locator('#campaignSuperWeapons').isChecked(),false)
    await p.waitForTimeout(330)
    const estimate=await p.locator('.playtime').innerText()
    const {missionPlans}=await import('../public/missions.js')
    const [min,max]=missionPlans[id].minutes
    assert.ok(estimate.includes(`${min}–${max} 游戏分钟`))
    assert.ok(estimate.includes(`1.5× 实际约 ${Math.round(min/1.5)}–${Math.round(max/1.5)} 分钟`))
    await shot('brief')
    const fit=await p.locator('#dialog').evaluate(d=>[d.scrollHeight-d.clientHeight,d.scrollWidth-d.clientWidth,d.querySelector('.vista').offsetHeight])
    assert.ok(fit[0]<3&&fit[1]<3&&fit[2]>62,'Briefing overflow or hidden scene '+fit)
    await press('archive')
    assert.ok(await p.locator('#theaterMap').evaluate(c=>c.height>40&&c.getContext('2d').getImageData(c.width>>1,c.height>>1,1,1).data[3]>0))
    await shot('archive')
    await press('back')
    await press('launch')
    const movieButton=id=>p.locator(id)[touch?'tap':'click']()
    await p.waitForSelector('#reel')
    assert.equal(await p.evaluate(()=>!!window.gaming()),false)
    await p.waitForTimeout(410)
    await shot('cinema')
    await movieButton('#holdCinema')
    assert.match(await p.locator('#holdCinema').innerText(),/继续/)
    await movieButton('#nextFrame')
    assert.equal(await p.locator('#reel').getAttribute('data-frame'),'1')
    await movieButton('#skipCinema')
    await p.waitForFunction(()=>window.gaming()?.g.time>.45)
    assert.equal(await p.evaluate(()=>window.gaming().g.mission.id),id)
    assert.ok(await p.evaluate(()=>{
      const b=window.gaming(),g=b.g
      return !b.catalogues.vehicle.includes('harvester')&&!b.catalogues.build.includes('refinery')&&
        g.players[0].money===g.mission.supply.opening
    }))
    assert.equal(await p.evaluate(()=>window.gaming().g.superWeapons),false)
    assert.equal(await p.evaluate(()=>window.gaming().g.mission.difficulty),'easy')
    await shot('fight')
    await press('objective')
    await p.waitForTimeout(200)
    await shot('target')
    const offset=await p.evaluate(()=>{
      const b=window.gaming(),m=b.g.mission,p=b.world.to(m.marker)
      return Math.hypot(p.x-b.world.w/2,p.y-b.world.h/2)
    })
    assert.ok(offset<4,'target must be centered '+offset)
    await press('wires')
    await shot('orders')
    assert.ok(await p.locator('.comm-log').innerText())
    assert.match(await p.locator('.supply-status').innerText(),/无采矿/)
    if(side==='west'){
      if(id==='arnhem'){
        // A medical call on a healthy squad is deliberately free.
        await press('storyAid')
        assert.ok(!await p.evaluate(()=>window.gaming().g.mission.usedAid))
        await p.evaluate(()=>{
          const g=window.gaming().g
          g.entities.find(e=>e.id===g.mission.garrison[0]).hp--
        })
        await press('wires')
      }
      await press('storyAid')
      await p.waitForFunction(()=>window.gaming().g.mission.usedAid)
      await press('wires')
      assert.ok(await p.locator('[data-act=storyAid]').isDisabled())
    }
    await press('goMarker',0)
    if(id==='normandy'||id==='dnieper'){
      await press('group','2')
      await press('unload')
      assert.equal(await p.evaluate(()=>window.gaming().aim.x===window.gaming().g.mission.beach.x),true)
      await shot('shore')
      await press('confirm')
      assert.ok(await p.evaluate(()=>window.gaming().landing?.ids.length))
    }
    if(id==='stalingrad'){
      await press('group','1')
      const first=await p.evaluate(()=>[...window.gaming().selected])
      await press('group','2')
      const second=await p.evaluate(()=>[...window.gaming().selected])
      assert.ok(first.length&&second.length&&!second.some(x=>first.includes(x)))
      await p.evaluate(async([first,second])=>{
        const g=window.gaming().g,{step,command}=await import('./sim.js'),{updateMission}=await import('./missions.js')
        for(const [i,ids] of [first,second].entries())
          command(g,0,{kind:'attackMove',ids,...g.mission.flanks[i]})
        for(let i=0;i<1200&&!g.mission.replyBy;i++){step(g);updateMission(g,.05)}
      },[first,second])
      await p.waitForSelector('#storyHud.decision')
      await p.waitForSelector('.fork')
      await shot('decision')
      await press('flankOrder','0')
      assert.equal(await p.evaluate(()=>window.gaming().g.mission.route),0)
    }
    if(id==='dunkirk'){
      // Exercise success and stage transitions via ordinary move orders.
      await p.evaluate(async()=>{
        const b=window.gaming(),g=b.g,{step,command}=await import('./sim.js'),{updateMission}=await import('./missions.js')
        const scouts=b.mine.filter(e=>e.type==='scout')
        for(let i=0;i<2;i++)command(g,0,{kind:'move',ids:[scouts[i].id],...g.mission.markers[i]})
        for(let i=0;i<1200&&!g.mission.replyBy;i++){step(g);updateMission(g,.05)}
        if(!g.mission.replyBy)throw Error('Missing dispatch')
      })
      await p.waitForSelector('#storyHud.decision')
      await p.waitForSelector('.fork')
      assert.equal(await p.locator('[data-act=flankOrder]').count(),2)
      await shot('decision')
      const time=await p.evaluate(()=>window.gaming().g.time)
      await p.waitForTimeout(100)
      assert.equal(await p.evaluate(()=>window.gaming().g.time),time)
      await press('flankOrder','1')
      assert.equal(await p.evaluate(()=>window.gaming().g.mission.route),1)
      await p.evaluate(async()=>{
        const b=window.gaming(),g=b.g,{step,command}=await import('./sim.js'),{updateMission}=await import('./missions.js')
        for(let i=0;i<4400&&g.winner===null&&!g.mission.lastWatch;i++){
          if(i%100===0){
            const op=g.mission.operation
            const dest=op?.linked?op.sites[1]:g.mission.marker
            command(g,0,{kind:'attackMove',ids:b.mine.filter(e=>!['mcv','harvester'].includes(e.type)).map(e=>e.id),x:dest.x,y:dest.y})
          }
          step(g);updateMission(g,.05)
        }
        if(!g.mission.lastWatch)throw Error('No second dispatch: '+g.mission.reason)
      })
      await p.waitForSelector('.intercept')
      const pausedAt=await p.evaluate(()=>window.gaming().g.time)
      assert.ok(await p.evaluate(()=>window.gaming().g.mission.replyBy===true))
      await p.waitForTimeout(160)
      assert.equal(await p.evaluate(()=>window.gaming().g.time),pausedAt)
      await shot('intercept')
      assert.match(await p.locator('.fork').innerText(),/掩护大队/)
      assert.match(await p.locator('.fork').innerText(),/护车 → 双线联防/)
      assert.match(await p.locator('.fork').innerText(),/截车 → 坚守/)
      await press('flankOrder','0')
      assert.deepEqual(await p.evaluate(()=>[window.gaming().g.mission.route,window.gaming().g.mission.watchRoute]),[1,0])
      await press('wires')
      assert.match(await p.locator('.watch-status').innerText(),/后段 1 \/ 3.*护车 → 双线联防/)
      await press('back')
      await p.evaluate(async()=>{
        const g=window.gaming().g,{step,command,DEFS,inSensorRange}=await import('./sim.js'),{updateMission}=await import('./missions.js')
        for(let i=0;i<24000&&g.winner===null;i++){
          if(i%120===0)window.watchDuty(g,command,DEFS,inSensorRange)
          step(g);updateMission(g,.05)
        }
        if(g.winner!==0)throw Error('Evacuation failed: '+g.time+' '+g.mission.reason+' '+g.mission.objective)
      })
      await p.waitForSelector('#reel.closing')
      await movieButton('#holdCinema')
      await movieButton('#nextFrame')
      assert.match(await p.locator('.subtitles small').innerText(),/通信班/)
      await p.waitForTimeout(530)
      await shot('epilogue')
      await movieButton('#skipCinema')
      await p.waitForSelector('[data-screen=debrief]')
      assert.match(await p.locator('.dispatch-note').innerText(),/接回修灯车/)
      await shot('win')
      await press('nextChapter')
      assert.equal(await p.locator('.episode.selected').getAttribute('data-value'),'britain')
      await p.reload()
      await press('campaign')
      assert.equal(await p.locator('.episode.selected').getAttribute('data-value'),'britain')
      assert.equal(await p.locator('[data-value=dunkirk] em').innerText(),'★')
      await press('archive')
      await p.waitForSelector('.station-log')
      await press('back')
      await press('launch')
      await p.waitForSelector('#reel')
      assert.match(await p.locator('.subtitles small').innerText(),/上次行动/)
      await movieButton('#skipCinema')
      await p.waitForFunction(()=>window.gaming()?.g.time>.15)
      await press('pause');await press('exit');await press('leave')
      await press('campaign')
      await press('chapter',id)
      await press('launch')
      await p.locator('#skipCinema:visible').first()[touch?'tap':'click']()
      await p.waitForFunction(()=>window.gaming()?.g.time>.1)
      assert.match(await p.evaluate(async()=>{
        const g=window.gaming().g,{command}=await import('./sim.js')
        return command(g,0,{kind:'sell',ids:[g.mission.port]})
      }),/码头.*任务/)
      await p.evaluate(async()=>{
        const g=window.gaming().g,{step,command,DEFS}=await import('./sim.js'),{updateMission}=await import('./missions.js')
        const ids=g.entities.filter(e=>e.owner===0&&DEFS[e.type].kind==='unit').map(e=>e.id)
        const result=command(g,0,{kind:'forceAttack',ids,target:g.mission.port})
        if(result!==true)throw Error(result)
        for(let i=0;i<1200&&g.winner===null;i++){step(g);updateMission(g,.05)}
        if(g.winner!==1)throw Error('Destroyed port must still end the mission')
      })
      await p.waitForSelector('[data-screen=debrief]')
      assert.match(await p.locator('#dialog').innerText(),/码头维修站被毁/)
      await p.waitForSelector('[data-screen=debrief]')
      await press('restart')
      await p.waitForFunction(()=>window.gaming().g.mission.id==='dunkirk'&&window.gaming().g.time>.15)
      assert.equal(await p.evaluate(()=>window.gaming().g.superWeapons),false)
    }
    await press('pause');await press('exit');await press('leave')
    await press('solo');await press('deploy')
    assert.equal(await p.locator('#storyHud').isVisible(),false)
    assert.deepEqual(errors,[])
    console.log('PASS',width,id,fit)
  }catch(e){await shot('failure');throw e}
  finally{await p.close()}
}
// Replay an archived last chapter. Use a separate profile to verify the
// recap against known rescue totals, independently of the live mission above.
async function closing(browser,url,side,width,height){
  const p=await browser.newPage({viewport:{width,height},hasTouch:true,isMobile:true})
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(6000)
  try{
    await p.goto(url)
    await p.evaluate(async side=>{
      const {fronts}=await import('./story.js')
      const ids=fronts[side].ids
      const records=Object.fromEntries(ids.map((id,i)=>[id,{time:620,difficulty:'normal',watchRoute:i===6?1:0,rescued:i===6?4:6}]))
      localStorage.setItem('rift.story.1',JSON.stringify({front:side,records,last:{[side]:ids[7]}}))
    },side)
    await p.reload()
    const tap=selector=>p.locator(selector+':visible').first().tap()
    await tap('[data-act=campaign]')
    await tap('[data-act=archive]')
    assert.match(await p.locator('.station-log').innerText(),/46 人归队/)
    await tap('#replayLetter')
    await tap('#holdCinema')
    for(let i=1;i<=5;i++){
      await tap('#nextFrame')
      if(i===3)assert.match(await p.locator('#reel .subtitles').innerText(),/46 人归队/)
      const fit=await p.locator('#reel').evaluate(r=>{
        const rect=c=>r.querySelector(c).getBoundingClientRect()
        return rect('.subtitles').top>rect('.slate').bottom&&rect('.subtitles').bottom<rect('.film-controls').top
      })
      assert.ok(fit,side+' intertitles fit '+width+'px frame '+i)
    }
    await p.waitForTimeout(550)
    if(process.env.PREVIEW_DIR)await p.screenshot({path:path.join(process.env.PREVIEW_DIR,side+'-end.png')})
    await tap('#previousFrame')
    assert.equal(await p.locator('#reel').getAttribute('data-frame'),'4')
    await tap('#skipCinema')
    await p.waitForSelector('.station-log')
    assert.deepEqual(errors,[])
    console.log('PASS',side,'archive and ending')
  }finally{await p.close()}
}
async function requisition(browser,root,kit){
  const page=await browser.newPage({viewport:{width:667,height:320},hasTouch:true,isMobile:true})
  try{
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(7000)
    await page.route('**/app.js',async route=>{
      const r=await route.fetch()
      await route.fulfill({response:r,body:await r.text()+'\nwindow.gaming=()=>battle;'})
    })
    const press=(action,value)=>page.locator('[data-act="'+action+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first().tap()
    await page.goto(root)
    await press('campaign')
    await press('front','west')
    await press('chapter','britain')
    await press('challenge','hard')
    await page.locator('.stock-link').tap()
    const text=await page.locator('#dialog').innerText()
    assert.match(text,/截击机（需要研究所）/)
    assert.match(text,/直升机（差 \$140）/)
    await press('back')
    await press('launch')
    await page.locator('#skipCinema').tap()
    await page.waitForFunction(()=>window.gaming()?.g.time>.2)
    await page.evaluate(async()=>{
      const g=window.gaming().g,{step,command}=await import('./sim.js'),{updateMission}=await import('./missions.js')
      const ids=g.entities.filter(e=>e.owner===0&&e.type==='aa').map(e=>e.id)
      command(g,0,{kind:'attackMove',ids,...g.mission.intercept})
      for(let i=0;i<1900&&!g.mission.replyBy;i++){step(g);updateMission(g,.05)}
    })
    await page.waitForSelector('.wire-teams')
    const before=await page.evaluate(()=>window.gaming().me.money)
    assert.match(await page.locator('.wire-teams').innerText(),/回电即到.*\(\d+, \d+\)/)
    assert.match(await page.locator('.wire-teams').innerText(),/现可修 \d+ 处/)
    assert.match(await page.locator('[data-act=flankOrder]').first().innerText(),/截击机 ×2/)
    await page.locator('.wire-teams input[value=workshop]').check()
    await press('back')
    assert.equal(await page.evaluate(()=>window.gaming().me.money),before)
    await press('wires')
    await page.locator('.wire-teams input[value='+kit+']').check()
    assert.equal(await page.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
    if(process.env.PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PREVIEW_DIR,'field-'+kit+'.png')})
    await press('flankOrder','0')
    const reserve=kit==='workshop'?[before-360,'抢修组',1]:[before-480,'防空班',2]
    assert.deepEqual(await page.evaluate(()=>{const b=window.gaming();return [b.me.money,b.g.mission.supply.receipts[0].name,b.g.mission.supply.lifts]}),reserve)
    if(kit==='workshop'){
      await page.waitForSelector('[data-act=wires].field-ready')
      await page.evaluate(()=>{
        const g=window.gaming().g
        g.entities.find(e=>e.id===g.mission.hq).hp-=80
      })
      await press('wires')
      assert.match(await page.locator('.field-repair').innerText(),/修复 \d+ 处/)
      if(process.env.PREVIEW_DIR)await page.screenshot({path:path.join(process.env.PREVIEW_DIR,'field-repair.png')})
      await press('storyRepair')
      await page.waitForFunction(()=>window.gaming().g.mission.supply.repairs===0)
      assert.equal(await page.locator('[data-act=wires].field-ready').count(),0)
    }
    await press('wires')
    await press('goMarker','-1')
    assert.ok(await page.evaluate(()=>{
      const b=window.gaming()
      const members=b.g.mission.supply.receipts[0].ids
      return b.selected.size===members.length&&members.every(id=>b.selected.has(id))
    }))
    assert.deepEqual(errors,[])
    console.log('PASS 667 hard air command, delayed choice and paid reserve',kit)
  }finally{await page.close()}
}

;(async()=>{
 const {createLanServer}=await import('../server.js')
 const server=createLanServer()
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 let browser
 try{
   browser=await (process.env.BROWSER==='webkit'?webkit:chromium).launch({headless:true,channel:process.env.CHANNEL})
   const root='http://127.0.0.1:'+server.address().port+'/'
   await requisition(browser,root,'shield')
   await requisition(browser,root,'workshop')
   await closing(browser,root,'east',568,320)
   await closing(browser,root,'west',1024,768)
   for(const row of [[1366,768,'west','dunkirk'],[568,320,'west','dunkirk'],[568,320,'east','stalingrad'],[844,390,'west','normandy'],[1024,768,'east','berlin'],[812,375,'east','moscow'],[667,375,'west','rhine'],[844,390,'east','dnieper'],[1024,768,'west','arnhem']]){
     await play(browser,'http://127.0.0.1:'+server.address().port+'/',...row)
   }
 }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
