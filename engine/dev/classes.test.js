// Run from the SoloPlay folder: node engine/dev/classes.test.js   (--list shows every feature, --json for tools)
// One test for every class feature of the 12 classes (levels 1 to 20) and of the 12 SRD subclasses.
// The helpers are in feature-harness.js. A content pack's subclasses have their own file next to the pack.
const T = require('./feature-harness.js')();
const { E, F, FR, eq, ok, sheet, P, W, part, host, foe, pc, game, within, data, slotsFor, feat, text, rule } = T;
const CLASSES = ['Barbarian', 'Bard', 'Cleric', 'Druid', 'Fighter', 'Monk', 'Paladin', 'Ranger', 'Rogue', 'Sorcerer', 'Warlock', 'Wizard'];
const SRD_SUBS = ['Path of the Berserker', 'College of Lore', 'Life Domain', 'Circle of the Land', 'Champion', 'Warrior of the Open Hand', 'Oath of Devotion', 'Hunter', 'Thief', 'Draconic Sorcery', 'Fiend Patron', 'Evoker'];
const uses = (cls, level, name, sub, o) => { const h = host(P(cls, level, sub, o)); return h.store[name] ? h.store[name].max : null; };
const usesBy = (cls, name, table, sub, o) => Object.entries(table).forEach(([L, n]) => eq(uses(cls, +L, name, sub, o), n, `${name} uses at level ${L}:`));

// ---------- every class: the rules the sheet itself carries ----------
const HIT_DIE = { Barbarian: 12, Bard: 8, Cleric: 8, Druid: 8, Fighter: 10, Monk: 8, Paladin: 10, Ranger: 10, Rogue: 8, Sorcerer: 6, Warlock: 8, Wizard: 6 };
const SAVES = { Barbarian: ['str', 'con'], Bard: ['dex', 'cha'], Cleric: ['wis', 'cha'], Druid: ['int', 'wis'], Fighter: ['str', 'con'], Monk: ['str', 'dex'], Paladin: ['wis', 'cha'], Ranger: ['str', 'dex'], Rogue: ['dex', 'int'], Sorcerer: ['con', 'cha'], Warlock: ['wis', 'cha'], Wizard: ['int', 'wis'] };
const CASTER = { Bard: ['full', 'cha'], Cleric: ['full', 'wis'], Druid: ['full', 'wis'], Paladin: ['half', 'cha'], Ranger: ['half', 'wis'], Sorcerer: ['full', 'cha'], Warlock: ['pact', 'cha'], Wizard: ['full', 'int'] };
CLASSES.forEach(cls => {
  rule(cls, 1, 'Hit Die and saving throws', () => { const c = data().CLASSES[cls]; eq([c.hitDie, c.saves], [HIT_DIE[cls], SAVES[cls]]); });
  rule(cls, 3, `${cls} Subclass`, () => {
    const mine = SRD_SUBS.find(s => F.SUBCLASSES[s].cls === cls);
    ok(data().CLASSES[cls].subclasses.includes(mine), `${mine} isn't offered`);
    ok(F.SUBCLASSES[mine].features.every(f => f.level >= 3), 'subclass features start at level 3');
  });
  rule(cls, 4, 'Ability Score Improvement', () => eq(data().asiLevels(cls), cls === 'Fighter' ? [4, 6, 8, 12, 14, 16, 19] : cls === 'Rogue' ? [4, 8, 10, 12, 16, 19] : [4, 8, 12, 16, 19]));
  rule(cls, 19, 'Epic Boon', () => {
    ok(data().asiLevels(cls).includes(19));
    ok(F.featOptions(sheet({ className: cls, level: 19 }), 19, { epic: true }).some(f => f.cat === 'epic'), 'boons offered at 19');
    ok(!F.featOptions(sheet({ className: cls, level: 16 }), 16).some(f => f.cat === 'epic'), 'not before 19');
  });
  if (CASTER[cls]) rule(cls, 1, cls === 'Warlock' ? 'Pact Magic' : 'Spellcasting', () => {
    const c = data().CLASSES[cls].caster; eq([c.type, c.ability], CASTER[cls]);
    if (c.type === 'full') { eq(slotsFor(cls, 1), [2]); eq(slotsFor(cls, 5), [4, 3, 2]); eq(slotsFor(cls, 11), [4, 3, 3, 3, 2, 1]); eq(slotsFor(cls, 20), [4, 3, 3, 3, 3, 2, 2, 1, 1]); }
    if (c.type === 'half') { eq(slotsFor(cls, 1), [2]); eq(slotsFor(cls, 2), [2]); eq(slotsFor(cls, 5), [4, 2]); eq(slotsFor(cls, 9), [4, 3, 2]); eq(slotsFor(cls, 13), [4, 3, 3, 1]); eq(slotsFor(cls, 17), [4, 3, 3, 3, 1]); eq(slotsFor(cls, 20), [4, 3, 3, 3, 2]); }
    if (c.type === 'pact') { eq(slotsFor(cls, 1).pact, [1, 1]); eq(slotsFor(cls, 2).pact, [2, 1]); eq(slotsFor(cls, 5).pact, [2, 3]); eq(slotsFor(cls, 9).pact, [2, 5]); eq(slotsFor(cls, 11).pact, [3, 5]); eq(slotsFor(cls, 17).pact, [4, 5]); }
  });
});

