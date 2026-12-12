// =====================================================================
// SETTING TAB (engine.html): the living world guide (engine/setting.js).
// Browse, search and edit what play has recorded, add your own entries and
// history, open the guide as a readable page, export it (JSON, Markdown,
// HTML) and import one to seed this game. Like the rest of the page, every
// change is an action sent through run(action).
//
// Also: results from the character sheet's DM Mode drawer (localStorage
// 'soloDndSolo') flow in, and every setting is kept in a small library in
// this browser ('soloDndSettings') so a new game can start from it.
// Load after table.js and adventure.js.
// =====================================================================
(function () {
  const SET = SRDEngine.setting; if (!SET) return;
  const LIB_KEY = 'soloDndSettings', UI_KEY = 'soloDndSettingUi', SHEET_SOLO = 'soloDndSolo';
  const T = SET.TYPES;
  const ui = Object.assign({ view: 'entries', type: '', q: '', editing: null, adding: false, minor: false }, readJson(UI_KEY) || {});
  ui.editing = null; ui.adding = false;
  function readJson(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function saveUi() { try { localStorage.setItem(UI_KEY, JSON.stringify({ view: ui.view, type: ui.type, minor: ui.minor })); } catch (e) { /* full */ } }
  const docNow = () => game.view().setting || null;
  const Jq = o => esc(JSON.stringify(o));
  const short = (t, n) => { t = String(t || ''); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : t; };

  // ---- the tab itself: wrap the Adventure tab switcher and renderer ----
  const baseSetLeftTab = window.setLeftTab;
  window.setLeftTab = function (t) {
    if (t !== 'setting') { const p = $('settingPane'); if (p) p.style.display = 'none'; return baseSetLeftTab(t); }
    leftTab = 'setting';
    document.querySelectorAll('[data-left-tab]').forEach(b => b.classList.toggle('active', b.dataset.leftTab === 'setting'));
    $('advPane').style.display = 'none'; $('settingPane').style.display = '';
    renderSetting();
  };
  const baseRenderAdventure = window.renderAdventure;
  window.renderAdventure = function () { baseRenderAdventure(); if (leftTab === 'adventure') { try { worldPicker(); } catch (e) { console.warn(e); } } if (leftTab === 'setting') renderSetting(); };

  // ---- the world library: one shared document per world, in this browser ----
  // soloDndSettings = { key: { title, saved, entries, campaigns, world, pack, doc } }. The key is a ready-made
  // world's id (forgotten-realms) or your own world's id. Every game linked to a world (doc.world) syncs its
  // discoveries into that world's document here, so several campaigns build one setting.
  let libCache = null;
  function lib() { if (!libCache) libCache = readJson(LIB_KEY) || {}; return libCache; }
  function libWrite() { try { localStorage.setItem(LIB_KEY, JSON.stringify(libCache || {})); return true; } catch (e) { console.warn('Setting library is full:', e.message); return false; } }
  window.addEventListener('storage', e => { if (e.key === LIB_KEY) { libCache = null; if (leftTab === 'setting') renderSetting(); } });
  const strip = d => Object.assign(JSON.parse(JSON.stringify(d)), { seen: undefined, here: undefined });
  const keyOf = d => d.world || d.id;
  let lastRev = null;
  function mirror(force) {
    const d = docNow(); if (!d || !(d.entries.length || d.log.length)) return;
    const sig = d.id + '#' + keyOf(d) + '#' + d.rev; if (sig === lastRev && !force) return; lastRev = sig;
    libCache = null; const L = lib(); const key = keyOf(d);
    let doc;
    if (L[key] && L[key].doc) { doc = L[key].doc; SET.importDoc(doc, strip(d), 'sync'); }
    else doc = strip(d);
    doc.world = key;
    L[key] = { title: doc.title, saved: new Date().toISOString(), entries: doc.entries.length, campaigns: (doc.campaigns || []).length, world: key, pack: (SET.WORLDS[key] || {}).pack || null, doc };
    const ids = Object.keys(L).sort((a, b) => String(L[b].saved).localeCompare(L[a].saved));
    ids.slice(30).forEach(id => { if (id !== key) delete L[id]; });
    libWrite();
  }
  // A world as a document to start a game from: your copy in the library, topped up with anything new
  // in its ready-made pack (a newer pack version), or the pack itself the first time.
  function seedDoc(key) {
    const L = lib(); const mine = L[key] && L[key].doc; const book = SET.worldDoc(key);
    let d = mine ? JSON.parse(JSON.stringify(mine)) : book;
    if (!d) return null;
    if (mine && book) { SET.importDoc(d, book, 'merge'); d.entries.forEach(e => { if (e.source === 'setting' && e.imported) delete e.imported; }); }
    d.world = key;
    return d;
  }
  // Every world you can pick: yours (library) and ready-made ones (packs) you haven't used yet.
  function worlds() {
    const L = lib(); const out = [];
    Object.entries(L).forEach(([key, x]) => out.push({ key, title: x.title, entries: x.entries, campaigns: (x.doc && x.doc.campaigns || []).map(c => c.title || c.module), ready: !!SET.WORLDS[key], saved: x.saved, own: true }));
    Object.values(SET.WORLDS).forEach(w => { if (!L[w.id]) out.push({ key: w.id, title: w.title, entries: w.entries.length, campaigns: [], ready: true, own: false, pack: w.packName }); });
    return out.sort((a, b) => (b.ready ? 1 : 0) - (a.ready ? 1 : 0) || String(b.saved || '').localeCompare(String(a.saved || '')) || a.title.localeCompare(b.title));
  }
  // Puts a world into this game: 'keep' (and pull in what other campaigns added), 'new', or a world's key.
  function useWorld(choice, how, next) {
    mirror(true);
    const d = docNow();
    if (!choice || choice === 'keep') { const k = d && keyOf(d); const x = k && lib()[k]; if (x && x.doc) game.dispatch({ type: 'settingImport', doc: x.doc, mode: 'merge', world: k }); return true; }
    if (choice === 'new') { if (!d || !(d.entries.length || d.log.length)) return true; const t = prompt('Name of the new world:', 'Untitled world'); if (t === null) return false; return game.dispatch({ type: 'settingReset', title: t.trim() || undefined, next: !!next }).ok; }
    const doc = seedDoc(choice); if (!doc) { alert('That world is no longer in the library.'); return false; }
    const r = game.dispatch({ type: 'settingImport', doc, mode: how || 'replace', world: choice, next: !!next });
    if (!r.ok) alert(r.error);
    return r.ok;
  }
  window.settingUseWorld = function (key, how) {
    const x = worlds().find(w => w.key === key); if (!x) return;
    const d = docNow(); const same = d && keyOf(d) === key;
    if (same) { useWorld('keep'); render(); return; }
    if (how !== 'merge' && d && d.entries.length && !confirm(`Use "${x.title}" for this game?\n\nThis game's current world ("${d.title}") stays in the library with everything found so far.`)) return;
    if (useWorld(key, how)) render();
  };
  window.settingForget = function (key) {
    const L = lib(); const x = L[key]; if (!x) return;
    const ready = !!SET.WORLDS[key];
    if (!confirm(ready ? `Forget your discoveries in "${x.title}" and go back to the book version? (Export it first to keep a copy.)` : `Delete "${x.title}" from this browser's library? (Export it first to keep a copy.)`)) return;
    delete L[key]; libWrite(); if (docNow() && keyOf(docNow()) === key) lastRev = null; renderSetting();
  };
  window.settingWorldExport = function (key, kind) {
    const doc = seedDoc(key); if (!doc) return;
    if (kind === 'html') { const url = URL.createObjectURL(new Blob([SET.toHTML(doc, { date: today() })], { type: 'text/html' })); window.open(url, '_blank'); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    else download(fileBase(doc) + '.setting.json', JSON.stringify(Object.assign({ format: 'solo-dnd-setting' }, doc, { seen: undefined, here: undefined }), null, 2), 'application/json');
  };

  // ---- choosing the world when a campaign starts (Adventure tab) ----
  // Free play is the only campaign (moduleId 'sandbox'): a game already set in a library world keeps it; else the world
  // of a loaded module pack (Storm King's Thunder: the Forgotten Realms); else this game's own world, or a new one.
  function defaultWorld(moduleId) {
    if (window.__worldPick) return window.__worldPick;
    const d = docNow(); const has = d && (d.entries.length || d.log.length);
    if (has && d.world) return 'keep';
    const known = new Set(worlds().map(w => w.key));
    return [moduleId].concat(Object.keys(SRDEngine.MODULES || {})).map(id => SET.worldOfModule(id)).find(k => k && known.has(k)) || (has ? 'keep' : 'new');
  }
  function worldPicker() {
    const pick = $('modPick'); if (!pick || $('worldPick')) return;
    const mod = pick.value; const def = defaultWorld(mod); const d = docNow();
    const has = d && (d.entries.length || d.log.length);
    const opts = [];
    if (has) opts.push(['keep', `This game's world: ${d.title}`]);
    opts.push(['new', '🆕 A new world (unknown, built as you play)']);
    worlds().filter(w => !(has && keyOf(d) === w.key)).forEach(w => opts.push([w.key, `${w.ready ? '📚' : '📜'} ${w.title}${w.own ? ` (${w.entries} entries${w.campaigns.length ? ', ' + w.campaigns.length + ' campaign' + (w.campaigns.length === 1 ? '' : 's') : ''})` : ' (ready-made)'}`]));
    const sel = has && keyOf(d) === def ? 'keep' : def;
    const box = document.createElement('div'); box.className = 'inline-group'; box.style.marginTop = '6px';
    box.innerHTML = `<span class="muted" style="font-size:.8rem;white-space:nowrap" title="The setting this campaign takes place in. Its places, people and history come with it, and what you discover goes back into it.">🌍 World</span><select id="worldPick" aria-label="World" style="width:auto;flex:1" onchange="window.__worldPick=this.value">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    const row = pick.closest('.inline-group'); row.parentNode.insertBefore(box, row.nextSibling);
    pick.addEventListener('change', () => { window.__worldPick = null; const b = $('worldPick'); if (b) b.closest('.inline-group').remove(); worldPicker(); });
  }
  window.startCampaign = function (sure) {
    const id = $('modPick').value;
    if (!game.party().length) { alert('Add your party first (+ My party).'); return; }
    if (game.view().campaign && sure !== true) { askStartOver(); return; }   // the app's dialog, not confirm() (A11Y-12)
    const w = $('worldPick') ? $('worldPick').value : 'keep';
    if (!useWorld(w, null, !!game.view().campaign)) return;
    window.__worldPick = null;
    run({ type: 'loadModule', module: id });
  };
  const baseSave = window.save;
  window.save = function () { baseSave(); try { mirror(); } catch (e) { console.warn(e); } };

  // ---- DM Mode drawer results (character sheet) ----
  function sheetSolo() { const s = readJson(SHEET_SOLO); return s && Array.isArray(s.journal) ? s : null; }
  function harvestSheet() {
    const solo = sheetSolo(); if (!solo || !game) return false;
    const d = docNow(); const key = String(solo.seed || 'sheet');
    const cur = d && d.seen && d.seen.sheet && d.seen.sheet.key === key ? d.seen.sheet : null;
    if (!cur) { // first look: start from now; older results can be pulled in by hand
      const p = SET.soloPending(null, solo, { full: true });
      return game.dispatch({ type: 'settingHarvest', source: 'sheet', key, baseline: true, top: p.top, threads: p.threads.map(t => ({ id: t.id, status: t.status, notes: t.notes, name: t.name })) }).ok;
    }
    const p = SET.soloPending(cur, solo);
    if (!p.journal.length && !p.threads.length) return false;
    return game.dispatch({ type: 'settingHarvest', source: 'sheet', key, journal: p.journal, threads: p.threads, top: p.top }).ok;
  }
  function olderSheet() {
    const solo = sheetSolo(); const d = docNow(); if (!solo || !d || !d.seen.sheet) return null;
    const cur = d.seen.sheet; if (cur.key !== String(solo.seed || 'sheet') || cur.pulled) return null;
    const p = SET.soloPending(null, solo, { full: true });
    const journal = p.journal.filter(e => parseInt(String(e.id).replace(/^\D+/, '')) <= (cur.base ?? cur.seq));
    return journal.length || p.threads.length ? { journal, threads: p.threads } : null;
  }
  window.settingPullOlder = function () {
    const o = olderSheet(); const solo = sheetSolo(); if (!o || !solo) return;
    run({ type: 'settingHarvest', source: 'sheet', key: String(solo.seed || 'sheet'), journal: o.journal, threads: o.threads, older: true });
  };
  function boot() {
    if (typeof game === 'undefined' || !game) return setTimeout(boot, 50);
    try { if (harvestSheet()) render(); } catch (e) { console.warn(e); }
    window.addEventListener('storage', e => { if (e.key === SHEET_SOLO) { try { if (harvestSheet()) render(); } catch (x) { console.warn(x); } } });
    mirror();
  }
  document.addEventListener('DOMContentLoaded', () => setTimeout(boot, 0));

  // ---- exports ----
  function download(name, text, type) {
    const blob = new Blob([text], { type }); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const fileBase = d => (d.title || 'setting').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'setting';
  const today = () => new Date().toLocaleDateString();
  window.settingExport = function (kind) {
    const d = docNow(); if (!d) { alert('Nothing recorded yet.'); return; }
    if (kind === 'json') download(fileBase(d) + '.setting.json', JSON.stringify(Object.assign({ format: 'solo-dnd-setting' }, d, { seen: undefined, here: undefined }), null, 2), 'application/json');
    else if (kind === 'md') download(fileBase(d) + '.md', SET.toMarkdown(d, { date: today(), minor: ui.minor }), 'text/markdown');
    else if (kind === 'html') download(fileBase(d) + '.html', SET.toHTML(d, { date: today(), minor: ui.minor }), 'text/html');
  };
  window.settingOpenGuide = function () {
    const d = docNow() || SET.blank();
    const url = URL.createObjectURL(new Blob([SET.toHTML(d, { date: today(), minor: ui.minor })], { type: 'text/html' }));
    const w = window.open(url, '_blank'); if (!w) download(fileBase(d) + '.html', SET.toHTML(d, { date: today() }), 'text/html');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  function importInto(doc, label) {
    const has = docNow() && (docNow().entries.length || docNow().log.length);
    let mode = 'merge';
    if (has) {
      const a = prompt(`Bring in "${label}".\n\nType MERGE to add it to this game's setting (entries that match are combined),\nor REPLACE to swap this game's setting for it.`, 'MERGE');
      if (a === null) return; mode = /^r/i.test(a.trim()) ? 'replace' : 'merge';
    }
    run({ type: 'settingImport', doc, mode });
  }
  window.settingImportFile = function (e) {
    const f = e.target.files[0]; if (!f) return;
    const r = new FileReader();
    r.onload = ev => {
      try { const doc = JSON.parse(ev.target.result); const d = doc.setting && !doc.entries ? doc.setting : doc; if (!Array.isArray(d.entries)) throw new Error('no "entries" list: this is not a setting document or a game export with one'); importInto(d, d.title || f.name); }
      catch (err) { alert('Import failed: ' + err.message); }
      e.target.value = '';
    };
    r.readAsText(f);
  };
  window.settingFromLibrary = id => window.settingUseWorld(id, 'merge');
  window.settingRename = function () {
    const d = docNow(); const t = prompt('Name of this world or setting:', d ? d.title : ''); if (t === null || !t.trim()) return;
    run({ type: 'settingMeta', title: t.trim() });
  };
  window.settingOverview = function () {
    const v = $('setOverview').value; run({ type: 'settingMeta', summary: v });
  };
  window.settingNew = function () {
    if (!confirm('Start an empty setting document for this game? The current one stays in this browser\'s library (and you can export it first).')) return;
    const t = prompt('Name of the new world:', 'Untitled world'); if (t === null) return;
    run({ type: 'settingReset', title: t.trim() || undefined });
  };

  // ---- UI state changes ----
  window.settingUi = function (patch) { Object.assign(ui, patch); saveUi(); renderSetting(); };
  window.settingSearch = function (v) { ui.q = v; renderSetting(true); };
  function formVal(id) { const el = $(id); return el ? el.value : undefined; }
  window.settingSave = function (id) {
    const f = k => formVal(`se-${k}`);
    const entry = { type: f('type'), name: (f('name') || '').trim(), summary: f('summary'), details: f('details'), secrets: f('secrets'), region: f('region'), faction: f('faction'), role: f('role'), attitude: f('attitude'), status: f('status'), tags: (f('tags') || '').split(',').map(s => s.trim()).filter(Boolean), replaceTags: true };
    if (!entry.name) { alert('Give it a name.'); return; }
    Object.keys(entry).forEach(k => { if (entry[k] === undefined) delete entry[k]; });
    if (id) entry.id = id;
    const r = run({ type: 'settingEntry', entry });
    if (r && r.ok) { ui.editing = null; ui.adding = false; renderSetting(); }
  };
  window.settingNote = function (id) { const v = (formVal('sn-' + id) || '').trim(); if (v) run({ type: 'settingEntry', entry: { id, note: v } }); };
  window.settingMergePick = function (id) {
    const d = docNow(); const e = d.entries.find(x => x.id === id);
    const others = d.entries.filter(x => x.id !== id && x.type === e.type);
    if (!others.length) { alert(`No other ${T[e.type].label.toLowerCase()} to merge with.`); return; }
    const pick = prompt(`Merge "${e.name}" into which entry? Type its number:\n\n${others.map((x, i) => `${i + 1}. ${x.name}`).join('\n')}`);
    const x = others[parseInt(pick) - 1]; if (!x) return;
    run({ type: 'settingMerge', from: id, into: x.id });
  };
  window.settingDelete = function (id) { const e = docNow().entries.find(x => x.id === id); if (e && confirm(`Delete "${e.name}" from the setting?`)) run({ type: 'settingRemove', id }); };
  window.settingAddEvent = function () { const v = ($('setEventIn').value || '').trim(); if (v) run({ type: 'settingEvent', text: v }); };

  // ---- rendering ----
  function counts(d) { const s = SET.stats(d); return s; }
  function editForm(e) {
    e = e || { type: ui.type || 'npc', name: '', tags: [] };
    const opt = (list, v) => list.map(x => `<option value="${esc(x[0])}" ${x[0] === (v || '') ? 'selected' : ''}>${esc(x[1])}</option>`).join('');
    const inp = (k, ph, v) => `<input type="text" id="se-${k}" placeholder="${esc(ph)}" value="${esc(v || '')}">`;
    return `<div class="set-form">
      <div class="inline-group"><select id="se-type" style="width:auto">${opt(SET.ORDER.map(t => [t, T[t].icon + ' ' + T[t].one]), e.type)}</select>${inp('name', 'Name', e.name)}</div>
      <textarea id="se-summary" rows="2" placeholder="What it is, in a line or two">${esc(e.summary || '')}</textarea>
      <textarea id="se-details" rows="3" placeholder="More detail (description, history, what you found)">${esc(e.details || '')}</textarea>
      <div class="set-grid">${inp('region', 'Region (places)', e.region)}${inp('faction', 'Faction (people)', e.faction)}${inp('role', 'Role or job (people)', e.role)}
        <select id="se-attitude">${opt([['', 'Attitude…'], ['friendly', '🙂 friendly'], ['indifferent', '😐 indifferent'], ['hostile', '😠 hostile']], e.attitude)}</select>
        ${inp('status', 'Status (alive, dead, ruined, active, completed…)', e.status)}${inp('tags', 'Tags, comma separated', (e.tags || []).join(', '))}</div>
      <textarea id="se-secrets" rows="2" placeholder="DM notes / secrets (shown folded in the guide)">${esc(e.secrets || '')}</textarea>
      <div class="act-row"><button class="act-btn primary" onclick='settingSave(${Jq(e.id || null)})'>Save</button><button class="act-btn ghost" onclick="settingUi({editing:null,adding:false})">Cancel</button></div></div>`;
  }
  function card(e, busy) {
    if (ui.editing === e.id) return `<div class="set-card editing">${editForm(e)}</div>`;
    const meta = [e.role, e.faction && 'of ' + e.faction, e.region, e.attitude, e.status, e.standing !== undefined && e.standing !== null && e.standing !== '' ? `standing ${e.standing}` : '', e.page ? 'p.' + e.page : ''].filter(Boolean).join(' · ');
    const src = { module: '📚', generator: '🎲', you: '✍️', play: '🧭' }[e.source] || '';
    const more = e.details || (e.notes || []).length || (e.fields && Object.keys(e.fields).length) || e.secrets;
    return `<div class="set-card ${e.hidden ? 'hidden' : ''}" id="sc-${esc(e.id)}">
      <div class="set-head"><span>${T[e.type].icon} <b>${esc(e.name)}</b>${e.pinned ? ' <span class="set-star">★</span>' : ''} <span class="muted set-src" title="${esc(e.source || '')}${e.imported ? ' (imported)' : ''}">${src}${e.imported ? '📥' : ''}</span></span>
        <span class="set-tools">
          ${e.type === 'place' && game.view().campaign ? `<button class="act-btn" ${busy ? 'disabled' : ''} title="Go there (becomes a scene if it isn't one)" onclick='run({type:"settingVisit",entry:${Jq(e.id)}})'>📍</button>` : ''}
          <button class="act-btn ghost" title="${e.pinned ? 'Unpin' : 'Pin to the top'}" onclick='run({type:"settingEntry",entry:{id:${Jq(e.id)},pinned:${!e.pinned}}})'>📌</button>
          <button class="act-btn ghost" title="Edit" onclick='settingUi({editing:${Jq(e.id)},adding:false})'>✏️</button>
        </span></div>
      ${meta ? `<div class="muted set-meta">${esc(meta)}</div>` : ''}
      ${e.summary ? `<div class="set-sum">${esc(e.summary)}</div>` : ''}
      ${(e.tags || []).length ? `<div>${e.tags.map(t => `<span class="chip">${esc(t)}</span>`).join(' ')}</div>` : ''}
      <details ${ui.open === e.id ? 'open' : ''}><summary class="muted">${more ? 'More' : 'Notes'}${(e.notes || []).length ? ` (${e.notes.length})` : ''}</summary>
        ${e.details ? `<div class="set-det">${esc(e.details).replace(/\n/g, '<br>')}</div>` : ''}
        ${e.fields && Object.keys(e.fields).length ? `<div class="set-det">${Object.entries(e.fields).map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join(' · ')}</div>` : ''}
        ${e.secrets ? `<div class="set-det set-dm">🔒 ${esc(e.secrets).replace(/\n/g, '<br>')}</div>` : ''}
        ${(e.notes || []).length ? `<ul class="adv-list">${e.notes.map(n => `<li>${n.day ? `<span class="muted">Day ${n.day}</span> ` : ''}${esc(n.text)}</li>`).join('')}</ul>` : ''}
        <div class="inline-group" style="margin-top:4px"><input type="text" id="sn-${esc(e.id)}" placeholder="Add a note…" onkeydown='if(event.key==="Enter")settingNote(${Jq(e.id)})'><button class="act-btn" onclick='settingNote(${Jq(e.id)})'>Add</button></div>
        <div class="act-row" style="margin-top:4px">
          <button class="act-btn ghost" onclick='settingMergePick(${Jq(e.id)})' title="Combine with a duplicate">🔗 Merge…</button>
          <button class="act-btn ghost" onclick='run({type:"settingEntry",entry:{id:${Jq(e.id)},hidden:${!e.hidden}}})' title="Hidden entries stay out of the guide and exports to read">${e.hidden ? '👁️ Show' : '🙈 Hide'}</button>
          <button class="act-btn ghost" onclick='settingDelete(${Jq(e.id)})'>🗑️ Delete</button>
          ${e.firstDay ? `<span class="muted" style="font-size:.75rem;align-self:center">first noted day ${e.firstDay}${e.where ? ' at ' + esc(e.where) : ''}</span>` : ''}
        </div></details></div>`;
  }
  function matches(e, q) {
    if (!q) return true; q = q.toLowerCase();
    return [e.name, e.summary, e.details, e.region, e.faction, e.role, (e.tags || []).join(' '), (e.aliases || []).join(' '), (e.notes || []).map(n => n.text).join(' ')].some(x => String(x || '').toLowerCase().includes(q));
  }
  function renderSetting(keepFocus) {
    const pane = $('settingPane'); if (!pane || leftTab !== 'setting') return;
    const d = docNow(); const busy = game.view().combat.active;
    const s = d ? counts(d) : null;
    const h = [];
    const wk = d && keyOf(d); const ready = wk && SET.WORLDS[wk];
    h.push(`<div class="sub-card"><div class="set-title"><span title="Rename" role="button" tabindex="0" onclick="settingRename()" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();settingRename()}" style="cursor:pointer">📜 ${esc(d ? d.title : 'Untitled world')} ✏️</span></div>
      <div class="muted" style="font-size:.78rem">${d && d.campaigns.length ? 'From ' + esc(d.campaigns.map(c => c.title).join('; ')) : 'Fills in as you play: places, people, factions, lore, quests, history and the oracle\'s answers.'}</div>
      <details style="margin-top:4px"><summary class="muted">Overview</summary><textarea id="setOverview" rows="3" placeholder="What this world is like, in your words (the guide's opening)">${esc(d ? d.summary : '')}</textarea><button class="act-btn" onclick="settingOverview()">Save overview</button></details>
      <div class="act-row" style="margin-top:6px">
        <button class="act-btn primary" onclick="settingOpenGuide()" title="Open the setting as a readable guide (print or save it from there)">📖 Open guide</button>
        <button class="act-btn" onclick="settingExport('json')" title="Structured file: import it into another game or campaign">⬇️ JSON</button>
        <button class="act-btn" onclick="settingExport('md')">⬇️ Markdown</button>
        <button class="act-btn" onclick="settingExport('html')">⬇️ HTML</button>
        <label class="act-btn mini-btn" style="cursor:pointer" title="Bring in a setting (.setting.json, or a game export)">⬆️ Import<input type="file" accept=".json" style="display:none" onchange="settingImportFile(event)"></label>
        <button class="act-btn ghost" onclick="settingNew()" title="Start an empty setting for this game">New</button>
      </div>
      <div class="muted" style="font-size:.76rem;margin-top:5px">🌍 ${ready ? `Ready-made world${ready.packName ? ' from ' + esc(ready.packName) : ''}` : 'Your own world'}${wk && lib()[wk] ? ` · ${lib()[wk].campaigns || 0} campaign${lib()[wk].campaigns === 1 ? '' : 's'} share it` : ''}. What you find here goes back into it. <a href="#" onclick="settingUi({view:'worlds'});return false">All worlds…</a></div>
      ${olderSheet() ? `<div class="muted" style="font-size:.78rem;margin-top:6px">🔮 The DM Mode drawer has results from before this setting started. <button class="act-btn" onclick="settingPullOlder()">Pull them in</button></div>` : ''}
    </div>`);
    const views = [['entries', '📚 Entries'], ['timeline', `🕰️ Timeline${s ? ' ' + s.events : ''}`], ['oracle', `🔮 Oracle${s ? ' ' + s.oracle : ''}`], ['worlds', '🌍 Worlds']];
    h.push(`<div class="set-views">${views.map(([v, l]) => `<button class="${ui.view === v ? 'active' : ''}" onclick="settingUi({view:'${v}'})">${l}</button>`).join('')}</div>`);
    if (ui.view === 'entries') {
      h.push(`<div class="set-filter"><button class="chip ${!ui.type ? 'on' : ''}" onclick="settingUi({type:''})">All</button>${SET.ORDER.map(t => `<button class="chip ${ui.type === t ? 'on' : ''}" onclick="settingUi({type:'${t}'})">${T[t].icon} ${T[t].label}${s && s[t] ? ' ' + s[t] : ''}</button>`).join('')}</div>`);
      h.push(`<div class="inline-group"><input type="text" id="setSearch" placeholder="Search names, notes, tags…" value="${esc(ui.q)}" oninput="settingSearch(this.value)">
        <button class="act-btn" onclick="settingUi({adding:true,editing:null})">+ Add</button>
        <button class="act-btn" ${d && d.entries.length ? '' : 'disabled'} title="Pick a random known ${ui.type ? T[ui.type].one.toLowerCase() : 'entry'} (who turns up? which rumour?)" onclick='run(${Jq(Object.assign({ type: 'settingRandom' }, ui.type ? { of: ui.type } : {}))})'>🎲</button></div>`);
      if (ui.adding) h.push(`<div class="set-card editing">${editForm(null)}</div>`);
      const list = (d ? d.entries : []).filter(e => (!ui.type || e.type === ui.type) && matches(e, ui.q))
        .sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || (a.hidden ? 1 : 0) - (b.hidden ? 1 : 0) || SET.ORDER.indexOf(a.type) - SET.ORDER.indexOf(b.type) || String(a.name).localeCompare(b.name));
      h.push(`<div class="set-list">${list.map(e => card(e, busy)).join('') || `<div class="muted" style="padding:8px 0">${ui.q || ui.type ? 'Nothing matches.' : 'Nothing yet. Visit places, meet people, ask the oracle or roll a generator, and they show up here. Or add your own with + Add.'}</div>`}</div>`);
    } else if (ui.view === 'timeline') {
      h.push(`<div class="inline-group"><input type="text" id="setEventIn" placeholder="Add history or an event to the timeline…" onkeydown="if(event.key==='Enter')settingAddEvent()"><button class="act-btn" onclick="settingAddEvent()">Add</button></div>
        <label class="muted" style="font-size:.78rem"><input type="checkbox" ${ui.minor ? 'checked' : ''} onchange="settingUi({minor:this.checked})"> Show minor events (weather, camp, attitude changes) here and in exports</label>`);
      const items = (d ? d.log : []).filter(l => l.kind !== 'oracle' && (ui.minor || !l.minor)).slice().reverse();
      const multi = d && d.campaigns.length > 1; let last = null;
      h.push(`<div class="set-tl">${items.map(l => { const k = l.kind === 'history' ? 'World history' : `${multi && l.c !== null && l.c !== undefined ? (d.campaigns[l.c] || {}).title + ', ' : ''}Day ${l.day || '?'}`; const head = k !== last ? `<div class="adv-h">${esc(k)}</div>` : ''; last = k; return `${head}<div class="${l.minor ? 'muted' : ''}">${l.hour !== null && l.hour !== undefined ? `<span class="muted">${String(l.hour).padStart(2, '0')}:00</span> ` : ''}${esc(l.text)}</div>`; }).join('') || '<span class="muted">Nothing yet.</span>'}</div>`);
    } else if (ui.view === 'worlds') {
      const list = worlds();
      h.push(`<div class="muted" style="font-size:.8rem;margin-bottom:6px">Settings kept in this browser. 📚 ready-made worlds come from setting packs (modules/packs.js); 📜 are worlds you built in play. A campaign started in a world adds what it discovers back to it, so several campaigns can share one.</div>
        <div class="act-row" style="margin-bottom:6px"><button class="act-btn" onclick="settingNew()">🆕 New world for this game</button>${d && wk && lib()[wk] ? `<button class="act-btn" onclick="settingUseWorld(${Jq(wk)})" title="Bring in what other campaigns in this world discovered">⟳ Update from the world</button>` : ''}</div>`);
      h.push(list.map(w => `<div class="set-card ${d && wk === w.key ? 'editing' : ''}"><div class="set-head"><span>${w.ready ? '📚' : '📜'} <b>${esc(w.title)}</b>${d && wk === w.key ? ' <span class="chip chip-good">this game</span>' : ''}</span></div>
        <div class="muted set-meta">${w.entries} entries${w.campaigns.length ? ' · campaigns: ' + esc(w.campaigns.join('; ')) : ''}${w.ready ? ` · ready-made${(SET.WORLDS[w.key] || {}).packName ? ' (' + esc(SET.WORLDS[w.key].packName) + ')' : ''}` : ''}${(SET.WORLDS[w.key] || {}).modules ? ' · modules: ' + esc(SET.WORLDS[w.key].modules.map(m => (SRDEngine.MODULES[m] || {}).title || m).join(', ')) : ''}</div>
        ${(SET.WORLDS[w.key] || {}).summary ? `<div class="set-sum" style="font-size:.8rem">${esc(short(SET.WORLDS[w.key].summary, 220))}</div>` : ''}
        <div class="act-row" style="margin-top:4px">${d && wk === w.key ? '' : `<button class="act-btn primary" onclick="settingUseWorld(${Jq(w.key)})" title="Make this the world of this game">Use in this game</button><button class="act-btn" onclick="settingUseWorld(${Jq(w.key)},'merge')" title="Add its entries to this game's world">Merge in</button>`}
          <button class="act-btn ghost" onclick="settingWorldExport(${Jq(w.key)},'html')">📖</button><button class="act-btn ghost" onclick="settingWorldExport(${Jq(w.key)},'json')">⬇️</button>
          ${w.own ? `<button class="act-btn ghost" onclick="settingForget(${Jq(w.key)})" title="${w.ready ? 'Forget your discoveries (back to the book version)' : 'Delete from this browser'}">${w.ready ? '↺' : '🗑️'}</button>` : ''}</div></div>`).join('') || '<span class="muted">No worlds yet.</span>');
    } else {
      const items = (d ? d.log : []).filter(l => l.kind === 'oracle' && !l.minor).slice().reverse();
      h.push(`<div class="muted" style="font-size:.8rem;margin-bottom:4px">The oracle's answers are the facts you established about this world.</div><div class="set-tl">${items.map(l => `<div class="set-orc"><span class="muted">${l.day ? 'Day ' + l.day : ''}</span> ${esc(l.q || '')} <b>→ ${esc(l.a || '')}</b>${(l.keywords || []).length ? ` <span class="muted">(${esc(l.keywords.join(', '))})</span>` : ''}</div>`).join('') || '<span class="muted">No oracle questions yet.</span>'}</div>`);
    }
    pane.innerHTML = h.join('');
    if (keepFocus) { const el = $('setSearch'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }
  }
  window.renderSetting = renderSetting;

  // A small box on the Adventure tab: where you are, and a way in.
  SRDEngine.adventurePanels.push({
    id: 'setting', title: '📜 Setting',
    render(ctx) {
      const x = ctx.systems && ctx.systems.setting; const d = docNow();
      if (!d || !x) return `<span class="muted">The setting document fills in as you play.</span> <button class="act-btn" onclick="setLeftTab('setting')">Open</button>`;
      const c = x.counts;
      return `<div style="font-size:.82rem">${SET.ORDER.filter(t => c[t]).map(t => `${T[t].icon} ${c[t]}`).join(' · ') || '<span class="muted">Nothing yet.</span>'}</div>
        ${x.here && x.here.summary ? `<div class="muted" style="font-size:.8rem;margin-top:3px">📍 ${esc(x.here.name)}: ${esc(x.here.summary)}</div>` : ''}
        <div class="act-row" style="margin-top:4px"><button class="act-btn" onclick="setLeftTab('setting')">Open setting</button><button class="act-btn" onclick="settingOpenGuide()">📖 Guide</button>
        <button class="act-btn ghost" ${d.entries.some(e => e.type === 'npc') ? '' : 'disabled'} onclick="run({type:'settingRandom',of:'npc'})" title="A known NPC turns up">🎲 Someone known</button>
        <button class="act-btn ghost" ${d.entries.some(e => e.type === 'place') ? '' : 'disabled'} onclick="run({type:'settingRandom',of:'place'})" title="A known place">🎲 Somewhere known</button></div>`;
    }
  });
})();
