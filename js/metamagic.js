// =====================================================================
// METAMAGIC (SRD 5.2.1 Sorcerer, levels 2, 10 and 17). The options picked at Sync (S.choices.Metamagic) are buttons on the
// action bar (Free). A click arms one; the next spell you cast uses it and spends its Sorcery Points (Font of Magic). Armed
// options that don't fit the spell are refused before anything is spent. One option per spell, two while Innate Sorcery is
// active from level 7 (Sorcery Incarnate); Empowered and Seeking go on top of another. Arcane Apotheosis (level 20): while
// Innate Sorcery is active, one option a turn costs no points.
//   Careful (1)     up to your CHA modifier (min 1) party members in the spell's area succeed on its save and take no
//                   damage from it (js/areas.js).
//   Distant (1)     range doubled; Touch becomes 30 ft (js/range.js spellReach).
//   Empowered (1)   reroll up to your CHA modifier (min 1) of the damage dice; the lowest rolls below the die's average are
//                   rerolled (js/spellcast.js rollDamage).
//   Extended (1)    the duration doubles (Concentration and timed effects of this cast); Advantage on its Concentration saves.
//   Heightened (2)  the first foe that saves against it has Disadvantage on that save.
//   Quickened (2)   an Action spell is cast as a Bonus Action; not after a level 1+ spell this turn, and no level 1+ spell after it.
//   Seeking (1)     a missed spell attack is rerolled once; the point is spent only then.
//   Subtle (1)      no Verbal or Somatic components (nor Material without a cost): it works in Silence and doesn't reveal a hidden caster.
//   Transmuted (1)  Acid, Cold, Fire, Lightning, Poison or Thunder damage becomes another of those types (asked when armed).
//   Twinned (1)     a spell that targets one more creature per slot level above its own counts as one level higher for that.
//   Metamagic.bar()   the bar buttons      Metamagic.on(name)   armed?      Metamagic.toggle(name)
// =====================================================================
(function () {
  const M = window.Metamagic = {};
  const COST = { 'Careful Spell': 1, 'Distant Spell': 1, 'Empowered Spell': 1, 'Extended Spell': 1, 'Heightened Spell': 2, 'Quickened Spell': 2, 'Seeking Spell': 1, 'Subtle Spell': 1, 'Transmuted Spell': 1, 'Twinned Spell': 1 };
  const EXTRA = ['Empowered Spell', 'Seeking Spell'];          // usable on top of another option
  const TYPES = ['Acid', 'Cold', 'Fire', 'Lightning', 'Poison', 'Thunder'];
  M.TYPES = TYPES; M.COST = COST;
  const who = () => ($('charName') && $('charName').value) || 'You';
  let armed = { id: null, set: new Set(), type: null };         // armed for one character (P.activeId)
  const mine = () => (armed.id === P.activeId ? armed.set : new Set());
  M.on = name => mine().has(name);
  M.transmuteTo = () => (M.on('Transmuted Spell') ? armed.type : null);
  const known = () => [].concat((S.choices || {}).Metamagic || []).filter(n => COST[n]);
  const pool = () => (typeof findTracker === 'function' ? findTracker('Font of Magic') : null);
  const points = () => { const t = pool(); return t ? Math.max(0, (parseInt(t.max) || 0) - (parseInt(t.used) || 0)) : 0; };
  const prof = () => { try { return FX.profile(); } catch (e) { return null; } };
  const sorcLv = () => { const p = prof(); return p ? (p.classLevel ? p.classLevel('Sorcerer') : 0) : 0; };
  const innate = () => !!(S.trackers || []).find(t => /^Innate Sorcery/.test(t.name) && t.isToggledOn);
  const chaMod = () => Math.max(1, typeof abilMod === 'function' ? abilMod('cha') : 1);
  const inCombat = () => !!(S.combat && S.combat.active && window.Battle);
  const turn = () => (inCombat() ? Battle.turn() : null);
  // how many options one spell may take (Empowered and Seeking don't count)
  const maxMain = () => (sorcLv() >= 7 && innate() ? 2 : 1);
  const freeLeft = () => sorcLv() >= 20 && innate() && !(turn() && turn().apotheosis);
  function costOf(set) { let n = 0; set.forEach(k => { if (k !== 'Seeking Spell') n += COST[k]; }); return n; }

  M.toggle = name => {
    if (!COST[name] || !known().includes(name)) return;
    if (armed.id !== P.activeId) armed = { id: P.activeId, set: new Set(), type: null };
    if (armed.set.has(name)) { armed.set.delete(name); if (name === 'Transmuted Spell') armed.type = null; }
    else {
      const main = [...armed.set].filter(k => !EXTRA.includes(k));
      if (!EXTRA.includes(name) && main.length >= maxMain()) {                              // the new pick replaces the old one, and says so
        armed.set.delete(main[0]);
        if (typeof logMsg === 'function') logMsg(`🔮 ${name.replace(' Spell', '')} replaces ${main[0].replace(' Spell', '')}: one Metamagic option per spell${maxMain() > 1 ? ` (${maxMain()} with Sorcery Incarnate)` : ''}.`);
      }
      if (name === 'Transmuted Spell') return pickType();
      armed.set.add(name);
    }
    redraw();
  };
  function pickType() {
    openModal('🔮 Transmuted Spell', `<p class="muted">The spell's Acid, Cold, Fire, Lightning, Poison or Thunder damage becomes:</p>
      <div>${TYPES.map(t => `<button class="mini-btn" onclick="Metamagic.setType('${t}')">${t}</button>`).join(' ')}</div>
      <div style="margin-top:10px"><button class="mini-btn ghost" onclick="closeModal()">Cancel</button></div>`);
  }
  M.setType = t => { if (!TYPES.includes(t)) return; closeModal(); armed.set.add('Transmuted Spell'); armed.type = t; redraw(); };
  M.clear = () => { armed = { id: null, set: new Set(), type: null }; };
  const redraw = () => { if (window.Battle && Battle.render) Battle.render(); else if (typeof renderPlay === 'function') renderPlay(); };

  M.bar = () => {
    const ks = known(); if (!ks.length || !pool()) return [];
    const left = points(), free = freeLeft();
    return ks.map(k => {
      const on = M.on(k), c = COST[k];
      return { uid: `mm:${k}`, cat: 'spells', group: 'Metamagic', cost: 'free', icon: '🔮', name: `${k.replace(' Spell', '')}${on && k === 'Transmuted Spell' && armed.type ? ` → ${armed.type}` : ''}`, sub: `${c} SP`, armed: on,
        why: on || free || left >= c ? null : `Needs ${c} Sorcery Point${c > 1 ? 's' : ''} (${left} left)`, run: `Metamagic.toggle('${k}')`,
        tip: `${k} (${c} Sorcery Point${c > 1 ? 's' : ''}${free ? ', free once this turn: Arcane Apotheosis' : ''}): ${(window.SRDEngine && SRDEngine.features && SRDEngine.features.METAMAGIC[k]) || ''} ${on ? 'Armed: the next spell you cast uses it. Click again to drop it.' : 'Click to use it on the next spell you cast.'}` };
    });
  };

  // Why an armed option can't go on this spell ('' when it can)
  function misfit(k, i, s) {
    const SP = window.Spells;
    if (k === 'Quickened Spell') { const ct = (window.Battle && Battle.spellData ? (Battle.spellData(s) || {}).castTime : null) || i.castTime; if (ct !== 'action') return 'it needs a spell with a casting time of an action'; if (turn() && turn().slotSpell) return 'a level 1+ spell was already cast this turn'; }
    if (k === 'Twinned Spell') { if (!i.level || !SP || i.rays || i.darts || SP.maxTargets(i, i.level + 1, true) <= SP.maxTargets(i, i.level, true)) return 'the spell has to target one more creature when cast with a higher slot'; }
    if (k === 'Heightened Spell' && !i.save) return 'the spell has no saving throw';
    if (k === 'Careful Spell' && !i.save) return 'the spell has no saving throw';
    if (k === 'Empowered Spell' && !(i.damage && i.damage.length)) return 'the spell deals no damage';
    if (k === 'Seeking Spell' && !i.attack) return 'the spell makes no attack roll';
    if (k === 'Transmuted Spell' && !(i.damage || []).some(d => TYPES.includes(cap(String(d.type || '').toLowerCase())))) return 'the spell deals no Acid, Cold, Fire, Lightning, Poison or Thunder damage';
    if (k === 'Extended Spell' && !/minute|hour|day/i.test(String(i.duration || ''))) return 'its duration is under 1 minute';
    if (k === 'Distant Spell') { const r = String(((window.Battle && Battle.spellData ? Battle.spellData(s) : null) || {}).range || i.range || s.range || ''); if (/^self/i.test(r) || !/^touch|\d+\s*(feet|foot|ft)/i.test(r)) return 'it needs a range of 5 feet or more, or Touch'; }
    return '';
  }
  const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
  M.misfit = misfit;

  // the cast: the armed options are checked, live during the cast (js/spellcast.js, js/areas.js, js/range.js read them) and paid after
  const cast0 = window.castSpell;
  if (typeof cast0 === 'function') window.castSpell = function (id, opts) {
    const set = mine(); if (!set.size || (opts && opts.repeat)) return cast0.apply(this, arguments);
    const s = (S.spells || []).find(x => x.id === id); if (!s || !window.Spells) return cast0.apply(this, arguments);
    const i = Spells.info(s);
    for (const k of set) { const no = misfit(k, i, s); if (no) { logMsg(`🚫 ${who()} can't use ${k} on ${s.name}: ${no}.`); redraw(); return false; } }
    const free = freeLeft(), need = Math.max(0, costOf(set) - (free ? Math.max(...[...set].filter(k => k !== 'Seeking Spell').map(k => COST[k]), 0) : 0));
    if (points() < need) { logMsg(`🚫 ${who()} ${verbFor(who(), 'needs')} ${need} Sorcery Point${need === 1 ? '' : 's'} for ${[...set].join(' and ')} (${points()} left).`); redraw(); return false; }
    const n0 = Spells.castCount || 0, t0 = turn(), logEl = $('log'), before = logEl ? logEl.lastElementChild : null;
    M.live = { set: new Set(set), careful: chaMod(), heighten: true, seekSpent: false, empower: chaMod() };
    let res;
    try { res = cast0.apply(this, arguments); } finally {
      const live = M.live; M.live = null;
      if ((Spells.castCount || 0) > n0 && res !== false) {
        const t = pool(), paid = need + (live.seekSpent ? 1 : 0);
        if (t && paid) { t.used = Math.min(parseInt(t.max) || 0, (parseInt(t.used) || 0) + paid); if (typeof renderTrackers === 'function') renderTrackers(); }
        if (free && t0) t0.apotheosis = true;
        if (set.has('Quickened Spell') && t0) t0.slotSpell = true;     // no level 1+ spell after a Quickened one this turn
        if (set.has('Extended Spell')) extend(s);
        const used = [...set].filter(k => k !== 'Seeking Spell' || live.seekSpent);
        if (used.length) logMsg(`🔮 **Metamagic**: ${used.join(', ')}${paid ? ` (${paid} Sorcery Point${paid === 1 ? '' : 's'}, ${points()} left)` : free ? ' (free: Arcane Apotheosis)' : ''}.`);
        if (used.length && logEl && logEl.lastElementChild !== before) { logEl.insertBefore(logEl.lastElementChild, before ? before.nextSibling : logEl.firstChild); if (typeof saveData === 'function') saveData(); }   // the Metamagic line goes before its spell's lines
        M.clear();
      }
      redraw();
    }
    return res;
  };
  // Extended: Concentration and the timed effects of this cast last twice as long
  function extend(s) {
    if (S.concentration && S.concentration.spell === s.name && !S.concentration.extended) { S.concentration.rounds = (S.concentration.rounds || 10) * 2; S.concentration.extended = true; }
    const lists = [S.effects || []].concat(P.members.filter(m => m.id !== P.activeId).map(m => (m.data && m.data.effects) || []), S.enemies.map(e => e.effects || []));
    lists.forEach(l => l.forEach(x => { if (x.name === s.name && String(x.source) === String(P.activeId) && x.rounds > 0 && !x.extended) { x.rounds *= 2; x.extended = true; } }));
  }
  // Careful: one more party member spared (js/areas.js asks)
  M.careful = () => { const L = M.live; if (!L || !L.set.has('Careful Spell') || L.careful <= 0) return false; L.careful--; return true; };
  // Heightened: the first foe save of the cast
  M.heighten = () => { const L = M.live; if (!L || !L.set.has('Heightened Spell') || !L.heighten) return false; L.heighten = false; return true; };
  // Seeking: one reroll of a missed spell attack, if a Sorcery Point is left
  M.seek = () => { const L = M.live; if (!L || !L.set.has('Seeking Spell') || L.seekSpent) return false; if (points() < 1) return false; L.seekSpent = true; return true; };
  // Empowered: how many dice may still be rerolled
  M.empower = () => { const L = M.live; return L && L.set.has('Empowered Spell') ? L : null; };
  M.during = name => !!(M.live && M.live.set.has(name));
  // the armed state follows the character on screen; a fight's end or another character drops it
  ['endCombat'].forEach(n => { const o = window[n]; if (typeof o === 'function') window[n] = function () { M.clear(); return o.apply(this, arguments); }; });
})();
