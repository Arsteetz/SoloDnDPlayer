// A Cloaker's Attach (SRD 5.2.1) was only read out "by hand": nothing was applied. Now a hit gives the hero the Attached state (the
// app's own, shown as a chip) with Blinded, which ends with it; the Attach is for that hero only; damage dealt to the cloaker is split
// with the hero (half each, rounded down); the hero or an ally within 5 ft can use an action on a DC 14 Strength (Athletics) check to
// pull it off (the Detach button); and it ends when the cloaker is out of the fight or the fight ends. Other attachers (a Stirge's):
// tests/attachers.test.js.
// Run: node tests/cloaker-attach.test.js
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
  const conds = () => ['attached', 'blinded'].filter(k => TT.cond(k));
  await ev(() => { TT.attach = async () => { const c = TT.setup('Cloaker'); c.hp = c.maxHp = 91; const out = await TT.hit(c, 'Attach', TT.bram, 0.5); return { c, out }; }; });

  // 1. the hit: Attached and Blinded, the detach DC and the split read from the text, nothing left by hand
  let r = await ev(async () => { const { out } = await TT.attach(); const a = S.conditions.attached || {};
    return { log: out.log, lost: out.lost, conds: ['attached', 'blinded'].filter(k => TT.cond(k)), dc: (a.mon || {}).detachDC, share: (a.mon || {}).share, link: ((S.conditions.blinded || {}).mon || {}).link,
      btn: (Monsters.pcActions().find(x => x.id === 'detach') || {}).name, chip: $('playerConditions').textContent }; });
  ok(/HIT/.test(r.log) && r.lost > 0, 'the Attach hits for its 3d6 + 3 Piercing', r.lost);
  ok(r.conds.join() === 'attached,blinded', 'Attached and Blinded', r.conds);
  ok(r.link === 'attached', 'Blinded hangs on the attach', r.link);
  ok(r.dc === 14 && r.share === 1 && /DC 14/.test(r.log) && /split/.test(r.log), 'detach DC 14 and the damage split are told in the log', [r.dc, r.share]);
  ok(!/by hand/.test(r.log), 'nothing of it is left to do by hand', r.log);
  ok(r.btn === 'Detach Cloaker', 'a Detach button on the hero', r.btn);
  ok(/Attached \(Cloaker\)/.test(r.chip), 'the chip names the cloaker', r.chip);

  // 2. one target: while it is on Bram its Attach can't go for anyone else; its Tail can
  r = await ev(async () => {
    const c = S.enemies[S.enemies.length - 1]; addAlly(); await settled(); TT.cass = activeMember().id; switchMember(TT.bram); await settled();
    return { other: Monsters.holdWhy(c, c.attacks[TT.idx(c, 'Attach')], TT.cass), same: Monsters.holdWhy(c, c.attacks[TT.idx(c, 'Attach')], TT.bram), tail: Monsters.holdWhy(c, c.attacks[TT.idx(c, 'Tail')], TT.cass) };
  });
  ok(/attached to Bram and can't use it on another target/.test(r.other || '') && !r.same && !r.tail, 'Attach is refused on Cass while it is on Bram; Tail is not', r);

  // 2b. on its next turn (played automatically) with Cass as its pick, its Attach still goes for Bram and its Tails for Cass
  r = await ev(async () => {
    const c = S.enemies[S.enemies.length - 1]; TT.turnOf(TT.bram); TT.turnOf(c.id); const m0 = TT.mark(); $('charAC').value = 1; TT.dice(0.5);
    Monsters.routine(c, TT.idx(c, 'Attach'), P.members, TT.cass); await settled(); TT.dice(null); switchMember(TT.bram); await settled(); $('charAC').value = 16;
    return { log: TT.log(m0) };
  });
  ok(/Attach → Bram/.test(r.log) && !/Attach → Ally/.test(r.log) && /Tail → Ally/.test(r.log), 'its own turn: Attach at Bram, Tail at Cass', r.log.split('\n').filter(l => /→/.test(l)));

  // 3. damage to the cloaker is split: 15 → 7 for it, 7 for Bram, with Cass on screen (the screen stays on Cass); 1 → 0 and 0
  r = await ev(async () => {
    const c = S.enemies[S.enemies.length - 1]; switchMember(TT.cass); await settled();
    const hp0 = c.hp, b0 = memberHP(memberById(TT.bram)).hp, m0 = TT.mark(); logMsg(damageEnemy(c, 15)); await settled();
    const one = c.hp; damageEnemy(c, 1); await settled();
    return { foe: hp0 - one, bram: b0 - memberHP(memberById(TT.bram)).hp, one: one - c.hp, screen: P.activeId === TT.cass, log: TT.log(m0) };
  });
  ok(r.foe === 7 && r.bram === 7, '15 damage: the cloaker takes 7 and Bram takes 7', r);
  ok(r.one === 0, '1 damage: the cloaker takes none', r.one);
  ok(r.screen, 'Cass stays on screen', r.screen);

  // 4. Cass, off the grid, says yes to "within 5 feet?" and pulls it off Bram (d20 19 + 3): Attached and Blinded end on Bram
  r = await ev(async () => {
    const a = Monsters.pcActions().find(x => x.id === `detach:${TT.bram}`), m0 = TT.mark(); TT.dice(0.9); const done = Monsters.pcAct(`detach:${TT.bram}`); TT.dice(null); await settled();
    const bc = memberById(TT.bram).data.conditions || {}; switchMember(TT.bram); await settled();
    return { name: a && a.name, done, left: ['attached', 'blinded'].filter(k => isOn(bc[k])), log: TT.log(m0) };
  });
  ok(r.name === 'Detach Cloaker from Bram', 'Cass has a "Detach Cloaker from Bram" button', r.name);
  ok(r.done && !r.left.length && /pulls Cloaker off Bram/.test(r.log), 'a made check ends Attached and Blinded on Bram', r);

  // 5. Bram's own try: a failed check (d20 2) keeps it on, a made one (d20 19) takes it off
  r = await ev(async () => {
    await TT.attach(); const m0 = TT.mark(); TT.dice(0.05); Monsters.pcAct('detach'); TT.dice(null); const after1 = ['attached', 'blinded'].filter(k => TT.cond(k));
    TT.dice(0.9); Monsters.pcAct('detach'); TT.dice(null); await settled();
    return { after1, after2: ['attached', 'blinded'].filter(k => TT.cond(k)), log: TT.log(m0) };
  });
  ok(r.after1.join() === 'attached,blinded' && /stays attached/.test(r.log), 'a failed check: still Attached and Blinded', r.after1);
  ok(!r.after2.length, 'a made check: free, and no longer Blinded', r.after2);

  // 6. it ends with the cloaker (dropped to 0), with the fight, and when it lets go
  r = await ev(async () => {
    let { c } = await TT.attach(); c.hp = 1; damageEnemy(c, 40); await settled(); const dead = ['attached', 'blinded'].filter(k => TT.cond(k));
    ({ c } = await TT.attach()); endCombat(); await settled(); const over = ['attached', 'blinded'].filter(k => TT.cond(k));
    await TT.attach(); setCondition('attached', false); await settled(); const chip = ['attached', 'blinded'].filter(k => TT.cond(k));      // ✕ on the chip: it lets go
    return { dead, over, chip };
  });
  ok(!r.dead.length, 'the cloaker is defeated: Attached and Blinded end', r.dead);
  ok(!r.over.length, 'the fight is over: Attached and Blinded end', r.over);
  ok(!r.chip.length, 'it lets go (✕ on the Attached chip): Blinded ends too', r.chip);

  // 7. a Stirge attaches too, with no Blinded (its own rules: tests/attachers.test.js)
  r = await ev(async () => { const s = TT.setup('Stirge'); const out = await TT.hit(s, 'Proboscis', TT.bram, 0.5); return { conds: ['attached', 'blinded'].filter(k => TT.cond(k)), log: out.log }; });
  ok(r.conds.join() === 'attached' && !/by hand/.test(r.log), 'Stirge: Attached, not Blinded, nothing by hand', r);

  // 8. no Detach button without an attach; the party is one again
  r = await ev(async () => { if (S.combat.active) endCombat(); removeMember && removeMember(TT.cass); await settled(); return { n: P.members.length, btns: Monsters.pcActions().filter(x => /^detach/.test(x.id)).length }; });
  ok(r.n === 1 && r.btns === 0, 'cleanup: one hero, no Detach button', r);
  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
