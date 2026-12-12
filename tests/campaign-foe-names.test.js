// Campaign encounter foes with the same name are numbered on the sheet the way the Add box numbers them (Ogre, Ogre 2), so they
// can be told apart. The campaign keeps its own names: the fight's report gives them back, and the campaign gets the result right.
// An old save whose campaign foes share a name still loads as it was.
// Run: node tests/campaign-foe-names.test.js [folder of another copy of the app]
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
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  // a campaign with two encounters that each list two creatures called "Ogre" (one entry each, so the campaign numbers neither)
  await ev(() => {
    const g = SRDEngine.createGame({ seed: 't' }); g.dispatch({ type: 'loadModule' });
    const site = SRDEngine.scenePack(SRDEngine.MODULES.skt).sites.find(x => x.scenes.some(sc => sc.id === 'ch1.nightstone.towers'));
    g.dispatch({ type: 'useScenePack', module: 'skt', site: site.key }); g.dispatch({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.towers', force: true });
    const st = g.getState(); st.campaign.adhoc = st.campaign.adhoc || {};
    ['adhoc.ogres', 'adhoc.ogres2'].forEach(id => { st.campaign.adhoc[id] = { id, title: 'Two ogres', creatures: [{ ref: 'srd:ogre', name: 'Ogre' }, { ref: 'srd:ogre', name: 'Ogre' }] }; });
    localStorage.setItem('soloDndEngineGame', JSON.stringify(st)); applyCharData({ version: 3, name: 'Torva', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [], choices: {} });
    saveNow(); showTab('play'); renderPlay();
  });
  await settled(p);

  // 1. loading the encounter numbers the second ogre; the campaign's name stays with it
  const r1 = await ev(() => { S.enemies = []; const okd = Battle.loadEncounter('adhoc.ogres');
    const log = [...document.querySelectorAll('.log-entry')].map(e => e.innerText).find(t => /from the campaign/.test(t)) || '';
    return { okd, names: S.enemies.map(e => e.name), camp: S.enemies.map(e => e.campaignName || null), slugs: S.enemies.map(e => e.slug), log }; });
  ok(r1.okd === true && JSON.stringify(r1.names) === '["Ogre","Ogre 2"]', 'two campaign ogres are Ogre and Ogre 2', r1.names);
  ok(JSON.stringify(r1.camp) === '[null,"Ogre"]', 'only the renamed one carries the campaign name', r1.camp);
  ok(r1.slugs.every(s => s === 'ogre'), 'both keep the Ogre stat block', r1.slugs);
  ok(/Ogre \(\d+\/\d+ HP\), Ogre 2 \(/.test(r1.log), 'the load message uses the sheet names', r1.log);

  // 2. the fight goes back to the campaign under the campaign's names: Ogre 2 dies, Ogre is hurt, the party walks away
  const r2 = await ev(() => {
    P.autoMonsters = false; Battle.start(); clearTimeout(autoTimer);
    const [a, b2] = S.enemies; a.hp = 7; b2.hp = 0;
    endCombat();
    const q = JSON.parse(localStorage.getItem('soloDndSheetFights') || '[]'); const rep = q[q.length - 1].report;
    const g = SRDEngine.createGame({ state: JSON.parse(localStorage.getItem('soloDndEngineGame')) }); const n = SoloBridge.drain(g);
    const c = g.getState().campaign; localStorage.setItem('soloDndEngineGame', JSON.stringify(g.getState()));
    return { repNames: rep.enemies.map(e => e.name), n, status: c.encounters['adhoc.ogres'], surv: (c.survivors || {})['adhoc.ogres'] };
  });
  ok(JSON.stringify(r2.repNames) === '["Ogre","Ogre"]', "the report gives the campaign's own names", r2.repNames);
  ok(r2.n === 1 && r2.status === 'lost' && r2.surv && r2.surv.length === 1 && r2.surv[0].hp === 7 && r2.surv[0].name === 'Ogre', 'campaign: one ogre dead, the other left with 7 HP', r2);
  await settled(p);

  // 3. the survivor comes back alone with its plain name
  const r3 = await ev(() => { S.enemies = []; Battle.loadEncounter('adhoc.ogres'); return S.enemies.map(e => `${e.name}:${e.hp}:${e.campaignName || ''}`); });
  ok(JSON.stringify(r3) === '["Ogre:7:"]', 'the survivor reloads as Ogre with 7 HP', r3);

  // 4. an Ogre added by hand stays on the sheet: the campaign's two number on after it
  const r4 = await ev(() => { S.enemies = []; $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); $('newEnemyCount').value = ''; addEnemy();
    Battle.loadEncounter('adhoc.ogres2'); return S.enemies.map(e => `${e.name}:${e.campaign || 'sheet'}`); });
  ok(JSON.stringify(r4) === '["Ogre:sheet","Ogre 2:adhoc.ogres2","Ogre 3:adhoc.ogres2"]', 'with a hand-added Ogre: Ogre 2 and Ogre 3 from the campaign', r4);

  // 5. an old save whose two campaign foes are both "Ogre" (no campaignName) loads unchanged and reports as before
  await ev(() => { const [x, y] = S.enemies.filter(e => e.campaign); S.enemies = [x, y]; x.name = y.name = 'Ogre'; delete x.campaignName; delete y.campaignName; saveNow(); });
  await p.reload(); await settled(p);
  const r5 = await ev(() => ({ names: S.enemies.map(e => e.name), rep: Battle.combatReport().enemies.map(e => e.name) }));
  ok(JSON.stringify(r5.names) === '["Ogre","Ogre"]' && JSON.stringify(r5.rep) === '["Ogre","Ogre"]', 'old save: names kept, report the same', r5);

  console.log(errs.join('\n') || 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); await b.close(); process.exit(fails ? 1 : 0);
})();
