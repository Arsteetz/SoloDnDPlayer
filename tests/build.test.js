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

// Sidekicks: CR 1/2 or lower, attacks keep the stat block's numbers.
assert.equal(B.sidekick('ogre', { cls: 'Warrior Sidekick', level: 1 }), null);
assert.ok(B.sidekickCreatures('Expert Sidekick').every(m => m.languages) && B.sidekickCreatures('Warrior Sidekick').some(m => m.key === 'wolf'));
const g = B.sidekick('guard', { cls: 'Warrior Sidekick', level: 3 });
assert.equal(g.maxHp, '23'); assert.equal(T.attackBonus(g, g.weapons[0]), 3); assert.equal(T.damageParts(g, g.weapons[0], [])[0].dice, '1d6+1'); assert.ok(g.skills.perception);
B.sidekickLevel(g, 4); assert.equal(g.maxHp, '29');
console.log('build tests passed');

// A content pack (engine/content.js) feeds the same tables the creator reads: a sidekick class brings features and slots.
vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'engine/content.js'), 'utf8'));
globalThis.SRDEngine.content.register({ id: 'test', name: 'Test pack', version: 1,
  feats: { 'Hardy': { cat: 'origin', text: 'More Hit Points.', fx: [{ type: 'hp', value: '2*level' }] } },
  backgrounds: { 'Tester': { abilities: ['str', 'dex', 'con'], skills: ['athletics', 'stealth'], feat: 'Hardy', tool: 'Dice' } },
  classes: { 'Helper': { sidekick: true, hitDie: 8, saves: [], caster: { type: 'half', ability: 'wis', slots: Array.from({ length: 20 }, (_, i) => [i < 2 ? 2 : 3]) }, skillChoices: { count: 1, options: ['insight'] },
    features: [{ name: 'Helping Hand', level: 1, uses: 2, recharge: 'short', text: 'Help as a Bonus Action.' }, { name: 'Later', level: 9, text: 'Not yet.' }] } } });
assert.deepEqual(B.sidekickClasses(), ['Helper']);
const h = B.sidekick('guard', { cls: 'Helper', level: 3 });
assert.equal(h.trackers.find(t => t.name === 'Helping Hand').max, 2); assert.ok(!h.trackers.some(t => t.name === 'Later')); assert.equal(h.spellSlots[1].max, 3); assert.equal(h.spellAbility, 'wis');
const hardy = B.derive({ ...fighter, bg: 'Tester', bgKit: 'A' });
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
  assert.equal(B.wildShapeCR(4), 0.5); assert.equal(B.wildShapeCR(9, true), 3);
}
console.log('class audit tests passed');

// Species, backgrounds and feats audit: species spells with free casts, feat picks, feat uses, ASI at 19.
{
  const el = { species: 'Elf', cls: 'Fighter', level: 5, bg: 'Soldier', base: B.suggestScores('Fighter'), kit: 0, picks: { 'Elven Lineage': 'High Elf' }, cantrips: [], spells: [] };
  const sp = B.derive(el).spells; assert.ok(sp.find(x => x.name === 'Misty Step').free, 'species spell gets a free cast'); assert.ok(!sp.find(x => x.name === 'Prestidigitation').free);
  assert.deepEqual(B.multiOf({ ...el, bg: 'Acolyte' }).filter(m => /Magic Initiate/.test(m.key)).map(m => m.count), [2, 1]);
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
  globalThis.SRDEngine.content.register({ id: 'test-moon', name: 'Test Moon', version: 1, subclasses: { 'Test Circle': { cls: 'Druid', features: [{ name: 'Circle Forms', level: 3, text: 'Forms.' },
    { name: 'Test Circle Spells', level: 3, formCast: true, spells: { 3: ['Cure Wounds'] }, text: 'Castable in a form.' }] } } });
  const dru = B.derive({ species: 'Human', cls: 'Druid', sub: 'Test Circle', level: 9, bg: 'Sage', base: B.suggestScores('Druid'), kit: 0, picks: {}, cantrips: [], spells: ['Moonbeam'] });
  const bb = key('Brown Bear'), f = B.wildShape(bb, dru), pf = F.derive(f);
  assert.equal(T.attackBonus(f, f.weapons.find(w => w.name === 'Bite')), M[bb].actions.find(a => a.name === 'Bite').toHit, "the beast's own PB");
  assert.equal(+f.tempHp, 27); assert.equal(+f.ac, Math.max(M[bb].ac, 13 + pf.mods.wis)); assert.ok(pf.has('Circle Forms'));
  assert.deepEqual(f.spells.map(x => x.name), ['Cure Wounds']); assert.equal(f.spellAbility, 'wis');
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
