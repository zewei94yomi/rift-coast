// Play through the production, selection and targeting controls with real
// browser input. Only the ephemeral test response exposes the game state.
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {chromium,webkit}=require('playwright')
const engine=process.env.BROWSER==='webkit'?webkit:chromium
const near=(p,q)=>assert.ok(p&&q&&Math.hypot(p.x-q.x,p.y-q.y)<1e-4,JSON.stringify({actual:p,expected:q}))

async function check(browser,url,width,height,sea=false){
  const p=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width,height}})
  const errors=[]
  p.setDefaultTimeout(7000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/app.js',async r=>{
    const response=await r.fetch()
    await r.fulfill({response,body:await response.text()+'\nwindow.battleView=()=>battle;'})
  })
  const ev=(fn,...a)=>p.evaluate(fn,...a)
  const hit=(key,value)=>p.locator('[data-act="'+key+'"]'+(value?'[data-value="'+value+'"]':'')+':visible').first()
  const act=(...a)=>hit(...a).tap()
  const tap=([x,y])=>p.touchscreen.tap(x,y)
  const cdp=engine===chromium?await p.context().newCDPSession(p):null
  const finger=(type,...pts)=>cdp.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:pts.map(([x,y,id=1])=>({id,x,y}))})
  // WebKit exposes tap via Playwright. Its drag path uses the same native
  // Pointer Events with a mouse; Chromium additionally tests multi-touch.
  const drag=async(a,b,cancel=false)=>{
    if(cdp){
      await finger('Start',a)
      await finger('Move',b)
      await finger(cancel?'Cancel':'End')
    }else{
      await p.mouse.move(...a)
      await p.mouse.down()
      await p.mouse.move(...b,{steps:4})
      await p.mouse.up()
    }
  }
  const center=r=>[Math.round(r.x+r.width/2),Math.round(r.y+r.height/2)]
  const status=()=>ev(()=>{
    const b=battleView(),w=b.world,u=b.selection[0]
    return {aim:b.aim,cam:w.from({x:w.w/2,y:w.h/2}),ids:[...b.selected],order:u?.order,route:u?.route?.length||0,mode:b.mode,cmd:window.commands.at(-1)}
  })
  try{
    await p.goto(url)
    await act('solo');await act('seed',sea?'5':'11');await act('faction','soviet')
    await act('country','ussr');await p.locator('#soloRelay').check();await act('deploy')
    await p.waitForFunction(()=>window.battleView()?.g.time>.25)
    // Freeze simulation time to separate an input from AI reactions and
    // from moving targets. Rendering and browser event delivery stay live.
    await ev(async()=>{
      const {settings}=await import('./audio.js')
      settings.speed=0
      const b=battleView(),issue=b.issue.bind(b)
      window.commands=[]
      b.issue=cmd=>{window.commands.push(cmd);return issue(cmd)}
    })
    const r=await p.locator('#mini').boundingBox(),field=center(await p.locator('#view').boundingBox())
    const pt=(fraction,y=.5)=>[Math.round(r.x+fraction*r.width),Math.round(r.y+y*r.height)]
    const home=pt(.1),far=pt(.83)
    const worldAt=xy=>ev(([x,y])=>battleView().mini.point(x,y),xy)
    if(sea){
      const dest=await ev(async()=>{
        const b=battleView(),{spawn,landingPoint}=await import('./sim.js')
        const ship=spawn(b.g,0,'transport',32.5,61.5)
        ship.cargoTypes=['rifle'];ship.cargoIds=[9999]
        b.choose([ship]);b.hud()
        const {x,y,width,height}=b.mini.canvas.getBoundingClientRect()
        for(let i=20;i<41;i++){
          const xy=[Math.round(x+width*i/100),Math.round(y+height*.5)]
          const p=b.mini.point(...xy),goal=landingPoint(b.g,p.x,p.y)
          if(goal)return {xy,goal}
        }
      })
      await act('unload')
      if(await p.locator('#chart').isVisible())await p.keyboard.press('m')
      await drag(far,dest.xy)
      near((await status()).aim,await worldAt(dest.xy))
      await act('confirm')
      assert.equal((await status()).order,'unload')
      near((await status()).cmd,dest.goal)
      await act('stop')
      // Save the squad before the vehicle locators appear on a small screen.
      await ev(async()=>{
        const b=battleView(),{spawn}=await import('./sim.js')
        b.button('all');b.group('4',true);b.group('5',true);b.choose([])
        spawn(b.g,0,'mcv',17.5,76.5)
        b.hud()
      })
      assert.ok(await p.locator('#findMCV').isVisible()&&await p.locator('#findFerry').isVisible())
      await act('locators')
      assert.ok(await p.locator('#findMCV').isHidden())
      await act('locators')
      assert.ok(await p.locator('#findMCV').isVisible())
      for(const [w,h] of [[844,390],[390,844],[568,320],[1024,768]]){
        await p.setViewportSize({width:w,height:h})
        // Actually complete a portrait frame. Phones pause single-player
        // there, so resume through the same control as a human player.
        if(w<h){
          if(await ev(()=>matchMedia('(orientation:portrait) and (pointer:coarse)').matches))
            await p.waitForFunction(()=>document.querySelector('#dialog').dataset.screen==='pause')
          continue
        }
        await ev(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))))
        if(await p.locator('#dialog[data-screen=pause]').isVisible())await act('back')
        for(const fold of [true,false]){
          await act('panel')
          for(const group of ['4','5']){
            await ev(()=>battleView().choose([]))
            await act('group',group)
            assert.deepEqual((await status()).ids,await ev(n=>battleView().groups[n],group),w+'/'+fold+'/'+group)
          }
        }
      }
      await layout(p,ev,act)
      assert.deepEqual(errors,[])
      console.log('PASS',engine.name(),'landing, groups 4/5, fleet shortcuts, production, subtitles and safe areas')
      return
    }
    if(cdp){
      const a=[...center(await hit('produce','power').boundingBox()),2]
      const [x,y]=field,left=[x-42,y],right=[x+40,y,2]
      await finger('Start',field);await finger('Move',left)
      await finger('Start',left,a);await finger('End',left);await finger('End')
      assert.deepEqual(await ev(()=>[battleView().me.buildQueue.length,battleView().me.money]),[1,5550])
      const scale=await ev(()=>battleView().world.zoom)
      const thumb=[a[0],a[1]],swipe=[a[0],a[1]+25]
      await finger('Start',thumb);await finger('Move',swipe)
      await finger('Start',swipe,right);await finger('End',swipe);await finger('End')
      assert.deepEqual(await ev(()=>[battleView().me.buildQueue.length,battleView().world.zoom]),[1,scale])
      await finger('Start',left,right);await finger('Move',[x-80,y],[x+80,y,2]);await finger('End')
      assert.ok(await ev(()=>battleView().world.zoom)>scale)
    }
    await act('all');await act('beacon');await act('box')
    const initial=await status()
    await tap(field);await drag(field,[field[0]+3,field[1]+4])
    if(cdp)await drag(field,[field[0]+55,field[1]+70],true)
    assert.deepEqual(await status(),initial)
    await act('base')
    const target=await ev(()=>{
      const b=battleView(),w=b.world,r=w.canvas.getBoundingClientRect(),tank=b.mine.find(u=>u.type==='tank'),point=w.to(tank)
      return [Math.round(point.x+r.x),Math.round(point.y+r.y-11*w.zoom)]
    })
    await drag(target.map(n=>n-16),target.map(n=>n+16))
    assert.ok((await status()).ids.length>0&&(await status()).ids.length<initial.ids.length)
    await act('stop')
    await act('route');await tap(pt(.31));await tap(pt(.44))
    assert.equal((await status()).route,1)
    await act('undoPoint')
    assert.equal((await status()).route,0)
    await act('stop')
    for(const key of ['attackMove','patrol']){
      await act(key)
      const before=await status()
      await drag(pt(.25),pt(.58))
      const after=await status()
      assert.equal(after.mode,key)
      assert.deepEqual(after.cmd,before.cmd)
      near(after.cam,await worldAt(pt(.58)))
      await tap(pt(.29))
      assert.equal((await status()).cmd.kind,key)
      await act('stop')
    }
    await ev(async()=>{
      const b=battleView(),{spawn,updateBase}=await import('./sim.js')
      spawn(b.g,0,'power',15,135);spawn(b.g,0,'superweapon',18,135)
      b.me.superCharge=b.me.charge=100;updateBase(b.g);b.hud()
    })
    await act('support','super')
    await tap(home)
    near((await status()).aim,await worldAt(home))
    assert.match(await p.locator('#toast').innerText(),/将误伤/)
    await drag(far,home)
    near((await status()).aim,await worldAt(home))
    await act('close')
    assert.equal((await status()).aim,null)
    await act('support','super')
    if(cdp){
      await drag(home,far,true)
      assert.equal((await status()).aim,null)
    }
    await drag(home,far)
    const aim=await worldAt(far)
    near((await status()).aim,aim);near((await status()).cam,aim)
    await p.keyboard.press('Space')
    await act('confirm')
    assert.equal(await ev(()=>battleView().g.strikes.length),0)
    near((await status()).cam,aim)
    await act('confirm')
    near(await ev(()=>battleView().g.strikes[0]),aim)
    await act('support','barrage');await drag(far,home)
    near((await status()).aim,await worldAt(home))
    await act('confirm')
    near(await ev(()=>battleView().g.strikes.find(s=>s.kind==='barrage')),await worldAt(home))
    await ev(async()=>{
      const b=battleView(),{step}=await import('./sim.js')
      for(let i=0;i<105;i++)step(b.g)
    })
    assert.equal(await ev(()=>battleView().mine.find(e=>e.type==='hq').hp),2950)
    await ev(()=>{
      const b=battleView(),unit=b.mine.find(e=>e.type==='tank')
      const site=b.mine.find(e=>e.type==='refinery')
      site.missionSite='码头维修站'
      b.choose([site])
      window.blockedUnit=unit
    })
    assert.equal(await hit('sell').count(),0)
    assert.match(await p.locator('#orders').innerText(),/码头维修站/)
    await ev(()=>{
      const b=battleView(),unit=window.blockedUnit
      unit.routeBlocked=true
      b.choose([unit])
    })
    assert.match(await p.locator('#orders small').innerText(),/路线受阻/)
    await act('all');await act('skipPoint')
    assert.deepEqual((await status()).cmd,{kind:'skipPoint',ids:[await ev(()=>window.blockedUnit.id)]})
    await ev(()=>{
      const b=battleView(),u=b.mine.find(e=>e.type==='harvester')
      u.mineBlocked=true;b.choose([u]);b.hud()
    })
    assert.match(await p.locator('#orders small').innerText(),/无路采矿/)
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),width,'box, routes, patrol, short tap, reversed drag, retarget, blast and barrage',cdp?'and multi-touch':'')
  }finally{await p.close()}
}

