// A natural 1 on an attack roll misses whatever is added to it.
//   node tests/nat1.test.js [path to SoloPlay]
// - nothing that only ADDS to the roll is spent on it (Peerless Skill, held Bardic Inspiration, Improve Fate,
//   and in the Player's Handbook pack Precision Attack, Guided Strike, Homing Strikes)
// - a reroll can still save it, also when the total alone would have hit (Heroic Inspiration, Lucky, Stroke of Luck)
// - a "miss becomes a hit" feature lands it (Peerless Aim, Living Legend's Unerring Strike): forceHit
// - a natural 20 that totals under the AC still hits and spends nothing
// The pack checks are skipped when the private pack is not there.
const path = require('path'), fs = require('fs');
const root = process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, '..');
const T = require(path.join(root, 'engine/dev/feature-harness.js'))({ root, packs: ['modules/private/phb/pack.js'] });
const { E, F, FR, P, host, pc, game, eq, ok } = T;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('PASS ' + name); } catch (e) { fail++; console.log('FAIL ' + name + ': ' + e.message); } };
const left = (h, n) => { const r = h.res(n); return r ? r.max - r.used : 0; };
const atk = (h, d20, total, dc) => FR.onD20(h, 'attack', { d20, total }, { dc });
const withHook = (p, ...names) => { names.forEach(n => { p.hooks[n] = true; }); return p; };

t('Peerless Skill: not rolled or spent on a natural 1 attack, still used on an ordinary miss', () => {
  const p = P('Bard', 14, 'College of Lore');
  ok(p.hooks.peerlessSkill, 'no Peerless Skill');
  let h = host(p, { die: 6 });
  let r = atk(h, 1, 9, 12);
  eq(r, null, 'natural 1'); eq(left(h, 'Bardic Inspiration'), h.res('Bardic Inspiration').max, 'spent on a natural 1');
  h = host(p, { die: 6 }); r = atk(h, 2, 9, 12);
  eq([r.total, r.d20], [15, 2]); eq(h.res('Bardic Inspiration').used, 1);
  h = host(p, { die: 6 }); r = FR.onD20(h, 'check', { d20: 1, total: 9 }, { dc: 12 });      // a 1 on a check is just a low roll
  eq(r.total, 15); eq(h.res('Bardic Inspiration').used, 1);
});
t('Bardic Inspiration held from an ally: kept on a natural 1 attack, used on an ordinary miss', () => {
  const p = P('Fighter', 5);
  let h = host(p, { st: { inspiration: { die: '1d8', from: 'Lyra' } }, die: 6 });
  eq(atk(h, 1, 9, 12), null); ok(h.st.inspiration, 'the die was used up on a natural 1');
  h = host(p, { st: { inspiration: { die: '1d8', from: 'Lyra' } }, die: 6 });
  const r = atk(h, 3, 9, 12); eq(r.total, 15); eq(h.st.inspiration, null);
});
t('Improve Fate (Boon of Fate): kept on a natural 1 attack, used on an ordinary miss', () => {
  const p = withHook(P('Fighter', 19), 'improveFate');
  let h = host(p, { res: { 'Boon of Fate': 1 } });
  eq(atk(h, 1, 9, 12), null); eq(left(h, 'Boon of Fate'), 1);
  h = host(p, { res: { 'Boon of Fate': 1 } });
  const r = atk(h, 3, 9, 12); eq(r.total, 15); eq(left(h, 'Boon of Fate'), 0);
});
t('Improve Fate looks at the roll as it stands after other bonuses', () => {
  const p = withHook(P('Fighter', 19), 'improveFate');
  const h = host(p, { res: { 'Boon of Fate': 1 }, st: { inspiration: { die: '1d6', from: 'Lyra' } }, rolls: [[2], [3, 3]] });
  const r = atk(h, 5, 8, 18);                     // misses by 10; the ally's die leaves 8, which 2d4 can cover
  eq(r.total, 16); eq(left(h, 'Boon of Fate'), 0);
});
t('a natural 1 whose total would reach the AC still counts as failed: a reroll can save it', () => {
  const p = P('Fighter', 5);
  let h = host(p, { st: { heroic: true }, d20s: [15] });
  let r = atk(h, 1, 16, 14);
  eq([r.d20, r.total], [15, 30]); eq(h.st.heroic, false);
  ok(!r.forceHit);
  const lucky = withHook(P('Fighter', 5), 'lucky');
  h = host(lucky, { res: { Lucky: 2 }, d20s: [12], askReroll: true });
  r = atk(h, 1, 16, 14); eq([r.d20, r.total], [12, 27]); eq(left(h, 'Lucky'), 1);
  h = host(lucky, { res: { Lucky: 2 }, d20s: [12], askReroll: false });     // the switch says keep
  eq(atk(h, 1, 16, 14), null); eq(left(h, 'Lucky'), 2);
});
t('Stroke of Luck turns a natural 1 into a 20, also when the total alone would have hit', () => {
  const p = P('Rogue', 20);
  let h = host(p); let r = atk(h, 1, 16, 14);
  eq([r.d20, r.total], [20, 35]); eq(h.res('Stroke of Luck').used, 1);
  h = host(p); r = atk(h, 1, 9, 14); eq(r.d20, 20);
});
t('Peerless Aim: the miss becomes a hit, natural 1 or not (forceHit), once per turn', () => {
  const p = withHook(P('Fighter', 19), 'peerlessAim');
  const h = host(p);
  let r = atk(h, 1, 9, 14);
  eq([r.d20, r.total, r.forceHit], [1, 14, true]);
  eq(atk(h, 1, 9, 14), null, 'second time in the turn');
  const h2 = host(p); r = atk(h2, 1, 16, 14);                 // total already over the AC: it stays, and the hit is forced
  eq([r.d20, r.total, r.forceHit], [1, 16, true]);
  const h3 = host(p); r = atk(h3, 4, 9, 14); eq([r.total, r.forceHit], [14, true]);
});
t('a natural 20 under the AC is a hit: nothing is spent on it', () => {
  const p = withHook(P('Rogue', 20), 'improveFate', 'lucky', 'peerlessAim');
  const h = host(p, { res: { 'Boon of Fate': 1, Lucky: 2 }, st: { heroic: true, inspiration: { die: '1d8' } }, askReroll: true });
  eq(atk(h, 20, 22, 30), null);
  eq([left(h, 'Boon of Fate'), left(h, 'Lucky'), h.res('Stroke of Luck').used, h.st.heroic, !!h.st.inspiration, !!h.st.turn.peerlessAim], [1, 2, 0, true, true, false]);
});
t('an ordinary hit, a roll with no AC, saves and checks are as before', () => {
  const p = withHook(P('Rogue', 20), 'improveFate', 'lucky', 'peerlessAim');
  const mk = () => host(p, { res: { 'Boon of Fate': 1, Lucky: 2 }, st: { heroic: true, inspiration: { die: '1d8' } }, askReroll: true });
  eq(atk(mk(), 10, 20, 15), null);
  let h = mk(); eq(atk(h, 1, 9, undefined), null, 'no AC'); eq([left(h, 'Boon of Fate'), h.st.heroic], [1, true]);
  h = mk(); const r = FR.onD20(h, 'save', { d20: 1, total: 5 }, { dc: 10, ability: 'wis' });   // a 1 on a save only fails on its total
  ok(r && r.total >= 10 && !r.forceHit, 'save not helped'); ok(!h.st.inspiration);
  h = mk(); eq(FR.onD20(h, 'save', { d20: 1, total: 12 }, { dc: 10, ability: 'wis' }), null, 'a save of 12 vs DC 10 with a natural 1 passes');
});

