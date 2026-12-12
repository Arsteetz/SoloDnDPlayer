// Run-up traits and extra dice for an ally in a stat block (a sidekick, a Beast form, a summon), and a hit with a save for half.
// Run: node tests/ally-charge.test.js [folder of another copy of the app]
//   1. a Kamadan: its Snakes' 6d6 Poison is a DC 12 Constitution save for half; Auto opens with the Claw after a run-up and pounces
//   2. a 2014 "Charge" trait (a Mountain Goat sidekick's Ram): the extra 1d6 and the save or Prone after a 20 ft run-up, once a turn
//   3. a 2014 "Pounce" trait (a Beast form: a Deinonychus's Claw, a Crag Cat's "claw"/"bite" in small letters): Prone, then the Bite as a Bonus Action
//   4. the run-up's extra dice of an SRD Boar's Gore are rolled too, but not against a foe too big for it
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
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
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    const missing = ['idrotf', 'mpmm', 'skt-content', 'toa', 'wdmm'].filter(id => !SRDEngine.content.packs().some(x => x.id === id)); if (missing.length) return missing;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };   // 0.99: every die its highest face (a Critical Hit)
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // the foes' saves fail (or pass) whatever the d20 shows; the hero's too
    TT.es = Spells.enemySave; TT.foeSaves = fail => { Spells.enemySave = fail === null ? TT.es : (...a) => Object.assign(TT.es(...a), { ok: !fail }); };
    TT.sv = window.pcSaveRoll; TT.saves = fail => { window.pcSaveRoll = fail === null ? TT.sv : (...a) => Object.assign(TT.sv(...a), { ok: !fail }); };
    // a sidekick in that stat block, played by hand: TT.ally[slug] = its member id
    TT.ally = {};
    TT.recruit = async (slug, name) => { switchMember(TT.bram, true); await TT.run(() => Sidekick.recruit(slug, { cls: 'Warrior Sidekick', level: 1, name })); TT.ally[slug] = P.activeId; P.members.forEach(m => { m.control = 'player'; }); saveNow(); return !!(S.fx && S.fx.sidekick); };
    // Bram in that Beast form (a sidekick is CR 1/2 at most)
    TT.shape = slug => { switchMember(TT.bram, true); const ok = WildShape.enter(slug); TT.ally[slug] = TT.bram; saveNow(); return ok; };
    // a fight with that ally on the sheet at its turn's start, having moved `ran` ft at the foe
    TT.fight = (slug, foeName, ran) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false;
      const e = TT.foe(foeName); startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.ally[slug]);
      if (P.activeId !== TT.ally[slug]) switchMember(TT.ally[slug], true);
      S.targetId = e.id; e.dist = 5; delete e.conditions.prone; const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: ran }); delete t.runFrom; delete t.pounce;
      return e;
    };
    // one attack with every die at its highest: the log, the HP the foe lost, whether it is Prone
    TT.swing = async (e, name) => { const w = S.weapons.find(x => x.beast && x.name === name), m0 = TT.mark(), hp = e.hp; TT.dice(0.99); try { rollAttack(w.id); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer);
      return { log: TT.log(m0), lost: hp - e.hp, prone: isOn(e.conditions.prone), button: WildShape.extras().filter(x => x.id === 'fx:Pounce').map(x => x.name).join() }; };
    return [];
  });
  if (missing.length) { console.log(`SKIP: the private packs ${missing.join(', ')} are not installed`); await b.close(); process.exit(0); }

  // ---------- 1. a Kamadan (before anyone joins the party: it has one hero to attack) ----------
  let r = await ev(async () => {
    const out = {};
    const setup = (name, dist) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.conditions = {}; $('charHP').value = 400; saveNow(); const e = TT.foe(name); e.dist = dist; e.uses = { 'Sleep Breath': 1 }; return e; };
    const hit = async (e, name) => { const m0 = TT.mark(), hp = +$('charHP').value; TT.dice(0.99); try { enemyAttack(e.id, e.attacks.findIndex(a => a.name === name), TT.bram); await settled(); } finally { TT.dice(null); } return { log: TT.log(m0), lost: hp - +$('charHP').value }; };
    const turn = async (name, dist) => { const e = setup(name, dist); startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); return e; };
    try {
      TT.saves(true); out.fail = await hit(await turn('Kamadan', 5), 'Snakes');           // 2d6+3 = 15, the save's 6d6 = 36
      TT.saves(false); out.pass = await hit(await turn('Kamadan', 5), 'Snakes');          // half: 18
      out.muiral = await hit(await turn('Muiral', 5), 'Sting');                           // 2d10+4 = 24, half of 6d8 = 24
      const e = setup('Kamadan', 25); out.multi = Monsters.def(e).actions.find(a => a.name === 'Multiattack').text;
      // the sheet's own tactics (the Toolbox mind may choose to Dodge): it attacks, and both go through Monsters.routine
      TT.saves(true); TT.dice(0.99); startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); P.autoMonsters = true; if (window.SoloDM && SoloDM.solo) { TT.tac = SoloDM.solo.settings.tactics; SoloDM.solo.settings.tactics = 'engine'; }
      const m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); await settled(); out.auto = TT.log(m0);
    } finally { TT.dice(null); TT.saves(null); P.autoMonsters = false; clearTimeout(autoTimer); if (window.SoloDM && SoloDM.solo && TT.tac !== undefined) SoloDM.solo.settings.tactics = TT.tac; }
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.fail.lost === 51 && /Constitution Save[^\n]*DC 12/.test(r.fail.log) && /Failed save: [^\n]*poison = 36/.test(r.fail.log) && !/by hand/.test(r.fail.log), "a Kamadan's Snakes: the bite, then a failed DC 12 Constitution save takes the 6d6 Poison", [r.fail.lost, r.fail.log.slice(0, 500)]);
  ok(r.pass.lost === 33 && /Made save, half: [^\n]*poison = 18/.test(r.pass.log), 'a made save takes half of it', [r.pass.lost, r.pass.log.slice(0, 500)]);
  ok(r.muiral.lost === 48 && /Made save, half/.test(r.muiral.log), "Muiral's Sting (the same wording) deals its poison too", [r.muiral.lost, r.muiral.log.slice(0, 400)]);
  ok(/one Claw attack and one Snakes attack, or it makes one Bite attack and one Snakes attack/.test(r.multi), 'its Multiattack is a Bite or a Claw, and the Snakes (the book)', r.multi);
  const seq = (r.auto.match(/Kamadan: (Bite|Claw|Snakes)/g) || []).map(x => x.slice(9)).join();
  ok(seq === 'Claw,Snakes,Bite,Snakes' && /pounces on Bram/.test(r.auto), 'Auto, 25 ft away: it runs in, opens with the Claw, knocks the hero Prone, then Snakes, then a Bite and a Snakes as its Bonus Action', [seq, r.auto.slice(0, 300)]);

  // ---------- 2. Charge: a Mountain Goat ----------
  r = await ev(async () => {
    const out = { joined: await TT.recruit('mountain-goat', 'Nan') };
    out.note = (S.weapons.find(w => w.beast && w.name === 'Ram') || { beast: {} }).beast.note;
    TT.foeSaves(true);
    try {
      let e = TT.fight('mountain-goat', 'Goblin Warrior', 20); out.run = await TT.swing(e, 'Ram');      // crit: 2d6+2 = 14, the run-up's 2d6 = 12
      Battle.turn().action = false; Battle.turn().attacks = 0; e.conditions = {}; out.again = await TT.swing(e, 'Ram');      // the same turn, no new run-up
      e = TT.fight('mountain-goat', 'Goblin Warrior', 15); out.near = await TT.swing(e, 'Ram');
      TT.foeSaves(false); e = TT.fight('mountain-goat', 'Goblin Warrior', 20); out.saved = await TT.swing(e, 'Ram');
    } finally { TT.foeSaves(null); }
    endCombat(); return out;
  });
  ok(r.joined && r.note === '', 'a Mountain Goat sidekick joins; its Ram row has no hit text of its own (the Charge is a trait)', [r.joined, r.note]);
  ok(r.run.lost === 26 && /Bludgeoning \(20 ft run-up\)/.test(r.run.log) && r.run.prone && /Pounce \(20 ft run-up\)/.test(r.run.log), 'after a 20 ft run-up its Ram deals the trait\'s 1d6 more, and a failed DC 12 Strength save knocks the foe Prone', [r.run.lost, r.run.log.slice(0, 700)]);
  ok(r.again.lost === 14 && !/run-up/.test(r.again.log) && !r.again.prone, 'a second Ram in the same turn has no run-up left: no extra dice, no save', [r.again.lost, r.again.log.slice(0, 400)]);
  ok(r.near.lost === 14 && !/run-up/.test(r.near.log) && !r.near.prone, 'after 15 ft: the Ram alone', [r.near.lost, r.near.log.slice(0, 400)]);
  ok(r.saved.lost === 26 && !r.saved.prone, 'a made save: the extra dice all the same, not Prone', [r.saved.lost, r.saved.log.slice(0, 500)]);

  // ---------- 3. Pounce: a Deinonychus and a Crag Cat ----------
  r = await ev(async () => {
    const out = { dei: TT.shape('deinonychus') };
    TT.foeSaves(true);
    try {
      let e = TT.fight('deinonychus', 'Goblin Warrior', 20); out.bite = await TT.swing(e, 'Bite');      // the trait names the Claw
      e = TT.fight('deinonychus', 'Goblin Warrior', 20); out.claw = await TT.swing(e, 'Claw');
      const m0 = TT.mark(); TT.dice(0.99); try { const x = WildShape.extras().find(x => x.id === 'fx:Pounce'); if (x) x.run(); await settled(); } finally { TT.dice(null); } out.bonus = TT.log(m0); out.after = WildShape.extras().some(x => x.id === 'fx:Pounce');
      e = TT.fight('deinonychus', 'Goblin Warrior', 0); out.near = await TT.swing(e, 'Claw');
      out.cat = TT.shape('crag-cat'); e = TT.fight('crag-cat', 'Goblin Warrior', 20); out.catHit = await TT.swing(e, 'Claw');
    } finally { TT.foeSaves(null); }
    endCombat(); switchMember(TT.bram, true); WildShape.leave('test'); return out;
  });
  ok(r.dei && !r.bite.prone && !/Pounce/.test(r.bite.log) && !r.bite.button, "a Deinonychus's Bite after a run-up is not its Pounce (the trait names the Claw)", r.bite.log.slice(0, 400));
  ok(r.claw.prone && /Pounce \(20 ft run-up\)/.test(r.claw.log) && r.claw.button === 'Pounce: Bite', 'its Claw after 20 ft: the foe fails the save, is Prone, and a "Pounce: Bite" Bonus Action appears', [r.claw.button, r.claw.log.slice(0, 600)]);
  ok(/one more Bite attack against the Prone Goblin Warrior as a Bonus Action/.test(r.bonus) && r.after === false, 'the Bonus Action makes that Bite, once', r.bonus.slice(0, 400));
  ok(!r.near.prone && !/Pounce/.test(r.near.log) && !r.near.button, 'no run-up: no save, no Bonus Action', r.near.log.slice(0, 400));
  ok(r.cat && r.catHit.prone && r.catHit.button === 'Pounce: Bite', 'a Crag Cat (the book writes "claw" and "bite" in small letters): the same', [r.catHit.button, r.catHit.log.slice(0, 500)]);

  // ---------- 4. the run-up's extra dice of an SRD attack ----------
  r = await ev(async () => {
    const out = { boar: await TT.recruit('boar', 'Hamm') };
    let e = TT.fight('boar', 'Goblin Warrior', 20); out.run = await TT.swing(e, 'Gore');      // 2d6+1 = 13, +2d6 = 12
    e = TT.fight('boar', 'Goblin Warrior', 10); out.near = await TT.swing(e, 'Gore');
    e = TT.fight('boar', 'Ogre', 20); out.big = await TT.swing(e, 'Gore');                    // "a Medium or smaller creature"
    endCombat(); return out;
  });
  ok(r.boar && r.run.lost === 25 && /Piercing \(20 ft run-up\)/.test(r.run.log) && r.run.prone && !/in some cases/.test(r.run.log), "a Boar's Gore after 20 ft: the extra 1d6 is rolled and the foe is Prone", [r.run.lost, r.run.log.slice(0, 600)]);
  ok(r.near.lost === 13 && !r.near.prone && !/run-up/.test(r.near.log), 'after 10 ft: the Gore alone', [r.near.lost, r.near.log.slice(0, 400)]);
  ok(r.big.lost === 13 && !r.big.prone && !/ft run-up\)/.test(r.big.log), 'a Large foe is too big for it: no extra dice, not Prone', [r.big.lost, r.big.log.slice(0, 500)]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
