// Content packs can add monsters (engine/content.js monsters section); the Rules Browser lists them and credits the SRD.
// Run from the SoloPlay folder: node tests/pack-monsters.test.js
//   1. engine (no browser): checking, defaults, spawn + Auto turn, SRD protection, remove and reload
//   2. browser: an imported JSON pack's monster in the sheet's enemy list and the Battle view, the Rules Browser
//      Content tab and SRD credit, and every book pack (PHB, DMG, FR, Storm King's Thunder) still loading
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

const TROLL = { name: 'Ice Troll', size: 'Large', type: 'Giant', cr: '9', ac: 15, hp: 105, hpDice: '10d10+50', speed: { walk: 30 },
  abilities: { str: 20, dex: 11, con: 20, int: 7, wis: 9, cha: 7 }, skills: { perception: 3 }, resist: ['cold'], vuln: ['fire'],
  traits: [{ name: 'Regeneration', text: 'Regains 10 Hit Points at the start of its turn unless it took Fire damage.' }],
  actions: [
    { name: 'Multiattack', text: 'Makes two Claw attacks.', count: 2 },
    { name: 'Claw', text: 'Melee Attack Roll: +8, reach 10 ft. Hit: 14 (2d8 + 5) Slashing damage.', toHit: 8, reach: 10, damage: [{ dice: '2d8+5', type: 'slashing' }] },
    { name: 'Frost Breath', text: 'Constitution Saving Throw: DC 16. Failure: 27 (6d8) Cold damage.', kind: 'save', save: { abil: 'con', dc: 16 }, damage: [{ dice: '6d8', type: 'cold' }], recharge: 5 }
  ] };
const PACK = { id: 'test-monsters', name: 'Test Monsters', version: 1, monsters: {
  'Ice Troll': TROLL,
  'Snow Mote': { cr: '0', ac: 10, hp: 1, abilities: { str: 1, dex: 12, con: 10, int: 1, wis: 14, cha: 1 } },   // only the required fields
  'goblin-warrior': Object.assign({}, TROLL, { name: 'Goblin Warrior' }),                                        // an SRD monster
  'Bad CR': Object.assign({}, TROLL, { name: 'Bad CR', cr: '31' }),
  'Bad Dice': Object.assign({}, TROLL, { name: 'Bad Dice', actions: [{ name: 'Bite', text: 'Bites.', kind: 'melee', toHit: 4, damage: [{ dice: 'lots', type: 'piercing' }] }] }),
  'No Scores': { cr: '1', ac: 12, hp: 9 },
  'Twin': Object.assign({}, TROLL, { name: 'Goblin Warrior' })                                                     // an SRD monster's name
} };

