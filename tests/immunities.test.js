// Immunities and a few sheet rules: js/combat.js setEnemyCondition, js/features-ui.js, js/grapple.js, js/situations.js,
// js/summons.js, js/character.js. Run: node tests/immunities.test.js [app folder]
//   1. a foe immune to a condition doesn't get it: by hand, from a spell (no Concentration link left behind), from a
//      feature, from a grapple; a condition it isn't immune to still lands
//   2. a Petrified hero has Resistance to all damage
//   3. a summon's damage Immunities are applied (an Animated Skeleton takes no Poison damage)
//   4. changing class away from Fighter / Rogue takes their extra Ability Score Improvements (6, 14 / 10) off
//   5. a multiclass Hit Dice box typed by hand is what a Short Rest rolls
//   6. js/knockout.js, js/spellcast.js: a foe immune to Unconscious can't be knocked out (it drops as usual); Sleep: a foe
//      immune to Exhaustion succeeds on the save, one immune to Unconscious is not put to sleep by the second failed save
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: '', bg: '', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 14, wis: 16, cha: 8 }, saves: {}, trackers: [], weapons: [] }, extra || {});
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 10000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    TT.make = async (name, cls, lvl, extra) => { applyCharData(TT.hero(name, cls, lvl, extra)); return TT.run(() => syncFeatures()); };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.foe = name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 200; e.fearless = true; e.dist = 5; return e; };
  });

  // ---------- 1. condition immunities on foes ----------
  let r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat(); S.enemies = [];
    await TT.make('Cora', 'Cleric', 9);
    const skel = TT.foe('Skeleton'), ogre = TT.foe('Ogre');
    // by hand
    let m = TT.mark(); out.manual = [setEnemyCondition(skel.id, 'poisoned', true), Object.keys(skel.conditions || {}).join(), TT.log(m)];
    out.manualOk = [setEnemyCondition(skel.id, 'prone', true), Object.keys(skel.conditions || {}).join()]; setEnemyCondition(skel.id, 'prone', false);
    // a spell: Stinking Cloud (Poisoned) on a failed save
    const sid = newId(); S.spells.push({ id: sid, name: 'Stinking Cloud', slug: 'stinking-cloud', level: 3, prepared: true });
    S.concentration = null; m = TT.mark(); TT.rig(0); castSpell(sid, { targets: [skel.id, ogre.id], slot: 3 }); TT.rig(null);
    out.spell = { skel: Object.keys(skel.conditions || {}).join(), ogre: Object.keys(ogre.conditions || {}).join(), conc: ((S.concentration || {}).conds || []).map(c => `${c.enemyId === skel.id ? 'skel' : 'ogre'}:${c.cond}`).join(), save: !!skel.spellSave, log: TT.log(m) };
    // a feature (the host's cond, as Stunning Strike uses it)
    m = TT.mark(); FX.host().cond({ id: skel.id, side: 'enemy' }, 'poisoned', true); out.feat = [Object.keys(skel.conditions || {}).join(), TT.log(m)];
    FX.host().cond({ id: skel.id, side: 'enemy' }, 'blinded', true); out.featOk = Object.keys(skel.conditions || {}).join();
    // a grapple: an Ochre Jelly is immune to Grappled
    const jelly = TT.foe('Ochre Jelly'); out.grab = Grapple.why('grapple', jelly);
    // a typed list on the foe counts too
    ogre.conditionImmune = ['charmed']; out.typed = setEnemyCondition(ogre.id, 'charmed', true);
    return out;
  });
  ok(r.manual[0] === false && r.manual[1] === '' && /immune to the Poisoned condition/.test(r.manual[2]), 'by hand: a Skeleton is not Poisoned, and the log says why', r.manual);
  ok(r.manualOk[0] === true && r.manualOk[1] === 'prone', 'a condition it is not immune to still lands', r.manualOk);
  ok(r.spell.skel === '' && r.spell.ogre === 'poisoned' && r.spell.conc === 'ogre:poisoned' && !r.spell.save, 'Stinking Cloud: the Ogre is Poisoned, the Skeleton is not and is not tied to the Concentration', r.spell);
  ok(r.feat[0] === '' && /immune to the Poisoned condition/.test(r.feat[1]) && r.featOk === 'blinded', 'a feature can\'t Poison a Skeleton, but can Blind it', r);
  ok(/immune to the Grappled condition/.test(r.grab), 'an Ochre Jelly can\'t be grappled', r.grab);
  ok(r.typed === false, 'an immunity typed on the foe counts', r.typed);

  // ---------- 2. Petrified hero ----------
  r = await ev(async () => {
    await TT.make('Bram', 'Fighter', 5);
    const before = FX.incoming([{ amount: 10, type: 'slashing' }]).total;
    setCondition('petrified', true, 'manual', null, true);
    const stone = FX.incoming([{ amount: 10, type: 'slashing' }, { amount: 7, type: 'fire' }]);
    setCondition('petrified', false, 'manual', null, true);
    const after = FX.incoming([{ amount: 10, type: 'slashing' }]).total;
    return { before, stone: stone.total, notes: stone.notes, after };
  });
  ok(r.before === 10 && r.stone === 8 && r.after === 10, 'a Petrified hero takes half of all damage (10 Slashing + 7 Fire = 8), and full again after', r);

  // ---------- 3. summon damage immunities ----------
  r = await ev(async () => {
    await TT.make('Nyx', 'Wizard', 5);
    const made = Summons.summon('Animate Dead', { slug: 'skeleton', n: 1 }), mem = made[0]; if (!mem) return { err: 'no skeleton' };
    switchMember(mem.id, true); $('charHP').value = 13; $('charMaxHP').value = 13;
    const res = FX.incoming([{ amount: 6, type: 'poison' }, { amount: 4, type: 'slashing' }]);
    return { total: res.total, notes: res.notes };
  });
  ok(r.total === 4 && r.notes.some(x => /immune to poison/.test(x)), 'an Animated Skeleton takes no Poison damage (6 Poison + 4 Slashing = 4)', r);

  // ---------- 4. class change away from Fighter / Rogue ----------
  r = await ev(async () => {
    const out = {}, base = { str: 14, dex: 14, con: 14, int: 8, wis: 12, cha: 8 };
    const now = () => ABILS.map(abilScore).join(), keys = () => Object.keys(S.asi).sort((a, b) => a - b).join();
    const to = async c => { $('charClass').value = c; handleClassChange(); await TT.run(() => syncFeatures()); return { keys: keys(), now: now() }; };
    if (S.combat.active) endCombat();
    await TT.make('Vex', 'Fighter', 8, { stats: base }); out.fighter = { keys: keys(), now: now() };
    const m = TT.mark(); out.wizard = await to('Wizard'); out.log = TT.log(m);
    await TT.make('Sly', 'Rogue', 10, { stats: base }); out.rogue = { keys: keys(), now: now() };
    out.cleric = await to('Cleric');
    out.back = await to('Fighter');
    return out;
  });
  ok(r.fighter.keys === '4,6,8' && r.wizard.keys === '4,8' && /Level 6 no longer gives an Ability Score Improvement/.test(r.log), 'Fighter 8 to Wizard: the level 6 increase comes off', r);
  ok(r.wizard.now.split(',')[0] === String(parseInt(r.fighter.now.split(',')[0]) - 2), 'and STR goes back down by the 2 it gave', r);
  ok(r.rogue.keys === '4,8,10' && r.cleric.keys === '4,8', 'Rogue 10 to Cleric: the level 10 increase comes off', r);
  ok(r.back.keys === '4,6,8', 'Cleric 10 to Fighter: the Fighter\'s level 6 increase is asked for again (14 is above level 10)', r.back);

  // ---------- 5. multiclass Hit Dice typed by hand ----------
  r = await ev(async () => {
    const out = {}, box = $('charHitDice'), type = v => { box.value = v; box.dispatchEvent(new Event('change')); };
    await TT.make('Mixa', 'Fighter', 5, { classes: [{ className: 'Fighter', level: 3, subClass: '' }, { className: 'Wizard', level: 2, subClass: '' }] });
    const rest = async () => { $('charHP').value = 1; const p = takeShortRest(); await new Promise(r => setTimeout(r, 20)); const btns = [...document.querySelectorAll('#modalContent .sr-die, #srSpend')].map(x => x.id || `d${x.dataset.die}`); const one = document.querySelector('#modalContent .sr-die, #srSpend'); TT.rig(0.999); one.click(); TT.rig(null); const roll = $('srRolls').textContent; $('srDone').click(); await p; return { btns, roll }; };
    out.pool = await rest();
    type('d12'); out.typed = await rest(); out.left = $('hitDiceLeft').textContent;
    type(''); out.cleared = await rest();
    return out;
  });
  ok(r.pool.btns.join() === 'd10,d6' && /^d10\(10\)/.test(r.pool.roll), 'multiclass: a Short Rest offers each class\'s die', r.pool);
  ok(r.typed.btns.join() === 'srSpend' && /^d12\(12\)/.test(r.typed.roll) && /^\d\/5 left$/.test(r.left), 'Hit Dice typed as d12: a Short Rest rolls a d12', r);
  ok(r.cleared.btns.join() === 'd10,d6', 'cleared: back to each class\'s die', r.cleared);

  // ---------- 6. knockouts and Sleep ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat(); S.enemies = [];
    await TT.make('Ivo', 'Wizard', 5);
    const ettin = TT.foe('Ettin'), gob = TT.foe('Goblin Warrior');
    if (!S.fx) S.fx = {}; S.fx.knock = true;
    ettin.hp = 5; KnockOut.melee = true; out.koImmune = [damageEnemy(ettin, 20), ettin.hp, Object.keys(ettin.conditions || {}).join(), !!ettin.ko];
    gob.hp = 5; KnockOut.melee = true; out.koOk = [gob.hp, damageEnemy(gob, 20), gob.hp, KnockOut.is(gob)];
    S.fx.knock = false; S.enemies = [];
    const skel = TT.foe('Skeleton'), et = TT.foe('Ettin'), g2 = TT.foe('Goblin Warrior');
    const sid = newId(); S.spells.push({ id: sid, name: 'Sleep', slug: 'sleep', level: 1, prepared: true });
    S.concentration = null; let m = TT.mark(); TT.rig(0); castSpell(sid, { targets: [skel.id, et.id, g2.id], slot: 1 });
    out.cast = { skel: Object.keys(skel.conditions || {}).join(), et: Object.keys(et.conditions || {}).join(), g: Object.keys(g2.conditions || {}).join(), skelSave: !!skel.spellSave, log: TT.log(m) };
    m = TT.mark(); Spells.endTurnSave(et); Spells.endTurnSave(g2); TT.rig(null);
    out.second = { et: Object.keys(et.conditions || {}).join(), etSave: !!et.spellSave, g: Object.keys(g2.conditions || {}).join(), conc: ((S.concentration || {}).conds || []).map(c => `${c.enemyId === et.id ? 'ettin' : 'gob'}:${c.cond}`).join(), log: TT.log(m) };
    if (S.combat.active) endCombat(); S.enemies = []; S.concentration = null;
    return out;
  });
  ok(r.koImmune[1] === 0 && r.koImmune[2] === '' && !r.koImmune[3] && /immune to the Unconscious condition: it can't be knocked out/.test(r.koImmune[0]), 'knock out: an Ettin (immune to Unconscious) drops to 0 as usual and is not Unconscious', r.koImmune);
  ok(r.koOk[2] === 1 && r.koOk[3], 'knock out: a Goblin is still knocked out (1 HP, Unconscious)', r.koOk);
  ok(r.cast.skel === '' && !r.cast.skelSave && /Skeleton is immune to Exhaustion: it automatically succeeds/.test(r.cast.log), 'Sleep: a Skeleton (immune to Exhaustion) succeeds on its save automatically', r.cast);
  ok(r.cast.et === 'incapacitated' && r.cast.g === 'incapacitated', 'Sleep: an Ettin and a Goblin who fail are Incapacitated first', r.cast);
  ok(r.second.et === '' && !r.second.etSave && /Ettin is immune to the Unconscious condition: Sleep ends on it/.test(r.second.log), 'Sleep: the Ettin\'s second failed save does not make it Unconscious, and the spell ends on it', r.second);
  ok(r.second.g === 'unconscious,prone' && r.second.conc === 'gob:unconscious', 'Sleep: the Goblin\'s second failed save still makes it Unconscious, tied to the Concentration', r.second);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
