// Mounted combat: riding a horse or a steed (js/mounts.js). Run: node tests/mounts.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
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
    TT.ctx = (slot, atk, dc, mod) => ({ slot, owner: TT.cora, atk, dc, mod: mod || 3 });
    TT.horse = () => P.members.find(m => m.summon && m.summon.kind === 'mount' && /Riding Horse/.test(m.data.name));
    TT.purse = () => ['pp', 'gp', 'ep', 'sp', 'cp'].reduce((t, c, i) => t + (parseInt(($(`cur-${c}`) || {}).value) || 0) * [1000, 100, 50, 10, 1][i], 0);
    TT.cur = () => String((S.combat.order[S.combat.turn] || {}).id);
  });

  // ---------- getting a mount ----------
  let r = await ev(() => { switchMember(TT.bram, true); Gear.gain(20000); const before = TT.purse(); const m = Mounts.buy('riding-horse', true); const pony = Mounts.buy('pony', false);
    return { spent: before - TT.purse(), kind: m.summon.kind, owner: m.summon.owner === TT.bram, name: m.data.name, speed: m.data.speed, size: m.summon.size, pony: pony.data.name, party: partySize(), chip: Summons.chipHTML(m.id), shop: FX.extraActions().some(x => x.name === 'Get a mount') }; });
  ok(r.spent === 7500 && r.kind === 'mount' && r.owner && r.name === 'Riding Horse' && /60/.test(r.speed) && r.size === 'Large', 'buying a Riding Horse: 75 GP, it joins the party with its stat block (Speed 60, Large)', r);
  ok(r.pony === 'Pony' && r.party === 2 && /Mount/.test(r.chip) && r.shop, 'one you already own costs nothing; mounts take no place in the party; "Get a mount" is an action', r);
  r = await ev(() => { const pony = P.members.find(m => m.data.name === 'Pony'); const why = Mounts.why(pony.id); switchMember(TT.cora, true); $('charRace').value = 'Halfling'; const small = Mounts.why(pony.id); $('charRace').value = 'Dwarf'; switchMember(TT.bram, true); Summons.dismiss(pony.id, 'sent away'); return { why, small, gone: !P.members.some(m => m.data.name === 'Pony') }; });
  ok(/one size larger/.test(r.why) && r.small === null && r.gone, 'a Pony carries a Small rider, not a Medium one', r);

  // ---------- mounting out of a fight ----------
  r = await ev(() => { const h = TT.horse(); const m = TT.mark(); const ok1 = Mounts.mount(h.id); const again = Mounts.why(h.id); const ex = FX.extraActions().map(x => x.name);
    return { ok1, riding: Mounts.mountOf(TT.bram) === h.id, rider: Mounts.riderOf(h.id) === TT.bram, again, ex, chip: Mounts.chipHTML(TT.bram), log: TT.log(m), speed: Battle.speedNow() }; });
  ok(r.ok1 && r.riding && r.rider && /already riding/.test(r.again) && /mounts Riding Horse/.test(r.log), 'mounting: you ride it', r);
  ok(r.ex.includes('Dismount Riding Horse') && !r.ex.some(x => /^Mount /.test(x)) && /on Riding Horse/.test(r.chip) && r.speed === 60, "while riding: a Dismount button, a chip, and the horse's Speed is yours", r);

  // ---------- in a fight: initiative, movement, the mount's actions, its turn ----------
  r = await ev(() => { TT.fight(['Goblin Warrior'], 30, TT.bram); const o = S.combat.order, bi = o.findIndex(x => x.id === TT.bram), h = TT.horse(), hi = o.findIndex(x => x.id === h.id);
    const left = Battle.moveLeft(); const m = TT.mark(); Battle.standard('dash'); const dash = Battle.moveLeft(); Mounts.act('Dash'); const dash2 = Battle.moveLeft(); const twice = Mounts.act('Dodge');
    return { after: hi === bi + 1, same: o[hi].init === o[bi].init, left, dash, dash2, twice, log: TT.log(m) }; });
  ok(r.after && r.same, "a controlled mount's Initiative matches its rider's: it comes right after", r);
  ok(r.left === 60 && r.dash === 60 && /Dash doesn't move it/.test(r.log) && r.dash2 === 120 && r.twice === false, "your movement is the horse's 60 ft; your Dash doesn't move it, the horse's Dash does; one mount action a turn", r);
  r = await ev(async () => { const h = TT.horse(); const m = TT.mark(); nextTurn(); const at = TT.cur(); await settled(1100); clearTimeout(autoTimer); return { at: at === h.id, log: TT.log(m), now: TT.cur() !== h.id }; });
  ok(r.at && /carries Bram/.test(r.log) && r.now && !/Riding Horse.*attacks|Hooves/.test(r.log), "the horse's own turn passes: it moved and acted on its rider's", r.log.slice(0, 300));
  r = await ev(() => { const h = TT.horse(); S.combat.turn = S.combat.order.findIndex(x => x.id === TT.bram); switchMember(TT.bram, true); announceTurn(); clearTimeout(autoTimer); TT.fresh();
    Mounts.act('Dodge'); const dodging = !!h.data.fx.dodging; const m = TT.mark();
    nextTurn(); const onHorse = S.fx && S.fx.dodging; clearTimeout(autoTimer);
    S.combat.turn = S.combat.order.findIndex(x => x.id === TT.bram); announceTurn(); clearTimeout(autoTimer); const later = !!(TT.horse().data.fx || {}).dodging;
    return { dodging, onHorse, later }; });
  ok(r.dodging && r.onHorse && !r.later, "the horse's Dodge lasts through its own turn and ends when its rider's next turn starts", r);
  r = await ev(() => { switchMember(TT.bram, true); TT.fresh(); const h = TT.horse(); const m = TT.mark(); const d1 = Mounts.dismount(); const t = Battle.turn(); const moved = t.move, left = Battle.moveLeft();
    const back = Mounts.mount(h.id); const left2 = Battle.moveLeft(); const d2 = Mounts.dismount(); return { d1, moved, left, back, left2, d2, log: TT.log(m), riding: !!Mounts.mountOf(TT.bram) }; });
  ok(r.d1 && r.moved === 15 && r.left === 15, 'dismounting in a fight costs half your Speed (15 of 30 ft)', r);
  ok(r.back && r.left2 === 60 && r.d2 === false && /it costs 15 ft of your movement and you have 0 ft left/.test(r.log) && r.riding, 'mounting again costs the other 15 ft, then the horse has its full 60 ft; no movement of your own is left to get down', r);

  // ---------- on the map ----------
  r = await ev(async () => { if (!BattleMap.on()) BattleMap.toggle(); await settled(); Terrain.clear(); TT.fresh();
    Mounts.dismount({ free: true }); const st = BattleMap.state(), h = TT.horse(), e = S.enemies[0];
    st.tokens['e:' + e.id] = { x: 25, y: 2 }; st.tokens[h.id] = { x: 5, y: 5 }; st.tokens[TT.bram] = { x: 9, y: 9 }; BattleMap.update(); TT.fresh();
    const far = Mounts.why(h.id); st.tokens[TT.bram] = { x: 4, y: 5 }; BattleMap.update(); const ok1 = Mounts.mount(h.id);
    const same = st.tokens[TT.bram] === st.tokens[h.id], size = BattleMap._.sizeOf(TT.bram);
    const moved = BattleMap.drop(TT.bram, 15, 5); await settled(); const hp = st.tokens[h.id], bp = st.tokens[TT.bram];
    const spent = Battle.turn().move;
    const off = Mounts.dismount(); const bp2 = st.tokens[TT.bram], hp2 = st.tokens[h.id];
    const adj = BattleMap.between(TT.bram, h.id);
    return { far, ok1, same, size, moved, hx: hp.x, bx: bp.x, spent, off, adj, apart: bp2 !== hp2, hx2: hp2.x, tok: [bp2.x, bp2.y] }; });
  ok(/ft away/.test(r.far) && r.ok1 && r.same && r.size === 2, 'on the map: the horse must be within 5 ft; the rider then sits on its space', r);
  ok(r.moved && r.hx === 15 && r.bx === 15 && r.spent === 50, "dragging the rider moves the horse too, with the horse's movement (50 of 60 ft)", r);
  ok(r.off && r.apart && r.adj === 5 && r.hx2 === 15, 'dismounting puts the rider on a free square next to the horse', r);

  // ---------- falling off ----------
  r = await ev(async () => { const h = TT.horse(), st = BattleMap.state(); st.tokens[TT.bram] = { x: 14, y: 5 }; BattleMap.update(); TT.fresh(); Mounts.mount(h.id);
    const m = TT.mark(); TT.rig(0.99); setCondition('prone', true, 'test'); TT.rig(null); const stay = !!Mounts.mountOf(TT.bram); setCondition('prone', false);
    const m2 = TT.mark(); TT.rig(0); setCondition('prone', true, 'test'); TT.rig(null);
    return { stay, l1: TT.log(m), off: !Mounts.mountOf(TT.bram), prone: isOn(S.conditions.prone), l2: TT.log(m2), apart: st.tokens[TT.bram] !== st.tokens[h.id] }; });
  ok(r.stay && /stays in the saddle/.test(r.l1), 'knocked Prone while riding: a DC 10 Dexterity save keeps you on', r);
  ok(r.off && r.prone && r.apart && /falls off Riding Horse/.test(r.l2), 'a failed save: you fall off, Prone, next to the mount', r);
  r = await ev(async () => { const h = TT.horse(); setCondition('prone', false); TT.fresh(); Mounts.mount(h.id); const m = TT.mark();
    switchMember(h.id, true); TT.rig(0); setCondition('prone', true, 'test'); TT.rig(null); setCondition('prone', false); switchMember(TT.bram, true);
    const l = TT.log(m), off = !Mounts.mountOf(TT.bram), prone = isOn(S.conditions.prone); setCondition('prone', false); return { l, off, prone }; });
  ok(r.off && r.prone && /knocked Prone with Bram on it/.test(r.l), 'the mount knocked Prone: the rider saves or falls off too', r);
  r = await ev(async () => { const h = TT.horse(); TT.fresh(); Mounts.mount(h.id); const m = TT.mark(); $('charHP').value = 0; hpChanged(); const l = TT.log(m); const off = !Mounts.mountOf(TT.bram);
    $('charHP').value = 60; hpChanged(true); setCondition('prone', false); return { l, off }; });
  ok(r.off && /fails automatically \(at 0 Hit Points\)/.test(r.l), 'dropping to 0 Hit Points throws the rider off without a save', r);
  r = await ev(async () => { const h = TT.horse(); TT.fresh(); Mounts.mount(h.id); const m = TT.mark(); switchMember(h.id, true); $('charHP').value = 0; TT.rig(0.99); hpChanged(true); await settled(); TT.rig(null); clearTimeout(autoTimer);
    if (P.activeId !== TT.bram) switchMember(TT.bram, true); return { l: TT.log(m), gone: !TT.horse(), off: !Mounts.mountOf(TT.bram), prone: isOn(S.conditions.prone), riding: P.riding || null }; });
  ok(r.gone && r.off && !r.prone && /dies/.test(r.l) && /lands on their feet/.test(r.l) && !/stays in the saddle/.test(r.l) && !r.riding, 'a mount at 0 Hit Points dies; a rider who saves lands on their feet', r);

  // ---------- Find Steed and Mounted Combatant ----------
  r = await ev(async () => { const s = Summons.summon('Find Steed', { type: 'celestial' }, TT.ctx(2, 5, 13))[0]; const st = BattleMap.state(); st.tokens[s.id] = { x: 3, y: 3 }; st.tokens[TT.bram] = { x: 2, y: 3 }; BattleMap.update(); TT.fresh();
    const ok1 = Mounts.mount(s.id); const o = S.combat.order, bi = o.findIndex(x => x.id === TT.bram), si = o.findIndex(x => x.id === s.id);
    S.feats = [{ name: 'Mounted Combatant', level: 4, source: 'asi' }]; const gob = S.enemies[0]; const ogre = TT.foe('Ogre'); S.combat.order.push({ id: ogre.id, init: 1 });
    st.tokens['e:' + gob.id] = { x: 5, y: 3 }; st.tokens['e:' + ogre.id] = { x: 3, y: 5 }; BattleMap.update();
    const w = { name: 'Longsword', dmg: '1d8', type: 'slashing' }; const adv = Mounts.mountedStrike(gob), big = Mounts.mountedStrike(ogre);
    S.weapons = [{ id: newId(), name: 'Longsword', atk: '', dmg: '1d8+3', type: 'slashing' }]; S.targetId = gob.id; const m = TT.mark(); TT.rig(0.5); FX.attackWith(S.weapons[0], { target: gob }); TT.rig(null);
    const l = TT.log(m);
    const m2 = TT.mark(); Summons.dismiss(s.id, 'dismissed'); const l2 = TT.log(m2);
    S.feats = []; return { ok1, after: si === bi + 1, adv, big, l: l.slice(0, 400), l2, off: !Mounts.mountOf(TT.bram), prone: isOn(S.conditions.prone) }; });
  ok(r.ok1 && r.after, 'anyone can ride the Otherworldly Steed; it acts right after its rider', r);
  ok(r.adv === 'Mounted Combatant' && r.big === null && /Mounted Combatant/.test(r.l), 'Mounted Combatant: Advantage against a smaller creature next to the mount, not a Large one', r);
  ok(r.off && !r.prone && /on foot again/.test(r.l2), 'when the steed is dismissed the rider lands on their feet', r);

  // ---------- kept with the party ----------
  r = await ev(async () => { endCombat(); if (BattleMap.on()) BattleMap.toggle(); const h = Mounts.buy('warhorse', false); Mounts.mount(h.id); saveNow(); return h.id; });
  await p.reload(); await settled(p);
  r = await ev(id => ({ riding: Mounts.mountOf(P.activeId) === id, name: (memberById(id) || {}).data && memberById(id).data.name }), r);
  ok(r.riding && r.name === 'Warhorse', 'who rides what is kept with the party (reload)', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
