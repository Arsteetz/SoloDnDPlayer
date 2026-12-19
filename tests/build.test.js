// node tests/build.test.js : the Character Creator's rules (tracker/build.js)
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path');
globalThis.window = globalThis;
// plain browser scripts: js/data.js declares its tables with top-level const, so run them as scripts, not modules
for (const f of ['js/data.js', 'engine/monsters.js', 'engine/spells.js', 'engine/rules.js', 'engine/features.js', 'tracker/logic.js', 'tracker/build.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const B = globalThis.Build, T = globalThis.Tracker, F = globalThis.SRDEngine.features;

// Dwarf Champion 5: matches saves/Test_Fighter_level5.json from the old dashboard (49 HP).
const fighter = { species: 'Dwarf', cls: 'Fighter', level: 5, sub: 'Champion', bg: 'Soldier', base: B.suggestScores('Fighter'), bgBonus: { str: 2, con: 1 }, asi: { str: 2 },
  picks: { 'Fighting Style': 'Defense' }, skillsClass: ['acrobatics', 'animal'], kit: 0, name: 'Test' };
let c = B.derive(fighter);
assert.equal(c.stats.str, 19); assert.equal(c.maxHp, '49'); assert.equal(c.ac, '16'); assert.equal(F.derive(c).ac, 17, 'Chain Mail 16 + Defense from the engine');
assert.deepEqual(Object.keys(c.skills).sort(), ['acrobatics', 'animal', 'athletics', 'intimidation']);
{ const old = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'saves', 'Test_Fighter_level5.json'), 'utf8'));   // the old dashboard's save is a sheet the engine reads as it is
  assert.equal(old.maxHp, c.maxHp); assert.ok(F.derive(old).ac >= 10); }
assert.ok(c.saves.str && c.saves.con);
const uses = n => c.trackers.find(t => t.name === n);
assert.equal(uses('Second Wind').max, 3); assert.equal(uses('Action Surge').recharge, 'short'); assert.equal(uses('Stonecunning').max, 3);
assert.ok(uses('Improved Critical'), 'subclass features from level 3'); assert.ok(uses('Feat: Savage Attacker'));
assert.equal(c.weapons[0].name, 'Greatsword'); assert.equal(T.attackBonus(c, c.weapons[0]), 7);
assert.equal(c.currency.gp, 18);
assert.deepEqual(B.choicesOf(fighter).map(x => x.name), ['Fighting Style']);
assert.equal(B.asiCount('Fighter', 6), 2); assert.equal(B.asiCount('Wizard', 6), 1);

// Level up keeps damage taken, used features and gear.
c.hp = '40'; uses('Second Wind').used = 2; c.inventory.push({ id: 1, name: 'Rope', qty: 1 });
const up = B.derive({ ...fighter, level: 6 }, c);
assert.equal(up.maxHp, '58'); assert.equal(up.hp, '49'); assert.equal(up.trackers.find(t => t.name === 'Second Wind').used, 2); assert.ok(up.inventory.some(i => i.name === 'Rope'));

// Casters: slots, pact magic, always-prepared spells, lineage speed.
const lock = B.derive({ species: 'Elf', cls: 'Warlock', level: 5, sub: 'Fiend Patron', bg: 'Sage', base: B.suggestScores('Warlock'), picks: { 'Elven Lineage': 'Wood Elf' }, cantrips: ['Eldritch Blast'], spells: ['Hex'], kit: 0 });
assert.equal(lock.spellSlots[3].max, 2); assert.ok(lock.pactMagic); assert.equal(lock.speed, '30ft'); assert.equal(F.derive(lock).speed, 35, 'Wood Elf +5 once, from the engine'); assert.equal(lock.spellAbility, 'cha');
assert.ok(lock.spells.some(s => s.name === 'Fireball')); assert.equal(lock.spells.find(s => s.name === 'Eldritch Blast').damage, '1d10 Force');
const pal = B.derive({ species: 'Human', cls: 'Paladin', level: 5, sub: 'Oath of Devotion', bg: 'Soldier', base: B.suggestScores('Paladin'), kit: 0 });
assert.deepEqual([pal.spellSlots[1].max, pal.spellSlots[2].max], [4, 2]); assert.equal(pal.ac, '18', 'Chain Mail + Shield');
assert.equal(B.cantripCount('Wizard', 4), 4); assert.equal(B.preparedCount('Wizard', 1), 4); assert.equal(B.maxSpellLevel('Ranger', 5), 2);
const mk = (cls, level, more) => Object.assign({ species: 'Dwarf', cls, level, bg: 'Soldier', base: B.suggestScores(cls), picks: {}, skillsClass: ['stealth', 'acrobatics'], cantrips: [], spells: [], kit: 0 }, more);
assert.deepEqual(B.ridersFor(mk('Rogue', 1)).map(r => r.name), ['Sneak Attack']); assert.equal(B.ridersFor(mk('Paladin', 1)).length, 0);
// on-hit features the engine knows by hook become riders, with dice for the level and what they cost
const stun = B.ridersFor(mk('Monk', 5)).find(r => r.name === 'Stunning Strike'); assert.ok(stun && stun.cost.res === "Monk's Focus" && stun.limit === 'turn');
assert.equal(B.ridersFor(mk('Barbarian', 17)).find(r => r.name === 'Brutal Strike').options[0].dice, '2d10');
{ const bs = L => B.ridersFor(mk('Barbarian', L)).find(r => r.name === 'Brutal Strike');   // Improved Brutal Strike: Staggering and Sundering at 13, two effects at 17
  assert.deepEqual([bs(9).options.length, bs(13).options.length, bs(9).multi, bs(17).multi], [2, 4, undefined, 2]); assert.ok(bs(17).diceOnce); }

// Features that make you pick several things: Expertise goes on the sheet, Weapon Mastery to the engine.
const rogue = mk('Rogue', 6, { picks: { 'Expertise: expertise': ['stealth', 'athletics'], 'Weapon Mastery': ['Dagger', 'Shortbow'] } });
const ms = B.multiOf(rogue); assert.equal(ms.find(m => m.key === 'Expertise: expertise').count, 4); assert.equal(ms.find(m => m.key === 'Weapon Mastery').count, 2);
c = B.derive(rogue); assert.ok(c.expertise.stealth && c.expertise.athletics && !c.expertise.acrobatics); assert.deepEqual(c.choices['Weapon Mastery'], ['Dagger', 'Shortbow']);
const sorc = mk('Sorcerer', 2, { picks: { Metamagic: ['Quickened Spell', 'Subtle Spell'] } });
assert.equal(B.multiOf(sorc).find(m => m.key === 'Metamagic').count, 2); assert.ok(/Chosen: Quickened Spell/.test(B.derive(sorc).trackers.find(t => t.name === 'Metamagic').desc));
assert.equal(B.multiOf(mk('Warlock', 5)).find(m => m.key === 'Eldritch Invocations').count, 5);
assert.ok(!B.multiOf(mk('Warlock', 1)).find(m => m.key === 'Eldritch Invocations').options.some(o => o.name === 'Thirsting Blade'), 'level 5 invocations wait');
assert.equal(B.pointBuyCost({ str: 15, dex: 15, con: 15, int: 8, wis: 8, cha: 8 }), 27);
assert.equal(B.derive({ species: 'Human', cls: 'Monk', level: 1, bg: 'Sage', base: B.suggestScores('Monk'), kit: 0 }).ac, '14', 'Unarmored Defense: 10 + DEX 2 + WIS 2');

// Sidekicks: the rules come with a pack's classes (who can join: maxCR, speaks). Without one there are none. Attacks keep the stat block's numbers.
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'engine/content.js'), 'utf8'), { filename: 'engine/content.js' });
assert.deepEqual(B.sidekickClasses(), [], 'no pack: no sidekick classes');
{ const sk = (rule) => ({ sidekick: rule, hitDie: 8, saves: [], caster: null, features: [] });
  const r = globalThis.SRDEngine.content.register({ id: 'test-rule', name: 'Test rule', version: 1, classes: { 'Warrior Sidekick': sk({ maxCR: '1/2' }), 'Expert Sidekick': sk({ maxCR: '1/2', speaks: true, text: 'It must speak.' }), 'Anyone': sk(true), 'Bad': sk({ maxCR: 'big' }) } });
  assert.ok(r.problems.some(x => x.entry === 'Bad' && x.level === 'error'));
  assert.ok(B.sidekick('ogre', { cls: 'Anyone', level: 1 }), 'sidekick: true has no limit'); assert.equal(B.sidekickRule('Expert Sidekick').text, 'It must speak.'); }
