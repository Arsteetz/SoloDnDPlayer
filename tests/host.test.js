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

// ---------- features and items fixer ----------
const E = globalThis.SRDEngine;
// Channel Divinity: a subclass's cdOption, cd and optionOf features are options of its button; a toggle option names its switch.
F.SUBCLASSES['Test Domain'] = { cls: 'Cleric', features: [
  { name: 'Test Weapon', level: 3, text: 'x', cdOption: { name: 'Test Weapon', use: { toggle: true } }, toggle: { fx: [] } },
  { name: 'Test Blessing', level: 6, act: 'free', cd: true, text: 'x', use: { note: 'y' } },
  { name: 'Test Wrath', level: 3, act: 'magic', optionOf: 'Channel Divinity', text: 'x', use: { save: { abil: 'str', dc: 'spell' } } },
  { name: 'Test Rage', level: 3, text: 'x', choices: [{ name: 'Eagle', act: 'bonus', use: { action: ['dash'] }, fx: [{ type: 'speed', value: 10 }, { type: 'init', value: 2 }, { type: 'sense', value: 'Tremorsense 10ft' }], training: 'heavy' }] },
  { name: 'Test Also', level: 3, alsoOn: 'Channel Divinity', text: 'x', addOption: { to: 'Channel Divinity', name: 'Added', use: { note: 'z' } } }] };
const cl = make({ species: 'Human', cls: 'Cleric', level: 6 }); cl.subClass = 'Test Domain'; cl.choices = Object.assign({}, cl.choices, { 'Test Rage': 'Eagle' });
let q = F.derive(cl);
const cdo = F.extraOptions(q, 'Channel Divinity').map(o => o.name);
['Test Weapon', 'Test Blessing', 'Test Wrath', 'Added'].forEach(n => assert.ok(cdo.includes(n), n));
assert.equal(F.extraOptions(q, 'Channel Divinity').find(o => o.name === 'Test Weapon').use.toggle, 'Test Weapon');
// a picked option's act/use is the feature's button; its fx of every type and its training reach the profile
const rage = q.list.find(e => e.name === 'Test Rage');
assert.equal(rage.def.act, 'bonus'); assert.deepEqual(rage.def.use.action, ['dash']);
const q0 = F.derive(Object.assign({}, cl, { choices: Object.assign({}, cl.choices, { 'Test Rage': '' }) }));
assert.equal(q.speed - q0.speed, 10); assert.equal(q.initBonus - q0.initBonus, 2); assert.ok(q.senses.includes('Tremorsense 10ft')); assert.ok(q.training.heavy);
delete F.SUBCLASSES['Test Domain'];

// Feats that grant a style or an invocation under their own key; the ability raised with a feat fills its "$choice" DC.
F.addFeats({ 'Test Initiate': { style: true, text: 'x' }, 'Test Adept': { invocations: 1, text: 'x' }, 'Test Gift': { text: 'x', use: { save: { abil: 'dex', dc: '$choice' } } } }, { source: 'test' });
const inv = Object.keys(F.INVOCATIONS)[0];
const ft = make({ species: 'Human', cls: 'Wizard', level: 4 });
ft.feats = [{ name: 'Test Initiate' }, { name: 'Test Adept' }, { name: 'Test Gift', choice: 'cha' }]; ft.choices = Object.assign({}, ft.choices, { 'Test Initiate': 'Archery', 'Test Adept': [inv] });
q = F.derive(ft);
assert.ok(q.of('toHit').some(x => x.src === 'Archery'), 'Archery from the feat');
assert.ok(q.list.some(e => e.source === 'invocation' && e.name === inv));
assert.equal(q.list.find(e => e.name === 'Test Gift').def.use.save.dc, 'cha');