// ============================== BARBARIAN ==============================
feat('Barbarian', 1, 'Rage', () => {
  usesBy('Barbarian', 'Rage', { 1: 2, 2: 2, 3: 3, 6: 4, 12: 5, 17: 6, 20: 6 });
  const on = P('Barbarian', 1, '', { on: ['Rage'] });
  eq(on.resist, ['bludgeoning', 'piercing', 'slashing']); eq(on.advFor('save_str'), ['Rage']); eq(on.advFor('check_str'), ['Rage']);
  eq([1, 8, 9, 15, 16].map(L => W(P('Barbarian', L, '', { on: ['Rage'] }), 'Greataxe', { ability: 'str', dmgDice: '1d12' }).dmgBonus - P('Barbarian', L).mods.str), [2, 2, 3, 3, 4], 'Rage damage');
  eq(W(on, 'Longbow', { ability: 'dex', range: 'ranged' }).dmgBonus, on.mods.dex, 'no Rage damage on a DEX attack');
  const g = game(pc('Barbarian', 1, '', { weapons: [{ name: 'Greataxe', ability: 'str', dmgDice: '1d12', dmgType: 'Slashing', isProf: true }] }), { monsters: 'goblin-warrior', combat: true });
  ok(g.use('Rage').ok); ok(g.me().resist.includes('slashing')); eq(g.left('Rage'), 1); eq(g.me().turn.bonus, false, 'a Bonus Action');
  g.dispatch({ type: 'endCombat' }); ok(!g.me().resist.includes('slashing'), 'ends with the fight');
  g.use('Rage'); g.use('Rage'); eq(g.left('Rage'), 0);
  g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.left('Rage'), 1, 'one use back on a Short Rest');
  g.dispatch({ type: 'longRest', force: true }); eq(g.left('Rage'), 2, 'all back on a Long Rest');
  const heavy = game(pc('Barbarian', 1, '', { armor: 'heavy', ac: 16 }));
  ok(!heavy.use('Rage').ok, 'no Rage in Heavy armor');
});
feat('Barbarian', 1, 'Unarmored Defense', () => {
  eq(P('Barbarian', 1).ac, 10 + 2 + 2); eq(P('Barbarian', 1, '', { shield: true }).ac, 16, 'a Shield still works');
  eq(P('Barbarian', 1, '', { armor: 'medium', ac: 13 }).ac, 13, 'not in armor');
});
feat('Barbarian', 1, 'Weapon Mastery', () => eq([1, 3, 4, 9, 10, 20].map(L => P('Barbarian', L).masteries), [2, 2, 3, 3, 4, 4]));
feat('Barbarian', 2, 'Danger Sense', () => { eq(P('Barbarian', 2).advFor('save_dex'), ['Danger Sense']); ok(E.creatureFromCharacter(pc('Barbarian', 2)).saveAdv.includes('dex')); });
feat('Barbarian', 2, 'Reckless Attack', () => {
  const p = P('Barbarian', 2), h = host(p, { on: ['Reckless Attack'] });
  eq(FR.attackMods(h, { wp: W(p, 'Greataxe', { ability: 'str' }), target: foe() }).adv, ['Reckless Attack']);
  eq(FR.attackMods(h, { wp: W(p, 'Longbow', { ability: 'dex', range: 'ranged' }), target: foe() }).adv, [], 'STR attacks only');
  eq(FR.defenseMods(h, { attackerId: 'x' }).adv.length, 1, 'attacks against you have Advantage');
  eq(FR.defenseMods(host(p), { attackerId: 'x' }).adv.length, 0);
  const g = game(pc('Barbarian', 2), { monsters: 'goblin-warrior', combat: true });
  ok(g.use('Reckless Attack').ok); eq(g.me().turn.bonus, true, 'no action needed'); ok(g.me().fx.on['Reckless Attack']);
});
feat('Barbarian', 3, 'Primal Knowledge', def => {
  eq(def.skillChoice.count, 1); eq(def.skillChoice.options.length, 6);
  const p = P('Barbarian', 3, '', { stats: { str: 18, dex: 10, wis: 10, cha: 8 } });
  const x = FR.onD20(host(p, { on: ['Rage'] }), 'check', { d20: 10, total: 10 }, { skill: 'stealth', ability: 'dex', dc: 12 });
  eq(x && x.total, 14, 'Stealth with STR while raging'); ok(/Primal Knowledge/.test(x.note));
  eq(FR.onD20(host(p), 'check', { d20: 10, total: 10 }, { skill: 'stealth', ability: 'dex', dc: 12 }), null, 'not without Rage');
  eq(FR.onD20(host(p, { on: ['Rage'] }), 'check', { d20: 10, total: 10 }, { skill: 'arcana', ability: 'int', dc: 12 }), null, 'only the five skills');
  eq(FR.onD20(host(p, { on: ['Rage'] }), 'check', { d20: 10, total: 9 }, { skill: 'intimidation', ability: 'cha', dc: 5 }).total, 14, 'Intimidation too');
});
feat('Barbarian', 5, 'Extra Attack', () => { eq(P('Barbarian', 5).attacks, 2); eq(P('Barbarian', 4).attacks, 1); eq(E.creatureFromCharacter(pc('Barbarian', 5)).attacksPerAction, 2); });
feat('Barbarian', 5, 'Fast Movement', () => { eq(P('Barbarian', 5).speed, 40); eq(P('Barbarian', 5, '', { armor: 'heavy', ac: 16 }).speed, 30); eq(P('Barbarian', 5, '', { armor: 'medium', ac: 14 }).speed, 40); });
feat('Barbarian', 7, 'Feral Instinct', () => { eq(P('Barbarian', 7).advFor('initiative'), ['Feral Instinct']); ok(E.creatureFromCharacter(pc('Barbarian', 7)).effects.some(e => e.mods.adv && e.mods.adv.includes('initiative'))); });
feat('Barbarian', 7, 'Instinctive Pounce', () => {
  const g = game(pc('Barbarian', 7), { monsters: 'goblin-warrior', combat: true }), before = g.me().turn.movement;
  const r = g.use('Rage'); ok(r.ok, r.error); eq(g.me().turn.movement - before, 20, 'half of Speed 40'); ok(/Instinctive Pounce/.test(g.texts(r)));
  const g6 = game(pc('Barbarian', 6), { monsters: 'goblin-warrior', combat: true }), b6 = g6.me().turn.movement; g6.use('Rage'); eq(g6.me().turn.movement, b6, 'not at level 6');
});
const brutal = (L) => {
  const p = P('Barbarian', L), h = host(p, { on: ['Reckless Attack', 'Rage'] }), wp = W(p, 'Greataxe', { ability: 'str', dmgDice: '1d12', dmgType: 'Slashing' });
  const ctx = { wp, target: foe() }; const m = FR.attackMods(h, ctx);
  const parts = FR.onHit(h, Object.assign(ctx, { base: { text: '1d12[5] +5', amount: 10 } }));
  return { m, ctx, parts, h, wp };
};
feat('Barbarian', 9, 'Brutal Strike', () => {
  const x = brutal(9);
  eq(x.m.adv, [], 'Advantage given up'); ok(x.ctx.brutal);
  eq(part(x.parts, /Brutal Strike/).amount, 3, '1d10'); eq(x.h.effects.map(e => e.name), ['Hamstring Blow']); eq(x.h.effects[0].mods.speedPenalty, 15);
  const again = { wp: x.wp, target: foe() }; eq(FR.attackMods(x.h, again).adv, ['Reckless Attack'], 'once per turn: later attacks keep Advantage');
  eq(brutal(8).parts.filter(q => /Brutal/.test(q.text)).length, 0, 'not at level 8');
  ok(!FR.attackMods(host(P('Barbarian', 9), { on: ['Reckless Attack'] }), { wp: x.wp, target: foe(), hasDis: true }).adv.length === false, 'with Disadvantage Reckless Attack stays as it is');
  // the Encounter Table: a Poisoned Barbarian keeps Reckless Attack's Advantage (it cancels the Disadvantage), no Brutal Strike
  const gp = game(pc('Barbarian', 9, '', { weapons: [{ name: 'Greataxe', ability: 'str', dmgDice: '1d12', dmgType: 'Slashing', isProf: true, range: 'melee' }] }), { monsters: 'goblin-warrior', combat: true });
  gp.use('Reckless Attack'); gp.patch({ conditions: { poisoned: true } });
  const ra = gp.texts(gp.dispatch({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-1', attack: 'Greataxe', as: 'action' }));
  ok(!/Brutal/.test(ra) && /Advantage: Reckless Attack; Disadvantage: attacker poisoned; they cancel/.test(ra), `engine, Poisoned: no Brutal Strike: ${ra}`);
});
feat('Barbarian', 11, 'Relentless Rage', () => {
  const p = P('Barbarian', 11), h = host(p, { on: ['Rage'], selfSaves: true });
  eq(FR.onDropToZero(h), 22, 'twice the level'); eq(h.st.rrCount, 1, 'the DC goes up');
  eq(FR.onDropToZero(host(p, { on: ['Rage'], selfSaves: false })), 0, 'failed save'); eq(FR.onDropToZero(host(p, { selfSaves: true })), 0, 'only while raging');
  FR.onRest(h, 'short'); eq(h.st.rrCount, 0, 'the DC resets on a rest');
});
feat('Barbarian', 13, 'Improved Brutal Strike', () => { const x = brutal(13); eq(x.h.effects.map(e => e.name), ['Staggering Blow']); eq(part(x.parts, /Brutal Strike/).amount, 3); });
feat('Barbarian', 15, 'Persistent Rage', () => {
  const h = host(P('Barbarian', 15)); h.store.Rage.used = 5;
  ok(FR.onInitiative(h).some(s => /Persistent Rage/.test(s))); eq(h.store.Rage.used, 0);
  h.store.Rage.used = 3; FR.onInitiative(h); eq(h.store.Rage.used, 3, 'once per Long Rest');
});
feat('Barbarian', 17, 'Improved Brutal Strike', () => { const x = brutal(17); eq(part(x.parts, /Brutal Strike/).amount, 6, '2d10'); eq(x.h.effects.map(e => e.name).sort(), ['Hamstring Blow', 'Staggering Blow']); });
feat('Barbarian', 18, 'Indomitable Might', () => {
  const p = P('Barbarian', 18, '', { stats: { str: 20 } });
  eq(FR.onD20(host(p), 'check', { d20: 2, total: 9 }, { ability: 'str', dc: 15 }).total, 20); eq(FR.onD20(host(p), 'save', { d20: 2, total: 9 }, { ability: 'str', dc: 15 }).total, 20);
  eq(FR.onD20(host(p), 'check', { d20: 2, total: 9 }, { ability: 'dex' }), null);
});
// The sheet raises the two scores when you reach level 20 (js/features-ui.js sync reads these effects).
feat('Barbarian', 20, 'Primal Champion', def => eq(def.fx, [{ type: 'abil', target: 'str', value: 4, max: 25 }, { type: 'abil', target: 'con', value: 4, max: 25 }]));

feat('Path of the Berserker', 3, 'Frenzy', () => {
  const p = P('Barbarian', 3, 'Path of the Berserker'), wp = W(p, 'Greataxe', { ability: 'str', dmgDice: '1d12', dmgType: 'Slashing' });
  const h = host(p, { on: ['Rage', 'Reckless Attack'] });
  eq(part(FR.onHit(h, { wp, target: foe() }), /Frenzy/).amount, 2 * 3, 'Rage Damage 2: 2d6');
  eq(FR.onHit(h, { wp, target: foe() }).filter(x => /Frenzy/.test(x.text)).length, 0, 'first hit of the turn only');
  eq(FR.onHit(host(p, { on: ['Rage'] }), { wp, target: foe() }).filter(x => /Frenzy/.test(x.text)).length, 0, 'needs Reckless Attack');
  eq(part(FR.onHit(host(P('Barbarian', 16, 'Path of the Berserker'), { on: ['Rage', 'Reckless Attack'] }), { wp, target: foe(), brutal: false }), /Frenzy/).amount, 4 * 3, '4d6 at level 16');
});
feat('Path of the Berserker', 6, 'Mindless Rage', () => {
  const p = P('Barbarian', 6, 'Path of the Berserker');
  eq(FR.condImmunities(host(p, { on: ['Rage'] })), ['charmed', 'frightened']); eq(FR.condImmunities(host(p)), []);
  const g = game(pc('Barbarian', 6, 'Path of the Berserker'), { monsters: 'goblin-warrior', combat: true });
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'frightened', on: true }); ok(g.me().conditions.frightened);
  g.use('Rage'); ok(!g.me().conditions.frightened, 'entering Rage ends Frightened'); ok(g.me().conditionImmune.includes('charmed'));
});
feat('Path of the Berserker', 10, 'Retaliation', () => {
  const p = P('Barbarian', 10, 'Path of the Berserker'), h = host(p);
  FR.onDamaged(h, [{ amount: 7, type: 'slashing' }], { attack: true, melee: true, source: foe() });
  eq(h.retaliated && h.retaliated.id, 'foe-1'); ok(h.reactionUsed, 'uses the Reaction');
  const far = host(p); FR.onDamaged(far, [{ amount: 7, type: 'piercing' }], { attack: true, melee: false, source: foe() }); ok(!far.retaliated, 'not against a ranged attacker');
  const spent = host(p, { reaction: false }); FR.onDamaged(spent, [{ amount: 7, type: 'slashing' }], { attack: true, melee: true, source: foe() }); ok(!spent.retaliated, 'needs the Reaction');
});
feat('Path of the Berserker', 14, 'Intimidating Presence', () => {
  within(12, s => game(pc('Barbarian', 14, 'Path of the Berserker', { stats: { str: 20 } }), { monsters: { monster: 'goblin-warrior', count: 4 }, combat: true, seed: s }), g => {
    const r = g.use('Intimidating Presence'); ok(r.ok, r.error); eq(g.left('Intimidating Presence'), 0); eq(g.me().turn.bonus, false);
    ok(r.events.filter(e => e.type === 'save').every(e => e.dc === 8 + 5 + 5 && e.ability === 'wis'), 'WIS save, DC 8 + STR + PB'); eq(r.events.filter(e => e.type === 'save').length, 4, 'every enemy');
    return g.creatures().some(c => c.side === 'enemy' && c.conditions.frightened);
  }, 'no goblin was ever Frightened');
  const g = game(pc('Barbarian', 14, 'Path of the Berserker'), { monsters: 'goblin-warrior' });
  ok(g.use('Intimidating Presence').ok); const rage = g.left('Rage');
  const r2 = g.use('Intimidating Presence'); ok(r2.ok, r2.error); eq(g.left('Rage'), rage - 1, 'a Rage use restores it');
});

// ============================== BARD ==============================
feat('Bard', 1, 'Bardic Inspiration', def => {
  eq(uses('Bard', 1, 'Bardic Inspiration', '', { stats: { cha: 18 } }), 4, 'CHA modifier uses'); eq(uses('Bard', 1, 'Bardic Inspiration', '', { stats: { cha: 8 } }), 1, 'at least 1');
  eq([1, 4, 5, 9, 10, 14, 15, 20].map(L => F.dice(def.roll, P('Bard', L).ctx)), ['1d6', '1d6', '1d8', '1d8', '1d10', '1d10', '1d12', '1d12']);
  const g = game([pc('Bard', 3), pc('Fighter', 3)], { monsters: 'goblin-warrior', combat: true });
  ok(!g.use('Bardic Inspiration', { target: 'pc-1' }).ok, 'not on yourself');
  const r = g.use('Bardic Inspiration', { target: 'pc-2' }); ok(r.ok, r.error); eq(g.getCreature('pc-2').fx.inspiration.die, '1d6'); eq(g.me().turn.bonus, false); eq(g.left('Bardic Inspiration'), 2);
  const any = host(P('Fighter', 1), { st: { inspiration: { die: '1d6', from: 'Bard' } }, die: 4 });
  eq(FR.onD20(any, 'save', { d20: 8, total: 10 }, { dc: 13 }).total, 14, 'added to a failed roll'); ok(!any.st.inspiration, 'used up');
  const keep = host(P('Fighter', 1), { st: { inspiration: { die: '1d6', from: 'Bard' } } }); eq(FR.onD20(keep, 'save', { d20: 15, total: 17 }, { dc: 13 }), null); ok(keep.st.inspiration, 'kept on a success');
  eq(E.creatureFromCharacter(pc('Bard', 4)).resources['Bardic Inspiration'].recharge, 'long');
});
feat('Bard', 2, 'Expertise', def => { eq([2, 8].map(L => F.scale(def.expertise, P('Bard', L).ctx)), [2, 2]); const c = E.creatureFromCharacter(pc('Bard', 2, '', { skills: { persuasion: true, stealth: true }, expertise: { persuasion: true } })); eq([c.skillBonuses.persuasion, c.skillBonuses.stealth], [3 + 4, 2 + 2], 'double Proficiency Bonus'); });
feat('Bard', 2, 'Jack of All Trades', () => {
  ok(P('Bard', 2).jack); ok(!P('Bard', 1).jack);
  const c = E.creatureFromCharacter(pc('Bard', 9, '', { skills: { persuasion: true } })); eq([c.skillBonuses.athletics, c.skillBonuses.persuasion], [3 + 2, 3 + 4], 'half PB (rounded down) only without proficiency');
});
feat('Bard', 5, 'Font of Inspiration', () => {
  eq(E.creatureFromCharacter(pc('Bard', 5)).resources['Bardic Inspiration'].recharge, 'short', 'back on a Short Rest');
  const g = game(pc('Bard', 5, '', { spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 } } }));
  g.used('Bardic Inspiration', 2);
  const r = g.use('Font of Inspiration'); ok(r.ok, r.error); eq(g.left('Bardic Inspiration'), 2, 'one use back'); eq(g.me().slots[1].used, 1, 'a spell slot spent');
  const none = game(pc('Bard', 5)); none.used('Bardic Inspiration', 1); ok(!none.use('Font of Inspiration').ok, 'needs a spell slot');
  const full = game(pc('Bard', 5, '', { spellSlots: { 1: { max: 4, used: 0 } } })); ok(!full.use('Font of Inspiration').ok, 'nothing to regain'); eq(full.me().slots[1].used, 0);
});
feat('Bard', 7, 'Countercharm', () => {
  const p = P('Bard', 7), h = host(p, { d20s: [4, 17] });
  const x = FR.onD20(h, 'save', { d20: 3, total: 5 }, { dc: 14, against: 'charmed' }); eq(x.d20, 17, 'rerolled with Advantage'); ok(h.reactionUsed);
  eq(FR.onD20(host(p, { d20s: [17, 17] }), 'save', { d20: 3, total: 5 }, { dc: 14, against: 'poisoned' }), null, 'Charmed and Frightened only');
  eq(FR.onD20(host(p, { d20s: [17, 17], reaction: false }), 'save', { d20: 3, total: 5 }, { dc: 14, against: 'frightened' }), null, 'needs the Reaction');
});
rule('Bard', 9, 'Expertise', () => eq(F.scale(F.CLASSES.Bard.find(f => f.expertise).expertise, P('Bard', 9).ctx), 4, 'two more skills'));
text('Bard', 10, 'Magical Secrets', /Bard, Cleric, Druid and Wizard/);
feat('Bard', 18, 'Superior Inspiration', () => {
  const h = host(P('Bard', 18)); h.store['Bardic Inspiration'].used = 3; FR.onInitiative(h); eq(h.store['Bardic Inspiration'].max - h.store['Bardic Inspiration'].used, 2, 'back up to two');
  const full = host(P('Bard', 18)); full.store['Bardic Inspiration'].used = 1; FR.onInitiative(full); eq(full.store['Bardic Inspiration'].used, 1, 'nothing if you have two or more');
});
text('Bard', 20, 'Words of Creation', /Power Word Heal and Power Word Kill/);

feat('College of Lore', 3, 'Bonus Proficiencies', def => eq([def.skillChoice.count, def.skillChoice.options], [3, 'all']));
feat('College of Lore', 3, 'Cutting Words', () => {
  const p = P('Bard', 3, 'College of Lore'), h = host(p, { die: 4 });
  const r = FR.onDamaged(h, [{ amount: 10, type: 'slashing' }], { attack: true, source: foe() }); eq(r.parts[0].amount, 6, 'the die comes off the damage'); eq(h.store['Bardic Inspiration'].used, 1); ok(h.reactionUsed);
  const dry = host(p); dry.store['Bardic Inspiration'].used = dry.store['Bardic Inspiration'].max; eq(FR.onDamaged(dry, [{ amount: 10, type: 'slashing' }], { attack: true }).parts[0].amount, 10, 'needs a use');
});
text('College of Lore', 6, 'Magical Discoveries', /two spells from the Cleric, Druid or Wizard/);
feat('College of Lore', 14, 'Peerless Skill', () => {
  const p = P('Bard', 14, 'College of Lore'), h = host(p, { die: 5 });
  eq(FR.onD20(h, 'check', { d20: 6, total: 9 }, { dc: 13 }).total, 14); eq(h.store['Bardic Inspiration'].used, 1);
  const miss = host(p, { die: 1 }); FR.onD20(miss, 'attack', { d20: 6, total: 9 }, { dc: 15 }); eq(miss.store['Bardic Inspiration'].used, 0, 'not spent if the roll still fails');
  eq(FR.onD20(host(p), 'save', { d20: 6, total: 9 }, { dc: 13 }), null, 'checks and attacks only');
});

