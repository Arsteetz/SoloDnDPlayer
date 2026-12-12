// Roll boosts on spell attacks, on the sheet (the rules themselves: tests/spell-boosts.test.js).
//   node tests/spell-boosts-sheet.test.js [path to SoloPlay]
// A spell attack is an attack roll, so a miss is offered what a weapon miss is offered:
//   1. casting a spell (✨ Cast): Heroic Inspiration with its keep / use / ask switch, a natural 1, a plain hit and miss
//   2. the Spell Attack button
//   3. Stroke of Luck (a 20: critical hit), Peerless Aim (hit, natural 1 or not), Peerless Skill, Halfling Luck, Lucky
//   4. several rays: each ray is its own attack roll
//   5. a companion's cantrip (Auto characters)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [], dialogs = []; let answerYes = true;
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); answerYes ? d.accept() : d.dismiss(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}?packs=all`); return p; };
 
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
    TT.hero = (name, cls, sub, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 14, wis: 14, cha: 14 }, saves: { int: true, wis: true }, spellAbility: 'int',
      weapons: [{ id: 11, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }], trackers: [] }, extra || {});
    TT.make = async (name, cls, sub, lvl, extra) => {
      if (S.combat.active) endCombat();
      S.enemies = []; applyCharData(TT.hero(name, cls, sub, lvl, extra));
      const t = TT.answer();
      await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.spells = (S.spells || []).filter(x => x.id !== 9001 && x.id !== 9002).concat([{ id: 9001, name: 'Fire Bolt', slug: 'fire-bolt', level: 'Cantrip', prepared: true }, { id: 9002, name: 'Scorching Ray', slug: 'scorching-ray', level: '2', prepared: true }]);
      S.spellSlots[2] = { max: 4, used: 0 };
      FX.invalidate(); showTab('play');
    };
    TT.left = name => { const t = S.trackers.find(x => x.name === name || x.name.replace(/\s*\(.*\)$/, '') === name); return t ? t.max - t.used : null; };
    TT.fight = (count, name) => { $('newEnemyName').value = name || 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = count || 1; addEnemy(); setAutoMonsters(false);
      S.enemies.forEach(e => { e.hp = e.maxHp = 500; e.dist = 30; });
      startCombat(); clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); S.targetId = S.enemies[0].id; Battle.render(); };
    TT.fresh = () => { const t = Battle.turn(); t.attacks = 0; t.action = false; t.bonus = false; t.reaction = false; t.move = 0; t.slotSpell = false; if (S.fx) { S.fx.reactionUsed = false; S.fx.spendHint = {}; S.fx.turn = {}; } S.enemies.forEach(e => { delete e.reacted; e.dist = 30; }); };
    TT.tail = k => [...$('log').children].slice(-k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ');
    // the dice in order: the d20s come first (two are always rolled; the second only counts with Advantage), then whatever follows; the rest roll high
    TT.rig = (seq, fn) => { const rnd = Math.random; let k = 0; Math.random = () => (k < seq.length ? (seq[k++] - 0.5) / 20 : (k++, 0.95)); try { return fn(); } finally { Math.random = rnd; if (FX.flushAfter) FX.flushAfter(); } };
    // cast Fire Bolt (or another spell) at the first foe: the d20 shows seq[0], a reroll shows seq[2]
    TT.cast = (seq, ac, id) => { TT.fresh(); const e = S.enemies[0]; e.ac = ac || 15; const hp0 = e.hp; const res = TT.rig(seq, () => castSpell(id || 9001, { targets: [e.id] })); return { res, hurt: hp0 - e.hp, tail: TT.tail(1) }; };
    TT.mode = (name, want) => { for (let i = 0; i < 3 && FX.spendMode(name) !== want; i++) FX.cycleSpend(name); return FX.spendMode(name); };
  });

  // These checks are about rerolls on missed spell attacks: an Evoker's Potent Cantrip (half damage on a miss, js/feats.js) is left out.
  await ev(() => { const h = Feats.has; Feats.has = n => n !== 'Potent Cantrip' && h(n); });
  // 1. Heroic Inspiration on a cast spell: Human Wizard 5, spell attack +5 (PB 3 + INT 2)
  await ev(async () => { await TT.make('Mira', 'Wizard', 'Evoker', 5, { race: 'Human' }); TT.fight(1); });
  let r = await ev(() => ({ hi: TT.left('Heroic Inspiration'), mode: FX.spendMode('Heroic Inspiration') }));
  ok(r.hi === 1 && r.mode === 'keep', 'a Human Wizard has Heroic Inspiration, switch on "keep"', r);
  r = await ev(() => TT.cast([15, 3]));
  ok(/Spell attack → .*: d20\(15\) \+5 = 20 vs AC 15: HIT/.test(r.tail) && r.hurt > 0 && !/Heroic/.test(r.tail), 'a hit reads as before and spends nothing', r.tail.slice(0, 220));
  r = await ev(() => { const x = TT.cast([4, 3, 16]); x.hi = TT.left('Heroic Inspiration'); x.tail2 = TT.tail(2); return x; });
  ok(/vs AC 15: MISS/.test(r.tail2) && r.tail2.indexOf('MISS') < r.tail2.indexOf('kept Heroic') && r.hurt === 0 && r.hi === 1 && /kept Heroic Inspiration/.test(r.tail2), 'keep: the missed spell attack stays a miss, nothing is spent, and the log says it was kept', r.tail2.slice(0, 300));
  r = await ev(() => { const mode = TT.mode('Heroic Inspiration', 'use'); const x = TT.cast([4, 3, 16]); x.hi = TT.left('Heroic Inspiration'); x.mode = mode; return x; });
  ok(r.mode === 'use' && r.hi === 0 && /= 9 vs AC 15 \| Heroic Inspiration: rerolled the 4 \(total 9\) → 16 \(total 21\): now 21 \| HIT/.test(r.tail) && !/MISS/.test(r.tail) && r.hurt > 0, 'use: the missed spell attack is rerolled and hits', r.tail.slice(0, 300));
  ok(dialogs.length === 0, 'no browser box so far', dialogs.join(' | ').slice(0, 200));
  r = await ev(() => { S.trackers.find(t => /Heroic Inspiration/.test(t.name)).used = 0; const x = TT.cast([4, 3, 2]); x.hi = TT.left('Heroic Inspiration'); return x; });
  ok(r.hi === 0 && /Heroic Inspiration: rerolled the 4/.test(r.tail) && /MISS/.test(r.tail) && r.hurt === 0, 'a reroll that is still too low stays a miss', r.tail.slice(0, 300));
  // ask
  dialogs.length = 0; answerYes = true;
  r = await ev(() => { S.trackers.find(t => /Heroic Inspiration/.test(t.name)).used = 0; const mode = TT.mode('Heroic Inspiration', 'ask'); const x = TT.cast([4, 3, 16]); x.hi = TT.left('Heroic Inspiration'); x.mode = mode; return x; });
  ok(r.mode === 'ask' && dialogs.length === 1 && /failed an attack roll \(9 vs 15\)\. Use Heroic Inspiration to reroll the d20\?/.test(dialogs[0]) && r.hi === 0 && /\bHIT\b/.test(r.tail), 'ask: the question comes up for a missed spell attack; yes rerolls it', dialogs[0] || 'no dialog');
  dialogs.length = 0; answerYes = false;
  r = await ev(() => { S.trackers.find(t => /Heroic Inspiration/.test(t.name)).used = 0; const x = TT.cast([4, 3, 16]); x.hi = TT.left('Heroic Inspiration'); return x; });
  ok(dialogs.length === 1 && r.hi === 1 && /MISS/.test(r.tail) && r.hurt === 0, 'ask: no keeps the miss and the Heroic Inspiration', r.tail.slice(0, 200));
  answerYes = true; dialogs.length = 0;
  // a natural 1
  r = await ev(() => { TT.mode('Heroic Inspiration', 'use'); const x = TT.cast([1, 3, 16], 5); x.hi = TT.left('Heroic Inspiration'); return x; });
  ok(r.hi === 0 && /Heroic Inspiration: rerolled the 1/.test(r.tail) && /\bHIT\b/.test(r.tail) && r.hurt > 0, 'a natural 1 whose total would reach the AC is still a miss, and the reroll saves it', r.tail.slice(0, 300));
  r = await ev(() => TT.cast([1, 3], 5));
  ok(/vs AC 5: MISS/.test(r.tail) && r.hurt === 0, 'with nothing left to spend, a natural 1 misses even when its total reaches the AC', r.tail.slice(0, 200));
  r = await ev(() => TT.cast([20, 3], 40));
  ok(/CRITICAL HIT/.test(r.tail) && r.hurt > 0, 'a natural 20 is a critical hit whatever the AC', r.tail.slice(0, 200));

  // 2. the Spell Attack button
  r = await ev(() => { S.trackers.find(t => /Heroic Inspiration/.test(t.name)).used = 0; TT.fresh(); S.enemies[0].ac = 15; TT.rig([4, 3, 16], () => rollSpellAttack()); return { hi: TT.left('Heroic Inspiration'), tail: TT.tail(1) }; });
  ok(r.hi === 0 && /Spell Attack → .*d20\(4\) \+5 = 9/.test(r.tail) && /Heroic Inspiration: rerolled the 4 .*now 21/.test(r.tail) && /HIT \(AC 15\)/.test(r.tail) && !/MISS/.test(r.tail), 'Spell Attack button: the miss is rerolled with Heroic Inspiration', r.tail.slice(0, 300));
  r = await ev(() => { TT.fresh(); TT.rig([4, 3], () => rollSpellAttack()); const a = TT.tail(1); TT.fresh(); TT.rig([15, 3], () => rollSpellAttack()); return { miss: a, hit: TT.tail(1) }; });
  ok(/= 9/.test(r.miss) && /MISS \(AC 15\)/.test(r.miss) && /= 20/.test(r.hit) && /HIT \(AC 15\)/.test(r.hit) && !/Heroic/.test(r.miss + r.hit), 'Spell Attack button: a plain miss and a plain hit read as before', (r.miss + ' ## ' + r.hit).slice(0, 300));
  r = await ev(() => { TT.fresh(); TT.rig([1, 3], () => rollSpellAttack()); return TT.tail(1); });
  ok(/natural 1/.test(r) && /MISS/.test(r), 'Spell Attack button: a natural 1 misses', r.slice(0, 200));

  // 3a. Stroke of Luck: Rogue 20
  await ev(async () => { await TT.make('Vex', 'Rogue', 'Arcane Trickster', 20); TT.fight(1); });
  r = await ev(() => { const d0 = TT.left('Stroke of Luck'); const x = TT.cast([3, 2], 30); x.spent = d0 - TT.left('Stroke of Luck'); x.d0 = d0; return x; });
  ok(r.d0 === 1 && r.spent === 1 && /Stroke of Luck: counts as a 20/.test(r.tail) && /CRITICAL HIT/.test(r.tail) && r.hurt > 0, 'Stroke of Luck: the missed spell attack becomes a 20, a critical hit', r.tail.slice(0, 300));
  r = await ev(() => TT.cast([3, 2], 30));
  ok(/MISS/.test(r.tail) && r.hurt === 0, 'Stroke of Luck is spent: the next miss stays a miss', r.tail.slice(0, 200));

  // 3b. Peerless Aim: Boon of Combat Prowess
  await ev(async () => { await TT.make('Bram', 'Wizard', 'Evoker', 19); S.feats = (S.feats || []).filter(f => f.name !== 'Boon of Combat Prowess').concat([{ name: 'Boon of Combat Prowess', choice: 'int', level: 19 }]); FX.invalidate(); TT.fight(1); });
  r = await ev(() => TT.cast([1, 3], 18));
  ok(/Peerless Aim: the miss becomes a hit/.test(r.tail) && /\bHIT\b/.test(r.tail) && !/MISS|CRITICAL/.test(r.tail) && r.hurt > 0, 'Peerless Aim: a natural 1 on a spell attack becomes a hit (not a critical) and deals damage', r.tail.slice(0, 300));
  r = await ev(() => { const e = S.enemies[0]; e.ac = 18; const hp0 = e.hp; const t = Battle.turn(); t.action = false; TT.rig([2, 3], () => castSpell(9001, { targets: [e.id] })); return { tail: TT.tail(1), hurt: hp0 - e.hp }; });
  ok(/MISS/.test(r.tail) && !/Peerless Aim/.test(r.tail) && r.hurt === 0, 'Peerless Aim: once per turn, the next miss in the same turn stays a miss', r.tail.slice(0, 260));

  // 3c. Peerless Skill: Bard 14 (spell attack +7: PB 5 + CHA 2)
  await ev(async () => { await TT.make('Lyra', 'Bard', 'College of Lore', 14, { spellAbility: 'cha' }); TT.fight(1); });
  r = await ev(() => { const d0 = TT.left('Bardic Inspiration'); const x = TT.cast([5, 3], 14); x.spent = d0 - TT.left('Bardic Inspiration'); return x; });
  ok(r.spent === 1 && /Peerless Skill \+\d+/.test(r.tail) && /\bHIT\b/.test(r.tail) && r.hurt > 0, 'Peerless Skill: a Bardic Inspiration die turns the missed spell attack into a hit', r.tail.slice(0, 300));
  r = await ev(() => { const d0 = TT.left('Bardic Inspiration'); const x = TT.cast([1, 3], 9); x.spent = d0 - TT.left('Bardic Inspiration'); return x; });
  ok(r.spent === 0 && /MISS/.test(r.tail) && !/Peerless Skill/.test(r.tail), 'Peerless Skill: no die is rolled or spent on a natural 1', r.tail.slice(0, 240));

  // 3d. Halfling Luck, and Lucky
  await ev(async () => { await TT.make('Pip', 'Wizard', 'Evoker', 5, { race: 'Halfling' }); TT.fight(1); });
  r = await ev(() => { const x = TT.cast([1, 3, 16]); x.luck = !!FX.profile().hooks.halflingLuck; return x; });
  ok(r.luck && /Luck: rerolled the 1 → 16/.test(r.tail) && /\bHIT\b/.test(r.tail) && r.hurt > 0, 'Halfling Luck: a natural 1 on a spell attack is rerolled', r.tail.slice(0, 300));
  r = await ev(() => { if (!S.trackers.some(t => t.name === 'Lucky')) S.trackers.push({ id: newId(), name: 'Lucky', max: 2, used: 0, reset: 'long' }); S.feats = (S.feats || []).filter(f => f.name !== 'Lucky').concat([{ name: 'Lucky', level: 1 }]); FX.invalidate();
    const has = !!FX.profile().hooks.lucky, mode = TT.mode('Lucky', 'use'); const x = TT.cast([4, 3, 17]); x.left = TT.left('Lucky'); x.has = has; x.mode = mode; return x; });
  ok(r.has && r.mode === 'use' && r.left === 1 && /Lucky: Advantage, second d20 17/.test(r.tail) && /\bHIT\b/.test(r.tail), 'Lucky: a Luck Point gives the missed spell attack a second d20', r.tail.slice(0, 300));

  // 4. Scorching Ray: three rays, three attack rolls. Heroic Inspiration saves the first miss only.
  await ev(async () => { await TT.make('Mira', 'Wizard', 'Evoker', 5, { race: 'Human' }); TT.fight(1); TT.mode('Heroic Inspiration', 'use'); });
  // dice in order: ray 1 d20 pair (4, 3) → miss → reroll 16 → hit → damage (high); then rays 2 and 3 roll high
  r = await ev(() => { const s0 = S.spellSlots[2].used; const x = TT.cast([4, 3, 16], 15, 9002); x.hi = TT.left('Heroic Inspiration'); x.slot = S.spellSlots[2].used - s0; return x; });
  ok(r.slot === 1 && r.hi === 0 && (r.tail.match(/Ray \d/g) || []).length === 3 && (r.tail.match(/Heroic Inspiration/g) || []).length === 1 && /Ray 1 → .*Heroic Inspiration: rerolled the 4/.test(r.tail), 'Scorching Ray: three rays for one slot, and the first ray\'s miss is rerolled', r.tail.slice(0, 420));

  // 5. a companion's cantrip (the Auto turn's spell attack)
  r = await ev(() => { S.trackers.find(t => /Heroic Inspiration/.test(t.name)).used = 0; TT.fresh(); const e = S.enemies[0]; e.ac = 15; S.targetId = e.id; const hp0 = e.hp;
    TT.rig([4, 3, 16], () => rollSpellAttackAndDamage({ name: 'Fire Bolt', damage: '2d10' })); return { hi: TT.left('Heroic Inspiration'), tail: TT.tail(1), hurt: hp0 - e.hp }; });
  ok(r.hi === 0 && /Fire Bolt → .*= 9 vs AC 15 \| Heroic Inspiration: rerolled the 4 .*now 21 \| HIT/.test(r.tail) && r.hurt > 0, 'a companion\'s cantrip: the miss is rerolled and the damage lands', r.tail.slice(0, 300));
  r = await ev(() => { TT.fresh(); const e = S.enemies[0]; const hp0 = e.hp; TT.rig([4, 3], () => rollSpellAttackAndDamage({ name: 'Fire Bolt', damage: '2d10' })); const miss = TT.tail(1), h1 = hp0 - e.hp;
    TT.fresh(); TT.rig([15, 3], () => rollSpellAttackAndDamage({ name: 'Fire Bolt', damage: '2d10' })); return { miss, h1, hit: TT.tail(1), h2: hp0 - e.hp }; });
  ok(/= 9 vs AC 15: MISS/.test(r.miss) && r.h1 === 0 && /= 20 vs AC 15: HIT/.test(r.hit) && r.h2 > 0, 'a companion\'s cantrip: a plain miss and a plain hit are as before', (r.miss + ' ## ' + r.hit).slice(0, 300));

  // the character still saves and loads with its switches
  r = await ev(() => { saveNow(); const d = gatherCharData({ log: false }); return { spend: (d.fx && d.fx.spend) || null, spells: (d.spells || []).length }; });
  ok(r.spend && r.spend['Heroic Inspiration'] === 'use' && r.spells >= 2, 'the character saves as before (switches and spells)', r);

  ok(dialogs.length === 0, 'no browser box opened outside the "ask" checks', dialogs.join(' | ').slice(0, 200));
  ok(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | ').slice(0, 400));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
