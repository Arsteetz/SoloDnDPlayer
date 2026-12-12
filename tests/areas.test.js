// Areas of effect on the grid map (js/areas.js). Run: node tests/areas.test.js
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
  await ev(() => {
    TT.learn = (name, lvl) => { const id = newId(); S.spells.push({ id, name, level: lvl ? String(lvl) : 'C', prepared: true }); return id; };
    TT.slots = () => { for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = 4; S.spellSlots[l].used = 0; } };
    TT.sp = name => S.spells.find(s => s.name === name);
    TT.cells = (sh, pl) => [...Areas.cells(sh, pl)];
    TT.has = (sh, pl, x, y) => Areas.cells(sh, pl).has(x + ',' + y);
    TT.fresh2 = () => { TT.fresh(); Battle.turn().slotSpell = false; TT.slots(); };
  });

  // ---------- shapes from the spell text ----------
  let r = await ev(() => { switchMember(TT.cora, true); $('spellAbility').value = 'wis'; TT.slots();
    [['Fireball', 3], ['Burning Hands', 1], ['Lightning Bolt', 3], ['Thunderwave', 1], ['Faerie Fire', 1], ['Spirit Guardians', 3], ['Ice Storm', 4], ['Sunbeam', 6], ['Glyph of Warding', 3], ['Bless', 1], ['Hypnotic Pattern', 3], ['Call Lightning', 3]].forEach(([n, l]) => TT.learn(n, l));
    const o = n => { const a = Areas.of(TT.sp(n)); return a ? [a.shape, a.size, a.width || a.height || '', a.self ? 'self' : a.range].join(' ') : null; };
    return { fb: o('Fireball'), bh: o('Burning Hands'), lb: o('Lightning Bolt'), tw: o('Thunderwave'), ff: o('Faerie Fire'), sg: o('Spirit Guardians'), is: o('Ice Storm'), sb: o('Sunbeam'), gw: o('Glyph of Warding'), bl: o('Bless'), cl: Areas.parse('It takes the shape of a Cylinder that is 10 feet tall with a 60-foot radius.'), label: Areas.of(TT.sp('Fireball')).label }; });
  ok(r.fb === 'sphere 20  150' && r.bh === 'cone 15  self' && r.lb === 'line 100 5 self' && r.tw === 'cube 15  self' && r.ff === 'cube 20  60', 'Sphere, Cone, Line and Cube from the spell text, from you or at a point in range', r);
  ok(r.sg === 'emanation 15  self' && r.is === 'cylinder 20 40 300' && r.sb === 'line 60 5 self' && r.gw === null && r.bl === null && r.cl.shape === 'cylinder' && r.cl.size === 60 && r.label === '20-foot-radius Sphere', 'Emanation, Cylinder; nothing for a touch spell or a buff', r);

  // ---------- the grid: squares covered ----------
  r = await ev(async () => { const [e] = TT.fight(['Goblin Warrior'], 30, TT.cora); TT.fresh2(); if (!BattleMap.on()) BattleMap.toggle(); await settled(); Terrain.clear();
    const st = BattleMap.state(); st.tokens[TT.cora] = { x: 5, y: 5 }; st.tokens[TT.bram] = { x: 0, y: 0 }; st.tokens['e:' + e.id] = { x: 20, y: 20 }; BattleMap.update();
    const fb = Areas.of(TT.sp('Fireball')), pl = Areas.placeAt(fb, 10.2, 9.8);
    const bh = Areas.of(TT.sp('Burning Hands')), cone = Areas.placeAt(bh, 9, 6);
    const tw = Areas.of(TT.sp('Thunderwave')), cube = Areas.placeAt(tw, 9, 5.5);
    const lb = Areas.of(TT.sp('Lightning Bolt')), line = Areas.placeAt(lb, 15, 5);
    return { o: [pl.ox, pl.oy], n: TT.cells(fb, pl).length, in1: TT.has(fb, pl, 13, 9), in2: TT.has(fb, pl, 6, 9), out1: TT.has(fb, pl, 5, 9), out2: TT.has(fb, pl, 13, 13),
      co: [cone.ox, cone.oy, Math.round(cone.dir * 100)], c1: TT.has(bh, cone, 8, 5) && TT.has(bh, cone, 8, 6), c2: TT.has(bh, cone, 9, 6), c3: TT.has(bh, cone, 6, 3), cn: TT.cells(bh, cone).length, cown: TT.has(bh, cone, 5, 5),
      cu: [cube.cx, cube.cy, TT.cells(tw, cube).length], cuOwn: TT.has(tw, cube, 5, 5),
      ln: TT.cells(lb, line).length, lo: [line.ox, line.oy], cols: st.cols }; });
  ok(r.o.join() === '10,10' && r.in1 && r.in2 && !r.out1 && !r.out2 && r.n === 52, 'a 20-foot-radius Sphere centred on a grid intersection: squares at least half covered', r);
  ok(r.co[0] === 6 && r.co[1] === 6 && r.c1 && !r.c2 && !r.c3 && !r.cown && r.cn === 4, 'a 15-foot Cone from a corner of your space along the grid: the four squares it covers at least half of', r);
  ok(r.cu[0] === 6 && r.cu[2] === 9 && !r.cuOwn, "Thunderwave's 15-foot Cube against your side, without you", r);
  ok(r.ln === 2 * Math.min(20, r.cols - 6) && r.lo[0] === 6, 'a 100-foot Line, 5 feet wide, from your edge: along a grid line it covers half of two rows, so both count (to the edge of the map)', r);

  // ---------- placing it: who is inside ----------
  r = await ev(async () => { const st = BattleMap.state(); const e1 = S.enemies[0], e2 = TT.foe('Goblin Warrior'), e3 = TT.foe('Goblin Warrior'); [e2, e3].forEach(x => S.combat.order.push({ id: x.id, init: 1 }));
    st.tokens['e:' + e1.id] = { x: 11, y: 10 }; st.tokens['e:' + e2.id] = { x: 9, y: 11 }; st.tokens['e:' + e3.id] = { x: 25, y: 25 }; st.tokens[TT.bram] = { x: 12, y: 12 }; BattleMap.update(); TT.fresh2();
    Battle.castUI(TT.sp('Fireball').id); for (let k = 0; k < 150 && !document.getElementById('bmArea'); k++) await settled(); await settled(); const shown = !!document.getElementById('bmArea');
    const m = TT.mark(); const ok1 = Areas.choose(Areas.placeAt(Areas.of(TT.sp('Fireball')), 10, 10)); const picked = Battle.armed && Battle.armed.picked.slice();
    const far = Areas.reachable(Areas.of(TT.sp('Fireball')), { caster: { x: 5, y: 5, s: 1 }, ox: 45, oy: 5 });
    return { shown, ok1, picked, ids: [e1.id, e2.id, e3.id], log: TT.log(m), far, bram: TT.bram }; });
  ok(r.shown && r.ok1 && r.picked.includes(r.ids[0]) && r.picked.includes(r.ids[1]) && !r.picked.includes(r.ids[2]) && r.picked.includes(r.bram) , 'placing Fireball picks everyone inside: two goblins and Bram', r);
  ok(/Bram is in the area too/.test(r.log) && r.far === false, 'a warning when a companion is inside; a point beyond 150 ft is out of range', r);
  r = await ev(async () => { const hpB = memberHP(memberById(TT.bram)).hp; const m = TT.mark(); TT.rig(0.05); Battle.castPicked(); TT.rig(null); await settled(); if (P.activeId !== TT.cora) switchMember(TT.cora, true);
    const l = TT.log(m); return { l: l.slice(0, 900), hpB, hpB2: memberHP(memberById(TT.bram)).hp, slot: S.spellSlots[3].used, active: P.activeId === TT.cora, order: l.indexOf('casts Fireball') < l.indexOf('caught in Fireball') }; });
  ok(/Dexterity Save \(Fireball, in the area\)/.test(r.l) && /Bram is caught in Fireball: takes \d+/.test(r.l) && r.hpB2 < r.hpB && r.order && r.active, 'Bram rolls his own Dexterity save and takes the same damage roll, after the cast', r);
  ok(r.slot === 1 && (r.l.match(/Goblin Warrior DEX save/g) || []).length === 2, 'the two goblins save as usual; one slot is spent', r);

  // ---------- picks on the cards must fit ----------
  r = await ev(async () => { const st = BattleMap.state(); const [e1, e2] = S.enemies; e1.hp = e2.hp = 200; st.tokens['e:' + e1.id] = { x: 7, y: 5 }; st.tokens['e:' + e2.id] = { x: 5, y: 12 }; st.tokens[TT.bram] = { x: 0, y: 20 }; BattleMap.update(); TT.fresh2();
    const used = S.spellSlots[1].used; const m = TT.mark(); Battle.castUI(TT.sp('Burning Hands').id); Battle.pick(e1.id); Battle.pick(e2.id); Battle.castPicked(); const l1 = TT.log(m), spent1 = S.spellSlots[1].used - used, still = !!Battle.armed;
    Battle.disarm(); st.tokens['e:' + e2.id] = { x: 7, y: 6 }; BattleMap.update(); TT.fresh2(); const m2 = TT.mark(); TT.rig(0.5); Battle.castUI(TT.sp('Burning Hands').id); Battle.pick(e1.id); Battle.pick(e2.id); Battle.castPicked(); TT.rig(null);
    return { l1, spent1, still, l2: TT.log(m2), spent2: S.spellSlots[1].used - used }; });
  ok(/don't fit in one 15-foot Cone/.test(r.l1) && r.spent1 === 0 && r.still, "two foes on opposite sides can't share one Cone: nothing is spent", r);
  ok(/casts Burning Hands/.test(r.l2) && r.spent2 === 1, 'two foes side by side in front of you can', r);

  // ---------- walls ----------
  r = await ev(async () => { const fb = Areas.of(TT.sp('Fireball')), pl = { caster: { x: 5, y: 5, s: 1 }, casterKey: TT.cora, ox: 10, oy: 10 }; const before = TT.has(fb, pl, 12, 10);
    for (let y = 0; y < 20; y++) Terrain.set(11, y, 'wall'); const after = TT.has(fb, pl, 12, 10), near = TT.has(fb, pl, 9, 10); Terrain.clear(); return { before, after, near }; });
  ok(r.before && !r.after && r.near, 'a wall between the point of origin and a square keeps that square out (Total Cover)', r);

  // ---------- Spirit Guardians spares the party; conditions on companions end with Concentration ----------
  r = await ev(async () => { const st = BattleMap.state(); const [e1] = S.enemies; st.tokens['e:' + e1.id] = { x: 7, y: 5 }; st.tokens[TT.bram] = { x: 4, y: 5 }; BattleMap.update(); TT.fresh2();
    Battle.castUI(TT.sp('Spirit Guardians').id); await settled(); Areas.choose(Areas.placeAt(Areas.of(TT.sp('Spirit Guardians')), 0, 0)); const p1 = Battle.armed.picked.slice(); Battle.disarm();
    TT.fresh2(); S.concentration = null; Battle.castUI(TT.sp('Hypnotic Pattern').id); await settled(); Areas.choose(Areas.placeAt(Areas.of(TT.sp('Hypnotic Pattern')), 6, 6)); const p2 = Battle.armed.picked.slice();
    TT.rig(0.01); Battle.castPicked(); TT.rig(null); await settled(); if (P.activeId !== TT.cora) switchMember(TT.cora, true);
    const bc = !!((memberById(TT.bram).data.conditions || {}).charmed); const conc = S.concentration && S.concentration.conds.some(x => x.memberId === TT.bram);
    Spells.endConcentration('test'); const after = !!((memberById(TT.bram).data.conditions || {}).charmed);
    return { p1, p2, e: e1.id, bc, conc, after, bram: TT.bram }; });
  ok(r.p1.includes(r.e) && r.p1.every(x => typeof x === 'number') && !r.p1.includes(r.bram), 'Spirit Guardians picks only the foes around you', r);
  ok(r.p2.includes(r.bram) && r.bc && r.conc && !r.after, "Hypnotic Pattern: a companion who fails is Charmed, and it ends with the caster's Concentration", r);

  r = await ev(async () => { const st = BattleMap.state(); st.tokens[TT.bram] = { x: 12, y: 12 }; BattleMap.update(); TT.fresh2(); Battle.castUI(TT.sp('Faerie Fire').id); await settled();
    Areas.choose(Areas.placeAt(Areas.of(TT.sp('Faerie Fire')), 13, 13)); const picked = Battle.armed.picked.slice(); TT.rig(0.01); Battle.castPicked(); TT.rig(null); await settled(); if (P.activeId !== TT.cora) switchMember(TT.cora, true);
    const ef = (memberById(TT.bram).data.effects || []).some(e => e.name === 'Faerie Fire'); Spells.endConcentration('test'); const gone = !(memberById(TT.bram).data.effects || []).some(e => e.name === 'Faerie Fire');
    return { picked, ef, gone, bram: TT.bram }; });
  ok(r.picked.includes(r.bram) && r.ef && r.gone, 'Faerie Fire on a companion who fails the save, gone with the Concentration', r);
  // ---------- with the pointer ----------
  r = await ev(async () => { const st = BattleMap.state(); st.tokens[TT.bram] = { x: 0, y: 20 }; S.enemies.forEach(e => { e.hp = 200; }); st.tokens['e:' + S.enemies[0].id] = { x: 10, y: 10 }; BattleMap.update(); TT.fresh2(); showTab('play'); BattleMap.set('zoom', 0.5); await settled(); Battle.castUI(TT.sp('Fireball').id); await settled();
    const b = document.getElementById('bmBoard'), rc = b.getBoundingClientRect(); const at = (x, y) => ({ x: rc.left + (st.ox + x * st.cell) * st.zoom, y: rc.top + (st.oy + y * st.cell) * st.zoom }); TT.at = at(10, 10);
    const sc = b.closest('.bm-scroll'); return { has: !!document.getElementById('bmArea'), x: TT.at.x, y: TT.at.y, vis: TT.at.y < innerHeight && TT.at.x < innerWidth }; });
  if (r.has) { await p.evaluate(() => { const sc = document.getElementById('bmBoard').closest('.bm-scroll'); if (sc) { sc.scrollLeft = 0; sc.scrollTop = 0; } document.getElementById('bmBoard').scrollIntoView(); });
    const pt = await ev(() => { const st = BattleMap.state(), rc = document.getElementById('bmBoard').getBoundingClientRect(); return { x: rc.left + (st.ox + 10 * st.cell) * st.zoom, y: rc.top + (st.oy + 10 * st.cell) * st.zoom }; });
    await p.mouse.move(pt.x, pt.y); await settled(p); const lit = await ev(() => document.querySelectorAll('#bmArea i').length);
    await p.mouse.click(pt.x, pt.y); await settled(p);
    r = await ev(() => ({ lit: 0, picked: Battle.armed ? Battle.armed.picked.slice() : null, e: S.enemies[0].id, tip: (document.querySelector('.bm-area-tip') || {}).textContent || '' })); r.lit = lit; }
  ok(r.lit === 52 && r.picked && r.picked.includes(r.e) && /Fireball · 20-foot-radius Sphere/.test(r.tip), 'moving the pointer over the map lights the squares; a click places the area and picks the goblin', r);
  await ev(() => Battle.disarm());

  // ---------- an Auto caster places it away from the party ----------
  r = await ev(async () => { const st = BattleMap.state(); const [e1, e2, e3] = S.enemies; [e1, e2, e3].forEach(e => { e.hp = 200; delete e.conditions; });
    st.tokens['e:' + e1.id] = { x: 15, y: 5 }; st.tokens['e:' + e2.id] = { x: 16, y: 6 }; st.tokens['e:' + e3.id] = { x: 25, y: 6 }; st.tokens[TT.bram] = { x: 24, y: 6 }; BattleMap.update();
    const got = Areas.best(TT.sp('Fireball'), [e1, e2, e3]).map(e => e.id); return { got, ids: [e1.id, e2.id, e3.id] }; });
  ok(r.got.length === 2 && r.got.includes(r.ids[0]) && r.got.includes(r.ids[1]), "an Auto caster's Fireball catches the two goblins together, not the one next to Bram", r);

  // ---------- no map: nothing changes ----------
  r = await ev(async () => { BattleMap.toggle(); await settled(); const f = Areas.fits(TT.sp('Burning Hands'), S.enemies.map(e => e.id)); const shown = !!document.getElementById('bmArea'); endCombat(); return { f, shown }; });
  ok(r.f === null && !r.shown, 'without the map, targets are picked as before', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
