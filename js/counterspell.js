// =====================================================================
// COUNTERSPELL (gap analysis nice-to-have, PHB/SRD spell).
// When a monster casts a spell (js/monsters.js), a character who has Counterspell prepared, a spell slot of level 3 or
// higher, a free Reaction and the caster within 60 feet and in sight can interrupt it:
//   a Player character is asked in a box; an Auto companion counters any spell of level 1 or higher.
// It costs the Reaction and the lowest slot of level 3 or more. Without one, the character on screen can read a Counterspell
// scroll from the Inventory (js/scrolls.js): the scroll's DC, no slot, and the check when level 3 is above what they can cast. The caster makes a Constitution saving throw against
// the character's spell save DC. On a failure the spell dissipates: its action is wasted, but a use of it (3/Day and
// the like) is not spent. On a success the spell goes off as usual.
//   Counter.attempt(foe, ability)   true when the spell was countered
//   Counter.who(foe)                the party members who could counter now
// A spell a monster casts as a Legendary Action can be countered the same way. A foe's own Counterspell against a hero's
// spell (the lich's Protective Magic): Monsters.counterHero in js/monsters.js.
// =====================================================================
(function () {
  const C = window.Counter = {};
  const INCAP = INCAP_CONDITIONS;
  const on = c => (typeof isOn === 'function' ? isOn(c) : !!c);
  const dataOf = m => (m.id === P.activeId ? null : (m.data || {}));
  const nameOf = m => (m.id === P.activeId ? ($('charName').value || 'You') : memberName(m));
  const spellsOf = m => (m.id === P.activeId ? S.spells : dataOf(m).spells) || [];
  const slotsOf = m => (m.id === P.activeId ? S.spellSlots : dataOf(m).spellSlots) || {};
  const slotOf = m => { const sl = slotsOf(m); for (let i = 3; i <= 9; i++) if (sl[i] && (parseInt(sl[i].max) || 0) - (parseInt(sl[i].used) || 0) > 0) return i; return 0; };
  const hpOf = m => parseInt(m.id === P.activeId ? $('charHP').value : dataOf(m).hp) || 0;
  const condsOf = m => (m.id === P.activeId ? S.conditions : dataOf(m).conditions) || {};
  const rxFree = m => (m.id === P.activeId ? (window.FX ? FX.reactionFree() : !(S.fx && S.fx.reactionUsed)) : !((dataOf(m).fx || {}).reactionUsed) && !(dataOf(m).effects || []).some(x => x.mods && x.mods.slowed));      // Slow: no Reactions
  const useRx = m => { if (m.id === P.activeId) { if (window.FX) FX.useReaction(); else { S.fx = S.fx || {}; S.fx.reactionUsed = true; } } else { const d = dataOf(m); d.fx = d.fx || {}; d.fx.reactionUsed = true; } };
  const dcOf = m => {
    if (m.id === P.activeId && typeof spellDC === 'function') { const v = spellDC(); if (v) return v; }
    const d = m.id === P.activeId ? (typeof gatherCharData === 'function' ? gatherCharData({ log: false }) : {}) : dataOf(m);
    const ab = d.spellAbility || 'int', score = parseInt((d.stats || {})[ab]) || 10;
    // a companion's own DC bonuses (Rod of the Pact Keeper, Robe of the Archmagi, Innate Sorcery while on): js/magic.js
    let bonus = 0;
    if (m.id !== P.activeId && typeof spellDCBonus === 'function') { try { bonus = parseInt(spellDCBonus(d, window.FX && FX.profileFor ? FX.profileFor(d) : null)) || 0; } catch (x) { bonus = 0; } }
    return 8 + pbFor(d.level) + Math.floor((score - 10) / 2) + bonus;
  };
  const can = (m, e) => {
    if (hpOf(m) <= 0 || INCAP.some(k => on(condsOf(m)[k])) || (typeof memberDead === 'function' && memberDead(m))) return false;
    if (!rxFree(m)) return false;
    const sp = spellsOf(m).find(s => /^counterspell$/i.test(String(s.name || '').trim()) && s.scroll === undefined && !s.fromScroll);
    if (!(sp && sp.prepared !== false && slotOf(m)) && !scrollOf(m)) return false;
    const d = window.Range && Range.dist ? Range.dist(e, m.id) : parseInt(e.dist) || 0; if (d > 60) return false;
    try { if (window.Light && Light.blocker && Light.blocker(m.id, e.id)) return false; } catch (x) {}
    try { if (window.WildShape && WildShape.formFor(m.id === P.activeId ? S : dataOf(m)) && !(m.id === P.activeId && !WildShape.blocked())) return false; } catch (x) {}
    return true;
  };
  // the character on screen can read a Counterspell scroll instead (js/scrolls.js): no slot, the scroll's save DC
  const scrollOf = m => m.id === P.activeId && window.Scrolls && Scrolls.reactionScroll ? Scrolls.reactionScroll('Counterspell') : null;
  const viaSlot = m => { const sp = spellsOf(m).find(s => /^counterspell$/i.test(String(s.name || '').trim()) && s.scroll === undefined && !s.fromScroll); return !!(sp && sp.prepared !== false && slotOf(m)); };
  C.who = e => P.members.filter(m => can(m, e));
  C.attempt = (e, ab) => {
    if (!S.combat || !S.combat.active || !e || !ab || !ab.spell) return false;
    for (const m of C.who(e)) {
      const name = nameOf(m), scroll = viaSlot(m) ? null : scrollOf(m), slot = scroll ? 0 : slotOf(m), lvl = parseInt(ab.level) || 0;
      const dcShown = scroll ? Scrolls.numbersFor(scroll.item, 3).dc : dcOf(m);
      const yes = m.control === 'auto' ? lvl >= 1 : (typeof confirm === 'function' ? !!confirm(`${e.name} is casting ${ab.name}${lvl ? ` (a level ${lvl} spell)` : ' (a cantrip)'}.\n\n${scroll ? `Read a Counterspell scroll with ${whose(name)} Reaction?` : `Cast Counterspell with ${whose(name)} Reaction and a level ${slot} slot?`} ${e.name} makes a Constitution save against DC ${dcShown}; on a failure the spell is lost.`) : false);
      if (!yes) continue;
      useRx(m);
      let dc = dcShown;
      if (scroll) { const u = Scrolls.useUp(scroll); dc = u.dc; if (!u.ok) { logMsg(`📜 ${whose(name, 'Your')} Counterspell scroll is spent with no effect: ${e.name}'s **${ab.name}** goes off.`); saveData(); return false; } }
      else { const sl = slotsOf(m); sl[slot].used = (parseInt(sl[slot].used) || 0) + 1; }
      const sv = window.Spells && Spells.enemySave ? Spells.enemySave(e, 'con', dc, 'spell') : { ok: false, line: '' };
      logMsg(`🚫✨ **${name}** ${verbFor(name, scroll ? 'reads a scroll of' : 'casts')} **Counterspell** as a Reaction (${scroll ? `the scroll's DC ${dc}, no slot` : `level ${slot} slot`}) against ${e.name}'s **${ab.name}**.${scroll ? ' The scroll crumbles.' : ''}\n${sv.line}\n${sv.ok ? `${ab.name} goes off all the same.` : `**${ab.name} dissipates**: ${e.name}'s action is wasted.`}`);
      saveData();
      return !sv.ok;                                           // one attempt per casting
    }
    return false;
  };
})();
