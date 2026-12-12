// The Sterling Vermin packs added after the Baabaa (private, 3rd party): Magus, Fantasy Folk: Dungeonborn and Grimalkin.
//   1. the three packs load without a problem, with their counts; the builder lists the class, species and subclasses
//   2. Magus spellcasting: cantrips 2/3/4, prepared 2..15, half-caster spell levels, and exactly the Magus list
//      (the book's 85 spells plus Catnip; not Magic Missile or Wish; the Wizard list doesn't get Magus-only spells)
//   3. a level 15 Magus: Weapon Mastery, Sorcerous Shielding's pick gives its Resistance and Advantage on saves against
//      spells, Esoteric Eye = INT uses, Magical Recovery runs the Arcane Recovery rule (twice from level 20), Mystic Warrior offered
//   4. Dungeonborn and Grimalkin Variable Traits: the picks' trackers, Righting Reflex, Night Stalker
//   5. Snare Setter: CON save proficiency and +level HP at 7, four Tricky Traps at 7, a trap button rolls its save and damage, Set Up Strike at 11
//   6. the creator builds a level 3 Grimalkin Magus (Coven Sworn) whose class spells are all on the Magus list
//   7. the Rules page's Data check lists nothing for the new content
//   8. with the Thaumaturge pack off, Magus and Grimalkin bring the shared spells themselves; with the Magus pack off,
//      Grimalkin loads without Coven Sworn. No problems either way.
// Skipped (and passes) when the private packs are not installed.
// Run: node tests/svac-folk.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const IDS = ['3p-svac-magus', '3p-svac-dungeonborn', '3p-svac-grimalkin'];
const LIST = ['Acid Splash', 'Baffle', 'Bitter Wind', 'Caustic Claw', 'Chill Touch', 'Demiplanar Pitch', 'Fire Bolt', 'Mage Hand', 'Phantasmal Feint', 'Poison Spray', 'Ray of Frost', 'Shocking Grasp',
  'Burning Hands', 'Chromatic Orb', 'Color Spray', 'Detect Magic', 'Ensorcelled Strike', 'False Life', 'Grease', 'Ice Knife', 'Identify', 'Jump', 'Longstrider', 'Mage Armor', 'Provoke', 'Shield', 'Spell Aegis', 'Towerfall Tactic', 'Weapon Aegis',
  'Acid Arrow', 'Animate Shield', 'Animate Weapon', 'Arcane Invigoration', 'Blur', "Dragon's Breath", 'Enlarge/Reduce', 'Flame Blade', 'Hold Person', 'Magic Weapon', 'Mind Spike', 'Mirror Image', 'Misty Step', 'Ray of Enfeeblement',
  'Counterspell', 'Dispel Magic', 'Fireball', 'Fly', 'Haste', 'Lightning Bolt', 'Magic Circle', 'Phantom Steed', 'Protection from Energy', 'Slow', 'Strike Order', 'Vampiric Touch', "Warrior's Way",
  'Assess Enemy', 'Banishment', 'Black Tentacles', 'Charm Monster', 'Conjure Minor Elementals', 'Death Ward', 'Fire Shield', 'Ice Storm', 'Locate Creature', 'Secret Chest', 'Stoneskin', 'Vitriolic Sphere', 'Wall of Fire',
  'Cloudkill', 'Conjure Elemental', 'Contact Other Plane', 'Dispel Evil and Good', 'Hold Monster', 'Legend Lore', 'Planar Binding', 'Reflect Magic', 'Teleportation Circle', 'Wall of Force',
  'Blade Barrier', 'Contingency', 'Disintegrate', 'Globe of Invulnerability', 'Guards and Wards', 'Sunbeam'];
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
  if (!have) { console.log('SKIP: the private Magus / Dungeonborn / Grimalkin packs are not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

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
        stats: { str: 10, dex: 14, con: 14, int: 16, wis: 14, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, extra || {}));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
    TT.max = n => (S.trackers.find(t => t.name === n) || {}).max;
  });

  // ---------- 1. the packs ----------
  let r = await ev(ids => {
    const pk = ids.map(id => SRDEngine.content.packs().find(x => x.id === id));
    const subs = c => (CLASSES[c] || {}).subclasses || [];
    return { problems: pk.map(x => x.problems), all: SRDEngine.content.problems().filter(x => ids.includes(x.pack)).length, counts: pk.map(x => x.counts),
      magus: !!CLASSES.Magus && CLASSES.Magus.pack, species: [SPECIES.Dungeonborn && SPECIES.Dungeonborn.size, SPECIES.Grimalkin && SPECIES.Grimalkin.size],
      maSubs: subs('Magus').length, coven: subs('Magus').includes('Coven Sworn'), snare: subs('Ranger').includes('Snare Setter'),
      dm: subs('Warlock').includes('Dungeon Master Patron'), change: subs('Sorcerer').includes('Changeling') };
  }, IDS);
  ok(r.problems.every(x => x === 0) && r.all === 0, 'the three packs load without a problem', r);
  ok(JSON.stringify(r.counts) === JSON.stringify([{ classes: 1, subclasses: 6, spells: 10 }, { subclasses: 2, species: 1, feats: 3, spells: 6 }, { subclasses: 2, species: 1, feats: 3, spells: 6 }]),
    'counts: Magus 1/6/10 (the rest of its spells come from the Thaumaturge), Dungeonborn 2/1/3/6, Grimalkin 2/1/3/6', r.counts);
  ok(r.magus && r.species.join() === 'Medium or Small,Small', 'the builder lists the Magus, the Dungeonborn and the Grimalkin', r);
  ok(r.maSubs === 7 && r.coven && r.snare && r.dm && r.change, 'subclasses: 6 Magus orders + Coven Sworn, Snare Setter, Dungeon Master Patron, Changeling', r);

  // ---------- 2. Magus spellcasting and its list ----------
  r = await ev(list => {
    const c = CLASSES.Magus, R = Builder.rules, nm = s => String(s).replace(/’/g, "'"), mine = SRDEngine.spellsFor('Magus').map(s => nm(s.name));
    const wiz = SRDEngine.spellsFor('Wizard').map(s => s.name);
    return { cantrips: [1, 10, 14].map(L => R.cantripCount('Magus', L)), prepared: [1, 5, 20].map(L => R.preparedCount('Magus', L)), max: [1, 5, 9, 13, 17, 20].map(L => R.maxSpellLevel('Magus', L)),
      missing: list.filter(n => !mine.includes(nm(SRDEngine.findSpell(n) ? SRDEngine.findSpell(n).name : n))), extra: mine.filter(n => !list.includes(n)),
      wizLeak: ['Provoke', 'Ensorcelled Strike', "Warrior's Way", 'Flame Blade', 'Death Ward'].filter(n => wiz.includes(n)), fireballClasses: SRDEngine.findSpell('Fireball').classes };
  }, LIST);
  ok(JSON.stringify(r.cantrips) === '[2,3,4]' && JSON.stringify(r.prepared) === '[2,6,15]', 'Magus: cantrips 2/3/4 (levels 1, 10, 14), prepared spells 2 at 1, 6 at 5, 15 at 20', r);
  ok(JSON.stringify(r.max) === '[1,2,3,4,5,5]', 'half-caster spell levels: 1st at 1, 2nd at 5, 3rd at 9, 4th at 13, 5th at 17', r.max);
  ok(!r.missing.length && JSON.stringify(r.extra) === '["Catnip"]', 'the Magus list is the book\'s 85 spells plus Grimalkin\'s Catnip', r);
  ok(!r.wizLeak.length && r.fireballClasses.includes('Wizard') && r.fireballClasses.includes('Magus'), 'other lists are untouched: Fireball keeps Wizard and adds Magus; no Magus-only spell on the Wizard list', r);

  // ---------- 3. a level 15 Magus ----------
  r = await ev(async () => {
    const res = await TT.make('Magus', 'Arcane Order', 15);
    S.choices['Sorcerous Shielding'] = 'Necrotic';
    const pr = TT.profile();
    const out = { res, mastery: pr.of('mastery').map(x => x.value), resist: pr.resist, vsSpell: pr.advFor('save_vs_spell').length, eye: TT.max('Esoteric Eye'), rec: TT.max('Magical Recovery'),
      recHook: (pr.hooks.arcaneRecovery || {}).name, vortex: TT.max('Arcane Vortex'), style: (SRDEngine.features.CLASS_STYLES['Mystic Warrior'] || {}).cls, attacks: pr.of('attacks').length };
    await TT.make('Magus', 'Arcane Order', 20); out.rec20 = TT.max('Magical Recovery');
    return out;
  });
  ok(r.res === 'ok' && r.mastery.includes(2) && !r.attacks, 'a level 15 Magus has Weapon Mastery (2) and no Extra Attack', r);
  ok((r.resist || []).includes('necrotic') && r.vsSpell > 0, 'Sorcerous Shielding: the picked Resistance and Advantage on saves against spells', r);
  ok(r.eye === 3 && r.rec === 1 && r.recHook === 'Magical Recovery' && r.rec20 === 2, 'Esoteric Eye: INT (+3) uses; Magical Recovery once (twice at 20) on the Arcane Recovery rule', r);
  ok(r.vortex === 1 && r.style === 'Magus', 'Arcane Vortex once per Long Rest; Mystic Warrior is a Magus Fighting Style', r);

  // ---------- 4. the two species ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Fighter', '', 5, { race: 'Dungeonborn' });
    out.dNames = (SRDEngine.features.SPECIES.Dungeonborn || []).map(t => t.name);
    out.dChoices = ((SRDEngine.features.SPECIES.Dungeonborn || [])[1] || {}).choices.length;
    S.choices['Variable Trait (1st)'] = 'Gorgon\'s Gaze'; S.choices['Variable Trait (2nd)'] = 'Terrifying Hoot'; S.choices['Variable Trait (3rd)'] = 'Giantkin';
    await TT.make('Fighter', '', 5, { race: 'Dungeonborn', choices: Object.assign({}, S.choices) });
    out.gaze = S.trackers.filter(t => /Variable Trait/.test(t.name)).map(t => [t.name, t.max]);
    await TT.make('Rogue', '', 5, { race: 'Grimalkin' });
    S.choices['Variable Trait (1st)'] = 'Righting Reflex'; S.choices['Variable Trait (2nd)'] = 'Night Stalker'; S.choices['Variable Trait (3rd)'] = 'Nine Lives';
    const pr = TT.profile(); out.prone = pr.advFor('save_vs_prone').length; out.senses = pr.of('sense').map(x => x.value);
    out.gChoices = ((SRDEngine.features.SPECIES.Grimalkin || [])[1] || {}).choices.length;
    return out;
  });
  ok(r.dNames.join() === 'Dungeonborn,Variable Trait (1st),Variable Trait (2nd),Variable Trait (3rd)' && r.dChoices === 12 && r.gChoices === 10, 'Dungeonborn (12 traits) and Grimalkin (10 traits) have three Variable Trait choices', r);
  ok(JSON.stringify(r.gaze) === JSON.stringify([['Variable Trait (1st)', 3], ['Variable Trait (2nd)', 1]]), 'Gorgon\'s Gaze: Proficiency Bonus uses; Terrifying Hoot: once; Giantkin: no tracker', r.gaze);
  ok(r.prone > 0 && r.senses.includes('Darkvision 60ft'), 'Grimalkin: Righting Reflex gives Advantage against Prone, Night Stalker Darkvision 60 ft', r);

  // ---------- 5. Snare Setter ----------
  r = await ev(async () => {
    await TT.make('Ranger', 'Snare Setter', 7);
    const F = SRDEngine.features, def = F.SUBCLASSES['Snare Setter'].features.find(f => f.name === 'Trap Mastery');
    S.choices['Tricky Traps'] = ['Concussive Trap', 'Flameburst Trap', 'Poison Dart Trap', 'Lightbloom Trap'];
    const pr = TT.profile(), out = { conProf: pr.of('saveProf').some(x => [].concat(x.target).includes('con')), hp: pr.of('hp').map(x => pr.val(x)), rider7: pr.riders.length,
      traps: F.scale(def.pick.count, { level: 7 }), uses: TT.max('Trap Mastery') };
    const use = F.usable(pr).find(u => u.name === 'Trap Mastery'), opt = use && (use.options || []).find(o => o.name === 'Flameburst Trap');
    out.options = use ? (use.options || []).map(o => o.name) : []; out.flame = opt ? [opt.use.save.abil, opt.use.save.dc, opt.use.save.half, opt.use.damage.dice[11], opt.use.damage.type] : null;
    await TT.make('Ranger', 'Snare Setter', 11); out.rider11 = TT.profile().riders.map(x => x.def ? x.def.name || x.name : x.name);
    return out;
  });
  ok(r.conProf && r.hp.includes(7), 'Increased Pain Tolerance: CON save proficiency and +7 HP at Ranger level 7', r);
  ok(r.traps === 4 && r.uses === 2 && JSON.stringify(r.flame) === '["dex","spell",true,"6d6","fire"]', 'Trap Mastery: four Tricky Traps at level 7, WIS (+2) uses; Flameburst is a DEX save at your spell DC, 6d6 Fire at 11, half on a success', r);
  ok(r.rider11.length > r.rider7, 'Set Up Strike: a rider from level 11', r);

  // ---------- 6. the creator builds a Grimalkin Magus (Coven Sworn) ----------
  r = await ev(async () => {
    Builder.open(); Builder.set('species', 'Grimalkin'); Builder.set('cls', 'Magus'); Builder.set('level', 3); Builder.set('sub', 'Coven Sworn');
    const t = TT.answer();
    const res = await Promise.race([Builder.finish(), new Promise(r2 => setTimeout(() => r2('timeout'), 15000))]);
    await new Promise(r2 => setTimeout(r2, 300));
    if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
    clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    const off = S.spells.filter(x => x.src === 'class' && !(SRDEngine.findSpell(x.name) || { classes: [] }).classes.includes('Magus')).map(x => x.name);
    return { res: res === 'timeout' ? 'timeout' : 'ok', race: $('charRace').value, cls: $('charClass').value, sub: $('charSubclass').value, classSpells: S.spells.filter(x => x.src === 'class').length,
      off, always: S.spells.filter(x => x.always).map(x => x.name), trackers: S.trackers.map(x => x.name), traits: Object.keys(S.choices).filter(k => /Variable Trait/.test(k)).length };
  });
  ok(r.res === 'ok' && r.race === 'Grimalkin' && r.cls === 'Magus' && r.sub === 'Coven Sworn' && r.traits === 3 && r.trackers.includes('Esoteric Eye') && r.trackers.includes('Mystic Mark'),
    'the creator builds a level 3 Grimalkin Magus (Coven Sworn) with Esoteric Eye, Mystic Mark and three Variable Traits', r);
  ok(r.classSpells > 0 && !r.off.length, 'its class spells all come from the Magus list', r);

  // ---------- 7. the Data check ----------
  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  r = await ev(() => new Promise(res => { showTab('check'); setTimeout(() => res([...document.querySelectorAll('tr')].map(t => t.innerText.replace(/\s+/g, ' '))
    .filter(t => /Magus|Dungeonborn|Grimalkin|Snare Setter|Dungeon Master|Changeling|Coven|Arcane Order|Heaven|Stygian|Shadow Court|Sidereal|Sylvan|Variable Trait/.test(t))), 300); }));
  ok(Array.isArray(r) && !r.length, 'the Data check lists no error or warning for the new content', r);

  // ---------- 8. packs switched off ----------
  const load = async off => {
    await ev(o => localStorage.setItem('soloDndPacksOn', JSON.stringify(Object.assign({ all: true }, ...o.map(f => ({ [`private/${f}/pack.js`]: false }))))), off);
    await p.goto(`file://${ROOT}/index.html`); await settled(p);
    return ev(ids => { const c = id => (SRDEngine.content.packs().find(x => x.id === id) || { counts: {} }).counts;
      return { ids: SRDEngine.content.packs().map(x => x.id).filter(x => ids.includes(x)), problems: SRDEngine.content.problems().filter(x => ids.includes(x.pack)).map(x => x.msg || x.message),
        maSpells: c('3p-svac-magus').spells, grSpells: c('3p-svac-grimalkin').spells, coven: !!SRDEngine.features.SUBCLASSES['Coven Sworn'], magus: !!CLASSES.Magus,
        list: CLASSES.Magus ? SRDEngine.spellsFor('Magus').length : 0, catnip: !!SRDEngine.findSpell('Catnip') }; }, IDS);
  };
  r = await load(['3p-svac-thaumaturge']);
  ok(r.ids.join() === IDS.join() && !r.problems.length && r.maSpells === 29 && r.grSpells === 7 && r.list === 86, 'Thaumaturge off: Magus brings 29 spells (Zephyr brings Carrionette and Grave Grasp), Grimalkin adds Shed Skin, the Magus list is complete (86)', r);
  r = await load(['3p-svac-magus']);
  ok(r.ids.join() === '3p-svac-dungeonborn,3p-svac-grimalkin' && !r.problems.length && !r.magus && !r.coven && r.catnip, 'Magus off: Grimalkin loads without Coven Sworn (Catnip still there), no problems', r);
  await ev(() => localStorage.removeItem('soloDndPacksOn'));

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