// Items: abil (+2 up to a max) and Max HP from items and effects; a class feature's abil is left to the creator
E.ITEMS = Object.assign(E.ITEMS || {}, {
  'test-belt': { name: 'Test Belt', type: 'wondrous', text: 'x', fx: [{ type: 'abil', target: 'con', value: 2, max: 20 }, { type: 'hp', value: 3 }], training: 'martialBow' },
  'test-stone': { name: 'Test Stone', type: 'wondrous', text: 'x', choices: [{ name: 'Fire', mods: { resist: ['fire'] } }], attuneBy: ['Wizard'], attune: true },
  'test-pipes': { name: 'Test Pipes', type: 'wondrous', text: 'x', options: [{ name: 'Tune', cost: 0, use: { note: 'n' } }, { name: 'Song', uses: 1, recharge: 'dawn', cast: 'Sleep' }] },
  'test-guard': { name: 'Test Guard', type: 'shield', text: 'x', mods: { acBonus: 2 } },
  'test-blade': { name: 'Test Blade', type: 'weapon', text: 'x', weapon: { base: 'Longsword', bonus: 1 } },
  'test-ray': { name: 'Test Ray', type: 'weapon', text: 'x', weapon: { base: 'Pistol', dmgType: 'Radiant' } },
  'test-vicious': { name: 'Test Weapon', type: 'weapon', text: 'x', weapon: { extraDamage: [{ dice: '1d6', type: 'weapon' }] } } });
const it = make({ species: 'Human', cls: 'Fighter', level: 4, picks: { 'Fighting Style': 'Defense' } });
it.stats = Object.assign({}, it.stats, { con: 14 }); it.inventory = [{ id: 1, name: 'Test Belt', qty: 1 }];
q = F.derive(it);
assert.equal(q.scores.con, 16); assert.equal(q.hpItems, 3 + 4); assert.ok(q.training.martialBow, 'item training');
assert.equal(H.maxHp(it, q), +it.maxHp + 7);
it.hp = +it.maxHp; H.heal(it, q, 100); assert.equal(it.hp, +it.maxHp + 7);
it.spellFx = [{ name: 'Aid', mods: { maxHp: 5 } }, { name: 'Wings', mods: { flySpeed: 30 } }]; q = F.derive(it); assert.equal(q.hpItems, 12); assert.ok(q.senses.includes('Fly Speed 30 ft')); it.spellFx = [];
const bar = make({ species: 'Human', cls: 'Barbarian', level: 20 }); assert.equal(F.derive(bar).scores.str, +bar.stats.str, 'Primal Champion is in the creator scores, not added again');
// an item's choice, attuneBy, options without charges, a shield's own bonus only with a Shield, weapon.base and a generic weapon's stem
it.inventory = [{ id: 2, name: 'Test Stone', attuned: true, choice: 'Fire' }, { id: 3, name: 'Test Pipes' }, { id: 4, name: 'Test Guard' }];
q = F.derive(it);
assert.ok(q.resist.includes('fire')); assert.equal(F.canAttune(it, E.ITEMS['test-stone']), 'Wizard'); assert.equal(F.canAttune(ft, E.ITEMS['test-stone']), '');
const pipes = q.list.find(e => e.name === 'Test Pipes').def.options; assert.ok(pipes[0].free); assert.equal(pipes[1].uses, 1); assert.equal(pipes[1].use.cast, 'Sleep');
assert.ok(!q.acWhy.some(w => /Test Guard/.test(w)), 'no Shield held'); it.shield = true; assert.ok(F.derive(it).acWhy.some(w => /Test Guard/.test(w)));
it.inventory = [{ id: 5, name: 'Test Blade' }];
let wp = F.weaponProfile(F.derive(it), { name: 'Test Blade', isProf: true }); assert.equal(wp.info.name, 'Longsword'); assert.equal(wp.magic, 1);
assert.equal(F.weaponProfile(F.derive(it), { name: 'Test Blade', isProf: true }).dmgType, 'Slashing');
it.inventory = [{ id: 6, name: 'Test Ray' }]; assert.equal(F.weaponProfile(F.derive(it), { name: 'Test Ray', isProf: true }).dmgType, 'Radiant', 'weapon.dmgType: the item deals another type');
it.inventory = [{ id: 5, name: 'Test Blade' }];
wp = F.weaponProfile(F.derive(it), { name: 'Test Longsword', ability: 'str', dmgDice: '1d8', isProf: true }); assert.equal(wp.extraDamage.length, 1, 'generic "Test Weapon" matches "Test Longsword"');
// a use's effect on you, uses back, a slot back
const wz = make({ species: 'Human', cls: 'Wizard', level: 5 }); wz.spellSlots[3].used = 1; wz.spellSlots[1].used = 1;
wz.trackers.push({ id: 9, name: 'Test Pool', max: 3, used: 3 });
const notes = H.useExtras(wz, { self: { name: 'Flying', mods: { flySpeed: 30 }, rounds: 600 }, restore: { res: 'Test Pool', n: 2 }, slotBack: 3 }, { round: 4 });
assert.equal(wz.spellFx[0].until, 604); assert.equal(wz.trackers.find(t => t.name === 'Test Pool').used, 1); assert.equal(wz.spellSlots[3].used, 0); assert.equal(notes.length, 3);
// Magical Cunning: half the Pact slots back (rounded up), all of them with Eldritch Master
const wl = make({ species: 'Human', cls: 'Warlock', level: 11 }); const pl = Object.values(wl.spellSlots).find(s => +s.max > 0); assert.ok(wl.pactMagic && pl.max === 3); pl.used = 3;
H.useExtras(wl, { pactRecover: true }); assert.equal(pl.used, 1); pl.used = 3; H.useExtras(wl, { pactRecover: true }, { allPact: true }); assert.equal(pl.used, 0);
// a condition on yourself (Nature's Veil): held until the end of your next turn
H.useExtras(wz, { condition: 'invisible', turns: 1 }, { label: "Nature's Veil" }); assert.ok(wz.conditions.invisible);
globalThis.Tracker.condTick(wz, () => null); assert.ok(wz.conditions.invisible, 'still on after this turn'); globalThis.Tracker.condTick(wz, () => null); assert.ok(!wz.conditions.invisible, 'gone after the next');
// Boon of Spell Recall: a 1d4 equal to the slot's level keeps the slot
{ const sr = make({ species: 'Human', cls: 'Wizard', level: 19 }); sr.feats = [{ name: 'Boon of Spell Recall' }]; sr.spellSlots[2].used = 1;
  let n = H.onCast(sr, F.derive(sr), { roll: () => ({ total: 2, text: '2' }) }, { name: 'Shield', level: 1, slot: 3, spent: 2 }); assert.equal(sr.spellSlots[2].used, 0); assert.ok(/Spell Recall/.test(n.join()));
  sr.spellSlots[2].used = 1; H.onCast(sr, F.derive(sr), { roll: () => ({ total: 3, text: '3' }) }, { name: 'Shield', level: 1, slot: 2 }); assert.equal(sr.spellSlots[2].used, 1, 'a 3 on a level 2 slot'); }
