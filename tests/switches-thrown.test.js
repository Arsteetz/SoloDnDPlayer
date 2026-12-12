// The follow-up to the Run 4 list:
//   1. no browser box for a pack's reroll features (Precision Attack, Guided Strike...) or for reactions (Opportunity
//      Attack, Shield, class reactions to damage): each has a keep / use / ask switch on the card
//   2. a thrown weapon leaves the hand (count on the weapon row) and is picked up again after the fight
//   3. Xolkin's and the mercenaries' loot in an old Storm King's Thunder save (now Free play) can be taken once (gold as dice is rolled once)
//   4. the Run 4 saves in saves/ load in a fresh browser at the scene they were saved in
// The pack checks are skipped when the private packs are not there.
//   node tests/switches-thrown.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [], dialogs = []; let answerYes = true;
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); answerYes ? d.accept() : d.dismiss(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}?packs=all`); return p; };
 
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(() => localStorage.clear()); await sh.reload(); await settled.all(b);
  const ev = (f, ...a) => sh.evaluate(f, ...a);

  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, sub, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 14, wis: 14, cha: 16 }, saves: { str: true, con: true }, spellAbility: 'int',
      weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] }, extra || {});
    TT.make = async (name, cls, sub, lvl, extra) => {
      if (S.combat.active) endCombat();
      S.enemies = []; applyCharData(TT.hero(name, cls, sub, lvl, extra));
      const t = TT.answer();
      await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      FX.invalidate(); showTab('play');
    };
    TT.left = name => { const t = S.trackers.find(x => x.name === name || x.name.replace(/\s*\(.*\)$/, '') === name); return t ? t.max - t.used : null; };
    TT.fight = (count, name) => { $('newEnemyName').value = name || 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = count || 1; addEnemy(); setAutoMonsters(false);
      S.enemies.forEach(e => { e.hp = e.maxHp = 500; e.dist = 5; });
      startCombat(); clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); Battle.render(); };
    TT.fresh = () => { const t = Battle.turn(); t.attacks = 0; t.action = false; t.bonus = false; t.reaction = false; t.move = 0; t.slotSpell = false; if (S.fx) { S.fx.reactionUsed = false; S.fx.spendHint = {}; } S.enemies.forEach(e => { delete e.reacted; }); };
    TT.tail = k => [...$('log').children].slice(-k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ');
    // one Longsword swing: the d20 shows `d`, every other die rolls high
    TT.swing = (d, wname) => { TT.fresh(); const e = S.enemies[0]; e.ac = 15; const rnd = Math.random; let k = 0; Math.random = () => (k++ === 0 ? (d - 0.5) / 20 : 0.95);
      const w = S.weapons.find(x => x.name === (wname || 'Longsword')); let res; try { res = rollAttack(w.id); } finally { Math.random = rnd; } if (FX.flushAfter) FX.flushAfter(); return res; };
    TT.chips = () => FX.spendHTML().replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  });
  const hasPhb = await ev(() => !!SRDEngine.features.SUBCLASSES['Battle Master']);

  // =====================================================================
  // 1a. a pack's reroll feature: Precision Attack
  // =====================================================================
  if (hasPhb) {
    await ev(async () => { await TT.make('Bram', 'Fighter', 'Battle Master', 5, { choices: { Maneuvers: ['Trip Attack', 'Menacing Attack', 'Precision Attack'] } }); TT.fight(1); });
    await settled.all(b);
    let r = await ev(() => ({ chips: TT.chips(), battle: (document.querySelector('#btParty .bt-spend') || {}).innerText || '', dice: TT.left('Combat Superiority'), mode: FX.spendMode('Precision Attack') }));
    ok(/Precision Attack: keep/.test(r.chips) && /Precision Attack: keep/.test(r.battle) && r.mode === 'keep', 'Precision Attack has a switch on the Play card and the Battle card, set to keep', r.chips.slice(0, 200));
    ok(!/Ambush|Commanding Presence|Tactical Assessment/.test(r.chips), 'maneuvers the character did not pick get no switch');
    dialogs.length = 0;
    r = await ev(() => { const d0 = TT.left('Combat Superiority'); TT.swing(7); return { spent: d0 - TT.left('Combat Superiority'), tail: TT.tail(3) }; });
    ok(dialogs.length === 0 && r.spent === 0 && /kept Precision Attack/.test(r.tail) && /MISS/.test(r.tail), 'keep: a miss opens no browser box, spends no die and says it was kept', r.tail.slice(0, 240));
    r = await ev(() => { const k = $('log').children.length; const e = S.enemies[0]; e.ac = 15; const rnd = Math.random; let j = 0; Math.random = () => (j++ === 0 ? 6.5 / 20 : 0.95); const t = Battle.turn(); t.attacks = 0; t.action = false; try { rollAttack(S.weapons[0].id); } finally { Math.random = rnd; } return [...$('log').children].slice(k).map(x => x.innerText).join(' || '); });
    ok(!/kept Precision Attack/.test(r), 'the reminder comes once a round');
    await ev(() => FX.cycleSpend('Precision Attack')); await settled.all(b);
    r = await ev(() => { const d0 = TT.left('Combat Superiority'); TT.swing(7); return { spent: d0 - TT.left('Combat Superiority'), tail: TT.tail(3), mode: FX.spendMode('Precision Attack'), chips: TT.chips() }; });
    ok(dialogs.length === 0 && r.mode === 'use' && r.spent === 1 && /Precision Attack \+\d+ \(Superiority Die\)/.test(r.tail) && /HIT/.test(r.tail), 'use: the miss becomes a hit for one Superiority Die, with no browser box', r.tail.slice(0, 260));
    r = await ev(() => { const d0 = TT.left('Combat Superiority'); TT.swing(1); return { spent: d0 - TT.left('Combat Superiority') }; });
    ok(r.spent === 0, 'use: no die is spent on a natural 1, which misses whatever is added');
    await ev(() => FX.cycleSpend('Precision Attack'));
    answerYes = true; dialogs.length = 0;
    r = await ev(() => { const d0 = TT.left('Combat Superiority'); TT.swing(7); return { spent: d0 - TT.left('Combat Superiority'), mode: FX.spendMode('Precision Attack') }; });
    ok(r.mode === 'ask' && dialogs.length === 1 && /Use Precision Attack\?/.test(dialogs[0]) && r.spent === 1, 'ask: the browser question is there for those who want it', dialogs[0] || 'no dialog');
    answerYes = false; dialogs.length = 0;
    r = await ev(() => { const d0 = TT.left('Combat Superiority'); TT.swing(7); return { spent: d0 - TT.left('Combat Superiority') }; });
    ok(dialogs.length === 1 && r.spent === 0, 'ask, answered no: nothing is spent');
    answerYes = true;
    r = await ev(() => { FX.cycleSpend('Precision Attack'); const keep = FX.spendMode('Precision Attack') === 'keep' && !(S.fx.spend || {})['Precision Attack']; FX.cycleSpend('Precision Attack'); saveNow(); const d = gatherCharData({ log: false }); return { keep, saved: (d.fx && d.fx.spend) || null }; });
    ok(r.keep && r.saved && r.saved['Precision Attack'] === 'use', 'a third click goes back to keep, and the setting is saved with the character', r);
    // an Auto ally decides for itself
    dialogs.length = 0;
    r = await ev(() => { FX.cycleSpend('Precision Attack'); FX.cycleSpend('Precision Attack'); memberById('pc-1').control = 'auto'; const d0 = TT.left('Combat Superiority'); TT.swing(7); memberById('pc-1').control = 'player'; return { spent: d0 - TT.left('Combat Superiority'), mode: FX.spendMode('Precision Attack') }; });
    ok(r.mode === 'keep' && r.spent >= 1 && dialogs.length === 0, 'an Auto ally still uses Precision Attack by itself', r);

    // Guided Strike (War Domain)
    await ev(async () => { await TT.make('Hale', 'Cleric', 'War Domain', 5, { stats: { str: 16, dex: 10, con: 14, int: 10, wis: 16, cha: 10 }, spellAbility: 'wis' }); TT.fight(1); });
    await settled.all(b); dialogs.length = 0;
    r = await ev(() => { const c = TT.chips(); const d0 = TT.left('Channel Divinity'); TT.swing(4); const kept = d0 - TT.left('Channel Divinity'); const t1 = TT.tail(3); FX.cycleSpend('Guided Strike'); TT.swing(4); return { c, kept, t1, used: d0 - TT.left('Channel Divinity'), t2: TT.tail(3) }; });
    ok(/Guided Strike: keep/.test(r.c) && r.kept === 0 && /kept Guided Strike/.test(r.t1) && r.used === 1 && /Guided Strike \+10/.test(r.t2) && dialogs.length === 0, 'Guided Strike: kept by default, +10 for a Channel Divinity use once switched to use, no browser box', (r.t2 || '').slice(0, 200));
  } else console.log('SKIP pack reroll checks (modules/private/phb/pack.js is not there)');

  // =====================================================================
  // 1b. reactions: Opportunity Attack, Shield, class reactions to damage
  // =====================================================================
  await ev(async () => { await TT.make('Brakka', 'Rogue', '', 5, { stats: { str: 16, dex: 14, con: 14, int: 14, wis: 10, cha: 10 }, spells: [{ id: 811, name: 'Shield', level: '1', prepared: true }] }); S.spellSlots[1] = { max: 3, used: 0 }; TT.fight(1); });
  await settled.all(b);
  let r = await ev(() => ({ chips: TT.chips(), oa: FX.spendMode('Opportunity Attack'), sh: FX.spendMode('Shield'), rf: FX.spendMode('Reaction features'), dodge: !!FX.profile().hooks.uncannyDodge }));
  ok(r.oa === 'use' && /Opportunity Attack: use/.test(r.chips), 'Opportunity Attack has a switch during a fight, set to use', r.chips.slice(0, 260));
  ok(r.sh === 'keep' && /Shield: keep the Reaction/.test(r.chips), 'Shield has a switch, set to keep (it costs a spell slot)');
  ok(r.dodge && r.rf === 'use' && /Uncanny Dodge: use/.test(r.chips), 'a class reaction to damage (Uncanny Dodge) has a switch, set to use');
  // a foe flees past the character: Reactions.flees asks every member that has it in reach
  const flee = () => ev(() => { TT.fresh(); const k = $('log').children.length; const e = S.enemies[0]; e.dist = 5; Reactions.flees(e); if (FX.flushAfter) FX.flushAfter(); return { used: !!S.fx.reactionUsed, log: [...$('log').children].slice(k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ') }; });
  dialogs.length = 0; r = await flee();
  ok(dialogs.length === 0 && r.used && /Opportunity Attack/.test(r.log) && /Longsword/.test(r.log), 'use: the Opportunity Attack is rolled with no browser box', r.log.slice(0, 200));
  await ev(() => { FX.cycleSpend('Opportunity Attack'); FX.cycleSpend('Opportunity Attack'); });   // use -> ask -> keep
  r = await flee(); const m1 = await ev(() => FX.spendMode('Opportunity Attack'));
  ok(m1 === 'keep' && dialogs.length === 0 && !r.used && !/Longsword/.test(r.log) && /kept the Reaction: Opportunity Attack/.test(r.log), 'keep: no attack, the Reaction is kept and the log says so', r.log.slice(0, 220));
  await ev(() => { FX.cycleSpend('Opportunity Attack'); FX.cycleSpend('Opportunity Attack'); });   // keep -> use -> ask
  answerYes = false; dialogs.length = 0; r = await flee();
  ok(dialogs.length === 1 && /Opportunity Attack with Longsword/.test(dialogs[0]) && !r.used, 'ask: the browser question, and no keeps the Reaction', dialogs[0] && dialogs[0].replace(/\n+/g, ' '));
  answerYes = true;
  await ev(() => { FX.cycleSpend('Opportunity Attack'); FX.cycleSpend('Opportunity Attack'); });   // ask -> keep -> use
  ok(await ev(() => FX.spendMode('Opportunity Attack') === 'use' && !(S.fx.spend || {})['Opportunity Attack']), 'back to use, the default');

  // Shield: kept by default with a reminder; cast without a box on "use"
  const hitMe = async (want) => { let out = null;
    for (let i = 0; i < 80 && !out; i++) { const x = await ev(() => { TT.fresh(); if (TT.lowHp) TT.lowHp(); S.effects = []; S.spellSlots[1].used = 0; const k = $('log').children.length; enemyAttack(S.enemies[0].id, 0, 'pc-1'); return { log: [...$('log').children].slice(k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || '), slot: S.spellSlots[1].used, used: !!S.fx.reactionUsed }; }); if (want.test(x.log)) out = x; }
    return out; };
  await ev(() => { S.fx.spend = Object.assign(S.fx.spend || {}, { 'Reaction features': 'keep' }); });   // so Uncanny Dodge doesn't take the Reaction here
  dialogs.length = 0; r = await hitMe(/kept the Reaction: Shield/);
  ok(!!r && dialogs.length === 0 && r.slot === 0 && /HIT/.test(r.log), 'Shield on keep: the hit lands, no slot is spent, and the log says Shield was kept', r && r.log.slice(0, 260));
  await ev(() => FX.cycleSpend('Shield'));
  r = await hitMe(/casts Shield/i);
  ok(!!r && dialogs.length === 0 && r.slot === 1 && r.used && /MISS/.test(r.log), 'Shield on use: cast with no browser box when +5 AC turns the hit into a miss', r && r.log.slice(0, 260));
  await ev(() => { FX.cycleSpend('Shield'); });
  dialogs.length = 0; answerYes = true; r = await hitMe(/casts Shield/i);
  ok(!!r && dialogs.some(d => /Cast Shield as a Reaction\?/.test(d)), 'Shield on ask: the browser question');
  await ev(() => { S.spells = []; S.effects = []; FX.cycleSpend('Shield'); });
  // Uncanny Dodge: used by default, held back on keep
  await ev(() => { delete S.fx.spend['Reaction features']; TT.lowHp = () => { $('charHP').value = 14; hpChanged(true); }; });   // Uncanny Dodge is kept for hits that matter (a third of your HP)
  dialogs.length = 0; r = await hitMe(/Uncanny Dodge/);
  ok(!!r && dialogs.length === 0 && r.used, 'Uncanny Dodge on use: halves the damage with no browser box', r && r.log.slice(0, 220));
  await ev(() => { FX.cycleSpend('Reaction features'); FX.cycleSpend('Reaction features'); });   // use -> ask -> keep
  r = await hitMe(/HIT/);
  ok(!!r && dialogs.length === 0 && !/Uncanny Dodge[^.]*halv/i.test(r.log.replace(/kept the Reaction[^|]*/g, '')) && !r.used && await ev(() => FX.spendMode('Reaction features') === 'keep'), 'Uncanny Dodge on keep: the Reaction is not spent', r && r.log.slice(0, 260));
  ok(await ev(() => { endCombat(); return !/Opportunity Attack/.test(TT.chips()); }), 'the reaction switches are only shown during a fight');

  // =====================================================================
  // 2. thrown weapons
  // =====================================================================
  await ev(async () => { await TT.make('Aldric', 'Fighter', '', 5, { weapons: [
    { id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' },
    { id: 12, name: 'Javelin', ability: 'str', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'melee', qty: 2 },
    { id: 13, name: 'Handaxe', ability: 'str', dmgDice: '1d6', dmgType: 'Slashing', isProf: true, range: 'melee' }] }); TT.fight(1); });
  await settled.all(b);
  const bar = () => ev(() => [...document.querySelectorAll('#btBottom button')].map(x => x.innerText.replace(/\s+/g, ' ') + ' ## ' + (x.dataset.uid ? Battle.detailOf(x.dataset.uid).replace(/<[^>]+>/g, ' ') : x.title || '') + ' ## ' + x.className));
  let bb = await bar();
  ok(bb.some(t => /Javelin/.test(t) && /×2/.test(t)) && !bb.some(t => /Pick up thrown/.test(t)) && bb.some(t => /Longsword/.test(t) && !/×/.test(t.split('##')[0])), 'the hotbar shows two Javelins in hand, and no count on a single Longsword', bb.find(t => /Javelin/.test(t)));
  const thr = (name, dist) => ev(([name, dist]) => { TT.fresh(); const e = S.enemies[0]; e.dist = dist; const k = $('log').children.length; const w = S.weapons.find(x => x.name === name); S.targetId = null; Battle.armed = null; Battle.arm('weapon', w.id); Battle.fire(e.id); if (FX.flushAfter) FX.flushAfter();
    return { thrown: w.thrown || 0, hand: weaponsInHand(w), log: [...$('log').children].slice(k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ') }; }, [name, dist]);
  r = await thr('Javelin', 5);
  ok(r.thrown === 0 && r.hand === 2 && !/is thrown/.test(r.log), 'a Javelin used in melee stays in hand', r.log.slice(0, 140));
  r = await thr('Javelin', 30);
  ok(r.thrown === 1 && r.hand === 1 && /Javelin is thrown/.test(r.log) && /1 Javelin left in hand/.test(r.log), 'a thrown Javelin leaves the hand: one left', r.log);
  r = await thr('Javelin', 30);
  ok(r.thrown === 2 && r.hand === 0 && /That was the last Javelin in hand/.test(r.log), 'the second throw empties the hand, and the log says so', r.log.slice(-160));
  r = await thr('Javelin', 30);
  ok(r.thrown === 2 && /no Javelin left in hand/.test(r.log) && !/To hit/i.test(r.log), 'with none left the Javelin can be neither thrown', r.log.slice(0, 200));
  r = await thr('Javelin', 5);
  ok(r.thrown === 2 && /no Javelin left in hand/.test(r.log) && !/To hit/i.test(r.log), 'nor used in melee', r.log.slice(0, 200));
  await settled.all(b); bb = await bar();
  ok(bb.some(t => /Javelin/.test(t) && /×0/.test(t) && /blocked/.test(t.split('##')[2]) && /No Javelin left in hand/.test(t)) && bb.some(t => /Pick up thrown/.test(t) && /×2/.test(t) && /Aldric: Javelin ×2/.test(t)), 'the hotbar greys the Javelin out (×0) and offers Pick up thrown', bb.find(t => /Javelin/.test(t)));
  await ev(() => { showTab('play'); renderPlay(); }); await settled.all(b);
  r = await ev(() => { const btns = [...document.querySelectorAll('#tab-play button, #playActions button, .action-btn')].map(x => x.innerText.replace(/\s+/g, ' ') + ' ## ' + x.className); return { jav: btns.find(t => /Javelin/.test(t)) || '', pick: btns.find(t => /Pick up thrown/.test(t)) || '' }; });
  ok(/×0/.test(r.jav) && /blocked/.test(r.jav) && /Pick up thrown\s*×2/.test(r.pick), 'the Play card shows the same', r);
  r = await thr('Handaxe', 20);
  ok(r.thrown === 1 && r.hand === 0 && /last Handaxe/.test(r.log), 'a single Handaxe (no count set) is gone after one throw', r.log.slice(-120));
  // an Opportunity Attack and a feature's bonus strike don't pick a weapon that was thrown
  r = await ev(() => { TT.fresh(); S.weapons = S.weapons.filter(w => w.name !== 'Longsword'); const k = $('log').children.length; const e = S.enemies[0]; e.dist = 5; Reactions.flees(e); if (FX.flushAfter) FX.flushAfter(); return [...$('log').children].slice(k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || '); });
  ok(/Unarmed Strike/.test(r) && !/Javelin|Handaxe/.test(r.replace(/Opportunity Attack with \w+/, '')), 'with every weapon thrown, an Opportunity Attack is an Unarmed Strike', r.slice(0, 200));
  // the count is kept with the character and survives a reload of the sheet data
  r = await ev(() => { saveNow(); const d = gatherCharData({ log: false }); const j = d.weapons.find(w => w.name === 'Javelin'); return { qty: j.qty, thrown: j.thrown }; });
  ok(r.qty === 2 && r.thrown === 2, 'the thrown count is saved with the character', r);
  // the fight ends: a reminder, then one press picks everything up
  r = await ev(() => { const k = $('log').children.length; endCombat(); return [...$('log').children].slice(k).map(x => x.innerText).join(' || '); });
  ok(/Thrown weapons are still lying where they landed \(Aldric: Javelin ×2, Aldric: Handaxe\)/.test(r) && /Pick up thrown/.test(r), 'when the fight ends the log lists the thrown weapons and says how to take them back', r.slice(-220));
  await ev(() => renderPlay()); await settled.all(b);
  r = await ev(() => { const b0 = [...document.querySelectorAll('#actionsBar .bt-act')].find(x => /Pick up thrown/.test(x.innerText)); const had = !!b0; if (b0) b0.click();
    const left = S.weapons.map(w => [w.name, w.thrown || 0, weaponsInHand(w)]); return { had, left, tail: TT.tail(1), again: pickUpThrown() }; });
  await settled.all(b); r.still = await ev(() => [...document.querySelectorAll('#actionsBar .bt-act')].some(x => /Pick up thrown/.test(x.innerText)));
  ok(r.had && r.left.every(x => x[1] === 0) && r.left.find(x => x[0] === 'Javelin')[2] === 2 && !r.still && /Picked up the thrown weapons \(Aldric: Javelin ×2, Aldric: Handaxe\)/.test(r.tail) && r.again === false, 'Pick up thrown on the Play card puts both Javelins and the Handaxe back, and the button goes away', r);
  // the weapon editor has a count box
  r = await ev(() => { showTab('character'); renderWeapons(); const box = [...document.querySelectorAll('#quickWeapons input[type=number]')]; const j = S.weapons.findIndex(w => w.name === 'Javelin'); box[j].value = '5'; box[j].onchange ? box[j].onchange() : box[j].dispatchEvent(new Event('change')); return { n: box.length, rows: S.weapons.length, qty: S.weapons[j].qty }; });
  ok(r.n === r.rows && r.qty === 5, 'the weapon editor has a count box for each weapon, and typing 5 Javelins sets it', r);
  // a party ally's thrown weapons are listed and picked up too
  r = await ev(() => { const d = TT.hero('Seli', 'Rogue', '', 3, { weapons: [{ id: 31, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee', qty: 2, thrown: 1 }] });
    P.members.push({ id: 'pc-2', control: 'auto', data: d }); const list = thrownWeapons().map(x => `${x.who}: ${x.name} ${x.n}`); pickUpThrown(); const after = memberById('pc-2').data.weapons[0].thrown; P.members = P.members.filter(m => m.id !== 'pc-2'); return { list, after }; });
  ok(r.list.join() === 'Seli: Dagger 1' && r.after === undefined, "an ally's thrown Dagger is listed and picked up with the rest", r);
  // an Auto ally whose Javelins are gone uses another weapon that reaches
  r = await ev(() => { S.weapons = [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 12, name: 'Javelin', ability: 'str', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'melee', qty: 1, thrown: 1 }];
    S.enemies = []; TT.fight(1); TT.fresh(); memberById('pc-1').control = 'auto'; const k = $('log').children.length; const res = rollAttack(12); memberById('pc-1').control = 'player'; if (FX.flushAfter) FX.flushAfter();
    const out = { log: [...$('log').children].slice(k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ') }; endCombat(); pickUpThrown(); return out; });
  ok(/Longsword/.test(r.log) && !/Javelin →/.test(r.log), 'an Auto ally with no Javelin left swings its Longsword instead', r.log.slice(0, 160));

  // =====================================================================
  // 3. Storm King's Thunder: Xolkin's and the mercenaries' loot
  // =====================================================================
  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  const hasSkt = await ee(() => !!(window.SRDEngine && SRDEngine.MODULES && SRDEngine.MODULES.skt) || !!(window.SRDEngine && SRDEngine.modules && SRDEngine.modules.skt));
  const packThere = fs.existsSync(path.join(ROOT, 'modules/private/skt/pack.js'));
  if (packThere) {
    const save = JSON.parse(fs.readFileSync(path.join(ROOT, 'saves/SKT_Run4_engine.json'), 'utf8'));
    r = await ee((state) => { const out = {};
      state = JSON.parse(JSON.stringify(state)); const c = state.campaign; c.scene = 'ch1.nightstone.seven-snakes'; c.looted = {}; delete (state.flags || {})['zhents.defeated'];
      game = SRDEngine.createGame({ state }); game.on(() => save()); save(); render();
      const flagsOf = () => game.getState().flags || {};
      out.scene = game.context().scene && game.context().scene.id || game.view().campaign.scene;
      out.conv = [game.view().campaign.module, game.view().campaign.convertedFrom];
      out.after = game.context().treasure.map(t => ({ takeable: !!t.takeable, available: !!t.available }));
      out.btns = [...document.querySelectorAll('#advPane button')].filter(b => /Take/.test(b.textContent)).length;
      const g0 = game.view().campaign.world.gold; run({ type: 'takeTreasure', index: 0 }); const g1 = game.view().campaign.world.gold; run({ type: 'takeTreasure', index: 1 }); const g2 = game.view().campaign.world.gold;
      out.xolkin = Math.round((g1 - g0) * 100) / 100; out.mercs = Math.round((g2 - g1) * 100) / 100;
      out.again = (run({ type: 'takeTreasure', index: 1 }) || {}).error || 'taken twice';
      out.log = game.view().log.slice(-8).map(l => l.text).join(' || ');
      out.chips = (document.getElementById('advPane').innerHTML.match(/taken<\/span>/g) || []).length; void flagsOf;
      return out; }, save);
    ok(r.conv.join() === 'sandbox,skt' && r.scene === 'ch1.nightstone.seven-snakes', 'an old save at the Seven Snakes loads as Free play, in that place', { conv: r.conv, scene: r.scene });
    ok(r.after.length === 2 && r.after.every(t => t.takeable && t.available) && r.btns === 2, "both lines of loot have a Take button (Free play has no scripted locks)", { after: r.after, btns: r.btns });
    ok(r.xolkin === 578, "Take gives Xolkin's ring, coins and gems: 578 gp", r.xolkin);
    ok(r.mercs >= 12 && r.mercs <= 120 && Number.isInteger(r.mercs) && /12d10|2d10 gp each/.test(r.log) && /Already taken/.test(r.again) && r.chips === 2, "the mercenaries' 2d10 gp each is rolled once (12d10) and can't be taken twice", { mercs: r.mercs, again: r.again });
  } else console.log('SKIP Storm King\'s Thunder checks (modules/private/skt/pack.js is not there)');
  void hasSkt;

  // =====================================================================
  // 4. the Run 4 saves load in a fresh browser at the scene they were saved in
  // =====================================================================
  const engineFile = path.join(ROOT, 'saves/SKT_Run4_engine.json'), partyFile = path.join(ROOT, 'saves/SKT_Run4_party.json');
  if (packThere && fs.existsSync(engineFile) && fs.existsSync(partyFile)) {
    const ctx = await b.createBrowserContext();   // a fresh browser: empty storage
    const mk = async file => { const p = await settled.page(ctx); p.on('pageerror', e => errs.push('PAGEERR fresh ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE fresh ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); d.accept(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}?packs=all`); await settled.all(ctx); return p; };
    const saved = JSON.parse(fs.readFileSync(engineFile, 'utf8')), savedParty = JSON.parse(fs.readFileSync(partyFile, 'utf8'));
    const sheet = await mk('index.html');
    ok(await sheet.evaluate(() => localStorage.getItem('soloDndParty') === null || P.members.length === 1), 'a fresh browser starts empty');
    const e1 = errs.length;
    await (await sheet.$('#importPartyFile')).uploadFile(partyFile); await settled.all(ctx);
    const eng = await mk('engine.html');
    const inp = await eng.$('input[type=file][onchange*="importGame"]'); await inp.uploadFile(engineFile); await settled.all(ctx);
    let g = await eng.evaluate(() => { const v = game.view(), c = v.campaign || {}; const x = game.context(); return { scene: c.scene, title: (x.scene || {}).title || '', hours: c.hours, level: c.level, visited: Object.keys(c.visited || {}).length, quests: Object.keys((c.legacy || {}).quests || {}).length, mod: c.module, from: c.convertedFrom, gold: (c.world || {}).gold, items: ((c.world || {}).items || []).length, pcs: Object.values(game.getState().creatures).filter(k => k.kind === 'pc').map(k => `${k.name} ${k.hp}/${k.maxHp}`), pane: (document.getElementById('advPane') || {}).innerText || '' }; });
    const sc = saved.campaign;
    ok(g.scene === sc.scene && g.scene === 'ch1.arrival' && /End of chapter 1: Arrival/.test(g.title + g.pane), 'the campaign opens at the saved scene (kept as a place of its own): "End of chapter 1: Arrival" (ch1.arrival is where Run 4 was saved, the last scene of chapter 1)', { scene: g.scene, title: g.title });
    ok(g.hours === sc.hours && g.level === sc.level && g.visited === Object.keys(sc.visited).length && g.quests === Object.keys(sc.quests).length && g.gold === sc.world.gold && g.items === sc.world.items.length && g.mod === 'sandbox' && g.from === 'skt', 'as Free play, with its clock, level, visited places, purse and items (its quests kept in the save, no longer played)', { hours: g.hours, level: g.level, visited: g.visited, gold: g.gold, items: g.items, mod: g.mod });
    await eng.reload(); await settled.all(ctx);
    const again = await eng.evaluate(() => ({ scene: (game.view().campaign || {}).scene, hours: (game.view().campaign || {}).hours }));
    ok(again.scene === 'ch1.arrival' && again.hours === sc.hours, 'and it is still there after the page is reloaded', again);
    await settled.all(ctx);
    const pr = await sheet.evaluate(() => ({ names: P.members.map(m => memberName(m)), hp: P.members.map(m => memberHP(m).hp + '/' + memberHP(m).max), lvl: P.members.map(m => parseInt(memberData(m).level)), mod: P.campaignModule, weapons: P.members.map(m => (m.id === P.activeId ? S.weapons : m.data.weapons).length) }));
    const want = savedParty.members.map(m => m.data.name);
    ok(pr.names.join() === want.join() && pr.lvl.every(l => l === 5) && pr.mod === 'skt', 'the party file brings back both characters at level 5', pr);
    ok(pr.weapons.join() === savedParty.members.map(m => m.data.weapons.length).join(), 'with their weapons', pr.weapons);
    ok(errs.length === e1, 'loading the two files raises no errors', errs.slice(e1).join(' | ').slice(0, 300));
    await ctx.close();
  } else console.log('SKIP save loading checks (saves/SKT_Run4_*.json or the pack is not there)');

  ok(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | ').slice(0, 400));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
