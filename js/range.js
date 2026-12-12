// =====================================================================
// RANGE: how far each foe is from the party, in feet (2024 rules)
// ---------------------------------------------------------------------
// Theatre of the mind: every foe has one distance, e.dist, from the party.
//  - Melee needs the foe within reach (5 ft, 10 ft with a Reach weapon or a
//    monster's listed reach). A Thrown weapon can be thrown instead.
//  - Ranged weapons: past the normal range is Disadvantage, past the long
//    range is impossible. A ranged attack with an enemy within 5 ft (one
//    that isn't Incapacitated) has Disadvantage.
//  - Spells: Touch is 5 ft, "N feet" is N ft, Self cones and lines use their size.
//  - On your turn, attacking or casting at a foe out of reach walks you
//    there first when your movement covers it (BG3-style). The card's
//    "Close in" walks toward one foe; "Back off" in the HUD steps away from all.
//  - Foes walk toward the party on their turn, Dash when they can't reach,
//    or switch to a ranged attack that can.
// A grid map can later set e.dist from positions; everything here reads e.dist.
// =====================================================================
(function () {
  if (!window.Battle) return;
  const B = window.Battle;
  const R = window.Range = {};
  R.START = 30;                          // default distance of a new foe

  // ---------- data ----------
  // Weapon ranges (normal/long), SRD 5.2.1 weapon table
  const WRANGE = {
    'Dagger': [20, 60], 'Handaxe': [20, 60], 'Javelin': [30, 120], 'Light Hammer': [20, 60], 'Spear': [20, 60], 'Trident': [20, 60],
    'Dart': [20, 60], 'Light Crossbow': [80, 320], 'Shortbow': [80, 320], 'Sling': [30, 120],
    'Blowgun': [25, 100], 'Hand Crossbow': [30, 120], 'Heavy Crossbow': [100, 400], 'Longbow': [150, 600], 'Musket': [40, 120], 'Pistol': [30, 90], 'Net': [5, 15],
    'Improvised Weapon': [20, 60]                       // PHB 2024: an improvised weapon thrown, or a melee weapon without Thrown
  };
  R.WRANGE = WRANGE;
  const info = name => { const F = window.SRDEngine && SRDEngine.features; return F && F.weaponInfo ? F.weaponInfo(name) : null; };
  // { ranged, reach, normal, long, thrown }
  function weaponReach(w) {
    const bw = window.WildShape ? WildShape.reach(w) : null; if (bw) return bw;       // a Beast form's attack (js/wildshape.js)
    const wi = info(w && w.name); const props = (wi && wi.props) || [];
    const key = wi ? wi.name : Object.keys(WRANGE).find(k => String(w && w.name || '').toLowerCase().includes(k.toLowerCase()));
    const rr = WRANGE[key] || null;
    const ranged = w ? w.range === 'ranged' : false;
    if (ranged) { const r = rr || (wi && wi.range === 'melee' && wi.cat !== 'unarmed' ? WRANGE['Improvised Weapon'] : [80, 320]); return { ranged: true, reach: 0, normal: r[0], long: r[1], thrown: false }; }
    return { ranged: false, reach: props.includes('R') ? 10 : 5, thrown: props.includes('T') && !!rr, normal: rr ? rr[0] : 0, long: rr ? rr[1] : 0 };
  }
  R.weaponReach = weaponReach;
  // Monster attack: { ranged, reach, normal, long, thrown }. A "Melee or Ranged" attack (kind melee_or_ranged: Spear, Dagger,
  // Javelin...) is a melee attack that can also be thrown: melee within its reach, a ranged attack only beyond it.
  function foeReach(a) {
    const kind = (a && a.kind) || '';
    const ranged = kind === 'ranged' || (kind !== 'melee' && /ranged/i.test(kind) && !/melee/i.test(kind));
    const rr = Array.isArray(a && a.range) ? a.range : null;
    const m = !rr && /range (\d+)(?:\/(\d+))? ?ft/i.exec((a && a.text) || '');
    const r = rr || (m ? [+m[1], +(m[2] || m[1])] : null);
    if (ranged) return { ranged: true, reach: 0, normal: r ? r[0] : 60, long: r ? r[1] : 60 };
    let reach = parseInt(a && a.reach);
    if (!reach) { const rm = /reach (\d+) ?ft/i.exec((a && a.text) || ''); reach = rm ? +rm[1] : 5; }
    return { ranged: false, reach, normal: r ? r[0] : 0, long: r ? r[1] : 0, thrown: !!r };
  }
  R.foeReach = foeReach;
  // Spell reach in feet, or null when distance doesn't matter (Self buffs, Sight, Unlimited).
  // an Emanation (Spirit Guardians) moves with you: casting it never walks you toward a foe (a Cone or a Cube from you still does)
  const selfArea = sp => !!(window.Areas && Areas.of && (Areas.of(sp) || {}).shape === 'emanation');
  function spellReach(sp, raw) {
    const D = sp && B.spellData ? B.spellData(sp) : null;
    const rng = String((D && D.range) || sp.range || '');
    const far = !raw && window.Metamagic && Metamagic.on('Distant Spell');      // Distant Spell: twice the range, Touch becomes 30 ft
    if (/^touch/i.test(rng)) return far ? 30 : 5;
    const n = /(\d+)\s*(feet|foot|ft)/i.exec(rng);
    // Spell Sniper (js/feats.js): a spell with an attack roll and a range of 10+ ft reaches 60 ft farther
    const snipe = n && !raw && D && D.attack && +n[1] >= 10 && window.Feats && Feats.has('Spell Sniper') ? 60 : 0;
    if (n && !/^self/i.test(rng)) return +n[1] * (far ? 2 : 1) + snipe; if (n) return +n[1];
    const mi = /(\d+)\s*mile/i.exec(rng); if (mi) return +mi[1] * 5280;
    if (/^self/i.test(rng)) {
      const a = /(\d+)-foot[- ](cone|line|cube|emanation|radius|sphere)/i.exec((D && D.text) || sp.desc || '');
      return a ? +a[1] : null;
    }
    return null;
  }
  R.spellReach = spellReach;

  // ---------- distances ----------
  const live = e => e && e.hp > 0 && !e.gone && !e.fled;
  // From the grid map when both tokens are on it (js/map.js), else the foe's own distance.
  const onMap = () => !!(window.BattleMap && BattleMap.active());
  const dist = (e, mid) => {
    const g = onMap() ? BattleMap.feet(e, mid || P.activeId) : null; if (g !== null && g !== undefined) return g;
    const d = parseInt(e && e.dist); return isNaN(d) ? R.START : Math.max(0, d);
  };
  R.dist = dist;
  R.setDist = (id, ft) => {
    const e = S.enemies.find(x => String(x.id) === String(id)); if (!e) return;
    if (onMap() && BattleMap.feet(e, P.activeId) !== null) { B.render(); return; }   // the map decides
    e.dist = Math.max(0, Math.round((parseInt(ft) || 0) / 5) * 5); saveData(); B.render();
  };
  R.nudge = (id, d) => { const e = S.enemies.find(x => String(x.id) === String(id)); if (e) R.setDist(id, dist(e) + d); };
  const incap = c => INCAP_CONDITIONS.some(k => c && isOn(c[k]));
  // A foe within 5 ft that can still threaten you.
  const enemyAdjacent = () => S.enemies.some(x => live(x) && dist(x) <= 5 && !incap(x.conditions));
  // The foes that make a ranged attack roll by the active character roll with Disadvantage: within 5 ft and able to act.
  R.threats = () => S.enemies.filter(x => live(x) && dist(x) <= 5 && !incap(x.conditions));
  // Movement words
  const ft = n => `${n} ft`;

  // ---------- your attacks ----------
  R.pending = null;                       // set while one of your weapon attacks rolls (long range, thrown)
  // Extra d20Modifiers options for an attack by the party against foe t.
  R.pcCtx = (t, ranged, armed) => {
    if (!t || !S.enemies.some(x => x.id === t.id)) return {};
    let d = dist(t), longRange = false, rngd = !!ranged;
    if (R.pending) { longRange = !!R.pending.longRange; if (R.pending.thrown) rngd = true; }
    else if (armed && (armed.kind === 'weapon' || armed.kind === 'spell')) {
      // odds before you click: you would walk into range first
      const w = armed.kind === 'weapon' ? S.weapons.find(x => x.id === armed.id) : null, sp = armed.kind === 'spell' ? S.spells.find(x => x.id === armed.id) : null;
      const c = w ? weaponCheck(w, t) : sp ? spellCheck(sp, t) : null;
      if (c && !c.ok && canWalk(c.need)) d = c.walkTo;
      else if (c) { longRange = !!c.longRange; if (c.thrown) rngd = true; }
    }
    return { ranged: rngd, within5: d <= 5, hostileNearby: rngd && enemyAdjacent(), longRange };
  };
  // The grid map with walls and terrain (js/terrain.js): Total Cover stops an attack or a spell, and the way there is the shortest path.
  const terr = () => (onMap() && window.Terrain ? Terrain : null);
  const gridFor = (e, mid) => !!(terr() && BattleMap.feet(e, mid || P.activeId) !== null);
  // Why `to` can't be targeted from `from`: 'wall' (walls on the map), 'card' (Total Cover set by hand on its card), '' (it can be).
  // sp: the spell, when it is one (an area that starts at a point you choose is measured from that point).
  const hiddenBy = (from, to, e, mid, sp) => {
    if (!window.Terrain) return '';
    if (gridFor(e, mid) && (sp ? Terrain.spellMapCover(from, to, sp) : Terrain.mapCover(from, to)) === 'total') return 'wall';
    return Terrain.cover(from, to) === 'total' && Terrain.mapCover(from, to) !== 'total' ? 'card' : '';
  };
  const wallBetween = (from, to, e, mid) => !!hiddenBy(from, to, e, mid);
  const coverWhy = h => (h === 'card' ? 'Behind Total Cover (set on its card)' : 'Behind Total Cover (a wall is in the way)');
  const pathNeed = (e, to, straight, h) => (h === 'card' ? Infinity : gridFor(e) ? Terrain.need(P.activeId, e, Math.max(to, 5)) : straight);
  const moveLeft = () => (terr() && BattleMap.placed(P.activeId) ? Terrain.left() : B.moveLeft());
  // Can weapon w hit foe e from here? { ok, need (ft to walk), longRange, thrown, why }
  function weaponCheck(w, e) {
    const r = weaponReach(w), d = dist(e), h = hiddenBy(P.activeId, e, e), cover = h ? coverWhy(h) : null;
    // every one of them was thrown: nothing in hand to attack with until they are picked up
    if (typeof weaponsInHand === 'function' && w.thrown && weaponsInHand(w) <= 0) return { ok: false, gone: true, need: Infinity, why: `no ${w.name} left in hand (thrown): pick the thrown weapons up first` };
    if (r.ranged) {
      if (d <= r.long && !h) return { ok: true, longRange: d > r.normal };
      return { ok: false, need: pathNeed(e, r.normal, d - r.normal, h), why: cover || `${ft(d)} away: ${w.name} range ${r.normal}/${r.long} ft`, walkTo: r.normal };
    }
    if (d <= r.reach && !h) return { ok: true };
    if (r.thrown && d <= r.long && !h) return { ok: true, thrown: true, longRange: d > r.normal };
    return { ok: false, need: pathNeed(e, r.reach, d - r.reach, h), why: cover || `${ft(d)} away: ${w.name} reaches ${ft(r.reach)}`, walkTo: r.reach };
  }
  R.weaponCheck = weaponCheck;
  function spellCheck(sp, e) {
    const r = spellReach(sp), d = dist(e), h = hiddenBy(P.activeId, e, e, null, sp);
    if ((r === null || d <= r) && !h) return { ok: true };
    return { ok: false, need: pathNeed(e, r === null ? 1e6 : r, r === null ? Infinity : d - r, h), why: h ? `${coverWhy(h)}: a spell needs a clear path` : `${ft(d)} away: ${sp.name} reaches ${ft(r)}`, walkTo: r === null ? d : r };
  }
  // Movement only counts on your own turn in combat; out of combat you just walk over.
  const canWalk = need => need !== Infinity && (!S.combat.active || (B.myTurn() && moveLeft() >= need));
  R.spellCheck = spellCheck;
  // A companion as the target of a spell (healing, buffs). On the grid map, with both tokens placed, it has to be within the
  // spell's reach with no wall in between. Without the map there are no positions between companions, so anyone can be reached; out of combat you just walk over.
  // Returns the reason it can't be targeted, or null.
  R.allyWhy = (sp, mid) => {
    if (!sp || !S.combat.active || String(mid) === String(P.activeId) || !onMap() || !BattleMap.between || !BattleMap.placed(P.activeId) || !BattleMap.placed(mid)) return null;
    const d = BattleMap.between(P.activeId, mid); if (d === null || d === undefined) return null;
    const m = typeof memberById === 'function' ? memberById(mid) : null, name = m ? memberName(m) : 'the target';
    if (window.Terrain && Terrain.mapCover && Terrain.mapCover(P.activeId, mid) === 'total') return `a wall is between ${memberLabel()} and ${name}: a spell needs a clear path`;
    const r = spellReach(sp); if (r !== null && d > r) return `${name} is ${ft(d)} away: ${sp.name} reaches ${ft(r)}`;
    return null;
  };
  // A computer-run ally brings foe e into reach of a weapon that isn't on the sheet's list (an Unarmed Strike) or of a spell,
  // the way rollAttack does for a listed weapon: it walks there when the movement covers it, else as far as it can.
  // True when the attack reaches.
  R.autoReach = (check, e) => {
    let c = check(e); if (c.ok) return true;
    if (canWalk(c.need)) { walk(e, c.walkTo); c = check(e); if (c.ok) return true; }
    else if (S.combat.active && B.myTurn() && moveLeft() > 0 && !c.gone) walk(e, c.walkTo);
    if (S.combat.active && !B.turn().rangeNoted) { B.turn().rangeNoted = true; logMsg(`🚫 ${e.name} is out of reach (${/Total Cover/.test(c.why || '') ? c.why : ft(dist(e)) + ' away'}).`); }
    B.render();
    return false;
  };
  R.autoWeaponReach = (w, e) => R.autoReach(x => weaponCheck(w, x), e);
  R.autoSpellReach = (sp, e) => R.autoReach(x => spellCheck(sp, x), e);
  // Why an armed action can't reach e (null when it can, walking first if needed).
  R.armedWhy = (armed, e) => {
    if (!armed || !e) return null;
    let c = null;
    if (armed.kind === 'weapon') { const w = S.weapons.find(x => x.id === armed.id); if (w) c = weaponCheck(w, e); }
    else if (armed.kind === 'spell') { const sp = S.spells.find(x => x.id === armed.id); if (sp) c = spellCheck(sp, e); }
    else if (armed.kind === 'spellAtk') { const d = dist(e), h = hiddenBy(P.activeId, e, e); c = d <= 120 && !h ? { ok: true } : { ok: false, need: pathNeed(e, 120, d - 120, h), why: h ? coverWhy(h) : `${ft(d)} away (spell attacks reach about 120 ft)`, walkTo: 120 }; }
    if (!c || c.ok) return null;
    // an Emanation around you (Spirit Guardians): casting doesn't walk you there; move first
    if (armed.kind === 'spell' && !/Total Cover/.test(c.why || '')) { const sp = S.spells.find(x => x.id === armed.id); if (sp && selfArea(sp)) return `${c.why}: it surrounds you, so move closer first`; }
    if (canWalk(c.need)) return null;
    const left = S.combat.active && B.myTurn() ? moveLeft() : 0;
    const cv = /Total Cover/.test(c.why);
    return `${cv ? '' : 'Out of range: '}${c.why}${cv && /card/.test(c.why) ? '' : c.need === Infinity ? '; no way to get a clear line' : left ? `; you can move ${ft(left)}${c.need > 0 ? ` and need ${ft(c.need)}` : ''}` : ''}`;
  };
  // Out of range and the movement left doesn't cover it: how far a partial move toward e would go (0 when there is none to offer).
  const armedCheck = (armed, e) => {
    if (!armed || !e) return null;
    if (armed.kind === 'weapon') { const w = S.weapons.find(x => x.id === armed.id); return w ? weaponCheck(w, e) : null; }
    if (armed.kind === 'spell') { const sp = S.spells.find(x => x.id === armed.id); return sp ? spellCheck(sp, e) : null; }
    if (armed.kind === 'spellAtk') { const d = dist(e), h = hiddenBy(P.activeId, e, e); return d <= 120 && !h ? { ok: true } : { ok: false, need: pathNeed(e, 120, d - 120, h), walkTo: 120, why: h ? coverWhy(h) : '' }; }
    return null;
  };
  R.partialFt = (armed, e) => {
    if (!S.combat.active || !B.myTurn()) return 0;
    const c = armedCheck(armed, e); if (!c || c.ok || c.gone || /Total Cover \(set on its card\)/.test(c.why || '')) return 0;   // gone: every one was thrown, walking closer won't help
    const left = moveLeft(); if (left <= 0 || !(c.need > 0) || canWalk(c.need)) return 0;
    return Math.floor(Math.min(left, c.need === Infinity ? left : c.need) / 5) * 5;
  };
  // The partial move itself: as far toward e as the movement left allows.
  R.approachArmed = (armed, e) => {
    const c = armedCheck(armed, e); if (!c || c.ok) return 0;
    const moved = walk(e, c.walkTo);
    if (moved) { const c2 = armedCheck(armed, e); if (c2 && !c2.ok) logMsg(`🚫 ${e.name} is still out of range (${ft(dist(e))} away). Dash for more movement, or attack next turn.`); }
    else logMsg(`🚫 ${memberLabel()} can't get any closer to ${e.name}.`);
    return moved;
  };
  // Walk toward foe e so that it ends `to` ft away (spends movement).
  function walk(e, to, who) {
    const d = dist(e), grid = onMap() && BattleMap.feet(e, P.activeId) !== null;
    const n = grid && terr() ? Terrain.need(P.activeId, e, Math.max(to, 5)) : Math.max(0, d - to); if (!n) return 0;
    const have = S.combat.active ? moveLeft() : Infinity;
    const step = n === Infinity ? (have === Infinity ? 0 : have) : Math.min(n, have);   // no clear way: an Auto ally still closes in as far as it can
    if (step <= 0) return 0;
    let moved = step;
    if (grid) {
      const before = reachersOf(P.activeId);
      moved = BattleMap.approach(P.activeId, e, step, to); if (!moved) return 0;
      if (!(window.Reactions && terr())) warnFrom(before, P.activeId, e);   // with js/reactions.js the Opportunity Attacks were rolled on the way
    } else {
      if (window.Reactions && Reactions.theatreLeave) Reactions.theatreLeave(e, step); else warnLeaving(e, step);
      e.dist = d - step;              // others: theatre of the mind, they stay where they were relative to you
    }
    if (S.combat.active) B.turn().move += moved;
    logMsg(`👣 ${who || memberLabel()} ${verbFor(who || memberLabel(), 'moves')} ${ft(moved)} ${dist(e) < d ? 'toward' : 'to get a clear line to'} ${e.name} (now ${ft(dist(e))} away).`);   // round a wall it can end farther away
    saveData(); return moved;
  }
  R.walk = walk;
  const memberLabel = () => ($('charName') && $('charName').value) || 'You';
  // Map: foes whose reach holds member mid now, and the warning once it has moved out of it.
  const meleeReach = x => Math.max(0, ...(x.attacks || []).map(foeReach).filter(r => !r.ranged).map(r => r.reach));
  function reachersOf(mid) { return S.enemies.filter(x => live(x) && !incap(x.conditions) && meleeReach(x) && dist(x, mid) <= meleeReach(x)); }
  function warnFrom(before, mid, except) {
    if (!S.combat.active || B.turn().disengaged) return;
    before.filter(x => x !== except && dist(x, mid) > meleeReach(x)).forEach(x => logMsg(`⚠️ Leaving ${x.name}'s reach provokes an Opportunity Attack (its Reaction, one melee attack) unless you Disengaged.`));
  }
  R.reachersOf = reachersOf; R.warnFrom = warnFrom;
  // Leaving a foe's reach without Disengage provokes an Opportunity Attack.
  function warnLeaving(toward, step) {
    if (!S.combat.active || (B.turn().disengaged)) return;
    S.enemies.filter(x => live(x) && x !== toward && !incap(x.conditions)).forEach(x => {
      const reach = Math.max(0, ...(x.attacks || []).map(foeReach).filter(r => !r.ranged).map(r => r.reach));
      if (reach && dist(x) <= reach) logMsg(`⚠️ Moving away from ${x.name} provokes an Opportunity Attack (its Reaction, one melee attack) unless you Disengaged.`);
    });
  }
  // "Close in" on a card: walk to the best reach of your melee weapons (or 5 ft).
  R.closeIn = id => {
    const e = S.enemies.find(x => String(x.id) === String(id)); if (!e) return;
    if (S.combat.active && !B.myTurn()) return logMsg('🚫 Not your turn.');
    const reach = Math.max(5, ...(window.Equip ? Equip.wielded() : S.weapons).map(weaponReach).filter(r => !r.ranged).map(r => r.reach));
    if (dist(e) <= reach) return logMsg(`${e.name} is already within reach (${ft(dist(e))}).`);
    if (S.combat.active && B.moveLeft() <= 0) return logMsg('🚫 No movement left.');
    walk(e, reach); B.render();
  };
  // "Back off": step away from every foe.
  R.backOff = n => {
    if (!n) return;
    if (onMap() && BattleMap.placed(P.activeId)) {
      const before = reachersOf(P.activeId); const moved = BattleMap.retreat(P.activeId, n);
      if (!(window.Reactions && terr())) warnFrom(before, P.activeId, null);
      if (moved < n && S.combat.active) B.turn().move -= (n - moved);   // give back what the map couldn't use
      logMsg(`👣 ${memberLabel()} ${verbFor(memberLabel(), 'backs')} off ${ft(moved)}.`); saveData(); return;
    }
    if (window.Reactions && Reactions.theatreBackOff) Reactions.theatreBackOff(n);     // rolls the Opportunity Attacks
    else if (!(B.turn().disengaged)) S.enemies.filter(x => live(x) && !incap(x.conditions)).forEach(x => {
      const reach = Math.max(0, ...(x.attacks || []).map(foeReach).filter(r => !r.ranged).map(r => r.reach));
      if (reach && dist(x) <= reach && dist(x) + n > reach) logMsg(`⚠️ Leaving ${x.name}'s reach provokes an Opportunity Attack unless you Disengaged.`);
    });
    S.enemies.forEach(x => { if (live(x)) x.dist = dist(x) + n; });
    logMsg(`👣 ${memberLabel()} ${verbFor(memberLabel(), 'backs')} off ${ft(n)}.`); saveData();
  };
  wrap('rollAttack', (o, a) => {
    const w = S.weapons.find(x => x.id === a[0]); const t = currentTarget();
    if (!w || !t || !S.enemies.includes(t)) return o(...a);
    let c = weaponCheck(w, t);
    if (!c.ok) {
      if (canWalk(c.need)) { walk(t, c.walkTo); c = weaponCheck(w, t); }
      else if (S.combat.active && B.activeAuto && B.activeAuto()) {
        // A computer-run ally: another weapon that reaches, else walk as far as it can.
        const alt = (window.Equip ? Equip.usable() : S.weapons).find(x => x !== w && weaponCheck(x, t).ok);
        if (alt) return window.rollAttack(alt.id, ...a.slice(1));
        if (c.gone) { logMsg(`🚫 ${memberLabel()} ${verbFor(memberLabel(), 'has')} no ${w.name} left in hand (thrown).`); B.render(); return { blocked: c.why }; }
        if (B.moveLeft() > 0) walk(t, c.walkTo);
        if (!B.turn().rangeNoted) { B.turn().rangeNoted = true; logMsg(`🚫 ${t.name} is out of reach (${ft(dist(t))}).`); }
        B.render();   // the walk moved the token and spent movement: show it even though no attack follows
        return { blocked: 'out of range' };
      }
    }
    if (!c.ok) { logMsg(`🚫 Can't attack ${t.name}: ${c.why}.`); B.render(); return { blocked: c.why }; }   // redraw: a walk that fell short still moved the token
    R.pending = { longRange: !!c.longRange, thrown: !!c.thrown, weapon: w };
    if (c.thrown) logMsg(`🎯 ${w.name} is thrown (${t.name} is ${ft(dist(t))} away).`);
    const logEl = $('log'), mark = logEl && logEl.lastElementChild;   // the Push check below reads only the lines this attack wrote
    let res; try { res = o(...a); } finally { R.pending = null; }
    // A thrown weapon has left the hand: one fewer until the thrown weapons are picked up (Play tab, or the hotbar).
    if (c.thrown && !(res && res.blocked)) {
      w.thrown = (parseInt(w.thrown) || 0) + 1;
      const left = typeof weaponsInHand === 'function' ? weaponsInHand(w) : 0;
      logMsg(left > 0 ? `🎯 ${left} ${w.name}${left === 1 ? '' : 's'} left in hand.` : `🎯 That was the last ${w.name} in hand. Pick the thrown weapons up after the fight (Play tab).`);
      saveData();
    }
    // Push mastery: the engine says you can push the target 10 ft; do it (drag it back if you'd rather not).
    try {
      const tail = []; for (let n = logEl && logEl.lastElementChild; n && n !== mark && tail.length < 3; n = n.previousElementSibling) tail.unshift(n.textContent);   // this attack's last three log lines
      const last = tail.join('\n');
      if (last.includes(`Push: you can push ${t.name} 10 ft`) && S.enemies.includes(t) && t.hp > 0 && t._pushedAt !== last) { t._pushedAt = last; R.push(t, 10); }
    } catch (e) {}
    return res;
  });
  // Forced movement away from the active character.
  R.push = (e, n) => {
    let moved = n;
    if (onMap() && BattleMap.feet(e, P.activeId) !== null) moved = BattleMap.pushAway(e, P.activeId, n);
    else e.dist = dist(e) + n;
    if (moved) logMsg(`↪️ ${e.name} is pushed ${ft(moved)} (now ${ft(dist(e))} away).`);
    if (moved && window.Grapple && Grapple.check) Grapple.check(e);      // pushed out of its holder's reach: the grapple ends now
    saveData(); B.render();
  };
  // Spells: walk into range first when the movement covers it.
  if (B.castPicked) {
    const orig = B.castPicked;
    B.castPicked = (...a) => {
      const armed = B.armed; const sp = armed && armed.kind === 'spell' ? S.spells.find(x => x.id === armed.id) : null;
      if (sp && armed.who === 'foes' && !selfArea(sp)) {
        const far = (armed.picked || []).map(id => S.enemies.find(x => x.id === id)).filter(Boolean).map(e => ({ e, c: spellCheck(sp, e) })).filter(x => !x.c.ok)
          .sort((x, y) => y.c.need - x.c.need)[0];
        if (far && canWalk(far.c.need)) walk(far.e, far.c.walkTo);
      }
      return orig(...a);
    };
  }
  if (B.standard) { const st = B.standard; B.standard = (k, ...r) => { const res = st(k, ...r); if (k === 'disengage') B.turn().disengaged = true; return res; }; }

  // ---------- foes ----------
  // On the map: another party member (not the target) who is up, can act and stands within 5 ft of the foe. A ranged attack roll has
  // Disadvantage with any enemy that close, not only the one it is aimed at. Off the map every hero is the same distance away.
  const otherHeroNear = (e, mid) => {
    if (!onMap() || !Array.isArray(P.members) || P.members.length < 2) return false;
    const tid = String(mid || P.activeId);
    return P.members.some(m => {
      if (String(m.id) === tid) return false;
      const f = BattleMap.feet(e, m.id); if (f === null || f === undefined || f > 5) return false;
      if (typeof memberUp === 'function' && !memberUp(m)) return false;
      const c = String(m.id) === String(P.activeId) ? S.conditions : (m.data || {}).conditions;
      return !incap(c);
    });
  };
  R.foeCtx = (e, a, mid) => {
    const r = foeReach(a), d = dist(e, mid);
    const thrown = !r.ranged && d > r.reach && r.thrown;
    const ranged = r.ranged || thrown;
    return { ranged, within5: d <= 5, hostileNearby: ranged && (d <= 5 || otherHeroNear(e, mid)), longRange: ranged && r.normal && d > r.normal };
  };
  const inRange = (e, a, mid) => { const r = foeReach(a), d = dist(e, mid); if (wallBetween(e, mid || P.activeId, e, mid)) return false; return r.ranged ? d <= r.long : (d <= r.reach || (r.thrown && d <= r.long)); };
  R.foeInRange = inRange;
  function foeSpeed(e) {
    const r = typeof enemyRestrictions === 'function' ? enemyRestrictions(e) : null;
    if (r && r.blocked && r.blocked.move) return 0;
    // A stat block's speeds: the faster of walking and flying (an Eagle: 10 ft, Fly 60 ft). A walking Speed of 0 is 0 (a fish on land
    // doesn't move); only a foe with no Speed written gets 30 ft. In a fight underwater (js/situations.js) a swimmer moves on its Swim
    // Speed (a Giant Seahorse: 5 ft on land, 40 ft in water).
    const s = foeSpeedObj(e.speed), obj = !!s && typeof s === 'object', n = v => parseInt(v) || 0;   // text ("0 ft") is read as a stat block's speeds (js/combat.js)
    const walk = obj ? (s.walk === undefined || s.walk === null ? (n(s.fly) ? 0 : 30) : n(s.walk)) : n(s) || 30;
    const swim = obj && window.Situations && Situations.underwater() ? n(s.swim) : 0;
    let base = swim || (obj ? Math.max(walk, n(s.fly)) : walk);
    // less what the rules take off its Speed (r.speed is worked out from the Speed js/combat.js enemyRestrictions gives them: foeRulesSpeed)
    const given = typeof foeRulesSpeed === 'function' ? foeRulesSpeed(e) : ((obj ? s.walk : undefined) ?? 30) || 30;
    if (r && r.speed) base = Math.max(0, base - Math.max(0, given - r.speed));
    return slowed(e, base);
  }
  // base less what slows the foe: Slow mastery, Hamstring, Frost's Chill... (speedPenalty on the foe's feature effects)
  function slowed(e, base) {
    const pen = [...(e.fxEffects || []), ...(e.effects || [])].reduce((n, x) => n + (parseInt(x.mods && x.mods.speedPenalty) || 0), 0);
    const mult = (e.effects || []).reduce((m, x) => (x.mods && x.mods.speedMult != null ? m * x.mods.speedMult : m), 1);      // Slow halves, Power Word Stun makes 0
    return Math.max(0, Math.floor((base - pen) * mult));
  }
  R.slowed = slowed;   // js/chase.js: a chase counts them too
  function foeTurn(e) {
    const key = `${S.combat.round}:${S.combat.turn}`;
    if (!e._mv || e._mv.key !== key) e._mv = { key, moved: 0, dashed: false };
    return e._mv;
  }
  // On its turn a foe walks into reach (or Dashes), or switches to an attack that reaches.
  wrap('enemyAttack', (o, a) => {
    const [id, idx, ...rest] = a;
    const e = S.enemies.find(x => x.id === id); const atk = e && e.attacks && e.attacks[idx];
    const mid = rest[0] || (typeof $ === 'function' && $(`etgt-${id}`) && $(`etgt-${id}`).value) || P.activeId;
    if (!e || !atk || e.hp <= 0 || !S.combat.active) return o(...a);
    const mine = B.currentId && String(B.currentId()) === String(e.id);
    const t = mine ? foeTurn(e) : null;
    if (t && t.dashed) return;                                    // spent its action running
    if (inRange(e, atk, mid)) return o(...a);
    if (!mine) { logMsg(`🚫 ${e.name} can't reach: ${ft(dist(e, mid))} away, ${atk.name} reaches ${ft(foeReach(atk).ranged || foeReach(atk).thrown ? foeReach(atk).long : foeReach(atk).reach)}.`); return; }
    // another attack that already reaches
    const alt = (e.attacks || []).findIndex(x => inRange(e, x, mid));
    const left = Math.max(0, foeSpeed(e) - t.moved);
    const r = foeReach(atk), d = dist(e, mid), target = r.ranged ? r.normal : r.reach;
    if (terr() && BattleMap.feet(e, mid) !== null) {
      // Walls and terrain (js/terrain.js): follow the shortest path to a square that reaches and has a clear line. Opportunity Attacks on
      // the way are rolled by js/reactions.js, which can pause for a Player character's answer, so what follows the move is a callback.
      const plan = Terrain.reachPlan(e, mid, Math.max(target, 5));
      const after = dash => spent => {
        t.moved += spent; if (dash && spent) t.dashed = true;
        if (spent) { logMsg(`👣 ${e.name} ${dash ? 'Dashes' : 'moves'} ${ft(spent)} closer (now ${ft(dist(e, mid))} away).`); saveData(); }
        if (!live(e)) { B.render(); return; }
        if (!dash) { if (inRange(e, atk, mid)) o(id, idx, ...rest); else logMsg(`🚫 ${e.name} can't find a way to reach.`); }
        else if (!spent) logMsg(`🚫 ${e.name} can't move and can't reach.`);
        else if (inRange(e, atk, mid)) logMsg(`*${e.name} used its action to Dash, so it attacks next turn.*`);
        B.render();
      };
      if (plan && plan.cost <= left) { Terrain.go(e, plan.path, after(false)); return; }
      if (alt >= 0) { logMsg(`🎯 ${e.name} can't reach with ${atk.name} and uses ${e.attacks[alt].name} instead.`); return o(id, alt, ...rest); }
      const budget = left + foeSpeed(e);
      Terrain.go(e, plan ? Terrain.cut(e, plan.path, budget) : Terrain.towardPlan(e, mid, budget), after(true));
      return;
    }
    if (d - target <= left) { step(e, d - target, t, false, mid, target); if (inRange(e, atk, mid)) return o(id, idx, ...rest); logMsg(`🚫 ${e.name} can't find a way to reach.`); return; }
    if (alt >= 0) { logMsg(`🎯 ${e.name} can't reach with ${atk.name} and uses ${e.attacks[alt].name} instead.`); return o(id, alt, ...rest); }
    // walk, then Dash with its action
    const run = Math.min(d - target, left + foeSpeed(e));
    if (run > 0) { step(e, run, t, true, mid, target); t.dashed = true; }
    else logMsg(`🚫 ${e.name} can't move and can't reach.`);
    if (dist(e, mid) <= target) logMsg(`*${e.name} used its action to Dash, so it attacks next turn.*`);
    B.render();
  });
  // A foe walks into reach of an ability (Fire Breath's cone) when the Speed it has left covers it. Off the terrain map only:
  // with walls and Opportunity Attacks in play it closes in with its attacks instead. True when it is in reach afterwards.
  R.foeApproach = (e, mid, reachFt) => {
    if (!S.combat.active || !live(e) || !B.currentId || String(B.currentId()) !== String(e.id)) return false;
    const t = foeTurn(e); if (t.dashed) return false;
    const d = dist(e, mid); if (d <= reachFt) return true;
    if (terr() && BattleMap.feet(e, mid) !== null) return false;
    const left = Math.max(0, foeSpeed(e) - t.moved); if (d - reachFt > left) return false;
    step(e, d - reachFt, t, false, mid, reachFt);
    return dist(e, mid) <= reachFt;
  };
  R.foeSpeed = foeSpeed;
  R.foeSpend = (e, n) => { if (S.combat.active) foeTurn(e).moved += n; };      // movement used without moving (standing up from Prone)
  // Off the map a foe's place is its distance from the party, so two foes are as far apart as those distances differ. On its turn foe e
  // walks to within 5 ft of foe x when the Speed it has left covers it. True when it is there.
  R.foeJoin = (e, x) => {
    const d = dist(e), need = Math.abs(dist(x) - d) - 5; if (need <= 0) return true;
    const t = foeTurn(e), away = dist(x) > d; if (t.dashed || need > foeSpeed(e) - t.moved) return false;
    if (away && P.members.some(m => memberUp(m) && d <= Reactions.memberReach(m)) && Reactions.flees(e)) return false;   // dropped, or stopped by Sentinel
    e.dist = d + (away ? need : -need); t.moved += need;
    logMsg(`👣 ${e.name} moves ${ft(need)} toward ${x.name}.`); saveData(); return true;
  };
  // A move that isn't part of its turn (a Legendary Action's "moves up to half its Speed"): up to maxFt closer.
  R.foeShift = (e, mid, reachFt, maxFt, why) => {
    if (!live(e)) return false;
    const d = dist(e, mid); if (d <= reachFt) return true;
    const need = d - reachFt; if (need > maxFt) return false;
    // on the map it walks the shortest path round walls (js/terrain.js). shortcut: an Opportunity Attack that pauses for a player's answer finishes the move after this returns, so the action is refused; fine while legendary moves are short
    const n = onMap() && BattleMap.feet(e, mid) !== null ? BattleMap.approach(e, mid, maxFt, reachFt) : (e.dist = d - need, need);
    if (n) { logMsg(`👣 ${e.name} moves ${ft(n)} closer${why ? ` (${why})` : ''} (now ${ft(dist(e, mid))} away).`); saveData(); }
    return dist(e, mid) <= reachFt;
  };
  // A stalking foe's turn (solo/dm.js): it uses its Speed to get where no hero can walk up and hit it next turn, and no farther
  // than that, so it stays as near its own range as is safe. Already there, it circles on the map without coming closer.
  R.foeStalk = e => {
    const up = P.members.filter(memberUp); if (!S.combat.active || !live(e) || !up.length) return 0;
    const t = foeTurn(e), left = Math.max(0, foeSpeed(e) - t.moved); if (!left || t.dashed) return 0;
    // a hero who isn't on screen: the sheet's speeds with magic items and a mount, or the features' Speed (Fast Movement), whichever is more
    const speed = m => { if (m.id === P.activeId) return B.speedNow(); const s = Terrain.speedsOf(m.id); return Math.max(s.walk, s.fly, (window.FX && FX.speedOf && parseInt(FX.speedOf(m.id))) || 0); };
    const safe = Math.max(...up.map(m => Reactions.memberReach(m) + speed(m))) + 5;
    const near = () => Math.min(...up.map(m => dist(e, m.id))), was = near();
    let n;
    if (onMap() && up.some(m => BattleMap.feet(e, m.id) !== null)) n = BattleMap.retreat(e, left, safe);
    else {
      n = Math.max(0, Math.min(left, safe - was)); if (!n) return 0;
      if (up.some(m => dist(e, m.id) <= Reactions.memberReach(m)) && Reactions.flees(e)) return 0;   // dropped, or stopped by Sentinel
      e.dist = was + n;
    }
    t.moved += n; if (!n || !live(e)) return n;
    const now = near();
    logMsg(`👣 ${e.name} ${now > was ? `moves ${ft(n)} away (now` : `circles ${ft(n)} (still`} ${ft(now)} away).`); saveData(); return n;
  };
  function step(e, n, t, dash, mid, stopAt) {
    if (n <= 0) return;
    if (onMap() && BattleMap.feet(e, mid || P.activeId) !== null) n = BattleMap.approach(e, mid || P.activeId, n, stopAt || 0);
    else e.dist = dist(e) - n;
    t.moved += n; if (!n) return;
    logMsg(`👣 ${e.name} ${dash ? 'Dashes' : 'moves'} ${ft(n)} closer (now ${ft(dist(e, mid))} away).`); saveData();
  }

  // ---------- new foes get a distance ----------
  wrap('startCombat', (o, a) => { S.enemies.forEach(e => { if (e.dist === undefined || e.dist === null || e.dist === '') e.dist = R.START; }); return o(...a); });
  wrap('joinCombat', (o, a) => { const e = a[0]; if (e && (e.dist === undefined || e.dist === null)) e.dist = R.START; return o(...a); });

  // ---------- the card ----------
  R.cardHTML = e => {
    if (!live(e)) return '';
    const d = dist(e);
    const fromMap = onMap() && BattleMap.feet(e, P.activeId) !== null;
    const band = d <= 5 ? 'melee' : d <= 30 ? 'near' : d <= 120 ? 'far' : 'distant';
    const reach = Math.max(5, ...(window.Equip ? Equip.wielded() : S.weapons).map(weaponReach).filter(r => !r.ranged).map(r => r.reach));
    const close = S.combat.active && B.myTurn() && d > reach && B.moveLeft() > 0 ? `<button class="mini-btn" onclick="Range.closeIn(${e.id})" title="Walk toward ${esc(e.name)} (uses movement)">👣 Close in</button>` : '';
    if (fromMap) return `<div class="bt-dist ${band}" title="Distance on the map from the active character. Drag tokens on the map to change it.">📏 <strong>${d} ft</strong> <span class="muted">map</span>${close}</div>`;
    return `<div class="bt-dist ${band}" title="Distance from the party">📏 <button class="mini-btn ghost" onclick="Range.nudge(${e.id}, -5)" title="5 ft closer">−</button><input type="number" step="5" min="0" value="${d}" onchange="Range.setDist(${e.id}, this.value)" aria-label="Distance in feet"> ft<button class="mini-btn ghost" onclick="Range.nudge(${e.id}, 5)" title="5 ft farther">+</button>${close}</div>`;
  };
})();
