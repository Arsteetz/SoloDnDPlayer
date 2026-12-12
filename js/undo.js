// =====================================================================
// UNDO on Play: puts back the party, enemies, fight, map and log as they were before the last action.
// ---------------------------------------------------------------------
// - After each burst of saves (one click, one automatic turn: js/state.js saveNow, js/map.js save), Undo takes a copy
//   of the saved state: localStorage soloDndParty, soloDndSave, soloDndLog, soloDndMap and soloDndCharacters.
//   An unchanged copy is not kept, nor one where only the campaign link's counters moved (a visit to the Adventure page). Copies live in this tab's sessionStorage (soloDndUndo:N), at most MAX:
//   only what changed is stored, and a log that only grew stores the new lines.
// - ↶ Undo (header, or Ctrl+Z outside a text field) writes the copy before the last one back and reloads the
//   page, so every part of the app (sheet, party, fight, turn, map, walls, doors, log, journal) starts from it.
//   Press it again to go further back. Map pictures (IndexedDB) and the Adventure page are not undone; a step the Adventure page
//   already took (a visit synced the damage into the campaign) goes back on the sheet and the campaign takes the sheet's numbers.
// Undo.soon(), Undo.undo(), Undo.count(), Undo.label(), Undo.stop() (Delete All Data: no more copies before the reload)
// =====================================================================
(function () {
  const KEYS = ['soloDndParty', 'soloDndSave', 'soloDndLog', 'soloDndMap', 'soloDndCharacters'];
  const MAX = 40, IDX = 'soloDndUndo', BUSY = 'soloDndUndoing';
  const ss = window.sessionStorage;
  const idx = () => { try { const a = JSON.parse(ss.getItem(IDX) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const setIdx = a => ss.setItem(IDX, JSON.stringify(a));
  const entry = n => { try { return JSON.parse(ss.getItem(`${IDX}:${n}`) || 'null'); } catch (e) { return null; } };
  const read = () => { const o = {}; KEYS.forEach(k => { o[k] = localStorage.getItem(k); }); return o; };
  // An entry stores, per key: absent = same as the entry before; {v} = the value (null: no such key); {app} = the
  // entry before's value plus these characters (the log grows at its end).
  function full(list, i) {
    const out = {}, seen = {}, get = j => (j in seen ? seen[j] : (seen[j] = entry(list[j])));
    KEYS.forEach(k => {
      const apps = []; let j = i;
      for (; j >= 0; j--) { const e = get(j); const x = e && e.v && e.v[k]; if (!x) continue; if ('app' in x) { apps.unshift(x.app); continue; } out[k] = x.v === null ? null : x.v + apps.join(''); break; }
      if (j < 0) out[k] = apps.length ? apps.join('') : null;
    });
    return out;
  }
  let last = null;                                   // the full values of the newest copy
  let stopped = false;                               // Delete All Data is under way: no more copies until the page reloads
  let fresh = true;                                  // the page has just loaded: nothing the player did yet
  // Loading the page writes the same state back with its fields in another order (the foes' defaults come first): the same
  // values, so no step. Compared as data, object keys sorted; the log is not JSON and is compared as text.
  const canon = x => Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, canon(x[k])])) : x;
  const sameData = (a, b) => { if (a === b) return true; if (typeof a !== 'string' || typeof b !== 'string') return false; try { return JSON.stringify(canon(JSON.parse(a))) === JSON.stringify(canon(JSON.parse(b))); } catch (e) { return false; } };
  // A visit to the Adventure page publishes the campaign again and the sheet catches up (js/campaignsync.js). When that moved only
  // the link's counters and logged its 🔗 line, the game is the same: no step of its own (Undo would go back to the same state).
  // Moving a used campaign item from P.usedItems to P.usedDone (the campaign dropped it) is the sync's bookkeeping too: keepUndone
  // reads P.usedDone from the state now, so the step that used the item still gives it back.
  const LINK = ['campaignRev', 'campaignSeq', 'campaignTime', 'usedItems', 'usedDone'];
  const linkOnly = (prev, now) => KEYS.every(k => {
    if (sameData(prev[k], now[k])) return true;
    if (typeof prev[k] !== 'string' || typeof now[k] !== 'string') return false;
    if (k === 'soloDndLog') {
      if (!now[k].startsWith(prev[k])) return false;
      const d = document.createElement('div'); d.innerHTML = now[k].slice(prev[k].length);
      return d.children.length > 0 && [...d.children].every(x => /^🔗 Synced with the campaign/.test((x.textContent || '').trim()));
    }
    if (k !== 'soloDndParty') return false;
    try { const a = JSON.parse(prev[k]), b = JSON.parse(now[k]); LINK.forEach(f => { delete a[f]; delete b[f]; }); return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); } catch (e) { return false; }
  });
  // The Adventure page may already have taken the step being undone (a visit synced the sheet's HP into the campaign): the
  // campaign then publishes newer numbers than the party put back remembers, and loading would copy them over the undo. The
  // party put back is the newest edit: undoHold tells js/campaignsync.js to keep its numbers (the campaign then takes them).
  // Undoing a step the campaign sync itself made (its 🔗 or 💰 line) still takes the campaign's numbers again.
  // A campaign item the steps undone used up (a potion drunk) that the campaign has since dropped (P.usedDone, js/campaignsync.js)
  // comes back on the sheet as the character's own, marked campaignGive: engine/bridge.js pullSheet gives the campaign the item
  // again and the sheet's row is linked to it (applyLedger). Without the mark the sync would take it off the sheet again.
  // Changes back (the values being put back) in place.
  function keepUndone(back, undone) {
    const now = localStorage.getItem('soloDndParty');
    if (typeof back.soloDndParty !== 'string' || typeof now !== 'string' || /^(🔗 Synced with the campaign|💰 The party's coins)/.test((undone && undone.label) || '')) return;
    try {
      const b = JSON.parse(back.soloDndParty), n = JSON.parse(now);
      if (!b || !n || !b.campaignModule || b.campaignModule !== n.campaignModule || !((n.campaignRev || 0) > (b.campaignRev || 0))) return;
      b.undoHold = true;
      const rows = d => (d && Array.isArray(d.inventory) ? d.inventory.filter(i => i && i.campaign) : []);
      let sheetNow = null, sheetBack = null; try { sheetNow = JSON.parse(localStorage.getItem('soloDndSave') || 'null'); sheetBack = typeof back.soloDndSave === 'string' ? JSON.parse(back.soloDndSave) : null; } catch (e) {}
      const carried = new Set([...(n.members || []).flatMap(m => rows(m.data)), ...rows(sheetNow)].map(i => i.campaign));
      const used = new Set((Array.isArray(n.usedDone) ? n.usedDone : []).map(x => x && x.uid).filter(u => u && !carried.has(u)));
      const give = d => rows(d).forEach(i => { if (used.has(i.campaign)) { i.campaignGive = i.campaign; delete i.campaign; } });
      if (used.size) { (b.members || []).forEach(m => give(m.data)); if (sheetBack) { give(sheetBack); back.soloDndSave = JSON.stringify(sheetBack); } }
      back.soloDndParty = JSON.stringify(b);
    } catch (e) { /* the copy is put back as it is */ }
  }
  // the newest copy takes the state as it is now, and stays one step
  function replaceTop(list, now) {
    const top = list[list.length - 1], e = entry(top), before = list.length > 1 ? full(list, list.length - 2) : null;
    if (!e) return;
    e.v = diff(before, now) || {}; try { ss.setItem(`${IDX}:${top}`, JSON.stringify(e)); last = now; } catch (err) { console.warn('undo', err); }
  }
  const lastFull = () => { if (last) return last; const list = idx(); return (last = list.length ? full(list, list.length - 1) : null); };
  function diff(prev, now) {
    const v = {}; let any = false;
    KEYS.forEach(k => {
      if (prev && prev[k] === now[k]) return;
      any = true;
      v[k] = prev && typeof prev[k] === 'string' && typeof now[k] === 'string' && k === 'soloDndLog' && now[k].startsWith(prev[k]) ? { app: now[k].slice(prev[k].length) } : { v: now[k] };
    });
    return any ? v : null;
  }
  // the newest log line of this step, to name it on the button
  function labelOf(prev, now, v) {
    if (!prev || !v.soloDndLog || typeof now.soloDndLog !== 'string') return '';
    const d = document.createElement('div'); d.innerHTML = 'app' in v.soloDndLog ? v.soloDndLog.app.slice(-4000) : now.soloDndLog.slice(-4000);
    const l = d.lastElementChild || d; return (l.textContent || '').trim().slice(0, 90);
  }
  // hold(): a change that waits on windows (a level-up's choices) is one step: no copy until the release it returns is called
  let held = 0;
  const hold = () => { held++; let done = false; return () => { if (done) return; done = true; held = Math.max(0, held - 1); if (!held) soon(); }; };
  function capture() {
    if (stopped || held) return;
    const now = read();
    const list = idx(), prev = lastFull();
    // just after an undo the page loads and may save the same state with small tidy-ups: they replace the copy
    if (ss.getItem(BUSY) && list.length) return replaceTop(list, now);
    const v = diff(prev, now); if (!v) return;
    // a reload (F5) that only re-ordered the saved fields: without this the first Undo went back to the same state
    if (fresh && prev && list.length && KEYS.every(k => sameData(prev[k], now[k]))) return replaceTop(list, now);
    if (prev && list.length && linkOnly(prev, now)) return replaceTop(list, now);
    const n = (list.length ? list[list.length - 1] : 0) + 1;
    const e = { t: Date.now(), label: labelOf(prev, now, v), v: prev ? v : Object.fromEntries(KEYS.map(k => [k, { v: now[k] }])) };
    let tries = 0;
    for (;;) {
      try { ss.setItem(`${IDX}:${n}`, JSON.stringify(e)); break; }
      catch (err) { if (list.length < 2 || ++tries > MAX) { console.warn('undo: no room', err); return; } dropOldest(list); }
    }
    list.push(n); while (list.length > MAX) dropOldest(list);
    try { setIdx(list); } catch (err) { console.warn('undo', err); }
    last = now; drawButton();
  }
  // the oldest copy goes; the next one then holds its full values
  function dropOldest(list) {
    if (list.length < 2) return;
    const f = full(list, 1), e = entry(list[1]) || { t: 0, label: '', v: {} };
    e.v = Object.fromEntries(KEYS.map(k => [k, { v: f[k] }]));
    ss.removeItem(`${IDX}:${list[0]}`); list.shift();
    try { ss.setItem(`${IDX}:${list[0]}`, JSON.stringify(e)); } catch (err) { console.warn('undo', err); }
  }
  // One copy per burst of saves (a click's saves, an automatic turn): taken when the browser is next idle, so it
  // costs the click nothing (at most 1 s later).
  const idle = window.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 1000 }) : f => setTimeout(f, 0);
  const cancel = window.cancelIdleCallback || clearTimeout;
  let timer = null;
  const flush = () => { if (timer !== null) cancel(timer); timer = null; try { capture(); } catch (e) { console.warn('undo', e); } };
  function soon() { if (timer === null) timer = idle(flush); }
  // Delete All Data (js/state.js): a copy still waiting would run after the deletion and before the reload and leave a step to undo
  function stop() { stopped = true; if (timer !== null) cancel(timer); timer = null; }

  const count = () => Math.max(0, idx().length - 1);
  const label = () => { const list = idx(); const e = list.length > 1 ? entry(list[list.length - 1]) : null; return e ? e.label || 'the last change' : ''; };
  function undo() {
    const list = idx(); if (list.length < 2) return false;
    if (typeof saveNow === 'function' && typeof savePending === 'function' && savePending()) saveNow();   // typing not yet saved is a step too
    if (timer !== null) { flush(); return undo(); }
    const back = full(list, list.length - 2);
    keepUndone(back, entry(list[list.length - 1]));
    // nothing may save over the copy while the page reloads
    try { saveBlocked = true; clearTimeout(saveTimer); } catch (e) {}
    try { KEYS.forEach(k => { if (back[k] === null || back[k] === undefined) localStorage.removeItem(k); else localStorage.setItem(k, back[k]); }); }
    catch (e) { try { saveBlocked = false; } catch (x) {} alert('Undo failed: ' + e.message); return false; }
    ss.removeItem(`${IDX}:${list.pop()}`); setIdx(list); last = null;
    ss.setItem(BUSY, '1');
    location.reload();
    return true;
  }
  function drawButton() {
    const b = document.getElementById('undoBtn'); if (!b) return;
    const n = count(); b.disabled = !n;
    b.title = n ? `Undo (play): ${label()} (${n} step${n === 1 ? '' : 's'} back, Ctrl+Z)` : 'Undo (play): nothing to undo yet';
  }
  document.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || (e.key !== 'z' && e.key !== 'Z')) return;
    const t = e.target; if (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) return;   // text fields keep their own undo
    if ($('modalOverlay') && $('modalOverlay').style.display === 'flex') return;
    e.preventDefault(); undo();
  });
  document.addEventListener('DOMContentLoaded', () => {
    // after main.js has loaded the party: the state on screen is the first copy (or, after an undo, the one it went back to)
    setTimeout(() => { try { capture(); } catch (e) { console.warn('undo', e); } drawButton(); }, 0);
    { const acted = () => { fresh = false; ['pointerdown', 'keydown'].forEach(t => document.removeEventListener(t, acted, true)); }; ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, acted, true)); }
    // The tidy-ups of loading are over when the player does something, or when the loaded page is first idle: a copy still
    // waiting is taken first, so it joins the copy put back. With a fixed 600 ms a slow load's saves came after it and made a step
    // of their own, and the next Undo seemed to do nothing (SAVE-2).
    if (ss.getItem(BUSY)) {
      let over = false;
      const done = () => { if (over) return; over = true; flush(); ss.removeItem(BUSY); ['pointerdown', 'keydown', 'click'].forEach(k => document.removeEventListener(k, done, true)); drawButton(); };
      ['pointerdown', 'keydown', 'click'].forEach(k => document.addEventListener(k, done, true));
      const whenIdle = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(done, { timeout: 3000 }) : setTimeout(done, 600)), 0);
      if (document.readyState === 'complete') whenIdle(); else window.addEventListener('load', whenIdle, { once: true });
    }
    // Each press or key starts a new step: the copy of the step before is taken now, not at the next idle moment, so two quick
    // actions (an attack, then Action Surge) stay two steps (SAVE-3). Added after the listener above, so after an Undo it runs second.
    ['pointerdown', 'keydown', 'click'].forEach(k => document.addEventListener(k, () => { if (timer !== null) flush(); }, true));
  });
  window.Undo = { soon, undo, count, label, capture, flush, stop, hold };
})();
