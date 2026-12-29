// Exercise the live control bindings, with deterministic simulation time.
// Only the intercepted test response exposes the match to Playwright.
const {once}=require('node:events')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const path=require('node:path')
const {chromium,webkit}=require('playwright')
const engine=process.env.BROWSER==='webkit'?webkit:chromium
const out=process.env.PREVIEW_DIR

async function inspect(browser,url,{width,height,touch,inset,enabled,soviet,standalone}){
  const device=width>=1000?'iPad':'iPhone'
  const p=await browser.newPage({viewport:{width,height},isMobile:touch,hasTouch:touch,
    ...(touch?{userAgent:'Mozilla/5.0 ('+device+'; CPU OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'}:{})})
  if(touch)await p.addInitScript(full=>Object.defineProperty(navigator,'standalone',{value:full}),!!standalone)
  const errors=[]
  p.setDefaultTimeout(6500)
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/app.js',async route=>{
    const response=await route.fetch()
    await route.fulfill({response,body:await response.text()+'\nwindow.battleView=()=>battle;'})
  })
  const hit=locator=>locator[touch?'tap':'click']()
  const press=(a,v)=>hit(p.locator('[data-act="'+a+'"]'+(v?'[data-value="'+v+'"]':'')+':visible').first())
  const shot=async suffix=>{
    if(out)await p.screenshot({path:path.join(out,'front-'+width+'-'+suffix+'.png')})
  }
  const box=selector=>p.locator(selector).boundingBox()
  const near=(left,right,label)=>assert.ok(Math.abs(left-right)<=1,label+' '+left+' vs '+right)
  const jobs=()=>p.evaluate(()=>{
    const b=battleView()
    return {money:b.me.money,rows:b.me.buildQueue.map(q=>({id:q.id,type:q.type,cost:b.def(q.type).cost}))}
  })
  const refund=async index=>{
    const old=await jobs()
    const buttons=p.locator('#queueList [data-act=refund]')
    assert.equal(await buttons.count(),old.rows.length)
    const expected=old.rows[index]
    assert.equal(await buttons.nth(index).getAttribute('data-value'),'build/'+index+'/'+expected.id)
    await hit(buttons.nth(index))
    const cur=await jobs()
    assert.deepEqual(cur.rows,old.rows.filter((_,j)=>j!==index))
    assert.equal(cur.money,old.money+expected.cost)
  }
  try{
    await p.goto(url)
    await press('settings')
    const safe=p.locator('select#clearance')
    assert.deepEqual(await safe.locator('option').evaluateAll(opts=>opts.map(o=>o.value)),['auto','0','16','24','32','44','56'])
    const guard=()=>p.evaluate(()=>parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--guard')))
    const auto=touch?(height>=520?28:standalone?20:14):0
    assert.equal(await safe.inputValue(),'auto')
    assert.equal(await guard(),auto)
    if(touch){
      if(width===874){
        await p.setViewportSize({width:height,height:width})
        await p.waitForSelector('#rotate')
        await p.waitForFunction(()=>document.documentElement.style.getPropertyValue('--guard')==='0px')
        await p.setViewportSize({width,height})
        await p.waitForSelector('#rotate',{state:'hidden'})
        await p.waitForFunction(n=>document.documentElement.style.getPropertyValue('--guard')===n+'px',auto)
      }
      await safe.selectOption('0')
      assert.equal(await guard(),0)
      await safe.selectOption(String(inset))
    }
    assert.equal(await guard(),inset)
    await press('back')
    await press('solo')
    const sw=p.locator('#soloSuperWeapons')
    assert.ok(await sw.isChecked())
    await hit(sw)
    assert.equal(await sw.isChecked(),false)
    if(enabled)await hit(sw)
    await press('faction',soviet?'soviet':'allies')
    await press('country',soviet?'cuba':'uk')
    assert.equal(await sw.isChecked(),enabled)
    await press('deploy')
    await p.waitForSelector('#situation')
    const actual=await p.evaluate(()=>{
      const b=battleView(),advance=b.advance.bind(b)
      // Keep painting the real UI but run game ticks explicitly so that
      // production can't finish while WebKit waits for an actionable tap.
      b.advance=(_,ms)=>advance(0,ms)
      return b.g.superWeapons
    })
    assert.equal(actual,enabled)
    await press('tab','defense')
    assert.equal(await p.locator('#catalog [data-value=superweapon]').count(),enabled?1:0)
    await press('tab','build')
    assert.equal(await p.locator('#batch').count(),0)
    const view=await box('#view')
    near(view.y,inset,'canvas guard')
    near(view.height+view.y,height,'canvas bottom')
    assert.ok((await box('#situation')).y>=inset)
    assert.ok((await box('.bank')).y>=inset)
    if(touch)await press('situation')
    else await p.keyboard.press('F2')
    await p.waitForSelector('#report-seats')
    const first=await box('.report-actions [data-act=specialty]'),last=await box('.report-actions [data-act=back]')
    near(first.y,last.y,'report top')
    near(first.height,last.height,'report height')
    assert.ok(first.x+first.width<=last.x&&last.y+last.height<=height+1,'report actions fit')
    if(!touch||width===874)await shot('report')
    await hit(p.locator('.report-actions [data-act=back]'))
    for(const key of ['power','barracks','barracks'])await press('produce',key)
    assert.deepEqual((await jobs()).rows.map(j=>j.type),['power','barracks','barracks'])
    const x=p.locator('.cancel-one[data-item=barracks]')
    const before=await jobs()
    const boxX=await x.boundingBox(),boxItem=await box('[data-act=produce][data-value=barracks]')
    assert.ok(boxX.y-boxItem.y<3&&Math.abs(boxX.x+boxX.width-boxItem.x-boxItem.width)<3)
    for(let i=1;i<=2;i++){
      await hit(x)
      const after=await jobs()
      assert.deepEqual(after.rows.map(j=>j.id),before.rows.slice(0,-i).map(j=>j.id))
      assert.equal(after.money-before.money,i*500)
    }
    assert.equal(await x.isVisible(),false)
    for(let i=0;i<2;i++)await press('produce','barracks')
    await hit(p.locator('#line-build [data-act=queue]'))
    await p.waitForSelector('#queueList [data-act=refund]')
    const panel=await box('#queueList')
    assert.ok(panel.y>=inset&&panel.x>=0&&panel.x+panel.width<=width+1&&panel.y+panel.height<=height+1)
    assert.equal(await p.locator('#toast').isVisible(),false)
    if(touch&&width>=874)await shot('orders')
    await refund(1)
    assert.match(await p.locator('#queueList footer').textContent(),/退款/)
    assert.equal(await p.locator('#toast').isVisible(),false)
    await press('dismissQueue')
    await p.evaluate(async()=>{
      const b=battleView(),{step}=await import('./sim.js')
      for(let i=0;i<220&&b.me.buildQueue[0].progress<1;i++)step(b.g,.05)
      b.hud()
    })
    const ready='#catalog button.ready[data-value=power]'
    await p.waitForSelector(ready+' .mark')
    const style=await p.locator(ready+' .mark').evaluate(n=>{
      const css=getComputedStyle(n),c=document.createElement('canvas').getContext('2d')
      c.fillStyle=css.backgroundColor;c.fillRect(0,0,1,1)
      return {alpha:c.getImageData(0,0,1,1).data[3]/255,pointer:css.pointerEvents,overlay:css.backgroundImage}
    })
    assert.ok(style.alpha<.2&&style.alpha>0,JSON.stringify(style))
    assert.equal(style.pointer,'none')
    assert.equal(style.overlay,'none')
    assert.match(await p.locator(ready+' .count').textContent(),/部署/)
    await p.waitForSelector('#line-build.ready .manage')
    if(width!==1024)await shot('ready')
    await hit(p.locator('#line-build.ready .manage'))
    await refund(1)
    assert.equal(await p.locator('#line-build .manage:visible').count(),0)
    await refund(0)
    assert.equal(await p.locator('#queueList:visible').count(),0)
    assert.equal(await p.locator('#line-build:visible').count(),0)
    // Change the inset again in a live match. ResizeObserver must keep
    // physical pointer coordinates in step with the shifted canvas.
    if(width===874){
      await press('pause')
      await hit(p.locator('#dialog [data-act=settings]'))
      await safe.selectOption('56')
      near((await box('#view')).y,56,'live clearance')
      await hit(p.locator('#dialog header [data-act=back]'))
      await hit(p.locator('#dialog .stack [data-act=back]'))
      await p.waitForFunction(()=>battleView().world.h===innerHeight-56)
    }
    const actors=await p.evaluate(async()=>{
      const b=battleView(),w=b.world,{project}=await import('./world.js'),{spawn,step}=await import('./sim.js')
      const tank=b.mine.find(u=>u.type==='tank')
      const target=spawn(b.g,1,'scout',tank.x+2.5,tank.y-2.5)
      step(b.g,.05)
      w.cam=project({x:tank.x+1.25,y:tank.y-1.25})
      w.zoom=Math.min(1.45,w.w/515,w.h/320)
      const issued=[],issue=b.issue.bind(b)
      b.issue=command=>{issued.push(command);return issue(command)}
      window.sent=issued;window.testEnemy=target.id
      const point=e=>{
        const p=w.to(e),v=w.canvas.getBoundingClientRect()
        return {id:e.id,x:Math.round(p.x+v.left),y:Math.round(p.y+v.top-w.zoom*12)}
      }
      return {tank:point(tank),target:point(target)}
    })
    await p.waitForFunction(id=>battleView().world.drawn.some(e=>e.id===id),actors.target.id)
    const {tank,target}=actors
    const tap=({x,y})=>touch?p.touchscreen.tap(x,y):p.mouse.click(x,y)
    await tap(tank)
    assert.deepEqual(await p.evaluate(()=>[...battleView().selected]),[tank.id])
    if(touch)await tap(target)
    else{
      await p.mouse.move(tank.x+2,tank.y)
      assert.equal(await p.locator('#view').getAttribute('data-cursor'),'friend')
      await p.mouse.move(target.x,target.y)
      assert.equal(await p.locator('#view').getAttribute('data-cursor'),'attack')
      assert.match(await p.locator('#view').evaluate(el=>el.style.cursor),/image\/svg/)
    }
    const contact=p.locator('#contact')
    await contact.waitFor({state:'visible',timeout:1200})
    assert.match(await contact.textContent(),/^攻击/)
    const label=await contact.boundingBox()
    near(label.x+label.width/2,target.x,'crosshair centre')
    near(label.y,target.y-(touch?73:50),'crosshair height')
    if(width!==568)await shot('target')
    if(!touch)await p.mouse.click(target.x,target.y,{button:'right'})
    assert.deepEqual(await p.evaluate(()=>sent.map(c=>[c.kind,c.ids,c.target])),[['attack',[tank.id],target.id]])
    if(touch)await contact.waitFor({state:'hidden',timeout:2000})
    const bay=await p.evaluate(async()=>{
      const b=battleView(),w=b.world,{spawn,step}=await import('./sim.js'),{project}=await import('./world.js')
      const hq=b.mine.find(e=>e.type==='hq')
      const d=spawn(b.g,0,'depot',hq.x+5,hq.y)
      b.choose([])
      step(b.g,.05)
      w.cam=project(d)
      const radius=b.def('depot').repairRadius
      w.zoom=Math.min(w.w/(radius*126),w.h/(radius*92))
      const show=w.repairZone.bind(w)
      w.repairZone=(e,range,off)=>{
        window.depotRange={id:e.id,range,off:!!off}
        return show(e,range,off)
      }
      const r=w.canvas.getBoundingClientRect(),pos=w.to(d)
      return {x:r.left+pos.x,y:r.top+pos.y-w.zoom*17,id:d.id,radius}
    })
    await p.waitForFunction(id=>battleView().world.drawn.some(e=>e.id===id),bay.id)
    await tap(bay)
    await p.waitForFunction(()=>!!window.depotRange)
    assert.deepEqual(await p.evaluate(()=>window.depotRange),{id:bay.id,range:bay.radius,off:false})
    if(width===1024||width===1366)await shot('repair')
    // Client may send several refunds before receiving a new LAN snapshot.
    const pending=await p.evaluate(async()=>{
      const b=battleView(),{command}=await import('./sim.js')
      b.me.money=5400
      for(let i=0;i<4;i++)command(b.g,0,{kind:'build',type:i===2?'barracks':'power'})
      const ids=b.me.buildQueue.filter(v=>v.type==='power').map(v=>v.id).reverse()
      b.hud()
      const out=[]
      b.send=cmd=>out.push(cmd.itemId)
      const cross=document.querySelector('[data-item=power]')
      for(let n=0;n<4;n++)cross.click()
      b.send=null
      return {ids,out,hidden:cross.hidden}
    })
    assert.equal(pending.ids.length,3)
    assert.deepEqual(pending.out,pending.ids)
    assert.ok(pending.hidden)
    if(!soviet){
      const verify=await p.evaluate(async()=>{
        const b=battleView(),{stopRadio}=await import('./audio.js')
        const radio=document.getElementById('radio'),pilot=b.mine.find(u=>u.type==='tank')
        const old=AudioBufferSourceNode.prototype.start,clips=[]
        AudioBufferSourceNode.prototype.start=function(...args){
          if(args.length===3&&this.buffer.duration>5)clips.push(args[1])
          return old.apply(this,args)
        }
        try{
          const log=[]
          for(const action of ['select','move','attack']){
            stopRadio()
            if(action==='select')b.choose([pilot])
            else if(action==='move')b.order({x:pilot.x,y:pilot.y+2})
            else b.order({},b.g.entities.find(e=>e.id===window.testEnemy))
            for(let i=0;i<30&&clips.length<log.length+1;i++)await new Promise(r=>setTimeout(r,25))
            log.push([radio.dataset.action,radio.querySelector('span').textContent])
          }
          return {log,clips}
        }finally{stopRadio();AudioBufferSourceNode.prototype.start=old}
      })
      assert.deepEqual(verify.log.map(p=>p[0]),['select','move','attack'])
      assert.equal(new Set(verify.clips).size,3,JSON.stringify(verify))
    }
    assert.deepEqual(errors,[])
    console.log('PASS',engine.name(),width,height,'inset',inset,'auto',auto,'alpha',style.alpha.toFixed(3),'super',enabled)
  }catch(e){
    console.error('FAIL',width,height,errors)
    await shot('failed')
    throw e
  }finally{await p.close()}
}
;(async()=>{
  if(out)await fs.mkdir(out,{recursive:true})
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  let browser
  try{
    browser=await engine.launch({headless:true,channel:process.env.CHANNEL||undefined})
    const url='http://127.0.0.1:'+server.address().port+'/'
    const cases=[
      {width:1366,height:768,touch:false,inset:0,enabled:false},
      {width:874,height:402,touch:true,inset:44,enabled:true,standalone:true},
      {width:1024,height:768,touch:true,inset:32,enabled:false,soviet:true,standalone:true},
      {width:568,height:320,touch:true,inset:24,enabled:true,soviet:true}
    ]
    for(const row of cases)await inspect(browser,url,row)
  }finally{await browser?.close();server.closeAllConnections();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
