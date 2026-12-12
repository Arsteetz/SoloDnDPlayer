// The Griffon's Saddlebag subclasses (private pack modules/private/3p-gs-subclasses): Oath of the Moon, Path of Blood, Rancher.
//   1. the pack loads without a problem; each class lists its new subclass, with a play-style blurb and an icon in the creator
//   2. each subclass builds on the sheet at levels 3 and 20, with a tracker for every feature that has uses and buttons on Play
//   3. the sheet's buttons: Lunar Smite (Channel Divinity, CHA save, radiant), the Blood Die (Temporary HP), a Trickshot (Trip);
//      the Rancher's whip shows a d8; the oath and Rancher spells are always prepared
// The rules themselves are tested on the engine in modules/private/3p-gs-subclasses/pack.test.js.
// Skipped (and passes) when the private pack is not installed.
// Run: node tests/gs-subclasses.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const SUBS = [['Oath of the Moon', 'Paladin'], ['Path of Blood', 'Barbarian'], ['Rancher', 'Ranger'], ['Dragon Domain', 'Cleric']];
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  if (!(await ev(() => SRDEngine.content.packs().some(x => x.id === '3p-gs-subclasses')))) { console.log('SKIP: the private pack 3p-gs-subclasses is not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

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
      applyCharData(Object.assign({ version: 3, name: 'T', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '14', speed: '30', hitDice: 'd10', autoHP: false,
        stats: { str: 16, dex: 16, con: 16, int: 10, wis: 14, cha: 16 }, saves: {}, spellAbility: cls === 'Ranger' ? 'wis' : 'cha',
        weapons: [{ id: 11, name: 'Whip', ability: 'dex', dmgDice: '1d4', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] }, extra || {}));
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
  });

  // ---------- 1. the pack, the class lists, the blurbs and icons ----------
  let r = await ev(subs => {
    const pk = SRDEngine.content.packs().find(x => x.id === '3p-gs-subclasses');
    return { problems: pk.problems, all: SRDEngine.content.problems().filter(x => x.pack === '3p-gs-subclasses').length,
      listed: subs.map(([s, c]) => (CLASSES[c].subclasses || []).includes(s)), blurbs: subs.map(([s]) => subclassBlurb(s).length > 40) };
  }, SUBS);
  ok(r.problems === 0 && r.all === 0, 'the pack loads without a problem', r);
  ok(r.listed.every(Boolean), 'Paladin, Barbarian, Ranger and Cleric each list the new subclass', r.listed);
  ok(r.blurbs.every(Boolean), 'each new subclass has a play-style blurb', r.blurbs);
  r = await ev(async () => {
    Builder.open(); Builder.set('cls', 'Ranger'); Builder.go(1); await settled();
    const li = [...document.querySelectorAll('.bld-subs li')].find(x => /Rancher/.test(x.textContent));
    const out = { found: !!li, text: li ? li.textContent : '' };
    Builder.close(); await settled(); return out;
  }).catch(e => ({ err: e.message }));
  ok(r.found && /🤠/.test(r.text) && /whip-cracking herder/.test(r.text) && /Griffon's Saddlebag/.test(r.text), 'the creator\'s Ranger subclass list shows the Rancher with its icon, pack and blurb', r);

  // ---------- 2. every new subclass builds on the sheet ----------
  r = await ev(async subs => {
    const bad = [];
    for (const [sub, cls] of subs) for (const lvl of [3, 20]) {
      const m = await TT.make(cls, sub, lvl); if (m !== 'ok') { bad.push(`${sub} ${lvl}: a prompt never closed`); continue; }
      showTab('play'); drawPlay();
      const prof = TT.profile();
      const miss = prof.list.filter(e => (e.def.uses || e.def.toggle) && !S.trackers.some(t => t.name === e.name)).map(e => e.name);
      if (miss.length) bad.push(`${sub} ${lvl}: no tracker for ${miss.join(', ')}`);
      const gone = SRDEngine.features.subclassFeatures(sub).filter(f => f.level <= lvl && !prof.has(f.name)).map(f => f.name);
      if (gone.length) bad.push(`${sub} ${lvl}: the profile lacks ${gone.join(', ')}`);
      if (!document.querySelectorAll('#actionsBar button').length) bad.push(`${sub} ${lvl}: no buttons on the Play tab`);
    }
    return bad;
  }, SUBS);
  ok(!r.length, 'the four subclasses build on the sheet at levels 3 and 20, with every tracker and the Play buttons', r.join(' | '));

  // ---------- 3. the sheet's buttons ----------
  r = await ev(async () => {
    await TT.make('Paladin', 'Oath of the Moon', 6); const cd = TT.left('Channel Divinity'); TT.foe('Ogre'); TT.clear();
    FX.use('Lunar Smite', null, { auto: true }); await settled(); Builder.syncAlways();
    const prep = (S.spells || []).filter(s => ['Detect Magic', 'Faerie Fire', 'Moonbeam', 'Zone of Truth'].includes(s.name)).map(s => s.name);
    return { cd, after: TT.left('Channel Divinity'), log: TT.log(), prep, senses: TT.profile().senses };
  });
  ok(r.after === r.cd - 1 && /CHA save/i.test(r.log) && /radiant/i.test(r.log) && /3d8/.test(r.log), 'Lunar Smite on the sheet: one Channel Divinity, a CHA save and 3d8 Radiant at level 6', r.log.slice(0, 300));
  ok(r.prep.length === 4, 'the level 3 and 5 oath spells are on the Spells page', r.prep);
  ok(!r.senses.includes('Blindsight 10ft'), 'no Blindsight before level 7', r.senses);

  r = await ev(async () => {
    await TT.make('Barbarian', 'Path of Blood', 6); $('charTempHP') && ($('charTempHP').value = 0); TT.clear();
    FX.use('Phlebotomize: Blood Die', null, { auto: true }); await settled();
    const out = { log: TT.log(), temp: parseInt(($('charTempHP') || {}).value) || S.tempHp || 0 };
    await TT.make('Barbarian', 'Path of Blood', 10); TT.clear();
    S.inventory.push({ id: Date.now(), name: 'Incense (25 GP)', qty: 1 });      // a drop of blood stands in: the incense stays
    const before = TT.left('Sanguine Seer'); FX.use('Sanguine Seer', null, { auto: true }); await settled();
    const incense = () => S.inventory.filter(x => /Incense/.test(x.name) && (x.qty === undefined || x.qty > 0)).length;
    Object.assign(out, { seerBefore: before, seerAfter: TT.left('Sanguine Seer'), seerLog: TT.log(), incense: incense(), div: !!(S.spells || []).find(x => x.name === 'Divination'), slots: Object.values(S.spellSlots || {}).reduce((t, x) => t + ((x && x.used) || 0), 0) });
    TT.clear(); S.inventory = S.inventory.filter(x => !/Incense/.test(x.name)); S.trackers.find(t => t.name === 'Sanguine Seer').used = 0;
    const dv = S.spells.find(x => x.name === 'Divination'); castSpell(dv.id); await settled();      // the free cast from the Spells page, no incense at all
    Object.assign(out, { pageAfter: TT.left('Sanguine Seer'), pageLog: TT.log() }); TT.clear();
    FX.use('Sanguine Seer', null, { auto: true }); await settled();
    Object.assign(out, { spentLeft: TT.left('Sanguine Seer'), spentLog: TT.log() });
    return out;
  });
  ok(/d8 rolled \d+/.test(r.log) && /Mark one Hit Die spent/.test(r.log) && r.temp >= 4, 'the Blood Die on the sheet: a d8 at level 6, Temporary HP of the roll + CON', [r.log, r.temp]);
  ok(r.div && r.seerBefore === 1 && r.seerAfter === 0 && r.slots === 0 && /casts Divination/.test(r.seerLog) && !/🚫/.test(r.seerLog), 'Sanguine Seer: the card casts Divination once without a slot', [r.seerAfter, r.slots, r.seerLog.slice(0, 200)]);
  ok(r.incense === 1 && !/incense/i.test(r.seerLog), 'Sanguine Seer: blood replaces the 25 GP incense, an Incense line is not used up', [r.incense, r.seerLog.slice(0, 200)]);
  ok(r.pageAfter === 0 && /casts Divination/.test(r.pageLog) && !/🚫/.test(r.pageLog), 'Sanguine Seer: the free cast from the Spells page needs no incense either', r.pageLog.slice(0, 200));
  ok(r.spentLeft === 0 && /No Sanguine Seer left/.test(r.spentLog), 'Sanguine Seer: once per Long Rest, a second press is refused', r.spentLog.slice(0, 160));

  r = await ev(async () => {
    await TT.make('Ranger', 'Rancher', 5); TT.foe('Ogre'); TT.clear();
    const before = TT.left('Trickshots'); FX.use('Trickshots', 'Trip', { auto: true }); await settled(); Builder.syncAlways();
    const w = TT.profile(), dc = 8 + w.pb + Math.max(w.mods.str, w.mods.dex), wp = SRDEngine.features.weaponProfile(w, { name: 'Whip', ability: 'dex', isProf: true });
    const prep = (S.spells || []).filter(s => ['Expeditious Retreat', 'Find Steed'].includes(s.name)).map(s => s.name);
    return { before, after: TT.left('Trickshots'), log: TT.log(), whip: wp.dmgDice, prep, dc };
  });
  ok(r.before === 3 && r.after === 2 && /DEX save/i.test(r.log) && new RegExp(`DC ${r.dc}\\b`).test(r.log), 'a Trickshot (Trip) on the sheet: one use, a DEX save at DC 8 + PB + DEX', r.log.slice(0, 300));
  ok(r.whip === '1d8', 'the Rancher\'s whip uses a d8', r.whip);
  ok(r.prep.length === 2, 'Rancher Magic: Expeditious Retreat and Find Steed are on the Spells page at level 5', r.prep);

  r = await ev(async () => {
    await TT.make('Cleric', 'Dragon Domain', 5, { spellAbility: 'wis' }); TT.foe('Ogre'); Builder.syncAlways(); TT.clear();
    const cd = TT.left('Channel Divinity'); FX.use('Draconic Majesty', 'Frightened', { auto: true }); await settled();
    const out = { cd, after: TT.left('Channel Divinity'), log: TT.log(), affinity: S.choices && S.choices['Chromatic Affinity'], prep: (S.spells || []).filter(s => /^(Dragon.s Breath|Chromatic Orb|Fly)$/.test(s.name)).map(s => s.name) };
    TT.clear(); const a0 = TT.left('Chromatic Affinity'); FX.use('Chromatic Affinity', null, { auto: true }); await settled(); out.aff = [a0, TT.left('Chromatic Affinity'), TT.log()];
    return out;
  });
  ok(r.after === r.cd - 1 && /WIS save/i.test(r.log) && /frightened/i.test(r.log), 'Draconic Majesty on the sheet: one Channel Divinity, WIS saves, Frightened', r.log.slice(0, 250));
  ok(r.prep.length === 3, "Dragon Domain spells, Dragon's Breath included, are on the Spells page at level 5", r.prep);
  ok(r.affinity && r.aff[1] === r.aff[0] - 1 && /\+5 \w+ damage/.test(r.aff[2]), 'Chromatic Affinity: a type picked at Sync; the button spends a use and says +5 damage of it', [r.affinity, r.aff]);

  // packs listed in modules/packs.js but not installed on this copy are skipped by the app (a file-not-found line, not a fault)
  const real = errs.filter(e => !/Failed to load resource: net::ERR_FILE_NOT_FOUND/.test(e));
  ok(!real.length, 'no page errors', real.slice(0, 5));
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL ' + e.stack); process.exit(1); });
