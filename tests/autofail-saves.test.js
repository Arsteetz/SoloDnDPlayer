// An automatic failure on a save (Paralyzed, Stunned, Unconscious, Petrified: STR and DEX) is never counted as a pass
// by the callers that compare quickRoll's total with a DC (js/mounts.js, js/chase.js...). Run: node tests/autofail-saves.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };

  const r = await p.evaluate(() => {
    const rnd = Math.random; Math.random = () => 0.99;            // natural 20s
    const mark = () => $('log').children.length, log = m => [...$('log').children].slice(m).map(x => x.textContent).join('\n');
    const out = {};
    S.conditions = {}; out.free = quickRoll('dex', true, null, 10);
    for (const c of ['paralyzed', 'stunned', 'unconscious', 'petrified']) {
      S.conditions = {}; setCondition(c, true, 'test', null, true);
      const m = mark(); out[c] = { dex: quickRoll('dex', true, null, 10), str: quickRoll('str', true), con: quickRoll('con', true), log: log(m) };
    }
    S.conditions = {}; Math.random = rnd; return out;
  });
  ok(r.free >= 20, 'a natural 20 DEX save with no condition passes DC 10', r.free);
  for (const c of ['paralyzed', 'stunned', 'unconscious', 'petrified']) {
    ok(r[c].dex === -99 && r[c].str === -99, `${c}: a natural 20 on a DEX or STR save still fails any DC`, r[c]);
    ok(r[c].con >= 20, `${c}: a CON save is rolled as usual`, r[c].con);
    ok(/Dexterity Save: automatic FAIL/.test(r[c].log) && !/automatic FAIL  ✨/.test(r[c].log), `${c}: the log says automatic FAIL, not natural 20`);
  }
  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
