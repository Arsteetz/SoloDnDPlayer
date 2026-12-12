// 🧭 Map travel (README "Map travel"): pick a scene pack's encounter table and a number of days. Run: node tests/maptravel.test.js [app folder]
//   1. engine: the SKT tables (every die face once, every monster known), travelDays (clock, encounter checks, camp,
//      a fight pauses, Carry on, Stop), Roll once, the rolled fight and its dice counts, refusals, the old map actions gone,
//      an old save made mid-journey still loads and travels, a slip in a table is a warning
//   2. Adventure page: the Map travel box (source, table, days), Travel, Roll once, a rolled fight goes to 🎲 Play
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

// ---------- 1: engine ----------
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'module.js', 'world.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), { filename: f }));
const sktFile = path.join(ROOT, 'modules/private/skt/pack.js');
if (fs.existsSync(sktFile)) vm.runInThisContext(fs.readFileSync(sktFile, 'utf8'), { filename: 'skt/pack.js' });
const E = globalThis.SRDEngine;
// a tiny made-up pack: one table that always fights, one that never does
E.registerModule({ id: 'road-test', title: 'Road Test', scenes: [{ id: 'a', title: 'A' }],
  bestiary: [{ id: 'big-rat', srd: 'giant-rat', overrides: { name: 'Big Rat' } }],
  encounterTables: [
    { id: 'rats', title: 'Rats', dice: 'd4', chance: { dice: '1d20', min: 1 }, rows: [{ min: 1, max: 4, result: 'Rats!', note: 'Squeak.', encounter: { title: 'Rats', creatures: [{ ref: 'road-test:big-rat', count: '1d4+1' }, { ref: 'srd:goblin-warrior', count: '1d2-2' }] } }] },
    { id: 'calm', title: 'Calm road', dice: 'd6', chance: { dice: '1d20', min: 21 }, rows: [{ min: 1, max: 6, result: 'Birdsong.' }] },
    { id: 'birds', title: 'Birds', dice: 'd6', chance: { dice: '1d20', min: 1 }, rows: [{ min: 1, max: 6, result: 'Crows overhead.' }] }
  ] });
