// Leftovers of the Smother/ranges/holds thread: suffocation, damage that comes later, the Mantrap's hold, holds per target on the card.
// Run: node tests/grapple-suffocation-leftovers.test.js
//   1. a Rug of Smothering's Smother grapples instead of dealing damage; its 2d6 + 3 comes once, at the start of the held hero's
//      turn; "is suffocating" is read out (it was dropped); a Water Elemental's Whelm says so too
//   2. damage the SRD lists with the hit but that comes later is not rolled on the hit (Pit Fiend Bite, Stirge Proboscis)
//   3. a Mantrap's Engulf holds its target (Grappled, Blinded, Restrained, 4d6 Acid at the start of its turns), one at a time,
//      and lets go when the mantrap dies
//   4. a Hungry Sorrowsworn can't Claw while it holds someone; a hold for one target blocks that attack's button on the foe's card
//      while another hero is picked there (it was refused only once clicked)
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
    TT.sheet = race => applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race, hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [], choices: {} });
    TT.sheet('Human'); await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : typeof v === 'function' ? v : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.setup = foeName => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      S.conditions = {}; $('charHP').value = 400; saveNow();
      if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      $('newEnemyName').value = foeName; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.fearless = true; e.dist = 5;
      startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); return e;
    };
    TT.cond = k => isOn(S.conditions[k]);
    TT.condOf = (mid, k) => { const m = memberById(mid); return mid === P.activeId ? isOn(S.conditions[k]) : isOn(((m.data || {}).conditions || {})[k]); };
    TT.idx = (e, n) => e.attacks.findIndex(a => a.name === n);
    // the foe's attack on hero mid with every die at v (AC 1: it hits); the log and the HP that hero lost
    TT.hit = async (e, n, mid, v = 0.5) => { switchMember(mid); await settled(); TT.dice(v); $('charAC').value = 1;
      const hp = +$('charHP').value, m0 = TT.mark(); enemyAttack(e.id, TT.idx(e, n), mid); await settled(); TT.dice(null);
      const out = { log: TT.log(m0), lost: hp - +$('charHP').value }; switchMember(TT.bram); await settled(); $('charAC').value = 16; return out; };
    TT.ally = async () => { addAlly(); await settled(); const a = activeMember(); $('charName').value = 'Cass'; $('charHP').value = 300; $('charMaxHP').value = 300; $('charAC').value = 1; saveNow(); switchMember(TT.bram); await settled(); return a.id; };
  });
  const have = await ev(() => { const e = TT.setup('Mantrap'); return !!e.monster; });
  if (!have) console.log('SKIP the pack monsters: the private 2014 packs are not installed');

  // ---------- 1. Smother instead of damage; suffocating ----------
  let r = await ev(async () => {
    const out = {}, rug = TT.setup('Animated Rug of Smothering');
    out.hit = await TT.hit(rug, 'Smother', TT.bram);
    out.conds = ['grappled', 'blinded', 'restrained'].filter(k => TT.cond(k));
    // Bram's turn starts: the 2d6 + 3 of the hold, once (dice at 0.5: 4 + 4 + 3)
    TT.dice(0.5); const hp = +$('charHP').value, m0 = TT.mark(); TT.turnOf(TT.bram); await settled(); TT.dice(null);
    out.tick = { lost: hp - +$('charHP').value, log: TT.log(m0) };
    const w = TT.setup('Water Elemental'); TT.dice(0.01); const m1 = TT.mark(); Monsters.use(w.id, 'Whelm', [P.activeId]); await settled(); TT.dice(null);
    out.whelm = { log: TT.log(m1), held: TT.cond('grappled') };
    return out;
  });
  ok(r.hit.lost === 0 && /HIT/.test(r.hit.log) && /Smother gives the Grappled condition instead of dealing damage/.test(r.hit.log) && !/No damage listed/.test(r.hit.log), "a Rug of Smothering's Smother deals no damage on the hit: it grapples instead", r.hit);
  ok(r.conds.length === 3, 'Grappled, Blinded and Restrained', r.conds);
  ok(/is suffocating/.test(r.hit.log), '"is suffocating" is read out with the hit (it was dropped)', r.hit.log.slice(0, 500));
  ok(r.tick.lost === 11 && /still holds Bram/.test(r.tick.log), 'the 2d6 + 3 comes once, at the start of the held hero\'s turn', r.tick);
  ok(r.whelm.held && /is suffocating unless it can breathe water/.test(r.whelm.log) && /9 \(2d8\)/.test(r.whelm.log), "a Water Elemental's Whelm reads out the suffocating, and its 2d8 on the elemental's turns (by hand)", r.whelm.log.slice(0, 600));

  // ---------- 2. Damage that comes later is not rolled with the hit ----------
  r = await ev(async () => {
    const out = {};
    out.fiend = await TT.hit(TT.setup('Pit Fiend'), 'Bite', TT.bram);       // 3d6 + 8 at 0.5: 20; not + 6d6
    out.fiendPoisoned = TT.cond('poisoned');
    out.stirge = await TT.hit(TT.setup('Stirge'), 'Proboscis', TT.bram);    // 1d6 + 3: 7; not + 2d4
    out.goat = await TT.hit(TT.setup('Giant Goat'), 'Ram', TT.bram);        // a run-up's extra dice still gated as before: 1d6 + 3 = 7 without one
    return out;
  });
  ok(r.fiend.lost === 20 && /Damage: [^\n]*= \*?\*?20/.test(r.fiend.log) && !/poison = /.test(r.fiend.log.split('\n').find(l => /^Damage:/.test(l)) || ''), "a Pit Fiend's Bite: its 6d6 Poison is not rolled with the hit", [r.fiend.lost, r.fiend.log.slice(0, 400)]);
  ok(r.fiendPoisoned && /While Poisoned, the target can't regain Hit Points and takes 21 \(6d6\)/.test(r.fiend.log), 'its Poisoned and the 6d6 note stay', r.fiend.log.slice(0, 600));
  ok(r.stirge.lost === 7 && /2d4 Necrotic at the start of each of Stirge's turns/.test(r.stirge.log), "a Stirge's Proboscis: 1d6 + 3 on the hit, the 2d4 Necrotic comes at the start of its turns", [r.stirge.lost, r.stirge.log.slice(0, 400)]);
  ok(r.goat.lost === 7, 'a run-up attack is as before (no run-up, no extra dice)', r.goat.lost);

  // ---------- 3. The Mantrap's Engulf ----------
  if (have) {
    r = await ev(async () => {
      const out = {}, cass = await TT.ally(), e = TT.setup('Mantrap');
      out.hit = await TT.hit(e, 'Engulf', TT.bram); out.conds = ['grappled', 'blinded', 'restrained'].filter(k => TT.cond(k));
      out.escape = Monsters.pcActions().some(x => x.id === 'escape');
      TT.dice(0.5); const hp = +$('charHP').value; TT.turnOf(TT.bram); await settled(); TT.dice(null); out.tick = hp - +$('charHP').value;      // 4d6 at 0.5: 16
      TT.turnOf(e.id); out.other = await TT.hit(e, 'Engulf', cass); out.cassHeld = TT.condOf(cass, 'grappled');
      out.held = Monsters.attackWhy(e, e.attacks[TT.idx(e, 'Engulf')], TT.bram);
      e.hp = 0; Monsters.sweep(); await settled(); out.after = ['grappled', 'blinded', 'restrained'].filter(k => TT.cond(k));
      out.version = SRDEngine.content.packs().find(x => x.id === 'toa').version;
      if (S.combat.active) endCombat(); removeMember(cass); await settled(); out.left = P.members.length;
      return out;
    });
    ok(r.conds.length === 3 && /total cover/.test(r.hit.log), "a Mantrap's Engulf: Grappled, Blinded and Restrained (it gave none before), total cover read out", [r.conds, r.hit.log.slice(0, 500)]);
    ok(!r.escape, 'no escape check frees the target (no Escape grapple button)', r.escape);
    ok(r.tick === 16, 'its 4d6 Acid at the start of the trapped hero\'s turn', r.tick);
    ok(/can't attack: Engulf: it holds Bram with it and can't use it on another target/.test(r.other.log) && !r.cassHeld && r.held === null, 'one creature at a time: Engulf is refused on Cass while it holds Bram, allowed on Bram', [r.other.log.slice(0, 300), r.held]);
    ok(r.after.length === 0, 'the mantrap dies: Bram is free, Blinded and Restrained end too', r.after);
    ok(r.version >= 9, 'the toa pack carries version 9', r.version);
    ok(r.left === 1, 'cleanup: one hero again', r.left);
  }

  // ---------- 4. Hungry Sorrowsworn; a held target on the foe's card ----------
  if (have) {
    r = await ev(async () => {
      const out = {}, cass = await TT.ally();
      const s = TT.setup('Hungry Sorrowsworn'); out.sorrow = !!s.monster;
      if (out.sorrow) {
        out.sHit = await TT.hit(s, 'Claw', TT.bram); out.sHeld = TT.cond('grappled') && TT.cond('restrained');
        const claw = s.attacks[TT.idx(s, 'Claw')];
        out.sWhy = [Monsters.attackWhy(s, claw, TT.bram), Monsters.attackWhy(s, claw, cass), Monsters.attackWhy(s, s.attacks[TT.idx(s, 'Bite')], cass)];
      }
      // a hold for one target ("it cannot constrict another target"): its button on the foe's card, for the hero picked there
      const g = TT.setup('Giant Zombie Constrictor Snake'); out.snake = !!g.monster;
      if (out.snake) {
        await TT.hit(g, 'Constrict', TT.bram); out.gHeld = TT.cond('grappled');
        const btn = () => [...document.querySelectorAll('.bt-eatk button')].filter(x => /Constrict/.test(x.textContent)).map(x => x.className.includes('blocked'));
        Battle.enemyTarget = cass; Battle.render(); await settled(); out.btnCass = btn();
        Battle.enemyTarget = TT.bram; Battle.render(); await settled(); out.btnBram = btn();
      }
      if (S.combat.active) endCombat(); removeMember(cass); await settled();
      return out;
    });
    if (r.sorrow) ok(r.sHeld && /while it holds Bram/.test(r.sWhy[0] || '') && /while it holds Bram/.test(r.sWhy[1] || '') && r.sWhy[2] === null, "a Hungry Sorrowsworn can't Claw anyone while it holds Bram; its Bite is free", [r.sHeld, r.sWhy, r.sHit.log.slice(0, 200)]);
    if (r.snake) ok(r.gHeld && r.btnCass.length === 1 && r.btnCass[0] === true && r.btnBram[0] === false, "a constrictor holding Bram: its Constrict button on the foe's card is blocked with Cass picked, open with Bram", [r.gHeld, r.btnCass, r.btnBram]);
  }

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} FAILED` : 'all passed');
  await b.close(); process.exit(fails ? 1 : 0);
})();
