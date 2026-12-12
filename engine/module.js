// =====================================================================
// ENGINE: MODULES AND CAMPAIGNS
// A module (adventure pack) is plain JSON: chapters, scenes (keyed areas and
// events), encounters, checks, NPCs, tables and a bestiary. Packs hold
// structure and short summaries with page numbers, never the book's text.
// Load order: after core.js.
//
// The campaign is always Free play (the built-in 'sandbox' module): places are
// added in play (addScene, the solo tools) or taken from a module's scene pack
// (useScenePack, startEncounter with pack). A module is no longer played as a
// script: its flags, quests, clues, chapter milestones, scripted exits, choices,
// effects and timed events are not run (README "Solo play flow").
//
//   SRDEngine.registerModule(pack)        // from a pack .js file or imported JSON
//   game.dispatch({ type: 'loadModule' })                                   // start Free play
//   game.dispatch({ type: 'useScenePack', module: 'skt', site: 'nightstone', go: true })
//   game.dispatch({ type: 'startEncounter', pack: 'skt', encounter: 'worgs' })
//   game.context()                        // compact scene packet for an LLM DM
//
// Effects (a world table row, an item's use, a treasure taken) are
//   { damage:{dice,type}, condition:'prone', journal:'text', note:'text', gold:n, hours:n }
//   plus the keys plug-ins add to SRDEngine.EFFECTS (engine/world.js: giveItems, treasure, reputation...).
// A save made while a module ran scene by scene is turned into Free play when it loads
// (toFreePlay below): party, journal, milestones, purse and the place the party is in stay.
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  const R = E.rules;
  const clone = o => JSON.parse(JSON.stringify(o));
  E.MODULES = E.MODULES || {};
  // Plug-in registry (engine/world.js adds to it):
  //   E.EFFECTS[key] = (value, fx, ctx) => {}        a new effect key, e.g. { reputation: {...} }
  E.EFFECTS = E.EFFECTS || {};

  // ------------------------------------------------------------------
  // Registry, lookup and validation
  // ------------------------------------------------------------------
  function index(pack) {
    const by = (list) => Object.fromEntries((list || []).map(x => [x.id, x]));
    return {
      scenes: by(pack.scenes), chapters: by(pack.chapters), npcs: by(pack.npcs), bestiary: by(pack.bestiary),
      encounters: Object.fromEntries((pack.scenes || []).flatMap(s => (s.encounters || []).map(e => [e.id, Object.assign({ scene: s.id }, e)]))),
      checks: Object.fromEntries((pack.scenes || []).flatMap(s => (s.checks || []).map(c => [c.id, Object.assign({ scene: s.id }, c)])))
    };
  }

  function validateModule(pack) {
    const errors = [], warn = [];
    if (!pack || typeof pack !== 'object') return { ok: false, errors: ['A module must be a JSON object.'], warnings: [] };
    if (!pack.id) errors.push('Module needs an "id".');
    if (!pack.title) warn.push('Module has no "title".');
    const ids = new Set();
    const dup = (kind, id) => { const k = kind + ':' + id; if (ids.has(k)) errors.push(`Duplicate ${kind} id "${id}".`); ids.add(k); };
    (pack.scenes || []).forEach(s => { if (!s.id) errors.push('A scene has no id.'); dup('scene', s.id); });
    const ix = index(pack);
    if (!(pack.scenes || []).length) errors.push('Module has no scenes.');
    if (pack.start && !ix.scenes[pack.start]) errors.push(`Start scene "${pack.start}" doesn't exist.`);
    (pack.scenes || []).forEach(s => {
      (s.exits || []).forEach(x => { const to = typeof x === 'string' ? x : x.to; if (!ix.scenes[to]) errors.push(`Scene "${s.id}" has an exit to unknown scene "${to}".`); });
      (s.encounters || []).forEach(e => {
        dup('encounter', e.id);
        (e.creatures || []).forEach(cr => { if (!lookupIn(pack, cr.ref)) errors.push(`Encounter "${e.id}": unknown creature "${cr.ref}".`); });
      });
      (s.checks || []).forEach(c => { dup('check', c.id); if (!c.skill && !c.ability) errors.push(`Check "${c.id}" needs a skill or ability.`); });
      (s.npcs || []).forEach(n => { if (!ix.npcs[n]) warn.push(`Scene "${s.id}" lists unknown NPC "${n}".`); });
    });
    // 🧭 Map travel's tables (engine/world.js): a slip is a warning, so one bad row never keeps the pack from loading
    const tids = new Set();
    (pack.encounterTables || []).forEach(t => {
      if (!t.id) warn.push('An encounter table has no id.'); else if (tids.has(t.id)) warn.push(`Duplicate encounter table id "${t.id}".`); else tids.add(t.id);
      if (!(t.rows || []).length) warn.push(`Encounter table "${t.id}" has no rows.`);
      (t.rows || []).forEach(r => ((r.encounter || {}).creatures || []).forEach(cr => { if (!lookupIn(pack, cr.ref)) warn.push(`Encounter table "${t.id}": unknown creature "${cr.ref}".`); }));
    });
    return { ok: !errors.length, errors, warnings: warn };
  }

  function registerModule(pack) {
    const v = validateModule(pack);
    if (!v.ok) throw new Error(`Module "${pack && pack.id}" has problems:\n- ${v.errors.join('\n- ')}`);
    E.MODULES[pack.id] = pack;
    pack.__index = undefined;
    return v;
  }
  const ixCache = new WeakMap();
  const ixOf = pack => { if (!ixCache.has(pack)) ixCache.set(pack, index(pack)); return ixCache.get(pack); };
  // Scenes made during play (addScene: oracle-made places, side trips) live in the save,
  // not the pack, and are merged into the pack's index.
  let lastMerged = { key: null, ix: null };
  function ixFor(pack, camp) {
    const extra = (camp && camp.extraScenes) || [];
    if (!extra.length) return ixOf(pack);
    const key = pack.id + '#' + JSON.stringify(extra).length + '#' + extra.length + '#' + (camp.extraRev || 0) + '#' + Object.keys(E.MODULES).length;
    if (lastMerged.key === key && lastMerged.pack === pack) return lastMerged.ix;
    // a scene pack area (fromPack) or an old save's place (converted) brings its module's NPCs; an area added before
    // areas carried them gets its scene's NPC list from the module (the save is not changed)
    const srcOf = s => E.MODULES[s.fromPack ? s.fromPack.split(':')[0] : s.converted ? camp.convertedFrom : ''];
    const npcs = (pack.npcs || []).slice(), have = new Set(npcs.map(n => n.id));
    const scenes = extra.map(s => {
      const p = srcOf(s); if (!p || p === pack) return s;
      (p.npcs || []).forEach(n => { if (!have.has(n.id)) { have.add(n.id); npcs.push(n); } });
      if (s.npcs) return s;
      const src = (p.scenes || []).find(x => x.id === (s.fromPack ? s.fromPack.slice(p.id.length + 1) : s.id));
      return src && (src.npcs || []).length ? Object.assign({}, s, { npcs: src.npcs.slice() }) : s;
    });
    const ix = index(Object.assign({}, pack, { scenes: (pack.scenes || []).concat(scenes), npcs }));
    lastMerged = { key, pack, ix };
    return ix;
  }

  // ------------------------------------------------------------------
  // Campaign systems: the plug-in point for solo play tools (oracle,
  // random events, NPC generators, travel, etc.). A system is
  //   SRDEngine.registerCampaignSystem({
  //     id: 'oracle',
  //     actions: { askOracle: { desc, fields } },      // added to the action catalog / LLM tools
  //     handlers: { askOracle(action, ctx) {...} },     // run inside dispatch (undo/replay safe)
  //     on: { enterScene(data, ctx) {...}, time(data, ctx) {...}, ... },
  //     context(ctx) { return {...} }                   // added to game.context().systems[id]
  //   })
  // ctx: { state, campaign, data (this system's own saved slot: campaign.solo[id]), emit, roll(expr),
  //        rng, applyEffects(fx, source), journal(text, kind), scene(), pack(), act(action) }
  // Only change the game through ctx (and act) so every result is seeded and saved.
  // Events: campaignStart, enterScene, leaveScene, time, rest, combatStart, combatEnd,
  //   encounterStart, encounterWon, encounterAvoided, check, flag, attitude, levelUp,
  //   milestone, journal, sceneAdded, tidy.
  // ------------------------------------------------------------------
  E.CAMPAIGN_SYSTEMS = E.CAMPAIGN_SYSTEMS || {};
  function registerCampaignSystem(sys) {
    if (!sys || !sys.id) throw new Error('A campaign system needs an id.');
    E.CAMPAIGN_SYSTEMS[sys.id] = sys;
    Object.entries(sys.actions || {}).forEach(([k, spec]) => { E.ACTIONS[k] = Object.assign({ system: sys.id, fields: {} }, spec); });
    return sys;
  }

  // Module creatures: "<module>:<id>" or a bare id found in any loaded module's bestiary.
  function lookupIn(pack, ref) {
    if (!ref) return null;
    const r = String(ref);
    if (r.startsWith('srd:') || (E.MONSTERS || {})[r]) return (E.MONSTERS || {})[r.replace(/^srd:/, '')] || null;
    const id = r.includes(':') ? r.split(':').slice(1).join(':') : r;
    const entry = (pack.bestiary || []).find(b => b.id === id);
    if (!entry) return null;
    if (entry.srd) {
      const base = (E.MONSTERS || {})[entry.srd];
      if (!base) return null;
      return Object.assign(clone(base), clone(entry.overrides || {}), { name: (entry.overrides || {}).name || entry.name || base.name });
    }
    return entry;
  }
  E.lookupModuleMonster = ref => {
    const r = String(ref);
    if (r.startsWith('srd:')) return null;
    if (r.includes(':')) { const p = E.MODULES[r.split(':')[0]]; return p ? lookupIn(p, r) : null; }
    for (const p of Object.values(E.MODULES)) { const x = (p.bestiary || []).find(b => b.id === r); if (x) return lookupIn(p, r); }
    return null;
  };

  // ------------------------------------------------------------------
  // Actions (added to the shared catalog)
  // ------------------------------------------------------------------
  Object.assign(E.ACTIONS, {
    loadModule:     { desc: "Start a Free play campaign (keeps the party already in the scene). Modules are not played as scripts any more: use their scene packs (useScenePack, startEncounter with pack).", fields: { module: ['string', false, "'sandbox' (Free play), the only campaign"], level: ['integer', false, 'Party level to record (default: the highest party level)'] } },
    goTo:           { desc: 'Move the party to another scene through an exit of the current scene.', fields: { scene: ['string', true, 'Scene id'], force: ['boolean', false, 'DM override: go there even without an exit'] } },
    sceneCheck:     { desc: "Make one of the current scene's listed checks (once each); the result is recorded.", fields: { check: ['string', true, 'Check id'], actor: ['string', false, 'Who rolls (default: the best party member)'] } },
    startEncounter: { desc: "Spawn one of the current scene's encounters (or an improvised one) and start combat.", fields: { surprise: ['string', false, '"party" or "enemy": who is surprised'], encounter: ['string', false, 'Encounter id (with pack: the id of that module\'s encounter)'], pack: ['string', false, 'Scene packs: a module id; its encounter is fought as an improvised one, wherever the party is'], creatures: ['array', false, 'Improvised: [{ref, count, name}]'], title: ['string', false, 'Improvised encounter title'], runAuto: ['boolean', false, 'Play Auto creatures right away (default true)'] } },
    setAway:        { desc: 'Split the party: mark a member as away (left out of fights and scene checks) or back.', fields: { id: ['string', true, 'Creature id'], away: ['boolean', false, 'false brings them back'] } },
    endEncounter:   { desc: 'End a running encounter now (the foes flee, are driven off or rescued away). Counts as won.', fields: { encounter: ['string', false, 'Encounter id (default: every running one)'], how: ['string', false, 'fled (default) or surrendered'] } },
    sheetCombatResult: { desc: "Apply a fight played in the character sheet's Battle view to the campaign: who died, fled or surrendered, the party's HP. The encounter is the one under way, the one named, or the scene encounter whose creatures match.", fields: { report: ['object', true, '{round, enemies:[{name, slug, hp, maxHp, dead, fled, surrendered}], party:[{name, hp, maxHp}], encounter?}'] } },
    tidyUp: { desc: 'Tidy up: remove fallen and departed creatures (not allies), trim the log and the action history to a cap.', fields: { log: ['integer', false, 'Log lines to keep (default 400)'], history: ['integer', false, 'Actions to keep (default 300)'] } },
    avoidEncounter: { desc: 'Mark an encounter as avoided (sneaked past, talked down).', fields: { encounter: ['string', true, ''] } },
    attitude:       { desc: "Set an NPC's attitude: friendly, indifferent or hostile.", fields: { npc: ['string', true, ''], attitude: ['string', true, ''] } },
    takeTreasure:   { desc: "Take one of the current scene's listed treasures that carries gold or items (treasure: [{ text, gold, items }]; gold is a number of gp or dice such as '12d10'). Once each.", fields: { index: ['integer', true, 'Its place in the scene treasure list, from 0'] } },
    journal:        { desc: 'Write a journal entry (what happened, a rumor, a thought). Works with or without a campaign.', fields: { text: ['string', true, ''], kind: ['string', false, 'note, story, rumor, npc, place...'] } },
    addScene:       { desc: 'Add a new place during play (an oracle result, a side trip) and link it to the current scene.', fields: { scene: ['object', true, '{id?, title, summary, features?, environment?, tags?, encounters?, checks?, treasure?, npcs?}'], from: ['string', false, 'Scene to link from (default: current; null for none)'], label: ['string', false, 'Exit label'], hours: ['number', false, 'Travel time'], go: ['boolean', false, 'Go there now'] } },
    advanceTime:    { desc: 'Pass in-world time.', fields: { hours: ['number', true, ''] } },
    milestone:      { desc: 'The player says a milestone was reached and what it was: kept in campaign.milestoneLog and the journal; levelUp raises the party one level with it.', fields: { text: ['string', true, 'What the milestone was'], levelUp: ['boolean', false, 'Raise the party one level (default false)'] } },
    useScenePack:   { desc: "Scene packs: add one site of a module (its areas with their encounters, checks and treasure; no scripted exits or effects) to the running campaign as places of its own, to play the Dungeon Oracle way (soloNextArea with chapter 'pack:<module>:<site>').", fields: { module: ['string', true, 'Module id'], site: ['string', true, 'Site key (SRDEngine.scenePack(pack).sites[].key)'], go: ['boolean', false, 'Go to the first area now (default false)'] } }
  });

  E.extensions = E.extensions || [];
  E.extensions.push(api => {
    const { emit, H } = api;
    const S = () => api.state;
    const camp = () => { const c = S().campaign; if (!c) throw new Error('No campaign is running. Start Free play (loadModule) first.'); return c; };
    const pack = () => { const p = E.MODULES[camp().module]; if (!p) throw new Error(`Module "${camp().module}" isn't loaded in this page. Load its pack first.`); return p; };
    const ix = () => ixFor(pack(), camp());
    const scene = () => ix().scenes[camp().scene];
    const party = () => S().order.map(id => S().creatures[id]).filter(c => c.kind === 'pc');
    let firing = 0;
    function sysCtx(sys) {
      // works with or without a campaign: the slot is campaign.solo[id], else state.solo[id]
      const c = S().campaign || null; const home = c || S();
      home.solo = home.solo || {};
      if (!home.solo[sys.id]) home.solo[sys.id] = {};
      return {
        get state() { return S(); }, campaign: c, data: home.solo[sys.id], emit, rng: api.rng,
        roll: expr => E.dice.roll(api.rng, expr),
        applyEffects: (fx, source) => applyEffects(fx, source || sys.id), journal: (text, kind) => journal(text, kind || sys.id),
        scene: () => (c ? scene() : null), pack: () => (c ? pack() : null), index: () => (c ? ix() : null), party: () => party(),
        act: action => { api.validate(action); (H[action.type] || H.__system)(action); },
        fire: (type, d) => fire(type, d), enter: id => enter(id, true), advance: h => advance(h), H, api
      };
    }
    function effectCtx() {
      return { get state() { return S(); }, campaign: S().campaign, emit, rng: api.rng, roll: expr => E.dice.roll(api.rng, expr),
        applyEffects: (fx, src, actor) => applyEffects(fx, src, actor), journal, fire, party, index: () => ix(), pack: () => pack(), H, api,
        startEncounter: (e, auto) => startEncounter(e, auto), enter: id => enter(id, true), advance: h => advance(h) };
    }
    E.__effectCtx = null;
    toFreePlay(api.state);   // a save made while a module ran scene by scene plays on as Free play
    // Tells every campaign system that something happened (runs inside the same dispatch).
    function fire(type, data) {
      if (firing > 8) return;
      firing++;
      try { Object.values(E.CAMPAIGN_SYSTEMS).forEach(sys => { const f = sys.on && (sys.on[type] || sys.on['*']); if (f) f(Object.assign({ type }, data || {}), sysCtx(sys)); }); }
      finally { firing--; }
    }
    function journal(text, kind) {
      const c = S().campaign || S(); c.journal = c.journal || [];
      const e = { day: 1 + Math.floor((c.hours || 0) / 24), hour: Math.floor((c.hours || 0) % 24), scene: c.scene || null, kind: kind || 'note', text: String(text) };
      c.journal.push(e);
      if (c.journal.length > 500) c.journal.splice(0, c.journal.length - 500);
      emit('journal', `📓 ${e.text}`, { kind: e.kind });
      return e;
    }
    const ref = r => r && r.page ? ` (${r.book || pack().ref?.book || 'book'} p.${r.page})` : '';

    // Plain effects (a world table row, an item's use, a treasure taken), never a module's script.
    function applyEffects(fx, source, actorId) {
      if (!fx) return;
      camp();
      const who = () => actorId ? [S().creatures[actorId]].filter(Boolean) : party().filter(p => p.hp > 0 && !p.away);
      if (fx.damage) who().forEach(t => { const r = E.dice.roll(api.rng, fx.damage.dice || String(fx.damage.amount || 0)); emit('roll', `🎲 ${source || 'Damage'}: ${r.text} = ${r.total}.`, { total: r.total }); api.applyDamage(t, [{ amount: r.total, type: fx.damage.type || '' }], {}); });
      if (fx.condition) who().forEach(t => api.setCondition(t, fx.condition, true, { source: source || null }));
      if (fx.journal) journal(fx.journal, 'story');
      if (fx.note) emit('note', `📜 ${fx.note}`);
      if (fx.gold) emit('loot', `💰 ${fx.gold} gp found${source ? ` (${source})` : ''}.`, { gold: fx.gold });
      if (fx.hours) advance(fx.hours);
      Object.keys(fx).forEach(k => { if (E.EFFECTS[k]) E.EFFECTS[k](fx[k], fx, Object.assign(effectCtx(), { source, actorId })); });
    }

    function setAttitude(npc, a) {
      if (!['friendly', 'indifferent', 'hostile'].includes(a)) throw new Error('Attitude must be friendly, indifferent or hostile.');
      const c = camp(); c.npcs[npc] = Object.assign(c.npcs[npc] || {}, { attitude: a });
      const def = ix().npcs[npc];
      emit('attitude', `${def ? def.name : npc} is now ${a}.`, { npc, attitude: a });
      fire('attitude', { npc, attitude: a });
    }
    // exploring passes a little time quietly (moving between areas, searching), so spell
    // durations run out and the clock moves; whole hours still get the "hours pass" line
    function passMinutes(m) {
      m = Number(m) || 0; if (m <= 0) return;
      const c = camp(); const before = Math.floor(c.hours || 0);
      c.hours = Math.round(((c.hours || 0) + m / 60) * 1000) / 1000; S().time += m * 60;
      fire('time', { hours: m / 60, total: c.hours });
      if (Math.floor(c.hours) !== before) emit('time', `🕰️ It is now ${String(Math.floor(c.hours % 24)).padStart(2, '0')}:00 (day ${1 + Math.floor(c.hours / 24)}).`, { hours: c.hours });
    }
    function advance(hours) {
      const c = camp(); c.hours = (c.hours || 0) + hours; S().time += hours * 3600;
      emit('time', `🕰️ ${hours} hour${hours === 1 ? '' : 's'} pass (day ${1 + Math.floor(c.hours / 24)}, ${String(Math.floor(c.hours % 24)).padStart(2, '0')}:00).`, { hours: c.hours });
      fire('time', { hours, total: c.hours });
    }
    function enter(id) {
      const c = camp(); const s = ix().scenes[id];
      if (!s) throw new Error(`No scene "${id}".`);
      const from = c.scene;
      if (from && from !== id) fire('leaveScene', { scene: from, to: id });
      c.scene = id;
      // fled and surrendered creatures stay behind (old saves kept them in the scene)
      if (!S().combat.active) S().order = S().order.filter(x => !(S().creatures[x] && S().creatures[x].gone));
      const first = !c.visited[id];
      c.visited[id] = true;
      emit('scene', `📍 ${s.title}${ref(s.ref)}. ${s.summary || ''}`, { scene: id, first });
      (s.npcs || []).forEach(n => { c.npcs[n] = c.npcs[n] || { attitude: (ix().npcs[n] || {}).attitude || 'indifferent' }; c.npcs[n].met = true; });
      if (first) journal(`Arrived: ${s.title}`, 'place');
      fire('enterScene', { scene: id, first, from: from || null, tags: s.tags || [], environment: s.environment || null });
    }

    // id of a module encounter, or an inline one { title, creatures, ... } (random tables, oracle)
    function startEncounter(id, auto, opts) {
      const c = camp();
      if (id && typeof id === 'object') {
        c.adhoc = c.adhoc || {};
        const n = Object.keys(c.adhoc).length + 1;
        const def = Object.assign({ id: 'adhoc.' + n, title: id.title || 'Encounter' }, clone(id));
        if (c.adhoc[def.id] || ix().encounters[def.id]) def.id = 'adhoc.' + n + '.' + Date.now() % 1000;
        c.adhoc[def.id] = def; id = def.id;
      }
      const e = encounterDef(id);
      if (!e) throw new Error(`No encounter "${id}".`);
      if (!(e.creatures || []).length && !(e.waves || []).length) throw new Error(`${e.title || id} has no creatures.`);
      if (c.encounters[id] === 'defeated') throw new Error(`${e.title || id} is already over.`);
      if (S().combat.active) throw new Error('Finish the current combat first.');
      if (c.encounters[id] === 'active') throw new Error(`${e.title || id} is already under way.`);
      c.battle = { encounter: id, lairUsedRound: 0 };
      emit('encounter', `⚔️ ${e.title || id}${e.difficulty ? ` (${e.difficulty})` : ''}${e.note ? `: ${e.note}` : ''}`, { encounter: id });
      // after a lost fight only the survivors come back, as hurt as they were
      const survivors = (c.survivors || {})[id];
      if (survivors && survivors.length) {
        survivors.forEach(sv => { H.spawn({ monster: sv.ref, count: 1, name: sv.name, side: 'enemy', encounter: id }); const cr = S().creatures[S().order[S().order.length - 1]]; cr.hp = Math.max(1, Math.min(cr.maxHp, sv.hp)); if (sv.npc) cr.npc = sv.npc; });
        delete c.survivors[id];
      } else (e.creatures || []).forEach(cr => {
        const before = S().order.length;
        H.spawn({ monster: cr.ref, count: cr.count || 1, name: cr.name, side: cr.side || 'enemy', encounter: id });
        S().order.slice(before).forEach(x => {
          const m = S().creatures[x];
          if (cr.npc) m.npc = cr.npc;
          if (cr.intention) m.intention = cr.intention;
          if (cr.hp) m.hp = Math.min(m.maxHp, cr.hp);
          // fearless: never flees or surrenders (worgs that fight to the death, constructs, undead)
          if (cr.fearless || e.fearless || /construct|undead|ooze/i.test(m.type || '')) m.fearless = true;
          if (cr.notes) m.notes = cr.notes;
          // conditions the encounter starts a creature with: conditions: ['blinded'] (goblins with pumpkins on their heads)
          [].concat(cr.conditions || []).forEach(k => { try { api.setCondition(m, String(k).toLowerCase(), true, { source: e.title || id }); } catch (err) { /* an unknown condition name is skipped */ } });
        });
      });
      if (S().goneFromEncounters) delete S().goneFromEncounters[id];
      Object.values(S().creatures).filter(x => x.encounter === id && x.side === 'enemy').forEach(x => { if (e.hp && e.hp[x.monster]) { x.hp = Math.min(x.maxHp, e.hp[x.monster]); } });
      c.encounters[id] = 'active';
      if (opts && opts.quiet) return; // the creatures are on the table; the fight was played elsewhere
      fire('encounterStart', { encounter: id });
      const ids = S().order.filter(x => { const cr = S().creatures[x]; return !cr.dead && !cr.gone && !cr.away && (cr.kind === 'pc' || cr.encounter === id || (cr.side === 'party' && cr.hp > 0)); });
      // surprise: 'party' (the party is surprised) or 'enemy' (the foes are)
      const sur = (opts && opts.surprise) || e.surprise || null;
      const surprised = sur ? ids.filter(x => (sur === 'party') === (S().creatures[x].side === 'party')) : [];
      if (sur) emit('info', sur === 'party' ? '😱 The party is surprised (Disadvantage on Initiative).' : '🗡️ The foes are surprised (Disadvantage on Initiative).');
      H.startCombat({ ids, runAuto: false, surprised }); onRound(1);
      // E.fightsOnSheet (set by engine/layout.js on the Adventure page): fights are played on the sheet's 🎲 Play screen, so
      // nobody takes a turn here. Otherwise a foe that won Initiative hit the party here and the fight then started over on Play.
      if (auto !== false && !E.fightsOnSheet) api.runAutos();
    }

    // Checks run after every action: rests pass campaign time, combat events, encounters won.
    function afterAll(action) {
      const st = S(); const c = st.campaign;
      const t = action && action.type;
      // a whole-party rest (no actor) passes campaign time and tells the systems once
      const some = action && (action.actor || (action.actors && action.actors.length));
      if ((t === 'shortRest' || t === 'longRest') && !some) { const h = t === 'longRest' ? 8 : 1; if (c) { c.hours = (c.hours || 0) + h; } fire('rest', { kind: t === 'longRest' ? 'long' : 'short', hours: h }); }
      // one member (or a few, actors) resting still takes the time, once (the others wait)
      else if ((t === 'shortRest' || t === 'longRest') && some && c) { c.hours = (c.hours || 0) + (t === 'longRest' ? 8 : 1); }
      if (t === 'startCombat' || (t === 'startEncounter' && st.combat.active)) fire('combatStart', { round: st.combat.round });
      if (t === 'endCombat' || (c && c.battle && !st.combat.active)) { if (c) delete c.battle; if (t === 'endCombat') fire('combatEnd', {}); }
      if (t === 'setFlag') fire('flag', { key: action.key, value: action.value });
      if (!c || !E.MODULES[c.module]) return;
      // An encounter is won when none of its foes is still fighting: dead, at 0 HP, fled,
      // surrendered or removed all count.
      Object.entries(c.encounters).forEach(([id, status]) => {
        if (status !== 'active') return;
        const foes = Object.values(st.creatures).filter(x => x.encounter === id && x.side === 'enemy');
        const removed = ((st.goneFromEncounters || {})[id] || []).length;
        // (outside combat, an "active" encounter with nobody left is an old stuck save: settle it too)
        if ((foes.length || removed || !st.combat.active) && foes.every(x => x.dead || x.hp <= 0 || x.gone)) winEncounter(id, foes);
      });
    }

    // Drops dead, fled and surrendered creatures that aren't on the party's side, keeps the
    // log and the action history to a cap. Undo still works for this action.
    function tidyUp(a) {
      const st = S();
      if (st.combat.active) throw new Error('Finish the combat first.');
      const gone = Object.values(st.creatures).filter(x => x.side !== 'party' && x.kind !== 'pc' && (x.dead || x.gone || x.hp <= 0));
      gone.forEach(x => { delete st.creatures[x.id]; });
      st.order = st.order.filter(id => st.creatures[id]);
      const logCap = a.log || 400, histCap = a.history || 300;
      const cutLog = Math.max(0, (st.log || []).length - logCap); if (cutLog) st.log.splice(0, cutLog);
      const cutHist = Math.max(0, (st.history || []).length - histCap); if (cutHist) { st.history.splice(0, cutHist); st.historyTrimmed = (st.historyTrimmed || 0) + cutHist; }
      emit('info', `🧹 Tidied up: ${gone.length} fallen or departed creature${gone.length === 1 ? '' : 's'} removed, ${cutLog} old log lines and ${cutHist} old actions trimmed.`, { creatures: gone.length, log: cutLog, history: cutHist });
      fire('tidy', { creatures: gone.length, log: cutLog, history: cutHist });
    }

    function levelUp(level, why) {
      const c = camp();
      const from = c.level || 1; c.level = level;
      party().forEach(p => {
        const gained = Math.max(0, level - (p.level || 1)); if (!gained) return;
        const oldPb = p.pb; p.level = level; p.pb = R.pbForLevel(level);
        // Max HP by the rules formula (same as the sheet); a higher hand-set Max HP keeps its extra
        const die = (p.hitDice && p.hitDice.die) || 8;
        const per = Math.max(1, Math.floor(die / 2) + 1 + R.abilityMod(p, 'con') + (p.hpPerLevel || 0));
        const oldRules = E.rulesMaxHp(p, level - gained);
        const want = Math.max(E.rulesMaxHp(p, level), p.maxHp > oldRules ? p.maxHp + per * gained : 0);
        const wasDown = p.hp <= 0;
        const gain = want - p.maxHp; p.maxHp = want; p.hp = Math.max(0, Math.min(p.maxHp, p.hp + Math.max(0, gain)));
        if (wasDown && p.hp > 0) { delete p.conditions.unconscious; p.stable = false; p.deathSaves = { successes: 0, failures: 0 }; }
        if (p.hitDice) p.hitDice.max = level + (p.hitDice.extra || 0);   // extra: a Tasha's sidekick's stat-block Hit Dice (engine/core.js)
        const d = p.pb - oldPb;
        if (d) (p.attacks || []).forEach(a => { if (a.prof !== false) a.toHit += d; });
        // multiclass: the new levels go to the first class until the sheet's level-up says which class took them
        const list = p.classes && p.classes.length > 1 && E.features && E.features.classesOf ? E.features.classesOf({ className: p.className, level, classes: p.classes }) : [{ className: p.className, level }];
        if (p.hitDice && p.hitDice.pools && E.hitDicePools) p.hitDice.pools = E.hitDicePools(list, Object.fromEntries(p.hitDice.pools.map(x => [x.die, x.used])), p.hitDice.used);
        p.attacksPerAction = Math.max(1, ...list.map(x => { const cls = String(x.className || '').toLowerCase(), L = x.level;
          return cls === 'fighter' ? (L >= 20 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1) : ['barbarian', 'paladin', 'ranger', 'monk'].includes(cls) && L >= 5 ? 2 : 1; }));
      });
      journal(`Reached level ${level}: ${why}`, 'milestone');
      fire('levelUp', { from, level });
      emit('levelUp', `⭐ Milestone: ${why}. The party advances from level ${from} to ${level}! (+HP added here; the character sheets level up with the campaign: open each one to make its level-up choices.)`, { from, level });
    }

    // Big fights: reinforcement waves and lair actions.
    //   encounter.waves:       [{ round, creatures:[{ref,count,name}], note }]
    //   encounter.lair:        { actions: [{ name, text, save:{abil,dc,half}, damage:{dice,type}, condition, targets:'all'|'one' }] }
    function onRound(round) {
      const c = S().campaign; if (!c || !c.battle || !E.MODULES[c.module]) return;
      const e = encounterDef(c.battle.encounter); if (!e) return;
      (e.waves || []).filter(w => w.round === round).forEach(w => {
        emit('wave', `🚩 Reinforcements${w.note ? ': ' + w.note : ''}!`, { encounter: e.id, round });
        (w.creatures || []).forEach(cr => H.spawn({ monster: cr.ref, count: cr.count || 1, name: cr.name, side: cr.side || 'enemy', encounter: e.id }));
      });
      if (e.lair && (e.lair.actions || []).length && c.battle.lairUsedRound !== round) {
        c.battle.lairUsedRound = round;
        const la = e.lair.actions[api.rng.die(e.lair.actions.length) - 1];
        lairAction(la, e);
      }
    }
    function lairAction(la, e) {
      emit('lair', `🌋 Lair action: ${la.name}${la.text ? ' — ' + la.text : ''}`, { encounter: e.id });
      let foes = party().filter(p => p.hp > 0);
      if (la.targets === 'one' && foes.length) foes = [foes[api.rng.die(foes.length) - 1]];
      const dmg = la.damage ? E.dice.roll(api.rng, la.damage.dice) : null;
      foes.forEach(t => {
        let failed = true;
        if (la.save) { H.save({ actor: t.id, ability: la.save.abil, dc: la.save.dc }); failed = !(pendingLast('save') || {}).success; }
        if (dmg) { const amt = failed ? dmg.total : (la.save && la.save.half ? Math.floor(dmg.total / 2) : 0); if (amt) api.applyDamage(t, [{ amount: amt, type: la.damage.type || '' }], {}); }
        if (failed && la.condition) api.setCondition(t, la.condition, true, { source: la.name });
      });
    }

    return {
      round: onRound,
      after: afterAll,
      handlers: {
        loadModule(a) {
          // Free play is the only campaign: modules are scene packs now (useScenePack, startEncounter with pack)
          if (a.module && a.module !== 'sandbox') throw new Error(`Modules are not played as scripted campaigns any more. Start Free play and use ${(E.MODULES[a.module] || {}).title || a.module} as a scene pack (useScenePack, startEncounter with pack).`);
          const p = E.MODULES.sandbox;
          // the party's own level (the highest, as milestones use); the pack's start level only when nobody is here yet
          const lvl = a.level || (party().length ? Math.max(...party().map(x => x.level || 1)) : (p.levels ? p.levels[0] : 1)) || 1;
          S().campaign = { module: p.id, version: p.version || null, chapter: null, scene: null, visited: {}, encounters: {}, checks: {}, npcs: {}, level: lvl, hours: a.hour ?? p.startHour ?? 8, journal: [], milestoneLog: [], extraScenes: [], extraRev: 0, solo: {} };
          emit('campaign', `📚 Free play started${party().length ? ` with ${party().map(x => x.name).join(', ')}` : ''}.`, { module: p.id });
          fire('campaignStart', { module: p.id });
          enter(p.start);
        },
        journal(a) { journal(a.text, a.kind || 'note'); fire('journal', { text: a.text, kind: a.kind || 'note' }); },
        addScene(a) {
          const c = camp(); const sc = Object.assign({}, a.scene);
          if (!sc.id) sc.id = 'gen.' + (c.extraScenes.length + 1);
          if (!sc.title) throw new Error('A scene needs a title.');
          if (ix().scenes[sc.id]) throw new Error(`Scene "${sc.id}" already exists.`);
          sc.generated = true; sc.exits = (sc.exits || []).slice();
          const from = a.from === undefined ? c.scene : a.from;
          if (from) {
            if (!sc.exits.some(x => (x.to || x) === from)) sc.exits.push({ to: from, label: 'Back to ' + (ix().scenes[from] || {}).title });
            const fs = c.extraScenes.find(x => x.id === from);
            if (fs) fs.exits = (fs.exits || []).concat([{ to: sc.id, label: a.label || sc.title, hours: a.hours || 0 }]);
            else { c.links = c.links || {}; (c.links[from] = c.links[from] || []).push({ to: sc.id, label: a.label || sc.title, hours: a.hours || 0 }); }
          }
          c.extraScenes.push(sc); c.extraRev = (c.extraRev || 0) + 1;
          emit('sceneAdded', `🗺️ New place: ${sc.title}.`, { scene: sc.id });
          fire('sceneAdded', { scene: sc.id });
          if (a.go) enter(sc.id);
        },
        goTo(a) {
          camp(); const from = scene(); const to = ix().scenes[a.scene];
          if (!to) throw new Error(`No scene "${a.scene}". Exits here: ${exitsOf(from).map(x => x.to).join(', ') || '(none)'}`);
          if (!a.force) {
            if (S().combat.active) throw new Error("You can't leave during combat. End it (or flee) first.");
            const ex = exitsOf(from).find(x => x.to === a.scene);
            if (!ex) throw new Error(`${to.title} isn't reachable from ${from.title}. Exits: ${exitsOf(from).map(x => `${x.to} (${x.label || ix().scenes[x.to]?.title})`).join(', ')}`);
            if (ex.hours) advance(ex.hours);
            else passMinutes(ex.minutes ?? pack().exploreMinutes ?? 10);
          }
          enter(a.scene);
        },
        sceneCheck(a) {
          const c = camp(); const chk = ix().checks[a.check];
          if (!chk || chk.scene !== c.scene) throw new Error(`No check "${a.check}" here. Checks: ${(scene().checks || []).map(x => x.id).join(', ') || '(none)'}`);
          if (!S().combat.active) passMinutes(chk.minutes ?? pack().checkMinutes ?? 1);
          // once each, unless the check says once: false
          if (c.checks[chk.id] && chk.once !== false) throw new Error(`Already tried (${c.checks[chk.id]}).`);
          let actor = a.actor;
          const skill = R.normSkill(chk.skill);
          if (!actor) actor = party().filter(p => p.hp > 0 && !p.away).sort((x, y) => R.checkBonus(y, chk.ability, skill) - R.checkBonus(x, chk.ability, skill))[0]?.id;
          if (!actor) throw new Error('No one in the party can make the check.');
          const kind = chk.save ? 'save' : 'check';
          // Help: another able party member proficient in the skill gives Advantage (2024 Help action)
          const helper = !chk.save && chk.help !== false && !chk.group && !chk.vs ? party().find(p => p.id !== actor && p.hp > 0 && !p.away && !R.isIncapacitated(p) && skill && (p.skillProf || {})[skill]) : null;
          if (helper) emit('info', `🤝 ${helper.name} helps (Advantage).`, { actor: helper.id });
          const adv = helper ? `${helper.name} helps` : undefined, dis = undefined;
          let ok;
          if (chk.group) {
            // group check: everyone able rolls, success if at least half succeed
            const who = party().filter(p => p.hp > 0 && !p.away); let n = 0;
            who.forEach(p => { if (kind === 'save') H.save({ actor: p.id, ability: chk.save, dc: chk.dc }); else H.check({ actor: p.id, ability: chk.ability, skill, dc: chk.dc, adv, dis }); if ((pendingLast(kind) || {}).success) n++; });
            ok = n * 2 >= who.length;
            emit('info', `Group check: ${n} of ${who.length} succeed, ${ok ? 'success' : 'failure'}.`);
          } else if (chk.vs) {
            // contested: beat the opponent's roll (ties go to the opponent)
            H.check({ actor, ability: chk.ability, skill, adv, dis });
            const mine = (pendingLast('check') || {}).total || 0;
            const theirs = E.dice.roll(api.rng, `1d20${chk.vs.bonus >= 0 ? '+' : ''}${chk.vs.bonus || 0}`).total;
            ok = mine > theirs;
            emit('info', `Contest: ${mine} vs ${chk.vs.label || 'opponent'} ${theirs}: ${ok ? 'you win' : 'you lose'}.`);
          } else {
            if (kind === 'save') H.save({ actor, ability: chk.save, dc: chk.dc });
            else H.check({ actor, ability: chk.ability, skill, dc: chk.dc, adv, dis, requiresSight: chk.requiresSight });
            const ev = lastEvent(kind);
            ok = !!(ev && ev.success);
          }
          c.checks[chk.id] = ok ? 'success' : 'failure';
          fire('check', { check: chk.id, success: ok, actor });
        },
        startEncounter(a) {
          if (a.pack) { const p = E.MODULES[a.pack]; if (!p) throw new Error(`Module "${a.pack}" isn't loaded.`); const e = scenePack(p).encounters.find(x => x.id === a.encounter); if (!e) throw new Error(`${p.title || p.id} has no encounter "${a.encounter}".`); camp(); return startEncounter(packEncounter(p, e.def), a.runAuto !== false, { surprise: a.surprise }); }
          startEncounter(a.encounter || (a.creatures ? { title: a.title, creatures: a.creatures, difficulty: a.difficulty } : null), a.runAuto !== false, { surprise: a.surprise });
        },
        milestone(a) {
          const text = String(a.text || '').trim(); if (!text) throw new Error('Say what the milestone was.');
          const c = camp(); c.milestoneLog = c.milestoneLog || [];
          if (a.levelUp && Math.max(c.level || 1, ...party().map(x => x.level || 1)) >= 20) throw new Error('The party is already level 20.');
          const m = { id: 'ms' + (c.milestoneLog.length + 1), text, day: 1 + Math.floor((c.hours || 0) / 24), hour: Math.floor((c.hours || 0) % 24), level: Math.max(c.level || 1, ...party().map(x => x.level || 1)) };
          c.milestoneLog.push(m);
          // the next level after the party's highest (a party that started above the campaign's recorded level counts as it is)
          if (a.levelUp) { c.level = m.level; levelUp(Math.min(20, m.level + 1), text); m.level = c.level; m.levelUp = true; }
          else { journal(`Milestone: ${text}`, 'milestone'); emit('milestone', `⭐ Milestone: ${text}.`, { key: m.id }); }
          fire('milestone', { id: m.id, text, levelUp: !!m.levelUp });
        },
        useScenePack(a) {
          const c = camp(); const p = E.MODULES[a.module]; if (!p) throw new Error(`Module "${a.module}" isn't loaded.`);
          const site = scenePack(p).sites.find(x => x.key === a.site); if (!site) throw new Error(`${p.title || p.id} has no site "${a.site}".`);
          const chap = `pack:${p.id}:${site.key}`;
          c.packSites = c.packSites || {}; if (c.packSites[chap]) throw new Error(`${site.title} is already in this campaign.`);
          const ids = site.scenes.map(sc => packScene(p, sc, chap, site.boss.includes(sc.id)));
          ids.forEach(sc => { if (ix().scenes[sc.id]) throw new Error(`Scene "${sc.id}" already exists.`); });
          ids.forEach(sc => c.extraScenes.push(sc)); c.extraRev = (c.extraRev || 0) + 1;
          c.packSites[chap] = { module: p.id, site: site.key, title: site.title, scenes: ids.map(x => x.id), from: c.scene || null };
          emit('sceneAdded', `🏚️ ${site.title} (${p.title || p.id}): ${ids.length} areas ready. Press 🗺️ Next area to go in (random order, the boss area last).`, { scene: ids[0].id, site: chap });
          ids.forEach(sc => fire('sceneAdded', { scene: sc.id, site: chap }));
          if (a.go) enter(ids[0].id);
        },
        setAway(a) { const cr = api.get(a.id); cr.away = a.away !== false; emit('info', cr.away ? `${cr.name} is away from the party (not in scene checks or fights here).` : `${cr.name} rejoins the party.`, { id: cr.id }); },
        endEncounter(a) { endEncounters(a.encounter, a.how); },
        sheetCombatResult(a) { applySheetFight(a.report || {}); },
        tidyUp(a) { tidyUp(a || {}); },
        avoidEncounter(a) { const c = camp(); const e = encounterDef(a.encounter); if (!e) throw new Error(`No encounter "${a.encounter}".`); c.encounters[e.id] = 'avoided'; emit('encounter', `🤫 ${e.title || e.id}: avoided.`, { encounter: e.id }); fire('encounterAvoided', { encounter: e.id }); },
        attitude(a) { setAttitude(a.npc, a.attitude); },
        takeTreasure(a) {
          const c = camp(); const s = scene(); const t = s && (s.treasure || [])[a.index];
          if (!t || typeof t !== 'object' || !(t.gold || (t.items || []).length)) throw new Error('Nothing to take there: add it to the purse or the items by hand.');
          if (t.after && c.checks[t.after] !== 'success') throw new Error(`Not yet: succeed at "${(ix().checks[t.after] || {}).label || t.after}" first.`);
          c.looted = c.looted || {}; const key = `${s.id}#${a.index}`;
          if (c.looted[key]) throw new Error('Already taken.');
          c.looted[key] = true;
          emit('note', `📜 Taken: ${t.text}`);
          // gold can be dice ("12d10"): rolled once, when it is taken
          let gold = t.gold;
          if (typeof gold === 'string') { const r = E.dice.roll(api.rng, gold); gold = r.total; emit('roll', `🎲 ${t.text}: ${r.text} = ${r.total} gp.`, { total: r.total }); }
          const fx = {}; if (gold) fx.gold = gold; if ((t.items || []).length) fx.giveItems = t.items;
          applyEffects(fx, s.title);
        },
        // Actions that campaign systems register are routed here by core dispatch.
        __system(a) {
          const spec = E.ACTIONS[a.type]; const sys = spec && E.CAMPAIGN_SYSTEMS[spec.system];
          const fn = sys && sys.handlers && sys.handlers[a.type];
          if (!fn) throw new Error(`No handler for "${a.type}".`);
          fn(a, sysCtx(sys));
        },
        advanceTime(a) { advance(Number(a.hours) || 0); }
      }
    };

    function endEncounters(which, how) {
      const c = camp(); const st = S();
      const ids = Object.keys(c.encounters).filter(k => c.encounters[k] === 'active' && (!which || which === true || k === which));
      ids.forEach(id => {
        Object.values(st.creatures).filter(x => x.encounter === id && x.side === 'enemy' && !x.dead && x.hp > 0 && !x.gone).forEach(x => H.leaveFight({ id: x.id, why: how === 'surrendered' ? 'surrendered' : 'fled' }));
        winEncounter(id);
      });
      if (st.combat.active && !api.sideAlive('enemy').length) H.endCombat({});
    }
    function winEncounter(id, foes) {
      const c = camp(); const st = S();
      foes = foes || Object.values(st.creatures).filter(x => x.encounter === id && x.side === 'enemy');
      c.encounters[id] = 'defeated';
      const e = encounterDef(id);
      const fled = foes.filter(x => x.gone === 'fled'), caught = foes.filter(x => x.gone === 'surrendered');
      const how = [fled.length ? `${fled.map(x => x.name).join(', ')} fled` : '', caught.length ? `${caught.map(x => x.name).join(', ')} surrendered` : ''].filter(Boolean).join('; ');
      emit('encounterWon', `🏆 ${e ? e.title || id : id}: won${how ? ` (${how})` : ''}.`, { encounter: id });
      c.prisoners = c.prisoners || [];
      foes.forEach(x => {
        const key = x.npc || null;
        if (x.gone === 'surrendered') {
          c.prisoners.push({ id: x.id, name: x.name, npc: key, encounter: id });
          if (key) c.npcs[key] = Object.assign(c.npcs[key] || {}, { captured: true });
        }
        if (x.gone === 'fled' && key) c.npcs[key] = Object.assign(c.npcs[key] || {}, { fled: true });
      });
      fire('encounterWon', { encounter: id, fled: fled.map(x => x.id), captured: caught.map(x => x.id) });
      // nobody left to fight: combat ends by itself
      if (st.combat.active && !api.sideAlive('enemy').length) { H.endCombat({}); }
    }
    // A fight from the sheet's Battle view (js/battle.js runs its own combat): find the campaign
    // encounter, put its creatures on the table if needed, copy over the outcome and let the
    // usual checks decide (won or lost).
    function applySheetFight(rep) {
      const c = camp(); const st = S(); const X = ix();
      const foesIn = (rep.enemies || []); const norm = v => String(v || '').toLowerCase().replace(/^(srd|[a-z]+):/, '').replace(/[^a-z0-9]+/g, '-');
      let id = rep.encounter && encounterDef(rep.encounter) ? rep.encounter : Object.keys(c.encounters).find(k => c.encounters[k] === 'active');
      if (!id) {
        // a ready (or lost) encounter of this scene whose creature kinds cover the sheet's foes
        const sc = X.scenes[c.scene] || {}; const kinds = foesIn.map(e => norm(e.slug || e.name));
        const cand = (sc.encounters || []).filter(e => !['defeated', 'avoided'].includes(c.encounters[e.id]));
        const score = e => { const refs = (e.creatures || []).map(cr => [norm(cr.ref), norm(cr.name), norm((X.bestiary && X.bestiary[String(cr.ref).replace(/^[a-z]+:/, '')] || {}).srd)]); return kinds.filter(k => refs.some(r => r.some(x => x && (x === k || k.startsWith(x) || x.startsWith(k))))).length; };
        const names = foesIn.map(e => norm(e.name)).filter(Boolean);
        const nameScore = e => (e.creatures || []).filter(cr => cr.name && names.some(n => n === norm(cr.name) || n.startsWith(norm(cr.name)))).length * 10;
        const best = cand.map(e => ({ e, n: score(e) + nameScore(e) })).sort((x, y) => y.n - x.n)[0];
        if (best && best.n > 0) id = best.e.id;
      }
      emit('info', `⚔️ Fight from the character sheet${id ? `: ${(encounterDef(id) || {}).title || id}` : ' (no campaign encounter matched)'}.`, { encounter: id || null });
      if (id && c.encounters[id] !== 'active') { if (st.combat.active) H.endCombat({}); startEncounter(id, false, { quiet: true }); }
      // the party's HP
      party().forEach(p => { const r = (rep.party || []).find(x => x.id === p.id || String(x.name).toLowerCase() === String(p.name).toLowerCase()); if (r && typeof r.hp === 'number') { p.hp = Math.max(0, Math.min(p.maxHp, r.hp)); if (p.hp > 0) { delete p.conditions.unconscious; p.stable = false; } } });
      // the foes: by name, then kind, then order
      if (id) {
        const mine = Object.values(st.creatures).filter(x => x.encounter === id && x.side === 'enemy' && !x.dead && !x.gone);
        const used = new Set();
        const pick = (m, how) => foesIn.findIndex((e, i) => !used.has(i) && how(e, m));
        mine.forEach(m => {
          let i = pick(m, (e, x) => norm(e.name) === norm(x.name)); if (i < 0) i = pick(m, (e, x) => norm(e.slug) && norm(e.slug) === norm(x.monster));
          if (i < 0 && !foesIn.some(e => e.name || e.slug)) i = pick(m, () => true);
          // a foe the sheet no longer lists left its fight (fled), unless the party lost
          if (i < 0) { if (rep.encounter || foesIn.length) { if (!(party().length && party().every(p => p.hp <= 0))) H.leaveFight({ id: m.id, why: 'fled' }); } return; }
          used.add(i); const e = foesIn[i];
          if (e.surrendered) H.leaveFight({ id: m.id, why: 'surrendered' });
          else if (e.fled) H.leaveFight({ id: m.id, why: 'fled' });
          else if (e.dead || e.hp <= 0) { m.hp = 0; m.dead = true; }
          else if (typeof e.hp === 'number') m.hp = Math.max(1, Math.min(m.maxHp, e.hp));
        });
      }
      st.time += Math.max(1, rep.round || 1) * 6;
      const pcsDown = party().length && party().every(p => p.hp <= 0);
      const foesLeft = id && Object.values(st.creatures).some(x => x.encounter === id && x.side === 'enemy' && !x.dead && x.hp > 0 && !x.gone);
      if (st.combat.active && (!foesLeft || !pcsDown)) H.endCombat({});
      // the party walked away with foes still standing: the fight can be picked up later
      if (id && foesLeft && !pcsDown) {
        c.encounters[id] = 'lost'; c.survivors = c.survivors || {};
        c.survivors[id] = Object.values(st.creatures).filter(x => x.encounter === id && x.side === 'enemy' && !x.dead && x.hp > 0 && !x.gone).map(x => ({ ref: x.monster, name: x.name, hp: x.hp, npc: x.npc || null }));
        Object.values(st.creatures).filter(x => x.encounter === id && x.side === 'enemy').forEach(x => { delete st.creatures[x.id]; st.order = st.order.filter(o => o !== x.id); });
        emit('info', `${(encounterDef(id) || {}).title || id}: not finished; the foes are still there.`, { encounter: id });
      }
      // a total defeat stays in combat here: the party makes its Death Saving Throws
    }
    function encounterDef(id) { const c = S().campaign || {}; return ix().encounters[id] || (c.adhoc || {})[id] || null; }
    function lastEvent(type) { return pendingLast(type); }
    function pendingLast(type) { const evs = api.pending ? api.pending() : []; for (let i = evs.length - 1; i >= 0; i--) if (evs[i].type === type) return evs[i]; return null; }
    function exitsOf(s) { return allExits(s, S().campaign); }
  });
  function allExits(s, c) { return (s.exits || []).map(x => typeof x === 'string' ? { to: x } : x).concat(((c && c.links) || {})[s.id] || []); }

  // ------------------------------------------------------------------
  // Read-only helpers for screens and LLMs
  // ------------------------------------------------------------------
  // A compact packet describing "where we are" (for an LLM prompt or a screen).
  // The 2024 budget rating of an encounter for the current party (no rescaling: just a warning).
  function rate(e, st) {
    const pcs = Object.values(st.creatures).filter(x => x.kind === 'pc' && !x.dead);
    const crs = [].concat(e.creatures || [], ...(e.waves || []).map(w => w.creatures || [])).flatMap(cr => { const m = E.lookupMonster(cr.ref); return m ? Array(cr.count || 1).fill(m.cr) : []; });
    if (!pcs.length || !crs.length || !R.encounterDifficulty) return null;
    return R.encounterDifficulty(pcs.map(p => p.level || 1), crs).rating;
  }
  // ------------------------------------------------------------------
  // Scene packs: a module seen as a box of ready-made fights and sites (dungeons, caves, villages), not a script.
  //   scenePack(pack) -> { sites: [{ key, title, scenes, encounters, boss }], encounters: [{ id, title, creatures, difficulty, scene, site, page, def }] }
  // A site is the module's scenes that share a location (or, without one, a chapter), when there are at least two.
  // packEncounter / packScene copy what play needs and leave the script behind (when, effects, defeat rules, flags);
  // a monster from the module's own bestiary keeps its module prefix (skt:xolkin), so it is found whatever module runs.
  // ------------------------------------------------------------------
  const human = k => String(k).replace(/^.*[:.]/, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, ch => ch.toUpperCase());
  const packCache = new WeakMap();   // a registered pack does not change: its scene pack is worked out once (read-only)
  function scenePack(p) {
    if (packCache.has(p)) return packCache.get(p);
    const groups = {}, order = [];
    (p.scenes || []).forEach(sc => { const key = sc.location || sc.chapter || 'places'; if (!groups[key]) { groups[key] = []; order.push(key); } groups[key].push(sc); });
    const chapterTitle = id => ((p.chapters || []).find(ch => ch.id === id) || {}).title;
    const locTitle = id => ((p.locations || []).find(l => l.id === id) || {}).name;
    const isBoss = sc => (sc.tags || []).some(t => /^(boss|final|climax)$/i.test(t)) || !!sc.boss;
    const siteOf = {};
    const sites = order.filter(k => groups[k].length >= 2).map(k => {
      const scenes = groups[k]; scenes.forEach(sc => { siteOf[sc.id] = k; });
      const title = locTitle(k) || (chapterTitle(k) ? `${chapterTitle(k)}: other places` : human(k));
      // the boss area (kept for last by the Dungeon Oracle): the one the module tags, else the area with the strongest foes
      let boss = scenes.filter(isBoss).map(sc => sc.id);
      if (!boss.length) boss = scenes.filter(sc => /\bboss\b/i.test(`${sc.title || ''} ${(sc.encounters || []).map(e => e.title || '').join(' ')}`)).map(sc => sc.id).slice(0, 1);
      if (!boss.length && scenes.length >= 3) {
        const xp = sc => (sc.encounters || []).reduce((n, e) => n + (e.creatures || []).reduce((m, x) => m + ((E.lookupMonster(packRef(p, x.ref)) || {}).xp || 0) * (x.count || 1), 0), 0);
        const top = scenes.reduce((a, b) => (xp(b) > xp(a) ? b : a));
        if (xp(top) > 0) boss = [top.id];
      }
      return { key: k, title, scenes, encounters: scenes.reduce((n, sc) => n + (sc.encounters || []).length, 0), boss };
    });
    const encounters = (p.scenes || []).flatMap(sc => (sc.encounters || []).filter(e => (e.creatures || []).length || (e.waves || []).length).map(e => ({
      id: e.id, title: e.title || e.id, difficulty: e.difficulty || null, scene: sc.title || sc.id, site: siteOf[sc.id] || null, page: (e.ref && e.ref.page) || (sc.ref && sc.ref.page) || null,
      creatures: (e.creatures || []).map(cr => ({ ref: packRef(p, cr.ref), count: cr.count || 1, name: cr.name || null })), def: e })));
    const out = { id: p.id, title: p.title || p.id, sites, encounters };
    packCache.set(p, out);
    return out;
  }
  function packRef(p, ref) { const r = String(ref || ''); return !r.includes(':') && (p.bestiary || []).some(b => b.id === r) ? `${p.id}:${r}` : r; }
  const pick = (o, keys) => { const out = {}; keys.forEach(k => { if (o && o[k] !== undefined) out[k] = JSON.parse(JSON.stringify(o[k])); }); return out; };
  function packEncounter(p, e, idPrefix) {
    const crs = list => (list || []).map(cr => Object.assign(pick(cr, ['count', 'name', 'side', 'hp', 'fearless', 'notes', 'conditions', 'intention', 'npc']), { ref: packRef(p, cr.ref) }));
    return Object.assign(pick(e, ['title', 'difficulty', 'hp', 'surprise', 'note', 'notes', 'tactics', 'fearless', 'lair']),
      { id: idPrefix ? `${idPrefix}${e.id}` : undefined, title: e.title || e.id, creatures: crs(e.creatures), packRef: `${p.id}:${e.id}` },
      (e.waves || []).length ? { waves: e.waves.map(w => Object.assign(pick(w, ['round', 'note']), { creatures: crs(w.creatures) })) } : {});
  }
  function packScene(p, sc, chap, boss) {
    const pre = `pack.${p.id}.`;
    const itemName = id => (E.ITEMS || {})[id] ? id : (((p.items || []).find(i => i.id === id) || {}).name || id);
    const out = Object.assign(pick(sc, ['title', 'summary', 'ref', 'dmNotes', 'environment', 'tags', 'features', 'boss', 'type', 'factions', 'npcs']), {
      id: pre + sc.id, chapter: chap, generated: true, fromPack: `${p.id}:${sc.id}`, exits: [],
      encounters: (sc.encounters || []).filter(e => (e.creatures || []).length || (e.waves || []).length).map(e => packEncounter(p, e, pre)),
      checks: (sc.checks || []).filter(k => k.dc && (k.skill || k.ability || k.save)).map(k => Object.assign(pick(k, ['label', 'skill', 'ability', 'save', 'dc', 'group', 'minutes']), { id: pre + k.id, label: k.label || k.id })),
      treasure: (sc.treasure || []).map(t => (t && typeof t === 'object' ? Object.assign(pick(t, ['text', 'gold']), (t.items || []).length ? { items: t.items.map(itemName) } : {}) : t))
    });
    // what a check's success used to hand out (a locked chest's contents) is a treasure line, taken once the check succeeds
    out.checks.forEach(k => {
      const fx = ((sc.checks || []).find(x => pre + x.id === k.id) || {}).onSuccess || {};
      if (!fx.gold && !(fx.giveItems || []).length) return;
      out.treasure.push(Object.assign({ text: `${fx.note || k.label} (after: ${k.label})`, after: k.id }, fx.gold ? { gold: fx.gold } : {}, (fx.giveItems || []).length ? { items: fx.giveItems.map(itemName) } : {}));
    });
    if (!out.title) out.title = human(sc.id);
    if (boss) out.boss = true;
    return out;
  }

  // ------------------------------------------------------------------
  // Old saves: a campaign that played a module scene by scene becomes Free play when it loads.
  // Kept: the party, the journal, the ⭐ milestones (the chapter milestones it reached are added to them), the purse and
  // items, the places made in play and the scene pack sites, the fights' results, and the place the party is in (copied
  // as a place of its own, without its exits or script, so its fights, checks and treasure keep their results).
  // The script's own state (flags, quests, clues, choices, chapters, timers, defeat rules) and the action history it
  // was replayed from go into campaign.legacy, in the save but no longer read.
  // ------------------------------------------------------------------
  const LEGACY = ['chapter', 'quests', 'clues', 'choices', 'milestones', 'chaptersDone', 'timers', 'triggered', 'archive', 'pendingTidy', 'moduleDone', 'defeats', 'captured', 'gearTaken', 'leveling', 'prevScene', 'retries', 'version'];
  function toFreePlay(st) {
    const c = st && st.campaign; if (!c || !c.module || c.module === 'sandbox') return false;
    const p = E.MODULES[c.module], free = E.MODULES.sandbox;
    c.extraScenes = c.extraScenes || []; c.journal = c.journal || []; c.milestoneLog = c.milestoneLog || [];
    c.visited = c.visited || {}; c.encounters = c.encounters || {}; c.checks = c.checks || {}; c.npcs = c.npcs || {};
    const here = p && c.scene ? ixFor(p, c).scenes[c.scene] : null;
    const legacy = { module: c.module, title: (p && p.title) || c.module, scene: c.scene || null, sceneTitle: (here && here.title) || null, flags: st.flags || {}, history: st.history || [] };
    LEGACY.forEach(k => { if (c[k] !== undefined) { legacy[k] = c[k]; delete c[k]; } });
    // the place the party is in, when it was the module's (a place made in play is in extraScenes already)
    let scene = 'start';
    if (here && c.extraScenes.some(x => x.id === here.id)) scene = here.id;
    else if (here) {
      const pre = `pack.${p.id}.`, own = x => Object.assign(x, { id: x.id.slice(pre.length) });   // its fights and checks keep their ids (and so their results)
      const sc = Object.assign(packScene(p, here, null, false), { id: here.id, converted: true });
      delete sc.chapter; delete sc.fromPack;
      sc.encounters.forEach(own); sc.checks.forEach(own);
      // a check's loot: the script already handed it out when the check succeeded
      sc.treasure.forEach((t, i) => { if (!t || !t.after) return; t.after = t.after.slice(pre.length); if (c.checks[t.after] === 'success') { c.looted = c.looted || {}; c.looted[`${sc.id}#${i}`] = true; } });
      c.extraScenes.unshift(sc); scene = sc.id;
    }
    const known = new Set([free.start].concat(c.extraScenes.map(x => x.id)));
    Object.values(c.packSites || {}).forEach(x => { if (x.from && !known.has(x.from)) x.from = null; });   // 🚪 Leave led back to a module scene
    // the chapter milestones it reached go to the ⭐ list (with the day the journal says they were reached)
    const reached = (legacy.milestones || []).map(key => {
      const [ch, i] = String(key).split('#'); const m = (((p && p.chapters) || []).find(x => x.id === ch) || { milestones: [] }).milestones[+i] || {};
      const text = m.text || key; const j = c.journal.find(e => e.kind === 'milestone' && String(e.text).includes(text));
      return { id: `ch.${key}`, text, day: j ? j.day : null, hour: j ? j.hour : null, level: m.level || c.level || 1, levelUp: !!m.level || !!m.step, from: 'chapter' };
    });
    c.milestoneLog = reached.concat(c.milestoneLog);
    Object.assign(c, { module: free.id, version: free.version || null, chapter: null, scene, extraRev: (c.extraRev || 0) + 1, convertedFrom: legacy.module, legacy });
    // the script's flags and the history that replayed it stay in legacy: undo after a reload cannot rebuild a script that is gone
    st.flags = {}; st.historyTrimmed = (st.historyTrimmed || 0) + legacy.history.length; st.history = [];
    c.journal.push({ day: 1 + Math.floor((c.hours || 0) / 24), hour: Math.floor((c.hours || 0) % 24), scene, kind: 'story', text: `Now Free play: ${legacy.title} is no longer played as a scripted campaign. The party, the journal, the milestones and ${here ? `the place you are in (${here.title})` : 'the places made in play'} are kept; its modules are scene packs now.` });
    return true;
  }

  function systemsContext(st) {
    const out = {}; const home = st.campaign || st;
    Object.values(E.CAMPAIGN_SYSTEMS).forEach(sys => { if (sys.context) { try { out[sys.id] = sys.context({ state: st, campaign: st.campaign || null, data: ((home.solo || {})[sys.id]) || {} }); } catch (e) { out[sys.id] = { error: e.message }; } } });
    return out;
  }
  function context(game) {
    const st = game.view ? game.view() : game.getState();
    const c = st.campaign; if (!c) return { campaign: null, journal: (st.journal || []).slice(-10), systems: systemsContext(st) };
    const p = E.MODULES[c.module]; if (!p) return { campaign: c.module, error: 'module not loaded' };
    const X = ixFor(p, c); const s = X.scenes[c.scene];
    // an exit to a place that is gone (a link from a converted save) is left out
    const exits = allExits(s, c).filter(x => X.scenes[x.to]).map(x => ({ scene: x.to, title: x.label || X.scenes[x.to].title, open: true, why: null, visited: !!c.visited[x.to], hours: x.hours || 0 }));
    return {
      module: p.title, level: c.level,
      day: 1 + Math.floor((c.hours || 0) / 24), hour: Math.floor((c.hours || 0) % 24),
      scene: { id: s.id, title: s.title, page: s.ref && s.ref.page, summary: s.summary, dmNotes: s.dmNotes || null, features: s.features || null, environment: s.environment || null, tags: s.tags || [], generated: !!s.generated },
      exits,
      encounters: (s.encounters || []).map(e => ({ id: e.id, title: e.title, status: c.encounters[e.id] || 'ready', creatures: (e.creatures || []).map(cr => `${cr.count || 1}× ${cr.name || (E.lookupMonster(cr.ref) || {}).name || cr.ref}`).join(', '), difficulty: e.difficulty || null, rating: rate(e, st), avoidable: !!e.avoidable, note: e.note || null })),
      checks: (s.checks || []).map(k => ({ id: k.id, label: k.label, skill: k.skill || null, ability: k.ability || k.save || null, dc: k.dc, result: c.checks[k.id] || null, available: true })),
      prisoners: (c.prisoners || []).filter(x => st.creatures[x.id]).map(x => ({ id: x.id, name: x.name })),
      away: Object.values(st.creatures).filter(x => x.kind === 'pc' && x.away).map(x => x.name),
      // a treasure with gold or items can be taken once (takeTreasure): index and taken say where it stands
      treasure: (s.treasure || []).map((t, i) => (t && typeof t === 'object' && (t.gold || (t.items || []).length) ? Object.assign({}, t, { index: i, takeable: true, taken: !!(c.looted || {})[`${s.id}#${i}`], available: !t.after || c.checks[t.after] === 'success' }) : t)),
      npcs: (s.npcs || []).map(id => Object.assign({ id }, X.npcs[id] || {}, { attitude: (c.npcs[id] || {}).attitude || (X.npcs[id] || {}).attitude || 'indifferent' })),
      milestoneLog: (c.milestoneLog || []).slice(),
      packSites: Object.entries(c.packSites || {}).map(([chapter, x]) => ({ chapter, module: x.module, site: x.site, title: x.title, from: x.from, areas: x.scenes.map(id => ({ id, title: (X.scenes[id] || {}).title || id, visited: !!c.visited[id] })) })),
      journal: (c.journal || []).slice(-10),
      systems: systemsContext(st),
      recap: (st.log || []).slice(-12).map(e => e.text)
    };
  }

  // A built-in, empty campaign for free play: start anywhere, add places with addScene
  // (or let the solo systems generate them).
  registerModule({
    id: 'sandbox', title: 'Free play (no module)', version: '1', start: 'start', levels: [1, 20],
    chapters: [], npcs: [], tables: [], bestiary: [],
    scenes: [{ id: 'start', title: 'Where the story begins', summary: 'An open start. Describe where you are, or ask the oracle, and add places as you find them.', tags: ['start'] }]
  });

  Object.assign(E, { registerModule, validateModule, moduleContext: context, registerCampaignSystem, scenePack, toFreePlay });
})(typeof window !== 'undefined' ? window : globalThis);
