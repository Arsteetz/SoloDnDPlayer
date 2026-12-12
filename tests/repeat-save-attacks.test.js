// A save repeated "at the end of each of its turns" in a sentence of its own is the app's: a pack attack written "...save or has the
// Paralyzed condition for 1 minute. It repeats the save at the end of each of its turns..." (a Maurezhi's Claw) was read out whole
// as a by-hand note, and a "Failure:" text (a Meenlock's Claw) kept that sentence as a note. A Carrion Stalker's Stinger (rhw)
// calls for its DC 13 CON save: Poisoned on a failure, the infestation read out.
// Run: node tests/repeat-save-attacks.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [], choices: {} });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.setup = foeName => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      S.conditions = {}; $('charHP').value = 400; saveNow();
      if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      $('newEnemyName').value = foeName; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.fearless = true; e.dist = 5;
      startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); return e;
    };
    TT.cond = k => isOn(S.conditions[k]);
    TT.idx = (e, n) => e.attacks.findIndex(a => a.name === n);
    TT.hit = async (e, n, mid, v) => { switchMember(mid); await settled(); TT.dice(v); $('charAC').value = 1;
      const hp = +$('charHP').value, m0 = TT.mark(); enemyAttack(e.id, TT.idx(e, n), mid); await settled(); TT.dice(null);
      const out = { log: TT.log(m0), lost: hp - +$('charHP').value }; switchMember(TT.bram); await settled(); $('charAC').value = 16; return out; };
  });
  const ids = await ev(() => { const r = {}; ['Maurezhi', 'Meenlock', 'Carrion Stalker', 'Tlincalli'].forEach(n => { r[n] = !!TT.setup(n).monster; }); endCombat(); return r; });
  if (!Object.values(ids).every(Boolean)) { console.log('SKIP: a private pack is not installed', JSON.stringify(ids)); await b.close(); return; }
  const conds = ['poisoned', 'paralyzed'];
  // a hit (d20 3 + 6 vs AC 1) whose save fails (d20 3 + 2), then the end of Bram's turn with the save made (d20 19)
  const fight = (name, atk) => ev(async (name, atk, conds) => {
    const e = TT.setup(name), out = await TT.hit(e, atk, TT.bram, 0.1);
    out.on = conds.filter(k => TT.cond(k)); out.rep = conds.filter(k => ((S.conditions[k] || {}).mon || {}).rep).map(k => S.conditions[k].mon.rep.mode);
    TT.turnOf(TT.bram); TT.dice(0.9); const m1 = TT.mark(); nextTurn(); clearTimeout(autoTimer); await settled(); TT.dice(null);
    out.after = conds.filter(k => TT.cond(k)); out.endLog = TT.log(m1); return out;
  }, name, atk, conds);

  // 1. the packs' short form: "DC 12 CON save or has the Paralyzed condition for 1 minute. It repeats the save ..."
  let r = await fight('Maurezhi', 'Claw');
  ok(/HIT/.test(r.log) && /DC 12/.test(r.log), 'Maurezhi Claw: a hit and its DC 12 CON save', r.log.slice(0, 300));
  ok(r.on.join() === 'paralyzed' && r.rep.join() === 'each', 'a failed save: Paralyzed, repeated at the end of each turn', [r.on, r.rep]);
  ok(!/by hand|repeats the save/i.test(r.log), 'nothing is read out by hand', r.log);
  ok(!r.after.length, 'the save made at the end of Bram\'s turn ends it', [r.after, r.endLog.slice(0, 300)]);

  // 2. a "Failure:" text: the repeat sentence is not a note either
  r = await fight('Meenlock', 'Claw');
  ok(r.on.join() === 'paralyzed' && r.rep.join() === 'each', 'Meenlock Claw: Paralyzed, repeated at the end of each turn', [r.on, r.rep]);
  ok(!/by hand|repeats the save/i.test(r.log), 'Meenlock Claw: no by-hand note', r.log);
  ok(!r.after.length, 'Meenlock Claw: the made save ends it', r.after);

  // 3. what the app doesn't do stays a note: a Tlincalli's "fails the save by 5 or more" Paralyzed
  r = await fight('Tlincalli', 'Sting');
  ok(r.on.includes('poisoned') && /fails the save by 5 or more/.test(r.log) && !/repeats the save/.test(r.log), 'Tlincalli Sting: Poisoned; the fail-by-5 note stays, the repeat is the app\'s', r.log);

  // 4. Carrion Stalker's Stinger: DC 13 CON save or Poisoned (no repeat: it lasts), the infestation read out
  r = await fight('Carrion Stalker', 'Stinger');
  ok(/DC 13/.test(r.log) && r.on.join() === 'poisoned' && !r.rep.length, 'Carrion Stalker Stinger: a failed DC 13 CON save, Poisoned', [r.on, r.rep, r.log.slice(0, 300)]);
  ok(/infested/.test(r.log) && /24 hours/.test(r.log), 'the infestation is read out', r.log);
  ok(r.after.join() === 'poisoned', 'Poisoned stays after Bram\'s turn (no repeated save)', r.after);
  r = await ev(async () => { const e = TT.setup('Carrion Stalker'), out = await TT.hit(e, 'Stinger', TT.bram, 0.95); out.on = TT.cond('poisoned'); return out; });
  ok(!r.on && /DC 13/.test(r.log), 'a made save: not Poisoned', r.log.slice(0, 300));
  const v = await ev(() => SRDEngine.content.packs().find(x => x.id === 'rhw').version);
  ok(v >= 3, 'the rhw pack carries version 3', v);

  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
