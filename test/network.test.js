import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { createLanServer } from '../server.js';
import { LanClient } from '../public/net.js';
import { Survey } from '../public/vision.js';

async function until(check, detail, timeout = 4000) {
  const end = Date.now() + timeout;
  while (!check()) {
    if (Date.now() > end) assert.fail(detail);
    await sleep(15);
  }
}

// This uses real HTTP connections and the same streaming client the browser runs.
async function fixture(t, options) {
  const server = createLanServer(options);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port;
  const clients = [];
  function seat(storage) {
    const c = new LanClient({
      base, storage,
      onError: message => c.errors.push(message),
      onStatus: message => c.statuses.push(message),
      onRoom: room => c.rooms.push(room),
      onState: game => { c.game = game; c.frames.push(game); },
    });
    Object.assign(c, {errors:[], statuses:[], rooms:[], frames:[]});
    clients.push(c);
    return c;
  }
  t.after(async () => {
    await Promise.all(clients.map(c => c.leave()));
    const done = once(server, 'close');
    server.close();
    server.closeAllConnections();
    await done;
  });
  return {seat, base};
}

async function match(host, guest) {
  const {code} = await host.create();
  await guest.join(code);
  await host.start();
  await until(() => host.game?.time > 0 && guest.game?.time > 0, '开局快照未到达');
}

test('lobby seats, sharing link, host controls and guest replacement', async t => {
  const {seat, base} = await fixture(t);
  const host = seat(), guest = seat(), other = seat();
  assert.equal(await host.resume(), false);
  const room = await host.create();
  assert.match(room.code, /^[A-Z2-9]{4}$/);
  assert.deepEqual(room.connected, [true, false]);
  assert.equal(room.phase, 'lobby');
  assert.equal(room.player, 0);
  assert.equal(new URL(room.urls[0]).port, new URL(base).port);
  assert.equal(new URL(room.urls[0]).search, '?room=' + room.code);
  assert.equal('token' in room, false);
  await assert.rejects(host.start(), /双方连接/);
  await assert.rejects(guest.join('!'), /4 位/);
  await guest.join(' ' + room.code.toLowerCase() + ' ');
  assert.equal(guest.info.player, 1);
  await until(() => host.info.connected[1], '未收到加入通知');
  await assert.rejects(other.join(room.code), /已满/);
  await assert.rejects(guest.start(), /房主/);
  await guest.leave();
  await until(() => !host.info.connected[1], '客人未离开');
  await other.join(room.code);
  await host.leave();
  await until(() => !other.info, '房间未解散');
  assert.match(other.errors.at(-1), /解散/);
  await assert.rejects(guest.join(room.code), /不存在/);
});

test('server owns simulation, validates orders, hides enemy data and starts rematches', async t => {
  const {seat} = await fixture(t);
  const host = seat(), guest = seat();
  await match(host, guest);
  assert.equal(host.game.seed, guest.game.seed);
  assert.equal(host.info.round, 1);
  assert.deepEqual(guest.game.players[0], {});
  assert.deepEqual(host.game.players[1], {});
  assert.ok(host.game.entities.every(e => e.owner === 0));
  assert.ok(guest.game.entities.every(e => e.owner === 1));
  assert.equal(await guest.send({kind:'build', type:'constructor'}), false);
  const tank = host.game.entities.find(e => e.type === 'tank');
  assert.equal(await guest.send({kind:'move', ids:[tank.id], x:24, y:54}), false);
  assert.equal(await host.send({kind:'move', ids:[tank.id], x:Infinity, y:54}), false);
  assert.equal(await host.send({kind:'move', ids:[tank.id], x:24, y:54}), true);
  assert.deepEqual(await Promise.all([
    guest.send({kind:'build', type:'barracks'}),
    guest.send({kind:'build', type:'power'}),
  ]), [true, true]);
  await until(() => guest.game.players[1].buildQueue.length === 2, '生产队列未同步');
  assert.deepEqual(guest.game.players[1].buildQueue.map(job => job.type), ['barracks','power']);
  await until(() => host.game.entities.find(e => e.id === tank.id).x > tank.x, '移动命令未执行');
  assert.equal(host.game.players[0].buildQueue.length, 0);
  await assert.rejects(host.start(), /正在进行/);
  assert.equal(await guest.send({kind:'surrender'}), true);
  await until(() => host.game.winner === 0 && guest.game.winner === 0, '投降结果未同步');
  assert.equal(host.info.phase, 'ended');
  await host.start();
  await until(() => guest.info.round === 2 && guest.game.winner === null, '重赛未开始');
  await assert.rejects(guest.request('order', {...guest.session, round:1, cmd:{kind:'surrender'}}), /已结束/);
  await host.leave();
  await until(() => guest.game.winner === 1, '房主离开未结算');
});

