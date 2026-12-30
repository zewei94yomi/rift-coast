// LAN matches are simulated here. Browsers send orders, never game states or team IDs.
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { networkInterfaces } from 'node:os';
import { randomBytes, randomInt } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat, realpath } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { observedEvent, oreReport } from './public/vision.js';
import { createGame, step, explorationFor, surveyTeams, command, productionCostWarning, visible, allied, side, spottedBy } from './public/sim.js';
import { RULES_VERSION } from './public/version.js';
import { BATTLEFIELDS, maxPlayers, supportsFleet } from './public/map.js';
import { landPresets, validOpeningLevel } from './public/formations.js';
import { COUNTRIES, defaultCountry, validCountry } from './public/countries.js';

const PUBLIC = fileURLToPath(new URL('./public/', import.meta.url));
const extensions = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json',
  '.webmanifest':'application/manifest+json', '.svg':'image/svg+xml',
  '.png':'image/png', '.webp':'image/webp', '.jpg':'image/jpeg', '.jpeg':'image/jpeg',
  '.ico':'image/x-icon', '.avif':'image/avif', '.woff2':'font/woff2', '.woff':'font/woff',
  '.mp3':'audio/mpeg', '.m4a':'audio/mp4', '.ogg':'audio/ogg', '.wav':'audio/wav',
  '.mp4':'video/mp4', '.webm':'video/webm',
};
const err = (status, message) => Object.assign(new Error(message), { status });

function urls(port) {
  const addresses = [];
  for (const [nic, list] of Object.entries(networkInterfaces())) {
    for (const {internal, family, address} of list) {
      if (internal || family !== 'IPv4' || address.startsWith('169.254.')) continue;
      const priority = /^(en|eth|wl|Wi-Fi|Ethernet)/i.test(nic) ? 0 :
        /^(utun|tun|tap|tailscale|docker|veth|br-|vmnet|vbox)/i.test(nic) ? 2 : 1;
      addresses.push({ priority, address });
    }
  }
  addresses.sort((a,b) => a.priority - b.priority);
  if (!addresses.length) addresses.push({ address:'127.0.0.1', priority:0 });
  return addresses.filter(a => a.priority === addresses[0].priority)
    .map(({address}) => `http://${address}:${port}/`);
}

async function file(req, res, path) {
  if (!['GET', 'HEAD'].includes(req.method)) throw err(405, '请求方法不支持');
  const name = path === '/' ? 'index.html' : path.slice(1);
  if (name.split(/[\\/]/).some(s => s.startsWith('.')) || name.includes('\0')) throw err(404, '资源不存在');
  const target = resolve(PUBLIC, name);
  if (!target.startsWith(PUBLIC)) throw err(404, '资源不存在');
  const real = await realpath(target).catch(() => null);
  if (!real || !real.startsWith(PUBLIC)) throw err(404, '资源不存在');
  const metadata = await stat(real);
  if (!metadata.isFile()) throw err(404, '资源不存在');
  const size = metadata.size;
  const tag = `"${size}-${metadata.mtimeMs}"`;
  res.setHeader('ETag', tag);
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Content-Type', extensions[extname(real).toLowerCase()] || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  if (req.headers['if-none-match'] === tag) return res.writeHead(304).end();
  let start = 0, end = size - 1;
  // Safari probes media files with byte ranges before it starts playback.
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    if (!range[1]) start = Math.max(0, size - Number(range[2]));
    else {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    }
    if (start > end) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
    res.statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  }
  res.setHeader('Content-Length', end - start + 1);
  if (req.method === 'HEAD' || size === 0) return res.end();
  await pipeline(createReadStream(real, { start, end }), res);
}

async function body(req) {
  if (req.method !== 'POST') throw err(405, '请求方法不支持');
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw err(415, '需要 JSON 请求');
  if (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host) throw err(403, '仅接受本站请求');
  let size = 0;
  const data = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) throw err(413, '请求过长');
    data.push(chunk);
  }
  let result;
  try { result = JSON.parse(Buffer.concat(data).toString()); } catch {}
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw err(400, '请求无效');
  return result;
}