// ignoreResist
F.addFeats({ 'Test Adept2': { text: 'x', fx: [{ type: 'ignoreResist', value: ['Fire'] }] } }, { source: 'test' }); wz.feats = [{ name: 'Test Adept2' }];
assert.deepEqual(F.derive(wz).ignoreResist, ['fire']);
console.log('features and items tests passed');

// ---- Monsters and companions fixes: hook damage goes through the enemy's defenses (env.damageFoe), your own rolls (env.roll) ----
{
  const c = make({ species: 'Human', cls: 'Fighter', level: 1, picks: { 'Fighting Style': 'Defense' } }), foe = { id: 7, name: 'Ogre', hp: 30, maxHp: 30 }, seen = [];
  const h = H.host(c, F.derive(c), { enemies: [foe], damageFoe: (e, parts) => { seen.push(parts[0]); e.hp -= 2; return { total: 2, notes: ['resists fire'] }; }, roll: () => ({ total: 9, text: '9' }) });
  h.dmg({ id: 7 }, 5, 'Fire', 'Test'); assert.deepEqual(seen, [{ amount: 5, type: 'fire' }]); assert.equal(foe.hp, 28); assert.ok(/resists fire/.test(h.notes[0]));
  assert.equal(h.roll('1d8').total, 9);
}
console.log('monster and companion fix tests passed');

