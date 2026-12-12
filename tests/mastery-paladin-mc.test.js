// Old saves keep the player's Weapon Mastery picks; a second class's always-prepared spells. Run: node tests/mastery-paladin-mc.test.js
//   1. saves/SKT_Verify_party.json: Brakka's picks stay as saved      2. picks the app made still follow the weapons carried
//   3. Paladin as a second class: Divine Smite and Find Steed at its own class level      4. a refused button spends no action
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  // ---------- 1: the old save ----------
  const raw = fs.readFileSync(path.join(ROOT, 'saves', 'SKT_Verify_party.json'), 'utf8');
  const saved = JSON.parse(raw).members.map(m => [].concat((m.data.choices || {})['Weapon Mastery'] || []).join());
  await ev(raw => { importPartyData(raw, 'SKT_Verify_party.json'); }, JSON.parse(raw)); await settled(p);
  let r = await ev(async () => {
    const out = [];
    for (const m of P.members) { switchMember(m.id, true); refreshSheet(); out.push([].concat(S.choices['Weapon Mastery'] || []).join()); }
    saveNow(); return { now: out, kept: P.members.map(m => [].concat((memberData(m).choices || {})['Weapon Mastery'] || []).join()) };
  });
  ok(saved[0] === 'Longsword,Greatsword,Flail,Javelin' && r.now[0] === saved[0] && r.kept[0] === saved[0], 'Brakka keeps the Weapon Mastery picks of the save (Longsword is not swapped for Spear)', [saved, r]);

  // ---------- 2: picks the app made follow the weapons ----------
  r = await ev(async () => {
    const W = (id, name) => ({ id, name, ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    const hero = (weapons, choices) => ({ version: 3, name: 'Bram', level: '1', appliedLevel: 1, className: 'Fighter', subClass: '', race: '', bg: '', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10',
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 8 }, saves: {}, trackers: [], weapons, choices: choices || {} });
    const picks = () => [].concat(S.choices['Weapon Mastery'] || []).join();
    applyCharData(hero([W(1, 'Longsword'), W(2, 'Mace')])); refreshSheet(); const a = picks();
    S.weapons = [W(2, 'Mace'), W(3, 'Spear')]; refreshSheet(); const swapped = picks();          // the Longsword is gone: its pick (the app's) goes to the Spear
    // a save from before with one pick short: its own picks stay, the free one is filled, and only that one follows the weapons later
    applyCharData(hero([W(2, 'Mace'), W(3, 'Spear')], { 'Weapon Mastery': ['Longbow', 'Maul'] })); refreshSheet(); const filled = picks();
    S.weapons = [W(3, 'Spear')]; refreshSheet(); const later = picks();
    return { a, swapped, filled, later };
  });
  ok(r.a === 'Longsword,Mace' && r.swapped === 'Mace,Spear', 'picks the app made still follow the weapons you carry', r);
  ok(r.filled === 'Longbow,Maul,Mace' && r.later === 'Longbow,Maul,Spear', 'an old save one pick short: its picks stay, the free pick is filled and follows the weapons', r);

  // ---------- 3: Paladin as a second class ----------
  await ev(() => {
    window.TT = { want: null };
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')];
      if (btns.length) { const w = TT.want && btns.find(x => TT.want.test(x.textContent)); (w || btns[0]).click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 10000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); if (window.Builder && $('builder') && $('builder').style.display === 'flex') Builder.close(); } };
    TT.make = (cls, extra) => { applyCharData(Object.assign({ version: 3, name: 'Mixa', level: '1', appliedLevel: 1, className: cls, subClass: '', race: '', bg: '', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', autoHP: true,
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 10, cha: 14 }, saves: {}, trackers: [], weapons: [] }, extra || {})); return TT.run(() => syncFeatures()); };
    TT.level = async (to, want) => { TT.want = want || null; $('charLevelNum').value = to; const res = await TT.run(() => handleLevelChange()); TT.want = null; return res; };
    TT.always = () => S.spells.filter(s => s.always).map(s => `${s.name}|${s.notes}|${s.cls || ''}`).sort().join(';');
  });
  r = await ev(async () => {
    const out = {}; await TT.make('Fighter');
    out.l2 = [await TT.level(2, /Paladin/), TT.always()];
    out.l3 = [await TT.level(3, /Paladin/), MC.line(), TT.always()];
    for (let L = 4; L <= 6; L++) await TT.level(L, /Paladin/);
    out.l6 = [MC.line(), TT.always(), Spells.freeCast(S.spells.find(s => s.name === 'Divine Smite'))];
    const d = gatherCharData({ log: false }); applyCharData(d); out.reload = TT.always();
    return out;
  });
  ok(r.l2[0] === 'ok' && r.l2[1] === '' && r.l3[1] === 'Fighter 1 / Paladin 2' && /^Divine Smite\|Always prepared \(Paladin\)\|/.test(r.l3[2]) && !/Find Steed/.test(r.l3[2]), 'Fighter 1 / Paladin 2: Divine Smite is always prepared (not at Paladin 1)', r);
  ok(r.l6[0] === 'Fighter 1 / Paladin 5' && /Divine Smite/.test(r.l6[1]) && /Find Steed\|Always prepared \(Paladin\)/.test(r.l6[1]) && r.l6[2] === true && r.reload === r.l6[1], 'Fighter 1 / Paladin 5: Find Steed too, Divine Smite has its free cast, and a reload keeps them', r);
  r = await ev(async () => {
    const out = {}; await TT.make('Paladin'); await TT.level(2, /Paladin/);
    for (let L = 3; L <= 5; L++) await TT.level(L, /Fighter/);
    out.mixed = [MC.line(), TT.always()];
    await TT.make('Paladin'); for (let L = 2; L <= 5; L++) await TT.level(L, /Paladin/);
    out.solo = [MC.line(), TT.always()];
    return out;
  });
  ok(r.mixed[0] === 'Paladin 2 / Fighter 3' && /Divine Smite/.test(r.mixed[1]) && !/Find Steed/.test(r.mixed[1]), 'Paladin 2 / Fighter 3 (level 5 in all): no Find Steed, it needs Paladin 5', r.mixed);
  ok(r.solo[0] === '' && /Divine Smite\|Always prepared \(Paladin\)\|;Find Steed\|Always prepared \(Paladin\)\|/.test(r.solo[1]) && /Aid\|Always prepared \(Oath of Devotion\)\|/.test(r.solo[1]), 'a one-class Paladin 5 is as before', r.solo);

  // ---------- 4: a button without a card that refuses (returns false) spends nothing ----------
  r = await ev(async () => {
    await TT.make('Fighter'); $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 6 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); }
    const xa = FX.extraActions; let answer = false;
    FX.extraActions = function () { return (xa.apply(this, arguments) || []).concat([{ id: 'fx:Test refuses', name: 'Test', cost: 'bonus', run: () => answer }]); };
    const t = Battle.turn(); t.bonus = false; Battle.extra('fx:Test refuses'); const refused = Battle.turn().bonus;
    answer = true; Battle.extra('fx:Test refuses'); const used = Battle.turn().bonus;
    Battle.turn().bonus = false; answer = undefined; Battle.extra('fx:Test refuses'); const plain = Battle.turn().bonus;
    FX.extraActions = xa; endCombat(); return { refused, used, plain };
  });
  ok(!r.refused && r.used === true && r.plain === true, 'a refused button keeps the Bonus Action; one that works (or says nothing) spends it', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