// ============================== CLERIC ==============================
feat('Cleric', 1, 'Divine Order', def => {
  eq(def.choices.map(c => c.name), ['Protector', 'Thaumaturge']);
  const c = E.creatureFromCharacter(pc('Cleric', 1, '', { stats: { int: 10, wis: 16 }, choices: { 'Divine Order': 'Thaumaturge' } })); eq([c.skillBonuses.arcana, c.skillBonuses.religion], [3, 3], 'WIS modifier added to Arcana and Religion');
  eq(E.creatureFromCharacter(pc('Cleric', 1, '', { stats: { int: 10, wis: 16 }, choices: { 'Divine Order': 'Protector' } })).skillBonuses.arcana, 0);
});
feat('Cleric', 2, 'Channel Divinity', def => {
  usesBy('Cleric', 'Channel Divinity', { 2: 2, 5: 2, 6: 3, 17: 3, 18: 4 });
  eq([2, 7, 13, 18].map(L => F.dice(def.options[0].use.heal, P('Cleric', L, '', { stats: { wis: 16 } }).ctx)), ['1d8+3', '2d8+3', '3d8+3', '4d8+3'], 'Divine Spark dice');
  const me = pc('Cleric', 5, '', { stats: { wis: 18 }, spellAbility: 'wis', hp: 10, maxHp: 40 });
  const g = game(me, { monsters: 'ogre', combat: true });
  const r = g.use('Channel Divinity', { option: 'Divine Spark (heal)', target: 'pc-1' }); ok(r.ok, r.error); ok(g.me().hp > 10, 'healed'); eq(g.left('Channel Divinity'), 1); eq(g.me().turn.action, false, 'a Magic action');
  const g2 = game(me, { monsters: 'ogre' }), hp = g2.getCreature('ogre-1').hp;
  const r2 = g2.use('Channel Divinity', { option: 'Divine Spark (harm)', target: 'ogre-1' }); ok(r2.events.some(e => e.type === 'save' && e.ability === 'con' && e.dc === 8 + 3 + 4)); ok(g2.getCreature('ogre-1').hp < hp, 'damage, half on a save');
  within(10, s => game(me, { monsters: [{ monster: 'zombie', count: 3 }, 'ogre'], seed: s }), g3 => { const r3 = g3.use('Channel Divinity', { option: 'Turn Undead' }); ok(r3.ok, r3.error); eq(r3.events.filter(e => e.type === 'save').length, 3, 'undead only'); return g3.creatures().some(c => c.conditions.frightened && c.conditions.incapacitated); }, 'no zombie was ever turned');
  g.dispatch({ type: 'endCombat' }); g.use('Channel Divinity', { option: 'Divine Spark (heal)', target: 'pc-1' }); eq(g.left('Channel Divinity'), 0);
  g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.left('Channel Divinity'), 1, 'one use back on a Short Rest');
});
feat('Cleric', 5, 'Sear Undead', () => {
  const me = pc('Cleric', 5, '', { stats: { wis: 18 }, spellAbility: 'wis' });
  within(10, s => game(me, { monsters: { monster: 'zombie', count: 3 }, seed: s }), g => { const hp = g.creatures().filter(c => c.side === 'enemy').map(c => c.hp); g.use('Channel Divinity', { option: 'Turn Undead' }); return g.creatures().filter(c => c.side === 'enemy').some((c, i) => c.conditions.frightened && c.hp < hp[i]); }, 'no failed save dealt Radiant damage');
  const low = game(pc('Cleric', 4, '', { stats: { wis: 18 }, spellAbility: 'wis' }), { monsters: { monster: 'zombie', count: 3 } }), hp = low.creatures().filter(c => c.side === 'enemy').map(c => c.hp);
  low.use('Channel Divinity', { option: 'Turn Undead' }); eq(low.creatures().filter(c => c.side === 'enemy').map(c => c.hp), hp, 'no damage at level 4');
});
feat('Cleric', 7, 'Blessed Strikes', def => {
  eq(def.choices.map(c => c.name), ['Divine Strike', 'Potent Spellcasting']);
  const p = P('Cleric', 7, '', { choices: { 'Blessed Strikes': 'Divine Strike' } }), h = host(p), wp = W(p, 'Mace', { ability: 'str' });
  eq(part(FR.onHit(h, { wp, target: foe() }), /Divine Strike/).amount, 3, '1d8'); eq(FR.onHit(h, { wp, target: foe() }).length, 0, 'once per turn');
  const ps = P('Cleric', 7, '', { stats: { wis: 18 }, choices: { 'Blessed Strikes': 'Potent Spellcasting' } });
  eq(F.spellDamageBonus(null, E.creatureFromCharacter(pc('Cleric', 7, '', { stats: { wis: 18 }, choices: { 'Blessed Strikes': 'Potent Spellcasting' } })), { spell: 'Sacred Flame', level: 0 }), 4, 'WIS modifier on cantrip damage');
  eq(FR.onHit(host(ps), { wp, target: foe() }).length, 0);
});
feat('Cleric', 10, 'Divine Intervention', () => {
  eq(uses('Cleric', 10, 'Divine Intervention'), 1);
  const g = game(pc('Cleric', 10), { monsters: 'ogre', combat: true }); const r = g.use('Divine Intervention'); ok(r.ok, r.error); eq(g.left('Divine Intervention'), 0); eq(g.me().turn.action, false, 'a Magic action'); ok(!g.use('Divine Intervention').ok, 'once per Long Rest');
});
feat('Cleric', 14, 'Improved Blessed Strikes', () => {
  const p = P('Cleric', 14, '', { choices: { 'Blessed Strikes': 'Divine Strike' } }); eq(part(FR.onHit(host(p), { wp: W(p, 'Mace', { ability: 'str' }), target: foe() }), /Divine Strike/).amount, 6, '2d8');
});
text('Cleric', 20, 'Greater Divine Intervention', /Wish/);

feat('Life Domain', 3, 'Life Domain Spells', () => { const sp = E.ALWAYS_PREPARED && E.ALWAYS_PREPARED['Life Domain']; if (sp) { ok(sp[3].includes('Cure Wounds') && sp[3].includes('Bless')); ok(sp[9].includes('Mass Cure Wounds')); } });
feat('Life Domain', 3, 'Disciple of Life', () => {
  const life = E.creatureFromCharacter(pc('Cleric', 3, 'Life Domain'));
  eq(F.healBonus(null, life, life, { spell: 'Cure Wounds', level: 1, slotLevel: 2 }), 4, '2 + slot level'); eq(F.healBonus(null, life, life, { spell: 'Cure Wounds', level: 1, slotLevel: 1 }), 3);
  eq(F.healBonus(null, life, life, { spell: 'Fire Bolt', level: 0 }), 0);
});
feat('Life Domain', 3, 'Preserve Life', () => {
  const g = game([pc('Cleric', 6, 'Life Domain', { spellAbility: 'wis' }), pc('Fighter', 6, '', { hp: 5, maxHp: 60 })], { monsters: 'ogre' });
  const r = g.use('Channel Divinity', { option: 'Preserve Life', target: 'pc-2' }); ok(r.ok, r.error);
  eq(g.getCreature('pc-2').hp, 30, '5 x level = 30, and never above half of the HP maximum'); eq(g.left('Channel Divinity'), 2);
});
feat('Life Domain', 6, 'Blessed Healer', () => {
  const g = game([pc('Cleric', 6, 'Life Domain', { hp: 20, maxHp: 40 }), pc('Fighter', 6)], {});
  const me = g.me(), other = g.getCreature('pc-2');
  let healed = 0; const api = { emit: () => {}, heal: (c, n) => { healed = n; } };
  F.healBonus(api, me, other, { spell: 'Cure Wounds', level: 1, slotLevel: 3 }); eq(healed, 5, 'you regain 2 + slot level');
  healed = 0; F.healBonus(api, me, me, { spell: 'Cure Wounds', level: 1, slotLevel: 3 }); eq(healed, 0, 'not when you heal yourself');
});
feat('Life Domain', 17, 'Supreme Healing', () => {
  ok(P('Cleric', 17, 'Life Domain').of('maxHealing').length === 1);
  const g = game(pc('Cleric', 17, 'Life Domain', { stats: { wis: 20 }, spellAbility: 'wis', hp: 1, maxHp: 120 }), { monsters: 'ogre' });
  g.use('Channel Divinity', { option: 'Divine Spark (heal)', target: 'pc-1' }); eq(g.me().hp, 1 + 3 * 8 + 5, 'Divine Spark 3d8+5 at its maximum');
  const c = E.creatureFromCharacter(pc('Cleric', 17, 'Life Domain'));
  eq(F.healBonus(null, c, c, { spell: 'Cure Wounds', level: 1, slotLevel: 1, dice: '2d8', rolled: 7 }), 3 + 9, 'a spell: Disciple of Life 3, and the 2d8 topped up from 7 to 16');
  eq(F.diceMax('3d8+5'), 29);
});

// ============================== DRUID ==============================
text('Druid', 1, 'Druidic', /secret language/i);
feat('Druid', 1, 'Primal Order', def => {
  eq(def.choices.map(c => c.name), ['Magician', 'Warden']);
  const c = E.creatureFromCharacter(pc('Druid', 1, '', { stats: { int: 10, wis: 16 }, choices: { 'Primal Order': 'Magician' } })); eq([c.skillBonuses.arcana, c.skillBonuses.nature], [3, 3], 'WIS modifier added to Arcana and Nature');
});
feat('Druid', 2, 'Wild Shape', def => {
  usesBy('Druid', 'Wild Shape', { 2: 2, 5: 2, 6: 3, 16: 3, 17: 4 }); ok(/CR/.test(def.text), 'the text gives the form limits');
  const g = game(pc('Druid', 5), { monsters: 'goblin-warrior', combat: true });
  const r = g.use('Wild Shape'); ok(r.ok, r.error); eq(g.me().tempHp, 5, 'Temporary HP equal to the Druid level'); eq(g.me().turn.bonus, false); eq(g.left('Wild Shape'), 1);
  g.dispatch({ type: 'endCombat' }); g.use('Wild Shape'); g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.left('Wild Shape'), 1, 'one use back on a Short Rest');
});
text('Druid', 2, 'Wild Companion', /Find Familiar/);
feat('Druid', 5, 'Wild Resurgence', () => {
  const slots = { 1: { max: 4, used: 0 } };
  const g = game(pc('Druid', 5, '', { spellSlots: slots }));
  ok(!g.use('Wild Resurgence', { option: 'Spell slot to Wild Shape use' }).ok, 'only with no Wild Shape uses left');
  g.used('Wild Shape', 2); const r = g.use('Wild Resurgence', { option: 'Spell slot to Wild Shape use' }); ok(r.ok, r.error);
  eq([g.left('Wild Shape'), g.me().slots[1].used, g.left('Wild Resurgence')], [1, 1, 1], 'a slot for a use; it does not spend the once-per-rest trade');
  const r2 = g.use('Wild Resurgence', { option: 'Wild Shape use to a level 1 slot' }); ok(r2.ok, r2.error);
  eq([g.left('Wild Shape'), g.me().slots[1].used, g.left('Wild Resurgence')], [0, 0, 0], 'a use for a level 1 slot, once per Long Rest');
  ok(!g.use('Wild Resurgence', { option: 'Wild Shape use to a level 1 slot' }).ok);
});
feat('Druid', 7, 'Elemental Fury', def => {
  eq(def.choices.map(c => c.name), ['Potent Spellcasting', 'Primal Strike']);
  const p = P('Druid', 7, '', { choices: { 'Elemental Fury': 'Primal Strike' } }), h = host(p), wp = W(p, 'Quarterstaff', { ability: 'str' });
  eq(part(FR.onHit(h, { wp, target: foe() }), /Primal Strike/).amount, 3, '1d8'); eq(FR.onHit(h, { wp, target: foe() }).length, 0, 'once per turn');
  eq(F.spellDamageBonus(null, E.creatureFromCharacter(pc('Druid', 7, '', { stats: { wis: 18 }, choices: { 'Elemental Fury': 'Potent Spellcasting' } })), { spell: 'Produce Flame', level: 0 }), 4);
});
feat('Druid', 15, 'Improved Elemental Fury', () => { const p = P('Druid', 15, '', { choices: { 'Elemental Fury': 'Primal Strike' } }); eq(part(FR.onHit(host(p), { wp: W(p, 'Quarterstaff', { ability: 'str' }), target: foe() }), /Primal Strike/).amount, 6, '2d8'); });
text('Druid', 18, 'Beast Spells', /Beast form/i);
feat('Druid', 20, 'Archdruid', () => {
  const h = host(P('Druid', 20)); h.store['Wild Shape'].used = 4; ok(FR.onInitiative(h).some(s => /Archdruid/.test(s))); eq(h.store['Wild Shape'].used, 3, 'one use back with none left');
  const h2 = host(P('Druid', 20)); h2.store['Wild Shape'].used = 2; FR.onInitiative(h2); eq(h2.store['Wild Shape'].used, 2);
  const g = game(pc('Druid', 20, '', { spellSlots: { 4: { max: 3, used: 3 } } })); g.used('Wild Shape', 2);
  const r = g.use('Archdruid'); ok(r.ok, r.error); eq([g.left('Wild Shape'), g.me().slots[4].used], [0, 2], 'two uses become one level 4 slot'); ok(!g.use('Archdruid').ok, 'once per Long Rest');
});
feat('Circle of the Land', 3, 'Circle of the Land Spells', def => eq(def.choices.map(c => [c.name, c.land]), [['Arid', 'fire'], ['Polar', 'cold'], ['Temperate', 'lightning'], ['Tropical', 'poison']]));
feat('Circle of the Land', 3, "Land's Aid", def => {
  eq([3, 10, 14].map(L => F.dice(def.use.damage.dice, P('Druid', L).ctx)), ['2d6', '3d6', '4d6']);
  const g = game([pc('Druid', 3, 'Circle of the Land', { spellAbility: 'wis' }), pc('Fighter', 3, '', { hp: 5, maxHp: 30 })], { monsters: { monster: 'goblin-warrior', count: 2 }, combat: true });
  const r = g.use("Land's Aid"); ok(r.ok, r.error); eq(g.left('Wild Shape'), 1, 'a Wild Shape use'); eq(g.me().turn.action, false, 'a Magic action');
  eq(r.events.filter(e => e.type === 'save' && e.ability === 'con').length, 2, 'CON save for each enemy'); ok(g.getCreature('pc-2').hp > 5, 'the most hurt ally is healed');
});
feat('Circle of the Land', 6, 'Natural Recovery', () => {
  const h = host(P('Druid', 6, 'Circle of the Land'), { recover: [2, 1] });
  ok(FR.onRest(h, 'short').some(s => /Natural Recovery/.test(s))); eq(h.recovered, [3, 5], 'slot levels up to half the level, none above 5'); eq(h.store['Natural Recovery'].used, 1);
  eq(FR.onRest(h, 'short').length, 0, 'once per Long Rest');
});
feat('Circle of the Land', 10, "Nature's Ward", () => {
  const p = P('Druid', 10, 'Circle of the Land', { choices: { 'Circle of the Land Spells': 'Polar' } }); eq(p.condImmune, ['poisoned']); eq(p.resist, ['cold']);
  eq(P('Druid', 10, 'Circle of the Land', { choices: { 'Circle of the Land Spells': 'Arid' } }).resist, ['fire']);
});
feat('Circle of the Land', 14, "Nature's Sanctuary", () => {
  const g = game(pc('Druid', 14, 'Circle of the Land'), { monsters: 'ogre', combat: true });
  const r = g.use("Nature's Sanctuary"); ok(r.ok, r.error); eq(g.left('Wild Shape'), 2, 'a Wild Shape use'); eq(g.me().turn.action, false); ok(/Half Cover/.test(g.texts(r)));
});

