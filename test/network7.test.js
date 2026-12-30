import assert from 'node:assert/strict'
import test from 'node:test'
import {once} from 'node:events'
import {setImmediate as flush,setTimeout as sleep} from 'node:timers/promises'
import {createLanServer} from '../server.js'
import {LanClient} from '../public/net.js'
import {canPlace,canSupport,DEFS} from '../public/sim.js'
import {bridgeSpans} from '../public/demolition.js'
import {COUNTRIES,validCountry} from '../public/countries.js'

async function until(done) {
  const deadline=Date.now()+5000
  while(!done()) {
    if(Date.now()>deadline)assert.fail('LAN snapshots timed out')
    await sleep(10)
  }
}

async function room(t,options={}) {
  // Keep the real HTTP stream, advance only the game timer manually.
  let tick
  const native=globalThis.setInterval
  const timer=t.mock.method(globalThis,'setInterval',(fn,ms,...args)=>{
    if(ms!==50)return native(fn,ms,...args)
    tick=fn
    return {unref(){}}
  })
  const server=createLanServer()
  timer.mock.restore()
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port
  const clients=[]
  function connect(){
    const c=new LanClient({base,onState:g=>c.game=g})
    clients.push(c)
    return c
  }
  async function advance(seconds=0){
    const active=clients.filter(c=>c.session)
    const target=(active[0].game?.time||0)+seconds-.001
    for(let i=0;i<Math.round(seconds*20);i++) {
      tick()
      if(i%6===5)await flush()
    }
    await until(()=>active.every(c=>c.game?.time>=target))
  }
  t.after(async()=>{
    await Promise.all(clients.map(c=>c.leave()))
    const closed=once(server,'close')
    server.close()
    server.closeAllConnections()
    await closed
  })
  const host=connect(), {code}=await host.create({mode:'custom',...options})
  async function join(){const p=connect();await p.join(code);return p}
  return {host,join,advance}
}

test('LAN country choices belong to the commander or the bot host and mixed edits are atomic',async t=>{
  const {host,join,advance}=await room(t,{faction:'soviet',country:'iraq'})
  const guest=await join()
  await guest.configure({faction:'allies',country:'france'})
  await host.configure({seat:3,bot:'normal',faction:'allies',country:'uk'})
  await until(()=>guest.info.countries[3]==='uk')
  assert.deepEqual(guest.info.countries,['iraq','france','france','uk'])
  await assert.rejects(host.configure({seat:1,country:'usa'}),/本人/)
  await assert.rejects(guest.configure({seat:3,country:'usa'}),/房主/)
  await assert.rejects(host.configure({seat:2,country:'uk'}),/添加电脑/)
  for(const country of ['france','missing','constructor',null,['iraq'],{},1]){
    await assert.rejects(host.configure({seed:13,preset:'1v8',country}),/国家/)
  }
  await assert.rejects(host.configure({seat:3,bot:'hard',faction:'soviet',country:'korea'}),/国家/)
  await host.configure({team:2})
  assert.equal(host.info.seed,8)
  assert.equal(host.info.bots[3],'normal')
  assert.equal(host.info.countries[3],'uk')
  assert.equal(host.info.factions[3],'allies')
  await host.configure({seat:3,faction:'soviet'})
  assert.ok(validCountry(host.info.countries[3],'soviet'))
  await host.configure({seat:3,country:'libya'})
  await guest.configure({country:'korea'})
  await host.start()
  await advance(.2)
  assert.deepEqual(host.game.seats,[0,1,3])
  assert.deepEqual(host.game.countries,['iraq','korea','libya'])
  assert.deepEqual(guest.game.countries,host.game.countries)
  // A country in an order cannot override the nation locked at launch.
  await assert.rejects(guest.request('order',{...guest.session,round:guest.info.round,
    cmd:{kind:'paradrop',x:20,y:60,country:'usa',owner:0}}),/美国/)
  await assert.rejects(host.configure({seat:3,country:'ussr'}),/开局/)
  await assert.rejects(guest.configure({country:'usa'}),/开局/)
})

