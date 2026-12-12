// Monster abilities in the Battle view (js/monsters.js): gap analysis must-have 4.
//   node tests/monster-abilities.test.js [path to SoloPlay]
//   1. the save abilities of the stat blocks are read from their text (damage, conditions, how long, Recharge, N/Day)
//   2. a breath weapon rolled by the DM: the save, full or half damage, spent, the Recharge roll at the start of its turn
//   3. Evasion and Resistance apply
//   4. two heroes: the DM ticks who is in the area; range is checked and the monster walks into it
//   5. what a hit does besides damage: a save against paralysis, Prone, a charge, a grapple with its escape DC
//   6. how long conditions last: next turn, the monster's next turn, a save each turn, a second failure, the end of the fight
//   7. Auto monsters (the sheet's and DM Mode's) use a ready breath weapon and what their Multiattack names
//   9. Legendary Actions and Legendary Resistance   10. traits
//  11. monster spellcasting: spells with a save or a spell attack, At Will and N/Day, Auto turns, Legendary Actions that cast
//   8. a monster without any of this behaves as before
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    window.TT = {}; TT.drawn = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // Battle.render() draws on an animation frame: wait for it
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] });
    TT.make = async (name, cls, lvl) => {
      if (S.combat.active) endCombat();
      S.enemies = []; applyCharData(TT.hero(name, cls, lvl));
      const t = TT.answer();
      await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 30000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = []; S.effects = []; S.spells = [];
    };
    TT.foe = (name, o) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; Object.assign(e, o || {}); return e; };
    TT.rnd0 = Math.random;
    TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };       // 0.999: every die rolls its highest, 0.001: every die rolls a 1
    TT.seq = (list, rest = 0.999) => { let k = 0; Math.random = () => (k < list.length ? (list[k++] - 0.5) / 20 : rest); };   // the next d20s, then `rest`
    TT.turnTo = id => { clearTimeout(autoTimer); for (let i = 0; i < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); i++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.hp = () => parseInt($('charHP').value);
    TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.mark = () => $('log').children.length;
    TT.conds = () => Object.keys(S.conditions).sort().join(',');
    // a fight against the named monsters at a distance, the DM rolling for them; lands on the first monster's turn
    TT.fight = (names, dist = 5, o = {}) => {
      if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; $('charHP').value = $('charMaxHP').value; $('charTempHP').value = 0;
      P.autoMonsters = false; if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      const es = names.map((n, i) => TT.foe(n, Object.assign({ fearless: true }, o)));
      TT.rig(null); startCombat(); es.forEach(e => { e.dist = dist; }); clearTimeout(autoTimer);
      TT.turnTo(es[0].id);
      return es;
    };
  });
  const make = (name, cls, lvl, race) => ev(async (name, cls, lvl, race) => { await TT.make(name, cls, lvl); if (race) { $('charRace').value = race; } saveData(); return $('charClass').value; }, name, cls, lvl, race || '');

  // ---------- 1. reading the stat blocks ----------
  let r = await ev(() => {
    const plan = (slug, name) => Monsters.abilities({ monster: slug }).find(a => a.name === name);
    const fb = plan('young-red-dragon', 'Fire Breath'), bg = plan('basilisk', 'Petrifying Gaze'), sb = plan('brass-dragon-wyrmling', 'Sleep Breath'), ct = plan('chuul', 'Paralyzing Tentacles'), sh = plan('sea-hag', 'Death Glare'), lr = plan('lion', 'Roar'), cs = plan('giant-constrictor-snake', 'Constrict');
    let n = 0, auto = 0, rech = 0; Object.keys(SRDEngine.MONSTERS).forEach(k => Monsters.abilities({ monster: k }).forEach(a => { n++; if (a.auto) auto++; if (a.recharge) rech++; }));
    return { n, auto, rech, fb: [fb.abil, fb.dc, fb.half, fb.recharge, fb.area, fb.range, fb.fail.eff.damage[0].dice, fb.fail.eff.damage[0].type], bg: [bg.fail.eff.conds[0].name, bg.fail.repeat, bg.fail.second.eff.conds[0].name],
      sb: [sb.fail.eff.conds[0].name, sb.fail.repeat, sb.fail.second.eff.conds[0].name, sb.fail.second.eff.conds[0].until.turns], ct: [ct.needs.by[0], ct.fail.eff.conds.map(c => c.name + (c.link ? '<' + c.link : '')).join(','), ct.fail.repeat],
      sh: [sh.fail.eff.hp.max, sh.fail.eff.hp.then, sh.needs.any[0]], lr: [lr.area, lr.range, lr.fail.eff.conds[0].until.when, lr.fail.eff.conds[0].until.of], cs: [cs.fail.eff.escapeDC, cs.fail.eff.conds[0].name],
      none: Monsters.abilities({ monster: 'goblin-warrior' }).length, custom: Monsters.abilities({ name: 'Bandit' }).length };
  });
  ok(r.n >= 140 && r.auto >= 125 && r.rech >= 60, 'the save abilities of the SRD stat blocks are read (most of them fully)', r);
  ok(JSON.stringify(r.fb) === JSON.stringify(['dex', 17, true, 5, true, 30, '16d6', 'fire']), "Fire Breath: DEX 17, half on a success, Recharge 5-6, a 30-foot cone, 16d6 fire", r.fb);
  ok(r.bg.join() === 'restrained,next,petrified', 'Petrifying Gaze: Restrained, a second failure Petrifies', r.bg);
  ok(r.sb.join() === 'incapacitated,next,unconscious,10', 'Sleep Breath: Incapacitated, then Unconscious for a minute', r.sb);
  ok(r.ct.join('|') === 'grappled|poisoned,paralyzed<poisoned|each', 'Paralyzing Tentacles: needs its grapple, Poisoned with Paralyzed, a save each turn', r.ct);
  ok(r.sh.join() === '20,zero,frightened' && r.lr.join() === 'false,15,start,source' && r.cs.join() === '14,grappled', 'Death Glare, Roar and Constrict are read', [r.sh, r.lr, r.cs]);
  ok(r.none === 0 && r.custom === 0, 'a monster without save abilities, or one typed in by hand, has none');

  // ---------- 2. a breath weapon rolled by the DM ----------
  await make('Fig', 'Fighter', 5);
  r = await ev(async () => {
    const [e] = TT.fight(['Young Red Dragon'], 30);
    // Battle.render() draws on the next animation frame; the first draw of a new fight can take longer than 60 ms,
    // so wait for the dragon's card to be on the page (up to 3 s) instead of a fixed 60 ms.
    Battle.render(); for (let k = 0; k < 150 && !document.querySelector(`[data-enemy="${e.id}"]`); k++) await settled(); await settled();
    const btn = () => [...document.querySelectorAll(`[data-enemy="${e.id}"] .bt-abil`)].map(x => x.textContent.trim() + (x.classList.contains('blocked') ? ' [blocked]' : '')).join(' / ');
    const line = () => (document.querySelector(`[data-enemy="${e.id}"] .bt-abil-line`) || {}).textContent;
    const b0 = btn(), l0 = line();
    TT.rig(0.001); const m0 = TT.mark(); Monsters.click(e.id, 0, P.activeId); const hp1 = TT.hp(), log1 = TT.log(m0);
    Battle.render(); await TT.drawn(); await settled(); const b1 = btn(), l1 = line(), spent = e.uses['Fire Breath'];
    const m1 = TT.mark(); Monsters.click(e.id, 0, P.activeId); const hp2 = TT.hp(), log2 = TT.log(m1);       // spent: refused
    TT.turnTo(P.activeId); const m2 = TT.mark(); TT.turnTo(e.id); const log3 = TT.log(m2), still = e.uses['Fire Breath'];   // d6 = 1: no recharge
    TT.turnTo(P.activeId); TT.rig(0.999); const m3 = TT.mark(); TT.turnTo(e.id); const log4 = TT.log(m3), back = e.uses['Fire Breath'];   // d6 = 6
    $('charHP').value = 400; const m4 = TT.mark(); Monsters.click(e.id, 0, P.activeId); const hp3 = TT.hp(), log5 = TT.log(m4);  // save 20: half of 96
    Monsters.reset(e.id, 0); const ready = !e.uses['Fire Breath'];
    const saved = JSON.parse(JSON.stringify(gatherCharData({ log: false }))).enemies;
    TT.rig(null);
    return { b0, l0, hp1, log1, b1, l1, spent, hp2, log2, log3, still, log4, back, hp3, log5, ready, kept: !!saved && saved.length === 1 };
  });
  ok(/Fire Breath · DEX 17 · ↻ 5-6/.test(r.b0) && !/blocked/.test(r.b0) && /● Fire Breath/.test(r.l0), 'the dragon\'s card has a Fire Breath button and shows it ready', [r.b0, r.l0]);
  ok(r.hp1 === 384 && /Dexterity save DC 17/.test(r.log1) && /Dexterity Save \(Fire Breath\)/.test(r.log1) && /FAIL/.test(r.log1), 'a failed save takes the full 16d6 (all ones: 16)', [r.hp1, r.log1]);
  ok(r.spent === 'spent' && /blocked/.test(r.b1) && /○ Fire Breath/.test(r.l1), 'used, it is spent: the button is blocked and the card says so', [r.b1, r.l1]);
  ok(r.hp2 === 384 && /hasn't recharged/.test(r.log2), 'a spent breath weapon can\'t be used again', r.log2);
  ok(/doesn't recharge \(rolled 1, needs 5\+\)/.test(r.log3) && r.still === 'spent', 'start of its turn: a 1 on the d6 doesn\'t recharge it', r.log3);
  ok(/recharges \(rolled 6/.test(r.log4) && r.back === undefined, 'a 6 recharges it', r.log4);
  ok(r.hp3 === 400 - 48 && /success/.test(r.log5) && /half on a success/.test(r.log5), 'a successful save takes half (96 becomes 48)', [r.hp3, r.log5]);
  ok(r.ready, 'the ↻ button readies it by hand');

  // ---------- 3. Evasion, Resistance ----------
  await make('Rog', 'Rogue', 7);
  r = await ev(() => {
    const [e] = TT.fight(['Young Red Dragon'], 30);
    TT.rig(0.001); const m0 = TT.mark(); Monsters.use(e.id, 'Fire Breath', [P.activeId]); const hpFail = TT.hp(), l1 = TT.log(m0);
    delete e.uses['Fire Breath']; delete e._atk; $('charHP').value = 400; TT.rig(0.999); Monsters.use(e.id, 'Fire Breath', [P.activeId]); const hpOk = TT.hp();
    TT.rig(null); return { hpFail, hpOk, l1 };
  });
  ok(r.hpFail === 400 - 8 && r.hpOk === 400 && /Evasion: half damage/.test(r.l1), 'Evasion: half on a failure (16 becomes 8), nothing on a success', r);
  await make('Dwa', 'Fighter', 5);
  r = await ev(() => {
    const [e] = TT.fight(['Green Dragon Wyrmling'], 15);
    TT.rig(0.001); const m0 = TT.mark(); Monsters.use(e.id, 'Poison Breath', [P.activeId]); TT.rig(null);
    return { hp: TT.hp(), log: TT.log(m0), race: $('charRace').value };
  });
  ok(r.hp === 400 - 3 && /Resistance to poison/.test(r.log), 'a Dwarf\'s Resistance halves Poison Breath (6 becomes 3)', r);

  // ---------- 4. who is in the area, and range ----------
  r = await ev(async () => {
    if (S.combat.active) endCombat(); S.enemies = [];
    addAlly(); applyCharData(Object.assign(TT.hero('Second', 'Fighter', 5), {}), { keepShared: true }); saveNow();
    const ids = P.members.map(m => m.id); switchMember(ids[0]);
    const [e] = TT.fight(['Young Red Dragon'], 30);
    TT.rig(0.001);
    Monsters.click(e.id, 0, ids[0]); const pk = Monsters.picking ? Monsters.picking.ids.slice() : null;
    Battle.render(); for (let k = 0; k < 150 && !document.querySelector('.bt-abil-pick'); k++) await settled();   // the draw comes on an animation frame: wait for it (up to 3 s), not a fixed 60 ms
    const row = (document.querySelector('.bt-abil-pick') || {}).textContent || '';
    Monsters.firePick(); const hps = P.members.map(m => memberHP(m).hp), spent = e.uses['Fire Breath'];
    // one ticked off
    delete e.uses['Fire Breath']; delete e._atk; Monsters.click(e.id, 0, ids[0]); Monsters.togglePick(ids[1]); const pk2 = Monsters.picking.ids.slice(); Monsters.firePick();
    const hps2 = P.members.map(m => memberHP(m).hp);
    // too far to get there (150 ft, Fly Speed 80, a 30-ft cone): nobody can be ticked
    delete e.uses['Fire Breath']; delete e._atk; e.dist = 150; const m0 = TT.mark(); Monsters.click(e.id, 0, ids[0]); const pk3 = Monsters.picking.ids.slice(); Monsters.togglePick(ids[0]); const pk4 = Monsters.picking.ids.slice(); Monsters.firePick(); const far = TT.log(m0); Monsters.picking = null;
    // 60 ft: it walks 30 ft closer first
    TT.turnTo(ids[0]); TT.turnTo(e.id); delete e.uses['Fire Breath']; delete e._atk; e.dist = 60; const m1 = TT.mark(); Monsters.click(e.id, 0, ids[0]); const pk5 = Monsters.picking.ids.slice(), walked = TT.log(m1), d = e.dist; Monsters.picking = null;
    TT.rig(null); endCombat();
    switchMember(ids[1]); removeMember && 0;
    return { pk, row, hps, spent, pk2, hps2, pk3, pk4, far, pk5, walked, d, ids };
  });
  ok(r.pk && r.pk.length === 2 && /who is in the area/.test(r.row) && /Use on 2/.test(r.row), 'with two heroes the DM ticks who stands in the cone (both to begin with)', [r.pk, r.row]);
  ok(r.hps[0] === 384 && r.hps[1] === 384 && r.spent === 'spent', 'both roll the save and take the same damage roll', r.hps);
  ok(r.pk2.length === 1 && r.hps2[0] === 368 && r.hps2[1] === 384, 'a hero ticked off is left out', [r.pk2, r.hps2]);
  ok(r.pk3.length === 0 && r.pk4.length === 0 && /out of range/.test(r.far) && /tick who is in the area/.test(r.far), 'out of range (150 ft from a 30-ft cone): nobody can be ticked', r.far);
  ok(r.pk5.length === 2 && r.d === 30 && /moves 30 ft closer/.test(r.walked), 'at 60 ft it walks into range first', [r.d, r.walked]);
  await ev(ids => { const m = P.members.find(x => x.id === ids[1]); if (m && typeof removeMember === 'function') { removeMember(ids[1]); } if (P.members.length > 1) { P.members = P.members.filter(x => x.id === ids[0]); P.activeId = ids[0]; applyCharData(P.members[0].data, { keepShared: true }); saveNow(); } }, r.ids);

  // ---------- 5. what a hit does: paralysis, prone, a charge, a grapple ----------
  await make('Fig', 'Fighter', 5);
  r = await ev(() => {
    const [e] = TT.fight(['Ghoul'], 5); const claw = e.attacks.findIndex(a => a.name === 'Claw');
    TT.seq([19, 19], 0.001); const m0 = TT.mark(); enemyAttack(e.id, claw, P.activeId); const c1 = TT.conds(), mon = Object.assign({}, (S.conditions.paralyzed || {}).mon), l1 = TT.log(m0);
    TT.rig(null); TT.turnTo(P.activeId); const c2 = TT.conds(); nextTurn(); clearTimeout(autoTimer); const c3 = TT.conds();
    // a save made
    TT.turnTo(e.id); TT.seq([19, 19, 1, 19]); enemyAttack(e.id, claw, P.activeId); const c4 = TT.conds();
    // an elf
    $('charRace').value = 'Elf'; TT.seq([19, 19], 0.001); const m1 = TT.mark(); enemyAttack(e.id, claw, P.activeId); const c5 = TT.conds(), l2 = TT.log(m1); $('charRace').value = 'Dwarf';
    TT.rig(null); return { c1, mon, l1, c2, c3, c4, c5, l2 };
  });
  ok(r.c1 === 'paralyzed' && r.mon && r.mon.when === 'end' && r.mon.turns === 1 && /Constitution Save \(Ghoul's Claw\)/.test(r.l1), "a Ghoul's claw: a failed CON save Paralyzes", [r.c1, r.mon, r.l1]);
  ok(r.c2 === 'paralyzed' && r.c3 === '', 'it lasts through the hero\'s next turn and ends with it', [r.c2, r.c3]);
  ok(r.c4 === '' && r.c5 === '' && /is an elf/.test(r.l2), 'a save made, or an elf: no paralysis', [r.c4, r.c5, r.l2]);
  r = await ev(() => {
    let [e] = TT.fight(['Wolf'], 5);
    TT.seq([19, 19]); enemyAttack(e.id, 0, P.activeId); const wolf = TT.conds();
    // a Boar's Gore: 1d6+1, and after a 20-ft run an extra 1d6 and Prone
    [e] = TT.fight(['Boar'], 5); TT.rig(0.001); Math.random = (() => { let k = 0; return () => (k++ < 2 ? 0.9 : 0.001); })();
    enemyAttack(e.id, 0, P.activeId); const hpStand = TT.hp(), cStand = TT.conds();
    [e] = TT.fight(['Boar'], 30); Math.random = (() => { let k = 0; return () => (k++ < 2 ? 0.9 : 0.001); })();
    const m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); const hpRun = TT.hp(), cRun = TT.conds(), l = TT.log(m0);
    TT.rig(null); return { wolf, hpStand, cStand, hpRun, cRun, l };
  });
  ok(r.wolf === 'prone', "a Wolf's bite knocks Prone");
  ok(r.hpStand === 398 && r.cStand === '' && r.hpRun === 397 && r.cRun === 'prone', "a Boar's charge: the extra 1d6 and Prone only after a 20-ft run", r);
  r = await ev(async () => {
    const [e] = TT.fight(['Giant Crocodile'], 5); const bite = e.attacks.findIndex(a => a.name === 'Bite');
    TT.seq([19, 19]); const m0 = TT.mark(); enemyAttack(e.id, bite, P.activeId); const c1 = TT.conds(), dc = ((S.conditions.grappled || {}).mon || {}).escapeDC, l1 = TT.log(m0);
    TT.rig(null); TT.turnTo(P.activeId); const c2 = TT.conds();
    Battle.render(); await TT.drawn(); await settled(); const acts = Monsters.pcActions().map(a => a.name + ' ' + a.sub).join();
    const bar = [...document.querySelectorAll('#battle .bt-act')].map(x => x.textContent).filter(t => /Escape/.test(t)).length;
    TT.rig(0.001); const m1 = TT.mark(); Battle.monsterAct('escape'); const c3 = TT.conds(), used = Battle.turn().action, l2 = TT.log(m1);
    Battle.monsterAct('escape'); const again = TT.log(m1);                                  // the action is spent
    nextTurn(); clearTimeout(autoTimer); TT.turnTo(P.activeId); TT.rig(0.999); Battle.monsterAct('escape'); const c4 = TT.conds();
    // grappled again, then the crocodile dies
    TT.turnTo(e.id); TT.seq([19, 19]); enemyAttack(e.id, bite, P.activeId); const c5 = TT.conds(); TT.rig(null);
    logMsg(damageEnemy(e, 999)); const c6 = TT.conds();
    return { c1, dc, l1, c2, acts, bar, c3, used, l2, again, c4, c5, c6 };
  });
  ok(r.c1 === 'grappled,restrained' && r.dc === 15 && /Escape: an action/.test(r.l1), "a Giant Crocodile's bite: Grappled (escape DC 15) and Restrained with it", [r.c1, r.dc]);
  ok(r.c2 === 'grappled,restrained' && /Escape grapple DC 15/.test(r.acts) && r.bar === 1, 'the grapple holds, and the hero gets an Escape grapple action', [r.c2, r.acts, r.bar]);
  ok(r.c3 === 'grappled,restrained' && r.used === true && /still Grappled/.test(r.l2) && /Action already used/.test(r.again), 'a failed escape costs the action and changes nothing', [r.l2, r.again]);
  ok(r.c4 === '', 'a successful escape ends the grapple and the Restrained that came with it', r.c4);
  ok(r.c5 === 'grappled,restrained' && r.c6 === '', 'when the grappler drops, its grapple ends', [r.c5, r.c6]);

  // ---------- 6. how long conditions last ----------
  r = await ev(() => {
    // Petrifying Gaze: Restrained, then Petrified on a second failure; a save made at the end of the turn frees
    let [e] = TT.fight(['Basilisk'], 5);
    TT.rig(0.001); Monsters.use(e.id, 'Petrifying Gaze', [P.activeId]); const b1 = TT.conds();
    TT.turnTo(P.activeId); const b2 = TT.conds(); const m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); const b3 = TT.conds(), l1 = TT.log(m0);
    [e] = TT.fight(['Basilisk'], 5);
    TT.rig(0.001); Monsters.use(e.id, 'Petrifying Gaze', [P.activeId]); TT.turnTo(P.activeId); TT.rig(0.999); nextTurn(); clearTimeout(autoTimer); const b4 = TT.conds();
    // a Lion's Roar: Frightened until the start of the lion's next turn
    [e] = TT.fight(['Lion'], 5); TT.rig(0.001); Monsters.use(e.id, 'Roar', [P.activeId]); const f1 = TT.conds(), src = String((S.conditions.frightened || {}).source) === String(e.id);
    TT.turnTo(P.activeId); const f2 = TT.conds(); TT.turnTo(e.id); const f3 = TT.conds();
    // a Quasit's Scare (1/Day): a save at the end of each turn
    [e] = TT.fight(['Quasit'], 5); TT.rig(0.001); Monsters.use(e.id, 'Scare', [P.activeId]); const q1 = TT.conds();
    const m1 = TT.mark(); const again = Monsters.use(e.id, 'Scare', [P.activeId]), l2 = TT.log(m1);
    TT.turnTo(P.activeId); nextTurn(); clearTimeout(autoTimer); const q2 = TT.conds();
    TT.turnTo(P.activeId); TT.rig(0.999); nextTurn(); clearTimeout(autoTimer); const q3 = TT.conds();
    // the fight ends: what was counted in turns ends with it
    [e] = TT.fight(['Quasit'], 5); TT.rig(0.001); Monsters.use(e.id, 'Scare', [P.activeId]); const q4 = TT.conds(); TT.rig(null); endCombat(); const q5 = TT.conds();
    return { b1, b2, b3, l1, b4, f1, src, f2, f3, q1, again, l2, q2, q3, q4, q5 };
  });
  ok(r.b1 === 'restrained' && r.b2 === 'restrained' && r.b3 === 'petrified' && /Petrifying Gaze, again/.test(r.l1), 'Petrifying Gaze: Restrained, and Petrified when the save at the end of the next turn fails too', [r.b1, r.b3, r.l1]);
  ok(r.b4 === '', 'a save made at the end of that turn ends it', r.b4);
  ok(r.f1 === 'frightened' && r.src && r.f2 === 'frightened' && r.f3 === '', "a Lion's Roar frightens until the start of the lion's next turn", [r.f1, r.f2, r.f3]);
  ok(r.q1 === 'frightened' && r.again === false && /no uses left today/.test(r.l2), 'a 1/Day ability is used up', r.l2);
  ok(r.q2 === 'frightened' && r.q3 === '', 'a save repeated at the end of each turn: failed it stays, made it ends', [r.q2, r.q3]);
  ok(r.q4 === 'frightened' && r.q5 === '', 'the fight over, the condition counted in turns is gone', [r.q4, r.q5]);
  r = await ev(() => {
    // Death Glare needs a Frightened target; 20 HP or fewer drops to 0
    const [e] = TT.fight(['Sea Hag'], 5); setCondition('frightened', true, e.id); $('charHP').value = 15; hpChanged(true);
    TT.rig(0.001); const m0 = TT.mark(); Monsters.use(e.id, 'Death Glare', [P.activeId]); const hp = TT.hp(), l = TT.log(m0);
    TT.rig(null); $('charHP').value = 400; S.deathSaves = { successes: 0, failures: 0 }; S.conditions = {}; hpChanged(true); endCombat();
    return { hp, l };
  });
  ok(r.hp === 0 && /drops to 0 Hit Points/.test(r.l), "a Sea Hag's Death Glare drops a hero with 20 HP or fewer to 0", r);

  // ---------- 7. Auto monsters ----------
  r = await ev(async () => {
    // the sheet's own Auto turn: breath first, then (not recharged) its attack
    const [e] = TT.fight(['Young Red Dragon'], 30); P.autoMonsters = true;
    TT.rig(0.001); const m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); const l1 = TT.log(m0), hp1 = TT.hp();
    TT.turnTo(P.activeId); TT.turnTo(e.id); const m1 = TT.mark(); TT.seq([19, 19], 0.001); autoMonsterTurn(e); clearTimeout(autoTimer); const l2 = TT.log(m1);
    TT.rig(null); P.autoMonsters = false; endCombat();
    return { l1, hp1, l2 };
  });
  ok(/Young Red Dragon: Fire Breath/.test(r.l1) && r.hp1 === 384 && !/Rend/.test(r.l1), 'an Auto dragon opens with its Fire Breath', r.l1);
  ok(/doesn't recharge|Rend/.test(r.l2) && /Young Red Dragon: Rend/.test(r.l2) && !/Fire Breath\*\* \(|: Fire Breath \(Recharge/.test(r.l2), 'not recharged, it attacks instead', r.l2);
  r = await ev(async () => {
    // DM Mode tactics: a Giant Constrictor Snake "makes one Bite attack and uses Constrict"; a Gladiator replaces one attack with Shield Bash
    const mt = SoloDM.solo.monsterTurn; SoloDM.solo.monsterTurn = (c, ctx) => ({ action: 'attack', targetId: ctx.targets[0].id, attackIndex: 0, text: c.name + ' attacks.' });
    let [e] = TT.fight(['Giant Constrictor Snake'], 5); SoloDM.solo.settings.tactics = 'toolbox'; P.autoMonsters = true;
    TT.seq([19, 19], 0.001); const m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); const l1 = TT.log(m0), c1 = TT.conds();
    [e] = TT.fight(['Gladiator'], 5); SoloDM.solo.settings.tactics = 'toolbox'; P.autoMonsters = true;
    Math.random = () => 0.001; const m1 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); const l2 = TT.log(m1), c2 = TT.conds();
    const spears = (l2.match(/Gladiator: Spear/g) || []).length;
    SoloDM.solo.monsterTurn = mt; TT.rig(null); P.autoMonsters = false; SoloDM.solo.settings.tactics = 'engine'; endCombat();
    return { l1, c1, l2, c2, spears };
  });
  ok(/Giant Constrictor Snake: Bite/.test(r.l1) && /Giant Constrictor Snake: Constrict/.test(r.l1) && /grappled/.test(r.c1), 'DM Mode: the snake bites and then uses Constrict, as its Multiattack says', [r.l1, r.c1]);
  ok(/Gladiator: Shield Bash/.test(r.l2) && r.spears === 2 && /prone/.test(r.c2), 'DM Mode: the Gladiator swaps one of three Spear attacks for a Shield Bash', [r.spears, r.c2, r.l2]);

  // ---------- 9. Legendary Actions and Legendary Resistance ----------
  r = await ev(async () => {
    const [e] = TT.fight(['Adult Red Dragon'], 5);
    const card = () => document.querySelector(`[data-enemy="${e.id}"]`).textContent.replace(/\s+/g, ' ');
    Battle.render(); await TT.drawn(); await settled(); const own = card();                               // its own turn: attacks, no Legendary buttons
    const m0 = TT.mark(); Monsters.legClick(e.id, 2, P.activeId); const ownLog = TT.log(m0), used0 = (e.leg || {}).used || 0;
    TT.turnTo(P.activeId); Battle.render(); await TT.drawn(); await settled(); const c1 = card();
    TT.seq([19, 19], 0.001); const m1 = TT.mark(); Monsters.legClick(e.id, 2, P.activeId); const l1 = TT.log(m1), hp1 = TT.hp();     // Pounce: one Rend
    Monsters.legClick(e.id, 0, P.activeId); const m2 = TT.mark(); Monsters.legClick(e.id, 0, P.activeId); const l2 = TT.log(m2);       // Commanding Presence twice
    TT.seq([19, 19], 0.001); Monsters.legClick(e.id, 2, P.activeId); const m3 = TT.mark(); Monsters.legClick(e.id, 2, P.activeId); const l3 = TT.log(m3), used = e.leg.used;
    Battle.render(); await TT.drawn(); await settled(); const c2 = card();
    TT.rig(null); TT.turnTo(e.id); const refilled = e.leg.used;
    // 20 ft away: Pounce moves it up to half its Speed first
    TT.turnTo(P.activeId); e.dist = 30; TT.seq([19, 19], 0.001); const m4 = TT.mark(); Monsters.legClick(e.id, 2, P.activeId); const l4 = TT.log(m4), d4 = e.dist;
    e.dist = 80; const m5 = TT.mark(); Monsters.legClick(e.id, 2, P.activeId); const l5 = TT.log(m5), used5 = e.leg.used;
    TT.rig(null); return { own, ownLog, used0, c1, l1, hp1, l2, l3, used, c2, refilled, l4, d4, l5, used5 };
  });
  ok(!/⭐ Pounce/.test(r.own) && /not on its own turn/.test(r.ownLog) && r.used0 === 0, 'no Legendary Actions on its own turn', r.ownLog);
  ok(/⭐ 3\/3/.test(r.c1) && /⭐ Commanding Presence/.test(r.c1) && /⭐ Pounce/.test(r.c1) && /Legendary 3\/3/.test(r.c1) && /Resist 3\/3/.test(r.c1), 'on a hero\'s turn the card offers its Legendary Actions and shows the pool', r.c1.slice(-200));
  ok(/uses a Legendary Action: Pounce \(2 of 3 left/.test(r.l1) && /Adult Red Dragon: Rend/.test(r.l1) && r.hp1 < 400, 'Pounce makes one Rend attack and spends one', r.l1);
  ok(/already used this round/.test(r.l2), 'an action marked "not again until its next turn" is refused the second time', r.l2);
  ok(r.used === 3 && /no Legendary Actions left/.test(r.l3) && /⭐ 0\/3/.test(r.c2), 'three a round, then none', [r.used, r.l3]);
  ok(r.refilled === 0, 'the pool refills at the start of its turn');
  ok(/moves 20 ft closer \(Pounce\)/.test(r.l4) && r.d4 === 10 && /Rend/.test(r.l4), 'Pounce moves it up to half its Speed to get into reach', [r.d4, r.l4]);
  ok(/can't reach/.test(r.l5) && r.used5 === 1, 'too far for that move: refused and not spent', r.l5);
  r = await ev(async () => {
    // a Legendary Action with a save (Freezing Burst), and an Auto legendary creature after a hero's turn
    let [e] = TT.fight(['Adult White Dragon'], 5); TT.turnTo(P.activeId);
    const i = SRDEngine.MONSTERS['adult-white-dragon'].legendaryActions.findIndex(a => a.name === 'Freezing Burst');
    TT.rig(0.001); const m0 = TT.mark(); Monsters.legClick(e.id, i, P.activeId); const l0 = TT.log(m0), hp0 = TT.hp(), used = e.leg.used;
    [e] = TT.fight(['Adult Red Dragon'], 5); TT.turnTo(P.activeId); P.autoMonsters = true;
    TT.seq([19, 19], 0.001); const m1 = TT.mark(); nextTurn(); clearTimeout(autoTimer); const l1 = TT.log(m1), used1 = e.leg.used;
    P.autoMonsters = false; TT.rig(null); endCombat();
    return { l0, hp0, used, l1, used1 };
  });
  ok(/Legendary Action: Freezing Burst/.test(r.l0) && /Constitution Save \(Freezing Burst\)/.test(r.l0) && r.hp0 < 400 && r.used === 1, 'a Legendary Action with a save rolls it against the hero', r.l0);
  ok(/Legendary Action: Pounce/.test(r.l1) && /Adult Red Dragon: Rend/.test(r.l1) && r.l1.indexOf('Legendary Action') < r.l1.indexOf("Dragon's turn"), 'an Auto legendary creature takes one right after the hero\'s turn', r.l1);
  r = await ev(() => {
    const [e] = TT.fight(['Adult Red Dragon'], 5);
    TT.rig(0.001);
    const dmg = Spells.enemySave(e, 'dex', 30, 'damage'), after1 = (e.uses || {})['Legendary Resistance'] || 0;
    const a = Spells.enemySave(e, 'wis', 30), b = Spells.enemySave(e, 'wis', 30);
    e.lrHold = true; const held = Spells.enemySave(e, 'wis', 30); e.lrHold = false;
    const c = Spells.enemySave(e, 'wis', 30), d = Spells.enemySave(e, 'wis', 30);
    const g = TT.foe('Goblin Warrior'); const plain = Spells.enemySave(g, 'wis', 30);
    TT.rig(null); endCombat(); S.enemies = [];
    return { dmg: dmg.ok, after1, a: a.ok, aLine: a.line, b: b.ok, held: held.ok, c: c.ok, d: d.ok, dLine: d.line, plain: plain.ok };
  });
  ok(r.dmg === false && r.after1 === 0, 'Legendary Resistance is not spent on a save against plain damage');
  ok(r.a === true && /uses Legendary Resistance \(2 of 3 left\)/.test(r.aLine.replace(/\*/g, '')) && r.b === true && r.c === true, 'a failed save against an effect becomes a success, three times', r.aLine);
  ok(r.held === false && r.d === false && !/Legendary Resistance/.test(r.dLine) && r.plain === false, 'held back by the DM, used up, or a creature without it: the save fails', r.dLine);

  // ---------- 10. traits ----------
  r = await ev(() => {
    // Pack Tactics: another wolf next to the hero
    let es = TT.fight(['Wolf', 'Wolf'], 5);
    TT.seq([10, 3], 0.001); let m0 = TT.mark(); delete es[0]._atk; enemyAttack(es[0].id, 0, P.activeId); const two = TT.log(m0);
    es[1].dist = 30; TT.seq([10, 3], 0.001); m0 = TT.mark(); delete es[0]._atk; enemyAttack(es[0].id, 0, P.activeId); const far = TT.log(m0);
    es[1].dist = 5; es[1].conditions = { stunned: { source: 'x' } }; TT.seq([10, 3], 0.001); m0 = TT.mark(); delete es[0]._atk; enemyAttack(es[0].id, 0, P.activeId); const stunned = TT.log(m0);
    // Bloodied Fury, sunlight
    let [e] = TT.fight(['Boar'], 5); TT.seq([10, 3], 0.001); m0 = TT.mark(); delete e._atk; enemyAttack(e.id, 0, P.activeId); const fresh = TT.log(m0);
    e.hp = Math.floor(e.maxHp / 2); TT.seq([10, 3], 0.001); m0 = TT.mark(); delete e._atk; enemyAttack(e.id, 0, P.activeId); const bloodied = TT.log(m0);
    [e] = TT.fight(['Specter'], 5); TT.seq([10, 3], 0.001); m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); const shade = TT.log(m0);
    Monsters.toggleTrait(e.id, 'sun'); TT.seq([10, 3], 0.001); m0 = TT.mark(); delete e._atk; enemyAttack(e.id, 0, P.activeId); const sun = TT.log(m0);
    // Magic Resistance
    const [b] = TT.fight(['Balor'], 5); TT.seq([3, 18]); const mr = Spells.enemySave(b, 'dex', 15, 'damage'); const g = TT.foe('Goblin Warrior'); TT.seq([3, 18]); const plain = Spells.enemySave(g, 'dex', 15, 'damage');
    TT.rig(null); return { two, far, stunned, fresh, bloodied, shade, sun, mr, plain };
  });
  ok(/d20\[10,3\]/.test(r.two) && /Advantage: Pack Tactics/.test(r.two), 'Pack Tactics: Advantage with another wolf next to the hero', r.two);
  ok(!/Pack Tactics/.test(r.far) && !/Pack Tactics/.test(r.stunned), 'not when the other wolf is 30 ft away or Stunned', [r.far, r.stunned]);
  ok(!/Advantage/.test(r.fresh) && /Advantage: Bloodied Fury/.test(r.bloodied), 'Bloodied Fury: Advantage once the boar is at half its Hit Points', r.bloodied);
  ok(!/Disadvantage/.test(r.shade) && /Disadvantage: Sunlight Sensitivity: in sunlight/.test(r.sun), 'Sunlight Sensitivity: Disadvantage once the DM puts it in sunlight', r.sun);
  ok(/d20\[3,18\]/.test(r.mr.line) && r.mr.ok && /Magic Resistance/.test(r.mr.line) && /d20\(3\)/.test(r.plain.line) && !r.plain.ok, 'Magic Resistance: two dice on a save against a spell, the higher counts', [r.mr.line, r.plain.line]);
  r = await ev(async () => {
    // Regeneration
    let [e] = TT.fight(['Troll'], 30); e.hp = 50; TT.turnTo(P.activeId); let m0 = TT.mark(); TT.turnTo(e.id); const hp1 = e.hp, l1 = TT.log(m0);
    Battle.render(); await TT.drawn(); await settled(); const chips = (document.querySelector(`[data-enemy="${e.id}"] .bt-abil-line`) || {}).textContent || '';
    Monsters.toggleTrait(e.id, 'noRegen'); TT.turnTo(P.activeId); m0 = TT.mark(); TT.turnTo(e.id); const hp2 = e.hp, l2 = TT.log(m0), flag = e.noRegen;
    TT.turnTo(P.activeId); TT.turnTo(e.id); const hp3 = e.hp;
    // Fire Aura at the end of its turn
    [e] = TT.fight(['Azer Sentinel'], 5); TT.rig(0.001); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); const hpA = TT.hp(), lA = TT.log(m0);
    [e] = TT.fight(['Azer Sentinel'], 30); TT.rig(0.001); nextTurn(); clearTimeout(autoTimer); const hpB = TT.hp();
    // Stench at the start of the hero's turn: failed, then made (immune from then on)
    [e] = TT.fight(['Ghast'], 5); TT.turnTo(e.id); TT.rig(0.001); m0 = TT.mark(); TT.turnTo(P.activeId); const s1 = TT.conds(), lS = TT.log(m0);
    TT.turnTo(e.id); TT.rig(0.999); m0 = TT.mark(); TT.turnTo(P.activeId); const s2 = TT.conds(), lS2 = TT.log(m0);
    TT.turnTo(e.id); TT.rig(0.001); m0 = TT.mark(); TT.turnTo(P.activeId); const s3 = TT.conds(), lS3 = TT.log(m0);
    // Death Burst
    [e] = TT.fight(['Magma Mephit'], 5); TT.rig(0.001); m0 = TT.mark(); logMsg(damageEnemy(e, 999)); await settled(); const hpD = TT.hp(), lD = TT.log(m0);
    [e] = TT.fight(['Magma Mephit'], 30); m0 = TT.mark(); logMsg(damageEnemy(e, 999)); await settled(); const hpE = TT.hp(), lE = TT.log(m0);
    TT.rig(null); if (S.combat.active) endCombat(); S.conditions = {};
    return { hp1, l1, chips, hp2, l2, flag, hp3, hpA, lA, hpB, s1, lS, s2, lS2, s3, lS3, hpD, lD, hpE, lE };
  });
  ok(r.hp1 === 65 && /regenerates 15 HP/.test(r.l1.replace(/\*/g, '')) && /Regenerates 15/.test(r.chips) && /trait/.test(r.chips), 'a Troll regenerates 15 HP at the start of its turn; its card has the chip and its traits', [r.hp1, r.chips]);
  ok(r.hp2 === 65 && /doesn't regenerate/.test(r.l2) && r.flag === false && r.hp3 === 80, 'switched off for a turn (Acid or Fire damage), then it regenerates again', [r.hp2, r.hp3]);
  ok(r.hpA === 399 && /Fire Aura/.test(r.lA) && r.hpB === 400, 'Fire Aura burns a hero within 5 ft at the end of its turn, not one 30 ft away', [r.hpA, r.hpB, r.lA]);
  ok(r.s1 === 'poisoned' && /Stench/.test(r.lS), 'Stench: a failed save at the start of the hero\'s turn Poisons', [r.s1, r.lS]);
  ok(r.s2 === '' && /is immune to Ghast's Stench/.test(r.lS2) && r.s3 === '' && !/Stench/.test(r.lS3), 'it ends at the next turn; a save made gives immunity', [r.s2, r.s3, r.lS2]);
  ok(r.hpD === 398 && /Death Burst/.test(r.lD) && r.hpE === 400 && /nobody is within/.test(r.lE), 'Death Burst when a Magma Mephit dies next to a hero', [r.hpD, r.hpE, r.lD]);

  // ---------- 11. monster spellcasting ----------
  r = await ev(async () => {
    const out = {};
    const cast = slug => Monsters.casting({ monster: slug });
    const dr = cast('adult-red-dragon'), mg = cast('mage'), dj = cast('djinni');
    const sp = (c, n) => c.spells.find(x => x.name === n).plan;
    out.read = { dc: dr.dc, hit: dr.toHit, ray: [sp(dr, 'Scorching Ray').spellKind, sp(dr, 'Scorching Ray').rays, sp(dr, 'Scorching Ray').perDay], fb: [sp(dr, 'Fireball').abil, sp(dr, 'Fireball').half, sp(dr, 'Fireball').perDay, sp(dr, 'Fireball').area, sp(dr, 'Fireball').fail.eff.damage[0].dice],
      mage: mg.spells.map(x => `${x.name} L${x.plan.level} ${x.plan.perDay}/Day ${x.plan.fail.eff.damage[0].dice}`), byHand: dr.other.length > 0 && !dr.spells.some(x => x.name === 'Scrying') && cast('ancient-red-dragon').other.some(o => /Scrying/.test(o)), djinni: dj.other.some(o => /Major Image/.test(o)), none: Monsters.casting({ monster: 'goblin-warrior' }), sg: sp(cast('priest'), 'Spirit Guardians').fail.eff.damage.map(d => d.dice + ' ' + d.type).join('+'), fs: sp(cast('adult-gold-dragon'), 'Flame Strike').fail.eff.damage.length };
    // Fireball: 2/Day, half on a success, refused when spent
    let [e] = TT.fight(['Mage'], 30);
    TT.rig(0.999); let m0 = TT.mark(), hp0 = TT.hp(); Monsters.use(e.id, 'Fireball', [P.activeId]); out.fb1 = TT.log(m0); out.fb1dmg = hp0 - TT.hp();
    TT.rig(0.001); m0 = TT.mark(); hp0 = TT.hp(); delete e._atk; Monsters.use(e.id, 'Fireball', [P.activeId]); out.fb2dmg = hp0 - TT.hp();
    m0 = TT.mark(); hp0 = TT.hp(); delete e._atk; Monsters.use(e.id, 'Fireball', [P.activeId]); out.fb3 = TT.log(m0); out.fb3dmg = hp0 - TT.hp();
    Battle.render(); await TT.drawn(); await settled(); out.btn = [...document.querySelectorAll('.bt-abil')].map(x => x.textContent.trim()).join(' / '); out.chip = (document.querySelector('.bt-leg-n') || {}).textContent || ''; out.card = (document.querySelector('.bt-abil-line') || {}).textContent || '';
    // Scorching Ray: three spell attacks, its own attacks untouched
    [e] = TT.fight(['Adult Red Dragon'], 60); const atk0 = e.attacks.map(a => a.name).join();
    TT.rig(0.7); m0 = TT.mark(); Monsters.use(e.id, 'Scorching Ray', [P.activeId]); out.ray = TT.log(m0); out.atkSame = atk0 === e.attacks.map(a => a.name).join();
    // Auto: far away with its breath spent it casts Fireball; next to the hero its claws do more
    e.uses = { 'Fire Breath': 'spent' }; delete e._atk; TT.rig(0.5); m0 = TT.mark(); out.farPre = Monsters.autoBefore(e, P.members, P.activeId); out.far = TT.log(m0);
    [e] = TT.fight(['Adult Red Dragon'], 5); e.uses = { 'Fire Breath': 'spent' }; TT.rig(0.5); m0 = TT.mark(); out.nearPre = Monsters.autoBefore(e, P.members, P.activeId); out.near = TT.log(m0);
    // a Legendary Action that casts a spell
    TT.turnTo(P.activeId); const li = SRDEngine.lookupMonster(e.monster).legendaryActions.findIndex(a => a.name === 'Fiery Rays'); e.dist = 30;
    TT.rig(0.7); m0 = TT.mark(); Monsters.legClick(e.id, li, P.activeId); await settled(); out.leg = TT.log(m0);
    // Hold Person: paralysed, a save at the end of each turn
    [e] = TT.fight(['Cultist Fanatic'], 30); TT.seq([2], 0.5); m0 = TT.mark(); Monsters.use(e.id, 'Hold Person', [P.activeId]); out.hold = TT.log(m0); out.held = TT.conds();
    TT.seq([19], 0.5); m0 = TT.mark(); TT.turnTo(P.activeId); nextTurn(); clearTimeout(autoTimer); out.rep = TT.log(m0); out.freed = TT.conds();
    TT.rig(null); endCombat(); S.enemies = [];
    return out;
  });
  ok(r.read.dc === 20 && r.read.hit === 12 && JSON.stringify(r.read.ray) === JSON.stringify(['attack', 3, 0]) && JSON.stringify(r.read.fb) === JSON.stringify(['dex', true, 1, true, '8d6']), 'Spellcasting is read from the stat block: save DC, spell attack bonus, At Will and N/Day spells', r.read);
  ok(r.read.mage.join() === 'Fireball L4 2/Day 8d6+1d6,Cone of Cold L5 1/Day 8d8' && r.read.byHand && r.read.djinni && r.read.none === null, 'a "level 4 version" adds its dice; spells without an attack or save are listed to play by hand', r.read);
  ok(r.read.sg === '3d8 radiant' && r.read.fs === 2, 'Spirit Guardians deals radiant or necrotic damage, not both; Flame Strike deals both its types', [r.read.sg, r.read.fs]);
  ok(/Fireball \(spell, level 4, 2\/Day\): Dexterity save DC 14/.test(r.fb1) && /success/.test(r.fb1) && r.fb1dmg === 27 && r.fb2dmg === 9, 'Fireball: the hero saves for half (27 of 54) or fails and takes it all (9 of 9)', [r.fb1dmg, r.fb2dmg, r.fb1]);
  ok(/no uses left/.test(r.fb3) && r.fb3dmg === 0, 'a 2/Day spell is refused the third time', r.fb3);
  ok(/🔮 Fireball/.test(r.btn) && /🔮 Cone of Cold/.test(r.btn) && /by hand/.test(r.chip) && /Fireball 0\/2/.test(r.card), 'the spells are buttons on its turn, with a count on the card and the rest listed', [r.btn, r.chip, r.card]);
  ok((r.ray.match(/Scorching Ray → /g) || []).length === 3 && /3 rays, spell attack \+12/.test(r.ray) && r.atkSame, 'Scorching Ray: three spell attack rolls, its own attacks unchanged', r.ray.slice(0, 300));
  ok(r.farPre && r.farPre.action && /Fireball/.test(r.far), 'Auto: out of reach with its breath spent, the dragon casts Fireball', r.far.slice(0, 200));
  ok(r.nearPre === null && r.near === '', 'Auto: next to the hero it keeps to its claws', [r.nearPre, r.near.slice(0, 200)]);
  ok(/Legendary Action: Fiery Rays/.test(r.leg) && (r.leg.match(/Scorching Ray → /g) || []).length === 3, 'a Legendary Action that casts a spell rolls it (Fiery Rays)', r.leg.slice(0, 300));
  ok(/Hold Person/.test(r.hold) && r.held === 'paralyzed' && /Hold Person, again/.test(r.rep) && r.freed === '', 'Hold Person: Paralyzed on a failure, a new save at the end of each turn ends it', [r.held, r.rep, r.freed]);

  // ---------- 8. nothing else changed ----------
  r = await ev(async () => {
    const [e] = TT.fight(['Goblin Warrior'], 5);
    TT.seq([19, 19], 0.001); const m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); const l = TT.log(m0), c = TT.conds();
    Battle.render(); await TT.drawn(); await settled(); const abil = document.querySelectorAll('.bt-abil, .bt-abil-line').length;
    TT.rig(null); endCombat(); S.enemies = [];
    return { l, c, abil };
  });
  ok(/Goblin Warrior: Scimitar/.test(r.l) && /HIT/.test(r.l) && r.c === '' && r.abil === 0, 'a plain attacker works as before: no extra buttons, no conditions', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
