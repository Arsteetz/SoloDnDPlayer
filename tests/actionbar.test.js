// Action bar (js/battle.js hotbar): buttons grouped by cost (Action, Bonus Action, Reaction, Free), the filters
// All / Common / Spells / Items / Passives / Custom, the player's own Custom bar (kept with the character, older saves
// load with it empty), the class resources line, and the detail box on hover and on keyboard focus.
// Run: node tests/actionbar.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };

  const sorcerer = { version: 3, name: 'Ash', level: '5', appliedLevel: 5, className: 'Sorcerer', race: 'Human', hp: '32', maxHp: '32', ac: '13', speed: '30', hitDice: 'd6', autoHP: false, spellAbility: 'cha',
    stats: { str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 18 }, saves: { con: true, cha: true },
    weapons: [{ id: 11, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee', thrown: true }],
    trackers: [{ id: 21, name: 'Sorcery Points', max: 5, used: 1, recharge: 'long', desc: 'Font of Magic.' }],
    spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 0 } },
    spells: [{ id: 31, name: 'Fire Bolt', level: 'Cantrip', damage: '2d10 Fire' }, { id: 32, name: 'Shield', level: '1' }, { id: 33, name: 'Flame Blade', level: '2', damage: '3d6 Fire' },
      { id: 34, name: 'Hold Person', level: '2' }, { id: 35, name: 'Fireball', level: '3', damage: '8d6 Fire' }],
    inventory: [{ id: 41, name: 'Spell Scroll (Magic Missile)', qty: 1 }] };
  await ev(d => { applyCharData(d); saveNow(); showTab('play');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy();
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer);
    const i = S.combat.order.findIndex(o => o.id === P.activeId); if (i >= 0) S.combat.turn = i; Battle.render(); }, sorcerer);
  await settled(p);
  const bar = () => ev(() => [...document.querySelectorAll('#btBottom .bt-group:not(.empty)')].map(g => ({ g: g.querySelector('.bt-glabel').textContent.trim(),
    items: [...g.querySelectorAll('.bt-act')].map(x => ({ n: x.querySelector('.a-name').textContent, c: x.dataset.cost, k: (x.querySelector('.bt-key') || { dataset: {} }).dataset.key || '' })) })));
  const filter = async f => { await ev(f => Battle.setFilter(f), f); await settled(p); return bar(); };

  // ---------- grouped by cost ----------
  let g = await filter('all');
  const labels = g.map(x => x.g.replace(/^\W+\s*/, ''));
  ok(labels.join('|') === 'Action|Bonus Action|Reaction|Free and movement', 'All: groups by cost, in order', labels);
  const costsOk = g.every(x => x.items.every(i => ({ 'Action': ['action', 'attack'], 'Bonus Action': ['bonus'], 'Reaction': ['reaction'], 'Free and movement': ['free', 'move'] })[x.g.replace(/^\W+\s*/, '')].includes(i.c)));
  ok(costsOk, 'every button sits in the group of its cost');
  const names = grp => (g.find(x => x.g.endsWith(grp)) || { items: [] }).items.map(i => i.n);
  ok(names('Action').includes('Dagger') && names('Action').includes('Fireball') && names('Action').includes('Dash'), 'Action: weapon attacks, Action spells, Dash', names('Action'));
  ok(names('Bonus Action').includes('Flame Blade'), 'Bonus Action: Flame Blade', names('Bonus Action'));
  ok(names('Reaction').includes('Shield'), 'Reaction: Shield', names('Reaction'));
  const keys = g.flatMap(x => x.items).map(i => i.k).filter(Boolean);
  ok(keys.slice(0, 3).join('') === '123', 'number keys follow the order on screen', keys.slice(0, 5));
  ok(!g.flatMap(x => x.items).some(i => i.c === 'passive'), 'All leaves out the passive features');
  // pressing 1 runs the first button (Dagger: armed)
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true }))); await settled(p);
  ok(await ev(() => !!Battle.armed && Battle.armed.kind === 'weapon' && Battle.armed.id === 11), 'key 1 arms the first button (Dagger)');
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))); await settled(p);

  // ---------- filters ----------
  g = await filter('common'); let all = g.flatMap(x => x.items.map(i => i.n));
  ok(all.includes('Dagger') && all.includes('Dodge') && !all.includes('Fireball') && !all.some(n => /scroll/i.test(n)), 'Common: weapons and standard actions, no spells or items', all);
  g = await filter('spells'); all = g.flatMap(x => x.items.map(i => i.n));
  ok(['Fire Bolt', 'Shield', 'Flame Blade', 'Hold Person', 'Fireball'].every(n => all.includes(n)) && !all.includes('Dagger'), 'Spells: the spells, still grouped by cost', g.map(x => x.g));
  g = await filter('items'); all = g.flatMap(x => x.items.map(i => i.n));
  ok(all.some(n => /Read scroll: Magic Missile/.test(n)) && !all.includes('Dagger'), 'Items: the Spell Scroll', all);
  g = await filter('passive'); all = g.flatMap(x => x.items.map(i => i.n));
  const pas = await ev(() => [...document.querySelectorAll('#btBottom .bt-act.info')].map(x => [x.querySelector('.a-name').textContent, x.getAttribute('onclick'), (x.querySelector('.bt-key') || { dataset: {} }).dataset.key || '']));
  ok(pas.length > 0 && pas.every(x => !x[1] && !x[2]), 'Passives: the features with no button, information only (no click, no key)', pas.slice(0, 4));
  ok(!all.includes('Sorcery Points') && !all.includes('Fireball'), 'Passives leave out the things that have their own button', all);
  ok(await ev(() => localStorage.getItem('soloDndBarFilter')) === 'passive', 'the filter is remembered');
  await ev(() => { Battle.filter = 'slots'; Battle.render(); }); await settled(p);
  all = (await bar()).flatMap(x => x.items.map(i => i.n));
  ok(all.includes('Fireball') && !all.includes('Fire Bolt'), 'the older Slots filter still works from code', all);

  // ---------- Custom ----------
  g = await filter('custom');
  ok(await ev(() => /Your own bar is empty/.test($('btBottom').textContent) && !!document.querySelector('#btBottom [onclick="Battle.arrange(true)"]')), 'Custom: empty at first, with an Arrange button');
  await ev(() => Battle.arrange(true)); await settled(p);
  const pick = n => ev(n => { const x = [...document.querySelectorAll('#btBottom .bt-bar .bt-act')].find(b => b.querySelector('.a-name').textContent === n); x.click(); }, n);
  ok(await ev(() => !Battle.armed && document.querySelectorAll('#btBottom .bt-bar .bt-act.info').length > 0), 'arranging shows every button, the passive ones too');
  await pick('Fireball'); await settled(p); await pick('Dash'); await settled(p); await pick('Shield'); await settled(p);
  ok(await ev(() => !Battle.armed && !Battle.turn().action), 'a click while arranging pins the button, it does not use it');
  ok(JSON.stringify(await ev(() => S.fx.hotbar.custom)) === JSON.stringify(['s:Fireball', 'std:dash', 's:Shield']), 'pinned in click order', await ev(() => S.fx.hotbar.custom));
  await ev(() => Battle.moveCustom('std:dash', -1)); await settled(p);
  await pick('Shield'); await settled(p);                                                         // a second click takes it off
  ok(JSON.stringify(await ev(() => S.fx.hotbar.custom)) === JSON.stringify(['std:dash', 's:Fireball']), 'moved left; clicked again: off', await ev(() => S.fx.hotbar.custom));
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))); await settled(p);
  ok(await ev(() => !Battle.arranging), 'Esc ends arranging');
  g = await bar();
  ok(g.length === 1 && g[0].items.map(i => i.n).join('|') === 'Dash|Fireball' && g[0].items[0].k === '1', 'Custom shows your buttons in your order, keys 1, 2…', g);
  // kept with the character: across a party switch and a reload
  await ev(() => { addAlly(); }); await settled(p);
  await ev(() => switchMember('pc-1')); await settled(p);
  ok(JSON.stringify(await ev(() => (S.fx.hotbar || {}).custom)) === JSON.stringify(['std:dash', 's:Fireball']), 'kept across a party switch');
  await ev(() => saveNow()); await p.reload(); await settled(p);
  await ev(() => { switchMember('pc-1'); showTab('play'); Battle.render(); }); await settled(p);
  ok(JSON.stringify(await ev(() => (S.fx.hotbar || {}).custom)) === JSON.stringify(['std:dash', 's:Fireball']), 'kept after a reload');
  ok(await ev(() => Battle.filter) === 'custom', 'the Custom filter comes back after a reload');
  // an older save (no S.fx.hotbar) loads: Custom is empty, no error
  await ev(d => { applyCharData(d, { keepShared: true }); Battle.render(); }, Object.assign({}, sorcerer, { fx: { on: {} } })); await settled(p);
  ok(await ev(() => /Your own bar is empty/.test($('btBottom').textContent)), 'an older save loads with an empty Custom bar');
  await ev(d => { applyCharData(d, { keepShared: true }); Battle.render(); }, sorcerer); await settled(p);
  ok(await ev(() => /Your own bar is empty/.test($('btBottom').textContent)), 'a save with no fx at all loads too');

  // ---------- details on hover and on keyboard focus ----------
  await filter('spells');
  const det = () => ev(() => { const d = $('btDetail'); return d && d.style.display !== 'none' ? d.textContent : ''; });
  const btnOf = n => ev(n => { const x = [...document.querySelectorAll('#btBottom .bt-act')].find(b => b.querySelector('.a-name').textContent === n); x.dataset.t = n; return true; }, n);
  await btnOf('Fireball'); await p.focus('#btBottom .bt-act[data-t="Fireball"]');
  let d = await det();
  ok(/Action/.test(d) && /150 feet/.test(d) && /DC 15 DEX/.test(d) && /8d6/.test(d) && !/Concentration/.test(d), 'focus: Fireball shows cost, range, save DC and damage', d);
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))); await settled(p);
  const nextName = await ev(() => document.activeElement.querySelector('.a-name').textContent);
  ok(nextName !== 'Fireball' && (await det()).includes(nextName), '→ moves the focus along the bar, and the box follows', nextName);
  await btnOf('Flame Blade'); await p.focus('#btBottom .bt-act[data-t="Flame Blade"]');
  d = await det(); ok(/Bonus Action/.test(d) && /Concentration/.test(d) && /Self/.test(d) && /\+7/.test(d), 'focus: Flame Blade shows Concentration, range Self and the spell attack', d);
  await ev(() => document.activeElement.blur()); await settled(p);
  ok(await det() === '', 'blur hides the box');
  await btnOf('Fire Bolt'); await p.hover('#btBottom .bt-act[data-t="Fire Bolt"]');
  d = await det(); ok(/120 feet/.test(d) && /\+7/.test(d) && /2d10/.test(d), 'hover: Fire Bolt shows range, to hit and damage', d);
  await p.mouse.move(5, 5); ok(await det() === '', 'moving away hides it');
  // B puts the focus on the bar; Tab then walks it instead of switching targets
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', bubbles: true })));
  ok(await ev(() => !!document.activeElement.closest('#btBottom .bt-act')) && (await det()) !== '', 'B focuses the bar and shows the details');
  const tgt0 = await ev(() => S.targetId); await p.keyboard.press('Tab'); await settled(p);
  ok(await ev(() => !!document.activeElement.closest('#btBottom .bt-act')) && await ev(() => S.targetId) === tgt0, 'Tab inside the bar moves the focus, not the target');
  // after a mouse click on a bar button, ] picks the next target (Tab only moves the focus, UI overhaul Phase 3, A11Y-02)
  await btnOf('Fire Bolt'); await p.click('#btBottom .bt-act[data-t="Fire Bolt"]'); await settled(p);
  const tg1 = await ev(() => S.targetId); await p.keyboard.press(']'); await settled(p);
  ok(await ev(() => S.targetId) !== tg1, 'after a click on the bar, ] switches the target', [tg1, await ev(() => S.targetId)]);
  await ev(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))); await settled(p);
  // the focus stays on the same button through a redraw
  await btnOf('Hold Person'); await p.focus('#btBottom .bt-act[data-t="Hold Person"]');
  await ev(() => { lastHTML.delete($('btBottom')); Battle.render(); }); await settled(p);
  ok(await ev(() => document.activeElement.querySelector('.a-name') && document.activeElement.querySelector('.a-name').textContent) === 'Hold Person' && /DC 15 WIS/.test(await det()), 'focus and details survive a redraw');
  // a greyed-out button says why
  await ev(() => { Battle.turn().action = true; Battle.render(); }); await settled(p);
  await btnOf('Hold Person'); await p.focus('#btBottom .bt-act[data-t="Hold Person"]');
  ok(/Can't:/.test(await det()), 'a greyed-out button says why in the box', await det());
  await ev(() => document.activeElement.blur());

  // ---------- class resources above the bar ----------
  ok(await ev(() => /Sorcery Points 4\/5/.test(($('btBottom').querySelector('.bt-res-line') || {}).textContent || '')), 'the class resources left show above the bar');

  // ---------- a monster's turn: its options, grouped by cost, no filters ----------
  await ev(() => { const i = S.combat.order.findIndex(o => !isMemberId(o.id)); S.combat.turn = i; Battle.render(); }); await settled(p);
  g = await bar();
  ok(!(await ev(() => !!document.querySelector('#btBottom .bt-filters'))) && g.length && g.every(x => /Action|Free/.test(x.g)), 'a monster turn: grouped by cost, no filters', g.map(x => x.g));
  ok(await ev(() => { const x = document.querySelector('#btBottom .bt-act[data-uid]'); x.focus(); return /Goblin/.test(($('btDetail') || {}).textContent || ''); }), 'a monster button has details too');
  await ev(() => document.activeElement.blur());
  await ev(() => { endCombat(); }); await settled(p);
  ok(await ev(() => !$('btDetail') || $('btDetail').style.display === 'none'), 'the box is gone when the fight ends');

  // ---------- on the grid: arrows after a mouse click still move the token; after B they walk the bar ----------
  const q = await settled.page(b, { grid: true }); q.on('pageerror', e => errs.push('PAGEERR(grid) ' + e.message));
  await q.setViewport({ width: 1600, height: 1000 });
  await q.goto(`file://${ROOT}/index.html`); await q.evaluate(() => localStorage.clear()); await q.reload(); await settled(q);
  await q.evaluate(d => { applyCharData(d); saveNow(); showTab('play');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); S.enemies.forEach(e => { e.hp = e.maxHp = 300; });
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer);
    const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; Battle.setFilter('passive'); }, sorcerer);
  await settled(q);
  const tokQ = () => q.evaluate(() => JSON.stringify(BattleMap.state().tokens[String(P.activeId)]));
  ok(await q.evaluate(() => BattleMap.on() && !!document.querySelector('#btBottom .bt-act.info')), 'grid page: the map is on and the bar is there');
  await q.click('#btBottom .bt-act.info'); await settled(q);
  const g0 = JSON.parse(await tokQ()); await q.keyboard.press('ArrowRight'); await settled(q);
  ok(JSON.parse(await tokQ()).x === g0.x + 1, 'after clicking a bar button, → still moves the token', [g0, await tokQ()]);
  await q.keyboard.press('b'); await settled(q);
  const f0 = await q.evaluate(() => document.activeElement.dataset.uid), g1 = await tokQ();
  await q.keyboard.press('ArrowRight'); await settled(q);
  ok(await tokQ() === g1 && await q.evaluate(() => document.activeElement.dataset.uid) !== f0, 'after B, → walks the bar and leaves the token', [f0, g1]);
  await q.close();

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