function validateOrder(input,size) {
  if (!input || typeof input !== 'object') return false;
  const { kind, type, queue, index, ids, x, y, target } = input;
  if (kind === 'surrender') return {kind};
  if (kind === 'phase') {
    const validPoint = p => p && [p.x,p.y].every(n=>Number.isFinite(n) && n>=0 && n<size);
    const {from}=input;
    if (!validPoint(input) || (from!==undefined && !validPoint(from))) return false;
    return from===undefined ? {kind,x,y} : {kind,x,y,from:{x:from.x,y:from.y}};
  }
  if (kind === 'drop' || kind === 'paradrop' || kind === 'barrage' || kind === 'super' || kind === 'ping') {
    return [x,y].every(n=>Number.isFinite(n) && n>=0 && n<size) && {kind,x,y};
  }
  if (kind === 'build' || kind === 'train') {
    return typeof type === 'string' && /^[A-Za-z][A-Za-z0-9_]{0,32}$/.test(type) &&
      !(type in Object.prototype) && {kind, type};
  }
  if (kind === 'cancel') {
    const {itemId}=input;
    return ['build','defense','unit','vehicle','navy'].includes(queue) &&
      Number.isSafeInteger(index) && index>=0 && index<32 &&
      (itemId===undefined || Number.isSafeInteger(itemId) && itemId>0) && {kind, queue, index, itemId};
  }
  if (!['place','move','escort','skipPoint','undoPoint','attackMove','patrol','guard','attack','forceAttack','demolish','engineer','harvest','stop','rally','repair','sell','primary','relocate','expand','load','unload'].includes(kind)) return false;
  if (kind !== 'place' && (!Array.isArray(ids) || !ids.length || ids.length > 512 ||
      !ids.every(id => Number.isSafeInteger(id) && id >= 0))) return false;
  if (['place','relocate','move','attackMove','patrol','rally','unload'].includes(kind) || x != null || y != null) {
    if (![x,y].every(n => Number.isFinite(n) && n >= -1 && n <= size+1)) return false;
  }
  if ((target != null || kind==='escort' || kind==='load' || kind==='forceAttack') && !Number.isSafeInteger(target)) return false;
  if (kind==='place') {
    if (queue!==undefined && !['build','defense'].includes(queue)) return false;
    const {single,wallLinks}=input;
    if (single!==undefined && typeof single!=='boolean') return false;
    if (wallLinks!==undefined && (typeof wallLinks!=='string' || !/^[0-5]{4}$/.test(wallLinks))) return false;
    return {kind,queue,x,y,single,wallLinks};
  }
  if (kind==='repair') {
    if (input.active!==undefined && typeof input.active!=='boolean') return false;
    return {kind,ids,active:input.active};
  }
  if (kind==='demolish' || kind==='engineer' && target==null) {
    if (![x,y].every(n=>Number.isFinite(n) && n>=0 && n<size)) return false;
    return {kind,ids,x,y};
  }
  return {kind, ids, x, y, target, append:kind==='move'&&input.append===true};
}

function makePlayer() {
  return { token: randomBytes(24).toString('hex'), stream:null, lastSeen:Date.now(), credit:40 };
}

// Lobby seats remain stable when someone leaves. A match has dense army IDs
// and freezes the mapping at launch, even if a later departure leaves a gap.
const validSeed = seed => Number.isInteger(seed) && seed>=1 && seed<=BATTLEFIELDS.length;
const validLevel = value => ['easy','normal','hard'].includes(value);
const defaultFaction = seat => seat%2 ? 'soviet' : 'allies';
// Each pair of seats starts with the next nation on each side. Switching a
// team or replacing a preset bot preserves that seat's selected equipment.
const seatCountry = (seat,faction=defaultFaction(seat)) => defaultCountry(faction,Math.floor(seat/2));
const opposingFaction = room => room.factions[room.host]==='allies'?'soviet':'allies';
const coopCountry = room => room.cpuCountry ?? defaultCountry(opposingFaction(room));
const slot = (room,i) => room.players[i] ? 'human' : room.bots[i] ? 'bot' : 'open';
const participants = room => room.players.map((_,i)=>i).filter(i=>slot(room,i)!=='open');

function seatOwners(room) {
  if (room.mode!=='custom') return room.mode==='coop' ? [0,2] : [0,1];
  const seats = room.game?.seats ?? participants(room);
  return room.players.map((_,i) => slot(room,i)==='open' ? null : seats.indexOf(i));
}

function waiting(room) {
  const g = room.game;
  if (!g || g.winner!=null) return false;
  const owners = seatOwners(room);
  return room.players.some((p,i) => p && !p.stream && !g.eliminated?.[owners[i]]);
}

function blocked(room) {
  if (room.game?.winner===null) return '对局正在进行';
  if (room.mode!=='custom') return room.players.every(p=>p?.stream) ? '' : '等待双方连接';
  if (room.players.some(p=>p && !p.stream)) return '等待玩家连接';
  if (room.duo && room.players.filter(Boolean).length<2) return '等待第二位玩家加入';
  const seats = participants(room);
  if (seats.length<2) return '邀请好友或添加电脑';
  if (new Set(seats.map(i=>room.teams[i])).size<2) return '至少需要两支不同队伍';
  return '';
}