const hero = { name: 'Tara', level: 3, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 18, hp: 28, maxHp: 28, hitDice: { die: 10, max: 3, used: 0 }, attacks: [{ name: 'Longsword', toHit: 5, damage: [{ dice: '1d8+3', type: 'slashing' }] }] };
const newGame = seed => { const g = E.createGame({ seed }); g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' }); g.dispatch({ type: 'loadModule' }); return g; };
const W = g => g.context().systems.world;
const log = g => g.view().log.map(l => l.text);

if (E.MODULES.skt) {
  const p = E.MODULES.skt, tabs = p.encounterTables || [];
  ok(tabs.map(t => t.id).join() === 'wild-forest,wild-grassland,wild-hills,wild-mountains,wild-road,wild-sea,wild-tundra,icewind-dale,aerial', 'Storm King\'s Thunder brings the seven terrain columns of Random Wilderness Encounters, Icewind Dale and the airship table', tabs.map(t => t.id));
  const holes = tabs.map(t => { const sides = +String(t.dice).replace(/^1?d/, ''); const hit = new Array(sides + 1).fill(0); t.rows.forEach(r => { for (let k = r.min; k <= r.max; k++) hit[k]++; }); return hit.slice(1).some(v => v !== 1) ? t.id : null; }).filter(Boolean);
  ok(!holes.length, 'every die face of every table gives exactly one result', holes);
  const refs = tabs.flatMap(t => t.rows.flatMap(r => ((r.encounter || {}).creatures || []).map(c => c.ref))).filter(ref => !E.lookupMonster(ref));
  ok(!refs.length, 'every monster in the tables is known (SRD or the pack\'s own)', refs);
  const v = E.validateModule(p); ok(v.ok && !v.warnings.some(w => /encounter table/i.test(w)), 'the pack validates with no table warnings', v.warnings);
  const forest = tabs[0].rows.map(r => r.result.split(':')[0].split(' ').slice(0, 2).join(' '));
  ok(forest.length === 16 && /Mounted bandits/.test(forest[0]) && /Travelers|hunters/.test(tabs[0].rows[15].result), 'Forest: bandits on 01-08 ... travelers (hunters) on 96-00', [tabs[0].rows[0].min, tabs[0].rows[0].max, tabs[0].rows[15].result]);
  const sea = tabs.find(t => t.id === 'wild-sea').rows.map(r => (r.encounter || {}).title || r.result.slice(0, 20));
  ok(sea.join('|') === 'Pirates|Northfolk raiders|3d6 friendly sea elv|Frost giant greatship|Merrow|A friendly vessel wi', 'Sea uses the sea versions (pirates, raiders, sea elves, greatship, merrow)', sea);
  // a long trip on the SKT forest table: each day passes, and it finishes or pauses for a fight
  const g = newGame('skt-road');
  const h0 = g.view().campaign.hours;
  let r = g.dispatch({ type: 'travelDays', pack: 'skt', table: 'wild-forest', days: 3 });
  let guard = 0; while (r.ok && W(g).road && guard++ < 10) { if (g.view().combat.active) g.dispatch({ type: 'endCombat' }); r = g.dispatch({ type: 'continueTravel' }); }
  ok(r.ok && !W(g).road, 'three days on the SKT forest table run to the end (carrying on after any fight)', r.error);
  ok(g.view().campaign.hours - h0 === 3 * 8 + 2 * 16, 'the clock moves 3 travel days: 8 hours on the road each, 16 in camp between them', g.view().campaign.hours - h0);
  ok(log(g).filter(x => /^🧭 Day \d of 3 on the road/.test(x)).length === 3 && log(g).some(x => /3 days on the road are over/.test(x)), 'the log has each day and the end of the trip');
  ok((g.view().campaign.journal || []).some(j => /Travelled 3 days \(Wilderness: Forest/.test(j.text)), 'the journal says how long the trip was');
} else console.log('SKIP the Storm King\'s Thunder pack is not in this copy');

{ // a fight pauses the trip; Carry on finishes that night's camp first
  const g = newGame('road-1');
  const h0 = g.view().campaign.hours;
  let r = g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'rats', days: 2 });
  const f = W(g).roadFight;
  ok(r.ok && W(g).road && W(g).road.day === 1 && W(g).road.daysLeft === 1 && W(g).road.camp, 'a fight on day 1 of 2 pauses the trip', W(g).road);
  ok(f && f.title === 'Rats' && f.creatures.length === 1 && f.creatures[0].count >= 2 && f.creatures[0].count <= 5, 'the rolled fight waits with its dice counts rolled (1d4+1 rats; 1d2-2 goblins is none and left out)', f);
  ok(g.view().campaign.hours - h0 === 8, 'only the day\'s 8 road hours have passed');
  ok(log(g).some(x => /🎲 Rats \(d4: \d\): Rats! Squeak\./.test(x)) && (g.view().campaign.journal || []).some(j => j.text === 'Rats: Rats!'), 'the result and its note are in the log, the result in the journal');
  r = g.dispatch({ type: 'startEncounter', title: f.title, creatures: f.creatures, runAuto: false });
  ok(r.ok && g.view().combat.active && !W(g).roadFight, 'Fight: the rolled foes are on the table and the waiting fight is cleared', r.error);
  ok(Object.values(g.view().creatures).filter(c => c.side === 'enemy').length === f.creatures[0].count && Object.values(g.view().creatures).some(c => c.name.startsWith('Big Rat')), 'as many Big Rats as were rolled');
  ok(!g.dispatch({ type: 'continueTravel' }).ok, 'no carrying on during the fight');
  ok(!g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'calm', days: 1 }).ok, 'no new trip during a fight');
  g.dispatch({ type: 'endCombat' });
  const tripBefore = JSON.stringify(W(g).road);
  r = g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'calm', days: 1 });
  ok(!r.ok && /already under way/.test(r.error) && JSON.stringify(W(g).road) === tripBefore, 'no new trip while one is paused: the paused trip is kept', r.error);
  const h1 = g.view().campaign.hours;
  r = g.dispatch({ type: 'continueTravel' });
  ok(r.ok && g.view().campaign.hours - h1 === 16 + 8, 'Carry on: camp for the night (16 h), then day 2 (8 h), where the rats come again', g.view().campaign.hours - h1);
  ok(!W(g).road && W(g).roadFight && log(g).some(x => /2 days on the road are over/.test(x)), 'a fight on the last day: the trip is over (no camp owed) and the fight waits');
  ok(!g.dispatch({ type: 'continueTravel' }).ok, 'nothing to carry on after the last day');
  // Stop, Avoid
  r = g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'rats', days: 5 });
  ok(!r.ok && /Fight, Ambush or Avoid it first/.test(r.error) && W(g).roadFight && !W(g).road, 'no trip while a rolled fight waits (Andrew: Fight, Ambush or Avoid first)', r.error);
  r = g.dispatch({ type: 'dropRoadFight' });
  ok(r.ok && !W(g).roadFight && log(g).some(x => /Rats: left behind/.test(x)), 'Avoid leaves the rolled fight unfought');
  g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'rats', days: 5 });
  r = g.dispatch({ type: 'stopTravel' });
  ok(r.ok && !W(g).road && log(g).some(x => /The trip ends after 1 of 5 days/.test(x)), 'Stop ends the trip where the party is');
  g.dispatch({ type: 'dropRoadFight' });
  ok(!g.dispatch({ type: 'stopTravel' }).ok && !g.dispatch({ type: 'continueTravel' }).ok, 'Stop and Carry on need a trip under way');
}
{ // a quiet trip, a long rest each night (or not), the solo tools hear each day
  const g = newGame('road-2'); g.view().creatures[g.party()[0].id].hp = 5;
  const days = []; E.registerCampaignSystem({ id: 'road-spy', on: { travelDay(d) { days.push(d.daysLeft); } } });
  const h0 = g.view().campaign.hours, t0 = g.view().time;
  let r = g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'calm', days: 3 });
  ok(g.view().campaign.hours - h0 === 56 && g.view().time - t0 === 56 * 3600, 'with a long rest each night, the clock and the game time both move 56 hours (the rest is not counted twice)', [g.view().campaign.hours - h0, (g.view().time - t0) / 3600]);
  ok(r.ok && !W(g).road && !W(g).roadFight && log(g).filter(x => /a quiet day/.test(x)).length === 3, 'Calm road: three quiet days, each with its encounter check in the log');
  ok(days.join() === '2,1,0', 'each road day tells the solo tools (travelDay, with the days left)', days);
  ok(g.party()[0].hp === 28, 'a long rest each night heals the party');
  g.view().creatures[g.party()[0].id].hp = 5;
  const h1 = g.view().campaign.hours, t1 = g.view().time;
  g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'calm', days: 2, autoRest: false });
  ok(g.party()[0].hp === 5, 'with Long rest each night off, nobody rests');
  ok(g.view().campaign.hours - h1 === 32 && g.view().time - t1 === 32 * 3600, 'without rests, the clock and the game time both move 32 hours', [g.view().campaign.hours - h1, (g.view().time - t1) / 3600]);
  delete E.CAMPAIGN_SYSTEMS['road-spy'];
  // a row without a fight on the last day just ends the trip
  r = g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'birds', days: 2 });
  ok(r.ok && !W(g).road && !W(g).roadFight && log(g).filter(x => /^🎲 Birds \(d6/.test(x)).length === 2, 'Birds: a result with no fight never pauses the trip');
}
{ // Roll once, refusals, the old map actions
  const g = newGame('road-3');
  const h0 = g.view().campaign.hours;
  let r = g.dispatch({ type: 'rollEncounter', pack: 'road-test', table: 'rats' });
  ok(r.ok && W(g).roadFight && g.view().campaign.hours === h0 && !log(g).some(x => /Encounter check/.test(x)), 'Roll once: a result now, no check and no time passing');
  r = g.dispatch({ type: 'rollEncounter', pack: 'road-test', table: 'birds' });
  ok(r.ok && !W(g).roadFight, 'a new roll replaces the waiting fight');
  const bad = [{ type: 'travelDays', pack: 'road-test', table: 'rats', days: 0 }, { type: 'travelDays', pack: 'road-test', table: 'rats', days: 61 }, { type: 'travelDays', pack: 'road-test', table: 'nope', days: 1 }, { type: 'travelDays', pack: 'nope', table: 'rats', days: 1 }, { type: 'rollEncounter', pack: 'road-test', table: 'nope' }];
  ok(bad.every(a => !g.dispatch(a).ok), 'refused: 0 or 61 days, an unknown table or pack');
  ok(['travel', 'fastTravel', 'setLocation'].every(t => { const x = g.dispatch({ type: t, to: 'x', location: 'x' }); return !x.ok; }), 'the old map actions (travel, fastTravel, setLocation) are gone and refused, not crashing');
  const g2 = E.createGame({ seed: 'road-4' }); g2.dispatch({ type: 'addCharacter', character: hero });
  ok(!g2.dispatch({ type: 'travelDays', pack: 'road-test', table: 'calm', days: 1 }).ok && !g2.dispatch({ type: 'rollEncounter', pack: 'road-test', table: 'calm' }).ok, 'no campaign: Map travel asks for one');
  ok(!('location' in W(g)) && !('journey' in W(g)) && !('routes' in W(g)) && !('teleport' in W(g)), 'the World context has no map location, journey, routes or teleport any more');
}
{ // an old save made on the road: a scripted campaign mid-journey, and a Free play save that kept its journey
  E.registerModule({ id: 'old-map', title: 'Old Map', start: 'x', scenes: [{ id: 'x', title: 'Town', location: 'town' }], locations: [{ id: 'town', name: 'Town', x: 1, y: 1, scene: 'x' }, { id: 'fort', name: 'Fort', x: 50, y: 50 }], routes: [{ from: 'town', to: 'fort', miles: 72, road: true }] });
  const g0 = newGame('old');
  const st = JSON.parse(g0.toJSON());
  st.campaign = Object.assign({}, st.campaign, { module: 'old-map', scene: 'x', visited: { x: true }, hours: 20,
    world: { location: 'town', gold: 7, items: [], factions: {}, nextUid: 1, journey: { to: 'fort', pace: 'normal', autoRest: true, legs: [{ from: 'town', to: 'fort', miles: 72, milesLeft: 48, road: true, terrain: null, navDC: 0 }] } } });
  let g; try { g = E.createGame({ state: st }); } catch (e) { g = null; ok(false, 'the old mid-journey save loads', e.message); }
  if (g) {
    ok(g.view().campaign.module === 'sandbox' && W(g).gold === 7 && !W(g).road, 'an old save made mid-journey loads as Free play, purse kept, no trip under way');
    ok(typeof g.context().systems.world === 'object' && !g.context().systems.world.error, 'its World context works', g.context().systems.world);
    ok(g.dispatch({ type: 'travelDays', pack: 'road-test', table: 'calm', days: 1 }).ok, 'and Map travel works from it');
    ok(!g.dispatch({ type: 'continueTravel' }).ok, 'the old journey is not carried on');
  }
  const st2 = JSON.parse(newGame('old2').toJSON()); st2.campaign.world = { location: 'town', gold: 3, items: [], factions: {}, nextUid: 1, journey: { to: 'fort', pace: 'fast', legs: [] } };
  const g2 = E.createGame({ state: st2 });
  ok(W(g2).gold === 3 && !W(g2).road && g2.dispatch({ type: 'rollEncounter', pack: 'road-test', table: 'birds' }).ok, 'a Free play save with an old journey in it loads and rolls');
}
{ // a slip in a table is a warning, not a pack that will not load
  const v = E.validateModule({ id: 'slip', title: 'Slip', scenes: [{ id: 'a' }], encounterTables: [{ id: 't', rows: [{ min: 1, max: 1, result: 'x', encounter: { creatures: [{ ref: 'srd:no-such-thing', count: 1 }] } }] }, { id: 't', rows: [] }] });
  ok(v.ok && v.warnings.some(w => /unknown creature "srd:no-such-thing"/.test(w)) && v.warnings.some(w => /Duplicate encounter table id "t"/.test(w)) && v.warnings.some(w => /has no rows/.test(w)), 'unknown monster, duplicate id, no rows: warnings, the pack still loads', v.warnings);
}