assert.equal(B.sidekick('ogre', { cls: 'Warrior Sidekick', level: 1 }), null);
assert.ok(B.sidekickCreatures('Expert Sidekick').every(m => m.languages) && B.sidekickCreatures('Warrior Sidekick').some(m => m.key === 'wolf'));
const g = B.sidekick('guard', { cls: 'Warrior Sidekick', level: 3 });
assert.equal(g.maxHp, '23'); assert.equal(T.attackBonus(g, g.weapons[0]), 3); assert.equal(T.damageParts(g, g.weapons[0], [])[0].dice, '1d6+1'); assert.ok(g.skills.perception);
B.sidekickLevel(g, 4); assert.equal(g.maxHp, '29');
// A companion (a creature at its stat block) is not a sidekick (a creature with class levels), and a hero is neither.
assert.equal(B.kindOf(B.sidekick('wolf', { any: true, cls: 'Companion', level: 1 })), 'companion'); assert.equal(B.kindOf(B.sidekick('guard', { cls: 'Warrior Sidekick', level: 2 })), 'sidekick'); assert.equal(B.kindOf({ className: 'Fighter' }), 'hero');
// Summoned creatures: a pack's stat block that depends on the summoner and the slot, tied to a spell or a feature by its summons section.
{ const C = globalThis.SRDEngine.content, E = globalThis.SRDEngine;
  const r = C.register(JSON.parse(JSON.stringify({ id: 'test-summon', name: 'Test summon', version: 1,
    monsters: { 'Test Spirit': { cr: '0', ac: 11, hp: 30, size: 'Small', type: 'Fey', abilities: { str: 13, dex: 16, con: 14, int: 14, wis: 11, cha: 16 },
        summoned: { ac: '12+SLOT', hp: '30+10*(SLOT-3)', multiattack: 'SLOT/2', toHit: 'ATK', dc: 'DC', damage: { Blade: ['2d6+{3+SLOT}'] } },
        actions: [{ name: 'Blade', kind: 'melee', toHit: 5, damage: [{ dice: '2d6+6', type: 'force' }], text: 'x' }, { name: 'Glare', kind: 'save', save: { abil: 'wis', dc: 10 }, text: 'x' }] },
      'Bad Spirit': { cr: '0', ac: 11, hp: 30, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, summoned: { ac: 'alert(1)', hp: 'SLOT;1' } } },
    summons: { 'Find Steed': { monster: ['Test Spirit'] }, 'Second Wind': { feature: true, monster: ['Test Spirit'] } } })));
  assert.deepEqual(r.problems.filter(x => x.level === 'error').map(x => x.entry), ['Bad Spirit', 'Bad Spirit'], JSON.stringify(r.problems));
  assert.ok(E.SUMMONS['Find Steed'] && !E.MONSTERS['bad-spirit']);
  const wz = B.derive({ species: 'Human', cls: 'Wizard', level: 9, sub: 'Evoker', bg: 'Sage', base: B.suggestScores('Wizard'), kit: 0, name: 'W' }), v = B.summonVars(wz, 5);
  const sp = B.sidekick('test-spirit', { any: true, cls: 'Companion', level: 1, by: wz, slot: 5 });
  assert.equal(sp.ac, '17'); assert.equal(sp.maxHp, '50'); assert.equal(sp.sidekick.multi, 2);
  assert.equal(T.attackBonus(sp, sp.weapons[0]), v.ATK, 'the summoner\'s spell attack bonus'); assert.equal(T.damageParts(sp, sp.weapons[0], [])[0].dice, '2d6+8');
  assert.equal(E.MONSTERS['test-spirit'].ac, 11, 'the pack entry is left alone'); assert.ok(!B.sidekickCreatures('Anyone').some(m => m.key === 'test-spirit'), 'not offered as a sidekick');
  // a feature's summons with its own slot ("LEVEL/2") and the class whose level LEVEL is
  assert.equal(B.summonVars(wz, 'LEVEL/2', null, 'Wizard').SLOT, 4); assert.equal(B.sidekick('test-spirit', { any: true, cls: 'Companion', level: 1, by: wz, slot: 'LEVEL/2', lvCls: 'Wizard' }).ac, '16');
  C.unregister('test-summon'); assert.ok(!E.SUMMONS['Find Steed']); }
// domains: 'Cleric': the feature offers every loaded Cleric subclass, each with its domain spells
{ const C = globalThis.SRDEngine.content;
  C.register({ id: 'test-dom', name: 'Test domains', version: 1, subclasses: {
    'Storm Domain': { cls: 'Cleric', features: [{ name: 'Storm Domain Spells', level: 3, text: 'x', spells: { 3: ['Thunderwave'] } }] },
    'Relic Patron': { cls: 'Warlock', features: [{ name: 'Relic Spells', level: 3, text: 'x', domains: 'Cleric' }] } } });
  const f = F.subclassFeatures('Relic Patron')[0]; assert.deepEqual(f.choices.map(o => o.name), ['Life', 'Storm']);
  const r = B.derive({ species: 'Human', cls: 'Warlock', level: 5, sub: 'Relic Patron', bg: 'Sage', base: B.suggestScores('Warlock'), picks: { 'Relic Spells': 'Storm' }, cantrips: [], spells: [], kit: 0 });
  assert.ok(r.spells.some(s => s.name === 'Thunderwave'), 'the chosen domain\'s spells are prepared');
  C.unregister('test-dom'); }
// extraTraits: a feat's extra species trait picks ("Variable Trait (2nd)") apply their effects, not just show
{ const C = globalThis.SRDEngine.content, vt = n => ({ name: `Variable Trait (${n})`, text: 'x', distinct: 'Variable Trait', choices: [{ name: 'Coat', text: 'x', fx: [{ type: 'resist', value: ['cold'] }] }, { name: 'Legs', text: 'x' }] });
  C.register({ id: 'test-extra', name: 'Test extra traits', version: 1, species: { 'Testfolk': { speed: 30, size: 'Medium', traits: [vt('1st')] } },
    feats: { 'More Traits': { cat: 'general', level: 4, text: 'x', extraTraits: { from: 'Variable Trait', count: 1 } } } });
  const r = B.derive({ species: 'Testfolk', cls: 'Fighter', level: 4, bg: 'Soldier', base: B.suggestScores('Fighter'), feats: ['More Traits'], picks: { 'Variable Trait (1st)': 'Legs', 'Variable Trait (2nd)': 'Coat' }, kit: 0 });
  assert.deepEqual(F.derive(r).resist, ['cold'], 'the extra pick\'s Resistance applies');
  C.unregister('test-extra'); }
// A chosen option's own buttons (options on a choice): Vestige's Strike, a Bonus Action command or one attack given up
{ const C = globalThis.SRDEngine.content, u = { attack: 'ranged', damage: { dice: '1d6+3+CHA', type: 'Fire' } };
  C.register({ id: 'test-optbtn', name: 'Test option buttons', version: 1, subclasses: { 'Relic Patron': { cls: 'Warlock', features: [
    { name: 'Relic Companion', level: 3, text: 'x', choices: [{ name: 'Fiend', text: 'x' }] },
    { name: 'Relic Strike', level: 3, text: 'x', choiceFrom: { key: 'Relic Companion' }, choices: [{ name: 'Fiend', text: 'x', use: u,
      options: [{ name: 'Command', act: 'bonus', text: 'x', use: u }, { name: 'Instead of an attack', act: 'attack', text: 'x', use: u }] }] }] } } });
  const r = B.derive({ species: 'Human', cls: 'Warlock', level: 3, sub: 'Relic Patron', bg: 'Sage', base: B.suggestScores('Warlock'), picks: { 'Relic Companion': 'Fiend' }, cantrips: [], spells: [], kit: 0 });
  const e = F.derive(r).list.find(x => x.name === 'Relic Strike');
  assert.deepEqual(e.def.options.map(o => o.act), ['bonus', 'attack'], 'the pick brings its own buttons');
  C.unregister('test-optbtn'); }
