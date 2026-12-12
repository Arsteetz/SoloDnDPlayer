// A spell attack is an attack roll: a miss is offered the same rerolls and bonuses as a weapon attack's.
//   node tests/spell-boosts.test.js [path to SoloPlay]
// - the feature spell attack (F.spellAttack: a Starry Form arrow, a Beast's Strike...) goes through onD20:
//   Heroic Inspiration, Lucky, Halfling Luck, Peerless Skill, a held Bardic Inspiration die, Peerless Aim, Stroke of Luck
// - the natural 1 rules hold for it (tests/nat1.test.js): nothing that only adds is spent on a 1, a reroll or a
//   "miss becomes a hit" feature can still save it
// - a hit, and a roll with nothing to spend, are exactly as before
// - the engine tells the features which attacks are spell attacks (o.spell), so weapon-only features stay out:
//   Living Legend's Unerring Strike and Homing Strikes (Player's Handbook pack; skipped when the pack is not there)
const path = require('path'), fs = require('fs');
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');
const T = require(path.join(root, 'engine/dev/feature-harness.js'))({ root, packs: ['modules/private/phb/pack.js'] });
const { F, FR, P, host, foe, pc, game, eq, ok } = T;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); } };
const left = (h, n) => { const r = h.res(n); return r ? r.max - r.used : 0; };
const withHook = (p, ...names) => { names.forEach(n => { p.hooks[n] = true; }); return p; };
// a caster whose spell attack bonus is known: Wizard 5 with INT 16 -> PB 3 + 3 = +6
const wiz = (o = {}) => P('Wizard', 5, '', Object.assign({ stats: { int: 16 }, spellAbility: 'int' }, o));
const bonusOf = p => p.pb + (p.mods[p.d.spellAbility] || 0);
const cast = (h, ac, o = {}) => F.spellAttack(h, foe(ac === undefined ? {} : { ac }), Object.assign({ dice: '1d8', type: 'radiant', label: 'Test Bolt' }, o));
const logged = (h, re) => h.logs.some(s => re.test(s));

t('the test caster has a spell attack bonus', () => { const p = wiz(); ok(bonusOf(p) > 0, 'bonus ' + bonusOf(p)); });

t('a hit, and a miss with nothing to spend, are as before', () => {
  const p = wiz(), b = bonusOf(p);
  let h = host(p, { d20s: [15] }); eq(cast(h, 15), true); eq(h.dmgs.length, 1); ok(logged(h, new RegExp(`spell attack 15 \\+ ${b} = ${15 + b} vs AC 15: hit\\.`)), h.logs.join(' | '));
  h = host(p, { d20s: [2] }); eq(cast(h, 15), false); eq(h.dmgs.length, 0); ok(logged(h, new RegExp(`spell attack 2 \\+ ${b} = ${2 + b} vs AC 15: miss\\.`)), h.logs.join(' | '));
  h = host(p, { d20s: [1] }); eq(cast(h, 5), false, 'a natural 1 misses whatever the total'); eq(h.dmgs.length, 0);
  h = host(p, { d20s: [20] }); eq(cast(h, 40), true, 'a natural 20 hits whatever the AC'); ok(logged(h, /Critical Hit/)); eq(h.dmgs[0][0], 6, 'a 20 doubles the dice');
  h = host(p, { d20s: [1] }); eq(cast(h, undefined), false, 'no AC: only a natural 1 misses');
  h = host(p, { d20s: [3] }); eq(cast(h, undefined), true, 'no AC: anything else hits');
  h = host(p, { d20s: [9] }); eq(F.spellAttack(h, null, {}), false, 'no target'); ok(logged(h, /needs a target/));
});

