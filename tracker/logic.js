// Pure rules helpers for the mobile tracker: dice, modifiers, attacks, riders, damage.
// No DOM here, so tests/tracker.test.js can run it under node.
(function (root) {
  const ABILS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const SKILLS = { athletics:'str', acrobatics:'dex', sleight:'dex', stealth:'dex', arcana:'int', history:'int', investigation:'int', nature:'int', religion:'int', animal:'wis', insight:'wis', medicine:'wis', perception:'wis', survival:'wis', deception:'cha', intimidation:'cha', performance:'cha', persuasion:'cha' };
  const SKILL_NAMES = { athletics:'Athletics', acrobatics:'Acrobatics', sleight:'Sleight of Hand', stealth:'Stealth', arcana:'Arcana', history:'History', investigation:'Investigation', nature:'Nature', religion:'Religion', animal:'Animal Handling', insight:'Insight', medicine:'Medicine', perception:'Perception', survival:'Survival', deception:'Deception', intimidation:'Intimidation', performance:'Performance', persuasion:'Persuasion' };
  const CONDITIONS = ['blinded','charmed','deafened','frightened','grappled','incapacitated','invisible','paralyzed','petrified','poisoned','prone','restrained','stunned','unconscious'];

  const mod = score => Math.floor((Number(score) || 10) / 2) - 5;
  const sign = n => (n >= 0 ? '+' : '') + n;
  const level = c => Math.max(1, Math.min(20, parseInt(c.level, 10) || 1));
  const prof = c => Math.ceil(level(c) / 4) + 1;
  const abilMod = (c, a) => mod(c.stats && c.stats[a]);
  const saveBonus = (c, a) => abilMod(c, a) + (c.saves && c.saves[a] ? prof(c) : 0);
  const skillBonus = (c, s) => abilMod(c, SKILLS[s]) + (c.skills && c.skills[s] ? prof(c) : 0) + (c.expertise && c.expertise[s] ? prof(c) : 0);
  const attackBonus = (c, w) => abilMod(c, w.ability || 'str') + (w.isProf ? prof(c) : 0) + (Number(w.atkBonus) || 0);
  const damageMod = (c, w) => abilMod(c, w.ability || 'str') + (Number(w.dmgBonus) || 0);

  // Dice text with tokens: PB, LVL, HALFLVL (half level, rounded up) and STR..CHA (modifiers).
  // "HALFLVLd6" at level 5 -> "3d6"; "1d8+STR" with STR 17 -> "1d8+3".
  function resolveDice(expr, c) {
    const tok = { PB: prof(c), LVL: level(c), HALFLVL: Math.ceil(level(c) / 2) };
    ABILS.forEach(a => { tok[a.toUpperCase()] = abilMod(c, a); });
    return String(expr || '').toUpperCase().replace(/\s+/g, '')
      .replace(/HALFLVL|LVL|PB|STR|DEX|CON|INT|WIS|CHA/g, t => String(tok[t]))
      .replace(/\+-/g, '-').replace(/-\+/g, '-').replace(/--/g, '+').toLowerCase();
  }

  // "2d6+3-1d4" -> [{n:2,d:6,s:1},{k:3},{n:1,d:4,s:-1}]
  function parseDice(expr) {
    const terms = [];
    const re = /([+-]?)(\d*)d(\d+)|([+-]?)(\d+)/gi;
    let m;
    while ((m = re.exec(String(expr || '').replace(/\s+/g, '')))) {
      if (m[3]) terms.push({ n: m[2] === '' ? 1 : +m[2], d: +m[3], s: m[1] === '-' ? -1 : 1 });
      else terms.push({ k: (m[4] === '-' ? -1 : 1) * +m[5] });
    }
    return terms;
  }

  const d = (sides, rng = Math.random) => 1 + Math.floor(rng() * sides);

  // Roll dice text; crit doubles the dice, not the flat bonus.
  function roll(expr, { crit = false, rng = Math.random } = {}) {
    let total = 0; const parts = [];
    for (const t of parseDice(expr)) {
      if (t.k !== undefined) { total += t.k; parts.push(sign(t.k)); continue; }
      const n = t.n * (crit ? (+crit > 1 ? +crit : 2) : 1); const rolls = [];   // crit: true doubles the dice, a number multiplies them (Savor the Sting: 3)
      for (let i = 0; i < n; i++) rolls.push(d(t.d, rng));
      const sum = rolls.reduce((a, b) => a + b, 0) * t.s;
      total += sum; parts.push(`${t.s < 0 ? '-' : '+'}${n}d${t.d}[${rolls.join(',')}]`);
    }
    return { total: Math.max(0, total), text: parts.join(' ').replace(/^\+/, '') };
  }

  // Heroic Inspiration rerolls one die: the lowest die of a roll's text ("2d6[1,5] +3"), rolled again. Returns { text, total, was, now, d }
  // with the die replaced, or null when the text has no dice.
  function rerollWorst(r, rng = Math.random) {
    let best = null; const re = /([+-]?)(\d+)d(\d+)\[([\d,]+)\]/g; let m;
    while ((m = re.exec(r.text))) m[4].split(',').forEach((v, i) => { if (m[1] !== '-' && (!best || +v / +m[3] < best.v / best.d)) best = { v: +v, d: +m[3], at: m.index, i, m: m[0] }; });
    if (!best) return null;
    const now = d(best.d, rng), vals = /\[([\d,]+)\]/.exec(best.m)[1].split(','); vals[best.i] = now;
    return { total: Math.max(0, r.total + now - best.v), text: r.text.slice(0, best.at) + best.m.replace(/\[[\d,]+\]/, `[${vals.join(',')}]`) + r.text.slice(best.at + best.m.length), was: best.v, now, d: best.d };
  }
  const worstDie = r => { const x = rerollWorst(r, () => 0); return x && { v: x.was, d: x.d }; };
  // Empowered Spell: roll again up to n of a roll's dice, the ones under their average first (each once). Returns { total, text, n } (n: dice rolled again).
  function rerollLow(r, n, rng = Math.random, upTo) {   // upTo: only dice showing that or less (1: reroll the 1s)
    const dice = []; let m; const re = /([+-]?)(\d+)d(\d+)\[([\d,]+)\]/g;
    while ((m = re.exec(r.text))) if (m[1] !== '-') m[4].split(',').forEach((v, i) => dice.push({ at: m.index, i, v: +v, d: +m[3] }));
    const pick = dice.filter(x => (upTo != null ? x.v <= upTo : x.v < (x.d + 1) / 2)).sort((a, b) => a.v / a.d - b.v / b.d).slice(0, Math.max(0, n));
    let text = r.text, total = r.total;
    pick.sort((a, b) => b.at - a.at || b.i - a.i).forEach(x => { const end = text.indexOf(']', x.at) + 1, now = d(x.d, rng), seg = text.slice(x.at, end), vals = /\[([\d,]+)\]/.exec(seg)[1].split(','); vals[x.i] = now; total += now - x.v;
      const ns = seg.replace(/\[[\d,]+\]/, `[${vals.join(',')}]`); text = text.slice(0, x.at) + ns + text.slice(end); });
    return { total: Math.max(0, total), text, n: pick.length };
  }
  // Every die under min counts as min (Boon of Erupting Spellpower: 1s and 2s are 3s). Returns { total, text, n }.
  function floorDice(r, min) {
    let n = 0, total = r.total;
    const text = String(r.text).replace(/(\d+d(\d+)\[)([\d,]+)\]/g, (_, head, d, vs) => `${head}${vs.split(',').map(v => { if (+v < min && min <= +d) { n++; total += min - +v; return `${min}`; } return v; }).join(',')}]`);
    return { total, text, n };
  }
  // dieFloor effects labelled 'Hit Die' on a Hit Die rolled to heal: low dice count as the value (Bloodlust: 1s and 2s are 3s)
  const hdFloor = (r, fx) => (fx || []).filter(f => /hit di/i.test(f.label || '')).reduce((r, f) => { const x = floorDice(r, +f.value || 1); return x.n ? Object.assign({}, r, { total: x.total, text: `${x.text} (${f.src || 'floor'})` }) : r; }, r);
  // The dice roller: every die kept, so one can be rolled again. { dice: [{ d, s, v }], k, total, text }; total may go below 0.
  function diceRoll(expr, rng = Math.random) {
    const dice = [], ts = parseDice(expr); let k = 0;
    ts.forEach(t => { if (t.k !== undefined) k += t.k; else for (let i = 0; i < Math.min(t.n, 100); i++) dice.push({ d: t.d, s: t.s, v: d(t.d, rng) }); });
    return ts.length ? diceTotal({ expr: String(expr).replace(/\s+/g, ''), dice, k }) : null;
  }
  const diceTotal = r => Object.assign(r, { total: r.dice.reduce((a, x) => a + x.s * x.v, r.k),
    text: r.dice.map(x => `${x.s < 0 ? '-' : ''}d${x.d}:${x.v}`).join(' ') + (r.k ? ` ${sign(r.k)}` : '') });
  const reroll = (r, i, rng = Math.random) => { r.dice[i].v = d(r.dice[i].d, rng); r.rerolled = (r.rerolled || 0) + 1; return diceTotal(r); };

  // Text for "tell me what to roll": doubles dice on a crit.
  function diceLabel(expr, crit) {
    return parseDice(expr).map((t, i) => t.k !== undefined ? sign(t.k) : `${t.s < 0 ? '-' : (i ? '+' : '')}${t.n * (crit ? 2 : 1)}d${t.d}`)
      .join('').replace(/^\+/, '') || '0';
  }

  // adv: 'normal' | 'adv' | 'dis'
  function rollD20(bonus, adv = 'normal', rng = Math.random) {
    const a = d(20, rng), b = adv === 'normal' ? null : d(20, rng);
    const nat = b === null ? a : adv === 'adv' ? Math.max(a, b) : Math.min(a, b);
    return { nat, total: nat + bonus, rolls: b === null ? [a] : [a, b] };
  }

  // Attack result against an AC (ac may be null when there is no target).
  function attackOutcome(nat, total, ac, critRange = 20) {
    if (nat >= critRange) return 'crit';
    if (nat === 1) return 'miss';
    if (ac == null || ac === '') return 'hit?';
    return total >= Number(ac) ? 'hit' : 'miss';
  }

  // ---------- Riders: situational on-hit features (Sneak Attack, Divine Smite...) ----------
  // { id, name, ask, appliesTo: 'melee'|'ranged'|'any' (weapon)|'spell'|'all', limit: 'turn'|'short'|'long'|'none',
  //   pool?: uses per Long Rest on top of the limit (6 a day, once a turn), spent: how many of those are gone,
  //   options: [{ label, dice?, note? }], used: false }
  const RIDER_PRESETS = [
    { name: 'Sneak Attack', appliesTo: 'any', limit: 'turn', ask: 'Finesse or ranged weapon, and Advantage or an ally within 5 ft of the target?',
      options: [{ label: '+HALFLVLd6 damage', dice: 'HALFLVLd6' }] },
    { name: 'Divine Smite', appliesTo: 'melee', limit: 'turn', ask: "Spend a spell slot to smite (a Bonus Action)? The slot is marked for you, or your free Paladin's Smite cast is used first. +1d8 against a Fiend or Undead.",
      options: [1, 2, 3, 4, 5].map(n => ({ label: `Level ${n} slot: +${n + 1}d8`, dice: `${n + 1}d8`, slot: n, type: 'radiant' })) },
  ];

  // On-hit features the desktop engine resolves in its own combat code (found by their hook name on the sheet's profile).
  // dice: by class level. cost: a resource the rider spends. whenOn: only while that switch is on.
  const HOOK_RIDERS = {
    stunningStrike: { appliesTo: 'melee', cost: { res: "Monk's Focus", n: 1 }, options: [{ label: 'Stun', note: 'CON save (DC 8 + WIS + Proficiency Bonus) or Stunned until the start of your next turn. On a success its Speed is halved and the next attack against it has Advantage.' }] },
    // Improved Brutal Strike: two more effects at Barbarian 13 (min), and two different ones on one hit at 17 (multi); the dice count once (diceOnce)
    brutalStrike: { appliesTo: 'melee', multi: { 17: 2 }, diceOnce: true, options: [{ label: 'Forceful Blow', dice: { 9: '1d10', 17: '2d10' }, note: 'Push the target 15 ft; you can move half your Speed toward it.' }, { label: 'Hamstring Blow', dice: { 9: '1d10', 17: '2d10' }, note: "The target's Speed drops by 15 ft until the start of your next turn." },
      { label: 'Staggering Blow', min: 13, dice: { 9: '1d10', 17: '2d10' }, note: 'Disadvantage on its next saving throw, and it can\'t make Opportunity Attacks, until the start of your next turn.' }, { label: 'Sundering Blow', min: 13, dice: { 9: '1d10', 17: '2d10' }, note: 'The next attack roll another creature makes against it before the start of your next turn gets +5.' }] },
    radiantStrikes: { appliesTo: 'melee', limit: 'none', options: [{ label: 'Radiant', dice: '1d8' }] },
    divineStrike: { options: [{ label: 'Necrotic or Radiant', dice: { 7: '1d8', 14: '2d8' } }] },
    primalStrike: { options: [{ label: 'Cold, Fire, Lightning or Thunder', dice: { 7: '1d8', 15: '2d8' } }] },
    colossusSlayer: { options: [{ label: 'Target is missing HP', dice: '1d8' }] },
    frenzy: { appliesTo: 'melee', whenOn: 'Rage', options: [{ label: 'Frenzy', dice: { 3: '2d6', 9: '3d6', 16: '4d6' } }] },
    lifedrinker: { options: [{ label: 'Necrotic, Psychic or Radiant', dice: '1d6' }] },
  };

  const weaponKind = w => (String(w.range || 'melee').toLowerCase().startsWith('melee') ? 'melee' : 'ranged');

  // Riders that can trigger on a hit with this weapon right now.
  // w: a sheet weapon, or { spell: true } for a spell's damage.
  const ridersFor = (riders, w) => { const kind = w.spell ? 'spell' : weaponKind(w);
    return (riders || []).filter(r => !r.used && !(r.pool && (r.spent || 0) >= r.pool) && (r.appliesTo === 'all' || r.appliesTo === kind || (r.appliesTo === 'any' && kind !== 'spell')) && (!r.weapon || r.weapon === w.name)); };

  // Spend the chosen riders: anything limited is marked used until its reset.
  function spendRiders(riders, picks) {
    for (const p of picks) { const r = riders.find(x => x.id === p.id); if (!r) continue; if (r.limit !== 'none') r.used = true; if (r.pool) r.spent = (r.spent || 0) + 1; }
  }

  // when: 'turn' (End Turn), 'short' (short rest resets turn + short), 'long' (resets everything).
  function resetRiders(riders, when) {
    const order = { turn: ['turn'], short: ['turn', 'short'], long: ['turn', 'short', 'long'] }[when] || [];
    (riders || []).forEach(r => { if (order.includes(r.limit)) r.used = false; if (when === 'long') r.spent = 0; });
  }

  // Hit Point Dice by die size, one per class level: [{ die: 10, max: 2 }, { die: 8, max: 3 }]. dieOf(className) -> 6..12 or nothing.
  function hitDice(classes, dieOf, fallback) {
    const n = {};
    (classes || []).forEach(k => { const d = dieOf(k.className) || fallback; n[d] = (n[d] || 0) + (+k.level || 0); });
    return Object.keys(n).map(Number).sort((a, b) => b - a).map(d => ({ die: d, max: n[d] }));
  }

  // Damage text for a hit: the weapon's dice + modifier, then each picked rider's dice.
  // wp (optional): the engine's weapon profile, so features and magic items count: { dmgDice, dmgBonus, extraDamage }.
  function damageParts(c, w, picks, wp) {
    const m = wp ? wp.dmgBonus + (Number(w.dmgBonus) || 0) : damageMod(c, w);
    const parts = [{ label: w.name, dice: resolveDice((wp && wp.dmgDice) || w.dmgDice || '1d4', c) + (m ? sign(m) : '') }];
    for (const x of (wp && wp.extraDamage) || []) parts.push({ label: x.from || 'extra', dice: resolveDice(x.dice, c), type: x.type });
    for (const p of picks) if (p.dice) parts.push({ label: p.name, dice: resolveDice(p.dice, c), type: p.type });
    return parts;
  }

  // Cunning Strike: each picked effect (sneakCost) takes that many d6 off the Sneak Attack part; without Sneak Attack it does nothing.
  function cunning(parts, picks) {
    const cost = picks.reduce((n, x) => n + (+x.sneakCost || 0), 0), sa = parts.find(x => /^Sneak Attack/.test(x.label)); if (!cost || !sa) return parts;
    sa.dice = sa.dice.replace(/(\d+)d6/, (m, n) => `${Math.max(0, n - cost)}d6`).replace(/^0d6\+?/, '') || '0';
    return parts;
  }

  // Dice text times n: "1d4+1" x 3 -> "3d4+3" (Magic Missile darts, cantrips at higher levels).
  const times = (expr, n) => parseDice(expr).map((t, i) => t.k !== undefined ? sign(t.k * n) : `${t.s < 0 ? '-' : (i ? '+' : '')}${t.n * n}d${t.d}`).join('').replace(/^\+/, '');

  // One hit (or heal) of a spell from engine/spells.js, cast by a level-L caster with a slot of level `slot`.
  // Returns { dice, type, hits } where hits is how many separate attack rolls it makes (rays, beams).
  function spellDice(def, L, slot) {
    const tier = L >= 17 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1, up = def.upcast || {}, steps = Math.max(0, (slot || def.level) - def.level);
    const base = def.heal ? [def.heal] : def.damage || [];
    let dice = base.map(x => x.dice).join('+');
    if (!dice) return { dice: '', type: '', hits: 1 };
    if (def.cantripScale) dice = times(dice, tier);
    if (up.dice) { const n = Math.floor(steps / (up.per || 1)); if (n) dice += '+' + times(up.dice, n); }
    if (def.darts) dice = times(dice, def.darts + (up.darts || 0) * steps);
    return { dice, type: def.heal ? 'healing' : base[0].type || '', hits: def.cantripBeams ? tier : def.rays ? def.rays + steps : 1 };
  }

  // HP change on an enemy or the hero: temp HP soaks damage first.
  function applyDamage(target, amount) {
    let n = Math.max(0, Number(amount) || 0);
    const temp = Number(target.tempHp) || 0;
    const soak = Math.min(temp, n);
    target.tempHp = temp - soak; n -= soak;
    target.hp = Math.max(0, (Number(target.hp) || 0) - n);
    return target.hp;
  }
  const applyHeal = (target, amount) => {
    target.hp = Math.min(Number(target.maxHp) || 0, (Number(target.hp) || 0) + Math.max(0, Number(amount) || 0));
    return target.hp;
  };

  // A fresh enemy from an SRD monster (engine/monsters.js) or a custom name.
  function makeEnemy(mon, name, uid) {
    if (!mon) return { id: uid, name: name || 'Enemy', hp: 10, maxHp: 10, ac: 10, custom: true, notes: '' };
    return { id: uid, key: mon.key, name: name || mon.name, hp: mon.hp, maxHp: mon.hp, ac: mon.ac, notes: '' };
  }

  // A spell as cast (engine/spells.js SPEC): the option picked fills '$choice' (an "Acid/Cold" damage type is a choice too), effect
  // values keyed by slot ({2:5, 3:10}) take this slot's, 'mod' is the caster's spellcasting modifier. No pick: the options joined.
  const choiceOf = d => d && (d.choose || ((x => x && { key: 'Damage type', options: x.type.split('/') })((d.damage || []).find(x => /\//.test(x.type || '')))));
  const bySlot = (v, s) => { const ks = Object.keys(v).map(Number).sort((a, b) => a - b); let r = v[ks[0]]; ks.forEach(k => { if (s >= k) r = v[k]; }); return r; };
  function castDef(d, choice, slot, mod) {
    const cs = choiceOf(d); if (!d || !(cs || d.effect || d.onHit || d.summon)) return d;
    const pick = choice || (cs ? cs.options.join('/') : ''), slotted = v => v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).length && Object.keys(v).every(k => /^\d+$/.test(k));
    const sub = v => v === '$choice' ? pick : v === 'mod' && mod != null ? mod : Array.isArray(v) ? v.map(sub) : slotted(v) ? sub(bySlot(v, slot)) : v;
    return Object.assign({}, d, { damage: (d.damage || []).map(x => cs && (x.type === '$choice' || /\//.test(x.type || '')) ? Object.assign({}, x, { type: pick }) : x),
      effect: d.effect && Object.assign({}, d.effect, { mods: Object.fromEntries(Object.entries(d.effect.mods || {}).map(([k, v]) => [k, sub(v)])) }),
      onHit: d.onHit && Object.assign({}, d.onHit, { type: sub(d.onHit.type) }), summon: d.summon && Object.assign({}, d.summon, { count: sub(d.summon.count) || 1 }) });
  }

  // Damage after Resistance, Immunity and Vulnerability, part by part. def: { resist, immune, vuln } lists of damage types.
  // Resistance and Vulnerability to the same type cancel out.
  function adjustDamage(def, parts) {
    const has = (k, t) => [].concat(def[k] || []).some(x => { x = String(x).toLowerCase(); return x === t || x === 'all'; }), notes = [];
    const out = parts.map(x => {
      const t = String(x.type || '').toLowerCase(); let a = Math.max(0, Math.floor(+x.amount || 0)); const was = a;
      if (t && a) {
        const r = has('resist', t), v = has('vuln', t);
        if (has('immune', t)) { a = 0; notes.push(`immune to ${t} (${was} → 0)`); }
        else if (r && !v) { a = Math.floor(a / 2); notes.push(`resists ${t} (${was} → ${a})`); }
        else if (v && !r) { a *= 2; notes.push(`vulnerable to ${t} (${was} → ${a})`); }
      }
      return Object.assign({}, x, { type: t, amount: a });
    });
    return { parts: out, total: out.reduce((n, x) => n + x.amount, 0), notes };
  }
  // Does this creature resist, ignore or fear any of these damage types? (then the total is asked per type)
  const caresAbout = (def, types) => types.some(t => ['resist', 'immune', 'vuln'].some(k => [].concat(def[k] || []).some(x => String(x).toLowerCase() === String(t).toLowerCase() || x === 'all')));

  // ---------- monsters ----------
  // The damage a stat-block action deals: the parts without a condition, plus the conditional ones you ticked (o.extra: indexes);
  // o.alt swaps the first plain part for the alternative ("or 4d6 + 4 if it had Advantage", "2d4, or 1d4 if Bloodied").
  function foeDamage(a, o = {}) {
    const dm = (a.damage || []).map((d, i) => Object.assign({ i }, d)), base = dm.filter(d => !d.if), alt = dm.filter(d => d.if && d.alt);
    let out = base.slice();
    if (o.alt && alt.length) out = alt.concat(base.slice(1));
    return out.concat(dm.filter(d => d.if && !d.alt && (o.extra || []).includes(d.i)));
  }
  // A stat block's extra damage that only lands sometimes ("If ... the boar moved 20+ feet straight toward it ..., the target takes an
  // extra 3 (1d6) Piercing damage"; "While Poisoned, the target ... takes 21 (6d6) Poison damage at the start of each of its turns") but
  // came without its "if": marked, so it is a tick box instead of always rolled. Marks a monster once; returns it.
  function markIfs(m) {
    if (!m || m.ifsMarked) return m; m.ifsMarked = true;
    ['actions', 'bonusActions', 'reactions', 'legendaryActions'].forEach(sec => (m[sec] || []).forEach(a => (a.damage || []).forEach((d, i) => {
      if (!i || d.if || d.alt) return;
      const re = new RegExp('\\(' + reEsc(String(d.dice)).replace(/\\\+|-/g, x => ` ?${x} ?`) + '\\)'), s = String(a.text || '').split(/(?<=\.)\s+/).find(x => re.test(x)) || '';
      const w = /^(If|While)\b([^,]*),/.exec(s); if (!w) return;
      d.if = w[1] === 'If' ? w[2].trim() : `${w[2].trim()} (at the start of each of its turns)`;
    })));
    return m;
  }
  const hits = a => !!a && (a.toHit != null || !!a.save || !!(a.damage && a.damage.length));
  const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const NUM = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
  // A Multiattack as a list of action indexes, in order ("one Claws attack and one Tail attack" -> [Claws, Tail]); -1 = any attack.
  // Only the first option counts ("..., or it makes two Hurl Flame attacks" is offered as a swap in the dialog).
  function multiattack(m) {
    const acts = m.actions || [], ma = acts.find(a => a.name === 'Multiattack'); if (!ma) return [];
    const main = String(ma.text).split(/,? or (?:it|the \w+) (?:makes|uses)\b/i)[0];
    const plan = [], names = acts.map((a, i) => [a.name, i]).filter(([n]) => n !== 'Multiattack').sort((x, y) => y[0].length - x[0].length);
    let rest = main;
    for (const [n, i] of names) {
      const re = new RegExp(`\\b(one|two|three|four|five|six|\\d+|uses(?: either)?)\\s+(?:(?:of its|\\w+ )\\s*)?${reEsc(n)}\\b`, 'gi');
      rest = rest.replace(re, (all, k, at) => { const c = NUM[k.toLowerCase()] || +k || 1; for (let j = 0; j < c; j++) plan.push([at, i, /^uses/i.test(k)]); return ' '.repeat(all.length); });
    }
    // "N attacks, using A or B" (or "N other attacks") left after the named ones: that many free picks (-1), less the named attacks it counts (not a "uses X")
    const g = /\b(one|two|three|four|five|six|\d+) (other )?attacks\b/i.exec(rest), n = g ? NUM[g[1].toLowerCase()] || +g[1] : 0;
    const k = g ? (g[2] ? n : n - plan.filter(x => !x[2]).length) : plan.length ? 0 : ma.count || 0;
    for (let j = 0; j < k; j++) plan.push([g ? g.index : 0, -1]);
    plan.sort((x, y) => x[0] - y[0]).splice(0, plan.length, ...plan.map(x => x[1]));
    return plan;
  }
  // How many uses a limited entry has, and when they come back: { n, per: 'day'|'rest'|'recharge', min }.
  function foeLimit(a) {
    if (a.recharge != null && !/rest/i.test(a.tag || '')) return { n: 1, per: 'recharge', min: +a.recharge };
    if (/Recharge after a Short or Long Rest/i.test(a.tag || '')) return { n: 1, per: 'rest' };
    if (/Recharge after a Long Rest/i.test(a.tag || '')) return { n: 1, per: 'long' };
    const d = a.perDay || +((/(\d+)\/Day/i.exec(a.tag || '') || [])[1]); return d ? { n: d, per: 'day' } : null;
  }
  // A trait that keeps a foe up at 1 HP with no save ("takes 7 damage or less that would reduce it to 0 HP, ... reduced to 1 HP instead"): { most } or null
  const foeStayUp = t => !/saving throw|\bsave\b/i.test(t.text || '') && /\b(?:reduced|drops?) to 1 (?:HP|Hit Point)\b[^.]*\binstead\b/i.test(t.text || '')
    ? { most: +((/(\d+) damage or less/i.exec(t.text) || [])[1]) || Infinity } : null;
  // What an on-hit save deals: onHitSave.damage { dice, type } (half: onHitSave.half), or the text's "Failure: 10 (3d6) Poison damage. ... Success: Half damage."
  function ohsDamage(a) {
    const o = a.onHitSave; if (!o) return null; if (o.damage) return { dice: o.damage.dice, type: o.damage.type || '', half: !!o.half };
    const x = /Failure:\s*\d+\s*\((\d+d\d+(?:\s*[+-]\s*\d+)?)\)\s*(\w+) damage/i.exec(a.onHit || '');
    return x ? { dice: x[1].replace(/\s/g, ''), type: x[2].toLowerCase(), half: /Success:\s*Half damage/i.test(a.onHit) } : null;
  }
  // "Advantage on Intelligence, Wisdom, and CHA saves against magic" (no list: every save): the trait's name if it covers this save, else ''
  const ABIL_NAMES = { str: 'strength', dex: 'dexterity', con: 'constitution', int: 'intelligence', wis: 'wisdom', cha: 'charisma' };
  const foeMagicAdv = (m, ab) => (((m && m.traits) || []).find(t => { const x = /Advantage on ([\w ,]*?)\s*(?:saves|saving throws) against (?:spells|magic)/i.exec(t.text || '');
    return x && (!x[1].trim() || new RegExp(`\\b(${ab}|${ABIL_NAMES[ab]})\\b`, 'i').test(x[1])); }) || {}).name || '';
  const legendaryCost = a => +((/Costs (\d+) Actions/i.exec(`${a.name} ${a.text}`) || [])[1]) || 1;
  // "1/Day Each: Fireball, Fly" groups in a Spellcasting text: [{ label, n, spells }]. Commas inside parentheses stay in the spell
  // ("Shapechange (Beast or Humanoid form only, ...)"); the list ends at its sentence (a note or a merged action may follow).
  function castGroups(text) {
    const out = []; String(text || '').replace(/(At Will|(\d+)\/Day(?: Each)?):\s*([^]*?)(?=\s*(?:At Will|\d+\/Day)|$)/gi, (m, label, n, list) => {
      out.push({ label, n: +n || 0, spells: list.split(/\.\s+(?=[A-Z(])(?![^()]*\))/)[0].split(/,(?![^()]*\))/).map(x => x.trim().replace(/[.;]+$/, '')).filter(Boolean) }); return m; });
    return out;
  }
  // A monster's Proficiency Bonus: its stat block's, else from its Challenge Rating.
  const foePB = m => +m.pb || 2 + Math.floor((Math.max(1, String(m.cr).includes('/') ? 0 : +m.cr || 0) - 1) / 4);
  // A monster's spell save DC and spell attack: from its Spellcasting text, else 8 + PB + the ability the text names (to hit: DC - 8).
  function foeCasting(m, a) {
    const t = String((a && a.text) || ''), ab = /\b(Intelligence|Wisdom|Charisma)\b/.exec(t), k = ab ? ab[1].slice(0, 3).toLowerCase() : 'cha';
    const dc = +((/spell save DC (\d+)/i.exec(t) || /\bDC (\d+)/.exec(t) || [])[1]) || 8 + foePB(m) + mod((m.abilities || {})[k]), hit = (/([+-]\d+) to hit/i.exec(t) || [])[1];
    return { dc, hit: hit != null ? +hit : dc - 8 };
  }
  // "Shatter (level 3 version)", "(6th-level version)", "as a 5th-level spell": the slot level it is cast at, or 0.
  const castLevel = s => +(/level (\d) version|(\d)(?:st|nd|rd|th)[- ]level|at (\d)(?:st|nd|rd|th) level/i.exec(s || '') || []).slice(1).find(Boolean) || 0;
  // What a non-attack entry points to ("makes one Rend attack", "uses Spellcasting to cast Fear", "makes one weapon attack"):
  // { spell } a spell it casts, { i } an action of the same creature (-1: any of its attacks), or null.
  function foeRef(m, a) {
    const t = String((a && a.text) || ''), acts = m.actions || [];
    const sp = /\b(?:to cast|casts?) (?:the )?([A-Z][\w'’/-]*(?: (?:of|the|to|from|[A-Z][\w'’/-]*))*(?: \([^)]*\))?)/.exec(t);
    if (sp) return { spell: sp[1].replace(/ (?:of|the|to|from)$/, '') };
    const named = acts.map((x, i) => [x.name, i]).filter(([n, i]) => n !== 'Multiattack' && hits(acts[i])).sort((x, y) => y[0].length - x[0].length)
      .find(([n]) => new RegExp(`\\b(?:makes?|uses?)\\b[^.]*?\\b${reEsc(n)}\\b`, 'i').test(t));
    if (named) return { i: named[1] };
    return /\bmakes? (?:one|an?) (?:\w+ )?attack\b/i.test(t) && acts.some(hits) ? { i: -1 } : null;
  }
  // Traits that add damage to its hits (Sneak Attack, Martial Advantage, Dark Advantage...), offered as ticks on its attacks: [{ i, name, dice, type, once }].
  const foeExtras = (m, a) => !a || a.toHit == null ? [] : ((m && m.traits) || []).map((t, i) => { const x = /\bextra \d+ \((\d+d\d+(?: ?[+-] ?\d+)?)\)(?: (\w+))? damage/i.exec(t.text || '');
    return x && { i, name: t.name, dice: x[1].replace(/\s/g, ''), type: (x[2] || ((a.damage || [])[0] || {}).type || '').toLowerCase(), once: /once per turn|first time/i.test(t.text) }; }).filter(Boolean);
  // A reaction that adds to its AC against a hit (Parry, Warp Reality, Shield): { name, n, melee } (melee: only against melee attacks).
  function foeParry(m) {
    for (const r of (m && m.reactions) || []) { const t = String(r.text || ''); if (/wearer|another creature/i.test(t)) continue;
      const x = /adds (\d+) to (?:its|his|her|their) AC|\+(\d+) (?:bonus )?(?:to (?:its )?)?AC/i.exec(t) || (/\bcasts? Shield\b/i.test(t) && [0, 5]);
      if (x) return { name: r.name, n: +(x[1] || x[2]), melee: /melee/i.test(t) && !/ranged/i.test(t) }; }
    return null;
  }

  // A reaction that cuts the damage of an attack that hits it (Uncanny Dodge, "reduces the damage it takes from an attack to 0",
  // "reduce the damage by 11 (2d6+4)"): { i, name, cut: 'half' | 'zero' | dice, melee } (melee: only against melee attacks).
  function foeWard(m) {
    let out = null;
    ((m && m.reactions) || []).some((r, i) => { const t = String(r.text || ''); if (/wearer|another creature|an ally/i.test(t) || !/\battack\b/i.test(t)) return false;
      const cut = /\bhalves? (?:the|that)(?: attack's)? damage/i.test(t) ? 'half' : /damage[^.]*\bto 0\b/i.test(t) ? 'zero' : ((/reduces? the damage[^.]*?\((\d+d\d+(?: ?[+-] ?\d+)?)\)/i.exec(t) || [])[1] || '').replace(/\s/g, '');
      if (cut) out = { i, name: r.name, cut, melee: /\bmelee attack\b/i.test(t) && !/ranged/i.test(t) };
      return !!out; });
    return out;
  }

  // ---------- combat (SRD 5.2.1): initiative order, and on each turn one action, one Bonus Action and movement up to its Speed;
  // one Reaction, back at the start of its turn. A creature's turn: { action, extra, bonus, reaction, attacks, attacked, moved, dash }.
  const freshTurn = () => ({ action: 0, extra: 0, bonus: 0, reaction: 0, attacks: 0, attacked: 0, moved: 0, dash: 0 });
  const TURN_NAMES = { action: 'action', bonus: 'Bonus Action', reaction: 'Reaction' };
  const NO_ACTS = ['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'];   // each has the Incapacitated condition
  const NO_MOVE = ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'];     // Speed 0
  // Spend one of them. o: { mine (its own turn), conds }. Off its turn an action is its Reaction (a readied action, an Opportunity Attack).
  // kind 'magic' is an action; anything else ('free', none) costs nothing. Returns { ok, kind } or { ok: false, why }.
  function spendTurn(t, kind, o = {}) {
    if (kind === 'magic') kind = 'action';
    if (!TURN_NAMES[kind]) return { ok: true, kind: '' };
    const k = NO_ACTS.find(x => (o.conds || {})[x]); if (k) return { ok: false, why: `it is ${k[0].toUpperCase() + k.slice(1)}, so it can't take actions or Reactions` };
    if (!o.mine && kind === 'bonus') return { ok: false, why: 'a Bonus Action is taken on its own turn' };
    if (!o.mine) kind = 'reaction';
    if ((+t[kind] || 0) >= (kind === 'action' ? 1 + (+t.extra || 0) : kind === 'reaction' ? 1 + (+t.xr || 0) : 1)) return { ok: false, why: kind === 'reaction' ? 'its Reaction is used until the start of its next turn' : `its ${TURN_NAMES[kind]} is used this turn` };
    t[kind] = (+t[kind] || 0) + 1; return { ok: true, kind };
  }
  // One weapon attack: the next attack of the Attack action it took (n attacks with Extra Attack), else a new Attack action; once that
  // is spent, a Light weapon attacks once more as a Bonus Action (o.light). Off its turn: an Opportunity Attack, its Reaction.
  function spendAttack(t, n, o = {}) {
    const k = NO_ACTS.find(x => (o.conds || {})[x]); if (k) return spendTurn(t, 'action', o);
    if (+t.freeAtk > 0) { t.freeAtk--; return { ok: true, kind: 'attack' }; }   // an attack a feature gave (Battle Magic, a Reaction's attack)
    if (o.mine && +t.attacks > 0) { t.attacks--; return { ok: true, kind: 'attack' }; }
    if (o.mine && o.light && +t.attacked && (+t.action || 0) >= 1 + (+t.extra || 0) && !+t.bonus) { t.bonus = 1; return { ok: true, kind: 'bonus' }; }
    const r = spendTurn(t, 'action', o); if (r.ok && r.kind === 'action') { t.attacks = Math.max(0, (+n || 1) - 1); t.attacked = 1; }
    return r;
  }
  // Initiative order, highest first; a creature with no roll yet goes last. xs: [{ k, init }]
  const turnOrder = xs => xs.map((x, i) => [x, i]).sort((a, b) => (b[0].init == null ? -99 : +b[0].init) - (a[0].init == null ? -99 : +a[0].init) || a[1] - b[1]).map(a => a[0]);
  // Who acts after cur (a key): { next, wrapped (a new round) }; skip(x): passed over (a defeated enemy, no roll yet).
  function nextTurn(order, cur, skip = () => false) {
    let i = order.findIndex(x => x.k === cur), wrapped = false;
    for (let n = 0; n < order.length; n++) { i++; if (i >= order.length) { i = 0; wrapped = true; } if (!skip(order[i])) return { next: order[i], wrapped }; }
    return { next: null, wrapped };
  }

  // ---------- journal: story lines and log lines by in-game day, as Markdown (Obsidian-friendly) ----------
  // A log line is HTML the app wrote: <br> becomes a new line, tags go, entities are decoded.
  const htmlText = h => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
  // j: { days: { [day]: { title } }, entries: [{ day, kind: 'story'|'mech', text }] }. days: which days to write (all when left out).
  // Story is plain paragraphs; a run of log lines is one paragraph of italic lines.
  function journalMarkdown(j, days, party = []) {
    const all = [...new Set((j.entries || []).map(e => e.day))].sort((a, b) => a - b);
    const out = [];
    (days || all).forEach(d => {
      const info = (j.days || {})[d] || {}, list = (j.entries || []).filter(e => e.day === d);
      out.push(`# Day ${d}${info.title ? `: ${info.title}` : ''}`, '');
      let run = [];
      const flush = () => { if (run.length) { out.push(run.join('  \n'), ''); run = []; } };
      list.forEach(e => {
        const t = e.kind === 'story' ? String(e.text || '').trim() : htmlText(e.text); if (!t) return;
        if (e.kind === 'story') { flush(); out.push(t, ''); }
        else t.split('\n').map(x => x.trim()).filter(Boolean).forEach(x => run.push(`*${x.replace(/\*/g, '\\*')}*`));
      });
      flush();
    });
    const names = party.filter(Boolean);
    const head = names.length ? ['---', 'party:', ...names.map(n => `  - "[[${String(n).replace(/"/g, '\\"')}]]"`), '---', ''] : [];
    return [...head, ...out].join('\n').replace(/\n+$/, '\n');
  }

  // Conditions with a source: ch.condFx = [{ id, k, src, rounds, dc, abil }]; ch.conditions[k] stays the on/off flag the rules read.
  // Several sources can hold one condition; it goes when the last one ends.
  function condAdd(ch, e) {
    const x = { id: Date.now() + Math.floor(Math.random() * 1e6), k: e.k, src: e.src || '', rounds: +e.rounds || 0, dc: +e.dc || 0, abil: e.abil || '' };
    (ch.condFx = ch.condFx || []).push(x); (ch.conditions = ch.conditions || {})[e.k] = true; return x;
  }
  function condDrop(ch, test) {
    const gone = (ch.condFx || []).filter(test); ch.condFx = (ch.condFx || []).filter(x => !test(x));
    gone.forEach(x => { if (!ch.condFx.some(y => y.k === x.k) && ch.conditions) delete ch.conditions[x.k]; }); return gone;
  }
  // End of the creature's turn: each entry with a save rolls it (save(abil, dc) → true, false, or null when the player rolls);
  // entries with rounds count one down. Returns note lines.
  function condTick(ch, save) {
    const notes = [];
    (ch.condFx || []).slice().forEach(x => {
      if (!(ch.conditions || {})[x.k]) return condDrop(ch, y => y === x);   // turned off by hand
      const from = x.src ? ` (${x.src})` : '';
      if (x.dc && x.abil) { const r = save(x.abil, x.dc, x);
        if (r === true) { condDrop(ch, y => y === x); return notes.push(`${x.k}${from} ends: save made`); }
        notes.push(r === false ? `${x.k}${from} goes on: save failed` : `roll a ${x.abil.toUpperCase()} save, DC ${x.dc}, against ${x.k}${from}; tap ✕ on it if you make it`); }
      if (x.rounds) { x.rounds--; if (!x.rounds) { condDrop(ch, y => y === x); notes.push(`${x.k}${from} ends`); } }
    });
    return notes;
  }

  // House rule (the app's own table, not from a rulebook): what a defeat costs when you choose not to die.
  const DEFEAT = ['You wake hours later where you fell, with 1 level of Exhaustion and your coin gone.', 'You are taken prisoner. You wake bound, without your weapons.',
    'A stranger drags you to safety. You owe them a favour, and they know it.', 'You are left for dead. You wake at dawn with a scar and 1 level of Exhaustion.',
    'Your enemies take one item you value and leave you alive as a warning.', 'You wake somewhere you do not know. A day has passed, and whatever you were chasing is a day ahead.'];

  // What a monster leans toward this turn, in words: plan from the Solo engine's monsterTurn. The app knows no distances, so it names no
  // attack, target or move: the player picks what fits the table. ranged: the engine's pick was a ranged attack. weakest: the name of the hero worst hurt.
  function leaning(plan, ranged, weakest) {
    const w = plan.why || '';
    if (plan.action === 'flee') return 'It wants to flee.';
    if (plan.action === 'surrender') return 'It wants to surrender.';
    if (plan.action === 'dodge') return 'Defensive this turn: it Dodges or backs off rather than attack.';
    if (plan.action === 'hold') return plan.stalk ? 'It keeps its distance and watches for weakness: no attack this turn unless you force one.' : 'It holds back this turn.';
    if (plan.action === 'help') return 'It sets up an ally (a shove or the Help action) rather than attack, if an ally is close enough.';
    const how = /hit and run/.test(w) ? 'Hit and run: it strikes, then tries to get clear.'
      : ranged || /back|distance|cover|fires/.test(w) ? 'It hangs back: it would rather shoot than close, if it has the room and a ranged attack.'
      : /powerful|all-out|enraged|fearless/.test(w) ? 'It presses the attack, all out: its strongest option from where it stands.'
      : /secondary/.test(w) ? 'It attacks, but holds its best in reserve.' : 'It attacks.';
    return how + (/weakest/.test(w) && weakest ? ` It goes for ${weakest} if it can reach them.` : '') + (plan.nonlethal ? ' It wants you alive: it knocks out rather than kills.' : '');
  }

  // Solo balance: advice before a fight, never a block. party: [{ name, level, hp, maxHp }]; foes: stat blocks (cr, actions) still standing.
  // diff: the rules' encounterDifficulty(levels, crs). Returns lines to show.
  const crNum = cr => { const x = String(cr == null ? 0 : cr).split('/'); return x[1] ? +x[0] / +x[1] : +x[0] || 0; };
  const actAvg = a => (a.damage || []).filter(d => !d.if).reduce((n, d) => n + (+d.avg || 0), 0);
  function roundDamage(m) {   // average damage if everything hits: its Multiattack, or its best single action
    const acts = m.actions || [], best = Math.max(0, ...acts.map(actAvg)), plan = multiattack(m);
    return Math.max(best, plan.reduce((n, i) => n + (i < 0 ? best : actAvg(acts[i] || {})), 0));
  }
  function balanceWarnings(party, foes, diff) {
    const out = [], up = party.filter(h => h.hp > 0); if (!foes.length || !up.length) return out;
    const top = Math.max(...foes.map(m => crNum(m.cr))), lvl = Math.max(...up.map(h => +h.level || 1)), small = up.length <= 2;
    if (diff && diff.rating === 'Beyond High') out.push(`Beyond High: ${diff.xp} XP against a High budget of ${diff.budget.high}.`);
    else if (diff && diff.rating === 'High' && small) out.push('High difficulty with one or two heroes: a few bad rolls can end it.');
    if (foes.length >= up.length * 2 && foes.length > 2) out.push(`Outnumbered ${foes.length} to ${up.length}: they act ${foes.length} times a round to your ${up.length}.`);
    if (small && top > lvl) out.push(`A CR ${top} creature against level ${lvl}: its numbers assume a party of four.`);
    const weak = up.slice().sort((a, b) => a.hp - b.hp)[0], hit = foes.map(m => [m, roundDamage(m)]).sort((a, b) => b[1] - a[1])[0];
    if (hit[1] >= weak.hp + weak.maxHp) out.push(`${hit[0].name} averages ${hit[1]} damage a round: enough to kill ${weak.name} outright (${weak.hp} HP, maximum ${weak.maxHp}).`);
    else if (hit[1] >= weak.hp) out.push(`${hit[0].name} averages ${hit[1]} damage a round if it all hits: enough to drop ${weak.name} (${weak.hp} HP) in one turn.`);
    const lock = ['paralyzed', 'stunned', 'petrified', 'unconscious', 'incapacitated'], m = up.length === 1 && foes.find(f => (f.actions || []).some(x => lock.some(k => new RegExp(k, 'i').test(x.text || ''))));
    if (m) out.push(`${m.name} can take you out of the fight with one failed save, and no one is there to help.`);
    return out;
  }

  // The SRD 5.2 example traps. Values are per level band [1-4, 5-10, 11-16, 17-20]; one value means it does not scale.
  // save: { abil, dc }; dmg: [[dice per band, type]]; half: half damage on a save; darts: 1d3 hits; cond: [condition, note]; min: first band it exists at.
  const TRAPS = [
    { name: 'Collapsing Roof', trigger: 'a creature crosses a trip wire', save: { abil: 'dex', dc: [13, 15, 17, 19] }, dmg: [[['2d10', '4d10', '10d10', '18d10'], 'bludgeoning']], half: true, after: 'The rubble is Difficult Terrain.',
      detect: [['perception', 11, 'spot the trip wire and the unstable ceiling (Search)']], disarm: 'Once spotted, the wire can be cut or stepped over with no check.' },
    { name: 'Falling Net', trigger: 'a creature crosses a trip wire', save: { abil: 'dex', dc: [10, 12, 14, 16] }, cond: ['restrained', 'an action and a Strength (Athletics) check against the same DC frees you or a creature in reach'],
      detect: [['perception', 11, 'spot the trip wire and the net (Search)']], disarm: 'Once spotted, the wire can be cut or stepped over with no check.' },
    { name: 'Fire-Casting Statue', trigger: 'a creature steps on a pressure plate', save: { abil: 'dex', dc: [15] }, dmg: [[['2d10', '4d10', '10d10', '18d10'], 'fire']], half: true, after: 'A Cone from the statue (15, 30, 60 or 120 ft by level). It resets at the start of the next turn.',
      detect: [['perception', 10, 'find the glyph on the statue, within 5 ft (Search)'], ['arcana', 15, 'learn the glyph means fire (Study)'], ['perception', 15, 'spot the pressure plate (Search)']], disarm: 'An action with a sharp tool defaces the glyph. An Iron Spike under the plate stops it triggering.' },
    { name: 'Hidden Pit', trigger: 'a creature steps on the lid', dmg: [[['1d6', '3d6', '6d6', '12d6'], 'bludgeoning']], after: 'The pit is 10, 30, 60 or 120 ft deep by level. Getting out takes a Climb Speed, climbing gear or magic.',
      detect: [['investigation', 15, 'detect the pit (Study)']], disarm: 'An Iron Spike wedged under the lid, or Arcane Lock, keeps it shut.' },
    { name: 'Poisoned Darts', trigger: 'a creature steps on a pressure plate', save: { abil: 'dex', dc: [13] }, dmg: [[['1d6', '2d6', '4d6', '7d6'], 'poison']], darts: true, after: 'It resets at the start of the next turn, up to three times.',
      detect: [['perception', 15, 'spot the holes in the wall (Search)'], ['perception', 15, 'spot the pressure plate (Search)']], disarm: 'Plugging the holes stops the darts. An Iron Spike under the plate stops it triggering.' },
    { name: 'Poisoned Needle', trigger: 'a creature opens the lock without its key, or fails to disarm it', save: { abil: 'con', dc: [11, 13, 15, 17] }, dmg: [[['1d10', '2d10', '4d10', '10d10'], 'poison']], half: true, cond: ['poisoned', 'for 1 hour'],
      detect: [['perception', 15, 'spot the needle (Search)'], ['sleight', 15, 'disarm it as an action: a failure springs the trap']], disarm: 'Knock or similar magic opens the lock safely.' },
    { name: 'Rolling Stone', min: 2, trigger: 'a creature steps on a hidden pressure plate', save: { abil: 'dex', dc: [15] }, dmg: [[['10d10'], 'bludgeoning']], cond: ['prone', ''], after: 'The stone rolls Initiative at +8 and moves 60 ft a turn until it hits a wall.',
      detect: [['investigation', 15, 'work out what the plate does (Study)'], ['athletics', 20, 'slow the stone by 15 ft as an action; at 0 it stops']], disarm: 'An Iron Spike under the plate stops it triggering. The stone: AC 17, 100 HP, Damage Threshold 10.' },
    { name: 'Spiked Pit', trigger: 'a creature steps on the lid', dmg: [[['1d6', '3d6', '6d6', '12d6'], 'bludgeoning'], [['2d8', '3d8', '8d8', '13d8'], 'piercing']], after: 'The pit is 10, 30, 60 or 120 ft deep by level. Getting out takes a Climb Speed, climbing gear or magic.',
      detect: [['investigation', 15, 'detect the pit (Study)']], disarm: 'An Iron Spike wedged under the lid, or Arcane Lock, keeps it shut.' }];
  const band = lvl => lvl >= 17 ? 3 : lvl >= 11 ? 2 : lvl >= 5 ? 1 : 0, at = (xs, b) => xs[Math.min(b, xs.length - 1)];
  // A trap at a level: { dc, parts: [{ dice, type }] }.
  const trapAt = (tr, lvl) => ({ dc: tr.save ? at(tr.save.dc, band(lvl)) : 0, parts: (tr.dmg || []).map(([d, type]) => ({ dice: at(d, band(lvl)), type })) });
  const trapsFor = lvl => TRAPS.filter(t => band(lvl) >= (t.min || 0));

  // The checks a line of text asks for ("DC 12 Athletics check", "DC 13 Intelligence check", "DC 15 Wisdom (Perception)"): [{ k, dc, label }],
  // k a skill key or an ability key. Saves are left out: they are not the hero's choice to roll here.
  function checksIn(text) {
    const out = [], names = Object.entries(SKILL_NAMES).map(([k, n]) => [k, n]).concat(ABILS.map(a => [a, { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' }[a]]));
    String(text || '').replace(/DC (\d+) ([A-Z][a-z]+(?: of Hand| Handling)?)(?: \(([A-Z][a-z]+(?: of Hand| Handling)?)\))?(?! sav)/g, (all, dc, a, b) => {
      const hit = names.find(([, n]) => n.toLowerCase() === String(b || a).toLowerCase()); if (hit) out.push({ k: hit[0], dc: +dc, label: `${hit[1]} DC ${dc}` }); return all; });
    return out;
  }

  // The 2024 Influence action. The DC is 15 or the creature's Intelligence score, whichever is higher; an oracle's
  // Yes / Maybe / No about whether it will do as asked reads as Willing / Hesitant / Unwilling.
  const influenceDC = int => Math.max(15, parseInt(int, 10) || 0);
  const willingness = answer => /yes/i.test(answer) ? 'Willing: it does as you ask, no check.' : /no/i.test(answer) ? 'Unwilling: it will not, whatever you roll.' : 'Hesitant: make an Influence check.';

  // The campaign clock: a day and an hour of that day (8 when a save has none yet). Hours may run past midnight.
  const clockAdd = (c, hours) => { const t = (c.hour ?? 8) + hours; return { day: c.day + Math.floor(t / 24), hour: ((t % 24) + 24) % 24 }; };
  const clockMorning = c => ({ day: (c.hour ?? 8) < 6 ? c.day : c.day + 1, hour: 8 });   // the next 8 in the morning
  const dayPart = h => (h < 6 || h >= 22 ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening');
  const clockText = c => `Day ${c.day}, ${String(c.hour ?? 8).padStart(2, '0')}:00 (${dayPart(c.hour ?? 8)})`;

  // Travel pace (2024 PHB, chapter 1): miles an hour and a day, and what the pace does to checks.
  const PACES = { fast: { hour: 4, day: 30, note: 'Disadvantage on Perception, Survival and Stealth checks' }, normal: { hour: 3, day: 24, note: 'Disadvantage on Stealth checks' }, slow: { hour: 2, day: 18, note: 'Advantage on Perception and Survival checks' } };
  // How long a trip takes at a pace: whole days of travel, then the hours of the last day (rounded up).
  function travelTime(miles, pace) {
    const p = PACES[pace] || PACES.normal, m = Math.max(0, +miles || 0), days = Math.floor(m / p.day);
    return { days, hours: Math.ceil((m - days * p.day) / p.hour) };
  }

  // Treasure by Challenge Rating (2024 DMG): what each monster carries, and a hoard with its magic items. Coins are all
  // counted in GP (a PP is 10 GP). rar: the rarities a hoard's items come from at that tier, which is this site's own choice.
  const LOOT = [{ cr: 'CR 0–4', each: ['3d6', 1], hoard: ['2d4', 100], items: '1d4-1', rar: ['common', 'uncommon'] }, { cr: 'CR 5–10', each: ['2d8', 10], hoard: ['8d10', 100], items: '1d3', rar: ['uncommon', 'rare'] },
    { cr: 'CR 11–16', each: ['2d10', 100], hoard: ['8d8', 1000], items: '1d4', rar: ['rare', 'very rare'] }, { cr: 'CR 17+', each: ['2d8', 1000], hoard: ['6d10', 10000], items: '1d6', rar: ['very rare', 'legendary'] }];
  // The dice for a tier in words, for a player who rolls them at the table.
  const lootDice = (tier, kind) => { const L = LOOT[tier] || LOOT[0], [dice, x] = L[kind === 'hoard' ? 'hoard' : 'each']; return `${dice}${x > 1 ? ' × ' + x.toLocaleString('en-US') : ''} GP${kind === 'hoard' ? `, and ${L.items.replace('-', ' − ')} magic items` : ' each'}`; };
  // One magic item for a hoard at that tier: a name from the catalog, or "A rare magic item of your choice".
  function lootItem(tier, catalog = [], o = {}) {
    const L = LOOT[tier] || LOOT[0], pick = a => a[d(a.length, o.rng) - 1], r = pick(L.rar), pool = catalog.filter(x => String(x.rarity).toLowerCase() === r);
    return pool.length ? pick(pool).name : `${/^[aeiou]/.test(r) ? 'An' : 'A'} ${r} magic item of your choice`;
  }
  // kind 'each' (n monsters) or 'hoard'. catalog: the magic items loaded ({ name, rarity }); an item is a name from it, or
  // "A rare magic item of your choice" when nothing of that rarity is loaded. Returns { gp, items, text }.
  function loot(tier, kind, catalog = [], n = 1, o = {}) {
    const L = LOOT[tier] || LOOT[0]; let gp = 0; const items = [];
    if (kind === 'hoard') {
      gp = roll(L.hoard[0], o).total * L.hoard[1];
      for (let i = Math.max(0, roll(L.items, o).total); i > 0; i--) items.push(lootItem(tier, catalog, o));
    } else for (let i = Math.max(1, Math.floor(n) || 1); i > 0; i--) gp += roll(L.each[0], o).total * L.each[1];
    return { gp, items, text: `${gp.toLocaleString('en-US')} GP${items.length ? ', and ' + items.join(', ') : ''}.` };
  }

  // Supplies: the party's food and water, counted in days for one person. A day uses one of each per head; a count left
  // blank is not tracked. Returns the new counts and how many heads went without ({ food, water, short: { food, water } }).
  function eatDay(sup, heads) {
    const out = { short: {} };
    ['food', 'water'].forEach(k => { const has = sup[k]; if (has === '' || has == null) return; out[k] = Math.max(0, +has - heads); out.short[k] = Math.max(0, heads - +has); });
    return out;
  }

  // The journal lines to show, as [entry, index]: one day's lines, or every day's when searching. kind: '' (all),
  // 'story' (what you wrote), 'solo' (the Solo page's results, logged with 🔮) or 'rolls' (the rest of the mechanics).
  function journalFilter(entries, { day, kind = '', q = '' } = {}) {
    const want = String(q).trim().toLowerCase(), is = e => (e.kind === 'story' ? 'story' : /^🔮/.test(e.text) ? 'solo' : 'rolls');
    return entries.map((e, i) => [e, i]).filter(([e]) => (want ? String(e.text).replace(/<[^>]+>/g, '').toLowerCase().includes(want) : e.day === day) && (!kind || is(e) === kind));
  }

  // Shop prices in GP (2024 PHB, chapter 6: weapons, armor and adventuring gear). An SP is 0.1 GP and a CP 0.01.
  const PRICES = { Club: 0.1, Dagger: 2, Greatclub: 0.2, Handaxe: 5, Javelin: 0.5, 'Light Hammer': 2, Mace: 5, Quarterstaff: 0.2, Sickle: 1, Spear: 1, Dart: 0.05, 'Light Crossbow': 25, Shortbow: 25, Sling: 0.1,
    Battleaxe: 10, Flail: 10, Glaive: 20, Greataxe: 30, Greatsword: 50, Halberd: 20, Lance: 10, Longsword: 15, Maul: 10, Morningstar: 15, Pike: 5, Rapier: 25, Scimitar: 25, Shortsword: 10, Trident: 5, Warhammer: 15, 'War Pick': 5, Whip: 2,
    Blowgun: 10, 'Hand Crossbow': 75, 'Heavy Crossbow': 50, Longbow: 50, Musket: 500, Pistol: 250,
    'Padded Armor': 5, 'Leather Armor': 10, 'Studded Leather Armor': 45, 'Hide Armor': 10, 'Chain Shirt': 50, 'Scale Mail': 50, Breastplate: 400, 'Half Plate Armor': 750, 'Ring Mail': 30, 'Chain Mail': 75, 'Splint Armor': 200, 'Plate Armor': 1500, Shield: 10,
    Acid: 25, "Alchemist's Fire": 50, Antitoxin: 50, Backpack: 2, 'Ball Bearings': 1, Barrel: 2, Basket: 0.4, Bedroll: 1, Bell: 1, Blanket: 0.5, 'Block and Tackle': 1, Book: 25, 'Bottle, Glass': 2, Bucket: 0.05, "Burglar's Pack": 16, Caltrops: 1, Candle: 0.01,
    'Case, Crossbow Bolt': 1, 'Case, Map or Scroll': 1, Chain: 5, Chest: 5, "Climber's Kit": 25, 'Clothes, Fine': 15, "Clothes, Traveler's": 2, 'Component Pouch': 25, Costume: 5, Crowbar: 2, "Diplomat's Pack": 39, "Dungeoneer's Pack": 12, "Entertainer's Pack": 40, "Explorer's Pack": 10,
    Flask: 0.02, 'Grappling Hook': 2, "Healer's Kit": 5, 'Holy Water': 25, 'Hunting Trap': 5, Ink: 10, 'Ink Pen': 0.02, Jug: 0.02, Ladder: 0.1, Lamp: 0.5, 'Lantern, Bullseye': 10, 'Lantern, Hooded': 5, Lock: 10, 'Magnifying Glass': 100, Manacles: 2, Map: 1, Mirror: 5, Net: 1, Oil: 0.1,
    Paper: 0.2, Parchment: 0.1, Perfume: 5, 'Poison, Basic': 100, Pole: 0.05, 'Pot, Iron': 2, 'Potion of Healing': 50, Pouch: 0.5, "Priest's Pack": 33, Quiver: 1, 'Ram, Portable': 4, Rations: 0.5, Robe: 1, Rope: 1, Sack: 0.01, "Scholar's Pack": 40, Shovel: 2, 'Signal Whistle': 0.05,
    'Spell Scroll (Cantrip)': 30, 'Spell Scroll (Level 1)': 50, 'Spikes, Iron': 1, Spyglass: 1000, String: 0.1, Tent: 2, Tinderbox: 0.5, Torch: 0.01, Vial: 1, Waterskin: 0.2 };
  const PRICE_KEYS = new Map(Object.keys(PRICES).map(k => [k.toLowerCase(), k]));   // the Character page looks up every price on each redraw
  const priceOf = name => { const k = PRICE_KEYS.get(String(name || '').trim().toLowerCase()); return k ? { name: k, gp: PRICES[k] } : null; };
  const coins = gp => `${Math.round(gp * 100) / 100} GP`;   // gold kept to the copper
  // Buying n of an item with gp in the purse: { ok, cost, left }. Selling fetches half the cost.
  const buy = (gp, name, n = 1) => { const p = priceOf(name), cost = p ? Math.round(p.gp * n * 100) / 100 : 0; return { ok: !!p && gp >= cost, cost, left: Math.round((gp - cost) * 100) / 100 }; };
  const sellFor = name => { const p = priceOf(name); return p ? Math.round(p.gp * 50) / 100 : 0; };

  // Downtime (2024 PHB, chapter 6). Lifestyles cost GP a day. Crafting takes a day for each 10 GP of the item's price and
  // raw materials worth half of it; a Potion of Healing is 1 day and 25 GP; a Spell Scroll goes by spell level ([days, GP]).
  const LIFESTYLES = { Wretched: 0, Squalid: 0.1, Poor: 0.2, Modest: 1, Comfortable: 2, Wealthy: 4, Aristocratic: 10 };
  const SCROLLS = [[1, 15], [1, 25], [3, 100], [5, 150], [10, 1000], [25, 1500], [40, 10000], [50, 12500], [60, 15000], [120, 50000]];
  const scrollName = lv => `Spell Scroll (${lv ? 'Level ' + lv : 'Cantrip'})`;
  function craft(name) {
    const sc = /^spell scroll \((cantrip|level (\d))\)$/i.exec(String(name || '').trim()), p = priceOf(name);
    if (sc) { const lv = +sc[2] || 0; return { name: scrollName(lv), days: SCROLLS[lv][0], gp: SCROLLS[lv][1], needs: 'Arcana or Calligrapher\'s Tools proficiency, and the spell prepared each day' }; }
    if (!p) return null;
    if (p.name === 'Potion of Healing') return { name: p.name, days: 1, gp: 25, needs: 'Herbalism Kit proficiency' };
    return { name: p.name, days: Math.max(1, Math.ceil(p.gp / 10)), gp: Math.floor(p.gp / 2), needs: 'proficiency with the right tool' };
  }

  // Search the Solo tables: by a table's name, or by any line inside it. Returns [{ id, name, hit }], names first;
  // hit is the first matching line when the name itself did not match.
  function tableSearch(tables, q) {
    const want = String(q || '').trim().toLowerCase(); if (!want) return [];
    const lines = (v, out = []) => { if (typeof v === 'string') out.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(x => lines(x, out)); return out; };
    return Object.entries(tables).map(([id, t]) => { const name = String(t.name || id), byName = name.toLowerCase().includes(want), { name: _n, source: _s, die: _d, ...body } = t;
      return { id, name, byName, hit: byName ? '' : lines(body).find(s => s.toLowerCase().includes(want)) }; })
      .filter(x => x.byName || x.hit).sort((a, b) => b.byName - a.byName || a.name.localeCompare(b.name)).map(({ id, name, hit }) => ({ id, name, hit: hit || '' }));
  }

  // A table the player writes: a name and one result per line (repeat a line to make it more likely). null if either is missing.
  function tableFromText(name, text) {
    const n = String(name || '').trim(), list = String(text || '').split('\n').map(s => s.trim()).filter(Boolean);
    return n && list.length ? { name: n, list } : null;
  }

  // A save file: a whole campaign ({ campaign: 1, tracker, solo }), one hero ({ char, riders }), or an old dashboard sheet.
  // packs: the names of the content packs loaded when it was saved, so a phone without them can say so.
  const campaignFile = (tracker, solo, packs) => ({ campaign: 1, saved: new Date().toISOString(), packs: packs || [], tracker, solo: solo || null });
  // Why a campaign file can't be loaded, or '' when it can. Checked before anything on the phone is replaced.
  function campaignProblem(d) {
    const t = d.tracker, obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
    if (+d.campaign > 1) return 'it was saved by a newer version of the app';
    if (!obj(t) || !Array.isArray(t.roster) || !t.roster.length) return 'it has no heroes';
    if (!t.roster.every(h => obj(h) && obj(h.char) && obj(h.char.stats))) return 'one of its heroes is damaged';
    if (t.enemies != null && !Array.isArray(t.enemies)) return 'its enemies are damaged';
    if (t.journal != null && !(obj(t.journal) && Array.isArray(t.journal.entries))) return 'its journal is damaged';
    if (d.solo != null && !obj(d.solo)) return 'its Solo state is damaged';
    return '';
  }
  function readSave(d) {
    if (d && d.campaign) { const why = campaignProblem(d); return why ? { kind: 'bad', why } : { kind: 'campaign', tracker: d.tracker, solo: d.solo || null, packs: Array.isArray(d.packs) ? d.packs : [] }; }
    const ch = d && (d.char || d);
    return ch && ch.stats ? { kind: 'hero', char: ch, riders: d.riders || null } : null;
  }

  // ---------- armor (SRD 5.2.1, Armor): base AC and the most DEX it takes (99: all of it), the Strength it needs (10 ft slower
  // without), noisy: Disadvantage on Stealth, don/doff: minutes to put it on and take it off ----------
  const ARMOR = {
    'Padded Armor': { base: 11, dex: 99, noisy: true }, 'Leather Armor': { base: 11, dex: 99 }, 'Studded Leather Armor': { base: 12, dex: 99 },
    'Hide Armor': { base: 12, dex: 2 }, 'Chain Shirt': { base: 13, dex: 2 }, 'Scale Mail': { base: 14, dex: 2, noisy: true }, 'Breastplate': { base: 14, dex: 2 }, 'Half Plate Armor': { base: 15, dex: 2, noisy: true },
    'Ring Mail': { base: 14, dex: 0, noisy: true }, 'Chain Mail': { base: 16, dex: 0, str: 13, noisy: true }, 'Splint Armor': { base: 17, dex: 0, str: 15, noisy: true }, 'Plate Armor': { base: 18, dex: 0, str: 15, noisy: true }
  };
  Object.keys(ARMOR).forEach(k => { const a = ARMOR[k]; a.name = k; a.kind = a.dex === 99 ? 'light' : a.dex ? 'medium' : 'heavy'; [a.don, a.doff] = { light: [1, 1], medium: [5, 1], heavy: [10, 5] }[a.kind]; });
  // The armor an item is, by the kind named in it ("Chain Mail +1", "Mithral Plate Armor"); the longest name wins (Half Plate over Plate).
  const armorOf = name => Object.keys(ARMOR).sort((a, b) => b.length - a.length).map(k => ARMOR[k])
    .find(a => new RegExp('\\b' + a.name.replace(/ Armor$/, '') + '\\b', 'i').test(String(name || ''))) || null;
  const isShield = name => /\bshield\b/i.test(String(name || ''));
  // The armor an inventory line is: the kind you chose for it (it.armorBase), the one its pack entry names (def.armor: 'Plate Armor', or
  // { base, quiet, dex }), else the kind in its name. quiet (mithral): no Disadvantage on Stealth and no Strength requirement; dex: the most
  // Dexterity it takes, when not the kind's own (Serpent Scale Armor: 99, all of it). null: not known yet.
  const tweak = (a, x) => (a && x && (x.quiet || x.dex != null) ? Object.assign({}, a, x.quiet ? { noisy: false, str: 0, quiet: true } : null, x.dex != null ? { dex: x.dex, dexOwn: x.dex } : null) : a);
  function armorItem(it, def) {
    const d = def && def.armor;
    return tweak(armorOf(it.armorBase || (d && (d.base || (typeof d === 'string' ? d : ''))) || it.name), d);
  }
  // What a hero wears: c.armorIs { base, quiet } set when they put it on (c.armorName is the item; '' is none). A sheet from before
  // that wore the armor its item's name says, or the best armor it carries.
  const wornArmor = c => (c.armorIs ? tweak(ARMOR[c.armorIs.base], c.armorIs) : c.armorName != null ? armorOf(c.armorName)
    : c.armor && c.armor !== 'none' ? (c.inventory || []).map(i => armorOf(i.name)).filter(Boolean).sort((x, y) => y.base - x.base)[0] || null : null);
  // Put armor on or take it off (item: an inventory name, '' for none; a: the armor it is, when the name doesn't say) and pick up or put
  // down the Shield: the sheet's AC box follows. What features and magic add (Unarmored Defense, Defense, +1 armor) is the engine's, on top of the box.
  function dress(c, dexMod, item, shield, a) {
    a = item ? a || armorOf(item) : null;
    Object.assign(c, { armorName: a ? item : '', armorIs: a ? Object.assign({ base: a.name, quiet: !!a.quiet }, a.dexOwn != null ? { dex: a.dexOwn } : null) : null, armor: a ? a.kind : 'none', shield: !!shield, ac: String((a ? a.base + Math.min(dexMod, a.dex) : 10 + dexMod) + (shield ? 2 : 0)) });
    return a;
  }

  // Ammunition (SRD 5.2.1, weapon properties): what a weapon with the property shoots, as a test of an inventory item's name.
  const AMMO = [[/crossbow/i, 'Bolts', /\bbolts?\b/i], [/bow\b/i, 'Arrows', /\barrows?\b/i], [/\bsling\b/i, 'Sling Bullets', /\bsling\b.*\bbullets?\b|\bbullets?\b.*\bsling\b/i], [/blowgun/i, 'Needles', /\bneedles?\b/i], [/musket|pistol/i, 'Firearm Bullets', /\bbullets?\b(?!.*\bsling\b)/i]];
  // The ammunition a weapon uses from an inventory: { kind, item (the line that has some left, else an empty one, else undefined: not counted) }.
  function ammoFor(weaponName, inventory) {
    const a = AMMO.find(x => x[0].test(String(weaponName || ''))); if (!a) return null;
    const mine = (inventory || []).filter(i => (a[2].test(i.name || '') || /\bammunition\b/i.test(i.name || '')) && !/^(case|quiver)\b/i.test(i.name || ''));   // "Walloping Ammunition" fits any of them
    return { kind: a[1], item: mine.find(i => +i.qty > 0) || mine[0] };
  }

  // ---------- breaking objects (SRD 5.2.1): Armor Class by material, Hit Points by size (fragile, resilient); immune to Poison and Psychic damage ----------
  const OBJECT_AC = { 'Cloth, paper, rope': 11, 'Crystal, glass, ice': 13, 'Wood, bone': 15, Stone: 17, 'Iron, steel': 19, Mithral: 21, Adamantine: 23 };
  const OBJECT_HP = { 'Tiny (bottle, lock)': ['1d4', '2d4'], 'Small (chest, lute)': ['1d6', '3d6'], 'Medium (barrel, chandelier)': ['1d8', '4d8'], 'Large (cart, dining table)': ['1d10', '5d10'] };
  // An object on the enemies list: hp is the dice's average (rounded down), as the table gives it.
  function makeObject(name, material, size, resilient, uid) {
    const [n, d] = OBJECT_HP[size][resilient ? 1 : 0].split('d').map(Number), hp = Math.floor(n * (d + 1) / 2);
    return { id: uid, name: name || `${material.split(',')[0]} object`, hp, maxHp: hp, ac: OBJECT_AC[material], custom: true, object: true, immune: ['poison', 'psychic'], notes: `${size.split(' ')[0]} object of ${material.toLowerCase()}, ${resilient ? 'resilient' : 'fragile'}. Immune to Poison and Psychic damage.` };
  }
  // ---------- light sources (SRD 5.2.1, Adventuring Gear): what an item sheds and for how many hours; oil: burns a flask of Oil ----------
  // Named magic lights come first: they match the plain candle and lantern rows too.
  const LIGHTS = [[/candle of invocation/i, 'Dim Light 30 ft', 4], [/ghost lantern/i, 'Bright Light 30 ft, Dim Light 30 ft more, no oil needed', 24, 'keep'],
    [/\btorch\b/i, 'Bright Light 20 ft, Dim Light 20 ft more', 1], [/\bcandle\b/i, 'Bright Light 5 ft, Dim Light 5 ft more', 1], [/\blamp\b/i, 'Bright Light 15 ft, Dim Light 30 ft more', 6, 'oil'],
    [/lantern.*bullseye|bullseye.*lantern/i, 'Bright Light in a 60 ft Cone, Dim Light 60 ft more', 6, 'oil'], [/\blantern\b/i, 'Bright Light 30 ft, Dim Light 30 ft more', 6, 'oil']];
  const lightOf = name => { const l = LIGHTS.find(x => x[0].test(String(name || ''))); return l ? { text: l[1], hours: l[2], oil: l[3] === 'oil', keep: l[3] === 'keep' } : null; };

  root.Tracker = { rerollWorst, rerollLow, worstDie, lootDice, lootItem, tableFromText, tableSearch, LIFESTYLES, SCROLLS, scrollName, craft, PRICES, priceOf, coins, buy, sellFor, journalFilter, eatDay, LOOT, loot, PACES, travelTime, clockAdd, clockMorning, dayPart, clockText, influenceDC, willingness, ABILS, SKILLS, SKILL_NAMES, CONDITIONS, RIDER_PRESETS, HOOK_RIDERS, mod, sign, level, prof, abilMod, saveBonus, skillBonus,
    attackBonus, damageMod, resolveDice, parseDice, roll, diceLabel, rollD20, attackOutcome, weaponKind, ridersFor, spendRiders,
    resetRiders, hitDice, damageParts, cunning, times, spellDice, applyDamage, applyHeal, makeEnemy,
    adjustDamage, caresAbout, choiceOf, castDef, foeDamage, multiattack, foeLimit, foeStayUp, ohsDamage, foeMagicAdv, legendaryCost, castGroups,
    foePB, foeCasting, castLevel, foeRef, foeExtras, foeParry, foeWard, htmlText, journalMarkdown, campaignFile, readSave, checksIn, leaning, diceRoll, reroll, floorDice, hdFloor, condAdd, condDrop, condTick, DEFEAT, balanceWarnings, roundDamage, TRAPS, trapAt, trapsFor,
    freshTurn, spendTurn, spendAttack, turnOrder, nextTurn, NO_MOVE, markIfs, OBJECT_AC, OBJECT_HP, makeObject, lightOf, ammoFor, ARMOR, armorOf, armorItem, isShield, wornArmor, dress };
})(typeof window !== 'undefined' ? window : globalThis);
