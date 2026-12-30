// A real touchscreen tap is essential here. Dispatching a synthetic click
// doesn't reproduce a tap landing on a newly drawn cancel key.
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright')
const engine=process.env.BROWSER==='webkit'?webkit:chromium

async function open(browser,url,touch=true){
  const p=await browser.newPage({viewport:touch?{width:844,height:390}:{width:1366,height:768},hasTouch:touch,isMobile:touch})
  p.setDefaultTimeout(6500)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.battleView=()=>battle;'})
  })
  const act=(key,v)=>p.locator('[data-act="'+key+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first()[touch?'tap':'click']()
  await p.goto(url)
  await act('solo');await act('seed','11');await act('faction','soviet')
  await act('country','ussr');await p.locator('#soloRelay').check();await act('deploy')
  await p.waitForFunction(()=>window.battleView()?.g.time>.25)
  return {p,act,errors}
}

async function routeControls(p,act,touch){
  await p.evaluate(()=>{
    const b=battleView()
    b.choose([b.mine.find(e=>e.type==='tank')]);b.button('beacon')
  })
  await p.waitForTimeout(110)
  const r=await p.locator('#view').boundingBox()
  const pt=delta=>[Math.round(r.x+r.width*.5+delta),Math.round(r.y+r.height*.5+12)]
  const status=()=>p.evaluate(()=>{
    const b=battleView(),u=b.selection[0]
    return [b.mode,u?.order,u?.route?.length||0]
  })
  if(touch&&engine===chromium){
    const cdp=await p.context().newCDPSession(p)
    const [x,y]=pt(-95)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{id:1,x,y}]})
    await p.waitForTimeout(760)
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})
    assert.equal((await status())[1],'move')
    await act('stop')
  }
  if(touch)await act('route')
  else await p.keyboard.press('Shift+KeyR')
  assert.equal((await status())[0],'route')
  for(const x of [-90,68]){
    if(touch)await p.touchscreen.tap(...pt(x))
    else await p.mouse.click(...pt(x))
  }
  assert.deepEqual(await status(),['route','move',1])
  await act('undoPoint')
  assert.deepEqual(await status(),['route','move',0])
  await act('route')
  if(!touch){
    await p.keyboard.down('Shift');await p.mouse.click(...pt(90),{button:'right'});await p.keyboard.up('Shift')
    assert.deepEqual(await status(),[null,'move',1])
  }
  await act('stop')
  await act('route')
  await p.evaluate(async()=>{
    const b=battleView(),{spawn}=await import('./sim.js')
    const {x,y}=b.g.beacon
    spawn(b.g,0,'mcv',x+1,y+1)
  })
  await p.waitForTimeout(220)
  const lead=await p.evaluate(()=>{
    const b=battleView(),w=b.world,u=b.mine.find(e=>e.type==='mcv'&&!e.missionProtected),s=w.to(u)
    const r=w.canvas.getBoundingClientRect()
    return [s.x+r.left,s.y+r.top-12*w.zoom]
  })
  if(touch)await p.touchscreen.tap(...lead)
  else await p.mouse.click(...lead)
  assert.deepEqual(await status(),[null,'escort',0])
  await act('stop')
  assert.equal(await p.evaluate(()=>battleView().selection[0].following==null),true)
  console.log('PASS',engine.name(),touch?'touch':'desktop','two waypoints, undo, escort, stop')
}


