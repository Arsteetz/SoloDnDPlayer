// Multiclassing (2024 Player's Handbook), engine side: node engine/dev/multiclass.test.js
//   1. d.classes is read as written; a save without it is one class at the character level (and sums are mended)
//   2. one class written as d.classes derives exactly what the old single-class save derives, for every class and
//      subclass (the private Player's Handbook pack's too, when installed) at levels 1-20
//   3. each class feature scales with its own class level: Rogue 3 / Fighter 2, Paladin 2 / Sorcerer 3 / Warlock 1
//   4. Extra Attack and Thirsting Blade don't stack; only one Unarmored Defense counts
//   5. spell slots from the Multiclass Spellcaster table (Paladin/Ranger half rounded up, Eldritch Knight/Arcane
//      Trickster a third rounded down), Pact Magic apart; each class keeps its own spellcasting ability and DC
//   6. the engine creature: Extra Attack, resources and tracker recharge by class level
const path = require('path'), fs = require('fs');
const H = require('./feature-harness')({ packs: ['modules/private/phb/pack.js'] });
const { E, F, FR, eq, ok, sheet, host, foe, W } = H;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', String(e.stack || e).split('\n').slice(0, 3).join('\n   ')); } };
const STATS = { str: 16, dex: 14, con: 14, int: 12, wis: 14, cha: 16 };
// A multiclass sheet: mc([['Rogue', 3, 'Thief'], ['Fighter', 2]], {...})
const mc = (list, o = {}) => sheet(Object.assign({ className: list[0][0], subClass: list[0][2] || '', level: list.reduce((s, x) => s + x[1], 0),
  classes: list.map(([className, level, subClass]) => ({ className, level, subClass: subClass || '' })), stats: Object.assign({}, STATS, o.stats || {}) }, o, { stats: Object.assign({}, STATS, o.stats || {}) }));
const D = d => F.derive(d);
// A host whose resources use each feature's own class level (as the sheet and the engine do)
const mhost = (p, o = {}) => { const h = host(p, o); p.list.forEach(e => { if (e.def.uses !== undefined) h.store[e.name] = { max: F.scale(e.def.uses, e.ctx || p.ctx), used: 0 }; }); return h; };
const use = (p, name) => p.list.find(e => e.name === name);
const usesOf = (p, name) => { const e = use(p, name); return e ? F.scale(e.def.uses, e.ctx || p.ctx) : null; };
const ser = p => JSON.stringify(p, (k, v) => typeof v === 'function' ? undefined : v instanceof Set ? [...v].sort() : v);
const NEW = ['classes', 'multi', 'subs', 'casting', 'slotInfo'];

// 1 ---------------------------------------------------------------
t('classesOf: an old save is one class at the character level', () => {
  eq(F.classesOf({ className: 'Wizard', subClass: 'Evoker', level: 7 }), [{ className: 'Wizard', level: 7, subClass: 'Evoker' }]);
  eq(F.classesOf({ className: 'Wizard', level: '7', classes: [{ className: 'Wizard', level: 3 }] }), [{ className: 'Wizard', level: 7, subClass: '' }], 'one entry follows d.level');
});
t('classesOf: levels missing go to the first class, extra ones come off the last', () => {
  eq(F.classesOf({ level: 6, classes: [{ className: 'Rogue', level: 3 }, { className: 'Fighter', level: 2 }] }).map(c => c.level), [4, 2]);
  eq(F.classesOf({ level: 4, classes: [{ className: 'Rogue', level: 3 }, { className: 'Fighter', level: 2 }] }).map(c => c.level), [3, 1]);
  eq(F.classesOf({ level: 3, classes: [{ className: 'Rogue', level: 3 }, { className: 'Fighter', level: 2 }] }).map(c => c.className), ['Rogue']);
});

