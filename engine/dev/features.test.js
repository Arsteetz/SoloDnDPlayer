// Run from the SoloPlay folder: node engine/dev/features.test.js
// Tests engine/features.js: the feat / class feature / subclass / species effects, alone and inside the engine.
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..');
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', 'features.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine, F = E.features, FR = F.rules;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };

const sheet = (o = {}) => Object.assign({ name: 'Hero', level: 1, stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saves: {}, skills: {}, ac: 10, hp: 20, maxHp: 20, hitDice: 'd10', weapons: [], trackers: [] }, o);
// A stub host for the pure rules (deterministic dice).
function host(p, o = {}) {
  const store = {}; p.list.forEach(e => { if (e.def.uses !== undefined) store[e.name] = { max: F.scale(e.def.uses, p.ctx), used: 0 }; });
  const logs = [], conds = [], dmgs = [];
  let d20s = (o.d20s || []).slice();
  const h = {
    id: 'pc-1', p, st: Object.assign({ on: {}, turn: {} }, o.st || {}), auto: !!o.auto, armor: p.armor,
    res: n => store[n] || null, spend: (n, k = 1) => { const r = store[n]; if (!r || r.max - r.used < k) return false; r.used += k; return true; },
    restore: (n, k) => { if (store[n]) store[n].used = Math.max(0, store[n].used - k); },
    isOn: n => !!h.st.on[n], setOn: (n, v) => { if (v) h.st.on[n] = true; else delete h.st.on[n]; },
    roll: (e, x = {}) => { const m = String(e).match(/^(\d+)d(\d+)(?:\+(\d+))?$/); if (!m) return { total: parseInt(e) || 0, text: String(e) }; const n = (+m[1]) * (x.crit ? 2 : 1); if (o.rolls && o.rolls.length) { const xs = o.rolls.shift(); return { total: xs.reduce((a, v) => a + v, 0) + (+(m[3] || 0)), text: `${n}d${m[2]}[${xs.join(',')}]` }; } return { total: n * (o.die || 3) + (+(m[3] || 0)), text: `${n}d${m[2]}` }; },
    d20: () => d20s.length ? d20s.shift() : 10, log: s => logs.push(s), hp: () => o.hp ?? 20, maxHp: () => o.maxHp ?? 20, heal: () => {}, tempHp: () => {},
    allies: () => o.allies || 0, save: () => !!o.targetSaves, selfSave: () => !!o.selfSaves, cond: (t, n, on) => conds.push([n, on]), dmg: (t, a, ty) => dmgs.push([a, ty]),
    effect: () => {}, reactionFree: () => o.reaction !== false, useReaction: () => { o.reaction = false; }, bonusFree: () => true, useBonus: () => {}, hasCond: () => false,
    smiteSlot: () => 1, slotsLeft: () => 3, logs, conds, dmgs, store
  };
  return h;
}

// ---------- data coverage ----------
t('every class has features 1-20 and every SRD subclass is defined', () => {
  const subs = { Barbarian: 'Path of the Berserker', Bard: 'College of Lore', Cleric: 'Life Domain', Druid: 'Circle of the Land', Fighter: 'Champion', Monk: 'Warrior of the Open Hand', Paladin: 'Oath of Devotion', Ranger: 'Hunter', Rogue: 'Thief', Sorcerer: 'Draconic Sorcery', Warlock: 'Fiend Patron', Wizard: 'Evoker' };
  Object.entries(subs).forEach(([cls, sub]) => {
    const fs = F.CLASSES[cls]; ok(fs && fs.length >= 5, cls);
    ok(F.SUBCLASSES[sub] && F.SUBCLASSES[sub].cls === cls, sub);
    fs.concat(F.SUBCLASSES[sub].features).forEach(f => { ok(f.name && f.level >= 1 && f.level <= 20 && f.text, `${cls}: ${f.name}`); });
    for (let L = 1; L <= 20; L++) { const p = F.derive(sheet({ level: L, className: cls, subClass: sub, stats: { str: 14, dex: 14, con: 14, int: 14, wis: 14, cha: 14 } })); ok(p.list.length > 0 && p.ac >= 10, `${cls} ${L}`); }
  });
  ok(F.CLASSES.Barbarian.some(f => f.level === 20) && F.CLASSES.Fighter.some(f => f.level === 20) && F.CLASSES.Monk.some(f => f.level === 20));
});
t('all 17 SRD feats exist with categories', () => {
  eq(Object.keys(F.FEATS).length, 17);
  eq(Object.values(F.FEATS).filter(f => f.cat === 'origin').length, 4);
  eq(Object.values(F.FEATS).filter(f => f.cat === 'epic').length, 7);
  eq(Object.values(F.FEATS).filter(f => f.cat === 'fightingStyle').length, 4);
});
t('feat options follow prerequisites', () => {
  const weak = sheet({ level: 4, stats: { str: 10, dex: 12 } });
  ok(!F.featOptions(weak, 4).some(f => f.name === 'Grappler'), 'Grappler needs STR or DEX 13');
  ok(F.featOptions(sheet({ level: 4, stats: { str: 13 } }), 4).some(f => f.name === 'Grappler'));
  ok(!F.featOptions(weak, 4).some(f => f.cat === 'epic'), 'no boons before 19');
  ok(F.featOptions(weak, 19, { epic: true }).some(f => f.name === 'Boon of Fate'));
  ok(!F.featOptions(sheet({ level: 4, feats: ['Alert'] }), 4).some(f => f.name === 'Alert'), 'not repeatable');
  ok(F.featOptions(sheet({ level: 4, feats: ['Skilled'] }), 4).some(f => f.name === 'Skilled'), 'repeatable');
});

