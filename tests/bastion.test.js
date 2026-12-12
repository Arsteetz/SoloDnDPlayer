// Bastions (js/bastion.js, DMG 2024 chapter 8). Run: node tests/bastion.test.js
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
    TT.lv = n => { $('charLevelNum').value = String(n); };
    TT.gp = () => (window.Gear && Gear.purse ? Gear.purse() : null);
    TT.days = n => { for (let k = 0; k < n; k++) Gifts.day(); };
  });

  let r = await ev(() => ({ fac: Object.keys(Bastion.FAC).length, ord: Object.keys(Bastion.ORDERS).length, s: [4, 5, 9, 13, 17].map(Bastion.slots), ev: [1, 50, 51, 55, 56, 63, 72, 76, 79, 83, 91, 98, 100].map(Bastion.eventOf) }));
  ok(r.fac === 29 && r.ord === 29, 'the 29 special facilities, each with its orders', r);
  ok(r.s.join() === '0,2,4,5,6', 'special facilities by level: 2 at 5, 4 at 9, 5 at 13, 6 at 17', r.s);
  ok(r.ev.join('|') === 'All Is Well|All Is Well|Attack|Attack|Criminal Hireling|Extraordinary Opportunity|Friendly Visitors|Guest|Lost Hirelings|Magical Discovery|Refugees|Request for Aid|Treasure', 'the Bastion Events table', r.ev);

  // founding: level, prerequisites
  r = await ev(() => { switchMember(TT.bram, true); TT.lv(4); const m = TT.mark(); const a = Bastion.found('Keep'); TT.lv(5); const why = Bastion.qualifies('sanctuary'), why9 = Bastion.qualifies('smithy'); const b = Bastion.found('Stonehold', ['Bedroom', 'Kitchen'], ['barrack', 'sanctuary']); const st = Bastion.state(); return { a, b, why, why9, sp: st.special.map(f => f.key), basic: st.basic.map(x => x.kind + ' ' + x.space), log: TT.log(m), ex: FX.extraActions().some(x => x.id === 'fx:Bastion') }; });
  ok(r.a === false && /level 5/.test(r.log), 'no Bastion before level 5', r.log.split('\n')[0]);
  ok(r.b && r.sp.join() === 'barrack' && /Holy Symbol/.test(r.why) && /Not added: Sanctuary/.test(r.log), 'a Fighter founds a Bastion; the Sanctuary needs a Holy Symbol user', r);
  ok(r.why9 === '', 'a level 5 Smithy qualifies', r.why9);
  ok(r.basic.join() === 'Bedroom Cramped,Kitchen Roomy' && r.ex, 'two basic facilities (Cramped and Roomy); the 🏰 Bastion button', r);
  r = await ev(() => { const a = Bastion.addSpecial('armory'), b = Bastion.addSpecial('library'); return { a, b, n: Bastion.state().special.length, free: Bastion.free() }; });
  ok(r.a && r.b === false && r.n === 2 && r.free === 0, 'level 5: two special facilities and no more', r);

  // a turn: Recruit, Trade (the Armory), a busy facility, gold
  r = await ev(() => { Gear.gain(500000); const g0 = Gear.coins ? null : null; const purse = () => ['pp', 'gp', 'ep', 'sp', 'cp'].map(c => ($('cur-' + c) || {}).value).join(); const p0 = purse(); const m = TT.mark(); Bastion.turn([{ i: 0, id: 'recruit' }, { i: 1, id: 'stock' }]); const st = Bastion.state(); return { d: st.defenders, arm: st.armory, turn: st.turn, log: TT.log(m), p0, p1: purse() }; });
  ok(r.d === 4 && r.turn === 1, 'Recruit: four Bastion Defenders join the Barracks', r);
  ok(r.arm && /stocked \(500 GP/.test(r.log.replace(/,/g, '')) && r.p0 !== r.p1, 'Stock Armory costs 100 GP + 100 a defender', r.log);
  r = await ev(() => { const m = TT.mark(); Bastion.turn([{ i: 1, id: 'stock' }]); return TT.log(m); });
  ok(/already stocked/.test(r), 'a stocked Armory refuses to be stocked again', r);

  // events: Attack (rigged ones), shut facilities
  r = await ev(() => { const m = TT.mark(); TT.rig(0); const t = Bastion.event(52); TT.rig(null); const st = Bastion.state(); return { t, d: st.defenders, arm: st.armory }; });
  ok(/6d8/.test(r.t) && /4 Bastion Defenders killed/.test(r.t) && r.d === 0 && !r.arm, 'Attack: six d8s with the Armory stocked, a defender lost on each 1; the stock is used up', r);
  r = await ev(() => { TT.rig(0); const t = Bastion.event(52); TT.rig(null); const st = Bastion.state(); const shut = st.special.find(f => f.shut); const m = TT.mark(); Bastion.turn([{ i: st.special.indexOf(shut), id: shut.key === 'barrack' ? 'recruit' : 'stock' }]); const l = TT.log(m); const left = !!shut.shut; return { t, l, left }; });
  ok(/no Bastion Defenders/.test(r.t) && /can't be used next turn/.test(r.t) && /shut this turn/.test(r.l) && !r.left, 'with no defenders an attack shuts a facility for the next turn', r);
  r = await ev(() => { const st = Bastion.state(); st.lieutenants = 2; st.walls = 4; st.enclosed = true; st.defenders = 3; TT.rig(0.5); const t = Bastion.event(52); TT.rig(null); st.lieutenants = 0; return t; });
  ok(/2d6/.test(r) && /2 fewer for the walls/.test(r) && /2 fewer for the lieutenants/.test(r), 'enclosing walls and lieutenants roll fewer dice', r);
  r = await ev(() => { const st = Bastion.state(), n = st.storage.length; const a = Bastion.event(64), b = Bastion.event(100); return { a, b, more: st.storage.length > n || /of your choice/.test(b) }; });
  ok(/Friendly Visitors/.test(r.a) && /Treasure/.test(r.b) && r.more, 'Friendly Visitors pay; Treasure goes to storage', r);
  r = await ev(() => { const st = Bastion.state(); st.defenders = 3; TT.rig(0.99); const t = Bastion.event(95, { send: 2 }); TT.rig(null); return { t, d: st.defenders }; });
  ok(/2 Bastion Defenders sent/.test(r.t) && /reward of/.test(r.t) && r.d === 3, 'Request for Aid: 2d6 of 10+ solves it with the full reward', r);
  r = await ev(() => { const st = Bastion.state(); st.innerPeace = true; const m = TT.mark(); TT.rig(0.6); const t = Bastion.event(null, {}); TT.rig(null); return { t, ip: !!st.innerPeace }; });
  ok(/Inner Peace/.test(r.t) && !r.ip, 'Inner Peace: the next event is rolled twice', r.t);

  // storage into the Inventory
  r = await ev(() => { const st = Bastion.state(); Bastion.store('Rations', 5); const i = st.storage.findIndex(x => x.name === 'Rations'); const inv0 = (S.inventory.find(x => x.name === 'Rations') || { qty: 0 }).qty; Bastion.claim(i); return { left: st.storage.some(x => x.name === 'Rations'), inv: (S.inventory.find(x => x.name === 'Rations') || { qty: 0 }).qty - inv0 }; });
  ok(!r.left && r.inv === 5, 'storage: taking goods puts them in the Inventory', r);

  // days: "A day passes" counts toward the next turn
  r = await ev(() => { const st = Bastion.state(); st.days = 0; const m = TT.mark(); TT.days(7); const d7 = st.days; const l = TT.log(m); Bastion.turn([], { maintain: true }); return { d7, l, after: st.days }; });
  ok(r.d7 === 7 && /one is due/.test(r.l) && r.after === 0, 'seven days passing make a Bastion turn due; the turn resets the count', r);

  // level 9: swaps, the Smithy's magic item (10 days: two turns), the Theater
  r = await ev(() => { TT.lv(9); Bastion.sync(); const st = Bastion.state(); const sw = st.swaps; const a = Bastion.addSpecial('smithy'), b = Bastion.addSpecial('theater'); return { sw, a, b, keys: st.special.map(f => f.key) }; });
  ok(r.sw === 4 && r.a && r.b && r.keys.join() === 'barrack,armory,smithy,theater', 'level 9: four special facilities, and a swap for each level gained', r);
  r = await ev(() => { const st = Bastion.state(); const it = Bastion.craftable('smithy').find(x => /^uncommon$/i.test(x.rarity)); const all = Bastion.craftable('smithy').every(x => x.themes.includes('armaments')); const other = Bastion.craftable('workshop').some(x => !x.themes.includes('implements'));
    const m = TT.mark(); Bastion.turn([{ i: 2, id: 'magic', itemId: it.id }, { i: 3, id: 'show' }]); const l1 = TT.log(m); const w1 = st.special[2].work && st.special[2].work.left, w2 = st.special[3].work && st.special[3].work.left;
    const m2 = TT.mark(); Bastion.turn([{ i: 2, id: 'tools' }]); const l2 = TT.log(m2); return { name: it.name, all, other, l1, w1, w2, l2, stored: st.storage.some(x => x.name === it.name), done: !st.special[2].work && !st.special[3].work }; });
  ok(r.all && !r.other, 'the Smithy crafts from the Armaments tables; the Workshop from the Implements tables', r);
  ok(r.w1 === 3 && r.w2 === 7 && /200 GP paid/.test(r.l1), 'an Uncommon item: 200 GP and 10 days (it goes on past the first turn); the Theater rehearses 14 days', r);
  ok(/still busy/.test(r.l2) === false && r.stored && r.done && /Performance/.test(r.l2), 'the next turn finishes the item into storage and the production opens', r);
  r = await ev(() => { const st = Bastion.state(); const m = TT.mark(); Bastion.turn([{ i: 2, id: 'tools', item: 'Iron Spike', qty: 10 }]); const l0 = TT.log(m); const m2 = TT.mark(); Bastion.turn([{ i: 2, id: 'tools', item: 'Spikes, Iron', qty: 1 }]); return { l0, l: TT.log(m2), s: st.storage.find(x => /Spikes, Iron/.test(x.name)), pike: st.storage.some(x => x.name === 'Pike') }; });
  ok(/catalogue name/.test(r.l0) && !r.pike && r.s && r.s.qty >= 1 && /half the price/.test(r.l), "the Smithy crafts what Smith's Tools make, materials at half price", r);
  r = await ev(() => { const st = Bastion.state(); st.special[2].work = { label: 'X', left: 14, done: {} }; const m = TT.mark(); Bastion.turn([{ i: 2, id: 'tools', item: 'Iron Spike' }]); const l = TT.log(m); st.special[2].work = null; return l; });
  ok(/still busy/.test(r), 'a busy facility takes no new order', r);

  // the Battle Expert's Reaction against a monster's hit
  r = await ev(() => { const st = Bastion.state(); st.timers.battle = 7; const [e] = TT.fight(['Goblin Warrior'], 5); const i = (e.attacks || e.actions || []).findIndex(a => /scimitar/i.test(a.name || '')); const m = TT.mark(); TT.rig(0.9); enemyAttack(e.id, Math.max(0, i), TT.bram); TT.rig(null); const l = TT.log(m); const rx = !FX.reactionFree(); endCombat(); delete st.timers.battle; return { l, rx }; });
  ok(/Battle Expert training/.test(r.l) && r.rx, "Battle Expert: a Reaction takes 1d4 off a weapon hit", r.l.slice(-300));

  // Cora, a level 17 Cleric: charms, rests, the Greenhouse, Fortify Self
  r = await ev(() => { switchMember(TT.cora, true); TT.lv(17); const a = Bastion.found('Shrine', ['Parlor', 'Storage'], ['sanctuary', 'reliquary', 'sanctum', 'greenhouse', 'sacristy', 'workshop']); return { a, n: Bastion.state().special.length, bram: (() => { switchMember(TT.bram, true); const k = Bastion.state() && Bastion.state().name; switchMember(TT.cora, true); return k; })() }; });
  ok(r.a && r.n === 6 && r.bram === 'Stonehold', 'a second character has a Bastion of their own', r);
  r = await ev(() => { const st = Bastion.state(); const m = TT.mark(); Bastion.longRest(); return { ch: Object.keys(st.charms).sort(), l: TT.log(m), ex: FX.extraActions().filter(x => /^fx:Bastion charm/.test(x.id)).map(x => x.name + ':' + x.cost) }; });
  ok(r.ch.join() === 'Greater Restoration,Heal,Healing Word' && /Sanctuary Charm/.test(r.l), 'a Long Rest in the Bastion gives the Sanctuary, Reliquary and Sanctum Charms', r);
  ok(r.ex.includes('Charm: Healing Word:bonus') && r.ex.includes('Charm: Heal:action'), 'the Charms are among the character\'s buttons', r.ex);
  r = await ev(async () => { const st = Bastion.state(); $('charHP').value = 20; hpChanged(true); const m0 = TT.mark(); const used = S.spellSlots[1].used; const t = TT.answer(); Bastion.charm('Healing Word'); await settled(); if (Battle.armed && Battle.armed.kind === 'spell') { Battle.pick(P.activeId); if (Battle.armed) Battle.castPicked(); } await settled(); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); return { gone: !st.charms['Healing Word'], hp: +$('charHP').value, slot: S.spellSlots[1].used === used, log: TT.log(m0) }; });
  ok(r.gone && r.slot && /regains \d+ HP/.test(r.log) && /no spell slot/.test(r.log), 'casting a Charm uses it up and no spell slot', r);
  r = await ev(async () => { const st = Bastion.state(); S.spellSlots[3].used = 1; S.fx.heroic = false; const t = TT.click('srDone'); await Bastion.shortRest(); clearInterval(t); const a = { s3: S.spellSlots[3].used, h: S.fx.heroic }; S.spellSlots[3].used = 1; const t2 = TT.click('srDone'); await Bastion.shortRest(); clearInterval(t2); return Object.assign(a, { again: S.spellSlots[3].used }); });
  ok(r.s3 === 0 && r.h === true && r.again === 1, 'a Short Rest in the Bastion: the Sacristy\'s slot and the Workshop\'s Heroic Inspiration, once per Long Rest', r);
  r = await ev(() => { setCondition('poisoned', true, 'manual', null, true); const st = Bastion.state(); st.fruit = 3; Bastion.fruit(); return { p: !!(S.conditions.poisoned), f: st.fruit }; });
  ok(!r.p && r.f === 2, 'a Fruit of Restoration ends the Poisoned condition', r);
  r = await ev(() => { const st = Bastion.state(); st.timers.fortify = { days: 7, saves: ['wis', 'con'] }; const a = advSources('save_wis'), b = advSources('save_str'); TT.days(7); return { a, b, c: advSources('save_wis'), left: !!st.timers.fortify }; });
  ok(r.a.includes('Fortify Self') && !r.b.includes('Fortify Self') && !r.c.includes('Fortify Self') && !r.left, 'Fortify Self: Advantage on two saves for 7 days', r);
  r = await ev(() => { const st = Bastion.state(); st.timers.rites = { days: 7, to: $('charName').value, level: 17 }; takeLongRest(); return +$('charTempHP').value; });
  ok(r === 17, 'Fortifying Rites: Temporary Hit Points equal to the level after a Long Rest', r);

  // kept with the character; the window
  r = await ev(async () => { saveNow(); switchMember(TT.bram, true); switchMember(TT.cora, true); const k = Bastion.state() && Bastion.state().name; Bastion.open(); await settled(); const n = document.querySelectorAll('#modalContent [data-ord]').length, btn = document.querySelectorAll('#modalContent [data-bs]').length; closeModal(); return { k, n, btn }; });
  ok(r.k === 'Shrine' && r.n === 6 && r.btn > 8, 'the Bastion is kept with the character; the window lists each facility\'s orders', r);
  r = await ev(async () => { const st = Bastion.state(); const t0 = st.turn; Bastion.open(); await settled(); document.querySelector('#modalContent [data-ord="5"]').value = 'gear'; document.querySelector('#modalContent [data-bs="maintain"]').click(); await settled(); const open = $('modalOverlay').style.display === 'flex'; closeModal(); return { t: st.turn - t0, open }; });
  ok(r.t === 1 && r.open, 'Maintain from the window takes a turn and reopens it', r);

  r = await ev(() => { TT.lv(5); switchMember(TT.bram, true); TT.lv(5); return true; });
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
