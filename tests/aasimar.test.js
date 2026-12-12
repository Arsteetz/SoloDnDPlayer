// The Aasimar species from the private Player's Handbook pack (gap analysis: backgrounds and species row).
//   1. the pack adds it without a problem and the sheet tables list it, with its trackers
//   2. a level 3 Aasimar: Resistance to Necrotic and Radiant, Darkvision, the Light cantrip (Light Bearer)
//   3. Healing Hands heals PB d4s once per Long Rest
//   4. Celestial Revelation: the form is picked, Necrotic Shroud frightens a foe that fails, the PB rider is
//      Necrotic once per turn and stops when the transformation ends; Inner Radiance burns at the end of the turn
//      The save DC is 8 + PB + CHA, also with a negative modifier
//   5. a save spell gets the extra damage only when it damages; Inner Radiance burns an ally within 10 ft on the map
//   6. the PB rider goes on the first Fire Bolt of a turn and the first Magic Missile dart only
//   7. Healing Hands is not maximized by a level 17 Life Cleric's Supreme Healing (sheet and engine)
// Skipped (and passes) when the private pack is not installed.
// Run: node tests/aasimar.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  // helpers that live in the page
  await ev(() => {
    window.TT = {};
    // answers every choice prompt with its first option
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, sub, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '44', maxHp: '44', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 14, wis: 14, cha: 16 }, saves: { str: true, con: true }, spellAbility: 'cha',
      weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] }, extra || {});
    TT.make = async (name, cls, sub, lvl, extra) => {
      applyCharData(TT.hero(name, cls, sub, lvl, extra));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      saveNow(); return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
    TT.left = name => { const t = S.trackers.find(x => x.name === name); return t ? t.max - t.used : null; };
    TT.log = () => [...document.querySelectorAll('.log-entry')].map(e => e.textContent).join('\n');
    TT.clear = () => document.querySelectorAll('.log-entry').forEach(e => e.remove());
    TT.foe = name => { S.enemies = []; $('newEnemyName').value = name; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); const e = S.enemies[0]; setTarget(e.id); return e; };
    // fixed dice: every die shows its highest face (v = 0.999) or its lowest (v = 0)
    TT.dice = v => { TT.rnd = TT.rnd || Math.random; Math.random = v === null ? TT.rnd : () => v; };
  });

  const has = await ev(() => !!(SRDEngine.content && SRDEngine.content.packs().some(x => x.id === 'phb-2024')));
  if (!has) { console.log("SKIP: the private Player's Handbook pack is not installed"); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

  // ---------- 1. the pack ----------
  let r = await ev(() => {
    const pk = SRDEngine.content.packs().find(x => x.id === 'phb-2024'), sp = SPECIES.Aasimar || {};
    const opts = [...document.querySelectorAll('select option')].map(o => o.value || o.textContent);
    return { problems: pk.problems, count: pk.counts.species, speed: sp.speed, size: sp.size, senses: sp.senses, trackers: (sp.trackers || []).map(t => `${t.name}:${t.level || 1}:${t.uses}`),
      traits: (SRDEngine.features.SPECIES.Aasimar || []).map(t => t.name), srd: Object.keys(SPECIES).filter(k => !SPECIES[k].pack).length, inList: opts.includes('Aasimar') };
  });
  ok(r.problems === 0 && r.count === 1, 'the pack adds the Aasimar without a problem', r);
  ok(r.speed === '30ft' && r.size === 'Medium or Small' && r.senses === 'Darkvision 60ft' && r.srd === 9, 'Speed 30, Medium or Small, Darkvision 60; the 9 SRD species are untouched', r);
  ok(JSON.stringify(r.trackers) === JSON.stringify(['Healing Hands:1:1', 'Celestial Revelation:3:1']), 'trackers: Healing Hands (1) and Celestial Revelation (level 3, 1)', r.trackers);
  ok(r.traits.join() === 'Celestial Resistance,Darkvision,Healing Hands,Light Bearer,Celestial Revelation', 'all five traits', r.traits);
  ok(r.inList, 'the species list on the sheet offers Aasimar');

  // ---------- 2. a level 3 Aasimar ----------
  r = await ev(async () => {
    const res = await TT.make('Ilsa', 'Fighter', '', 3, { race: 'Aasimar' });
    const prof = TT.profile();
    return { res, resist: prof.resist, light: S.spells.filter(x => x.name === 'Light').map(x => `${x.level}:${x.notes}`), hh: TT.left('Healing Hands'), cr: TT.left('Celestial Revelation'),
      cards: S.trackers.map(t => t.name).filter(n => /Healing Hands|Celestial Revelation/.test(n)) };
  });
  ok(r.res === 'ok' && ['necrotic', 'radiant'].every(x => (r.resist || []).includes(x)), 'Celestial Resistance: Necrotic and Radiant', r.resist);
  ok(r.light.length === 1 && /^C:Light Bearer/.test(r.light[0]), 'Light Bearer: the Light cantrip is added at Sync', r.light);
  ok(r.hh === 1 && r.cr === 1 && r.cards.length === 2, 'one card each for Healing Hands and Celestial Revelation, 1 use each', r);
  r = await ev(async () => {
    const lvl1 = await TT.make('Ilsa', 'Fighter', '', 2, { race: 'Aasimar' });
    return { lvl1, cr: TT.profile().has('Celestial Revelation') };
  });
  ok(!r.cr, 'Celestial Revelation arrives at level 3, not before', r);

  // ---------- 3. Healing Hands ----------
  r = await ev(async () => {
    await TT.make('Ilsa', 'Fighter', '', 3, { race: 'Aasimar' });
    $('charHP').value = '10'; TT.clear(); TT.dice(0.999);
    FX.use('Healing Hands', null, { auto: true }); TT.dice(null);
    const a = { hp: $('charHP').value, left: TT.left('Healing Hands'), log: TT.log() };
    TT.clear(); FX.use('Healing Hands', null, { auto: true });
    return Object.assign(a, { again: TT.log(), hp2: $('charHP').value });
  });
  ok(r.hp === '18' && r.left === 0 && /2d4/.test(r.log), 'Healing Hands rolls PB (2) d4s: 8 HP at the highest faces, then it is spent', r);
  ok(r.hp2 === '18' && /No Healing Hands left/.test(r.again), 'a second use is refused until a Long Rest', r.again);

  // ---------- 4. Celestial Revelation ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Ilsa', 'Fighter', '', 3, { race: 'Aasimar' });
    const foe = TT.foe('Ogre'); foe.hp = foe.maxHp = 200;
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); }
    out.mine = String((S.combat.order[S.combat.turn] || {}).id) === String(P.activeId);
    // the foe fails its CHA save (lowest dice): Frightened until the end of Ilsa's next turn
    TT.clear(); TT.dice(0); FX.use('Celestial Revelation', 'Necrotic Shroud', { auto: true }); TT.dice(null);
    out.on = FX.host().isOn('Celestial Revelation'); out.form = FX.host().st.revelation; out.left = TT.left('Celestial Revelation');
    out.fright = !!(foe.conditions && foe.conditions.frightened); out.shroudLog = TT.log();
    // two hits this turn: the necrotic rider only on the first
    TT.clear(); TT.dice(0.9); FX.attackWith(S.weapons[0], { target: foe }); out.hit1 = TT.log();
    TT.clear(); FX.attackWith(S.weapons[0], { target: foe }); out.hit2 = TT.log(); TT.dice(null);
    // ending it: no more rider
    FX.use('Celestial Revelation', null, { auto: true }); out.off = !FX.host().isOn('Celestial Revelation');
    FX.host().st.turn = {}; TT.clear(); TT.dice(0.9); FX.attackWith(S.weapons[0], { target: foe }); out.hit3 = TT.log(); TT.dice(null);
    // Inner Radiance (a fresh use after a Long Rest): PB Radiant at the end of the turn
    const t = S.trackers.find(x => x.name === 'Celestial Revelation'); t.used = 0;
    FX.use('Celestial Revelation', 'Inner Radiance', { auto: true }); out.form2 = FX.host().st.revelation;
    const hp0 = foe.hp; TT.clear(); FX.turnEnds(); out.burn = hp0 - foe.hp; out.burnLog = TT.log(); out.stillScared = !!(foe.conditions && foe.conditions.frightened);
    FX.turnEnds(); out.scaredAfter = !!(foe.conditions && foe.conditions.frightened);
    FX.host().st.turn = {}; TT.clear(); TT.dice(0.9); FX.attackWith(S.weapons[0], { target: foe }); out.hit4 = TT.log(); TT.dice(null);
    endCombat(); out.afterFight = FX.host().isOn('Celestial Revelation') || FX.host().isOn('Inner Radiance');
    return out;
  });
  ok(r.mine && r.on && r.form === 'Necrotic Shroud' && r.left === 0, 'Celestial Revelation turns on with the form picked and spends its use', r);
  ok(r.fright && /Necrotic Shroud/.test(r.shroudLog), 'Necrotic Shroud: the foe fails its CHA save and is Frightened', r.shroudLog);
  ok(/Celestial Revelation \(Necrotic\)/.test(r.hit1) && /2 necrotic/i.test(r.hit1), 'the first hit adds PB (2) Necrotic damage', r.hit1);
  ok(!/Celestial Revelation/.test(r.hit2), 'once per turn: the second hit adds nothing', r.hit2);
  ok(r.off && !/Celestial Revelation/.test(r.hit3), 'ended: no extra damage', r.hit3);
  ok(r.stillScared && !r.scaredAfter, 'Frightened lasts until the end of her next turn, then ends', r);
  ok(!/\+ \+2/.test(r.hit1), 'the flat PB damage reads as "+ 2", not "+ +2"', r.hit1);
  ok(r.form2 === 'Inner Radiance' && r.burn === 2 && /Inner Radiance/.test(r.burnLog), 'Inner Radiance: 2 Radiant to the foe at the end of the turn', r.burnLog);
  ok(/Celestial Revelation \(Radiant\)/.test(r.hit4) && /2 radiant/i.test(r.hit4), 'Inner Radiance hits add Radiant damage instead', r.hit4);
  ok(!r.afterFight, 'the transformation ends with the fight');


  // ---------- 5. spells that call for saves, and Inner Radiance on allies (battle map) ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat();
    await TT.make('Ilsa', 'Cleric', '', 3, { race: 'Aasimar', spellAbility: 'wis' });
    const ilsa = P.activeId;
    addAlly(); applyCharData(TT.hero('Bo', 'Fighter', '', 3), { keepShared: true }); saveNow();
    const bo = P.activeId; switchMember(ilsa, true);
    const sid = newId(); S.spells.push({ id: sid, name: 'Sacred Flame', slug: 'sacred-flame', level: 'C', prepared: true });
    const foe = TT.foe('Ogre'); foe.hp = foe.maxHp = 200;
    P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(ilsa); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== ilsa) switchMember(ilsa, true);
    out.mine = String((S.combat.order[S.combat.turn] || {}).id) === String(ilsa);
    FX.use('Celestial Revelation', 'Inner Radiance', { auto: true });
    // a save the foe makes: no damage, so no extra damage and the once-per-turn use is kept
    let hp0 = foe.hp; TT.clear(); TT.dice(0.999); castSpell(sid, { targets: [foe.id] }); TT.dice(null);
    out.savedLoss = hp0 - foe.hp; out.savedLog = TT.log();
    // a failed save: 1 (lowest d8) + 2 Radiant
    FX.host().st.turn = {}; if (Battle.turn) { const t = Battle.turn(); if (t) { t.action = false; t.slotSpell = false; } }
    hp0 = foe.hp; TT.clear(); TT.dice(0); castSpell(sid, { targets: [foe.id] }); TT.dice(null);
    out.failLoss = hp0 - foe.hp; out.failLog = TT.log();
    // Inner Radiance on the map: Bo 5 ft away is burned (as Bo), then not at 35 ft
    if (!BattleMap.on()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(); st.tokens[ilsa] = { x: 5, y: 5 }; st.tokens[bo] = { x: 6, y: 5 }; st.tokens['e:' + foe.id] = { x: 5, y: 6 }; BattleMap.update();
    const boHp = () => parseInt(memberById(bo).data.hp) || 0;
    let b0 = boHp(); hp0 = foe.hp; TT.clear(); FX.turnEnds(); out.boNear = b0 - boHp(); out.foeNear = hp0 - foe.hp; out.nearLog = TT.log(); out.back = P.activeId === ilsa;
    st.tokens[bo] = { x: 12, y: 5 }; BattleMap.update();
    b0 = boHp(); TT.clear(); FX.turnEnds(); out.boFar = b0 - boHp();
    BattleMap.toggle(); endCombat();
    return out;
  });
  ok(r.mine && r.savedLoss === 0 && !/Celestial Revelation/.test(r.savedLog), 'a save spell the foe resists deals nothing and adds nothing', r.savedLog);
  ok(r.failLoss === 3 && /Celestial Revelation \(Radiant\)/.test(r.failLog), 'a save spell that damages adds PB Radiant: 1 + 2', r.failLog);
  ok(r.boNear === 2 && r.foeNear === 2 && /Bo takes 2 damage from Inner Radiance/.test(r.nearLog) && /including 1 ally/.test(r.nearLog) && r.back, 'Inner Radiance burns the ally 5 ft away and the foe; Ilsa stays on screen', r);
  ok(r.boFar === 0, 'an ally 35 ft away is not burned', r.boFar);

  // ---------- 6. the rider on attack spells and darts: once per turn ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat();
    await TT.make('Ilsa', 'Wizard', '', 3, { race: 'Aasimar', spellAbility: 'int', stats: { str: 10, dex: 14, con: 14, int: 16, wis: 10, cha: 8 } });
    const ilsa = P.activeId, fire = newId(), mm = newId();
    S.spells = [{ id: fire, name: 'Fire Bolt', slug: 'fire-bolt', level: 'C', prepared: true }, { id: mm, name: 'Magic Missile', slug: 'magic-missile', level: '1', prepared: true }];
    S.spellSlots[1].max = 4; S.spellSlots[1].used = 0;
    const foe = TT.foe('Ogre'); foe.hp = foe.maxHp = 200;
    P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(ilsa); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== ilsa) switchMember(ilsa, true);
    TT.clear(); TT.dice(0); FX.use('Celestial Revelation', 'Necrotic Shroud', { auto: true }); TT.dice(null); out.shroud = TT.log();
    const cast = (id, v) => { const t = Battle.turn(); t.action = false; t.slotSpell = false; const hp0 = foe.hp; TT.clear(); TT.dice(v); castSpell(id, { targets: [foe.id] }); TT.dice(null); return { lost: hp0 - foe.hp, log: TT.log(), riders: (TT.log().match(/Celestial Revelation \(Necrotic\)/g) || []).length }; };
    out.bolt1 = cast(fire, 0.9); out.bolt2 = cast(fire, 0.9);   // d20 19: a hit, 1d10 = 10
    FX.host().st.turn = {}; out.mm = cast(mm, 0);               // three darts of 1d4 + 1 = 2
    endCombat(); return out;
  });
  ok(/DC 9\b/.test(r.shroud), 'Necrotic Shroud with CHA 8: save DC 9 (8 + 2 - 1)', r.shroud);
  ok(r.bolt1.lost === 12 && r.bolt1.riders === 1 && r.bolt2.lost === 10 && r.bolt2.riders === 0, 'two Fire Bolts hit in one turn: only the first adds PB (12, then 10)', [r.bolt1, r.bolt2]);
  ok(r.mm.lost === 8 && r.mm.riders === 1 && /Dart 1[^\n]*Celestial Revelation/.test(r.mm.log) && /Dart 3/.test(r.mm.log), 'Magic Missile: only the first dart adds PB (2 + 2 + 2 + 2)', r.mm);

  // ---------- 7. Healing Hands and Supreme Healing ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Ilsa', 'Cleric', 'Life Domain', 17, { race: 'Aasimar', spellAbility: 'wis', hp: '10', maxHp: '120' });
    P.members.forEach(m => { if (m.id !== P.activeId && m.data) m.data.hp = m.data.maxHp; });   // the sheet heals whoever needs it most: Ilsa
    out.supreme = TT.profile().of('maxHealing').length;
    const heal = o => { S.trackers.find(t => t.name === 'Healing Hands').used = 0; $('charHP').value = '10'; TT.clear(); TT.dice(0); FX.use('Healing Hands', null, Object.assign({ auto: true }, o)); TT.dice(null); return [parseInt($('charHP').value) - 10, TT.log()]; };
    out.sheet = heal({}); out.self = heal({ self: true });
    $('charHP').value = '10'; S.trackers.find(t => t.name === 'Healing Hands').used = 0;
    const g = SRDEngine.createGame({ seed: 'hands' }); g.dispatch({ type: 'addCharacter', character: gatherCharData({ log: false }) });
    const u = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Healing Hands' });
    out.engine = [u.ok || u.error, g.getCreature('pc-1').hp - 10, g.view().log.map(l => l.text).filter(t => /Healing Hands/.test(t)).join(' / ')];
    return out;
  });
  ok(r.supreme > 0 && r.sheet[0] === 6 && r.self[0] === 6 && !/maximum/.test(r.sheet[1] + r.self[1]), 'level 17 Life Cleric: Healing Hands rolls its 6d4 on the sheet (6 at the lowest faces, not 24)', r);
  ok(r.engine[0] === true && r.engine[1] >= 6 && r.engine[1] < 24 && /6d4/.test(r.engine[2]) && !/\(max\)/.test(r.engine[2]), 'and in the engine', r.engine);

  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(fails ? `FAILED ${fails} of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