// Packs load in any order: the one that builds on another waits for it (no load-order file).
{ const C = globalThis.SRDEngine.content, feat = { cat: 'origin', text: 'x' };
  const sub = { id: 'order-sub', name: 'Order sub', version: 1, subclasses: { 'Way of Order': { cls: 'Orderly', features: [{ name: 'A', level: 3, text: 'x', hook: 'orderMech' }] } }, backgrounds: { 'Clerk': { abilities: ['str', 'dex', 'con'], skills: ['history', 'insight'], feat: 'Filing' } } };
  const base = { id: 'order-base', name: 'Order base', version: 1, classes: { 'Orderly': { hitDie: 8, saves: ['str', 'con'], caster: null, features: [] } }, feats: { 'Filing': feat }, mechanics: { orderMech: { onTurnStart: [{ say: 'x' }] } } };
  const lost = { id: 'order-lost', name: 'Order lost', version: 1, subclasses: { 'Way of Nothing': { cls: 'No Such Class', features: [] } }, feats: { 'Kept': feat } };
  C.registerAll([lost, sub, base]);
  assert.deepEqual(C.problems('order-sub'), [], 'loaded after the pack it builds on'); assert.ok(F.SUBCLASSES['Way of Order'] && F.FEATS['Kept'], 'and a pack missing its class still loads the rest');
  assert.equal(C.problems('order-lost').filter(x => x.level === 'error').length, 1);
  ['order-sub', 'order-base', 'order-lost'].forEach(C.unregister); }
globalThis.SRDEngine.content.unregister('test-rule');
console.log('build tests passed');

// A content pack (engine/content.js) feeds the same tables the creator reads: a sidekick class brings features and slots.
globalThis.SRDEngine.content.register({ id: 'test', name: 'Test pack', version: 1,
  feats: { 'Hardy': { cat: 'origin', text: 'More Hit Points.', fx: [{ type: 'hp', value: '2*level' }] },
    'Plated': { cat: 'general', level: 4, prereq: { armor: 'heavy' }, text: 'Needs Heavy armor training.' } },
  backgrounds: { 'Tester': { abilities: ['str', 'dex', 'con'], skills: ['athletics', 'stealth'], feat: 'Hardy', tool: 'Dice' } },
  classes: { 'Helper': { sidekick: true, hitDie: 8, saves: [], caster: { type: 'half', ability: 'wis', slots: Array.from({ length: 20 }, (_, i) => [i < 2 ? 2 : 3]) }, skillChoices: { count: 1, options: ['insight'] },
    features: [{ name: 'Helping Hand', level: 1, uses: 2, recharge: 'short', text: 'Help as a Bonus Action.' }, { name: 'Later', level: 9, text: 'Not yet.' }] } } });
assert.deepEqual(B.sidekickClasses(), ['Helper']);
const h = B.sidekick('guard', { cls: 'Helper', level: 3 });
assert.equal(h.trackers.find(t => t.name === 'Helping Hand').max, 2); assert.ok(!h.trackers.some(t => t.name === 'Later')); assert.equal(h.spellSlots[1].max, 3); assert.equal(h.spellAbility, 'wis');
const hardy = B.derive({ ...fighter, bg: 'Tester', bgKit: 'A' });
// prereq.armor: the training must come first (a Fighter has Heavy armor training, a Wizard none)
assert.ok(F.featOptions(B.derive(fighter), 5).some(f => f.name === 'Plated')); assert.ok(!F.featOptions(B.derive({ ...fighter, cls: 'Wizard', sub: '' }), 5).some(f => f.name === 'Plated'));
assert.equal(hardy.maxHp, '59', 'pack feat with an hp effect: +2 per level'); assert.ok(hardy.skills.stealth); assert.equal(hardy.currency.gp, 54, 'a background without a kit gives 50 GP');
// A pack subclass: a one-third caster with its own always-prepared spells, and maneuvers to pick.
globalThis.SRDEngine.content.register({ id: 'test3', name: 'Test 3', version: 1, subclasses: { 'Spell Blade': { cls: 'Fighter', caster: { type: 'third', ability: 'int' }, features: [
  { name: 'Spellcasting', level: 3, text: 'Wizard spells with INT.' }, { name: 'Blade Spells', level: 3, text: 'Always prepared.', spells: { 3: ['Shield'], 7: ['Misty Step'] } },
  { name: 'Tricks', level: 3, uses: 4, recharge: 'short', text: 'Learn tricks.', pick: { key: 'Tricks', count: { 3: 2, 7: 3 } }, options: [{ name: 'Trip', text: 'Prone.' }, { name: 'Shove', text: 'Push.' }, { name: 'Feint', text: 'Advantage.' }] }] } } });
const sb = mk('Fighter', 7, { sub: 'Spell Blade', picks: { 'Fighting Style': 'Defense', Tricks: ['Trip', 'Feint', 'Gone'] }, spells: ['Magic Missile'] });
assert.equal(B.maxSpellLevel('Fighter', 7, 'Spell Blade'), 2); assert.equal(B.maxSpellLevel('Fighter', 2, 'Spell Blade'), 0); assert.equal(B.preparedCount('Fighter', 7, 'Spell Blade'), 5); assert.equal(B.cantripCount('Fighter', 10, 'Spell Blade'), 3);
assert.ok(B.spellList('Fighter', 'Spell Blade', 1).some(x => x.name === 'Magic Missile'), 'the Wizard list');
assert.deepEqual(B.alwaysPrepared(sb), ['Shield', 'Misty Step']); assert.deepEqual(B.alwaysPrepared({ ...sb, level: 5 }), ['Shield']);
c = B.derive(sb); assert.equal(c.spellSlots[1].max, 4); assert.equal(c.spellSlots[2].max, 2); assert.equal(c.spellAbility, 'int'); assert.deepEqual(c.spells.map(x => x.name), ['Magic Missile', 'Shield', 'Misty Step']);
assert.equal(B.multiOf(sb).find(m => m.key === 'Tricks').count, 3); assert.ok(/Chosen: Trip \(Prone\.\); Feint/.test(c.trackers.find(t => t.name === 'Tricks').desc), 'picks that no longer exist are dropped');
assert.equal(B.derive(mk('Fighter', 2, { sub: 'Spell Blade', picks: { 'Fighting Style': 'Defense' } })).spellSlots[1].max, 0);
console.log('pack tests passed');

// The engine counts in switched-on features and equipped magic items (what the Play page shows).
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'modules/srd/items.js'), 'utf8'));
const barb = B.derive({ species: 'Dwarf', cls: 'Barbarian', level: 5, sub: 'Path of the Berserker', bg: 'Soldier', base: B.suggestScores('Barbarian'), kit: 0 });
const axe = barb.weapons[0], plain = F.weaponProfile(F.derive(barb), axe).dmgBonus;
barb.fxOn = ['Rage'];
let bp = F.derive(barb); assert.equal(F.weaponProfile(bp, axe).dmgBonus, plain + 2, 'Rage damage'); assert.ok(bp.resist.includes('slashing')); assert.equal(bp.attacks, 2);
const ac0 = bp.ac, dex0 = bp.saveBonus('dex');
barb.inventory.push({ id: 1, name: 'Cloak of Protection', qty: 1 });
assert.equal(F.derive(barb).ac, ac0, 'not attuned: no effect');
barb.inventory[barb.inventory.length - 1].attuned = true; bp = F.derive(barb);
assert.equal(bp.ac, ac0 + 1); assert.equal(bp.saveBonus('dex'), dex0 + 1);
console.log('effect tests passed');