// ============================== FIGHTER ==============================
feat('Fighter', 1, 'Fighting Style', def => {
  ok(def.style); eq(F.featOptions(sheet({ className: 'Fighter' }), 1, { fightingStyle: true }).filter(f => f.cat === 'fightingStyle' && !f.pack).map(f => f.name).sort(), ['Archery', 'Defense', 'Great Weapon Fighting', 'Two-Weapon Fighting']);
  eq(P('Fighter', 1, '', { armor: 'heavy', ac: 16, choices: { 'Fighting Style': 'Defense' } }).ac, 17);
  const a = P('Fighter', 1, '', { choices: { 'Fighting Style': 'Archery' } }); eq(W(a, 'Longbow', { ability: 'dex', range: 'ranged' }).toHit, 2 + 2 + 2);
});
feat('Fighter', 1, 'Second Wind', () => {
  usesBy('Fighter', 'Second Wind', { 1: 2, 3: 2, 4: 3, 9: 3, 10: 4, 20: 4 });
  const g = game(pc('Fighter', 3, '', { hp: 5, maxHp: 40 }), { monsters: 'goblin-warrior', combat: true });
  const r = g.use('Second Wind'); ok(r.ok, r.error); ok(g.me().hp >= 5 + 1 + 3 && g.me().hp <= 5 + 10 + 3, '1d10 + level'); eq(g.me().turn.bonus, false); eq(g.left('Second Wind'), 1);
  g.dispatch({ type: 'endCombat' }); g.use('Second Wind'); g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.left('Second Wind'), 1, 'one use back on a Short Rest');
});
feat('Fighter', 1, 'Weapon Mastery', () => eq([1, 4, 10, 16].map(L => P('Fighter', L).masteries), [3, 4, 5, 6]));
feat('Fighter', 2, 'Action Surge', () => {
  usesBy('Fighter', 'Action Surge', { 2: 1, 16: 1, 17: 2 });
  const g = game(pc('Fighter', 17, '', { weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] }), { monsters: 'ogre', combat: true });
  g.dispatch({ type: 'takeAction', actor: 'pc-1', action: 'dodge' }); eq(g.me().turn.action, false);
  const r = g.use('Action Surge'); ok(r.ok, r.error); eq(g.me().turn.action, true, 'one more action'); eq(g.me().turn.bonus, true, 'no action needed');
  ok(!g.use('Action Surge').ok, 'only once on a turn'); eq(g.left('Action Surge'), 1);
  g.dispatch({ type: 'endCombat' }); g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.left('Action Surge'), 2, 'back on a Short Rest');
});
feat('Fighter', 2, 'Tactical Mind', () => {
  const p = P('Fighter', 2), h = host(p, { die: 6, askReroll: true });
  const x = FR.onD20(h, 'check', { d20: 5, total: 8 }, { dc: 12, ability: 'str' }); eq(x.total, 14); eq(h.store['Second Wind'].used, 1);
  const miss = host(p, { die: 1, askReroll: true }); FR.onD20(miss, 'check', { d20: 5, total: 8 }, { dc: 12 }); eq(miss.store['Second Wind'].used, 0, 'not spent if the check still fails');
  const no = host(p, { die: 6, askReroll: false }); eq(FR.onD20(no, 'check', { d20: 5, total: 8 }, { dc: 12 }), null, 'you are asked first');
  eq(FR.onD20(host(p, { die: 6, askReroll: true }), 'save', { d20: 5, total: 8 }, { dc: 12 }), null, 'ability checks only');
});
feat('Fighter', 5, 'Extra Attack', () => eq([4, 5, 10].map(L => P('Fighter', L).attacks), [1, 2, 2]));
feat('Fighter', 5, 'Tactical Shift', () => {
  const g = game(pc('Fighter', 5, '', { hp: 5, maxHp: 40 }), { monsters: 'goblin-warrior', combat: true }), before = g.me().turn.movement;
  const r = g.use('Second Wind'); eq(g.me().turn.movement - before, 15, 'half of Speed 30'); ok(g.me().turn.disengaged, 'no Opportunity Attacks'); ok(/Tactical Shift/.test(g.texts(r)));
  const g4 = game(pc('Fighter', 4, '', { hp: 5, maxHp: 40 }), { monsters: 'goblin-warrior', combat: true }), b4 = g4.me().turn.movement; g4.use('Second Wind'); eq(g4.me().turn.movement, b4);
});
feat('Fighter', 9, 'Indomitable', () => {
  usesBy('Fighter', 'Indomitable', { 9: 1, 13: 2, 17: 3 });
  const h = host(P('Fighter', 9), { d20s: [12] }); const x = FR.onD20(h, 'save', { d20: 4, total: 6 }, { dc: 15 }); eq(x.total, 6 - 4 + 12 + 9, 'reroll plus the Fighter level'); eq(h.store.Indomitable.used, 1);
  eq(FR.onD20(h, 'save', { d20: 4, total: 6 }, { dc: 15 }), null, 'no uses left');
});
text('Fighter', 9, 'Tactical Master', /Push, Sap or Slow/);
feat('Fighter', 11, 'Two Extra Attacks', () => { eq(P('Fighter', 11).attacks, 3); eq(E.creatureFromCharacter(pc('Fighter', 11)).attacksPerAction, 3); });
feat('Fighter', 13, 'Studied Attacks', () => {
  const p = P('Fighter', 13), h = host(p), wp = W(p, 'Longsword', { ability: 'str' });
  FR.onMiss(h, { wp, target: foe() }); eq(FR.attackMods(h, { wp, target: foe() }).adv, ['Studied Attacks']); eq(FR.attackMods(h, { wp, target: foe() }).adv, [], 'the next attack only');
  FR.onMiss(h, { wp, target: foe() }); eq(FR.attackMods(h, { wp, target: foe({ id: 'other' }) }).adv, [], 'against that creature only');
});
feat('Fighter', 20, 'Three Extra Attacks', () => eq([19, 20].map(L => P('Fighter', L).attacks), [3, 4]));

feat('Champion', 3, 'Improved Critical', () => { eq(P('Fighter', 3, 'Champion').critRange, 19); eq(P('Fighter', 3).critRange, 20); eq(E.creatureFromCharacter(pc('Fighter', 3, 'Champion')).critRange, 19); });
feat('Champion', 3, 'Remarkable Athlete', () => {
  const p = P('Fighter', 3, 'Champion'); eq(p.advFor('initiative'), ['Remarkable Athlete']); eq(p.advFor('skill_athletics'), ['Remarkable Athlete']);
  const h = host(p); FR.onHit(h, { wp: W(p, 'Longsword', { ability: 'str' }), target: foe(), crit: true }); eq(h.moves, [['free', 15, 'Remarkable Athlete']], 'after a Critical Hit: half Speed, no Opportunity Attacks');
  const n = host(p); FR.onHit(n, { wp: W(p, 'Longsword', { ability: 'str' }), target: foe() }); eq(n.moves, []);
});
feat('Champion', 7, 'Additional Fighting Style', def => { ok(def.style); eq(P('Fighter', 7, 'Champion', { armor: 'heavy', ac: 16, choices: { 'Fighting Style': 'Archery', 'Additional Fighting Style': 'Defense' } }).ac, 17); });
feat('Champion', 10, 'Heroic Warrior', () => {
  const p = P('Fighter', 10, 'Champion'), h = host(p, { st: { combat: true } }); ok(FR.onTurnStart(h).some(s => /Heroic Warrior/.test(s))); ok(h.st.heroic);
  eq(FR.onTurnStart(h).length, 0, 'not when you already have it'); const out = host(p); FR.onTurnStart(out); ok(!out.st.heroic, 'in combat only');
});
feat('Champion', 15, 'Superior Critical', () => eq([14, 15].map(L => P('Fighter', L, 'Champion').critRange), [19, 18]));
feat('Champion', 18, 'Survivor', () => {
  const p = P('Fighter', 18, 'Champion', { stats: { con: 16 } }); eq(p.advFor('death'), ['Survivor']);
  eq(FR.onD20(host(p), 'death', { d20: 18, total: 18 }, {}).d20, 20, '18 to 20 counts as a 20'); eq(FR.onD20(host(p), 'death', { d20: 17, total: 17 }, {}), null);
  const h = host(p, { hp: 10, maxHp: 30 }); FR.onTurnStart(h); eq(h.heals, [8], 'Bloodied: 5 + CON modifier at the start of your turn');
  const fine = host(p, { hp: 20, maxHp: 30 }); FR.onTurnStart(fine); eq(fine.heals, []); const down = host(p, { hp: 0, maxHp: 30 }); FR.onTurnStart(down); eq(down.heals, []);
});

