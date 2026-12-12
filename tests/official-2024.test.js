// The official 2024-era book packs (private): Heroes of Faerûn, Adventures in Faerûn, Ravenloft: The Horrors Within,
// Arcana Unleashed (+ Deadfall), Dragon Delves, Heroes of the Borderlands, Astarion's Book of Hungers, Netheril's Fall,
// Lorwyn: First Light, the Monster Manual 2024 gap pack and the Bariaur species.
//   1. every installed pack loads with its counts and no problem; the Data check lists nothing for them
//   2. automated subclass rules: Bladesong (+INT AC, +10 ft Speed while on, off again), Genie's Splendor (10 + DEX + CHA),
//      Winter Walker (Cold Resistance, 1d4 then 1d6 Cold rider), Scion of the Three (the god's Resistance)
//   3. every pack monster spawns in the engine and plays three Auto turns; one shows in the sheet's enemy list
// A pack that isn't installed is skipped (its lines pass).
// Run: node tests/official-2024.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const EXPECT = {
  frhof: { subclasses: 8, feats: 34, backgrounds: 18, spells: 19, items: 2 },
  hotb: { monsters: 11 },
  abh: { hooks: 1, feats: 16, backgrounds: 3, monsters: 5 },   // the hook: Boon of Misty Escape
  nf: { items: 8, monsters: 6 },
  lfl: { feats: 2, backgrounds: 2, items: 2, monsters: 8 },
  aud: { items: 9, monsters: 6 },
  au: { subclasses: 8, feats: 29, backgrounds: 10, spells: 33, items: 66, monsters: 19 },
  fraif: { items: 11, monsters: 40 },
  rhw: { subclasses: 6, species: 4, feats: 11, backgrounds: 4, items: 2, monsters: 69 },
  'mm-2024': { monsters: 173 },
  bariaur: { species: 1 }
};
// ---------- 0. engine (no browser): every pack monster spawns and plays three Auto turns ----------
function engineCheck() {
  const fs = require('fs'), vm = require('vm');
  const ctx = vm.createContext({ console }); ctx.globalThis = ctx;
  const run = f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/data.js');
  ['rng.js', 'rules.js', 'monsters.js', 'spells.js', 'core.js', 'dev/fight.js', 'features.js', 'content.js'].forEach(f => run('engine/' + f));
  const list = (fs.readFileSync(path.join(ROOT, 'modules/packs.js'), 'utf8').match(/'(srd|private)\/[^']+'/g) || []).map(x => x.slice(1, -1));
  list.forEach(f => { if (fs.existsSync(path.join(ROOT, 'modules', f))) run('modules/' + f); });
  const E = ctx.SRDEngine, names = E.content.packs().filter(x => EXPECT[x.id]).map(x => x.name), bad = [];
  const mons = Object.entries(E.MONSTERS).filter(([, m]) => names.includes(m.pack));
  mons.forEach(([slug]) => {
    const g = E.createGame({ seed: 'o24' + slug });
    g.dispatch({ type: 'addCharacter', character: { name: 'Tara', level: 5, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 16, hp: 44, maxHp: 44, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] } });
    const sp = g.dispatch({ type: 'spawn', monster: slug }); if (!sp.ok) return bad.push(slug + ': ' + sp.error);
    for (let i = 0; i < 3; i++) { const at = g.dispatch({ type: 'autoTurn', actor: sp.events[0].id }); if (!at.ok) { bad.push(slug + ': ' + at.error); break; } }
  });
  return { count: mons.length, bad };
}
(async () => {
  const eng = engineCheck();
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const have = await ev(ids => ids.filter(id => SRDEngine.content.packs().some(x => x.id === id)), Object.keys(EXPECT));
  console.log('installed:', have.join(', ') || 'none');
  ok(!eng.bad.length, `engine: every pack monster (${eng.count}) spawns and plays three Auto turns`, eng.bad.slice(0, 10));

  // ---------- 1. the packs ----------
  const r1 = await ev(ids => ids.map(id => { const x = SRDEngine.content.packs().find(q => q.id === id); return { id, counts: x.counts, problems: SRDEngine.content.problems().filter(q => q.pack === id || q.pack === x.name).map(q => q.entry + ': ' + (q.message || q.msg)) }; }), have);
  r1.forEach(x => {
    ok(JSON.stringify(x.counts) === JSON.stringify(EXPECT[x.id]), `${x.id}: counts`, x.counts);
    ok(!x.problems.length, `${x.id}: no problems`, x.problems);
  });

  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const okSk = $('btnConfirmSkills'); if (okSk) { if (!okSk.disabled) okSk.click(); return; }   // a skill pick: tick boxes until Confirm unlocks
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.make = async (cls, sub, lvl, extra) => {
      applyCharData(Object.assign({ version: 3, name: 'T', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '12', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 10, dex: 16, con: 14, int: 16, wis: 14, cha: 14 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, extra || {}));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
    TT.toggle = (name, on) => { const t = S.trackers.find(x => x.name === name); if (t) t.isToggledOn = on; return !!t; };
  });

  // ---------- 2. Heroes of Faerûn subclasses ----------
  if (have.includes('frhof')) {
    let r = await ev(async () => {
      const res = await TT.make('Wizard', 'Bladesinger', 6);
      const look = () => { const pr = TT.profile(); return { ac: pr.ac, speed: pr.speed, acro: pr.advFor('skill_acrobatics').length, attacks: pr.of('attacks').map(x => x.value) }; };
      const off = look(), had = TT.toggle('Bladesong', true), on = look(); TT.toggle('Bladesong', false);
      return { res, had, off, on, after: look(), uses: (S.trackers.find(t => t.name === 'Bladesong') || {}).max };
    });
    ok(r.res === 'ok' && r.had && r.uses === 3, 'Bladesinger 6: a Bladesong switch with INT modifier (3) uses', r);
    ok(r.on.ac - r.off.ac === 3 && r.on.speed - r.off.speed === 10 && r.on.acro > 0 && !r.off.acro, 'Bladesong on: +3 AC (INT), +10 ft Speed, Advantage on Acrobatics', r);
    ok(JSON.stringify(r.after) === JSON.stringify(r.off) && r.off.attacks.includes(2), 'off again: back to normal; Extra Attack at 6', r);

    r = await ev(async () => { await TT.make('Paladin', 'Oath of the Noble Genies', 3); return TT.profile().ac; });
    ok(r === 15, "Genie's Splendor: no armor, AC 10 + DEX 3 + CHA 2 = 15", r);

    r = await ev(async () => {
      await TT.make('Ranger', 'Winter Walker', 3); const a = TT.profile();
      const fe = SRDEngine.features.SUBCLASSES['Winter Walker'].features.find(f => f.name === 'Frigid Explorer');
      return { resist: a.resist, rider: fe.rider.dice };
    });
    ok((r.resist || []).includes('cold') && r.rider[3] === '1d4' && r.rider[11] === '1d6', 'Winter Walker: Cold Resistance; Polar Strikes 1d4, 1d6 from level 11', r);

    r = await ev(async () => { await TT.make('Rogue', 'Scion of the Three', 3); const before = TT.profile().resist; S.choices['Dread Allegiance'] = 'Myrkul'; return { before, after: TT.profile().resist }; });
    ok((r.after || []).includes('necrotic'), 'Scion of the Three: Myrkul gives Necrotic Resistance', r);
  }

  // ---------- 2b. Lorwyn species ----------
  if (have.includes('lfl')) {
    const r = await ev(async () => {
      return { gone: ['Boggart', 'Faerie', 'Flamekin', 'Kithkin', 'Lorwyn Changeling', 'Lorwyn Elf', 'Rimekin'].filter(n => SPECIES[n] || SRDEngine.features.SPECIES[n]), srdElf: !SRDEngine.features.SPECIES['Elf'].pack };
    });
    ok(r.gone.length === 0 && r.srdElf, 'Lorwyn: all seven removed species are gone; the SRD Elf is untouched', r);
  }

  // ---------- 2b'. Bariaur ----------
  if (have.includes('bariaur')) {
    const r = await ev(async () => { await TT.make('Fighter', '', 3, { race: 'Bariaur' }); const pr = TT.profile(); return { speed: SPECIES.Bariaur.speed, senses: pr.senses, prone: pr.advFor('save_vs_prone').length, sk: (SPECIES.Bariaur.skillChoice || {}).options, skills: (SPECIES.Bariaur.skillChoice || {}).label }; });
    ok(/35/.test(String(r.speed)) && (r.senses || []).some(x => /Darkvision 60/.test(x)) && r.prone > 0 && (r.sk || []).join() === 'animal,arcana,nature,survival', "Bariaur: Speed 35, Darkvision 60 ft, Stable Stance, Wanderer's Instincts skill pick", r);
  }

  // ---------- 2c. Arcana Unleashed ----------
  if (have.includes('au')) {
    let r = await ev(async () => {
      const res = await TT.make('Fighter', 'Arcane Archer', 3, { choices: { 'Arcane Shots': ['Banishing Shot', 'Shadow Shot'] } });
      const pr = TT.profile(), shots = [].concat(S.choices['Arcane Shots'] || []);
      const rd = pr.riders.filter(x => shots.includes(x.name)).map(x => ({ n: x.name, dice: x.r.dice && x.r.dice[3], cost: x.r.cost && x.r.cost.res, ranged: x.r.ranged }));
      return { res, shots, rd, uses: (S.trackers.find(t => t.name === 'Arcane Shot') || {}).max };
    });
    ok(r.res === 'ok' && r.shots.length === 2 && r.uses === 3, 'Arcane Archer 3: two Arcane Shots picked, INT modifier (3) uses', r);
    ok(r.rd.length === 2 && r.rd.every(x => x.cost === 'Arcane Shot' && x.ranged && /^\dd6$/.test(x.dice)), 'Arcane Shot options ride ranged hits for 1 use, d6 dice at level 3', r);
    r = await ev(async () => { await TT.make('Wizard', 'Necromancer', 3); const a = TT.profile().resist; await TT.make('Monk', 'Warrior of the Mystic Arts', 3); return { nec: a, mystic: SRDEngine.features.casterOf ? SRDEngine.features.casterOf('Monk', 'Warrior of the Mystic Arts') : 'n/a' }; });
    ok((r.nec || []).includes('necrotic') && (r.mystic === 'n/a' || (r.mystic && r.mystic.type === 'third' && r.mystic.ability === 'wis')), 'Necromancer: Necrotic Resistance; Warrior of the Mystic Arts casts as a one-third WIS caster', r);
  }

  // ---------- 2d. Ravenloft: The Horrors Within ----------
  if (have.includes('rhw')) {
    const r = await ev(async () => {
      await TT.make('Warlock', 'Undead Patron', 10); const wl = TT.profile();
      await TT.make('Sorcerer', 'Shadow Sorcery', 3); const so = TT.profile();
      await TT.make('Fighter', '', 3, { race: 'Reborn' }); S.choices['Strange Endurance'] = 'Poison'; const rb = TT.profile();
      const past = [].concat(S.choices['Knowledge from a Past Life'] || []);
      await TT.make('Fighter', '', 3, { race: 'Dhampir' }); const dh = TT.profile();
      await TT.make('Fighter', '', 3, { race: 'Lupin' }); const lupin = [].concat(S.choices['Werewolf Instincts'] || []);
      return { wl: wl.resist, so: so.senses, rb: rb.resist, dh: dh.resist, past, lupin, prof: lupin.every(k => S.skills[k]) };
    });
    ok((r.wl || []).includes('necrotic'), 'Undead Patron 10: Necrotic Husk gives Necrotic Resistance', r);
    ok((r.so || []).some(x => /Darkvision 120/.test(x)) && (r.so || []).some(x => /Blindsight 10/.test(x)), 'Shadow Sorcery 3: Darkvision 120 ft and Blindsight 10 ft', r);
    ok((r.rb || []).includes('poison') && (r.dh || []).includes('necrotic'), 'Reborn picks Poison Resistance; Dhampir resists Necrotic', r);
    ok(r.past.length === 1 && r.lupin.length === 1 && ['perception', 'stealth', 'survival'].includes(r.lupin[0]) && r.prof, 'Reborn and Lupin skill picks are asked at Sync and become proficiencies', r);
  }

  // ---------- 3. monsters ----------
  const mon = await ev(names => {
    const E = SRDEngine, bad = [];
    const list = Object.entries(E.MONSTERS).filter(([, m]) => names.includes(m.pack));
    list.forEach(([slug]) => {
      const g = E.createGame({ seed: 'o24' + slug });
      g.dispatch({ type: 'addCharacter', character: { name: 'Tara', level: 5, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 16, hp: 44, maxHp: 44, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] } });
      const sp = g.dispatch({ type: 'spawn', monster: slug }); if (!sp.ok) return bad.push(slug + ': ' + sp.error);
    });
    const first = list[0] && E.monsterToEnemy(list[0][0]);
    return { count: list.length, bad, first: first && { name: first.name, hp: first.hp, attacks: (first.attacks || []).length } };
  }, await ev(ids => SRDEngine.content.packs().filter(x => ids.includes(x.id)).map(x => x.name), have));
  ok(!mon.bad.length, `in the browser every pack monster (${mon.count}) spawns`, mon.bad.slice(0, 10));
  if (mon.count) ok(mon.first && mon.first.hp > 0, "a pack monster converts to the sheet's enemy shape", mon.first);

  // ---------- 4. the Data check ----------
  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  const names = await ev(ids => SRDEngine.content.packs().filter(x => ids.includes(x.id)).map(x => x.name), have);
  const rows = await ev(nm => new Promise(res => { showTab('check'); setTimeout(() => res([...document.querySelectorAll('tr')].map(t => t.innerText.replace(/\s+/g, ' ')).filter(t => nm.some(x => t.includes(x)))), 300); }), names);
  ok(!rows.length, 'the Data check lists no error or warning for these packs', rows.slice(0, 10));

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `FAILED ${fails}/${n}` : `ALL PASS (${n})`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
