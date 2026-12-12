// Tasha's sidekicks (js/sidekick.js, modules/private/tce/pack.js). Run: node tests/sidekick.test.js
//   1. the pack and who may be a sidekick   2. a Warrior from a stat block: HP, Hit Dice, attacks, features, choices
//   3. Level Up   4. a Spellcaster: slots, lists, counts, Potent Cantrips   5. an Expert: ASIs, Helpful as a Bonus Action
//   6. an Auto turn   7. XP, saving, the party file, the sidekick sheet   8. with the Tasha's pack off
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
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    // answers every window: an ASI (+2 to the first score offered), the first choice, the asked number of skills
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const want = parseInt(($('modalContent').innerText.match(/Choose (\d+)/) || [0, 0])[1]) || 0;
      const cbs = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled);
      if (cbs.length && want) { cbs.filter(x => !x.checked).slice(0, Math.max(0, want - cbs.filter(x => x.checked).length)).forEach(x => x.click()); }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled && !/skip|cancel/i.test(x.textContent + x.className)); if (any.length) any[0].click();
      else { const s = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (s.length) s[s.length - 1].click(); }
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); if ($('builder') && $('builder').style.display !== 'none' && window.Builder && Builder.close) Builder.close(); } };
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    applyCharData(TT.hero('Bram', 'Fighter', 7)); await TT.run(() => syncFeatures()); saveNow();
    TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
  });

  // ---------- 1. the pack, who may be a sidekick ----------
  let r = await ev(() => {
    const pk = SRDEngine.content.packs().find(x => x.id === 'tce'), probs = SRDEngine.content.problems().filter(x => x.pack === "Tasha's Cauldron of Everything" || x.pack === 'tce');
    return { pk: pk && { counts: pk.counts, problems: pk.problems }, probs, classes: Sidekick.classes(), dropdown: [...$('charClass').options].map(o => o.value).filter(v => /Sidekick/.test(v)).length,
      recruit: FX.extraActions().some(x => x.name === 'Recruit a sidekick'),
      wolfExpert: Sidekick.can('wolf', 'Expert Sidekick'), wolfWarrior: Sidekick.can('wolf', 'Warrior Sidekick'), ogre: Sidekick.can('ogre', 'Warrior Sidekick'), kobold: Sidekick.can('kobold-warrior', 'Spellcaster Sidekick (Mage)'),
      list: Sidekick.creatures('Warrior Sidekick').length, listE: Sidekick.creatures('Expert Sidekick').length };
  });
  ok(r.pk && r.pk.counts.classes === 5 && r.pk.problems === 0 && !r.probs.length, "the Tasha's pack loads its 5 sidekick classes with no problems", r.pk || r.probs);
  ok(r.classes.length === 5 && r.dropdown === 5 && !r.recruit, 'the classes are on the sheet; recruiting is not among the Play actions (only the Character tab button)', r);
  ok(r.wolfWarrior === '' && /speaks no language/.test(r.wolfExpert) && /above 1\/2/.test(r.ogre) && r.kobold === '' && r.list > r.listE && r.listE > 10, 'a wolf can be a Warrior but not an Expert (no language); an Ogre (CR 2) is too strong', r);
  r = await ev(async () => {
    const b = $('btnSidekick'), inTools = !!(b && b.closest('#tab-character .char-tools'));
    if (b) b.click(); await settled();
    const open = $('modalOverlay').style.display === 'flex', picker = !!$('skCls') && !!$('skList'), title = $('modalContent').innerText.slice(0, 80);
    closeModal(); return { has: !!b, inTools, open, picker, title };
  });
  ok(r.has && r.inTools && r.open && r.picker, 'the Character tab has a "🤝 Recruit a sidekick" button beside the character tools; it opens the sidekick picker', r);

  // ---------- 2. a Warrior from the Goblin Warrior stat block, level 7 ----------
  r = await ev(async () => {
    const m0 = TT.mark(); const m = await TT.run(() => Sidekick.recruit('goblin-warrior', { cls: 'Warrior Sidekick', level: 7, name: 'Snix' }));
    TT.snix = P.activeId; FX.invalidate(); const pr = FX.profile();
    const atk = S.weapons.map(w => { const a = FX.attackPreview(w); return `${w.name} ${fmtMod(a.toHit)} ${a.dmg}`; });
    return { id: P.activeId, member: !!memberById(P.activeId), control: (memberById(P.activeId) || {}).control, name: $('charName').value, cls: $('charClass').value, level: charLevel(),
      hp: [$('charHP').value, $('charMaxHP').value], hd: $('charHitDice').value, hdt: hitDiceTotal(), hdLeft: $('hitDiceLeft').textContent, ac: pr.ac, saves: pr.saveProf, crit: pr.critRange, per: FX.attacksPerAction(),
      atk, init: pr.advFor('initiative'), asi: Object.keys(S.asi), trackers: S.trackers.map(t => t.name), stealthE: !!(S.expertise || {}).stealth, party: partySize(), notes: $('charNotes').value,
      extras: FX.extraActions().map(x => x.name), chip: WildShape.chipHTML(P.activeId), sw: (S.trackers.find(t => t.name === 'Second Wind') || {}).max, log: TT.log(m0) };
  });
  ok(r.member && r.control === 'auto' && r.name === 'Snix' && r.cls === 'Warrior Sidekick' && r.level === 7 && r.party === 2, 'it joins the party as a level 7 Warrior Sidekick, played by the computer, taking a place', r);
  ok(r.hp[1] === '34' && r.hp[0] === '34' && r.hd === 'd6' && r.hdt === 9 && /9\/9/.test(r.hdLeft), 'Hit Points: 10 from the stat block + 6 levels × 4 (d6 average, CON +0) = 34; Hit Dice 3d6 + 6 = 9 d6', r);
  ok(r.ac === 15 && r.saves.length === 1 && r.crit === 19 && r.per === 2 && r.init.includes('Battle Readiness') && r.stealthE, 'AC 15 of the stat block, one chosen save, crit 19-20, two attacks, Advantage on Initiative, Stealth +6 kept as Expertise', r);
  ok(r.atk[0] === 'Scimitar +7 1d6+2 slashing' && r.atk[1] === 'Shortbow +7 1d6+2 piercing', 'its stat-block attacks: +4 with PB 2 becomes +5 with PB 3, +2 Attacker = +7; damage 1d6+2', r.atk);
  ok(r.asi.join() === '4' && ['Bonus Proficiencies (Strength)', 'Martial Role (Attacker)', 'Second Wind', 'Improved Critical', 'Extra Attack', 'Battle Readiness'].every(x => r.trackers.includes(x)) && r.sw === 1, 'the class features to level 7 and one ASI (level 4), each choice asked once', r.trackers);
  ok(/Goblin Warrior stat block/.test(r.notes) && /Nimble Escape/.test(r.notes) && /Languages: Common, Goblin/.test(r.notes) && r.extras.includes('Nimble Escape') && r.extras.includes('📄 Sidekick sheet') && /sidekick/.test(r.chip), 'traits, languages and actions in the notes; Nimble Escape and the sidekick sheet are buttons; a chip says what it is', r.extras);

  // ---------- 3. Level Up ----------
  r = await ev(async () => {
    const strA = abilScore('str'), dexA = abilScore('dex'), hp0 = $('charMaxHP').value;
    $('charLevelNum').value = 8; await TT.run(() => handleLevelChange());
    const at8 = { hp: $('charMaxHP').value, asi: Object.keys(S.asi), str: abilScore('str'), hdt: hitDiceTotal(), atk: FX.attackPreview(S.weapons[0]).toHit };
    $('charLevelNum').value = 9; await TT.run(() => handleLevelChange());
    const at9 = { hp: $('charMaxHP').value, atk: FX.attackPreview(S.weapons[0]).toHit, pb: profBonus() };
    return { strA, dexA, hp0, at8, at9 };
  });
  ok(r.at8.hp === '38' && r.at8.asi.join() === '4,8' && r.at8.hdt === 10, 'level 8: +4 Hit Points (34 → 38), the level 8 ASI is asked, one more Hit Die', r);
  ok(r.at9.pb === 4 && r.at9.atk === r.at8.atk + 1 + (r.at8.str !== r.strA ? 0 : 0), 'level 9: Proficiency Bonus 4 adds 1 to its stat-block attacks', r);

  // ---------- 4. a Spellcaster (Healer) from the Priest Acolyte ----------
  r = await ev(async () => {
    switchMember(TT.bram, true);
    const m = await TT.run(() => Sidekick.recruit('priest-acolyte', { cls: 'Spellcaster Sidekick (Healer)', level: 5, name: 'Wren' }));
    TT.wren = P.activeId; FX.invalidate();
    const slots = [1, 2, 3].map(i => S.spellSlots[i].max), list = SRDEngine.spellsFor('Spellcaster Sidekick (Healer)').map(x => x.name);
    const R = Builder.rules, before = FX.profile().of('dmgBonus').filter(x => x.target === 'cantrip').length;
    const out = { slots, ab: $('spellAbility').value, cure: list.includes('Cure Wounds'), goodberry: list.includes('Goodberry'), fireball: list.includes('Fireball'),
      cc: R.cantripCount('Spellcaster Sidekick (Healer)', 5), pc: R.preparedCount('Spellcaster Sidekick (Healer)', 5), max: R.maxSpellLevel('Spellcaster Sidekick (Healer)', 13), potent5: before, asi: Object.keys(S.asi), dc: spellDC() };
    $('charLevelNum').value = 6; await TT.run(() => handleLevelChange()); FX.invalidate();
    out.potent6 = FX.profile().of('dmgBonus').filter(x => x.target === 'cantrip').map(x => x.src);
    $('charLevelNum').value = 13; await TT.run(() => handleLevelChange());
    out.slots13 = [1, 2, 3, 4].map(i => S.spellSlots[i].max);
    $('charLevelNum').value = 17; await TT.run(() => handleLevelChange());
    out.slots17 = [1, 2, 3, 4, 5].map(i => S.spellSlots[i].max);
    return out;
  });
  ok(r.slots.join() === '4,2,0' && r.ab === 'wis', "level 5: 4 level 1 and 2 level 2 slots (Tasha's table), casting with WIS", r);
  ok(r.cure && r.goodberry && !r.fireball, 'a Healer picks from the Cleric and Druid lists, not the Wizard list', r);
  ok(r.cc === 3 && r.pc === 4 && r.max === 3, 'the spell picker counts 3 cantrips (3 from level 4 in the book table) and 4 spells known at level 5; at level 13 its highest slot is level 3', r);
  ok(r.potent5 === 0 && r.potent6.includes('Potent Cantrips') && r.slots13.join() === '4,3,3,0' && r.slots17.join() === '4,3,3,3,0', 'Potent Cantrips from level 6; level 13 has no level 4 slot and level 17 no level 5 slot (2024 half casters would)', r);

  // ---------- 5. an Expert (Scout) ----------
  r = await ev(async () => {
    switchMember(TT.bram, true); const out = {};
    out.full = await TT.run(() => Sidekick.recruit('scout', { cls: 'Expert Sidekick', level: 11, name: 'Pip' }));
    TT.pip = P.activeId; FX.invalidate(); const pr = FX.profile();
    out.asi = Object.keys(S.asi); out.evasion = pr.of('evasion').length; out.per = FX.attacksPerAction(); out.skills = Object.keys(S.skills).filter(k => S.skills[k]).length;
    out.extras = FX.extraActions().map(x => x.name);
    out.recruitWhenFull = FX.extraActions().some(x => x.name === 'Recruit a sidekick');
    $('btnSidekick').click(); await settled(); out.fullMsg = $('modalContent').innerText; out.fullPicker = !!$('skCls'); closeModal();
    return out;
  });
  ok(r.asi.join() === '4,8,10' && r.evasion === 1 && r.per === 2 && r.skills >= 5, "an Expert asks its ASIs at 4, 8 and 10, has Evasion, five skills, and the Scout's Multiattack (two attacks)", r);
  ok(!r.recruitWhenFull && /party is full/.test(r.fullMsg) && !r.fullPicker, 'with four in the party there is no place for another sidekick (the Character tab button says why)', { recruitWhenFull: r.recruitWhenFull, fullMsg: r.fullMsg });
  // Helpful: Help as a Bonus Action, the action stays free
  r = await ev(async () => {
    if (S.combat.active) endCombat(); S.enemies = []; P.members.forEach(m => { m.control = 'player'; });
    const e = TT.foe('Goblin Warrior', 200); startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.pip); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== TT.pip) switchMember(TT.pip, true);
    S.targetId = e.id; e.dist = 5; const t = Battle.turn(); t.action = false; t.bonus = false;
    const m0 = TT.mark(); Battle.extra('fx:Helpful'); await settled(); const open = $('modalOverlay').style.display === 'flex';
    if (open) Battle.helpDo('attack'); await settled();
    return { open, action: Battle.turn().action, bonus: Battle.turn().bonus, help: (e.effects || []).some(x => x.help), log: TT.log(m0) };
  });
  ok(r.open && r.bonus && !r.action && r.help, 'Helpful: the Help action as a Bonus Action distracts the goblin and leaves the action free', r);

  // ---------- 6. an Auto turn ----------
  r = await ev(async () => {
    if (S.combat.active) endCombat(); S.enemies = []; P.members.forEach(m => { m.control = m.id === TT.snix ? 'auto' : 'player'; });
    const e = TT.foe('Goblin Warrior', 300); startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.snix); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== TT.snix) switchMember(TT.snix, true);
    S.targetId = e.id; e.dist = 5; const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0;
    const m0 = TT.mark(); autoPCTurn(); await settled(); clearTimeout(autoTimer);
    const log = TT.log(m0); return { swings: (log.match(/Scimitar →/g) || []).length, log: log.slice(0, 500) };
  });
  ok(r.swings === 2, 'on its Auto turn the Warrior attacks twice with its Scimitar (Extra Attack)', r.log);

  // ---------- 7. XP, saving, the party file, the sidekick sheet ----------
  r = await ev(async () => {
    const xp0 = P.members.map(m => XP.of(m.id));
    S.enemies.forEach(e => { e.hp = 0; e.xpGiven = false; e.xp = 400; }); XP.award(); const xp1 = P.members.map(m => XP.of(m.id));
    if (S.combat.active) endCombat();
    switchMember(TT.snix, true); Sidekick.view(); const sheet = $('modalContent').innerText; closeModal(); saveNow();
    const party = JSON.parse(localStorage.getItem('soloDndParty')); const snix = party.members.find(m => m.id === TT.snix);
    return { gained: xp1.map((v, i) => v - xp0[i]), sheet: ['Identity', 'Base creature', 'Ability scores and saves', 'Skills', 'Combat summary', 'Attacks and actions', 'Monster stat block details', 'Traits, features and gear'].filter(h => !sheet.includes(h)),
      sk: snix && snix.data.fx && snix.data.fx.sidekick && snix.data.fx.sidekick.creature, scimitar: /Scimitar/.test(sheet) && /Goblin Warrior/.test(sheet) };
  });
  ok(r.gained.length === 4 && r.gained.every(g => g === 100), 'XP: the 400 of the fallen goblin is split four ways, the sidekicks included', r);
  ok(!r.sheet.length && r.scimitar && r.sk === 'Goblin Warrior', "the sidekick sheet has every section of Andrew's Warrior sheet, and the sidekick is saved with the party", r);
  await p.reload(); await settled(p);
  r = await ev(async () => { const m = P.members.find(x => (x.data.fx || {}).sidekick && x.data.name === 'Snix'); switchMember(m.id, true); FX.invalidate();
    return { name: $('charName').value, hp: $('charMaxHP').value, atk: FX.attackPreview(S.weapons[0]).toHit, hdt: hitDiceTotal(), per: FX.attacksPerAction(), engineHd: SRDEngine.creatureFromCharacter(gatherCharData()).hitDice.max }; });
  ok(r.name === 'Snix' && r.hp === '42' && r.hdt === 11 && r.engineHd === 11 && r.per === 2, 'after a reload: the same sidekick, Hit Points, Hit Dice (on the sheet and in the engine) and attacks', r);
  r = await ev(() => { const raw = JSON.parse(JSON.stringify(partyWithLog())); importPartyData(raw, 'x.json'); const m = P.members.find(x => x.data.name === 'Snix'); return { kept: !!(m && m.data.fx && m.data.fx.sidekick), n: P.members.length }; });
  ok(r.kept && r.n === 4, 'a party file brings its sidekicks along (they are characters, not summons)', r);

  // ---------- 8. with the Tasha's pack off ----------
  await ev(() => { localStorage.setItem('soloDndPacksOn', JSON.stringify({ all: true, 'private/tce/pack.js': false })); });
  await p.goto(`file://${ROOT}/index.html`); await settled(p);
  r = await ev(() => { const m = P.members.find(x => x.data.name === 'Snix'); switchMember(m.id, true);
    return { on: Sidekick.on(), cls: $('charClass').value, hp: $('charMaxHP').value, recruit: FX.extraActions().some(x => x.name === 'Recruit a sidekick'), btn: !!$('btnSidekick'), builder: Object.keys(CLASSES).filter(c => /Sidekick/.test(c)).length }; });
  ok(!r.on && r.cls === 'Warrior Sidekick' && r.hp === '42' && !r.recruit && !r.btn && r.builder === 0, 'pack off: no sidekick classes or recruiting (no Character tab button); a saved sidekick keeps its class name and Hit Points', r);
  await ev(() => { localStorage.removeItem('soloDndPacksOn'); });

  // ---------- 9. the Rules page's Data check: sidekick classes follow their own rules ----------
  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  r = await ev(() => new Promise(res => { showTab('check'); setTimeout(() => res([...document.querySelectorAll('tr')].map(t => t.innerText.replace(/\s+/g, ' ')).filter(t => /Sidekick/.test(t))), 300); }));
  ok(Array.isArray(r) && !r.length, 'the Data check lists no error or warning for the sidekick classes (no "exactly 2 saving throws", no "no subclasses")', r);
  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