// Run with every production line occupied; a safe area reduces card width
// independently of viewport size. Check hit tests as well as text extents.
async function layout(p,ev,act){
  await ev(async()=>{
    const b=battleView(),{spawn,updateBase}=await import('./sim.js')
    for(const [i,t] of ['power','power','barracks','shipyard','factory','lab','radar','airfield'].entries())spawn(b.g,0,t,16+i*3,72)
    b.me.money=50000;updateBase(b.g)
    for(const t of ['barracks','bunker','mortar','teslaTank','carrier']){b.produce(t);b.produce(t)}
    b.me.buildQueue[0].progress=b.me.defenseQueue[0].progress=1
    b.hud()
  })
  for(const [width,height,gap=0] of [[568,320],[667,375],[812,375,44],[844,390,47],[874,402,58],[1024,768],[1180,820],[1366,1024]]){
    await p.setViewportSize({width,height})
    await ev(gap=>{
      for(const s of ['left','right','bottom'])document.documentElement.style.setProperty('--'+s,(s==='bottom'?(gap?21:0):gap)+'px')
      document.querySelector('#detachments').hidden=true
    },gap)
    await act('all')
    await ev(()=>battleView().toast('喷火堡已就绪 · 点右栏“部署”选择位置'))
    await p.waitForTimeout(110)
    const issues=await ev(()=>{
      const issues=[]
      const box=q=>document.querySelector(q).getBoundingClientRect()
      const overlaps=(a,b)=>a.left<b.right&&b.left<a.right&&a.top<b.bottom&&b.top<a.bottom
      const lines=[...document.querySelectorAll('#queues .ready b')]
      if(lines.map(el=>el.textContent).join('/')!=='兵营/喷火堡')issues.push('line summaries')
      for(const title of lines){
        if(!title.clientWidth||title.scrollWidth>title.clientWidth||title.clientHeight===0)issues.push(title.textContent)
      }
      const card=document.querySelector('#catalog button.ready')
      if(overlaps(card.querySelector('.count').getBoundingClientRect(),card.nextElementSibling.getBoundingClientRect()))issues.push('count / cancel')
      const panels=['#detachments','#toast','#radio']
      for(const q of panels){
        if(!box(q).height||getComputedStyle(document.querySelector(q)).visibility!=='visible')issues.push(q+' hidden')
        for(const b of [...panels,'#quick','#orders','#support','#locators']){
          if(q!==b&&overlaps(box(q),box(b)))issues.push(q+' / '+b)
        }
      }
      for(const el of document.querySelectorAll('#queues button,#groups button,#detachments button')){
        const r=el.getBoundingClientRect()
        if(r.width&&!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)))issues.push('covered '+el.innerText)
      }
      return issues
    })
    assert.deepEqual(issues,[],width+'×'+height+' '+JSON.stringify(issues))
  }
  for(const [line,type] of [['build','barracks'],['defense','bunker']]){
    await act('queue',line)
    assert.deepEqual(await ev(line=>[battleView().place,battleView().me[line+'Queue'].length],line),[type,2])
    await act('close')
  }
}

async function main(){
  const {createLanServer}=await import('../server.js'),server=createLanServer()
  server.listen(0,'127.0.0.1');await once(server,'listening')
  let browser
  try{
    browser=await engine.launch({channel:engine===chromium?process.env.CHANNEL:undefined})
    const url='http://127.0.0.1:'+server.address().port+'/'
    await check(browser,url,844,390)
    await check(browser,url,1024,768)
    await check(browser,url,844,390,true)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1})