t('Heroic Inspiration: a missed spell attack is rerolled', () => {
  const p = wiz(), b = bonusOf(p);
  const h = host(p, { st: { heroic: true }, d20s: [4, 16] });
  eq(cast(h, 15), true); eq(h.st.heroic, false); eq(h.dmgs.length, 1);
  ok(logged(h, /Heroic Inspiration: rerolled the 4/) && logged(h, new RegExp(`now ${16 + b}`)) && logged(h, /: hit\./), h.logs.join(' | '));
  const keep = host(p, { st: { heroic: true }, d20s: [15] }); eq(cast(keep, 15), true); eq(keep.st.heroic, true, 'spent on a hit');
});
t('Heroic Inspiration: the host can say no (the switch on the card, or the engine setting)', () => {
  const h = host(wiz(), { st: { heroic: true }, d20s: [4, 16] }); h.askHeroic = () => false;
  eq(cast(h, 15), false); eq(h.st.heroic, true);
});
t('Heroic Inspiration saves a natural 1; a reroll to 20 is a critical hit', () => {
  const h = host(wiz(), { st: { heroic: true }, d20s: [1, 20] });
  eq(cast(h, 12), true); eq(h.st.heroic, false); ok(logged(h, /Critical Hit/), h.logs.join(' | ')); eq(h.dmgs[0][0], 6, 'critical dice');
});
t('Lucky: a Luck Point gives the missed spell attack a second d20', () => {
  const p = withHook(wiz(), 'lucky');
  let h = host(p, { res: { Lucky: 2 }, d20s: [4, 17], askReroll: true });
  eq(cast(h, 15), true); eq(left(h, 'Lucky'), 1); ok(logged(h, /Lucky: Advantage, second d20 17/));
  h = host(p, { res: { Lucky: 2 }, d20s: [4, 17], askReroll: false });      // the switch says keep
  eq(cast(h, 15), false); eq(left(h, 'Lucky'), 2);
});
t('Halfling Luck: a natural 1 on a spell attack is rerolled', () => {
  const p = withHook(wiz(), 'halflingLuck');
  const h = host(p, { d20s: [1, 14] });
  eq(cast(h, 15), true); ok(logged(h, /Luck: rerolled the 1 → 14/), h.logs.join(' | '));
});
t('Peerless Skill: a Bardic Inspiration die turns a near miss into a hit, and is not rolled on a natural 1', () => {
  const p = P('Bard', 14, 'College of Lore', { stats: { cha: 16 }, spellAbility: 'cha' }); ok(p.hooks.peerlessSkill, 'no Peerless Skill');
  const b = bonusOf(p), max = p => host(p).res('Bardic Inspiration').max;
  let h = host(p, { d20s: [5], die: 6 }); eq(cast(h, 5 + b + 4), true); eq(h.res('Bardic Inspiration').used, 1); ok(logged(h, /Peerless Skill \+6/));
  h = host(p, { d20s: [1], die: 6 }); eq(cast(h, 1 + b + 2), false); eq(left(h, 'Bardic Inspiration'), max(p), 'spent on a natural 1');
});
t('Bardic Inspiration held from an ally is added to a missed spell attack, kept on a natural 1', () => {
  const p = wiz(), b = bonusOf(p);
  let h = host(p, { st: { inspiration: { die: '1d8', from: 'Lyra' } }, d20s: [5], die: 6 });
  eq(cast(h, 5 + b + 5), true); eq(h.st.inspiration, null); ok(logged(h, /Bardic Inspiration from Lyra \+6/));
  h = host(p, { st: { inspiration: { die: '1d8', from: 'Lyra' } }, d20s: [1], die: 6 });
  eq(cast(h, 5), false); ok(h.st.inspiration, 'the die was used up on a natural 1');
});
t('Peerless Aim: the missed spell attack hits instead, natural 1 or not, once per turn', () => {
  const p = withHook(wiz(), 'peerlessAim');
  const h = host(p, { d20s: [1, 3] });
  eq(cast(h, 18), true); ok(logged(h, /Peerless Aim: the miss becomes a hit/) && logged(h, /: hit\./) && !logged(h, /Critical/), h.logs.join(' | ')); eq(h.dmgs[0][0], 3, 'not a critical');
  eq(cast(h, 18), false, 'second miss in the same turn');
});
t('Stroke of Luck: the missed spell attack counts as a 20 (a critical hit)', () => {
  const p = P('Rogue', 20, 'Arcane Trickster', { stats: { int: 16 }, spellAbility: 'int' });
  const h = host(p, { d20s: [3] });
  eq(cast(h, 25), true); eq(h.res('Stroke of Luck').used, 1); ok(logged(h, /Stroke of Luck: counts as a 20/) && logged(h, /Critical Hit/), h.logs.join(' | ')); eq(h.dmgs[0][0], 6);
  const h2 = host(p, { d20s: [1] }); eq(cast(h2, 5), true, 'also on a natural 1'); eq(h2.res('Stroke of Luck').used, 1);
});
t('Advantage on spell attacks still rolls two d20s first, then the boosts look at the better one', () => {
  const p = wiz(); p.advFor = k => (k === 'attack_spell' ? ['Test'] : []);
  const h = host(p, { st: { heroic: true }, d20s: [3, 16] });
  eq(cast(h, 15), true); eq(h.st.heroic, true, 'the better d20 hit: nothing spent'); ok(logged(h, /16 \(Advantage\)/));
});
t('a spell attack is flagged for the features: o.spell reaches the pack hooks', () => {
  const p = wiz(); let seen = null;
  p.ext = (p.ext || []).concat([{ code: { onRoll(h, s) { seen = { kind: s.kind, spell: !!s.o.spell, dc: s.o.dc }; } }, e: {} }]);
  cast(host(p, { d20s: [9] }), 13);
  ok(seen, 'the hook did not run'); eq([seen.kind, seen.spell, seen.dc], ['attack', true, 13]);
});

