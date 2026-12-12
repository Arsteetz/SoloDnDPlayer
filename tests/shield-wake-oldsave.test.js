// Three gaps left after the concentration-sleep fixes (js/monsters.js, js/reactions.js, js/spellcast.js, js/state.js,
// js/party.js, solo/dm.js, js/battle.js):
//   1. a monster can cast Magic Missile (darts that always hit), and the hero can answer with Shield: no damage from it
//   2. on its turn a monster shakes an ally awake from the hero's Sleep (an action), which can end the hero's Concentration
//   3. a save from before the "held" marker: the marker is inferred on load, so the spell ends once nobody is held
// Run: node tests/shield-wake-oldsave.test.js [app folder]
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
  const setup = () => ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { for (let l = 1; l <= 2; l++) S.spellSlots[l] = { max: 4, used: 0 }; if (window.Battle && Battle.turn) Object.assign(Battle.turn(), { action: false, bonus: false, reaction: false, slotSpell: false }); S.fx = S.fx || {}; S.fx.reactionUsed = false; };
    TT.toMe = () => { for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.toFoe = e => { for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(e.id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.wait = wait;
  });
  await setup();
  await ev(async () => {
    const hero = { version: 3, name: 'Drew', level: '3', appliedLevel: 3, className: 'Wizard', subClass: '', race: 'Human', hp: '20', maxHp: '20', ac: '12', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 17, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    applyCharData(hero); await Promise.race([syncFeatures(), TT.wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 7000;
    ['Sleep', 'Shield', 'Ray of Frost'].forEach(nm => { const d = SRDEngine.findSpell(nm); S.spells.push({ id: ++id, name: nm, level: String(d.level), prepared: true, slug: SRDEngine.spellSlug(nm) }); });
    saveNow();
  });
  const prep = () => ev(() => {
    TT.ids = {}; S.spells.forEach(s => { TT.ids[s.name] = s.id; });
    TT.fight = (names) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = []; S.conditions = {}; S.deathSaves = { successes: 0, failures: 0 };
      $('charHP').value = 20; $('charMaxHP').value = 20; hpChanged(true);
      names.forEach(name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.dist = 30; e.fearless = true; });
      startCombat(); clearTimeout(autoTimer); TT.toMe(); TT.fresh(); S.targetId = S.enemies[0].id; return S.enemies; };
  });
  await prep();

  // 1. Magic Missile from a Night Hag (At Will, level 4 version: 6 darts)
  let r = await ev(() => {
    const [h] = TT.fight(['Night Hag']); const ab = Monsters.abilities(h).find(a => a.name === 'Magic Missile');
    S.fx.spend = Object.assign(S.fx.spend || {}, { Shield: 'keep' }); $('charHP').value = 60; $('charMaxHP').value = 60; hpChanged(true);
    const hp0 = +$('charHP').value, m = TT.mark(); const used = Monsters.use(h.id, 'Magic Missile', [P.activeId]);
    return { kind: ab && ab.spellKind, rays: ab && ab.rays, used, hp0, hp: +$('charHP').value, log: TT.log(m) };
  });
  ok(r.kind === 'darts' && r.rays === 6, 'the Night Hag has Magic Missile as 6 darts (level 4 version)', r);
  ok(r.used && /Darts 1–6 → /.test(r.log) && r.hp < r.hp0, 'without Shield all 6 darts hit and deal Force damage', r);
  r = await ev(() => {
    const [h] = TT.fight(['Night Hag']); S.fx.spend = Object.assign(S.fx.spend || {}, { Shield: 'use' });
    const slot = S.spellSlots[1].used, hp0 = +$('charHP').value, m = TT.mark(); Monsters.use(h.id, 'Magic Missile', [P.activeId]);
    const log = TT.log(m), hp = +$('charHP').value, eff = (S.effects || []).some(x => x.name === 'Shield'), spent = S.spellSlots[1].used - slot, react = !FX.reactionFree();
    // a second Magic Missile this round: the Shield that is up still blocks it, no new Reaction needed
    const m2 = TT.mark(); Monsters.use(h.id, 'Magic Missile', [P.activeId]);
    return { log, hp, hp0, eff, spent, react, log2: TT.log(m2), hp2: +$('charHP').value };
  });
  ok(/casts \*?\*?Shield\*?\*? \(level 1 slot[^)]*\) · Reaction/.test(r.log) && /takes no damage from Magic Missile/.test(r.log) && !/Dart \d/.test(r.log) && r.hp === r.hp0, 'Shield is offered when targeted, and then Magic Missile deals no damage', r);
  ok(r.eff && r.spent === 1 && r.react, 'Shield costs a level 1 slot and the Reaction, and gives its +5 AC effect', r);
  ok(/takes no damage from Magic Missile/.test(r.log2) && r.hp2 === r.hp0, 'a Shield already up blocks another Magic Missile', r);
  r = await ev(() => { const [h] = TT.fight(['Night Hag']); S.fx.spend = Object.assign(S.fx.spend || {}, { Shield: 'use' }); S.fx.reactionUsed = true; if (FX.useReaction && FX.reactionFree()) FX.useReaction();
    const hp0 = +$('charHP').value, m = TT.mark(); Monsters.use(h.id, 'Magic Missile', [P.activeId]); return { log: TT.log(m), hurt: +$('charHP').value < hp0 }; });
  ok(!/Shield/.test(r.log) && r.hurt, 'with the Reaction already used there is no Shield, and the darts hit', r);
  r = await ev(() => { const [h] = TT.fight(['Night Hag']); const div = document.createElement('div'); div.innerHTML = Monsters.buttonsHTML(h) || ''; return [...div.querySelectorAll('button')].map(x => x.textContent).find(t => /Magic Missile/.test(t)) || div.textContent; });
  ok(/×6/.test(r), 'the foe card shows Magic Missile as ×6 darts', r);

  // 2. a foe shakes its sleeping ally awake on its turn
  // The dice stay low until that turn: the sleeper's own save at the end of its turn fails, so it is still asleep (Unconscious if its turn came first).
  r = await ev(async () => {
    const [a, c] = TT.fight(['Worg', 'Worg']); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [a.id] });
    const c1 = !!S.concentration && S.concentration.held, slept = !!(a.conditions || {}).incapacitated;
    TT.toFoe(c); TT.rig(null); const m = TT.mark(); const did = Monsters.shakeAwake(c); await TT.wait(20);
    return { c1, slept, did, awake: !(a.conditions || {}).incapacitated && !(a.conditions || {}).unconscious && !a.spellSave, conc: !!S.concentration, log: TT.log(m), atk: Monsters.attackWhy ? Monsters.attackWhy(c, null) : 'n/a' };
  });
  ok(r.c1 && r.slept && r.did && r.awake, 'a Worg uses its action to shake the sleeping Worg awake', r);
  ok(/shake \*?\*?Worg\*?\*? awake/.test(r.log) && !r.conc && /no creature is under Sleep/.test(r.log.replace(/\*/g, '')), 'that ends Sleep on it, and the hero\'s Concentration with nobody left asleep', r);
  ok(/used its action|attacked/.test(r.atk || ''), 'its action is spent: no attacks after it', r);
  r = await ev(async () => {
    const [a, c] = TT.fight(['Worg', 'Worg']); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [a.id] });
    TT.toFoe(c); TT.rig(null); const m = TT.mark(); P.autoMonsters = false; autoMonsterTurn(c); await TT.wait(30); clearTimeout(autoTimer);
    return { log: TT.log(m), awake: !(a.conditions || {}).incapacitated && !(a.conditions || {}).unconscious };
  });
  ok(/shake \*?\*?Worg\*?\*? awake/.test(r.log) && r.awake && !/Bite →/.test(r.log), 'the AI turn does it instead of attacking', r.log);
  r = await ev(async () => {
    const [w, rat] = TT.fight(['Worg', 'Rat']); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [rat.id] });
    TT.toFoe(w); TT.rig(null); const did = Monsters.shakeAwake(w); const [z, y] = TT.fight(['Zombie', 'Zombie']); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [z.id] });
    TT.toFoe(y); TT.rig(null); return { rat: did, zombie: Monsters.shakeAwake(y), zIn: !!(z.conditions || {}).incapacitated || !!z.spellSave };
  });
  ok(!r.rat, 'a Worg doesn\'t waste its action on a sleeping Rat (much weaker than itself)', r);
  ok(!r.zombie, 'a mindless Zombie never shakes an ally awake', r);

  // 3. a save from before the marker
  await ev(async () => {
    const [w] = TT.fight(['Worg']); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [w.id] }); TT.rig(null);
    delete S.concentration.held; saveNow();
  });
  await p.reload(); await settled(p); await setup(); await prep();
  r = await ev(async () => { await TT.wait(20); const w = S.enemies[0]; const held = S.concentration && S.concentration.held; damageEnemy(w, 1); await TT.wait(20); return { held, conc: !!S.concentration }; });
  ok(r.held === true && !r.conc, 'an old save\'s Sleep gets the marker on load, and waking the Worg ends it', r);
  await ev(async () => {
    const [w] = TT.fight(['Worg']); TT.rig(0.01); castSpell(TT.ids.Sleep, { targets: [w.id] }); TT.rig(null);
    delete S.concentration.held; delete w.conditions.incapacitated; delete w.spellSave; S.concentration.conds = []; saveNow();     // the old code left it running after the Worg woke
  });
  await p.reload(); await settled(p); await setup();
  r = await ev(async () => { await TT.wait(30); return { conc: !!S.concentration, log: TT.log(Math.max(0, TT.mark() - 3)) }; });
  ok(!r.conc && /no creature is under Sleep/.test(r.log.replace(/\*/g, '')), 'an old save whose sleeper already woke: Sleep ends on load and the log says so', r);
  r = await ev(() => { const c = { spell: 'Bless', rounds: 10, conds: [] }; Spells.migrateHeld(c); const d = { spell: 'Hold Person', conds: [] }; Spells.migrateHeld(d); const f = { spell: 'Web', conds: [] }; Spells.migrateHeld(f);
    const g = { spell: 'Sleep (held)', ready: true }; Spells.migrateHeld(g); return { bless: c.held, hold: d.held, web: f.held, ready: g.held }; });
  ok(r.bless === undefined && r.hold === true && r.web === undefined && r.ready === undefined, 'only spells that hold creatures get the marker (not Bless, Web or a readied spell)', r);
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
