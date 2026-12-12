// The Hide action makes a character hidden (js/hide.js). Run: node tests/hide.test.js
//   1. Hide: a failed and a passed Stealth check      2. what being hidden does to attack rolls, and how it ends
//   3. computer-run monsters: attack someone they can see, Search when everyone is hidden      4. Blindsight
//   5. a foe with a clear view on the grid map; the fight ends      6. a feature that hides as a Bonus Action; saves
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
    TT.hero = (name, cls, lvl, ab) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '14', speed: '30', hitDice: 'd8', autoHP: false,
      stats: { str: 10, dex: 16, con: 14, int: 12, wis: 12, cha: 10 }, saves: {}, spellAbility: ab, weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Nyx', 'Rogue', 5, '')); await sync();
    addAlly(); applyCharData(TT.hero('Bram', 'Fighter', 5, ''), { keepShared: true }); await sync(); saveNow();
    [TT.nyx, TT.bram] = P.members.map(m => m.id); switchMember(TT.nyx, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      switchMember(TT.nyx, true); S.weapons = [{ id: 77, name: 'Shortbow', ability: 'dex', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'ranged' }];
      const es = foes.map(f => TT.foe(f)); TT.rig(null); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist || 30; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.nyx); k++) { nextTurn(); clearTimeout(autoTimer); }
      if (P.activeId !== TT.nyx) switchMember(TT.nyx, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.slotSpell = false; };
    TT.hidden = id => Hide.isHidden(id || TT.nyx);
  });

  // ---------- 1 and 2 ----------
  let r = await ev(async () => {
    const out = {}; const es = TT.fight(['Ogre', 'Ogre'], 5);
    TT.rig(0.05); let m0 = TT.mark(); Battle.standard('hide'); out.fail = TT.log(m0); out.h0 = TT.hidden(); out.spent0 = Battle.turn().action;
    TT.fresh(); TT.rig(0.7); m0 = TT.mark(); Battle.standard('hide'); out.pass = TT.log(m0); out.h1 = TT.hidden(); out.dc = Hide.dc(TT.nyx); out.cond = JSON.stringify(S.conditions.invisible);
    await settled(); out.chip = /👻|Invisible/i.test(document.querySelector('#battle').textContent);
    m0 = TT.mark(); TT.rig(0.6); enemyAttack(es[0].id, 0, TT.nyx); out.foeAtk = TT.log(m0); out.h2 = TT.hidden();
    TT.fresh(); m0 = TT.mark(); rollAttack(77); out.atk = TT.log(m0); out.h3 = TT.hidden();
    TT.fresh(); m0 = TT.mark(); rollAttack(77); out.atk2 = TT.log(m0);
    TT.rig(null); return out;
  });
  ok(/fails to hide/.test(r.fail) && !r.h0 && r.spent0 === true, 'a Stealth check under 15: not hidden, the action is spent', r.fail);
  ok(/is hidden/.test(r.pass) && r.h1 && r.dc >= 15 && /"source":"hidden"/.test(r.cond) && new RegExp(`of ${r.dc} or more`).test(r.pass.replace(/\*/g, '')), 'a Stealth check of 15 or more: hidden (Invisible), and the total is what a foe has to reach', [r.pass, r.dc]);
  ok(/Disadvantage/.test(r.foeAtk) && r.h2, "a foe's attack against a hidden character has Disadvantage and does not reveal it", r.foeAtk);
  ok(/Advantage/.test(r.atk) && /no longer hidden \(an attack/.test(r.atk) && !r.h3 && !/Advantage: [^\n]*(unseen|invisible)/i.test(r.atk2), 'the first attack from hiding has Advantage, then the character is no longer hidden', [r.atk, r.atk2]);

  // ---------- 3. monsters ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(['Ogre'], 5); const e = es[0];
    TT.rig(0.7); Battle.standard('hide'); out.h = TT.hidden(); const dc = Hide.dc(TT.nyx);
    // the ogre's turn: Bram is in sight, Nyx is not
    const hits = { nyx: 0, bram: 0 };
    for (let k = 0; k < 12; k++) { const m0 = TT.mark(); TT.rig(TT.rnd0() * 0.5 + 0.2); autoMonsterTurn(e); clearTimeout(autoTimer); const l = TT.log(m0); if (/→ Nyx/.test(l)) hits.nyx++; if (/→ Bram/.test(l)) hits.bram++; e.reacted = false; switchMember(TT.bram, true); $('charHP').value = 60; hpChanged(true); S.conditions = {}; switchMember(TT.nyx, true); }
    out.hits = hits; out.still = TT.hidden();
    // Bram hides too (set by hand): the ogre can only Search
    memberById(TT.bram).data.conditions = { invisible: { source: 'hidden', dc: 18 } };
    TT.rig(0.5); let m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); out.search = TT.log(m0); out.after = [TT.hidden(TT.nyx), TT.hidden(TT.bram)];
    TT.rig(0.999); m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); out.search2 = TT.log(m0); out.after2 = [TT.hidden(TT.nyx), TT.hidden(TT.bram)];
    TT.rig(0.6); m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); out.then = TT.log(m0);
    out.dc = dc; TT.rig(null); return out;
  });
  ok(r.h && r.hits.nyx === 0 && r.hits.bram === 12 && r.still, 'a computer-run monster attacks the character it can see, never the hidden one', r.hits);
  ok(/takes the Search action/.test(r.search) && /finds no one/.test(r.search) && !/To hit/.test(r.search) && r.after.join() === 'true,true', 'with everyone hidden its action is a Search: a low Wisdom (Perception) roll finds no one', r.search);
  ok(/d20\(20\)/.test(r.search2) && /finds Nyx, Bram|finds Bram, Nyx/.test(r.search2) && r.after2.join() === 'false,false' && /To hit/.test(r.then), 'a high roll finds them, and on its next turn it attacks again', [r.search2, r.then.slice(0, 80)]);

  // ---------- 4. Blindsight, 5. the map and the end of the fight ----------
  r = await ev(async () => {
    const out = {}; let es = TT.fight(['Ogre'], 5); const e = es[0];
    TT.rig(0.7); Battle.standard('hide'); memberById(TT.bram).data.conditions = { invisible: { source: 'hidden', dc: 18 } };
    e.senses = 'Blindsight 60 ft.'; TT.rig(0.6); let m0 = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); out.blind = TT.log(m0);
    delete e.senses; await settled(); P.autoMonsters = false; Battle.render(); await settled();
    S.combat.turn = S.combat.order.findIndex(o => String(o.id) === String(e.id)); Battle.render(); await settled(); out.btn = !!document.querySelector('#battle button[onclick^="Hide.search"]');
    out.note = Hide.canHide(TT.nyx);
    endCombat(); out.end = [TT.hidden(TT.nyx), TT.hidden(TT.bram)];
    // on the grid map, in the open, with the foe looking: refused and nothing spent
    es = TT.fight(['Ogre']); const e2 = es[0];
    if (window.BattleMap && BattleMap.toggle) { if (!BattleMap.active()) BattleMap.toggle(); await settled(); }
    out.map = !!(window.BattleMap && BattleMap.active() && BattleMap.placed(TT.nyx) && BattleMap.placed(e2));
    if (out.map) {
      TT.fresh(); TT.rig(0.7); m0 = TT.mark(); Battle.standard('hide'); out.refuse = TT.log(m0); out.rh = TT.hidden(); out.rSpent = Battle.turn().action;
      Terrain.setCover(TT.nyx, 'three-quarters'); TT.fresh(); m0 = TT.mark(); Battle.standard('hide'); out.covered = TT.hidden(); Terrain.setCover(TT.nyx, '');
      Hide.reveal(TT.nyx, null); Light.set(TT.nyx, 'heavy'); TT.fresh(); Battle.standard('hide'); out.fog = TT.hidden(); Light.set(TT.nyx, '');
      BattleMap.toggle(); await settled();
    }
    TT.rig(null); return out;
  });
  ok(/To hit/.test(r.blind) && !/Search/.test(r.blind), 'a monster with Blindsight attacks a hidden character anyway', r.blind.slice(0, 120));
  ok(r.btn, 'while you play the monsters yourself, the foe whose turn it is gets a Search button');
  ok(r.note.ok && /your call/.test(r.note.note || ''), 'without the grid map the app can not see cover: hiding is allowed, with a note', r.note);
  ok(r.end.join() === 'false,false', 'nobody stays hidden once the fight ends', r.end);
  ok(r.map && /can see Nyx/.test(r.refuse) && !r.rh && !r.rSpent, 'on the grid map a foe with a clear view stops the Hide, and nothing is spent', [r.map, r.refuse]);
  ok(r.covered && r.fog, 'Three-Quarters Cover or heavy obscurement makes it possible', [r.covered, r.fog]);

  // ---------- 6. Cunning Action, a spell, the save ----------
  r = await ev(async () => {
    const out = {}; TT.fight(['Ogre']);
    out.extras = FX.extraActions().map(x => x.name).join();
    TT.rig(0.7); let m0 = TT.mark(); const ok = FX.use('Cunning Action', 'Hide', { economy: true }); if (FX.flushAfter) FX.flushAfter(); out.ca = TT.log(m0); out.h = TT.hidden(); out.t = [Battle.turn().bonus, Battle.turn().action];
    saveNow(); out.saved = ((gatherCharData({ log: false }).conditions || {}).invisible || {}).source;
    const d = SRDEngine.findSpell('Fire Bolt'); S.spells = [{ id: 9001, name: d.name, level: 'C' }, { id: 9002, name: 'Minor Illusion', level: 'C' }]; $('spellAbility').value = 'int';
    m0 = TT.mark(); castSpell(9001, { targets: [S.enemies[0].id] }); out.fb = TT.log(m0); out.h2 = TT.hidden();
    TT.rig(null); return out;
  });
  ok(r.h && /is hidden/.test(r.ca) && r.t[0] === true && r.t[1] === false && r.saved === 'hidden', 'Cunning Action: Hide as a Bonus Action works the same way and is saved with the sheet', [r.extras, r.ca, r.t, r.saved]);
  ok(/Advantage/.test(r.fb) && !r.h2 && /no longer hidden/.test(r.fb), 'casting a spell with a Verbal component (with Advantage on its attack) ends it', r.fb);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
