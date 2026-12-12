// The 52 Player's Handbook spells that are not in the SRD (modules/private/phb/pack.js): gap analysis must-have 7.
//   node tests/phb-spells.test.js [path to SoloPlay]
//   1. the pack adds them without a problem: 391 spells in all, every always-prepared subclass spell is found
//   2. their data is well formed and they show in the class lists
//   3. casting: Toll the Dead's bigger die, a smite's damage whatever the save, Steel Wind Strike's five attacks, a half-damage area, healing
// Skipped (and passes) when the private pack is not installed.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const has = await ev(() => !!(SRDEngine.content && SRDEngine.content.packs().some(x => x.id === 'phb-2024')));
  if (!has) { console.log("SKIP: the private Player's Handbook pack is not installed"); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

  // ---------- 1. the pack ----------
  let r = await ev(() => {
    const E = SRDEngine, all = Object.values(E.SPELLS), pack = all.filter(s => s.pack);
    const miss = []; const scan = o => { if (!o || typeof o !== 'object') return; if (o.spells && !Array.isArray(o.spells) && typeof o.spells === 'object') Object.values(o.spells).forEach(ns => Array.isArray(ns) && ns.forEach(x => { if (typeof x === 'string' && !E.findSpell(x)) miss.push(x); })); Object.keys(o).forEach(k => { if (k !== 'spells' && typeof o[k] === 'object') scan(o[k]); }); };
    ['features', 'ALWAYS_PREPARED', 'extensions'].forEach(k => { try { scan(E[k]); } catch (x) {} });
    const pk = E.content.packs().find(x => x.id === 'phb-2024');
    const byLevel = {}; pack.forEach(s => { byLevel[s.level] = (byLevel[s.level] || 0) + 1; });
    const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'], CLS = ['Bard', 'Cleric', 'Druid', 'Paladin', 'Ranger', 'Sorcerer', 'Warlock', 'Wizard'];
    const bad = pack.filter(s => !SCHOOLS.includes(s.school) || !s.classes.length || !s.classes.every(c => CLS.includes(c)) || !s.range || !s.components || !s.duration || !s.castTimeText || !s.text || s.text.length < 40
      || (s.concentration !== /^up to /.test(s.duration)) || (s.damage || []).some(d => !/^\d+d\d+$/.test(d.dice) || !d.type) || (s.upcast && !/^\d+d\d+$/.test(s.upcast.dice)) || (s.saveHalf && !s.save) || (s.saveRider && !(s.save && s.damage && s.condition))
      || (s.cantripScale && s.level !== 0) || (s.level === 0 && s.damage && !s.cantripScale) || (s.area && /^self/i.test(s.range) && s.castTime !== 'bonus' && !/\d+-foot (cone|emanation)/i.test(s.text))).map(s => s.name);
    return { total: all.length, pack: pack.length, problems: pk.problems, count: pk.counts.spells, miss: [...new Set(miss)], byLevel, bad,
      srd: E.findSpell('Fireball') && !E.findSpell('Fireball').pack, hadar: E.spellsFor('Warlock', 3).some(s => s.name === 'Hunger of Hadar'), notYet: E.spellsFor('Warlock', 2).some(s => s.name === 'Hunger of Hadar'),
      ranger: E.spellsFor('Ranger', 5).filter(s => s.pack).map(s => s.name).sort().join(', '), alias: (E.findSpell("Evard's Black Tentacles") || {}).name };
  });
  ok(r.total === 391 && r.pack === 52 && r.count === 52 && r.problems === 0, 'the pack adds 52 spells without a problem: 391 in all', [r.total, r.pack, r.problems]);
  ok(JSON.stringify(r.byLevel) === JSON.stringify({ 0: 7, 1: 7, 2: 6, 3: 10, 4: 7, 5: 10, 6: 3, 7: 1, 8: 1 }), 'by level: 7 cantrips, 7, 6, 10, 7, 10, 3, 1, 1', r.byLevel);
  ok(!r.miss.length, 'every always-prepared subclass spell is now in the list', r.miss);
  ok(!r.bad.length, 'every new spell has a school, classes, range, components, duration, text and consistent dice', r.bad);
  ok(r.srd && r.hadar && !r.notYet && r.alias === 'Black Tentacles', 'SRD spells are untouched; the new ones show in the class lists at their level', r);
  ok(r.ranger === 'Beast Sense, Conjure Barrage, Conjure Volley, Cordon of Arrows, Elemental Weapon, Grasping Vine, Hail of Thorns, Lightning Arrow, Steel Wind Strike, Summon Beast, Summon Elemental, Summon Fey, Swift Quiver', 'the Ranger gets its 13', r.ranger);

  // ---------- 3. casting ----------
  r = await ev(async () => {
    const wait = ms => new Promise(res => setTimeout(res, ms));
    const E = SRDEngine, out = {};
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData({ version: 3, name: 'Vex', level: '5', appliedLevel: 5, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '20', maxHp: '40', ac: '12', speed: '30', hitDice: 'd6', autoHP: false, stats: { str: 10, dex: 14, con: 14, int: 16, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] });
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    S.spells = []; let id = 9000; const ids = {};
    ['Toll the Dead', 'Thunderous Smite', 'Steel Wind Strike', 'Arms of Hadar', 'Aura of Vitality', 'Wrathful Smite'].forEach(nm => { const d = E.findSpell(nm); S.spells.push({ id: ++id, name: nm, level: d.level ? String(d.level) : 'C', prepared: true }); ids[nm] = id; });
    for (let l = 1; l <= 5; l++) { S.spellSlots[l].max = 9; S.spellSlots[l].used = 0; }
    const rnd0 = Math.random, rig = v => { Math.random = v === null ? rnd0 : () => v; };
    const foe = (name) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); return S.enemies[S.enemies.length - 1]; };
    const es = [foe('Ogre'), foe('Ogre'), foe('Ogre')]; es.forEach(e => { e.hp = e.maxHp = 500; });
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 5; });
    for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); }
    const log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    const cast = (nm, targets) => { const tn = Battle.turn(); tn.action = false; tn.bonus = false; tn.slotSpell = false; const m0 = $('log').children.length, hp = targets.map(i => (S.enemies.find(e => e.id === i) || {}).hp); castSpell(ids[nm], { targets });
      return { l: log(m0), took: targets.map((i, k) => hp[k] - (S.enemies.find(e => e.id === i) || {}).hp) }; };
    rig(0.001);                                             // every die rolls a 1: the ogres fail their saves
    out.tollFull = cast('Toll the Dead', [es[0].id]); out.tollHurt = cast('Toll the Dead', [es[0].id]);
    out.prev = Spells.preview(S.spells.find(x => x.name === 'Toll the Dead'), es[0].id).dmg + ' / ' + Spells.preview(S.spells.find(x => x.name === 'Toll the Dead'), es[1].id).dmg;
    out.smiteFail = cast('Thunderous Smite', [es[1].id]); out.prone = Object.keys(es[1].conditions || {}).join();
    out.wrath = cast('Wrathful Smite', [es[2].id]); out.fright = Object.keys(es[2].conditions || {}).join(); out.again = !!es[2].spellSave && es[2].spellSave.mode;
    rig(0.999);                                             // every die rolls its highest: they save, the hero hits
    es[1].conditions = {}; out.smiteSaved = cast('Thunderous Smite', [es[1].id]); out.notProne = Object.keys(es[1].conditions || {}).join();
    out.arms = cast('Arms of Hadar', es.map(e => e.id));
    out.steel3 = cast('Steel Wind Strike', es.map(e => e.id)); out.steel1 = cast('Steel Wind Strike', [es[0].id]);
    out.max = Spells.maxTargets(Spells.info(S.spells.find(x => x.name === 'Steel Wind Strike')), 9);
    $('charHP').value = 20; const m0 = $('log').children.length; { const tn = Battle.turn(); tn.action = false; tn.slotSpell = false; } castSpell(ids['Aura of Vitality'], { targets: [P.activeId] }); out.aura = log(m0); out.hp = parseInt($('charHP').value); out.conc = S.concentration && S.concentration.spell;
    rig(null); endCombat(); S.enemies = [];
    return out;
  });
  ok(/2d8\[1,1\] Necrotic = 2/.test(r.tollFull.l) && r.tollFull.took[0] === 2 && /2d12\[1,1\] Necrotic/.test(r.tollHurt.l), 'Toll the Dead: d8s against a target at full Hit Points, d12s once it is hurt (two dice at level 5)', [r.tollFull.l, r.tollHurt.l]);
  ok(r.prev === '2d12 Necrotic / 2d8 Necrotic', 'the preview shows the right die for each target', r.prev);
  ok(/dealt whatever the save/.test(r.smiteFail.l) && r.smiteFail.took[0] === 2 && r.prone === 'prone', 'Thunderous Smite: on a failed save the damage and Prone', [r.smiteFail.l, r.prone]);
  ok(/success/.test(r.smiteSaved.l) && r.smiteSaved.took[0] === 12 && r.notProne === '', 'Thunderous Smite: on a successful save still the full damage, not Prone', [r.smiteSaved.l, r.notProne]);
  ok(r.wrath.took[0] === 1 && r.fright === 'frightened' && r.again === 'repeat', 'Wrathful Smite: Frightened, with a new save at the end of each of its turns', [r.wrath.l, r.fright, r.again]);
  ok(r.arms.took.join() === '6,6,6' && /half on a success/.test(r.arms.l), 'Arms of Hadar: every creature in the area saves, half damage on a success (6 of 12)', r.arms);
  ok((r.steel3.l.match(/Strike \d → /g) || []).length === 3 && r.steel3.took.join() === '120,120,120' && (r.steel1.l.match(/Spell attack → /g) || []).length === 1 && r.steel1.took[0] === 120 && r.max === 5, 'Steel Wind Strike: one attack against each chosen creature, up to five, whatever the slot (critical hits: 12d10)', [r.steel3.took, r.steel1.l, r.max]);
  ok(/regains \*?\*?12/.test(r.aura.replace(/\*/g, '')) && r.hp === 32 && r.conc === 'Aura of Vitality', 'Aura of Vitality heals 2d6 when cast and is concentrated on', [r.aura, r.hp, r.conc]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
