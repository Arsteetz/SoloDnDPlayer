// The Disarmed reminder on the character sheets: a reminder only. Scripted campaigns (whose capture rules took the
// party's gear) are gone, but a party saved with the reminder keeps it: every character shows a chip, weapons still work,
// and each chip is cleared by hand.
//   node tests/disarmed.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [], dialogs = [];
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); d.accept(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}?packs=all`); return p; };
 
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(() => localStorage.clear()); await sh.reload(); await settled.all(b);
  const ev = (f, ...a) => sh.evaluate(f, ...a);
  // a party of two on the sheet
  await ev(() => {
    const hero = (name, wname) => ({ version: 3, name, level: '1', appliedLevel: 1, className: 'Fighter', race: 'Dwarf', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', autoHP: false, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, weapons: [{ id: 11, name: wname, ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    applyCharData(hero('Tara', 'Longsword'));
    P.members.push({ id: 'pc-2', control: 'player', data: hero('Bren', 'Handaxe') });
    saveNow(); showTab('play');
  });
  await settled.all(b);
  ok(await ev(() => !P.disarmed && !document.querySelector('.disarmed-chip')), 'no reminder before anything happens');
  // a party saved while it was disarmed (P.disarmed, as the old capture rules left it)
  await ev(() => { P.disarmed = { text: 'Your weapons and packs are in the guard room.', ids: ['pc-1', 'pc-2'] }; P.gearSeen = 'skt#1'; saveNow(); });
  await sh.reload(); await settled.all(b); await ev(() => showTab('play')); await settled.all(b);
  let r = await ev(() => ({ d: P.disarmed || null, chip: (document.querySelector('#playEffects .disarmed-chip') || {}).innerText || '', title: (document.querySelector('#playEffects .disarmed-chip') || {}).title || '', weapons: S.weapons.length, w2: memberById('pc-2').data.weapons.length }));
  ok(r.d && r.d.ids.join() === 'pc-1,pc-2' && /Disarmed: gear taken/.test(r.chip) && /guard room/.test(r.title), 'a party saved disarmed: every character on the sheet has a Disarmed chip with what happened', { ids: r.d && r.d.ids, chip: r.chip });
  ok(r.weapons === 1 && r.w2 === 1, 'nothing is removed from the sheets: it is only a reminder', r);
  // weapons still work, and the chip is on the Battle card too
  await sh.bringToFront();   // the Battle view draws on animation frames, which a background tab doesn't get
  r = await ev(() => { $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); setAutoMonsters(false); S.enemies.forEach(e => { e.hp = e.maxHp = 500; e.dist = 5; }); startCombat(); clearTimeout(autoTimer); if (P.activeId !== 'pc-1') switchMember('pc-1', true); S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); Battle.render();
    const k = $('log').children.length; rollAttack(S.weapons[0].id); if (FX.flushAfter) FX.flushAfter(); return { log: [...$('log').children].slice(k).map(x => x.innerText).join(' || ') }; });
  await settled.all(b);
  const bt = await ev(() => !!document.querySelector('#btParty .disarmed-chip'));
  ok(/Longsword →/.test(r.log) && /To hit/.test(r.log) && bt, 'the Longsword can still be swung, and the Battle card shows the chip', r.log.slice(0, 120));
  await ev(() => { endCombat(); S.enemies = []; renderEnemies(); if (P.activeId !== 'pc-1') switchMember('pc-1', true); showTab('play'); }); await settled.all(b);
  // clearing is by hand, one character at a time, and it stays cleared
  r = await ev(() => { document.querySelector('#playEffects .disarmed-chip button').click(); return { ids: (P.disarmed || {}).ids || [], tail: $('log').lastElementChild.innerText }; });
  await settled.all(b);
  ok(r.ids.join() === 'pc-2' && /Tara has their gear back/.test(r.tail) && await ev(() => !document.querySelector('#playEffects .disarmed-chip')), "✕ clears the active character's chip only", r);
  r = await ev(() => { switchMember('pc-2', true); return null; }); await settled.all(b);
  r = await ev(() => ({ chip: !!document.querySelector('#playEffects .disarmed-chip'), cleared: clearDisarmed(), left: P.disarmed === undefined, stored: !JSON.parse(localStorage.getItem('soloDndParty') || '{}').disarmed }));
  await settled.all(b);
  ok(r.chip && r.cleared && r.left, 'the other character has its own chip, and clearing the last one removes the reminder', r);
  ok(await ev(() => { saveNow(); const d = JSON.parse(localStorage.getItem('soloDndParty')); return !d.disarmed && d.gearSeen === 'skt#1'; }), 'the cleared state is saved with the party');
  // the reminder travels with an exported party (put it back on both first)
  ok(await ev(() => { P.disarmed = { text: 'Taken.', ids: ['pc-1', 'pc-2'] }; const d = partyWithLog(); return d.disarmed && d.disarmed.ids.length === 2; }), 'Export Whole Party carries the reminder');
  ok(dialogs.length === 0, 'no browser boxes', dialogs.join(' | ').slice(0, 200));
  ok(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | ').slice(0, 400));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
