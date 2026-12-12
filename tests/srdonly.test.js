// The SRD-only start and the book pack switches (engine/content.js, js/rules.js). Run: node tests/srdonly.test.js
//   1. a browser that never ran the app: only SRD content, no book tables, on all three pages
//   2. a browser that already has saves keeps its book packs on (they hold its PHB subclasses and its campaign)
//   3. one pack switched on in the Rules Browser loads alone after a reload; ?packs=all turns every one on
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  const go = async (f, prep) => { await p.goto(`file://${ROOT}/${f}`); if (prep) { await p.evaluate(prep); await p.reload(); } await settled(p); };
  const packs = () => p.evaluate(() => ({ ids: SRDEngine.content.packs().map(x => x.id).sort().join(), tables: !!(window.SoloTables && SoloTables.packs && SoloTables.packs.bimler), on: localStorage.getItem('soloDndPacksOn'), skt: !!(SRDEngine.MODULES && SRDEngine.MODULES.skt) }));

  // ---------- 1 ----------
  await go('index.html', () => { localStorage.clear(); });
  let r = await packs();
  ok(r.ids === 'srd-items' && !r.tables && !r.skt, 'a new browser: index.html loads SRD content only', r);
  ok(r.on === '{"all":false}', 'and remembers the SRD start', r.on);
  r = await p.evaluate(() => ({ subs: (CLASSES.Fighter || {}).subclasses, bg: [...$('charBackground').options].map(o => o.value).filter(Boolean) }));
  ok(!r.bg.includes('Farmer'), 'no PHB backgrounds on the sheet', r.bg);
  await go('engine.html'); r = await packs();
  ok(r.ids === 'srd-items' && !r.skt, 'engine.html: SRD only, no Storm King\'s Thunder', r);
  await go('rules.html'); r = await p.evaluate(() => { location.hash = '#content'; return new Promise(res => setTimeout(() => res({ book: [...document.querySelectorAll('h2')].some(h => /Book packs/.test(h.textContent)), boxes: [...document.querySelectorAll('section.card input[type=checkbox]:not(#devToolsOn)')].map(x => x.checked) }), 50)); });
  // one switch per book pack listed in modules/packs.js, plus the book tables (solo/tables-private.js): counted from the file, so a new pack needs no edit here
  const listed = require('fs').readFileSync(path.join(ROOT, 'modules', 'packs.js'), 'utf8').match(/^\s*'private\//gm).length + 1;
  ok(r.book && listed > 1 && r.boxes.length === listed && r.boxes.every(x => !x), `the Rules Browser lists every book pack of modules/packs.js and the book tables (${listed}), all off`, r);

  // ---------- 3: one switched on ----------
  await p.evaluate(() => { const box = [...document.querySelectorAll('section.card tr')].find(tr => /private\/phb\/pack\.js/.test(tr.textContent)).querySelector('input'); box.click(); });
  r = await p.evaluate(() => ({ on: JSON.parse(localStorage.getItem('soloDndPacksOn')), msg: document.body.textContent.includes('Reload the app pages to apply') }));
  ok(r.on.all === false && r.on['private/phb/pack.js'] === true && r.msg, 'switching a pack on is saved and says to reload', r);
  await go('index.html'); r = await packs();
  ok(r.ids === 'phb-2024,srd-items' && !r.tables && !r.skt, 'after a reload only that pack loads', r);
  await go('index.html?packs=all'); r = await packs();
  ok(/dmg-2024/.test(r.ids) && /phb-2024/.test(r.ids) && r.tables && r.skt, '?packs=all loads every pack and the book tables', r);

  // ---------- 2: a browser with saves ----------
  await go('index.html', () => { const party = localStorage.getItem('soloDndParty'); localStorage.clear(); localStorage.setItem('soloDndParty', party); });
  r = await packs();
  ok(r.on === '{"all":true}' && /phb-2024/.test(r.ids) && /dmg-2024/.test(r.ids) && r.tables && r.skt, 'a browser that already has saves keeps every book pack on', r);
  await go('engine.html'); r = await packs();
  ok(r.skt && /phb-2024/.test(r.ids), 'and the Adventure page too', r);
  // a switch set to off wins over "all"
  await go('index.html', () => { const o = JSON.parse(localStorage.getItem('soloDndPacksOn')); o['solo/tables-private.js'] = false; localStorage.setItem('soloDndPacksOn', JSON.stringify(o)); });
  r = await packs();
  ok(!r.tables && /phb-2024/.test(r.ids), 'one pack switched off stays off', r);

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