test('connection interruption pauses the game and restores the same seat', async t => {
  const {seat} = await fixture(t);
  const host = seat(), guest = seat();
  await match(host, guest);
  const {seed} = host.game;
  guest.stream.abort();
  await until(() => !host.info.connected[1], '未提示断线');
  const previous = host.game.time;
  const count = guest.frames.length;
  await sleep(160);
  assert.equal(host.game.time, previous);
  await until(() => guest.frames.length > count, '自动重连未恢复快照');
  assert.equal(guest.game.seed, seed);
  assert.equal(guest.info.player, 1);
  assert.equal(guest.statuses.at(-1), '已重新连接');
  assert.ok(guest.frames[count].time - previous <= 0.15, '断线期间仍在模拟');
  await until(() => host.game.time > previous, '重连后仍未恢复模拟');
});

test('page reload resumes a seat, disconnected player forfeits after grace period', async t => {
  const {seat} = await fixture(t, {reconnectMs:160});
  const stored = new Map();
  const storage = {getItem:k => stored.get(k), setItem:(k,v) => stored.set(k,v), removeItem:k => stored.delete(k)};
  const host = seat(), guest = seat(storage);
  await match(host, guest);
  const refreshed = seat(storage);
  assert.equal(await refreshed.resume(), true);
  await until(() => !guest.info && refreshed.game, '未恢复页面会话');
  assert.equal(refreshed.game.seed, host.game.seed);
  assert.equal(refreshed.info.player, 1);
  const chart=new Survey(refreshed.game.size);
  chart.restore(refreshed.frames[0].exploration);
  const expected=new Survey(guest.frames[0].size);
  expected.reveal(guest.frames[0],1);
  assert.ok(expected.known.some(Boolean));
  assert.ok(expected.known.every((word,i)=>(word & ~chart.known[i])===0),'missing explored team terrain');
  assert.equal(host.frames[0].exploration,undefined,'normal frames must not transmit repeated survey bytes');
  refreshed.stream.abort();
  await until(() => host.game.winner === 0, '断线超时未结算');
  await until(() => !refreshed.info, '过期会话不应重连');
});

test('static file boundaries, media byte ranges and API access checks', async t => {
  const {base, seat} = await fixture(t);
  const file = await fetch(base + '/net.js', {headers:{Range:'bytes=0-9'}});
  assert.equal(file.status, 206);
  assert.equal((await file.arrayBuffer()).byteLength, 10);
  assert.equal((await fetch(base + '/server.js')).status, 404);
  assert.equal((await fetch(base + '/..%2Fserver.js')).status, 404);
  const res = await fetch(base + '/api/create', {
    method:'POST', body:'{}', headers:{'Content-Type':'application/json', Origin:'https://example.invalid'},
  });
  assert.equal(res.status, 403);
  const host = seat();
  const {code} = await host.create();
  await assert.rejects(host.request('leave', {code, token:'invalid'}), /失效/);
  assert.ok(host.info.connected[0]);
});

