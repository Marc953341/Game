const Store = {
  mode: 'local', room: null, tree: {}, ready: false, online: false, cbs: [],

  async connect(room) {
    this.room = room;
    const cfg = window.FIREBASE_CONFIG;
    if (cfg && cfg.apiKey) {
      try { await this._firebase(cfg); return; } catch (e) { console.error('Firebase indisponible, mode local', e); }
    }
    this._local();
  },

  onChange(cb) { this.cbs.push(cb); if (this.ready) cb(this.tree); },
  _emit() { if (this.ready) this.cbs.forEach(cb => cb(this.tree)); },

  write(updates) {
    const clean = {};
    for (const k in updates) clean[k] = updates[k] === undefined ? null : JSON.parse(JSON.stringify(updates[k]));
    return this._w(clean);
  },
  set(path, val) { return this.write({ [path]: val }); },

  async _firebase(cfg) {
    const V = '10.12.2';
    const app = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`);
    const fdb = await import(`https://www.gstatic.com/firebasejs/${V}/firebase-database.js`);
    const db = fdb.getDatabase(app.initializeApp(cfg));
    const base = 'rooms/' + this.room;
    this.mode = 'firebase';
    this._w = (u) => {
      const out = {};
      for (const k in u) out[base + '/' + k] = u[k];
      return fdb.update(fdb.ref(db), out);
    };
    fdb.onValue(fdb.ref(db, '.info/connected'), s => { this.online = !!s.val(); this._emit(); });
    await new Promise(res => {
      fdb.onValue(fdb.ref(db, base), s => {
        this.tree = s.val() || {};
        const first = !this.ready; this.ready = true; this._emit(); if (first) res();
      });
    });
  },

  _local() {
    this.mode = 'local'; this.online = true;
    const K = 'av_local_' + this.room;
    const load = () => { try { this.tree = JSON.parse(localStorage.getItem(K)) || {}; } catch (e) { this.tree = {}; } };
    load();
    let bc = null;
    try { bc = new BroadcastChannel(K); bc.onmessage = () => { load(); this._emit(); }; } catch (e) {}
    addEventListener('storage', e => { if (e.key === K) { load(); this._emit(); } });
    this._w = (u) => {
      for (const p in u) setPath(this.tree, p, u[p]);
      localStorage.setItem(K, JSON.stringify(this.tree));
      if (bc) bc.postMessage(1);
      this._emit();
      return Promise.resolve();
    };
    this.ready = true; this._emit();
  }
};

function setPath(obj, path, val) {
  const parts = path.split('/');
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    if (typeof o[parts[i]] !== 'object' || o[parts[i]] === null) { if (val === null) return; o[parts[i]] = {}; }
    o = o[parts[i]];
  }
  const last = parts[parts.length - 1];
  if (val === null) delete o[last]; else o[last] = val;
}
