// Costly spell components (js/components.js). Run: node tests/components.test.js
//   1. reading a spell's material line   2. used up from the Inventory   3. paid from the purse   4. refused   5. Auto companions and spells that keep their material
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
    TT.cleric = () => { switchMember(TT.cora, true); S.spells = [{ id: 9201, name: 'Protection from Evil and Good', level: '1', prepared: true }, { id: 9202, name: 'Identify', level: '1', prepared: true }, { id: 9203, name: 'Bless', level: '1', prepared: true }, { id: 9204, name: 'Stoneskin', level: '4', prepared: true }];
      for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 4 ? 4 : 0; S.spellSlots[l].used = 0; } $('spellAbility').value = 'wis'; S.inventory = []; S.concentration = null; S.effects = []; TT.purse(0, 0); refreshSheet(); saveNow(); };
    TT.purse = (g, p) => { $('cur-gp').value = g; $('cur-pp').value = p; };
    TT.coins = () => [+$('cur-gp').value, +$('cur-pp').value].join();
    TT.inv = () => S.inventory.map(i => `${i.name}x${i.qty}`).join();
    TT.give = (name, qty) => { S.inventory.push({ id: Date.now() + Math.random(), name, qty: qty || 1 }); };
    TT.cast = id => { TT.fresh(); Battle.turn().slotSpell = false; Battle.turn().reaction = false; S.concentration = null; const m0 = TT.mark(); const res = castSpell(id, { targets: [P.activeId] }); return { res, l: TT.log(m0), used: [1, 4].map(l => S.spellSlots[l].used).join(), inv: TT.inv(), coins: TT.coins() }; };
    TT.sp = n => SRDEngine.findSpell(n);
  });

  // ---------- 1: reading the material line ----------
  let r = await ev(() => {
    const c = n => Components.costly(TT.sp(n)).map(p => `${p.key}:${p.gp}:${p.consumed ? 'used' : 'kept'}${p.each ? ':each' : ''}`).join(' | ');
    return { rev: c('Revivify'), id: c('Identify'), clone: c('Clone'), astral: c('Astral Projection'), tr: c('True Resurrection'), legend: c('Legend Lore'), fb: c('Fireball'), ts: c('True Strike'), pe: c('Protection from Evil and Good') };
  });
  ok(r.rev === 'diamond:300:used' && r.tr === 'diamonds:25000:used' && r.pe === 'holy water:25:used', 'a consumed material and its price are read from the spell', [r.rev, r.tr, r.pe]);
  ok(r.id === 'pearl:100:kept' && r.fb === '' && r.ts === '', 'a material the spell keeps, a material with no price and a weapon worth 1 CP are not consumed', [r.id, r.fb, r.ts]);
  ok(r.clone === 'diamond:1000:used | sealable vessel:2000:kept' && r.legend === 'incense:250:used | four ivory strips:50:kept' && r.astral === 'jacinth:1000:used:each | silver bar:100:used:each', 'spells with two materials: each is read on its own', [r.clone, r.legend, r.astral]);

  // ---------- 2: used up from the Inventory ----------
  asked.length = 0;
  r = await ev(() => { TT.cleric(); TT.fight(['Goblin'], 30, TT.cora); TT.give('Holy Water', 2); TT.purse(100, 0); const a = TT.cast(9201), b = TT.cast(9201); return { a, b }; });
  ok(r.a.res !== false && r.a.inv === 'Holy Waterx1' && r.a.used === '1,0' && r.a.coins === '100,0' && /consumes its material: Holy Water \(1 left\)/.test(r.a.l), 'the material comes out of the Inventory and no coins are touched', [r.a.res, r.a.inv, r.a.used, r.a.coins, r.a.l.slice(-90)]);
  ok(r.b.res !== false && r.b.inv === '' && r.b.used === '2,0' && /the last one/.test(r.b.l) && asked.length === 0, 'the last one is used and its line leaves the Inventory, with no question asked', [r.b.inv, r.b.used, asked.length]);

  // ---------- 3: paid from the purse ----------
  r = await ev(() => { TT.purse(30, 0); return TT.cast(9201); });
  ok(asked.length === 1 && /needs a flask of Holy Water worth 25\+ GP, which the spell consumes[\s\S]*Take 25 GP from the purse/.test(asked[0]) && r.res !== false && r.coins === '5,0' && r.used === '3,0' && /25 GP from the purse/.test(r.l), 'with none in the Inventory you are asked, and the price comes out of the purse', [asked[0], r.coins, r.used]);
  r = await ev(() => { TT.purse(5, 3); S.spellSlots[1].used = 0; return TT.cast(9201); });
  ok(asked.length === 2 && r.res !== false && r.coins === '0,1', 'Platinum Pieces are changed when the Gold Pieces run short', r.coins);

  // ---------- 4: refused ----------
  r = await ev(() => { TT.purse(4, 2); return TT.cast(9201); });
  ok(r.res === false && asked.length === 2 && r.used === '1,0' && r.coins === '4,2' && /can't cast Protection from Evil and Good: it needs a flask of Holy Water worth 25\+ GP[\s\S]*purse holds less than 25 GP/.test(r.l), 'too few coins and no material: the spell is not cast and nothing is spent', [r.res, r.used, r.coins, r.l.slice(0, 200)]);
  sayYes = false;
  r = await ev(() => { TT.purse(50, 0); return TT.cast(9201); });
  ok(r.res === false && asked.length === 3 && r.used === '1,0' && r.coins === '50,0', 'saying no to the purse leaves the slot and the coins alone', [r.res, r.used, r.coins]);
  sayYes = true;
  r = await ev(() => {
    const out = {}; TT.purse(0, 0); const chk = n => { const c = Components.check(Object.assign({ name: n }, TT.sp(n)), [P.activeId]); return c ? (c.no ? 'no' : 'ok') : 'free'; };
    S.inventory = []; TT.give('Diamond (50 GP)', 1); out.cheap = chk('Raise Dead');
    S.inventory = []; TT.give('Diamond dust', 3); out.dust = chk('Revivify'); out.dustOk = chk('Stoneskin');
    S.inventory = []; TT.give('Diamond (500 gp)', 1); out.priced = chk('Raise Dead'); out.rev = chk('Revivify'); out.res = chk('Resurrection');
    S.inventory = []; TT.give('Diamonds', 1); out.plural = chk('True Resurrection');
    S.inventory = []; TT.give('Diamond', 1); out.plain = chk('Revivify');
    S.inventory = []; return out;
  });
  ok(r.cheap === 'no' && r.priced === 'ok' && r.rev === 'ok' && r.res === 'no', 'a price in the item\'s name has to reach the spell\'s price', r);
  ok(r.dust === 'no' && r.dustOk === 'ok' && r.plural === 'ok' && r.plain === 'ok', 'diamond dust is not a diamond; a plain "Diamond" line is taken at its word', r);

  // ---------- 5: Auto companions, and spells that keep their material ----------
  const before = asked.length;
  r = await ev(() => {
    const out = {}; TT.purse(500, 0); S.inventory = [];
    const m = memberById(TT.cora); m.control = 'auto'; out.lacks = Components.lacks(TT.sp('Stoneskin')); out.auto = TT.cast(9204); TT.give('Diamond dust (100 GP)', 1); out.lacks2 = Components.lacks(TT.sp('Stoneskin')); out.auto2 = TT.cast(9204); m.control = 'player';
    out.bless = TT.cast(9203); endCombat(); out.id = TT.cast(9202);      // Identify takes 1 minute: out of the fight
    return out;
  });
  ok(r.lacks === true && r.auto.res === false && r.auto.coins === '500,0' && r.auto.used === '1,0' && asked.length === before, 'an Auto companion never pays from the purse: without the material it does not cast', [r.lacks, r.auto.res, r.auto.coins, r.auto.used]);
  ok(r.lacks2 === false && r.auto2.res !== false && r.auto2.inv === '' && r.auto2.used === '1,1' && r.auto2.coins === '500,0', 'with the material in the Inventory the Auto companion casts and uses it up', [r.auto2.res, r.auto2.inv, r.auto2.used]);
  ok(/casts Identify/.test(r.id.l) && /casts Bless/.test(r.bless.l) && r.bless.coins === '500,0' && asked.length === before && !/consumes its material/.test(r.id.l + r.bless.l), 'spells that keep their material (Identify, Bless) cast as before', [r.id.res, r.bless.res, r.bless.coins]);

  // the purse and the Inventory are saved with the sheet
  r = await ev(() => { TT.purse(40, 0); S.inventory = []; S.spellSlots[1].used = 0; TT.cast(9201); saveNow(); const d = gatherCharData({ log: false }); return { gp: String((d.currency || {}).gp), ui: $('cur-gp').value }; });
  ok(r.gp === '15' && r.ui === '15', 'the coins spent are in the saved sheet', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
