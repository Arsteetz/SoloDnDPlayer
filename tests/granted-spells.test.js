// Spells a feat, species trait or feature gives, and the AC box following Dexterity.
//   1. every `spells` name in the loaded packs is a spell the app knows; every `spellPick` has enough to choose from
//   2. Arcane Overload (the reported bug): Sync puts Fire Bolt on the Spells page, sets a spellcasting ability for a
//      character that had none (the best of INT, WIS, CHA), and a second Sync adds nothing twice
//   3. Arcane Overload's card arms it: the next Evocation damage roll adds the Proficiency Bonus and spends the use;
//      a spell of another school doesn't
//   4. a leveled spell is cast once per Long Rest without a slot; spellsCard: the feat's own card counts it (Telepathic);
//      at will (Drow High Magic: Detect Magic) is never used up; spellsFree: false needs a slot (Emerald Enclave Fledgling)
//   5. a spell you choose (Fey-Touched: a level 1 Divination or Enchantment spell) is asked for once
//   6. Evocation Adept: only the spells you have slots for
//   7. AC with armor worn follows Dexterity: Leather 15 -> 18 DEX is AC 13 -> 15; Half Plate stops at +2; Chain Mail
//      doesn't move; an AC typed by hand is kept; an old save (Leather, DEX 18, AC still 13) is put right once
//   8. switching between two party members doesn't move either one's AC
//   9. armor that is worse than a feature's AC without it is pointed out by the AC box
//  10. Paladin: Divine Smite and Find Steed are free casts counted by the Paladin's Smite and Faithful Steed cards (the
//      Divine Smite button shares the card, and only arms it: nothing is spent until a melee hit); a second cast spends a
//      slot; a Long Rest brings both back
//  11. Minoa's Magic: its spells arrive by level and cost 1, 2 and 3 motes of the feat's card
//  12. Geomancy Initiate: the eight land spells share one cast per Long Rest, and no slot casts them
//  13. Rune Shaper: one rune spell is asked for, a second from level 9, a third from level 17
//  14. Boon of Misty Escape: 1 HP instead of 0 once per Long Rest, then 10 HP at the start of each turn while its card is on
//  15. a party saved before the AC fix: every member's AC is put right when it loads, once (last: it reloads the page)
// Skipped (and passes) when the private packs are not installed.   Run: node tests/granted-spells.test.js [path to SoloPlay]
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
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const done = async () => { ok(!errs.length, 'no page errors', errs.slice(0, 3)); console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`); await b.close(); process.exit(fails ? 1 : 0); };

  if (!await ev(() => ['au', 'phb', 'frhof', 'xge-options', 'xge'].filter(id => SRDEngine.content.packs().some(x => x.id === id)).length >= 3 && !!SRDEngine.features.FEATS['Arcane Overload'] && !!SRDEngine.features.FEATS['Drow High Magic'])) {
    console.log('SKIP: the private packs are not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0);
  }
  await ev(() => {
    window.TT = {};
    // answers the windows a Sync opens: the first free boxes of a "choose N" window, then Confirm; else the first choice
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      if ($('fxPickOk')) { const want = parseInt(($('fxPickMsg').textContent.match(/of (\d+)/) || [])[1]) || 1; [...document.querySelectorAll('.fx-cb')].filter(x => !x.disabled).slice(0, want).forEach(x => { if (!x.checked) x.click(); }); $('fxPickOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.sync = async () => { const t = TT.answer(); const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); return r; };
    TT.make = async (cls, lvl, extra) => {
      applyCharData(Object.assign({ version: 3, name: 'T', level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '40', maxHp: '40', ac: '12', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 10, dex: 14, con: 14, int: 10, wis: 12, cha: 16 }, saves: {}, spellAbility: '', weapons: [], trackers: [], choices: { Versatile: 'Alert' } }, extra || {}));
      return TT.sync();
    };
    TT.feat = n => ({ id: newId(), name: `Feat: ${n}`, max: 0, used: 0, recharge: 'long' });
    TT.spell = n => S.spells.find(x => x.name === n);
    TT.card = n => S.trackers.find(t => t.name.replace(/^Feat:\s*/, '') === n);
    TT.slotsUsed = () => Object.values(S.spellSlots).reduce((k, q) => k + (q.used || 0), 0);
    TT.log = k => [...document.querySelectorAll('.log-entry')].slice(-(k || 1)).map(e => e.innerText).join('\n');
  });

  // ---------- 1. the packs' data ----------
  let r = await ev(() => {
    const F = SRDEngine.features, D = Object.values(SRDEngine.SPELLS), bad = [], thin = []; let defs = 0;
    const chk = (w, d) => {
      if (!d || typeof d !== 'object') return;
      if (d.spells && !Array.isArray(d.spells)) { defs++; Object.values(d.spells).flat().forEach(x => { if (!SRDEngine.SPELLS[SRDEngine.spellSlug(x)]) bad.push(`${w}: ${x}`); }); }
      (d.spellPick || []).forEach(sp => { defs++; const low = xs => [].concat(xs || []).map(x => String(x).toLowerCase()), L = low(sp.lists), Sc = low(sp.schools), N = low(sp.names);
        const k = D.filter(x => N.length ? N.includes(x.name.toLowerCase()) : (x.level || 0) === (sp.level || 0) && (!L.length || (x.classes || []).some(c => L.includes(c.toLowerCase()))) && (!Sc.length || Sc.includes(String(x.school).toLowerCase()))).length;
        if (k < (sp.count || 1)) thin.push(`${w}: ${k}`); });
      (Array.isArray(d.choices) ? d.choices : []).forEach(c => chk(`${w} → ${c && c.name}`, c));
    };
    Object.entries(F.FEATS).forEach(([k, d]) => chk(k, d));
    Object.entries(F.SPECIES).forEach(([k, t]) => t.forEach(x => chk(`${k} / ${x.name}`, x)));
    Object.entries(F.CLASSES).forEach(([k, t]) => t.forEach(x => chk(`${k} / ${x.name}`, x)));
    Object.entries(F.SUBCLASSES).forEach(([k, t]) => t.features.forEach(x => chk(`${k} / ${x.name}`, x)));
    return { defs, bad, thin, probs: SRDEngine.content.packs().flatMap(x => (x.problems || []).filter(q => q.level === 'error').map(q => `${x.id}: ${q.entry} ${q.message || q.msg || ''}`)) };
  });
  ok(r.defs > 100 && !r.bad.length, `every spell a feature names is a spell the app knows (${r.defs} features)`, r.bad.slice(0, 5));
  ok(!r.thin.length, 'every spell choice has enough spells to choose from', r.thin);
  ok(!r.probs.length, 'the packs load without errors', r.probs.slice(0, 3));

  // ---------- 2. Arcane Overload gives Fire Bolt ----------
  r = await ev(async () => {
    const out = { sync: await TT.make('Fighter', 5, { trackers: [TT.feat('Arcane Overload')] }) };
    const s = TT.spell('Fire Bolt');
    out.spell = s && { level: s.level, slug: s.slug, damage: s.damage, src: s.src, notes: s.notes };
    out.ability = $('spellAbility').value; out.count = S.spells.length; out.card = TT.card('Arcane Overload') && TT.card('Arcane Overload').max;
    out.log = /Spells: Fire Bolt/.test(TT.log(3)) && /Spellcasting ability: CHA/.test(TT.log(3));
    await TT.sync(); out.again = S.spells.length;
    showTab('play'); if (window.Battle && Battle.render) Battle.render(); await settled();
    out.bar = !!document.querySelector('.bt-act[data-uid="s:Fire Bolt"]');
    return out;
  });
  ok(r.sync === 'ok' && r.spell && r.spell.level === 'C' && r.spell.slug === 'fire-bolt' && /1d10 Fire/.test(r.spell.damage) && r.spell.notes === 'Arcane Overload', 'Sync puts Fire Bolt on the Spells page', r.spell);
  ok(r.ability === 'cha', 'a character with no spellcasting ability gets the best of INT, WIS and CHA', r.ability);
  ok(r.log, 'the Sync line says so');
  ok(r.count === 1 && r.again === 1 && r.card === 1, 'one spell, one card with one use; a second Sync adds nothing', [r.count, r.again, r.card]);
  ok(r.bar, 'Fire Bolt is on the action bar');
  r = await ev(async () => { const out = { sync: await TT.make('Wizard', 5, { spellAbility: 'int', trackers: [TT.feat('Arcane Overload')] }) }; out.ability = $('spellAbility').value; out.has = !!TT.spell('Fire Bolt'); return out; });
  ok(r.has && r.ability === 'int', 'a caster keeps its own spellcasting ability', r.ability);

  // ---------- 3. Arcane Overload's use ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Fighter', 5, { trackers: [TT.feat('Arcane Overload')] });
    S.spells.push({ id: 9001, name: 'Chill Touch', slug: 'chill-touch', level: 'C', damage: '1d10 Necrotic' });
    $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy();
    const foe = S.enemies[0]; foe.ac = 1; foe.hp = foe.maxHp = 500; S.targetId = foe.id;
    // no fight here: a cast at a foe outside one is a surprise strike that rolls Initiative (js/initiative.js), and the next casts
    // would then be refused ("Action already used this turn" after a natural 1, or "Not your turn" when the Ogre won it)
    const fight = window.startCombat; window.startCombat = () => {};
    const card = TT.card('Arcane Overload');
    useFeature(card.id); out.armed = !!S.fx.feats.overload && card.used === 0; out.armLog = TT.log();
    const cast = id => { const before = document.querySelectorAll('.log-entry').length; for (let i = 0; i < 12; i++) { castSpell(id, { targets: [foe.id] }); const t = [...document.querySelectorAll('.log-entry')].slice(before).map(e => e.innerText).join('\n'); if (/HIT|CRIT/i.test(t) && /Arcane Overload|\d+d10/.test(t)) return t; } return [...document.querySelectorAll('.log-entry')].slice(before).map(e => e.innerText).join('\n'); };
    out.other = cast(9001); out.stillArmed = !!S.fx.feats.overload && card.used === 0;
    out.fire = cast(TT.spell('Fire Bolt').id); out.spent = !S.fx.feats.overload && card.used === 1;
    out.fire2 = cast(TT.spell('Fire Bolt').id);
    useFeature(card.id); out.none = !S.fx.feats.overload && /No uses/.test(TT.log());
    takeLongRest(); out.rest = TT.card('Arcane Overload').used === 0;
    window.startCombat = fight;
    return out;
  });
  ok(r.armed && /armed/.test(r.armLog), 'clicking the card arms it without spending the use', r.armLog);
  ok(!/Arcane Overload/.test(r.other) && r.stillArmed, 'a Necromancy cantrip leaves it armed');
  ok(/\+3 \(Arcane Overload\)/.test(r.fire) && r.spent, 'Fire Bolt\'s damage roll adds the Proficiency Bonus and spends the use', r.fire.slice(0, 200));
  ok(!/Arcane Overload/.test(r.fire2), 'the next Fire Bolt has no bonus');
  ok(r.none && r.rest, 'no uses left: the usual line; a Long Rest gives it back');

  // ---------- 4. how the spells are cast ----------
  r = await ev(async () => {
    const out = {};
    // once per Long Rest without a slot (Fighter: no slots at all)
    await TT.make('Fighter', 5, { trackers: [TT.feat('Cloying Mists')] });
    let s = TT.spell('Fog Cloud'); out.fog = s && s.notes;
    out.free1 = castSpell(s.id) === true; if (S.concentration) Spells.endConcentration('test'); out.free2 = castSpell(s.id) === false;
    takeLongRest(); out.free3 = Spells.freeCast(TT.spell('Fog Cloud'));
    // the feat's own card counts it
    await TT.make('Fighter', 5, { trackers: [TT.feat('Telepathic')] });
    s = TT.spell('Detect Thoughts'); out.tele = s && s.notes; const card = TT.card('Telepathic'); out.cardMax = card && card.max;
    out.t1 = castSpell(s.id) === true && card.used === 1 && !s.freeUsed; if (S.concentration) Spells.endConcentration('test');
    out.t2 = castSpell(s.id) === false;
    // at will
    await TT.make('Fighter', 5, { race: 'Elf', trackers: [TT.feat('Drow High Magic')] });
    s = TT.spell('Detect Magic'); out.dm = s && s.notes; out.dhm = ['Levitate', 'Dispel Magic'].every(x => /once per Long Rest without a slot/.test((TT.spell(x) || {}).notes || '')); out.dhmAb = $('spellAbility').value;
    out.w = [1, 2, 3].every(() => { const k = castSpell(s.id) === true; if (S.concentration) Spells.endConcentration('test'); return k; }) && TT.slotsUsed() === 0;
    // always prepared only
    await TT.make('Fighter', 5, { trackers: [TT.feat('Emerald Enclave Fledgling')] });
    s = TT.spell('Speak with Animals'); out.swa = s && s.notes; out.noFree = !Spells.isFree(s) && castSpell(s.id) === false;
    return out;
  });
  ok(/once per Long Rest without a slot/.test(r.fog || '') && r.free1 && r.free2 && r.free3, 'Cloying Mists: Fog Cloud once per Long Rest without a slot', r.fog);
  ok(/\[card: Telepathic\]$/.test(r.tele || '') && r.cardMax === 1 && r.t1 && r.t2, 'Telepathic: Detect Thoughts is counted by the feat\'s card, once', [r.tele, r.cardMax, r.t1, r.t2]);
  ok(/at will/.test(r.dm || '') && r.w && r.dhm && r.dhmAb === 'cha', 'Drow High Magic: Detect Magic at will, the other two once per Long Rest, CHA', [r.dm, r.w, r.dhm, r.dhmAb]);
  ok(r.swa === 'Emerald Enclave Fledgling: always prepared' && r.noFree, 'Emerald Enclave Fledgling: Speak with Animals is prepared, cast with slots', r.swa);

  // ---------- 5. a spell you choose ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Fighter', 5, { trackers: [TT.feat('Fey-Touched')] });
    out.names = S.spells.map(x => x.name); const pick = S.choices['Spells: Fey-Touched'];
    out.pick = pick; const d = pick && SRDEngine.findSpell(pick[0]); out.school = d && d.school; out.level = d && d.level;
    out.note = pick && TT.spell(pick[0]) && TT.spell(pick[0]).notes;
    await TT.sync(); out.again = S.spells.length;
    return out;
  });
  ok(r.names.includes('Misty Step') && r.pick && r.pick.length === 1 && r.names.length === 2 && r.level === 1 && ['Divination', 'Enchantment'].includes(r.school), 'Fey-Touched: Misty Step and one chosen level 1 Divination or Enchantment spell', [r.names, r.school]);
  ok(/once per Long Rest without a slot/.test(r.note || '') && r.again === 2, 'the chosen spell has its free cast, and is asked for once');

  // ---------- 6. Evocation Adept ----------
  r = await ev(async () => {
    const out = {};
    const got = () => ['Chromatic Orb', 'Shatter', 'Fireball', 'Vitriolic Sphere', 'Wall of Force'].filter(x => TT.spell(x));
    const slots = n => { const o = {}; for (let i = 1; i <= 9; i++) o[i] = { max: i <= n ? 2 : 0, used: 0 }; return o; };
    await TT.make('Wizard', 4, { spellAbility: 'int', spellSlots: slots(2), trackers: [TT.feat('Evocation Adept')] });
    out.l3 = got(); out.note = (TT.spell('Shatter') || {}).notes;
    S.spellSlots[3].max = 2; await TT.sync(); out.l5 = got();
    return out;
  });
  ok(r.l3.join() === 'Chromatic Orb,Shatter' && r.l5.join() === 'Chromatic Orb,Shatter,Fireball' && r.note === 'Evocation Adept: always prepared', 'Evocation Adept: its spells arrive with the slots of their level', [r.l3, r.l5, r.note]);

  // ---------- 7. the AC box follows Dexterity ----------
  r = await ev(async () => {
    const out = {}, ac = () => parseInt($('charAC').value), dex = v => { $('statDex').value = v; refreshSheet(); return ac(); };
    const make = (armor, cat, box, extra) => TT.make('Fighter', 5, Object.assign({ ac: String(box), armor: cat, stats: { str: 16, dex: 15, con: 14, int: 10, wis: 10, cha: 10 }, inventory: armor ? [{ id: newId(), name: armor, qty: 1, worn: true }] : [], fx: { acDex: { m: 2, ac: box } } }, extra || {}));
    await make('Leather Armor', 'light', 13); out.leather = [ac(), dex(18), FX.ac(), dex(20), dex(15)]; out.log = /AC 13 → 15: Dexterity \+4 in Leather Armor/.test(TT.log(8));
    await make('Half Plate Armor', 'medium', 17); out.half = [ac(), dex(18)];
    await make('Chain Mail', 'heavy', 16); out.chain = [ac(), dex(18), dex(8)];
    await make('', 'none', 12); out.none = [ac(), dex(18)];
    await make('Leather Armor', 'light', 13, { shield: true, ac: '15', fx: { acDex: { m: 2, ac: 15 } } }); out.shield = [ac(), dex(18)];
    // typed by hand: kept, and followed from there
    await make('Leather Armor', 'light', 13); $('charAC').value = 16; refreshSheet(); out.typed = [ac(), dex(18)];
    // an old save: no S.fx.acDex, DEX already 18, the box still at 13
    await make('Leather Armor', 'light', 13, { stats: { str: 16, dex: 18, con: 14, int: 10, wis: 10, cha: 10 }, fx: {} }); out.old = ac(); refreshSheet(); refreshSheet(); out.oldOnce = ac(); out.oldLog = /AC 13 → 15/.test(TT.log(8));
    // an old save that is right, and one typed higher on purpose: untouched
    await make('Leather Armor', 'light', 15, { stats: { str: 16, dex: 18, con: 14, int: 10, wis: 10, cha: 10 }, fx: {} }); out.right = ac();
    await make('Leather Armor', 'light', 17, { stats: { str: 16, dex: 18, con: 14, int: 10, wis: 10, cha: 10 }, fx: {} }); out.high = ac();
    // taking the armor off and on still works from the followed value
    await make('Leather Armor', 'light', 13); dex(18); const line = S.inventory[0]; Equip.setWorn(line.id, false); out.off = ac(); Equip.setWorn(line.id, true); out.on = ac(); out.afterDex = dex(20);
    return out;
  });
  ok(r.leather.join() === '13,15,15,16,13' && r.log, 'Leather Armor: DEX 15 → 18 is AC 13 → 15 (20: 16; back to 15: 13), and the log says why', r.leather);
  ok(r.half.join() === '17,17' && r.chain.join() === '16,16,16', 'Half Plate stays at its +2; Chain Mail never moves', [r.half, r.chain]);
  ok(r.none.join() === '12,14' && r.shield.join() === '15,17', 'no armor follows all of it; a Shield\'s +2 stays', [r.none, r.shield]);
  ok(r.typed.join() === '16,18', 'an AC typed by hand is kept and followed from there', r.typed);
  ok(r.old === 15 && r.oldOnce === 15 && r.oldLog, 'an old save with the stale AC is put right, once', [r.old, r.oldOnce]);
  ok(r.right === 15 && r.high === 17, 'an old save whose AC is right, or higher on purpose, is left alone', [r.right, r.high]);
  ok(r.off === 14 && r.on === 15 && r.afterDex === 16, 'taking the armor off and on, then more Dexterity', [r.off, r.on, r.afterDex]);

  // ---------- 8. party members ----------
  r = await ev(async () => {
    const hero = (name, dex, ac) => ({ version: 3, name, level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '40', maxHp: '40', ac: String(ac), speed: '30', hitDice: 'd10', autoHP: false, armor: 'light',
      stats: { str: 16, dex, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, weapons: [], trackers: [], inventory: [{ id: newId(), name: 'Leather Armor', qty: 1, worn: true }], choices: { Versatile: 'Alert' } });
    applyCharData(hero('Ann', 14, 13)); await TT.sync(); saveNow(); const ann = P.activeId;
    addAlly(); applyCharData(hero('Bo', 20, 16), { keepShared: true }); refreshSheet(); saveNow(); const bo = P.activeId;
    const out = [parseInt($('charAC').value)];
    switchMember(ann, true); out.push(parseInt($('charAC').value)); switchMember(bo, true); out.push(parseInt($('charAC').value)); switchMember(ann, true); out.push(parseInt($('charAC').value));
    return out;
  });
  ok(r.join() === '16,13,16,13', 'switching party members keeps each one\'s AC', r);

  // ---------- 9. armor worse than no armor ----------
  r = await ev(async () => {
    if (!SRDEngine.features.CLASSES.Zephyr) return null;
    const out = {};
    await TT.make('Zephyr', 10, { ac: '13', armor: 'light', stats: { str: 10, dex: 18, con: 14, int: 10, wis: 10, cha: 15 }, inventory: [{ id: newId(), name: 'Leather Armor', qty: 1, worn: true }], fx: {}, trackers: [TT.feat('Arcane Overload')] });
    out.box = parseInt($('charAC').value); out.play = FX.ac(); out.hint = $('fxAcHint').innerText; out.bolt = !!TT.spell('Fire Bolt');
    Equip.setWorn(S.inventory[0].id, false); out.off = FX.ac(); out.hint2 = $('fxAcHint').innerText;
    return out;
  });
  if (r) {
    ok(r.box === 15 && r.play === 15 && r.bolt, 'the level 10 Zephyr in Leather Armor: AC 13 → 15 with DEX 18, and Fire Bolt from Arcane Overload', [r.box, r.play]);
    ok(/without armor your AC would be 18 \(Sinuous Defense/.test(r.hint), 'the AC box says the armor is worse than Sinuous Defense', r.hint.slice(0, 160));
    ok(r.off === 18 && !/without armor your AC would be/.test(r.hint2), 'armor off: AC 18, and the hint is gone', [r.off, r.hint2.slice(0, 80)]);
  }

  // ---------- 10. Paladin's Smite and Faithful Steed ----------
  r = await ev(async () => {
    const out = {}, free = n => Spells.freeCast(TT.spell(n)), smite = () => TT.card("Paladin's Smite"), steed = () => TT.card('Faithful Steed');
    const cast = n => { const x = castSpell(TT.spell(n).id); if ($('modalOverlay').style.display === 'flex') closeModal(); return x !== false; };
    await TT.make('Paladin', 5, { spellAbility: 'cha', spells: [{ id: newId(), name: 'Divine Smite', level: '1', always: true, notes: 'Always prepared (Paladin)' }, { id: newId(), name: 'Find Steed', level: '2', always: true, notes: 'Always prepared (Paladin)' }, { id: newId(), name: 'Aid', level: '2' }] });
    out.free = [free('Divine Smite'), free('Find Steed'), Spells.isFree(TT.spell('Aid'))];
    cast('Divine Smite'); out.one = [smite().used, TT.slotsUsed(), free('Divine Smite'), /free: once per Long Rest/.test(TT.log(1))];
    cast('Divine Smite'); out.two = [smite().used, TT.slotsUsed()];
    cast('Find Steed'); out.steed = [steed().used, TT.slotsUsed(), free('Find Steed')];
    takeLongRest(); out.rest = [smite().used, steed().used, free('Divine Smite'), free('Find Steed')];
    // the button only arms it (paid on the next melee hit, engine/features.js); it names the free use while the card has it
    FX.use('Divine Smite'); out.button = [smite().used, free('Divine Smite'), /uses your free Paladin's Smite/.test(TT.log(1))]; FX.use('Divine Smite'); out.cancel = [smite().used, free('Divine Smite')];
    cast('Divine Smite'); FX.use('Divine Smite'); out.shared = [smite().used, /spends your lowest spell slot/.test(TT.log(1))]; FX.use('Divine Smite');
    out.scroll = Spells.isFree({ id: 1, name: 'Find Steed', level: '2', scroll: 7 });
    await TT.make('Cleric', 5, { spellAbility: 'wis', spells: [{ id: newId(), name: 'Divine Smite', level: '1' }] }); out.cleric = Spells.isFree(TT.spell('Divine Smite'));
    return out;
  });
  ok(r.free.join() === 'true,true,false' && r.one.join() === '1,0,false,true', 'Paladin: Divine Smite and Find Steed have a free cast; the first Divine Smite spends the Paladin\'s Smite card, no slot', [r.free, r.one]);
  ok(r.two.join() === '1,1' && r.steed.join() === '1,1,false', 'a second Divine Smite spends a slot; Find Steed spends the Faithful Steed card, no slot', [r.two, r.steed]);
  ok(r.rest.join() === '0,0,true,true' && r.button.join() === '0,true,true' && r.cancel.join() === '0,true' && r.shared.join() === '1,true', 'a Long Rest brings both back; the Divine Smite button arms the free use without spending it, and once the spell has spent it the button names a slot', [r.rest, r.button, r.cancel, r.shared]);
  ok(r.cleric === false && r.scroll === false, 'Divine Smite on a sheet without the Paladin\'s Smite card is not free, and a Spell Scroll of Find Steed leaves the card alone', [r.cleric, r.scroll]);

  // ---------- 11. Minoa's Magic ----------
  r = await ev(async () => {
    if (!SRDEngine.features.FEATS["Minoa's Magic"]) return null;
    const out = {}, card = () => TT.card("Minoa's Magic"), free = n => Spells.freeCast(TT.spell(n)), cast = n => castSpell(TT.spell(n).id) !== false;
    await TT.make('Fighter', 4, { trackers: [TT.feat("Minoa's Magic")] }); out.four = S.spells.map(x => x.name).sort();
    await TT.make('Fighter', 5, { trackers: [TT.feat("Minoa's Magic")] }); out.five = S.spells.map(x => x.name).sort(); out.max = card().max;
    out.calm = [cast('Calm Emotions'), card().used, free('Golden Slumbers'), free('Calm Emotions'), free('Forty Winks')];
    out.gold = [cast('Golden Slumbers'), card().used]; out.winks = [cast('Forty Winks'), card().used, cast('Forty Winks'), card().used];
    takeLongRest(); out.rest = [card().used, cast('Golden Slumbers'), card().used, free('Forty Winks')];
    return out;
  });
  if (r) {
    ok(r.four.join() === 'Calm Emotions,Contagious Yawn,Forty Winks' && r.five.join() === 'Calm Emotions,Contagious Yawn,Forty Winks,Golden Slumbers' && r.max === 3, "Minoa's Magic: its spells arrive by level (Golden Slumbers at 5), 3 motes", [r.four, r.five]);
    ok(r.calm.join() === 'true,2,false,false,true' && r.gold.join() === 'false,2' && r.winks.join() === 'true,3,false,3', 'Calm Emotions takes 2 motes, then only Forty Winks (1) can still be cast; with none left nothing is', [r.calm, r.gold, r.winks]);
    ok(r.rest.join() === '0,true,3,false', 'a Long Rest brings the motes back; Golden Slumbers takes all 3', r.rest);
  }

  // ---------- 12. Geomancy Initiate ----------
  r = await ev(async () => {
    if (!SRDEngine.features.FEATS['Geomancy Initiate']) return null;
    const out = {}, frees = () => S.spells.filter(x => /one of: Geomantic Invocation/.test(x.notes)).map(x => Spells.freeCast(x)), cast = (n, o) => castSpell(TT.spell(n).id, o) !== false;
    await TT.make('Fighter', 4, { trackers: [TT.feat('Geomancy Initiate')] });
    out.n = frees().length; out.lands = ['Blur', 'Fog Cloud', 'Sleep', 'Web'].map(n => (/\((\w+)\)/.exec(TT.spell(n).notes) || [])[1]);
    out.first = [cast('Misty Step'), frees().some(Boolean)]; out.second = [cast('Web'), /one cast per Long Rest, and it is used/.test(TT.log(1))];
    takeLongRest(); out.rest = [frees().every(Boolean), cast('Web'), cast('Blur'), TT.card('Geomancy Initiate').used];
    await TT.make('Wizard', 5, { spellAbility: 'int', trackers: [TT.feat('Geomancy Initiate')] });
    out.wizSlot = [cast('Web', { slot: 3 }), TT.slotsUsed(), /without a spell slot only/.test(TT.log(1))];
    out.wiz = [cast('Sleep'), TT.slotsUsed(), cast('Web'), TT.slotsUsed()];
    return out;
  });
  if (r) {
    ok(r.n === 8 && r.lands.join() === 'Arid,Polar,Temperate,Tropical', 'Geomancy Initiate: eight spells, each marked with its land', [r.n, r.lands]);
    ok(r.first.join() === 'true,false' && r.second.join() === 'false,true', 'the first one cast uses up the cast for all eight', [r.first, r.second]);
    ok(r.rest.join() === 'true,true,false,0', 'a Long Rest brings it back; Alter Terrain\'s card is not touched', r.rest);
    ok(r.wizSlot.join() === 'false,0,true' && r.wiz.join() === 'true,0,false,0', 'a caster\'s slots never cast them: not a chosen slot, not after the free cast', [r.wizSlot, r.wiz]);
  }

  // ---------- 13. Rune Shaper ----------
  r = await ev(async () => {
    if (!SRDEngine.features.FEATS['Rune Shaper']) return null;
    const out = {}, runes = () => S.spells.filter(x => /^Rune Shaper/.test(x.notes) && x.name !== 'Comprehend Languages').map(x => x.name), lvl = async n => { $('charLevelNum').value = n; S.appliedLevel = n; await TT.sync(); };
    await TT.make('Wizard', 5, { spellAbility: 'int', trackers: [TT.feat('Rune Shaper')] }); out.five = runes().length; await TT.sync(); out.again = runes().length;
    out.all = runes().every(n => SRDEngine.features.FEATS['Rune Shaper'].spellPick[0].names.includes(n)) && !!TT.spell('Comprehend Languages');
    const n = runes()[0]; castSpell(TT.spell(n).id); out.cast = [TT.slotsUsed(), Spells.freeCast(TT.spell(n))]; castSpell(TT.spell(n).id); out.cast.push(TT.slotsUsed());
    await lvl(9); out.nine = runes().length; await lvl(17); out.seventeen = [runes().length, new Set(runes()).size];
    return out;
  });
  if (r) {
    ok(r.five === 1 && r.again === 1 && r.all, 'Rune Shaper: one rune spell is asked for at Sync, once; Comprehend Languages comes with it', [r.five, r.again]);
    ok(r.cast.join() === '0,false,1', 'a rune spell is cast once without a slot, then with a slot', r.cast);
    ok(r.nine === 2 && r.seventeen.join() === '3,3', 'a second rune at level 9, a third at level 17', [r.nine, r.seventeen]);
  }

  // ---------- 14. Boon of Misty Escape ----------
  r = await ev(async () => {
    if (!SRDEngine.features.FEATS['Boon of Misty Escape']) return null;
    const out = {}, card = () => TT.card('Boon of Misty Escape'), hp = () => parseInt($('charHP').value), on = () => FX.host().isOn('Boon of Misty Escape');
    await TT.make('Fighter', 19, { hp: '30', maxHp: '300', trackers: [TT.feat('Boon of Misty Escape')] });
    damagePlayer(50, 'a test'); out.drop = [hp(), card().used, on(), /Boon of Misty Escape: drops to 1 HP instead/.test(TT.log(4))];
    $('charHP').value = 200; out.turn = [SRDEngine.features.rules.onTurnStart(FX.host()).some(t => /Misty Escape: regains 10 HP/.test(t)), hp()];
    FX.use('Boon of Misty Escape'); out.off = [on(), SRDEngine.features.rules.onTurnStart(FX.host()).some(t => /Misty Escape/.test(t)), hp()];
    $('charHP').value = 20; damagePlayer(30, 'again'); out.second = [hp(), card().used];
    return out;
  });
  if (r) {
    ok(r.drop.join() === '1,1,true,true', 'Boon of Misty Escape: 1 HP instead of 0, the use is spent, the card is on and the log says so', r.drop);
    ok(r.turn.join() === 'true,210' && r.off.join() === 'false,false,210', '10 HP at the start of each turn while the card is on; switched off, no more', [r.turn, r.off]);
    ok(r.second.join() === '0,1', 'once per Long Rest: the next time the character drops to 0', r.second);
  }

  // ---------- 15. a party from before the AC fix, loaded (reloads the page: keep it last) ----------
  await ev(() => {
    const hero = (name, armor, cat, ac, dex, x) => Object.assign({ version: 3, name, level: '3', appliedLevel: 3, className: 'Fighter', race: 'Human', hp: '20', maxHp: '20', ac: String(ac), armor: cat, speed: '30', autoHP: false,
      stats: { str: 12, dex, con: 12, int: 10, wis: 10, cha: 10 }, inventory: [{ id: 1, name: armor, qty: 1, worn: true }], trackers: [], weapons: [], spells: [] }, x || {});
    const party = { version: 1, activeId: 'pc-1', shared: {}, members: [
      { id: 'pc-1', control: 'player', data: hero('Ann', 'Leather Armor', 'light', 13, 18) }, { id: 'pc-2', control: 'player', data: hero('Bo', 'Leather Armor', 'light', 13, 18) },
      { id: 'pc-3', control: 'player', data: hero('Cyd', 'Chain Mail', 'heavy', 16, 16) }, { id: 'pc-4', control: 'player', data: hero('Dee', 'Half Plate Armor', 'medium', 19, 18, { fx: { acDex: { m: 4, ac: 19 } } }) }] };
    saveBlocked = true; localStorage.setItem(PARTY_KEY, JSON.stringify(party));     // nothing of the test sheet is written over it
  });
  const acs = () => ev(() => ({ on: $('charName').value, box: P.members.map(m => parseInt(m.id === P.activeId ? $('charAC').value : m.data.ac)), stored: JSON.parse(localStorage.getItem(PARTY_KEY)).members.map(m => parseInt(m.data.ac)),
    log: [...document.querySelectorAll('.log-entry')].map(e => e.innerText).filter(t => /AC \d+ →/.test(t)) }));
  await p.reload(); await settled(p); r = await acs();
  ok(r.box.join() === '15,15,16,19' && r.stored.join() === '15,15,16,19' && r.on === 'Ann', 'a party from before the AC fix: every member\'s AC is right after loading (Leather 13 → 15 for both; Chain Mail and a typed 19 stay), and the first member is still on the sheet', r);
  ok(r.log.length === 2 && /Ann: AC 13 → 15/.test(r.log.join()) && /Bo: AC 13 → 15/.test(r.log.join()), 'the log names whose AC changed', r.log);
  await p.reload(); await settled(p); r = await acs();
  ok(r.box.join() === '15,15,16,19' && r.log.length === 2, 'loading it again changes nothing more', [r.box, r.log.length]);
  await done();
})();
