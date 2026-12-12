// Two engine gaps (Dec 2026):
//   1. a pack species' top-level skillChoice (the SRD shape, e.g. Elf Keen Senses) reaches SPECIES, so the sheet asks
//      for it once; 'all' means every skill; a trait of the same name that already asks is not asked twice; the
//      validator flags a bad one
//   2. Wizard / Magus: Arcane Recovery and Magical Recovery both run on a Short Rest, each by its own class level
// Part 2 is skipped when the private Magus pack is not installed.
// Run: node tests/species-recovery.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

// ---------- 2. both recoveries (engine, no browser) ----------
const MAGUS = 'modules/private/3p-svac-magus/pack.js';
if (fs.existsSync(path.join(ROOT, MAGUS))) {
  const H = require(path.join(ROOT, 'engine/dev/feature-harness'))({ root: ROOT, packs: [MAGUS] });
  const { F, FR, sheet, host } = H;
  const mc = list => F.derive(sheet({ className: list[0][0], level: list.reduce((s, x) => s + x[1], 0), classes: list.map(([className, level]) => ({ className, level, subClass: '' })), stats: { str: 10, dex: 14, con: 14, int: 18, wis: 12, cha: 10 } }));
  const run = p => {
    const h = host(p); p.list.forEach(e => { if (e.def.uses !== undefined) h.store = h.store || {}; });
    const calls = []; h.recoverSlots = (lv, max) => { calls.push([lv, max]); return [1]; };
    const out = FR.onRest(h, 'short'); return { out, calls, again: FR.onRest(h, 'short') };
  };
  const p = mc([['Wizard', 5], ['Magus', 6]]);
  ok(p.has('Arcane Recovery') && p.has('Magical Recovery'), 'Wizard 5 / Magus 6 has both features');
  let r = run(p);
  ok(r.out.some(s => /^Arcane Recovery/.test(s)) && r.out.some(s => /^Magical Recovery/.test(s)), 'a Short Rest uses both', r.out);
  ok(JSON.stringify(r.calls) === JSON.stringify([[3, 5], [3, 5]]), 'each by its own class level (Wizard 5 -> 3, Magus 6 -> 3)', r.calls);
  ok(r.again.length === 0, 'each once per Long Rest', r.again);
  r = run(mc([['Wizard', 3], ['Magus', 9]]));
  ok(JSON.stringify(r.calls.map(c => c[0]).sort()) === JSON.stringify([2, 5]), 'Wizard 3 -> 2, Magus 9 -> 5', r.calls);
  r = run(F.derive(sheet({ className: 'Wizard', level: 5 })));
  ok(r.out.length === 1 && /^Arcane Recovery/.test(r.out[0]) && r.calls.length === 1, 'a plain Wizard: Arcane Recovery once, as before', r.out);
  r = run(F.derive(sheet({ className: 'Magus', level: 6 })));
  ok(r.out.length === 1 && /^Magical Recovery/.test(r.out[0]), 'a plain Magus: Magical Recovery once, as before', r.out);
} else console.log('SKIP part 2: the private Magus pack is not installed');

// ---------- 1. species skillChoice (in the app) ----------
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const r = await p.evaluate(async () => {
    const C = SRDEngine.content, out = {};
    out.reg = C.register({ id: 'test-sc', name: 'Test SC', species: {
      Owlkin: { speed: 30, skillChoice: { count: 1, options: ['perception', 'survival'], label: 'Keen Eyes' }, traits: [{ name: 'Night Sight', text: 'See in the dark.' }] },
      Allkin: { speed: 30, skillChoice: { count: 2, options: 'all' } },
      Twicekin: { speed: 30, skillChoice: { count: 1, options: ['arcana', 'history'], label: 'Lore' }, traits: [{ name: 'Lore', text: 'One skill.', skillChoice: { count: 1, options: ['arcana', 'history'] } }] },
      Oddkin: { speed: 30, skillChoice: { count: 1, options: ['perception', 'cooking'], label: 'Odd' } } } });
    out.owl = SPECIES.Owlkin.skillChoice; out.all = SPECIES.Allkin.skillChoice; out.twice = SPECIES.Twicekin.skillChoice || null; out.odd = SPECIES.Oddkin.skillChoice;
    out.bad = C.validate({ id: 'test-bad', name: 'Bad', species: { Badkin: { skillChoice: { count: 'one', options: ['perception'] } } } }).filter(x => x.level === 'error').length;
    // the sheet asks once, at Sync
    let asked = [];
    const real = window.promptSkillChoices; window.promptSkillChoices = async (count, opts, title) => { asked.push(title); return opts.slice(0, count); };
    applyCharData({ version: 3, name: 'T', level: '1', appliedLevel: 1, className: 'Fighter', subClass: '', race: 'Owlkin', hp: '12', maxHp: '12', ac: '12', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 14, cha: 8 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    const t = setInterval(() => { if ($('modalOverlay').style.display === 'flex') { const c = document.querySelector('.modal-choice-btn'); if (c) c.click(); else { const a = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (a.length) a[a.length - 1].click(); } } }, 5);
    await Promise.race([syncFeatures(), new Promise(res => setTimeout(res, 8000))]); clearInterval(t);
    out.asked1 = asked.slice(); out.skill = !!S.skills.perception;
    asked = []; await Promise.race([syncFeatures(), new Promise(res => setTimeout(res, 8000))]);
    out.asked2 = asked.slice();
    window.promptSkillChoices = real; C.unregister('test-sc');
    out.gone = !SPECIES.Owlkin;
    return out;
  });
  ok(r.reg.problems.filter(x => x.level === 'error').length === 0, 'test pack loads', r.reg.problems);
  ok(JSON.stringify(r.owl) === JSON.stringify({ count: 1, options: ['perception', 'survival'], label: 'Keen Eyes' }), 'skillChoice carried through with its label', r.owl);
  ok(r.all && r.all.options.length === 18 && r.all.label === 'Skills', "'all' becomes every skill; no label shows as Skills", r.all);
  ok(r.twice === null, 'a trait of the same name already asks: not carried twice');
  ok(r.reg.problems.some(x => x.entry === 'Oddkin' && x.level === 'warning' && /cooking/.test(x.message)) && JSON.stringify(r.odd.options) === '["perception"]', 'unknown skill key: a warning, and left out', r.odd);
  ok(r.reg.problems.some(x => x.entry === 'Allkin' && x.level === 'warning' && /label/.test(x.message)), 'missing label: a warning');
  ok(r.bad === 1, 'a malformed skillChoice is an error');
  ok(r.asked1.filter(x => /Keen Eyes/.test(x)).length === 1 && r.skill, 'the sheet asks for the species skill at Sync and sets it', r.asked1);
  ok(!r.asked2.some(x => /Keen Eyes/.test(x)), 'not asked again on the next Sync', r.asked2);
  ok(r.gone, 'unloading the pack removes the species');
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`); process.exit(fails ? 1 : 0);
})();
