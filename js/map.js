// =====================================================================
// BATTLE MAP: a picture with a grid on it, and tokens you drag
// ---------------------------------------------------------------------
// - Upload any map picture (it is shrunk to at most 2400 px and kept in this
//   browser's IndexedDB). Without one you get a plain grid.
// - Set the square size in picture pixels (or "squares across") and nudge
//   the grid's offset until it lines up with the picture's own grid.
// - The map is the main battle view: shown in every fight by default (✕ in a fight hides it, and that is
//   remembered: G.on). On the Play screen outside a fight it stays hidden until you open it with
//   🗺️ Map (G.explore, also remembered). A map you opened stays open when a fight starts; a map the
//   fight opened closes again when the fight ends. Every party member and foe gets a token. Drag to move, or use
//   the arrow keys for the active character. On your turn in combat, moving the
//   active character spends movement.
// - With an attack or spell picked, the squares it reaches are shaded.
// - Each square is 5 ft; diagonals count 5 ft too (2024 rules). Big
//   creatures cover 2x2 (Large), 3x3 (Huge) or 4x4 (Gargantuan).
// - js/range.js reads distances from here (BattleMap.feet) whenever both
//   tokens are on the map, so reach, range and foe movement use the grid.
// Settings and token squares: localStorage soloDndMap. Picture: IndexedDB soloDndMap/files.
// =====================================================================
(function () {
  if (!window.Battle) return;
  const B = window.Battle;
  const M = window.BattleMap = {};
  const KEY = 'soloDndMap';
  const SQ = 5;
  // G: { on, open, brush, current, maps: { id: map } }; st is the current map:
  // { name, scene (campaign scene id or null), cell, ox, oy, zoom, cols, rows, tokens, light, hasImg, imgKey }
  const blank = name => ({ name: name || 'Map', scene: null, cell: 50, ox: 0, oy: 0, zoom: 1, cols: 30, rows: 20, tokens: {}, light: {}, hasImg: false });
  let G = load(), st = G.maps[G.current];
  // 🗺️ Map Prep (js/mapprep.js) edits a prepared map on this same board: while it does, st is that map (prep holds
  // the play map to put back) and the board sits in the Map Prep tab with its markers instead of tokens.
  let prep = null;
  // Shown now: in a fight the battle choice (G.on) or a map you already had open, outside one only a map you opened (G.explore).
  const fightShown = () => !!(G.on || G.explore);
  const shown = () => prep ? true : (S.combat && S.combat.active) ? fightShown() : !!G.explore;
  // The paint brushes belong to ⚙️ Set up: outside it a drag always moves tokens (also heals a save made before this rule).
  const brushesOff = () => { G.brush = ''; G.tbrush = ''; };
  if (!G.open) brushesOff();
  let img = null;                       // data URL of the picture
  let imgSize = { w: 0, h: 0 };
  function load() {
    let s = null; try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) {}
    // The grid is the main battle view (Product Definition): shown unless you hid it with ✕. A save from before that
    // rule (no gridMain mark) shows it once; hiding it afterwards is remembered.
    if (s && s.maps && s.current && s.maps[s.current]) return Object.assign({ open: false, brush: '' }, s, s.gridMain ? {} : { on: true, gridMain: true });
    // one map (older save) -> the first of several; its picture keeps the old storage key
    const m = Object.assign(blank('Map 1'), s || {}, { name: (s && s.name) || 'Map 1', imgKey: 'image' });
    const g = { on: s && s.gridMain ? !!s.on : true, gridMain: true, open: !!(s && s.open), brush: (s && s.brush) || '', current: 'm1', maps: { m1: m } };
    ['on', 'open', 'brush'].forEach(k => delete m[k]);
    return g;
  }
  function save() {
    if (prep) { if (window.MapPrep) MapPrep.saveDraft(); return; }   // a prepared map is kept in its own library
    try { localStorage.setItem(KEY, JSON.stringify(G)); if (window.saveOk) saveOk('map'); if (window.Undo) Undo.soon(); } catch (e) { if (window.saveFailed) saveFailed('map', e); else console.warn('map not saved', e); }
    if (window.MapPrep && MapPrep.moved) MapPrep.moved();            // traps, hazards and loot under a token that moved
    (M.onSave || []).forEach(f => { try { f(); } catch (e) { console.warn('map', e); } });   // a creature now in Spirit Guardians (js/monsters.js, js/spellrules.js)
  }
  M.state = () => st;
  M.all = () => G;
  const imgKey = () => st.imgKey || ('image:' + G.current);
  const sharedImg = () => !prep && /^prepimg:/.test(String(st.imgKey || ''));   // a play copy shows its prepared map's picture

  // ---------- picture storage (IndexedDB: a picture is too big for localStorage) ----------
  function db() {
    return new Promise((res, rej) => {
      if (!window.indexedDB) return rej(new Error('no IndexedDB'));
      const r = indexedDB.open('soloDndMap', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('files');
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
  }
  async function idb(mode, fn) { const d = await db(); return new Promise((res, rej) => { const tx = d.transaction('files', mode); const q = fn(tx.objectStore('files')); tx.oncomplete = () => res(q && q.result); tx.onerror = () => rej(tx.error); }); }
  const putImg = v => { const k = imgKey(); return idb('readwrite', s => s.put(v, k)); };
  const getImg = () => { const k = imgKey(); return idb('readonly', s => s.get(k)); };
  const delImg = (k = imgKey()) => idb('readwrite', s => s.delete(k));
  function measure(src) { return new Promise(res => { const i = new Image(); i.onload = () => res({ w: i.naturalWidth, h: i.naturalHeight, i }); i.onerror = () => res({ w: 0, h: 0 }); i.src = src; }); }
  // Shrink a big picture so it fits in storage.
  async function shrink(src, max = 2400) {
    const m = await measure(src); if (!m.w) return src;
    const k = Math.min(1, max / Math.max(m.w, m.h)); if (k >= 1 && src.length < 3e6) return src;
    const c = document.createElement('canvas'); c.width = Math.round(m.w * k); c.height = Math.round(m.h * k);
    c.getContext('2d').drawImage(m.i, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.85);
  }
  M.setImage = async src => {
    if (sharedImg()) delete st.imgKey;                    // a new picture on a play copy is its own, not the prepared map's
    img = await shrink(src); const m = await measure(img); imgSize = { w: m.w, h: m.h };
    st.hasImg = true; st.cols = Math.max(1, Math.round((imgSize.w - st.ox) / st.cell)); st.rows = Math.max(1, Math.round((imgSize.h - st.oy) / st.cell));
    save(); try { await putImg(img); } catch (e) { logMsg('⚠️ The map picture could not be stored in this browser; it will be gone after a reload.'); }
    built = false; M.update();
  };
  M.upload = input => {
    const f = input.files && input.files[0]; if (!f) return;
    const r = new FileReader(); r.onload = () => M.setImage(r.result); r.readAsDataURL(f); input.value = '';
  };
  M.clearImage = async () => { const keep = sharedImg(); img = null; imgSize = { w: 0, h: 0 }; st.hasImg = false; save(); try { if (!keep) await delImg(); } catch (e) {} built = false; M.update(); };
  function loadImg() {
    img = null; imgSize = { w: 0, h: 0 }; const want = G.current;
    if (st.hasImg) getImg().then(async v => { if (v && G.current === want) { img = v; const m = await measure(v); imgSize = { w: m.w, h: m.h }; built = false; centerNext = true; M.update(); } }).catch(() => {});
  }
  loadImg();
  // ---------- several maps (one per scene or location) ----------
  M.switchMap = id => { if (!G.maps[id] || id === G.current) return; G.current = id; st = G.maps[id]; save(); loadImg(); placeMissing(); built = false; centerNext = true; refresh(); };
  M.newMap = name => {
    let n = Object.keys(G.maps).length + 1, id; do { id = 'm' + Date.now().toString(36) + n++; } while (G.maps[id]);
    const sc = campaignScene();
    G.maps[id] = blank(name || (sc ? sc.title : `Map ${Object.keys(G.maps).length + 1}`));
    if (sc && !Object.values(G.maps).some(m => m.scene === sc.id)) G.maps[id].scene = sc.id;
    if (S.combat && S.combat.active) G.on = true; else G.explore = true;
    M.switchMap(id); return id;
  };
  M.renameMap = name => { name = String(name || '').trim(); if (name) { st.name = name; save(); built = false; refresh(); } };
  M.deleteMap = () => {
    const ids = Object.keys(G.maps); if (ids.length <= 1) { logMsg('🚫 This is the only map; clear its picture instead.'); return; }
    const gone = G.current, key = imgKey(), keep = sharedImg(); delete G.maps[gone]; try { if (!keep) delImg(key); } catch (e) {}
    G.current = Object.keys(G.maps)[0]; st = G.maps[G.current]; save(); loadImg(); built = false; centerNext = true; refresh();
  };
  // 🗺️ Map Prep: edit a prepared map (draft) on this board, or (null) put the play map back.
  M.prepEdit = draft => {
    if (draft) { if (!prep) prep = { st, brush: G.brush, tbrush: G.tbrush, open: G.open }; st = draft; G.brush = ''; G.tbrush = ''; G.open = true; }
    else if (prep) { st = G.maps[G.current] || prep.st; G.brush = prep.brush; G.tbrush = prep.tbrush; G.open = prep.open; prep = null; const s0 = document.getElementById('prepMapSlot'); if (s0) { settle(s0); s0.innerHTML = ''; } }
    else return;
    if (window.Terrain && Terrain.touch) Terrain.touch();
    lastSlot = null; built = false; centerNext = true; loadImg(); M.update();
  };
  M.prepping = () => !!prep;
  // Map Prep's keyboard cursor (UI-09, 2.1.1): one square with whichever brush is on, as a click there would
  M.keyPaint = (fx, fy) => { if (!prep || !brushOn()) return false; if (window.Terrain) Terrain.paintStart(); if (window.MapPrep) MapPrep.paintStart(); const ch = paintSquare(fx, fy); save(); M.update(); return ch; };
  // A prepared map played (js/mapprep.js): a fresh play copy, shown and current. Same id each time, so a second load replaces it.
  M.putPlayMap = (id, m) => { G.maps[id] = m; G.current = id; st = m; G.on = true; if (!(S.combat && S.combat.active)) G.explore = true; save(); loadImg(); built = false; centerNext = true; lastScene = undefined; };
  M.freeNear = (x, y, s, key) => freeNear(x, y, s, key);
  // Link the map to the campaign scene the party is in now (it opens there next time).
  function campaignScene() { try { return B.campaignScene ? B.campaignScene() : null; } catch (e) { return null; } }
  M.linkScene = on => {
    const sc = campaignScene(); if (!sc) { logMsg('🚫 No Adventure campaign scene to link to.'); return; }
    Object.values(G.maps).forEach(m => { if (m.scene === sc.id && m !== st) m.scene = null; });
    st.scene = on === false ? null : sc.id; save(); built = false; refresh();
  };
  let lastScene;
  function followScene() {
    if (prep) return;
    const sc = campaignScene(); const id = sc ? sc.id : null;
    if (id === lastScene) return; lastScene = id; if (!id) return;
    const hit = Object.keys(G.maps).find(k => G.maps[k].scene === id);
    if (hit && hit !== G.current) M.switchMap(hit);
  }
  const refresh = () => { if (B.on) B.render(); else M.update(); };

  // ---------- tokens ----------
  const SIZE = { tiny: 1, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 };
  const foeKey = e => 'e:' + e.id;
  const keyOf = x => typeof x === 'object' && x ? (x.id !== undefined && S.enemies.includes(x) ? foeKey(x) : String(x.id)) : (typeof x === 'string' && (x.startsWith('e:') || isMemberId(x)) ? x : (S.enemies.some(e => String(e.id) === String(x)) ? 'e:' + x : String(x)));
  function foeSize(e) {
    const M0 = window.SRDEngine && SRDEngine.MONSTERS; const k = String(e.slug || e.monster || ''); const m = M0 && (M0[k] || M0[k.replace(/^[a-z0-9]+:/i, '')]);
    return SIZE[String((m && m.size) || e.size || 'medium').toLowerCase()] || 1;
  }
  function sizeOf(key) { if (key.startsWith('e:')) { const e = S.enemies.find(x => 'e:' + x.id === key); return e ? foeSize(e) : 1; }
    const mk = window.Mounts && Mounts.mountOf(key); if (mk) return sizeOf(String(mk));   // a rider takes up its mount's space (js/mounts.js)
    return window.Summons ? Summons.sizeOf(key) : 1; }   // a summoned steed is Large (js/summons.js)
  const liveFoe = e => e && e.hp > 0 && !e.gone && !e.fled;
  function tokens() {
    const out = [];
    P.members.forEach(m => out.push({ key: String(m.id), kind: 'pc', name: memberName(m), face: B.memberFace ? B.memberFace(m) : esc(memberName(m)[0] || '?'), member: m }));
    S.enemies.filter(liveFoe).forEach(e => out.push({ key: foeKey(e), kind: 'foe', name: e.name, face: B.enemyFace ? B.enemyFace(e) : '👹', foe: e }));
    return out;
  }
  M.placed = x => !!st.tokens[keyOf(x)];
  // For js/terrain.js and js/reactions.js (walls, cover, paths, Opportunity Attacks).
  M._ = { sizeOf: k => sizeOf(k), keyOf: x => keyOf(x), foeKey: e => foeKey(e), inside: (x, y, s) => inside(x, y, s), occupied: (...a) => occupied(...a), liveKey: k => liveKey(k), tokens: () => tokens(), save: () => save(), rebuild: () => { built = false; } };
  // Height (js/terrain.js): tokens are only in each other's way when they overlap in height too. z: the mover's height, if not the one it has now.
  const vOver = (z1, s1, z2, s2) => z1 < z2 + s2 * SQ && z2 < z1 + s1 * SQ;
  // squeeze: a Large or bigger creature may stand where only a creature one size smaller fits (js/terrain.js)
  const occupied = (x, y, s, except, z, squeeze) => { if (z === undefined) z = (st.tokens[except] || {}).z || 0;
    return !!(window.Terrain && Terrain.solid(x, y, s, squeeze)) || Object.entries(st.tokens).some(([k, p]) => k !== except && liveKey(k) && !(window.Mounts && Mounts.pair(k, except)) && x < p.x + sizeOf(k) && p.x < x + s && y < p.y + sizeOf(k) && p.y < y + s && vOver(z, s, p.z || 0, sizeOf(k))); };
  const liveKey = k => k.startsWith('e:') ? S.enemies.some(e => foeKey(e) === k && liveFoe(e)) : P.members.some(m => String(m.id) === k);
  const inside = (x, y, s) => x >= 0 && y >= 0 && x + s <= st.cols && y + s <= st.rows;
  function freeNear(x, y, s, key) {
    for (let r = 0; r < Math.max(st.cols, st.rows); r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const nx = x + dx, ny = y + dy; if (inside(nx, ny, s) && !occupied(nx, ny, s, key)) return { x: nx, y: ny };
      }
    return { x: Math.max(0, Math.min(st.cols - s, x)), y: Math.max(0, Math.min(st.rows - s, y)) };
  }
  // New tokens: the party on the left, each foe its card distance to the right.
  function placeMissing() {
    if (prep) return;
    const tk = tokens(); let changed = false;
    const y0 = Math.max(0, Math.floor(st.rows / 2) - Math.floor(P.members.length / 2)), x0 = Math.min(2, st.cols - 1);
    tk.filter(t => t.kind === 'pc' && !st.tokens[t.key]).forEach((t, i) => { st.tokens[t.key] = freeNear(x0, y0 + i, 1, t.key); changed = true; });
    const lead = st.tokens[String(P.activeId)] || { x: x0, y: y0 };
    tk.filter(t => t.kind === 'foe' && !st.tokens[t.key]).forEach((t, i) => {
      const d = Math.round((parseInt(t.foe.dist) || (window.Range ? Range.START : 30)) / SQ);
      // to the right of the party; when the map ends before that distance and there is room on the left, to the left
      const sz = foeSize(t.foe), right = lead.x + Math.max(1, d), left = lead.x - Math.max(1, d) - (sz - 1);
      const fx = right + sz <= st.cols || left < 0 ? Math.min(st.cols - sz, right) : left;
      st.tokens[t.key] = freeNear(fx, lead.y + (i % 2 ? -1 : 1) * Math.ceil(i / 2), sz, t.key); changed = true;
    });
    // forget foes from older fights
    Object.keys(st.tokens).forEach(k => { if (k.startsWith('e:') && !S.enemies.some(e => foeKey(e) === k)) { delete st.tokens[k]; changed = true; } });
    if (window.Mounts) Mounts.link(st);   // a rider stands where its mount does (js/mounts.js)
    if (changed) save();
  }
  // Squares between two footprints, as feet (adjacent = 5 ft, diagonals 5 ft).
  function gapFeet(ka, kb) {
    const a = st.tokens[ka], b = st.tokens[kb]; if (!a || !b) return null;
    const sa = sizeOf(ka), sb = sizeOf(kb);
    const gx = Math.max(0, b.x - (a.x + sa - 1), a.x - (b.x + sb - 1)), gy = Math.max(0, b.y - (a.y + sa - 1), a.y - (b.y + sb - 1));
    const za = a.z || 0, zb = b.z || 0, gz = za === zb ? 0 : Math.max(0, Math.abs(za - zb) / SQ - ((za < zb ? sa : sb) - 1));   // height above the ground (js/terrain.js)
    return Math.max(gx, gy, gz) * SQ;
  }
  // Painted light under a token: the brightest square it covers (null when none is painted).
  const LORDER = ['bright', 'dim', 'dark', 'heavy'];
  M.lightAt = key => {
    const p = st.tokens[key]; if (!p || !st.light) return null; const s = sizeOf(key); let best = null;
    for (let y = p.y; y < p.y + s; y++) for (let x = p.x; x < p.x + s; x++) { const v = st.light[x + ',' + y]; if (v && (best === null || LORDER.indexOf(v) < LORDER.indexOf(best))) best = v; }
    return best;
  };
  M.paint = (x, y, v) => { if (!st.light) st.light = {}; if (!v || v === 'clear') delete st.light[x + ',' + y]; else st.light[x + ',' + y] = v; };
  M.setBrush = v => { G.brush = v || ''; if (G.brush) { G.tbrush = ''; G.open = true; } save(); built = false; M.update(); };
  M.clearLight = () => { st.light = {}; save(); built = false; B.render(); if (prep) M.update(); };
  M.active = () => shown();
  M.on = () => shown();
  // Feet between a foe and a party member (null when either token is off the map).
  M.feet = (e, mid) => shown() && e ? gapFeet(foeKey(e), String(mid || P.activeId)) : null;
  M.between = (a, b) => gapFeet(keyOf(a), keyOf(b));
  // Walk mover toward target up to maxFt, stopping once within stopAt ft. Returns feet moved.
  M.approach = (mover, target, maxFt, stopAt = 0) => {
    const km = keyOf(mover), kt = keyOf(target); const p = st.tokens[km]; if (!p || !st.tokens[kt]) return 0;
    const s = sizeOf(km); let moved = 0;
    while (moved + SQ <= maxFt && gapFeet(km, kt) > Math.max(stopAt, SQ)) {
      const here = gapFeet(km, kt); let best = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = p.x + dx, ny = p.y + dy;
        if (!inside(nx, ny, s) || occupied(nx, ny, s, km)) continue;
        const o = { x: p.x, y: p.y }; p.x = nx; p.y = ny; const d = gapFeet(km, kt); p.x = o.x; p.y = o.y;
        const tie = Math.abs(dx) + Math.abs(dy);                  // prefer straight steps on a tie
        if (d < here && (!best || d < best.d || (d === best.d && tie < best.tie))) best = { x: nx, y: ny, d, tie };
      }
      if (!best) break;
      p.x = best.x; p.y = best.y; moved += SQ;
    }
    if (moved) { save(); M.update(); }
    return moved;
  };
  // Step away from the nearest foes. Returns feet moved.
  M.retreat = (mover, maxFt) => {
    const km = keyOf(mover); const p = st.tokens[km]; if (!p) return 0;
    const foes = S.enemies.filter(liveFoe).map(foeKey).filter(k => st.tokens[k]); if (!foes.length) return 0;
    const near = () => Math.min(...foes.map(k => gapFeet(km, k)));
    const s = sizeOf(km); let moved = 0;
    while (moved + SQ <= maxFt) {
      const here = near(); let best = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = p.x + dx, ny = p.y + dy;
        if (!inside(nx, ny, s) || occupied(nx, ny, s, km)) continue;
        const o = { x: p.x, y: p.y }; p.x = nx; p.y = ny; const d = near(); p.x = o.x; p.y = o.y;
        if (d > here && (!best || d > best.d)) best = { x: nx, y: ny, d };
      }
      if (!best) break; p.x = best.x; p.y = best.y; moved += SQ;
    }
    if (moved) { save(); M.update(); }
    return moved;
  };
  // Forced movement: push `target` straight away from `from`. Returns feet moved.
  M.pushAway = (target, from, maxFt) => {
    const kt = keyOf(target), kf = keyOf(from); const p = st.tokens[kt]; if (!p || !st.tokens[kf]) return 0;
    const s = sizeOf(kt); let moved = 0;
    while (moved + SQ <= maxFt) {
      const here = gapFeet(kt, kf); let best = null;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const nx = p.x + dx, ny = p.y + dy;
        if (!inside(nx, ny, s) || occupied(nx, ny, s, kt)) continue;
        const o = { x: p.x, y: p.y }; p.x = nx; p.y = ny; const d = gapFeet(kt, kf); p.x = o.x; p.y = o.y;
        if (d > here && (!best || d > best.d)) best = { x: nx, y: ny, d };
      }
      if (!best) break; p.x = best.x; p.y = best.y; moved += SQ;
    }
    if (moved) { save(); M.update(); }
    return moved;
  };
  // ---------- teleports and other free moves ----------
  // free = { key (who, or null for any token), ft (limit or null), why }: the next drag costs no
  // movement and provokes no Opportunity Attacks.
  let free = null;
  M.free = () => free;
  M.freeMove = (who, feet, why) => {
    if (who === false) { free = null; } else free = { key: who ? keyOf(who) : null, ft: feet || null, why: why || 'Free move' };
    built = false; refresh();
  };
  M.toggleFree = () => M.freeMove(free ? false : null, null, 'Free move');
  M.moveTo = (x, cx, cy) => { const k = keyOf(x); const s = sizeOf(k); if (!inside(cx, cy, s) || occupied(cx, cy, s, k)) return false; st.tokens[k] = { x: cx, y: cy }; if (!S.combat.active) delete st.stale; save(); M.update(); return true; };

  // ---------- drawing ----------
  let built = false, lastSlot = null;
  // When a map is loaded (page opened, map shown or switched, a fight opens the Battle view) it scrolls so the
  // character you are playing is in the middle. Later redraws keep the scroll where you left it.
  let centerNext = true;
  let scrollAt = [0, 0];                // where the map is scrolled to, noted as it scrolls (reading it during a redraw would cost a layout)
  document.addEventListener('scroll', ev => { const t = ev.target; if (t && t.classList && t.classList.contains('bm-scroll')) scrollAt = [t.scrollLeft, t.scrollTop]; }, true);
  function centerOnParty() {
    const board = document.getElementById('bmBoard'), sc = board && board.parentNode; if (!sc || !sc.clientWidth || !sc.clientHeight) return false;   // not on screen yet: try on the next draw
    const k = [String(P.activeId)].concat(P.members.map(m => String(m.id))).find(id => st.tokens[id]); if (!k) return true;
    const p = st.tokens[k], s = sizeOf(k), mid = (o, v) => (o + (v + s / 2) * st.cell) * st.zoom;
    sc.scrollLeft = Math.max(0, mid(st.ox, p.x) - sc.clientWidth / 2); sc.scrollTop = Math.max(0, mid(st.oy, p.y) - sc.clientHeight / 2);
    scrollAt = [sc.scrollLeft, sc.scrollTop];
    return true;
  }
  M.center = () => { centerNext = true; M.update(); };
  // In a fight with the Battle view: its map slot. Otherwise (exploring): one on the Play screen.
  function mapSlot() {
    if (prep) return document.getElementById('prepMapSlot');
    if (B.on) return document.getElementById('btMapSlot');
    let s = document.getElementById('playMapSlot');
    if (!s) { const c = document.querySelector('#tab-play .play-center'); if (!c) return null; s = document.createElement('div'); s.id = 'playMapSlot'; s.className = 'play-map'; c.insertBefore(s, c.firstChild); }
    return s;
  }
  // Which map, and its link to a campaign scene.
  function mapBar() {
    const sc = campaignScene();
    const opts = Object.entries(G.maps).map(([id, m]) => `<option value="${id}" ${id === G.current ? 'selected' : ''}>${esc(m.name || id)}${m.scene ? ' 🔗' : ''}</option>`).join('');
    return `<div class="bm-maps"><label>Map <select onchange="BattleMap.switchMap(this.value)">${opts}</select></label>
      <button class="mini-btn ghost" onclick="BattleMap.newMap()" title="A new map for another place">➕ New</button>
      ${G.open ? `<input type="text" value="${esc(st.name || '')}" title="Name of this map" onchange="BattleMap.renameMap(this.value)" style="width:140px">
      <button class="mini-btn ghost" onclick="BattleMap.deleteMap()" title="Delete this map" aria-label="Delete this map">🗑️</button>` : ''}
      ${sc ? (st.scene === sc.id ? `<span class="chip" title="Opens by itself when the party is here">🔗 ${esc(sc.title)}</span><button class="mini-btn ghost" onclick="BattleMap.linkScene(false)">Unlink</button>`
        : `<button class="mini-btn ghost" onclick="BattleMap.linkScene()" title="Open this map whenever the party is in this campaign scene">🔗 Link to ${esc(sc.title)}</button>`) : (st.scene ? '<span class="chip muted">🔗 linked scene</span>' : '')}</div>`;
  }
  M.toggle = () => { if (!(S.combat && S.combat.active)) G.explore = !G.explore; else if (shown()) G.on = G.explore = false; else G.on = true; save(); if (shown()) { lastScene = undefined; followScene(); placeMissing(); centerNext = true; } built = false; refresh(); if (typeof renderCombatBar === 'function' && !S.combat.active) renderCombatBar(); };
  M.set = (k, v) => {
    v = parseFloat(v); if (isNaN(v)) return;
    if (k === 'across') { if (imgSize.w && v > 0) { st.cell = Math.max(8, (imgSize.w - st.ox) / v); k = null; } else { st.cols = Math.max(1, Math.round(v)); k = null; } }
    if (k === 'cell') st.cell = Math.max(8, v);
    if (k === 'ox') st.ox = v; if (k === 'oy') st.oy = v;
    if (k === 'zoom') st.zoom = Math.max(0.2, Math.min(3, v));
    if (k === 'rows' && !imgSize.w) st.rows = Math.max(1, Math.round(v));
    if (imgSize.w) { st.cols = Math.max(1, Math.floor((imgSize.w - st.ox) / st.cell)); st.rows = Math.max(1, Math.floor((imgSize.h - st.oy) / st.cell)); }
    Object.keys(st.tokens).forEach(t => { const p = st.tokens[t]; p.x = Math.min(p.x, st.cols - 1); p.y = Math.min(p.y, st.rows - 1); });
    save();
    // A value typed and then left by clicking something else (Done, Reset tokens, another box): the redraw
    // waits for the click to finish, so the button under the pointer is still there to take it.
    if (pressing) redrawLater = true; else redrawSetup();
  };
  // Redraw the map with its set-up boxes; the box being used keeps the keyboard (arrow keys and typing carry on).
  function redrawSetup() {
    const a = document.activeElement, again = a && a.matches && a.matches('.bm-settings input[type="number"]') ? a.getAttribute('onchange') : null;
    built = false; M.update();
    if (again) { const el = [...document.querySelectorAll('.bm-settings input[type="number"]')].find(x => x.getAttribute('onchange') === again); if (el && document.activeElement !== el) el.focus(); }
  }
  let pressing = false, redrawLater = false;
  const released = () => { pressing = false; if (redrawLater) { redrawLater = false; setTimeout(redrawSetup, 0); } };
  document.addEventListener('pointerdown', () => { pressing = true; }, true);
  document.addEventListener('pointerup', released, true);
  document.addEventListener('pointercancel', released, true);
  M.resetTokens = () => { st.tokens = {}; delete st.stale; placeMissing(); save(); built = false; centerNext = true; B.render(); };
  // A campaign fight loaded onto a plain grid (no picture, not linked to a scene, no light, walls or terrain painted) is a new place:
  // the party lines up at the start again instead of standing where the last fight left them. st.stale marks
  // those leftover places (set when a fight ends); moving a token yourself afterwards keeps your set-up.
  M.regroup = () => {
    if (!fightShown() || !st.stale || st.hasImg || st.scene || [st.light, st.terrain, st.edges].some(o => Object.keys(o || {}).length)) return false;
    const y0 = Math.max(0, Math.floor(st.rows / 2) - Math.floor(P.members.length / 2)), x0 = Math.min(2, st.cols - 1);
    const moved = P.members.some((m, i) => { const p = st.tokens[String(m.id)]; return p && (p.x !== x0 || p.y !== y0 + i); });
    if (!moved) return false;
    M.resetTokens(); logMsg('🗺️ New fight: the party is back at its starting places on the map (drag tokens to change that).'); return true;
  };
  if (typeof B.loadEncounter === 'function') { const load0 = B.loadEncounter; B.loadEncounter = (...a) => { const r = load0(...a); try { if (r === true) M.regroup(); } catch (e) { console.warn(e); } return r; }; }
  // Done (closing Set up) puts the brushes away, so the map goes back to moving tokens.
  M.toggleSettings = () => { G.open = !G.open; if (!G.open) brushesOff(); save(); built = false; M.update(); };
  const brushOn = () => !!G.open && (!!G.brush || !!(window.Terrain && Terrain.brushing()) || !!(prep && window.MapPrep && MapPrep.tool()));
  const px = n => n * st.cell * st.zoom;
  function settingsHTML() {
    const f = (k, v, label, step = 1, title = '') => `<label title="${title}">${label} <input type="number" step="${step}" value="${Math.round(v * 100) / 100}" onchange="BattleMap.set('${k}', this.value)"></label>`;
    return `<div class="bm-settings">
      <button type="button" class="mini-btn bm-upload" onclick="this.nextElementSibling.click()">🖼️ Upload map picture</button><input type="file" accept="image/*" aria-label="Map picture" onchange="BattleMap.upload(this)" hidden>
      ${img ? '<button class="mini-btn ghost" onclick="BattleMap.clearImage()">Remove picture</button>' : ''}
      ${f('cell', st.cell, 'Square (px)', 1, 'Size of one 5 ft square in the picture, in pixels')}
      ${f('across', st.cols, 'Squares across', 1, 'How many squares wide the map is; sets the square size for you')}
      ${img ? '' : f('rows', st.rows, 'Squares down', 1)}
      ${f('ox', st.ox, 'Offset x', 1, 'Shift the grid to line up with the picture')}${f('oy', st.oy, 'y', 1)}
      ${f('zoom', st.zoom, 'Zoom', 0.1)}
      ${prep ? '' : '<button class="mini-btn ghost" onclick="BattleMap.resetTokens()" title="Put every token back in its starting place">Reset tokens</button>'}
      ${prep ? '' : `<label title="Click or drag on squares to paint their light. Creatures use the brightest square they stand in.">🖌️ Paint light <select onchange="BattleMap.setBrush(this.value)">${[['', 'Off (move tokens)'], ['bright', '☀️ Bright'], ['dim', '🌗 Dim'], ['dark', '🌑 Dark'], ['heavy', '🌫️ Heavy'], ['clear', '🧽 Erase']].map(([v, l]) => `<option value="${v}" ${G.brush === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`}
      ${Object.keys(st.light || {}).length ? '<button class="mini-btn ghost" onclick="BattleMap.clearLight()">Clear light</button>' : ''}${window.Terrain ? Terrain.settingsHTML() : ''}</div>`;
  }
  // A set-up box with a typed value gives up focus before its panel is replaced (settleFocus, js/utils.js).
  const settle = el => { if (typeof settleFocus === 'function') settleFocus(el); };
  function build(slot) {
    settle(slot);
    const W = img ? imgSize.w * st.zoom : px(st.cols) + st.ox * st.zoom, H = img ? imgSize.h * st.zoom : px(st.rows) + st.oy * st.zoom;
    const g = st.cell * st.zoom;
    const board = `<div class="bm-scroll"${prep ? '' : ' tabindex="0" role="region" aria-label="Map, scrolls"'}><div class="bm-board" id="bmBoard"${prep ? ' tabindex="0" role="application" aria-roledescription="map board" aria-label="Map board" aria-describedby="mpHint"' : ' role="img" aria-label="Battle map. The party cards and the Enemies list name every creature on it, with its HP, AC and conditions."'} style="width:${W}px;height:${H}px;${img ? `background-image:url('${img}');background-size:${W}px ${H}px;` : ''}">
        <div class="bm-grid" style="left:${st.ox * st.zoom}px;top:${st.oy * st.zoom}px;width:${px(st.cols)}px;height:${px(st.rows)}px;background-size:${g}px ${g}px"></div>
        <div id="bmLight" class="bm-light"></div><div id="bmTerrain" class="bm-terrain"></div><div id="bmRange" class="bm-range"></div><div id="bmTokens"></div><div class="bm-ruler" id="bmRuler"></div></div></div>`;
    slot.innerHTML = prep ? `<div class="bm bm-prep">
      ${window.MapPrep ? MapPrep.toolsHTML() : ''}${!window.MapPrep || MapPrep.layoutTool() === 'grid' ? settingsHTML() : ''}
      ${board}${window.MapPrep ? MapPrep.hintHTML() : ''}</div>` : `<div class="bm">
      <div class="bm-head"><strong>🗺️ ${esc(st.name || 'Map')}</strong>${(t => `<span class="muted bm-help" title="${t}">${t}</span>`)(`Each square is 5 ft. Drag tokens or use the arrow keys to move${S.combat.active ? '; on your turn your own move uses your Speed' : ''}; click a foe to target${S.combat.active ? ' or attack' : ''} it.`)}
        <button class="mini-btn ${free ? 'on' : 'ghost'}" onclick="BattleMap.toggleFree()" title="Teleports, pushes and other moves that use no movement: the next token you drag moves for free and provokes no Opportunity Attacks">✨ ${free ? esc(free.why) + (free.ft ? ` (${free.ft} ft)` : '') + ': drag a token' : 'Free move'}</button>
        <span id="bmMove"></span>${window.MapPrep ? MapPrep.headHTML() : ''}${brushOn() ? '<span class="chip bm-painting" title="A paint brush is on: clicks and drags on the map paint. Press Done to put the brush away and move tokens again.">🖌️ Painting · Done to move tokens</span>' : ''}
        <button class="mini-btn ghost" onclick="BattleMap.toggleSettings()" title="${G.open ? 'Close set-up and go back to moving tokens' : 'Map picture, grid, light, walls and terrain'}">${G.open ? 'Done' : '⚙️ Set up'}</button>
        <button class="mini-btn ghost" onclick="BattleMap.toggle()" title="Hide the map (distances go back to the cards)" aria-label="Hide the map (distances go back to the cards)">✕</button></div>
      ${mapBar()}${G.open ? settingsHTML() : ''}
      ${board}</div>`;
    built = true;
    if (centerNext) scrollAt = [0, 0];
    else if (scrollAt[0] || scrollAt[1]) { const sc = slot.querySelector('.bm-scroll'); if (sc) { sc.scrollLeft = scrollAt[0]; sc.scrollTop = scrollAt[1]; } }
  }
  // Before the Battle view draws its cards: open the scene's map and give new creatures a token, so the
  // cards show map distances on this draw (it used to happen after the cards were drawn, one draw late).
  M.settle = () => { if (shown() && mapSlot()) { followScene(); placeMissing(); } };
  M.update = () => {
    const slot = mapSlot(); if (!slot) return;
    [document.getElementById('btMapSlot'), document.getElementById('playMapSlot')].forEach(x => { if (x && x !== slot && x.innerHTML) { settle(x); x.innerHTML = ''; } });
    if (slot !== lastSlot) { built = false; lastSlot = slot; centerNext = true; scrollAt = [0, 0]; }
    if (slot.parentNode) slot.parentNode.classList.toggle('map-main', shown() && slot.id === 'btMapSlot');   // the grid leads the Battle view (css/battle.css)
    if (!shown()) { if (slot.innerHTML) { settle(slot); slot.innerHTML = ''; } built = false; scrollAt = [0, 0]; return; }
    followScene();
    placeMissing();
    if (!built || !document.getElementById('bmBoard')) build(slot);
    if (centerNext && !dragging && centerOnParty()) centerNext = false;
    const ll = document.getElementById('bmLight');
    if (ll) ll.innerHTML = Object.entries(st.light || {}).map(([k, v]) => { const [x, y] = k.split(',').map(Number); if (x >= st.cols || y >= st.rows) return '';
      return `<i class="lt-${v}" style="left:${(st.ox + x * st.cell) * st.zoom}px;top:${(st.oy + y * st.cell) * st.zoom}px;width:${px(1)}px;height:${px(1)}px"></i>`; }).join('');
    if (window.Terrain) Terrain.draw();                     // walls, terrain and the move controls (js/terrain.js)
    const rl = document.getElementById('bmRange');
    if (rl) rl.innerHTML = rangeHTML();
    const board = document.getElementById('bmBoard'); if (board) board.classList.toggle('painting', brushOn());
    const layer = document.getElementById('bmTokens'); if (!layer || dragging) return;
    if (prep) { layer.innerHTML = window.MapPrep ? MapPrep.markersHTML(st, true) : ''; return; }
    const cur = B.currentId ? B.currentId() : null;
    layer.innerHTML = (window.MapPrep ? MapPrep.markersHTML(st, false) : '') + tokens().map(t => {
      const p = st.tokens[t.key]; if (!p) return '';
      const rides = t.kind === 'pc' && window.Mounts && Mounts.mountOf(t.key);   // drawn small on its mount's first square
      const s = rides ? 1 : sizeOf(t.key), down = t.kind === 'pc' ? (typeof memberDead === 'function' && memberDead(t.member)) : false;
      const card = t.kind === 'foe' ? document.querySelector(`#battle .bt-card[data-enemy="${t.foe.id}"]`) : null;
      const cls = [t.kind, String(cur) === (t.kind === 'foe' ? String(t.foe.id) : t.key) ? 'current' : '', t.kind === 'pc' && t.key === String(P.activeId) ? 'active' : '', rides ? 'riding' : '',
        t.kind === 'foe' && S.targetId === t.foe.id ? 'targeted' : '', card && card.classList.contains('valid') ? 'valid' : '', card && card.classList.contains('invalid') ? 'invalid' : '', down ? 'down' : ''].join(' ');
      const d = t.kind === 'foe' ? M.feet(t.foe, P.activeId) : null;
      const tgt = t.kind === 'foe' && S.targetId === t.foe.id && !down && t.foe.hp > 0, pk = card ? card.querySelector('.bt-picked') : null;   // the target's 🎯, and the rays/darts aimed at it
      return `<div class="bm-tok ${cls}" data-key="${t.key}" style="left:${(st.ox + p.x * st.cell) * st.zoom}px;top:${(st.oy + p.y * st.cell) * st.zoom}px;width:${px(s)}px;height:${px(s)}px;font-size:${Math.max(10, px(1) * 0.42)}px"
        title="${esc(t.name)}${d !== null ? ` · ${d} ft from ${esc(memberName(activeMember()))}` : ''}${tgt ? ' · 🎯 your target' : ''}"><span>${t.face}</span>${p.z ? `<b class="bm-z" title="${p.z} ft above the ground">↑${p.z}</b>` : ''}${d !== null ? `<em>${d}</em>` : ''}${tgt ? '<b class="bm-tgt" title="Your target">🎯</b>' : ''}${pk ? `<b class="bm-pick">${esc(pk.textContent)}</b>` : ''}</div>`;
    }).join('');
    if (keyMoved) { const tk = layer.querySelector(`.bm-tok[data-key="${keyMoved}"]`); keyMoved = null; if (tk && tk.scrollIntoView) tk.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
    // a new turn: bring the token whose turn it is into view when the grid is scrolled away from it (only this map's own scroll box)
    if (cur !== null && cur !== undefined && String(cur) !== lastCur) {
      lastCur = String(cur);
      const tk = layer.querySelector('.bm-tok.current'), sc = tk && tk.closest('.bm-scroll');
      if (sc && sc.clientHeight) {
        const y = tk.offsetTop, x = tk.offsetLeft, h = tk.offsetHeight, w = tk.offsetWidth;
        if (y < sc.scrollTop || y + h > sc.scrollTop + sc.clientHeight) sc.scrollTop = Math.max(0, y + h / 2 - sc.clientHeight / 2);
        if (x < sc.scrollLeft || x + w > sc.scrollLeft + sc.clientWidth) sc.scrollLeft = Math.max(0, x + w / 2 - sc.clientWidth / 2);
      }
    }
  };
  let lastCur = null;
  // ---------- in range of the armed action ----------
  // With an attack or spell picked in the action bar, the squares it reaches from the active character are shaded (long range
  // fainter). Squares count as gapFeet does (every square 5 ft, diagonals too), so the shape is a square around the token.
  // shortcut: ignores walls and height; cards and tokens still say "Can't" for a target behind Total Cover or above reach.
  M.reachOf = armed => {
    if (!armed || !window.Range) return null;
    if (armed.kind === 'weapon') {
      const w = S.weapons.find(x => x.id === armed.id); if (!w) return null; const r = Range.weaponReach(w);
      return r.ranged ? { normal: r.normal, long: r.long } : r.thrown ? { normal: Math.max(r.reach, r.normal), long: Math.max(r.reach, r.long) } : { normal: r.reach, long: r.reach };   // thrown: as Range.weaponCheck
    }
    if (armed.kind === 'spell') { const sp = S.spells.find(x => x.id === armed.id); const r = sp ? Range.spellReach(sp) : null; return r ? { normal: r, long: r } : null; }
    if (armed.kind === 'spellAtk') return { normal: 120, long: 120 };   // as Range.armedWhy
    return null;
  };
  function rangeHTML() {
    const k = String(P.activeId), p = st.tokens[k], r = p && M.reachOf(B.armed); if (!r) return '';
    const s = sizeOf(k);
    const box = (ft, cls) => {
      const n = Math.floor(ft / SQ), x0 = Math.max(0, p.x - n), y0 = Math.max(0, p.y - n), x1 = Math.min(st.cols, p.x + s + n), y1 = Math.min(st.rows, p.y + s + n);
      return x1 > x0 && y1 > y0 ? `<i class="${cls}" style="left:${(st.ox + x0 * st.cell) * st.zoom}px;top:${(st.oy + y0 * st.cell) * st.zoom}px;width:${px(x1 - x0)}px;height:${px(y1 - y0)}px"></i>` : '';
    };
    return (r.long > r.normal ? box(r.long, 'rg-long') : '') + box(r.normal, 'rg-normal');
  }

  // ---------- arrow keys ----------
  // The arrow keys move the active character's token one square; Home, Page Up, End and Page Down (7 9 1 3 on the number
  // pad) move it diagonally. It is the same move as a drag (js/terrain.js: Speed, walls, terrain, Opportunity Attacks).
  let keyMoved = null;
  const STEP = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], Home: [-1, -1], PageUp: [1, -1], End: [-1, 1], PageDown: [1, 1] };
  M.step = (dx, dy, key) => {
    const k = key || String(P.activeId), p = st.tokens[k]; if (!shown() || !p || G.open && brushOn()) return false;
    const ok = drop(k, p.x + dx, p.y + dy); if (ok) keyMoved = k; return ok;
  };
  document.addEventListener('keydown', ev => {
    const d = STEP[ev.key]; if (!d || !shown() || dragging || painting) return;
    const t = ev.target; if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const m = document.getElementById('modalOverlay'); if (m && m.style.display === 'flex') return;
    const tab = document.getElementById('tab-play'); if (!tab || !tab.classList.contains('active') || !document.getElementById('bmBoard')) return;
    // Shift + an arrow key moves your target's token (the keyboard way to drag a foe, UI-05 / WCAG 2.5.7)
    if (ev.shiftKey) { const e = S.enemies.find(x => x.id === S.targetId && x.hp > 0); if (!e || !st.tokens['e:' + e.id]) return; ev.preventDefault(); M.step(d[0], d[1], 'e:' + e.id); return; }
    ev.preventDefault(); M.step(d[0], d[1]);
  });

  // ---------- dragging ----------
  let dragging = null;
  let painting = false, paintFrom = null, paintId = null;   // paintFrom: where the last pointer event of this stroke was (in squares)
  // One square with whichever brush is on. True when it changed something.
  const paintSquare = (fx, fy) => {
    if (prep && window.MapPrep && MapPrep.tool()) return !!MapPrep.paint(Math.floor(fx), Math.floor(fy));   // starts, traps, hazards, loot
    if (window.Terrain && Terrain.brushing()) return !!Terrain.paint(fx, fy);   // walls and terrain (js/terrain.js)
    const x = Math.floor(fx), y = Math.floor(fy);
    if (x < 0 || y < 0 || x >= st.cols || y >= st.rows) return false;
    const k = x + ',' + y, before = (st.light || {})[k];
    M.paint(x, y, G.brush); return (st.light || {})[k] !== before;
  };
  // Every square the straight line from one point to another crosses, in order, without its two ends (points in squares).
  function squaresBetween(ax, ay, bx, by, fn) {
    let x = Math.floor(ax), y = Math.floor(ay); const ex = Math.floor(bx), ey = Math.floor(by);
    const dx = bx - ax, dy = by - ay, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    const ix = dx ? 1 / Math.abs(dx) : Infinity, iy = dy ? 1 / Math.abs(dy) : Infinity;
    let tx = dx ? (dx > 0 ? x + 1 - ax : ax - x) * ix : Infinity, ty = dy ? (dy > 0 ? y + 1 - ay : ay - y) * iy : Infinity;
    for (let n = Math.abs(ex - x) + Math.abs(ey - y); n > 1; n--) { if (tx < ty) { x += sx; tx += ix; } else { y += sy; ty += iy; } fn(x, y); }
  }
  // The pointer can cross several squares between two events (a fast drag), so the square brushes fill in the whole
  // path from the last event, not only the square under this one. The wall line brush follows the drag itself (js/terrain.js).
  const paintAt = ev => {
    const board = document.getElementById('bmBoard'); if (!board) return; const r = board.getBoundingClientRect();
    const fx = ((ev.clientX - r.left) / st.zoom - st.ox) / st.cell, fy = ((ev.clientY - r.top) / st.zoom - st.oy) / st.cell;
    const from = paintFrom, tb = window.Terrain && Terrain.brushing() ? Terrain.brush() : ''; paintFrom = { x: fx, y: fy };
    let ch = false;
    if (from && tb !== 'edge') {
      squaresBetween(from.x, from.y, fx, fy, (x, y) => { if (x >= 0 && y >= 0 && x < st.cols && y < st.rows) ch = paintSquare(x + 0.5, y + 0.5) || ch; });
      if (tb === 'erase') {                      // the eraser also takes the wall lines it passes over: retrace the path in small steps
        const n = Math.min(2000, Math.ceil(Math.max(Math.abs(fx - from.x), Math.abs(fy - from.y)) / 0.2));
        for (let i = 1; i < n; i++) ch = paintSquare(from.x + (fx - from.x) * i / n, from.y + (fy - from.y) * i / n) || ch;
      }
    }
    ch = paintSquare(fx, fy) || ch;
    if (ch) M.update();
  };
  document.addEventListener('pointerdown', ev => {
    if (brushOn() && ev.target.closest && ev.target.closest('#bmBoard')) { painting = true; paintFrom = null; paintId = ev.pointerId; if (window.Terrain) Terrain.paintStart(); if (window.MapPrep) MapPrep.paintStart(); paintAt(ev); ev.preventDefault(); return; }
    const tok = ev.target.closest && ev.target.closest('.bm-tok'); if (!tok) return;
    const board = document.getElementById('bmBoard'); const r = board.getBoundingClientRect();
    dragging = { key: tok.dataset.key, tok, sx: ev.clientX, sy: ev.clientY, ox: tok.offsetLeft, oy: tok.offsetTop, r, moved: false };
    tok.setPointerCapture && tok.setPointerCapture(ev.pointerId); ev.preventDefault();
  });
  document.addEventListener('pointermove', ev => {
    if (painting) { if (ev.pointerId === paintId) paintAt(ev); return; }   // one stroke follows one pointer
    if (!dragging) return;
    const dx = ev.clientX - dragging.sx, dy = ev.clientY - dragging.sy;
    if (Math.abs(dx) + Math.abs(dy) > 4) dragging.moved = true;
    if (!dragging.moved) return;
    dragging.tok.style.left = dragging.ox + dx + 'px'; dragging.tok.style.top = dragging.oy + dy + 'px'; dragging.tok.classList.add('drag');
    const c = cellAt(dragging.ox + dx, dragging.oy + dy), p = st.tokens[dragging.key];
    const ft = p ? Math.max(Math.abs(c.x - p.x), Math.abs(c.y - p.y)) * SQ : 0;
    const ruler = document.getElementById('bmRuler'); if (ruler) { ruler.style.left = dragging.ox + dx + 'px'; ruler.style.top = dragging.oy + dy - 18 + 'px'; ruler.textContent = window.Terrain ? Terrain.ruler(dragging.key, c.x, c.y) : `${ft} ft`; ruler.style.display = 'block'; }
  });
  document.addEventListener('pointerup', ev => {
    if (painting) { painting = false; paintFrom = null; save(); if (prep) { M.update(); return; } if (typeof saveData === 'function') saveData(); B.render(); return; }
    if (!dragging) return; const d = dragging; dragging = null;
    const ruler = document.getElementById('bmRuler'); if (ruler) ruler.style.display = 'none';
    if (!d.moved) { click(d.key); return; }
    const c = cellAt(d.tok.offsetLeft, d.tok.offsetTop);
    drop(d.key, c.x, c.y); M.update();
  });
  // A cancelled pointer (the browser took the touch over, or the pointer was lost) ends the stroke or the token drag.
  // What was painted so far is kept and saved, as on a release; a dragged token goes back to where it was.
  const cancelled = ev => {
    if (painting) {                               // only a real cancel: a touch loses its capture whenever the square under it is redrawn, and the stroke must go on
      if (ev.type !== 'pointercancel' || ev.pointerId !== paintId) return;
      painting = false; paintFrom = null; save(); if (typeof saveData === 'function') saveData(); B.render(); return;
    }
    if (!dragging || (ev.type === 'lostpointercapture' && ev.target !== dragging.tok)) return;
    dragging = null; const ruler = document.getElementById('bmRuler'); if (ruler) ruler.style.display = 'none';
    M.update();
  };
  document.addEventListener('pointercancel', cancelled);
  document.addEventListener('lostpointercapture', cancelled);
  const cellAt = (left, top) => ({ x: Math.round((left / st.zoom - st.ox) / st.cell), y: Math.round((top / st.zoom - st.oy) / st.cell) });
  function click(key) {
    if (key.startsWith('e:')) return B.fire(key.slice(2));
    if (typeof switchMember === 'function' && key !== String(P.activeId)) switchMember(key);
  }
  M.click = click;
  // Drop a token: the active character's own move on its turn spends movement.
  function drop(key, x, y) {
    const p = st.tokens[key]; if (!p) return false;
    const s = sizeOf(key);
    if (!inside(x, y, s) || occupied(x, y, s, key, undefined, true)) { logMsg('🚫 That square is taken or off the map.'); return false; }
    const ft = Math.max(Math.abs(x - p.x), Math.abs(y - p.y)) * SQ;
    const own = S.combat.active && key === String(P.activeId) && B.myTurn && B.myTurn();
    if (!S.combat.active) delete st.stale;   // placed by hand between fights: keep it for the next one (see M.regroup)
    // Walls, terrain costs, crawling, flying, jumping and Opportunity Attacks: js/terrain.js
    if (window.Terrain) return Terrain.drop(key, x, y, { free, own, clearFree: () => { free = null; built = false; } });
    if (free && (!free.key || free.key === key)) {
      if (free.ft && ft > free.ft) { logMsg(`🚫 ${free.why} reaches ${free.ft} ft; that square is ${ft} ft away.`); return false; }
      st.tokens[key] = { x, y };
      const t = tokens().find(q => q.key === key);
      logMsg(`✨ ${t ? t.name : 'Token'}: ${free.why}, ${ft} ft (no movement used, no Opportunity Attacks).`);
      free = null; built = false;
    } else if (own) {
      const left = B.moveLeft();
      if (ft > left) { logMsg(`🚫 Not enough movement: that is ${ft} ft and you have ${left} ft left.`); return false; }
      const before = window.Range ? Range.reachersOf(key) : [];
      st.tokens[key] = { x, y }; B.turn().move += ft;
      if (window.Range) Range.warnFrom(before, key, null);
      logMsg(`👣 ${memberName(activeMember())} moves ${ft} ft.`);
    } else st.tokens[key] = { x, y };
    save(); if (typeof saveData === 'function') saveData(); B.render(); return true;
  }
  M.drop = (x, cx, cy) => drop(keyOf(x), cx, cy);

  const w = (name, fn) => { const o = window[name]; if (typeof o === 'function') window[name] = (...a) => fn(o, a); };
  // A teleport spell (Misty Step, Dimension Door, Thunder Step...): the caster's next drag is the teleport.
  w('castSpell', (o, a) => {
    const sp = S.spells.find(x => x.id === a[0]); const before = sp ? JSON.stringify(S.spellSlots) + '|' + document.querySelectorAll('.log-entry').length : '';
    const r = o(...a);
    try {
      if (sp && r !== false && shown() && before !== JSON.stringify(S.spellSlots) + '|' + document.querySelectorAll('.log-entry').length) {
        const D = B.spellData ? B.spellData(sp) : null; const text = String((D && D.text) || sp.desc || '');
        const rng = String((D && D.range) || sp.range || 'self'), self = /^self/i.test(rng), rn = /^(\d+) feet/i.exec(rng);
        // Misty Step (Self, "up to 30 feet") or Dimension Door ("You teleport ... within range", 500 feet); not the long-distance Teleport
        if (/\bteleport/i.test(text) && !/^teleport/i.test(sp.name) && (self || (rn && /you teleport/i.test(text)))) {
          const m = /up to (\d+) feet/i.exec(text); const feet = self ? (m ? +m[1] : null) : +rn[1];
          M.freeMove(P.activeId, feet, sp.name);
          logMsg(`✨ ${sp.name}: drag ${memberName(activeMember())}'s token${feet ? ` up to ${feet} ft` : ''} to teleport.`);
        }
      }
    } catch (e) { console.warn(e); }
    return r;
  });
  w('renderPlay', (o, a) => { const r = o(...a); if (!B.on) M.update(); return r; });
  w('renderEnemies', (o, a) => { const r = o(...a); if (!B.on) M.update(); return r; });
  w('switchMember', (o, a) => { const r = o(...a); if (!B.on) M.update(); return r; });
  // Opening the Play tab: a map that loaded while the tab was hidden could not be scrolled yet.
  w('showTab', (o, a) => { const r = o(...a); if (centerNext && shown() && !B.on) M.update(); return r; });
  w('renderCombatBar', (o, a) => {
    const r = o(...a); const el = document.getElementById('combatBar');
    if (el && !S.combat.active && !el.querySelector('.bm-toggle')) el.insertAdjacentHTML('beforeend', `<button class="mini-btn bm-toggle ${G.explore ? 'on' : 'ghost'}" onclick="BattleMap.toggle()" title="Show or hide the map while exploring (it opens by itself when a fight starts)">🗺️ Map</button>`);
    return r;
  });
  window.addEventListener('storage', ev => { if (ev.key === 'soloDndEngineGame' && shown()) M.update(); });
  // Re-place tokens when a fight starts with new foes.
  w('startCombat', (o, a) => { const r = o(...a); if (shown()) { placeMissing(); built = false; centerNext = true; B.render(); } return r; });
  // When a fight ends, the tokens' places are leftovers from it (see M.regroup).
  w('endCombat', (o, a) => { const was = S.combat.active && shown(); const r = o(...a); if (was) { st.stale = true; save(); } return r; });
})();