// 2 ---------------------------------------------------------------
t('one class in d.classes derives exactly what the old single-class save derives (every class, subclass, level)', () => {
  let n = 0;
  Object.keys(F.CLASSES).forEach(cls => {
    const subs = [''].concat(Object.entries(F.SUBCLASSES).filter(([, s]) => s.cls === cls).map(([k]) => k));
    subs.forEach(sub => { for (let L = sub ? 3 : 1; L <= 20; L++) {
      const base = sheet({ className: cls, subClass: sub, level: L, stats: Object.assign({}, STATS), race: 'Human', weapons: [{ name: 'Longsword', isProf: true }] });
      const a = D(base), b = D(Object.assign({}, base, { classes: [{ className: cls, level: L, subClass: sub }] }));
      const x = JSON.parse(ser(a)), y = JSON.parse(ser(b)); delete x.d; delete y.d;
      if (JSON.stringify(x) !== JSON.stringify(y)) throw new Error(`${cls} ${sub} ${L} differs`);
      ok(a.multi === false && a.classLevel(cls) === L && a.ctxOf(cls) === a.ctx, `${cls} ${L}: class level is the character level`);
      ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(ab => { if (a.saveBonus(ab) !== b.saveBonus(ab)) throw new Error('save ' + ab); });
      a.list.forEach(e => { ok((e.ctx || a.ctx) === a.ctx, `${cls} ${L} ${e.name}: one ctx`); });
      n++;
    } });
  });
  ok(n > 500, 'checked ' + n);
});

// 3 ---------------------------------------------------------------
const rf = mc([['Rogue', 3, 'Thief'], ['Fighter', 2]], { weapons: [{ name: 'Rapier', isProf: true }] });
t('Rogue 3 / Fighter 2: character level 5 (PB +3), each class its own features', () => {
  const p = D(rf);
  eq([p.level, p.pb, p.multi, p.classLevel('Rogue'), p.classLevel('Fighter'), p.classLevel('Wizard')], [5, 3, true, 3, 2, 0]);
  ['Sneak Attack', 'Cunning Action', 'Steady Aim', 'Fast Hands', 'Second Wind', 'Action Surge', 'Tactical Mind', 'Fighting Style'].forEach(n => ok(p.has(n), 'has ' + n));
  ['Uncanny Dodge', 'Extra Attack', 'Tactical Shift', 'Cunning Strike'].forEach(n => ok(!p.has(n), 'no ' + n + ' yet'));
  eq(p.attacks, 1, 'no Extra Attack: Fighter 2');
  eq([usesOf(p, 'Second Wind'), usesOf(p, 'Action Surge')], [2, 1]);
  eq(F.dice(use(p, 'Second Wind').def.use.heal, use(p, 'Second Wind').ctx), '1d10+2', 'Second Wind heals 1d10 + Fighter level');
  eq(F.dice(use(p, 'Sneak Attack').def.roll, use(p, 'Sneak Attack').ctx), '2d6', 'Sneak Attack by Rogue level');
});
t('Rogue 3 / Fighter 2: Sneak Attack on a hit is 2d6 (Rogue 3), not 3d6 (level 5)', () => {
  const p = D(rf), h = mhost(p, { allies: 1 });
  const parts = FR.onHit(h, { target: foe(), wp: W(p, 'Rapier'), adv: true });
  ok(parts.some(x => /^2d6 .*Sneak Attack/.test(x.text)), JSON.stringify(parts));
});
t('Rogue 5 / Fighter 1: Cunning Strike from Rogue 5 (Trip on the hit)', () => {
  const p = D(mc([['Rogue', 5], ['Fighter', 1]], { weapons: [{ name: 'Rapier', isProf: true }] })), h = mhost(p, { allies: 1 });
  ok(p.has('Cunning Strike'));
  const parts = FR.onHit(h, { target: foe({ size: 'Medium' }), wp: W(p, 'Rapier'), adv: true });
  ok(parts.some(x => /^2d6 .*Sneak Attack/.test(x.text)), '3d6 less one die for Trip: ' + JSON.stringify(parts));
  eq(F.cunningOptions(p).map(x => x.name).sort(), ['Poison', 'Trip', 'Withdraw']);
});
t('Fighter 9 / Rogue 3: Indomitable adds the Fighter level (9), not 12', () => {
  const p = D(mc([['Fighter', 9], ['Rogue', 3]])), h = mhost(p, { d20s: [15] });
  const r = FR.onD20(h, 'save', { d20: 2, total: 5 }, { dc: 15, ability: 'dex' });
  ok(r && /Indomitable: rerolled 15 \+ 9/.test(r.note), JSON.stringify(r));
});
const pal = mc([['Paladin', 2, ''], ['Sorcerer', 3, ''], ['Warlock', 1, '']], { choices: { 'Eldritch Invocations': ['Pact of the Blade'] } });
t('Paladin 2 / Sorcerer 3 / Warlock 1: level 6, pools by class level', () => {
  const p = D(pal);
  eq([p.level, p.pb, p.classLevel('Paladin'), p.classLevel('Sorcerer'), p.classLevel('Warlock')], [6, 3, 2, 3, 1]);
  eq(usesOf(p, 'Lay on Hands'), 10, 'Lay on Hands 5 x Paladin 2');
  eq(usesOf(p, 'Font of Magic'), 3, 'Sorcery Points = Sorcerer level');
  ok(p.has("Paladin's Smite") && p.has('Innate Sorcery') && p.has('Metamagic') && p.has('Pact Magic') && !p.has('Channel Divinity') && !p.has('Magical Cunning'), 'features by class level');
  eq(F.scale(use(p, 'Eldritch Invocations').def.invocations, use(p, 'Eldritch Invocations').ctx), 1, 'one invocation at Warlock 1');
  eq(p.attacks, 1);
});
t('Paladin 2 / Sorcerer 3 / Warlock 1: spell slots (caster level 1 + 3 = 4) and Pact Magic apart', () => {
  const p = D(pal);
  eq(p.slotInfo, { casterLevel: 4, slots: [4, 3], pact: { count: 1, level: 1 } });
  eq(p.casting.map(c => [c.cls, c.type, c.ability]), [['Paladin', 'half', 'cha'], ['Sorcerer', 'full', 'cha'], ['Warlock', 'pact', 'cha']]);
});
t('Sorcerer 3 / Paladin 3: Font of Magic only makes slots up to level 2 (Sorcerer 3)', () => {
  const p = D(mc([['Sorcerer', 3], ['Paladin', 3]]));
  const g = H.game(Object.assign(H.pc('Sorcerer', 6, ''), { classes: [{ className: 'Sorcerer', level: 3 }, { className: 'Paladin', level: 3 }], spellSlots: { 1: { max: 4, used: 0 } } }));
  ok(!g.use('Font of Magic', { option: 'Create a spell slot', amount: 3 }).ok, 'a level 3 slot needs Sorcerer 5');
  ok(g.use('Font of Magic', { option: 'Create a spell slot', amount: 2 }).ok, 'a level 2 slot is fine');
  eq(usesOf(p, 'Font of Magic'), 3);
});

