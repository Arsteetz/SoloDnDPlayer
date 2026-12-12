// Maps outside combat (exploring), several maps, linked to campaign scenes, carried into a fight.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), os = require('os');
const ROOT = process.argv[2] || path.join(__dirname, '..');   // the SoloPlay folder, wherever it is
const TMP = f => path.join(os.tmpdir(), f);                    // scratch files and screenshots
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type()==='error') errs.push('CONSOLE '+m.text()); });
  p.on('dialog', d => { errs.push('DIALOG '+d.message().slice(0,60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(()=>localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x='') => { console.log((c?'PASS ':'FAIL ')+m+(x!==''?': '+x:'')); if(!c) fails++; };
  // an older single-map save is carried over as "Map 1"
  await ev(()=>{ localStorage.setItem('soloDndMap', JSON.stringify({ on: false, cell: 40, ox: 0, oy: 0, zoom: 1, cols: 20, rows: 12, tokens: {}, light: { '1,1': 'dim' }, hasImg: false })); });
  await p.reload(); await settled(p);
  ok(await ev(()=>BattleMap.all().current === 'm1' && BattleMap.state().name === 'Map 1' && BattleMap.state().cell === 40 && BattleMap.state().light['1,1'] === 'dim'), 'an older single map becomes Map 1');
  await ev(() => { $('charName').value='Torva'; showTab('play'); renderPlay(); renderCombatBar(); });
  ok(await ev(()=>!!document.querySelector('#combatBar .bm-toggle')), 'Map button on the Play screen before any fight');
  // the grid is the main battle view (an older save turns it on for fights); on the Play screen the map waits until you open it
  ok(await ev(()=>!document.querySelector('#playMapSlot .bm') && BattleMap.all().on === true && BattleMap.all().gridMain === true && !BattleMap.on()), 'an older save: the grid is on for fights, but the Play screen keeps the map hidden until opened');
  await ev(()=>BattleMap.toggle()); await p.reload(); await settled(p); await ev(() => { showTab('play'); renderPlay(); renderCombatBar(); }); await settled(p);
  ok(await ev(()=>!!document.querySelector('#playMapSlot .bm') && document.querySelectorAll('#playMapSlot .bm-tok').length === 1 && BattleMap.on()), 'exploring: 🗺️ Map opens it on the Play screen with the party token, and that is kept after a reload');
  await ev(()=>BattleMap.toggle()); await p.reload(); await settled(p); await ev(() => { showTab('play'); renderPlay(); renderCombatBar(); }); await settled(p);
  ok(await ev(()=>!document.querySelector('#playMapSlot .bm') && !BattleMap.on() && BattleMap.all().on === true), 'closed again, it stays hidden after a reload (the fight setting is untouched)');
  await ev(()=>BattleMap.toggle()); await settled(p);
  // free movement out of combat
  const moved = await ev(()=>{ const p0 = BattleMap.state().tokens['pc-1']; return BattleMap.drop('pc-1', p0.x + 10, p0.y); });
  ok(moved, 'outside combat tokens move freely (50 ft in one go)');
  // a second map for another place, with its own light
  await ev(()=>{ BattleMap.newMap('Cellar'); BattleMap.paint(4, 4, 'dark'); }); await settled(p);
  ok(await ev(()=>Object.keys(BattleMap.all().maps).length === 2 && BattleMap.state().name === 'Cellar' && !BattleMap.state().light['1,1'] && BattleMap.state().light['4,4'] === 'dark'), 'a new map has its own grid and light');
  ok(await ev(()=>/Cellar/.test(document.querySelector('#playMapSlot .bm-head').innerText)), 'the map name shows in its header');
  await ev(()=>BattleMap.switchMap('m1')); await settled(p);
  ok(await ev(()=>BattleMap.state().light['1,1'] === 'dim' && !BattleMap.state().light['4,4']), 'switching back brings Map 1 and its light');
  // campaign scene link
  await ev(()=>{ const g = SRDEngine.createGame({ seed: 't' }); g.dispatch({ type: 'loadModule' }); g.dispatch({ type: 'useScenePack', module: 'skt', site: 'nightstone', go: true }); localStorage.setItem('soloDndEngineGame', JSON.stringify(g.getState())); });
  const sc = await ev(()=>JSON.stringify(Battle.campaignScene()));
  ok(/drawbridge/.test(sc), 'the sheet knows the campaign scene', sc);
  await ev(()=>{ BattleMap.switchMap(Object.keys(BattleMap.all().maps).find(k=>k!=='m1')); BattleMap.linkScene(); }); await settled(p);
  ok(await ev(()=>/drawbridge/.test(BattleMap.state().scene)), 'Cellar map linked to the drawbridge scene');
  await ev(()=>BattleMap.switchMap('m1'));
  // the party moves on, then comes back: the linked map opens by itself
  await ev(()=>{ const g = SRDEngine.createGame({ state: JSON.parse(localStorage.getItem('soloDndEngineGame')) }); g.dispatch({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.towers', force: true }); localStorage.setItem('soloDndEngineGame', JSON.stringify(g.getState())); BattleMap.update(); }); await settled(p);
  ok(await ev(()=>BattleMap.all().current === 'm1'), 'another scene with no linked map: the current map stays');
  await ev(()=>{ const g = SRDEngine.createGame({ state: JSON.parse(localStorage.getItem('soloDndEngineGame')) }); g.dispatch({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.drawbridge', force: true }); localStorage.setItem('soloDndEngineGame', JSON.stringify(g.getState())); BattleMap.update(); }); await settled(p);
  ok(await ev(()=>BattleMap.state().name === 'Cellar'), 'back in the linked scene: its map opens by itself', await ev(()=>BattleMap.state().name));
  // into a fight: same map, tokens kept, foes placed
  const before = await ev(()=>JSON.stringify(BattleMap.state().tokens['pc-1']));
  await ev(() => { $('newEnemyName').value='Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value=1; addEnemy(); }); await settled(p);
  ok(await ev(()=>document.querySelectorAll('#playMapSlot .bm-tok.foe').length === 1), 'a foe added before the fight shows on the exploring map');
  await ev(()=>{ startCombat(); clearTimeout(autoTimer); }); await settled(p);
  ok(await ev(()=>!!document.querySelector('#btMapSlot .bm') && !document.querySelector('#playMapSlot .bm') && BattleMap.state().name === 'Cellar'), 'combat starts: the same map moves into the Battle view');
  ok(await ev(()=>JSON.stringify(BattleMap.state().tokens['pc-1'])) === before, 'party token stays where it was');
  await ev(()=>{ const i = S.combat.order.findIndex(o=>o.id==='pc-1'); S.combat.turn=i; announceTurn(); clearTimeout(autoTimer); Battle.render(); }); await settled(p);
  const far = await ev(()=>{ const p0 = BattleMap.state().tokens['pc-1']; const ok1 = BattleMap.drop('pc-1', p0.x, p0.y + 8); return ok1; });
  ok(!far && /Not enough movement/.test(await ev(()=>[...document.querySelectorAll('.log-entry')].slice(-1)[0].innerText)), 'in combat a 40 ft drag with 30 ft Speed is refused');
  await p.screenshot({ path: TMP('maps1.png') });
  await ev(()=>endCombat()); await settled(p);
  ok(await ev(()=>!!document.querySelector('#playMapSlot .bm')), 'after the fight the map is back on the Play screen');
  await p.screenshot({ path: TMP('maps2.png') });
  await ev(()=>BattleMap.toggle()); await settled(p);
  ok(await ev(()=>!document.querySelector('#playMapSlot .bm')), 'the DM can hide it again');
  await p.reload(); await settled(p);
  ok(await ev(()=>Object.keys(BattleMap.all().maps).length === 2 && !BattleMap.on()), 'maps kept after reload');
  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
