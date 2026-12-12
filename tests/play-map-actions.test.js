// The Play screen (Product Definition, Play): the map stays hidden until you open it or a fight starts; the Attacks,
// Features and Spells bar uses the combat bar's layout (Action | Bonus Action | Reaction, filters, detail boxes);
// 🧝 New Character, 👥 Characters and ✨ Spells live on the Character tab.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');   // the SoloPlay folder, wherever it is
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b, { grid: true }); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { errs.push('DIALOG ' + d.message().slice(0, 60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };
  const answer = async () => { for (let i = 0; i < 10; i++) { await settled(p); const open = await ev(() => $('modalOverlay').style.display === 'flex'); if (!open) continue;
    await ev(() => { if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const cbs = [...document.querySelectorAll('.skill-modal-cb')].filter(c => !c.disabled); if (cbs.length) { const n = parseInt(document.querySelector('#modalContent strong').textContent) || 1; cbs.slice(0, n).forEach(c => c.click()); $('btnConfirmSkills').click(); } }); } };
  const playMap = () => ev(() => !!document.querySelector('#playMapSlot .bm'));
  const anyMap = () => ev(() => !!document.querySelector('#playMapSlot .bm, #btMapSlot .bm'));

  await ev(() => { $('charName').value = 'Brakka'; ABILS.forEach((a, i) => $(`stat${cap(a)}`).value = [16, 14, 14, 8, 10, 10][i]); $('charClass').value = 'Fighter'; handleClassChange(); });
  const s = ev(() => syncFeatures()); await answer(); await s;
  await ev(() => { S.weapons = [{ id: 901, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; showTab('play'); renderPlay(); }); await settled(p);

  // ---------- the map waits until it is needed ----------
  ok(!(await playMap()) && await ev(() => !BattleMap.on()), 'a new player: no map on the Play screen');
  ok(await ev(() => !!document.querySelector('#combatBar .bm-toggle.ghost')), 'the 🗺️ Map button is there to open it');
  ok(await ev(() => BattleMap.feet({ id: 1 }, 'pc-1') === null), 'a hidden map gives no distances (the cards use their own)');
  const addGoblin = () => ev(() => { S.enemies = []; $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); S.enemies.forEach(e => { e.hp = e.maxHp = 300; }); });
  await addGoblin();
  await ev(() => { startCombat(); clearTimeout(autoTimer); Battle.render(); }); await settled(p);
  ok(await ev(() => !!document.querySelector('#btMapSlot .bm') && BattleMap.on()), 'a fight starts: the grid opens by itself');
  await ev(() => { clearTimeout(autoTimer); endCombat(); renderPlay(); }); await settled(p);
  ok(!(await anyMap()) && await ev(() => !BattleMap.on()), 'the fight ends: the map closes again (you had not opened it)');
  await ev(() => { BattleMap.toggle(); }); await settled(p);
  ok(await playMap() && await ev(() => !!document.querySelector('#combatBar .bm-toggle.on')), '🗺️ Map opens it on the Play screen');
  await p.reload(); await settled(p); await ev(() => { showTab('play'); renderPlay(); }); await settled(p);
  ok(await playMap(), 'opened, it stays open after a reload');
  await addGoblin();
  await ev(() => { startCombat(); clearTimeout(autoTimer); Battle.render(); }); await settled(p);
  ok(await ev(() => !!document.querySelector('#btMapSlot .bm')), 'a map you opened stays in the fight');
  await ev(() => { clearTimeout(autoTimer); endCombat(); renderPlay(); }); await settled(p);
  ok(await playMap(), 'and stays open after it');
  await ev(() => { BattleMap.toggle(); }); await settled(p);
  ok(!(await playMap()), '🗺️ Map closes it again');
  // ✕ in a fight: the next fight is gridless (remembered), and the map is not opened on the Play screen
  await addGoblin();
  await ev(() => { startCombat(); clearTimeout(autoTimer); Battle.render(); BattleMap.toggle(); }); await settled(p);
  ok(!(await anyMap()) && await ev(() => BattleMap.all().on === false), '✕ in a fight hides the grid');
  await ev(() => { clearTimeout(autoTimer); endCombat(); }); await addGoblin();
  await ev(() => { startCombat(); clearTimeout(autoTimer); Battle.render(); }); await settled(p);
  ok(!(await anyMap()), 'the next fight remembers it (cards only)');
  await ev(() => { BattleMap.toggle(); }); await settled(p);
  ok(await ev(() => !!document.querySelector('#btMapSlot .bm') && BattleMap.all().on === true), '🗺️ Map in the fight brings the grid back');
  await ev(() => { clearTimeout(autoTimer); endCombat(); renderPlay(); }); await settled(p);
  ok(!(await anyMap()), 'and the Play screen is map-free again after that fight');
  // an older save (before G.explore): it loads, fights still use its grid choice, the Play screen starts without the map
  await ev(() => { const g = JSON.parse(localStorage.getItem('soloDndMap')); delete g.explore; g.on = true; localStorage.setItem('soloDndMap', JSON.stringify(g)); });
  await p.reload(); await settled(p); await ev(() => { showTab('play'); renderPlay(); }); await settled(p);
  ok(!(await playMap()) && await ev(() => BattleMap.all().on === true && Object.keys(BattleMap.all().maps).length >= 1), 'an older map save loads: grid on for fights, hidden on the Play screen');

  // ---------- the Play screen's bar ----------
  const bar = await ev(() => ({
    groups: [...document.querySelectorAll('#actionsBar .bt-group')].map(g => g.className.match(/g-(\w+)/)[1]),
    sword: (document.querySelector('#actionsBar .bt-act[data-uid="w:901"]') || {}).closest ? document.querySelector('#actionsBar .bt-act[data-uid="w:901"]').closest('.bt-group').className : '',
    wind: [...document.querySelectorAll('#actionsBar .bt-act')].filter(x => /Second Wind/.test(x.innerText)).map(x => x.closest('.bt-group').className).join(),
    filters: [...document.querySelectorAll('#actionsBar .bt-filter')].map(x => x.textContent).join('|'),
    dash: [...document.querySelectorAll('#actionsBar .bt-act')].some(x => /Dash/.test(x.innerText)),
    old: document.querySelectorAll('#actionsBar .action-group').length
  }));
  ok(bar.groups.slice(0, 3).join() === 'action,bonus,reaction', 'grouped by cost: Action | Bonus Action | Reaction first', bar.groups.join());
  ok(/g-action/.test(bar.sword) && /g-bonus/.test(bar.wind), 'the Longsword is under Action, Second Wind under Bonus Action', JSON.stringify([bar.sword, bar.wind]));
  ok(bar.filters === 'All|Common|Spells|Items|Passives|Custom', 'the combat bar\'s filters', bar.filters);
  ok(!bar.dash && !bar.old, 'outside a fight: no Dash/Dodge buttons, and the old Attacks/Features rows are gone');
  await ev(() => { document.querySelector('#actionsBar .bt-filter:nth-of-type(3)').click(); }); await settled(p);   // Spells
  ok(await ev(() => Battle.filter === 'spells' && !document.querySelector('#actionsBar .bt-act[data-uid="w:901"]')), 'the Spells filter hides the weapons');
  await ev(() => { Battle.setFilter('all'); renderActions(); }); await settled(p);
  const btn = await p.$('#actionsBar .bt-act[data-uid="w:901"]'); await btn.hover(); await settled(p);
  ok(await ev(() => { const d = $('btDetail'); return !!d && d.style.display === 'block' && /Longsword/.test(d.innerText) && /To hit/.test(d.innerText); }), 'hovering a button shows its detail box');
  await ev(() => document.querySelector('#actionsBar .bt-act[data-uid="w:901"]').focus()); await settled(p);
  ok(await ev(() => /Longsword/.test($('btDetail').innerText) && $('btDetail').style.display === 'block'), 'so does keyboard focus');
  const n0 = await ev(() => $('log').children.length);
  await ev(() => document.querySelector('#actionsBar .bt-act[data-uid="w:901"]').click()); await settled(p);
  ok(await ev(n => [...$('log').children].slice(n).some(x => /Longsword/.test(x.innerText)), n0), 'clicking the Longsword rolls the attack at once, as before');

  // ---------- the Character tab holds the character buttons and Spells ----------
  ok(await ev(() => !document.querySelector('.header-controls .bld-open') && !document.querySelector('.header-controls #btnCharacters')), 'New Character and Characters are off the header (and the Play tab)');
  ok(await ev(() => !!document.querySelector('#tab-character .char-tools .bld-open') && $('btnCharacters') && $('btnCharacters').closest('#tab-character')), 'they are on the Character tab');
  ok(await ev(() => !document.querySelector('.tab-btn[data-tab="spells"]')), 'Spells has no tab of its own');
  await ev(() => { showTab('character'); $('charTab-spells').click(); }); await settled(p);
  ok(await ev(() => !$('charPanel-spells').hidden && $('charPanel-sheet').hidden && $('charTab-spells').getAttribute('aria-selected') === 'true' && document.querySelector('.tab-btn.active').dataset.tab === 'character'), 'the Spells sub-tab opens the spells page, with Character still the lit tab');
  await ev(() => $('charTab-sheet').click()); await settled(p);
  ok(await ev(() => $('tab-character').classList.contains('active') && !$('charPanel-sheet').hidden), 'Sheet goes back');

  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('TEST CRASHED', e); process.exit(1); });
