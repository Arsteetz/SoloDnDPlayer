// The Sterling Vermin packs (private, 3rd party): The Thaumaturge, Zephyr and Fantasy Folk: Baabaa.
//   1. the three packs load without a problem, with their counts; the builder lists the classes, species and subclasses
//   2. Thaumaturge: cantrips 3/4/10, prepared spells 3..30, a spell list wider than the Wizard's, Archmastery's options
//   3. a level 11 Zephyr: Sinuous Defense, Extra Attack, Evasion; Flow switched on adds the 19-20 Critical Hit and
//      Advantage on DEX saves, and switched off removes them
//   4. a Baabaa's Variable Trait: Wooly Coat gives Cold Resistance, Counting Sheep doesn't
//   5. Rime Skater: Cold Resistance only in Flow; Nimamancy: the 4th and 5th Tapestry's Thread offer the eight schools
//   6. the Rules page's Data check lists nothing for the new content
//   7. with the Thaumaturge pack switched off the other two still load cleanly (Zephyr brings its nine spells, no Nimamancy)
// Skipped (and passes) when the private packs are not installed.
// Run: node tests/svac-packs.test.js <path to SoloPlay>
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
        stats: { str: 10, dex: 16, con: 14, int: 16, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, extra || {}));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
    TT.flow = on => { const t = S.trackers.find(x => x.name === 'Flow'); if (t) t.isToggledOn = on; return !!t; };
  });

  // ---------- 1. the packs ----------
  let r = await ev(ids => {
    const pk = ids.map(id => SRDEngine.content.packs().find(x => x.id === id));
    const subs = c => (CLASSES[c] || {}).subclasses || [];
    return { problems: pk.map(x => x.problems), all: SRDEngine.content.problems().filter(x => ids.includes(x.pack)).length, counts: pk.map(x => x.counts),
      classes: ['Thaumaturge', 'Zephyr'].filter(c => CLASSES[c]), species: !!SPECIES.Baabaa && SPECIES.Baabaa.size,
      thSubs: subs('Thaumaturge').length, zeSubs: subs('Zephyr').length, bard: subs('Bard').includes('College of Lullabies'),
      nima: subs('Thaumaturge').includes('Nimamancy'), rime: subs('Zephyr').includes('Rime Skater') };
  }, IDS);
  ok(r.problems.every(x => x === 0) && r.all === 0, 'the three packs load without a problem', r);
  ok(JSON.stringify(r.counts) === JSON.stringify([{ classes: 1, subclasses: 6, spells: 72 }, { classes: 1, subclasses: 9 }, { subclasses: 3, species: 1, feats: 3, spells: 7 }]), 'counts: Thaumaturge 1/6/72, Zephyr 1/9 (its spells come from the Thaumaturge), Baabaa 3/1/3/7', r.counts);
  ok(r.classes.length === 2 && r.species === 'Medium or Small', 'the builder lists both classes and the Baabaa', r);
  ok(r.thSubs === 7 && r.zeSubs === 10 && r.bard && r.nima && r.rime, 'subclasses: 6+Nimamancy, 9+Rime Skater, College of Lullabies for the Bard', r);

  // ---------- 2. Thaumaturge spellcasting ----------
  r = await ev(() => {
    const c = CLASSES.Thaumaturge, arch = (SRDEngine.features.CLASSES.Thaumaturge.find(f => f.name === 'Archmastery') || {});
    return { cantrips: c.cantrips, known: [c.known[0], c.known[4], c.known[19]], list: SRDEngine.spellsFor('Thaumaturge').length, wiz: SRDEngine.spellsFor('Wizard').length,
      arch: (arch.options || []).length, pick: arch.pick };
  });
  ok(JSON.stringify(r.cantrips) === '[3,4,10]' && JSON.stringify(r.known) === '[3,10,30]', 'Thaumaturge: cantrips 3 (+1 at 4 and 10), prepared spells 3 at level 1, 10 at 5, 30 at 20', r);
  ok(r.list > r.wiz, 'the Thaumaturge list draws on every class list (wider than the Wizard\'s)', r);
  ok(r.arch === 17 && r.pick && r.pick.count === 1, 'Archmastery offers the 17 level 10 spells, pick one', r);

  // ---------- 3. Zephyr and Flow ----------
  r = await ev(async () => {
    const res = await TT.make('Zephyr', 'Adamant Arrow', 11);
    const look = () => { const pr = TT.profile(); return { crit: pr.of('critRange').map(x => x.value), dexSave: pr.advFor('save_dex').length, attacks: pr.of('attacks').map(x => x.value), evasion: pr.of('evasion').length, acBase: pr.of('acBase').map(x => x.base) }; };
    const off = look(), had = TT.flow(true), on = look(); TT.flow(false); const after = look();
    return { res, had, off, on, after, flowUses: (S.trackers.find(t => t.name === 'Flow') || {}).max };
  });
  ok(r.res === 'ok' && r.had, 'a level 11 Zephyr has a Flow switch', r);
  ok(r.flowUses === 4, 'Flow: 4 uses at level 11', r.flowUses);
  ok(!r.off.crit.length && !r.off.dexSave && r.off.attacks.includes(2) && r.off.evasion && r.off.acBase.includes(14), 'Flow off: no 19-20 crit or DEX-save Advantage; Extra Attack, Evasion, Sinuous Defense 14 + DEX', r.off);
  ok(r.on.crit.includes(19) && r.on.dexSave > 0, 'Flow on: Critical Hit on 19-20 and Advantage on DEX saves', r.on);
  ok(JSON.stringify(r.after) === JSON.stringify(r.off), 'switched off again: back to normal', r.after);

  // ---------- 4. Baabaa ----------
  r = await ev(async () => {
    const res = await TT.make('Fighter', '', 1, { race: 'Baabaa' });
    const names = (SRDEngine.features.SPECIES.Baabaa || []).map(t => t.name);
    S.choices['Variable Trait (1st)'] = 'Counting Sheep'; const without = TT.profile().resist;
    S.choices['Variable Trait (2nd)'] = 'Wooly Coat'; const withCoat = TT.profile().resist;
    return { res, names, without, withCoat };
  });
  ok(r.res === 'ok' && r.names.join() === 'Baabaa,Variable Trait (1st),Variable Trait (2nd),Variable Trait (3rd)', 'the Baabaa has three Variable Trait choices', r.names);
  ok(!(r.without || []).includes('cold') && (r.withCoat || []).includes('cold'), 'Wooly Coat gives Cold Resistance; Counting Sheep doesn\'t', r);

  // ---------- 5. Rime Skater and Nimamancy ----------
  r = await ev(async () => {
    await TT.make('Zephyr', 'Rime Skater', 6);
    const off = TT.profile().resist, had = TT.flow(true), on = TT.profile().resist; TT.flow(false);
    const spiral = (S.trackers.find(t => t.name === 'Ice Slicing Spiral') || {}).max;
    const nima = SRDEngine.features.SUBCLASSES.Nimamancy.features.filter(f => /Quaternary|Quinary/.test(f.name)).map(f => (f.choices || []).length);
    return { had, off, on, spiral, nima };
  });
  ok(r.had && !(r.off || []).includes('cold') && (r.on || []).includes('cold'), 'Rime Skater: Cold Resistance only while in Flow', r);
  ok(r.spiral === 1, 'Ice Slicing Spiral: once per rest at level 6', r.spiral);
  ok(JSON.stringify(r.nima) === '[8,8]', 'Nimamancy: the quaternary and quinary Tapestry\'s Thread offer the eight schools', r.nima);

  // ---------- 5b. the character creator builds both classes on a Baabaa ----------
  r = await ev(async () => {
    const build = async set => {
      Builder.open(); ['species', 'cls', 'level', 'sub'].forEach(k => { if (set[k] !== undefined) Builder.set(k, set[k]); });
      const t = TT.answer();
      const res = await Promise.race([Builder.finish(), new Promise(r2 => setTimeout(() => r2('timeout'), 15000))]);
      await new Promise(r2 => setTimeout(r2, 300));
      if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return { res: res === 'timeout' ? 'timeout' : 'ok', race: $('charRace').value, cls: $('charClass').value, sub: $('charSubclass').value,
        cantrips: S.spells.filter(x => x.level === 'C').length, spells: S.spells.filter(x => x.level !== 'C' && x.src !== 'feat').length, given: S.spells.filter(x => x.src === 'feat').map(x => x.name), trackers: S.trackers.map(x => x.name), traits: Object.keys(S.choices).filter(k => /Variable Trait/.test(k)).length };
    };
    return { th: await build({ species: 'Baabaa', cls: 'Thaumaturge', level: 3, sub: 'Astrology' }), ze: await build({ species: 'Baabaa', cls: 'Zephyr', level: 3, sub: 'Rime Skater' }) };
  });
  ok(r.th.res === 'ok' && r.th.race === 'Baabaa' && r.th.cls === 'Thaumaturge' && r.th.sub === 'Astrology' && r.th.cantrips === 3 && r.th.spells === 6 && r.th.trackers.includes('Overcast') && r.th.traits === 3,
    'the creator builds a level 3 Baabaa Thaumaturge (Astrology): 3 cantrips, 6 spells, Overcast, three Variable Traits chosen', r.th);
  ok(r.ze.res === 'ok' && r.ze.race === 'Baabaa' && r.ze.cls === 'Zephyr' && r.ze.sub === 'Rime Skater' && r.ze.trackers.includes('Flow') && !r.ze.spells && r.ze.given.join() === 'Sleep',
    'the creator builds a level 3 Baabaa Zephyr (Rime Skater) with Flow and no class spells; the Counting Sheep trait it chose gives Sleep', r.ze);

  // ---------- 6. the Data check ----------
  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  r = await ev(() => new Promise(res => { showTab('check'); setTimeout(() => res([...document.querySelectorAll('tr')].map(t => t.innerText.replace(/\s+/g, ' '))
    .filter(t => /Thaumaturge|Zephyr|Baabaa|Lullab|Nimamanc|Rime Skater|Variable Trait|Minoa|Eloc|Woolier/.test(t))), 300); }));
  ok(Array.isArray(r) && !r.length, 'the Data check lists no error or warning for the new content', r);

  // ---------- 7. the Thaumaturge pack switched off ----------
  await ev(() => localStorage.setItem('soloDndPacksOn', JSON.stringify({ all: true, 'private/3p-svac-thaumaturge/pack.js': false })));
  await p.goto(`file://${ROOT}/index.html`); await settled(p);
  r = await ev(ids => ({ ids: SRDEngine.content.packs().map(x => x.id).filter(x => ids.includes(x)), problems: SRDEngine.content.problems().filter(x => ids.includes(x.pack)).map(x => x.msg),
    zeSpells: (SRDEngine.content.packs().find(x => x.id === '3p-svac-zephyr') || { counts: {} }).counts.spells, th: !!CLASSES.Thaumaturge, nima: !!SRDEngine.features.SUBCLASSES.Nimamancy, rime: !!SRDEngine.features.SUBCLASSES['Rime Skater'] }), IDS);
  ok(r.ids.join() === '3p-svac-zephyr,3p-svac-baabaa' && !r.problems.length && r.zeSpells === 9 && !r.th && !r.nima && r.rime, 'Thaumaturge off: Zephyr brings its 9 spells, Baabaa loads without Nimamancy, no problems', r);
  await ev(() => localStorage.removeItem('soloDndPacksOn'));

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
