// The helpers every feature file shares instead of its own copy. Run: node tests/shared-helpers.test.js
//   1. wrap (js/utils.js): adds to a global action, hands over the original and its arguments, leaves a missing name alone
//   2. pcSaveRoll / pcSaveLog (js/utils.js): one saving throw for traps, hazards, monsters, poisons...: bonus, cover, Disadvantage, the log line
//   3. asMember / asEach (js/party.js): act as another party member, then come back, also when the work throws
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

  // ---------- 1 ----------
  const w = await p.evaluate(() => {
    window.testAct = function (a, b) { return a + b; }; delete window.testNone;
    wrap('testAct', (orig, args) => orig(...args) * 10); wrap('testNone', () => 1);
    return { sum: testAct(1, 2), none: typeof window.testNone };
  });
  ok(w.sum === 30 && w.none === 'undefined', 'wrap adds to a global action and leaves a missing name alone', w);

  // ---------- 2 ----------
  const s = await p.evaluate(() => {
    const rnd = Math.random; Math.random = () => 0.5;             // every d20 is an 11
    $('charName').value = 'Vex'; S.conditions = {}; S.effects = []; S.exhaustion = 0;
    const bonus = saveBonus('dex'), plain = pcSaveRoll('dex', 11 + bonus), miss = pcSaveRoll('dex', 12 + bonus), cover = pcSaveRoll('dex', 13 + bonus, { cover: 2 });
    const dis = pcSaveRoll('dex', 5, { dis: 'wet floor' });
    const m = $('log').children.length, logged = pcSaveLog('con', 30, 'a test'), line = $('log').children[m].textContent;
    Math.random = rnd; return { bonus, plain, miss, cover, dis, logged: logged.ok, line };
  });
  ok(s.plain.ok && s.plain.total === 11 + s.bonus && !s.miss.ok, 'a save is the d20 plus the save bonus against the DC', [s.plain.total, s.miss.total]);
  ok(s.cover.ok && s.cover.total === 13 + s.bonus && /\+2 cover/.test(s.cover.math), 'cover adds to the total and shows in the math', s.cover.math);
  ok(s.dis.notes.some(n => /Disadvantage: wet floor/.test(n)) && /d20\[11,11\]/.test(s.dis.math), 'a named Disadvantage rolls two dice and says why', s.dis);
  ok(!s.logged && /Vex: Constitution Save \(a test\): d20\(11\) [+-]\d+ = \d+ vs DC 30: FAIL/.test(s.line), 'pcSaveLog writes the usual line', s.line);

  // ---------- 3 ----------
  const a = await p.evaluate(() => {
    addAlly(); $('charName').value = 'Bo'; saveNow(); switchMember('pc-1', true);
    const out = { start: P.activeId };
    out.as = asMember('pc-2', () => [P.activeId, $('charName').value]); out.after = P.activeId;
    try { asMember('pc-2', () => { throw new Error('boom'); }); } catch (e) { out.threw = e.message; } out.afterThrow = P.activeId;
    out.same = asMember('pc-1', () => P.activeId);
    out.each = asEach(['pc-2', 'gone', 'pc-1'], m => `${m.id}:${P.activeId}`); out.afterEach = P.activeId;
    try { asEach(['pc-2'], () => { throw new Error('boom'); }); } catch (e) { /* expected */ } out.afterEachThrow = P.activeId;
    return out;
  });
  ok(a.as.join() === 'pc-2,Bo' && a.after === 'pc-1' && a.same === 'pc-1', 'asMember runs with that member on the sheet and comes back', a);
  ok(a.threw === 'boom' && a.afterThrow === 'pc-1' && a.afterEachThrow === 'pc-1', 'an error in the work still puts the first member back', a);
  ok(a.each.join() === 'pc-2:pc-2,pc-1:pc-1' && a.afterEach === 'pc-1', 'asEach visits each member, skips an id that is gone, and comes back', a.each);

  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
