// Cursed and sentient magic items (js/curseditems.js). Run: node tests/cursed-items.test.js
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
    TT.clean = () => { switchMember(TT.bram, true); if (S.fx) delete S.fx.haz; S.exhaustion = 0; S.conditions = {}; $('charHP').value = 60; $('charTempHP').value = 0; hpChanged(true); };
    TT.hp = () => +$('charHP').value;
    TT.btns = () => [...document.querySelectorAll('#modalContent button[data-h]')].map(b => b.dataset.h).join();
    TT.press = async k => { Hazards.open(); await settled(); const b = document.querySelector(`#modalContent button[data-h="${k}"]`); if (!b) { closeModal(); return false; } b.click(); await settled(); return true; };
    TT.toBram = () => { for (let k = 0; k < 12; k++) { nextTurn(); clearTimeout(autoTimer); if (String((S.combat.order[S.combat.turn] || {}).id) === String(TT.bram)) break; } if (P.activeId !== TT.bram) switchMember(TT.bram, true); };
  });
  await ev(() => {
    TT.lines = from => TT.log(from);
    TT.give = (name, att) => { $('newItemName').value = name; $('newItemQty').value = '1'; addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    TT.reset = () => { if (S.combat.active) endCombat(); P.members.forEach(m => { switchMember(m.id, true); if (S.fx) delete S.fx.curses; S.inventory = []; S.conditions = {}; S.effects = []; $('charHP').value = 60; hpChanged(true); }); switchMember(TT.bram, true); };
  });

  // ---------- 1. Berserker Axe: the curse takes hold, and holds ----------
  let r = await ev(async () => {
    const out = {}; TT.reset(); const ax = TT.give('Berserker Axe'); out.def = CursedItems.isCursed(ax); out.before = Object.keys(CursedItems.active()).length;
    let m = TT.mark(); setItemAttuned(ax.id, true); out.l = TT.lines(m); out.on = !!CursedItems.active()['Berserker Axe'];
    m = TT.mark(); out.end = Equip.attune(ax.id, false); out.end2 = setItemAttuned(ax.id, false); out.still = ax.attuned; removeItem(ax.id); out.kept = S.inventory.includes(ax); out.no = TT.lines(m);
    const w = S.weapons.find(x => x.invId === ax.id) || { name: 'Berserker Axe', invId: ax.id };
    out.own = Situations.pcAttack(w, { ranged: false, dmgType: 'Slashing' }, null); out.other = Situations.pcAttack({ name: 'Longsword' }, { ranged: false, dmgType: 'Slashing' }, null); out.fist = Situations.pcAttack({ name: 'Unarmed Strike' }, { unarmed: true }, null);
    return out;
  });
  ok(r.def && r.before === 0 && r.on && /Berserker Axe is cursed/.test(r.l), 'attuning to a cursed item brings the curse; it shows itself then', r.l);
  ok(r.end === false && r.still && r.kept && /can't end Attunement/.test(r.no) && /won't part with/.test(r.no), 'cursed: no ending Attunement, no putting the axe down', r.no);
  ok(!r.own && /Berserker Axe's curse/.test(r.other && r.other.dis) && !r.fist, 'Disadvantage on attack rolls with other weapons, not with the axe or an Unarmed Strike', r);

  // ---------- 2. berserk ----------
  r = await ev(() => {
    const out = {}; const es = TT.fight(['Ogre'], 5, TT.bram); es[0].hp = es[0].maxHp = 300;
    TT.rig(0.01); let m = TT.mark(); const inc = FX.incoming([{ amount: 6, type: 'bludgeoning' }], { attack: true, melee: true, source: es[0] }); damagePlayer(inc.total, 'Ogre'); out.l = TT.lines(m); out.berserk = !!CursedItems.active()['Berserker Axe'].berserk;
    out.chip = CursedItems.chipHTML(TT.bram);
    S.targetId = null; m = TT.mark(); FX.turnStart(); out.t = TT.lines(m); out.target = S.targetId === es[0].id;
    es[0].dist = 120; m = TT.mark(); FX.turnStart(); out.t2 = TT.lines(m); out.calm = !CursedItems.active()['Berserker Axe'].berserk;
    // no creature: damage from a fall is not a creature
    TT.rig(0.01); m = TT.mark(); damagePlayer(3, 'the fall'); out.fall = !CursedItems.active()['Berserker Axe'].berserk && !/Wisdom Save/.test(TT.lines(m));
    TT.rig(null); return out;
  });
  ok(/Wisdom Save[^\n]*DC 15/.test(r.l) && r.berserk && /berserk/.test(r.chip), 'damage from a creature: a DC 15 Wisdom save, and a failure is berserk', r.l);
  ok(/must move as close[^\n]*Ogre/.test(r.t) && r.target, 'berserk: each turn the nearest creature is the target', r.t);
  ok(/fury ends/.test(r.t2) && r.calm && r.fall, 'a turn that starts with no creature within 60 feet ends it; a fall calls for no save', [r.t2, r.fall]);

  // ---------- 3. Remove Curse ----------
  r = await ev(async () => {
    const out = {}; if (S.combat.active) endCombat(); switchMember(TT.cora, true); const d = SRDEngine.findSpell('Remove Curse'); S.spells.push({ id: 9901, name: d.name, level: String(d.level), prepared: true }); for (let l = 1; l <= 9; l++) if (S.spellSlots[l]) S.spellSlots[l].used = 0;
    let m = TT.mark(); out.cast = castSpell(9901, { targets: [TT.bram] }); await settled(); if ($('modalOverlay').style.display === 'flex') closeModal(); out.l = TT.lines(m);
    switchMember(TT.bram, true); const ax = S.inventory.find(i => i.name === 'Berserker Axe'); out.cursed = Object.keys(CursedItems.active()).length; out.att = ax && ax.attuned; removeItem(ax.id); out.gone = !S.inventory.includes(ax);
    return out;
  });
  ok(r.cast === true && r.cursed === 0 && !r.att && r.gone && /curse of the Berserker Axe on Bram is broken/.test(r.l), 'Remove Curse cast on the character breaks it: Attunement ends, the axe can go', [r.cast, r.l.slice(0, 400)]);

  // ---------- 4. Armor of Vulnerability, Demon Armor ----------
  r = await ev(() => {
    const out = {}; TT.reset();
    const av = TT.give('Armor of Vulnerability'); out.has = !!av; if (!av) return out;
    TT.rig(0.5); setItemAttuned(av.id, true); TT.rig(null); out.res = CursedItems.active()['Armor of Vulnerability'].resist; Equip.setWorn(av.id, true); out.worn = av.worn;
    const other = ['bludgeoning', 'piercing', 'slashing'].find(t => t !== out.res);
    out.vuln = FX.incoming([{ amount: 10, type: other }], {}).total; out.half = FX.incoming([{ amount: 10, type: out.res }], {}).total; out.fire = FX.incoming([{ amount: 10, type: 'fire' }], {}).total;
    Equip.setWorn(av.id, false); out.off = !av.worn; out.vuln2 = FX.incoming([{ amount: 10, type: other }], {}).total; out.res2 = FX.incoming([{ amount: 10, type: out.res }], {}).total;
    CursedItems.breakAll('test'); out.after = FX.incoming([{ amount: 10, type: other }], {}).total;
    const da = TT.give('Demon Armor'); Equip.setWorn(da.id, true); out.dcurse = !!CursedItems.active()['Demon Armor']; let m = TT.mark(); out.doff = Equip.setWorn(da.id, false); out.dl = TT.lines(m); out.still = da.worn;
    const q = TT.foe('Quasit'), o = TT.foe('Ogre'); out.demon = [CursedItems.isDemon(q), CursedItems.isDemon(o)];
    out.atkQ = Situations.pcAttack({ name: 'Longsword' }, { ranged: false, dmgType: 'Slashing' }, q); out.atkO = Situations.pcAttack({ name: 'Longsword' }, { ranged: false, dmgType: 'Slashing' }, o);
    out.saveQ = CursedItems.saveDis(q); out.saveO = CursedItems.saveDis(o);
    CursedItems.breakAll('test'); out.doff2 = Equip.setWorn(da.id, false); S.enemies = [];
    return out;
  });
  ok(r.has && ['bludgeoning', 'piercing', 'slashing'].includes(r.res) && r.worn && r.vuln === 20 && r.half === 5 && r.fire === 10, 'Armor of Vulnerability: Resistance to one physical type, Vulnerability to the other two', r);
  ok(r.off && r.vuln2 === 20 && r.res2 === 10 && r.after === 10, 'taken off, the Vulnerability stays (the curse) but not the Resistance; Remove Curse ends it', r);
  ok(r.dcurse && r.doff === false && r.still && /can't take off the Demon Armor/.test(r.dl) && r.doff2 === true, 'Demon Armor: putting it on brings the curse; it can\'t be taken off until the curse is broken', r);
  ok(r.demon.join() === 'true,false' && /Demon Armor/.test(r.atkQ && r.atkQ.dis) && !r.atkO && r.saveQ && !r.saveO, 'Demon Armor: Disadvantage on attacks against a demon and on saves against its spells and abilities', r);

  // ---------- 5. Shield of Missile Attraction ----------
  r = await ev(async () => {
    const out = {}; TT.reset(); const sh = TT.give('Shield of Missile Attraction'); setItemAttuned(sh.id, true); out.on = !!CursedItems.active()['Shield of Missile Attraction'];
    const es = TT.fight(['Goblin Warrior'], 30, TT.bram); const g = es[0]; g.hp = g.maxHp = 300; P.autoMonsters = false;
    if (!BattleMap.on()) BattleMap.toggle(); await settled(); const st = BattleMap.state();
    st.tokens[String(TT.bram)] = { x: 2, y: 2 }; st.tokens[String(TT.cora)] = { x: 3, y: 3 }; st.tokens['e:' + g.id] = { x: 8, y: 2 }; BattleMap.update();
    const bow = g.attacks.findIndex(a => /bow/i.test(a.name)); out.bow = bow;
    TT.rig(0.5); let m = TT.mark(); enemyAttack(g.id, bow, TT.cora); out.l = TT.lines(m);
    st.tokens[String(TT.cora)] = { x: 2, y: 8 }; BattleMap.update(); TT.fresh(); delete g._atk; m = TT.mark(); enemyAttack(g.id, bow, TT.cora); out.far = TT.lines(m);
    TT.rig(null); return out;
  });
  ok(r.on && r.bow >= 0 && /Shield of Missile Attraction[^\n]*draws[^\n]*Cora[^\n]*Bram/.test(r.l), 'Shield of Missile Attraction: a ranged weapon attack at an ally within 10 feet targets the cursed one', r.l.slice(0, 400));
  ok(!/draws/.test(r.far), 'an ally farther away is attacked as usual', r.far.slice(0, 300));

  // ---------- 6. Sword of Vengeance ----------
  r = await ev(() => {
    const out = {}; TT.reset(); const sw = TT.give('Sword of Vengeance'); out.has = !!sw; if (!sw) return out; setItemAttuned(sw.id, true);
    const es = TT.fight(['Ogre', 'Ogre'], 5, TT.bram); es.forEach(e => { e.hp = e.maxHp = 300; });
    TT.rig(0.01); let m = TT.mark(); const inc = FX.incoming([{ amount: 6, type: 'bludgeoning' }], { attack: true, melee: true, source: es[1] }); damagePlayer(inc.total, es[1].name); out.l = TT.lines(m); out.foe = CursedItems.active()['Sword of Vengeance'].foe === es[1].id;
    S.targetId = es[0].id; m = TT.mark(); FX.turnStart(); out.target = S.targetId === es[1].id; out.t = TT.lines(m);
    es[1].hp = 0; m = TT.mark(); FX.turnStart(); out.free = !CursedItems.active()['Sword of Vengeance'].foe; out.t2 = TT.lines(m);
    TT.rig(null); endCombat(); return out;
  });
  ok(r.has && /Wisdom Save[^\n]*DC 15/.test(r.l) && r.foe && r.target && r.free && /lets Bram go/.test(r.t2), 'Sword of Vengeance: damage in a fight, a DC 15 Wisdom save or it must attack that creature until it drops', [r.l, r.t, r.t2]);

  // ---------- 7. the box, a homebrew curse, a sentient item's Conflict ----------
  r = await ev(async () => {
    const out = {}; TT.reset(); const ring = TT.give('Ring of Protection'); out.x = FX.extraActions().some(x => x.id === 'fx:Cursed items');
    CursedItems.open(); await settled(); const cb = document.querySelector(`#modalContent input[data-ci="${ring.id}"]`); out.cb = !!cb; cb.click(); out.mark = !!ring.cursed; closeModal();
    setItemAttuned(ring.id, true); out.on = !!CursedItems.active()['Ring of Protection']; out.end = setItemAttuned(ring.id, false); out.att = ring.attuned;
    CursedItems.breakAll('test');
    TT.rig(0.01); let m = TT.mark(); out.conf = CursedItems.conflict(18, 'Blackrazor'); out.cl = TT.lines(m); TT.rig(null);
    return out;
  });
  ok(r.x && r.cb && r.mark && r.on && r.end === false && r.att, 'the 🧿 box: mark any item cursed yourself; attuned, it holds like the others', r);
  ok(r.conf === false && /DC 16/.test(r.cl) && /Blackrazor has its way/.test(r.cl), 'a sentient item\'s Conflict: a Charisma save against DC 12 + its Charisma modifier (18: DC 16)', r.cl);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
