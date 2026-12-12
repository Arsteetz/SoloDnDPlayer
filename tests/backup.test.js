// The complete backup file (js/party.js COMPLETE BACKUP). Run: node tests/backup.test.js
//   1. the file holds every app key (party, journal, log, fight, maps, Adventure, solo) and the map pictures
//   2. last-backup date in the header and the Save Files panel      3. restore into an empty browser round-trips
//   4. an Export Whole Party file still loads through Restore; a wrong file changes nothing
//   5. a restore the browser can't store is rolled back      6. the backup offer at the end of a fight
//   7. the warning when Play is open in two tabs, gone when the other tab closes
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const PIC = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const wipe = () => ev(async () => { saveBlocked = true; localStorage.clear(); await mapPictures('readwrite', s => s.clear()); });
  const restore = async (file, name) => { await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev((f, n) => { restoreBackupData(f, n); }, file, name).catch(() => {})]); await settled(p); };

  // ---------- 1 ----------
  let r = await ev(async (pic) => {
    $('charName').value = 'Vex'; renderPlay(); saveNow();
    logMsg('🗡️ Backup test line'); Journal.nextDay();
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy(); startCombat(); clearTimeout(autoTimer);
    await BattleMap.setImage(pic);
    localStorage.setItem('soloDndEngineGame', JSON.stringify({ adventure: 'progress-marker', scene: 7 }));
    localStorage.setItem('soloDndSolo', JSON.stringify({ journal: ['solo-marker'] }));
    localStorage.setItem('soloDndFightRequest', 'one-shot');
    await settled(); saveNow();
    const bk = await makeBackup();
    return { bk, keys: Object.keys(bk.storage).sort(), pics: Object.keys(bk.pictures) };
  }, PIC);
  const bk = r.bk;
  ok(bk.kind === 'soloDndBackup' && bk.version === 1 && !isNaN(Date.parse(bk.savedAt)), 'a backup file says what it is and when it was made');
  ok(['soloDndParty', 'soloDndSave', 'soloDndLog', 'soloDndMap', 'soloDndEngineGame', 'soloDndSolo'].every(k => r.keys.includes(k)), 'it holds the party, sheet, log, maps, Adventure and solo journal', r.keys);
  ok(!r.keys.includes('soloDndFightRequest') && !r.keys.some(k => /PlayHello|PlayHere|LastBackup/.test(k)), 'one-shot messages are left out', r.keys);
  ok(r.pics.length === 1 && bk.pictures[r.pics[0]] === PIC, 'the map picture from IndexedDB is in it', r.pics);
  const party = JSON.parse(bk.storage.soloDndParty);
  ok(party.journal && party.journal.day === 2 && party.shared.combat.active === true && party.shared.enemies.length === 2, 'the journal day and the fight are in it');
  ok(/Backup test line/.test(bk.storage.soloDndLog), 'the log is in it');

  // ---------- 2 ----------
  r = await ev(async () => { const before = [$('backupAge').textContent, $('backupInfo').textContent]; let file = null; const d0 = downloadFile; downloadFile = (n, t) => { file = { n, len: t.length }; }; await exportBackup(); downloadFile = d0; return { before, after: [$('backupAge').textContent, $('backupInfo').textContent], file, last: localStorage.getItem('soloDndLastBackup') }; });
  ok(/never/.test(r.before[0]) && /never/.test(r.before[1]), 'with no backup yet the header and panel say never', r.before);
  ok(/today/.test(r.after[0]) && /today/.test(r.after[1]) && !!r.last, 'after a backup they say today', r.after);
  ok(r.file && /^SoloPlay_Backup_\d{4}-\d\d-\d\d\.json$/.test(r.file.n) && r.file.len > 1000, 'the file downloads with a dated name', r.file);
  r = await ev(() => { localStorage.setItem('soloDndLastBackup', new Date(Date.now() - 3 * 864e5).toISOString()); renderBackupAge(); return $('backupAge').textContent; });
  ok(r === 'Download backup (last: 3 days ago)', 'an older backup shows its age', r);

  // ---------- 3: restore into an empty browser ----------
  await wipe(); await p.reload(); await settled(p);
  r = await ev(() => ({ name: $('charName').value, keys: Object.keys(localStorage).filter(k => k === 'soloDndEngineGame').length }));
  ok(r.name === '' && r.keys === 0, 'the browser starts empty', r);
  await restore(bk, 'SoloPlay_Backup.json');
  r = await ev(async () => {
    await new Promise(res => setTimeout(res, 50)); await settled();
    const pics = await mapPictures('readonly', s => s.getAll());
    const pp = JSON.parse(localStorage.getItem('soloDndParty'));
    return { name: $('charName').value, combat: S.combat.active, enemies: S.enemies.length, day: Journal.today(), log: /Backup test line/.test($('log').innerHTML),
      game: localStorage.getItem('soloDndEngineGame'), solo: localStorage.getItem('soloDndSolo'), map: localStorage.getItem('soloDndMap'), pics, journal: pp.journal.day,
      mapImg: BattleMap.state().hasImg, last: localStorage.getItem('soloDndLastBackup') };
  });
  ok(r.name === 'Vex' && r.combat && r.enemies === 2 && r.day === 2 && r.journal === 2 && r.log, 'character, fight, journal day and log are back', r);
  ok(r.game === bk.storage.soloDndEngineGame && r.solo === bk.storage.soloDndSolo && r.map === bk.storage.soloDndMap, 'Adventure progress, the solo journal and the maps are back exactly');
  ok(r.pics.length === 1 && r.pics[0] === PIC && r.mapImg, 'the map picture is back');
  ok(r.last === bk.savedAt, "the last-backup date is the restored file's");

  // ---------- 4 ----------
  r = await ev(async () => {
    const file = partyWithLog(); file.members = file.members.map(m => ({ ...m, data: { ...m.data, name: 'Party File Hero' } }));
    const loaded = await restoreBackupData(file, 'Party_Export.json');
    const before = JSON.stringify(localStorage);
    let msg = ''; try { await restoreBackupData({ name: 'one character' }, 'x.json'); } catch (e) { msg = e.message; }
    return { loaded, name: $('charName').value, msg, same: before === JSON.stringify(localStorage), blocked: saveBlocked };
  });
  ok(r.loaded === true && r.name === 'Party File Hero', 'an Export Whole Party file loads through Restore as before', r);
  ok(/isn't a backup file/.test(r.msg) && r.same && r.blocked === false, 'a wrong file is refused and changes nothing', r);

  // ---------- 5: a restore that doesn't fit ----------
  r = await ev(async (bk) => {
    saveNow(); await mapPictures('readwrite', s => { s.clear(); s.put('data:image/png;base64,OLD', 'image:old'); });
    const before = JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(isAppKey).sort().map(k => [k, localStorage.getItem(k)])));
    const set0 = Storage.prototype.setItem; let n = 0;
    Storage.prototype.setItem = function (k, v) { if (isAppKey(k) && ++n === 3) throw new Error('QuotaExceededError'); return set0.call(this, k, v); };
    let msg = ''; try { await restoreBackupData(bk, 'big.json'); } catch (e) { msg = e.message; } finally { Storage.prototype.setItem = set0; }
    const after = JSON.stringify(Object.fromEntries(Object.keys(localStorage).filter(isAppKey).sort().map(k => [k, localStorage.getItem(k)])));
    const pics = await mapPictures('readonly', s => s.getAllKeys());
    return { msg, same: before === after, blocked: saveBlocked, pics };
  }, bk);
  ok(/could not store it/.test(r.msg) && r.same && r.blocked === false && JSON.stringify(r.pics) === '["image:old"]', 'a restore the browser cannot store puts the old data back', r.msg);

  // ---------- 6 ----------
  r = await ev(async () => {
    hideNotice('backupOffer');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); startCombat(); clearTimeout(autoTimer);
    const during = !!$('backupOffer'); endCombat(); await settled();
    const n = $('backupOffer'); return { during, after: n ? n.textContent : null, active: S.combat.active };
  });
  ok(!r.during && r.after && /fight is over/.test(r.after) && /Download Backup/.test(r.after) && !r.active, 'the end of a fight offers a backup', r.after);
  r = await ev(async () => { const d0 = downloadFile; downloadFile = () => {}; $('backupOffer').querySelector('button').click(); await settled(); await new Promise(res => setTimeout(res, 50)); downloadFile = d0; return !!$('backupOffer'); });
  ok(r === false, 'taking the offer downloads and closes it');

  // ---------- 7: two tabs ----------
  ok(await ev(() => !$('twoTabsWarning')), 'one tab: no warning');
  const p2 = await settled.page(b); p2.on('dialog', d => d.accept()); p2.on('pageerror', e => errs.push('PAGEERR2 ' + e.message));
  await p2.goto(`file://${ROOT}/index.html`); await settled(p2); await settled.all(b);
  const w1 = await ev(() => $('twoTabsWarning') && $('twoTabsWarning').textContent), w2 = await p2.evaluate(() => $('twoTabsWarning') && $('twoTabsWarning').textContent);
  ok(/another tab/.test(w1 || '') && /another tab/.test(w2 || ''), 'both tabs warn when Play is open twice', [w1, w2]);
  await p2.close({ runBeforeUnload: false }); await new Promise(res => setTimeout(res, 300)); await settled.all(b);
  ok(await ev(() => !$('twoTabsWarning')), 'the warning goes when the other tab closes');

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