// A feat in place of an Ability Score Improvement, a swapped background feat, and a sidekick's class choice.
const wc = B.derive({ ...fighter, asi: {}, feats: ['Grappler'], featAsi: { Grappler: 'dex' }, bgFeat: 'Alert' });
assert.equal(wc.stats.str, 17); assert.equal(wc.stats.dex, B.derive({ ...fighter, asi: {} }).stats.dex + 1);
assert.ok(wc.trackers.some(t => t.name === 'Feat: Grappler') && wc.trackers.some(t => t.name === 'Feat: Alert') && !wc.trackers.some(t => t.name === 'Feat: Savage Attacker'));
const wcp = F.derive(wc); assert.ok(wcp.has('Grappler') && wcp.has('Alert')); assert.ok(!wcp.has('Savage Attacker'), 'the swapped-out feat is gone');
globalThis.SRDEngine.content.register({ id: 'test2', name: 'Test 2', version: 1, classes: { 'Fighter Friend': { sidekick: true, hitDie: 8, saves: [],
  features: [{ name: 'Role', level: 1, text: 'Pick one.', choices: [{ name: 'Striker', text: '+2 to hit.', fx: [{ type: 'toHit', target: 'any', value: 2 }] }, { name: 'Guard', text: 'Protects.' }] }] } } });
assert.deepEqual(B.sidekickChoices('Fighter Friend', 1).map(f => f.name), ['Role']);
const sk2 = B.sidekick('guard', { cls: 'Fighter Friend', level: 1, picks: { Role: 'Striker' } });
assert.equal(F.derive(sk2).of('toHit').length, 1); assert.ok(sk2.trackers.find(t => t.name === 'Role').desc.includes('Chosen: Striker'));
console.log('feat and sidekick choice tests passed');

// Classes audit: invocation prerequisites, Pact of the Tome and Lessons picks, Cunning Strike, Wild Shape.
{
  const lock = { species: 'Human', cls: 'Warlock', level: 5, sub: 'Fiend Patron', bg: 'Sage', base: B.suggestScores('Warlock'), kit: 0, picks: { 'Eldritch Invocations': [] }, cantrips: [], spells: [] };
  const inv = () => B.multiOf(lock).find(m => m.key === 'Eldritch Invocations').options.map(o => o.name);
  assert.ok(!inv().includes('Thirsting Blade'), 'needs Pact of the Blade'); lock.picks['Eldritch Invocations'] = ['Pact of the Blade']; assert.ok(inv().includes('Thirsting Blade'));
  lock.picks['Eldritch Invocations'] = ['Pact of the Tome', 'Lessons of the First Ones'];
  assert.deepEqual(B.multiOf(lock).map(m => m.key).slice(1, 4), ['Pact of the Tome: spells 1', 'Pact of the Tome: spells 2', 'Lessons of the First Ones']);
  lock.picks['Pact of the Tome: spells 1'] = ['Guidance']; lock.picks['Lessons of the First Ones'] = ['Alert'];
  const sh = B.derive(lock); assert.ok(sh.spells.some(x => x.name === 'Guidance')); assert.ok(sh.trackers.some(t => t.name === 'Feat: Alert'));
  const rog = { species: 'Human', cls: 'Rogue', level: 11, bg: 'Soldier', base: B.suggestScores('Rogue'), kit: 0, skillsClass: ['stealth', 'acrobatics', 'perception', 'insight'] };
  const cs = B.ridersFor(rog).find(r => r.name === 'Cunning Strike'); assert.equal(cs.multi, 2); assert.ok(cs.options.some(o => o.sneakCost === 1));
  assert.equal(T.cunning([{ label: 'Sneak Attack', dice: '6d6' }], [{ sneakCost: 1 }, { sneakCost: 1 }])[0].dice, '4d6');
  const dru = B.derive({ species: 'Human', cls: 'Druid', level: 4, bg: 'Sage', base: B.suggestScores('Druid'), kit: 0, picks: {}, cantrips: [], spells: [] });
  const wolf = Object.keys(globalThis.SRDEngine.MONSTERS).find(k => globalThis.SRDEngine.MONSTERS[k].name === 'Wolf');
  const f = B.wildShape(wolf, dru); assert.equal(f.stats.wis, dru.stats.wis); assert.equal(f.hp, dru.hp); assert.equal(+f.tempHp, 4); assert.ok(f.weapons.some(w => w.name === 'Bite'));
  assert.equal(B.wildShapeCR(4), 0.5); assert.equal(B.wildShapeCR(9, { crThird: true }), 3);
}
console.log('class audit tests passed');

// Species, backgrounds and feats audit: species spells with free casts, feat picks, feat uses, ASI at 19.
{
  const el = { species: 'Elf', cls: 'Fighter', level: 5, bg: 'Soldier', base: B.suggestScores('Fighter'), kit: 0, picks: { 'Elven Lineage': 'High Elf' }, cantrips: [], spells: [] };
  const sp = B.derive(el).spells; assert.ok(sp.find(x => x.name === 'Misty Step').free, 'species spell gets a free cast'); assert.ok(!sp.find(x => x.name === 'Prestidigitation').free);
  assert.deepEqual(B.multiOf({ ...el, bg: 'Acolyte' }).filter(m => /Magic Initiate: spells/.test(m.key)).map(m => m.count), [2, 1]);
  assert.equal(B.multiOf({ ...el, feats: ['Skilled'] }).find(m => m.key === 'Skilled: skills').count, 3);
  assert.equal(B.asiCount('Fighter', 19), 7);
  assert.equal(B.derive({ ...el, species: 'Dragonborn', picks: { 'Draconic Ancestry': 'Red' } }).trackers.find(t => t.name === 'Breath Weapon').max, 3);
}
console.log('species and feat audit tests passed');

// Monsters and sidekicks audit: conditional damage as a rider, stat block defenses on the sheet, and what a sidekick class asks.
{
  const M = globalThis.SRDEngine.MONSTERS, key = n => Object.keys(M).find(k => M[k].name === n);
  const gw = B.sidekick(key('Goblin Warrior'), { any: true, cls: 'Companion', level: 1 });
  assert.equal(gw.weapons[0].dmgDice, '1d6'); assert.equal(gw.sidekick.riders[0].weapon, 'Scimitar'); assert.equal(gw.sidekick.riders[0].options[0].dice, '1d4');
  assert.equal(T.ridersFor(gw.sidekick.riders, gw.weapons[1]).length, 1, 'the Shortbow rider only'); assert.equal(T.ridersFor(gw.sidekick.riders, gw.weapons[1])[0].weapon, 'Shortbow');
  const sk = B.sidekick(key('Skeleton'), { any: true, cls: 'Companion', level: 1 });
  assert.deepEqual([sk.immune, sk.vuln, sk.condImmune], [['poison'], ['bludgeoning'], ['exhaustion', 'poisoned']]);
  globalThis.SRDEngine.content.register({ id: 'test3', name: 'Test 3', version: 1, classes: { 'Helper Two': { sidekick: true, hitDie: 8, saves: [], asi: [4, 8], skillChoices: { count: 2, options: ['stealth', 'insight'] },
    features: [{ name: 'Expertise', level: 3, expertise: { 3: 2, 15: 4 }, text: 'Two skills.' }, { name: 'Sharp', level: 6, text: 'Pick.', choices: [{ name: 'Wisdom', fx: [{ type: 'saveProf', target: ['wis'] }] }] }] } } });
  const a0 = B.sidekickAsks('Helper Two', 0, 5); assert.deepEqual([a0.asi, a0.skills, a0.expertise, a0.choices.length], [1, 2, 2, 0]);
  const a6 = B.sidekickAsks('Helper Two', 5, 6); assert.deepEqual([a6.asi, a6.skills, a6.expertise, a6.choices.map(f => f.name)], [0, 0, 0, ['Sharp']]);
  const hp = B.sidekick(key('Guard'), { cls: 'Helper Two', level: 5, asi: { dex: 2 }, skills: ['stealth'], expertise: ['stealth'] });
  assert.equal(hp.stats.dex, M[key('Guard')].abilities.dex + 2); assert.ok(hp.skills.stealth && hp.expertise.stealth);
  B.sidekickLevel(hp, 6, { picks: { Sharp: 'Wisdom' } }); assert.equal(hp.level, '6'); assert.ok(F.derive(hp).saveProf.includes('wis'));
}
console.log('monster and sidekick audit tests passed');