// ---------- 2: Adventure page ----------
(async () => {
  let puppeteer; try { puppeteer = require('puppeteer-core'); } catch (e) { console.log('SKIP browser part: puppeteer-core is not installed'); return done(); }
  const settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await ev(async () => {
    applyCharData({ version: 3, name: 'Bram', level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '30', maxHp: '30', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    saveNow(); await settled();
  });
  await p.goto(`file://${ROOT}/engine.html?packs=all`); await settled(p);
  const hasSkt = await ev(() => !!(SRDEngine.MODULES || {}).skt);
  if (!hasSkt) { console.log('SKIP browser part: the Storm King\'s Thunder pack is not in this copy'); await b.close(); return done(); }
  let r = await ev(async () => {
    const out = {}; window.__went = []; fightOnPlay.go = u => { __went.push(u); };
    const pane = () => document.querySelector('.eng-grid');   // the Adventure page: since UI overhaul Phase 4 the Map travel box is the Travel column (#advTravel)
    const box = () => document.querySelector('#advTravel .adv-travel #roadPack');
    out.box = [!!box(), !!document.getElementById('roadPack'), [...document.getElementById('roadTable').options].map(o => o.value).join(), document.getElementById('roadDays').value];
    addMyCharacter(); startCampaign(); await settled();
    out.noMap = [!pane().querySelector('svg'), !document.getElementById('travelTo'), !/Not on the map/.test(pane().textContent), !!document.getElementById('tripMiles')];
    // Roll once on the forest table until it gives a fight
    let fight = null;
    for (let i = 0; i < 40 && !fight; i++) { document.getElementById('roadTable').value = 'wild-forest'; [...pane().querySelectorAll('button')].find(x => /Roll once/.test(x.textContent)).click(); await settled(); fight = game.context().systems.world.roadFight; }
    out.camp = game.view().campaign && game.view().campaign.module;
    out.fight = [!!fight, fight && [...pane().querySelectorAll('.adv-row')].some(x => x.textContent.includes(fight.title) && /Fight/.test(x.textContent))];
    out.logged = [...document.querySelectorAll('#engLog *')].some(x => /🎲 Wilderness: Forest \(p\.69\) \(d100/.test(x.textContent));
    // Ambush: the rolled foes go to 🎲 Play, surprised
    [...pane().querySelectorAll('.adv-row button')].find(x => x.textContent.trim() === 'Ambush').click(); await settled();
    const req = JSON.parse(localStorage.getItem('soloDndFightRequest') || 'null');
    out.req = [req && /^adhoc\./.test(req.encounter), req && req.surprise, __went.join(), !game.context().systems.world.roadFight];
    out.foes = Object.values(game.view().creatures).filter(c => c.side === 'enemy' && c.encounter === (req || {}).encounter).length === fight.creatures.reduce((s, c) => s + Math.min(20, c.count), 0);   // the engine puts at most 20 of a kind on the table (engine/core.js spawn): 4d6 warriors or 2d6+10 goblins can roll more
    game.dispatch({ type: 'endCombat' }); renderAdventure(); await settled();
    // Travel: 2 days on the Road/Trail table, the days box and the source kept
    document.getElementById('roadTable').value = 'wild-road'; document.getElementById('roadTable').dispatchEvent(new Event('change')); await settled();
    document.getElementById('roadDays').value = '2'; document.getElementById('roadDays').dispatchEvent(new Event('change'));
    const h0 = game.view().campaign.hours;
    [...pane().querySelectorAll('button')].find(x => /🧭 Travel/.test(x.textContent)).click(); await settled();
    const w = game.context().systems.world;
    out.trip = [document.getElementById('roadTable').value, game.view().campaign.hours - h0, w.road ? `paused day ${w.road.day}` : 'done'];
    if (w.road) out.carry = !![...pane().querySelectorAll('button')].find(x => /Carry on \(1 day left\)/.test(x.textContent));
    return out;
  });
  ok(r.box[0] && r.box[1] && r.box[2] === 'wild-forest,wild-grassland,wild-hills,wild-mountains,wild-road,wild-sea,wild-tundra,icewind-dale,aerial' && r.box[3] === '1', 'the Adventure page has a 🧭 Map travel box: source (scene pack), table and days', r.box);
  ok(r.noMap.every(Boolean), 'no map, no Travel-to picker, no "Not on the map"; the World box keeps its 🚶 Trip', r.noMap);
  ok(r.camp === 'sandbox', 'Roll once plays in the running Free play campaign');
  ok(r.fight.every(Boolean), 'a rolled fight shows with Fight, Ambush and Avoid', r.fight);
  ok(r.logged, 'the roll is in the Adventure page\'s log');
  ok(r.req.join() === 'true,foes,index.html,true', 'Ambush hands the rolled fight to 🎲 Play with the foes surprised, and clears it', r.req);
  ok(r.foes, 'the foes on the table are the ones rolled');
  ok(r.trip[0] === 'wild-road' && ((r.trip[2] === 'done' && r.trip[1] === 32) || (r.trip[2] === 'paused day 1' && r.trip[1] === 8 && r.carry)), 'Travel: 2 days on the Road/Trail table (8 + 16 + 8 hours, or paused by a fight with Carry on)', r.trip);
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  done();
})();
function done() { console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0); }
