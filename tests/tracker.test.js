// node tests/tracker.test.js
const assert = require('assert');
require('../tracker/logic.js');
require('../engine/monsters.js');
require('../engine/spells.js');
const T = globalThis.Tracker;
const c = { level: '5', stats: { str: 17, dex: 10, con: 14, int: 8, wis: 12, cha: 15 }, saves: { str: true }, skills: { athletics: true }, expertise: {} };
const sword = { name: 'Longsword', ability: 'str', dmgDice: '1d8', isProf: true, range: 'melee' };
const bow = { name: 'Longbow', ability: 'dex', dmgDice: '1d8', isProf: true, range: 'ranged' };
const max = () => 0.999, min = () => 0;

assert.equal(T.prof(c), 3); assert.equal(T.attackBonus(c, sword), 6); assert.equal(T.saveBonus(c, 'str'), 6); assert.equal(T.skillBonus(c, 'athletics'), 6);
assert.equal(T.resolveDice('HALFLVLd6', c), '3d6'); assert.equal(T.resolveDice('1d8+INT', c), '1d8-1'); assert.equal(T.resolveDice('PB', c), '3');
assert.equal(T.roll('2d6+3', { rng: max }).total, 15); assert.equal(T.roll('2d6+3', { rng: max, crit: true }).total, 27); assert.equal(T.roll('1d4-3', { rng: min }).total, 0);
assert.equal(T.diceLabel('1d8+3', true), '2d8+3');
assert.equal(T.rollD20(6, 'adv', max).total, 26);
assert.equal(T.attackOutcome(20, 21, 30), 'crit'); assert.equal(T.attackOutcome(1, 30, 5), 'miss'); assert.equal(T.attackOutcome(10, 16, 16), 'hit'); assert.equal(T.attackOutcome(10, 15, 16), 'miss'); assert.equal(T.attackOutcome(10, 15, null), 'hit?');

// Charger: melee only, once a turn, back after End Turn; damage option adds 1d8, push adds none.
const riders = [{ id: 1, used: false, name: 'Charger', appliesTo: 'melee', limit: 'turn', options: [{ label: '+1d8 damage', dice: '1d8' }, { label: 'Push 10 ft', note: 'Push the target up to 10 ft away.' }] }];   // a pack feat's rider
const charger = riders[0];
assert.ok(T.ridersFor(riders, sword).includes(charger)); assert.ok(!T.ridersFor(riders, bow).includes(charger));
assert.deepEqual(T.damageParts(c, sword, [{ id: 1, name: 'Charger', ...charger.options[0] }]).map(p => p.dice), ['1d8+3', '1d8']);
assert.equal(T.damageParts(c, sword, [{ id: 1, name: 'Charger', ...charger.options[1] }]).length, 1);
const always = { id: 99, limit: 'none', used: false }; riders.push(always);
T.spendRiders(riders, [{ id: 1 }, { id: 99 }]);
assert.ok(charger.used); assert.ok(!always.used, 'a rider with no limit stays');
assert.ok(!T.RIDER_PRESETS.some(r => r.name === "Hunter's Mark"), "Hunter's Mark comes from casting the spell");
assert.ok(!T.ridersFor(riders, sword).includes(charger));
T.resetRiders(riders, 'turn'); assert.ok(!charger.used);
const perRest = { id: 9, limit: 'long', used: true }; T.resetRiders([perRest], 'short'); assert.ok(perRest.used); T.resetRiders([perRest], 'long'); assert.ok(!perRest.used);

// Enemies come from the SRD data, and damage stops at 0.
const m = globalThis.SRDEngine.MONSTERS.wolf; const e = T.makeEnemy({ ...m, key: 'wolf' }, null, 1);
assert.equal(e.maxHp, m.hp); assert.equal(e.ac, m.ac);
T.applyDamage(e, 5); assert.equal(e.hp, m.hp - 5); T.applyDamage(e, 999); assert.equal(e.hp, 0); T.applyHeal(e, 999); assert.equal(e.hp, m.hp);
const hero = { hp: 10, maxHp: 10, tempHp: 4 }; T.applyDamage(hero, 6); assert.deepEqual([hero.hp, hero.tempHp], [8, 0]);

// Spells: cantrips grow with level, a higher slot adds dice, darts and rays multiply; a wider crit range crits.
assert.equal(T.times('1d4+1', 3), '3d4+3');
assert.deepEqual(T.spellDice({ level: 0, damage: [{ dice: '1d10', type: 'Fire' }], cantripScale: true }, 5), { dice: '2d10', type: 'Fire', hits: 1 });
assert.equal(T.spellDice({ level: 3, damage: [{ dice: '8d6', type: 'Fire' }], upcast: { dice: '1d6', per: 1 } }, 9, 5).dice, '8d6+2d6');
assert.equal(T.spellDice({ level: 1, damage: [{ dice: '1d4+1', type: 'Force' }], darts: 3, upcast: { darts: 1 } }, 3, 2).dice, '4d4+4');
assert.equal(T.spellDice({ level: 0, damage: [{ dice: '1d10', type: 'Force' }], cantripBeams: true }, 11).hits, 3);
assert.equal(T.spellDice({ level: 1, heal: { dice: '2d8', addMod: true }, upcast: { dice: '2d8', per: 1 } }, 1, 1).type, 'healing');
assert.equal(T.attackOutcome(19, 21, 30, 19), 'crit');
assert.deepEqual(T.damageParts(c, sword, [], { dmgDice: '1d8', dmgBonus: 5, extraDamage: [{ dice: '2d6', from: 'Flame Tongue' }] }).map(p => p.dice), ['1d8+5', '2d6']);