test('only a host can choose a valid map, and both clients keep it on rematch', async t => {
  const {seat} = await fixture(t);
  const host = seat(), guest = seat();
  await guest.join((await host.create()).code);
  await assert.rejects(guest.start(3), /房主/);
  for (const seed of [-1, 14, 1.5, '1', null, {}]) await assert.rejects(host.start(seed), /战场/);
  for (const seed of [2, undefined, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) {
    const round = host.info.round + 1;
    await host.start(seed);
    await until(() => guest.info.round === round && host.game?.winner === null && guest.game?.winner === null, '选图后未开局');
    assert.equal(guest.game.seed, seed ?? 2);
    assert.equal(host.game.seed, guest.game.seed);
    await host.send({kind:'surrender'});
    await until(() => guest.game.winner === 1 && host.game.winner === 1, '未同步结算');
  }
});

test('both seats see the warning and landing, only the owner sees troops outside enemy sight', async t => {
  // Advance the match clock only. HTTP and the two real streaming clients keep
  // running in wall time, including delivery of the warning before touchdown.
  let tick;
  const realInterval = globalThis.setInterval;
  t.mock.method(globalThis, 'setInterval', (cb,ms,...args) => {
    if (ms !== 50) return realInterval(cb,ms,...args);
    tick = cb;
    return {unref() {}};
  });
  const {seat} = await fixture(t);
  globalThis.setInterval.mock.restore();
  const host = seat(), guest = seat();
  await guest.join((await host.create()).code);
  await host.start();
  await until(() => host.game && guest.game, '未收到开局状态');
  const advance = async frames => {
    for (let n = 0; n < frames; n++) {
      tick();
      if (n % 8 === 7) await sleep(1);
    }
  };
  const drop={kind:'drop',x:20.5,y:57.5};
  assert.equal(await host.send(drop),false);
  assert.match(host.errors.at(-1),/能量/);
  // LAN runs 75ms of game time per tick. No early approval before 120s.
  await advance(1598);
  await until(()=>host.game.players[0].charge===59.95,'未能累积至最后一帧');
  assert.equal(await host.send(drop),false);
  await advance(2);
  await until(()=>host.game.players[0].charge===60,'未能累积支援能量');
  assert.equal(await guest.send(drop),false);
  assert.match(guest.errors.at(-1),/视野/);
  assert.equal(await host.send({...drop,y:NaN}),false);
  assert.equal(await host.send({...drop,owner:1,cost:0,delay:0}),true);
  await advance(2);
  await until(()=>guest.game.strikes.length===1 && host.game.strikes.length===1,'未同步支援预警');
  assert.deepEqual(host.game.strikes,guest.game.strikes);
  const [warning]=guest.game.strikes;
  assert.equal(warning.owner,0);
  assert.ok(Math.abs(warning.time-123)<.001);
  assert.deepEqual(guest.game.players[0],{});
  assert.equal(host.game.players[0].charge,.05);
  await advance(40);
  await until(()=>guest.game.strikes.length===0 && host.game.strikes.length===0,'预警未消失');
  assert.equal(host.game.entities.filter(e=>e.type==='tank').length,2);
  assert.equal(guest.game.entities.filter(e=>e.type==='tank').length,1);
  assert.ok(guest.game.entities.every(e=>e.owner===1));
  assert.deepEqual(guest.game.players[0],{});
  const landing=guest.game.events.find(e=>e.kind==='drop');
  assert.ok(landing);
  assert.deepEqual(landing,host.game.events.find(e=>e.kind==='drop'));
  assert.deepEqual(landing,{id:landing.id,kind:'drop',owner:0,time:landing.time,x:drop.x,y:drop.y});
  assert.ok(Math.abs(landing.time-warning.time)<.001);

  // The opposite seat can also follow the seven impacts through the fog.
  await advance(760);
  await until(()=>guest.game.players[1].charge>=80,'未能累积弹幕能量');
  assert.equal(await guest.send({kind:'barrage',x:54,y:19}),true);
  await advance(54);
  await until(()=>host.game.time>=184 && guest.game.time>=184,'未收到弹幕结算');
  const impacts=seat=>new Map(seat.frames.flatMap(f=>f.events)
    .filter(e=>e.kind==='barrage').map(e=>[e.id,e]));
  const shells=impacts(host);
  assert.equal(shells.size,7);
  assert.deepEqual(shells,impacts(guest));
  assert.ok(host.game.entities.every(e=>e.owner===0));
  assert.deepEqual(host.game.players[1],{});
});

test('lobby locks map and AI to the host, while each seat chooses its own faction', async t => {
  const {seat}=await fixture(t);
  const host=seat(), guest=seat();
  await host.create();
  await host.configure({seed:2, faction:'soviet'});
  await guest.join(host.info.code);
  assert.equal(guest.info.seed,2);
  assert.equal(guest.info.mode,'pvp');
  assert.equal(guest.info.owner,1);
  assert.deepEqual(guest.info.factions,['soviet','soviet']);
  await assert.rejects(guest.configure({mode:'coop'}),/房主/);
  await assert.rejects(guest.configure({seed:3}),/房主/);
  await assert.rejects(guest.configure({ai:'hard'}),/房主/);
  await assert.rejects(guest.configure({factions:['allies','soviet']}),/未知/);
  await assert.rejects(host.configure({mode:'invalid'}),/模式/);
  await assert.rejects(host.configure({seed:0}),/战场/);
  await assert.rejects(host.configure({mode:'coop',ai:'invalid'}),/难度/);
  await assert.rejects(guest.configure({faction:'invalid'}),/阵营/);
  await guest.configure({faction:'allies',country:'uk'});
  await until(()=>host.info.factions[1]==='allies','未同步访客选择');
  await host.start();
  await until(()=>guest.game && host.game,'未收到对战状态');
  assert.equal(host.game.mode,'pvp');
  assert.equal(guest.game.seed,2);
  assert.deepEqual(host.game.factions,['soviet','allies']);
  assert.deepEqual(host.game.countries,['ussr','uk']);
  assert.equal(host.game.players[0].faction,'soviet');
  assert.equal(guest.game.players[1].faction,'allies');
  await assert.rejects(host.configure({mode:'coop'}),/开局/);
  await assert.rejects(guest.configure({faction:'soviet'}),/开局/);
});

test('co-op keeps separate seats, shares sight and persists settings through reconnect and rematch', async t => {
  const {seat}=await fixture(t);
  const host=seat(), guest=seat();
  const {code}=await host.create();
  await host.configure({mode:'coop',ai:'hard',faction:'soviet',country:'iraq',cpuCountry:'france'});
  await guest.join(code);
  assert.equal(guest.info.owner,2);
  const oldLobby=guest.info;
  await host.configure({mode:'pvp'});
  await until(()=>guest.info.owner===1,'对战席位未恢复');
  guest.updateRoom(oldLobby);
  assert.equal(guest.info.owner,1,'迟到的房间消息不能覆盖较新的模式');
  await guest.configure({faction:'allies',country:'korea'});
  await Promise.all([host.configure({mode:'coop'}),host.configure({seed:3}),host.start()]);
  await until(()=>guest.game?.time>0 && host.game?.time>0,'未收到合作状态');
  assert.equal(guest.info.owner,2);
  assert.equal(guest.info.player,1);
  assert.equal(guest.info.ai,'hard');
  for(const c of [host,guest]) {
    assert.equal(c.game.mode,'coop');
    assert.equal(c.game.seed,3);
    assert.deepEqual(c.game.factions,['soviet','allies','allies']);
    assert.deepEqual(c.game.players[1],{});
    assert.equal(c.game.players[c.info.owner].money,6000);
    assert.equal(c.game.players[2-c.info.owner].money,undefined);
    assert.ok(c.game.entities.some(e=>e.owner===2 && e.type==='hq'));
    assert.ok(c.game.entities.some(e=>e.owner===0 && e.type==='hq'));
    assert.ok(c.game.entities.every(e=>e.owner!==1));
  }
  const tank=owner=>guest.game.entities.find(e=>e.owner===owner && e.type==='tank');
  assert.equal(await guest.send({kind:'stop', ids:[tank(0).id]}),false);
  assert.equal(await guest.send({kind:'attack', ids:[tank(2).id], target:tank(0).id}),false);
  assert.equal(await guest.send({kind:'build',type:'barracks'}),true);
  await until(()=>guest.game.players[2].buildQueue[0]?.progress>0,'合作访客无法建造');
  assert.equal(host.game.players[0].buildQueue.length,0);
  const before=guest.frames.length;
  guest.stream.abort();
  await until(()=>guest.frames.length>before && guest.statuses.includes('已重新连接'),'未重连到合作席位');
  assert.equal(guest.info.owner,2);
  assert.equal(guest.game.players[2].buildQueue[0].type,'barracks');
  assert.deepEqual(guest.game.countries,['iraq','france','korea']);
  assert.equal(await guest.send({kind:'surrender'}),true);
  await until(()=>host.game.winner===1 && guest.game.winner===1,'队友投降未结算');
  await host.start();
  await until(()=>guest.info.round===2 && guest.game.winner===null,'未重开合作对局');
  assert.equal(guest.info.mode,'coop');
  assert.equal(guest.info.owner,2);
  assert.equal(guest.game.seed,3);
  assert.deepEqual(guest.game.factions,['soviet','allies','allies']);
  assert.deepEqual(guest.game.countries,['iraq','france','korea']);
  await guest.leave();
  await until(()=>host.game.winner===1,'访客离开应判定整队投降');
});
 
test('both LAN seats see strategic warnings while fleet orders, MCVs and charge remain private', async t=>{
  let tick;
  const nativeInterval=globalThis.setInterval;
  t.mock.method(globalThis,'setInterval',(callback,ms,...args)=>{
    if (ms!==50) return nativeInterval(callback,ms,...args);
    tick=callback;
    return {unref() {}};
  });
  const {seat}=await fixture(t);
  globalThis.setInterval.mock.restore();
  const host=seat(),guest=seat();
  // Keep only the latest frame during this long simulated match.
  for (const c of [host,guest]) c.onState=game=>{ c.game=game; };
  await guest.join((await host.create()).code);
  await host.start(4);
  await until(()=>host.game && guest.game,'首帧未到达');
  const advance=async seconds=>{
    const frames=2*Math.ceil(seconds/.15);
    const expected=host.game.time+frames*.075-.001;
    for(let n=0;n<frames;n++) {
      tick();
      if(n%10===9) await new Promise(resolve=>setImmediate(resolve));
    }
    await until(()=>host.game.time>=expected && guest.game.time>=expected,'模拟时钟不同步');
  };
  const issue=async c=>assert.equal(await host.send(c),true,JSON.stringify(c));
  const build=async (type,seconds,x,y)=>{
    await issue({kind:'build',type});
    await advance(seconds);
    await issue({kind:'place',queue:type==='superweapon'?'defense':'build',x,y});
  };
  const strike={kind:'super',x:58,y:16};
  assert.equal(await host.send(strike),false);
  await build('shipyard',12,16.5,46.5);
  await issue({kind:'train',type:'cutter'});
  await issue({kind:'train',type:'destroyer'});
  await issue({kind:'cancel',queue:'navy',index:0});
  await build('barracks',8,20,59);
  assert.equal(host.game.players[0].navyQueue[0].type,'destroyer');
  assert.deepEqual(guest.game.players[0],{});
  await build('power',9,8,60);
  assert.ok(host.game.entities.some(e=>e.type==='destroyer'));
  await build('factory',15,16.5,62.5);
  // Mine the additional cost of a full command centre before fielding it.
  for(let n=0;host.game.players[0].money<10200&&n<52;n++)await advance(6);
  await issue({kind:'train',type:'mcv'});
  await build('radar',12,21,55);
  await build('power',9,8,63);
  const vehicle=host.game.entities.find(e=>e.type==='mcv');
  const ids=[vehicle.id];
  await issue({kind:'move',ids,x:34.5,y:31.5});
  await build('lab',15,18,57);
  await build('superweapon',24,13.5,61.5);
  assert.equal(await guest.send({kind:'expand',ids}),false);
  await issue({kind:'expand',ids});
  await advance(90);
  assert.equal(host.game.entities.filter(e=>e.type==='hq').length,2);
  assert.equal(host.game.players[0].superCharge,100);
  assert.deepEqual(guest.game.players[0],{});
  await issue(strike);
  await advance(.1);
  assert.deepEqual(host.game.strikes,guest.game.strikes);
  assert.equal(guest.game.strikes[0].kind,'super');
  assert.equal(await host.send(strike),false);
  const before=guest.game.entities.find(e=>e.type==='hq').hp;
  await advance(5);
  assert.equal(guest.game.entities.find(e=>e.type==='hq').hp,before-800);
  assert.ok(guest.game.events.some(e=>e.kind==='super'));
  assert.ok(host.game.events.some(e=>e.kind==='super'));

  // Even when a batch of rapid taps arrives before the next LAN snapshot,
  // each request should be acknowledged once and the queue must stay private.
  const burst=Array.from({length:7},()=>host.send({kind:'train',type:'tank'}));
  assert.deepEqual(await Promise.all(burst),Array(7).fill(true));
  await advance(.1);
  assert.deepEqual(host.game.players[0].vehicleQueue.map(e=>e.type),Array(7).fill('tank'));
  assert.deepEqual(guest.game.players[0],{});
});

test('large-map LAN transport preserves unit IDs in transit and on the beach', async t=>{
  let tick
  const nativeInterval=globalThis.setInterval
  t.mock.method(globalThis,'setInterval',(callback,ms,...args)=>{
    if(ms!==50)return nativeInterval(callback,ms,...args)
    tick=callback
    return {unref(){}}
  })
  const {seat}=await fixture(t)
  globalThis.setInterval.mock.restore()
  const host=seat(),guest=seat()
  for(const c of [host,guest])c.onState=g=>{c.game=g}
  await guest.join((await host.create()).code)
  await host.start(5)
  await until(()=>host.game&&guest.game,'等待 96×96 战区')
  assert.equal(host.game.size,96)
  const advance=async n=>{
    const target=host.game.time+n-.001
    for(let i=0;i<n*20;i++){
      tick()
      if(i%20===19)await new Promise(resolve=>setImmediate(resolve))
    }
    await until(()=>host.game.time>=target&&guest.game.time>=target,'等待房间同步')
  }
  const order=async c=>assert.equal(await host.send(c),true,JSON.stringify(c))
  const unit=type=>host.game.entities.find(e=>e.owner===0&&e.type===type)
  await order({kind:'build',type:'shipyard'})
  await advance(12)
  await order({kind:'place',x:16.5,y:70.5})
  await order({kind:'train',type:'transport'})
  await advance(9)
  const ids=[unit('tank').id,unit('rifle').id]
  const target=unit('transport').id
  const cmd={kind:'load',target,ids}
  assert.equal(await guest.send(cmd),false)
  await order(cmd)
  await advance(7)
  assert.deepEqual(unit('transport').cargoIds.sort(),ids.sort())
  assert.equal(host.game.entities.some(e=>ids.includes(e.id)),false)
  assert.equal(await host.send({kind:'move',ids,x:17,y:79}),false)
  await order({kind:'move',ids:[target],x:16.5,y:77.5})
  await advance(3)
  assert.equal(unit('transport').y,77.5)
  assert.equal(await host.send({kind:'unload',ids:[target],x:100,y:48}),false)
  await order({kind:'unload',ids:[target],x:31.5,y:60.5})
  await advance(13)
  assert.equal(unit('transport').cargoIds.length,0)
  for(const id of ids){
    const soldier=host.game.entities.find(e=>e.id===id)
    assert.ok(soldier?.landedAt>0&&soldier.y<66)
    assert.ok(!guest.game.entities.some(e=>e.id===id))
  }
})


test('host-only superweapon rule is atomic, locked during play and preserved across a rematch',async t=>{
  const {seat}=await fixture(t);
  const host=seat(),guest=seat();
  const room=await host.create({mode:'custom'});
  assert.equal(room.superWeapons,true);
  await guest.join(room.code);
  await assert.rejects(guest.configure({superWeapons:false}),/房主/);
  await assert.rejects(host.configure({superWeapons:'false',seed:11}),/超级武器/);
  assert.equal(host.info.seed,8);
  assert.equal(host.info.superWeapons,true);
  await host.configure({superWeapons:false,preset:'duo'});
  await until(()=>guest.info.superWeapons===false,'房主设置未广播');
  await host.start();
  await until(()=>host.game?.time>0&&guest.game?.time>0,'联机快照未到达');
  assert.equal(host.game.superWeapons,false);
  assert.equal(guest.game.superWeapons,false);
  await assert.rejects(host.configure({superWeapons:true}),/开局后/);
  assert.equal(await host.send({kind:'build',type:'superweapon'}),false);
  assert.match(host.errors.at(-1),/已关闭/);
  assert.equal(await guest.send({kind:'super',x:22,y:18}),false);
  assert.match(guest.errors.at(-1),/已关闭/);
  await host.send({kind:'surrender'});
  await guest.send({kind:'surrender'});
  await until(()=>guest.info.phase==='ended','队伍投降后未结束');
  await host.start();
  await until(()=>host.info.round===2&&host.game.winner===null,'重赛未到达');
  assert.equal(host.game.superWeapons,false);
});

for(const mode of ['pvp','coop'])test(mode+' room supports disabling superweapons on creation and enables them only on explicit edit',async t=>{
  const {seat}=await fixture(t);
  const host=seat(),guest=seat();
  const room=await host.create({mode,superWeapons:false});
  assert.equal(room.superWeapons,false);
  await guest.join(room.code);
  assert.equal(guest.info.superWeapons,false);
  await host.configure({superWeapons:true});
  await host.start();
  await until(()=>guest.game?.time>0,'联机快照未到达');
  assert.equal(guest.game.superWeapons,true);
});

test('network cancel tickets survive position changes and reject duplicate or malformed cancellation',async t=>{
  const {seat}=await fixture(t);
  const host=seat(),guest=seat();
  await match(host,guest);
  for(const type of ['power','power','barracks'])assert.equal(await host.send({kind:'build',type}),true);
  const queue=()=>host.game.players[0].buildQueue;
  await until(()=>queue().length===3,'联机生产票据未送达');
  const [a,b,c]=queue();
  assert.notEqual(a.id,b.id);
  const cancel=(index,itemId)=>host.send({kind:'cancel',queue:'build',index,itemId});
  assert.equal(await cancel(0,String(a.id)),false);
  assert.equal(await cancel(0,a.id),true);
  assert.equal(await cancel(0,a.id),false);
  assert.equal(await cancel(1,b.id),true);
  await until(()=>queue().length===1,'取消队列未同步');
  assert.equal(queue()[0].id,c.id);
  assert.deepEqual(guest.game.players[0],{});
});

test('LAN restores the mineral report and executes waypoints, escort and undo with the same rules as local play',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  await match(host,guest)
  const own=type=>host.game.entities.find(e=>e.owner===0&&e.type===type)
  const tank=own('tank'),scout=own('scout')
  const order=async (kind,fields={})=>assert.equal(await host.send({kind,ids:[tank.id],...fields}),true)
  const first=host.game.ores,initial=first.map(o=>o.amount)
  await order('move',{x:26.5,y:56.5})
  await order('move',{x:31.5,y:56.5,append:true})
  await until(()=>own('tank').route?.length===1,'waypoint missing')
  await order('undoPoint')
  await until(()=>!own('tank').route?.length,'queued route not undone')
  await order('escort',{target:scout.id})
  await until(()=>own('tank').following===scout.id,'lost escort order')
  await until(()=>host.game.ores.some((o,i)=>o.amount!==initial[i]),'no visible ore updates',8000)
  assert.deepEqual(first.map(o=>o.amount),initial)
  const before=host.game.ores.map(o=>o.amount)
  const count=host.frames.length
  host.stream.abort()
  await until(()=>host.statuses.includes('已重新连接')&&host.frames.length>count,'stream reconnect lost the ore baseline')
  assert.equal(host.game.ores.length,before.length)
  assert.ok(host.game.ores.some((o,i)=>o.amount!==initial[i]))
  assert.equal(own('tank').following,scout.id)
  await order('stop')
  await until(()=>own('tank').order==='stop','escort did not stop')
})