// ---- Mechanics: a .json pack's own triggers, as data (engine/content.js; docs/mechanics.md) ----
{
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', 'engine/content.js'), 'utf8'), { filename: 'engine/content.js' });
  const C = globalThis.SRDEngine.content;
  const pack = JSON.parse(JSON.stringify({ id: 'test-mech', name: 'Test Mech', version: 1,
    mechanics: {
      bloodFrenzy: {
        onHit: [{ if: { melee: true }, cost: { res: 'Blood Frenzy', once: 'turn' }, do: [{ damage: '2+PB', type: 'necrotic' }, { add: 'stacks', max: 2 }, { save: 'con', dc: 'con', fail: [{ condition: 'poisoned' }] }] }],
        onDamaged: [{ if: { damageType: 'fire', flag: { stacks: 1 } }, do: [{ reduce: '$stacks' }] }],
        onFail: [{ if: { kind: 'save', missBy: 3 }, do: [{ bonus: 3 }] }],
        onDropToZero: [{ if: { flag: 'stacks' }, do: [{ stayAt: 1 }, { set: 'stacks', to: 0 }] }],
        onTurnStart: [{ if: { hpBelow: 'half' }, do: [{ heal: 'LEVEL' }], else: [{ say: 'Frenzy holds at $stacks.' }] }],
        onRest: [{ if: { rest: 'long' }, do: [{ restore: 'Blood Frenzy', n: 'all' }, { tempHp: 4 }] }],
        onUse: [{ heal: 5 }]
      },
      typo: { onHit: [{ if: { meele: true }, do: [{ damage: '1d6', type: 'fire' }] }] }, noEvent: { whenever: [] }, badAct: { onHit: [{ damge: '1d6' }] }
    },
    feats: { 'Blood Frenzy': { cat: 'origin', text: 'Test feat.', uses: 3, recharge: 'short', hook: 'bloodFrenzy' } } }));   // through JSON: nothing but data
  const res = C.register(pack), errs = res.problems.filter(x => x.level === 'error');
  assert.deepEqual(errs.map(x => x.entry).sort(), ['badAct', 'noEvent', 'typo'], JSON.stringify(errs)); assert.ok(/unknown condition "meele"/.test(errs.find(x => x.entry === 'typo').message));
  assert.equal(res.counts.mechanics, 1);
  const c = make({ species: 'Human', cls: 'Fighter', level: 5, sub: 'Champion', picks: { 'Fighting Style': 'Defense' } });
  c.feats = (c.feats || []).concat('Blood Frenzy'); c.trackers.push({ id: 'bf', name: 'Feat: Blood Frenzy', max: 3, used: 0, recharge: 'short' });
  const foe = { id: 1, name: 'Foe', hp: 30, maxHp: 30, ac: 10, conditions: {} }, env = { enemies: [foe], round: 1, rollD20: () => ({ nat: 1, total: 1 }) }, p = () => F.derive(c);
  const use = () => c.trackers.find(t => t.name === 'Feat: Blood Frenzy').used;
  let parts = H.onHit(c, p(), env, { target: foe, wp: { dmgType: 'slashing' } });
  assert.deepEqual(parts.filter(x => /Blood Frenzy/.test(x.text)).map(x => [x.amount, x.type]), [[5, 'necrotic']]); assert.equal(use(), 1); assert.ok(foe.conditions.poisoned, 'failed save: condition');
  parts = H.onHit(c, p(), env, { target: foe, wp: { dmgType: 'slashing' } }); assert.equal(parts.filter(x => /Blood Frenzy/.test(x.text)).length, 0, 'once a turn'); assert.equal(use(), 1);
  H.onTurnStart(c, p(), env); assert.equal(H.onHit(c, p(), env, { target: foe, wp: { dmgType: 'piercing', ranged: true } }).filter(x => /Blood Frenzy/.test(x.text)).length, 0, 'melee only');
  H.onHit(c, p(), env, { target: foe, wp: {} }); assert.equal(c.hook.flags.stacks, 2); assert.equal(use(), 2);
  c.hp = c.maxHp; let d = H.takeDamage(c, p(), env, [{ amount: 6, type: 'fire' }]); assert.equal(d.total, 4, 'reduced by the counter');
  let r2 = H.onD20(c, p(), env, 'save', { nat: 9, total: 12 }, { ability: 'wis', dc: 15 }); assert.equal(r2.total, 15); assert.ok(/Blood Frenzy \+3/.test(r2.note));
  r2 = H.onD20(c, p(), env, 'save', { nat: 2, total: 5 }, { ability: 'wis', dc: 15 }); assert.ok(r2.total < 15 && !/Blood Frenzy/.test(r2.note), 'out of reach');
  c.hp = '3'; d = H.takeDamage(c, p(), env, [{ amount: 50, type: 'cold' }]); assert.equal(+c.hp, 1, 'stays up'); assert.equal(c.hook.flags.stacks, 0);
  assert.ok(H.onTurnStart(c, p(), env).some(n => /regains 5 HP/.test(n))); assert.equal(+c.hp, 6);
  H.onRest(c, p(), env, 'long'); assert.equal(use(), 0); assert.equal(+c.tempHp, 4);
  c.hp = '6'; const fe = p().list.find(e => e.name === 'Blood Frenzy'); H.postUse(c, p(), env, { u: fe, use: { run: 'bloodFrenzy' }, env: {} }); assert.equal(+c.hp, 11, 'a button runs onUse');
  const ex = C.register(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'docs/example-pack.json'), 'utf8')));
  assert.deepEqual(ex.problems, [], 'the guide\'s example pack loads clean'); assert.equal(ex.counts.mechanics, 2);
  const cp = C.register({ id: 'test-mech2', name: 'Other', version: 1, mechanics: { bloodFrenzy: { onHit: [{ say: 'mine now' }] }, sneakAttack: { onHit: [{ say: 'x' }] } } });
  assert.equal(cp.problems.filter(x => x.level === 'error').length, 2, 'a mechanic name is owned by one pack, and never replaces the rules');
  C.unregister('test-mech'); assert.equal(H.onHit(c, p(), env, { target: foe, wp: {} }).filter(x => /Blood Frenzy/.test(x.text)).length, 0, 'gone with its pack');
  assert.ok(!Object.values(F.HOOK_CODE).some(x => x.pack === 'Test Mech'), 'and its hook code with it (removeHooks)');
  // amounts and conditions book packs use: HALFHP, a multiplied number, dice that grow with level, hpBelow 'max', spell read from the roll
  const w = C.register(JSON.parse(JSON.stringify({ id: 'test-mech3', name: 'Words', version: 1, mechanics: { words: {
    onDropToZero: [{ do: [{ stayAt: '1+HALFHP' }] }], onTurnStart: [{ if: { hpBelow: 'max' }, do: [{ heal: '1+2*LEVEL' }] }],
    onFail: [{ if: { kind: 'attack', spell: false }, do: [{ succeed: true }] }], onUse: [{ set: 'die', to: { 1: '1d1', 5: '2d1' } }] ,
    onHit: [{ if: { weapon: ['heavy', 'whip'], bonusAttack: false }, do: [{ damage: 1, type: 'fire' }] }],
    onCast: [{ if: { slot: 1, school: 'Abjuration', spellClass: 'Wizard' }, do: [{ set: 'cast', to: '2*SLOT' }, { spend: 'Words', n: 'all' }, { restore: 'Words', n: '1+SLOT' }] }],
    onFeature: [{ if: { feature: 'Second Wind', ended: false }, do: [{ set: 'winded', to: 7 }] }] } },
    feats: { Words: { cat: 'origin', text: 'Test feat.', hook: 'words', uses: 9, recharge: 'empty' } } })));
  assert.deepEqual(w.problems, []); c.feats = ['Words'];
  c.hp = '3'; H.takeDamage(c, p(), env, [{ amount: 500, type: 'cold' }]); assert.equal(+c.hp, 1 + Math.floor(c.maxHp / 2), 'HALFHP');
  H.onTurnStart(c, p(), env); assert.equal(+c.hp, 12 + Math.floor(c.maxHp / 2), '1+2*LEVEL at level 5');
  c.hp = c.maxHp; H.onTurnStart(c, p(), env); assert.equal(+c.hp, c.maxHp, "hpBelow 'max': nothing at full");
  c.inspiration = false; assert.ok(H.onD20(c, p(), env, 'attack', { nat: 2, total: 5 }, { dc: 15, spell: true }).total < 15, 'a spell attack is left alone');
  assert.ok(H.onD20(c, p(), env, 'attack', { nat: 2, total: 5 }, { dc: 15 }).total >= 15);
  H.postUse(c, p(), env, { u: p().list.find(e => e.name === 'Words'), use: { run: 'words' }, env: {} }); assert.equal(c.hook.flags.die, 2, 'dice by level');
  const fire = wp => H.onHit(c, p(), env, { target: foe, wp }).filter(x => x.type === 'fire').length;
  assert.deepEqual([fire({ name: 'Maul', heavy: true }), fire({ name: 'Whip' }), fire({ name: 'Club', info: { props: ['Light'] } })], [1, 1, 0], 'weapon: a property or a word of the name');
  const cast = s => { delete c.hook.flags.cast; H.onCast(c, p(), env, Object.assign({ name: 'Shield', level: 1, slot: 3, school: 'Abjuration', cls: '', classes: ['Wizard'] }, s)); return c.hook.flags.cast; };
  c.trackers.push({ id: 'w', name: 'Feat: Words', max: 9, used: 4, recharge: 'empty' });
  assert.equal(cast({}), 6, 'onCast: SLOT'); assert.equal(c.trackers.find(t => t.id === 'w').used, 5, 'the pool is replaced: 1 + slot 3 = 4 left of 9'); assert.equal(cast({ slot: 0 }), undefined, 'no slot'); assert.equal(cast({ school: 'Evocation' }), undefined); assert.equal(cast({ cls: 'Cleric' }), undefined, 'cast as another class');
  H.postUse(c, p(), env, { u: p().list.find(e => e.name === 'Second Wind'), use: {}, env: {} }); assert.equal(c.hook.flags.winded, 7, 'onFeature: another feature was used');
  assert.equal(F.scale('2*wisMod', { level: 5, mods: { wis: 3 } }), 6); assert.equal(F.scale('2*level', { level: 5 }), 10);
  { const b = make({ species: 'Human', cls: 'Fighter', level: 5, sub: 'Champion', picks: { 'Fighting Style': 'Defense' }, originFeat: 'Words' }), t = b.trackers.find(x => /Words/.test(x.name)); assert.ok(t && t.max === 9 && t.used === 9, 'an empty pool starts empty'); }
  C.unregister('test-mech3');
  console.log('mechanics tests passed');
}

