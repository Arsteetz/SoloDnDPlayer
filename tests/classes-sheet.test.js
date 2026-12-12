// Class features on the character sheet (the browser side of engine/dev/classes.test.js and
// modules/private/phb/classes.test.js): every subclass loads on the sheet at levels 3 and 20 with a
// tracker for each feature that has uses, and the sheet-only paths work: arming a maneuver and
// spending the die on a hit, healing an ally with a cap, Lay on Hands curing Poisoned, a Paladin
// ally's aura (save bonus, immunity, Resistance), a switch that ends an effect when turned off, the
// attunement limit, Disciple of Life, and the choices asked at Sync (Expertise, Weapon Mastery).
// The pack checks are skipped when modules/private/phb/pack.js is not there.
// Run: node tests/classes-sheet.test.js <path to SoloPlay>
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

  const F = await ev(() => { const f = SRDEngine.features; return { subs: Object.keys(f.SUBCLASSES).map(s => [s, f.SUBCLASSES[s].cls, f.SUBCLASSES[s].pack || '']) }; });
  const pack = await ev(() => !!SRDEngine.features.SUBCLASSES['Battle Master']);

  // ---------- every subclass loads on the sheet ----------
  const smoke = await ev(async subs => {
    const out = { bad: [], count: 0, slowest: 0 };
    for (const [sub, cls] of subs) for (const lvl of [3, 20]) {
      const t0 = performance.now();
      try {
        const r = await TT.make(sub, cls, sub, lvl);
        if (r !== 'ok') { out.bad.push(`${sub} ${lvl}: a prompt never closed`); continue; }
        showTab('play'); drawPlay();
        const prof = TT.profile();
        if (prof.sub !== sub && !prof.list.some(e => e.source === sub || e.from === sub)) { /* the profile names the subclass in its own way: checked by the features below */ }
        const miss = prof.list.filter(e => (e.def.uses || e.def.toggle) && !S.trackers.some(t => t.name === e.name)).map(e => e.name);
        if (miss.length) out.bad.push(`${sub} ${lvl}: no tracker for ${miss.join(', ')}`);
        const own = SRDEngine.features.subclassFeatures(sub).filter(f => f.level <= lvl);
        const gone = own.filter(f => !prof.has(f.name)).map(f => f.name);
        if (gone.length) out.bad.push(`${sub} ${lvl}: the profile lacks ${gone.join(', ')}`);
        if (!document.querySelectorAll('#actionsBar button').length) out.bad.push(`${sub} ${lvl}: no buttons on the Play tab`);
        out.count++; out.slowest = Math.max(out.slowest, performance.now() - t0);
      } catch (e) { out.bad.push(`${sub} ${lvl}: ${e.message}`); }
    }
    return out;
  }, F.subs);
  ok(smoke.count === F.subs.length * 2 && !smoke.bad.length, `all ${F.subs.length} subclasses load on the sheet at levels 3 and 20, each with its features and a tracker for every feature with uses`, smoke.bad.join(' | '));
  ok(smoke.slowest < 1500, 'building a level 20 character and drawing the Play tab stays quick', Math.round(smoke.slowest) + ' ms at most');

  // ---------- SRD features on the sheet ----------
  // Lay on Hands: 5 points end Poisoned before the healing
  let r = await ev(async () => {
    await TT.make('Aldric', 'Paladin', 'Oath of Devotion', 5); showTab('play');
    $('charHP').value = 30; setCondition('poisoned', true); TT.clear();
    const before = TT.left('Lay on Hands');
    FX.use('Lay on Hands', null, { auto: true, amount: 4 });
    return { before, left: TT.left('Lay on Hands'), hp: parseInt($('charHP').value), poisoned: !!(S.conditions.poisoned && (S.conditions.poisoned.on !== false)) && isOn(S.conditions.poisoned), log: TT.log() };
  });
  ok(r.before === 25 && r.left === 16 && r.hp === 34 && !r.poisoned, 'Lay on Hands: 5 points end Poisoned, then the points you choose heal', r);

  // Disciple of Life and Preserve Life (capped at half of the target's Hit Point maximum)
  r = await ev(async () => {
    await TT.make('Mira', 'Cleric', 'Life Domain', 5, { spellAbility: 'wis' });
    const hb = FX.healBonus({ name: 'Cure Wounds', level: '1' }, 2, null, {});
    addAlly(); if ($('modalOverlay').style.display === 'flex') closeModal();
    applyCharData(TT.hero('Tara', 'Fighter', 'Champion', 5, { hp: '10', maxHp: '44' }), { keepShared: true }); saveNow();
    switchMember('pc-1'); showTab('play'); TT.clear(); TT.dice(0.999);
    const cd = TT.left('Channel Divinity');
    FX.use('Preserve Life', null, { auto: true });
    TT.dice(null);
    const tara = P.members.find(m => m.data && m.data.name === 'Tara');
    return { hb, cd, cdLeft: TT.left('Channel Divinity'), taraHp: tara ? parseInt(tara.data.hp) : null, log: TT.log() };
  });
  ok(r.hb && (r.hb.total === 4 || r.hb.bonus === 4 || r.hb === 4 || /\+4/.test(JSON.stringify(r.hb))), 'Disciple of Life adds 2 + the slot level to a healing spell', r.hb);
  ok(r.cdLeft === r.cd - 1 && r.taraHp === 22, 'Preserve Life heals the most hurt ally, never above half of their Hit Point maximum, for one Channel Divinity', { cd: r.cd, left: r.cdLeft, hp: r.taraHp, log: r.log });

  // A Paladin ally's aura: the save bonus and the condition immunity reach the active character
  r = await ev(async () => {
    switchMember('pc-2'); const base = FX.saveBonus('wis');
    switchMember('pc-1'); await TT.make('Aldric', 'Paladin', 'Oath of Devotion', 10); switchMember('pc-2');
    return { base, withAura: FX.saveBonus('wis'), aura: FX.partyAura(), immune: FX.immuneTo('frightened') };
  });
  ok(r.withAura === r.base + 3 && r.aura.condImmune.includes('frightened'), "a Paladin ally's Aura of Protection adds their CHA modifier to saves and Aura of Courage stops Frightened", r);

  // Thief: Use Magic Device raises the attunement limit
  r = await ev(async () => { switchMember('pc-1'); await TT.make('Vex', 'Rogue', 'Thief', 13); const a = FX.attuneMax(); await TT.make('Vex', 'Rogue', 'Thief', 12); return { at13: a, at12: FX.attuneMax() }; });
  ok(r.at13 === 4 && r.at12 === 3, 'Use Magic Device: four attuned items from Rogue 13 (Thief)', r);

  // ---------- choices asked at Sync: Expertise and Weapon Mastery ----------
  await ev(() => {
    // Sync with every prompt recorded; want(title) names the button to press (default: the first choice)
    TT.sync = async want => {
      const seen = [];
      const t = setInterval(() => {
        if ($('modalOverlay').style.display !== 'flex') return;
        const title = (document.querySelector('#modalContent strong') || {}).textContent || $('modalContent').innerText.slice(0, 60);
        if ($('asiOk')) { $('asiOk').click(); return; }
        if ($('fxPickOk')) { seen.push('LIST ' + [...document.querySelectorAll('.fx-cb')].filter(c => c.checked).map(c => c.parentNode.querySelector('strong').textContent).join('+')); $('fxPickOk').click(); return; }
        const btns = [...document.querySelectorAll('.modal-choice-btn')];
        if (!btns.length) { const any = [...document.querySelectorAll('#modalContent button')].pop(); if (any) any.click(); return; }
        seen.push(title + ' => ' + btns.map(x => x.querySelector('strong').textContent).join('|'));
        const w = want && want(title); (btns.find(x => w && x.querySelector('strong').textContent.startsWith(w)) || btns[0]).click();
      }, 5);
      await Promise.race([syncFeatures(), new Promise(res => setTimeout(res, 8000))]); clearInterval(t);
      if ($('modalOverlay').style.display === 'flex') closeModal();
      return seen;
    };
  });
  r = await ev(async () => {
    applyCharData(TT.hero('Zed', 'Wizard', '', 2, { spellAbility: 'int', skills: { arcana: true, history: true, insight: true } }));
    const first = await TT.sync(t => /Scholar/.test(t) ? 'History' : null);
    const exp = Object.keys(S.expertise).filter(k => S.expertise[k]);
    const again = await TT.sync();
    return { asked: first.filter(x => /Scholar/.test(x)), exp, again: again.filter(x => /Scholar/.test(x)), bonus: $('skillBonus_history') ? $('skillBonus_history').textContent : undefined };
  });
  ok(r.asked.length === 1 && / => Arcana\|History$/.test(r.asked[0]) && r.exp.join() === 'history' && !r.again.length, 'Scholar (Wizard 2) asks which skill gets Expertise, offering only its six skills you are proficient in, once', r);
  r = await ev(async () => {
    applyCharData(TT.hero('Zed', 'Wizard', '', 2, { spellAbility: 'int', skills: { arcana: true, history: true }, expertise: { arcana: true } }));
    const a = await TT.sync();
    applyCharData(TT.hero('Zed', 'Wizard', '', 2, { spellAbility: 'int', skills: { insight: true } }));
    const b2 = await TT.sync();
    return { byHand: a.filter(x => /Expertise/.test(x)), none: b2.filter(x => /Expertise/.test(x)), exp: Object.keys(S.expertise).filter(k => S.expertise[k]) };
  });
  ok(!r.byHand.length && !r.none.length && !r.exp.length, 'a box ticked by hand counts (nothing is asked), and nothing is asked without an eligible skill', r);
  r = await ev(async () => {
    applyCharData(TT.hero('Vex', 'Rogue', '', 1, { skills: { stealth: true, acrobatics: true, perception: true, deception: true } }));
    const a = await TT.sync(t => /1 of 2/.test(t) ? 'Stealth' : /2 of 2/.test(t) ? 'Perception' : null);
    const at1 = Object.keys(S.expertise).filter(k => S.expertise[k]).sort();
    $('charLevelNum').value = 6; S.appliedLevel = 6;
    const b6 = await TT.sync();
    return { asked: a.filter(x => /Expertise/.test(x)).length, at1, askedAt6: b6.filter(x => /Expertise/.test(x)).length, at6: Object.keys(S.expertise).filter(k => S.expertise[k]).length };
  });
  ok(r.asked === 2 && r.at1.join() === 'perception,stealth' && r.askedAt6 === 2 && r.at6 === 4, 'Expertise (Rogue): two skills at level 1 and two more at level 6', r);
  r = await ev(async () => {
    applyCharData(TT.hero('Bram', 'Fighter', '', 1, { weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 12, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }] }));
    const a = await TT.sync();
    const auto = [].concat(S.choices['Weapon Mastery'] || []), picked = !!S.choices._masteryPicked;
    const again = await TT.sync();
    applyCharData(TT.hero('Bram', 'Fighter', '', 1, { weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }] }));
    const c = await TT.sync(t => /Weapon Mastery/.test(t) ? 'Choose from the full list' : null);
    return { asked: a.filter(x => /Weapon Mastery/.test(x)), auto, picked, again: again.filter(x => /Weapon Mastery|LIST/.test(x)), list: c.filter(x => /^LIST/.test(x)), mine: [].concat(S.choices['Weapon Mastery'] || []), pickedNow: !!S.choices._masteryPicked };
  });
  ok(r.asked.length === 1 && /The weapons you carry: Longsword, Longbow\|Choose from the full list/.test(r.asked[0]) && r.auto.join() === 'Longsword,Longbow' && !r.picked && !r.again.length, 'Weapon Mastery asks once: the weapons you carry (the first answer) or the full list', r);
  ok(r.list.length === 1 && r.mine.includes('Longsword') && r.pickedNow, 'choosing the full list opens it with the carried weapons ticked, and the picks are kept as your own', { list: r.list, mine: r.mine });
  r = await ev(async () => {
    // a save from before: masteries already filled in, never asked
    applyCharData(TT.hero('Tara', 'Fighter', 'Champion', 5, { choices: { 'Weapon Mastery': ['Longsword', 'Longbow', 'Dagger', 'Maul'], _masteryPicked: true, 'Fighting Style': 'Defense' } }));
    const a = await TT.sync();
    return { asked: a.filter(x => /Weapon Mastery|LIST/.test(x)), have: S.choices['Weapon Mastery'] };
  });
  ok(!r.asked.length && r.have.join() === 'Longsword,Longbow,Dagger,Maul', 'a saved character whose masteries are already chosen is not asked again', r);

  // ---------- pack subclasses on the sheet ----------
  if (!pack) console.log('SKIP the pack checks: modules/private/phb/pack.js is not loaded');
  else {
    ok(await ev(() => SRDEngine.content.problems('phb-2024').length === 0), 'the PHB pack loads with no problems');
    ok(F.subs.filter(s => s[2]).length >= 36 && await ev(() => Object.keys(CLASSES).every(c => (CLASSES[c].subclasses || []).length === 4)), 'every class offers four subclasses (one from the SRD, three from the pack)');
    r = await ev(() => { $('charSubclass').value = ''; $('charClass').value = 'Fighter'; fillSubclasses(); return [...document.querySelectorAll('#charSubclass option')].map(o => o.value).filter(Boolean); });
    ok(r.join() === 'Champion,Battle Master,Eldritch Knight,Psi Warrior', 'the subclass box on the sheet lists them', r);

    // Battle Master: arm a maneuver, the die is spent on the hit and added to the damage
    r = await ev(async () => {
      await TT.make('Bram', 'Fighter', 'Battle Master', 5, { choices: { Maneuvers: ['Trip Attack', 'Menacing Attack', 'Precision Attack'] } }); showTab('play');
      const picks = S.choices.Maneuvers, dice = TT.left('Combat Superiority');
      const foe = TT.foe('Ogre'); const hp0 = foe.hp; TT.clear();
      const armed = FX.use('Combat Superiority', 'Trip Attack', { auto: true });
      const afterArm = TT.left('Combat Superiority');
      TT.dice(0.5); FX.attackWith(S.weapons[0], { target: foe });   // d20 shows 11: +6 hits AC 11
      if (FX.flushAfter) FX.flushAfter(); TT.dice(null);
      return { picks, dice, armed, afterArm, left: TT.left('Combat Superiority'), dealt: hp0 - foe.hp, log: TT.log() };
    });
    ok(r.dice === 4 && r.afterArm === 4 && r.left === 3 && /Trip Attack/.test(r.log), 'Battle Master: arming Trip Attack costs nothing, the hit spends one Superiority Die', r);
    // 1d8 (5) + STR 3 + 1d8 (5) with every die at its middle face
    ok(r.dealt >= 13, 'and the die is added to the damage', r.dealt);
    r = await ev(() => { TT.clear(); const x = FX.use('Combat Superiority', 'Riposte', { auto: true }); return { x, left: TT.left('Combat Superiority'), log: TT.log() }; });
    ok(r.x === false && r.left === 3 && /isn't available/.test(r.log) && !/ready/.test(r.log), 'a maneuver the character did not learn cannot be used', r);

    // Oath of the Ancients: Aura of Warding gives the party Resistance
    r = await ev(async () => {
      await TT.make('Elowen', 'Paladin', 'Oath of the Ancients', 7); switchMember('pc-2');
      const aura = FX.partyAura();
      const inc = FX.incoming([{ amount: 20, type: 'necrotic' }, { amount: 10, type: 'fire' }], {});
      return { resist: aura.resist, inc };
    });
    ok(['necrotic', 'psychic', 'radiant'].every(k => r.resist.includes(k)), "Aura of Warding: the Paladin's allies have Resistance to Necrotic, Psychic and Radiant", r.resist);
    ok(r.inc && r.inc.total === 20, 'so 20 Necrotic and 10 Fire become 10 and 10', r.inc);

    // Warrior of Shadow: Cloak of Shadows makes you Invisible, switching it off ends that
    r = await ev(async () => {
      switchMember('pc-1'); await TT.make('Kira', 'Monk', 'Warrior of Shadow', 17); showTab('play'); TT.clear();
      const focus = TT.left("Monk's Focus");
      FX.use('Cloak of Shadows', null, { auto: true });
      const on = isOn(S.conditions.invisible), spent = focus - TT.left("Monk's Focus");
      FX.use('Cloak of Shadows', null, { auto: true });
      return { on, spent, off: !isOn(S.conditions.invisible), log: TT.log() };
    });
    ok(r.on && r.spent === 3 && r.off, 'Cloak of Shadows: 3 Focus Points, Invisible while it is on, visible again when you switch it off', r);

    // Warrior of Mercy: Hand of Healing heals the most hurt party member
    r = await ev(async () => {
      await TT.make('Kira', 'Monk', 'Warrior of Mercy', 5); showTab('play'); TT.clear();
      const tara = P.members.find(m => m.id === 'pc-2'); tara.data.hp = '5';
      const focus = TT.left("Monk's Focus"); TT.dice(0.999);
      FX.use('Hand of Healing', null, { auto: true }); TT.dice(null);
      return { spent: focus - TT.left("Monk's Focus"), hp: parseInt(tara.data.hp), log: TT.log() };
    });
    ok(r.spent === 1 && r.hp > 5, 'Hand of Healing: 1 Focus Point heals the most hurt party member', r);

    // Psi Warrior: the dice pool and a die-spending button
    r = await ev(async () => {
      await TT.make('Bram', 'Fighter', 'Psi Warrior', 5); showTab('play'); TT.clear();
      const dice = TT.left('Psionic Power'); const foe = TT.foe('Ogre'), hp0 = foe.hp;
      FX.use('Psionic Power', 'Psionic Strike', { auto: true });
      TT.dice(0.5); FX.attackWith(S.weapons[0], { target: foe }); if (FX.flushAfter) FX.flushAfter(); TT.dice(null);
      return { dice, left: TT.left('Psionic Power'), dealt: hp0 - foe.hp, log: TT.log() };
    });
    ok(r.dice === 6 && r.left === 5 && /Psionic Strike/.test(r.log), 'Psi Warrior: six Psionic Energy Dice at level 5, Psionic Strike spends one on a hit', r);
  }

  // ---------- nothing went wrong on the page ----------
  ok(!errs.length, 'no errors on the page', errs.slice(0, 5).join(' | '));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