// 4 ---------------------------------------------------------------
t('Extra Attack does not stack: Fighter 5 / Paladin 5 = 2, Fighter 11 / Ranger 5 = 3', () => {
  eq(D(mc([['Fighter', 5], ['Paladin', 5]])).attacks, 2);
  eq(D(mc([['Fighter', 11], ['Ranger', 5]])).attacks, 3);
  eq(D(mc([['Fighter', 4], ['Paladin', 4]])).attacks, 1, 'two classes below 5: none');
});
t('Thirsting Blade does not stack with Extra Attack', () => {
  const p = D(mc([['Fighter', 5], ['Warlock', 5]], { choices: { 'Eldritch Invocations': ['Pact of the Blade', 'Thirsting Blade'] } }));
  eq(p.attacks, 2);
});
t('only one Unarmored Defense counts (Barbarian 1 / Monk 1: the better one)', () => {
  const p = D(mc([['Barbarian', 1], ['Monk', 1]], { stats: { dex: 16, con: 14, wis: 18 }, ac: 10, armor: 'none' }));
  eq(p.of('acBase').length, 2); eq(p.ac, 10 + 3 + 4, '10 + DEX + WIS, not both bonuses');
  const q = D(mc([['Barbarian', 1], ['Monk', 1]], { stats: { dex: 16, con: 18, wis: 10 }, ac: 10, armor: 'none' }));
  eq(q.ac, 10 + 3 + 4, '10 + DEX + CON');
});
t('Monk 3 / Fighter 10: Deflect Attacks uses the Monk level; Martial Arts die by Monk level', () => {
  const p = D(mc([['Monk', 3], ['Fighter', 10]], { stats: { dex: 16 } })), h = mhost(p);
  eq(p.martialArts, '1d6', 'Martial Arts 1d6 at Monk 3 (not 1d10 at level 13)');
  const r = FR.onDamaged(h, [{ amount: 30, type: 'slashing' }], { attack: true });
  ok(r.notes.some(n => n === 'Deflect Attacks -' + (3 * 1 + 3 + 3)), 'die 3 + DEX 3 + Monk 3: ' + JSON.stringify(r.notes));
  const q = D(mc([['Monk', 3], ['Fighter', 10]])), hq = mhost(q);
  const r2 = FR.onDamaged(hq, [{ amount: 30, type: 'fire' }], { attack: true });
  ok(!r2.notes.some(n => /Deflect/.test(n)), 'fire needs Monk 13');
});
t('Barbarian 2 / Fighter 9: Rage damage by Barbarian level (+2)', () => {
  const p = D(mc([['Barbarian', 2], ['Fighter', 9]], { fxOn: ['Rage'] }));
  eq(p.rageDamage, 2);
  ok(p.of('dmgBonus').some(x => /Rage/.test(x.src) && p.val(x) === 2), JSON.stringify(p.of('dmgBonus').map(x => [x.src, p.val(x)])));
});

