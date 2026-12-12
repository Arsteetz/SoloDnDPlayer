// =====================================================================
// 🗺️ MAP PREP: prepared maps for fights (README "Map Prep", Product Definition December 2026)
// ---------------------------------------------------------------------
// A tab of its own where a fight's map is built ahead of time and kept in a library:
//   layout   the play map's own ⚙️ Set up (picture, grid, light, walls, wall lines, doors, Difficult terrain, deep water,
//            slippery ice), on the same board (js/map.js BattleMap.prepEdit, js/terrain.js, js/doors.js)
//   marks    one per square, kept on the map as marks["x,y"]:
//            { k: 'pc', n }                  🟦 party start (heroes take them in party order: n)
//            { k: 'foe', n, monster }        🟥 enemy start, optionally with the monster it brings
//            { k: 'trap', key, tier, hidden } 🪤 a DMG sample trap (js/traps.js)
//            { k: 'fire' }                   🔥 burning ground (js/hazards.js Hazards.ignite)
//            { k: 'loot', text }             🎁 coins and items, comma separated
// A prepared map is played as a fresh copy among 🎲 Play's maps (id "prep:<id>"): Start Combat with the map picked in
// its 🗺️ picker, or ▶ Play this map. Foes on the table stay (a scene pack fight's); with none, the 🟥 starts' monsters
// are added. Foes of one stat block brought by a prepared map share one Initiative roll (initGroup).
// In play: a hero who ends a move on a trap springs it (hidden ones are not drawn until found or sprung), on fire
// starts Burning (foes too), on loot picks it up. 🔎 Search / 🧐 Study in the map header look for hidden traps.
// shortcut: marks go off where a move ends, not on squares a move passes through; upgrade with a path hook in js/terrain.js.
// Option 3: a prepared map can be linked to a scene pack encounter ("enc:<pack>:<encounter>") or a site's area
// ("area:<pack>:<scene>"); Battle.loadEncounter of that fight loads the map. Export / Import: <name>.map.json.
// Kept in localStorage soloDndMapPrep { maps: { id: map } }; pictures in the map picture store (IndexedDB soloDndMap,
// key "prepimg:<id>"), so Full Backup, Restore and Delete All Data include them.
//   MapPrep.list(), create(opts), fromPlay(mapId), copy(id), remove(id), edit(id), close(), tool(), setTool(k),
//   paint(x, y), load(id, opts), linkOf(ref), setLink(id, ref), exportMap(id), importData(obj), search(kind)
// =====================================================================
(function () {
  if (!window.BattleMap || !window.Battle) return;
  const MP = window.MapPrep = {};
  const M = window.BattleMap, B = window.Battle, KEY = 'soloDndMapPrep';
  const ICON = { pc: '🟦', foe: '🟥', trap: '🪤', fire: '🔥', loot: '🎁' };
  const TIERS = ['levels 1-4', 'levels 5-10', 'levels 11-16', 'levels 17-20'];
  const who = () => ($('charName') && $('charName').value) || 'You';
  const clone = o => JSON.parse(JSON.stringify(o));
  let L = load();
  let editing = null, tool = '', stroke = null;
  let cur = null, sel = null, picked = null, linkCache = null;   // UI-09: the keyboard's square cursor, the marker picked in the side panel, the map picked in the library
  const opt = { monster: '', trap: 'pit', tier: 0, hidden: true, loot: '', light: 'bright' };
  function load() {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    return s && s.maps && typeof s.maps === 'object' ? s : { maps: {} };
  }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(L)); return true; } catch (e) { logMsg('⚠️ The prepared maps could not be saved in this browser (storage full?).'); return false; } }
  MP.saveDraft = () => { if (editing && L.maps[editing]) { L.maps[editing].updated = Date.now(); store(); const lib = $('mapPrepLib'); if (lib) lib.innerHTML = libHTML(); side(); } };
  MP.list = () => Object.values(L.maps).sort((a, b) => String(a.name).localeCompare(String(b.name)));
  MP.get = id => L.maps[id] || null;
  const newId = () => { let id; do { id = 'p' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36); } while (L.maps[id]); return id; };
  const blank = (name, cols, rows) => ({ name: name || 'Prepared map', tags: '', cell: 50, ox: 0, oy: 0, zoom: 1, cols, rows, tokens: {}, light: {}, terrain: {}, edges: {}, marks: {}, hasImg: false });
  const n = (v, lo, hi, d) => { v = parseInt(v); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };

  // ---------- pictures ----------
  const getPic = k => mapPictures('readonly', s => s.get(k)).catch(() => null);   // js/party.js: the map picture store
  const putPic = (k, v) => mapPictures('readwrite', s => s.put(v, k));
  const delPic = k => mapPictures('readwrite', s => s.delete(k)).catch(() => {});
  const picKey = id => 'prepimg:' + id;

  // ---------- the library ----------
  MP.create = (o = {}) => {
    const id = newId(); L.maps[id] = Object.assign(blank(String(o.name || '').trim() || `Prepared map ${Object.keys(L.maps).length + 1}`, n(o.cols, 1, 200, 30), n(o.rows, 1, 200, 20)), { id, imgKey: picKey(id), updated: Date.now() });
    store(); render(); return id;
  };
  // The layout of one of 🎲 Play's maps (picture, grid, light, walls, doors, terrain), without its tokens.
  MP.fromPlay = async mapId => {
    const src = M.all().maps[mapId]; if (!src) return null;
    const id = newId(), m = Object.assign(blank(src.name, src.cols, src.rows), clone({ cell: src.cell, ox: src.ox, oy: src.oy, zoom: src.zoom, light: src.light || {}, terrain: src.terrain || {}, edges: src.edges || {}, doors: src.doors || {} }), { id, imgKey: picKey(id), hasImg: false, updated: Date.now() });
    if (src.hasImg) { const v = await getPic(src.imgKey || ('image:' + mapId)); if (v) { try { await putPic(picKey(id), v); m.hasImg = true; } catch (e) { logMsg('⚠️ The map picture could not be copied.'); } } }
    L.maps[id] = m; store(); render(); return id;
  };
  MP.copy = async id => {
    const src = L.maps[id]; if (!src) return null;
    const nid = newId(), m = Object.assign(clone(src), { id: nid, name: `${src.name} (copy)`, imgKey: picKey(nid), updated: Date.now() }); delete m.link;
    if (src.hasImg) { const v = await getPic(picKey(id)); if (v) await putPic(picKey(nid), v).catch(() => { m.hasImg = false; }); else m.hasImg = false; }
    L.maps[nid] = m; store(); render(); return nid;
  };
  MP.remove = (id, sure) => {
    const m = L.maps[id]; if (!m) return false;
    if (!sure) {   // A11Y-12: the app's own dialog, naming the map
      openModal('Delete this map?', `<p>Delete the prepared map <strong>${esc(m.name)}</strong>? Its play copy on Play stays. This cannot be undone.</p>
        <div class="inline-group" style="margin-top:12px"><button class="primary" onclick="closeModal(); MapPrep.remove('${id}', true)">Delete ${esc(m.name)}</button><button class="ghost" onclick="closeModal()">Keep it</button></div>`);
      return false;
    }
    if (editing === id) MP.close();
    if (picked === id) picked = null;
    delete L.maps[id]; store(); delPic(picKey(id)); render(); return true;
  };
  MP.rename = (id, k, v) => { const m = L.maps[id]; if (!m) return; v = String(v || '').trim(); if (k === 'name' && !v) return; m[k] = v; m.updated = Date.now(); store(); render(); };

  // ---------- the editor (the play map's board, js/map.js prep mode) ----------
  MP.edit = id => {
    if (!L.maps[id]) return false;
    if (S.combat && S.combat.active) { logMsg('🚫 Map Prep: finish the fight first (the board is in use).'); render(); return false; }
    const m = L.maps[id]; ['tokens', 'light', 'terrain', 'edges', 'marks'].forEach(k => { if (!m[k] || typeof m[k] !== 'object') m[k] = {}; });
    editing = picked = id; tool = ''; cur = null; sel = null; M.prepEdit(m); render(); return true;
  };
  MP.close = () => { if (!editing) return; editing = null; tool = ''; cur = null; sel = null; M.prepEdit(null); render(); };
  // A library card: open it in the editor (or, while a fight runs, show its Play, Copy, Export and Delete)
  MP.pick = id => { if (!L.maps[id]) return; picked = id; keep(() => { if (editing !== id && !(S.combat && S.combat.active)) MP.edit(id); else render(); }); };
  MP.editing = () => editing;
  MP.tool = () => (editing ? tool : '');
  const redraw = () => { if (M._ && M._.rebuild) M._.rebuild(); M.update(); };
  MP.setTool = k => {
    tool = ICON[k] || k === 'erase' ? k : '';
    if (tool) { const g = M.all(); g.brush = ''; g.tbrush = ''; }   // one brush at a time: the light and terrain brushes go off
    redraw();
  };
  MP.setOpt = (k, v) => { opt[k] = k === 'hidden' ? !!v : k === 'tier' ? n(v, 0, 3, 0) : String(v || ''); if (k === 'trap' || k === 'tier' || k === 'hidden') keep(redraw); };
  // A redraw replaces the tool rows: the control that had the keyboard gets it back (data-f names it)
  function keep(fn) {
    const a = document.activeElement, f = a && a.dataset && a.dataset.f;
    fn(); if (f) { const b = document.querySelector(`#tab-mapprep [data-f="${f}"]`); if (b) b.focus(); }
  }
  // The Layout row (UI-09): Picture and grid is "no brush"; Light and the terrain brushes are the play map's own
  MP.layoutTool = () => { if (!editing || tool) return ''; const tb = window.Terrain && Terrain.brush(); if (tb) return tb; return M.all().brush ? 'light' : 'grid'; };
  MP.layout = k => keep(() => {
    if (k === 'light') { M.setBrush(opt.light); return; }
    if (k !== 'grid' && window.Terrain) { Terrain.setBrush(k); return; }
    tool = ''; const g = M.all(); g.brush = ''; g.tbrush = ''; redraw();
  });
  MP.pickTool = k => keep(() => MP.setTool(k));
  MP.setLight = v => { opt.light = v || 'bright'; keep(() => M.setBrush(opt.light)); };
  // picking a light or terrain brush puts the prep tool away
  const wrapObj = (o, name, fn) => { if (o && typeof o[name] === 'function') { const f = o[name]; o[name] = (...a) => fn(f, a); } };
  wrapObj(M, 'setBrush', (f, a) => { if (a[0]) tool = ''; return f(...a); });
  if (window.Terrain) wrapObj(Terrain, 'setBrush', (f, a) => { if (a[0]) tool = ''; return f(...a); });
  MP.paintStart = () => { stroke = null; };
  // One square with the prep tool. The first square of a stroke decides: place (empty or another mark) or take away (the same mark).
  MP.paint = (x, y) => {
    const m = editing && L.maps[editing]; if (!m || !tool) return false;
    if (x < 0 || y < 0 || x >= m.cols || y >= m.rows) return false;
    const k = x + ',' + y, cur = m.marks[k];
    if (!stroke) stroke = { add: tool !== 'erase' && !(cur && cur.k === tool) };
    if (!stroke.add) { if (!cur || (tool !== 'erase' && cur.k !== tool)) return false; delete m.marks[k]; return true; }
    const seq = Object.values(m.marks).reduce((a, x) => Math.max(a, x.n || 0), 0) + 1;
    const mk = tool === 'pc' ? { k: 'pc', n: seq } : tool === 'foe' ? { k: 'foe', n: seq, monster: opt.monster.trim() } : tool === 'trap' ? { k: 'trap', key: opt.trap, tier: opt.tier, hidden: opt.hidden }
      : tool === 'loot' ? { k: 'loot', text: opt.loot.trim() || 'Loot' } : { k: 'fire' };
    if (cur && JSON.stringify(Object.assign({}, cur, { n: mk.n })) === JSON.stringify(mk)) return false;
    m.marks[k] = mk; return true;
  };
  const trapName = mk => ((window.Traps && Traps.LIST[mk.key]) || { name: 'Trap' }).name;
  const markTitle = mk => mk.k === 'pc' ? 'Party start' : mk.k === 'foe' ? `Enemy start${mk.monster ? ': ' + mk.monster : ''}` : mk.k === 'trap' ? `${trapName(mk)} (${TIERS[mk.tier] || ''}${mk.hidden ? ', hidden' : ''})` : mk.k === 'fire' ? 'Fire hazard: burning ground' : `Loot: ${mk.text}`;
  // The marks on the board. edit: every mark (Map Prep); play: hazards, loot not taken, and traps in sight or found.
  MP.markersHTML = (st, edit) => {
    const marks = st && st.marks; if (!marks) return '';
    const px = v => v * st.cell * st.zoom, L0 = x => (st.ox + x * st.cell) * st.zoom, U0 = y => (st.oy + y * st.cell) * st.zoom;
    const pcN = {}; Object.entries(marks).filter(([, m]) => m.k === 'pc').sort((a, b) => a[1].n - b[1].n).forEach(([k], i) => { pcN[k] = i + 1; });
    return Object.entries(marks).map(([k, mk]) => {
      const [x, y] = k.split(',').map(Number); if (x >= st.cols || y >= st.rows) return '';
      let cls = 'bm-mark mk-' + mk.k, txt = ICON[mk.k] || '?', click = '';
      if (!edit) {
        if (mk.k === 'pc' || mk.k === 'foe' || (mk.k === 'loot' && mk.taken)) return '';
        if (mk.k === 'trap') { if (mk.hidden && !mk.found && !mk.state) return ''; if (trapSpent(mk)) cls += ' spent'; click = ` onclick="MapPrep.trapClick('${k}')"`; }
      } else {
        if (mk.k === 'pc') txt += `<b>${pcN[k]}</b>`;
        if (mk.k === 'foe' && mk.monster) txt += `<b>${esc(mk.monster.slice(0, 3))}</b>`;
        if (mk.k === 'trap' && mk.hidden) cls += ' hidden';
      }
      if (edit && sel === k) cls += ' sel';
      return `<div class="${cls}"${click} title="${esc(markTitle(mk))}" style="left:${L0(x)}px;top:${U0(y)}px;width:${px(1)}px;height:${px(1)}px;font-size:${Math.max(10, px(1) * 0.42)}px">${txt}</div>`;
    }).join('') + (edit ? cursorHTML(st) : '');
  };
  // The two tool rows over the board (UI-09): each a radio group, the picked tool gold. Arrow keys move along a row.
  const LAYOUT = [['grid', 'Picture and grid'], ['light', 'Light'], ['wall', 'Walls'], ['edge', 'Wall lines'], ['door', 'Doors'], ['difficult', 'Difficult'], ['water', 'Water'], ['ice', 'Ice'], ['erase', 'Erase']];
  const PREP = [['pc', 'Party start'], ['foe', 'Enemy start'], ['trap', 'Trap'], ['fire', 'Fire'], ['loot', 'Loot'], ['erase', 'Erase marker']];
  const LIGHTS = [['bright', 'Bright'], ['dim', 'Dim'], ['dark', 'Dark'], ['heavy', 'Heavily obscured'], ['clear', 'Erase light']];
  const TIP = { pc: 'A square a hero starts on (heroes take them in party order)', foe: 'A square a foe starts on. With a monster: that foe is added when the map is played with no foes on the table', trap: 'A DMG sample trap', fire: 'Burning ground: whoever ends a move there starts Burning', loot: 'What lies there: picked up by the hero who ends a move on it', erase: 'Take away the marker on a square' };
  const radios = (id, label, list, on, fn) => {
    const has = list.some(x => x[0] === on);
    return `<span class="mp-rlabel" id="${id}">${label}</span><div class="mp-seg" role="radiogroup" aria-labelledby="${id}" onkeydown="MapPrep.radioKeys(event)">${list.map(([k, l], i) => `<button type="button" role="radio" aria-checked="${on === k}" tabindex="${on === k || (!has && i === 0) ? 0 : -1}" data-f="${id}-${k}" onclick="MapPrep.${fn}('${k}')"${fn === 'pickTool' ? ` title="${TIP[k]}"` : ''}>${l}</button>`).join('')}</div>`;
  };
  MP.radioKeys = ev => {
    const list = [...ev.currentTarget.querySelectorAll('[role="radio"]')], i = list.indexOf(document.activeElement); if (i < 0) return;
    const k = ev.key, nn = list.length, j = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % nn : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + nn) % nn : k === 'Home' ? 0 : k === 'End' ? nn - 1 : -1;
    if (j < 0) return; ev.preventDefault(); ev.stopPropagation(); list[j].focus(); list[j].click();
  };
  const sw = (on, f, click, label) => `<button type="button" class="mp-switch" role="switch" aria-checked="${on}" data-f="${f}" onclick="${click}"><span class="mp-knob" aria-hidden="true"></span>${label}</button>`;
  MP.toolsHTML = () => {
    const lay = MP.layoutTool();
    const traps = window.Traps ? Object.keys(Traps.LIST).map(k => `<option value="${k}" ${opt.trap === k ? 'selected' : ''}>${esc(Traps.LIST[k].name)}</option>`).join('') : '';
    const extra = tool === 'foe' ? `<label class="mp-opt">Monster it brings <input type="text" list="monsterList" data-f="opt-monster" placeholder="optional" value="${esc(opt.monster)}" onchange="MapPrep.setOpt('monster', this.value)"></label>`
      : tool === 'trap' ? `<label class="mp-opt">Trap to place <select data-f="opt-trap" onchange="MapPrep.setOpt('trap', this.value)">${traps}</select></label>
        <label class="mp-opt">Party level <select data-f="opt-tier" onchange="MapPrep.setOpt('tier', this.value)">${TIERS.map((l, i) => `<option value="${i}" ${opt.tier === i ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${sw(opt.hidden, 'opt-hidden', `MapPrep.setOpt('hidden', ${!opt.hidden})`, 'Hidden')}`
      : tool === 'loot' ? `<label class="mp-opt">What lies there <input type="text" data-f="opt-loot" placeholder="50 gp, Potion of Healing" value="${esc(opt.loot)}" onchange="MapPrep.setOpt('loot', this.value)"></label>`
      : lay === 'light' ? `<label class="mp-opt">Light to paint <select data-f="opt-light" onchange="MapPrep.setLight(this.value)">${LIGHTS.map(([v, l]) => `<option value="${v}" ${M.all().brush === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : '';
    return `<div class="mp-tools">
      <div class="mp-trow">${radios('mpLayL', 'Layout', LAYOUT, lay, 'layout')}</div>
      <div class="mp-trow">${radios('mpPrepL', 'Prep', PREP, tool, 'pickTool')}${extra ? `<span class="mp-extra">${extra}</span>` : ''}</div></div>`;
  };
  // The line under the board: what a click does now, and the keyboard way (2.1.1, 2.5.7)
  const COLS = x => { let s = ''; x++; while (x > 0) { const r = (x - 1) % 26; s = String.fromCharCode(65 + r) + s; x = Math.floor((x - 1) / 26); } return s; };
  const sqName = (x, y) => `${COLS(x)}${y + 1}`;
  MP.hintHTML = () => {
    const lay = MP.layoutTool(), lname = (LAYOUT.find(x => x[0] === lay) || [])[1];
    const what = tool ? (tool === 'erase' ? 'Click a marker to take it away.' : `Click a square to place a <strong>${esc(PREP.find(x => x[0] === tool)[1].toLowerCase())}</strong>. Click it again to remove it. Drag to place along a line.`)
      : lay === 'grid' ? 'Set the picture and grid here, or pick a tool to draw.' : `Click or drag to paint <strong>${esc(lname.toLowerCase())}</strong>.`;
    const keys = lay === 'edge' || lay === 'door' ? 'Enter puts it on the top side of the square, Shift+Enter on its left side' : 'Enter uses the tool';
    return `<p class="mp-hint" id="mpHint"><span>${what}</span> <span class="muted">Keyboard: Tab to the map, then the arrow keys move a square cursor; ${keys}.</span> <span class="muted mp-sq">Square <strong>5 ft</strong>. Saved as you go.</span></p>`;
  };
  // The keyboard's square cursor on the board
  const TERR = { wall: 'wall', difficult: 'difficult terrain', water: 'deep water', ice: 'slippery ice', door: 'door' };
  function cellText(m, x, y) {
    const k = x + ',' + y, mk = m.marks[k], t = (m.terrain || {})[k], l = (m.light || {})[k];
    const bits = [mk ? markTitle(mk) : '', t ? (TERR[t] || t) : '', l ? `${l} light` : ''].filter(Boolean);
    return `${sqName(x, y)}: ${bits.join(', ') || 'empty'}`;
  }
  const cursorHTML = st => cur && cur.x < st.cols && cur.y < st.rows ? `<div class="mp-cursor" style="left:${(st.ox + cur.x * st.cell) * st.zoom}px;top:${(st.oy + cur.y * st.cell) * st.zoom}px;width:${st.cell * st.zoom}px;height:${st.cell * st.zoom}px"></div>` : '';
  document.addEventListener('focusin', ev => { if (editing && ev.target.id === 'bmBoard' && ev.target.closest('#prepMapSlot') && !cur) { cur = { x: 0, y: 0 }; M.update(); } });
  document.addEventListener('keydown', ev => {
    const b = ev.target; if (!editing || !b || b.id !== 'bmBoard' || !b.closest('#prepMapSlot') || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const m = L.maps[editing], d = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[ev.key];
    if (!cur) cur = { x: 0, y: 0 };
    if (d) {
      ev.preventDefault(); cur = { x: Math.max(0, Math.min(m.cols - 1, cur.x + d[0])), y: Math.max(0, Math.min(m.rows - 1, cur.y + d[1])) };
      M.update(); const c = document.querySelector('#prepMapSlot .mp-cursor'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      announce(cellText(m, cur.x, cur.y)); return;
    }
    if (ev.key !== 'Enter' && ev.key !== ' ') return;
    ev.preventDefault();
    const lay = MP.layoutTool();
    if (!tool && lay === 'grid') { announce('Pick a tool first, in the Layout or Prep row above the map.'); return; }
    const edgeT = lay === 'edge' || lay === 'door';
    M.keyPaint(cur.x + (edgeT && ev.shiftKey ? 0.05 : 0.5), cur.y + (edgeT && !ev.shiftKey ? 0.05 : 0.5));
    const k = cur.x + ',' + cur.y; if (m.marks[k]) sel = k; else if (sel === k) sel = null;
    side(); announce(cellText(m, cur.x, cur.y));
  });

  // ---------- the tab ----------
  // UI-09: marker counts in words, not coloured squares alone (1.4.1)
  const WORDS = { pc: ['party start', 'party starts'], foe: ['enemy start', 'enemy starts'], trap: ['trap', 'traps'], fire: ['fire', 'fires'], loot: ['loot', 'loot'] };
  const countText = m => { const c = {}; Object.values(m.marks || {}).forEach(x => { c[x.k] = (c[x.k] || 0) + 1; }); return Object.keys(WORDS).filter(k => c[k]).map(k => `${c[k]} ${WORDS[k][c[k] === 1 ? 0 : 1]}`).join(', ') || 'No markers yet'; };
  MP.countText = countText;
  function libHTML() {
    const list = MP.list(), plays = Object.entries(M.all().maps).filter(([, m]) => !m.fromPrep);
    return `<h2 class="panel-title">Prepared maps</h2>
      <p class="muted tiny">Build a fight's map ahead of time: walls, starting squares, traps, hazards and loot. Pick it beside Start Combat on Play, or press Play this map.</p>
      <ul class="mp-list" aria-label="Prepared maps">${list.map(m => `<li><button type="button" class="mp-card${picked === m.id ? ' on' : ''}" data-f="card-${m.id}"${picked === m.id ? ' aria-current="true"' : ''} onclick="MapPrep.pick('${m.id}')">
        <strong class="mp-cname">${esc(m.name)}</strong><span class="muted tiny">${m.cols} × ${m.rows} squares${m.tags ? '. ' + esc(m.tags) : ''}${m.link ? '. Linked to a scene pack fight' : ''}</span><span class="tiny mp-counts">${countText(m)}</span></button></li>`).join('') || '<li class="muted">No prepared maps yet.</li>'}</ul>
      <div class="mp-make">
        <h3 class="tiny mp-h3">New map</h3>
        <div class="inline-group" style="align-items:flex-end"><label class="muted tiny mp-size" style="flex-grow:2">Name<input type="text" id="mpNewName" placeholder="e.g. Goblin cave"></label><label class="muted tiny mp-size" title="Squares across">Width<input type="number" id="mpNewCols" value="30" min="1" max="200"></label><label class="muted tiny mp-size" title="Squares down">Height<input type="number" id="mpNewRows" value="20" min="1" max="200"></label></div>
        <button class="mini-btn primary mp-wide" onclick="MapPrep.edit(MapPrep.create({ name: $('mpNewName').value, cols: $('mpNewCols').value, rows: $('mpNewRows').value }))">New map</button>
        ${plays.length ? `<div class="inline-group" style="align-items:flex-end"><label class="muted tiny mp-size" style="flex-grow:3">Copy a Play map<select id="mpFromPlay">${plays.map(([id, m]) => `<option value="${esc(id)}">${esc(m.name || id)}</option>`).join('')}</select></label><button class="mini-btn ghost" onclick="MapPrep.fromPlay($('mpFromPlay').value).then(id => id && MapPrep.edit(id))" title="Copy the layout of one of Play's maps (picture, grid, light, walls, doors, terrain)">From a play map</button></div>` : ''}
        <button class="mini-btn ghost mp-wide mp-import" onclick="$('mpImportFile').click()" title="A map file made with Export">Import a map file</button><input type="file" id="mpImportFile" accept=".json" hidden onchange="MapPrep.importFile(this)">
      </div>`;
  }
  function headHTML() {
    if (editing && L.maps[editing]) return '';
    return `<p class="muted">${S.combat && S.combat.active ? 'A fight is running: the editor opens when it is over.' : 'Pick a map to edit, or make a new one.'}</p>`;
  }
  // The right panel (UI-09): the map's name and tags, every marker as a list (the board's text equivalent), the picked
  // marker's details, and Play this map, Copy, Export, Delete.
  const SKILL = { perception: 'Perception', investigation: 'Investigation' };
  function trapFacts(mk) {
    const t = window.Traps && Traps.LIST[mk.key]; if (!t) return '';
    const r = t.tiers[mk.tier] || t.tiers[0], dmg = (r.dmg || []).map(([d, type]) => `${d} ${type.toLowerCase()}`).join(' plus ');
    const row = (k, v) => v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '';
    return `<dl class="mp-facts">${row('Trigger', t.trigger)}${row('Damage', [dmg, r.depth ? `a ${r.depth} ft fall` : '', r.dc ? `DC ${r.dc}` : ''].filter(Boolean).join(', '))}${row('Found by', t.find ? `${t.find.act}: ${SKILL[t.find.skill] || t.find.skill} DC ${t.find.dc}` : '')}${row('Disarm', t.fix && t.fix.how && t.fix.how[0].toUpperCase() + t.fix.how.slice(1))}${row('After', t.after)}</dl>`;
  }
  function detailHTML(m) {
    const mk = sel && m.marks[sel]; if (!mk) return '';
    const [x, y] = sel.split(',').map(Number), at = `<span class="muted"> at ${sqName(x, y)}</span>`;
    const del = `<button class="mini-btn ghost" onclick="MapPrep.unmark('${sel}')">Remove this ${mk.k === 'pc' ? 'party start' : mk.k === 'foe' ? 'enemy start' : mk.k}</button>`;
    if (mk.k === 'trap') {
      const t = (window.Traps && Traps.LIST[mk.key]) || { name: 'Trap', sev: '' };
      return `<h3 class="mp-dname">${esc(t.name)}${at}</h3><p class="muted tiny">Trap${t.sev ? ', ' + esc(t.sev.toLowerCase()) : ''}</p>
        <label class="mp-opt">Trap <select data-f="mk-trap" onchange="MapPrep.setMark('${sel}', 'key', this.value)">${Object.keys(Traps.LIST).map(k => `<option value="${k}" ${mk.key === k ? 'selected' : ''}>${esc(Traps.LIST[k].name)}</option>`).join('')}</select></label>
        <span class="mp-rlabel" id="mpTierL">Party level</span><div class="mp-seg" role="radiogroup" aria-labelledby="mpTierL" onkeydown="MapPrep.radioKeys(event)">${TIERS.map((l, i) => `<button type="button" role="radio" aria-checked="${mk.tier === i}" tabindex="${mk.tier === i ? 0 : -1}" data-f="mk-tier-${i}" onclick="MapPrep.setMark('${sel}', 'tier', ${i})">${l.replace('levels ', '').replace('-', '–')}</button>`).join('')}</div>
        <div class="mp-hidden">${sw(!!mk.hidden, 'mk-hidden', `MapPrep.setMark('${sel}', 'hidden', ${!mk.hidden})`, 'Hidden')}<span class="muted tiny">Drawn in play only once someone finds it or it goes off</span></div>
        ${trapFacts(mk)}${del}`;
    }
    if (mk.k === 'foe') return `<h3 class="mp-dname">Enemy start${at}</h3><label class="mp-opt">Monster it brings <input type="text" list="monsterList" data-f="mk-monster" value="${esc(mk.monster || '')}" placeholder="none: a foe on the table takes it" onchange="MapPrep.setMark('${sel}', 'monster', this.value)"></label>${del}`;
    if (mk.k === 'loot') return `<h3 class="mp-dname">Loot${at}</h3><label class="mp-opt">What lies there <input type="text" data-f="mk-loot" value="${esc(mk.text || '')}" onchange="MapPrep.setMark('${sel}', 'text', this.value)"></label>${del}`;
    if (mk.k === 'pc') return `<h3 class="mp-dname">Party start${at}</h3><p class="muted tiny">Heroes take the party starts in party order.</p>${del}`;
    return `<h3 class="mp-dname">Fire${at}</h3><p class="muted tiny">Burning ground: whoever ends a move there starts Burning.</p>${del}`;
  }
  function sideHTML() {
    const id = editing || picked, m = id && L.maps[id]; if (!m) return '<p class="muted">Pick a map from the library to see its details.</p>';
    const busy = S.combat && S.combat.active, links = editing ? (linkCache = linkCache || linkOptions()) : [];   // the scene pack list once per full redraw, not on every brush stroke
    const pcN = {}; Object.entries(m.marks).filter(([, x]) => x.k === 'pc').sort((a, b) => a[1].n - b[1].n).forEach(([k], i) => { pcN[k] = i + 1; });
    const marks = Object.entries(m.marks).map(([k, mk]) => { const [x, y] = k.split(',').map(Number); return { k, x, y, mk }; }).sort((a, b) => a.y - b.y || a.x - b.x);
    const label = ({ k, mk }) => mk.k === 'pc' ? `Party start ${pcN[k]}` : markTitle(mk);
    return `<h2 class="panel-title">${editing ? 'Map details' : esc(m.name)}</h2>
      ${editing ? `<label class="mp-opt">Name <input type="text" value="${esc(m.name)}" data-f="map-name" onchange="MapPrep.rename('${m.id}', 'name', this.value)"></label>
      <label class="mp-opt">Tags <input type="text" value="${esc(m.tags || '')}" data-f="map-tags" placeholder="cave, ambush..." onchange="MapPrep.rename('${m.id}', 'tags', this.value)"></label>
      ${links.length ? `<label class="mp-opt" title="This map loads by itself when this scene pack fight (or a fight in this area) is played">Scene pack fight <select data-f="map-link" onchange="MapPrep.setLink('${m.id}', this.value)"><option value="">None</option>${links.map(([v, l]) => `<option value="${esc(v)}" ${m.link === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>` : ''}
      <h3 class="mp-h3" id="mpMarksH">Markers</h3><p class="tiny mp-counts">${countText(m)}</p>
      ${marks.length ? `<ul class="mp-marks" aria-labelledby="mpMarksH">${marks.map(o => `<li><button type="button" class="mini-btn ghost${sel === o.k ? ' on' : ''}" aria-pressed="${sel === o.k}" data-f="mk-${o.k}" onclick="MapPrep.select('${o.k}')">${esc(label(o))}, ${sqName(o.x, o.y)}</button></li>`).join('')}</ul>` : ''}
      <div class="mp-detail">${detailHTML(m)}</div>` : `<p class="muted tiny">${m.cols} × ${m.rows} squares. ${countText(m)}.</p>${busy ? '<p class="muted tiny">A fight is running: the editor opens when it is over.</p>' : ''}`}
      <div class="mp-actions">
        <button class="primary mp-play" ${busy ? 'disabled title="Finish the fight first"' : 'title="Load it on Play (the fight is not started: look around, then Start Combat)"'} onclick="MapPrep.play('${m.id}')">Play this map</button>
        <div class="mp-act3"><button class="mini-btn ghost" onclick="MapPrep.copy('${m.id}')">Copy</button><button class="mini-btn ghost" onclick="MapPrep.exportMap('${m.id}')" title="Save it as a file">Export</button><button class="mini-btn ghost" onclick="MapPrep.remove('${m.id}')">Delete</button></div>
        ${editing ? `<button class="mini-btn ghost mp-wide" onclick="MapPrep.close()" title="Close the editor (the map is saved as you go)">Done editing</button>` : ''}
      </div>`;
  }
  let sideWas = '';
  function side() { const el = $('mapPrepSide'); if (!el) return; const h = sideHTML(); if (h === sideWas && el.innerHTML) return; sideWas = h; keep(() => { el.innerHTML = h; }); }   // unchanged: no redraw (a brush stroke on the layout)
  MP.select = k => { const m = editing && L.maps[editing]; if (!m || !m.marks[k]) return; sel = k; const [x, y] = k.split(',').map(Number); cur = { x, y }; side(); M.update(); };
  MP.setMark = (k, f, v) => {
    const m = editing && L.maps[editing], mk = m && m.marks[k]; if (!mk) return;
    if (f === 'tier') mk.tier = n(v, 0, 3, 0); else if (f === 'hidden') mk.hidden = !!v; else if (f === 'key') { if (window.Traps && Traps.LIST[v]) mk.key = v; } else mk[f] = String(v || '').trim() || (f === 'text' ? 'Loot' : '');
    m.updated = Date.now(); store(); side(); M.update(); const lib = $('mapPrepLib'); if (lib) lib.innerHTML = libHTML();
  };
  MP.unmark = k => {
    const m = editing && L.maps[editing]; if (!m || !m.marks[k]) return;
    delete m.marks[k]; if (sel === k) sel = null; m.updated = Date.now(); store(); render(); M.update();
    const b = document.querySelector('#mapPrepSide .mp-marks button') || document.querySelector('#mapPrepSide .mp-play'); if (b) b.focus();
    announce('Marker removed.');
  };
  function render() {
    const lib = $('mapPrepLib'), head = $('mapPrepHead'); if (!lib || !head) return;
    linkCache = null; lib.innerHTML = libHTML(); head.innerHTML = headHTML(); side();
  }
  MP.render = render;
  if (typeof window.showTab === 'function') {
    const o = window.showTab;
    window.showTab = function (name, ...r) { const res = o.call(this, name, ...r); try { if (name === 'mapprep') render(); else MP.close(); } catch (e) { console.warn(e); } return res; };
  }

  // ---------- playing a prepared map ----------
  const liveFoe = e => e && e.hp > 0 && !e.gone && !e.fled;
  const ordered = (m, k) => Object.entries(m.marks || {}).filter(([, x]) => x.k === k).sort((a, b) => a[1].n - b[1].n).map(([key, x]) => { const [px, py] = key.split(',').map(Number); return Object.assign({ x: px, y: py }, x); });
  // Load prepared map id on 🎲 Play: a fresh play copy, its foes, everyone on their starts. Returns true when loaded.
  MP.load = (id, o = {}) => {
    const src = L.maps[id]; if (!src) { logMsg('🚫 That prepared map is gone.'); return false; }
    if (S.combat && S.combat.active) { logMsg('🚫 A fight is running: finish it before loading another map.'); return false; }
    if (editing) MP.close();
    const m = clone(src); delete m.id; delete m.link; delete m.updated;
    Object.assign(m, { fromPrep: id, scene: null, tokens: {}, imgKey: src.hasImg ? picKey(id) : undefined });
    M.putPlayMap('prep:' + id, m);
    // foes: the ones on the table stay; with none, each Enemy start brings its monster (one addEnemy per kind)
    const foeStarts = ordered(m, 'foe'), mine = [];
    let foes = S.enemies.filter(liveFoe);
    if (!foes.length) {
      const kinds = {}; foeStarts.filter(f => f.monster).forEach(f => { (kinds[f.monster] = kinds[f.monster] || []).push(f); });
      Object.entries(kinds).forEach(([name, starts]) => {
        for (let i = 0; i < starts.length; i += 12) {
          const before = S.enemies.length; $('newEnemyName').value = name; if (typeof onEnemyNameInput === 'function') onEnemyNameInput(); $('newEnemyCount').value = Math.min(12, starts.length - i);
          addEnemy();
          const slug = (typeof monsterSlugByName === 'function' && monsterSlugByName(name)) || name.toLowerCase();
          S.enemies.slice(before).forEach((e, j) => { e.initGroup = 'map:' + slug; mine.push([starts[i + j], e]); });
        }
      });
      foes = S.enemies.filter(liveFoe);
    }
    // everyone on a start: foes that came with a start take it, the others the free starts in order
    const used = new Set(mine.map(([f]) => f)), free = foeStarts.filter(f => !used.has(f));
    const pairs = mine.concat(foes.filter(e => !mine.some(([, x]) => x === e)).map(e => [free.shift() || null, e]));
    const place = (key, s, spot, near) => {
      const at = spot || near; if (!at) return false;
      const ok = spot && s === 1 ? !M._.occupied(spot.x, spot.y, s, key) && M._.inside(spot.x, spot.y, s) : false;
      m.tokens[key] = ok ? { x: spot.x, y: spot.y } : M.freeNear(at.x, at.y, s, key); return true;
    };
    const pcs = ordered(m, 'pc'); let lastPc = null;
    P.members.forEach((mem, i) => { const sp = pcs[i] || null; if (place(String(mem.id), 1, sp, lastPc || (pcs.length ? pcs[pcs.length - 1] : null))) lastPc = sp || lastPc; });
    let lastFoe = null;
    pairs.forEach(([sp, e]) => { const k = M._.foeKey(e), s = M._.sizeOf(k); if (place(k, s, sp, lastFoe || (foeStarts.length ? foeStarts[foeStarts.length - 1] : null))) lastFoe = sp || lastFoe; });
    baseline('prep:' + id, m);
    M._.save(); M._.rebuild();
    if (!S.targetId || !S.enemies.some(e => e.id === S.targetId && liveFoe(e))) S.targetId = (S.enemies.find(liveFoe) || {}).id || null;
    logMsg(`🗺️ **${src.name}** is laid out on the map${mine.length ? `: ${mine.map(([, e]) => e.name).join(', ')} take their places` : ''}.`);
    if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay(); if (typeof saveData === 'function') saveData(); B.render(); M.update();
    return true;
  };
  // ▶ Play this map: load it on 🎲 Play without starting the fight.
  MP.play = id => { if (!MP.load(id)) { render(); return false; } if (typeof showTab === 'function') showTab('play'); return true; };

  // ---------- Initiative: foes of one stat block from a prepared map share a roll ----------
  let groupRolls = null;
  if (typeof window.rollEnemyInit === 'function') {
    const o = window.rollEnemyInit;
    window.rollEnemyInit = function (e, ...r) {
      if (!groupRolls || !e || !e.initGroup) return o.call(this, e, ...r);
      const g = groupRolls[e.initGroup];
      if (g) { lastInitDice = g.dice.slice(); e.init = g.r + (parseInt(e.initBonus) || 0); return g.r; }
      const v = o.call(this, e, ...r); groupRolls[e.initGroup] = { r: v, dice: lastInitDice.slice() }; return v;
    };
  }
  if (typeof window.startCombat === 'function') {
    const o = window.startCombat;
    window.startCombat = function (...a) { groupRolls = {}; try { return o.apply(this, a); } finally { groupRolls = null; } };
  }

  // ---------- Start Combat: which map ----------
  B.start && (() => {
    const o = B.start;
    B.start = (...a) => {
      const sel = $('mpStartMap'), v = sel ? sel.value : '';
      if (v === 'blank') M.newMap();
      else if (v && v !== 'here' && !MP.load(v)) return false;
      return o(...a);
    };
  })();
  if (typeof window.renderCombatBar === 'function') {
    const o = window.renderCombatBar;
    window.renderCombatBar = function (...a) {
      const r = o.apply(this, a); const el = $('combatBar');
      if (el && !S.combat.active && !el.querySelector('#mpStartMap')) {
        const pick = MP.pickFor(), btn = el.querySelector('button.primary');
        const html = `<label class="muted" title="The map the fight is played on: the one open now, a prepared map from 🗺️ Map Prep (loaded with its foes and starting squares), or a new blank grid">🗺️ <select id="mpStartMap"><option value="here">This map</option>${MP.list().map(m => `<option value="${esc(m.id)}" ${pick === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('')}<option value="blank">Blank grid</option></select></label>`;
        if (btn) btn.insertAdjacentHTML('afterend', html); else el.insertAdjacentHTML('beforeend', html);
      }
      return r;
    };
  }

  // ---------- in play: traps, fire and loot under a token that moved ----------
  let seen = { map: null, pos: {} }, pend = false;
  function baseline(mapId, st) { seen = { map: mapId, pos: {} }; Object.entries(st.tokens || {}).forEach(([k, p]) => { seen.pos[k] = p.x + ',' + p.y; }); }
  MP.moved = () => { if (pend || M.prepping()) return; const st = M.state(); if (!st || !st.marks) return; pend = true; setTimeout(check, 0); };
  const memberAlive = k => { const m = memberById(k); return m && !(typeof memberDead === 'function' && memberDead(m)) ? m : null; };
  function check() {
    pend = false; if (M.prepping()) return;
    const st = M.state(), id = M.all().current; if (!st || !st.marks) return;
    if (seen.map !== id) { baseline(id, st); return; }   // another map: these places are where it starts
    const hits = [];
    Object.entries(st.tokens).forEach(([k, p]) => {
      const pos = p.x + ',' + p.y; if (seen.pos[k] === pos) return; const first = !(k in seen.pos); seen.pos[k] = pos; if (first) return;
      const s = M._.sizeOf(k);
      for (let y = p.y; y < p.y + s; y++) for (let x = p.x; x < p.x + s; x++) { const sq = x + ',' + y, mk = st.marks[sq]; if (mk) hits.push([k, sq, mk]); }
    });
    hits.forEach(([k, sq, mk]) => { try { trigger(k, sq, mk); } catch (e) { console.warn('Map Prep', e); } });
    if (hits.length) { M._.save(); M._.rebuild(); M.update(); if (B.on) B.render(); }
  }
  function trigger(k, sq, mk) {
    const foe = k.startsWith('e:') ? S.enemies.find(e => 'e:' + e.id === k && liveFoe(e)) : null, mem = foe ? null : memberAlive(k);
    if (!foe && !mem) return;
    if (mk.k === 'fire') {
      if (foe) { if (window.Hazards && !Hazards.burning(foe.id)) Hazards.ignite(foe.id); return; }
      return asMember(mem.id, () => { if (window.Hazards && !Hazards.burning()) Hazards.ignite(); });
    }
    if (!mem) return;   // only heroes set traps off and pick up loot
    if (mk.k === 'trap' && window.Traps && !trapSpent(mk)) {
      const was = mk.hidden && !mk.found && !mk.state; mk.found = true;
      if (was) logMsg(`🪤 ${memberName(mem)} steps on a hidden trap!`);
      withTrap(mk, () => Traps.spring(mk.key, mk.tier, [mem.id]));
    }
    if (mk.k === 'loot' && !mk.taken) { mk.taken = true; asMember(mem.id, () => giveLoot(mk.text)); }
  }
  // A map trap keeps its own state (sprung, disarmed): js/traps.js keeps one per kind in P.traps, so swap it in for the call.
  // peek: only read the state (drawing), nothing is kept or saved
  function withTrap(mk, fn, peek) {
    P.traps = P.traps && typeof P.traps === 'object' ? P.traps : {};
    const had = Object.prototype.hasOwnProperty.call(P.traps, mk.key), keep = P.traps[mk.key];
    P.traps[mk.key] = mk.state ? clone(mk.state) : { sprung: 0 };
    try { return fn(); } finally { if (!peek) mk.state = P.traps[mk.key]; if (had) P.traps[mk.key] = keep; else delete P.traps[mk.key]; if (!peek && typeof saveData === 'function') saveData(); }
  }
  const trapSpent = mk => !!(mk.state && window.Traps && withTrap(mk, () => Traps.state(mk.key).spent, true));
  // Coins and items from loot text, to the purse and inventory of the character on screen.
  function giveLoot(text) {
    const got = [];
    String(text || '').split(/[,;]+/).map(x => x.trim()).filter(Boolean).forEach(part => {
      let m = /^(\d+)\s*(cp|sp|ep|gp|pp)$/i.exec(part);
      if (m) { const el = $('cur-' + m[2].toLowerCase()); if (el) el.value = (parseInt(el.value) || 0) + parseInt(m[1]); got.push(`${m[1]} ${m[2].toUpperCase()}`); return; }
      let qty = 1, name = part;
      if ((m = /^(\d+)\s*[x×]?\s+(.+)$/i.exec(part))) { qty = +m[1]; name = m[2]; } else if ((m = /^(.+?)\s*[x×]\s*(\d+)$/i.exec(part))) { qty = +m[2]; name = m[1]; }
      const it = Object.values((window.SRDEngine && SRDEngine.ITEMS) || {}).find(i => String(i.name).toLowerCase() === name.toLowerCase()) || null;
      const have = (S.inventory || []).find(i => String(i.name).toLowerCase() === name.toLowerCase());
      if (have) have.qty = (parseInt(have.qty) || 0) + qty;
      else { S.inventory.push(Object.assign({ id: window.newId ? newId() : Date.now(), name: it ? it.name : name, qty }, it ? { itemId: it.id } : {})); if (it && it.type === 'weapon' && typeof addMagicWeapon === 'function') addMagicWeapon(it); }
      got.push(qty > 1 ? `${name} ×${qty}` : name);
    });
    if (typeof renderInventory === 'function') renderInventory();
    logMsg(`🎁 **${who()}** ${verbFor(who(), 'picks')} up ${got.length ? got.join(', ') : 'nothing of use'}.`);
    if (typeof saveData === 'function') saveData();
  }
  // A trap on the map in sight: its rules and Disarm.
  MP.trapClick = sq => {
    const st = M.state(), mk = st.marks && st.marks[sq]; if (!mk || mk.k !== 'trap' || !window.Traps) return;
    const t = Traps.LIST[mk.key]; if (!t) return;
    const spent = trapSpent(mk), dis = mk.state && mk.state.disarmed;
    openModal(`🪤 ${t.name}`, `<p class="tiny">${esc(t.sev)} trap (${TIERS[mk.tier] || ''}). Trigger: ${esc(t.trigger)}.<br>Get past it: ${esc(t.fix.how)}.${t.after ? `<br><span class="muted">${esc(t.after)}</span>` : ''}</p>
      <p class="tiny"><strong>${dis ? 'Disarmed.' : spent ? 'Sprung and spent.' : mk.state && mk.state.sprung ? 'Sprung; it resets.' : 'Armed.'}</strong></p>
      <button class="mini-btn" ${spent ? 'disabled' : ''} onclick="closeModal(); MapPrep.disarm('${sq}')">🛠️ Disarm (${esc(memberName(activeMember()))})</button>`);
  };
  MP.disarm = sq => {
    const st = M.state(), mk = st.marks && st.marks[sq]; if (!mk || mk.k !== 'trap') return false;
    const r = withTrap(mk, () => Traps.disarm(mk.key, mk.tier)); M._.save(); redraw(); if (B.on) B.render(); return r;
  };
  // 🔎 Search / 🧐 Study for hidden traps within 15 ft of the character on screen (2024: the Search or Study action).
  MP.search = kind => {
    const st = M.state(), me = st.tokens[String(P.activeId)]; if (!st.marks) return false;
    if (!me) { logMsg(`🚫 ${who()} ${verbFor(who(), 'is')} not on the map.`); return false; }
    if (S.combat && S.combat.active && window.Battle && Battle.turn) {
      if (String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId)) { logMsg(`🚫 Can't ${kind === 'Study' ? 'study' : 'search'} now: it is not your turn.`); return false; }
      const t = Battle.turn(); if (t.action && !(t.extraActions > 0)) { logMsg(`🚫 Can't ${kind === 'Study' ? 'study' : 'search'} now: no action left this turn.`); return false; }
    }
    const skill = kind === 'Study' ? 'investigation' : 'perception';
    logMsg(`🔎 **${who()}** ${verbFor(who(), kind === 'Study' ? 'studies' : 'searches')} the area for traps: ${kind === 'Study' ? 'Intelligence (Investigation)' : 'Wisdom (Perception)'}.`);
    const total = quickRoll(kind === 'Study' ? 'int' : 'wis', false, skill);
    if (S.combat && S.combat.active && window.Battle && Battle.turn) { const t = Battle.turn(); if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; }
    const s = M._.sizeOf(String(P.activeId)), near = (x, y) => Math.max(0, x - (me.x + s - 1), me.x - x) <= 3 && Math.max(0, y - (me.y + s - 1), me.y - y) <= 3;
    const found = Object.entries(st.marks).filter(([k, mk]) => { if (mk.k !== 'trap' || !mk.hidden || mk.found || mk.state) return false; const t = Traps.LIST[mk.key]; const [x, y] = k.split(',').map(Number); return t && t.find.act === kind && near(x, y) && total >= t.find.dc; });
    found.forEach(([, mk]) => { mk.found = true; const t = Traps.LIST[mk.key]; logMsg(`✅ Found a trap: **${t.name}**, ${t.find.what}. To get past it: ${t.fix.how}.`); });
    if (!found.length) logMsg('❌ Nothing found.');
    M._.save(); redraw(); if (typeof saveData === 'function') saveData(); if (B.on) B.render();
    return found.length;
  };
  // The map header's 🔎 / 🧐 buttons, while the map has hidden traps.
  MP.headHTML = () => {
    if (M.prepping()) return ''; const st = M.state(); if (!st || !st.marks || !window.Traps) return '';
    const hid = Object.values(st.marks).filter(mk => mk.k === 'trap' && mk.hidden && !mk.found && !mk.state);
    if (!hid.length) return '';
    return `<button class="mini-btn ghost" onclick="MapPrep.search('Search')" title="Search action: Wisdom (Perception) against the hidden traps within 15 ft (trip wires, plates, darts)">🔎 Search</button><button class="mini-btn ghost" onclick="MapPrep.search('Study')" title="Study action: Intelligence (Investigation) against the hidden traps within 15 ft (pit lids, the rolling stone's plate)">🧐 Study</button>`;
  };

  // ---------- option 3: maps for scene pack fights ----------
  function linkOptions() {
    const E = window.SRDEngine; if (!E || !E.MODULES || !E.scenePack) return [];
    const out = [];
    Object.values(E.MODULES).filter(p => p.id !== 'sandbox' && (p.scenes || []).some(sc => (sc.encounters || []).length)).forEach(p => {
      let sp; try { sp = E.scenePack(p); } catch (e) { return; }
      sp.encounters.forEach(e => out.push([`enc:${p.id}:${e.id}`, `${sp.title}: ⚔️ ${e.title} (${e.scene})`]));
      sp.sites.forEach(site => site.scenes.forEach(sc => out.push([`area:${p.id}:${sc.id}`, `${sp.title}: 🏚️ ${site.title}, ${sc.title || sc.id} (any fight there)`])));
    });
    return out;
  }
  MP.links = linkOptions;
  MP.setLink = (id, ref) => { const m = L.maps[id]; if (!m) return; if (ref) m.link = ref; else delete m.link; m.updated = Date.now(); store(); render(); };
  // The prepared map linked to a ref (the newest when two are).
  MP.linkOf = ref => { const hit = Object.values(L.maps).filter(m => ref && m.link === ref).sort((a, b) => (b.updated || 0) - (a.updated || 0))[0]; return hit ? hit.id : null; };
  // A campaign encounter id (as Battle.loadEncounter gets it) -> its pack refs: ['enc:skt:x', 'area:skt:y'].
  function refsOf(encId) {
    let c = null; try { c = (JSON.parse(localStorage.getItem('soloDndEngineGame') || 'null') || {}).campaign; } catch (e) { c = null; }
    if (!c) return [];
    let packRef = c.adhoc && c.adhoc[encId] && c.adhoc[encId].packRef, area = null;
    (c.extraScenes || []).forEach(sc => { (sc.encounters || []).forEach(e => { if (e.id === encId) { packRef = packRef || e.packRef; if (sc.fromPack) area = sc.fromPack; } }); });
    if (!packRef) return [];
    const [pack, enc] = String(packRef).split(':');
    if (!area) { const p = window.SRDEngine && SRDEngine.MODULES && SRDEngine.MODULES[pack]; const sc = p && (p.scenes || []).find(s => (s.encounters || []).some(e => e.id === enc)); if (sc) area = `${pack}:${sc.id}`; }
    return [`enc:${pack}:${enc}`].concat(area ? [`area:${area}`] : []);
  }
  MP.refsOf = refsOf;
  // The prepared map for the campaign fight on the sheet (P.campaignEncounter), if one is linked: picked in the Start Combat box.
  MP.pickFor = () => { const enc = P.campaignEncounter; if (!enc || !Object.values(L.maps).some(m => m.link)) return null;   /* reads the campaign save only when a map is linked */ const refs = refsOf(enc); for (const r of refs) { const id = MP.linkOf(r); if (id) return id; } return null; };
  if (typeof B.loadEncounter === 'function') {
    const o = B.loadEncounter;
    B.loadEncounter = (...a) => {
      const r = o(...a);
      try { if (r === true) { const id = MP.pickFor(); if (id) MP.load(id); } } catch (e) { console.warn('Map Prep', e); }
      return r;
    };
  }

  // ---------- export / import ----------
  MP.exportMap = async id => {
    const m = L.maps[id]; if (!m) return null;
    const out = { kind: 'soloplay-map', version: 1, map: Object.assign(clone(m), { id: undefined, imgKey: undefined }), picture: m.hasImg ? await getPic(picKey(id)) : null };
    downloadFile(`${String(m.name).replace(/[^\w\- ]+/g, '').trim() || 'map'}.map.json`, JSON.stringify(out));
    return out;
  };
  const MARK_OK = mk => mk && ICON[mk.k] && (mk.k !== 'trap' || (window.Traps && Traps.LIST[mk.key]));
  MP.importData = async raw => {
    if (!raw || raw.kind !== 'soloplay-map' || !raw.map || typeof raw.map !== 'object') { logMsg('🚫 That file is not a SoloPlay map (⬇️ Export makes one).'); return null; }
    const s = raw.map, id = newId(), num = (v, lo, hi, d) => { v = parseFloat(v); return isNaN(v) ? d : Math.max(lo, Math.min(hi, v)); };
    const obj = o => (o && typeof o === 'object' && !Array.isArray(o) ? clone(o) : {});
    const marks = {}; Object.entries(obj(s.marks)).forEach(([k, mk]) => { if (/^\d+,\d+$/.test(k) && MARK_OK(mk)) marks[k] = { k: mk.k, ...(mk.k === 'pc' || mk.k === 'foe' ? { n: parseInt(mk.n) || 0 } : {}), ...(mk.k === 'foe' ? { monster: String(mk.monster || '').slice(0, 80) } : {}), ...(mk.k === 'trap' ? { key: mk.key, tier: n(mk.tier, 0, 3, 0), hidden: !!mk.hidden } : {}), ...(mk.k === 'loot' ? { text: String(mk.text || '').slice(0, 300) } : {}) }; });
    const m = Object.assign(blank(String(s.name || 'Imported map').slice(0, 80), n(s.cols, 1, 200, 30), n(s.rows, 1, 200, 20)), {
      id, imgKey: picKey(id), tags: String(s.tags || '').slice(0, 120), cell: num(s.cell, 8, 2000, 50), ox: num(s.ox, -5000, 5000, 0), oy: num(s.oy, -5000, 5000, 0), zoom: num(s.zoom, 0.2, 3, 1),
      light: obj(s.light), terrain: obj(s.terrain), edges: obj(s.edges), doors: obj(s.doors), marks, hasImg: false, updated: Date.now() });
    if (typeof raw.picture === 'string' && raw.picture.startsWith('data:image/')) { try { await putPic(picKey(id), raw.picture); m.hasImg = true; } catch (e) { logMsg('⚠️ The map picture could not be stored.'); } }
    L.maps[id] = m; store(); render(); logMsg(`🗺️ Imported the prepared map **${m.name}**.`); return id;
  };
  MP.importFile = input => {
    const f = input.files && input.files[0]; if (!f) return; const rd = new FileReader();
    rd.onload = () => { let raw = null; try { raw = JSON.parse(rd.result); } catch (e) { logMsg('🚫 That file could not be read.'); } if (raw) MP.importData(raw); input.value = ''; };
    rd.readAsText(f);
  };
  // another tab (Adventure page, a second sheet) changed the library
  window.addEventListener('storage', ev => { if (ev.key === KEY && !editing) { L = load(); render(); } });
})();