// The engine: a whole spell cast with a spell attack (it shares the weapon attack's code, so the boosts were already there)
const zap = { type: 'cast', actor: 'pc-1', spell: 'Zap', level: 0, attack: 'ranged', damage: [{ dice: '1d10', type: 'fire' }], targets: ['ogre-1'] };
t('engine: a missed spell attack is rerolled with Heroic Inspiration', () => {
  let seen = 0;
  for (let s = 0; s < 300 && !seen; s++) {
    const g = game(pc('Wizard', 5, '', { stats: { int: 16 }, spellAbility: 'int' }), { seed: 'sb' + s, monsters: 'ogre', combat: true });
    g.patch({ fx: Object.assign({ on: {}, turn: {} }, g.me().fx, { heroic: true, heroicAuto: true }) });   // has it, and the engine may spend it
    const r = g.dispatch(zap); ok(r.ok, r.error);
    const ev = (r.events || []).find(e => e.type === 'attackHit' || e.type === 'attackMissed'); ok(ev, 'no attack event');
    if (/Heroic Inspiration/.test(ev.text)) seen++;
  }
  ok(seen, 'Heroic Inspiration never used on a spell attack in 300 casts');
});
t('engine: a natural 1 on a spell attack misses, a natural 20 is a hit', () => {
  let one = 0, twenty = 0;
  for (let s = 0; s < 600 && !(one && twenty); s++) {
    const g = game(pc('Wizard', 5, '', { stats: { int: 16 }, spellAbility: 'int' }), { seed: 'sc' + s, monsters: 'ogre', combat: true });
    const r = g.dispatch(zap); ok(r.ok, r.error);
    const ev = (r.events || []).find(e => e.type === 'attackHit' || e.type === 'attackMissed'); if (!ev || /Heroic|Lucky/.test(ev.text)) continue;
    if (ev.roll === 1) { eq(ev.type, 'attackMissed', ev.text); one++; }
    if (ev.roll === 20) { eq(ev.type, 'attackHit', ev.text); twenty++; }
  }
  ok(one && twenty, `not seen (1: ${one}, 20: ${twenty})`);
});