// ============================== MONK ==============================
const fists = { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', dmgType: 'Bludgeoning', isProf: true };
const monk = (L, sub, o = {}) => pc('Monk', L, sub, Object.assign({ stats: { str: 10, dex: 16, wis: 16 }, weapons: [fists] }, o));
feat('Monk', 1, 'Martial Arts', () => {
  eq([1, 4, 5, 10, 11, 16, 17].map(L => P('Monk', L).martialArts), ['1d6', '1d6', '1d8', '1d8', '1d10', '1d10', '1d12']);
  const p = P('Monk', 1, '', { stats: { str: 10, dex: 16 } }), u = W(p, 'Unarmed Strike', { ability: 'str', dmgDice: '1' });
  eq([u.ability, u.dmgDice, u.toHit, u.dmgBonus], ['dex', '1d6', 5, 3], 'DEX and the Martial Arts die'); eq(W(p, 'Shortsword', { ability: 'str', dmgDice: '1d6' }).ability, 'dex', 'Monk weapons too');
  eq(W(p, 'Greatsword', { ability: 'str', dmgDice: '2d6' }).ability, 'str', 'not a Monk weapon');
  // the Bonus Action Unarmed Strike: an Auto monk makes it after the Attack action
  within(6, s => game(monk(1), { monsters: 'ogre', auto: true, seed: s }), g => { g.dispatch({ type: 'startCombat', runAuto: true }); return g.log().filter(e => /Unarmed Strike/.test(e.text || '') && /attack/i.test(e.type || '')).length >= 2 || (g.log().map(e => e.text).join('\n').match(/Unarmed Strike/g) || []).length >= 2; });
});
feat('Monk', 1, 'Unarmored Defense', () => { const o = { stats: { dex: 16, wis: 16 } }; eq(P('Monk', 1, '', o).ac, 16); eq(P('Monk', 1, '', Object.assign({ shield: true, ac: 12 }, o)).ac, 10, 'not with a Shield (the AC box holds the Shield\'s +2; a Monk has no Shield training, so it gives nothing)'); eq(P('Monk', 1, '', Object.assign({ armor: 'light', ac: 12 }, o)).ac, 12, 'not in armor'); });
feat('Monk', 2, "Monk's Focus", def => {
  eq([2, 7, 20].map(L => uses('Monk', L, "Monk's Focus")), [2, 7, 20], 'Focus Points = Monk level');
  eq(def.options.map(o => [o.name, o.cost || 0]), [['Flurry of Blows', 1], ['Patient Defense', 1], ['Step of the Wind', 1], ['Patient Defense (Disengage only)', 0], ['Step of the Wind (Dash only)', 0]]);
  const g = game(monk(4), { monsters: 'ogre', combat: true });
  const r = g.use("Monk's Focus", { option: 'Flurry of Blows', target: 'ogre-1' }); ok(r.ok, r.error); eq(g.left("Monk's Focus"), 3, '1 Focus Point'); eq(g.me().turn.bonus, false);
  eq(r.events.filter(e => /^attack/.test(e.type)).length, 2, 'two Unarmed Strikes');
  const g2 = game(monk(5), { monsters: 'ogre', combat: true });
  ok(g2.use("Monk's Focus", { option: 'Patient Defense' }).ok); eq(g2.left("Monk's Focus"), 4); ok(g2.me().turn.disengaged && g2.me().effects.some(e => e.name === 'Dodge'), 'Disengage and Dodge');
  const g3 = game(monk(5), { monsters: 'ogre', combat: true }), mv = g3.me().turn.movement;
  ok(g3.use("Monk's Focus", { option: 'Step of the Wind' }).ok); ok(g3.me().turn.disengaged && g3.me().turn.movement > mv, 'Disengage and Dash'); eq(g3.left("Monk's Focus"), 4);
  const g4 = game(monk(5), { monsters: 'ogre', combat: true });
  ok(g4.use("Monk's Focus", { option: 'Patient Defense (Disengage only)' }).ok); eq(g4.left("Monk's Focus"), 5, 'free'); ok(g4.me().turn.disengaged && !g4.me().effects.some(e => e.name === 'Dodge')); eq(g4.me().turn.bonus, false);
  const g5 = game(monk(5), { monsters: 'ogre', combat: true }), m5 = g5.me().turn.movement;
  ok(g5.use("Monk's Focus", { option: 'Step of the Wind (Dash only)' }).ok); eq(g5.left("Monk's Focus"), 5); ok(g5.me().turn.movement > m5 && !g5.me().turn.disengaged);
  g.dispatch({ type: 'endCombat' }); g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.left("Monk's Focus"), 4, 'all back on a Short Rest');
});
feat('Monk', 2, 'Unarmored Movement', () => { eq([1, 2, 6, 10, 14, 18].map(L => P('Monk', L).speed), [30, 40, 45, 50, 55, 60]); eq(P('Monk', 6, '', { armor: 'light', ac: 12 }).speed, 30); eq(P('Monk', 6, '', { shield: true }).speed, 30); });
feat('Monk', 2, 'Uncanny Metabolism', () => {
  const h = host(P('Monk', 2), { hp: 5, die: 4 }); h.store["Monk's Focus"].used = 2;
  ok(FR.onInitiative(h).some(s => /Uncanny Metabolism/.test(s))); eq(h.store["Monk's Focus"].used, 0); eq(h.heals, [4 + 2], 'Martial Arts die + Monk level');
  h.store["Monk's Focus"].used = 2; FR.onInitiative(h); eq(h.store["Monk's Focus"].used, 2, 'once per Long Rest');
});
feat('Monk', 3, 'Deflect Attacks', () => {
  const p = P('Monk', 3, '', { stats: { dex: 16, wis: 16 } }), h = host(p, { die: 4 });
  const r = FR.onDamaged(h, [{ amount: 12, type: 'piercing' }], { attack: true, source: foe() }); eq(r.parts[0].amount, 12 - (4 + 3 + 3), '1d10 + DEX + Monk level'); ok(h.reactionUsed);
  eq(FR.onDamaged(host(p), [{ amount: 12, type: 'fire' }], { attack: true }).parts[0].amount, 12, 'needs Bludgeoning, Piercing or Slashing');
  eq(FR.onDamaged(host(p, { die: 4 }), [{ amount: 6, type: 'slashing' }, { amount: 6, type: 'fire' }], { attack: true }).parts.reduce((s, x) => s + x.amount, 0), 2, 'damage that includes one of them counts');
  eq(FR.onDamaged(host(p), [{ amount: 12, type: 'piercing' }], { attack: false }).parts[0].amount, 12, 'attacks only');
  const re = host(p, { die: 10, targetSaves: false }); FR.onDamaged(re, [{ amount: 9, type: 'piercing' }], { attack: true, source: foe() });
  eq(re.store["Monk's Focus"].used, 1, 'reduced to 0: 1 Focus Point redirects it'); eq(re.dmgs[0].slice(0, 2), [2 * 10 + 3, 'piercing'], 'two Martial Arts dice + DEX, the same type'); eq(re.saves[0].slice(0, 2), ['dex', 8 + 2 + 3]);
});
text('Monk', 4, 'Slow Fall', /5 x Monk level/);
feat('Monk', 5, 'Extra Attack', () => eq([4, 5].map(L => P('Monk', L).attacks), [1, 2]));
feat('Monk', 5, 'Stunning Strike', () => {
  const p = P('Monk', 5, '', { stats: { dex: 16, wis: 16 } }), u = W(p, 'Unarmed Strike', { ability: 'str', dmgDice: '1' });
  const h = host(p, { targetSaves: false }); FR.onHit(h, { wp: u, target: foe() });
  eq(h.conds, [['stunned', true]]); eq(h.store["Monk's Focus"].used, 1); eq(h.saves[0].slice(0, 2), ['con', 8 + 3 + 3]);
  FR.onHit(h, { wp: u, target: foe() }); eq(h.store["Monk's Focus"].used, 1, 'once per turn');
  const s = host(p, { targetSaves: true }); FR.onHit(s, { wp: u, target: foe() }); eq(s.conds, []); ok(s.effects[0].mods.attackersAdv && s.effects[0].mods.speedHalf, 'on a success: half Speed, next attack against it has Advantage');
  const g = host(p, { targetSaves: false }); FR.onHit(g, { wp: W(p, 'Greatsword', { ability: 'str' }), target: foe() }); eq(g.conds, [], 'Monk weapons and Unarmed Strikes only');
});
text('Monk', 6, 'Empowered Strikes', /Force/);
feat('Monk', 7, 'Evasion', () => { ok(P('Monk', 7).evasion); ok(!P('Monk', 6).evasion); });
text('Monk', 9, 'Acrobatic Movement', /vertical surfaces and across liquids/);
feat('Monk', 10, 'Heightened Focus', () => {
  const g = game(monk(10), { monsters: 'ogre', combat: true });
  const r = g.use("Monk's Focus", { option: 'Flurry of Blows', target: 'ogre-1' }); eq(r.events.filter(e => /^attack/.test(e.type)).length, 3, 'three Unarmed Strikes');
  const g2 = game(monk(10), { monsters: 'ogre', combat: true }); g2.use("Monk's Focus", { option: 'Patient Defense' }); ok(g2.me().tempHp >= 2 && g2.me().tempHp <= 16, 'Temporary HP: two Martial Arts dice (2d8)');
  const g9 = game(monk(9), { monsters: 'ogre', combat: true }); g9.use("Monk's Focus", { option: 'Patient Defense' }); ok(!g9.me().tempHp, 'none at level 9');
});
feat('Monk', 10, 'Self-Restoration', () => {
  const h = host(P('Monk', 10), { conds: ['charmed', 'poisoned'] }); ok(FR.onTurnEnd(h).some(s => /Self-Restoration/.test(s))); eq(h.conds, [['charmed', false]], 'one condition at the end of each turn');
  eq(FR.onTurnEnd(host(P('Monk', 10), { conds: ['stunned'] })).length, 0);
});
feat('Monk', 13, 'Deflect Energy', () => {
  eq(FR.onDamaged(host(P('Monk', 13, '', { stats: { dex: 16 } }), { die: 4 }), [{ amount: 30, type: 'fire' }], { attack: true }).parts[0].amount, 30 - (4 + 3 + 13));
  eq(FR.onDamaged(host(P('Monk', 12, '', { stats: { dex: 16 } }), { die: 4 }), [{ amount: 30, type: 'fire' }], { attack: true }).parts[0].amount, 30);
});
feat('Monk', 14, 'Disciplined Survivor', () => {
  const p = P('Monk', 14); eq(p.saveProf.length, 6, 'proficiency in all saves');
  const h = host(p, { d20s: [15] }); eq(FR.onD20(h, 'save', { d20: 3, total: 8 }, { dc: 15 }).total, 20); eq(h.store["Monk's Focus"].used, 1, '1 Focus Point to reroll a failed save');
});
feat('Monk', 15, 'Perfect Focus', () => {
  const h = host(P('Monk', 15)); h.store["Monk's Focus"].used = 14; h.store['Uncanny Metabolism'].used = 1;
  ok(FR.onInitiative(h).some(s => /Perfect Focus/.test(s))); eq(h.store["Monk's Focus"].max - h.store["Monk's Focus"].used, 4);
  const h2 = host(P('Monk', 15)); h2.store["Monk's Focus"].used = 5; h2.store['Uncanny Metabolism'].used = 1; FR.onInitiative(h2); eq(h2.store["Monk's Focus"].used, 5, 'only with 3 or fewer');
});
feat('Monk', 18, 'Superior Defense', () => {
  const g = game(monk(18), { monsters: 'ogre', combat: true });
  const r = g.use('Superior Defense'); ok(r.ok, r.error); eq(g.left("Monk's Focus"), 15, '3 Focus Points'); eq(g.me().resist.length, 12); ok(!g.me().resist.includes('force'), 'everything but Force');
  g.dispatch({ type: 'endCombat' }); eq(g.me().resist.length, 0);
});
feat('Monk', 20, 'Body and Mind', def => eq(def.fx, [{ type: 'abil', target: 'dex', value: 4, max: 25 }, { type: 'abil', target: 'wis', value: 4, max: 25 }]));

feat('Warrior of the Open Hand', 3, 'Open Hand Technique', () => {
  const p = P('Monk', 3, 'Warrior of the Open Hand', { stats: { dex: 16, wis: 16 } }), u = W(p, 'Unarmed Strike', { ability: 'str', dmgDice: '1' });
  const h = host(p, { targetSaves: false }); FR.onHit(h, { wp: u, target: foe({ size: 'Gargantuan' }), flurry: true }); eq(h.conds, [['prone', true]], 'Topple: DEX save or Prone, any size'); eq(h.saves[0].slice(0, 2), ['dex', 13]);
  const n = host(p, { targetSaves: false }); FR.onHit(n, { wp: u, target: foe() }); eq(n.conds, [], 'Flurry of Blows hits only');
  const a = host(p); FR.onHit(a, { wp: u, target: foe({ conditions: { prone: {} } }), flurry: true }); ok(a.logs.some(s => /Addle/.test(s)), 'already Prone: Addle');
});
feat('Warrior of the Open Hand', 6, 'Wholeness of Body', def => {
  eq(uses('Monk', 6, 'Wholeness of Body', 'Warrior of the Open Hand', { stats: { wis: 16 } }), 3, 'WIS modifier uses');
  eq([6, 11, 17].map(L => F.dice(def.use.heal, P('Monk', L, 'Warrior of the Open Hand', { stats: { wis: 16 } }).ctx)), ['1d8+3', '1d10+3', '1d12+3'], 'Martial Arts die + WIS');
  const g = game(monk(6, 'Warrior of the Open Hand', { hp: 5, maxHp: 40 }), { monsters: 'ogre', combat: true }), hp0 = g.me().hp; ok(g.use('Wholeness of Body').ok); ok(g.me().hp - hp0 >= 4 && g.me().hp - hp0 <= 11, '1d8 + 3'); eq(g.me().turn.bonus, false);
});
text('Warrior of the Open Hand', 11, 'Fleet Step', /Step of the Wind/);
feat('Warrior of the Open Hand', 17, 'Quivering Palm', () => {
  const g = game(monk(17, 'Warrior of the Open Hand'), { monsters: 'ogre', combat: true }), hp = g.getCreature('ogre-1').hp;
  const r = g.use('Quivering Palm', { target: 'ogre-1' }); ok(r.ok, r.error); eq(g.left("Monk's Focus"), 13, '4 Focus Points');
  const sv = r.events.find(e => e.type === 'save'); eq([sv.ability, sv.dc], ['con', 8 + 6 + 3]); ok(hp - g.getCreature('ogre-1').hp >= 5, '10d12 Force, half on a success');
});

