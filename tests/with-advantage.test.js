// Pack text keeps the "with" in "with Advantage": the 2014-content generator's wording step (condense.py) used to drop it
// ("makes the Stealth check Advantage"). Reads the pack files as text; no browser.
// Run: node tests/with-advantage.test.js
const fs = require('fs'), path = require('path');
const DIR = path.resolve(__dirname, '..', 'modules', 'private');
let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
// a roll, check, save or attack is made "with Advantage"; nothing in the rules reads "<roll> Advantage"
const DROPPED = /.{0,40}\b(?:attacks?|checks?|saves?|rolls?|d20|made|throws?) Advantage\b.{0,20}/g;
// the packs the generator wrote (hand-written packs word some rules their own way: "give one check Advantage")
const GEN = 'aitfr bgdia bgg bmt cm coa dosi ek ftd hotdq idrotf lmop mpmm mtf oota pabtso phb14 pota rot rtg skt-content tce toa vgm wdh wdmm xge'.split(' ');
const bad = [];
for (const d of GEN) {
  const f = path.join(DIR, d, 'pack.js'); if (!fs.existsSync(f)) continue;
  for (const m of fs.readFileSync(f, 'utf8').match(DROPPED) || []) bad.push(`${d}: ${m}`);
}
ok(!bad.length, 'no pack text has a roll, check, save or attack followed by a bare "Advantage"', bad.length ? bad.slice(0, 10) : '');
const has = (d, s) => fs.readFileSync(path.join(DIR, d, 'pack.js'), 'utf8').includes(s);
ok(has('mpmm', 'it makes the Stealth check with Advantage'), 'Slithering Tracker makes the Stealth check with Advantage');
ok(has('xge', 'You make CON saves with Advantage'), 'Guardian of Nature: CON saves with Advantage');
ok(has('coa', 'Stealth checks are made with Advantage'), 'Scourge of Shadow: Stealth checks are made with Advantage');
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
