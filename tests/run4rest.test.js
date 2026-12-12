// The rest of the Run 4 list: thrown range on the hotbar, a partial move, foe AI text, the Keep/Use/Ask switches for
// Heroic Inspiration and Lucky, the HP box, one sync line, encounter notes, the missing cultist, adventure items,
// takeable loot, the setting guide, Lucky in the campaign, the purse, the orc wave, weather days.
//   node tests/run4rest.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [], dialogs = [];
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); d.accept(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}?packs=all`); return p; };
 
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(() => localStorage.clear()); await sh.reload(); await settled.all(b);
  const ev = (f, ...a) => sh.evaluate(f, ...a);
  const answer = async () => { for (let i = 0; i < 10; i++) { await settled.all(b); const o = await ev(() => $('modalOverlay').style.display === 'flex'); if (!o) continue;
    await ev(() => { if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const cbs = [...document.querySelectorAll('.skill-modal-cb')].filter(c => !c.disabled); if (cbs.length) { const n = parseInt(document.querySelector('#modalContent strong').textContent) || 1; cbs.slice(0, n).forEach(c => c.click()); $('btnConfirmSkills').click(); return; } }); } };
  const closeAll = async () => { for (let i = 0; i < 6; i++) { await settled.all(b); await ev(() => { if ($('modalOverlay').style.display === 'flex') { const c = document.querySelector('.modal-choice-btn'); if (c) c.click(); else if ($('asiOk')) $('asiOk').click(); else closeModal(); } }); } };
  const logTail = n => ev(n => [...$('log').children].slice(-n).map(x => x.innerText).join(' || '), n);

  // ---------- a Human Paladin with Lucky, a Javelin and a Shortbow ----------
  await ev(() => { $('charName').value = 'Aldric'; ABILS.forEach((a, i) => $(`stat${cap(a)}`).value = [16, 10, 14, 8, 12, 15][i]); $('charRace').value = 'Human'; $('charClass').value = 'Paladin'; handleClassChange(); });
  let s = ev(() => syncFeatures()); await answer(); await s; await closeAll();
  await ev(() => {
    S.weapons = S.weapons.filter(w => !w.placeholder);
    if (!S.weapons.some(w => w.name === 'Longsword')) S.weapons.push({ id: newId(), name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    S.weapons.push({ id: newId(), name: 'Javelin', ability: 'str', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'melee' }, { id: newId(), name: 'Shortbow', ability: 'dex', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'ranged' });
    renderWeapons(); showTab('play');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); setAutoMonsters(false);
    startCombat(); clearTimeout(autoTimer);
    const i = S.combat.order.findIndex(o => o.id === 'pc-1'); S.combat.turn = i; Battle.render();
  });
  await settled.all(b);
  const bar = await ev(() => [...document.querySelectorAll('#btBottom button')].map(x => x.innerText.replace(/\s+/g, ' ') + ' ## ' + (x.dataset.uid ? Battle.detailOf(x.dataset.uid).replace(/<[^>]+>/g, ' ') : x.title || '')).filter(t => /Javelin|Shortbow|Longsword/.test(t)));
  ok(bar.some(t => /Javelin/.test(t) && /throw 30\/120/.test(t) && /thrown at a foe out of reach: range 30\/120 ft/.test(t)), 'the hotbar says the Javelin can be thrown 30/120 ft', bar.find(t => /Javelin/.test(t)) || 'no Javelin button');
  ok(bar.some(t => /Shortbow/.test(t) && /80\/320 ft/.test(t)), 'the hotbar shows the Shortbow range', bar.find(t => /Shortbow/.test(t)) || '');
  ok(bar.some(t => /Longsword/.test(t) && !/throw/.test(t) && /Melee, reach 5 ft/.test(t)), 'a Longsword stays a plain melee weapon', bar.find(t => /Longsword/.test(t)) || '');
  const thrown = await ev(() => { const e = S.enemies[0]; e.dist = 60; e.hp = e.maxHp = 500; const w = S.weapons.find(x => x.name === 'Javelin'); Battle.arm('weapon', w.id); Battle.fire(e.id); return [...$('log').children].slice(-5).map(x => x.innerText).join(' || '); });
  ok(/Javelin is thrown \(Goblin Warrior is 60 ft away\)/.test(thrown) && /long range/i.test(thrown), 'a Javelin is thrown at a foe 60 ft away, at long range', thrown.slice(0, 200));

  // ---------- out of range: the second click moves as far as the movement goes ----------
  const part = await ev(() => {
    const e = S.enemies[0]; e.dist = 100; const t = Battle.turn(); t.move = 0; t.attacks = 0; t.action = false; Battle.partialOffer = null;
    const w = S.weapons.find(x => x.name === 'Longsword'); Battle.arm('weapon', w.id);
    const out = { ft: Range.partialFt(Battle.armed, e) };
    Battle.fire(e.id); out.first = $('log').lastElementChild.innerText; out.d1 = e.dist; out.armed1 = !!Battle.armed;
    Battle.fire(e.id); out.d2 = e.dist; out.moved = Battle.turn().move; out.tail = [...$('log').children].slice(-2).map(x => x.innerText).join(' || '); out.armed2 = !!Battle.armed;
    Battle.fire(e.id); out.third = $('log').lastElementChild.innerText; out.d3 = e.dist;
    return out; });
  ok(part.ft === 30 && /Click Goblin Warrior again to move 30 ft toward it/.test(part.first) && part.d1 === 100 && part.armed1, 'out of range: the first click moves nothing and offers a partial move', JSON.stringify(part).slice(0, 260));
  ok(part.d2 === 70 && part.moved === 30 && /moves 30 ft toward Goblin Warrior/.test(part.tail) && /still out of range \(70 ft away\)/.test(part.tail) && part.armed2, 'the second click walks 30 ft and says the foe is still out of range', part.tail);
  ok(part.d3 === 70 && !/again to move/.test(part.third), 'with no movement left nothing more is offered', part.third);
  const inReach = await ev(() => { const e = S.enemies[0]; e.dist = 20; const t = Battle.turn(); t.move = 0; t.attacks = 0; t.action = false; const w = S.weapons.find(x => x.name === 'Longsword'); Battle.arm('weapon', w.id); const ft = Range.partialFt(Battle.armed, e); Battle.fire(e.id); return { ft, d: e.dist, tail: [...$('log').children].slice(-2).map(x => x.innerText).join(' || ') }; });
  ok(inReach.ft === 0 && inReach.d === 5 && /Longsword → Goblin Warrior/.test(inReach.tail), 'when the movement covers it the attack still walks in and strikes in one click', JSON.stringify(inReach).slice(0, 200));

  // ---------- Heroic Inspiration and Lucky: no browser box, a switch on the card ----------
  await ev(() => { if (!S.trackers.some(t => t.name === 'Lucky')) S.trackers.push({ id: newId(), name: 'Lucky', max: 2, used: 0, reset: 'long' }); S.feats = S.feats || []; });
  const setup = await ev(() => { FX.invalidate(); const hi = S.trackers.find(t => /Heroic Inspiration/.test(t.name)); if (hi) hi.used = 0; const p = FX.profile(); return { hi: !!hi, lucky: !!p.hooks.lucky, chips: FX.spendHTML() }; });
  ok(setup.hi && /Heroic Inspiration: keep/.test(setup.chips), 'a Human has the Heroic Inspiration switch, set to keep', setup.chips.replace(/<[^>]+>/g, '|').slice(0, 200));
  // d20 always 5 → 5 + 5 = 10 vs AC 15: a failed attack a reroll could save
  const swing = () => ev(() => { const e = S.enemies[0]; e.dist = 5; e.ac = 15; e.hp = e.maxHp = 500; const t = Battle.turn(); t.attacks = 0; t.action = false; const rnd = Math.random; let n = 0; Math.random = () => (n++ === 0 ? 0.2 : 0.95);
    const w = S.weapons.find(x => x.name === 'Longsword'); try { rollAttack(w.id); } finally { Math.random = rnd; } FX.flushAfter && FX.flushAfter();
    const hi = S.trackers.find(t => /Heroic Inspiration/.test(t.name)); return { used: hi.used, tail: [...$('log').children].slice(-2).map(x => x.innerText).join(' || ') }; });
  dialogs.length = 0; await ev(() => { if (S.fx) S.fx.spendHint = {}; });
  let r = await swing();
  ok(dialogs.length === 0 && r.used === 0 && /kept Heroic Inspiration/.test(r.tail) && /MISS/.test(r.tail), 'kept: a failed attack opens no browser box, spends nothing and says it was kept', r.tail.slice(0, 260));
  r = await swing();
  ok(dialogs.length === 0 && !/kept Heroic Inspiration/.test(r.tail.split('||').pop()) , 'the reminder is given once a round, not on every miss', r.tail.slice(-160));
  await ev(() => FX.cycleSpend('Heroic Inspiration')); await settled.all(b);
  const chip2 = await ev(() => ({ play: FX.spendHTML(), battle: (document.querySelector('#btParty .bt-spend') || {}).innerText || '', mode: FX.spendMode('Heroic Inspiration') }));
  ok(chip2.mode === 'use' && /Heroic Inspiration: use on a failed roll/.test(chip2.battle), 'clicking the chip switches it to "use", on the Battle card too', chip2.battle);
  r = await swing();
  ok(dialogs.length === 0 && r.used === 1 && /Heroic Inspiration: rerolled the 5/.test(r.tail), 'use: the failed attack is rerolled with no browser box', r.tail.slice(0, 260));
  await ev(() => { FX.cycleSpend('Heroic Inspiration'); const hi = S.trackers.find(t => /Heroic Inspiration/.test(t.name)); hi.used = 0; });
  r = await swing();
  ok(dialogs.length === 1 && /Use Heroic Inspiration to reroll the d20\?/.test(dialogs[0]) && r.used === 1, 'ask: the old browser question is still there for those who want it', dialogs[0] || 'no dialog');
  await ev(() => { FX.cycleSpend('Heroic Inspiration'); });
  ok(await ev(() => FX.spendMode('Heroic Inspiration') === 'keep' && !(S.fx.spend || {})['Heroic Inspiration']), 'a third click goes back to keep');
  const saved = await ev(() => { FX.cycleSpend('Heroic Inspiration'); saveNow(); const d = gatherCharData({ log: false }); return (d.fx && d.fx.spend) || null; });
  ok(saved && saved['Heroic Inspiration'] === 'use', 'the switch is saved with the character', JSON.stringify(saved));
  await ev(() => { FX.cycleSpend('Heroic Inspiration'); FX.cycleSpend('Heroic Inspiration'); });   // back to keep

  // ---------- the HP box keeps a typed number when the card redraws ----------
  const hpBox = await ev(async () => { const box = $('btHpDelta'); box.focus(); box.value = '7'; $('charHP').value = Math.max(1, (parseInt($('charHP').value) || 5) - 1); Battle.render(); await settled();
    return { v: $('btHpDelta').value, focus: document.activeElement === $('btHpDelta') }; });
  ok(hpBox.v === '7' && hpBox.focus, 'a number typed in the HP box survives a redraw of the party card', JSON.stringify(hpBox));

  // ---------- foe AI: what the log says is what the foe does ----------
  const ai = await ev(() => {
    const e = S.enemies[0]; e.hp = e.maxHp = 40; e.dist = 5; e.fearless = true;
    e.attacks = [{ name: 'Scimitar', kind: 'melee', toHit: 4, reach: 5, damage: [{ dice: '1d6+2', type: 'slashing' }] }, { name: 'Pistol', kind: 'ranged', toHit: 4, range: [30, 90], damage: [{ dice: '1d10+2', type: 'piercing' }] }];
    const solo = SoloDM.solo; const mt = solo.monsterTurn; const out = {};
    solo.monsterTurn = (c) => ({ action: 'attack', attackIndex: 1, targetId: 'pc-1', why: 'backs off and fires', text: `${c.name} attacks (backs off and fires) [AI 80].` });
    const i = S.combat.order.findIndex(o => o.id === e.id); S.combat.turn = i;
    const run = d => { e.dist = d; e._mv = null; delete e._atk; $('charHP').value = $('charMaxHP').value; S.conditions = {}; if (S.deathSaves) S.deathSaves = { successes: 0, failures: 0 }; const n0 = $('log').children.length; autoMonsterTurn(e); clearTimeout(autoTimer); return [...$('log').children].slice(n0).map(x => x.innerText).join(' || '); };
    try { out.adjacent = run(5); out.far = run(20); out.outOfRange = run(150); } finally { solo.monsterTurn = mt; }
    S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); Battle.render();
    return out; });
  ok(/in its face and uses Scimitar instead of shooting \[AI 80\]/.test(ai.adjacent) && /Scimitar/.test(ai.adjacent.split('||').slice(1).join('')) && !/backs off/.test(ai.adjacent), 'a foe with a hero next to it uses its melee attack, and the log says so', ai.adjacent.slice(0, 220));
  ok(/keeps its distance and fires Pistol/.test(ai.far) && /Pistol/.test(ai.far.split('||').slice(1).join('')), 'at range it "keeps its distance and fires"', ai.far.slice(0, 200));
  ok(/moves up to get a shot with Pistol/.test(ai.outOfRange) && /closer/.test(ai.outOfRange) && !/backs off|keeps its distance/.test(ai.outOfRange), 'a foe that has to close in says it moves up (not "backs off")', ai.outOfRange.slice(0, 220));
  // intentions: the adventure's "fights to the death" wins over the table; the beast line is for beasts
  const minds = await ev(() => { const solo = SoloDM.solo; const out = []; let fl = null, bold = null, n = 0, fearFlee = 0;
    for (let i = 0; i < 400; i++) { const m = solo.intention({ id: 'xf' + i, name: 'Orc', type: 'Humanoid', hp: 9, maxHp: 9, fearless: true }, { log: false }); if (['flee', 'curious', 'stalk', 'ranged'].includes(m.tag)) fearFlee++; if (!bold && /Fights to the death/.test(m.text)) bold = m;
      const g = solo.intention({ id: 'xg' + i, name: 'Goblin', type: 'Humanoid', hp: 9, maxHp: 9 }, { log: false }); if (!fl && g.tag === 'flee') fl = g; solo.forget && (solo.forget('xf' + i), solo.forget('xg' + i)); }
    out.push(bold || { tag: 'none', text: '' }, fl || { tag: 'none', text: '' }, { fearFlee });
    const o = solo.intention({ id: 'x3', name: 'Orc', type: 'Humanoid', hp: 9, maxHp: 9 }, { log: false }); out.push({ tag: 'h', text: o.text });
    return out; });
  ok(minds[0].tag === 'attack' && /Fights to the death/.test(minds[0].text) && minds[1].tag === 'flee' && minds[2].fearFlee === 0, 'a fearless creature never rolls "flees"; others still can', JSON.stringify(minds.slice(0, 2)));
  ok(!/beast may be befriended/i.test(minds[3].text), 'the "beast may be befriended" line is left off a humanoid', JSON.stringify(minds.slice(3)));
  await ev(() => { endCombat(); S.enemies = []; renderEnemies(); saveNow(); }); await settled.all(b);

  // ---------- a Paladin with spells already prepared gets the picker on level-up ----------
  await ev(() => { const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: newId(), name: d.name, slug: n.toLowerCase().replace(/[^a-z]+/g, '-'), level: '1', src: 'class' }); }; if (Builder.spellNeeds().haveP === 0) { add('Bless'); add('Cure Wounds'); } renderSpells(); $('charHP').value = 3; });
  const hp0 = await ev(() => `${$('charHP').value}/${$('charMaxHP').value}`);
  const pr = ev(() => { $('charLevelNum').value = 2; return handleLevelChange(); }); await answer(); await pr; await settled.all(b); await closeAll();
  const lv = await ev(() => ({ picker: !!(document.querySelector('#builder .bld-win.picker') && $('builder').style.display === 'flex'), needs: Builder.spellNeeds(), hp: `${$('charHP').value}/${$('charMaxHP').value}` }));
  ok(lv.picker && lv.needs.short === 1, 'Paladin level 2 with two spells prepared: the spell picker opens by itself for the one new spell', JSON.stringify(lv));
  const [h0, m0] = hp0.split('/').map(Number), [h1, m1] = lv.hp.split('/').map(Number);
  ok(m1 > m0 && h1 - h0 === m1 - m0, 'a level-up adds the new Hit Points to current and maximum alike (no full heal)', `${hp0} → ${lv.hp}`);
  await ev(() => { if ($('builder') && $('builder').style.display === 'flex') Builder.savePicked(); if ($('modalOverlay').style.display === 'flex') closeModal(); FX.sync && 0; saveNow(); }); await settled.all(b);

  // ---------- the campaign ----------
  await ev(() => { $('cur-gp').value = 9; addAlly(); }); await settled.all(b);
  await ev(() => { if ($('modalOverlay').style.display === 'flex') closeModal(); $('charName').value = 'Seliria'; $('charClass').value = 'Wizard'; handleClassChange(); }); s = ev(() => syncFeatures()); await answer(); await s; await closeAll();
  await ev(() => { if ($('builder') && $('builder').style.display === 'flex') Builder.close(); if ($('modalOverlay').style.display === 'flex') closeModal(); $('cur-gp').value = 13; saveNow(); switchMember('pc-1'); $('cur-gp').value = 9; saveNow(); });
  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  // + My party keeps the start card (Free play is the only campaign)
  const pick = await ee(() => { addMyCharacter(); return [$('modPick') ? $('modPick').value : 'gone', /Start Free play/.test($('advPane').textContent)]; });
  ok(pick[0] === 'sandbox' && pick[1], '"+ My party" keeps the Free play start card', String(pick));
  await ee(() => { run({ type: 'loadModule' }); run({ type: 'useScenePack', module: 'skt', site: 'nightstone' }); }); await settled.all(b);
  const purse0 = await ee(() => game.view().campaign.world.gold);
  ok(purse0 === 22, 'the purse starts with both sheets\' coins (9 + 13 gp)', String(purse0));
  // spending more than the first member carries comes out of the next member too
  await ee(() => { run({ type: 'gold', amount: -15, why: 'ransom' }); }); await settled.all(b);
  const coins = await ev(() => P.members.map(m => parseFloat(((m.id === P.activeId ? gatherCharData({ log: false }) : m.data).currency || {}).gp) || 0));
  ok(coins[0] === 0 && coins[1] === 7 && await ee(() => game.view().campaign.world.gold) === 7, 'the campaign spends 15 gp: 9 from the first sheet and 6 from the second, so sheets and purse agree (7 gp)', JSON.stringify(coins));
  await ee(() => { run({ type: 'gold', amount: 3, why: 'found' }); }); await settled.all(b);
  const coins2 = await ev(() => P.members.map(m => parseFloat(((m.id === P.activeId ? gatherCharData({ log: false }) : m.data).currency || {}).gp) || 0));
  ok(coins2[0] === 3 && coins2[1] === 7, 'gold found goes to the first sheet', JSON.stringify(coins2));
  // several campaign updates in a row leave one sync line
  const syncRun = await ev(() => { let best = 0, cur = 0; [...$('log').children].forEach(x => { if (/Synced with the campaign/.test(x.innerText)) { cur++; best = Math.max(best, cur); } else cur = 0; }); return best; });
  ok(syncRun === 1, 'campaign updates in a row leave one "Synced with the campaign" line', String(syncRun));

  // the Blik and Flik note is applied: both start Blinded, on the campaign table and on the sheet
  await ee(() => { run({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.residences', force: true }); });
  await settled.all(b);
  await ev(() => { showTab('play'); Battle.loadEncounter('pack.skt.ns.blik-flik'); });
  const blik = await ev(() => ({ foes: S.enemies.map(e => ({ n: e.name, c: Object.keys(e.conditions || {}) })), tail: [...$('log').children].slice(-2).map(x => x.innerText).join(' || ') }));
  ok(blik.foes.length === 2 && blik.foes.every(f => f.c.includes('blinded')) && /Applied: Blik: Blinded; Flik: Blinded/.test(blik.tail), 'Blik and Flik load Blinded, and the log shows the encounter note', JSON.stringify(blik).slice(0, 300));
  const blindOdds = await ev(() => { const e = S.enemies[0]; const m = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: rulesConds(e.conditions) }, { target: { id: 'pc-1', conditions: {} }, within5: true, reasons: [] }); return m.mode; });
  ok(blindOdds === 'dis', 'a Blinded goblin attacks with Disadvantage', blindOdds);
  await ev(() => { S.enemies = []; P.campaignEncounter = null; renderEnemies(); saveNow(); });

  // loot: scene treasure can be taken once, at any time; a check's loot (the Summerhawk cache, the Agganor chest) only once the check succeeds
  const loot = await ee(() => { const out = {}; const c = game.context();
    out.tre = c.treasure.map(t => ({ t: (t.text || '').slice(0, 12), takeable: !!t.takeable, available: !!t.available, taken: !!t.taken, after: !!t.after }));
    out.lockChip = /🔒 after the check/.test($('advPane').innerHTML);
    const g0 = game.view().campaign.world.gold;
    const r = run({ type: 'takeTreasure', index: 2 }); out.desk = r.ok; out.gold = Math.round((game.view().campaign.world.gold - g0) * 100) / 100;
    out.again = run({ type: 'takeTreasure', index: 2 }).error || 'taken twice'; out.blank = game.view().campaign.world.items.filter(i => !i.name).length;
    out.btn = [...document.querySelectorAll('#advPane button')].filter(b => /Take/.test(b.textContent)).length; out.chip = /taken<\/span>/.test($('advPane').innerHTML);
    return out; });
  ok(loot.tre.filter(t => !t.after).length === 3 && loot.tre.every(t => t.takeable && t.available === !t.after) && loot.tre.filter(t => t.after).length === 2 && loot.lockChip, "the scene's treasure is listed and can be taken; a check's loot waits for the check", JSON.stringify(loot).slice(0, 400));
  ok(loot.desk && loot.blank === 0 && loot.gold === 33.7 && /Already taken/.test(loot.again) && loot.chip, 'the Xelbrin desk coins (32 gp 17 sp) go to the purse, once', JSON.stringify({ gold: loot.gold, again: loot.again }));
  // the Agganor chest: the check's loot is a treasure line, taken once the check succeeds (failed, it stays locked and the DM hands the items over)
  const chest = await ee(() => { const before = game.view().campaign.world.items.length; const id = 'pack.skt.ns.agganor-lock'; const chk = run({ type: 'sceneCheck', check: id }).ok;
    const won = game.view().campaign.checks[id] === 'success', i = game.context().treasure.findIndex(t => t.after === id), took = run({ type: 'takeTreasure', index: i }).ok;
    if (!won) ['holy-symbol-asmodeus', 'healers-kit', 'potion-of-healing'].forEach(item => run({ type: 'giveItem', item }));
    save(); render(); return { chk, line: i >= 0, rule: took === won, items: game.view().campaign.world.items.slice(before).map(i => i.name) }; });
  ok(chest.chk && chest.line && chest.rule && chest.items.length === 3 && chest.items.some(n => /Asmodeus/.test(n)) && chest.items.some(n => /Potion of healing/i.test(n)), "the Agganor chest's holy symbol, healer's kit and potion reach the party items", JSON.stringify(chest));
  await ee(() => SoloBridge.publish(game)); await settled.all(b);
  const inv = await ev(() => P.members.flatMap(m => ((m.id === P.activeId ? S.inventory : m.data.inventory) || []).filter(i => i.campaign).map(i => i.name)));
  ok(inv.some(n => /Asmodeus/.test(n)) && inv.some(n => /Potion of healing/i.test(n)), 'and the character sheet', JSON.stringify(inv));

  // adventure items on the sheet: pixie dust has a rarity, charges and a Use button that rolls its table
  await ee(() => { run({ type: 'giveItem', item: 'pixie-dust', to: 'pc-1' }); SoloBridge.publish(game); }); await settled.all(b);
  const dust = await ev(() => { showTab('inventory'); renderInventory(); const it = S.inventory.find(i => /Pixie dust/.test(i.name)); if (!it) return null; const row = [...document.querySelectorAll('#inventoryList .tracker-item')].find(r => /Pixie dust/.test(r.innerText));
    const out = { row: row.innerText.replace(/\s+/g, ' '), btn: !!row.querySelector('button[onclick^="useInventoryItem"]') };
    useInventoryItem(it.id); out.left = it.charges; out.tail = [...$('log').children].slice(-2).map(x => x.innerText).join(' || ');
    it.charges = 1; useInventoryItem(it.id); out.gone = !S.inventory.some(i => /Pixie dust/.test(i.name)); saveNow(); return out; });
  if (!dust) console.log('DBG dust', JSON.stringify(await ev(() => P.members.map(m => [m.id, m.id === P.activeId, ((m.id === P.activeId ? S.inventory : m.data.inventory) || []).map(i => i.name)]))), JSON.stringify(await ee(() => game.view().campaign.world.items.map(i => [i.id, i.name, i.holder]))));
  ok(dust && /uncommon/.test(dust.row) && /10\/10 charges/.test(dust.row) && dust.btn, 'pixie dust shows its rarity, its 10 charges and a Use button', dust ? dust.row : 'not on the sheet');
  ok(dust && dust.left === 9 && /9 of 10 charges left/.test(dust.tail) && /Pixie dust \(p\.35\): d100 = \d+ → /.test(dust.tail), 'using it spends a charge and rolls the pixie dust table', dust ? dust.tail.slice(0, 240) : '');
  await settled.all(b);
  ok(dust && dust.gone && await ee(() => !game.view().campaign.world.items.some(i => i.id === 'pixie-dust')), 'the last pinch removes it from the sheet and from the campaign');
  const potionOnce = await ev(() => Object.values(SRDEngine.ITEMS).filter(x => /^potion of healing$/i.test(x.name)).length);
  ok(potionOnce === 1, 'an item the sheet already knows (Potion of Healing) is not added twice', String(potionOnce));

  // the cultist fight loads all ten creatures, however the opening turns would have gone
  const cult = await ev(() => { const g = SRDEngine.createGame({ state: JSON.parse(localStorage.getItem('soloDndEngineGame')) }); const st = g.getState();
    g.dispatch({ type: 'useScenePack', module: 'skt', site: 'ch1' }); Object.assign(st, g.getState()); st.campaign.scene = 'pack.skt.ch1.tower.cultists'; Object.values(st.creatures).forEach(c => { if (c.kind === 'pc') { c.hp = 1; } });
    const keep = localStorage.getItem('soloDndEngineGame'); const counts = [];
    for (let i = 0; i < 6; i++) { st.seed = 'cult' + i; st.rng = undefined; localStorage.setItem('soloDndEngineGame', JSON.stringify(Object.assign({}, st, { nextId: (st.nextId || 1) + i })));
      S.enemies = []; Battle.loadEncounter('pack.skt.tw.cult'); counts.push(S.enemies.length + ':' + S.enemies.filter(e => e.conditions && e.conditions.invisible).length); }
    localStorage.setItem('soloDndEngineGame', keep); S.enemies = []; P.campaignEncounter = null; renderEnemies(); saveNow(); return counts; });
  ok(cult.every(c => c === '10:1'), 'the air cultists load as 2 fanatics, 7 cultists and the Invisible Stalker every time', cult.join(' '));
  // an effect on a foe in a fight under way (Xolkin's potion of invulnerability) reaches the sheet as Resistance to all damage
  const xol = await ev(() => { const st0 = JSON.parse(localStorage.getItem('soloDndEngineGame')); st0.campaign.scene = 'pack.skt.ch1.nightstone.seven-snakes';
    const g = SRDEngine.createGame({ state: st0 }); g.dispatch({ type: 'startEncounter', encounter: 'pack.skt.ns.snakes', runAuto: false }); const st = g.getState();
    Object.values(st.creatures).filter(c => c.npc === 'xolkin').forEach(c => { c.effects = (c.effects || []).concat([{ name: 'Potion of invulnerability', mods: { resist: ['all'] }, turns: 10, source: 'campaign' }]); });
    const keep = localStorage.getItem('soloDndEngineGame'); localStorage.setItem('soloDndEngineGame', JSON.stringify(st));
    S.enemies = []; const okLoad = Battle.loadEncounter('pack.skt.ns.snakes'); const x = S.enemies.find(e => e.npc === 'xolkin'); const out = { okLoad, n: S.enemies.length, fx: x && (x.effects || []).map(f => f.name + ':' + JSON.stringify(f.mods)) };
    if (x) { x.hp = x.maxHp = 60; out.msg = damageEnemy(x, 11); out.hp = x.hp; const sn = S.enemies.find(e => !e.npc); sn.hp = 10; damageEnemy(sn, 4); out.plain = sn.hp; }
    out.chip = /Potion of invulnerability/.test(document.querySelector('#battle') ? document.querySelector('#battle').innerHTML : '');
    localStorage.setItem('soloDndEngineGame', keep); S.enemies = []; P.campaignEncounter = null; renderEnemies(); saveNow(); return out; });
  ok(xol.okLoad === true && xol.n === 7 && xol.fx && /Potion of invulnerability/.test(xol.fx.join()) && xol.hp === 55 && /Resistance, 11 becomes 5/.test(xol.msg) && xol.plain === 6, "Xolkin has drunk his potion: 11 damage becomes 5, and a Snake still takes all of it", JSON.stringify(xol).slice(0, 300));

  // the Ear Seekers (Gurrash's wave)
  const pk = await ee(() => { const st = game.getState(); st.campaign.scene = 'pack.skt.ch1.nightstone.ear-seekers'; const out = {};
    const orcs = SRDEngine.createGame({ state: st }); orcs.dispatch({ type: 'startEncounter', encounter: 'pack.skt.ns.orcs-3', runAuto: false }); const os = Object.values(orcs.getState().creatures).filter(c => c.encounter === 'pack.skt.ns.orcs-3');
    out.fearless = os.length && os.every(c => c.fearless); out.intents = [...new Set(os.map(c => c.intention).filter(Boolean))];
    out.reward = (SRDEngine.MODULES.skt.quests.find(q => q.id === 'rescue-villagers') || {}).reward; return out; });
  ok(pk.fearless && pk.intents && !pk.intents.some(t => ['flee', 'curious', 'stalk', 'ranged'].includes(t)), 'the Ear Seekers are fearless and get no "flees" intention', JSON.stringify(pk.intents));
  ok(pk.reward === 'A level (milestone)', 'the rescue quest no longer promises "Level 4"', String(pk.reward));

  // weather lines use campaign days
  const days = await ee(() => { const st = game.getState(); st.campaign.hours = 4 * 24 + 8; const g = SRDEngine.createGame({ state: st }); const r = g.dispatch({ type: 'advanceTime', hours: 48 });
    const j = (((g.getState().campaign.solo || {}).solo || {}).journal || []).slice(-3).map(e => e.text).join('\n'); const lg = g.log().slice(-12).map(l => l.text).join('\n'); return { ok: r.ok, text: /Day \d+:/.test(j) ? j : lg }; });
  ok(days.ok && /Day 6:/.test(days.text) && /Day 7:/.test(days.text) && !/Day 1:/.test(days.text), 'two days passing from campaign day 5 are "Day 6" and "Day 7", not "Day 1" and "Day 2"', (days.text.match(/Day \d+:[^\n]{0,30}/g) || []).join(' | ') || days.text.slice(0, 200));

  // Lucky in the campaign: told once, switched on with the feature
  const lucky = await ee(() => { const st = game.getState(); const pc = Object.values(st.creatures).find(c => c.id === 'pc-1'); pc.fxSrc.feats = (pc.fxSrc.feats || []).concat([{ name: 'Lucky', level: 1, source: 'origin' }]); const g = SRDEngine.createGame({ state: st });
    const c = g.view().creatures['pc-1']; const F = SRDEngine.features; const out = { has: !!(c.resources && c.resources.Lucky) };
    let hint = 0, used = 0; const seen = new Set(); g.on(ev => { (Array.isArray(ev) ? ev : [ev]).forEach(e => { if (e && /could have used a Luck Point/.test(e.text || '')) hint++; }); });
    const roll = () => { for (let i = 0; i < 60; i++) { g.dispatch({ type: 'check', actor: 'pc-1', ability: 'int', dc: 14 }); } };
    out.dbg = [JSON.stringify(g.dispatch({ type: 'check', actor: 'pc-1', ability: 'int', dc: 14 })).slice(0, 200), !!SRDEngine.features.profile, JSON.stringify(c.feats || c.fxSrc && c.fxSrc.feats || 'nofeats').slice(0, 120)]; roll(); out.left1 = g.view().creatures['pc-1'].resources.Lucky ? g.view().creatures['pc-1'].resources.Lucky.used : null; out.hints = g.log().filter(l => /could have used a Luck Point/.test(l.text)).length;
    const t = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Lucky' }); out.toggle = t.ok ? g.log().slice(-1)[0].text : t.error;
    roll(); out.left2 = g.view().creatures['pc-1'].resources.Lucky ? g.view().creatures['pc-1'].resources.Lucky.used : null; out.usedLine = g.log().some(l => /Lucky: Advantage/.test(l.text)); return out; });
  ok(lucky.has && lucky.left1 === 0 && lucky.hints === 1, 'the campaign keeps Luck Points for a player character and says so once', JSON.stringify(lucky).slice(0, 700));
  ok(/Lucky is used automatically/.test(lucky.toggle || '') && lucky.left2 > 0 && lucky.usedLine, 'the feature "Lucky" switches it on, and failed checks then use it', JSON.stringify([lucky.toggle, lucky.left2]));

  // the setting guide: factions, notable items, events and fled foes
  const set = await ee(() => { const st = game.getState(); st.campaign.scene = 'pack.skt.ch1.nightstone.inn';
    const g = SRDEngine.createGame({ state: st }); g.dispatch({ type: 'goTo', scene: 'pack.skt.ch1.nightstone.seven-snakes', force: true });
    g.dispatch({ type: 'startEncounter', encounter: 'pack.skt.ns.snakes', runAuto: false }); g.dispatch({ type: 'endEncounter', encounter: 'pack.skt.ns.snakes' });
    g.dispatch({ type: 'giveItem', item: 'taela-locket' }); g.dispatch({ type: 'giveItem', item: 'rations' }); if (g.view().combat.active) g.dispatch({ type: 'endCombat' }); const rr = g.dispatch({ type: 'longRest', force: true }); window.__rr = rr.error || 'ok:' + g.view().combat.active;
    g.dispatch({ type: 'settingHarvest', key: 'k1', journal: [], threads: [{ id: 't1', kind: 'monster', name: 'Snake 2 (fled)', notes: 'Fled the fight.', day: 1 }, { id: 't2', kind: 'npc', name: 'Old Tam', notes: 'A ferryman.' }], top: 0 });
    const doc = g.getState().setting; const by = t => doc.entries.filter(e => e.type === t).map(e => e.name);
    return { factions: by('faction'), items: by('item'), places: by('place'), lore: by('lore'), npcs: by('npc'), log: doc.log.map(l => l.text).concat(['DBG ' + window.__rr]) }; });
  ok(set.factions.some(n => /Zhentarim/.test(n)), 'meeting the Seven Snakes adds the Zhentarim to Factions', JSON.stringify(set.factions));
  ok(set.items.some(n => /Potion of healing/i.test(n)) && set.items.some(n => /locket/.test(n)) && !set.items.some(n => /Rations/.test(n)), 'Notable items lists the potion and the locket, not the rations', JSON.stringify(set.items));
  ok(!set.places.some(n => /^Event:/.test(n)) && set.log.some(t => /The Seven Snakes/.test(t) && /⚡/.test(t)), 'an event is on the timeline, not in Places', JSON.stringify(set.places));
  ok(!set.lore.some(n => /fled/.test(n)) && set.npcs.some(n => /Old Tam/.test(n)), 'fled foes are not lore entries; other DM drawer threads still come in', JSON.stringify(set.lore));
  ok(set.log.some(t => /The party (drove off|defeated) the Seven Snakes \((Xolkin|.*6× Bandit)/.test(t) || /The party (drove off|defeated) the Seven Snakes/.test(t)) && !set.log.some(t => /defeated Fight /.test(t)), 'the timeline reads "the Seven Snakes", not "defeated Fight the Seven Snakes"', set.log.filter(t => /Snakes/.test(t)).join(' | '));
  ok(set.log.some(t => /Bandit/.test(t)) , 'and counts them as Bandits, the creatures they are', set.log.filter(t => /⚔️/.test(t)).join(' | '));
  ok(set.log.some(t => /Found Taela/.test(t)) && set.log.some(t => /Long rest/.test(t)), 'found items and rests are on the timeline', set.log.filter(t => /Found|rest/i.test(t)).join(' | '));

  console.log(errs.length ? errs.join('\n') : 'no errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
