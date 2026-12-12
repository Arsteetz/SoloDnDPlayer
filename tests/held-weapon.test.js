// Magic weapons: "while you hold it" magic needs the weapon in the set in hand (Frost Brand), "while attuned" magic does not
// (Berserker Axe; Staff of Fire, Frost, Power, the Magi and the Woodlands held too), and a magic weapon typed on the Weapons list alone can be attuned. Run: node tests/held-weapon.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept('Longsword'));
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '44', maxHp: '44', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    window.T = {
      resist: () => { FX.invalidate(); return FX.profile().of('resist').some(x => [].concat(x.value).includes('fire')); },
      hp: () => { FX.invalidate(); return FX.profile().of('hp').some(x => x.src === 'Berserker Axe'); },
      give: name => { $('newItemName').value = name; $('newItemQty').value = '1'; addItem(); const l = S.inventory.find(i => i.name === name); setItemAttuned(l.id, true); return l; },
      cold: w => { FX.invalidate(); return SRDEngine.features.weaponProfile(FX.profile(), w).extraDamage.some(x => x.type === 'cold'); },
      row: l => S.weapons.find(w => String(w.invId) === String(l.id))
    };
  });

  // ---------- Frost Brand: Resistance to Fire only while held ----------
  let r = await ev(() => {
    const fb = T.give('Frost Brand'), w = T.row(fb), e = Equip.ensure(), out = {};
    out.row = !!w; Equip.hold('melee', 'main', w.id); Equip.switchTo('melee'); out.held = T.resist();
    S.weapons.push({ id: newId(), name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    const ls = S.weapons[S.weapons.length - 1]; Equip.ensure(); Equip.hold('melee', 'main', ls.id); out.stowed = T.resist(); out.where = Equip.setOf(w.id);
    Equip.hold('ranged', 'main', w.id); out.otherSet = T.resist(); Equip.switchTo('ranged'); out.switched = T.resist(); Equip.switchTo('melee'); out.back = T.resist();
    Equip.hold('melee', 'main', w.id); setItemAttuned(fb.id, false); out.unattuned = T.resist(); setItemAttuned(fb.id, true); out.again = T.resist();
    return out;
  });
  ok(r.row && r.held, 'Frost Brand attuned and in hand: Resistance to Fire', r);
  ok(!r.stowed && r.where === null, 'a plain Longsword in hand, Frost Brand in the backpack: no Resistance to Fire', r);
  ok(!r.otherSet && r.switched && !r.back, 'Frost Brand in the other set: only while that set is in hand', r);
  ok(!r.unattuned && r.again, 'in hand but not attuned: no Resistance', r);

  // ---------- Berserker Axe: "while attuned" works stowed ----------
  r = await ev(() => {
    const ax = T.give('Berserker Axe'), w = T.row(ax); const out = { row: !!w };
    out.held = T.hp(); Equip.hold('melee', 'main', S.weapons.find(x => x.name === 'Longsword').id); out.inSet = Equip.setOf(w.id); out.stowed = T.hp();
    CursedItems.breakAll('Remove Curse'); out.off = T.hp() || ax.attuned; removeItem(ax.id); return out;   // the axe is cursed (js/curseditems.js): only breaking the curse ends the Attunement
  });
  ok(r.row && r.stowed && r.held && !r.off, 'Berserker Axe: HP bonus while attuned, in hand or stowed', r);

  // ---------- a magic weapon typed on the Weapons list alone ----------
  r = await ev(() => {
    S.inventory.filter(i => i.itemId === 'frost-brand').forEach(i => removeItem(i.id));
    const w = { id: newId(), name: 'Frost Brand Scimitar', ability: 'dex', dmgDice: '1d6', dmgType: 'Slashing', isProf: true, range: 'melee' };
    S.weapons.push(w); renderInventory();
    const l = S.inventory.find(i => String(i.id) === String(w.invId)), box = !!document.querySelector(`#inventoryList input[onchange^="Equip.attune(${l && l.id},"]`);
    const out = { line: l && { name: l.name, itemId: l.itemId, qty: l.qty }, box, before: T.cold(w) };
    setItemAttuned(l.id, true); Equip.hold('melee', 'main', w.id); out.after = T.cold(w); out.resist = T.resist();
    renderInventory(); out.lines = S.inventory.filter(i => i.itemId === 'frost-brand').length;
    removeItem(l.id); out.rowGone = !S.weapons.includes(w); renderInventory(); out.noRebirth = !S.inventory.some(i => i.itemId === 'frost-brand');
    return out;
  });
  ok(r.line && r.line.itemId === 'frost-brand' && r.line.qty === 1 && r.box, 'a Frost Brand row with no Inventory line gets one, with its Attuned box', r);
  ok(!r.before && r.after && r.resist, 'attuned: its cold damage and Resistance to Fire apply', r);
  ok(r.lines === 1 && r.rowGone && r.noRebirth, 'one line only; removing it takes the row and nothing comes back', r);

  // ---------- Staff of Fire / Frost / Power: "while you hold it" needs the staff in the set in hand ----------
  r = await ev(() => {
    const p = () => { FX.invalidate(); return FX.profile(); }, res = t => p().of('resist').some(x => [].concat(x.value).includes(t));
    const ac = () => p().of('ac').filter(x => x.src === 'Staff of Power').length, sv = () => p().of('save').filter(x => x.src === 'Staff of Power').length, sa = () => p().of('spellAtk').filter(x => x.src === 'Staff of Power').length;
    const ls = S.weapons.find(x => x.name === 'Longsword'), out = {};
    [['Staff of Fire', 'fire'], ['Staff of Frost', 'cold']].forEach(([n, t]) => {
      const l = T.give(n); renderInventory(); const w = T.row(l) || S.weapons.find(x => x.itemId === l.itemId); const o = out[t] = { row: w && w.name, magic: w && SRDEngine.features.weaponProfile(FX.profile(), w).magic };
      Equip.hold('melee', 'main', ls.id); Equip.switchTo('melee', true); o.stowed = res(t);
      Equip.hold('melee', 'main', w.id); o.held = res(t); Equip.switchTo('ranged', true); o.otherSet = res(t); Equip.switchTo('melee', true);
      setItemAttuned(l.id, false); o.unattuned = res(t); removeItem(l.id); o.gone = res(t) || S.weapons.includes(w);
    });
    const l = T.give('Staff of Power'); renderInventory(); const w = S.weapons.find(x => x.itemId === l.itemId);
    Equip.hold('melee', 'main', ls.id); out.power = { stowed: [ac(), sv(), sa()].join() }; Equip.hold('melee', 'main', w.id); out.power.held = [ac(), sv(), sa()].join(); out.power.magic = SRDEngine.features.weaponProfile(FX.profile(), w).magic;
    removeItem(l.id); Equip.hold('melee', 'main', ls.id);
    ['Staff of the Magi', 'Staff of the Woodlands'].forEach(n => {
      const sa = () => p().of('spellAtk').filter(x => x.src === n).length, adv = () => p().of('adv').filter(x => x.src === n && x.target === 'save_vs_spell').length;
      const l = T.give(n); renderInventory(); const w = S.weapons.find(x => x.itemId === l.itemId); Equip.hold('melee', 'main', ls.id); Equip.switchTo('melee', true);
      out[n] = { stowed: [sa(), adv()].join() }; Equip.hold('melee', 'main', w.id); out[n].held = [sa(), adv()].join(); out[n].magic = SRDEngine.features.weaponProfile(FX.profile(), w).magic;
      removeItem(l.id); Equip.hold('melee', 'main', ls.id);
    });
    return out;
  });
  ['fire', 'cold'].forEach(t => {
    const o = r[t];
    ok(/Quarterstaff$/.test(o.row || '') && o.magic === 0, `Staff of ${t === 'fire' ? 'Fire' : 'Frost'}: a plain Quarterstaff row for the weapon sets`, o);
    ok(!o.stowed && o.held && !o.otherSet && !o.unattuned && !o.gone, `... its Resistance to ${t} only while attuned and in the set in hand`, o);
  });
  ok(r.power.stowed === '0,0,0' && r.power.held === '1,1,1' && r.power.magic === 2, 'Staff of Power: +2 AC, saves and spell attacks only while in hand; its +2 Quarterstaff either way', r.power);
  ok(r['Staff of the Magi'].stowed === '0,0' && r['Staff of the Magi'].held === '1,1' && r['Staff of the Magi'].magic === 2, 'Staff of the Magi: +2 spell attacks and Advantage on saves against spells only while in hand', r['Staff of the Magi']);
  ok(r['Staff of the Woodlands'].stowed === '0,0' && r['Staff of the Woodlands'].held === '1,0' && r['Staff of the Woodlands'].magic === 2, 'Staff of the Woodlands: +2 spell attacks only while in hand', r['Staff of the Woodlands']);

  // ---------- engine data with no weapon sets: carried is enough (as before) ----------
  r = await ev(() => { const F = SRDEngine.features, base = { level: 5, className: 'Fighter', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } };
    const res = d => F.derive(Object.assign({}, base, d)).of('resist').some(x => [].concat(x.value).includes('fire'));
    return { none: res({ inventory: [{ id: 1, name: 'Frost Brand', itemId: 'frost-brand', qty: 1, attuned: true }] }),
      stowed: res({ inventory: [{ id: 1, name: 'Frost Brand', itemId: 'frost-brand', qty: 1, attuned: true }], weapons: [{ id: 9, name: 'Frost Brand Longsword', invId: 1 }], equip: { active: 'melee', sets: { melee: { main: null, off: null }, ranged: { main: null, off: null } } } }) }; });
  ok(r.none && !r.stowed, 'engine: no sets means carried counts; sets without it in hand do not', r);

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
