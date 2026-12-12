// 🗺️ Map Prep (js/mapprep.js): the library and editor, Start Combat with a prepared map, group initiative, traps,
// fire and loot in play, Search, export / import, and maps linked to scene pack fights (option 3).
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), os = require('os');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const TMP = f => path.join(os.tmpdir(), f);
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };
  const lastLog = (n = 6) => ev(n => [...document.querySelectorAll('.log-entry')].slice(-n).map(x => x.innerText).join(' || '), n);
  await ev(() => { $('charName').value = 'Torva'; showTab('play'); renderPlay(); renderCombatBar(); BattleMap.toggle(); }); await settled(p);
  const playBefore = await ev(() => JSON.stringify({ cur: BattleMap.all().current, map: BattleMap.state() }));

  // ---- the tab and the editor ----
  ok(await ev(() => !!document.querySelector('.tab-btn[data-tab="mapprep"]')), 'a 🗺️ Map Prep tab in the tab row');
  await ev(() => showTab('mapprep')); await settled(p);
  const id = await ev(() => MapPrep.create({ name: 'Goblin Cave', cols: 20, rows: 12 }));
  await ev(id => MapPrep.edit(id), id); await settled(p);
  ok(await ev(() => !!document.querySelector('#prepMapSlot .bm-board') && !document.querySelector('#prepMapSlot .bm-tok') && !!document.querySelector('#prepMapSlot .mp-tools')), 'the editor shows the board with Prep tools and no tokens');
  // UI-09: the Layout row holds the play map's brushes (light, walls, doors, terrain); Picture and grid shows the Set up fields
  ok(await ev(() => !!document.querySelector('#prepMapSlot .bm-settings') && /Squares across/.test(document.querySelector('#prepMapSlot .bm-settings').innerText) && !document.querySelector('#prepMapSlot .bm-speeds')
    && ['Light', 'Walls', 'Wall lines', 'Doors', 'Difficult', 'Water', 'Ice', 'Erase'].every(t => [...document.querySelectorAll('#prepMapSlot [aria-labelledby="mpLayL"] [role="radio"]')].some(b => b.textContent === t))), "the play map's Set up (walls, terrain, light) is there, without speeds and heights");
  await ev(() => {
    MapPrep.setTool('pc'); MapPrep.paintStart(); MapPrep.paint(2, 5); MapPrep.paintStart(); MapPrep.paint(2, 6);
    MapPrep.setOpt('monster', 'Goblin Warrior'); MapPrep.setTool('foe'); [[12, 4], [12, 5], [12, 6]].forEach(([x, y]) => { MapPrep.paintStart(); MapPrep.paint(x, y); });
    MapPrep.setOpt('trap', 'pit'); MapPrep.setOpt('tier', 0); MapPrep.setOpt('hidden', true); MapPrep.setTool('trap'); MapPrep.paintStart(); MapPrep.paint(5, 5);
    MapPrep.setTool('fire'); MapPrep.paintStart(); MapPrep.paint(5, 8);
    MapPrep.setOpt('loot', '50 gp, Potion of Healing, 2 Torch'); MapPrep.setTool('loot'); MapPrep.paintStart(); MapPrep.paint(3, 5);
    Terrain.setBrush('wall'); Terrain.paintStart(); Terrain.paint(8.5, 2.5); Terrain.paint(8.5, 3.5);
    BattleMap._.save(); BattleMap.update();
  }); await settled(p);
  ok(await ev(() => MapPrep.tool() === ''), 'picking a terrain brush puts the prep tool away');
  ok(await ev(() => document.querySelectorAll('#prepMapSlot .bm-mark').length === 8 && document.querySelectorAll('#prepMapSlot .tr-wall').length === 2), 'markers and walls are drawn in the editor', await ev(() => document.querySelectorAll('#prepMapSlot .bm-mark').length));
  // a second click on the same mark takes it away; a drag on it removes along the stroke
  await ev(() => { MapPrep.setTool('fire'); MapPrep.paintStart(); MapPrep.paint(9, 9); MapPrep.paintStart(); MapPrep.paint(9, 9); });
  ok(await ev(id => !MapPrep.get(id).marks['9,9'] && MapPrep.get(id).marks['5,8'].k === 'fire', id), 'clicking a mark again takes it away');
  ok(await ev(pb => { const b0 = JSON.parse(pb); return BattleMap.all().current === b0.cur && JSON.stringify(BattleMap.all().maps[b0.cur]) === JSON.stringify(b0.map); }, playBefore), 'editing left the play map untouched');
  await p.screenshot({ path: TMP('mapprep-editor.png') });
  await ev(() => showTab('play')); await settled(p);
  ok(await ev(pb => !BattleMap.prepping() && BattleMap.state() === BattleMap.all().maps[JSON.parse(pb).cur] && !!document.querySelector('#playMapSlot .bm-tok') && !document.querySelector('#prepMapSlot .bm'), playBefore), 'leaving the tab puts the play map back');
  await p.reload(); await settled(p);
  ok(await ev(id => { const m = MapPrep.get(id); return m && Object.keys(m.marks).length === 8 && m.terrain['8,2'] === 'wall' && m.marks['12,4'].monster === 'Goblin Warrior'; }, id), 'the prepared map is kept after a reload');

  // ---- Start Combat with the prepared map ----
  await ev(() => { showTab('play'); renderCombatBar(); }); await settled(p);
  ok(await ev(id => !!document.querySelector(`#mpStartMap option[value="${id}"]`) && $('mpStartMap').value === 'here' && !!document.querySelector('#mpStartMap option[value="blank"]'), id), 'the Start Combat map picker: This map (default), prepared maps, Blank grid');
  await ev(id => { $('mpStartMap').value = id; Battle.start(); clearTimeout(window.autoTimer); }, id); await settled(p);
  const fight = await ev(id => { const st = BattleMap.state(); const gob = S.enemies.filter(e => /Goblin Warrior/.test(e.name));
    return { active: S.combat.active, cur: BattleMap.all().current, n: gob.length, inits: gob.map(e => e.init), bonus: gob.map(e => e.initBonus), pos: gob.map(e => st.tokens['e:' + e.id]), pc: st.tokens['pc-1'], wall: st.terrain['8,2'], shown: BattleMap.on() }; }, id);
  ok(fight.active && fight.cur === 'prep:' + id && fight.shown, 'one press: the prepared map is loaded and shown and the fight starts', JSON.stringify(fight).slice(0, 200));
  ok(fight.n === 3 && JSON.stringify(fight.pos) === JSON.stringify([{ x: 12, y: 4 }, { x: 12, y: 5 }, { x: 12, y: 6 }]), 'the 🟥 starts brought three Goblin Warriors, each on its start', JSON.stringify(fight.pos));
  ok(fight.pc && fight.pc.x === 2 && fight.pc.y === 5 && fight.wall === 'wall', 'the hero is on the first 🟦 start and the walls came along');
  ok(new Set(fight.inits).size === 1, 'the three Goblin Warriors share one Initiative roll', fight.inits.join(','));
  const ilog = await ev(() => [...document.querySelectorAll('.log-entry')].map(x => x.innerText).filter(t => /Combat starts/.test(t)).pop() || '');
  ok(ilog.includes(await ev(() => memberName(activeMember()))) && /Goblin Warrior 3/.test(ilog), 'the log has the Initiative of hero and foes', ilog.slice(0, 200));
  await p.screenshot({ path: TMP('mapprep-fight.png') });
  ok(await ev(() => !document.querySelector('#btMapSlot .bm-mark.mk-trap') && !!document.querySelector('#btMapSlot .bm-mark.mk-loot') && !!document.querySelector('#btMapSlot .bm-mark.mk-fire') && !document.querySelector('#btMapSlot .bm-mark.mk-pc')), 'in play: the hidden trap and the starts are not drawn; fire and loot are');
  await ev(() => { endCombat(); S.enemies = []; renderEnemies(); }); await settled(p);
  // foes from elsewhere (added by hand) stay and take the starts; no monsters are added
  await ev(() => { $('newEnemyName').value = 'Bandit'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy(); }); await settled(p);
  await ev(id => { renderCombatBar(); $('mpStartMap').value = id; Battle.start(); clearTimeout(window.autoTimer); }, id); await settled(p);
  const f2 = await ev(() => { const st = BattleMap.state(); return { names: S.enemies.filter(e => e.hp > 0).map(e => e.name), pos: S.enemies.map(e => st.tokens['e:' + e.id]) }; });
  ok(f2.names.length === 2 && f2.names.every(n => /Bandit/.test(n)) && f2.pos[0].x === 12 && f2.pos[0].y === 4 && f2.pos[1].y === 5, 'foes already on the table stay and take the 🟥 starts', JSON.stringify(f2));
  await ev(() => { endCombat(); S.enemies = []; renderEnemies(); }); await settled(p);

  // ---- ▶ Play this map, then traps, loot, fire and Search outside a fight ----
  await ev(id => { showTab('mapprep'); MapPrep.play(id); }, id); await settled(p);
  ok(await ev(id => !S.combat.active && BattleMap.all().current === 'prep:' + id && document.querySelector('#tab-play').classList.contains('active') && S.enemies.length === 3, id), '▶ Play loads it on 🎲 Play with its foes, without starting the fight');
  const gp0 = await ev(() => parseInt($('cur-gp').value) || 0);
  await ev(() => BattleMap.drop('pc-1', 3, 5)); await settled(p); await new Promise(r => setTimeout(r, 50)); await settled(p);
  const loot = await ev(() => ({ gp: parseInt($('cur-gp').value) || 0, inv: S.inventory.map(i => i.name + ':' + i.qty), taken: BattleMap.state().marks['3,5'].taken }));
  ok(loot.gp === gp0 + 50 && loot.inv.includes('Potion of Healing:1') && loot.inv.some(x => /^Torch:/.test(x)) && loot.taken, 'ending a move on loot picks it up: coins to the purse, items to the inventory', JSON.stringify(loot));
  ok(await ev(() => !document.querySelector('#playMapSlot .bm-mark.mk-loot')), 'taken loot is no longer drawn');
  ok(await ev(() => /🔎 Search/.test(document.querySelector('#playMapSlot .bm-head').innerText)), 'the map header offers 🔎 Search / 🧐 Study while hidden traps are left');
  // Study (the pit is a Study trap) with a sure success
  await ev(() => { window.__qr = window.quickRoll; window.quickRoll = () => 30; });
  const found = await ev(() => MapPrep.search('Study'));
  await ev(() => { window.quickRoll = window.__qr; }); await settled(p);
  ok(found === 1 && await ev(() => !!document.querySelector('#playMapSlot .bm-mark.mk-trap')) && /Found a trap: Hidden Pit/.test(await lastLog(3)), 'Study within 15 ft finds the hidden pit, and it is drawn', found);
  const hp0 = await ev(() => parseInt($('charHP').value));
  await ev(() => BattleMap.drop('pc-1', 5, 5)); await settled(p); await new Promise(r => setTimeout(r, 50)); await settled(p);
  const hp1 = await ev(() => parseInt($('charHP').value));
  ok(hp1 < hp0 && /Hidden Pit/.test(await lastLog(6)), 'ending a move on the trap springs it on that hero', `${hp0} -> ${hp1}`);
  ok(await ev(() => !!document.querySelector('#playMapSlot .bm-mark.mk-trap.spent') && !(P.traps && P.traps.pit)), 'a sprung pit is spent (greyed); the trap window\'s own state is untouched');
  await ev(() => BattleMap.drop('pc-1', 5, 8)); await settled(p); await new Promise(r => setTimeout(r, 50)); await settled(p);
  ok(await ev(() => Hazards.burning()) && /You are burning/.test(await lastLog(3)), 'ending a move on the fire hazard sets the hero Burning');
  const gob = await ev(() => { BattleMap.drop('pc-1', 2, 9); const e = S.enemies[0]; BattleMap.drop(e, 6, 9); return e.id; }); await settled(p); await new Promise(r => setTimeout(r, 50));
  await ev(id => BattleMap.drop(S.enemies.find(e => e.id === id), 5, 8), gob); await settled(p); await new Promise(r => setTimeout(r, 50)); await settled(p);
  ok(await ev(id => !!S.enemies.find(e => e.id === id).burning, gob), 'a foe that ends its move on fire burns too');
  // the play copy is fresh on the next load: loot back, trap armed again
  await ev(id => { S.enemies = []; MapPrep.load(id); }, id); await settled(p);
  ok(await ev(() => { const mk = BattleMap.state().marks; return !mk['3,5'].taken && !mk['5,5'].state && !mk['5,5'].found; }), 'loading the map again gives a fresh copy: loot back, trap reset');
  ok(await ev(id => Object.keys(BattleMap.all().maps).filter(k => k === 'prep:' + id).length === 1 && !!MapPrep.get(id) && !MapPrep.get(id).marks['3,5'].taken, id), 'one play copy per prepared map; the prepared map itself never changes in play');

  // ---- a picture: the play copy shows the prepared map's picture and never deletes it ----
  await ev(id => { showTab('mapprep'); MapPrep.edit(id); }, id); await settled(p);
  await ev(async () => { const c = document.createElement('canvas'); c.width = 400; c.height = 240; const g = c.getContext('2d'); g.fillStyle = '#884'; g.fillRect(0, 0, 400, 240); await BattleMap.setImage(c.toDataURL('image/png')); });
  await ev(() => showTab('play')); await ev(id => { S.enemies = []; MapPrep.play(id); }, id); await new Promise(r => setTimeout(r, 300)); await settled(p);
  ok(await ev(() => BattleMap.state().hasImg && /url\(/.test(document.querySelector('#playMapSlot .bm-board').style.backgroundImage)), 'the play copy shows the prepared map\'s picture');
  await ev(async () => { await BattleMap.clearImage(); });
  const still = await ev(id => new Promise(res => { const r = indexedDB.open('soloDndMap', 1); r.onsuccess = () => { const q = r.result.transaction('files').objectStore('files').get('prepimg:' + id); q.onsuccess = () => res(!!q.result); }; }), id);
  ok(still && await ev(id => MapPrep.get(id).hasImg, id), 'removing the picture from the play copy leaves the prepared map\'s picture alone');
  // ---- Blank grid ----
  await ev(() => { S.enemies = []; $('newEnemyName').value = 'Bandit'; onEnemyNameInput(); addEnemy(); renderCombatBar(); $('mpStartMap').value = 'blank'; Battle.start(); clearTimeout(window.autoTimer); }); await settled(p);
  ok(await ev(id => S.combat.active && BattleMap.all().current !== 'prep:' + id && !Object.keys(BattleMap.state().terrain || {}).length, id), 'Blank grid: the fight starts on a new empty map');
  await ev(() => { endCombat(); S.enemies = []; renderEnemies(); }); await settled(p);
  // ---- editing is refused during a fight ----
  await ev(() => { $('newEnemyName').value = 'Bandit'; onEnemyNameInput(); addEnemy(); renderCombatBar(); $('mpStartMap').value = 'here'; Battle.start(); clearTimeout(window.autoTimer); }); await settled(p);
  ok(await ev(id => MapPrep.edit(id) === false && !BattleMap.prepping(), id), 'the editor stays closed while a fight runs');
  await ev(() => { endCombat(); S.enemies = []; renderEnemies(); }); await settled(p);

  // ---- export / import, copy, delete ----
  const exp = await ev(async id => { const o = await MapPrep.exportMap(id); return JSON.stringify(o); }, id);
  const id2 = await ev(async raw => MapPrep.importData(JSON.parse(raw)), exp);
  ok(await ev(([a, b]) => { const x = MapPrep.get(a), y = MapPrep.get(b); return y && y.name === x.name && JSON.stringify(y.marks) === JSON.stringify(x.marks) && y.terrain['8,2'] === 'wall'; }, [id, id2]), 'export then import gives the same map under a new id');
  ok(await ev(async () => (await MapPrep.importData({ kind: 'other' })) === null), 'a file that is not a map is refused');
  const id3 = await ev(async id => MapPrep.copy(id), id);
  ok(await ev(([a, c]) => MapPrep.get(c).name === MapPrep.get(a).name + ' (copy)', [id, id3]), '⧉ Copy');
  await ev(c => MapPrep.remove(c, true), id3);
  ok(await ev(c => !MapPrep.get(c), id3), '🗑️ Delete');
  const fromPlay = await ev(async () => MapPrep.fromPlay(Object.keys(BattleMap.all().maps).find(k => !BattleMap.all().maps[k].fromPrep)));
  ok(await ev(f => !!MapPrep.get(f) && !Object.keys(MapPrep.get(f).tokens).length, fromPlay), '📋 From a play map copies the layout, not the tokens');

  // ---- option 3: a map linked to a scene pack encounter loads with that fight ----
  const link = await ev(() => { const l = MapPrep.links().find(([v]) => /^enc:skt:/.test(v)); return l ? l[0] : null; });
  ok(!!link, 'scene pack encounters are offered as links', link);
  await ev(([id, ref]) => MapPrep.setLink(id, ref), [id, link]);
  const enc = link.split(':')[2];
  await ev(enc => { const g = SRDEngine.createGame({ seed: 't' }); g.dispatch({ type: 'loadModule' }); const r = g.dispatch({ type: 'startEncounter', pack: 'skt', encounter: enc, runAuto: false }); localStorage.setItem('soloDndEngineGame', JSON.stringify(g.getState())); window.__adhoc = Object.keys(g.getState().campaign.adhoc || {}).pop(); return r.ok; }, enc);
  const adhoc = await ev(() => window.__adhoc);
  ok(JSON.stringify(await ev(a => MapPrep.refsOf(a), adhoc)).includes(link), 'a campaign fight knows its pack encounter', adhoc);
  await ev(() => { BattleMap.switchMap(Object.keys(BattleMap.all().maps)[0]); S.enemies = []; });
  const loaded = await ev(a => Battle.loadEncounter(a), adhoc); await settled(p);
  ok(loaded === true && await ev(id => BattleMap.all().current === 'prep:' + id && S.enemies.length > 0 && S.enemies.every(e => BattleMap.state().tokens['e:' + e.id]), id), 'loading that fight loads its linked map, with the fight\'s foes placed');
  await ev(() => renderCombatBar());
  ok(await ev(id => $('mpStartMap') && $('mpStartMap').value === id, id), 'the Start Combat picker picks the linked map for that fight');
  await ev(() => endCombat && S.combat.active && endCombat());

  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