// A pack with code: pack.json for content, pack.js for code that joins the site's moments (the loader reads both the same way).
{
  const C = globalThis.SRDEngine.content, dirp = path.join(__dirname, '..', 'docs/example-code-pack/Rune Forge');
  const js = src => { const got = [], reg = C.register; C.register = q => { got.push(q); return {}; }; try { vm.runInThisContext(src); } finally { C.register = reg; } return got; };
  const all = C.joinCode([JSON.parse(fs.readFileSync(path.join(dirp, 'pack.json'), 'utf8'))], js(fs.readFileSync(path.join(dirp, 'pack.js'), 'utf8')));
  assert.deepEqual(all.joined, ['rune-forge']); assert.equal(all.length, 1, 'the code joins its .json, it is not a second pack');
  // a second pack that needs the first, given first: it waits for it
  const other = { id: 'other-runes', name: 'Other Runes', version: 1, needs: ['rune-forge'], on: { hit(x) { x.add('2', 'acid', 'other'); x.data.hits = (x.data.hits || 0) + 1; }, turnStart() { throw new Error('boom'); } } };
  const res = C.registerAll([other].concat(all));
  assert.deepEqual(res.map(x => x.id), ['rune-forge', 'other-runes']); assert.deepEqual(res.flatMap(x => x.problems), [], 'the example code pack loads clean');
  assert.ok(C.register({ id: 'lonely', name: 'Lonely', version: 1, needs: ['not-here'], on: { hit: 'x', nope() {} } }).problems.length === 3, 'a missing pack, code in a .json and an unknown moment are each reported');
  const c = make({ species: 'Human', cls: 'Fighter', level: 1, picks: { 'Fighting Style': 'Defense' } }), sword = { id: 1, name: 'Longsword', qty: 1 }, bow = { id: 2, name: 'Shortbow', qty: 1 };
  c.inventory = [sword, bow];
  const ctl = it => C.emit('itemControls', { hero: c, item: it, isWeapon: true }).flatMap(x => x.value || []);
  assert.deepEqual(ctl(sword).map(x => [x.label, x.options.length]), [['Rune', 4]]); ctl(sword)[0].set('Frost');
  assert.deepEqual(sword.packData, { 'rune-forge': { rune: 'Frost' } }, 'each pack keeps its own storage, under its id'); assert.equal(ctl(sword)[0].value, 'Frost');
  const env = { enemies: [], round: 1 }, mine = (wp) => H.onHit(c, F.derive(c), env, { wp }).filter(x => /rune|other/.test(x.text)).map(x => x.type);
  assert.deepEqual(mine({ name: 'Longsword', dmgType: 'slashing' }), ['cold', 'acid'], 'both packs add to the same hit'); assert.deepEqual(mine({ name: 'Shortbow' }), ['acid'], 'no rune on the bow');
  assert.equal(c.packData['other-runes'].hits, 2);
  assert.ok(H.onRest(c, F.derive(c), env, 'long').some(n => /Rune Forge/.test(n)));
  H.onTurnStart(c, F.derive(c), env); H.onTurnStart(c, F.derive(c), env);
  assert.equal(C.problems().filter(x => x.pack === 'other-runes' && /boom/.test(x.message)).length, 1, 'code that fails is reported once and the turn goes on');
  { const r = C.register({ id: 'spell-rule', name: 'Spell Rule', version: 1, on: { spells: x => (x.spells.length > 1 ? { problem: 'one only' } : { notes: ['ok'] }) } });
    assert.deepEqual(r.problems, [], 'spells is a moment'); assert.deepEqual(C.emit('spells', { cls: 'Wizard', spells: ['A', 'B'] }).map(x => x.value), [{ problem: 'one only' }]); C.unregister('spell-rule'); }
  C.unregister('other-runes'); C.unregister('rune-forge'); C.unregister('lonely'); assert.deepEqual(mine({ name: 'Longsword' }), [], 'gone with its pack');
  console.log('code pack tests passed');
}