// Small maps retain the four-seat lobby and automatically progress to a
// four-port map on the third join. Land maps expose all nine seats.
function resizeLobby(room) {
  if (room.mode!=='custom') return;
  const n=Math.max(4,maxPlayers(room.seed));
  if (room.players.length===n) return;
  if (participants(room).some(i=>i>=n)) throw err(409,'请先腾出第五席及以后的席位，或使用九人陆战地图');
  const resize=(a,fallback)=>Array.from({length:n},(_,i)=>a[i]??fallback(i));
  room.players=resize(room.players,()=>null);
  room.bots=resize(room.bots,()=>null);
  room.factions=resize(room.factions,defaultFaction);
  room.countries=resize(room.countries,seatCountry);
  room.teams=resize(room.teams,i=>i);
  // Preserve alliances when the four remaining seats used teams E through I.
  if (room.teams.some(t=>t>=n)) {
    const labels=[...new Set(room.teams)];
    room.teams=room.teams.map(t=>labels.indexOf(t));
  }
}

function preset(room, name) {
  // This shortcut edits occupied computer seats only. In particular it
  // preserves quick-start team assignments when a human joins later.
  if (name==='randomBots') {
    if (!room.bots.some(Boolean)) throw err(400, '请先添加电脑');
    room.bots.forEach((level,i)=>{ if (level) room.countries[i]='random' });
    return;
  }
  const land=Object.hasOwn(landPresets,name);
  if (!land && !['duo','ffa','pairs'].includes(name)) throw err(400, '未知组队方案');
  room.formation=land ? name : null;
  room.duo = name==='duo';
  const people=[room.host,...room.players.flatMap((p,i)=>p&&i!==room.host?[i]:[])];
  const empty=room.players.flatMap((p,i)=>p?[]:[i]);
  if (land || room.duo) {
    const [left,right]=land ? landPresets[name] : [2,2];
    if (room.duo && people.length>2) throw err(409,'双人迎战需要两个空席添加电脑');
    if (people.length>left+right) throw err(409,'当前真人数量超出该方案人数');
    if (left+right>room.players.length) throw err(400,'请选择九人陆战战场');
    const order=[...people,...empty];
    room.teams=room.players.map((_,i)=>i);
    const bots=room.bots;
    room.bots=room.players.map(()=>null);
    for (const [k,i] of order.slice(0,left+right).entries()) {
      room.teams[i]=k<left ? 0 : 1;
      if (!room.players[i] && !(room.duo && k===1)) room.bots[i]=bots[i]||room.ai;
    }
    return;
  }
  room.teams=room.players.map((_,i)=>i);
  if (name==='pairs') {
    if (room.players.length===4) room.teams=[0,0,1,1];
    else {
      const active=participants(room);
      active.forEach((i,k)=>{room.teams[i]=k<Math.ceil(active.length/2)?0:1});
      let next=active.length%2;
      for (const i of empty) if (!room.bots[i]) {room.teams[i]=next; next=1-next}
    }
  }
}

