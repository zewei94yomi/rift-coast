import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {createLanServer} from '../server.js'
import {LanClient} from '../public/net.js'

async function until(check, message) {
  const limit=Date.now()+4000
  while (!check()) {
    if (Date.now()>limit) assert.fail(message)
    await sleep(10)
  }
}

// Keep the browser's real transport, including tokens, room stream ordering,
// heartbeat, session restore, validation and authority over simulation updates.
async function fixture(t,{manual=false,reconnectMs}={}) {
  let tick
  if (manual) {
    const native=globalThis.setInterval
    t.mock.method(globalThis,'setInterval',(fn,ms,...rest)=>{
      if (ms!==50) return native(fn,ms,...rest)
      tick=fn
      return {unref(){}}
    })
  }
  const server=createLanServer({reconnectMs})
  if (manual) globalThis.setInterval.mock.restore()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  const clients=[]
  function seat(storage) {
    const c=new LanClient({base,storage,onState:g=>c.game=g,onStatus:m=>c.status=m})
    clients.push(c)
    return c
  }
  async function advance(seconds) {
    const target=clients.find(c=>c.info)?.game.time+seconds-.001
    for (let i=0;i<Math.round(seconds*20);i++) {
      tick()
      if (i%6===5) await new Promise(resolve=>setImmediate(resolve))
    }
    await until(()=>clients.every(c=>!c.info || c.game?.time>=target),'局域网时钟不同步')
  }
  t.after(async()=>{
    await Promise.all(clients.map(c=>c.leave()))
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  const host=seat()
  const {code}=await host.create({mode:'custom'})
  return {seat,host,code,advance}
}

test('four LAN commanders can mix factions and teams, start with fleets and mark the map privately',async t=>{
  const {host,seat,code,advance}=await fixture(t,{manual:true})
  const a=seat(), b=seat(), c=seat(), extra=seat()
  assert.equal(host.info.mode,'custom')
  assert.deepEqual(host.info.slots,['human','open','open','open'])
  assert.equal(host.info.canStart,false)
  await host.configure({seed:5,fleetStart:true})
  await a.join(code)
  await b.join(code)
  await c.join(code)
  await until(()=>host.info.connected.every(Boolean),'四位玩家未齐')
  assert.equal(host.info.seed,8)
  assert.equal(host.info.fleetStart,true)
  await assert.rejects(extra.join(code),/已满/)
  await assert.rejects(host.configure({seed:7}),/战场/)
  await assert.rejects(host.start(6),/战场/)
  await assert.rejects(host.configure({preset:'duo',faction:'soviet'}),/空席/)
  await assert.rejects(host.configure({seat:1,bot:'easy'}),/已有玩家/)
  await assert.rejects(host.configure({seat:1,faction:'allies'}),/本人/)
  await assert.rejects(a.start(),/房主/)
  for (const message of [{seed:9},{seat:0,team:3},{bot:'easy'},{preset:'pairs'},{fleetStart:false},{lobby:true}]) {
    await assert.rejects(a.configure(message),/房主/)
  }
  for (const message of [{team:-1},{team:4},{team:'1'},{bot:'medium'},{seat:null,team:2},{fleetStart:1}]) {
    await assert.rejects(host.configure(message))
  }
  await a.configure({team:2,faction:'allies'})
  await c.configure({team:2,faction:'allies'})
  await b.configure({team:3,faction:'soviet'})
  await host.configure({team:3,seed:9})
  assert.deepEqual(host.info.teams,[3,2,3,2])
  assert.deepEqual(host.info.factions,['allies','allies','soviet','allies'])
  await host.start()
  const group=[host,a,b,c]
  await until(()=>group.every(p=>p.game),'四方未收到快照')
  for (const [i,p] of group.entries()) {
    const g=p.game, teammate=(i+2)%4, rival=(i+1)%4
    assert.equal(p.info.owner,i)
    assert.deepEqual(g.seats,[0,1,2,3])
    assert.deepEqual(g.teams,[3,2,3,2])
    assert.equal(g.size,120)
    assert.equal(g.fleetStart,true)
    assert.equal(g.players[i].money,6000)
    assert.ok(g.players[teammate].power>0)
    assert.equal(g.players[teammate].money,undefined)
    assert.deepEqual(g.players[rival],{})
    assert.ok(g.entities.every(e=>e.owner===i || e.owner===teammate))
    for (const type of ['shipyard','transport','carrier','submarine','destroyer']) {
      assert.equal(g.entities.filter(e=>e.type===type).length,2)
    }
    const friendly=g.entities.find(e=>e.owner===teammate && e.type==='transport')
    assert.equal(friendly.cargoIds,undefined)
    assert.equal(await p.send({kind:'stop',ids:[friendly.id]}),false)
    assert.equal(await p.send({kind:'build',type:'barracks'}),true)
  }
  await assert.rejects(host.configure({lobby:true}),/进行/)
  await assert.rejects(b.configure({team:1}),/开局/)
  assert.equal(await c.send({kind:'ping',x:120,y:80}),false)
  assert.equal(await c.send({kind:'ping',x:10,y:null}),false)
  assert.equal(await c.send({kind:'ping',x:11,y:30,owner:0,time:-100}),true)
  assert.equal(await c.send({kind:'ping',x:12,y:31,owner:0,time:-100}),true)
  assert.equal(await a.send({kind:'ping',x:90,y:111}),true)
  await advance(.2)
  assert.deepEqual(a.game.pings,[{owner:3,x:12,y:31,time:0},{owner:1,x:90,y:111,time:0}])
  assert.deepEqual(c.game.pings,a.game.pings)
  assert.deepEqual(host.game.pings,[])
  assert.deepEqual(b.game.pings,[])
  for (const [i,p] of group.entries()) assert.ok(p.game.players[i].buildQueue[0].progress>0)
  await advance(6)
  assert.deepEqual(c.game.pings,[])
  assert.equal(await a.send({kind:'surrender'}),true)
  await until(()=>host.game.eliminated[1],'未收到单席退出状态')
  assert.equal(host.game.winner,null)
  assert.equal(await a.send({kind:'ping',x:12,y:34}),false)
  assert.equal(await c.send({kind:'surrender'}),true)
  await until(()=>group.every(p=>p.game.winner===3),'未判定D队取胜')
  await host.start()
  await until(()=>group.every(p=>p.info.round===2 && p.game.winner===null),'四人重赛未同步')
  assert.ok(group.every(p=>p.game.fleetStart && p.game.eliminated.every(v=>!v)))
})

test('two human allies versus two computers with independent difficulties, factions and fleet start',async t=>{
  const {host,seat,code,advance}=await fixture(t,{manual:true})
  const guest=seat()
  await host.configure({preset:'duo',fleetStart:true,seed:10})
  assert.deepEqual(host.info.slots,['human','open','bot','bot'])
  assert.deepEqual(host.info.teams,[0,0,1,1])
  assert.deepEqual(host.info.bots,[null,null,'easy','easy'])
  assert.equal(host.info.canStart,false)
  await assert.rejects(host.start(),/第二位玩家/)
  await host.configure({seat:2,bot:'hard',faction:'soviet'})
  await host.configure({seat:3,faction:'allies'})
  await guest.join(code)
  await guest.configure({faction:'allies'})
  await assert.rejects(guest.configure({seat:3,bot:null}),/房主/)
  await host.start()
  await until(()=>host.game && guest.game,'两名玩家和两名电脑未开战')
  assert.equal(host.info.paused,false)
  assert.deepEqual(guest.game.bots,[null,null,'hard','easy'])
  assert.deepEqual(guest.game.factions,['allies','allies','soviet','allies'])
  assert.equal(guest.game.entities.filter(e=>e.type==='carrier').length,2)
  await advance(1)
  assert.equal(await host.send({kind:'surrender'}),true)
  await until(()=>guest.game.eliminated[0],'房主投降未同步')
  assert.equal(guest.game.winner,null)
  assert.equal(await guest.send({kind:'surrender'}),true)
  await until(()=>host.game.winner===1,'两人都投降后未判定电脑胜利')
  await host.configure({lobby:true})
  await until(()=>guest.info.phase==='lobby','访客未返回作战室')
  assert.equal(guest.info.fleetStart,true)
  assert.equal(guest.info.seed,10)
  await host.configure({ai:'normal'})
  assert.deepEqual(host.info.bots,[null,null,'normal','normal'])
  await host.configure({seat:2,bot:null})
  await host.configure({seat:3,bot:null})
  assert.equal(host.info.canStart,false)
  await assert.rejects(host.start(),/不同队伍/)
  await host.configure({preset:'ffa',seed:3})
  assert.deepEqual(host.info.teams,[0,1,2,3])
  assert.equal(host.info.fleetStart,false)
  await assert.rejects(host.configure({fleetStart:true}),/大型海战/)
  await host.configure({preset:'pairs',seed:5})
  assert.deepEqual(host.info.teams,[0,0,1,1])
  await host.configure({seat:3,bot:'easy'})
  assert.equal(host.info.seed,8)
})

test('sparse seats survive host departure, continued play, rematch and a replacement host',async t=>{
  const {host,seat,code}=await fixture(t)
  const second=seat(), third=seat()
  await host.configure({seat:3,bot:'easy',team:2,fleetStart:true})
  await second.join(code)
  await host.start()
  await until(()=>second.game?.time>0,'未开战')
  assert.deepEqual(second.game.seats,[0,1,3])
  assert.deepEqual(second.info.owners,[0,1,null,2])
  await host.leave()
  await until(()=>second.info.host===1 && second.game.eliminated[0],'房主未移交')
  assert.equal(second.info.owner,1)
  assert.equal(second.game.winner,null)
  const stamp=second.game.time
  await until(()=>second.game.time>stamp,'房主离开后对局应继续')
  assert.equal(await second.send({kind:'surrender'}),true)
  await until(()=>second.game.winner===2,'机器人未获胜')
  await second.start()
  await until(()=>second.info.round===2 && second.game.winner===null,'新房主无法重赛')
  assert.deepEqual(second.game.seats,[1,3])
  assert.equal(second.info.owner,0)
  assert.deepEqual(second.game.teams,[1,2])
  assert.deepEqual(second.game.bots,[null,'easy'])
  assert.equal(await second.send({kind:'surrender'}),true)
  await until(()=>second.game.winner===2,'重赛未结算')
  await second.configure({lobby:true})
  await third.join(code)
  assert.equal(third.info.player,0)
  assert.equal(third.info.host,1)
  await assert.rejects(third.start(),/房主/)
  await second.leave()
  await until(()=>third.info.host===0,'新房主移交失败')
  await third.configure({seed:5})
  await third.start()
  await until(()=>third.game?.time>0,'房主与一台电脑未开局')
  assert.equal(third.game.fleetStart,true)
  assert.deepEqual(third.game.seats,[0,3])
})

test('a four-human room waits only for connected combatants and survives reconnect timeout',async t=>{
  const {host,seat,code}=await fixture(t,{reconnectMs:170})
  const a=seat(), b=seat(), c=seat()
  for (const p of [a,b,c]) await p.join(code)
  await host.configure({preset:'pairs'})
  await host.start()
  await until(()=>c.game?.time>0,'第四人未连入')
  c.stream.abort()
  await until(()=>host.info.paused,'断线后未暂停')
  const before=host.game.time
  await sleep(70)
  assert.equal(host.game.time,before)
  await until(()=>!host.info.paused && host.game.eliminated[3],'掉线超时后仍在等待')
  assert.equal(host.game.winner,null)
  await until(()=>host.game.time>before,'掉线超时后仍在暂停')
  assert.equal(await b.send({kind:'surrender'}),true)
  await until(()=>host.game.winner===0 && a.game.winner===0,'未结算掉线后的队伍胜负')
})

test('fourth player reattaches to the same seat with production queues intact',async t=>{
  const {host,seat,code}=await fixture(t)
  const stored=new Map()
  const storage={setItem:(k,v)=>stored.set(k,v),getItem:k=>stored.get(k),removeItem:k=>stored.delete(k)}
  const a=seat(), b=seat(), c=seat(storage)
  for (const p of [a,b,c]) await p.join(code)
  await host.start()
  await until(()=>c.game?.time>0,'第四人未连入')
  await c.send({kind:'build',type:'power'})
  c.stream.abort()
  await until(()=>host.info.paused,'未冻结对局')
  const replacement=seat(storage)
  assert.equal(await replacement.resume(),true)
  await until(()=>replacement.game?.players[3].buildQueue[0]?.progress>0,'恢复后队列丢失')
  assert.equal(replacement.info.owner,3)
  assert.equal(replacement.info.player,3)
  assert.deepEqual(replacement.game.seats,[0,1,2,3])
  assert.deepEqual(replacement.game.players[0],{})
})

test('LAN hides both ends of a shot at an undetected submarine in visible water',async t=>{
  const {host,seat,code,advance}=await fixture(t,{manual:true})
  await host.configure({seed:5,fleetStart:true})
  const guest=seat()
  await guest.join(code)
  await host.start()
  await until(()=>host.game&&guest.game,'舰队开局')
  const carrier=host.game.entities.find(e=>e.type==='carrier')
  const gun=guest.game.entities.find(e=>e.type==='destroyer')
  const sub=guest.game.entities.find(e=>e.type==='submarine')
  // Halt inside visual range of both ships, well beyond sonar range.
  assert.equal(await host.send({kind:'move',ids:[carrier.id],x:57.5,y:38.5}),true)
  await advance(19.4)
  await until(()=>host.game.time>=29&&guest.game.time>=29,'航母未到达')
  assert.ok(host.game.entities.some(e=>e.id===gun.id))
  assert.ok(!host.game.entities.some(e=>e.id===sub.id))
  assert.equal(await guest.send({kind:'forceAttack',ids:[gun.id],target:sub.id}),true)
  await advance(.2)
  assert.ok(guest.game.events.some(e=>e.kind==='loss'&&e.source===sub.id))
  assert.ok(!host.game.events.some(e=>e.type==='submarine'||e.targetType==='submarine'||
    e.x===sub.x&&e.y===sub.y||e.tx===sub.x&&e.ty===sub.y))
})
