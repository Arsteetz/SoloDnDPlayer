// Brutal Strike is never chosen for an attack roll that has Disadvantage (2024 rule): Reckless Attack's Advantage stays
// and cancels it. And the "failed ... and kept Heroic Inspiration" reminder is logged after the save / death save it is
// about, as it already was for attacks. Run: node tests/brutal-reminder.test.js [app folder]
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
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };

  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    applyCharData({ version: 3, name: 'Ulf', level: '9', appliedLevel: 9, className: 'Barbarian', subClass: '', race: 'Human', hp: '90', maxHp: '90', ac: '15', speed: '30', hitDice: 'd12', autoHP: false,
      stats: { str: 18, dex: 14, con: 16, int: 8, wis: 10, cha: 8 }, saves: { str: true, con: true }, trackers: [],
      weapons: [{ id: 11, name: 'Greataxe', ability: 'str', dmgDice: '1d12', dmgType: 'Slashing', isProf: true, range: 'melee' }] });
    await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent);
    TT.foe = () => { S.enemies = []; $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[0]; e.hp = e.maxHp = 500; e.dist = 5; return e; };
    TT.swing = () => { const e = TT.foe(); const s = S.fx = S.fx || {}; s.on = s.on || {}; s.on['Reckless Attack'] = true; s.turn = {}; const m = TT.mark(); FX.attackWith(S.weapons[0], { target: e, keepTurn: true }); return { log: TT.log(m).join('\n'), spent: !!(s.turn || {}).brutal }; };
  });

  // ---------- 1. Brutal Strike ----------
  let r = await ev(() => { S.conditions = {}; return TT.swing(); });
  ok(/Brutal Strike/.test(r.log) && !/Advantage: .*Reckless/.test(r.log), 'no Disadvantage: Brutal Strike is used and Reckless Advantage given up (as before)', r);
  r = await ev(() => { S.conditions = { poisoned: true }; const x = TT.swing(); S.conditions = {}; return x; });
  ok(!/Brutal Strike/.test(r.log) && !r.spent, 'Poisoned (Disadvantage): Brutal Strike is not used and not spent for the turn', r);
  ok(/Advantage \(.*Reckless Attack.*\) and disadvantage \(.*[Pp]oison/.test(r.log), 'Poisoned: Reckless Attack\'s Advantage stays and cancels the Disadvantage (a straight roll)', r);
  r = await ev(() => { setMode('dis'); const x = TT.swing(); return Object.assign(x, { mode: rollMode }); });
  ok(!/Brutal Strike/.test(r.log) && /manual override/.test(r.log) && r.mode === 'normal', 'Disadvantage override: no Brutal Strike; the override is used by that roll, once', r);
  r = await ev(() => { setMode('adv'); const x = TT.swing(); return Object.assign(x, { mode: rollMode }); });
  ok(/Brutal Strike/.test(r.log) && r.mode === 'normal', 'Advantage override: Brutal Strike still used (no Disadvantage); the override is used once', r);

  // ---------- 2. The kept Heroic Inspiration reminder comes after its roll ----------
  r = await ev(() => {
    const realRandom = Math.random; Math.random = () => 0.2;   // every d20 is a 5
    try {
      const s = S.fx; s.heroic = true; s.spend = {}; s.spendHint = {};
      const out = {};
      let m = TT.mark(); const dc = 5 + saveBonus('dex') + 3; quickRoll('dex', true, null, dc); out.save = TT.log(m);
      s.spendHint = {}; S.deathSaves = { successes: 0, failures: 0 }; $('charHP').value = 0; m = TT.mark(); rollDeathSave(); out.death = TT.log(m);
      s.spendHint = {}; S.deathSaves = { successes: 0, failures: 0 }; $('charHP').value = 90; S.conditions = {};
      const e = TT.foe(); e.ac = 20; m = TT.mark(); FX.attackWith(S.weapons[0], { target: e, keepTurn: true }); out.attack = TT.log(m);
      out.heroic = s.heroic;
      return out;
    } finally { Math.random = realRandom; }
  });
  const order = (lines, head) => { const i = lines.findIndex(l => head.test(l)), k = lines.findIndex(l => /kept Heroic Inspiration/.test(l)); return { i, k, ok: i >= 0 && k > i }; };
  let o = order(r.save || [], /Dexterity Save/);
  ok(o.ok, 'a failed DEX save: its line first, then "kept Heroic Inspiration"', r.save);
  o = order(r.death || [], /Death Save/);
  ok(o.ok, 'a failed death save: its line first, then "kept Heroic Inspiration"', r.death);
  o = order(r.attack || [], /^⚔️/);
  ok(o.ok, 'a missed attack: still the attack first, then the reminder', r.attack);
  ok(r.heroic === true, 'Heroic Inspiration is kept (not spent) in "keep" mode', r.heroic);

  // a reminder with no roll line after it still reaches the log (at the end of the click)
  r = await ev(async () => { const m = TT.mark(); logAfterRollLine('🌟 orphan reminder'); const now = TT.log(m).length; await Promise.resolve(); return { now, after: TT.log(m) }; });
  ok(r.now === 0 && r.after.some(l => /orphan reminder/.test(l)), 'a reminder whose roll logs no line is still logged, right after', r);

  ok(!errs.length, 'no page or console errors', errs);
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
