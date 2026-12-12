// =====================================================================
// AUTO COMPANIONS CAST LEVELLED SPELLS (gap analysis must-have 9)
// An Auto character used to attack with a weapon or a damage cantrip only. FX.autoTurn (js/features-ui.js) now asks here
// twice a turn, and every spell goes through castSpell like the player's own casts (slots, concentration, range, saves):
//   AutoCast.bonus(r)            before the action: Healing Word on a companion who is down or badly hurt, the later
//                                attacks of Spiritual Weapon, Spiritual Weapon itself, Hex
//   AutoCast.action(r, atWill)   instead of the Attack action, when a spell is the better use of it. true when one was cast.
//                                In this order: a healing spell for a companion who is down or badly hurt, Bless in the
//                                first two rounds, an area damage spell with two or more foes in reach, Hold Person or
//                                Hold Monster on a strong foe, a single-target damage spell that clearly beats the weapon
//                                or cantrip (atWill: the average damage of that).
// It keeps to the rules the player has: one spell with a slot each turn, one Concentration, nothing that opens a window.
// Slots: the lowest one that can cast the spell. No slot is spent on a foe the weapon or cantrip would finish anyway.
// =====================================================================
(function () {
  const A = window.AutoCast = {};
  const SP = () => window.Spells;
  const who = () => $('charName').value || 'Ally';
  const lvl = s => (typeof spellLevelNum === 'function' ? spellLevelNum(s.level) : parseInt(s.level) || 0);
  const info = s => { try { return SP().info(s); } catch (e) { return null; } };
  const hasSlot = L => { for (let k = L; k <= 9; k++) { const x = S.spellSlots[k]; if (x && x.max - x.used > 0) return true; } return false; };
  const turn = () => (window.Battle && Battle.turn ? Battle.turn() : {});
  const slotSpent = () => !!turn().slotSpell;
  const known = () => (S.spells || []).map(s => ({ s, i: info(s) })).filter(x => x.i && lvl(x.s) > 0 && ((hasSlot(lvl(x.s)) && !(SP().noSlot && SP().noSlot(x.s))) || (SP().freeCast && SP().freeCast(x.s))) && !(window.SpellFX && SpellFX.blocked(x.i)) && !(window.WildShape && WildShape.blocked(x.s)) && !(window.Components && Components.lacks(x.i)));
  const named = (list, names) => { for (const n of names) { const f = list.find(x => x.s.name.replace(/’/g, "'").toLowerCase() === n.toLowerCase()); if (f) return f; } return null; };
  const foes = r => S.enemies.filter(e => e.hp > 0 && !e.fled && canAttackTarget(r, e.id));
  const inReach = (s, e) => !window.Range || !Range.spellCheck || Range.spellCheck(s, e).ok;
  // Average damage of the spell at its lowest slot against foe e (every ray or dart counted).
  const avgOf = (s, e, i) => { try { const p = SP().preview(s, e.id); return p && p.max ? (p.min + p.max) / 2 * ((i && (i.rays || i.darts)) || 1) : 0; } catch (x) { return 0; } };
  const typeOf = e => { const m = window.Monsters && Monsters.def ? Monsters.def(e) : null; return String((m && m.type) || e.type || ''); };
  // Companions that need healing: someone at 0 Hit Points who is not dead comes first, then the most hurt at 30% or less.
  function hurt() {
    return P.members.map(m => ({ m, ...memberHP(m) })).filter(x => x.max > 0 && !memberDead(x.m) && x.hp <= x.max * 0.3)
      .sort((a, b) => (a.hp > 0) - (b.hp > 0) || a.hp / a.max - b.hp / b.max);
  }
  function cast(x, targets, why, opts) {
    const before = Object.values(S.spellSlots).reduce((n, q) => n + (q.used || 0), 0), m0 = $('log') ? $('log').children.length : 0;
    logMsg(`🤖 ${who()} ${why}.`);
    let ok = false; try { ok = window.castSpell(x.s.id, Object.assign({ targets }, opts || {})) === true || !!(SP() && SP().countered); } catch (e) { console.error('AutoCast', e); }
    // a countered spell counts as cast: its action is spent all the same
    if (ok && $('modalOverlay') && $('modalOverlay').style.display === 'flex' && typeof dismissModal === 'function') dismissModal();     // nobody is there to answer
    if (!ok && $('log') && $('log').children[m0] && Object.values(S.spellSlots).reduce((n, q) => n + (q.used || 0), 0) === before) $('log').children[m0].remove();   // it could not: no line saying that it does
    return ok;
  }
  const HEAL_BONUS = ['Mass Healing Word', 'Healing Word'], HEAL_ACTION = ['Heal', 'Mass Cure Wounds', 'Cure Wounds'];
  function heal(names, r) {
    const list = hurt(); if (!list.length) return false;
    const k = known(); const many = list.length > 1;
    const order = many ? names : names.filter(n => !/^Mass /.test(n)).concat(names.filter(n => /^Mass /.test(n)));
    let x = named(k, order); if (!x) return false;
    // on the grid map: only companions the spell reaches (js/range.js). Another healing spell may reach further.
    const near = k2 => list.filter(q => !(window.Range && Range.allyWhy && Range.allyWhy(k2.s, q.m.id)));
    let pick = x, can = near(x);
    if (!can.length) { for (const n of order) { const y = named(k, [n]); if (y && near(y).length) { pick = y; can = near(y); break; } } }
    if (!can.length) return false;
    const t = can.slice(0, Math.max(1, SP().maxTargets(pick.i, lvl(pick.s)))).map(q => q.m.id), first = can[0];
    x = pick;
    return cast(x, t, `casts ${x.s.name}: ${memberName(first.m)} is ${first.hp <= 0 ? 'down' : 'badly hurt'}`);
  }

  A.bonus = r => {
    if (!S.combat.active || r.blocked.bonus || turn().bonus) return false;
    const t = currentTarget(), c = S.concentration;
    // Spiritual Weapon keeps attacking: no slot, so it comes before anything else
    if (c && /^Spiritual Weapon$/i.test(c.spell) && t) { const s = S.spells.find(q => q.name === c.spell); if (s && inReach(s, t)) return cast({ s, i: info(s) }, [t.id], `attacks ${t.name} with the Spiritual Weapon`, { repeat: true }); }
    if (slotSpent()) return false;
    if (heal(HEAL_BONUS, r)) return true;
    if (!t || c) return false;
    const k = known().filter(x => x.i.castTime === 'bonus');
    const sw = named(k, ['Spiritual Weapon']); if (sw && inReach(sw.s, t) && foes(r).reduce((n, e) => n + e.hp, 0) >= 20) return cast(sw, [t.id], `casts Spiritual Weapon at ${t.name}`);
    const hex = named(k, ['Hex']); if (hex && inReach(hex.s, t) && t.hp >= 15) return cast(hex, [t.id], `curses ${t.name} with Hex`);
    return false;
  };

  A.action = (r, atWill) => {
    if (!S.combat.active || r.blocked.action || slotSpent() || (turn().action && !turn().extraActions)) return false;
    if (heal(HEAL_ACTION, r)) return true;
    const k = known().filter(x => x.i.castTime === 'action'), fs = foes(r), t = currentTarget();
    if (!fs.length || !t) return false;
    const total = fs.reduce((n, e) => n + e.hp, 0), c = S.concentration;
    // Bless early in a fight worth it
    const up = P.members.filter(m => memberUp(m));
    const bless = !c && S.combat.round <= 2 && up.length >= 2 && total >= 40 ? named(k, ['Bless']) : null;
    if (bless) { const ids = [P.activeId].concat(up.filter(m => m.id !== P.activeId && !(window.Range && Range.allyWhy && Range.allyWhy(bless.s, m.id))).map(m => m.id)).slice(0, SP().maxTargets(bless.i, lvl(bless.s))); if (cast(bless, ids, `casts Bless on ${ids.length === 1 ? 'itself' : 'the party'}`)) return true; }
    const instant = x => !x.i.concentration && /instant/i.test(String(x.i.duration || '')) && x.i.damage && x.i.damage.length && !(window.SpellFX && SpellFX.of(x.i));
    const base = Math.max(1, atWill || 0);
    // An area with two or more foes in it: the one with the most damage
    const areas = k.filter(x => instant(x) && x.i.area && x.i.save).map(x => { const placed = window.Areas ? Areas.best(x.s, fs.filter(e => inReach(x.s, e))) : null;   // on the map: where it catches the most foes and none of the party (js/areas.js)
      const hit = placed || fs.filter(e => inReach(x.s, e)).slice(0, Math.max(1, SP().maxTargets(x.i, lvl(x.s)))); return { x, hit, avg: hit.length ? avgOf(x.s, hit[0], x.i) : 0 }; })
      .filter(q => q.hit.length >= 2 && q.avg * q.hit.length >= base * 1.5).sort((a, b) => b.avg * b.hit.length - a.avg * a.hit.length);
    if (areas.length && cast(areas[0].x, areas[0].hit.map(e => e.id), `casts ${areas[0].x.s.name} at ${areas[0].hit.length} foes`)) return true;
    // Hold a strong foe that is still fresh
    if (!c && (t.maxHp || 0) >= 40 && t.hp >= t.maxHp * 0.5 && !Object.keys(t.conditions || {}).some(n => /paralyzed|stunned|unconscious|incapacitated/.test(n))) {
      const hold = /humanoid/i.test(typeOf(t)) ? named(k, ['Hold Person', 'Hold Monster']) : named(k, ['Hold Monster']);
      if (hold && inReach(hold.s, t) && cast(hold, [t.id], `casts ${hold.s.name} on ${t.name}`)) return true;
    }
    // One foe: a damage spell that clearly beats the weapon or cantrip, on a foe that would survive that anyway
    if (t.hp > base) {
      const one = k.filter(x => instant(x) && !x.i.area && (x.i.attack || x.i.save || x.i.darts || x.i.autoHit)).map(x => ({ x, avg: avgOf(x.s, t, x.i) })).filter(q => q.avg >= base * 1.5).sort((a, b) => b.avg - a.avg);
      for (const q of one) {
        if (window.Range && Range.autoSpellReach && S.enemies.includes(t) && !Range.autoSpellReach(q.x.s, t)) continue;
        if (cast(q.x, [t.id], `casts ${q.x.s.name} at ${t.name}`)) return true;
      }
    }
    return false;
  };
})();
