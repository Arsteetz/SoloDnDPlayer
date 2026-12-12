// A Grell Psychic's (pabtso) Tentacle grapples on every hit: the pack text had the Grappled condition after the save's "Failure:",
// so a made save left the hero free and a failed one only read it out as a note. Now: Grappled (escape DC 16) on the hit, Poisoned
// and Paralyzed on a failed DC 11 CON save (repeated at the end of each turn), and one target at a time.
// Run: node tests/grell-tentacle-grapple.test.js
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
  const have = await ev(() => { const e = TT.setup('Grell Psychic'); return !!e.monster; });
  if (!have) { console.log('SKIP: the private pabtso pack is not installed'); await b.close(); return; }

  // 1. a made save (d20 11 + 5 = 16 vs DC 11): Grappled all the same, no Poisoned or Paralyzed
  let r = await ev(async () => {
    const g = TT.setup('Grell Psychic'), out = await TT.hit(g, 'Tentacle', TT.bram, 0.5);
    out.conds = ['grappled', 'poisoned', 'paralyzed'].filter(k => TT.cond(k));
    out.esc = ((S.conditions.grappled || {}).mon || {}).escapeDC; return out;
  });
  ok(/HIT/.test(r.log) && r.lost > 0, 'the Tentacle hits for its 1d10 + 3 Piercing', r.lost);
  ok(/PASS|SUCCESS|vs DC 11/.test(r.log), 'the DC 11 CON save is rolled', r.log.slice(0, 400));
  ok(r.conds.join() === 'grappled', 'a made save: Grappled all the same, not Poisoned or Paralyzed', r.conds);
  ok(r.esc === 16 && /DC 16/.test(r.log), 'escape DC 16 (the Escape grapple button)', r.esc);
  ok(!/by hand[^\n]*Grappled condition/.test(r.log), 'the grapple is not left as a note', r.log);

  // 2. a failed save (d20 3 + 5 = 8): Grappled, Poisoned and Paralyzed; the save is repeated at the end of each turn
  r = await ev(async () => {
    const g = TT.setup('Grell Psychic'), out = await TT.hit(g, 'Tentacle', TT.bram, 0.1);
    out.conds = ['grappled', 'poisoned', 'paralyzed'].filter(k => TT.cond(k));
    out.rep = !!((S.conditions.poisoned || {}).mon || {}).rep;
    // the end of Bram's turn: the save is made (d20 19), Poisoned and Paralyzed end, the grapple stays
    TT.turnOf(TT.bram); TT.dice(0.9); const m1 = TT.mark(); nextTurn(); clearTimeout(autoTimer); await settled(); TT.dice(null);
    out.after = ['grappled', 'poisoned', 'paralyzed'].filter(k => TT.cond(k)); out.endLog = TT.log(m1);
    // one target at a time: while it holds Bram, the Tentacle can't go for another hero
    addAlly(); await settled(); const cass = activeMember().id; switchMember(TT.bram); await settled();
    out.other = Monsters.holdWhy(g, g.attacks[TT.idx(g, 'Tentacle')], cass); out.same = Monsters.holdWhy(g, g.attacks[TT.idx(g, 'Tentacle')], TT.bram);
    removeMember && removeMember(cass); await settled(); out.n = P.members.length;
    return out;
  });
  ok(r.conds.length === 3, 'a failed save: Grappled, Poisoned and Paralyzed', r.conds);
  ok(r.rep, 'the Poisoned save is repeated at the end of each turn', r.rep);
  ok(!/by hand/.test(r.log), 'nothing of it is left to do by hand', r.log);
  ok(r.after.join() === 'grappled', 'made at the end of its turn: Poisoned and Paralyzed end, still Grappled', [r.after, r.endLog.slice(0, 400)]);
  ok(/can't use it on another target/.test(r.other || '') && !r.same, 'one target at a time: refused on another hero while it holds Bram', [r.other, r.same]);
  ok(r.n === 1, 'cleanup: one hero again', r.n);

  const v = await ev(() => SRDEngine.content.packs().find(x => x.id === 'pabtso').version);
  ok(v >= 5, 'the pabtso pack carries version 5', v);
  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
