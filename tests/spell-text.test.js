// Spell descriptions in engine/spells.js read as the SRD prints them: no spell name dropped or moved out of its sentence
// by the PDF extraction (italic and bold words sat on a different line, e.g. Shield's "no damage from ."). Run: node tests/spell-text.test.js
const path = require('path');
require(path.resolve(__dirname, '../engine/spells.js'));
const S = globalThis.SRDEngine.SPELLS;
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x ? ': ' + x : '')); if (!c) fails++; };
const all = Object.entries(S);
ok(all.length === 339, 'all 339 SRD spells present', all.length);
const endsBad = all.filter(([, s]) => / \.\s*$/.test(s.text)).map(([k]) => k);
ok(!endsBad.length, 'no description ends with " ."', endsBad.join(', '));
const gap = all.filter(([, s]) => / [.,;:)]|\( |, ,/.test(s.text)).map(([k]) => k);
ok(!gap.length, 'no space before punctuation (a dropped word leaves one)', gap.join(', '));
const has = (k, t) => ok(S[k].text.includes(t), `${S[k].name}: "${t}"`);
has('shield', 'you have a +5 bonus to AC'); has('shield', 'no damage from Magic Missile.');
has('forcecage', 'This spell can’t be dispelled by Dispel Magic.');
has('gentle-repose', 'spells such as Raise Dead.');
has('glyph-of-warding', 'the spell slot you use for the Glyph of Warding.');
has('prismatic-wall', 'This layer is destroyed by Dispel Magic.');
has('befuddlement', 'ended by the Greater Restoration, Heal, or Wish spell.');
has('geas', 'A Remove Curse, Greater Restoration, or Wish spell ends this spell.');
has('create-undead', 'over six Ghouls, three Ghasts or Wights, or two Mummies.');
has('alarm', 'Audible Alarm. The alarm produces the sound of a handbell');
has('command', 'Flee. The target spends its turn moving away');
has('chill-touch', 'Channeling the chill');
console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
