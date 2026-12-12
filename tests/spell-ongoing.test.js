// Damage that comes later or again (js/spellrules.js batch 7, js/spellcast.js, engine/core.js, js/state.js):
// Faithful Hound, Conjure Animals and Phantasmal Force deal nothing when cast; the hound's bite, the pack and the phantasm on
// later turns; Searing Smite's burning, Heat Metal's Bonus Action, Tsunami's and Storm of Vengeance's later rounds; Prismatic
// Spray's Indigo and Violet rays; an old save's stale damage text; the engine's Weird repeat and Ice Knife burst on neighbours.
//   node tests/spell-ongoing.test.js [path to SoloPlay]
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x) => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && !c ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

// ---------------- the data and the engine ----------------
const ctx = {}; vm.createContext(ctx); ctx.globalThis = ctx;
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', 'spells.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), ctx, { filename: f }));
const E = ctx.SRDEngine, SP = E.SPELLS;
ok(!SP['faithful-hound'].damage && !SP['conjure-animals'].damage && !SP['phantasmal-force'].damage, 'data: Faithful Hound, Conjure Animals and Phantasmal Force deal no damage when cast');
const wiz = { name: 'Ilsa', level: 17, spellAbility: 'int', stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: { int: true, wis: true }, skills: {},
  spellSlots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => [l, { max: 9, used: 0 }])) };
const game = (seed, hp, who) => { const g = E.createGame({ seed }); g.dispatch({ type: 'addCharacter', character: who || wiz }); g.dispatch({ type: 'spawn', monster: 'ogre', count: 3 });
  ['ogre-1', 'ogre-2', 'ogre-3'].forEach(id => g.dispatch({ type: 'updateCreature', id, patch: { hp, maxHp: hp }, quiet: true })); return g; };
const toPc = g => { g.dispatch({ type: 'startCombat' }); let k = 0; while (g.current().id !== 'pc-1' && k++ < 8) g.dispatch({ type: 'nextTurn' }); };
const cast = (g, spell, targets, more) => g.dispatch(Object.assign({ type: 'cast', actor: 'pc-1', spell, targets }, more || {}));
const hp = (g, id) => g.getCreature(id).hp;
['Faithful Hound', 'Conjure Animals', 'Phantasmal Force'].forEach(sp => { const g = game('x' + sp, 300); const r = cast(g, sp, ['ogre-1']); ok(r.ok && hp(g, 'ogre-1') === 300, `engine: ${sp} hurts nobody when cast`, r.error || hp(g, 'ogre-1')); });
// Weird: 5d10 on each failed save at the end of the target's turns, the spell ends on it on a success
{ let rep = 0, dmg = 0, ended = 0;
  for (let s = 0; s < 16; s++) {
    const g = game('w' + s, 900, s % 2 ? Object.assign({}, wiz, { stats: Object.assign({}, wiz.stats, { int: 10 }) }) : wiz); toPc(g); const r = cast(g, 'Weird', ['ogre-1']); if (!r.events.some(e => e.type === 'save' && !e.success)) continue;
    let ev = []; for (let k = 0; k < 16; k++) ev = ev.concat(g.dispatch({ type: 'nextTurn' }).events || []);
    const saves = ev.filter(e => e.type === 'save' && /vs Weird/.test(e.text)); rep += saves.length;
    dmg += ev.filter(e => /Weird on Ogre 1: 5d10/.test(e.text || '')).length;
    if (saves.some(e => e.success)) { ended++; ok(!(g.getCreature('ogre-1').effects || []).some(e => e.repeatSave) && !g.getCreature('ogre-1').conditions.frightened, 'engine: a successful save ends Weird on it'); }
  }
  ok(rep > 0 && dmg > 0 && dmg < rep && ended > 0, `engine: Weird repeats the save at the end of its turns, 5d10 on a failure (${rep} saves, ${dmg} hits, ${ended} ended)`, { rep, dmg }); }
{ const g = game('wc', 900); toPc(g); cast(g, 'Weird', ['ogre-1', 'ogre-2']); g.dispatch({ type: 'endConcentration', actor: 'pc-1' });
  ok(!['ogre-1', 'ogre-2'].some(id => (g.getCreature(id).effects || []).some(e => e.repeatSave)), 'engine: Weird\'s repeated saves end with the Concentration'); }
