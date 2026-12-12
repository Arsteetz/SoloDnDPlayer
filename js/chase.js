// =====================================================================
// CHASES (gap analysis nice-to-have, DMG 2024 chapter 3 "Chases", pp. 52-54).
// The 🏃 Chase button among a character's buttons runs a chase outside a fight, round by round:
//   - Set up: the party flees from the foes you tick, or the party pursues them (a foe that fled a fight is still on
//     the table and can be ticked). Starting distance, urban or wilderness, and the escape factor (many things to
//     hide behind or a crowd: Advantage; few, or an open area: Disadvantage).
//   - Initiative is rolled for everyone. On its turn each participant Dashes: twice its Speed. 3 + its Constitution
//     modifier Dashes (at least 1) are free; each one after that is a DC 10 Constitution save at the end of its turn
//     or 1 Exhaustion level (a foe's Exhaustion slows it 5 feet a level). Speed 0 drops it out.
//   - Its Speed is the one a fight gives it: conditions and Exhaustion count, and a Fly Speed from the Fly spell or a magic item when
//     it can't walk. Grappled, Restrained, Paralyzed, Petrified or Unconscious it doesn't move that turn (it stays in the chase,
//     and can be caught); Incapacitated it moves its Speed without Dashing; Prone it stands up first (half its Speed). A foe's
//     Speed is less what slows it in a fight (the Slow spell, a weapon mastery's penalty: js/range.js).
//   - A rider and its mount are one participant: the pair moves on the mount's turn, at the mount's Speed, and the Dashes and
//     the complications are the mount's. On its own turn the rider only attacks or casts, when set to.
//   - At the end of its turn each participant rolls 1d12 on the urban or wilderness Chase Complications table; a
//     complication hits the next participant in Initiative order, at the start of its turn (its save picks the best
//     of the abilities offered): 10 feet of Difficult Terrain, Prone (standing costs half its Speed), damage, a fall,
//     Blinded with half Speed for that turn, a swarm or a native creature (the log says so; play it by hand).
//   - A pursuer that reaches a quarry catches it. At the end of each round every quarry still running makes a
//     Dexterity (Stealth) check against the highest Passive Perception among the pursuers, unless it never left the
//     lead pursuer's sight (the round button says which): a higher total escapes.
//   - The chase ends when every quarry is caught or has escaped, or no pursuer is left. A caught foe is back in play.
//   - Attacking or casting: a participant set to "Attack or cast" for the round moves its Speed once instead of Dashing; the
//     log names the creatures on the other side within its reach or range (distances along the chase). Roll the attack or
//     spell from the sheet (a foe's: by hand). Participants make no Opportunity Attacks against each other.
//   - Splitting up: each participant has a group (1-3). A pursuer catches only a quarry of its group, and a quarry's escape
//     check is against the pursuers of its group; each group runs as its own chase in the same Initiative order.
//   - Role reversal: "Turn the tables" on a group makes its pursuers the quarry and the other way round, distances kept.
// Not covered: rolling a foe's attack during the chase, newcomers joining (add them in a new chase).
// Kept with the party (P.chase).
//   Chase.start({ flee, foes: [ids], distance, where: 'urban'|'wild', factor: 'adv'|'dis'|'' }), Chase.round(outOfSight),
//   Chase.end(), Chase.state(), Chase.open()
// =====================================================================
(function () {
  if (typeof P === 'undefined') return;
  const C = window.Chase = {};
  const mod = n => Math.floor(((parseInt(n) || 10) - 10) / 2);
  // Chase Complications (DMG 2024 p. 54): saves offered, DC, effect
  const URBAN = {
    1: { text: 'A cart or another large obstacle blocks the way', save: ['dex'], dc: 10, fail: { terrain: 10 } },
    2: { text: 'A crowd blocks the way', save: ['str', 'dex', 'cha'], dc: 10, fail: { terrain: 10 } },
    3: { text: 'A maze of barrels, crates or similar obstacles', save: ['dex', 'int'], dc: 10, fail: { terrain: 10 } },
    4: { text: 'The ground is slippery with rain, spilled oil or some other liquid', save: ['dex'], dc: 10, fail: { prone: true } },
    5: { text: 'A brawl in progress', save: ['str', 'dex', 'cha'], dc: 15, fail: { dmg: ['2d4', 'Bludgeoning'], terrain: 10 } },
    6: { text: 'A sharp turn to avoid colliding with something impassable', save: ['dex'], dc: 10, fail: { dmg: ['1d4', 'Bludgeoning'] } },
  };
  const WILD = {
    1: { text: 'A Swarm of Insects: the swarm uses one of its actions on the participant (play it by hand)', note: true },
    2: { text: 'A stream or ravine blocks the path', save: ['str', 'dex'], dc: 10, fail: { terrain: 10 } },
    3: { text: 'Blowing sand, dirt, ash, snow or pollen', save: ['con'], dc: 10, fail: { blind: true } },
    4: { text: 'A sudden drop', save: ['dex'], dc: 10, fail: { fall: 10 } },
    5: { text: 'A patch of razorvine (the participant tries the save rather than spending 10 feet)', save: ['dex'], dc: 15, fail: { dmg: ['1d10', 'Slashing'] } },
    6: { text: 'A creature native to the area notices the participant', save: ['wis', 'cha'], dc: 10, fail: { joins: true } },
  };
  C.TABLES = { urban: URBAN, wild: WILD };
  C.state = () => P.chase || null;
  const save = () => { if (typeof saveData === 'function') saveData(); };
  const foeOf = id => (S.enemies || []).find(e => String(e.id) === String(id)) || null;
  const block = e => { try { const M = window.SRDEngine && SRDEngine.MONSTERS; return (M && e && typeof e.monster === 'string' && M[e.monster]) || (e && typeof e.monster === 'object' ? e.monster : null) || null; } catch (x) { return null; } };
  const foeAbil = (e, a) => { const b = block(e); return b && b.abilities ? mod(b.abilities[a]) : 0; };
  const foeSave = (e, a) => { const b = block(e); const s = b && b.saves && b.saves[a]; return s !== undefined && s !== null ? parseInt(s) || 0 : foeAbil(e, a); };
  const foePP = e => { const b = block(e); if (b && b.passivePerception) return parseInt(b.passivePerception) || 10; const m = b && /Passive Perception (\d+)/i.exec(String(b.senses || '')); return m ? parseInt(m[1]) : 10 + foeAbil(e, 'wis'); };
  const foeStealth = e => { const b = block(e); return b && b.skills && b.skills.stealth !== undefined ? parseInt(b.skills.stealth) || 0 : foeAbil(e, 'dex'); };
  // a skill check of the member on screen with named Advantage / Disadvantage (as js/character.js quickRoll)
  function pcCheck(skill, ab, advWhy, disWhy) {
    const reasons = advSources(`check_${ab}`).concat(window.FX ? FX.advExtra(`skill_${skill}`) : []); if (advWhy) reasons.push(advWhy);
    const dis = (window.FX ? FX.disFor(`skill_${skill}`) : []).concat(disWhy ? [disWhy] : []);
    const bonus = skillTotal(skill).total, r = d20Test('check', ab, { adv: reasons.length > 0, reasons: [...new Set(reasons)], dis: dis.length ? dis.join(', ') : false });
    const ex = r.extra && r.extra.total ? r.extra : null; let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
    const fx = window.FX && !r.autoFail ? FX.adjustD20('check', r, total, { ability: ab, proficient: !!(S.skills || {})[skill] }) : null;
    if (fx) { total = fx.total; r.notes.push(fx.note); }
    logMsg(r.autoFail ? `🎲 **${NAMES[skill]} Check**: **automatic FAIL**` : `🎲 **${NAMES[skill]} Check**: d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**` + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
    return r.autoFail ? -99 : total;
  }
  const pcSave = (a, dc, label) => { const t = quickRoll(a, true, null, dc); const ok = t >= dc; logMsg(`${ok ? '✅' : '❌'} ${label}: ${t === -99 ? 'automatic failure' : t} vs DC ${dc}.`); return ok; };
  const d20 = mode => { const a = die(20), b = die(20); return mode === 'adv' ? Math.max(a, b) : mode === 'dis' ? Math.min(a, b) : a; };

  C.start = (o = {}) => {
    if (S.combat && S.combat.active) { logMsg('🚫 End the fight first: a chase is run outside a fight.'); return null; }
    const foes = (o.foes || []).map(foeOf).filter(e => e && e.hp > 0);
    const pcs = P.members.filter(m => !(typeof memberDead === 'function' && memberDead(m)));
    if (!foes.length || !pcs.length) { logMsg('🚫 A chase needs at least one foe and one character.'); return null; }
    const dist = Math.max(5, parseInt(o.distance) || 60);
    const list = [];
    pcs.forEach(m => asMember(m.id, () => { const con = abilMod('con'); list.push({ kind: 'pc', id: m.id, name: $('charName').value || 'Character', init: rollPlayerInitiative(true).total, free: Math.max(1, 3 + con), dashes: 0 }); }));
    foes.forEach(e => { const con = foeAbil(e, 'con'); list.push({ kind: 'foe', id: e.id, name: e.name, init: die(20) + (parseInt(e.initBonus) || foeAbil(e, 'dex')), free: Math.max(1, 3 + con), dashes: 0, exh: 0 }); });
    list.sort((a, b) => b.init - a.init);
    const flee = !!o.flee;
    list.forEach(p => { p.quarry = (p.kind === 'pc') === flee; p.pos = p.quarry ? dist : 0; p.state = 'in'; p.grp = 1; p.mode = 'dash'; });
    P.chase = { round: 0, where: o.where === 'urban' ? 'urban' : 'wild', factor: o.factor === 'adv' || o.factor === 'dis' ? o.factor : '', flee, list };
    foes.forEach(e => { if (!flee && e.fled) e.chased = true; });
    logMsg(`🏃 **A chase begins**: ${flee ? 'the party flees from' : 'the party pursues'} ${foes.map(e => e.name).join(', ')}, ${dist} feet apart (${P.chase.where === 'urban' ? 'urban' : 'wilderness'}). Initiative: ${list.map(p => `${p.name} ${p.init}`).join(', ')}.`);
    save(); return P.chase;
  };
  // A participant on its turn, as a fight judges it (js/battle.js speedNow, js/combat.js pcRestrictions / enemyRestrictions): one look
  // at its sheet. sp: its Speed with conditions, Exhaustion, a Fly Speed from a spell or an item and a mount's Speed counted (a
  // Speed box of 0 is Speed 0 whatever adds to Speed; "0ft, fly 40" moves on the Fly Speed; a foe's walking Speed of 0 is 0).
  // hold: why it can't move this turn (Grappled, Paralyzed, its mount held); with none and no Speed it drops out.
  // noDash: why it can't Dash (Incapacitated). ride: the mount carrying it. prone: it has to stand up first.
  const PLAIN = /^(Exhaustion \d+: )?Speed 0$/;
  const stateOf = p => {
    if (p.kind === 'pc') return asMember(p.id, () => {
      const r = pcRestrictions(), why = r.blocked.move || '', mid = !why && window.Mounts ? Mounts.mountOf(String(P.activeId)) : null;
      const sp = Math.max(0, parseInt(mid ? Mounts.rideSpeed(true) : Battle.speedNow()) || 0), mount = mid && memberById(mid);
      return { hp: parseInt($('charHP').value) || 0, sp, hold: sp || PLAIN.test(why) ? '' : why || (mid ? `${mount ? memberName(mount) : 'its mount'} can't move` : 'no movement this turn'), noDash: r.blocked.action || '', ride: mid && mount ? memberName(mount) : '', prone: !mid && isOn((S.conditions || {}).prone) };
    });
    const e = foeOf(p.id); if (!e || e.hp <= 0) return { hp: 0 };
    const r = enemyRestrictions(e), why = r.blocked.move || '', own = Math.max(0, (parseInt(r.speed) || 0) - 5 * (p.exh || 0));
    const sp = why ? 0 : window.Range && Range.slowed ? Range.slowed(e, own) : own;   // Slow, a mastery's Speed penalty: as in a fight
    return { hp: e.hp, sp, hold: sp ? '' : why && !PLAIN.test(why) ? why : own && !why ? 'its Speed is reduced to 0' : '', noDash: r.blocked.action || '', ride: '', prone: isOn((e.conditions || {}).prone) };
  };
  // The mount carrying p in this chase (null: p moves itself). The pair is one participant: it moves on the mount's turn.
  const carrier = (c, p) => {
    const mid = p.kind === 'pc' && window.Mounts ? Mounts.mountOf(String(p.id)) : null; if (!mid) return null;
    const m = c.list.find(x => x.kind === 'pc' && String(x.id) === String(mid) && x.state === 'in');
    return m && stateOf(p).ride ? m : null;
  };
  function applyComplication(p, cx) {
    logMsg(`⚠️ Complication for **${p.name}**: ${cx.text}.`);
    if (cx.note) return 0;
    let ok;
    if (p.kind === 'pc') ok = asMember(p.id, () => { const best = cx.save.slice().sort((a, b) => saveBonus(b) - saveBonus(a))[0]; return pcSave(best, cx.dc, `${p.name}'s ${ABILITY_NAMES[best]} save`); });
    else { const e = foeOf(p.id), best = cx.save.slice().sort((a, b) => foeSave(e, b) - foeSave(e, a))[0], t = d20() + foeSave(e, best); ok = t >= cx.dc; logMsg(`${ok ? '✅' : '❌'} ${p.name}'s ${ABILITY_NAMES[best]} save: ${t} vs DC ${cx.dc}.`); }
    if (ok) return 0;
    const f = cx.fail; let lose = 0;
    const hurt = (dice, type) => { const r = rollDice(dice); if (p.kind === 'pc') asMember(p.id, () => { const inc = window.FX && FX.incoming ? FX.incoming([{ amount: r.total, type: type.toLowerCase() }], {}) : null; const n = inc ? inc.total : r.total; logMsg(`💥 ${p.name} takes ${r.text} = ${n} ${type}.`); if (n > 0) damagePlayer(n, 'a chase complication'); }); else { const e = foeOf(p.id); if (e) logMsg(`💥 ${e.name} takes ${r.text} ${type} · ${damageEnemy(e, r.total)}`); } };
    if (f.terrain) { lose += f.terrain; logMsg(`🪨 10 feet of Difficult Terrain for ${p.name} (10 feet less this turn).`); }
    if (f.dmg) hurt(f.dmg[0], f.dmg[1]);
    if (f.fall) hurt('1d6', 'Bludgeoning');                                   // a 10-foot fall: 1d6 and Prone
    if (f.prone || f.fall) { if (p.kind === 'pc') asMember(p.id, () => setCondition('prone', true, 'a chase complication', null, true)); else { const e = foeOf(p.id); if (e && !(window.Situations && Situations.condImmune(e, 'prone'))) { e.conditions = e.conditions || {}; e.conditions.prone = { source: 'a chase complication' }; } } p.prone = true; logMsg(`⬇️ ${p.name} has the Prone condition.`); }
    if (f.blind) { p.blind = true; logMsg(`🌫️ ${p.name} is Blinded until the end of its turn: half Speed.`); }
    if (f.joins) logMsg(`🐺 A creature native to the area joins the chase with ${p.name} as its quarry (add it by hand).`);
    return lose;
  }
  // one participant's turn: complication waiting for it, its move, its Dash, and its own complication roll
  function turn(c, p, idx) {
    if (p.state !== 'in') return;
    const mt = carrier(c, p);
    if (mt) {   // carried: no move, Dash or complication of its own (one waiting for it goes to the mount)
      if (p.pending) { mt.pending = [].concat(mt.pending || [], p.pending); delete p.pending; }
      p.pos = mt.pos; p.grp = grp(mt);
      if (p.mode === 'act') {
        const foesNear = c.list.filter(q => q.state === 'in' && q.quarry !== p.quarry && grp(q) === grp(p)).map(q => `${q.name} ${Math.abs(q.pos - p.pos)} ft`);
        logMsg(`⚔️ ${p.name} rides ${mt.name} and attacks or casts${foesNear.length ? `: ${foesNear.join(', ')} away` : ''}. Roll it from the sheet; no Opportunity Attacks between participants.`);
        p.mode = 'dash';
      }
      return;
    }
    let lose = 0; if (p.pending) { [].concat(p.pending).forEach(cx => { lose += applyComplication(p, cx); }); delete p.pending; }
    const st = stateOf(p);
    if (st.hp <= 0) { p.state = 'out'; if (p.kind === 'pc') logMsg(`💤 ${p.name} drops out of the chase (0 Hit Points).`); return; }
    if (st.hold) { p.blind = false; logMsg(`🛑 ${p.name} can't move this turn (${st.hold}).`); return; }   // still in the chase: a pursuer that reaches it catches it (blind: that lasted this turn only)
    let sp = st.sp;
    if (!sp) { p.state = 'out'; logMsg(`🛑 ${p.name} drops out of the chase (Speed 0).`); return; }
    if (st.prone) p.prone = true;   // Prone from before the chase: standing up costs half its Speed
    if (p.prone) { lose += Math.floor(sp / 2); p.prone = false; if (p.kind === 'pc') asMember(p.id, () => setCondition('prone', false, 'manual', null, true)); else { const e = foeOf(p.id); if (e && e.conditions) delete e.conditions.prone; } }
    if (p.blind) { sp = Math.floor(sp / 2); p.blind = false; }
    // a rider is carried: the mount Dashes, so the Dash is not one of the rider's own (no Constitution save for it)
    const act = p.mode === 'act', dash = !act && !st.noDash, move = Math.max(0, (dash ? sp * 2 : sp) - lose);
    const riders = p.kind === 'pc' && window.Mounts ? c.list.filter(q => q.state === 'in' && carrier(c, q) === p) : [];
    const on = st.ride ? ` on ${st.ride}` : riders.length ? `, carrying ${riders.map(q => q.name).join(' and ')}` : '';
    p.pos += move; if (dash && !st.ride) p.dashes++;
    riders.forEach(q => { q.pos = p.pos; q.grp = grp(p); });
    if (!act && !dash) logMsg(`🚶 ${p.name} moves ${move} feet${on}${lose ? ` (${lose} lost)` : ''} and can't Dash (${st.noDash}).`);
    else if (act) {
      const foesNear = c.list.filter(q => q.state === 'in' && q.quarry !== p.quarry && grp(q) === grp(p)).map(q => `${q.name} ${Math.abs(q.pos - p.pos)} ft`);
      logMsg(`⚔️ ${p.name} moves ${move} feet${on}${lose ? ` (${lose} lost)` : ''} without Dashing, to attack or cast${foesNear.length ? `: ${foesNear.join(', ')} away` : ''}. ${p.kind === 'pc' ? 'Roll it from the sheet' : 'Play it by hand'}; no Opportunity Attacks between participants.`);
      p.mode = 'dash';
    } else logMsg(`🏃 ${p.name} dashes ${move} feet${on}${lose ? ` (${lose} lost)` : ''}.`);
    // the quarry it reached
    if (!p.quarry) c.list.filter(q => q.quarry && q.state === 'in' && grp(q) === grp(p) && p.pos >= q.pos).forEach(q => { q.state = 'caught'; logMsg(`🤚 **${p.name} catches ${q.name}!**`); const e = q.kind === 'foe' ? foeOf(q.id) : null; if (e) { delete e.fled; delete e.chased; } });
    // a Dash past the free ones: DC 10 Constitution save or Exhaustion
    if (dash && !st.ride && p.dashes > p.free) {
      if (p.kind === 'pc') asMember(p.id, () => { if (!pcSave('con', 10, `${p.name}'s Constitution save (Dash ${p.dashes}, ${p.free} free)`)) changeExhaustion(1); });
      else { const e = foeOf(p.id), t = d20() + foeSave(e, 'con'); if (t < 10) { p.exh = (p.exh || 0) + 1; logMsg(`😩 ${p.name}: ${t} vs DC 10 on Dash ${p.dashes}: 1 Exhaustion level (Speed -5).`); } }
    }
    // its complication roll hits the next participant in the order
    const r = die(12), cx = (c.where === 'urban' ? URBAN : WILD)[r];
    const next = c.list.slice(idx + 1).concat(c.list.slice(0, idx)).find(x => x.state === 'in' && !carrier(c, x));   // a carried rider has none of its own
    if (cx && next) { next.pending = [].concat(next.pending || [], [cx]); logMsg(`🎲 ${p.name}'s complication roll: ${r}: it waits for ${next.name}.`); }
  }
  const grp = p => p.grp || 1;
  // the lead pursuer's distance behind the nearest quarry in group g (null when that group's chase is over); gap(c): the closest group
  const gapOf = (c, g) => { const q = c.list.filter(x => x.quarry && x.state === 'in' && grp(x) === g), pu = c.list.filter(x => !x.quarry && x.state === 'in' && grp(x) === g); if (!q.length || !pu.length) return null; return Math.min(...q.map(x => x.pos)) - Math.max(...pu.map(x => x.pos)); };
  const groups = c => [...new Set(c.list.map(grp))].sort();
  const gap = c => { const v = groups(c).map(g => gapOf(c, g)).filter(x => x !== null); return v.length ? Math.min(...v) : null; };
  // a rider and its mount split off together
  C.split = (id, g) => { const c = P.chase; const p = c && c.list.find(x => String(x.id) === String(id) && x.state === 'in'); if (!p) return false; p.grp = Math.max(1, Math.min(3, parseInt(g) || 1)); const mt = carrier(c, p); if (mt) mt.grp = p.grp; c.list.forEach(q => { if (q.state === 'in' && carrier(c, q) === p) q.grp = p.grp; }); logMsg(`↔️ ${p.name} splits off: group ${p.grp}.`); save(); return true; };
  C.setMode = (id, mode) => { const c = P.chase; const p = c && c.list.find(x => String(x.id) === String(id)); if (!p) return false; p.mode = mode === 'act' ? 'act' : 'dash'; save(); return true; };
  C.reverse = g => {
    const c = P.chase; if (!c) return false; g = parseInt(g) || 1;
    const ps = c.list.filter(x => x.state === 'in' && grp(x) === g); if (!ps.some(x => x.quarry) || !ps.some(x => !x.quarry)) return false;
    const top = Math.max(...ps.map(x => x.pos));
    ps.forEach(x => { x.quarry = !x.quarry; x.pos = top - x.pos; });
    logMsg(`🔄 **The tables turn**${groups(c).length > 1 ? ` (group ${g})` : ''}: ${ps.filter(x => !x.quarry).map(x => x.name).join(', ')} now chase${ps.filter(x => !x.quarry).length === 1 ? 'es' : ''} ${ps.filter(x => x.quarry).map(x => x.name).join(', ')}.`);
    save(); return true;
  };
  C.round = outOfSight => {
    const c = P.chase; if (!c) return null;
    c.round++; logMsg(`🏃 **Chase, round ${c.round}**`);
    c.list.forEach((p, i) => turn(c, p, i));
    // Initiative count 0: each quarry still running tries to slip away
    const ppOf = x => x.kind === 'pc' ? asMember(x.id, () => 10 + skillTotal('perception').total) : foePP(foeOf(x.id));
    c.list.filter(q => q.quarry && q.state === 'in').forEach(q => {
      const pursuers = c.list.filter(x => !x.quarry && x.state === 'in' && grp(x) === grp(q));
      if (!pursuers.length) { q.state = 'escaped'; logMsg(`💨 **${q.name} gets away**: no pursuer followed it${groups(c).length > 1 ? ` (group ${grp(q)})` : ''}.`); const e = q.kind === 'foe' ? foeOf(q.id) : null; if (e) { e.fled = true; delete e.chased; } return; }
      const pp = Math.max(0, ...pursuers.map(ppOf));
      if (!outOfSight) { logMsg(`👀 ${q.name} never left the lead pursuer's sight: no escape this round.`); return; }
      let t;
      if (q.kind === 'pc') t = asMember(q.id, () => pcCheck('stealth', 'dex', c.factor === 'adv' ? 'escape factor' : '', c.factor === 'dis' ? 'escape factor' : ''));
      else { const e = foeOf(q.id); t = d20(c.factor) + foeStealth(e); logMsg(`🎲 ${q.name}'s Stealth: ${t}${c.factor ? ` (${c.factor === 'adv' ? 'Advantage' : 'Disadvantage'})` : ''}.`); }
      if (t > pp) { q.state = 'escaped'; logMsg(`💨 **${q.name} escapes** (${t} against the pursuers' best Passive Perception ${pp}).`); const e = q.kind === 'foe' ? foeOf(q.id) : null; if (e) { e.fled = true; delete e.chased; } }
      else logMsg(`🔎 ${q.name} is still in sight (${t} against Passive Perception ${pp}).`);
    });
    const left = gap(c);
    if (left === null) C.end(); else logMsg(`📏 The lead pursuer is ${left} feet behind.`);
    save(); return P.chase;
  };
  C.end = () => {
    const c = P.chase; if (!c) return false;
    const by = s => c.list.filter(x => x.quarry && x.state === s).map(x => x.name);
    logMsg(`🏁 **The chase ends** after ${c.round} round${c.round === 1 ? '' : 's'}.${by('caught').length ? ` Caught: ${by('caught').join(', ')}.` : ''}${by('escaped').length ? ` Escaped: ${by('escaped').join(', ')}.` : ''}${by('in').length ? ` Still running: ${by('in').join(', ')}.` : ''}`);
    delete P.chase; save(); if (typeof renderEnemies === 'function') renderEnemies(); return true;
  };

  // ---------- the window ----------
  C.open = () => {
    const c = P.chase;
    if (!c) {
      const foes = (S.enemies || []).filter(e => e.hp > 0);
      openModal('🏃 Chase', `<p class="tiny muted">A chase runs outside a fight. Everyone Dashes each turn; complications, Exhaustion from extra Dashes, catching and escaping follow the DMG.</p>
        <div class="tiny"><label><input type="radio" name="chSide" value="flee" checked> The party flees</label> <label><input type="radio" name="chSide" value="pursue"> The party pursues</label></div>
        <div class="tiny" style="margin:6px 0">Foes: ${foes.length ? foes.map(e => `<label><input type="checkbox" data-chfoe="${esc(String(e.id))}" checked> ${esc(e.name)}${e.fled ? ' (fled)' : ''}</label>`).join(' ') : '<span class="muted">none on the table: add one first</span>'}</div>
        <div class="inline-group tiny" style="flex-wrap:wrap"><label>Distance <input id="chDist" type="number" min="5" step="5" value="60" style="width:60px"> ft</label>
        <label>Where <select id="chWhere"><option value="wild">Wilderness</option><option value="urban">Urban</option></select></label>
        <label>Escape factor <select id="chFactor"><option value="">None</option><option value="adv">Many things to hide behind, or a crowd (Advantage)</option><option value="dis">Few things to hide behind, or an open area (Disadvantage)</option></select></label></div>
        <button class="mini-btn" id="chStart" style="margin-top:8px"${foes.length ? '' : ' disabled'}>🏃 Start the chase</button>`);
      $('chStart').onclick = () => { const o = { flee: document.querySelector('#modalContent input[name="chSide"]:checked').value === 'flee', foes: [...document.querySelectorAll('#modalContent [data-chfoe]')].filter(x => x.checked).map(x => x.dataset.chfoe), distance: $('chDist').value, where: $('chWhere').value, factor: $('chFactor').value }; closeModal(); C.start(o); if (P.chase) C.open(); };
      return;
    }
    const row = p => `<div class="tracker-item"><span style="flex:2">${p.quarry ? '🦊' : '🐺'} ${esc(p.name)} <span class="tiny muted">init ${p.init}</span></span><span class="tiny" style="flex:2">${p.pos} ft · Dashes ${p.dashes}/${p.free} free${p.exh ? ` · Exhaustion ${p.exh}` : ''}${p.pending ? ' · ⚠️ complication waiting' : ''}</span><span class="tiny" style="flex:1;text-align:right">${p.state === 'in' ? `<select data-chmode="${esc(String(p.id))}" title="This round"><option value="dash">Dash</option><option value="act"${p.mode === 'act' ? ' selected' : ''}>Attack or cast</option></select> <select data-chgrp="${esc(String(p.id))}" title="Splitting up: each group is its own chase">${[1, 2, 3].map(n => `<option value="${n}"${grp(p) === n ? ' selected' : ''}>group ${n}</option>`).join('')}</select>` : p.state}</span></div>`;
    const g = gap(c);
    openModal('🏃 Chase', `<p class="tiny">Round ${c.round} · ${c.where === 'urban' ? 'Urban' : 'Wilderness'} · ${c.list.some(x => x.kind === 'pc' && x.quarry && x.state === 'in') ? 'the party flees' : 'the party pursues'}${g !== null ? ` · the lead pursuer is ${g} feet behind` : ''}.</p>${c.list.map(row).join('')}
      <div class="inline-group" style="flex-wrap:wrap;margin-top:8px"><button class="mini-btn" id="chOut">▶️ Next round: the quarry got out of sight</button><button class="mini-btn" id="chIn">▶️ Next round: still in sight</button>${groups(c).filter(gr => gapOf(c, gr) !== null).map(gr => `<button class="mini-btn ghost" data-chrev="${gr}">🔄 Turn the tables${groups(c).length > 1 ? ` (group ${gr})` : ''}</button>`).join('')}<button class="mini-btn ghost" id="chEnd">🏁 End the chase</button></div>`);
    document.querySelectorAll('#modalContent [data-chmode]').forEach(x => { x.onchange = () => C.setMode(x.dataset.chmode, x.value); });
    document.querySelectorAll('#modalContent [data-chgrp]').forEach(x => { x.onchange = () => { C.split(x.dataset.chgrp, x.value); C.open(); }; });
    document.querySelectorAll('#modalContent [data-chrev]').forEach(x => { x.onclick = () => { C.reverse(x.dataset.chrev); C.open(); }; });
    $('chOut').onclick = () => { closeModal(); C.round(true); if (P.chase) C.open(); };
    $('chIn').onclick = () => { closeModal(); C.round(false); if (P.chase) C.open(); };
    $('chEnd').onclick = () => { closeModal(); C.end(); };
  };
  C.extras = () => [{ id: 'fx:Chase', name: P.chase ? `Chase (round ${P.chase.round})` : 'Chase', cost: 'free', own: true, icon: '🏃', text: 'Flee from foes or pursue them, with the DMG chase rules.', run: C.open }];
})();
