import {Grid} from './exploration.js'
import {RULES_VERSION} from './version.js'

// Static files can be updated while the host still runs its old simulation.
// A pre-relay server always creates a station and sends no exploration deltas.
function requireVersion(response) {
  const version=response.headers.get('X-Rift-Version');
  if (version===RULES_VERSION) return;
  response.body?.cancel().catch(()=>{});
  const host=version?' V'+version:'版本未知';
  throw Object.assign(new Error('联机服务'+host+'，页面 V'+RULES_VERSION+'。请核对房主地址和端口，或请房主重新启动对应版本，所有玩家再刷新页面。'), {status:426});
}

// Orders travel over short requests, snapshots over a separate same-origin JSON stream.
// Only the tab that owns this seat keeps the session token. Share links carry just a code.
const KEY = 'rift-coast.lan';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function save(storage, session) {
  try {
    if (session) storage?.setItem(KEY, JSON.stringify(session));
    else storage?.removeItem(KEY);
  } catch { /* Session storage can be blocked by browser privacy settings. */ }
}

export class LanClient {
  constructor({onRoom, onState, onStatus, onError, base = '', storage} = {}) {
    this.base = base;
    this.storage = storage;
    if (storage === undefined) {
      try { this.storage = globalThis.sessionStorage; } catch {}
    }
    this.onRoom = onRoom || (() => {});
    this.onState = onState || (() => {});
    this.onStatus = onStatus || (() => {});
    this.onError = onError || (() => {});
    this.session = null;
    this.info = null;
    this.queue = [];
    this.settings = Promise.resolve();
    this.edits = new Set();
  }

  async checkVersion() {
    const response = await fetch(this.base+'/game.webmanifest', {
      method:'HEAD', cache:'no-store', signal:AbortSignal.timeout?.(5000),
    });
    if (!response.ok) throw new Error('无法连接局域网服务器');
    requireVersion(response);
  }

  async request(path, payload, signal) {
    let timer;
    if (!signal) {
      const ctrl = new AbortController();
      signal = ctrl.signal;
      timer = setTimeout(() => ctrl.abort(), 6000);
    }
    try {
      const response = await fetch(this.base + '/api/' + path, {
        method:'POST', headers:{'Content-Type':'application/json','X-Rift-Version':RULES_VERSION},
        body:JSON.stringify(payload), cache:'no-store', signal,
      });
      // Includes restored tabs and reconnects that skip the LAN setup screen.
      if (['create','join','live','configure','start'].includes(path)) requireVersion(response);
      if (path === 'live' && response.ok) return response.body.getReader();
      const data = await response.json();
      if (!response.ok) throw Object.assign(new Error(data.error), {status:response.status});
      return data;
    } catch (error) {
      if (error.status) throw error;
      throw new Error('无法连接局域网服务器，请检查网络及主机地址');
    } finally {
      clearTimeout(timer);
    }
  }

  create(options = {}) { return this.open('create', options); }