// The engine: the whole attack
t('engine: Peerless Aim lands an attack that rolled a natural 1; without it a natural 1 misses', () => {
  let forced = 0, plain = 0;
  for (let s = 0; s < 400 && !(forced && plain); s++) {
    for (const aim of [true, false]) {
      const g = game(pc('Fighter', 19, 'Champion', Object.assign({ weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] }, aim ? { feats: [{ name: 'Boon of Combat Prowess', choice: 'str' }] } : {})), { seed: 'n' + s, monsters: 'ogre', combat: true });
      const r = g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword' }); ok(r.ok, r.error);
      const ev = (r.events || []).find(e => e.type === 'attackHit' || e.type === 'attackMissed'); if (!ev || ev.roll !== 1) continue;
      if (aim) { if (!/Peerless Aim/.test(ev.text)) continue; eq(ev.type, 'attackHit', 'Peerless Aim on a natural 1: ' + ev.text); forced++; }
      else { eq(ev.type, 'attackMissed', ev.text); plain++; }
    }
  }
  ok(forced && plain, `natural 1 not seen (forced ${forced}, plain ${plain})`);
});

// The Player's Handbook pack
const hasPack = fs.existsSync(path.join(root, 'modules/private/phb/pack.js'));
if (!hasPack) console.log('SKIP the Player\'s Handbook pack is not here');
else {
  t('pack: Precision Attack and Guided Strike are not spent on a natural 1', () => {
    const bm = P('Fighter', 5, 'Battle Master', { choices: { 'Maneuvers': ['Precision Attack', 'Ambush', 'Riposte'] } });
    const cs = Object.keys(host(bm).store).find(n => /Superiority/.test(n)); ok(cs, 'no Superiority Dice');
    let h = host(bm, { askReroll: true, auto: true, die: 6 });
    atk(h, 1, 9, 12); eq(h.res(cs).used, 0, 'Precision Attack spent on a natural 1');
    const wd = P('Cleric', 5, 'War Domain');
    h = host(wd, { askReroll: true, auto: true });
    atk(h, 1, 9, 12); eq(h.res('Channel Divinity').used, 0, 'Guided Strike spent on a natural 1');
    h = host(wd, { askReroll: true, auto: true });
    const r = atk(h, 2, 9, 12); eq(r.total, 19); eq(h.res('Channel Divinity').used, 1);
  });
  t('pack: Homing Strikes is not spent on a natural 1, also when the total would reach the AC', () => {
    const sk = P('Rogue', 9, 'Soulknife');
    const psi = Object.keys(host(sk).store).find(n => /Psionic/.test(n)); ok(psi, 'no Psionic Energy Dice');
    for (const total of [9, 16]) { const h = host(sk, { st: { blade: true }, die: 6 }); atk(h, 1, total, 12); eq(h.res(psi).used, 0, `spent on a natural 1 (total ${total})`); }
    const h = host(sk, { st: { blade: true }, die: 6 }); const r = atk(h, 2, 9, 12); eq(r.total, 15); eq(h.res(psi).used, 1);
  });
  t('pack: Living Legend\'s Unerring Strike lands a natural 1 (forceHit)', () => {
    const pal = P('Paladin', 20, 'Oath of Glory');
    const h = host(pal, { on: ['Living Legend'] });
    const r = atk(h, 1, 9, 14);
    eq([r.d20, r.forceHit], [1, true]); ok(r.total >= 14);
    eq(atk(h, 1, 9, 14), null, 'second time in the turn');
  });
}
console.log(`${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
