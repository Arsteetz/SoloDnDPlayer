// The engine's "host" (h) around a tracker sheet, so the programmed effects in engine/features.js (F.rules: onD20,
// onHit, onMiss, onDamaged, onDropToZero, onInitiative, onTurnStart/End, onRest) run on the phone as they did on the
// desktop: Halfling Luck, Indomitable, Uncanny Dodge, Deflect Attacks, Relentless Rage, Savage Attacker, Weapon
// Mastery, Goliath boons and the rest. No DOM: tests/host.test.js runs it under node.
(function (root) {
  const T = root.Tracker, E = root.SRDEngine, F = E.features;
  // On-hit features the tracker asks about itself (riders), so the engine must not add them a second time.
  const RIDER_HOOKS = Object.keys(T.HOOK_RIDERS).concat(['sneakAttack', 'divineSmite', 'huntersMark', 'cunningStrike']);

  // A monster (or a party member) as the engine sees a target.
  function targetOf(x, monsters) {
    if (!x) return {};
    const m = x.key && (monsters || {})[x.key];
    return { id: x.id, name: x.name, hp: +x.hp, maxHp: +x.maxHp, ac: +x.ac, type: m ? m.type : x.char || x.stats ? 'humanoid' : '', size: m ? m.size : 'Medium', conditions: x.conditions || {} };
  }
  // A creature's save: a monster's stat block bonus, or a sheet's (env.saveOf).
  const monSave = (m, a) => (m && (m.saves || {})[a] != null ? +m.saves[a] : T.mod(m && m.abilities ? m.abilities[a] : 10));

  // What worn armor does to d20 Tests (SRD 5.2.1, Armor), as effects for E.rules.d20Modifiers: noisy armor gives Disadvantage on
  // Stealth; armor worn without training, on every test that uses Strength or Dexterity (p.armorUntrained: no spells either).
  function armorFx(c, p) {
    const a = T.wornArmor(c), out = [];
    if (a && a.noisy) out.push({ mods: { name: a.name, disSkills: ['stealth'] } });
    if (p && p.armorUntrained) out.push({ mods: { name: `${p.armorUntrained} armor without training`, disAbil: ['str', 'dex'] } });
    return out;
  }
  // Max HP with what items and effects add (Amulet of Health's CON, Aid, p.hpItems): the sheet's Max HP holds the rest.
  const maxHp = (c, p) => Math.max(1, (+c.maxHp || 0) + ((p && p.hpItems) || 0));
  // healBonus fx (Boon of Fortitude): more on any healing. shortcut: not limited to once a turn, add that if a pack needs it.
  const heal = (c, p, n) => { const b = +n > 0 ? (p.of ? p.of('healBonus') : []).reduce((s, x) => s + Math.max(0, F.scale(x.value, p.ctx)), 0) : 0; c.hp = Math.min(maxHp(c, p), (+c.hp || 0) + Math.max(0, Math.floor(+n || 0)) + b); };
  // What a feature's or item's use does to you besides heal and Temp HP: an effect for a while (use.self: Winged Boots' Fly Speed,
  // a potion), resource uses back (use.restore: {res, n | dice}), a spent spell slot back (use.slotBack: its highest level). Returns notes.
  function useExtras(c, use, o = {}) {
    const out = [], x = use.self, r = use.restore, sb = use.slotBack;
    if (x) { const f = Object.assign({ name: x.name || o.label || 'Effect', mods: x.mods || {}, text: x.text || '', turns: x.rounds || 10, until: (o.round || 1) + (x.rounds || 10) }, x.swapTo ? { swapTo: x.swapTo } : {});
      c.spellFx = (c.spellFx || []).filter(g => g.name !== f.name).concat(f); out.push(`${f.name} works on you${x.rounds ? ` for ${x.rounds >= 10 ? `${x.rounds / 10} minute${x.rounds === 10 ? '' : 's'}` : `${x.rounds} round${x.rounds === 1 ? '' : 's'}`}` : ''}.`); }
    // a condition on yourself (Nature's Veil: Invisible); turns: until the end of your Nth next turn (counted down at each turn's end)
    if (use.condition) { T.condAdd(c, { k: use.condition, src: o.label || 'Feature', rounds: use.turns ? +use.turns + 1 : 0 }); out.push(`You are ${use.condition}${use.turns ? ` until the end of your ${use.turns > 1 ? use.turns + ' turns from now' : 'next turn'}` : ''}.`); }
    if (r) { const t = (c.trackers || []).find(y => +y.max > 0 && (y.name === r.res || y.name.startsWith(r.res + ':') || y.name === 'Feat: ' + r.res));
      if (!t) out.push(`No ${r.res} to restore.`); else { const n = r.dice ? T.roll(String(r.dice)).total : +r.n || 1, was = +t.used || 0; t.used = Math.max(0, was - n); out.push(`${t.name}: ${was - t.used} back.`); } }
    if (sb) { const ss = c.spellSlots || {}, lv = Object.keys(ss).map(Number).filter(l => l <= sb && +ss[l].used > 0).sort((a, b) => b - a)[0];
      if (lv) { ss[lv].used = +ss[lv].used - 1; out.push(`A level ${lv} spell slot comes back.`); } else out.push(`No spent spell slot of level ${sb} or lower.`); }
    // Magical Cunning (use.pactRecover): half the Pact slots back, rounded up (all with o.allPact: Eldritch Master). Warlock-only slots.
    if (use.pactRecover) { const ss = c.spellSlots || {}, s = ss[Object.keys(ss).find(l => +ss[l].max > 0)];
      if (!c.pactMagic || !s) out.push('Take your Pact slots back by hand.'); else { const was = +s.used || 0; s.used = o.allPact ? 0 : Math.max(0, was - Math.ceil(+s.max / 2)); out.push(`Pact slots: ${was - s.used} back.`); } }
    return out;
  }
  // c: the sheet. p: F.derive(c). env: { enemies, roster (sheets), round, monsters, log(text), saveOf(sheet, ab), rollD20(bonus, adv) }
  function host(c, p, env = {}) {
    const st = c.hook = c.hook || {}; st.turn = st.turn || {};
    const notes = [], say = t => { notes.push(t); };
    const res = n => { const t = (c.trackers || []).find(x => +x.max > 0 && (x.name === n || x.name.startsWith(n + ':') || x.name === 'Feat: ' + n)); return t && { get max() { return +t.max; }, get used() { return +t.used || 0; }, set used(v) { t.used = v; } }; };
    const enemy = t => (env.enemies || []).find(e => t && e.id == t.id);
    const ally = t => (env.roster || []).find(x => t && x.id != null && x.id == t.id) || (t && t.id === 'self' ? c : null);
    const d20 = (bonus, adv) => (env.rollD20 || T.rollD20)(bonus, adv);
    const slots = () => c.spellSlots || {};
    const h = {
      id: 'self', p, st, self: Object.assign(targetOf(c), { id: 'self', name: c.name, type: 'humanoid' }), auto: true, armor: p.armor, notes, enemyTurns: false,
      res, spend: (n, k = 1) => { const r = res(n); if (!r || r.max - r.used < k) return false; r.used += k; return true; },
      restore: (n, k) => { const r = res(n); if (r) r.used = Math.max(0, r.used - k); },
      isOn: n => (c.fxOn || []).includes(n),
      setOn: (n, v) => { c.fxOn = (c.fxOn || []).filter(x => x !== n); if (v) c.fxOn.push(n); },
      roll: (e, o) => (env.roll || T.roll)(String(e), o), d20: () => d20(0, 'normal').nat,
      askHeroic: env.askHeroic && (x => env.askHeroic(Object.assign({ name: c.name || 'Hero' }, x))),   // Heroic Inspiration is the player's choice: the app asks; with no one to ask (a test), the engine decides
      log: say, hp: () => +c.hp, maxHp: () => maxHp(c, p),
      heal: n => { heal(c, p, n); }, tempHp: n => { n += (p.of ? p.of('tempHpBonus') : []).reduce((s, x) => s + F.scale(x.value, p.ctx), 0); if (n > (+c.tempHp || 0)) c.tempHp = n; },
      allies: () => (env.roster || []).filter(x => x !== c && +x.hp > 0).length,
      save: (t, abil, dc, label) => {
        const e = enemy(t), who = e || ally(t); if (!who) return true;
        const bonus = e ? monSave((env.monsters || {})[e.key], abil) : env.saveOf ? env.saveOf(who, abil) : T.saveBonus(who, abil), r = d20(bonus, 'normal'), ok = r.total >= dc;
        say(`${who.name || 'Target'} ${abil.toUpperCase()} save ${r.total} vs DC ${dc} (${label}): ${ok ? 'saved' : 'failed'}.`); return ok;
      },
      selfSave: (abil, dc, label) => h.save({ id: 'self' }, abil, dc, label),
      cond: (t, n, on) => { const x = enemy(t) || ally(t); if (!x) return; x.conditions = x.conditions || {}; x.conditions[n] = !!on; say(`${x.name || 'Target'}: ${on ? '' : 'no longer '}${n}.`); },
      hasCond: n => !!(c.conditions || {})[n],
      exhaust: n => { const was = +c.exhaustion || 0; c.exhaustion = n === 'all' ? 0 : Math.max(0, Math.min(6, was + n)); if (c.exhaustion !== was) say(`Exhaustion ${was} → ${c.exhaustion}.`); },
      // through the enemy's defenses (resistance, absorption, Undead Fortitude: env.damageFoe, the app's own) when the app gives it
      dmg: (t, amount, type, label) => { const e = enemy(t); if (!e || !amount) return; const d = env.damageFoe ? env.damageFoe(e, [{ amount, type: String(type || '').toLowerCase() }]) : (T.applyDamage(e, amount), { total: amount, notes: [] });
        say(`${label}: ${d.total} ${type} damage to ${e.name} → ${e.hp}/${e.maxHp} HP.${d.notes.length ? ` ${d.notes.join('; ')}.` : ''}`); },
      effect: (t, name, mods) => { const x = enemy(t) || ally(t); say(`${(x || {}).name || 'Target'}: ${name}${mods && mods.note ? ` (${mods.note})` : ''}.`); },
      // in combat the turn bar's Reaction and Bonus Action (c.econ); out of it, one Reaction a round
      reactionFree: () => (env.combat && c.econ ? !(+c.econ.reaction) : st.reactionRound !== env.round), useReaction: () => { if (env.combat && c.econ) c.econ.reaction = (+c.econ.reaction || 0) + 1; st.reactionRound = env.round; },
      bonusFree: () => !(env.combat && c.econ && +c.econ.bonus), useBonus: () => { if (env.combat && c.econ) c.econ.bonus = (+c.econ.bonus || 0) + 1; }, move: (k, ft, label) => say(`${label}: move ${ft} ft.`),
      other: t => { const o = (env.enemies || []).find(e => e.hp > 0 && (!t || e.id != t.id)); return o ? targetOf(o, env.monsters) : null; },
      retaliate: () => say('You can make a melee attack against the attacker as a Reaction.'), cleave: () => say('Cleave: you can attack a second creature within 5 ft of the first with the same weapon (no ability modifier to damage unless negative).'),
      slotsLeft: (min = 1) => Object.entries(slots()).filter(([l]) => +l >= min).reduce((s, [, x]) => s + (+x.max - (+x.used || 0)), 0),
      smiteSlot: () => { const lv = Object.keys(slots()).map(Number).sort((a, b) => a - b).find(l => slots()[l].max - slots()[l].used > 0); if (!lv) return 0; slots()[lv].used++; return lv; },
      spendPactSlot: () => h.smiteSlot(),
      spendSlot: (min = 1) => { const lv = Object.keys(slots()).map(Number).sort((a, b) => a - b).find(l => l >= min && slots()[l].max - slots()[l].used > 0); if (!lv) return 0; slots()[lv].used++; return lv; },
      gainSlot: lv => { const s = slots()[lv]; if (!s) return false; if (s.used > 0) s.used--; else { s.max++; s.extra = (s.extra || 0) + 1; } return true; },   // shortcut: a slot made above the table's max stays until you edit it
      recoverSlots: (levels, maxLvl) => { const got = []; let budget = levels; Object.keys(slots()).map(Number).filter(l => l <= maxLvl).sort((a, b) => b - a).forEach(l => { while (slots()[l].used > 0 && l <= budget) { slots()[l].used--; budget -= l; got.push(l); } }); return got; },
      hasItem: re => (c.inventory || []).some(i => re.test(i.name || '')),
      foes: () => (env.enemies || []).filter(e => e.hp > 0).map(e => targetOf(e, env.monsters)), inCombat: () => !!env.combat || (env.enemies || []).some(e => e.hp > 0),
      friends: () => (env.roster || []).filter(x => x !== c).map(x => targetOf(x)),
      healT: (t, n) => { const x = ally(t); if (x && n > 0) T.applyHeal(x, n); }, tempHpT: (t, n) => { const x = ally(t); if (x && n > (+x.tempHp || 0)) x.tempHp = n; },
    };
    return h;
  }
  // The profile with the riders the tracker asks itself taken out (for onHit).
  function hitProfile(p) {
    const q = Object.create(p); q.hooks = Object.assign({}, p.hooks); RIDER_HOOKS.forEach(k => { delete q.hooks[k]; }); q.riders = []; return q;
  }
  // Extra damage and effects on a weapon (or spell) hit. Returns [{ amount, type, text }].
  // the inventory item an attack is made with: the one whose name the attack carries (attacks and items are separate lists)
  const itemOf = (c, wp) => { const n = String((wp || {}).name || '').toLowerCase(); return (n && (c.inventory || []).find(it => it.name && n.includes(String(it.name).toLowerCase()))) || null; };
  function onHit(c, p, env, o) {
    const h = host(c, hitProfile(p), env);
    const parts = F.rules.onHit(h, { target: targetOf(o.target, env.monsters), wp: Object.assign({}, o.wp, { extraDamage: [] }), crit: !!o.crit, adv: o.adv === 'adv', dis: o.adv === 'dis', natural: o.natural, base: o.base, spell: !!o.spell }) || [];
    // packs' own code (on.hit): each adds its damage
    if (E.content) E.content.emit('hit', { hero: c, weapon: o.wp || {}, item: itemOf(c, o.wp), target: o.target, crit: !!o.crit, add: (dice, type, label) => { const r = h.roll(dice, { crit: !!o.crit }); parts.push({ amount: Math.max(0, r.total), type: String(type || '').toLowerCase(), text: `${r.total} ${type || ''} (${label || 'pack'})` }); } });
    return Object.assign(parts, { notes: h.notes });   // what it did besides damage (Topple's save, Sap, Vex)
  }
  // A d20 Test the app rolled: rerolls and bonuses (Halfling Luck, Indomitable, Lucky...). r: { nat, total }. Returns { nat, total, note }.
  function onD20(c, p, env, kind, r, o = {}) {
    const h = host(c, p, env), x = F.rules.onD20(h, kind, { d20: r.nat, total: r.total }, o), more = (h.notes || []).join(' ');   // what a pack's onRoll said (a Dark Gift's drawback)
    return x ? { nat: x.d20, total: x.total, note: [x.note, more].filter(Boolean).join(' '), forceHit: x.forceHit } : { nat: r.nat, total: r.total, note: more };
  }
  // A d20 test's extra dice from effects (Bless +1d4, Bane -1d4), rolled: { total, text }
  const fxDice = list => { const rs = list.map(x => { const neg = /^-/.test(x.dice), r = T.roll(String(x.dice).replace(/^[+-]/, '')); return { n: neg ? -r.total : r.total, src: x.src }; });
    return { total: rs.reduce((s, r) => s + r.n, 0), text: rs.map(r => `${T.sign(r.n)} ${r.src}`).join(', ') }; };
  // Every save the app rolls for a hero goes through here, whatever asked for it (a trap, an enemy, Concentration, a condition):
  // the bonus (with party auras: env.saveOf), Exhaustion, conditions (automatic failure, Disadvantage), features' Advantage, then
  // Bless and Bane, and only then the features that answer a failed roll. o: { vs: [conditions it would cause], against, plus }.
  // Returns { total, ok, auto (why it fails with no roll), bonus, mode, text, note }; o.dry: no roll, just bonus and mode.
  function save(c, p, env, ab, dc, o = {}) {
    const why = [...new Set(['save_' + ab].concat([].concat(o.vs || []).map(k => 'save_vs_' + k)).flatMap(k => p.advFor(k)).concat(o.adv || []))];   // o.adv: Advantage this save has from elsewhere (Extended Spell)
    const cm = E.rules.d20Modifiers('save', { name: c.name, conditions: c.conditions || {}, effects: (c.effects || []).concat(armorFx(c, p)), exhaustion: +c.exhaustion || 0 }, { ability: ab, against: o.against, reasons: why });
    const bonus = (env.saveOf ? env.saveOf(c, ab) : p.saveBonus(ab)) - cm.penalty + (+o.plus || 0), mode = cm.mode;   // o.plus: cover on a DEX save
    if (cm.autoFail) return { total: -Infinity, ok: false, auto: cm.autoFail, bonus, mode, text: cm.autoFail, note: '' };
    if (o.dry) return { bonus, mode };
    const r0 = T.rollD20(bonus, mode), fx = fxDice(p.d20Dice('save')); r0.total += fx.total;
    const r = onD20(c, p, env, 'save', r0, { ability: ab, dc, against: o.against });
    const text = `d20 ${r0.rolls.join('/')} ${T.sign(bonus)}${fx.text ? ', ' + fx.text : ''}${cm.adv.length ? ', Advantage: ' + cm.adv.join(', ') : ''}${cm.dis.length ? ', Disadvantage: ' + cm.dis.join(', ') : ''}`;
    return { total: r.total, ok: r.total >= dc, bonus, mode, text, note: r.note };
  }
  // Damage coming in: reactions and reductions, then what keeps you up at 0 HP. parts: [{ amount, type }].
  // Returns { total, notes } and applies it (temp HP first).
  function takeDamage(c, p, env, parts, ctx = {}) {
    // Resistance, Immunity and Vulnerability first (the profile's and the sheet's own, e.g. a sidekick's stat block), then reactions
    const adj = T.adjustDamage({ resist: [].concat(p.resist || [], c.resist || [], ctx.spell && p.of && p.of('resistSpells').length ? ['all'] : [], (c.conditions || {}).petrified ? ['all'] : [], env && env.underwater ? ['fire'] : []),   // Petrified: Resistance to all damage
       immune: [].concat(p.immune || [], c.immune || []), vuln: c.vuln || [] }, parts);
    const h = host(c, p, env), r = F.rules.onDamaged(h, adj.parts, ctx);
    const total = r.parts.reduce((s, x) => s + x.amount, 0), was = +c.hp, buffer = was + (+c.tempHp || 0);
    T.applyDamage(c, total);
    if (was > 0 && +c.hp === 0) { const keep = F.rules.onDropToZero(h, { killed: ctx.killed, damage: total }); if (keep > 0) { c.hp = keep; h.notes.push(`Still up with ${keep} HP.`); } }
    // Gift of the Protectors: a party member named in a warlock's Book of Shadows drops to 1 HP instead (once each per Long Rest)
    if (was > 0 && +c.hp === 0 && !ctx.killed && c.name && total - buffer < maxHp(c, p)) { const w = (env.roster || []).find(x => (x.giftNames || []).includes(c.name) && !(x.giftUsed || []).includes(c.name) && F.derive(x).has('Gift of the Protectors'));
      if (w) { c.hp = 1; w.giftUsed = (w.giftUsed || []).concat(c.name); h.notes.push(`Gift of the Protectors (${w.name || 'warlock'}'s Book of Shadows): drops to 1 HP instead.`); } }
    // At 0 HP: damage left over that equals the Hit Point maximum kills outright; other damage while down is a failed death save (two on a crit).
    if (+c.hp === 0 && total) { const ds = c.deathSaves = c.deathSaves || { successes: 0, failures: 0 };
      if (total - buffer >= maxHp(c, p)) { ds.failures = 3; h.notes.push('Massive damage: dies outright.'); }
      else if (was === 0) { ds.failures = Math.min(3, (+ds.failures || 0) + (ctx.crit ? 2 : 1)); ds.successes = ds.stable ? 0 : ds.successes; delete ds.stable; h.notes.push(`Damage at 0 HP: ${ctx.crit ? 'two failed death saves' : 'a failed death save'}.`); } }
    return { total, notes: adj.notes.map(n => `${c.name || 'Hero'} ${n}`).concat(r.notes, h.notes) };
  }
  const run = (fn, c, p, env, ...a) => { const h = host(c, p, env), out = fn(h, ...a) || []; return h.notes.concat(out); };
  const told = (ev, c, x) => { const out = []; if (E.content) E.content.emit(ev, Object.assign({ hero: c, say: t => out.push(String(t)) }, x)); return out; };   // packs' own code (on.turnStart, on.rest)
  root.TrackerHost = { host, targetOf, armorFx, onHit, onD20, save, fxDice, takeDamage, RIDER_HOOKS, maxHp, heal, useExtras,
    onMiss: (c, p, env, o) => { const h = host(c, p, env); return Object.assign(F.rules.onMiss(h, { target: targetOf(o.target, env.monsters), wp: o.wp }) || [], { notes: h.notes }); },
    attackMods: (c, p, env, o) => F.rules.attackMods(host(c, p, env), { wp: o.wp, target: targetOf(o.target, env.monsters), spell: !!o.spell }),
    onInitiative: (c, p, env) => run(F.rules.onInitiative, c, p, env),
    onTurnStart: (c, p, env) => run(F.rules.onTurnStart, c, p, env).concat(told('turnStart', c)),
    onTurnEnd: (c, p, env) => run(F.rules.onTurnEnd, c, p, env),
    onCast: (c, p, env, s) => run(F.rules.onCast, c, p, env, s),
    onRest: (c, p, env, kind) => run(F.rules.onRest, c, p, env, kind).concat(told('rest', c, { kind })),
    // A feature's button: the engine's checks first (preUse: once a turn, Cunning Strike picks, pack code's canUse), then what it does
    // besides heal/save/damage (postUse: Arcane Ward, Portent, slots for uses, ally Temp HP, teleport...). x = { u, opt, use, label, env }.
    preUse: (c, p, env, x) => { const h = host(c, p, env), r = F.rules.preUse(h, x); return Object.assign({}, r, { notes: h.notes }); },
    postUse: (c, p, env, x) => { const h = host(c, p, env); F.rules.postUse(h, x); return h.notes; } };
})(typeof window !== 'undefined' ? window : globalThis);
