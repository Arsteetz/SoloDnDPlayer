// Concentration, Sleep and spell attacks after a Wizard-vs-Worg playtest (js/spellcast.js, js/battle.js, js/play.js,
// js/reactions.js, js/combat.js, js/features-ui.js, js/magic.js):
//   1. a spell that only holds creatures (Sleep, Hold Person) ends its Concentration once nobody is held: woken by damage,
//      shaken off on a save; with every target saving at the cast the Concentration still starts (tests/eyebite-conc.test.js)
//   2. ending Concentration on purpose: a free button on the bar, a ✕ on the Play card's chip and on the combat card
//   3. Sleep (a save spell) rolls no attack; the manual spell attack button says what it is
//   4. Shield is not cast on your own turn in a fight, only as the Reaction to a hit
//   5. massive damage kills outright: no "roll death saves"
//   6. the log reads in order: the cast first, then what it did; a kept Heroic Inspiration note after the roll
// Run: node tests/concentration-sleep.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Drew', level: '3', appliedLevel: 3, className: 'Wizard', subClass: '', race: 'Human', hp: '20', maxHp: '20', ac: '12', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 17, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 7000; TT.ids = {};
    ['Sleep', 'Ray of Frost', 'Shield', 'Hold Person'].forEach(nm => { const d = SRDEngine.findSpell(nm); S.spells.push({ id: ++id, name: nm, level: String(d.level), prepared: true, slug: SRDEngine.spellSlug(nm) }); TT.ids[nm] = id; });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { for (let l = 1; l <= 2; l++) S.spellSlots[l] = { max: 4, used: 0 }; if (window.Battle && Battle.turn) Object.assign(Battle.turn(), { action: false, bonus: false, reaction: false, slotSpell: false }); S.fx = S.fx || {}; S.fx.reactionUsed = false; };
    TT.toMe = () => { for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.fight = (name = 'Worg', k = 1) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = []; S.conditions = {}; S.deathSaves = { successes: 0, failures: 0 };
      $('charHP').value = 20; $('charMaxHP').value = 20; hpChanged(true);
      for (let j = 0; j < k; j++) { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.dist = 30; e.fearless = true; }
      startCombat(); clearTimeout(autoTimer); TT.toMe(); TT.fresh(); S.targetId = S.enemies[0].id; return S.enemies; };
    TT.until = async f => { for (let k = 0; k < 50 && !f(); k++) await wait(5); };
  });

  // 1. Sleep: woken by damage ends the Concentration; no Concentration save for it afterwards
  let r = await ev(async () => {
    const [w] = TT.fight(); const m = TT.mark(); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [w.id] }); TT.rig(null);
    const cast = TT.log(m), conc1 = S.concentration && S.concentration.spell;
    TT.fresh(); const m2 = TT.mark(); TT.rig(0.99); castSpell(TT.ids['Ray of Frost'], { targets: [w.id] }); TT.rig(null); await new Promise(r => setTimeout(r, 20));
    const after = TT.log(m2), conc2 = S.concentration; const m3 = TT.mark(); damagePlayer(6, 'a test'); return { cast, conc1, after, conc2, hurt: TT.log(m3), cond: Object.keys(w.conditions || {}) };
  });
  ok(r.conc1 === 'Sleep', 'Sleep starts Concentration when the Worg fails', r.conc1);
  ok(!/Spell Attack|Spell attack/.test(r.cast), 'Sleep (a save spell) rolls no attack', r.cast);
  ok(/^✨/.test(r.cast) && r.cast.indexOf('casts Sleep') < r.cast.indexOf('is Incapacitated'), 'the cast is written first, then the Worg is Incapacitated', r.cast);
  ok(/jolted out of/.test(r.after) && /Sleep\*?\*? ends \(no creature is under Sleep any more\)/.test(r.after.replace(/\*/g, '')) && !r.conc2, 'the Worg woken by damage ends the Concentration, and the log says so', r.after);
  ok(r.after.indexOf('jolted') < r.after.indexOf('no creature is under'), 'the hit comes before the Concentration ending', r.after);
  ok(!/Concentration save/.test(r.hurt), 'no Concentration save for a Sleep that is over', r.hurt);
  // the same after the second failed save (Unconscious), then damage
  r = await ev(async () => {
    const [w] = TT.fight(); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [w.id] }); nextTurn(); clearTimeout(autoTimer); TT.toMe(); TT.rig(null);
    const asleep = !!(w.conditions && w.conditions.unconscious), c1 = !!S.concentration; const m = TT.mark(); damageEnemy(w, 1); await new Promise(r => setTimeout(r, 20));
    return { asleep, c1, c2: !!S.concentration, log: TT.log(m) };
  });
  ok(r.asleep && r.c1 && !r.c2, 'an Unconscious sleeper woken by damage ends the Concentration too', r);
  // two sleepers: one woken keeps the Concentration, the second ends it
  r = await ev(async () => {
    const [a, c] = TT.fight('Worg', 2); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [a.id, c.id] }); TT.rig(null);
    damageEnemy(a, 1); await new Promise(r => setTimeout(r, 20)); const one = !!S.concentration; damageEnemy(c, 1); await new Promise(r => setTimeout(r, 20)); return { one, two: !!S.concentration };
  });
  ok(r.one && !r.two, 'with two asleep, waking one keeps the Concentration; waking both ends it', r);
  // every target saves: Concentration starts all the same, as for every other Concentration spell
  r = await ev(() => { const [w] = TT.fight(); const m = TT.mark(); TT.rig(0.99); castSpell(TT.ids.Sleep, { targets: [w.id] }); TT.rig(null); return { conc: !!S.concentration, log: TT.log(m) }; });
  ok(r.conc && /Concentrating on Sleep/.test(r.log) && !/no Concentration needed/.test(r.log), 'Sleep with every target saving still starts Concentration', r.log);
  // Hold Person: a save at the end of its turn that succeeds ends the Concentration
  r = await ev(async () => { const [g] = TT.fight('Bandit'); TT.rig(0.01); castSpell(TT.ids['Hold Person'], { targets: [g.id] }); TT.rig(null); const c1 = !!S.concentration;
    const m = TT.mark(); TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await new Promise(r => setTimeout(r, 20)); return { c1, c2: !!S.concentration, log: TT.log(m) }; });
  ok(r.c1 && !r.c2 && /shakes off/.test(r.log) && /no creature is under Hold Person/.test(r.log.replace(/\*/g, '')), 'Hold Person shaken off on a save ends the Concentration', r);

  // 2. ending Concentration on purpose
  r = await ev(() => { const [w] = TT.fight(); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [w.id] }); TT.rig(null); showTab('play'); drawPlayNow();
    const btn = [...document.querySelectorAll('#actionsBar .bt-act')].find(x => /End Sleep/.test(x.textContent)); const chip = document.querySelector('#playEffects .chip-conc button');
    const det = Battle.detailOf ? '' : ''; const m = TT.mark(); if (btn) btn.click(); const gone = !S.concentration, log = TT.log(m), slept = !!(w.conditions || {}).incapacitated;
    castSpell(TT.ids.Sleep, { targets: [w.id] }); drawPlayNow(); const chip2 = document.querySelector('#playEffects .chip-conc button'); if (chip2) chip2.click(); return { btn: !!btn, cost: btn && btn.dataset.cost, chip: !!chip, gone, log, slept, gone2: !S.concentration, w: Object.keys(w.conditions || {}) }; });
  ok(r.btn && r.cost === 'free', 'a free "End Sleep" button on the Play bar while concentrating', r);
  ok(r.gone && /ended on purpose/.test(r.log) && !r.slept, 'it ends the Concentration and the Worg is no longer held', r);
  ok(r.chip && r.gone2, 'the 🧠 chip on the Play card has a ✕ that ends it too', r);

  // 3. the manual spell attack button
  r = await ev(() => { TT.fight(); showTab('play'); drawPlayNow(); const btn = [...document.querySelectorAll('#actionsBar .bt-act')].find(x => /spell attack/i.test(x.textContent)); const m = TT.mark(); if (btn) btn.click(); return { name: btn && btn.querySelector('.a-name').textContent, log: TT.log(m) }; });
  ok(r.name === 'Roll spell attack (manual)' && /Manual roll: no spell was cast/.test(r.log), 'the manual spell attack button is named as such and its roll says nothing was cast', r);

  // 4. Shield
  r = await ev(() => { TT.fight(); showTab('play'); drawPlayNow(); const used = S.spellSlots[1].used; const m = TT.mark(); castSpell(TT.ids.Shield); const btn = [...document.querySelectorAll('#actionsBar .bt-act')].find(x => /Shield/.test(x.textContent));
    const refused = TT.log(m), same = S.spellSlots[1].used === used, eff = (S.effects || []).some(x => x.name === 'Shield');
    S.fx.spend = Object.assign(S.fx.spend || {}, { Shield: 'use' }); const hit = Reactions.onHit({ foe: S.enemies[0], attack: { name: 'Bite' }, total: 14, ac: 12, roll: 9 });
    return { refused, same, eff, why: btn && btn.dataset.why, hit: hit && hit.line, after: (S.effects || []).some(x => x.name === 'Shield') }; });
  ok(/can't cast Shield now/.test(r.refused) && r.same && !r.eff && /attack hits you/.test(r.why || ''), 'Shield can\'t be cast on your own turn in a fight (button blocked, no slot spent)', r);
  ok(/Shield/.test(r.hit || '') && r.after, 'Shield is still cast as the Reaction when an attack would hit', r);

  // 5. massive damage
  r = await ev(() => { TT.fight(); $('charHP').value = 2; $('charMaxHP').value = 8; hpChanged(true); const m = TT.mark(); damagePlayer(11, 'Worg'); return { log: TT.log(m), ds: S.deathSaves }; });
  ok(/die instantly/.test(r.log) && !/Roll death saves/.test(r.log) && r.ds.failures === 3, 'massive damage: dead outright, no dying and no death saves', r);
  r = await ev(() => { TT.fight(); $('charHP').value = 2; $('charMaxHP').value = 8; hpChanged(true); const m = TT.mark(); damagePlayer(5, 'Worg'); return { log: TT.log(m), ds: S.deathSaves }; });
  ok(/Roll death saves/.test(r.log) && r.ds.failures === 0, 'a plain drop to 0 HP still starts dying', r);

  // 6. a kept Heroic Inspiration note comes after the miss it is about
  r = await ev(async () => { const [w] = TT.fight(); S.heroic = true; S.fx.spend = Object.assign(S.fx.spend || {}, { 'Heroic Inspiration': 'keep' }); S.fx.spendHint = {}; const m = TT.mark(); TT.rig(0.2); castSpell(TT.ids['Ray of Frost'], { targets: [w.id] }); TT.rig(null); await new Promise(r => setTimeout(r, 20)); return TT.log(m); });
  ok(/kept \*?\*?Heroic Inspiration/.test(r) ? r.indexOf('casts Ray of Frost') < r.indexOf('kept') && r.indexOf('MISS') < r.indexOf('kept') : /MISS/.test(r), 'a kept Heroic Inspiration note follows the cast and its miss', r);
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
