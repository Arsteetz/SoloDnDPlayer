// Wild Shape: the Beast form (js/wildshape.js). Run: node tests/wildshape.test.js
//   1. forms by level      2. taking a form      3. attacks      4. spells      5. leaving      6. save file and party      7. Auto, Beast Spells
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
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms)); TT.drawn = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));   // Battle.render() draws on an animation frame: wait for it
    TT.hero = (name, cls, lvl, x) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '40', maxHp: '40', ac: '14', speed: '30', hitDice: 'd8', autoHP: false,
      stats: { str: 8, dex: 12, con: 14, int: 10, wis: 16, cha: 10 }, saves: {}, spellAbility: cls === 'Druid' ? 'wis' : '', weapons: [], trackers: [] }, x || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(30000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    TT.staff = () => ({ id: 77, name: 'Quarterstaff', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' });
    TT.druid = async lvl => { if (S.combat.active) endCombat(); S.enemies = []; while (P.members.length > 1) removeMember(P.members[P.members.length - 1].id, true); applyCharData(TT.hero('Dru', 'Druid', lvl)); await TT.sync(); S.weapons = [TT.staff()]; S.effects = []; S.concentration = null; TT.dru = P.activeId;
      S.spells = [{ id: 9001, name: 'Cure Wounds', level: '1', prepared: true }, { id: 9002, name: 'Produce Flame', level: 'C', prepared: true }]; for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 4 : 0; S.spellSlots[l].used = 0; } };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; t.slotSpell = false; if (S.fx) S.fx.turn = {}; };
    TT.fight = (foes, dist) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.dru); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== TT.dru) switchMember(TT.dru, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.ws = () => S.trackers.find(t => t.name === 'Wild Shape');
    TT.shape = async name => { useFeature(TT.ws().id); await settled(); const b = [...document.querySelectorAll('#modalContent .modal-choice-btn')].find(x => x.querySelector('strong').textContent === name); if (!b) { const n = document.querySelectorAll('#modalContent .modal-choice-btn').length; if ($('modalOverlay').style.display === 'flex') closeModal(); return 'no ' + name + ' among ' + n; } b.click(); await settled(); return 'ok'; };
    TT.snap = () => ({ ac: FX.ac(), speed: FX.speed(), field: $('charSpeed').value, str: abilMod('str'), dex: abilMod('dex'), con: abilMod('con'), wis: abilMod('wis'), max: $('charMaxHP').value, hp: $('charHP').value, thp: $('charTempHP').value, senses: FX.sensesOf().join(), weapons: S.weapons.map(w => w.name).join(), init: FX.initBonus(), strSave: saveBonus('str'), wisSave: saveBonus('wis') });
  });

  // ---------- 1: which forms a level allows ----------
  let r = await ev(async () => {
    const out = {}; const f = l => WildShape.forms(l), cr = x => x === '1/8' ? 0.125 : x === '1/4' ? 0.25 : x === '1/2' ? 0.5 : +x;
    [2, 4, 8].forEach(l => { const L = f(l); out['l' + l] = [L.length, Math.max(...L.map(x => cr(x.cr))), L.some(x => x.speed.fly > 0), L.every(x => SRDEngine.lookupMonster(x.slug).type === 'Beast')]; });
    out.names = [f(2).some(x => x.name === 'Wolf'), f(2).some(x => x.name === 'Black Bear'), f(4).some(x => x.name === 'Black Bear'), f(4).some(x => x.name === 'Brown Bear'), f(8).some(x => x.name === 'Brown Bear'), f(2).some(x => x.name === 'Giant Bat'), f(8).some(x => x.name === 'Giant Bat')];
    return out;
  });
  ok(r.l2[1] === 0.25 && !r.l2[2] && r.l2[3] && r.l4[1] === 0.5 && !r.l4[2] && r.l8[1] === 1 && r.l8[2], 'level 2: CR 1/4 and no flyers; level 4: CR 1/2; level 8: CR 1 and flyers; Beasts only', [r.l2, r.l4, r.l8]);
  ok(r.names.join() === 'true,false,true,false,true,false,true', 'Wolf at 2, Black Bear at 4, Brown Bear and Giant Bat at 8', r.names);

  // ---------- 2: taking a form ----------
  r = await ev(async () => {
    const out = {}; await TT.druid(5); TT.fight(['Ogre']);
    out.before = TT.snap(); const t = TT.ws(); out.uses0 = [t.max, t.used];
    useFeature(t.id); await settled(); out.modal = [$('modalOverlay').style.display, document.querySelectorAll('#modalContent .modal-choice-btn').length, WildShape.forms().length];
    [...document.querySelectorAll('#modalContent button')].find(b => b.dataset.i === '-1').click(); await settled();
    out.cancel = [t.used, Battle.turn().bonus, WildShape.active(), $('charTempHP').value];
    const m0 = TT.mark(); out.pick = await TT.shape('Black Bear'); out.log = TT.log(m0);
    out.after = TT.snap(); out.spent = [t.used, Battle.turn().bonus]; out.apa = FX.attacksPerAction(); out.hit = S.weapons.map(w => FX.toHit(w));
    out.chip = /🐾 Black Bear form/.test($('battle').textContent); out.bar = [...document.querySelectorAll('#battle button')].map(b => b.textContent).filter(x => /Rend|Quarterstaff|Leave Beast form/.test(x)).map(x => (/Rend|Quarterstaff|Leave Beast form/.exec(x) || [])[0]).join();
    return out;
  });
  ok(r.modal[0] === 'flex' && r.modal[1] === r.modal[2] && r.modal[1] > 20, 'Wild Shape opens the list of forms', r.modal);
  ok(r.cancel.join() === '0,false,false,0' || r.cancel.join() === '0,false,false,', 'Cancel spends nothing', r.cancel);
  ok(r.pick === 'ok' && /takes the form of a Black Bear: AC 11/.test(r.log) && /Temporary|Temp/i.test(r.log), 'picking a form says what it is and gives the Temporary Hit Points', r.log.slice(0, 260));
  ok(r.spent.join() === '1,true' && r.after.thp === '5', 'it spends one use and the Bonus Action; 5 Temporary Hit Points at level 5', [r.spent, r.after.thp]);
  ok(r.before.ac === 14 && r.after.ac === 11, 'Armor Class is the Beast\'s', [r.before.ac, r.after.ac]);
  ok(r.after.field === '30ft, climb 30, swim 30' && r.after.speed === 30, 'Speed is the Beast\'s, with its Climb and Swim Speeds', r.after.field);
  ok(r.before.senses === '' && r.after.senses === 'Darkvision 60 ft', 'senses are the Beast\'s', [r.before.senses, r.after.senses]);
  ok(r.before.str === -1 && r.after.str === 2 && r.after.dex === 1 && r.after.con === 2 && r.after.wis === 3, 'Strength, Dexterity and Constitution are the Beast\'s; Wisdom stays', [r.after.str, r.after.dex, r.after.con, r.after.wis]);
  ok(r.after.strSave === r.before.strSave + 3 && r.after.wisSave === r.before.wisSave, 'saving throws follow', [r.before.strSave, r.after.strSave, r.after.wisSave]);
  ok(r.after.max === r.before.max && r.after.hp === r.before.hp, 'Hit Points stay the druid\'s', [r.before.max, r.after.max, r.after.hp]);
  ok(r.after.weapons === 'Rend' && r.hit.join() === '4' && r.apa === 2, 'the weapon list is the Beast\'s attack at its stat block bonus (+4, not the druid\'s +5), two attacks with Multiattack', [r.after.weapons, r.hit, r.apa]);
  ok(r.chip && /Rend/.test(r.bar) && !/Quarterstaff/.test(r.bar) && /Leave Beast form/.test(r.bar), 'the Battle view shows the form, its attack and Leave Beast form', r.bar);

  // ---------- 3: attacks ----------
  r = await ev(async () => {
    const out = {}; const [ogre] = S.enemies; TT.fresh(); S.targetId = ogre.id; ogre.hp = 200;
    TT.rig(0.7); let m0 = TT.mark(); rollAttack(S.weapons[0].id); out.a1 = TT.log(m0); out.left = Battle.turn().attacks; out.dmg = 200 - ogre.hp;
    m0 = TT.mark(); rollAttack(S.weapons[0].id); out.a2 = TT.log(m0); out.act = [Battle.turn().action, Battle.turn().attacks];
    m0 = TT.mark(); rollAttack(S.weapons[0].id); out.a3 = TT.log(m0);
    // a hit that does more: the Wolf's bite (level 2 form)
    WildShape.enter('wolf'); TT.fresh(); m0 = TT.mark(); rollAttack(S.weapons[0].id); out.wolf = TT.log(m0); out.wolfApa = FX.attacksPerAction();
    // venom: another damage type is rolled with the hit
    WildShape.enter('giant-spider'); TT.fresh(); ogre.hp = 200; TT.rig(0.5); m0 = TT.mark(); rollAttack(S.weapons[0].id); out.spider = TT.log(m0); out.spiderDmg = 200 - ogre.hp; out.spEx = FX.extraActions().map(x => x.name + ':' + x.cost).join();
    m0 = TT.mark(); TT.fresh(); Battle.extra('fx:Beast Web'); out.web = [TT.log(m0), Battle.turn().action];
    // a ranged Beast attack
    WildShape.enter('ape'); out.ape = S.weapons.map(w => [w.name, w.range, JSON.stringify(Range.weaponReach(w))]);
    WildShape.enter('giant-octopus'); out.oct = Range.weaponReach(S.weapons[0]).reach; out.own = S.fx.wild.own.weapons.map(w => w.name).join();
    TT.rig(null); return out;
  });
  ok(/To hit: d20\(15\) \+4 = 19/.test(r.a1) && /Beast form/.test(r.a1) && /1d6\[5\] \+2 = 7 Slashing/.test(r.a1) && r.dmg === 14 - 7 + 0 || r.dmg === 7, 'Rend rolls +4 to hit and 1d6+2 Slashing', r.a1);
  ok(r.left === 1 && r.act.join() === 'true,0' && /already|used|No attack|Action/i.test(r.a3), 'two Rend attacks with one action, not a third', [r.left, r.act, r.a3.slice(0, 80)]);
  ok(/Bite/.test(r.wolf) && /Prone/.test(r.wolf) && r.wolfApa === 1, 'the Wolf\'s Bite notes what else the hit does (Prone)', r.wolf.slice(-160));
  ok(/Piercing/.test(r.spider) && /Poison/.test(r.spider) && r.spiderDmg > 8, 'the Giant Spider\'s Bite adds its Poison damage', [r.spider.slice(0, 260), r.spiderDmg]);
  ok(/Web:action/.test(r.spEx) && /uses Web: Dexterity Saving Throw: DC 13/.test(r.web[0]) && r.web[1] === true, 'its Web is a button that notes the save and spends the action', [r.spEx, r.web[0].slice(0, 120)]);
  ok(r.ape.some(x => x[0] === 'Rock' && x[1] === 'ranged' && /"normal":25,"long":50/.test(x[2])) && r.oct === 10, 'reach and range come from the stat block (Rock 25/50 ft, tentacles 10 ft)', [r.ape, r.oct]);
  ok(r.own === 'Quarterstaff', 'changing from one form to another keeps the druid\'s own weapons', r.own);

  // ---------- 4: spells ----------
  r = await ev(async () => {
    const out = {}; WildShape.leave('test'); TT.fresh();
    S.concentration = { spell: 'Bless', id: 1 }; WildShape.enter('wolf'); out.conc = S.concentration && S.concentration.spell;
    const u0 = S.spellSlots[1].used; let m0 = TT.mark(); out.cast = castSpell(9001, { targets: [TT.dru] }); out.l = TT.log(m0); out.spent = S.spellSlots[1].used - u0;
    m0 = TT.mark(); out.cantrip = castSpell(9002, { targets: [S.enemies[0].id] }); out.l2 = TT.log(m0);
    S.concentration = null; WildShape.leave('test'); TT.fresh(); out.castOwn = castSpell(9001, { targets: [TT.dru] }) !== false && S.spellSlots[1].used - u0;
    return out;
  });
  ok(r.conc === 'Bless', 'Concentration goes on in the form', r.conc);
  ok(r.cast === false && r.spent === 0 && /can't cast Cure Wounds: no spells in Beast form/.test(r.l) && r.cantrip === false, 'no spells in the form, and nothing is spent', [r.l, r.l2]);
  ok(r.castOwn === 1, 'back in their own shape the druid casts again', r.castOwn);

  // ---------- 5: leaving ----------
  r = await ev(async () => {
    const out = {}; TT.fresh(); S.weapons = [TT.staff()]; $('charSpeed').value = '30'; WildShape.enter('black-bear');
    S.weapons.push({ id: 555, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' });
    const m0 = TT.mark(); Battle.extra('fx:Leave Beast form'); out.l = TT.log(m0); out.s = TT.snap(); out.bonus = Battle.turn().bonus; out.wild = !!S.fx.wild; out.ex = FX.extraActions().map(x => x.name).join();
    S.weapons = [TT.staff()];
    // 0 Hit Points
    WildShape.enter('wolf'); let m1 = TT.mark(); $('charHP').value = 0; hpChanged(true); out.zero = [WildShape.active(), /leaves the Wolf form \(0 Hit Points\)/.test(TT.log(m1)), S.weapons.map(w => w.name).join()];
    $('charHP').value = 30; S.conditions = {}; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true);
    // Incapacitated
    WildShape.enter('wolf'); m1 = TT.mark(); setCondition('stunned', true, 'test', null, true); out.stun = [WildShape.active(), /leaves the Wolf form \(Stunned\)/.test(TT.log(m1))]; setCondition('stunned', false, 'test', null, true);
    WildShape.enter('wolf'); setCondition('poisoned', true, 'test', null, true); out.poison = WildShape.active(); setCondition('poisoned', false, 'test', null, true);
    // Wild Shape again: another form, another use
    TT.fresh(); const t = TT.ws(); const u0 = t.used; out.again = await TT.shape('Cat'); out.cat = [S.fx.wild.name, t.used - u0, S.fx.wild.own.weapons.map(w => w.name).join(), $('charSpeed').value];
    // no uses left
    t.used = t.max; TT.fresh(); m1 = TT.mark(); useFeature(t.id); await settled(); out.none = [$('modalOverlay').style.display, TT.log(m1), S.fx.wild.name]; if ($('modalOverlay').style.display === 'flex') closeModal();
    // Long Rest
    endCombat(); m1 = TT.mark(); takeLongRest(); await settled(); out.rest = [WildShape.active(), /leaves the Cat form \(Long Rest\)/.test(TT.log(m1)), S.weapons.map(w => w.name).join(), $('charSpeed').value];
    return out;
  });
  ok(/leaves the Black Bear form \(by choice\)/.test(r.l) && !r.wild && r.bonus === true, 'Leave Beast form is a Bonus Action', [r.l, r.bonus]);
  ok(r.s.weapons === 'Quarterstaff,Dagger' && r.s.field === '30' && r.s.ac === 14 && r.s.str === -1 && r.s.senses === '' && !/Leave/.test(r.ex), 'the druid\'s weapons, Speed, Armor Class and Strength are back; a weapon added meanwhile stays', r.s);
  ok(r.zero.join() === 'false,true,Quarterstaff', 'dropping to 0 Hit Points ends the form', r.zero);
  ok(r.stun.join() === 'false,true' && r.poison === true, 'so does being Incapacitated (Stunned); Poisoned does not', [r.stun, r.poison]);
  ok(r.again === 'ok' && r.cat.join('|') === 'Cat|1|Quarterstaff|40ft, climb 40', 'Wild Shape again changes the form for another use', r.cat);
  ok(r.none[0] !== 'flex' && /No Wild Shape left/.test(r.none[1]) && r.none[2] === 'Cat', 'with no uses left it is refused without the list', r.none);
  ok(r.rest.join('|') === 'false|true|Quarterstaff|30', 'a Long Rest ends the form', r.rest);

  // ---------- 6: the save file and the party ----------
  r = await ev(async () => {
    const out = {}; await TT.druid(5); WildShape.enter('black-bear');
    const d = JSON.parse(JSON.stringify(gatherCharData({ log: false }))); out.saved = [d.fx.wild.slug, d.weapons.map(w => w.name).join(), d.fx.wild.own.weapons.map(w => w.name).join(), d.speed, d.stats.str];
    applyCharData(TT.hero('Other', 'Fighter', 3)); out.other = [WildShape.active(), abilMod('str')];
    applyCharData(d); await settled(); out.back = [WildShape.active(), FX.ac(), abilMod('str'), S.weapons.map(w => w.name).join()];
    WildShape.leave('test'); out.left = [S.weapons.map(w => w.name).join(), $('charSpeed').value, FX.ac()];
    // a second character: the druid's card and numbers when someone else is on screen
    WildShape.enter('black-bear'); saveNow(); addAlly(); applyCharData(TT.hero('Bram', 'Fighter', 5, { stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } }), { keepShared: true }); await TT.sync(); saveNow();
    TT.bram = P.activeId; out.bram = [WildShape.active(), abilMod('str'), FX.attacksPerAction()];
    out.druOf = [FX.acOf(TT.dru), FX.sensesOf(TT.dru).join(), WildShape.chipHTML(TT.dru).includes('Black Bear form'), WildShape.chipHTML(TT.bram)];
    TT.foe('Ogre'); P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); await TT.drawn(); await settled(); out.card = (/🐾 Black Bear form/.exec($('battle').textContent) || [''])[0]; out.cards = document.querySelectorAll('#battle .bt-pc-body').length; endCombat(); S.enemies = [];
    switchMember(TT.dru, true); out.again = [WildShape.active(), FX.ac(), S.weapons.map(w => w.name).join()];
    return out;
  });
  ok(r.saved.join('|') === 'black-bear|Rend|Quarterstaff|30ft, climb 30, swim 30|8', 'the save keeps the form, the druid\'s own weapons and own Strength score', r.saved);
  ok(r.other.join() === 'false,-1' && r.back.join() === 'true,11,2,Rend', 'loading another character and back keeps each as it was', [r.other, r.back]);
  ok(r.left.join('|') === 'Quarterstaff|30|14', 'after a reload, leaving the form still gives everything back', r.left);
  ok(r.bram.join() === 'false,3,2' && r.druOf[0] === 11 && r.druOf[1] === 'Darkvision 60 ft' && r.druOf[2] && r.druOf[3] === '' && r.card !== '', 'another character is not affected and sees the druid as a bear', [r.bram, r.druOf, r.card, r.cards]);
  ok(r.again.join() === 'true,11,Rend', 'switching back to the druid: still a bear', r.again);

  // ---------- 7: an Auto druid in a form, and Beast Spells ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(['Ogre']); TT.fresh(); es[0].hp = 200; memberById(TT.dru).control = 'auto';
    const m0 = TT.mark(); TT.rig(0.7); const t = TT.answer(); await Promise.race([Promise.resolve(FX.autoTurn(pcRestrictions())), wait(3000)]); clearInterval(t); await settled(); TT.rig(null);
    out.auto = TT.log(m0); memberById(TT.dru).control = 'player'; endCombat(); S.enemies = [];
    WildShape.leave('test'); removeMember(TT.bram, true);
    await TT.druid(18); WildShape.enter('wolf'); out.l18 = [WildShape.blocked(), castSpell(9001, { targets: [TT.dru] }) !== false]; WildShape.leave('test');
    await TT.druid(5); applyCharData(TT.hero('Fig', 'Fighter', 5)); await TT.sync(); out.fighter = [WildShape.active(), WildShape.extras().length, WildShape.multi(), WildShape.blocked()];
    return out;
  });
  ok(/Rend/.test(r.auto) && !/casts/.test(r.auto), 'an Auto druid in a form attacks with the Beast\'s attack and casts nothing', r.auto.slice(0, 300));
  ok(r.l18[0] === '' && r.l18[1] === true, 'Beast Spells (level 18): spells in the form', r.l18);
  ok(r.fighter.join('|') === 'false|0|0|', 'a character with no form is untouched', r.fighter);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
