// Ammunition, Loading, Two-Handed, Heavy (js/ammo.js). Run: node tests/ammo.test.js
//   1. ammunition      2. recovery after the fight      3. Loading, Two-Handed, Heavy
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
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
    TT.w = (id, name, ranged, dice) => ({ id, name, ability: ranged ? 'dex' : 'str', dmgDice: dice || '1d8', dmgType: 'Piercing', isProf: true, range: ranged ? 'ranged' : 'melee' });
    TT.kit = () => { S.weapons = [TT.w(71, 'Longbow', true), TT.w(72, 'Light Crossbow', true), TT.w(73, 'Longsword', false), TT.w(74, 'Greatsword', false, '2d6'), TT.w(75, 'Heavy Crossbow', true, '1d10')]; S.inventory = [{ id: 901, name: 'Arrows', qty: 3 }, { id: 902, name: 'Bolts', qty: 20 }]; S.shield = false; if (S.fx) delete S.fx.ammoUsed; };
    TT.inv = n => { const i = S.inventory.find(x => x.name === n); return i ? i.qty : null; };
    TT.shoot = id => { TT.fresh(); const m0 = TT.mark(); rollAttack(id); return TT.log(m0); };
  });

  // ---------- 1: ammunition ----------
  let r = await ev(async () => {
    const out = {}; const [ogre] = TT.fight(['Ogre'], 30); ogre.hp = 500; TT.kit(); TT.rig(0.6);
    out.type = [Ammo.typeOf(S.weapons[0]), Ammo.typeOf(S.weapons[1]), Ammo.typeOf(S.weapons[2]), Ammo.left(S.weapons[0]), Ammo.left(S.weapons[2])];
    out.s1 = /Longbow → Ogre/.test(TT.shoot(71)); out.a1 = TT.inv('Arrows'); TT.shoot(71); const l3 = TT.shoot(71); out.a3 = TT.inv('Arrows'); out.last = /last of the Arrows/.test(l3);
    TT.fresh(); const m0 = TT.mark(); const hp0 = ogre.hp; rollAttack(71); out.none = [TT.log(m0), ogre.hp === hp0, Battle.turn().action, Battle.turn().attacks]; await settled();
    out.btn = [...document.querySelectorAll('#battle button')].filter(b => /Longbow/.test(b.textContent)).map(b => (b.className.match(/blocked|spent|disabled/) || [''])[0] + '|' + (b.getAttribute('data-why') || b.title || '').slice(0, 60)).join(' ; ');
    out.sword = /Longsword → Ogre/.test((ogre.dist = 5, TT.shoot(73))); ogre.dist = 30;
    out.bolt = [/Light Crossbow → Ogre/.test(TT.shoot(72)), TT.inv('Bolts')];
    // not tracking: no Arrows line at all
    S.inventory = S.inventory.filter(i => i.name !== 'Arrows'); out.free = [Ammo.left(S.weapons[0]), /Longbow → Ogre/.test(TT.shoot(71))];
    // an Auto companion out of arrows uses something else
    TT.kit(); S.inventory[0].qty = 0; S.weapons = [TT.w(71, 'Longbow', true), TT.w(73, 'Longsword', false)]; ogre.dist = 5; TT.fresh(); memberById(TT.bram).control = 'auto'; const m1 = TT.mark();
    const t = TT.answer(); await Promise.race([Promise.resolve(FX.autoTurn(pcRestrictions())), wait(3000)]); clearInterval(t); await settled(); memberById(TT.bram).control = 'player'; out.auto = TT.log(m1).slice(0, 120);
    TT.rig(null); return out;
  });
  ok(r.type.join() === 'Arrows,Bolts,,3,', 'a Longbow uses Arrows, a crossbow Bolts, a sword nothing', r.type);
  ok(r.s1 && r.a1 === 2 && r.a3 === 0 && r.last, 'each shot spends one arrow; the last one is announced', [r.a1, r.a3, r.last]);
  ok(/can't attack with Longbow: no Arrows left/.test(r.none[0]) && r.none[1] && r.none[2] === false && r.none[3] === 0, 'with none left the bow can\'t be fired and nothing is spent', r.none);
  ok(/no Arrows left/.test(r.btn), 'the Battle bar shows why', r.btn);
  ok(r.sword && r.bolt[0] && r.bolt[1] === 19, 'other weapons still work; the crossbow spends a Bolt', r.bolt);
  ok(r.free[0] === null && r.free[1], 'a character with no ammunition line is not tracked and shoots as before', r.free);
  ok(/Longsword → Ogre/.test(r.auto) && !/Longbow/.test(r.auto), 'an Auto companion out of arrows takes another weapon', r.auto);

  // ---------- 2: recovery after the fight ----------
  r = await ev(async () => {
    const out = {}; const [ogre] = TT.fight(['Ogre'], 30); ogre.hp = 500; TT.kit(); S.inventory[0].qty = 10; TT.rig(0.6);
    for (let k = 0; k < 5; k++) TT.shoot(71); TT.shoot(72); out.before = [TT.inv('Arrows'), TT.inv('Bolts'), JSON.stringify(S.fx.ammoUsed)];
    const m0 = TT.mark(); endCombat(); out.l = TT.log(m0); out.after = [TT.inv('Arrows'), TT.inv('Bolts'), S.fx.ammoUsed === undefined];
    // out of combat shots (no living foe as the target: a shot at a living foe starts a fight, js/initiative.js) are spent but not counted for recovery
    S.enemies = []; S.targetId = null; rollAttack(71); out.out = [TT.inv('Arrows'), S.fx.ammoUsed === undefined, S.combat.active];
    TT.rig(null); return out;
  });
  ok(r.before.join('|') === '5|19|{"Arrows":5,"Bolts":1}', 'the fight counts what was shot', r.before);
  ok(/Ammunition recovered after the fight, half of what was shot \(Bram: 2 of 5 Arrows\)/.test(r.l) && r.after.join() === '7,19,true', 'after the fight half comes back, rounded down (2 of 5 arrows, none of 1 bolt)', [r.l.slice(-110), r.after]);
  ok(r.out.join() === '6,true,false', 'a shot outside a fight is simply spent', r.out);

  // ---------- 3: Loading, Two-Handed, Heavy ----------
  r = await ev(async () => {
    const out = {}; const [ogre] = TT.fight(['Ogre'], 30); ogre.hp = 500; TT.kit(); TT.rig(0.6);
    out.apa = FX.attacksPerAction();
    TT.fresh(); let m0 = TT.mark(); rollAttack(72); out.first = [/Light Crossbow → Ogre/.test(TT.log(m0)), Battle.turn().attacks];
    m0 = TT.mark(); rollAttack(72); out.second = [TT.log(m0), Battle.turn().attacks, TT.inv('Bolts')];
    m0 = TT.mark(); rollAttack(71); out.bow = /Longbow → Ogre/.test(TT.log(m0));                       // the other attack with a weapon that has no Loading
    Battle.turn().action = false; Battle.turn().attacks = 0; m0 = TT.mark(); rollAttack(72); out.newAction = /Light Crossbow → Ogre/.test(TT.log(m0));      // a new action (Action Surge): another shot
    // Two-Handed with a Shield
    TT.fresh(); S.shield = true; ogre.dist = 5; m0 = TT.mark(); rollAttack(74); out.shield = [TT.log(m0), Battle.turn().action]; m0 = TT.mark(); rollAttack(73); out.oneHand = /Longsword → Ogre/.test(TT.log(m0)); S.shield = false;
    TT.fresh(); m0 = TT.mark(); rollAttack(74); out.noShield = /Greatsword → Ogre/.test(TT.log(m0));
    // Heavy: Strength 16 fine; Dexterity 12 with a Longbow or Heavy Crossbow has Disadvantage
    out.heavyOk = /Disadvantage/.test(TT.log(m0)); ogre.dist = 30; TT.fresh(); m0 = TT.mark(); rollAttack(71); out.heavyBow = TT.log(m0);
    $('statDex').value = 14; refreshSheet(); FX.invalidate(); TT.fresh(); m0 = TT.mark(); rollAttack(71); out.dex14 = /Heavy weapon/.test(TT.log(m0)); $('statDex').value = 12; refreshSheet(); FX.invalidate();
    $('statStr').value = 12; refreshSheet(); FX.invalidate(); ogre.dist = 5; TT.fresh(); m0 = TT.mark(); rollAttack(74); out.weak = /Heavy weapon, Strength below 13/.test(TT.log(m0)); TT.fresh(); m0 = TT.mark(); rollAttack(73); out.weakSword = /Heavy weapon/.test(TT.log(m0)); $('statStr').value = 16; refreshSheet(); FX.invalidate();
    TT.rig(null); return out;
  });
  ok(r.apa === 2 && r.first[0] && r.first[1] === 1, 'a level 5 Fighter has two attacks; the crossbow fires the first', [r.apa, r.first]);
  ok(/can't attack with Light Crossbow: Light Crossbow has the Loading property: one shot for each action/.test(r.second[0]) && r.second[1] === 1 && r.second[2] === 19, 'Loading: no second shot in the same action, and the attack is not used up', r.second);
  ok(r.bow && r.newAction, 'the second attack can use another weapon; a new action allows another shot', [r.bow, r.newAction]);
  ok(/Greatsword needs two hands, and one holds a Shield/.test(r.shield[0]) && r.shield[1] === false && r.oneHand && r.noShield, 'Two-Handed: not with a Shield; a one-handed weapon is fine', r.shield);
  ok(!r.heavyOk && /Disadvantage/.test(r.heavyBow) && /Heavy weapon, Dexterity below 13/.test(r.heavyBow) && !r.dex14, 'Heavy: a Longbow with Dexterity 12 has Disadvantage, not with 14', r.heavyBow.slice(0, 200));
  ok(r.weak && !r.weakSword, 'Heavy: a Greatsword with Strength 12 has Disadvantage; a Longsword is not Heavy', [r.weak, r.weakSword]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