// Extras on spell damage, with a daily pool on top of once a turn (6 a day, once each turn).
const surge = { id: 7, name: 'Surge', appliesTo: 'spell', limit: 'turn', pool: 2, options: [{ label: '+HALFLVL', dice: 'HALFLVL' }] };
assert.ok(T.ridersFor([surge, charger], { spell: true }).includes(surge)); assert.ok(!T.ridersFor([surge], sword).length); assert.ok(!T.ridersFor([{ ...charger, used: false }], { spell: true }).length);
T.spendRiders([surge], [{ id: 7 }]); assert.ok(!T.ridersFor([surge], { spell: true }).length, 'used this turn');
T.resetRiders([surge], 'turn'); assert.equal(T.ridersFor([surge], { spell: true }).length, 1); T.spendRiders([surge], [{ id: 7 }]); T.resetRiders([surge], 'turn');
assert.ok(!T.ridersFor([surge], { spell: true }).length, 'pool empty'); T.resetRiders([surge], 'long'); assert.equal(T.ridersFor([surge], { spell: true }).length, 1);
// Monsters: damage after resistances, conditional damage, Multiattack plans, limited uses, Spellcasting groups.
{
  const M = Object.values(globalThis.SRDEngine.MONSTERS), mon = n => M.find(m => m.name === n);
  const adj = T.adjustDamage({ resist: ['fire'], vuln: ['cold'], immune: ['poison'] }, [{ amount: 9, type: 'Fire' }, { amount: 3, type: 'cold' }, { amount: 4, type: 'poison' }, { amount: 5, type: 'slashing' }]);
  assert.deepEqual(adj.parts.map(x => x.amount), [4, 6, 0, 5]); assert.equal(adj.total, 15); assert.equal(adj.notes.length, 3);
  assert.equal(T.adjustDamage({ resist: ['fire'], vuln: ['fire'] }, [{ amount: 9, type: 'fire' }]).total, 9, 'both cancel out');
  assert.ok(T.caresAbout({ resist: ['fire'] }, ['slashing', 'fire'])); assert.ok(!T.caresAbout({ resist: ['fire'] }, ['cold']));
  const gob = mon('Goblin Warrior').actions[0], ch = mon('Chimera'), bite = ch.actions.find(a => a.name === 'Bite');
  assert.deepEqual(T.foeDamage(gob).map(d => d.dice), ['1d6+2']); assert.deepEqual(T.foeDamage(gob, { extra: [1] }).map(d => d.dice), ['1d6+2', '1d4']);
  assert.deepEqual(T.foeDamage(bite).map(d => d.dice), ['2d6+4']); assert.deepEqual(T.foeDamage(bite, { alt: true }).map(d => d.dice), ['4d6+4']);
  assert.deepEqual(T.multiattack(ch).map(i => ch.actions[i].name), ['Ram', 'Bite', 'Claw']);
  const red = mon('Adult Red Dragon'); assert.deepEqual(T.multiattack(red).map(i => red.actions[i].name), ['Rend', 'Rend', 'Rend']);
  assert.deepEqual(T.foeLimit(red.actions.find(a => a.name === 'Fire Breath')), { n: 1, per: 'recharge', min: 5 });
  assert.equal(T.foeLimit(red.traits[0]).n, 3); assert.equal(T.foeLimit(gob), null);
  assert.deepEqual(T.foeLimit({ tag: 'Recharge after a Long Rest' }), { n: 1, per: 'long' });
  assert.deepEqual(T.foeStayUp({ text: 'If it takes 7 damage or less that would reduce it to 0 HP, it is reduced to 1 HP instead.' }), { most: 7 }, 'Relentless');
  assert.equal(T.foeStayUp({ text: 'If damage reduces it to 0 HP, it makes a Constitution saving throw. On a success, it drops to 1 Hit Point instead.' }), null, 'Undead Fortitude has its own save');
  assert.deepEqual(T.ohsDamage({ onHitSave: { abil: 'con', dc: 11 }, onHit: 'Constitution Saving Throw: DC 11. Failure: 10 (3d6) Poison damage. Success: Half damage.' }), { dice: '3d6', type: 'poison', half: true });
  const cun = { traits: [{ name: 'Cunning', text: 'Advantage on Intelligence, Wisdom, and CHA saves against magic.' }] };
  assert.equal(T.foeMagicAdv(cun, 'cha'), 'Cunning'); assert.equal(T.foeMagicAdv(cun, 'dex'), '');
  assert.equal(T.legendaryCost({ name: 'Wing', text: '(Costs 2 Actions) The dragon beats its wings.' }), 2);
  assert.deepEqual(T.castGroups(red.actions.find(a => a.name === 'Spellcasting').text).map(g => [g.label, g.n, g.spells.length]), [['At Will', 0, 3], ['1/Day', 1, 1]]);
}
// A spell as cast: the option picked fills '$choice', an "A/B" damage type is a choice, effect values keyed by slot, the summon count.
{
  const S = globalThis.SRDEngine.findSpell;
  assert.deepEqual(T.choiceOf(S('Chromatic Orb')).options.slice(0, 2), ['Acid', 'Cold']);
  assert.equal(T.castDef(S('Chromatic Orb'), 'Fire', 1).damage[0].type, 'Fire');
  assert.equal(T.castDef(S('Spirit Guardians'), 'Necrotic', 3).damage[0].type, 'Necrotic');
  assert.equal(T.castDef(S('Sorcerous Burst'), '', 0).damage[0].type, 'Acid/Cold/Fire/Lightning/Poison/Psychic/Thunder', 'no pick: the options');
  assert.deepEqual(T.castDef(S('Protection from Energy'), 'Fire', 3).effect.mods.resist, ['Fire']);
  assert.deepEqual(T.castDef(S('Enhance Ability'), 'dex', 2).effect.mods.advChecks, ['dex']);
  const mw = s => T.castDef(S('Magic Weapon'), '', s).effect.mods.attackBonus; assert.deepEqual([mw(2), mw(4), mw(6), mw(9)], [1, 2, 3, 3]);
  assert.equal(T.castDef(S('Aid'), '', 4).effect.mods.maxHp, 15);
  assert.equal(T.castDef(S('Heroism'), '', 1, 3).effect.mods.tempHpEachTurn, 3, 'mod: the caster\'s');
  const hex = T.castDef(S('Hex'), 'wis', 1); assert.equal(hex.effect.mods.checkDis, 'wis'); assert.equal(hex.onHit.dice, '1d6'); assert.equal(hex.damage.length, 0, 'no damage on the cast');
  assert.equal(S("Hunter's Mark").onHit.diceIf['Foe Slayer'], '1d10');
  assert.equal(T.castDef(S('Animate Dead'), '', 5).summon.count, 5); assert.equal(T.castDef(S('Find Familiar'), '', 1).summon.count, 1);
  assert.ok(!S('Find Steed').heal, 'Find Steed heals no one'); assert.equal(S('Polymorph').shape.type, 'Beast');
  assert.equal(T.castDef(S('Fireball'), '', 5), S('Fireball'), 'nothing to fill: the same entry');
}
console.log('tracker tests passed');

