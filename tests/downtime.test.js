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

  const purse = (gp, id) => ev((g, i) => { const s = P.activeId; if (i) switchMember(i, true); ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { $(`cur-${c}`).value = 0; }); $('cur-gp').value = g; saveData(); if (i) switchMember(s, true); }, gp, id || null);
  const coins = id => ev(i => { const s = P.activeId; if (i) switchMember(i, true); const o = ['gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value); if (i) switchMember(s, true); return o.join(); }, id || null);
  const ids = await ev(() => [TT.bram, TT.cora]);
  await purse(100, ids[0]); await purse(1, ids[1]);
  let r = await ev(() => { const m = TT.mark(); const out = Downtime.lifestyle('comfortable', 7, [TT.bram, TT.cora]); return { out, life: S.fx.lifestyle, active: P.activeId === TT.bram, log: TT.log(m) }; });
  ok(r.out.join() === 'true,false' && r.life === 'comfortable' && r.active, 'a week of Comfortable (2 GP a day) for each from their own purse; one who cannot pay is named', r);
  ok(/Cora can't afford 7 days of a Comfortable lifestyle \(14 GP\)/.test(r.log), 'the refusal says what it costs', r.log);
  ok(await coins(ids[0]) === '86,0,0' && await coins(ids[1]) === '1,0,0', 'Bram paid 14 GP; Cora paid nothing');
  r = await ev(() => { const m = TT.mark(); Downtime.lifestyle('wretched', 3, [TT.cora]); return TT.log(m); });
  ok(/free: chance and charity/.test(r), 'Wretched is free', r);
  r = await ev(() => { Downtime.buy('ale', 3); Downtime.buy('innModest', 1); return ['gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value).join(); });
  ok(r === '85,3,8', 'three ales (12 CP) and a modest inn night (5 SP), with change', r);
  r = await ev(() => { const m = TT.mark(); Downtime.service('skilled', 2, 3); Downtime.service('ship', 50); return { c: ['gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value).join(), log: TT.log(m) }; });
  ok(r.c === '68,3,8' && /2 skilled hirelings for 3 days/.test(r.log) && /Ship's passage \(50 miles\)/.test(r.log), 'two skilled hirelings for 3 days (12 GP) and 50 miles of passage (5 GP)', r);

  await purse(1000);
  r = await ev(() => { const m = TT.mark(); const a = Downtime.spellcasting('Raise Dead'); return { a, gp: +$('cur-gp').value, log: TT.log(m) }; });
  ok(r.a === false && r.gp === 1000 && /can't afford a casting of Raise Dead \(2,500 GP\)/.test(r.log), 'a purse of 1,000 GP cannot pay for Raise Dead (2,500 GP with its diamond)', r);
  await purse(3000);
  r = await ev(() => { const m = TT.mark(); const a = Downtime.spellcasting('Raise Dead'); return { a, gp: +$('cur-gp').value, log: TT.log(m) }; });
  ok(r.a && r.gp === 500 && /plus 500 GP of components/.test(r.log) && /town or city only/.test(r.log), 'Raise Dead costs 2,000 GP plus its 500 GP diamond, in a town or city', r);
  r = await ev(() => { TT.rig(0.01); Afflictions.expose('possession'); TT.rig(null); const m = TT.mark(); Downtime.spellcasting('Remove Curse'); return { gone: !Afflictions.state().possession, gp: +$('cur-gp').value, log: TT.log(m) }; });
  ok(r.gone && r.gp === 200, 'a paid Remove Curse (300 GP) ends Demonic Possession', r);
  r = await ev(() => { const m = TT.mark(); const a = Downtime.spellcasting('Not A Spell'); return { a, log: TT.log(m) }; });
  ok(r.a === false && /isn't a spell/.test(r.log), 'an unknown spell is refused', r);
  r = await ev(() => { const m = TT.mark(); const a = Downtime.train(6); return { a, gp: +$('cur-gp').value, log: TT.log(m), t: Downtime.training(17) }; });
  ok(r.a && r.gp === 160 && /20 days/.test(r.log) && r.t.days === 40 && r.t.cp === 8000, 'training for level 6: 20 days and 40 GP (level 17: 40 days, 80 GP)', r);
  r = await ev(() => { TT.fight(['Goblin Warrior'], 60); const m = TT.mark(); const a = Downtime.lifestyle('modest', 1); endCombat(); return { a, log: TT.log(m) }; });
  ok(r.a === null && /not during a fight/.test(r.log), 'no lifestyle bookkeeping during a fight', r);
  r = await ev(async () => {
    Downtime.open(); await settled(); const n = document.querySelectorAll('#modalContent button').length; const spells = document.querySelectorAll('#dtSpells option').length;
    $('dtSvc').value = 'coach'; $('dtSvc').onchange(); const hid = $('dtSvcDays').style.display; $('dtSvc').value = 'untrained'; $('dtSvc').onchange(); const shown = $('dtSvcDays').style.display;
    $('dtGood').value = 'bread'; $('dtGoodN').value = 5; $('dtGoodGo').click(); await settled();
    return { n, spells, hid, shown, closed: $('modalOverlay').style.display !== 'flex', gp: ['gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value).join(), ex: FX.extraActions().some(x => x.id === 'fx:Downtime') };
  });
  ok(r.n === 5 && r.spells > 300 && r.hid === 'none' && r.shown === '', 'the 🏠 window: five sections, the spell list, days only for hirelings', r);
  ok(r.closed && r.gp === '159,9,0', 'buying from the window pays (5 loaves, 10 CP)', r.gp);
  ok(r.ex, 'the 🏠 Downtime button is among the character\'s buttons', r.ex);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
