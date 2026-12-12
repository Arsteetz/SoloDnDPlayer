// node tests/host.test.js : the engine's programmed effects running on a tracker sheet (tracker/host.js)
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path');
globalThis.window = globalThis;
for (const f of ['js/data.js', 'engine/monsters.js', 'engine/spells.js', 'engine/rules.js', 'engine/features.js', 'tracker/logic.js', 'tracker/build.js', 'tracker/host.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const B = globalThis.Build, F = globalThis.SRDEngine.features, H = globalThis.TrackerHost;
const make = (o) => B.derive(Object.assign({ bg: 'Soldier', base: B.suggestScores(o.cls), kit: 0, name: 'T' }, o));

// Spell damage bonuses keep to their spells: Agonizing Blast to Eldritch Blast, Potent Spellcasting to Cleric cantrips, Empowered Evocation to Evocation.
{
  const S = globalThis.SRDEngine.findSpell, bonus = (s, sp) => F.spellDamageBonusFor(F.derive(s), { spell: S(sp), level: S(sp).level });
  const wl = make({ species: 'Human', cls: 'Warlock', level: 5, sub: 'Fiend Patron', picks: { 'Eldritch Invocations': ['Agonizing Blast', 'Pact of the Tome'] } });
  assert.ok(bonus(wl, 'Eldritch Blast') > 0); assert.equal(bonus(wl, 'Fire Bolt'), 0, 'a Magic Initiate cantrip gets no CHA');
  const cl = make({ species: 'Human', cls: 'Cleric', level: 7, sub: 'Life Domain', picks: { 'Blessed Strikes': 'Potent Spellcasting' } });
  assert.ok(bonus(cl, 'Sacred Flame') > 0); assert.equal(bonus(cl, 'Fire Bolt'), 0);
  const wz = make({ species: 'Human', cls: 'Wizard', level: 10, sub: 'Evoker' });
  assert.ok(bonus(wz, 'Fireball') > 0); assert.equal(bonus(wz, 'Fire Bolt') > 0, true); assert.equal(bonus(wz, 'Chill Touch'), 0, 'Necromancy');
}

// Halfling Luck rerolls a natural 1 on a check.
const hal = make({ species: 'Halfling', cls: 'Rogue', level: 1, skillsClass: ['stealth', 'acrobatics', 'perception', 'insight'] });
let r = H.onD20(hal, F.derive(hal), { rollD20: () => ({ nat: 15, total: 15 }) }, 'check', { nat: 1, total: 4 }, { ability: 'dex' });
assert.equal(r.nat, 15); assert.ok(/Luck/.test(r.note));

// Indomitable rerolls a failed save and spends its use.
const ftr = make({ species: 'Human', cls: 'Fighter', level: 9, sub: 'Champion', picks: { 'Fighting Style': 'Defense' } });
r = H.onD20(ftr, F.derive(ftr), { rollD20: () => ({ nat: 18, total: 18 }) }, 'save', { nat: 2, total: 4 }, { ability: 'wis', dc: 15 });
assert.ok(r.total >= 15, r.note); assert.equal(ftr.trackers.find(t => t.name === 'Indomitable').used, 1);

// Uncanny Dodge halves a big hit from an attack, once a round.
const rog = make({ species: 'Human', cls: 'Rogue', level: 5, skillsClass: ['stealth', 'acrobatics', 'perception', 'insight'] });
rog.hp = rog.maxHp; const full = +rog.hp;
let d = H.takeDamage(rog, F.derive(rog), { round: 1 }, [{ amount: 20, type: 'slashing' }], { attack: true });
assert.equal(d.total, 10); assert.equal(+rog.hp, full - 10);
d = H.takeDamage(rog, F.derive(rog), { round: 1 }, [{ amount: 20, type: 'slashing' }], { attack: true });
assert.equal(d.total, 20, 'Reaction already used this round');

// Orc Relentless Endurance: 1 HP instead of 0.
const orc = make({ species: 'Orc', cls: 'Fighter', level: 1, picks: { 'Fighting Style': 'Defense' } });
d = H.takeDamage(orc, F.derive(orc), { round: 1 }, [{ amount: 99, type: 'slashing' }], {});
assert.equal(+orc.hp, 1);

// Weapon Mastery: Topple rolls the monster's CON save on a hit; Graze deals damage on a miss.
const foe = { id: 7, key: Object.keys(globalThis.SRDEngine.MONSTERS).find(k => globalThis.SRDEngine.MONSTERS[k].name === 'Ogre'), name: 'Ogre', hp: 68, maxHp: 68, ac: 11 };
const p = F.derive(Object.assign(ftr, { choices: Object.assign({}, ftr.choices, { 'Weapon Mastery': ['Greatsword', 'Maul'] }) }));
const maul = F.weaponProfile(p, { name: 'Maul', ability: 'str', dmgDice: '2d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' });
assert.equal(maul.mastery, 'Topple');
const env = { enemies: [foe], monsters: globalThis.SRDEngine.MONSTERS, round: 1, rollD20: b => ({ nat: 1, total: 1 + b }) };
H.onHit(ftr, p, env, { target: foe, wp: maul });
assert.ok(foe.conditions && foe.conditions.prone, 'Topple knocks it Prone on a failed save');
const axe = F.weaponProfile(p, { name: 'Greatsword', ability: 'str', dmgDice: '2d6', dmgType: 'Slashing', isProf: true, range: 'melee' });
assert.ok(H.onMiss(ftr, p, env, { target: foe, wp: axe }).some(x => /Graze/.test(x.text)));
// The hero's own resistances apply to damage taken (Dwarven Resilience: poison), and a sheet's own lists too (a sidekick's stat block).
const dw = make({ species: 'Dwarf', cls: 'Fighter', level: 1, picks: { 'Fighting Style': 'Defense' } }); dw.hp = dw.maxHp;
d = H.takeDamage(dw, F.derive(dw), { round: 1 }, [{ amount: 9, type: 'poison' }, { amount: 4, type: 'slashing' }], {}); assert.equal(d.total, 8); assert.ok(d.notes.some(n => /resists poison/.test(n)));
dw.vuln = ['fire']; d = H.takeDamage(dw, F.derive(dw), { round: 1 }, [{ amount: 3, type: 'fire' }], {}); assert.equal(d.total, 6);
console.log('host tests passed');
