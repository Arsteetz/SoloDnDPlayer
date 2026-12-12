// Run-ups and springs on both sides of the table (js/monsters.js M.runAlt, riderOf, autoLunge; js/wildshape.js W.special; js/combat.js).
// Run: node tests/foe-charge-allosaurus.test.js [folder of another copy of the app]
//   1. a foe's "or 2d8 + 2 if it moved 20+ feet" (a Giant Seahorse's Ram, a Goat's: 1, or 1d4) is rolled after the run-up; a Giant Goat's extra dice as before
//   2. the 2024 Allosaurus as a foe: Claws after 30 ft knock Prone and open one Bite at no cost (by hand and Auto), not when slowed
//   3. allies in a Jaculi or Maelephant Nomad stat block: Spring and Reckless Charge move and attack (Beast form, sidekick, grid map)
//   5. a Jaculi sidekick's Spring
//   4. Auto walks up first when the hero is beyond the spring (off the map and on it); a slowed foe's Bonus Action charge is its whole turn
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

  const missing = await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '900', maxHp: '900', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    const missing = ['aitfr', 'coa', 'mpmm', 'skt-content', 'toa'].filter(id => !SRDEngine.content.packs().some(x => x.id === id)); if (missing.length) return missing;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };   // 0.99: every die its highest face (a Critical Hit)
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.es = Spells.enemySave; TT.foeSaves = fail => { Spells.enemySave = fail === null ? TT.es : (...a) => Object.assign(TT.es(...a), { ok: !fail }); };
    TT.sv = window.pcSaveRoll; TT.saves = fail => { window.pcSaveRoll = fail === null ? TT.sv : (...a) => Object.assign(TT.sv(...a), { ok: !fail }); };
    // a foe of that name at its turn's start, `dist` ft from Bram (off the grid map), Bram unhurt
    TT.setup = (name, dist) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.conditions = {}; $('charHP').value = 900; saveNow(); const e = TT.foe(name); e.dist = dist; startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); return e; };
    TT.hit = async (e, name) => { const m0 = TT.mark(), hp = TT.hpOf(); TT.dice(0.99); try { enemyAttack(e.id, e.attacks.findIndex(a => a.name === name), TT.bram); await settled(); } finally { TT.dice(null); } return { log: TT.log(m0), lost: hp - TT.hpOf() }; };
    TT.hpOf = () => { if (P.activeId !== TT.bram) switchMember(TT.bram, true); return +$('charHP').value; };   // a sidekick's turn in the order leaves its sheet open
    TT.lunge = async (e, i) => { const m0 = TT.mark(), hp = TT.hpOf(); let used; TT.dice(0.99); try { used = Monsters.lunge(e.id, i, TT.bram); await settled(); } finally { TT.dice(null); } return { used, log: TT.log(m0), lost: hp - TT.hpOf(), dist: e.dist, prone: isOn(S.conditions.prone), n: e.attacks.length }; };
    TT.auto = async e => { TT.dice(0.99); P.autoMonsters = true; if (window.SoloDM && SoloDM.solo) { TT.tac = SoloDM.solo.settings.tactics; SoloDM.solo.settings.tactics = 'engine'; }
      const m0 = TT.mark(); try { autoMonsterTurn(e); clearTimeout(autoTimer); await settled(); } finally { TT.dice(null); P.autoMonsters = false; clearTimeout(autoTimer); if (window.SoloDM && SoloDM.solo && TT.tac !== undefined) SoloDM.solo.settings.tactics = TT.tac; } return TT.log(m0); };
    // an ally in a stat block, played by hand (as tests/ally-charge.test.js): a sidekick, or Bram in a Beast form
    TT.ally = {};
    TT.recruit = async (slug, name) => { switchMember(TT.bram, true); await TT.run(() => Sidekick.recruit(slug, { cls: 'Warrior Sidekick', level: 1, name })); TT.ally[slug] = P.activeId; P.members.forEach(m => { m.control = 'player'; }); saveNow(); return !!(S.fx && S.fx.sidekick); };
    TT.shape = slug => { switchMember(TT.bram, true); const ok = WildShape.enter(slug); TT.ally[slug] = TT.bram; saveNow(); return ok; };
    TT.fight = (slug, foeName, ran) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false;
      const e = TT.foe(foeName); startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.ally[slug]);
      if (P.activeId !== TT.ally[slug]) switchMember(TT.ally[slug], true);
      S.targetId = e.id; e.dist = 5; delete e.conditions.prone; const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: ran }); delete t.runFrom; delete t.pounce;
      return e;
    };
    TT.pb = () => WildShape.extras().filter(x => x.id === 'fx:Pounce').map(x => `${x.name} [${x.cost}]`).join();
    TT.swing = async (e, name) => { const w = S.weapons.find(x => x.beast && x.name === name), m0 = TT.mark(), hp = e.hp; TT.dice(0.99); try { rollAttack(w.id); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer);
      return { log: TT.log(m0), lost: hp - e.hp, prone: isOn(e.conditions.prone), button: TT.pb() }; };
    TT.pounce = async e => { const m0 = TT.mark(), hp = e.hp; TT.dice(0.99); try { const x = WildShape.extras().find(x => x.id === 'fx:Pounce'); if (x) x.run(); await settled(); } finally { TT.dice(null); } return { log: TT.log(m0), lost: hp - e.hp, after: TT.pb(), bonus: !!Battle.turn().bonus }; };
    // the card's button and the bottom bar's (a foe played by hand): their text, and whether they are greyed out
    TT.btn = re => [...document.querySelectorAll('.bt-eatk button, #btBottom .bt-act')].filter(x => re.test(x.textContent)).map(x => `${x.textContent.trim().replace(/\s+/g, ' ')}${x.classList.contains('blocked') ? ' [blocked]' : ''}`).join(' | ');
    return [];
  });

  // ---------- 1. a foe's run-up alternative ----------
  let r = await ev(async () => {
    const out = {};
    const at = async (name, atk, dist) => { const e = TT.setup(name, dist); e.speed = { walk: 40 }; const x = await TT.hit(e, atk); x.prone = isOn(S.conditions.prone); return x; };
    out.sea = await at('Giant Seahorse', 'Ram', 25); out.seaShort = await at('Giant Seahorse', 'Ram', 20); out.seaNear = await at('Giant Seahorse', 'Ram', 5);
    out.goat = await at('Goat', 'Ram', 25); out.goatNear = await at('Goat', 'Ram', 5);
    out.giant = await at('Giant Goat', 'Ram', 25); out.giantNear = await at('Giant Goat', 'Ram', 5);
    P.avgDamage = true; out.avg = await at('Goat', 'Ram', 25); out.avgNear = await at('Goat', 'Ram', 5); P.avgDamage = false;
    return out;
  });
  ok(r.sea.lost === 34 && /4d8\[8,8,8,8\] \+2 bludgeoning \(20 ft run-up\) = 34/.test(r.sea.log) && !/2d6|4d6/.test(r.sea.log), 'a foe Giant Seahorse that ran 20 ft rolls 2d8 + 2 in place of 2d6 + 2', [r.sea.lost, r.sea.log]);
  ok(r.seaShort.lost === 26 && r.seaNear.lost === 26 && !/run-up/.test(r.seaShort.log + r.seaNear.log), 'after 15 ft, or none: the plain 2d6 + 2', [r.seaShort.lost, r.seaNear.lost, r.seaShort.log]);
  ok(r.goat.lost === 8 && /2d4\[4,4\] bludgeoning \(20 ft run-up\) = 8/.test(r.goat.log), 'a foe Goat that ran 20 ft rolls 1d4', [r.goat.lost, r.goat.log]);
  ok(r.goatNear.lost === 1 && /Damage: \+1 bludgeoning = 1/.test(r.goatNear.log), 'without the run-up its Ram deals 1', [r.goatNear.lost, r.goatNear.log]);
  ok(!/No damage listed|by hand/.test(r.goat.log + r.goatNear.log), 'no "no damage listed" line and no note to apply by hand', r.goatNear.log);
  ok(r.giant.lost === 31 && r.giant.prone && r.giantNear.lost === 15 && !r.giantNear.prone, "a Giant Goat's extra 2d4 and Prone after the run-up, as before", [r.giant.lost, r.giant.prone, r.giantNear.lost, r.giantNear.prone]);
  ok(r.avg.lost === 5 && r.avgNear.lost === 1, 'with average damage on: 5 (a Critical 2d4) and 1', [r.avg.lost, r.avgNear.lost, r.avg.log]);

  // ---------- 2. the 2024 Allosaurus as a foe ----------
  r = await ev(async () => {
    const out = {};
    let e = TT.setup('Allosaurus', 40); out.claws = await TT.hit(e, 'Claws'); out.prone = isOn(S.conditions.prone); out.again = e._again && { names: e._again.names, free: !!e._again.free };
    const bite = e.attacks.find(a => a.name === 'Bite'), claws = e.attacks.find(a => a.name === 'Claws');
    out.whyBite = Monsters.attackWhy(e, bite); out.whyClaws = Monsters.attackWhy(e, claws);
    Battle.render(); await settled(); out.btnBite = TT.btn(/Bite/); out.btnClaws = TT.btn(/Claws/);      // its card and the bottom bar
    out.bite = await TT.hit(e, 'Bite'); out.whyAfter = Monsters.attackWhy(e, bite); out.left = !!e._again; Battle.render(); await settled(); out.btnAfter = TT.btn(/Bite/);
    e = TT.setup('Allosaurus', 30); out.short = await TT.hit(e, 'Claws'); out.shortProne = isOn(S.conditions.prone); out.shortAgain = !!e._again;      // 25 ft: no pounce
    e = TT.setup('Allosaurus', 40); out.auto = await TT.auto(e); out.autoLost = 900 - TT.hpOf();
    e = TT.setup('Allosaurus', 30); out.autoShort = await TT.auto(e);
    e = TT.setup('Allosaurus', 40); e.spellHolds = [{ spell: 'Slow', slowed: true }]; out.slow = await TT.auto(e);
    e = TT.setup('Allosaurus', 40); S.combat.round++; out.card = Monsters.lungeList(e, TT.bram).length;      // no button of its own: its Claws do it
    // a fight saved before this (an _again without `free`) still costs the Bonus Action
    TT.saves(true); e = TT.setup('Crag Cat', 30); out.cat = await TT.auto(e);
    e = TT.setup('Crag Cat', 30); await TT.hit(e, 'Claw'); Battle.render(); await settled(); out.catBtn = [TT.btn(/Bite/), TT.btn(/Claw/)]; TT.saves(null); endCombat(); S.conditions = {}; saveNow();
    return out;
  });
  ok(r.claws.lost === 20 && r.prone && r.again && r.again.free && r.again.names.join() === 'Bite' && /can make one more Bite attack against Bram \(it costs no action\)/.test(r.claws.log), 'a foe Allosaurus whose Claws hit after 30 ft: Prone, and one Bite at no cost', [r.claws.lost, r.prone, r.again, r.claws.log]);
  ok(r.whyBite === null && /already attacked/.test(r.whyClaws || ''), 'by hand: the Bite can be made, the Claws not again', [r.whyBite, r.whyClaws]);
  ok(r.btnBite.split(' | ').length === 2 && !/blocked/.test(r.btnBite) && r.btnClaws.split(' | ').every(x => /blocked/.test(x)) && r.btnAfter.split(' | ').every(x => /blocked/.test(x)), 'its Bite button (card and bottom bar) is open after the pounce, the Claws greyed out; after the Bite both are', [r.btnBite, r.btnClaws, r.btnAfter]);
  ok(r.bite.lost === 44 && /Advantage: target prone/.test(r.bite.log) && /already attacked/.test(r.whyAfter || '') && !r.left, 'that Bite is made once', [r.bite.lost, r.whyAfter, r.left]);
  ok(r.short.lost === 20 && !r.shortProne && !r.shortAgain, 'after 25 ft only: no Prone, no Bite', [r.short.lost, r.shortProne, r.shortAgain]);
  const seq = s => (s.match(/Allosaurus: (Claws|Bite) →/g) || []).map(x => x.slice(12, -2)).join();
  ok(seq(r.auto) === 'Claws,Bite' && r.autoLost === 64 && /one more Bite attack \(it costs no action\)/.test(r.auto), 'Auto, 40 ft away: it opens with its Claws and makes the free Bite', [seq(r.auto), r.autoLost, r.auto.slice(0, 500)]);
  ok(seq(r.autoShort) === 'Bite', 'Auto, 30 ft away (too short a run): its Bite', seq(r.autoShort));
  ok(seq(r.slow) === 'Claws', 'slowed (one attack a turn): no free Bite', [seq(r.slow), r.slow.slice(0, 300)]);
  ok(r.card === 0, 'it has no spring button', r.card);
  ok(/Crag Cat pounces on Bram[^\n]*as a Bonus Action/.test(r.cat), "a Crag Cat's pounce is still its Bonus Action", r.cat.slice(0, 600));

  ok(r.catBtn[0].split(' | ').length === 2 && !/blocked/.test(r.catBtn[0]) && r.catBtn[1].split(' | ').every(x => /blocked/.test(x)), "by hand, a Crag Cat's Bonus Action Bite is open on its card and in the bar too (it was greyed out)", r.catBtn);

  // ---------- 3. allies: Spring and Reckless Charge ----------
  r = await ev(async () => {
    const out = {};
    // the bottom bar's button (click) or the action itself; a Critical Hit with every die at its highest face
    TT.use = async (name, click) => { const m0 = TT.mark(); let res, btn; TT.dice(0.99);
      try { if (click) { Battle.render(); await settled(); const bt = [...document.querySelectorAll('#btBottom .bt-act')].find(x => x.textContent.includes(name)); btn = !!bt; if (bt) bt.click(); } else res = [...WildShape.extras(), ...(window.Sidekick ? Sidekick.extras() : [])].find(x => x.name === name).run(); await settled(); } finally { TT.dice(null); }
      const t = Battle.turn(); return { res, btn, log: TT.log(m0), action: !!t.action, bonus: !!t.bonus, move: t.move || 0 }; };
    out.shape = TT.shape('jaculi'); out.cost = WildShape.extras().filter(x => x.name === 'Spring').map(x => x.cost).join();
    let e = TT.fight('jaculi', 'Goblin Warrior', 0); e.dist = 30; out.j30 = await TT.use('Spring', true); out.j30d = e.dist; out.j30lost = 300 - e.hp;
    out.j30again = (await TT.use('Bite', true)).log;      // its action is spent
    e = TT.fight('jaculi', 'Goblin Warrior', 0); e.dist = 10; out.j10 = await TT.use('Spring'); out.j10lost = 300 - e.hp;
    e = TT.fight('jaculi', 'Goblin Warrior', 0); e.dist = 60; out.j60 = await TT.use('Spring'); out.j60d = e.dist;
    e = TT.fight('jaculi', 'Goblin Warrior', 0); e.dist = 30; S.conditions.grappled = true; out.held = await TT.use('Spring'); S.conditions = {};
    e = TT.fight('jaculi', 'Goblin Warrior', 0); e.dist = 30; S.conditions.prone = true; out.down = await TT.use('Spring'); S.conditions = {};
    // on the grid map: the spring follows the map and spends none of its Speed
    e = TT.fight('jaculi', 'Goblin Warrior', 0); if (!BattleMap.active()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(); st.tokens[String(TT.bram)] = { x: 2, y: 5 }; st.tokens['e:' + e.id] = { x: 8, y: 5 }; BattleMap.update();
    out.feet0 = BattleMap.feet(e, TT.bram); out.map = await TT.use('Spring'); out.feet1 = BattleMap.feet(e, TT.bram); out.mapLost = 300 - e.hp;
    BattleMap.toggle(); endCombat();
    out.shape2 = TT.shape('maelephant-nomad'); out.cost2 = WildShape.extras().filter(x => x.name === 'Reckless Charge').map(x => x.cost).join();
    e = TT.fight('maelephant-nomad', 'Goblin Warrior', 0); e.dist = 30; out.m30 = await TT.use('Reckless Charge', true); out.m30prone = isOn(e.conditions.prone); out.m30lost = 300 - e.hp;
    out.clean = S.weapons.every(w => !(w.beast.extra || []).length) && !(e.fxEffects || []).length;
    out.claw = await TT.swing(e, 'Claw');      // its Attack action is still its own
    e = TT.fight('maelephant-nomad', 'Goblin Warrior', 0); e.dist = 15; out.m15 = await TT.use('Reckless Charge');
    e = TT.fight('maelephant-nomad', 'Goblin Warrior', 0); e.dist = 30; e.hp = 1; out.dead = await TT.use('Reckless Charge'); out.deadProne = isOn((e.conditions || {}).prone);
    endCombat(); out.note = await TT.use('Reckless Charge'); out.other = await TT.use('Noxious Breath');
    WildShape.leave('test');
    S.conditions = {}; saveNow();
    return out;
  });
  ok(r.shape && r.cost === 'action' && r.j30.btn && r.j30d === 5 && r.j30lost === 50 && /springs 25 ft toward Goblin Warrior/.test(r.j30.log) && /Advantage: Spring \(25 ft\)/.test(r.j30.log) && /4d6\[6,6,6,6\] Piercing = \*?\*?50/.test(r.j30.log.replace(/\*/g, '')), 'an ally in a Jaculi form: Spring moves 25 ft, bites with Advantage and adds 2d6', [r.cost, r.j30.btn, r.j30d, r.j30lost, r.j30.log]);
  ok(r.j30.action && !r.j30.bonus && r.j30.move === 0 && !/Bite → Goblin/.test(r.j30again), 'it is its action (no attack after it) and spends none of its Speed', [r.j30.action, r.j30.bonus, r.j30.move, r.j30again.slice(0, 200)]);
  ok(r.j10lost === 50 && !/Advantage/.test(r.j10.log), 'a 5 ft spring: the extra 2d6, no Advantage', [r.j10lost, r.j10.log]);
  ok(r.j60.res === false && r.j60d === 60 && /can't use Spring: it would take 55 ft to reach Goblin Warrior, and Spring covers 30 ft at most/.test(r.j60.log), '60 ft away: refused with the reason, nothing spent', r.j60.log);
  ok(r.held.res === false && /can't move/.test(r.held.log) && r.down.res === false && /has to stand up first \(Prone\)/.test(r.down.log), 'Grappled (Speed 0) or Prone: refused', [r.held.log, r.down.log]);
  ok(r.feet0 === 30 && r.feet1 <= 5 && r.mapLost === 50 && r.map.move === 0 && /Advantage: Spring \(25 ft\)/.test(r.map.log), 'on the grid map it springs along the map into reach', [r.feet0, r.feet1, r.mapLost, r.map.move, r.map.log.slice(0, 300)]);
  ok(r.shape2 && r.cost2 === 'bonus' && r.m30.btn && r.m30lost === 94 && r.m30prone && r.m30.bonus && !r.m30.action && /Reckless Charge\*?\*? \(Bonus Action\)/.test(r.m30.log) && /knocked Prone \(Reckless Charge\)/.test(r.m30.log.replace(/\*/g, '')), "a Maelephant Nomad form's Reckless Charge: a Bonus Action, 4d6 Force more and Prone", [r.cost2, r.m30lost, r.m30prone, r.m30.bonus, r.m30.action, r.m30.log]);
  ok(r.clean && r.claw.lost > 0 && !/Force/.test(r.claw.log), 'the extra dice stay with the charge: its next Claw is a plain one', [r.clean, r.claw.lost, r.claw.log.slice(0, 300)]);
  ok(r.m15.res === false && /needs a 20 ft run in a straight line, and Goblin Warrior is only 10 ft out of reach/.test(r.m15.log) && !r.m15.bonus, 'from 15 ft: refused, it needs a 20 ft run', r.m15.log);
  ok(!r.deadProne && !/knocked Prone/.test(r.dead.log), 'a foe the charge drops is not knocked Prone as well', r.dead.log.slice(-200));
  ok(r.note.res === true && /uses Reckless Charge: It moves up to 40 ft/.test(r.note.log) && /uses Noxious Breath/.test(r.other.log), 'outside a fight, and for its other actions: the text to apply by hand, as before', [r.note.log.slice(0, 120), r.other.log.slice(0, 80)]);

  // ---------- 4. Auto: walk up, then spring; Slow ----------
  r = await ev(async () => {
    const out = {};
    let e = TT.setup('Jaculi', 50); out.off = await TT.auto(e); out.offDist = e.dist; out.offMoved = (e._mv || {}).moved || 0;
    e = TT.setup('Jaculi', 70); out.far = await TT.auto(e);
    e = TT.setup('Jaculi', 50); e.conditions.grappled = { source: TT.bram }; out.held = await TT.auto(e); out.heldDist = e.dist;
    e = TT.setup('Maelephant Nomad', 60); e.uses = { 'Noxious Breath': 'spent' }; out.mn = await TT.auto(e);
    e = TT.setup('Maelephant Nomad', 30); e.uses = { 'Noxious Breath': 'spent' }; e.spellHolds = [{ spell: 'Slow', slowed: true }]; out.slow = await TT.auto(e);
    e = TT.setup('Maelephant Nomad', 5); e.uses = { 'Noxious Breath': 'spent' }; e.spellHolds = [{ spell: 'Slow', slowed: true }]; out.slowNear = await TT.auto(e);
    e = TT.setup('Jaculi', 30); if (!BattleMap.active()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(), put = (f, x) => { st.tokens[String(TT.bram)] = { x: 2, y: 5 }; st.tokens['e:' + f.id] = { x, y: 5 }; BattleMap.update(); };
    put(e, 12); out.feet0 = BattleMap.feet(e, TT.bram); out.map = await TT.auto(e); out.feet1 = BattleMap.feet(e, TT.bram); out.mapMoved = (e._mv || {}).moved || 0;
    e = TT.setup('Jaculi', 30); put(e, 16); out.mapFar0 = BattleMap.feet(e, TT.bram); out.mapFar = await TT.auto(e);
    BattleMap.toggle(); endCombat(); S.conditions = {}; saveNow();
    return out;
  });
  ok(/Jaculi moves 15 ft closer \(now 35 ft away\)/.test(r.off) && /springs 30 ft at Bram/.test(r.off) && /Advantage: Spring \(30 ft\)/.test(r.off) && r.offDist === 5 && r.offMoved === 15 && !/Dash/.test(r.off), 'Auto, 50 ft away: it walks 15 ft on its Speed, then springs the other 30', [r.offDist, r.offMoved, r.off.slice(0, 300)]);
  ok(/Dashes/.test(r.far) && !/Spring/.test(r.far), '70 ft away (more than its Speed and the spring together): it Dashes, as before', r.far);
  ok(!/Spring/.test(r.held) && r.heldDist === 50, 'Grappled 50 ft away: no walk, no spring', [r.heldDist, r.held]);
  const mseq = s => (s.match(/Maelephant Nomad: (Reckless Charge|Claw|Trunk)/g) || []).map(x => x.slice(18)).join();
  ok(/moves 15 ft closer/.test(r.mn) && /it moves 40 ft at Bram/.test(r.mn) && mseq(r.mn).startsWith('Reckless Charge,Claw') && mseq(r.mn).split(',').length > 2, 'a Maelephant Nomad 60 ft away walks 15 ft, charges 40, then makes its attacks', [mseq(r.mn), r.mn.slice(0, 200)]);
  ok(mseq(r.slow) === 'Reckless Charge,Claw', 'slowed: its Bonus Action charge (one Claw) is all it does that turn', [mseq(r.slow), r.slow.slice(0, 300)]);
  ok(mseq(r.slowNear) === 'Claw', 'slowed and already in reach (no run): one attack', mseq(r.slowNear));
  ok(r.feet0 === 50 && /moves 15 ft closer/.test(r.map) && /springs 30 ft at Bram/.test(r.map) && r.feet1 <= 5 && r.mapMoved === 15, 'on the grid map: the same walk and spring', [r.feet0, r.feet1, r.mapMoved, r.map.slice(0, 300)]);
  ok(r.mapFar0 === 70 && /Dashes/.test(r.mapFar) && !/Spring/.test(r.mapFar), 'on the grid map 70 ft away: it Dashes', [r.mapFar0, r.mapFar]);

  // ---------- 5. a sidekick in that stat block gets the same button ----------
  r = await ev(async () => {
    const out = {};
    out.rec = await TT.recruit('jaculi', 'Jac'); out.skCost = Sidekick.extras().filter(x => x.name === 'Spring').map(x => x.cost).join();
    const e = TT.fight('jaculi', 'Goblin Warrior', 0); e.dist = 30; out.sk = await TT.use('Spring'); out.skLost = 300 - e.hp;
    endCombat(); switchMember(TT.bram, true); S.conditions = {}; saveNow();
    return out;
  });
  ok(r.rec && r.skCost === 'action' && r.skLost > 0 && /Jac: Spring/.test(r.sk.log.replace(/\*/g, '')) && /Advantage: Spring \(25 ft\)/.test(r.sk.log), 'a Jaculi sidekick has the same Spring', [r.rec, r.skCost, r.skLost, r.sk.log.slice(0, 300)]);

  ok(errs.length === 0, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
