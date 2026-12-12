// =====================================================================
// MORE SPELLS WITH RULES (base-rules gap list, priority 3). Spells that printed their text only; each one is a rule in
// SpellFX.RULES (js/spellfx.js), so js/spellcast.js spends the slot, starts Concentration and calls it.
//   Haste              an ally: Speed doubled, +2 AC, Advantage on DEX saves, one more action a turn (Attack with one attack,
//                      Dash, Disengage, Hide or Utilize: js/battle.js). When it ends: Incapacitated and Speed 0 until the end
//                      of the target's next turn (in a fight).
//   Slow               up to six foes, WIS save: Speed halved, −2 AC and DEX saves, no Reactions, one action (no Multiattack,
//                      no extra abilities after it); a new save at the end of each of its turns.
//   Power Word Stun    no save: 150 HP or fewer, Stunned (CON save at the end of each of its turns); more, Speed 0 until the
//                      start of your next turn.
//   Banishment         CHA save: Incapacitated on a demiplane, out of reach, until the spell ends. An Aberration, Celestial,
//                      Elemental, Fey or Fiend held the full minute doesn't come back (it leaves the fight).
//   Hideous Laughter   WIS save: Prone and Incapacitated; a new save at the end of each of its turns and when it takes damage
//                      (with Advantage then).
//   Blindness/Deafness CON save: Blinded or Deafened (asked) for 1 minute; a new save at the end of each of its turns.
// A foe's hold is e.spellHolds: [{ spell, by, save, dc, conds, fx, ac, repeat, dmgAdv, rounds, banished }]. Another foe's area (js/monsters.js)
// adds magic (false: not a spell) and second ({ conds, repeat, wake }: what the next failed save turns it into).
// A party member picked for one of these ("creatures of your choice": Sleep, Weird, Slow, Hideous Laughter, Eyebite, Divine Word) or caught
// in an area with a repeated save makes the same saves at the end of their turns: their hold is an effect on them, { name, source, conc,
// hold: { save, dc, conds, repeat, mode, dmg, dmgAdv, skip } } (see "holds on party members" below).
//   Beacon of Hope     allies: Advantage on WIS saves and Death Saves; healing spells heal the most their dice can give.
//   Resistance         an ally: damage of the chosen type is reduced by 1d4, once a turn (FX.incoming).
//   Protection from Evil and Good   Aberrations, Celestials, Elementals, Fey, Fiends and Undead attack the target with
//                      Disadvantage and can't Charm or Frighten it.
//   Warding Bond       a companion: +1 AC and saves, Resistance to all damage; the caster takes the same damage; ends
//                      when the caster drops to 0 HP or casts it again.
//   Enlarge/Reduce     an ally (asked which): Advantage (Disadvantage) on STR saves and Athletics, weapon hits +1d4 (−1d4).
//   Blink              a d6 at the end of each of your turns: 4–6, no foe can attack you until the start of your next turn.
//   Divine Word        CHA save: by Hit Points (dies, Blinded/Deafened/Stunned 1 hour, ...); Celestials, Elementals, Fey
//                      and Fiends are sent home (they leave the fight).
// Batch 5: Confusion (a d10 at the start of each of its turns), Eyebite (Asleep, Panicked or Sickened; a Magic action for the next one).
// Batch 6: Wall of Fire, Blade Barrier, Wall of Thorns (the damage when it appears; the foes picked stay in it and take its damage at
//   the end of each of their turns until the ✕ on its chip or the spell's end), Wall of Ice (10d6 when it appears, not the frigid
//   air's 5d6 too), Prismatic Wall and Wall of Stone (their text, no damage when they appear), Dragon's Breath (a Magic action:
//   a 15-foot Cone), Delayed Blast Fireball (+1d6 at the end of each of your turns, explodes when the spell ends).
//   Not covered: the walls as shapes on the map (paint them with 🧱), damage when a creature enters a wall, the bead being touched
//   or thrown, Wall of Force, and a party member in a wall or the explosion.
// Batch 7: damage on later turns (Faithful Hound, Conjure Animals, Phantasmal Force, Searing Smite, Heat Metal, Tsunami,
//   Storm of Vengeance): see that section below. Spirit Guardians: no save when cast (a foe already inside saves later); a foe
//   that enters it, that it moves onto, or that ends its turn within 15 feet of the caster makes the WIS save (once a turn); a foe
//   in it has half Speed.
// Slow's 25% failure of a slowed caster's Somatic spell: js/spellcast.js (a hero) and js/monsters.js slowFails (a foe's Spellcasting).
// Eyebite's later Magic action: on the foe's card, or a bar button per party member. Compulsion: a Bonus Action button names the
//   direction, and each creature it Charms repeats the save after that turn's move (Spells.repeatMode 'moved').
// Not covered: a foe's spell the app doesn't cast for it (rolled by the DM), where a slowed caster still has to roll the 25%;
//   Compulsion's move itself (you move the tokens), and a foe's Auto turn ignoring the named direction;
//   Beacon of Hope on healing that is not a spell (potions, features); Warding Bond's 60-foot limit; Blink's Ethereal Plane
//   beyond attacks (a foe's area still reaches the caster).
// =====================================================================
(function () {
  const X = window.SpellFX; if (!X || !X.RULES) return;
  const SP = () => window.Spells;
  const R = X.RULES;
  const nameOf = id => { const m = memberById(id); return m ? memberName(m) : '?'; };
  const foeOf = id => S.enemies.find(e => String(e.id) === String(id) && e.hp > 0) || null;
  const isActive = id => id === P.activeId;
  const condsOf = id => isActive(id) ? S.conditions : (d => d ? (d.conditions || (d.conditions = {})) : {})((memberById(id) || {}).data);
  function addCond(id, name, source) { if (isActive(id)) setCondition(name, true, source, null, true); else condsOf(id)[name] = { source }; }
  function dropCond(id, name, source) { const c = condsOf(id)[name]; if (!c || (source && c.source !== source)) return; if (isActive(id)) setCondition(name, false, 'manual', null, true); else delete condsOf(id)[name]; }
  const redraw = () => { if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderConditions === 'function') renderConditions(); if (typeof renderRoster === 'function') renderRoster(); if (typeof renderPlay === 'function') renderPlay(); };
  const concOf = id => (id === P.activeId ? S.concentration : ((memberById(id) || {}).data || {}).concentration) || null;

  // ---------------- holds on foes ----------------
  // a failed save: the conditions (tracked by the caster's Concentration when it has one), the effect and the hold
  function holdFoe(c, e, h) {
    const me = P.activeId, conds = [];
    (h.conds || []).forEach(k => { if (e.conditions && e.conditions[k]) return; if (setEnemyCondition(e.id, k, true, me)) { conds.push(k); if (c.conc && k !== 'prone') c.conc.conds.push({ enemyId: e.id, cond: k }); } });
    if ((h.conds || []).length && !conds.length && !h.fx) return null;     // immune to all of it
    if (h.fx) SP().addEffect(e.id, { name: h.spell, mods: h.mods || {}, source: me, conc: !!c.conc, rounds: null });
    if (h.ac) e.ac = (parseInt(e.ac) || 10) - h.ac;
    const hold = Object.assign({ by: me, dc: spellDC() }, h, { conds: conds.filter(k => k !== 'prone'), mods: undefined });
    (e.spellHolds || (e.spellHolds = [])).push(hold);
    return hold;
  }
  function release(e, h, why) {
    e.spellHolds = (e.spellHolds || []).filter(x => x !== h);
    h.conds.forEach(k => { const cd = e.conditions && e.conditions[k]; if (cd && String(cd.source) === String(h.by)) delete e.conditions[k]; });
    if (h.fx && e.effects) e.effects = e.effects.filter(x => !(x.name === h.spell && String(x.source) === String(h.by)));
    if (h.ac) e.ac = (parseInt(e.ac) || 10) + h.ac;
    const cn = concOf(h.by); if (cn && cn.conds) cn.conds = cn.conds.filter(k => !(String(k.enemyId) === String(e.id) && h.conds.includes(k.cond)));
    if (why) logMsg(why);
  }
  X.releaseHold = release;     // a foe shaking an ally awake (js/monsters.js shakeAwake)
  const holdsOf = e => (e && e.spellHolds) || [];
  const hasHold = (e, flag) => holdsOf(e).some(h => h[flag]);
  // the save at the end of the foe's turn, or the duration running out
  function endTurn(e) {
    holdsOf(e).slice().forEach(h => {
      if (h.burn && e.hp > 0) burn(e, h);          // a wall it ends its turn in (batch 6)
      if (h.rounds != null && --h.rounds <= 0) return release(e, h, `⌛ **${h.spell}** ends on ${e.name} (1 minute).`);
      if (!h.repeat || e.hp <= 0) return;
      const sv = SP().enemySave(e, h.save, h.dc, 'effect', h.magic);
      if (sv.ok) release(e, h, `${sv.line}\n🌟 ${e.name} shakes off **${h.spell}**.`);
      else if (h.second) {
        release(e, h, `${sv.line}\n${e.name} fails again (**${h.spell}**).`);
        const conds = h.second.conds.filter(k => !(e.conditions || {})[k] && setEnemyCondition(e.id, k, true, h.by));
        if (conds.length && (h.second.repeat || h.second.wake)) e.spellHolds.push(Object.assign({}, h, h.second, { conds, second: null, rounds: 10 }));
      } else logMsg(`${sv.line}\n${e.name} is still under **${h.spell}**.`);
    });
  }

  // ---------------- holds on party members ----------------
  // The hold is an effect on the member (it shows on their card, and Spells.endConcentration takes it off with the Concentration); its
  // conditions are in conc.conds as { memberId, cond }, which js/areas.js takes off then. Asleep ones carry a mon.wake, so damage and an
  // ally's 👋 Wake action end them as they do a monster's sleep (js/monsters.js).
  const pcHolds = id => SP().effectsOf(id).filter(x => x.hold);
  const whoNow = () => $('charName').value || 'You';
  // Sleep: a creature that doesn't sleep (an elf) or with Immunity to Exhaustion succeeds on its saves. The member on screen; null if not.
  X.sleepProofPc = spell => !/^sleep$/i.test(spell || '') ? null : /\belf\b/i.test(($('charRace') || {}).value || '') ? "an elf (Trance): magic can't put them to sleep" : window.FX && FX.immuneTo && FX.immuneTo('exhaustion') ? 'immune to Exhaustion' : null;
  // The member on screen failed the save against `spell` cast by `by`: its conditions (those already on from it are kept) and the hold
  function holdPc(by, spell, h) {
    const id = String(P.activeId), c = concOf(by), cc = c && c.spell === spell ? c : null, conds = [];
    (h.conds || []).forEach(k => {
      const was = S.conditions[k];
      if (isOn(was) && !(typeof was === 'object' && String(was.source) === String(by))) return;      // already so from something else
      if (!isOn(was)) setCondition(k, true, by);
      const on = S.conditions[k]; if (!on || typeof on !== 'object' || String(on.source) !== String(by)) return;     // immune
      if (h.wake) on.mon = { src: by, srcName: nameOf(by), by: spell, grp: `${by}|${spell}`, wake: 1 };
      conds.push(k);
      if (cc && k !== 'prone' && !(cc.conds || (cc.conds = [])).some(x => String(x.memberId) === id && x.cond === k)) cc.conds.push({ memberId: id, cond: k });
    });
    if ((h.conds || []).length && !conds.length && !h.mods) return null;
    const hold = { save: h.save, dc: h.dc, conds: conds.filter(k => k !== 'prone'), repeat: !!h.repeat, mode: h.mode || null, dmg: h.dmg || null, dmgAdv: !!h.dmgAdv,
      skip: h.mode === 'sleep' && S.combat && S.combat.active && String((S.combat.order[S.combat.turn] || {}).id) === id ? 1 : 0 };      // "until the end of its next turn": not this one
    SP().addEffect(id, { name: spell, mods: h.mods || {}, source: by, conc: !!cc, rounds: null, hold });
    if (cc && h.held) cc.held = true;      // nothing left held: the Concentration ends (Spells.concFreed)
    return hold;
  }
  // A party member's save against a spell picked on them, after the cast is written (c.later, js/spellcast.js). then(by, dc) on a failure.
  function pcTarget(c, id, abil, then, onOk) {
    const by = P.activeId, dc = spellDC(), spell = c.s.name;
    const go = () => asMember(String(id), () => {
      const m = memberById(String(id)); if (!m || (typeof memberDead === 'function' && memberDead(m))) return;
      if (window.Metamagic && Metamagic.careful && Metamagic.careful()) { logMsg(`🔮 ${whoNow()} ${verbFor(whoNow(), 'is')} spared by Careful Spell: the save against ${spell} succeeds.`); if (onOk) onOk(); return; }
      const proof = X.sleepProofPc(spell);
      if (proof) { logMsg(`🛡️ ${whoNow()} ${verbFor(whoNow(), 'is')} ${proof}: the save against ${spell} succeeds.`); if (onOk) onOk(); return; }
      if (!pcSaveLog(abil, dc, spell, { spell: true }).ok) then(by, dc); else if (onOk) onOk();
      saveData();
    });
    if (c.later) c.later.push(go); else go();
  }
  // Sleep, Weird or another spell whose condition is saved against again (js/areas.js, after the member on screen failed and got it)
  X.repeatPc = (by, s, i, dc) => {
    const mode = SP().repeatMode ? SP().repeatMode(s, i) : null, on = i.condition && S.conditions[i.condition];
    if (!mode || !on || typeof on !== 'object' || String(on.source) !== String(by)) return null;      // immune to it: nothing to save against
    return holdPc(by, s.name, { save: i.save, dc, conds: [i.condition], repeat: true, mode: mode === 'sleep' || mode === 'moved' ? mode : null, dmg: i.repeatDamage || null, wake: mode === 'sleep', held: true });
  };
  // The hold's end: its conditions, the effect, its place in the caster's Concentration. why: the log line (none: it's already said)
  function releasePc(id, x, why) {
    const list = SP().effectsOf(id), at = list.indexOf(x); if (at >= 0) list.splice(at, 1);
    const cs = condsOf(id);
    x.hold.conds.forEach(k => { const cd = cs[k]; if (!cd || typeof cd !== 'object' || String(cd.source) !== String(x.source)) return; if (isActive(id)) setCondition(k, false, 'manual', null, true); else delete cs[k]; });
    const cn = concOf(x.source); if (cn && cn.conds) cn.conds = cn.conds.filter(k => !(String(k.memberId) === String(id) && x.hold.conds.includes(k.cond)));
    if (why) logMsg(why);
    if (SP().concFreed) SP().concFreed(x.source, x.name);
    redraw();
  }
  // Holds whose conditions are all gone (shaken awake, woken by damage, taken off by hand) end quietly.
  const gone = (id, x) => x.hold.conds.length && !x.hold.conds.some(k => isOn(condsOf(id)[k]));
  const tidy = () => P.members.forEach(m => pcHolds(m.id).forEach(x => { if (gone(m.id, x)) releasePc(m.id, x); }));
  // The end of a party member's turn: each hold's save, as a foe's (endTurn above)
  function pcEndTurn(id) {
    if (!pcHolds(id).length) return;
    asMember(String(id), () => pcHolds(id).forEach(x => {
      const h = x.hold, who = whoNow();
      if (!SP().effectsOf(id).includes(x)) return;
      if (gone(id, x)) return releasePc(id, x);
      if (h.skip) { h.skip = 0; return; }
      if (!h.repeat) return;
      if (h.mode === 'moved') { if (!h.moved) return; delete h.moved; }      // Compulsion: the save only after a turn they were made to move
      const proof = X.sleepProofPc(x.name);
      if (proof) return releasePc(id, x, `🛡️ ${who} ${verbFor(who, 'is')} ${proof}: **${x.name}** ends on ${pron(who, 'you', 'them')}.`);
      if (pcSaveLog(h.save, h.dc, `${x.name}, again`, { spell: true, against: h.conds }).ok) return releasePc(id, x, `🌟 ${who} ${verbFor(who, 'shakes')} off **${x.name}**.`);
      if (h.mode === 'sleep') {          // the second failure: Unconscious for the duration, until damage or a shake wakes them
        const k0 = h.conds.slice(); releasePcConds(id, x);
        setCondition('unconscious', true, x.source);
        const on = S.conditions.unconscious;
        if (!on || typeof on !== 'object' || String(on.source) !== String(x.source)) return releasePc(id, x, `${who} can't fall Unconscious: **${x.name}** ends on ${pron(who, 'you', 'them')}.`);
        on.mon = { src: x.source, srcName: nameOf(x.source), by: x.name, grp: `${x.source}|${x.name}`, wake: 1 };
        Object.assign(h, { conds: ['unconscious'], mode: 'asleep', repeat: false });
        const cn = concOf(x.source); if (cn && cn.spell === x.name) cn.conds = (cn.conds || []).filter(k => !(String(k.memberId) === String(id) && k0.includes(k.cond))).concat({ memberId: String(id), cond: 'unconscious' });
        logMsg(`😴 ${who} ${verbFor(who, 'falls')} **Unconscious** (${x.name}) until the spell ends, ${pron(who, 'you take', 'they take')} damage or someone shakes ${pron(who, 'you', 'them')} awake.`);
      } else if (h.dmg) {                // Weird: the terror's damage on each failed save
        const r = rollDice(h.dmg.dice), type = String(h.dmg.type || '').toLowerCase();
        const inc = window.FX ? FX.incoming([{ amount: r.total, type }], { attack: false }) : null, take = inc ? inc.total : r.total;
        if (inc && inc.lines && inc.lines.length) logMsg(inc.lines.join('\n'));
        logMsg(`${who} ${verbFor(who, 'is')} still ${h.conds.map(cap).join(', ') || 'held'} (${x.name}) and ${verbFor(who, 'takes')} ${r.text} = **${take}** ${h.dmg.type}${inc && inc.notes && inc.notes.length ? ` *(${inc.notes.join('; ')})*` : ''}.`);
        if (take > 0) damagePlayer(take, x.name);
      } else logMsg(`${who} ${verbFor(who, 'is')} still under **${x.name}**.`);
    }));
    saveData(); redraw();
  }
  // the conditions alone, the hold staying (Sleep turning to Unconscious)
  function releasePcConds(id, x) { const cs = condsOf(id); x.hold.conds.forEach(k => { const cd = cs[k]; if (cd && typeof cd === 'object' && String(cd.source) === String(x.source)) { if (isActive(id)) setCondition(k, false, 'manual', null, true); else delete cs[k]; } }); }
  // The member on screen took damage (js/combat.js damagePlayer, through Monsters.hurt): sleep has ended (js/monsters.js), and
  // Hideous Laughter gives a new save, with Advantage
  function pcHurt() {
    const id = P.activeId, who = whoNow();
    tidy();
    if ((parseInt($('charHP').value) || 0) <= 0) return;
    pcHolds(id).filter(x => x.hold.dmgAdv).forEach(x => {
      if (pcSaveLog(x.hold.save, x.hold.dc, `${x.name}, damage`, { spell: true, reasons: ['taking damage'], against: x.hold.conds }).ok) releasePc(id, x, `🌟 The pain snaps ${who} out of **${x.name}**.`);
      else logMsg(`${who} ${verbFor(who, 'keeps')} laughing.`);
    });
  }
  if (window.Monsters && Monsters.hurt) { const h0 = Monsters.hurt; Monsters.hurt = (...a) => { const r = h0(...a); try { pcHurt(); } catch (x) { console.warn(x); } return r; }; }
  if (window.Monsters && Monsters.pcAct) { const p0 = Monsters.pcAct; Monsters.pcAct = (...a) => { const r = p0(...a); try { tidy(); } catch (x) { console.warn(x); } return r; }; }     // the 👋 Wake action

  // ---------------- the spells ----------------
  // pcFn(by, dc): a party member picked as a target failed the save (the member is on screen)
  function saveEach(c, abil, fn, pcFn) {
    c.targets.forEach(tid => {
      if (isMemberId(tid)) { if (pcFn) pcTarget(c, tid, abil, pcFn); return; }
      const e = foeOf(tid); if (!e) return;
      if (hasHold(e, 'banished')) { c.lines.push(`${e.name} is on another plane (Banishment): out of reach.`); return; }
      const sv = SP().enemySave(e, abil, spellDC(), 'effect'); c.lines.push(sv.line);
      if (!sv.ok) fn(e);
    });
    if (!c.targets.length) c.lines.push('Pick the targets first.');
  }
  R['slow'] = { who: 'foes', targets: 6, run(c) {
    saveEach(c, 'wis', e => { const h = holdFoe(c, e, { spell: 'Slow', save: 'wis', repeat: true, fx: true, ac: 2, slowed: true, mods: { speedMult: 0.5, saveBonusBy: { dex: -2 } } });
      if (h) c.lines.push(`🐌 ${e.name} is **slowed**: half Speed, AC ${e.ac} (−2), −2 to DEX saves, no Reactions, an action or a Bonus Action (one attack). A new WIS save at the end of each of its turns.`); },
    (by, dc) => { if (holdPc(by, 'Slow', { save: 'wis', dc, repeat: true, mods: { acBonus: -2, speedMult: 0.5, saveBonusBy: { dex: -2 }, slowed: true } })) logMsg(`🐌 ${whoNow()} ${verbFor(whoNow(), 'is')} **slowed**: half Speed, −2 AC and DEX saves, no Reactions, an action or a Bonus Action (one attack). A new WIS save at the end of each of ${pron(whoNow(), 'your', 'their')} turns.`); });
  } };
  R['power-word-stun'] = { who: 'foes', targets: 1, run(c) {
    const e = foeOf(c.targets[0]); if (!e) { c.lines.push('Pick a target first.'); return; }
    if (e.hp <= 150) { const h = holdFoe(c, e, { spell: 'Power Word Stun', save: 'con', repeat: true, conds: ['stunned'] }); if (h) c.lines.push(`💫 ${e.name} (${e.hp} HP) is **Stunned**. A CON save at the end of each of its turns ends it.`); }
    else { SP().addEffect(e.id, { name: 'Power Word Stun', mods: { speedMult: 0 }, source: P.activeId, oneShot: true }); c.lines.push(`${e.name} has ${e.hp} Hit Points, over 150: not Stunned, but its **Speed is 0** until the start of your next turn.`); }
  } };
  R['banishment'] = { who: 'foes', targets: 1, upcastTargets: 1, run(c) {
    saveEach(c, 'cha', e => { const h = holdFoe(c, e, { spell: 'Banishment', conds: ['incapacitated'], fx: true, banished: true, mods: { banished: true } });
      if (h) c.lines.push(`🌀 ${e.name} vanishes to a harmless demiplane: Incapacitated and out of reach until the spell ends.`); });
  } };
  R['hideous-laughter'] = { who: 'foes', targets: 1, upcastTargets: 1, run(c) {
    saveEach(c, 'wis', e => { const h = holdFoe(c, e, { spell: 'Hideous Laughter', save: 'wis', repeat: true, dmgAdv: true, conds: ['prone', 'incapacitated'] });
      if (h) c.lines.push(`😂 ${e.name} falls **Prone**, laughing, **Incapacitated** for the duration. A new WIS save at the end of each of its turns, and with Advantage each time it takes damage.`); },
    (by, dc) => { if (holdPc(by, 'Hideous Laughter', { save: 'wis', dc, repeat: true, dmgAdv: true, conds: ['prone', 'incapacitated'] })) logMsg(`😂 ${whoNow()} ${verbFor(whoNow(), 'falls')} Prone, laughing, Incapacitated for the duration. A new WIS save at the end of each of ${pron(whoNow(), 'your', 'their')} turns, and with Advantage each time ${pron(whoNow(), 'you take', 'they take')} damage.`); });
  } };
  R['blindness-deafness'] = { who: 'foes', targets: 1, upcastTargets: 1, run(c) {
    const failed = [];
    saveEach(c, 'con', e => failed.push(e));
    if (!failed.length) return;
    const me = P.activeId, dc = spellDC();
    const apply = k => { if (P.activeId !== me) return; failed.forEach(e => { if (!(e.hp > 0)) return; const h = holdFoe({ conc: null }, e, { spell: 'Blindness/Deafness', save: 'con', repeat: true, rounds: 10, conds: [k], dc }); if (h) logMsg(`🙈 ${e.name} is **${k === 'blinded' ? 'Blinded' : 'Deafened'}** for 1 minute (a CON save at the end of each of its turns ends it).`); }); saveData(); redraw(); };
    openModal('✨ Blindness/Deafness', `<p class="muted" style="margin-bottom:10px;">${esc(failed.map(e => e.name).join(', '))} failed the save. Which condition?</p>
      <button class="modal-choice-btn" id="bdBlind"><strong>Blinded</strong></button><button class="modal-choice-btn" id="bdDeaf"><strong>Deafened</strong></button>`);
    let done = false; const pick = k => { if (done) return; done = true; closeModal(); apply(k); };
    $('bdBlind').onclick = () => pick('blinded'); $('bdDeaf').onclick = () => pick('deafened');
    c.lines.push('*(Blinded unless you pick Deafened.)*');
    // closing the window another way keeps the default
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') { clearInterval(t); pick('blinded'); } }, 200);
  } };
  R['haste'] = { who: 'allies', targets: 1, run(c) {
    const id = c.targets[0] || P.activeId;
    SP().addEffect(id, { name: 'Haste', mods: { acBonus: 2, advSaves: ['dex'], speedMult: 2, hasted: true }, source: P.activeId, conc: true, rounds: null });
    if (c.conc) c.conc.haste = id;
    c.lines.push(`⚡ ${nameOf(id)} is **hasted**: Speed doubled, +2 AC, Advantage on DEX saves, and one more action each turn (Attack with one attack, Dash, Disengage, Hide or Utilize). When it ends: a turn of lethargy.`);
  } };

  // ---------------- the hooks ----------------
  // Haste ends: lethargy for the target (in a fight); Banishment ends: back, or gone for good
  const ce0 = X.concEnded;
  X.concEnded = (spell, conc) => {
    const r = ce0(spell, conc);
    const by = P.activeId;
    S.enemies.slice().forEach(e => holdsOf(e).slice().forEach(h => {
      if (h.spell !== spell || String(h.by) !== String(by)) return;
      const gone = h.banished && conc && conc.rounds != null && conc.rounds <= 0 && /aberration|celestial|elemental|fey|fiend/i.test(String(((window.Monsters && Monsters.def ? Monsters.def(e) : null) || {}).type || e.type || ''));
      release(e, h, h.banished ? (gone ? null : `🌀 ${e.name} comes back from the demiplane.`) : null);
      if (gone) { logMsg(`🌀 ${e.name} held a full minute: it doesn't come back (sent to its home plane) and leaves the fight.`); removeEnemy(e.id); }
    }));
    if (spell === 'Haste' && conc && conc.haste && memberById(conc.haste)) {
      const id = conc.haste;
      if (S.combat && S.combat.active) {
        addCond(id, 'incapacitated', 'Haste (lethargy)');
        SP().addEffect(id, { name: 'Lethargy (Haste)', mods: { speedMult: 0 }, source: id, rounds: null, lethargy: 'waiting' });
        logMsg(`🥱 A wave of lethargy: ${nameOf(id)} is **Incapacitated** with Speed 0 until the end of their next turn.`);
      }
    }
    redraw();
    return r;
  };
  function lethargyOff(id) {
    const list = SP().effectsOf(id), i = list.findIndex(x => x.lethargy); if (i < 0) return;
    list.splice(i, 1); dropCond(id, 'incapacitated', 'Haste (lethargy)'); logMsg(`${nameOf(id)} shakes off the lethargy of Haste.`);
  }
  const ON = (n, fn) => { const o = window[n]; if (typeof o === 'function') window[n] = function (...a) { return fn(o, a, this); }; };
  ON('nextTurn', (o, a, self) => {
    try {
      const cur = S.combat.active && S.combat.order[S.combat.turn];
      if (cur && !isMemberId(cur.id)) { const e = foeOf(cur.id); if (e) endTurn(e); }
      if (cur && isMemberId(cur.id)) pcEndTurn(cur.id);      // a party member's saves against Sleep, Weird, Slow...
      if (cur && isMemberId(cur.id) && SP().effectsOf(cur.id).some(x => x.lethargy === 'started')) lethargyOff(cur.id);
    } catch (x) { console.warn(x); }
    const res = o.apply(self, a);
    try {
      const nw = S.combat.active && S.combat.order[S.combat.turn];
      if (nw && isMemberId(nw.id)) SP().effectsOf(nw.id).forEach(x => { if (x.lethargy === 'waiting') x.lethargy = 'started'; });
    } catch (x) { console.warn(x); }
    return res;
  });
  ON('endCombat', (o, a, self) => { P.members.forEach(m => { if (SP().effectsOf(m.id).some(x => x.lethargy)) lethargyOff(m.id); }); return o.apply(self, a); });
  // Hideous Laughter: damage gives a new save, with Advantage
  ON('damageEnemy', (o, a, self) => {
    const e = a[0], res = o.apply(self, a);
    try {
      holdsOf(e).filter(h => h.dmgAdv).forEach(h => {
        if (!(e.hp > 0) || !(e.spellHolds || []).includes(h)) return;
        const s1 = SP().enemySave(e, h.save, h.dc, 'effect'), s2 = s1.ok ? null : SP().enemySave(e, h.save, h.dc, 'effect');
        const line = `${s1.line}${s2 ? `\n${s2.line} *(Advantage: damage)*` : ''}`;
        if (s1.ok || (s2 && s2.ok)) release(e, h, `${line}\n🌟 The pain snaps ${e.name} out of **${h.spell}**.`); else logMsg(`${line}\n${e.name} keeps laughing.`);
      });
    } catch (x) { console.warn(x); }
    return res;
  });
  // Slow: no Reactions; Banishment: out of reach
  ON('enemyRestrictions', (o, a, self) => {
    const r = o.apply(self, a), e = a[0];
    if (hasHold(e, 'slowed')) { r.blocked = Object.assign({}, r.blocked); r.blocked.reaction = r.blocked.reaction || 'slowed (Slow)'; }
    return r;
  });
  ON('pcRestrictions', (o, a, self) => {
    const r = o.apply(self, a);
    if ((S.effects || []).some(x => x.mods && x.mods.slowed)) { r.blocked = Object.assign({}, r.blocked); r.blocked.reaction = r.blocked.reaction || 'slowed (Slow)'; }
    if ((S.effects || []).some(x => x.hold && x.name === 'Hideous Laughter')) { r.blocked = Object.assign({}, r.blocked); r.blocked.standUp = r.blocked.standUp || "laughing (Hideous Laughter): can't stand up"; }
    return r;
  });
  if (window.Monsters && Monsters.autoAfter) { const aa = Monsters.autoAfter; Monsters.autoAfter = (e, ...rest) => (hasHold(e, 'slowed') ? false : aa(e, ...rest)); }     // one attack only
  ON('pcAttackBlock', (o, a, self) => { const e = foeOf(a.length ? a[0] : S.targetId); return e && hasHold(e, 'banished') ? `${e.name} is on another plane (Banishment)` : o.apply(self, a); });
  ON('castSpell', (o, a, self) => {
    const tg = ((a[1] || {}).targets || (S.targetId != null ? [S.targetId] : [])).map(foeOf).find(e => e && hasHold(e, 'banished'));
    const s = (S.spells || []).find(x => x.id === a[0]);
    if (tg && s && SP().targetKind(SP().info(s)) === 'foes' && !((a[1] || {}).repeat)) { logMsg(`🚫 ${($('charName') && $('charName').value) || 'You'} can't cast ${s.name} on ${tg.name}: it is on another plane (Banishment).`); return false; }
    return o.apply(self, a);
  });

  // ================= batch 4: allies' protections, size, Blink, Divine Word =================
  const typeOf = e => String(((window.Monsters && Monsters.def ? Monsters.def(e) : null) || {}).type || (e && e.type) || '');
  const PFEG = /aberration|celestial|elemental|fey|fiend|undead/i;
  function ask(title, note, opts, then) {      // buttons; closing the window another way picks the first
    let done = false; const pick = v => { if (done) return; done = true; if ($('modalOverlay').style.display === 'flex') closeModal(); then(v); };
    openModal(title, `<p class="muted" style="margin-bottom:10px;">${esc(note)}</p>` + opts.map((o, k) => `<button class="modal-choice-btn" data-k="${k}"><strong>${esc(o)}</strong></button>`).join(''));
    document.querySelectorAll('#modalContent button.modal-choice-btn').forEach(b => { b.onclick = () => pick(opts[+b.dataset.k]); });
    const t = setInterval(() => { if (done) return clearInterval(t); if ($('modalOverlay').style.display !== 'flex') { clearInterval(t); pick(opts[0]); } }, 200);
  }
  R['beacon-of-hope'] = { who: 'allies', targets: 6, run(c) {
    const ids = c.targets.length ? c.targets : [P.activeId];
    ids.forEach(id => SP().addEffect(id, { name: 'Beacon of Hope', mods: { advSaves: ['wis'], advDeath: true, maxHeal: true }, source: P.activeId, conc: true, rounds: null }));
    c.lines.push(`🌟 ${ids.map(nameOf).join(', ')}: Advantage on Wisdom saves and Death Saves, and healing spells heal them for the most their dice can give.`);
  } };
  const RTYPES = ['Acid', 'Bludgeoning', 'Cold', 'Fire', 'Lightning', 'Necrotic', 'Piercing', 'Poison', 'Radiant', 'Slashing', 'Thunder'];
  R['resistance'] = { who: 'allies', targets: 1, run(c) {
    const id = c.targets[0] || P.activeId, me = P.activeId;
    ask('✨ Resistance', `${nameOf(id)} reduces damage of which type by 1d4 (once a turn)?`, RTYPES, t => {
      if (!S.concentration || S.concentration.spell !== c.s.name || P.activeId !== me) return;
      SP().addEffect(id, { name: 'Resistance', mods: {}, source: me, conc: true, rounds: null, resistType: t.toLowerCase() });
      logMsg(`🛡️ ${nameOf(id)}: ${t} damage is reduced by 1d4, once a turn (Resistance).`); saveData(); redraw();
    });
    c.lines.push('*(The damage type is asked.)*');
  } };
  R['protection-from-evil-and-good'] = { who: 'allies', targets: 1, run(c) {
    const id = c.targets[0] || P.activeId;
    SP().addEffect(id, { name: 'Protection from Evil and Good', mods: {}, source: P.activeId, conc: true, rounds: null, pfeg: true });
    c.lines.push(`✝️ ${nameOf(id)} is protected from Aberrations, Celestials, Elementals, Fey, Fiends and Undead: they attack it with Disadvantage and can't Charm or Frighten it.`);
  } };
  R['warding-bond'] = { who: 'allies', targets: 1,
    pre(c) { return !c.targets.length || String(c.targets[0]) === String(P.activeId) ? 'it needs another creature (a companion)' : ''; },
    run(c) {
      const id = c.targets[0], me = P.activeId;
      P.members.forEach(m => { const l = SP().effectsOf(m.id), k = l.findIndex(x => x.name === 'Warding Bond' && (String(x.bond) === String(me) || m.id === id)); if (k >= 0) l.splice(k, 1); });     // cast again: the old bond ends
      SP().addEffect(id, { name: 'Warding Bond', mods: { acBonus: 1, saveBonus: 1, resist: ['all'] }, source: me, rounds: 600, bond: me });
      c.lines.push(`💍 ${nameOf(id)} is bonded to ${nameOf(me)} for 1 hour: +1 AC and saves, Resistance to all damage; ${nameOf(me)} takes the same damage it takes. It ends if ${nameOf(me)} drops to 0 HP.`);
    } };
  // Enlarge/Reduce: a companion (willing) or a foe (CON save); which one is asked
  R['enlarge-reduce'] = { who: 'self', run(c) {
    const me = P.activeId, dc = spellDC();
    const foes = S.enemies.filter(e => e.hp > 0 && !hasHold(e, 'banished'));
    const cur = foes.find(e => String(e.id) === String(S.targetId));
    const opts = P.members.filter(m => !memberDead(m)).map(m => ({ k: memberName(m), id: m.id })).concat((cur ? [cur] : []).concat(foes.filter(e => e !== cur)).map(e => ({ k: `${e.name} (foe, CON save)`, foe: e })));
    const live = () => S.concentration && S.concentration.spell === c.s.name && P.activeId === me;
    const which = (who, then) => ask('✨ Enlarge/Reduce', `${who}: which one?`, ['Enlarge', 'Reduce'], v => { if (live()) then(v === 'Enlarge'); });
    const said = (who, big) => `${big ? '⬆️' : '⬇️'} ${who} is ${big ? 'enlarged (one size larger)' : 'reduced (one size smaller)'}: ${big ? 'Advantage' : 'Disadvantage'} on Strength checks and saves, and weapon hits deal ${big ? '1d4 more' : '1d4 less'} damage.`;
    const pickWho = then => (opts.length === 1 ? then(opts[0]) : ask('✨ Enlarge/Reduce: on whom?', 'A companion is willing; a foe makes a Constitution saving throw.', opts.map(o => o.k), k => { if (live()) then(opts.find(o => o.k === k)); }));
    pickWho(o => {
      if (!o.foe) return which(nameOf(o.id), big => {
        SP().addEffect(o.id, { name: 'Enlarge/Reduce', mods: big ? { advSaves: ['str'], advSkills: ['athletics'] } : { disSaves: ['str'], disSkills: ['athletics'] }, source: me, conc: true, rounds: null, size: big ? 1 : -1 });
        logMsg(said(nameOf(o.id), big)); saveData(); redraw();
      });
      const e = o.foe; if (!(e.hp > 0)) return;
      const sv = SP().enemySave(e, 'con', dc, 'effect'); logMsg(sv.line);
      if (sv.ok) { logMsg(`${e.name} resists **Enlarge/Reduce**.`); saveData(); return; }
      which(e.name, big => {
        SP().addEffect(e.id, { name: 'Enlarge/Reduce', mods: big ? { advSaves: ['str'] } : { disSaves: ['str'] }, source: me, conc: true, rounds: null, size: big ? 1 : -1 });
        logMsg(said(e.name, big)); saveData(); redraw();
      });
    });
    c.lines.push('*(The target and Enlarge or Reduce are asked.)*');
  } };
  R['blink'] = { who: 'self', run(c) {
    SP().addEffect(P.activeId, { name: 'Blink', mods: {}, source: P.activeId, rounds: 10, blink: true });
    c.lines.push('👻 For 1 minute, at the end of each of your turns a d6 is rolled: on 4–6 you blink to the Ethereal Plane until the start of your next turn (no foe can attack or target you).');
  } };
  R['divine-word'] = { who: 'foes', targets: 8, run(c) {
    saveEach(c, 'cha', e => {
      if (/celestial|elemental|fey|fiend/i.test(typeOf(e))) { c.lines.push(`🌀 ${e.name} is forced back to its home plane for 24 hours and leaves the fight.`); later(() => removeEnemy(e.id)); return; }
      const hp = e.hp;
      if (hp <= 20) { c.lines.push(`☠️ ${e.name} (${hp} HP) dies.`); later(() => { if (e.hp > 0) logMsg(damageEnemy(e, e.hp)); }); return; }
      const row = hp <= 30 ? [['blinded', 'deafened', 'stunned'], 600, '1 hour'] : hp <= 40 ? [['blinded', 'deafened'], 100, '10 minutes'] : hp <= 50 ? [['deafened'], 10, '1 minute'] : null;
      if (!row) { c.lines.push(`${e.name} has ${hp} Hit Points, over 50: no effect.`); return; }
      const h = holdFoe({ conc: null }, e, { spell: 'Divine Word', conds: row[0], rounds: row[1] });
      if (h) c.lines.push(`📢 ${e.name} (${hp} HP): ${row[0].map(k => k[0].toUpperCase() + k.slice(1)).join(', ')} for ${row[2]}.`);
    }, by => {      // a party member (a Humanoid): by their Hit Points now; the conditions last their time in rounds, and in minutes outside a fight
      const who = whoNow(), hp = parseInt($('charHP').value) || 0;
      if (hp <= 20) {
        const dw = (S.effects || []).find(x => x.deathWard);          // "an effect that would kill it instantaneously": negated
        if (dw) { S.effects = S.effects.filter(x => x !== dw); logMsg(`🕊️ **Death Ward**: Divine Word would kill ${who} (${hp} HP); the effect is negated and the ward ends.`); return; }
        $('charHP').value = 0; S.deathSaves = { successes: 0, failures: 3 };
        logMsg(`☠️ ${who} (${hp} HP) ${verbFor(who, 'dies')} (Divine Word).`); hpChanged(true); return;
      }
      const row = hp <= 30 ? [['blinded', 'deafened', 'stunned'], 600, 60, '1 hour'] : hp <= 40 ? [['blinded', 'deafened'], 100, 10, '10 minutes'] : hp <= 50 ? [['deafened'], 10, 1, '1 minute'] : null;
      if (!row) { logMsg(`${who} ${verbFor(who, 'has')} ${hp} Hit Points, over 50: Divine Word has no effect.`); return; }
      const got = row[0].filter(k => { setCondition(k, true, by, row[1], true); const on = S.conditions[k]; if (!on || typeof on !== 'object' || String(on.source) !== String(by)) return false; on.mins = row[2]; return true; });
      logMsg(got.length ? `📢 ${who} (${hp} HP): ${got.map(cap).join(', ')} for ${row[3]}.` : `${who} ${verbFor(who, 'is')} immune: Divine Word has no effect.`);
    });
    function later(f) { setTimeout(() => { try { f(); renderEnemies(); renderPlay(); saveData(); } catch (x) { console.warn(x); } }, 0); }
  } };

  // ---------- hooks ----------
  const key = () => (S.combat && S.combat.active ? `${S.combat.round}:${S.combat.turn}` : `t${Date.now() >> 10}`);
  const FXo = window.FX, inc0 = FXo && FXo.incoming;
  if (typeof inc0 === 'function') FXo.incoming = function (parts, ctx, ...rest) {
    ctx = ctx || {}; const notes = [];
    parts = (parts || []).map(x => Object.assign({}, x));
    // Resistance: −1d4 from damage of the chosen type, once a turn (before Resistance halves it)
    const rs = (S.effects || []).find(x => x.name === 'Resistance' && x.resistType);
    if (rs && rs.used !== key()) { const pt = parts.find(x => String(x.type || '').toLowerCase() === rs.resistType && x.amount > 0); if (pt) { const r = rollDice('1d4'); pt.amount = Math.max(0, pt.amount - r.total); rs.used = key(); notes.push(`Resistance −${r.total} ${rs.resistType}`); } }
    const out = inc0.call(this, parts, ctx, ...rest);
    if (out && notes.length) out.notes = notes.concat(out.notes || []);
    // Warding Bond: the caster takes the same damage
    const wb = (S.effects || []).find(x => x.name === 'Warding Bond');
    if (out && out.total > 0 && wb && memberById(wb.bond) && String(wb.bond) !== String(P.activeId)) { const n = out.total, by = wb.bond, who = $('charName').value || 'the bonded ally'; setTimeout(() => bondHurt(by, n, who), 0); }
    return out;
  };
  function bondHurt(by, n, who) {
    if (!memberById(by)) return;
    try { asMember(by, () => { damagePlayer(n, `Warding Bond (${who})`); if ((parseInt($('charHP').value) || 0) <= 0) { P.members.forEach(m => { const l = SP().effectsOf(m.id), k = l.findIndex(x => x.name === 'Warding Bond' && String(x.bond) === String(by)); if (k >= 0) { l.splice(k, 1); logMsg(`💍 Warding Bond ends: ${nameOf(by)} dropped to 0 Hit Points.`); } }); } }); }
    finally { saveData(); redraw(); }
  }
  // Enlarge/Reduce: weapon hits of the one changed
  const hp0 = X.hitParts;
  X.hitParts = (foe, crit, wp) => {
    const out = hp0(foe, crit, wp), sz = wp && (S.effects || []).find(x => x.size);
    if (sz) { const r = rollDice('1d4', sz.size > 0 && !!crit); out.push({ amount: sz.size * r.total, type: String(wp.dmgType || '').toLowerCase(), text: `${sz.size > 0 ? '' : '−'}${r.text} (${sz.size > 0 ? 'Enlarged' : 'Reduced'})` }); }
    return out;
  };
  // Enlarge/Reduce on a foe: its attack hits deal 1d4 more or less (not below 1)
  if (FXo && typeof FXo.incoming === 'function') { const inc1 = FXo.incoming; FXo.incoming = function (parts, ctx, ...rest) {
    const e = ctx && ctx.attack && ctx.source, sz = e && (e.effects || []).find(x => x.name === 'Enlarge/Reduce' && x.size);
    let note = null;
    if (sz && (parts || []).length) {
      parts = parts.map(x => Object.assign({}, x)); const r = rollDice('1d4', sz.size > 0 && !!ctx.crit), p0 = parts[0], sum = parts.reduce((t, x) => t + (x.amount || 0), 0);
      const d = sz.size > 0 ? r.total : -Math.min(r.total, Math.max(0, sum - 1));
      p0.amount = Math.max(0, (p0.amount || 0) + d); note = `${e.name} ${sz.size > 0 ? 'Enlarged' : 'Reduced'} ${d >= 0 ? '+' : ''}${d} (${r.text})`;
    }
    const out = inc1.call(this, parts, ctx, ...rest);
    if (out && note) { out.notes = [note].concat(out.notes || []); if (!out.lines) out.lines = []; }
    return out;
  }; }
  // Protection from Evil and Good: those creature types attack with Disadvantage and can't Charm or Frighten
  if (FXo && FXo.defenseReasons) { const dr0 = FXo.defenseReasons; FXo.defenseReasons = e => { const o = dr0(e); if (e && PFEG.test(typeOf(e)) && (S.effects || []).some(x => x.pfeg)) o.dis = (o.dis || []).concat('Protection from Evil and Good'); return o; }; }
  ON('setCondition', (o, a, self) => {
    const [name, on, src] = a;
    const foe = on && ['charmed', 'frightened', 'possessed'].includes(name) && src != null ? S.enemies.find(e => String(e.id) === String(src)) : null;
    if (foe && PFEG.test(typeOf(foe)) && (S.effects || []).some(x => x.pfeg)) { logMsg(`✝️ ${$('charName').value || 'You'} can't be ${name[0].toUpperCase() + name.slice(1)} by ${foe.name} (Protection from Evil and Good).`); return; }
    return o.apply(self, a);
  });
  // Blink: a d6 at the end of the caster's turns; on 4–6, gone until the start of the next one
  ON('enemyRestrictions', (o, a, self) => {
    const r = o.apply(self, a), gone = P.members.filter(m => SP().effectsOf(m.id).some(x => x.ethereal)).map(m => m.id);
    if (gone.length) { r.cantAttack = (r.cantAttack || []).concat(gone); r.cantAttackWhy = Object.assign({}, r.cantAttackWhy); gone.forEach(id => { r.cantAttackWhy[id] = 'on the Ethereal Plane (Blink)'; }); }
    return r;
  });
  ON('nextTurn', (o, a, self) => {
    try {
      const cur = S.combat.active && S.combat.order[S.combat.turn];
      const bl = cur && isMemberId(cur.id) ? SP().effectsOf(cur.id).find(x => x.blink) : null;
      if (bl) { const r = die(6); bl.ethereal = r >= 4; logMsg(`👻 Blink: d6(${r})${bl.ethereal ? `: ${nameOf(cur.id)} vanishes to the Ethereal Plane until the start of their next turn.` : ': nothing happens.'}`); }
    } catch (x) { console.warn(x); }
    const res = o.apply(self, a);
    try { const nw = S.combat.active && S.combat.order[S.combat.turn]; const bl = nw && isMemberId(nw.id) ? SP().effectsOf(nw.id).find(x => x.ethereal) : null; if (bl) { bl.ethereal = false; logMsg(`👻 ${nameOf(nw.id)} blinks back from the Ethereal Plane.`); } } catch (x) { console.warn(x); }
    return res;
  });
  ON('endCombat', (o, a, self) => { P.members.forEach(m => SP().effectsOf(m.id).forEach(x => { if (x.ethereal) x.ethereal = false; })); return o.apply(self, a); });

  // ================= batch 5: Confusion, Eyebite =================
  const turnKey = () => `${S.combat.round}:${S.combat.turn}`;
  const curFoe = () => { const o = S.combat && S.combat.active && S.combat.order[S.combat.turn]; return o && !isMemberId(o.id) ? foeOf(o.id) : null; };
  R['confusion'] = { who: 'foes', targets: 8, run(c) {
    saveEach(c, 'wis', e => { const h = holdFoe(c, e, { spell: 'Confusion', save: 'wis', repeat: true, confused: true });
      if (h) c.lines.push(`😵 ${e.name} is **confused**: no Bonus Actions or Reactions, and a d10 at the start of each of its turns decides what it does. A new WIS save at the end of each of its turns.`); });
  } };
  // the d10 at the start of a confused foe's turn: e.confusion = { key, roll, target, done }
  function confusionRoll(e) {
    const r = die(10), key = turnKey(), out = { key, roll: r, target: null, done: false };
    let line = `😵 ${e.name} is confused: d10(${r}): `;
    if (r === 1) line += `no action; it uses all its movement to wander ${['north', 'east', 'south', 'west'][die(4) - 1]}.`;
    else if (r <= 6) line += "it doesn't move or take actions this turn.";
    else if (r <= 8) {
      const a = (e.attacks || []).find(x => x.kind !== 'ranged') || (e.attacks || [])[0], reach = (a && parseInt(a.reach)) || 5;
      const near = P.members.filter(m => memberUp(m) && (window.Range ? Range.dist(e, m.id) : parseInt(e.dist) || 0) <= reach);
      out.target = near.length ? near[Math.floor(Math.random() * near.length)].id : null;
      line += out.target ? `it doesn't move and makes one melee attack against a random creature within reach: **${nameOf(out.target)}**.` : "it doesn't move; no creature is within its reach, so it takes no action.";
    } else line += 'it acts normally this turn.';
    e.confusion = out; logMsg(line);
  }
  ON('announceTurn', (o, a, self) => {
    const res = o.apply(self, a);
    try { const e = curFoe(); if (e && hasHold(e, 'confused')) confusionRoll(e); } catch (x) { console.warn(x); }
    return res;
  });
  ON('enemyRestrictions', (o, a, self) => {
    const r = o.apply(self, a), e = a[0];
    if (!hasHold(e, 'confused')) return r;
    const b = r.blocked = Object.assign({}, r.blocked);
    b.bonus = b.bonus || 'confused (Confusion)'; b.reaction = b.reaction || 'confused (Confusion)';
    const cf = e.confusion, mine = cf && cf.key === turnKey() && curFoe() === e;
    if (!mine || cf.roll >= 9) return r;
    const why = `confused (Confusion d10 = ${cf.roll})`;
    if (cf.roll >= 2) b.move = b.move || why;
    if (cf.roll <= 6 || !cf.target || cf.done) { b.action = b.action || why; b.attack = b.attack || why; }
    else { const off = P.members.map(m => m.id).filter(id => String(id) !== String(cf.target)); r.cantAttack = (r.cantAttack || []).concat(off); r.cantAttackWhy = Object.assign({}, r.cantAttackWhy); off.forEach(id => { r.cantAttackWhy[id] = r.cantAttackWhy[id] || `${why}: its one attack goes at ${nameOf(cf.target)}`; }); }
    return r;
  });
  ON('enemyAttack', (o, a, self) => {
    const e = S.enemies.find(x => x.id === a[0]), cf = e && e.confusion;
    if (!cf || !hasHold(e, 'confused') || cf.key !== turnKey() || curFoe() !== e || cf.roll < 7 || cf.roll > 8 || cf.done || !cf.target) return o.apply(self, a);
    const sel = $(`etgt-${e.id}`), tid = a[2] || (sel && sel.value) || P.activeId;
    if (String(tid) !== String(cf.target)) { logMsg(`🚫 ${e.name} is confused: its one attack goes at ${nameOf(cf.target)}.`); return; }
    const res = o.call(self, a[0], a[1], cf.target); cf.done = true; return res;
  });

  // Eyebite: one creature a cast (a Magic action for the next ones), WIS save, then Asleep, Panicked or Sickened
  const EYE = [{ k: 'Asleep', cond: 'unconscious', text: 'falls **Unconscious** (it wakes when it takes damage or is shaken awake)' }, { k: 'Panicked', cond: 'frightened', text: 'is **Frightened** of you: on each of its turns it must Dash away from you by the safest route' }, { k: 'Sickened', cond: 'poisoned', text: 'is **Poisoned**' }];
  function eyebite(e, me) {
    const c = S.concentration; if (!c || c.spell !== 'Eyebite' || P.activeId !== me) return;
    c.eyeSaved = c.eyeSaved || [];
    const sv = SP().enemySave(e, 'wis', c.dc || spellDC(), 'effect'); logMsg(sv.line);      // from a scroll or an item: its save DC
    if (sv.ok) { c.eyeSaved.push(String(e.id)); logMsg(`${e.name} resists Eyebite: it can't be targeted again by this casting.`); saveData(); return; }
    ask('👁️ Eyebite', `${e.name} failed the save. Which effect?`, EYE.map(x => x.k), k => {
      const x = EYE.find(y => y.k === k), c2 = S.concentration;
      if (!c2 || c2 !== c || P.activeId !== me || !(e.hp > 0)) return;
      const h = holdFoe({ conc: c2 }, e, { spell: 'Eyebite', conds: [x.cond], wake: x.cond === 'unconscious' });
      logMsg(h ? `👁️ ${e.name} ${x.text} until the spell ends.` : `${e.name} is immune: Eyebite has no effect.`); saveData(); redraw();
    });
  }
  // ... on a party member (picked on their card when it is cast, or with the later Magic action): the same choice
  const PC_EYE = { Asleep: ['falls', '**Unconscious** until the spell ends (damage or a shake wakes them).'], Panicked: ['is', '**Frightened** of the caster until the spell ends: on each turn, Dash away by the safest route.'], Sickened: ['is', '**Poisoned** until the spell ends.'] };
  function eyebitePc(by, id) {
    const c = S.concentration; if (!c || c.spell !== 'Eyebite') return;
    ask('👁️ Eyebite', `${memberName(memberById(id))} failed the save. Which effect?`, EYE.map(x => x.k), k => {
      const x = EYE.find(y => y.k === k); if (S.concentration !== c || P.activeId !== by) return;
      asMember(id, () => {
        const who = whoNow(), was = S.conditions[x.cond];
        if (isOn(was)) { logMsg(`${who} ${verbFor(who, 'is')} already ${cap(x.cond)}.`); return; }
        setCondition(x.cond, true, by); const on = S.conditions[x.cond];
        if (!on || typeof on !== 'object' || String(on.source) !== String(by)) return;      // immune (logged)
        if (x.cond === 'unconscious') on.mon = { src: by, srcName: nameOf(by), by: 'Eyebite', grp: `${by}|Eyebite`, wake: 1 };
        (c.conds || (c.conds = [])).push({ memberId: String(id), cond: x.cond });
        logMsg(`👁️ ${who} ${verbFor(who, PC_EYE[k][0])} ${PC_EYE[k][1]}`);
      });
      saveData(); redraw();
    });
  }
  R['eyebite'] = { who: 'foes', targets: 1, run(c) {
    const me = P.activeId, pc = isMemberId(c.targets[0]) ? String(c.targets[0]) : null;
    if (pc) { c.lines.push(`👁️ Your eyes become an inky void. ${nameOf(pc)} must make a Wisdom save *(the effect is asked on a failure)*. On your later turns a Magic action targets another creature.`); pcTarget(c, pc, 'wis', () => setTimeout(() => eyebitePc(me, pc), 0), () => eyeResisted(me, pc)); return; }
    const e = foeOf(c.targets[0]); if (!e) { c.lines.push('Pick a target first.'); return; }
    if (hasHold(e, 'banished')) { c.lines.push(`${e.name} is on another plane (Banishment): out of reach.`); return; }
    c.lines.push(`👁️ Your eyes become an inky void. ${e.name} must make a Wisdom save *(the effect is asked on a failure)*. On your later turns a Magic action targets another creature.`);
    setTimeout(() => eyebite(e, me), 0);       // after Concentration has started
  } };
  // a party member who made the save: the casting can't target them again (as a foe: c.eyeSaved)
  function eyeResisted(by, id) {
    const c = concOf(by); if (!c || c.spell !== 'Eyebite') return;
    (c.eyeSaved || (c.eyeSaved = [])).push(String(id)); logMsg(`${nameOf(id)} resists Eyebite: they can't be targeted again by this casting.`);
  }
  // the later Magic action at a party member: the save on their sheet, then the effect asked (as when it is cast)
  function eyebiteMember(id, me) {
    const c = S.concentration; if (!c || c.spell !== 'Eyebite' || P.activeId !== me) return;
    logMsg(`👁️ ${nameOf(me)} turns the inky void on ${nameOf(id)}: a Wisdom save against Eyebite.`);
    const dc = c.dc || spellDC();
    asMember(String(id), () => {
      if (pcSaveLog('wis', dc, 'Eyebite', { spell: true }).ok) eyeResisted(me, id); else setTimeout(() => eyebitePc(me, String(id)), 0);
      saveData();
    });
    redraw();
  }
  const eyeOn = (c, id) => (c.conds || []).some(k => String(k.memberId) === String(id) && (o => isOn(o) && typeof o === 'object' && String(o.source) === String(P.activeId))(condsOf(id)[k.cond]));      // still under it (woken: can be targeted again)
  const ex0 = X.extras;
  X.extras = t => {
    const out = ex0(t), c = S.concentration;
    if (c && c.spell === 'Eyebite' && t && t.hp > 0 && !(c.eyeSaved || []).includes(String(t.id)) && !holdsOf(t).some(h => h.spell === 'Eyebite') && !hasHold(t, 'banished'))
      out.push({ id: 'fx:Eyebite', name: 'Eyebite', cost: 'action', own: true, icon: '👁️', text: `A Magic action: ${t.name} makes a Wisdom save against your Eyebite.`, run: () => { eyebite(t, P.activeId); return true; } });
    // ... or at another party member (the creature of your choice need not be a foe)
    if (c && c.spell === 'Eyebite') P.members.forEach(m => {
      const id = String(m.id); if (id === String(P.activeId) || (typeof memberDead === 'function' && memberDead(m)) || (c.eyeSaved || []).includes(id) || eyeOn(c, id)) return;
      out.push({ id: `fx:Eyebite:${id}`, name: `Eyebite: ${memberName(m)}`, cost: 'action', own: true, icon: '👁️', text: `A Magic action: ${memberName(m)} makes a Wisdom save against your Eyebite.`, run: () => { eyebiteMember(id, P.activeId); return true; } });
    });
    return out;
  };
  // Compulsion: the caster's Bonus Action names a direction; each creature it Charms must move that way on its next turn, then
  // repeats the save (x.moved / hold.moved: Spells.endTurnSave for a foe, pcEndTurn for a party member). The move is yours to make.
  function compel() {
    const me = P.activeId, c = S.concentration; if (!c || c.spell !== 'Compulsion') return false;
    const foes = S.enemies.filter(e => e.hp > 0 && e.spellSave && e.spellSave.spell === 'Compulsion' && String(e.spellSave.by) === String(me) && e.conditions && e.conditions[e.spellSave.cond]);
    const pcs = P.members.filter(m => SP().effectsOf(m.id).some(x => x.hold && x.name === 'Compulsion' && String(x.source) === String(me)));
    if (!foes.length && !pcs.length) { logMsg('🌀 Compulsion: no creature is Charmed by it.'); return false; }
    foes.forEach(e => { e.spellSave.moved = true; });
    pcs.forEach(m => SP().effectsOf(m.id).forEach(x => { if (x.hold && x.name === 'Compulsion' && String(x.source) === String(me)) x.hold.moved = true; }));
    logMsg(`🌀 **${nameOf(me)}** ${verbFor(nameOf(me), 'names')} a direction for **Compulsion**: ${foes.map(e => e.name).concat(pcs.map(m => memberName(m))).join(', ')} must use as much of their movement as possible to move that way on their next turn, by the safest route *(move them on the map)*. After moving, each repeats the Wisdom save.`);
    saveData(); redraw(); return true;
  }
  const ex1 = X.extras;
  X.extras = t => {
    const out = ex1(t), c = S.concentration;
    if (c && c.spell === 'Compulsion') out.push({ id: 'fx:Compulsion', name: 'Compulsion: direction', cost: 'bonus', own: true, icon: '🌀', text: 'A Bonus Action: name a horizontal direction. Each creature Charmed by your Compulsion must move that way on its next turn, then repeats the Wisdom save.', run: compel });
    return out;
  };
  // Asleep: damage wakes it
  ON('damageEnemy', (o, a, self) => {
    const e = a[0], res = o.apply(self, a);
    try { if (a[1] > 0 && e && e.hp > 0) holdsOf(e).filter(h => h.wake).forEach(h => release(e, h, `👁️ The damage wakes ${e.name} (${h.spell}).`)); } catch (x) { console.warn(x); }
    return res;
  });

  // ================= batch 6: walls, Dragon's Breath, Delayed Blast Fireball =================
  // The creatures picked are the ones in the wall's area when it appears: a DEX save against the damage (half on a success).
  // Those of them that stay in it (Wall of Fire: inside or within 10 feet of the burning side) take its damage at the end of
  // each of their turns until they leave (the ✕ on its chip) or the spell ends.
  function burn(e, h) {
    const b = h.burn;
    if (b.once) { if (h.hitKey === key()) return; h.hitKey = key(); }          // Conjure Animals: one save a turn
    const r = rollDice(b.dice); let amt = r.total, line = '';
    if (b.save) { const sv = SP().enemySave(e, b.save, h.dc, 'damage'); line = sv.line + '\n'; if (sv.ok) amt = b.none ? 0 : Math.floor(amt / 2); }
    if (!amt) { logMsg(`${line}${b.icon || '🔥'} ${e.name} ends its turn in the **${h.spell}** and takes no damage.`); return; }
    logMsg(`${line}${b.icon || '🔥'} ${e.name} ends its turn in the **${h.spell}**: ${r.text} = ${r.total} ${b.type}${amt !== r.total ? ` (half: ${amt})` : ''}. ${damageEnemyTyped(e, amt, b.type.toLowerCase(), { spell: true, magical: true })}`);
  }
  function wallHit(c, o) {
    // the casting's damage roll: Empowered Spell and features that add to a spell's damage count (js/spellcast.js)
    const d = SP().rollDamage(Object.assign({}, c.i, { damage: [{ dice: o.dice, type: o.type }], upcast: undefined }), c.slot, c.s, false), dc = spellDC();
    c.lines.push(`Damage roll: ${d.text} = **${d.total}** (half on a success)`);
    if (!c.targets.length) c.lines.push('Pick the creatures in its area to roll their saves.');
    c.targets.map(foeOf).filter(Boolean).forEach(e => {
      if (hasHold(e, 'banished')) { c.lines.push(`${e.name} is on another plane (Banishment): out of reach.`); return; }
      const sv = SP().enemySave(e, 'dex', dc, 'damage'); c.lines.push(sv.line);
      c.lines.push(`↳ ${damageEnemyTyped(e, sv.ok ? Math.floor(d.total / 2) : d.total, d.byType, { spell: true, magical: true })}`);
      if (o.burn && e.hp > 0 && holdFoe(c, e, { spell: o.spell, fx: true, mods: { zone: true }, burn: o.burn })) c.lines.push(`${o.burn.icon || '🔥'} ${e.name} is in the ${o.spell}: ${o.burn.text}`);
    });
  }
  const up = (c, base) => Math.max(0, (c.slot || base) - base);
  R['wall-of-fire'] = { who: 'foes', targets: 8, run(c) {
    const n = 5 + up(c, 4);
    wallHit(c, { spell: 'Wall of Fire', dice: `${n}d8`, type: 'Fire', burn: { dice: `${n}d8`, type: 'Fire', text: `${n}d8 Fire at the end of each of its turns inside the wall or within 10 feet of its burning side.` } });
    c.lines.push('*(The other side of the wall deals no damage. The wall is opaque.)*');
  } };
  R['blade-barrier'] = { who: 'foes', targets: 8, run(c) {
    wallHit(c, { spell: 'Blade Barrier', dice: '6d10', type: 'Force', burn: { dice: '6d10', type: 'Force', save: 'dex', icon: '⚔️', text: 'a DEX save against 6d10 Force at the end of each of its turns in the wall.' } });
    c.lines.push('*(The wall gives Three-Quarters Cover and its space is Difficult Terrain.)*');
  } };
  R['wall-of-thorns'] = { who: 'foes', targets: 8, run(c) {
    const n = 7 + up(c, 6);
    wallHit(c, { spell: 'Wall of Thorns', dice: `${n}d8`, type: 'Piercing', burn: { dice: `${n}d8`, type: 'Slashing', save: 'dex', icon: '🌿', text: `a DEX save against ${n}d8 Slashing at the end of each of its turns in the wall.` } });
    c.lines.push('*(The wall blocks line of sight; each foot through it costs 4 feet of movement.)*');
  } };
  R['wall-of-ice'] = { who: 'foes', targets: 8, run(c) {
    const k = up(c, 6);
    wallHit(c, { spell: 'Wall of Ice', dice: `${10 + 2 * k}d6`, type: 'Cold' });
    c.lines.push(`*(The creatures picked are those whose space the wall cuts through, pushed to a side. Each 10-foot section: AC 12, 30 HP, Vulnerable to Fire; a broken section leaves frigid air: a CON save against ${5 + k}d6 Cold, half on a success, the first time a creature moves through it on a turn.)*`);
  } };
  // no damage when it appears: the text only (the SRD data's damage and save are the layers')
  R['prismatic-wall'] = { who: 'self', run(c) {
    c.lines.push('🌈 A wall (or globe) of seven layers appears. A creature that moves within 20 feet of it or starts its turn there makes a CON save or is Blinded for 1 minute; one passing through takes each layer in turn (DEX saves: 12d6 Fire, Acid, Lightning, Poison, Cold; Restrained then Petrified; Blinded then sent to another plane). Resolve those with the save buttons.');
  } };
  R['wall-of-stone'] = { who: 'self', run(c) {
    c.lines.push('🧱 A wall of stone appears (ten 10-foot panels, 6 inches thick; each panel AC 15, 30 HP per inch). A creature it would enclose makes a DEX save to move clear with its Reaction. Paint it on the map (🧱 Paint terrain) to block movement and sight.');
  } };
  // the chip's ✕: it left the wall
  const lv0 = X.leave;
  X.leave = id => {
    const e = S.enemies.find(x => String(x.id) === String(id));
    const zs = e ? holdsOf(e).filter(h => h.burn || h.inArea) : [];
    zs.forEach(h => release(e, h, `${e.name} is out of the **${h.spell}**.`));
    const sg = e ? (e.effects || []).filter(x => x.name === 'Spirit Guardians' && x.mods && x.mods.zone) : [];      // out of a hero's Spirit Guardians: its Speed back
    if (sg.length) { e.effects = e.effects.filter(x => !sg.includes(x)); logMsg(`${e.name} is out of the **Spirit Guardians**: its Speed is back.`); }
    if (!e || !(zs.length || sg.length) || (e.effects || []).some(x => x.mods && x.mods.silenced)) return lv0(id);
    saveData(); redraw();
  };
  // Dragon's Breath: the touched creature exhales a 15-foot Cone with a Magic action (a bar button)
  const BREATH = ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison'];
  R['dragons-breath'] = { who: 'allies', targets: 1, run(c) {
    const id = c.targets[0] || P.activeId, me = P.activeId, n = 3 + up(c, 2);
    ask("✨ Dragon's Breath", `${nameOf(id)} breathes which damage type?`, BREATH, t => {
      if (!S.concentration || S.concentration.spell !== c.s.name || P.activeId !== me) return;
      SP().addEffect(id, { name: "Dragon's Breath", mods: {}, source: me, conc: true, rounds: null, breath: { type: t, dice: `${n}d6`, dc: spellDC() } });
      logMsg(`🐉 ${nameOf(id)} can exhale a 15-foot Cone of ${t} with a Magic action (${n}d6, DEX save DC ${spellDC()} for half) until the spell ends.`); saveData(); redraw();
    });
    c.lines.push('*(The damage type is asked.)*');
  } };
  function exhale(br) {
    const near = S.enemies.filter(e => e.hp > 0 && !hasHold(e, 'banished'));
    const close = e => (window.Range ? Range.dist(e) : parseInt(e.dist) || 0) <= 15;
    openModal(`🐉 Dragon's Breath: who is in the Cone?`, `<p class="muted">A 15-foot Cone. Foes within 15 feet are ticked.</p>` + near.map(e => `<label style="display:block;margin:4px 0"><input type="checkbox" class="breath-pick" value="${e.id}" ${close(e) ? 'checked' : ''}> ${esc(e.name)}</label>`).join('') + `<button class="primary" id="breathGo" style="width:100%;margin-top:8px">Exhale</button>`);
    $('breathGo').onclick = () => {
      const ids = [...document.querySelectorAll('#modalContent .breath-pick')].filter(x => x.checked).map(x => x.value); closeModal();
      const d = rollDice(br.dice), lines = [`🐉 **${$('charName').value || 'You'} ${verbFor($('charName').value, 'exhales')} ${br.type}** (Dragon's Breath): ${d.text} = **${d.total}**`];
      ids.map(foeOf).filter(Boolean).forEach(e => { const sv = SP().enemySave(e, 'dex', br.dc, 'damage'); lines.push(sv.line, `↳ ${damageEnemyTyped(e, sv.ok ? Math.floor(d.total / 2) : d.total, br.type.toLowerCase(), { spell: true, magical: true })}`); });
      if (!ids.length) lines.push('No one in the Cone.');
      logMsg(lines.join('\n')); saveData(); redraw();
    };
  }
  // Delayed Blast Fireball: 12d6, +1d6 at the end of each of your turns; it explodes when the spell ends
  R['delayed-blast-fireball'] = { who: 'foes', targets: 8, run(c) {
    const n = 12 + up(c, 7);
    if (c.conc) c.conc.bead = { n, targets: c.targets.slice(), dc: spellDC() };
    c.lines.push(`🟡 A glowing bead hangs at the point you chose: ${n}d6 Fire, 1d6 more at the end of each of your turns. It explodes (20-foot-radius Sphere, DEX save for half) when the spell ends: drop Concentration to set it off.`);
  } };
  const ex6 = X.extras;
  X.extras = t => {
    const out = ex6(t), br = (S.effects || []).find(x => x.breath);
    if (br) out.push({ id: "fx:Dragon's Breath", name: "Dragon's Breath", cost: 'action', own: true, icon: '🐉', text: `A Magic action: a 15-foot Cone, ${br.breath.dice} ${br.breath.type}, DEX save DC ${br.breath.dc} for half.`, run: () => { exhale(br.breath); return true; } });
    return out;
  };
  ON('nextTurn', (o, a, self) => {
    try {
      const cur = S.combat.active && S.combat.order[S.combat.turn], cn = cur && isMemberId(cur.id) ? concOf(cur.id) : null;
      if (cn && cn.bead) { cn.bead.n++; logMsg(`🟡 The Delayed Blast Fireball's bead grows: ${cn.bead.n}d6.`); }
    } catch (x) { console.warn(x); }
    return o.apply(self, a);
  });
  const ce6 = X.concEnded;
  X.concEnded = (spell, conc) => {
    const r = ce6(spell, conc);
    try {
      const b = conc && conc.bead; if (!b) return r;
      const s = (S.spells || []).find(x => x.name === spell), i = s ? SP().info(s) : { name: spell, level: 7 };
      const d = SP().rollDamage(Object.assign({}, i, { damage: [{ dice: `${b.n}d6`, type: 'Fire' }], upcast: undefined }), conc.slot, s, false), lines = [`💥 **The Delayed Blast Fireball explodes**: ${d.text} = **${d.total}** (20-foot-radius Sphere, DEX save DC ${b.dc} for half)`];
      b.targets.map(foeOf).filter(Boolean).forEach(e => { const sv = SP().enemySave(e, 'dex', b.dc, 'damage'); lines.push(sv.line, `↳ ${damageEnemyTyped(e, sv.ok ? Math.floor(d.total / 2) : d.total, d.byType, { spell: true, magical: true })}`); });
      logMsg(lines.join('\n')); redraw();
    } catch (x) { console.warn(x); }
    return r;
  };

  // ================= batch 7: damage that comes later or again =================
  // Faithful Hound     no damage when cast: at the start of each of your turns it bites the foe it guards (DEX save or 4d8 Force);
  //                    a Magic action moves it to your target.
  // Conjure Animals    no damage when cast: the foes picked are within 10 feet of the pack; each makes a DEX save or takes 3d10
  //                    Slashing (+1d10 a slot level above 3) at the end of each of its turns there, and when the pack moves next to
  //                    it (a bar button), once a turn.
  // Phantasmal Force   INT save; no damage when cast: 2d8 Psychic to the target at the start of each of your later turns.
  // Searing Smite      the hit's 1d6 Fire; at the start of each of the target's turns 1d6 Fire, then a CON save that ends it.
  // Heat Metal         a Bonus Action on your later turns deals the damage again (a bar button).
  // Tsunami            the wall moves at the start of each of your turns: a STR save or 5d10 Bludgeoning, 1d10 less each round.
  // Storm of Vengeance the storm's later turns: acid rain, six lightning bolts, hail, then freezing rain.
  // A foe in a lasting area leaves it with the ✕ on its chip. Not covered: party members under the storm or in the wave,
  // the pack's Advantage on Strength saves, the hound's 300-foot leash, and creatures that come into an area later (pick them
  // and use the pack's button; the storm and the wave keep the foes picked when cast).
  const mine = h => String(h.by) === String(P.activeId);
  const foesWith = test => S.enemies.filter(e => e.hp > 0).map(e => [e, holdsOf(e).find(h => mine(h) && test(h))]).filter(x => x[1]);
  const inArea = (c, e, spell, extra) => holdFoe(c, e, Object.assign({ spell, fx: true, mods: { zone: true }, inArea: true }, extra || {}));
  const hurtFoe = (e, amt, type) => damageEnemyTyped(e, amt, type.toLowerCase(), { spell: true, magical: true });
  R['faithful-hound'] = { who: 'foes', targets: 1, run(c) {
    const e = foeOf(c.targets[0]);
    SP().addEffect(P.activeId, { name: 'Faithful Hound', mods: {}, source: P.activeId, rounds: 4800, hound: { target: e ? e.id : null, dc: spellDC() } });
    c.lines.push(`🐕 A phantom watchdog only you can see appears${e ? ` next to ${e.name}` : ''}. At the start of each of your turns it bites one enemy within 5 feet of it (DEX save or 4d8 Force); a Magic action moves it up to 30 feet.`);
  } };
  function houndBite() {
    const h = (S.effects || []).find(x => x.hound); if (!h) return;
    const e = foeOf(h.hound.target);
    if (!e || hasHold(e, 'banished')) { if (S.enemies.some(x => x.hp > 0)) logMsg('🐕 The Faithful Hound has no enemy within 5 feet (its button moves it next to your target).'); return; }
    const sv = SP().enemySave(e, 'dex', h.hound.dc, 'damage'), r = rollDice('4d8');
    logMsg(`${sv.line}\n🐕 **Faithful Hound** bites ${e.name}: ${sv.ok ? 'no damage.' : `${r.text} = **${r.total}** Force. ${hurtFoe(e, r.total, 'Force')}`}`);
  }
  R['conjure-animals'] = { who: 'foes', targets: 8, run(c) {
    const n = 3 + up(c, 3), pack = { dice: `${n}d10`, type: 'Slashing', save: 'dex', none: true, once: true, icon: '🐺', text: `a DEX save or ${n}d10 Slashing at the end of each of its turns within 10 feet of the pack, and when the pack moves next to it (once a turn).` };
    if (c.conc) c.conc.pack = pack;
    c.lines.push(`🐺 A Large pack of spectral animals appears. When you move on your turn it can move up to 30 feet (the 🐺 button: the creature it moves next to makes the save); a creature within 10 feet of it makes a DEX save or takes ${n}d10 Slashing when it ends its turn there, once a turn. While within 5 feet of it you have Advantage on Strength saves.`);
    c.targets.map(foeOf).filter(Boolean).forEach(e => { if (!hasHold(e, 'banished') && holdFoe(c, e, { spell: 'Conjure Animals', fx: true, mods: { zone: true }, burn: pack })) c.lines.push(`🐺 ${e.name} is within 10 feet of the pack.`); });
  } };
  function packMoves(e) {
    const cn = S.concentration, pack = cn && cn.spell === 'Conjure Animals' && cn.pack; if (!pack || !(e.hp > 0)) return;
    let h = holdsOf(e).find(x => x.spell === 'Conjure Animals' && mine(x));
    if (!h) h = holdFoe({ conc: cn }, e, { spell: 'Conjure Animals', fx: true, mods: { zone: true }, burn: pack });
    if (!h) return;
    if (h.hitKey === key()) { logMsg(`🐺 ${e.name} already made its save against the pack this turn.`); return; }
    logMsg(`🐺 The pack moves within 10 feet of ${e.name}.`); burn(e, h);
  }
  // Spirit Guardians (a hero's, SRD 5.2.1): a foe that ends its turn within 15 feet of the caster makes the WIS save, 3d8 Radiant
  // (Necrotic for an evil caster) +1d8 per slot level above 3, half on a success; a creature makes it once a turn (the cast and a
  // repeat on the card count too). The caster's Concentration keeps the DC, dice and type (sg). Off the map: the foe's distance.
  // Conjure Woodland Beings works the same way (SRD 5.2.1): a 10-foot Emanation, 5d8 Force +1d8 per slot level above 4, no half Speed;
  // "you can force" it on a creature, so the caster's companions are spared (js/areas.js CHOOSE). EM: each spell's numbers.
  const SG = /^(spirit guardians|conjure woodland beings)$/i;
  const EM = name => (/woodland/i.test(name || '') ? { r: 10, n: 5, lvl: 4, slow: false, icon: '🌿', type: () => 'Force' } : { r: 15, n: 3, lvl: 3, slow: true, icon: '👼', type: () => (/\bevil\b/i.test(($('charAlignment') || {}).value || '') ? 'Necrotic' : 'Radiant') });
  const sgOf = (id, cn) => cn.sg || (cn.sg = asMember(String(id), () => { const k = EM(cn.spell); return { dc: spellDC(), dice: `${k.n + Math.max(0, (parseInt(cn.slot) || k.lvl) - k.lvl)}d8`, type: k.type() }; }));
  const sgOnce = (cn, eid) => { const t = cn.sgTurn || (cn.sgTurn = {}); if (t[eid] === key()) return false; t[eid] = key(); return true; };
  // Speed halved in the Emanation (foes only: the caster's companions are spared): an effect on the foe, set when it is in it at the
  // cast, when it gets in (sgMoves) or at the end of a turn there, and taken off when it gets out, ends a turn outside, with the
  // Concentration, or by its chip's ✕. In or out on its own turn (sgMoves: gap = its distance before and after the move), the turn's
  // movement is rescaled once the move is done (X.halfMoved), so each foot in the Emanation costs 2 and each foot outside 1.
  const sgSlow = (e, by, on, gap) => {
    const has = (e.effects || []).some(x => x.name === 'Spirit Guardians' && String(x.source) === String(by));
    if (on && !has) SP().addEffect(e.id, { name: 'Spirit Guardians', mods: { speedMult: 0.5, zone: true }, source: by, conc: true, rounds: null });
    if (!on && has) e.effects = e.effects.filter(x => !(x.name === 'Spirit Guardians' && String(x.source) === String(by)));
    if (on !== has && gap && S.combat.active && window.Battle && Battle.currentId && String(Battle.currentId()) === String(e.id))
      X.halfMoved(on, gap, 15, () => (e._mv && e._mv.key === key() ? e._mv : null), 'moved');
  };
  // Half Speed in an area (Spirit Guardians) on the mover's own turn: its movement so far (use()[field], in feet of its Speed now) is
  // rescaled once the move that crossed the edge is done, so each foot in the area costs 2 and each foot outside 1. gap: its distance
  // from the caster before and after that move (feet across the edge by distance, not by path). Going in: what it had walked counts
  // half (in the halved Speed), plus the feet past the edge; coming out: twice, less the feet walked past the edge.
  // shortcut: a move is checked against the Speed it had when it started, so one move can't go past the edge at the other Speed; upgrade if the map's paths cost the area's feet
  X.halfMoved = (into, gap, r, use, field) => {
    const k = key();
    setTimeout(() => {
      const t = key() === k && use(); if (!t) return;
      const [a, b] = gap, n = t[field] || 0;
      t[field] = into ? Math.ceil((n + Math.max(0, Math.min(r - b, a - b))) / 10) * 5 : Math.max(0, 2 * n - Math.max(0, Math.min(b - r, b - a)));
      if (window.Battle && Battle.render) Battle.render();
    }, 0);
  };
  function sgHit(e, m, cn, how) {
    const g = sgOf(m.id, cn), r = rollDice(g.dice), sv = SP().enemySave(e, 'wis', g.dc, 'damage', true, m.id), amt = sv.ok ? Math.floor(r.total / 2) : r.total;
    logMsg(`${sv.line}\n${EM(cn.spell).icon} ${e.name} ${how} ${nameOf(m.id)}'s **${cn.spell}**: ${r.text} = ${r.total} ${g.type}${amt !== r.total ? ` (half: ${amt})` : ''}. ${damageEnemyTyped(e, amt, g.type.toLowerCase(), { spell: true, magical: true })}`);
  }
  function guardians(e) {
    P.members.forEach(m => {
      const cn = concOf(m.id); if (!cn || !SG.test(cn.spell || '') || !(e.hp > 0) || hasHold(e, 'banished') || !window.Range) return;
      const k = EM(cn.spell), inside = Range.dist(e, m.id) <= k.r; if (k.slow) sgSlow(e, m.id, inside);
      if (inside && sgOnce(cn, e.id)) sgHit(e, m, cn, 'ends its turn in');
    });
  }
  // A foe enters the Emanation, or the Emanation moves onto it (the caster walks up): its save now, once a turn (SRD 5.2.1); half Speed
  // on going in, off coming out. cn.sgD: each foe's distance at the last look. Run after each move on the map (js/map.js save) and
  // after each save of the game (moves off the map). shortcut: positions, not paths: a foe that walks through and out in one move is
  // not caught, and off the map the save comes after the rest of that click; upgrade if the map keeps paths.
  const sgGaps = mid => { const o = {}; S.enemies.forEach(e => { if (e.hp > 0 && !hasHold(e, 'banished')) o[e.id] = Range.dist(e, mid); }); return o; };
  let sgBusy = false;
  function sgMoves() {
    if (sgBusy || !window.Range || typeof P === 'undefined' || !Array.isArray(P.members)) return; sgBusy = true;
    try {
      let any = false;
      P.members.forEach(m => {
        const cn = concOf(m.id); if (!cn || !SG.test(cn.spell || '')) return;
        const was = cn.sgD, now = cn.sgD = sgGaps(m.id), k = EM(cn.spell); if (!was) return;      // an older save: where they stand now is the start
        Object.entries(now).forEach(([id, d]) => {
          if (!(id in was) || (was[id] <= k.r) === (d <= k.r)) return;
          const e = foeOf(id); if (!e) return; any = true;
          if (k.slow) sgSlow(e, m.id, d <= k.r, [was[id], d]);
          if (d > k.r) { if (S.combat.active && k.slow) logMsg(`🚶 ${e.name} is out of ${nameOf(m.id)}'s **Spirit Guardians**: its Speed is back.`); return; }
          if (S.combat.active && sgOnce(cn, id)) sgHit(e, m, cn, 'is now in');
        });
      });
      if (any) { saveData(); redraw(); }
    } catch (x) { console.warn('Spirit Guardians / Conjure Woodland Beings', x); } finally { sgBusy = false; }
  }
  { let q = false; ON('saveData', (o, a, self) => { if (!q) { q = true; setTimeout(() => { q = false; sgMoves(); }, 0); } return o.apply(self, a); }); }
  if (window.BattleMap) (BattleMap.onSave = BattleMap.onSave || []).push(sgMoves);
  // The cast (SRD 5.2.1): the spirits fill the Emanation, and a foe already in it makes no save then (the save comes when the Emanation
  // enters its space, it enters the Emanation or it ends its turn there: sgMoves, guardians); its Speed is halved there.
  R['spirit-guardians'] = { who: 'foes', targets: 99, area: true, run(c) {     // area: placed on the map as before (js/areas.js)
    const cn = c.conc, g = cn ? (cn.sg = { dc: cn.dc || spellDC(), dice: `${3 + up(c, 3)}d8`, type: /\bevil\b/i.test(($('charAlignment') || {}).value || '') ? 'Necrotic' : 'Radiant' }) : null;
    c.lines.push(`👼 Protective spirits fill a 15-foot Emanation around ${nameOf(P.activeId)}. A foe in it has half Speed there and makes a WIS save${g ? ` (DC ${g.dc}, ${g.dice} ${g.type}, half on a success)` : ''} when it walks in, when the spirits move onto it, or when it ends its turn there (once a turn); one already in it makes no save now.`);
    if (cn && window.Range) cn.sgD = sgGaps(P.activeId);
    c.targets.map(foeOf).filter(Boolean).forEach(e => { if (hasHold(e, 'banished')) return; sgSlow(e, P.activeId, true); c.lines.push(`👼 ${e.name} is in the Emanation: half Speed.`); });
  } };
  // Conjure Woodland Beings (SRD 5.2.1): the same as Spirit Guardians without the half Speed; no save when cast
  R['conjure-woodland-beings'] = { who: 'foes', targets: 99, area: true, run(c) {
    const cn = c.conc, g = cn ? (cn.sg = { dc: cn.dc || spellDC(), dice: `${5 + up(c, 4)}d8`, type: 'Force' }) : null;
    c.lines.push(`🌿 Nature spirits flit around ${nameOf(P.activeId)} in a 10-foot Emanation. A foe makes a WIS save${g ? ` (DC ${g.dc}, ${g.dice} Force, half on a success)` : ''} when it walks in, when the spirits move onto it, or when it ends its turn there (once a turn); one already in it makes no save now. ${nameOf(P.activeId)} can take the Disengage action as a Bonus Action while it lasts.`);
    if (cn && window.Range) cn.sgD = sgGaps(P.activeId);
  } };
  ON('castSpell', (o, a, self) => {
    const res = o.apply(self, a);
    try {
      // a repeat cast while the spell lasts is that foe's one save this turn
      const s = (S.spells || []).find(x => x.id === a[0]), cn = S.concentration;
      if (s && SG.test(s.name || '') && cn && SG.test(cn.spell || '') && (a[1] || {}).repeat) { sgOf(P.activeId, cn); (((a[1] || {}).targets) || []).filter(t => !isMemberId(t)).forEach(t => sgOnce(cn, t)); }
    } catch (x) { console.warn(x); }
    return res;
  });
  ON('nextTurn', (o, a, self) => {
    try { const cur = S.combat.active && S.combat.order[S.combat.turn], e = cur && !isMemberId(cur.id) ? foeOf(cur.id) : null; if (e) guardians(e); } catch (x) { console.warn(x); }
    return o.apply(self, a);
  });
  R['phantasmal-force'] = { who: 'foes', targets: 1, run(c) {
    saveEach(c, 'int', e => { if (holdFoe(c, e, { spell: 'Phantasmal Force', fx: true, phantasm: true })) c.lines.push(`🎭 ${e.name} believes in your phantasm: it can deal **2d8 Psychic** to it at the start of each of your later turns. A Study action (Investigation against your spell save DC) shows it the truth: then end your Concentration.`); });
  } };
  R['searing-smite'] = { who: 'foes', targets: 1, run(c) {
    const e = foeOf(c.targets[0]); if (!e) { c.lines.push('Pick the creature you hit first.'); return; }
    const d = SP().rollDamage(c.i, c.slot, c.s, false), n = 1 + up(c, 1);
    c.lines.push(`🔥 The hit burns: ${d.text} = **${d.total}** Fire · ${damageEnemyTyped(e, d.total, d.byType, { spell: true, magical: true })}`);
    if (e.hp > 0 && holdFoe(c, e, { spell: 'Searing Smite', save: 'con', rounds: 10, sear: `${n}d6` })) c.lines.push(`🔥 ${e.name} burns: ${n}d6 Fire at the start of each of its turns, then a CON save ends it (1 minute).`);
  } };
  function sear(e) {
    holdsOf(e).filter(h => h.sear).forEach(h => {
      if (!(e.hp > 0)) return;
      const r = rollDice(h.sear); logMsg(`🔥 **Searing Smite** burns ${e.name}: ${r.text} = **${r.total}** Fire. ${hurtFoe(e, r.total, 'Fire')}`);
      if (!(e.hp > 0)) return;
      const sv = SP().enemySave(e, 'con', h.dc, 'effect');
      if (sv.ok) release(e, h, `${sv.line}\n🌟 The flames on ${e.name} go out.`); else logMsg(`${sv.line}\n${e.name} keeps burning.`);
    });
  }
  R['heat-metal'] = { who: 'foes', targets: 1, run(c) {
    const dc = spellDC(), d = SP().rollDamage(c.i, c.slot, c.s, false), hits = heatHits(c.targets.map(foeOf).filter(Boolean), d, dc);
    c.lines.push(`Damage roll: ${d.text} = **${d.total}** (dealt whatever the save)`, ...hits);
    if (!c.targets.length) c.lines.push('Pick the creature in contact with the metal first.');
    if (c.conc) c.conc.heat = { targets: c.targets.slice(), dc, at: key() };
    c.lines.push('🔥 On your later turns a Bonus Action deals this damage again (the 🔥 Heat Metal button).');
  } };
  function heatHits(foes, d, dc) {
    const lines = [];
    foes.forEach(e => {
      if (!(e.hp > 0)) return;
      lines.push(`↳ ${damageEnemyTyped(e, d.total, d.byType, { spell: true, magical: true })}`);
      if (!(e.hp > 0)) return;
      const sv = SP().enemySave(e, 'con', dc, 'effect'); lines.push(sv.line);
      if (!sv.ok) lines.push(`↳ ${e.name} drops the hot object if it can; if not, it has Disadvantage on attack rolls and ability checks until the start of your next turn.`);
    });
    return lines;
  }
  function heatAgain() {
    const cn = S.concentration, ht = cn && cn.spell === 'Heat Metal' && cn.heat; if (!ht) return;
    const s = (S.spells || []).find(x => x.name === 'Heat Metal'), i = s ? SP().info(s) : { name: 'Heat Metal', level: 2, damage: [{ dice: '2d8', type: 'Fire' }], upcast: { dice: '1d8', per: 1 } };
    const d = SP().rollDamage(i, cn.slot || 2, s, false);
    logMsg([`🔥 **Heat Metal** flares again: ${d.text} = **${d.total}** Fire`, ...heatHits(ht.targets.map(foeOf).filter(Boolean), d, ht.dc)].join('\n'));
    ht.at = key(); saveData(); redraw();
  }
  R['tsunami'] = { who: 'foes', targets: 8, run(c) {
    const dc = spellDC(), d = SP().rollDamage(c.i, c.slot, c.s, false);
    c.lines.push(`🌊 A wall of water springs up. Damage roll: ${d.text} = **${d.total}** (half on a success)`);
    if (!c.targets.length) c.lines.push('Pick the creatures in its area to roll their saves.');
    c.targets.map(foeOf).filter(Boolean).forEach(e => {
      if (hasHold(e, 'banished')) { c.lines.push(`${e.name} is on another plane (Banishment): out of reach.`); return; }
      const sv = SP().enemySave(e, 'str', dc, 'damage'); c.lines.push(sv.line, `↳ ${damageEnemyTyped(e, sv.ok ? Math.floor(d.total / 2) : d.total, d.byType, { spell: true, magical: true })}`);
      if (e.hp > 0) inArea(c, e, 'Tsunami');
    });
    if (c.conc) c.conc.wave = { n: 5, dc };
    c.lines.push('🌊 At the start of each of your turns the wall moves 50 feet away from you: those in it make a STR save or take 5d10 Bludgeoning, 1d10 less each round, until it sinks to nothing.');
  } };
  function wave() {
    const cn = S.concentration, w = cn && cn.spell === 'Tsunami' && cn.wave; if (!w) return;
    if (w.n <= 0) { SP().endConcentration('the wave has sunk to nothing'); return; }
    const lines = [`🌊 **Tsunami** rolls 50 feet away from you (${w.n}d10 Bludgeoning, STR save DC ${w.dc}).`];
    foesWith(h => h.inArea && h.spell === 'Tsunami').forEach(([e]) => {
      const sv = SP().enemySave(e, 'str', w.dc, 'damage'); lines.push(sv.line);
      if (!sv.ok) { const r = rollDice(`${w.n}d10`); lines.push(`↳ ${r.text} = **${r.total}** · ${hurtFoe(e, r.total, 'Bludgeoning')}`); }
    });
    w.n--; logMsg(lines.join('\n'));
  }
  R['storm-of-vengeance'] = { who: 'foes', targets: 12, run(c) {
    const dc = spellDC(), d = SP().rollDamage(c.i, c.slot, c.s, false);
    c.lines.push(`⛈️ A storm cloud 300 feet across churns overhead. Damage roll: ${d.text} = **${d.total}** Thunder on a failed save (and Deafened)`);
    if (!c.targets.length) c.lines.push('Pick the creatures under the cloud to roll their saves.');
    c.targets.map(foeOf).filter(Boolean).forEach(e => {
      if (hasHold(e, 'banished')) { c.lines.push(`${e.name} is on another plane (Banishment): out of reach.`); return; }
      const sv = SP().enemySave(e, 'con', dc, 'damage'); c.lines.push(sv.line);
      if (!sv.ok) { c.lines.push(`↳ ${damageEnemyTyped(e, d.total, d.byType, { spell: true, magical: true })}`); if (e.hp > 0) holdFoe(c, e, { spell: 'Storm of Vengeance', conds: ['deafened'] }); }     // Deafened for the duration, out of the cloud too
      if (e.hp > 0) inArea(c, e, 'Storm of Vengeance');
    });
    if (c.conc) c.conc.storm = { turn: 1, dc };
    c.lines.push('⛈️ At the start of each of your later turns: acid rain (4d6 Acid), then six lightning bolts (DEX save, 10d6 Lightning, half on a success), then hail (2d6 Bludgeoning), then freezing rain (1d6 Cold) until it ends.');
  } };
  function storm() {
    const cn = S.concentration, st = cn && cn.spell === 'Storm of Vengeance' && cn.storm; if (!st) return;
    const t = ++st.turn, under = foesWith(h => h.inArea && h.spell === 'Storm of Vengeance').map(x => x[0]);
    const each = (title, dice, type) => { const r = rollDice(dice); return [`${title}: ${r.text} = **${r.total}** ${type}`].concat(under.map(e => `↳ ${hurtFoe(e, r.total, type)}`)); };
    const lines = t === 2 ? each('⛈️ **Storm of Vengeance**: acid rain', '4d6', 'Acid')
      : t === 3 ? (() => { const r = rollDice('10d6'), out = [`⛈️ **Storm of Vengeance**: six lightning bolts, ${r.text} = **${r.total}** Lightning (DEX save DC ${st.dc}, half on a success)`];
        under.slice(0, 6).forEach(e => { const sv = SP().enemySave(e, 'dex', st.dc, 'damage'); out.push(sv.line, `↳ ${hurtFoe(e, sv.ok ? Math.floor(r.total / 2) : r.total, 'Lightning')}`); }); return out; })()
      : t === 4 ? each('⛈️ **Storm of Vengeance**: hailstones', '2d6', 'Bludgeoning')
      : each('⛈️ **Storm of Vengeance**: gusts and freezing rain', '1d6', 'Cold').concat(t === 5 ? ['*(Until it ends the area is Difficult Terrain and Heavily Obscured, and ranged weapon attacks are impossible there.)*'] : []);
    if (!under.length) lines.push('No foe is under the cloud.');
    logMsg(lines.join('\n'));
  }
  // the turn hooks: your turn starts (hound, phantasm, wave, storm); a foe's turn starts (Searing Smite)
  ON('startOfPlayerTurn', (o, a, self) => {
    const res = o.apply(self, a);
    try {
      houndBite();
      foesWith(h => h.phantasm).forEach(([e]) => { const r = rollDice('2d8'); logMsg(`🎭 **Phantasmal Force** hurts ${e.name}: ${r.text} = **${r.total}** Psychic. ${hurtFoe(e, r.total, 'Psychic')}`); });
      wave(); storm();
    } catch (x) { console.warn(x); }
    return res;
  });
  ON('announceTurn', (o, a, self) => {
    const res = o.apply(self, a);
    try { const e = curFoe(); if (e && hasHold(e, 'sear')) { sear(e); saveData(); redraw(); } } catch (x) { console.warn(x); }
    return res;
  });
  const ex7 = X.extras;
  X.extras = t => {
    const out = ex7(t), cn = S.concentration, hd = (S.effects || []).find(x => x.hound);
    if (hd && t && t.hp > 0 && String(hd.hound.target) !== String(t.id)) out.push({ id: 'fx:Move Faithful Hound', name: 'Move the Faithful Hound', cost: 'action', icon: '🐕', text: `A Magic action: the hound moves next to ${t.name} (it bites at the start of your turns).`, run: () => { hd.hound.target = t.id; logMsg(`🐕 The Faithful Hound moves next to ${t.name}.`); return true; } });
    if (cn && cn.spell === 'Conjure Animals' && cn.pack && t && t.hp > 0 && !hasHold(t, 'banished')) out.push({ id: 'fx:Conjure Animals', name: 'Pack: move next to target', cost: 'free', icon: '🐺', text: `The pack moves within 10 feet of ${t.name}, or ${t.name} comes within 10 feet of it: a DEX save or ${cn.pack.dice} Slashing (once a turn).`, run: () => { packMoves(t); saveData(); redraw(); return true; } });
    if (cn && cn.spell === 'Heat Metal' && cn.heat && cn.heat.at !== key() && cn.heat.targets.some(id => foeOf(id))) out.push({ id: 'fx:Heat Metal', name: 'Heat Metal again', cost: 'bonus', icon: '🔥', text: 'A Bonus Action: the glowing metal deals its damage again (a CON save or drop it).', run: () => { heatAgain(); return true; } });
    return out;
  };
  // ================= batch 10 (audit): spells that left part to the player =================
  // Bestow Curse (the curse is asked after a failed save), Antipathy/Sympathy (which one is asked, then the saves are rolled),
  // Create Monstrosity (a pack's spell: the saves, Charmed and its days), Arcane Hand (Forceful Hand, Grasping Hand and its crush
  // are Bonus Action buttons while you concentrate; the cast and "attack again" are the Clenched Fist: engine/spells.js).
  // Vampiric Touch, Conjure Fey, Grave Grasp and Stygian Blast are data read by js/spellcast.js (drain, condTurn, undeadHeal).
  // Not covered: Bestow Curse's Disadvantage on ability checks and its wasted turns (the DC is written); the movement Antipathy/
  // Sympathy forces and its later saves; building the merged Monstrosity; the Interposing Hand; a choice other than the
  // Clenched Fist on the turn Arcane Hand is cast; the hand's own Hit Points; a monster escaping the hand (its DC is written).
  const ABIL6 = ['Strength', 'Dexterity', 'Constitution', 'Intelligence', 'Wisdom', 'Charisma'];
  const CURSES = ['Extra damage: +1d8 Necrotic when you damage it', 'Disadvantage on its attack rolls against you', 'Disadvantage on checks and saves with one ability', 'A Wisdom save at the start of each of its turns, or it only Dodges'];
  const sMod = () => { const a = (window.MC && MC.castAbility()) || ($('spellAbility') || {}).value; return a ? abilMod(a) : 0; };
  R['bestow-curse'] = { who: 'foes', targets: 1, odds: true, run(c) {
    const failed = []; saveEach(c, 'wis', e => failed.push(e)); const e = failed[0]; if (!e) return;
    const me = P.activeId, conc = !!c.conc, dc = spellDC(), nm = nameOf(me);
    const put = (mods, more, line) => {
      if (P.activeId !== me || !(e.hp > 0) || (conc && !(S.concentration && S.concentration.spell === c.s.name))) return;      // it ended while the window was open
      SP().addEffect(e.id, Object.assign({ name: 'Bestow Curse', mods, source: me, conc, rounds: null }, more));
      logMsg(`🔮 **${e.name}** is cursed (Bestow Curse): ${line}`); saveData(); redraw();
    };
    ask('✨ Bestow Curse', `${e.name} failed the save. Which curse?`, CURSES, v => {
      const k = CURSES.indexOf(v);
      if (k === 1) put({}, { curseAtk: true }, `Disadvantage on its attack rolls against ${nm}.`);
      else if (k === 2) ask('✨ Bestow Curse', 'Which ability?', ABIL6, a => put({ disSaves: [a.slice(0, 3).toLowerCase()] }, {}, `Disadvantage on ${a} saving throws. *(Its Disadvantage on ${a} checks is applied by hand.)*`));
      else if (k === 3) put({}, {}, `at the start of each of its turns it makes a Wisdom save (DC ${dc}) or must take the Dodge action that turn. *(Rolled by hand.)*`);
      else put({ targetDamageDice: '1d8', spellDamageDice: '1d8' }, {}, `+1d8 Necrotic when ${nm} damages it with an attack roll or a spell.`);
    });
    c.lines.push(`*(Which curse is asked.${conc ? '' : ' A level 5+ slot: no Concentration.'})*`);
  } };
  if (FXo && FXo.defenseReasons) { const dr10 = FXo.defenseReasons; FXo.defenseReasons = e => { const o = dr10(e); if (e && (e.effects || []).some(x => x.curseAtk && String(x.source) === String(P.activeId))) o.dis = (o.dis || []).concat('Bestow Curse'); return o; }; }
  R['antipathy-sympathy'] = { who: 'foes', targets: 6, odds: true, run(c) {
    const foes = c.targets.map(foeOf).filter(Boolean), me = P.activeId, dc = spellDC();
    if (!foes.length) { c.lines.push('Pick the creatures of the chosen kind that come within 120 feet of the target, then cast it.'); return; }
    ask('✨ Antipathy/Sympathy', 'Which one does it create?', ['Antipathy (Frightened)', 'Sympathy (Charmed)'], v => {
      if (P.activeId !== me) return;
      const anti = /^Anti/.test(v), out = [`✨ **Antipathy/Sympathy**: ${anti ? 'Antipathy' : 'Sympathy'}.`];
      foes.forEach(e => {
        if (!(e.hp > 0)) return;
        const sv = SP().enemySave(e, 'wis', dc, 'effect'); out.push(sv.line);
        if (sv.ok) out.push(`${e.name} is immune to it for 1 minute.`);
        else if (setEnemyCondition(e.id, anti ? 'frightened' : 'charmed', true, me)) out.push(anti ? `😱 ${e.name} must use its movement to get as far from the target as it can.` : `💞 ${e.name} must use its movement to get as close to the target as it can, and can't willingly move away once within 5 feet.`);
      });
      out.push(`*(A new Wisdom save, DC ${dc}, when it ends its turn more than 120 feet from the target${anti ? '' : ' or the target damages it'}: by hand. Remove the condition on its card when it ends.)*`);
      logMsg(out.join('\n')); saveData(); redraw();
    });
    c.lines.push('*(Antipathy or Sympathy is asked, then the saves are rolled.)*');
  } };
  R['create-monstrosity'] = { who: 'foes', targets: 6, odds: true, run(c) {
    const failed = []; saveEach(c, 'con', e => failed.push(e));
    if (!c.targets.length) return;
    if (failed.length < 2) { c.lines.push('Fewer than two of the Beasts failed the save: nothing merges.'); return; }
    const r = rollDice('1d6+1'); failed.forEach(e => setEnemyCondition(e.id, 'charmed', true, P.activeId));
    c.lines.push(`🧬 ${failed.map(e => e.name).join(' and ')} merge into one Monstrosity, **Charmed** by ${nameOf(P.activeId)} for ${r.text} = **${r.total}** days, or until ${nameOf(P.activeId)} hurts it. *(Build the merged creature by hand: best AC, Speed, scores and Proficiency Bonus; Hit Points and Hit Dice added together; all senses, traits and actions.)*`);
  } };
  const ex10 = X.extras;
  X.extras = t => {
    const out = ex10(t), cn = S.concentration;
    if (!cn || cn.spell !== 'Arcane Hand' || !t || !(t.hp > 0) || hasHold(t, 'banished')) return out;
    const me = P.activeId, dc = cn.dc || spellDC(), mod = sMod(), feet = 5 + 5 * Math.max(0, mod), g = (t.conditions || {}).grappled, held = !!(g && g.hand && String(g.source) === String(me));
    const big = /gargantuan/i.test(String(((window.Monsters && Monsters.def ? Monsters.def(t) : null) || {}).size || t.size || '')) ? `${t.name} is Gargantuan (the hand moves and holds Huge or smaller creatures)` : null;
    const fin = () => { saveData(); redraw(); return true; };
    out.push({ id: 'fx:Arcane Hand Push', name: 'Arcane Hand: Forceful Hand', cost: 'bonus', icon: '🖐️', why: big, text: `A Bonus Action: ${t.name} makes a Strength save (DC ${dc}) or is pushed up to ${feet} feet.`, run: () => {
      if (big) return false;
      const sv = SP().enemySave(t, 'str', dc, 'effect');
      logMsg(`🖐️ **Arcane Hand** (Forceful Hand) → ${t.name}\n${sv.line}\n${sv.ok ? `${t.name} holds its ground.` : `${t.name} is pushed up to **${feet} feet**; the hand stays next to it. *(Move its token by hand.)*`}`); return fin(); } });
    if (!held) out.push({ id: 'fx:Arcane Hand Grasp', name: 'Arcane Hand: Grasping Hand', cost: 'bonus', icon: '✊', why: big, text: `A Bonus Action: ${t.name} makes a Dexterity save (DC ${dc}) or is Grappled by the hand (escape DC ${dc}).`, run: () => {
      if (big) return false;
      const sv = SP().enemySave(t, 'dex', dc, 'effect'); let line = `${t.name} slips free.`;
      if (!sv.ok) { if (setEnemyCondition(t.id, 'grappled', true, me)) { t.conditions.grappled.hand = true; (cn.conds || (cn.conds = [])).push({ enemyId: t.id, cond: 'grappled' }); line = `${t.name} is held by the hand (escape DC ${dc}). The "Arcane Hand: Crush" Bonus Action hurts it on later turns.`; } else line = `${t.name} can't be Grappled.`; }
      logMsg(`✊ **Arcane Hand** (Grasping Hand) → ${t.name}\n${sv.line}\n${line}`); return fin(); } });
    else { const dice = `${4 + 2 * Math.max(0, (cn.slot || 5) - 5)}d6${mod ? (mod > 0 ? '+' : '') + mod : ''}`;
      out.push({ id: 'fx:Arcane Hand Crush', name: 'Arcane Hand: Crush', cost: 'bonus', icon: '✊', text: `A Bonus Action: the hand crushes ${t.name} for ${dice} Bludgeoning damage (no roll to hit, no save).`, run: () => {
        const r = rollDice(dice); logMsg(`✊ **Arcane Hand** crushes ${t.name}: ${r.text} = **${r.total}** Bludgeoning\n${hurtFoe(t, r.total, 'Bludgeoning')}`); return fin(); } }); }
    return out;
  };
  X.holds = holdsOf;
})();