// ============================== PALADIN ==============================
const sword = { name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true };
feat('Paladin', 1, 'Lay on Hands', () => {
  eq([1, 5, 20].map(L => uses('Paladin', L, 'Lay on Hands')), [5, 25, 100], '5 x Paladin level');
  const g = game([pc('Paladin', 4, '', { hp: 10, maxHp: 40 }), pc('Fighter', 4, '', { hp: 3, maxHp: 40 })], { monsters: 'ogre', combat: true });
  const r = g.use('Lay on Hands', { target: 'pc-2', amount: 7 }); ok(r.ok, r.error); eq([g.getCreature('pc-2').hp, g.left('Lay on Hands')], [10, 13]); eq(g.me().turn.bonus, false, 'a Bonus Action');
  const g2 = game([pc('Paladin', 4), pc('Fighter', 4)], {});
  g2.dispatch({ type: 'condition', target: 'pc-2', condition: 'poisoned', on: true });
  const r2 = g2.use('Lay on Hands', { target: 'pc-2' }); ok(r2.ok, r2.error); ok(!g2.getCreature('pc-2').conditions.poisoned, '5 points end Poisoned'); eq(g2.left('Lay on Hands'), 15);
  ok(!g2.use('Lay on Hands', { target: 'pc-2' }).ok, 'nothing to heal or cure');
  g2.dispatch({ type: 'condition', target: 'pc-2', condition: 'blinded', on: true }); ok(!g2.use('Lay on Hands', { target: 'pc-2' }).ok, 'Blinded needs Restoring Touch (level 14)');
});
feat('Paladin', 1, 'Weapon Mastery', () => eq([1, 20].map(L => P('Paladin', L).masteries), [2, 2]));
feat('Paladin', 2, 'Fighting Style', def => { ok(def.style); eq(P('Paladin', 2, '', { armor: 'heavy', ac: 18, choices: { 'Fighting Style': 'Defense' } }).ac, 19); });
feat('Paladin', 2, "Paladin's Smite", () => {
  eq(uses('Paladin', 2, "Paladin's Smite"), 1, 'one free Divine Smite per Long Rest');
  const p = P('Paladin', 5), wp = W(p, 'Longsword', { ability: 'str' });
  const h = host(p, { on: ['Divine Smite'] }); const parts = FR.onHit(h, { wp, target: foe() });
  eq(part(parts, /Divine Smite/).amount, 2 * 3, '2d8 with a level 1 slot'); ok(!h.isOn('Divine Smite'), 'used up'); ok(h.bonusUsed, 'Divine Smite takes the Bonus Action');
  eq(part(FR.onHit(host(p, { on: ['Divine Smite'] }), { wp, target: foe({ type: 'undead' }) }), /Divine Smite/).amount, 3 * 3, '+1d8 against a Fiend or Undead');
  eq(FR.onHit(host(p, { on: ['Divine Smite'] }), { wp: W(p, 'Longbow', { ability: 'dex', range: 'ranged' }), target: foe() }).length, 0, 'melee only');
  eq(FR.onHit(host(p, { on: ['Divine Smite'], slots: 0, res: { "Paladin's Smite": { max: 1, used: 1 } } }), { wp, target: foe() }).length, 0, 'needs a spell slot once the free use is spent');
  eq(part(FR.onHit(host(p, { on: ['Divine Smite'], slots: 0 }), { wp, target: foe() }), /Divine Smite \(free\)/).amount, 2 * 3, 'no slot left: the free use still smites');
  const auto = host(p, { auto: true }); const ap = FR.onHit(auto, { wp, target: foe(), crit: true }); ok(/free/.test(part(ap, /Divine Smite/).text), 'the free use goes first'); eq(auto.store["Paladin's Smite"].used, 1); eq(part(ap, /Divine Smite/).amount, 4 * 3, 'dice doubled on a Critical Hit');
});
feat('Paladin', 3, 'Channel Divinity', () => {
  usesBy('Paladin', 'Channel Divinity', { 3: 2, 10: 2, 11: 3 });
  const g = game(pc('Paladin', 3), { monsters: 'zombie', combat: true });
  const r = g.use('Channel Divinity', { option: 'Divine Sense' }); ok(r.ok, r.error); eq(g.left('Channel Divinity'), 1); eq([g.me().turn.bonus, g.me().turn.action], [false, true], 'Divine Sense is a Bonus Action'); ok(/Celestials, Fiends and Undead/.test(g.texts(r)));
});
feat('Paladin', 5, 'Extra Attack', () => eq([4, 5].map(L => P('Paladin', L).attacks), [1, 2]));
feat('Paladin', 5, 'Faithful Steed', def => { eq(uses('Paladin', 5, 'Faithful Steed'), 1); ok(/Find Steed/.test(def.text)); });
feat('Paladin', 6, 'Aura of Protection', () => {
  const p = P('Paladin', 6, '', { stats: { cha: 16, dex: 10 }, saves: { wis: true } }); eq([p.saveBonus('dex'), p.saveBonus('wis')], [3, 2 + 3 + 3]);
  eq(P('Paladin', 6, '', { stats: { cha: 8, dex: 10 } }).saveBonus('dex'), 1, 'at least +1');
  const g = game([pc('Paladin', 6, '', { stats: { cha: 18 } }), pc('Fighter', 6)], {});
  const r = g.dispatch({ type: 'save', actor: 'pc-2', ability: 'int', dc: 10 }); ok(/Aura of Protection \+4/.test(g.texts(r)), 'an ally adds it too: ' + g.texts(r));
  g.patch({ hp: 0 }); g.dispatch({ type: 'condition', target: 'pc-1', condition: 'unconscious', on: true });
  ok(!/Aura of Protection/.test(g.texts(g.dispatch({ type: 'save', actor: 'pc-2', ability: 'int', dc: 10 }))), 'not while the paladin is down');
});
feat('Paladin', 9, 'Abjure Foes', () => {
  within(12, s => game(pc('Paladin', 9, '', { stats: { cha: 16 }, spellAbility: 'cha' }), { monsters: { monster: 'goblin-warrior', count: 5 }, combat: true, seed: s }), g => {
    const r = g.use('Channel Divinity', { option: 'Abjure Foes' }); ok(r.ok, r.error); eq(g.left('Channel Divinity'), 1);
    const sv = r.events.filter(e => e.type === 'save'); eq(sv.length, 3, 'CHA modifier creatures'); ok(sv.every(e => e.ability === 'wis' && e.dc === 8 + 4 + 3));
    return g.creatures().some(c => c.conditions.frightened);
  });
  ok(!F.optionsOf(P('Paladin', 8), F.usable(P('Paladin', 8)).find(u => u.name === 'Channel Divinity')).some(o => o.name === 'Abjure Foes'), 'not at level 8');
});
feat('Paladin', 10, 'Aura of Courage', () => {
  eq(P('Paladin', 10).condImmune, ['frightened']);
  const g = game([pc('Paladin', 10), pc('Fighter', 10)], {});
  g.dispatch({ type: 'condition', target: 'pc-2', condition: 'frightened', on: true }); ok(!g.getCreature('pc-2').conditions.frightened, 'allies in the aura are immune too');
  g.dispatch({ type: 'condition', target: 'pc-2', condition: 'charmed', on: true }); ok(g.getCreature('pc-2').conditions.charmed, 'Frightened only');
});
feat('Paladin', 11, 'Radiant Strikes', () => {
  const p = P('Paladin', 11); eq(part(FR.onHit(host(p), { wp: W(p, 'Longsword', { ability: 'str' }), target: foe() }), /Radiant Strikes/).amount, 3, '1d8 Radiant on every melee hit');
  eq(FR.onHit(host(p), { wp: W(p, 'Longbow', { ability: 'dex', range: 'ranged' }), target: foe() }).length, 0);
  eq(FR.onHit(host(P('Paladin', 10)), { wp: W(p, 'Longsword', { ability: 'str' }), target: foe() }).length, 0);
});
feat('Paladin', 14, 'Restoring Touch', () => {
  const g = game([pc('Paladin', 14), pc('Fighter', 14)], {});
  ['blinded', 'stunned', 'poisoned'].forEach(k => g.dispatch({ type: 'condition', target: 'pc-2', condition: k, on: true }));
  const r = g.use('Lay on Hands', { target: 'pc-2' }); ok(r.ok, r.error); eq(Object.keys(g.getCreature('pc-2').conditions).filter(k => ['blinded', 'stunned', 'poisoned'].includes(k)), []); eq(g.left('Lay on Hands'), 70 - 15, '5 points each');
});
text('Paladin', 18, 'Aura Expansion', /30 ft/);