function configure(room, player, settings) {
  const host = player===room.host;
  const options = Object.keys(settings);
  if (settings.lobby===true && options.length===1) {
    if (!host) throw err(403, '仅房主可以返回作战室');
    if (room.game?.winner===null) throw err(409, '对局正在进行');
    room.game = null;
    room.pings = [];
    return;
  }
  if (room.game) throw err(409, '开局后无法更改作战设置');
  const {mode, ai, faction, country, cpuCountry, seed, seat=player, team, bot, fleetStart, superWeapons, relay, startFunds, startForces} = settings;
  if (!options.length || options.some(k=>!['mode','ai','seed','faction','country','cpuCountry','team','seat','bot','fleetStart','superWeapons','relay','preset','startFunds','startForces'].includes(k)))
    throw err(400, '含有未知的房间选项，请房主与玩家确认版本一致后刷新');
  if (!host && (seat!==player || options.some(k=>!['faction','country','team','seat'].includes(k))))
    throw err(403, '仅房主可以更改其他席位、电脑和战场');
  if (mode!==undefined && !['custom','pvp','coop'].includes(mode)) throw err(400, '请选择对战模式');
  if (ai!==undefined && !validLevel(ai)) throw err(400, '请选择电脑难度');
  if (seed!==undefined && !validSeed(seed)) throw err(400, '请选择有效战场');
  if (faction!==undefined && !['allies','soviet'].includes(faction)) throw err(400, '请选择阵营');
  if (startFunds!==undefined && !validOpeningLevel(startFunds)) throw err(400, '请选择有效的开局资金');
  if (startForces!==undefined && !validOpeningLevel(startForces)) throw err(400, '请选择有效的开局部队数量');
  if (fleetStart!==undefined && typeof fleetStart!=='boolean') throw err(400, '请选择有效开局');
  if (relay!==undefined && typeof relay!=='boolean') throw err(400, '请选择有效的中继站规则');
  if (superWeapons!==undefined && typeof superWeapons!=='boolean') throw err(400, '请选择有效的超级武器规则');
  if (settings.preset!==undefined && typeof settings.preset!=='string') throw err(400, '未知组队方案');
  if (bot!==undefined && bot!==null && !validLevel(bot)) throw err(400, '请选择电脑难度');
  if (settings.seat!==undefined && [team,faction,country,bot].every(v=>v===undefined)) throw err(400, '请选择席位设置');

  // Validate a draft so rejected mixed edits cannot partially change the room.
  const draft = {...room, mode:mode??room.mode, ai:ai??room.ai, seed:seed??room.seed,
    startFunds:startFunds??room.startFunds, startForces:startForces??room.startForces,
    relay:relay??room.relay, fleetStart:fleetStart??room.fleetStart, superWeapons:superWeapons??room.superWeapons, teams:[...room.teams], factions:[...room.factions],
    countries:[...room.countries], bots:[...room.bots]};
  if (draft.mode!==room.mode) {
    if (draft.mode==='custom') {
      draft.players = [...room.players,null,null];
      draft.factions.push('allies','soviet');
      draft.countries.push(seatCountry(2),seatCountry(3));
      draft.teams = [0,1,2,3];
      draft.bots = [null,null,null,null];
      draft.seed = seed??8;
    } else {
      if (room.players.slice(2).some(Boolean) || room.bots.some(Boolean))
        throw err(409, '请先腾出额外席位');
      draft.players = room.players.slice(0,2);
      draft.factions = room.factions.slice(0,2);
      draft.countries = room.countries.slice(0,2);
      draft.teams = [0,draft.mode==='coop' ? 0 : 1];
      draft.bots = [null,null];
      draft.duo = false;
      draft.formation = null;
    }
  }
  if (Object.hasOwn(landPresets,settings.preset) && seed===undefined && maxPlayers(draft.seed)<9) draft.seed=11;
  resizeLobby(draft);
  if (team!==undefined && (!Number.isInteger(team) || team<0 || team>=draft.players.length)) throw err(400, '队伍编号无效');
  if (!Number.isInteger(seat) || seat<0 || seat>=draft.players.length) throw err(400, '席位无效');
  if (draft.mode!=='custom' && (team!==undefined || bot!==undefined || settings.preset!==undefined))
    throw err(400, '请使用自由组队模式');
  if (draft.players[seat] && bot!==undefined) throw err(409, '该席位已有玩家');
  if (draft.players[seat] && seat!==player && (faction!==undefined || country!==undefined))
    throw err(403, '阵营和国家由玩家本人选择');
  if (cpuCountry!==undefined) {
    if (draft.mode!=='coop') throw err(400,'请在对应电脑席位选择国家');
    if (cpuCountry!=='random' && (typeof cpuCountry!=='string' || !Object.hasOwn(COUNTRIES,cpuCountry))) throw err(400,'请选择电脑国家');
    draft.cpuCountry=cpuCountry;
  }
  if (ai!==undefined) draft.bots = draft.bots.map(b=>b && ai);
  if (settings.preset!==undefined) preset(draft, settings.preset);
  if (team!==undefined || (bot!==undefined && !!draft.bots[seat]!==!!bot)) {
    draft.duo=false;
    draft.formation=null;
  }
  if (bot!==undefined) draft.bots[seat] = bot;
  if (team!==undefined) draft.teams[seat] = team;
  if (faction!==undefined || country!==undefined) {
    if (slot(draft,seat)==='open') throw err(400,'请先添加电脑或等待玩家加入');
    if (faction!==undefined && faction!==draft.factions[seat]) {
      draft.factions[seat] = faction;
      if (draft.countries[seat]!=='random') draft.countries[seat] = seatCountry(seat,faction);
    }
    if (country!==undefined) {
      if (country!=='random' && !validCountry(country,draft.factions[seat])) throw err(400,'请选择所属阵营的国家');
      draft.countries[seat] = country;
    }
  }
  if (participants(draft).length>maxPlayers(draft.seed)) {
    if (seed!==undefined) throw err(400, '三至四席请选择四人战场');
    draft.seed = 8;
  }
  if (!supportsFleet(draft.seed)) {
    if (fleetStart===true) throw err(400, '舰队开局需要大型海战地图');
    draft.fleetStart = false;
  }
  Object.assign(room,draft);
}