async function touchControls(browser,url){
  const {p,act,errors}=await open(browser,url)
  const state=()=>p.evaluate(()=>{
    const b=battleView()
    return [b.selection.map(u=>[u.id,u.order]),b.queueOpen]
  })
  async function size(width,height,side=0){
    await p.setViewportSize({width,height})
    await p.evaluate(async side=>{
      for(const n of ['left','right'])document.documentElement.style.setProperty('--'+n,side+'px')
      document.documentElement.style.setProperty('--bottom',side?'21px':'0px')
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
    },side)
  }
  try{
    for(const dims of [[568,320],[667,375],[667,320],[736,414],[812,375,44],[844,390,47],[1024,768],[1180,820]]){
      await size(...dims)
      for(const fold of [false,true]){
        if(fold)await act('panel')
        await p.evaluate(()=>document.querySelector('#detachments').hidden=true)
        await act('all')
        const failures=await p.evaluate(side=>{
          const misses=[]
          for(const b of document.querySelectorAll('#quick button,#groups button,#detachments button')){
            if(!b.getClientRects().length)continue
            const r=b.getBoundingClientRect()
            for(const fx of [.12,.5,.88])for(const fy of [.12,.5,.88]){
              if(!b.contains(document.elementFromPoint(r.left+fx*r.width,r.top+fy*r.height)))misses.push(b.textContent)
            }
            if(b.parentNode.id==='groups'&&r.left<side-1)misses.push('camera cutout')
          }
          const catalog=document.querySelector('#catalog')
          if(catalog.getClientRects().length&&catalog.getBoundingClientRect().right>innerWidth-side+1)misses.push('unsafe catalogue')
          const orders=document.querySelector('#orders'),r=orders.getBoundingClientRect(),q=document.querySelector('#quick').getBoundingClientRect()
          if(r.left<q.right&&r.top<q.bottom&&q.top<r.bottom)misses.push('quick/orders')
          if(orders.scrollWidth>orders.clientWidth){
            orders.scrollLeft=orders.scrollWidth
            if(orders.scrollLeft<1)misses.push('order strip does not scroll')
            orders.scrollLeft=0
          }
          return [...new Set(misses)]
        },dims[2]||0)
        assert.deepEqual(failures,[],dims+' fold='+fold+' '+JSON.stringify(failures))
        await act('box')
        assert.equal(await p.evaluate(()=>battleView().mode),'box')
        await p.evaluate(()=>battleView().cancel())
        if(fold)await act('panel')
      }
    }
    for(const dims of [[1024,768],[844,390,47]]){
      await size(...dims)
      await act('all')
      const before=await state()
      await act('produce','power')
      await act('produce','barracks')
      await act('queue','build')
      assert.equal((await state())[1],'build')
      await p.touchscreen.tap(117,146)
      assert.deepEqual(await state(),before)
      await p.evaluate(()=>{const b=battleView();while(b.me.buildQueue.length)b.cancelItem('build',0)})
    }
    if(engine===chromium){
      const cdp=await p.context().newCDPSession(p)
      const finger=(type,x,y)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{id:1,x,y}]})
      await act('all')
      const before=await state()
      await finger('touchStart',400,172);await p.waitForTimeout(470);await finger('touchEnd')
      assert.deepEqual(await state(),before)
      const rect=await p.locator('#groups [data-value="1"]').boundingBox(),x=rect.x+16,y=rect.y+16
      await finger('touchStart',x,y);await finger('touchMove',x+150,y+90);await p.waitForTimeout(500);await finger('touchEnd')
      assert.equal(await p.evaluate(()=>battleView().groups[1]?.length||0),0)
      await finger('touchStart',x,y);await p.waitForTimeout(510);await finger('touchEnd')
      assert.equal(await p.evaluate(()=>battleView().groups[1].length),before[0].length)
    }
    await p.evaluate(async()=>{
      const b=battleView(),{spawn,updateBase}=await import('./sim.js')
      for(const [i,type] of ['barracks','factory','power'].entries())spawn(b.g,0,type,24+i*4,27)
      updateBase(b.g);b.me.money=50000;b.hud()
    })
    for(const [type,line] of [['power','build'],['tank','vehicle']]){
      await act('tab',line)
      const el=p.locator('[data-act=produce][data-value='+type+']')
      const {x,y,width:w,height:h}=await el.boundingBox()
      const orders=()=>p.evaluate(line=>battleView().me[line+'Queue'].map(o=>o.type),line)
      for(const [fx,fy,n] of [[.8,.2,1],[.8,.2,0],[.5,.55,1],[.5,.55,2],[.5,.55,3],[.8,.2,2],[.8,.2,1],[.8,.2,0]]){
        await p.touchscreen.tap(x+w*fx,y+h*fy)
        assert.deepEqual(await orders(),Array(n).fill(type))
      }
    }
    await routeControls(p,act,true)
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),'8 landscape viewports, fold, hit targets, dismissed orders, buy and cancel')
  }finally{await p.close()}
}

async function desktop(browser,url){
  const {p,act,errors}=await open(browser,url,false)
  try{
    await act('tab','vehicle')
    const card=t=>p.locator('[data-act=produce][data-value='+t+']')
    assert.equal(await card('teslaTank').locator('kbd').innerText(),'0')
    assert.equal(await card('tank').getAttribute('data-limit'),'tech')
    await p.evaluate(async()=>{
      const b=battleView(),{spawn,updateBase}=await import('./sim.js')
      for(const [i,type] of ['barracks','factory','power','radar'].entries())spawn(b.g,0,type,24+i*4,27)
      updateBase(b.g);b.me.money=b.def('tank').cost-1;b.hud()
    })
    assert.equal(await card('tank').getAttribute('data-limit'),'funds')
    assert.equal(await card('tank').locator('small').textContent(),'差$1')
    await p.evaluate(()=>{const b=battleView();b.me.money=10000;b.hud()})
    await p.keyboard.press('Alt+Digit0')
    assert.equal(await p.evaluate(()=>battleView().me.vehicleQueue[0]?.type),'teslaTank')
    await p.keyboard.press('Backspace')
    await act('tab','build');await act('produce','power')
    assert.deepEqual(await p.evaluate(async()=>{
      const {canPlace,spawn}=await import('./sim.js'),b=battleView(),g=b.g
      b.me.buildQueue[0].progress=1;b.hud()
      const toast=document.querySelector('#toast'),shown=!toast.hidden&&toast.textContent.includes('部署')
      b.button('queue','build')
      search:for(let x=1;x<g.size;x++)for(let y=1;y<g.size;y++)if(canPlace(g,0,'power',x,y)){b.deploy({x,y});break search}
      const truck=spawn(g,0,'mcv',21.5,17.5)
      Object.assign(truck,{missionLabel:'运粮车',missionProtected:true})
      b.choose([truck])
      return [shown,toast.hidden,b.me.buildQueue.length,!!document.querySelector('#orders [data-act=expand]')]
    }),[true,true,0,false])
    await p.keyboard.press('h')
    assert.equal(await p.evaluate(()=>battleView().selection[0]?.missionLabel),'运粮车')
    await routeControls(p,act,false)
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),'Alt+0, tech and funds, deployment toast, protected convoy')
  }finally{await p.close()}
}

;(async()=>{
  const {createLanServer}=await import('../server.js'),server=createLanServer()
  server.listen(0,'127.0.0.1');await once(server,'listening')
  let browser
  try{
    browser=await engine.launch({channel:engine===chromium?process.env.CHANNEL:undefined})
    const url='http://127.0.0.1:'+server.address().port+'/'
    await touchControls(browser,url)
    await desktop(browser,url)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