// Exhaustion: -5 ft Speed a level (never below 0). Heroic Inspiration (c.hook.heroic, the Play page's toggle) rerolls a failed roll once.
{
  const h = make({ species: 'Dwarf', cls: 'Fighter', level: 1 }), base = F.derive(h).speed;
  h.exhaustion = 2; assert.equal(F.derive(h).speed, base - 10); h.exhaustion = 6; assert.equal(F.derive(h).speed, 0);
  h.exhaustion = 0; h.hook = { heroic: true };
  const r = H.onD20(h, F.derive(h), { rollD20: () => ({ nat: 18, total: 18 }) }, 'save', { nat: 3, total: 5 }, { ability: 'con', dc: 12 });
  assert.equal(r.nat, 18); assert.equal(h.hook.heroic, false, 'spent');
}
console.log('exhaustion and heroic inspiration tests passed');

// Death: damage at 0 HP is a failed death save (two on a crit, and it ends Stable); leftover damage of the HP maximum kills outright.
{
  const mk = () => ({ name: 'Pat', className: 'Wizard', level: '1', hp: '6', maxHp: '6', tempHp: '0', stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saves: {}, skills: {}, expertise: {}, trackers: [], weapons: [], spells: [], inventory: [], conditions: {}, deathSaves: { successes: 0, failures: 0 } });
  let w = mk(); H.takeDamage(w, F.derive(w), { round: 1 }, [{ amount: 11, type: '' }], {}); assert.equal(+w.hp, 0); assert.equal(w.deathSaves.failures, 0, '5 left over is under the maximum of 6');
  w.deathSaves.stable = true; H.takeDamage(w, F.derive(w), { round: 1 }, [{ amount: 2, type: '' }], {}); assert.equal(w.deathSaves.failures, 1); assert.ok(!w.deathSaves.stable);
  H.takeDamage(w, F.derive(w), { round: 1 }, [{ amount: 2, type: '' }], { crit: true }); assert.equal(w.deathSaves.failures, 3);
  w = mk(); const d = H.takeDamage(w, F.derive(w), { round: 1 }, [{ amount: 12, type: '' }], {}); assert.equal(w.deathSaves.failures, 3); assert.ok(d.notes.some(n => /Massive damage/.test(n)));
}

