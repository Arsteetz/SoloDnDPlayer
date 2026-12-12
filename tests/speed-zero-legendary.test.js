// A sheet Speed of 0 in the campaign engine and in chases, and Legendary Resistance against a Grapple or Shove
// (engine/rules.js sheetSpeed, engine/core.js addCharacter, engine/features.js derive, js/combat.js sheetBaseSpeed,
// js/battle.js speedNow, js/chase.js, js/grapple.js save). Run: node tests/speed-zero-legendary.test.js [folder of another copy of the app]
//   1. the engine reads "0ft" as Speed 0 (it was 30); "0ft, fly 40" flies; "0ft, swim 60" swims underwater; 30 and an empty box as before
//   2. the sheet: Speed in a fight and what features build on, for the same boxes
//   3. chases: a hero or foe at Speed 0 drops out; one that can't walk but flies moves on its Fly Speed; others as before
//   4. a legendary foe spends Legendary Resistance on a failed Grapple or Shove save, unless held back or used up; others as before
const settled = require('./settled');
const puppeteer = require('puppeteer-core');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let r;

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(res => setTimeout(res, ms));
    TT.hero = (name, speed) => ({ version: 3, name, level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed, hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', '30')); await sync(); saveNow(); TT.bram = P.activeId;
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.fight = (name, dist) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      $('charHP').value = 60; S.conditions = {}; S.effects = []; hpChanged(true);
      const e = TT.foe(name); TT.rig(null); startCombat(); clearTimeout(autoTimer); e.dist = dist === undefined ? 5 : dist;
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.bram); k++) { nextTurn(); clearTimeout(autoTimer); }
      S.targetId = e.id; TT.fresh(); return e; };
    // the Speed box, as typed by hand
    TT.box = v => { $('charSpeed').value = v; saveData(); };
  });

  // ---------- 1. the campaign engine ----------
  r = await ev(() => {
    const E = SRDEngine, R = Object.assign({ sheetSpeed: () => ({}) }, E.rules), out = { parse: {}, eng: {} };   // an older copy of the app has no sheetSpeed
    ['0ft', '0', '0ft, fly 40', '0ft, swim 60', '30ft', '', 'fast', '25ft, fly 50'].forEach(t => { out.parse[t] = R.sheetSpeed(t); });
    out.parse.num = R.sheetSpeed(30); out.parse.undef = R.sheetSpeed(undefined);
    const base = { level: 3, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: {}, ac: 16, hp: 28, maxHp: 28, hitDice: 'd10', weapons: [] };
    ['0ft', '0ft, fly 40', '0ft, swim 60', '30ft', '', '40'].forEach(t => {
      const g = E.createGame({ seed: 'sp' }), res = g.dispatch({ type: 'addCharacter', character: Object.assign({ name: 'T' }, base, { speed: t }) });
      const c = g.creatures()[0], dry = R.speedOf(c), rs = R.restrictions(c); g.dispatch({ type: 'underwater' });
      out.eng[t] = { ok: res.ok, dry, move: rs.blocked.move || '', wet: R.speedOf(g.creatures()[0]) };
    });
    // a Monk's Unarmored Movement (+10 ft at level 2) adds to a Speed, not to Speed 0
    out.monk = ['0ft', '30ft', '0ft, fly 40'].map(t => { const g = E.createGame({ seed: 'mk' }); g.dispatch({ type: 'addCharacter', character: Object.assign({ name: 'M' }, base, { className: 'Monk', ac: 14, armor: 'none', speed: t }) }); return R.speedOf(g.creatures()[0]); });
    return out;
  });
  ok(r.parse['0ft'].walk === 0 && r.parse['0'].walk === 0, 'a Speed box of 0 is a walking Speed of 0, not 30', r.parse['0ft']);
  ok(r.parse['0ft, fly 40'].walk === 0 && r.parse['0ft, fly 40'].fly === 40 && r.parse['0ft, swim 60'].swim === 60 && r.parse['25ft, fly 50'].walk === 25, 'the Fly and Swim Speeds in the box are read', r.parse);
  ok(r.parse[''].walk === 30 && r.parse.fast.walk === 30 && r.parse.undef.walk === 30 && r.parse['30ft'].walk === 30 && r.parse.num.walk === 30, 'as before: an empty or unreadable box is 30 ft, 30 is 30', r.parse);
  ok(r.eng['0ft'].ok && r.eng['0ft'].dry === 0 && /Speed 0/.test(r.eng['0ft'].move), 'engine: a hero with Speed 0 on the sheet is at Speed 0 and can\'t move (it was 30 ft)', r.eng['0ft']);
  ok(r.eng['0ft, fly 40'].dry === 40 && !r.eng['0ft, fly 40'].move, 'engine: "0ft, fly 40" moves 40 ft on its Fly Speed', r.eng['0ft, fly 40']);
  ok(r.eng['0ft, swim 60'].dry === 0 && r.eng['0ft, swim 60'].wet === 60, 'engine: "0ft, swim 60" is at Speed 0 on land and swims 60 ft underwater', r.eng['0ft, swim 60']);
  ok(r.eng['30ft'].dry === 30 && r.eng[''].dry === 30 && r.eng['40'].dry === 40 && r.eng['30ft'].wet === 30, 'as before: engine heroes with 30, 40 or no Speed typed', r.eng);

  ok(r.monk[0] === 0 && r.monk[1] === 40 && r.monk[2] === 50, 'engine: a Monk at Speed 0 stays at 0 (Unarmored Movement adds nothing); 30 ft is 40 as before, "0ft, fly 40" is 50', r.monk);

  // ---------- 2. the sheet ----------
  r = await ev(() => {
    const out = {}; TT.fight('Goblin Warrior', 5);
    const fly60 = { name: 'Fly', mods: { flySpeed: 60 } }, plus10 = { name: 'Longstrider', mods: { speedBonus: 10 } }, haste = { name: 'Haste', mods: { speedMult: 2 } };
    ['30', '0', '0ft, fly 40', ''].forEach(t => {
      TT.box(t); S.effects = []; const o = out[t] = { fx: FX.speed(), now: Battle.speedNow(), base: typeof sheetBaseSpeed === 'function' ? sheetBaseSpeed() : null };
      S.effects = [plus10]; o.plus = Battle.speedNow(); S.effects = [fly60]; o.fly = Battle.speedNow(); S.effects = [haste]; o.haste = Battle.speedNow(); S.effects = [];
    });
    TT.box('30'); endCombat(); S.enemies = []; return out;
  });
  ok(r['0'].fx === 0 && r['0'].now === 0 && r['0'].plus === 0 && r['0'].base === 0, 'sheet: with "0" in the Speed box the hero\'s Speed is 0, also under Longstrider', r['0']);
  ok(r['0ft, fly 40'].fx === 40 && r['0ft, fly 40'].now === 40 && r['0ft, fly 40'].plus === 50, 'sheet: "0ft, fly 40" moves 40 ft (50 with Longstrider), as before', r['0ft, fly 40']);
  ok(r['0ft, fly 40'].fly === 60 && r['0ft, fly 40'].haste === 80, 'sheet: on that flyer the Fly spell gives 60 ft (it was 70) and Haste doubles to 80 (it was 70)', r['0ft, fly 40']);
  ok(r['30'].fx === 30 && r['30'].now === 30 && r['30'].plus === 40 && r['30'].fly === 60 && r['30'].haste === 60 && r[''].now === 30, 'as before: 30 ft, 40 with Longstrider, 60 with Fly or Haste; an empty box is 30', r['30']);

  // ---------- 3. chases ----------
  const chase = (box, foeSpeed, fx) => ev((box, foeSpeed, fx) => {
    TT.box(box); S.effects = fx ? [{ name: 'Longstrider', mods: { speedBonus: 10 } }] : []; const g = TT.foe('Goblin Warrior', 100); if (foeSpeed) g.speed = foeSpeed; const m = TT.mark(); TT.rig(0.99);
    Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null);
    const list = P.chase ? P.chase.list.map(q => ({ kind: q.kind, pos: q.pos, state: q.state })) : null, log = TT.log(m);
    if (P.chase) Chase.end(); S.enemies = []; S.effects = []; TT.box('30'); return { list, log };
  }, box, foeSpeed, fx);
  r = await chase('0');
  ok(/Bram drops out of the chase \(Speed 0\)/.test(r.log), 'chase: a hero whose Speed box says 0 drops out (Speed 0); they Dashed 60 ft before', r.log);
  r = await chase('0', null, true);
  ok(/Bram drops out of the chase \(Speed 0\)/.test(r.log), 'chase: Longstrider does not get a hero at Speed 0 moving', r.log);
  r = await chase('30', null, true);
  ok(/Bram dashes 80 feet/.test(r.log), 'as before: with Longstrider a hero at 30 ft Dashes 80 ft', r.log);
  r = await chase('0ft, fly 40');
  ok(/Bram dashes 80 feet/.test(r.log) && !/Bram drops out/.test(r.log), 'chase: a hero with "0ft, fly 40" Dashes 80 ft on the Fly Speed', r.log);
  r = await chase('30');
  ok(/Bram dashes 60 feet/.test(r.log) && /Goblin Warrior dashes 60 feet/.test(r.log), 'as before: a hero and a goblin at 30 ft Dash 60 ft', r.log);
  r = await chase('30', { walk: 0, swim: 40 });
  ok(/Goblin Warrior drops out of the chase \(Speed 0\)/.test(r.log), 'chase: a foe with a walking Speed of 0 drops out (it Dashed 60 ft)', r.log);
  r = await chase('30', { walk: 0, fly: 40 });
  ok(/Goblin Warrior dashes 80 feet/.test(r.log), 'chase: a foe that can\'t walk but flies 40 ft Dashes 80 ft (it Dashed 60 ft)', r.log);
  r = await chase('30', { walk: 20, fly: 60 });
  ok(/Goblin Warrior dashes 40 feet/.test(r.log), 'as before: a foe that walks 20 ft Dashes 40 ft', r.log);

  // ---------- 4. Legendary Resistance against a Grapple or Shove ----------
  const grab = (name, kind, setup) => ev(async (name, kind, setup) => {
    const e = TT.fight(name, 5); if (setup === 'hold') e.lrHold = true; if (setup === 'spent') { e.uses = e.uses || {}; e.uses['Legendary Resistance'] = 3; }
    if (setup === 'stunned') { e.conditions = e.conditions || {}; e.conditions.stunned = { source: 'test' }; }
    const m = TT.mark(); TT.rig(setup === 'high' ? 0.99 : 0.01);
    const t = TT.answer(); try { Grapple.attempt(kind, e, { auto: true }); await wait(60); } finally { clearInterval(t); TT.rig(null); if ($('modalOverlay').style.display === 'flex') closeModal(); } clearTimeout(autoTimer);
    const out = { held: !!(e.conditions || {}).grappled, prone: !!(e.conditions || {}).prone, used: parseInt((e.uses || {})['Legendary Resistance']) || 0, log: TT.log(m), chip: (Battle && document.body.innerHTML.match(/Resist \d\/\d/) || [''])[0] };
    endCombat(); S.enemies = []; return out;
  }, name, kind, setup);
  r = await grab('Mummy Lord', 'grapple');
  ok(!r.held && r.used === 1 && /uses Legendary Resistance \(2 of 3 left\): the save succeeds instead/.test(r.log) && /slips the grab/.test(r.log), 'a Mummy Lord that fails the Grapple save spends Legendary Resistance and is not Grappled', r);
  r = await grab('Mummy Lord', 'shove');
  ok(!r.prone && r.used === 1 && /uses Legendary Resistance/.test(r.log) && /holds its ground/.test(r.log), 'the same against a Shove: it holds its ground', r);
  r = await grab('Mummy Lord', 'grapple', 'hold');
  ok(r.held && r.used === 0 && !/Legendary Resistance/.test(r.log), 'with its Resist chip held back it keeps its uses and is Grappled', r);
  r = await grab('Mummy Lord', 'grapple', 'spent');
  ok(r.held && r.used === 3 && !/Legendary Resistance/.test(r.log), 'with no uses left it is Grappled', r);
  r = await grab('Mummy Lord', 'grapple', 'high');
  ok(!r.held && r.used === 0 && !/Legendary Resistance/.test(r.log), 'a save it makes on its own costs no use', r);
  r = await grab('Mummy Lord', 'grapple', 'stunned');
  ok(!r.held && r.used === 1 && /automatic failure/.test(r.log) && /uses Legendary Resistance/.test(r.log), 'Stunned, it fails automatically and spends a use, as on any other save', r);
  r = await grab('Goblin Warrior', 'grapple');
  ok(r.held && r.used === 0 && /Goblin Warrior is Grappled/.test(r.log), 'as before: a goblin that fails is Grappled', r.log);
  r = await grab('Goblin Warrior', 'shove');
  ok(r.prone && !/Legendary Resistance/.test(r.log), 'as before: a goblin that fails a Shove is knocked Prone', r.log);
  r = await grab('Goblin Warrior', 'grapple', 'stunned');
  ok(r.held && /automatic failure/.test(r.log), 'as before: a Stunned goblin fails automatically and is Grappled', r.log);

  // ---------- 5. a chase with a second hero who is not the one on screen ----------
  r = await ev(async () => {
    const t = TT.answer(); addAlly(); applyCharData(TT.hero('Cora', '0'), { keepShared: true }); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    const cora = P.activeId; switchMember(TT.bram, true); const out = [];
    ['0', '0ft, fly 40', '30'].forEach(box => {
      switchMember(cora, true); TT.box(box); saveNow(); switchMember(TT.bram, true);
      const g = TT.foe('Goblin Warrior', 100), m = TT.mark(); TT.rig(0.99);
      Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null);
      out.push(TT.log(m)); if (P.chase) Chase.end(); S.enemies = [];
    });
    return { out, active: P.activeId === TT.bram };
  });
  ok(/Cora drops out of the chase \(Speed 0\)/.test(r.out[0]) && /Bram dashes 60 feet/.test(r.out[0]), 'chase: a second hero whose Speed box says 0 drops out; the hero on screen Dashes as before', r.out[0]);
  ok(/Cora dashes 80 feet/.test(r.out[1]) && /Cora dashes 60 feet/.test(r.out[2]) && r.active, 'chase: the second hero flies 80 ft with "0ft, fly 40" and Dashes 60 ft at 30, as before', r.out.slice(1));

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
