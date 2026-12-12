// Save safety (code review "must fix" items). Run: node tests/save-safety.test.js
//   1. Import Save refuses a Full Backup and other non-character files, and asks before replacing the character
//   2. a log past LOG_CAP moves its oldest days to the archive (IndexedDB), the log keeps saving, the archive downloads
//      and rides along in a Full Backup; a failed save warns again after it had worked
//   3. the engine's action history stays at its cap (historyTrimmed counts the rest); Run 4's saved game loads unchanged
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = path.resolve(__dirname, '..');
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

// ---------- 3 (no browser) ----------
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'module.js', 'world.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine;
{
  const g = E.createGame({ seed: 'cap' });
  for (let i = 0; i < 260; i++) g.dispatch({ type: 'note', text: 'n' + i });
  const s = g.getState();
  ok(s.history.length === 200 && s.historyTrimmed === 60 && s.history[199].text === 'n259', 'the history keeps its newest 200 actions and counts the 60 dropped', [s.history.length, s.historyTrimmed]);
  ok(E.undo(g) === g || g.getState().history.length === 199, 'undo still works from memory after the cap');
  const run4 = JSON.parse(fs.readFileSync(path.join(ROOT, 'saves/SKT_Run4_engine.json'), 'utf8'));
  const r = E.createGame({ state: run4 }), st = r.getState();
  ok(['creatures', 'order', 'combat', 'time', 'seed', 'rng', 'setting'].every(k => JSON.stringify(st[k]) === JSON.stringify(run4[k])), 'Run 4\'s saved game loads with its creatures, fight, time and world as saved');
  ok(st.history.length === 0 && st.historyTrimmed === 129, 'its 129 old scripted steps are set aside on load, as before this change (old campaign to Free play)', [st.history.length, st.historyTrimmed]);
}

