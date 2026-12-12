// Engine gaps the 2014 content packs found (engine/dev/fight.js, engine/features.js, engine/content.js, js/monsters.js,
// js/features-ui.js, js/battle.js, solo/dm.js):
//   1. Recharge attack rolls (an Ogre Chain Brute's Chain Smash, an Ape's Rock): the test harness's Auto turn no longer picks
//      one that hasn't recharged; in the app it is spent when used, rolls to recharge at the start of the monster's turn,
//      is greyed out until then, and the monster AI makes its best ready attack instead
//   2. Breath Weapon 'ancestry' damage reads the dmgType of any species choice (a Gem Dragonborn's Gem Ancestry)
//   3. Multiattack "uses Eye Ray three times" (Mindwitness) counts three, not one
//   4. rider meleeOrThrown: a melee weapon or a Thrown weapon thrown (Strike of the Giants), not an Unarmed Strike or a bow
//   5. feat prerequisites: species (XGE racial feats) and feat (BGG giant feats need Strike of the Giants)
// Run: node tests/engine-gaps-2014.test.js [app folder]
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

// ---------- the engine, in Node ----------
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', 'features.js', 'content.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine, F = E.features;
const ogre = E.MONSTERS.ogre;
const SMASH = { name: 'Chain Smash', text: 'Melee Attack Roll: +6, reach 10 ft. Hit: 31 (6d8 + 4) Bludgeoning damage.', tag: 'Recharge 5-6', recharge: 5, kind: 'melee', toHit: 6, reach: 10, damage: [{ avg: 31, dice: '6d8+4', type: 'bludgeoning' }] };
E.MONSTERS['test-chain-brute'] = Object.assign({}, ogre, { name: 'Test Chain Brute', actions: [ogre.actions[0], SMASH] });
const hero = { name: 'Tara', level: 3, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: {}, skills: {}, ac: 30, hp: 900, maxHp: 900, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }], trackers: [] };

// 1. the harness: 30 Auto turns in a row, never "hasn't recharged yet"
{
  const g = E.createGame({ seed: 'chain' });
  g.dispatch({ type: 'addCharacter', character: hero }); g.dispatch({ type: 'spawn', monster: 'test-chain-brute' }); g.dispatch({ type: 'startCombat' });
  const errs = []; let smash = 0, club = 0;
  for (let i = 0; i < 60 && g.getState().combat.active; i++) {
    const cur = g.current();
    if (cur.kind !== 'pc') { const r = g.dispatch({ type: 'autoTurn' }); if (!r.ok) errs.push(r.error); }
    g.dispatch({ type: 'nextTurn' });
  }
  g.log().forEach(e => { if (/Chain Smash/.test(e.text || '') && /attack/i.test(e.type)) smash++; if (/Greatclub/.test(e.text || '') && /attack/i.test(e.type)) club++; });
  ok(!errs.length, '1. harness: Auto turns never pick a spent Recharge attack', errs.slice(0, 2));
  ok(smash > 0 && club > 0, '1. harness: it uses Chain Smash when ready and its Greatclub otherwise', { smash, club });
}

// 2. Breath Weapon's ancestry
{
  F.SPECIES['Test Gem Dragonborn'] = [
    { name: 'Gem Ancestry', text: 'Your gem type sets your Breath Weapon damage.', choices: [{ name: 'Amethyst', dmgType: 'force' }, { name: 'Pearl', dmgType: 'psychic' }] },
    Object.assign({}, F.SPECIES.Dragonborn.find(x => x.name === 'Breath Weapon'))
  ];
  const sheet = o => Object.assign({ name: 'D', level: 5, className: 'Fighter', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, skills: {}, ac: 15, hp: 40, maxHp: 40, hitDice: 'd10', weapons: [], trackers: [] }, o);
  ok(F.derive(sheet({ race: 'Dragonborn', choices: { 'Draconic Ancestry': 'Silver' } })).ancestry() === 'cold', '2. Draconic Ancestry: Silver is cold, as before');
  ok(F.derive(sheet({ race: 'Test Gem Dragonborn', choices: { 'Gem Ancestry': 'Amethyst' } })).ancestry() === 'force', '2. Gem Ancestry: Amethyst is force');
  ok(F.derive(sheet({ race: 'Test Gem Dragonborn', choices: {} })).ancestry() === null, '2. nothing picked yet: no type (the breath falls back to fire)');
  const g = E.createGame({ seed: 'gem' });
  g.dispatch({ type: 'addCharacter', character: sheet({ race: 'Test Gem Dragonborn', choices: { 'Gem Ancestry': 'Pearl' } }) }); g.dispatch({ type: 'spawn', monster: 'goblin-warrior' }); g.dispatch({ type: 'startCombat' });
  while (g.current().kind !== 'pc') g.dispatch({ type: 'nextTurn' });
  const r = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Breath Weapon' });
  const line = g.log().map(e => e.text || '').find(t => /Breath Weapon: DEX save/.test(t)) || '';
  ok(r.ok && /psychic/.test(line), '2. engine: a Pearl Gem Dragonborn breathes psychic', r.error || line || g.log().slice(-4).map(e => e.text));
}

