// Counterspell against a monster's spell (js/counterspell.js). Run: node tests/counterspell.test.js
//   1. countering a monster's spell      2. the save succeeds, saying no, when it is not possible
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

  // ---------- catalogue ----------
  let r = await ev(() => ({ n: Gear.LIST.length, rope: Gear.find('rope'), plate: Gear.find('Plate Armor +1'), mith: Gear.find('Mithral Plate Armor'), arrows: Gear.find('Arrows'), ls: Gear.find('longsword'), torch: Gear.find('Torches'), none: Gear.find('Vorpal Gizmo'), lb: Gear.lineLb({ name: 'Arrows', qty: 40 }), pen: Gear.find('Ink Pen') }));
  ok(r.n > 150, 'the catalogue holds the SRD equipment', r.n);
  ok(r.rope && r.rope.lb === 5 && r.rope.cp === 100, 'Rope: 5 lb, 1 GP', r.rope);
  ok(r.plate && r.plate.name === 'Plate Armor' && r.plate.lb === 65, '"Plate Armor +1" weighs as Plate Armor', r.plate && r.plate.name);
  ok(r.mith && r.mith.name === 'Plate Armor', 'Mithral Plate Armor is found through the armor list', r.mith && r.mith.name);
  ok(r.arrows && r.arrows.per === 20 && r.lb === 2, '40 Arrows weigh 2 lb (1 lb per 20)', r.lb);
  ok(r.ls && r.ls.lb === 3 && r.ls.cp === 1500, 'Longsword: 3 lb, 15 GP', r.ls);
  ok(r.torch && r.torch.name === 'Torch', 'plural names are found', r.torch && r.torch.name);
  ok(r.none === null, 'unknown items have no weight', r.none);
  ok(r.pen && r.pen.cp === 2, 'Ink Pen costs 2 CP', r.pen);

  // ---------- load and capacity ----------
  r = await ev(() => {
    ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { $(`cur-${c}`).value = 0; }); $('cur-gp').value = 100;
    S.inventory = [{ id: 'a', name: 'Rope', qty: 2 }, { id: 'b', name: 'Mystery Orb', qty: 1 }]; S.weapons = [{ name: 'Longsword' }];
    const L = Gear.load(S); return { lb: L.lb, coins: L.coins, unknown: L.unknown, carry: L.carry, drag: L.drag };
  });
  ok(r.lb === 15 && r.coins === 2, 'load counts items, weapons on the sheet and coins (50 to the pound)', r);
  ok(r.unknown.length === 1 && r.unknown[0] === 'Mystery Orb', 'items the list does not know are named', r.unknown);
  ok(r.carry === 240 && r.drag === 480, 'STR 16 carries 240 lb and drags 480 lb', r);
  r = await ev(() => { const base = FX.speed(); S.inventory.push({ id: 'c', name: 'Plate Armor', qty: 4 }); const heavy = FX.speed(); S.inventory.push({ id: 'd', name: 'Plate Armor', qty: 4 }); const drag = FX.speed(); S.inventory = S.inventory.filter(i => i.name !== 'Plate Armor'); return { base, heavy, drag, after: FX.speed() }; });
  ok(r.base === 30 && r.heavy === 5 && r.drag === 0 && r.after === 30, 'over capacity: Speed 5; over the drag limit: Speed 0', r);
  r = await ev(() => {
    const race = $('charRace').value; $('charRace').value = 'Goliath'; const g = Gear.load(S).carry;
    $('charRace').value = 'Halfling'; const h = Gear.load(S).carry; $('charRace').value = 'Gnome'; const gn = Gear.load(S).carry; $('charRace').value = race; return { g, h, gn };
  });
  ok(r.g === 480 && r.h === 240 && r.gn === 240, 'Powerful Build (Goliath) doubles it; Small carries as Medium', r);
  r = await ev(() => { const m = P.members.find(x => x.id === TT.cora); const was = m.data.inventory; m.data.inventory = [{ id: 'y', name: 'Plate Armor', qty: 4 }]; const a = FX.speedOf(TT.cora); m.data.inventory = was; return { a, b: FX.speedOf(TT.cora) }; });
  ok(r.a === 5 && r.b === 30, 'a party member over capacity moves 5 ft too', r);

  // ---------- in a fight ----------
  r = await ev(() => { TT.fight(['Goblin'], 30); S.inventory.push({ id: 'h', name: 'Plate Armor', qty: 4 }); Battle.render && Battle.render(); const s = Battle.speedNow(); S.inventory = S.inventory.filter(i => i.id !== 'h'); const t = Battle.speedNow(); endCombat(); return { s, t }; });
  ok(r.s === 5 && r.t === 30, 'the battle map uses the capped Speed', r);

  // ---------- buying and selling ----------
  r = await ev(() => {
    ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { $(`cur-${c}`).value = 0; }); $('cur-gp').value = 2; S.inventory = [];
    const m = TT.mark(); const a = Gear.buy('Rope'); const g1 = +$('cur-gp').value;
    const b = Gear.buy('Arrows'); const line = S.inventory.find(i => i.name === 'Arrows');
    const c = Gear.buy('Plate Armor'); const purse = ['gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value);
    return { a, g1, b, arrows: line && line.qty, c, purse, rope: (S.inventory.find(i => i.name === 'Rope') || {}).qty, log: TT.log(m) };
  });
  ok(r.a && r.g1 === 1 && r.rope === 1, 'buying Rope pays 1 GP and adds it', r);
  ok(r.b && r.arrows === 20 && r.purse[0] === 0 && r.purse[1] === 0 && r.purse[2] === 0, 'Arrows come 20 to the bundle for 1 GP', r);
  ok(r.c === false && /can't afford/.test(r.log), 'a purchase the purse cannot cover is refused', r.log);
  r = await ev(() => {
    $('cur-gp').value = 0; $('cur-sp').value = 0; $('cur-cp').value = 0; $('cur-pp').value = 1;
    Gear.buy('Torch'); const after = ['pp', 'gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value);
    const rope = S.inventory.find(i => i.name === 'Rope'); Gear.sell(rope.id, 1); const sold = ['pp', 'gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value);
    const ar = S.inventory.find(i => i.name === 'Arrows'); const p = Gear.sellPrice(ar, 10);
    return { after, sold, gone: !S.inventory.some(i => i.name === 'Rope'), p, worth: Gear.price(1234) };
  });
  ok(r.after.join() === '0,9,9,9', 'paying 1 CP from a Platinum piece gives the change in Gold, Silver and Copper', r.after);
  ok(r.sold.join() === '0,9,14,9' && r.gone, 'selling Rope gives half its price and removes it', r);
  ok(r.p === 25, '10 of 20 Arrows sell for 25 CP (half of 1 GP a bundle)', r.p);
  ok(r.worth === '12 GP 3 SP 4 CP', 'prices read in GP, SP and CP', r.worth);

  // ---------- the Inventory panel ----------
  r = await ev(async () => {
    showTab('character'); renderInventory(); fillItemNames(); const box = $('gearLoad'), dl = $('itemNames');
    const opts = dl ? [...dl.options].map(o => o.value) : [];
    Gear.shop(); await settled(); const buyRows = document.querySelectorAll('#modalContent [data-buy]').length;
    $('shopQ').value = 'rope'; $('shopQ').oninput(); await settled(); const q = document.querySelectorAll('#modalContent [data-buy]').length;
    const before = S.inventory.length; document.querySelector('#modalContent [data-buy]').click(); await settled();
    $('shopSell').click(); await settled(); const sells = document.querySelectorAll('#modalContent [data-sell]').length; closeModal();
    return { box: box && box.textContent, lb: document.querySelectorAll('#inventoryList .gear-lb').length, rope: opts.includes('Rope'), buyRows, q, sells, bought: S.inventory.length >= before };
  });
  ok(r.box && /⚖️/.test(r.box) && /Shop/.test(r.box), 'the Inventory panel shows the load and a Shop button', r.box);
  ok(r.lb >= 1, 'each known item shows its weight', r.lb);
  ok(r.rope, 'the Item Name box suggests the equipment list', r.rope);
  ok(r.buyRows > 10 && r.q >= 1 && r.q < 5, 'the shop lists and searches the equipment', r);
  ok(r.sells >= 1, 'the Sell tab lists what can be sold', r.sells);
  r = await ev(() => { saveNow && saveNow(); const k = JSON.stringify(gatherCharData({ log: false })); return { arrows: /Arrows/.test(k) }; });
  ok(r.arrows, 'bought items are saved with the character', r);

  console.log(errs.length ? errs.join('\n') : 'no page errors'); console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