// 5 ---------------------------------------------------------------
t('spell slots: full levels + half Paladin/Ranger (up) + a third Eldritch Knight/Arcane Trickster (down)', () => {
  const S = l => F.spellSlotsFor(l.map(([className, level, subClass]) => ({ className, level, subClass: subClass || '' })));
  eq(S([['Wizard', 3], ['Cleric', 2]]).slots, [4, 3, 2]);
  eq(S([['Paladin', 3], ['Ranger', 3]]).slots, [4, 3], '2 + 2');
  eq(S([['Paladin', 1], ['Fighter', 1]]).slots, [2], 'Paladin 1 alone: half rounded up');
  eq(S([['Fighter', 3, 'Eldritch Knight'], ['Wizard', 1]]).slots, [3], '1 + 1');
  eq(S([['Rogue', 4, 'Arcane Trickster'], ['Fighter', 4]]).slots, [3], 'the only casting class keeps its own table: Arcane Trickster 4');
  eq(S([['Fighter', 7, 'Eldritch Knight']]).slots, [4, 2], 'a lone Eldritch Knight: its own table (PHB 2024)');
  // the Eldritch Knight / Arcane Trickster table, level by level (PHB 2024)
  const ek = { 3: [2], 4: [3], 6: [3], 7: [4, 2], 9: [4, 2], 10: [4, 3], 12: [4, 3], 13: [4, 3, 2], 15: [4, 3, 2], 16: [4, 3, 3], 18: [4, 3, 3], 19: [4, 3, 3, 1], 20: [4, 3, 3, 1] };
  Object.entries(ek).forEach(([lv, want]) => eq(S([['Fighter', +lv, 'Eldritch Knight']]).slots, want, `Eldritch Knight ${lv}`));
  eq(S([['Rogue', 13, 'Arcane Trickster'], ['Warlock', 2]]).slots, [4, 3, 2], 'Pact Magic apart: the Arcane Trickster still casts alone');
  eq(S([['Wizard', 20]]).slots, [4, 3, 3, 3, 3, 2, 2, 1, 1]);
  eq(S([['Warlock', 5]]), { casterLevel: 0, slots: null, pact: { count: 2, level: 3 } });
  eq(S([['Warlock', 3], ['Wizard', 2]]), { casterLevel: 2, slots: [3], pact: { count: 2, level: 2 } }, 'Pact Magic never adds to the caster level');
  eq(S([['Bard', 10], ['Cleric', 10]]).casterLevel, 20);
});
t('each class keeps its own spellcasting ability and save DC', () => {
  const d = mc([['Wizard', 3], ['Cleric', 2]], { stats: { int: 18, wis: 12 }, spellAbility: 'int' });
  const p = D(d), h = mhost(p);
  eq([F.spellDCOf(h, 'Wizard'), F.spellDCOf(h, 'Cleric'), F.spellDCOf(h)], [8 + 3 + 4, 8 + 3 + 1, 8 + 3 + 4]);
  eq(F.dcOf(h, 'spell', null, 'Cleric'), 12);
  // one class: the sheet's ability, as before
  const s = D(sheet({ className: 'Wizard', level: 5, stats: Object.assign({}, STATS, { int: 18, wis: 12 }), spellAbility: 'int' }));
  eq(F.spellDCOf(mhost(s), 'Cleric'), 8 + 3 + 4);
});
t('Cleric 1 / Wizard 5: Channel Divinity not yet (Cleric 2); Arcane Recovery by Wizard level', () => {
  const p = D(mc([['Cleric', 1], ['Wizard', 5]]));
  ok(!p.has('Channel Divinity') && p.has('Arcane Recovery') && p.has('Divine Order'));
  const h = mhost(p, { recover: [3] }); FR.onRest(h, 'short');
  eq(h.recovered, [3, 5], 'half the Wizard level (5) rounded up: 3');
});

