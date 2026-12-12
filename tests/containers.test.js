// Containers: what a Backpack, Sack or Bag of Holding holds (js/gear.js). Run: node tests/containers.test.js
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
    applyCharData(Object.assign(TT.hero('Mira', 'Wizard', 5), { spellAbility: 'int', stats: { str: 10, dex: 12, con: 14, int: 16, wis: 10, cha: 10 } })); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.mira, TT.cora] = P.members.map(m => m.id); TT.bram = TT.mira; switchMember(TT.mira, true);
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

  let r = await ev(() => {
    switchMember(TT.mira, true); S.inventory = []; S.weapons = []; ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { $(`cur-${c}`).value = 0; });
    const give = (name, qty) => { const l = { id: newId(), name, qty: qty || 1 }; S.inventory.push(l); return l; };
    const out = {}, lb = () => Math.round(Gear.load(S).lb * 100) / 100;
    const pack = give('Backpack'), rope = give('Rope'), bag = give('Bag of Holding'), plate = give('Plate Armor'), hole = give('Portable Hole'), pouch = give('Pouch');
    plate.worn = false;
    out.base = lb();                                                        // 5 + 5 + 5 + 65 + 0 + 1
    out.rope = Gear.putIn(rope.id, pack.id) && lb();                         // still counted
    out.held = Gear.held(pack);
    out.plate = Gear.putIn(plate.id, pack.id);                              // 65 lb > 30
    out.bagPlate = Gear.putIn(plate.id, bag.id) && lb();                    // gone from the load
    out.bagIn = Gear.putIn(bag.id, pack.id);                                // 5 + 5 = 10 lb in the pack
    out.packHeld = Gear.held(pack); out.lb2 = lb();
    out.gate = Gear.putIn(hole.id, bag.id); out.gate2 = Gear.putIn(bag.id, hole.id);
    out.cycle = Gear.putIn(pack.id, pouch.id) && Gear.putIn(pouch.id, pack.id);
    out.out = Gear.putIn(plate.id, '') && lb();
    plate.worn = true; out.worn = Gear.putIn(plate.id, bag.id);
    const heavy = give('Chain Mail', 10); out.over = Gear.putIn(heavy.id, bag.id);  // 550 lb > 500
    const sack = give('Sack'); Gear.putIn(sack.id, bag.id); const before = lb(); removeItem(bag.id); out.orphan = Math.round((lb() - before) * 10) / 10;   // -5 lb of bag, +0.5 lb of loose sack
    renderInventory(); out.ui = document.querySelectorAll('#inventoryList .gear-in').length > 0 && /📦/.test($('inventoryList').textContent);
    out.saved = gatherCharData({ log: false }).inventory.some(i => i.in != null);
    return out;
  });
  ok(r.base === 81, 'a Bag of Holding weighs 5 lb and a Portable Hole nothing', r.base);
  ok(r.rope === 81 && r.held === 5, 'Rope in a Backpack still counts toward the load (5 lb held)', r);
  ok(r.plate === false, 'Plate Armor (65 lb) does not fit in a Backpack (30 lb)', r.plate);
  ok(r.bagPlate === 16, 'in a Bag of Holding, Plate Armor adds no weight', r.bagPlate);
  ok(r.bagIn && r.packHeld === 10 && r.lb2 === 16, 'the Bag of Holding in the Backpack: 5 lb of bag, none of its contents', r);
  ok(r.gate === false && r.gate2 === false, 'a Portable Hole and a Bag of Holding can\'t go into each other', r);
  ok(r.cycle === false, 'a container can\'t go into something it holds', r.cycle);
  ok(r.out === 81, 'taken out, the armor counts again', r.out);
  ok(r.worn === false && r.over === false, 'worn armor can\'t be put away; over 500 lb doesn\'t fit the bag', r);
  ok(r.orphan === -4.5, 'when a container is removed, what it held is loose again', r.orphan);
  ok(r.ui && r.saved, 'the Inventory offers the choice and shows what a container holds; it is saved', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
