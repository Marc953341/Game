(() => {
  const $ = s => document.querySelector(s);
  const $$ = s => document.querySelectorAll(s);
  let T = {}, cType = 'action', cFilter = 'all', cState = 'all', wKeys = '';

  const players = () => AV.list(T.players);
  const level = () => (T.settings && T.settings.level) || 'soft';
  const used = () => T.used || {};
  const playerLevel = nk => (T.levels && T.levels[nk]) || level();
  const esc = AV.esc;
  const hl = t => esc(t).replace(/\{(joueur|autre_h|autre_f|autre_oppose|autre)\}/g, '<b style="color:var(--yellow)">{$1}</b>');

  function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), 1800); }
  function setOptions(sel, html) { const v = sel.value; sel.innerHTML = html; if ([...sel.options].some(o => o.value === v)) sel.value = v; }

  /* ---------- connexion ---------- */
  let room = AV.getRoom('av_panel_room');
  $('#go').addEventListener('click', () => {
    const v = $('#roomCode').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (v) { localStorage.setItem('av_panel_room', v); start(v); }
  });
  $('#roomCode').addEventListener('keydown', e => { if (e.key === 'Enter') $('#go').click(); });
  $('#logout').addEventListener('click', () => { localStorage.removeItem('av_panel_room'); location.href = location.pathname; });

  function start(code) {
    room = code;
    $('#login').hidden = true; $('#app').hidden = false; $('#nav').hidden = false;
    Store.onChange(t => { T = t; render(); });
    Store.connect(code);
  }

  /* ---------- onglets ---------- */
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-goto]'); if (!b) return;
    $$('.p-tab').forEach(s => s.classList.toggle('active', s.dataset.tab === b.dataset.goto));
    $$('.nav button').forEach(n => n.classList.toggle('on', n.dataset.goto === b.dataset.goto));
    scrollTo(0, 0);
  });

  /* ---------- rendu global ---------- */
  function render() {
    $('#conn').innerHTML = `<span class="dot ${Store.online ? 'on' : 'off'}"></span>${esc(room)}${Store.mode === 'local' ? ' · local' : ''}`;
    renderLive(); renderQueueForm(); renderQueue(); renderCardForm(); renderCards(); renderWeights(); renderSettings();
  }

  /* ---------- direct ---------- */
  function renderLive() {
    const s = T.state || {};
    const el = $('#live');
    el.className = 'live' + (s.phase === 'card' ? ' t-' + s.choice : '');
    const ph = { draw: 'Tirage en cours…', choose: 'Est en train de choisir…', card: s.choice === 'action' ? 'Action' : 'Vérité' }[s.phase] || 'En attente du lancement';
    el.innerHTML = `<div class="ph">${s.turn ? 'Tour ' + s.turn + ' · ' : ''}${ph}</div>
      <div class="pl">${esc(s.player || '—')}</div>
      ${s.phase === 'card' ? `<div class="tx">${esc(s.text)}</div>` : ''}`;
    const q = AV.list(T.queue);
    $('#liveQueue').innerHTML = q.length ? q.map((it, i) => queueItem(it, i, false)).join('') : '<li class="empty">Aucun tour forcé : tirage selon les chances.</li>';
    const h = AV.list(T.history, 'at').reverse().slice(0, 20);
    $('#history').innerHTML = h.length ? h.map(it => `<li class="item"><span class="num">${it.turn || ''}</span><div class="body"><b>${esc(it.player)}</b> <span class="pill ${it.choice}">${AV.TYPES[it.choice]}</span><div class="qline">${esc(it.text)}</div></div></li>`).join('') : '<li class="empty">Rien pour l’instant.</li>';
    const b = $('#qBadge'); b.hidden = !q.length; b.textContent = q.length;
  }

  /* ---------- file forcée ---------- */
  const isPresent = nk => players().some(p => AV.nk(p.name) === nk);
  function queueItem(it, i, actions) {
    const line = (lbl, t) => `<div class="qline">${lbl} : ${t ? '<b>' + hl(t) + '</b>' : '<i>au hasard</i>'}</div>`;
    return `<li class="item"><span class="num">${i + 1}</span><div class="body"><b>${esc(it.name)}</b>${isPresent(it.nk) ? '' : ' <span class="pill warn">pas dans la partie</span>'}
      ${line('Action', it.aText)}${line('Vérité', it.vText)}</div>
      ${actions ? `<div class="acts"><button class="btn sm" data-up="${it.id}">↑</button><button class="btn sm" data-down="${it.id}">↓</button><button class="btn sm danger" data-qdel="${it.id}">✕</button></div>` : ''}</li>`;
  }
  function qTargetNk() {
    const v = $('#qPlayer').value;
    return v === '__other' ? AV.nk($('#qPlayerOther').value) : v;
  }
  function cardOptions(type, nk) {
    const u = used(), lv = playerLevel(nk);
    const ok = AV.list(T.cards).filter(c => c.type === type && !u[c.id] && (!c.target || c.target === nk) && (!c.level || c.level === 'all' || c.level === lv));
    const mine = ok.filter(c => c.active !== false), off = ok.filter(c => c.active === false);
    const builtin = (T.settings && T.settings.onlyCustom) ? [] : BUILTIN[lv][type].map((t, i) => ({ id: `b_${lv}_${type}_${i}`, text: t })).filter(c => !u[c.id]);
    const opt = c => `<option value="${c.id}">${esc(c.text.length > 70 ? c.text.slice(0, 68) + '…' : c.text)}</option>`;
    return `<option value="">🎲 Carte au hasard</option><option value="__new">✏️ Écrire une carte…</option>`
      + (mine.length ? `<optgroup label="Mes cartes">${mine.map(opt).join('')}</optgroup>` : '')
      + (off.length ? `<optgroup label="Mes cartes inactives">${off.map(opt).join('')}</optgroup>` : '')
      + (builtin.length ? `<optgroup label="Cartes intégrées (${AV.LEVELS[lv]})">${builtin.map(opt).join('')}</optgroup>` : '');
  }
  function renderQueueForm() {
    setOptions($('#qPlayer'), players().map(p => `<option value="${AV.nk(p.name)}">${esc(p.name)}</option>`).join('') + '<option value="__other">Autre nom…</option>');
    $('#qPlayerOther').hidden = $('#qPlayer').value !== '__other';
    const nk = qTargetNk();
    setOptions($('#qA'), cardOptions('action', nk));
    setOptions($('#qV'), cardOptions('verite', nk));
    $('#qAText').hidden = $('#qA').value !== '__new';
    $('#qVText').hidden = $('#qV').value !== '__new';
  }
  ['#qPlayer', '#qA', '#qV'].forEach(s => $(s).addEventListener('change', renderQueueForm));
  $('#qPlayerOther').addEventListener('input', renderQueueForm);

  function cardText(id) {
    if (!id) return '';
    if (id.startsWith('b_')) { const [, lv, type, i] = id.split('_'); return (BUILTIN[lv] && BUILTIN[lv][type] && BUILTIN[lv][type][+i]) || ''; }
    return (T.cards && T.cards[id] && T.cards[id].text) || '';
  }
  function readChoice(sel, ta) {
    if (sel.value === '__new') return { id: null, text: AV.dots(ta.value.trim()) };
    return { id: sel.value || null, text: cardText(sel.value) };
  }
  $('#qAdd').addEventListener('click', () => {
    const sel = $('#qPlayer').value;
    const name = sel === '__other' ? $('#qPlayerOther').value.trim() : (players().find(p => AV.nk(p.name) === sel) || {}).name;
    if (!name) return toast('Choisis un joueur');
    const a = readChoice($('#qA'), $('#qAText')), v = readChoice($('#qV'), $('#qVText'));
    Store.set('queue/' + AV.key(), { name, nk: AV.nk(name), aId: a.id, aText: a.text, vId: v.id, vText: v.text, o: Date.now() });
    $('#qAText').value = ''; $('#qVText').value = ''; $('#qA').value = ''; $('#qV').value = '';
    renderQueueForm();
    toast('Tour ajouté à la file');
  });

  function renderQueue() {
    const q = AV.list(T.queue);
    $('#queueList').innerHTML = q.length ? q.map((it, i) => queueItem(it, i, true)).join('') : '<li class="empty">File vide.</li>';
  }
  $('#queueList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const q = AV.list(T.queue);
    if (b.dataset.qdel) return Store.set('queue/' + b.dataset.qdel, null);
    const id = b.dataset.up || b.dataset.down, i = q.findIndex(x => x.id === id), j = b.dataset.up ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= q.length) return;
    Store.write({ ['queue/' + q[i].id + '/o']: q[j].o, ['queue/' + q[j].id + '/o']: q[i].o });
  });

  /* ---------- cartes ---------- */
  $('#cType').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    cType = b.dataset.v; $$('#cType button').forEach(x => x.classList.toggle('on', x === b));
  });
  $('#chips').addEventListener('click', e => {
    const ins = e.target.dataset.ins; if (!ins) return;
    const ta = $('#cText'), s = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, s) + ins + ' ' + ta.value.slice(ta.selectionEnd ?? s);
    ta.focus(); ta.selectionStart = ta.selectionEnd = s + ins.length + 1;
  });
  function renderCardForm() {
    setOptions($('#cTarget'), '<option value="">Tout le monde</option>' + players().map(p => `<option value="${AV.nk(p.name)}">${esc(p.name)}</option>`).join('') + '<option value="__other">Autre nom…</option>');
    $('#cTargetOther').hidden = $('#cTarget').value !== '__other';
  }
  $('#cTarget').addEventListener('change', renderCardForm);
  $('#cAdd').addEventListener('click', () => {
    const text = AV.dots($('#cText').value.trim());
    if (!text) return toast('Écris le texte de la carte');
    let target = $('#cTarget').value, targetName = '';
    if (target === '__other') { targetName = $('#cTargetOther').value.trim(); if (!targetName) return toast('Indique le nom'); target = AV.nk(targetName); }
    else if (target) targetName = (players().find(p => AV.nk(p.name) === target) || {}).name || '';
    const active = !$('#cInactive').checked;
    Store.set('cards/' + AV.key(), { type: cType, text, target, targetName, level: $('#cLevel').value, active, o: Date.now() });
    $('#cText').value = '';
    toast(active ? 'Carte ajoutée' : 'Carte ajoutée (inactive)');
  });
  $('#cFilter').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    cFilter = b.dataset.v; $$('#cFilter button').forEach(x => x.classList.toggle('on', x === b)); renderCards();
  });
  $('#cState').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    cState = b.dataset.v; $$('#cState button').forEach(x => x.classList.toggle('on', x === b)); renderCards();
  });
  $('#activateAll').addEventListener('click', () => {
    const upd = {};
    AV.list(T.cards).filter(c => c.active === false).forEach(c => { upd['cards/' + c.id + '/active'] = true; });
    Store.write(upd); toast('Cartes activées');
  });

  function renderCards() {
    const u = used(), all = AV.list(T.cards).reverse();
    const st = c => u[c.id] ? 'used' : c.active === false ? 'inactive' : 'active';
    const shown = all.filter(c => (cFilter === 'all' || c.type === cFilter) && (cState === 'all' || st(c) === cState));
    const usedMine = all.filter(c => u[c.id]).length, offMine = all.filter(c => st(c) === 'inactive').length;
    $('#activateAll').hidden = !offMine;
    const lv = level();
    const bLeft = ['action', 'verite'].map(t => BUILTIN[lv][t].filter((_, i) => !u[`b_${lv}_${t}_${i}`]).length);
    $('#cCount').textContent = `Mes cartes : ${all.length - usedMine - offMine} en jeu, ${offMine} inactive(s), ${usedMine} passée(s) · Intégrées (${AV.LEVELS[lv]}) : ${bLeft[0]} actions, ${bLeft[1]} vérités restantes${T.settings && T.settings.onlyCustom ? ' (désactivées)' : ''}`;
    $('#cardList').innerHTML = shown.length ? shown.map(c => `<li class="item ${u[c.id] ? 'used' : ''} ${c.active === false ? 'off' : ''}"><div class="body">${hl(c.text)}
      <div class="meta"><span class="pill ${c.type}">${AV.TYPES[c.type]}</span>${c.target ? `<span class="pill target">🎯 ${esc(c.targetName || c.target)}</span>` : ''}${c.level && c.level !== 'all' ? `<span class="pill">${AV.LEVELS[c.level]}</span>` : ''}${u[c.id] ? '<span class="pill">passée</span>' : ''}${c.active === false ? '<span class="pill warn">inactive</span>' : ''}</div></div>
      <div class="acts">${u[c.id] ? `<button class="btn sm" data-reuse="${c.id}">↺</button>` : `<button class="btn sm ${c.active === false ? 'on-btn' : ''}" data-toggle="${c.id}">${c.active === false ? 'Activer' : 'Pause'}</button>`}<button class="btn sm danger" data-cdel="${c.id}">✕</button></div></li>`).join('')
      : '<li class="empty">Aucune carte perso ici.</li>';
  }
  $('#cardList').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.cdel) Store.write({ ['cards/' + b.dataset.cdel]: null, ['used/' + b.dataset.cdel]: null });
    if (b.dataset.reuse) Store.set('used/' + b.dataset.reuse, null);
    if (b.dataset.toggle) { const c = T.cards[b.dataset.toggle]; Store.set('cards/' + b.dataset.toggle + '/active', c.active === false); }
  });
  $('#exportBtn').addEventListener('click', () => {
    const data = AV.list(T.cards).map(({ id, ...c }) => c);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'mes-cartes.json'; a.click();
  });
  $('#importFile').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    try {
      const arr = JSON.parse(await f.text()); const u = {};
      arr.forEach((c, i) => { if (c && c.text && (c.type === 'action' || c.type === 'verite')) u['cards/' + AV.key() + i] = { type: c.type, text: c.text, target: c.target || '', targetName: c.targetName || '', level: c.level || 'all', active: c.active !== false, o: Date.now() + i }; });
      Store.write(u); toast(Object.keys(u).length + ' carte(s) importée(s)');
    } catch (err) { toast('Fichier invalide'); }
    e.target.value = '';
  });

  /* ---------- probabilités ---------- */
  function renderWeights() {
    const ps = players(), box = $('#weights');
    const keys = ps.map(p => p.id).join();
    if (keys !== wKeys) {
      wKeys = keys;
      box.innerHTML = ps.length ? ps.map(p => `<div class="wrow" data-nk="${AV.nk(p.name)}"><div class="top"><span class="nm"><span class="g g-${p.g}" style="font-size:11px;width:22px;height:22px;border-radius:50%;display:grid;place-items:center">${p.g}</span>${esc(p.name)}</span><span class="pct"></span></div>
        <input type="range" min="0" max="5" step="0.5">
        <div class="lbl2" style="margin:10px 0 6px">Cartes</div>
        <div class="seg plv"><button data-lv="">Partie</button><button data-lv="soft">Soft</button><button data-lv="epice">Épicé</button></div></div>`).join('') : '<p class="empty">Les joueurs apparaîtront ici dès qu’ils sont ajoutés dans le jeu.</p>';
    }
    const total = ps.reduce((s, p) => s + AV.weight(T, p.name), 0);
    box.querySelectorAll('.wrow').forEach(row => {
      const p = ps.find(x => AV.nk(x.name) === row.dataset.nk); if (!p) return;
      const w = AV.weight(T, p.name), r = row.querySelector('input');
      if (document.activeElement !== r) r.value = w;
      row.querySelector('.pct').textContent = `×${w} · ${total ? Math.round(w / total * 100) : 0}%`;
      const pl = (T.levels && T.levels[row.dataset.nk]) || '';
      row.querySelectorAll('.plv button').forEach(b => {
        b.classList.toggle('on', b.dataset.lv === pl);
        if (!b.dataset.lv) b.textContent = 'Partie (' + AV.LEVELS[level()] + ')';
      });
    });
  }
  $('#weights').addEventListener('input', e => {
    const row = e.target.closest('.wrow'); if (!row) return;
    Store.set('weights/' + row.dataset.nk, Number(e.target.value));
  });
  $('#weights').addEventListener('click', e => {
    const b = e.target.closest('.plv button'); if (!b) return;
    Store.set('levels/' + b.closest('.wrow').dataset.nk, b.dataset.lv || null);
  });
  $('#resetW').addEventListener('click', () => Store.set('weights', null));

  /* ---------- réglages ---------- */
  function renderSettings() {
    $$('#sLevel button').forEach(b => b.classList.toggle('on', b.dataset.v === level()));
    $('#onlyCustom').checked = !!(T.settings && T.settings.onlyCustom);
    $('#sVoice').checked = !(T.settings && T.settings.voice === false);
    const r = Number((T.settings && T.settings.voiceRate) || 1);
    if (document.activeElement !== $('#sRate')) $('#sRate').value = r;
    $('#sRateV').textContent = '×' + r.toFixed(2);
  }
  $('#sLevel').addEventListener('click', e => { const b = e.target.closest('button'); if (b) Store.set('settings/level', b.dataset.v); });
  $('#onlyCustom').addEventListener('change', e => Store.set('settings/onlyCustom', e.target.checked));
  $('#sVoice').addEventListener('change', e => Store.set('settings/voice', e.target.checked));
  $('#sRate').addEventListener('input', e => Store.set('settings/voiceRate', Number(e.target.value)));
  $('#sResetUsed').addEventListener('click', () => { if (confirm('Remettre toutes les cartes passées en jeu ?')) { Store.set('used', null); toast('Cartes remises en jeu'); } });
  $('#sClearHist').addEventListener('click', () => { if (confirm('Effacer l’historique ?')) Store.set('history', null); });
  if (room) start(room);
})();