test('relay follows the host, and a moving command centre and explored route survive reconnection',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  const room=await host.create()
  assert.equal(room.relay,false)
  await guest.join(room.code)
  await assert.rejects(guest.configure({relay:true}),/房主/)
  await assert.rejects(host.configure({relay:1}),/中继站/)
  await host.configure({relay:true})
  await until(()=>guest.info.relay===true,'未同步开启中继站')
  await host.configure({relay:false})
  await host.start(3)
  await until(()=>host.game?.time>0&&guest.game?.time>0,'未开战')
  const base=()=>host.game.entities.find(e=>e.id===1)
  assert.ok(host.game.beacon.disabled&&guest.game.beacon.disabled)
  assert.ok(host.game.chart.has(14,56)&&!guest.game.chart.has(14,56))
  await assert.rejects(host.configure({relay:true}),/开局后/)
  const order={kind:'relocate',ids:[1],x:22,y:52}
  assert.equal(await guest.send(order),false)
  assert.equal(await host.send(order),true)
  await until(()=>base()?.packedHQ,'主基地未收车')
  assert.equal(base().type,'mcv')
  const old=host.game
  host.stream.abort()
  await until(()=>host.game!==old&&host.game.exploration,'未恢复视野')
  assert.ok(host.game.chart.has(14,56))
  await until(()=>base()?.type==='hq'&&base()?.x===22,'主基地未自动展开',8000)
  assert.ok(!guest.game.chart.has(14,56))
  assert.equal(base().y,52)
})

