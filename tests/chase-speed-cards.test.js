// Movement at Speed 0, chases that follow a fight's rules, a foe's Speed kept as text, and cards that pay with another card's uses
// (js/combat.js sheetSpeeds / foeSpeedObj, js/chase.js stateOf, js/terrain.js pcSpeed / foeSpeeds, js/mounts.js rideSpeed,
// js/battle.js useFeature). Run: node tests/chase-speed-cards.test.js [folder of another copy of the app]
//   1. a hero whose Speed box says 0: the Fly spell flies 60 ft, a Broom of Flying ridden 50 ft, a Ring of Swimming swims underwater;
//      what only adds to Speed still gives nothing; on the map a hero who can't walk flies its Fly Speed once, not twice
//   2. a chase: the same Fly Speeds; Grappled, Paralyzed (hero or foe) doesn't move and stays in; Stunned moves without Dashing;
//      Exhaustion and Prone count; a rider moves at the mount's Speed, with it, and the Dashes are the mount's
//   3. a foe's Speed as text: "0 ft" is 0 for the rules, the fight and the map; "40 ft., fly 60 ft." is read whole
//   4. Path to the Grave and Radiance of the Dawn spend their Bonus Action / action with the Channel Divinity; a refused press,
//      a card with its own uses, a card that casts a spell and a card that opens a choice window as before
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

  // ---------- 1. the sheet in a fight ----------
  r = await ev(() => {
    const out = {}, now = () => Battle.speedNow(), map = () => [Terrain.left('walk'), Terrain.left('fly')];
    TT.fight();
    const at = (box, fx, pre) => { TT.box(box); S.effects = (fx || []).map(k => Object.assign({}, TT.fx[k])); S.conditions = {}; S.exhaustion = 0; if (pre) pre(); const v = { now: now(), map: map(), stuck: pcRestrictions().blocked.move || '' }; S.conditions = {}; S.exhaustion = 0; S.effects = []; return v; };
    out.zero = at('0'); out.zeroLong = at('0', ['long']);
    out.fly = at('0', ['fly']); out.flyLong = at('0', ['fly', 'long']); out.flyHaste = at('0', ['fly', 'haste']);
    out.flyExh = at('0', ['fly'], () => { S.exhaustion = 1; }); out.flyHeld = at('0', ['fly'], () => { S.conditions.grappled = { source: 'test' }; });
    out.walker = at('30'); out.walkerFly = at('30', ['fly']); out.typed = at('0ft, fly 40'); out.typedFly = at('0ft, fly 40', ['fly']); out.typedHaste = at('0ft, fly 40', ['haste']);
    out.typedExh = at('0ft, fly 40', [], () => { S.exhaustion = 1; });
    // a Broom of Flying: Fly 50 while ridden
    TT.give('Broom of Flying'); out.broomOff = at('0'); ItemFX.toggle('Broom of Flying'); out.broom = at('0'); out.broomFly = at('0', ['fly']); out.broomWalker = at('30');
    out.broomFx = (() => { TT.box('0'); return parseInt(FX.speed()); })(); TT.drop('Broom of Flying'); out.broomGone = at('0');
    // a Ring of Swimming: only in a fight underwater
    TT.give('Ring of Swimming'); out.ringLand = at('0'); Situations.setUnderwater(true); out.ringWet = at('0'); out.ringWetSwim = (() => { TT.box('0'); return Terrain.left('swim'); })(); Situations.setUnderwater(false); TT.drop('Ring of Swimming');
    Situations.setUnderwater(true); out.typedSwim = (() => { TT.box('0ft, swim 60'); return [now(), Terrain.left('swim')]; })(); Situations.setUnderwater(false);
    TT.box('30'); endCombat(); S.enemies = []; return out;
  });
  ok(r.zero.now === 0 && r.zeroLong.now === 0 && /Speed 0/.test(r.zero.stuck) && r.broomOff.now === 0 && r.broomGone.now === 0 && r.ringLand.now === 0, 'as ruled: a Speed box of 0 is Speed 0, also under Longstrider, with a broom not ridden and with a Ring of Swimming on land', [r.zero, r.zeroLong]);
  ok(r.fly.now === 60 && !r.fly.stuck && r.fly.map.join() === '0,60', 'the Fly spell on a hero whose Speed box says 0: it flies 60 ft (it stayed at 0); walking stays 0', r.fly);
  ok(r.flyLong.now === 70 && r.flyHaste.now === 120 && r.flyExh.now === 55 && r.flyHeld.now === 0, '... 70 ft with Longstrider (tests/chase-mount-fly.test.js), 120 ft hasted, 55 ft at Exhaustion 1, 0 ft while Grappled', [r.flyLong.now, r.flyHaste.now, r.flyExh.now, r.flyHeld.now]);
  ok(r.broom.now === 50 && r.broomFx === 50 && r.broom.map.join() === '0,50' && r.broomFly.now === 60, 'a Broom of Flying ridden by a hero whose Speed box says 0: it flies 50 ft (60 ft with the Fly spell); walking stays 0', [r.broom, r.broomFly.now]);
  ok(r.ringWet.now === 40 && r.ringWetSwim === 40, 'a Ring of Swimming in a fight underwater: the hero at Speed 0 swims 40 ft', [r.ringWet, r.ringWetSwim]);
  ok(r.typed.map.join() === '0,40' && r.typedExh.map.join() === '0,35' && r.typedHaste.map.join() === '0,80' && r.typedSwim.join() === '60,60', 'on the map a hero with "0ft, fly 40" flies 40 ft (it was 80; hasted 80, it was 120) and can\'t walk (it walked 40); "0ft, swim 60" swims 60 ft underwater (it was 120)', [r.typed.map, r.typedExh.map, r.typedHaste.map, r.typedSwim]);
  ok(r.walker.now === 30 && r.walker.map.join() === '30,0' && r.walkerFly.now === 60 && r.walkerFly.map.join() === '30,60' && r.typed.now === 40 && r.typedFly.now === 60 && r.typedFly.map[1] === 60 && r.typedHaste.now === 80 && r.broomWalker.now === 30 && r.broomWalker.map.join() === '30,50',
    'as before: 30 ft walks 30 and flies 60 with the Fly spell; "0ft, fly 40" moves 40, 60 with Fly, 80 hasted; a walker on a broom walks 30 and flies 50', [r.walker, r.walkerFly, r.typedFly, r.typedHaste, r.broomWalker]);

  // ---------- 2. chases ----------
  // one round, the party fleeing 300 ft ahead (nobody is caught), no complication (a 12 on the d12)
  const chase = (o = {}) => ev(o => {
    TT.box(o.box || '30'); S.effects = (o.fx || []).map(k => Object.assign({}, TT.fx[k])); S.conditions = {}; S.exhaustion = o.exh || 0; (o.cond || []).forEach(c => { S.conditions[c] = { source: 'test' }; }); if (o.broom) { TT.give('Broom of Flying'); ItemFX.toggle('Broom of Flying'); } saveData();
    const g = TT.foe('Goblin Warrior', 100); if (o.foeSpeed !== undefined) g.speed = o.foeSpeed; (o.foeCond || []).forEach(c => { g.conditions = g.conditions || {}; g.conditions[c] = { source: 'test' }; });
    const m = TT.mark(); TT.rig(0.99);
    Chase.start({ foes: [g.id], flee: !o.pursue, distance: o.distance || 300, where: 'wild' }); Chase.round(false);
    const mid = P.chase ? P.chase.list.map(q => ({ name: q.name, pos: q.pos, state: q.state, dashes: q.dashes })) : null, prone = isOn(S.conditions.prone);
    if (o.free) { S.conditions = {}; g.conditions = {}; Chase.round(false); }
    TT.rig(null); const list = P.chase ? P.chase.list.map(q => ({ name: q.name, pos: q.pos, state: q.state, dashes: q.dashes })) : null, log = TT.log(m);
    if (P.chase) Chase.end(); S.enemies = []; S.effects = []; S.conditions = {}; S.exhaustion = 0; if (o.broom) TT.drop('Broom of Flying'); TT.box('30'); return { mid, list, log, prone };
  }, o);
  const of = (x, name) => (x || []).find(q => q.name === name) || {};
  r = await chase({ box: '0', fx: ['fly'] });
  ok(/Bram dashes 120 feet/.test(r.log) && !/Bram drops out/.test(r.log), 'chase: the Fly spell on a hero whose Speed box says 0: Bram Dashes 120 ft (he dropped out)', r.log);
  r = await chase({ box: '0', broom: true });
  ok(/Bram dashes 100 feet/.test(r.log), 'chase: on a Broom of Flying a hero whose Speed box says 0 Dashes 100 ft (he dropped out)', r.log);
  r = await chase({ box: '0' });
  const r0 = await chase({ box: '0', fx: ['long'] });
  ok(/Bram drops out of the chase \(Speed 0\)/.test(r.log) && /Bram drops out of the chase \(Speed 0\)/.test(r0.log), 'as before: a hero whose Speed box says 0 drops out, also under Longstrider', r.log);
  r = await chase({ cond: ['grappled'], free: true });
  ok(/Bram can't move this turn \(grappled: Speed 0\)/.test(r.log) && of(r.mid, 'Bram').pos === 300 && of(r.mid, 'Bram').state === 'in' && of(r.mid, 'Bram').dashes === 0, 'chase: a Grappled hero does not move and stays in the chase (he Dashed 60 ft)', r.log);
  ok(of(r.list, 'Bram').pos === 360 && of(r.list, 'Bram').dashes === 1, '... and Dashes again once he is free', r.list);
  r = await chase({ cond: ['paralyzed'] });
  ok(/Bram can't move this turn \(paralyzed/.test(r.log) && of(r.list, 'Bram').pos === 300, 'chase: a Paralyzed hero does not move', r.log);
  r = await chase({ cond: ['restrained'] });
  ok(/Bram can't move this turn \(restrained/.test(r.log), 'chase: a Restrained hero does not move', r.log);
  r = await chase({ foeCond: ['paralyzed'] });
  ok(/Goblin Warrior can't move this turn \(paralyzed/.test(r.log) && of(r.list, 'Goblin Warrior').pos === 0 && of(r.list, 'Goblin Warrior').state === 'in' && /Bram dashes 60 feet/.test(r.log), 'chase: a Paralyzed foe does not move (it Dashed 60 ft) and stays in the chase', r.log);
  r = await chase({ foeCond: ['grappled'], pursue: true, distance: 60 });
  ok(/Goblin Warrior can't move this turn \(grappled/.test(r.log) && /Bram catches Goblin Warrior/.test(r.log), 'chase: a Grappled foe that is the quarry is caught where it stands', r.log);
  r = await chase({ cond: ['stunned'] });
  ok(/Bram moves 30 feet and can't Dash \(stunned/.test(r.log) && of(r.list, 'Bram').pos === 330 && of(r.list, 'Bram').dashes === 0, 'chase: a Stunned hero moves his Speed once and takes no Dash', r.log);
  r = await chase({ foeCond: ['stunned'] });
  ok(/Goblin Warrior moves 30 feet and can't Dash/.test(r.log), 'chase: a Stunned foe moves its Speed once', r.log);
  r = await chase({ exh: 2 });
  ok(/Bram dashes 40 feet/.test(r.log), 'chase: Exhaustion 2 slows a hero to 20 ft: he Dashes 40 ft (it was 60)', r.log);
  r = await chase({ cond: ['prone'] });
  ok(/Bram dashes 45 feet \(15 lost\)/.test(r.log) && !r.prone, 'chase: a hero who starts Prone stands up first (half his Speed) and Dashes 45 ft', r.log);
  r = await chase({ foeCond: ['prone'] });
  ok(/Goblin Warrior dashes 45 feet \(15 lost\)/.test(r.log), 'chase: a foe that starts Prone stands up first', r.log);
  r = await chase({});
  const r1 = await chase({ fx: ['long'] }), r2 = await chase({ box: '0ft, fly 40' }), r3 = await chase({ fx: ['fly'] });
  ok(/Bram dashes 60 feet\./.test(r.log) && /Goblin Warrior dashes 60 feet\./.test(r.log) && of(r.list, 'Bram').dashes === 1 && /Bram dashes 80 feet/.test(r1.log) && /Bram dashes 80 feet/.test(r2.log) && /Bram dashes 120 feet/.test(r3.log),
    'as before: a hero and a goblin at 30 ft Dash 60 ft; 80 ft with Longstrider or "0ft, fly 40"; 120 ft with the Fly spell', [r.log, r1.log, r2.log, r3.log]);
  // a hero who is not the one on screen
  r = await ev(async () => {
    const t = TT.answer(); addAlly(); applyCharData(TT.hero('Cora', '30'), { keepShared: true }); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    TT.cora = P.activeId; switchMember(TT.bram, true); const out = {};
    const run = (key, set) => { switchMember(TT.cora, true); TT.box('30'); S.conditions = {}; S.effects = []; set(); saveNow(); switchMember(TT.bram, true);
      const g = TT.foe('Goblin Warrior', 100), m = TT.mark(); TT.rig(0.99); Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null); out[key] = TT.log(m); if (P.chase) Chase.end(); S.enemies = []; };
    run('held', () => { S.conditions.grappled = { source: 'test' }; }); run('fly', () => { TT.box('0'); S.effects = [Object.assign({}, TT.fx.fly)]; }); run('plain', () => {});
    out.active = P.activeId === TT.bram; return out;
  });
  ok(/Cora can't move this turn \(grappled/.test(r.held) && /Bram dashes 60 feet/.test(r.held), 'chase: a second hero who is Grappled does not move; the hero on screen Dashes as before', r.held);
  ok(/Cora dashes 120 feet/.test(r.fly) && /Cora dashes 60 feet/.test(r.plain) && r.active, 'chase: the second hero flies 120 ft with the Fly spell at Speed 0, and Dashes 60 ft as before', [r.fly, r.plain]);
  // a rider
  r = await ev(async () => {
    switchMember(TT.bram, true); TT.box('30'); S.conditions = {}; S.effects = []; Gear.gain(20000); const h = Mounts.buy('riding-horse', true); saveNow();
    const horse = P.members.find(m => m.summon && m.summon.kind === 'mount'), out = { horse: horse ? horse.data.speed : null, name: horse ? horse.data.name : '' };
    out.mounted = Mounts.mount(horse.id);
    const run = (key, set, unset) => { if (set) set(); const g = TT.foe('Goblin Warrior', 100), m = TT.mark(); TT.rig(0.99); Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null);
      out[key] = { log: TT.log(m), list: P.chase ? P.chase.list.map(q => ({ name: q.name, pos: q.pos, dashes: q.dashes, state: q.state })) : null }; if (P.chase) Chase.end(); S.enemies = []; if (unset) unset(); };
    run('ride');
    run('free', () => Mounts.setFree ? Mounts.setFree(horse.id, true) : (P.mountFree = { [horse.id]: true }), () => { delete P.mountFree; });
    run('held', () => { horse.data.conditions = Object.assign({}, horse.data.conditions, { restrained: { source: 'test' } }); }, () => { delete horse.data.conditions.restrained; });
    out.fight = (() => { TT.fight('Goblin Warrior', true); const v = Battle.speedNow(); endCombat(); S.enemies = []; return v; })();
    Mounts.dismount({ free: true }); run('off'); out.active = P.activeId === TT.bram; return out;
  });
  const hs = parseInt(r.horse) || 0;
  ok(r.mounted && hs > 30 && new RegExp(`dashes ${hs * 2} feet, carrying Bram`).test(r.ride.log) && of(r.ride.list, 'Bram').pos === 300 + hs * 2 && of(r.ride.list, 'Bram').dashes === 0, `chase: a mounted hero moves at the mount's Speed (${hs} ft: ${hs * 2} ft a round, it was 60), on the mount's turn (tests/chase-mount-fly.test.js), and the Dash is not his own`, r.ride.log);
  ok(new RegExp(`dashes ${hs * 2} feet, carrying Bram`).test(r.free.log) && of(r.free.list, 'Bram').pos === 300 + hs * 2, 'chase: the same on a mount that acts on its own', r.free.log);
  ok(/can't move this turn \(restrained/.test(r.held.log) && of(r.held.list, 'Bram').pos === 300 && of(r.held.list, 'Bram').state === 'in', 'chase: a rider whose mount is Restrained does not move', r.held.log);
  ok(r.fight === hs && /Bram dashes 60 feet\./.test(r.off.log) && of(r.off.list, 'Bram').dashes === 1 && r.active, 'as before: in a fight the rider has the mount\'s Speed; on foot again he Dashes 60 ft', [r.fight, r.off.log]);

  // ---------- 3. a foe's Speed kept as text ----------
  r = await ev(() => {
    const e = TT.fight('Goblin Warrior'), key = 'e:' + e.id, out = {};
    const at = (v, wet) => { if (v === undefined) delete e.speed; else e.speed = v; e.conditions = {}; if (wet) Situations.setUnderwater(true); const sp = Terrain.speedsOf(key), o = { rules: foeRulesSpeed(e), fight: Range.foeSpeed(e), map: [sp.walk, sp.fly, sp.swim].join('/'), stuck: enemyRestrictions(e).blocked.move || '' }; if (wet) Situations.setUnderwater(false); return o; };
    out.zero = at('0 ft'); out.zeroBare = at('0'); out.num0 = at(0); out.text = at('40 ft., fly 60 ft.'); out.word = at('Speed 10 ft, Swim 40 ft'); out.wordWet = at('Speed 0 ft, Swim 40 ft', true); out.flyOnly = at('fly 50 ft (hover)');
    out.plain = at('30 ft'); out.num = at(40); out.none = at(undefined); out.obj = at({ walk: 30 }); out.obj0 = at({ walk: 0, fly: 40 }); out.eagle = at({ walk: 10, fly: 60 });
    endCombat(); S.enemies = []; const g = TT.foe('Goblin Warrior', 100); g.speed = '0 ft'; const m = TT.mark(); TT.rig(0.99); TT.box('30'); Chase.start({ foes: [g.id], flee: true, distance: 300, where: 'wild' }); Chase.round(false); TT.rig(null); out.chase = TT.log(m); if (P.chase) Chase.end(); S.enemies = [];
    return out;
  });
  ok(r.zero.rules === 0 && r.zero.fight === 0 && r.zero.map === '0/0/0' && /Speed 0/.test(r.zero.stuck) && r.zeroBare.fight === 0 && r.num0.fight === 0 && r.num0.map === '0/0/0', 'a foe whose Speed is the text "0 ft": Speed 0 for the rules, in the fight and on the map (it was 30 ft)', r.zero);
  ok(r.text.rules === 40 && r.text.fight === 60 && r.text.map === '40/60/0' && r.word.rules === 10 && r.word.map === '10/0/40' && r.wordWet.fight === 40 && r.flyOnly.rules === 50 && r.flyOnly.map === '0/50/0', '"40 ft., fly 60 ft." walks 40 and flies 60; "Speed 10 ft, Swim 40 ft" is read whole; a Swim Speed counts underwater', [r.text, r.word, r.wordWet, r.flyOnly]);
  ok(/Goblin Warrior drops out of the chase \(Speed 0\)/.test(r.chase), 'chase: a foe whose Speed is the text "0 ft" drops out', r.chase);
  ok(r.plain.fight === 30 && r.plain.map === '30/0/0' && r.num.fight === 40 && r.none.rules === 30 && r.none.fight === 30 && r.none.map === '30/0/0' && r.obj.fight === 30 && r.obj0.rules === 40 && r.obj0.map === '0/40/0' && r.eagle.rules === 10 && r.eagle.fight === 60,
    'as before: "30 ft", a number, no Speed written (30 ft) and a stat block\'s speeds', [r.plain, r.num, r.none, r.obj0, r.eagle]);

  // ---------- 4. cards that pay with another card's uses ----------
  if (await ev(() => !!SRDEngine.features.SUBCLASSES['Grave Domain'] && !!SRDEngine.features.SUBCLASSES['Light Domain'])) {
    r = await ev(async () => {
      const o = {};
      await TT.make('Mort', '30', 'Cleric', 'Grave Domain', 3); TT.fight('Ogre'); Battle.turn().extraActions = 1;
      o.path = await TT.press('Path to the Grave'); o.again = await TT.press('Path to the Grave');
      TT.fresh(); S.targetId = null; o.none = await TT.press('Path to the Grave');
      TT.tr('Channel Divinity').used = 0; TT.fight('Ogre'); Battle.turn().extraActions = 1; o.window = await TT.press('Channel Divinity', 'Divine Spark');
      await TT.make('Lux', '30', 'Cleric', 'Light Domain', 3); TT.fight('Ogre'); Battle.turn().extraActions = 1;
      o.dawn = await TT.press('Radiance of the Dawn'); Battle.turn().extraActions = 0; o.dawn2 = await TT.press('Radiance of the Dawn');
      return o;
    });
    ok(r.path.took === 'Channel Divinity 1' && r.path.bonus && !r.path.action && r.path.spare === 1, 'Path to the Grave takes a Channel Divinity and the Bonus Action (it left the Bonus Action free); the action is untouched', r.path);
    ok(r.again.took === '' && /Bonus Action already used/.test(r.again.log), '... so a second press in the same turn is refused and spends nothing', r.again.log);
    ok(r.none.took === '' && !r.none.bonus && /no target/.test(r.none.log), 'as before: with no target it spends nothing, and the Bonus Action stays free', r.none);
    ok(r.dawn.took === 'Channel Divinity 1' && r.dawn.action && !r.dawn.bonus && r.dawn.spare === 1, 'Radiance of the Dawn takes a Channel Divinity and the action (it left the action free)', r.dawn);
    ok(r.dawn2.took === '' && /Action already used/.test(r.dawn2.log), '... so a second press in the same turn is refused and spends nothing', r.dawn2.log);
    ok(r.window.took === 'Channel Divinity 1' && r.window.action && r.window.spare === 1, 'as before: an option picked in the Channel Divinity window pays the action once', r.window);
  } else console.log('SKIP: the Player\'s Handbook or Ravenloft pack is not installed (Path to the Grave, Radiance of the Dawn)');
  r = await ev(async () => {
    const o = {};
    await TT.make('Bram', '30', 'Fighter', '', 5); $('charHP').value = 20; hpChanged(true); TT.fight('Ogre', true); $('charHP').value = 20; Battle.turn().extraActions = 1;
    o.wind = await TT.press('Second Wind'); o.surge = await TT.press('Action Surge');
    if (SRDEngine.features.SUBCLASSES['Circle of the Stars']) { await TT.make('Stella', '30', 'Druid', 'Circle of the Stars', 3); TT.fight('Ogre'); Battle.turn().extraActions = 1; o.star = await TT.press('Star Map'); }
    await TT.make('Sora', '30', 'Sorcerer', '', 7); TT.fight('Ogre'); const inn = TT.tr('Innate Sorcery'); if (inn) { inn.used = inn.max; o.innate = await TT.press('Innate Sorcery'); }
    endCombat(); S.enemies = []; return o;
  });
  ok(r.wind.took === 'Second Wind 1' && r.wind.bonus && !r.wind.action && r.wind.spare === 1, 'as before: a card with its own uses (Second Wind) takes one and the Bonus Action', r.wind);
  ok(/Action Surge 1/.test(r.surge.took) && r.surge.spare >= 1, 'as before: Action Surge gives its action', r.surge);
  if (r.star) ok(/Star Map 1/.test(r.star.took) && r.star.action && r.star.spare === 1, 'as before: a card that casts its spell (Star Map: Guiding Bolt) pays the action once', r.star);
  if (r.innate) ok(/Font of Magic 2/.test(r.innate.took) && r.innate.bonus, 'Innate Sorcery bought with 2 Sorcery Points when its uses are gone takes the Bonus Action too', r.innate);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
