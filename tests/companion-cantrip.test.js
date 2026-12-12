// An Auto companion's cantrip (js/party.js rollSpellAttackAndDamage) is rolled the way the player's own cast is.
//   node tests/companion-cantrip.test.js [path to SoloPlay]
//   1. Advantage on spell attacks from a feature (Innate Sorcery) is rolled and named
//   2. Bless and Bane dice are part of the total
//   3. feature damage: Agonizing Blast (Warlock), Potent Spellcasting (Cleric)
//   4. damage scales with character level, whatever was typed on the sheet; Eldritch Blast fires one beam per tier
//   5. a saving-throw cantrip (Sacred Flame) has the target roll a save, not an attack against its AC
//   6. a natural 20 is a critical hit (double dice), a natural 1 misses, a homebrew cantrip is rolled as typed
//   7. the player's own cast gives the same numbers; a whole Auto turn runs; the character saves as before
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [], dialogs = [];
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => { dialogs.push(d.message()); d.accept(); }); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}`); return p; };
 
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
    // Dwarf (no Heroic Inspiration, no luck): nothing rerolls a miss here
    TT.hero = (name, cls, sub, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, extra || {});
    TT.make = async (name, cls, sub, lvl, extra) => {
      if (S.combat.active) endCombat();
      S.enemies = []; applyCharData(TT.hero(name, cls, sub, lvl, extra));
      const t = TT.answer();
      await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = []; S.effects = [];
      FX.invalidate(); showTab('play');
    };
    TT.fight = (count) => { $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = count || 1; addEnemy(); setAutoMonsters(false);
      S.enemies.forEach(e => { e.hp = e.maxHp = 500; e.dist = 30; e.ac = 15; });
      startCombat(); clearTimeout(autoTimer); S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); S.targetId = S.enemies[0].id; Battle.render(); };
    TT.fresh = () => { const t = Battle.turn(); t.attacks = 0; t.action = false; t.bonus = false; t.reaction = false; t.move = 0; t.slotSpell = false; if (S.fx) { S.fx.reactionUsed = false; S.fx.turn = {}; } S.enemies.forEach(e => { delete e.reacted; e.dist = 30; }); };
    TT.tail = k => [...$('log').children].slice(-k).map(x => x.innerText.replace(/\n/g, ' | ')).join(' || ');
    // the dice in order: an attack rolls two d20s first (the second only counts with Advantage or Disadvantage), then its damage dice
    // (20 = the die's highest face); dice past the end of the list roll their highest
    TT.rig = (seq, fn) => { const rnd = Math.random; let k = 0; Math.random = () => (k < seq.length ? (seq[k++] - 0.5) / 20 : (k++, 0.999)); try { return fn(); } finally { Math.random = rnd; if (FX.flushAfter) FX.flushAfter(); } };
    // the companion's cantrip at the first foe; returns the log lines it wrote and the damage each foe took
    TT.comp = (seq, spell, ac) => { TT.fresh(); S.enemies.forEach(e => { e.hp = 500; e.ac = ac || 15; }); S.targetId = S.enemies[0].id; const before = $('log').children.length;
      TT.rig(seq, () => rollSpellAttackAndDamage(spell)); const lines = $('log').children.length - before;
      return { lines, tail: TT.tail(lines || 1), hurt: S.enemies.map(e => 500 - e.hp) }; };
  });
  const FB = { name: 'Fire Bolt', level: 'C', damage: '1d10 Fire' };

  // ---------- 1. Advantage from a feature ----------
  await ev(async () => { await TT.make('Sera', 'Sorcerer', '', 5, { spellAbility: 'cha' }); TT.fight(1); });
  let r = await ev(FB => ({ off: advSources('attack_spell'), plain: TT.comp([4, 16], FB) }), FB);
  ok(r.off.length === 0 && /d20\(4\) \+6 = 10 vs AC 15: MISS/.test(r.plain.tail) && r.plain.hurt[0] === 0, 'no Advantage without a feature: the first d20 counts (+6 = PB 3 + CHA 3)', r.plain.tail.slice(0, 200));
  r = await ev(FB => { useFeature(S.trackers.find(t => t.name === 'Innate Sorcery').id); const on = advSources('attack_spell'); return { on, x: TT.comp([4, 16], FB) }; }, FB);
  ok(r.on.includes('Innate Sorcery'), 'Innate Sorcery is on and gives Advantage on spell attacks', r.on);
  ok(/d20\[4,16\] \+6 = 22 vs AC 15: HIT/.test(r.x.tail) && /Advantage: Innate Sorcery/.test(r.x.tail) && r.x.hurt[0] > 0, 'the companion rolls with Advantage (the higher d20), names it, and hits', r.x.tail.slice(0, 260));
  r = await ev(() => { S.passiveBuffs.push({ type: 'adv', target: 'attack_spell', source: 'Test Boon' }); const t = S.trackers.find(t => t.name === 'Innate Sorcery'); if (t.isToggledOn) toggleTrackerState(t.id); FX.invalidate();
    const x = TT.comp([4, 16], { name: 'Fire Bolt', level: 'C', damage: '1d10 Fire' }); S.passiveBuffs = S.passiveBuffs.filter(p => p.source !== 'Test Boon'); return { x, still: advSources('attack_spell') }; });
  ok(/d20\[4,16\]/.test(r.x.tail) && /Advantage: Test Boon/.test(r.x.tail) && /HIT/.test(r.x.tail), 'Advantage typed on the sheet (a passive buff) counts too', r.x.tail.slice(0, 220));

  // ---------- 2. Bless and Bane ----------
  await ev(async () => { await TT.make('Mira', 'Wizard', 'Evoker', 5); TT.fight(1); });
  r = await ev(FB => { const plain = TT.comp([10, 3], FB, 18); S.effects = [{ name: 'Bless', mods: { attackBonusDice: '1d4' }, source: 'pc-1', rounds: 10 }]; const bless = TT.comp([10, 3], FB, 18);
    S.effects = [{ name: 'Bane', mods: { attackBonusDice: '-1d4' }, source: 'x', rounds: 10 }]; const bane = TT.comp([10, 3], FB, 15); S.effects = []; return { plain, bless, bane }; }, FB);
  ok(/d20\(10\) \+6 = 16 vs AC 18: MISS/.test(r.plain.tail) && r.plain.hurt[0] === 0, 'without Bless: 10 + 6 = 16 misses AC 18', r.plain.tail.slice(0, 200));
  ok(/d20\(10\) \+6 \+ 1d4\[4\] \(Bless\) = 20 vs AC 18: HIT/.test(r.bless.tail) && r.bless.hurt[0] > 0, 'Bless: the d4 is rolled, shown and added, turning the miss into a hit', r.bless.tail.slice(0, 240));
  ok(/d20\(10\) \+6 − 1d4\[4\] \(Bane\) = 12 vs AC 15: MISS/.test(r.bane.tail) && r.bane.hurt[0] === 0, 'Bane: the d4 is subtracted, turning what was a hit (16 vs 15) into a miss', r.bane.tail.slice(0, 240));

  // ---------- 4. scaling by level (the typed "1d10" is a level 1 Fire Bolt) ----------
  r = await ev(FB => ({ l5: TT.comp([15, 3], FB), scaled2: TT.comp([15, 3], { name: 'Fire Bolt', level: 'C', damage: '2d10 Fire' }) }), FB);
  ok(/Damage: 2d10\[10,10\] Fire/.test(r.l5.tail) && r.l5.hurt[0] >= 20, 'level 5: Fire Bolt rolls 2d10 although the sheet says 1d10', r.l5.tail.slice(0, 260));
  ok(/Damage: 2d10\[10,10\] Fire/.test(r.scaled2.tail) && !/4d10/.test(r.scaled2.tail), 'a sheet that already says 2d10 is not scaled twice', r.scaled2.tail.slice(0, 260));
  // Empowered Evocation at Wizard (Evoker) 10: INT on an Evocation spell's damage
  r = await ev(async FB => { await TT.make('Mira', 'Wizard', 'Evoker', 11); TT.fight(1); const xb = FX.spellDamageBonus(FB, 0); return { xb, x: TT.comp([15, 3], FB) }; }, FB);
  ok(/Damage: 3d10\[10,10,10\] Fire/.test(r.x.tail) && (!r.xb || (r.x.tail.includes(r.xb.why) && r.x.hurt[0] === 30 + r.xb.amount)), 'level 11: 3d10' + (r.xb ? `, and ${r.xb.why} is added` : ''), r.x.tail.slice(0, 300));
  // ---------- 6. critical hit, natural 1 ----------
  r = await ev(FB => ({ crit: TT.comp([20, 3], FB, 15), one: TT.comp([1, 3], FB, 5) }), FB);
  ok(/CRITICAL HIT/.test(r.crit.tail) && /Damage: 6d10\[/.test(r.crit.tail), 'a natural 20 is a critical hit: the scaled dice are doubled (6d10)', r.crit.tail.slice(0, 260));
  ok(/d20\(1\) \+7 = 8 vs AC 5: MISS/.test(r.one.tail) && r.one.hurt[0] === 0, 'a natural 1 misses even when the total beats the AC', r.one.tail.slice(0, 200));
  // a homebrew cantrip the spell list doesn't know: a ranged spell attack with the dice as typed
  r = await ev(() => TT.comp([15, 3], { name: 'Zap of Testing', level: 'C', damage: '1d6+2 Lightning' }));
  ok(/Zap of Testing → .*d20\(15\) \+7 = 22 vs AC 15: HIT/.test(r.tail) && /Damage: 1d6\[6\] \+2/.test(r.tail) && r.hurt[0] >= 8, 'a homebrew cantrip is still an attack with the dice typed on the sheet', r.tail.slice(0, 260));
  r = await ev(() => TT.comp([15, 3], { name: 'Odd Homebrew', level: 'C', damage: '7' }));
  ok(/Odd Homebrew → .*HIT/.test(r.tail) && r.hurt[0] === 7, 'typed damage with no dice (a flat 7) still works', r.tail.slice(0, 200));

  // ---------- 3. Agonizing Blast, and Eldritch Blast's beams ----------
  await ev(async () => { await TT.make('Vex', 'Warlock', '', 5, { spellAbility: 'cha', choices: { 'Eldritch Invocations': ['Agonizing Blast', 'Armor of Shadows', 'Eldritch Mind'] } }); TT.fight(2); });
  const EB = { name: 'Eldritch Blast', level: 'C', damage: '1d10 Force' };
  r = await ev(EB => ({ xb: FX.spellDamageBonus(EB, 0), x: TT.comp([15, 3, 20, 15, 3], EB) }), EB);
  ok(r.xb && r.xb.amount === 3 && /Agonizing Blast/.test(r.xb.why), 'this Warlock has Agonizing Blast (+3 CHA)', r.xb);
  ok(r.x.lines === 2 && /Eldritch Blast \(beam 1\)/.test(r.x.tail) && /Eldritch Blast \(beam 2\)/.test(r.x.tail), 'level 5 Eldritch Blast: two beams, each its own attack roll', r.x.tail.slice(0, 420));
  ok((r.x.tail.match(/Damage: 1d10\[10\] Force \+ \+3 \(Agonizing Blast \+3\) = 13/g) || []).length === 2 && r.x.hurt[0] === 26, 'each beam is 1d10 (not 2d10) and adds Agonizing Blast: 13 + 13', r.x.hurt);
  r = await ev(EB => { TT.fresh(); S.enemies.forEach(e => { e.hp = 500; e.ac = 15; }); S.enemies[0].hp = 5; S.targetId = S.enemies[0].id; const b0 = $('log').children.length;
    TT.rig([15, 3, 20, 15, 3], () => rollSpellAttackAndDamage(EB)); return { tail: TT.tail($('log').children.length - b0), hp: S.enemies.map(e => e.hp), target: S.targetId === S.enemies[1].id }; }, EB);
  ok(r.hp[0] <= 0 && r.hp[1] === 487 && r.target, 'when the first beam drops its target, the second beam goes to the next foe', r);
  r = await ev(EB => { TT.fresh(); const e = S.enemies[1]; e.hp = 5; e.ac = 15; S.targetId = e.id; const b0 = $('log').children.length; TT.rig([15, 3, 20, 15, 3], () => rollSpellAttackAndDamage(EB)); return { lines: $('log').children.length - b0, up: S.enemies.filter(x => x.hp > 0).length }; }, EB);
  ok(r.lines === 1 && r.up === 0, 'with no foe left the second beam is not rolled', r);

  // ---------- 5. a saving-throw cantrip, and Potent Spellcasting ----------
  await ev(async () => { await TT.make('Odo', 'Cleric', 'Life Domain', 8, { spellAbility: 'wis', choices: { 'Blessed Strikes': 'Potent Spellcasting' } }); TT.fight(1); });
  const SF = { name: 'Sacred Flame', level: 'C', damage: '1d8 Radiant' };
  // the damage dice (2d8) are rolled first, then the save
  r = await ev(SF => { const xb = FX.spellDamageBonus(SF, 0), dc = spellDC(); const fail = TT.comp([20, 20, 2], SF, 30); const pass = TT.comp([20, 20, 20], SF, 30); return { xb, dc, fail, pass }; }, SF);
  ok(r.xb && r.xb.amount === 3 && /Potent Spellcasting/.test(r.xb.why), 'this Cleric has Potent Spellcasting (+3 WIS)', r.xb);
  ok(/Sacred Flame → /.test(r.fail.tail) && /DEX save: d20\(2\)/.test(r.fail.tail) && new RegExp(`vs DC ${r.dc}: fail`).test(r.fail.tail) && !/vs AC/.test(r.fail.tail), 'Sacred Flame: the target rolls a Dexterity save against the spell save DC (its AC of 30 does not matter)', r.fail.tail.slice(0, 300));
  ok(/Damage: 2d8\[8,8\] Radiant \+ \+3 \(.*Potent Spellcasting\)? \+3\) = 19/.test(r.fail.tail) && r.fail.hurt[0] === 19, 'a failed save: 2d8 at level 8 plus Potent Spellcasting', r.fail.tail.slice(0, 300));
  ok(/vs DC \d+: success/.test(r.pass.tail) && r.pass.hurt[0] === 0, 'a successful save: no damage', r.pass.tail.slice(0, 260));

  // ---------- 7. the player's own cast gives the same numbers ----------
  await ev(async () => { await TT.make('Mira', 'Wizard', 'Evoker', 5); TT.fight(1); S.spells = S.spells.filter(x => x.name !== 'Fire Bolt').concat([{ id: 9001, name: 'Fire Bolt', slug: 'fire-bolt', level: 'C', damage: '1d10 Fire' }]); });
  r = await ev(() => { S.effects = [{ name: 'Bless', mods: { attackBonusDice: '1d4' }, source: 'pc-1', rounds: 10 }]; S.passiveBuffs.push({ type: 'adv', target: 'attack_spell', source: 'Test Boon' });
    const c = TT.comp([4, 12], S.spells.find(x => x.id === 9001)); TT.fresh(); S.enemies[0].hp = 500; TT.rig([4, 12], () => castSpell(9001, { targets: [S.enemies[0].id] })); const p = { tail: TT.tail(1), hurt: 500 - S.enemies[0].hp };
    S.effects = []; S.passiveBuffs = S.passiveBuffs.filter(x => x.source !== 'Test Boon'); return { c, p }; });
  const num = s => (s.match(/d20\[4,12\] \+6 \+ 1d4\[4\] \(Bless\) = 22 vs AC 15/) || [])[0];
  ok(num(r.c.tail) && num(r.p.tail) && r.c.hurt[0] === r.p.hurt && r.p.hurt === 20, 'companion and player: the same d20s, bonus, Bless die, total and damage', { companion: r.c.tail.slice(0, 200), player: r.p.tail.slice(0, 260) });

  // a whole Auto turn: no weapon in hand, so the companion casts its cantrip and the turn ends
  r = await ev(async () => { TT.fresh(); S.enemies[0].hp = 500; S.targetId = S.enemies[0].id; activeMember().control = 'auto'; const b0 = $('log').children.length; const rnd0 = S.combat.round, t0 = S.combat.turn;
    autoPCTurn(); const cast = [...$('log').children].slice(b0).map(x => x.innerText).join(' || '); const hurt = 500 - S.enemies[0].hp; clearTimeout(autoTimer); activeMember().control = 'player';
    return { cast: cast.replace(/\n/g, ' | ').slice(0, 300), hurt, hit: /HIT/.test(cast) }; });
  ok(/Fire Bolt → /.test(r.cast) && /vs AC 15/.test(r.cast) && (r.hit ? r.hurt > 0 : r.hurt === 0), 'an Auto turn with no weapon casts the cantrip at the target', r.cast);

  // nothing new is stored: the character and the party save as before
  r = await ev(() => { saveNow(); const d = gatherCharData({ log: false }); const party = JSON.parse(localStorage.getItem('soloDndParty')); const sp = (d.spells || []).find(x => x.id === 9001);
    return { spell: sp, keys: Object.keys(sp || {}).sort().join(','), members: party.members.length, saved: (party.members[0].data.spells || []).some(x => x.id === 9001 && x.damage === '1d10 Fire') }; });
  ok(r.keys === 'damage,id,level,name,slug' && r.spell.damage === '1d10 Fire' && r.members === 1 && r.saved, 'the spell on the sheet is untouched (still "1d10 Fire") and the party saves as before', r);

  ok(dialogs.length === 0, 'no browser box opened', dialogs.join(' | ').slice(0, 200));
  ok(errs.length === 0, 'no page errors', errs.slice(0, 4).join(' | ').slice(0, 400));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('TEST CRASHED', e); process.exit(2); });