function info(room, player) {
  const owners = seatOwners(room), reason = blocked(room);
  return {
    code:room.code, player, host:room.host, owner:owners[player], owners, urls:room.urls, round:room.round, seed:room.seed,
    mode:room.mode, ai:room.ai, factions:room.factions, version:room.version, relay:room.relay, fleetStart:room.fleetStart, superWeapons:room.superWeapons,
    startFunds:room.startFunds, startForces:room.startForces,
    countries:room.countries, cpuCountry:room.mode==='coop'?coopCountry(room):undefined,
    teams:room.teams, bots:room.bots, slots:room.players.map((_,i)=>slot(room,i)),
    formation:room.formation||null, duo:!!room.duo,
    connected:room.players.map(p => !!p?.stream), paused:waiting(room), canStart:!reason, reason,
    phase:!room.game ? 'lobby' : room.game.winner == null ? 'playing' : 'ended',
  };
}

function start(room,seed=room.seed) {
  const reason = blocked(room);
  if (reason) throw err(409,reason);
  const seats = participants(room);
  if (!validSeed(seed) || seats.length>maxPlayers(seed)) throw err(400, '请选择有效战场');
  const draft={...room,seed};
  resizeLobby(draft);
  const options = {seed, mode:room.mode, startFunds:room.startFunds, startForces:room.startForces,
    relay:room.relay, superWeapons:room.superWeapons, fleetStart:room.fleetStart && supportsFleet(seed)};
  if (room.mode==='custom') {
    options.teams = seats.map(i=>draft.teams[i]);
    options.bots = seats.map(i=>room.bots[i]);
    options.factions = seats.map(i=>room.factions[i]);
    options.countries = seats.map(i=>room.countries[i]);
  } else {
    const [host,guest] = room.factions;
    const cpu = coopCountry(room);
    options.ai = room.mode==='coop' ? room.ai : false;
    const cpuFaction = cpu==='random' ? opposingFaction(room) : COUNTRIES[cpu].faction;
    options.factions = options.ai ? [host,cpuFaction,guest] : [host,guest];
    options.countries = options.ai ? [room.countries[0],cpu,room.countries[1]] : [...room.countries];
  }
  // Keep lobby preferences intact. Only the server-side match constructor
  // draws countries, once for this round, before any client receives a frame.
  const game = createGame(options);
  if (room.mode==='custom') game.seats = seats;
  Object.assign(room,draft);
  room.fleetStart = options.fleetStart;
  room.game = game;
  surveyTeams(room.game);
  room.pings = [];
  room.round++;
  announce(room);
  broadcast(room);
}

const line = obj => JSON.stringify(obj) + '\n';
function announce(room) {
  room.version++;
  room.players.forEach((p, index) => p?.stream?.write(line({room:info(room,index)})));
}

// A team's units and vision are identical for all its members. Build this
// filtered view once per broadcast, then add only the viewer's private state.
function teamView(room, owner) {
  const g = room.game;
  const friendly = obj => allied(obj.owner,owner,g);
  // Apply ongoing detection and explored terrain for this team only.
  const chart=explorationFor(g,owner);
  const sensors = {...g,chart,entities:g.entities.filter(friendly)};
  const inSight = obj => friendly(obj) || visible(sensors,owner,obj.x,obj.y);
  chart.ores=oreReport(chart.ores,g.ores,o=>visible(sensors,owner,o.x,o.y));
  const entities=g.entities.filter(e=>spottedBy(sensors,owner,e));
  return {
    entities,ores:chart.ores,
    flights:g.flights.filter(inSight),
    // Exposure timers and source IDs stay server-side. Terrain landmarks
    // themselves contain only public durability values used in pathfinding.
    radiation:g.radiation.filter(inSight).map(({x,y,owner,radius,until})=>({x,y,owner,radius,until})),
    events:g.events.map(e=>observedEvent(sensors,owner,e,entities)).filter(Boolean),
    pings:room.pings.filter(p=>g.time-p.time<6-1e-9 && friendly(p)),
  };
}

