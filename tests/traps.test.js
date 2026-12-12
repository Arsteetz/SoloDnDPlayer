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

  const hp = () => ev(() => parseInt($('charHP').value));
  const reset = () => ev(() => { if (S.combat.active) endCombat(); P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; hpChanged(true); }); switchMember(TT.bram, true); });
  await reset();
  let r = await ev(() => [1, 4, 5, 10, 11, 16, 17, 20].map(Traps.tier).join());
  ok(r === '0,0,1,1,2,2,3,3', 'tiers follow the levels 1-4, 5-10, 11-16 and 17-20', r);
  ok(await ev(() => Object.keys(Traps.LIST).length) === 8, 'the eight DMG sample traps');

  // ---------- saves and damage ----------
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); Traps.spring('roof', 1, [TT.bram]); TT.rig(null); return { hp: parseInt($('charHP').value), log: TT.log(m) }; });
  ok(r.hp === 56 && /DC 15 Dexterity save/.test(r.log) && /FAIL/.test(r.log), 'Collapsing Roof at levels 5-10: DC 15, 4d10 (all 1s = 4) on a failure', r);
  ok(/Difficult Terrain/.test(r.log), 'its rubble note is logged', r.log);
  await reset();
  r = await ev(() => { Traps.reset('roof'); TT.rig(0.99); Traps.spring('roof', 0, [TT.bram]); TT.rig(null); return parseInt($('charHP').value); });
  ok(r === 50, 'a success halves it: 2d10 (20) becomes 10', r);
  await reset();
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); Traps.spring('pit', 1, [TT.bram, TT.cora]); TT.rig(null); const b = parseInt($('charHP').value); switchMember(TT.cora, true); const c = parseInt($('charHP').value); switchMember(TT.bram, true); return { b, c, log: TT.log(m) }; });
  ok(r.b === 57 && r.c === 57 && !/Save/.test(r.log) && /30-foot fall/.test(r.log), 'a Hidden Pit has no save: a 30-foot fall, 3d6 to each', r);
  await reset();
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); Traps.spring('darts', 0, [TT.bram]); TT.rig(null); return { hp: parseInt($('charHP').value), log: TT.log(m) }; });
  ok(r.hp === 60 && /struck by 1 dart/.test(r.log) && /Resistance to poison/i.test(r.log), "Poisoned Darts: 1 dart for 1 Poison, halved to 0 by the Dwarf's resistance", r);
  await reset();
  r = await ev(() => { TT.rig(0.01); Traps.spring('stone', 2, [TT.bram]); TT.rig(null); return { hp: parseInt($('charHP').value), prone: !!S.conditions.prone }; });
  ok(r.hp === 50 && r.prone, 'Rolling Stone: 10d10 and Prone on a failure', r);
  await reset();
  r = await ev(() => { TT.rig(0.01); Traps.spring('spiked', 0, [TT.bram]); TT.rig(null); return parseInt($('charHP').value); });
  ok(r === 57, 'Spiked Pit: 1d6 Bludgeoning plus 2d8 Piercing', r);

  // ---------- the net ----------
  await reset();
  r = await ev(() => {
    TT.rig(0.01); Traps.spring('net', 1, [TT.bram, TT.cora]); TT.rig(null);
    const b = S.conditions.restrained; const ex = FX.extraActions().find(x => x.id === 'fx:Escape the net');
    const cora = (P.members.find(m => m.id === TT.cora).data.conditions || {}).restrained;
    const m = TT.mark(); TT.rig(0.99); const got = Traps.escape(); TT.rig(null);
    return { b: b && b.source, dc: b && b.trapDC, ex: ex && ex.text, cora: cora && cora.source, got, after: !!S.conditions.restrained, gone: !FX.extraActions().some(x => x.id === 'fx:Escape the net'), log: TT.log(m) };
  });
  ok(r.b === 'Falling Net' && r.cora === 'Falling Net', 'the Falling Net restrains each one who fails', r);
  ok(r.dc === 12 && /DC 12/.test(r.ex || ''), 'an "Escape the net" button with the net\'s DC (12 at levels 5-10)', r.ex);
  ok(r.got && !r.after && r.gone && /Athletics/.test(r.log), 'a successful Athletics check frees the character', r);

  // ---------- finding and disarming ----------
  await reset();
  r = await ev(() => {
    TT.fight(['Goblin Warrior'], 30); const m = TT.mark(); TT.rig(0.99);
    const a = Traps.search('statue', 0); const act = Battle.turn().action; const b = Traps.search('statue', 0); TT.rig(null); endCombat();
    return { a, act, b, log: TT.log(m) };
  });
  ok(r.a === true && /Found: the pressure plate/.test(r.log), 'a Search finds the Fire-Casting Statue plate', r.log);
  ok(r.act === true && r.b === null && /no action left/.test(r.log), 'in a fight it is the Search action', r);
  r = await ev(() => { const m = TT.mark(); S.inventory = [{ id: 'sp', name: 'Spikes, Iron', qty: 2 }]; const a = Traps.disarm('pit', 0); const q = (S.inventory.find(i => i.id === 'sp') || {}).qty; return { a, q, log: TT.log(m) }; });
  ok(r.a && r.q === 1 && /wedges an Iron Spike/.test(r.log), 'an Iron Spike from the Inventory holds the pit shut', r);
  await reset();
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); const a = Traps.disarm('needle', 0); TT.rig(null); return { a, poisoned: !!S.conditions.poisoned, hp: parseInt($('charHP').value), log: TT.log(m) }; });
  ok(r.a === false && r.poisoned && /springs the trap/.test(r.log), 'a failed disarm springs the Poisoned Needle: Poisoned', r);
  ok(r.hp === 60, '1d10 Poison (1) halved by Dwarven Resilience to 0', r.hp);
  await reset();
  r = await ev(() => { TT.rig(0.99); const a = Traps.disarm('needle', 0); TT.rig(null); return { a, poisoned: !!S.conditions.poisoned }; });
  ok(r.a === true && !r.poisoned, 'a DC 15 Sleight of Hand check disarms it', r);

  // ---------- the window ----------
  r = await ev(async () => {
    const ex = FX.extraActions().some(x => x.id === 'fx:Traps');
    Traps.reset(); Traps.open('stone'); await settled(); const txt = $('modalContent').textContent; const boxes = document.querySelectorAll('#modalContent [data-trapwho]:not([data-trapwho^="e:"])').length;
    $('trapKey').value = 'net'; $('trapKey').onchange(); await settled(); const net = $('modalContent').textContent;
    $('trapTier').value = '3'; $('trapTier').onchange(); await settled(); const net3 = $('modalContent').textContent;
    document.querySelectorAll('#modalContent [data-trapwho]').forEach(x => { x.checked = false; }); TT.rig(0.99); $('trapSpring').click(); TT.rig(null);
    return { ex, slow: /Slow the stone/.test(txt), boxes, net: /DC 12 Dexterity/.test(net), net3: /DC 16 Dexterity/.test(net3), open: $('modalOverlay').style.display };
  });
  ok(r.ex, 'a 🪤 Traps button is among the character\'s buttons', r.ex);
  ok(r.slow && r.boxes === 2, 'the window offers Slow the stone and each party member', r);
  ok(r.net && r.net3, 'picking a trap and a tier redraws it', r);
  ok(r.open !== 'flex', 'springing closes the window', r.open);

  // ---------- foes, resetting ----------
  r = await ev(() => {
    Traps.reset(); const out = {}; if (S.combat.active) endCombat(); S.enemies = [];
    const g = TT.foe('Ogre', 200), h = TT.foe('Goblin Warrior', 200); const m = TT.mark();
    TT.rig(0.01); Traps.spring('net', 0, ['e:' + g.id, 'e:' + h.id]); TT.rig(null);
    out.net = !!(h.conditions || {}).restrained && /Ogre/.test(TT.log(m));
    out.spent = Traps.state('net').spent && Traps.spring('net', 0, [TT.bram]) === false;
    Traps.reset('net'); out.again = !Traps.state('net').spent;
    const hp0 = g.hp; TT.rig(0.01); Traps.spring('pit', 1, ['e:' + g.id]); TT.rig(null); out.pit = g.hp < hp0;
    let n = 0; for (let i = 0; i < 6; i++) { TT.rig(0.99); if (Traps.spring('darts', 0, ['e:' + h.id])) n++; TT.rig(null); }
    out.darts = n; out.dartsLeft = Traps.state('darts').resetsLeft;
    let k = 0; for (let i = 0; i < 6; i++) { TT.rig(0.99); if (Traps.spring('statue', 0, ['e:' + h.id])) k++; TT.rig(null); } out.statue = k;
    S.inventory = [{ id: 'sp2', name: 'Spikes, Iron', qty: 1 }]; Traps.reset('pit'); Traps.disarm('pit', 0); out.disarmed = Traps.state('pit').disarmed && Traps.spring('pit', 0, [TT.bram]) === false;
    Traps.open('pit'); out.ui = /disarmed/.test($('modalContent').textContent) && $('trapSpring').disabled && document.querySelectorAll('#modalContent [data-trapwho^="e:"]').length === 2; $('trapNew').click(); out.newT = !$('trapSpring').disabled; closeModal();
    Traps.reset(); return out;
  });
  ok(r.net, 'a foe makes its own save: the Goblin under the net is Restrained, the Ogre is named in the log', r);
  ok(r.spent && r.again, 'a sprung net is spent until "New trap"', r);
  ok(r.pit, 'a foe falls into the pit and takes the damage', r.pit);
  ok(r.darts === 4 && r.dartsLeft === 0, 'Poisoned Darts reset three times: four volleys, then spent', r);
  ok(r.statue === 6, 'the Fire-Casting Statue resets every turn', r.statue);
  ok(r.disarmed && r.ui && r.newT, 'a disarmed trap can\'t be sprung; the window shows the state, foes, and New trap', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
