// Before/after check: public API (globals, Battle, BattleMap, Range, Light), page load and Battle-view draw time.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const [OLD, NEW] = process.argv.slice(2);
async function probe(root) {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${root}/index.html`); await p.evaluate(()=>localStorage.clear());
  const loads = [];
  for (let i = 0; i < 3; i++) { const t0 = Date.now(); await p.reload({ waitUntil: 'load' }); loads.push(Date.now() - t0); }
  await settled(p);
  const api = await p.evaluate(() => {
    const keys = o => o ? Object.keys(o).sort() : [];
    const globals = Object.keys(window).filter(k => typeof window[k] === 'function').sort();
    return { globals, Battle: keys(window.Battle), BattleMap: keys(window.BattleMap), Range: keys(window.Range), Light: keys(window.Light), Spells: keys(window.Spells), SoloBridge: keys(window.SoloBridge) };
  });
  const draw = await p.evaluate(async () => {
    $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=4; addEnemy(); startCombat(); clearTimeout(autoTimer);
    if (window.BattleMap && !BattleMap.on()) BattleMap.toggle();
    await settled();
    const t0 = performance.now(); for (let i = 0; i < 30; i++) { Battle.render(); await new Promise(r => requestAnimationFrame(r)); } return (performance.now() - t0) / 30;
  });
  await b.close();
  return { loads, api, draw, errs };
}
(async () => {
  const a = await probe(OLD), n = await probe(NEW);
  const lost = {}, added = {};
  Object.keys(a.api).forEach(k => { const o = new Set(a.api[k]), m = new Set(n.api[k]); lost[k] = [...o].filter(x => !m.has(x)); added[k] = [...m].filter(x => !o.has(x)); });
  const med = x => x.slice().sort((p, q) => p - q)[1];
  console.log('LOST (in old, missing in new):', JSON.stringify(Object.fromEntries(Object.entries(lost).filter(([, v]) => v.length))) || '{}');
  console.log('ADDED:', JSON.stringify(Object.fromEntries(Object.entries(added).filter(([, v]) => v.length))));
  console.log(`page load median: old ${med(a.loads)} ms, new ${med(n.loads)} ms`);
  console.log(`Battle view + map draw: old ${a.draw.toFixed(1)} ms/frame, new ${n.draw.toFixed(1)} ms/frame`);
  console.log('page errors: old', a.errs.length, 'new', n.errs.length);
})();
