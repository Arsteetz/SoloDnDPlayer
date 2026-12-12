// Audit batch 7, Player's Handbook 2024: cards that only counted uses or wrote a note now apply their rule.
//   1. Star Map (Circle of the Stars): pressing the card casts Guiding Bolt without a slot and takes one use; with no use left
//      the card says so and no slot is spent; casting from the Spells list takes the card's use first
//   2. Fey Reinforcements, Telekinetic Master (a Psionic Energy Die buys the use back), Phantasmal Creatures (two options)
//   3. Know Your Enemy: the target's Immunities, Resistances and Vulnerabilities are read out
//   4. Telekinetic Adept: a Fly Speed of twice the Speed that ends; Bulwark of Force: +2 AC for 10 rounds
//   5. Blessing of the Trickster: Advantage on Stealth checks until a Long Rest
//   6. Revelation in Flesh: Glistening Flight gives a Fly Speed for 10 minutes and spends a Sorcery Point
//   7. Telekinetic feat: a STR save and a 5 ft push, for the Bonus Action
//   8. Glorious Defense: a hit that + CHA turns into a miss is missed, one use and the Reaction are spent, and the bonus is gone again
//   9. Old saves: a spell that was always prepared before this change gets the card's mark at the next Sync; cards keep their uses
//  10. Core cards with the same verbs: Divine Sense, Cloud's Jaunt, Contact Patron
//  11. Arcana Unleashed: Arcane Omens and Transmuted Anatomy add 1d4 to a failed save (the card's switch decides), Wondrous
//      Alteration casts Alter Self
// Run: node tests/batch7-cards.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  if (!(await ev(() => !!(SRDEngine.features.SUBCLASSES['Circle of the Stars'])))) { console.log("SKIP: the Player's Handbook pack is not installed"); await b.close(); return; }

  await ev(() => {
    window.TT = {};
    if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';     // the sheet's own tactics: the Toolbox AI's d100 could have a foe flee instead of attacking
    const open = () => $('modalOverlay').style.display === 'flex';
    TT.wait = ms => new Promise(r => setTimeout(r, ms));
    window.prompt = (q, d) => (d == null ? '1' : String(d)); window.confirm = () => true;
    TT.pick = async name => {
      for (let k = 0; k < 40 && !open(); k++) await TT.wait(5);
      if (!open()) return 'no window';
      const cs = [...document.querySelectorAll('#modalContent .modal-choice-btn')];
      const c = cs.find(x => x.querySelector('strong').textContent === name) || cs[0]; c.click(); await TT.wait(30); return 'ok';
    };
    TT.make = async (cls, sub, lvl, extra) => {
      if (S.combat.active) endCombat(); S.enemies = []; S.effects = [];
      applyCharData(Object.assign({ version: 3, name: 'Tess', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '14', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 16, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'wis', weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] }, extra || {}));
      if (window.Builder && Builder.syncAlways) Builder.syncAlways();
      await TT.sync(); TT.me = P.activeId;
    };
    TT.sync = async () => {      // Sync Features, every choice window answered with its first option
      const t = setInterval(() => {
        if (!open()) return;
        if ($('asiOk')) { $('asiOk').click(); return; }
        const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
        const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
        const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
      }, 5);
      await Promise.race([syncFeatures(), TT.wait(8000)]); clearInterval(t); if (open()) closeModal();
    };
    TT.fight = (foe = 'Ogre') => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      $('newEnemyName').value = foe; onEnemyNameInput(); addEnemy(); const e = S.enemies[0]; e.hp = e.maxHp = 500;
      startCombat(); clearTimeout(autoTimer); e.dist = 5; S.targetId = e.id;
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.me); k++) { nextTurn(); clearTimeout(autoTimer); }
      Object.assign(Battle.turn(), { action: false, bonus: false, reaction: false, extraActions: 0, slotSpell: false }); const s = FX.host().st; if (s.turn) s.turn.bonusUsed = false; s.reactionUsed = false;
      return e;
    };
    TT.tr = name => S.trackers.find(t => t.name === name);
    TT.slots = () => Object.values(S.spellSlots).reduce((a, x) => a + (x.used || 0), 0);
    TT.mark = () => $('log').children.length;
    TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.press = async (name, option) => { const m = TT.mark(); useFeature(TT.tr(name).id); if (option) await TT.pick(option); await TT.wait(60); if (open()) closeModal(); return TT.log(m); };
    TT.spell = name => S.spells.find(s => s.name === name);
  });

  // ---- 1. Star Map
  let r = await ev(async () => {
    await TT.make('Druid', 'Circle of the Stars', 5); TT.fight();
    const c = TT.tr('Star Map'), sp = TT.spell('Guiding Bolt'), o = { card: !!c, max: c && c.max, note: sp && sp.notes, handled: c && FX.handles(c) };
    Math.random = () => 0.7; const hp0 = S.enemies[0].hp, s0 = TT.slots();
    o.log = await TT.press('Star Map'); o.used = c.used; o.slots = TT.slots() - s0; o.dmg = hp0 - S.enemies[0].hp; o.action = !!Battle.turn().action;
    // from the Spells list: the card's use goes first
    Object.assign(Battle.turn(), { action: false }); castSpell(sp.id); await TT.wait(40); o.used2 = c.used; o.slots2 = TT.slots() - s0; o.action2 = !!Battle.turn().action;
    // no use left: the card refuses and spends nothing
    c.used = c.max; Object.assign(Battle.turn(), { action: false }); const s1 = TT.slots(); o.log3 = await TT.press('Star Map'); o.slots3 = TT.slots() - s1; o.used3 = c.used; o.action3 = !!Battle.turn().action;
    return o;
  });
  ok(r.card && r.max === 3 && r.handled, 'Star Map has a card with WIS modifier uses that the app runs', r);
  ok(/\[card: Star Map\]/.test(r.note || ''), 'Guiding Bolt carries the card mark', r.note);
  ok(r.used === 1 && r.slots === 0 && r.dmg > 0 && r.action, 'pressing Star Map casts Guiding Bolt without a slot, for the action', { used: r.used, slots: r.slots, dmg: r.dmg, log: r.log.slice(0, 160) });
  ok(r.used2 === 2 && r.slots2 === 0 && r.action2, 'cast from the Spells list, the card pays first and the action is spent', r);
  ok(/No Star Map left/.test(r.log3) && r.slots3 === 0 && r.used3 === 3 && !r.action3, 'with no use left the card refuses and nothing is spent', r.log3);

  // ---- 2. Fey Reinforcements, Telekinetic Master, Phantasmal Creatures
  r = await ev(async () => {
    const o = {};
    await TT.make('Ranger', 'Fey Wanderer', 11); TT.fight();
    let c = TT.tr('Fey Reinforcements'), s0 = TT.slots(); o.fey = await TT.press('Fey Reinforcements'); o.feyUsed = c.used; o.feySlots = TT.slots() - s0; o.feyNote = (TT.spell('Summon Fey') || {}).notes;
    if (window.Summons) (Summons.extras() || []).forEach(x => { try { x.run(); } catch (e) {} });
    if (S.concentration && window.Spells) Spells.endConcentration('test');
    await TT.make('Fighter', 'Psi Warrior', 18); TT.fight();
    c = TT.tr('Telekinetic Master'); const psi = S.trackers.find(t => /Psionic Power/.test(t.name)); s0 = TT.slots();
    o.tk = await TT.press('Telekinetic Master'); o.tkUsed = c.used; o.tkSlots = TT.slots() - s0; o.conc = (S.concentration || {}).spell;
    if (S.concentration) Spells.endConcentration('test'); Object.assign(Battle.turn(), { action: false });
    const p0 = psi.used; o.tk2 = await TT.press('Telekinetic Master'); o.tk2Psi = psi.used - p0; o.tk2Used = c.used; o.tk2Slots = TT.slots() - s0;
    if (S.concentration) Spells.endConcentration('test');
    await TT.make('Wizard', 'Illusionist', 6, { spellAbility: 'int' }); TT.fight();
    c = TT.tr('Phantasmal Creatures'); s0 = TT.slots(); o.ph = await TT.press('Phantasmal Creatures', 'Summon Beast'); o.phUsed = c.used; o.phSlots = TT.slots() - s0; o.phConc = (S.concentration || {}).spell;
    if (S.concentration) Spells.endConcentration('test');
    return o;
  });
  ok(r.feyUsed === 1 && r.feySlots === 0 && /Summon Fey/.test(r.fey), 'Fey Reinforcements casts Summon Fey without a slot', { log: r.fey.slice(0, 140), note: r.feyNote });
  ok(r.tkUsed === 1 && r.tkSlots === 0 && /Telekinesis/.test(r.tk), 'Telekinetic Master casts Telekinesis without a slot', r.tk.slice(0, 140));
  ok(r.tk2Psi === 1 && r.tk2Used === 1 && r.tk2Slots === 0 && /paid with 1 Psionic/.test(r.tk2), 'with the use gone a Psionic Energy Die pays for the next cast', r.tk2.slice(0, 160));
  ok(r.phUsed === 1 && r.phSlots === 0 && /Summon Beast/.test(r.ph), 'Phantasmal Creatures: the Summon Beast option casts it without a slot', r.ph.slice(0, 140));

  // ---- 3 and 4. Battle Master and Psi Warrior
  r = await ev(async () => {
    const o = {};
    await TT.make('Fighter', 'Battle Master', 7); TT.fight('Zombie');
    o.kye = await TT.press('Know Your Enemy'); o.kyeUsed = TT.tr('Know Your Enemy').used; o.bonus = !!Battle.turn().bonus;
    await TT.make('Fighter', 'Psi Warrior', 15); TT.fight();
    const fly = () => Terrain.speedsOf(String(P.activeId)).fly;
    o.fly0 = fly(); o.leap = await TT.press('Telekinetic Adept'); o.fly1 = fly();
    nextTurn(); clearTimeout(autoTimer); nextTurn(); clearTimeout(autoTimer); o.fly2 = fly();
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.me); k++) { nextTurn(); clearTimeout(autoTimer); }
    Object.assign(Battle.turn(), { bonus: false }); FX.host().st.turn.bonusUsed = false;
    o.ac0 = FX.ac(); o.bul = await TT.press('Bulwark of Force'); o.ac1 = FX.ac(); o.eff = (S.effects.find(x => x.name === 'Bulwark of Force') || {}).rounds;
    return o;
  });
  ok(/Immunities: poison/i.test(r.kye) && /Resistances: none/.test(r.kye) && r.kyeUsed === 1 && r.bonus, "Know Your Enemy reads the Zombie's defences out, for the Bonus Action", r.kye);
  ok(r.fly0 === 0 && r.fly1 === 60 && r.fly2 === 0, 'Psi-Powered Leap: Fly Speed 60 ft that is gone after the turn', [r.fly0, r.fly1, r.fly2]);
  ok(r.ac1 === r.ac0 + 2 && r.eff === 10, 'Bulwark of Force: +2 AC for 10 rounds', [r.ac0, r.ac1, r.eff, r.bul]);

  // ---- 5. Blessing of the Trickster
  r = await ev(async () => {
    const o = {}; await TT.make('Cleric', 'Trickery Domain', 3);
    o.log = await TT.press('Blessing of the Trickster'); o.eff = S.effects.some(x => x.name === 'Blessing of the Trickster' && x.untilRest === 'long');
    const m = TT.mark(); quickRoll('dex', false, 'stealth'); await TT.wait(30); o.roll = TT.log(m);
    FX.rest('short'); o.afterShort = S.effects.some(x => x.name === 'Blessing of the Trickster');
    FX.rest('long'); o.afterLong = S.effects.some(x => x.name === 'Blessing of the Trickster');
    return o;
  });
  ok(r.eff && /Advantage/i.test(r.roll), 'Blessing of the Trickster: Stealth checks roll with Advantage', r.roll.slice(0, 200));
  ok(r.afterShort && !r.afterLong, 'it lasts through a Short Rest and ends on a Long Rest', r);

  // ---- 6. Revelation in Flesh
  r = await ev(async () => {
    const o = {}; await TT.make('Sorcerer', 'Aberrant Sorcery', 14, { spellAbility: 'cha' }); TT.fight();
    const sp = S.trackers.find(t => /Font of Magic|Sorcery Points/.test(t.name)), u0 = sp.used;
    o.log = await TT.press('Revelation in Flesh', 'Glistening Flight'); o.fly = Terrain.speedsOf(String(P.activeId)).fly; o.pts = sp.used - u0; o.bonus = !!Battle.turn().bonus;
    o.rounds = (S.effects.find(x => /Glistening Flight/.test(x.name)) || {}).rounds;
    return o;
  }).catch(e => ({ err: String(e) }));
  ok(r.fly === 30 && r.pts === 1 && r.bonus && r.rounds === 100, 'Glistening Flight: Fly Speed 30 ft for 10 minutes, 1 Sorcery Point, the Bonus Action', r);

  // ---- 7. Telekinetic
  r = await ev(async () => {
    const o = {}; await TT.make('Fighter', 'Champion', 5, { feats: [{ name: 'Telekinetic' }] }); const e = TT.fight();
    const x = (FX.extraActions() || []).find(a => a.id === 'fx:Telekinetic'); o.has = !!x; if (!x) return o;
    Math.random = () => 0.01; const m = TT.mark(), d0 = e.dist; Battle.extra(x.id); await TT.wait(60); o.log = TT.log(m); o.moved = e.dist - d0; o.bonus = !!Battle.turn().bonus;
    return o;
  });
  ok(r.has && /STR save DC 14/.test(r.log || '') && /pushed 5 ft/.test(r.log || '') && r.bonus, 'Telekinetic: STR save DC 14 (8 + 3 + PB 3), the Ogre is pushed 5 ft, the Bonus Action is spent', r);

  // ---- 8. Glorious Defense
  r = await ev(async () => {
    const o = {}; await TT.make('Paladin', 'Oath of Glory', 15, { spellAbility: 'cha', ac: '18' }); const e = TT.fight();
    const c = TT.tr('Glorious Defense'); o.max = c && c.max; if (!c) return o;
    FX.host().st.spend = Object.assign(FX.host().st.spend || {}, { 'Reaction features': 'use' });
    const mon = Monsters.statsOf ? Monsters.statsOf(e) : null, a = (e.attacks || (mon && mon.attacks) || [])[0];
    o.ac = FX.ac(); o.attack = a && a.name; o.toHit = a && a.toHit;
    // the d20 that makes the attack hit by exactly 1: total = AC + 1 < AC + CHA modifier (3)
    const need = o.ac + 1 - o.toHit; Math.random = () => (need - 0.5) / 20;
    const hp0 = parseInt($('charHP').value), ehp0 = e.hp, m = TT.mark();
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(e.id); k++) { nextTurn(); clearTimeout(autoTimer); }
    autoMonsterTurn(e); clearTimeout(autoTimer); await TT.wait(120);
    o.log = TT.log(m); o.used = c.used; o.hp = hp0 - parseInt($('charHP').value); o.acAfter = FX.ac(); o.left = S.effects.some(x => x.name === 'Glorious Defense'); o.struck = /Glorious Defense\*?\*?: .*strikes? back/i.test(o.log) || /strikes back/.test(o.log); o.ehp = ehp0 - e.hp;
    return o;
  });
  ok(r.max === 3, 'Glorious Defense has CHA modifier uses', r.max);
  ok(r.used >= 1 && /Glorious Defense/.test(r.log || '') && r.acAfter === r.ac && !r.left, 'a narrow hit is answered with Glorious Defense and the AC bonus is gone afterwards', { used: r.used, ac: r.ac, acAfter: r.acAfter, toHit: r.toHit, log: (r.log || '').slice(0, 500) });
  ok(r.struck, 'the attack that now misses is answered with one weapon attack', (r.log || '').slice(-300));

  // ---- 9. an older save: the spell was on the page without the mark, the card half used
  r = await ev(async () => {
    const o = {}; await TT.make('Druid', 'Circle of the Stars', 5);
    const sp = TT.spell('Guiding Bolt'), c = TT.tr('Star Map'); sp.notes = 'Always prepared (Circle of the Stars)'; c.used = 2;
    await TT.sync();
    o.note = TT.spell('Guiding Bolt').notes; o.used = TT.tr('Star Map').used; o.free = Spells.freeCast(TT.spell('Guiding Bolt'));
    TT.spell('Guiding Bolt').free = false; o.offByHand = Spells.freeCast(TT.spell('Guiding Bolt'));
    return o;
  }).catch(e => ({ err: String(e) }));
  ok(/\[card: Star Map\]/.test(r.note || '') && r.used === 2 && r.free === true && r.offByHand === false, 'an older character gets the mark at Sync, keeps its spent uses, and the 🆓 switch still turns it off', r);

  // ---- 10. the same verbs on core cards: Divine Sense, Cloud's Jaunt, Contact Patron
  r = await ev(async () => {
    const o = {};
    await TT.make('Paladin', 'Oath of Devotion', 3, { spellAbility: 'cha' }); TT.fight('Zombie');
    o.sense = await TT.press('Channel Divinity', 'Divine Sense'); o.cd = TT.tr('Channel Divinity').used; o.bonus = !!Battle.turn().bonus;
    TT.fight('Ogre'); o.sense2 = await TT.press('Channel Divinity', 'Divine Sense');
    await TT.make('Fighter', 'Champion', 3, { race: 'Goliath', choices: { 'Giant Ancestry': "Cloud's Jaunt" } }); TT.fight();
    o.jaunt = await TT.press('Giant Ancestry'); o.jUsed = TT.tr('Giant Ancestry').used; o.jBonus = !!Battle.turn().bonus;
    await TT.make('Warlock', 'Fiend Patron', 9, { spellAbility: 'cha' });
    const c = TT.tr('Contact Patron'), s0 = TT.slots(); o.cp = await TT.press('Contact Patron'); o.cpUsed = c && c.used; o.cpSlots = TT.slots() - s0;
    return o;
  });
  ok(/Zombie \(Undead\)/.test(r.sense) && r.cd === 1 && r.bonus, 'Divine Sense names the Undead in the fight, for one Channel Divinity and the Bonus Action', r.sense);
  ok(/none of the creatures here/.test(r.sense2), 'Divine Sense against an Ogre finds none', r.sense2);
  ok(/teleport up to 30 ft/.test(r.jaunt) && r.jUsed === 1 && r.jBonus, "Cloud's Jaunt: a 30 ft teleport for the Bonus Action and one use", r.jaunt);
  ok(r.cpUsed === 1 && r.cpSlots === 0 && /Contact Other Plane/.test(r.cp), 'Contact Patron casts Contact Other Plane without a slot', r.cp.slice(0, 200));

  // ---- 11. Arcana Unleashed
  if (await ev(() => !!SRDEngine.features.FEATS['Arcane Omens'])) {
    r = await ev(async () => {
      const o = {}; const sw = v => { FX.host().st.spend = Object.assign(FX.host().st.spend || {}, { 'Arcane Omens': v, 'Transmuted Anatomy': v }); };
      const save = async (abil, dc, d20) => { Math.random = () => (d20 - 0.5) / 20; const m = TT.mark(); quickRoll(abil, true, null, dc); await TT.wait(30); return TT.log(m); };
      await TT.make('Fighter', 'Champion', 5, { feats: [{ name: 'Arcane Omens' }] }); TT.fight();
      const c = TT.tr('Arcane Omens'); o.max = c && c.max; o.chip = (FX.spendables ? FX.spendables() : []).map(x => x.name || x).join(',');
      sw('keep'); o.keep = await save('wis', 15, 10); o.keepUsed = c.used;                 // 10 + 3 = 13 against DC 15: fails, the die is kept
      sw('use'); o.use = await save('wis', 15, 10); o.useUsed = c.used; o.rx = !FX.reactionFree();
      FX.host().st.reactionUsed = false; Battle.turn().reaction = false;
      o.far = await save('wis', 25, 10); o.farUsed = c.used;                                // 12 short: out of a d4's reach, nothing is spent
      await TT.make('Fighter', 'Champion', 5, { feats: [{ name: 'Transmuted Anatomy' }] }); TT.fight(); sw('use');
      const t = TT.tr('Transmuted Anatomy'); o.wis = await save('wis', 15, 10); o.wisUsed = t.used; o.con = await save('con', 17, 10); o.conUsed = t.used;
      await TT.make('Wizard', 'Transmuter', 3, { spellAbility: 'int' });
      const w = TT.tr('Wondrous Alteration'), s0 = TT.slots(); o.alter = w ? await TT.press('Wondrous Alteration') : 'no card'; o.alterUsed = w && w.used; o.alterSlots = TT.slots() - s0;
      if (S.concentration) Spells.endConcentration('test');
      return o;
    });
    ok(r.max === 3 && r.keepUsed === 0 && !/Arcane Omens \+/.test(r.keep), 'Arcane Omens on "keep": a failed save spends nothing', r.keep);
    ok(r.useUsed === 1 && /Arcane Omens \+[1-4] \(Reaction\)/.test(r.use) && r.rx, 'Arcane Omens on "use": 1d4 is added to the failed save, for one use and the Reaction', r.use);
    ok(r.farUsed === 1 && !/Arcane Omens \+/.test(r.far), 'a save the d4 cannot turn keeps the use', r.far);
    ok(r.wisUsed === 0 && r.conUsed === 1 && /Transmuted Anatomy \+/.test(r.con), 'Transmuted Anatomy adds its die to a failed CON save only', [r.wis, r.con]);
    ok(r.alterUsed === 1 && r.alterSlots === 0 && /Alter Self/.test(r.alter), 'Wondrous Alteration casts Alter Self without a slot', String(r.alter).slice(0, 160));
  } else console.log('SKIP: Arcana Unleashed is not installed');

  // ---- 12. Ravenloft: Howl, Path to the Grave, Voice of Death, Empowered Channeling, Knowledge from a Past Life
  if (await ev(() => !!SRDEngine.features.SUBCLASSES['Grave Domain'] && !!SRDEngine.features.SPECIES['Lupin'])) {
    r = await ev(async () => {
      const o = {}, rnd = Math.random;
      await TT.make('Fighter', 'Champion', 5, { race: 'Lupin' }); let e = TT.fight();
      Math.random = () => 0.01; o.howl = await TT.press('Howl'); Math.random = rnd;
      o.hUsed = TT.tr('Howl').used; o.hBonus = !!Battle.turn().bonus;
      o.hDis1 = FX.defenseReasons(e).dis.join(','); o.hDis2 = FX.defenseReasons(e).dis.join(',');       // two attacks: both at Disadvantage
      nextTurn(); clearTimeout(autoTimer); for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.me); k++) { nextTurn(); clearTimeout(autoTimer); }
      o.hAfter = (e.fxEffects || []).length;
      await TT.make('Cleric', 'Grave Domain', 3); e = TT.fight();
      const cd = TT.tr('Channel Divinity'), c0 = cd.used; o.path = await TT.press('Path to the Grave'); o.pCd = cd.used - c0;
      o.pDis = FX.defenseReasons(e).dis.join(','); o.pFx = (e.fxEffects || []).map(x => x.name).join(',');
      S.targetId = null; const c1 = cd.used; Object.assign(Battle.turn(), { bonus: false }); FX.host().st.turn.bonusUsed = false; o.none = await TT.press('Path to the Grave'); o.noneCd = cd.used - c1;
      await TT.make('Rogue', 'Phantom', 9);
      const v = TT.tr('Voice of Death'); o.voice = await TT.press('Voice of Death'); o.vUsed = v && v.used;
      await TT.make('Bard', 'College of Spirits', 6, { spellAbility: 'cha' });
      const ec = TT.tr('Empowered Channeling'), s0 = TT.slots(); o.sg = await TT.press('Empowered Channeling'); o.sgUsed = ec && ec.used; o.sgSlots = TT.slots() - s0;
      if (S.concentration) Spells.endConcentration('test');
      await TT.make('Fighter', 'Champion', 5, { race: 'Reborn' });
      const k = TT.tr('Knowledge from a Past Life'); FX.host().st.spend = Object.assign(FX.host().st.spend || {}, { 'Knowledge from a Past Life': 'use' });
      const chk = async (dc, d20) => { Math.random = () => (d20 - 0.5) / 20; const m = TT.mark(); quickRoll('wis', false, null, dc); await TT.wait(30); Math.random = rnd; return TT.log(m); };
      o.kFar = await chk(30, 5); o.kFarUsed = k.used; o.k = await chk(10, 5); o.kUsed = k.used; o.kMax = k.max;      // 5 + 3 = 8 against DC 10: a d6 could turn it
      return o;
    });
    ok(/WIS save DC 13/.test(r.howl) && r.hUsed === 1 && r.hBonus, 'Howl: a WIS save (DC 8 + CON + PB) for the Bonus Action and one use', r.howl.slice(0, 200));
    ok(/Howl/.test(r.hDis1) && /Howl/.test(r.hDis2) && r.hAfter === 0, 'a foe that failed attacks at Disadvantage every time, until your next turn starts', [r.hDis1, r.hDis2, r.hAfter]);
    ok(r.pCd === 1 && /Path to the Grave/.test(r.pDis) && /Disadvantage on attacks and saves/.test(r.path), 'Path to the Grave curses the target for one Channel Divinity', r.path.slice(0, 200));
    ok(r.noneCd === 0 && /no target/.test(r.none), 'Path to the Grave with no target spends nothing', r.none);
    ok(r.vUsed === 1 && /Speak with Dead/.test(r.voice), 'Voice of Death casts Speak with Dead for its use', String(r.voice).slice(0, 160));
    ok(r.sgUsed === 1 && r.sgSlots === 0 && /Spirit Guardians/.test(r.sg), 'Empowered Channeling casts Spirit Guardians without a slot', String(r.sg).slice(0, 160));
    ok(r.kFarUsed === 0 && r.kUsed === 1 && /Knowledge from a Past Life \+[1-6]/.test(r.k), 'Knowledge from a Past Life adds 1d6 to a failed check it could turn, and keeps the use otherwise', [r.kFar, r.k]);
  } else console.log('SKIP: the Ravenloft pack is not installed');

  // ---- 13. Smaller packs: Mystic Insight (Thaumaturge), Scout Danger (Dungeonborn), Delicious Pain, Putrefy, Rebuke (Astarion's
  //          Book of Hungers), Child of the Sun (Lorwyn). Each part is skipped when its pack is not installed.
  r = await ev(async () => {
    const o = {}, rnd = Math.random, F = SRDEngine.features;
    const sw = n => { FX.host().st.spend = Object.assign(FX.host().st.spend || {}, { [n]: 'use' }); };
    const roll = async (abil, isSave, dc, d20) => { Math.random = () => (d20 - 0.5) / 20; const m = TT.mark(); quickRoll(abil, isSave, null, dc); await TT.wait(30); Math.random = rnd; return TT.log(m); };
    if (F.CLASSES['Thaumaturge']) {
      await TT.make('Thaumaturge', '', 2, { spellAbility: 'int' }); sw('Mystic Insight'); const c = TT.tr('Mystic Insight');
      o.miFar = await roll('wis', false, 20, 5); o.miFarUsed = c && c.used; o.mi = await roll('wis', false, 10, 5); o.miUsed = c && c.used;       // 8 against DC 10: INT +3 turns it
    }
    if (F.SUBCLASSES['Snare Setter']) {
      await TT.make('Ranger', 'Snare Setter', 3); sw('Scout Danger'); const c = TT.tr('Scout Danger');
      o.sdWis = await roll('wis', true, 30, 5); o.sdWisUsed = c && c.used; o.sd = await roll('con', true, 9, 5); o.sdUsed = c && c.used;            // CON 7 against DC 9: WIS +3 turns it
    }
    if (F.FEATS['Delicious Pain']) {
      await TT.make('Fighter', 'Champion', 5, { feats: [{ name: 'Delicious Pain' }, { name: 'Putrefy' }, { name: 'Rebuke' }] }); const e = TT.fight();
      const hp = () => parseInt($('charHP').value);
      o.dp = await TT.press('Delicious Pain'); o.dpUsed = TT.tr('Delicious Pain').used; o.dpRes = SpellFX.resist().join(',');
      o.put = await TT.press('Putrefy'); o.putCond = Object.keys(e.conditions || {}).join(','); o.putUsed = TT.tr('Putrefy').used;
      o.reb = await TT.press('Rebuke'); o.rebCond = Object.keys(e.conditions || {}).join(',');
      nextTurn(); clearTimeout(autoTimer); for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.me); k++) { nextTurn(); clearTimeout(autoTimer); }
      o.after = [SpellFX.resist().join(','), Object.keys(e.conditions || {}).join(',')];
    }
    if (F.FEATS['Child of the Sun']) {
      await TT.make('Fighter', 'Champion', 3, { feats: [{ name: 'Child of the Sun' }] }); TT.fight();
      const c = TT.tr('Child of the Sun'), s0 = TT.slots(); o.ff = c ? await TT.press('Child of the Sun') : 'no card'; o.ffUsed = c && c.used; o.ffSlots = TT.slots() - s0;
      if (S.concentration) Spells.endConcentration('test');
    }
    return o;
  });
  if (r.mi !== undefined) ok(r.miFarUsed === 0 && r.miUsed === 1 && /Mystic Insight \+3/.test(r.mi), 'Mystic Insight adds INT to a failed check it could turn, and keeps the use otherwise', [r.miFar, r.mi]);
  if (r.sd !== undefined) ok(r.sdWisUsed === 0 && r.sdUsed === 1 && /Scout Danger \+3/.test(r.sd), 'Scout Danger adds WIS to a failed STR, DEX or CON save only', [r.sdWis, r.sd]);
  if (r.dp !== undefined) {
    ok(r.dpUsed === 1 && /bludgeoning/.test(r.dpRes) && /slashing/.test(r.dpRes) && !/bludgeoning/.test(r.after[0]), 'Delicious Pain: Resistance to Bludgeoning, Piercing and Slashing until your next turn starts', [r.dp, r.dpRes, r.after[0]]);
    ok(r.putUsed === 1 && /poisoned/.test(r.putCond) && !/poisoned/.test(r.after[1]), 'Putrefy: the target is Poisoned until your next turn starts', [r.put, r.putCond, r.after[1]]);
    ok(/prone/.test(r.rebCond), 'Rebuke: the target falls Prone', [r.reb, r.rebCond]);
  }
  if (r.ff !== undefined) ok(r.ffUsed === 1 && r.ffSlots === 0 && /Faerie Fire/.test(r.ff), 'Child of the Sun casts Faerie Fire without a slot', String(r.ff).slice(0, 160));

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} checks passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
