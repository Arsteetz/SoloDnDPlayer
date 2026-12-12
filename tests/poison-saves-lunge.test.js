// A hit whose poison is a save for half (six 2014 pack attacks), and "move, then a named attack" actions (js/monsters.js M.lunge).
// Run: node tests/poison-saves-lunge.test.js [folder of another copy of the app]
//   1. Purple Wormling, Bag of Nails, Giant Zombie Constrictor Snake, Orthon, Drow Arachnomancer: the DC, full on a failure, half on a success
//   2. a Jaculi's Spring (an Action): the move, Advantage after 10 ft, the extra 2d6, its cost, the button, Auto
//   3. a Maelephant Nomad's Reckless Charge (a Bonus Action): the 20 ft run it needs, 4d6 Force and Prone, its Multiattack still to come, Auto
//   5. on the grid map: the spring follows the map (its Speed is not spent), and a wall with no way round stops it
//   4. allies: a pounce's two Bonus Action attacks (a Kamadan), the Allosaurus's free Bite, "or 2d8 + 2 if it moved 20+ feet" (a Giant Seahorse, a Goat)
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
  if (missing.length) { console.log(`SKIP: the private packs ${missing.join(', ')} are not installed`); await b.close(); process.exit(0); }

  // ---------- 1. the poison is a save for half ----------
  let r = await ev(async () => {
    const out = {};
    const both = async (name, atk) => { TT.saves(true); const fail = await TT.hit(TT.setup(name, 5), atk); const cf = Object.keys(S.conditions).filter(k => isOn(S.conditions[k])).join(); TT.saves(false); const pass = await TT.hit(TT.setup(name, 5), atk); const cp = Object.keys(S.conditions).filter(k => isOn(S.conditions[k])).join(); return { fail, pass, cf, cp }; };
    try {
      out.worm = await both('Purple Wormling', 'Tail Stinger');                   // 2d4+3 = 11, 3d6 = 18 / 9
      out.sword = await both('Bag of Nails', 'Shortsword');                       // 2d6+3 = 15, 7d6 = 42 / 21
      out.snake = await both('Giant Zombie Constrictor Snake', 'Bite');           // 6d8+4 = 52, 5d6 = 30 / 15
      out.orthon = await both('Orthon', 'Infernal Dagger');                       // 4d4+6 = 22, 4d10 = 40 / 20
      out.drow = await both('Drow Arachnomancer', 'Bite');                        // 4d8+3 = 35, 7d8 = 56 / 28
      const e = TT.setup('Bag of Nails', 60); TT.saves(true); out.bow = await TT.hit(e, 'Longbow');     // 2d8+3 = 19, 7d6 = 42
      out.versions = ['aitfr', 'mpmm', 'skt-content', 'toa'].map(id => SRDEngine.content.packs().find(x => x.id === id).version).join();
    } finally { TT.saves(null); }
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  const sv = (x, dc, base, full) => x.fail.lost === base + full && new RegExp(`Constitution Save[^\\n]*DC ${dc}`).test(x.fail.log) && new RegExp(`Failed save: [^\\n]*poison = ${full}`).test(x.fail.log) && x.pass.lost === base + full / 2 && /Made save, half/.test(x.pass.log);
  ok(sv(r.worm, 13, 11, 18), "a Purple Wormling's Tail Stinger: DC 13 Constitution, 3d6 Poison, half on a success", [r.worm.fail.lost, r.worm.pass.lost, r.worm.fail.log.slice(0, 400)]);
  ok(sv(r.sword, 15, 15, 42), "Bag of Nails' Shortsword: DC 15, 7d6", [r.sword.fail.lost, r.sword.pass.lost, r.sword.fail.log.slice(0, 300)]);
  ok(r.bow.lost === 19 + 42 && /DC 15/.test(r.bow.log), 'and its Longbow, from 60 ft', [r.bow.lost, r.bow.log.slice(0, 300)]);
  ok(sv(r.snake, 15, 52, 30), "a Giant Zombie Constrictor Snake's Bite: DC 15, 5d6", [r.snake.fail.lost, r.snake.pass.lost, r.snake.fail.log.slice(0, 300)]);
  ok(sv(r.orthon, 17, 22, 40) && /poisoned/.test(r.orthon.cf) && !/poisoned/.test(r.orthon.cp), "an Orthon's Infernal Dagger: DC 17, 4d10, and Poisoned on a failure only", [r.orthon.fail.lost, r.orthon.pass.lost, r.orthon.cf, r.orthon.cp, r.orthon.fail.log.slice(0, 500)]);
  ok(sv(r.drow, 15, 35, 56) && !/paralyzed/.test(r.drow.cf) && /drops to 0 HP from this poison/.test(r.drow.fail.log), "a Drow Arachnomancer's Bite: DC 15, 7d8; the 0 HP rule is a note, nobody is Paralyzed by the hit alone", [r.drow.fail.lost, r.drow.pass.lost, r.drow.cf, r.drow.fail.log.slice(0, 600)]);
  ok(r.versions.split(',').every((v, i) => +v >= [3, 5, 4, 5][i]), 'the four packs carry a new version (or a later one)', r.versions);
  const left = require('fs').readdirSync(path.join(ROOT, 'modules/private')).filter(d => /"onHit":"On a failure, half on a success/.test((() => { try { return require('fs').readFileSync(path.join(ROOT, 'modules/private', d, 'pack.js'), 'utf8'); } catch (x) { return ''; } })()));
  ok(left.join() === 'ek,wdmm', 'only the two attacks whose DC could not be checked (Skull Flier, Bore Worm) keep the old wording', left);

  // ---------- 2. Spring ----------
  r = await ev(async () => {
    const out = {};
    let e = TT.setup('Jaculi', 30); out.names = Monsters.lungeList(e, TT.bram).map(x => x.name).join();
    Battle.render(); await settled(); out.button = TT.btn(/Spring/);
    out.far = await TT.lunge(e, 0);                                               // 25 ft: Advantage; 4d6+2 = 26, +4d6 = 24
    out.biteAfter = Monsters.attackWhy(e, e.attacks[0]); out.again = Monsters.lungeWhy(e.id, 0, TT.bram);
    e = TT.setup('Jaculi', 5); Battle.render(); await settled(); { const m0 = TT.mark(), hp = +$('charHP').value; TT.dice(0.99); try { document.querySelector('.bt-eatk button.bt-abil').click(); await settled(); } finally { TT.dice(null); } out.near = { used: true, log: TT.log(m0), lost: hp - +$('charHP').value }; }      // its card's button
    e = TT.setup('Jaculi', 60); out.tooFar = await TT.lunge(e, 0);
    e = TT.setup('Jaculi', 30); await TT.hit(e, 'Bite'); out.afterBite = Monsters.lungeWhy(e.id, 0, TT.bram);
    e = TT.setup('Jaculi', 30); out.auto = await TT.auto(e); out.autoDist = e.dist;
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.names === 'Spring' && /Spring · \+4 · \+2d6 piercing/.test(r.button) && r.button.split(' | ').length === 2 && !/blocked/.test(r.button), 'a Jaculi has a Spring button on its card and in the bar', [r.names, r.button]);
  ok(r.far.used && r.far.dist === 5 && r.far.lost === 50 && /springs 25 ft at Bram/.test(r.far.log) && /Advantage: [^\n]*Spring \(25 ft\)/.test(r.far.log) && /Jaculi: Bite/.test(r.far.log) && r.far.n === 1, 'from 30 ft it springs 25 ft, bites with Advantage and deals the extra 2d6', [r.far.lost, r.far.dist, r.far.n, r.far.log.slice(0, 600)]);
  ok(/Spring as its action/.test(r.biteAfter || '') && !!r.again, 'that was its action: no Bite and no second Spring this turn', [r.biteAfter, r.again]);
  ok(r.near.used && r.near.lost === 50 && !/Advantage/.test(r.near.log) && /springs 0 ft/.test(r.near.log), 'already in reach: no Advantage (under 10 ft), the extra dice all the same', [r.near.lost, r.near.log.slice(0, 400)]);
  ok(!r.tooFar.used && r.tooFar.lost === 0 && r.tooFar.dist === 60 && /can't use Spring: it would have to cover 55 ft to reach Bram, and it springs 30 ft at most/.test(r.tooFar.log), '60 ft away: refused, nothing spent', r.tooFar.log);
  ok(/already attacked/.test(r.afterBite || ''), 'after its Bite the Spring is spent too', r.afterBite);
  ok(/Jaculi: Spring/.test(r.auto) && (r.auto.match(/Jaculi: Bite/g) || []).length === 1 && r.autoDist === 5, 'Auto uses Spring in place of its plain Bite', r.auto.slice(0, 500));

  // ---------- 3. Reckless Charge ----------
  r = await ev(async () => {
    const out = {};
    let e = TT.setup('Maelephant Nomad', 30); e.uses = { 'Noxious Breath': 'spent' };
    Battle.render(); await settled(); out.button = TT.btn(/Reckless/);
    out.run = await TT.lunge(e, 0);                                               // 25 ft; 4d10+6 = 46, +8d6 = 48
    out.clawAfter = Monsters.attackWhy(e, e.attacks.find(a => a.name === 'Claw')); out.again = Monsters.lungeWhy(e.id, 0, TT.bram);
    const c1 = await TT.hit(e, 'Claw'), c2 = await TT.hit(e, 'Claw'); out.multi = [c1.lost, c2.lost]; out.third = Monsters.attackWhy(e, e.attacks.find(a => a.name === 'Claw'));
    e = TT.setup('Maelephant Nomad', 15); out.near = await TT.lunge(e, 0);
    e = TT.setup('Maelephant Nomad', 30); await TT.hit(e, 'Claw'); await TT.hit(e, 'Claw'); out.late = await TT.lunge(e, 0);      // it walked in: 0 ft left to charge
    e = TT.setup('Maelephant Nomad', 30); e.uses = { 'Noxious Breath': 'spent' }; out.auto = await TT.auto(e);
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(/Reckless Charge · \+11 · \+4d6 force · Bonus/.test(r.button) && r.button.split(' | ').length === 2 && !/blocked/.test(r.button), 'a Maelephant Nomad has a Reckless Charge button (Bonus Action) on its card and in the bar', r.button);
  ok(r.run.used && r.run.dist === 5 && r.run.lost === 94 && r.run.prone && /moves 25 ft at Bram/.test(r.run.log) && /force/.test(r.run.log), 'from 30 ft: it moves 25 ft, its Claw deals 4d6 Force more and knocks the hero Prone', [r.run.lost, r.run.prone, r.run.log.slice(0, 600)]);
  ok(!r.clawAfter && /Bonus Action/.test(r.again || '') && r.multi.join() === '46,46' && !!r.third, 'it was its Bonus Action: its two Multiattack attacks follow, and no more', [r.clawAfter, r.again, r.multi, r.third]);
  ok(!r.near.used && /needs a 20 ft run/.test(r.near.log) && r.near.dist === 15, '15 ft away: no 20 ft run, so no Reckless Charge', r.near.log);
  ok(!r.late.used && /needs a 20 ft run/.test(r.late.log), 'next to the hero after its attacks: none either', r.late.log);
  const seq = (r.auto.match(/Maelephant Nomad: (Reckless Charge|Claw|Trunk)/g) || []).map(x => x.slice(18)).join();
  ok(/^Reckless Charge,Claw,(Claw|Trunk),(Claw|Trunk)$/.test(seq), 'Auto, 30 ft away: Reckless Charge first, then its Multiattack', [seq, r.auto.slice(0, 400)]);

  // ---------- 4. allies ----------
  r = await ev(async () => {
    const out = {};
    TT.foeSaves(true);
    try {
      out.horse = await TT.recruit('giant-seahorse', 'Finn');
      let e = TT.fight('giant-seahorse', 'Goblin Warrior', 20); out.hRun = await TT.swing(e, 'Ram');      // crit: 4d8+2 = 34
      Battle.turn().action = false; Battle.turn().attacks = 0; out.hAgain = await TT.swing(e, 'Ram');    // the same turn, no new run-up: 4d6+2 = 26
      e = TT.fight('giant-seahorse', 'Goblin Warrior', 15); out.hNear = await TT.swing(e, 'Ram');
      out.goat = TT.shape('goat');
      e = TT.fight('goat', 'Goblin Warrior', 20); out.gRun = await TT.swing(e, 'Ram');                    // crit: 2d4 = 8
      e = TT.fight('goat', 'Goblin Warrior', 0); out.gNear = await TT.swing(e, 'Ram');                    // 1
      WildShape.leave('test'); out.allo = TT.shape('allosaurus');
      e = TT.fight('allosaurus', 'Goblin Warrior', 30); out.aClaws = await TT.swing(e, 'Claws'); out.aBite = await TT.pounce(e);
      e = TT.fight('allosaurus', 'Goblin Warrior', 20); out.aNear = await TT.swing(e, 'Claws');
      WildShape.leave('test'); out.kam = TT.shape('kamadan');
      e = TT.fight('kamadan', 'Goblin Warrior', 20); out.kClaw = await TT.swing(e, 'Claw'); out.kBonus = await TT.pounce(e);
      TT.foeSaves(true); e = TT.fight('kamadan', 'Goblin Warrior', 0); out.kFail = await TT.swing(e, 'Snakes');      // crit: 2d6+3 = 15, 6d6 = 36
      TT.foeSaves(false); e = TT.fight('kamadan', 'Goblin Warrior', 0); out.kPass = await TT.swing(e, 'Snakes'); TT.foeSaves(true);      // 15 + 18
      // an old save's turn: one name only
      e = TT.fight('kamadan', 'Goblin Warrior', 20); e.conditions.prone = { source: P.activeId }; Battle.turn().pounce = { id: e.id, name: 'Bite' }; out.old = TT.pb();
    } finally { TT.foeSaves(null); }
    endCombat(); switchMember(TT.bram, true); WildShape.leave('test'); return out;
  });
  ok(r.horse && r.hRun.lost === 34 && /2d8[^\n]*20 ft run-up: rolled/.test(r.hRun.log) && !/in some cases/.test(r.hRun.log), "a Giant Seahorse sidekick's Ram after 20 ft rolls 2d8 + 2 in place of 2d6 + 2", [r.hRun.lost, r.hRun.log.slice(0, 500)]);
  ok(r.hAgain.lost === 26 && r.hNear.lost === 26 && !/rolled/.test(r.hNear.log) && !/in some cases/.test(r.hNear.log), 'a second Ram that turn, or one after 15 ft: the plain 2d6 + 2', [r.hAgain.lost, r.hNear.lost, r.hNear.log.slice(0, 400)]);
  ok(r.goat && r.gRun.lost === 8 && r.gNear.lost === 1, "a Goat form's Ram: 1d4 after 20 ft, 1 without the run-up", [r.gRun.lost, r.gNear.lost, r.gNear.log.slice(0, 400)]);
  ok(r.allo && r.aClaws.prone && r.aClaws.button === 'Pounce: Bite [free]', "an Allosaurus form's Claws after 30 ft: the foe is Prone and a Bite is offered at no cost", [r.aClaws.button, r.aClaws.log.slice(0, 500)]);
  ok(/one more Bite attack against the Prone Goblin Warrior\./.test(r.aBite.log) && r.aBite.lost === 44 && !r.aBite.bonus && r.aBite.after === '', 'that Bite is made once and leaves its Bonus Action alone', [r.aBite.lost, r.aBite.bonus, r.aBite.after, r.aBite.log.slice(0, 400)]);
  ok(!r.aNear.prone && r.aNear.button === '', 'after 20 ft only: no Prone, no Bite', r.aNear.log.slice(0, 300));
  ok(r.kam && r.kClaw.prone && r.kClaw.button === 'Pounce: Bite and Snakes [bonus]', "a Kamadan form's Claw after 20 ft: a Bite and a Snakes are offered as one Bonus Action", [r.kClaw.button, r.kClaw.log.slice(0, 500)]);
  ok(/a Bite and a Snakes attack against the Prone Goblin Warrior as a Bonus Action/.test(r.kBonus.log) && /Bite → Goblin Warrior/.test(r.kBonus.log) && /Snakes → Goblin Warrior/.test(r.kBonus.log) && r.kBonus.after === '', 'both are made, once', [r.kBonus.lost, r.kBonus.log.slice(0, 700)]);
  ok(r.kFail.lost === 51 && /CON save[^\n]*DC 12/.test(r.kFail.log) && r.kPass.lost === 33 && /save made/.test(r.kPass.log), "an ally's Snakes: the foe rolls the DC 12 Constitution save, 6d6 Poison on a failure and half on a success", [r.kFail.lost, r.kPass.lost, r.kFail.log.slice(0, 600)]);
  ok(!/Ram: , or/.test(r.gNear.log), "the Goat's row says the run-up's dice once", r.gNear.log.slice(0, 400));
  ok(r.old === 'Pounce: Bite [bonus]', "a turn saved before this (one attack's name) still offers it", r.old);

  // ---------- 5. on the grid map ----------
  r = await ev(async () => {
    const out = {};
    const e = TT.setup('Jaculi', 30); if (!BattleMap.active()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(), put = (x, y) => { st.tokens[String(TT.bram)] = { x: 2, y: 5 }; st.tokens['e:' + e.id] = { x, y }; BattleMap.update(); };
    put(8, 5); out.feet0 = BattleMap.feet(e, TT.bram); out.why0 = Monsters.lungeWhy(e.id, 0, TT.bram);
    out.go = await TT.lunge(e, 0); out.feet1 = BattleMap.feet(e, TT.bram); out.moved = (e._mv || {}).moved || 0;
    // a wall right across the map between them: no way there
    const e2 = TT.setup('Jaculi', 30); st.tokens[String(TT.bram)] = { x: 2, y: 5 }; st.tokens['e:' + e2.id] = { x: 8, y: 5 }; for (let y = 0; y < 60; y++) Terrain.setEdge(5, y, 'v', true); BattleMap.update();
    out.wall = Monsters.lungeWhy(e2.id, 0, TT.bram); out.blocked = await TT.lunge(e2, 0);
    for (let y = 0; y < 60; y++) Terrain.setEdge(5, y, 'v', false); BattleMap.toggle(); endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.feet0 > 5 && !r.why0 && r.go.used && r.feet1 <= 5 && new RegExp(`springs ${r.feet0 - 5} ft at Bram`).test(r.go.log) && /Advantage: [^\n]*Spring/.test(r.go.log) && r.go.lost === 50 && r.moved === 0, 'on the grid map it springs along the map into reach, with Advantage, and none of its Speed is spent', [r.feet0, r.why0, r.go.used, r.go.lost, r.feet1, r.moved, r.go.log.slice(0, 400)]);
  ok(/no way to Bram|would have to cover \d+ ft/.test(r.wall || '') && !r.blocked.used && r.blocked.lost === 0, 'a wall with no way round: refused', [r.wall, r.blocked.log]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