test('host chooses budget and starting forces independently, all seats receive them and rematches preserve both',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  const room=await host.create({mode:'custom'})
  assert.deepEqual([room.startFunds,room.startForces],['medium','medium'])
  await guest.join(room.code)
  for(const key of ['startFunds','startForces']){
    await assert.rejects(guest.configure({[key]:'high'}),/房主/)
    await assert.rejects(host.configure({[key]:null,seed:11}),/开局/)
    assert.equal(host.info.seed,8)
  }
  await Promise.all([host.configure({startFunds:'low'}),host.configure({startForces:'high',fleetStart:true})])
  await until(()=>guest.info.startFunds==='low'&&guest.info.startForces==='high','客机未收到开局档位')
  await host.start()
  await until(()=>host.game?.time>0&&guest.game?.time>0,'未同步开局')
  for(const c of [host,guest]){
    const id=c.info.owner,start=c.frames[0]
    assert.equal(start.players[id].money,3000)
    assert.equal(start.startFunds,'low')
    assert.equal(start.startForces,'high')
    assert.equal(start.fleetStart,true)
    assert.equal(start.entities.filter(e=>e.owner===id&&e.order).length,12+6+1)
  }
  await assert.rejects(host.configure({startFunds:'medium'}),/开局后/)
  await guest.send({kind:'surrender'})
  await until(()=>guest.game.winner===0,'未结算')
  await host.start()
  await until(()=>guest.info.round===2&&guest.game.winner===null,'未开始新一轮')
  assert.deepEqual([guest.game.startFunds,guest.game.startForces],['low','high'])
})

