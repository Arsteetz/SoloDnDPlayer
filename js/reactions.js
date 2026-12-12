// =====================================================================
// REACTIONS: Opportunity Attacks and the other reactions the app can
// roll by itself (2024 rules, SRD 5.2.1 "Opportunity Attacks",
// "Reactions", the Shield spell and monster stat blocks).
// ---------------------------------------------------------------------
// Who decides:
//   foes              roll automatically (one Reaction a round each)
//   Auto allies       roll automatically
//   Player characters decide with a switch on the card (use / keep the
//                     Reaction / ask in a browser box): Reactions.ask
// What is covered:
//   Opportunity Attack  a creature you can see leaves your reach with
//                       its own movement. Not after Disengage, a
//                       teleport or a push. One melee attack.
//   Shield (spell)      a hit that +5 AC would turn into a miss, or a
//                       foe's Magic Missile aimed at you (no damage)
//   Class features      Uncanny Dodge, Deflect Attacks... already roll
//                       in engine/features.js; a Player character's
//                       "Reaction features" switch can hold them back
//   Monsters            Parry, Riposte, Whirlwind of Sand (+N AC when
//                       hit) and Protective Magic (Shield, 3/Day); Flyby
//                       and Agile provoke no Opportunity Attacks
// On the grid map js/terrain.js calls Reactions.leave() before every
// step of a move. Without the map js/range.js calls theatreBackOff()
// and theatreLeave() when a character backs off or walks past a foe.
// A foe's used Reaction is foe.reacted (cleared when its turn starts).
// =====================================================================
(function () {
  if (!window.Battle || !window.Range) return;
  const B = window.Battle, RG = window.Range;
  const R = window.Reactions = {};
  const INCAP = INCAP_CONDITIONS;
  const on = (c, k) => !!(c && isOn(c[k]));
  const incap = c => INCAP.some(k => on(c, k));
  const liveFoe = e => e && e.hp > 0 && !e.gone && !e.fled;
  const isFoeKey = k => typeof k === 'string' && k.startsWith('e:');
  const foeOf = k => S.enemies.find(e => 'e:' + e.id === k) || null;
  const condsOfMember = m => (m.id === P.activeId ? S.conditions : (m.data || {}).conditions) || {};
  const hpOfMember = m => parseInt(m.id === P.activeId ? $('charHP').value : (m.data || {}).hp) || 0;
  const upMember = m => hpOfMember(m) > 0 && !incap(condsOfMember(m)) && !(typeof memberDead === 'function' && memberDead(m));
  const grid = () => !!(window.BattleMap && BattleMap.active() && window.Terrain);
  const tok = k => (grid() ? BattleMap.state().tokens[k] : null);
  // Does a Player character react? kind: 'Opportunity Attack' | 'Shield' | 'Reaction features'. The answer comes from the
  // character's switch on the card (FX.reactAnswer: use / keep / ask in a browser box), so nothing pops up unless "ask" was
  // chosen. Replace Reactions.ask to answer some other way.
  R.ask = (text, kind, cost) => (window.FX && FX.reactAnswer && kind ? FX.reactAnswer(kind, text, cost) : (typeof confirm === 'function' ? !!confirm(text) : true));     // cost: what it spends, for the "keep" line
  R.auto = m => !!m && m.control === 'auto';

  // ---------- reach ----------
  // The melee attacks a foe can make an Opportunity Attack with: [{ idx, reach }]
  const foeMelee = e => (e.attacks || []).map((a, idx) => ({ idx, a, r: RG.foeReach(a) })).filter(x => !x.r.ranged && !/multiattack/i.test(x.a.name || ''));
  const foeReachFt = e => Math.max(0, ...foeMelee(e).map(x => x.r.reach));
  // The weapons of the sheet on screen that can make one, best reach first; Unarmed Strike when there is none.
  function pcMelee() {
    const list = (S.weapons || []).filter(w => w && w.name && !w.placeholder && w.range !== 'ranged' && (typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0)).map(w => ({ w, reach: RG.weaponReach(w).reach || 5 }));
    if (!list.length) list.push({ w: { id: -77, name: 'Unarmed Strike', ability: 'str', dmgDice: '1', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }, reach: 5 });
    return list.sort((a, b) => b.reach - a.reach);
  }
  // Reach of a party member who is not on screen (from its saved sheet).
  function memberReach(m) {
    if (m.id === P.activeId) return pcMelee()[0].reach;
    const ws = ((m.data || {}).weapons || []).filter(w => w && w.name && w.range !== 'ranged');
    return Math.max(5, ...ws.map(w => RG.weaponReach(w).reach || 5));
  }
  R.memberReach = memberReach;
  const memberReactionFree = m => {
    if (m.id === P.activeId) return window.FX ? FX.reactionFree() : !(S.fx && S.fx.reactionUsed);
    const d = m.data || {}; return !(d.fx && d.fx.reactionUsed) && !(d.effects || []).some(x => x.mods && x.mods.slowed);      // Slow: no Reactions
  };
  const foeCanReact = e => liveFoe(e) && !e.reacted && !incap(e.conditions) && !(typeof enemyRestrictions === 'function' && (enemyRestrictions(e).blocked || {}).reaction);
  const invisible = c => on(c, 'invisible');
  const charmedBy = (c, id) => !!(c && c.charmed && isOn(c.charmed) && String(c.charmed.source) === String(id));

  // ---------- who threatens a mover ----------
  // [{ key, reach }] : everyone who could make an Opportunity Attack against token `key` right now.
  R.threats = key => {
    if (!S.combat.active) return [];
    if (isFoeKey(key)) {
      const e = foeOf(key); if (!e || e._disengaged === `${S.combat.round}:${S.combat.turn}` || invisible(e.conditions)) return [];
      if (window.Monsters && Monsters.noOA && Monsters.noOA(e)) return [];       // Flyby, Agile (js/monsters.js)
      return P.members.filter(m => upMember(m) && memberReactionFree(m) && !charmedBy(condsOfMember(m), e.id)).map(m => ({ key: String(m.id), reach: memberReach(m) }));
    }
    const m = memberById(key); if (!m) return [];
    if (key === String(P.activeId) && B.turn().disengaged) return [];
    if (invisible(condsOfMember(m))) return [];
    return S.enemies.filter(e => foeCanReact(e) && foeReachFt(e) > 0 && !charmedBy(e.conditions, key) && !on(e.conditions, 'blinded')).map(e => ({ key: 'e:' + e.id, reach: foeReachFt(e) }));
  };
  // Part of the path cache key in js/terrain.js: whose Reaction is spent.
  R.sig = () => P.members.map(m => (memberReactionFree(m) ? '' : 'r')).join(',');

  // ---------- the attacks ----------
  // A foe's Opportunity Attack against a party member. Returns true when the member can't go on (down).
  function foeOA(e, mid, reachNow) {
    const m = memberById(mid); if (!m || !foeCanReact(e)) return false;
    const opts = foeMelee(e).filter(x => x.r.reach >= reachNow); if (!opts.length) return false;
    const avg = a => (a.damage || []).reduce((n, d) => { const mm = /(\d+)d(\d+)\s*([+-]\s*\d+)?/.exec(String(d.dice || '')); return n + (mm ? +mm[1] * (+mm[2] + 1) / 2 + (parseInt(String(mm[3] || '0').replace(/\s/g, '')) || 0) : 0); }, 0) + (parseInt(a.toHit) || 0);
    const best = opts.sort((x, y) => avg(y.a) - avg(x.a))[0];
    e.reacted = true;
    logMsg(`↩️ **Opportunity Attack**: ${typeof memberName === 'function' ? memberName(m) : 'A character'} leaves ${e.name}'s reach, and it uses its Reaction.`);
    const back = P.activeId;
    try { R.inOA = true; enemyAttack(e.id, best.idx, mid); } finally { R.inOA = false; }
    const down = !upMember(memberById(mid));
    if (P.activeId !== back && memberById(back)) switchMember(back, true);
    return down;
  }
  // A party member's Opportunity Attack against a foe. Returns true when the foe can't go on (down, or Sentinel's Halt).
  // o (feats, js/feats.js): { why: what the foe does ("leaves X's reach"), title: the log's name for the attack, oa: false when it
  // isn't an Opportunity Attack (Polearm Master's Reactive Strike), weapons: list -> the weapons that may make it }
  function pcOA(m, e, gapNow, o = {}) {
    if (!upMember(m) || !memberReactionFree(m) || !liveFoe(e)) return false;
    const back = P.activeId, name = typeof memberName === 'function' ? memberName(m) : 'Your character';
    if (m.id !== back) switchMember(m.id, true);
    let down = false;
    try {
      const pick = (o.weapons ? o.weapons(pcMelee()) : pcMelee()).filter(x => x.reach >= gapNow)[0];
      const blocked = !pick || (window.FX && !FX.reactionFree()) || (typeof pcAttackBlock === 'function' && pcAttackBlock(e.id));
      const why = o.why || `leaves ${name}'s reach`, title = o.title || 'Opportunity Attack', oa = o.oa !== false;
      if (!blocked) {
        const yes = R.auto(m) || R.ask(`${e.name} ${o.why ? o.why : `is leaving ${name}'s reach`}.\n\nUse ${name}'s Reaction for ${/^[AEIOU]/.test(title) ? 'an' : 'a'} ${title} with ${pick.w.name}?`, 'Opportunity Attack');
        if (yes) {
          logMsg(`↩️ **${title}**: ${e.name} ${why}, and ${name} uses a Reaction.`);
          let res = null;
          try { R.inOA = oa; if (window.FX && FX.attackWith) { res = FX.attackWith(pick.w, { target: e, keepTurn: true, reaction: true }); if (FX.flushAfter) FX.flushAfter(); } }
          finally { R.inOA = false; }
          if (window.FX && FX.reactionFree()) FX.useReaction(); else if (!window.FX) { S.fx = S.fx || {}; S.fx.reactionUsed = true; }
          down = !liveFoe(e);
          // Sentinel (Halt): an Opportunity Attack hit drops the creature's Speed to 0 for the rest of the turn
          if (!down && oa && res && res.hit && window.Feats && Feats.has('Sentinel')) { down = true; logMsg(`🛑 **Sentinel**: ${e.name}'s Speed drops to 0 for the rest of the turn.`); }
        } else declined[m.id + '>' + e.id] = 1;
      }
    } finally { if (P.activeId !== back && memberById(back)) switchMember(back, true); }
    if (typeof saveData === 'function') saveData();
    return down;
  }
  R.pcStrike = (m, e, gapNow, o) => pcOA(m, e, gapNow, o);   // Sentinel's Guardian, Polearm Master's Reactive Strike (js/feats.js)

  // ---------- on the grid map (called by js/terrain.js) ----------
  let declined = {};                              // "member>foe": said no during this move, so it isn't asked again
  R.moveStarts = () => { declined = {}; };
  const gapPos = (reactorKey, moverKey, pos) => { const o = tok(reactorKey), I = BattleMap._; if (!o) return Infinity; return Terrain.gapFn(o.x, o.y, I.sizeOf(reactorKey), o.z || 0, pos.x, pos.y, I.sizeOf(moverKey), pos.z !== undefined ? pos.z : ((tok(moverKey) || {}).z || 0)); };
  // Token `key` is about to step from `from` to `to`. Rolls the Opportunity Attacks this provokes.
  // Returns 'stop' when the mover can't finish the move (it went down), else undefined.
  R.leave = (key, from, to) => {
    if (!S.combat.active || !grid()) return;
    const list = R.threats(key); let stop = false;
    for (let i = 0; i < list.length && !stop; i++) {
      const t = list[i], before = gapPos(t.key, key, from), after = gapPos(t.key, key, to);
      if (!(before <= t.reach && after > t.reach)) continue;
      if (Terrain.total(t.key, key)) continue;                         // can't see it, can't hit it
      if (window.Grapple && Grapple.held && Grapple.held(key).some(e => 'e:' + e.id === t.key)) continue;   // it is dragged along (js/terrain.js)
      if (isFoeKey(t.key)) stop = foeOA(foeOf(t.key), key, before);
      else { const m = memberById(t.key), e = foeOf(key); if (m && e && !declined[m.id + '>' + e.id]) stop = pcOA(m, e, before); }
    }
    if (!stop && R.entering) stop = !!R.entering(key, from, to, (rk, pos) => gapPos(rk, key, pos));   // Polearm Master (js/feats.js)
    return stop ? 'stop' : undefined;
  };

  // ---------- without the map (called by js/range.js) ----------
  const liveDist = (e, mid) => RG.dist(e, mid);
  // The character on screen backs off n ft from everyone: every foe whose reach it leaves may attack.
  R.theatreBackOff = n => {
    if (!S.combat.active || B.turn().disengaged) return;
    const me = String(P.activeId);
    S.enemies.filter(e => foeCanReact(e) && !charmedBy(e.conditions, me)).forEach(e => {
      const reach = foeReachFt(e), d = liveDist(e);
      if (reach && d <= reach && d + n > reach && upMember(memberById(me))) foeOA(e, me, d);
    });
  };
  // The character on screen walks `step` ft toward foe `toward`: the other foes that held it in reach may attack.
  R.theatreLeave = (toward, step) => {
    if (!S.combat.active || B.turn().disengaged || !step) return;
    const me = String(P.activeId);
    S.enemies.filter(e => e !== toward && foeCanReact(e) && !charmedBy(e.conditions, me)).forEach(e => {
      const reach = foeReachFt(e), d = liveDist(e);
      if (reach && d <= reach && upMember(memberById(me))) { foeOA(e, me, d); e.dist = d + step; }
    });
  };
  // A foe runs from the fight (solo/dm.js): everyone who has it in reach may attack. Returns true if it was dropped.
  R.flees = e => {
    if (!S.combat.active || !liveFoe(e)) return false;
    if (window.Monsters && Monsters.noOA && Monsters.noOA(e)) { logMsg(`🪽 ${e.name} leaves without provoking Opportunity Attacks (${Monsters.noOA(e)}).`); return false; }
    let down = false; declined = {};
    P.members.forEach(m => {
      if (down || !upMember(m) || !memberReactionFree(m)) return;
      const d = grid() && tok('e:' + e.id) && tok(String(m.id)) ? BattleMap.feet(e, m.id) : liveDist(e, m.id);
      if (d === null || d === undefined || d > memberReach(m)) return;
      if (grid() && tok('e:' + e.id) && tok(String(m.id)) && Terrain.total(String(m.id), e)) return;
      down = pcOA(m, e, d);
    });
    return down;
  };

  // ---------- when a foe's attack hits a character: the Shield spell ----------
  // ctx { foe, attack, total, ac, roll }. Returns { line } after casting Shield (the caller reads the new AC), else null.
  R.onHit = ctx => (!S.combat.active || ctx.roll === 20 || ctx.total >= ctx.ac + 5) ? null : shield(name => `${ctx.foe.name}'s ${ctx.attack.name} hits ${name} (${ctx.total} vs AC ${ctx.ac}).`, 'turns this hit into a miss');
  // a foe's Magic Missile targets the character on screen (js/monsters.js): Shield means no damage from it
  R.onMissile = ctx => S.combat.active ? shield(name => `${ctx.foe.name} casts ${ctx.spell} at ${name} (${ctx.darts} darts).`, `and ${ctx.spell} deals no damage`) : null;
  // asked: the question's first sentence for a name; gain: what +5 AC does now
  function shield(asked, gain) {
    const m = memberById(P.activeId); if (!m) return null;
    if (window.FX ? !FX.reactionFree() : (S.fx && S.fx.reactionUsed)) return null;
    let sp = (S.spells || []).find(s => /^shield$/i.test(String(s.name || '').trim()) && s.scroll === undefined && !s.fromScroll); if (sp && sp.prepared === false) sp = null;
    const slots = S.spellSlots || {}; if (sp && !Object.keys(slots).some(l => +l >= 1 && slots[l] && slots[l].max - slots[l].used > 0) && !(window.Spells && Spells.freeCast && Spells.freeCast(sp))) sp = null;   // or its free cast (Magic Initiate)
    const scroll = !sp && window.Scrolls && Scrolls.reactionScroll ? Scrolls.reactionScroll('Shield') : null;   // else a Shield scroll it can read (js/scrolls.js)
    if (!sp && !scroll) return null;
    const name = $('charName').value || 'You';
    if (!R.auto(m) && !R.ask(`${asked(name)}\n\n${scroll ? 'Read a Shield scroll' : 'Cast Shield'} as a Reaction? +5 AC until the start of ${whose(name)} next turn ${gain}.`, 'Shield', scroll ? 'a Shield scroll' : null)) return null;
    Spells.reacting = true;      // the one moment Shield may be cast in a fight (js/spellcast.js)
    try {
      if (scroll) { const c0 = Spells.castCount || 0; Scrolls.read(scroll.item.id); if ((Spells.castCount || 0) === c0) return null; }
      else if (!castSpell(sp.id, {})) return null;
    } finally { Spells.reacting = false; }
    if (window.FX && FX.reactionFree()) FX.useReaction(); else if (!window.FX) { S.fx = S.fx || {}; S.fx.reactionUsed = true; }
    return { line: `🛡️ Shield is up: ${name} ${verbFor(name, 'has')} +5 AC.` };   // the cast (or the scroll) logged itself just before: no second "casts Shield"
  }

  // ---------- when a character's attack hits a foe: Parry, Riposte, Whirlwind of Sand, Protective Magic ----------
  const monsterOf = e => (window.Terrain && Terrain.monsterOf ? Terrain.monsterOf(e) : ((window.SRDEngine && SRDEngine.MONSTERS) || {})[e.slug || e.monster || ''] || null);
  // ctx { total, ac, melee }. Returns { ac, line, riposte } when the foe spends its Reaction to raise its AC, else null.
  R.foeParry = (e, ctx) => {
    if (!S.combat.active || !e || !foeCanReact(e)) return null;
    const m = monsterOf(e); const list = (m && m.reactions) || e.reactions || []; let out = null;
    list.forEach(rx => {
      if (out) return; const text = String(rx.text || '');
      let add = 0, label = rx.name;
      const mm = /adds (\d+) to its AC/i.exec(text);
      if (mm && /hit by an? (melee )?attack roll/i.test(text)) { if (/hit by a melee attack roll/i.test(text) && !ctx.melee) return; add = +mm[1]; }
      else if (/casts Counterspell or Shield/i.test(text)) { const left = rx.perDay ? rx.perDay - ((e.rxUsed || {})[rx.name] || 0) : 1; if (left <= 0) return; add = 5; label = `${rx.name} (Shield)`; }
      if (!add || ctx.total < ctx.ac || ctx.total >= ctx.ac + add) return;      // only when it turns the hit into a miss
      if (rx.perDay) { e.rxUsed = e.rxUsed || {}; e.rxUsed[rx.name] = (e.rxUsed[rx.name] || 0) + 1; }
      e.reacted = true;
      if (/Shield/.test(label)) { e.effects = (e.effects || []).filter(x => x.name !== 'Shield'); }
      out = { ac: add, riposte: /On a miss[^.]*makes one (\w+) attack/i.exec(text), line: `↩️ *${e.name} uses its Reaction, **${label}**: +${add} AC against this attack (AC ${ctx.ac + add}).*${/teleports/i.test(text) ? ' *It may also teleport up to 60 ft: move its token.*' : ''}` };
    });
    if (out && out.riposte) setTimeout(() => { try { R.afterParry(e, out); if (typeof B.render === 'function') B.render(); } catch (x) { console.warn(x); } }, 0);   // after the attack that missed is logged
    return out;
  };
  // Riposte: after the parried attack misses, one attack back.
  R.afterParry = (e, pa) => {
    if (!pa || !pa.riposte || !liveFoe(e)) return;
    const idx = (e.attacks || []).findIndex(a => new RegExp(pa.riposte[1], 'i').test(a.name || '')); if (idx < 0) return;
    const d = grid() && tok('e:' + e.id) && tok(String(P.activeId)) ? BattleMap.feet(e, P.activeId) : RG.dist(e);
    if (d > (RG.foeReach(e.attacks[idx]).reach || 5)) return;
    logMsg(`↩️ **Riposte**: ${e.name} strikes back.`);
    const was = e.reacted; e.reacted = false; try { R.inOA = true; R.riposte = true; enemyAttack(e.id, idx, P.activeId); } finally { R.inOA = false; R.riposte = false; e.reacted = was || true; }
  };

  // ---------- class reactions to damage: ask a Player character first ----------
  const DAMAGE_RX = { deflectAttacks: 'Deflect Attacks', uncannyDodge: 'Uncanny Dodge', cuttingWords: 'Cutting Words', stonesEndurance: "Stone's Endurance", superiorDefense: "Superior Hunter's Defense", stormsThunder: "Storm's Thunder", retaliation: 'Retaliation' };
  if (window.FX && FX.incoming && FX.profile) {
    const inc = FX.incoming;
    FX.incoming = (typed, ctx, ...rest) => {
      const m = memberById(P.activeId); let hold = false, want = false;
      try {
        if (ctx && ctx.attack && S.combat.active && m && !R.auto(m) && FX.reactionFree()) {
          const hooks = (FX.profile() || {}).hooks || {}; const names = Object.keys(DAMAGE_RX).filter(k => hooks[k]).map(k => DAMAGE_RX[k]);
          const total = (typed || []).reduce((n, d) => n + (d.amount || 0), 0);
          if (names.length && !R.ask(`${ctx.source ? ctx.source.name : 'An attack'} hits ${$('charName').value || 'you'} for ${total} damage.\n\nUse your Reaction (${names.join(' or ')}) if it applies?`, 'Reaction features')) { hold = true; S.fx.reactionUsed = true; }
          else if (names.length) { want = true; S.fx.rxWanted = true; }   // the player said use: Uncanny Dodge and the like take any hit, not only a big one (engine/features.js)
        }
      } catch (x) { console.warn(x); }
      try { return inc(typed, ctx, ...rest); } finally { if (hold) S.fx.reactionUsed = false; if (want) delete S.fx.rxWanted; }
    };
  }

  // ---------- before a foe's attack roll: Warding Flare (Light Domain, phb pack) ----------
  // A party member with a use left and a Reaction, up, able to see and within 30 ft of the attacker, gives the roll Disadvantage.
  // Asked of a Player character (its "Reaction features" switch), automatic for an Auto ally; not offered when the roll already
  // has Disadvantage. Improved Warding Flare (Cleric 6): the attack's target gains 2d6 + the Cleric's WIS modifier Temporary HP.
  // The target is the character on screen (enemyAttack shows it first). ctx { foe, attack }. Returns { dis, line } or null.
  const ATTACK_RX = ['Warding Flare'];
  R.attackOnly = name => ATTACK_RX.includes(name);      // a Reaction to a foe's attack roll: no button use on your own turn (js/features-ui.js)
  R.beforeAttack = ctx => {
    const e = ctx && ctx.foe; if (!S.combat.active || !e || invisible(e.conditions)) return null;
    const target = $('charName').value || 'you';
    for (const m of P.members) {
      if (!upMember(m) || !memberReactionFree(m) || on(condsOfMember(m), 'blinded')) continue;
      const me = m.id === P.activeId, trs = me ? S.trackers : ((m.data || {}).trackers || []);
      const t = (trs || []).find(x => x.name === 'Warding Flare'); if (!t || !(t.max - t.used > 0)) continue;
      const d = grid() && tok('e:' + e.id) && tok(String(m.id)) ? BattleMap.feet(e, m.id) : RG.dist(e, m.id);
      if (!(d <= 30)) continue;
      const name = memberName(m);
      const q = `${e.name} makes an attack roll against ${target} (${ctx.attack ? ctx.attack.name : 'an attack'}).\n\nUse ${name}'s Reaction for Warding Flare? The roll has Disadvantage.`;
      // the Cleric's own "Reaction features" switch: on screen through FX, else from its saved sheet (default use)
      const mode = me ? null : (((m.data.fx || {}).spend || {})['Reaction features'] || 'use');
      if (!R.auto(m) && !(me ? R.ask(q, 'Reaction features', 'a use of Warding Flare') : mode === 'use' || (mode === 'ask' && typeof confirm === 'function' && confirm(q)))) continue;
      t.used++;
      if (me) { if (window.FX && FX.reactionFree()) FX.useReaction(); else { S.fx = S.fx || {}; S.fx.reactionUsed = true; } }
      else { m.data.fx = m.data.fx || {}; m.data.fx.reactionUsed = true; }
      let line = `✨ **Warding Flare**: ${name} ${verbFor(name, 'uses')} a Reaction: ${e.name}'s attack roll has Disadvantage (${t.max - t.used}/${t.max} left).`;
      const p = window.FX ? (me ? FX.profile() : FX.profileFor(m.data)) : null;
      if (p && (p.list || []).some(x => x.name === 'Improved Warding Flare')) {
        const r = rollDice(`2d6+${Math.max(1, (p.mods || {}).wis || 0)}`), had = parseInt($('charTempHP').value) || 0;
        if (r.total > had) $('charTempHP').value = r.total;
        line += `\n🛡️ Improved Warding Flare: ${target} ${r.total > had ? `${verbFor(target, 'gains')} **${r.total}** Temporary HP` : `keeps ${had} Temporary HP (rolled ${r.total})`} (${r.text}).`;
      }
      if (typeof saveData === 'function') saveData();
      return { dis: `Warding Flare (${name})`, line };
    }
    return null;
  };

  // ---------- turns ----------
  // A foe gets its Reaction back when its turn starts.
  wrap('announceTurn', (o, a) => {
    try { const cur = S.combat.active && S.combat.order[S.combat.turn]; const e = cur ? S.enemies.find(x => x.id === cur.id) : null; if (e) delete e.reacted; } catch (x) { console.warn(x); }
    return o(...a);
  });
  ['startCombat', 'endCombat'].forEach(n => wrap(n, (o, a) => { const r = o(...a); try { S.enemies.forEach(e => { delete e.reacted; }); } catch (x) { console.warn(x); } return r; }));
})();