  async join(code) {
    code = String(code).trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(code)) throw new Error('请输入 4 位房间码');
    return this.open('join', {code});
  }

  async resume() {
    let session;
    try { session = JSON.parse(this.storage?.getItem(KEY)); } catch {}
    if (!session?.token || !session.code) return false;
    const invite = new URLSearchParams(globalThis.location?.search).get('room');
    if (invite && invite.toUpperCase() !== session.code) return false;
    try {
      await this.open('live', session);
      return true;
    } catch (error) {
      if (error.status === 401 || error.status === 404 || error.status === 426) save(this.storage, null);
      if (error.status !== 401 && error.status !== 404) this.onError(error.message);
      return false;
    }
  }

  async open(action, data) {
    if (this.session || this.opening) throw new Error('已经在连接房间');
    this.opening = true;
    try {
      const session = action === 'live' ? data : await this.request(action, data);
      this.session = session;
      return await new Promise((resolve, reject) => this.watch(session, resolve, reject));
    } finally {
      this.opening = false;
    }
  }

  updateRoom(room) {
    const old = this.info;
    // The HTTP response and the stream both carry a lobby snapshot.
    // Prefer whichever arrives first. Ignore delayed responses to older edits.
    if (old && (room.round < old.round || room.version <= old.version)) return;
    this.info = room;
    this.onRoom(room);
  }

  // A stalled connection needs a watchdog on mobile when the radio changes networks.
  async watch(session, resolve, reject) {
    let joined = false, reconnecting = false, attempts = 0;
    while (this.session === session) {
      const ctrl = this.stream = new AbortController();
      let watchdog = setTimeout(() => ctrl.abort(), 8000);
      try {
        const reader = await this.request('live', session, ctrl.signal);
        const decoder = new TextDecoder();
        let buffer = '', ores, chart, round;
        while (this.session === session) {
          const {value, done} = await reader.read();
          if (done) throw new Error('连接已断开');
          clearTimeout(watchdog);
          watchdog = setTimeout(() => ctrl.abort(), 8000);
          const lines = (buffer + decoder.decode(value, {stream:true})).split('\n');
          buffer = lines.pop();
          for (const line of lines) {
            if (!line || this.session !== session) continue;
            const msg = JSON.parse(line);
            if (msg.closed) throw Object.assign(new Error(msg.closed), {status:401});
            if (msg.room) {
              if (!joined) {
                save(this.storage, session);
                joined = true;
                resolve(msg.room);
              }
              if (reconnecting) this.onStatus('已重新连接');
              reconnecting = false;
              attempts = 0;
              this.updateRoom(msg.room);
            } else if (msg.game) {
              const frame=msg.game;
              if(frame.ores)ores=frame.ores;
              if(!ores)throw new Error('矿区情报需要重新同步');
              if(frame.oreDelta){
                const d=frame.oreDelta;
                ores=ores.slice();
                for(let i=0;i<d.length;i+=2)ores[d[i]]={...ores[d[i]],amount:d[i+1]};
                delete frame.oreDelta;
              }
              frame.ores=ores;
              frame.oreReport=true;
              if(!chart||round!==this.info?.round||frame.exploration||frame.time===0){
                round=this.info?.round;
                chart=new Grid(frame.size);
                // The server filters mineral reports with exact tile centres.
                chart.centres=null;
                chart.restore(frame.exploration);
              }
              if(frame.terrainDelta){
                const d=frame.terrainDelta;
                for(let i=0;i<d.length;i+=2)chart.known[d[i]]=d[i+1];
                chart.version++;
                delete frame.terrainDelta;
              }
              Object.defineProperty(frame,'chart',{value:chart});
              this.onState(frame);
            } else if (msg.ping) {
              this.request('ping', session).catch(() => ctrl.abort());
            }
          }
        }
      } catch (error) {
        if (this.session !== session) {
          if (!joined) reject(new Error('已离开房间'));
          return;
        }
        if (!joined) {
          this.session = null;
          return reject(error);
        }
        if (error.status === 401 || error.status === 404 || error.status === 426) {
          this.clear();
          this.onRoom(null);
          this.onError(error.message);
          return;
        }
        if (!reconnecting) {
          reconnecting = true;
          const connected = [...this.info.connected];
          connected[this.info.player] = false;
          this.info = {...this.info, connected, paused:true};
          this.onRoom(this.info);
          this.onStatus('连接中断，正在重新连接…');
        }
      } finally {
        clearTimeout(watchdog);
        ctrl.abort();
      }
      if (this.session === session) await delay(Math.min(2500, 350 * ++attempts));
    }
  }

  configure(settings) {
    const session = this.session;
    if (!session) return Promise.reject(new Error('请先加入房间'));
    const change = this.settings.then(async () => {
      if (session !== this.session) throw new Error('已离开房间');
      const room = await this.request('configure', {...session, settings});
      if (session === this.session) this.updateRoom(room);
      return this.info;
    });
    // Keep the delivery queue recoverable but make a concurrent Start
    // observe every edit, including failure of an earlier queued change.
    const edit = {settings, change};
    this.edits.add(edit);
    const clear = () => this.edits.delete(edit);
    this.settings = change.then(clear,clear);
    return change;
  }

  async start(seed, relay) {
    const session = this.session;
    const edits = [...this.edits];
    for(const edit of edits){
      try { await edit.change; }
      catch(error) {
        if(error.status===426)throw error;
        const label=edit.settings.relay!==undefined?'中继站':'房间';
        throw new Error(label+'设置未同步，请核对后再开局。'+error.message);
      }
    }
    if (!session || session !== this.session) throw new Error('请先加入房间');
    if(this.edits.size)throw new Error('正在同步房间设置，请稍后再开局');
    const {startFunds,startForces,superWeapons,fleetStart}=this.info;
    relay??=this.info.relay;
    if (typeof relay!=='boolean' || relay!==this.info.relay)
      throw new Error('中继站设置尚未同步，请核对开关后再开局');
    const room = await this.request('start', {...session, seed, relay, startFunds, startForces, superWeapons, fleetStart});
    // The new-round notification may precede or follow this HTTP response.
    if (session === this.session && room.round > this.info.round) {
      this.updateRoom(room);
    }
    return this.info;
  }

  send(cmd) {
    const session = this.session;
    if (!session || !this.info) return Promise.resolve(false);
    const round = this.info.round;
    const queue=this.queue;
    return new Promise(finish=>{
      const ticket={cmd,session,round,finish};
      let at=queue.length;
      if(['move','stop'].includes(cmd.kind)&&cmd.ids?.length&&!cmd.append){
        const ids=new Set(cmd.ids);
        const stop=cmd.kind==='stop';
        const replaced=[];
        // Only reorder disjoint squads in the unsent movement suffix.
        // An overlapping formation, production, or new round is a barrier.
        for(let i=at-1;i>=0;i--){
          const q=queue[i], prev=q.cmd;
          if(q.session!==session||q.round!==round||!prev.ids?.length||
            !(prev.kind==='move'||stop&&['undoPoint','skipPoint'].includes(prev.kind)))break;
          if(prev.ids.some(id=>ids.has(id))){
            if(!prev.ids.every(id=>ids.has(id))||
              !stop&&(prev.append||prev.ids.length!==ids.size))break;
            replaced.push(q);
            queue.splice(i,1);
            at--;
          }
          if(stop)at=i;
        }
        if(replaced.length)ticket.finish=value=>{
          finish(value);
          for(const q of replaced)q.finish(value);
        };
      }
      queue.splice(at,0,ticket);
      if(!queue.sending){
        queue.sending=true;
        queueMicrotask(()=>this.drain(queue));
      }
    });
  }

  async drain(queue){
    while(queue.length){
      const {session,round,cmd,finish}=queue.shift();
      if(session!==this.session||round!==this.info?.round){finish(false);continue}
      try{
        await this.request('order',{...session,round,cmd});
        finish(true);
      }catch(error){
        finish(false);
        if(session===this.session&&round===this.info?.round)this.onError(error.message,cmd);
      }
    }
    queue.sending=false;
  }

  clear() {
    this.session = this.info = null;
    this.edits.clear();
    for(const pending of this.queue.splice(0))pending.finish(false);
    this.stream?.abort();
    save(this.storage, null);
    this.queue = [];
    this.settings = Promise.resolve();
  }

  async leave() {
    const session = this.session;
    this.clear();
    if (session) await this.request('leave', session).catch(() => {});
  }
}