test('cooperative creation validates starting strengths before allocating the room',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  await assert.rejects(host.create({mode:'coop',startForces:['medium']}),/部队/)
  await assert.rejects(host.create({mode:'coop',startFunds:6000}),/资金/)
  const room=await host.create({mode:'coop',startFunds:'high',startForces:'low'})
  await guest.join(room.code)
  await host.start()
  await until(()=>guest.game?.time>0,'未开始合作对局')
  const start=guest.frames[0]
  assert.equal(start.players[guest.info.owner].money,12000)
  assert.equal(start.entities.filter(e=>e.owner===guest.info.owner&&e.order).length,4)
  assert.deepEqual([start.startFunds,start.startForces],['high','low'])
})

test('LAN validates both chrono points and keeps phase weapons unavailable before construction',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  await match(host,guest)
  const call={kind:'phase',x:19,y:52}
  const state=c=>[c.game.players[c.info.owner].phaseCharge,
    c.game.entities.filter(e=>e.type!=='harvester').map(e=>[e.id,e.x,e.y,e.hp,e.phaseUntil,e.ironUntil])]
  const before=[state(host),state(guest)]
  for(const dest of [{x:-1},{x:host.game.size},{y:null},{y:'1'}]){
    assert.equal(await guest.send({...call,...dest}),false)
    assert.match(guest.errors.at(-1),/指令错误/)
  }
  for(const from of [null,{x:12},{x:-1,y:0},{x:'10',y:30},{x:8,y:host.game.size}]){
    assert.equal(await host.send({...call,from}),false)
    assert.match(host.errors.at(-1),/指令错误/)
  }
  assert.equal(await host.send({...call,from:{x:12,y:50}}),false)
  assert.match(host.errors.at(-1),/需要时空/)
  assert.equal(await guest.send(call),false)
  assert.match(guest.errors.at(-1),/需要铁幕/)
  const last=Math.max(guest.game.time,host.game.time)
  await until(()=>guest.game.time>last&&host.game.time>last,'拒绝非法指令后对局应当继续')
  assert.deepEqual([state(host),state(guest)],before)
  for(const c of [host,guest])assert.ok(c.frames.every(frame=>!frame.events.some(e=>['chronoOut','chronoIn','curtain'].includes(e.kind))))
})


