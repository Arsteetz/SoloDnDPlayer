// UI overhaul phase 6: axe-core on every screen (WCAG 2.2 A and AA rules), reflow at 320 px (WCAG 1.4.10), and the
// first-fight backup notice (NP-12). Needs the dev dependency axe-core (npm install). Run: node tests/a11y-axe.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = path.resolve(__dirname, '..');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const axe = async () => { if (!(await ev(() => !!window.axe))) await ev(AXE);
    return ev(async () => (await axe.run(document, { preload: false, runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => `${v.id}: ${v.nodes.slice(0, 3).map(x => x.target.join(' ')).join(', ')}`)); };
  // anything drawn past the right edge of the screen (the boards scroll inside their own box, which 1.4.10 allows)
  const pastEdge = () => ev(() => [...document.querySelectorAll('body *')].filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden' && !e.closest('.bm-scroll') && e.getBoundingClientRect().right > innerWidth + 1).slice(0, 4).map(e => `${e.tagName}.${String(e.className).slice(0, 30)}`));
  const screens = [
    ['Play', () => showTab('play')],
    ['Play, in a fight', () => { $('newEnemyName').value = 'Goblin'; onEnemyNameInput(); addEnemy(); startCombat(); clearTimeout(window.autoTimer); }],
    ['Character: Sheet', () => { endCombat(); hideNotice('backupOffer'); showTab('character'); CharSheet.tab('sheet'); }],
    ['Character: Spells', () => CharSheet.tab('spells')],
    ['Character: Inventory', () => CharSheet.tab('inventory')],
    ['Character: Story and notes', () => CharSheet.tab('story')],
    ['Map Prep', () => { showTab('mapprep'); const id = MapPrep.create({ name: 'Cave', cols: 10, rows: 8 }); MapPrep.edit(id); MapPrep.setTool('trap'); MapPrep.paintStart(); MapPrep.paint(2, 2); MapPrep.select('2,2'); }],
    ['Journal', () => showTab('journal')],
  ];
  const open = async (file, w) => {
    await p.setViewport({ width: w, height: 900 }); await p.goto(`file://${ROOT}/${file}`); await settled(p);
  };
  for (const w of [1600, 320]) {
    await open('index.html', w); await ev(() => localStorage.clear());
    await ev(() => localStorage.setItem('soloDndSave', JSON.stringify({ name: 'Aldric', className: 'Fighter', level: 3, race: 'Human' })));
    await open('index.html', w);
    for (const [name, go] of screens) {
      await ev(go); await settled(p);
      if (w === 1600) { const v = await axe(); ok(v.length === 0, `${name}: no axe-core violations`, v); }
      else { const e = await pastEdge(); ok(e.length === 0, `${name}: fits a 320 px screen`, e); }
    }
    await open('engine.html', w);
    for (const [name, go] of [['Adventure', () => {}], ['Setting guide', () => $('advTab-setting').click()]]) {
      await ev(go); await settled(p);
      if (w === 1600) { const v = await axe(); ok(v.length === 0, `${name}: no axe-core violations`, v); }
      else { const e = await pastEdge(); ok(e.length === 0, `${name}: fits a 320 px screen`, e); }
    }
  }

  // NP-12: the first fight on a fresh browser says where the game is saved; later ones give the backup's age
  await open('index.html', 1600); await ev(() => localStorage.clear()); await open('index.html', 1600);
  let r = await ev(async () => { $('newEnemyName').value = 'Goblin'; onEnemyNameInput(); addEnemy(); startCombat(); clearTimeout(window.autoTimer); endCombat(); await settled();
    const n = $('backupOffer'); return { text: n && n.textContent, role: n && n.getAttribute('role') }; });
  ok(/saves in this browser only/.test(r.text) && /Download a backup/.test(r.text) && r.role === 'status', 'the first fight\'s end says the game lives in this browser, and is read out', r);
  r = await ev(async () => { localStorage.setItem(LAST_BACKUP_KEY, new Date().toISOString()); hideNotice('backupOffer'); $('newEnemyName').value = 'Goblin'; onEnemyNameInput(); addEnemy(); startCombat(); clearTimeout(window.autoTimer); endCombat(); await settled(); return $('backupOffer').textContent; });
  ok(/Last full backup: today/.test(r), 'once backed up, it gives the backup\'s age as before', r);

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