test('the server rolls random human and bot countries once, then rerolls at rematch',async t=>{
  const {host,join,advance}=await room(t,{country:'random'})
  const guest=await join()
  await guest.configure({country:'random'})
  await host.configure({seat:3,bot:'easy',country:'random'})
  await host.configure({seat:3,faction:'allies'})
  await host.configure({seat:3,team:1})
  await assert.rejects(guest.configure({seat:3,country:'random'}),/房主/)
  await assert.rejects(host.configure({seat:1,country:'random'}),/本人/)
  await assert.rejects(guest.configure({country:'random:allies'}),/国家/)
  const picks=['random','random','france','random']
  assert.deepEqual(host.info.countries,picks)
  let draw=.9999
  t.mock.method(Math,'random',()=>draw)
  await host.start()
  await advance(.2)
  draw=0
  await advance(.2)
  assert.deepEqual(host.game.countries,['germany','cuba','germany'])
  assert.deepEqual(guest.game.countries,host.game.countries)
  assert.deepEqual(host.info.countries,picks)
  await assert.rejects(host.configure({country:'random'}),/开局/)
  const train=(client,type)=>client.request('order',{...client.session,round:client.info.round,cmd:{kind:'train',type}})
  await assert.rejects(train(host,'tankHunter'),/需要/)
  await assert.rejects(train(host,'para'),/美国专属/)
  await assert.rejects(train(guest,'saboteur'),/需要/)
  await assert.rejects(train(guest,'radTrooper'),/伊拉克专属/)
  await host.send({kind:'surrender'})
  await until(()=>guest.info.phase==='ended')
  await host.start()
  await until(()=>guest.info.round===2&&guest.game?.winner===null&&host.game?.winner===null)
  assert.deepEqual(guest.game.countries,['usa','ussr','usa'])
  assert.deepEqual(host.game.countries,guest.game.countries)
  await assert.rejects(train(host,'tankHunter'),/德国专属/)
  await host.send({kind:'surrender'})
  await until(()=>guest.info.phase==='ended')
  await host.configure({lobby:true})
  assert.deepEqual(host.info.countries,picks)
})

test('LAN randomize-all shortcut only updates computer countries and preserves team presets',async t=>{
  const {host,join}=await room(t,{country:'germany'})
  await assert.rejects(host.configure({preset:'randomBots'}),/添加电脑/)
  const guest=await join()
  await guest.configure({country:'cuba'})
  await host.configure({seed:12,preset:'4v4'})
  await host.configure({seat:5,bot:'hard'})
  await assert.rejects(guest.configure({preset:'randomBots'}),/房主/)
  const {seed,teams,bots,factions,countries,formation}=host.info
  await host.configure({preset:'randomBots'})
  await until(()=>guest.info.countries[5]==='random')
  assert.deepEqual(guest.info.countries,countries.map((id,i)=>bots[i]?'random':id))
  for(const [key,value] of Object.entries({seed,teams,bots,factions,formation})){
    assert.deepEqual(guest.info[key],value)
  }
  const third=await join()
  assert.equal(third.info.player,2)
  assert.equal(third.info.countries[2],'random')
})

test('co-op assigns a random CPU from the opposing faction with separate random player picks',async t=>{
  const {host,join,advance}=await room(t,{mode:'coop',country:'random',faction:'soviet',cpuCountry:'random'})
  const guest=await join()
  await guest.configure({country:'random',faction:'allies'})
  await assert.rejects(guest.configure({cpuCountry:'random'}),/房主/)
  await host.start()
  await advance(.2)
  assert.equal(guest.info.cpuCountry,'random')
  assert.deepEqual(host.game.factions,['soviet','allies','allies'])
  assert.ok(host.game.countries.every((id,i)=>validCountry(id,host.game.factions[i])))
  assert.deepEqual(guest.game.countries,host.game.countries)
})