test('incompatible LAN versions are rejected before lobby, live resume, or a reconnect loop',async t=>{
  const {base}=await fixture(t)
  const oldBrowser=await fetch(base+'/api/create',{
    method:'POST',headers:{'Content-Type':'application/json','X-Rift-Version':'17.0'},body:'{}'
  })
  assert.equal(oldBrowser.status,426)
  const oldHost=createServer((req,res)=>{
    res.setHeader('X-Rift-Version','17.0')
    res.end('{}')
  })
  oldHost.listen(0,'127.0.0.1')
  await once(oldHost,'listening')
  t.after(()=>{oldHost.closeAllConnections();oldHost.close()})
  const storage={getItem:()=>JSON.stringify({code:'ABCD',token:'test'})}
  const c=new LanClient({base:'http://127.0.0.1:'+oldHost.address().port,storage})
  await assert.rejects(c.checkVersion(),/17.0.*重新启动/)
  await assert.rejects(c.create(),/17.0.*重新启动/)
  await assert.rejects(c.join('ABCD'),/17.0.*重新启动/)
  assert.equal(await c.resume(),false)
  assert.equal(c.session,null)
})

test('failed switch-off and stale host views cannot start a round with a relay',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  const room=await host.create({mode:'custom'})
  await guest.join(room.code)
  await host.configure({relay:true})
  await Promise.all([
    assert.rejects(host.configure({relay:false,seed:0}),/战场/),
    assert.rejects(host.start(),/中继站/)
  ])
  await assert.rejects(host.request('start',{...host.session,relay:false}),/中继站/)
  assert.equal(host.info.phase,'lobby')
  await host.configure({preset:'2v2'})
  await Promise.all([host.configure({relay:false}),host.start()])
  await until(()=>guest.game?.time>0&&host.game?.time>0,'多人开局快照未送达')
  for (const client of [host,guest]) {
    assert.equal(client.info.relay,false)
    assert.equal(client.game.seed,11)
    assert.equal(client.game.beacon.disabled,true)
    assert.equal(client.game.beacon.owner,null)
    const home=client.game.entities.find(e=>e.type==='hq'&&e.owner===client.info.owner)
    assert.ok(client.game.chart.has(home.x,home.y))
  }
})

