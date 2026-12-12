// A rider and its mount in a chase, what slows a foe in a chase, Longstrider on a Fly Speed, the sheet header while flying, and
// the map's movement mode for a hero who can't walk (js/chase.js turn / stateOf, js/range.js slowed, js/features-ui.js effSpeed,
// js/terrain.js pcSpeed / mode, js/play.js). Run: node tests/chase-mount-fly.test.js [folder of another copy of the app]
//   1. a rider and its mount are one participant: they move on the mount's turn and stay together through a complication
//   2. a slowed foe (the Slow spell, a mastery's Speed penalty) is slowed in a chase as in a fight
//   3. the Fly spell with Longstrider flies 70 ft: in a fight, on the map and in a chase
//   4. the sheet header says "fly 60" for a hero whose Speed box says 0 while it flies
//   5. on the map a hero who can't walk but can fly starts in Fly mode
const settled = require('./settled');
const puppeteer = require('puppeteer-core');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let r;

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(res => setTimeout(res, ms));
    window.prompt = (q, d) => (d == null ? '1' : String(d)); window.confirm = () => true;
    if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
    const open = () => $('modalOverlay').style.display === 'flex';
    TT.hero = (name, speed, cls, sub, lvl) => ({ version: 3, name, level: String(lvl || 5), appliedLevel: lvl || 5, className: cls || 'Fighter', subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed, hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 16, cha: 16 }, saves: {}, spellAbility: cls && cls !== 'Fighter' ? 'wis' : '', weapons: [], trackers: [] });
    TT.answer = first => setInterval(() => { if (!open()) return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[first ? 0 : any.length - 1].click(); }, 5);
    TT.sync = async () => { if (window.Builder && Builder.syncAlways) Builder.syncAlways(); const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if (open()) closeModal(); };
    TT.make = async (name, speed, cls, sub, lvl) => { if (S.combat.active) endCombat(); S.enemies = []; S.effects = []; S.conditions = {}; applyCharData(TT.hero(name, speed, cls, sub, lvl)); await TT.sync(); saveNow(); };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.reaction = false; t.attacks = 0; t.move = 0; t.dashes = 0; t.extraActions = 0; if (S.fx) S.fx.turn = {}; };
    TT.fight = (name, keep) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      $('charHP').value = 60; if (!keep) { S.conditions = {}; S.effects = []; } hpChanged(true);
      const me = P.activeId, e = TT.foe(name || 'Goblin Warrior'); TT.rig(null); startCombat(); clearTimeout(autoTimer); e.dist = 5;
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(me); k++) { nextTurn(); clearTimeout(autoTimer); }
      if (P.activeId !== me) switchMember(me, true); S.targetId = e.id; TT.fresh(); return e; };
    TT.box = v => { $('charSpeed').value = v; saveData(); };
    TT.give = name => { $('newItemName').value = name; $('newItemQty').value = '1'; addItem(); return S.inventory.find(i => i.name === name); };
    TT.drop = name => { S.inventory = S.inventory.filter(i => i.name !== name); if (S.fx && S.fx.items && S.fx.items.on) delete S.fx.items.on[name]; saveData(); };
    TT.fx = { fly: { name: 'Fly', mods: { flySpeed: 60 } }, long: { name: 'Longstrider', mods: { speedBonus: 10 } }, haste: { name: 'Haste', mods: { acBonus: 2, advSaves: ['dex'], speedMult: 2, hasted: true } } };
    TT.tr = name => S.trackers.find(t => t.name === name);
    TT.pick = async name => { for (let k = 0; k < 40 && !open(); k++) await wait(5); if (!open()) return 'no window'; const cs = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; const c = cs.find(x => x.querySelector('strong').textContent === name) || cs[0]; c.click(); await wait(30); return 'ok'; };
    // press a card in a fight: what it took from every card, and what is left of the turn (one spare action, as after Action Surge)
    TT.press = async (name, option) => {
      const t = TT.tr(name); if (!t) return { none: S.trackers.map(x => x.name).join(', ') };
      const before = S.trackers.map(x => x.used), m = TT.mark(); useFeature(t.id); if (option) await TT.pick(option); await wait(60); if (open()) closeModal();
      const tu = S.combat.active ? Battle.turn() : {};
      return { took: S.trackers.map((x, i) => x.used !== before[i] ? `${x.name} ${x.used - before[i]}` : '').filter(Boolean).join(', '), action: !!tu.action, bonus: !!tu.bonus, spare: tu.extraActions || 0, log: TT.log(m) };
    };
    await TT.make('Bram', '30'); TT.bram = P.activeId;
  });

  const of = (x, name) => (x || []).find(q => q.name === name) || {};

  // ---------- 1. a rider and its mount ----------
  r = await ev(async () => {
    TT.box('30'); Gear.gain(20000); Mounts.buy('riding-horse', true); saveNow();
    const horse = P.members.find(m => m.summon && m.summon.kind === 'mount'), out = { speed: parseInt(horse.data.speed) || 0, name: horse.data.name };
    out.mounted = Mounts.mount(horse.id);
    // rig: 0.99 no complication and every save made; 0 every d20 a 1 (a waiting complication is failed) and the d12 a 1 (a note only)
    const run = (key, o = {}) => { if (o.set) o.set(); const g = TT.foe('Goblin Warrior', 100), m = TT.mark(); TT.rig(0.99);
      Chase.start({ foes: [g.id], flee: !o.pursue, distance: o.distance || 300, where: 'wild' });
      const L = P.chase.list, me = L.find(q => q.name === 'Bram'); if (o.pending) me.pending = [Chase.TABLES.urban[1]]; if (o.act) Chase.setMode(me.id, 'act'); if (o.split) Chase.split(me.id, 2);
      TT.rig(o.pending ? 0 : 0.99); Chase.round(false); TT.rig(null);
      out[key] = { log: TT.log(m), list: (P.chase ? P.chase.list : L).map(q => ({ name: q.name, pos: q.pos, dashes: q.dashes, state: q.state, grp: q.grp, pending: !!q.pending })) }; if (P.chase) Chase.end(); S.enemies = []; if (o.unset) o.unset(); };
    run('ride'); run('cx', { pending: true }); run('act', { act: true }); run('split', { split: true }); run('pursue', { pursue: true, distance: 40 });
    run('riderHeld', { set: () => { S.conditions.grappled = { source: 'test' }; saveData(); }, unset: () => { S.conditions = {}; saveData(); } });
    run('mountHeld', { set: () => { horse.data.conditions = Object.assign({}, horse.data.conditions, { restrained: { source: 'test' } }); }, unset: () => { delete horse.data.conditions.restrained; } });
    Mounts.dismount({ free: true }); run('off'); run('offCx', { pending: true });
    return out;
  });
  const hs = r.speed, H = r.name, B2 = (x) => of(x.list, 'Bram'), Hs = (x) => of(x.list, H);
  ok(r.mounted && hs > 30 && new RegExp(`${H} dashes ${hs * 2} feet, carrying Bram\\.`).test(r.ride.log) && !/Bram (dashes|moves)/.test(r.ride.log) && B2(r.ride).pos === 300 + hs * 2 && Hs(r.ride).pos === B2(r.ride).pos,
    `chase: a rider and the mount move once, together, on the mount's turn (${hs * 2} ft; they took a turn each)`, r.ride.log);
  ok(B2(r.ride).dashes === 0 && Hs(r.ride).dashes === 1, 'as before: the Dash is the mount\'s, not the rider\'s', [B2(r.ride), Hs(r.ride)]);
  ok(new RegExp(`Complication for \\*{0,2}${H}`).test(r.cx.log) && !/Complication for \*{0,2}Bram/.test(r.cx.log) && new RegExp(`${H} dashes ${hs * 2 - 10} feet, carrying Bram \\(10 lost\\)`).test(r.cx.log) && B2(r.cx).pos === Hs(r.cx).pos && B2(r.cx).pos === 300 + hs * 2 - 10 && !B2(r.cx).pending,
    'chase: a complication waiting for the rider slows the pair (it left them 10 feet apart)', r.cx.log);
  ok(/Bram rides .* and attacks or casts/.test(r.act.log) && B2(r.act).pos === Hs(r.act).pos && Hs(r.act).pos === 300 + hs * 2, 'chase: a rider set to attack or cast does so while the mount Dashes', r.act.log);
  ok(B2(r.split).grp === 2 && Hs(r.split).grp === 2 && B2(r.split).pos === Hs(r.split).pos, 'chase: a rider who splits off takes the mount along (the rider got away alone)', [B2(r.split), Hs(r.split)]);
  ok(new RegExp(`${H} catches Goblin Warrior`).test(r.pursue.log), 'chase: a pursuing pair catches its quarry', r.pursue.log);
  ok(/Bram can't move this turn \(grappled/.test(r.riderHeld.log) && new RegExp(`${H} dashes ${hs * 2} feet\\.`).test(r.riderHeld.log), 'as before: a Grappled rider is not carried', r.riderHeld.log);
  ok(new RegExp(`${H} can't move this turn \\(restrained`).test(r.mountHeld.log) && B2(r.mountHeld).pos === 300 && B2(r.mountHeld).state === 'in' && Hs(r.mountHeld).pos === 300, 'as before: a rider whose mount is Restrained does not move', r.mountHeld.log);
  ok(/Bram dashes 60 feet\./.test(r.off.log) && B2(r.off).dashes === 1 && new RegExp(`${H} dashes ${hs * 2} feet\\.`).test(r.off.log) && /Complication for \*{0,2}Bram/.test(r.offCx.log) && /Bram dashes 50 feet \(10 lost\)/.test(r.offCx.log),
    'as before: on foot the hero takes its own turn, Dash and complication', [r.off.log, r.offCx.log]);

  // ---------- 2. a slowed foe ----------
  r = await ev(() => {
    const out = {};
    const run = (key, set) => { const g = TT.foe('Goblin Warrior', 100); set(g); out[key + 'Fight'] = Range.foeSpeed(g); const m = TT.mark(); TT.rig(0.99);
      Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null);
      out[key] = { log: TT.log(m), state: P.chase ? (P.chase.list.find(q => q.kind === 'foe') || {}).state : 'over' }; if (P.chase) Chase.end(); S.enemies = []; };
    run('plain', () => {});
    run('slow', g => { g.effects = [{ name: 'Slow', mods: { speedMult: 0.5 } }]; });
    run('mastery', g => { g.fxEffects = [{ name: 'Slow (mastery)', mods: { speedPenalty: 10 } }]; });
    run('stun', g => { g.effects = [{ name: 'Power Word Stun', mods: { speedMult: 0 } }]; });
    run('zero', g => { g.speed = '0 ft'; });
    run('held', g => { g.conditions = { grappled: { source: 'test' } }; });
    return out;
  });
  ok(/Goblin Warrior dashes 30 feet\./.test(r.slow.log) && r.slowFight === 15, 'chase: a foe under the Slow spell Dashes at half its Speed (30 ft, it was 60), as in a fight', r.slow.log);
  ok(/Goblin Warrior dashes 40 feet\./.test(r.mastery.log) && r.masteryFight === 20, 'chase: a weapon mastery\'s 10 ft Speed penalty counts (40 ft, it was 60)', r.mastery.log);
  ok(/Goblin Warrior can't move this turn \(its Speed is reduced to 0\)/.test(r.stun.log) && r.stun.state === 'in' && r.stunFight === 0, 'chase: a foe whose Speed an effect makes 0 does not move that turn and stays in the chase', r.stun.log);
  ok(/Goblin Warrior dashes 60 feet\./.test(r.plain.log) && r.plainFight === 30 && /Goblin Warrior drops out of the chase \(Speed 0\)/.test(r.zero.log) && /Goblin Warrior can't move this turn \(grappled/.test(r.held.log),
    'as before: a foe with nothing on it Dashes 60 ft, one at Speed 0 drops out, a Grappled one is held', [r.plain.log, r.zero.log, r.held.log]);

  // ---------- 3. Longstrider on a Fly Speed ----------
  r = await ev(() => {
    const out = {}, now = () => Battle.speedNow(), map = () => [Terrain.left('walk'), Terrain.left('fly')];
    TT.fight();
    const at = (box, fx, pre) => { TT.box(box); S.effects = (fx || []).map(k => Object.assign({}, TT.fx[k])); S.conditions = {}; S.exhaustion = 0; if (pre) pre(); const v = { now: now(), map: map(), fx: parseInt(FX.speed()), other: FX.speedOf(P.activeId) }; S.conditions = {}; S.exhaustion = 0; S.effects = []; return v; };
    out.flyLong = at('30', ['fly', 'long']); out.zeroFlyLong = at('0', ['fly', 'long']); out.flyLongExh = at('30', ['fly', 'long'], () => { S.exhaustion = 1; });
    out.typedFlyLong = at('0ft, fly 40', ['fly', 'long']); out.fastFlyLong = at('80', ['fly', 'long']);
    out.fly = at('30', ['fly']); out.zeroFly = at('0', ['fly']); out.long = at('30', ['long']); out.zeroLong = at('0', ['long']); out.typedLong = at('0ft, fly 40', ['long']); out.flyHaste = at('30', ['fly', 'haste']); out.plain = at('30');
    TT.box('30'); endCombat(); S.enemies = [];
    // a chase
    S.effects = ['fly', 'long'].map(k => Object.assign({}, TT.fx[k])); saveData(); const g = TT.foe('Goblin Warrior', 100), m = TT.mark(); TT.rig(0.99);
    Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null); out.chase = TT.log(m); if (P.chase) Chase.end(); S.enemies = []; S.effects = []; saveData();
    return out;
  });
  ok(r.flyLong.now === 70 && r.flyLong.fx === 70 && r.flyLong.map.join() === '40,70', 'the Fly spell with Longstrider: Speed 70 ft (it was 60), on the map walk 40 and fly 70 (it was 60)', r.flyLong);
  ok(r.zeroFlyLong.now === 70 && r.zeroFlyLong.map.join() === '0,70' && r.flyLongExh.now === 65 && r.flyLongExh.map.join() === '35,65', '... 70 ft for a hero whose Speed box says 0 (walking stays 0); 65 ft at Exhaustion 1', [r.zeroFlyLong, r.flyLongExh]);
  ok(r.typedFlyLong.now === 70 && r.typedFlyLong.map[1] === 70 && r.fastFlyLong.now === 90 && r.fastFlyLong.map.join() === '90,70', '... 70 ft over a typed "fly 40"; a hero who walks 80 ft walks 90 and flies 70', [r.typedFlyLong, r.fastFlyLong]);
  ok(/Bram dashes 140 feet\./.test(r.chase), 'chase: the Fly spell with Longstrider Dashes 140 ft (it was 120)', r.chase);
  ok(r.fly.now === 60 && r.fly.map.join() === '30,60' && r.zeroFly.now === 60 && r.zeroFly.map.join() === '0,60' && r.long.now === 40 && r.long.map.join() === '40,0' && r.zeroLong.now === 0 && r.typedLong.now === 50 && r.typedLong.map.join() === '0,50' && r.flyHaste.now === 120 && r.plain.now === 30 && r.plain.map.join() === '30,0',
    'as before: Fly alone 60 ft, Longstrider alone 40 ft (nothing on a Speed box of 0), "0ft, fly 40" with Longstrider 50 ft, Fly hasted 120 ft', [r.fly, r.zeroFly, r.long, r.zeroLong, r.typedLong, r.flyHaste]);

  // ---------- 4. the sheet header ----------
  r = await ev(() => {
    const shown = () => { drawPlay(); const x = [...document.querySelectorAll('#playStats .pstat')].find(e => e.querySelector('span').textContent === 'Speed'); return x ? x.querySelector('strong').textContent : null; };
    const at = (box, fx, pre) => { TT.box(box); S.effects = (fx || []).map(k => Object.assign({}, TT.fx[k])); S.conditions = {}; S.exhaustion = 0; if (pre) pre(); const v = shown(); S.conditions = {}; S.exhaustion = 0; S.effects = []; return v; };
    const out = { zeroFly: at('0', ['fly']), zeroFtFly: at('0ft', ['fly']), zero: at('0'), walker: at('30ft'), walkerFly: at('30ft', ['fly']), typed: at('0ft, fly 40'), typedFly: at('0ft, fly 40', ['fly']),
      exh: at('30ft', [], () => { S.exhaustion = 1; }), zeroFlyExh: at('0', ['fly'], () => { S.exhaustion = 1; }), zeroFlyHeld: at('0', ['fly'], () => { S.conditions.grappled = { source: 'test' }; }) };
    TT.give('Broom of Flying'); out.broomOff = at('0'); ItemFX.toggle('Broom of Flying'); out.broom = at('0'); TT.drop('Broom of Flying');
    TT.box('30'); renderPlay(); return out;
  });
  ok(r.zeroFly === '0, fly 60' && r.zeroFtFly === '0ft, fly 60' && r.broom === '0, fly 50', 'the sheet header of a hero whose Speed box says 0 names the Fly Speed it has from the Fly spell or a Broom of Flying ridden (it said 0)', r);
  ok(r.zero === '0 ft' && r.walker === '30ft' && r.walkerFly === '30ft' && r.typed === '0ft, fly 40' && r.typedFly === '0ft, fly 40' && r.exh === '25 ft' && r.zeroFlyExh === '55 ft' && r.zeroFlyHeld === '0 ft' && r.broomOff === '0 ft',
    'as before: 0 ft at Speed 0, the box as typed for a walker and for "0ft, fly 40", the lowered Speed at Exhaustion 1, 0 ft while Grappled', r);

  // ---------- 5. the map's movement mode ----------
  r = await ev(() => {
    const at = (box, fx, pre) => { TT.box(box); S.effects = (fx || []).map(k => Object.assign({}, TT.fx[k])); S.conditions = {}; Terrain.setMode('walk'); if (pre) pre(); const v = Terrain.mode(); S.conditions = {}; S.effects = []; Terrain.setMode('walk'); return v; };
    TT.fight();
    const out = { zeroFly: at('0', ['fly']), typed: at('0ft, fly 40'), zeroFlyLeft: (() => { TT.box('0'); S.effects = [Object.assign({}, TT.fx.fly)]; Terrain.setMode('walk'); const v = Terrain.left(); S.effects = []; return v; })(),
      zeroFlyJump: at('0', ['fly'], () => Terrain.setMode('jump')), zeroFlyProne: at('0', ['fly'], () => { S.conditions.prone = { source: 'test' }; }),
      zero: at('0'), walker: at('30'), walkerFly: at('30', ['fly']), walkerPicked: at('30', ['fly'], () => Terrain.setMode('fly')), walkerProne: at('30', [], () => { S.conditions.prone = { source: 'test' }; }), swim: at('0ft, swim 60'), swimFly: at('0ft, swim 40, fly 60') };
    TT.box('30'); endCombat(); S.enemies = []; return out;
  });
  ok(r.zeroFly === 'fly' && r.typed === 'fly' && r.zeroFlyLeft === 60, 'on the map a hero who can\'t walk but can fly ("0" with the Fly spell, "0ft, fly 40") starts in Fly mode (it started in Walk with 0 ft)', r);
  ok(r.zeroFlyJump === 'jump' && r.zeroFlyProne === 'crawl' && r.zero === 'walk' && r.walker === 'walk' && r.walkerFly === 'walk' && r.walkerPicked === 'fly' && r.walkerProne === 'crawl' && r.swim === 'walk' && r.swimFly === 'walk',
    'as before: a walker starts in Walk (also with the Fly spell) and flies when Fly is picked; Jump can be picked; Prone crawls; no Fly Speed, or a Swim Speed that Walk mode uses: Walk', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
