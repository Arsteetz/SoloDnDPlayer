// A run-up's extra damage, an Auto ally standing up, and "save or take damage" on a hit.
// Run: node tests/charge-standup.test.js
//   1. the packs' "moved at least 20 ft straight toward ... takes an extra 7 (2d6)": rolled after the run-up, not without it
//      (the SRD's own listed extra dice still roll once; 1d8 Necrotic beside a 1d8 run-up is always rolled)
//   2. an Auto ally that stands up from Prone has spent half its Speed
//   3. "DC 16 CON save or take 16 (3d10) Poison damage": the damage is dealt on a failed save, once per turn when the text says so
//   4. a save-based feature (Breath Weapon) pressed with no target is refused and keeps its use
//   5. the Passives list shows each of a Baabaa's three Variable Traits
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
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
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };   // 0.99: every die is its highest face
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // the foe's turn, having moved `moved` ft; stunned: the hero fails Strength and Dexterity saves
    TT.setup = (foeName, moved, conds) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      S.conditions = conds || {}; $('charHP').value = 400; saveNow();
      const e = TT.foe(foeName); e.dist = 5; startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id);
      e._mv = { key: `${S.combat.round}:${S.combat.turn}`, moved, dashed: false }; return e;
    };
    // one max-roll hit (a Critical Hit: the attack's dice twice, each at its highest face); returns the log and the HP lost
    TT.hit = async (e, name) => { const m0 = TT.mark(), hp = +$('charHP').value; TT.dice(0.99); try { enemyAttack(e.id, e.attacks.findIndex(a => a.name === name), TT.bram); await settled(); } finally { TT.dice(null); } return { log: TT.log(m0), lost: hp - +$('charHP').value }; };
  });

  // ---------- 1. the run-up's extra dice ----------
  let r = await ev(async () => {
    const out = {}, stun = () => ({ stunned: { source: 'manual' } });
    out.ox = await TT.hit(TT.setup('Giant Ox', 20, stun()), 'Gore'); out.oxProne = isOn(S.conditions.prone);   // crit: 4d6+6 = 30, +4d6 = 24
    out.oxNear = await TT.hit(TT.setup('Giant Ox', 15, stun()), 'Gore'); out.oxNearProne = isOn(S.conditions.prone);
    out.rothe = await TT.hit(TT.setup('Deep Rothé', 20), 'Gore');                                   // 2d6+4 = 16, +4d6 = 24
    out.boar = await TT.hit(TT.setup('Boar', 20, stun()), 'Gore');                                  // SRD: listed extra, 2d6+1 = 13, +2d6 = 12
    out.boarNear = await TT.hit(TT.setup('Boar', 0, stun()), 'Gore');
    out.bru = await TT.hit(TT.setup('Brusipha', 0), 'Gore');                                        // 2d8+4 = 20, +2d8 necrotic = 16, no run-up
    out.bruRun = await TT.hit(TT.setup('Brusipha', 10), 'Gore');                                    // +2d8 piercing = 16
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.ox.lost === 54 && /\(run-up\)/.test(r.ox.log) && r.oxProne && !/by hand/.test(r.ox.log), 'a Giant Ox that ran 20 ft: Gore rolls the extra 2d6 Piercing and the hero saves or falls Prone', [r.ox.lost, r.ox.log]);
  ok(r.oxNear.lost === 30 && !/run-up/.test(r.oxNear.log) && !r.oxNearProne, 'a Giant Ox that ran 15 ft: no extra dice, no save', [r.oxNear.lost, r.oxNear.log.slice(0, 400)]);
  ok(r.rothe.lost === 40 && !/by hand/.test(r.rothe.log), 'a Deep Rothé (extra damage only, no save) rolls it after the run-up', [r.rothe.lost, r.rothe.log.slice(0, 300)]);
  ok(r.boar.lost === 25 && !/run-up/.test(r.boar.log) && r.boarNear.lost === 13, "the SRD Boar's listed extra dice roll once after a run-up and not without one", [r.boar.lost, r.boarNear.lost, r.boar.log.slice(0, 300)]);
  ok(r.bru.lost === 36 && /necrotic/i.test(r.bru.log) && r.bruRun.lost === 52, "Brusipha's 1d8 Necrotic always rolls; the run-up adds 1d8 Piercing", [r.bru.lost, r.bruRun.lost, r.bruRun.log.slice(0, 300)]);

  // ---------- 2. an Auto ally stands up ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat(); S.enemies = []; const e = TT.foe('Goblin Warrior'); e.dist = 5;
    P.members.forEach(m => { m.control = 'auto'; }); startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.bram); clearTimeout(autoTimer);
    S.conditions = { prone: { source: 'manual' } }; S.targetId = e.id; const t = Battle.turn(); t.move = 0;
    const m0 = TT.mark(); autoPCTurn(); await settled(); clearTimeout(autoTimer);
    out.log = TT.log(m0); out.prone = isOn(S.conditions.prone); out.move = Battle.turn().move; out.left = Battle.moveLeft(); out.runFrom = Battle.turn().runFrom;
    // not Prone: nothing is charged
    TT.turnOf(e.id); TT.turnOf(TT.bram); clearTimeout(autoTimer); S.conditions = {}; autoPCTurn(); await settled(); clearTimeout(autoTimer); out.plain = Battle.turn().move;
    P.members.forEach(m => { m.control = 'player'; }); endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(!r.prone && /stands up/.test(r.log) && r.move === 15 && r.left === 15 && r.runFrom === 15, 'an Auto ally that stands up has used 15 of its 30 ft', r);
  ok(r.plain === 0, 'an Auto ally that was not Prone is charged nothing', r.plain);

  // ---------- 3. "save or take damage" on a hit ----------
  r = await ev(async () => {
    const out = {};
    let e = TT.setup('Green Abishai', 0, { stunned: { source: 'manual' } }); S.conditions = {}; 
    const sv = window.pcSaveRoll; let fail = true; window.pcSaveRoll = (...a) => Object.assign(sv(...a), { ok: !fail });   // the save fails (or passes) whatever the d20 shows
    try {
      out.ab = await TT.hit(e, 'Fiendish Claw'); out.abPoisoned = isOn(S.conditions.poisoned);   // crit 4d8+3 = 35, save damage 3d10 = 30 (not doubled), halved by Dwarven Resilience
      fail = false; S.conditions = {}; out.abOk = await TT.hit(TT.setup('Green Abishai', 0), 'Fiendish Claw'); out.abOkPoisoned = isOn(S.conditions.poisoned);
      fail = true; e = TT.setup('Firegaunt', 0); out.maul1 = await TT.hit(e, 'Heated Maul'); out.maul2 = await TT.hit(e, 'Heated Maul');   // 6d10+7 = 67, +3d6+3d6 = 36 once per turn
      out.ram = await TT.hit(TT.setup('Ramius', 0), 'Longsword');                              // an evil target only: a note, as before
    } finally { window.pcSaveRoll = sv; }
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.ab.lost === 50 && r.abPoisoned && /Failed save: .*poison/i.test(r.ab.log) && /Resistance/.test(r.ab.log), "a Green Abishai's claw: a failed save deals 3d10 Poison (halved for a Dwarf) and Poisons", [r.ab.lost, r.ab.log.slice(0, 600)]);
  ok(r.abOk.lost === 35 && !r.abOkPoisoned, 'a made save: no Poison damage, not Poisoned', [r.abOk.lost, r.abOk.log.slice(0, 400)]);
  ok(r.maul1.lost === 103 && r.maul2.lost === 67 && !/save/i.test(r.maul2.log.replace(/Heated Maul/g, '')), "a Firegaunt's maul erupts once per turn: Fire and Necrotic on the first hit only", [r.maul1.lost, r.maul2.lost, r.maul1.log.slice(0, 500), r.maul2.log.slice(0, 300)]);
  ok(r.ram.lost === 22 && /evil creature/.test(r.ram.log), "Ramius's sword (an evil target only) stays a note: no Radiant damage dealt", [r.ram.lost, r.ram.log.slice(0, 500)]);

  // ---------- 4. a save-based feature with no target; 5. the Passives list ----------
  r = await ev(async () => {
    const out = {}, sheet = race => applyCharData({ version: 3, name: 'Dax', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race, hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    if (S.combat.active) endCombat(); S.enemies = []; S.targetId = null;
    sheet('Dragonborn'); await TT.run(() => syncFeatures()); saveNow();
    const card = () => S.trackers.find(t => t.name === 'Breath Weapon'); out.card = !!card();
    let m0 = TT.mark(); useFeature(card().id); await settled(); out.none = TT.log(m0); out.usedNone = card().used;
    const sc = window.startCombat; window.startCombat = () => {};      // no surprise-strike fight
    try { const e = TT.foe('Goblin Warrior'); S.targetId = e.id; m0 = TT.mark(); useFeature(card().id); await settled(); out.aimed = TT.log(m0); out.usedAimed = card().used; } finally { window.startCombat = sc; }
    S.enemies = []; S.targetId = null;
    out.packs = SRDEngine.content.packs().some(x => x.id === '3p-svac-baabaa');
    if (out.packs) { sheet('Baabaa'); S.choices = Object.assign(S.choices || {}, { 'Variable Trait (1st)': 'Counting Sheep', 'Variable Trait (2nd)': 'Wake Up', 'Variable Trait (3rd)': 'Wooly Coat' }); await TT.run(() => syncFeatures()); saveNow(); TT.foe('Goblin Warrior'); startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.bram); Battle.setFilter('passive'); await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
      out.traits = [...document.querySelectorAll('.bt-act')].map(x => x.dataset.uid).filter(u => /Variable Trait/.test(u)); Battle.setFilter('all'); endCombat(); }
    return out;
  });
  ok(r.card && /Can't use Breath Weapon: no target/.test(r.none) && r.usedNone === 0, 'Breath Weapon with no target is refused and keeps its use', [r.none, r.usedNone]);
  ok(/DEX save/i.test(r.aimed) && r.usedAimed === 1, 'with a target it rolls the save and spends the use', [r.aimed.slice(0, 300), r.usedAimed]);
  if (!r.packs) console.log('SKIP the Passives list: the private Baabaa pack is not installed');
  else ok(r.traits.includes('p:Variable Trait (3rd)') && !r.traits.includes('p:Variable Trait (1st)'), 'the Passives list shows a third Variable Trait that has no button (the first two have their own cards)', r.traits);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
