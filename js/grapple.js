// =====================================================================
// GRAPPLE AND SHOVE (gap analysis must-have 11): the Unarmed Strike options of the 2024 rules.
// A character's side (the Grapple and Shove buttons on the Battle bar, each one of the Attack action's attacks):
//   Grapple.why(kind, foe)       why it can't be tried, or '' (reach 5 ft, a target no more than one size larger)
//   Grapple.attempt(kind, foe)   the target rolls a Strength or Dexterity save (the better one) against
//                                DC 8 + Strength modifier + Proficiency Bonus. Grapple: it has the Grappled condition
//                                (Speed 0, Disadvantage on attacks against anyone else: engine rules). Shove: pushed
//                                5 feet or knocked Prone, your choice.
//   Grapple.held(memberId)       the foes that member is grappling
//   Grapple.release(foe, why)    the grapple ends: by choice (a free "Release" button), when the grappler can't act or
//                                has dropped, when the foe is pushed out of reach, or when the fight ends
//   Grapple.speed(v)             moving while you hold someone halves your Speed (not with the Grappler feat, not for a
//                                target two sizes smaller): js/features-ui.js
// A grappled monster's side:
//   Grapple.foeTurn(foe)         a computer-run monster held by a character either breaks free with its action, a
//                                Strength (Athletics) or Dexterity (Acrobatics) check against that DC, or stays and
//                                fights the one holding it. true when it used its action on the escape.
//   Grapple.escape(foeId)        that check (also the "Break free" button on its card when you play the monsters)
// Feats: Grappler (Punch and Grab: an Unarmed Strike hit during the Attack action also grapples, once a turn; no slower
// while dragging) and Tavern Brawler (that hit can also push 5 feet, once a turn).
// An Auto companion a monster has grappled uses its action to escape when it has no melee weapon or is below half HP.
// On the grid map a held foe's token comes along when the holder's token moves (js/terrain.js dragHeld).
// =====================================================================
(function () {
  const G = window.Grapple = {};
  const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
  const live = e => e && e.hp > 0 && !e.fled && !e.gone;
  const who = () => $('charName').value || 'You';
  const def = e => (window.Monsters && Monsters.def ? Monsters.def(e) : null);
  const rank = s => { const m = String(s || 'medium').toLowerCase(); let best = -1; SIZES.forEach((n, i) => { if (m.includes(n)) best = Math.max(best, i); }); return best < 0 ? 2 : best; };   // "Medium or Small" counts as Medium
  const foeSize = e => rank((def(e) || {}).size || e.size);
  const mySize = () => { const sp = typeof SPECIES !== 'undefined' ? SPECIES[$('charRace').value] : null; return rank(sp && sp.size); };
  const prof = () => (window.FX ? FX.profile() : null);
  const hasFeat = n => { const p = prof(); return !!(p && p.has && (p.has(n) || p.has(`Feat: ${n}`))) || (S.feats || []).some(f => String(f).replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '') === n) || (S.trackers || []).some(t => new RegExp(`^(Feat: )?${n}\\b`).test(t.name || '')); };
  const dc = () => { const p = prof(); const str = p && p.mods ? p.mods.str : (typeof abilMod === 'function' ? abilMod('str') : 0); return 8 + str + (p && p.pb ? p.pb : (typeof profBonus === 'function' ? profBonus() : 2)); };
  const dist = e => (window.Range && Range.dist ? Range.dist(e) : parseInt(e.dist) || 0);
  const heldBy = e => { const c = e && e.conditions && e.conditions.grappled; return c && typeof c === 'object' && c.pc ? c : null; };
  const done = () => { saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (window.Battle && Battle.render) Battle.render(); };
  G.held = id => S.enemies.filter(e => live(e) && heldBy(e) && String(heldBy(e).source) === String(id || P.activeId));
  G.dc = dc;

  G.why = (kind, e) => {
    if (!live(e)) return 'pick a target first';
    if (foeSize(e) > mySize() + 1) return `${e.name} is more than one size larger than ${who()}`;
    if (kind === 'grapple' && window.Situations && Situations.condImmune(e, 'grappled')) return `${e.name} is immune to the Grappled condition`;
    if (kind === 'grapple' && heldBy(e) && String(heldBy(e).source) === String(P.activeId)) return `${who()} already ${verbFor(who(), 'holds')} ${e.name}`;
    const d = dist(e); if (d <= 5) return '';
    const left = S.combat.active && window.Battle && Battle.moveLeft ? Battle.moveLeft() : Infinity;
    return d - 5 <= left && window.Range && Range.walk ? '' : `${e.name} is ${d} ft away: an Unarmed Strike reaches 5 ft`;
  };

  // The target's save: Strength or Dexterity, whichever is better for it. No spell is involved, so no Magic Resistance.
  function save(e, n) {
    const bonus = a => (window.Spells && Spells.enemySaveBonus ? Spells.enemySaveBonus(e, a) : 0);
    const r = typeof enemyRestrictions === 'function' ? enemyRestrictions(e) : {};
    // the better one by its odds, not its bonus alone: a Restrained foe's DEX save has Disadvantage, an Enlarged one's STR save Advantage
    const fail = a => (window.Spells && Spells.failChance ? Spells.failChance(e, a, n, false).p : -bonus(a));
    const abil = fail('dex') < fail('str') || (fail('dex') === fail('str') && bonus('dex') > bonus('str')) ? 'dex' : 'str', name = abil === 'dex' ? 'DEX' : 'STR';
    // rolled as every other save a foe makes (js/spellcast.js): Restrained, its Dodge, Enlarge/Reduce, Bane, Slow, an automatic
    // failure (Stunned). 'effect': a legendary foe spends Legendary Resistance on a failure, as on any save against a condition
    // (js/monsters.js legendaryResist; not while its chip is held back). false: not a spell, so no Magic Resistance.
    if (window.Spells && Spells.enemySave) return Spells.enemySave(e, abil, n, 'effect', false);
    if ((r.autoFailSaves || []).includes('str') && (r.autoFailSaves || []).includes('dex')) return { ok: false, line: `🎯 ${e.name} ${name} save: **automatic failure**.` };
    const roll = die(20), total = roll + bonus(abil);
    return { ok: total >= n, line: `🎯 ${e.name} ${name} save: d20(${roll}) ${bonus(abil) >= 0 ? '+' : '−'}${Math.abs(bonus(abil))} = **${total}** vs DC ${n}: ${total >= n ? 'success' : '**fail**'}` };
  }
  function hold(e, n) {
    e.conditions = e.conditions || {}; e.conditions.grappled = { source: P.activeId, pc: true, dc: n };
  }
  G.attempt = (kind, e, opts = {}) => {
    const no = G.why(kind, e); if (no) { logMsg(`🚫 ${who()} can't ${kind} ${e ? e.name : ''}: ${no}.`); return false; }
    if (dist(e) > 5 && window.Range && Range.walk) Range.walk(e, 5);
    if (dist(e) > 5) { logMsg(`🚫 ${who()} can't reach ${e.name}.`); return false; }
    if (window.SpellFX && !opts.rider) SpellFX.acted('attacks');
    if (window.Hide && !opts.rider) Hide.reveal(P.activeId, 'an Unarmed Strike gives the position away');
    const n = dc(), sv = save(e, n);
    const head = opts.rider ? `🤼 **${opts.rider}**: ${who()} also ${verbFor(who(), kind === 'grapple' ? 'grabs' : 'shoves')} ${e.name}.` : `🤼 **${who()} ${verbFor(who(), kind === 'grapple' ? 'tries to grapple' : 'shoves')} ${e.name}** (Unarmed Strike, DC ${n}).`;
    if (sv.ok) { logMsg(`${head}\n${sv.line}\n${e.name} ${kind === 'grapple' ? 'slips the grab' : 'holds its ground'}.`); done(); return true; }
    if (kind === 'grapple') {
      hold(e, n);
      logMsg(`${head}\n${sv.line}\n**${e.name} is Grappled** by ${who()}: its Speed is 0 and it has Disadvantage on attacks against anyone else. It can break free with an action (escape DC ${n}).${hasFeat('Grappler') ? '' : ' Moving while you hold it halves your Speed.'}`);
      done(); return true;
    }
    logMsg(`${head}\n${sv.line}`);
    const push = () => { if (window.Range && Range.push) Range.push(e, 5); else e.dist = (parseInt(e.dist) || 0) + 5; G.check(); done(); };
    const prone = () => { setEnemyCondition(e.id, 'prone', true, P.activeId); done(); };
    if (opts.auto || (e.conditions || {}).prone) { if ((e.conditions || {}).prone) push(); else prone(); return true; }
    openModal(`🤼 Shove: ${e.name} fails`, `<p class="muted" style="margin-bottom:10px;">Push it 5 feet away, or knock it Prone?</p>
      <button class="modal-choice-btn" id="gpProne"><strong>Knock it Prone</strong><br><span class="muted">Melee attacks against it have Advantage; it stands up with half its Speed</span></button>
      <button class="modal-choice-btn" id="gpPush"><strong>Push it 5 feet</strong><br><span class="muted">${dist(e)} ft away now</span></button>`);
    $('gpProne').onclick = () => { closeModal(); prone(); };
    $('gpPush').onclick = () => { closeModal(); push(); };
    return true;
  };

  G.release = (e, why) => {
    if (!heldBy(e)) return false;
    delete e.conditions.grappled;
    if (why !== null) logMsg(`🤼 ${e.name} is no longer Grappled${why ? ` (${why})` : ''}.`);
    done(); return true;
  };
  // Grapples that can't go on: the one holding dropped, can't act, or is no longer next to the foe.
  // pushed: a foe that was just pushed away from the party (Range.push): its holder's own distance counts, whoever's turn it is
  G.check = pushed => {
    S.enemies.forEach(e => {
      const h = heldBy(e); if (!h) return;
      const m = memberById(h.source);
      if (!live(e)) { delete e.conditions.grappled; return; }
      if (!m || !memberUp(m)) return void G.release(e, `${m ? memberName(m) : 'the grappler'} is down`);
      const cs = (m.id === P.activeId ? S.conditions : (m.data.conditions || {})) || {};
      if (INCAP_CONDITIONS.some(k => cs[k])) return void G.release(e, `${memberName(m)} can't hold on`);
      const far = m.id === P.activeId ? dist(e) : e === pushed ? (window.BattleMap && BattleMap.active() && BattleMap.feet(e, m.id) != null ? BattleMap.feet(e, m.id) : dist(e)) : 0;
      if (far > 5) G.release(e, 'out of reach');
    });
  };
  // Moving while holding someone costs double, which is half the Speed. Not with the Grappler feat, and not for a
  // creature two or more sizes smaller.
  G.speed = v => {
    const mine = G.held(P.activeId); if (!mine.length || hasFeat('Grappler')) return v;
    return mine.some(e => foeSize(e) > mySize() - 2) ? Math.floor(v / 2 / 5) * 5 : v;
  };
  // Buttons on the Battle bar and the free Release action (js/battle.js, js/features-ui.js).
  G.bar = () => {
    const t = typeof currentTarget === 'function' ? currentTarget() : null, n = dc();
    return [
      { kind: 'grapple', icon: '🤼', name: 'Grapple', sub: `DC ${n}`, why: t ? G.why('grapple', t) : '', tip: `Unarmed Strike, one of your attacks: the target rolls a Strength or Dexterity save against DC ${n} or has the Grappled condition (Speed 0). It needs a free hand and a target no more than one size larger.` },
      { kind: 'shove', icon: '🫸', name: 'Shove', sub: `DC ${n}`, why: t ? G.why('shove', t) : '', tip: `Unarmed Strike, one of your attacks: the target rolls a Strength or Dexterity save against DC ${n} or is pushed 5 feet or knocked Prone (your choice).` }
    ];
  };
  G.extras = () => G.held(P.activeId).map(e => ({ id: `fx:Release ${e.id}`, name: `Release ${e.name}`, cost: 'free', own: true, icon: '🤼', text: `Let go of ${e.name}. No action.`, run: () => { G.release(e, `${who()} ${verbFor(who(), 'lets')} go`); return true; } }));

  // ---------- the grappled monster ----------
  G.escape = eid => {
    const e = S.enemies.find(x => String(x.id) === String(eid)), h = heldBy(e); if (!live(e) || !h) return false;
    const m = def(e), ab = (m && m.abilities) || {}, sk = (m && m.skills) || {};
    const mod = v => Math.floor(((parseInt(v) || 10) - 10) / 2);
    const ath = sk.athletics !== undefined ? parseInt(sk.athletics) || 0 : mod(ab.str), acr = sk.acrobatics !== undefined ? parseInt(sk.acrobatics) || 0 : mod(ab.dex);
    const best = acr > ath ? ['Dexterity (Acrobatics)', acr] : ['Strength (Athletics)', ath];
    const r = die(20), total = r + best[1], n = parseInt(h.dc) || 10, holder = memberById(h.source);
    const ok = total >= n;
    logMsg(`🤼 **${e.name}** uses its action to break free: ${best[0]} d20(${r}) ${best[1] >= 0 ? '+' : '−'}${Math.abs(best[1])} = **${total}** vs DC ${n}: ${ok ? `it is free of ${holder ? memberName(holder) : 'the grapple'}` : `still Grappled by ${holder ? memberName(holder) : 'the grappler'}`}.`);
    if (ok) G.release(e, null);
    done(); return true;
  };
  // A computer-run monster that a character holds: does it spend its action on breaking free? It does when it has no
  // melee attack to use on the one holding it, and about one time in three otherwise. true when the action is used.
  G.foeTurn = e => {
    G.check(); const h = heldBy(e); if (!live(e) || !h) return false;
    const melee = (e.attacks || []).some(a => a.kind !== 'ranged');
    if (melee && Math.random() >= 1 / 3) return false;
    return G.escape(e.id);
  };
  // The one holding it is the only target without Disadvantage, and it can't go anywhere: it fights that one.
  G.targetsFor = (e, members) => { const h = heldBy(e); if (!h) return members; const m = (members || []).filter(x => String(x.id) === String(h.source)); return m.length ? m : members; };
  G.cardHTML = e => (S.combat.active && live(e) && heldBy(e) ? `<button class="mini-btn" title="Its action: a Strength (Athletics) or Dexterity (Acrobatics) check against DC ${parseInt(heldBy(e).dc) || 10} to end the grapple" onclick="Grapple.escape(${parseInt(e.id)})">🤼 Break free</button>` : '');

  // ---------- an Auto companion in a monster's grapple ----------
  G.autoEscape = r => {
    const g = S.conditions.grappled; if (!g || typeof g !== 'object' || !g.mon || !g.mon.escapeDC || r.blocked.action || !(window.Monsters && Monsters.pcAct)) return false;
    const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 1;
    const melee = S.weapons.some(w => w.range !== 'ranged' && (typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0));
    if (melee && hp >= max / 2) return false;
    if (window.Battle && Battle.turn && S.combat.active) { const t = Battle.turn(); if (t.action && !t.extraActions) return false; t.action = true; }
    logMsg(`🤖 ${who()} ${verbFor(who(), 'tries')} to break out of the grapple.`);
    return !!Monsters.pcAct('escape');
  };

  // ---------- hooks ----------
  // Grappler and Tavern Brawler: an Unarmed Strike that hits during the Attack action, once a turn each.
  wrap('rollAttack', function (o, a) {
    const w = (S.weapons || []).find(x => x.id === a[0]), t = typeof currentTarget === 'function' ? currentTarget() : null;
    const res = o.apply(this, a);
    try {
      if (!w || !/unarmed/i.test(w.name || '') || !res || !res.hit || !live(t) || !S.combat.active) return res;
      const tu = (S.fx && (S.fx.turn || (S.fx.turn = {}))) || {};
      if (hasFeat('Grappler') && !tu.punchGrab && !(heldBy(t) && String(heldBy(t).source) === String(P.activeId)) && !G.why('grapple', t)) { tu.punchGrab = true; G.attempt('grapple', t, { rider: 'Grappler (Punch and Grab)' }); }
      if (hasFeat('Tavern Brawler') && !tu.brawlPush && live(t) && !(heldBy(t) && String(heldBy(t).source) === String(P.activeId)) && !((activeMember() || {}).control === 'auto')) {
        tu.brawlPush = true;
        openModal('🍺 Tavern Brawler', `<p class="muted" style="margin-bottom:10px;">The Unarmed Strike hit. Also push ${esc(t.name)} 5 feet away? (once a turn)</p>
          <button class="modal-choice-btn" id="tbPush"><strong>Push it 5 feet</strong></button><button class="modal-choice-btn" id="tbStay"><strong>Leave it there</strong></button>`);
        $('tbPush').onclick = () => { closeModal(); if (live(t)) { logMsg(`🍺 **Tavern Brawler**: ${who()} ${verbFor(who(), 'pushes')} ${t.name} back.`); if (window.Range && Range.push) Range.push(t, 5); else t.dist = (parseInt(t.dist) || 0) + 5; G.check(); done(); } };
        $('tbStay').onclick = () => closeModal();
      }
    } catch (e) { console.error('Grapple', e); }
    return res;
  });
  ['startOfPlayerTurn', 'damagePlayer', 'nextTurn'].forEach(n => wrap(n, function (o, a) { const res = o.apply(this, a); try { if (S.combat.active) G.check(); } catch (e) { console.error(e); } return res; }));
  wrap('endCombat', function (o, a) { try { S.enemies.forEach(e => { if (heldBy(e)) delete e.conditions.grappled; }); } catch (e) { console.error(e); } return o.apply(this, a); });
  // Stepping back from every foe: the one you hold comes along (js/range.js is loaded later: hooked on first use).
  let hooked = false;
  G.hookRange = () => {
    if (hooked || !window.Range || !Range.backOff) return; hooked = true;
    const o = Range.backOff;
    Range.backOff = function (n) {
      const mine = G.held(P.activeId).map(e => [e, e.dist]), map = window.BattleMap && BattleMap.active && BattleMap.active() && BattleMap.placed(P.activeId);
      const res = o.apply(this, arguments);
      if (mine.length && !map) { mine.forEach(([e, d]) => { e.dist = d; }); logMsg(`🤼 ${who()} ${verbFor(who(), 'drags')} ${mine.map(x => x[0].name).join(', ')} along.`); done(); }   // on the map js/terrain.js moves its token
      return res;
    };
  };
  window.addEventListener('load', () => G.hookRange());
})();
