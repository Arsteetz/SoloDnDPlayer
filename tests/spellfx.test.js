// Spells with rules of their own (js/spellfx.js): gap analysis must-have 8, first part.
//   node tests/spellfx.test.js [path to SoloPlay]
//   1. who they target      2. Temporary Hit Points: False Life, Armor of Agathys (and its Cold damage), Power Word Fortify
//   3. Invisibility ends on an attack, Greater Invisibility does not      4. Mirror Image      5. Death Ward, Stoneskin, Protection from Energy
//   9. Shillelagh, Magic Weapon, True Strike   10. Hex, Hunter's Mark   11. Mage Armor, Barkskin, Longstrider, Heroism, Aid
//   12. Fly, Darkness, Fog Cloud   13. Silence   14. Dispel Magic
//   6. Lesser and Greater Restoration, Revivify on a fallen ally      7. Misty Step      8. Concentration lasts as long as the spell says
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(TT.hero('Vex', 'Wizard', 9));
    let t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    addAlly(); applyCharData(Object.assign(TT.hero('Bram', 'Fighter', 5), {}), { keepShared: true });
    t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    TT.vex = P.members[0].id; TT.bram = P.members[1].id; switchMember(TT.vex, true);
    S.weapons = [{ id: 77, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }]; S.effects = []; S.conditions = {};
    S.spells = []; let id = 9000; TT.ids = {};
    ['False Life', 'Invisibility', 'Greater Invisibility', 'Mirror Image', 'Death Ward', 'Stoneskin', 'Protection from Energy', 'Lesser Restoration', 'Greater Restoration', 'Revivify', 'Misty Step', 'Armor of Agathys', 'Fire Bolt', 'Power Word Fortify', "Hunter's Mark", 'Bless'].forEach(nm => {
      const d = SRDEngine.findSpell(nm); if (!d) return; S.spells.push({ id: ++id, name: nm, level: d.level ? String(d.level) : 'C', prepared: true }); TT.ids[nm] = id; });
    for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = 9; S.spellSlots[l].used = 0; }
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.conds = () => Object.keys(S.conditions).sort().join(','); TT.effs = () => (S.effects || []).map(e => e.name).sort().join(',');
    TT.foe = name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 500; e.fearless = true; return e; };
    TT.fight = (dist = 5) => { if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; S.effects = []; S.concentration = null; $('charHP').value = 60; $('charTempHP').value = 0; P.autoMonsters = false;
      const es = [TT.foe('Ogre'), TT.foe('Ogre')]; TT.rig(null); startCombat(); es.forEach(e => { e.dist = dist; }); clearTimeout(autoTimer);
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.vex); k++) { nextTurn(); clearTimeout(autoTimer); }
      if (P.activeId !== TT.vex) switchMember(TT.vex, true);
      return es; };
    TT.cast = (nm, targets, o) => { const tn = Battle.turn(); tn.action = false; tn.bonus = false; tn.slotSpell = false; const m0 = TT.mark(); const r = castSpell(TT.ids[nm], Object.assign({ targets: targets || [] }, o || {})); return { r, l: TT.log(m0) }; };
    TT.hp = () => parseInt($('charHP').value); TT.temp = () => parseInt($('charTempHP').value) || 0;
  });

  // ---------- 1 and 2: targets, Temporary Hit Points ----------
  let r = await ev(async () => {
    const out = {}; const es = TT.fight(5);
    const kind = nm => { const i = Spells.info(S.spells.find(x => x.name === nm)); return `${Spells.targetKind(i)}:${Spells.maxTargets(i, i.level)}:${Spells.maxTargets(i, i.level + 2)}`; };
    out.kinds = ['False Life', 'Invisibility', 'Greater Invisibility', 'Death Ward', 'Misty Step', 'Power Word Fortify', 'Bless'].map(kind).join(' ');
    TT.rig(0.5); out.fl = TT.cast('False Life'); out.t1 = TT.temp(); out.fl3 = TT.cast('False Life', [], { slot: 3 }); out.t3 = TT.temp(); out.again = TT.cast('False Life'); out.t4 = TT.temp();
    $('charTempHP').value = 0; out.ag = TT.cast('Armor of Agathys', [], { slot: 2 }); out.tAg = TT.temp();
    TT.rig(0.999); let m0 = TT.mark(), f0 = es[0].hp; enemyAttack(es[0].id, 0, TT.vex); out.hit = TT.log(m0); out.foeTook = f0 - es[0].hp; out.tAfter = TT.temp(); out.effAfter = TT.effs();
    m0 = TT.mark(); f0 = es[0].hp; enemyAttack(es[0].id, 0, TT.vex); out.foeTook2 = f0 - es[0].hp;
    TT.rig(0.5); $('charTempHP').value = 0; $('charHP').value = 60; S.conditions = {}; S.deathSaves = { successes: 0, failures: 0 }; out.pwf = TT.cast('Power Word Fortify', [TT.vex, TT.bram]); out.tV = TT.temp(); out.tB = parseInt(memberById(TT.bram).data.tempHp) || 0;
    TT.rig(null); return out;
  });
  ok(r.kinds === 'self:1:1 allies:1:3 allies:1:1 allies:1:1 self:1:1 allies:6:6 allies:3:5', 'each spell asks for the right targets (Invisibility: one more for each slot level)', r.kinds);
  ok(/2d4\[3,3\] \+4 = 10 Temporary/.test(r.fl.l) && r.t1 === 10 && r.t3 === 20 && r.t4 === 20 && /don't add up/.test(r.again.l), 'False Life: 2d4+4 Temporary Hit Points, +5 for each slot level, never added to what you have', [r.fl.l, r.t1, r.t3, r.t4]);
  ok(r.tAg === 10 && /Armor of Agathys: Ogre takes 10 Cold/.test(r.hit) && r.foeTook === 10, 'Armor of Agathys (level 2 slot): 10 Temporary Hit Points, and 10 Cold damage to the ogre that hits in melee', [r.tAg, r.foeTook, r.hit]);
  ok(r.tAfter === 0 && !/Agathys/.test(r.effAfter) && /Armor of Agathys ends/.test(r.hit) && r.foeTook2 === 0, 'it ends when the Temporary Hit Points are gone', [r.tAfter, r.effAfter, r.foeTook2]);
  ok(r.tV === 60 && r.tB === 60, 'Power Word Fortify shares 120 Temporary Hit Points among those chosen', [r.tV, r.tB, r.pwf.l]);

  // ---------- 3. Invisibility ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(5); TT.rig(0.5);
    out.inv = TT.cast('Invisibility', [TT.vex]); out.c1 = TT.conds(); out.conc = S.concentration && [S.concentration.spell, S.concentration.rounds];
    let m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.vex); out.foeAtk = TT.log(m0);
    Battle.turn().action = false; m0 = TT.mark(); S.targetId = es[0].id; rollAttack(77); await settled(); out.atk = TT.log(m0); out.c2 = TT.conds(); out.conc2 = S.concentration;
    out.inv2 = TT.cast('Invisibility', [TT.vex]); out.fb = TT.cast('Fire Bolt', [es[0].id]); out.c3 = TT.conds();
    out.g = TT.cast('Greater Invisibility', [TT.vex]); Battle.turn().action = false; rollAttack(77); await settled(); out.c4 = TT.conds(); TT.cast('Fire Bolt', [es[0].id]); out.c5 = TT.conds();
    Spells.endConcentration('test'); out.c6 = TT.conds();
    // on an ally: the caster keeps acting, the ally stays unseen until the spell ends
    out.ally = TT.cast('Invisibility', [TT.bram]); out.b1 = Object.keys(memberById(TT.bram).data.conditions || {}).join(); TT.cast('Fire Bolt', [es[0].id]); out.b2 = Object.keys(memberById(TT.bram).data.conditions || {}).join();
    Spells.endConcentration('test'); out.b3 = Object.keys(memberById(TT.bram).data.conditions || {}).join();
    TT.rig(null); return out;
  });
  ok(r.c1 === 'invisible' && r.conc && r.conc[0] === 'Invisibility' && r.conc[1] === 600 && /Disadvantage: can't see the target/.test(r.foeAtk), 'Invisibility: Invisible, concentration for up to an hour, attacks against the caster have Disadvantage', [r.c1, r.conc, r.foeAtk]);
  ok(/Advantage: unseen attacker/.test(r.atk) && /Invisibility ends/.test(r.atk) && r.c2 === '' && r.conc2 === null, 'the attack is made with Advantage, then the spell ends', r.atk);
  ok(r.c3 === '', 'casting a spell ends it too', r.c3);
  ok(r.c4 === 'invisible' && r.c5 === 'invisible' && r.c6 === '', 'Greater Invisibility stays through attacks and spells, until concentration ends', [r.c4, r.c5, r.c6]);
  ok(r.b1 === 'invisible' && r.b2 === 'invisible' && r.b3 === '', 'cast on an ally: the ally stays Invisible while the caster acts, and it ends with the concentration', [r.b1, r.b2, r.b3]);

  // ---------- 4. Mirror Image ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(5);
    TT.rig(0.999); out.mi = TT.cast('Mirror Image'); let hp0 = TT.hp(), m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.vex); out.a1 = TT.log(m0); out.took1 = hp0 - TT.hp(); out.left = (S.effects.find(e => e.name === 'Mirror Image') || {}).images;
    // d20 19 (a hit), then every d6 a 1: the attack lands
    let k = 0; Math.random = () => (k++ === 0 ? 0.92 : 0.001); hp0 = TT.hp(); m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.vex); out.a2 = TT.log(m0); out.took2 = hp0 - TT.hp(); out.left2 = (S.effects.find(e => e.name === 'Mirror Image') || {}).images;
    TT.rig(0.999); enemyAttack(es[0].id, 0, TT.vex); enemyAttack(es[0].id, 0, TT.vex); out.gone = TT.effs(); hp0 = TT.hp(); enemyAttack(es[0].id, 0, TT.vex); out.took3 = hp0 - TT.hp();
    TT.rig(0.001); $('charHP').value = 60; TT.cast('Mirror Image'); hp0 = TT.hp(); m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.vex); out.miss = TT.log(m0);
    TT.rig(null); return out;
  });
  ok(/Mirror Image: d6 \[6, 6, 6\]: a duplicate is hit instead/.test(r.a1) && r.took1 === 0 && r.left === 2, 'Mirror Image: a hit strikes a duplicate (a 3 or higher on any d6), no damage, two left', [r.a1, r.took1, r.left]);
  ok(/no 3 or higher/.test(r.a2) && r.took2 > 0 && r.left2 === 2, 'all d6s under 3: the attack hits the caster and no duplicate is lost', [r.a2, r.took2]);
  ok(r.gone === '' && r.took3 > 0, 'after the third duplicate the spell is over', [r.gone, r.took3]);
  ok(/MISS/.test(r.miss) && !/Mirror Image/.test(r.miss), 'a miss rolls no d6', r.miss);

  // ---------- 5. Death Ward, Stoneskin, Protection from Energy ----------
  r = await ev(async () => {
    const out = {}; TT.fight(5); TT.rig(0.5);
    out.dw = TT.cast('Death Ward', [TT.vex]); $('charHP').value = 5; let m0 = TT.mark(); damagePlayer(200, 'a test'); out.dwl = TT.log(m0); out.hp1 = TT.hp(); out.eff1 = TT.effs();
    m0 = TT.mark(); damagePlayer(5, 'a test'); out.hp2 = TT.hp();
    $('charHP').value = 60; S.conditions = {}; S.deathSaves = { successes: 0, failures: 0 };
    out.before = FX.incoming([{ amount: 10, type: 'bludgeoning' }, { amount: 10, type: 'fire' }], { attack: true }).total;
    S.inventory.push({ id: 7702, name: 'Diamond dust', qty: 5 }, { id: 7703, name: 'Diamond', qty: 2 });      // the materials Stoneskin, Greater Restoration and Revivify consume (js/components.js)
    out.st = TT.cast('Stoneskin', [TT.vex]); out.stone = FX.incoming([{ amount: 10, type: 'bludgeoning' }, { amount: 10, type: 'fire' }], { attack: true }).total;
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const bs = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; const f = bs.find(x => /Fire/.test(x.textContent)); if (f) f.click(); }, 5);
    out.pe = TT.cast('Protection from Energy', [TT.vex]); await settled(); clearInterval(t); out.effs = TT.effs();
    out.fire = FX.incoming([{ amount: 10, type: 'bludgeoning' }, { amount: 10, type: 'fire' }], { attack: true }).total;
    Spells.endConcentration('test'); out.after = FX.incoming([{ amount: 10, type: 'bludgeoning' }, { amount: 10, type: 'fire' }], { attack: true }).total;
    TT.rig(null); return out;
  });
  ok(/Death Ward/.test(r.dwl) && r.hp1 === 1 && !/Death Ward/.test(r.eff1) && r.hp2 === 0, 'Death Ward: 1 Hit Point instead of 0, once', [r.dwl, r.hp1, r.hp2]);
  ok(r.before === 20 && r.stone === 15, 'Stoneskin halves Bludgeoning, Piercing and Slashing damage', [r.before, r.stone, r.st.l]);
  ok(r.fire === 15 && r.effs === 'Protection from Energy' && r.after === 20, 'Protection from Energy asks for a type and halves it; both end with concentration', [r.fire, r.effs, r.after]);

  // ---------- 6. cures ----------
  r = await ev(async () => {
    const out = {}; TT.fight(5); TT.rig(0.5);
    S.conditions.poisoned = { source: 'x' }; out.lr = TT.cast('Lesser Restoration', [TT.vex]); out.c1 = TT.conds();
    out.none = TT.cast('Lesser Restoration', [TT.vex]);
    S.conditions.poisoned = { source: 'x' }; S.conditions.blinded = { source: 'x' };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const f = [...document.querySelectorAll('#modalContent .modal-choice-btn')].find(x => /Blinded/.test(x.textContent)); if (f) f.click(); }, 5);
    TT.cast('Lesser Restoration', [TT.vex]); await settled(); clearInterval(t); out.c2 = TT.conds(); S.conditions = {};
    memberById(TT.bram).data.conditions = { paralyzed: { source: 'x' } }; out.ally = TT.cast('Lesser Restoration', [TT.bram]); out.bc = Object.keys(memberById(TT.bram).data.conditions).join();
    S.exhaustion = 2; out.gr = TT.cast('Greater Restoration', [TT.vex]); await settled(); out.exh = parseInt(S.exhaustion);
    S.exhaustion = 0; S.conditions.charmed = { source: 'x' }; TT.cast('Greater Restoration', [TT.vex]); out.c3 = TT.conds();
    // Revivify on a fallen ally
    const d = memberById(TT.bram).data; d.hp = '0'; d.deathSaves = { successes: 0, failures: 3 }; d.conditions = { unconscious: { source: '0 HP' } };
    const i = Spells.info(S.spells.find(x => x.name === 'Revivify')); out.dead = memberDead(memberById(TT.bram));
    out.rev = TT.cast('Revivify', [TT.bram]); out.bhp = memberById(TT.bram).data.hp; out.bds = memberById(TT.bram).data.deathSaves.failures; out.bcond = Object.keys(memberById(TT.bram).data.conditions).join();
    out.alive = TT.cast('Revivify', [TT.bram]); out.gems = S.inventory.filter(x => /^Diamond/.test(x.name)).map(x => x.qty).join();
    if (S.combat.active) endCombat(); Battle.allyPicker(TT.ids['Revivify']); d.hp = '0'; d.deathSaves = { successes: 0, failures: 3 }; closeModal(); Battle.allyPicker(TT.ids['Revivify']); out.picker = [...document.querySelectorAll('#modalContent .ally-pick')].length; closeModal();
    Battle.allyPicker(TT.ids['Bless']); out.pickerBless = [...document.querySelectorAll('#modalContent .ally-pick')].length; if ($('modalOverlay').style.display === 'flex') closeModal();
    d.hp = '60'; d.deathSaves = { successes: 0, failures: 0 };
    TT.rig(null); return out;
  });
  ok(/no longer Poisoned/.test(r.lr.l) && r.c1 === '' && /nothing for the app to end/.test(r.none.l), 'Lesser Restoration ends Poisoned; with nothing to end it says so', [r.lr.l, r.none.l]);
  ok(r.c2 === 'poisoned', 'with two conditions it asks which one (Blinded picked, Poisoned stays)', r.c2);
  ok(/Bram is no longer Paralyzed/.test(r.ally.l) && r.bc === '', 'it works on an ally', [r.ally.l, r.bc]);
  ok(r.exh === 1 && r.c3 === '', 'Greater Restoration takes off one Exhaustion level, or ends Charmed', [r.exh, r.c3]);
  ok(r.dead && /returns to life with 1 Hit Point/.test(r.rev.l) && r.bhp === '1' && r.bds === 0 && r.bcond === '' && /not dead/.test(r.alive.l) && r.gems === '2', 'Revivify brings a dead ally back with 1 Hit Point', [r.rev.l, r.bhp, r.alive.l]);
  ok(r.picker === 2 && r.pickerBless === 0, 'the dead ally can be picked for Revivify, and for nothing else', [r.picker, r.pickerBless]);

  // ---------- 7 and 8: Misty Step, how long concentration lasts ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(5); es[0].dist = 40; TT.rig(0.5);
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const f = [...document.querySelectorAll('#modalContent .modal-choice-btn')][0]; if (f) f.click(); }, 5);
    const mv = Battle.turn().move, m0 = TT.mark(); out.ms = TT.cast('Misty Step'); await settled(); clearInterval(t); out.l = TT.log(m0); out.d = es.map(e => e.dist).join(); out.moved = Battle.turn().move - mv; out.dis = !!Battle.turn().disengaged;
    out.hm = TT.cast("Hunter's Mark", [es[0].id]); out.rounds = S.concentration && S.concentration.rounds;
    TT.rig(null); endCombat(); S.enemies = [];
    return out;
  });
  ok(/Misty Step: moves 30 ft toward Ogre/.test(r.l) && r.d === '10,5' && r.moved === 0 && !/Opportunity Attack:|makes an Opportunity|provokes/i.test(r.l) && !r.dis, 'Misty Step: 30 feet toward the chosen foe, no movement spent, no Opportunity Attack from the ogre next to you', [r.l, r.d, r.moved]);
  ok(r.rounds === 600, "a spell that lasts up to 1 hour (Hunter's Mark) keeps its concentration for 600 rounds, not 10", r.rounds);


  // ---------- 9. Weapon spells: Shillelagh, Magic Weapon, True Strike ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(5); const e = es[0]; S.targetId = e.id;
    let id = 9500; ['Shillelagh', 'Magic Weapon', 'True Strike', 'Hex', "Hunter's Mark", 'Heroism', 'Aid', 'Mage Armor', 'Barkskin', 'Longstrider'].forEach(nm => { const d = SRDEngine.findSpell(nm); S.spells.push({ id: ++id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }); TT.ids[nm] = id; });
    for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0;
    const first = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = document.querySelector('#modalContent .modal-choice-btn'); if (b) b.click(); }, 5);
    TT.castW = async (nm, targets, o) => { const t = first(); const m0 = TT.mark(); const tn = Battle.turn(); tn.action = false; tn.bonus = false; tn.slotSpell = false; const r = castSpell(TT.ids[nm], Object.assign({ targets: targets || [] }, o || {})); await settled(); clearInterval(t); return { r, l: TT.log(m0) }; };
    S.weapons = [{ id: 77, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }];
    const used = () => S.spellSlots[2].used;
    out.noClub = await TT.castW('Shillelagh'); out.effNo = TT.effs();
    S.weapons.push({ id: 78, name: 'Quarterstaff', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }, { id: 79, name: 'Longsword +1', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    out.p0 = FX.attackPreview(S.weapons[1]); out.sh = await TT.castW('Shillelagh'); out.p1 = FX.attackPreview(S.weapons[1]); out.dag1 = FX.attackPreview(S.weapons[0]);
    out.mw = await TT.castW('Magic Weapon', [TT.vex], { slot: 4 }); out.dag2 = FX.attackPreview(S.weapons[0]); out.mwEff = (S.effects.find(x => x.name === 'Magic Weapon') || {}).plus;
    S.weapons = [S.weapons[2]]; const u0 = used(); out.mwNone = await TT.castW('Magic Weapon', [TT.vex]); out.mwSpent = used() - u0;
    S.weapons = [{ id: 77, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }]; S.effects = [];
    TT.rig(0.7); Battle.turn().attacks = 0; out.ts = await TT.castW('True Strike', [e.id]); out.tsAfter = FX.attackPreview(S.weapons[0]); out.tsTurn = [Battle.turn().action, Battle.turn().attacks];
    es.forEach(x => { x.dist = 300; }); Battle.turn().move = 30; out.far = await TT.castW('True Strike', [e.id]); es.forEach(x => { x.dist = 5; });
    TT.rig(null); return out;
  });
  ok(r.noClub.r === false && /needs a Club or Quarterstaff/.test(r.noClub.l) && r.effNo === '', 'Shillelagh without a Club or Quarterstaff is refused', r.noClub.l);
  ok(r.p0.ability === 'str' && r.p0.toHit === 4 && r.p1.ability === 'int' && r.p1.toHit === 7 && /^1d10\+3 /.test(r.p1.dmg) && r.dag1.toHit === 6, 'Shillelagh: the staff attacks with the spellcasting ability and a d10 at level 9; other weapons are unchanged', [r.p0, r.p1, r.dag1.toHit]);
  ok(r.mwEff === 2 && r.dag2.toHit === 8 && /^1d4\+4 /.test(r.dag2.dmg), 'Magic Weapon with a level 4 slot: +2 to hit and damage on the chosen weapon', [r.mw.l, r.dag2]);
  ok(r.mwNone.r === false && r.mwSpent === 0 && /no nonmagical weapon/.test(r.mwNone.l), 'Magic Weapon is refused, and no slot is spent, when the only weapon is already magic', r.mwNone.l);
  ok(/Dagger → Ogre/.test(r.ts.l) && /\+7 = /.test(r.ts.l) && /True Strike: INT/.test(r.ts.l) && /1d6\[\d\] Radiant \(True Strike\)/.test(r.ts.l) && r.tsAfter.toHit === 6 && r.tsTurn[0] === true && r.tsTurn[1] === 0, 'True Strike: one weapon attack with the spellcasting ability and +1d6 Radiant at level 9; it takes the action and gives no Extra Attack; the weapon is normal again afterwards', [r.ts.l, r.tsAfter.toHit, r.tsTurn]);
  ok(r.far.r === false && /no weapon in hand reaches/.test(r.far.l), 'True Strike is refused when no weapon can reach the target', r.far.l);

  // ---------- 10. Hex and Hunter's Mark ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(5); const [e, e2] = es; S.targetId = e.id; S.fx.mark = null; for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0;
    TT.rig(0.7);
    out.pv = Spells.preview(S.spells.find(x => x.name === 'Hex'), e.id);
    const h0 = e.hp; out.hex = await TT.castW('Hex', [e.id]); out.castDmg = h0 - e.hp; out.eff = (e.effects || []).map(x => x.name).join();
    let m0 = TT.mark(); rollAttack(77); out.wHit = TT.log(m0);
    m0 = TT.mark(); out.fb = await TT.castW('Fire Bolt', [e.id]);
    out.ex0 = FX.extraActions().map(x => x.name).join(); e.hp = 0; S.targetId = e2.id; const ex = FX.extraActions(); out.ex1 = ex.map(x => x.name).join();
    const mv = ex.find(x => x.name === 'Move Hex'); m0 = TT.mark(); if (mv) mv.run(); out.moved = (e2.effects || []).map(x => x.name).join(); out.mvLog = TT.log(m0); out.ex2 = FX.extraActions().map(x => x.name).join();
    out.hm = await TT.castW("Hunter's Mark", [e2.id]); out.hexGone = (e2.effects || []).length; out.mark = S.fx.mark === e2.id; out.conc = S.concentration && S.concentration.spell; out.rounds = S.concentration && S.concentration.rounds;
    m0 = TT.mark(); rollAttack(77); out.hmHit = TT.log(m0);
    Spells.endConcentration('test'); out.markAfter = S.fx.mark; m0 = TT.mark(); rollAttack(77); out.plain = TT.log(m0);
    out.noT = (() => { S.targetId = null; const m = TT.mark(); const tn = Battle.turn(); tn.bonus = false; tn.slotSpell = false; const u = S.spellSlots[1].used; const r = castSpell(TT.ids['Hex'], { targets: [] }); return [r, S.spellSlots[1].used - u, TT.log(m)]; })();
    TT.rig(null); return out;
  });
  ok(r.pv === null && r.castDmg === 0 && r.eff === 'Hex', 'casting Hex deals no damage by itself: it puts the curse on the target', [r.pv, r.castDmg, r.eff]);
  ok(/1d6\[\d\] Necrotic \(Hex\)/.test(r.wHit) && /1d6\[\d\] Necrotic \(Hex\)/.test(r.fb.l), 'Hex adds 1d6 Necrotic to weapon hits and spell attack hits', [r.wHit, r.fb.l]);
  ok(!/Move Hex/.test(r.ex0) && /Move Hex/.test(r.ex1) && r.moved === 'Hex' && /Hex moves to/.test(r.mvLog) && !/Move Hex/.test(r.ex2), 'when the cursed foe drops, a Move Hex Bonus Action curses the next target', [r.ex0, r.ex1, r.moved]);
  ok(r.hexGone === 0 && r.mark && /Hunter/.test(r.conc) && r.rounds === 600 && /Hunter's Mark\)/.test(r.hmHit), "Hunter's Mark (the spell) marks the target for an hour and adds its damage to weapon hits; Hex ended with the new concentration", [r.conc, r.rounds, r.hmHit]);
  ok(r.markAfter === null && !/Hunter's Mark|Hex/.test(r.plain), 'the mark ends with concentration', [r.markAfter, r.plain]);
  ok(!r.noT[0] && r.noT[1] === 0 && /needs a target/.test(r.noT[2]), 'Hex without a target is refused and spends no slot', r.noT);

  // ---------- 11. Mage Armor, Barkskin, Longstrider, Heroism, Aid ----------
  r = await ev(async () => {
    const out = {}; TT.fight(5); for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0;
    out.ac0 = FX.ac(); out.ma0 = await TT.castW('Mage Armor', [TT.vex]); out.acArmored = FX.ac(); S.effects = [];
    $('charAC').value = 12; S.armor = 'none'; FX.invalidate(); out.acBare = FX.ac(); await TT.castW('Mage Armor', [TT.vex]); out.acMage = FX.ac();
    await TT.castW('Barkskin', [TT.vex]); out.acBark = FX.ac(); S.effects = [];
    out.sp0 = FX.speed(); await TT.castW('Longstrider', [TT.vex]); out.sp1 = FX.speed(); S.effects = [];
    $('charAC').value = 16; S.armor = ''; FX.invalidate();
    out.her = await TT.castW('Heroism', [TT.vex]); setCondition('frightened', true, 'a test', null, true); out.fr = !!S.conditions.frightened;
    let m0 = TT.mark(); startOfPlayerTurn(); out.temp = TT.temp(); out.herLog = TT.log(m0); Spells.endConcentration('test'); out.herEnd = TT.effs();
    out.hp0 = [TT.hp(), parseInt($('charMaxHP').value)]; out.aid = await TT.castW('Aid', [TT.vex, TT.bram], { slot: 3 }); out.hp1 = [TT.hp(), parseInt($('charMaxHP').value)];
    const bd = memberById(TT.bram).data; out.bram1 = [parseInt(bd.hp), parseInt(bd.maxHp)];
    await TT.castW('Aid', [TT.vex]); out.hp2 = [TT.hp(), parseInt($('charMaxHP').value)];                 // cast again at level 2: +5 replaces +10
    saveNow(); out.saved = (JSON.parse(JSON.stringify(gatherCharData({ log: false }))).fx || {}).aid;
    S.effects = S.effects.filter(x => x.name !== 'Aid'); m0 = TT.mark(); startOfPlayerTurn(); out.hp3 = [TT.hp(), parseInt($('charMaxHP').value)]; out.endLog = TT.log(m0);
    bd.effects = []; SpellFX.sweep(); out.bram2 = [parseInt(bd.hp), parseInt(bd.maxHp)];
    return out;
  });
  ok(r.ac0 === 16 && r.acArmored === 16 && r.acBare === 12 && r.acMage === 15, 'Mage Armor: AC 13 + DEX without armor, nothing while wearing armor', [r.ac0, r.acArmored, r.acBare, r.acMage]);
  ok(r.acBark === 17, 'Barkskin: AC 17 when it would be lower', r.acBark);
  ok(r.sp1 === r.sp0 + 10, 'Longstrider: +10 feet of Speed', [r.sp0, r.sp1]);
  ok(!r.fr && r.temp === 3 && /Heroism/.test(r.herLog) && r.herEnd === '', "Heroism: can't be Frightened, Temporary Hit Points equal to the spellcasting modifier at the start of each turn, gone with concentration", [r.fr, r.temp, r.herLog]);
  ok(r.hp1[0] === r.hp0[0] + 10 && r.hp1[1] === r.hp0[1] + 10 && r.bram1[1] === 70 && r.hp2[1] === r.hp0[1] + 5 && r.saved === 5, 'Aid with a level 3 slot: +10 to the maximum and to Hit Points for each target; cast again it replaces, never stacks; it is saved with the sheet', [r.hp0, r.hp1, r.bram1, r.hp2, r.saved]);
  ok(r.hp3[1] === r.hp0[1] && r.hp3[0] <= r.hp3[1] && /Aid ends/.test(r.endLog) && r.bram2[1] === 60 && r.bram2[0] <= 60, 'when Aid ends the maximum comes back down, on a companion too', [r.hp3, r.bram2, r.endLog]);


  // ---------- 12. Fly, Darkness, Fog Cloud ----------
  r = await ev(async () => {
    const out = {}; let id = 9600; ['Fly', 'Darkness', 'Fog Cloud', 'Silence', 'Dispel Magic', 'Thunderwave'].forEach(nm => { const d = SRDEngine.findSpell(nm); S.spells.push({ id: ++id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }); TT.ids[nm] = id; });
    const es = TT.fight(5); const [e, e2] = es; S.targetId = e.id; for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0;
    S.weapons = [{ id: 77, name: 'Shortsword', ability: 'dex', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'melee' }];
    TT.pickN = n => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = document.querySelectorAll('#modalContent .modal-choice-btn'); if (b.length) b[Math.min(n, b.length - 1)].click(); }, 5);
    TT.castZ = async (nm, targets, n, o) => { const t = TT.pickN(n); const m0 = TT.mark(); const tn = Battle.turn(); tn.action = false; tn.bonus = false; tn.slotSpell = false; const r = castSpell(TT.ids[nm], Object.assign({ targets: targets || [] }, o || {})); await settled(); clearInterval(t); return { r, l: TT.log(m0) }; };
    out.sp0 = FX.speed(); await TT.castW('Fly', [TT.vex]); out.sp1 = FX.speed(); Spells.endConcentration('test'); out.sp2 = FX.speed();
    TT.rig(0.6);
    out.dark = await TT.castZ('Darkness', [e.id], 0);                                   // only the foe
    out.lv = [Light.level(e), Light.level(e2), Light.level(TT.vex)]; out.cant = Light.blocker(TT.vex, e); out.foeSees = Light.blocker(e, TT.vex);
    let m0 = TT.mark(); Battle.turn().action = false; rollAttack(77); out.atk = TT.log(m0);
    m0 = TT.mark(); enemyAttack(e.id, 0, TT.vex); out.foeAtk = TT.log(m0);
    $('charSenses').value = "Devil's Sight 120 ft."; out.devil = Light.blocker(TT.vex, e); $('charSenses').value = '';
    Spells.endConcentration('test'); out.after = [Light.level(e), !!e.magicDark, Light.blocker(TT.vex, e)];
    out.fog = await TT.castZ('Fog Cloud', [e.id, e2.id], 1);                             // these foes and Vex
    out.lvF = [Light.level(e), Light.level(e2), Light.level(TT.vex), Light.level(TT.bram)];
    $('charSenses').value = "Devil's Sight 120 ft."; out.devilFog = !!Light.blocker(TT.vex, e); $('charSenses').value = '';
    m0 = TT.mark(); Battle.turn().action = false; Battle.turn().attacks = 0; rollAttack(77); out.atkF = TT.log(m0);
    Light.set(e2.id, 'bright'); Spells.endConcentration('test'); out.afterF = [Light.level(e), Light.level(e2), Light.own(e2), Light.level(TT.vex)]; Light.set(e2.id, '');
    TT.rig(null); return out;
  });
  ok(r.sp1 === 60 && r.sp2 === r.sp0, 'Fly: a Fly Speed of 60 feet while the spell lasts', [r.sp0, r.sp1, r.sp2]);
  ok(r.lv.join() === 'heavy,bright,bright' && /heavily obscured/.test(r.cant) && r.foeSees === null, 'Darkness on a foe: it is heavily obscured, the others are not', [r.lv, r.cant, r.foeSees]);
  ok(/Disadvantage/.test(r.atk) && /can't see the target/.test(r.atk) && /Advantage/.test(r.foeAtk) && /unseen attacker/.test(r.foeAtk), "attacks follow from who can see whom: Disadvantage against the unseen foe, Advantage for its own attacks", [r.atk, r.foeAtk]);
  ok(r.devil === null && r.devilFog === true, "Devil's Sight sees into the Darkness spell, not into fog", [r.devil, r.devilFog]);
  ok(r.after[0] === 'bright' && r.after[1] === false && r.after[2] === null, 'the darkness is gone when Concentration ends', r.after);
  ok(r.lvF.join() === 'heavy,heavy,heavy,bright' && /cancel out/.test(r.atkF), 'Fog Cloud with the caster inside: nobody sees anybody, Advantage and Disadvantage cancel out', [r.lvF, r.atkF]);
  ok(r.afterF.join() === 'bright,bright,bright,bright', 'a creature taken out of the fog by hand keeps its own light when the spell ends', r.afterF);

  // ---------- 13. Silence ----------
  r = await ev(async () => {
    const out = {}; if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; S.effects = []; S.concentration = null; $('charHP').value = 60; P.autoMonsters = false;
    const mage = TT.foe('Mage'), ogre = TT.foe('Ogre'); TT.rig(null); startCombat(); [mage, ogre].forEach(x => { x.dist = 30; }); clearTimeout(autoTimer);
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.vex); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== TT.vex) switchMember(TT.vex, true); for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0;
    const plans = (Monsters.casting(mage) || { spells: [] }).spells.filter(x => x.plan); out.spell = plans.length ? plans[0].plan.name : '';
    mage.reacted = true;                                                               // its Counterspell (js/monsters.js counterHero) is spent: this case is about Silence
    out.sil = await TT.castZ('Silence', [mage.id], 1);                                  // the Mage and Vex
    out.foe = [(mage.effects || []).map(x => x.name).join(), !!(mage.conditions || {}).deafened, (ogre.effects || []).length];
    out.me = [TT.effs(), !!S.conditions.deafened];
    let m0 = TT.mark(); TT.rig(0.5); Monsters.use(mage.id, out.spell, [TT.vex]); out.mageCast = TT.log(m0);
    m0 = TT.mark(); enemyAttack(mage.id, 0, TT.vex); out.mageHits = /To hit/.test(TT.log(m0));
    out.fb = TT.cast('Fire Bolt', [mage.id]);
    out.thunder = FX.incoming([{ amount: 10, type: 'thunder' }, { amount: 4, type: 'fire' }], { attack: false }).total;
    await settled(); out.chip = [...document.querySelectorAll('#battle .bt-leave')].length;
    const before = [(mage.effects || []).length, !!(mage.conditions || {}).deafened]; SpellFX.leave(String(mage.id)); out.left = [before.join(), (mage.effects || []).length, !!(mage.conditions || {}).deafened, TT.effs()];
    m0 = TT.mark(); Monsters.use(mage.id, out.spell, [TT.vex]); out.mageCast2 = TT.log(m0);
    Spells.endConcentration('test');
    out.end = [(mage.effects || []).length, !!(mage.conditions || {}).deafened, TT.effs(), !!S.conditions.deafened];
    out.fb2 = TT.cast('Fire Bolt', [mage.id]).r;
    TT.rig(null); return out;
  });
  ok(r.spell && r.foe[0] === 'Silence' && r.foe[1] && r.foe[2] === 0 && r.me[0] === 'Silence' && r.me[1], 'Silence: those inside are Deafened, the others are not touched', [r.spell, r.foe, r.me]);
  ok(/magical silence/.test(r.mageCast) && r.mageHits, 'a monster in the silence can not cast its spell with a Verbal component; its weapon attacks still work', r.mageCast);
  ok(!r.fb.r && /magical silence/.test(r.fb.l) && r.thunder === 4, 'a hero in the silence can not cast one either, and takes no Thunder damage', [r.fb.l, r.thunder]);
  ok(r.chip >= 1 && r.left.join('|') === '1,true|0|false|Silence' && !/magical silence/.test(r.mageCast2), 'the x on the effect takes a creature that left the area out of the silence: it can cast again', [r.chip, r.left, r.mageCast2]);
  ok(r.end.join() === '0,false,,false' && r.fb2 === true, 'all of it ends with Concentration', r.end);

  // ---------- 14. Dispel Magic ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(5); const e = es[0]; for (let l = 1; l <= 9; l++) S.spellSlots[l].used = 0;
    const bd = memberById(TT.bram).data; const put = by => { bd.conditions = { paralyzed: { source: e.id, mon: { src: e.id, srcName: e.name, by, grp: 'x' } } }; };
    put('Hold Person'); out.low = await TT.castW('Dispel Magic', [TT.bram]); out.c1 = Object.keys(bd.conditions).join();
    put('Hold Monster'); TT.rig(0.001); out.hard = await TT.castW('Dispel Magic', [TT.bram]); out.c2 = Object.keys(bd.conditions).join();
    TT.rig(0.999); out.hard2 = await TT.castW('Dispel Magic', [TT.bram]); out.c3 = Object.keys(bd.conditions).join();
    put('Hold Monster'); TT.rig(0.001); out.slot5 = await TT.castW('Dispel Magic', [TT.bram], { slot: 5 }); out.c4 = Object.keys(bd.conditions).join();
    bd.conditions = { prone: { source: e.id, mon: { src: e.id, srcName: e.name, by: 'Slam', grp: 'x' } } }; out.none = await TT.castW('Dispel Magic', [TT.bram]); out.c5 = Object.keys(bd.conditions).join(); bd.conditions = {};
    TT.rig(null); return out;
  });
  ok(/Hold Person/.test(r.low.l) && /level 2, ends/.test(r.low.l) && r.c1 === '', 'Dispel Magic ends a spell of its slot level or lower on a companion', [r.low.l, r.c1]);
  ok(/d20\(1\)/.test(r.hard.l) && /DC 15/.test(r.hard.l) && /holds/.test(r.hard.l) && r.c2 === 'paralyzed' && /d20\(20\)/.test(r.hard2.l) && r.c3 === '', 'a higher spell needs a spellcasting ability check against DC 10 + its level', [r.hard.l, r.hard2.l]);
  ok(/level 5, ends/.test(r.slot5.l) && r.c4 === '', 'cast with a higher slot it ends that spell without a check', r.slot5.l);
  ok(/decided by hand/.test(r.none.l) && r.c5 === 'prone', 'a condition that is not from a spell is left alone', [r.none.l, r.c5]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
