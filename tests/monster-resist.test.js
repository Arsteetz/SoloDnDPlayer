// Monsters' damage Resistances, Immunities and Vulnerabilities (js/situations.js Situations.foeDamage, js/combat.js damageEnemyTyped).
//   node tests/monster-resist.test.js [path to SoloPlay]
//   1. Immunity: 0; Resistance: half, rounded down; Vulnerability: double; each type of a mixed hit on its own
//   2. a half-damage save is halved first, then each type's share meets the foe's lists
//   3. "from nonmagical attacks": a plain weapon is resisted, a magic weapon, a spell or a silvered weapon is not
//   4. underwater Fire Resistance counts once with the foe's own (no double halving), and still works on a plain foe
//   5. a weapon hit on the sheet, an Auto companion's cantrip (js/party.js), a feature's damage
//   6. monsters without lists, and old saved foes without a stat block, are unchanged; a Potion of Invulnerability is not doubled
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'cha', weapons: [], trackers: [] }, extra || {});
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(TT.hero('Sera', 'Sorcerer', 5));
    const t = TT.answer(); await Promise.race([syncFeatures(), new Promise(r => setTimeout(r, 8000))]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    S.weapons = []; S.effects = []; FX.invalidate(); showTab('play');
    // foes by stat block name, 500 HP each, 5 ft away
    TT.fight = names => { if (S.combat.active) endCombat(); S.enemies = []; names.forEach(nm => { $('newEnemyName').value = nm; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); }); setAutoMonsters(false);
      S.enemies.forEach(e => { e.hp = e.maxHp = 500; e.dist = 5; e.ac = 15; e.fearless = true; }); startCombat(); clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); S.targetId = S.enemies[0].id; return S.enemies.slice(); };
    TT.fresh = () => { const t = Battle.turn(); t.attacks = 0; t.action = false; t.bonus = false; t.move = 0; if (S.fx) S.fx.turn = {}; S.enemies.forEach(e => { e.hp = 500; e.dist = 5; }); };
    TT.tail = k => [...$('log').children].slice(-k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ');
    // dice in order (20 = the die's highest face); dice past the end of the list roll their highest
    TT.rig = (seq, fn) => { const rnd = Math.random; let k = 0; Math.random = () => (k < seq.length ? (seq[k++] - 0.5) / 20 : (k++, 0.999)); try { return fn(); } finally { Math.random = rnd; if (FX.flushAfter) FX.flushAfter(); } };
    TT.row = (name, dice, type) => { const w = { id: newId(), name, ability: 'str', dmgDice: dice, dmgType: type, isProf: true, range: 'melee' }; S.weapons.push(w); return w; };
    TT.hit = (w, e) => { TT.fresh(); S.targetId = e.id; const b = $('log').children.length; TT.rig([18, 3], () => rollAttack(w.id)); return { took: 500 - e.hp, log: TT.tail(Math.max(1, $('log').children.length - b)) }; };
  });
  const FD = (e, n, t, o) => ev((e, n, t, o) => Situations.foeDamage(e, n, t, o), e, n, t, o);

  // ---------- 1. the stat blocks ----------
  let r = await ev(() => { const M = s => SRDEngine.lookupMonster(s); const fe = M('fire-elemental'); const vul = Object.keys(SRDEngine.MONSTERS).find(k => [].concat(SRDEngine.MONSTERS[k].vuln || []).includes('bludgeoning'));
    return { fe: { resist: fe.resist, immune: fe.immune }, vul, n: Object.values(SRDEngine.MONSTERS).filter(m => (m.resist || m.immune || m.vuln)).length }; });
  ok(r.fe.immune.includes('fire') && r.fe.resist.includes('slashing') && r.vul && r.n > 50, 'stat blocks carry resist / immune / vuln lists', r);
  const VUL = r.vul;
  r = await ev(VUL => { const [fe, v, g] = TT.fight(['Fire Elemental', SRDEngine.lookupMonster(VUL).name, 'Goblin Warrior']); endCombat(); const X = Situations;
    return { imm: X.foeDamage(fe, 6, { fire: 6 }), res: X.foeDamage(fe, 9, { slashing: 9 }), vul: X.foeDamage(v, 5, 'bludgeoning'), mix: X.foeDamage(fe, 12, { slashing: 5, fire: 3, cold: 4 }), plain: X.foeDamage(g, 10, { slashing: 10 }), str: X.foeDamage(fe, 7, 'Fire') }; }, VUL);
  ok(r.imm.amount === 0 && /Fire Elemental is immune to Fire \(6 becomes 0\)/.test(r.imm.note), 'Immunity: 0, and the log says so', r.imm);
  ok(r.res.amount === 4 && /resists Slashing \(9 becomes 4\)/.test(r.res.note), 'Resistance: half, rounded down', r.res);
  ok(r.vul.amount === 10 && /is vulnerable to Bludgeoning \(5 becomes 10\)/.test(r.vul.note), 'Vulnerability: double', r.vul);
  ok(r.mix.amount === 2 + 0 + 4 && /immune to Fire/.test(r.mix.note) && /resists Slashing \(5 becomes 2\)/.test(r.mix.note), 'a mixed hit: each type rounded on its own (5 slashing -> 2, 3 fire -> 0, 4 cold stays)', r.mix);
  ok(r.str.amount === 0, "one type as a string ('Fire') works", r.str);
  ok(r.plain.amount === 10 && !r.plain.note, 'a monster with no lists takes it all', r.plain);

  // ---------- 2. resistance, then vulnerability; a halved save ----------
  r = [await FD({ name: 'Odd', resist: ['fire'], vuln: ['fire'] }, 9, { fire: 9 }), await FD({ name: 'Cold one', resist: ['cold'] }, 7, { fire: 7, cold: 7 }), await FD({ name: 'Cold one', resist: ['cold'] }, 10, { fire: 20 })];
  ok(r[0].amount === 8 && /resists and is vulnerable to Fire \(9 becomes 8\)/.test(r[0].note), 'Resistance before Vulnerability: 9 -> 4 -> 8', r[0]);
  ok(r[1].amount === 4 + 1 || r[1].amount === 3 + 2, 'half on a save (14 -> 7): each type gets its share, then the cold share is halved', r[1]);
  ok(r[2].amount === 10, 'a halved roll of an unresisted type stays as dealt', r[2]);

  // ---------- 3. nonmagical attacks ----------
  const NM = { name: 'Old Golem', resist: ['bludgeoning, piercing, and slashing from nonmagical attacks'] }, SV = { name: 'Wererat', immune: ["bludgeoning, piercing, and slashing from nonmagical attacks that aren't silvered"] };
  r = [await FD(NM, 10, { slashing: 10 }), await FD(NM, 10, { slashing: 10 }, { magical: true }), await FD(NM, 10, { slashing: 10 }, { spell: true }), await FD(NM, 10, { fire: 10 }), await FD(SV, 10, { piercing: 10 }), await FD(SV, 10, { piercing: 10 }, { silvered: true }),
    await FD({ name: 'Blessed', vuln: ['piercing damage from weapons wielded by creatures under the effect of a bless spell'] }, 6, { piercing: 6 })];
  ok(r[0].amount === 5 && r[1].amount === 10 && r[2].amount === 10, '"from nonmagical attacks": a plain weapon is halved, a magic weapon or a spell is not', r.slice(0, 3).map(x => x.amount));
  ok(r[3].amount === 10, 'it is only about the types it names', r[3]);
  ok(r[4].amount === 0 && r[5].amount === 10, 'a silvered weapon gets past "that aren\'t silvered"', [r[4].amount, r[5].amount]);
  ok(r[6].amount === 6 && !r[6].note, 'a condition the app cannot check (a Bless spell) is not applied', r[6]);

  // ---------- 4. underwater ----------
  r = await ev(() => { Situations.setUnderwater(true); const X = Situations; const out = { plain: X.foeDamage({ name: 'Shark' }, 16, { fire: 16 }), res: X.foeDamage({ name: 'Salamander', resist: ['fire'] }, 16, { fire: 16 }), imm: X.foeDamage({ name: 'Imp', immune: ['fire'] }, 16, { fire: 16 }), vul: X.foeDamage({ name: 'Plant', vuln: ['fire'] }, 9, { fire: 9 }) }; Situations.setUnderwater(false); return out; });
  ok(r.plain.amount === 8 && /underwater: Resistance to Fire \(16 becomes 8\)/.test(r.plain.note), 'underwater: a plain foe resists Fire', r.plain);
  ok(r.res.amount === 8 && !/underwater/.test(r.res.note) && /resists Fire \(16 becomes 8\)/.test(r.res.note), 'underwater and a Fire-resistant foe: halved once, not twice', r.res);
  ok(r.imm.amount === 0 && r.vul.amount === 8, 'underwater: Immunity still 0; Vulnerability after the Resistance (9 -> 4 -> 8)', [r.imm, r.vul]);

  // ---------- 5. through the app ----------
  r = await ev(() => { const [fe, g] = TT.fight(['Fire Elemental', 'Goblin Warrior']); const sw = TT.row('Longsword', '1d8', 'Slashing'), plus = TT.row('Longsword +1', '1d8', 'Slashing');
    const a = TT.hit(sw, fe), b = TT.hit(sw, g); g.resist = ['bludgeoning, piercing, and slashing from nonmagical attacks']; const c = TT.hit(sw, g), d = TT.hit(plus, g); delete g.resist; endCombat(); S.weapons = []; return { a, b, c, d }; });
  const full = r.b.took;
  ok(full > 1 && r.a.took === Math.floor(full / 2) && new RegExp(`resists Slashing \\(${full} becomes ${Math.floor(full / 2)}\\): Fire Elemental takes ${Math.floor(full / 2)}`).test(r.a.log), 'a Longsword hit on a Fire Elemental: its Slashing is halved', r.a);
  ok(!/resists/.test(r.b.log), 'the same hit on a Goblin: all of it', r.b);
  ok(r.c.took === Math.floor(full / 2) && r.d.took === full + 1 && !/resists/.test(r.d.log), 'a "nonmagical" Resistance: the plain Longsword is halved, the Longsword +1 is not', [full, r.c.took, r.d.took]);
  r = await ev(() => { const [fe, g] = TT.fight(['Fire Elemental', 'Goblin Warrior']); const FB = { name: 'Fire Bolt', level: 'C', damage: '1d10 Fire' }; S.enemies.forEach(e => { e.dist = 30; });
    S.targetId = fe.id; fe.dist = 30; let b = $('log').children.length; TT.rig([18, 18], () => rollSpellAttackAndDamage(FB)); const a = { took: 500 - fe.hp, log: TT.tail($('log').children.length - b) };
    g.dist = 30; S.targetId = g.id; b = $('log').children.length; TT.rig([18, 18], () => rollSpellAttackAndDamage(FB)); const c = { took: 500 - g.hp, log: TT.tail($('log').children.length - b) }; endCombat(); return { a, c }; });
  ok(r.a.took === 0 && /immune to Fire \(20 becomes 0\)/.test(r.a.log), "an Auto companion's Fire Bolt does nothing to a Fire Elemental", r.a);
  ok(r.c.took === 20, '... and all of it to a Goblin', r.c);
  r = await ev(() => { const [fe] = TT.fight(['Fire Elemental']); const b = $('log').children.length; const m1 = damageEnemyTyped(fe, 10, 'fire', { magical: true }); const m2 = damageEnemyTyped(fe, 10, 'cold'); const hp = fe.hp; endCombat(); return { m1, m2, hp }; });
  ok(r.hp === 490 && /immune to Fire/.test(r.m1) && !/immune/.test(r.m2), 'damageEnemyTyped (feature damage, Armor of Agathys, a burning foe): typed, then damageEnemy', r);

  // ---------- 6. unchanged ----------
  r = [await FD({ name: 'Old save foe', hp: 10, maxHp: 10 }, 7, { fire: 7 }), await FD({ name: 'x' }, 7, null), await FD({ name: 'x', resist: ['fire'] }, 0, { fire: 7 })];
  ok(r[0].amount === 7 && !r[0].note && r[1].amount === 7 && r[2].amount === 0, 'a foe with no stat block (an old save), no types, or no damage: unchanged', r);
  r = await ev(() => { const e = { id: 'zz', name: 'Xolkin', hp: 50, maxHp: 50, resist: ['fire'], effects: [{ name: 'Potion of invulnerability', mods: { resist: ['all'] } }] }; S.enemies.push(e); const fd = Situations.foeDamage(e, 11, { fire: 11 }); const msg = damageEnemyTyped(e, 11, 'fire'); S.enemies = S.enemies.filter(x => x !== e); return { fd, msg, hp: e.hp }; });
  ok(r.fd.amount === 11 && r.hp === 45 && /Resistance, 11 becomes 5/.test(r.msg), 'a Resistance to all damage (Potion of Invulnerability) and a Fire Resistance count once', r);
  r = await ev(() => Situations.foeDamage({ name: 'Statue', conditions: { petrified: true } }, 9, { slashing: 9 }));
  ok(r.amount === 4 && /Petrified/.test(r.note), 'Petrified: Resistance to all damage', r);
  // speed: the typed path on a stat-block foe, 20000 times
  r = await ev(() => { const [fe] = TT.fight(['Fire Elemental']); endCombat(); const t0 = performance.now(); for (let i = 0; i < 20000; i++) Situations.foeDamage(fe, 12, { slashing: 5, fire: 3, cold: 4 }); return (performance.now() - t0) / 20000; });
  ok(r < 0.2, 'fast: under 0.2 ms per hit', `${(r * 1000).toFixed(1)} µs`);

  ok(errs.length === 0, 'no page errors', errs.slice(0, 5));
  console.log(`\n${n - fails}/${n} passed${fails ? `, ${fails} FAILED` : ''}`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
