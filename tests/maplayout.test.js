// Map painter and layout fixes (playtest notes, 5 Dec):
// - Done in ⚙️ Set up puts the paint brushes away, so the map moves tokens again
// - a loaded map scrolls to the character you are playing; later redraws keep the scroll
// - wall lines follow the drag (no right-angle stubs at every corner of a square)
// - one place to play: both pages share one tab row; the Adventure page has no fight table (removed December 2026)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), os = require('os');
const ROOT = process.argv[2] || path.join(__dirname, '..');   // the SoloPlay folder, wherever it is
const TMP = f => path.join(os.tmpdir(), f);                    // scratch files and screenshots
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { errs.push('DIALOG ' + d.message().slice(0, 60)); d.accept(); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };
  await ev(() => { showTab('play'); $('charName').value = 'Brakka'; saveNow(); BattleMap.toggle(); BattleMap.set('zoom', 0.5); });   // half size: the whole 30 x 20 grid is on screen, nothing to scroll
  await settled(p);
  const geo = () => ev(() => { const r = document.getElementById('bmBoard').getBoundingClientRect(), st = BattleMap.state(); return { x: r.left, y: r.top, cell: st.cell * st.zoom }; });
  const at = async (cx, cy) => { const g = await geo(); return [g.x + cx * g.cell, g.y + cy * g.cell]; };
  const drag = async (pts, steps = 6) => { let [x, y] = await at(...pts[0]); await p.mouse.move(x, y); await p.mouse.down(); for (const q of pts.slice(1)) { [x, y] = await at(...q); await p.mouse.move(x, y, { steps }); } await p.mouse.up(); await settled(p); };
  const edges = () => ev(() => Object.keys(BattleMap.state().edges || {}).sort().join(' '));

  // ---------- Done puts the brushes away ----------
  await ev(() => { BattleMap.toggleSettings(); Terrain.setBrush('wall'); }); await settled(p);
  ok(await ev(() => document.getElementById('bmBoard').classList.contains('painting') && !!document.querySelector('.bm-painting')), 'with a brush on, the map says it is painting');
  await drag([[10.5, 2.5], [12.5, 2.5]]);
  ok(await ev(() => ['10,2', '11,2', '12,2'].every(k => BattleMap.state().terrain[k] === 'wall')), 'the wall brush paints while Set up is open');
  await ev(() => [...document.querySelectorAll('.bm-head button')].find(x => x.textContent === 'Done').click()); await settled(p);
  ok(await ev(() => !Terrain.brushing() && !BattleMap.all().brush && !BattleMap.all().open), 'Done closes Set up and switches the brush off');
  ok(await ev(() => !document.getElementById('bmBoard').classList.contains('painting') && !document.querySelector('.bm-painting')), 'the map is back to moving tokens (no crosshair, no painting chip)');
  const before = await ev(() => JSON.stringify(BattleMap.state().terrain));
  await drag([[14.5, 6.5], [17.5, 6.5]]);
  ok(await ev(() => JSON.stringify(BattleMap.state().terrain)) === before, 'dragging on the map after Done paints nothing');
  const tk = await ev(() => { const t = BattleMap.state().tokens[String(P.activeId)]; return [t.x, t.y]; });
  await drag([[tk[0] + 0.5, tk[1] + 0.5], [tk[0] + 3.5, tk[1] + 0.5]]);
  ok(await ev(([x, y]) => { const t = BattleMap.state().tokens[String(P.activeId)]; return t.x === x + 3 && t.y === y; }, tk), 'and dragging the token moves it', await ev(() => JSON.stringify(BattleMap.state().tokens[String(P.activeId)])));
  // the same with the light brush, and through the pickers in Set up
  await ev(() => { BattleMap.toggleSettings(); BattleMap.setBrush('dark'); }); await settled(p);
  await ev(() => BattleMap.toggleSettings()); await settled(p);
  ok(await ev(() => !BattleMap.all().brush), 'Done switches the light brush off too');
  await ev(() => BattleMap.setBrush('dim')); await settled(p);
  ok(await ev(() => BattleMap.all().open && [...document.querySelectorAll('.bm-head button')].some(x => x.textContent === 'Done')), 'picking a brush always shows Set up, with its Done button');
  await ev(() => BattleMap.toggleSettings());
  // a save made before this fix: Set up closed but a brush still on
  await ev(() => { const g = JSON.parse(localStorage.getItem('soloDndMap')); g.open = false; g.tbrush = 'edge'; g.brush = ''; localStorage.setItem('soloDndMap', JSON.stringify(g)); });
  await p.reload(); await settled(p);
  ok(await ev(() => !Terrain.brushing() && !document.getElementById('bmBoard').classList.contains('painting')), 'an older save with a brush left on opens in move-token mode');
  ok(await ev(() => ['10,2', '11,2', '12,2'].every(k => BattleMap.state().terrain[k] === 'wall')), 'painted walls are still there after a reload');

  // ---------- wall lines follow the drag ----------
  await ev(() => { Terrain.clear(); BattleMap.toggleSettings(); Terrain.setBrush('edge'); }); await settled(p);
  // a horizontal drag along grid line y=4 that wobbles and passes every corner of the squares on the way
  await drag([[5.45, 4.1], [6.0, 3.9], [6.55, 4.12], [7.02, 3.95], [7.5, 4.1], [8.0, 4.0], [8.6, 3.88]], 4);
  ok(await edges() === '5,4,h 6,4,h 7,4,h 8,4,h', 'a wobbly drag along one grid line makes one straight wall, no right-angle stubs', await edges());
  await ev(() => Terrain.clear());
  // the press lands nearer a vertical line, but the drag goes sideways: no vertical stub is left behind
  await drag([[5.06, 6.3], [8.6, 6.1]], 10);
  ok(await edges() === '5,6,h 6,6,h 7,6,h 8,6,h', 'a press nearer the other kind of line leaves no stub once the drag shows its direction', await edges());
  await ev(() => Terrain.clear());
  // a vertical drag
  await drag([[10.1, 3.5], [9.9, 6.6]], 10);
  ok(await edges() === '10,3,v 10,4,v 10,5,v 10,6,v', 'a vertical drag makes one straight vertical wall', await edges());
  await ev(() => Terrain.clear());
  // a fast drag (few pointer events) leaves no gaps
  await drag([[3.5, 8.05], [12.5, 8.0]], 2);
  ok(await edges() === [3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(x => x + ',8,h').sort().join(' '), 'a fast drag leaves no gaps', await edges());
  await ev(() => Terrain.clear());
  // a deliberate corner still works: right along y=10, then down along x=8
  await drag([[4.5, 10.0], [8.0, 10.05], [8.0, 13.5]], 10);
  ok(await edges() === '4,10,h 5,10,h 6,10,h 7,10,h 8,10,v 8,11,v 8,12,v 8,13,v'.split(' ').sort().join(' '), 'a deliberate turn draws an L that meets at the corner', await edges());
  // a click still toggles the nearest line; a click on a wall line removes it
  await ev(() => Terrain.clear());
  let [cx, cy] = await at(10.03, 6.5); await p.mouse.click(cx, cy); await settled(p);
  ok(await edges() === '10,6,v', 'a click adds the nearest wall line', await edges());
  await p.mouse.click(cx, cy); await settled(p);
  ok(await edges() === '', 'a second click removes it', await edges());
  // dragging along an existing wall line, starting on it, removes that run
  await drag([[3.5, 8.0], [6.5, 8.0]]); const made = await edges();
  await drag([[3.5, 8.0], [6.5, 8.0]]);
  ok(made === '3,8,h 4,8,h 5,8,h 6,8,h' && await edges() === '', 'dragging along a wall line removes it again', made + ' -> ' + await edges());
  // walls still block movement and sight
  await ev(() => { Terrain.clear(); Terrain.setEdge(4, 5, 'v', true); });
  ok(await ev(() => typeof Terrain.solid === 'function' && !!BattleMap.state().edges['4,5,v']), 'wall lines are stored as before (x,y,v|h)');
  await ev(() => { Terrain.clear(); BattleMap.toggleSettings(); });

  // ---------- the map centres on the character you play ----------
  await ev(() => { BattleMap.set('zoom', 1); BattleMap.set('across', 80); BattleMap.set('rows', 60); const st = BattleMap.state(); st.tokens[String(P.activeId)] = { x: 55, y: 40 }; BattleMap.all().open = false; localStorage.setItem('soloDndMap', JSON.stringify(BattleMap.all())); });
  await p.reload(); await settled(p);
  const cen = () => ev(() => { const sc = document.querySelector('.bm-scroll'), t = document.querySelector(`.bm-tok[data-key="${P.activeId}"]`); const a = sc.getBoundingClientRect(), r = t.getBoundingClientRect();
    return { dx: Math.round((r.left + r.width / 2) - (a.left + sc.clientWidth / 2)), dy: Math.round((r.top + r.height / 2) - (a.top + sc.clientHeight / 2)), l: sc.scrollLeft, t: sc.scrollTop }; });
  let c = await cen();
  ok(Math.abs(c.dx) <= 2 && Math.abs(c.dy) <= 2 && c.l > 0 && c.t > 0, 'a loaded map scrolls to the character you are playing', JSON.stringify(c));
  // redraws keep the scroll where the player left it
  await ev(() => { const sc = document.querySelector('.bm-scroll'); const seen = new Promise(r => sc.addEventListener('scroll', r, { once: true })); sc.scrollLeft = 300; sc.scrollTop = 200; return seen.then(() => {}); }); await settled(p);
  await ev(() => { BattleMap.toggleSettings(); }); await settled(p); await ev(() => BattleMap.toggleFree()); await settled(p); await ev(() => { BattleMap.toggleFree(); renderPlay(); }); await settled(p);
  c = await cen(); ok(c.l === 300 && c.t === 200, 'later redraws (Set up, Free move) keep the scroll where you left it', JSON.stringify(c));
  await ev(() => BattleMap.toggleSettings());
  // hide and show the map: centred again
  await ev(() => BattleMap.toggle()); await settled(p); await ev(() => BattleMap.toggle()); await settled(p);
  c = await cen(); ok(Math.abs(c.dx) <= 2 && Math.abs(c.dy) <= 2, 'showing the map again centres it', JSON.stringify(c));
  // a map loaded while another tab is showing is centred when Play opens
  await ev(() => showTab('character')); await p.reload(); await settled(p);
  await ev(() => showTab('play')); await settled(p);
  c = await cen(); ok(Math.abs(c.dx) <= 2 && Math.abs(c.dy) <= 2, 'a map loaded behind another tab is centred when Play opens', JSON.stringify(c));
  // a fight (the Battle view's own map slot) centres too
  await ev(() => { $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy(); startCombat(); clearTimeout(autoTimer); }); await settled(p);
  c = await cen(); ok(Math.abs(c.dx) <= 2 && Math.abs(c.dy) <= 2, 'the Battle view opens with the map on your character', JSON.stringify(c));
  // the stat block that was only on the Adventure page's fight table is on the foe card's ⋯ panel
  await ev(() => { const e = S.enemies[0]; Battle.expanded[e.id] = true; Battle.render(); }); await settled(p);
  ok(await ev(() => { const d = document.querySelector('.bt-card .bt-statblock'); return !!d && /Stat block: Goblin Warrior/.test(d.textContent) && /Nimble Escape/.test(d.textContent) && /Darkvision/.test(d.textContent); }), 'a foe card\'s ⋯ panel shows its stat block (traits, actions, senses)');
  ok(await ev(() => Monsters.statBlockHTML({ name: 'Bob', monster: '' }) === ''), 'a foe typed in by hand has no stat block box');
  await ev(() => { Battle.expanded = {}; endCombat(); }); await settled(p);
  // a new map: centred as far as it can scroll (it is not wider than the screen, so only up and down)
  await ev(() => { BattleMap.newMap('Small'); }); await settled(p);
  c = await cen(); ok(c.l === 0 && Math.abs(c.dy) <= 2, 'switching to another map centres that one (and never scrolls past its edge)', JSON.stringify(c));
  await ev(() => BattleMap.set('zoom', 0.4)); await settled(p);
  c = await cen(); ok(c.l === 0 && c.t === 0, 'a map that fits on screen is not scrolled', JSON.stringify(c));

  // ---------- one place to play ----------
  ok(await ev(() => { const a = document.querySelector('.tabs a.tab-btn[href="engine.html"]'); return !!a && /Adventure/.test(a.textContent) && document.querySelector('.tabs').firstElementChild === a; }), 'the sheet has an 📚 Adventure tab in its tab row');
  ok(await ev(() => !document.querySelector('.header-controls a[href="engine.html"]')), 'the separate Encounter Table button is gone (the tab replaces it)');
  ok(await ev(() => ['play', 'character'].every(t => document.querySelector(`.tab-btn[data-tab="${t}"]`)) && !document.querySelector('.tab-btn[data-tab="inventory"]') && !!$('charTab-spells') && !!$('charPanel-spells')), 'Play and Character tabs are still there (Inventory and Spells are sub-tabs of the Character tab)');
  ok(await ev(() => ['syncFeatures(true)', 'partyShortRest()', 'partyLongRest()'].every(f => document.querySelector(`.header-controls [onclick="${f}"]`)) && !!document.querySelector('#tab-character .char-tools [onclick="Builder.open()"]') && !!document.querySelector('.header-controls a[href="rules.html"]') && !!$('charLevelNum')), 'every other header control is still there');
  await ev(() => showTab('spells'));
  await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  ok(await ev(() => [...document.querySelectorAll('.header .tabs .tab-btn')].map(a => a.textContent.replace(/[^A-Za-z& ]/g, '').trim()).join('|')) === 'Adventure|Play|Character|Map Prep|Journal', 'the Adventure page shows the same tab row (🗺️ Map Prep and 📓 Journal too, as on the sheet)', await ev(() => [...document.querySelectorAll('.header .tabs .tab-btn')].map(a => a.textContent).join('|')));
  ok(await ev(() => document.querySelector('.header .tabs .tab-btn.active').textContent.includes('Adventure')), 'with Adventure marked as the open tab');
  const vis = id => ev(id => { const e = document.getElementById(id); return !!e && e.offsetParent !== null; }, id);
  ok(!(await ev(() => document.getElementById('turnCol'))) && await vis('advPane') && await vis('engLog'), 'the Adventure page has no fight table any more; the campaign and its log show');
  ok(await ev(() => !document.querySelector('[data-left-tab="scene"]') && !document.getElementById('scenePane') && ['btnStart', 'btnAuto', 'btnNext', 'btnEnd', 'turnInfo', 'actorPanel', 'monSearch'].every(id => !document.getElementById(id))), 'no Creatures & fight table tab, no Start combat / turn / actor controls (fights are played on 🎲 Play)');
  ok(await ev(() => [...document.querySelectorAll('[data-left-tab]')].map(b => b.dataset.leftTab).join(',')) === 'adventure,setting', 'the left tabs are Adventure and Setting');
  ok(await ev(() => !!document.getElementById('jsonIn') && typeof runJson === 'function'), 'the JSON action console stays');
  await ev(() => setLeftTab('setting')); await settled(p);
  ok(await vis('settingPane') && !(await vis('advPane')), 'the Setting tab still switches');
  await ev(() => setLeftTab('adventure')); await settled(p);
  // ↻ Party from sheet: the button that lived on the old tab is on the Adventure tab
  ok(await ev(() => [...document.querySelectorAll('#advPane button')].some(b => /My party|Begin adventure with/.test(b.textContent))), 'Adventure offers + My party (Begin adventure with … when the sheet has a hero, NP-03)');
  await ev(() => addMyCharacter()); await settled(p);
  ok(await ev(() => [...document.querySelectorAll('#advPane button')].some(b => /↻ Party from sheet/.test(b.textContent))), 'with a party, it offers ↻ Party from sheet');
  // a save from before: a quick fight running on the removed fight table still loads, and can be ended
  await ev(() => { run({ type: 'spawn', monster: 'goblin-warrior', count: 2 }); run({ type: 'startCombat' }); }); await settled(p);
  await p.reload(); await settled(p);
  ok(await ev(() => game.view().combat.active && /not a campaign encounter/.test(document.getElementById('fightHint').textContent) && document.getElementById('fightHint').style.display !== 'none'), 'an old save with a fight-table fight loads and says so', await ev(() => document.getElementById('fightHint').textContent));
  await ev(() => document.querySelector('#fightHint button').click()); await settled(p);
  ok(await ev(() => !game.view().combat.active && game.creatures().every(c => c.kind === 'pc') && game.party().length >= 1 && document.getElementById('fightHint').textContent === ''), 'its button ends that fight, takes its foes away and keeps the party', await ev(() => JSON.stringify(game.creatures().map(c => c.id))));
  await ev(() => { undo(); }); await settled(p);
  ok(await ev(() => game.creatures().some(c => c.kind === 'monster')), 'Undo brings a cleared foe back');
  // the tab links open the sheet on that tab
  await Promise.all([p.waitForNavigation(), ev(() => [...document.querySelectorAll('.header .tabs a')].find(a => /Character/.test(a.textContent)).click())]); await settled(p);
  ok(await ev(() => /index\.html$/.test(location.pathname) && document.getElementById('tab-character').classList.contains('active')), 'the Character tab on the Adventure page opens the sheet on Character');
  await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  await Promise.all([p.waitForNavigation(), ev(() => [...document.querySelectorAll('.header .tabs a')].find(a => /Play/.test(a.textContent)).click())]); await settled(p);
  ok(await ev(() => document.getElementById('tab-play').classList.contains('active')), 'the Play tab opens the sheet on Play');
  ok(await ev(() => { const g = JSON.parse(localStorage.getItem('soloDndParty') || 'null'); return !!g && g.members.length >= 1; }), 'the party save is untouched by moving between the pages');

  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
