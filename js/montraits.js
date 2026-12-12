// =====================================================================
// MONSTER TRAITS AND REACTIONS IN THE FIGHT (base-rules gap list, priority 4).
// js/monsters.js reads them from the stat block (Monsters.traitsOf); this file hooks them into the damage and attack code,
// which loads after js/monsters.js:
//   Undead Fortitude       damage that drops it to 0: a Constitution save, DC 5 + the damage taken, keeps it at 1 HP,
//                          unless the damage is Radiant or from a Critical Hit
//   Acid/Fire/Lightning    damage of that type heals it instead (it takes none of it when its text says so)
//   Absorption
//   Corrosive Form         a hero who hits it with a melee weapon attack takes its Acid damage (the weapon's -1 is by hand)
//   Split (reaction)       a Black Pudding of Large or Medium size with 10+ HP that becomes Bloodied or takes Lightning or
//                          Slashing damage splits in two, each one size smaller with half the Hit Points
//   Deflect Missile        a ranged weapon hit: its Reaction (Recharge 5-6) cuts the Bludgeoning, Piercing or Slashing
//   (reaction)             damage by 1d10 + 6; when that leaves none, the force goes back at the attacker (a DEX save)
//   Redirect Attack        a hero's weapon attack on it: its Reaction swaps it with a Small or Medium ally within 5 feet,
//   (reaction)             who becomes the target (a spell attack is not redirected)
//   Berserk                an Auto monster that went berserk attacks the nearest hero (js/monsters.js rolls the d6)
// A hero's lowered Hit Point maximum (Life Drain: js/monsters.js) comes back with a Long Rest here.
// =====================================================================
(function () {
  if (!window.Monsters || !Monsters.traitsOf) return;
  const MT = window.MonsterTraits = {};
  const T = e => Monsters.traitsOf(e);
  const live = e => e && e.hp > 0 && !e.gone && !e.fled;
  const lc = s => String(s || '').toLowerCase();
  const incap = e => INCAP_CONDITIONS.some(k => isOn((e.conditions || {})[k]));
  const canReact = e => live(e) && !e.reacted && !incap(e) && S.combat && S.combat.active;
  const soon = fn => setTimeout(() => { try { fn(); } catch (x) { console.error('MonsterTraits', x); } }, 0);   // after the blow is logged
  const later = fn => Promise.resolve().then(fn);                                                                 // the end of this blow
  const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
  const sizeOf = e => { const s = lc(e.sizeNow || (Monsters.def(e) || {}).size || 'medium'); let i = -1; SIZES.forEach((n, k) => { if (s.includes(n)) i = Math.max(i, k); }); return i < 0 ? 2 : i; };
  const gap = (a, b) => { try { if (window.BattleMap && BattleMap.active() && BattleMap.placed(a) && BattleMap.placed(b)) { const d = BattleMap.between(a, b); return isFinite(d) ? d : null; } } catch (x) {} return null; };
  const BPS = ['bludgeoning', 'piercing', 'slashing'];

  // ---------- what the blow on a foe is: its damage types, a Critical Hit ----------
  // Set while one blow is worked out (SpellFX.hitParts, then Situations.foeDamage, then damageEnemy), cleared right after.
  function mark(e, k, v) { e[k] = v; later(() => { delete e[k]; }); }
  if (window.SpellFX && SpellFX.hitParts) {
    const hp0 = SpellFX.hitParts;
    SpellFX.hitParts = function (foe, crit, wp, ...r) {
      const out = hp0.call(this, foe, crit, wp, ...r);
      try {
        if (foe && S.enemies.includes(foe)) {
          if (crit) mark(foe, '_crit', true);
          const t = T(foe), me = P.activeId;
          // Corrosive Form: a melee weapon hit (wp is set for a weapon; a spell attack passes none)
          if (t && t.corrosive && wp && !wp.ranged) soon(() => corrode(foe, t.corrosive, me, wp));
          // Deflect Missile: a ranged weapon hit
          if (t && t.deflect && wp && wp.ranged && canReact(foe) && (foe.uses || {})[t.deflect.name] !== 'spent') mark(foe, '_deflect', { by: me });
        }
      } catch (x) { console.error('MonsterTraits.hitParts', x); }
      return out;
    };
  }
  function corrode(e, c, mid, wp) {
    const m = memberById(mid); if (!m || !memberUp(m)) return;
    asMember(m.id, () => {
      const r = foeDice(c.dice), inc = window.FX && FX.incoming ? FX.incoming([{ amount: r.total, type: c.type }], { attack: false, source: e }) : null, take = inc ? inc.total : r.total;
      logMsg(`🧪 **${e.name}: ${c.name}**: ${memberName(m)} hit it in melee and takes ${r.text} = ${r.total} ${c.type}${take !== r.total ? ` (**${take}**${inc && inc.notes.length ? `: ${inc.notes.join('; ')}` : ''})` : ''}.` +
        (/nonmagical weapon/i.test(c.text) && !/\+\d/.test(String((wp && wp.name) || '')) ? `\n📜 *By hand: a nonmagical weapon takes a cumulative −1 to attack rolls; nonmagical ammunition is destroyed.*` : ''));
      if (take > 0) damagePlayer(take, `${e.name}'s ${c.name}`);
    });
    if (window.FX && FX.flushAfter) FX.flushAfter();
    if (window.Battle && Battle.render) Battle.render();
  }

  // ---------- damage of a known type: absorption, Deflect Missile ----------
  if (window.Situations && Situations.foeDamage) {
    const fd0 = Situations.foeDamage;
    Situations.foeDamage = function (e, amount, byType, opts, ...r) {
      const res = fd0.call(this, e, amount, byType, opts, ...r);
      try {
        if (!e || !S.enemies.includes(e)) return res;
        const n = Math.max(0, parseInt(amount) || 0);
        const raw = {}; if (typeof byType === 'string') raw[lc(byType)] = n; else Object.keys(byType || {}).forEach(k => { const v = Math.max(0, parseInt(byType[k]) || 0); if (v) raw[lc(k)] = (raw[lc(k)] || 0) + v; });
        const sum = Object.keys(raw).reduce((s, k) => s + raw[k], 0), share = k => (sum > n && sum ? Math.floor(raw[k] * n / sum) : raw[k] || 0);
        mark(e, '_typed', Object.keys(raw).filter(k => raw[k] > 0));
        const t = T(e); if (!t) return res;
        const notes = [];
        const after = k => (res.byType && res.byType[k] !== undefined ? res.byType[k] : share(k));
        t.absorb.forEach(a => {
          const got = share(a.type); if (!got) return;
          const dealt = after(a.type);
          if (dealt > 0) { res.amount = Math.max(0, res.amount - dealt); if (res.byType) res.byType[a.type] = 0; }   // the heal replaces the damage
          const heal = Math.min(got, e.maxHp - e.hp); e.hp += heal;
          notes.push(`${a.name}: the ${got} ${a.type} heals it instead (+${heal} HP)`);
        });
        const dm = e._deflect;
        if (dm && t.deflect && canReact(e)) {
          const bps = BPS.reduce((s, k) => s + after(k), 0);
          if (bps > 0) {
            delete e._deflect;
            const rr = foeDice(t.deflect.dice), cut = Math.min(rr.total, bps);
            res.amount = Math.max(0, res.amount - cut); e.reacted = true; if (t.deflect.recharge) { e.uses = e.uses || {}; e.uses[t.deflect.name] = 'spent'; }
            notes.push(`${t.deflect.name} (its Reaction): ${rr.text} = ${rr.total} off the ${BPS.filter(k => after(k) > 0).join('/')} damage`);
            if (cut >= bps && t.deflect.ab && Monsters.useTrait) soon(() => { const m = memberById(dm.by); if (m && memberUp(m) && live(e) && (!Monsters.inRange || Monsters.inRange(e, t.deflect.ab, m.id))) { logMsg(`↩️ ${e.name} turns the missile back with **${t.deflect.name}**.`); Monsters.useTrait(e, t.deflect.ab, [m.id]); } });
          }
        }
        if (notes.length) res.note = [res.note, notes.join('; ')].filter(Boolean).join('; ');
      } catch (x) { console.error('MonsterTraits.foeDamage', x); }
      return res;
    };
  }

  // ---------- dropping to 0: Undead Fortitude; Split after the damage ----------
  const od = window.damageEnemy;
  if (typeof od === 'function') window.damageEnemy = function (e, amount, ...rest) {
    let saved = '';
    try {
      const t = e && S.enemies.includes(e) ? T(e) : null, hp = parseInt(e && e.hp) || 0, n = Math.max(0, parseInt(amount) || 0);
      const half = n > 0 && (e && e.effects || []).some(x => x && x.mods && [].concat(x.mods.resist || []).includes('all'));
      const took = half ? Math.floor(n / 2) : n;
      if (t && t.fort && hp > 0 && took >= hp) {
        const why = t.fort.radiant && (e._typed || []).includes('radiant') ? 'the damage is Radiant' : t.fort.crit && e._crit ? 'it was a Critical Hit' : '';
        if (why) saved = `\n*${t.fort.name}: no save, ${why}.*`;
        else if (window.Spells && Spells.enemySave) {
          const dc = t.fort.dc + took, sv = Spells.enemySave(e, 'con', dc, 'damage', false);
          saved = `\n🧟 **${t.fort.name}** (DC ${dc}): ${sv.line.replace(/^🎯 /, '')}`;
          if (sv.ok) { amount = half ? 2 * (hp - 1) : hp - 1; saved += `\n${e.name} **drops to 1 Hit Point instead**.`; }
        }
      }
    } catch (x) { console.error('MonsterTraits.fortitude', x); }
    const before = parseInt(e && e.hp) || 0, wasBloodied = e && before * 2 <= e.maxHp;
    const res = od.call(this, e, amount, ...rest);
    try { const t = e && S.enemies.includes(e) ? T(e) : null; if (t && t.split) splitCheck(e, t.split, before, wasBloodied); } catch (x) { console.error('MonsterTraits.split', x); }
    return saved ? `${res}${saved}` : res;
  };
  function splitCheck(e, sp, before, wasBloodied) {
    if (!live(e) || !canReact(e) || sizeOf(e) < 2 || sizeOf(e) > 3 || e.hp < sp.hp) return;
    // "subjected to" Lightning or Slashing damage: it splits even when it is immune to it
    const typed = (e._typed || []).filter(k => sp.types.includes(k)), bloodied = !wasBloodied && e.hp < before && e.hp * 2 <= e.maxHp;
    if (!typed.length && !bloodied) return;
    soon(() => split(e, sp, typed.length ? `${typed.map(k => k[0].toUpperCase() + k.slice(1)).join(' and ')} damage` : 'it became Bloodied'));
  }
  function split(e, sp, why) {
    if (!live(e) || e.reacted || e.hp < sp.hp || !S.combat.active) return;
    const half = Math.floor(e.hp / 2); if (half < 1) return;
    const size = SIZES[sizeOf(e) - 1]; e.reacted = true;
    const base = String(e.name).replace(/ \(split\)( \d+)?$/, '');      // a twin's twin is "(split) 3", not "(split) 2 (split)"
    const twin = JSON.parse(JSON.stringify(e)); twin.id = newId(); twin.name = typeof freeFoeNames === 'function' ? freeFoeNames(`${base} (split)`)[0] : `${base} (split)`; delete twin.reacted; delete twin.conc; delete twin._typed; delete twin._crit; delete twin._deflect;
    [e, twin].forEach(x => { x.hp = half; x.maxHp = half; x.sizeNow = size[0].toUpperCase() + size.slice(1); });
    S.enemies.push(twin);
    const cur = S.combat.order[S.combat.turn], at = S.combat.order.findIndex(o => o.id === e.id);
    S.combat.order.splice(at < 0 ? S.combat.order.length : at + 1, 0, { id: twin.id, init: e.init });
    S.combat.turn = Math.max(0, S.combat.order.indexOf(cur));
    logMsg(`🫧 **${e.name}: ${sp.name}** (its Reaction, ${why}): it splits in two **${twin.sizeNow}** puddings with **${half} HP** each. The new one acts on the same Initiative.${window.BattleMap && BattleMap.active() ? ' Place its token next to the first.' : ''}`);
    try { if (window.BattleMap && BattleMap.settle) BattleMap.settle(); } catch (x) {}
    saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (window.Battle && Battle.render) Battle.render();
  }

  // ---------- Redirect Attack: a hero's weapon attack on it, after the checks that it can be made (js/features-ui.js attackWith) ----------
  MT.redirect = e => { try { return redirect(e); } catch (x) { console.error('MonsterTraits.redirect', x); return null; } };
  function redirect(e) {
    const t = e && S.enemies.includes(e) ? T(e) : null; if (!t || !t.redirect || !canReact(e)) return null;
    // shortcut: without the map, an ally at the same distance (within 5 ft of it) counts as next to it
    const near = x => { const g = gap(e, x); if (g !== null) return g <= 5; return Math.abs((window.Range ? Range.dist(x) : 0) - (window.Range ? Range.dist(e) : 0)) <= 5; };
    const ally = S.enemies.filter(x => x !== e && live(x) && [1, 2].includes(sizeOf(x)) && near(x)).sort((x, y) => y.hp - x.hp)[0];
    if (!ally) return null;
    e.reacted = true;
    try {
      if (window.BattleMap && BattleMap.active() && BattleMap.placed(e) && BattleMap.placed(ally)) { const tk = BattleMap._.tokens(), ka = BattleMap._.keyOf(e), kb = BattleMap._.keyOf(ally); const p = tk[ka]; tk[ka] = tk[kb]; tk[kb] = p; BattleMap._.save(); BattleMap.update(); }
      else { const d = e.dist; e.dist = ally.dist; ally.dist = d; }
    } catch (x) { console.warn(x); }
    if (S.targetId === e.id) S.targetId = ally.id;
    logMsg(`↩️ *${e.name} uses its Reaction, **${t.redirect.name}**: it swaps places with ${ally.name}, who becomes the target.*`);
    return ally;
  }

  // ---------- Berserk: an Auto monster goes for the nearest hero ----------
  if (window.Grapple && Grapple.targetsFor) {
    const tf = Grapple.targetsFor;
    Grapple.targetsFor = function (e, members, ...r) {
      const out = tf.call(this, e, members, ...r);
      try {
        if (e && e.berserk && (out || []).length > 1 && window.Range) { const d = m => Range.dist(e, m.id); const min = Math.min(...out.map(d)); return out.filter(m => d(m) === min).slice(0, 1); }
      } catch (x) { console.error('MonsterTraits.berserk', x); }
      return out;
    };
  }

  // ---------- a lowered Hit Point maximum comes back with a Long Rest ----------
  const lr = window.takeLongRest;
  if (typeof lr === 'function') window.takeLongRest = function (...a) {
    try {
      const n = parseInt(S.fx && S.fx.drained) || 0;
      if (n > 0) { const mx = $('charMaxHP'); mx.value = (parseInt(mx.value) || 0) + n; delete S.fx.drained; logMsg(`💗 ${$('charName').value || 'You'}: the Hit Point maximum is back to normal (+${n}).`); }
    } catch (x) { console.error('MonsterTraits.longRest', x); }
    return lr.apply(this, a);
  };
  MT.loaded = true;
})();
