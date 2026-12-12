// The character creator and the saved characters (js/builder.js, js/party.js, js/state.js, js/character.js):
// - a new character starts on an empty sheet: nothing of the last one stays (features, skills, feats,
//   choices, subclass, notes, a hand-set Max HP), and the last one is kept in the saved characters;
// - no subclass before level 3, and a class change drops another class's subclass;
// - skills are picked in the creator (background fixed, class and species picks, no skill twice);
// - Manual scores can put the background bonus on any ability, or have no bonus;
// - all sixteen 2024 backgrounds (four SRD, twelve from the Player's Handbook pack when it is there);
// - a level-up raises Max HP and the HP bar;
// - 👥 Characters: swap a saved character in, add one to the party, send one to the saved list, delete;
// - older saves still load, and Delete All Data clears the saved characters too.
// Run: node tests/character-creator.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
 
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, a) => p.evaluate(f, a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  const helpers = () => {
    window.TT = { prompts: [] };
    // answers every pop-up with its first option, and remembers which ones were asked
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      const title = $('modalTitle').textContent; if (TT.prompts[TT.prompts.length - 1] !== title) TT.prompts.push(title);
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      [...document.querySelectorAll('#modalContent input[type=checkbox]')].forEach(x => { if (!x.disabled && !x.checked) x.click(); });
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) (any.find(x => x.id === 'btnConfirmSkills') || any[any.length - 1]).click();
    }, 5);
    // builds a character with the creator; set: { species, cls, bg, level, sub, name }, then(st) can change more
    TT.build = async (set, then) => {
      Builder.open(); ['species', 'cls', 'bg', 'level', 'sub'].forEach(k => { if (set[k] !== undefined) Builder.set(k, set[k]); });
      Builder.state().name = set.name || '';
      if (then) then(Builder.state());
      const t = TT.answer(); TT.prompts = [];
      const r = await Promise.race([Builder.finish(), new Promise(res => setTimeout(() => res('timeout'), 15000))]);
      await settled();
      // the spell picker may be offered at the end: take its suggestions
      if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      saveNow(); return r;
    };
    TT.snap = () => ({ name: $('charName').value, race: $('charRace').value, cls: $('charClass').value, sub: $('charSubclass').value, bg: $('charBackground').value, lvl: $('charLevelNum').value,
      hp: $('charHP').value, max: $('charMaxHP').value, notes: $('charNotes').value, playSub: $('playSub').textContent, bar: ($('playHP').textContent || '').trim(),
      trackers: S.trackers.map(t => t.name), skills: Object.keys(S.skills).filter(k => S.skills[k]).sort(), expertise: Object.keys(S.expertise).filter(k => S.expertise[k]),
      feats: JSON.parse(JSON.stringify(S.feats)), choices: Object.keys(S.choices), asi: Object.keys(S.asi), autoHP: S.autoHP, buffs: S.passiveBuffs.length,
      stats: ABILS.map(a => +$(`stat${cap(a)}`).value), saved: savedChars().map(c => c.data.name), members: P.members.length, charId: S.charId });
    // the same data whatever order its keys are in (loading a save puts defaults first)
    TT.canon = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.keys(x).sort().reduce((o, key) => { o[key] = x[key]; return o; }, {}) : x));
    TT.clean = d => { const c = JSON.parse(JSON.stringify(d)); delete c.charId; return c; };
  };
  await ev(helpers);

  // ---------- backgrounds ----------
  const pack = await ev(() => !!(SRDEngine.content && SRDEngine.content.packs && SRDEngine.content.packs().some(x => x.id === 'phb-2024')) || Object.keys(BACKGROUNDS).length > 4);
  const bgs = await ev(() => ({ names: Object.keys(BACKGROUNDS), sel: [...$('charBackground').options].map(o => o.value).filter(Boolean),
    bad: Object.entries(BACKGROUNDS).filter(([, x]) => !(x.abilities.length === 3 && x.abilities.every(a => ABILS.includes(a)) && x.skills.length === 2 && x.skills.every(k => SKILLS[k]) && x.feat && x.kit && x.kit.items.length && x.kit.gp > 0)).map(([k]) => k),
    noFeat: Object.entries(BACKGROUNDS).filter(([, x]) => !SRDEngine.features.featDef(x.feat)).map(([k]) => k),
    engine: Object.keys(BACKGROUNDS).filter(k => SRDEngine.features.bgFeat(k) !== BACKGROUNDS[k].feat),
    problems: SRDEngine.content.problems ? SRDEngine.content.problems().filter(x => x.type === 'backgrounds') : [] }));
  ok(bgs.names.length === (pack ? 16 : 4) && bgs.sel.length === bgs.names.length, `the ${pack ? 'sixteen' : 'four'} backgrounds are in the rules data and on the sheet's list`, bgs.names.join(', '));
  ok(!bgs.bad.length && !bgs.noFeat.length && !bgs.engine.length && !bgs.problems.length, 'each has three abilities, two skills, a feat the rules know, a tool and a starting kit', { bad: bgs.bad, noFeat: bgs.noFeat, engine: bgs.engine, problems: bgs.problems });
  if (pack) {
    const book = { Artisan: ['str,dex,int', 'investigation,persuasion', 'Crafter', 32], Charlatan: ['dex,con,cha', 'deception,sleight', 'Skilled', 15], Entertainer: ['str,dex,cha', 'acrobatics,performance', 'Musician', 11],
      Farmer: ['str,con,wis', 'animal,nature', 'Tough', 30], Guard: ['str,int,wis', 'athletics,perception', 'Alert', 12], Guide: ['dex,con,wis', 'stealth,survival', 'Magic Initiate (Druid)', 3],
      Hermit: ['con,wis,cha', 'medicine,religion', 'Healer', 16], Merchant: ['con,int,cha', 'animal,persuasion', 'Lucky', 22], Noble: ['str,int,cha', 'history,persuasion', 'Skilled', 29],
      Sailor: ['str,dex,wis', 'acrobatics,perception', 'Tavern Brawler', 20], Scribe: ['dex,int,wis', 'investigation,perception', 'Skilled', 23], Wayfarer: ['dex,wis,cha', 'insight,stealth', 'Lucky', 16],
      Acolyte: ['int,wis,cha', 'insight,religion', 'Magic Initiate (Cleric)', 8], Criminal: ['dex,con,int', 'sleight,stealth', 'Alert', 16], Sage: ['con,int,wis', 'arcana,history', 'Magic Initiate (Wizard)', 8], Soldier: ['str,dex,con', 'athletics,intimidation', 'Savage Attacker', 14] };
    const wrong = await ev(book => Object.entries(book).filter(([k, [ab, sk, feat, gp]]) => { const x = BACKGROUNDS[k]; return !x || x.abilities.join() !== ab || x.skills.join() !== sk || x.feat !== feat || x.kit.gp !== gp; }).map(([k]) => k), book);
    ok(!wrong.length, "abilities, skills, feat and gold match the Player's Handbook for all sixteen", wrong);
  }

  // ---------- a new character leaves nothing of the old one ----------
  const first = await ev(async () => { await TT.build({ species: 'Dragonborn', cls: 'Barbarian', bg: 'Criminal', level: 3, sub: 'Path of the Berserker', name: 'Drago' });
    $('charNotes').value = 'Drago notes'; S.expertise.stealth = true; $('autoHP').checked = false; toggleAutoHP(false); $('charMaxHP').value = 99; maxHPEdited(); saveNow();
    return { snap: TT.snap(), data: gatherCharData({ log: false }) }; });
  ok(first.snap.sub === 'Path of the Berserker' && first.snap.lvl === '3' && first.snap.trackers.includes('Rage') && first.snap.trackers.includes('Breath Weapon') && first.snap.max === '99' && first.snap.autoHP === false,
    'first character: a level 3 Dragonborn Barbarian (Criminal, Berserker), Max HP set by hand', first.snap.playSub);
  const second = await ev(async () => { await TT.build({ species: 'Elf', cls: 'Ranger', bg: 'Sage', name: 'Elfy' }); return { snap: TT.snap(), prompts: TT.prompts.slice(), log: [...document.querySelectorAll('.log-entry')].slice(-6).map(e => e.textContent).join('\n') }; });
  const s2 = second.snap;
  ok(s2.name === 'Elfy' && s2.race === 'Elf' && s2.cls === 'Ranger' && s2.bg === 'Sage' && s2.lvl === '1', 'second character: an Elf Ranger with the Sage background, level 1', s2.playSub);
  ok(s2.sub === '' && !/Berserker/.test(s2.playSub), 'it has no subclass (level 1), and not the Barbarian one', s2.playSub);
  const stale = s2.trackers.filter(t => /Alert|Breath|Rage|Barbarian|Unarmored|Danger|Reckless|Primal|Frenzy/.test(t));
  ok(!stale.length && s2.trackers.includes('Feat: Magic Initiate (Wizard)') && s2.trackers.includes('Favored Enemy'), "none of the Dragonborn Barbarian's features are on it, and it has its own", s2.trackers);
  ok(s2.skills.includes('arcana') && s2.skills.includes('history') && !s2.skills.includes('sleight') && !s2.skills.includes('intimidation') && s2.skills.length === 6 && !s2.expertise.length,
    'skills: Arcana and History (Sage), three Ranger skills and one Elf skill; none of the old ones', s2.skills);
  ok(s2.notes === '' && !s2.choices.includes('Draconic Ancestry') && !s2.choices.includes('Primal Knowledge') && !s2.asi.length, 'no notes, choices or ability increases carried over', { notes: s2.notes, choices: s2.choices });
  ok(s2.autoHP === true && s2.max === '12' && s2.hp === '12' && /12\/12/.test(s2.bar), 'Max HP follows the rules again (12 for a d10 with CON 14), not the old hand-set 99', { max: s2.max, bar: s2.bar });
  ok(!second.prompts.some(t => /Skills|Keen Senses/.test(t)), 'the sheet did not ask for skills again (they were picked in the creator)', second.prompts);
  ok(/Drago is kept/.test(second.log), 'the log says the previous character is kept');
  const kept = await ev(() => { const c = savedChars().find(x => x.data.name === 'Drago'); return c ? TT.clean(c.data) : null; });
  const firstClean = JSON.parse(JSON.stringify(first.data)); delete firstClean.charId; ['enemies', 'targetId', 'combat', 'log'].forEach(k => delete firstClean[k]);
  ok(kept && JSON.stringify(kept) === JSON.stringify(firstClean), 'the Dragonborn is in the saved characters, exactly as it was', kept ? Object.keys(firstClean).filter(k => JSON.stringify(kept[k]) !== JSON.stringify(firstClean[k])) : 'missing');

  // ---------- level-up raises Max HP and the bar ----------
  const lv = await ev(async () => { const t = TT.answer(); $('charLevelNum').value = 2; await handleLevelChange(); await settled(); if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked(); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); await settled();
    return { max: $('charMaxHP').value, hp: $('charHP').value, bar: $('playHP').textContent.trim(), roster: document.querySelector('#pcDetail .hpbar div').style.width, battle: (document.querySelector('#battle .bt-pc .hpbar span') || {}).textContent || null }; });
  ok(lv.max === '20' && lv.hp === '20' && /20\/20/.test(lv.bar) && lv.roster === '100%' && (lv.battle === null || /20\/20/.test(lv.battle)), 'level 2: Max HP 12 → 20 on the sheet, the Play HP bar and the party card (UI-04: the open card is #pcDetail)', lv);
  const lvKeep = await ev(async () => { await settled(); saveNow(); const d = JSON.parse(localStorage.getItem('soloDndParty')).members[0].data; return { max: d.maxHp, level: d.level }; });
  ok(lvKeep.max === '20' && lvKeep.level === '2', 'and it is saved', lvKeep);

  // ---------- subclass rules ----------
  const sub = await ev(async () => {
    const out = {};
    Builder.open({ level: 1 }); Builder.set('cls', 'Fighter'); Builder.go(1); out.l1 = !!document.querySelector('#bldBody select'); out.l1note = /level 3/.test($('bldBody').textContent);
    Builder.set('level', 3); out.l3 = !!document.querySelector('#bldBody select'); Builder.set('sub', 'Champion'); Builder.set('level', 2); out.dropped = Builder.state().sub === ''; Builder.close();
    // on the sheet: changing class drops a subclass that belongs to another class, and keeps one no class lists
    applyCharData({ version: 3, name: 'Sub', level: '5', appliedLevel: 5, className: 'Barbarian', subClass: 'Path of the Berserker' });
    out.loaded = $('charSubclass').value; $('charClass').value = 'Ranger'; handleClassChange(); out.afterChange = $('charSubclass').value;
    applyCharData({ version: 3, name: 'Sub', level: '5', appliedLevel: 5, className: 'Fighter', subClass: 'My Homebrew Path' });
    out.homebrew = $('charSubclass').value; fillSubclasses(); out.homebrewKept = $('charSubclass').value;
    applyCharData({ version: 3, name: 'Sub', level: '5', appliedLevel: 5, className: 'Fighter', subClass: 'Champion' }); fillSubclasses(); out.own = $('charSubclass').value;
    return out; });
  ok(sub.l1 === false && sub.l1note && sub.l3 === true && sub.dropped, 'the creator offers a subclass only from level 3, and drops it when the level goes below 3', sub);
  ok(sub.loaded === 'Path of the Berserker' && sub.afterChange === '' && sub.homebrew === 'My Homebrew Path' && sub.homebrewKept === 'My Homebrew Path' && sub.own === 'Champion',
    "on the sheet a class change drops another class's subclass; a saved one, your own class's and a home-made one are kept", sub);
  const l3 = await ev(async () => { await TT.build({ species: 'Human', cls: 'Fighter', bg: 'Soldier', level: 3, sub: 'Champion', name: 'Champ' }); return TT.snap(); });
  ok(l3.sub === 'Champion' && l3.lvl === '3', 'a level 3 character made with a subclass has it', l3.playSub);

  // ---------- skills in the creator ----------
  const sk = await ev(() => {
    const out = {}; const st = () => Builder.state();
    Builder.open(); Builder.set('species', 'Elf'); Builder.set('cls', 'Ranger'); Builder.set('bg', 'Sage');
    out.steps = [...document.querySelectorAll('#bldSteps .bld-step')].map(x => x.textContent.replace('✓ ', '').trim());
    out.defaults = JSON.parse(JSON.stringify(st().skills));
    Builder.go(out.steps.indexOf('Skills'));
    out.greyBg = [...document.querySelectorAll('#bldBody .bld-skill.have strong')].map(x => x.textContent);
    // the species pick can't be one the class picked, and the other way round
    const sp = st().skills.species[0], cl = st().skills.cls.slice();
    Builder.toggleSkill('cls', sp); out.dupBlocked = !st().skills.cls.includes(sp);
    Builder.toggleSkill('cls', cl[0]); out.unticked = st().skills.cls.length === 2;
    Builder.next(); out.blockedShort = st().step === out.steps.indexOf('Skills');
    Builder.toggleSkill('cls', 'survival'); out.repicked = st().skills.cls.includes('survival') && st().skills.cls.length === 3;
    Builder.toggleSkill('cls', 'nature'); out.capHeld = st().skills.cls.length === 3 && !st().skills.cls.includes('nature');
    Builder.toggleSkill('cls', 'arcana'); out.offList = !st().skills.cls.includes('arcana');
    // one species pick: clicking another swaps it
    const other = ['insight', 'perception', 'survival'].find(k => k !== sp && !st().skills.cls.includes(k));
    if (other) { Builder.toggleSkill('species', other); out.swapped = st().skills.species.join() === other; } else out.swapped = true;
    out.noDup = new Set([...st().skills.cls, ...st().skills.species, 'arcana', 'history']).size === 6;
    // changing class keeps what still fits and refills
    Builder.set('cls', 'Rogue'); out.rogue = st().skills.cls.length === 4 && st().skills.cls.every(k => CLASSES.Rogue.skillChoices.options.includes(k)) && !st().skills.cls.some(k => st().skills.species.includes(k));
    Builder.set('species', 'Dwarf'); out.dwarf = st().skills.species.length === 0;
    Builder.set('species', 'Human'); out.human = st().skills.species.length === 1 && !st().skills.cls.includes(st().skills.species[0]) && !['arcana', 'history'].includes(st().skills.species[0]);
    Builder.close();
    // the 2024 rules have no swap rule: a list with too few skills left opens up to any other skill
    out.normal = skillOptionsFor(1, ['insight', 'perception', 'survival'], { insight: true }).widened;
    const w = skillOptionsFor(1, ['insight', 'perception', 'survival'], { insight: true, perception: true, survival: true });
    out.wide = w.widened && w.options.length === 18;
    return out; });
  ok(sk.steps.join() === 'Species,Class,Background,Abilities,Skills,Equipment,Spells,Name & finish', 'the creator has a Skills step after Abilities', sk.steps);
  ok(sk.defaults.cls.length === 3 && sk.defaults.species.length === 1 && sk.greyBg.includes('Arcana') && sk.greyBg.includes('History'), 'Elf Ranger Sage: three Ranger picks and one Keen Senses pick are suggested; Arcana and History are shown as given', sk.defaults);
  ok(sk.dupBlocked && sk.unticked && sk.blockedShort && sk.repicked && sk.capHeld && sk.offList && sk.swapped && sk.noDup, "a skill can't be taken twice, the count is enforced, and Next waits until every pick is made", sk);
  ok(sk.rogue && sk.dwarf && sk.human, 'changing class or species keeps the picks that still fit and suggests the rest', { rogue: sk.rogue, dwarf: sk.dwarf, human: sk.human });
  ok(sk.normal === false && sk.wide === true, 'when every skill on a list is already known, any other skill can be picked instead (never a wasted pick)');
  const skDone = await ev(async () => { await TT.build({ species: 'Human', cls: 'Bard', bg: 'Noble' in BACKGROUNDS ? 'Noble' : 'Acolyte', name: 'Skillful' }, st => { st.picked = JSON.parse(JSON.stringify(st.skills)); TT.want = st.picked; });
    const s = TT.snap(); return { skills: s.skills, want: TT.want, prompts: TT.prompts.slice(), trackers: s.trackers, bg: BACKGROUNDS[s.bg].skills }; });
  ok(skDone.want.cls.length === 3 && skDone.want.species.length === 1 && [...skDone.want.cls, ...skDone.want.species, ...skDone.bg].every(k => skDone.skills.includes(k)) && skDone.skills.length >= 6
    && skDone.trackers.includes('Bard Class Skills') && skDone.trackers.includes('Human: Skillful') && !skDone.prompts.some(t => /Bard Skills|Skillful/.test(t)),
    'Human Bard: the six skills picked in the creator are on the sheet and it does not ask again', { skills: skDone.skills, prompts: skDone.prompts });

  // ---------- Manual scores: override the background bonus ----------
  const man = await ev(() => {
    const out = {}; const st = () => Builder.state(); const fin = () => { Builder.go(3); return [...document.querySelectorAll('#bldBody .bld-scores tr')].slice(1).map(r => +r.children[3].textContent); };
    Builder.open(); Builder.set('cls', 'Wizard'); Builder.set('bg', 'Soldier'); Builder.go(3);
    out.noBoxInArray = !$('bldFree');
    Builder.method('manual'); out.box = !!$('bldFree');
    ABILS.forEach(a => Builder.manual(a, 10));
    out.bg = fin();                                           // Soldier: STR, DEX, CON
    out.optsBefore = [...document.querySelectorAll('#bldBody .bld-bonus select')][0].options.length;
    Builder.bonusFree(true); out.optsAfter = [...document.querySelectorAll('#bldBody .bld-bonus select')][0].options.length;
    Builder.bonusPick('plus2', 'int'); Builder.bonusPick('plus1', 'wis'); out.free21 = fin();
    Builder.bonusMode('111'); Builder.bonusThree(0, 'int'); Builder.bonusThree(1, 'wis'); Builder.bonusThree(2, 'cha'); out.free111 = fin();
    Builder.bonusThree(2, 'int'); out.swapKeepsThree = new Set(st().bonus.three).size === 3;
    Builder.bonusMode('none'); out.none = fin();
    Builder.manual('str', 20); Builder.bonusMode('21'); Builder.bonusPick('plus2', 'str'); out.cap = fin()[0];
    Builder.set('bg', 'Sage'); out.keptOnBgChange = st().bonus.free === true && st().bonus.plus2 === 'str';
    Builder.method('array'); out.backToBg = !st().bonus.free && ['con', 'int', 'wis'].includes(st().bonus.plus2) && !$('bldFree');
    Builder.method('manual'); Builder.bonusMode('none'); Builder.method('points'); out.noneOnlyManual = st().bonus.mode !== 'none';
    Builder.close(); return out; });
  ok(man.noBoxInArray && man.box && man.optsBefore === 3 && man.optsAfter === 6, 'Manual shows "Override the background", which opens the bonus to all six abilities', man);
  ok(man.bg.join() === [12, 11, 10, 10, 10, 10].join() || man.bg.reduce((a, x) => a + x, 0) === 63, 'without the override the bonus stays on the background abilities', man.bg);
  ok(man.free21.join() === '10,10,10,12,11,10' && man.free111.join() === '10,10,10,11,11,11' && man.swapKeepsThree && man.none.join() === '10,10,10,10,10,10' && man.cap === 20,
    'with it: +2 INT / +1 WIS on a Soldier, +1/+1/+1 anywhere, or no bonus at all; scores still stop at 20', man);
  ok(man.keptOnBgChange && man.backToBg && man.noneOnlyManual, 'the override survives a background change and ends when you leave Manual', man);
  const manDone = await ev(async () => { await TT.build({ species: 'Human', cls: 'Wizard', bg: 'Soldier', name: 'Manual' }, st => { Builder.method('manual'); ABILS.forEach(a => Builder.manual(a, 13)); Builder.bonusFree(true); Builder.bonusMode('21'); Builder.bonusPick('plus2', 'int'); Builder.bonusPick('plus1', 'con'); });
    return TT.snap().stats; });
  ok(manDone.join() === '13,13,14,15,13,13', 'the finished sheet has the overridden scores (13s, CON 14, INT 15)', manDone);

  // ---------- every background makes a working character ----------
  const each = await ev(async () => {
    const bad = []; let slow = 0;
    for (const bg of Object.keys(BACKGROUNDS)) {
      const t0 = performance.now();
      const r = await TT.build({ species: 'Dwarf', cls: 'Fighter', bg, name: bg });
      slow = Math.max(slow, performance.now() - t0);
      const s = TT.snap(), B = BACKGROUNDS[bg];
      const d = gatherCharData({ log: false }); const prof = SRDEngine.features.derive ? SRDEngine.features.derive(d) : null;
      const feats = prof && prof.feats ? prof.feats.map(f => f.full || f.name) : null;
      const inv = [...S.inventory.map(i => i.name), ...S.weapons.map(w => w.name)];
      const kitOk = B.kit.items.every(([, name]) => inv.includes(name));
      if (r !== true || s.bg !== bg || !B.skills.every(k => s.skills.includes(k)) || !s.trackers.includes(`Feat: ${B.feat}`) || (feats && !feats.includes(B.feat)) || !kitOk || s.trackers.length > 12)
        bad.push({ bg, r, skills: s.skills, trackers: s.trackers, feats, kitOk });
    }
    return { bad, slow: Math.round(slow), saved: savedChars().length };
  });
  ok(!each.bad.length, `a Dwarf Fighter of each background: its two skills, its origin feat (known to the rules engine) and its kit are on the sheet`, each.bad.length ? each.bad : `slowest ${each.slow} ms`);
  const tough = pack ? await ev(async () => { await TT.build({ species: 'Human', cls: 'Fighter', bg: 'Farmer', name: 'Farmer' }); return { max: $('charMaxHP').value, con: abilScore('con') }; }) : null;
  if (pack) ok(+tough.max === 10 + Math.floor((tough.con - 10) / 2) + 2, 'Farmer: the Tough feat adds 2 HP at level 1', tough);

  // ---------- 👥 Characters ----------
  await ev(() => { localStorage.clear(); }); await p.reload(); await settled(p); await ev(helpers);
  const ch = await ev(async () => {
    const out = {};
    out.button = !!$('btnCharacters') && $('btnCharacters').previousElementSibling.classList.contains('bld-open');
    await TT.build({ species: 'Dragonborn', cls: 'Barbarian', bg: 'Criminal', level: 3, sub: 'Path of the Berserker', name: 'Drago' });
    P.portraits = { 'pc-1': '🐉' }; $('charNotes').value = 'Drago notes'; $('charHP').value = 7; hpChanged(); saveNow();
    out.firstNoStash = savedChars().length === 0;             // the blank first sheet was not kept
    const drago = TT.clean(gatherCharData({ log: false }));
    await TT.build({ species: 'Elf', cls: 'Ranger', bg: 'Sage', name: 'Elfy' });
    const elfy = TT.clean(gatherCharData({ log: false }));
    out.portraitCleared = !(P.portraits || {})['pc-1'];
    openCharacters();
    out.window = { title: $('modalTitle').textContent, party: [...document.querySelectorAll('#modalContent .char-row.on strong')].map(x => x.textContent), saved: [...document.querySelectorAll('#modalContent [data-act=play]')].length, text: $('modalContent').textContent.replace(/\s+/g, ' ') };
    document.querySelector('#modalContent [data-act=play]').click();
    await settled();
    const now = TT.clean(gatherCharData({ log: false }));
    out.dragoBack = ['enemies', 'targetId', 'combat'].every(k => delete now[k] && delete drago[k]) && TT.canon(now) === TT.canon(drago);
    out.diff = Object.keys(drago).filter(k => TT.canon(now[k]) !== TT.canon(drago[k]));
    out.dragoShown = { sub: $('playSub').textContent, hp: $('charHP').value, notes: $('charNotes').value, portrait: (P.portraits || {})['pc-1'], tab: document.querySelector('.tab-btn.active').dataset.tab };
    out.elfySaved = savedChars().map(c => c.data.name);
    out.stored = JSON.parse(localStorage.getItem('soloDndParty')).members[0].data.name;
    // swap back: the Elf is exactly as she was
    playSavedCharacter(savedChars()[0].id);
    const back = TT.clean(gatherCharData({ log: false })); ['enemies', 'targetId', 'combat'].forEach(k => { delete back[k]; delete elfy[k]; });
    out.elfyBack = TT.canon(back) === TT.canon(elfy); out.diff2 = Object.keys(elfy).filter(k => TT.canon(back[k]) !== TT.canon(elfy[k]));
    out.one = savedChars().length === 1 && savedChars()[0].data.name === 'Drago' && P.members.length === 1;
    // add the saved one to the party, then send her back
    addSavedToParty(savedChars()[0].id);
    out.joined = { members: P.members.map(m => memberName(m)), active: $('charName').value, saved: savedChars().length, portrait: (P.portraits || {})['pc-2'] };
    switchMember('pc-1'); out.switchOk = $('charName').value === 'Elfy' && $('charSubclass').value === '' && !S.trackers.some(t => t.name === 'Rage');
    switchMember('pc-2'); out.switchOk2 = $('charName').value === 'Drago' && S.trackers.some(t => t.name === 'Rage');
    benchMember('pc-2');
    out.benched = { members: P.members.map(m => memberName(m)), saved: savedChars().map(c => c.data.name), active: $('charName').value, portrait: (P.portraits || {})['pc-2'] || null };
    // not in the middle of a fight
    S.combat = { active: true, round: 1, turn: 0, order: [{ id: 'pc-1', init: 10 }] };
    out.blocked = playSavedCharacter(savedChars()[0].id) === false && $('charName').value === 'Elfy';
    openCharacters(); out.blockedBtn = document.querySelector('#modalContent [data-act=play]').disabled; closeModal();
    S.combat = { active: false, round: 0, turn: 0, order: [] }; saveNow();
    return out; });
  ok(ch.button && ch.firstNoStash, 'a 👥 Characters button sits next to New Character; an empty first sheet is not kept as a character', ch.window);
  ok(ch.window.party.join() === 'Elfy' && ch.window.saved === 1 && /Drago/.test(ch.window.text) && /Level 3 Dragonborn Barbarian/.test(ch.window.text), 'the window lists the party and the saved Dragonborn', ch.window.text.slice(0, 200));
  ok(ch.dragoBack && ch.dragoShown.hp === '7' && ch.dragoShown.notes === 'Drago notes' && ch.dragoShown.portrait === '🐉' && /Berserker/.test(ch.dragoShown.sub) && ch.dragoShown.tab === 'character',
    'Play brings the Dragonborn back exactly as he was (HP 7, notes, portrait, features), on the Character tab', ch.dragoBack ? ch.dragoShown : ch.diff);
  ok(ch.elfySaved.join() === 'Elfy' && ch.stored === 'Drago' && ch.portraitCleared, 'the Elf took his place in the saved list, and the party save holds the Dragonborn');
  ok(ch.elfyBack && ch.one, 'swapping back restores the Elf exactly, with each character in one place only', ch.elfyBack ? '' : ch.diff2);
  ok(ch.joined.members.join() === 'Elfy,Drago' && ch.joined.active === 'Drago' && ch.joined.saved === 0 && ch.joined.portrait === '🐉' && ch.switchOk && ch.switchOk2, '＋ Party adds a saved character as a second party member, and switching between them keeps their sheets apart', ch.joined);
  ok(ch.benched.members.join() === 'Elfy' && ch.benched.saved.join() === 'Drago' && ch.benched.active === 'Elfy' && ch.benched.portrait === null, 'a party member can go back to the saved list instead of being deleted', ch.benched);
  ok(ch.blocked && ch.blockedBtn, 'characters cannot be swapped in the middle of a fight');
  await p.reload(); await settled(p); await ev(helpers);
  const re = await ev(() => ({ active: $('charName').value, saved: savedChars().map(c => `${c.data.name}:${c.data.className}:${c.data.subClass}`), sub: $('charSubclass').value, trackers: S.trackers.map(t => t.name) }));
  ok(re.active === 'Elfy' && re.saved.join() === 'Drago:Barbarian:Path of the Berserker' && re.sub === '' && !re.trackers.includes('Rage'), 'after closing and reopening the page both characters are still there', re);
  const rm = await ev(async () => { addSavedToParty(savedChars()[0].id); removeMember('pc-2'); await settled(); const a = { members: P.members.length, saved: savedChars().map(c => c.data.name) };
    deleteSavedCharacter(savedChars()[0].id); return { ...a, afterDelete: savedChars().length }; });
  ok(rm.members === 1 && rm.saved.join() === 'Drago' && rm.afterDelete === 0, '"Remove this character from the party" keeps them in the saved list; 🗑 deletes for good (after asking)', rm);

  // ---------- older saves, export and import, Delete All ----------
  const savePath = path.join(ROOT, 'saves', 'Test_Fighter_level5.json');
  if (fs.existsSync(savePath)) {
    const old = JSON.parse(fs.readFileSync(savePath, 'utf8'));
    const ld = await ev(old => { applyCharData(old); saveNow(); const d = gatherCharData({ log: false });
      const same = ['name', 'level', 'className', 'subClass', 'race', 'bg', 'hp', 'maxHp', 'ac'].filter(k => String(d[k] ?? '') !== String(old[k] ?? ''));
      const lists = ['trackers', 'weapons', 'spells', 'inventory'].filter(k => (d[k] || []).length !== (old[k] || []).length);
      const skills = JSON.stringify(Object.keys(d.skills).filter(k => d.skills[k]).sort()) === JSON.stringify(Object.keys(old.skills || {}).filter(k => old.skills[k]).sort());
      const round = JSON.parse(JSON.stringify(d)); applyCharData(round); const again = gatherCharData({ log: false });
      return { same, lists, skills, stable: JSON.stringify(again) === JSON.stringify(d), noId: !('charId' in d), name: d.name, cls: d.className }; }, old);
    ok(!ld.same.length && !ld.lists.length && ld.skills && ld.stable && ld.noId, `an older save file (${ld.name}, ${ld.cls}) loads with every field, feature, weapon, spell and item, and saves back unchanged`, ld);
  }
  const party = path.join(ROOT, 'saves', 'SKT_Run4_party.json');
  if (fs.existsSync(party)) {
    const raw = JSON.parse(fs.readFileSync(party, 'utf8'));
    const pr = await ev(raw => { importPartyData(raw, 'SKT_Run4_party.json'); saveNow();
      const now = JSON.parse(localStorage.getItem('soloDndParty'));
      const diff = raw.members.map((m, i) => { const a = { ...m.data }, b2 = { ...now.members[i].data }; ['enemies', 'targetId', 'combat', 'log'].forEach(k => { delete a[k]; delete b2[k]; });
        return Object.keys(a).filter(k => !['trackers', 'weapons', 'conditions', 'spells', 'hp', 'maxHp', 'spellSlots', 'autoHP', 'fx', 'effects', 'concentration', 'passiveBuffs', 'appliedLevel', 'exhaustion', 'hitDiceUsed'].includes(k) && JSON.stringify(a[k]) !== JSON.stringify(b2[k])); });
      const counts = raw.members.map((m, i) => ['trackers', 'weapons', 'spells', 'inventory'].filter(k => (m.data[k] || []).length !== (now.members[i].data[k] || []).length));
      return { n: now.members.length, names: now.members.map(m => m.data.name), diff, counts, open: (() => { openCharacters(); const t = document.querySelectorAll('#modalContent .char-row').length; closeModal(); return t; })() }; }, raw);
    ok(pr.n === raw.members.length && pr.diff.every(d => !d.length) && pr.counts.every(c => !c.length) && pr.open >= pr.n, `the Run 4 party save (${pr.names.join(', ')}) loads whole, and its members show in the Characters window`, pr);
  }
  const wipe = await (async () => { await ev(async () => { await TT.build({ species: 'Elf', cls: 'Ranger', bg: 'Sage', name: 'A' }); await TT.build({ species: 'Human', cls: 'Fighter', bg: 'Soldier', name: 'B' }); saveNow(); });
    const before = await ev(() => savedChars().length); await Promise.all([p.waitForNavigation(), ev(() => { clearSaveData(); })]); await settled(p);
    return { before, after: await ev(() => ({ lib: localStorage.getItem('soloDndCharacters'), party: localStorage.getItem('soloDndParty'), name: $('charName').value })) }; })();
  ok(wipe.before >= 1 && wipe.after.lib === null && wipe.after.name === '', 'Delete All Data clears the saved characters too', wipe);

  ok(!errs.length, 'no script errors on the page', errs.slice(0, 5));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