// 4. meleeOrThrown riders
{
  const p = F.derive({ name: 'G', level: 5, className: 'Fighter', race: 'Human', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, skills: {}, ac: 15, hp: 40, maxHp: 40, hitDice: 'd10', weapons: [], trackers: [] });
  const fits = (w, o = {}) => F.riderFits({ p, st: { on: {}, turn: {} }, isOn: () => false }, { meleeOrThrown: true }, { wp: F.weaponProfile(p, Object.assign({ name: w, isProf: true }, o)) });
  if (F.riderFits) {
    ok(fits('Longsword') && fits('Handaxe', { range: 'ranged' }) && fits('Javelin', { range: 'ranged' }), '4. a melee weapon, a thrown Handaxe or Javelin fit');
    ok(!fits('Longbow', { range: 'ranged' }) && !fits('Unarmed Strike'), '4. a Longbow or an Unarmed Strike do not');
  } else ok(false, '4. riderFits is exported for the test');
}

// 5. feat prerequisites, and the pack checker
{
  F.addFeats({ 'Test Dwarven Fortitude': { cat: 'general', level: 4, prereq: { species: 'Dwarf' }, text: 'x' }, 'Test Elven Accuracy': { cat: 'general', level: 4, prereq: { species: ['Elf', 'Half-Elf'] }, text: 'x' },
    'Test Strike': { cat: 'origin', text: 'x' }, 'Test Fire Strike': { cat: 'general', level: 4, prereq: { feat: 'Test Strike' }, text: 'x' } }, { source: 'Test pack' });
  const names = d => F.featOptions(Object.assign({ stats: {}, feats: [] }, d), 4).map(f => f.name);
  const dw = names({ race: 'Dwarf' }), wood = names({ race: 'Wood Elf' }), half = names({ race: 'Half-Elf' }), human = names({ race: 'Human' });
  ok(dw.includes('Test Dwarven Fortitude') && !human.includes('Test Dwarven Fortitude'), '5. species: a Dwarf may take the Dwarf feat, a Human may not');
  ok(wood.includes('Test Elven Accuracy') && half.includes('Test Elven Accuracy') && !dw.includes('Test Elven Accuracy'), "5. species list: 'Elf' takes a Wood Elf, a Half-Elf is listed, a Dwarf is not");
  ok(!human.includes('Test Fire Strike') && names({ race: 'Human', feats: ['Test Strike'] }).includes('Test Fire Strike'), '5. feat: needs Test Strike taken first');
  ok(!names({ race: 'Half-Elf' }).includes('Test Dwarven Fortitude') && names({ race: 'Elf' }).includes('Test Elven Accuracy'), '5. no partial-word match');
  const msgs = pk => E.content.validate(pk).filter(x => x.level === 'error').map(x => x.message);
  const bad = msgs({ id: 'x', name: 'X', feats: { 'Bad Feat': { cat: 'general', prereq: { species: 3 }, text: 'x' } } });
  const good = msgs({ id: 'y', name: 'Y', feats: { 'Good Feat': { cat: 'general', prereq: { species: ['Elf', 'Half-Elf'], feat: 'Test Strike' }, text: 'x' } } });
  ok(bad.some(m => /prereq\.species/.test(m)) && !good.length, '5. the pack checker refuses a species prereq that is not a name, takes good ones', { bad, good });
}