for (const mode of ['coop','pvp','custom']) test(mode+' relay stays off after an enabled round, map change, and reconnect',async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  const {code}=await host.create({mode,relay:true})
  await guest.join(code)
  await host.start(12)
  await until(()=>guest.game?.time>0&&host.game?.time>0,'首次开局失败')
  assert.ok([host,guest].every(c=>c.game.beacon.disabled===false))
  await host.send({kind:'surrender'})
  await until(()=>guest.info.phase==='ended','联机未结束')
  await host.configure({lobby:true})
  await host.configure({relay:false})
  await host.configure({seed:13})
  await host.start()
  await until(()=>[host,guest].every(c=>c.game.seed===13&&c.game.time>0),'重赛快照未送达')
  guest.stream.abort()
  await until(()=>guest.statuses.some(s=>s.includes('已重新连接'))&&guest.frames.some(f=>f.seed===13&&f.exploration),'掉线重连未完成')
  for (const c of [host,guest]) {
    assert.equal(c.info.relay,false)
    assert.ok(c.frames.filter(f=>f.seed===13).every(f=>f.beacon.disabled&&f.beacon.owner===null))
  }
})

test('a failed opening edit cannot be lost behind a successful edit or a simultaneous Start', async t=>{
  const {seat}=await fixture(t)
  const host=seat(),guest=seat()
  const room=await host.create({mode:'custom'})
  await guest.join(room.code)
  await host.configure({preset:'2v2',seed:10})
  await Promise.all([
    assert.rejects(host.configure({startFunds:'wrong'}),/资金/),
    host.configure({startForces:'high'}),
    assert.rejects(host.start(),/未同步/)
  ])
  assert.equal(host.info.phase,'lobby')
  assert.equal(host.info.startFunds,'medium')
  assert.equal(host.info.startForces,'high')
  for(const wrong of [{startFunds:'low'},{startForces:'medium'},{superWeapons:false},{fleetStart:true}]){
    await assert.rejects(host.request('start',{...host.session,...wrong}),/已改变/)
  }
  await Promise.all([host.configure({startFunds:'low'}),host.configure({startForces:'low'}),host.start()])
  await until(()=>host.game&&guest.game,'未收到已同步的开局信息')
  for(const c of [host,guest]){
    assert.equal(c.game.startForces,'low')
    assert.equal(c.game.startFunds,'low')
    assert.equal(c.game.beacon.disabled,true)
  }
})