// The Player's Handbook pack
const hasPack = fs.existsSync(path.join(root, 'modules/private/phb/pack.js'));
if (!hasPack) console.log('SKIP the Player\'s Handbook pack is not here');
else {
  t('pack: Guided Strike and Precision Attack help a missed spell attack (any attack roll)', () => {
    const wd = P('Cleric', 5, 'War Domain', { stats: { wis: 16 }, spellAbility: 'wis' }), b = bonusOf(wd);
    let h = host(wd, { askReroll: true, auto: true, d20s: [4] });
    eq(cast(h, 4 + b + 8), true); eq(h.res('Channel Divinity').used, 1); ok(logged(h, /Guided Strike \+10/));
    h = host(wd, { askReroll: true, auto: true, d20s: [1] });
    eq(cast(h, 5), false); eq(h.res('Channel Divinity').used, 0, 'Guided Strike spent on a natural 1');
  });
  t('pack: Living Legend\'s Unerring Strike is for weapon attacks: a missed spell attack stays a miss', () => {
    const pal = P('Paladin', 20, 'Oath of Glory', { stats: { cha: 16 }, spellAbility: 'cha' });
    const h = host(pal, { on: ['Living Legend'], d20s: [2] });
    eq(cast(h, 25), false); ok(!h.st.turn.unerring, 'Unerring Strike was used up by a spell attack'); ok(!logged(h, /Unerring/));
    const r = FR.onD20(h, 'attack', { d20: 2, total: 9 }, { dc: 25 });         // the weapon attack after it still gets it
    ok(r && r.forceHit, 'the weapon attack lost Unerring Strike');
  });
  t('pack: Homing Strikes is for Psychic Blades: no Psionic die on a missed spell attack', () => {
    const sk = P('Rogue', 9, 'Soulknife', { stats: { int: 16 }, spellAbility: 'int' });
    const psi = Object.keys(host(sk).store).find(n => /Psionic/.test(n)); ok(psi, 'no Psionic Energy Dice');
    let h = host(sk, { st: { blade: true }, die: 6, d20s: [5] });            // blade: the last weapon attack was a Psychic Blade
    eq(cast(h, 5 + bonusOf(sk) + 3), false); eq(h.res(psi).used, 0, 'a Psionic die was spent on a spell attack');
    h = host(sk, { st: { blade: true }, die: 6 }); const r = FR.onD20(h, 'attack', { d20: 2, total: 9 }, { dc: 12 });
    eq(r.total, 15); eq(h.res(psi).used, 1, 'a Psychic Blade miss still gets Homing Strikes');
  });
  t('pack, engine: Unerring Strike does not turn a missed spell attack into a hit, and still lands a missed weapon attack', () => {
    let spellMiss = 0, weaponForced = 0;
    for (let s = 0; s < 400 && !(spellMiss && weaponForced); s++) {
      const mk = () => { const g = game(pc('Paladin', 20, 'Oath of Glory', { stats: { cha: 16 }, spellAbility: 'cha', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] }), { seed: 'u' + s, monsters: 'ogre', combat: true }); const u = g.use('Living Legend'); ok(u.ok, u.error); g.patch({ turn: Object.assign({}, g.me().turn, { action: true, bonus: true, attacks: 2 }) }); return g; };
      let g = mk(); g.patch({ monsters: undefined });
      let r = g.dispatch(Object.assign({}, zap, { toHit: -5 })); ok(r.ok, r.error);
      let ev = (r.events || []).find(e => e.type === 'attackHit' || e.type === 'attackMissed'); ok(ev, 'no attack event');
      ok(!/Unerring/.test(ev.text), 'Unerring Strike on a spell attack: ' + ev.text); if (ev.type === 'attackMissed') spellMiss++;
      g = mk(); r = g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword' }); ok(r.ok, r.error);
      ev = (r.events || []).find(e => e.type === 'attackHit' || e.type === 'attackMissed');
      if (ev && /Unerring/.test(ev.text)) { eq(ev.type, 'attackHit'); weaponForced++; }
    }
    ok(spellMiss && weaponForced, `not seen (spell misses ${spellMiss}, weapon forced ${weaponForced})`);
  });
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