test('preset bot countries survive human takeover and lobby resizing',async t=>{
  const {host,join,advance}=await room(t)
  await host.configure({preset:'1v8'})
  assert.equal(new Set(host.info.countries).size,Object.keys(COUNTRIES).length)
  await host.configure({seat:1,country:'iraq'})
  await host.configure({seat:2,country:'korea'})
  const guest=await join()
  assert.equal(guest.info.countries[guest.info.player],'iraq')
  await guest.configure({country:'libya'})
  await host.configure({preset:'2v2'})
  await host.configure({seed:8})
  assert.equal(host.info.countries.length,4)
  assert.deepEqual(host.info.countries.slice(0,3),['usa','libya','korea'])
  await host.start(13)
  await advance(.2)
  assert.equal(host.info.countries.length,9)
  assert.deepEqual(host.game.countries,host.info.countries.slice(0,4))
  assert.deepEqual(guest.game.countries,host.game.countries)
})

test('inherited host can switch to co-op and configure a national opponent between rounds',async t=>{
  const {host,join,advance}=await room(t)
  const next=await join()
  await next.configure({country:'iraq'})
  await host.leave()
  await until(()=>next.info.host===1)
  await next.configure({mode:'coop'})
  assert.equal(next.info.cpuCountry,'usa')
  const friend=await join()
  await friend.configure({country:'korea'})
  await next.start()
  await advance(.2)
  assert.deepEqual(friend.game.countries,['korea','usa','iraq'])
  await friend.send({kind:'surrender'})
  await until(()=>next.info.phase==='ended')
  await next.configure({lobby:true})
  await next.configure({cpuCountry:'libya'})
  await friend.configure({country:'france'})
  await next.start()
  await until(()=>friend.game.countries[0]==='france')
  assert.deepEqual(friend.game.countries,['france','libya','iraq'])
})

test('co-op CPU country is host controlled and maps to the middle army',async t=>{
  const {host,join,advance}=await room(t,{mode:'coop',country:'uk'})
  const guest=await join()
  await guest.configure({country:'iraq'})
  await assert.rejects(guest.configure({cpuCountry:'libya'}),/房主/)
  await assert.rejects(host.configure({cpuCountry:'constructor'}),/国家/)
  await host.configure({cpuCountry:'france'})
  await host.start()
  await advance(.2)
  assert.deepEqual(guest.game.countries,['uk','france','iraq'])
  assert.deepEqual(guest.game.factions,['allies','allies','soviet'])
  assert.equal(guest.info.owner,2)
  assert.equal(guest.info.cpuCountry,'france')
})

for(const preset of ['2v2','3v3','4v4','1v3','1v8'])test('LAN land quick start '+preset+' auto-fills AI and retains the chosen sides',async t=>{
  const {host,advance}=await room(t)
  const [a,b]=preset.split('v').map(Number)
  await host.configure({fleetStart:true})
  await host.configure({preset,ai:'normal',faction:'soviet'})
  assert.equal(host.info.seed,11)
  assert.equal(host.info.fleetStart,false)
  assert.equal(host.info.slots.length,9)
  assert.equal(host.info.slots.filter(s=>s==='bot').length,a+b-1)
  await assert.rejects(host.configure({fleetStart:true}),/海战/)
  if(a+b>4)await assert.rejects(host.configure({seed:10}),/席位/)
  await host.start()
  await advance(.2)
  const g=host.game
  assert.deepEqual(g.teams,[...Array(a).fill(0),...Array(b).fill(1)])
  assert.deepEqual(g.bots,[null,...Array(a+b-1).fill('normal')])
  assert.equal(g.factions[0],'soviet')
  assert.equal(g.size,160)
  assert.equal(new Set(g.corners).size,a+b)
  assert.equal(g.entities.filter(e=>e.type==='hq').length,a)
  assert.ok(!g.entities.some(e=>DEFS[e.type].naval||e.type==='shipyard'))
  assert.equal(await host.send({kind:'build',type:'shipyard'}),false)
})

test('human joins replace preset allies first, then opponents without adding another player',async t=>{
  const {host,join,advance}=await room(t)
  await host.configure({preset:'3v3',seed:12})
  const crew=[host]
  for(let i=1;i<6;i++)crew.push(await join())
  await until(()=>host.info.slots.filter(s=>s==='human').length===6)
  await assert.rejects(join(),/已满/)
  await assert.rejects(host.configure({preset:'2v2'}),/真人/)
  assert.deepEqual(host.info.teams.slice(0,6),[0,0,0,1,1,1])
  assert.equal(host.info.bots.filter(Boolean).length,0)
  await host.start()
  await advance(.2)
  assert.ok(crew.every((p,i)=>p.info.owner===i && p.game.players.length===6))
  assert.equal(crew[5].game.seed,12)
})

