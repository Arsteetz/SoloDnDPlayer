// Advantage in an ally's attack line, a walking Speed of 0 in the rules, and an ally's walk-up on the grid map
// (js/wildshape.js attackAdv, walkUp; js/monsters.js M.lineAdv; engine/rules.js speedOf; js/combat.js foeRulesSpeed; js/range.js foeSpeed).
// Run: node tests/ally-advantage-zero-speed.test.js [folder of another copy of the app]
//   1. the rules: a walking Speed of 0 is Speed 0 (no move, nothing from Dodge); a flyer with no walking Speed is not
//   2. a foe: a fish on land is "Speed 0" to the rules; flyers and swimmers underwater move as before
//   3. an ally in a stat block has the Advantage its attack's line gives (a Mimic form holding its foe, a Swarm of Piranhas form
//      against a hurt foe), in the roll and in the odds on the card
//   4. on the grid map a computer-run ally walks around a wall, then springs
const settled = require('./settled');
const puppeteer = require('puppeteer-core');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '900', maxHp: '900', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.ally = {};
    TT.recruit = async (slug, name) => { switchMember(TT.bram, true); await TT.run(() => Sidekick.recruit(slug, { cls: 'Warrior Sidekick', level: 1, name })); TT.ally[slug] = P.activeId; P.members.forEach(m => { m.control = 'player'; }); saveNow(); return !!(S.fx && S.fx.sidekick); };
    TT.shape = slug => { switchMember(TT.bram, true); const ok = WildShape.enter(slug); TT.ally[slug] = TT.bram; saveNow(); return ok; };
    // the ally's turn in a new fight with one foe 5 ft away, nothing spent
    TT.fight = slug => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false;
      const e = TT.foe('Goblin Warrior'); startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.ally[slug]);
      if (P.activeId !== TT.ally[slug]) switchMember(TT.ally[slug], true);
      S.targetId = e.id; e.dist = 5; const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: 0 }); delete t.runFrom;
      return e;
    };
    TT.swing = async name => { const w = S.weapons.find(x => x.beast && x.name === name), m0 = TT.mark(); TT.dice(0.5); try { rollAttack(w.id); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer); return TT.log(m0); };
    TT.odds = (name, e) => { const w = S.weapons.find(x => x.beast && x.name === name); Battle.armed = { kind: 'weapon', id: w.id }; try { const o = Battle.oddsFor ? Battle.oddsFor(e) : null; return o ? `${o.mode}|${(o.adv || []).join()}` : 'no odds'; } finally { Battle.armed = null; } };
  });

  // ---------- 1. the rules (engine/rules.js) ----------
  let r = await ev(() => {
    const R = SRDEngine.rules, sp = (speed, more) => R.speedOf(Object.assign({ speed }, more)), dodge = { name: 'Dodge', mods: { name: 'dodging', attackersDis: true, advSaves: ['dex'] } };
    const dis = speed => R.d20Modifiers('attack', { id: 'a' }, { target: { id: 't', speed, effects: [dodge] }, within5: true }).dis.length;
    const sv = speed => R.d20Modifiers('save', { id: 't', speed, effects: [dodge] }, { ability: 'dex' }).adv.length;
    return {
      zero: [sp({ walk: 0 }), sp({ walk: 0, swim: 60 }), sp(0)], fly: [sp({ walk: 0, fly: 40 }), sp({ walk: 10, fly: 60 })],
      same: [sp({ walk: 30 }), sp({ walk: 40, fly: 80 }), sp(25), sp(undefined), sp(null), sp({ fly: 60 }), sp({ walk: 30 }, { exhaustion: 2 }), sp({ walk: 30 }, { conditions: { grappled: true } })],
      block: [R.restrictions({ speed: { walk: 0 }, hp: 5 }).blocked.move || '', R.restrictions({ speed: { walk: 0, fly: 40 }, hp: 5 }).blocked.move || '', R.restrictions({ speed: { walk: 30 }, hp: 5 }).blocked.move || ''],
      dodge: [dis({ walk: 0 }), dis({ walk: 30 }), dis({ walk: 0, fly: 40 }), sv({ walk: 0 }), sv({ walk: 30 })]
    };
  });
  ok(r.zero.join() === '0,0,0', 'a walking Speed of 0 is Speed 0 (it was 30), with a Swim Speed or as a plain number', r.zero);
  ok(r.fly.join() === '40,10', 'a flyer with no walking Speed is on its Fly Speed; one that walks keeps its walking Speed', r.fly);
  ok(r.same.join() === '30,40,25,30,30,30,20,0', 'every other Speed as before: walkers, a number, none written, Exhaustion, held', r.same);
  ok(r.block.join('|') === 'Speed 0||', "it can't move at Speed 0; the flyer and the walker can", r.block);
  ok(r.dodge.join() === '0,1,1,0,1', 'at Speed 0 Dodge gives nothing (no Disadvantage against it, no Advantage on its DEX save); otherwise it does', r.dodge);

  // ---------- 2. a foe in the app ----------
  r = await ev(() => {
    const e = TT.foe('Goblin Warrior'), sp = (speed, water) => { e.speed = speed; e.conditions = {}; const sit = window.Situations, u = sit && sit.underwater; if (sit && water) sit.underwater = () => true; try { return [(enemyRestrictions(e).blocked.move || '-'), Range.foeSpeed(e)].join(':'); } finally { if (sit) sit.underwater = u; } };
    const out = { fish: sp({ walk: 0, swim: 60 }), stone: sp({ walk: 0 }), fishWet: sp({ walk: 0, swim: 60 }, true), allip: sp({ walk: 0, fly: 40 }), walker: sp({ walk: 30 }), eagle: sp({ walk: 10, fly: 60 }), seahorse: sp({ walk: 5, swim: 40 }), seahorseWet: sp({ walk: 5, swim: 40 }, true), none: sp(undefined), typed: sp(40) };
    e.speed = { walk: 0, fly: 40 }; e.conditions = { grappled: true }; out.held = [(enemyRestrictions(e).blocked.move || '-'), Range.foeSpeed(e)].join(':');
    S.enemies = []; return out;
  });
  ok(r.fish === 'Speed 0:0' && r.stone === 'Speed 0:0', 'a fish on land is at Speed 0 for the rules and does not move', [r.fish, r.stone]);
  ok(r.fishWet === '-:60' && r.allip === '-:40', 'underwater it swims, and a flyer with no walking Speed flies: neither is at Speed 0', [r.fishWet, r.allip]);
  ok(r.walker === '-:30' && r.eagle === '-:60' && r.seahorse === '-:5' && r.seahorseWet === '-:40' && r.none === '-:30' && r.typed === '-:40' && r.held === 'grappled: Speed 0:0', 'every other foe moves as before, and a held one has Speed 0', [r.walker, r.eagle, r.seahorse, r.seahorseWet, r.none, r.typed, r.held]);

  // ---------- 3. an ally in a stat block: the Advantage in its attack's line ----------
  r = await ev(async () => {
    const out = {}, adv = l => (/Advantage: ([^\n]*)/.exec(l) || [])[1] || '', two = l => /d20\[\d+,\d+\]/.test(l);
    out.s1 = TT.shape('mimic');
    let e = TT.fight('mimic'); out.free = await TT.swing('Bite'); out.freeOdds = TT.odds('Bite', e);
    e = TT.fight('mimic'); e.conditions.grappled = { source: TT.bram, pc: true, dc: 13 }; out.heldOdds = TT.odds('Bite', e); out.pseudoOdds = TT.odds('Pseudopod', e); out.held = await TT.swing('Bite');
    e = TT.fight('mimic'); e.conditions.grappled = { source: TT.bram, pc: true, dc: 13 }; out.pseudo = await TT.swing('Pseudopod');
    e = TT.fight('mimic'); e.conditions.grappled = { source: 'x', dc: 13 }; out.other = await TT.swing('Bite');
    endCombat(); WildShape.leave('test');
    out.s2 = TT.shape('swarm-of-piranhas');
    e = TT.fight('swarm-of-piranhas'); out.fullOdds = TT.odds('Bites', e); out.full = await TT.swing('Bites');
    e = TT.fight('swarm-of-piranhas'); e.hp = 299; out.hurtOdds = TT.odds('Bites', e); out.hurt = await TT.swing('Bites');
    endCombat(); WildShape.leave('test');
    // Bram's own Longsword: no stat block, no line
    e = TT.fight('mimic'); e.conditions.grappled = { source: TT.bram, pc: true, dc: 13 }; e.hp = 299; { const m0 = TT.mark(); TT.dice(0.5); try { rollAttack('w1'); await settled(); } finally { TT.dice(null); } out.sword = TT.log(m0); }
    endCombat();
    return { s1: out.s1, s2: out.s2, free: [adv(out.free), two(out.free), out.freeOdds], held: [adv(out.held), two(out.held), out.heldOdds], pseudo: [adv(out.pseudo), two(out.pseudo), out.pseudoOdds], other: [adv(out.other), two(out.other)],
      full: [adv(out.full), two(out.full), out.fullOdds], hurt: [adv(out.hurt), two(out.hurt), out.hurtOdds], sword: [adv(out.sword), two(out.sword)], heldLog: out.held.slice(0, 200) };
  });
  ok(r.s1 && /Bite: it holds its target/.test(r.held[0]) && r.held[1], "a Mimic form's Bite against the foe it holds is rolled with Advantage, and the log says why", r.heldLog);
  ok(/^adv\|.*Bite: it holds its target/.test(r.held[2]), 'the odds on the card count it', r.held[2]);
  ok(r.free[0] === '' && !r.free[1] && /^normal\|/.test(r.free[2]) && r.other[0] === '' && !r.other[1] && !/holds/.test(r.pseudo[0]) && !/holds/.test(r.pseudo[2]), 'none against a foe it does not hold, one another holds, or with its Pseudopod', [r.free, r.other, r.pseudo]);
  ok(r.s2 && /Bites: the target is hurt/.test(r.hurt[0]) && r.hurt[1] && /^adv\|/.test(r.hurt[2]) && r.full[0] === '' && !r.full[1] && /^normal\|/.test(r.full[2]), 'a Swarm of Piranhas form has it against a foe that has lost Hit Points, not one at full', [r.full, r.hurt]);
  ok(r.sword[0] === '' && !r.sword[1], 'a weapon of its own (no stat block) gets none', r.sword);

  // ---------- 4. the grid map: a computer-run ally walks around a wall to spring ----------
  r = await ev(async () => {
    const out = {};
    out.s = await TT.recruit('jaculi', 'Jac'); const id = TT.ally.jaculi, m = P.members.find(x => x.id === id);
    const auto = async (walls, mud = []) => {
      const e = TT.fight('jaculi'); if (!BattleMap.active()) BattleMap.toggle(); await settled();
      const st = BattleMap.state(); Object.keys(st.tokens).forEach(k => { if (k !== String(id) && k !== 'e:' + e.id) st.tokens[k] = { x: 0, y: 0 }; });
      st.tokens[String(id)] = { x: 2, y: 6 }; st.tokens['e:' + e.id] = { x: 10, y: 6 }; Terrain.clear(); walls.forEach(([x, y]) => Terrain.set(x, y, 'wall')); mud.forEach(([x, y]) => Terrain.set(x, y, 'difficult')); BattleMap.update();
      const need = Terrain.need(id, e, 5), feet0 = BattleMap.feet(e, id); m.control = 'auto'; const m0 = TT.mark(); TT.dice(0.99);
      try { autoPCTurn(); clearTimeout(autoTimer); await settled(); } finally { TT.dice(null); m.control = 'player'; clearTimeout(autoTimer); }
      const t = Battle.turn(), res = { need, feet0, feet: BattleMap.feet(e, id), move: t.move, lost: 300 - e.hp, at: st.tokens[String(id)], inWall: Terrain.at(st.tokens[String(id)].x, st.tokens[String(id)].y), log: TT.log(m0) };
      Terrain.clear(); BattleMap.toggle(); endCombat(); return res;
    };
    out.wall = await auto([2, 3, 4, 5, 6, 7, 8, 9, 10].map(y => [6, y]));      // a wall across the straight line: the way round is longer than the spring
    out.mud = await auto([], [7, 8].flatMap(x => Array.from({ length: BattleMap.state().rows }, (_, y) => [x, y])));      // difficult ground in between: 35 ft away the rest still costs more than the spring
    out.open = await auto([]);                                      // no wall: as before
    return out;
  });
  const flat = s => String(s).replace(/\*/g, '');
  ok(r.s && r.wall.need > 30 && r.wall.need <= 60, 'the way round the wall is more than its 30 ft spring and within a walk plus the spring', [r.wall.need, r.wall.feet0]);
  ok(/Jac moves \d+ ft toward Goblin Warrior/.test(flat(r.wall.log)) && /Spring: \d+ ft at Goblin Warrior, then the Bite attack/.test(flat(r.wall.log)) && r.wall.feet === 5 && r.wall.lost > 0, 'it walks along the path round the wall, then springs and bites', [r.wall.feet, r.wall.move, r.wall.log.slice(0, 260)]);
  ok(r.wall.move === r.wall.need - 30 && r.wall.inWall !== 'wall', 'the walk costs only the feet the spring cannot cover, and it never stands in the wall', [r.wall.move, r.wall.need, r.wall.at]);
  ok(r.mud.need > 35 && /Spring: \d+ ft at Goblin Warrior, then the Bite attack/.test(flat(r.mud.log)) && r.mud.feet === 5 && r.mud.lost > 0 && r.mud.move === r.mud.need - 30, 'across difficult ground it walks until the spring covers the rest (it stopped 35 ft away and fell back to its attacks)', [r.mud.need, r.mud.move, r.mud.log.slice(0, 200)]);
  ok(/Spring: \d+ ft at Goblin Warrior/.test(flat(r.open.log)) && r.open.feet === 5 && r.open.lost > 0 && r.open.move === r.open.need - 30, 'with no wall it walks up and springs as before', [r.open.need, r.open.move, r.open.log.slice(0, 200)]);

  ok(errs.length === 0, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
