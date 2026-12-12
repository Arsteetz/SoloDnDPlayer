// Foe speeds, Advantage written in an attack's line, allies' conditional dice, the AI's damage averages and allies that walk up to spring
// (js/range.js foeSpeed; js/monsters.js M.attackMods, M.altOf, M.attackAvg; js/wildshape.js altOf, W.rePick, W.autoLunge; js/features-ui.js; solo/dm.js).
// Run: node tests/speed-advantage-allies.test.js [folder of another copy of the app]
//   1. a foe moves on the faster of its walking and Fly Speed (an Eagle), a walking Speed of 0 is 0 on land, Swim only underwater
//   2. "(with Advantage if the target is Grappled by the mimic)", "(... doesn't have all its Hit Points)", "(... during the first round)"
//   3. an ally in a stat block rolls its other dice "if the target is Bloodied", "if it had Advantage", against a creature it holds, when Bloodied
//   4. the AI's average counts the other dice (a Goat's Ram is not 0)
//   5. a computer-run ally walks up first when its Spring or Reckless Charge is too short from where it stands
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
  ok(!missing.length, 'the packs the test needs are loaded', missing);

  // ---------- 1. speeds ----------
  let r = await ev(async () => {
    const out = {}, sp = (name, speed, pre) => { const e = TT.setup(name, 5); if (speed !== undefined) e.speed = speed; if (pre) pre(e); return Range.foeSpeed(e); };
    out.eagle = sp('Eagle'); out.dragon = sp('Young Red Dragon'); out.goblin = sp('Goblin Warrior'); out.sea = sp('Giant Seahorse');
    out.fish = sp('Goblin Warrior', { walk: 0, swim: 40 }); out.still = sp('Goblin Warrior', { walk: 0 }); out.num = sp('Goblin Warrior', 40); out.none = sp('Goblin Warrior', null); out.flyOnly = sp('Goblin Warrior', { fly: 50 });
    out.held = sp('Eagle', undefined, e => { e.conditions.grappled = { source: TT.bram, pc: true, dc: 10 }; });
    out.slow = sp('Eagle', undefined, e => { e.effects = [{ name: 'Slow', mods: { speedMult: 0.5 } }]; });
    Situations.setUnderwater(true); out.fishW = sp('Goblin Warrior', { walk: 0, swim: 40 }); out.seaW = sp('Giant Seahorse'); out.eagleW = sp('Eagle'); out.numW = sp('Goblin Warrior', 40); Situations.setUnderwater(false);
    // an Eagle 60 ft away gets to its target and attacks (it moved 10 ft and Dashed)
    const e = TT.setup('Eagle', 60), x = await TT.hit(e, e.attacks[0].name); out.fly = [e.dist, x.lost > 0, x.log];
    // a fish on land can't get to a hero 30 ft away
    const f = TT.setup('Mimic', 30); f.speed = { walk: 0, swim: 40 }; const y = await TT.hit(f, f.attacks[0].name); out.beached = [f.dist, y.lost, y.log];
    return out;
  });
  ok(r.eagle === 60 && r.dragon === 80, 'an Eagle (10 ft, Fly 60 ft) moves 60 ft, a Young Red Dragon (40 ft, Fly 80 ft) 80 ft', [r.eagle, r.dragon]);
  ok(r.goblin === 30 && r.sea === 5 && r.num === 40 && r.none === 30 && r.flyOnly === 50, 'walkers as before: a Goblin 30, a Giant Seahorse 5 on land, a typed 40, no Speed written 30', [r.goblin, r.sea, r.num, r.none, r.flyOnly]);
  ok(r.fish === 0 && r.still === 0, 'a walking Speed of 0 is 0 on land (it was 30), with a Swim Speed or without', [r.fish, r.still]);
  ok(r.fishW === 40 && r.seaW === 40 && r.eagleW === 60 && r.numW === 40, 'underwater: the Swim Speed when it has one, else as on land', [r.fishW, r.seaW, r.eagleW, r.numW]);
  ok(r.held === 0 && r.slow === 30, 'held it has Speed 0, and Slow halves the Fly Speed', [r.held, r.slow]);
  ok(r.fly[0] === 5 && r.fly[1] && /moves 55 ft closer/.test(r.fly[2]) && !/Dash/.test(r.fly[2]), 'an Eagle 60 ft away flies into reach and attacks, without a Dash', r.fly);
  ok(r.beached[0] === 30 && r.beached[1] === 0 && /can't move/.test(r.beached[2]), "a fish on land doesn't move", r.beached);

  // ---------- 2. Advantage in the attack's line ----------
  r = await ev(async () => {
    const out = {}, mods = (e, n) => Monsters.attackMods(e, e.attacks.find(a => a.name === n), TT.bram).adv.join('|');
    let e = TT.setup('Mimic', 5); out.mimic = mods(e, 'Bite');
    S.conditions.grappled = { source: e.id, dc: 13 }; out.mimicHeld = mods(e, 'Bite'); out.pseudo = mods(e, 'Pseudopod');
    TT.dice(0.5); try { const m0 = TT.mark(); enemyAttack(e.id, e.attacks.findIndex(a => a.name === 'Bite'), TT.bram); await settled(); out.heldLog = TT.log(m0); } finally { TT.dice(null); }
    S.conditions.grappled = { source: 'someone else' }; out.mimicOther = mods(e, 'Bite'); S.conditions = {};
    e = TT.setup('Swarm of Piranhas', 5); out.full = mods(e, 'Bites'); $('charHP').value = 899; out.hurt = mods(e, 'Bites');
    out.odds = Battle.enemyOdds(e, e.attacks[0], P.members.find(m => m.id === TT.bram)).mode;
    TT.dice(0.5); try { const m0 = TT.mark(); enemyAttack(e.id, 0, TT.bram); await settled(); out.hurtLog = TT.log(m0); } finally { TT.dice(null); }
    $('charHP').value = 900;
    e = TT.setup('Doppelganger', 5); out.round = S.combat.round; out.dop1 = mods(e, 'Slam'); S.combat.round = 2; out.dop2 = mods(e, 'Slam');
    e = TT.setup('Goblin Warrior', 5); out.goblin = mods(e, e.attacks[0].name);
    S.conditions = {}; $('charHP').value = 900; saveNow();
    return out;
  });
  ok(r.mimic === '' && /Bite: it holds its target/.test(r.mimicHeld) && r.pseudo === '' && r.mimicOther === '', "a Mimic's Bite has Advantage against the creature it grapples only (not its Pseudopod, not one another holds)", [r.mimic, r.mimicHeld, r.pseudo, r.mimicOther]);
  ok(/Advantage: [^\n]*Bite: it holds its target/.test(r.heldLog) && /d20\[\d+,\d+\]/.test(r.heldLog), 'the roll is made with Advantage and the log says why', r.heldLog.slice(0, 300));
  ok(r.full === '' && /Bites: the target is hurt/.test(r.hurt) && r.odds === 'adv' && /Advantage: [^\n]*the target is hurt/.test(r.hurtLog), 'a Swarm of Piranhas has Advantage against a hero who has lost Hit Points (the odds on its card too)', [r.full, r.hurt, r.odds, r.hurtLog.slice(0, 200)]);
  ok(r.round === 1 && /Slam: the first round/.test(r.dop1) && r.dop2 === '' && r.goblin === '', 'a Doppelganger has it in the first round only; an attack without the words has none', [r.round, r.dop1, r.dop2, r.goblin]);

  // ---------- 3. an ally in a stat block: its other dice ----------
  r = await ev(async () => {
    const out = {};
    const go = async (slug, atk, pre) => { const e = TT.fight(slug, 'Goblin Warrior', 0); $('charHP').value = 900; if (pre) pre(e); const x = await TT.swing(e, atk); $('charHP').value = 900; return x; };
    const label = n => { const w = S.weapons.find(x => x.beast && x.name === n), wp = FX.wpOf ? FX.wpOf(w) : null; return wp ? `${wp.dmgDice}|${wp.dmgBonus}` : ''; };
    out.s1 = TT.shape('blood-hawk'); out.hawk = await go('blood-hawk', 'Beak'); out.hawkB = await go('blood-hawk', 'Beak', e => { e.hp = 150; });
    endCombat(); WildShape.leave('test');
    out.s2 = TT.shape('swarm-of-bats'); out.bats = await go('swarm-of-bats', 'Bites'); out.batsB = await go('swarm-of-bats', 'Bites', () => { $('charHP').value = 400; });
    endCombat(); WildShape.leave('test');
    out.s3 = TT.shape('chimera'); out.chimera = await go('chimera', 'Bite'); out.chimeraAdv = await go('chimera', 'Bite', e => { e.conditions.restrained = true; });
    endCombat(); WildShape.leave('test');
    out.s4 = TT.shape('mimic'); out.mimic = await go('mimic', 'Bite'); out.mimicHeld = await go('mimic', 'Bite', e => { e.conditions.grappled = { source: TT.bram, pc: true, dc: 13 }; }); out.mimicOther = await go('mimic', 'Bite', e => { e.conditions.grappled = { source: 'x', dc: 13 }; });
    endCombat(); WildShape.leave('test');
    // run-ups as before
    out.s5 = TT.shape('goat'); out.goat = await go('goat', 'Ram'); { const e = TT.fight('goat', 'Goblin Warrior', 20); out.goatRun = await TT.swing(e, 'Ram'); }
    endCombat(); WildShape.leave('test'); S.conditions = {}; $('charHP').value = 900; saveNow();
    return out;
  });
  const flat = s => s.replace(/\*/g, ''), dmg = x => (/Damage: ([^\n]*)/.exec(flat(x.log)) || [])[1] || x.log;
  ok(r.s1 && /^2d4\[4,4\]/.test(dmg(r.hawk)) && !/rolled/.test(r.hawk.log) && /^2d8\[8,8\]/.test(dmg(r.hawkB)) && /if the target is Bloodied \(the target is Bloodied: rolled\)/.test(flat(r.hawkB.log)), 'a Blood Hawk form: 1d4, and 1d8 against a Bloodied foe', [dmg(r.hawk), dmg(r.hawkB), r.hawkB.log.slice(-200)]);
  ok(r.s2 && /^4d4\[/.test(dmg(r.bats)) && /^2d4\[/.test(dmg(r.batsB)) && /\(it is Bloodied: rolled\)/.test(flat(r.batsB.log)), 'a Swarm of Bats ally: 2d4, and 1d4 once it is Bloodied itself', [dmg(r.bats), dmg(r.batsB)]);
  ok(r.s3 && /^4d6\[/.test(dmg(r.chimera)) && /^8d6\[/.test(dmg(r.chimeraAdv)) && /\(Advantage: rolled\)/.test(flat(r.chimeraAdv.log)), "a Chimera ally's Bite: 2d6, and 4d6 when the roll had Advantage", [dmg(r.chimera), dmg(r.chimeraAdv)]);
  ok(r.s4 && /^2d8\[/.test(dmg(r.mimic)) && /^4d8\[/.test(dmg(r.mimicHeld)) && /^2d8\[/.test(dmg(r.mimicOther)) && /Acid/i.test(dmg(r.mimic)), "a Mimic ally's Bite: 1d8 plus Acid, and 2d8 against the foe it holds (not one another holds)", [dmg(r.mimic), dmg(r.mimicHeld), dmg(r.mimicOther)]);
  ok(r.s5 && /= 1 Bludgeoning/.test(dmg(r.goat)) && /^2d4\[4,4\]/.test(dmg(r.goatRun)) && /\(20 ft run-up: rolled\)/.test(flat(r.goatRun.log)), "a Goat form's Ram as before: 1, and 1d4 after the run-up", [dmg(r.goat), dmg(r.goatRun)]);

  // ---------- 4. the AI's averages ----------
  r = await ev(async () => {
    const out = {}, avg = (e, n, noFoe) => Monsters.attackAvg(e.attacks.find(a => a.name === n), noFoe ? undefined : e);
    let e = TT.setup('Goat', 30); out.goat = avg(e, 'Ram'); Range.foeSpend(e, 20); out.goatRun = avg(e, 'Ram'); out.goatOld = avg(e, 'Ram', true);
    e = TT.setup('Giant Seahorse', 5); out.sea = avg(e, 'Ram'); Range.foeSpend(e, 20); out.seaRun = avg(e, 'Ram');
    e = TT.setup('Mimic', 5); out.mimic = avg(e, 'Bite'); S.conditions.grappled = { source: e.id, dc: 13 }; out.mimicHeld = avg(e, 'Bite'); S.conditions = {};
    e = TT.setup('Goblin Warrior', 5); out.goblin = [avg(e, e.attacks[0].name), avg(e, e.attacks[0].name, true)];
    // Auto: a Goat 30 ft away walks up and rams (the run-up's dice)
    e = TT.setup('Goat', 30); const log = await TT.auto(e); out.auto = [e.dist, 900 - TT.hpOf(), log];
    $('charHP').value = 900; S.conditions = {}; saveNow();
    return out;
  });
  ok(r.goat === 1 && r.goatRun === 2.5 && r.goatOld === 0, "a Goat's Ram weighs 1, and 2.5 after its run-up (0 before the fix, and still without the foe)", [r.goat, r.goatRun, r.goatOld]);
  ok(r.sea === 9 && r.seaRun === 11 && r.mimic === 12 && r.mimicHeld === 16.5 && r.goblin[0] === r.goblin[1] && r.goblin[0] > 0, 'a Giant Seahorse 9 / 11, a Mimic 12 / 16.5 holding its target; a plain attack as before', [r.sea, r.seaRun, r.mimic, r.mimicHeld, r.goblin]);
  ok(r.auto[0] === 5 && r.auto[1] === 8 && /20 ft run-up|25 ft run-up/.test(r.auto[2]), 'an Auto Goat walks up and rams with the run-up dice', r.auto);

  // ---------- 5. a computer-run ally walks up to spring ----------
  r = await ev(async () => {
    const out = {};
    const auto = async (slug, dist) => { const e = TT.fight(slug, 'Goblin Warrior', 0); e.dist = dist; const m = P.members.find(x => x.id === TT.ally[slug]); m.control = 'auto'; const m0 = TT.mark(); TT.dice(0.99);
      try { autoPCTurn(); clearTimeout(autoTimer); await settled(); } finally { TT.dice(null); m.control = 'player'; clearTimeout(autoTimer); } const t = Battle.turn(); return { log: TT.log(m0), dist: e.dist, lost: 300 - e.hp, action: !!t.action, bonus: !!t.bonus, move: t.move }; };
    out.shape = await TT.recruit('jaculi', 'Jac'); out.j60 = await auto('jaculi', 60); out.j30 = await auto('jaculi', 30); out.j100 = await auto('jaculi', 100);
    endCombat(); out.shape2 = TT.shape('maelephant-nomad'); out.m60 = await auto('maelephant-nomad', 60); out.m200 = await auto('maelephant-nomad', 200);
    // Prone: it has to stand up first, so no walk for the charge
    out.clean = S.weapons.every(w => !(w.beast.extra || []).length);
    endCombat(); WildShape.leave('test'); S.conditions = {}; saveNow();
    return out;
  });
  ok(r.shape && /Jac moves 25 ft toward Goblin Warrior/.test(flat(r.j60.log)) && /Spring: 30 ft at Goblin Warrior, then the Bite attack with Advantage/.test(flat(r.j60.log)) && r.j60.dist === 5 && r.j60.lost > 0 && r.j60.action && r.j60.move === 25, 'an Auto Jaculi sidekick 60 ft away walks 25 ft, then springs 30 ft and bites (the spring costs no movement)', [r.j60.dist, r.j60.lost, r.j60.move, r.j60.log.slice(0, 300)]);
  ok(/Spring: 25 ft/.test(flat(r.j30.log)) && !/moves \d+ ft toward/.test(r.j30.log), 'from where the spring covers the gap it springs without a walk, as before', r.j30.log.slice(0, 200));
  ok(!/Spring|can't use/.test(r.j100.log) && r.j100.lost === 0 && r.j100.dist < 100, 'too far even after a walk: no Spring, it closes in as before', [r.j100.dist, r.j100.log.slice(0, 300)]);
  ok(r.shape2 && /moves \d+ ft toward Goblin Warrior/.test(r.m60.log) && /Reckless Charge \(Bonus Action\)/.test(flat(r.m60.log)) && r.m60.bonus && r.m60.dist === 5 && !/Reckless Charge/.test(r.m200.log) && r.clean, 'an Auto ally in a Maelephant Nomad form walks up, then charges as its Bonus Action; much too far, it does not', [r.m60.dist, r.m60.bonus, r.m60.log.slice(0, 300), r.m200.log.slice(0, 200)]);

  ok(errs.length === 0, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
