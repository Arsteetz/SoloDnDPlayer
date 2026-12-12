// Base-game rules, batch 1 (SRD 5.2.1): weapon proficiency and armor training, the Nick mastery, the Help action.
// Run: node tests/base-rules.test.js
//   1. weapon proficiency from class, multiclass and options   2. armor and Shield training   3. Nick   4. Help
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

  // ---------- 1 and 2: the rules engine ----------
  let r = await ev(() => {
    const F = SRDEngine.features, out = {};
    const d = (cls, more) => Object.assign({ level: 5, className: cls, subClass: '', stats: { str: 16, dex: 16, con: 14, int: 10, wis: 10, cha: 10 }, ac: 14 }, more || {});
    const hit = (cls, weapon, more) => { const p = F.derive(d(cls, more)); const wp = F.weaponProfile(p, { name: weapon, isProf: true }); return [wp.toHit, wp.why.join('; ')]; };
    out.figLong = hit('Fighter', 'Longsword'); out.wizLong = hit('Wizard', 'Longsword'); out.wizDagger = hit('Wizard', 'Dagger');
    out.rogRapier = hit('Rogue', 'Rapier'); out.rogLong = hit('Rogue', 'Longsword'); out.monkShort = hit('Monk', 'Shortsword'); out.monkLong = hit('Monk', 'Longsword');
    out.protector = hit('Cleric', 'Longsword', { choices: { 'Divine Order': 'Protector' } }); out.cleric = hit('Cleric', 'Longsword');
    out.multi = hit('Wizard', 'Longsword', { classes: [{ className: 'Wizard', level: 4 }, { className: 'Fighter', level: 1 }] });
    out.noClass = hit('', 'Longsword'); out.homebrew = hit('Gunslinger', 'Longsword');
    out.boxOff = F.weaponProfile(F.derive(d('Fighter')), { name: 'Longsword', isProf: false }).toHit;
    out.unarmed = F.weaponProfile(F.derive(d('Wizard')), { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', isProf: true }).toHit;
    // armor
    const a = (cls, more) => { const p = F.derive(d(cls, more)); return [p.armorUntrained, p.ac]; };
    out.wizMed = a('Wizard', { armor: 'medium' }); out.cleMed = a('Cleric', { armor: 'medium' }); out.cleHeavy = a('Cleric', { armor: 'heavy' });
    out.prHeavy = a('Cleric', { armor: 'heavy', choices: { 'Divine Order': 'Protector' } }); out.rogLight = a('Rogue', { armor: 'light' });
    out.elven = a('Wizard', { armor: 'medium', inventory: [{ id: 1, name: 'Elven Chain', qty: 1, worn: true }] });
    out.wizShield = a('Wizard', { shield: true, ac: 15 }); out.figShield = a('Fighter', { shield: true, ac: 18, armor: 'heavy' });
    out.wizNone = a('Wizard', { armor: 'none' });
    out.multiArmor = a('Wizard', { armor: 'medium', classes: [{ className: 'Wizard', level: 4 }, { className: 'Cleric', level: 1 }] });
    return out;
  });
  ok(r.figLong[0] === 6 && r.wizLong[0] === 3 && /no proficiency/.test(r.wizLong[1]) && r.wizDagger[0] === 6, 'a Fighter adds the Proficiency Bonus with a Longsword, a Wizard only with a Simple weapon', r);
  ok(r.rogRapier[0] === 6 && r.rogLong[0] === 3 && r.monkShort[0] === 6 && r.monkLong[0] === 3, 'Rogue: Martial weapons with Finesse or Light; Monk: Martial weapons with Light', [r.rogRapier, r.rogLong, r.monkShort, r.monkLong]);
  ok(r.protector[0] === 6 && r.cleric[0] === 3 && r.multi[0] === 6, 'Protector and a Fighter level (multiclass) give Martial weapons', [r.protector, r.cleric, r.multi]);
  ok(r.noClass[0] === 6 && r.homebrew[0] === 6 && r.boxOff === 3 && r.unarmed === 6, 'no class or a homebrew class: nothing is checked; the Prof box can still take it away; Unarmed Strikes are proficient', [r.noClass, r.homebrew, r.boxOff, r.unarmed]);
  ok(r.wizMed[0] === 'medium' && r.cleMed[0] === null && r.cleHeavy[0] === 'heavy' && r.prHeavy[0] === null && r.rogLight[0] === null && r.elven[0] === null && r.wizNone[0] === null && r.multiArmor[0] === null,
    'armor training: class, Protector, a Cleric level, Elven Chain; untrained armor is flagged', r);
  ok(r.wizShield[1] === 13 && r.figShield[1] === 18, 'a Shield without training gives no AC (the AC box loses its +2); a Fighter keeps it', [r.wizShield, r.figShield]);

  // ---------- the sheet: a party of a Fighter, a Wizard and a Cleric ----------
  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, more) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 14, wis: 14, cha: 10 }, saves: {}, spellAbility: cls === 'Wizard' ? 'int' : 'wis', weapons: [], trackers: [] }, more || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Wizard', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.ac = 5; e.fearless = true; return e; };
    TT.fight = (foes, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 5; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: 0, dashes: 0, lightUsed: null, lightExtra: false }); if (S.fx) S.fx.turn = {}; };
    TT.toTurn = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (P.activeId !== id) switchMember(id, true); };
  });

  // ---------- 2. armor without training on the sheet ----------
  r = await ev(() => {
    const out = {}; switchMember(TT.cora, true);
    S.spells = [{ id: 501, name: 'Magic Missile', level: '1', prepared: true }]; S.spellSlots = { 1: { max: 4, used: 0 } };
    S.armor = 'medium'; FX.setArmor('medium'); refreshSheet();
    TT.rig(0.5); let m0 = TT.mark(); quickRoll('dex', true); out.save = TT.log(m0);
    m0 = TT.mark(); quickRoll('int', false, 'arcana'); out.int = TT.log(m0);
    m0 = TT.mark(); out.cast = castSpell(501); out.castLog = TT.log(m0); out.slots = S.spellSlots[1].used;
    S.armor = 'none'; FX.setArmor('none'); refreshSheet();
    m0 = TT.mark(); quickRoll('dex', true); out.save2 = TT.log(m0); TT.rig(null);
    return out;
  });
  ok(/Disadvantage: [^\n]*medium armor without training/.test(r.save) && !/Disadvantage/.test(r.int) && !/Disadvantage/.test(r.save2), 'untrained armor: Disadvantage on a DEX save, not on an INT check; gone without the armor', [r.save, r.int, r.save2]);
  ok(r.cast === false && /can't cast spells while wearing medium armor without training/.test(r.castLog) && r.slots === 0, 'no spells in untrained armor, and no slot is spent', [r.castLog, r.slots]);

  // ---------- 3. Nick ----------
  r = await ev(async () => {
    const out = {}; switchMember(TT.bram, true); S.armor = 'heavy'; FX.setArmor('heavy');
    const setW = (a, b2) => { S.weapons = [{ id: 61, name: a, ability: 'str', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }, { id: 62, name: b2, ability: 'str', dmgDice: '1d6', dmgType: 'Slashing', isProf: true, range: 'melee' }];
      S.inventory = []; S.equip = { v: 1, active: 'melee', sets: { melee: { main: 61, off: 62 }, ranged: { main: null, off: null } }, seenW: [61, 62], seenI: [] }; Equip.ensure(); };
    S.choices['Weapon Mastery'] = ['Dagger', 'Scimitar', 'Handaxe']; FX.invalidate && FX.invalidate();
    setW('Dagger', 'Scimitar');
    TT.fight(['Ogre']); TT.rig(0.6);
    rollAttack(61); const t = Battle.turn(); out.after1 = [t.action, t.attacks, t.lightUsed];
    const bar = Equip.bar().find(x => /^oh:/.test(x.uid)); out.bar = bar && [bar.name, bar.cost, bar.why];
    let m0 = TT.mark(); Equip.offhand(); out.nickLog = TT.log(m0); out.after2 = [Battle.turn().bonus, Battle.turn().lightExtra];
    m0 = TT.mark(); Equip.offhand(); out.again = TT.log(m0);
    // without Nick (two Handaxes: Vex): the Bonus Action
    setW('Handaxe', 'Handaxe'); S.weapons[1].id = 62; TT.fresh();
    rollAttack(61); m0 = TT.mark(); Equip.offhand(); out.vexLog = TT.log(m0); out.vexBonus = Battle.turn().bonus;
    const bar2 = Equip.bar().find(x => /^oh:/.test(x.uid)); out.bar2 = bar2 && [bar2.cost, bar2.why];
    TT.rig(null); endCombat(); return out;
  });
  ok(r.bar && r.bar[0] === 'Off-hand Scimitar (Nick)' && r.bar[1] === 'free' && !r.bar[2], 'Dagger then Scimitar: the off-hand button says Nick and costs nothing', r.bar);
  ok(/Nick: part of the Attack action/.test(r.nickLog) && /Scimitar/.test(r.nickLog) && r.after2[0] === false && r.after2[1] === true, 'the Nick attack keeps the Bonus Action free', [r.nickLog, r.after2]);
  ok(/already made this turn/.test(r.again), 'only once per turn', r.again);
  ok(/Bonus Action\)/.test(r.vexLog) && r.vexBonus === true && r.bar2 && r.bar2[0] === 'bonus' && /already/.test(r.bar2[1] || ''), 'without Nick the extra attack still takes the Bonus Action', [r.vexLog, r.vexBonus, r.bar2]);

  // ---------- 4. Help ----------
  r = await ev(async () => {
    const out = {}; switchMember(TT.bram, true); S.weapons = [{ id: 71, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; S.equip = null; Equip.ensure();
    S.skills = Object.assign({}, S.skills, { athletics: true });
    const es = TT.fight(['Ogre']); const e = es[0];
    Battle.standard('help'); await wait(20);
    out.modal = $('modalOverlay').style.display === 'flex' ? $('modalContent').textContent : '';
    Battle.helpDo('attack'); out.spent = Battle.turn().action; out.eff = (e.effects || []).map(x => x.name);
    TT.rig(0.6); Battle.turn().action = false; let m0 = TT.mark(); rollAttack(71); out.own = TT.log(m0); out.kept = (e.effects || []).some(x => x.help);
    // the ally's attack
    TT.toTurn(TT.cora); S.weapons = [{ id: 72, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }]; S.equip = null; Equip.ensure();
    S.targetId = e.id; m0 = TT.mark(); rollAttack(72); out.ally = TT.log(m0); out.used = (e.effects || []).some(x => x.help);
    m0 = TT.mark(); rollAttack(72); out.ally2 = TT.log(m0);
    // Help with a check
    TT.toTurn(TT.bram); TT.fresh(); Battle.standard('help'); await wait(20);
    $('btHelpAlly').value = String(TT.cora); $('btHelpSkill').value = 'athletics'; Battle.helpDo('check');
    switchMember(TT.cora, true); m0 = TT.mark(); quickRoll('str', false, 'acrobatics'); out.other = TT.log(m0);
    m0 = TT.mark(); quickRoll('str', false, 'athletics'); out.chk = TT.log(m0);
    m0 = TT.mark(); quickRoll('str', false, 'athletics'); out.chk2 = TT.log(m0);
    // ends at the start of Bram's next turn
    switchMember(TT.bram, true); TT.fresh(); Battle.standard('help'); await wait(20); $('btHelpAlly').value = String(TT.cora); $('btHelpSkill').value = 'athletics'; Battle.helpDo('check');
    TT.fresh(); Battle.standard('help'); await wait(20); Battle.helpDo('attack'); out.both = [(e.effects || []).some(x => x.help), ((P.members.find(m => m.id === TT.cora) || {}).data.effects || []).some(x => x.help)];
    nextTurn(); clearTimeout(autoTimer); TT.toTurn(TT.bram);
    out.lapsed = [(e.effects || []).some(x => x.help), ((P.members.find(m => m.id === TT.cora) || {}).data.effects || []).some(x => x.help)];
    // out of reach
    e.dist = 30; TT.fresh(); Battle.standard('help'); await wait(20); out.far = $('modalContent').textContent; closeModal();
    TT.rig(null); endCombat(); return out;
  });
  ok(/Distract Ogre/.test(r.modal) && r.spent === true && r.eff.includes('Help (Bram)'), 'Help asks what it is for, spends the action and marks the foe', [r.modal, r.spent, r.eff]);
  ok(!/Help \(Bram\)/.test(r.own) && r.kept, "the helper's own attack doesn't get it and doesn't use it up", [r.own, r.kept]);
  ok(/Advantage: [^\n]*Help \(Bram\)/.test(r.ally) && !r.used && !/Help/.test(r.ally2), "the ally's next attack has Advantage, once", [r.ally, r.ally2]);
  ok(!/Help/.test(r.other) && /Advantage: [^\n]*Help \(Bram\)/.test(r.chk) && !/Help/.test(r.chk2), 'Help with a check: Advantage on the next check with that skill only, once', [r.other, r.chk, r.chk2]);
  ok(r.both[0] && r.both[1] && r.lapsed[0] === false && r.lapsed[1] === false, "both end at the start of the helper's next turn", [r.both, r.lapsed]);
  ok(/not within 5 feet/.test(r.far), 'a foe more than 5 feet away cannot be distracted', r.far);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(`${n - fails}/${n} passed`); await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('TEST CRASHED', e); process.exit(1); });
