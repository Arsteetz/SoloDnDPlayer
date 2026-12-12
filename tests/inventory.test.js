// One inventory on the Character tab, SRD wearing and attunement, two weapon sets (js/equipment.js, js/inventory.js). Run: node tests/inventory.test.js
//   1. the Product Definition's equipment check: five weapons, only the two sets on the bar, an attack switches sets
//   2. hands: Two-Handed, Versatile, a Shield (the Utilize action in a fight), two Light weapons (the Bonus Action attack)
//   3. wearing (Worn box, one of a kind), attunement over a Short Rest, no armor changes in a fight; the layout
//   4. the list: search, item card on keyboard focus; old saves; saving; selling and drawing weapons
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.dismiss());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    window.TT = {};
    const W = (id, name, range, qty) => { const wi = SRDEngine.features.weaponInfo(name); return { id, name, ability: 'str', dmgDice: wi.dice, dmgType: wi.type, isProf: true, range: range || wi.range, ...(qty ? { qty } : {}) }; };
    TT.W = W;
    TT.hero = (extra = {}) => Object.assign({ version: 3, name: 'Vera', level: '1', appliedLevel: 1, className: 'Fighter', subClass: '', race: 'Human', hp: '40', maxHp: '40', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', trackers: [], inventory: [],
      weapons: [W(1, 'Longsword'), W(2, 'Dagger'), W(3, 'Handaxe'), W(4, 'Greataxe'), W(5, 'Longbow')] }, extra);
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero());
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fight = () => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy(); const e = S.enemies[0]; e.hp = e.maxHp = 300; e.fearless = true; e.dist = 5;
      startCombat(); clearTimeout(autoTimer);
      for (let k = 0; k < 6 && (S.combat.order[S.combat.turn] || {}).id !== P.activeId; k++) { nextTurn(); clearTimeout(autoTimer); }
      S.targetId = e.id; TT.fresh(); return e;
    };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.lightUsed = null; if (S.fx) S.fx.turn = {}; };
    TT.bar = async () => { showTab('play'); Battle.render(); await settled(); return [...document.querySelectorAll('#btBottom .bt-act')].map(x => x.dataset.uid); };
  });

  // ---------- 1. the equipment check ----------
  let r = await ev(async () => {
    const sets = JSON.parse(JSON.stringify(S.equip.sets));
    const e = TT.fight(); const bar = (await TT.bar()).filter(u => /^w:/.test(u));
    TT.rig(0.5); rollAttack(5); TT.rig(null); const afterBow = S.equip.active;
    TT.fresh(); TT.rig(0.5); rollAttack(1); TT.rig(null); const afterSword = S.equip.active;
    endCombat(); return { sets, bar, afterBow, afterSword, hp: e.hp };
  });
  ok(r.sets.melee.main === 1 && r.sets.ranged.main === 5, 'an old save fills the sets: the first melee weapon (Longsword) and the first ranged one (Longbow)', r.sets);
  ok(r.bar.join() === 'w:1,w:2,w:5' || r.bar.join() === 'w:1,w:5', 'of five weapons, only the ones in the sets are on the action bar', r.bar);
  ok(r.afterBow === 'ranged' && r.afterSword === 'melee', 'attacking with the Longbow switches to the Ranged set, and the Longsword back', [r.afterBow, r.afterSword]);
  r = await ev(async () => { Equip.hold('melee', 'off', ''); showTab('play'); renderPlay(); await settled(); return [...document.querySelectorAll('#actionsBar .bt-act')].map(x => x.dataset.uid).filter(u => /^w:/.test(u)); });
  ok(r.join() === 'w:1,w:5', 'the Play screen bar shows the same two', r);

  // ---------- 2. hands ----------
  r = await ev(() => {
    const one = FX.attackPreview(S.weapons.find(w => w.id === 1)).dmg;
    Equip.hold('melee', 'off', 2); const withDagger = FX.attackPreview(S.weapons.find(w => w.id === 1)).dmg;
    Equip.hold('melee', 'main', 4); const ga = { off: S.equip.sets.melee.off, sel: !!document.querySelector('#equipPanel select[data-hand="melee:off"][disabled]') };
    Equip.hold('melee', 'main', 1); Equip.hold('melee', 'off', '');
    return { one, withDagger, ga };
  });
  ok(/^1d10/.test(r.one) && /^1d8/.test(r.withDagger), 'Versatile: the Longsword uses 1d10 with the other hand empty, 1d8 with a Dagger in it', [r.one, r.withDagger]);
  ok(r.ga.off === null && r.ga.sel, 'a Two-Handed Greataxe fills both hands: the off hand empties and is locked', r.ga);

  r = await ev(() => {
    const ac0 = +$('charAC').value;
    S.inventory.push({ id: 801, name: 'Shield', qty: 1 }); renderInventory();
    Equip.hold('melee', 'off', 'i:801'); const held = { shield: S.shield, ac: +$('charAC').value, worn: S.inventory.find(i => i.id === 801).worn, die: FX.attackPreview(S.weapons.find(w => w.id === 1)).dmg };
    Equip.switchTo('ranged'); const free = { shield: S.shield, ac: +$('charAC').value };
    Equip.switchTo('melee');
    TT.fight(); const t = Battle.turn(); const before = t.action;
    const sw = Equip.switchTo('ranged'); const spent = Battle.turn().action;
    const again = Equip.switchTo('melee'); const m = TT.mark(); const back = S.equip.active;
    const why = TT.log(m);
    endCombat(); Equip.switchTo('melee');
    return { ac0, held, free, before, sw, spent, again, back, why };
  });
  ok(r.held.shield && r.held.ac === r.ac0 + 2 && r.held.worn === true && /^1d8/.test(r.held.die), 'a Shield in the off hand: +2 AC, and the Longsword is one-handed (1d8)', r);
  ok(!r.free.shield && r.free.ac === r.ac0, 'switching to the Ranged set out of a fight puts the Shield away, free', r.free);
  ok(r.before === false && r.sw && r.spent === true && !r.again && r.back === 'ranged', 'in a fight a switch that takes off the Shield spends the action (Utilize); with the action gone, no switch back', r);

  r = await ev(() => {
    Equip.hold('melee', 'off', 'i:801'); TT.fight(); const m = TT.mark();
    const res = rollAttack(5); const l = TT.log(m), t = Battle.turn();
    const out = { res, l, action: t.action, active: S.equip.active, why: Equip.why(S.weapons.find(w => w.id === 5)), usable: Equip.usable().map(w => w.id) };
    endCombat(); Equip.switchTo('melee'); Equip.hold('melee', 'off', ''); return out;
  });
  ok(r.res && r.res.blocked && r.action === false && r.active === 'melee' && /Utilize action/.test(r.l) && r.why && r.usable.join() === '1', 'in a fight an attack with the Longbow is refused while the Shield is held: the action is not spent, no switch', r);

  r = await ev(async () => {
    Equip.hold('melee', 'off', ''); Equip.hold('melee', 'main', 2); Equip.hold('melee', 'off', 3);    // Dagger and Handaxe: both Light
    const e = TT.fight(); const bar0 = await TT.bar();
    const item0 = Equip.bar().find(x => /^oh:/.test(x.uid));
    TT.rig(0.5); rollAttack(2); TT.rig(null);
    const item1 = Equip.bar().find(x => /^oh:/.test(x.uid));
    const m = TT.mark(); TT.rig(0.5); Equip.offhand(); TT.rig(null); const l = TT.log(m);
    const t = Battle.turn();
    endCombat();
    return { bar0, why0: item0 && item0.why, uid1: item1 && item1.uid, why1: item1 && item1.why, l, bonus: t.bonus };
  });
  ok(r.bar0.some(u => /^oh:/.test(u)) && /Attack/.test(r.why0 || ''), 'two Light weapons: the Off-hand attack is on the bar, waiting for the Attack action', r);
  ok(r.uid1 === 'oh:3' && !r.why1 && /Handaxe/.test(r.l) && /Bonus Action/.test(r.l) && r.bonus === true, 'after the Dagger attack, the Handaxe attacks as a Bonus Action', r);
  ok(/Damage: 1d6\[4\] \+0 =|MISS/.test(r.l), 'the extra attack adds no ability modifier to its damage', r.l.slice(-160));

  // ---------- 3. wearing and attunement (SRD) ----------
  r = await ev(() => {
    Equip.hold('melee', 'main', 1); Equip.hold('melee', 'off', '');
    $('newItemName').value = 'Ring of Protection'; $('newItemQty').value = '1'; addItem();
    const ring = S.inventory.find(i => i.name === 'Ring of Protection'); const ac0 = FX.ac(); const worn0 = ring.worn;
    Equip.attune(ring.id, true); const pending = ring.attunePending, before = !!ring.attuned, acP = FX.ac();
    Equip.restAttune(); const ac1 = FX.ac(), after = !!ring.attuned;
    Equip.setWorn(ring.id, false); const acOff = FX.ac(); Equip.setWorn(ring.id, true); const ac2 = FX.ac();
    // a second copy can't be attuned; the end of Attunement waits for a Short Rest too
    S.inventory.push({ id: 811, name: 'Ring of Protection', qty: 1 }); const two = Equip.attune(811, true);
    Equip.attune(ring.id, false); const still = !!ring.attuned; Equip.restAttune(); const ended = !ring.attuned;
    return { worn0, pending, before, acP, ac0, ac1, after, acOff, ac2, two, still, ended };
  });
  ok(r.worn0 === true && r.pending === 'on' && !r.before && r.acP === r.ac0 && r.after && r.ac1 === r.ac0 + 1, 'Attunement waits for a Short Rest: the Ring of Protection gives +1 AC only after it', r);
  ok(r.acOff === r.ac0 && r.ac2 === r.ac1, 'a ring taken off does nothing; worn again it works', r);
  ok(r.two === false && r.still && r.ended, 'no Attunement to a second copy; ending Attunement also takes a Short Rest', r);
  r = await ev(async () => {
    // a real Short Rest finishes the Attunement asked for
    $('newItemName').value = 'Cloak of Protection'; $('newItemQty').value = '1'; addItem();
    const cl = S.inventory.find(i => i.name === 'Cloak of Protection'); Equip.attune(cl.id, true);
    const p = takeShortRest(); await settled(); $('srDone').click(); await p; await settled();
    // one cloak at a time: a second one goes on in its place
    S.inventory.push({ id: 812, name: 'Cloak of Elvenkind', qty: 1 }); renderInventory(); const w2 = S.inventory.find(i => i.id === 812).worn;
    Equip.setWorn(812, true); const swap = [cl.worn, S.inventory.find(i => i.id === 812).worn];
    Equip.setWorn(cl.id, true);
    // two rings at once are fine (no limit in the SRD)
    S.inventory.push({ id: 813, name: 'Ring of Swimming', qty: 1 }); renderInventory();
    const rings = S.inventory.filter(i => /^Ring of/.test(i.name) && i.worn).length;
    const box = !!document.querySelector('#inventoryList .inv-row[aria-label="Cloak of Protection"] .inv-worn input:checked');
    return { att: !!cl.attuned, w2, swap, rings, box };
  });
  ok(r.att, 'the Short Rest window ends with the Attunement done', r);
  ok(r.w2 === false && r.swap.join() === 'false,true' && r.rings >= 2 && r.box, 'one cloak worn at a time (a second one waits, or replaces it); several rings are fine; the list has a Worn box', r);
  r = await ev(() => {
    S.inventory.push({ id: 802, name: 'Chain Mail', qty: 1 }); renderInventory();
    const inBag = S.inventory.find(i => i.id === 802).worn;
    TT.fight(); const m = TT.mark(); const ok1 = Equip.setWorn(802, true); const l = TT.log(m); const lock = !!document.querySelector('#inventoryList .inv-row[aria-label="Chain Mail"] .inv-worn input[disabled]'); endCombat();
    const ac0 = +$('charAC').value, dex = abilMod('dex'); const m2 = TT.mark(); Equip.setWorn(802, true); const ac1 = +$('charAC').value; const cat = S.armor; const l2 = TT.log(m2);
    Equip.setWorn(802, false); const ac2 = +$('charAC').value;
    return { inBag, ok1, l, lock, ac0, ac1, ac2, dex, cat, l2 };
  });
  ok(r.inBag === false, 'a suit of armor picked up is carried, not worn (it would change the AC)', r.inBag);
  ok(r.ok1 === false && /can't change armor during a fight/.test(r.l) && r.lock, 'no armor changes in a fight: refused, and its Worn box is locked', r.l);
  ok(r.ac1 === r.ac0 + 16 - (10 + r.dex) && r.cat === 'heavy' && r.ac2 === r.ac0 && /10 minutes/.test(r.l2), 'putting on Chain Mail (10 minutes) sets AC 16, heavy armor; taking it off undoes it', r);

  // ---------- the layout: one Character tab, Save Files in the DM Mode drawer ----------
  r = await ev(() => {
    showTab('inventory');
    const inChar = !!document.querySelector('#tab-character #inventoryList') && !!document.querySelector('#tab-character .panel #equipPanel') && !!document.querySelector('#tab-character #charNotes');
    const tabBtn = !!document.querySelector('.tab-btn[data-tab="inventory"]'), active = document.querySelector('.tab-page.active').id;
    const sf = $('saveFilesPanel'), hidden = !!sf && !!sf.closest('[hidden]');
    const dmBtn = document.querySelector('.dm-open-btn'); if (dmBtn) dmBtn.click();
    const t = document.querySelector('#dmDrawer .dm-tabs button[data-tab="saves"]'); if (t) t.click();
    const shown = !!document.querySelector('#dmBody #saveFilesPanel #importBackupFile');
    if (t) document.querySelector('#dmDrawer .dm-tabs button[data-tab="oracle"]').click();
    const back = !!sf && !!sf.closest('#saveFilesHome') && !!$('importFile');
    if (dmBtn) dmBtn.click();
    return { inChar, tabBtn, active, hidden, shown, back };
  });
  ok(r.inChar && !r.tabBtn && r.active === 'tab-character', 'the Inventory, weapon sets and notes are on the Character tab; no Inventory tab', r);
  ok(r.hidden && r.shown && r.back, 'Save Files is in the DM Mode drawer (💾 Saves), and its inputs stay on the page', r);

  // ---------- 4. the list ----------
  r = await ev(() => {
    showTab('inventory'); filterInventory('dag'); const rows = [...document.querySelectorAll('#inventoryList .inv-row')].map(x => x.getAttribute('aria-label'));
    filterInventory(''); const ring = [...document.querySelectorAll('#inventoryList .inv-row')].find(x => /Ring of Protection/.test(x.getAttribute('aria-label')));
    const hidden = ring.querySelector('.inv-card') ? getComputedStyle(ring.querySelector('.inv-card')).display : 'none';
    ring.focus(); const card = ring.querySelector('.inv-card'); const shown = getComputedStyle(card).display; const text = card.innerText.replace(/\s+/g, ' ');
    const sr = [...document.querySelectorAll('#inventoryList .inv-row')].find(x => x.getAttribute('aria-label') === 'Longsword');
    sr.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); const sword = sr.querySelector('.inv-card').textContent.replace(/\s+/g, ' ');
    return { rows, hidden, shown, text, sword };
  });
  ok(r.rows.join() === 'Dagger', 'the search box filters the list', r.rows);
  ok(r.hidden === 'none' && r.shown !== 'none' && /\+1 to AC/.test(r.text) && /Rarity: rare/.test(r.text) && /Weight:/.test(r.text) && /Value:/.test(r.text), 'keyboard focus shows the item card: effect, rarity, weight, value', r.text);
  ok(/to hit/.test(r.sword) && /Weight: 3 lb/.test(r.sword) && /Value: 15 GP/.test(r.sword) && /Rarity: mundane/.test(r.sword), "a weapon's card: its attack, weight 3 lb, value 15 GP", r.sword);
  r = await ev(() => { const it = { id: 77, name: 'Bob', qty: 1 }; return [invCard(it, null, { name: 'Bob', text: 'A +1 battleaxe that speaks.' }, null, null, 1), invCard(it, null, { name: 'Bob', text: 'x', rarity: 'rare' }, null, null, 1)].map(h => h.replace(/<[^>]+>/g, ' ')); });
  ok(/Rarity: not given/.test(r[0]) && /Rarity: rare/.test(r[1]), 'a pack item with no rarity in its book says "Rarity: not given", not mundane', r);

  r = await ev(() => {
    // an old save: a Shield, an attuned ring, two Light weapons and no sets
    const d = TT.hero({ weapons: [TT.W(11, 'Shortsword'), TT.W(12, 'Scimitar'), TT.W(13, 'Shortbow')], shield: true, ac: '15',
      inventory: [{ id: 901, name: 'Cloak of Protection', qty: 1, attuned: true }, { id: 902, name: 'Leather Armor', qty: 1, worn: true }] });
    applyCharData(d);
    const e = JSON.parse(JSON.stringify(S.equip)); const sh = S.inventory.find(i => /^Shield$/.test(i.name));
    const ac = FX.ac();
    const g = gatherCharData({ log: false }); applyCharData(blankCharData()); const cleared = S.equip ? JSON.stringify(S.equip.sets.melee) : 'none';
    applyCharData(g); const back = JSON.stringify(S.equip.sets) === JSON.stringify(e.sets) && S.inventory.find(i => i.id === 901).worn === true;
    const shield = S.shield;
    // a save made with the worn slots: what was in them stays worn, the slots go
    const d2 = TT.hero({ inventory: [{ id: 921, name: 'Ring of Protection', qty: 1, attuned: true, worn: true }, { id: 922, name: 'Boots of Elvenkind', qty: 1, worn: false }],
      equip: { v: 1, active: 'melee', sets: { melee: { main: 1, off: null }, ranged: { main: 5, off: null } }, slots: { ring1: 921, feet: null }, seenW: [1, 2, 3, 4, 5], seenI: [921, 922] } });
    applyCharData(d2); const ac0 = FX.ac(); Equip.ensure();
    const slotSave = { slots: 'slots' in S.equip, ring: S.inventory.find(i => i.id === 921).worn, boots: S.inventory.find(i => i.id === 922).worn, ac: FX.ac(), ac0 };
    return { e, sh: sh && sh.id, ac, cleared, back, shield, w901: S.inventory.find(i => i.id === 901), slotSave };
  });
  ok(r.e.sets.melee.main === 11 && r.e.sets.melee.off === 'i:' + r.sh && r.e.sets.ranged.main === 13, 'an old save with a Shield: Shortsword and Shield in the Melee set, Shortbow in the Ranged set', r.e.sets);
  ok(r.ac === 16, 'its worn armor and attuned cloak are worn and still work (AC 15 + 1)', r);
  ok(r.back && r.shield && r.cleared !== JSON.stringify(r.e.sets.melee), 'the sets and what is worn are saved with the character and come back', r);
  ok(!r.slotSave.slots && r.slotSave.ring === true && r.slotSave.boots === false && r.slotSave.ac === r.slotSave.ac0, 'a save from the worn slots keeps what was worn', r.slotSave);

  r = await ev(() => {
    applyCharData(TT.hero());
    S.inventory.push({ id: 950, name: 'Warhammer', qty: 1 }); renderInventory();
    const hold = [...document.querySelectorAll('#equipPanel select[data-hand="melee:off"] option')].map(o => o.value).includes('n:950');
    Equip.hold('melee', 'off', 'n:950'); const row = S.weapons.find(w => w.invId === 950);
    $('cur-gp').value = 0; Gear.sell(950, 1); const gone = !S.weapons.some(w => w.invId === 950) && S.equip.sets.melee.off === null;
    const m = TT.mark(); TT.fight(); TT.rig(0.5); rollAttack(3); TT.rig(null); const l = TT.log(m); const sets = JSON.parse(JSON.stringify(S.equip.sets.melee)); endCombat();
    return { hold, row: !!row, gone, l, sets, gp: +$('cur-gp').value };
  });
  ok(r.hold && r.row && r.gone && r.gp === 7, 'a carried Warhammer can be put in a hand (it gets its attack); selling it takes the attack away too', r);
  ok(/draws the \*?\*?Handaxe/.test(r.l) && r.sets.main === 3, 'an attack with a backpack weapon draws it into the main hand (equipping is part of the attack)', [r.l.split('\n')[0], r.sets]);

  console.log(errs.length ? errs.join('\n') : 'no page errors'); console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails || errs.length ? 1 : 0);
})();
