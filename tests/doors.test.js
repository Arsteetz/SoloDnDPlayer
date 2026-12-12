// Doors, locks and breaking objects (js/doors.js). Run: node tests/doors.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.held = e => { const c = (e.conditions || {}).grappled; return c ? `${c.source}:${c.dc}` : ''; };
    TT.click = id => { const t = setInterval(() => { const b = $(id); if ($('modalOverlay').style.display === 'flex' && b) { clearInterval(t); b.click(); } }, 5); return t; };
  });

  const K = await ev(() => { switchMember(TT.bram, true); BattleMap.toggle(); const st = BattleMap.state(); const k = String(TT.bram); st.tokens = {}; st.tokens[k] = { x: 3, y: 5 }; BattleMap.update(); return k; });
  const D45 = '4,5,v';
  let r = await ev(() => { Terrain.setBrush('door'); const b = Terrain.brush(); Terrain.paintStart(); const a = Terrain.paint(4.05, 5.5); const again = Terrain.paint(4.1, 5.6); Terrain.setBrush(''); return { b, a, again, door: BattleMap.state().doors['4,5,v'], edge: !!BattleMap.state().edges['4,5,v'] }; });
  ok(r.b === 'door' && r.a && !r.again && r.door && r.door.mat === 'wood' && !r.door.open && r.edge, 'the 🚪 Door brush puts a closed wooden door on a grid line (once per click)', r);
  r = await ev(k => { BattleMap.update(); const shut = Terrain.search(k).ft(4, 5); const n = document.querySelectorAll('#bmDoors u.tr-door').length; const near = Doors.near().map(x => x.key + ':' + x.side); Doors.openDoor('4,5,v'); BattleMap.update(); const open = Terrain.search(k).ft(4, 5); const edge = !!BattleMap.state().edges['4,5,v']; const n2 = document.querySelectorAll('#bmDoors u.tr-door').length; Doors.closeDoor('4,5,v'); const shut2 = Terrain.search(k).ft(4, 5); return { shut, open, edge, n, n2, near, shut2 }; }, K);
  ok(r.shut > 5 && r.open === 5 && !r.edge && r.shut2 > 5, 'a closed door blocks the way like a wall; open, the next square is 5 ft away', r);
  ok(r.n === 1 && r.n2 === 1 && JSON.stringify(r.near) === '["4,5,v:a"]', 'the door is drawn on the map and is next to Bram (west side)', r);

  // locks
  r = await ev(() => { Doors.set('4,5,v', { lock: 15 }); const m = TT.mark(); const a = Doors.openDoor('4,5,v'); const b = Doors.pick('4,5,v'); return { a, b, log: TT.log(m) }; });
  ok(r.a === false && r.b === null && /is locked \(Good lock \(DC 15\)\)/.test(r.log) && /takes Thieves' Tools/.test(r.log), 'a locked door won\'t open; picking it takes Thieves\' Tools', r.log);
  r = await ev(() => { S.inventory.push({ id: newId(), name: "Thieves' Tools", qty: 1 }); S.skills.sleight = false; if (S.fx) S.fx.toolProfs = []; TT.rig(0.4); const m = TT.mark(); const a = Doors.pick('4,5,v'); TT.rig(null); return { a, lock: BattleMap.state().doors['4,5,v'].lock, log: TT.log(m) }; });
  ok(r.a === false && r.lock === 15 && /not proficient/.test(r.log) && /DC 15/.test(r.log), 'not proficient: d20 9 + 1 misses DC 15, the lock holds', r.log);
  r = await ev(() => { S.skills.sleight = true; S.fx.toolProfs = ["Thieves' Tools"]; TT.rig(0.6); const m = TT.mark(); const a = Doors.pick('4,5,v'); TT.rig(null); S.skills.sleight = false; return { a, lock: BattleMap.state().doors['4,5,v'].lock, log: TT.log(m) }; });
  ok(r.a === true && r.lock === 0 && /proficient with Thieves' Tools and Sleight of Hand/.test(r.log) && /d20\[13,13\] \+4 = 17 vs DC 15/.test(r.log), 'proficient with both: Advantage, +1 DEX +3 Proficiency Bonus: 17, the lock opens', r.log);
  r = await ev(() => { Doors.set('4,5,v', { lock: 20, complex: true }); TT.fight(['Goblin Warrior'], 60); const st = BattleMap.state(); st.tokens[String(TT.bram)] = { x: 3, y: 5 }; const m = TT.mark(); const a = Doors.pick('4,5,v'); const log = TT.log(m); endCombat(); Doors.set('4,5,v', { lock: 0, complex: false }); return { a, log }; });
  ok(r.a === null && /Complex lock takes 1 minute/.test(r.log), 'a Complex lock is not picked in a fight', r.log);

  // bars and forcing
  r = await ev(() => { Doors.set('4,5,v', { bar: 'b' }); const m = TT.mark(); const a = Doors.openDoor('4,5,v'); const b = Doors.lift('4,5,v'); TT.rig(0.99); const c = Doors.force('4,5,v'); TT.rig(null); const d = BattleMap.state().doors['4,5,v']; return { a, b, c, open: d.open, bar: d.bar, edge: !!BattleMap.state().edges['4,5,v'], log: TT.log(m) }; });
  ok(r.a === false && r.b === false && /barred from the other side/.test(r.log) && /bar is on the other side/.test(r.log), 'barred from the other side: it won\'t open and the bar can\'t be reached', r.log);
  ok(r.c === true && r.open && r.bar === '' && !r.edge && /Strength \(Athletics\) DC 15/.test(r.log) && /bar is broken/.test(r.log), 'forcing it: Strength (Athletics) DC 15 for wood; it bursts open, the bar breaks', r.log);
  r = await ev(() => { Doors.closeDoor('4,5,v'); Doors.set('4,5,v', { bar: 'a' }); const m = TT.mark(); const a = Doors.lift('4,5,v'); const b = Doors.openDoor('4,5,v'); return { a, b, log: TT.log(m) }; });
  ok(r.a && r.b, 'barred on Bram\'s side: lift the bar, then open', r.log);
  r = await ev(() => { Doors.closeDoor('4,5,v'); Doors.set('4,5,v', { mat: 'stone', big: 1, lock: 10 }); const s = Doors.stats('4,5,v'); TT.fight(['Goblin Warrior'], 60); const st = BattleMap.state(); st.tokens[String(TT.bram)] = { x: 3, y: 5 }; TT.rig(0.01); const m = TT.mark(); const a = Doors.force('4,5,v'); const b = Doors.force('4,5,v'); TT.rig(null); const log = TT.log(m); const t = Battle.turn().action; endCombat(); return { s, a, b, t, log }; });
  ok(r.s.ac === 17 && r.s.max === 80 && r.s.dc === 25, 'a bigger stone door: AC 17, 80 HP, DC 25', r.s);
  ok(r.a === false && r.t === true && r.b === null && /no action left/.test(r.log), 'in a fight forcing is the Utilize action: one try a turn', r.log);

  // attacking a door
  r = await ev(() => {
    Doors.set('4,5,v', { mat: 'wood', big: 0, lock: 15 }); BattleMap.state().doors['4,5,v'].hp = 18;
    S.weapons = [{ id: 8001, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 8002, name: 'Venom Fang', ability: 'str', dmgDice: '1d4', dmgType: 'Poison', isProf: true, range: 'melee' }];
    TT.rig(0.5); let m = TT.mark(); const a = Doors.attack('4,5,v', 8001); const hp1 = BattleMap.state().doors['4,5,v'].hp; const l1 = TT.log(m);
    m = TT.mark(); Doors.attack('4,5,v', 8002); const hp2 = BattleMap.state().doors['4,5,v'].hp; const l2 = TT.log(m);
    TT.rig(0.99); m = TT.mark(); Doors.attack('4,5,v', 8001); TT.rig(null); const d = BattleMap.state().doors['4,5,v'];
    return { a, hp1, l1, hp2, l2, hp3: d.hp, broken: d.broken, open: d.open, edge: !!BattleMap.state().edges['4,5,v'], l3: TT.log(m) };
  });
  ok(r.a.hit && r.hp1 === 10 && /vs AC 15/.test(r.l1), 'a Longsword hit on a wooden door (AC 15): 5 + 3 = 8, 10 of 18 HP left', r);
  ok(r.hp2 === 10 && /Immunity to Poison/.test(r.l2), 'Poison damage does nothing to an object', r.l2);
  ok(r.broken && r.open && !r.edge && r.hp3 === 0 && /critical hit/.test(r.l3) && /is destroyed/.test(r.l3), 'a critical hit (2d8) destroys it: the doorway is open', r.l3);
  r = await ev(() => { const m = TT.mark(); const a = Doors.closeDoor('4,5,v'); return { a, log: TT.log(m) }; });
  ok(r.a === false && /destroyed: there is nothing to close/.test(r.log), 'a destroyed door can\'t be closed', r.log);

  // secret doors
  r = await ev(k => {
    const st = BattleMap.state(); st.doors = {}; st.edges = {}; st.doors['3,5,h'] = { mat: 'stone', open: false, secret: 15 }; Terrain.setEdge(3, 5, 'h', true); BattleMap.update();
    const drawn = document.querySelectorAll('#bmDoors u.tr-door').length; const m = TT.mark(); const a = Doors.openDoor('3,5,h');
    TT.rig(0.4); const s1 = Doors.search(); TT.rig(0.99); const s2 = Doors.search(); TT.rig(null); BattleMap.update();
    const drawn2 = document.querySelectorAll('#bmDoors u.tr-door').length; const b = Doors.openDoor('3,5,h');
    return { drawn, a, s1, s2, drawn2, b, log: TT.log(m) };
  }, K);
  ok(r.drawn === 0 && r.a === false && /no door has been found there/.test(r.log), 'a secret door looks like a wall and can\'t be opened before it is found', r);
  ok(r.s1 === 0 && r.s2 === 1 && r.drawn2 === 1 && r.b === true, 'Search: Wisdom (Perception) 9 misses DC 15, 20 finds it; then it opens', r);

  // the eraser, Clear terrain, saving
  r = await ev(() => { const st = BattleMap.state(); Doors.closeDoor('3,5,h'); Terrain.setEdge(3, 5, 'h', false); Terrain.draw(); const gone = !st.doors['3,5,h'];
    st.doors['6,6,v'] = { mat: 'wood', open: false }; Terrain.setEdge(6, 6, 'v', true); BattleMap._.save(); const saved = /"6,6,v":\{"mat":"wood"/.test(localStorage.getItem('soloDndMap') || '');
    Terrain.clear(); return { gone, saved, after: Object.keys(st.doors || {}).length }; });
  ok(r.gone && r.saved && r.after === 0, 'erasing a door\'s wall line takes the door away; doors are saved with the map; Clear terrain clears them', r);

  // off the map: a door or object in front of you
  r = await ev(() => {
    const m = TT.mark(); Doors.object({ kind: 'object', mat: 'glass', size: 'small', fragile: true, name: 'Glass case' }); const s = Doors.stats('obj');
    TT.rig(0.5); Doors.attack('obj', 8001); TT.rig(null); const o = P.doorObj;
    Doors.object({ kind: 'door', mat: 'metal', big: 1, lock: 20 }); const s2 = Doors.stats('obj'); TT.rig(0.99); const f = Doors.force('obj'); TT.rig(null);
    return { s, broken: o.broken, s2, f, log: TT.log(m) };
  });
  ok(r.s.ac === 13 && r.s.max === 3 && r.broken && /Glass case/.test(r.log), 'an object: a fragile Small glass case is AC 13, 3 HP, and one hit breaks it', r);
  ok(r.s2.ac === 19 && r.s2.max === 144 && r.s2.dc === 30 && r.f === false, 'a bigger metal door: AC 19, 144 HP, DC 30, and a 20 on the die is not enough to force it', r);

  // the window
  r = await ev(async () => {
    const st = BattleMap.state(); st.doors = {}; st.edges = {}; st.tokens[String(TT.bram)] = { x: 3, y: 5 }; st.doors['4,5,v'] = { mat: 'wood', open: false }; Terrain.setEdge(4, 5, 'v', true);
    Doors.open(); await settled(); const btns = [...document.querySelectorAll('#modalContent [data-dr]')].map(b => b.dataset.dr);
    document.querySelector('#modalContent [data-dr="open:4,5,v"]').click(); await settled();
    return { btns, open: st.doors['4,5,v'].open, closed: $('modalOverlay').style.display !== 'flex', ex: FX.extraActions().some(x => x.id === 'fx:Doors') };
  });
  ok(r.btns.includes('open:4,5,v') && r.btns.includes('attack:4,5,v') && r.btns.includes('search') && r.btns.includes('obj') && r.open && r.closed, 'the 🚪 window: the door next to Bram, Search, and a door or object in front of you', r);
  ok(r.ex, 'the 🚪 Doors button is among the character\'s buttons', r.ex);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