// ---------- the app, in Chrome ----------
(async () => {
  let puppeteer; try { puppeteer = require('puppeteer-core'); } catch (x) { console.log('SKIP the browser part: puppeteer-core is not installed'); return finish(); }
  const settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  try {
    await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
    await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
    await p.evaluate(() => { P.autoMonsters = false; });   // monsters played by hand here (a fresh browser has them play themselves, NP-08)
    const ev = (f, ...a) => p.evaluate(f, ...a);
    await ev(async (SMASH) => {
      window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
      const M = SRDEngine.MONSTERS, og = M.ogre;
      M['test-chain-brute'] = Object.assign({}, og, { name: 'Test Chain Brute', actions: [og.actions[0], SMASH] });
      M['test-eye'] = Object.assign({}, og, { name: 'Test Eye', actions: [
        { name: 'Multiattack', text: 'The eye makes one Greatclub attack and uses Eye Ray three times.' }, og.actions[0],
        { name: 'Eye Ray', text: 'Wisdom Saving Throw: DC 30, one creature the eye can see within 120 feet. Failure: 3 (1d6) Psychic damage. Success: Half damage.', save: { abil: 'wis', dc: 30, half: true }, damage: [{ avg: 3, dice: '1d6', type: 'psychic' }] }] });
      TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
      const t = TT.answer();
      applyCharData({ version: 3, name: 'Bram', level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '900', maxHp: '900', ac: '5', speed: '30', hitDice: 'd10', autoHP: false,
        stats: { str: 16, dex: 12, con: 14, int: 10, wis: 1, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
      await Promise.race([syncFeatures(), wait(30000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      $('charMaxHP').value = 900; $('charHP').value = 900; hpChanged(true); saveNow();
      TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
      TT.cur = () => S.combat.order[S.combat.turn].id;
      TT.fight = async slug => {
        clearTimeout(autoTimer); if (S.combat.active) endCombat(); S.enemies = []; $('charHP').value = 900; hpChanged(true);
        $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy();
        const e = S.enemies[S.enemies.length - 1], m = M[slug];
        e.monster = slug; e.name = m.name; e.attacks = m.actions.filter(a => a.toHit !== undefined).map(a => ({ name: a.name, toHit: a.toHit, kind: a.kind, damage: a.damage, reach: a.reach }));
        e.hp = e.maxHp = 3000; e.fearless = true; e.dist = 5; e.initBonus = -40; S.targetId = e.id;
        startCombat(); clearTimeout(autoTimer); await settled();
        for (let k = 0; k < 6 && TT.cur() !== e.id; k++) nextTurn(); clearTimeout(autoTimer); Battle.render(); await settled();
        return e;
      };
    }, SMASH);

    // 1. the app: Chain Smash is spent, greyed out, skipped by the AI, and recharges
    let r = await ev(async () => {
      const e = await TT.fight('test-chain-brute'), out = {}, smash = e.attacks.find(a => a.name === 'Chain Smash');
      out.ready0 = Monsters.attackReady(e, smash);
      let m0 = TT.mark(); enemyAttack(e.id, 1, P.activeId); out.spent = (e.uses || {})['Chain Smash']; out.used = /Chain Smash/.test(TT.log(m0));
      out.why = Monsters.attackWhy(e, smash);
      // its next turn, the d6 forced low: still spent, and its routine makes the Greatclub attack instead
      const rnd = Math.random; Math.random = () => 0;
      nextTurn(); for (let k = 0; k < 6 && TT.cur() !== e.id; k++) nextTurn(); clearTimeout(autoTimer); Math.random = rnd;
      out.stillSpent = (e.uses || {})['Chain Smash'] === 'spent';
      Battle.render(); await settled();
      out.btn = [...document.querySelectorAll('.bt-eatk button')].filter(x => /Chain Smash/.test(x.textContent)).map(x => x.className.includes('blocked'));
      out.bar = [...document.querySelectorAll('#btBottom .bt-act')].filter(x => /Chain Smash/.test(x.textContent)).map(x => x.classList.contains('blocked'));
      m0 = TT.mark(); Monsters.routine(e, 1, P.members, P.activeId, null); out.routine = TT.log(m0);
      // a high d6 at the start of its turn: it recharges
      Math.random = () => 0.99; nextTurn(); for (let k = 0; k < 6 && TT.cur() !== e.id; k++) nextTurn(); clearTimeout(autoTimer); Math.random = rnd;
      out.back = !(e.uses || {})['Chain Smash'];
      return out;
    });
    ok(r.ready0 && r.spent === 'spent' && r.used, '1. app: Chain Smash is ready, then spent once used', r);
    ok(/hasn't recharged/.test(r.why || ''), '1. app: attackWhy says it has not recharged', r.why);
    ok(r.stillSpent && r.btn.length && r.btn.every(Boolean), '1. app: still spent after a low d6; its card button is greyed out', { stillSpent: r.stillSpent, btn: r.btn, bar: r.bar });
    ok(/Greatclub/.test(r.routine) && !/can't attack/.test(r.routine), '1. app: the AI routine makes its Greatclub attack instead', r.routine.slice(0, 300));
    ok(r.back, '1. app: a high d6 recharges it');

    // 3. "uses Eye Ray three times"
    r = await ev(async () => {
      const e = await TT.fight('test-eye'), m0 = TT.mark();
      const did = Monsters.autoAfter(e, P.members, P.activeId);
      const log = TT.log(m0);
      return { did, n: (log.match(/✴️ Test Eye: Eye Ray/g) || []).length, rays: (log.match(/Eye Ray/g) || []).length, log: log.slice(0, 600) };
    });
    ok(r.did && r.n === 3, '3. app: Multiattack "uses Eye Ray three times" uses it three times', r);
  } catch (x) { ok(false, 'browser part ran', x.message); }
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  finish();
})();
function finish() { console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`); process.exit(fails ? 1 : 0); }