// ---- Monsters and companions fixes: Multiattack counts, spell lists, references, extra damage, Parry, monster spell DC ----
{
  const M = globalThis.SRDEngine.MONSTERS, named = n => Object.values(M).find(m => m.name === n);
  const tq = named('Tarrasque'); assert.deepEqual(T.multiattack(tq).map(i => i < 0 ? '*' : tq.actions[i].name), ['Bite', '*', '*', '*']);
  const fake = { actions: [{ name: 'Multiattack', text: 'Makes two attacks, using Slam or Bolt in any combination, and uses Howl.' }, { name: 'Slam', toHit: 4 }, { name: 'Bolt', toHit: 4 }, { name: 'Howl', save: { abil: 'wis', dc: 12 } }] };
  assert.deepEqual(T.multiattack(fake), [-1, -1, 3]);
  const gold = named('Adult Gold Dragon'), gs = T.castGroups(gold.actions.find(a => a.name === 'Spellcasting').text);
  assert.ok(gold.actions.some(a => a.name === 'Weakening Breath')); assert.deepEqual(gs[1].spells, ['Flame Strike', 'Zone of Truth']); assert.equal(gs[0].spells.length, 3);
  assert.deepEqual(T.castGroups('At Will: Light; 1/Day Each: Spirit Guardians. (2014 spell slots converted to 1/Day each.)').map(g => g.spells), [['Light'], ['Spirit Guardians']]);
  assert.equal(M.goat.actions[0].damage[0].dice, '1');
  const drg = named('Adult Brass Dragon'), leg = n => drg.legendaryActions.find(a => a.name === n);
  assert.equal(drg.actions[T.foeRef(drg, leg('Pounce')).i].name, 'Rend'); assert.equal(T.foeRef(drg, leg('Blazing Light')).spell, 'Scorching Ray');
  assert.deepEqual(T.foeRef({ actions: [{ name: 'Club', toHit: 3 }] }, { text: 'It makes one weapon attack.' }), { i: -1 });
  assert.equal(T.castLevel('Shatter (level 3 version)'), 3); assert.equal(T.castLevel('Fire Bolt'), 0);
  const viper = { traits: [{ name: 'Sneak Attack', text: 'Once per turn, it deals an extra 7 (2d6) damage when it hits with Advantage.' }] };
  assert.deepEqual(T.foeExtras(viper, { toHit: 5, damage: [{ type: 'piercing' }] }), [{ i: 0, name: 'Sneak Attack', dice: '2d6', type: 'piercing', once: true }]);
  assert.deepEqual(T.foeParry(named('Knight')), { name: 'Parry', n: 2, melee: true });
  assert.deepEqual(T.foeParry({ reactions: [{ name: 'Parry', text: 'Mira adds 3 to her AC against one melee attack that would hit her.' }] }), { name: 'Parry', n: 3, melee: true });
  // damage-cutting reactions: halve, to 0, or less by dice (melee only when it says so); a guard's for another creature isn't one
  const ward = t => T.foeWard({ reactions: [{ name: 'X', text: t }] });
  assert.deepEqual(ward('She halves the damage that she takes from an attack that hits her.'), { i: 0, name: 'X', cut: 'half', melee: false });
  assert.deepEqual(ward('It reduces the damage it takes from an attack to 0.'), { i: 0, name: 'X', cut: 'zero', melee: false });
  assert.deepEqual(ward('When a melee attack it can see hits it: reduce the damage by 11 (2d6+4).'), { i: 0, name: 'X', cut: '2d6+4', melee: true });
  assert.equal(ward('When another creature is hit by an attack, it halves the damage.'), null);
  assert.equal(T.foeWard(named('Knight')), null);
  // no DC in the text: 8 + PB + the ability it names; to hit: DC - 8
  assert.deepEqual(T.foeCasting({ cr: '5', abilities: { wis: 16 } }, { text: 'It casts one of the following spells, using Wisdom as the spellcasting ability: At Will: Sacred Flame' }), { dc: 14, hit: 6 });
  assert.equal(T.foePB({ cr: '10' }), 4);
}
console.log('monster and companion fix tests passed');