// 6 ---------------------------------------------------------------
t('engine creature: Extra Attack by class level, resources by class level', () => {
  const c1 = E.creatureFromCharacter(rf); eq(c1.attacksPerAction, 1, 'Rogue 3 / Fighter 2');
  eq([c1.resources['Second Wind'].max, c1.resources['Action Surge'].max], [2, 1]);
  const c2 = E.creatureFromCharacter(mc([['Fighter', 5], ['Rogue', 1]])); eq(c2.attacksPerAction, 2);
  const c3 = E.creatureFromCharacter(mc([['Bard', 4], ['Fighter', 1]])); eq(c3.resources['Bardic Inspiration'].recharge, 'long', 'Font of Inspiration at Bard 5, not level 5');
  const c4 = E.creatureFromCharacter(mc([['Bard', 4], ['Fighter', 1]], { trackers: [{ name: 'Bardic Inspiration', max: 3, used: 0, recharge: { 1: 'long', 5: 'short' }, source: 'Bard' }] }));
  eq(c4.resources['Bardic Inspiration'].recharge, 'long', 'a sheet tracker recharges by its class level');
  eq(F.sourceLevel(D(mc([['Bard', 4], ['Fighter', 1]])), 'College of Lore', 9), 4, 'a subclass tracker: its class level');
});
t('engine: Sneak Attack of a multiclass Rogue in a real fight is by Rogue level', () => {
  const g = H.game(Object.assign(H.pc('Rogue', 7, ''), { classes: [{ className: 'Rogue', level: 1 }, { className: 'Fighter', level: 6 }], weapons: [{ name: 'Rapier', isProf: true, ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing' }] }));
  const p = F.profileOf(g.me());
  eq([p.classLevel('Rogue'), p.attacks, g.me().attacksPerAction], [1, 2, 2]);
  eq(F.dice(use(p, 'Sneak Attack').def.roll, use(p, 'Sneak Attack').ctx), '1d6');
});

// 7 (stage 3) ---------------------------------------------------------------
t('engine creature: Hit Dice pools per die size, biggest first', () => {
  const c = E.creatureFromCharacter(mc([['Rogue', 3], ['Fighter', 2]], { hitDiceUsed: 1 }));
  eq(c.hitDice.pools, [{ die: 10, max: 2, used: 1 }, { die: 8, max: 3, used: 0 }]);
  eq([c.hitDice.max, c.hitDice.used], [5, 1]);
  const by = E.creatureFromCharacter(mc([['Rogue', 3], ['Fighter', 2]], { hitDiceUsed: 2, hitDiceBy: { 8: 2 } }));
  eq(by.hitDice.pools, [{ die: 10, max: 2, used: 0 }, { die: 8, max: 3, used: 2 }], 'the sheet says which dice were spent');
  const one = E.creatureFromCharacter(sheet({ className: 'Rogue', level: 5, hitDiceUsed: 1 }));
  ok(!one.hitDice.pools && !one.classes, 'a single-class creature has no pools or classes list');
  eq(E.hitDicePools([{ className: 'Wizard', level: 2 }, { className: 'Barbarian', level: 1 }], {}, 0), [{ die: 12, max: 1, used: 0 }, { die: 6, max: 2, used: 0 }]);
});
t('engine: a Short Rest spends the biggest die first; a Long Rest restores every pool', () => {
  const g = H.game(Object.assign(H.pc('Rogue', 5, ''), { classes: [{ className: 'Rogue', level: 3 }, { className: 'Fighter', level: 2 }] }));
  g.patch({ hp: 1 });
  const r = g.dispatch({ type: 'shortRest', actor: 'pc-1', hitDice: 3 });
  ok(r.ok, r.error);
  const dice = (r.events || []).filter(e => e.type === 'hitDie').map(e => (/d(\d+)\(/.exec(e.text) || [])[1]);
  eq(dice, ['10', '10', '8'], 'two d10s (Fighter), then a d8');
  eq(g.me().hitDice.pools, [{ die: 10, max: 2, used: 2 }, { die: 8, max: 3, used: 1 }]); eq(g.me().hitDice.used, 3);
  ok(g.dispatch({ type: 'longRest', actor: 'pc-1', force: true }).ok);
  eq(g.me().hitDice.pools, [{ die: 10, max: 2, used: 0 }, { die: 8, max: 3, used: 0 }]); eq(g.me().hitDice.used, 0);
});
t('engine: rulesMaxHp of a multiclass character (first class die in full, then each class average)', () => {
  const c = E.creatureFromCharacter(mc([['Fighter', 1], ['Wizard', 5]]));
  eq(E.rulesMaxHp(c), 10 + 5 * 4 + 6 * 2, 'Fighter 1 / Wizard 5, CON +2: 42');
  const w = E.creatureFromCharacter(mc([['Wizard', 5], ['Fighter', 1]]));
  eq(E.rulesMaxHp(w), 6 + 4 * 4 + 6 + 6 * 2, 'Wizard 5 / Fighter 1: 40');
  const one = E.creatureFromCharacter(sheet({ className: 'Fighter', level: 6, stats: STATS }));
  eq(E.rulesMaxHp(one), 10 + 5 * 6 + 6 * 2, 'single class unchanged');
});
t('engine: a Short Rest restores the Pact slots among the others, not the rest', () => {
  const d = mc([['Sorcerer', 3], ['Warlock', 2]], { spellSlots: { 1: { max: 6, used: 5, pact: 2 }, 2: { max: 2, used: 2 } } });
  const g = H.game(d);
  eq(g.me().slots['1'].pact, 2, 'the creature keeps the Pact count');
  ok(g.dispatch({ type: 'shortRest', actor: 'pc-1' }).ok);
  eq([g.me().slots['1'].used, g.me().slots['2'].used], [3, 2]);
});
t('campaign levelUp: new levels go to the first class; pools and Extra Attack follow', () => {
  if (!E.registerModule) require('vm').runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'module.js'), 'utf8'), { filename: 'module.js' });
  const g = E.createGame({ seed: 'mc' });
  ok(g.dispatch({ type: 'addCharacter', character: Object.assign({ name: 'Mo' }, mc([['Fighter', 4], ['Wizard', 1]])) }).ok);
  ok(g.dispatch({ type: 'loadModule' }).ok);
  const p0 = g.party()[0]; eq([p0.level, p0.attacksPerAction], [5, 1]);
  const r = g.dispatch({ type: 'milestone', text: 'Done', levelUp: true }); ok(r.ok, r.error);
  const p = g.party()[0];
  eq([p.level, p.attacksPerAction], [6, 2], 'Fighter 5: Extra Attack');
  eq(p.hitDice.pools, [{ die: 10, max: 5, used: 0 }, { die: 6, max: 1, used: 0 }]);
  eq(p.maxHp, 10 + 4 * 6 + 4 + 6 * 2, 'rules HP: Fighter 5 / Wizard 1');
});

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
