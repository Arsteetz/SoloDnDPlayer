// Base-game rules, batch 6 (SRD 5.2.1 spells): Wall of Fire, Blade Barrier, Wall of Thorns, Wall of Ice, Prismatic Wall, Wall of Stone,
// Dragon's Breath, Delayed Blast Fireball (js/spellrules.js). Run: node tests/walls.test.js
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
    const dagger = { id: 11, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' };
    TT.hero = (name, cls, lvl, more) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '90', maxHp: '90', ac: '14', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18 }, saves: {}, spellAbility: 'cha', weapons: [dagger], trackers: [] }, more || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Sela', 'Sorcerer', 17)); await sync();
    addAlly(); applyCharData(TT.hero('Bram', 'Fighter', 10, { hitDice: 'd10', spellAbility: '', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } }), { keepShared: true }); await sync(); saveNow();
    [TT.sela, TT.bram] = P.members.map(m => m.id); switchMember(TT.sela, true);
    const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: 900 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    S.spells = []; TT.sp = {}; ['Fire Bolt', 'Wall of Fire', 'Blade Barrier', 'Wall of Thorns', 'Wall of Ice', 'Prismatic Wall', 'Wall of Stone', "Dragon's Breath", 'Delayed Blast Fireball', 'Silence'].forEach(n => { TT.sp[n] = add(n); });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, hp) => {
      if (S.combat.active) endCombat(); if (S.concentration) Spells.endConcentration('test'); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); switchMember(TT.sela, true);
      P.members.forEach(m => { switchMember(m.id, true); S.conditions = {}; S.effects = []; }); switchMember(TT.sela, true);
      const es = foes.map(f => TT.foe(f, hp)); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 5; });
      TT.to(TT.sela); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.to = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (isMemberId(id) && P.activeId !== id) switchMember(id, true); };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, slotSpell: false, haste: false, mainHaste: false, move: 0, dashes: 0 }); };
    TT.pick = txt => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => x.textContent.trim() === txt); if (b) b.click(); }, 5);
    TT.pickAll = list => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => list.some(t => x.textContent.trim().startsWith(t))); if (b) b.click(); }, 5);
    TT.pickSeq = list => { let k = 0; const t = setInterval(() => { if (k >= list.length) return clearInterval(t); if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => x.textContent.trim().startsWith(list[k])); if (b) { k++; b.click(); } }, 5); return t; };
    TT.slots = () => { for (let i = 1; i <= 9; i++) if (S.spellSlots[i]) S.spellSlots[i].used = 0; };
  });



  // ---------- the walls ----------
  let r = await ev(async () => {
    const out = {}; TT.slots(); const es = TT.fight(['Ogre', 'Ogre']);
    TT.rig(0.01); let m0 = TT.mark(); castSpell(TT.sp['Wall of Fire'], { targets: es.map(e => e.id) }); TT.rig(null); out.cast = TT.log(m0);
    out.hp = es.map(e => e.hp); out.holds = es.map(e => (e.spellHolds || []).map(h => h.spell).join());
    // the end of the Ogre's turn: 5d8 Fire, no save (SRD 5.2.1)
    TT.rig(0.5); TT.to(es[0].id); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); TT.rig(null); out.burn = TT.log(m0); out.hp2 = es[0].hp;
    // the chip's ✕: out of the wall
    SpellFX.leave(es[1].id); out.left = [(es[1].spellHolds || []).length, (es[1].effects || []).length];
    TT.to(TT.sela); Spells.endConcentration('test'); out.end = (es[0].spellHolds || []).length;
    // Wall of Ice: 10d6 only (not 10d6 + 5d6); Wall of Thorns: 7d8 Piercing, then Slashing with a save
    TT.fresh(); TT.slots(); m0 = TT.mark(); castSpell(TT.sp['Wall of Ice'], { targets: [es[0].id] }); out.ice = TT.log(m0);
    TT.fresh(); TT.slots(); m0 = TT.mark(); castSpell(TT.sp['Wall of Thorns'], { targets: [es[0].id] }); out.thorns = TT.log(m0);
    TT.rig(0.99); TT.to(es[0].id); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); TT.rig(null); out.thornsEnd = TT.log(m0);
    TT.to(TT.sela); Spells.endConcentration('test');
    TT.fresh(); TT.slots(); const hp0 = es[0].hp; m0 = TT.mark(); castSpell(TT.sp['Prismatic Wall'], { targets: [es[0].id] }); out.prism = [TT.log(m0), es[0].hp === hp0];
    return out;
  });
  ok(/5d8/.test(r.cast) && r.hp.every(h => h < 200) && r.holds.every(h => h === 'Wall of Fire'), 'Wall of Fire: a DEX save against 5d8 Fire, and the foes stay in it', [r.cast, r.hp, r.holds]);
  ok(/ends its turn in the Wall of Fire/.test(r.burn) && r.hp2 < r.hp[0] && !/save/.test(r.burn), 'the end of its turn in the wall: 5d8 Fire', [r.burn, r.hp2]);
  ok(r.left[0] === 0 && r.left[1] === 0 && r.end === 0, 'the ✕ takes a foe out; the end of the spell frees the rest', [r.left, r.end]);
  ok(/10d6/.test(r.ice) && !/5d6 Cold \(half/.test(r.ice) && !/\+ 5d6/.test(r.ice), 'Wall of Ice: 10d6 Cold when it appears', r.ice);
  ok(/7d8.*Piercing/.test(r.thorns) && !/Slashing \(half/.test(r.thorns) && /DEX save[\s\S]*Slashing/.test(r.thornsEnd), 'Wall of Thorns: 7d8 Piercing, then a DEX save against 7d8 Slashing at the end of each turn', [r.thorns, r.thornsEnd]);
  ok(r.prism[1] && /seven layers/.test(r.prism[0]), 'Prismatic Wall: no damage when it appears', r.prism);

  // ---------- Dragon's Breath, Delayed Blast Fireball ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); const es = TT.fight(['Ogre', 'Ogre']); es[1].dist = 40;
    let t = TT.pick('Fire'); castSpell(TT.sp["Dragon's Breath"], { targets: [TT.bram] }); await wait(80); clearInterval(t);
    out.fx = (Spells.effectsOf(TT.bram).find(x => x.breath) || {}).breath;
    switchMember(TT.bram, true); const b = FX.extraActions().find(x => x.id === "fx:Dragon's Breath"); out.btn = b && b.cost;
    b.run(); await wait(20); out.ticked = [...document.querySelectorAll('#modalContent .breath-pick')].map(x => x.checked);
    TT.rig(0.01); let m0 = TT.mark(); $('breathGo').click(); TT.rig(null); out.breath = TT.log(m0); out.hp = es.map(e => e.hp);
    switchMember(TT.sela, true); Spells.endConcentration('test'); out.gone = !!(Spells.effectsOf(TT.bram).find(x => x.breath));
    // Delayed Blast Fireball
    TT.fresh(); TT.slots(); castSpell(TT.sp['Delayed Blast Fireball'], { targets: es.map(e => e.id) }); out.bead = S.concentration.bead.n;
    m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); const cn = P.activeId === TT.sela ? S.concentration : memberById(TT.sela).data.concentration; out.grow = [TT.log(m0), cn && cn.bead.n];
    TT.to(TT.sela); TT.rig(0.01); m0 = TT.mark(); Spells.endConcentration('set off'); TT.rig(null); out.boom = TT.log(m0);
    return out;
  });
  ok(r.fx && r.fx.type === 'Fire' && r.fx.dice === '3d6' && r.btn === 'action', "Dragon's Breath: the type is asked, the target gets a Magic action", [r.fx, r.btn]);
  ok(r.ticked[0] === true && r.ticked[1] === false && /exhales Fire/.test(r.breath) && r.hp[0] < 200 && r.hp[1] === 200 && !r.gone, 'the Cone: foes within 15 feet ticked, DEX save for half; it ends with Concentration', [r.ticked, r.hp, r.gone]);
  ok(r.bead === 12 && /13d6/.test(r.grow[0]) && r.grow[1] === 13 && /explodes/.test(r.boom) && /13d6/.test(r.boom), 'Delayed Blast Fireball: 12d6, +1d6 at the end of each of your turns, explodes when the spell ends', [r.bead, r.grow, r.boom]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
