// Concentration saves and features' own saves (Relentless Rage...) get the same Advantage and rerolls as every other save
// (js/utils.js pcSaveRoll): Halfling Luck, War Caster / Eldritch Mind, Relentless Hunter, Indomitable, Lucky...
//   node tests/save-rerolls.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.make = async (race, cls = 'Wizard', lvl = 5) => {
      if (S.combat.active) endCombat();
      S.enemies = [];
      applyCharData({ version: 3, name: 'Tess', level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race, hp: '400', maxHp: '400', ac: '14', speed: '30', hitDice: 'd6', autoHP: false,
        stats: { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] });
      const t = TT.answer();
      await Promise.race([syncFeatures(), new Promise(res => setTimeout(res, 30000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.effects = []; S.passiveBuffs = (S.passiveBuffs || []).filter(x => x.source !== 'TEST');
    };
    TT.rnd0 = Math.random;
    TT.seq = (list, rest) => { let k = 0; Math.random = () => (k < list.length ? (list[k++] - 0.5) / 20 : rest); };   // the next d20s, then `rest`
    TT.mark = () => $('log').children.length;
    TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    // concentrating, then 10 damage (DC 10); d20s as given. Returns whether it held and the log.
    TT.conc = (d20s, rest, spell = 'Bless') => {
      S.concentration = { spell, conds: [] }; $('charHP').value = 400;
      const m = TT.mark(); TT.seq(d20s, rest); damagePlayer(10, 'test'); Math.random = TT.rnd0;
      return { kept: !!S.concentration, log: TT.log(m) };
    };
  });

  // 1. the bug: a Halfling's natural 1 on a Concentration save is rerolled (d20Test rolls two d20s, then Luck's reroll)
  await ev(() => TT.make('Human'));
  let r = await ev(() => TT.conc([1, 1], 0.9));
  ok(!r.kept && /Concentration save/.test(r.log), 'a Human rolling a 1 loses Concentration (the control)', r.log);
  await ev(() => TT.make('Halfling'));
  r = await ev(() => TT.conc([1, 1], 0.9));
  ok(r.kept && /Luck: rerolled the 1/.test(r.log), "a Halfling's natural 1 on a Concentration save is rerolled and kept", r.log);
  ok(/🧠 Concentration save \(Bless\): d20\(1\) \+2 = 21 vs DC 10: kept/.test(r.log), 'the Concentration line keeps its wording', r.log);

  // 2. a feature's own save on the hero (Relentless Rage and the like: FX host selfSave) gets Luck too, with its old wording
  r = await ev(() => { const m = TT.mark(); TT.seq([1, 1], 0.9); const okv = FX.host().selfSave('con', 10, 'Relentless Rage'); Math.random = TT.rnd0; return { ok: okv, log: TT.log(m) }; });
  ok(r.ok === true && /Luck: rerolled the 1/.test(r.log), "a feature's own CON save rerolls a Halfling's 1", r.log);
  ok(/Tess CON save DC 10 \(Relentless Rage\): d20\(1\) \+2 = 21: success\./.test(r.log), 'the self-save line keeps its wording', r.log);

  // 3. War Caster / Eldritch Mind (adv on save_vs_concentration) now give Advantage on Concentration saves
  await ev(() => TT.make('Human'));
  r = await ev(() => TT.conc([2, 15], 0.5));
  ok(!r.kept, 'without War Caster a 2 loses Concentration (the control)', r.log);
  r = await ev(() => { S.passiveBuffs = (S.passiveBuffs || []).concat({ type: 'adv', target: 'save_vs_concentration', source: 'TEST' }); return TT.conc([2, 15], 0.5); });
  ok(r.kept && /Advantage: TEST/.test(r.log), 'Advantage on Concentration saves (War Caster) keeps the higher d20', r.log);

  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