// Ice Knife: the creatures named in near save against the burst too
{ const g = game('ik', 300); const r = cast(g, 'Ice Knife', ['ogre-1'], { near: ['ogre-2'] }); const sv = r.events.filter(e => e.type === 'save' && /burst/.test(e.text));
  ok(r.ok && sv.length === 2 && sv.some(e => e.actor === 'ogre-2'), 'engine: Ice Knife\'s burst: the target and the creature within 5 feet save', r.error || r.events.map(e => e.text).join(' | '));
  const r2 = cast(game('ik2', 300), 'Ice Knife', ['ogre-1']); ok(r2.events.filter(e => e.type === 'save' && /burst/.test(e.text)).length === 1 && r2.events.some(e => /name them in near/.test(e.text || '')), 'engine: without near only the target saves (a note says how)'); }
// Prismatic Spray: Indigo's three saves, Violet's plane shift
{ let indigo = 0, violet = 0;
  for (let s = 0; s < 40 && (!indigo || !violet); s++) {
    const g = game('ps' + s, 2000); toPc(g); const r = cast(g, 'Prismatic Spray', ['ogre-1', 'ogre-2', 'ogre-3']);
    const ray = id => r.events.filter(e => /🌈/.test(e.text) && e.target === id && !/no effect/.test(e.text)).map(e => e.text).join(' ');
    let ev = []; for (let k = 0; k < 24; k++) { const x = g.dispatch({ type: 'nextTurn' }); if (!x.ok) break; ev = ev.concat(x.events || []); }
    ['ogre-1', 'ogre-2', 'ogre-3'].forEach(id => {
      const c = g.getCreature(id), t = ray(id);
      if (/Indigo/.test(t) && !/Violet/.test(t)) { const sv = ev.filter(e => e.type === 'save' && e.actor === id && /Indigo/.test(e.text)); indigo++;
        ok(sv.length >= 3 && !c.conditions.restrained && (c.conditions.petrified ? sv.filter(e => !e.success).length === 3 : sv.filter(e => e.success).length === 3), 'engine: Indigo: three successes free it, three failures petrify it', sv.map(e => e.success)); }
      if (/Violet/.test(t) && !/Indigo/.test(t) && c.conditions.blinded === undefined) { violet++; const sv = ev.find(e => e.type === 'save' && e.actor === id && /Violet/.test(e.text));
        ok(sv && (sv.success ? !c.gone : c.gone === 'fled'), 'engine: Violet: a WIS save at the start of the caster\'s next turn; a failure sends it away', sv && sv.text); }
    });
  }
  ok(indigo && violet, 'engine: Indigo and Violet rays were rolled', { indigo, violet }); }