// Spells and items audit: spell effects in the profile, the spell attack bonus of an item, and SRD spell fields.
{
  const S = globalThis.SRDEngine.SPELLS, sp = n => Object.values(S).find(x => x.name === n);
  const wz = B.derive({ species: 'Human', cls: 'Wizard', level: 5, bg: 'Sage', base: B.suggestScores('Wizard'), kit: 0, cantrips: [], spells: [] }), ac0 = F.derive(wz).ac;
  wz.spellFx = ['Bless', 'Mage Armor', 'Heroism', 'Blur'].map(n => ({ name: n, mods: sp(n).effect.mods }));
  const p = F.derive(wz);
  assert.equal(p.ac, 13 + p.mods.dex); assert.ok(p.ac > ac0); assert.deepEqual(p.d20Dice('save').map(x => x.dice), ['1d4']); assert.ok(p.condImmune.includes('frightened'));
  assert.equal(p.attackers[0].mode, 'dis');
  wz.spellFx = [{ name: 'Barkskin', mods: sp('Barkskin').effect.mods }]; assert.equal(F.derive(wz).ac, 17);
  wz.spellFx = []; globalThis.SRDEngine.ITEMS['test-rod'] = { id: 'test-rod', name: 'Test Rod +2', type: 'rod', attune: true, text: 'You gain a bonus to spell attack rolls and to the saving throw DCs of your spells.', fx: [{ type: 'spellDC', value: 2 }] };
  wz.inventory.push({ id: 9, name: 'Test Rod +2', qty: 1, attuned: true }); const q = F.derive(wz); assert.equal(q.spellAtk, 2); assert.equal(q.spellDC, 2);
  assert.equal(sp('Hold Person').condition, 'paralyzed'); assert.equal(sp('Banishment').condition, 'incapacitated'); assert.equal(sp('Chain Lightning').upcastTargets, 1);
}
console.log('spell and item audit tests passed');

// ---- Monsters and companions fixes: a companion's own PB, Goat, Wild Shape (beast PB, Circle Forms, formCast, class features), sidekick class riders ----
{
  const M = globalThis.SRDEngine.MONSTERS, key = n => Object.keys(M).find(k => M[k].name === n);
  const ab = B.sidekick('aboleth', { any: true, cls: 'Companion', level: 1 }), ten = ab.weapons.find(w => w.name === 'Tentacle');
  assert.equal(T.attackBonus(ab, ten), M.aboleth.actions.find(a => a.name === 'Tentacle').toHit); assert.equal(+ab.hp, M.aboleth.hp);
  assert.equal(B.sidekick('goat', { any: true, cls: 'Companion', level: 1 }).weapons[0].dmgDice, '1');
  globalThis.SRDEngine.content.register({ id: 'test-moon', name: 'Test Moon', version: 1, subclasses: { 'Test Circle': { cls: 'Druid', features: [{ name: 'Circle Forms', wildShape: { crThird: true, tempHp: 3, acBase: 13 }, level: 3, text: 'Forms.' },
    { name: 'Test Circle Spells', level: 3, formCast: true, spells: { 3: ['Cure Wounds'] }, text: 'Castable in a form.' },
    { name: 'Form Saves', level: 6, text: 'WIS to CON saves in a form.', fx: [{ type: 'save', target: 'con', value: 'wisRaw', whenOn: 'Wild Shape' }] }] } } });
  const dru = B.derive({ species: 'Human', cls: 'Druid', sub: 'Test Circle', level: 9, bg: 'Sage', base: B.suggestScores('Druid'), kit: 0, picks: {}, cantrips: [], spells: ['Moonbeam'] });
  const bb = key('Brown Bear'), f = B.wildShape(bb, dru), pf = F.derive(f);
  assert.equal(T.attackBonus(f, f.weapons.find(w => w.name === 'Bite')), M[bb].actions.find(a => a.name === 'Bite').toHit, "the beast's own PB");
  assert.equal(+f.tempHp, 27); assert.equal(+f.ac, Math.max(M[bb].ac, 13 + pf.mods.wis)); assert.ok(pf.has('Circle Forms'));
  assert.deepEqual(f.spells.map(x => x.name), ['Cure Wounds']); assert.equal(f.spellAbility, 'wis');
  assert.equal(pf.saveExtra('con'), pf.mods.wis, 'whenOn Wild Shape counts in a form'); assert.equal(F.derive(dru).saveExtra('con'), 0, 'and not out of it');
  globalThis.SRDEngine.content.register({ id: 'test-sk', name: 'Test SK', version: 1, classes: { 'Test Expert': { sidekick: true, hitDie: 8, saves: [], caster: { type: 'full', ability: 'int' },
    features: [{ name: 'Coordinated', level: 1, rider: { dice: '2d6', type: 'weapon', once: 'turn' }, text: 'Extra damage.' },
      { name: 'Empowered', level: 1, text: 'Evocation with a slot.', fx: [{ type: 'dmgBonus', target: 'spell', school: 'Evocation', value: 3, slotOnly: true }] }] } } });
  const sk = B.sidekick(key('Guard'), { cls: 'Test Expert', level: 2 });
  assert.ok(sk.sidekick.riders.some(r => r.name === 'Coordinated' && r.options[0].dice === '2d6'));
  const ps = F.derive(sk); assert.ok(ps.of('dmgBonus').some(x => x.slotOnly));
  const S = globalThis.SRDEngine.SPELLS, sp = n => Object.values(S).find(x => x.name === n);
  assert.equal(F.spellDamageBonusFor(ps, { level: 3, spell: sp('Fireball') }), 3); assert.equal(F.spellDamageBonusFor(ps, { level: 1, spell: sp('Inflict Wounds') }), 0);
}
console.log('monster and companion fix tests passed');

