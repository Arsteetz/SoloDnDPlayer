// Storm King's Thunder loads through the pack list (modules/packs.js), and one shared list of the conditions that
// include Incapacitated (INCAP_CONDITIONS in js/utils.js). Run: node tests/packloader.test.js
//   1. the files: no page loads the SKT pack directly; modules/packs.js lists it; no js/ file keeps its own list
//   2. index.html and engine.html: the SKT module is registered once, the other packs still load, no file is missing
//   3. rules.html (no engine/module.js) still opens cleanly with the SKT pack in the list
//   4. the shared list in play: a Stunned foe makes no opportunity attack and doesn't count as next to you
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

(async () => {
  // ---------- 1: the files ----------
  ['index.html', 'engine.html'].forEach(f => {
    const s = read(f), at = k => s.indexOf(`src="${k}"`);
    ok(!/skt\/pack\.js/.test(s), `${f} doesn't load the SKT pack directly`);
    ok(at('engine/module.js') > 0 && at('engine/content.js') > at('engine/module.js') && at('engine/content.js') > at('engine/world.js'), `${f} loads engine/content.js (and so the packs) after module.js and world.js`);
  });
  ok(/'private\/skt\/pack\.js'/.test(read('modules/packs.js')), 'modules/packs.js lists the SKT pack');
  const own = fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js') && f !== 'utils.js' && f !== 'monsters.js' && f !== 'spellcast.js')
    .filter(f => /\[\s*'incapacitated'(,\s*'(unconscious|paralyzed|stunned|petrified)'){4}\s*\]/.test(read(`js/${f}`)));   // the exact five (js/itemfx.js has a longer list of its own)
  ok(!own.length, 'no js/ file keeps its own list of the incapacitating conditions', own);

  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const sktThere = fs.existsSync(path.join(ROOT, 'modules/private/skt/pack.js'));
  const open = async f => {
    const errs = [], p = await settled.page(b);
    p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
    await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${f}?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
    return { p, errs };
  };

  // ---------- 2: index.html and engine.html ----------
  for (const f of ['index.html', 'engine.html']) {
    const { p, errs } = await open(f);
    const r = await p.evaluate(() => ({
      skt: !!(SRDEngine.MODULES && SRDEngine.MODULES.skt), title: SRDEngine.MODULES && SRDEngine.MODULES.skt && SRDEngine.MODULES.skt.title,
      scripts: [...document.scripts].filter(s => /skt\/pack\.js/.test(s.src)).length,
      packs: SRDEngine.content.packs().map(x => x.id), missing: SRDEngine.content.missingFiles()
    }));
    if (sktThere) ok(r.skt && /Storm King/.test(r.title) && r.scripts === 1, `${f}: the Storm King's Thunder module is registered, from one script`, r);
    else ok(!r.skt && r.missing.includes('private/skt/pack.js'), `${f}: without the SKT file it's listed as missing, nothing breaks`, r);
    ['phb', 'dmg', 'fr'].forEach(k => { if (fs.existsSync(path.join(ROOT, `modules/private/${k}/pack.js`))) ok(!r.missing.includes(`private/${k}/pack.js`), `${f}: the ${k} pack still loads`, r.missing); });
    ok(r.packs.length >= 1, `${f}: content packs registered`, r.packs);
    if (f === 'index.html') {
      // ---------- 4: the shared list in play ----------
      const s = await p.evaluate(() => {
        const out = { list: INCAP_CONDITIONS.join() };
        $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.dist = 5;
        out.before = Range.threats().includes(e);
        e.conditions = { stunned: true }; out.stunned = Range.threats().includes(e);
        e.conditions = { petrified: { source: 'test' } }; out.petrified = Range.threats().includes(e);
        e.conditions = { prone: true }; out.prone = Range.threats().includes(e);
        return out;
      });
      ok(s.list === 'incapacitated,unconscious,paralyzed,stunned,petrified', 'INCAP_CONDITIONS holds the five conditions', s.list);
      ok(s.before && !s.stunned && !s.petrified && s.prone, 'a Stunned or Petrified foe is no threat next to you; a Prone one still is', s);
    }
    ok(!errs.length, `${f}: no page errors`, errs.slice(0, 3));
    await p.close();
  }

  // ---------- 3: rules.html ----------
  { const { p, errs } = await open('rules.html'); const r = await p.evaluate(() => ({ content: !!(window.SRDEngine && SRDEngine.content), missing: SRDEngine.content ? SRDEngine.content.missingFiles() : [] }));
    ok(r.content && (!sktThere || !r.missing.includes('private/skt/pack.js')), 'rules.html opens with the SKT pack in the list (it has no module engine: the pack skips itself)', r);
    ok(!errs.length, 'rules.html: no page errors', errs.slice(0, 3)); await p.close(); }

  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
