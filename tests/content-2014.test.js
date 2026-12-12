// The 2014-era book packs (private): MPMM, BMT, FTD, BGG, Tasha's options (pack tce-options in tce/pack.js), XGE, PHB 2014,
// VGM, MTF, Chains of Asmodeus and the Forgotten Realms adventures: only content the 2024 books didn't replace, in 2024 form.
//   0. engine (no browser): every pack monster spawns and plays three Auto turns
//   1. every installed pack loads with its counts and no problem
//   2. Multiattack: the sheet's monster AI counts the converted Multiattacks right (one Attack action each)
//   3. no 2014 species (Andrew keeps the 2024 ones); automated feats: Infernal Constitution, Strike of the Giants (Fire),
//      species and feat prerequisites
//   3b. item automation: Barrier Tattoo AC, an Absorbing Tattoo's resistance, conditional bonuses left off
//   4. in the browser every pack monster spawns; the Data check lists nothing for these packs; no page errors
// A pack that isn't installed is skipped (its lines pass).
// Run: node tests/content-2014.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const EXPECT = {
  mpmm: { monsters: 260 }, bmt: { feats: 1, spells: 3, items: 68, monsters: 35 },
  ftd: { feats: 3, spells: 6, items: 24, monsters: 79 }, bgg: { feats: 8, items: 28, monsters: 72 },
  xge: { feats: 15, spells: 79, items: 3 }, phb14: { feats: 3 }, vgm: { items: 2, monsters: 12 }, mtf: { items: 2, monsters: 1 },
  'tce-options': { feats: 5, spells: 11, items: 76, monsters: 1 },
  coa: { items: 23, monsters: 52 }, wdmm: { items: 16, monsters: 13 }, wdh: { items: 11, monsters: 55 }, 'skt-content': { items: 16, monsters: 22 },
  oota: { items: 15, monsters: 26 }, toa: { items: 19, monsters: 45 }, idrotf: { spells: 2, items: 18, monsters: 52 }, pota: { items: 18, monsters: 38 },
  pabtso: { items: 21, monsters: 38 }, bgdia: { items: 11, monsters: 31 }, cm: { items: 9, monsters: 34 }, hotdq: { items: 5, monsters: 15 },
  rot: { items: 3, monsters: 9 }, lmop: { monsters: 1 }, dosi: { monsters: 7 }, ek: { items: 3, monsters: 11 },
  aitfr: { spells: 1, items: 1, monsters: 11 }, rtg: { monsters: 2 }
};
// Multiattacks the converter had to rewrite (forms, "attacks five times", "uses X twice"): attacks per Attack action
const MULTI = { 'Trepsin': 5, 'Werebat': 2, 'Kyrilla, Accursed Gorgon': 3, 'Duke Thalamra Vanthampur': 2, 'Deep Scion': 3, 'Auril (Third Form)': 2, 'Mephistopheles': 3, 'Scion of Surtur': 3, 'Storm Giant Quintessent': 2, 'Mindwitness': 2 };
function engineCheck() {
  const fs = require('fs'), vm = require('vm');
  const ctx = vm.createContext({ console: { log() {}, warn() {}, error: console.error } }); ctx.globalThis = ctx;
  const run = f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  run('js/data.js');
  ['rng.js', 'rules.js', 'monsters.js', 'spells.js', 'core.js', 'dev/fight.js', 'features.js', 'content.js'].forEach(f => run('engine/' + f));
  const list = (fs.readFileSync(path.join(ROOT, 'modules/packs.js'), 'utf8').match(/'(srd|private)\/[^']+'/g) || []).map(x => x.slice(1, -1));
  list.forEach(f => { if (fs.existsSync(path.join(ROOT, 'modules', f))) run('modules/' + f); });
  const E = ctx.SRDEngine, names = E.content.packs().filter(x => EXPECT[x.id]).map(x => x.name), bad = [];
  const mons = Object.entries(E.MONSTERS).filter(([, m]) => names.includes(m.pack));
  mons.forEach(([slug]) => {
    const g = E.createGame({ seed: 'c14' + slug });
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
    const want = EXPECT[x.id], got = Object.fromEntries(Object.entries(x.counts || {}).filter(([, v]) => v));
    ok(Object.keys(want).length === Object.keys(got).length && Object.keys(want).every(k => got[k] === want[k]), `${x.id}: counts`, got);
    ok(!x.problems.length, `${x.id}: no problems`, x.problems);
  });

  // ---------- 2. Multiattack ----------
  const names = await ev(ids => SRDEngine.content.packs().filter(x => ids.includes(x.id)).map(x => x.name), have);
  const ma = await ev((names, MULTI) => {
    const E = SRDEngine, byName = {}, one = [];
    Object.entries(E.MONSTERS).filter(([, m]) => names.includes(m.pack)).forEach(([slug, m]) => {
      byName[m.name] = slug;
      const ma = (m.actions || []).find(a => /^multiattack$/i.test(a.name));
      if (ma && !/\buses?\b/i.test(ma.text) && Monsters.attacksPerAction({ monster: slug }) < 2) one.push(m.name);   // "one X attack and uses Y" is one attack
    });
    const named = Object.keys(MULTI).filter(nm => byName[nm]).map(nm => [nm, Monsters.attacksPerAction({ monster: byName[nm] }), Monsters.multiattack({ monster: byName[nm], attacks: E.monsterToEnemy(byName[nm]).attacks }, 0).length]);
    const mw = byName['Mindwitness'] && E.MONSTERS[byName['Mindwitness']].actions.find(a => /^multiattack$/i.test(a.name)).text;
    return { one, named, mw };
  }, names, MULTI);
  ok(!ma.one.length, 'every converted Multiattack made only of attacks is read as two or more', ma.one.slice(0, 10));
  if (ma.mw !== undefined) ok(/attack or uses Eye Ray three times\.$/.test(ma.mw) && !/by hand/.test(ma.mw), 'Mindwitness: Multiattack "or uses Eye Ray three times" with no by-hand note (the app now uses it three times)', ma.mw);
  ma.named.forEach(([nm, n, seq]) => ok(n === MULTI[nm] && seq >= 1 && seq <= n, `${nm}: ${MULTI[nm]} attacks per Attack action, its first option parses`, { n, seq }));

  // ---------- 3. species traits and feats ----------
  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const okSk = $('btnConfirmSkills'); if (okSk) { if (!okSk.disabled) okSk.click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.make = async (cls, lvl, extra) => {
      applyCharData(Object.assign({ version: 3, name: 'T', level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '12', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 16, dex: 16, con: 14, int: 10, wis: 12, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }, extra || {}));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
  });
  // the 2014 species are left out (Andrew keeps the 2024 ones): no pack of these adds one, and the SRD species are untouched
  {
    const r = await ev(names => { const SP = SRDEngine.features.SPECIES; return { added: Object.keys(SP).filter(k => SP[k].pack && names.includes(SP[k].pack)), gone: ['Lizardfolk', 'Tabaxi', 'Dragonborn (Gem)', 'Custom Lineage', 'Deep Gnome'].filter(k => SP[k]), srd: ['Dragonborn', 'Elf', 'Gnome', 'Orc'].every(k => SP[k] && !SP[k].pack) }; }, names);
    ok(!r.added.length && !r.gone.length && r.srd, 'no 2014 species are added; the SRD Dragonborn, Elf, Gnome and Orc are untouched', r);
  }
  if (have.includes('xge')) {
    const r = await ev(async () => { await TT.make('Fighter', 4, { race: 'Tiefling', feats: [{ name: 'Infernal Constitution', level: 4, source: 'asi' }] }); const pr = TT.profile(); return { res: pr.resist, adv: pr.advFor('save_vs_poisoned').length }; });
    ok(['cold', 'poison'].every(t => (r.res || []).includes(t)) && r.adv > 0, 'Infernal Constitution: Cold and Poison Resistance, Advantage against Poisoned', r);
  }
  if (have.includes('bgg')) {
    const r = await ev(async () => {
      await TT.make('Fighter', 4, { feats: [{ name: 'Strike of the Giants', level: 4, source: 'asi' }] }); S.choices['Strike of the Giants'] = 'Fire Strike';
      const pr = TT.profile(), rd = pr.riders.find(x => x.name === 'Strike of the Giants');
      return { rd: rd && { dice: rd.r.dice, type: rd.r.type, cost: rd.r.cost && rd.r.cost.res, once: rd.r.once, mot: rd.r.meleeOrThrown }, uses: (S.trackers.find(t => t.name === 'Strike of the Giants') || {}).max };
    });
    ok(r.rd && r.rd.dice === '1d10' && r.rd.type === 'fire' && r.rd.cost === 'Strike of the Giants' && r.rd.once === 'turn' && r.rd.mot === true && r.uses === 2, 'Strike of the Giants (Fire): a 1d10 Fire rider once a turn on a melee or thrown weapon hit, PB (2) uses', r);
  }

  // feat prerequisites the app now checks: species (a word of the species name) and Strike of the Giants
  if (have.includes('xge') && have.includes('bgg')) {
    const r = await ev(() => {
      const names = d => SRDEngine.features.featOptions(Object.assign({ stats: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 }, feats: [] }, d), 4).map(f => f.name);
      const human = names({ race: 'Human' }), tief = names({ race: 'Tiefling' }), wood = names({ race: 'Wood Elf' }), dwarf = names({ race: 'Dwarf' }), gnome = names({ race: 'Gnome' });
      const giant = names({ race: 'Human', feats: [{ name: 'Strike of the Giants', level: 4 }] });
      return { humanInf: human.includes('Infernal Constitution'), humanAcc: human.includes('Elven Accuracy'), humanFury: human.includes('Fury of the Frost Giant'), humanProd: human.includes('Prodigy'), humanStrike: human.includes('Strike of the Giants'),
        tiefInf: tief.includes('Infernal Constitution'), woodAcc: wood.includes('Elven Accuracy'), woodMagic: wood.includes('Wood Elf Magic'),
        dwarfFort: dwarf.includes('Dwarven Fortitude'), svirf: !!SRDEngine.features.featDef('Svirfneblin Magic'), gnomeFade: gnome.includes('Fade Away'), giantFury: giant.includes('Fury of the Frost Giant'), squat: human.includes('Squat Nimbleness') };
    });
    ok(!r.humanInf && !r.humanAcc && !r.humanFury && r.humanProd && r.humanStrike && r.squat, 'feat prereqs: a Human is offered Prodigy and Strike of the Giants, not Tiefling, Elf or giant feats (Squat Nimbleness stays text-only)', r);
    ok(r.tiefInf && r.woodAcc && r.woodMagic && r.dwarfFort && r.gnomeFade && !r.svirf, 'feat prereqs: Tiefling, Wood Elf, Dwarf and Gnome get their species feats; Svirfneblin Magic (needs the 2014 Deep Gnome) is gone', r);
    ok(r.giantFury, 'feat prereqs: Fury of the Frost Giant opens once Strike of the Giants is taken', r);
  }

  // ---------- 3b. magic item automation: unconditional bonuses only ----------
  if (have.includes('tce-options') && have.includes('coa')) {
    const r = await ev(async () => {
      const inv = id => [{ id: 'i1', itemId: id, name: (SRDEngine.ITEMS[id] || {}).name, qty: 1, attuned: true }];
      const out = {};
      await TT.make('Fighter', 3); out.base = TT.profile().ac;
      await TT.make('Fighter', 3, { inventory: inv('barrier-tattoo-small') }); out.barrier = TT.profile().ac;
      await TT.make('Fighter', 3, { inventory: inv('acid-absorbing-tattoo') }); out.acid = TT.profile().resist;
      await TT.make('Fighter', 3, { inventory: inv('ghost-step-tattoo') }); out.ghost = TT.profile().resist;
      await TT.make('Fighter', 3, { inventory: inv('bracers-of-asmodeus') }); out.bracers = TT.profile().ac;
      out.axe = (SRDEngine.ITEMS['bloodrage-greataxe'] || {}).bonus;
      await TT.make('Fighter', 3, { inventory: [{ id: 'i1', itemId: 'petrified-grung-egg', name: 'Petrified Grung Egg', qty: 1, attuned: true }] }); out.egg = TT.profile().resist;
      return out;
    });
    ok(r.barrier === 15, 'Barrier Tattoo (Small), no armor: AC 12 + DEX 3 = 15', r);
    ok((r.acid || []).includes('acid') && !(r.ghost || []).length, "Acid Absorbing Tattoo resists Acid; Ghost Step's resistances are not always on", r);
    ok((r.egg || []).includes('poison'), 'Petrified Grung Egg, attuned: Poison Resistance', r.egg);
    ok(r.bracers - r.base === 2 && r.axe === undefined, 'Bracers of Asmodeus +2 AC with no armor or shield; Bloodrage Greataxe has no always-on bonus', r);
  }

  // Tomb of Annihilation's unrated items: present, no rarity (so treasure rolls never pick them), no "ft" sentence run-ons
  if (have.includes('toa')) {
    const r = await ev(names => {
      const I = SRDEngine.ITEMS, ids = ['arcanaloths-music-box', 'bob', 'dancing-monkey-fruit', 'draconic-longsword', 'menga-leaves-1-ounce', 'petrified-grung-egg', 'ryath-root', 'shield-of-shouting', 'sinda-berries-10', 'wildroot', 'wukka-nut'];
      const rolls = []; for (let i = 0; i < 300; i++) ['common', 'uncommon', 'rare'].forEach(x => { const it = Treasure.item(x); if (it) rolls.push(it.name); });
      return { missing: ids.filter(k => !I[k]), rated: ids.filter(k => I[k] && I[k].rarity), devlin: I['devlins-staff-of-striking'] && [I['devlins-staff-of-striking'].bonus, I['devlins-staff-of-striking'].charges, I['devlins-staff-of-striking'].weapon.base], bob: I.bob && I.bob.bonus,
        rolled: rolls.filter(n => ids.some(k => I[k] && I[k].name === n)), runon: Object.values(I).filter(x => names.includes(x.pack) && / ft (?!Speed)[A-Z][a-z]/.test(x.text || '')).map(x => x.name) };
    }, names);
    ok(!r.missing.length && !r.rated.length && r.bob === 1, "Tomb of Annihilation: the 11 unrated items are in, with no rarity; Bob is +1", r);
    ok(JSON.stringify(r.devlin) === '[3,10,"Quarterstaff"]', "Devlin's Staff of Striking: +3 Quarterstaff, 10 charges", r.devlin);
    ok(!r.rolled.length, 'treasure rolls never hand out the unrated items', r.rolled.slice(0, 5));
    ok(!r.runon.length, 'no pack item text runs two sentences together after "ft"', r.runon.slice(0, 5));
  }

  // ---------- 4. monsters in the browser, the Data check ----------
  const mon = await ev(names => {
    const E = SRDEngine, bad = [];
    const list = Object.entries(E.MONSTERS).filter(([, m]) => names.includes(m.pack));
    list.forEach(([slug]) => {
      const g = E.createGame({ seed: 'c14' + slug });
      g.dispatch({ type: 'addCharacter', character: { name: 'Tara', level: 5, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 16, hp: 44, maxHp: 44, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] } });
      const sp = g.dispatch({ type: 'spawn', monster: slug }); if (!sp.ok) return bad.push(slug + ': ' + sp.error);
      const e = E.monsterToEnemy(slug); if (!(e && e.hp > 0)) bad.push(slug + ': no enemy shape');
    });
    return { count: list.length, bad };
  }, names);
  ok(!mon.bad.length, `in the browser every pack monster (${mon.count}) spawns and converts to the sheet's enemy shape`, mon.bad.slice(0, 10));

  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  const rows = await ev(nm => new Promise(res => { showTab('check'); setTimeout(() => res([...document.querySelectorAll('tr')].map(t => t.innerText.replace(/\s+/g, ' ')).filter(t => nm.some(x => t.includes(x)))), 300); }), names);
  ok(!rows.length, 'the Data check lists no error or warning for these packs', rows.slice(0, 10));

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `FAILED ${fails}/${n}` : `ALL PASS (${n})`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