(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [], dialogs = []; let answer = true;
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Quota|storage full/i.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { dialogs.push(d.message()); return answer ? d.accept() : d.dismiss(); });
  const client = await p.target().createCDPSession(); await client.send('Page.setDownloadBehavior', { behavior: 'deny' });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(async () => { localStorage.clear(); await mapPictures('readwrite', s => s.clear()); }); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const tmp = path.join(require('os').tmpdir(), 'save-safety'); fs.mkdirSync(tmp, { recursive: true });
  const file = (n, d) => { const f = path.join(tmp, n); fs.writeFileSync(f, JSON.stringify(d)); return f; };
  const upload = async f => { dialogs.length = 0; await (await p.$('#importFile')).uploadFile(f); await settled(p); };

  // ---------- 1 ----------
  await ev(() => { $('charName').value = 'Vex'; $('charClass').value = 'Rogue'; saveNow(); });
  const bk = await ev(() => makeBackup());
  await upload(file('SoloPlay_Backup.json', bk));
  ok(dialogs.some(d => /Import failed/.test(d) && /Full Backup/.test(d)) && await ev(() => $('charName').value === 'Vex' && JSON.parse(localStorage.getItem(SAVE_KEY)).name === 'Vex'),
    'a Full Backup in Import Save is refused with a reason; the sheet and its save are untouched', dialogs);
  await upload(file('SKT_Run4_engine.json', JSON.parse(fs.readFileSync(path.join(ROOT, 'saves/SKT_Run4_engine.json'), 'utf8'))));
  ok(dialogs.some(d => /isn't a character save/.test(d)) && await ev(() => $('charName').value === 'Vex'), 'an engine save is refused too', dialogs);
  const fighter = path.join(ROOT, 'saves/Test_Fighter_level5.json');
  answer = false; await upload(fighter); answer = true;
  ok(dialogs.some(d => /Load .* from Test_Fighter_level5\.json\?/.test(d) && /replaces Vex/.test(d)) && await ev(() => $('charName').value === 'Vex'), 'a real character asks first; Cancel keeps Vex', dialogs);
  await upload(fighter);
  const fname = JSON.parse(fs.readFileSync(fighter, 'utf8')).name;
  ok(await ev(n => $('charName').value === n && JSON.parse(localStorage.getItem(SAVE_KEY)).name === n, fname), 'OK loads it and saves it', fname);
  dialogs.length = 0; await (await p.$('label.btn-import input[onchange="importAsAlly(event)"]')).uploadFile(path.join(tmp, 'SoloPlay_Backup.json')); await settled(p);
  ok(dialogs.some(d => /Full Backup/.test(d)) && await ev(() => P.members.length <= 1), '"Import a Save as New Ally" refuses a Full Backup as well', dialogs);

  // ---------- 2 ----------
  let r = await ev(async () => {
    const l = $('log'); l.innerHTML = '';
    const line = 'x'.repeat(500);
    for (let d = 1; d <= 30; d++) for (let i = 0; i < 80; i++) { const e = document.createElement('div'); e.className = 'log-entry'; e.setAttribute('data-day', d); e.textContent = `day ${d} line ${i} ${line}`; l.appendChild(e); }
    const before = l.innerHTML.length, first = l.firstChild.textContent;
    saveNow(); await settled(); for (let i = 0; i < 50 && archiving; i++) await new Promise(r => setTimeout(r, 20)); await settled(); saveNow();
    const arch = await mapPictures('readonly', s => s.get(LOG_ARCHIVE_KEY));
    const rows = [...l.children], days = rows.map(n => n.getAttribute('data-day'));
    return { before, after: l.innerHTML.length, stored: localStorage.getItem(LOG_KEY).length, archHas: arch.includes(first), archLen: arch.length,
      wholeDays: !arch.includes(`day ${days[0]} line 0 `), firstDay: days[0], note: rows[rows.length - 1].textContent, kept30: l.textContent.includes('day 30 line 79') };
  });
  ok(r.before > 1000000 && r.after < 1000000 && r.stored === r.after, 'a log past the cap is cut below it and the cut log is what is saved', [r.before, r.after, r.stored]);
  ok(r.archHas && r.wholeDays && r.kept30, 'the oldest lines are in the archive, whole days, the newest day stays in the log', r);
  ok(/Log archived/.test(r.note) && /Download Log Archive/.test(r.note), 'a log line says what moved and where to get it', r.note);
  const bk2 = await ev(() => makeBackup());
  ok(typeof bk2.pictures.logArchive === 'string' && bk2.pictures.logArchive.length === r.archLen, 'a Full Backup holds the archive');
  r = await ev(async () => { let got = null; const real = downloadFile; downloadFile = (n, t) => { got = { n, len: t.length }; }; await exportLogArchive(); downloadFile = real; return got; });
  ok(r && /Log_Archive/.test(r.n) && r.len > 400000, '⬇️ Download Log Archive gives it back as a file', r);

  // a full store: warned every time a burst of failures starts, the header always says so
  const errsBefore = errs.length;
  r = await ev(() => {
    const real = Storage.prototype.setItem, seen = []; let full = true;
    Storage.prototype.setItem = function (k, v) { if (full && this === localStorage) throw new DOMException('quota', 'QuotaExceededError'); return real.call(this, k, v); };
    const alerts = []; const ra = window.alert; window.alert = m => alerts.push(m);
    saveNow(); seen.push($('saveStatus').textContent); saveNow(); seen.push(alerts.length);
    full = false; saveNow(); seen.push($('saveStatus').textContent);
    full = true; saveNow(); seen.push(alerts.length, $('saveStatus').textContent);
    full = false; Storage.prototype.setItem = real; window.alert = ra; saveNow();
    return { seen, alerts };
  });
  errs.length = errsBefore;   // the failed saves log their errors on purpose
  ok(/Not saved/.test(r.seen[0]) && r.seen[1] === 1 && /Saved/.test(r.seen[2]) && r.seen[3] === 2 && /Not saved/.test(r.seen[4]), 'a failed save shows ⚠️ Not saved! each time and warns again after a save had worked', r.seen);

  // restoring that backup keeps the archive (a restore reloads the page)
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(f => { restoreBackupData(f, 'b.json'); }, bk2).catch(() => {})]); await settled(p);
  ok(await ev(async n => (await mapPictures('readonly', s => s.get(LOG_ARCHIVE_KEY))).length === n, r.archLen || bk2.pictures.logArchive.length), 'Restore Full Backup puts the archive back');

  ok(!errs.length, 'no page errors', errs.slice(0, 4));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
