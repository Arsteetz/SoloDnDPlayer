// Magic item charges that track themselves (item data: charges, recharge, options, spent, use.apply; engine/features.js,
// js/features-ui.js). Run: node tests/item-charges.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = extra => Object.assign({ version: 3, name: 'Bram', level: '9', appliedLevel: 9, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 12, con: 14, int: 16, wis: 10, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, extra);
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    TT.reset = async extra => { if (S.combat.active) endCombat(); S.enemies = []; applyCharData(TT.hero(extra)); await TT.sync(); };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.give = (name, att, qty) => { $('newItemName').value = name; $('newItemQty').value = String(qty || 1); addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    TT.foe = hp => { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.dist = 20; return e; };
    TT.pick = i => new Promise(r => { const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const bs = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (!bs.length) return; clearInterval(t); const txt = bs.map(x => x.textContent); bs[i].click(); r(txt); }, 5); });
    TT.card = name => S.trackers.find(x => x.name === name);
    TT.left = name => { const t = TT.card(name); return t ? t.max - t.used : null; };
    TT.has = name => S.inventory.some(i => i.name === name);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    await TT.reset();
  });

  // 1. The card: counted charges, the item's own recharge rule
  let r = await ev(async () => {
    TT.give('Wand of Fireballs', true); TT.give('Mace of Terror', true); TT.give('Chime of Opening'); await TT.sync();
    const c = n => { const t = TT.card(n); return t && { max: t.max, used: t.used, recharge: t.recharge, regain: t.regain, source: t.source }; };
    return { wand: c('Wand of Fireballs'), mace: c('Mace of Terror'), chime: c('Chime of Opening') };
  });
  ok(r.wand && r.wand.max === 7 && r.wand.regain === '1d6+1' && r.wand.source === 'item', 'Wand of Fireballs has a 7-charge card that regains 1d6+1', r.wand);
  ok(r.chime && r.chime.max === 10 && r.chime.recharge === 'never', 'Chime of Opening has 10 charges that never come back', r.chime);

  // 2. A spell from the wand: asks how many charges, casts at that level with the wand's DC, spends them, no spell slot
  r = await ev(async () => {
    const foe = TT.foe(), slots = JSON.stringify(S.spellSlots), m = TT.mark(), pk = TT.pick(2);
    FX.use('Wand of Fireballs'); const picks = await pk; await wait(1200);
    return { picks, log: TT.log(m), left: TT.left('Wand of Fireballs'), slotsSame: slots === JSON.stringify(S.spellSlots), hp: foe.hp };
  });
  ok(r.picks.length === 3 && /3 charges.*level 5/.test(r.picks[2]), 'the wand offers 1 to 3 charges for level 3 to 5', r.picks);
  ok(/Fireball \(from the Wand of Fireballs, level 5\)/.test(r.log) && /10d6/.test(r.log) && /DC 15/.test(r.log), 'Fireball is cast at level 5 with the wand\'s DC 15', r.log.slice(0, 200));
  ok(r.left === 4 && r.slotsSame && r.hp < 200, '3 charges are spent, no spell slot, the foe is hurt', r);

  // 3. A save option (Mace of Terror) and a plain option with a cost; refused with no charges left
  r = await ev(async () => {
    if (S.combat.active) endCombat(); S.enemies = []; const foe = TT.foe(); TT.rig(0.01);
    let m = TT.mark(); FX.use('Mace of Terror'); await wait(600); TT.rig(null);
    const out = { log: TT.log(m), left: TT.left('Mace of Terror'), fr: !!(foe.conditions || {}).frightened };
    if (S.combat.active) endCombat();
    TT.card('Mace of Terror').used = 3; m = TT.mark(); out.none = FX.use('Mace of Terror'); out.noneLog = TT.log(m);
    return out;
  });
  ok(r.left === 2 && r.fr && /WIS save DC 15/.test(r.log), 'Mace of Terror: 1 charge, WIS save DC 15, Frightened on a failure', r);
  ok(r.none === false && /No Mace of Terror left/.test(r.noneLog) && /1d3/.test(r.noneLog), 'with no charges it is refused and says how it recharges', r.noneLog);

  // 4. Long Rest: dice items regain their roll (not all), "never" items regain nothing
  r = await ev(async () => {
    TT.card('Wand of Fireballs').used = 7; TT.card('Chime of Opening').used = 4; TT.rig(0.01);
    const m = TT.mark(), t = TT.answer(); takeLongRest(); await wait(1200); clearInterval(t); TT.rig(null);
    return { wand: TT.left('Wand of Fireballs'), mace: TT.left('Mace of Terror'), chime: TT.left('Chime of Opening'), log: TT.log(m) };
  });
  ok(r.wand === 2 && r.mace === 1, 'a Long Rest gives the wand 1d6+1 = 2 and the mace 1d3 = 1 (dice rigged low)', r);
  ok(r.chime === 6, 'the Chime of Opening regains nothing', r.chime);
  ok(/Wand of Fireballs regains 2 charges/.test(r.log), 'the log says what came back', r.log.slice(-200));

  // 5. The last charge: the wand rolls a d20 and is destroyed on a 1; the chime is used up
  r = await ev(async () => {
    if (S.combat.active) endCombat(); S.enemies = []; TT.foe();
    TT.card('Wand of Fireballs').used = 6; let m = TT.mark(); FX.use('Wand of Fireballs', null, { auto: true }); TT.rig(0.001); await wait(1200); TT.rig(null);
    const out = { wandLog: TT.log(m), wand: TT.has('Wand of Fireballs'), wandCard: !!TT.card('Wand of Fireballs') };
    if (S.combat.active) endCombat();
    TT.card('Chime of Opening').used = 9; m = TT.mark(); FX.use('Chime of Opening');
    return Object.assign(out, { chimeLog: TT.log(m), chime: TT.has('Chime of Opening'), chimeCard: !!TT.card('Chime of Opening') });
  });
  ok(/last charge/.test(r.wandLog), 'the wand\'s last charge rolls a d20', r.wandLog.slice(-160));
  ok(!r.chime && !r.chimeCard && /last charge of the Chime of Opening/.test(r.chimeLog), 'the chime is gone with its last charge, and so is its card', r.chimeLog.slice(-120));

  // 6. One-use items: the rule runs and one is used up, from the Inventory's Use button and from the Potion button alike
  r = await ev(async () => {
    await TT.reset(); const foe = TT.foe(), bead = TT.give('Bead of Force', false, 2), pot = TT.give('Potion of Healing', false, 2); await TT.sync();
    let m = TT.mark(); FX.useItem(bead.id); await wait(500); const out = { beadLog: TT.log(m), bead: (S.inventory.find(i => i.name === 'Bead of Force') || {}).qty };
    if (S.combat.active) endCombat();
    $('charHP').value = 20; hpChanged(true); FX.useItem(pot.id); await wait(300);
    out.pot = (S.inventory.find(i => i.name === 'Potion of Healing') || {}).qty; out.hp = parseInt($('charHP').value);
    return out;
  });
  ok(r.bead === 1 && /DEX save DC 15/.test(r.beadLog) && /5d4/.test(r.beadLog), 'Bead of Force: DEX save DC 15, 5d4 force, one bead fewer', r);
  ok(r.pot === 1 && r.hp > 20, 'Potion of Healing heals and one is used up', r);

  // 7. Pearl of Power gives a slot back, and is not spent when there is none to give
  r = await ev(async () => {
    await TT.reset(); TT.give('Pearl of Power', true); await TT.sync();
    const no = FX.use('Pearl of Power'), left0 = TT.left('Pearl of Power');
    S.spellSlots[3].used = 2; S.spellSlots[5].used = 1; const yes = FX.use('Pearl of Power');
    return { no, left0, yes, left: TT.left('Pearl of Power'), l3: S.spellSlots[3].used, l5: S.spellSlots[5].used };
  });
  ok(r.no === false && r.left0 === 1 && r.yes === true && r.left === 0 && r.l3 === 1 && r.l5 === 1, 'Pearl of Power: a level 3 slot back for its charge, nothing spent without an expended slot', r);

  // 8. An older save: a hand-counted card for the item keeps its count, gains the rule, and fits the item's charges
  r = await ev(async () => {
    await TT.reset({ inventory: [{ id: 1, name: 'Cube of Force', qty: 1, attuned: true }, { id: 2, name: 'Wand of Web', qty: 1, attuned: true }],
      trackers: [{ id: 11, name: 'Cube of Force', max: 36, used: 30, recharge: 'long', source: 'item', fx: true }, { id: 12, name: 'Wand of Web', max: 7, used: 3, recharge: 'long', source: 'item', fx: true }] });
    const c = TT.card('Cube of Force'), w = TT.card('Wand of Web');
    renderInventory(); const row = [...document.querySelectorAll('#inventoryList > *')].find(x => /Wand of Web/.test(x.textContent));
    return { cube: c && { max: c.max, used: c.used, regain: c.regain }, web: w && { max: w.max, used: w.used, regain: w.regain }, cards: S.trackers.filter(t => /Cube|Web/.test(t.name)).length, row: row ? row.textContent.replace(/\s+/g, ' ') : '' };
  });
  ok(r.web && r.web.used === 3 && r.web.regain === '1d6+1' && r.cards === 2, 'an old save keeps its spent charges and gains the recharge rule, with no second card', r);
  ok(r.cube && r.cube.max === 10 && r.cube.used === 10, 'a card with more spent than the item now holds is capped', r.cube);
  ok(/4\/7 charges/.test(r.row) && /Use/.test(r.row), 'the Inventory row shows the charges left and a Use button', r.row.slice(0, 120));

  // 9. Other packs: a cost picked from a list (Wand of Teeth), a free option that spends nothing (Wand of Winter)
  r = await ev(async () => {
    await TT.reset(); TT.give('Wand of Teeth'); TT.give('Wand of Winter', true); await TT.sync(); const foe = TT.foe();
    let pk = TT.pick(2); FX.use('Wand of Teeth'); const picks = await pk; await wait(600); if (S.combat.active) endCombat();
    const out = { picks: picks.length, teeth: TT.left('Wand of Teeth'), hp: foe.hp };
    const m = TT.mark(); pk = TT.pick(0); FX.use('Wand of Winter'); await pk; await wait(300); if ($('modalOverlay').style.display === 'flex') closeModal();
    return Object.assign(out, { winter: TT.left('Wand of Winter'), log: TT.log(m) });
  });
  ok(r.picks === 3 && r.teeth === 7 && r.hp < 200, 'Wand of Teeth: 3 charges for 3d8, at least half of it dealt', r);
  ok(r.winter === 7 && /Ray of Frost.*1d8 Cold/.test(r.log), 'Wand of Winter: its own Ray of Frost costs no charge', { left: r.winter, log: r.log.slice(0, 120) });

  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
