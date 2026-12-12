// A surprise strike starts the fight (BG3 style), and campaign fights are played on 🎲 Play (js/initiative.js, engine/layout.js).
// Run: node tests/initiative.test.js [app folder]
//   1. foes on the table, no fight started: the first attack lands, then Initiative (foes Surprised), then the action economy holds
//   2. someone else wins Initiative: the strike still landed; the hero waits for their turn
//   3. Extra Attack and Action Surge counts      4. rolls with no living foe stay free
//   5. hostile spells and Unarmed Strikes        6. the Adventure tab hands its fights to Play
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a); const wait = ms => new Promise(r => setTimeout(r, ms));

  const setup = () => ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 16, wis: 10, cha: 10 }, saves: {}, spellAbility: cls === 'Wizard' ? 'int' : '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.make = async (name, cls, lvl) => { const t = TT.answer(); applyCharData(TT.hero(name, cls, lvl)); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = [{ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; $('charHP').value = 60; hpChanged(true); saveNow(); };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.lines = from => [...$('log').children].slice(from).map(x => x.textContent); TT.log = from => TT.lines(from).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 500; e.fearless = true; e.dist = 5; return e; };
    // foes on the table and no fight started (as after 📜 Load foes); init: the foes' Initiative bonus
    TT.table = (names, init) => { clearTimeout(autoTimer); if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.conditions = {}; $('charHP').value = 60; hpChanged(true);
      const es = names.map(x => TT.foe(x)); es.forEach(e => { e.initBonus = init || 0; }); S.targetId = es[0].id; renderEnemies(); renderPlay(); return es; };
    TT.hits = from => TT.lines(from).filter(x => /Longsword → /.test(x)).length;
    TT.stop = () => { clearTimeout(autoTimer); };
  });
  await setup();
  await ev(() => TT.make('Bram', 'Fighter', 1));

  // ---------- 1: an attack on a loaded foe rolls Initiative; then one Attack action a turn ----------
  let r = await ev(() => {
    const out = {}; const [a, c] = TT.table(['Worg', 'Worg'], -30); TT.rig(0.6);
    out.before = [S.combat.active, !!document.querySelector('#actionsBar .bt-act[data-uid^="w:"]')];
    const m0 = TT.mark(), hp0 = a.hp;
    for (let k = 0; k < 8; k++) rollAttack(77);
    TT.stop(); TT.rig(null);
    out.log = TT.log(m0); out.hits = TT.hits(m0); out.refused = TT.lines(m0).filter(x => /Action already used this turn/.test(x)).length;
    out.state = [S.combat.active, S.combat.round, Battle.myTurn(), Battle.turn().action, a.hp < hp0, c.hp === 500, S.targetId === a.id]; out.surprise = S.combat.surprise;
    // the turn ends: the next turn of the hero gives one Attack action again
    for (let k = 0; k < 12; k++) { nextTurn(); TT.stop(); if (Battle.myTurn()) break; }
    TT.rig(0.6); const m1 = TT.mark(); for (let k = 0; k < 4; k++) rollAttack(77); TT.rig(null); out.next = [S.combat.round, TT.hits(m1)];
    return out;
  });
  ok(r.before[0] === false && r.before[1], 'foes on the table, no fight started: the attack buttons are there', r.before);
  ok(/^⚔️ Longsword → Worg/.test(r.log) && /Surprise strike! Bram attacks Worg before anyone could react\. Roll Initiative! The foes did not see it coming: they are Surprised/.test(r.log) && /enemies are surprised/i.test(r.log) && r.log.indexOf('Longsword → Worg') < r.log.indexOf('Surprise strike') && r.log.indexOf('Surprise strike') < r.log.indexOf('Combat starts!'), 'the first attack lands at once, then Initiative is rolled with the foes Surprised', r.log.slice(0, 260));
  ok(r.hits === 2 && r.refused === 6, 'eight clicks: the surprise strike, then one Attack action on the hero\'s first turn; six are refused (Action already used)', [r.hits, r.refused]);
  ok(r.state.join() === 'true,1,true,true,true,true,true', 'the fight is running, it is the hero\'s turn, the Action is spent, only the target was hit', r.state);
  ok(r.surprise === 'foes', 'the fight is marked as the foes being surprised', r.surprise);
  ok(r.next[0] === 2 && r.next[1] === 1, 'after the turn passes the hero gets one Attack action again', r.next);

  // ---------- 2: a foe wins Initiative: the attack waits ----------
  r = await ev(() => {
    const out = {}; const [a] = TT.table(['Worg'], 40); TT.rig(0.5);
    const m0 = TT.mark(), hp0 = a.hp; rollAttack(77); TT.stop(); const hp1 = a.hp; rollAttack(77); rollAttack(77); TT.rig(null);
    out.log = TT.log(m0); out.state = [S.combat.active, Battle.myTurn(), hp1 < hp0, a.hp === hp1, TT.hits(m0), Battle.turn().action];
    const cur = S.combat.order[S.combat.turn]; out.first = String(cur.id) === String(a.id);
    return out;
  });
  ok(r.state.join() === 'true,false,true,true,1,false' && r.first, 'a foe that wins Initiative acts first: the surprise strike still landed, and no more attacks until the hero\'s turn', r.state);
  ok((r.log.match(/Not your turn/g) || []).length === 2, 'the clicks after it are refused: not your turn', r.log.slice(-160));

  // ---------- 3: Extra Attack and Action Surge ----------
  await ev(() => { if (S.combat.active) endCombat(); return TT.make('Bram', 'Fighter', 5); });
  r = await ev(() => {
    const out = {}; TT.table(['Ogre', 'Ogre'], -30); TT.rig(0.6);
    let m0 = TT.mark(); for (let k = 0; k < 6; k++) rollAttack(77); TT.stop(); out.two = TT.hits(m0) - 1;   // the first is the surprise strike
    const surge = S.trackers.find(t => /^Action Surge/.test(t.name)); out.surge = !!surge;
    if (surge) { useFeature(surge.id); m0 = TT.mark(); for (let k = 0; k < 6; k++) rollAttack(77); out.four = TT.hits(m0); }
    // the Bonus Action is one a turn too
    const sw = S.trackers.find(t => /^Second Wind/.test(t.name)); out.sw = !!sw;
    if (sw) { $('charHP').value = 20; hpChanged(true); useFeature(sw.id); m0 = TT.mark(); useFeature(sw.id); out.bonus = [Battle.turn().bonus, /Bonus Action already used/.test(TT.log(m0))]; }
    TT.rig(null); return out;
  });
  ok(r.two === 2, 'a level 5 Fighter: the surprise strike, then two attacks from the Attack action (Extra Attack), then no more', r.two);
  ok(r.surge && r.four === 2, 'Action Surge gives one more Attack action (two more attacks), then no more', [r.surge, r.four]);
  ok(r.sw && r.bonus && r.bonus[0] === true && r.bonus[1], 'one Bonus Action a turn', r.bonus);

  // ---------- 4: nothing hostile: rolls stay free outside a fight ----------
  r = await ev(() => {
    const out = {}; if (S.combat.active) endCombat(); S.enemies = []; S.targetId = null; TT.rig(0.6);
    let m0 = TT.mark(); for (let k = 0; k < 3; k++) rollAttack(77); out.none = [TT.lines(m0).filter(x => /Longsword/.test(x)).length, S.combat.active];
    const e = TT.foe('Worg'); e.hp = 0; S.targetId = e.id; m0 = TT.mark(); for (let k = 0; k < 3; k++) rollAttack(77); out.dead = [TT.lines(m0).filter(x => /Longsword/.test(x)).length, S.combat.active];
    TT.rig(null); return out;
  });
  ok(r.none.join() === '3,false', 'with no foe on the table an attack roll is a free roll, as before', r.none);
  ok(r.dead.join() === '3,false', 'a defeated foe does not start a fight either', r.dead);

  // ---------- 5: spells and Unarmed Strikes ----------
  await ev(() => TT.make('Zed', 'Wizard', 3));
  r = await ev(async () => {
    const out = {}; let id = 9000; const ids = {};
    S.spells = ['Fire Bolt', 'Mage Armor', 'Magic Missile'].map(nm => { const d = SRDEngine.findSpell(nm); ids[nm] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; });
    for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 2 ? 4 : 0; S.spellSlots[l].used = 0; }
    out.kinds = ['Fire Bolt', 'Mage Armor', 'Magic Missile'].map(nm => Spells.targetKind(Spells.info(S.spells.find(s => s.name === nm)))).join();
    // a buff with foes on the table: no fight
    let [a] = TT.table(['Ogre'], -30); let m0 = TT.mark(); castSpell(ids['Mage Armor']); if ($('modalOverlay').style.display === 'flex') closeModal();
    out.buff = [S.combat.active, /casts Mage Armor/.test(TT.log(m0))];
    // a cantrip at a foe: Initiative, then one Action
    TT.rig(0.6); m0 = TT.mark(); const hp0 = a.hp; for (let k = 0; k < 5; k++) castSpell(ids['Fire Bolt']); TT.stop(); TT.rig(null);
    out.bolt = [S.combat.active, /Surprise strike! Zed casts Fire Bolt at Ogre before anyone could react/.test(TT.log(m0)), TT.lines(m0).filter(x => /Zed casts Fire Bolt \(cantrip\)/.test(x)).length, TT.lines(m0).filter(x => /Action already used/.test(x)).length];
    // no slot left: the spell is not cast and no fight starts
    [a] = TT.table(['Ogre'], 40); for (let l = 1; l <= 9; l++) S.spellSlots[l].used = S.spellSlots[l].max; m0 = TT.mark(); let res = castSpell(ids['Magic Missile']);
    out.noslot = [S.combat.active, res === false, a.hp === 500, /Surprise strike/.test(TT.log(m0))];
    // a slot spell as the surprise strike: cast at once, slot spent, then the foe (who wins Initiative) goes first
    for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0; TT.rig(0.5); m0 = TT.mark(); res = castSpell(ids['Magic Missile']); TT.stop(); TT.rig(null);
    out.mm = [S.combat.active, res !== false, S.spellSlots[1].used, a.hp < 500, Battle.myTurn()];
    // an Unarmed Strike option (Shove): the surprise strike, then the Attack action, then refused
    [a] = TT.table(['Goblin Warrior'], -30); TT.rig(0.6); m0 = TT.mark(); Battle.unarmed('shove'); TT.stop(); const fight = S.combat.active; Battle.unarmed('shove'); Battle.unarmed('shove'); TT.stop(); TT.rig(null);
    out.shove = [fight, /Surprise strike! Zed shoves Goblin Warrior/.test(TT.log(m0)), Battle.turn().action, TT.lines(m0).filter(x => /Action already used/.test(x)).length];
    endCombat(); return out;
  });
  ok(r.buff.join() === 'false,true', 'a spell that is not aimed at a foe (Mage Armor) starts no fight', [r.kinds, r.buff]);
  ok(r.bolt.join() === 'true,true,2,3', 'a cantrip aimed at a foe: the surprise strike, then one on the first turn; three more are refused', r.bolt);
  ok(r.noslot.join() === 'false,true,true,false', 'a spell that cannot be cast (no slot) starts no fight', r.noslot);
  ok(r.mm.join() === 'true,true,1,true,false', 'a slot spell as the surprise strike: cast at once with its slot, then the foe that won Initiative acts', r.mm);
  ok(r.shove.join() === 'true,true,true,1', 'a Shove is a surprise strike too; then it takes the Attack action', r.shove);

  // ---------- 6: the Adventure tab hands its fights to Play ----------
  await ev(async () => { await TT.make('Bram', 'Fighter', 5); S.enemies = []; saveNow(); });
  await p.goto(`file://${ROOT}/engine.html?packs=all`); await settled(p);
  const vis = id => ev(id => { const e = document.getElementById(id); return !!e && e.offsetParent !== null; }, id);
  r = await ev(() => {
    const out = {}; window.__went = []; fightOnPlay.go = u => { __went.push(u); };
    run({ type: 'loadModule' }); addMyCharacter(); run({ type: 'useScenePack', module: 'skt', site: 'nightstone' });
    run({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.square', force: true });
    const hp0 = game.party().map(x => x.hp).join();
    run({ type: 'startEncounter', encounter: 'pack.skt.ns.worgs' });      // the worgs in the square (a Nightstone scene pack area)
    const st = game.view();
    out.auto = [st.combat.active, st.campaign.encounters['pack.skt.ns.worgs'], game.party().map(x => x.hp).join() === hp0, SRDEngine.fightsOnSheet === true];
    out.hint = [document.getElementById('fightHint').textContent, !!document.querySelector('#fightHint button')];
    return out;
  });
  ok(r.auto.join() === 'true,active,true,true', 'walking into the worgs starts the encounter in the campaign; nobody takes a turn on the Adventure page', r.auto);
  ok(!(await vis('turnCol')) && await vis('advPane'), 'the Turn frame stays off the Adventure tab while that fight is under way');
  ok(/Worgs in the square is under way/.test(r.hint[0]) && /Play this fight/.test(r.hint[0]) && r.hint[1], 'a line offers to play the fight on Play', r.hint);
  r = await ev(() => { document.querySelector('#fightHint button').click(); return [JSON.parse(localStorage.getItem('soloDndFightRequest') || 'null'), __went.join(), localStorage.getItem('soloDndTab')]; });
  ok(r[0] && r[0].encounter === 'pack.skt.ns.worgs' && r[0].surprise === null && r[1] === 'index.html' && r[2] === 'play', 'its button hands the fight to Play and opens the Play tab', r);
  await p.goto(`file://${ROOT}/index.html?packs=all`); await settled(p); await setup();
  r = await ev(() => { TT.stop(); return [S.combat.active, S.enemies.filter(e => e.hp > 0).map(e => e.name).join(), P.campaignEncounter, localStorage.getItem('soloDndFightRequest'), document.getElementById('tab-play').classList.contains('active'), /Worgs in the square.*from the campaign/.test(TT.log(0)), /Combat starts!/.test(TT.log(0))]; });
  ok(r[0] === true && /Worg.*Worg/.test(r[1]) && r[2] === 'pack.skt.ns.worgs' && r[3] === null && r[4] && r[5] && r[6], 'Play opens with the two worgs loaded and Initiative rolled; the request is used once', r);
  // the action economy holds in that fight; winning it goes back to the campaign
  r = await ev(() => {
    const out = {}; P.autoMonsters = false; TT.stop();
    for (let k = 0; k < 12 && !Battle.myTurn(); k++) { nextTurn(); TT.stop(); }
    S.enemies.forEach(e => { e.dist = 5; }); S.targetId = S.enemies.find(e => e.hp > 0).id; $('charHP').value = 60; hpChanged(true);
    TT.rig(0.6); const m0 = TT.mark(); for (let k = 0; k < 9; k++) { if (!currentTarget()) S.targetId = (S.enemies.find(e => e.hp > 0) || {}).id; rollAttack(77); } TT.rig(null);
    out.hits = TT.hits(m0);
    S.enemies.forEach(e => { e.hp = 0; }); endCombat(); saveNow(); out.q = JSON.parse(localStorage.getItem('soloDndSheetFights') || '[]').length;
    return out;
  });
  ok(r.hits === 2, 'in the campaign fight nine clicks make two attacks (Extra Attack), no more', r.hits);
  ok(r.q === 1, 'the finished fight is reported to the campaign', r.q);
  await p.goto(`file://${ROOT}/engine.html?packs=all`); await settled(p);
  r = await ev(() => { const st = game.view(); return [st.combat.active, st.campaign.encounters['pack.skt.ns.worgs'], document.getElementById('fightHint').textContent]; });
  ok(r[0] === false && r[1] === 'defeated' && r[2] === '' && !(await vis('turnCol')), 'back on the Adventure tab the worgs are defeated, no fight is under way and no Turn frame shows', r);
  // Fight and Ambush buttons on a ready encounter
  r = await ev(() => {
    const out = {}; window.__went = []; fightOnPlay.go = u => { __went.push(u); };
    const ctx = game.context(); let sc = null;
    // any scene the party can reach with an encounter that is ready
    const withEnc = game.getState().campaign.extraScenes.find(s => (s.encounters || []).some(e => (e.creatures || []).length && !game.getState().campaign.encounters[e.id]));
    const st = game.getState(); st.campaign.scene = withEnc.id; game = SRDEngine.createGame({ state: st }); game.on(() => save()); save(); render();
    const enc = game.context().encounters.find(e => e.status === 'ready'); out.enc = enc && enc.id;
    const btns = [...document.querySelectorAll('#advPane button')].filter(x => /^(Fight|Ambush)$/.test(x.textContent.trim())); out.btns = btns.map(x => x.textContent.trim()).join();
    const hp0 = game.party().map(x => x.hp).join();
    btns.find(x => x.textContent.trim() === 'Ambush').click();
    const v = game.view(); out.after = [v.combat.active, v.campaign.encounters[enc.id], game.party().map(x => x.hp).join() === hp0, __went.join(), JSON.parse(localStorage.getItem('soloDndFightRequest') || 'null')];
    out.turns = v.combat.round;
    return out;
  });
  ok(/Fight/.test(r.btns) && /Ambush/.test(r.btns), 'a ready encounter shows Fight and Ambush', [r.enc, r.btns]);
  ok(r.after[0] === true && r.after[1] === 'active' && r.after[2] && r.after[3] === 'index.html' && r.after[4] && r.after[4].encounter === r.enc && r.after[4].surprise === 'foes' && r.turns === 1, 'Ambush starts the encounter, takes no turns here and sends it to Play with the foes surprised', r.after);
  ok(!(await vis('turnCol')), 'and the Turn frame stays hidden');
  await p.goto(`file://${ROOT}/index.html?packs=all`); await settled(p); await setup();
  r = await ev(() => { TT.stop(); const out = [S.combat.active, S.combat.surprise, P.campaignEncounter, /enemies are \*?\*?surprised/.test(TT.log(0))]; endCombat(); return out; });
  ok(r[0] === true && r[1] === 'foes' && !!r[2] && r[3], 'Play starts that fight with the foes surprised', r);
  // a request while another fight is running is refused and used up
  r = await ev(() => { TT.table(['Ogre'], -30); startCombat(); TT.stop(); localStorage.setItem('soloDndFightRequest', JSON.stringify({ encounter: 'pack.skt.ns.worgs', surprise: null, at: Date.now() })); const m0 = TT.mark(); const res = Initiative.takeRequest(); const out = [res, /another fight is still running/.test(TT.log(m0)), localStorage.getItem('soloDndFightRequest'), S.enemies.length]; endCombat(); return out; });
  ok(r[0] === false && r[1] && r[2] === null && r[3] === 1, 'a fight sent over while another is running is refused; the running fight is untouched', r);

  ok(errs.length === 0, 'no page errors', errs.slice(0, 5));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
