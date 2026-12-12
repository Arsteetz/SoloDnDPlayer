// Armor details (js/armor.js): the suit's Strength and Stealth columns. Run: node tests/armor.test.js
//   1. reading the suit   2. Stealth   3. Strength and Speed   4. companions, Wild Shape, no suit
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

  await ev(() => {
    TT.wear = (cat, lines, str) => { switchMember(TT.bram, true); S.armor = cat; S.inventory = (lines || []).map((l, k) => Object.assign({ id: 800 + k, qty: 1 }, typeof l === 'string' ? { name: l } : l)); $('statStr').value = str || 16; FX.setArmor(cat); refreshSheet(); };
    TT.pc = () => { const p = Armor.piece(S); return p ? `${p.name}|${p.str}|${p.stealth}` : '-'; };
    TT.stealth = () => { TT.rig(0.5); const m0 = TT.mark(); quickRoll('dex', false, 'stealth'); TT.rig(null); return TT.log(m0); };
  });

  // ---------- 1: reading the suit ----------
  let r = await ev(() => {
    const out = {};
    const t = (cat, lines) => { TT.wear(cat, lines); return TT.pc(); };
    out.worn = t('heavy', [{ name: 'Chain Mail', worn: true }]);
    out.magic = t('medium', ['Rope', '+1 Scale Mail']);
    out.half = t('medium', ['Half Plate Armor']); out.breast = t('medium', ['Breastplate']); out.studded = t('light', ['Studded Leather Armor']); out.padded = t('light', ['Padded Armor']);
    out.plate = t('heavy', ['Plate Armor of Etherealness']); out.mithral = t('heavy', ['Mithral Plate Armor']);
    out.wrongCat = t('light', ['Chain Mail']); out.none = t('none', [{ name: 'Plate Armor', worn: true }]); out.shield = t('heavy', ['Shield', 'Splint Armor']);
    out.manual = t('light', [{ name: 'Chain Mail', worn: true }, 'Leather Armor']);
    out.gone = t('heavy', [{ name: 'Chain Mail', qty: 0 }]);
    return out;
  });
  ok(r.worn === 'Chain Mail|13|true' && r.magic === 'Scale Mail|0|true' && r.plate === 'Plate Armor|15|true', 'the suit is read from the Inventory, magic names included', [r.worn, r.magic, r.plate]);
  ok(r.half === 'Half Plate Armor|0|true' && r.breast === 'Breastplate|0|false' && r.studded === 'Studded Leather Armor|0|false' && r.padded === 'Padded Armor|0|true' && r.shield === 'Splint Armor|15|true', 'each suit has the book\'s Strength and Stealth entries', [r.half, r.breast, r.studded, r.padded, r.shield]);
  ok(r.mithral === 'Plate Armor|0|false', 'Mithral armor has no Strength requirement and no Stealth Disadvantage', r.mithral);
  ok(r.wrongCat === '-' && r.none === '-' && r.manual === 'Leather Armor|0|false' && r.gone === '-', 'a suit of another category than the one picked, no armor, or none left: not counted', [r.wrongCat, r.none, r.manual, r.gone]);

  // ---------- 2: Stealth ----------
  r = await ev(() => {
    const out = {};
    TT.wear('light', ['Padded Armor']); out.padded = TT.stealth();
    TT.wear('medium', ['Scale Mail']); out.scale = TT.stealth();
    TT.wear('medium', ['Breastplate']); out.breast = TT.stealth();
    TT.wear('heavy', ['Mithral Plate Armor']); out.mithral = TT.stealth();
    TT.wear('heavy', []); out.heavyNoSuit = TT.stealth();
    TT.wear('medium', []); out.medNoSuit = TT.stealth();
    TT.wear('heavy', ['Plate Armor']); TT.rig(0.5); const m0 = TT.mark(); quickRoll('dex', false, 'acrobatics'); TT.rig(null); out.acro = TT.log(m0);
    return out;
  });
  ok(/Disadvantage: Padded Armor/.test(r.padded) && /Disadvantage: Scale Mail/.test(r.scale), 'Padded Armor and Scale Mail give Stealth Disadvantage, though they are not heavy', [r.padded, r.scale]);
  ok(!/Disadvantage/.test(r.breast) && !/Disadvantage/.test(r.mithral), 'a Breastplate or Mithral armor does not', [r.breast, r.mithral]);
  ok(/Disadvantage: heavy armor/.test(r.heavyNoSuit) && !/Disadvantage/.test(r.medNoSuit), 'with no suit in the Inventory it is as before: heavy armor only', [r.heavyNoSuit, r.medNoSuit]);
  ok(!/Disadvantage/.test(r.acro), 'only Stealth checks are affected', r.acro);

  // ---------- 3: Strength and Speed ----------
  r = await ev(async () => {
    const out = {};
    TT.wear('heavy', ['Plate Armor'], 14); out.weak = FX.speed(); out.hint = $('fxAcHint') ? $('fxAcHint').textContent : '';
    TT.wear('heavy', ['Plate Armor'], 15); out.strong = FX.speed(); out.hint2 = $('fxAcHint') ? $('fxAcHint').textContent : '';
    TT.wear('heavy', ['Chain Mail'], 12); out.chain12 = FX.speed(); TT.wear('heavy', ['Chain Mail'], 13); out.chain13 = FX.speed();
    TT.wear('heavy', ['Ring Mail'], 8); out.ring = FX.speed(); TT.wear('heavy', ['Mithral Splint Armor'], 8); out.mith = FX.speed();
    // in a fight the movement budget follows it
    TT.wear('heavy', ['Splint Armor'], 10); const es = TT.fight(['Ogre'], 30, TT.bram); TT.wear('heavy', ['Splint Armor'], 10); TT.fresh(); out.budget = Battle.speedNow();
    return out;
  });
  ok(r.weak === 20 && r.strong === 30 && /Plate Armor, needs STR 15: Speed -10 ft, Stealth Disadvantage/.test(r.hint) && /STR 15 met/.test(r.hint2), 'Plate Armor below Strength 15: Speed 10 feet lower, and the sheet says why', [r.weak, r.strong, r.hint, r.hint2]);
  ok(r.chain12 === 20 && r.chain13 === 30 && r.ring === 30 && r.mith === 30, 'Chain Mail needs 13; Ring Mail and Mithral armor need none', [r.chain12, r.chain13, r.ring, r.mith]);
  ok(r.budget === 20, 'the fight\'s movement uses the lower Speed', r.budget);

  // ---------- 4: companions, Wild Shape ----------
  r = await ev(() => {
    const out = {}; if (S.combat.active) endCombat(); TT.wear('heavy', ['Plate Armor'], 10); switchMember(TT.cora, true); out.coraSelf = FX.speed();
    const d = memberById(TT.bram).data; out.bramAway = FX.speedOf(TT.bram); out.slow = Armor.slow(d);
    switchMember(TT.bram, true); out.back = FX.speed(); TT.wear('heavy', [], 10); out.noSuit = FX.speed();
    return out;
  });
  ok(r.coraSelf === 30 && r.bramAway === 20 && r.slow === 10 && r.back === 20, 'it follows each character, also when another one is on screen', r);
  ok(r.noSuit === 30, 'no suit found: no Strength check, as before', r.noSuit);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
