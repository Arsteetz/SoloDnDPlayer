// UI and Accessibility Overhaul, Phase 3: the combat screen (UI-05) with NP-08, A11Y-02, A11Y-08, A11Y-10.
// Run: node tests/combat-overhaul.test.js [app folder]   (the layout itself: tests/combat-screen.test.js)
//   1. a fresh browser: monsters play themselves (the foes act with no input); a browser with a sheet keeps its choice
//   2. a fight starts with the focus on the hotbar's first usable button, and "Round 1: …'s turn" is read out
//   3. Tab always moves the focus; [ and ] change the target; the hint bar says so and gives the hit chance as text
//   4. a keyboard-only turn: pick an attack, pick a target, attack, end the turn, with no mouse
//   5. hotbar names say the cost and why a button is greyed out (aria-disabled); budget chips in words; filter chips are tabs, 24 px
//   6. the rail lists Party and Enemies with AC, HP and conditions (the map's text equivalent); a row targets its foe;
//      the map is an image with a label; Shift + an arrow moves the target's token
//   7. Keyboard shortcuts off (DM tools settings): no number badges, Space / D / 1 / ] do nothing, Esc still cancels
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(fn).catch(() => false)) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
  const fresh = async () => { await p.goto(`file://${ROOT}/index.html`); await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/index.html`); await settled(p); };
  const foes = (list) => ev(l => { showTab('play'); l.forEach(([n, c]) => { $('newEnemyName').value = n; onEnemyNameInput(); $('newEnemyCount').value = c; addEnemy(); }); }, list);
  const hero = () => ev(() => { $('charName').value = 'Aldric'; $('charClass').value = 'Fighter'; $('charMaxHP').value = 40; $('charHP').value = 40; $('charAC').value = 18;
    S.weapons = [{ id: 1, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'slashing', range: 'melee', proficient: true }]; $('statStr').value = 16; saveData(); });
  const heroTurn = () => ev(() => { clearTimeout(autoTimer); const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; Battle.render(); });
  const active = () => ev(() => { const a = document.activeElement; return a === document.body ? 'body' : (a.id || a.className || a.tagName) + ' ' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 50); });

  // ---------- 1: monsters play themselves on a fresh browser ----------
  await fresh();
  await ev(() => { const o = JSON.parse(localStorage.getItem('soloDndOnboarding') || '{}'); o.skip = true; localStorage.setItem('soloDndOnboarding', JSON.stringify(o)); });
  ok(await ev(() => P.autoMonsters === true), 'a fresh browser: monsters play themselves (NP-08)');
  await hero(); await foes([['Goblin Warrior', 2]]);
  // fearless: a goblin that rolls "Panics and flees" (1 in 20) would run off and end the fight before the hero's turn comes round
  await ev(() => { S.enemies.forEach(e => { e.fearless = true; }); startCombat(); if (S.combat.order[S.combat.turn].id === P.activeId) Battle.endTurn();   // the hero's own turn is ended by hand; the foes' are not
    window.__nt = 0; const nt = window.nextTurn; window.nextTurn = function () { window.__nt++; return nt.apply(this, arguments); }; });
  await settled(p);
  ok(await ev(() => /Monsters play themselves/.test(document.querySelector('#battle .bt-automon').textContent) && document.querySelector('#battle .bt-automon input').checked), 'the battle bar says "Monsters play themselves", ticked');
  ok(await waitFor(() => S.combat.order[S.combat.turn].id === P.activeId && window.__nt >= 1, 12000), 'the foes take their turns with no input, then it is the hero\'s turn', await ev(() => [S.combat.round, S.combat.turn, window.__nt]));
  await ev(() => endCombat()); await settled(p);
  await p.reload(); await settled(p);
  ok(await ev(() => P.autoMonsters === true), 'the choice is kept by the party save');
  await ev(() => { setAutoMonsters(false); saveData(); }); await p.reload(); await settled(p);
  ok(await ev(() => P.autoMonsters === false), 'turned off, it stays off after a reload');
  // an older browser with a sheet but no party save yet: no change for it
  await ev(() => { const s = localStorage.getItem('soloDndSave'); localStorage.clear(); localStorage.setItem('soloDndSave', s); }); await p.reload(); await settled(p);
  ok(await ev(() => P.autoMonsters === false), 'a browser that already had a sheet keeps "you play the monsters"');

  // ---------- 2: the fight starts on the hotbar, and it is read out ----------
  await fresh();
  await ev(() => { localStorage.setItem('soloDndOnboarding', JSON.stringify({ skip: true })); }); await p.reload(); await settled(p);
  await hero(); await foes([['Ogre', 1], ['Goblin Warrior', 1]]);
  await ev(() => { setAutoMonsters(false); document.activeElement.blur(); startCombat(); clearTimeout(autoTimer); });
  await settled(p); await new Promise(r => setTimeout(r, 100));
  ok(await ev(() => !!document.activeElement.closest('#btBottom .bt-bar') && document.activeElement.getAttribute('aria-disabled') !== 'true'), 'the focus is on the hotbar\'s first usable button', await active());
  ok(await ev(() => /Round 1: .+'s turn/.test($('srAnnounce').textContent)), 'the announcer reads "Round 1: …\'s turn"', await ev(() => $('srAnnounce').textContent.slice(-120)));

  // ---------- 3: Tab, [ and ], the hint bar ----------
  await heroTurn(); await settled(p);
  await ev(() => document.activeElement.blur());
  const tg0 = await ev(() => S.targetId);
  await p.keyboard.press('Tab');
  ok(await ev(() => S.targetId) === tg0 && await active() !== 'body', 'Tab with nothing focused moves the focus and leaves the target alone (A11Y-02)', await active());
  await ev(() => document.activeElement.blur());
  await p.keyboard.press(']'); const tg1 = await ev(() => S.targetId);
  await p.keyboard.press('['); const tg2 = await ev(() => S.targetId);
  ok(tg1 !== tg0 && tg2 === tg0, '] picks the next target, [ the one before', [tg0, tg1, tg2]);
  await ev(() => { Battle.help = true; Battle.render(); }); await settled(p);
  ok(await ev(() => /\[ and \]/.test($('btHelp').textContent) && /Tab \/ Shift\+Tab/.test($('btHelp').textContent)), 'the Keys help names [ and ] and says Tab moves the focus');
  await ev(() => { Battle.help = false; Battle.render(); });

  // ---------- 4: a keyboard-only turn ----------
  await ev(() => Battle.focusBar()); await settled(p);
  // walk the bar with the arrow keys to the Longsword
  for (let i = 0; i < 20 && !/Longsword/.test(await active()); i++) await p.keyboard.press('ArrowRight');
  ok(/Longsword/.test(await active()), 'the arrow keys walk the bar to the Longsword', await active());
  await p.keyboard.press('Enter'); await settled(p);
  ok(await ev(() => !!Battle.armed), 'Enter picks the attack');
  const hint = await ev(() => document.querySelector('#battle .bt-banner.armed').textContent.replace(/\s+/g, ' '));
  ok(/Longsword ready\. \d+% to hit .+, \d+ to \d+ slashing\./.test(hint) && /\[ \] change the target/.test(hint), 'the hint bar gives the hit chance as text and the keys', hint);
  await p.keyboard.press(']'); await settled(p);
  // by the log line's name, not S.targetId: a killing blow rightly moves the target on to the next foe
  const want = await ev(() => S.enemies.find(e => e.id === S.targetId).name), n0 = await ev(() => $('log').children.length);
  await p.keyboard.press('Enter'); await settled(p);
  ok(await ev((n, w) => [...$('log').children].slice(n).some(x => x.textContent.includes(`Longsword → ${w}`)), n0, want), 'Enter on the picked attack strikes the target', await ev(n => [...$('log').children].slice(n).map(x => x.textContent.slice(0, 60)), n0));
  // Tab to End turn and press it
  const turn0 = await ev(() => S.combat.turn);
  for (let i = 0; i < 40 && !/bt-end/.test(await active()); i++) await p.keyboard.press('Tab');
  ok(/bt-end/.test(await active()), 'Tab reaches End turn', await active());
  ok(await ev(() => document.activeElement.getAttribute('aria-keyshortcuts') === 'Space'), 'End turn says its shortcut (aria-keyshortcuts="Space")');
  await p.keyboard.press('Enter'); await settled(p);
  ok(await ev(() => S.combat.turn) !== turn0, 'Enter on End turn ends the turn');

  // ---------- 5: hotbar names, budget chips, filter tabs ----------
  await heroTurn(); await settled(p);
  ok(/^● Action: (ready|used|\d attacks? left) \| ▲ Bonus: (ready|used) \| ◆ Reaction: (ready|used)$/.test(await ev(() => [...document.querySelectorAll('#btBottom .bt-mark')].map(m => m.textContent.replace(/\s+/g, ' ').trim()).join(' | '))), 'budget chips in words, with their shapes', await ev(() => [...document.querySelectorAll('#btBottom .bt-mark')].map(m => m.textContent.trim())));
  await ev(() => { S.combat.turn = (S.combat.turn + 1) % S.combat.order.length; clearTimeout(autoTimer); Battle.render(); }); await settled(p);
  const ls = await ev(() => { const b = [...document.querySelectorAll('#btBottom .bt-act')].find(x => /^Longsword/.test(x.getAttribute('aria-label'))); return b ? [b.getAttribute('aria-label'), b.getAttribute('aria-disabled')] : null; });
  // a foe's turn played by hand fills the bar with its attacks: look at a hero's button on the Play bar instead
  await heroTurn(); await ev(() => { Battle.turn().action = true; Battle.render(); }); await settled(p);
  const dodge = await ev(() => { const b = [...document.querySelectorAll('#btBottom .bt-act')].find(x => /^Dodge/.test(x.getAttribute('aria-label'))); return b ? [b.getAttribute('aria-label'), b.getAttribute('aria-disabled')] : null; });
  ok(dodge && /^Dodge, Action, .*unavailable: Action already used this turn/.test(dodge[0]) && dodge[1] === 'true', 'a greyed-out button says its cost and why (aria-disabled, still focusable)', [dodge, ls]);
  ok(await ev(() => { const b = [...document.querySelectorAll('#btBottom .bt-act.blocked .a-name')][0]; if (!b) return false; const c = getComputedStyle(b).color; return c === 'rgb(161, 161, 170)' && getComputedStyle(b.closest('.bt-act')).opacity === '1'; }), 'its words stay readable (#a1a1aa, not faded)');
  ok(await ev(() => document.querySelector('#btBottom .bt-key') && [...document.querySelectorAll('#btBottom .bt-act[aria-keyshortcuts]')].length > 0), 'number badges and aria-keyshortcuts while shortcuts are on');
  const tabs = await ev(() => { const l = document.querySelector('#btBottom [role="tablist"]'); const t = [...l.querySelectorAll('[role="tab"]')]; return { n: t.length, sel: t.filter(x => x.getAttribute('aria-selected') === 'true').map(x => x.textContent), stops: t.filter(x => x.tabIndex === 0).length, h: Math.min(...t.map(x => x.getBoundingClientRect().height)) }; });
  ok(tabs.n === 6 && tabs.sel.length === 1 && tabs.stops === 1 && tabs.h >= 24, 'the filter chips are one tablist, one tab stop, at least 24 px tall', tabs);
  await ev(() => document.querySelector('#btBottom [role="tab"][aria-selected="true"]').focus());
  const f0 = await ev(() => Battle.filter);
  await p.keyboard.press('ArrowRight'); await settled(p); await new Promise(r => setTimeout(r, 50));
  ok(await ev(() => Battle.filter) !== f0 && await ev(() => document.activeElement.getAttribute('role') === 'tab' && document.activeElement.getAttribute('aria-selected') === 'true'), 'the right arrow picks the next filter and the focus stays on it', [f0, await ev(() => Battle.filter), await active()]);
  await ev(() => Battle.setFilter('all'));
  ok(await ev(() => [...document.querySelectorAll('#battle .bt-ctl')].every(x => x.getBoundingClientRect().width >= 24 && x.getBoundingClientRect().height >= 24 && x.getAttribute('aria-label'))), 'the party card\'s small buttons are 24 px and named');

  // ---------- 6: the rail, the map ----------
  await ev(() => { S.enemies.forEach(e => { e.hp = e.maxHp; }); S.enemies[0].conditions = { prone: true }; Battle.render(); }); await settled(p);
  const rail = await ev(() => ({ h: [...document.querySelectorAll('#btParty h2')].map(x => x.textContent), rows: [...document.querySelectorAll('#btParty .bt-foe')].map(x => x.getAttribute('aria-label')) }));
  ok(rail.h.join() === 'Party,Enemies' && rail.rows.length === 2 && rail.rows.every(r => /^[^,]+, AC \d+, \d+\/\d+, (.+, )?enemy/.test(r)) && rail.rows.some(r => /Prone/.test(r)), 'the rail lists Party and Enemies with AC, HP and conditions', rail);
  const other = await ev(() => S.enemies.find(e => e.id !== S.targetId).id);
  await p.click(`#btParty .bt-foe[data-foe="${other}"]`); await settled(p);
  ok(await ev(() => S.targetId) === other && await ev(i => /your target/.test(document.querySelector(`#btParty .bt-foe[data-foe="${i}"]`).getAttribute('aria-label')), other), 'a click on a row targets that foe, and the row says so');
  await ev(() => { if (!BattleMap.on()) BattleMap.toggle(); }); await settled(p);
  ok(await ev(() => $('bmBoard').getAttribute('role') === 'img' && /Enemies list/.test($('bmBoard').getAttribute('aria-label'))), 'the map is an image with a label that points to the rail');
  const pos = () => ev(() => { const t = document.querySelector(`.bm-tok[data-key="e:${S.targetId}"]`); return t ? t.style.left + ',' + t.style.top : null; });
  const p0 = await pos();
  await ev(() => document.activeElement.blur()); await p.keyboard.down('Shift'); await p.keyboard.press('ArrowDown'); await p.keyboard.up('Shift'); await settled(p);
  ok(p0 && await pos() !== p0, 'Shift + an arrow key moves the target\'s token (the keyboard way to drag it)', [p0, await pos()]);
  await ev(() => { document.body.classList.add('dm-player-view'); Battle.render(); }); await settled(p);
  ok(await ev(() => [...document.querySelectorAll('#btParty .bt-foe')].every(x => !/\d+\/\d+/.test(x.getAttribute('aria-label')) && /, (Unhurt|Hurt|Bloodied|Near death|down|fled|gone)\b/.test(x.getAttribute('aria-label')))), 'Player view: the rail gives a health word, not the numbers');
  await ev(() => { document.body.classList.remove('dm-player-view'); Battle.render(); });

  // ---------- 7: Keyboard shortcuts off ----------
  await ev(() => { SoloDM.show(); document.querySelector('[data-act="settings"]').click(); }); await settled(p);
  ok(await ev(() => !!$('shortcutsOn') && $('shortcutsOn').checked), 'DM tools settings have a Keyboard shortcuts switch, on');
  await ev(() => $('shortcutsOn').click()); await ev(() => SoloDM.close()); await settled(p);
  ok(await ev(() => localStorage.getItem('soloDndShortcuts') === 'off' && !document.querySelector('#btBottom .bt-key') && !document.querySelector('#btBottom [aria-keyshortcuts]')), 'off: no number badges and no aria-keyshortcuts');
  await heroTurn(); await settled(p); await ev(() => document.activeElement.blur());
  const st0 = await ev(() => JSON.stringify([S.combat.turn, S.targetId, !!Battle.armed, document.body.classList.contains('dm-open')]));
  for (const k of [' ', 'd', '1', ']', 'b', '?']) await p.keyboard.press(k);
  await settled(p);
  ok(await ev(() => JSON.stringify([S.combat.turn, S.targetId, !!Battle.armed, document.body.classList.contains('dm-open')])) === st0 && await ev(() => !Battle.help), 'off: Space, D, 1, ], B and ? do nothing', [st0, await ev(() => [S.combat.turn, S.targetId, !!Battle.armed, Battle.help])]);
  await ev(() => { Battle.arm('weapon', 1); }); await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => !Battle.armed), 'off: Esc still cancels a picked attack');
  await ev(() => setShortcuts(true)); await settled(p);
  ok(await ev(() => !!document.querySelector('#btBottom .bt-key')), 'back on: the badges are back');

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