// Keep an acknowledged stream baseline, never a room-wide previous frame.
// A stalled seat skips frames, so deltas must refer to its own last write.
// Cumulative changed words are computed per stream, so a stalled player
// catches up on the next delivered frame. Never transmit an opponent's map.
const charts=new WeakMap();
function terrainChanges(stream,chart,restore){
  const {known,version}=chart;
  let prev=charts.get(stream);
  if(restore||prev?.chart!==chart){
    prev={chart,words:new Uint32Array(known.length)};
    charts.set(stream,prev);
  }
  if(prev.version===version)return;
  prev.version=version;
  if(restore){
    prev.words.set(known);
    return {exploration:Buffer.from(known.buffer).toString('base64')};
  }
  const terrainDelta=[];
  for(let i=0;i<known.length;i++){
    if(known[i]!==prev.words[i])terrainDelta.push(i,prev.words[i]=known[i]);
  }
  if(terrainDelta.length)return {terrainDelta};
}
const mineralFrames=new WeakMap();
function minerals(stream,game,ores,restore){
  const prev=mineralFrames.get(stream);
  if(restore||prev?.game!==game||game.time-prev.at>=15||prev.values.length!==ores.length){
    mineralFrames.set(stream,{game,at:game.time,values:ores.map(o=>o.amount)});
    return {ores};
  }
  const changes=[];
  for(let i=0;i<ores.length;i++)if(ores[i].amount!==prev.values[i]){
    changes.push(i,ores[i].amount);
    prev.values[i]=ores[i].amount;
  }
  return {ores:undefined,oreDelta:changes.length?changes:undefined};
}
const retrying = new WeakSet();
function snapshot(room, index, views=new Map(), restoring=false) {
  const g = room.game;
  if (!g) return;
  const res = room.players[index]?.stream;
  if (!res || res.destroyed) return;
  // Keep only a request for the newest frame, even when a teammate's large
  // army or a stalled Wi-Fi connection fills the phone's output buffer.
  if (res.writableNeedDrain && g.winner==null) {
    if (!retrying.has(res)) {
      retrying.add(res);
      res.once('drain',()=>{
        retrying.delete(res);
        if (room.game===g && g.winner==null && room.players[index]?.stream===res) snapshot(room,index,new Map(),restoring);
      });
    }
    return;
  }
  const owner = seatOwners(room)[index], team = side(owner,g);
  if (!views.has(team)) views.set(team, teamView(room,owner));
  const view = views.get(team);
  // Radar needs ally grid load, but queues, budgets, orders and cargo are private.
  const players = g.players.map((p,i) => i===owner ? p :
    allied(i,owner,g) ? {faction:p.faction, power:p.power, used:p.used} : {});
  const entities = view.entities.map(e=>{
    if (e.owner===owner) return e;
    const {rally, goal, order, route, routeBlocked, unpackLimit, mineBlocked, unloadBlocked, following, cargo, gems, cargoTypes, cargoIds, boarding, ...publicUnit} = e;
    return publicUnit;
  });
  const flights = view.flights.map(({target,ground,carrier,...flight})=>
    flight.owner===owner ? {...flight,carrier} : flight);
  const events = view.events.filter(e=>e.kind!=='deposit' || e.owner===owner);
  const terrain=terrainChanges(res,explorationFor(g,owner),restoring);
  res.write(line({game:{...g, ...minerals(res,g,view.ores,restoring), players, entities, events, ...terrain, flights, radiation:view.radiation, pings:view.pings}}));
}

function broadcast(room) {
  const views = new Map();
  room.players.forEach((p,i)=>{ if (p?.stream) snapshot(room,i,views); });
}

function attach(room, player, res) {
  player.stream?.end(line({closed:'当前席位已在另一页面打开'}));
  res.writeHead(200, {
    'Content-Type':'application/x-ndjson; charset=utf-8',
    'X-Accel-Buffering':'no', 'Cache-Control':'no-store, no-transform',
  });
  player.stream = res;
  player.lastSeen = Date.now();
  res.on('close', () => {
    if (player.stream !== res) return;
    player.stream = null;
    player.lastSeen = Date.now();
    announce(room);
  });
  announce(room);
  snapshot(room, room.players.indexOf(player),new Map(),true);
}