// Combat: one action, one Bonus Action, one Reaction; Extra Attack inside one Attack action; Light weapon's Bonus Action attack.
{
  const t = T.freshTurn(), me = { mine: true };
  assert.ok(T.spendTurn(t, 'action', me).ok); assert.ok(!T.spendTurn(t, 'action', me).ok, 'a boar Gores once a turn');
  assert.ok(T.spendTurn(t, 'bonus', me).ok); assert.ok(!T.spendTurn(t, 'bonus', me).ok);
  assert.equal(T.spendTurn(t, 'action', { mine: false }).ok, true, 'off its turn an action is its Reaction');
  assert.equal(t.reaction, 1); assert.ok(!T.spendTurn(t, 'reaction', {}).ok);
  assert.ok(!T.spendTurn(T.freshTurn(), 'bonus', {}).ok, 'no Bonus Action off its turn');
  assert.ok(T.spendTurn(T.freshTurn(), 'free', me).ok);
  assert.ok(!T.spendTurn(T.freshTurn(), 'action', { mine: true, conds: { stunned: true } }).ok);
  const surge = T.freshTurn(); T.spendTurn(surge, 'action', me); surge.extra = 1; assert.ok(T.spendTurn(surge, 'action', me).ok, 'Action Surge');

  const a = T.freshTurn();   // a wizard's Spear: one attack, then no more
  assert.ok(T.spendAttack(a, 1, me).ok); assert.ok(!T.spendAttack(a, 1, me).ok, 'a Spear attacks once a turn without Extra Attack');
  const x = T.freshTurn();   // Extra Attack: two attacks for one action
  assert.ok(T.spendAttack(x, 2, me).ok); assert.equal(x.action, 1); assert.ok(T.spendAttack(x, 2, me).ok); assert.ok(!T.spendAttack(x, 2, me).ok);
  const l = T.freshTurn();   // Light: one more attack as a Bonus Action after the Attack action
  assert.ok(T.spendAttack(l, 1, { mine: true, light: true }).ok); assert.equal(T.spendAttack(l, 1, { mine: true, light: true }).kind, 'bonus'); assert.ok(!T.spendAttack(l, 1, { mine: true, light: true }).ok);
  const oa = T.freshTurn(); assert.equal(T.spendAttack(oa, 2, {}).kind, 'reaction', 'Opportunity Attack'); assert.equal(oa.attacks, 0);

  const order = T.turnOrder([{ k: 'h0', init: 12 }, { k: 'e1', init: 17 }, { k: 'e2', init: null }, { k: 'h1', init: 12 }]);
  assert.deepEqual(order.map(o => o.k), ['e1', 'h0', 'h1', 'e2']);
  assert.deepEqual([T.nextTurn(order, 'e1').next.k, T.nextTurn(order, 'e1').wrapped], ['h0', false]);
  const skip = o => o.init == null || o.k === 'e1';
  assert.deepEqual([T.nextTurn(order, 'h1', skip).next.k, T.nextTurn(order, 'h1', skip).wrapped], ['h0', true]);
  assert.equal(T.nextTurn(order, '', skip).next.k, 'h0');
}
console.log('combat turn tests passed');
{ // a Boar's Gore: the charge's extra 1d6 is a tick box, not always rolled
  const boar = T.markIfs(Object.values(globalThis.SRDEngine.MONSTERS).find(m => m.name === 'Boar')), gore = boar.actions[0];
  assert.deepEqual(T.foeDamage(gore).map(d => d.dice), ['1d6+1']); assert.ok(/moved 20\+ feet/.test(gore.damage[1].if));
  const mimic = T.markIfs(Object.values(globalThis.SRDEngine.MONSTERS).find(m => m.name === 'Mimic'));
  assert.deepEqual(T.foeDamage(mimic.actions.find(a => a.name === 'Bite')).map(d => d.dice), ['1d8+3', '1d8'], '"plus 4 (1d8) Acid" stays');
}
console.log('monster charge tests passed');
// Journal: story as paragraphs, log lines (HTML) as italic lines, by day.
assert.equal(T.htmlText('<b>Sword</b>: 15 <span class="muted">(d20 12 +3)</span><br>✨ A &amp; B'), 'Sword: 15 (d20 12 +3)\n✨ A & B');
const jmd = T.journalMarkdown({ days: { 2: { title: 'The chapel' } }, entries: [
  { day: 1, kind: 'story', text: 'We set out.' }, { day: 1, kind: 'mech', text: '<b>Perception</b>: 14' }, { day: 1, kind: 'mech', text: 'Casts <b>Bless</b>*' },
  { day: 2, kind: 'story', text: 'Bells.' }] }, null, ['Mira']);
assert.equal(jmd, '---\nparty:\n  - "[[Mira]]"\n---\n\n# Day 1\n\nWe set out.\n\n*Perception: 14*  \n*Casts Bless\\**\n\n# Day 2: The chapel\n\nBells.\n');
assert.equal(T.journalMarkdown({ entries: [{ day: 1, kind: 'story', text: 'a' }, { day: 3, kind: 'story', text: 'c' }] }, [3]), '# Day 3\n\nc\n');

