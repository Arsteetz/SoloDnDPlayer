// Delete All Data (js/state.js clearSaveData). Run: node tests/delete-all.test.js
//   1. the confirm lists what goes and suggests a backup; Cancel changes nothing
//   2. OK deletes every app key, the map pictures and the Undo copies, keeps the settings, and the page starts empty
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = []; let answer = false, asked = '';
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { asked = d.message(); return answer ? d.accept() : d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const DATA = ['soloDndEngineGame', 'soloDndSolo', 'soloDndSettings', 'soloDndModules', 'srd.contentPacks', 'soloDndFightRequest', 'soloDndCampaignParty'];
  const SETTINGS = { soloDndPacksOn: '{"all":true}', soloDndClassic: '1', soloDndBattleLog: '0', soloDndSoloUi: '{"open":true}', soloDndFlowUi: '{"open":false,"dc":20}', soloDndBarFilter: 'passive', soloDndLastBackup: '2026-12-01T00:00:00.000Z' };
  await ev(async (pic, data, settings) => {
    $('charName').value = 'Vex'; renderPlay(); saveNow(); logMsg('🗡️ Delete test line'); Journal.nextDay();
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy();
    await BattleMap.setImage(pic);
    data.forEach(k => localStorage.setItem(k, '"marker"'));
    Object.keys(settings).forEach(k => localStorage.setItem(k, settings[k]));
    sessionStorage.setItem('soloDndUndo', '[1,2]'); sessionStorage.setItem('soloDndUndo:1', '{}');
    await settled(); saveNow();
  }, PIC, DATA, SETTINGS);
  const snap = () => ev(async () => ({ ls: JSON.stringify(Object.keys(localStorage).sort().map(k => [k, localStorage.getItem(k)])), pics: (await mapPictures('readonly', s => s.getAllKeys())).length }));
  const before = await snap();
  ok(before.pics === 1 && /soloDndMap/.test(before.ls) && /soloDndParty/.test(before.ls), 'set up: party, map, picture and Adventure data exist', before.pics);

  // ---------- 1 ----------
  answer = false;
  const r1 = await ev(() => clearSaveData());
  const after1 = await snap();
  ok(r1 === false && after1.ls === before.ls && after1.pics === 1, 'Cancel deletes nothing');
  ok(['characters', 'journal', 'maps', 'map pictures', 'solo DM journal', 'Adventure', 'worlds', 'content packs', 'Kept', 'pack switches', 'Full Backup'].every(w => asked.includes(w)), 'the confirm lists what is deleted, what is kept and suggests a backup', asked);

  // ---------- 2 ----------
  answer = true;
  // Undo.soon(): an Undo copy still waiting (a click just saved) must not run between the deletion and the reload
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => { Undo.soon(); clearSaveData(); })]); await settled(p);
  const r = await ev(async (data, settings) => ({
    left: data.filter(k => localStorage.getItem(k) !== null).concat(['soloDndSave', 'soloDndLog', 'soloDndCharacters', 'soloDndMap'].filter(k => localStorage.getItem(k) && /Vex|Delete test|image/.test(localStorage.getItem(k)))),
    kept: Object.keys(settings).filter(k => localStorage.getItem(k) !== null),   // the DM drawer rewrites its own UI key on load
    pics: (await mapPictures('readonly', s => s.getAllKeys())).length,
    undo: Undo.count(), oldUndo: Object.keys(sessionStorage).filter(k => /Vex|Delete test/.test(sessionStorage.getItem(k))),
    name: $('charName').value, enemies: S.enemies.length, day: Journal.today(), log: /Delete test line/.test($('log').innerHTML),
    party: (JSON.parse(localStorage.getItem('soloDndParty') || 'null') || { members: [] }).members.filter(m => (m.data || {}).name === 'Vex').length
  }), DATA, SETTINGS);
  ok(!r.left.length && r.party === 0, 'every app key is gone (Adventure, solo, worlds, modules, packs, campaign, fight request, party)', r.left);
  ok(r.pics === 0, 'the map pictures are gone', r.pics);
  ok(r.undo === 0 && !r.oldUndo.length, 'Undo cannot bring the old data back', r);
  ok(r.kept.length === Object.keys(SETTINGS).length, 'settings stay (pack switches, layout and display choices, last backup date)', r.kept);
  ok(r.name === '' && r.enemies === 0 && r.day === 1 && !r.log, 'the page starts empty', r);
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