feat('Oath of Devotion', 3, 'Oath of Devotion Spells', def => { ok(/Protection from Evil and Good, Shield of Faith \(3\)/.test(def.text) && /Commune, Flame Strike \(17\)/.test(def.text)); });
feat('Oath of Devotion', 3, 'Sacred Weapon', () => {
  const me = pc('Paladin', 3, 'Oath of Devotion', { stats: { str: 16, cha: 16 }, weapons: [sword, { name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', range: 'ranged', isProf: true }] });
  const g = game(me, { monsters: 'ogre', combat: true }), before = g.me().attacks.map(a => a.toHit);
  const r = g.use('Sacred Weapon'); ok(r.ok, r.error); eq(g.left('Channel Divinity'), 1, 'a Channel Divinity use');
  eq(g.me().attacks.map(a => a.toHit), [before[0] + 3, before[1]], 'CHA modifier on melee attack rolls'); eq([g.me().turn.action, g.me().turn.bonus], [true, true], 'part of the Attack action');
});
feat('Oath of Devotion', 7, 'Aura of Devotion', () => {
  eq(P('Paladin', 7, 'Oath of Devotion').condImmune, ['charmed']);
  const g = game([pc('Paladin', 7, 'Oath of Devotion'), pc('Fighter', 7)], {}); g.dispatch({ type: 'condition', target: 'pc-2', condition: 'charmed', on: true }); ok(!g.getCreature('pc-2').conditions.charmed, 'allies too');
});
text('Oath of Devotion', 15, 'Smite of Protection', /Half Cover/);
feat('Oath of Devotion', 20, 'Holy Nimbus', () => {
  eq(uses('Paladin', 20, 'Holy Nimbus', 'Oath of Devotion'), 1);
  const g = game(pc('Paladin', 20, 'Oath of Devotion', { stats: { cha: 18 } }), { monsters: 'ogre', combat: true });
  const r = g.use('Holy Nimbus'); ok(r.ok, r.error); eq(g.me().turn.bonus, false); eq(g.left('Holy Nimbus'), 0);
  const hp = g.getCreature('ogre-1').hp; let n = 0; do { g.dispatch({ type: 'nextTurn' }); } while (g.current().id !== 'pc-1' && n++ < 10);
  eq(g.log().filter(e => /Holy Nimbus: 10 radiant/.test(e.text || '')).length, 1, 'CHA + PB Radiant when an enemy starts its turn, once');
  const sh = host(P('Paladin', 20, 'Oath of Devotion', { stats: { cha: 18 } }), { on: ['Holy Nimbus'], st: { combat: true }, foes: [foe(), foe({ id: 'foe-2' })] }); FR.onTurnStart(sh); eq(sh.dmgs.map(d => d.slice(0, 2)), [[10, 'radiant'], [10, 'radiant']], 'the sheet deals it at the start of your turn');
});

// ============================== RANGER ==============================
const bow = { name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', range: 'ranged', isProf: true };
feat('Ranger', 1, 'Favored Enemy', () => {
  usesBy('Ranger', 'Favored Enemy', { 1: 2, 4: 2, 5: 3, 9: 4, 13: 5, 17: 6 });
  const g = game(pc('Ranger', 5, '', { weapons: [bow] }), { monsters: 'ogre', combat: true });
  const r = g.use('Favored Enemy', { target: 'ogre-1' }); ok(r.ok, r.error); eq(g.me().fx.mark, 'ogre-1'); eq(g.left('Favored Enemy'), 2, "a free Hunter's Mark"); eq(g.me().turn.bonus, false); eq(g.me().concentration.spell, "Hunter's Mark");
  const p = P('Ranger', 5), h = host(p, { st: { mark: 'foe-1' } }), wp = W(p, 'Longbow', { ability: 'dex', range: 'ranged' });
  const x = part(FR.onHit(h, { wp, target: foe() }), /Hunter's Mark/); eq([x.amount, x.type], [3, 'force'], '1d6 Force on the marked target');
  eq(FR.onHit(h, { wp, target: foe({ id: 'other' }) }).length, 0);
});
feat('Ranger', 1, 'Weapon Mastery', () => eq(P('Ranger', 1).masteries, 2));
feat('Ranger', 2, 'Deft Explorer', def => { eq(F.scale(def.expertise, P('Ranger', 2).ctx), 1, 'Expertise in one skill'); ok(/languages/.test(def.text)); });
feat('Ranger', 2, 'Fighting Style', def => { ok(def.style); eq(W(P('Ranger', 2, '', { choices: { 'Fighting Style': 'Archery' } }), 'Longbow', { ability: 'dex', range: 'ranged' }).toHit, 2 + 2 + 2); });
feat('Ranger', 5, 'Extra Attack', () => eq([4, 5].map(L => P('Ranger', L).attacks), [1, 2]));
feat('Ranger', 6, 'Roving', def => { eq(P('Ranger', 6).speed, 40); eq(P('Ranger', 6, '', { armor: 'heavy', ac: 16 }).speed, 30, 'not in Heavy armor'); ok(/Climb/.test(def.text) && /Swim/.test(def.text)); });
feat('Ranger', 9, 'Expertise', def => eq(F.scale(def.expertise, P('Ranger', 9).ctx), 2, 'two more skills'));
feat('Ranger', 10, 'Tireless', () => {
  eq(uses('Ranger', 10, 'Tireless', '', { stats: { wis: 16 } }), 3, 'WIS modifier uses');
  const g = game(pc('Ranger', 10, '', { stats: { wis: 16 } }), { monsters: 'ogre', combat: true });
  const r = g.use('Tireless'); ok(r.ok, r.error); ok(g.me().tempHp >= 4 && g.me().tempHp <= 11, '1d8 + WIS Temporary HP'); eq(g.me().turn.action, false, 'a Magic action'); eq(g.left('Tireless'), 2);
});
feat('Ranger', 13, 'Relentless Hunter', () => {
  const c = E.creatureFromCharacter(pc('Ranger', 13)); c.concentration = { spell: "Hunter's Mark" };
  const api = { state: { combat: {}, creatures: {} }, sideAlive: () => [], rng: { die: () => 1 }, emit: () => {}, roll: () => ({ total: 0 }) };
  const x = F.onD20(api, c, 'save', { d20: 2, total: 3 }, { dc: 10, ability: 'con', concentration: true }); ok(x && x.total >= 10, "damage can't break Hunter's Mark");
  const c12 = E.creatureFromCharacter(pc('Ranger', 12)); c12.concentration = { spell: "Hunter's Mark" };
  const y = F.onD20(api, c12, 'save', { d20: 2, total: 3 }, { dc: 10, ability: 'con', concentration: true }); ok(!y || y.total < 10, 'not at level 12');
});
feat('Ranger', 14, "Nature's Veil", () => {
  eq(uses('Ranger', 14, "Nature's Veil", '', { stats: { wis: 16 } }), 3);
  const g = game(pc('Ranger', 14), { monsters: 'ogre', combat: true }); const r = g.use("Nature's Veil"); ok(r.ok, r.error); ok(g.me().conditions.invisible, 'Invisible until the end of your next turn'); eq(g.me().turn.bonus, false);
});
feat('Ranger', 17, 'Precise Hunter', () => {
  const p = P('Ranger', 17), wp = W(p, 'Longbow', { ability: 'dex', range: 'ranged' });
  eq(FR.attackMods(host(p, { st: { mark: 'foe-1' } }), { wp, target: foe() }).adv, ['Precise Hunter']); eq(FR.attackMods(host(p, { st: { mark: 'x' } }), { wp, target: foe() }).adv, []);
  eq(FR.attackMods(host(P('Ranger', 16), { st: { mark: 'foe-1' } }), { wp, target: foe() }).adv, []);
});
feat('Ranger', 18, 'Feral Senses', () => eq(P('Ranger', 18).senses, ['Blindsight 30ft']));
feat('Ranger', 20, 'Foe Slayer', () => {
  const p = P('Ranger', 20), wp = W(p, 'Longbow', { ability: 'dex', range: 'ranged' });
  ok(/1d10/.test(part(FR.onHit(host(p, { st: { mark: 'foe-1' } }), { wp, target: foe() }), /Hunter's Mark/).text)); ok(/1d6/.test(part(FR.onHit(host(P('Ranger', 19), { st: { mark: 'foe-1' } }), { wp, target: foe() }), /Hunter's Mark/).text));
});
text('Hunter', 3, "Hunter's Lore", /Immunities, Resistances/i);
feat('Hunter', 3, "Hunter's Prey", def => {
  eq(def.choices.map(c => c.name), ['Colossus Slayer', 'Horde Breaker']);
  const p = P('Ranger', 3, 'Hunter', { choices: { "Hunter's Prey": 'Colossus Slayer' } }), wp = W(p, 'Longbow', { ability: 'dex', range: 'ranged' }), h = host(p);
  eq(part(FR.onHit(h, { wp, target: foe({ hp: 30, maxHp: 59 }) }), /Colossus Slayer/).amount, 3, '1d8 if the target is hurt'); eq(FR.onHit(h, { wp, target: foe({ hp: 30, maxHp: 59 }) }).length, 0, 'once per turn');
  eq(FR.onHit(host(p), { wp, target: foe({ hp: 59, maxHp: 59 }) }).length, 0, 'not at full HP');
  ok(P('Ranger', 3, 'Hunter', { choices: { "Hunter's Prey": 'Horde Breaker' } }).hooks.hordeBreaker);
  within(8, s => game(pc('Ranger', 3, 'Hunter', { weapons: [bow], choices: { "Hunter's Prey": 'Horde Breaker' } }), { monsters: { monster: 'ogre', count: 2 }, auto: true, seed: s }), g => { g.dispatch({ type: 'startCombat' }); let n = 0; while (g.current().id !== 'pc-1' && n++ < 9) g.dispatch({ type: 'nextTurn' }); const r = g.dispatch({ type: 'autoTurn', actor: 'pc-1' }); const targets = new Set((r.events || []).filter(e => /^attack/.test(e.type)).map(e => e.target)); return targets.size >= 2; }, 'Horde Breaker never attacked a second creature');
});
feat('Hunter', 7, 'Defensive Tactics', def => {
  eq(def.choices.map(c => c.name), ['Escape the Horde', 'Multiattack Defense']);
  const p = P('Ranger', 7, 'Hunter', { choices: { 'Defensive Tactics': 'Multiattack Defense' } }), h = host(p, { st: { round: 2 } });
  eq(FR.defenseMods(h, { attackerId: 'foe-1' }).dis, []); FR.onDamaged(h, [{ amount: 5, type: 'slashing' }], { attack: true, source: foe() });
  eq(FR.defenseMods(h, { attackerId: 'foe-1' }).dis, ['Multiattack Defense'], 'after its first hit, the same attacker has Disadvantage this turn'); eq(FR.defenseMods(h, { attackerId: 'other' }).dis, []);
  ok(/Opportunity Attacks against you have Disadvantage/.test(def.choices[0].text));
});
feat('Hunter', 11, "Superior Hunter's Prey", () => {
  const p = P('Ranger', 11, 'Hunter'), wp = W(p, 'Longbow', { ability: 'dex', range: 'ranged' }), h = host(p, { st: { mark: 'foe-1' }, other: foe({ id: 'foe-2' }) });
  FR.onHit(h, { wp, target: foe() }); eq(h.dmgs.map(d => d.slice(0, 2)), [[3, 'force']], "Hunter's Mark damage to a second creature"); FR.onHit(h, { wp, target: foe() }); eq(h.dmgs.length, 1, 'once per turn');
});
feat('Hunter', 15, "Superior Hunter's Defense", () => {
  const p = P('Ranger', 15, 'Hunter'), h = host(p, { hp: 30 }); eq(FR.onDamaged(h, [{ amount: 20, type: 'fire' }], { attack: true, source: foe() }).parts[0].amount, 10, 'Reaction: Resistance to that damage'); ok(h.reactionUsed);
});

// ============================== ROGUE ==============================
const rapier = { name: 'Rapier', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true };
feat('Rogue', 1, 'Expertise', def => eq([1, 5].map(L => F.scale(def.expertise, P('Rogue', L).ctx)), [2, 2]));
feat('Rogue', 1, 'Sneak Attack', () => {
  const sa = (L, o = {}, ctx = {}) => { const p = P('Rogue', L), h = host(p, Object.assign({ allies: 0 }, o)); return (part(FR.onHit(h, Object.assign({ wp: W(p, 'Rapier', { ability: 'dex' }), target: foe({ size: 'Huge' }), adv: true }, ctx)), /Sneak Attack/) || { amount: 0 }).amount / 3; };   // Huge: the app's own Trip pick doesn't apply
  eq([1, 2, 3, 9, 19, 20].map(L => sa(L)), [1, 1, 2, 5, 10, 10], 'half the level, rounded up, in d6');
  eq(sa(3, {}, { adv: false }), 0, 'needs Advantage...'); eq(sa(3, { allies: 1 }, { adv: false }), 2, '...or an ally next to the target'); eq(sa(3, { allies: 1 }, { adv: false, dis: true }), 0, 'never with Disadvantage');
  const p = P('Rogue', 3), h = host(p); FR.onHit(h, { wp: W(p, 'Rapier', { ability: 'dex' }), target: foe(), adv: true }); eq(FR.onHit(h, { wp: W(p, 'Rapier', { ability: 'dex' }), target: foe(), adv: true }).length, 0, 'once per turn');
  eq(FR.onHit(host(p), { wp: W(p, 'Mace', { ability: 'str' }), target: foe(), adv: true }).length, 0, 'Finesse or Ranged weapons only'); ok(part(FR.onHit(host(p), { wp: W(p, 'Shortbow', { ability: 'dex', range: 'ranged' }), target: foe(), adv: true }), /Sneak/));
});
text('Rogue', 1, "Thieves' Cant", /language/i);
feat('Rogue', 1, 'Weapon Mastery', () => { eq(P('Rogue', 1).masteries, 2); eq(W(P('Rogue', 1), 'Rapier', { ability: 'dex' }).mastery, 'Vex'); });
feat('Rogue', 2, 'Cunning Action', def => {
  eq(def.options.map(o => o.name), ['Dash', 'Disengage', 'Hide']);
  const g = game(pc('Rogue', 2), { monsters: 'ogre', combat: true }), mv = g.me().turn.movement;
  ok(g.use('Cunning Action', { option: 'Dash' }).ok); ok(g.me().turn.movement > mv); eq([g.me().turn.bonus, g.me().turn.action], [false, true], 'a Bonus Action');
  const g2 = game(pc('Rogue', 2), { monsters: 'ogre', combat: true }); g2.use('Cunning Action', { option: 'Disengage' }); ok(g2.me().turn.disengaged);
  const g3 = game(pc('Rogue', 2), { monsters: 'ogre', combat: true }); const r3 = g3.use('Cunning Action', { option: 'Hide' }); ok(r3.ok && r3.events.some(e => e.type === 'check'), 'a Stealth check');
});
feat('Rogue', 3, 'Steady Aim', () => {
  const g = game(pc('Rogue', 3, '', { weapons: [rapier] }), { monsters: 'ogre', combat: true }); ok(g.use('Steady Aim').ok); eq(g.me().turn.bonus, false);
  const p = P('Rogue', 3), h = host(p, { on: ['Steady Aim'] }), wp = W(p, 'Rapier', { ability: 'dex' });
  eq(FR.attackMods(h, { wp, target: foe() }).adv, ['Steady Aim']); eq(FR.attackMods(h, { wp, target: foe() }).adv, [], 'one attack');
});
feat('Rogue', 5, 'Cunning Strike', () => {
  const p = P('Rogue', 5), wp = W(p, 'Rapier', { ability: 'dex' });
  eq(F.optionsOf(p, F.usable(p).find(u => u.name === 'Cunning Strike')).map(o => o.name), ['Automatic', 'None', 'Poison', 'Trip', 'Withdraw']);
  const run = (pick, o = {}) => { const h = host(p, Object.assign({ targetSaves: false }, o)); if (pick) FR.preUse(h, { u: { name: 'Cunning Strike', def: {} }, use: { cunning: pick } }); const parts = FR.onHit(h, { wp, target: foe(), adv: true }); return { h, dice: part(parts, /Sneak Attack/).amount / 3 }; };
  let x = run('Trip'); eq(x.dice, 2, 'one die given up'); eq(x.h.conds, [['prone', true]]); eq(x.h.saves[0].slice(0, 2), ['dex', 8 + 2 + 3], 'DC 8 + DEX + PB');
  x = run('Poison'); eq(x.h.conds, [['poisoned', true]]); eq(x.h.saves[0][0], 'con');
  x = run('Withdraw'); eq(x.dice, 2); ok(x.h.logs.some(s => /Withdraw/.test(s)));
  x = run('None'); eq(x.dice, 3); eq(x.h.conds, []);
  x = run('Trip', { targetSaves: true }); eq(x.h.conds, [], 'no effect on a successful save');
  const two = host(p); FR.preUse(two, { u: { name: 'Cunning Strike', def: {} }, use: { cunning: 'Trip' } }); FR.preUse(two, { u: { name: 'Cunning Strike', def: {} }, use: { cunning: 'Poison' } }); eq(two.st.cunning, ['Poison'], 'one effect before level 11');
  const g = game(pc('Rogue', 5, '', { weapons: [rapier] }), { monsters: 'ogre', combat: true }); const r = g.use('Cunning Strike', { option: 'Withdraw' }); ok(r.ok, r.error); eq(g.me().fx.cunning, ['Withdraw']); eq(g.me().turn.bonus, true, 'choosing costs no action');
});
feat('Rogue', 5, 'Uncanny Dodge', () => {
  const p = P('Rogue', 5), h = host(p, { hp: 20 }); const r = FR.onDamaged(h, [{ amount: 13, type: 'slashing' }], { attack: true }); eq(r.parts[0].amount, 6, 'half, rounded down'); ok(h.reactionUsed);
  eq(FR.onDamaged(host(p, { hp: 20, reaction: false }), [{ amount: 13, type: 'slashing' }], { attack: true }).parts[0].amount, 13); eq(FR.onDamaged(host(p, { hp: 20 }), [{ amount: 13, type: 'fire' }], { attack: false }).parts[0].amount, 13, 'attacks only');
});
rule('Rogue', 6, 'Expertise', () => eq(F.scale(F.CLASSES.Rogue.find(f => f.expertise).expertise, P('Rogue', 6).ctx), 4, 'two more skills'));
feat('Rogue', 7, 'Evasion', () => { ok(P('Rogue', 7).evasion); ok(!P('Rogue', 6).evasion); });
feat('Rogue', 7, 'Reliable Talent', () => {
  const p = P('Rogue', 7); eq(FR.onD20(host(p), 'check', { d20: 3, total: 9 }, { proficient: true }).total, 16, 'a 9 or lower counts as a 10'); eq(FR.onD20(host(p), 'check', { d20: 3, total: 9 }, { proficient: false }), null, 'only with proficiency');
});
feat('Rogue', 11, 'Improved Cunning Strike', () => {
  const p = P('Rogue', 11), h = host(p, { targetSaves: false, items: ["Poisoner's Kit"] }); ['Trip', 'Poison'].forEach(s => FR.preUse(h, { u: { name: 'Cunning Strike', def: {} }, use: { cunning: s } }));
  eq(h.st.cunning, ['Trip', 'Poison']); const parts = FR.onHit(h, { wp: W(p, 'Rapier', { ability: 'dex' }), target: foe(), adv: true });
  eq(part(parts, /Sneak Attack/).amount / 3, 6 - 2, 'both costs paid'); eq(h.conds.map(c => c[0]).sort(), ['poisoned', 'prone'], 'two effects on one Sneak Attack');
});
feat('Rogue', 14, 'Devious Strikes', () => {
  const p = P('Rogue', 14), wp = W(p, 'Rapier', { ability: 'dex' });
  eq(F.optionsOf(p, F.usable(p).find(u => u.name === 'Cunning Strike')).map(o => o.name).slice(-3), ['Daze', 'Knock Out', 'Obscure']);
  ok(!F.optionsOf(P('Rogue', 13), F.usable(P('Rogue', 13)).find(u => u.name === 'Cunning Strike')).some(o => o.name === 'Daze'), 'not at level 13');
  const run = pick => { const h = host(p, { targetSaves: false }); h.st.cunning = [pick]; const parts = FR.onHit(h, { wp, target: foe(), adv: true }); return { h, dice: part(parts, /Sneak Attack/).amount / 3 }; };
  let x = run('Daze'); eq(x.dice, 7 - 2); eq(x.h.effects.map(e => e.name), ['Dazed']); eq(x.h.saves[0][0], 'con');
  x = run('Knock Out'); eq(x.dice, 7 - 6); eq(x.h.conds, [['unconscious', true]]);
  x = run('Obscure'); eq(x.dice, 7 - 3); eq(x.h.conds, [['blinded', true]]); eq(x.h.saves[0][0], 'dex');
});
feat('Rogue', 15, 'Slippery Mind', () => { const p = P('Rogue', 15); ok(p.saveProf.includes('wis') && p.saveProf.includes('cha')); ok(!P('Rogue', 14).saveProf.includes('wis')); });
feat('Rogue', 18, 'Elusive', () => { const p = P('Rogue', 18); eq(FR.defenseMods(host(p), { attackerId: 'x' }).noAdv, 'Elusive'); eq(FR.defenseMods(host(p), { attackerId: 'x', incapacitated: true }).noAdv, false, 'not while Incapacitated'); });
feat('Rogue', 20, 'Stroke of Luck', () => {
  const h = host(P('Rogue', 20)); eq(FR.onD20(h, 'check', { d20: 4, total: 9 }, { dc: 20 }).d20, 20, 'a failed d20 Test becomes a 20'); eq(FR.onD20(h, 'save', { d20: 4, total: 9 }, { dc: 20 }), null, 'once per Short or Long Rest');
  eq(E.creatureFromCharacter(pc('Rogue', 20)).resources['Stroke of Luck'].recharge, 'short');
});
feat('Thief', 3, 'Fast Hands', def => { ok(/Sleight of Hand/.test(def.text)); const g = game(pc('Rogue', 3, 'Thief'), { monsters: 'ogre', combat: true }); const r = g.use('Fast Hands'); ok(r.ok, r.error); eq([g.me().turn.bonus, g.me().turn.action], [false, true], 'a Bonus Action'); });
feat('Thief', 3, 'Second-Story Work', def => { ok(P('Rogue', 3, 'Thief').senses.includes('Climb Speed')); ok(/Dexterity/i.test(def.text) || /DEX/.test(def.text), 'jump with DEX'); });
feat('Thief', 9, 'Supreme Sneak', () => {
  const p = P('Rogue', 9, 'Thief'); ok(F.optionsOf(p, F.usable(p).find(u => u.name === 'Cunning Strike')).some(o => o.name === 'Stealth Attack'), 'a Cunning Strike option');
  ok(!F.optionsOf(P('Rogue', 9), F.usable(P('Rogue', 9)).find(u => u.name === 'Cunning Strike')).some(o => o.name === 'Stealth Attack'));
  const h = host(p); h.st.cunning = ['Stealth Attack']; const parts = FR.onHit(h, { wp: W(p, 'Rapier', { ability: 'dex' }), target: foe(), adv: true }); eq(part(parts, /Sneak Attack/).amount / 3, 5 - 1, 'costs 1d6'); ok(h.logs.some(s => /Stealth Attack/.test(s)));
});
feat('Thief', 13, 'Use Magic Device', () => { eq(P('Rogue', 13, 'Thief').attuneMax, 4, 'four attuned items'); eq(P('Rogue', 12, 'Thief').attuneMax, 3); });
text('Thief', 17, "Thief's Reflexes", /two turns/i);

// ============================== SORCERER ==============================
feat('Sorcerer', 1, 'Innate Sorcery', () => {
  eq(uses('Sorcerer', 1, 'Innate Sorcery'), 2);
  const on = P('Sorcerer', 1, '', { on: ['Innate Sorcery'] }); eq(on.spellDC, 1, 'spell save DC +1'); eq(on.advFor('attack_spell'), ['Innate Sorcery']); eq(P('Sorcerer', 1).spellDC, 0);
  eq(FR.attackMods(host(on), { spell: true, target: foe() }).adv, ['Innate Sorcery'], 'Advantage on spell attack rolls');
  const g = game(pc('Sorcerer', 1), { monsters: 'ogre', combat: true }); ok(g.use('Innate Sorcery').ok); eq(g.me().turn.bonus, false); eq(g.left('Innate Sorcery'), 1);
});
feat('Sorcerer', 2, 'Font of Magic', () => {
  eq([2, 9, 20].map(L => uses('Sorcerer', L, 'Font of Magic')), [2, 9, 20], 'Sorcery Points = level');
  const g = game(pc('Sorcerer', 5, '', { spellSlots: { 1: { max: 4, used: 4 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 2 } } }));
  let r = g.use('Font of Magic', { option: 'Create a spell slot', amount: 3 }); ok(r.ok, r.error); eq([g.left('Font of Magic'), g.me().slots[3].used], [0, 1], 'a level 3 slot costs 5 points');
  r = g.use('Font of Magic', { option: 'Turn a slot into points', amount: 2 }); ok(r.ok, r.error); eq([g.left('Font of Magic'), g.me().slots[2].used], [2, 1], 'a level 2 slot gives 2 points');
  r = g.use('Font of Magic', { option: 'Create a spell slot', amount: 1 }); eq([g.left('Font of Magic'), g.me().slots[1].used], [0, 3], 'a level 1 slot costs 2 points');
  ok(!g.use('Font of Magic', { option: 'Create a spell slot', amount: 1 }).ok, 'no points left');
  const low = game(pc('Sorcerer', 4, '', { spellSlots: { 1: { max: 4, used: 4 } } })); ok(!low.use('Font of Magic', { option: 'Create a spell slot', amount: 3 }).ok, 'a level 3 slot needs Sorcerer level 5');
});
feat('Sorcerer', 2, 'Metamagic', def => { eq([2, 9, 10, 16, 17].map(L => F.scale(def.metamagic, P('Sorcerer', L).ctx)), [2, 2, 4, 4, 6]); ok(Object.keys(F.METAMAGIC).length >= 10, 'the ten options'); });
feat('Sorcerer', 5, 'Sorcerous Restoration', () => {
  const h = host(P('Sorcerer', 8)); h.store['Font of Magic'].used = 8; ok(FR.onRest(h, 'short').some(s => /Sorcerous Restoration/.test(s))); eq(h.store['Font of Magic'].used, 4, 'up to half the level back on a Short Rest');
  h.store['Font of Magic'].used = 8; FR.onRest(h, 'short'); eq(h.store['Font of Magic'].used, 8, 'once per Long Rest');
});
feat('Sorcerer', 7, 'Sorcery Incarnate', () => {
  const g = game(pc('Sorcerer', 7), {}); g.used('Innate Sorcery', 2);
  const r = g.use('Innate Sorcery'); ok(r.ok, r.error); eq(g.left('Font of Magic'), 5, '2 Sorcery Points when no uses are left'); ok(g.me().fx.on['Innate Sorcery']);
  const g6 = game(pc('Sorcerer', 6), {}); g6.used('Innate Sorcery', 2); ok(!g6.use('Innate Sorcery').ok, 'not at level 6');
});
text('Sorcerer', 20, 'Arcane Apotheosis', /Metamagic/);
feat('Draconic Sorcery', 3, 'Draconic Resilience', () => {
  const p = P('Sorcerer', 5, 'Draconic Sorcery', { stats: { dex: 14, cha: 16 } }); eq([p.hpBonus, p.ac], [5, 10 + 2 + 3], '+1 HP per level, AC 10 + DEX + CHA');
  eq(P('Sorcerer', 5, 'Draconic Sorcery', { stats: { dex: 14, cha: 16 }, armor: 'light', ac: 12 }).ac, 12, 'not in armor');
});
feat('Draconic Sorcery', 3, 'Draconic Spells', def => ok(/Alter Self/.test(def.text) && /Summon Dragon/.test(def.text)));
feat('Draconic Sorcery', 6, 'Elemental Affinity', def => {
  eq(def.choices.map(c => c.name), ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison']);
  const me = pc('Sorcerer', 6, 'Draconic Sorcery', { stats: { cha: 18 }, choices: { 'Elemental Affinity': 'Fire' } }), c = E.creatureFromCharacter(me);
  ok(c.resist.includes('fire'));
  eq(F.spellDamageBonus(null, c, { spell: 'Fireball', level: 3 }), 4, 'CHA on a spell of that damage type'); eq(F.spellDamageBonus(null, c, { spell: 'Fire Bolt', level: 0 }), 4);
  eq(F.spellDamageBonus(null, c, { spell: 'Lightning Bolt', level: 3 }), 0, 'other damage types: nothing');
});
feat('Draconic Sorcery', 14, 'Dragon Wings', () => {
  const g = game(pc('Sorcerer', 14, 'Draconic Sorcery'), { monsters: 'ogre', combat: true }); const r = g.use('Dragon Wings'); ok(r.ok, r.error); eq(g.me().turn.bonus, false); eq(g.left('Dragon Wings'), 0);
  ok(P('Sorcerer', 14, 'Draconic Sorcery', { on: ['Dragon Wings'] }).senses.includes('Flying 60ft'));
});
feat('Draconic Sorcery', 18, 'Dragon Companion', def => { eq(uses('Sorcerer', 18, 'Dragon Companion', 'Draconic Sorcery'), 1); ok(/Summon Dragon/.test(def.text)); });

// ============================== WARLOCK ==============================
feat('Warlock', 1, 'Eldritch Invocations', def => {
  eq([1, 2, 4, 5, 7, 9, 12, 15, 18].map(L => F.scale(def.invocations, P('Warlock', L).ctx)), [1, 3, 3, 5, 6, 7, 8, 9, 10]);
  const w = P('Warlock', 5, '', { stats: { str: 10, cha: 16 }, choices: { 'Eldritch Invocations': ['Pact of the Blade', 'Thirsting Blade', 'Agonizing Blast'] } });
  eq(W(w, 'Longsword', { ability: 'str' }).ability, 'cha', 'Pact of the Blade'); eq(w.attacks, 2, 'Thirsting Blade');
  eq(F.spellDamageBonus(null, E.creatureFromCharacter(pc('Warlock', 2, '', { stats: { cha: 16 }, choices: { 'Eldritch Invocations': ['Agonizing Blast'] } })), { spell: 'Eldritch Blast', level: 0 }), 3, 'Agonizing Blast');
  ok(Object.keys(F.INVOCATIONS).length >= 20, 'the invocation list');
});
feat('Warlock', 1, 'Pact Magic', def => ok(/Short Rest/i.test(def.text)));
feat('Warlock', 2, 'Magical Cunning', () => {
  const g = game(pc('Warlock', 5, '', { spellSlots: { 3: { max: 2, used: 2 } } }));
  const r = g.use('Magical Cunning'); ok(r.ok, r.error); eq(g.me().slots[3].used, 1, 'half of the Pact slots, rounded up'); ok(!g.use('Magical Cunning').ok, 'once per Long Rest');
  const g11 = game(pc('Warlock', 11, '', { spellSlots: { 5: { max: 3, used: 3 } } })); g11.use('Magical Cunning'); eq(g11.me().slots[5].used, 1, '2 of 3');
});
feat('Warlock', 9, 'Contact Patron', def => { eq(uses('Warlock', 9, 'Contact Patron'), 1); ok(/Contact Other Plane/.test(def.text)); });
text('Warlock', 11, 'Mystic Arcanum', /level 6/i);
feat('Warlock', 20, 'Eldritch Master', () => { const g = game(pc('Warlock', 20, '', { spellSlots: { 5: { max: 4, used: 4 } } })); g.use('Magical Cunning'); eq(g.me().slots[5].used, 0, 'Magical Cunning brings back all Pact slots'); });
feat('Fiend Patron', 3, "Dark One's Blessing", () => {
  const me = pc('Warlock', 3, 'Fiend Patron', { stats: { cha: 16 }, weapons: [{ name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true }] });
  within(20, s => game(me, { monsters: 'goblin-warrior', seed: s }), g => { g.patch({ hp: 1 }, 'goblin-warrior-1'); g.dispatch({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-1', attack: 'Dagger' }); const dead = g.getCreature('goblin-warrior-1').hp <= 0; if (dead) eq(g.me().tempHp, 3 + 3, 'CHA modifier + Warlock level Temporary HP'); return dead; });
});
feat('Fiend Patron', 3, 'Fiend Spells', def => ok(/Burning Hands/.test(def.text) && /Fireball/.test(def.text)));
feat('Fiend Patron', 6, "Dark One's Own Luck", () => {
  eq(uses('Warlock', 6, "Dark One's Own Luck", 'Fiend Patron', { stats: { cha: 18 } }), 4, 'CHA modifier uses');
  const h = host(P('Warlock', 6, 'Fiend Patron'), { die: 7 }); eq(FR.onD20(h, 'save', { d20: 5, total: 8 }, { dc: 14 }).total, 15, '+1d10'); eq(h.store["Dark One's Own Luck"].used, 1);
  eq(FR.onD20(host(P('Warlock', 6, 'Fiend Patron')), 'attack', { d20: 5, total: 8 }, { dc: 14 }), null, 'ability checks and saves only');
});
feat('Fiend Patron', 10, 'Fiendish Resilience', def => { eq(def.choices.length, 12, 'every type but Force'); ok(!def.choices.some(c => c.name === 'Force')); eq(P('Warlock', 10, 'Fiend Patron', { choices: { 'Fiendish Resilience': 'Cold' } }).resist, ['cold']); });
feat('Fiend Patron', 14, 'Hurl Through Hell', () => {
  const p = P('Warlock', 14, 'Fiend Patron', { stats: { cha: 18 }, spellAbility: 'cha' }), wp = W(p, 'Dagger', { ability: 'dex' });
  const h = host(p, { targetSaves: false, die: 5 }); const parts = FR.onHit(h, { wp, target: foe() });
  const x = part(parts, /Hurl Through Hell/); eq([x.amount, x.type], [40, 'psychic'], '8d10 Psychic'); eq(h.saves[0].slice(0, 2), ['cha', 8 + 5 + 4]); eq(h.store['Hurl Through Hell'].used, 1);
  eq(FR.onHit(h, { wp, target: foe() }).length, 0, 'once per Long Rest');
  const fiend = host(p, { targetSaves: false }); eq(FR.onHit(fiend, { wp, target: foe({ type: 'fiend' }) }).length, 0, 'no damage to a Fiend');
  const saved = host(p, { targetSaves: true }); eq(FR.onHit(saved, { wp, target: foe() }).length, 0);
});

// ============================== WIZARD ==============================
text('Wizard', 1, 'Ritual Adept', /ritual without preparing/);
feat('Wizard', 1, 'Arcane Recovery', () => {
  const h = host(P('Wizard', 5), { recover: [2, 1] }); ok(FR.onRest(h, 'short').some(s => /Arcane Recovery/.test(s))); eq(h.recovered, [3, 5], 'slot levels up to half the level (rounded up), none above 5');
  eq(FR.onRest(h, 'short').length, 0, 'once per Long Rest'); eq(host(P('Wizard', 20)).store['Arcane Recovery'].max, 1);
  const g = game(pc('Wizard', 4, '', { spellSlots: { 1: { max: 4, used: 4 }, 2: { max: 3, used: 3 } } })); g.dispatch({ type: 'shortRest', actor: 'pc-1' }); eq(g.me().slots[2].used, 2, 'the engine recovers a level 2 slot');
});
feat('Wizard', 2, 'Scholar', def => eq(F.scale(def.expertise, P('Wizard', 2).ctx), 1));
text('Wizard', 5, 'Memorize Spell', /Short Rest/);
text('Wizard', 18, 'Spell Mastery', /level 1 and a level 2 spell.*at will/);
feat('Wizard', 20, 'Signature Spells', def => { eq(uses('Wizard', 20, 'Signature Spells'), 2); eq(def.recharge, 'short'); ok(/level 3/.test(def.text)); });
text('Evoker', 3, 'Evocation Savant', /Evocation/);
text('Evoker', 3, 'Potent Cantrip', /half damage on a miss or a successful save/);
text('Evoker', 6, 'Sculpt Spells', /succeed/i);
feat('Evoker', 10, 'Empowered Evocation', () => {
  const c = E.creatureFromCharacter(pc('Wizard', 10, 'Evoker', { stats: { int: 18 } }));
  eq(F.spellDamageBonus(null, c, { spell: 'Fireball', level: 3 }), 4, 'INT on an Evocation spell of any level'); eq(F.spellDamageBonus(null, c, { spell: 'Fire Bolt', level: 0 }), 4);
  eq(F.spellDamageBonus(null, c, { spell: 'Chill Touch', level: 0 }), 0, 'not on a Necromancy cantrip'); eq(F.spellDamageBonus(null, c, { spell: 'Cure Wounds', level: 1 }), 0);
  eq(F.spellDamageBonus(null, E.creatureFromCharacter(pc('Wizard', 9, 'Evoker', { stats: { int: 18 } })), { spell: 'Fireball', level: 3 }), 0);
});
text('Evoker', 14, 'Overchannel', /maximum damage/i);

module.exports = T;
if (require.main === module) { T.complete(CLASSES.concat(SRD_SUBS)); T.finish(); }
