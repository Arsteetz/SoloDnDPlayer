// Engine gaps the Sterling Vermin packs found (fixed in engine/features.js, engine/content.js, js/rules.js, js/utils.js):
//   1. a pack subclass can be a one-third caster: the Weave Dancer gets the Eldritch Knight's slots; a pack class's own
//      caster (the Thaumaturge) is seen by the engine too
//   2. save_vs_prone / save_vs_unconscious: Rime Skater's Flow gives Advantage on saves against Prone, on the sheet and on
//      the engine creature; a monster's save that would knock you Prone rolls with it
//   3. the Data check reads halfDown, xxxRaw and HALFDOWN
//   4. pack classes declare their training: the Zephyr's Martial Finesse/Light/Thrown weapons and Light armor; the
//      Thaumaturge's Abjuration thread adds Light armor and Shields
//   5. a chosen option's uses (Counting Sheep once per Short Rest) give the trait a card; the fx of options learned with
//      pick apply (and only those)
// Skipped (and passes) when the private Sterling Vermin packs are not installed.
// Run: node tests/engine-gaps.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const IDS = ['3p-svac-thaumaturge', '3p-svac-zephyr', '3p-svac-baabaa'];
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  const have = await ev(ids => ids.every(id => SRDEngine.content.packs().some(x => x.id === id)), IDS);
  if (!have) { console.log('SKIP: the private Sterling Vermin packs are not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.make = async (cls, sub, lvl, extra) => {
      applyCharData(Object.assign({ version: 3, name: 'T', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '12', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 10, dex: 16, con: 14, int: 16, wis: 12, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }, extra || {}));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
    TT.slots = () => [1, 2, 3, 4, 5].map(i => (S.spellSlots[i] || {}).max || 0).filter(Boolean);
  });

  // ---------- 1. one-third caster from a pack ----------
  let r = await ev(async () => {
    const F = SRDEngine.features, out = { wd: F.casterOf('Zephyr', 'Weave Dancer'), other: F.casterOf('Zephyr', 'Rime Skater'), th: F.casterOf('Thaumaturge', ''), ek: F.casterOf('Fighter', 'Eldritch Knight') };
    out.res = await TT.make('Zephyr', 'Weave Dancer', 7); out.slots7 = TT.slots(); out.abil = $('spellAbility').value;
    await TT.make('Zephyr', 'Weave Dancer', 19); out.slots19 = TT.slots();
    await TT.make('Zephyr', 'Rime Skater', 7); out.rime = TT.slots();
    out.mc = F.spellSlotsFor ? F.spellSlotsFor([{ className: 'Wizard', level: 3, subClass: '' }, { className: 'Zephyr', level: 6, subClass: 'Weave Dancer' }]) : null;
    return out;
  });
  ok(r.wd && r.wd.type === 'third' && r.wd.ability === 'int' && r.other === null, 'casterOf: the Weave Dancer is a one-third INT caster, Rime Skater is not', r);
  ok(r.th && r.th.type === 'full' && r.ek && r.ek.type === 'third', 'casterOf: the Thaumaturge (a pack class) is a full caster; the Eldritch Knight still a third', [r.th, r.ek]);
  ok(r.res === 'ok' && JSON.stringify(r.slots7) === '[4,2]' && r.abil === 'int', 'a level 7 Weave Dancer gets 4 + 2 slots and INT, set by Sync', r);
  ok(JSON.stringify(r.slots19) === '[4,3,3,1]', 'level 19: 4/3/3/1', r.slots19);
  ok(!r.rime.length, 'a level 7 Rime Skater gets no slots (and none left over)', r.rime);
  ok(!r.mc || (r.mc.casterLevel === 5), 'multiclass Wizard 3 / Weave Dancer 6: caster level 3 + 2 = 5', r.mc);

  // ---------- 2. save_vs_prone ----------
  r = await ev(async () => {
    await TT.make('Zephyr', 'Rime Skater', 3);
    const flow = on => { S.trackers.find(x => x.name === 'Flow').isToggledOn = on; FX.invalidate && FX.invalidate(); };
    const out = {};
    flow(false); out.off = TT.profile().advFor('save_vs_prone');
    flow(true); out.on = TT.profile().advFor('save_vs_prone');
    out.sheet = advSources('save_vs_prone');
    // a monster's STR save that would knock you Prone: pcSaveRoll gets Advantage (logged as a reason)
    const r1 = pcSaveRoll('str', 99, { against: ['prone'] }), r2 = pcSaveRoll('str', 99, { against: ['grappled'] });
    out.adv = (r1.math || '').includes(','), out.noAdv = !(r2.math || '').includes(',');
    // the engine creature gets 'prone' in saveAdv while Flow is on
    const F = SRDEngine.features, d = gatherCharData({ log: false }); d.choices = S.choices; d.trackers = S.trackers;
    const c = { name: 'T', hp: 30, maxHp: 30, ac: 12, speed: { walk: 30 }, saveAdv: [], resist: [], immune: [], conditionImmune: [], attacks: [], effects: [], sheet: d };
    try { F.applyToCreature(c, d); F.refresh(c); out.eng = c.saveAdv; } catch (e) { out.engErr = e.message; }
    flow(false);
    return out;
  });
  ok(!r.off.length && r.on.length === 1, "Rime Skater's Flow: Advantage on saves against Prone only while in Flow", r);
  ok(r.sheet.length === 1, 'the sheet lists it as an Advantage source for save_vs_prone', r.sheet);
  ok(r.adv && r.noAdv, 'a save against Prone rolls with Advantage; one against Grappled does not', r);
  ok(r.engErr || (r.eng || []).includes('prone'), 'the engine creature gets prone in its save Advantages', r.engErr ? 'not checked: ' + r.engErr : r.eng);

  // ---------- 4. training ----------
  r = await ev(async () => {
    await TT.make('Zephyr', '', 2); const z = TT.profile().training;
    await TT.make('Thaumaturge', '', 1, { choices: { "Tapestry's Thread": 'Divination' } }); const t1 = TT.profile().training;
    await TT.make('Thaumaturge', '', 1, { choices: { "Tapestry's Thread": 'Abjuration' } }); const t2 = TT.profile().training;
    S.armor = 'medium'; const u = TT.profile().armorUntrained; S.armor = 'light'; const l = TT.profile().armorUntrained; S.armor = '';
    return { z, t1, t2, u, l };
  });
  ok(r.z && r.z.simple && r.z.martialFLT && r.z.light && !r.z.medium && !r.z.martial, 'Zephyr: Simple, Martial Finesse/Light/Thrown, Light armor', r.z);
  ok(r.t1 && r.t1.simple && !r.t1.light && !r.t1.shield, 'Thaumaturge: Simple weapons, no armor', r.t1);
  ok(r.t2 && r.t2.light && r.t2.shield, "Thaumaturge with the Abjuration thread: Light armor and Shields", r.t2);
  ok(r.u === 'medium' && !r.l, 'an Abjuration Thaumaturge in Medium armor is untrained, in Light armor trained', [r.u, r.l]);
  r = await ev(async () => {
    await TT.make('Zephyr', '', 2); const p = TT.profile(), F = SRDEngine.features;
    return Object.fromEntries(['Rapier', 'Trident', 'Longsword', 'Club'].map(n => [n, /no proficiency/.test(JSON.stringify(F.weaponProfile(p, { name: n, range: 'melee' })))]));
  });
  ok(!r.Rapier && !r.Trident && r.Longsword && !r.Club, 'a Zephyr is proficient with a Rapier (Finesse), Trident (Thrown) and Club, not a Longsword', r);

  // ---------- 5. choice uses, pick option fx ----------
  r = await ev(async () => {
    await TT.make('Wizard', '', 3, { race: 'Baabaa', choices: { 'Variable Trait (1st)': 'Counting Sheep', 'Variable Trait (2nd)': 'Wooly Coat', 'Variable Trait (3rd)': 'Wake Up' } });
    const t = n => { const x = S.trackers.find(y => y.name === n); return x ? { max: x.max, rc: x.recharge, desc: /Chosen: /.test(x.desc || '') } : null; };
    return { cs: t('Variable Trait (1st)'), wc: t('Variable Trait (2nd)'), wu: t('Variable Trait (3rd)'), resist: TT.profile().resist };
  });
  ok(r.cs && r.cs.max === 1 && r.cs.rc === 'short', 'Counting Sheep: the trait gets a card with 1 use per Short Rest', r.cs);
  ok(r.wu && r.wu.max === 1, 'Wake Up: one use, on its card', r.wu);
  ok(!r.wc && r.resist.includes('cold'), 'Wooly Coat: no card (nothing to count), Cold Resistance still applies', r);
  r = await ev(() => {
    const F = SRDEngine.features;
    F.SUBCLASSES['Probe Sub'] = { cls: 'Fighter', features: [{ name: 'Probe Picks', level: 3, text: 'x', pick: { key: 'Probe', count: 1 },
      options: [{ name: 'A', text: 'a', fx: [{ type: 'resist', value: ['fire'] }] }, { name: 'B', text: 'b', fx: [{ type: 'resist', value: ['cold'] }] }, { name: 'C', text: 'c', always: true, fx: [{ type: 'resist', value: ['acid'] }] }] }] };
    const base = { className: 'Fighter', subClass: 'Probe Sub', level: 3, stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 } };
    const a = F.derive(Object.assign({ choices: { Probe: ['A'] } }, base)).resist, none = F.derive(Object.assign({ choices: {} }, base)).resist;
    delete F.SUBCLASSES['Probe Sub'];
    return { a, none };
  });
  ok(r.a.includes('fire') && !r.a.includes('cold') && r.a.includes('acid'), 'pick: the learned option A and the always option C apply their fx, B does not', r.a);
  ok(!r.none.includes('fire') && !r.none.includes('cold'), 'pick: with nothing learned no option fx apply', r.none);

  r = await ev(ids => SRDEngine.content.problems().filter(x => ids.includes(x.pack)), IDS);
  ok(!r.length, 'the three packs still load without a problem', r);
  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  // ---------- 3. the Data check reads halfDown, Raw specs and HALFDOWN ----------
  r = await ev(() => ({ hd: specAt('halfDown', 7).value, raw: specAt('dexRaw', 5), tbl: specText({ 1: 'halfDown' }), roll: rollAt('1d12+HALFDOWN', 9), txt: specText('halfDown'), txt2: specText('intRaw') }));
  ok(r.hd === 3 && !r.raw.bad && r.roll === '1d12+4', 'specAt reads halfDown and dexRaw; rollAt substitutes HALFDOWN', r);
  ok(r.txt === '= half level (round down)' && r.txt2 === 'int mod', 'specText describes them', r);
  r = await ev(() => { const back = CLASSES.Zephyr.features.slice(); CLASSES.Zephyr.features.push({ name: 'Probe', level: 3, text: 'x', uses: { 1: 'halfDown', 5: 'pb' }, recharge: 'long', roll: '1d6+HALFDOWN' }, { name: 'Probe2', level: 3, text: 'x', uses: 'chaRaw', recharge: 'long' });
    const iss = checkData().filter(i => /Probe/.test(i.where)); CLASSES.Zephyr.features = back; return iss; });
  ok(!r.length, 'the Data check accepts uses {1: halfDown}, chaRaw and a HALFDOWN roll', r);

  // the Data check stays clean with every pack
  r = await ev(() => checkData().filter(i => i.level === 'error' || /Thaumaturge|Zephyr|Baabaa|Weave|Rime|Lullab|Nimam/.test(i.where)));
  ok(!r.length, 'the Data check lists no error (and nothing for the Sterling Vermin content)', r);
  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