// Interaction fixes: a feature's option taken from another pick (choiceFrom), option-level grants, free casts, spell abilities.
{
  const C = globalThis.SRDEngine.content, E = globalThis.SRDEngine, ab = o => ({ name: o, text: o + '.' });
  const reg = C.register({ id: 'tix', name: 'Interaction test', version: 1,
    classes: { Thaumaturge: { hitDie: 6, saves: ['int', 'wis'], caster: { type: 'full', ability: 'int' }, spellSchools: { count: { 1: 2, 3: 3, 5: 4, 9: 5 }, also: ['Elementalism', 'Prestidigitation', 'Thaumaturgy'] }, skillChoices: { count: 2, options: ['arcana', 'history', 'insight'] }, features: [
      { name: 'Spellcasting', level: 1, text: 'Schools.' },
      { name: 'Thread', level: 1, text: 'Primary.', distinct: 'Thread', choiceFrom: { key: 'Spell schools', index: 0 }, choices: [
        Object.assign(ab('Enchantment'), { skillChoice: { count: 1, options: ['deception', 'persuasion'] } }), Object.assign(ab('Evocation'), { spellPick: [{ count: 1, level: 0, schools: ['Evocation'] }] }),
        Object.assign(ab('Necromancy'), { fx: [{ type: 'sense', value: 'Deathsense 30ft' }], spells: { 1: ['False Life'] } }), ab('Abjuration')] },
      { name: 'Thread (Secondary)', level: 1, text: 'Second.', distinct: 'Thread', choiceFrom: { key: 'Spell schools', index: 1 }, choices: [ab('Enchantment'), ab('Necromancy'), ab('Abjuration')] },
      { name: 'Mastery', level: 1, text: 'One.', pick: { key: 'Mastery Spell', count: 1 }, options: [{ name: 'Big Boom', school: 'Evocation', text: 'x' }, { name: 'Big Charm', school: 'Enchantment', text: 'x' }] },
      { name: 'Surge', level: 1, uses: 1, recharge: 'long', spellsCard: true, text: 'Free.', spellPick: [{ count: { 1: 1, 3: 2 }, names: ['Fireball', 'Fly'] }] },
      { name: 'Pool', level: 1, text: 'Two free casts.', spells: { 1: ['Shield'] }, spellsFree: { uses: 2, recharge: 'long' } },
      { name: 'Shared', level: 1, text: 'One among them.', spells: { 1: ['Sleep', 'Bless'] }, spellsShare: 'Shared cast', spellCost: { Bless: 2 } },
      { name: 'Later Slots', level: 1, text: 'With slots.', spells: { 1: ['Cone of Cold', 'Mage Armor'] }, spellsNeedSlot: true },
      { name: 'Gifts', level: 1, text: 'Gear.', skills: ['stealth'], skillOrExpertise: ['arcana'], items: [[1, "Poisoner's Kit"]], weapon: { name: 'Mind Blade', dmgDice: '1d6', dmgType: 'Psychic', ability: 'finesse' }, unarmed: { dice: '1d4', type: 'Slashing' } },
      { name: 'Lore', level: 1, text: 'Two of these, Expertise in them.', skillChoice: { count: 1, options: ['history', 'nature'] }, expertise: 1, expertiseFrom: 'self' },
      { name: 'Or Else', level: 1, text: 'Arcana, or another.', skillChoice: { count: 1, options: ['arcana'], orElse: ['religion', 'medicine'] } },
      { name: 'Choose Ability', level: 1, text: 'INT, WIS or CHA.', spells: { 1: ['Guidance'] }, spellAbility: 'choose' },
      { name: 'Ritualist', level: 1, text: 'PB rituals.', spellPick: [{ count: 'pb', level: 1, ritual: true }] },
      { name: 'Spell Rider', level: 1, text: 'On a spell hit.', rider: { dice: '1d6', type: 'necrotic', spell: true } },
      { name: 'Peak', level: 5, text: 'INT +4.', fx: [{ type: 'abil', target: 'int', value: 4, max: 22 }] }] } },
    subclasses: { 'Surge Plus': { cls: 'Thaumaturge', features: [{ name: 'More Surge', level: 3, text: 'Surge can also cast Haste.', addSpellPick: { to: 'Surge', names: ['Haste'] } }] } },
    species: { Mimic: { speed: 30, senses: 'Darkvision 60ft', traits: [{ name: 'Trait (1st)', text: 'Pick.', distinct: 'Trait', choices: [Object.assign(ab('Snooze'), { spells: { 1: ['Sleep'] }, uses: 1, recharge: 'short', spellAbility: 'choose' }), ab('Tough Hide'), ab('Sneaky')] }] } },
    feats: { 'More Traits': { cat: 'general', level: 4, text: 'Two more.', extraTraits: { from: 'Trait', count: 2 } }, 'Snooze Master': { cat: 'general', level: 4, text: 'Needs Snooze.', prereq: { choice: 'Snooze' } },
      'Connoisseur': { cat: 'general', text: 'From your Magic Initiate list.', spellPick: [{ count: 1, level: 1, lists: '$pick:Magic Initiate' }] },
      'Casting Feat': { cat: 'origin', text: 'A spell, own cast.', uses: 3, recharge: 'long', spells: { 1: ['Sleep', 'Bless'] } } } });
  assert.deepEqual(reg.problems.filter(x => x.level === 'error'), []);
  const th = { species: 'Mimic', cls: 'Thaumaturge', level: 1, bg: 'Soldier', base: B.suggestScores('Thaumaturge'), kit: 0, cantrips: [], spells: [], feats: [],
    picks: { 'Spell schools': ['Necromancy', 'Enchantment'], 'Trait (1st)': 'Snooze', 'Lore: skills': ['history'], 'Lore: expertise': ['history'] } };
  assert.equal(B.suggestScores('Thaumaturge').int, 15, 'a pack class: its casting ability first');
  const ch = B.choicesOf(th), thr = ch.find(c => c.name === 'Thread');
  assert.ok(thr.fixed && thr.options[0].name === 'Necromancy' && ch.find(c => c.name === 'Thread (Secondary)').options[0].name === 'Enchantment', 'Thread follows the schools in tap order');
  const mo = B.multiOf(th); assert.ok(mo.find(m => m.key === 'Spell schools').ordered);
  assert.ok(!mo.some(m => m.key === 'Mastery Spell'), 'no option of the primary school (Necromancy)');
  assert.deepEqual(B.multiOf({ ...th, picks: { ...th.picks, 'Spell schools': ['Enchantment'] } }).find(m => m.key === 'Mastery Spell').options.map(o => o.name), ['Big Charm']);
  assert.equal(B.multiOf({ ...th, picks: { ...th.picks, 'Spell schools': ['Enchantment'] } }).find(m => m.key === 'Thread: skills').count, 1, "the option's skillChoice is asked");
  assert.equal(mo.find(m => m.key === 'Ritualist: spells').count, 2, "count 'pb'"); assert.equal(mo.find(m => m.key === 'Surge: spells').count, 1);
  assert.deepEqual(mo.find(m => m.key === 'Lore: expertise').options.map(o => o.name), ['history'], 'Expertise only in what this feature gave');
  assert.deepEqual(mo.find(m => m.key === 'Or Else: skills').options.map(o => o.name).sort(), ['medicine', 'religion'], 'Arcana is known: another skill');
  assert.ok(mo.some(m => m.key === 'Choose Ability: ability') && mo.some(m => m.key === 'Trait (1st): ability'));
  const L3 = { ...th, level: 5, sub: 'Surge Plus', picks: { ...th.picks, 'Surge: spells': ['Haste'], 'Choose Ability: ability': ['wis'], 'Trait (1st): ability': ['cha'] } };
  assert.ok(B.multiOf(L3).find(m => m.key === 'Surge: spells').options.some(o => o.name === 'Haste'), 'addSpellPick');
  const c = B.derive(L3), row = n => c.spells.find(x => x.name === n);
  assert.equal(c.senses, 'Darkvision 60ft', "an option's sense doesn't replace the species' (the engine adds it)"); assert.ok(F.derive(c).senses.includes('Deathsense 30ft'));
  assert.ok(row('False Life'), "the option's spells"); assert.equal(c.choices.Thread, 'Necromancy');
  assert.equal(row('Haste').free.res, 'Surge'); assert.equal(row('Shield').free.res, 'Pool'); assert.equal(c.trackers.find(t => t.name === 'Pool').max, 2);
  assert.equal(row('Bless').free.res, 'Shared cast'); assert.equal(row('Bless').free.cost, 2); assert.equal(c.trackers.find(t => t.name === 'Shared cast').max, 1);
  assert.equal(row('Sleep').free.res, 'Trait (1st): Snooze', 'the species option counts its own casts'); assert.equal(row('Sleep').ability, 'cha'); assert.equal(row('Guidance').ability, 'wis');
  assert.ok(row('Mage Armor') && !row('Mage Armor').free && !row('Cone of Cold'), 'spellsNeedSlot: only up to your slots');
  assert.equal(c.stats.int, 19, 'abil fx'); assert.ok(c.skills.stealth && c.skills.arcana && !c.expertise.arcana && c.expertise.history);
  assert.ok(B.derive({ ...L3, bg: 'Sage', skillsClass: ['arcana', 'insight'] }).expertise.arcana, 'skillOrExpertise: Expertise when proficient');
  assert.ok(c.inventory.some(i => i.name === "Poisoner's Kit")); assert.equal(c.weapons.find(w => w.name === 'Mind Blade').dmgType, 'Psychic');
  assert.deepEqual(['dmgDice', 'dmgType'].map(k => c.weapons.find(w => w.name === 'Unarmed Strike')[k]), ['1d4', 'Slashing']);
  // a feat's casts: its own once per Long Rest, not its unrelated uses; a feat that adds species trait picks; a choice prerequisite
  const fe = B.derive({ ...L3, bgFeat: 'Casting Feat', feats: ['More Traits'] });
  assert.equal(fe.spells.find(x => x.name === 'Bless').free.res, 'Shared cast'); assert.ok(B.grantedSpells({ ...th, species: 'Human', cls: 'Fighter', bgFeat: 'Casting Feat' }).Sleep.res === '');
  assert.deepEqual(B.choicesOf({ ...th, feats: ['More Traits'], level: 4 }).filter(x => /^Trait/.test(x.name)).map(x => x.name), ['Trait (1st)', 'Trait (2nd)', 'Trait (3rd)']);
  assert.ok(B.featAllowed(th, 'Snooze Master') && !B.featAllowed({ ...th, picks: {} }, 'Snooze Master'));
  assert.ok(B.multiOf({ ...th, bg: 'Sage', feats: ['Connoisseur'] }).find(m => m.key === 'Connoisseur: spells').options.every(o => E.findSpell(o.name).classes.includes('Wizard')), "lists '$pick:Magic Initiate'");
  assert.equal(B.ridersFor(th).find(r => r.name === 'Spell Rider').appliesTo, 'spell');
  assert.deepEqual(B.alwaysPrepared({ ...L3, cls: 'Wizard', sub: '' }).filter(n => n === 'Haste'), [], 'a pick of a feature you no longer have is dropped');
}
// SRD: Life Domain 2024 table, Fighting Style per class, a style's cantrips, Fighting Initiate, Eldritch Adept, Mystic Arcanum, Magical Secrets, extra cantrip, Primal Champion.
{
  const base = { species: 'Human', bg: 'Soldier', kit: 0, cantrips: [], spells: [] }, mk2 = (cls, level, picks, more) => Object.assign({ cls, level, base: B.suggestScores(cls), picks: picks || {} }, base, more);
  assert.ok(B.alwaysPrepared(mk2('Cleric', 9, {}, { sub: 'Life Domain' })).includes('Aura of Life'));
  assert.ok(B.choicesOf(mk2('Paladin', 2)).find(x => x.name === 'Fighting Style').options.some(o => o.name === 'Blessed Warrior'));
  assert.ok(!B.choicesOf(mk2('Fighter', 1)).find(x => x.name === 'Fighting Style').options.some(o => o.name === 'Blessed Warrior'));
  assert.ok(!B.choicesOf(mk2('Fighter', 7, { 'Fighting Style': 'Defense' }, { sub: 'Champion' })).find(x => x.name === 'Additional Fighting Style').options.some(o => o.name === 'Defense'));
  const pal = B.derive(mk2('Paladin', 2, { 'Fighting Style': 'Blessed Warrior', 'Fighting Style: spells': ['Guidance', 'Sacred Flame'] }));
  assert.equal(pal.spells.find(x => x.name === 'Guidance').ability, 'cha'); assert.equal(pal.spells.find(x => x.name === 'Divine Smite').free.res, "Paladin's Smite");
  assert.ok(!B.derive(mk2('Wizard', 1, { 'Fighting Style': 'Archery' })).choices['Fighting Style'], 'a stale pick is not on the sheet');
  F.FEATS['Test Initiate'] = { cat: 'general', text: 'A style.', style: true }; F.FEATS['Test Adept'] = { cat: 'general', text: 'An invocation.', invocations: 1 };
  const wz = B.derive(mk2('Wizard', 4, { 'Test Initiate': 'Defense', 'Test Adept: invocations': ['Armor of Shadows'] }, { feats: ['Test Initiate', 'Test Adept'] }));
  assert.ok(F.derive(wz).has('Defense') && F.derive(wz).has('Armor of Shadows')); assert.ok(wz.spells.find(x => x.name === 'Mage Armor').atWill);
  assert.ok(!B.multiOf(mk2('Wizard', 4, {}, { feats: ['Test Adept'] })).find(m => m.key === 'Test Adept: invocations').options.some(o => F.INVOCATIONS[o.name].needs || F.INVOCATIONS[o.name].min > 1));
  const wl = B.derive(mk2('Warlock', 11, { 'Mystic Arcanum: spells': ['Eyebite'] }));
  assert.ok(wl.spells.find(x => x.name === 'Eyebite').free && !wl.spells.find(x => x.name === 'Eyebite').free.res);
  assert.ok(B.spellList('Bard', '', 5, null, 10).some(x => x.name === 'Fireball') && !B.spellList('Bard', '', 5, null, 9).some(x => x.name === 'Fireball'));
  assert.equal(B.cantripCount('Cleric', 1, '', { 'Divine Order': 'Thaumaturge' }), 4);
  // Magical Discoveries asks its two spells (Cleric, Druid or Wizard, up to your slots) and they are always prepared, cast with slots
  { const md = B.multiOf(mk2('Bard', 6, {}, { sub: 'College of Lore' })).find(m => m.key === 'Magical Discoveries: spells');
    assert.equal(md.count, 2); assert.ok(md.options.some(o => o.name === 'Fireball') && !md.options.some(o => o.name === 'Wall of Fire'));
    const lore = B.derive(mk2('Bard', 6, { 'Magical Discoveries: spells': ['Fireball'] }, { sub: 'College of Lore' }));
    assert.ok(lore.spells.find(x => x.name === 'Fireball') && !lore.spells.find(x => x.name === 'Fireball').free); }
  assert.deepEqual([B.derive(mk2('Barbarian', 20, {}, { asi: { str: 3, con: 3 } })).stats.str], [22], 'Primal Champion: +4 to 22 (base 15 + 3)');
  const ea = B.derive(mk2('Wizard', 8, { 'Elemental Adept': 'Fire', 'Elemental Adept #2': 'Cold' }, { feats: ['Elemental Adept', 'Elemental Adept'] }));
  if (F.FEATS['Elemental Adept']) assert.deepEqual(F.derive(ea).list.filter(e => e.name === 'Elemental Adept').map(e => e.choice && e.choice.name), ['Fire', 'Cold']);
}
console.log('interaction fix tests passed');

