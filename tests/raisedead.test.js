// Raise Dead, Resurrection, True Resurrection (js/spellfx.js). Run: node tests/raisedead.test.js
//   1. when it can't be cast   2. Raise Dead and the -4 ordeal   3. Long Rests wear it off   4. Resurrection and True Resurrection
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
    TT.priest = () => { switchMember(TT.cora, true); S.spells = [{ id: 9301, name: 'Raise Dead', level: '5', prepared: true }, { id: 9302, name: 'Resurrection', level: '7', prepared: true }, { id: 9303, name: 'True Resurrection', level: '9', prepared: true }];
      for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = 2; S.spellSlots[l].used = 0; } $('spellAbility').value = 'wis'; S.inventory = []; S.concentration = null; S.effects = []; $('cur-gp').value = 0; $('cur-pp').value = 0; refreshSheet(); saveNow(); };
    TT.kill = () => { const d = memberById(TT.bram).data; d.hp = '0'; d.maxHp = '60'; d.deathSaves = { successes: 0, failures: 3 }; d.conditions = { unconscious: { source: '0 HP' }, poisoned: { source: 'venom' }, charmed: { source: 'x' } }; d.effects = []; };
    TT.give = (name, qty) => { S.inventory.push({ id: Date.now() + Math.random(), name, qty: qty || 1 }); };
    TT.b = () => { const d = memberById(TT.bram).data; return { hp: d.hp, fails: d.deathSaves.failures, conds: Object.keys(d.conditions || {}).sort().join(), eff: (d.effects || []).map(e => `${e.name}:${e.ordeal}:${e.mods.attackBonusDice},${e.mods.saveBonusDice},${e.mods.checkBonusDice}`).join('|') }; };
    TT.cast = id => { const m0 = TT.mark(); const res = castSpell(id, { targets: [TT.bram] }); return { res, l: TT.log(m0), used: [5, 7, 9].map(l => S.spellSlots[l].used).join(), inv: S.inventory.map(i => `${i.name}x${i.qty}`).join() }; };
  });

  // ---------- 1: when it can't be cast ----------
  let r = await ev(() => {
    const out = {}; TT.priest(); TT.fight(['Goblin'], 30, TT.cora); TT.kill(); TT.give('Diamond (500 GP)', 1);
    out.fight = TT.cast(9301); out.bFight = TT.b(); endCombat();
    const d = memberById(TT.bram).data; d.hp = '20'; d.deathSaves = { successes: 0, failures: 0 }; out.alive = TT.cast(9301);
    return out;
  });
  ok(r.fight.res === false && /takes 1 hour to cast, too long in a fight/.test(r.fight.l) && r.fight.used === '0,0,0' && r.fight.inv === 'Diamond (500 GP)x1' && r.bFight.hp === '0', 'Raise Dead is not cast in a fight: nothing is spent', [r.fight.l, r.fight.used, r.fight.inv]);
  ok(r.alive.res === false && /Bram is not dead/.test(r.alive.l) && r.alive.used === '0,0,0' && r.alive.inv === 'Diamond (500 GP)x1', 'on a living companion it is refused and the slot and diamond are kept', [r.alive.l, r.alive.used, r.alive.inv]);

  // ---------- 2: Raise Dead ----------
  r = await ev(() => { const out = {}; TT.kill(); out.dead = memberDead(memberById(TT.bram)); out.c = TT.cast(9301); out.b = TT.b(); out.dead2 = memberDead(memberById(TT.bram)); out.ord = SpellFX.ordeal(TT.bram); return out; });
  ok(r.dead && !r.dead2 && r.b.hp === '1' && r.b.fails === 0 && r.b.conds === 'charmed', 'Raise Dead: back with 1 Hit Point, no death saves, the poison gone', r.b);
  ok(r.c.used === '1,0,0' && r.c.inv === '' && /consumes its material: Diamond \(500 GP\)/.test(r.c.l) && /returns to life with 1 Hit Point/.test(r.c.l) && /-4 to D20 Tests/.test(r.c.l), 'it spends the level 5 slot and the diamond worth 500 GP', [r.c.used, r.c.inv, r.c.l.slice(0, 260)]);
  ok(r.b.eff === 'Back from the dead:4:-4,-4,-4' && r.ord === 4, 'the ordeal is on the character: -4 to attack rolls, saves and checks', r.b.eff);
  r = await ev(() => {
    const out = {}; switchMember(TT.bram, true); out.chip = Spells.effectText(S.effects[0]);
    TT.rig(0.5); let m0 = TT.mark(); out.check = quickRoll('str'); out.lc = TT.log(m0); m0 = TT.mark(); out.save = quickRoll('con', true); out.ls = TT.log(m0); TT.rig(null);
    out.mods = [abilMod('str'), saveBonus('con')];
    S.weapons = [{ id: 71, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; TT.foe('Goblin', 50); S.targetId = S.enemies[S.enemies.length - 1].id;
    // an attack on a living foe starts a fight (js/initiative.js): make it in one, on Bram's turn
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.bram); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== TT.bram) switchMember(TT.bram, true); S.enemies.forEach(e => { e.dist = 5; }); S.targetId = S.enemies[S.enemies.length - 1].id;
    TT.rig(0.5); m0 = TT.mark(); rollAttack(71); TT.rig(null); out.la = TT.log(m0); endCombat(); S.enemies = [];
    return out;
  });
  ok(r.check === 11 + r.mods[0] - 4 && /− 4 \(Back from the dead\)/.test(r.lc) && r.save === 11 + r.mods[1] - 4 && /Back from the dead/.test(r.ls), 'ability checks and saving throws are 4 lower', [r.check, r.save, r.mods, r.lc]);
  ok(/Back from the dead/.test(r.la) && /− 4 \(Back from the dead\) = 13/.test(r.la), 'attack rolls are 4 lower', r.la.slice(0, 200));
  ok(/−4 attacks/.test(r.chip) && /−4 saves/.test(r.chip) && /−4 checks/.test(r.chip), 'the effect reads -4 attacks, saves and checks', r.chip);

  // ---------- 3: Long Rests ----------
  r = await ev(() => {
    const out = { n: [] }; switchMember(TT.bram, true); const m0 = TT.mark();
    for (let k = 0; k < 4; k++) { takeLongRest(); out.n.push(SpellFX.ordeal(TT.bram)); }
    out.l = TT.log(m0); out.eff = S.effects.length; TT.rig(0.5); out.check = quickRoll('str'); TT.rig(null); out.mod = abilMod('str');
    switchMember(TT.cora, true); out.cora = SpellFX.ordeal(TT.cora);
    return out;
  });
  ok(r.n.join() === '3,2,1,0' && r.eff === 0 && /still recovering from death: -3/.test(r.l) && /has recovered from coming back from the dead/.test(r.l), 'each Long Rest takes 1 off the penalty until it is gone', [r.n, r.l.slice(-120)]);
  ok(r.check === 11 + r.mod && r.cora === 0, 'afterwards rolls are back to normal, and nobody else carried it', [r.check, r.mod, r.cora]);

  // ---------- 4: Resurrection and True Resurrection ----------
  r = await ev(() => {
    const out = {}; TT.priest(); TT.kill(); out.noGem = TT.cast(9302); out.b0 = TT.b();
    TT.give('Diamond (1,000 GP)', 1); out.res = TT.cast(9302); out.b = TT.b();
    TT.kill(); TT.give('Diamonds (25,000 GP)', 1); out.tr = TT.cast(9303); out.bt = TT.b();
    // a rest for the whole party wears the ordeal off for the one who has it
    TT.kill(); TT.give('Diamond (500 GP)', 1); TT.cast(9301); P.members.forEach(m => { switchMember(m.id, true); takeLongRest(); }); out.party = [SpellFX.ordeal(TT.bram), SpellFX.ordeal(TT.cora)];
    return out;
  });
  ok(r.noGem.res === false && r.b0.hp === '0' && /diamond worth 1,000\+ GP/.test(r.noGem.l), 'without its diamond Resurrection is not cast', r.noGem.l.slice(0, 160));
  ok(r.res.used === '0,1,0' && r.b.hp === '60' && r.b.conds === 'charmed' && r.b.eff === 'Back from the dead:4:-4,-4,-4' && /all their Hit Points/.test(r.res.l), 'Resurrection: back with all Hit Points and the same ordeal', [r.res.used, r.b]);
  ok(r.tr.used === '0,1,1' && r.bt.hp === '60' && r.bt.conds === '' && r.bt.eff === '' && r.tr.inv === '' && !/ordeal/.test(r.tr.l), 'True Resurrection: all Hit Points, every condition lifted, no ordeal', [r.tr.used, r.bt, r.tr.l.slice(0, 200)]);
  ok(r.party.join() === '3,0', 'a party Long Rest wears it off for the one who has it', r.party);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
