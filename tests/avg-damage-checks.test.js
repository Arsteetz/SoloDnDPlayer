// Average enemy damage and DC checks from the Play screen:
//   1. foeDice: rolled when the switch is off; the stat block's average (rounded down once) when on; a Critical Hit doubles the dice
//   2. an enemy weapon hit, a Critical Hit, your Resistance and your Concentration save with average damage
//   3. a monster's save ability (Fire Breath, half on a success) and a damage aura (Fire Aura) with average damage
//   4. a monster's own Concentration save after damage still rolls
//   5. the switch is on the combat bar and is kept in the party save
//   6. a check from the Play list against a DC: Success / Failure in the log, Advantage and Guidance still apply; no DC, no verdict
//   node tests/avg-damage-checks.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    window.TT = {};
    TT.hero = () => ({ version: 3, name: 'Rook', level: '5', appliedLevel: 5, className: '', subClass: '', race: 'Human', hp: '200', maxHp: '200', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.foe = name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); return S.enemies[S.enemies.length - 1]; };
    TT.rnd0 = Math.random;
    TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.seq = (list, rest = 0.999) => { let k = 0; Math.random = () => (k < list.length ? (list[k++] - 0.5) / 20 : rest); };   // the next d20s, then `rest`
    TT.turnTo = id => { clearTimeout(autoTimer); for (let i = 0; i < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); i++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.hp = () => parseInt($('charHP').value);
    TT.full = () => { $('charHP').value = $('charMaxHP').value; $('charTempHP').value = 0; };
    TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.mark = () => $('log').children.length;
    TT.fight = (names, dist = 5) => {
      if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; TT.full();
      P.autoMonsters = false; if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      const es = names.map(TT.foe); es.forEach(e => { e.fearless = true; });
      TT.rig(null); startCombat(); es.forEach(e => { e.dist = dist; }); clearTimeout(autoTimer);
      TT.turnTo(es[0].id);
      return es;
    };
    applyCharData(TT.hero()); S.weapons = []; S.effects = []; S.spells = []; S.trackers = [];
  });

  // ---------- 1. foeDice ----------
  let r = await ev(() => {
    const out = {};
    P.avgDamage = false; TT.rig(0.999); out.off = foeDice('2d8+4'); out.offCrit = foeDice('2d8+4', true);
    P.avgDamage = true; TT.rig(0.001); out.on = foeDice('2d8+4'); out.onCrit = foeDice('2d8+4', true); out.odd = foeDice('1d6+2'); out.neg = foeDice('1d4-1'); out.seven = foeDice('7d6'); out.flat = foeDice('3');
    TT.rig(null); P.avgDamage = false; return out;
  });
  ok(r.off.total === 20 && r.offCrit.total === 36, 'switch off: damage is rolled (2d8+4 at max = 20, crit 36)', [r.off, r.offCrit]);
  ok(r.on.total === 13 && /avg/.test(r.on.text), 'switch on: 2d8+4 is always 13, whatever the dice', r.on);
  ok(r.onCrit.total === 22 && /4d8/.test(r.onCrit.text), 'switch on: a Critical Hit doubles the dice (4d8+4 = 22)', r.onCrit);
  ok(r.odd.total === 5 && r.neg.total === 1 && r.seven.total === 24 && r.flat.total === 3, 'rounded down once, as stat blocks do (1d6+2 = 5, 1d4-1 = 1, 7d6 = 24, 3 = 3)', [r.odd.total, r.neg.total, r.seven.total, r.flat.total]);

  // ---------- 2. an enemy weapon attack ----------
  r = await ev(() => {
    const out = {}; P.avgDamage = true;
    const [e] = TT.fight(['Goblin Warrior'], 5); const ai = e.attacks.findIndex(a => /scimitar/i.test(a.name)); out.atk = e.attacks[ai] && e.attacks[ai].damage;
    let h0 = TT.hp(), m0 = TT.mark(); TT.seq([15, 15], 0.001); delete e._atk; enemyAttack(e.id, ai, P.activeId); out.hit = { took: h0 - TT.hp(), log: TT.log(m0) };
    TT.full(); h0 = TT.hp(); m0 = TT.mark(); TT.seq([20, 20], 0.001); delete e._atk; enemyAttack(e.id, ai, P.activeId); out.crit = { took: h0 - TT.hp(), log: TT.log(m0) };
    // Resistance to Slashing (as a spell would give it)
    const res0 = SpellFX.resist; SpellFX.resist = () => ['slashing'];
    TT.full(); h0 = TT.hp(); m0 = TT.mark(); TT.seq([15, 15], 0.999); delete e._atk; enemyAttack(e.id, ai, P.activeId); out.res = { took: h0 - TT.hp(), log: TT.log(m0) };
    TT.full(); h0 = TT.hp(); TT.seq([20, 20], 0.999); delete e._atk; enemyAttack(e.id, ai, P.activeId); out.resCrit = h0 - TT.hp();
    SpellFX.resist = res0;
    // Concentration: a save of DC 10 after the hit
    TT.full(); S.concentration = { spell: 'Bless', rounds: 10, conds: [] }; m0 = TT.mark(); TT.seq([15, 15, 15], 0.5); delete e._atk; enemyAttack(e.id, ai, P.activeId); out.conc = TT.log(m0);
    S.concentration = null; S.effects = [];
    // switched off again: rolled
    P.avgDamage = false; TT.full(); h0 = TT.hp(); TT.seq([15, 15], 0.999); delete e._atk; enemyAttack(e.id, ai, P.activeId); out.rolled = h0 - TT.hp();
    TT.rig(null); return out;
  });
  ok(r.atk && r.atk[0].dice.replace(/\s/g, '') === '1d6+2', 'set-up: the Goblin Warrior scimitar deals 1d6+2', r.atk);
  ok(r.hit.took === 5 && /\(avg\) slashing = 5/.test(r.hit.log), 'a hit deals the average 5 (dice rigged to 1s), shown as the average in the log', r.hit);
  ok(r.crit.took === 9 && /CRITICAL HIT/.test(r.crit.log) && /2d6 \+2 \(avg\)/.test(r.crit.log), 'a Critical Hit deals 2d6+2 average = 9', r.crit);
  ok(r.res.took === 2 && /Resistance to slashing/.test(r.res.log), 'your Resistance halves the average (5 becomes 2), dice rigged high do not change it', r.res);
  ok(r.resCrit === 4, 'Resistance on a Critical Hit: 9 becomes 4', r.resCrit);
  ok(/Concentration save\*?\*? \(Bless\)/.test(r.conc) && /vs DC 10/.test(r.conc), 'your Concentration save follows the average damage (DC 10)', r.conc);
  ok(r.rolled === 8, 'switched off, the hit is rolled again (dice rigged high: 6+2 = 8)', r.rolled);

  // ---------- 3. a save ability and a damage aura ----------
  r = await ev(() => {
    const out = {}; P.avgDamage = true;
    let [e] = TT.fight(['Red Dragon Wyrmling'], 10); const fb = Monsters.abilities(e).find(a => /Fire Breath/.test(a.name)); out.dice = fb && fb.fail.eff.damage.map(d => d.dice);
    let h0 = TT.hp(), m0 = TT.mark(); TT.seq([1, 1], 0.999); Monsters.use(e.id, 'Fire Breath', [P.activeId]); out.fail = { took: h0 - TT.hp(), log: TT.log(m0) };
    e.uses = {}; delete e._atk; TT.full(); h0 = TT.hp(); TT.seq([20, 20], 0.001); Monsters.use(e.id, 'Fire Breath', [P.activeId]); out.made = h0 - TT.hp();
    [e] = TT.fight(['Azer Sentinel'], 5); h0 = TT.hp(); m0 = TT.mark(); TT.rig(0.999); nextTurn(); clearTimeout(autoTimer); out.aura = { took: h0 - TT.hp(), log: TT.log(m0) };
    endCombat(); S.enemies = []; TT.rig(null); P.avgDamage = false; return out;
  });
  ok(r.dice && r.dice.join() === '7d6', 'set-up: Fire Breath deals 7d6', r.dice);
  ok(r.fail.took === 24 && /= \*?\*?24/.test(r.fail.log.replace(/\s+/g, ' ')), 'a failed save takes the average 24 (dice rigged high)', r.fail);
  ok(r.made === 12, 'a made save takes half the average (12)', r.made);
  ok(r.aura.took === 5 && /Fire Aura/.test(r.aura.log), "the Azer's Fire Aura deals the average 5 (1d10, dice rigged high)", r.aura);

  // ---------- 4. a monster's Concentration save still rolls ----------
  r = await ev(() => {
    P.avgDamage = true; const [e] = TT.fight(['Cultist Fanatic'], 30); e.hp = e.maxHp = 300;
    TT.seq([2], 0.5); Monsters.use(e.id, 'Hold Person', [P.activeId]); const held = Object.keys(S.conditions).join();
    TT.seq([1], 0.5); const m0 = TT.mark(); logMsg(damageEnemy(e, 40)); const out = { held, log: TT.log(m0), conc: e.conc || null, conds: Object.keys(S.conditions).join() };
    endCombat(); S.enemies = []; S.conditions = {}; TT.rig(null); P.avgDamage = false; return out;
  });
  ok(r.held === 'paralyzed' && /DC 20/.test(r.log) && r.conc === null && r.conds === '', "a monster's Concentration save (DC 20 from 40 damage) is rolled and can fail with the switch on", r);

  // ---------- 5. the switch: combat bar and party save ----------
  r = await ev(async () => {
    const out = {}; if (Battle.classic === false && S.combat.active) endCombat(); renderPlay(); await settled();
    const box = $('avgDamage'); out.there = !!box; out.checked0 = box && box.checked;
    box.click(); await settled(); out.after = P.avgDamage; out.stored = JSON.parse(localStorage.getItem('soloDndParty') || '{}').avgDamage;
    return out;
  });
  ok(r.there && r.checked0 === false, 'the 📊 Average enemy damage switch is on the combat bar, off by default', r);
  ok(r.after === true && r.stored === true, 'ticking it turns it on and saves it with the party', r);
  await p.reload(); await settled(p);
  r = await ev(() => ({ on: P.avgDamage, checked: $('avgDamage') && $('avgDamage').checked, exp: !!JSON.parse(JSON.stringify(partyWithLog())).avgDamage }));
  ok(r.on === true && r.checked && r.exp, 'after a reload it is still on and ticked, and it is in the party export', r);

  // ---------- 6. checks against a DC ----------
  r = await ev(async () => {
    window.TT = window.TT || {}; const mark = () => $('log').children.length, log = f => [...$('log').children].slice(f).map(x => x.textContent).join('\n');
    const seq = list => { const r0 = Math.random; let k = 0; Math.random = () => (k < list.length ? (list[k++] - 0.5) / 20 : 0.999); return () => { Math.random = r0; }; };
    const pick = v => { const s = $('checkSelect'); s.value = v; s.dispatchEvent(new Event('change')); };
    const out = {}; S.skills = { athletics: true }; S.effects = []; refreshSheet(); renderPlay(); await settled();
    out.bonus = skillTotal('athletics').total; out.dcBox = !!$('checkDC');
    $('checkDC').value = '12'; let m0 = mark(), undo = seq([15, 15]); pick('skill:athletics'); undo(); out.pass = log(m0);
    m0 = mark(); undo = seq([2, 2]); pick('skill:athletics'); undo(); out.fail = log(m0);
    m0 = mark(); undo = seq([10, 10]); pick('abil:str'); undo(); out.raw = log(m0);
    // Advantage (forced) and Guidance (+1d4 on checks)
    S.effects = [{ name: 'Guidance', mods: { checkBonusDice: '1d4' } }]; setMode('adv');
    m0 = mark(); undo = seq([3, 18]); pick('skill:athletics'); undo(); out.adv = log(m0);
    S.effects = []; $('checkDC').value = ''; m0 = mark(); undo = seq([10, 10]); pick('skill:athletics'); undo(); out.none = log(m0);
    out.reset = $('checkSelect').value; return out;
  });
  ok(r.dcBox, 'a DC box sits beside the checks list', r.dcBox);
  ok(/Athletics Check/.test(r.pass) && new RegExp(`Success\\D*${15 + r.bonus} vs DC 12`).test(r.pass), 'a check that meets the DC logs Success', r.pass);
  ok(new RegExp(`Failure\\D*${2 + r.bonus} vs DC 12`).test(r.fail), 'a check below the DC logs Failure', r.fail);
  ok(/Strength Check/.test(r.raw) && /Failure: 10 vs DC 12/.test(r.raw), 'a raw ability check is scored too', r.raw);
  ok(/Advantage/.test(r.adv) && /Guidance/.test(r.adv) && /\[3,18\]/.test(r.adv) && /Success/.test(r.adv), 'Advantage and Guidance apply to a DC check (the shared d20 Test)', r.adv);
  ok(!/Success|Failure/.test(r.none) && /Athletics Check/.test(r.none), 'with no DC the check is rolled as before, no verdict', r.none);
  ok(r.reset === '', 'the list goes back to "Roll a check…"', r.reset);

  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
