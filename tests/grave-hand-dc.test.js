// Grave Grasp's extra target per slot level (js/spellcast.js, the Magus, Thaumaturge and Zephyr packs) and Arcane Hand's Bonus
// Action buttons after a cast from a scroll: they use the scroll's save DC, as the cast did (js/spellcast.js, js/spellrules.js).
//   node tests/grave-hand-dc.test.js [path to SoloPlay]
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x) => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && !c ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
(async () => {
  const puppeteer = require('puppeteer-core'), settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], headless: 'new' });
  const errs = []; const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const run = (f, ...a) => p.evaluate(f, ...a);
  await run(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Ilsa', level: '17', appliedLevel: 17, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '90', maxHp: '90', ac: '15', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 7000; TT.ids = {};
    ['Grave Grasp', 'Arcane Hand', 'Fire Bolt', 'Scorching Ray'].forEach(nm => { const d = SRDEngine.SPELLS[SRDEngine.spellSlug(nm)]; if (!d) return; S.spells.push({ id: ++id, name: nm, level: String(d.level), prepared: true, slug: SRDEngine.spellSlug(nm) }); TT.ids[nm] = id; });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };      // 0.01: a 1 on the d20, 0.6: a 13, 0.99: a 20
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { Object.assign(Battle.turn(), { action: false, bonus: false, slotSpell: false }); for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 9, used: 0 }; };
    TT.fight = count => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = [];
      for (let k = 0; k < count; k++) { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.maxHp = 500; e.hp = 500; e.dist = 30; }
      startCombat(); clearTimeout(autoTimer); for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); } TT.fresh(); return S.enemies; };
    TT.hand = () => FX.extraActions().filter(x => /^Arcane Hand/.test(x.name));
  });

  // Grave Grasp: one target with a level 1 slot, one more per slot level above it; each picked target is attacked
  let r = await run(() => { const es = TT.fight(4), i = Spells.info(S.spells.find(s => s.name === 'Grave Grasp')), max = [1, 2, 3].map(l => Spells.maxTargets(i, l));
    TT.rig(0.6); let m = TT.mark(); castSpell(TT.ids['Grave Grasp'], { targets: es.map(e => e.id), slot: 3 }); const up = es.map(e => !!(e.conditions || {}).restrained), conds = S.concentration.conds.length, log = TT.log(m);
    Spells.endConcentration('test'); const freed = es.every(e => !(e.conditions || {}).restrained); TT.fresh();
    m = TT.mark(); castSpell(TT.ids['Grave Grasp'], { targets: es.map(e => e.id), slot: 1 }); const one = es.map(e => !!(e.conditions || {}).restrained), log1 = TT.log(m); Spells.endConcentration('test'); TT.fresh();
    // the battle screen's picker waits for as many targets as the slot gives
    S.spellSlots[1].used = 9; Battle.castUI(TT.ids['Grave Grasp']); const armed = Battle.armed && Battle.armed.max; Battle.disarm(); TT.rig(null); return { max, up, conds, log, freed, one, log1, armed }; });
  ok(r.max.join() === '1,2,3', 'Grave Grasp: one target, and one more per slot level above 1', r.max);
  ok(r.up.join() === 'true,true,true,false' && r.conds === 3 && /Attack 1 → /.test(r.log) && /Attack 3 → /.test(r.log), 'Grave Grasp with a level 3 slot: three targets are attacked and restrained, the fourth is left alone', r);
  ok(r.freed, 'Grave Grasp: all of them are freed when the Concentration ends', r);
  ok(r.one.join() === 'true,false,false,false' && /Spell attack → /.test(r.log1) && !/Attack 1/.test(r.log1), 'Grave Grasp with a level 1 slot: one attack, as before', r);
  ok(r.armed === 2, 'Grave Grasp: with only level 2 slots left the battle screen asks for two targets', r.armed);
  r = await run(() => { const es = TT.fight(2); TT.rig(0.6); const m = TT.mark(); castSpell(TT.ids['Fire Bolt'], { targets: es.map(e => e.id) }); TT.fresh(); castSpell(TT.ids['Scorching Ray'], { targets: es.map(e => e.id), slot: 2 }); TT.rig(null); return TT.log(m); });
  ok(/Spell attack → /.test(r) && !/Attack \d/.test(r) && (r.match(/Ray \d/g) || []).length === 3, 'other attack spells are as before: Fire Bolt one attack at one target, Scorching Ray 3 rays', r);

  // Arcane Hand from a scroll (level 5: save DC 17) while the reader's own save DC is 19
  r = await run(async () => { const [o] = TT.fight(1); S.targetId = o.id; S.inventory = [{ id: 901, name: 'Spell Scroll: Arcane Hand', qty: 1 }]; const own = spellDC();
    TT.rig(0.6); const m = TT.mark(); Battle.extra('fx:Scroll 901'); await new Promise(res => setTimeout(res, 50)); const a = Battle.armed; if (a) { castSpell(a.id, { targets: [o.id] }); Battle.disarm(); } TT.fresh();
    const kept = (S.concentration || {}).dc, text = TT.hand().map(x => x.text).join(' | ');
    TT.rig(0.01); Battle.extra(TT.hand().find(x => /Forceful/.test(x.name)).id); TT.fresh(); Battle.extra(TT.hand().find(x => /Grasping/.test(x.name)).id); TT.rig(null); const log = TT.log(m);
    const saved = JSON.parse(JSON.stringify(gatherCharData().concentration)); Spells.endConcentration('test');
    // the reader's own cast afterwards: the own save DC again
    S.spells.push({ id: 7999, name: 'Arcane Hand', level: '5', prepared: true, slug: 'arcane-hand' }); TT.fresh(); TT.rig(0.6); castSpell(7999, { targets: [o.id] }); TT.rig(null); TT.fresh();
    const own2 = (S.concentration || {}).dc, text2 = TT.hand().map(x => x.text).join(' | '); Spells.endConcentration('test'); return { own, kept, text, log, saved, own2, text2, back: spellDC() }; });
  ok(r.own === 19 && r.kept === 17 && /from a scroll, level 5/.test(r.log), 'Arcane Hand read from a scroll: the scroll\'s save DC (17) stays with the Concentration', r);
  ok(/Strength save \(DC 17\)/.test(r.text) && /Dexterity save \(DC 17\).*escape DC 17/.test(r.text) && !/DC 19/.test(r.text), 'the Forceful Hand and Grasping Hand buttons show the scroll\'s DC, not the reader\'s 19', r.text);
  ok((r.log.match(/save: d20\(1\) [+-]\d+ = -?\d+ vs DC 17/g) || []).length === 2 && !/vs DC 19/.test(r.log), 'their saves are rolled against the scroll\'s DC', r.log);
  ok(r.saved && r.saved.dc === 17, 'the DC is saved with the Concentration (a reload keeps it)', r.saved);
  ok(r.own2 === undefined && /DC 19/.test(r.text2) && !/DC 17/.test(r.text2) && r.back === 19, 'cast with the reader\'s own slot the buttons use the own save DC, as before', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`); await b.close(); process.exit(fails ? 1 : 0);
})();
