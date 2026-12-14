const AV = {
  GENDERS: { H: 'Homme', F: 'Femme', A: 'Autre' },
  TYPES: { action: 'Action', verite: 'Vérité' },
  LEVELS: { soft: 'Soft', epice: 'Épicé' },

  nk(s) {
    return (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
      .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'x';
  },
  key() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); },
  esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  list(obj, field = 'o') {
    return Object.entries(obj || {}).map(([id, v]) => ({ id, ...v })).sort((a, b) => (a[field] || 0) - (b[field] || 0));
  },
  pickWeighted(items, w) {
    const total = items.reduce((s, it) => s + w(it), 0);
    if (total <= 0) return items[Math.floor(Math.random() * items.length)];
    let r = Math.random() * total;
    for (const it of items) { r -= w(it); if (r <= 0) return it; }
    return items[items.length - 1];
  },
  weight(tree, name) {
    const v = tree.weights && tree.weights[AV.nk(name)];
    return v == null ? 1 : Number(v);
  },
  // "... doit compter" -> "{joueur} doit compter"
  dots(text) { return text.replace(/(^|\s)(\.\.\.|…)(?=\s|$|[,!?])/g, '$1{joueur}'); },

  fill(text, cur, players) {
    const others = players.filter(p => AV.nk(p.name) !== cur.nk);
    const cache = {};
    const get = tok => {
      if (cache[tok]) return cache[tok];
      let pool = others;
      if (tok === 'autre_h') pool = others.filter(p => p.g === 'H');
      if (tok === 'autre_f') pool = others.filter(p => p.g === 'F');
      if (tok === 'autre_oppose') pool = cur.g === 'H' ? others.filter(p => p.g === 'F') : cur.g === 'F' ? others.filter(p => p.g === 'H') : others;
      if (!pool.length) pool = others;
      const taken = Object.values(cache);
      const free = pool.filter(p => !taken.includes(p.name));
      const src = free.length ? free : pool;
      cache[tok] = src.length ? src[Math.floor(Math.random() * src.length)].name : "quelqu'un";
      return cache[tok];
    };
    return text.replace(/\{(joueur|autre_h|autre_f|autre_oppose|autre)\}/g, (m, t) => t === 'joueur' ? cur.name : get(t));
  },

  getRoom(storageKey) {
    const url = new URLSearchParams(location.search).get('r');
    if (url) { localStorage.setItem(storageKey, url.toUpperCase()); return url.toUpperCase(); }
    return localStorage.getItem(storageKey);
  },
  newRoom() {
    const c = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    return Array.from({ length: 6 }, () => c[Math.floor(Math.random() * c.length)]).join('');
  }
};
