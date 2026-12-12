// Sweep 2, batch 2 (sweep2-fixes/FINDINGS.md NEXT list): one check per fixed finding. Run: node tests/playtest-sweep2b.test.js
// Needs the book packs (phb): checks that need one are skipped when it is not there.
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, o = {}) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: o.sub || '', race: o.race || 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: o.stats || { str: 16, dex: 12, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: o.abil || '', weapons: (o.weapons || []).map((w, i) => TT.wp(w, i)), trackers: [] }, o.extra || {});
    TT.wp = (n, i = 0) => ({ id: 500 + i, name: n, ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    const list = [TT.hero('Bram', 'Fighter', 2, { sub: 'Champion', race: 'Dwarf', weapons: ['Greatsword'] }), TT.hero('Cora', 'Cleric', 5, { sub: 'Life Domain', abil: 'wis' }),
      TT.hero('Vex', 'Wizard', 5, { sub: 'Evoker', abil: 'int' }), TT.hero('Aldo', 'Paladin', 5, { sub: 'Oath of Devotion', abil: 'cha', weapons: ['Longsword'] })];
    let first = true;
    for (const h of list) { if (!first) addAlly(); applyCharData(h, first ? undefined : { keepShared: true }); await TT.sync(); first = false; }
    saveNow(); [TT.bram, TT.cora, TT.vex, TT.aldo] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { if (v === null) { Math.random = TT.rnd0; return; } if (Array.isArray(v)) { const q = v.slice(); Math.random = () => (q.length > 1 ? q.shift() : q[0]); } else Math.random = () => v; };
    TT.d = k => (k - 1) / 20 + 0.001;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; if (hp) e.hp = e.maxHp = hp; e.fearless = true; return e; };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: 0, dashes: 0, extraActions: 0, slotSpell: false }); if (S.fx) { S.fx.turn = {}; S.fx.reactionUsed = false; } };
    TT.heal = () => P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = $('charMaxHP').value; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); });
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); TT.heal();
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => (Array.isArray(f) ? TT.foe(...f) : TT.foe(f))); TT.rig(null);
      const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      TT.turnOf(id); P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.turnOf = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.spells = names => { let id = 9000; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'Cantrip', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 4 : 0; S.spellSlots[l].used = 0; } };
    TT.atk = (wname, e) => { const w = S.weapons.find(x => x.name === wname); Battle.arm('weapon', w.id); Battle.fire(e.id); };
    TT.cast = (name, ids) => { Battle.castUI(TT.ids[name]); (ids || []).forEach(id => { if (Battle.armed) Battle.pick(id); }); if (Battle.armed && Battle.armed.picked && Battle.armed.picked.length) Battle.castPicked(); };
    TT.res = nm => { const t = S.trackers.find(x => x.name === nm); return t ? t.max - t.used : null; };
  });

  let r = await ev(async () => {
    const [ogre, bandit] = TT.fight([['Ogre', 200], ['Bandit', 200]], 20, TT.vex);
    switchMember(TT.vex, true); TT.spells(['Eldritch Blast', 'Fire Bolt']);
    S.choices = Object.assign({}, S.choices, { 'Eldritch Invocations': ['Repelling Blast'] });
    const d0 = bandit.dist; TT.rig(0.95); const m = TT.mark(); castSpell(TT.ids['Eldritch Blast'], { targets: [bandit.id] }); TT.rig(null);
    const out = { d0, d1: bandit.dist, log: TT.log(m) };
    TT.fresh(); const f0 = bandit.dist; TT.rig(0.95); castSpell(TT.ids['Fire Bolt'], { targets: [bandit.id] }); TT.rig(null); out.fb = bandit.dist - f0;
    TT.fresh(); ogre.sizeNow = 'Huge'; const o0 = ogre.dist; TT.rig(0.95); castSpell(TT.ids['Eldritch Blast'], { targets: [ogre.id] }); TT.rig(null); out.huge = ogre.dist - o0;
    TT.fresh(); delete ogre.sizeNow; S.choices['Eldritch Invocations'] = []; const n0 = bandit.dist; TT.rig(0.95); castSpell(TT.ids['Eldritch Blast'], { targets: [bandit.id] }); TT.rig(null); out.none = bandit.dist - n0;
    return out;
  });
  ok(r.d1 - r.d0 === 20 && /pushed 10 ft/.test(r.log) && r.fb === 0 && r.huge === 0 && r.none === 0, 'CASTER2-2: Repelling Blast pushes 10 ft per Eldritch Blast hit (not Fire Bolt, not a Huge foe, not without the invocation)', r);

  r = await ev(async () => {
    switchMember(TT.cora, true);
    applyCharData(TT.hero('Cora', 'Cleric', 6, { sub: 'Light Domain', abil: 'wis' }), { keepShared: true }); await TT.sync();
    const tr = S.trackers.find(t => t.name === 'Warding Flare'); if (!tr) return { none: true };
    tr.used = 0; saveNow();
    const [ogre] = TT.fight([['Ogre', 200]], 5, TT.bram);
    const cm = P.members.find(m => m.id === TT.cora); cm.control = 'auto';
    const idx = ogre.attacks.findIndex(a => a.toHit !== undefined && !/multiattack/i.test(a.name));
    $('charTempHP').value = 0;
    const m = TT.mark(); Monsters && Monsters.resetTurn && Monsters.resetTurn(ogre); enemyAttack(ogre.id, idx, TT.bram); const log1 = TT.log(m);
    const temp = parseInt($('charTempHP').value) || 0;
    const used1 = (cm.data.trackers.find(t => t.name === 'Warding Flare') || {}).used;
    const m2 = TT.mark(); enemyAttack(ogre.id, idx, TT.bram); const log2 = TT.log(m2);      // Cora's Reaction is spent: no second flare
    cm.control = 'player'; TT.fresh(); delete cm.data.fx.reactionUsed; cm.data.fx.spend = { 'Reaction features': 'keep' };
    const m5 = TT.mark(); enemyAttack(ogre.id, idx, TT.bram); const keep = !/Warding Flare/.test(TT.log(m5));
    cm.data.fx.spend = {}; delete cm.data.fx.reactionUsed; const m6 = TT.mark(); enemyAttack(ogre.id, idx, TT.bram); const use = /Warding Flare/.test(TT.log(m6));
    // her own turn: the card's button spends nothing
    TT.turnOf(TT.cora); switchMember(TT.cora, true); TT.fresh(); const t3 = S.trackers.find(t => t.name === 'Warding Flare'); const u3 = t3.used;
    const m3 = TT.mark(); const res = FX.use('Warding Flare'); const log3 = TT.log(m3);
    return { keep, use, log1, log2, temp, used1, res, u3, u4: t3.used, log3, rx: !!(S.fx && S.fx.reactionUsed) };
  });
  ok(!r.none && /Warding Flare/.test(r.log1) && /Disadvantage: .*Warding Flare/.test(r.log1) && /gains \d+ Temporary HP/.test(r.log1) && r.used1 === 1 && !/Warding Flare/.test(r.log2) && r.keep && r.use, 'CASTER3-2: an Auto Light Cleric\'s Warding Flare gives a foe\'s attack roll Disadvantage (Improved: Temporary HP), once a round; a Player Cleric set to keep holds it back', r);
  ok(!r.none && r.res === false && r.u3 === r.u4 && /Nothing is spent/.test(r.log3), 'CASTER3-2: on the Cleric\'s own turn the Warding Flare button spends nothing', r);

  r = await ev(async () => {
    switchMember(TT.vex, true);
    applyCharData(TT.hero('Vex', 'Wizard', 6, { sub: 'Evoker', abil: 'int' }), { keepShared: true }); await TT.sync();
    const sculpt = FX.profile().list.some(x => x.name === 'Sculpt Spells');
    const [b] = TT.fight([['Bandit', 300]], 30, TT.vex); TT.spells(['Burning Hands', 'Fireball', 'Hold Person']);
    const hp = () => [TT.bram, TT.cora, TT.aldo].map(id => { const m = P.members.find(x => x.id === id); return parseInt(memberData(m).hp); });
    const h0 = hp(); TT.rig(0.6); const m = TT.mark(); castSpell(TT.ids['Burning Hands'], { targets: [b.id, TT.bram, TT.cora, TT.aldo] }); TT.rig(null);
    const log = TT.log(m), h1 = hp();
    return { sculpt, log, h0, h1, spared: (log.match(/spared by Sculpt Spells/g) || []).length, left: Spells.sculpt };
  });
  ok(r.sculpt && r.spared === 2 && r.h1[0] === r.h0[0] && r.h1[1] === r.h0[1] && r.h1[2] < r.h0[2] && r.left === null, 'CASTER3-3: Sculpt Spells spares 1 + spell level party members in an Evoker\'s Burning Hands (no save, no damage); the third one rolls', r);

  r = await ev(async () => {
    switchMember(TT.aldo, true);
    applyCharData(TT.hero('Aldo', 'Magus', 7, { sub: 'Arcane Order', abil: 'int' }), { keepShared: true }); await TT.sync();
    const t = S.trackers.find(x => x.name === 'Lesser Spell Surge'); if (!t) return { none: true, tr: S.trackers.map(x => x.name) };
    const [b] = TT.fight([['Bandit', 300]], 10, TT.aldo); TT.spells(['Provoke', 'Fireball', 'Burning Hands']);
    S.spellSlots[1].max = 4; S.spellSlots[2].max = 2; S.spellSlots[3].max = 0; const tr = () => S.trackers.find(x => x.name === 'Lesser Spell Surge'); tr().used = 0;
    const m = TT.mark(); const a = FX.use('Lesser Spell Surge'); const armLog = TT.log(m), used0 = tr().used;
    const m2 = TT.mark(); castSpell(TT.ids['Provoke'], { targets: [b.id] }); const castLog = TT.log(m2);
    const slots = [S.spellSlots[1].used, S.spellSlots[2].used], used1 = tr().used, armed = !!((S.fx.armed || {})['Lesser Spell Surge']);
    TT.fresh(); S.concentration = null;
    const m3 = TT.mark(); castSpell(TT.ids['Burning Hands'], { targets: [b.id] }); const next = TT.log(m3);
    return { a, armLog, used0, castLog, slots, used1, armed, next, slots2: [S.spellSlots[1].used, S.spellSlots[2].used] };
  });
  ok(!r.none && r.used0 === 0 && /ready/.test(r.armLog) && /Lesser Spell Surge: level 2, no slot spent/.test(r.castLog) && r.slots[0] === 0 && r.slots[1] === 0 && r.used1 === 1 && !r.armed && r.slots2[0] === 1, 'HALF2-3: Lesser Spell Surge arms the next Magus spell: Provoke is cast at the highest slot level (2) with no slot spent, the use goes with the cast; the next cast uses a slot', r);

  r = await ev(async () => {
    switchMember(TT.bram, true);
    applyCharData(TT.hero('Bram', 'Monk', 5, { sub: 'Warrior of the Open Hand', stats: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 10 } }), { keepShared: true }); await TT.sync();
    const [g] = TT.fight([['Bandit', 300]], 5, TT.bram);
    const has = () => (FX.extraActions() || []).find(x => x.id === 'fx:Martial Arts strike');
    const before = !!has(); const hp0 = g.hp; const m = TT.mark(); TT.rig(0.9); Battle.extra('fx:Martial Arts strike'); TT.rig(null);
    const log = TT.log(m), t = Battle.turn();
    const m2 = TT.mark(); Battle.extra('fx:Martial Arts strike'); const again = TT.log(m2);
    return { before, log, bonus: t.bonus, attacks: t.attacks, action: t.action, again, hit: g.hp < hp0 };
  });
  ok(r.before && /Martial Arts, a Bonus Action Unarmed Strike/.test(r.log) && r.hit && r.bonus && !r.attacks && !r.action && /Bonus Action/.test(r.again) && !/Unarmed Strike →/.test(r.again), 'FULLPLAY3-4: a Monk has a Martial Arts strike button: one Bonus Action Unarmed Strike, the Attack action stays free; a second press is refused', r);

  for (const gear of [{ armor: 'light', ac: '14' }, { shield: true, ac: '15' }]) {
    r = await ev(async gear => {
      switchMember(TT.bram, true);
      applyCharData(TT.hero('Bram', 'Monk', 5, { sub: 'Warrior of the Open Hand', stats: { str: 10, dex: 16, con: 14, int: 10, wis: 16, cha: 10 }, extra: gear }), { keepShared: true }); await TT.sync();
      if (gear.shield) S.shield = true;
      const [g] = TT.fight([['Bandit', 300]], 5, TT.bram);
      const btn = (FX.extraActions() || []).find(x => x.id === 'fx:Martial Arts strike');
      const hp0 = g.hp; const m = TT.mark(); TT.rig(0.9); Battle.extra('fx:Martial Arts strike'); TT.rig(null);
      const t = Battle.turn(), wp = SRDEngine.features.weaponProfile(FX.profile(), { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', isProf: true });
      return { why: btn && btn.why, log: TT.log(m), bonus: t.bonus, hit: g.hp < hp0, ab: wp.ability, die: wp.dmgDice };
    }, gear);
    ok(r.why && /not while (wearing light armor|holding a Shield)/.test(r.why) && /Martial Arts strike: not while/.test(r.log) && !r.bonus && !r.hit && r.ab === 'str' && r.die === '1', `NEW-MA-ARMOR: a Monk ${gear.shield ? 'holding a Shield' : 'in armor'} gets no Martial Arts: the strike button is greyed and refused (Bonus Action kept), Unarmed Strike uses STR and 1 damage`, r);
  }

  r = await ev(async () => {
    switchMember(TT.bram, true);
    applyCharData(TT.hero('Bram', 'Fighter', 5, { sub: 'Champion', stats: { str: 12, dex: 16, con: 14, int: 10, wis: 12, cha: 10 } }), { keepShared: true }); await TT.sync();
    S.weapons = [{ id: 811, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }];
    S.inventory = (S.inventory || []).filter(i => !/arrow|slaying/i.test(i.name)).concat([{ id: 812, name: 'Arrows', qty: 10 }, { id: 813, name: 'Arrows of Slaying (Dragons)', qty: 1 }]);
    const [dr, bd] = TT.fight([['Young Red Dragon', 400], ['Bandit', 300]], 30, TT.bram);
    const q = n => S.inventory.find(i => i.name === n).qty;
    S.targetId = bd.id; TT.rig(0.9); let m = TT.mark(); FX.attackWith(S.weapons[0], { target: bd }); TT.rig(null);
    const plain = { log: TT.log(m), arrows: q('Arrows'), slay: q('Arrows of Slaying (Dragons)') };
    TT.fresh(); S.targetId = dr.id; const hp0 = dr.hp; TT.rig(0.95); m = TT.mark(); FX.attackWith(S.weapons[0], { target: dr }); TT.rig(null);
    const slay = { log: TT.log(m), arrows: q('Arrows'), slay: q('Arrows of Slaying (Dragons)'), dmg: hp0 - dr.hp };
    TT.fresh(); TT.rig(0.95); m = TT.mark(); FX.attackWith(S.weapons[0], { target: dr }); TT.rig(null);
    return { plain, slay, after: { log: TT.log(m), arrows: q('Arrows') }, used: S.fx.ammoUsed };
  });
  ok(r.plain.arrows === 9 && r.plain.slay === 1 && !/Slaying/.test(r.plain.log) && r.slay.slay === 0 && r.slay.arrows === 9 && /CON save DC 17/.test(r.slay.log) && /Force \(Arrows of Slaying/.test(r.slay.log) && !/Slaying/.test(r.after.log) && r.after.arrows === 8 && !r.used['Arrows of Slaying (Dragons)'], 'ITEMS3-3: Arrows of Slaying (Dragons) are shot only at a Dragon: DC 17 CON save, 6d10 Force; the piece is spent; a Bandit gets a plain arrow', r);

  r = await ev(async () => {
    const [b] = TT.fight([['Bandit', 300]], 30, TT.vex); switchMember(TT.vex, true); TT.spells(['Faerie Fire', 'Darkness']);
    TT.rig(0.01); castSpell(TT.ids['Faerie Fire'], { targets: [b.id] }); TT.rig(null);
    const ff0 = (b.effects || []).some(x => x.name === 'Faerie Fire'), conc0 = S.concentration && S.concentration.spell;
    TT.turnOf(TT.cora); switchMember(TT.cora, true); TT.spells(['Darkness']); TT.fresh();
    const m = TT.mark(); castSpell(TT.ids['Darkness'], { targets: [b.id] });
    for (let k = 0; k < 50 && $('modalOverlay').style.display !== 'flex'; k++) await wait(20);
    const first = [...document.querySelectorAll('#modalContent button')].find(x => /Only Bandit/.test(x.textContent)); if (first) first.click();
    await wait(50);
    const vex = P.members.find(x => x.id === TT.vex);
    return { ff0, conc0, log: TT.log(m), ff1: (b.effects || []).some(x => x.name === 'Faerie Fire'), vexConc: (vex.data.concentration || {}).spell || null, cora: (S.concentration || {}).spell };
  });
  ok(r.ff0 && r.conc0 === 'Faerie Fire' && !r.ff1 && r.vexConc === null && r.cora === 'Darkness' && /Faerie Fire is dispelled/.test(r.log), 'MAP2-5: Darkness over a creature outlined by Faerie Fire dispels that Faerie Fire (and its caster\'s Concentration on it)', r);

  r = await ev(async () => {
    switchMember(TT.vex, true); const es = TT.fight(['Goblin Warrior'], 30, TT.vex); if (!BattleMap.on()) BattleMap.toggle(); await wait(50);
    const st = BattleMap.state(), me = String(TT.vex); st.tokens[me] = { x: 2, y: 2 }; st.tokens['e:' + es[0].id] = { x: 12, y: 12 };
    S.concentration = { spell: 'Fly', rounds: 100, conds: [] }; Spells.addEffect(P.activeId, { name: 'Fly', mods: { flySpeed: 60 }, source: P.activeId, conc: true, rounds: null }); if (window.FX && FX.invalidate) FX.invalidate();
    Terrain.setMode('fly'); TT.fresh(); S.turnUse.disengaged = true; Terrain.rise(1); Terrain.rise(1); const z = st.tokens[me].z;
    const m = TT.mark(); Spells.endConcentration('failed save'); const log = TT.log(m);
    endCombat(); return { z, log, ends: log.indexOf('Fly** ends') >= 0 ? log.indexOf('Fly** ends') : log.indexOf('Fly ends'), falls: log.indexOf('falls 10 ft') };
  });
  ok(r.z === 10 && r.ends >= 0 && r.falls > r.ends, 'MAP3-6: when Concentration on Fly is lost the log says the Fly ends first, then the fall', r);

  r = await ev(async () => {
    switchMember(TT.bram, true); const es = TT.fight(['Goblin Warrior', 'Goblin Warrior'], 5, TT.bram); if (!BattleMap.on()) BattleMap.toggle(); await wait(50);
    const st = BattleMap.state(), me = String(TT.bram), k = 'e:' + es[0].id; st.tokens[me] = { x: 5, y: 5 }; st.tokens[k] = { x: 6, y: 5 }; st.tokens['e:' + es[1].id] = { x: 15, y: 15 };
    es[0].conditions = { grappled: { source: P.activeId, pc: true, dc: 13 } }; TT.fresh(); S.turnUse.disengaged = false;
    const hp0 = $('charHP').value, m = TT.mark();
    const ok1 = BattleMap.drop(me, 3, 5); await wait(50);
    const a = { me: Object.assign({}, st.tokens[me]), foe: Object.assign({}, st.tokens[k]) };
    const gap1 = BattleMap.feet(es[0], P.activeId), log1 = TT.log(m), held1 = !!(es[0].conditions.grappled);
    TT.fresh(); const m2 = TT.mark(); Range.backOff(10); await wait(50);
    const gap2 = BattleMap.feet(es[0], P.activeId), log2 = TT.log(m2), b2 = { me: Object.assign({}, st.tokens[me]), foe: Object.assign({}, st.tokens[k]) };
    const hp1 = $('charHP').value; endCombat();
    return { ok1, a, b2, gap1, gap2, log1, log2, held1, oa: /Opportunity Attack/.test(log1 + log2), hp0, hp1 };
  });
  ok(r.a.me.x === 3 && r.a.foe.x === 4 && r.gap1 === 5 && r.held1 && /drags Goblin Warrior along/.test(r.log1) && !r.oa && r.gap2 === 5 && /drags Goblin Warrior along/.test(r.log2), 'COND-2: on the map the held foe comes along when the holder moves or backs off, and makes no Opportunity Attack', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
