// Multiclassing on the character sheet (js/multiclass.js, js/character.js, js/state.js; the rules side is
// engine/dev/multiclass.test.js): the level-up asks which class gets the level and checks the 13+ prerequisites,
// a new class brings its multiclass proficiencies (saving throws stay the first class's), Hit Points use each
// level's own class die, Hit Dice are a pool per die size (Short Rest spends them apart), subclasses and ASIs come
// at each class's own levels, tracker uses scale with their class's level, the Multiclass Spellcaster slots with
// Pact Magic slots apart, a spell cast as its class uses that class's ability, lowering the level takes it off the
// class that gained it last, saves round-trip (and a save with only d.classes loads), and a one-class save is unchanged.
// Run: node tests/multiclass-sheet.test.js <path to SoloPlay>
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

  await ev(() => {
    window.TT = {};
    // answers every prompt: a choice button whose text matches TT.want (else the first one), skills, ASI (+2 to the first score)
    TT.want = null; TT.seen = [];
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      TT.seen.push($('modalContent').innerText.slice(0, 2000));
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')];
      if (btns.length) { const w = TT.want && btns.find(x => TT.want.test(x.textContent)); (w || btns[0]).click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl, stats, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: '', bg: '', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', autoHP: true,
      stats: Object.assign({ str: 16, dex: 14, con: 14, int: 14, wis: 10, cha: 8 }, stats || {}), saves: {}, trackers: [], weapons: [] }, extra || {});
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 10000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    TT.make = async (name, cls, lvl, stats, extra) => { applyCharData(TT.hero(name, cls, lvl, stats, extra)); return TT.run(() => syncFeatures()); };
    TT.level = async (to, want) => { TT.want = want || null; TT.seen = []; $('charLevelNum').value = to; const r = await TT.run(() => handleLevelChange()); TT.want = null; return r; };
    TT.tr = name => S.trackers.find(x => x.name === name) || null;
    TT.dice = v => { TT.rnd = TT.rnd || Math.random; Math.random = v === null ? TT.rnd : () => v; };
  });

  // ---------- one class: nothing changes ----------
  let r = await ev(async () => {
    await TT.make('Solo', 'Fighter', 1, { int: 8, dex: 10 });
    return { log: S.classLog, line: $('classLine').style.display, hd: $('hitDiceLeft').textContent, hp: $('charMaxHP').value, d: 'classes' in gatherCharData({ log: false }) };
  });
  ok(r.log === null && r.line === 'none' && r.hd === '1/1 left' && r.hp === '12' && !r.d, 'a one-class character has no class log, no class line, the usual Hit Dice and HP, and no d.classes', r);
  r = await ev(async () => { applyCharData(TT.hero('Lone', 'Wizard', 1, { str: 8, dex: 10, con: 14, int: 16, wis: 10, cha: 8 })); await TT.run(() => syncFeatures());
    const res = await TT.level(2); return { res, seen: TT.seen.filter(s => /which class/.test(s)).length, log: S.classLog, lvl: S.appliedLevel }; });
  ok(r.res === 'ok' && r.seen === 0 && r.log === null && r.lvl === 2, 'a level-up with no other class open asks nothing about classes', r);

  // ---------- Fighter 1 -> Wizard: the class question and the prerequisites ----------
  r = await ev(async () => {
    await TT.make('Mixa', 'Fighter', 1, { str: 16, dex: 14, con: 14, int: 14, wis: 10, cha: 8 });
    const res = await TT.level(2, /Wizard/);
    const q = TT.seen.find(s => /which class/.test(s)) || '';
    return { res, q, log: S.classLog, line: $('classLine').textContent, shown: $('classLine').style.display, saves: ABILS.filter(a => $(`save${a.toUpperCase()}`).checked),
      prof: !!TT.tr('Multiclass: Wizard'), hp: $('charMaxHP').value, hd: $('hitDiceLeft').textContent, slots: S.spellSlots[1].max, ab: $('spellAbility').value,
      classes: gatherCharData({ log: false }).classes };
  });
  ok(r.res === 'ok' && /Fighter 2/.test(r.q) && /Wizard 1 \(new class\)/.test(r.q), 'the level-up asks which class gets level 2: keep Fighter or a new class', r.q.slice(0, 200));
  ok(!/Paladin|Sorcerer|Bard|Warlock|Cleric|Druid|Monk|Ranger/.test(r.q) && /Barbarian/.test(r.q) && /Rogue/.test(r.q), 'only classes whose prerequisites are met are offered (CHA 8, WIS 10: no Paladin, Sorcerer, Cleric, Monk, Ranger; Barbarian and Rogue yes)', r.q.slice(0, 300));
  ok(JSON.stringify(r.log) === '["Fighter","Wizard"]' && r.line === 'Fighter 1 / Wizard 1' && r.shown === '', 'Wizard took level 2: the class line reads "Fighter 1 / Wizard 1"', r);
  ok(JSON.stringify(r.saves) === '["str","con"]' && r.prof, 'saving throws stay the Fighter\'s; a "Multiclass: Wizard" card holds the new proficiencies', r);
  ok(r.hp === '18' && r.hd === 'd10 1/1 · d6 1/1', 'HP: Fighter d10 at level 1 + Wizard average 4, CON +2 each = 18; Hit Dice d10 1/1 · d6 1/1', r);
  ok(r.slots === 2 && r.ab === 'int', 'Wizard 1: two level 1 slots, and the Fighter now casts with INT', r);
  ok(JSON.stringify(r.classes) === JSON.stringify([{ className: 'Fighter', level: 1, subClass: '' }, { className: 'Wizard', level: 1, subClass: '' }]), 'the save carries d.classes for the rules engine', r.classes);

  // ---------- more Wizard levels: subclass at Wizard 3, ASI at Wizard 4, trackers by class level ----------
  r = await ev(async () => {
    for (let L = 3; L <= 6; L++) await TT.level(L, /^Wizard/);
    const sw = TT.tr('Second Wind'), prof = FX.profile();
    return { log: S.classLog, sub: S.classSubs.Wizard, fsub: $('charSubclass').value, asi: Object.keys(S.asi), sw: sw && sw.max, hp: $('charMaxHP').value, slots: [1, 2, 3].map(i => S.spellSlots[i].max),
      wl: prof.classLevel('Wizard'), fl: prof.classLevel('Fighter'), line: $('classLine').textContent, play: $('playSub').textContent, hd: $('hitDiceLeft').textContent };
  });
  ok(JSON.stringify(r.log) === '["Fighter","Wizard","Wizard","Wizard","Wizard","Wizard"]' && r.wl === 5 && r.fl === 1, 'Wizard took levels 3-6: Fighter 1 / Wizard 5', r);
  ok(!!r.sub && r.fsub === '', 'a Wizard subclass is asked at Wizard level 3; the Fighter (level 1) has none', r);
  ok(JSON.stringify(r.asi) === '["5"]', 'one ASI, at character level 5 (Wizard 4), none at character level 4', r.asi);
  ok(r.sw === 2, 'Second Wind uses go by the Fighter level (1: two uses), not the character level 6', r.sw);
  ok(r.hp === String(10 + 5 * 4 + 6 * 2), 'HP 10 + 5 x 4 (Wizard average) + 6 x CON 2 = 42', r.hp);
  ok(JSON.stringify(r.slots) === '[4,3,2]', 'slots of a level 5 caster (Wizard 5 + Fighter 0): 4/3/2', r.slots);
  ok(/Fighter 1 \/ Wizard 5/.test(r.line) && /Fighter 1 \/ Wizard 5/.test(r.play) && r.hd === 'd10 1/1 · d6 5/5', 'the Character and Play tabs show "Fighter 1 / Wizard 5"; Hit Dice d10 1/1 · d6 5/5', r);

  // ---------- Short Rest: a pool per die ----------
  r = await ev(async () => {
    $('charHP').value = 5; hpChanged();
    TT.dice(0.999);
    const done = takeShortRest();
    const btns = [...document.querySelectorAll('#modalContent .sr-die')].map(x => x.textContent);
    document.querySelector('#modalContent .sr-die[data-die="6"]').click();
    document.querySelector('#modalContent .sr-die[data-die="10"]').click();
    const off = document.querySelector('#modalContent .sr-die[data-die="10"]').disabled;
    $('srDone').click(); await done; TT.dice(null);
    return { btns, off, by: S.hitDiceBy, used: S.hitDiceUsed, hp: $('charHP').value, hd: $('hitDiceLeft').textContent };
  });
  ok(r.btns.length === 2 && /d10/.test(r.btns[0]) && /d6/.test(r.btns[1]), 'the Short Rest has a button per die size', r.btns);
  ok(r.by[6] === 1 && r.by[10] === 1 && r.used === 2 && r.off && r.hd === 'd10 0/1 · d6 4/5', 'spending a d6 and the d10 counts each pool apart; the empty d10 pool is off', r);
  ok(r.hp === String(5 + 6 + 2 + 10 + 2), 'healed d6 6 + 2 and d10 10 + 2', r.hp);
  r = await ev(() => { takeLongRest(); return { by: S.hitDiceBy, hd: $('hitDiceLeft').textContent }; });
  ok(JSON.stringify(r.by) === '{}' && r.hd === 'd10 1/1 · d6 5/5', 'a Long Rest restores every pool', r);
  r = await ev(() => { S.hitDiceUsed = 2; S.hitDiceBy = {}; renderHitDice(); const a = $('hitDiceLeft').textContent; S.hitDiceUsed = 0; renderHitDice(); return { a, b: $('hitDiceLeft').textContent }; });
  ok(r.a === 'd10 0/1 · d6 4/5' && r.b === 'd10 1/1 · d6 5/5', 'Hit Dice spent or regained without a die size (a campaign) count on the biggest dice first and come back to the smallest first', r);

  // ---------- spells as their class ----------
  r = await ev(async () => {
    $('statCha').value = 16; refreshSheet();
    const before = { dc: spellDC() };
    S.spells.push({ id: 9901, name: 'Test Spell', level: '0', damage: '' }, { id: 9902, name: 'Test Spell 2', level: '0', damage: '', cls: 'Fighter' });
    const inWiz = MC.withClass('Wizard', () => spellDC());
    return { before, inWiz, by: $('spellByClass').style.display };
  });
  ok(r.before.dc === 8 + 3 + 2 && r.inWiz === 13, 'spell DC: INT (Wizard) 13', r);
  ok(r.by === 'none', 'one casting class: no per-class line on the Spells tab', r);

  // ---------- lowering the level ----------
  r = await ev(async () => {
    await TT.level(5);
    const a = { log: S.classLog.slice(), asi: Object.keys(S.asi) };
    await TT.level(4);
    const b = { log: S.classLog.slice(), asi: Object.keys(S.asi), sub: S.classSubs.Wizard || '' };
    await TT.level(2);
    const c = { sub: S.classSubs.Wizard || '', line: $('classLine').textContent };
    await TT.level(1);
    return { a, b, c, log: S.classLog, prof: !!TT.tr('Multiclass: Wizard'), shown: $('classLine').style.display, hp: $('charMaxHP').value, slots: S.spellSlots[1].max, hd: $('hitDiceLeft').textContent };
  });
  ok(r.a.log.length === 5 && r.a.log[4] === 'Wizard' && JSON.stringify(r.a.asi) === '["5"]', 'level 6 -> 5: the last Wizard level goes; the ASI taken at level 5 stays', r.a);
  ok(JSON.stringify(r.b.asi) === '[]' && r.b.sub, 'level 5 -> 4: the ASI of character level 5 is undone; Wizard 3 keeps its subclass', r.b);
  ok(r.c.sub === '' && r.c.line === 'Fighter 1 / Wizard 1', 'level 2: Wizard 1, its subclass is gone', r.c);
  ok(r.log === null && !r.prof && r.shown === 'none' && r.hp === '12' && r.hd === '1/1 left' && r.slots === 0, 'back to level 1: Fighter only, the Multiclass card and the Wizard slots are gone, HP and Hit Dice as a Fighter 1', r);

  // ---------- saves ----------
  r = await ev(async () => {
    await TT.make('Rook', 'Rogue', 1, { str: 10, dex: 16, con: 14, int: 13, wis: 10, cha: 8 });
    await TT.level(2, /^Rogue/); await TT.level(3, /^Rogue/); await TT.level(4, /^Wizard/);
    const d = gatherCharData({ log: false });
    applyCharData(TT.hero('Blank', 'Cleric', 1)); const mid = { log: S.classLog };
    applyCharData(JSON.parse(JSON.stringify(d)));
    return { d: { classes: d.classes, classLog: d.classLog }, mid, log: S.classLog, line: $('classLine').textContent, sneak: FX.profile().classLevel('Rogue') };
  });
  ok(r.mid.log === null && JSON.stringify(r.log) === '["Rogue","Rogue","Rogue","Wizard"]' && /Rogue 3 (\(Thief\) )?\/ Wizard 1/.test(r.line) && r.sneak === 3, 'a multiclass save round-trips (and another character in between has none)', r);
  r = await ev(() => {
    applyCharData(TT.hero('Kit', 'Rogue', 5, { dex: 16 }, { classes: [{ className: 'Rogue', level: 3, subClass: 'Thief' }, { className: 'Fighter', level: 2, subClass: '' }], subClass: 'Thief' }));
    const prof = FX.profile();
    return { log: S.classLog, line: $('classLine').textContent, rl: prof.classLevel('Rogue'), fl: prof.classLevel('Fighter'), hd: $('hitDiceLeft').textContent };
  });
  ok(JSON.stringify(r.log) === '["Rogue","Rogue","Rogue","Fighter","Fighter"]' && /Rogue 3 \(Thief\) \/ Fighter 2/.test(r.line) && r.rl === 3 && r.fl === 2 && r.hd === 'd10 2/2 · d8 3/3', 'a save with only d.classes (Rogue 3 / Fighter 2) loads as a multiclass character', r);

  // ---------- Pact Magic with another caster ----------
  r = await ev(async () => {
    await TT.make('Hex', 'Sorcerer', 1, { str: 8, dex: 14, con: 14, int: 10, wis: 10, cha: 16 });
    await TT.level(2, /^Warlock/);
    const s1 = S.spellSlots[1];
    const a = { max: s1.max, pact: s1.pact, flag: S.pactSlots, note: /Pact Magic slots \(1 at level 1\)/.test($('spellSlotsContainer').textContent) };
    s1.used = 3; const done = takeShortRest(); $('srDone').click(); await done;
    const b = S.spellSlots[1].used;
    const by = $('spellByClass').textContent;
    return { a, b, by };
  });
  ok(r.a.max === 3 && r.a.pact === 1 && r.a.flag === false && r.a.note, 'Sorcerer 1 / Warlock 1: two level 1 slots + one Pact slot, shown as such', r.a);
  ok(r.b === 2, 'a Short Rest gives back the Pact slot only', r.b);
  ok(/Sorcerer \(CHA\): DC/.test(r.by) && /Warlock \(CHA\): DC/.test(r.by), 'two casting classes: the Spells tab shows each one\'s DC', r.by);

  // ---------- the character creator builds one class ----------
  r = await ev(async () => {
    applyCharData(TT.hero('Q', 'Fighter', 1, { str: 16, dex: 14, int: 14 }));
    await TT.run(() => syncFeatures());
    TT.seen = [];
    $('charLevelNum').value = 3;
    const res = await TT.run(() => MC.quietly(() => handleLevelChange()));
    return { res, asked: TT.seen.some(s => /which class/.test(s)), log: S.classLog };
  });
  ok(r.res === 'ok' && !r.asked && r.log === null, 'a level-up run quietly (the character creator) does not ask about classes', r);

  // ---------- stage 3: everything else that reads the class ----------
  r = await ev(() => {
    applyCharData(TT.hero('Kit', 'Fighter', 5, { dex: 16, int: 14 }, { classes: [{ className: 'Fighter', level: 3, subClass: 'Eldritch Knight' }, { className: 'Rogue', level: 2, subClass: '' }], subClass: 'Eldritch Knight',
      inventory: [{ id: 1, name: 'Spell Scroll: Shield', qty: 1 }] }));
    const sum = charSummary(gatherCharData({ log: false }));
    const tools = Tools.inferred();
    const other = Tools.inferred({ className: 'Fighter', classes: [{ className: 'Fighter', level: 3 }, { className: 'Rogue', level: 2 }], bg: '', notes: '' });
    const arc = window.Bastion ? Bastion.qualifies('arcaneStudy') : 'n/a';
    const sc = (Scrolls.list()[0] || {});
    applyCharData(TT.hero('Kat', 'Fighter', 5, { dex: 16 }));
    const one = { sum: charSummary(gatherCharData({ log: false })), tools: Tools.inferred(), arc: window.Bastion ? Bastion.qualifies('arcaneStudy') : 'n/a' };
    return { sum, tools, other, arc, sc: { ok: sc.ok, why: sc.why }, one };
  });
  ok(/Fighter 3 \/ Rogue 2/.test(r.sum) && !/Rogue/.test(r.one.sum) && /Fighter/.test(r.one.sum), 'the party list shows the class line of a multiclass character (one class: as before)', [r.sum, r.one.sum]);
  const thieves = a => a.some(x => /^Thieves/.test(x));
  ok(thieves(r.tools) && thieves(r.other) && !thieves(r.one.tools), 'Rogue as a later class brings Thieves\' Tools (on the sheet and for a party member)', r);
  ok(r.sc.ok === true, 'an Eldritch Knight in a multiclass reads Wizard scrolls', r.sc);
  r = await ev(() => {
    applyCharData(TT.hero('Vex', 'Rogue', 5, { dex: 16, int: 14 }, { classes: [{ className: 'Rogue', level: 2, subClass: '' }, { className: 'Wizard', level: 3, subClass: '' }], inventory: [{ id: 1, name: 'Spell Scroll: Shield', qty: 1 }] }));
    const multi = Bastion.qualifies('arcaneStudy'), scroll = (Scrolls.list()[0] || {}).ok;
    applyCharData(TT.hero('Vix', 'Rogue', 5, { dex: 16, int: 14 }, { inventory: [{ id: 1, name: 'Spell Scroll: Shield', qty: 1 }] }));
    return { multi, one: Bastion.qualifies('arcaneStudy'), scroll, scrollOne: (Scrolls.list()[0] || {}).ok };
  });
  ok(r.scroll === true && r.scrollOne === false, 'a scroll on a later class\'s list (Rogue 2 / Wizard 3 reads Shield; a Rogue 5 cannot)', r);
  ok(!/Arcane Focus/.test(r.multi) && /Arcane Focus/.test(r.one), 'the Bastion counts every class: Rogue 2 / Wizard 3 can build an Arcane Study, a Rogue 5 cannot', r);

  ok(!errs.length, 'no errors on the page', errs.slice(0, 5).join(' | '));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
