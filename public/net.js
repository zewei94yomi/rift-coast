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
    this.orders = Promise.resolve();
    this.settings = Promise.resolve();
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
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify(payload), cache:'no-store', signal,
      });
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
      if (error.status === 401 || error.status === 404) save(this.storage, null);
      else this.onError(error.message);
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
        let buffer = '', ores;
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
        if (error.status === 401 || error.status === 404) {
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
    this.settings = change.catch(() => {});
    return change;
  }

  async start(seed) {
    const session = this.session;
    await this.settings;
    if (!session || session !== this.session) throw new Error('请先加入房间');
    const room = await this.request('start', {...session, seed});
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
    // Coalesce only contiguous unsent moves of the exact same group.
    // Waypoints, other groups and all production requests form barriers.
    const key=!cmd.append && ['move','stop'].includes(cmd.kind)&&Array.isArray(cmd.ids)
      ? [...cmd.ids].sort((a,b)=>a-b).join(',') : '';
    const tail=this.pendingMove;
    if(key && tail?.key===key && tail.round===round && tail.session===session){
      tail.cmd=cmd;
      if(cmd.kind==='stop')this.pendingMove=null;
      return this.orders;
    }
    const ticket={cmd,key,session,round};
    this.pendingMove=key && cmd.kind==='move'?ticket:null;
    this.orders = this.orders.then(async () => {
      if(this.pendingMove===ticket)this.pendingMove=null;
      if (session !== this.session || round !== this.info?.round) return false;
      try {
        await this.request('order', {...session, round, cmd:ticket.cmd});
        return true;
      } catch (error) {
        if (session === this.session) this.onError(error.message);
        return false;
      }
    });
    return this.orders;
  }

  clear() {
    this.session = this.info = this.pendingMove = null;
    this.stream?.abort();
    save(this.storage, null);
    this.orders = Promise.resolve();
    this.settings = Promise.resolve();
  }

  async leave() {
    const session = this.session;
    this.clear();
    if (session) await this.request('leave', session).catch(() => {});
  }
}
