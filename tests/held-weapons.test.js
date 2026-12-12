// Base-game rules: Adventure page companions fight only with the weapons in their weapon sets (engine/features.js heldWeapons,
// engine/core.js creatureFromCharacter). Run: node tests/held-weapons.test.js
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..', 'engine');
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'features.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine;
let n = 0, fails = 0;
const ok = (c, m, x) => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
const W = (id, name, dice, type, range) => ({ id, name, ability: 'str', dmgDice: dice, dmgType: type, isProf: true, range: range || 'melee' });
const sheet = o => Object.assign({ name: 'Kara', level: 5, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, skills: {}, ac: 16, hp: 44, maxHp: 44, hitDice: 'd10',
  weapons: [W(1, 'Longsword', '1d8', 'Slashing'), W(2, 'Longbow', '1d8', 'Piercing', 'ranged'), W(3, 'Greataxe', '1d12', 'Slashing'), W(4, 'Dagger', '1d4', 'Piercing')] }, o || {});
const names = c => c.attacks.filter(a => a.kind !== 'spell').map(a => a.name);
// sets: melee Longsword + Shield (an inventory line), ranged Longbow; Greataxe and Dagger in the backpack
const sets = { active: 'melee', sets: { melee: { main: 1, off: 'i:77' }, ranged: { main: 2, off: null } } };
let c = E.creatureFromCharacter(sheet({ equip: sets }));
ok(names(c).join() === 'Longsword,Longbow', 'only the weapons in the two sets attack', names(c));
ok(E.features.heldWeapons(sheet({ equip: sets })).length === 2, 'heldWeapons gives the two held weapons');
c = E.creatureFromCharacter(sheet());
ok(names(c).length === 4, 'a save without weapon sets keeps every weapon', names(c));
c = E.creatureFromCharacter(sheet({ equip: { active: 'melee', sets: { melee: { main: null, off: null }, ranged: { main: null, off: null } } } }));
ok(names(c).length === 4, 'empty sets: every weapon (nothing would be left to attack with)', names(c));
c = E.creatureFromCharacter(sheet({ equip: { active: 'melee', sets: { melee: { main: '3', off: null }, ranged: { main: null, off: null } } } }));
ok(names(c).join() === 'Greataxe', 'ids stored as text still match', names(c));
console.log(fails ? `${fails}/${n} failed` : `${n}/${n} passed`);
process.exit(fails ? 1 : 0);
