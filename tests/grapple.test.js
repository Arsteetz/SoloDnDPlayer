// Grapple and Shove (js/grapple.js). Run: node tests/grapple.test.js
//   1. the buttons and what stops them (size, reach)      2. Grapple: save, the Grappled condition, speed, release
//   3. Shove: Prone or a push      4. a held monster: fights the one holding it or breaks free; the grapple ends when it has to
//   5. Grappler and Tavern Brawler      6. an Auto companion in a monster's grapple      7. the save file
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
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

  // ---------- 1 and 2: Grapple ----------
  let r = await ev(async () => {
    const out = {}; let es = TT.fight(['Ogre', 'Adult Red Dragon', 'Goblin Warrior']); const [ogre, dragon, gob] = es;
    await settled(); out.bar = [...document.querySelectorAll('#battle button')].map(x => x.textContent).filter(t => /Grapple|Shove/.test(t)).length;
    out.dc = Grapple.dc(); out.whyDragon = Grapple.why('grapple', dragon); out.whyOgre = Grapple.why('grapple', ogre);
    S.targetId = dragon.id; let m0 = TT.mark(); Battle.unarmed('grapple'); out.refused = [TT.log(m0), Battle.turn().action, Battle.turn().attacks];
    S.targetId = ogre.id; TT.rig(0.999); m0 = TT.mark(); Battle.unarmed('grapple'); out.saved = [TT.log(m0), TT.held(ogre), Battle.turn().action, Battle.turn().attacks];
    TT.rig(0.001); m0 = TT.mark(); Battle.unarmed('grapple'); out.held = [TT.log(m0), TT.held(ogre), Battle.turn().attacks];
    out.speed = [FX.speed(), Battle.moveLeft()]; out.foeSpeed = Range.foeSpeed(ogre);
    m0 = TT.mark(); TT.rig(0.6); enemyAttack(ogre.id, 0, TT.cora); out.vsOther = TT.log(m0); m0 = TT.mark(); enemyAttack(ogre.id, 0, TT.bram); out.vsHolder = TT.log(m0);
    TT.fresh(); m0 = TT.mark(); Battle.unarmed('grapple'); out.again = TT.log(m0);
    gob.dist = 30; S.targetId = gob.id; const d0 = ogre.dist; m0 = TT.mark(); Range.backOff(10); out.drag = [ogre.dist === d0, gob.dist, /drags Ogre along/.test(TT.log(m0))];
    out.extras = FX.extraActions().map(x => x.name).join(); m0 = TT.mark(); Battle.extra('fx:Release ' + ogre.id); out.rel = [TT.log(m0), TT.held(ogre), FX.speed()];
    // out of reach: it walks up when the movement allows, refuses when it does not
    es = TT.fight(['Ogre'], 30); S.targetId = es[0].id; TT.rig(0.001); m0 = TT.mark(); Battle.unarmed('grapple'); out.walk = [TT.log(m0), es[0].dist, TT.held(es[0]) !== ''];
    es = TT.fight(['Ogre'], 100); S.targetId = es[0].id; m0 = TT.mark(); Battle.unarmed('grapple'); out.far = [TT.log(m0), Battle.turn().action];
    TT.rig(null); return out;
  });
  ok(r.bar === 2 && r.dc === 14, 'the Battle bar has Grapple and Shove; the DC is 8 + Strength modifier + Proficiency Bonus', [r.bar, r.dc]);
  ok(/more than one size larger/.test(r.whyDragon) && r.whyOgre === '' && /Can't grapple/.test(r.refused[0]) && !r.refused[1], 'a Huge dragon is too big for a Medium character (nothing spent); a Large ogre is not', r.refused);
  ok(/STR save: d20\(20\)/.test(r.saved[0]) && /slips the grab/.test(r.saved[0]) && r.saved[1] === '' && r.saved[2] === true && r.saved[3] === 1, 'the target saves: no grapple, and it used one of the two attacks', r.saved);
  ok(/Ogre is Grappled/.test(r.held[0]) && /^pc-.*:14$/.test(r.held[1]) && r.held[2] === 0, 'it fails: Grappled by the character, escape DC 14, second attack used', r.held);
  ok(r.speed[0] === 15 && r.foeSpeed === 0, "the held foe's Speed is 0 and the one holding it moves at half Speed", [r.speed, r.foeSpeed]);
  ok(/Disadvantage/.test(r.vsOther) && /grappled/.test(r.vsOther) && !/Disadvantage/.test(r.vsHolder), 'its attacks have Disadvantage against anyone but the one holding it', [r.vsOther.slice(0, 200), r.vsHolder.slice(0, 120)]);
  ok(/already holds Ogre/.test(r.again), 'no second grapple on the same foe', r.again);
  ok(r.drag[0] && r.drag[1] === 40 && r.drag[2], 'stepping back from the foes drags the held one along', r.drag);
  ok(/Release Ogre/.test(r.extras) && /lets go/.test(r.rel[0]) && r.rel[1] === '' && r.rel[2] === 30, 'a free Release button lets go, and the Speed is whole again', [r.extras, r.rel]);
  ok(r.walk[1] === 5 && r.walk[2] && /moves 25 ft/.test(r.walk[0]) && /100 ft away/.test(r.far[0]) && !r.far[1], 'out of reach it walks up first when the movement allows, and is refused with nothing spent when it does not', [r.walk, r.far]);

  // ---------- 3. Shove ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(['Ogre']); const e = es[0];
    TT.rig(0.001); let t = TT.click('gpProne'); let m0 = TT.mark(); Battle.unarmed('shove'); await settled(); clearInterval(t); out.prone = [TT.log(m0), !!(e.conditions || {}).prone, Battle.turn().attacks];
    t = TT.click('gpPush'); m0 = TT.mark(); Battle.unarmed('shove'); await settled(); clearInterval(t); out.push = [TT.log(m0), e.dist];
    TT.fresh(); e.dist = 5; delete e.conditions.prone; TT.rig(0.999); m0 = TT.mark(); Battle.unarmed('shove'); await settled(); out.saved = [TT.log(m0), e.dist, $('modalOverlay').style.display === 'flex'];
    TT.rig(null); return out;
  });
  ok(/shoves Ogre/.test(r.prone[0]) && r.prone[1] && r.prone[2] === 1, 'Shove, the save fails: knocked Prone when you pick that', r.prone);
  ok(r.push[1] === 10 && /pushed 5 ft/.test(r.push[0]), 'or pushed 5 feet', r.push);
  ok(/holds its ground/.test(r.saved[0]) && r.saved[1] === 5 && !r.saved[2], 'the save succeeds: nothing happens and no question is asked', r.saved);

  // ---------- 4. the held monster ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(['Ogre']); const e = es[0]; const hold = () => { TT.fresh(); TT.rig(0.001); Battle.unarmed('grapple'); };
    hold(); out.held = TT.held(e) !== '';
    // its turn, computer-run: Math.random 0.9 = it stays and fights the one holding it
    const hits = { bram: 0, cora: 0 }; for (let k = 0; k < 8; k++) { const m0 = TT.mark(); TT.rig(0.9); autoMonsterTurn(e); clearTimeout(autoTimer); const l = TT.log(m0); if (/→ Bram/.test(l)) hits.bram++; if (/→ Cora/.test(l)) hits.cora++; $('charHP').value = 60; hpChanged(true); S.conditions = {}; }
    out.hits = hits; out.still = TT.held(e) !== '';
    // 0.2 = it uses the action to break free: d20 5 +5 = 10 against DC 14 fails
    let m0 = TT.mark(); TT.rig(0.2); autoMonsterTurn(e); clearTimeout(autoTimer); out.try1 = [TT.log(m0), TT.held(e) !== ''];
    m0 = TT.mark(); const seq = [0.2, 0.999]; let k = 0; Math.random = () => seq[Math.min(k++, 1)]; autoMonsterTurn(e); clearTimeout(autoTimer); out.try2 = [TT.log(m0), TT.held(e) !== ''];
    // the button while you play the monsters
    hold(); S.combat.turn = S.combat.order.findIndex(o => String(o.id) === String(e.id)); Battle.render(); await settled(); out.btn = !!document.querySelector('#battle button[onclick^="Grapple.escape"]');
    S.combat.turn = S.combat.order.findIndex(o => String(o.id) === String(TT.bram)); Battle.render();
    // pushed out of reach
    m0 = TT.mark(); Range.push(e, 10); Grapple.check(); out.pushed = [TT.held(e), TT.log(m0)]; e.dist = 5;
    // the one holding it drops
    hold(); m0 = TT.mark(); damagePlayer(500, 'a test'); out.down = [TT.held(e), TT.log(m0)];
    $('charHP').value = 60; S.conditions = {}; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true);
    hold(); const h = TT.held(e) !== ''; endCombat(); out.end = [h, TT.held(e)];
    TT.rig(null); return out;
  });
  ok(r.held && r.hits.bram === 8 && r.hits.cora === 0 && r.still, 'a held monster that stays in the fight attacks the one holding it', r.hits);
  ok(/uses its action to break free/.test(r.try1[0]) && /still Grappled by Bram/.test(r.try1[0]) && r.try1[1] && !/To hit/.test(r.try1[0]), 'or it spends its action on a Strength (Athletics) check against the DC: a low roll fails', r.try1);
  ok(/d20\(20\)/.test(r.try2[0]) && /it is free of Bram/.test(r.try2[0]) && !r.try2[1], 'a high roll breaks the grapple', r.try2);
  ok(r.btn, 'while you play the monsters, a held foe gets a Break free button on its turn');
  ok(r.pushed[0] === '' && /out of reach/.test(r.pushed[1]), 'pushed out of reach: the grapple ends', r.pushed);
  ok(r.down[0] === '' && /is down/.test(r.down[1]), 'the one holding it drops to 0 Hit Points: the grapple ends', r.down);
  ok(r.end[0] && r.end[1] === '', 'nothing stays grappled when the fight ends', r.end);

  // ---------- 5. feats ----------
  r = await ev(async () => {
    const out = {}; let es = TT.fight(['Ogre']); let e = es[0];
    S.weapons = [{ id: 70, name: 'Unarmed Strike', ability: 'str', dmgDice: '1d4', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }, { id: 71, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }];
    const seq = v => { let k = 0; Math.random = () => v[Math.min(k++, v.length - 1)]; };
    // no feat: a punch is just a punch
    seq([0.9]); let m0 = TT.mark(); rollAttack(70); out.plain = [TT.held(e), /Punch and Grab|Tavern/.test(TT.log(m0))];
    S.trackers.push({ id: 991, name: 'Feat: Grappler', max: 0, used: 0 }); S.feats.push('Grappler'); FX.invalidate();
    out.has = FX.profile().has('Grappler');
    TT.fresh(); seq([0.9, 0.9, 0.5, 0.001]); m0 = TT.mark(); rollAttack(70); out.pg = [TT.log(m0), TT.held(e) !== '', FX.speed()];
    TT.fresh(); seq([0.9]); m0 = TT.mark(); rollAttack(71); out.adv = TT.log(m0);
    Grapple.release(e, null); S.fx.turn = { punchGrab: true }; Battle.turn().attacks = 1; seq([0.9, 0.9, 0.5, 0.001]); m0 = TT.mark(); rollAttack(70); out.once = TT.held(e);
    // Tavern Brawler
    S.feats = S.feats.filter(f => f !== 'Grappler'); S.trackers = S.trackers.filter(t => t.id !== 991); S.trackers.push({ id: 992, name: 'Feat: Tavern Brawler', max: 0, used: 0 }); S.feats.push('Tavern Brawler'); FX.invalidate();
    es = TT.fight(['Ogre']); e = es[0]; S.weapons = [{ id: 70, name: 'Unarmed Strike', ability: 'str', dmgDice: '1d4', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }];
    seq([0.9]); let t = TT.click('tbPush'); m0 = TT.mark(); rollAttack(70); await settled(); clearInterval(t); out.tb = [TT.log(m0), e.dist];
    e.dist = 5; seq([0.9]); m0 = TT.mark(); rollAttack(70); await settled(); out.tbOnce = [$('modalOverlay').style.display === 'flex', e.dist];
    S.feats = S.feats.filter(f => f !== 'Tavern Brawler'); S.trackers = S.trackers.filter(t => t.id !== 992); FX.invalidate();
    TT.rig(null); return out;
  });
  ok(r.plain[0] === '' && !r.plain[1], 'without a feat an Unarmed Strike only deals its damage', r.plain);
  ok(/Punch and Grab/.test(r.pg[0]) && r.pg[1] && r.pg[2] === 30, 'Grappler: an Unarmed Strike hit also grapples, and holding a foe does not slow the character', [r.pg[0].slice(-260), r.pg[1], r.pg[2]]);
  ok(/Advantage/.test(r.adv) && /Grappler/.test(r.adv), 'Grappler: Advantage on attacks against the creature the character holds', r.adv.slice(0, 200));
  ok(r.once === '', 'Punch and Grab works once a turn', r.once);
  ok(/Tavern Brawler/.test(r.tb[0]) && r.tb[1] === 10 && !r.tbOnce[0] && r.tbOnce[1] === 5, 'Tavern Brawler: the hit can also push 5 feet, once a turn', [r.tb, r.tbOnce]);

  // ---------- 6. an Auto companion held by a monster, 7. the save ----------
  r = await ev(async () => {
    const out = {}; setControl(TT.cora, 'auto');
    let es = TT.fight(['Ogre'], 5, TT.cora); const e = es[0]; S.weapons = []; S.spells = [];
    setCondition('grappled', true, e.id); S.conditions.grappled.mon = { src: e.id, srcName: e.name, by: 'Grab', grp: 'x', escapeDC: 12 };
    TT.rig(0.999); let m0 = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); out.esc = [TT.log(m0), !!S.conditions.grappled, Battle.turn().action];
    es = TT.fight(['Ogre'], 5, TT.cora); S.weapons = [{ id: 77, name: 'Mace', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }]; S.spells = [];
    setCondition('grappled', true, es[0].id); S.conditions.grappled.mon = { src: es[0].id, srcName: 'Ogre', by: 'Grab', grp: 'x', escapeDC: 12 };
    TT.rig(0.6); m0 = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); out.fight = [TT.log(m0), !!S.conditions.grappled];
    setControl(TT.cora, 'player');
    es = TT.fight(['Ogre']); TT.rig(0.001); Battle.unarmed('grapple'); saveNow();
    const saved = JSON.parse(JSON.stringify(P.shared && S.enemies ? S.enemies : [])); out.saved = (saved[0].conditions.grappled || {}).pc === true;
    TT.rig(null); return out;
  });
  ok(/tries to break out/.test(r.esc[0]) && /break/.test(r.esc[0]) && !r.esc[1] && r.esc[2] === true, 'an Auto companion with no melee weapon uses its action to escape a grapple', r.esc);
  ok(/Mace → Ogre/.test(r.fight[0]) && !/break out/.test(r.fight[0]) && r.fight[1], 'one with a melee weapon and enough Hit Points fights the monster holding it instead', r.fight[0].slice(0, 160));
  ok(r.saved, 'the grapple is saved with the fight');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
