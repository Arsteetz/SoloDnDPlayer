// Range and a clear path for spells cast on companions (js/range.js allyWhy). Run: node tests/ally-range.test.js
//   1. no map: anyone      2. the grid map: reach      3. a wall      4. Revivify in a fight      5. Auto companions
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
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
    TT.spells = names => { let id = 9000; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 4 : 0; S.spellSlots[l].used = 0; } };
    { const f0 = TT.fresh; TT.fresh = () => { f0(); Battle.turn().slotSpell = false; }; }
    TT.used = () => [1, 2, 3].map(l => S.spellSlots[l].used).join();
    TT.put = (id, x, y) => { BattleMap.state().tokens[String(id)] = { x, y }; };
    TT.cast = (nm, t) => { TT.fresh(); const m0 = TT.mark(), u0 = TT.used(); const res = castSpell(TT.ids[nm], { targets: t }); return { res, l: TT.log(m0), spent: TT.used() !== u0 }; };
    TT.hurt = (id, hp) => { memberById(id).data.hp = String(hp); };
    TT.setup = () => { const es = TT.fight(['Ogre'], 30, TT.cora); TT.spells(['Cure Wounds', 'Healing Word', 'Bless', 'Revivify', 'Sacred Flame']); return es; };
  });

  // ---------- 1: no map: anyone can be reached ----------
  let r = await ev(async () => {
    const out = {}; TT.setup(); TT.hurt(TT.bram, 20);
    out.on = BattleMap.active(); out.why = Range.allyWhy(S.spells[0], TT.bram);
    out.c = TT.cast('Cure Wounds', [TT.bram]); out.hp = +memberById(TT.bram).data.hp;
    return out;
  });
  ok(!r.on && r.why === null && r.c.spent && r.hp > 20, 'without the map a touch spell reaches any companion', [r.why, r.c.l.slice(0, 120), r.hp]);

  // ---------- 2: the grid map: reach ----------
  r = await ev(async () => {
    const out = {}; TT.setup(); BattleMap.toggle(); await settled(); Terrain.clear();
    TT.put(TT.cora, 2, 5); TT.put(TT.bram, 8, 5); TT.put('e:' + S.enemies[0].id, 18, 15); TT.hurt(TT.bram, 20);
    out.d = BattleMap.between(TT.cora, TT.bram);
    out.why = Range.allyWhy(S.spells.find(s => s.name === 'Cure Wounds'), TT.bram);
    out.far = TT.cast('Cure Wounds', [TT.bram]); out.hpFar = +memberById(TT.bram).data.hp; out.act = Battle.turn().action;
    out.self = TT.cast('Cure Wounds', [TT.cora]);
    out.hw = TT.cast('Healing Word', [TT.bram]); out.hpHw = +memberById(TT.bram).data.hp;
    // the picker: the companion is greyed out with the reason, the caster is not
    TT.fresh(); Battle.castUI(TT.ids['Cure Wounds']); await settled();
    out.pickWhy = [Battle.spellTargetWhy(Battle.armed, TT.bram), Battle.spellTargetWhy(Battle.armed, TT.cora)]; Battle.disarm();
    // next to each other: fine
    TT.put(TT.bram, 3, 5); TT.hurt(TT.bram, 20); out.near = TT.cast('Cure Wounds', [TT.bram]); out.hpNear = +memberById(TT.bram).data.hp;
    // Bless: 30 ft
    TT.put(TT.bram, 12, 5); out.blessFar = TT.cast('Bless', [TT.cora, TT.bram]); TT.put(TT.bram, 6, 5); out.blessNear = TT.cast('Bless', [TT.cora, TT.bram]);
    return out;
  });
  ok(r.d === 30 && /Bram is 30 ft\.? away: Cure Wounds reaches 5 ft/.test(r.why || ''), 'on the map a touch spell does not reach a companion 30 ft away', [r.d, r.why]);
  ok(r.far.res === false && !r.far.spent && r.hpFar === 20 && r.act === false && /can't cast Cure Wounds/.test(r.far.l), 'the cast is refused and nothing is spent', [r.far.l, r.hpFar]);
  ok(r.self.spent, 'the caster can still heal themself', r.self.l.slice(0, 120));
  ok(r.hw.spent && r.hpHw > 20, 'Healing Word (60 ft) reaches', [r.hw.l.slice(0, 120), r.hpHw]);
  ok(/30 ft/.test(r.pickWhy[0] || '') && !r.pickWhy[1], 'the target picker gives the reason', r.pickWhy);
  ok(r.near.spent && r.hpNear > 20, 'next to the companion the touch spell works', [r.near.l.slice(0, 120), r.hpNear]);
  ok(!r.blessFar.spent && /Bless reaches 30 ft/.test(r.blessFar.l) && r.blessNear.spent, 'Bless: refused at 50 ft, cast at 20 ft', [r.blessFar.l, r.blessNear.l.slice(0, 120)]);

  // ---------- 3: a wall in between ----------
  r = await ev(async () => {
    const out = {}; S.concentration = null; S.effects = []; Terrain.clear(); TT.put(TT.cora, 2, 5); TT.put(TT.bram, 8, 5); TT.hurt(TT.bram, 20);
    for (let y = 0; y < BattleMap.state().rows; y++) Terrain.set(5, y, 'wall');
    out.cover = Terrain.mapCover(TT.cora, TT.bram); out.hw = TT.cast('Healing Word', [TT.bram]); out.hp = +memberById(TT.bram).data.hp;
    Terrain.clear(); out.open = TT.cast('Healing Word', [TT.bram]);
    return out;
  });
  ok(r.cover === 'total' && !r.hw.spent && r.hp === 20 && /a wall is between/.test(r.hw.l), 'a wall between them stops the spell', [r.cover, r.hw.l]);
  ok(r.open.spent, 'with the wall gone it works again', r.open.l.slice(0, 120));

  // ---------- 4: Revivify in the fight ----------
  r = await ev(async () => {
    const out = {}; const d = memberById(TT.bram).data; d.hp = '0'; d.deathSaves = { successes: 0, failures: 3 };
    out.dead = memberDead(memberById(TT.bram)); TT.put(TT.bram, 3, 5);
    TT.fresh(); Battle.castUI(TT.ids['Revivify']); await settled(); out.why = Battle.spellTargetWhy(Battle.armed, TT.bram); out.whyLive = Battle.armed ? Battle.armed.who : ''; Battle.disarm();
    TT.fresh(); Battle.castUI(TT.ids['Cure Wounds']); await settled(); out.whyCure = Battle.spellTargetWhy(Battle.armed, TT.bram); Battle.disarm();
    TT.put(TT.bram, 10, 5); TT.fresh(); Battle.castUI(TT.ids['Revivify']); await settled(); out.whyFar = Battle.spellTargetWhy(Battle.armed, TT.bram); Battle.disarm();
    TT.put(TT.bram, 3, 5); S.inventory.push({ id: 7701, name: 'Diamond (300 GP)', qty: 1 }); out.rev = TT.cast('Revivify', [TT.bram]);      /* the diamond the spell consumes (js/components.js) */ out.hp = memberById(TT.bram).data.hp;
    return out;
  });
  ok(r.dead && !r.why && r.whyCure === 'Dead', 'a dead companion can be picked for Revivify in a fight, and for nothing else', [r.why, r.whyCure]);
  ok(/away/.test(r.whyFar || '') && r.rev.spent && r.hp === '1', 'Revivify needs touch; next to the body it works', [r.whyFar, r.rev.l.slice(0, 120), r.hp]);

  // ---------- 5: an Auto companion ----------
  r = await ev(async () => {
    const out = {}; S.concentration = null; S.effects = []; Terrain.clear(); TT.put(TT.cora, 2, 5); TT.put(TT.bram, 8, 5); TT.hurt(TT.bram, 5);
    TT.spells(['Cure Wounds', 'Healing Word', 'Sacred Flame']); TT.fresh();
    let m0 = TT.mark(); out.b = AutoCast.bonus({ blocked: {} }); out.a = AutoCast.action({ blocked: {} }, 5); out.l = TT.log(m0); out.hp = +memberById(TT.bram).data.hp;
    // only the touch spell known and the companion out of reach: no heal, nothing spent
    TT.hurt(TT.bram, 5); TT.spells(['Cure Wounds', 'Sacred Flame']); TT.fresh(); m0 = TT.mark(); AutoCast.bonus({ blocked: {} }); AutoCast.action({ blocked: {} }, 5); out.l2 = TT.log(m0); out.hp2 = +memberById(TT.bram).data.hp; out.used2 = TT.used();
    // out of combat: you just walk over
    endCombat(); TT.hurt(TT.bram, 5); out.whyOut = Range.allyWhy(S.spells[0], TT.bram); const u0 = TT.used(); castSpell(TT.ids['Cure Wounds'], { targets: [TT.bram] }); out.outSpent = TT.used() !== u0;
    BattleMap.toggle(); return out;
  });
  ok(/Healing Word/.test(r.l) && !/Cure Wounds/.test(r.l) && r.hp > 5, 'an Auto healer picks the spell that reaches', [r.l.slice(0, 200), r.hp]);
  ok(!/Cure Wounds/.test(r.l2) && r.hp2 === 5 && r.used2 === '0,0,0', 'with only a touch spell and the companion out of reach it does not heal', [r.l2.slice(0, 200), r.used2]);
  ok(r.whyOut === null && r.outSpent, 'out of combat there is no reach check', [r.whyOut, r.outSpent]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
