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

  const reset = () => ev(() => { if (S.combat.active) endCombat(); P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.exhaustion = 0; if (S.fx) delete S.fx.aff; hpChanged(true); }); switchMember(TT.bram, true); renderConditions(); });
  await reset();
  // ---------- catching them ----------
  let r = await ev(() => { const m = TT.mark(); TT.rig(0.99); const a = Afflictions.expose('plague'); TT.rig(0.01); const b = Afflictions.expose('plague'); TT.rig(null); return { a, b, st: JSON.parse(JSON.stringify(Afflictions.state())), log: TT.log(m) }; });
  ok(r.a === false && /DC 11/.test(r.log) && /resists Sewer Plague/.test(r.log), 'a DC 11 Constitution save resists Sewer Plague', r.log);
  ok(r.b === true && r.st.plague && r.st.plague.onset === 1, 'a failure infects; it shows in 1d4 days (1 here)', r.st);
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); Afflictions.day(); TT.rig(null); return { exh: S.exhaustion, st: JSON.parse(JSON.stringify(Afflictions.state())), log: TT.log(m) }; });
  ok(r.exh === 1 && !r.st.plague.onset && !/Sewer Plague, at dawn/.test(r.log), 'the day it shows: 1 Exhaustion level, no dawn save yet', r);
  r = await ev(() => { $('charHP').value = 30; const m = TT.mark(); TT.rig(0.5); takeLongRest(); TT.rig(null); return { hp: parseInt($('charHP').value), exh: S.exhaustion, log: TT.log(m) }; });
  ok(r.hp === 30 && r.exh === 1 && /restores no Hit Points/.test(r.log), 'Restlessness: a Long Rest restores no Hit Points and removes no Exhaustion', r);
  r = await ev(async () => { $('charHP').value = 30; S.hitDiceUsed = 0; TT.rig(0.99); const p = takeShortRest(); await settled(); $('srSpend').click(); $('srDone').click(); await p; TT.rig(null); return parseInt($('charHP').value); });
  ok(r === 36, 'Weakness: a Hit Die heals half (d10 10 + CON 2 = 12, halved to 6)', r);
  r = await ev(() => { const m = TT.mark(); TT.rig(0.01); Afflictions.day(); const e1 = S.exhaustion; TT.rig(0.99); Afflictions.day(); const e2 = S.exhaustion; Afflictions.day(); const gone = !Afflictions.state().plague; TT.rig(null); return { e1, e2, e3: S.exhaustion, gone, log: TT.log(m) }; });
  ok(r.e1 === 2 && r.e2 === 1 && r.e3 === 0 && r.gone, 'each dawn: a failure adds a level, a success removes one; at 0 the plague ends', r);

  // ---------- Cackle Fever ----------
  await reset();
  r = await ev(() => { const race = $('charRace').value; $('charRace').value = 'Gnome'; const m = TT.mark(); const a = Afflictions.expose('cackle', { noSave: true }); $('charRace').value = race; return { a, log: TT.log(m) }; });
  ok(r.a === false && /gnomes are strangely immune/.test(r.log), 'gnomes are immune to Cackle Fever', r);
  r = await ev(() => {
    TT.rig(0.01); Afflictions.expose('cackle', { noSave: true }); Afflictions.day(); TT.rig(null);
    const e1 = S.exhaustion; const m = TT.mark(); TT.rig(0.01); damagePlayer(5, 'a goblin'); TT.rig(null);
    return { e1, hp: parseInt($('charHP').value), inc: !!S.conditions.incapacitated, laughing: Afflictions.state().cackle.laughing, log: TT.log(m) };
  });
  ok(r.e1 === 1, 'the fever shows: 1 Exhaustion level', r.e1);
  ok(r.inc && r.laughing === 10 && /laughs uncontrollably/.test(r.log) && r.hp === 54, 'damage while Exhausted: a failed DC 15 save means 1d10 Psychic (1) and Incapacitated', r);
  r = await ev(() => { $('charHP').value = 60; S.conditions = {}; Afflictions.state().cackle.laughing = 0; const m = TT.mark(); TT.rig(0.01); FX.incoming([{ amount: 4, type: 'psychic' }], {}); damagePlayer(4, 'a mind blast'); TT.rig(null); return { inc: !!S.conditions.incapacitated, log: TT.log(m) }; });
  ok(!r.inc && !/laughter/.test(r.log), 'Psychic damage does not set it off', r.log);
  r = await ev(() => {
    TT.fight(['Goblin Warrior'], 60); Afflictions.state().cackle.laughing = 0; S.conditions = {}; TT.rig(0.01); damagePlayer(3, 'goblin'); TT.rig(null); const on = !!S.conditions.incapacitated;
    TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); TT.rig(null); switchMember(TT.bram, true);
    const off = !S.conditions.incapacitated; endCombat(); return { on, off };
  });
  ok(r.on && r.off, 'a save at the end of the turn stops the laughing', r);
  r = await ev(() => { S.conditions = {}; const m = TT.mark(); TT.rig(0.99); takeLongRest(); takeLongRest(); const e = S.exhaustion; takeLongRest(); TT.rig(null); return { e, after: S.exhaustion, gone: !Afflictions.state().cackle, imm: Afflictions.state().cackleImmune, log: TT.log(m) }; });
  ok(r.e === 1, 'a Long Rest does not take off the fever\'s level', r.e);
  ok(r.gone && r.after === 0 && r.imm && /immune to Cackle Fever for a year/.test(r.log), 'three successful saves after Long Rests end it, with a year of immunity', r);

  // ---------- Sight Rot ----------
  await reset();
  r = await ev(() => {
    TT.rig(0.01); Afflictions.expose('sightrot'); TT.rig(null); const b = S.conditions.blinded && S.conditions.blinded.source;
    const m = TT.mark(); const no = Afflictions.ointment();
    Tools.setProf('Herbalism Kit', true); S.inventory = [{ id: 'hk', name: 'Herbalism Kit', qty: 1 }];
    const a = Afflictions.ointment(); const seen = !S.conditions.blinded; Afflictions.day(); const back = !!S.conditions.blinded;
    Afflictions.ointment(); Afflictions.day(); Afflictions.ointment(); Afflictions.day();
    return { b, no, a, seen, back, gone: !Afflictions.state().sightrot, blind: !!S.conditions.blinded, log: TT.log(m) };
  });
  ok(r.b === 'Sight Rot', 'Sight Rot: Blinded', r.b);
  ok(r.no === false && /Herbalism Kit/.test(r.log), 'the ointment needs the Herbalism Kit proficiency', r.log);
  ok(r.a && r.seen && r.back, 'a dose lifts the blindness for a day', r);
  ok(r.gone && !r.blind, 'three doses end it', r);
  r = await ev(() => { TT.rig(0.01); Afflictions.expose('sightrot'); TT.rig(null); Afflictions.cure('sightrot', 'Lesser Restoration'); return { gone: !Afflictions.state().sightrot, blind: !!S.conditions.blinded }; });
  ok(r.gone && !r.blind, 'magic ends it', r);

  // ---------- Demonic Possession ----------
  await reset();
  r = await ev(() => {
    TT.rig(0.01); const a = Afflictions.expose('possession'); TT.rig(null); const c0 = Afflictions.state().possession.control;
    TT.rig(0.01); quickRoll('str'); TT.rig(null); const c1 = Afflictions.state().possession.control; return { a, c0, c1 };
  });
  await settled(p);
  const took = await ev(() => TT.log(0).includes('The demon takes control'));
  ok(r.a && r.c0 === false && r.c1 === true && took, 'a natural 1 on a d20 Test lets the demon take control', r);
  r = await ev(() => { TT.fight(['Goblin Warrior'], 60); TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); TT.rig(null); switchMember(TT.bram, true); const c = Afflictions.state().possession.control; endCombat(); return c; });
  ok(r === false, 'a DC 15 Charisma save at the end of the turn regains control', r);
  r = await ev(() => { TT.rig(0.99); takeLongRest(); TT.rig(null); return !Afflictions.state().possession; });
  ok(r, 'a successful save after a Long Rest ends it', r);

  // ---------- recuperation and the window ----------
  await reset();
  r = await ev(() => { TT.rig(0.01); Afflictions.expose('plague'); TT.rig(0.99); const ok1 = Afflictions.recuperate(); TT.rig(null); const m = TT.mark(); TT.rig(0.01); Afflictions.day(); Afflictions.day(); TT.rig(null); return { ok1, recup: Afflictions.state().recup, log: TT.log(m) }; });
  ok(r.ok1 && /rest and recuperation/.test(r.log) && !r.recup, 'recuperation gives Advantage on contagion saves until the next dawn has passed', r);
  r = await ev(async () => {
    const ex = FX.extraActions().find(x => x.id === 'fx:Afflictions'); Afflictions.open(); await settled();
    const n = document.querySelectorAll('#modalContent button[data-a]').length; const t = $('modalContent').textContent; closeModal();
    const saved = gatherCharData({ log: false }).fx.aff; return { ex: ex && ex.name, n, plague: /Sewer Plague \(/.test(t), saved: !!(saved && saved.plague) };
  });
  ok(r.ex === 'Curses & contagions (1)' && r.n >= 6 && r.plague, 'the 🦠 window lists what the character has and what can happen', r);
  ok(r.saved, 'afflictions are saved with the character', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
