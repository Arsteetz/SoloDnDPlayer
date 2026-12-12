// Undo on Play (js/undo.js). Run: node tests/undo.test.js
//   1. one action back: HP, enemies, the fight's turn, the log      2. again and again, and the button
//   3. the map (tokens) and the journal day come back too      4. typing in a field is a step; Ctrl+Z leaves text fields alone
//   5. nothing to undo: the button is off; loading after an undo does not add a step
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev0 = (f, ...a) => p.evaluate(f, ...a);
  // the copy is taken when the browser is idle: let it happen before looking
  const ev = async (f, ...a) => { const r = await ev0(f, ...a); await ev0(() => new Promise(res => requestIdleCallback(() => res(), { timeout: 1000 }))).catch(() => {}); return r; };
  // an undo reloads the page
  const undo = async () => { await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await new Promise(r => setTimeout(r, 700)); await settled(p); };
  const state = () => ev(() => ({ hp: $('charHP').value, foes: S.enemies.map(e => `${e.name}:${e.hp}`).join(), active: S.combat.active, turn: S.combat.turn, round: S.combat.round, lines: $('log').children.length, last: ($('log').lastElementChild || {}).textContent, count: Undo.count(), btn: $('undoBtn').disabled }));

  let r = await ev(async () => {
    applyCharData({ version: 3, name: 'Vex', level: '3', className: 'Fighter', hp: '30', maxHp: '30', ac: '16', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, autoHP: false });
    saveNow(); await settled(); Undo.flush(); return { count: Undo.count(), btn: $('undoBtn').disabled };
  });
  ok(r.count >= 1 && !r.btn, 'a change makes Undo available', r);
  // ---------- 1 ----------
  const s0 = await ev(async () => { $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy(); await settled(); Undo.flush();
    startCombat(); clearTimeout(autoTimer); await settled(); Undo.flush(); return null; });
  const before = await state();
  await ev(async () => { $('hpDelta').value = 7; applyHPChange(-1); await settled(); Undo.flush(); });
  const hit = await state();
  ok(hit.hp === '23' && hit.lines > before.lines, 'damage taken and logged', [hit.hp, hit.last]);
  await undo();
  let now = await state();
  ok(now.hp === before.hp && now.lines === before.lines && now.foes === before.foes && now.active && now.turn === before.turn, 'Undo puts back HP and the log, keeps the fight', { before, now });
  ok(now.count === before.count, 'the undone step is gone from the list', [before.count, now.count]);
  // ---------- 2: again and again ----------
  await undo(); now = await state();
  ok(!now.active && now.foes === before.foes, 'a second Undo takes back the start of the fight', now);
  await undo(); now = await state();
  ok(now.foes === '' && now.hp === '30', 'a third Undo takes back the enemies', now);
  r = await ev(() => $('undoBtn').title);
  ok(/^Undo \(play\): /.test(r), 'the button names the step it undoes (and its scope, NP-11)', r);

  // ---------- 3: the map and the journal day ----------
  r = await ev(async () => {
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy(); await settled();
    if (!BattleMap.on()) BattleMap.toggle(); await settled();
    const k = Object.keys(BattleMap.state().tokens)[0]; return { k, pos: JSON.stringify(BattleMap.state().tokens[k]), day: Journal.today() };
  });
  const tokKey = r.k, pos0 = r.pos;
  await ev(async k => { const t = BattleMap.state().tokens[k]; t.x += 3; BattleMap._.save(); await settled(); Undo.flush(); Journal.nextDay(); await settled(); }, tokKey);
  r = await ev(k => ({ pos: JSON.stringify(BattleMap.state().tokens[k]), day: Journal.today() }), tokKey);
  ok(r.pos !== pos0 && r.day === 2, 'a token moved and a new day started', r);
  await undo();
  r = await ev(k => ({ pos: JSON.stringify(BattleMap.state().tokens[k]), day: Journal.today(), badge: $('journalDayBadge').textContent }), tokKey);
  ok(r.day === 1 && r.badge === 'Day 1', 'Undo takes back the new day', r);
  await undo();
  r = await ev(k => ({ pos: JSON.stringify((BattleMap.state().tokens || {})[k]) }), tokKey);
  ok(r.pos === pos0, 'and the token move before it', [r.pos, pos0]);

  // ---------- 4: typing ----------
  const c0 = await ev(() => Undo.count());
  await p.click('#charName', { clickCount: 3 }).catch(() => {});
  await ev(async () => { showTab('character'); CharSheet.edit(true); await settled(); });   // the name is read-only until Edit sheet (Character-Tab-Redesign Phase 3)
  await p.focus('#charName'); await p.keyboard.type('X');
  await ev(async () => { await new Promise(r => setTimeout(r, 400)); await settled(); Undo.flush(); });
  r = await ev(() => ({ name: $('charName').value, count: Undo.count() }));
  ok(r.name.endsWith('X') && r.count === c0 + 1, 'typing in a field is one step', r);
  // Ctrl+Z in the field is the field's own undo, not the app's
  await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control'); await settled(p);
  r = await ev(() => ({ name: $('charName').value, nav: performance.getEntriesByType('navigation').length }));
  ok(!r.name.endsWith('X'), 'Ctrl+Z in a text field undoes the typing there only', r);
  await ev(async () => { await new Promise(r => setTimeout(r, 400)); await settled(); Undo.flush(); });
  // Ctrl+Z outside a field is the app's Undo
  const c1 = await ev(() => { document.activeElement.blur(); showTab('play'); return Undo.count(); });
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), (async () => { await p.keyboard.down('Control'); await p.keyboard.press('z'); await p.keyboard.up('Control'); })()]);
  await settled(p); await new Promise(r => setTimeout(r, 700));
  r = await ev(() => Undo.count());
  ok(r === c1 - 1, 'Ctrl+Z outside a text field is Undo', [c1, r]);

  // ---------- 5 ----------
  for (let k = 0; k < 60 && await ev(() => Undo.count()) > 0; k++) await undo();
  r = await ev(() => ({ count: Undo.count(), btn: $('undoBtn').disabled, went: Undo.undo() }));
  ok(r.count === 0 && r.btn && r.went === false, 'at the first copy there is nothing more to undo', r);
  // the copies stay small: a log that only grew stores its new lines
  r = await ev(async () => {
    for (let i = 0; i < 5; i++) { logMsg('x'.repeat(50) + i); await settled(); Undo.flush(); }
    const list = JSON.parse(sessionStorage.getItem('soloDndUndo')); const e = JSON.parse(sessionStorage.getItem('soloDndUndo:' + list[list.length - 1]));
    return { app: e.v.soloDndLog && 'app' in e.v.soloDndLog, len: JSON.stringify(e).length };
  });
  ok(r.app && r.len < 2000, 'a step that adds a log line stores only that line', r);

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
