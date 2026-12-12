// Experience Points (js/xp.js). Run: node tests/xp.test.js
//   1. the level table   2. XP when a fight ends   3. who gets it   4. the Play tab line and typing a total   5. saved with the character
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

  // ---------- 1: the level table ----------
  let r = await ev(() => ({ need: [1, 2, 3, 4, 5, 11, 20].map(XP.need), lv: [0, 299, 300, 899, 900, 6499, 6500, 354999, 355000, 999999].map(XP.levelFor) }));
  ok(r.need.join() === '0,300,900,2700,6500,85000,355000' && r.lv.join() === '1,1,2,2,3,4,5,19,20,20', 'the XP each level needs follows the Player\'s Handbook table', r);

  // ---------- 2: XP when a fight ends ----------
  r = await ev(() => {
    const out = {}; const es = TT.fight(['Ogre', 'Wolf', 'Goblin Warrior'], 5, TT.bram); out.xp = es.map(e => e.xp);
    es[0].hp = 0; es[1].hp = 0;                                     // the goblin lives
    out.before = [XP.of(TT.bram), XP.of(TT.cora)]; const m0 = TT.mark(); endCombat(); out.l = TT.log(m0);
    out.after = [XP.of(TT.bram), XP.of(TT.cora)]; out.given = es.map(e => !!e.xpGiven);
    // ending again, or a second fight with the same bodies on the table, gives nothing more
    const m1 = TT.mark(); endCombat(); startCombat(); clearTimeout(autoTimer); endCombat(); out.l1 = TT.log(m1); out.again = [XP.of(TT.bram), XP.of(TT.cora)];
    return out;
  });
  ok(r.xp.join() === '450,50,50' && r.before.join() === '0,0' && r.after.join() === '250,250' && r.given.join() === 'true,true,false', 'the XP of the foes at 0 Hit Points is split evenly when the fight ends', [r.xp, r.after, r.given]);
  ok(/500 XP for 2 foes: 250 each for Bram, Cora/.test(r.l) && !/level up/.test(r.l), 'the log says what was earned and by whom', r.l.slice(-140));
  ok(r.again.join() === '250,250' && !/XP/.test(r.l1), 'a foe is counted once', [r.again, r.l1.slice(0, 120)]);

  // ---------- 3: who gets it ----------
  r = await ev(() => {
    const out = {};
    // a dead companion gets no share; a foe that fled or belongs to an adventure gives none
    let es = TT.fight(['Ogre', 'Wolf', 'Wolf'], 5, TT.bram); const d = memberById(TT.cora).data; d.hp = '0'; d.deathSaves = { successes: 0, failures: 3 };
    es[0].hp = 0; es[1].hp = 0; es[1].fled = true; es[2].hp = 0; es[2].campaign = 'enc1'; let m0 = TT.mark(); endCombat(); out.l = TT.log(m0); out.a = [XP.of(TT.bram), XP.of(TT.cora)];
    d.hp = '60'; d.deathSaves = { successes: 0, failures: 0 };
    // a knocked-out foe counts; enough for the next level says so
    XP.set(0, TT.bram); XP.set(0, TT.cora); es = TT.fight(['Ogre', 'Ogre'], 5, TT.bram); es.forEach(e => { e.hp = 0; }); es[0].conditions = { unconscious: { source: 'Knocked out' } }; XP.set(13900, TT.bram);
    m0 = TT.mark(); endCombat(); out.l2 = TT.log(m0); out.b = [XP.of(TT.bram), XP.of(TT.cora)];
    return out;
  });
  ok(r.a.join() === '700,250' && /450 XP for Ogre to Bram/.test(r.l), 'a dead companion gets no share; fled foes and an adventure\'s own foes give none', [r.a, r.l.slice(-100)]);
  ok(r.b.join() === '14350,450' && /Enough XP to level up: Bram \(level 6\)/.test(r.l2) && !/Cora \(level/.test(r.l2), 'reaching the next level\'s total is announced, and levelling up is left to the sheet', [r.b, r.l2.slice(-120)]);

  // ---------- 4: the Play tab line ----------
  r = await ev(async () => {
    const out = {}; switchMember(TT.bram, true); out.lvl = charLevel(); XP.set(1200); showTab('play'); SoloFlow.tab('items'); await settled();   // UI-04: the XP line is on the Attacks, spells and items tab
    out.chip = XP.chipHTML().replace(/<[^>]+>/g, ''); const btn = document.querySelector('button[onclick="XP.edit()"]'); out.inPage = !!btn && btn.offsetParent !== null && /1,200 \/ 14,000 XP/.test(btn.textContent);
    XP.set(20000); out.up = XP.chipHTML().replace(/<[^>]+>/g, ''); out.title = /Enough to level up/.test(XP.chipHTML());
    return out;
  });
  ok(r.chip === '⭐ 1,200 / 14,000 XP' && r.inPage, 'the Play tab shows the total and what the next level needs', [r.chip, r.inPage, r.lvl]);
  ok(/🎉/.test(r.up) && r.title, 'with enough for the next level the line says so', r.up);
  asked.length = 0;
  r = await ev(() => { const out = {}; const p0 = window.prompt; window.prompt = () => '2750'; XP.edit(); out.typed = XP.of(); window.prompt = () => null; XP.edit(); out.cancel = XP.of(); window.prompt = () => 'abc'; XP.edit(); out.junk = XP.of(); window.prompt = p0; return out; });
  ok(r.typed === 2750 && r.cancel === 2750 && r.junk === 2750, 'clicking the line lets you type a total; cancelling or typing no number changes nothing', r);

  // ---------- 5: saved with the character ----------
  r = await ev(() => {
    const out = {}; XP.set(4321, TT.bram); XP.set(111, TT.cora); saveNow(); const d = gatherCharData({ log: false }); out.me = (d.fx || {}).xp;
    switchMember(TT.cora, true); out.cora = XP.of(); out.bramAway = XP.of(TT.bram); takeLongRest(); out.rest = XP.of(); switchMember(TT.bram, true); out.back = XP.of();
    return out;
  });
  ok(r.me === 4321 && r.cora === 111 && r.bramAway === 4321 && r.rest === 111 && r.back === 4321, 'each character\'s total is saved with them and survives switching and rests', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