// ---------- 1: engine ----------
(function () {
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8'), { filename: 'data.js' });
  ['rng.js', 'rules.js', 'monsters.js', 'spells.js', 'core.js', 'dev/fight.js', 'features.js', 'content.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), { filename: f }));
  const E = globalThis.SRDEngine, C = E.content, M = () => E.MONSTERS;
  const srdCount = Object.keys(M()).length, goblin = JSON.stringify(M()['goblin-warrior']);
  const r = C.register(PACK);
  const errOf = k => r.problems.filter(p => p.entry === k && p.level === 'error').map(p => p.message).join(' | ');
  ok(r.counts.monsters === 2 && M()['ice-troll'] && M()['snow-mote'], 'the two good monsters load', r.counts);
  ok(/SRD monster/.test(errOf('goblin-warrior')) && JSON.stringify(M()['goblin-warrior']) === goblin, "a pack can't replace an SRD monster", errOf('goblin-warrior'));
  ok(/cr must be/.test(errOf('Bad CR')) && !M()['bad-cr'], 'a bad CR is refused', errOf('Bad CR'));
  ok(/damage must be/.test(errOf('Bad Dice')) && !M()['bad-dice'], 'bad damage dice are refused', errOf('Bad Dice'));
  ok(/abilities must/.test(errOf('No Scores')) && !M()['no-scores'], 'missing ability scores are refused', errOf('No Scores'));
  ok(/already has the name/.test(errOf('Twin')) && !M()['twin'], "an SRD monster's name is refused", errOf('Twin'));
  ok(Object.keys(M()).length === srdCount + 2, 'the SRD monsters are all still there', Object.keys(M()).length);
  const t = M()['ice-troll'], s = M()['snow-mote'];
  ok(t.pack === 'Test Monsters' && t.xp === 5000 && t.pb === 4 && t.initBonus === 0 && t.passivePerception === 13 && t.actions[1].kind === 'melee', 'worked out: XP, PB, initiative, passive Perception, attack kind', { xp: t.xp, pb: t.pb, i: t.initBonus, pp: t.passivePerception, k: t.actions[1].kind });
  ok(s.name === 'Snow Mote' && s.xp === 10 && s.size === 'Medium' && s.speed.walk === 30 && Array.isArray(s.actions) && s.passivePerception === 12, 'a bare stat block gets the defaults', s);
  ok(r.problems.some(p => p.entry === 'Snow Mote' && p.level === 'warning' && /no actions/.test(p.message)), 'and a warning that it has no actions');
  ok(TROLL.actions[1].kind === undefined, "the pack's own data is not changed");
  ok(E.findMonsters('ice troll').some(x => x.slug === 'ice-troll'), 'findMonsters finds it');
  const en = E.monsterToEnemy('ice-troll');
  ok(en && en.hp === 105 && en.ac === 15 && en.xp === 5000 && en.attacks.map(a => a.name).join() === 'Claw', "the sheet's enemy shape", en && en.attacks);
  let bad = [];
  ['ice-troll', 'snow-mote'].forEach((slug, i) => {
    const g = E.createGame({ seed: 'pm' + i });
    g.dispatch({ type: 'addCharacter', character: { name: 'Tara', level: 5, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 16, hp: 44, maxHp: 44, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] } });
    const sp = g.dispatch({ type: 'spawn', monster: slug }); if (!sp.ok) return bad.push(slug + ': ' + sp.error);
    const c = g.creatures().find(x => x.id === sp.events[0].id);
    if (slug === 'ice-troll' && !(c.resist || []).includes('cold')) bad.push('no cold resistance');
    const at = g.dispatch({ type: 'autoTurn', actor: sp.events[0].id }); if (!at.ok) bad.push(slug + ': ' + at.error);
  });
  ok(!bad.length, 'the engine spawns them and plays their turns', bad);
  C.unregister('test-monsters');
  ok(!M()['ice-troll'] && !M()['snow-mote'] && Object.keys(M()).length === srdCount, 'removing the pack takes its monsters out');
  const r2 = C.register(PACK); C.register(PACK);
  ok(r2.counts.monsters === 2 && M()['ice-troll'] && C.packs().filter(p => p.id === 'test-monsters').length === 1, 'loading it again works');
  const r3 = C.register({ id: 'other-pack', name: 'Other', monsters: { 'Ice Troll': TROLL } });
  ok(!r3.counts.monsters && r3.problems.some(p => /already loaded by the pack/.test(p.message)), 'another pack with the same monster is refused', r3.problems);
  ok(C.TYPES.includes('monsters') && !C.validate({ id: 'x', name: 'x', monsters: {} }).some(p => /unknown section/.test(p.message)), 'monsters is a known pack section');
})();

