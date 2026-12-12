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

  const reset = () => ev(() => { if (S.combat.active) endCombat(); P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.exhaustion = 0; S.inventory = []; if (S.fx) { delete S.fx.haz; delete S.fx.aff; } hpChanged(true); }); switchMember(TT.bram, true); delete P.travel; });
  const exhOf = id => ev(i => { const s = P.activeId; switchMember(i, true); const x = S.exhaustion; const h = JSON.parse(JSON.stringify((S.fx || {}).haz || {})); switchMember(s, true); return { x, h }; }, id);
  await reset();
  let r = await ev(() => { const t = Travel.state(); return { terrain: t.terrain, n: Object.keys(Travel.TERRAIN).length, order: Travel.order().length }; });
  ok(r.terrain === 'forest' && r.n === 11 && r.order === 2, 'the 11 terrains of the Travel Terrain table; the party in marching order', r);

  // ---------- foraging ----------
  r = await ev(() => { const m = TT.mark(); TT.rig(0.99); const a = Travel.forage([TT.bram, TT.cora]); TT.rig(null); return { a, st: JSON.parse(JSON.stringify(Travel.state())), active: P.activeId === TT.bram, log: TT.log(m) }; });
  ok(r.a.food === 12 && r.a.water === 12 && r.st.food === 12 && r.st.water === 12, 'two foragers, each 1d6 + WIS (6 + 0) pounds of food and gallons of water', r.a);
  ok(/Survival\) DC 10/.test(r.log) && r.active, 'the Forest Foraging DC is 10; the sheet comes back to the character on screen', r.active);
  r = await ev(() => { Travel.state().terrain = 'desert'; const m = TT.mark(); TT.rig(0.01); const a = Travel.forage([TT.bram]); TT.rig(null); return { a, log: TT.log(m) }; });
  ok(r.a.food === 0 && /DC 20/.test(r.log) && /finds nothing/.test(r.log), 'a failure in the Desert (DC 20) finds nothing', r);

  // ---------- navigation and long days ----------
  r = await ev(() => { Travel.state().terrain = 'forest'; const m = TT.mark(); TT.rig(0.01); const a = Travel.navigate(TT.bram, false); TT.rig(null); return { a, log: TT.log(m) }; });
  ok(r.a === false && /DC 15/.test(r.log) && /goes off course/.test(r.log) && /% longer/.test(r.log), 'navigation in a Forest: DC 15; a failure goes off course, 1d6 × 10% longer', r);
  r = await ev(() => { const m = TT.mark(); TT.rig(0.99); const a = Travel.navigate(TT.bram, true); TT.rig(null); return { a, log: TT.log(m) }; });
  ok(r.a === true && /Advantage/.test(r.log), "another member's help gives Advantage", r.log);
  r = await ev(() => { Travel.state().pace = 'fast'; const m = TT.mark(); TT.rig(0.99); Travel.navigate(TT.bram, false); TT.rig(null); Travel.state().pace = 'normal'; return TT.log(m); });
  ok(/Disadvantage/.test(r), 'a Fast pace gives Disadvantage on navigation', r);
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); const g = Travel.longDay(2); TT.rig(null); return { g, log: TT.log(m) }; });
  ok(r.g.join() === '2,2' && /DC 11/.test(r.log) && /DC 12/.test(r.log), 'two hours past 8: DC 11 then DC 12 Constitution saves, 1 Exhaustion each failure', r);
  await reset();

  // ---------- day's end ----------
  r = await ev(() => {
    const st = Travel.state(); st.food = 3; st.water = 1.5;
    S.inventory = [{ id: 'ra', name: 'Rations', qty: 2 }, { id: 'ws', name: 'Waterskin', qty: 2 }];
    const m = TT.mark(); const out = Travel.endDay();
    return { out, st: JSON.parse(JSON.stringify(st)), inv: JSON.parse(JSON.stringify(S.inventory)), log: TT.log(m) };
  });
  ok(r.out[0].food === 1 && r.out[0].water === 1 && r.out[1].food === 1 && r.out[1].water === 0.5, 'each eats 1 lb and drinks 1 gallon from the stores (3 lb, 1.5 gallons): the second gets the last half gallon', r.out);
  ok(r.st.food === 1 && r.st.water === 0, 'the stores are used first', r.st);
  ok(r.inv.find(i => i.name === 'Rations').qty === 2 && r.inv.find(i => i.name === 'Waterskin').qty === 2, "Bram's own Rations and Waterskins are untouched while the stores last", r.inv);
  r = await ev(() => {
    const st = Travel.state(); st.food = 0; st.water = 0;
    S.inventory = [{ id: 'ra', name: 'Rations', qty: 2 }, { id: 'ws', name: 'Waterskin', qty: 2 }];
    const m = TT.mark(); const out = Travel.endDay(); return { out, inv: JSON.parse(JSON.stringify(S.inventory)), log: TT.log(m) };
  });
  const cora = await exhOf((await ev(() => TT.cora)));
  ok(r.out[0].food === 1 && r.out[0].water === 1 && r.inv.find(i => i.name === 'Rations').qty === 1 && r.inv.find(i => i.name === 'Waterskin (empty)').qty === 2 && !r.inv.some(i => i.name === 'Waterskin'), "with empty stores: a Ration and two Waterskins of one's own", r.inv);
  ok(cora.x === 1 && cora.h.thirst === 1 && cora.h.noFood === 1, 'a member with nothing: Dehydration (1 Exhaustion) and a day without food', cora);
  r = await ev(() => { const n = Travel.refill(); return { n, inv: JSON.parse(JSON.stringify(S.inventory)) }; });
  ok(r.n === 2 && r.inv.find(i => i.name === 'Waterskin').qty === 2 && !r.inv.some(i => i.name === 'Waterskin (empty)'), 'refilling turns empty Waterskins back into full ones', r);
  r = await ev(() => { TT.rig(0.01); Afflictions.expose('plague', { noSave: true }); TT.rig(null); const on = Afflictions.state().plague.onset; Travel.state().food = 9; Travel.state().water = 9; Travel.endDay(); return { on, after: Afflictions.state().plague.onset }; });
  ok(r.on === 1 && r.after === undefined, "day's end is also the dawn for curses and contagions", r);

  // ---------- marching order, fights, the window, saving ----------
  r = await ev(async () => {
    Travel.move(TT.cora, -1); const front = Travel.front(); Traps.open('pit'); await settled();
    const checked = [...document.querySelectorAll('#modalContent [data-trapwho]')].filter(x => x.checked).map(x => x.dataset.trapwho); closeModal();
    TT.fight(['Goblin Warrior'], 60); const m = TT.mark(); const f = Travel.forage([TT.bram]); endCombat();
    Travel.open(); await settled(); const btns = document.querySelectorAll('#modalContent button').length; $('trTerrain').value = 'mountain'; $('trTerrain').onchange(); await settled(); const t = $('modalContent').textContent; closeModal();
    saveNow(); const saved = JSON.parse(localStorage.getItem(PARTY_KEY)).travel;
    return { front: front === TT.cora, checked, cora: String(TT.cora), f, log: TT.log(m), btns, mtn: /Foraging DC 20/.test(t) && /Slow/.test(t), saved: saved && saved.terrain, ex: FX.extraActions().some(x => x.id === 'fx:Travel') };
  });
  ok(r.front && r.checked.length === 1 && r.checked[0] === r.cora, 'the front of the marching order is the one a trap is sprung on by default', r);
  ok(r.f === null && /not during a fight/.test(r.log), 'no foraging during a fight', r.log);
  ok(r.btns >= 8 && r.mtn, 'the 🧭 window shows the terrain row (Mountain: Slow, Foraging DC 20)', r);
  ok(r.saved === 'mountain' && r.ex, 'the journey is saved with the party; the 🧭 Travel button is among the character\'s buttons', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