// a pack's spellClasses section puts spells already loaded on its classes' lists (one file per source, no separate patch)
{
  const r = globalThis.SRDEngine.content.register({ id: 'test-lists', name: 'Test lists', version: 1, spellClasses: { 'fire-bolt': ['Test Caster'], 'no-such-spell': ['Test Caster'] } });
  assert.ok(globalThis.SRDEngine.SPELLS['fire-bolt'].classes.includes('Test Caster') && globalThis.SRDEngine.SPELLS['fire-bolt'].classes.includes('Wizard'), 'spellClasses adds, keeps the old lists');
  assert.deepEqual(r.problems.map(p => p.level), ['warning'], 'a spell that is not loaded is only a warning');
  console.log('spell list section tests passed');
}

// What a pack says for itself instead of the site knowing it by name: a one-third caster's spell list, a feat's Unarmed Strike die,
// training and improvised-weapon proficiency, a class's "spells of your chosen schools" (spellSchools, above).
{
  const C = globalThis.SRDEngine.content, F = globalThis.SRDEngine.features;
  const res = C.register({ id: 'own-rules', name: 'Own Rules', version: 1,
    feats: { 'Bar Fighter': { cat: 'origin', text: 'Test feat.', unarmed: { dice: '1d4' }, training: 'light shield', fx: [{ type: 'improvisedProf' }] } },
    backgrounds: { 'Bouncer': { abilities: ['str', 'dex', 'con'], skills: ['athletics', 'intimidation'], feat: 'Bar Fighter', tool: 'Dice Set' } },
    subclasses: { 'Test Knight': { cls: 'Fighter', caster: { type: 'third', ability: 'int', list: 'Wizard' }, desc: 'A test.', features: [{ name: 'Spellcasting', level: 3, text: 'Casts.' }] } } });
  assert.deepEqual(res.problems.filter(x => x.level === 'error'), []);
  const names = B.spellList('Fighter', 'Test Knight', 1).map(s => s.name);
  assert.ok(names.includes('Shield') && !names.includes('Cure Wounds'), 'the list its caster names');
  assert.equal(B.derive({ species: 'Human', cls: 'Fighter', level: 3, sub: 'Test Knight', bg: 'Soldier', base: B.suggestScores('Fighter'), kit: 0, picks: { 'Fighting Style': 'Defense' } }).spellSlots[1].max, 2);
  assert.equal(F.SUBCLASSES['Test Knight'].desc, 'A test.');
  const w = B.derive({ species: 'Human', cls: 'Wizard', level: 1, bg: 'Bouncer', base: B.suggestScores('Wizard'), kit: 0, picks: {} }), p = F.derive(w);
  assert.ok(w.weapons.some(x => x.name === 'Unarmed Strike' && x.dmgDice === '1d4'), 'the feat\'s Unarmed Strike die');
  assert.ok(p.training.light && p.training.shield && p.of('improvisedProf').length === 1);
  C.unregister('own-rules');
  console.log('pack-owned rules tests passed');
}