test('nine LAN commanders can choose teams A–I, transfer host, rematch and return to smaller maps',async t=>{
  const {host,join,advance}=await room(t)
  await host.configure({seed:13,preset:'ffa'})
  const crew=[host]
  for(let i=1;i<9;i++)crew.push(await join())
  await until(()=>host.info.connected.every(Boolean))
  await assert.rejects(join(),/已满/)
  assert.deepEqual(host.info.teams,[0,1,2,3,4,5,6,7,8])
  await assert.rejects(host.configure({team:9}),/队伍/)
  await assert.rejects(host.start(8),/战场/)
  await assert.rejects(crew[8].configure({preset:'1v8'}),/房主/)
  await host.configure({preset:'1v8'})
  await crew[8].configure({team:8,faction:'soviet',country:'libya'})
  await host.start()
  await advance(.2)
  assert.equal(crew[8].game.teams[8],8)
  assert.equal(crew[8].game.factions[8],'soviet')
  assert.equal(crew[8].game.countries[8],'libya')
  assert.equal(crew[8].game.players[8].money,6000)
  assert.deepEqual(crew[8].game.players[1],{})
  await host.leave()
  await until(()=>crew[8].info.host===1 && crew[8].game.eliminated[0])
  assert.equal(crew[8].game.winner,null)
  await crew[8].send({kind:'surrender'})
  await until(()=>crew[1].game.winner===1)
  await crew[1].start()
  await until(()=>crew[8].game.winner===null && crew[8].info.round===2)
  assert.equal(crew[8].info.owner,7)
  assert.equal(crew[8].game.countries[7],'libya')
  assert.deepEqual(crew[8].game.seats,[1,2,3,4,5,6,7,8])
  await crew[8].send({kind:'surrender'})
  await until(()=>crew[1].game.winner===1)
  await crew[1].configure({lobby:true})
  await Promise.all(crew.slice(3).map(c=>c.leave()))
  await crew[1].configure({seed:9,preset:'ffa',fleetStart:true})
  assert.equal(crew[1].info.slots.length,4)
  assert.equal(crew[1].info.fleetStart,true)
})

test('LAN construction and defense advance together; engineer and demolition orders sync bridge state',async t=>{
  const {host,join,advance}=await room(t)
  const guest=await join()
  await host.start(1)
  await advance()
  const own=type=>host.game.entities.find(e=>e.type===type&&e.owner===0)
  const send=async cmd=>assert.equal(await host.send(cmd),true,JSON.stringify(cmd))
  await send({kind:'build',type:'barracks'})
  await send({kind:'build',type:'wall'})
  await send({kind:'build',type:'wall'})
  await send({kind:'cancel',queue:'defense',index:1})
  await advance(.4)
  const p=host.game.players[0]
  assert.ok(p.buildQueue[0].progress>0&&p.defenseQueue[0].progress>0)
  assert.equal(p.defenseQueue.length,1)
  await advance(8)
  assert.equal(await host.send({kind:'place',queue:'unit',x:20,y:59}),false)
  await send({kind:'place',queue:'defense',x:21.5,y:58.5})
  await send({kind:'place',queue:'build',x:20,y:59})
  await send({kind:'train',type:'engineer'})
  await advance(6)
  assert.ok(own('wall')&&own('barracks')&&own('engineer'))
  const span=bridgeSpans(1).find(s=>s.cx<36)||bridgeSpans(1)[0]
  const point={x:span.tiles[0]%host.game.size+.5,y:Math.floor(span.tiles[0]/host.game.size)+.5}
  const ids=[own('tank').id]
  assert.equal(await host.send({kind:'demolish',ids,x:200,y:38}),false)
  await send({kind:'demolish',ids,...point})
  await advance(30)
  assert.equal(host.game.landmarks[span.key],0)
  assert.deepEqual(guest.game.landmarks,host.game.landmarks)
  await send({kind:'engineer',ids:[own('engineer').id],...point})
  await advance(30)
  assert.equal(own('engineer'),undefined)
  assert.deepEqual(guest.game.landmarks,{})
  assert.equal(guest.game.landVersion,2)
})