// One save path (H.save): Bless goes in before the features see the total, conditions fail or hinder it, Exhaustion counts.
{
  const rnd = Math.random; Math.random = () => 0.45;   // every d20 is a 10, every d4 a 2
  try {
    const c = make({ species: 'Human', cls: 'Wizard', level: 3, sub: 'Evoker' }), sv = (ab, o) => H.save(c, F.derive(c), {}, ab, 12, o);
    const plain = sv('dex'); assert.equal(plain.total, 10 + F.derive(c).saveBonus('dex'));
    c.spellFx = [{ name: 'Bless', mods: globalThis.SRDEngine.findSpell('Bless').effect.mods }];
    assert.equal(sv('dex').total, plain.total + 2, 'Bless adds its d4 to a trap or enemy save'); assert.ok(/Bless/.test(sv('dex').text));
    c.exhaustion = 2; assert.equal(sv('dex').total, plain.total + 2 - 4, 'Exhaustion: -2 a level'); c.exhaustion = 0;
    c.conditions = { restrained: true }; assert.equal(sv('dex').mode, 'dis'); assert.equal(sv('wis').mode, 'normal');
    c.conditions = { paralyzed: true }; let r = sv('dex'); assert.ok(!r.ok && r.auto && r.total === -Infinity, 'Paralyzed fails DEX saves outright'); assert.ok(!sv('wis').auto);
    c.conditions = {}; c.effects = [{ name: 'Dodging', mods: { name: 'Dodging', advSaves: ['dex'] } }]; assert.equal(sv('dex').mode, 'adv', 'Dodge: Advantage on DEX saves');
    assert.deepEqual(Object.keys(sv('dex', { dry: true })), ['bonus', 'mode'], 'dry: nothing rolled');
  } finally { Math.random = rnd; }
}