// Hit Point Dice: one per class level, grouped by die size; an unknown class uses the sheet's die
assert.deepEqual(T.hitDice([{ className: 'Fighter', level: 2 }, { className: 'Wizard', level: 3 }, { className: 'Odd', level: 1 }], n => ({ Fighter: 10, Wizard: 6 })[n], 8),
  [{ die: 10, max: 2 }, { die: 8, max: 1 }, { die: 6, max: 3 }]);
// Influence (2024): DC 15 or the creature's Intelligence, whichever is higher; an oracle answer read as willingness
assert.equal(T.influenceDC(''), 15); assert.equal(T.influenceDC(8), 15); assert.equal(T.influenceDC(18), 18);
assert.ok(/^Willing/.test(T.willingness('Yes'))); assert.ok(/^Hesitant/.test(T.willingness('Maybe'))); assert.ok(/^Unwilling/.test(T.willingness('No')));

// the campaign clock: hours roll over midnight; "morning" is the next 8:00
assert.deepEqual(T.clockAdd({ day: 1 }, 1), { day: 1, hour: 9 }); assert.deepEqual(T.clockAdd({ day: 1, hour: 20 }, 8), { day: 2, hour: 4 });
assert.deepEqual(T.clockMorning({ day: 2, hour: 4 }), { day: 2, hour: 8 }); assert.deepEqual(T.clockMorning({ day: 2, hour: 20 }), { day: 3, hour: 8 });
assert.equal(T.clockText({ day: 3, hour: 14 }), 'Day 3, 14:00 (afternoon)'); assert.equal(T.dayPart(23), 'night');

// travel pace (2024): 40 miles at a Normal pace is a day and 6 hours; a Fast day is 30 miles
assert.deepEqual(T.travelTime(40, 'normal'), { days: 1, hours: 6 }); assert.deepEqual(T.travelTime(30, 'fast'), { days: 1, hours: 0 }); assert.deepEqual(T.travelTime(5, 'slow'), { days: 0, hours: 3 });

// treasure: every die at its lowest; a hoard's items come from the catalog when it has that rarity, else "of your choice"
{ const low = { rng: () => 0 }, cat = [{ name: 'Potion of Healing', rarity: 'common' }];
  assert.equal(T.loot(0, 'each', cat, 3, low).gp, 9); assert.equal(T.loot(2, 'each', cat, 1, low).gp, 200);
  assert.deepEqual(T.loot(0, 'hoard', cat, 1, low), { gp: 200, items: [], text: '200 GP.' });   // 1d4-1 at its lowest: no items
  const h = T.loot(1, 'hoard', cat, 1, low); assert.equal(h.gp, 800); assert.deepEqual(h.items, ['An uncommon magic item of your choice']);
  const hi = T.loot(0, 'hoard', cat, 1, { rng: () => 0.74 }); assert.ok(hi.items.length === 2 && hi.items.every(n => /Potion|uncommon/.test(n))); }

// supplies: a day uses one food and one water a head; an empty count is not tracked
assert.deepEqual(T.eatDay({ food: 5, water: '' }, 2), { food: 3, short: { food: 0 } });
assert.deepEqual(T.eatDay({ food: 1, water: 0 }, 2), { food: 0, water: 0, short: { food: 1, water: 2 } });

// journal filters: one day's lines by kind; a search looks at every day and ignores the markup
{ const es = [{ day: 1, kind: 'story', text: 'We met Vey' }, { day: 1, kind: 'mech', text: '🔮 <b>Oracle</b>: Yes' }, { day: 2, kind: 'mech', text: '<b>Vey</b> takes 4 damage' }];
  assert.deepEqual(T.journalFilter(es, { day: 1 }).map(x => x[1]), [0, 1]); assert.deepEqual(T.journalFilter(es, { day: 1, kind: 'solo' }).map(x => x[1]), [1]);
  assert.deepEqual(T.journalFilter(es, { day: 1, q: 'vey' }).map(x => x[1]), [0, 2]); assert.deepEqual(T.journalFilter(es, { day: 1, q: 'vey', kind: 'rolls' }).map(x => x[1]), [2]);
  assert.deepEqual(T.journalFilter(es, { day: 1, q: 'b>' }), []); }

// the shop: prices in GP to the copper, no buying past the purse, selling for half
assert.deepEqual(T.buy(20, 'longsword', 1), { ok: true, cost: 15, left: 5 }); assert.equal(T.buy(1, 'Rations', 3).ok, false); assert.deepEqual(T.buy(2, 'rations', 3), { ok: true, cost: 1.5, left: 0.5 });
assert.equal(T.buy(99, 'Dragon', 1).ok, false); assert.equal(T.sellFor('Chain Mail'), 37.5); assert.equal(T.sellFor('Torch'), 0.01); assert.equal(T.coins(0.1 + 0.2), '0.3 GP');

// downtime crafting: a day per 10 GP and half the price in materials; potions and scrolls have their own rows
assert.deepEqual([T.craft('Heavy Crossbow').days, T.craft('plate armor').gp, T.craft('Torch').days, T.craft('Torch').gp], [5, 750, 1, 0]);
assert.deepEqual([T.craft('Potion of Healing').days, T.craft('Potion of Healing').gp], [1, 25]); assert.equal(T.craft('Banana'), null);
assert.deepEqual([T.craft('Spell Scroll (Cantrip)').gp, T.craft('Spell Scroll (Level 3)').days, T.craft('spell scroll (level 9)').gp], [15, 5, 50000]);

