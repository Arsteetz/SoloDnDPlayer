// Supernatural gifts: Blessings and Charms (js/gifts.js). Run: node tests/gifts.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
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
    TT.give = (name, att, qty) => { $('newItemName').value = name; $('newItemQty').value = String(qty || 1); addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    TT.drop = name => { S.inventory.filter(i => i.name === name || String(i.name).startsWith(name + ' (')).forEach(i => removeItem(i.id)); };
    TT.castItem = (name, i, n, foes) => { const m = TT.mark(); const c0 = Spells.castCount || 0; ItemFX.cast(name, i, n); if (Battle.armed && Battle.armed.kind === 'spell') { (foes || []).forEach(id => { if (Battle.armed && Battle.armed.kind === 'spell') Battle.pick(id); }); if (Battle.armed && Battle.armed.kind === 'spell') Battle.castPicked(); } if ($('modalOverlay').style.display === 'flex') { const b = [...document.querySelectorAll('#modalContent button')].find(x => /^(Cast|Confirm|OK)/i.test(x.textContent) && !x.disabled); if (b) b.click(); } return { log: TT.log(m), cast: (Spells.castCount || 0) > c0 }; };
    TT.idx = (e, re) => (e.attacks || []).findIndex(a => re.test(a.name));
  });

  // ---------- the item list ----------
  let r = await ev(() => { const all = Object.values(SRDEngine.ITEMS); const done = all.filter(x => x.ifx); return { n: done.length, names: Object.keys(ItemFX.RULES).length, wand: (SRDEngine.ITEMS[Object.keys(SRDEngine.ITEMS).find(k => SRDEngine.ITEMS[k].name === 'Wand of the War Mage +2')] || {}).fx, text: (all.find(x => x.name === 'Ring of Swimming') || {}).text, missing: Object.keys(ItemFX.RULES).filter(n => !all.some(x => x.name === n)) }; });
  ok(r.n === r.names - r.missing.length && r.n >= 60, `${r.n} items get rules (every name in the list that a loaded pack has)`, r.missing);
  ok(r.wand && r.wand.some(x => x.type === 'spellAtk' && x.value === 2), 'Wand of the War Mage +2: +2 spell attacks', r.wand);
  ok(/Applied by the app: Swim Speed 40 ft on the map\.$/.test(r.text), "the item's text says what the app applies", r.text);
  r = await ev(() => Object.entries(ItemFX.CASTS).flatMap(([n, l]) => l.map(c => c.spell)).filter(s => !SRDEngine.findSpell(s)));
  ok(!r.length, 'every spell cast from an item is in the spell list', r);
  r = await ev(() => { const before = Object.values(SRDEngine.ITEMS).filter(x => x.ifx).map(x => x.text.length + (x.fx || []).length).join(); ItemFX.enrich(); return before === Object.values(SRDEngine.ITEMS).filter(x => x.ifx).map(x => x.text.length + (x.fx || []).length).join(); });
  ok(r, 'enriching twice changes nothing', r);

  // ---------- always on ----------
  r = await ev(() => { switchMember(TT.bram, true); const it = TT.give('Mantle of Spell Resistance'); const a = advSources('save_vs_spell').slice(); setItemAttuned(it.id, true); const b = advSources('save_vs_spell').slice(); TT.drop('Mantle of Spell Resistance'); return { a, b, c: advSources('save_vs_spell') }; });
  ok(!r.a.includes('Mantle of Spell Resistance') && r.b.includes('Mantle of Spell Resistance') && !r.c.length, 'Mantle of Spell Resistance: Advantage on saves against spells, only while attuned', r);
  r = await ev(() => { const a = skillTotal('sleight'); TT.give('Gloves of Thievery'); const b = skillTotal('sleight'); TT.drop('Gloves of Thievery'); return { a: a.total, b: b.total, l: b.labels }; });
  ok(r.b === r.a + 5 && /Gloves of Thievery \+5/.test(r.l), 'Gloves of Thievery: +5 Sleight of Hand', r);
  r = await ev(() => { const F = SRDEngine.features; const w = { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', dmgType: 'Bludgeoning' }, ls = { name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing' };
    const a = F.weaponProfile(FX.profile(), w), al = F.weaponProfile(FX.profile(), ls); TT.give('Wraps of Unarmed Power +2'); const b = F.weaponProfile(FX.profile(), w), bl = F.weaponProfile(FX.profile(), ls); TT.drop('Wraps of Unarmed Power +2');
    return { hit: [a.toHit, b.toHit], dmg: [a.dmgBonus, b.dmgBonus], ls: [al.toHit, bl.toHit, al.dmgBonus, bl.dmgBonus] }; });
  ok(r.hit[1] === r.hit[0] + 2 && r.dmg[1] === r.dmg[0] + 2, 'Wraps of Unarmed Power +2: +2 to hit and damage with Unarmed Strikes', r);
  ok(r.ls[0] === r.ls[1] && r.ls[2] === r.ls[3], '... and nothing on a Longsword', r.ls);
  r = await ev(() => { switchMember(TT.cora, true); $('spellAbility').value = 'wis'; updateSpellStats(); const a = $('spellAtk').textContent; const it = TT.give('Wand of the War Mage +2', true); updateSpellStats(); const b = $('spellAtk').textContent, x = spellAtkBonus();
    const e = TT.foe('Goblin Warrior'); S.targetId = e.id; const m = TT.mark(); rollSpellAttack(); const log = TT.log(m); TT.drop('Wand of the War Mage +2'); S.enemies = []; updateSpellStats(); return { a, b, x, log, c: spellAtkBonus() }; });
  ok(r.x === 2 && parseInt(r.b) === parseInt(r.a) + 2 && r.c === 0, 'Wand of the War Mage +2 (attuned): spell attack +2 on the sheet', r);
  ok(new RegExp(`\\+${parseInt(r.b)} =`).test(r.log.replace(/\s+/g, ' ')), 'and in the Spell Attack roll', r.log);
  r = await ev(() => { const n0 = S.weapons.length; const it = TT.give('Staff of Power', true); const row = S.weapons.find(w => w.itemId === it.itemId); const wp = row && SRDEngine.features.weaponProfile(FX.profile(), row);
    const out = { row: row && row.name, magic: wp && wp.magic, n: S.weapons.length - n0 }; out.stowed = Equip.setOf(row.id) ? 'in a set' : spellAtkBonus();
    Equip.hold('melee', 'main', row.id); Equip.switchTo('melee', true); FX.invalidate(); out.atk = spellAtkBonus(); renderInventory(); out.n2 = S.weapons.length - n0; S.weapons = S.weapons.filter(w => w !== row); renderInventory(); out.n3 = S.weapons.length - n0; TT.drop('Staff of Power'); switchMember(TT.bram, true); return out; });
  ok(r.row === 'Staff of Power Quarterstaff' && r.magic === 2 && r.atk === 2, 'Staff of Power: a +2 Quarterstaff on the Weapons list and +2 spell attacks', r);
  ok(r.stowed === 0 || r.stowed === 'in a set', 'Staff of Power in the backpack: no +2 spell attacks (it must be held)', r);
  ok(r.n === 1 && r.n2 === 1 && r.n3 === 0, 'the row is added once; deleted by hand it stays deleted', r);

  // ---------- speeds ----------
  r = await ev(() => { const k = String(TT.bram), sp = () => Terrain.speedsOf(k); const a = sp(); TT.give('Ring of Swimming'); const b = sp(); const sl = TT.give('Slippers of Spider Climbing'); const c = sp(); setItemAttuned(sl.id, true); const d = sp(); const box = $('charSpeed').value; TT.drop('Ring of Swimming'); TT.drop('Slippers of Spider Climbing'); return { a: [a.swim, a.climb], b: b.swim, c: c.climb, d: d.climb, box, e: [sp().swim, sp().climb] }; });
  ok(r.a.join() === '0,0' && r.b === 40 && r.c === 0 && r.d === 30, 'Ring of Swimming: Swim 40; Slippers of Spider Climbing: Climb = Speed once attuned', r);
  ok(!/swim|climb/i.test(r.box) && r.e.join() === '0,0', 'the Speed box is left as typed; taken off, the speeds go', r);
  r = await ev(() => { switchMember(TT.cora, true); TT.give("Mariner's Armor"); switchMember(TT.bram, true); const s = Terrain.speedsOf(String(TT.cora)).swim; switchMember(TT.cora, true); TT.drop("Mariner's Armor"); switchMember(TT.bram, true); return s; });
  ok(r === 30, "a companion's item counts on the map too (Mariner's Armor: Swim = Speed)", r);
  r = await ev(() => { TT.give('Broom of Flying'); const k = String(TT.bram); const a = Terrain.speedsOf(k).fly; const ex = FX.extraActions().find(x => x.id === 'fx:Item Broom of Flying'); ItemFX.toggle('Broom of Flying'); const b = Terrain.speedsOf(k).fly; const ex2 = FX.extraActions().find(x => x.id === 'fx:Item Broom of Flying'); switchMember(TT.cora, true); switchMember(TT.bram, true); const kept = Terrain.speedsOf(k).fly; ItemFX.toggle('Broom of Flying'); const c = Terrain.speedsOf(k).fly; TT.drop('Broom of Flying'); return { a, b, c, kept, ex: ex && ex.name, ex2: ex2 && ex2.name }; });
  ok(r.a === 0 && r.b === 50 && r.kept === 50 && r.c === 0, 'Broom of Flying: Fly 50 while ridden (kept across a switch), none after', r);
  ok(r.ex === 'Ride the broom' && r.ex2 === 'Get off the broom', 'the 🪄 button says ride / get off', r);
  r = await ev(() => { const it = TT.give('Wings of Flying', true); const m = TT.mark(); ItemFX.toggle('Wings of Flying'); const a = Terrain.speedsOf(String(TT.bram)).fly; TT.rig(0.5); ItemFX.toggle('Wings of Flying'); TT.rig(null); const cool = ItemFX.state().wingsCool; const again = ItemFX.toggle('Wings of Flying'); const log = TT.log(m); takeLongRest(); const after = ItemFX.state().wingsCool; TT.drop('Wings of Flying'); return { a, cool, again, log, after }; });
  ok(r.a === 60 && r.cool === 7 && r.again === false && /can't be used again for 7 more hours/.test(r.log) && !r.after, 'Wings of Flying: Fly 60, then 1d12 hours folded (a Long Rest ends the wait)', r);

  // ---------- when a monster attacks ----------
  r = await ev(() => {
    const it = TT.give('Cloak of Displacement', true); const [e] = TT.fight(['Goblin Warrior'], 5); const i = TT.idx(e, /scimitar/i);
    const out = { i, dis0: ItemFX.displaced() };
    let m = TT.mark(); TT.rig(0.6); enemyAttack(e.id, i, TT.bram); TT.rig(null); out.l1 = TT.log(m); out.hurt = !!ItemFX.state().hurt;
    m = TT.mark(); TT.rig(0.6); enemyAttack(e.id, i, TT.bram); TT.rig(null); out.l2 = TT.log(m);
    FX.turnStart(); out.back = ItemFX.displaced(); setCondition('restrained', true, 'test', null, true); out.restr = ItemFX.displaced(); setCondition('restrained', false, 'manual', null, true);
    endCombat(); TT.drop('Cloak of Displacement'); return out; });
  ok(r.i >= 0 && r.dis0 && /Disadvantage: [^\n]*Cloak of Displacement/.test(r.l1), 'Cloak of Displacement: the attack has Disadvantage', r.l1);
  ok(r.hurt && /illusion fails/.test(r.l1) && !/Cloak of Displacement/.test(r.l2.split('\n')[1] || '') && !/Disadvantage: [^\n]*Cloak/.test(r.l2), '... until you take damage', r.l2);
  ok(r.back && !r.restr, '... back at the start of your turn; not while Restrained', r);
  r = await ev(() => {
    // a worn item works only while worn: one Shield in the hand at a time (js/equipment.js)
    S.shield = true; const sa = TT.give('Arrow-Catching Shield', true), sb = TT.give('Shield of Missile Attraction', true); Equip.hold(S.equip.active, 'off', 'i:' + sa.id); const [e] = TT.fight(['Goblin Warrior'], 40); const i = TT.idx(e, /shortbow/i);
    const ac = FX.ac(); let m = TT.mark(); TT.rig(0.7); enemyAttack(e.id, i, TT.bram); TT.rig(null); const l1 = TT.log(m);
    Equip.hold(S.equip.active, 'off', 'i:' + sb.id); m = TT.mark(); TT.rig(0.7); enemyAttack(e.id, i, TT.bram); TT.rig(null); const l1b = TT.log(m);
    const j = TT.idx(e, /scimitar/i); e.dist = 5; m = TT.mark(); TT.rig(0.7); enemyAttack(e.id, j, TT.bram); TT.rig(null); const l2 = TT.log(m);
    endCombat(); TT.drop('Arrow-Catching Shield'); TT.drop('Shield of Missile Attraction'); S.shield = false; return { i, ac, l1, l1b, l2 }; });
  ok(r.i >= 0 && new RegExp(`vs AC ${r.ac + 2} \\(Arrow-Catching Shield \\+2\\)`).test(r.l1), 'Arrow-Catching Shield: +2 AC against a ranged attack', r.l1);
  ok(/Shield of Missile Attraction: Resistance/.test(r.l1b) && !/Missile Attraction/.test(r.l1), 'Shield of Missile Attraction: Resistance to its damage, only while it is the Shield in hand', [r.l1, r.l1b]);
  ok(new RegExp(`vs AC ${r.ac}:`).test(r.l2) && !/Missile Attraction/.test(r.l2), '... neither on a melee attack', r.l2);
  r = await ev(() => { const prev = S.armor; S.armor = 'heavy'; TT.give('Adamantine Armor'); const [e] = TT.fight(['Goblin Warrior'], 5); const i = TT.idx(e, /scimitar/i); const m = TT.mark(); TT.rig(0.99); enemyAttack(e.id, i, TT.bram); TT.rig(null); const l = TT.log(m); endCombat(); TT.drop('Adamantine Armor'); S.armor = prev; return l; });
  ok(/Adamantine Armor: the Critical Hit is a normal hit/.test(r) && /d20\(20\)[^\n]*: HIT/.test(r) && !/CRITICAL/.test(r), 'Adamantine Armor: a natural 20 against you is a normal hit', r);

  // ---------- switches ----------
  r = await ev(() => { TT.give('Boots of Speed', true); const es = TT.fight(['Goblin Warrior'], 30); const a = FX.speed(); ItemFX.toggle('Boots of Speed'); const b = FX.speed(), bonus = Battle.turn().bonus; const again = ItemFX.toggle('Boots of Speed'); TT.fresh(); S.effects.find(x => x.name === 'Boots of Speed').rounds = 40; ItemFX.toggle('Boots of Speed'); const c = FX.speed(), left = ItemFX.state().speedLeft; endCombat(); takeLongRest(); const reset = ItemFX.state().speedLeft; TT.drop('Boots of Speed'); return { a, b, bonus, again, c, left, reset }; });
  ok(r.b === r.a * 2 && r.bonus && r.again === false, 'Boots of Speed: Bonus Action, Speed doubled; not twice in one turn', r);
  ok(r.c === r.a && r.left === 40 && r.reset === 100, '... clicked off it keeps the time left; a Long Rest gives back 10 minutes', r);
  r = await ev(() => { TT.give('Ring of Invisibility', true); ItemFX.toggle('Ring of Invisibility'); const a = (S.conditions.invisible || {}).source; const m = TT.mark(); SpellFX.acted('attacks'); const b = !!S.conditions.invisible; const log = TT.log(m);
    TT.give('Cloak of Invisibility', true); ItemFX.toggle('Cloak of Invisibility'); SpellFX.acted('attacks'); const c = (S.conditions.invisible || {}).source; ItemFX.toggle('Cloak of Invisibility'); const d = !!S.conditions.invisible; TT.drop('Ring of Invisibility'); TT.drop('Cloak of Invisibility'); return { a, b, log, c, d }; });
  ok(r.a === 'Ring of Invisibility' && !r.b && /Ring of Invisibility/.test(r.log), 'Ring of Invisibility: Invisible until attacking', r);
  ok(r.c === 'Cloak of Invisibility' && !r.d, 'Cloak of Invisibility: stays through an attack, ends with the hood', r);
  r = await ev(() => { TT.give('Ring of Invisibility', true); TT.give('Boots of Speed', true); ItemFX.toggle('Ring of Invisibility'); ItemFX.toggle('Boots of Speed'); const a = [!!S.conditions.invisible, FX.speed()]; TT.drop('Ring of Invisibility'); TT.drop('Boots of Speed'); return { a, b: [!!S.conditions.invisible, FX.speed()] }; });
  ok(r.a[0] && r.a[1] === 60 && !r.b[0] && r.b[1] === 30, 'taking the ring or the boots off ends them', r);
  r = await ev(() => { TT.give('Clockwork Amulet'); ItemFX.clock(); TT.rig(0.99); const a = d20Test('attack', 'str'); const b = d20Test('attack', 'str'); TT.rig(null); const ex = FX.extraActions().some(x => x.id === 'fx:Item Clockwork Amulet'); const again = ItemFX.clock(); takeLongRest(); const ex2 = FX.extraActions().some(x => x.id === 'fx:Item Clockwork Amulet'); TT.drop('Clockwork Amulet'); return { a: a.roll, raw: a.raw, b: b.roll, ex, again, ex2 }; });
  ok(r.a === 10 && /Clockwork/.test(r.raw) && r.b === 20, 'Clockwork Amulet: the next attack roll is a 10, the one after is rolled', r);
  ok(!r.ex && r.again === false && r.ex2, '... once per dawn (back after a Long Rest)', r);

  // ---------- manuals, regeneration ----------
  r = await ev(() => { const it = TT.give('Manual of Gainful Exercise'); const a = +$('statStr').value; const btn = !!document.querySelector(`#inventoryList button[onclick="useInventoryItem(${it.id})"]`) || !!document.querySelector(`button[onclick="useInventoryItem(${it.id})"]`); useInventoryItem(it.id); const b = +$('statStr').value; const line = S.inventory.find(i => /Manual of Gainful Exercise/.test(i.name)); const out = { a, b, btn, name: line && line.name, def: !!FX.itemDef(line) }; $('statStr').value = a; refreshSheet(); TT.drop('Manual of Gainful Exercise'); return out; });
  ok(r.btn && r.b === r.a + 2, 'Manual of Gainful Exercise: Use → STR +2', r);
  ok(/read: no magic for a century/.test(r.name) && !r.def, '... and the book is spent', r);
  r = await ev(() => { const it = TT.give('Tome of Understanding'); TT.fight(['Goblin Warrior'], 30); const a = +$('statWis').value; const m = TT.mark(); ItemFX.study(it.id); const b = +$('statWis').value; const log = TT.log(m); endCombat(); TT.drop('Tome of Understanding'); return { a, b, log }; });
  ok(r.a === r.b && /not in a fight/.test(r.log), '... not in a fight', r.log);
  r = await ev(() => { TT.give('Ring of Regeneration', true); TT.give('Ioun Stone of Regeneration', true); $('charHP').value = 10; hpChanged(true); const m = TT.mark(); TT.rig(0.5); FX.rest('short'); TT.rig(null); const a = +$('charHP').value; $('charHP').value = 0; hpChanged(true); FX.rest('short'); const b = +$('charHP').value; const log = TT.log(m); TT.drop('Ring of Regeneration'); TT.drop('Ioun Stone of Regeneration'); $('charHP').value = 60; S.conditions = {}; hpChanged(true); return { a, b, log }; });
  ok(r.a === 10 + 15 + 24 && r.b === 0 && /regenerates/.test(r.log), 'Regeneration: Ioun Stone 15 + Ring 6d6 in a Short Rest; nothing at 0 HP', r);

  // ---------- spells from items ----------
  r = await ev(() => { const it = TT.give('Necklace of Fireballs'); const es = TT.fight(['Goblin Warrior', 'Goblin Warrior'], 30); TT.rig(0.1); const beads = ItemFX.entry('Necklace of Fireballs') && (ItemFX.open('Necklace of Fireballs'), ItemFX.entry('Necklace of Fireballs').beads); closeModal(); TT.rig(null);
    const slots = JSON.stringify(S.spellSlots); const x = TT.castItem('Necklace of Fireballs', 0, 2, es.map(e => e.id)); const after = ItemFX.entry('Necklace of Fireballs'); const out = { beads, x, left: after && after.beads, slots: slots === JSON.stringify(S.spellSlots), temp: S.spells.some(s => s.itemCast || s.fromItem), act: Battle.turn().action };
    TT.fresh(); const y = TT.castItem('Necklace of Fireballs', 0, 3, es.map(e => e.id)); out.y = y; out.gone = !S.inventory.some(i => i.name === 'Necklace of Fireballs'); endCombat(); return out; });
  ok(r.beads === 4, 'Necklace of Fireballs: 1d6+3 beads, rolled the first time', r.beads);
  ok(r.x.cast && /Cast from the Necklace of Fireballs, 2 beads/.test(r.x.log) && /level 4/.test(r.x.log) && /DC 15/.test(r.x.log), 'two beads: Fireball at level 4, DC 15', r.x.log);
  ok(r.left === 2 && r.slots && !r.temp && r.act, '... 2 beads left, no spell slot used, the action spent', r);
  ok(!r.y.cast && /only 2 beads left/.test(r.y.log), "three beads with two left: refused", r.y.log);
  r = await ev(() => { const it = TT.give('Circlet of Blasting'); const es = TT.fight(['Goblin Warrior'], 30); const x = TT.castItem('Circlet of Blasting', 0, 1, [es[0].id, es[0].id, es[0].id]); TT.fresh(); const why = ItemFX.castWhy('Circlet of Blasting', 0); endCombat(); takeLongRest(); const why2 = ItemFX.castWhy('Circlet of Blasting', 0); TT.drop('Circlet of Blasting'); return { x, why, why2 }; });
  ok(r.x.cast && /Scorching Ray/.test(r.x.log) && /\+5 =/.test(r.x.log.replace(/\s+/g, ' ')), 'Circlet of Blasting: Scorching Ray with +5 to hit', r.x.log);
  ok(/since the last dawn/.test(r.why) && r.why2 === '', '... once per dawn', r);
  r = await ev(() => { TT.give('Wind Fan'); const es = TT.fight(['Goblin Warrior'], 15); const a = TT.castItem('Wind Fan', 0, 1, [es[0].id]); TT.fresh(); TT.rig(0.05); const b = TT.castItem('Wind Fan', 0, 1, [es[0].id]); TT.rig(null); const gone = !S.inventory.some(i => i.name === 'Wind Fan'); endCombat(); return { a, b, gone }; });
  ok(r.a.cast && /DC 13/.test(r.a.log) && r.b.cast && /tears/.test(r.b.log) && r.gone, 'Wind Fan: Gust of Wind DC 13; again that day a 20% chance to tear it (torn here)', r);
  r = await ev(() => { const it = TT.give('Helm of Telepathy', true); const ex = FX.extraActions().filter(x => /^fx:Item Helm of Telepathy/.test(x.id)).map(x => x.name); it.attuned = false; FX.invalidate(); const ex2 = FX.extraActions().filter(x => /^fx:Item Helm of Telepathy/.test(x.id)).length; const why = ItemFX.castWhy('Helm of Telepathy', 1); TT.drop('Helm of Telepathy'); return { ex, ex2, why }; });
  ok(r.ex.length === 2 && r.ex2 === 0 && /attuned/.test(r.why), 'Helm of Telepathy: two 🪄 buttons while attuned, none without', r);
  r = await ev(async () => { const it = TT.give('Driftglobe'); useInventoryItem(it.id); await settled(); const n = document.querySelectorAll('#modalContent [data-ifx]').length, t = $('modalContent').textContent; closeModal(); TT.drop('Driftglobe'); return { n, light: /Light/.test(t) && /Daylight/.test(t) }; });
  ok(r.n === 2 && r.light, "the Inventory's Use button opens the item's spells", r);
  r = await ev(async () => { saveNow(); switchMember(TT.cora, true); switchMember(TT.bram, true); return JSON.stringify(ItemFX.state()); });
  ok(/"dawn"/.test(r), 'the item state is kept with the character', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
