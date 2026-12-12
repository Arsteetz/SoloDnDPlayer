// Eyebite read from a scroll: its first save and the later Magic action use the scroll's save DC, not the reader's
// (js/spellrules.js). Concentration starts with the cast even when every target saves: Hold Person, Hold Monster, Sleep,
// Crown of Madness and Bestow Curse used to skip it (js/spellcast.js), and it is still there after a reload.
//   node tests/eyebite-conc.test.js [path to SoloPlay]
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x) => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && !c ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
(async () => {
  const puppeteer = require('puppeteer-core'), settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], headless: 'new' });
  const errs = []; const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const run = (f, ...a) => p.evaluate(f, ...a);
  const NAMES = ['Hold Person', 'Hold Monster', 'Sleep', 'Crown of Madness', 'Bestow Curse'];
  const have = await run(async NAMES => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Ilsa', level: '17', appliedLevel: 17, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '90', maxHp: '90', ac: '15', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 7000; TT.ids = {};
    ['Eyebite', 'Bless', ...NAMES].forEach(nm => { const d = SRDEngine.SPELLS[SRDEngine.spellSlug(nm)]; if (!d) return; S.spells.push({ id: ++id, name: nm, level: String(d.level), prepared: true, slug: SRDEngine.spellSlug(nm) }); TT.ids[nm] = id; });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };      // 0.01: a 1 on the d20, 0.99: a 20
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { Object.assign(Battle.turn(), { action: false, bonus: false, slotSpell: false }); for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 9, used: 0 }; };
    TT.fight = (count, name) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = [];
      for (let k = 0; k < count; k++) { $('newEnemyName').value = name || 'Bandit'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.maxHp = 500; e.hp = 500; e.dist = 30; }
      startCombat(); clearTimeout(autoTimer); for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); } TT.fresh(); return S.enemies; };
    return Object.keys(TT.ids);
  }, NAMES);
  ok(['Eyebite', ...NAMES].every(x => have.includes(x)), 'the spells under test are in the app', have);

  // Eyebite from a scroll (level 6: save DC 17) while the reader's own save DC is 19. A 20 on each save: no effect window.
  let r = await run(async () => { const [o, o2] = TT.fight(2); S.targetId = o.id; S.inventory = [{ id: 901, name: 'Spell Scroll: Eyebite', qty: 1 }]; const own = spellDC(), wait = ms => new Promise(res => setTimeout(res, ms));
    TT.rig(0.99); const m = TT.mark(); Battle.extra('fx:Scroll 901'); await wait(50); const a = Battle.armed; if (a) { castSpell(a.id, { targets: [o.id] }); Battle.disarm(); } await wait(50); TT.fresh();
    const kept = (S.concentration || {}).dc, first = TT.log(m), m2 = TT.mark();
    S.targetId = o2.id; Battle.extra('fx:Eyebite'); await wait(50); const later = TT.log(m2), saved = (S.concentration || {}).eyeSaved || []; Spells.endConcentration('test'); TT.fresh();
    // the reader's own slot afterwards: the own save DC, as before
    const m3 = TT.mark(); castSpell(TT.ids.Eyebite, { targets: [o.id], slot: 6 }); await wait(50); TT.fresh(); const own2 = (S.concentration || {}).dc;
    S.targetId = o2.id; Battle.extra('fx:Eyebite'); await wait(50); const mine = TT.log(m3); Spells.endConcentration('test'); TT.rig(null); return { own, kept, first, later, saved: saved.length, own2, mine, back: spellDC() }; });
  ok(r.own === 19 && r.kept === 17 && /from a scroll, level 6/.test(r.first), 'Eyebite read from a scroll: the scroll\'s save DC (17) stays with the Concentration', r);
  ok(/vs DC 17/.test(r.first) && !/vs DC 19/.test(r.first), 'its first save is rolled against the scroll\'s DC, not the reader\'s 19', r.first);
  ok(/vs DC 17/.test(r.later) && !/vs DC 19/.test(r.later) && r.saved === 2, 'the later Magic action at another creature uses the scroll\'s DC too', r.later);
  ok(r.own2 === undefined && (r.mine.match(/vs DC 19/g) || []).length === 2 && !/vs DC 17/.test(r.mine) && r.back === 19, 'cast with the reader\'s own slot both saves use the own DC, as before', r);

  // every target saves: Concentration starts all the same
  r = await run(async NAMES => { const out = {}, wait = ms => new Promise(res => setTimeout(res, ms));
    for (const nm of NAMES) { const [e] = TT.fight(1); TT.rig(0.99); const m = TT.mark(); castSpell(TT.ids[nm], { targets: [e.id] }); TT.rig(null); await wait(30);
      out[nm] = { conc: (S.concentration || {}).spell, log: TT.log(m), cond: Object.keys(e.conditions || {}).filter(k => e.conditions[k]).join(), modal: $('modalOverlay').style.display === 'flex' }; }
    return out; }, NAMES);
  NAMES.forEach(nm => ok(r[nm].conc === nm && r[nm].log.includes(`Concentrating on ${nm}`) && !/no Concentration needed/.test(r[nm].log) && !r[nm].cond && !r[nm].modal, `${nm} with every target saving starts Concentration (and holds nobody)`, r[nm]));

  // it survives a save and reload, another Concentration spell replaces it, and one held creature shaking it off still ends it
  r = await run(async () => { const wait = ms => new Promise(res => setTimeout(res, ms)), [e] = TT.fight(1);
    TT.rig(0.99); castSpell(TT.ids['Hold Person'], { targets: [e.id] }); TT.rig(null); const d = JSON.parse(JSON.stringify(gatherCharData()));
    applyCharData(d); await wait(50); const after = (S.concentration || {}).spell;
    TT.fresh(); const m = TT.mark(); castSpell(TT.ids.Bless, { targets: [P.activeId] }); const swap = (S.concentration || {}).spell, log = TT.log(m); Spells.endConcentration('test'); TT.fresh();
    const f = S.enemies[0]; TT.rig(0.01); castSpell(TT.ids['Hold Person'], { targets: [f.id] }); const held = !!(f.conditions || {}).paralyzed && !!S.concentration, dbg = TT.log(m);
    TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await wait(30); const freed = !S.concentration && !(f.conditions || {}).paralyzed;
    // a save from before December 2026 (no held marker) with nobody held still ends on load, as before
    const old = JSON.parse(JSON.stringify(d)); delete old.concentration.held; applyCharData(old); await wait(50);
    return { kept: (d.concentration || {}).spell, after, swap, log, held, freed, dbg, oldEnds: !S.concentration }; });
  ok(r.kept === 'Hold Person' && r.after === 'Hold Person', 'the Concentration is saved and is still there after a reload', r);
  ok(r.swap === 'Bless' && /Hold Person ends \(casting Bless\)/.test(r.log), 'casting another Concentration spell replaces it', r);
  ok(r.held && r.freed, 'a Hold Person that held someone still ends when it is shaken off', r);
  ok(r.oldEnds, 'an older save\'s Hold Person with nobody held still ends on load, as before', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`); await b.close(); process.exit(fails ? 1 : 0);
})();