// table search: by name first, then by a line inside; the table's own name, source and die are not "lines"
{ const tb = { a: { name: 'Door', die: 'd20', list: ['Wooden', 'Iron-bound'] }, b: { name: 'Room', source: 'door book', rows: [[1, 2, 'A door of iron', { roll: 'x' }]] }, c: { name: 'Mood', parts: [['Grim'], ['and quiet']] } };
  assert.deepEqual(T.tableSearch(tb, 'door'), [{ id: 'a', name: 'Door', hit: '' }, { id: 'b', name: 'Room', hit: 'A door of iron' }]);
  assert.deepEqual(T.tableSearch(tb, 'QUIET').map(x => x.id), ['c']); assert.deepEqual(T.tableSearch(tb, 'd20'), []); assert.deepEqual(T.tableSearch(tb, ' '), []); }

// a table written by hand: blank lines dropped, and it needs a name and a line
assert.deepEqual(T.tableFromText(' Omens ', 'A crow\n\n  A red moon \nA crow'), { name: 'Omens', list: ['A crow', 'A red moon', 'A crow'] });
assert.equal(T.tableFromText('', 'x'), null); assert.equal(T.tableFromText('Omens', ' \n '), null);

// treasure dice in words for a player who rolls them, and one magic item at a time
assert.equal(T.lootDice(0, 'each'), '3d6 GP each'); assert.equal(T.lootDice(1, 'hoard'), '8d10 × 100 GP, and 1d3 magic items'); assert.equal(T.lootDice(0, 'hoard'), '2d4 × 100 GP, and 1d4 − 1 magic items');
assert.equal(T.lootItem(0, [{ name: 'Potion of Healing', rarity: 'common' }], { rng: () => 0 }), 'Potion of Healing'); assert.equal(T.lootItem(3, [], { rng: () => 0.9 }), 'A legendary magic item of your choice');

console.log('hit dice ok');

// Save files: a campaign backup round-trips; a hero export and an old dashboard sheet still read as heroes.
{
  const tracker = { roster: [{ char: { name: 'A', stats: {} }, riders: [] }], enemies: [], journal: { day: 1, days: {}, entries: [] } }, solo = { journal: [] };
  const f = JSON.parse(JSON.stringify(T.campaignFile(tracker, solo)));
  assert.deepEqual(T.readSave(f), { kind: 'campaign', tracker, solo, packs: [] });
  assert.deepEqual(T.readSave(T.campaignFile(tracker, solo, ['Book A'])).packs, ['Book A']);
  // a campaign file is checked whole before it replaces anything
  const bad = o => T.readSave(Object.assign({ campaign: 1, tracker }, o));
  assert.equal(T.readSave({ campaign: 1, tracker: { roster: [] } }).kind, 'bad');
  assert.ok(/newer/.test(bad({ campaign: 2 }).why)); assert.ok(/heroes is damaged/.test(bad({ tracker: { roster: [{ char: { name: 'x' } }] } }).why));
  assert.ok(/journal/.test(bad({ tracker: Object.assign({}, tracker, { journal: { entries: 'x' } }) }).why)); assert.ok(/Solo/.test(bad({ solo: 'x' }).why)); assert.ok(/enemies/.test(bad({ tracker: Object.assign({}, tracker, { enemies: {} }) }).why));
  assert.equal(T.readSave({ char: { stats: {} }, riders: [] }).kind, 'hero');
  assert.equal(T.readSave({ name: 'Old', stats: {} }).char.name, 'Old');
  assert.equal(T.readSave({ foo: 1 }), null);
}

// The dice roller keeps each die; a reroll changes one and the total follows.
{
  const r = T.diceRoll('2d6 - 1d4 + 3', max);
  assert.equal(r.total, 6 + 6 - 4 + 3); assert.equal(r.dice.length, 3); assert.equal(r.text, 'd6:6 d6:6 -d4:4 +3');
  T.reroll(r, 0, min); assert.equal(r.total, 1 + 6 - 4 + 3); assert.equal(r.rerolled, 1);
  assert.equal(T.diceRoll('hello'), null); assert.equal(T.diceRoll('1d4-5', min).total, -4);
}

// Conditions with sources: two sources hold Poisoned until both end; a save ends one at the end of the turn, rounds run out.
{
  const ch = { conditions: {} };
  const a = T.condAdd(ch, { k: 'poisoned', src: 'Spider', dc: 11, abil: 'con' }); T.condAdd(ch, { k: 'poisoned', src: 'Trap', rounds: 2 });
  assert.ok(ch.conditions.poisoned);
  let n = T.condTick(ch, () => false); assert.equal(ch.condFx.length, 2); assert.ok(/save failed/.test(n[0]));
  n = T.condTick(ch, () => true); assert.equal(ch.condFx.length, 0, 'the save ends one, the rounds the other'); assert.ok(!ch.conditions.poisoned);
  T.condAdd(ch, { k: 'prone' }); assert.deepEqual(T.condTick(ch, () => null), []); assert.ok(ch.conditions.prone, 'no rounds, no save: stays');
  T.condAdd(ch, { k: 'frightened', dc: 13, abil: 'wis' }); assert.ok(/roll a WIS save/.test(T.condTick(ch, () => null)[0]));
  delete ch.conditions.frightened; T.condTick(ch, () => true); assert.ok(!ch.condFx.some(x => x.k === 'frightened'), 'turned off by hand: the entry goes');
  assert.ok(a.id);
}