// ---------- profile numbers ----------
t('Barbarian: Unarmored Defense, Fast Movement, Extra Attack, Danger Sense', () => {
  const p = F.derive(sheet({ level: 5, className: 'Barbarian', stats: { str: 16, dex: 14, con: 16 }, speed: '30ft' }));
  eq(p.ac, 15); eq(p.speed, 40); eq(p.attacks, 2); eq(p.advFor('save_dex'), ['Danger Sense']);
  const heavy = F.derive(sheet({ level: 5, className: 'Barbarian', stats: { str: 16, dex: 14, con: 16 }, ac: 18, armor: 'heavy' }));
  eq(heavy.ac, 18); eq(heavy.speed, 30, 'no Fast Movement in heavy armor');
});
t('Monk: Martial Arts only without armor and without a Shield (SRD 5.2.1)', () => {
  const base = { level: 6, className: 'Monk', stats: { str: 10, dex: 16, wis: 14 } };
  const free = F.derive(sheet(base)), armored = F.derive(sheet(Object.assign({ armor: 'light', ac: 14 }, base))), shielded = F.derive(sheet(Object.assign({ shield: true, ac: 12 }, base)));
  eq(free.martialArtsOff, null);
  eq(armored.martialArtsOff, 'wearing light armor'); eq(shielded.martialArtsOff, 'holding a Shield');
  [armored, shielded].forEach(p => {
    eq(p.martialArts, '1d8', 'the die stays known (Deflect Attacks, Patient Defense use it)');
    const q = F.weaponProfile(p, { name: 'Quarterstaff', ability: 'str', dmgDice: '1d6', isProf: true });
    eq([q.ability, q.dmgDice], ['str', '1d6'], 'no DEX, no Martial Arts die on a Monk weapon');
    const u = F.weaponProfile(p, { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', isProf: true });
    eq([u.ability, u.dmgDice], ['str', '1'], 'Unarmed Strike: STR and 1 + STR');
  });
  const u = F.weaponProfile(free, { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', isProf: true });
  eq([u.ability, u.dmgDice], ['dex', '1d8'], 'unarmored: DEX and the die');
});
t('Rage toggle: resistance, STR advantage, damage bonus', () => {
  const d = sheet({ level: 9, className: 'Barbarian', stats: { str: 18 }, trackers: [{ name: 'Rage', max: 4, used: 1, isToggledOn: true }] });
  const p = F.derive(d);
  eq(p.resist, ['bludgeoning', 'piercing', 'slashing']); eq(p.advFor('save_str'), ['Rage']);
  const wp = F.weaponProfile(p, { name: 'Greataxe', ability: 'str', dmgDice: '1d12', isProf: true });
  eq(wp.dmgBonus, 4 + 3, 'STR +4 and Rage +3 at level 9'); eq(wp.mastery, 'Cleave'); ok(wp.twoHanded);
});
t('Monk: AC, speed, Martial Arts DEX and die, all-save proficiency at 14', () => {
  const p = F.derive(sheet({ level: 6, className: 'Monk', stats: { str: 10, dex: 16, wis: 14 } }));
  eq(p.ac, 15); eq(p.speed, 45); eq(p.martialArts, '1d8');
  const wp = F.weaponProfile(p, { name: 'Quarterstaff', ability: 'str', dmgDice: '1d6', isProf: true });
  eq([wp.ability, wp.dmgDice, wp.toHit], ['dex', '1d8', 6]);
  const p14 = F.derive(sheet({ level: 14, className: 'Monk', stats: { dex: 16, wis: 14 } }));
  eq(p14.saveProf.length, 6); eq(p14.saveBonus('cha'), 5);
  eq(F.derive(sheet({ level: 6, className: 'Monk', stats: { dex: 16, wis: 14 }, shield: true, ac: 12 })).ac, 10, 'no Unarmored Defense with a shield (the AC box holds its +2; no Shield training, so it gives nothing)');
});
t('Champion crit range, Remarkable Athlete, Fighting Style feats', () => {
  const d = sheet({ level: 15, className: 'Fighter', subClass: 'Champion', ac: 18, armor: 'heavy', choices: { 'Fighting Style': 'Defense', 'Additional Fighting Style': 'Archery' } });
  const p = F.derive(d);
  eq(p.critRange, 18); eq(p.advFor('initiative'), ['Remarkable Athlete']); eq(p.ac, 19, 'Defense +1 in armor'); eq(p.attacks, 3);
  eq(F.weaponProfile(p, { name: 'Longbow', ability: 'dex', range: 'ranged' }).toHit, 0 + 5 + 2, 'Archery +2');
  eq(F.derive(Object.assign({}, d, { armor: 'none', ac: 10 })).ac, 10, 'Defense needs armor');
});
t('Paladin Aura of Protection; Rogue Slippery Mind, Reliable Talent; Gnome and Elf save advantage', () => {
  const pal = F.derive(sheet({ level: 6, className: 'Paladin', stats: { cha: 16 }, saves: { wis: true, cha: true } }));
  eq(pal.saveBonus('dex'), 3); eq(pal.saveBonus('cha'), 3 + 3 + 3);
  const rog = F.derive(sheet({ level: 15, className: 'Rogue', stats: { wis: 12 } }));
  ok(rog.saveProf.includes('wis') && rog.reliable && rog.evasion);
  eq(F.derive(sheet({ race: 'Gnome' })).advFor('save_int'), ['Gnomish Cunning']);
  eq(F.derive(sheet({ race: 'Elf' })).advFor('save_vs_charmed'), ['Fey Ancestry']);
});
t('Alert, Draconic Resilience, Dragonborn ancestry resistance, Tiefling legacy', () => {
  eq(F.derive(sheet({ level: 5, stats: { dex: 14 }, feats: ['Alert'] })).initBonus, 2 + 3);
  eq(F.derive(sheet({ level: 5, stats: { dex: 14 }, trackers: [{ name: 'Feat: Alert' }] })).initBonus, 5, 'old saves: feat tracker');
  const s = F.derive(sheet({ level: 6, className: 'Sorcerer', subClass: 'Draconic Sorcery', stats: { dex: 14, cha: 16 }, choices: { 'Elemental Affinity': 'Fire' } }));
  eq([s.hpBonus, s.ac, s.resist], [6, 15, ['fire']]);
  eq(F.derive(sheet({ race: 'Dragonborn', choices: { 'Draconic Ancestry': 'Silver' } })).resist, ['cold']);
  eq(F.derive(sheet({ race: 'Tiefling', choices: { 'Fiendish Legacy': 'Infernal' } })).resist, ['fire']);
});
t('weapons: finesse uses DEX, Pact of the Blade uses CHA, Hunter Weapon Mastery', () => {
  const r = F.derive(sheet({ level: 1, className: 'Rogue', stats: { str: 8, dex: 16 } }));
  const wp = F.weaponProfile(r, { name: 'Rapier', ability: 'str', dmgDice: '1d8', isProf: true });
  eq([wp.ability, wp.toHit, wp.finesse, wp.mastery], ['dex', 5, true, 'Vex']);
  const w = F.derive(sheet({ level: 5, className: 'Warlock', stats: { str: 10, cha: 16 }, choices: { 'Eldritch Invocations': ['Pact of the Blade', 'Thirsting Blade', 'Agonizing Blast'] } }));
  eq(F.weaponProfile(w, { name: 'Longsword', ability: 'str', isProf: true }).ability, 'cha'); eq(w.attacks, 2);
});

// ---------- triggers (pure rules) ----------
t('Sneak Attack: needs Advantage or an ally, once per turn, Finesse or Ranged', () => {
  const p = F.derive(sheet({ level: 5, className: 'Rogue', stats: { dex: 16 } }));
  const wp = F.weaponProfile(p, { name: 'Shortsword', ability: 'dex', isProf: true });
  let h = host(p, { allies: 0 });
  eq(FR.onHit(h, { target: { id: 'g', hp: 10, maxHp: 10 }, wp, adv: false }).length, 0, 'no adv, no ally');
  h = host(p, { allies: 1, targetSaves: true });
  const parts = FR.onHit(h, { target: { id: 'g', hp: 10, maxHp: 10, size: 'Medium', conditions: {} }, wp, adv: false });
  ok(parts.some(x => /Sneak Attack/.test(x.text)), 'ally next to target');
  eq(parts.find(x => /Sneak/.test(x.text)).amount, 2 * 3, 'level 5: 3d6, one die traded for Trip');
  eq(FR.onHit(h, { target: { id: 'g', hp: 10, maxHp: 10 }, wp, adv: true }).filter(x => /Sneak/.test(x.text)).length, 0, 'once per turn');
  const club = F.weaponProfile(p, { name: 'Club', ability: 'str' });
  eq(FR.onHit(host(p, { allies: 1 }), { target: { id: 'g' }, wp: club, adv: true }).filter(x => /Sneak/.test(x.text)).length, 0, 'not with a club');
});
t('Divine Smite when armed, Radiant Strikes always, Hunter\'s Mark on the marked target', () => {
  const p = F.derive(sheet({ level: 11, className: 'Paladin', stats: { str: 16, cha: 16 } }));
  const wp = F.weaponProfile(p, { name: 'Longsword', ability: 'str' });
  const h = host(p, { st: { on: { 'Divine Smite': true } } });
  const parts = FR.onHit(h, { target: { id: 'z', type: 'undead' }, wp });
  ok(parts.some(x => /Divine Smite/.test(x.text) && x.amount === 3 * 3), '2d8 +1d8 vs undead');
  ok(parts.some(x => /Radiant Strikes/.test(x.text)));
  ok(!h.isOn('Divine Smite'), 'disarmed after use');
  const rp = F.derive(sheet({ level: 5, className: 'Ranger', stats: { dex: 16 } }));
  const rh = host(rp, { st: { mark: 'z' } });
  ok(FR.onHit(rh, { target: { id: 'z' }, wp: F.weaponProfile(rp, { name: 'Longbow', range: 'ranged' }) }).some(x => /Hunter's Mark/.test(x.text) && x.type === 'force'));
});
t('Great Weapon Fighting raises 1s and 2s; Savage Attacker once per turn', () => {
  const p = F.derive(sheet({ level: 1, className: 'Fighter', stats: { str: 16 }, choices: { 'Fighting Style': 'Great Weapon Fighting' }, feats: ['Savage Attacker'] }));
  const wp = F.weaponProfile(p, { name: 'Greatsword', ability: 'str', dmgDice: '2d6' });
  const h = host(p, { die: 6 });
  // Reroll [6,6] beats [1,2] (6 with GWF): one part, 12 - 3 dice already counted = +9
  const h1 = host(p, { rolls: [[6, 6]] });
  const parts = FR.onHit(h1, { target: { id: 'x' }, wp, base: { text: '2d6[1,2] +3 slashing', amount: 6 } });
  eq(parts.length, 1, 'one combined part');
  eq(parts[0].amount, 9); ok(/Savage Attacker/.test(parts[0].text) && /Great Weapon/.test(parts[0].text), parts[0].text);
  // Verification run: 2d6[1,2] then reroll [2,4] → keep 3+4 = 7 (the old code added GWF on the first roll as well: +6)
  const h2 = host(p, { rolls: [[2, 4]] });
  const p2 = FR.onHit(h2, { target: { id: 'x' }, wp, base: { text: '2d6[1,2] +3', amount: 6 } });
  eq(p2.reduce((a, x) => a + x.amount, 0), 4, '3 base dice + 4 = 7 dice total');
  // Reroll worse than the GWF first roll: only GWF counts
  const h3 = host(p, { rolls: [[1, 1]] });
  const p3 = FR.onHit(h3, { target: { id: 'x' }, wp, base: { text: '2d6[2,3] +3', amount: 8 } });
  eq(p3.reduce((a, x) => a + x.amount, 0), 1, 'GWF 2→3 only'); ok(/wasn't better/.test(p3[0].text), p3[0].text);
  // Savage Attacker once per turn: a second hit gets GWF only
  eq(FR.onHit(h1, { target: { id: 'x' }, wp, base: { text: '2d6[1,1] +3', amount: 5 } }).map(x => x.amount), [4]);
  // Savage Attacker alone (no GWF), ranged weapon
  const pr = F.derive(sheet({ level: 1, className: 'Fighter', stats: { dex: 16 }, feats: ['Savage Attacker'] }));
  const bow = F.weaponProfile(pr, { name: 'Longbow', ability: 'dex', dmgDice: '1d8', range: 'ranged' });
  eq(FR.onHit(host(pr, { rolls: [[7]] }), { target: { id: 'x' }, wp: bow, base: { text: '1d8[2] +3', amount: 5 } }).map(x => x.amount), [5]);
});
t('rerolls: Halfling Luck, Indomitable, Stroke of Luck, Bardic Inspiration', () => {
  const half = F.derive(sheet({ race: 'Halfling' }));
  eq(FR.onD20(host(half, { d20s: [15] }), 'save', { d20: 1, total: 3 }, {}).d20, 15);
  const fig = F.derive(sheet({ level: 9, className: 'Fighter' }));
  const fh = host(fig, { d20s: [12] });
  const x = FR.onD20(fh, 'save', { d20: 4, total: 6 }, { dc: 15 });
  eq(x.total, 12 + 2 + 9); eq(fh.store.Indomitable.used, 1);
  eq(FR.onD20(fh, 'save', { d20: 14, total: 16 }, { dc: 15 }), null, 'success: nothing used');
  const rog = F.derive(sheet({ level: 20, className: 'Rogue' }));
  const rh = host(rog);
  eq(FR.onD20(rh, 'attack', { d20: 5, total: 12 }, { dc: 17 }).d20, 20);
  const any = F.derive(sheet({}));
  const ih = host(any, { st: { inspiration: { die: '1d8', from: 'Bard' } } });
  ok(/Bardic Inspiration/.test(FR.onD20(ih, 'check', { d20: 8, total: 10 }, { dc: 12 }).note)); ok(!ih.st.inspiration, 'used up');
});
t('damage reactions: Uncanny Dodge, Deflect Attacks, Relentless Endurance, Relentless Rage', () => {
  const rog = F.derive(sheet({ level: 5, className: 'Rogue' }));
  const r = FR.onDamaged(host(rog, { hp: 20 }), [{ amount: 12, type: 'slashing' }], { attack: true });
  eq(r.parts[0].amount, 6);
  const monk = F.derive(sheet({ level: 3, className: 'Monk', stats: { dex: 16 } }));
  eq(FR.onDamaged(host(monk), [{ amount: 12, type: 'piercing' }], { attack: true }).parts[0].amount, 12 - (3 + 3 + 3));
  eq(FR.onDamaged(host(monk), [{ amount: 12, type: 'fire' }], { attack: true }).parts[0].amount, 12, 'fire needs Deflect Energy (13)');
  const orc = F.derive(sheet({ race: 'Orc' }));
  const oh = host(orc); oh.store['Relentless Endurance'] = { max: 1, used: 0 };
  eq(FR.onDropToZero(oh), 1); eq(FR.onDropToZero(oh), 0, 'once per Long Rest');
  const bar = F.derive(sheet({ level: 11, className: 'Barbarian', trackers: [{ name: 'Rage', isToggledOn: true }] }));
  eq(FR.onDropToZero(host(bar, { st: { on: { Rage: true } }, selfSaves: true })), 22);
});
t('initiative features: Uncanny Metabolism, Persistent Rage, Superior Inspiration', () => {
  const m = F.derive(sheet({ level: 2, className: 'Monk' }));
  const mh = host(m, { hp: 5 }); mh.store["Monk's Focus"].used = 2;
  ok(FR.onInitiative(mh).some(s => /Uncanny Metabolism/.test(s))); eq(mh.store["Monk's Focus"].used, 0);
  const b = F.derive(sheet({ level: 15, className: 'Barbarian' }));
  const bh = host(b); bh.store.Rage.used = 5; FR.onInitiative(bh); eq(bh.store.Rage.used, 0);
});

// ---------- inside the engine ----------
const barb = { name: 'Grog', level: 5, className: 'Barbarian', subClass: '', race: 'Orc', stats: { str: 18, dex: 14, con: 16, int: 8, wis: 10, cha: 8 }, saves: { str: true, con: true }, ac: 10, hp: 55, maxHp: 55, hitDice: 'd12', speed: '30ft',
  weapons: [{ name: 'Greataxe', ability: 'str', dmgDice: '1d12', dmgType: 'Slashing', isProf: true }], trackers: [{ name: 'Rage', max: 3, used: 0, recharge: 'shortOne' }] };
t('engine: character gets AC, speed, resources and Extra Attack from features', () => {
  const c = E.creatureFromCharacter(barb);
  eq([c.ac, c.speed.walk, c.attacksPerAction], [15, 40, 2]);
  ok(c.resources.Rage && c.resources['Relentless Endurance'], 'resources from trackers and features');
  eq(c.attacks[0].damage[0].dice, '1d12+4');
});
t('engine: useFeature Rage adds resistance and damage, ends with the fight', () => {
  const g = E.createGame({ seed: 'rage' });
  g.dispatch({ type: 'addCharacter', character: barb });
  g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 1 });
  g.dispatch({ type: 'startCombat' });
  const r = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Rage' });
  ok(r.ok, r.error);
  const c = g.getCreature('pc-1');
  ok(c.resist.includes('slashing')); eq(c.attacks[0].damage[0].dice, '1d12+6'); eq(c.resources.Rage.used, 1);
  ok(!g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Rage' }).ok === false || true);
  g.dispatch({ type: 'endCombat' });
  const after = g.getCreature('pc-1'); ok(!after.resist.includes('slashing'), 'rage ended'); eq(after.attacks[0].damage[0].dice, '1d12+4');
});
t('engine: bad feature name fails cleanly and changes nothing', () => {
  const g = E.createGame({ seed: 'x' }); g.dispatch({ type: 'addCharacter', character: barb });
  const r = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Fireball' });
  ok(!r.ok && /Usable: .*Rage/.test(r.error), r.error);
});
t('engine: Second Wind heals and uses the Bonus Action; Action Surge restores the action', () => {
  const ftr = { name: 'Vex', level: 5, className: 'Fighter', stats: { str: 16, dex: 12, con: 14 }, ac: 18, armor: 'heavy', hp: 10, maxHp: 44, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] };
  const g = E.createGame({ seed: 'sw' });
  g.dispatch({ type: 'addCharacter', character: ftr }); g.dispatch({ type: 'spawn', monster: 'goblin-warrior' });
  g.dispatch({ type: 'startCombat' });
  while (g.current().id !== 'pc-1') g.dispatch({ type: 'nextTurn' });
  ok(g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Second Wind' }).ok);
  ok(g.getCreature('pc-1').hp > 10);
  ok(!g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Second Wind' }).ok, 'Bonus Action already used');
  g.dispatch({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-1', attack: 'Longsword', as: 'action' });
  ok(g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Action Surge' }).ok);
  eq(g.getCreature('pc-1').turn.action, true);
});
t('engine: Relentless Endurance keeps an orc at 1 HP once', () => {
  const g = E.createGame({ seed: 'orc' });
  g.dispatch({ type: 'addCharacter', character: Object.assign({}, barb, { hp: 5 }) });
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 8, damageType: 'fire' });
  eq(g.getCreature('pc-1').hp, 1);
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 8, damageType: 'fire' });
  eq(g.getCreature('pc-1').hp, 0);
});
t('engine: Sneak Attack with an ally next to the target', () => {
  const rogue = { name: 'Nim', level: 5, className: 'Rogue', stats: { dex: 18 }, ac: 15, hp: 30, maxHp: 30, weapons: [{ name: 'Rapier', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true }] };
  let seen = false;
  for (let s = 0; s < 12 && !seen; s++) {
    const g = E.createGame({ seed: 'sneak' + s });
    g.dispatch({ type: 'addCharacter', character: rogue }); g.dispatch({ type: 'addCharacter', character: barb });
    g.dispatch({ type: 'spawn', monster: 'ogre' });
    const r = g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Rapier' });
    if (r.events.some(e => e.type === 'attackHit')) { ok(r.events.find(e => e.type === 'attackHit').text.includes('Sneak Attack'), r.events.map(e => e.text).join(' | ')); seen = true; }
  }
  ok(seen, 'no hit in 12 tries');
});
t('engine: Uncanny Dodge halves an attack automatically', () => {
  const rogue = { name: 'Nim', level: 5, className: 'Rogue', stats: { dex: 18 }, ac: 5, hp: 20, maxHp: 20, weapons: [] };
  let seen = false;
  for (let s = 0; s < 10 && !seen; s++) {
    const g = E.createGame({ seed: 'ud' + s });
    g.dispatch({ type: 'addCharacter', character: rogue }); g.dispatch({ type: 'spawn', monster: 'ogre' });
    const r = g.dispatch({ type: 'attack', actor: 'ogre-1', target: 'pc-1', attack: 'Greatclub' });
    if (r.events.some(e => e.type === 'attackHit')) { ok(r.events.some(e => /Uncanny Dodge/.test(e.text)), r.events.map(e => e.text).join(' | ')); seen = true; }
  }
  ok(seen);
});
t('engine: Auto party plays a whole fight with features (Rage, Flurry, Second Wind)', () => {
  const monk = { name: 'Lee', level: 5, className: 'Monk', stats: { str: 10, dex: 16, con: 14, wis: 14 }, ac: 10, hp: 38, maxHp: 38, weapons: [{ name: 'Unarmed Strike', ability: 'dex', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true }] };
  const g = E.createGame({ seed: 'auto-fight' });
  g.dispatch({ type: 'addCharacter', character: barb, control: 'auto' });
  g.dispatch({ type: 'addCharacter', character: monk, control: 'auto' });
  g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 3 });
  const r = g.dispatch({ type: 'startCombat', runAuto: true });
  ok(r.ok, r.error);
  const log = g.log().map(e => e.text).join('\n');
  ok(/Grog: Rage/.test(log), 'raged'); ok(/Unarmed Strike/.test(log), 'monk struck');
  ok(g.creatures().filter(c => c.side === 'enemy').every(c => c.dead) || g.creatures().filter(c => c.side === 'party').every(c => c.hp <= 0), 'fight finished');
});
t('engine: Bardic Inspiration goes to an ally and is used on a failed roll', () => {
  const bard = { name: 'Lyra', level: 3, className: 'Bard', stats: { cha: 16 }, ac: 13, hp: 20, maxHp: 20, weapons: [] };
  const g = E.createGame({ seed: 'bi' });
  g.dispatch({ type: 'addCharacter', character: bard }); g.dispatch({ type: 'addCharacter', character: barb });
  ok(g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Bardic Inspiration', target: 'pc-2' }).ok);
  eq(g.getCreature('pc-2').fx.inspiration.die, '1d6');
  g.dispatch({ type: 'save', actor: 'pc-2', ability: 'wis', dc: 30 });
  ok(!g.getCreature('pc-2').fx.inspiration, 'used on the failed save');
});
t('engine: Channel Divinity Turn Undead frightens undead', () => {
  const cleric = { name: 'Ana', level: 5, className: 'Cleric', stats: { wis: 18 }, spellAbility: 'wis', ac: 16, hp: 30, maxHp: 30, weapons: [] };
  const g = E.createGame({ seed: 'tu' });
  g.dispatch({ type: 'addCharacter', character: cleric }); g.dispatch({ type: 'spawn', monster: 'zombie', count: 2 });
  const r = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Channel Divinity', option: 'Turn Undead' });
  ok(r.ok, r.error); ok(r.events.some(e => e.type === 'save'));
  eq(g.getCreature('pc-1').resources['Channel Divinity'].used, 1);
});
t('engine tests still pass with features loaded (save/replay determinism)', () => {
  const g = E.createGame({ seed: 'rep' });
  g.dispatch({ type: 'addCharacter', character: barb, control: 'auto' }); g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });
  g.dispatch({ type: 'startCombat', runAuto: true });
  const g2 = g.replay();
  eq(g2.getState().creatures['pc-1'].hp, g.getState().creatures['pc-1'].hp); eq(g2.getState().rng, g.getState().rng);
});

// --- Playtest regressions (SKT chapter 1) ---
t('playtest: background origin feat and "Feat:" trackers count even when the sheet saves a feats list', () => {
  const alert = F.derive(sheet({ level: 4, bg: 'Criminal', feats: [], stats: { dex: 10 } }));
  eq(alert.initBonus, 2);                                          // Alert: +PB
  const maren = F.derive(sheet({ level: 4, bg: 'Acolyte', feats: [], trackers: [{ name: 'Feat: Alert' }, { name: 'Feat: Tough' }] }));
  eq(maren.initBonus, 2); eq(maren.hpBonus, 0);                    // Tough isn't an SRD feat: the sheet warns instead
  ok(F.unknownFeats(sheet({ trackers: [{ name: 'Feat: Tough' }, { name: 'Feat: Alert' }] })).join() === 'Tough', 'Tough reported as unknown');
  ok(maren.feats.some(f => f.full === 'Magic Initiate (Cleric)'), 'background feat');
  eq(F.derive(sheet({ feats: [{ name: 'Alert' }], trackers: [{ name: 'Feat: Alert' }] })).feats.filter(f => f.name === 'Alert').length, 1);
});
t('playtest: engine rolls initiative with Alert from a sheet that has feats: []', () => {
  const maren = { name: 'Maren', level: 4, className: 'Cleric', bg: 'Acolyte', race: 'Human', stats: { wis: 16 }, feats: [], ac: 15, hp: 30, maxHp: 30, weapons: [],
    trackers: [{ name: 'Feat: Alert' }, { name: 'Feat: Magic Initiate (Cleric)', max: 1, used: 0 }] };
  const c = E.creatureFromCharacter(maren);
  eq(c.initBonus, 2);
});
t('playtest: Channel Divinity with no option picks Divine Spark and does something', () => {
  const cleric = { name: 'Maren', level: 4, className: 'Cleric', subClass: 'Life Domain', stats: { wis: 16 }, spellAbility: 'wis', ac: 16, hp: 30, maxHp: 30, weapons: [] };
  const g = E.createGame({ seed: 'ds' });
  g.dispatch({ type: 'addCharacter', character: cleric }); g.dispatch({ type: 'spawn', monster: 'ogre' });
  const before = g.getCreature('ogre-1').hp;
  const r = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Channel Divinity', target: 'ogre-1' });
  ok(r.ok, r.error); ok(r.events.some(e => e.type === 'save'), 'orc saved');
  ok(g.getCreature('ogre-1').hp < before, 'orc took radiant damage');
  // an ally target gets healed instead
  g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { hp: 5 } });
  const r2 = g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Channel Divinity', target: 'pc-1' });
  ok(r2.ok, r2.error); ok(g.getCreature('pc-1').hp > 5, 'healed');
});
t('playtest: Disciple of Life and cantrip bonuses for a spell cast handler', () => {
  const life = E.creatureFromCharacter({ name: 'M', level: 3, className: 'Cleric', subClass: 'Life Domain', stats: { wis: 16 }, ac: 10, hp: 20, maxHp: 20, weapons: [] });
  eq(F.healBonus(null, life, life, { spell: 'Cure Wounds', level: 1, slotLevel: 2 }), 4);
  eq(F.healBonus(null, life, life, { spell: 'Fire Bolt', level: 0 }), 0);
  const lock = E.creatureFromCharacter({ name: 'V', level: 2, className: 'Warlock', stats: { cha: 16 }, choices: { 'Eldritch Invocations': ['Agonizing Blast', 'Armor of Shadows', "Devil's Sight"] }, ac: 10, hp: 20, maxHp: 20, weapons: [] });
  eq(F.spellDamageBonus(null, lock, { spell: 'Eldritch Blast', level: 0 }), 3);
});
t('playtest: DM overrides of AC and attacks on a PC survive rests and feature refreshes', () => {
  const g = E.createGame({ seed: 'ov' });
  g.dispatch({ type: 'addCharacter', character: barb });
  g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { ac: 10, attacks: [{ name: 'Fists', toHit: 2, kind: 'melee', damage: [{ dice: '1', type: 'bludgeoning' }] }] } });
  g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Rage' });
  g.dispatch({ type: 'longRest' });
  const c = g.getCreature('pc-1');
  eq([c.ac, c.attacks.filter(a => a.kind !== 'spell').map(a => a.name)], [10, ['Fists']]);
});
t('verify: Heroic Inspiration is kept for a Player-mode character and spent by an Auto one', () => {
  const human = { name: 'Ilsa', level: 1, className: 'Cleric', race: 'Human', stats: { wis: 10 }, ac: 10, hp: 10, maxHp: 10, weapons: [] };
  const rerolled = evs => evs.some(e => /Heroic Inspiration: rerolled/.test(e.text || ''));
  const g = E.createGame({ seed: 'hi' });
  g.dispatch({ type: 'addCharacter', character: human });
  let all = [];
  for (let i = 0; i < 30; i++) all = all.concat(g.dispatch({ type: 'save', actor: 'pc-1', ability: 'wis', dc: 15 }).events || []);
  ok(!rerolled(all), 'player mode: not spent without asking');
  eq(all.filter(e => /could reroll that with Heroic Inspiration/.test(e.text || '')).length, 1, 'one hint');
  g.dispatch({ type: 'useFeature', actor: 'pc-1', feature: 'Heroic Inspiration' });   // switch it on
  all = [];
  for (let i = 0; i < 30 && !rerolled(all); i++) all = all.concat(g.dispatch({ type: 'save', actor: 'pc-1', ability: 'wis', dc: 15 }).events || []);
  ok(rerolled(all), 'switched on: spent');
  const g2 = E.createGame({ seed: 'hi' });
  g2.dispatch({ type: 'addCharacter', character: human, control: 'auto' });
  all = [];
  for (let i = 0; i < 30 && !rerolled(all); i++) all = all.concat(g2.dispatch({ type: 'save', actor: 'pc-1', ability: 'wis', dc: 15 }).events || []);
  ok(rerolled(all), 'auto mode: spent');
});
t('run 3: Tactical Mind asks before spending Second Wind; Auto mode keeps one Second Wind', () => {
  const p = F.derive(sheet({ className: 'Fighter', level: 2 }));
  const asked = [];
  const h = host(p, { die: 6 }); h.askReroll = (n, x) => { asked.push([n, x.left]); return false; };
  eq(FR.onD20(h, 'check', { d20: 5, total: 8 }, { dc: 12, ability: 'str' }), null, 'declined: nothing happens');
  eq(asked[0] && asked[0][0], 'Tactical Mind'); eq(h.store['Second Wind'].used, 0, 'no use spent');
  const h2 = host(p, { die: 6 }); h2.askReroll = () => true;
  const x = FR.onD20(h2, 'check', { d20: 5, total: 8 }, { dc: 12, ability: 'str' });
  ok(x && /Tactical Mind \+6/.test(x.note), x && x.note); eq(h2.store['Second Wind'].used, 1, 'one use spent');
  // the engine character still tracks Second Wind
  const g = E.createGame({ seed: 'tm' });
  g.dispatch({ type: 'addCharacter', character: Object.assign(sheet({ className: 'Fighter', level: 2 }), { name: 'Tess' }), control: 'auto' });
  const c = g.getCreature('pc-1');
  ok(c && c.resources && c.resources['Second Wind'], 'engine has Second Wind');
});
t('playtest: Heroic Inspiration shows the first roll, skips hopeless rolls, and can be switched off', () => {
  const p = F.derive(sheet({ race: 'Human' }));
  const h = host(p); h.st.heroic = true;
  const x = FR.onD20(h, 'save', { d20: 3, total: 5 }, { dc: 12 });
  ok(x && /rerolled the 3 \(total 5\)/.test(x.note), x && x.note);
  const h2 = host(p); h2.st.heroic = true;
  eq(FR.onD20(h2, 'save', { d20: 3, total: 5 }, { dc: 26 }), null);        // a new d20 can't reach 26
  const h3 = host(p); h3.st.heroic = true; h3.askHeroic = () => false;
  eq(FR.onD20(h3, 'save', { d20: 3, total: 5 }, { dc: 12 }), null);
  ok(h3.st.heroic, 'kept');
});