// ---------------- the sheet ----------------
(async () => {
  const puppeteer = require('puppeteer-core'), settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], headless: 'new' });
  const errs = []; const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Ilsa', level: '17', appliedLevel: 17, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '90', maxHp: '90', ac: '15', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 7000; TT.ids = {};
    ['Faithful Hound', 'Conjure Animals', 'Phantasmal Force', 'Searing Smite', 'Heat Metal', 'Tsunami', 'Storm of Vengeance', 'Prismatic Spray'].forEach(nm => { S.spells.push({ id: ++id, name: nm, level: String(SRDEngine.findSpell(nm).level), prepared: true, slug: SRDEngine.spellSlug(nm) }); TT.ids[nm] = id; });
    TT.reslots = () => { for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 9, used: 0 }; };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fight = (hp, k = 2) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = [];
      for (let j = 0; j < k; j++) { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp; e.fearless = true; e.dist = 30; }
      startCombat(); clearTimeout(autoTimer); TT.toMe(); TT.reslots(); TT.fresh(); return S.enemies; };
    TT.toMe = () => { for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.round = () => { nextTurn(); clearTimeout(autoTimer); TT.toMe(); TT.fresh(); };      // around to the caster's next turn
    TT.fresh = () => { if (window.Battle && Battle.turn) Object.assign(Battle.turn(), { action: false, bonus: false, slotSpell: false }); TT.reslots(); };
    TT.extra = name => (window.FX && FX.extraActions ? FX.extraActions() : []).find(x => x.name === name);
  });
  const run = (f, ...a) => ev(f, ...a);
  // Faithful Hound: no damage when cast, a bite at the start of your next turn
  let r = await run(() => { const [o] = TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Faithful Hound'], { targets: [o.id] }); const mid = o.hp, l1 = TT.log(m); TT.rig(0.01); TT.round(); TT.rig(null); return { mid, end: o.hp, l1, l2: TT.log(m) }; });
  ok(r.mid === 300 && /watchdog/.test(r.l1), 'sheet: Faithful Hound hurts nobody when cast', r);
  ok(r.end < 300 && /Faithful Hound\*?\*? bites Ogre/.test(r.l2.replace(/\*/g, '')), 'sheet: the hound bites at the start of your next turn (DEX save or 4d8 Force)', r.l2.slice(-400));
  r = await run(() => { const [o, o2] = TT.fight(300); castSpell(TT.ids['Faithful Hound'], { targets: [o.id] }); TT.fresh(); S.targetId = o2.id; const x = TT.extra('Move the Faithful Hound'); if (x) x.run(); TT.rig(0.01); TT.round(); TT.rig(null); return { btn: !!x, a: o.hp, b: o2.hp }; });
  ok(r.btn && r.a === 300 && r.b < 300, 'sheet: a Magic action moves the hound to your target', r);
  // Conjure Animals: nothing when cast; the pack's save at the end of the foe's turn and when it moves next to one
  r = await run(() => { const [o, o2] = TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Conjure Animals'], { targets: [o.id] }); const mid = o.hp; TT.rig(0.01); TT.round(); TT.rig(null);
    const afterTurn = o.hp; S.targetId = o2.id; const x = TT.extra('Pack: move next to target'); TT.rig(0.01); if (x) x.run(); const first = o2.hp; if (x) x.run(); TT.rig(null); return { mid, afterTurn, btn: !!x, first, second: o2.hp, log: TT.log(m) }; });
  ok(r.mid === 300 && r.afterTurn < 300, 'sheet: Conjure Animals deals nothing when cast, then 3d10 when a foe ends its turn by the pack', r);
  ok(r.btn && r.first < 300 && r.second === r.first && /already made its save/.test(r.log), 'sheet: the pack moving next to a foe asks its save, once a turn', r);
  // Phantasmal Force: INT save, no damage when cast, 2d8 at the start of your later turns
  r = await run(() => { const [o] = TT.fight(300); TT.rig(0.01); const m = TT.mark(); castSpell(TT.ids['Phantasmal Force'], { targets: [o.id] }); TT.rig(null); const mid = o.hp; TT.round(); return { mid, end: o.hp, log: TT.log(m) }; });
  ok(r.mid === 300 && r.end < 300 && r.end >= 284 && /Phantasmal Force hurts Ogre/.test(r.log.replace(/\*/g, '')), 'sheet: Phantasmal Force: no damage when cast, 2d8 Psychic on your next turn', r);
  // Searing Smite: 1d6 on the hit; at the start of each of its turns 1d6 then a CON save that ends it
  r = await run(() => { const [o] = TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Searing Smite'], { targets: [o.id] }); const mid = o.hp, l1 = TT.log(m); TT.rig(0.01);
    for (let k = 0; k < 2; k++) TT.round(); TT.rig(0.99); TT.round(); TT.rig(null); const end = o.hp; TT.round(); return { mid, end, last: o.hp, l1, log: TT.log(m), held: (o.spellHolds || []).length }; });
  ok(r.mid < 300 && r.mid >= 294 && !/🎯/.test(r.l1), 'sheet: Searing Smite deals 1d6 Fire with the hit, no save then', r.l1);
  ok((r.log.match(/Searing Smite burns Ogre/g) || []).length === 3 && /flames on Ogre go out/.test(r.log) && r.last === r.end && !r.held, 'sheet: it burns at the start of each of its turns until a CON save succeeds', r.log.slice(-600));
  // Heat Metal: the Bonus Action on later turns
  r = await run(() => { const [o] = TT.fight(300); castSpell(TT.ids['Heat Metal'], { targets: [o.id] }); TT.fresh(); const now = !!TT.extra('Heat Metal again'); const mid = o.hp; TT.round();
    const x = TT.extra('Heat Metal again'); if (x) Battle.extra(x.id); return { now, later: !!x, mid, end: o.hp, bonus: Battle.turn().bonus }; });
  ok(!r.now && r.later && r.end < r.mid && r.bonus, 'sheet: Heat Metal: a Bonus Action on your later turns deals the damage again', r);
  // Tsunami: 6d10 when it appears, then 5d10, 4d10... on a failed STR save; the spell ends when the wave is spent
  r = await run(() => { const es = TT.fight(900); endCombat(); const m = TT.mark(); castSpell(TT.ids['Tsunami'], { targets: es.map(e => e.id) }); clearTimeout(autoTimer); TT.toMe(); TT.fresh();      /* 1 minute to cast: before the fight, which it opens (a surprise strike) */ TT.rig(0.01); for (let k = 0; k < 6; k++) TT.round(); TT.rig(null); return { log: TT.log(m), conc: S.concentration && S.concentration.spell }; });
  ok(['5d10', '4d10', '3d10', '2d10', '1d10'].every(d => r.log.includes(`(${d} Bludgeoning`)) && r.conc !== 'Tsunami', 'sheet: Tsunami\'s wave hits again each round, 1d10 less, then ends', r);
  // Storm of Vengeance: acid rain, lightning, hail, freezing rain
  r = await run(() => { const es = TT.fight(900); TT.rig(0.01); castSpell(TT.ids['Storm of Vengeance'], { targets: es.map(e => e.id) }); TT.rig(null); const m = TT.mark(); const hp0 = es.map(e => e.hp); for (let k = 0; k < 4; k++) TT.round(); return { log: TT.log(m), hp0, hp: es.map(e => e.hp), deaf: es.every(e => e.conditions.deafened) }; });
  ok(r.deaf && ['acid rain', 'lightning bolts', 'hailstones', 'freezing rain'].every(w => r.log.includes(w)) && r.hp.every((h, k) => h < r.hp0[k]), 'sheet: Storm of Vengeance\'s later turns: acid, lightning, hail, freezing rain', r);
  // Prismatic Spray: Indigo and Violet
  r = await run(() => { const out = { indigo: null, violet: null };
    for (let s = 0; s < 40 && (!out.indigo || !out.violet); s++) {
      const es = TT.fight(3000, 3), m = TT.mark(); castSpell(TT.ids['Prismatic Spray'], { targets: es.map(e => e.id) });
      const hit = es.filter(e => e.prism); if (!hit.length) continue;
      for (let k = 0; k < 6; k++) TT.round();
      hit.forEach(e => { if (e.prism.indigo === undefined && !out.indigo && /Indigo ray \(Restrained\)/.test(TT.log(m)) && !(e.conditions || {}).restrained && S.enemies.includes(e)) out.indigo = { petrified: !!e.conditions.petrified, log: TT.log(m).split('\n').filter(l => /Indigo|Petrified|three/.test(l)).join(' | ') };
        if (!out.violet && !S.enemies.includes(e)) out.violet = TT.log(m).split('\n').filter(l => /Violet|plane/.test(l)).join(' | '); });
    }
    return out; });
  ok(r.indigo && (r.indigo.petrified ? /Petrified/.test(r.indigo.log) : /three successes/.test(r.indigo.log)), 'sheet: Indigo: three successes free it or three failures petrify it', r);
  ok(r.violet && /another plane/.test(r.violet), 'sheet: Violet: a failed WIS save at the start of your next turn sends it away', r);
  // old saves: the stale damage text is refreshed on load, a hand-edited one is kept
  r = await run(() => { const d = JSON.parse(JSON.stringify(gatherCharData()));
    d.spells = [{ id: 1, name: 'Acid Arrow', level: '2', damage: '4d4 Acid + 2d4 Acid' }, { id: 2, name: 'Dimension Door', level: '4', damage: '4d6 Force' }, { id: 3, name: 'Faithful Hound', level: '4', damage: '4d8 Force' },
      { id: 4, name: 'Tsunami', level: '8', damage: '8d10 Bludgeoning' }, { id: 5, name: 'Fireball', level: '3', damage: '8d6 Fire' }, { id: 6, name: 'My Spell', level: '1', damage: '4d6 Force' }];
    applyCharData(d); return S.spells.map(s => s.damage); });
  ok(JSON.stringify(r) === JSON.stringify(['4d4 Acid', '', '', '8d10 Bludgeoning', '8d6 Fire', '4d6 Force']), 'sheet: an old save\'s stale damage text is refreshed on load; the player\'s own edits stay', r);
  ok(!errs.length, 'no page errors', errs.join('\n'));
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL TEST CRASHED', e); process.exit(1); });
