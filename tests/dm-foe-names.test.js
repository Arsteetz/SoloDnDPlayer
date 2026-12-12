// The DM drawer's "Add to combat" numbers its foes the way the Add box and campaign foes do (js/combat.js freeFoeNames):
// a second pair of goblins is Goblin 3 and Goblin 4, not "Goblin 1 2" and "Goblin 2 2". An old save whose foes carry the
// old names still loads as it was, and new foes number on after them.
// Run: node tests/dm-foe-names.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 900 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await ev(() => {
    applyCharData({ version: 3, name: 'Torva', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [], choices: {} });
    saveNow(); showTab('play'); renderPlay(); SoloDM.open(); document.querySelector('.dm-tabs [data-tab="journal"]').click();
  });
  await settled(p);
  // an encounter in the drawer's journal, added to combat with its own button, as a player does it
  const addVia = async (title, monsters) => {
    await ev((title, monsters) => { SoloDM.solo.add('event', title, 'Foes', { encounter: { monsters } }); SoloDM.render(); }, title, monsters);
    await settled(p);
    const clicked = await ev(title => { const e = SoloDM.solo.state.journal.filter(x => x.title === title).pop();
      const btn = document.querySelector(`[data-act="entry"][data-e="${e.id}"]`); if (!btn) return false; btn.click(); return true; }, title);
    await settled(p); return clicked;
  };
  const names = () => ev(() => S.enemies.map(e => e.name));

  // 1. two goblin groups: Goblin 1, 2, then 3, 4
  await ev(() => { S.enemies = []; });
  ok(await addVia('Goblins A', [{ slug: 'goblin-warrior', name: 'Goblin', count: 2 }]), 'the drawer shows an Add to combat button');
  ok(JSON.stringify(await names()) === '["Goblin 1","Goblin 2"]', 'first pair: Goblin 1, Goblin 2', await names());
  await addVia('Goblins B', [{ slug: 'goblin-warrior', name: 'Goblin', count: 2 }]);
  ok(JSON.stringify(await names()) === '["Goblin 1","Goblin 2","Goblin 3","Goblin 4"]', 'second pair: Goblin 3, Goblin 4', await names());
  const slugs = await ev(() => S.enemies.map(e => e.monster || e.slug));
  ok(slugs.every(s => /goblin/.test(s)), 'all keep the Goblin stat block', slugs);

  // 2. a lone one after a hand-added foe of the same name: Ogre, then Ogre 2; then a pair numbers on (Ogre 3, Ogre 4)
  await ev(() => { S.enemies = []; $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); $('newEnemyCount').value = ''; addEnemy(); });
  await addVia('Ogre A', [{ slug: 'ogre', name: 'Ogre', count: 1 }]);
  await addVia('Ogre B', [{ slug: 'ogre', name: 'Ogre', count: 2 }]);
  ok(JSON.stringify(await names()) === '["Ogre","Ogre 2","Ogre 3","Ogre 4"]', 'Ogre, Ogre 2, then Ogre 3, Ogre 4', await names());

  // 3. a mixed encounter numbers each kind on its own
  await ev(() => { S.enemies = []; });
  await addVia('Mixed', [{ slug: 'goblin-warrior', name: 'Goblin', count: 2 }, { slug: 'wolf', name: 'Wolf', count: 1 }]);
  ok(JSON.stringify(await names()) === '["Goblin 1","Goblin 2","Wolf"]', 'mixed: Goblin 1, Goblin 2, Wolf', await names());

  // 4. old save with the old names: loads as it was, and new goblins number on after the plain numbers
  await ev(() => { S.enemies = []; ['Goblin 1', 'Goblin 2', 'Goblin 1 2', 'Goblin 2 2'].forEach(n => S.enemies.push({ ...SRDEngine.monsterToEnemy('goblin-warrior', { id: newId(), name: n }), init: '' })); saveNow(); });
  await p.reload(); await settled(p);
  const loaded = await names();
  ok(JSON.stringify(loaded) === '["Goblin 1","Goblin 2","Goblin 1 2","Goblin 2 2"]', 'old save: names kept', loaded);
  await ev(() => { SoloDM.open(); document.querySelector('.dm-tabs [data-tab="journal"]').click(); }); await settled(p);
  await addVia('Goblins C', [{ slug: 'goblin-warrior', name: 'Goblin', count: 2 }]);
  ok(JSON.stringify((await names()).slice(4)) === '["Goblin 3","Goblin 4"]', 'old save: new pair is Goblin 3, Goblin 4', await names());

  ok(!errs.length, errs.length ? 'errors' : 'no errors', errs.slice(0, 5));
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL crashed', e); process.exit(1); });