// A monster's leaning in words: no attack, target or move is named, because the app knows no distances.
{
  assert.equal(T.leaning({ action: 'attack' }, false), 'It attacks.');
  assert.ok(/hangs back/.test(T.leaning({ action: 'attack' }, true)));
  assert.ok(/hangs back/.test(T.leaning({ action: 'attack', why: 'backs off and fires' }, false)));
  assert.ok(/all out/.test(T.leaning({ action: 'attack', why: 'its most powerful attack' }, false)));
  assert.ok(/goes for Bo if it can reach/.test(T.leaning({ action: 'attack', why: 'strikes the weakest' }, false, 'Bo')));
  assert.ok(/wants to flee/.test(T.leaning({ action: 'flee' }))); assert.ok(/Defensive/.test(T.leaning({ action: 'dodge' })));
  assert.ok(/alive/.test(T.leaning({ action: 'attack', nonlethal: true }, false)));
}

// Solo balance warnings: advice from the party, the stat blocks and the XP budget.
{
  const ogre = { name: 'Ogre', cr: '2', actions: [{ name: 'Greatclub', damage: [{ avg: 13 }] }] };
  const ghoul = { name: 'Ghoul', cr: '1', actions: [{ name: 'Multiattack', text: 'The ghoul makes two Bite attacks.' }, { name: 'Bite', text: 'the target has the Paralyzed condition', damage: [{ avg: 5 }] }] };
  assert.equal(T.roundDamage(ghoul), 10);
  const solo = [{ name: 'Mira', level: 1, hp: 9, maxHp: 9 }];
  let w = T.balanceWarnings(solo, [ogre], { rating: 'Beyond High', xp: 450, budget: { low: 50, moderate: 75, high: 100 } });
  assert.ok(w.some(x => /Beyond High/.test(x))); assert.ok(w.some(x => /CR 2 creature against level 1/.test(x))); assert.ok(w.some(x => /drop Mira/.test(x)));
  w = T.balanceWarnings(solo, [ghoul], { rating: 'High', xp: 200, budget: { low: 50, moderate: 75, high: 100 } });
  assert.ok(w.some(x => /one failed save/.test(x))); assert.ok(w.some(x => /drop Mira/.test(x)));
  const four = [1, 2, 3, 4].map(i => ({ name: 'H' + i, level: 5, hp: 40, maxHp: 40 }));
  assert.deepEqual(T.balanceWarnings(four, [ogre], { rating: 'Low', xp: 450, budget: { low: 2000, moderate: 3000, high: 4400 } }), []);
  assert.ok(T.balanceWarnings(solo, [ogre, ogre, ogre], null).some(x => /Outnumbered 3 to 1/.test(x)));
  assert.ok(T.balanceWarnings([{ name: 'Mira', level: 1, hp: 4, maxHp: 9 }], [ogre], null).some(x => /kill Mira outright/.test(x)));
}

// Traps: the SRD's eight, scaled by level band.
{
  assert.equal(T.TRAPS.length, 8); assert.equal(T.trapsFor(3).length, 7, 'Rolling Stone starts at level 11'); assert.equal(T.trapsFor(11).length, 8);
  const roof = T.TRAPS.find(t => t.name === 'Collapsing Roof'), spiked = T.TRAPS.find(t => t.name === 'Spiked Pit'), statue = T.TRAPS.find(t => t.name === 'Fire-Casting Statue');
  assert.deepEqual(T.trapAt(roof, 1), { dc: 13, parts: [{ dice: '2d10', type: 'bludgeoning' }] });
  assert.deepEqual(T.trapAt(roof, 17), { dc: 19, parts: [{ dice: '18d10', type: 'bludgeoning' }] });
  assert.deepEqual(T.trapAt(spiked, 5).parts.map(p => p.dice), ['3d6', '3d8']); assert.equal(T.trapAt(spiked, 5).dc, 0);
  assert.equal(T.trapAt(statue, 12).dc, 15); assert.equal(T.trapAt(statue, 12).parts[0].dice, '10d10');
  T.TRAPS.forEach(t => t.detect.forEach(([k]) => assert.ok(T.SKILLS[k], `${t.name}: ${k} is a skill`)));
}

// The checks a rolled line asks for become roll buttons.
{
  assert.deepEqual(T.checksIn('A gap to leap: DC 12 Athletics check.'), [{ k: 'athletics', dc: 12, label: 'Athletics DC 12' }]);
  assert.deepEqual(T.checksIn('A riddle: DC 13 Intelligence check.').map(x => x.k), ['int']);
  assert.deepEqual(T.checksIn('DC 15 Wisdom (Perception) check, then DC 14 Sleight of Hand.').map(x => x.k), ['perception', 'sleight']);
  assert.deepEqual(T.checksIn('DC 13 Dexterity saving throw or fall.'), []); assert.deepEqual(T.checksIn('Nothing here.'), []);
}

// Heroic Inspiration on any die: the lowest die of a roll is rolled again, and the new one stands
{
  const r = { total: 9, text: '2d6[1,5] +3' }, x = T.rerollWorst(r, () => 0.99);
  assert.deepEqual([x.was, x.now, x.d, x.total, x.text], [1, 6, 6, 14, '2d6[6,5] +3']);
  assert.deepEqual(T.worstDie({ total: 12, text: '1d8[7] +1d4[1]' }), { v: 1, d: 4 }); assert.equal(T.rerollWorst({ total: 3, text: '+3' }), null);
}

