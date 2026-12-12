// =====================================================================
// CLASS FEATURES AND FEATS THAT PRINTED THEIR TEXT ONLY (base-rules gap list, batch 7; SRD 5.2.1 / PHB 2024).
//   Sharpshooter      your ranged weapon attacks ignore Half and Three-Quarters Cover, and have no Disadvantage from long range
//                     or an enemy within 5 feet (js/range.js Range.pcCtx).
//   Crossbow Expert   no Disadvantage from an enemy within 5 feet when you shoot a crossbow (Loading: js/ammo.js already).
//   Potent Cantrip    (Evoker 3) your damaging cantrips deal half damage on a miss or a successful save (js/spellcast.js).
//   Mystic Arcanum    (Warlock 11) a level 6-9 spell on the sheet is cast once per Long Rest without a slot (js/spellcast.js).
//   Overchannel       (Evoker 14) armed with its bar button, your next Wizard spell of slot level 1-5 that deals damage deals the
//                     most its dice can give; used again before a Long Rest, you take 2d12 Necrotic per slot level (3d12 the
//                     time after, and so on), ignoring Resistance and Immunity.
//   Feats.has(name)   the character on screen has that feat or feature; Feats.memberHas(member, name) for anyone in the party
// Combat feats (batch 8, PHB 2024):
//   Sentinel          Guardian: a foe within 5 ft hits someone else, an Opportunity Attack against it. Halt: an Opportunity
//                     Attack hit stops its move (grid map) or its flight from the fight (js/reactions.js).
//   Polearm Master    Pole Strike: after the Attack action with a Quarterstaff, Spear or Heavy Reach weapon, a Bonus Action
//                     attack with its other end (1d4 Bludgeoning). Reactive Strike: a foe entering that reach on the grid map.
//   Great Weapon Master  Hew: after a melee critical or dropping a foe to 0 HP on your turn, one more attack with that weapon
//                     as a Bonus Action. (Its +PB damage was already in engine/features.js; a Bonus Action attack no longer gets it.)
//   Shield Master     Shield Bash: after a melee hit in the Attack action against a foe within 5 ft, Shield in hand: STR save
//                     (DC 8 + STR + PB) or Prone / pushed 5 ft, once a turn.
//   Charger           arm Charge after moving 10+ ft straight at the target: the next melee hit in the Attack action this turn
//                     deals +1d8 (the push option isn't offered).
//   Defensive Duelist holding a Finesse weapon, a melee hit that +PB AC would turn into a miss: Reaction, +PB AC against melee
//                     attacks until your next turn.
//   Speedy            Opportunity Attacks against you have Disadvantage.
//   Dual Wielder      the extra Bonus Action attack may use a non-Light melee weapon (js/equipment.js).
//   Mage Slayer       a concentrating foe you damage has Disadvantage on the save to keep Concentration.
//   Tactical Master   (Fighter 9) a bar switch swaps your weapon's mastery for Push, Sap or Slow.
// Spellcasting feats (batch 9, PHB 2024):
//   Spell Sniper      a spell's attack roll ignores Half and Three-Quarters Cover and an enemy within 5 ft; an attack spell with
//                     a range of 10+ ft reaches 60 ft farther (js/range.js spellReach).
//   Elemental Adept   your spells ignore Resistance to the chosen type, and 1s on its damage dice count as 2s (js/spellcast.js).
//   Poisoner          your Poison damage ignores Resistance (js/situations.js opts.ignoreRes).
// State: S.fx.overchannel = { armed, uses } (uses reset on a Long Rest); S.fx.feats = { tactical, charge } (charge: the turn it
// was armed for). What happened this turn (Hew, Pole Strike, Shield Bash) is kept in memory only.
// =====================================================================
(function () {
  const F = window.Feats = {};
  const bare = n => String(n || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '');
  F.has = n => {
    try { const p = window.FX && FX.profile ? FX.profile() : null; if (p && p.has && p.has(n)) return true; } catch (e) { /* no profile */ }
    return (S.feats || []).some(f => bare(typeof f === 'string' ? f : f && f.name) === n) || (S.trackers || []).some(t => bare(t.name) === n);
  };
  // ---------- Sharpshooter, Crossbow Expert ----------
  if (window.Range && Range.pcCtx) {
    const pc0 = Range.pcCtx;
    Range.pcCtx = (t, ...r) => {
      const o = pc0(t, ...r), w = Range.pending && Range.pending.weapon;
      // Spell Sniper: a spell's attack roll ignores Half and Three-Quarters Cover and an enemy within 5 ft
      if (o && !Range.pending && spellAtk > 0 && F.has('Spell Sniper')) { o.hostileNearby = false; if (o.cover === 'half' || o.cover === 'three-quarters') delete o.cover; return o; }
      if (!o || !o.ranged || !w) return o;     // a ranged attack with a weapon (thrown ones too)
      if (F.has('Sharpshooter')) { o.longRange = false; o.hostileNearby = false; if (o.cover === 'half' || o.cover === 'three-quarters') delete o.cover; }
      else if (/crossbow/i.test(w.name || '') && F.has('Crossbow Expert')) o.hostileNearby = false;
      return o;
    };
  }
  // ---------- casting a spell (Spell Sniper, Elemental Adept) ----------
  let spellAtk = 0;
  ['castSpell', 'rollSpellAttack', 'rollSpellAttackAndDamage'].forEach(n => { const o = window[n]; if (typeof o === 'function') window[n] = function (...a) { spellAtk++; try { return o.apply(this, a); } finally { spellAtk--; } }; });
  // Elemental Adept: the chosen damage types (Acid, Cold, Fire, Lightning, Thunder)
  F.adeptTypes = () => {
    if (!F.has('Elemental Adept')) return [];
    const out = [];
    try {
      const p = FX.profile(), c = p.choice && p.choice('Elemental Adept'); if (c && c.name) out.push(c.name);
      (p.feats || []).forEach(f => { if (f.name !== 'Elemental Adept') return; const ch = typeof f.choice === 'string' ? f.choice : f.choice && f.choice.name; const m = /\((\w+)\)/.exec(f.full || ''); if (ch) out.push(ch); if (m) out.push(m[1]); });
    } catch (e) { /* no profile */ }
    return [...new Set(out.map(x => String(x).toLowerCase()))];
  };
  // ... 1s on a damage die of that type count as 2s: r = rollDice's { total, text: "2d6[1,5]" }
  F.adeptOnes = (type, r) => {
    if (!r || !type || !F.adeptTypes().includes(String(type).toLowerCase())) return r;
    let n = 0;
    const text = String(r.text || '').replace(/\[([^\]]*)\]/g, (m, inner) => `[${inner.split(',').map(x => { if (x.trim() === '1') { n++; return '1→2'; } return x; }).join(',')}]`);
    return n ? Object.assign({}, r, { total: r.total + n, text: `${text} (Elemental Adept)` }) : r;
  };
  // ... and your spells ignore Resistance to it; Poisoner: your Poison damage ignores Resistance
  if (window.Situations && Situations.foeDamage) {
    const fd0 = Situations.foeDamage;
    Situations.foeDamage = (e, amount, byType, opts, ...r) => {
      try {
        const mine = !fight() || myTurn() || (window.Reactions && Reactions.inOA);
        if (mine && e && S.enemies.includes(e)) {
          const ig = [].concat((opts && opts.ignoreRes) || []);
          if (spellAtk > 0 || (opts && opts.spell)) F.adeptTypes().forEach(t => ig.push(t));
          if (F.has('Poisoner')) ig.push('poison');
          if (ig.length) opts = Object.assign({}, opts, { ignoreRes: ig });
        }
      } catch (x) { console.error('Feats.foeDamage', x); }
      return fd0(e, amount, byType, opts, ...r);
    };
  }
  // ---------- Mystic Arcanum ----------
  F.arcanum = s => { const l = spellLevelNum(s && s.level); return l >= 6 && l <= 9 && F.has('Mystic Arcanum'); };
  // ---------- Arcane Overload (Arcana Unleashed) ----------
  // Its card arms it (click again to put it away); the next damage roll of an Evocation spell adds your Proficiency Bonus
  // and spends the use. S.fx.feats.overload: armed.
  const aoCard = () => (S.trackers || []).find(t => bare(t.name) === 'Arcane Overload' && t.max > 0);
  F.cardUse = t => {
    if (bare(t.name) !== 'Arcane Overload') return false;
    const st = (S.fx || (S.fx = {})).feats || (S.fx.feats = {});
    if (!st.overload && t.used >= t.max) return false;                       // none left: the usual "no uses left" line
    st.overload = !st.overload;
    logMsg(st.overload ? `✨ **Arcane Overload** is armed: the next damage roll of an Evocation spell (Fire Bolt...) adds +${profBonus()}. The use is spent then.` : 'Arcane Overload is put away (no use spent).');
    saveData(); return true;
  };
  F.overload = i => {
    const st = S.fx && S.fx.feats, t = aoCard();
    if (!st || !st.overload || !t || t.used >= t.max || !i || String(i.school || '').toLowerCase() !== 'evocation') return 0;
    st.overload = false; t.used++; if (typeof renderTrackers === 'function') renderTrackers();
    return profBonus();
  };
  // ---------- Overchannel ----------
  const oc = () => (S.fx || (S.fx = {})).overchannel || (S.fx.overchannel = { armed: false, uses: 0 });
  let fired = 0;            // the slot level Overchannel maxed during this cast
  F.overchannel = (i, slot) => {
    if (!F.has('Overchannel') || !oc().armed || !i || !i.level || !(slot >= 1 && slot <= 5) || !(i.classes || []).includes('Wizard')) return false;
    fired = slot; return true;
  };
  F.maxRoll = (expr, crit) => {
    let total = 0; const parts = [];
    String(expr || '0').replace(/\s+/g, '').toLowerCase().split(/(?=[+-])/).forEach(p => {
      const sg = p[0] === '-' ? -1 : 1; p = p.replace(/^[+-]/, ''); if (!p) return;
      if (p.includes('d')) { const [c, n] = p.split('d'), k = (parseInt(c) || 1) * (crit ? 2 : 1), sd = parseInt(n) || 6; total += sg * k * sd; parts.push(`${sg < 0 ? '-' : ''}${k}d${sd}[max]`); }
      else { const v = parseInt(p) || 0; total += sg * v; if (v) parts.push(`${sg < 0 ? '-' : '+'}${v}`); }
    });
    return { total, text: parts.join(' ') + ' (Overchannel)' };
  };
  wrap('castSpell', function (o, a) {
    fired = 0; const res = o.apply(this, a);
    if (fired) {
      const st = oc(), lvl = fired; fired = 0; st.armed = false; st.uses = (parseInt(st.uses) || 0) + 1;
      if (st.uses > 1) {
        const r = rollDice(`${st.uses * lvl}d12`);
        logMsg(`🔥 **Overchannel** again before a Long Rest: ${r.text} = **${r.total}** Necrotic to ${$('charName').value || 'you'} (${st.uses}d12 per slot level; Resistance and Immunity don't apply).`);
        damagePlayer(r.total, 'Overchannel');
      } else logMsg('🔥 **Overchannel**: maximum damage. The first use before a Long Rest costs nothing; the next ones deal Necrotic damage to you.');
      saveData();
    }
    return res;
  });
  wrap('takeLongRest', function (o, a) { const res = o.apply(this, a); if (S.fx && S.fx.overchannel) S.fx.overchannel = { armed: false, uses: 0 }; return res; });
  // the bar button: arm it for the next spell
  if (window.SpellFX && SpellFX.extras) {
    const ex0 = SpellFX.extras;
    SpellFX.extras = t => {
      const out = ex0(t); if (!F.has('Overchannel')) return out;
      const st = oc(), next = (parseInt(st.uses) || 0) + 1;
      out.push({ id: 'fx:Overchannel', name: 'Overchannel', cost: 'free', own: true, toggle: true, on: !!st.armed, icon: '🔥',
        text: `Your next Wizard spell of slot level 1-5 that deals damage deals the most its dice can give.${next > 1 ? ` This use costs ${next}d12 Necrotic per slot level.` : ' The first use before a Long Rest costs nothing.'}`,
        run: () => { st.armed = !st.armed; logMsg(st.armed ? '🔥 Overchannel is armed for your next damage spell.' : 'Overchannel is put away.'); saveData(); return true; } });
      return out;
    };
  }
  // =================== combat feats (batch 8) ===================
  F.memberHas = (m, n) => {
    if (!m) return false;
    if (String(m.id) === String(P.activeId)) return F.has(n);
    const d = m.data || {};
    try { const p = window.FX && FX.profileFor ? FX.profileFor(d) : null; if (p && p.has && p.has(n)) return true; } catch (e) { /* no profile */ }
    return (d.feats || []).some(f => bare(typeof f === 'string' ? f : f && f.name) === n) || (d.trackers || []).some(t => bare(t.name) === n);
  };
  const fight = () => !!(S.combat && S.combat.active);
  const myTurn = () => fight() && !!(window.Battle && Battle.myTurn && Battle.myTurn());
  const who = () => ($('charName') && $('charName').value) || 'You';
  const pbOf = () => { try { return FX.profile().pb || 2; } catch (e) { return typeof profBonus === 'function' ? profBonus() : 2; } };
  const wInfo = w => { try { return SRDEngine.features.weaponInfo(w && w.name); } catch (e) { return null; } };
  const prop = (w, k) => { const wi = wInfo(w); return !!wi && (wi.props || []).some(x => x === k || x.startsWith(k + ':')); };
  const isPole = w => { const wi = wInfo(w); return !!wi && w.range !== 'ranged' && (wi.name === 'Quarterstaff' || wi.name === 'Spear' || (prop(w, 'H') && prop(w, 'R'))); };
  const fs = () => { S.fx = S.fx || {}; return S.fx.feats || (S.fx.feats = {}); };
  // whose turn, not its place in the order: a foe that falls earlier in the order shifts S.combat.turn
  const stamp = () => (fight() ? `${S.combat.round}:${window.Battle && Battle.currentId ? Battle.currentId() : S.combat.turn}:${P.activeId}` : '');
  let turn = { at: null };
  wrap('startCombat', function (o, a) { turn = { at: null }; return o.apply(this, a); });      // a new fight's Round 1 repeats the last one's turn stamps
  const T = () => { const k = stamp(); if (turn.at !== k) turn = { at: k }; return turn; };
  const foeAlive = id => { const e = S.enemies.find(x => String(x.id) === String(id)); return e && e.hp > 0 ? e : null; };
  const feetTo = (e, mid) => { let d = null; try { if (window.BattleMap && BattleMap.feet) d = BattleMap.feet(e, mid); } catch (x) { d = null; } if (d === null || d === undefined) d = window.Range && Range.dist ? Range.dist(e, mid) : 5; return d; };
  let inAction = false, bonusRun = false, pend = null;

  // the weapon row rides on its profile (the hit below needs it); Tactical Master's mastery swap
  if (window.SpellFX && SpellFX.weapon) {
    const w0 = SpellFX.weapon;
    SpellFX.weapon = (wp, w, p, ...r) => {
      wp = w0(wp, w, p, ...r);
      if (wp && w) {
        try { Object.defineProperty(wp, 'row', { value: w, enumerable: false, configurable: true }); } catch (e) { /* frozen */ }
        const tm = fs().tactical;
        if (tm && wp.mastery && wp.mastery !== tm && F.has('Tactical Master')) { wp.why = (wp.why || []).concat([`Tactical Master: ${tm} instead of ${wp.mastery}`]); wp.mastery = tm; }
      }
      return wp;
    };
  }
  // a weapon hit: Charger's die; what Hew and the kill check need
  if (window.SpellFX && SpellFX.hitParts) {
    const h0 = SpellFX.hitParts;
    SpellFX.hitParts = (foe, crit, wp, ...r) => {
      const out = h0(foe, crit, wp, ...r);
      if (!wp || !foe) return out;                                   // a spell attack
      const melee = !wp.ranged, t = myTurn() ? T() : null;
      pend = { e: foe, w: wp.row || null, melee };
      if (t && melee && crit && !bonusRun && wp.row && F.has('Great Weapon Master')) t.hew = t.hew || { w: wp.row, why: 'a Critical Hit' };
      const f = fs();
      if (t && melee && inAction && f.charge && f.charge === stamp() && !t.charged && F.has('Charger')) {
        t.charged = true; f.charge = null;
        const d = rollDice('1d8', !!crit); out.push({ amount: d.total, type: String(wp.dmgType || '').toLowerCase(), text: `${d.text} (Charger)` });
      }
      return out;
    };
  }
  // a weapon hit that drops a foe to 0 HP on your turn: Hew
  wrap('damageEnemy', function (o, a) {
    const e = a[0], p = pend, was = e ? e.hp : 0; pend = null;
    const res = o.apply(this, a);
    if (p && e && p.e && String(p.e.id) === String(e.id) && p.melee && p.w && was > 0 && e.hp <= 0 && !bonusRun && myTurn() && F.has('Great Weapon Master')) { const t = T(); t.hew = t.hew || { w: p.w, why: `${e.name} dropped to 0 HP` }; }
    return res;
  });
  // a new fight starts with nothing left over from the last one (its round 1 and first combatant can match the old stamp)
  ['startCombat', 'endCombat'].forEach(n => wrap(n, function (o, a) { turn = { at: null }; const f = fs(); f.charge = null; return o.apply(this, a); }));
  // an attack from the sheet or the bar (the Attack action): Pole Strike, Shield Bash
  wrap('rollAttack', function (o, a) {
    const w = (S.weapons || []).find(x => String(x.id) === String(a[0]));
    const extra = !!(window.Equip && Equip.bonusAttack && !Equip.nickAttack), act = myTurn() && !extra;
    const tgt = typeof currentTarget === 'function' ? currentTarget() : null;
    const before = window.Battle && Battle.turn && fight() ? JSON.stringify([Battle.turn().action, Battle.turn().attacks, Battle.turn().haste]) : '';
    inAction = act;
    let res; try { res = o.apply(this, a); } finally { inAction = false; }
    if (act && w && res && !res.blocked && before !== JSON.stringify([Battle.turn().action, Battle.turn().attacks, Battle.turn().haste])) {
      const t = T();
      if (isPole(w) && F.has('Polearm Master')) t.pole = w;
      if (res.hit && w.range !== 'ranged' && tgt && tgt.hp > 0 && S.shield && !t.bashed && F.has('Shield Master') && feetTo(tgt, P.activeId) <= 5) t.bash = tgt.id;
    }
    return res;
  });
  // a Bonus Action attack from a feat (Hew, Pole Strike)
  function bonusAttack(w, label, alter) {
    const tgt = typeof currentTarget === 'function' ? currentTarget() : null;
    if (!tgt) { logMsg(`🚫 ${label}: pick a target first.`); return false; }
    logMsg(`🌀 **${label}**: ${who()} ${verbFor(who(), 'attacks')} ${tgt.name} with the ${w.name} as a Bonus Action.`);
    bonusRun = true;
    try { return FX.attackWith(alter ? Object.assign({}, w, alter) : w, { target: tgt, keepTurn: true, bonusAttack: true }); } finally { bonusRun = false; }
  }
  const atkWhy = () => { const tgt = typeof currentTarget === 'function' ? currentTarget() : null; if (!tgt || !(tgt.hp > 0)) return 'Pick a target'; return (typeof pcAttackBlock === 'function' && pcAttackBlock(tgt.id)) || null; };
  // the bar buttons
  if (window.SpellFX && SpellFX.extras) {
    const ex1 = SpellFX.extras;
    SpellFX.extras = tg => {
      const out = ex1(tg);
      try {
        const t = myTurn() ? T() : {}, f = fs();
        if (t.hew && !t.hewUsed && F.has('Great Weapon Master')) out.push({ id: 'fx:Hew', name: 'Hew', cost: 'bonus', own: true, icon: '🪓', why: atkWhy(),
          text: `Great Weapon Master (${t.hew.why}): one more attack with the ${t.hew.w.name} as a Bonus Action.`,
          run: () => { t.hewUsed = true; return bonusAttack(t.hew.w, 'Hew (Great Weapon Master)'); } });
        if (t.pole && !t.poleUsed && F.has('Polearm Master')) out.push({ id: 'fx:Pole Strike', name: 'Pole Strike', cost: 'bonus', own: true, icon: '🔱', why: atkWhy(),
          text: `Polearm Master: a Bonus Action attack with the other end of the ${t.pole.name}: 1d4 Bludgeoning, the same attack bonus.`,
          run: () => { t.poleUsed = true; return bonusAttack(t.pole, 'Pole Strike (Polearm Master)', { dmgDice: '1d4', dmgType: 'Bludgeoning' }); } });
        const be = t.bash && !t.bashed ? foeAlive(t.bash) : null;
        if (be && S.shield && F.has('Shield Master')) ['Prone', 'Push 5 ft'].forEach(k => out.push({ id: `fx:Shield Bash ${k}`, name: `Shield Bash: ${k}`, cost: 'free', own: true, icon: '🛡️',
          text: `Shield Master: bash ${be.name} with your Shield. STR save (DC ${8 + (typeof abilMod === 'function' ? abilMod('str') : 0) + pbOf()}) or it is ${k === 'Prone' ? 'knocked Prone' : 'pushed 5 ft away'}. Once a turn.`,
          run: () => shieldBash(be, k === 'Prone', t) }));
        if (F.has('Charger') && fight()) out.push({ id: 'fx:Charge', name: 'Charge', cost: 'free', own: true, toggle: true, on: f.charge === stamp(), icon: '🐂', why: !myTurn() ? 'Not your turn' : t.charged ? 'Already used this turn' : null,
          text: 'Charger: after you move 10+ ft in a straight line toward the target, your next melee hit with the Attack action this turn deals +1d8 damage (once a turn).',
          run: () => { f.charge = f.charge === stamp() ? null : stamp(); logMsg(f.charge ? `🐂 ${who()} ${verbFor(who(), 'charges')}: the next melee hit this turn deals +1d8 (Charger).` : 'Charge is put away.'); saveData(); return true; } });
        if (F.has('Tactical Master')) { const cur = f.tactical || null, next = { null: 'Push', Push: 'Sap', Sap: 'Slow', Slow: null }[cur];
          out.push({ id: 'fx:Tactical Master', name: `Tactical Master: ${cur || 'off'}`, cost: 'free', own: true, toggle: true, on: !!cur, icon: '🎯',
            text: `Your weapon attacks use ${cur ? `the ${cur} mastery instead of the weapon's own` : "the weapon's own mastery"}. Click for ${next ? next : "the weapon's own"}.`,
            run: () => { f.tactical = next; logMsg(`🎯 Tactical Master: ${next ? `your weapon attacks use **${next}** instead of their own mastery.` : 'back to each weapon\'s own mastery.'}`); saveData(); return true; } }); }
      } catch (e) { console.error('Feats.extras', e); }
      return out;
    };
  }
  function shieldBash(e, prone, t) {
    if (t.bashed) return false; t.bashed = true;
    const dc = 8 + (typeof abilMod === 'function' ? abilMod('str') : 0) + pbOf(), h = FX.host();
    logMsg(`🛡️ **Shield Bash** (Shield Master): ${who()} ${verbFor(who(), 'bashes')} ${e.name}.`);
    if (!h.save({ id: e.id }, 'str', dc, 'Shield Bash')) { if (prone) h.cond({ id: e.id }, 'prone', true, { source: P.activeId }); else h.push({ id: e.id }, 5); }
    if (typeof renderEnemies === 'function') renderEnemies(); saveData();
    return true;
  }

  // ---------- Defensive Duelist (after the Shield spell is weighed) ----------
  if (window.Reactions && Reactions.onHit) {
    const oh0 = Reactions.onHit;
    Reactions.onHit = ctx => {
      const r = oh0(ctx); if (r) return r;
      try {
        // Glorious Defense (Oath of Glory, level 15): + CHA modifier to AC against this one attack; if it then misses, one weapon attack back
        const gd = fight() && FX.reactionFree() && (S.trackers || []).find(t => t.name === 'Glorious Defense' && t.max - (parseInt(t.used) || 0) > 0 && FX.handles(t));
        if (gd) {
          const cha = Math.max(1, abilMod('cha')), m = memberById(P.activeId);
          if (ctx.total < ctx.ac + cha && (Reactions.auto(m) || Reactions.ask(`${ctx.foe.name}'s ${ctx.attack.name} hits ${who()} (${ctx.total} vs AC ${ctx.ac}).\n\nGlorious Defense: use the Reaction for +${cha} AC against this attack? It turns the hit into a miss, and ${who()} can strike back.`, 'Reaction features'))) {
            FX.useReaction(); gd.used = (parseInt(gd.used) || 0) + 1;
            Spells.addEffect(P.activeId, { name: 'Glorious Defense', mods: { acBonus: cha }, source: P.activeId, rounds: 1 });
            const foe = ctx.foe;
            return { line: `🛡️ ${who()}: **Glorious Defense**, +${cha} AC against this attack (${gd.max - gd.used}/${gd.max} left).`, after(hit) {
              S.effects = (S.effects || []).filter(x => x.name !== 'Glorious Defense'); if (window.FX && FX.invalidate) FX.invalidate();
              if (!hit && foe && foe.hp > 0 && FX.strikeBack) setTimeout(() => FX.strikeBack(foe, 'Glorious Defense'), 0);
            } };
          }
        }
        if (!fight() || !F.has('Defensive Duelist') || !FX.reactionFree()) return null;
        const ranged = window.Range && Range.foeCtx ? !!Range.foeCtx(ctx.foe, ctx.attack).ranged : ctx.attack.kind === 'ranged';
        const pb = pbOf(); if (ranged || ctx.total >= ctx.ac + pb) return null;
        const held = (window.Equip && Equip.wielded ? Equip.wielded() : S.weapons || []).find(w => prop(w, 'F') && (typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0));
        if (!held) return null;
        const m = memberById(P.activeId);
        if (!Reactions.auto(m) && !Reactions.ask(`${ctx.foe.name}'s ${ctx.attack.name} hits ${who()} (${ctx.total} vs AC ${ctx.ac}).\n\nDefensive Duelist: use the Reaction for +${pb} AC against melee attacks until the start of ${whose(who())} next turn? It turns this hit into a miss.`, 'Reaction features')) return null;
        FX.useReaction();
        Spells.addEffect(P.activeId, { name: 'Defensive Duelist', mods: { acBonus: pb }, source: P.activeId, rounds: 1, meleeOnly: true });
        return { line: `🤺 ${who()} ${verbFor(who(), 'parries')} with the ${held.name}: **Defensive Duelist**, +${pb} AC against melee attacks until the start of the next turn.` };
      } catch (e) { console.error('Feats.onHit', e); return null; }
    };
  }
  // its AC only counts against melee attacks
  if (window.ItemFX && ItemFX.defense) {
    const d0 = ItemFX.defense;
    ItemFX.defense = (e, a, ranged, ...r) => {
      const out = d0(e, a, ranged, ...r);
      const dd = ranged && (S.effects || []).find(x => x.name === 'Defensive Duelist' && x.meleeOnly);
      if (dd && out) { const n = parseInt(dd.mods && dd.mods.acBonus) || 0; out.ac = (out.ac || 0) - n; out.acWhy = [out.acWhy, `Defensive Duelist -${n}: melee only`].filter(Boolean).join(', '); }
      return out;
    };
  }
  // ---------- Speedy: Opportunity Attacks against you have Disadvantage ----------
  if (window.FX && FX.defenseReasons) {
    const dr0 = FX.defenseReasons;
    FX.defenseReasons = (e, ...r) => {
      const out = dr0(e, ...r);
      if (out && window.Reactions && Reactions.inOA && !Reactions.riposte && F.has('Speedy')) out.dis = (out.dis || []).concat(['Speedy']);
      return out;
    };
  }
  // ---------- Sentinel (Guardian): a foe next to you hits someone else ----------
  let guard = null;
  if (window.FX && FX.incoming) {
    const in0 = FX.incoming;
    FX.incoming = (typed, ctx, ...r) => {
      if (ctx && ctx.attack && ctx.source && S.enemies.includes(ctx.source)) guard = { e: ctx.source, victim: String(P.activeId) };
      return in0(typed, ctx, ...r);
    };
  }
  wrap('enemyAttack', function (o, a) {
    const outer = guard; guard = null;
    const res = o.apply(this, a);
    const g = guard; guard = outer;
    if (g && fight() && window.Reactions && Reactions.pcStrike && g.e.hp > 0) {
      const victim = memberById(g.victim), vname = victim && typeof memberName === 'function' ? memberName(victim) : 'an ally';
      for (const m of P.members) {
        if (String(m.id) === g.victim || !(g.e.hp > 0) || !F.memberHas(m, 'Sentinel')) continue;
        const d = feetTo(g.e, m.id); if (!(d <= 5)) continue;
        Reactions.pcStrike(m, g.e, d, { why: `hits ${vname}`, title: 'Opportunity Attack (Sentinel)' });
      }
    }
    return res;
  });
  // ---------- Polearm Master (Reactive Strike): a foe enters your reach on the grid map ----------
  if (window.Reactions) {
    Reactions.entering = (key, from, to, gapAt) => {
      if (!fight() || typeof key !== 'string' || !key.startsWith('e:')) return false;
      const e = S.enemies.find(x => 'e:' + x.id === key); if (!e || !(e.hp > 0)) return false;
      for (const m of P.members) {
        if (!F.memberHas(m, 'Polearm Master')) continue;
        const ws = String(m.id) === String(P.activeId) ? S.weapons || [] : (m.data || {}).weapons || [];
        const reach = Math.max(0, ...ws.filter(w => w && isPole(w) && (String(m.id) !== String(P.activeId) || typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0)).map(w => (Range.weaponReach(w) || {}).reach || 5));
        if (!reach) continue;
        const b = gapAt(String(m.id), from), af = gapAt(String(m.id), to);
        if (!(b > reach && af <= reach)) continue;
        if (window.Terrain && Terrain.total && Terrain.total(String(m.id), key)) continue;
        const name = typeof memberName === 'function' ? memberName(m) : 'your character';
        if (Reactions.pcStrike(m, e, af, { why: `enters ${name}'s reach`, title: 'Reactive Strike (Polearm Master)', oa: false, weapons: l => l.filter(x => isPole(x.w)) })) return true;
      }
      return false;
    };
  }
  // ---------- Mage Slayer (Concentration Breaker) ----------
  if (window.Spells && Spells.enemySave) {
    const es0 = Spells.enemySave;
    Spells.enemySave = function (e, abil, dc, kind, spell, ...r) {
      const yes = e && e.conc && abil === 'con' && kind === 'damage' && spell === false && (!fight() || myTurn() || (window.Reactions && Reactions.inOA)) && F.has('Mage Slayer');
      if (!yes) return es0.call(this, e, abil, dc, kind, spell, ...r);
      e.effects = (e.effects || []).concat([{ name: 'Mage Slayer', mods: { disSaves: ['con'] }, source: P.activeId, rounds: 0 }]);
      try { return es0.call(this, e, abil, dc, kind, spell, ...r); } finally { e.effects = e.effects.filter(x => !(x.name === 'Mage Slayer' && x.rounds === 0)); }
    };
  }
})();
