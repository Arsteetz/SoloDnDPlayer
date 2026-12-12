// =====================================================================
// FEATURES ON THE SHEET
// Connects engine/features.js (SRDEngine.features: every SRD feat, class feature 1-20,
// subclass feature and species trait, with what each one changes) to the character sheet.
//
// Sets window.FX. Most sheet files call it through guarded lines (`if (window.FX) ...`); weapon attacks, saving throw and
// Initiative bonuses and the ability score picker need it (their older stand-ins were removed in December 2026).
//
// Per-character state saved with the sheet (state.js):
//   S.feats   [{name, level, source, choice}]   feats taken (origin feats also come from "Feat: X" trackers)
//   S.choices {featureName: option | [options]} Fighting Style, Invocations, Metamagic, ancestry...
//   S.armor   '' | 'none' | 'light' | 'medium' | 'heavy'   ('' = guess from the AC box)
//   S.shield  true/false
//   S.fx      {on, turn, mark, vex, studied, inspiration, heroic, combat, reactionUsed, dodging}
// Uses of features live in S.trackers, as before.
// =====================================================================
(function () {
  const F = window.SRDEngine && window.SRDEngine.features;
  if (!F || !F.rules) return;
  const FR = F.rules;
  const ABL = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const baseName = n => String(n || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '').trim();
  const sum = a => a.reduce((s, x) => s + x, 0);

  // ------------------------------------------------------------------
  // STATE + PROFILE
  // ------------------------------------------------------------------
  function st() {
    if (!S.fx || typeof S.fx !== 'object') S.fx = {};
    const x = S.fx; x.on = x.on || {}; x.turn = x.turn || {};
    if (!Array.isArray(S.feats)) S.feats = [];
    if (!S.choices || typeof S.choices !== 'object') S.choices = {};
    return x;
  }

  // Choices the older sheet stored as tracker names, e.g. "Divine Order (Protector)".
  function choicesOf(d) {
    const out = Object.assign({}, d.choices || {});
    const feats = {};
    // every class of a multiclass character (one class: d.className and d.subClass, as before)
    const cl = F.classesOf ? F.classesOf(d) : [{ className: d.className, subClass: d.subClass }];
    [].concat(...cl.map(c => [].concat(F.classFeatures(c.className), c.subClass ? F.subclassFeatures(c.subClass) : [])), F.speciesTraits(d.race)).forEach(f => { if (f.choices) feats[f.name] = f; });
    (d.trackers || []).forEach(t => {
      const m = String(t.name || '').match(/^(.+?) \((.+)\)$/); if (!m) return;
      const f = feats[m[1]]; if (!f || out[m[1]] !== undefined) return;
      if (f.choices.some(c => (c.name || c) === m[2])) out[m[1]] = m[2];
    });
    return out;
  }
  function featsFor(d) {
    // "Feat: X" trackers and the background's feat are read by the engine (featsOf), with their option kept:
    // adding them here too, without the "(Cleric)", made Magic Initiate count twice.
    return (d.feats || []).map(f => typeof f === 'string' ? { name: f } : f);
  }
  // The sheet JSON for any character (the one on screen, or a party member's saved data).
  function shape(d) {
    const x = Object.assign({}, d);
    x.feats = featsFor(d); x.choices = choicesOf(d);
    x.fxOn = Object.keys((d.fx && d.fx.on) || {});
    if (typeof boxSpeedText === 'function') x.speed = boxSpeedText(d.speed, d);   // a Speed box of 0: a worn item's Fly or Swim Speed counts as typed (js/combat.js)
    return window.WildShape ? WildShape.overlay(x) : x;       // a Beast form's STR, DEX and CON, no armor (js/wildshape.js)
  }
  function data() {
    st();
    const d = gatherCharData({ log: false });
    d.feats = S.feats; d.choices = S.choices; d.armor = S.armor || ''; d.shield = !!S.shield; d.fx = S.fx;
    return shape(d);
  }
  let cache = null, cacheKey = '';
  function keyOf(d) {
    return JSON.stringify([d.level, d.className, d.subClass, d.race, d.bg, d.stats, d.saves, d.choices, d.feats, d.ac, d.armor, d.shield, d.speed, d.spellAbility,
      (d.trackers || []).map(t => t.name + (t.isToggledOn ? '*' : '')), d.fxOn,
      (d.inventory || []).map(i => [i.itemId || i.name, i.qty, !!i.attuned, i.equipped, i.worn]), d.classes,
      d.equip && d.equip.sets && d.equip.sets[d.equip.active], (d.weapons || []).map(w => [w.id, w.invId, w.name])]);   // the set in hand: held items (Frost Brand)
  }
  function profile() {
    if (held) return held;
    const d = data(), k = keyOf(d);
    if (!cache || k !== cacheKey) { cache = F.derive(d); cacheKey = k; }
    return cache;
  }
  // A redraw asks for the profile dozens of times (every bonus, button and chip) and changes nothing
  // in between. hold(fn) works the profile out once and reuses it until fn returns.
  let held = null;
  function hold(fn) {
    if (held) return fn();
    held = profile();
    try { return fn(); } finally { held = null; }
  }
  const profileFor = d => F.derive(shape(d || {}));

  // ------------------------------------------------------------------
  // TARGETS (sheet enemies) AND MONSTER DATA
  // ------------------------------------------------------------------
  const monCache = {};
  function monsterOf(e) {
    const slug = e && (e.monster || (typeof monsterSlugByName === 'function' ? monsterSlugByName(e.name) : null));
    if (!slug || !SRDEngine.lookupMonster) return null;
    if (!(slug in monCache)) { try { monCache[slug] = SRDEngine.creatureFromMonster(slug); } catch (err) { monCache[slug] = null; } }
    return monCache[slug];
  }
  function T(e) {
    if (!e) return null;
    if (isMemberId(e.id)) return e;
    const m = monsterOf(e);
    return { id: e.id, name: e.name, hp: parseInt(e.hp) || 0, maxHp: parseInt(e.maxHp) || 0, ac: e.ac, conditions: e.conditions || {}, type: (m && m.type) || e.type || '', size: (m && m.size) || e.size || 'Medium', side: 'enemy', ref: e };
  }
  const enemyById = id => S.enemies.find(x => String(x.id) === String(id));
  const selfT = () => ({ id: P.activeId, name: $('charName').value || 'You', hp: parseInt($('charHP').value) || 0, maxHp: parseInt($('charMaxHP').value) || 0, conditions: S.conditions, side: 'party' });
  const isSelf = t => t && (t.side === 'party' || String(t.id) === String(P.activeId));
  const myTurn = () => S.combat.active && S.combat.order[S.combat.turn] && S.combat.order[S.combat.turn].id === P.activeId;
  const turnUse = () => S.turnUse || null;   // the Battle view's per-member action economy (js/battle.js), if loaded
  const who = () => $('charName').value || 'You';

  // A monster's saving throw (SRD stat block if known, else +0), with conditions and feature effects.
  function enemySave(e, abil, dc, label) {
    const m = monsterOf(e);
    const cv = abil === 'dex' && window.Terrain && Terrain.saveBonus ? Terrain.saveBonus(P.activeId, e) : 0;     // cover: +2 / +5 to a Dexterity save (js/terrain.js)
    const xd = window.Spells && Spells.saveDice ? Spells.saveDice(e, abil) : { extra: 0, xt: '' };              // Bane's dice, Slow's −2 (js/spellcast.js)
    const bonus = (m ? SRDEngine.rules.saveBonus(m, abil) : 0) + cv;
    const fxe = (e.fxEffects || []);
    const dis = fxe.filter(x => (x.mods.dis || []).includes('save')).map(x => x.name);
    e.fxEffects = fxe.filter(x => x.mods.sticky || !((x.mods.dis || []).includes('save')));     // sticky: lasts its turns (Howl), not one roll (Sap)
    const ta = window.Monsters && Monsters.saveAdv ? Monsters.saveAdv(e) : [];     // Bloodied Frenzy, Aura of Authority (js/monsters.js)
    // the effects on it, by the engine's rules: Enlarge/Reduce on Strength saves, its Dodge (js/combat.js foeDodge: Advantage on
    // Dexterity saves unless it is Incapacitated or at Speed 0)
    const md = SRDEngine.rules.d20Modifiers('save', { id: e.id, conditions: rulesConds(e.conditions || {}), effects: effectsForRules(e.effects || []), speed: foeRulesSpeed(e) }, { ability: abil, dis: dis.length ? dis.join(', ') : false, adv: ta.length ? ta.join(', ') : false });
    const a = die(20), b = die(20);
    const roll = md.mode === 'adv' ? Math.max(a, b) : md.mode === 'dis' ? Math.min(a, b) : a;
    const total = roll + bonus + xd.extra;
    let ok = !md.autoFail && total >= dc;
    const bi = !ok && !md.autoFail && window.Monsters && Monsters.burst ? Monsters.burst(e, dc - total) : '';      // Burst of Ingenuity (js/monsters.js)
    if (bi) ok = true;
    const lr = !ok && window.Monsters && Monsters.legendaryResist ? Monsters.legendaryResist(e, 'effect') : '';   // Legendary Resistance (js/monsters.js)
    log(`${e.name} ${abil.toUpperCase()} save DC ${dc} (${label}): ${md.autoFail ? `automatic failure (${md.autoFail})` : `d20${md.mode !== 'normal' ? `[${a},${b}]` : `(${a})`} ${fmtMod(bonus)}${cv ? ` (cover +${cv})` : ''}${xd.xt} = ${total}`}${md.mode !== 'normal' ? ` (${md.mode === 'adv' ? 'Advantage: ' + md.adv.join(', ') : 'Disadvantage: ' + md.dis.join(', ')})` : ''}: **${ok ? 'success' : 'failure'}**.`);
    if (bi) log(bi);
    if (lr) { log(lr); ok = true; }
    return ok;
  }

  // ------------------------------------------------------------------
  // LOG BUFFER: lines from features during one roll go into that roll's log entry
  // ------------------------------------------------------------------
  // log() inside withBuf(lines, fn) adds to `lines`, so a roll and what its features did share one log entry.
  let buf = null;
  function log(t) { if (buf) buf.push(`✨ ${t}`); else logMsg(`✨ ${t}`); }
  function withBuf(lines, fn) { const outer = buf; buf = lines; try { return fn(); } finally { buf = outer; } }

  // ------------------------------------------------------------------
  // HOST: what the shared feature rules need from the sheet
  // ------------------------------------------------------------------
  const after = [];   // follow-up attacks (Cleave, Retaliation), run once the current roll is logged
  function tracker(name) { return S.trackers.find(t => t.name === name) || S.trackers.find(t => baseName(t.name) === name && t.max > 0) || null; }
  function slotLevels() { const out = []; for (let i = 1; i <= 9; i++) if (S.spellSlots[i] && S.spellSlots[i].max - S.spellSlots[i].used > 0) out.push(i); return out; }
  function host() {
    const p = profile(), s = st();
    const h = {
      p, st: s, id: P.activeId, self: selfT(), armor: p.armor,
      auto: (activeMember() || {}).control === 'auto',
      res: n => { const t = tracker(n); return t && t.max > 0 ? t : null; },
      spend: (n, k = 1) => { const t = h.res(n); if (!t || t.max - t.used < k) return false; t.used += k; return true; },
      restore: (n, k) => { const t = h.res(n); if (t) t.used = Math.max(0, t.used - k); },
      isOn: n => !!s.on[n] || S.trackers.some(t => t.isToggledOn && baseName(t.name) === n),
      setOn: (n, v) => {
        const t = S.trackers.find(x => baseName(x.name) === n && x.toggleEffects);
        if (t) t.isToggledOn = !!v;
        if (v && !t) s.on[n] = true; else delete s.on[n];
        cache = null;
      },
      roll: (e, o = {}) => rollDice(e, !!o.crit), d20: () => die(20),
      log, hp: () => parseInt($('charHP').value) || 0, maxHp: () => parseInt($('charMaxHP').value) || 0,
      heal: n => { if (n > 0) healHP(n); },
      tempHp: n => { if (n > (parseInt($('charTempHP').value) || 0)) { $('charTempHP').value = n; log(`${who()} ${verbFor(who(), 'gains')} ${n} Temporary HP.`); } },
      allies: () => (typeof P !== 'undefined' ? P.members.filter(m => m.id !== P.activeId && memberUp(m)).length : 0),
      save: (t, abil, dc, label) => { if (isSelf(t)) return h.selfSave(abil, dc, label); const e = enemyById(t.id); if (!e || e.hp <= 0) return true; return enemySave(e, abil, dc, label); },
      selfSave: (abil, dc, label) => {
        const v = pcSaveRoll(abil, dc);   // Advantage, species trait, Bless/Bane, Exhaustion, Halfling Luck, Indomitable, Lucky... (js/utils.js)
        log(`${who()} ${abil.toUpperCase()} save DC ${dc} (${label}): ${v.math.replace(/ vs DC \d+$/, '')}: **${v.ok ? 'success' : 'failure'}**.${v.notes.length ? ` *${v.notes.join('; ')}*` : ''}`);
        return v.ok;
      },
      cond: (t, n, on, extra = {}) => {
        if (isSelf(t)) { setCondition(n, on, 'feature', null, true); log(on ? `${who()} ${verbFor(who(), 'is')} ${cap(n)}.` : `${who()} ${verbFor(who(), 'is')} no longer ${cap(n)}.`); return; }
        const e = enemyById(t.id); if (!e) return;
        e.conditions = e.conditions || {};
        if (on && window.Situations && Situations.condImmune(e, n)) { log(`${e.name} is immune to the ${cap(n)} condition.`); return; }
        if (on) { e.conditions[n] = { source: extra.source != null ? extra.source : P.activeId }; if (extra.turns) Object.assign(e.conditions[n], { fxTurns: extra.turns, tick: extra.tick || 'end', of: extra.of != null ? extra.of : e.id }); if (n === 'unconscious') foeProne(e, e.conditions[n].source); log(`${e.name} is **${cap(n)}**.`); }
        else { delete e.conditions[n]; log(`${e.name} is no longer ${cap(n)}.`); }
      },
      hasCond: n => isOn(S.conditions[n]),
      dmg: (t, amount, type, label) => { if (!amount) return; if (isSelf(t)) { damagePlayer(amount, label); return; } const e = enemyById(t.id); if (!e || e.hp <= 0) return; log(`${label}: ${amount} ${type} damage. ${damageEnemyTyped(e, amount, type ? String(type) : null)}`); },
      effect: (t, name, mods, turns) => { const e = enemyById(t.id); if (!e) return; e.fxEffects = (e.fxEffects || []).filter(x => x.name !== name); e.fxEffects.push({ name, mods, of: P.activeId, turns: turns || 1 }); },
      reactionFree: () => !pcRestrictions().blocked.reaction && !s.reactionUsed,
      useReaction: () => { s.reactionUsed = true; const tu = turnUse(); if (tu) tu.reaction = true; },
      bonusFree: () => !pcRestrictions().blocked.bonus && !(turnUse() ? turnUse().bonus : s.turn.bonusUsed),
      useBonus: () => { if (!S.combat.active) return; s.turn.bonusUsed = true; const tu = turnUse(); if (tu) tu.bonus = true; },
      other: t => { const o = S.enemies.find(x => x.hp > 0 && String(x.id) !== String(t.id)); return o ? T(o) : null; },
      retaliate: src => after.push(() => { const e = enemyById(src.id); const w = bestWeapon(false); if (e && e.hp > 0 && w && (parseInt($('charHP').value) || 0) > 0) { log('Retaliation!'); attackWith(w, { target: e }); } }),
      cleave: t => after.push(() => { const o = S.enemies.find(x => x.hp > 0 && String(x.id) !== String(t.id)); if (o && lastWeapon) { log(`Cleave: a second attack against ${o.name}.`); attackWith(lastWeapon, { target: o, noMod: true, keepTurn: true }); } }),
      slotsLeft: () => sum(slotLevels().map(l => S.spellSlots[l].max - S.spellSlots[l].used)),
      smiteSlot: () => { const l = slotLevels()[0]; if (!l) return 0; S.spellSlots[l].used++; renderSpellSlots(); return l; },
      spendPactSlot: () => {
        // multiclass: the Pact slots sit among the others (S.spellSlots[level].pact, js/multiclass.js)
        const mixed = !S.pactSlots ? slotLevels().find(l => S.spellSlots[l].pact) : 0;
        if (!S.pactSlots && !mixed) return 0; const l = mixed || slotLevels()[0]; if (!l) return 0; S.spellSlots[l].used++; renderSpellSlots(); return l; },
      recoverSlots: (levels, maxLvl) => { const got = []; let budget = levels; for (let l = Math.min(9, maxLvl); l >= 1; l--) { const sl = S.spellSlots[l]; while (sl && sl.used > 0 && l <= budget) { sl.used--; budget -= l; got.push(l); } } renderSpellSlots(); return got; },
      hasItem: re => (S.inventory || []).some(i => re.test(i.name || '')),
      // For the shared feature code (engine/features.js preUse / postUse and pack hooks)
      foes: () => S.enemies.filter(x => x.hp > 0).map(T), inCombat: () => !!(S.combat && S.combat.active),
      friends: () => (typeof P !== 'undefined' ? P.members.filter(m => m.id !== P.activeId && memberUp(m)).map(m => { const x = memberHP(m); return { id: m.id, name: memberName(m), hp: x.hp, maxHp: x.max, side: 'party', member: true }; }) : []),
      // damage to a party member (Inner Radiance burning an ally nearby): dealt after the feature's own lines, as that member
      dmgAlly: (t, amount, type, label) => { if (t && amount > 0) after.push(() => hurtMember(t.id, amount, type, label)); },
      healT: (t, n) => {
        if (!t || n <= 0) return;
        if (isSelf(t) && !t.member) { healHP(n); return; }
        const m = memberById(t.id); if (!m || !m.data) return;
        const d = m.data, mx = parseInt(d.maxHp) || 0, before = parseInt(d.hp) || 0;
        d.hp = String(Math.min(mx, before + n)); if (before <= 0 && d.hp > 0) { d.deathSaves = { successes: 0, failures: 0 }; if (d.conditions) delete d.conditions.unconscious; }
        if (typeof renderRoster === 'function') renderRoster();
      },
      tempHpT: (t, n) => {
        if (!t) return;
        if (isSelf(t) && !t.member) { h.tempHp(n); return; }
        const m = memberById(t.id); if (m && m.data && n > (parseInt(m.data.tempHp) || 0)) { m.data.tempHp = String(n); if (typeof renderRoster === 'function') renderRoster(); }
      },
      spendSlot: (min = 1) => { const l = slotLevels().find(x => x >= min); if (!l) return 0; S.spellSlots[l].used++; renderSpellSlots(); return l; },
      gainSlot: lv => { const sl = S.spellSlots[lv]; if (!sl) return false; if (sl.used > 0) sl.used--; else sl.max = (sl.max || 0) + 1; renderSpellSlots(); return true; },
      strike: o => after.push(() => {
        const e = o.target && enemyById(o.target.id);
        const w = o.unarmed ? unarmedWeapon() : (bestWeapon(o.melee ? false : undefined) || unarmedWeapon());
        for (let i = 0; i < (o.n || 1); i++) { const t = (e && e.hp > 0 ? e : currentTarget()); if (!t) break; attackWith(w, { target: t, keepTurn: true, noMod: !!o.noMod }); }
      }),
      move: (kind, ft, label) => {
        if (kind === 'teleport' || kind === 'free') { if (window.BattleMap && BattleMap.freeMove && BattleMap.on && BattleMap.on()) { try { BattleMap.freeMove(activeMember(), ft || null, label); } catch (err) { /* no map */ } } }
        else if (kind === 'extra') { try { if (S.combat.active && window.Battle && Battle.turn) { const t = Battle.turn(); t.move = (t.move || 0) - (ft || 0); } } catch (err) { /* no battle panel */ } }
        else if (window.Battle && Battle.featureMove) Battle.featureMove(kind, label);
      },
      push: (t, ft) => { const e = enemyById(t.id); if (!e) return; let moved = false; try { if (window.BattleMap && BattleMap.pushAway && BattleMap.on && BattleMap.on()) moved = !!BattleMap.pushAway(e, activeMember(), ft); } catch (err) { /* no map */ } log(`${e.name} is pushed ${ft} ft${moved ? '' : ' (move its token)'}.`); },
      // Heroic Inspiration, Lucky, Tactical Mind: Auto characters use them on their own. For yours, the switch on the card decides
      // (Keep / Use on a failed roll / Ask): a roll can't stop for an in-app question, so the choice is made beforehand.
      askReroll: (name, x) => {
        const what = `${x.kind === 'attack' ? 'attack roll' : x.kind === 'save' ? `${String(x.ability || '').toUpperCase()} save` : x.kind === 'check' ? `${x.skill ? cap(String(x.skill)) : String(x.ability || '').toUpperCase()} check` : x.kind} (${x.total} vs ${x.dc}${x.kind === 'attack' && x.d20 === 1 ? ', a natural 1 always misses' : ''})`;
        if (name === 'Tactical Mind') return h.auto ? (x.left || 0) >= 2 : spendAnswer('Tactical Mind', what, `Tactical Mind: spend a Second Wind use (${x.left} left) to add 1d10? It isn't spent if the check still fails.`);
        if (name !== 'Lucky') { if (h.auto) return true; seenSpend(name); return spendAnswer(name, what, `Use ${name}?`); }   // a pack's feature (Precision Attack, Guided Strike...): the same switch
        return h.auto || spendAnswer('Lucky', what, 'Spend a Luck Point to roll with Advantage?');
      },
      askHeroic: x => h.auto || spendAnswer('Heroic Inspiration', `${x.kind === 'attack' ? 'attack roll' : x.kind === 'save' ? `${String(x.ability || '').toUpperCase()} save` : x.kind} (${x.total} vs ${x.dc}${x.kind === 'attack' && x.d20 === 1 ? ', a natural 1 always misses' : ''})`, 'Use Heroic Inspiration to reroll the d20?')
    };
    if (S.combat.active) s.round = S.combat.round;
    return h;
  }

  // ------------------------------------------------------------------
  // NUMBERS ON THE SHEET
  // ------------------------------------------------------------------
  const ac = () => effAc(S, profile());
  // walkOnly: without the Fly Speed folded in (js/terrain.js keeps walking on the battle map at the true walking Speed)
  const speed = walkOnly => { let v = profile().speed + effSpeed(S, profile().speed, walkOnly === true); if (window.Gear) v = Gear.cap(v, S); return window.Grapple ? Grapple.speed(v) : v; };      // holding a grappled foe halves it (js/grapple.js)
  const initBonus = () => profile().initBonus;
  // Auras of the other party members who are up (Aura of Protection, Aura of Courage, Aura of Devotion).
  // The sheet doesn't measure the 10 ft (30 ft at level 18): an ally who is up counts as within the aura.
  const auraMemo = new Map();
  function partyAura() {
    const out = { save: 0, condImmune: [], resist: [], from: '' };
    try {
      (typeof P !== 'undefined' && P.members ? P.members : []).forEach(m => {
        const d = m.data; if (m.id === P.activeId || !d || !(d.className === 'Paladin' || (Array.isArray(d.classes) && d.classes.some(c => c && c.className === 'Paladin'))) || !memberUp(m)) return;   // a Paladin, also as a second class
        const c = d.conditions || {}; if (INCAP_CONDITIONS.some(k => isOn(c[k]))) return;
        const key = `${m.id}|${d.level}|${d.subClass}|${(d.stats || {}).cha}|${Array.isArray(d.classes) ? JSON.stringify(d.classes) : ''}`;
        let au = auraMemo.get(key);
        if (!au) { const p = F.derive(d); au = []; p.list.forEach(e => { const a = e.def.aura; if (a) au.push({ name: e.name, save: a.save ? Math.max(1, F.scale(a.save, e.ctx || p.ctx)) : 0, condImmune: a.condImmune || [], resist: a.resist || [] }); }); if (auraMemo.size > 50) auraMemo.clear(); auraMemo.set(key, au); }
        au.forEach(a => { if (a.save > out.save) { out.save = a.save; out.from = `${memberName(m)}'s ${a.name}`; } a.condImmune.forEach(k => { if (!out.condImmune.includes(k)) out.condImmune.push(k); }); (a.resist || []).forEach(k => { if (!out.resist.includes(k)) out.resist.push(k); }); });
      });
    } catch (e) { /* no party */ }
    return out;
  }
  const saveBonusFx = a => profile().saveBonus(a) + partyAura().save + (S.effects || []).reduce((t, e) => t + (parseInt(e.mods && e.mods.saveBonus) || 0), 0);      // Warding Bond's +1
  function skillExtra(key, labels) {
    const p = profile(); let add = 0;
    p.of('passiveBuff').forEach(x => {
      if (x.target !== `skill_${key}`) return;
      if ((S.passiveBuffs || []).some(b => b.type === 'passiveBuff' && b.target === x.target && b.mod === x.mod)) return;   // the sheet already adds it
      add += Math.max(1, p.mods[x.mod]); if (labels) labels.push(`+${x.mod.toUpperCase()}`);
    });
    p.of('skillBonus').forEach(x => { if (x.target !== key) return; const v = p.val(x); add += v; if (labels) labels.push(`${x.src} ${fmtMod(v)}`); });   // Gloves of Thievery (js/itemfx.js)
    return add;
  }
  // The hero's Dodge gives nothing while Incapacitated or at Speed 0 (held, Restrained), as a foe's (js/combat.js foeDodgeLost)
  const dodgeHolds = () => { const r = pcRestrictions(); return !r.blocked.action && r.speed > 0; };
  function advExtra(key) {
    const p = profile(), s = st(), out = p.advFor(key).slice();
    if (key === 'save_dex' && s.dodging && dodgeHolds()) out.push('Dodge');
    // a spell's Advantage on saves (Holy Aura, Haste, Beacon of Hope, Enlarge): effect mods.advSaves
    if (/^save_(str|dex|con|int|wis|cha)$/.test(key)) (S.effects || []).forEach(e => { if (e && e.mods && [].concat(e.mods.advSaves || []).includes(key.slice(5)) && !out.includes(e.name)) out.push(e.name); });
    // an effect's Advantage on a skill (Blessing of the Trickster: Stealth; Enlarge: Athletics): effect mods.advSkills
    if (/^skill_/.test(key)) (S.effects || []).forEach(e => { if (e && e.mods && [].concat(e.mods.advSkills || []).includes(key.slice(6)) && !out.includes(e.name)) out.push(e.name); });
    return out;
  }
  const immuneTo = c => (c === 'poisoned' && isOn(S.conditions.petrified)) || FR.condImmunities(host()).includes(c) || partyAura().condImmune.includes(c) || !!(window.SpellFX && SpellFX.immune(c));
  function hpBonus() {
    const p = profile();
    const sp = typeof SPECIES !== 'undefined' ? SPECIES[p.species] : null;
    const traitNames = new Set(p.list.filter(e => e.source === p.species).map(e => e.name));
    return sum(p.of('hp').filter(x => !(sp && sp.hpPerLevel && traitNames.has(x.src))).map(x => p.val(x))) + (window.SpellFX ? SpellFX.aidBonus() : 0) - (parseInt(S.fx && S.fx.drained) || 0);   // Aid stays in an automatic maximum, and so does a drain (Life Drain: js/monsters.js)
  }
  function memberInit(m) {
    if (m.id === P.activeId) { const p = profile(); return { bonus: p.initBonus, adv: advSources('initiative').length > 0 }; }
    const p = profileFor(memberData(m));
    return { bonus: p.initBonus, adv: p.advFor('initiative').length > 0 || (memberData(m).passiveBuffs || []).some(b => b.type === 'adv' && b.target === 'initiative') };
  }

  // ------------------------------------------------------------------
  // ATTACKS
  // ------------------------------------------------------------------
  const UNARMED = { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', dmgType: 'Bludgeoning', isProf: true, range: 'melee' };
  let lastWeapon = null;
  // The engine's weapon profile, then the weapon spells on it (Magic Weapon, Shillelagh, True Strike: js/spellfx.js)
  const wProf = (p, w) => { let wp = F.weaponProfile(p, w); if (window.WildShape) wp = WildShape.weapon(wp, w, p); return window.SpellFX ? SpellFX.weapon(wp, w, p) : wp; };
  const wpOf = w => wProf(profile(), w);
  const toHit = w => wpOf(w).toHit;
  function bestWeapon(ranged) {
    const ws = (window.Equip ? Equip.usable() : S.weapons).filter(w => (ranged === undefined || ranged === null || (w.range === 'ranged') === ranged) && (typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0) && !(window.Ammo && Ammo.why(w)));
    return ws.sort((a, b) => avgDmg(b) - avgDmg(a) || toHit(b) - toHit(a))[0] || null;
  }
  function diceAvg(expr) { let t = 0; String(expr || '').replace(/\s+/g, '').split(/(?=[+-])/).forEach(part => { const sg = part[0] === '-' ? -1 : 1; part = part.replace(/^[+-]/, ''); const m = part.match(/^(\d*)d(\d+)$/); if (m) t += sg * (parseInt(m[1]) || 1) * (parseInt(m[2]) + 1) / 2; else t += sg * (parseInt(part) || 0); }); return t; }
  function avgDmg(w) { const wp = wpOf(w); return diceAvg(wp.dmgDice) + wp.dmgBonus + wp.toHit * 0.5; }
  // A weapon's damage against a Resistance "from nonmagical attacks": a +N weapon, a magic item, Magic Weapon (wp.magic / wp.item);
  // silvered or adamantine by its name.
  const dmgOpts = (w, wp) => ({ magical: !!((wp && (wp.magic || wp.item)) || (w && w.magical)), silvered: /silver/i.test(String((w && w.name) || '')), adamantine: /adamantine/i.test(String((w && w.name) || '')) });

  // Everything a weapon attack does: advantage from features, rerolls, riders, damage, masteries.
  // opts: {target (enemy), flurry, noMod, quiet, bonusAttack}
  // the attack's own block first in the log, then what was written while it resolved (js/utils.js logHeadFirst)
  function attackWith(w, opts = {}) { return logHeadFirst(/^⚔️ \*\*/, () => attackWith0(w, opts)); }
  function attackWith0(w, opts = {}) {
    if (autoMastery()) cache = null;   // weapons changed since the last redraw: the mastery picks follow them before this attack, not after
    const p = profile(), h = host(), s = h.st;
    let target = opts.target || currentTarget();
    const blockedWhy = pcAttackBlock(target ? target.id : undefined);
    if (blockedWhy) { logMsg(`🚫 ${who()} can't attack: ${blockedWhy}.`); return { blocked: blockedWhy }; }
    { const no = window.Ammo ? Ammo.why(w) : ''; if (no) { logMsg(`🚫 ${who()} can't attack with ${w.name}: ${no}.`); return { blocked: no }; } }     // no ammunition, Loading, a Shield with a Two-Handed weapon (js/ammo.js)
    if (window.Ammo) Ammo.fired(w, target);
    if (target && window.MonsterTraits && MonsterTraits.redirect) target = MonsterTraits.redirect(target) || target;   // Redirect Attack: a foe's Reaction swaps in an ally (js/montraits.js)
    lastWeapon = w;
    if (!S.combat.active && !opts.flurry && !opts.keepTurn) s.turn = {};   // out of combat, each attack counts as a new turn (Sneak Attack, Stunning Strike...)
    const wp = wProf(p, w);
    const t = T(target);
    // bonusAttack: a Bonus Action attack (the extra Light-weapon attack, Hew, Pole Strike) or a Reaction attack isn't part of the Attack action (Heavy Weapon Mastery)
    const ctx = { target: t || {}, wp, flurry: !!opts.flurry, bonusAttack: !!(opts.bonusAttack || opts.reaction || (window.Equip && Equip.bonusAttack && !Equip.nickAttack)) };
    const lines = [`⚔️ **${w.name}**${target ? ` → ${target.name}` : ''}${opts.flurry ? ' (Flurry of Blows)' : ''}`];
    let result = { hit: false };
    withBuf(lines, () => {
      const hv = window.Ammo ? Ammo.heavy(w, wp) : '';                                     // a Heavy weapon in weak hands
      const sit = window.Situations ? Situations.pcAttack(w, wp, target) : null;           // underwater (js/situations.js)
      // Brutal Strike can't be used on a roll with Disadvantage (conditions, range, the override...): ask before choosing it
      ctx.hasDis = d20Mods('attack', wp.ability, { dis: [hv, sit && sit.dis].filter(Boolean).join(', ') || false, target, ranged: wp.ranged }).dis.length > 0;
      const am = FR.attackMods(h, ctx);
      if (ctx.brutal && am.dis.length) { ctx.brutal = false; am.adv.unshift('Reckless Attack'); }   // a feature's own Disadvantage
      if (hv) am.dis.push(hv);
      if (sit && sit.dis) am.dis.push(sit.dis);
      if (sit && sit.adv) am.adv.push(sit.adv);                                          // Mounted Combatant (js/mounts.js)
      { const la = window.WildShape && WildShape.attackAdv ? WildShape.attackAdv(w, target) : ''; if (la) am.adv.push(la); }   // a stat block's attack line: "(with Advantage if the target is Grappled by the mimic)"
      const reasons = [...new Set([...advSources(`attack_${wp.ability}`).filter(n => n !== 'Reckless Attack'), ...am.adv])];
      if (target && target.fxEffects) {
        const adv = target.fxEffects.filter(x => x.mods.attackersAdv);
        if (adv.length) { adv.forEach(x => reasons.push(x.name)); target.fxEffects = target.fxEffects.filter(x => !x.mods.attackersAdv); }
      }
      const r = d20Test('attack', wp.ability, { adv: reasons.length > 0, reasons, dis: am.dis.length ? am.dis.join(', ') : false, target, ranged: wp.ranged });
      const adv = /^Advantage:/.test(r.notes[0] || ''), dis = /^Disadvantage:/.test(r.notes[0] || '');
      const bonus = wp.toHit + am.toHit;
      const ex = r.extra && r.extra.total ? r.extra : null;     // Bless / Bane dice from spell effects
      let d20 = r.roll, total = d20 + bonus - r.penalty + (ex ? ex.total : 0);
      const ac = target && target.ac ? parseInt(target.ac) : null;
      lines.push(`To hit: d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**${wp.why.length ? ` *(${wp.why.join(', ')})*` : ''}`);
      if (r.notes.length) lines.push(`*${r.notes.join('; ')}*`);
      if (ctx.brutal) lines.push("*Brutal Strike: no Advantage from Reckless Attack on this attack (given up for Brutal Strike's extra damage and effect on a hit)*");
      let forceHit = false;                                     // a feature turned the miss into a hit (Peerless Aim): it lands even on a natural 1
      if (!r.autoFail) {
        const re = FR.onD20(h, 'attack', { d20, total }, { dc: ac != null ? ac : undefined });
        if (re) { if (re.d20 !== d20 || re.total !== total) lines.push(`*${re.note}: now ${re.total}*`); else lines.push(`*${re.note}*`); d20 = re.d20; total = re.total; forceHit = !!re.forceHit; }
      }
      const nat20 = d20 === 20, nat1 = d20 === 1;
      let hit = !nat1 && !r.autoFail, crit = !r.autoFail && d20 >= p.critRange;
      if (ac != null) {
        hit = !r.autoFail && (forceHit || nat20 || (!nat1 && total >= ac));
        if (hit && r.autoCrit) { crit = true; lines.push('*Hit from within 5 ft on a paralyzed/unconscious target: automatic critical*'); }   // engine/rules.js: any attack from within 5 ft, a bow too; a Reach weapon from 10 ft is not
      }
      if (sit && sit.miss) { hit = false; lines.push(`*${sit.miss}*`); }
      let parry = null;                                         // Parry, Riposte, Protective Magic: a foe's Reaction raises its AC (js/reactions.js)
      if (hit && ac != null && !nat20 && target && window.Reactions && Reactions.foeParry) { parry = Reactions.foeParry(target, { total, ac, melee: !wp.ranged }); if (parry) { lines.push(parry.line); hit = false; } }
      if (!hit) crit = false;
      if (crit && d20 < 20 && d20 >= p.critRange) lines.push(`*Critical hit on a ${d20} (${p.critRange}-20)*`);   // an automatic critical says so above, not "on a 12 (19-20)"
      if (ac != null) lines.push(hit ? `**${crit ? 'CRITICAL HIT' : 'HIT'}** (AC ${ac})` : `**MISS** (AC ${ac})`);
      else if (crit) lines.push('✨ **CRITICAL**');
      result = { hit, crit, d20 };
      if (hit) {
        if (window.WildShape && WildShape.rePick) WildShape.rePick(wp, w, { target, adv: adv && !dis });      // a stat block's other dice "if the target is Bloodied", "if it had Advantage" (js/wildshape.js)
        const base = rollDice(wp.dmgDice, crit);
        const mod = opts.noMod ? wp.dmgBonus - Math.max(0, p.mods[wp.ability]) : wp.dmgBonus;     // Cleave, the off-hand attack: no positive ability modifier, but Rage, magic +N and the like still add
        const parts = [{ amount: base.total + mod, type: String(wp.dmgType).toLowerCase(), text: `${base.text} ${fmtMod(mod)}` }];
        const extra = FR.onHit(h, Object.assign(ctx, { crit, adv: adv && !dis, dis: dis && !adv, natural: d20, base: { text: base.text, amount: base.total + mod } }));
        extra.forEach(x => parts.push(x));
        if (window.SpellFX && target) SpellFX.hitParts(target, crit, wp).forEach(x => parts.push(x));     // True Strike, Hex, Enlarge/Reduce (wp: a weapon hit)
        if (window.WildShape) WildShape.onHit(w, crit, parts, lines, target, adv && !dis);                                  // a Beast form's venom, and what else its hit does
        if (window.Poisons && target) Poisons.onHit(w, wp, target, crit, parts, lines);                // a coated weapon (js/poisons.js)
        { const sl = window.Ammo && Ammo.slayHit ? Ammo.slayHit() : null;      // Ammunition of Slaying at its creature type (js/ammo.js): DC 17 CON, 6d10 Force, half on a success
          if (sl && target && target.ac) { const ok = enemySave(target, 'con', 17, sl.name), r = rollDice('6d10', crit), n = ok ? Math.floor(r.total / 2) : r.total; parts.push({ amount: n, type: 'force', text: `${r.text}${ok ? ' halved' : ''} Force (${sl.name})` }); } }
        const totalDmg = Math.max(1, sum(parts.map(x => x.amount)));
        // one type: "12 Slashing". Several (a Smite's Radiant on a sword): the total, then each type's share
        const byType = {}; parts.forEach(x => { const k = String(x.type || wp.dmgType || '').toLowerCase(); byType[k] = (byType[k] || 0) + (x.amount || 0); });
        const kinds = Object.keys(byType).filter(k => k && byType[k] > 0);
        const dmgLabel = kinds.length > 1 && sum(kinds.map(k => byType[k])) === totalDmg ? `**${totalDmg}** (${kinds.map(k => `${byType[k]} ${cap(k)}`).join(' + ')})` : `**${totalDmg} ${wp.dmgType}**`;
        lines.push(`Damage: ${parts.map(x => x.text).join(' + ')} = ${dmgLabel}${wp.dmgWhy.length ? ` *(${wp.dmgWhy.join(', ')})*` : ''}`);
        if (window.KnockOut) KnockOut.melee = !wp.ranged;      // a melee hit can knock out instead (js/knockout.js)
        let dealt = totalDmg;
        // the foe's Immunities, Resistances, Vulnerabilities and the underwater Fire Resistance (js/situations.js); a coated weapon's
        // poison is already adjusted (js/poisons.js). A magic weapon gets past a Resistance "from nonmagical attacks".
        const typed = {}; parts.forEach(x => { if (x.adjusted) return; const k = String(x.type || wp.dmgType || '').toLowerCase(); typed[k] = (typed[k] || 0) + (x.amount || 0); });
        if (target && target.ac && window.Situations) { const fd = Situations.foeDamage(target, totalDmg, typed, dmgOpts(w, wp)); if (fd.note) { dealt = fd.amount; lines.push(`*${fd.note}: ${target.name} takes ${dealt}*`); } }
        if (target && target.ac) lines.push(damageEnemy(target, dealt, byType));      // byType: for a Cloaker's split (Monsters.attachShare)
        if (target && window.WildShape && WildShape.afterHit) WildShape.afterHit(w, target, lines);     // a stat block's pounce: a save or Prone after a run-up
        if (window.KnockOut) KnockOut.melee = false;
        result.damage = dealt;
      } else {
        if (ctx.brutal) (h.st.turn = h.st.turn || {}).brutal = true;      // Brutal Strike was used on this attack: a miss spends it too (once a turn)
        const mp = FR.onMiss(h, ctx);
        if (window.Poisons) Poisons.onMiss(w, wp, lines);                                              // a coated arrow is lost with its poison
        const g = sum(mp.map(x => x.amount));
        if (g && target && target.hp > 0) { const gt = {}; mp.forEach(x => { const k = String(x.type || wp.dmgType || '').toLowerCase(); gt[k] = (gt[k] || 0) + (x.amount || 0); }); lines.push(`${mp.map(x => x.text).join(' + ')}: ${damageEnemyTyped(target, g, gt, dmgOpts(w, wp))}`); }   // Graze
      }
    });
    logMsg(lines.join('\n'));
    flushAfter();
    refreshSheet(); renderEnemies();
    return result;
  }
  // Average damage of the Auto character's weapon attacks this action, or of its damage cantrip: what a spell has to beat.
  function autoAttackChoiceQuiet() {
    const w = bestWeapon(), p = profile();
    if (w) return Math.max(0, avgDmg(w) - wpOf(w).toHit * 0.5) * p.attacks;
    if (typeof autoDamageCantrips !== 'function' || !window.Spells) return 0;
    const t = currentTarget(), c = autoDamageCantrips()[0]; if (!c || !t) return 0;
    const pv = Spells.preview(c.spell, t.id); return pv && pv.max ? (pv.min + pv.max) / 2 : 0;
  }
  function flushAfter() { while (after.length) { const fn = after.shift(); try { fn(); } catch (e) { console.error(e); } } }
  function rollAttack(id) {
    const w = S.weapons.find(x => x.id === id); if (!w) return;
    return attackWith(w);
  }

  function attackPreview(w, target) {
    const p = profile(), wp = wProf(p, w), s = st();
    const m = String(wp.dmgDice).match(/^(\d*)d(\d+)$/);
    const n = m ? (parseInt(m[1]) || 1) : 0, sides = m ? parseInt(m[2]) : 0, flat = m ? 0 : (parseInt(wp.dmgDice) || 0);
    const notes = [...wp.why, ...wp.dmgWhy];
    if (p.hooks.sneakAttack && (wp.finesse || wp.ranged) && (!s.turn.sneak || !S.combat.active)) notes.push(`Sneak Attack ${Math.ceil(F.classLevelOf(p, 'Rogue') / 2)}d6 (with Advantage or an ally)`);
    if (target && s.mark != null && String(s.mark) === String(target.id)) notes.push(`Hunter's Mark +${p.classLevel('Ranger') >= 20 ? '1d10' : '1d6'}`);
    if (wp.mastery) notes.push(`Mastery: ${wp.mastery}`);
    if (p.critRange < 20) notes.push(`Crit on ${p.critRange}-20`);
    if (s.on['Divine Smite']) notes.push('Divine Smite ready');
    return { toHit: wp.toHit, dmg: `${wp.dmgDice}${wp.dmgBonus ? fmtMod(wp.dmgBonus) : ''} ${String(wp.dmgType).toLowerCase()}`, min: Math.max(1, n + flat + wp.dmgBonus), max: Math.max(1, n * sides + flat + wp.dmgBonus), critRange: p.critRange, notes, ability: wp.ability };
  }
  const attacksPerAction = () => Math.max(profile().attacks, window.WildShape ? WildShape.multi() : 0);      // a Beast form's Multiattack

  // Extra healing when you cast a healing spell with a slot: Disciple of Life (2 + slot level), Supreme Healing
  // (the dice at their maximum; info = {dice, rolled}), and Blessed Healer (you regain 2 + slot level when the
  // spell heals someone else). js/spellcast.js calls this.
  let blessedBusy = false;
  function healBonus(spell, slotLevel, targetId, info) {
    const p = profile(), lvl = spellLevelNum(spell.level), slot = slotLevel || lvl;
    if (!lvl || !F.HEAL_SPELLS.test(String(spell.name || ''))) return null;
    const parts = [];
    const dol = F.healBonusFor(p, { spell, level: lvl, slotLevel: slot }); if (dol) parts.push([dol, `Disciple of Life +${dol}`]);
    const top = F.maxHealTopUp(p, Object.assign({}, info || {})); if (top) parts.push([top, 'Supreme Healing: dice at their maximum']);
    if (p.has('Blessed Healer') && slot > 0 && targetId && targetId !== P.activeId) {
      const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0;
      // once per cast, even when the spell heals several creatures
      if (hp > 0 && hp < max && !blessedBusy) { blessedBusy = true; setTimeout(() => { blessedBusy = false; }, 0); logMsg(`✨ **Blessed Healer**: you regain **${healHP(2 + slot)}** HP.`); }
    }
    return parts.length ? { amount: sum(parts.map(x => x[0])), why: parts.map(x => x[1]).join(', '), heal: true } : null;
  }

  // Extra damage on a cantrip (Agonizing Blast, Potent Spellcasting, Empowered Evocation).
  // Extra on a cast: cantrip damage (Agonizing Blast...) or healing (Disciple of Life: 2 + slot level).
  // Feature riders that ride on spell damage (rider spell: true; a pack's Aasimar Celestial Revelation): the parts
  // they add when one of your spells damages foe e, by an attack roll or a save. Their once-per-turn flags are the
  // same as on a weapon hit. Returns [{amount, type, text}].
  // A party member (not the one on screen) takes damage from a feature: their own resistances and reactions apply.
  function hurtMember(id, amount, type, label) {
    const m = memberById(String(id)); if (!m || !m.data || String(id) === String(P.activeId) || !(amount > 0)) return;
    asMember(String(id), () => {
      const inc = incoming([{ amount, type: String(type || '').toLowerCase() }], { attack: false }), take = inc ? inc.total : amount;
      if (inc && inc.lines && inc.lines.length) logMsg(inc.lines.join('\n'));
      const why = inc && inc.notes ? inc.notes.filter(Boolean) : [];
      if (why.length || take !== amount) logMsg(`💥 ${who()}: ${amount} ${String(type || '').toLowerCase()} from ${label} becomes **${take}**${why.length ? ` *(${why.join('; ')})*` : ''}.`);
      if (take > 0) damagePlayer(take, label);
    });
  }
  function spellRiderParts(e, o = {}) {
    if (!e) return [];
    const h = host(), parts = [], rs = (h.p.riders || []).filter(x => x.r && x.r.spell);
    if (!rs.length) return parts;
    const lines = [];
    withBuf(lines, () => rs.forEach(x => F.applyRider(h, x, { spell: true, target: T(e), crit: !!o.crit, wp: {}, save: !!o.save }, parts)));
    if (lines.length) logMsg(lines.join('\n'));
    cache = null;
    return parts;
  }
  function spellDamageBonus(spell, slotLevel) {
    const p = profile(), lvl = spellLevelNum(spell.level);
    if (lvl) {
      const n = F.healBonusFor(p, { spell, level: lvl, slotLevel: slotLevel || lvl });
      if (n) return { amount: n, why: `Disciple of Life +${n}`, heal: true };
    }
    // cantrip bonuses, and bonuses by school or damage type (Empowered Evocation, Elemental Affinity) at any level
    const xs = F.spellDamageParts(p, { spell, level: lvl });
    if (!xs.length) return null;
    return { amount: sum(xs.map(x => x.amount)), why: xs.map(x => `${x.src} +${x.amount}`).join(', ') };
  }

  // ------------------------------------------------------------------
  // DEFENSE: attacks and damage against the character on screen
  // ------------------------------------------------------------------
  // Extra Advantage/Disadvantage for a monster's attack on you (Dodge, Reckless Attack, Sap...).
  function defenseReasons(e) {
    const h = host(), s = h.st;
    const dm = FR.defenseMods(h, { attackerId: e.id, incapacitated: !!pcRestrictions().blocked.action });
    const out = { adv: dm.adv.filter(x => x !== 'target is attacking recklessly'), dis: dm.dis.slice(), noAdv: dm.noAdv };
    if (s.dodging && dodgeHolds()) out.dis.push('you are Dodging');
    const sap = (e.fxEffects || []).find(x => (x.mods.dis || []).includes('attack'));
    if (sap) { out.dis.push(sap.name); if (!sap.mods.sticky) e.fxEffects = e.fxEffects.filter(x => x !== sap); }
    return out;
  }
  // Damage parts coming at you: reactions, resistances, Evasion. Returns {total, notes}.
  // parts [{amount, type}], ctx {attack, melee, source (enemy), crit}
  function incoming(parts, ctx = {}) {
    const h = host(), p = h.p;
    let notes = []; const lines = [];
    withBuf(lines, () => {
      const src = ctx.source ? T(ctx.source) : null;
      const r = FR.onDamaged(h, parts.map(x => ({ amount: x.amount, type: String(x.type || '').toLowerCase() })), { attack: !!ctx.attack, melee: !!ctx.melee, source: src, crit: !!ctx.crit });
      parts = r.parts; notes = r.notes;
      const resist = p.resist.concat(partyAura().resist, window.SpellFX ? SpellFX.resist() : []), immune = p.immune.concat(window.SpellFX ? SpellFX.immuneDmg() : []);   // an ally's aura can give Resistance (Aura of Warding)
      parts = parts.map(x => {
        if (immune.includes(x.type)) { notes.push(`immune to ${x.type}`); return Object.assign({}, x, { amount: 0 }); }
        if (resist.includes(x.type) || resist.includes('all') || (resist.includes('all but force') && x.type !== 'force')) { notes.push(`Resistance to ${x.type}`); return Object.assign({}, x, { amount: Math.floor(x.amount / 2) }); }
        return x;
      });
    });
    return { total: sum(parts.map(x => x.amount)), notes: [...new Set(notes)], lines, parts };
  }
  // You are about to drop to 0 HP: Relentless Endurance, Relentless Rage. Returns the HP to stay at, or 0.
  function dropToZero() {
    const lines = [];
    const keep = withBuf(lines, () => FR.onDropToZero(host(), {}));
    if (lines.length) logMsg(lines.join('\n'));
    if (keep) cache = null;
    return keep;
  }
  // A d20 Test you rolled: Luck, Reliable Talent, Indomitable, Bardic Inspiration... opts {dc, ability, proficient}
  // Spell attacks come here too (kind 'attack', opts {dc: the AC, spell: true}); forceHit: a feature turned the miss into a hit.
  function adjustD20(kind, r, total, opts = {}) {
    const lines = [];
    const out = withBuf(lines, () => FR.onD20(host(), kind, { d20: r.roll, total }, opts));
    if (!out && !lines.length) return null;
    return { roll: out ? out.d20 : r.roll, total: out ? out.total : total, note: [out && out.note, ...lines.map(l => l.replace(/^✨ /, ''))].filter(Boolean).join('; '), forceHit: !!(out && out.forceHit) };
  }

  // ------------------------------------------------------------------
  // TURNS, COMBAT AND RESTS
  // ------------------------------------------------------------------
  // Conditions and effects a feature put on someone, timed to a creature's turn.
  function tick(id, when) {
    S.enemies.forEach(e => {
      Object.keys(e.conditions || {}).forEach(k => {
        const c = e.conditions[k];
        if (c && c.fxTurns && String(c.of) === String(id) && c.tick === when) { c.fxTurns--; if (c.fxTurns <= 0) { delete e.conditions[k]; logMsg(`⌛ ${e.name} is no longer ${cap(k)}.`); } }
      });
      if (when === 'start' && e.fxEffects) e.fxEffects = e.fxEffects.filter(x => String(x.of) !== String(id));
    });
  }
  // Start of the on-screen character's turn (startOfPlayerTurn calls this).
  function turnStart() {
    const s = st();
    s.turn = {}; s.reactionUsed = false; s.dodging = false;
    const lines = [];
    withBuf(lines, () => {
      const h = host();
      if (S.combat.active && !s.combat) { s.combat = true; FR.onInitiative(h).forEach(m => log(m)); }
      FR.onTurnStart(h).forEach(m => log(m));
    });
    if (lines.length) logMsg(lines.join('\n'));
    cache = null;
  }
  // The current combatant's turn is ending (nextTurn calls this before moving on).
  function turnEnds() {
    const o = S.combat.order[S.combat.turn]; if (!o) return;
    tick(o.id, 'end');
    if (o.id === P.activeId) {
      const sm = st(); if (sm.on && sm.on['Divine Smite']) { delete sm.on['Divine Smite']; if (sm.smiteFree) { host().restore("Paladin's Smite", 1); sm.smiteFree = false; } logMsg('✨ Divine Smite was not used this turn: nothing spent.'); }   // its Bonus Action comes right after a hit, this turn
      const lines = []; withBuf(lines, () => { FR.onTurnEnd(host()).forEach(m => log(m)); });
      if (lines.length) logMsg(lines.join('\n'));
      flushAfter();   // what a feature queued for after its lines (Inner Radiance burning an ally)
    }
  }
  function endCombat() {
    const stop = d => {
      const s = d.fx || (d.fx = {}); s.on = s.on || {};
      Object.keys(s.on).forEach(n => { delete s.on[n]; });
      s.combat = false; s.turn = {}; s.vex = {}; s.studied = {}; s.dodging = false; s.reactionUsed = false; s.armed = {};
    };
    st(); stop(S);
    (P.members || []).forEach(m => { if (m.id !== P.activeId && m.data) stop(m.data); });
    S.enemies.forEach(e => { delete e.fxEffects; });
    cache = null;
  }
  function rest(kind) {
    const lines = [];
    withBuf(lines, () => { const h = host(); FR.onRest(h, kind).forEach(m => log(m)); });
    const s = st();
    s.on = {}; s.dodging = false; s.turn = {};
    if (kind === 'long' && tracker('Heroic Inspiration')) s.heroic = false;   // the Heroic Inspiration tracker covers it
    // an effect a feature put on someone "until your next rest" (use.self with untilRest) ends here
    const overAt = x => !(x && x.untilRest && (kind === 'long' || x.untilRest === 'short'));
    if ((S.effects || []).some(x => !overAt(x))) S.effects = S.effects.filter(overAt);
    (P.members || []).forEach(m => { if (m.id !== P.activeId && m.data && m.data.effects) m.data.effects = m.data.effects.filter(overAt); });
    if (lines.length) logMsg(lines.join('\n'));
    cache = null;
  }
  // Another member's saved data gets Bardic Inspiration.
  function giveInspiration(memberId, die, from) {
    const m = memberById(memberId); if (!m) return false;
    if (memberId === P.activeId) { st().inspiration = { die, from }; return true; }
    m.data.fx = m.data.fx || {}; m.data.fx.inspiration = { die, from }; return true;
  }

  // ------------------------------------------------------------------
  // USING FEATURES (buttons, the Features bar, Auto mode)
  // ------------------------------------------------------------------
  function usableList() { return FR.usable(profile()); }
  function find(name, option) { return F.findUsable(profile(), name, option); }
  // A card's name for the log, with the option picked at Sync for it: "Variable Trait (1st): Counting Sheep"
  function labelOf(t) { const e = profile().list.find(x => x.name === t.name && x.choice); return e ? `${e.name}: ${e.choice.name}` : t.name; }
  // The feature a card stands for: its own name when that is a feature ("Variable Trait (1st)"), else the name
  // without the brackets a card adds to it ("Divine Order (Protector)", "Feat: Magic Initiate (Cleric)").
  const nameOf = t => find(t.name) ? t.name : baseName(t.name);
  const featOf = t => { const b = baseName(t.name); return find(t.name) || (b !== t.name ? find(b) : null); };
  // Why a feature card on the action bar can't be pressed now ('' = it can): Arcane Recovery works by itself on a Short Rest,
  // and a card with no uses left and nothing to pay for it instead (no options, no orCost) has nothing to do (js/battle.js).
  function barWhy(t) {
    const f = t && featOf(t); if (!f) return '';
    const u = f.u, hook = (u.choice && u.choice.hook) || (u.def && u.def.hook);
    if (hook === 'arcaneRecovery' && !u.use) return 'It works by itself when you finish a Short Rest';
    const empty = t.max > 0 && t.used >= t.max && !t.pool && !(t.max > 20) && !t.toggleEffects;
    if (empty && handles(t) && u.name !== 'Innate Sorcery' && !(u.use && u.use.orCost) && !(u.def && u.def.armable) && !F.optionsOf(profile(), u).length)
      return `None left${typeof rechargeLabel === 'function' && rechargeLabel(t) ? ` (${rechargeLabel(t)})` : ''}`;
    return '';
  }
  // Is this tracker one FX should run (it has an action, a toggle or an effect)?
  function handles(t) {
    if (!t || /^Feat:/.test(t.name)) return false;
    const f = featOf(t); if (!f) return false;
    const u = f.u;
    return !!(u.use || u.toggle || u.options || (u.act && u.act !== 'free') || (u.def && u.def.armable) || F.optionsOf(profile(), u).length);
  }
  const slugOf = n => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  function spellInfo(name) { const D = window.SRDEngine && SRDEngine.SPELLS; return D ? (D[slugOf(name)] || Object.values(D).find(x => String(x.name || '').toLowerCase() === String(name).toLowerCase()) || null) : null; }
  // What a tracker or spell costs. Spells: their casting time when known, else null so the caller decides.
  function costOf(x) {
    if (!x) return 'free';
    if (x.level !== undefined && x.name && x.max === undefined) {
      const info = spellInfo(x.name);
      const ct = String((info && (info.castTime || info.casting_time || info.castingTime)) || x.castTime || x.castingTime || '');
      if (!ct) return null;
      return /bonus/i.test(ct) ? 'bonus' : /reaction/i.test(ct) ? 'reaction' : /action/i.test(ct) ? 'action' : null;
    }
    const f = featOf(x); if (!f) return x.cost || 'free';
    return actCost(f.u.act);
  }
  function actCost(act) { return act === 'bonus' ? 'bonus' : act === 'reaction' ? 'reaction' : (act === 'action' || act === 'magic' || act === 'attack') ? 'action' : 'free'; }
  // Does pressing this feature open its option window first?
  const asksOption = (p, u) => F.optionsOf(p, u).length > 0 && !(u.toggle && host().isOn(u.name));
  function pickOption(title, options, unit = 'point') {
    return new Promise(resolve => {
      openModal(title, options.map((o, i) => `<button class="modal-choice-btn" data-i="${i}"><strong>${esc(o.name)}</strong><span>${esc(o.text || '')}${o.cost ? ` (${o.cost} ${unit}${o.cost > 1 ? 's' : ''})` : ''}</span></button>`).join('') + '<button class="modal-skip" data-i="-1">Cancel</button>', () => resolve(null));
      document.querySelectorAll('#modalContent button').forEach(b => { b.onclick = () => { closeModal(); resolve(options[parseInt(b.dataset.i)] || null); }; });
    });
  }
  // Does pressing this feature harm or hinder a living foe? Returns that foe (the one named in the log) or null.
  // Outside a fight such a feature is a surprise strike, the same as a weapon attack (js/initiative.js): it is used
  // at once, then Initiative is rolled. Hostile: a save against foes (Breath Weapon, Turn Undead with Undead there,
  // Frightening Presence...), Flurry of Blows and other extra strikes, Hunter's Mark, and pack code that attacks or
  // damages foes. Buffs, heals, movement and riders armed for a later hit stay free (that hit starts the fight).
  const HOSTILE_CODE = ['phbArcher', 'phbBeast', 'phbWrath', 'phbClairvoyant', 'phbSearingVengeance'];
  function hostileFoe(u, opt, use_, opts) {
    const live = e => !!e && e.hp > 0 && S.enemies.includes(e);
    const picked = () => { const t = opts.target ? (enemyById(opts.target.id) || null) : currentTarget(); return live(t) ? t : null; };
    if (use_.arm || use_.cunning) return null;
    if (use_.save && !use_.ally) {
      let foes = use_.area ? S.enemies.filter(live) : [picked()].filter(Boolean);
      if (use_.only) foes = foes.filter(e => new RegExp(use_.only, 'i').test(T(e).type));     // Turn Undead: only Undead are affected
      if (!foes.length) return null;
      const t = picked(); return t && foes.includes(t) ? t : foes[0];
    }
    if (use_.flurry || use_.strike || use_.mark) return picked();
    const code = use_.run || (u.toggle && !host().isOn(u.name) ? u.def.hook : null);        // Wrath of the Sea strikes as it starts
    if (code && HOSTILE_CODE.includes(code)) return picked() || S.enemies.find(live) || null;
    return null;
  }
  // opts: {economy: spend Bonus Action / action here (Auto mode and FX's own buttons), target, quiet}
  // Feet from the character on screen to party member id on the grid map; null off the map (party members have no distance there).
  const memberGap = id => (window.BattleMap && BattleMap.on && BattleMap.on() && BattleMap.between ? BattleMap.between(String(P.activeId), String(id)) : null);
  const outOfTouch = id => String(id) !== String(P.activeId) && (memberGap(id) || 0) > 5;     // Lay on Hands' touch, handing over a potion
  // Who drinks the potion: you, or a hurt companion. Resolves to a member id, or null (cancelled).
  function askDrinker(name, others, title) {      // title: another question, and only the others to pick from (Bardic Inspiration)
    return new Promise(resolve => {
      const row = (id, label, hp) => `<button class="modal-choice-btn" data-id="${esc(id)}"><strong>${esc(label)}</strong><span>${hp}</span></button>`;
      openModal(title || `🧪 ${name}: who drinks it?`, (title ? '' : row(P.activeId, `${who()} (drink it)`, `${$('charHP').value}/${$('charMaxHP').value} HP`)) + others.map(m => row(m.id, memberName(m), `${memberHP(m).hp}/${memberHP(m).max} HP${memberHP(m).hp <= 0 ? ' (down)' : ''}`)).join(''), () => resolve(null));
      document.querySelectorAll('#modalContent .modal-choice-btn').forEach(b => { b.onclick = () => { closeModal(); resolve(b.dataset.id); }; });
    });
  }
  function use(name, option, opts = {}) {
    if (name === 'Wild Shape' && window.WildShape && !opts.shaped) return WildShape.use(opts, o => use(name, option, Object.assign({}, o, { shaped: true })));   // pick the Beast form first
    const p = profile(), h = host(), s = h.st;
    if (name === 'Divine Smite') {
      if (s.on['Divine Smite']) { delete s.on['Divine Smite']; if (s.smiteFree) { h.restore("Paladin's Smite", 1); s.smiteFree = false; } logMsg('✨ Divine Smite cancelled.'); }
      else {
        // a Bonus Action right after a melee hit (2024 PHB): armed now, paid only on the hit (engine/features.js), dropped at the end of the turn
        if (S.combat.active && !h.bonusFree()) { logMsg(`🚫 ${who()} can't use Divine Smite: Bonus Action already used this turn.`); refreshSheet(); return false; }
        const free = F.left(h, "Paladin's Smite") > 0;    // Paladin's Smite: the first one each Long Rest is free
        if (!free && !slotLevels().length) { logMsg('⚠️ No spell slots left for Divine Smite.'); refreshSheet(); return false; }
        s.on['Divine Smite'] = true;
        logMsg(`✨ Divine Smite **ready**: your next melee weapon hit this turn ${free ? "uses your free Paladin's Smite" : 'spends your lowest spell slot'}. A miss spends nothing.`);
      }
      refreshSheet(); return true;
    }
    if (name === "Move Hunter's Mark") { const t = opts.target || currentTarget(); if (!t) return false; s.mark = t.id; logMsg(`✨ Hunter's Mark moves to ${t.name}.`); refreshSheet(); return true; }
    const found = find(name, option);
    if (!found) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} no usable feature "${name}".`); return false; }
    const { u } = found; let opt = found.opt;
    if (u.def && u.def.armable && !option) return use(u.def.armable, null, opts);   // the Paladin's Smite card arms Divine Smite (its free use is spent on the hit)
    // an item with charges put in the Inventory since the last Sync (a Wand of Magic Missiles): its charges card is made now, full, as Use in the Inventory does
    if (u.def && u.def.item && u.def.uses !== undefined && !findTracker(u.name)) { const pe = profile().list.find(e => e.source === 'item' && e.name === u.name); if (pe) { ensureTracker(pe, 'item'); cache = null; } }
    // a healing potion: drink it, or give it to a hurt companion within 5 ft (2024: the same Bonus Action; on the map only, see memberGap)
    const potion = !!(u.def && u.def.item && /potion/i.test(u.name));
    if ((potion || u.name === 'Lay on Hands') && opts.targetMember && outOfTouch(opts.targetMember)) { logMsg(`🚫 Can't use ${u.name} on ${memberName(memberById(opts.targetMember))}: ${memberGap(opts.targetMember)} ft away, it needs them within 5 ft.`); return false; }
    if (!opts.targetMember && !opts.auto && (u.use || (u.def && u.def.use) || {}).inspire) {        // Bardic Inspiration: which ally gets the die
      const al = P.members.filter(m => m.id !== P.activeId && memberUp(m));
      if (al.length > 1) { askDrinker(u.name, al, `🎵 ${u.name}: which ally gets the die?`).then(id => { if (id) use(name, option, Object.assign({}, opts, { targetMember: id })); }); return true; }
    }
    if (!opts.targetMember && !opts.self && !opts.auto && potion && (u.def.use || {}).heal) {
      const others = P.members.filter(m => m.id !== P.activeId && !memberDead(m) && memberHP(m).hp < memberHP(m).max && !outOfTouch(m.id));
      if (others.length) { askDrinker(u.name, others).then(id => { if (id) use(name, option, Object.assign({}, opts, id === P.activeId ? { self: true } : { targetMember: id })); }); return true; }
    }
    // a named option the character doesn't have (not learned, or a higher level) is refused, never swapped for another
    if (option && !opt && (u.options || (u.def && u.def.options) || []).some(o => o.name === option)) { logMsg(`⚠️ Can't use ${u.name}: ${option} isn't available to this character yet.`); return false; }
    const options = F.optionsOf(p, u);
    if (!opt && options.length && !(u.toggle && h.isOn(u.name))) {
      if (opts.auto) opt = options[0];
      else {
        pickOption(u.name, options, u.def.item ? 'charge' : 'point').then(o => {
          if (!o) return;
          // The button that opened this window (js/battle.js useFeature and Battle.extra) returned before it was answered,
          // so the pick pays the action or Bonus Action here. Arming a rider and a Cunning Strike choice stay free.
          const B = window.Battle, pay = !opts.economy && S.combat.active && B && B.spend && !(o.use && (o.use.arm || o.use.cunning)) ? actCost(o.act || u.act) : 'free';
          const why = pay !== 'free' && B.costWhy(pay); if (why) { logMsg(`🚫 Can't use ${u.name}: ${o.name}: ${why}.`); return; }
          if (use(name, o.name, opts) && pay !== 'free') { B.spend(pay); B.render(); }
        });
        return true;
      }
    }
    const use_ = (opt && opt.use) || u.use || {};
    const act = (opt && opt.act) || u.act;
    const label = opt ? `${u.name}: ${opt.name}` : (u.label || u.name);   // u.label names the option picked at Sync
    const r = pcRestrictions();
    if (u.toggle && h.isOn(u.name) && !(opt && opt.use)) { h.setOn(u.name, false); logMsg(`💤 **${label}** ended.`); const ol = []; withBuf(ol, () => FR.toggledOff(h, u)); if (ol.length) logMsg(ol.join('\n')); refreshSheet(); return true; }
    // Shared checks: arming a rider, a Cunning Strike choice, things that can't be used right now
    const X = { u, opt, use: use_, label, env: { target: opts.target ? T(opts.target) : (currentTarget() ? T(currentTarget()) : null), amount: opts.amount } };
    const preLines = [];
    const pre = withBuf(preLines, () => FR.preUse(h, X));
    if (pre && pre.error) { logMsg(`⚠️ Can't use ${label}: ${pre.error}.`); return false; }
    if (pre && pre.done) { if (preLines.length) logMsg(preLines.join('\n')); cache = null; refreshSheet(); return true; }
    if (act === 'bonus' && r.blocked.bonus) { logMsg(`🚫 Can't use ${label}: ${r.blocked.bonus}.`); return false; }
    if ((act === 'action' || act === 'magic' || act === 'attack') && r.blocked.action) { logMsg(`🚫 Can't use ${label}: ${r.blocked.action}.`); return false; }
    if (act === 'reaction' && r.blocked.reaction) { logMsg(`🚫 Can't use ${label}: ${r.blocked.reaction}.`); return false; }
    // a Reaction to a foe's attack roll (Warding Flare): offered when a foe attacks (js/reactions.js), so a press on your own turn spends nothing
    if (act === 'reaction' && S.combat.active && myTurn() && window.Reactions && Reactions.attackOnly && Reactions.attackOnly(u.name)) { logMsg(`🚫 ${label} is a Reaction to a foe's attack roll: the app offers it when a foe attacks (the card's Reaction features switch: use, ask or keep). Nothing is spent.`); return false; }
    if (opts.economy && S.combat.active && myTurn()) {
      const tu = turnUse();
      if (act === 'bonus' && !h.bonusFree()) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} already used the Bonus Action this turn.`); return false; }
      if ((act === 'action' || act === 'magic') && tu && tu.action) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} already used the action this turn.`); return false; }
    }
    // A save nobody would roll (no target picked, no foe of the right kind): refused here, before a use or an action is spent.
    if (use_.save && !use_.ally && !use_.arm && !use_.cunning && !(u.toggle && !(opt && opt.use && !opt.use.toggle))) {
      let tg = use_.area ? S.enemies.filter(e => e.hp > 0 && canAttackTarget(r, e.id)) : [opts.target || currentTarget()].filter(Boolean);
      if (use_.only) tg = tg.filter(e => new RegExp(use_.only, 'i').test(T(e).type));
      if (!tg.length) { logMsg(`⚠️ Can't use ${label}: no target${use_.only ? ` (${use_.only})` : ''}.`); return false; }
    }
    // healing and nothing else, at full HP: it would heal nothing, so no use and no action is spent (Andrew). Tactical Shift still makes Second Wind worth using.
    if (use_.heal && !u.def.pool && !u.toggle && Object.keys(use_).every(k => ['heal', 'text', 'consumable'].includes(k)) && !(opts.targetMember && String(opts.targetMember) !== String(P.activeId))
      && h.hp() >= h.maxHp() && !(u.name === 'Second Wind' && p.list.some(e => e.name === 'Tactical Shift'))) { logMsg(`💚 ${who()} ${verbFor(who(), 'is')} at full HP: ${label} would heal nothing, so nothing is spent.`); return false; }
    if (use_.curse || use_.reveal) { const t = opts.target || currentTarget(); if (!t || isMemberId(t.id) || !(t.hp > 0)) { logMsg(`⚠️ Can't use ${label}: no target.`); return false; } }
    // A feature aimed at a living foe outside a fight: a surprise strike. It is used now (nothing has been spent yet),
    // then Initiative is rolled; nothing starts if it was refused (no uses left...). opts.struck: the strike itself.
    if (!opts.struck && !S.combat.active && window.Initiative && Initiative.strike) {
      const foe = hostileFoe(u, opt, use_, opts);
      if (foe) return Initiative.strike(`uses ${label} on`, foe, () => use(name, option || (opt && opt !== found.opt ? opt.name : null), Object.assign({}, opts, { struck: true })));
    }
    // use.cast: pressing the card casts its spell (js/spellcast.js). The cast pays its own casting time and takes the card's
    // use as its cast without a slot, so nothing is spent here. orCost: another resource buys the use back when it is gone.
    // noMaterial: that free cast needs no costly Material component (js/spellcast.js cardNoMaterial).
    if (use_.cast && u.def.item && spellInfo(use_.cast)) return castFromItem(u, opt, use_, label, opts);
    if (use_.cast && !u.def.item) {
      const lower = x => String(x || '').toLowerCase(), onPage = () => (S.spells || []).find(x => lower(x.name) === lower(use_.cast));
      if (!onPage() && window.Builder && Builder.syncAlways) Builder.syncAlways();
      const sp = onPage();
      if (!sp) { logMsg(`⚠️ Can't use ${label}: ${use_.cast} isn't on the Spells page (press Sync Features).`); return false; }
      tagCardSpells(p);
      const SPc = window.Spells, card = tracker(u.name);
      if (SPc && SPc.freeCast && !SPc.freeCast(sp)) {
        const oc = use_.orCost;
        if (!(oc && card && card.max > 0 && SPc.isFree(sp) && F.left(h, oc.res) >= oc.n)) { logMsg(`⚠️ No ${u.name} left${card ? ` (${rechargeLabel(card) || 'recharges on a rest'})` : ''}. ${sp.name} can still be cast with a spell slot from the Spells list.`); return false; }
        h.spend(oc.res, oc.n); h.restore(u.name, 1); logMsg(`✨ ${label}: paid with ${oc.n} ${oc.res}.`);
      }
      const res = castSpell(sp.id);
      refreshSheet(); return res !== false;
    }
    // use.slotBack: n gives back one expended spell slot of level n or lower, the highest there is (Pearl of Power)
    const backLvl = use_.slotBack ? [9, 8, 7, 6, 5, 4, 3, 2, 1].find(L => L <= use_.slotBack && S.spellSlots[L] && S.spellSlots[L].used > 0) : 0;
    if (use_.slotBack && !backLvl) { logMsg(`⚠️ **${label}**: no expended spell slot of level ${use_.slotBack} or lower to regain.`); return false; }
    // What it costs
    const costRes = opt && opt.cost ? u.name : (use_.cost ? use_.cost.res : (u.def.uses !== undefined && !u.def.pool ? u.name : (tracker(u.name) && tracker(u.name).max > 0 && !u.def.pool ? u.name : null)));
    const costN = opt && opt.cost ? opt.cost : use_.cost ? use_.cost.n : 1;
    const parentUses = opt && !opt.cost && !opt.free && u.def.uses !== undefined && !u.def.pool ? u.name : null;
    const resName = opt && opt.free ? null : (parentUses || costRes);
    const cd = !!u.def.cd || u.name === 'Sacred Weapon' || u.name === 'Preserve Life';
    if (cd) { if (F.left(h, 'Channel Divinity') < 1) { logMsg('⚠️ No Channel Divinity uses left.'); return false; } }
    else if (resName && (!u.def.pool || (opt && opt.cost) || use_.cost) && F.left(h, resName) < costN) {
      if (u.name === 'Innate Sorcery' && F.classLevelOf(p, 'Sorcerer') >= 7 && F.left(h, 'Font of Magic') >= 2) h.spend('Font of Magic', 2);
      else if (use_.orCost && F.left(h, use_.orCost.res) >= use_.orCost.n) { h.spend(use_.orCost.res, use_.orCost.n); logMsg(`✨ ${label}: paid with ${use_.orCost.n} ${use_.orCost.res}.`); }
      else { logMsg(`⚠️ No ${resName} left${tracker(resName) ? ` (${rechargeLabel(tracker(resName)) || 'recharges on a rest'})` : ''}.`); return false; }
    }
    if (opts.economy && S.combat.active && myTurn()) {
      if (act === 'bonus') h.useBonus();
      const tu = turnUse(); if (tu && (act === 'action' || act === 'magic')) tu.action = true;
    }
    if (cd) h.spend('Channel Divinity', 1);
    else if (resName && (!u.def.pool || (opt && opt.cost) || use_.cost)) h.spend(resName, costN);
    const left = resName && tracker(resName) ? ` (${F.left(h, resName)}/${tracker(resName).max} left)` : '';
    const ctx = F.ctxOfEntry(p, u);   // the feature's own class level (multiclass)
    const lines = [];
    const say = t => lines.push(t);
    const done = () => { flushAfter(); cache = null; refreshSheet(); renderEnemies(); };

    // Toggles (Rage, Reckless Attack, Innate Sorcery, Sacred Weapon...)
    if (u.toggle && !(opt && opt.use && !opt.use.toggle)) {
      h.setOn(u.name, true);
      if (u.name === 'Rage' && p.hooks.mindlessRage) ['charmed', 'frightened'].forEach(k => { if (isOn(S.conditions[k])) setCondition(k, false, 'feature', null, true); });
      logMsg(`⚡ **${label}**${left}: ${u.def.text.split('. ')[0].replace(/\.$/, '')}.`);
      const tl = []; withBuf(tl, () => FR.postUse(h, X)); if (tl.length) logMsg(tl.join('\n'));
      done(); return true;
    }
    withBuf(lines, () => {
      const pool = u.def.pool;
      if (use_.heal || (u.def.heals && pool)) {
        if (pool && u.def.poolDie) {
          // a pool of dice (Warrior of the Gods, Healing Light): spend dice, roll them, heal the total
          const sides = parseInt(String(u.def.poolDie).replace(/^d/, '')) || 6, capN = u.def.poolMax !== undefined ? Math.max(1, F.scale(u.def.poolMax, ctx)) : 99;
          const missing = Math.max(0, h.maxHp() - h.hp()), have = F.left(h, u.name), most = Math.min(have, capN);
          const guess = Math.max(1, Math.min(most, Math.ceil(missing / ((sides + 1) / 2))));
          let n = opts.amount || (opts.auto ? guess : parseInt(prompt(`${u.name}: how many d${sides} to spend? (${have} left${capN < 99 ? `, up to ${capN} at once` : ''}, ${missing} HP missing)`, String(guess))));
          if (!n || n <= 0 || most <= 0) { if (most <= 0) say(`⚠️ No ${u.name} dice left.`); return; }
          n = Math.min(n, most); h.spend(u.name, n);
          const rr = rollDice(`${n}d${sides}`);
          say(`💚 **${label}**: ${rr.text} = **${rr.total}** (${F.left(h, u.name)} dice left). Healed **${healHP(rr.total)}** HP.`);
        } else if (pool) {
          // Lay on Hands: 5 points end Poisoned (and more with Restoring Touch) before the healing
          const cured = u.name === 'Lay on Hands' && FR.layOnHandsCure ? FR.layOnHandsCure(h, h.self) : 0;
          // Lay on Hands heals the creature you touch: the ally picked, else the most hurt living party member within 5 ft (you when no one else is hurt)
          const hpOfM = m => (m.id === P.activeId ? { hp: h.hp(), max: h.maxHp() } : memberHP(m)), lack = m => { const x = hpOfM(m); return Math.max(0, (x.max || 0) - (x.hp || 0)); };
          const tgtM = u.name !== 'Lay on Hands' || opts.self || cured ? null : opts.targetMember ? memberById(opts.targetMember) : P.members.filter(m => !memberDead(m) && lack(m) > 0 && !outOfTouch(m.id)).sort((a, b2) => { const x = hpOfM(a), y = hpOfM(b2); return x.hp / (x.max || 1) - y.hp / (y.max || 1); })[0];
          const other = tgtM && tgtM.id !== P.activeId ? tgtM : null;
          const missing = other ? lack(other) : Math.max(0, h.maxHp() - h.hp()), have = F.left(h, u.name);
          if (missing <= 0 && !cured) { say(`💚 **${label}**: ${other ? `${memberName(other)} is` : 'you are'} at full HP: nothing spent.`); return; }
          let amt = opts.amount || (opts.auto || (cured && (missing <= 0 || have <= 0)) ? Math.min(have, missing) : parseInt(prompt(`${u.name}: how many points to spend? (${have} left, ${missing} HP missing)`, String(Math.min(have, missing)))));
          if (!amt || amt <= 0) return;
          amt = Math.min(amt, have, missing); if (amt <= 0) return;   // never spend points that heal nothing
          h.spend(u.name, amt);
          if (!other) say(`💚 **${label}**: spent ${amt} (${F.left(h, u.name)} left). Healed **${healHP(amt)}** HP.`);
          else { const d = other.data, mx = parseInt(d.maxHp) || 0, before = parseInt(d.hp) || 0; d.hp = String(Math.min(mx, before + amt)); if (before <= 0 && d.hp > 0) { d.deathSaves = { successes: 0, failures: 0 }; if (d.conditions) delete d.conditions.unconscious; } say(`💚 **${label}**: spent ${amt} (${F.left(h, u.name)} left). ${memberName(other)} heals ${d.hp - before} (${d.hp}/${mx}).`); renderRoster(); }
        } else if (use_.ally && !opts.self) {
          const ex = F.dice(use_.heal, ctx);
          const pct = m => { const x = memberHP(m); return x.max ? x.hp / x.max : 1; };
          const tgtM = opts.targetMember ? memberById(opts.targetMember) : P.members.filter(m => !memberDead(m)).sort((a, b) => pct(a) - pct(b))[0];
          const maxed = p.of('maxHealing').length && !u.def.species;   // Supreme Healing: spells and Channel Divinity, not a species trait (Healing Hands)
          const rr = maxed ? { total: F.diceMax(ex), text: `${ex} (maximum)` } : rollDice(ex);
          // Preserve Life: never above half of the target's Hit Point maximum
          if (use_.capHalf) { const x = tgtM && tgtM.id !== P.activeId ? { hp: parseInt(tgtM.data.hp) || 0, max: parseInt(tgtM.data.maxHp) || 0 } : { hp: parseInt($('charHP').value) || 0, max: parseInt($('charMaxHP').value) || 0 }; rr.total = Math.min(rr.total, Math.max(0, Math.floor(x.max / 2) - x.hp)); }
          if (!tgtM || tgtM.id === P.activeId) say(`💚 **${label}**${left}: ${rr.text} = **${rr.total}**. Healed **${healHP(Math.max(0, rr.total))}** HP (${$('charHP').value}/${$('charMaxHP').value}).`);
          else { const d = tgtM.data, mx = parseInt(d.maxHp) || 0, before = parseInt(d.hp) || 0; d.hp = String(Math.min(mx, before + Math.max(0, rr.total))); if (before <= 0 && d.hp > 0) { d.deathSaves = { successes: 0, failures: 0 }; if (d.conditions) delete d.conditions.unconscious; } say(`💚 **${label}**${left}: ${rr.text} = **${rr.total}**. ${memberName(tgtM)} heals ${d.hp - before} (${d.hp}/${mx}).`); renderRoster(); }
        } else {
          const ex = F.dice(use_.heal, ctx);
          const maxed = p.of('maxHealing').length && u.name !== 'Second Wind' && !u.def.species;
          const rr = maxed ? { total: F.diceMax(ex), text: `${ex} (maximum)` } : rollDice(ex);
          const tm = opts.targetMember && String(opts.targetMember) !== String(P.activeId) ? memberById(opts.targetMember) : null;   // a potion given to a companion
          if (tm) { const d = tm.data, mx = parseInt(d.maxHp) || 0, before = parseInt(d.hp) || 0; d.hp = String(Math.min(mx, before + Math.max(0, rr.total))); if (before <= 0 && d.hp > 0) { d.deathSaves = { successes: 0, failures: 0 }; if (d.conditions) delete d.conditions.unconscious; } say(`💚 **${label}**${left}: ${who()} ${verbFor(who(), 'gives')} it to ${memberName(tm)}: ${rr.text} = **${rr.total}**. ${memberName(tm)} heals ${d.hp - before} (${d.hp}/${mx}).`); renderRoster(); }
          else say(`💚 **${label}**${left}: ${rr.text} = **${rr.total}**. Healed **${healHP(Math.max(0, rr.total))}** HP (${$('charHP').value}/${$('charMaxHP').value}).`);
        }
      }
      if (use_.tempHp) {
        const ex = typeof use_.tempHp === 'object' ? String(F.dice(use_.tempHp, ctx)).replace('2*MA', `2${(p.martialArts || '1d6').slice(1)}`) : F.dice(use_.tempHp, ctx);
        if (ex) { const rr = rollDice(ex); h.tempHp(rr.total); say(`🛡️ **${label}**: ${rr.text} = ${rr.total} Temporary HP.`); }
      }
      const acts = [].concat(use_.action || []);
      if (acts.includes('dodge')) { s.dodging = true; say(`🛡️ **${label}**: Dodging until the start of your next turn (attacks against you have Disadvantage, Advantage on DEX saves).`); }
      if (acts.includes('dash')) { say(`🏃 **${label}**: Dash (extra movement equal to your Speed, ${speed()} ft).`); if (window.Battle && Battle.featureMove) Battle.featureMove('dash', label); }
      if (acts.includes('disengage')) { say(`🏃 **${label}**: Disengage (no Opportunity Attacks against you this turn).`); if (window.Battle && Battle.featureMove) Battle.featureMove('disengage', label); }
      if (acts.includes('hide')) { say(`🫥 **${label}**: Hide (Stealth check, DC 15).`); after.push(() => (window.Hide ? Hide.attempt(label) : quickRoll('dex', false, 'stealth'))); }
      if (acts.includes('help')) { say(`🤝 **${label}**: the Help action.`); after.push(() => (window.Battle && Battle.helpPick ? Battle.helpPick('free') : null)); }   // Tasha's Expert sidekick: Helpful (Bonus Action spent by the feature)
      if (use_.condition) { setCondition(use_.condition, true, 'feature', (use_.turns || 1) + 1, true); say(`✨ **${label}**${left}: you are ${cap(use_.condition)} until the end of your next turn.`); }
      if (use_.mark) {
        const t = opts.target || currentTarget();
        if (!t) { say(`⚠️ ${label} needs a target.`); h.restore(resName, costN); }
        else {
          // the free cast is still the Hunter's Mark spell: it takes Concentration (ending another), and damage can break it (js/spellcast.js)
          if (S.concentration && window.Spells && Spells.endConcentration) Spells.endConcentration("casting Hunter's Mark");
          s.mark = t.id; S.concentration = { spell: "Hunter's Mark", rounds: 600, conds: [], slot: 0 };
          say(`🎯 **Hunter's Mark** on ${t.name}${left}: +${p.classLevel('Ranger') >= 20 ? '1d10' : '1d6'} Force damage on your weapon hits against it. 🧠 Concentrating on Hunter's Mark.`);
        }
      }
      if (use_.inspire) {
        const allies = P.members.filter(m => m.id !== P.activeId && memberUp(m));
        const tgt = opts.targetMember ? memberById(opts.targetMember) : allies[0];
        if (!tgt) { say(`⚠️ Bardic Inspiration needs an ally in the party.`); h.restore(resName, costN); }
        else { const dieX = F.dice(u.def.roll, ctx); giveInspiration(tgt.id, dieX, who()); say(`🎵 **Bardic Inspiration**${left}: ${memberName(tgt)} gets a ${dieX}. It is added automatically to a failed d20 Test.`); }
      }
      if (u.name === 'Divine Intervention') { s.turn.divine = true; say(`✨ **Divine Intervention**${left}: cast a Cleric spell of level 5 or lower now (one on your Spells list). It is part of this action: no spell slot, no Material components.`); }   // js/spellcast.js Spells.divine
      if (use_.extraAction) { s.turn.extraAction = true; say(`⚡ **Action Surge**${left}: one more action this turn.`); if (window.Battle && window.Battle.grant) window.Battle.grant('action', 1); }
      if (use_.pactRecover) { let n = 0; const mixed = !S.pactSlots && [1, 2, 3, 4, 5, 6, 7, 8, 9].some(l => S.spellSlots[l] && S.spellSlots[l].pact);   // multiclass: only the Pact slots
        for (let l = 1; l <= 9; l++) { const sl = S.spellSlots[l]; if (!sl || !sl.used || (mixed && !sl.pact)) continue; const pm = mixed ? sl.pact : sl.max; const k = F.classLevelOf(p, 'Warlock') >= 20 ? Math.min(sl.used, pm) : Math.min(sl.used, Math.ceil(pm / 2)); sl.used -= k; n += k; } renderSpellSlots(); say(`🔮 **Magical Cunning**: ${n} Pact slot${n === 1 ? '' : 's'} back.`); }
      if (use_.flurry) {
        const n = F.scale(use_.flurry, ctx); s.turn.flurry = true;
        say(`👊 **${label}**${left}: ${n} Unarmed Strikes.`);
        after.push(() => { for (let i = 0; i < n; i++) { const t = currentTarget(); if (!t) break; attackWith(unarmedWeapon(), { flurry: true }); } s.turn.flurry = false; });
      }
      if (use_.makeSlot || use_.burnSlot) {
        const costs = { 1: 2, 2: 3, 3: 5, 4: 6, 5: 7 };
        if (use_.makeSlot) {
          const pts = F.left(h, 'Font of Magic');
          const lvl = opts.slot || parseInt(prompt(`Create a spell slot of which level (1-5)? Costs ${Object.entries(costs).map(([l, c]) => `${l}: ${c}`).join(', ')} points. You have ${pts}.`, '1'));
          if (lvl >= 1 && lvl <= Math.min(5, Math.ceil(F.classLevelOf(p, 'Sorcerer') / 2)) && pts >= costs[lvl]) { h.spend('Font of Magic', costs[lvl]); S.spellSlots[lvl].used = Math.max(0, S.spellSlots[lvl].used - 1); if (S.spellSlots[lvl].used === 0 && S.spellSlots[lvl].max === 0) S.spellSlots[lvl].max = 1; renderSpellSlots(); say(`🔮 **Font of Magic**: a level ${lvl} spell slot for ${costs[lvl]} points.`); }
          else say('⚠️ Not enough Sorcery Points (or that slot level is too high).');
        } else {
          const lvl = opts.slot || parseInt(prompt('Turn a spell slot of which level into Sorcery Points?', String(slotLevels()[0] || 1)));
          const sl = S.spellSlots[lvl];
          if (sl && sl.max - sl.used > 0) { sl.used++; h.restore('Font of Magic', lvl); renderSpellSlots(); say(`🔮 **Font of Magic**: level ${lvl} slot → ${lvl} Sorcery Points.`); }
          else say('⚠️ No spell slot of that level left.');
        }
      }
      // a save the ally it is used on makes: no foe rolls it, and the app has no roll for another hero's save here
      if (use_.save && use_.ally) say(`✨ **${label}**${left}: the creature it is used on makes a ${use_.save.abil.toUpperCase()} save, DC ${F.dcOf(h, use_.save.dc, null, u.def && u.def.cls)} (roll it by hand).`);
      else if (use_.save) {
        const dcv = F.dcOf(h, use_.save.dc, null, u.def && u.def.cls);
        let targets = use_.area ? S.enemies.filter(e => e.hp > 0 && canAttackTarget(r, e.id)) : [opts.target || currentTarget()].filter(Boolean);
        if (use_.only) targets = targets.filter(e => new RegExp(use_.only, 'i').test(T(e).type));
        if (use_.maxTargets !== undefined) targets = targets.slice(0, Math.max(1, F.scale(use_.maxTargets, ctx)));
        if (!targets.length) { say(`⚠️ ${label}: no target${use_.only ? ` (${use_.only})` : ''}.`); return; }
        const dmgSpec = use_.damage ? F.dice(use_.damage.dice, ctx) : null;
        const dmgType = use_.damage ? (use_.damage.type === 'ancestry' ? p.ancestry() || 'fire' : use_.damage.type) : null;
        const roll = dmgSpec ? rollDice(dmgSpec) : null;
        say(`✨ **${label}**${left}: ${use_.save.abil.toUpperCase()} save DC ${dcv}${roll ? `, ${roll.text} = **${roll.total}** ${dmgType}` : ''}${use_.area ? ` (${targets.length} target${targets.length > 1 ? 's' : ''})` : ''}.`);
        targets.forEach(e => {
          const ok = enemySave(e, use_.save.abil, dcv, label);
          if (roll && (!ok || use_.save.half)) { const amt = ok ? Math.floor(roll.total / 2) : roll.total; if (amt) log(`${e.name} takes ${amt}${ok ? ' (half)' : ''}. ${damageEnemyTyped(e, amt, dmgType ? String(dmgType) : null, { magical: true })}`); }
          if (!ok && use_.conditions && e.hp > 0) use_.conditions.forEach(k => h.cond(T(e), k, true, { turns: use_.turns || 10, tick: 'end', of: e.id }));
          if (!ok && use_.push && e.hp > 0) h.push(T(e), use_.push);
          if (!ok && use_.effect && e.hp > 0) h.effect(T(e), use_.effect.name || label, use_.effect.mods || {}, use_.effect.turns || 1);
          if (!ok && use_.sear && F.classLevelOf(p, 'Cleric') >= 5 && e.hp > 0) { const x = rollDice(`${Math.max(1, p.mods.wis)}d8`); log(`Searing ${x.total} radiant. ${damageEnemyTyped(e, x.total, 'radiant', { magical: true })}`); }
        });
      } else if (use_.heal && use_.ally) { /* Divine Spark heal: handled above as self heal */ }
      // use.self: an effect on yourself (and, with party: n, on up to n creatures in all, you first) that the sheet reads like
      // a spell's: { name, mods, rounds, untilRest, party, text }. flySpeed: 'speed' or 'speed*2' is worked out from your Speed.
      if (use_.self && window.Spells && Spells.addEffect) {
        const sf = use_.self, mods = {};
        Object.entries(sf.mods || {}).forEach(([k, v]) => { mods[k] = k === 'flySpeed' && typeof v === 'string' ? speed() * (v === 'speed*2' ? 2 : 1) : v; });
        const n = sf.party !== undefined ? Math.max(1, F.scale(sf.party, ctx)) : 1;
        const ids = [P.activeId].concat(P.members.filter(m => m.id !== P.activeId && memberUp(m)).slice(0, n - 1).map(m => m.id));
        ids.forEach(id => Spells.addEffect(id, Object.assign({ name: sf.name || u.name, mods, source: P.activeId, conc: false, rounds: sf.untilRest ? null : sf.rounds === undefined ? 10 : sf.rounds }, sf.untilRest ? { untilRest: sf.untilRest } : {})));
        const names = ids.length > 1 ? ` On ${ids.map(id => (id === P.activeId ? who() : memberName(memberById(id)))).join(', ')}.` : '';
        say(`✨ **${label}**${left}: ${sf.text || use_.note || ''}${names}`.replace(/: $/, '.'));
      }
      // use.curse: something put on the target with no save: { name, mods, turns, text } an effect until your next turn starts
      // (Path to the Grave), or { cond: [..], turns, text } conditions (Rebuke: Prone; Putrefy: Poisoned until your next turn starts)
      if (use_.curse) {
        const t = opts.target || currentTarget(), cu = use_.curse; say(`✨ **${label}**${left}: ${t.name}. ${cu.text || ''}`);
        if (cu.mods) h.effect(T(t), cu.name || label, cu.mods, cu.turns || 1);
        [].concat(cu.cond || []).forEach(k => h.cond(T(t), k, true, cu.turns ? { turns: cu.turns, tick: 'start', of: P.activeId } : {}));
      }
      // use.reveal: what the target resists, is immune to and is vulnerable to, read from its stat block
      if (use_.reveal) {
        const t = opts.target || currentTarget(), M = t && !isMemberId(t.id) ? (monsterOf(t) || {}) : null;
        if (!M) say(`⚠️ ${label} needs a target.`);
        else {
          const list = (...ks) => [...new Set(ks.flatMap(k => [].concat(M[k] || [], Array.isArray(t[k]) ? t[k] : [])).map(x => String(x)))].join(', ') || 'none';
          say(`🔎 **${label}**${left}: ${t.name}. Immunities: ${list('immune')}. Resistances: ${list('resist')}. Vulnerabilities: ${list('vuln', 'vulnerable')}.${[].concat(M.conditionImmune || []).length ? ` Condition Immunities: ${[].concat(M.conditionImmune).join(', ')}.` : ''}`);
        }
      }
      // use.sense: 'Celestial|Fiend|Undead' names the foes of those kinds that are here (within use.range ft when the distance is known)
      if (use_.sense) {
        const re = new RegExp(use_.sense, 'i'), found = S.enemies.filter(e => e.hp > 0 && re.test(T(e).type) && !(use_.range && e.dist != null && e.dist > use_.range));
        say(`🔎 **${label}**${left}: ${found.length ? found.map(e => `${e.name} (${T(e).type})`).join(', ') : `none of the creatures here${use_.range ? ` within ${use_.range} ft` : ''}`}.${use_.note ? ' ' + use_.note : ''}`);
      }
      if (backLvl) { S.spellSlots[backLvl].used--; renderSpellSlots(); say(`✨ **${label}**${left}: a level ${backLvl} spell slot is back.`); }
      if (use_.note && !use_.self && !use_.sense && !use_.curse) say(`✨ **${label}**${left}: ${use_.note}`);
      if (use_.cast && u.def.item) say(`✨ **${label}**${left}: cast ${use_.cast}${use_.dc ? ` (save DC ${use_.dc})` : ''} by hand: it is not in the app's spell list.`);
      const did = FR.postUse(h, X);   // slot trades, extra strikes, teleports, pack code
      if (!lines.length && !did) say(`✨ **${label}**${left}. ${(opt && opt.text) || (u.choice && u.choice.text) || u.def.text}`);
    });
    if (lines.length) logMsg(lines.join('\n'));
    if (u.def.item && (resName || !tracker(u.name))) itemSpent(u.name);   // not after a free option: the last charge was not spent now
    done();
    return true;
  }
  // A spell cast from an item with charges (def.options with cast, engine/features.js): no slot, no components, the item's
  // DC and attack bonus when it has them (ItemFX.castFree). The charges go when the spell is really cast, not when a target
  // window opens. up: n more charges cast it that many levels higher (Wand of Fireballs), asked first.
  function castFromItem(u, opt, use_, label, opts) {
    const IXc = window.ItemFX, base = opt && opt.free ? 0 : (opt && opt.cost) || (use_.cost && use_.cost.n) || 1, have = F.left(host(), u.name);
    if (!IXc || !IXc.castFree) return false;
    if (have < base) { logMsg(`⚠️ **${u.name}** has ${have} charge${have === 1 ? '' : 's'} left${base > 1 ? `; ${use_.cast} needs ${base}` : ''}${tracker(u.name) && rechargeLabel(tracker(u.name)) ? ` (↻ ${rechargeLabel(tracker(u.name))})` : ''}.`); return false; }
    const lv = parseInt(spellInfo(use_.cast).level) || 0, fixed = use_.lvl && lv ? Math.max(0, use_.lvl - lv) : 0;
    const top = lv ? Math.min(use_.up || 0, have - base, 9 - lv) : 0;
    const go = k => IXc.castFree(use_.cast, { from: `the ${u.name}`, dc: use_.dc, atk: use_.atk, up: fixed + k, done: () => {
      const n = base + k, t = tracker(u.name); if (n) host().spend(u.name, n);
      logMsg(`✨ **${u.name}**: ${n ? `${n} charge${n === 1 ? '' : 's'} spent` : 'no charge spent'}${t ? ` (${t.max - t.used}/${t.max} left)` : ''}.`);
      if (n) itemSpent(u.name); cache = null; saveData();
    } });
    if (top > 0 && !opts.auto) {
      pickOption(`${label}: how many charges?`, Array.from({ length: top + 1 }, (_, k) => ({ name: `${base + k} charge${base + k === 1 ? '' : 's'}`, text: `${use_.cast} at level ${lv + k}`, k })), 'charge').then(o => { if (o) { go(o.k); refreshSheet(); } });
      return true;
    }
    const ok = go(0); refreshSheet(); return ok;
  }
  // After an item is used. A one-use item (use.consumable) is one fewer. The last charge of an item with def.spent: 'd20' rolls
  // a d20 and the item is destroyed on a 1 (wands); 'gone': it is used up.
  function itemSpent(name) {
    const entry = (S.inventory || []).find(e => (F.itemDef(e) || {}).name === name && (e.qty === undefined || e.qty > 0)), def = entry && F.itemDef(entry);
    if (!def) return;
    const less = t => {
      entry.qty = (parseInt(entry.qty) || 1) - 1;
      if (entry.qty <= 0) { S.inventory = S.inventory.filter(i => i !== entry); if (t) S.trackers = S.trackers.filter(x => x !== t); }
      else if (t) t.used = 0;   // the next one of them is fresh
      cache = null; if (typeof renderInventory === 'function') renderInventory();
    };
    if (!def.charges) { if (def.use && def.use.consumable) less(); return; }
    const t = tracker(name); if (!t || t.max - t.used > 0 || !def.spent) return;
    let gone = def.spent === 'gone';
    if (def.spent === 'd20') { const r = die(20); gone = r === 1; logMsg(`🎲 **${name}**: that was its last charge. d20 = **${r}**: ${gone ? `${def.spentText || 'it is destroyed'}.` : 'it holds (destroyed on a 1).'}`); }
    else logMsg(`*That was the last charge of the ${name}: ${def.spentText || 'it is used up'}.*`);
    if (gone) less(t);
  }
  function unarmedWeapon() { return S.weapons.find(w => /unarmed/i.test(w.name)) || UNARMED; }

  // The Martial Arts Bonus Action strike: false (nothing spent) with no foe to hit or one out of reach
  function martialStrike() {
    const t = currentTarget(), w = unarmedWeapon(), off = profile().martialArtsOff;
    if (off) { logMsg(`⚠️ Martial Arts strike: not while ${off}.`); return false; }
    if (!t || !S.enemies.includes(t) || !(t.hp > 0)) { logMsg('⚠️ Martial Arts strike: pick a foe to hit first.'); return false; }
    if (window.Range && Range.autoWeaponReach && !Range.autoWeaponReach(w, t)) return false;      // walks into reach when the movement covers it, else says why
    logMsg(`👊 ${who()}: Martial Arts, a Bonus Action Unarmed Strike.`);
    const res = attackWith(w, { target: t, keepTurn: true, bonusAttack: true }); flushAfter();
    return !(res && res.blocked);
  }
  // Feature actions that have no tracker of their own (Cunning Action, Steady Aim, Divine Smite...).
  function extraActions() {
    const p = profile(), s = st(), out = [];
    usableList().forEach(u => {
      const tr = findTracker(u.name);
      if ((tr && isActionable(tr)) || u.act === 'reaction') return;   // it already has a button (or happens by itself)
      if (S.trackers.some(t => /^Feat:/.test(t.name) && baseName(t.name) === u.name && t.max > 0)) return;   // its "Feat: X" card with uses is the button (Magic Initiate)
      if (!(u.use || u.toggle || u.options || (u.act && u.act !== 'free'))) return;
      if (u.name === 'Sacred Weapon' && !tracker('Channel Divinity')) return;
      const cost = u.act === 'bonus' ? 'bonus' : (u.act === 'action' || u.act === 'magic' || u.act === 'attack') ? 'action' : 'free';
      const armed = !!(u.use && u.use.arm && (s.armed || {})[u.name]);
      out.push({ id: `fx:${u.name}`, name: u.name, cost, text: u.def.text, on: !!(u.toggle && host().isOn(u.name)) || armed, toggle: !!u.toggle || !!(u.use && u.use.arm), spends: asksOption(p, u), icon: u.toggle ? '⚡' : cost === 'bonus' ? '🌀' : '✴️', run: () => use(u.name, null, {}) });
    });
    // Martial Arts (SRD 5.2.1 "Bonus Unarmed Strike"): an Unarmed Strike as a Bonus Action. js/battle.js B.extra checks and spends the Bonus Action.
    if (p.martialArts && S.combat.active) out.push({ id: 'fx:Martial Arts strike', name: 'Martial Arts strike', cost: 'bonus', icon: '👊', why: p.martialArtsOff ? `not while ${p.martialArtsOff}` : null, text: 'Bonus Action: one Unarmed Strike (Martial Arts die, DEX if better). Only without armor and without a Shield. Flurry of Blows replaces it with two strikes for a Focus Point.', run: martialStrike });
    if (p.hooks.divineSmite) out.push({ id: 'fx:Divine Smite', name: 'Divine Smite', cost: 'free', why: s.on['Divine Smite'] ? null : S.combat.active && !host().bonusFree() ? 'Bonus Action already used this turn' : F.left(host(), "Paladin's Smite") <= 0 && !slotLevels().length ? 'No free use or spell slot left' : null, text: 'Arm it: your next melee hit spends your lowest spell slot for +2d8 Radiant (+1d8 per slot level above 1, +1d8 vs Fiends and Undead). Uses your Bonus Action.', on: !!s.on['Divine Smite'], toggle: true, run: () => use('Divine Smite') });
    const t = currentTarget();
    if (window.SpellFX) SpellFX.extras(t).forEach(x => out.push(x));           // Move Hex
    if (window.Grapple) Grapple.extras().forEach(x => out.push(x));            // Release a foe you hold
    if (window.WildShape) WildShape.extras().forEach(x => out.push(x));        // Leave Beast form, the Beast's other actions
    if (window.KnockOut && S.enemies.some(e => e.hp > 0)) KnockOut.extras().forEach(x => out.push(x));   // the Knock out switch
    if (window.Ready) Ready.extras().forEach(x => out.push(x));                // a readied action: Trigger, Drop
    if (window.Poisons) Poisons.extras().forEach(x => out.push(x));            // a dose of poison in the Inventory
    if (window.Scrolls) Scrolls.extras().forEach(x => out.push(x));            // a Spell Scroll in the Inventory
    if (window.Hazards) Hazards.extras().forEach(x => out.push(x));            // burning, suffocation, thirst and hunger
    if (window.Tools) Tools.extras().forEach(x => out.push(x));              // tool checks and crafting (js/tools.js)
    if (window.Traps) Traps.extras().forEach(x => out.push(x));              // the DMG sample traps (js/traps.js)
    if (window.Afflictions) Afflictions.extras().forEach(x => out.push(x));  // curses and magical contagions (js/afflictions.js)
    if (window.Travel) Travel.extras().forEach(x => out.push(x));            // foraging, navigation, food and water (js/travel.js)
    if (window.Chase) Chase.extras().forEach(x => out.push(x));              // the DMG chase rules (js/chase.js)
    if (window.Downtime) Downtime.extras().forEach(x => out.push(x));        // lifestyle, services, paid spellcasting (js/downtime.js)
    if (window.Gifts) Gifts.extras().forEach(x => out.push(x));              // Blessings and Charms (js/gifts.js)
    if (window.Doors) Doors.extras().forEach(x => out.push(x));              // doors, locks, breaking objects (js/doors.js)
    if (window.ItemFX) ItemFX.extras().forEach(x => out.push(x));                // magic items: spells, switches, Clockwork Amulet (js/itemfx.js)
    if (window.Situations) Situations.extras().forEach(x => out.push(x));        // an improvised weapon in a fight (js/situations.js)
    if (window.Summons) Summons.extras().forEach(x => out.push(x));              // dismissing a summoned creature (js/summons.js)
    if (window.Mounts) Mounts.extras().forEach(x => out.push(x));                // mounting, dismounting, the mount's actions (js/mounts.js)
    if (window.Sidekick) Sidekick.extras().forEach(x => out.push(x));            // recruiting a Tasha's sidekick (js/sidekick.js)
    if (window.Bastion) Bastion.extras().forEach(x => out.push(x));           // Bastion facilities and charms (js/bastion.js)
    if (s.mark != null && t && String(s.mark) !== String(t.id)) out.push({ id: "fx:Move Hunter's Mark", name: "Move Hunter's Mark", cost: 'bonus', text: `Move your mark to ${t.name}.`, run: () => use("Move Hunter's Mark", null, { target: t }) });
    return out;
  }
  // ------------------------------------------------------------------
  // SPEND ON A FAILED ROLL: Heroic Inspiration, Lucky, Tactical Mind
  // S.fx.spend[name] = 'keep' (default) | 'use' | 'ask'. The switch is a chip on the Play card and the Battle card.
  // ------------------------------------------------------------------
  // Features of a content pack that ask on a failed roll (Precision Attack, Guided Strike...) get the same switch: the pack's
  // hook code lists them with asks(p) -> [{ name, res }] (res: the resource they spend); any other name shows once it came up.
  // The three reactions a Player character used to be asked about in a browser box (js/reactions.js) are switches too:
  // Opportunity Attack and the class reactions to damage start on "use", Shield (a spell slot) starts on "keep".
  const SPEND = { 'Heroic Inspiration': { icon: '🌟', what: 'reroll the d20' }, 'Lucky': { icon: '🍀', what: 'spend a Luck Point for Advantage' }, 'Tactical Mind': { icon: '🧠', what: 'spend a Second Wind use to add 1d10 to a check' },
    'Opportunity Attack': { icon: '↩️', rx: true, def: 'use', when: 'a foe leaves your reach' },
    'Shield': { icon: '🛡️', rx: true, def: 'keep', when: '+5 AC would turn a hit into a miss, or a foe\'s Magic Missile targets you (a spell slot and your Reaction)' },
    'Reaction features': { icon: '◆', rx: true, def: 'use', when: 'an attack damages you' } };
  const spendMeta = name => SPEND[name] || { icon: '🎲', what: 'use it', pack: true };
  const SPEND_LABEL = { keep: 'keep', use: 'use on a failed roll', ask: 'ask (browser box)' };
  const RX_LABEL = { keep: 'keep the Reaction', use: 'use', ask: 'ask (browser box)' };
  const spendLabel = (name, m) => (spendMeta(name).rx ? RX_LABEL : SPEND_LABEL)[m];
  const spendMode = name => { const m = ((st().spend || {})[name]); return SPEND_LABEL[m] ? m : (spendMeta(name).def || 'keep'); };
  const seenSpend = name => { if (SPEND[name]) return; const s = st(); s.spendSeen = s.spendSeen || {}; s.spendSeen[name] = 1; };
  const DAMAGE_RX = { deflectAttacks: 'Deflect Attacks', uncannyDodge: 'Uncanny Dodge', cuttingWords: 'Cutting Words', stonesEndurance: "Stone's Endurance", superiorDefense: "Superior Hunter's Defense", stormsThunder: "Storm's Thunder", retaliation: 'Retaliation' };
  const damageReactions = () => { const hooks = profile().hooks || {}; return Object.keys(DAMAGE_RX).filter(k => hooks[k]).map(k => DAMAGE_RX[k]); };
  const knowsShield = () => { const sp = (S.spells || []).find(x => /^shield$/i.test(String(x.name || '').trim())); return !!sp && sp.prepared !== false; };
  // What the character has to spend right now: [{ name, left }] (reactions: [{ name, rx, detail }], listed during a fight)
  function spendables() {
    const p = profile(), s = st(), out = [];
    const leftOf = n => { const t = tracker(n); return t ? Math.max(0, (parseInt(t.max) || 0) - (parseInt(t.used) || 0)) : 0; };
    const hi = (s.heroic ? 1 : 0) + leftOf('Heroic Inspiration'); if (hi > 0) out.push({ name: 'Heroic Inspiration', left: hi });
    if (p.hooks.lucky && leftOf('Lucky') > 0) out.push({ name: 'Lucky', left: leftOf('Lucky') });
    if (p.hooks.tacticalMind && leftOf('Second Wind') > 0) out.push({ name: 'Tactical Mind', left: leftOf('Second Wind') });
    const have = {}; out.forEach(x => { have[x.name] = 1; });
    (p.ext || []).forEach(x => { if (!x.code || typeof x.code.asks !== 'function') return; let list = []; try { list = x.code.asks(p, x.e) || []; } catch (e) { list = []; }
      list.forEach(a => { if (!a || !a.name || have[a.name] || SPEND[a.name]) return; const left = a.res ? leftOf(a.res) : 1; have[a.name] = 1; if (left > 0) out.push({ name: a.name, left, res: a.res || '' }); }); });
    Object.keys(s.spendSeen || {}).forEach(n => { if (!have[n] && !SPEND[n]) { have[n] = 1; out.push({ name: n, left: null }); } });
    if (S.combat.active) {
      out.push({ name: 'Opportunity Attack', rx: true });
      if (knowsShield()) out.push({ name: 'Shield', rx: true });
      const dr = damageReactions(); if (dr.length) out.push({ name: 'Reaction features', rx: true, detail: dr.join(', ') });
    }
    return out;
  }
  const hintStamp = () => (S.combat.active ? `r${S.combat.round}` : `m${Math.floor(Date.now() / 60000)}`);
  function spendAnswer(name, what, question) {
    what = what.replace(/^death\b/i, 'Death Save');      // a death save's kind is 'death'
    what = (/^[aeiou]/i.test(what) ? 'an ' : 'a ') + what;   // an attack roll, an INT save, a DEX save, a Death Save
    const mode = spendMode(name);
    if (mode === 'use') return true;
    if (mode === 'ask') return typeof confirm === 'function' && confirm(`${who()} failed ${what}. ${question}`);
    // kept: say so once a round (once a minute out of combat), so it is never missed and never spent unasked
    const s = st(); s.spendHint = s.spendHint || {};
    const stamp = hintStamp(), meta = spendMeta(name);
    if (s.spendHint[name] !== stamp) { s.spendHint[name] = stamp; logAfterRollLine(`${meta.icon} ${who()} failed ${what} and kept **${name}**. To ${meta.pack ? 'use it' : meta.what} on failed rolls, switch its chip on the card to "use".`); }
    return false;
  }
  // A Player character's reaction (js/reactions.js): 'Opportunity Attack', 'Shield' or 'Reaction features'.
  // use -> true, keep -> false with one reminder a round, ask -> the browser's yes/no box with `text`.
  function reactAnswer(name, text, cost) {      // cost: what it spends instead of the usual (Shield from a scroll: 'a Shield scroll')
    const mode = spendMode(name);
    if (mode === 'use') return true;
    if (mode === 'ask') return typeof confirm === 'function' ? !!confirm(text) : true;
    const s = st(); s.spendHint = s.spendHint || {};
    const stamp = hintStamp(), meta = spendMeta(name);
    if (s.spendHint[name] !== stamp) { s.spendHint[name] = stamp; logMsg(`${meta.icon} ${who()} kept the Reaction: **${name === 'Reaction features' ? (damageReactions().join(' / ') || name) : name}** is set to "keep". Switch its chip on the card to "use" to react when ${cost ? meta.when.replace('a spell slot', cost) : meta.when}.`); }
    return false;
  }
  function cycleSpend(name) {
    name = String(name || ''); if (!name) return;
    const s = st(); s.spend = s.spend || {};
    const order = ['keep', 'use', 'ask']; const next = order[(order.indexOf(spendMode(name)) + 1) % order.length];
    const meta = spendMeta(name);
    if (next === (meta.def || 'keep')) delete s.spend[name]; else s.spend[name] = next;
    logMsg(`${meta.icon} ${who()}: **${name}** is now set to "${spendLabel(name, next)}".`);
    saveData(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render();
  }
  function spendHTML() {
    let list; try { list = spendables(); } catch (e) { return ''; }
    return list.map(x => { const m = spendMode(x.name), meta = spendMeta(x.name);
      const tip = x.rx
        ? `${x.name}${x.detail ? ` (${x.detail})` : ''}: what to do when ${meta.when}. Click to change: use it, keep the Reaction, or ask each time in a browser box.`
        : `${x.name}${x.left !== null && x.left !== undefined ? ` (${x.left} left)` : ''}: what to do when a roll fails. Click to change: keep it, use it on a failed roll (only when it can turn the roll around), or ask each time in a browser box.`;
      return `<button type="button" class="chip fx-spend ${m === 'use' ? 'chip-good' : ''}" data-name="${esc(x.name)}" onclick="FX.cycleSpend(this.dataset.name)" title="${esc(tip)}">${meta.icon} ${esc(x.rx && x.detail ? x.detail : x.name)}: ${spendLabel(x.name, m)}</button>`; }).join('');
  }
  // Chips on the Play card: what's switched on, marks, held dice, and the automatic features.
  function chipsHTML() {
    const p = profile(), s = st(), out = [];
    Object.keys(s.on || {}).forEach(n => out.push(`<span class="chip chip-good" title="Active">⚡ ${esc(n)}</span>`));
    if (s.mark != null) { const e = enemyById(s.mark); if (e && e.hp > 0) out.push(`<span class="chip chip-good" title="Hunter's Mark: extra Force damage on your weapon hits">🎯 Marked: ${esc(e.name)}</span>`); }
    if (s.inspiration) out.push(`<span class="chip chip-good" title="Added automatically to a failed d20 Test">🎵 Inspiration ${esc(s.inspiration.die)}</span>`);
    out.push(spendHTML());
    if (s.dodging) out.push(dodgeHolds() ? `<span class="chip chip-good">🛡️ Dodging</span>` : `<span class="chip" title="Your Dodge gives nothing while you are Incapacitated or your Speed is 0">🛡️ Dodging (no effect)</span>`);
    Object.keys(s.armed || {}).forEach(n => out.push(`<span class="chip chip-good" title="Ready: used on your next hit that qualifies. Press its button again to cancel.">🎯 ${esc(n)} ready</span>`));
    if ((s.cunning || []).length) out.push(`<span class="chip chip-good" title="Cunning Strike effects on your Sneak Attacks (change with the Cunning Strike button)">🗡️ Cunning Strike: ${esc(s.cunning.join(', '))}</span>`);
    if (S.combat.active && s.reactionUsed) out.push(`<span class="chip" title="Resets at the start of your turn">↩️ Reaction used</span>`);
    const auto = p.list.filter(e => (e.def.hook || (e.def.fx && e.def.fx.length) || (e.choice && (e.choice.hook || (e.choice.fx || []).length))) && !e.def.toggle && !e.def.act).map(e => e.choice ? `${e.name} (${e.choice.name})` : e.name);
    const why = [];
    if (p.ac !== (parseInt($('charAC').value) || 10)) why.push(`AC ${p.ac}`);
    if (p.attacks > 1) why.push(`${p.attacks} attacks`);
    if (p.critRange < 20) why.push(`crit ${p.critRange}-20`);
    if (p.resist.length) why.push(`resist ${p.resist.join(', ')}`);
    return out.join('') + (auto.length ? `<div class="fx-auto muted" title="${esc(auto.join(', '))}">🤖 Automatic: ${esc(auto.slice(0, 8).join(', '))}${auto.length > 8 ? ` +${auto.length - 8} more` : ''}${why.length ? ` · ${esc(why.join(' · '))}` : ''}</div>` : '');
  }

  // ------------------------------------------------------------------
  // AUTO MODE: the computer plays an Auto party member with its features
  // ------------------------------------------------------------------
  // Called by autoPCTurn after its checks (alive, can act, stood up). r = pcRestrictions().
  function autoTurn(r) {
    const p = profile(), s = st(), name = who();
    const allowed = S.enemies.filter(e => e.hp > 0 && !(window.KnockOut && KnockOut.is(e)) && canAttackTarget(r, e.id));
    if (!allowed.some(e => String(e.id) === String(S.targetId))) S.targetId = (allowed.slice().sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0] || {}).id || null;
    const h = host();
    // Bonus actions and free features first (Rage, Second Wind, Hunter's Mark, Bardic Inspiration...)
    const target = currentTarget();
    const w0 = bestWeapon();
    const wp0 = w0 ? wProf(p, w0) : null;
    const allies = P.members.filter(m => m.id !== P.activeId && memberUp(m));
    const plan = FR.autoPlan(h, {
      round: S.combat.round, foes: allowed.length, target: target ? T(target) : null,
      markAlive: s.mark != null && !!S.enemies.find(e => String(e.id) === String(s.mark) && e.hp > 0),
      strWeapon: !!(wp0 && wp0.ability === 'str' && !wp0.ranged), allyToInspire: allies[0] ? { id: allies[0].id } : null,
      hasAdv: false, allyNear: allies.length > 0, finesseOrRanged: !!(wp0 && (wp0.finesse || wp0.ranged))
    }).plan;
    plan.forEach(x => {
      const f = x.name === "Move Hunter's Mark" ? null : find(x.name, x.option);
      const act = f ? ((f.opt && f.opt.act) || f.u.act) : 'bonus';
      if (act === 'bonus' && (r.blocked.bonus || !h.bonusFree())) return;
      if ((act === 'action' || act === 'magic') && r.blocked.action) return;
      use(x.name, x.option, { economy: true, auto: true, target: x.target ? enemyById(x.target.id) : null, targetMember: x.target && isMemberId(x.target.id) ? x.target.id : null });
    });
    // Levelled spells (js/autocast.js): Healing Word, Spiritual Weapon and Hex on the Bonus Action...
    if (window.AutoCast) { try { AutoCast.bonus(r); } catch (e) { console.error(e); } }
    // An ally in magical sleep it can get to: the action goes on waking them (js/monsters.js)
    if (window.Monsters && Monsters.autoWake) { let w = false; try { w = Monsters.autoWake(r); } catch (e) { console.error(e); } if (w) { renderEnemies(); return true; } }
    // A creature attached to it or to an ally it can get to (a Stirge, a Cloaker): the action goes on pulling it off (js/monsters.js)
    if (window.Monsters && Monsters.autoDetach) { let d = false; try { d = Monsters.autoDetach(r); } catch (e) { console.error(e); } if (d) { renderEnemies(); return true; } }
    // ...and a healing spell is worth the action even with no foe to attack
    if (window.AutoCast && !r.blocked.action && (r.blocked.attack || !S.targetId)) { let c = false; try { c = AutoCast.action(r, 0); } catch (e) { console.error(e); } if (c) { renderEnemies(); return true; } }
    if (r.blocked.action || r.blocked.attack || !S.targetId) {
      logMsg(`🤖 ${name} ${r.blocked.action ? `can't take actions (${r.blocked.action})` : !S.targetId && S.enemies.some(e => e.hp > 0) ? `${verbFor(name, 'has')} no foe ${name === 'You' ? 'you are' : 'it is'} willing to attack` : r.blocked.attack ? `can't attack (${r.blocked.attack})` : `${verbFor(name, 'has')} no target`}${r.blocked.action ? '' : ` and ${verbFor(name, 'takes')} the Dodge action`}.`);
      if (!r.blocked.action) s.dodging = true;
      renderEnemies(); return true;
    }
    renderEnemies();
    const foes = () => S.enemies.filter(e => e.hp > 0 && !(window.KnockOut && KnockOut.is(e)) && canAttackTarget(r, e.id));
    const retarget = () => { if (!currentTarget()) { const n = foes()[0]; S.targetId = n ? n.id : null; } return currentTarget(); };
    // Breath Weapon when it would hit several foes (replaces one attack)
    let attacks = p.attacks;
    const bw = find('Breath Weapon');
    if (bw && F.left(h, 'Breath Weapon') > 0 && foes().length >= 2) { use('Breath Weapon', null, { auto: true }); attacks -= 1; }
    // A weapon on the sheet goes through rollAttack, so range and reach count (js/range.js): the ally walks into reach, throws
    // a thrown weapon, or switches to a weapon that reaches. An Unarmed Strike isn't on the sheet: its reach is checked here.
    const strike = (w, o) => {
      if (S.weapons.includes(w) && !o) return window.rollAttack(w.id);
      const t = currentTarget();
      if (t && window.Range && Range.autoWeaponReach && S.combat.active && S.enemies.includes(t) && !Range.autoWeaponReach(w, t)) return { blocked: 'out of range' };
      return attackWith(w, o);
    };
    // far: set when the action's attack could not reach its target even after moving (a function that tries the move again)
    let far = null;
    const outOfReach = res => !!(res && res.blocked && (res.blocked === 'out of range' || / away/.test(res.blocked)));
    const swing = (w, n) => { let any = false; for (let i = 0; i < n && retarget(); i++) { if (outOfReach(strike(w))) break; any = true; } if (!any && currentTarget()) far = t => (S.weapons.includes(w) ? Range.weaponCheck(w, t).ok : false) || Range.autoWeaponReach(w, t); };
    const attackAction = n => {
      far = null;
      // the weapon or damage cantrip for this action: next to a foe it avoids a ranged attack roll when it can (js/party.js)
      const pick = retarget() ? autoAttackChoice(bestWeapon()) : null;
      if (pick && pick.weapon) { swing(pick.weapon, n); return true; }
      if (pick && pick.cantrip && retarget()) { if (!autoCastCantrip(pick.cantrip) && currentTarget()) far = t => Range.autoSpellReach(pick.cantrip, t); return true; }
      if (p.martialArts && retarget()) { swing(unarmedWeapon(), n); return true; }
      logMsg(`🤖 ${name} ${verbFor(name, 'takes')} the Dodge action.`); s.dodging = true; return false;
    };
    // Held by a monster with no good way to fight back: the action goes on breaking free (js/grapple.js)
    if (window.Grapple) { let esc_ = false; try { esc_ = Grapple.autoEscape(r); } catch (e) { console.error(e); } if (esc_) return true; }
    // Its stat block's move-then-attack (a Maelephant Nomad's Reckless Charge, a Bonus Action; a Jaculi's Spring, its action, when it
    // makes one attack an action: the same attack, with what the spring adds), at its target from where it stands (js/wildshape.js)
    const lunge = cost => { const go = window.WildShape && WildShape.autoLunge && retarget() ? WildShape.autoLunge(cost) : null; if (!go) return false; const tu = turnUse(); if (cost === 'bonus') h.useBonus(); else if (tu) tu.action = true; go(); return true; };
    if (!r.blocked.bonus && h.bonusFree()) lunge('bonus');
    // A spell instead of the Attack action when it is the better use of it (healing, Bless, an area, Hold Person, big damage)
    let spellCast = false;
    if (window.AutoCast && retarget()) { const aw = (() => { try { const pk = autoAttackChoiceQuiet(); return pk || 0; } catch (e) { return 0; } })(); try { spellCast = AutoCast.action(r, aw); } catch (e) { console.error(e); } }
    if (!spellCast && !(attacks <= 1 && lunge('action'))) attackAction(attacks);
    // Nothing reached: the action becomes a Dash toward the target (the movement doubles), and the attack waits for next turn.
    if (far && window.Battle && Battle.turn && window.Range && retarget()) {
      const tu = Battle.turn(); tu.dashes = (tu.dashes || 0) + 1;
      logMsg(`💨 ${name} ${verbFor(name, 'Dashes')} toward ${currentTarget().name}.`);
      if (far(currentTarget())) far = null;                 // in reach now: Action Surge or a Bonus Action can still attack
    }
    // Action Surge: one more Attack action while foes remain
    if (!far && retarget() && F.left(h, 'Action Surge') > 0 && p.has('Action Surge') && (foes().length > 1 || (currentTarget() && currentTarget().hp > 10))) {
      use('Action Surge', null, { auto: true });
      attackAction(p.attacks);
    }
    // Bonus Action attacks: Flurry of Blows, or the Martial Arts Unarmed Strike
    if (!far && retarget() && !r.blocked.bonus && h.bonusFree() && p.martialArts) {
      if (F.left(h, "Monk's Focus") > 0) use("Monk's Focus", 'Flurry of Blows', { economy: true, auto: true });
      else if (!p.martialArtsOff) { h.useBonus(); log('Martial Arts: a Bonus Action Unarmed Strike.'); strike(unarmedWeapon()); }
    }
    // a stat block's pounce knocked its target Prone: one more of that attack as a Bonus Action (js/wildshape.js)
    const pq = window.WildShape && WildShape.pounce ? WildShape.pounce() : null;      // pq.free: the stat block names no cost (the 2024 Allosaurus's Bite)
    if (pq && (pq.free || (!r.blocked.bonus && h.bonusFree()))) { if (!pq.free) h.useBonus(); WildShape.pounceRun(); }
    return true;
  }

  // ------------------------------------------------------------------
  // SYNC: features, choices and feats onto the sheet (syncFeatures calls this)
  // ------------------------------------------------------------------
  function pickMany(title, intro, options, count, have = []) {
    return new Promise(resolve => {
      openModal(title, `<p style="margin-bottom:10px;">${intro}</p>
        <div class="fx-pick">${options.map((o, i) => `<label class="fx-pick-row"><input type="checkbox" class="fx-cb" value="${i}" ${have.includes(o.name) ? 'checked' : ''} ${o.disabled ? 'disabled' : ''}> <strong style="display:inline">${esc(o.name)}</strong><span>${esc(o.text || '')}</span></label>`).join('')}</div>
        <div id="fxPickMsg" class="muted" style="margin:8px 0;"></div>
        <button id="fxPickOk" class="primary" style="width:100%; padding:10px;">Confirm</button>
        <button class="modal-skip" id="fxPickSkip">Skip for now</button>`, () => resolve(null));
      const cbs = [...document.querySelectorAll('.fx-cb')];
      const upd = () => { const n = cbs.filter(c => c.checked).length; $('fxPickMsg').textContent = `${n} of ${count} chosen`; cbs.forEach(c => { if (!c.checked && !options[c.value].disabled) c.disabled = n >= count; }); };
      cbs.forEach(c => c.addEventListener('change', upd)); upd();
      $('fxPickOk').onclick = () => { closeModal(); resolve(cbs.filter(c => c.checked).map(c => options[c.value].name)); };
      $('fxPickSkip').onclick = () => { closeModal(); resolve(null); };
    });
  }
  // SRD spell names for Magic Initiate when the shared spell list (SRDEngine.SPELLS) isn't loaded.
  const MI_SPELLS = {
    Cleric: { 0: ['Guidance', 'Light', 'Mending', 'Resistance', 'Sacred Flame', 'Spare the Dying', 'Thaumaturgy'],
      1: ['Bane', 'Bless', 'Command', 'Create or Destroy Water', 'Cure Wounds', 'Detect Evil and Good', 'Detect Magic', 'Detect Poison and Disease', 'Guiding Bolt', 'Healing Word', 'Inflict Wounds', 'Protection from Evil and Good', 'Purify Food and Drink', 'Sanctuary', 'Shield of Faith'] },
    Druid: { 0: ['Druidcraft', 'Guidance', 'Mending', 'Poison Spray', 'Produce Flame', 'Resistance', 'Shillelagh', 'Thorn Whip'],
      1: ['Animal Friendship', 'Charm Person', 'Create or Destroy Water', 'Cure Wounds', 'Detect Magic', 'Detect Poison and Disease', 'Entangle', 'Faerie Fire', 'Fog Cloud', 'Goodberry', 'Healing Word', 'Jump', 'Longstrider', 'Purify Food and Drink', 'Speak with Animals', 'Thunderwave'] },
    Wizard: { 0: ['Acid Splash', 'Chill Touch', 'Dancing Lights', 'Fire Bolt', 'Light', 'Mage Hand', 'Mending', 'Message', 'Minor Illusion', 'Poison Spray', 'Prestidigitation', 'Ray of Frost', 'Shocking Grasp', 'True Strike'],
      1: ['Alarm', 'Burning Hands', 'Charm Person', 'Color Spray', 'Comprehend Languages', 'Detect Magic', 'Disguise Self', 'Expeditious Retreat', 'False Life', 'Feather Fall', 'Find Familiar', 'Fog Cloud', 'Grease', 'Identify', 'Illusory Script', 'Jump', 'Longstrider', 'Mage Armor', 'Magic Missile', 'Protection from Evil and Good', 'Shield', 'Silent Image', 'Sleep', 'Thunderwave', 'Unseen Servant'] }
  };
  const MI_DICE = { 'Sacred Flame': '1d8', 'Fire Bolt': '1d10', 'Ray of Frost': '1d8', 'Shocking Grasp': '1d8', 'Acid Splash': '1d6', 'Chill Touch': '1d10', 'Poison Spray': '1d12', 'Produce Flame': '1d8', 'Thorn Whip': '1d6',
    'Guiding Bolt': '4d6', 'Inflict Wounds': '2d10', 'Magic Missile': '3d4+3', 'Burning Hands': '3d6', 'Thunderwave': '2d8', 'Cure Wounds': '2d8', 'Healing Word': '2d4', 'False Life': '2d4+4', 'Color Spray': '6d10', 'Sleep': '' };
  // Spell damage as the sheet keeps it ("1d8 Lightning"), whatever shape the spell list has it in.
  function diceText(v) {
    if (!v) return '';
    if (Array.isArray(v)) return v.map(diceText).filter(Boolean).join(' + ');
    if (typeof v === 'object') return v.dice ? `${v.dice} ${v.type || ''}`.trim() : '';
    return String(v);
  }
  function spellsFor(list, level) {
    const D = window.SRDEngine && SRDEngine.SPELLS;
    if (D) {
      const xs = Object.values(D).filter(x => (parseInt(x.level) || 0) === level && [].concat(x.classes || x.lists || []).some(c => String(c).toLowerCase() === list.toLowerCase()));
      if (xs.length) return xs.map(x => ({ name: x.name, text: String(x.summary || x.desc || x.text || '').slice(0, 140), dice: diceText(x.damage) || diceText(x.heal) }));
    }
    return (MI_SPELLS[list] || { 0: [], 1: [] })[level].map(n => ({ name: n, text: MI_DICE[n] ? `${level ? 'Level 1' : 'Cantrip'} · ${MI_DICE[n]}` : (level ? 'Level 1' : 'Cantrip'), dice: MI_DICE[n] || '' }));
  }
  async function pickSpells(list, feat) {
    // Spells already on the sheet (class spells the builder wrote, an earlier pick) aren't offered again
    const known = new Set((S.spells || []).map(x => String(x.name).toLowerCase()));
    const can = spellsFor(list, 0).filter(x => !known.has(x.name.toLowerCase())), one = spellsFor(list, 1).filter(x => !known.has(x.name.toLowerCase()));
    const cantrips = await pickMany(`${feat} (${list}): 2 cantrips`, `Choose two ${list} cantrips. They're added to your Spells page (🧝 Character tab).`, can, 2, []);
    if (!cantrips) return null;
    const i = await promptFeatureChoice({ name: `${feat} (${list}): a level 1 spell (once per Long Rest without a slot)`, level: 1, choices: one });
    return { cantrips, spell: i >= 0 ? one[i].name : null, dice: Object.fromEntries([...can, ...one].map(x => [x.name, x.dice])) };
  }
  function addSpells(picked, list, feat) {
    const add = (name, level) => { if (!name || S.spells.some(x => String(x.name).toLowerCase() === name.toLowerCase())) return; S.spells.push({ id: newId(), name, level: String(level), damage: picked.dice[name] || '', notes: `${feat} (${list})${level ? ': once per Long Rest without a slot (Magic Initiate tracker)' : ''}` }); };
    picked.cantrips.forEach(n => add(n, 0)); add(picked.spell, 1);
    if (typeof renderSpells === 'function') renderSpells();
  }
  // Spells a species lineage gives (2024 PHB): { trait: { pick: { character level: [spells] } } }.
  // They are always prepared; the level 3 and 5 ones can be cast once per Long Rest without a slot.
  const SPECIES_SPELLS = {
    'Elven Lineage': { 'Drow': { 1: ['Dancing Lights'], 3: ['Faerie Fire'], 5: ['Darkness'] }, 'High Elf': { 1: ['Prestidigitation'], 3: ['Detect Magic'], 5: ['Misty Step'] }, 'Wood Elf': { 1: ['Druidcraft'], 3: ['Longstrider'], 5: ['Pass without Trace'] } },
    'Gnomish Lineage': { 'Forest Gnome': { 1: ['Minor Illusion', 'Speak with Animals'] }, 'Rock Gnome': { 1: ['Mending', 'Prestidigitation'] } },
    'Fiendish Legacy': { 'Abyssal': { 1: ['Poison Spray'], 3: ['Ray of Sickness'], 5: ['Hold Person'] }, 'Chthonic': { 1: ['Chill Touch'], 3: ['False Life'], 5: ['Ray of Enfeeblement'] }, 'Infernal': { 1: ['Fire Bolt'], 3: ['Hellish Rebuke'], 5: ['Darkness'] } }
  };
  const SPECIES_SPELL_LEVEL = { 'Speak with Animals': 1, 'Faerie Fire': 1, 'Detect Magic': 1, 'Longstrider': 1, 'Ray of Sickness': 1, 'False Life': 1, 'Hellish Rebuke': 1, 'Darkness': 2, 'Misty Step': 2, 'Pass without Trace': 2, 'Hold Person': 2, 'Ray of Enfeeblement': 2 };
  // Puts spells a feature gives on the Spells page. def (the feat, trait, feature or chosen option) may say how they are cast:
  //   spellsFree: false      always prepared only: cast with your slots (default: each once per Long Rest without a slot)
  //   spellsCard: true       the casts without a slot are counted by the feature's own card (its uses and recharge)
  //   spellCost: { 'Calm Emotions': 2 }   with spellsCard: this spell takes 2 of the card's uses (Minoa's Magic motes)
  //   spellsShare: 'Geomantic Invocation'   one cast per Long Rest among all of them, and never with a slot
  //   spellLabel: { 'Blur': 'Arid' }   a word for the spell's note (the land it belongs to)
  //   spellsAtWill: [names]  cast at will, never a slot
  //   spellsNeedSlot: true   a spell is given once you have spell slots of its level
  //   spellAbility: 'int' or ['int', 'wis', 'cha'] (the default)   used when the character has no spellcasting ability yet
  // A subclass feature whose card counts its spell's casts without a slot (spellsCard: true on Star Map, Fey Reinforcements...).
  // The builder already put the spell on the page as always prepared; its note gets the card's mark js/spellcast.js reads.
  function tagCardSpells(p) {
    let n = 0; const lower = x => String(x || '').toLowerCase();
    p.list.forEach(e => {
      const d = e.def; if (!d || !d.sub || !d.spellsCard || !d.spells || typeof d.spells !== 'object') return;
      const names = Object.values(d.spells).flat().map(lower);
      (S.spells || []).forEach(sp => { if (names.includes(lower(sp.name)) && spellLevelNum(sp.level) && !/\[card: /.test(sp.notes || '')) { sp.notes = `${sp.notes || `Always prepared (${d.sub})`}; without a slot while its card has uses [card: ${e.name}]`; n++; } });
    });
    return n;
  }
  function grantSpells(names, from, def, added, o = {}) {
    def = def || {};
    const D = (window.SRDEngine && SRDEngine.SPELLS) || {}, slugOf = n => (window.SRDEngine && SRDEngine.spellSlug ? SRDEngine.spellSlug(n) : String(n).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));   // spellSlug knows "Otto's Irresistible Dance"
    [].concat(names).forEach(name => {
      if (S.spells.some(x => String(x.name).toLowerCase() === String(name).toLowerCase())) return;
      const slug = slugOf(name), d = D[slug] || null;
      if (!d && !o.table && Object.keys(D).length) return;                    // a name no loaded book has: nothing to add (tests/granted-spells.test.js checks the packs)
      const lvl = d ? (parseInt(d.level) || 0) : (SPECIES_SPELL_LEVEL[name] || 0);
      if (lvl && def.spellsNeedSlot && !Object.keys(S.spellSlots).some(l => +l >= lvl && S.spellSlots[l].max > 0)) return;   // a slot of its level or higher (a Warlock's are all of one level)
      const cost = (def.spellCost || {})[name] || 1, tag = (def.spellLabel || {})[name];
      const how = !lvl ? '' : [].concat(def.spellsAtWill || []).includes(name) ? ': at will, without a slot' : def.spellsFree === false ? ': always prepared' : def.spellsShare ? `: one of its spells once per Long Rest, without a slot [one of: ${def.spellsShare}]`
        : def.spellsCard ? (cost > 1 ? `: always prepared; without a slot for ${cost} of its card's uses [card: ${o.card || from} ×${cost}]` : `: always prepared; without a slot while its card has uses [card: ${o.card || from}]`) : ': always prepared; once per Long Rest without a slot';
      S.spells.push({ id: newId(), name: d ? d.name : name, ...(d ? { slug } : {}), level: lvl ? String(lvl) : 'C', damage: d ? diceText(d.damage) : '', src: 'feat', notes: `${from}${tag ? ` (${tag})` : ''}${how}` });
      added.push(d ? d.name : name);
    });
    // a character with no spellcasting ability yet casts them with the best of the feature's abilities (change it on the Spells page)
    const el = $('spellAbility');
    if (added.length && el && !el.value) {
      const best = [].concat(def.spellAbility || ['int', 'wis', 'cha']).sort((a, b) => abilScore(b) - abilScore(a))[0];
      el.value = best; added.ability = best;
    }
  }
  function addSpeciesSpells(p) {
    const L = charLevel(), added = [];
    const add = (byLevel, from, def, o) => Object.entries(byLevel).forEach(([lv, names]) => { if (((o && o.level) || L) >= +lv) grantSpells(names, from, def, added, o); });
    Object.entries(SPECIES_SPELLS).forEach(([trait, table]) => {
      if (!p.list.some(e => e.name === trait)) return;                       // this species doesn't have the trait
      const ch = S.choices[trait] || (p.choice && p.choice(trait)); const pick = ch && typeof ch === 'object' ? ch.name : ch;
      const byLevel = table[pick]; if (!byLevel) return;
      add(byLevel, `${trait} (${pick})`, null, { table: true });
    });
    // Anything that names its own spells: { spells: { level: [names] } } on a feat (Arcane Overload gives Fire Bolt), a species
    // trait (the Aasimar's Light Bearer), a class feature, or the option chosen for one. A subclass feature's own list is
    // the builder's always-prepared list (engine/content.js ALWAYS_PREPARED, js/builder.js syncAlways), so it is left to it.
    const has = d => d && d.spells && typeof d.spells === 'object' && !Array.isArray(d.spells);
    p.list.forEach(e => {
      if (!e.def || e.source === 'item') return;
      const lv = { level: e.ctx ? e.ctx.level : 0 };                          // a multiclass feature: its class's level
      if (has(e.def) && !e.def.sub) add(e.def.spells, e.name, e.def, lv);
      if (e.choice && has(e.choice)) add(e.choice.spells, `${e.name} (${e.choice.name})`, e.choice, Object.assign({ card: e.name }, lv));
    });
    if ((tagCardSpells(p) || added.length) && typeof renderSpells === 'function') renderSpells();
    return added;
  }
  // Spells a feature lets you choose: spellPick: [{ count, level, lists: ['Wizard'], schools: ['Necromancy'], names: [...], label, from }]
  // (a list is left out when it doesn't matter; from: the character level the pick arrives at). Asked once, at Sync; skipped ones are asked again at the next Sync.
  async function pickGrantedSpells(p, done) {
    const D = Object.values((window.SRDEngine && SRDEngine.SPELLS) || {});
    for (const e of p.list) {
      const def = e.def; if (!def || !Array.isArray(def.spellPick)) continue;
      for (let k = 0; k < def.spellPick.length; k++) {
        const sp = def.spellPick[k], key = `Spells: ${e.feat && e.feat.full ? e.feat.full : e.name}${k ? ` #${k + 1}` : ''}`;
        if (S.choices[key] || (sp.from && charLevel() < sp.from)) continue;
        const known = new Set(S.spells.map(x => String(x.name).toLowerCase())), low = xs => [].concat(xs || []).map(x => String(x).toLowerCase());
        const lists = low(sp.lists), schools = low(sp.schools), names = low(sp.names);
        const opts = D.filter(x => !known.has(String(x.name).toLowerCase()) && (names.length ? names.includes(String(x.name).toLowerCase())
          : (parseInt(x.level) || 0) === (sp.level || 0) && (!lists.length || [].concat(x.classes || []).some(c => lists.includes(String(c).toLowerCase()))) && (!schools.length || schools.includes(String(x.school || '').toLowerCase()))))
          .sort((a, b) => a.name.localeCompare(b.name)).map(x => ({ name: x.name, text: `${x.school || ''}${diceText(x.damage) ? ' · ' + diceText(x.damage) : ''}. ${String(x.text || '').slice(0, 120)}` }));
        const n = Math.min(sp.count || 1, opts.length); if (!n) continue;
        const what = sp.label || `${n} ${[...(sp.schools || []), ...(sp.lists || [])].join(' or ')} ${sp.level ? `level ${sp.level} spell` : 'cantrip'}${n > 1 ? 's' : ''}`.replace(/\s+/g, ' ');
        const pick = await pickMany(`${e.name}: ${what}`, `Choose ${n}. ${n > 1 ? 'They are' : 'It is'} added to your Spells page (🧝 Character tab).`, opts, n, []);
        if (!pick || !pick.length) continue;
        const added = []; grantSpells(pick, e.name, Object.assign({}, def, sp.free === false ? { spellsFree: false } : {}), added);
        S.choices[key] = pick; done.push(`${e.name}: ${pick.join(', ')}`);
        if (added.ability) done.push(`Spellcasting ability: ${added.ability.toUpperCase()} (change it on the Spells page)`);
      }
    }
    if (typeof renderSpells === 'function') renderSpells();
  }
  const optsOf = f => f.choices.map(c => typeof c === 'string' ? { name: c, text: `${cap(c)}` } : c);
  // Data-driven features the class list in js/data.js doesn't have, as trackers (with uses, toggles, text).
  function ensureTracker(e, source) {
    const def = e.def, name = e.name;
    // A feat with uses that already has a "Feat: X" card (the background's Magic Initiate (Cleric), a typed "Feat: Lucky"):
    // the card itself counts the uses, so there is one card, not two.
    const card = e.feat && def.uses !== undefined ? S.trackers.find(t => /^Feat:/.test(t.name) && baseName(t.name) === name) : null;
    if (card) {
      const old = S.trackers.find(t => t !== card && t.fx && t.name === name);   // older saves had a second card for it
      card.usesSpec = def.uses; card.max = F.scale(def.uses, e.ctx || profile().ctx); card.recharge = def.recharge || 'long';
      if (old) { card.used = Math.min(card.max, parseInt(old.used) || 0); S.trackers = S.trackers.filter(t => t !== old); }
      card.used = Math.min(card.max, parseInt(card.used) || 0);
      if (def.text && !String(card.desc || '').includes(def.text)) card.desc = `${card.desc ? card.desc + ' ' : ''}${def.text}`;
      return false;
    }
    if (findTracker(name)) {
      const t = findTracker(name);
      if (def.uses !== undefined) { t.usesSpec = def.uses; t.max = F.scale(def.uses, e.ctx || profile().ctx); if (def.recharge) t.recharge = def.recharge; if (def.pool) t.pool = true; }
      if (def.regain) t.regain = def.regain; else delete t.regain;
      if (source === 'item' || t.source === 'item') t.used = Math.min(t.max, parseInt(t.used) || 0);   // an item whose charges changed (older saves)
      if (def.toggle && !t.toggleEffects) { t.toggleEffects = []; t.endsOn = def.toggle.endsOn || t.endsOn; }
      return false;
    }
    const t = addResourceTracker({ name, desc: def.text, minLevel: def.level || 1, source, recharge: def.uses !== undefined ? (def.recharge || 'long') : null, pool: !!def.pool, toggleEffects: def.toggle ? [] : null, endsOn: def.toggle ? def.toggle.endsOn : null, heals: !!(def.use && def.use.heal) });
    t.fx = true;
    if (def.uses !== undefined) { t.usesSpec = def.uses; t.max = F.scale(def.uses, e.ctx || profile().ctx); }
    if (def.regain) t.regain = def.regain;
    return true;
  }
  async function sync(done = [], opts = {}) {
    st();
    const lvl = charLevel();
    // Feats from levels you no longer have
    S.feats = S.feats.filter(f => !f.level || f.level <= lvl || f.source !== 'asi');
    cache = null;
    let p = profile();
    // A sheet from before this Sync asked the "distinct" choices: the builder's first window left a card named with
    // its pick ("Tapestry's Thread (Secondary) (Abjuration)"). The pick lives in S.choices now, so the card goes; its
    // pick is kept only when none is stored.
    p.list.filter(e => e.def.distinct && e.def.choices).forEach(({ def }) => {
      const old = S.trackers.filter(t => !t.fx && optsOf(def).some(c => t.name === `${def.name} (${c.name})`));
      if (!old.length) return;
      if (S.choices[def.name] === undefined) S.choices[def.name] = old[0].name.slice(def.name.length + 2, -1);
      S.trackers = S.trackers.filter(t => !old.includes(t)); cache = null; p = profile();
    });
    // Choices: Fighting Style, Invocations, Metamagic, ancestry, Hunter's Prey...
    for (const e of p.list) {
      const def = e.def;
      if (def.style && !S.choices[def.name]) {
        const styles = F.featOptions(data(), lvl, { fightingStyle: true }).filter(f => f.cat === 'fightingStyle').map(f => ({ name: f.name, text: f.text }));
        Object.entries(F.CLASS_STYLES).forEach(([n, x]) => { if (p.classLevel(x.cls) > 0) styles.push({ name: n, text: x.text }); });
        const taken = S.choices['Fighting Style'];
        const list = styles.filter(x => x.name !== taken);
        const i = await promptFeatureChoice({ name: def.name, level: def.level || 1, choices: list });
        if (i >= 0) { S.choices[def.name] = list[i].name; done.push(`${def.name}: ${list[i].name}`); }
      }
      if (def.choices) {
        // distinct: features that share this word each need a different pick (Variable Trait, Tapestry's Thread),
        // so a pick one of the others has is not offered. A sheet saved with the same pick twice keeps it until you
        // choose again: the later feature asks once, and "Skip for now" leaves it as it is (↻ Re-sync asks again).
        const pickOf = x => S.choices[x.name] || (x.choice && x.choice.name) || choicesOf(data())[x.name];
        const group = def.distinct ? p.list.filter(x => x.def.distinct === def.distinct && x.def.choices) : [];
        const taken = group.filter(x => x !== e).map(pickOf).filter(Boolean);
        const cur = pickOf(e), first = cur && group.slice(0, group.indexOf(e)).find(x => pickOf(x) === cur);
        const kept = S.choices._samePick || {};
        if (opts.force) delete kept[def.name];
        if (S.choices[def.name] === undefined && !p.choice(def.name) && !choicesOf(data())[def.name]) {
          const list = optsOf(def).filter(c => !taken.includes(c.name));
          const i = list.length ? await promptFeatureChoice({ name: def.name, level: def.level || 1, choices: list }) : -1;
          if (i >= 0) { S.choices[def.name] = list[i].name; done.push(`${def.name}: ${list[i].name}`); }
        } else if (first && kept[def.name] !== cur) {
          const list = optsOf(def).filter(c => !taken.includes(c.name));
          const i = list.length ? await promptFeatureChoice({ name: `${def.name}: "${cur}" is already your ${first.name}. Pick a different one`, level: def.level || 1, choices: list }) : -1;
          if (i >= 0) {
            S.choices[def.name] = list[i].name; delete kept[def.name]; done.push(`${def.name}: ${list[i].name} (was ${cur})`);
            // the old pick's use counter goes when the new pick has none (a new pick with uses sets its own below)
            const t = S.trackers.find(x => x.name === def.name);
            if (t && e.choice && e.choice.uses !== undefined && list[i].uses === undefined) { delete t.usesSpec; t.max = 0; t.used = 0; t.recharge = null; }
          }
          else { kept[def.name] = cur; logMsg(`⚠️ **${def.name}** and **${first.name}** both have **${cur}**. The rules ask for a different pick for each: it is kept as it is, and ↻ Re-sync on the Character tab lets you choose again.`); }
          if (Object.keys(kept).length) S.choices._samePick = kept; else delete S.choices._samePick;
        }
      }
      if (def.invocations) {
        const ecx = e.ctx || p.ctx;   // Warlock level (multiclass)
        const want = F.scale(def.invocations, ecx), have = [].concat(S.choices['Eldritch Invocations'] || []);
        if (have.length < want) {
          const opts = Object.entries(F.INVOCATIONS).map(([n, x]) => ({ name: n, text: `${x.text}${x.min > 1 ? ` (level ${x.min}+)` : ''}${x.needs ? ` Needs ${x.needs}.` : ''}`, disabled: x.min > ecx.level && !have.includes(n) }));
          const pick = await pickMany(`Eldritch Invocations (${want})`, `Choose ${want} invocations. Ones that need another invocation or pact work once you also have that one.`, opts, want, have);
          if (pick) { S.choices['Eldritch Invocations'] = pick; done.push(`Invocations: ${pick.join(', ')}`); }
        }
      }
      if (def.metamagic) {
        const want = F.scale(def.metamagic, e.ctx || p.ctx), have = [].concat(S.choices.Metamagic || []);
        if (have.length < want) {
          const pick = await pickMany(`Metamagic (${want})`, `Choose ${want} Metamagic options.`, Object.entries(F.METAMAGIC).map(([n, t]) => ({ name: n, text: t })), want, have);
          if (pick) { S.choices.Metamagic = pick; done.push(`Metamagic: ${pick.join(', ')}`); }
        }
      }
      if (def.pick && Array.isArray(def.options)) {
        const ecx = e.ctx || p.ctx;   // the feature's class level (multiclass)
        const want = F.scale(def.pick.count, ecx), have = [].concat(S.choices[def.pick.key] || []);
        const list = def.options.filter(o => !o.always && (!o.min || ecx.level >= o.min)).map(o => ({ name: o.name, text: o.text || '' }));
        if (have.length < want && list.length) {
          const pick = await pickMany(`${def.pick.label || def.pick.key} (${want})`, `Choose ${want}. You can swap one when you gain a level.`, list, want, have);
          if (pick) { S.choices[def.pick.key] = pick; done.push(`${def.pick.key}: ${pick.join(', ')}`); }
        }
      }
      if (def.skillChoice && S.choices[def.name] === undefined) {
        const opts = def.skillChoice.options === 'all' ? Object.keys(SKILLS) : def.skillChoice.options;
        const picks = await promptSkillChoices(def.skillChoice.count, opts, def.name);
        if (picks && picks.length) { picks.forEach(k => { S.skills[k] = true; }); S.choices[def.name] = picks; done.push(`${def.name}: ${picks.map(k => NAMES[k]).join(', ')}`); }
      }
      // Ability increases that come with a feature (Primal Champion, Body and Mind)
      const abil = (def.fx || []).filter(x => x.type === 'abil');
      // kept under "level:feature" so a chosen ASI at the same level (S.asi[level]) and the feature's increase never overwrite each other
      const asiKey = `${def.level}:${def.name}`;
      if (abil.length && !S.asi[asiKey]) {
        const bonus = {};
        abil.forEach(x => { const cur = abilScore(x.target); const add = Math.max(0, Math.min(x.value, (x.max || 20) - cur)); bonus[x.target] = add; $(`stat${cap(x.target)}`).value = cur + add; });
        S.asi[asiKey] = { bonus, feature: def.name };
        done.push(`${def.name}: ${Object.entries(bonus).map(([k, v]) => `${k.toUpperCase()} +${v}`).join(', ')}`);
      }
    }
    cache = null; p = profile();
    // Human Versatile: an Origin feat
    if (p.list.some(e => e.def.originFeat) && S.choices.Versatile === undefined) {
      const bgF = F.bgFeat ? F.bgFeat($('charBackground').value) : null;
      const typed = S.trackers.map(t => (t.name.match(/^Feat:\s*(.+)$/) || [])[1]).find(n => n && n !== bgF && F.featDef(n));
      if (typed) S.choices.Versatile = baseName(typed);
      else {
        const list = F.featOptions(data(), lvl).filter(f => f.cat === 'origin').map(f => ({ name: f.name, text: f.text }));
        const i = await promptFeatureChoice({ name: 'Versatile (Human): an Origin feat', level: 1, choices: list });
        if (i >= 0) { S.choices.Versatile = list[i].name; S.feats.push({ name: list[i].name, level: 1, source: 'species' }); done.push(`Versatile: ${list[i].name}`); }
      }
      cache = null; p = profile();
    }
    // Older saves: Magic Initiate from the background was counted twice ("Magic Initiate" and "Magic Initiate (Cleric)").
    // Keep the pick under the feat's full name and take the extra spells back off.
    const dupKey = 'Magic Initiate: Magic Initiate';
    if (S.choices[dupKey] && !p.feats.some(f => f.full === 'Magic Initiate') && Object.keys(S.choices).some(k => k !== dupKey && k.startsWith('Magic Initiate: Magic Initiate ('))) {
      const extra = S.choices[dupKey], names = [...(extra.cantrips || []), extra.spell].filter(Boolean).map(n => n.toLowerCase());
      const removed = S.spells.filter(x => names.includes(String(x.name).toLowerCase()) && /^Magic Initiate/.test(x.notes || ''));
      S.spells = S.spells.filter(x => !removed.includes(x));
      delete S.choices[dupKey];
      if (typeof renderSpells === 'function') renderSpells();
      logMsg(`🧹 Magic Initiate had been applied twice. Removed the extra spells: ${removed.map(x => x.name).join(', ') || 'none'}.`);
      done.push('Magic Initiate counted once');
    }
    // Magic Initiate (and other feats that teach spells): two cantrips and a level 1 spell
    for (const f of p.feats) {
      if (!f.def.choose || !f.def.choose.list) continue;
      const key = `Magic Initiate: ${f.full}`;
      if (S.choices[key]) continue;
      let list = (String(f.full).match(/\((Cleric|Druid|Wizard)\)/) || [])[1];
      if (!list) { const i = await promptFeatureChoice({ name: `${f.name}: spell list`, level: f.level || 1, choices: f.def.choose.list.map(n => ({ name: n, text: `${n} spells` })) }); if (i < 0) continue; list = f.def.choose.list[i]; }
      const picked = await pickSpells(list, f.name);
      if (!picked) continue;
      S.choices[key] = { list, cantrips: picked.cantrips, spell: picked.spell };
      addSpells(picked, list, f.name);
      done.push(`${f.name} (${list}): ${[...picked.cantrips, picked.spell].filter(Boolean).join(', ')}`);
    }
    // Expertise (Rogue, Bard, the Ranger's Deft Explorer, the Wizard's Scholar): choose among the skills you are proficient in
    // and the E boxes are ticked. Boxes ticked by hand before count toward what a feature gives, so nothing is asked twice.
    {
      const feats = p.list.filter(e => e.def.expertise).map(e => ({ def: e.def, want: F.scale(e.def.expertise, e.ctx || p.ctx) || 0, got: [].concat(S.choices[`Expertise: ${e.def.name}`] || []) }));
      const ticked = Object.keys(S.expertise || {}).filter(k => S.expertise[k] && S.skills[k]);
      let byHand = Math.max(0, ticked.length - feats.reduce((n, f) => n + f.got.filter(k => ticked.includes(k)).length, 0));
      for (const f of feats) {
        let open = f.want - f.got.length;
        const cover = Math.max(0, Math.min(open, byHand)); byHand -= cover; open -= cover;
        if (open <= 0) continue;
        const keys = (f.def.expertiseFrom || Object.keys(SKILLS)).filter(k => S.skills[k] && !S.expertise[k]);
        if (!keys.length) continue;   // nothing to choose yet (no proficiency in a skill this feature allows)
        const n = Math.min(open, keys.length), got = [];
        for (let i = 0; i < n; i++) {
          const left = keys.filter(k => !got.includes(k));
          const j = await promptFeatureChoice({ name: `${f.def.name}: Expertise${n > 1 ? ` (${i + 1} of ${n})` : ''}`, level: f.def.level || 1,
            choices: left.map(k => ({ name: NAMES[k] || k, text: 'A skill you are proficient in: your Proficiency Bonus is doubled for it.' })) });
          if (j < 0) break;   // skipped: asked again at the next Sync, or tick the E box yourself
          got.push(left[j]);
        }
        if (!got.length) continue;
        got.forEach(k => { S.expertise[k] = true; });
        S.choices[`Expertise: ${f.def.name}`] = f.got.concat(got);
        done.push(`${f.def.name}: Expertise in ${got.map(k => NAMES[k] || k).join(', ')}`);
      }
    }
    // Species spells (Elven Lineage, Gnomish Lineage, Fiendish Legacy): the cantrip now, a spell at levels 3 and 5
    // ... and the spells a feat, trait or feature names (Arcane Overload: Fire Bolt) or lets you choose (Fey-Touched)
    { const got = addSpeciesSpells(p); if (got.length) done.push(`Spells: ${got.join(', ')}`); if (got.ability) done.push(`Spellcasting ability: ${got.ability.toUpperCase()} (change it on the Spells page)`); }
    await pickGrantedSpells(p, done);
    // Weapon Mastery: the weapons you carry, picked for you (change them with the button by the AC box)
    const mp = await syncMastery();
    if (mp) done.push(`Weapon Mastery: ${mp.join(', ')}`);
    // "Feat: X" trackers the app doesn't know (not in the SRD): say so once
    const unknown = F.unknownFeats ? F.unknownFeats(data()) : [];
    const warned = [].concat(S.choices._unknownFeats || []);
    const fresh = unknown.filter(n => !warned.includes(n));
    if (fresh.length) { logMsg(`⚠️ **${fresh.join(', ')}** ${fresh.length > 1 ? "aren't" : "isn't"} one of the SRD feats, so the app can't apply ${fresh.length > 1 ? 'them' : 'it'}: keep track of ${fresh.length > 1 ? 'their' : 'its'} effect yourself.`); S.choices._unknownFeats = [...warned, ...fresh]; }
    cache = null; p = profile();
    // Trackers for every feature with uses or a switch (subclass, species and feat ones included), and info cards for the rest
    const cls = $('charClass').value;
    p.list.forEach(e => {
      if (e.source === 'feat' || e.source === 'invocation') {
        if ((e.def.uses !== undefined || e.def.toggle) && ensureTracker(e, 'feat')) done.push(e.name);
        // A feat with nothing to track (Alert from Versatile, an ASI feat) still gets a card under Features & Traits,
        // unless a "Feat: X" card already shows it
        else if (e.feat && e.def.uses === undefined && !e.def.toggle && !S.trackers.some(t => baseName(t.name) === e.name && /^Feat:/.test(t.name)) && ensureTracker(e, 'feat')) done.push(e.name);
        return;
      }
      // multiclass: every class and subclass you have (p.classes, p.subs from engine/features.js)
      const isSub = e.source === p.sub || (p.multi && (p.subs || []).includes(e.source)), isCls = e.source === cls || (p.multi && (p.classes || []).some(c => c.className === e.source));
      if (e.def.uses !== undefined || e.def.toggle || isSub || (isCls && !findTracker(e.name))) {
        if (e.def.style || e.def.invocations || e.def.metamagic) return;
        if (e.def.choices && findTracker(`${e.name} (`)) return;
        if (ensureTracker(e, e.source)) done.push(e.name);
      }
    });
    // Show what was chosen on the feature's card ("Fighting Style", "Eldritch Invocations"...)
    Object.entries(S.choices).forEach(([k, v]) => {
      const t = S.trackers.find(x => x.name === k); if (!t || v == null || (Array.isArray(v) && !v.length)) return;
      t.desc = `Chosen: ${[].concat(v).join(', ')}. ${String(t.desc || '').replace(/^Chosen: .*?\. /, '')}`;
    });
    // Remove our trackers for features you no longer have
    const names = new Set(p.list.map(e => e.name));
    const gone = S.trackers.filter(t => t.fx && !names.has(t.name)).map(t => t.name);
    if (gone.length) { S.trackers = S.trackers.filter(t => !(t.fx && !names.has(t.name))); logMsg(`➖ Features you no longer have: ${gone.join(', ')}.`); }
    cache = null;
    return done;
  }

  // ------------------------------------------------------------------
  // ABILITY SCORE IMPROVEMENT / FEATS / EPIC BOONS (replaces the sheet's promptASI)
  // ------------------------------------------------------------------
  function promptASI(level, epicIn) {
    return new Promise(resolve => {
      st();
      const epic = epicIn !== undefined ? !!epicIn : level === 19;   // multiclass: a class's own level 19 (js/multiclass.js asiPlan)
      const all = F.featOptions(data(), level, { epic }).filter(f => f.cat !== 'fightingStyle' && f.cat !== 'origin' && (epic ? f.cat === 'epic' || f.name === 'Ability Score Improvement' : f.cat === 'general'));
      const feats = all.filter(f => f.name !== 'Ability Score Improvement');
      const opts = ABL.map(a => `<option value="${a}">${ABILITY_NAMES[a]} (${abilScore(a)})</option>`).join('');
      openModal(epic ? 'Level 19: Epic Boon' : `Level ${level}: Ability Score Improvement or a feat`, `
        <p style="margin-bottom:10px;">${epic ? 'Take an Epic Boon feat (each gives +1 to an ability, max 30), or an Ability Score Improvement.' : 'Raise your ability scores (max 20), or take a feat. Feats are applied automatically.'}</p>
        <label class="modal-choice-btn" style="display:flex; align-items:center; gap:8px; cursor:pointer; box-sizing:border-box;"><input type="radio" name="asiMode" value="two" checked> <strong style="display:inline">+2 to one score</strong></label>
        <label class="modal-choice-btn" style="display:flex; align-items:center; gap:8px; cursor:pointer; box-sizing:border-box;"><input type="radio" name="asiMode" value="split"> <strong style="display:inline">+1 to two scores</strong></label>
        <label class="modal-choice-btn" style="display:flex; align-items:center; gap:8px; cursor:pointer; box-sizing:border-box;"><input type="radio" name="asiMode" value="feat"> <strong style="display:inline">${epic ? 'An Epic Boon' : 'A feat'}</strong></label>
        <div id="asiFeatBox" style="display:none;margin-bottom:8px;"><select id="asiFeatSel" style="width:100%;">${feats.map((f, i) => `<option value="${i}">${esc(f.name)}</option>`).join('')}</select><div id="asiFeatText" class="muted" style="margin-top:6px;"></div></div>
        <div class="inline-group"><select id="asiA">${opts}</select><select id="asiB">${opts}</select></div>
        <div id="asiMsg" class="muted" style="margin-bottom:8px;"></div>
        <button id="asiOk" class="primary" style="width:100%; padding:10px;">Apply</button>
        <button id="asiLater" class="modal-skip">Decide later</button>`, () => resolve());
      const mode = () => document.querySelector('input[name=asiMode]:checked').value;
      const feat = () => feats[parseInt($('asiFeatSel').value)];
      const featAbils = f => { const a = f && f.asi; if (!a) return []; return a.any ? ABL : [].concat(a.options || []); };
      const fillA = list => { $('asiA').innerHTML = list.map(a => `<option value="${a}">${ABILITY_NAMES[a]} (${abilScore(a)})</option>`).join(''); };
      const sync = () => {
        const m = mode();
        $('asiFeatBox').style.display = m === 'feat' ? '' : 'none';
        $('asiB').style.display = m === 'split' ? '' : 'none';
        if (m === 'feat') { const f = feat(); const ab = featAbils(f); $('asiFeatText').textContent = f ? f.text : ''; fillA(ab); $('asiA').style.display = ab.length ? '' : 'none'; }
        else { fillA(ABL); $('asiA').style.display = ''; }
      };
      document.querySelectorAll('input[name=asiMode]').forEach(x => x.onchange = sync);
      $('asiFeatSel').onchange = sync; sync();
      if (!feats.length) document.querySelector('input[name=asiMode][value=feat]').parentElement.style.display = 'none';
      $('asiOk').onclick = () => {
        const m = mode(), a = $('asiA').value, b = $('asiB').value;
        const cap20 = epic ? 30 : 20;
        let bonus = {}, f = null;
        if (m === 'two') bonus = { [a]: 2 };
        else if (m === 'split') { if (a === b) { $('asiMsg').textContent = 'Pick two different scores.'; return; } bonus = { [a]: 1, [b]: 1 }; }
        else { f = feat(); if (!f) return; if (f.asi && a) bonus = { [a]: f.asi.amount || 1 }; }
        const capOf = f && f.asi && f.asi.max ? f.asi.max : cap20;
        Object.keys(bonus).forEach(k => { bonus[k] = Math.max(0, Math.min(bonus[k], capOf - abilScore(k))); $(`stat${cap(k)}`).value = abilScore(k) + bonus[k]; });
        S.asi[level] = f ? { bonus, feat: f.name } : { bonus };
        if (f) S.feats.push({ name: f.name, level, source: 'asi', choice: a || null });
        cache = null;
        closeModal();
        const inc = Object.entries(bonus).filter(([, v]) => v).map(([k, v]) => `${k.toUpperCase()} +${v} → ${abilScore(k)}`).join(', ');
        logMsg(f ? `📜 **${f.name}** (level ${level})${inc ? `: ${inc}` : ''}.\n*${f.text}*` : `📈 **Ability Score Improvement (level ${level})**: ${inc}`);
        resolve();
      };
      $('asiLater').onclick = () => { closeModal(); resolve(); };
    });
  }

  // ------------------------------------------------------------------
  // CHARACTER TAB: armor and shield (for Unarmored Defense, Defense, speed), effective numbers
  // ------------------------------------------------------------------
  // Items that set an ability score (Gauntlets of Ogre Power: STR 19): the score box shows the item's value
  // while you're attuned, and your own score comes back when you unattune or drop the item.
  // S.fx.abilBase[a] = { own, applied, src }. If you change the box meanwhile (an ASI), the change goes to your own score.
  let scoreBusy = false;
  function syncItemScores() {
    if (scoreBusy) return false;
    const s = st(), base = s.abilBase || (s.abilBase = {});
    const want = profile().abilSet || {};   // the profile cache follows stats and inventory
    let changed = false;
    ['str', 'dex', 'con', 'int', 'wis', 'cha'].forEach(a => {
      const box = $(`stat${cap(a)}`); if (!box) return;
      const cur = parseInt(box.value) || 10, b = base[a], w = want[a];
      if (b && cur !== b.applied) b.own += cur - b.applied;   // edited while the item set it
      const own = b ? b.own : cur;
      if (w && w.value > own) {
        if (cur !== w.value || !b) { box.value = w.value; changed = true; if (!b || b.applied !== w.value) logMsg(`💪 **${w.src}**: ${a.toUpperCase()} is ${w.value} while you're attuned (your own score: ${own}).`); }
        base[a] = { own, applied: w.value, src: w.src };
      } else if (b) {
        box.value = own; delete base[a]; changed = true;
        logMsg(`↩️ ${a.toUpperCase()} is back to your own ${own}${b.src ? ` (${b.src} no longer applies)` : ''}.`);
      }
    });
    if (changed) { cache = null; scoreBusy = true; try { refreshSheet(); } finally { scoreBusy = false; } }
    return changed;
  }
  function renderHints() {
    if (!scoreBusy && syncItemScores()) return;
    const acEl = $('charAC'); if (!acEl) return;
    let box = $('fxArmorBox');
    if (!box) {
      box = document.createElement('div'); box.id = 'fxArmorBox'; box.className = 'fx-armor';
      box.innerHTML = `<select id="fxArmor" title="Armor you wear (used by Unarmored Defense, Defense, Fast Movement...)" onchange="FX.setArmor(this.value)">
          <option value="">Armor: guess</option><option value="none">No armor</option><option value="light">Light armor</option><option value="medium">Medium armor</option><option value="heavy">Heavy armor</option></select>
        <label title="Holding a shield"><input type="checkbox" id="fxShield" onchange="FX.setShield(this.checked)"> Shield</label>
        <button id="fxMastery" class="mini-btn" style="display:none" onclick="FX.chooseMastery()" title="Which weapons' mastery properties you can use"></button>
        <span id="fxAcHint" class="muted"></span>`;
      const host = $('fxArmorHost'), grid = acEl.closest('.vitals-grid'); if (host) host.appendChild(box); else if (grid) grid.after(box); else acEl.parentElement.appendChild(box);
    }
    $('fxArmor').value = S.armor || ''; $('fxShield').checked = !!S.shield;
    if (autoMastery()) cache = null;
    const p = profile();
    const mb = $('fxMastery');
    if (mb) { mb.style.display = p.masteries ? '' : 'none'; mb.textContent = `⚔️ Mastery: ${[].concat(S.choices['Weapon Mastery'] || []).join(', ') || 'none'} (${[].concat(S.choices['Weapon Mastery'] || []).length}/${p.masteries})`; }
    const parts = [];
    const wf = window.WildShape ? WildShape.form() : null;
    if (wf) parts.push(`🐾 **${wf.name} form**: AC **${ac()}**, the Beast's Strength, Dexterity and Constitution`);
    else if (p.ac !== (parseInt(acEl.value) || 10)) parts.push(`AC in play **${p.ac}**${p.acWhy.length ? ` (${p.acWhy.join(', ')})` : ''}`);
    if (!p.cantMove && p.speed !== sheetBaseSpeed()) parts.push(`speed ${p.speed} ft`);
    if (window.Armor && !wf) { const h = Armor.hint(); if (h) parts.push(h); }
    // armor that is worse than a feature's AC without it (a Zephyr's Sinuous Defense in Leather Armor)
    if (!wf && p.armor !== 'none' && p.acUnarmored && p.acUnarmored.ac > p.ac) parts.push(`💡 without armor your AC would be **${p.acUnarmored.ac}** (${p.acUnarmored.src}): take the armor off in the Inventory`);
    if (p.resist.length) parts.push(`resist ${p.resist.join(', ')}`);
    if (p.senses.length) parts.push(p.senses.join(', '));
    $('fxAcHint').innerHTML = parts.length ? mdToHtml(parts.join(' · ')) : '';
  }
  // Weapon Mastery picks: keeps yours, and fills free picks with weapons you carry.
  // Kinds of weapon the character carries that have a mastery property, e.g. ['Greatsword', 'Spear'].
  function carriedMastery() {
    return [...new Set(S.weapons.map(w => (F.weaponInfo(w.name) || {}).name).filter(n => n && F.WEAPONS[n] && F.WEAPONS[n].mastery))];
  }
  // Picks made for you follow the weapons you carry: a pick for a weapon you no longer have is swapped for one you do.
  // Picks you made yourself (the ⚔️ button, or the choice at Sync) are kept as they are.
  // Only picks this function made itself (listed in _masteryAuto) are swapped: picks in a save from before that list existed
  // may be the player's own, so they stay.
  const keptMastery = (cur, carried) => S.choices._masteryPicked ? cur : cur.filter(n => carried.includes(n) || !(S.choices._masteryAuto || []).includes(n));
  function autoMastery() {
    const want = profile().masteries; if (!want) return null;
    const before = [].concat(S.choices['Weapon Mastery'] || []), carried = carriedMastery();
    let have = keptMastery(before, carried);
    if (have.length < want) have = [...have, ...carried.filter(n => !have.includes(n))].slice(0, Math.max(want, have.length));
    if (have.join() === before.join()) return null;
    S.choices._masteryAuto = [...(S.choices._masteryAuto || []), ...have.filter(n => !before.includes(n))].filter(n => have.includes(n));
    S.choices['Weapon Mastery'] = have; cache = null;
    return have;
  }
  // At Sync: you choose your masteries; if you skip, the weapons you carry are picked for you.
  async function syncMastery() {
    const want = profile().masteries; if (!want) return null;
    const have = [].concat(S.choices['Weapon Mastery'] || []), carried = carriedMastery();
    const open = want - keptMastery(have, carried).length;
    // Asked once for each number of masteries: keep to the weapons you carry (the first answer, and what skipping does) or
    // choose from the full list. When you carry more kinds of weapon than you have masteries left, the list opens directly.
    const many = carried.filter(n => !have.includes(n)).length > open;
    if (open > 0 && (many || S.choices._masteryAsked !== want)) {
      S.choices._masteryAsked = want;
      let choose = many;
      if (!choose) {
        const mine = carried.slice(0, want);
        choose = await promptFeatureChoice({ name: `Weapon Mastery (${want} kind${want > 1 ? 's' : ''} of weapon)`, level: 1, choices: [
          { name: mine.length ? `The weapons you carry: ${mine.join(', ')}` : 'Decide later', text: 'Your masteries follow the weapons you carry. Change them any time with the Weapon Mastery button by the AC box.' },
          { name: 'Choose from the full list', text: `Pick ${want} kind${want > 1 ? 's' : ''} of weapon yourself. Your picks are kept until you change them.` }] }) === 1;
      }
      if (choose) { const pick = await chooseMastery(); if (pick) return pick; }
    }
    return autoMastery();
  }
  async function chooseMastery() {
    const want = profile().masteries; if (!want) return null;
    const carried = carriedMastery();
    const row = n => ({ name: n, text: `${carried.includes(n) ? '(carried) ' : ''}${F.WEAPONS[n].mastery}: ${F.MASTERY_TEXT[F.WEAPONS[n].mastery] || ''}` });
    const opts = [...carried, ...Object.keys(F.WEAPONS).filter(n => F.WEAPONS[n].mastery && F.WEAPONS[n].cat !== 'unarmed' && !F.WEAPONS[n].firearm && !carried.includes(n))].map(row);
    const cur = [].concat(S.choices['Weapon Mastery'] || []);
    const pre = (S.choices._masteryPicked ? cur : [...keptMastery(cur, carried), ...carried.filter(n => !cur.includes(n))]).slice(0, want);
    const pick = await pickMany(`Weapon Mastery (${want})`, `Choose ${want} kinds of weapons whose mastery property you can use. The weapons you carry are listed first.`, opts, want, pre);
    if (pick) { S.choices['Weapon Mastery'] = pick; S.choices._masteryPicked = true; delete S.choices._masteryAuto; cache = null; logMsg(`⚔️ **Weapon Mastery**: ${pick.join(', ') || 'none'}.`); refreshSheet(); }
    return pick;
  }
  function setArmor(v) { S.armor = v; cache = null; refreshSheet(); }
  // The AC box holds your total AC, so the Shield box adds or takes away its +2 there.
  function setShield(v) {
    v = !!v; if (v === !!S.shield) return;
    S.shield = v;
    const el = $('charAC'); el.value = (parseInt(el.value) || 10) + (v ? 2 : -2);
    logMsg(v ? `🛡️ Shield: AC ${el.value} (+2).` : `🛡️ No shield: AC ${el.value} (-2).`);
    cache = null; refreshSheet();
  }
  const effAcBonus = d => ((d && d.effects) || []).reduce((t, e) => t + (parseInt(e.acBonus) || parseInt(e.mods && e.mods.acBonus) || 0), 0);   // spells keep it in mods (Shield, Shield of Faith)   // Shield of Faith etc. (Battle view effects)
  // Armor Class with the spell effects on the character: Mage Armor (13 + DEX without armor), Shield of Faith, Barkskin (never under 17).
  function effAc(d, p) {
    const fx = (d && d.effects) || [], top = k => fx.reduce((m, e) => Math.max(m, parseInt(e.mods && e.mods[k]) || 0), 0);
    let v = p.ac; const base = top('acBase');
    const wf = window.WildShape ? WildShape.formFor(d) : null;      // a Beast form: its Armor Class (Mage Armor still counts)
    if (wf) return Math.max(Math.max(wf.ac, base ? base + p.mods.dex : 0) + effAcBonus(d), top('acMin'));
    if (base && p.armor === 'none') {
      const extras = (p.acWhy || []).reduce((t, x) => t + (parseInt((/\+(\d+)$/.exec(x) || [])[1]) || 0), 0);     // rings and the like stay on top
      v = Math.max(v, base + p.mods.dex + (d.shield ? 2 : 0) + extras);
    }
    return Math.max(v + effAcBonus(d), top('acMin'));
  }
  // Longstrider adds, to a Fly Speed too (the Fly spell with Longstrider: 70 ft); a Fly Speed is used when it is the faster way to move.
  // walkOnly: leave the Fly Speed out (the true walking Speed).
  const effSpeed = (d, base, walkOnly) => { const fx = (d && d.effects) || [], add = fx.reduce((t, e) => t + (parseInt(e.mods && e.mods.speedBonus) || 0), 0), wf = !walkOnly && window.WildShape ? WildShape.formFor(d) : null, fly = walkOnly ? 0 : Math.max(wf ? wf.speed.fly : 0, fx.reduce((m, e) => Math.max(m, parseInt(e.mods && e.mods.flySpeed) || 0), 0)); const v = add + Math.max(0, fly - (base || 0)) - (window.Armor ? Armor.slow(d) : 0), mult = fx.reduce((m, e) => (e.mods && e.mods.speedMult != null ? m * e.mods.speedMult : m), 1); return mult === 1 ? v : Math.floor(Math.max(0, (base || 0) + v) * mult) - (base || 0); };      // Haste doubles, its lethargy makes 0 (speedMult)      // armor's Strength requirement (js/armor.js)
  const sensesOf = id => { try { const m = !id || id === P.activeId ? null : memberById(id); const wf = window.WildShape ? WildShape.formFor(m ? memberData(m) : S) : null; if (wf) return wf.senses.slice(); return ((m ? profileFor(memberData(m)) : profile()).senses || []).slice(); } catch (e) { return []; } };
  function acOf(id) { if (!id || id === P.activeId) return effAc(S, profile()); const m = memberById(id); return m ? effAc(memberData(m), profileFor(memberData(m))) : null; }
  function speedOf(id) { if (!id || id === P.activeId) return speed(); const m = memberById(id); if (!m) return null; const sp = profileFor(memberData(m)).speed, v = sp + effSpeed(memberData(m), sp); return window.Gear ? Gear.cap(v, memberData(m)) : v; }
  // Disadvantage from what you wear: Stealth in heavy armor.
  function disFor(key) { if (key !== 'skill_stealth') return []; const p = profile(), pc = window.Armor ? Armor.piece(S) : null; return pc ? (pc.stealth ? [pc.name] : []) : p.armor === 'heavy' ? ['heavy armor'] : []; }      // the suit's own Stealth column (js/armor.js)

  // ------------------------------------------------------------------
  // MAGIC ITEMS ON THE SHEET (js/inventory.js calls these)
  // ------------------------------------------------------------------
  // Drink a potion / use an item: heal, Temporary HP, charges, and one fewer if it is used up.
  function useItem(id) {
    st();
    const entry = (S.inventory || []).find(i => String(i.id) === String(id)); if (!entry) return false;
    const def = F.itemDef(entry);
    if (!def || !(def.use || def.options)) { logMsg(`⚠️ ${entry.name} has nothing to use automatically.`); return false; }
    if (def.attune && !entry.attuned) { logMsg(`⚠️ **${def.name}** needs Attunement first (Attune in the Inventory, then a Short Rest).`); return false; }
    cache = null;
    const u = def.use || {};
    // its uses card is made at Sync Features: made here too, so Use works on an item only just put on (a Periapt of Health)
    const pe = u.heal || u.tempHp || u.apply || def.options ? profile().list.find(e => e.source === 'item' && e.name === def.name) : null;
    if (pe && pe.def.uses !== undefined && !findTracker(def.name)) { ensureTracker(pe, 'item'); cache = null; }
    if (pe && def.options) return use(def.name, null, { economy: true });   // what its charges do (def.options): the item's card
    if (def.options && !def.use) { logMsg(`⚠️ **${def.name}** has to be attuned, worn or in hand to be used${def.held ? ' (put it in the weapon set in hand)' : ''}.`); return false; }
    // healing, Temporary HP, use.apply: the item's rule runs, and a one-use item is one fewer there (use() → itemSpent)
    if (u.heal || u.tempHp || (u.apply && pe)) { if (!use(def.name, null, { economy: true })) return false; if (u.text && !u.apply) logMsg(`✨ **${def.name}**: ${u.text}`); saveData(); return true; }
    else {
      // No healing to roll: spend the action it takes and note the effect (potions, scrolls, dusts...)
      const act = u.act || (def.type === 'potion' ? 'bonus' : 'action');
      if (S.combat.active && myTurn()) {
        const h = host(), tu = turnUse();
        if (act === 'bonus') { if (!h.bonusFree()) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} already used the Bonus Action this turn.`); return false; } h.useBonus(); }
        else if (tu) { if (tu.action) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} already used the action this turn.`); return false; } tu.action = true; }
      }
      logMsg(`${def.type === 'potion' ? '🧪' : def.type === 'scroll' ? '📜' : '✨'} ${who()} ${verbFor(who(), 'uses')} **${def.name}**: ${u.text || def.text}`);
    }
    if (u.consumable) {
      entry.qty = (parseInt(entry.qty) || 1) - 1;
      if (entry.qty <= 0) S.inventory = S.inventory.filter(i => i !== entry);
      cache = null; if (typeof renderInventory === 'function') renderInventory();
    }
    saveData(); return true;
  }
  // A weapon row for a magic weapon item ("Frost Brand" + "Longsword" makes "Frost Brand Longsword").
  function weaponRowFor(def, base) {
    const wi = F.weaponInfo((def.weapon && def.weapon.base) || base || ''); if (!wi) return null;
    const ranged = wi.range === 'ranged', fin = wi.props.includes('F');
    const sm = abilMod('str'), dm = abilMod('dex');
    const name = new RegExp(wi.name, 'i').test(def.name) ? def.name : `${def.name} ${wi.name}`;
    return { id: newId(), name, ability: ranged || (fin && dm > sm) ? 'dex' : 'str', dmgDice: wi.dice, dmgType: wi.type, isProf: true, range: ranged ? 'ranged' : 'melee', itemId: def.id };
  }
  const itemList = () => Object.entries((window.SRDEngine && SRDEngine.ITEMS) || {}).map(([id, x]) => Object.assign({ id }, x));

  window.FX = {
    version: F.VERSION, profile, profileFor, data, host, hold, invalidate: () => { cache = null; held = null; },
    // one weapon attack back at a foe, outside the turn's attacks (Glorious Defense, js/feats.js); the same strike Retaliation makes
    strikeBack: (foe, why) => { const e = foe && enemyById(foe.id), w = bestWeapon(false); if (!e || e.hp <= 0 || !w || (parseInt($('charHP').value) || 0) <= 0) return false; logMsg(`⚔️ **${why}**: ${who()} ${verbFor(who(), 'strikes')} back at ${e.name}.`); attackWith(w, { target: e }); flushAfter(); refreshSheet(); renderEnemies(); return true; },
    // numbers
    ac, acOf, speedOf, sensesOf, disFor, speed, walkSpeed: () => speed(true), initBonus, saveBonus: saveBonusFx, skillExtra, advExtra, immuneTo, hpBonus, memberInit, toHit,
    // attacks and defense
    rollAttack, attackWith, attackPreview, flushAfter, attacksPerAction, spellDamageBonus, spellRiderParts, defenseReasons, incoming, dropToZero, adjustD20,
    // turns and rests
    tick, turnStart, turnEnds, endCombat, rest,
    // features
    handles, barWhy, nameOf, labelOf, use, costOf, chooseMastery, extraActions, chipsHTML, spendHTML, cycleSpend, spendMode, spendables, reactAnswer, autoTurn, sync, promptASI, renderHints, setArmor, setShield,
    useBonus: () => host().useBonus(), useReaction: () => host().useReaction(), bonusFree: () => host().bonusFree(), reactionFree: () => host().reactionFree(),
    giveInspiration, healBonus, partyAura,
    // magic items
    useItem, weaponRowFor, itemList, itemDef: e => F.itemDef(e), syncItemScores,
    attuneMax: () => { try { return profile().attuneMax || 3; } catch (e) { return 3; } }
  };
})();
