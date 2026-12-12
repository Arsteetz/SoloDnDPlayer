// The 2014 packs' run-up traits, "Hit or Miss" riders on a miss, and a save an ally makes.
// Run: node tests/charge-2014.test.js [folder of another copy of the app]
//   1. "Charge" (a trait, not the attack's text): the extra dice and the save or Prone only after the run-up, only for the attack it names
//   2. "Dive Attack": every melee attack after 30 ft, with the attack's own damage type; not a thrown Javelin
//   3. "Pounce": the save or Prone after the run-up, then the Bonus Action attack (a Kamadan: two, its Bite and its Snakes)
//   4. "Hit or Miss: ... DC 22 CON save or ...": rolled on a miss as on a hit; a weapon that only flies back to the hand says nothing
//   5. a feature whose save the ally it is used on makes: the DC is given, nothing says "no target"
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

  const have = await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    TT.sheet = race => applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race, hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    TT.sheet('Human'); await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };   // 0.99: every die its highest face (a Critical Hit); 0: every die a 1 (a miss)
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // the foe's turn, having moved `moved` ft, next to the hero (or `dist` ft away)
    TT.setup = (foeName, moved, dist) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      S.conditions = {}; $('charHP').value = 400; saveNow();
      const e = TT.foe(foeName); e.dist = dist || 5; startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id);
      e._mv = { key: `${S.combat.round}:${S.combat.turn}`, moved, dashed: false }; return e;
    };
    // one attack with every die at `v`; returns the log and the HP lost
    TT.hit = async (e, name, v = 0.99) => { const m0 = TT.mark(), hp = +$('charHP').value; TT.dice(v); try { enemyAttack(e.id, e.attacks.findIndex(a => a.name === name), TT.bram); await settled(); } finally { TT.dice(null); } return { log: TT.log(m0), lost: hp - +$('charHP').value }; };
    // the hero's saves fail (or pass) whatever the d20 shows
    TT.sv = window.pcSaveRoll; TT.saves = fail => { window.pcSaveRoll = fail === null ? TT.sv : (...a) => Object.assign(TT.sv(...a), { ok: !fail }); };
    return ['vgm', 'idrotf', 'skt-content', 'toa', 'bgg'].filter(id => !SRDEngine.content.packs().some(x => x.id === id));
  });
  if (have.length) { console.log(`SKIP: the private packs ${have.join(', ')} are not installed`); await b.close(); process.exit(0); }

  // ---------- 1. Charge ----------
  let r = await ev(async () => {
    const out = {}; TT.saves(true);
    try {
      out.cow = await TT.hit(TT.setup('Cow', 20), 'Gore');                       // crit: 2d6+4 = 16, the run-up's 2d6 twice = 24
      out.cowNear = await TT.hit(TT.setup('Cow', 15), 'Gore');
      out.goat = await TT.hit(TT.setup('Mountain Goat', 20), 'Ram'); out.goatProne = isOn(S.conditions.prone);            // 2d6+2 = 14, +2d6 = 12
      out.goatNear = await TT.hit(TT.setup('Mountain Goat', 0), 'Ram'); out.goatNearProne = isOn(S.conditions.prone);
      TT.saves(false); out.goatOk = await TT.hit(TT.setup('Mountain Goat', 20), 'Ram'); out.goatOkProne = isOn(S.conditions.prone); TT.saves(true);
      out.hooves = await TT.hit(TT.setup('Awakened White Moose', 20), 'Hooves'); out.hoovesProne = isOn(S.conditions.prone);   // the trait names Antlers: 4d4+4 = 20
      out.antlers = await TT.hit(TT.setup('Awakened White Moose', 20), 'Antlers'); out.antlersProne = isOn(S.conditions.prone);   // 4d8+4 = 36, +4d8 = 32
    } finally { TT.saves(null); }
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.cow.lost === 40 && /piercing \(run-up\)/.test(r.cow.log) && !/by hand/.test(r.cow.log), "a Cow that ran 20 ft: its Charge trait's 2d6 Piercing is rolled with the Gore", [r.cow.lost, r.cow.log.slice(0, 300)]);
  ok(r.cowNear.lost === 16 && !/run-up|by hand/.test(r.cowNear.log), 'a Cow that ran 15 ft: the Gore alone', [r.cowNear.lost, r.cowNear.log.slice(0, 300)]);
  ok(r.goat.lost === 26 && r.goatProne && /Strength/i.test(r.goat.log) && !/by hand/.test(r.goat.log), 'a Mountain Goat that ran 20 ft: the extra 1d6 and a failed DC 12 Strength save knocks the hero Prone', [r.goat.lost, r.goat.log.slice(0, 500)]);
  ok(r.goatNear.lost === 14 && !r.goatNearProne && !/Strength Sav|STR save|by hand/i.test(r.goatNear.log), 'no run-up: no extra dice, no save, not Prone', [r.goatNear.lost, r.goatNear.log.slice(0, 400)]);
  ok(r.goatOk.lost === 26 && !r.goatOkProne, 'a made save: the extra dice all the same, not Prone', [r.goatOk.lost, r.goatOk.log.slice(0, 400)]);
  ok(r.hooves.lost === 20 && !r.hoovesProne && !/run-up|by hand/.test(r.hooves.log), "a White Moose's Hooves are not its Charge (the trait names the Antlers)", [r.hooves.lost, r.hooves.log.slice(0, 300)]);
  ok(r.antlers.lost === 68 && r.antlersProne && /bludgeoning \(run-up\)/.test(r.antlers.log), 'its Antlers after the run-up: 2d8 Bludgeoning more, and Prone on a failed save', [r.antlers.lost, r.antlers.log.slice(0, 400)]);

  // ---------- 2. Dive Attack ----------
  r = await ev(async () => {
    const out = {};
    out.talon = await TT.hit(TT.setup('Aarakocra Simulacrum', 30), 'Talon');          // 2d4+2 = 10, +2d6 = 12
    out.talonNear = await TT.hit(TT.setup('Aarakocra Simulacrum', 25), 'Talon');
    out.jav = await TT.hit(TT.setup('Aarakocra Simulacrum', 30), 'Javelin');          // in reach: a melee attack, 2d6+2 = 14, +12
    const e = TT.setup('Aarakocra Simulacrum', 50, 30); out.thrown = await TT.hit(e, 'Javelin'); out.thrownDist = e.dist;   // no movement left: thrown from 30 ft
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.talon.lost === 22 && /slashing \(run-up\)/.test(r.talon.log) && !/by hand/.test(r.talon.log), 'an aarakocra that dived 30 ft: its Talon deals 1d6 more, of the Talon\'s own type', [r.talon.lost, r.talon.log.slice(0, 300)]);
  ok(r.talonNear.lost === 10 && !/run-up|by hand/.test(r.talonNear.log), 'after 25 ft: the Talon alone', [r.talonNear.lost, r.talonNear.log.slice(0, 300)]);
  ok(r.jav.lost === 26, 'a Javelin in the hand is a melee weapon attack: the dive counts', [r.jav.lost, r.jav.log.slice(0, 300)]);
  ok(r.thrown.lost === 14 && r.thrownDist === 30 && !/run-up/.test(r.thrown.log), 'a thrown Javelin is not: no extra dice', [r.thrown.lost, r.thrownDist, r.thrown.log.slice(0, 400)]);

  // ---------- 3. Pounce ----------
  r = await ev(async () => {
    const out = {}, bram = P.members.find(m => m.id === TT.bram), at = (e, n) => e.attacks.find(a => a.name === n);
    const after = async e => { const m0 = TT.mark(); TT.dice(0.99); try { out.did = Monsters.autoAfter(e, [bram], TT.bram); await settled(); } finally { TT.dice(null); } return TT.log(m0); };
    TT.saves(true);
    try {
      let e = TT.setup('Crag Cat', 20); out.cat = await TT.hit(e, 'Claw'); out.catProne = isOn(S.conditions.prone);
      out.catMay = !Monsters.attackWhy(e, at(e, 'Bite')) && !!Monsters.attackWhy(e, at(e, 'Claw'));      // its one attack is made: only the Bite, as a Bonus Action
      out.catBonus = await after(e); out.catDid = out.did; out.catSpent = Monsters.attackWhy(e, at(e, 'Bite')) || '';
      e = TT.setup('Crag Cat', 0); out.catNear = await TT.hit(e, 'Claw'); out.catNearProne = isOn(S.conditions.prone); out.catNearMay = !Monsters.attackWhy(e, at(e, 'Bite'));
      TT.saves(false); e = TT.setup('Crag Cat', 20); out.catOk = await TT.hit(e, 'Claw'); out.catOkProne = isOn(S.conditions.prone); out.catOkMay = !Monsters.attackWhy(e, at(e, 'Bite')); TT.saves(true);
      // a Kamadan: its Claw (ran 20 ft), then its second attack of the turn, then a Bite and a Snakes as its Bonus Action
      e = TT.setup('Kamadan', 20); out.kam = await TT.hit(e, 'Claw'); out.kamProne = isOn(S.conditions.prone); await TT.hit(e, 'Bite');
      out.kamBonus = await after(e); out.kamSpent = [Monsters.attackWhy(e, at(e, 'Bite')) || '', Monsters.attackWhy(e, at(e, 'Snakes')) || ''];
      // by hand: the two in either order, and no third
      e = TT.setup('Kamadan', 20); await TT.hit(e, 'Claw'); await TT.hit(e, 'Bite');
      out.hand = [!Monsters.attackWhy(e, at(e, 'Snakes')), (await TT.hit(e, 'Snakes')).lost > 0, !Monsters.attackWhy(e, at(e, 'Snakes')), !Monsters.attackWhy(e, at(e, 'Claw')), !Monsters.attackWhy(e, at(e, 'Bite')), (await TT.hit(e, 'Bite')).lost > 0, !Monsters.attackWhy(e, at(e, 'Bite'))];
    } finally { TT.saves(null); }
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.catProne && /Strength/i.test(r.cat.log) && r.catMay && !/by hand/.test(r.cat.log), 'a Crag Cat that ran 20 ft and hit with its Claw: a failed DC 13 Strength save, Prone, and it may Bite as a Bonus Action', r.cat.log.slice(0, 600));
  ok(r.catDid && /one more Bite attack as a Bonus Action/.test(r.catBonus) && /Crag Cat: Bite/.test(r.catBonus) && r.catSpent, 'the computer makes that Bite, once', [r.catBonus.slice(0, 300), r.catSpent]);
  ok(!r.catNearProne && !r.catNearMay && !/Strength Sav|STR save/i.test(r.catNear.log), 'no run-up: no save, no Bonus Action attack', r.catNear.log.slice(0, 400));
  ok(!r.catOkProne && !r.catOkMay, 'a made save: not Prone, no Bonus Action attack', r.catOk.log.slice(0, 400));
  ok(r.kamProne && /a Bite and a Snakes attack/.test(r.kam.log) && !/by hand/.test(r.kam.log), 'a Kamadan that knocked the hero Prone may make a Bite and a Snakes attack', r.kam.log.slice(0, 600));
  ok(/Kamadan: Bite/.test(r.kamBonus) && /Kamadan: Snakes/.test(r.kamBonus) && (r.kamBonus.match(/pounces on/g) || []).length === 1 && r.kamSpent[0] && r.kamSpent[1], 'the computer makes both as its one Bonus Action', [r.kamBonus.slice(0, 500), r.kamSpent]);
  ok(r.hand.join() === 'true,true,false,false,true,true,false', 'by hand: the Snakes and the Bite once each, in either order, and nothing after', r.hand);

  // ---------- 4. Hit or Miss ----------
  r = await ev(async () => {
    const out = {}; TT.saves(true);
    try {
      out.miss = await TT.hit(TT.setup('Scion of Skoraeus', 0), 'Crystal Club', 0); out.missBlind = isOn(S.conditions.blinded);        // a 1: a miss; the save's 4d8 all ones
      out.hit = await TT.hit(TT.setup('Scion of Skoraeus', 0), 'Crystal Club'); out.hitBlind = isOn(S.conditions.blinded);             // 8d12+9 = 105, the save's 4d8 = 32
      TT.saves(false); out.saved = await TT.hit(TT.setup('Scion of Skoraeus', 0), 'Crystal Club', 0); out.savedBlind = isOn(S.conditions.blinded); TT.saves(true);
      out.forge = await TT.hit(TT.setup('Fire Giant Forgecaller', 0), 'Forge Hammer', 0);
      out.spear = await TT.hit(TT.setup('Ice Devil', 0), 'Ice Spear', 0);
      out.plain = await TT.hit(TT.setup('Cow', 20), 'Gore', 0);
    } finally { TT.saves(null); }
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(/MISS/.test(r.miss.log) && r.miss.lost === 4 && r.missBlind && /Failed save: .*radiant/i.test(r.miss.log), "a Scion of Skoraeus's Crystal Club that misses still flares: a failed save deals 4d8 Radiant and Blinds", [r.miss.lost, r.miss.log.slice(0, 500)]);
  ok(r.hit.lost === 137 && r.hitBlind, 'on a hit: the club and the flare', [r.hit.lost, r.hit.log.slice(0, 400)]);
  ok(r.saved.lost === 0 && !r.savedBlind && /Constitution/i.test(r.saved.log), 'a made save on a miss: nothing', r.saved.log.slice(0, 400));
  ok(/MISS/.test(r.forge.log) && /by hand:\s*Hit or Miss: it can cause the hammer to emit a burst of heat/.test(r.forge.log), "a Forgecaller's hammer that misses: its burst of heat is noted (by hand, it needs metal objects)", r.forge.log.slice(0, 400));
  ok(/MISS/.test(r.spear.log) && r.spear.log.trim().split('\n').length <= 2 && !/by hand/.test(r.spear.log), "an Ice Devil's spear that only flies back says nothing on a miss", r.spear.log);
  ok(/MISS/.test(r.plain.log) && r.plain.lost === 0 && !/run-up|by hand/.test(r.plain.log), 'a miss with no "Hit or Miss": nothing, run-up or not', r.plain.log);

  // ---------- 5. a save the ally makes ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat(); S.enemies = []; S.targetId = null;
    TT.sheet('Dragonborn'); await TT.run(() => syncFeatures()); saveNow();
    const card = () => S.trackers.find(t => t.name === 'Breath Weapon'), f = FX.profile().list.find(x => x.name === 'Breath Weapon'); out.card = !!card() && !!(f && f.def && f.def.use && f.def.use.save);
    if (!out.card) return out;
    f.def.use.ally = true;       // as a pack's feature that has an ally make a save
    try { const m0 = TT.mark(); await TT.run(async () => { useFeature(card().id); await settled(); }); out.log = TT.log(m0); out.used = card().used; } finally { delete f.def.use.ally; }
    return out;
  });
  ok(r.card, 'the Dragonborn has its Breath Weapon', r);
  ok(r.used === 1 && /makes a DEX save, DC 13 \(roll it by hand\)/.test(r.log || '') && !/no target/.test(r.log || ''), 'a feature whose save an ally makes: used, the save and its DC are given, no "no target"', [r.used, r.log]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