// Armor (SRD 5.2.1): the armor an item is, and what putting it on does to the sheet's AC box.
{
  assert.deepEqual(['Chain Mail +1', 'Half Plate Armor', 'Mithral Plate Armor', 'Breastplate', 'Studded Leather Armor', 'Hideous Mask', 'Shield'].map(n => (T.armorOf(n) || {}).name),
    ['Chain Mail', 'Half Plate Armor', 'Plate Armor', 'Breastplate', 'Studded Leather Armor', undefined, undefined]);
  assert.deepEqual([T.ARMOR['Plate Armor'].str, T.ARMOR['Plate Armor'].kind, T.ARMOR['Plate Armor'].don, T.ARMOR['Leather Armor'].noisy, T.ARMOR['Padded Armor'].noisy], [15, 'heavy', 10, undefined, true]);
  const c = { inventory: [{ name: 'Scale Mail' }] };
  T.dress(c, 3, 'Scale Mail', true); assert.deepEqual([c.ac, c.armor, c.armorName, c.shield], ['18', 'medium', 'Scale Mail', true], 'Medium armor: DEX up to 2, Shield +2');
  T.dress(c, 3, '', false); assert.deepEqual([c.ac, c.armor, c.armorName, T.wornArmor(c)], ['13', 'none', '', null]);
  assert.equal(T.wornArmor({ armor: 'medium', inventory: [{ name: 'Leather Armor' }, { name: 'Scale Mail' }] }).name, 'Scale Mail', 'a sheet from before: the best armor carried');
}

// Ammunition: what a weapon shoots, found in the inventory by name; a case or quiver is not ammunition.
{
  const inv = [{ name: 'Quiver', qty: 1 }, { name: 'Case, Crossbow Bolt', qty: 1 }, { name: 'Arrows', qty: 0 }, { name: 'Arrows +1', qty: 3 }, { name: 'Bolts', qty: 20 }, { name: 'Bullets, Sling', qty: 5 }, { name: 'Bullets, Firearm', qty: 2 }];
  const f = w => { const a = T.ammoFor(w, inv); return a && [a.kind, a.item && a.item.name]; };
  assert.deepEqual([f('Longbow'), f('Light Crossbow'), f('Sling'), f('Pistol'), f('Longsword'), f('Blowgun')],
    [['Arrows', 'Arrows +1'], ['Bolts', 'Bolts'], ['Sling Bullets', 'Bullets, Sling'], ['Firearm Bullets', 'Bullets, Firearm'], null, ['Needles', undefined]]);
  assert.equal(T.ammoFor('Shortbow', [{ name: 'Arrows', qty: 0 }]).item.qty, 0, 'an empty line is still the line: out of arrows');
}

// A pack's magic armor: the kind its entry names, the one picked on the line, or the one in its name; mithral is quiet, Serpent Scale takes all the DEX.
{
  const k = (it, def) => { const a = T.armorItem(it, def); return a && [a.name, !!a.noisy, a.str || 0, a.dex]; };
  assert.deepEqual(k({ name: 'Demon Armor' }, { armor: 'Plate Armor' }), ['Plate Armor', true, 15, 0]);
  assert.deepEqual(k({ name: 'Mithral Armor', armorBase: 'Plate Armor' }, { armor: { quiet: true } }), ['Plate Armor', false, 0, 0]);
  assert.deepEqual(k({ name: "Mariner's Chain Mail" }, { type: 'armor' }), ['Chain Mail', true, 13, 0]);
  assert.equal(k({ name: 'Armor of Resistance (Fire)' }, { type: 'armor' }), null, 'any kind: the line asks');
  const c = {}, a = T.armorItem({ name: 'Serpent Scale Armor' }, { armor: { base: 'Scale Mail', dex: 99, quiet: true } });
  T.dress(c, 4, 'Serpent Scale Armor', false, a); assert.deepEqual([c.ac, c.armor, T.wornArmor(c).noisy, T.wornArmor(c).dex], ['18', 'medium', false, 99]);
  assert.equal(T.ammoFor('Longbow', [{ name: 'Walloping Ammunition', qty: 2 }]).item.qty, 2);
}

// Breaking objects and light sources (SRD 5.2.1).
{
  const o = T.makeObject('Door', 'Wood, bone', 'Medium (barrel, chandelier)', true, 7);
  assert.deepEqual([o.name, o.ac, o.hp, o.immune, o.object], ['Door', 15, 18, ['poison', 'psychic'], true]);
  assert.deepEqual([T.makeObject('', 'Iron, steel', 'Tiny (bottle, lock)', false, 8).hp, T.makeObject('', 'Stone', 'Large (cart, dining table)', true, 9).hp], [2, 27]);
  assert.equal(T.adjustDamage({ immune: o.immune }, [{ amount: 9, type: 'poison' }, { amount: 5, type: 'slashing' }]).parts.reduce((n, x) => n + x.amount, 0), 5);
  assert.deepEqual([T.lightOf('Candle of Invocation').hours, T.lightOf('Candle').hours, T.lightOf('Ghost Lantern').oil, T.lightOf('Ghost Lantern').keep, T.lightOf('Lantern, Hooded').keep], [4, 1, false, true, false]);
  assert.deepEqual([T.lightOf('Torch').hours, T.lightOf('Lantern, Bullseye').text.includes('Cone'), T.lightOf('Lantern, Hooded').oil, T.lightOf('Lamp').hours, T.lightOf('Rope')], [1, true, true, 6, null]);
}

// dieFloor labelled 'Hit Die': a Hit Die's 1 counts as 3 (Bloodlust); unlabelled floors leave Hit Dice alone
{ const r = T.roll('1d8+2', { rng: () => 0 });
  assert.equal(T.hdFloor(r, [{ type: 'dieFloor', value: 3, label: 'Hit Die' }]).total, 5);
  assert.equal(T.hdFloor(r, [{ type: 'dieFloor', value: 3 }]).total, 3); }
