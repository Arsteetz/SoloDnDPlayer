// =====================================================================
// SETTING DOCUMENT: a living world guide that play writes as it goes.
//
// Every place you visit or make, every person you meet or generate, every
// faction, clue, rumour, quest, notable item and creature, plus a timeline of
// what happened and a record of the oracle's answers, is gathered into one
// structured document (game state: state.setting). It works with any module,
// with Free play, and with the solo tools (oracle, NPC/quest/villain/city/
// dungeon generators), including the character sheet's DM Mode drawer.
//
// The document exports as JSON (to seed another campaign or another game),
// Markdown and a stand-alone HTML campaign guide, and imports back in
// (merge or replace). Changes go through actions, so undo, replay and saves
// stay exact, and an LLM can use the same actions as tools:
//   settingEntry, settingRemove, settingMerge, settingEvent, settingMeta,
//   settingImport, settingHarvest, settingVisit, settingRandom, settingReset
//
// Pure helpers for pages and tests: SRDEngine.setting.{blank, upsert, find,
// importDoc, toMarkdown, toHTML, solo Pending, stats, TYPES}.
// Load after module.js and world.js (and solo/solo.js if you use it).
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  if (!E.registerCampaignSystem) return;

  const TYPES = {
    place:    { icon: '📍', label: 'Places', one: 'Place' },
    npc:      { icon: '🧑', label: 'People', one: 'Person' },
    faction:  { icon: '🏳️', label: 'Factions', one: 'Faction' },
    lore:     { icon: '📜', label: 'Lore & rumours', one: 'Lore' },
    quest:    { icon: '📌', label: 'Quests & plots', one: 'Quest' },
    item:     { icon: '🗝️', label: 'Notable items', one: 'Item' },
    creature: { icon: '👹', label: 'Creatures', one: 'Creature' }
  };
  const ORDER = Object.keys(TYPES);
  const LOG_CAP = 3000, NOTE_CAP = 40;
  const clone = o => JSON.parse(JSON.stringify(o));
  const norm = s => String(s || '').toLowerCase().replace(/^(the|a|an)\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const firstLine = s => String(s || '').split('\n')[0].trim();
  const uniq = a => Array.from(new Set(a.filter(x => x !== undefined && x !== null && x !== '')));
  const short = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s; };
  const typeOf = t => (TYPES[t] ? t : ({ person: 'npc', people: 'npc', villain: 'npc', location: 'place', clue: 'lore', rumor: 'lore', rumour: 'lore', history: 'lore', monster: 'creature', relic: 'item', plot: 'quest', organisation: 'faction', organization: 'faction', group: 'faction' }[String(t || '').toLowerCase()] || null));

  // ------------------------------------------------------------------
  // The document
  // ------------------------------------------------------------------
  function blank(o = {}) {
    return { v: 1, id: o.id || 'setting', title: o.title || 'Untitled world', summary: o.summary || '', campaigns: [], seq: 0, rev: 0, entries: [], log: [], here: null, seen: { solo: {}, sheet: null } };
  }
  function find(doc, q) {
    const keys = [].concat(q.keys || [], q.key || []).filter(Boolean);
    for (const k of keys) { const e = doc.entries.find(x => (x.keys || []).includes(k)); if (e) return e; }
    if (q.id) { const e = doc.entries.find(x => x.id === q.id); if (e) return e; }
    if (q.name) {
      const n = norm(q.name); if (!n) return null;
      return doc.entries.find(x => (!q.type || x.type === q.type) && (norm(x.name) === n || (x.aliases || []).some(a => norm(a) === n))) || null;
    }
    return null;
  }
  const FIELDS = ['summary', 'details', 'secrets', 'region', 'faction', 'role', 'attitude', 'status', 'standing', 'page', 'terrain'];
  const LIVE = ['attitude', 'status', 'standing']; // follow the game even after you edit an entry
  // Adds or updates an entry. Automatic updates fill gaps and add notes; they never overwrite
  // what you typed (edited: true), except live fields (attitude, status, reputation).
  function upsert(doc, d, when = {}) {
    const type = typeOf(d.type); if (!type) throw new Error(`Unknown entry type "${d.type}". Types: ${ORDER.join(', ')}`);
    if (!d.name || !String(d.name).trim()) throw new Error('An entry needs a name.');
    let e = find(doc, { keys: d.keys, key: d.key, id: d.id, type, name: d.name });
    const created = !e;
    if (!e) {
      e = { id: 'e' + (++doc.seq), type, name: String(d.name).trim(), keys: [], tags: [], notes: [], source: d.source || 'play', firstDay: when.day || null, c: when.c ?? null, where: when.place || null };
      doc.entries.push(e);
      if (d.by === 'you' && doc.removed) doc.removed = doc.removed.filter(t => !(t.type === type && norm(t.name) === norm(d.name)));
    }
    e.keys = uniq((e.keys || []).concat(d.keys || [], d.key || []));
    const own = d.by === 'you';
    FIELDS.forEach(f => {
      if (d[f] === undefined || d[f] === null || d[f] === '') return;
      if (own || created || LIVE.includes(f) || !e[f] || (!e.edited && f !== 'summary')) e[f] = d[f];
    });
    if (d.fields) e.fields = Object.assign({}, e.fields || {}, d.fields);
    if (d.tags) e.tags = own && d.replaceTags ? uniq([].concat(d.tags)) : uniq((e.tags || []).concat(d.tags));
    if (d.aliases) e.aliases = uniq((e.aliases || []).concat(d.aliases));
    if (own) { e.edited = true; if (d.id && d.name && !created) e.name = String(d.name).trim(); }
    ['pinned', 'hidden'].forEach(f => { if (typeof d[f] === 'boolean') e[f] = d[f]; });
    if (d.note) addNote(e, d.note, when);
    if (!created && when.day) e.lastDay = when.day;
    doc.rev++;
    return e;
  }
  function addNote(e, text, when = {}) {
    text = String(text || '').trim(); if (!text) return;
    e.notes = e.notes || [];
    if (e.notes.some(n => n.text === text)) return;
    e.notes.push({ day: when.day || null, c: when.c ?? null, text });
    if (e.notes.length > NOTE_CAP) e.notes.splice(0, e.notes.length - NOTE_CAP);
  }
  function addLog(doc, l, when = {}) {
    const item = Object.assign({ id: 'l' + (++doc.seq), day: when.day || null, hour: when.hour ?? null, c: when.c ?? null, place: when.place || null }, l);
    if (!item.text) return null;
    const last = doc.log[doc.log.length - 1];
    if (last && last.text === item.text && last.day === item.day) return last; // the same line twice in a row
    doc.log.push(item);
    if (doc.log.length > LOG_CAP) doc.log.splice(0, doc.log.length - LOG_CAP);
    doc.rev++;
    return item;
  }
  function stats(doc) {
    const out = {}; ORDER.forEach(t => { out[t] = 0; });
    (doc.entries || []).forEach(e => { if (!e.hidden) out[e.type] = (out[e.type] || 0) + 1; });
    out.events = (doc.log || []).filter(l => l.kind !== 'oracle' && !l.minor).length;
    out.oracle = (doc.log || []).filter(l => l.kind === 'oracle' && !l.minor).length;
    return out;
  }

  // Removed entries leave a marker (doc.removed) so a world shared by several games doesn't bring them back.
  const tombOf = e => ({ type: e.type, name: e.name, keys: (e.keys || []).slice() });
  const hitsTomb = (t, e) => (t.keys || []).some(k => (e.keys || []).includes(k)) || (t.type === e.type && norm(t.name) === norm(e.name) && norm(t.name) !== '');
  function bury(doc, e) { doc.removed = doc.removed || []; if (!doc.removed.some(t => hitsTomb(t, e))) doc.removed.push(tombOf(e)); if (doc.removed.length > 500) doc.removed.splice(0, doc.removed.length - 500); }
  const buried = (doc, e) => (doc.removed || []).some(t => hitsTomb(t, e));

  // Merges another setting document into this one, replaces it, or syncs it in:
  //   merge   (bringing a setting into a game): entries match by key, then by type and name; matched
  //           entries keep what you wrote here and gain the other's notes and tags; its history goes first.
  //   sync    (a game's discoveries flowing back to its world in the library): the other's fields win,
  //           its new history goes last, and entries it removed are removed here too.
  //   replace (start this game from that setting).
  function importDoc(doc, other, mode = 'merge') {
    if (other && other.setting && !other.entries) other = other.setting; // a whole game export
    if (!other || !Array.isArray(other.entries)) throw new Error('That is not a setting document (no "entries" list).');
    other = clone(other);
    if (mode === 'replace') {
      const seen = doc.seen;
      Object.keys(doc).forEach(k => delete doc[k]);
      Object.assign(doc, blank(), other, { seen: seen || { solo: {}, sheet: null } });
      doc.seq = Math.max(doc.seq || 0, ...doc.entries.map(e => parseInt(String(e.id).slice(1)) || 0), ...doc.log.map(l => parseInt(String(l.id).slice(1)) || 0));
      doc.rev = (doc.rev || 0) + 1;
      return { added: doc.entries.length, merged: 0 };
    }
    const sync = mode === 'sync';
    doc.campaigns = doc.campaigns || []; doc.entries = doc.entries || []; doc.log = doc.log || [];
    const cmap = {};
    (other.campaigns || []).forEach((c, i) => {
      const at = doc.campaigns.findIndex(x => x.cid && x.cid === c.cid);
      if (at >= 0) cmap[i] = at; else { cmap[i] = doc.campaigns.length; doc.campaigns.push(Object.assign({}, c, sync ? {} : { imported: c.imported || other.title || true })); }
    });
    const cOf = c => (c !== null && c !== undefined ? cmap[c] ?? null : null);
    (other.removed || []).forEach(t => { for (let i = doc.entries.length - 1; i >= 0; i--) if (hitsTomb(t, doc.entries[i])) doc.entries.splice(i, 1); doc.removed = doc.removed || []; if (!doc.removed.some(x => hitsTomb(x, Object.assign({ keys: [] }, t)) || hitsTomb(t, Object.assign({ keys: [] }, x)))) doc.removed.push(t); });
    let added = 0, merged = 0;
    const ids = new Set(doc.entries.map(e => e.id));
    other.entries.forEach(o => {
      if (buried(doc, o)) {
        // sync: an entry you made again by hand in a game (after deleting it) lifts the marker
        if (!(sync && o.source === 'you' && !(other.removed || []).some(t => hitsTomb(t, o)))) return;
        doc.removed = doc.removed.filter(t => !hitsTomb(t, o));
      }
      const e = find(doc, { keys: o.keys, type: o.type, name: o.name });
      if (!e) {
        const n = Object.assign({}, o, { c: cOf(o.c) });
        if (!sync) n.imported = o.imported || other.title || true;
        if (!sync || ids.has(n.id) || !n.id) n.id = 'e' + (++doc.seq);
        while (ids.has(n.id)) n.id = 'e' + (++doc.seq);
        ids.add(n.id);
        (n.notes || []).forEach(x => { x.c = cOf(x.c); });
        doc.entries.push(n); added++;
      } else if (sync) {
        FIELDS.forEach(f => { if (o[f] !== undefined && o[f] !== null && o[f] !== '') e[f] = o[f]; });
        if (o.edited) { e.name = o.name; e.edited = true; }
        e.keys = uniq((e.keys || []).concat(o.keys || [])); e.tags = uniq((e.tags || []).concat(o.tags || [])); e.aliases = uniq((e.aliases || []).concat(o.aliases || []));
        if (o.fields) e.fields = Object.assign({}, e.fields || {}, o.fields);
        ['pinned', 'hidden'].forEach(f => { if (typeof o[f] === 'boolean') e[f] = o[f]; });
        (o.notes || []).forEach(x => addNote(e, x.text, { day: x.day, c: cOf(x.c) }));
        merged++;
      } else {
        upsert(doc, Object.assign({}, o, { id: e.id, by: undefined, note: undefined }), {});
        (o.notes || []).forEach(x => addNote(e, x.text, { day: x.day, c: cOf(x.c) }));
        merged++;
      }
    });
    const key = l => `${l.c}|${l.day}|${l.text}`;
    const have = new Set(doc.log.map(key));
    const logs = (other.log || []).map(l => Object.assign({}, l, { id: 'l' + (++doc.seq), c: cOf(l.c) })).filter(l => !have.has(key(l)) && (have.add(key(l)), true));
    // merge: earlier campaigns' history goes before this one's; sync: the game's new lines go last
    doc.log = sync ? doc.log.concat(logs) : logs.concat(doc.log);
    if (doc.log.length > LOG_CAP) doc.log.splice(0, doc.log.length - LOG_CAP);
    const named = t => t && t !== 'Untitled world';
    if (sync ? named(other.title) : !named(doc.title) && other.title) doc.title = other.title;
    if (sync ? other.summary : !doc.summary && other.summary) doc.summary = other.summary;
    if (!doc.world && other.world) doc.world = other.world;
    doc.rev = (doc.rev || 0) + 1;
    return { added, merged };
  }

  // ------------------------------------------------------------------
  // Ready-made worlds (a content pack's "settings" section) and modules set in them
  // ------------------------------------------------------------------
  // settings: { 'forgotten-realms': { title, summary, modules: ['skt'], entries: [{type, name, summary,
  //   details, secrets, region, faction, role, tags, page}], history: [{text, when}] } }
  const WORLDS = {};
  const slugOf = s => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function registerWorlds(section, pack = {}) {
    const problems = []; let count = 0;
    Object.entries(section || {}).forEach(([id, w]) => {
      if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) { problems.push({ entry: id, message: 'a setting id must be lowercase letters, digits and dashes' }); return; }
      if (!w || typeof w !== 'object' || !w.title) { problems.push({ entry: id, message: 'a setting needs a title' }); return; }
      const bad = (w.entries || []).filter(e => !typeOf(e.type) || !e.name);
      bad.forEach(e => problems.push({ entry: id, level: 'warning', message: `entry ${JSON.stringify(e.name || '(no name)')}: needs a name and a type (${ORDER.join(', ')})` }));
      WORLDS[id] = Object.assign({ id, pack: pack.id || null, packName: pack.name || null }, w, { entries: (w.entries || []).filter(e => typeOf(e.type) && e.name) });
      count++;
    });
    return { count, problems };
  }
  function unregisterWorlds(packId) { Object.keys(WORLDS).forEach(id => { if (WORLDS[id].pack === packId) delete WORLDS[id]; }); }
  // A ready-made world as a setting document (its entries are marked source "setting").
  function worldDoc(id) {
    const w = WORLDS[id]; if (!w) return null;
    const doc = blank({ id: 'world-' + id, title: w.title, summary: w.summary || '' });
    doc.world = id; doc.pack = w.pack || null;
    w.entries.forEach(e => {
      const type = typeOf(e.type); const key = `world:${id}:${type}:${slugOf(e.name)}`;
      const n = { id: 'e' + (++doc.seq), type, name: e.name, keys: uniq([key].concat(e.keys || [])), tags: uniq(e.tags || []), notes: [], source: 'setting', firstDay: null, c: null, where: null };
      FIELDS.forEach(f => { if (e[f] !== undefined && e[f] !== '') n[f] = e[f]; });
      ['aliases', 'fields', 'pinned'].forEach(f => { if (e[f] !== undefined) n[f] = clone(e[f]); });
      doc.entries.push(n);
    });
    (w.history || []).forEach(h => { const t = typeof h === 'string' ? { text: h } : h; doc.log.push({ id: 'l' + (++doc.seq), kind: 'history', day: null, hour: null, c: null, place: null, era: t.when || null, text: t.when ? `${t.when}: ${t.text}` : t.text }); });
    return doc;
  }
  // Which ready-made world a module is set in: the module's own "setting" field, or a world listing it.
  function worldOfModule(moduleId) {
    const p = (E.MODULES || {})[moduleId];
    if (p && p.setting) return p.setting;
    const w = Object.values(WORLDS).find(x => (x.modules || []).includes(moduleId));
    return w ? w.id : null;
  }
  if (E.content && E.content.section) E.content.section('settings', { add: (sec, pack) => registerWorlds(sec, pack), remove: unregisterWorlds });

  // ------------------------------------------------------------------
  // Solo results (oracle, generators, threads) -> the document
  // ------------------------------------------------------------------
  const seqOf = id => parseInt(String(id || '').replace(/^\D+/, '')) || 0;
  const SOLO_TYPES = { npc: 'npc', villain: 'npc', quest: 'quest', place: 'place', clue: 'lore', rumour: 'lore', lore: 'lore', faction: 'faction', item: 'item' };
  const SOLO_MINOR = ['travel', 'camp', 'fate', 'explore', 'monster', 'dungeon', 'challenge'];
  const SOLO_SKIP = ['note', 'check'];
  const ICON = { oracle: '🔮', keyword: '🗝️', event: '⚡', npc: '🧑', quest: '📜', villain: '😈', travel: '🧭', camp: '⛺', fate: '🌅', explore: '🔦', dungeon: '🏚️', city: '🏙️', rumour: '👂', monster: '👹', module: '🗺️', scene: '🎬', challenge: '🧗', roll: '🎲' };
  const threadSig = t => `${t.status}|${String(t.notes || '').length}|${t.name}`;
  // What a solo state has that the document hasn't taken yet (slim copies, for an action payload).
  function soloPending(cursor, solo, o = {}) {
    cursor = cursor || { seq: 0, threads: {} };
    const from = o.full ? 0 : cursor.seq || 0;
    const journal = (solo.journal || []).filter(e => seqOf(e.id) > from && !SOLO_SKIP.includes(e.kind)).map(e => ({ id: e.id, kind: e.kind, title: e.title, text: e.text, day: e.day, place: e.place, data: slimData(e) }));
    const threads = (solo.threads || []).filter(t => o.full || (cursor.threads || {})[t.id] !== threadSig(t)).map(t => ({ id: t.id, kind: t.kind, name: t.name, notes: t.notes, status: t.status, day: t.day, data: t.data && t.data.npc ? { npc: t.data.npc } : {} }));
    const top = Math.max(0, ...(solo.journal || []).map(e => seqOf(e.id)), solo.seq || 0);
    return { journal, threads, top };
  }
  function slimData(e) {
    const d = e.data || {};
    if (e.kind === 'oracle') return { answer: d.answer, dice: d.dice, likeName: d.likeName, keywords: (d.children || []).filter(c => c.name === 'Keywords').map(c => c.text) };
    if (e.kind === 'keyword') return { words: d.words };
    if (e.kind === 'city') return { rumours: d.rumours };
    if (e.kind === 'npc') return { npc: d.npc };
    return {};
  }
  function applySolo(doc, src, cursor, p, when) {
    const tag = src === 'sheet' ? 'DM drawer' : 'solo';
    (p.journal || []).forEach(e => {
      const w = Object.assign({}, when, e.day ? { day: e.day } : {}, e.place ? { place: e.place } : {});
      const icon = ICON[e.kind] || '🎲'; const d = e.data || {};
      if (e.kind === 'oracle') {
        addLog(doc, { kind: 'oracle', q: e.title, a: e.text, keywords: d.keywords || [], dice: d.dice || null, text: `${e.title} → ${e.text}${(d.keywords || []).length ? ` (keywords: ${d.keywords.join(', ')})` : ''}`, source: tag }, w);
      } else if (e.kind === 'keyword') {
        if (e.title && e.title !== 'Keywords') addLog(doc, { kind: 'oracle', q: e.title, a: e.text, text: `${e.title} → keywords: ${e.text}`, source: tag }, w);
      } else if (e.kind === 'monster') {
        if (/flees!|surrenders!/.test(e.title || '')) addLog(doc, { kind: 'event', minor: true, text: `${icon} ${e.title}`, source: tag }, w);
      } else {
        if (e.kind === 'city' && !/^Streets of /.test(e.title || '')) upsert(doc, { type: 'place', name: e.title, summary: firstLine(e.text), tags: ['settlement'], source: 'generator' }, w);
        if (e.kind === 'city') [].concat(d.rumours || []).forEach(r => { const t = typeof r === 'string' ? r : r && (r.text || r.result); if (t) upsert(doc, { type: 'lore', name: short(t, 60), summary: t, tags: ['rumour'], source: 'generator', where: e.title }, w); });
        if (e.kind === 'npc' && d.npc) upsert(doc, { type: 'npc', name: e.title, summary: dropName(e.text, e.title), fields: npcFields(d.npc), source: 'generator', attitude: moodOf(d.npc) }, w);
        addLog(doc, { kind: e.kind, minor: SOLO_MINOR.includes(e.kind), text: `${icon} ${e.title}${e.text ? ': ' + dropName(String(e.text).trim(), e.title).replace(/\n/g, ' · ') : ''}`, source: tag }, w);
      }
      cursor.seq = Math.max(cursor.seq || 0, seqOf(e.id));
    });
    (p.threads || []).forEach(t => {
      if (t.kind === 'monster') return;   // "Snake 2 (fled)": a fight's leftovers, already on the timeline with the fight
      const type = SOLO_TYPES[t.kind] || 'lore';
      const key = `${src}:${cursor.key || ''}:${t.id}`;
      const w = Object.assign({}, when, t.day ? { day: t.day } : {});
      const isQuest = type === 'quest';
      const d = { type, key, name: t.kind === 'clue' ? t.name.replace(/^Rumour:\s*/i, '') : t.name, summary: dropName(firstLine(t.notes), t.name), details: String(t.notes || '').split('\n').slice(1).join('\n'), source: 'generator', tags: t.kind === 'villain' ? ['villain'] : t.kind === 'clue' && /^Rumour/i.test(t.name) ? ['rumour'] : [] };
      if (isQuest) d.status = t.status === 'closed' ? 'closed' : 'active';
      else if (t.status === 'closed') d.status = 'closed';
      if (t.data && t.data.npc) { d.fields = npcFields(t.data.npc); d.attitude = moodOf(t.data.npc); }
      const ex = find(doc, { key, type, name: d.name });
      if (ex && ex.edited) { delete d.summary; delete d.details; }
      upsert(doc, d, w);
      cursor.threads = cursor.threads || {}; cursor.threads[t.id] = threadSig(t);
    });
    if (p.top) cursor.seq = Math.max(cursor.seq || 0, p.top);
  }
  const dropName = (text, name) => { const t = String(text || ''); const n = String(name || ''); return n && t.toLowerCase().startsWith(n.toLowerCase() + ':') ? t.slice(n.length + 1).trim() : t; };
  function npcFields(n) {
    const f = {}; [['race', 'race'], ['gender', 'gender'], ['age', 'age'], ['walk', 'occupation'], ['disposition', 'disposition'], ['wealth', 'wealth'], ['alignment', 'alignment'], ['emotion', 'feels'], ['motive', 'motive']].forEach(([a, b]) => { if (n[a] !== undefined && n[a] !== '') f[b] = n[a]; });
    return f;
  }
  const moodOf = n => { const m = n && n.emotionMod; return m === undefined ? undefined : m > 0 ? 'friendly' : m < 0 ? 'hostile' : 'indifferent'; };

  // ------------------------------------------------------------------
  // Readable exports: Markdown and a stand-alone HTML campaign guide
  // ------------------------------------------------------------------
  const visible = (doc, o) => (doc.entries || []).filter(e => !e.hidden || o.hidden);
  function campaignName(doc, c) { const x = (doc.campaigns || [])[c]; return x ? x.title || x.module : null; }
  function dayLabel(doc, l, multi) { if (l.kind === 'history') return 'World history'; const n = multi && l.c !== null && l.c !== undefined ? campaignName(doc, l.c) : null; return `${n ? n + ', ' : ''}${l.day ? 'Day ' + l.day : 'Undated'}`; }
  function entryMeta(e) {
    const bits = [];
    if (e.type === 'npc') bits.push(e.role, e.faction && `of ${e.faction}`, e.attitude, e.status);
    if (e.type === 'place') bits.push(e.region, e.terrain);
    if (e.type === 'faction' && e.standing !== undefined && e.standing !== null && e.standing !== '') bits.push(`standing ${e.standing > 0 ? '+' : ''}${e.standing}`);
    if (e.type === 'quest' || e.type === 'faction' || e.type === 'place' || e.type === 'creature') bits.push(e.type === 'npc' ? null : e.status);
    if (e.page) bits.push(`p.${e.page}`);
    return uniq(bits).join(' · ');
  }
  function grouped(doc, type, o) {
    const list = visible(doc, o).filter(e => e.type === type).sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || String(a.name).localeCompare(b.name));
    const field = type === 'place' ? 'region' : type === 'npc' ? 'faction' : null;
    if (!field || !list.some(e => e[field])) return [[null, list]];
    const groups = {}; list.forEach(e => { const k = e[field] || ''; (groups[k] = groups[k] || []).push(e); });
    return Object.keys(groups).sort((a, b) => (a ? 0 : 1) - (b ? 0 : 1) || a.localeCompare(b)).map(k => [k || (type === 'place' ? 'Other places' : 'Unaffiliated'), groups[k]]);
  }
  function timeline(doc, o) {
    const items = (doc.log || []).filter(l => l.kind !== 'oracle' && (o.minor || !l.minor));
    const out = []; let cur = null;
    const multi = (doc.campaigns || []).length > 1;
    items.forEach(l => { const k = dayLabel(doc, l, multi); if (!cur || cur[0] !== k) { cur = [k, []]; out.push(cur); } cur[1].push(l); });
    return out;
  }
  function mentions(doc, e, n = 4) {
    const name = norm(e.name); if (name.length < 4) return [];
    const re = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\W+')}\\b`, 'i');
    return (doc.log || []).filter(l => l.kind !== 'oracle' && re.test(l.text)).slice(-n);
  }
  function toMarkdown(doc, o = {}) {
    const L = []; const st = stats(doc); const multi = (doc.campaigns || []).length > 1;
    L.push(`# ${doc.title || 'Untitled world'}`, '');
    if (doc.summary) L.push(doc.summary, '');
    if ((doc.campaigns || []).length) L.push(`*Built from play: ${doc.campaigns.map(c => c.title || c.module).join('; ')}.*`, '');
    L.push(`*${ORDER.filter(t => st[t]).map(t => `${st[t]} ${(st[t] === 1 ? TYPES[t].one : TYPES[t].label).toLowerCase()}`).join(', ') || 'No entries yet'}${o.date ? `. Exported ${o.date}` : ''}.*`, '');
    ORDER.forEach(type => {
      const groups = grouped(doc, type, o); if (!groups.some(g => g[1].length)) return;
      L.push(`## ${TYPES[type].label}`, '');
      groups.forEach(([g, list]) => {
        if (g) L.push(`### ${g}`, '');
        list.forEach(e => {
          L.push(`${g ? '####' : '###'} ${e.name}${e.pinned ? ' ★' : ''}`);
          const meta = entryMeta(e); if (meta) L.push(`*${meta}*`);
          L.push('');
          if (e.summary) L.push(e.summary, '');
          if (e.details && e.details !== e.summary) L.push(e.details.split('\n').filter(x => x.trim() && x.trim() !== e.summary).join('  \n'), '');
          if (e.fields && Object.keys(e.fields).length) L.push(Object.entries(e.fields).map(([k, v]) => `- **${k}:** ${v}`).join('\n'), '');
          if ((e.tags || []).length) L.push(`Tags: ${e.tags.join(', ')}`, '');
          if (o.secrets !== false && e.secrets) L.push(`> **DM:** ${String(e.secrets).replace(/\n/g, '\n> ')}`, '');
          if ((e.notes || []).length) L.push(e.notes.map(n => `- ${n.day ? `Day ${n.day}: ` : ''}${n.text}`).join('\n'), '');
          const first = e.firstDay ? `First noted on day ${e.firstDay}${e.where ? ` at ${e.where}` : ''}${multi && e.c !== null && e.c !== undefined ? ` (${campaignName(doc, e.c)})` : ''}.` : '';
          if (first) L.push(`<sub>${first}</sub>`, '');
        });
      });
    });
    const tl = timeline(doc, o);
    if (tl.length) { L.push('## Timeline', ''); tl.forEach(([k, items]) => { L.push(`### ${k}`, ''); items.forEach(l => L.push(`- ${l.hour !== null && l.hour !== undefined ? `${String(l.hour).padStart(2, '0')}:00 ` : ''}${l.text}${l.place ? ` *(${l.place})*` : ''}`)); L.push(''); }); }
    const orc = (doc.log || []).filter(l => l.kind === 'oracle' && !l.minor);
    if (orc.length && o.oracle !== false) { L.push('## Oracle record', '', '*Questions asked in play and what the oracle said. In an unknown world these are the facts you established.*', ''); orc.forEach(l => L.push(`- ${l.day ? `Day ${l.day}: ` : ''}**${l.q || ''}** → ${l.a || ''}${(l.keywords || []).length ? ` (keywords: ${l.keywords.join(', ')})` : ''}`)); L.push(''); }
    return L.join('\n');
  }
  const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function linker(doc, o) {
    const list = visible(doc, o).filter(e => norm(e.name).length >= 4).sort((a, b) => b.name.length - a.name.length);
    if (!list.length) return (s) => escH(s);
    const byName = {}; list.forEach(e => { byName[e.name.toLowerCase()] = byName[e.name.toLowerCase()] || e; });
    const re = new RegExp(`\\b(${list.map(e => escH(e.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\b`, 'gi');
    return (s, self) => escH(s).replace(re, m => { const e = byName[m.toLowerCase()] || list.find(x => escH(x.name).toLowerCase() === m.toLowerCase()); return e && e.id !== self ? `<a href="#${e.id}">${m}</a>` : m; });
  }
  function toHTML(doc, o = {}) {
    const st = stats(doc); const link = linker(doc, o); const multi = (doc.campaigns || []).length > 1;
    const para = (s, self) => String(s || '').split('\n').filter(x => x.trim()).map(x => `<p>${link(x, self)}</p>`).join('');
    const secs = [];
    const toc = [];
    ORDER.forEach(type => {
      const groups = grouped(doc, type, o); if (!groups.some(g => g[1].length)) return;
      toc.push(`<li><a href="#sec-${type}">${TYPES[type].icon} ${TYPES[type].label}</a> <span class="n">${st[type]}</span></li>`);
      secs.push(`<section id="sec-${type}"><h2>${TYPES[type].icon} ${TYPES[type].label}</h2>${groups.map(([g, list]) => `${g ? `<h3 class="grp">${escH(g)}</h3>` : ''}${list.map(e => `
        <article id="${escH(e.id)}" class="entry"><h4>${escH(e.name)}${e.pinned ? ' <span class="star">★</span>' : ''}</h4>
        ${entryMeta(e) ? `<div class="meta">${escH(entryMeta(e))}</div>` : ''}
        ${e.summary ? `<div class="sum">${para(e.summary, e.id)}</div>` : ''}
        ${e.details && e.details !== e.summary ? `<div class="det">${para(e.details.split('\n').filter(x => x.trim() !== e.summary).join('\n'), e.id)}</div>` : ''}
        ${e.fields && Object.keys(e.fields).length ? `<dl>${Object.entries(e.fields).map(([k, v]) => `<dt>${escH(k)}</dt><dd>${escH(v)}</dd>`).join('')}</dl>` : ''}
        ${(e.notes || []).length ? `<ul class="notes">${e.notes.map(n => `<li>${n.day ? `<b>Day ${n.day}</b> ` : ''}${link(n.text, e.id)}</li>`).join('')}</ul>` : ''}
        ${o.secrets !== false && e.secrets ? `<details class="dm"><summary>DM notes</summary>${para(e.secrets, e.id)}</details>` : ''}
        ${(() => { const m = mentions(doc, e); return m.length ? `<div class="seen">Appears: ${m.map(l => `${l.day ? 'Day ' + l.day + ': ' : ''}${escH(short(l.text, 90))}`).join(' · ')}</div>` : ''; })()}
        <div class="foot">${(e.tags || []).map(t => `<span class="tag">${escH(t)}</span>`).join('')}${e.firstDay ? `<span>first noted day ${e.firstDay}${e.where ? ' at ' + escH(e.where) : ''}${multi && e.c !== null && e.c !== undefined ? ` (${escH(campaignName(doc, e.c))})` : ''}</span>` : ''}</div></article>`).join('')}`).join('')}</section>`);
    });
    const tl = timeline(doc, o);
    if (tl.length) { toc.push(`<li><a href="#sec-timeline">🕰️ Timeline</a> <span class="n">${st.events}</span></li>`); secs.push(`<section id="sec-timeline"><h2>🕰️ Timeline</h2>${tl.map(([k, items]) => `<h3 class="grp">${escH(k)}</h3><ul class="tl">${items.map(l => `<li class="${l.minor ? 'minor' : ''}">${l.hour !== null && l.hour !== undefined ? `<span class="hr">${String(l.hour).padStart(2, '0')}:00</span> ` : ''}${link(l.text)}${l.place ? ` <span class="pl">${escH(l.place)}</span>` : ''}</li>`).join('')}</ul>`).join('')}</section>`); }
    const orc = (doc.log || []).filter(l => l.kind === 'oracle' && !l.minor);
    if (orc.length && o.oracle !== false) { toc.push(`<li><a href="#sec-oracle">🔮 Oracle record</a> <span class="n">${orc.length}</span></li>`); secs.push(`<section id="sec-oracle"><h2>🔮 Oracle record</h2><p class="meta">Questions asked in play and the oracle's answers: the facts you established.</p><table class="orc">${orc.map(l => `<tr><td class="d">${l.day ? 'Day ' + l.day : ''}</td><td>${link(l.q || '')}</td><td><b>${escH(l.a || '')}</b>${(l.keywords || []).length ? `<br><span class="meta">${escH(l.keywords.join(', '))}</span>` : ''}</td></tr>`).join('')}</table></section>`); }
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escH(doc.title)} · Setting guide</title>
<style>
:root{--ink:#2b2118;--muted:#7a6a58;--paper:#fbf6ec;--line:#e4d7bf;--acc:#8b2d1f}
*{box-sizing:border-box}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 Georgia,'Iowan Old Style',serif}
.wrap{max-width:860px;margin:0 auto;padding:40px 28px 80px}h1{font-size:2.3rem;margin:0 0 6px;color:var(--acc);letter-spacing:.5px}
h2{font-size:1.5rem;border-bottom:2px solid var(--acc);padding-bottom:4px;margin:44px 0 12px;color:var(--acc)}h3.grp{font-size:1.05rem;text-transform:uppercase;letter-spacing:1.5px;color:var(--muted);margin:26px 0 6px}
h4{font-size:1.15rem;margin:0 0 2px}.entry{padding:12px 0 14px;border-bottom:1px solid var(--line);break-inside:avoid}.meta{color:var(--muted);font-style:italic;font-size:.92rem}
.sum p,.det p{margin:6px 0}.det{font-size:.95rem}dl{display:grid;grid-template-columns:max-content 1fr;gap:2px 12px;font-size:.9rem;margin:6px 0}dt{color:var(--muted);text-transform:capitalize}dd{margin:0}
.notes{font-size:.92rem;margin:6px 0 0 18px;padding:0}.dm{font-size:.9rem;background:#f3e9d6;border-left:3px solid var(--acc);padding:4px 10px;margin:8px 0}.dm summary{cursor:pointer;color:var(--acc)}
.seen{font-size:.82rem;color:var(--muted);margin-top:6px}.foot{font-size:.8rem;color:var(--muted);margin-top:6px;display:flex;gap:6px;flex-wrap:wrap;align-items:center}
.tag{background:#efe3cc;border-radius:10px;padding:0 8px}.star{color:var(--acc)}a{color:var(--acc)}.toc{columns:2;list-style:none;padding:0;margin:18px 0}.toc li{margin:2px 0}.n{color:var(--muted);font-size:.85rem}
.tl{list-style:none;padding:0;margin:0}.tl li{padding:3px 0;border-bottom:1px dotted var(--line)}.tl li.minor{color:var(--muted);font-size:.9rem}.hr{color:var(--muted);font-size:.85rem;font-family:ui-monospace,monospace}.pl{color:var(--muted);font-size:.85rem;font-style:italic}
.orc{width:100%;border-collapse:collapse;font-size:.95rem}.orc td{border-bottom:1px solid var(--line);padding:5px 6px;vertical-align:top}.orc td.d{white-space:nowrap;color:var(--muted)}
.lead{font-size:1.1rem}.sub{color:var(--muted)}
@media print{body{background:#fff}.wrap{padding:0}a{color:inherit;text-decoration:none}h2{break-before:page}details.dm{display:block}}
</style></head><body><div class="wrap">
<h1>${escH(doc.title || 'Untitled world')}</h1>
${doc.summary ? `<div class="lead">${para(doc.summary)}</div>` : ''}
<div class="sub">${(doc.campaigns || []).length ? `Built from play: ${escH(doc.campaigns.map(c => c.title || c.module).join('; '))}. ` : ''}${o.date ? `Exported ${escH(o.date)}.` : ''}</div>
<ul class="toc">${toc.join('')}</ul>
${secs.join('\n') || '<p class="meta">Nothing recorded yet. Play, explore and ask the oracle: the guide fills in as you go.</p>'}
</div></body></html>`;
  }

  // ------------------------------------------------------------------
  // The campaign system: hooks that write the document as you play
  // ------------------------------------------------------------------
  function docOf(st) {
    if (!st.setting) { st.setting = blank({ id: 'setting-' + String(st.seed || 'game').replace(/[^\w-]+/g, '') }); st.setting.world = st.setting.id; }
    const doc = st.setting; if (!doc.world) doc.world = doc.id; const c = st.campaign;
    // each campaign (and each restart) is recorded once; ids stay unique across games
    if (c && !c.settingCid) {
      const p = E.MODULES[c.module] || {};
      c.settingCid = `${st.seed}#${doc.campaigns.length}`;
      doc.campaigns.push({ cid: c.settingCid, module: c.module, title: p.title || c.module, startDay: 1 + Math.floor((c.hours || 0) / 24) });
      if ((doc.title === 'Untitled world' || !doc.title) && c.module !== 'sandbox' && p.title) doc.title = p.title;
    }
    return doc;
  }
  function whenOf(st) {
    const c = st.campaign; const doc = st.setting || {};
    const hours = c ? c.hours || 0 : (st.time || 0) / 3600;
    const ci = c && c.settingCid ? (doc.campaigns || []).findIndex(x => x.cid === c.settingCid) : -1;
    return { day: 1 + Math.floor(hours / 24), hour: Math.floor(hours % 24), c: ci >= 0 ? ci : null, place: (doc.here && doc.here.name) || null };
  }
  const modOf = st => (st.campaign && st.campaign.module) || 'none';
  // Free play: a scene pack area (or an old save's place) is described by the module it came from
  const packOfScene = (st, s) => E.MODULES[(s && s.fromPack && s.fromPack.split(':')[0]) || (s && s.converted && st.campaign.convertedFrom) || modOf(st)] || {};
  const packsOf = st => { const c = st.campaign || {}; return [...new Set([c.module, c.convertedFrom].concat(Object.values(c.packSites || {}).map(x => x.module)))].map(id => id && E.MODULES[id]).filter(Boolean); };
  const genScene = (st, s) => (s && s.generated ? `${modOf(st)}@${st.campaign.settingCid}` : modOf(st));
  function safely(fn) { return (d, ctx) => { try { fn(d, ctx); } catch (e) { if (typeof console !== 'undefined') console.warn('Setting document:', e.message); } }; }
  function placeFromScene(st, ix, s, extra = {}) {
    const tags = uniq([s.environment].concat(s.tags || []).filter(t => t !== 'start'));
    const features = [].concat(s.features || []).map(f => (typeof f === 'string' ? f : f.text || f.name)).filter(Boolean);
    return Object.assign({ type: 'place', key: `scene:${genScene(st, s)}:${s.id}`, name: s.title, summary: s.summary || '', details: features.length ? features.map(f => '• ' + f).join('\n') : '', secrets: s.dmNotes || '', tags, page: s.ref && s.ref.page, source: s.generated ? 'play' : 'module' }, extra);
  }
  const on = {
    enterScene: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const ix = ctx.index(); const s = ix && ix.scenes[d.scene]; if (!s) return;
      // An event scene ("Event: The Ear Seekers attack") is something that happens, not a place: it goes on the timeline only,
      // and the party stays where it was.
      const isEvent = s.type === 'event';
      if (!isEvent || !doc.here) doc.here = { scene: s.id, name: s.title };
      const w = whenOf(st);
      // Free play's built-in opening scene is a placeholder, not a place in your world
      const e = isEvent || (st.campaign.module === 'sandbox' && s.id === 'start') ? null : upsert(doc, placeFromScene(st, ix, s), w);
      if (d.first && e) addLog(doc, { kind: 'place', text: `📍 Arrived at ${s.title}.`, refs: [e.id] }, w);
      if (d.first && isEvent) addLog(doc, { kind: 'story', text: `⚡ ${String(s.title).replace(/^Event:\s*/i, '')}.` }, w);
      // factions the scene brings in (scene.factions: ['zhentarim'], described in pack.factions)
      const pk = packOfScene(st, s);
      [].concat(s.factions || []).forEach(fid => {
        const f = (pk.factions || []).find(x => x.id === fid) || {};
        upsert(doc, { type: 'faction', key: `faction:${pk.id || modOf(st)}:${fid}`, name: f.name || fid, summary: f.summary || f.description || '', source: f.name ? 'module' : 'play', note: d.first ? `First met at ${String(s.title).replace(/^Event:\s*/i, '')}.` : '' }, w);
      });
      (s.npcs || []).forEach(id => {
        const n = ix.npcs[id] || { name: id };
        const live = ((st.campaign.npcs || {})[id] || {}).attitude;
        upsert(doc, { type: 'npc', key: `npc:${modOf(st)}:${id}`, name: n.name || id, role: n.role, attitude: live || n.attitude, secrets: (n.knows || []).length ? 'Knows: ' + n.knows.join('; ') : '', source: 'module', note: d.first ? `Met at ${s.title}.` : '' }, w);
      });
    }),
    sceneAdded: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const ix = ctx.index(); const s = ix && ix.scenes[d.scene]; if (!s || s.type === 'event') return;   // an event is not a place
      const w = whenOf(st);
      const e = upsert(doc, placeFromScene(st, ix, s, { source: 'play', note: doc.here && doc.here.name !== s.title ? `Found from ${doc.here.name}.` : '' }), w);
      addLog(doc, { kind: 'place', text: `🗺️ Discovered ${s.title}.`, refs: [e.id] }, w);
    }),
    attitude: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const ix = ctx.index(); const n = (ix && ix.npcs[d.npc]) || { name: d.npc };
      const w = whenOf(st);
      upsert(doc, { type: 'npc', key: `npc:${modOf(st)}:${d.npc}`, name: n.name || d.npc, role: n.role, attitude: d.attitude, source: n.id ? 'module' : 'play' }, w);
      addLog(doc, { kind: 'npc', minor: true, text: `${n.name || d.npc} is now ${d.attitude}.` }, w);
    }),
    reputation: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const p = packsOf(st).find(x => (x.factions || []).some(y => y.id === d.faction)) || {};
      const f = (p.factions || []).find(x => x.id === d.faction) || {}; const w = whenOf(st);
      upsert(doc, { type: 'faction', key: `faction:${p.id || modOf(st)}:${d.faction}`, name: f.name || d.faction, summary: f.summary || f.description || '', standing: d.value, source: f.name ? 'module' : 'play' }, w);
      addLog(doc, { kind: 'faction', minor: true, text: `🏳️ ${f.name || d.faction}: standing ${d.delta >= 0 ? '+' : ''}${d.delta} (now ${d.value}).` }, w);
    }),
    trip: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const w = whenOf(st);
      let e = null;
      if (d.to) { e = upsert(doc, { type: 'place', name: d.to, source: 'play', note: doc.here && doc.here.name ? `About ${d.miles} miles from ${doc.here.name}.` : '' }, w); }
      addLog(doc, { kind: 'travel', text: `🚶 Travelled ${d.miles} miles${d.to ? ' to ' + d.to : ''} (${(E.TRAVEL_MODES || {})[d.mode] ? E.TRAVEL_MODES[d.mode].name.toLowerCase() : d.mode}).`, refs: e ? [e.id] : [] }, w);
      if (e) doc.here = { name: e.name };
    }),
    encounterWon: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const c = st.campaign; const w = whenOf(st);
      const ix = ctx.index(); const def = (ix && ix.encounters[d.encounter]) || (c.adhoc || {})[d.encounter] || {};
      const foes = Object.values(st.creatures).filter(x => x.encounter === d.encounter && x.side !== 'party');
      const kinds = {};
      foes.forEach(x => {
        // "srd:bandit" is the SRD monster "bandit"
        const base = (E.MONSTERS || {})[x.monster] || (E.MONSTERS || {})[String(x.monster || '').replace(/^[a-z0-9]+:/i, '')]; const name = (base && base.name) || String(x.name || '').replace(/\s+\d+$/, '');
        if (x.npc) {
          const n = (ix && ix.npcs[x.npc]) || { name: x.name };
          upsert(doc, { type: 'npc', key: `npc:${modOf(st)}:${x.npc}`, name: n.name || x.name, status: d.captured.includes(x.id) ? 'captured' : d.fled.includes(x.id) ? 'fled' : x.dead || x.hp <= 0 ? 'defeated' : undefined, source: 'module' }, w);
        } else if (name) kinds[name] = (kinds[name] || 0) + 1;
      });
      Object.entries(kinds).forEach(([name, n]) => {
        const base = Object.values(E.MONSTERS || {}).find(m => m.name === name);
        upsert(doc, { type: 'creature', name, summary: base ? `${[base.size, String(base.type || '').toLowerCase()].filter(Boolean).join(' ')}${base.alignment ? ', ' + String(base.alignment).toLowerCase() : ''}${base.cr !== undefined ? ` (CR ${base.cr})` : ''}` : '', tags: base && base.type ? [String(base.type).split(/[\s(]/)[0].toLowerCase()] : [], source: 'play', note: `Fought ${n > 1 ? n + ' ' : ''}at ${w.place || 'an unnamed place'}.` }, w);
      });
      const how = d.captured.length && d.captured.length === foes.length ? 'captured' : d.fled.length && d.fled.length === foes.length ? 'drove off' : 'defeated';
      const foeTitle = def.title ? String(def.title).replace(/^Fight(ing)?\s+/i, '') : 'their foes';   // "Fight the Seven Snakes" reads "defeated the Seven Snakes"
      addLog(doc, { kind: 'battle', text: `⚔️ The party ${how} ${foeTitle}${Object.keys(kinds).length ? ` (${Object.entries(kinds).map(([k, n]) => `${n > 1 ? n + '× ' : ''}${k}`).join(', ')})` : ''}.` }, w);
    }),
    encounterAvoided: safely((d, ctx) => { const st = ctx.state; const doc = docOf(st); const ix = ctx.index(); const def = (ix && ix.encounters[d.encounter]) || {}; addLog(doc, { kind: 'battle', minor: true, text: `🤫 Avoided ${def.title || 'a fight'}.` }, whenOf(st)); }),
    captured: safely((d, ctx) => { const st = ctx.state; addLog(docOf(st), { kind: 'story', text: '⛓️ The party was defeated and captured.' }, whenOf(st)); }),
    defeated: safely((d, ctx) => {
      const st = ctx.state; if (d.type === 'capture') return;
      const c = st.campaign || {}; const ix = ctx.index();
      const id = (c.battle && c.battle.encounter) || Object.keys(c.encounters || {}).filter(k => c.encounters[k] === 'lost').pop();
      const def = (id && ((ix && ix.encounters[id]) || (c.adhoc || {})[id])) || {};
      addLog(docOf(st), { kind: 'story', text: def.title ? `💀 The party lost the fight: ${String(def.title).replace(/^Fight(ing)?\s+/i, '')}.` : '💀 The party was defeated.' }, whenOf(st));
    }),
    rest: safely((d, ctx) => { const st = ctx.state; addLog(docOf(st), { kind: 'rest', text: d.kind === 'long' ? '🛌 Long rest (8 hours).' : '⏳ Short rest (1 hour).' }, whenOf(st)); }),
    levelUp: safely((d, ctx) => { const st = ctx.state; addLog(docOf(st), { kind: 'milestone', text: `⭐ The party reached level ${d.level}.` }, whenOf(st)); }),
    campaignStart: safely((d, ctx) => { const st = ctx.state; const doc = docOf(st); const c = doc.campaigns[doc.campaigns.length - 1]; addLog(doc, { kind: 'campaign', text: `📚 ${c ? c.title : d.module} begins.` }, whenOf(st)); }),
    // your own journal lines: "kind" npc/place/faction/lore/rumor/item also makes an entry ("Name: what it is")
    journal: safely((d, ctx) => {
      const st = ctx.state; const doc = docOf(st); const w = whenOf(st); const type = typeOf(d.kind);
      if (type) {
        const m = String(d.text).match(/^\s*([^:.!?]{2,60})[:—–-]\s+(.+)$/s);
        const name = m ? m[1].trim() : short(d.text, 50); const rest = m ? m[2].trim() : d.text;
        const tags = /^rumou?r$/i.test(d.kind) ? ['rumour'] : [];
        upsert(doc, { type, name, summary: rest, tags, source: 'you' }, w);
      }
      addLog(doc, { kind: type ? 'note' : (d.kind || 'note'), text: `📝 ${d.text}`, by: 'you' }, w);
    })
  };

  // Notable items: what the party's gear holds (campaign.world.items), once each. Plain supplies (rarity 'mundane') are left
  // out unless the pack marks them notable (a quest item such as a locket).
  function noteItems(st) {
    const c = st.campaign; const w = c && c.world; if (!w || !Array.isArray(w.items) || !w.items.length) return;
    const doc = docOf(st); doc.seen = doc.seen || {};
    const older = !doc.seen.items;   // a game saved before items were noted: list what the party carries, without guessing where it was found
    const seen = doc.seen.items = doc.seen.items || {};
    const mod = modOf(st); const packs = packsOf(st);
    w.items.forEach(it => {
      const k = `${c.settingCid || mod}:${it.uid}`; if (seen[k]) return; seen[k] = 1;
      const def = packs.reduce((d, p) => d || (p.items || []).find(x => x.id === it.id), null) || (E.ITEMS || {})[it.id] || {};
      const rarity = String(def.rarity || '').toLowerCase();
      if (rarity === 'mundane' && !def.notable) return;
      if (!rarity && !def.notable && !def.use && !def.attune) return;
      const when = whenOf(st);
      const about = [def.rarity && rarity !== 'mundane' ? cap1(def.rarity) + (def.attune ? ' (requires attunement)' : '') + '.' : '', (def.use && def.use.text) || def.text || ''].filter(Boolean).join(' ');
      upsert(doc, { type: 'item', key: `item:${mod}:${it.id}`, name: it.name || def.name || it.id, summary: about, source: packs.some(p => (p.items || []).some(x => x.id === it.id)) ? 'module' : 'play', note: older ? 'Carried by the party.' : `Found${when.place ? ' at ' + when.place : ''}.` }, when);
      if (!older) addLog(doc, { kind: 'item', text: `🎁 Found ${it.name || def.name || it.id}.` }, when);
    });
  }
  const cap1 = s => String(s).charAt(0).toUpperCase() + String(s).slice(1);
  // Solo results made inside the game (oracle, generators, hooks) are read after each action.
  E.extensions = E.extensions || [];
  E.extensions.push(api => ({
    after() {
      try {
        const st = api.state; const home = st.campaign || st; const solo = home.solo && home.solo.solo;
        try { noteItems(st); } catch (e) { if (typeof console !== 'undefined') console.warn('Setting document (items):', e.message); }
        if (!solo || !(solo.journal || solo.threads)) return;
        const doc = docOf(st); const key = (st.campaign && st.campaign.settingCid) || 'none';
        const cur = doc.seen.solo[key] = doc.seen.solo[key] || { key, seq: 0, threads: {} };
        const p = soloPending(cur, solo);
        if (!p.journal.length && !p.threads.length) { cur.seq = Math.max(cur.seq, p.top); return; }
        applySolo(doc, 'solo', cur, p, whenOf(st));
      } catch (e) { if (typeof console !== 'undefined') console.warn('Setting document (solo):', e.message); }
    }
  }));

  const F = (t, req, d) => [t, !!req, d || ''];
  const actions = {
    settingEntry:   { desc: 'Setting document: add an entry or change one (by id, or by type and name). Types: place, npc, faction, lore, quest, item, creature. "note" adds a dated note.', fields: { entry: F('object', true, '{id?, type, name, summary?, details?, secrets?, tags?, replaceTags?, region?, faction?, role?, attitude?, status?, standing?, pinned?, hidden?, aliases?, note?}') } },
    settingRemove:  { desc: 'Setting document: delete an entry.', fields: { id: F('string', true, 'Entry id') } },
    settingMerge:   { desc: 'Setting document: merge one entry into another (duplicates: the same NPC made twice).', fields: { from: F('string', true, 'Entry id that goes away'), into: F('string', true, 'Entry id that stays') } },
    settingEvent:   { desc: 'Setting document: add a line to the timeline (history, a big event).', fields: { text: F('string', true), kind: F('string', false, 'event, history, story...') } },
    settingMeta:    { desc: "Setting document: rename the world or change its overview.", fields: { title: F('string', false), summary: F('string', false) } },
    settingImport:  { desc: 'Setting document: bring in a setting document (or a whole game export) to seed this game: merge (default) or replace. world links this game to a world in the library, so its discoveries flow back there.', fields: { doc: F('object', true), mode: F('string', false, 'merge or replace'), world: F('string', false, 'Library key of the world (a ready-made world id, or your own world\'s id)'), next: F('boolean', false, 'A new campaign starts next: don\'t record the running one in this world') } },
    settingHarvest: { desc: "Setting document: take in solo results from the character sheet's DM Mode drawer (sent by the page).", fields: { source: F('string', false, 'sheet'), key: F('string', true, 'The solo state seed'), journal: F('array', false), threads: F('array', false), top: F('integer', false), baseline: F('boolean', false, 'Only mark the current results as seen'), older: F('boolean', false, 'Results from before the setting started') } },
    settingVisit:   { desc: 'Setting document: go to a place entry. Its scene if it has one, otherwise it becomes a new scene linked to where you are.', fields: { entry: F('string', true, 'Place entry id') } },
    settingRandom:  { desc: 'Setting document: pick a random known entry (who turns up? which rumour?).', fields: { of: F('string', false, 'place, npc, faction, lore, quest, item, creature (default any)'), tag: F('string', false) } },
    settingReset:   { desc: 'Setting document: start an empty one (export first to keep it).', fields: { title: F('string', false), next: F('boolean', false, 'A new campaign starts next: don\'t record the running one') } }
  };
  const handlers = {
    settingEntry(a, ctx) {
      const st = ctx.state; const doc = docOf(st); const w = whenOf(st); const d = Object.assign({}, a.entry, { by: 'you' });
      if (d.id) { const e = doc.entries.find(x => x.id === d.id); if (!e) throw new Error(`No entry "${d.id}".`); d.type = d.type || e.type; d.name = d.name || e.name; }
      if (d.type && !typeOf(d.type)) throw new Error(`Unknown type "${d.type}". Types: ${ORDER.join(', ')}`);
      const before = doc.entries.length;
      const e = upsert(doc, Object.assign({ source: 'you' }, d), w);
      ctx.emit('setting', `${TYPES[e.type].icon} Setting: ${doc.entries.length > before ? 'added' : 'updated'} ${e.name}.`, { entry: e.id });
    },
    settingRemove(a, ctx) {
      const doc = docOf(ctx.state); const i = doc.entries.findIndex(x => x.id === a.id); if (i < 0) throw new Error(`No entry "${a.id}".`);
      const [e] = doc.entries.splice(i, 1); bury(doc, e); doc.rev++;
      ctx.emit('setting', `🗑️ Setting: removed ${e.name}.`, { entry: e.id });
    },
    settingMerge(a, ctx) {
      const doc = docOf(ctx.state); const from = doc.entries.find(x => x.id === a.from), into = doc.entries.find(x => x.id === a.into);
      if (!from || !into) throw new Error('Both entries must exist.'); if (from === into) throw new Error('Pick two different entries.');
      into.keys = uniq((into.keys || []).concat(from.keys || [])); into.tags = uniq((into.tags || []).concat(from.tags || []));
      into.aliases = uniq((into.aliases || []).concat(from.aliases || [], norm(from.name) !== norm(into.name) ? [from.name] : []));
      FIELDS.forEach(f => { if (!into[f] && from[f]) into[f] = from[f]; });
      if (from.summary && into.summary && from.summary !== into.summary) addNote(into, from.summary, { day: from.firstDay });
      (from.notes || []).forEach(n => addNote(into, n.text, n));
      into.fields = Object.assign({}, from.fields || {}, into.fields || {});
      if (from.firstDay && (!into.firstDay || (from.c ?? 0) < (into.c ?? 0) || ((from.c ?? 0) === (into.c ?? 0) && from.firstDay < into.firstDay))) { into.firstDay = from.firstDay; into.c = from.c; into.where = from.where || into.where; }
      doc.entries.splice(doc.entries.indexOf(from), 1); if (norm(from.name) !== norm(into.name)) bury(doc, { type: from.type, name: from.name, keys: [] }); doc.rev++;
      ctx.emit('setting', `🔗 Setting: merged ${from.name} into ${into.name}.`, { entry: into.id });
    },
    settingEvent(a, ctx) { const st = ctx.state; const doc = docOf(st); addLog(doc, { kind: a.kind || 'event', text: a.text, by: 'you' }, whenOf(st)); ctx.emit('setting', `🕰️ Timeline: ${a.text}`); },
    settingMeta(a, ctx) {
      const doc = docOf(ctx.state);
      if (a.title !== undefined && String(a.title).trim()) doc.title = String(a.title).trim();
      if (a.summary !== undefined) doc.summary = String(a.summary);
      doc.rev++; ctx.emit('setting', `📜 Setting: ${doc.title}.`);
    },
    settingImport(a, ctx) {
      const st = ctx.state; const doc = docOf(st);
      const r = importDoc(doc, a.doc, a.mode === 'replace' ? 'replace' : 'merge');
      if (a.world) doc.world = String(a.world); else if (a.mode === 'replace') doc.world = doc.world || doc.id;
      // re-registers the running campaign after a replace (unless a new campaign is about to start: next)
      if (st.campaign && a.mode === 'replace') delete st.campaign.settingCid;
      if (st.campaign && a.next) st.campaign.settingCid = 'ending'; // not recorded; the next loadModule starts a new one
      docOf(st);
      ctx.emit('setting', `📥 Setting ${a.mode === 'replace' ? 'replaced by' : 'merged with'} "${(a.doc.setting || a.doc).title || 'a setting'}": ${r.added} new entries${r.merged ? `, ${r.merged} matched` : ''}.`);
    },
    settingHarvest(a, ctx) {
      const doc = docOf(ctx.state); const key = String(a.key);
      if (!doc.seen.sheet || doc.seen.sheet.key !== key) doc.seen.sheet = { key, seq: 0, threads: {} };
      const cur = doc.seen.sheet;
      if (a.baseline) { cur.seq = Math.max(cur.seq, a.top || 0); cur.base = cur.seq; (a.threads || []).forEach(t => { cur.threads[t.id] = threadSig(t); }); doc.rev++; return; }
      const before = doc.entries.length + doc.log.length;
      if (a.older) { const keep = { seq: cur.seq, threads: cur.threads }; const n0 = doc.log.length; applySolo(doc, 'sheet', { key, seq: 0, threads: {} }, { journal: a.journal || [], threads: a.threads || [] }, whenOf(ctx.state)); cur.seq = keep.seq; cur.threads = keep.threads; cur.pulled = true; doc.log = doc.log.slice(n0).concat(doc.log.slice(0, n0)); }
      else applySolo(doc, 'sheet', cur, { journal: a.journal || [], threads: a.threads || [], top: a.top || 0 }, whenOf(ctx.state));
      const n = doc.entries.length + doc.log.length - before;
      if (n && (a.journal || []).length) ctx.emit('setting', `📜 Setting guide: added ${(a.journal || []).length} result${(a.journal || []).length === 1 ? '' : 's'} from the character sheet's DM drawer.`);
    },
    settingVisit(a, ctx) {
      const st = ctx.state; const doc = docOf(st); const e = doc.entries.find(x => x.id === a.entry);
      if (!e || e.type !== 'place') throw new Error(`No place entry "${a.entry}".`);
      if (!st.campaign) throw new Error('Start a campaign first (Free play works).');
      const ix = ctx.index(); const ids = (e.keys || []).filter(k => k.startsWith('scene:')).map(k => k.split(':').slice(2).join(':'));
      const have = ids.find(id => ix.scenes[id] && (e.keys || []).includes(`scene:${genScene(st, ix.scenes[id])}:${id}`));
      if (have) { if (st.campaign.scene === have) throw new Error(`You are already at ${e.name}.`); ctx.act({ type: 'goTo', scene: have, force: true }); return; }
      ctx.act({ type: 'addScene', scene: { title: ix.scenes[e.name] ? e.name + ' ' : e.name, summary: e.summary || '', features: e.details ? e.details.split('\n').map(x => x.replace(/^•\s*/, '')).filter(Boolean) : undefined, tags: (e.tags || []).filter(t => t !== 'map'), environment: e.terrain || undefined }, label: e.name, go: true });
    },
    settingRandom(a, ctx) {
      const doc = docOf(ctx.state); const type = a.of ? typeOf(a.of) : null;
      if (a.of && !type) throw new Error(`Unknown type "${a.of}".`);
      const pool = doc.entries.filter(e => !e.hidden && (!type || e.type === type) && (!a.tag || (e.tags || []).includes(a.tag)) && e.status !== 'dead' && e.status !== 'closed');
      if (!pool.length) throw new Error(`The setting has no ${type ? TYPES[type].label.toLowerCase() : 'entries'} yet.`);
      const r = ctx.roll(`1d${pool.length}`); const e = pool[r.total - 1];
      ctx.emit('setting', `🎲 From the setting (d${pool.length}: ${r.total}): ${TYPES[e.type].icon} ${e.name}${e.summary ? ': ' + short(e.summary, 140) : ''}`, { entry: e.id });
      addLog(doc, { kind: 'oracle', minor: true, q: `Random ${type ? TYPES[type].one.toLowerCase() : 'entry'} from the setting`, a: e.name, text: `Random ${type ? TYPES[type].one.toLowerCase() : 'entry'} from the setting → ${e.name}` }, whenOf(ctx.state));
    },
    settingReset(a, ctx) {
      const st = ctx.state; const old = st.setting;
      st.setting = blank({ id: 'setting-' + String(st.seed || 'game').replace(/[^\w-]+/g, '') + '-' + ((old && old.seq) || 0), title: a.title });
      st.setting.world = st.setting.id;
      if (old && old.seen) st.setting.seen = old.seen;
      if (st.campaign) { if (a.next) st.campaign.settingCid = 'ending'; else delete st.campaign.settingCid; }
      docOf(st);
      ctx.emit('setting', `📜 New setting document: ${st.setting.title}.`);
    }
  };
  E.registerCampaignSystem({
    id: 'setting', actions, handlers, on,
    context(ctx) {
      const doc = ctx.state.setting; if (!doc) return null;
      const s = stats(doc); const here = doc.here && find(doc, { type: 'place', name: doc.here.name });
      return {
        title: doc.title, world: doc.world || null, counts: s,
        here: here ? { id: here.id, name: here.name, summary: short(here.summary, 200) } : null,
        people: doc.entries.filter(e => e.type === 'npc' && !e.hidden && e.status !== 'dead').slice(-8).map(e => `${e.name}${e.role ? ' (' + e.role + ')' : ''}${e.attitude ? ', ' + e.attitude : ''}`),
        facts: doc.log.filter(l => l.kind === 'oracle' && !l.minor).slice(-5).map(l => `${l.q} → ${l.a}`)
      };
    }
  });

  E.setting = { TYPES, ORDER, blank, find, upsert, addLog, importDoc, toMarkdown, toHTML, stats, soloPending, applySolo, typeOf, threadSig, docOf,
    WORLDS, registerWorlds, unregisterWorlds, worldDoc, worldOfModule };
  // setting packs that loaded on a page without engine/content.js
  (E.settingPacks || []).forEach(p => registerWorlds(p.settings, p)); E.settingPacks = { push: p => registerWorlds(p.settings, p) };
})(typeof window !== 'undefined' ? window : globalThis);