// Worn armor: noisy armor gives Disadvantage on Stealth; armor without training, on every STR or DEX d20 Test (and the engine says no spells).
{
  const R = globalThis.SRDEngine.rules, T = globalThis.Tracker, mode = (c, kind, o) => R.d20Modifiers(kind, { conditions: {}, effects: H.armorFx(c, F.derive(c)) }, o).mode;
  const f = make({ species: 'Human', cls: 'Fighter', level: 1 }); T.dress(f, 0, 'Chain Mail', false);
  assert.equal(mode(f, 'check', { ability: 'dex', skill: 'stealth' }), 'dis', 'Chain Mail: Disadvantage on Stealth');
  assert.deepEqual([mode(f, 'check', { ability: 'dex', skill: 'acrobatics' }), mode(f, 'attack', { ability: 'str' }), mode(f, 'initiative', {})], ['normal', 'normal', 'normal'], 'trained: nothing else');
  const w = make({ species: 'Human', cls: 'Wizard', level: 1 }); T.dress(w, 0, 'Chain Mail', false);
  assert.equal(F.derive(w).armorUntrained, 'heavy');
  assert.deepEqual([mode(w, 'attack', { ability: 'dex' }), mode(w, 'check', { ability: 'str' }), mode(w, 'save', { ability: 'dex' }), mode(w, 'initiative', {}), mode(w, 'save', { ability: 'wis' }), mode(w, 'attack', { ability: 'int' })],
    ['dis', 'dis', 'dis', 'dis', 'normal', 'normal']);
  assert.equal(H.save(w, F.derive(w), {}, 'dex', 10, { dry: true }).mode, 'dis', 'a save the app rolls counts the armor too');
  // Level up keeps what the hero has on, not the best armor in the pack
  const b = { species: 'Human', cls: 'Fighter', level: 1, bg: 'Soldier', base: B.suggestScores('Fighter'), kit: 0, name: 'T' }, h = B.derive(b);
  assert.equal(h.armorName, 'Chain Mail'); T.dress(h, 0, '', false);
  const up = B.derive(Object.assign({}, b, { level: 2 }), h); assert.deepEqual([up.armorName, up.armor, up.shield], ['', 'none', false]);
}

// Petrified: Resistance to all damage.
{
  const c = make({ species: 'Human', cls: 'Fighter', level: 3, sub: 'Champion' }), hp = +c.hp; c.conditions = { petrified: true };
  assert.equal(H.takeDamage(c, F.derive(c), {}, [{ amount: 9, type: 'fire' }]).total, 4); assert.equal(+c.hp, hp - 4);
}

// Underwater: everything has Resistance to Fire damage.
{
  const c = make({ species: 'Human', cls: 'Fighter', level: 3, sub: 'Champion' }), hp = +c.hp;
  assert.equal(H.takeDamage(c, F.derive(c), { underwater: true }, [{ amount: 9, type: 'fire' }]).total, 4); assert.equal(H.takeDamage(c, F.derive(c), {}, [{ amount: 9, type: 'fire' }]).total, 9);
}

// SRD buff spells put their effect on the creature they touch: Stoneskin's Resistances, Mind Blank's Immunities, Fly's Speed, Darkvision; Regenerate heals.
{
  const S = globalThis.SRDEngine.findSpell, h = make({ species: 'Human', cls: 'Fighter', level: 5 });
  h.spellFx = ['Stoneskin', 'Mind Blank', 'Fly', 'Darkvision'].map(n => ({ name: n, mods: S(n).effect.mods }));
  const p = F.derive(h), ofT = t => p.of(t).flatMap(x => [].concat(x.value));
  assert.ok(['bludgeoning', 'piercing', 'slashing'].every(t => ofT('resist').includes(t)), 'Stoneskin');
  assert.ok(ofT('immune').includes('psychic') && ofT('condImmune').includes('charmed'), 'Mind Blank');
  assert.ok(p.senses.includes('Fly Speed 60 ft') && p.senses.includes('Darkvision 150 ft'), p.senses.join());
  assert.equal(S('Fly').effect.upcastTargets, 1); assert.equal(S('Regenerate').heal.dice, '4d8+15');
}
