// Local browser smoke test for co-op. Like browser.cjs, this launches an
// isolated server and does not connect to a live player's room.
const {once}=require('node:events')
const assert=require('node:assert/strict')
const {chromium,webkit}=require('playwright')

async function seat(browser,touch,errors) {
  const page=await browser.newPage({
    hasTouch:touch,isMobile:touch,
    viewport:touch?{width:844,height:390}:{width:1366,height:768}
  })
  page.on('pageerror',e=>errors.push(e))
  page.setDefaultTimeout(15000)
  const find=(act,value)=>'[data-act="'+act+'"]'+(value?'[data-value="'+value+'"]':'')
  const press=(act,value)=>page.locator(find(act,value)+':visible').first()[touch?'tap':'click']()
  async function select(act,value) {
    await press(act,value)
    await page.locator(find(act,value)+'.active').waitFor()
  }
  return {page,press,select}
}

async function run(){
  const {createLanServer}=await import('../server.js')
  const server=createLanServer()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const url='http://127.0.0.1:'+server.address().port
  const engine=process.env.BROWSER==='webkit'?webkit:chromium
  const errors=[]
  let browser
  try {
    browser=await engine.launch({headless:true,...(process.env.CHANNEL?{channel:process.env.CHANNEL}:{})})
    const host=await seat(browser,false,errors)
    const guest=await seat(browser,true,errors)
    await host.page.goto(url)
    await host.press('lan')
    await host.press('create')
    await host.press('preset','duo')
    const slots=(client,i,field)=>client.page.locator('[data-slot='+field+'][data-seat="'+i+'"]')
    await slots(host,2,'bot').selectOption('hard')
    await slots(host,0,'faction').selectOption('soviet')
    await host.page.locator('#warMap').selectOption('9')
    await host.page.waitForFunction(()=>document.querySelector('#warMap').value==='9')
    const invite=new URL(await host.page.locator('#invite').textContent())
    await guest.page.goto(url+invite.search)
    await guest.press('join')
    await slots(guest,1,'faction').selectOption('allies')
    await host.page.waitForFunction(()=>document.querySelector('[data-slot=faction][data-seat="1"]').value==='allies')
    assert.equal(await slots(guest,2,'bot').inputValue(),'hard')
    assert.equal(await slots(guest,3,'bot').inputValue(),'easy')
    assert.equal(await guest.page.locator('#warMap').inputValue(),'9')
    assert.equal(await guest.page.locator('[data-act=start]').count(),0)
    await host.page.locator('#roomRelay').selectOption('on')
    await guest.page.waitForFunction(()=>document.querySelector('#roomRelay')?.value==='on')
    await host.press('start')
    for(const {page,press} of [host,guest]){
      await page.waitForSelector('#catalog button')
      assert.equal(await page.locator('#faction').textContent(),page===host.page?'苏联':'盟军')
      await press('all')
      assert.match(await page.locator('#orders').textContent(),/已选择 6/)
      await press('rush')
    }
    // Real server snapshots must reflect only the guest's purchase. Verify
    // the progress also survives a page reload and reattaches to army 1.
    await guest.press('produce','barracks')
    const line='#line-build:not(.empty) b'
    await guest.page.waitForSelector(line)
    const item=await guest.page.locator(line).textContent()
    assert.match(item,/兵营/)
    assert.ok(await host.page.locator('#line-build.empty').count())
    await guest.page.reload()
    await guest.page.waitForSelector('#catalog button')
    assert.equal(await guest.page.locator('#faction').textContent(),'盟军')
    await guest.page.waitForSelector('#line-build.ready')
    assert.equal(await guest.page.locator(line).textContent(),item)
    assert.ok(await host.page.locator('#line-build.empty').count())
    await guest.press('beacon')
    await host.press('beacon')
    await guest.press('pause')
    await guest.press('exit')
    await guest.press('leave')
    // The remaining human can still issue orders after an ally withdraws.
    await host.press('tab','build')
    await host.press('produce','barracks')
    await host.page.waitForSelector(line)
    await host.press('pause');await host.press('exit');await host.press('leave')
    assert.deepEqual(errors,[])
    console.log('OK co-op · two armies, AI selection, independent queues, guest refresh, independent surrender')
  } finally {
    await browser?.close()
    server.closeAllConnections()
    server.close()
  }
}
run().catch(e=>{console.error(e);process.exitCode=1})
