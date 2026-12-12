// The DM's / GM's Secret Weapon magazine packs (private, 3rd party): Issue 30 (Dragon) and Issue 46 (Behir).
//   1. both packs load without a problem, with their counts; no player species from either issue
//   2. the spells are on the right class lists, and Explosion rolls Force and Thunder with Force upcasting
//   3. a level 14 Death Caller: Dirge Dancer rolls a WIS save at the spell DC for Frightened, Dance of Death's 4d10 Necrotic button
//   4. a level 17 Spiritfarer: Ghost Summoner and Final Rest once per Long Rest, One With The Void once per Short Rest
//   5. the creator builds a level 5 Spiritfarer Cleric with its domain spells always prepared
//   6. the feats and the Eidolon Stones: Aerial Acrobat's PB uses, the Shimmering Jet's Necrotic Resistance
//   0. the engine spawns the three monsters and plays their turns
//   7. the three monsters: Goldwyrm's Molten Metal is a damage aura,
//      its touch damage stays by hand (not every hit); Legendary and Magic Resistance are read
//   8. the Rules page's Data check lists nothing for the new content
// Skipped (and passes) when the private packs are not installed.
// Run: node tests/secret-weapon.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const IDS = ['3p-dmsw-issue30', '3p-gmsw-issue46'];
const fs = require('fs'), vm = require('vm');
// The engine on its own (as tests/pack-monsters.test.js does): spawn each monster and play three Auto turns against a hero.
function engineFights() {
  const pack = path.join(ROOT, 'modules', 'private', '3p-dmsw-issue30', 'pack.js'); if (!fs.existsSync(pack)) return null;
  vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'js', 'data.js'), 'utf8'), { filename: 'data.js' });
  ['rng.js', 'rules.js', 'monsters.js', 'spells.js', 'core.js', 'dev/fight.js', 'features.js', 'content.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), { filename: f }));
  vm.runInThisContext(fs.readFileSync(pack, 'utf8'), { filename: 'pack.js' });
  const E = globalThis.SRDEngine, bad = [], dealt = [];
  ['golden-golem', 'abyssphinx', 'goldwyrm'].forEach((slug, i) => {
    const g = E.createGame({ seed: 'sw' + i });
    g.dispatch({ type: 'addCharacter', character: { name: 'Tara', level: 9, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, ac: 18, hp: 300, maxHp: 300, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] } });
    const sp = g.dispatch({ type: 'spawn', monster: slug }); if (!sp.ok) return bad.push(slug + ': ' + sp.error);
    for (let k = 0; k < 3; k++) { const at = g.dispatch({ type: 'autoTurn', actor: sp.events[0].id }); if (!at.ok) bad.push(slug + ': ' + at.error); }
    dealt.push(300 - g.creatures().find(c => c.name === 'Tara').hp);
  });
  return { bad, dealt };
}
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
  if (!have) { console.log('SKIP: the private Secret Weapon packs are not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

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
        stats: { str: 10, dex: 14, con: 14, int: 10, wis: 16, cha: 16 }, saves: {}, spellAbility: 'cha', weapons: [], trackers: [] }, extra || {}));
      const t = TT.answer();
      const r = await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return r;
    };
    TT.profile = () => { const d = gatherCharData({ log: false }); d.feats = S.feats; d.choices = S.choices; d.fx = S.fx; d.armor = S.armor || ''; d.shield = !!S.shield; return SRDEngine.features.derive(d); };
    TT.max = n => (S.trackers.find(t => t.name === n) || {}).max;
  });

  // ---------- 0. the engine ----------
  const fr = engineFights();
  ok(fr && !fr.bad.length && fr.dealt.every(d => d > 0), 'the engine spawns the three monsters and plays three turns each, hurting the hero', fr);

  // ---------- 1. the packs ----------
  let r = await ev(ids => {
    const pk = ids.map(id => SRDEngine.content.packs().find(x => x.id === id)), subs = c => (CLASSES[c] || {}).subclasses || [];
    return { problems: pk.map(x => x.problems), all: SRDEngine.content.problems().filter(x => ids.includes(x.pack) || /Secret Weapon/.test(x.pack)).length, counts: pk.map(x => x.counts),
      dc: subs('Bard').includes('Death Caller'), sf: subs('Cleric').includes('Spiritfarer Domain'), species: ['Myod', 'Heartling'].filter(s => SPECIES[s] || SRDEngine.features.SPECIES[s]) };
  }, IDS);
  ok(r.problems.every(x => x === 0) && r.all === 0, 'both packs load without a problem', r);
  ok(JSON.stringify(r.counts) === JSON.stringify([{ subclasses: 1, feats: 3, spells: 4, items: 4, monsters: 3 }, { subclasses: 1, spells: 3, items: 4 }]), 'counts: #30 1/3/4/4/3, #46 1/3/4', r.counts);
  ok(r.dc && r.sf && !r.species.length, 'Death Caller (Bard) and Spiritfarer Domain (Cleric) are listed; no Myod or Heartling species', r);

  // ---------- 2. spells ----------
  r = await ev(() => {
    const has = (c, s) => SRDEngine.spellsFor(c).some(x => x.name === s), ex = SRDEngine.findSpell('Explosion'), ps = SRDEngine.findSpell('Poison Sting');
    return { bard: ['Sputter of Hope', 'Chaos Light', 'Vicious Strike', 'Explosion', 'Dragon Dance'].every(s => has('Bard', s)), cleric: ['Sputter of Hope', 'Giant Weapon', 'Chaos Light', 'Vicious Strike'].every(s => has('Cleric', s)),
      notCleric: ['Explosion', 'Poison Sting', 'Dragon Dance'].filter(s => has('Cleric', s)), ranger: has('Ranger', 'Poison Sting'), notBard: has('Bard', 'Giant Weapon'),
      ex: ex && [ex.level, ex.save, ex.saveHalf, ex.damage.map(d => d.dice + ' ' + d.type).join('+'), ex.upcast.dice], ps: ps && [ps.level, ps.attack, ps.cantripScale] };
  });
  ok(r.bard && r.cleric && !r.notCleric.length && r.ranger && !r.notBard, 'the new spells are on the book\'s class lists only', r);
  ok(JSON.stringify(r.ex) === '[3,"dex",true,"3d10 force+3d10 thunder","1d10"]' && JSON.stringify(r.ps) === '[0,"melee",true]', 'Explosion: DEX save, half, 3d10 Force + 3d10 Thunder, +1d10 per level; Poison Sting a scaling melee cantrip', r);

  // ---------- 3. Death Caller ----------
  r = await ev(async () => {
    const res = await TT.make('Bard', 'Death Caller', 14), F = SRDEngine.features, pr = TT.profile(), u = F.usable(pr);
    const dd = u.find(x => x.name === 'Dirge Dancer'), dance = u.find(x => x.name === 'Dance of Death');
    const sub = F.SUBCLASSES['Death Caller'].features;
    return { res, dd: dd && [dd.act, dd.use.save.abil, dd.use.save.dc, dd.use.conditions[0]], dance: dance && [dance.use.damage.dice, dance.use.damage.type],
      spells: sub.filter(f => f.spells).map(f => Object.values(f.spells).flat()).flat(), found: sub.filter(f => f.spells).map(f => Object.values(f.spells).flat()).flat().every(s => SRDEngine.findSpell(s)) };
  });
  ok(r.res === 'ok' && JSON.stringify(r.dd) === '["action","wis","spell","frightened"]', 'Dirge Dancer: an action, WIS save at the spell DC or Frightened', r);
  ok(JSON.stringify(r.dance) === '["4d10","necrotic"]' && r.spells.length === 6 && r.found, 'Dance of Death: 4d10 Necrotic button; Spirit Caller and Dance of Death spells all exist', r);

  // ---------- 4. Spiritfarer ----------
  r = await ev(async () => {
    const res = await TT.make('Cleric', 'Spiritfarer Domain', 17, { spellAbility: 'wis' });
    const sub = SRDEngine.features.SUBCLASSES['Spiritfarer Domain'].features;
    return { res, t: ['Ghost Summoner', 'One With The Void', 'Final Rest'].map(TT.max), rec: ['Ghost Summoner', 'One With The Void', 'Final Rest'].map(n => (S.trackers.find(t => t.name === n) || {}).recharge),
      found: sub.filter(f => f.spells).map(f => Object.values(f.spells).flat()).flat().filter(s => !SRDEngine.findSpell(s)) };
  });
  ok(r.res === 'ok' && JSON.stringify(r.t) === '[1,1,1]' && !r.found.length, 'Spiritfarer at 17: Ghost Summoner, One With The Void and Final Rest once each; every domain spell exists', r);

  // ---------- 5. the creator ----------
  r = await ev(async () => {
    Builder.open(); Builder.set('species', 'Human'); Builder.set('cls', 'Cleric'); Builder.set('level', 5); Builder.set('sub', 'Spiritfarer Domain');
    const t = TT.answer();
    const res = await Promise.race([Builder.finish(), new Promise(r2 => setTimeout(() => r2('timeout'), 15000))]);
    await new Promise(r2 => setTimeout(r2, 300));
    if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
    clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    return { res: res === 'timeout' ? 'timeout' : 'ok', cls: $('charClass').value, sub: $('charSubclass').value, always: S.spells.filter(x => x.always).map(x => x.name) };
  });
  const dom = ['Calm Emotions', 'Find Familiar', 'Hex', 'Summon Beast', 'Summon Undead', 'Speak with Dead'];
  ok(r.res === 'ok' && r.cls === 'Cleric' && r.sub === 'Spiritfarer Domain' && dom.every(s => r.always.includes(s)) && !r.always.includes('Banishment'),
    'the creator builds a level 5 Spiritfarer Cleric with its level 3 and 5 domain spells always prepared (not the level 7 ones)', r);

  // ---------- 6. feats and items ----------
  r = await ev(async () => {
    const F = SRDEngine.features, aa = F.FEATS['Aerial Acrobat'], gw = F.FEATS['Gish Warrior'], jet = SRDEngine.ITEMS['eidolon-stone-shimmering-jet'];
    return { aa: aa && [aa.cat, aa.level, aa.uses, aa.options.map(o => o.use.action).join()], gw: gw && JSON.stringify(gw.prereq), jet: jet && [jet.attune, jet.mods.resist.join(), jet.charges, jet.recharge],
      blade: (SRDEngine.ITEMS['wounding-blade'] || {}).bonus, pumice: !!SRDEngine.ITEMS.pumice };
  });
  ok(JSON.stringify(r.aa) === '["general",4,"pb","dodge,dash"]' && r.gw === '{"caster":true}', 'feats: Aerial Acrobat (General, level 4, PB uses, Dodge or Dash), Gish Warrior needs spellcasting', r);
  ok(JSON.stringify(r.jet) === '[true,"necrotic",1,"dawn"]' && r.blade === 1 && r.pumice, 'items: the Shimmering Jet resists Necrotic, once per dawn; Wounding Blade +1; Pumice', r);

  // ---------- 7. monsters ----------
  r = await ev(() => {
    const E = SRDEngine;
    const T = Monsters.traitsOf({ monster: 'goldwyrm' }), A = Monsters.traitsOf({ monster: 'abyssphinx' }), m = E.MONSTERS;
    return { aura: T && T.auras.map(a => [a.name, a.range, a.dice, a.type]), corrosive: !!(T && T.corrosive), magicRes: !!(T && T.magicRes && A && A.magicRes),
      xp: ['golden-golem', 'abyssphinx', 'goldwyrm'].map(s => m[s].xp), imm: m.goldwyrm.immune.join(), sphinxResist: (m.abyssphinx.resist || []).length };
  });
  ok(JSON.stringify(r.xp) === '[3900,7200,7200]', 'XP 3,900 / 7,200 / 7,200 worked out from the CRs', r.xp);
  ok(JSON.stringify(r.aura) === '[["Molten Metal",10,"1d10","fire"]]' && !r.corrosive && r.magicRes, 'Goldwyrm: Molten Metal is a 10-ft 1d10 Fire aura, the touch damage is not on every hit; Magic Resistance read', r);
  ok(r.imm === 'fire,poison' && r.sphinxResist === 0, '2024 conversion: no nonmagical-weapon Immunity or Resistance', r);

  // ---------- 8. the Data check ----------
  await p.goto(`file://${ROOT}/rules.html?packs=all`); await settled(p);
  r = await ev(() => new Promise(res => { showTab('check'); setTimeout(() => res([...document.querySelectorAll('tr')].map(t => t.innerText.replace(/\s+/g, ' '))
    .filter(t => /Death Caller|Spiritfarer|Secret Weapon|Golden Golem|Abyssphinx|Goldwyrm|Eidolon|Pumice|Gish|Magical Conduit|Aerial Acrobat|Explosion|Poison Sting|Dragon Dance|Sputter|Giant Weapon|Chaos Light|Vicious Strike/.test(t))), 300); }));
  ok(Array.isArray(r) && !r.length, 'the Data check lists no error or warning for the new content', r);

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
