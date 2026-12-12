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

  const reset = () => ev(() => { if (S.combat.active) endCombat(); delete P.chase; P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.exhaustion = 0; hpChanged(true); }); switchMember(TT.bram, true); S.enemies = []; });
  await reset();
  let r = await ev(() => { TT.fight(['Goblin Warrior'], 60); const m = TT.mark(); const c = Chase.start({ foes: [S.enemies[0].id], flee: true }); endCombat(); return { c, log: TT.log(m) }; });
  ok(r.c === null && /End the fight first/.test(r.log), 'a chase is not started during a fight', r.log);
  await reset();

  // ---------- escaping ----------
  r = await ev(() => {
    const g = TT.foe('Goblin Warrior', 10); g.fled = true; const m = TT.mark(); TT.rig(0.99);
    const c = Chase.start({ foes: [g.id], flee: false, distance: 60, where: 'wild' }); const order = c.list.map(p => p.name + ':' + p.free);
    Chase.round(true); TT.rig(null);
    return { order, chase: !!P.chase, fled: !!g.fled, log: TT.log(m) };
  });
  ok(r.order.length === 3 && r.order.includes('Goblin Warrior:3') && r.order.includes('Bram:5'), 'everyone rolls Initiative; free Dashes are 3 + CON modifier', r.order);
  ok(/dashes 60 feet/.test(r.log), 'each participant Dashes: twice its Speed', r.log);
  ok(/escapes/.test(r.log) && /Passive Perception 10/.test(r.log) && !r.chase && r.fled, "out of sight, the goblin's Stealth (26) beats the best Passive Perception (10): it escapes and the chase ends", r);
  await reset();

  // ---------- catching ----------
  r = await ev(() => {
    const g = TT.foe('Goblin Warrior', 10); g.fled = true; g.speed = { walk: 20 }; TT.rig(0.99);
    Chase.start({ foes: [g.id], flee: false, distance: 60, where: 'urban' }); const m = TT.mark();
    let k = 0; while (P.chase && k < 6) { Chase.round(false); k++; } TT.rig(null);
    return { k, fled: !!g.fled, chase: !!P.chase, log: TT.log(m) };
  });
  ok(r.k === 3 && /catches Goblin Warrior/.test(r.log) && !r.chase, 'Dashing 60 feet a round against 40, the party catches the goblin in round 3', r);
  ok(!r.fled && /no escape this round/.test(r.log), "a caught foe is back in play; in the pursuer's sight there is no escape", r);
  await reset();

  // ---------- extra Dashes and complications ----------
  r = await ev(() => {
    const g = TT.foe('Goblin Warrior', 100); TT.rig(0.01);
    Chase.start({ foes: [g.id], flee: true, distance: 200, where: 'wild' }); const m = TT.mark();
    for (let k = 0; k < 6; k++) Chase.round(false);
    const gp = P.chase.list.find(p => p.kind === 'foe'); TT.rig(null);
    const ex = {}; P.members.forEach(mm => { switchMember(mm.id, true); ex[mm.id] = S.exhaustion; }); switchMember(TT.bram, true);
    Chase.end();
    return { gexh: gp.exh, ex, log: TT.log(m) };
  });
  ok(r.gexh === 3 && /Dash 4: 1 Exhaustion level \(Speed -5\)/.test(r.log), 'Dashes past the free three: a failed DC 10 Constitution save is 1 Exhaustion level each (the goblin slows)', r.gexh);
  ok(Object.values(r.ex).every(x => x === 1), 'the party, with 5 free Dashes, gains a level on the sixth', r.ex);
  ok(/Swarm of Insects/.test(r.log) && /waits for/.test(r.log), 'a complication roll hits the next participant (1 in the wilderness: a swarm, played by hand)', r.log.slice(0, 300));
  ok(/The chase ends/.test(r.log) && /Still running/.test(r.log), 'ending the chase sums it up', r.log.slice(-200));
  await reset();
  r = await ev(() => {
    const g = TT.foe('Goblin Warrior', 100); TT.rig(0.01);
    const m0 = TT.mark(); const c = Chase.start({ foes: [g.id], flee: true, distance: 200, where: "urban" }); if (!c) return TT.log(m0); c.list.forEach(p => { p.pending = [Chase.TABLES.urban[4]]; });
    const m = TT.mark(); Chase.round(false); TT.rig(null); const log = TT.log(m); Chase.end(); return log;
  });
  ok(/slippery/.test(r) && /has the Prone condition/.test(r) && /dashes 45 feet \(15 lost\)/.test(r), 'slippery ground: a failed DC 10 Dexterity save is Prone, and standing costs half the Speed', r.slice(0, 400));
  ok(/cart or another large obstacle/.test(r), 'urban complications come from the urban table', r.slice(0, 400));

  // ---------- the window ----------
  await reset();
  r = await ev(async () => {
    TT.foe('Goblin Warrior', 30); Chase.open(); await settled(); const setup = !!$('chStart'); $('chDist').value = 90; $('chStart').click(); await settled();
    const running = !!$('chOut') && P.chase && P.chase.list.find(p => p.kind === 'pc').pos === 90 && P.chase.list.find(p => p.kind === 'foe').pos === 0;
    TT.rig(0.99); $('chIn').click(); TT.rig(null); await settled(); const round = P.chase && P.chase.round; $('chEnd').click(); await settled();
    const ex = FX.extraActions().some(x => x.id === 'fx:Chase');
    return { setup, running, round, gone: !P.chase, ex };
  });
  ok(r.setup && r.running && r.round === 1 && r.gone, 'the 🏃 window sets up, runs a round and ends the chase', r);
  ok(r.ex, 'the 🏃 Chase button is among the character\'s buttons', r.ex);

  // ---------- attacking instead of Dashing, splitting up, role reversal ----------
  await reset();
  r = await ev(() => {
    const out = {}; const g = TT.foe('Goblin Warrior', 10), h = TT.foe('Goblin Warrior', 10); TT.rig(0.5);
    const c = Chase.start({ foes: [g.id, h.id], flee: false, distance: 60, where: 'wild' });
    const bram = c.list.find(x => x.kind === 'pc' && x.name === 'Bram');
    Chase.setMode(bram.id, 'act'); const m = TT.mark(); const p0 = bram.pos, d0 = bram.dashes;
    Chase.round(false);
    out.act = /Bram moves 30 feet without Dashing, to attack or cast: Goblin Warrior/.test(TT.log(m)); out.moved = bram.pos - p0; out.noDash = bram.dashes === d0; out.back = bram.mode;
    // split: the second goblin runs off as group 2, nobody follows it
    const gh = c.list.find(x => String(x.id) === String(h.id)); Chase.split(h.id, 2); const m2 = TT.mark();
    Chase.round(false); out.away = gh.state === 'escaped' && /gets away: no pursuer followed it/.test(TT.log(m2));
    // role reversal in group 1
    const gg = c.list.find(x => String(x.id) === String(g.id)), gap0 = gg.pos - Math.max(...c.list.filter(x => !x.quarry && x.state === 'in').map(x => x.pos));
    out.rev = Chase.reverse(1) && !gg.quarry && c.list.filter(x => x.kind === 'pc').every(x => x.quarry);
    out.gap = Math.min(...c.list.filter(x => x.quarry && x.state === 'in').map(x => x.pos)) - gg.pos; out.gap0 = gap0;
    Chase.open(); out.ui = !!document.querySelector('#modalContent [data-chmode]') && !!document.querySelector('#modalContent [data-chgrp]') && !!document.querySelector('#modalContent [data-chrev]') && /party flees/.test($('modalContent').textContent); closeModal();
    TT.rig(null); Chase.end(); return out;
  });
  ok(r.act && r.moved === 30 && r.noDash && r.back === 'dash', 'set to attack or cast, Bram moves his Speed once (no Dash) and the log names the foes in range', r);
  ok(r.away, 'split off with no pursuer in its group, the second goblin gets away', r.away);
  ok(r.rev && r.gap === r.gap0, 'turning the tables: the party becomes the quarry, the distance stays', r);
  ok(r.ui, 'the window offers Dash / Attack or cast, the groups, and Turn the tables', r.ui);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
