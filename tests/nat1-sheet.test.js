// A natural 1 on an attack roll, on the sheet (the rules themselves: tests/nat1.test.js).
//   node tests/nat1-sheet.test.js [path to SoloPlay]
//   1. a bonus that only adds to the roll is not spent on a natural 1 (Peerless Skill), and still is on an ordinary miss
//   2. Peerless Aim turns a natural 1 into a hit
//   3. Stroke of Luck turns a natural 1 into a 20, also when the total alone would reach the AC
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [], dialogs = []; let answerYes = true;
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); answerYes ? d.accept() : d.dismiss(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}`); return p; };
 
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(() => localStorage.clear()); await sh.reload(); await settled(sh);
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
    TT.swing = (d, wname, ac) => { TT.fresh(); const e = S.enemies[0]; e.ac = ac || 15; const rnd = Math.random; let k = 0; Math.random = () => (k++ === 0 ? (d - 0.5) / 20 : 0.95);
      const w = S.weapons.find(x => x.name === (wname || 'Longsword')); let res; try { res = rollAttack(w.id); } finally { Math.random = rnd; } if (FX.flushAfter) FX.flushAfter(); return res; };
    TT.chips = () => FX.spendHTML().replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');
  });

  // 1. Peerless Skill
  await ev(async () => { await TT.make('Lyra', 'Bard', 'College of Lore', 14); TT.fight(1); });
  let r = await ev(() => { const d0 = TT.left('Bardic Inspiration'); TT.swing(1); return { spent: d0 - TT.left('Bardic Inspiration'), d0, tail: TT.tail(2) }; });
  ok(r.d0 > 0 && r.spent === 0 && /MISS/.test(r.tail) && !/Peerless Skill/.test(r.tail), 'Peerless Skill: a natural 1 misses and no Bardic Inspiration die is rolled or spent', r.tail.slice(0, 240));
  r = await ev(() => { const d0 = TT.left('Bardic Inspiration'); TT.swing(2); return { spent: d0 - TT.left('Bardic Inspiration'), tail: TT.tail(2) }; });
  ok(r.spent === 1 && /Peerless Skill \+\d+/.test(r.tail) && /HIT/.test(r.tail), 'Peerless Skill: an ordinary miss still becomes a hit for one die', r.tail.slice(0, 240));

  // 2. Peerless Aim
  await ev(async () => { await TT.make('Bram', 'Fighter', 'Champion', 19); S.feats = (S.feats || []).filter(f => f.name !== 'Boon of Combat Prowess').concat([{ name: 'Boon of Combat Prowess', choice: 'str', level: 19 }]); FX.invalidate(); TT.fight(1); });
  r = await ev(() => { const hp0 = S.enemies[0].hp; TT.swing(1); return { tail: TT.tail(2), hurt: hp0 - S.enemies[0].hp }; });
  ok(/Peerless Aim/.test(r.tail) && /\bHIT\b/.test(r.tail) && !/MISS/.test(r.tail) && r.hurt > 0, 'Peerless Aim: a natural 1 becomes a hit and deals damage', r.tail.slice(0, 260));
  r = await ev(() => { const rnd = Math.random; let k = 0; Math.random = () => (k++ === 0 ? 0.5 / 20 : 0.95); const e = S.enemies[0]; e.ac = 15; const hp0 = e.hp; try { rollAttack(S.weapons[0].id); } finally { Math.random = rnd; } if (FX.flushAfter) FX.flushAfter(); return { tail: TT.tail(1), hurt: hp0 - e.hp }; });
  ok(/MISS/.test(r.tail) && !/Peerless Aim/.test(r.tail) && r.hurt === 0, 'Peerless Aim: once per turn, the next natural 1 in the same turn misses', r.tail.slice(-260));

  // 3. Stroke of Luck
  await ev(async () => { await TT.make('Vex', 'Rogue', 'Thief', 20); TT.fight(1); });
  r = await ev(() => { const d0 = TT.left('Stroke of Luck'); TT.swing(1, 'Longsword', 5); return { spent: d0 - TT.left('Stroke of Luck'), d0, tail: TT.tail(2) }; });
  ok(r.d0 === 1 && r.spent === 1 && /Stroke of Luck/.test(r.tail) && /CRITICAL HIT/.test(r.tail), 'Stroke of Luck: a natural 1 whose total reaches the AC is still a miss it can turn into a 20', r.tail.slice(0, 260));
  r = await ev(() => { const hp0 = S.enemies[0].hp; TT.swing(1, 'Longsword', 5); return TT.tail(1) + (S.enemies[0].hp === hp0 ? '' : ' DAMAGED'); });
  ok(/MISS/.test(r) && !/HIT|DAMAGED/.test(r), 'with nothing left to spend, a natural 1 misses even when its total reaches the AC', r.slice(0, 200));

  ok(dialogs.length === 0, 'no browser box opened', dialogs.join(' | ').slice(0, 200));
  ok(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | ').slice(0, 400));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
