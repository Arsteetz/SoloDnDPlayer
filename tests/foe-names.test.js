// Foes added one at a time with the same name get told apart: Stirge, Stirge 2, Stirge 3, the way a group add numbers them, and a
// group added after others numbers on from them. Two attached stirges then have two different chips and Detach buttons, and a hero's
// portrait shows how many are attached. An old save whose foes share a name still loads as it was.
// Run: node tests/foe-names.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [], choices: {} });
    saveNow();
    window.add = (n, c = '') => { $('newEnemyName').value = n; onEnemyNameInput(); $('newEnemyCount').value = c; addEnemy(); return S.enemies.map(e => e.name); };
  });

  // 1. one at a time: the first keeps its plain name, the next ones are numbered
  let r = await ev(() => { S.enemies = []; add('Stirge'); add('Stirge'); return add('Stirge'); });
  ok(JSON.stringify(r) === JSON.stringify(['Stirge', 'Stirge 2', 'Stirge 3']), 'three single adds: Stirge, Stirge 2, Stirge 3', r);
  r = await ev(() => S.enemies.every(e => e.slug === 'stirge' || e.monster === 'stirge' || (e.attacks || []).some(a => /proboscis/i.test(a.name))));
  ok(r, 'the numbered ones still use the Stirge stat block');

  // 2. a group after single ones numbers on; a single after a group too; another name is untouched
  r = await ev(() => { add('Stirge', 2); add('Goblin'); return add('Stirge'); });
  ok(JSON.stringify(r) === JSON.stringify(['Stirge', 'Stirge 2', 'Stirge 3', 'Stirge 4', 'Stirge 5', 'Goblin', 'Stirge 6']), 'group then single number on from the ones there', r);
  r = await ev(() => { S.enemies = []; add('Goblin', 3); return add('Goblin'); });
  ok(JSON.stringify(r) === JSON.stringify(['Goblin 1', 'Goblin 2', 'Goblin 3', 'Goblin 4']), 'a group as before (1 to 3), then a single is Goblin 4', r);
  r = await ev(() => { S.enemies = []; add('Goblin', 3); S.enemies.splice(1, 1); return add('goblin', 2); });
  ok(JSON.stringify(r) === JSON.stringify(['Goblin 1', 'Goblin 3', 'goblin 2', 'goblin 4']), 'a freed number is reused, case ignored', r);
  r = await ev(() => { S.enemies = []; add('Wolf'); return add('Wolf', 2); });
  ok(JSON.stringify(r) === JSON.stringify(['Wolf', 'Wolf 2', 'Wolf 3']), 'a group after a plain one starts at 2', r);

  // 3. the Battle screen's Add enemies box goes the same way
  r = await ev(async () => { S.enemies = []; showTab('play'); add('Goblin'); P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); Battle.render(); await settled();
    for (let k = 0; k < 2; k++) { const n = $('btFoeName'); if (!n) return 'no box'; n.value = 'Stirge'; $('btFoeCount').value = ''; Battle.addFoe(); await settled(); }
    const names = S.enemies.map(e => e.name); endCombat(); return names; });
  ok(JSON.stringify(r) === JSON.stringify(['Goblin', 'Stirge', 'Stirge 2']), 'Battle screen: two single adds are Stirge and Stirge 2', r);

  // 4. two stirges attached: two different chips and Detach buttons, and the portrait shows 2
  r = await ev(async () => {
    S.enemies = []; P.autoMonsters = false; S.conditions = {}; add('Stirge'); add('Stirge');
    S.enemies.forEach(e => { e.fearless = true; e.dist = 5; e.hp = e.maxHp = 200; });
    startCombat(); clearTimeout(autoTimer);
    const rnd = Math.random; Math.random = () => 0.5; $('charAC').value = 1;
    for (const e of S.enemies) { enemyAttack(e.id, e.attacks.findIndex(a => a.name === 'Proboscis'), P.activeId); await settled(); }
    Math.random = rnd; $('charAC').value = 16; renderConditions(); if (window.Battle && Battle.render) Battle.render(); await settled();
    const chips = [...$('playerConditions').querySelectorAll('.chip')].map(c => c.textContent.replace('✕', '').trim()).filter(t => /^Attached/.test(t));
    const btns = Monsters.pcActions().filter(x => /^detach/.test(x.id)).map(x => x.label || x.name || x.id);
    const glyph = [...document.querySelectorAll('.bt-cg')].map(x => x.title).filter(t => /^Attached/.test(t));
    const sr = [...document.querySelectorAll('.bt-cg .sr-only')].map(x => x.textContent).filter(t => /^Attached/.test(t));
    return { chips, btns, glyph, sr };
  });
  ok(r.chips.length === 2 && r.chips[0] !== r.chips[1], 'two attached stirges: two different chips', r.chips);
  ok(r.btns.length === 2 && r.btns[0] !== r.btns[1], 'two different Detach buttons', r.btns);
  ok(r.glyph.length > 0 && r.glyph.every(t => /^Attached ×2/.test(t)), 'the portrait icon says Attached ×2', r.glyph);
  ok(r.sr.length > 0 && r.sr.every(t => t === 'Attached ×2'), 'screen readers hear Attached ×2', r.sr);

  // 5. one attached: the icon is as before, no count
  r = await ev(async () => { Monsters.pcActions().filter(x => /^detach/.test(x.id)); const a = S.conditions.attached; a.more = []; delete a.more; renderConditions(); if (window.Battle && Battle.render) Battle.render(); await settled();
    return [...document.querySelectorAll('.bt-cg')].filter(x => /^Attached/.test(x.title)).map(x => [x.title.split(':')[0], x.querySelector('[aria-hidden]').textContent]); });
  ok(r.length > 0 && r.every(([t, g]) => t === 'Attached' && !/\d/.test(g)), 'one attached: plain Attached icon, no number', r);
  await ev(() => { endCombat(); });

  // 6. a pudding that splits more than once: each new one gets its own name
  r = await ev(async () => {
    S.enemies = []; P.autoMonsters = false; add('Black Pudding'); const pd = S.enemies[0]; pd.hp = pd.maxHp = 400; startCombat(); clearTimeout(autoTimer);
    const cut = async e => { e.reacted = false; logMsg(damageEnemyTyped(e, 1, 'slashing')); await new Promise(r => setTimeout(r, 60)); await settled(); };
    await cut(pd); await cut(pd); await cut(S.enemies[1]);
    const names = S.enemies.map(e => e.name); endCombat(); return names; });
  ok(JSON.stringify(r) === JSON.stringify(['Black Pudding', 'Black Pudding (split)', 'Black Pudding (split) 2', 'Black Pudding (split) 3']), 'a pudding split three times: four different names', r);

  // 7. an old save with two foes of the same name loads as it was (names untouched)
  r = await ev(async () => {
    S.enemies = []; add('Stirge'); const e1 = S.enemies[0]; S.enemies.push(Object.assign(JSON.parse(JSON.stringify(e1)), { id: newId() })); saveNow();
    const key = Object.keys(localStorage).find(k => (localStorage.getItem(k) || '').includes('"enemies"'));
    return key || null; });
  await p.reload(); await settled(p);
  r = await ev(() => S.enemies.map(e => e.name));
  ok(JSON.stringify(r) === JSON.stringify(['Stirge', 'Stirge']), 'old save with two plain Stirges loads with both names as they were', r);
  r = await ev(() => { $('newEnemyName').value = 'Stirge'; onEnemyNameInput(); $('newEnemyCount').value = ''; addEnemy(); return S.enemies.map(e => e.name); });
  ok(JSON.stringify(r) === JSON.stringify(['Stirge', 'Stirge', 'Stirge 2']), 'and a new one added to it is Stirge 2', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
