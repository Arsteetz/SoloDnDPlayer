// Foe damage that hangs on a condition, Slow's action economy, swimming foes and computer-run allies' springs
// (js/monsters.js M.altOf, slowWhy, M.autoBefore; js/combat.js; js/range.js foeSpeed; js/wildshape.js W.autoLunge; js/features-ui.js FX.autoTurn; js/battle.js).
// Run: node tests/foe-conditional-damage.test.js [folder of another copy of the app]
//   1. "or X if ...": a swarm's fewer dice when Bloodied, a Chimera's Bite with Advantage, a Blood Hawk against a Bloodied target, a Mimic
//      against the creature it holds; a Mimic's Acid and a Swarm of Venomous Snakes' Poison are dealt (also in a fight saved before the fix)
//   2. Slow: an action or a Bonus Action, not both, and one attack, for a foe played by hand and for Auto's Bonus Action abilities
//   3. a foe's Swim Speed in a fight underwater (a Giant Seahorse); on land, and for the others, as before
//   4. a computer-run ally in a Jaculi or Maelephant Nomad stat block uses Spring and Reckless Charge
//   5. the bottom bar's label names the other dice (a Goat's Ram)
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

  // ---------- 1. "or X if ..." ----------
  let r = await ev(async () => {
    const out = {};
    const at = async (name, atk, pre) => { const e = TT.setup(name, 5); if (pre) pre(e); const x = await TT.hit(e, atk); return x; };
    const M = SRDEngine.MONSTERS, dm = (k, a) => JSON.stringify(Object.values(M).find(m => m.name === k).actions.find(x => x.name === a).damage.map(d => d.dice + ' ' + d.type + (d.alt ? ' alt' : '') + (d.if ? ' if ' + d.if : '')));
    out.data = [dm('Mimic', 'Bite'), dm('Swarm of Venomous Snakes', 'Bites'), Object.values(M).find(m => m.name === 'Mimic').actions.find(x => x.name === 'Bite').onHit];
    out.bats = await at('Swarm of Bats', 'Bites'); out.batsB = await at('Swarm of Bats', 'Bites', e => { e.hp = Math.floor(e.maxHp / 2); });
    out.snakes = await at('Swarm of Venomous Snakes', 'Bites'); out.snakesB = await at('Swarm of Venomous Snakes', 'Bites', e => { e.hp = Math.floor(e.maxHp / 2); });
    // a fight saved before the stat block listed the Poison apart: the condition still carries "—plus 10 (3d6) Poison damage"
    const old = e => { e.attacks[0].damage = [{ avg: 8, dice: '1d8+4', type: 'piercing' }, { avg: 6, dice: '1d4+4', type: 'piercing', if: 'the swarm is Bloodied—plus 10 (3d6) Poison damage', alt: true }]; };
    out.oldSnakes = await at('Swarm of Venomous Snakes', 'Bites', old); out.oldSnakesB = await at('Swarm of Venomous Snakes', 'Bites', e => { old(e); e.hp = Math.floor(e.maxHp / 2); });
    out.chimera = await at('Chimera', 'Bite'); out.chimeraAdv = await at('Chimera', 'Bite', () => { S.conditions.restrained = true; });
    out.hawk = await at('Blood Hawk', 'Beak'); out.hawkB = await at('Blood Hawk', 'Beak', () => { $('charHP').value = 450; });
    out.mimic = await at('Mimic', 'Bite');
    const e = TT.setup('Mimic', 5); out.pseudo = await TT.hit(e, 'Pseudopod'); out.held = isOn(S.conditions.grappled) && String(S.conditions.grappled.source) === String(e.id);
    delete e._atk; $('charHP').value = 900; out.mimicHeld = await TT.hit(e, 'Bite');
    // held by another creature: not "Grappled by the mimic"
    const e2 = TT.setup('Mimic', 5); S.conditions.grappled = { source: 'someone else' }; out.mimicOther = await TT.hit(e2, 'Bite');
    S.conditions = {}; $('charHP').value = 900; saveNow();
    return out;
  });
  ok(/"1d8\+3 piercing","2d8\+3 piercing alt if the target is Grappled by the mimic","1d8 acid"/.test(r.data[0]) && /"1d4\+4 piercing alt if the swarm is Bloodied","3d6 poison"/.test(r.data[1]) && r.data[2] == null, "the Mimic's Acid and the snakes' Poison are entries of their own, and no stray hit text", r.data);
  ok(r.bats.lost === 16 && !/Bloodied/.test(r.bats.log) && r.batsB.lost === 8 && /2d4\[4,4\] piercing \(it is Bloodied\) = 8/.test(r.batsB.log), 'a Swarm of Bats: 2d4, and 1d4 once it is Bloodied', [r.bats.lost, r.batsB.lost, r.batsB.log]);
  ok(r.snakes.lost === 56 && /6d6\[6,6,6,6,6,6\] poison/.test(r.snakes.log) && r.snakesB.lost === 48 && /2d4\[4,4\] \+4 piercing \(it is Bloodied\) \+ 6d6/.test(r.snakesB.log), "a Swarm of Venomous Snakes deals its 3d6 Poison, and 1d4 + 4 in place of 1d8 + 4 when Bloodied", [r.snakes.lost, r.snakesB.lost, r.snakesB.log]);
  ok(r.oldSnakes.lost === 56 && r.oldSnakesB.lost === 48, 'the same in a fight saved before the fix', [r.oldSnakes.lost, r.oldSnakesB.lost, r.oldSnakes.log]);
  ok(r.chimera.lost === 28 && !/Advantage\)/.test(r.chimera.log) && r.chimeraAdv.lost === 52 && /8d6\[[6,]+\] \+4 piercing \(Advantage\) = 52/.test(r.chimeraAdv.log), "a Chimera's Bite: 2d6 + 4, and 4d6 + 4 with Advantage", [r.chimera.lost, r.chimeraAdv.lost, r.chimeraAdv.log]);
  ok(r.hawk.lost === 10 && r.hawkB.lost === 18 && /\(the target is Bloodied\)/.test(r.hawkB.log), 'a Blood Hawk: 1d4 + 2, and 1d8 + 2 against a Bloodied target', [r.hawk.lost, r.hawkB.lost, r.hawkB.log]);
  ok(r.mimic.lost === 35 && /2d8\[8,8\] \+3 piercing \+ 2d8\[8,8\] acid = 35/.test(r.mimic.log) && r.held && r.mimicHeld.lost === 51 && /4d8\[8,8,8,8\] \+3 piercing \(it holds its target\) \+ 2d8\[8,8\] acid = 51/.test(r.mimicHeld.log) && r.mimicOther.lost === 35,
    "a Mimic's Bite: 1d8 + 3 plus 1d8 Acid, and 2d8 + 3 against the creature it grapples (not one another holds)", [r.mimic.lost, r.held, r.mimicHeld.lost, r.mimicOther.lost, r.mimicHeld.log]);
  ok(!/No damage listed|by hand|📜/.test(r.mimic.log + r.snakes.log + r.mimicHeld.log), 'no note to apply by hand', r.mimic.log);

  // ---------- 2. Slow ----------
  r = await ev(async () => {
    const out = {}, slow = e => { e.spellHolds = [{ spell: 'Slow', slowed: true }]; };
    const claw = e => e.attacks.find(a => a.name === 'Claw'), why = e => [Monsters.attackWhy(e, claw(e)), Monsters.lungeWhy(e.id, 0, TT.bram)];
    // by hand: Bonus Action first (Reckless Charge), then no action
    let e = TT.setup('Maelephant Nomad', 30); slow(e); out.free = why(e); out.charge = await TT.lunge(e, 0); out.afterCharge = why(e);
    Battle.render(); await settled(); out.btn = TT.btn(/^Claw|Claw \+/);
    out.breath = Monsters.actionWhy(e, Monsters.abilities(e).find(a => a.slot !== 'bonus'));
    // by hand: its action first (one Claw only), then no Bonus Action
    e = TT.setup('Maelephant Nomad', 5); slow(e); out.claw = (await TT.hit(e, 'Claw')).lost > 0; e.dist = 30; out.afterClaw = why(e); out.second = (await TT.hit(e, 'Claw')).log;
    // not slowed: its three attacks, and its Bonus Action after them
    e = TT.setup('Maelephant Nomad', 5); await TT.hit(e, 'Claw'); e.dist = 30; out.plain = why(e);
    // the hold ends: free again in the same turn
    e = TT.setup('Maelephant Nomad', 5); slow(e); await TT.hit(e, 'Claw'); e.spellHolds = []; e.dist = 30; out.ended = why(e);
    // Auto: a Bonus Action ability (a Basilisk's Petrifying Gaze) and its Bite; slowed, the one worth more (its Bite, or the gaze when the Bite is weak)
    const auto = async (name, sl, weak) => { const b = TT.setup(name, 5); if (sl) slow(b); if (weak) b.attacks.forEach(a => { a.damage = [{ dice: '1', type: 'piercing' }]; }); b.uses = {}; S.conditions.prone = true; TT.saves(true); try { return await TT.auto(b); } finally { TT.saves(null); S.conditions = {}; } };
    out.basilisk = await auto('Basilisk', false); out.basiliskSlow = await auto('Basilisk', true);
    // an Elephant's Trample (Bonus Action, 2d10 + 6 to a Prone creature) against attacks made weak for the test
    out.elephantWeak = await auto('Elephant', true, true); out.elephantSlow = await auto('Elephant', true);
    // ...and a slowed foe keeps its attack when the Bonus Action ability is spent
    const b = TT.setup('Basilisk', 5); slow(b); b.uses = { 'Petrifying Gaze': 'spent' }; out.basiliskSpent = await TT.auto(b);
    S.conditions = {}; $('charHP').value = 900; saveNow();
    return out;
  });
  const names = l => (l.replace(/\*/g, '').match(/(?:Basilisk|Elephant): [A-Z][\w ]+/g) || []).map(x => x.trim()).join();
  ok(r.free.every(x => !x) && r.charge.used && /slowed \(Slow\): it used its Bonus Action/.test(r.afterCharge[0]) && /already used its Bonus Action/.test(r.afterCharge[1]) && /blocked/.test(r.btn) && /slowed \(Slow\)/.test(r.breath || ''),
    'slowed, by hand: after its Bonus Action charge it has no action (attacks and abilities greyed out)', [r.free, r.charge.used, r.afterCharge, r.btn, r.breath]);
  ok(r.claw && /one attack a turn/.test(r.afterClaw[0]) && /slowed \(Slow\): it has taken its action/.test(r.afterClaw[1]) && /can't attack: slowed \(Slow\): one attack a turn/.test(r.second), 'slowed, by hand: after one Claw no second attack and no Bonus Action', [r.claw, r.afterClaw, r.second]);
  ok(r.plain.every(x => !x) && r.ended.every(x => !x), 'not slowed (or no longer): its other attacks and its Bonus Action stay open', [r.plain, r.ended]);
  ok(/Gaze.*Bite/.test(names(r.basilisk)) && names(r.basiliskSlow) === 'Basilisk: Bite' && names(r.elephantSlow) === 'Elephant: Gore' && names(r.elephantWeak) === 'Elephant: Trample' && !/can't/.test(r.basiliskSlow + r.elephantWeak + r.elephantSlow),
    'Auto: a Basilisk gazes and bites; slowed, a foe does one of the two, the one worth more', [names(r.basilisk), names(r.basiliskSlow), names(r.elephantSlow), names(r.elephantWeak), r.elephantWeak.slice(0, 300)]);
  ok(/Basilisk: Bite/.test(r.basiliskSpent.replace(/\*/g, '')) && !/can't/.test(r.basiliskSpent), 'Auto: slowed with the gaze spent, it makes its one attack', r.basiliskSpent.slice(0, 200));

  // ---------- 3. Swim and Fly Speeds ----------
  r = await ev(async () => {
    const out = {};
    let e = TT.setup('Giant Seahorse', 25); out.land = Range.foeSpeed(e); out.landHit = await TT.hit(e, 'Ram'); out.landDist = e.dist;
    Situations.setUnderwater(true);
    e = TT.setup('Giant Seahorse', 25); out.water = Range.foeSpeed(e); out.waterHit = await TT.hit(e, 'Ram'); out.waterDist = e.dist;
    e = TT.setup('Goblin Warrior', 5); out.goblinWater = Range.foeSpeed(e);
    e = TT.setup('Giant Seahorse', 25); e.conditions.grappled = { source: TT.bram, pc: true, dc: 10 }; out.held = Range.foeSpeed(e); e.conditions = {}; e.effects = [{ name: 'Slow', mods: { speedMult: 0.5 } }]; out.halved = Range.foeSpeed(e);
    Situations.setUnderwater(false);
    e = TT.setup('Goblin Warrior', 5); out.goblin = Range.foeSpeed(e);
    S.conditions = {}; $('charHP').value = 900; saveNow();
    return out;
  });
  ok(r.land === 5 && r.landHit.lost === 0 && r.water === 40 && r.waterDist === 5 && r.waterHit.lost === 34 && /4d8\[8,8,8,8\] \+2 bludgeoning \(20 ft run-up\)/.test(r.waterHit.log), 'a Giant Seahorse swims 40 ft underwater (5 ft on land): it rams after a 20 ft run', [r.land, r.landHit.lost, r.landHit.log.slice(0, 160), r.water, r.waterDist, r.waterHit.lost]);
  ok(r.goblinWater === 30 && r.goblin === 30 && r.held === 0 && r.halved === 20, 'a foe with no Swim Speed as before; a swimmer that is held has 0, a slowed one half', [r.goblinWater, r.goblin, r.held, r.halved]);

  // ---------- 4. computer-run allies ----------
  r = await ev(async () => {
    const out = {};
    const auto = async (slug, dist, hp) => { const e = TT.fight(slug, 'Goblin Warrior', 0); e.dist = dist; if (hp) e.hp = hp; const m = P.members.find(x => x.id === TT.ally[slug]); m.control = 'auto'; const m0 = TT.mark(); TT.dice(0.99);
      try { autoPCTurn(); clearTimeout(autoTimer); await settled(); } finally { TT.dice(null); m.control = 'player'; clearTimeout(autoTimer); } const t = Battle.turn(); return { log: TT.log(m0), dist: e.dist, lost: 300 - e.hp, action: !!t.action, bonus: !!t.bonus, prone: isOn((e.conditions || {}).prone) }; };
    // a Jaculi sidekick (one attack an action): Spring is its action
    out.shape = await TT.recruit('jaculi', 'Jac'); out.j30 = await auto('jaculi', 30); out.j5 = await auto('jaculi', 5); out.j60 = await auto('jaculi', 60);
    // Bram (Extra Attack) in a Jaculi form: two Bites are his action, as before
    endCombat(); out.shapeB = TT.shape('jaculi'); out.b30 = await auto('jaculi', 30); endCombat(); WildShape.leave('test');
    out.shape2 = TT.shape('maelephant-nomad'); out.m30 = await auto('maelephant-nomad', 30); out.m5 = await auto('maelephant-nomad', 5);
    out.clean = S.weapons.every(w => !(w.beast.extra || []).length);
    endCombat(); WildShape.leave('test'); S.conditions = {}; saveNow();
    return out;
  });
  const flat = s => s.replace(/\*/g, '');
  ok(r.shape && /Jac: Spring: 25 ft at Goblin Warrior, then the Bite attack with Advantage/.test(flat(r.j30.log)) && r.j30.dist === 5 && r.j30.lost > 0 && r.j30.action && (flat(r.j30.log).match(/Bite → Goblin/g) || []).length === 1 && /4d6\[6,6,6,6\] Piercing/.test(flat(r.j30.log)), 'an Auto Jaculi sidekick springs 25 ft and bites once, with Advantage and 2d6 more', [r.j30.dist, r.j30.lost, r.j30.action, r.j30.log.slice(0, 500)]);
  ok(/Spring: 0 ft/.test(flat(r.j5.log)) && r.j5.lost === r.j30.lost && /moves 25 ft toward/.test(r.j60.log) && /Spring: 30 ft/.test(flat(r.j60.log)) && r.j60.dist === 5, 'next to its foe it still springs (2d6 more); 60 ft away it walks up 25 ft, then springs (tests/speed-advantage-allies.test.js)', [r.j5.lost, r.j5.log.slice(0, 200), r.j60.log.slice(0, 200)]);
  ok(r.shapeB && !/Spring/.test(r.b30.log) && (flat(r.b30.log).match(/Bite → Goblin/g) || []).length >= 2, 'an ally with two attacks an action keeps them (no Spring)', r.b30.log.slice(0, 200));
  ok(r.shape2 && /Reckless Charge \(Bonus Action\): 25 ft/.test(flat(r.m30.log)) && r.m30.bonus && r.m30.prone && (flat(r.m30.log).match(/Claw → Goblin/g) || []).length > 1 && r.clean, 'an Auto ally in a Maelephant Nomad form charges as its Bonus Action, then makes its attacks', [r.m30.bonus, r.m30.prone, r.clean, r.m30.log.slice(0, 500)]);
  ok(!/Reckless Charge/.test(r.m5.log) && r.m5.lost > 0 && !/🚫/.test(r.m5.log), 'in reach already (no 20 ft run): its attacks only, and no refusal in the log', [r.m5.lost, r.m5.log.slice(0, 200)]);

  // ---------- 5. the bottom bar's label ----------
  r = await ev(async () => {
    const out = {}, bar = async (name, re) => { TT.setup(name, 5); Battle.render(); await settled(); return [...document.querySelectorAll('#btBottom .bt-act')].filter(x => re.test(x.textContent)).map(x => x.textContent.trim().replace(/\s+/g, ' ')).join(' | '); };
    out.goat = await bar('Goat', /Ram/); out.sea = await bar('Giant Seahorse', /Ram/); out.mimic = await bar('Mimic', /Bite/); out.goblin = await bar('Goblin Warrior', /Scimitar/);
    endCombat(); S.enemies = []; saveNow();
    return out;
  });
  ok(/1 bludgeoning \(1d4 after a 20 ft run-up\)/.test(r.goat), "a Goat's Ram in the bar: 1, and 1d4 after the run-up (it showed no damage)", r.goat);
  ok(/2d6\+2 bludgeoning \(2d8\+2 after a 20 ft run-up\)/.test(r.sea) && /1d8\+3 piercing \+ 1d8 acid \(2d8\+3 against a creature it holds\)/.test(r.mimic) && /1d6\+2 slashing/.test(r.goblin) && !/\(/.test(r.goblin.replace(/\(\w+\)/g, '')), 'the other dice in brackets; an attack without the choice as before', [r.sea, r.mimic, r.goblin]);

  ok(errs.length === 0, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
