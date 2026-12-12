// =====================================================================
// MOUNTS: riding a horse or a steed (PHB 2024 "Mounted Combat", SRD 5.2.1 p. 15)
// ---------------------------------------------------------------------
// A mount is a party member: the Otherworldly Steed of Find Steed (js/summons.js), or an animal you buy or already own
// ("Get a mount" under the Actions, outside a fight: Camel, Draft Horse, Elephant, Mastiff, Mule, Pony, Riding Horse or
// Warhorse at the Player's Handbook prices). Both are trained to accept a rider, so they are controlled mounts.
//   Mounting and dismounting  "Mount <name>" and "Dismount" under the Actions. The mount must be within 5 ft and at least
//                one size larger than the rider (a Pony, Mule or Mastiff carries a Small rider). In a fight it costs half
//                your Speed, rounded down, on your turn, and you can't mount while Prone.
//   Controlling the mount     its Initiative changes to match yours: it takes its place right after you and its own turn
//                passes at once, because it moved and acted on yours. While you ride, your movement is the mount's: its
//                Speed (and Fly Speed, for a level 4 steed), on the map your token sits on it and dragging it moves you both.
//                The mount's three actions are buttons on your turn, one of them a turn: 🐎 Dash, 🐎 Disengage, 🐎 Dodge
//                (attacks on it have Disadvantage until the start of your next turn). Your own Dash doesn't move it.
//   Falling off  you make a DC 10 Dexterity saving throw when you are knocked Prone while riding, or your mount is (or it
//                drops to 0 Hit Points). On a failure you fall off, Prone, in a free space within 5 ft of the mount (falling
//                damage too when it was flying). Dropping to 0 Hit Points, or another condition that fails Dexterity saves,
//                throws you off with no save. When the mount goes away (Find Steed dismissed) you land on your feet.
//   Mounted Combatant (feat)  Advantage on your weapon attacks against a creature within 5 ft of your mount that is at
//                least one size smaller than the mount.
//   Independent mount  "Let <name> act on its own" while riding: it keeps its own Initiative and turn (an Auto mount fights
//                as it wishes) and the rider's movement is 0, since they move only with it. "Control <name>" switches back.
// Not covered: monsters riding mounts;
// an effect moving your mount against its will calls Mounts.shaken(id, 'moved') (a monster's push: js/monsters.js);
// Opportunity Attacks provoked by the ride are made against the rider; the rider's reach is measured from the mount's
// whole space; Mounted Combatant's Leap Aside and Veer; saddles; mounts in travel pace.
//   Mounts.ANIMALS, Mounts.mountOf(riderId), Mounts.riderOf(mountId), Mounts.pair(a, b), Mounts.why(mountId),
//   Mounts.mount(mountId), Mounts.dismount(opts), Mounts.act('Dash'|'Disengage'|'Dodge'), Mounts.shaken(id, cause),
//   Mounts.rideSpeed(), Mounts.link(mapState), Mounts.shop(), Mounts.buy(slug, pay), Mounts.chipHTML(id), Mounts.extras()
// State: P.riding = { riderId: mountId }; the turn's record (P.battleTurns) keeps the rider's own movement in ownMove and
// ownDashes while its move and dashes are the mount's, and mountAct once the mount has acted.
// =====================================================================
(function () {
  if (typeof P === 'undefined' || !window.Summons || !window.Battle) return;
  const X = window.Mounts = {};
  const B = window.Battle;
  const n = v => parseInt(v) || 0;
  const RANK = { tiny: 0, small: 1, medium: 2, large: 3, huge: 4, gargantuan: 5 };
  const mon = slug => { try { return SRDEngine.lookupMonster(slug); } catch (e) { return null; } };
  // Player's Handbook 2024, chapter 6, Mounts and Other Animals (price in Copper Pieces)
  X.ANIMALS = [['camel', 5000], ['draft-horse', 5000], ['elephant', 20000], ['mastiff', 2500], ['mule', 800], ['pony', 3000], ['riding-horse', 7500], ['warhorse', 40000]];
  const FAILS_DEX = ['paralyzed', 'petrified', 'stunned', 'unconscious'];          // automatically fail Dexterity saves
  const STILL = ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious']; // Speed 0
  const INCAP = INCAP_CONDITIONS;

  // ---------- who rides whom ----------
  const rideable = m => !!(m && m.summon && (m.summon.kind === 'steed' || m.summon.kind === 'mount'));
  X.mountOf = k => { const r = P.riding; if (!r) return null; const m = r[String(k)]; return m && memberById(m) ? m : null; };
  X.riderOf = k => { const r = P.riding; if (!r) return null; k = String(k); const id = Object.keys(r).find(x => r[x] === k); return id && memberById(id) ? id : null; };
  X.pair = (a, b) => { const r = P.riding; return !!r && a !== undefined && b !== undefined && (r[a] === b || r[b] === a); };
  // pairs whose rider or mount has gone (left the party, an import, a dismissed steed)
  function clean() {
    const r = P.riding; if (!r) return;
    Object.keys(r).forEach(k => { if (!memberById(k) || !rideable(memberById(r[k]))) delete r[k]; });
    if (!Object.keys(r).length) delete P.riding;
  }
  X.clean = clean;
  // An independent mount (PHB 2024 "Controlling a Mount"): it keeps its own place in the Initiative order and acts as it
  // wishes on its own turn; the rider moves only with it. P.mountFree = { mountId: true }.
  const free = mid => !!(P.mountFree && P.mountFree[String(mid)]);
  X.independent = mid => free(mid);
  X.setIndependent = (mid, on) => {
    mid = String(mid); P.mountFree = Object.assign({}, P.mountFree || {}); if (on) P.mountFree[mid] = true; else delete P.mountFree[mid];
    if (!Object.keys(P.mountFree).length) delete P.mountFree;
    if (S.combat.active && S.combat.order) { const cur = S.combat.order[S.combat.turn], me = S.combat.order.find(x => String(x.id) === mid); if (on && me && me.ownInit !== undefined) { me.init = me.ownInit; } sortOrder(); S.combat.turn = Math.max(0, S.combat.order.indexOf(cur)); }
    logMsg(on ? `🐎 ${nm(mid)} acts on its own: it keeps its own turn, and its rider moves only with it.` : `🐎 ${nm(mid)} is a controlled mount again: it acts on its rider's turn.`);
    done(); return true;
  };
  const dataOf = id => { const m = memberById(String(id)); return m ? memberData(m) : {}; };
  const condsOf = id => (String(id) === String(P.activeId) ? S.conditions : dataOf(id).conditions) || {};
  const hasC = (id, list) => { const c = condsOf(id); return list.find(k => isOn(c[k])) || null; };
  const fxOf = id => { if (String(id) === String(P.activeId)) { if (!S.fx || typeof S.fx !== 'object') S.fx = {}; return S.fx; } const m = memberById(String(id)); if (!m) return {}; m.data = m.data || {}; if (!m.data.fx || typeof m.data.fx !== 'object') m.data.fx = {}; return m.data.fx; };
  const nm = id => { const m = memberById(String(id)); return m ? memberName(m) : '?'; };
  const hpOf = id => (String(id) === String(P.activeId) ? n($('charHP').value) : n(dataOf(id).hp));
  function sizeRank(id) {
    const m = memberById(String(id)); if (!m) return RANK.medium;
    if (m.summon) { const r = RANK[String(m.summon.size || '').toLowerCase()]; return r === undefined ? RANK.medium : r; }
    const race = String(id) === String(P.activeId) ? $('charRace').value : dataOf(id).race;
    const sp = typeof SPECIES !== 'undefined' && SPECIES[race];
    return sp && /^small$/i.test(String(sp.size || '').trim()) ? RANK.small : RANK.medium;
  }
  const done = () => (Summons.done ? Summons.done() : (typeof saveData === 'function' && saveData()));
  const onMap = () => !!(window.BattleMap && BattleMap.on && BattleMap.on());

  // ---------- the map: the rider's token is the mount's ----------
  // The rider's place on the map is the very object of the mount's, so both always move together.
  X.link = st => {
    clean(); const r = P.riding; if (!r) return;
    st = st || (window.BattleMap && BattleMap.state ? BattleMap.state() : null); if (!st || !st.tokens) return;
    Object.keys(r).forEach(rid => { const mid = r[rid], pm = st.tokens[mid], pr = st.tokens[rid]; if (pm) st.tokens[rid] = pm; else if (pr) st.tokens[mid] = pr; });
  };
  // A free square within 5 ft of the mount's space (or the nearest one further out).
  function spotNear(mid, rid) {
    const st = BattleMap.state(), I = BattleMap._, p = st.tokens[mid]; if (!p) return null;
    const s = I.sizeOf(mid);
    for (let r = 1; r <= 6; r++) for (let y = p.y - r; y <= p.y + s - 1 + r; y++) for (let x = p.x - r; x <= p.x + s - 1 + r; x++) {
      if (Math.max(p.x - x, x - (p.x + s - 1), p.y - y, y - (p.y + s - 1)) !== r) continue;
      if (I.inside(x, y, 1) && !I.occupied(x, y, 1, rid, 0)) return { x, y };
    }
    return null;
  }

  // ---------- speed ----------
  // The active character's Speed while riding: the mount's (js/battle.js asks before features change it). null: not riding.
  let bypass = false;
  // carried: the Speed the mount carries its rider at, also an independent mount (js/chase.js)
  X.rideSpeed = carried => {
    if (bypass) return null;
    const mid = X.mountOf(P.activeId); if (!mid) return null;
    if ((free(mid) && !carried) || hasC(mid, STILL)) return 0;     // an independent mount moves on its own turn, carrying its rider
    const d = dataOf(mid);
    let sp = window.Terrain && Terrain.parseSpeeds ? Terrain.parseSpeeds(d.speed).walk : (parseInt(d.speed) || 30);
    sp = Math.max(0, sp - 5 * n(d.exhaustion));
    if (hasC(mid, ['prone'])) sp = Math.floor(sp / 2);       // it has to get back up
    return sp;
  };
  const ownSpeed = () => { bypass = true; try { return B.speedNow(); } finally { bypass = false; } };

  // ---------- mounting and dismounting ----------
  X.why = mid => {
    const rid = String(P.activeId), m = memberById(String(mid)), me = memberById(rid);
    if (!m || !me || m.id === rid) return 'no such creature in the party';
    if (!rideable(m)) return `${memberName(m)} isn't trained to carry a rider`;
    if (X.mountOf(rid)) return `you are already riding ${nm(X.mountOf(rid))}`;
    if (X.riderOf(rid)) return `${nm(X.riderOf(rid))} is riding you`;
    if (X.riderOf(m.id)) return `${nm(X.riderOf(m.id))} is riding ${memberName(m)}`;
    if (hpOf(m.id) <= 0) return `${memberName(m)} is down`;
    if (sizeRank(m.id) < sizeRank(rid) + 1) return `${memberName(m)} must be at least one size larger than its rider`;
    if (isOn(S.conditions.prone)) return 'stand up first';
    if (onMap()) { const d = BattleMap.between(rid, m.id); if (d !== null && d !== undefined && d > 5) return `${memberName(m)} is ${d} ft away (it must be within 5 ft)`; }
    if (S.combat.active) {
      if (!B.myTurn()) return 'not your turn';
      const sp = B.speedNow(); if (sp <= 0) return 'your Speed is 0';
      const half = Math.floor(sp / 2), left = B.moveLeft();
      if (left < half) return `it costs ${half} ft of movement and you have ${left} ft left`;
    }
    return null;
  };
  X.mount = mid => {
    mid = String(mid);
    const why = X.why(mid); if (why) { logMsg(`🚫 Can't mount: ${why}.`); return false; }
    const rid = String(P.activeId), m = memberById(mid);
    let cost = 0;
    if (S.combat.active) {
      const t = B.turn(); cost = Math.floor(B.speedNow() / 2);
      t.ownMove = (t.move || 0) + cost; t.ownDashes = t.dashes || 0; t.move = 0; t.dashes = 0; t.mountAct = false;
    }
    P.riding = Object.assign({}, P.riding || {}, { [rid]: mid });
    if (S.combat.active && S.combat.order) {
      if (P.battleTurns) delete P.battleTurns[mid];
      const cur = S.combat.order[S.combat.turn]; sortOrder(); S.combat.turn = Math.max(0, S.combat.order.indexOf(cur));
    }
    if (onMap()) { X.link(); try { BattleMap._.save(); } catch (e) {} }
    logMsg(`🐎 **${nm(rid)} mounts ${memberName(m)}**${cost ? ` (${cost} ft of movement)` : ''}.${S.combat.active ? ` ${memberName(m)} now acts right after ${nm(rid)} and moves on their turn (${X.rideSpeed()} ft left); its actions are 🐎 Dash, Disengage or Dodge.` : ''}`);
    done(); return true;
  };
  // opts: { rider (default: the active character), fall (no cost, lands Prone), free (no cost: the mount went away), why }
  X.dismount = (opts = {}) => {
    const rid = String(opts.rider || P.activeId), mid = X.mountOf(rid); if (!mid) return false;
    const forced = !!(opts.fall || opts.free), st = onMap() ? BattleMap.state() : null, p = st && st.tokens[mid];
    if (!forced) {
      if (S.combat.active && !B.myTurn()) { logMsg("🚫 Can't dismount: not your turn."); return false; }
      if (p && p.z) { logMsg(`🚫 Can't dismount: ${nm(mid)} is ${p.z} ft up. Land first.`); return false; }
      if (S.combat.active) {
        const t = B.turn(), sp = ownSpeed(), half = Math.floor(sp / 2), left = sp * (1 + (t.ownDashes || 0)) - (t.ownMove || 0);
        if (sp <= 0) { logMsg("🚫 Can't dismount: your Speed is 0."); return false; }
        if (left < half) { logMsg(`🚫 Can't dismount: it costs ${half} ft of your movement and you have ${Math.max(0, left)} ft left.`); return false; }
        t.move = (t.ownMove || 0) + half; t.dashes = t.ownDashes || 0; delete t.ownMove; delete t.ownDashes;
        opts.cost = half;
      }
    } else if (S.combat.active && String(P.activeId) === rid && B.myTurn()) {
      const t = B.turn(); t.move = t.ownMove || 0; t.dashes = t.ownDashes || 0; delete t.ownMove; delete t.ownDashes;   // the rest of the mount's movement is gone with it
    }
    delete P.riding[rid]; clean();
    let fell = 0;
    if (p) {
      const spot = spotNear(mid, rid) || { x: p.x, y: p.y };
      st.tokens[rid] = { x: spot.x, y: spot.y };
      if (p.z && forced) { st.tokens[rid].z = p.z; }
      try { BattleMap._.save(); } catch (e) {}
      if (st.tokens[rid].z && window.Terrain && Terrain.fall) fell = 1;
    }
    const who = nm(rid), what = nm(mid);
    if (opts.fall) logMsg(`🤕 **${who} falls off ${what}**${opts.why ? ` (${opts.why})` : ''} and lands Prone within 5 ft.`);
    else if (opts.free) logMsg(`🐎 ${who} is on foot again${opts.why ? ` (${what}: ${opts.why})` : ''}.`);
    else logMsg(`🐎 ${who} dismounts ${what}${opts.cost ? ` (${opts.cost} ft of movement)` : ''}.`);
    if (fell) Terrain.fall(rid, `off ${what}`);
    if (opts.fall) asMember(rid, () => { if (!isOn(S.conditions.prone)) setCondition('prone', true, `fell off ${what}`, null, true); });
    done(); return true;
  };
  // The rider's DC 10 Dexterity save to stay on. autoFail: why it fails without a roll.
  function stays(rid, autoFail, onFeet) {
    const c = autoFail || hasC(rid, FAILS_DEX);
    if (c) { logMsg(`🎲 ${nm(rid)}: the DC 10 Dexterity save to stay mounted fails automatically (${FAILS_DEX.includes(c) ? cap(c) : c}).`); return false; }
    const total = asMember(rid, () => quickRoll('dex', true, null, 10));
    const ok = total >= 10;
    logMsg(ok ? `✅ ${nm(rid)} ${onFeet ? `${verbFor(nm(rid), 'lands')} on ${pron(nm(rid), 'your', 'their')} feet` : 'stays in the saddle'} (DC 10 Dexterity save: ${total}).` : `❌ ${nm(rid)} fails the DC 10 Dexterity save (${total === -99 ? 'automatic failure' : total}).`);
    return ok;
  }
  // Something happened to a rider or a mount: 'prone' (knocked Prone), 'unconscious', 'down' (0 Hit Points), 'moved'
  // (its mount moved against its will). Returns true when the rider fell.
  let shaking = false;
  X.shaken = (id, cause) => {
    if (shaking) return false; id = String(id);
    const mid = X.mountOf(id), ridOfMount = X.riderOf(id);
    if (!mid && !ridOfMount) return false;
    shaking = true;
    try {
      if (mid) {          // the rider
        const auto = cause === 'down' ? 'at 0 Hit Points' : cause === 'unconscious' ? 'Unconscious' : null;
        if (!auto) logMsg(`🐎 ${nm(id)} is knocked Prone while riding ${nm(mid)}: a DC 10 Dexterity save to stay on.`);
        if (stays(id, auto)) return false;
        X.dismount({ rider: id, fall: true, why: cause === 'prone' ? 'knocked Prone' : auto }); return true;
      }
      const rid = ridOfMount, what = nm(id);
      logMsg(`🐎 ${what} ${cause === 'moved' ? 'is moved against its will' : cause === 'down' ? 'drops' : cause === 'unconscious' ? 'falls Unconscious' : 'is knocked Prone'} with ${nm(rid)} on it: a DC 10 Dexterity save to stay on.`);
      if (stays(rid, null, cause === 'down')) { if (cause === 'down') { X.dismount({ rider: rid, free: true, why: 'it dropped' }); } return false; }
      X.dismount({ rider: rid, fall: true, why: `${what} ${cause === 'moved' ? 'was moved' : cause === 'down' ? 'dropped' : 'went down'}` }); return true;
    } finally { shaking = false; }
  };

  // ---------- the mount's three actions, on the rider's turn ----------
  X.act = kind => {
    const rid = String(P.activeId), mid = X.mountOf(rid);
    if (!mid) return false;
    if (!S.combat.active) { logMsg('🐎 The mount\'s actions are for a fight.'); return false; }
    if (!B.myTurn()) { logMsg('🚫 Not your turn.'); return false; }
    const t = B.turn();
    if (t.mountAct) { logMsg(`🚫 ${nm(mid)} has already taken its action this turn.`); return false; }
    const inc = hasC(mid, INCAP); if (inc) { logMsg(`🚫 ${nm(mid)} can't act (${cap(inc)}).`); return false; }
    t.mountAct = true;
    if (kind === 'Dash') { t.dashes = (t.dashes || 0) + 1; logMsg(`💨 ${nm(mid)} Dashes: ${B.moveLeft()} ft of movement left this turn.`); }
    else if (kind === 'Disengage') { t.disengaged = true; logMsg(`↩️ ${nm(mid)} Disengages: the ride doesn't provoke Opportunity Attacks this turn.`); }
    else if (kind === 'Dodge') { fxOf(mid).dodging = true; logMsg(`🛡️ ${nm(mid)} Dodges: attacks against it have Disadvantage until the start of ${nm(rid)}'s next turn.`); }
    else { t.mountAct = false; return false; }
    if (typeof saveData === 'function') saveData(); B.render(); return true;
  };

  // ---------- getting a mount ----------
  X.buy = (slug, pay) => {
    const M = mon(slug), row = X.ANIMALS.find(a => a[0] === slug); if (!M || !row) return null;
    if (S.combat.active) { logMsg('🚫 Not in the middle of a fight.'); return null; }
    if (pay && window.Gear && !Gear.pay(row[1])) { logMsg(`🚫 ${nm(P.activeId)} can't afford a ${M.name} (${Gear.price(row[1])}).`); return null; }
    const owner = String(P.activeId), ownerName = nm(owner);
    const m = Summons.add(slug, { spell: 'Mount', owner, ownerName, own: true, kind: 'mount', name: M.name, size: M.size });
    if (!m) return null;
    m.data.notes = `${ownerName}'s mount${pay ? `, bought for ${window.Gear ? Gear.price(row[1]) : row[1] / 100 + ' GP'}` : ''}. Trained to carry a rider.`;
    logMsg(`🐎 **${ownerName} ${pay ? 'buys' : 'brings'} a ${M.name}**${pay && window.Gear ? ` for ${Gear.price(row[1])}` : ''}: AC ${M.ac}, ${m.data.maxHp} HP, Speed ${m.data.speed}. It is in the party (🤖); "Mount ${M.name}" under the Actions to ride it.`);
    done(); return m;
  };
  X.shop = () => {
    const rows = X.ANIMALS.map(([slug, cp]) => { const M = mon(slug); if (!M) return '';
      const price = window.Gear ? Gear.price(cp) : `${cp / 100} GP`, sp = WildShape.speedText ? WildShape.speedText((WildShape.formOf(slug) || {}).speed || {}) : '';
      return `<div class="modal-choice-btn" style="display:flex;gap:8px;align-items:center"><div style="flex:1"><strong>${esc(M.name)}</strong><span> ${esc(M.size)} · AC ${M.ac} · ${M.hp} HP${sp ? ' · ' + esc(sp) : ''}</span></div>
        <button class="btn-sm" data-buy="${slug}">Buy (${esc(price)})</button><button class="btn-sm" data-own="${slug}">Already mine</button></div>`; }).join('');
    openModal('🐎 Get a mount', `<p class="tiny muted">It joins the party (played by the computer, or switch it to 🎮). A Pony, Mule or Mastiff carries only a Small rider.</p><div style="max-height:55vh;overflow:auto">${rows}</div><button class="modal-skip" data-skip="1">Close</button>`);
    document.querySelectorAll('#modalContent [data-buy]').forEach(b => { b.onclick = () => { closeModal(); X.buy(b.dataset.buy, true); }; });
    document.querySelectorAll('#modalContent [data-own]').forEach(b => { b.onclick = () => { closeModal(); X.buy(b.dataset.own, false); }; });
    const sk = document.querySelector('#modalContent [data-skip]'); if (sk) sk.onclick = () => closeModal();
  };

  // ---------- hooks ----------
  // Knocked Prone (or out) while riding, or the mount is.
  wrap('setCondition', function (o, a) {
    const name = a[0], on = a[1], id = String(P.activeId), had = isOn(S.conditions[name]);
    const r = o.apply(this, a);
    try { if (on && !had && isOn(S.conditions[name]) && (name === 'prone' || name === 'unconscious') && (X.mountOf(id) || X.riderOf(id))) X.shaken(id, name); } catch (e) { console.error('Mounts', e); }
    return r;
  });
  // Dropping to 0 Hit Points: Unconscious, so the rider comes off without a save (a mount at 0 HP: js/summons.js dismisses it, below).
  wrap('hpChanged', function (o, a) {
    const id = String(P.activeId), was = isOn(S.conditions.unconscious);
    const r = o.apply(this, a);
    try { if (!was && isOn(S.conditions.unconscious) && X.mountOf(id)) X.shaken(id, 'down'); } catch (e) { console.error('Mounts', e); }
    return r;
  });
  // A mount that goes away: at 0 Hit Points the rider saves or falls; otherwise (Find Steed ended, sent away) they land on their feet.
  { const d0 = Summons.dismiss;
    Summons.dismiss = function (id, why) {
      try {
        const rid = X.riderOf(id);
        if (rid) { if (why === '0 Hit Points') X.shaken(String(id), 'down'); if (X.mountOf(rid)) X.dismount({ rider: rid, free: true, why: why || 'gone' }); }
        if (X.mountOf(id)) X.dismount({ rider: String(id), free: true, why: 'its rider went away' });
      } catch (e) { console.error('Mounts', e); }
      const r = d0.apply(this, arguments); clean(); return r;
    }; }
  wrap('removeMember', function (o, a) { const r = o.apply(this, a); clean(); return r; });
  // Initiative: a ridden mount comes right after its rider, on the rider's count.
  wrap('sortOrder', function (o, a) {
    const r = o.apply(this, a);
    try {
      clean(); const ord = S.combat.order, rd = P.riding; if (!rd || !ord) return r;
      Object.keys(rd).forEach(rid => { const re = ord.find(x => String(x.id) === rid), me = ord.find(x => String(x.id) === rd[rid]); if (!re || !me || free(rd[rid])) return;
        if (me.ownInit === undefined) me.ownInit = me.init;
        me.init = re.init; ord.splice(ord.indexOf(me), 1); ord.splice(ord.indexOf(re) + 1, 0, me); });
    } catch (e) { console.error('Mounts order', e); }
    return r;
  });
  // Turns: a rider's turn starts (its mount's Dodge ends); a ridden mount's own turn passes, it moved and acted on its rider's.
  wrap('announceTurn', function (o, a) {
    const cur = S.combat && S.combat.order && S.combat.order[S.combat.turn], id = cur ? String(cur.id) : '';
    const mid = id && X.mountOf(id);
    if (mid) { const f = fxOf(mid); if (f.dodging) f.dodging = false; }
    const rid = id && X.riderOf(id);
    if (!rid || free(id)) return o.apply(this, a);
    const dodge = !!fxOf(id).dodging;
    const r = o.apply(this, a);
    try {
      if (dodge) fxOf(id).dodging = true;
      if (S.combat.active && S.combat.order[S.combat.turn] === cur) {
        logMsg(`🐎 ${nm(id)} carries ${nm(rid)}: it moved and acted on their turn.`);
        if (typeof endTurnSoon === 'function') endTurnSoon(500);
      }
    } catch (e) { console.error('Mounts turn', e); }
    return r;
  });
  // Your own Dash doesn't move the mount.
  if (B.standard) { const s0 = B.standard; B.standard = function (key) {
    if (key === 'dash' && X.mountOf(P.activeId) && S.combat.active) { logMsg(`🚫 You are riding ${nm(X.mountOf(P.activeId))}: your Dash doesn't move it. Use 🐎 Dash (the mount's action).`); return; }
    return s0.apply(this, arguments); }; }
  if (B.featureMove) { const f0 = B.featureMove; B.featureMove = function (kind, label) {
    if (kind === 'dash' && X.mountOf(P.activeId) && S.combat.active) { logMsg(`🐎 ${label || 'Dash'}: you are riding, so it doesn't add to ${nm(X.mountOf(P.activeId))}'s movement.`); return; }
    return f0.apply(this, arguments); }; }
  // Mounted Combatant: Advantage against a smaller creature next to your mount.
  const feat = name => (S.feats || []).some(f => String(typeof f === 'string' ? f : (f && f.name) || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '') === name) || (S.trackers || []).some(t => new RegExp(`^(Feat: )?${name}\\b`).test(t.name || ''));
  const foeRank = e => { const M0 = window.SRDEngine && SRDEngine.MONSTERS, k = String((e && (e.slug || e.monster)) || ''), m = M0 && (M0[k] || M0[k.replace(/^[a-z0-9]+:/i, '')]);
    const r = RANK[String((m && m.size) || (e && e.size) || 'medium').toLowerCase()]; return r === undefined ? RANK.medium : r; };
  X.mountedStrike = target => {
    const mid = X.mountOf(P.activeId); if (!mid || !target || !feat('Mounted Combatant')) return null;
    if (foeRank(target) >= sizeRank(mid)) return null;
    const d = window.Range ? Range.dist(target, mid) : null; if (d === null || d > 5) return null;
    return 'Mounted Combatant';
  };
  if (window.Situations && Situations.pcAttack) { const pa = Situations.pcAttack; Situations.pcAttack = function (w, wp, target) {
    const r = pa.apply(this, arguments); if (r && r.miss) return r;
    const adv = X.mountedStrike(target); return adv ? Object.assign({}, r || {}, { adv }) : r; }; }

  // ---------- on screen ----------
  X.chipHTML = id => {
    id = String(id); const mid = X.mountOf(id), rid = X.riderOf(id);
    if (mid) return `<span class="chip chip-good" title="Riding ${esc(nm(mid))}: its Speed is your movement.">🐎 on ${esc(nm(mid))}</span>`;
    if (rid) return `<span class="chip chip-good" title="${esc(nm(rid))} rides it: ${free(id) ? 'it acts on its own turn, carrying them' : 'it acts on their turn'}.">🐎 ${esc(nm(rid))} rides${free(id) ? ' (on its own)' : ''}</span>`;
    return '';
  };
  X.extras = () => {
    clean(); const out = [], me = memberById(P.activeId); if (!me) return out;
    const rid = String(me.id), mid = X.mountOf(rid);
    if (mid) {
      out.push({ id: 'fx:Dismount', name: `Dismount ${nm(mid)}`, cost: 'free', own: true, text: `Get down into a free space within 5 ft${S.combat.active ? ' (half your Speed)' : ''}.`, run: () => X.dismount() });
      out.push({ id: 'fx:Mount independent', name: free(mid) ? `🐎 Control ${nm(mid)}` : `🐎 Let ${nm(mid)} act on its own`, cost: 'free', own: true, text: free(mid) ? `${nm(mid)} acts on your turn again, with your movement as its own.` : `${nm(mid)} keeps its own turn and acts as it wishes (an Auto mount attacks); you move only with it.`, run: () => X.setIndependent(mid, !free(mid)) });
      if (S.combat.active && !free(mid)) [['Dash', 'double its movement this turn'], ['Disengage', "the ride doesn't provoke Opportunity Attacks this turn"], ['Dodge', 'attacks against it have Disadvantage until your next turn']].forEach(([k, txt]) =>
        out.push({ id: `fx:Mount ${k}`, name: `🐎 ${k}`, cost: 'free', own: true, text: `${nm(mid)}'s action (one a turn): ${txt}.`, run: () => X.act(k) }));
    } else if (!X.riderOf(rid)) {
      P.members.filter(m => rideable(m) && m.id !== rid && !X.riderOf(m.id)).forEach(m =>
        out.push({ id: `fx:Mount ${m.id}`, name: `Mount ${memberName(m)}`, cost: 'free', own: true, text: `Climb onto ${memberName(m)} (within 5 ft${S.combat.active ? '; half your Speed' : ''}).`, run: () => X.mount(m.id) }));
    }
    if (!S.combat.active && !me.summon) out.push({ id: 'fx:Get a mount', name: 'Get a mount', cost: 'free', own: true, text: 'Buy a horse, pony, camel... or add one you already own to the party.', run: () => X.shop() });
    return out;
  };
})();