test('LAN radiation fields hide source IDs, simulation timers and out-of-sight areas',async t=>{
  const {host,join,advance}=await room(t)
  await host.configure({faction:'soviet',country:'iraq'})
  const guest=await join()
  await host.start(4)
  await advance()
  const send=async cmd=>assert.equal(await host.send(cmd),true,JSON.stringify(cmd))
  const own=type=>host.game.entities.find(e=>e.type===type&&e.owner===0)
  for(const [type,x,y] of [['barracks',20,59],['factory',16.5,62.5],['radar',21,55]]){
    await send({kind:'build',type})
    await advance(17)
    assert.ok(canPlace(host.game,0,type,x,y))
    await send({kind:'place',x,y})
  }
  // All production prerequisites for Libya's car are met. A forged order
  // cannot change the country recorded by the server at launch.
  assert.equal(await host.send({kind:'train',type:'blastCar',country:'libya'}),false)
  await send({kind:'train',type:'radTrooper'})
  await advance(10)
  await send({kind:'forceAttack',ids:[own('radTrooper').id],target:own('barracks').id})
  await advance(.5)
  assert.deepEqual(Object.keys(host.game.radiation[0]).sort(),['owner','radius','until','x','y'])
  assert.deepEqual(guest.game.radiation,[])
})

test('LAN engineer restores a damaged building and a paid airborne team arrives after its public warning',async t=>{
  const {host,join,advance}=await room(t)
  await host.configure({country:'usa'})
  const guest=await join()
  await host.start(4)
  await advance()
  const send=async cmd=>assert.equal(await host.send(cmd),true,JSON.stringify(cmd))
  const own=type=>host.game.entities.find(e=>e.type===type&&e.owner===0)
  const build=async (type,x,y)=>{
    await send({kind:'build',type})
    await advance(DEFS[type].time+1)
    if (!x) {
      search:for(let j=53.5;j<65;j++)for(let i=8.5;i<23;i++){
        if(canPlace(host.game,0,type,i,j)){x=i;y=j;break search}
      }
    }
    await send({kind:'place',queue:'build',x,y})
  }
  await build('barracks',20,59)
  await send({kind:'train',type:'engineer'})
  await build('factory',16.5,62.5)
  const ids=[own('tank').id]
  await send({kind:'forceAttack',ids,target:own('hq').id})
  await advance(.3)
  await send({kind:'stop',ids})
  assert.ok(own('hq').hp<DEFS.hq.hp)
  await send({kind:'engineer',ids:[own('engineer').id],target:own('hq').id})
  await build('power',8,60)
  assert.equal(own('hq').hp,DEFS.hq.hp)
  assert.equal(own('engineer'),undefined)
  await build('radar',21,55)
  const call={kind:'paradrop',x:18,y:56}
  assert.equal(await host.send(call),false)
  await build('airfield')
  await advance(.2)
  for(const type of ['falcon','sharpshooter','siegeGun'])
    assert.equal(await host.send({kind:type==='siegeGun'?'build':'train',type}),false)
  assert.match(canSupport(host.game,0,call.kind,call.x,call.y),/支援能量不足/)
  await advance(150.2-host.game.time)
  search:for(let y=50;y<62;y++)for(let x=10;x<24;x++) {
    if(canSupport(host.game,0,call.kind,x,y)===true){call.x=x;call.y=y;break search}
  }
  assert.equal(canSupport(host.game,0,call.kind,call.x,call.y),true)
  await send(call)
  await advance(.2)
  assert.equal(guest.game.strikes[0].kind,'paradrop')
  assert.ok(!own('para'))
  await advance(4)
  assert.equal(host.game.entities.filter(e=>e.type==='para').length,5)
  assert.ok(!guest.game.entities.some(e=>e.type==='para'))
})
