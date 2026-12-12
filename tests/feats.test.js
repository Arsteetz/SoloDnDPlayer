// Base-game rules, batch 7: Potent Cantrip, Overchannel, Mystic Arcanum, Sharpshooter, Crossbow Expert (js/feats.js). Run: node tests/feats.test.js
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
    applyCharData(TT.hero('Vera', 'Wizard', 14, { subClass: 'Evoker', spellAbility: 'int', hitDice: 'd6', stats: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 } })); await sync();
    addAlly(); applyCharData(TT.hero('Wren', 'Warlock', 11, { subClass: 'Fiend Patron', hitDice: 'd8' }), { keepShared: true }); await sync();
    addAlly(); applyCharData(TT.hero('Bram', 'Fighter', 10, { hitDice: 'd10', spellAbility: '', stats: { str: 12, dex: 16, con: 14, int: 10, wis: 10, cha: 10 }, feats: [{ name: 'Sharpshooter' }],
      weapons: [{ id: 21, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }, { id: 22, name: 'Light Crossbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }] }), { keepShared: true }); await sync(); saveNow();
    [TT.vera, TT.wren, TT.bram] = P.members.map(m => m.id); TT.sela = TT.vera; switchMember(TT.vera, true);
    const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: 900 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    S.spells = []; TT.sp = {}; ['Fire Bolt', 'Sacred Flame', 'Fireball'].forEach(n => { TT.sp[n] = add(n); });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.addTo = (who, n) => { switchMember(who, true); const d = SRDEngine.findSpell(n); S.spells.push({ id: 950 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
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



  // ---------- Potent Cantrip, Overchannel ----------
  let r = await ev(async () => {
    const out = {}; TT.slots(); const es = TT.fight(['Ogre']);
    out.has = [Feats.has('Potent Cantrip'), Feats.has('Overchannel')];
    TT.rig(0.01); let m0 = TT.mark(); castSpell(TT.sp['Fire Bolt'], { targets: [es[0].id] }); TT.rig(null); out.miss = [TT.log(m0), es[0].hp];
    TT.fresh(); es[0].hp = 200; TT.rig(0.99); m0 = TT.mark(); castSpell(TT.sp['Sacred Flame'], { targets: [es[0].id] }); TT.rig(null); out.save = [TT.log(m0), es[0].hp];
    // Overchannel: armed, then Fireball at level 3: 8d6 = 48; the second use costs 2d12 x 3 Necrotic
    TT.fresh(); es[0].hp = 200; const b = SpellFX.extras(es[0]).find(x => x.id === 'fx:Overchannel'); out.btn = b && b.cost; b.run();
    TT.rig(0.99); m0 = TT.mark(); castSpell(TT.sp['Fireball'], { targets: [es[0].id], slot: 3 }); TT.rig(null); out.oc1 = [TT.log(m0), es[0].hp, S.fx.overchannel.uses, S.fx.overchannel.armed];
    TT.fresh(); TT.slots(); es[0].hp = 200; SpellFX.extras(es[0]).find(x => x.id === 'fx:Overchannel').run(); const hp0 = parseInt($('charHP').value);
    m0 = TT.mark(); castSpell(TT.sp['Fireball'], { targets: [es[0].id], slot: 3 }); out.oc2 = [TT.log(m0), hp0 - parseInt($('charHP').value)];
    TT.fresh(); TT.slots(); es[0].hp = 200; TT.rig(0.01); castSpell(TT.sp['Fireball'], { targets: [es[0].id], slot: 3 }); TT.rig(null); out.plain = es[0].hp;
    return out;
  });
  ok(r.has[0] && r.has[1], 'an Evoker 14 has Potent Cantrip and Overchannel', r.has);
  ok(/Potent Cantrip/.test(r.miss[0]) && r.miss[1] < 200, 'Potent Cantrip: a missed cantrip deals half damage', r.miss);
  ok(/success/.test(r.save[0]) && r.save[1] < 200, 'Potent Cantrip: a saved cantrip deals half damage', r.save);
  ok(r.btn === 'free' && /8d6\[max\]/.test(r.oc1[0]) && /= 52/.test(r.oc1[0]) && r.oc1[2] === 1 && !r.oc1[3], 'Overchannel: the armed spell deals the most its dice give (8d6 = 48, +4 Empowered Evocation); it disarms', r.oc1);
  ok(/Necrotic/.test(r.oc2[0]) && r.oc2[1] >= 6, 'used again before a Long Rest: 2d12 Necrotic per slot level to the caster', r.oc2);
  ok(r.plain > 152, 'unarmed, the next Fireball rolls as usual', r.plain);

  // ---------- Mystic Arcanum, Sharpshooter ----------
  r = await ev(async () => {
    const out = {}; TT.fight(['Ogre']);
    const id = TT.addTo(TT.wren, 'Eyebite'); TT.to(TT.wren); TT.fresh();
    const s = S.spells.find(x => x.id === id); out.free = [Spells.isFree(s), Spells.freeCast(s)];
    let m0 = TT.mark(); TT.rig(0.99); castSpell(id, { targets: [S.enemies[0].id] }); await wait(40); TT.rig(null); out.cast1 = TT.log(m0);
    if (S.concentration) Spells.endConcentration('test'); TT.fresh(); m0 = TT.mark(); castSpell(id, { targets: [S.enemies[0].id] }); out.cast2 = TT.log(m0);
    // Sharpshooter: long range and an enemy within 5 ft don't give Disadvantage
    switchMember(TT.bram, true); const e = S.enemies[0]; e.dist = 200;
    const ctx = () => { Range.pending = { longRange: true, weapon: S.weapons[0] }; try { return Range.pcCtx(e, true); } finally { Range.pending = null; } };
    out.ss = ctx(); e.dist = 5; Range.pending = { weapon: S.weapons[0] }; out.ss5 = Range.pcCtx(e, true); Range.pending = null;
    S.feats = []; out.no = ctx(); S.feats = [{ name: 'Crossbow Expert' }]; Range.pending = { weapon: S.weapons[1] }; e.dist = 5; out.cbe = Range.pcCtx(e, true); Range.pending = null;
    return out;
  });
  ok(r.free[0] && r.free[1] && /free: once per Long Rest/.test(r.cast1) && /No spell slot/.test(r.cast2), 'Mystic Arcanum: a level 6 Warlock spell once per Long Rest without a slot', r);
  ok(!r.ss.longRange && !r.ss5.hostileNearby && r.no.longRange, 'Sharpshooter: no Disadvantage from long range or an enemy within 5 ft', [r.ss, r.ss5, r.no]);
  ok(!r.cbe.hostileNearby, 'Crossbow Expert: no Disadvantage from an enemy within 5 ft with a crossbow', r.cbe);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