export function createLanServer({ reconnectMs = 45_000 } = {}) {
  const rooms = new Map();

  function leave(room, index) {
    const p = room.players[index], owner = seatOwners(room)[index];
    room.players[index] = null;
    room.formation=null;
    if (!room.game) {
      room.factions[index] = defaultFaction(index);
      room.countries[index] = seatCountry(index);
    }
    p.stream?.end();
    p.stream = null;
    if ((!room.game && index===room.host && room.mode!=='custom') || !room.players.some(Boolean)) {
      for (const peer of room.players) peer?.stream?.end(line({closed:'房主已解散房间'}));
      rooms.delete(room.code);
      return;
    }
    if (index===room.host) {
      const online = room.players.findIndex(peer=>peer?.stream);
      room.host = online>=0 ? online : room.players.findIndex(Boolean);
    }
    if (room.game?.winner===null && !room.game.eliminated?.[owner]) command(room.game,owner,{kind:'surrender'});
    announce(room);
    broadcast(room);
  }

  function handle(path, data, req, res) {
    let {code, token} = data;
    if (['/api/create','/api/join','/api/live'].includes(path) && req.headers['x-rift-version']!==RULES_VERSION)
      throw err(426, '页面与联机服务版本不符，请刷新页面后重新加入');
    if (path === '/api/create') {
      if (rooms.size >= 24) throw err(503, '房间已满，请稍后再试');
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      do code = Array.from({length:4}, () => chars[randomInt(chars.length)]).join('');
      while (rooms.has(code));
      const host = makePlayer();
      if (data.mode!==undefined && !['pvp','custom','coop'].includes(data.mode)) throw err(400, '请选择对战模式');
      const custom = data.mode==='custom';
      const players = custom ? [host,null,null,null] : [host,null];
      const room = {
        code, host:0, players, game:null, round:0, version:0, seed:custom ? 8 : 1,
        mode:data.mode??'pvp', ai:custom ? 'easy' : 'normal', fleetStart:false, relay:false, superWeapons:true, pings:[],
        startFunds:'medium', startForces:'medium',
        factions:players.map((_,i)=>defaultFaction(i)), bots:players.map(()=>null),
        countries:players.map((_,i)=>seatCountry(i)),
        teams:players.map((_,i)=>data.mode==='coop' ? 0 : i),
        urls:urls(req.socket.localPort).map(base => base + '?room=' + code),
      };
      const {faction,country,cpuCountry,superWeapons,relay,startFunds,startForces}=data;
      const rules={faction,country,cpuCountry,superWeapons,relay,startFunds,startForces};
      if (Object.values(rules).some(value=>value!==undefined)) configure(room,0,rules);
      rooms.set(code,room);
      return {code, token:host.token};
    }
    const room = rooms.get(code);
    if (!room) throw err(404, '房间不存在或已关闭');
    if (path === '/api/join') {
      if (room.game) throw err(409, '已经开局，请等待房主返回作战室');
      let seat;
      if (room.formation) {
        // Preserve the selected match size, even on the ninth player's join.
        seat=room.bots.findIndex((bot,i)=>bot && room.teams[i]===room.teams[room.host]);
        if (seat<0) seat=room.bots.findIndex(Boolean);
      } else if (room.duo) {
        seat=room.players.findIndex((p,i)=>!p&&!room.bots[i]&&room.teams[i]===room.teams[room.host]);
      } else seat=room.players.findIndex((_,i)=>slot(room,i)==='open');
      if (seat<0) throw err(409, '房间已满');
      const guest = makePlayer();
      room.bots[seat] = null;
      room.players[seat] = guest;
      if (participants(room).length>2 && room.seed<8) room.seed=8;
      return {code, token:guest.token};
    }
    const id = room.players.findIndex(p => p && p.token === token);
    if (id < 0) throw err(401, '联机会话已失效');
    const player = room.players[id];
    player.lastSeen = Date.now();
    if (path === '/api/live') return attach(room, player, res);
    if (path === '/api/leave') {
      leave(room, id);
      return {};
    }
    if (path === '/api/ping') return {};
    if (path === '/api/configure') {
      if (!data.settings || typeof data.settings !== 'object' || Array.isArray(data.settings))
        throw err(400, '房间设置无效');
      configure(room, id, data.settings);
      announce(room);
      return info(room, id);
    }
    if (path === '/api/start') {
      if (id !== room.host) throw err(403, '仅房主可以开始对局');
      const opening={relay:'中继站',startFunds:'开局资金',startForces:'开局兵力',superWeapons:'超级武器',fleetStart:'舰队'};
      for(const [key,label] of Object.entries(opening)){
        if(data[key]!==undefined && data[key]!==room[key])
          throw err(409, label+'设置已改变，请核对后再开局');
      }
      start(room,data.seed);
      return info(room,id);
    }
    if (path === '/api/order') {
      if (!room.game || room.game.winner != null || data.round !== room.round) throw err(409, '对局未开始或已结束');
      if (waiting(room)) throw err(409,'等待玩家重连');
      if (player.credit <= 0) throw err(429, '操作过快，请稍候');
      player.credit--;
      const order = validateOrder(data.cmd,room.game.size);
      if (!order) throw err(400, '指令错误');
      const owner = seatOwners(room)[id];
      if (room.game.eliminated?.[owner]) throw err(409, '已退出本局指挥');
      if (order.kind==='ping') {
        const {x,y} = order;
        room.pings = room.pings.filter(p=>p.owner!==owner);
        room.pings.push({owner,x,y,time:room.game.time});
        return {};
      }
      const result = command(room.game,owner,order);
      if (result==='资金不足' && (order.kind==='build'||order.kind==='train'))
        throw err(400,productionCostWarning(room.game,owner,order.type));
      if (result !== true) throw err(400, result || '指令无效');
      if (room.game.winner != null || order.kind==='surrender') { announce(room); broadcast(room); }
      return {};
    }
    throw err(404, '无此操作');
  }

  const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Rift-Seats','9');
    res.setHeader('X-Rift-Version',RULES_VERSION);
    res.setHeader('Referrer-Policy','same-origin');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    try {
      let path;
      try { path = decodeURIComponent(new URL(req.url,'http://localhost').pathname); }
      catch { throw err(400,'地址无效'); }
      if (!path.startsWith('/api/')) return await file(req, res, path);
      const result = handle(path, await body(req), req, res);
      if (result !== undefined) res.end(line(result));
    } catch (error) {
      if (res.headersSent || res.destroyed) return res.destroy();
      if (!error.status) console.error(error);
      res.writeHead(error.status || 500).end(line({error:error.status ? error.message : '服务暂时不可用'}));
    }
  });
  server.requestTimeout = 15_000;

  let tick = 0;
  const timer = setInterval(() => {
    tick++;
    const now = Date.now();
    for (const room of rooms.values()) {
      for (const [i,p] of room.players.entries()) {
        if (!p) continue;
        p.credit = Math.min(40, p.credit + 1);
        if (p.stream && now - p.lastSeen > 15_000) p.stream.destroy();
        if (!p.stream && now - p.lastSeen > reconnectMs) leave(room,i);
        if (p.stream && tick % 40 === 0) p.stream.write(line({ping:now}));
      }
      if (!room.game || room.game.winner != null || waiting(room)) continue;
      if (!rooms.has(room.code)) continue;
      // Run at 1.5× using the same fixed simulation step as single player.
      step(room.game, 0.05);
      if (tick % 2 === 0 && room.game.winner == null) step(room.game, 0.05);
      if (room.game.winner != null) announce(room);
      if (room.game.winner != null || tick % 2 === 0) broadcast(room);
    }
  }, 50);
  timer.unref();
  server.once('close', () => clearInterval(timer));
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createLanServer();
  // Keep invitation links and the dedicated Chrome launcher on the same port.
  const port = Number(process.env.PORT || 8088);
  function launch(url) {
    const [app, ...args] = process.platform === 'win32' ? ['rundll32.exe','url.dll,FileProtocolHandler'] :
      [process.platform === 'darwin' ? 'open' : 'xdg-open'];
    execFile(app, [...args, url], error => {
      if (error) console.warn(`请在浏览器打开 ${url}`);
    });
  }
  server.once('error', async e => {
    // Double-clicking the launcher again should reuse a running game, without interrupting players.
    if (e.code === 'EADDRINUSE') {
      try {
        const response = await fetch(`http://127.0.0.1:${port}/game.webmanifest`,
          {signal:AbortSignal.timeout(1800), redirect:'error'});
        if (response.ok && (await response.json()).name === '裂岸行动 · RIFT COAST') {
          const running=response.headers.get('X-Rift-Version');
          if (running!==RULES_VERSION) {
            console.error(`端口 ${port} 仍在运行裂岸行动 ${running?'V'+running:'旧版'}，当前版本为 V${RULES_VERSION}。`);
            console.error('请先结束进行中的对局，在原服务窗口按 Ctrl+C 停止，再启动新版并请所有玩家刷新页面。');
            process.exitCode=1;
            return;
          }
          if (process.argv.includes('--open')) return launch(`http://localhost:${port}/`);
        }
      } catch {}
    }
    console.error(e.code === 'EADDRINUSE' ? `端口 ${port} 已被使用。请关闭已有服务器或修改 PORT。` : e.message);
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', () => {
    const bound = server.address().port;
    const local = `http://localhost:${bound}/`;
    console.log(`裂岸行动  |  本机 ${local}`);
    for (const url of urls(bound)) console.log(`同一局域网内的其他设备可打开 ${url}`);
    console.log('游戏期间请保持此窗口打开，按 Ctrl+C 结束服务。');
    if (process.argv.includes('--open')) launch(local);
  });
}
