// Poisons (js/poisons.js): the DMG's sample poisons and Basic Poison. Run: node tests/poisons.test.js
//   1. the catalogue   2. coating a weapon   3. what a hit delivers   4. Basic Poison   5. contact, ingested, inhaled   6. immune foes
//   7. a foe's repeated saves   8. the character poisoned   9. buying   10. harvesting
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
    TT.arm = () => { switchMember(TT.bram, true); S.weapons = [{ id: 71, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 72, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }, { id: 73, name: 'Mace', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }]; S.inventory = [{ id: 501, name: 'Arrows', qty: 40 }]; Equip.hold('melee', 'off', 73); if (S.fx) delete S.fx.coats; S.fx.knock = false; };   // the Mace in the off hand: the Longsword is one-handed (1d8)
    TT.give = (name, qty) => { S.inventory.push({ id: 600 + S.inventory.length, name, qty: qty || 1 }); };
    TT.inv = () => S.inventory.filter(i => i.name !== 'Arrows').map(i => `${i.name}x${i.qty}`).join();
    TT.ogre = (name) => { const es = TT.fight([name || 'Ogre'], 5, TT.bram); es[0].hp = es[0].maxHp = 300; return es[0]; };
    TT.hit = (wid, e, v) => { TT.fresh(); TT.rig(v); const m0 = TT.mark(); const hp0 = e.hp; FX.attackWith(S.weapons.find(w => w.id === wid), { target: e }); TT.rig(null); return { l: TT.log(m0), lost: hp0 - e.hp, coat: JSON.stringify((S.fx || {}).coats || {}), conds: Object.keys(e.conditions || {}).sort().join() }; };
    TT.x = () => FX.extraActions().filter(x => /^fx:Poison /.test(x.id));
  });

  // ---------- 1: the catalogue ----------
  let r = await ev(() => Object.values(Poisons.LIST).map(p => `${p.name}|${p.gp}|${p.type}|${p.dc || '-'}|${p.dmg || '-'}${p.half ? '/2' : ''}|${(p.cond || []).join('+') || '-'}`));
  const BOOK = ["Basic Poison|100|injury|-|-|-", "Assassin's Blood|150|ingested|10|1d12/2|poisoned", "Burnt Othur Fumes|500|inhaled|13|3d6|-", "Carrion Crawler Mucus|200|contact|13|-|poisoned+paralyzed", "Essence of Ether|300|inhaled|15|-|poisoned+unconscious", "Lolth's Sting|200|injury|13|-|poisoned", "Malice|250|inhaled|15|-|poisoned+blinded", "Midnight Tears|1500|ingested|17|9d6/2|-", "Oil of Taggit|400|contact|13|-|poisoned+unconscious", "Pale Tincture|250|ingested|16|1d6|poisoned", "Purple Worm Poison|2000|injury|21|10d6/2|-", "Serpent Venom|200|injury|11|3d6/2|-", "Torpor|600|ingested|15|-|poisoned", "Truth Serum|150|ingested|11|-|poisoned", "Wyvern Poison|1200|injury|14|7d6/2|-"];
  ok(r.length === 15 && r.join(';') === BOOK.join(';'), 'the 14 poisons of the Dungeon Master\'s Guide and Basic Poison, with the book\'s prices, DCs and damage', r.filter((x, i) => x !== BOOK[i]));

  // ---------- 2: coating a weapon ----------
  r = await ev(async () => {
    const out = {}; TT.arm(); const e = TT.ogre(); out.none = TT.x().length;
    TT.give('Serpent Venom', 2); TT.give('Vial of Basic Poison', 1); TT.give('Malice', 1); out.x = TT.x().map(x => `${x.name}|${x.cost}`).join(';');
    // two sharp weapons: you are asked which
    TT.fresh(); Battle.extra('fx:Poison serpent venom'); await settled(); out.ask = [...document.querySelectorAll('#modalContent button[data-w]')].map(b => b.textContent.replace(/\s+/g, ' ').trim()).join(';'); out.bonus0 = Battle.turn().bonus; out.inv0 = TT.inv();
    const m0 = TT.mark(); document.querySelector('#modalContent button[data-w="71"]').click(); out.l = TT.log(m0); out.bonus = Battle.turn().bonus; out.inv = TT.inv(); out.coat = JSON.stringify(S.fx.coats); out.mark = !!Poisons.coated(71) && !Poisons.coated(72);
    Battle.render(); await settled(); out.battle = /Longsword[\s\S]{0,80}☠️/.test($('battle') ? $('battle').innerText : '');
    // the Bonus Action is gone: no second coat this turn
    Battle.extra('fx:Poison serpent venom'); await settled(); out.second = $('modalOverlay').style.display === 'flex'; closeModal(); out.inv2 = TT.inv();
    // only a mace in hand: nothing to coat, nothing spent
    S.weapons = S.weapons.filter(w => w.id === 73); delete S.fx.coats; TT.fresh(); const m1 = TT.mark(); Battle.extra('fx:Poison serpent venom'); out.mace = [TT.log(m1), Battle.turn().bonus, TT.inv()];
    return out;
  });
  ok(r.none === 0 && r.x === 'Coat a weapon: Serpent Venom|bonus;Coat a weapon: Basic Poison|bonus;Malice on Ogre|action', 'a dose in the Inventory adds its button: injury poisons coat a weapon, the others go on the selected foe', [r.none, r.x]);
  ok(r.ask === 'LongswordSlashing;LongbowPiercing' && r.bonus0 === false && r.inv0 === r.inv.replace('x1,Vial', 'x2,Vial'), 'with two sharp weapons you pick one, and nothing is spent until you do', [r.ask, r.bonus0, r.inv0]);
  ok(r.bonus === true && r.inv === 'Serpent Venomx1,Vial of Basic Poisonx1,Malicex1' && r.mark && /coats the Longsword with Serpent Venom \(Bonus Action\)/.test(r.l) && r.battle, 'coating spends the Bonus Action and one dose, and the weapon shows the mark', [r.bonus, r.inv, r.coat, r.battle]);
  ok(!r.second && r.inv2 === r.inv, 'no second coat with the Bonus Action spent', [r.second, r.inv2]);
  ok(/holds no weapon that deals Piercing or Slashing/.test(r.mace[0]) && r.mace[1] === false && r.mace[2] === r.inv, 'a weapon that only bludgeons can\'t carry it: nothing is spent', r.mace);

  // ---------- 3: what a hit delivers ----------
  r = await ev(() => {
    const out = {}; TT.arm(); const e = TT.ogre(); TT.give('Serpent Venom', 3); TT.give("Lolth's Sting", 2);
    Poisons.coat('serpent venom', 71); out.miss = TT.hit(71, e, 0);                   // a natural 1: the blade keeps its coat
    out.fail = TT.hit(71, e, 0.3);                                                   // d20 7: hits AC 11, CON save 10 against DC 11 fails
    out.plain = TT.hit(71, e, 0.3);                                                  // the coat is used up
    Poisons.coat('serpent venom', 71); out.save = TT.hit(71, e, 0.6);                // d20 13: save 16 succeeds, half damage
    Poisons.coat('serpent venom', 72); e.dist = 30; out.arrowMiss = TT.hit(72, e, 0); out.arrow = TT.hit(72, e, 0.3); e.dist = 5;
    Poisons.coat("lolth's sting", 71); out.sting = TT.hit(71, e, 0.3); e.conditions = {};       // save 10 against DC 13: Poisoned
    Poisons.coat("lolth's sting", 71); out.sting5 = TT.hit(71, e, 0.2);                           // save 8: failed by 5, Unconscious too
    out.inv = TT.inv();
    return out;
  });
  ok(/MISS/.test(r.miss.l) && /serpent venom/.test(r.miss.coat) && r.miss.lost === 0, 'a miss with a blade keeps the poison on it', [r.miss.coat]);
  ok(/Serpent Venom \(injury poison\): Ogre CON save: d20\(7\) \+3 = \*?\*?10\*?\*? vs DC 11: \*?\*?fail/.test(r.fail.l) && r.fail.lost === 6 + 6 && /6 Slashing \+ 6 Poison/.test(r.fail.l) && r.fail.coat === '{}', 'a hit delivers it: failed save, full 3d6 Poison damage on top of the weapon\'s', [r.fail.lost, r.fail.l.slice(-170)]);
  ok(r.plain.lost === 6 && !/Poison/.test(r.plain.l), 'the coat is used up by that hit', [r.plain.lost]);
  ok(/vs DC 11: success/.test(r.save.l) && /halved Poison/.test(r.save.l) && r.save.lost === 8 + 6, 'a successful save halves the poison damage', [r.save.lost, r.save.l.slice(-150)]);
  ok(/lost with it/.test(r.arrowMiss.l) && r.arrowMiss.coat === '{}' && !/Serpent/.test(r.arrow.l), 'a coated arrow that misses takes its poison with it', [r.arrowMiss.l.slice(-80), r.arrow.l.slice(-80)]);
  ok(r.sting.conds === 'poisoned' && /Ogre is \*?\*?Poisoned\*?\*? for 1 hour/.test(r.sting.l) && r.sting5.conds === 'poisoned,prone,unconscious' && /failed by 5 or more/.test(r.sting5.l), "Lolth's Sting: Poisoned on a failed save, Unconscious too when it fails by 5 or more", [r.sting.conds, r.sting5.conds, r.sting5.l.slice(-160)]);
  ok(r.inv === '', 'every coat cost one dose', r.inv);

  // ---------- 4: Basic Poison ----------
  r = await ev(() => {
    const out = {}; TT.arm(); const e = TT.ogre(); TT.give('Basic Poison', 3);
    Poisons.coat('basic poison', 71); out.hit = TT.hit(71, e, 0.6); out.after = TT.hit(71, e, 0.6);
    Poisons.coat('basic poison', 72); out.shots = (Poisons.coated(72) || {}).shots; e.dist = 30; out.a1 = TT.hit(72, e, 0.6); out.a2 = TT.hit(72, e, 0); out.left = (Poisons.coated(72) || {}).shots; out.a3 = TT.hit(72, e, 0.6); out.a4 = TT.hit(72, e, 0.6);
    Poisons.coat('basic poison', 71); out.before = !!Poisons.coated(71); endCombat(); out.dry = !!Poisons.coated(71);
    return out;
  });
  ok(/Basic Poison/.test(r.hit.l) && !/CON save/.test(r.hit.l) && r.hit.lost === 8 + 3 && /3 Poison/.test(r.hit.l) && r.after.lost === 8, 'Basic Poison adds 1d4 Poison damage to one hit, with no save', [r.hit.lost, r.after.lost, r.hit.l.slice(-120)]);
  ok(r.shots === 3 && r.left === 1 && /Poison/.test(r.a1.l) && /Poison/.test(r.a3.l) && !/Poison/.test(r.a4.l), 'on a ranged weapon it covers three shots, hit or miss', [r.shots, r.left]);
  ok(r.before && !r.dry, 'it dries when the fight ends', [r.before, r.dry]);

  // ---------- 5: contact, ingested, inhaled ----------
  r = await ev(() => {
    const out = {}; TT.arm(); const e = TT.ogre(); TT.give('Malice', 2); TT.give("Assassin's Blood", 2); TT.give('Burnt Othur Fumes', 1);
    TT.fresh(); TT.rig(0.3); let m0 = TT.mark(); Battle.extra('fx:Poison malice'); TT.rig(null); out.malice = [TT.log(m0), Object.keys(e.conditions).sort().join(), Battle.turn().action, TT.inv()];
    e.conditions = {}; TT.fresh(); TT.rig(0.6); m0 = TT.mark(); let hp = e.hp; Battle.extra("fx:Poison assassin's blood"); TT.rig(null); out.bloodSave = [TT.log(m0), hp - e.hp, Object.keys(e.conditions).join()];
    TT.fresh(); TT.rig(0.2); m0 = TT.mark(); hp = e.hp; Battle.extra("fx:Poison assassin's blood"); TT.rig(null); out.bloodFail = [TT.log(m0), hp - e.hp, Object.keys(e.conditions).join()];
    e.conditions = {}; TT.fresh(); TT.rig(0.6); m0 = TT.mark(); hp = e.hp; Battle.extra('fx:Poison burnt othur fumes'); TT.rig(null); out.fumes = [TT.log(m0), hp - e.hp];
    // no foe selected: nothing is spent
    S.targetId = null; e.hp = 0; TT.fresh(); m0 = TT.mark(); const inv = TT.inv(); Battle.extra('fx:Poison malice'); out.none = [TT.log(m0), Battle.turn().action, TT.inv() === inv];
    return out;
  });
  ok(/subjects Ogre to \*?\*?Malice/.test(r.malice[0]) && r.malice[1] === 'blinded,poisoned' && r.malice[2] === true && /Malicex1/.test(r.malice[3]), 'Malice on the selected foe: an action and a dose, Poisoned and Blinded on a failed save', r.malice.slice(1));
  ok(/success/.test(r.bloodSave[0]) && r.bloodSave[1] === 4 && r.bloodSave[2] === '' && r.bloodFail[1] === 3 && r.bloodFail[2] === 'poisoned', "Assassin's Blood: half damage only on a success; full damage and Poisoned on a failure", [r.bloodSave.slice(1), r.bloodFail.slice(1)]);
  ok(/success/.test(r.fumes[0]) && r.fumes[1] === 0 && !/repeats/.test(r.fumes[0]), 'Burnt Othur Fumes: nothing on a successful save', r.fumes);
  ok(/Select the foe/.test(r.none[0]) && r.none[1] === false && r.none[2], 'with no foe selected nothing is spent', r.none);

  // ---------- 6: immune foes ----------
  r = await ev(() => {
    const out = {}; TT.arm(); const e = TT.ogre('Skeleton'); TT.give('Serpent Venom', 1); TT.give('Malice', 1); TT.give('Basic Poison', 1);
    Poisons.coat('serpent venom', 71); out.venom = TT.hit(71, e, 0.6);
    Poisons.coat('basic poison', 71); out.basic = TT.hit(71, e, 0.6);
    TT.fresh(); TT.rig(0.05); const m0 = TT.mark(); Battle.extra('fx:Poison malice'); TT.rig(null); out.malice = [TT.log(m0), Object.keys(e.conditions || {}).join()];
    return out;
  });
  ok(r.venom.lost === 8 && /immune to Poison damage: no damage from Serpent Venom/.test(r.venom.l) && r.basic.lost === 8 && /immune to Poison damage/.test(r.basic.l), 'a foe immune to Poison damage takes only the weapon\'s damage', [r.venom.lost, r.basic.lost, r.venom.l.slice(-140)]);
  ok(/immune to the Poisoned condition/.test(r.malice[0]) && r.malice[1] === '', 'a foe immune to the Poisoned condition is not affected', r.malice);

  // ---------- 7: a foe's repeated saves ----------
  r = await ev(() => {
    const out = {}; TT.arm(); const e = TT.ogre(); TT.give('Carrion Crawler Mucus', 1); TT.give('Burnt Othur Fumes', 1);
    const at = id => S.combat.order.findIndex(o => String(o.id) === String(id)), step = (k, v) => { S.combat.turn = k; TT.rig(v); const m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); TT.rig(null); return TT.log(m0); };
    TT.fresh(); TT.rig(0.05); Battle.extra('fx:Poison carrion crawler mucus'); TT.rig(null);
    out.mucus = [Object.keys(e.conditions).sort().join(), JSON.stringify(e.poisonRep)];
    const l1 = step(at(e.id), 0.05); out.fail = [/repeated save/.test(l1), Object.keys(e.conditions).sort().join(), e.poisonRep && e.poisonRep.left];
    const l2 = step(at(e.id), 0.6); out.free = [/free of Carrion Crawler Mucus/.test(l2), Object.keys(e.conditions).join(), !!e.poisonRep];
    switchMember(TT.bram, true); e.conditions = {}; TT.rig(0.05); let hp = e.hp; Poisons.use('burnt othur fumes', e.id); TT.rig(null);
    out.fumes = [hp - e.hp, JSON.stringify(e.poisonRep)];
    const k = (at(e.id) - 1 + S.combat.order.length) % S.combat.order.length;
    hp = e.hp; const l3 = step(k, 0.05); out.start = [/repeated save/.test(l3), hp - e.hp, e.poisonRep && e.poisonRep.ok];
    hp = e.hp; const l4 = step(k, 0.6); out.start2 = [e.poisonRep && e.poisonRep.ok, hp - e.hp, /1 of 3/.test(l4)];
    switchMember(TT.bram, true); TT.rig(0.6); const m0 = TT.mark(); endCombat(); TT.rig(null); out.end = [/free of Burnt Othur Fumes \(3 successful saves\)/.test(TT.log(m0)), !!e.poisonRep];
    return out;
  });
  ok(r.mucus[0] === 'paralyzed,poisoned' && /"left":10/.test(r.mucus[1]), 'Carrion Crawler Mucus: Paralyzed and Poisoned, with a minute of repeated saves', r.mucus);
  ok(r.fail[0] && r.fail[1] === 'paralyzed,poisoned' && r.fail[2] === 9, 'a failed save at the end of its turn keeps it Paralyzed', r.fail);
  ok(r.free[0] && r.free[1] === '' && !r.free[2], 'a successful save ends it', r.free);
  ok(r.fumes[0] === 3 && /"ok":0/.test(r.fumes[1]), 'Burnt Othur Fumes: 3d6 on the failed save, and the repeats start', r.fumes);
  ok(r.start[0] && r.start[1] === 1 && r.start[2] === 0 && r.start2[0] === 1 && r.start2[1] === 0 && r.start2[2], 'at the start of its turn: 1d6 on a failure, a success counted', [r.start, r.start2]);
  ok(r.end[0] && !r.end[1], 'when the fight ends the saves are rolled out to three successes', r.end);

  // ---------- 8: the character poisoned ----------
  r = await ev(() => {
    const out = {}; TT.arm(); TT.ogre(); $('charHP').value = 60; S.conditions = {};
    let hp = +$('charHP').value; TT.rig(0.05); Poisons.subjectMe('carrion crawler mucus', 'a test'); TT.rig(null);
    out.mucus = [Object.keys(S.conditions).sort().join(), !!(S.fx.poisonRep)];
    S.combat.turn = S.combat.order.findIndex(o => String(o.id) === String(TT.bram)); TT.rig(0.99); let m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); TT.rig(null);
    switchMember(TT.bram, true); out.mucusEnd = [/free of Carrion Crawler Mucus/.test(TT.log(m0)), Object.keys(S.conditions).join(), !!S.fx.poisonRep];
    endCombat(); S.enemies = []; switchMember(TT.bram, true); $('charHP').value = 60; S.conditions = {};
    // Bram is a Dwarf (Dwarven Resilience: Resistance to Poison damage): the save fails on a 2, the 1d6 rolls a 6, he takes 3
    const seq = (...q) => { Math.random = () => q.length ? q.shift() : 0.99; };
    hp = +$('charHP').value; seq(0.05, 0.99); m0 = TT.mark(); Poisons.subjectMe('pale tincture', 'a drink'); TT.rig(null);
    out.pale = [hp - +$('charHP').value, Object.keys(S.conditions).join(), JSON.stringify(S.fx.poisonRep), /subjected to \*?\*?Pale Tincture/.test(TT.log(m0))];
    hp = +$('charHP').value; seq(0.05, 0.99); Poisons.passTime(720); out.half = [hp - +$('charHP').value, S.fx.poisonRep.mins];
    seq(0.05, 0.99); Poisons.passTime(720); TT.rig(null); out.day = [hp - +$('charHP').value, S.fx.poisonRep.ok, S.fx.poisonRep.mins];
    TT.rig(0.99); m0 = TT.mark(); Spells.passTime(1440 * 7, 'a week'); TT.rig(null); out.week = [!!S.fx.poisonRep, Object.keys(S.conditions).join(), /free of Pale Tincture \(7 successful saves\)/.test(TT.log(m0))];
    return out;
  });
  ok(r.mucus[0] === 'paralyzed,poisoned' && r.mucus[1], 'the character can be subjected to a poison: Paralyzed and Poisoned', r.mucus);
  ok(r.mucusEnd[0] && r.mucusEnd[1] === '' && !r.mucusEnd[2], 'and saves again at the end of their turn', r.mucusEnd);
  ok(r.pale[0] === 3 && r.pale[1] === 'poisoned' && /"key":"pale tincture"/.test(r.pale[2]) && r.pale[3], 'Pale Tincture: 1d6 and Poisoned on a failed save', r.pale);
  ok(r.half[0] === 0 && r.half[1] === 720 && r.day[0] === 3 && r.day[1] === 0 && r.day[2] === 0, 'every 24 hours another save: 1d6 on a failure', [r.half, r.day]);
  ok(!r.week[0] && r.week[1] === '' && r.week[2], 'seven successful saves end it (through the clock, Spells.passTime)', r.week);

  // ---------- 9: buying ----------
  r = await ev(() => {
    const out = {}; TT.arm(); if (S.combat.active) endCombat(); ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { $(`cur-${c}`).value = 0; }); $('cur-gp').value = 1000;
    out.buy = [Poisons.buy('serpent venom', 2), TT.inv(), +$('cur-gp').value];
    out.again = [Poisons.buy('serpent venom', 1), TT.inv()];
    out.poor = [Poisons.buy('purple worm poison', 1), TT.inv(), +$('cur-gp').value];
    Gear.shop(); out.btn = !!$('shopPoison'); $('shopPoison').click(); out.rows = document.querySelectorAll('#modalContent [data-pbuy]').length;
    document.querySelector('#modalContent [data-pbuy="malice"]').click(); out.click = [TT.inv(), +$('cur-gp').value, !!$('poisonBack')]; closeModal();
    return out;
  });
  ok(r.buy[0] && r.buy[1] === 'Serpent Venomx2' && r.buy[2] === 600 && r.again[1] === 'Serpent Venomx3', 'buying doses at the DMG price, stacking on the same line', [r.buy, r.again]);
  ok(!r.poor[0] && r.poor[1] === 'Serpent Venomx3' && r.poor[2] === 400, 'a dose the purse can\'t pay for is refused', r.poor);
  ok(r.btn && r.rows === 14 && r.click[0] === 'Serpent Venomx3,Malicex1' && r.click[1] === 150 && r.click[2], 'the Shop has a Poisons list with the 14 DMG poisons', [r.btn, r.rows, r.click]);

  // ---------- 10: harvesting ----------
  r = await ev(() => {
    const out = {}; TT.arm(); if (S.combat.active) endCombat(); S.enemies = []; $('charHP').value = 60; S.conditions = {}; S.skills.nature = false;
    const w = TT.foe('Wyvern'), snake = TT.foe('Giant Venomous Snake'), live = TT.foe('Carrion Crawler'), ogre = TT.foe('Ogre');
    w.hp = 0; snake.hp = 0; ogre.hp = 0;
    out.list = Poisons.extras().filter(x => /^fx:Harvest/.test(x.id)).map(x => x.name).join('|');
    TT.rig(0.99); let m0 = TT.mark(); const a = Poisons.harvest(w.id); TT.rig(null); out.ok = [a && a.ok, TT.inv(), /success/.test(TT.log(m0)), w.harvested];
    m0 = TT.mark(); out.twice = [Poisons.harvest(w.id), /already been harvested/.test(TT.log(m0))];
    m0 = TT.mark(); out.live = [Poisons.harvest(live.id), /dead or Incapacitated/.test(TT.log(m0))];
    live.conditions = { paralyzed: { source: 'x' } }; out.listP = Poisons.extras().filter(x => /^fx:Harvest/.test(x.id)).length;
    const hp = +$('charHP').value; TT.rig(0.05); m0 = TT.mark(); Poisons.harvest(snake.id); TT.rig(null); out.bad = [/failure/.test(TT.log(m0)), /subjected to \*?\*?Serpent Venom/.test(TT.log(m0)), hp - +$('charHP').value, TT.inv()];
    Tools.setProf("Poisoner's Kit", true); live.harvested = false; TT.rig(0.5); m0 = TT.mark(); Poisons.harvest(live.id); TT.rig(null); out.kit = /Poisoner's Kit proficiency/.test(TT.log(m0)); Tools.setProf("Poisoner's Kit", false);
    const e2 = TT.fight(['Wyvern'], 5, TT.bram)[0]; e2.hp = 0; m0 = TT.mark(); out.fight = [Poisons.harvest(e2.id), /not during a fight/.test(TT.log(m0))]; endCombat();
    return out;
  });
  ok(r.list === 'Harvest Wyvern Poison: Wyvern|Harvest Serpent Venom: Giant Venomous Snake', 'dead poisonous creatures can be harvested (not a live one, not an Ogre)', r.list);
  ok(r.ok[0] && r.ok[1] === 'Wyvern Poisonx1' && r.ok[2] && r.ok[3], 'a DC 20 Intelligence (Nature) check gets a dose', r.ok);
  ok(!r.twice[0] && r.twice[1] && !r.live[0] && r.live[1] && r.listP === 2, 'one try per creature; a live one must be Incapacitated', [r.twice, r.live, r.listP]);
  ok(r.bad[0] && r.bad[1] && r.bad[2] === 1 && r.bad[3] === 'Wyvern Poisonx1', 'failing by 5 or more subjects the character to the poison (3d6 of 3, halved by Dwarven Resilience)', r.bad);
  ok(r.kit && !r.fight[0] && r.fight[1], 'Poisoner\'s Kit proficiency counts; not during a fight', [r.kit, r.fight]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
