// Sleep on a hero (js/monsters.js sleepProof): an elf can't be put to sleep by magic (Trance), and a hero with Immunity
// to Exhaustion automatically succeeds against the Sleep spell. Run: node tests/elf-sleep.test.js [app folder]
//   1. Sleep Breath (Young Brass Dragon): a Dwarf who fails is Incapacitated; an Elf who would fail is not, and the log says why
//   2. the Sleep spell (Couatl): a Dwarf who fails is Incapacitated; an Elf is not; a Dwarf immune to Exhaustion is not
//   3. Fire Breath on an Elf still deals damage (only Sleep is skipped)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  const r = await p.evaluate(async () => {
    const answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    const t = answer();
    applyCharData({ version: 3, name: 'Ilya', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saves: {}, weapons: [], trackers: [] });
    await Promise.race([syncFeatures(), new Promise(res => setTimeout(res, 30000))]);
    clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    const rnd0 = Math.random; const rig = v => { Math.random = v === null ? rnd0 : () => v; };
    const mark = () => $('log').children.length, log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    const conds = () => Object.keys(S.conditions).filter(k => isOn(S.conditions[k])).sort().join(',');
    const foe = name => { if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.dist = 5; e.fearless = true; return e; };
    const race = v => { $('charRace').value = v; };
    const shot = (monster, ab) => { const e = foe(monster); const m = mark(); rig(0.001); Monsters.use(e.id, ab, [P.activeId]); rig(null); return { conds: conds(), log: log(m) }; };
    const out = {};
    race('Dwarf'); out.breathDwarf = shot('Young Brass Dragon', 'Sleep Breath');
    race('Elf'); out.breathElf = shot('Young Brass Dragon', 'Sleep Breath');
    race('Dwarf'); out.spellDwarf = shot('Couatl', 'Sleep');
    race('Elf'); out.spellElf = shot('Couatl', 'Sleep');
    race('Dwarf'); const im = FX.immuneTo; FX.immuneTo = c => c === 'exhaustion' || im(c);
    try { out.spellExh = shot('Couatl', 'Sleep'); out.breathExh = shot('Young Brass Dragon', 'Sleep Breath'); } finally { FX.immuneTo = im; }
    race('Elf'); $('charHP').value = 400; out.fireHp0 = 400; shot('Young Brass Dragon', 'Fire Breath'); out.fireHp = parseInt($('charHP').value);
    return out;
  });
  ok(r.breathDwarf.conds === 'incapacitated' && !/automatically succeeds/.test(r.breathDwarf.log), 'Sleep Breath: a Dwarf who fails is Incapacitated', r.breathDwarf);
  ok(r.breathElf.conds === '' && /elf \(Trance\).*automatically succeeds on the save against \*?\*?Sleep Breath/.test(r.breathElf.log) && !/Constitution Save/.test(r.breathElf.log), 'Sleep Breath: an Elf is not put to sleep and rolls no save', r.breathElf);
  ok(r.spellDwarf.conds === 'incapacitated', 'Sleep spell: a Dwarf who fails is Incapacitated', r.spellDwarf);
  ok(r.spellElf.conds === '' && /elf \(Trance\)/.test(r.spellElf.log), 'Sleep spell: an Elf succeeds automatically', r.spellElf);
  ok(r.spellExh.conds === '' && /Immunity to Exhaustion/.test(r.spellExh.log), 'Sleep spell: a hero immune to Exhaustion succeeds automatically', r.spellExh);
  ok(r.breathExh.conds === 'incapacitated', 'Sleep Breath: Immunity to Exhaustion alone does not protect (only the spell says so)', r.breathExh);
  ok(r.fireHp < r.fireHp0, 'Fire Breath still burns an Elf', r.fireHp);
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