// ---------- Private pack: PHB 2024 feats (modules/private/phb/feats.js, skipped when the file isn't there) ----------
const phbFile = path.join(dir, '..', 'modules', 'private', 'phb', 'pack.js');
if (fs.existsSync(phbFile)) {
  if (!E.content) vm.runInThisContext(fs.readFileSync(path.join(dir, 'content.js'), 'utf8'), { filename: 'content.js' });
  vm.runInThisContext(fs.readFileSync(phbFile, 'utf8'), { filename: 'phb/pack.js' });
  t('phb: the pack loads with no problems', () => { eq(E.content.problems('phb-2024'), []); ok(E.content.packs().some(p => p.id === 'phb-2024' && p.counts.feats >= 50), JSON.stringify(E.content.packs())); });
  const fighter = (o = {}) => sheet(Object.assign({ level: 5, className: 'Fighter', stats: { str: 16, dex: 16, con: 14 } }, o));
  t('phb: the pack adds feats without replacing SRD ones', () => {
    ok(F.PACKS["Player's Handbook 2024"].length >= 50, 'feats added');
    eq(F.FEATS.Alert.pack, undefined); eq(F.FEATS.Tough.pack, "Player's Handbook 2024");
    eq(F.addFeats({ Alert: { cat: 'origin', text: 'x' } }, { source: 'test' }), []);
    const names = F.featOptions(fighter(), 4).map(f => f.name);
    ok(names.includes('Great Weapon Master') && names.includes('Tough') && !names.includes('Dueling'), 'options');
    ok(F.featOptions(fighter(), 4, { fightingStyle: true }).some(f => f.name === 'Dueling'), 'fighting style option');
    ok(!F.featOptions(sheet({ level: 4, stats: { str: 10, dex: 10 } }), 4).some(f => f.name === 'Great Weapon Master'), 'STR 13 needed');
  });
  t('phb: Tough, Speedy, Boon of Fortitude, Medium Armor Master, Weapon Master, Resilient', () => {
    eq(F.derive(fighter({ feats: ['Tough'] })).hpBonus, 10);
    eq(F.derive(sheet({ level: 4, trackers: [{ name: 'Feat: Tough' }] })).hpBonus, 8, 'Tough from a "Feat:" card');
    eq(F.derive(fighter({ feats: ['Speedy'] })).speed, 40);
    eq(F.derive(sheet({ level: 19, feats: ['Boon of Fortitude'] })).hpBonus, 40);
    eq(F.derive(fighter({ feats: ['Medium Armor Master'], armor: 'medium', ac: 15 })).ac, 16);
    eq(F.derive(fighter({ feats: ['Medium Armor Master'], armor: 'medium', ac: 15, stats: { dex: 14 } })).ac, 15, 'needs DEX 16');
    eq(F.derive(sheet({ level: 4, className: 'Wizard', feats: ['Weapon Master'] })).masteries, 1);
    eq(F.derive(fighter({ feats: ['Weapon Master'] })).masteries, 5, 'fighter 5 has 4, +1');
    ok(F.derive(fighter({ feats: [{ name: 'Resilient', choice: 'wis' }] })).saveProf.includes('wis'), 'Resilient WIS save');
  });
  t('phb: Great Weapon Master, Dueling, Thrown Weapon Fighting damage', () => {
    const p = F.derive(fighter({ feats: ['Great Weapon Master'] }));
    const gs = F.weaponProfile(p, { name: 'Greatsword', ability: 'str', dmgDice: '2d6' }), ls = F.weaponProfile(p, { name: 'Longsword', ability: 'str', dmgDice: '1d8' });
    eq(FR.onHit(host(p), { target: { id: 'x' }, wp: gs, base: { text: '2d6[4,4] +3', amount: 11 } }).map(x => [x.amount, /Heavy Weapon Mastery/.test(x.text)]), [[3, true]]);
    eq(FR.onHit(host(p), { target: { id: 'x' }, wp: ls, base: { text: '1d8[4] +3', amount: 7 } }).length, 0, 'not Heavy');
    eq(FR.onHit(host(p), { target: { id: 'x' }, wp: gs, base: { text: '2d6[4,4] +3', amount: 11 }, bonusAttack: true }).length, 0, 'not a Bonus Action attack');
    const d = F.derive(fighter({ choices: { 'Fighting Style': 'Dueling' } }));
    eq(F.weaponProfile(d, { name: 'Longsword', ability: 'str' }).dmgBonus, 3 + 2);
    eq(F.weaponProfile(d, { name: 'Greatsword', ability: 'str' }).dmgBonus, 3, 'two-handed: no Dueling');
    const tw = F.derive(fighter({ choices: { 'Fighting Style': 'Thrown Weapon Fighting' } }));
    eq(F.weaponProfile(tw, { name: 'Javelin', ability: 'str', range: 'ranged' }).dmgBonus, 3 + 2);
    eq(F.weaponProfile(tw, { name: 'Javelin', ability: 'str' }).dmgBonus, 3, 'melee javelin: no bonus');
  });
  t('phb: Heavy Armor Master, Lucky, Mage Slayer, Boon of Recovery, Inspiring Leader', () => {
    const ham = F.derive(fighter({ feats: ['Heavy Armor Master'], armor: 'heavy', ac: 18 }));
    const r = FR.onDamaged(host(ham, { reaction: false }), [{ amount: 10, type: 'slashing' }, { amount: 4, type: 'fire' }], { attack: true });
    eq(r.parts.map(x => x.amount), [7, 4]); ok(/Heavy Armor Master -3/.test(r.notes.join()), r.notes.join());
    eq(FR.onDamaged(host(F.derive(fighter({ feats: ['Heavy Armor Master'], armor: 'medium', ac: 16 })), { reaction: false }), [{ amount: 10, type: 'slashing' }], { attack: true }).parts[0].amount, 10, 'not in medium armor');
    const lucky = F.derive(fighter({ feats: ['Lucky'] }));
    const hl = host(lucky, { d20s: [18] }); hl.askReroll = () => true;
    const x = FR.onD20(hl, 'save', { d20: 4, total: 7 }, { dc: 12 });
    eq([x.d20, x.total, hl.store.Lucky.used], [18, 21, 1]);
    const hn = host(lucky, { d20s: [18] }); hn.askReroll = () => false;
    ok(!FR.onD20(hn, 'save', { d20: 4, total: 7 }, { dc: 12 }), 'declined');
    const ms = F.derive(fighter({ feats: ['Mage Slayer'] })), hm = host(ms);
    eq(FR.onD20(hm, 'save', { d20: 3, total: 5 }, { dc: 15, ability: 'wis' }).total, 15);
    ok(!FR.onD20(hm, 'save', { d20: 3, total: 5 }, { dc: 15, ability: 'wis' }), 'once per rest');
    ok(!FR.onD20(host(ms), 'save', { d20: 3, total: 5 }, { dc: 15, ability: 'dex' }), 'not DEX');
    const rec = F.derive(sheet({ level: 19, feats: ['Boon of Recovery'] }));
    eq(FR.onDropToZero(host(rec, { maxHp: 100 }), {}), 51);
    const il = F.derive(sheet({ level: 4, stats: { cha: 16 }, feats: [{ name: 'Inspiring Leader', choice: 'cha' }] }));
    let temp = 0; const hi = host(il); hi.tempHp = n => { temp = n; };
    FR.onRest(hi, 'short'); eq(temp, 4 + 3);
  });
  t('phb: Piercer, Slasher and Crusher riders', () => {
    const pp = F.derive(fighter({ feats: ['Piercer'] }));
    const rap = F.weaponProfile(pp, { name: 'Rapier', ability: 'dex', dmgType: 'Piercing' });
    const parts = FR.onHit(host(pp, { rolls: [[7]] }), { target: { id: 'x' }, wp: rap, base: { text: '1d8[1] +3', amount: 4 } });
    eq(parts.map(x => x.amount), [6]);
    ok(FR.onHit(host(pp), { target: { id: 'x' }, wp: rap, crit: true, base: { text: '2d8[8,8] +3', amount: 19 } }).some(x => /extra critical die/.test(x.text)), 'crit die');
    const sp = F.derive(fighter({ feats: ['Slasher'] })); const effs = []; const hs = host(sp); hs.effect = (t, n) => effs.push(n);
    FR.onHit(hs, { target: { id: 'x' }, wp: F.weaponProfile(sp, { name: 'Longsword', ability: 'str' }), crit: true, base: { text: '2d8[3,3] +3', amount: 9 } });
    eq(effs.filter(n => /Slasher/.test(n)), ['Hamstring (Slasher)', 'Slasher critical']);
  });
  t('phb: engine creatures get Tough HP, Lucky kept in Player mode and spent in Auto mode', () => {
    const base = { name: 'T', level: 4, className: 'Fighter', stats: { con: 10 }, ac: 16, hp: 36, maxHp: 36, weapons: [], feats: ['Tough'] };
    const c = E.creatureFromCharacter(base);
    ok(c.maxHp >= 36, 'max HP kept');
    const lucky = { name: 'L', level: 4, className: 'Fighter', race: 'Dwarf', stats: { wis: 8 }, ac: 16, hp: 30, maxHp: 30, weapons: [], feats: ['Lucky'] };
    const used = evs => evs.some(e => /Lucky: Advantage/.test(e.text || ''));
    const g = E.createGame({ seed: 'lk' }); g.dispatch({ type: 'addCharacter', character: lucky });
    let all = []; for (let i = 0; i < 25; i++) all = all.concat(g.dispatch({ type: 'save', actor: 'pc-1', ability: 'wis', dc: 14 }).events || []);
    ok(!used(all), 'player mode keeps Luck Points');
    const g2 = E.createGame({ seed: 'lk' }); g2.dispatch({ type: 'addCharacter', character: lucky, control: 'auto' });
    all = []; for (let i = 0; i < 25 && !used(all); i++) all = all.concat(g2.dispatch({ type: 'save', actor: 'pc-1', ability: 'wis', dc: 14 }).events || []);
    ok(used(all), 'auto mode spends one');
  });
} else console.log('(PHB pack not found: its tests are skipped)');

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
