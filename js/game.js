(() => {
  const $ = s => document.querySelector(s);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  let T = {}, gender = 'H', busy = false, inGame = false, cur = null;

  let room = AV.getRoom('av_room');
  if (!room) { room = AV.newRoom(); localStorage.setItem('av_room', room); }

  const players = () => AV.list(T.players);
  const level = () => (T.settings && T.settings.level) || 'soft';
  const state = () => T.state || {};
  const playerLevel = nk => (T.levels && T.levels[nk]) || level();

  /* ---------- voix ---------- */
  let voice = null;
  function pickVoice() {
    if (!('speechSynthesis' in window)) return;
    const fr = speechSynthesis.getVoices().filter(v => /^fr/i.test(v.lang));
    const pref = ['google', 'amélie', 'amelie', 'thomas', 'audrey', 'aurélie', 'denise', 'henri', 'julie', 'paul'];
    voice = fr.find(v => /fr-FR/i.test(v.lang) && pref.some(n => v.name.toLowerCase().includes(n))) || fr.find(v => /fr-FR/i.test(v.lang)) || fr[0] || null;
  }
  if ('speechSynthesis' in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
  let lastSpoken = '';
  function speak(text) {
    if (!('speechSynthesis' in window) || (T.settings && T.settings.voice === false)) return;
    lastSpoken = text;
    try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, '').replace(/\s+/g, ' ').trim());
    u.lang = 'fr-FR'; if (voice) u.voice = voice;
    u.rate = Number((T.settings && T.settings.voiceRate) || 1);
    speechSynthesis.speak(u);
    } catch (e) { console.warn('Voix indisponible', e); }
  }

  Store.onChange(t => { T = t; render(); });
  Store.connect(room);

  /* ---------- rendu ---------- */
  function render() {
    const ps = players();
    $('#plist').innerHTML = ps.length
      ? ps.map(p => `<li><span class="g g-${p.g}">${p.g}</span>${AV.esc(p.name)}<button class="x" data-del="${p.id}" aria-label="Retirer">✕</button></li>`).join('')
      : '<li class="empty">Aucun joueur pour l’instant</li>';
    document.querySelectorAll('.lvl').forEach(b => b.classList.toggle('on', b.dataset.l === level()));
    $('#start').disabled = ps.length < 2;
    $('#start').textContent = inGame ? 'Reprendre la partie' : 'Lancer la partie';
    $('#startHint').style.visibility = ps.length < 2 ? 'visible' : 'hidden';
    $('#turnNo').textContent = state().turn ? 'Tour ' + state().turn : '';
    const ok = Store.online;
    $('#conn').innerHTML = `<span class="dot ${ok ? 'on' : 'off'}"></span>${Store.mode === 'firebase' ? (ok ? 'Synchronisé en ligne' : 'Hors ligne') : 'Mode local (même appareil)'} · code <b>${AV.esc(room)}</b>`;
  }

  /* ---------- joueurs ---------- */
  $('#gseg').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    gender = b.dataset.g;
    $('#gseg').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('#addForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#pname').value.trim().replace(/\s+/g, ' ');
    if (!name) return;
    if (players().some(p => AV.nk(p.name) === AV.nk(name))) { $('#pname').select(); return; }
    Store.set('players/' + AV.key(), { name, g: gender, o: Date.now() });
    $('#pname').value = ''; $('#pname').focus();
  });
  $('#plist').addEventListener('click', e => {
    const id = e.target.dataset.del; if (id) Store.set('players/' + id, null);
  });
  document.querySelectorAll('.lvl').forEach(b => b.addEventListener('click', () => Store.set('settings/level', b.dataset.l)));

  /* ---------- navigation ---------- */
  function show(id) { document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id)); }
  $('#start').addEventListener('click', () => {
    if (players().length < 2) return;
    show('s-play');
    if (!inGame) { inGame = true; render(); nextTurn(); }
  });
  $('#btnPlayers').addEventListener('click', () => { if (!busy) { show('s-setup'); render(); } });

  /* ---------- tirage ---------- */
  function pickPlayer(ps) {
    const last = state().playerNk;
    let pool = ps.filter(p => AV.weight(T, p.name) > 0);
    if (!pool.length) pool = ps;
    const noRepeat = pool.filter(p => AV.nk(p.name) !== last);
    if (noRepeat.length) pool = noRepeat;
    return AV.pickWeighted(pool, p => Math.max(AV.weight(T, p.name), 0.0001));
  }

  async function spin(names, final) {
    const box = $('#rBox'), el = $('#rName');
    box.classList.remove('final');
    const order = names.slice().sort(() => Math.random() - .5);
    let delay = 45, i = 0;
    const steps = 20 + Math.floor(Math.random() * 5);
    for (let k = 0; k < steps; k++) {
      let n = order[i++ % order.length];
      if (k === steps - 1 && n === final && order.length > 1) n = order[i++ % order.length];
      el.textContent = n;
      el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
      await sleep(delay); delay *= 1.1;
    }
    el.textContent = final;
    el.classList.remove('tick'); void el.offsetWidth; el.classList.add('tick');
    box.classList.add('final');
    if (navigator.vibrate) navigator.vibrate(60);
    await sleep(1100);
  }

  async function nextTurn() {
    if (busy) return;
    const ps = players();
    if (ps.length < 2) { show('s-setup'); return; }
    busy = true;
    $('#next').classList.remove('show');
    $('#card').classList.remove('flipped');
    $('#stage').className = 'stage drawing';

    const q = AV.list(T.queue).find(it => ps.some(p => AV.nk(p.name) === it.nk));
    const p = q ? ps.find(x => AV.nk(x.name) === q.nk) : pickPlayer(ps);
    const turn = (state().turn || 0) + 1;
    cur = { name: p.name, nk: AV.nk(p.name), g: p.g, qid: q ? q.id : null, turn };
    Store.set('state', { phase: 'draw', turn, player: p.name, playerNk: cur.nk, at: Date.now() });

    await spin(ps.map(x => x.name), p.name);
    $('#who').innerHTML = `<em>${AV.esc(p.name)}</em>,<br>action ou vérité ?`;
    $('#stage').className = 'stage choosing';
    Store.set('state/phase', 'choose');
    busy = false;
  }

  function pickCard(type) {
    const lv = playerLevel(cur.nk), used = T.used || {}, pool = [];
    for (const [id, c] of Object.entries(T.cards || {})) {
      if (c.type !== type || used[id] || c.active === false) continue;
      if (c.level && c.level !== 'all' && c.level !== lv) continue;
      if (c.target && c.target !== cur.nk) continue;
      pool.push({ id, text: c.text, w: c.target ? 4 : 1.5 });
    }
    if (!(T.settings && T.settings.onlyCustom)) {
      BUILTIN[lv][type].forEach((text, i) => {
        const id = `b_${lv}_${type}_${i}`;
        if (!used[id]) pool.push({ id, text, w: 1 });
      });
    }
    return pool.length ? AV.pickWeighted(pool, c => c.w) : null;
  }

  async function choose(type) {
    if (busy || !cur) return;
    busy = true;
    const qi = cur.qid && T.queue && T.queue[cur.qid];
    let text = '', cid = null;
    if (qi) {
      text = type === 'action' ? qi.aText : qi.vText;
      cid = (type === 'action' ? qi.aId : qi.vId) || null;
    }
    if (!text) { const c = pickCard(type); if (c) { text = c.text; cid = c.id; } }
    if (!text) text = type === 'action'
      ? 'Plus de cartes ! Le groupe invente une action pour {joueur}.'
      : 'Plus de cartes ! Le groupe pose la question de son choix à {joueur}.';
    const final = AV.fill(text, cur, players());

    const u = {
      'state/phase': 'card', 'state/choice': type, 'state/text': final, 'state/cardId': cid,
      ['history/' + AV.key()]: { turn: cur.turn, player: cur.name, choice: type, text: final, at: Date.now() }
    };
    if (cid) u['used/' + cid] = true;
    if (cur.qid) u['queue/' + cur.qid] = null;
    Store.write(u);

    const card = $('#card');
    card.className = 'card3d t-' + type;
    $('#cType').textContent = type === 'action' ? 'ACTION' : 'VÉRITÉ';
    $('#cPlayer').textContent = cur.name;
    $('#cText').textContent = final;
    $('#stage').className = 'stage reveal';
    speak(`${cur.name}, ${type === 'action' ? 'action' : 'vérité'}. ${final}`);
    await sleep(80);
    card.classList.add('flipped');
    if (navigator.vibrate) navigator.vibrate([30, 40, 30]);
    await sleep(800);
    $('#next').classList.add('show');
    busy = false;
  }

  document.querySelectorAll('.choice').forEach(b => b.addEventListener('click', () => choose(b.dataset.c)));
  $('#next').addEventListener('click', () => { if ('speechSynthesis' in window) speechSynthesis.cancel(); nextTurn(); });
  $('#replay').addEventListener('click', e => { e.stopPropagation(); if (lastSpoken) speak(lastSpoken); });

  /* ---------- paramètres cachés : appui long sur le logo ---------- */
  function longPress(el, fn) {
    let t;
    el.addEventListener('pointerdown', () => { t = setTimeout(fn, 1200); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => el.addEventListener(ev, () => clearTimeout(t)));
    el.addEventListener('contextmenu', e => e.preventDefault());
  }
  const openSecret = () => {
    $('#roomInput').value = room;
    $('#openPanel').href = 'panneau.html?r=' + encodeURIComponent(room);
    render();
    $('#secret').classList.add('open');
  };
  longPress($('#logo'), openSecret);
  longPress($('#miniLogo'), openSecret);
  $('#closeSecret').addEventListener('click', () => $('#secret').classList.remove('open'));
  $('#secret').addEventListener('click', e => { if (e.target.id === 'secret') $('#secret').classList.remove('open'); });
  $('#saveRoom').addEventListener('click', () => {
    const v = $('#roomInput').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!v || v === room) return;
    localStorage.setItem('av_room', v);
    location.href = location.pathname;
  });
  $('#resetUsed').addEventListener('click', () => {
    if (confirm('Remettre toutes les cartes déjà passées dans le jeu ?')) Store.set('used', null);
  });
})();
