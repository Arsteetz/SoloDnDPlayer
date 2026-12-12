// The spell picker after a level-up (js/builder.js, css/builder.css):
// - its Save and Not now buttons stay on screen however long the spell list is (the list scrolls), on small windows too;
// - Escape closes it; the creator's Spells step keeps its buttons on screen too;
// - the banner and counts match the 2024 tables: a Wizard 1 → 3 prepares 2 more spells (4 → 6), each level heading shows
//   only its own picks, and the total shows once.
// Run: node tests/levelup-spells.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
  for (const vp of [{ width: 1280, height: 650 }, { width: 800, height: 600 }]) {
    await p.setViewport(vp);
    await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
    const r = await p.evaluate(async () => {
      const ans = setInterval(() => {
        if ($('modalOverlay').style.display !== 'flex') return;
        if ($('asiOk')) { $('asiOk').click(); return; }
        const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
        const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
      }, 5);
      const onScreen = () => [...document.querySelectorAll('#builder .bld-foot button')].every(x => { const r = x.getBoundingClientRect(); return r.height > 0 && r.bottom <= innerHeight; });
      $('charClass').value = 'Wizard'; $('charClass').dispatchEvent(new Event('change', { bubbles: true }));
      $('charLevelNum').value = 1; S.appliedLevel = 1; S.spells = []; await handleLevelChange();
      Builder.pickSpells(); await settled(); Builder.savePicked();
      const at1 = S.spells.filter(s => s.level !== 'C' && !s.always).length;
      $('charLevelNum').value = 3; await handleLevelChange(); await settled();
      clearInterval(ans);
      const el = $('builder'), out = { at1, open: el.style.display === 'flex', foot: onScreen() };
      out.reason = el.querySelector('.bld-reason').textContent;
      out.intro = el.querySelector('.bld-body p.muted').textContent;
      out.heads = [...el.querySelectorAll('.bld-body h3')].map(h => h.textContent.replace(/\s+/g, ' ').trim());
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); out.escClosed = el.style.display !== 'flex';
      Builder.open({ cls: 'Wizard', level: 3 }); Builder.go([...document.querySelectorAll('#builder .bld-step')].findIndex(x => /Spells/.test(x.textContent)));
      out.creatorFoot = onScreen(); Builder.close();
      return out;
    });
    const at = `${vp.width}x${vp.height}`;
    ok(r.open && r.foot, `${at}: the level-up spell picker opens with Save and Not now on screen`, r.foot);
    ok(r.escClosed, `${at}: Escape closes it`);
    ok(r.creatorFoot, `${at}: the creator's Spells step keeps its buttons on screen`);
    ok(r.at1 === 4 && /you can prepare 2 more spells/.test(r.reason), `${at}: Wizard 1 → 3 prepares 2 more spells (4 → 6)`, { at1: r.at1, reason: r.reason });
    ok(/6 prepared spells up to level 2 \(6\/6 picked\)/.test(r.intro), `${at}: the total shows once: 6/6 picked`, r.intro);
    const lv = r.heads.filter(h => /^Level/.test(h)).map(h => +h.match(/(\d+) picked/)[1]);
    ok(lv.length === 2 && lv[0] + lv[1] === 6 && !r.heads.some(h => /\/6 prepared/.test(h)), `${at}: each level heading shows its own picks`, r.heads);
  }
  ok(!errs.length, 'no page errors', errs);
  await b.close(); process.exit(fails ? 1 : 0);
})();
