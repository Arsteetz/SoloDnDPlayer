// Underwater combat, improvised weapons, squeezing (js/situations.js, engine/features.js, js/terrain.js). Run: node tests/situations.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.held = e => { const c = (e.conditions || {}).grappled; return c ? `${c.source}:${c.dc}` : ''; };
    TT.click = id => { const t = setInterval(() => { const b = $(id); if ($('modalOverlay').style.display === 'flex' && b) { clearInterval(t); b.click(); } }, 5); return t; };
  });
  await ev(() => {
    TT.give = (name, att) => { $('newItemName').value = name; $('newItemQty').value = '1'; addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    TT.drop = name => { S.inventory.filter(i => i.name === name).forEach(i => removeItem(i.id)); };
    TT.row = (name, dice, type, range) => { const w = { id: newId(), name, ability: range === 'ranged' ? 'dex' : 'str', dmgDice: dice, dmgType: type, isProf: true, range: range || 'melee' }; S.weapons.push(w); return w; };
    TT.atk = (w, foe) => { TT.fresh(); S.targetId = foe.id; const m = TT.mark(); rollAttack(w.id); return TT.log(m); };
    TT.idx = (e, re) => (e.attacks || []).findIndex(a => re.test(a.name));
  });

  // ---------- improvised weapons ----------
  let r = await ev(() => { switchMember(TT.bram, true); const F = SRDEngine.features, p = FX.profile(); const wi = F.weaponInfo('Improvised Weapon (chair)'); const wp = F.weaponProfile(p, { name: 'Improvised Weapon (chair)', ability: 'str', dmgDice: '1d4', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }); const sw = F.weaponProfile(p, { name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }); return { cat: wi.cat, toHit: wp.toHit, sw: sw.toHit, pb: p.pb, dice: wp.dmgDice, why: wp.why.join(), mastery: wp.mastery, imp: wp.improvised }; });
  ok(r.cat === 'improvised' && r.toHit === r.sw - r.pb && r.dice === '1d4' && /no Proficiency Bonus/.test(r.why) && r.imp && !r.mastery, 'an improvised weapon: 1d4, no Proficiency Bonus, no mastery', r);
  r = await ev(() => { S.trackers.push({ id: newId(), name: 'Feat: Tavern Brawler', max: 0, used: 0 }); FX.invalidate(); const p = FX.profile(), F = SRDEngine.features; const wp = F.weaponProfile(p, { name: 'Improvised Weapon (chair)', ability: 'str', dmgDice: '1d4', dmgType: 'Bludgeoning', range: 'melee' }); const sw = F.weaponProfile(p, { name: 'Longsword', ability: 'str', dmgDice: '1d8', range: 'melee' }); S.trackers = S.trackers.filter(t => t.name !== 'Feat: Tavern Brawler'); FX.invalidate(); return { a: wp.toHit, b: sw.toHit, why: wp.why.join() }; });
  ok(r.a === r.b && /Tavern Brawler/.test(r.why), 'Tavern Brawler: proficient with improvised weapons', r);
  r = await ev(() => { const F = SRDEngine.features, p = FX.profile(); const t = F.weaponProfile(p, { name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'ranged' }); const d = F.weaponProfile(p, { name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'ranged' }); const sw = F.weaponProfile(p, { name: 'Longsword', ability: 'str', dmgDice: '1d8', range: 'melee' });
    return { dice: t.dmgDice, noPb: t.toHit === sw.toHit - p.pb, reach: Range.weaponReach({ name: 'Longsword', range: 'ranged' }), dagger: Range.weaponReach({ name: 'Dagger', range: 'ranged' }), dPb: !d.improvised, imp: Range.weaponReach({ name: 'Improvised Weapon (mug)', range: 'melee' }), bow: Range.weaponReach({ name: 'Mystery Bow', range: 'ranged' }) }; });
  ok(r.dice === '1d4' && r.noPb && r.reach.normal === 20 && r.reach.long === 60, 'a Longsword thrown is an improvised weapon: 1d4, 20/60, no Proficiency Bonus', r);
  ok(r.dPb && r.dagger.normal === 20 && r.imp.thrown && r.imp.normal === 20 && r.imp.long === 60 && r.bow.normal === 80, 'a Dagger still throws as itself; an improvised weapon is thrown 20/60; unknown ranged rows keep 80/320', r);
  r = await ev(async () => { const n0 = S.weapons.length; Situations.improvised(); await settled(); $('impObj').value = 'frying (pan)'; $('impType').value = 'Bludgeoning'; $('impAdd').click(); await settled(); const w = S.weapons[S.weapons.length - 1]; return { n: S.weapons.length - n0, name: w.name, dice: w.dmgDice, btn: !!document.querySelector('button[onclick="Situations.improvised()"]') }; });
  ok(r.n === 1 && r.name === 'Improvised Weapon (frying pan)' && r.dice === '1d4' && r.btn, '"+ Improvised Weapon" adds a row', r);
  r = await ev(() => { const [e] = TT.fight(['Goblin Warrior'], 5); const ex = FX.extraActions().some(x => x.id === 'fx:Improvised weapon'); const w = S.weapons.find(x => /frying pan/.test(x.name)); TT.rig(0.9); const l = TT.atk(w, e); TT.rig(null); endCombat(); const ex2 = FX.extraActions().some(x => x.id === 'fx:Improvised weapon'); S.weapons = S.weapons.filter(x => x !== w); return { ex, ex2, l }; });
  ok(r.ex && !r.ex2 && /improvised weapon: no Proficiency Bonus/.test(r.l) && /1d4/.test(r.l), 'in a fight: the 🪑 button, and the attack says why there is no Proficiency Bonus', r);

  // ---------- underwater ----------
  r = await ev(async () => { const [e] = TT.fight(['Goblin Warrior'], 5); Situations.setUnderwater(true); await settled(); const box = document.querySelector('.bt-underwater input'); const out = { on: Situations.underwater(), box: !!(box && box.checked) }; endCombat(); return out; });
  ok(r.on && r.box, 'the 🌊 Underwater switch in the Battle view', r);
  r = await ev(() => { $('charSpeed').value = '30ft'; const sw = TT.row('Longsword', '1d8', 'Slashing'), sp = TT.row('Spear', '1d6', 'Piercing'); const [e] = TT.fight(['Goblin Warrior'], 5); const a = TT.atk(sw, e), b = TT.atk(sp, e); $('charSpeed').value = '30ft, swim 30'; const c = TT.atk(sw, e); $('charSpeed').value = '30ft'; endCombat(); S.weapons = S.weapons.filter(x => x !== sw && x !== sp); return { a, b, c }; });
  ok(/underwater \(no Swim Speed, not a Piercing weapon\)/.test(r.a), 'a Longsword without a Swim Speed: Disadvantage', r.a);
  ok(!/underwater/.test(r.b) && !/underwater/.test(r.c), 'a Spear (Piercing), or a Swim Speed: no Disadvantage', [r.b, r.c]);
  r = await ev(() => { const a = Situations.swims(TT.bram); TT.give('Ring of Water Walking'); const b = Situations.swims(TT.bram); TT.drop('Ring of Water Walking'); TT.give('Ring of Swimming'); const c = Situations.swims(TT.bram); TT.drop('Ring of Swimming'); return { a, b, c }; });
  ok(!r.a && !r.b && r.c, 'a Ring of Swimming gives a Swim Speed; a Ring of Water Walking does not', r);
  r = await ev(() => { const bow = TT.row('Shortbow', '1d6', 'Piercing', 'ranged'); const [e] = TT.fight(['Goblin Warrior'], 30); const a = TT.atk(bow, e); e.dist = 100; TT.rig(0.99); const b = TT.atk(bow, e); TT.rig(null); endCombat(); S.weapons = S.weapons.filter(x => x !== bow); return { a, b }; });
  ok(/underwater \(ranged weapon\)/.test(r.a), 'a ranged weapon underwater: Disadvantage', r.a);
  ok(/automatically misses/.test(r.b) && /MISS/.test(r.b) && !/HIT \(/.test(r.b), 'beyond its normal range it misses, even on a 20', r.b);
  r = await ev(() => { const [e] = TT.fight(['Goblin Warrior'], 5); const i = TT.idx(e, /scimitar/i); let m = TT.mark(); enemyAttack(e.id, i, TT.bram); const a = TT.log(m); e.dist = 100; const j = TT.idx(e, /shortbow/i); m = TT.mark(); TT.rig(0.99); enemyAttack(e.id, j, TT.bram); TT.rig(null); const b = TT.log(m); endCombat(); return { a, b }; });
  ok(/underwater \(Goblin Warrior has no Swim Speed; slashing, not piercing\)/.test(r.a), "a monster's melee attack without a Swim Speed: Disadvantage", r.a);
  ok(/automatically misses/.test(r.b) && !/HIT/.test(r.b), "a monster's ranged attack beyond normal range misses", r.b);
  r = await ev(() => { const M = Object.values(SRDEngine.MONSTERS).find(m => m.speed && m.speed.swim && (m.attacks || m.actions || []).some(a => a.kind === 'melee' && a.damage && a.damage[0] && !/piercing/i.test(a.damage[0].type))); if (!M) return { none: true }; const [e] = TT.fight([M.name], 5); const i = (e.attacks || []).findIndex(a => a.kind === 'melee' && a.damage && a.damage[0] && !/piercing/i.test(a.damage[0].type)); const m = TT.mark(); enemyAttack(e.id, Math.max(0, i), TT.bram); const l = TT.log(m); endCombat(); return { name: M.name, l }; });
  ok(r.none || !/underwater/.test(r.l), 'a monster with a Swim Speed fights normally', r.name);
  r = await ev(() => { const a = FX.incoming([{ amount: 10, type: 'fire' }], {}); const b = FX.incoming([{ amount: 10, type: 'cold' }], {}); return { a: a.total, b: b.total, n: a.notes.join() }; });
  ok(r.a === 5 && r.b === 10 && /fire/i.test(r.n), 'underwater you have Resistance to Fire damage', r);
  r = await ev(() => { const X = Situations; return [X.foeDamage({}, 10, { fire: 10 }), X.foeDamage({}, 10, { fire: 6, slashing: 4 }), X.foeDamage({}, 7, { cold: 7 })]; });
  ok(r[0].amount === 5 && r[1].amount === 7 && r[2].amount === 7 && !r[2].note, "a foe's Fire damage is halved (its share of a mixed hit)", r);
  r = await ev(() => { switchMember(TT.cora, true); $('spellAbility').value = 'wis'; S.spells = S.spells || []; const id = newId(); S.spells.push({ id, name: 'Fire Bolt', level: 'C', prepared: true }); const [e] = TT.fight(['Ogre'], 30, TT.cora); e.hp = e.maxHp = 200; TT.rig(0.7); const m = TT.mark(); castSpell(id, { targets: [e.id] }); TT.rig(null); const l = TT.log(m), hp = e.hp; endCombat(); S.spells = S.spells.filter(s => s.id !== id); switchMember(TT.bram, true); return { l, hp }; });
  ok(/Resistance to Fire \(16 becomes 8\)/.test(r.l) && r.hp === 192, 'a Fire Bolt underwater: the foe takes half', r);
  r = await ev(async () => { saveNow(); switchMember(TT.cora, true); switchMember(TT.bram, true); const kept = Situations.underwater(); Situations.setUnderwater(false); return { kept, off: !Situations.underwater(), inc: FX.incoming([{ amount: 10, type: 'fire' }], {}).total }; });
  ok(r.kept && r.off && r.inc === 10, 'kept with the party; switched off, fire is full again', r);

  // ---------- squeezing ----------
  r = await ev(async () => {
    const [e] = TT.fight(['Ogre'], 30); if (!BattleMap.on()) BattleMap.toggle(); await settled();
    Terrain.clear(); const st = BattleMap.state(); const k = 'e:' + e.id;
    for (let y = 0; y < st.rows; y++) if (y !== 5) Terrain.set(10, y, 'wall');           // a wall with a one-square gap
    st.tokens[k] = { x: 7, y: 4 }; st.tokens[String(TT.bram)] = { x: 1, y: 15 }; st.tokens[String(TT.cora)] = { x: 2, y: 15 }; BattleMap.update();
    const s1 = Terrain.search(e).ft(12, 4);
    Terrain.set(10, 5, 'wall'); const s2 = Terrain.search(e).ft(12, 4);
    Terrain.set(10, 5, ''); Terrain.set(10, 4, ''); const s3 = Terrain.search(e).ft(12, 4);
    Terrain.set(10, 4, 'wall');
    const solidStrict = Terrain.solid(9, 4, 2), solidSq = Terrain.solid(9, 4, 2, true), medium = Terrain.solid(10, 4, 1, true);
    const bs = Terrain.search(TT.bram); const pc = bs.ft(11, 5);
    Terrain.clear(); endCombat(); BattleMap.toggle(); return { s1, s2: s2 === Infinity ? 'none' : s2, s3, solidStrict, solidSq, medium, pc };
  });
  ok(typeof r.s1 === 'number' && r.s2 === 'none', 'a Large Ogre squeezes through a one-square gap in a wall (and not through no gap)', r);
  ok(r.s1 > r.s3, 'squeezing costs extra movement (Difficult Terrain)', r);
  ok(r.solidStrict && !r.solidSq && r.medium, 'it may stop squeezed; a Medium creature still can\'t stand in a wall', r);
  ok(r.pc !== Infinity, 'a Medium character walks through the gap as before', r.pc);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