// ---------- 2: browser ----------
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  const json = JSON.stringify({ id: 'test-monsters', name: 'Test Monsters', monsters: { 'Ice Troll': TROLL } });
  await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(j => { localStorage.clear(); localStorage.setItem('srd.contentPacks', JSON.stringify([JSON.parse(j)])); }, json);
  await p.reload(); await settled(p);
  let r = await p.evaluate(() => {
    const list = [...document.querySelectorAll('#monsterList option')].map(o => o.value);
    $('newEnemyName').value = 'Ice Troll'; onEnemyNameInput();
    return { inList: list.includes('Ice Troll'), srd: list.length, hp: $('newEnemyHP').value, ac: $('newEnemyAC').value, info: $('monsterInfo').textContent };
  });
  ok(r.inList && r.srd > 330 && r.hp === '105' && r.ac === '15' && /Claw \+8/.test(r.info), "the sheet's enemy list has the pack monster and fills its numbers", r);
  r = await p.evaluate(async () => {
    $('newEnemyCount').value = 1; addEnemy(); startCombat(); clearTimeout(autoTimer);
    if (window.BattleMap && !BattleMap.on()) BattleMap.toggle();
    await settled(); Battle.render(); await settled();
    const e = S.enemies.find(x => x.name.startsWith('Ice Troll'));
    return { e: e && { monster: e.monster, xp: e.xp, hp: e.hp, attacks: (e.attacks || []).map(a => a.name) }, inBattle: document.body.textContent.includes('Ice Troll') };
  });
  ok(r.e && r.e.monster === 'ice-troll' && r.e.hp === 105 && r.inBattle, 'it joins a fight and shows in the Battle view', r);

  await p.goto(`file://${ROOT}/rules.html#content`); await settled(p);
  r = await p.evaluate(() => {
    const card = [...document.querySelectorAll('section.card')].find(s => /Monsters from packs/.test(s.textContent));
    const f = document.querySelector('footer.rb-credit');
    return { card: card && card.textContent.replace(/\s+/g, ' '), credit: f && f.textContent, links: f ? [...f.querySelectorAll('a')].map(a => a.href) : [], pack: [...document.querySelectorAll('tr')].some(tr => /Test Monsters/.test(tr.textContent) && /1 monsters/.test(tr.textContent)) };
  });
  ok(r.card && /Ice Troll/.test(r.card) && /ice-troll/.test(r.card) && /Claw \+8/.test(r.card) && /Frost Breath \(DC 16 CON\)/.test(r.card) && !/Goblin Warrior/.test(r.card), 'the Rules Browser lists pack monsters only, with CR, actions and pack', r.card && r.card.slice(0, 300));
  ok(r.pack, "the pack's row counts its monster");
  ok(r.credit && /This work includes material from the System Reference Document 5\.2\.1 \(“SRD 5\.2\.1”\) by Wizards of the Coast LLC, available at https:\/\/www\.dndbeyond\.com\/srd\. The SRD 5\.2\.1 is licensed under the Creative Commons Attribution 4\.0 International License, available at https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/legalcode\./.test(r.credit)
    && r.links.includes('https://www.dndbeyond.com/srd') && r.links.includes('https://creativecommons.org/licenses/by/4.0/legalcode'), 'the SRD 5.2.1 CC-BY-4.0 credit is on the page', r.credit);
  r = await p.evaluate(() => { showTab('classes'); return !!document.querySelector('footer.rb-credit') && document.querySelector('footer.rb-credit').offsetHeight > 0; });
  ok(r, 'and stays on every tab');
  await p.evaluate(() => { localStorage.setItem('srd.contentPacks', '[]'); location.hash = '#content'; }); await p.reload(); await settled(p);
  r = await p.evaluate(() => document.body.textContent.includes('No pack adds monsters.'));
  ok(r, 'without such a pack the section says so');

  // a broken saved value (not a list) must not stop the page: it reads as no imported packs
  for (const bad of ['{"id":"x"}', '42', '"text"', '[null, 7, {"id":"test-monsters","name":"Test Monsters","monsters":{}}]']) {
    const before = errs.length;
    await p.evaluate(v => { localStorage.setItem('srd.contentPacks', v); localStorage.setItem('soloDndPacksOn', '[]'); }, bad);
    await p.goto(`file://${ROOT}/index.html`); await settled(p);
    r = await p.evaluate(() => ({ packs: SRDEngine.content.packs().map(x => x.id).join(), sheet: !!document.getElementById('newEnemyName') }));
    ok(errs.length === before && r.sheet && /srd-items/.test(r.packs), `a saved pack list of ${bad} loads the app without errors`, { r, e: errs.slice(before) });
    errs.length = before;
  }
  await p.evaluate(() => localStorage.clear());

  // every book pack still loads, with no new problems
  for (const f of ['index.html?packs=all', 'engine.html?packs=all', 'rules.html?packs=all']) {
    await p.goto(`file://${ROOT}/${f}`); await settled(p);
    r = await p.evaluate(() => ({ ids: SRDEngine.content.packs().map(x => x.id).sort().join(), errors: SRDEngine.content.problems().filter(x => x.level === 'error').map(x => `${x.pack}/${x.entry}: ${x.message}`), skt: !!(SRDEngine.MODULES && SRDEngine.MODULES.skt) }));
    const want = ['phb-2024', 'dmg-2024', 'srd-items'].every(id => r.ids.includes(id)) && /fr|realms/.test(r.ids) && (f.startsWith('rules') || r.skt);
    ok(want && !r.errors.length, `${f}: PHB, DMG, Forgotten Realms and Storm King's Thunder still load, no errors`, r);
  }
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