// A pack's Ranger subclass with a rider: the Ranger's old Hunter's Mark preset is gone (casting the spell adds its rider), and the build must not trip on it.
{
  const C = globalThis.SRDEngine.content;
  C.register({ id: 'ranger-rider', name: 'Ranger rider', version: 1, subclasses: { 'Frost Stalker': { cls: 'Ranger', text: 'Test.', features: [{ name: 'Frost Strike', level: 3, text: 'Once per turn a hit deals 1d4 extra Cold damage.', rider: { dice: '1d4', type: 'cold', once: 'turn' } }] } } });
  const rs = B.ridersFor({ species: 'Human', cls: 'Ranger', level: 3, sub: 'Frost Stalker', bg: 'Soldier', base: B.suggestScores('Ranger'), picks: {}, kit: 0 });
  assert.deepEqual(rs.map(r => r.name), ['Frost Strike']); assert.equal(rs[0].limit, 'turn');
  C.unregister('ranger-rider');
  console.log('ranger rider test passed');
}
// A pack monster can't take the name of a loaded monster under another key; loading the same pack again is not its own twin.
{ const C = globalThis.SRDEngine.content, m = name => ({ name, cr: '0', ac: 10, hp: 1, abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, actions: [{ name: 'Hit', text: 'x' }] });
  const twins = () => C.register({ id: 'test-twin', name: 'Test twin', version: 1, monsters: { 'Ogre Two': m('Ogre'), 'Own Beast': m('Own Beast') } }).problems.filter(x => x.level === 'error').map(x => `${x.entry}: ${x.message}`);
  assert.deepEqual(twins().map(x => x.slice(0, 38)), ['Ogre Two: monster: the monster "ogre" ']); assert.equal(twins().length, 1, 'registered again');
  C.unregister('test-twin');
}

// The species picker's card: facts, and the traits split one by one (SRD text and pack traits).
{
  const d = B.speciesInfo('Dragonborn');
  assert.deepEqual(d.facts, ['Medium', 'Speed 30ft', 'Darkvision 60ft']);
  assert.deepEqual(d.traits.map(t => t.name), ['Draconic Ancestry', 'Breath Weapon', '', 'Draconic Flight']);
  assert.deepEqual(B.speciesInfo('Elf').traits.map(t => t.name), ['Elven Lineage', 'Fey Ancestry', 'Keen Senses', 'Trance']);
  assert.ok(Object.keys(SPECIES).every(n => B.speciesInfo(n).traits.every(t => t.text)), 'every trait keeps its text');
  console.log('species card tests passed');
}

// Multiclassing: b.more holds the classes after the first; each class's features go by its own level.
{
  const fw = mk('Fighter', 5, { sub: 'Champion', more: [{ cls: 'Wizard', sub: '', level: 2, cantrips: ['Fire Bolt'], spells: ['Shield'] }] }), s = B.derive(fw), names = s.trackers.map(t => t.name);
  assert.deepEqual(s.classes, [{ className: 'Fighter', level: 3, subClass: 'Champion' }, { className: 'Wizard', level: 2, subClass: '' }]);
  assert.ok(names.includes('Action Surge') && names.includes('Improved Critical') && names.includes('Arcane Recovery')); assert.ok(!names.includes('Extra Attack'), 'Fighter 3 has no Extra Attack');
  const con = T.mod(s.stats.con); assert.equal(+s.maxHp, 10 + con + 2 * (6 + con) + 2 * (4 + con) + 5, 'd10 first level, then each class\'s average (Dwarf +1 a level)');
  assert.deepEqual([s.spellSlots[1].max, s.spellSlots[2].max], [3, 0]); assert.equal(s.spellAbility, 'int'); assert.ok(s.saves.str && !s.saves.int, 'saves of the first class only');
  assert.ok(s.spells.some(x => x.name === 'Shield')); assert.equal(F.derive(s).classLevel('Wizard'), 2);
  assert.equal(B.asiTotal(fw), 0); assert.equal(B.asiTotal({ ...fw, level: 6 }), 1, 'Fighter 4 / Wizard 2');
  assert.ok(!B.derive(mk('Fighter', 5)).classes, 'one class: no classes list');
  // two casters: the Multiclass Spellcaster table, and each class's spells with its own ability
  const cw = B.derive(mk('Cleric', 5, { sub: 'Life Domain', spells: ['Bless'], more: [{ cls: 'Wizard', level: 2, cantrips: [], spells: ['Magic Missile'] }] }));
  assert.deepEqual([1, 2, 3].map(n => cw.spellSlots[n].max), [4, 3, 2]); assert.equal(cw.spellAbility, 'wis'); assert.equal(cw.spells.find(x => x.name === 'Magic Missile').ability, 'int'); assert.ok(!cw.spells.find(x => x.name === 'Bless').ability);
  const ws = B.derive(mk('Warlock', 5, { more: [{ cls: 'Sorcerer', level: 3 }] }));
  assert.deepEqual([ws.spellSlots[1].max, ws.spellSlots[2].max], [6, 2], 'Pact Magic slots join the others'); assert.ok(!ws.pactMagic);
  // a second class's Fighting Style and Expertise are asked apart; Bard, Ranger and Rogue give one skill
  const pf = mk('Paladin', 3, { picks: { 'Fighting Style': 'Defense', 'Fighting Style (Fighter)': 'Archery' }, more: [{ cls: 'Fighter', level: 1 }] });
  assert.deepEqual(B.choicesOf(pf).map(x => x.name).filter(n => /Style/.test(n)), ['Fighting Style', 'Fighting Style (Fighter)']); assert.ok(B.derive(pf).feats.some(f => f.name === 'Archery'));
  assert.ok(!B.choicesOf(pf).find(x => x.name === 'Fighting Style (Fighter)').options.some(o => o.name === 'Defense'), 'a style is taken once');
  const rb = mk('Rogue', 3, { more: [{ cls: 'Bard', level: 2 }], picks: { 'Bard multiclass: skills': ['arcana'] } }), keys = B.multiOf(rb).map(m => m.key);
  assert.ok(keys.includes('Bard multiclass: skills') && keys.includes('Expertise: expertise') && keys.includes('Expertise (Bard): expertise')); assert.ok(B.derive(rb).skills.arcana);
  assert.equal(B.derive(rb).trackers.find(t => t.name === 'Bardic Inspiration').max, Math.max(1, T.mod(B.finalScores(rb).cha)));
  assert.deepEqual(B.ridersFor(mk('Fighter', 3, { more: [{ cls: 'Rogue', level: 1 }] })).map(r => r.name).filter(n => n === 'Sneak Attack'), ['Sneak Attack']);
  // 13 in the primary ability of the classes you have and of the new one
  const st = (o, cls) => B.multiclassProblem(mk('Fighter', 3, { base: Object.assign({ str: 15, dex: 10, con: 13, int: 10, wis: 10, cha: 10 }, o) }), cls);
  assert.equal(st({ int: 13 }, 'Wizard'), ''); assert.equal(st({}, 'Wizard'), 'Needs INT 13'); assert.equal(st({ str: 10, dex: 13, wis: 12 }, 'Monk'), 'Needs WIS 13'); assert.equal(st({ str: 10, int: 15 }, 'Wizard'), 'Needs STR or DEX 13');
  console.log('multiclass tests passed');
}
