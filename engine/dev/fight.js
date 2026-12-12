// =====================================================================
// TEST-ONLY FIGHT HARNESS (never loaded by engine.html or index.html)
//
// The app plays fights on the character sheet's 🎲 Play screen. The engine's own turn-by-turn fight
// (attack, cast, monsterAction, move, standUp, escape, deathSave, stabilize, takeAction, setControl,
// autoTurn, advance, nextTurn, and the Auto turns and tactics policies they run) lived in core.js
// until December 2026 and now lives here, for the tests that prove class features, monster turns and
// adventure battles through an engine fight (engine/dev/*.test.js, solo/dev, modules/private/*).
// Load it after engine/core.js:   ['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', ...]
// =====================================================================
(function (root) {
  const E = root.SRDEngine;
  if (!E || !E.ACTIONS || E.ACTIONS.attack) return;   // an older core.js still has the fight built in
  const R = E.rules;
  const clone = o => JSON.parse(JSON.stringify(o));
  const fmt = n => (n >= 0 ? `+${n}` : `${n}`);
  const controlOf = E.controlOf;

  Object.assign(E.ACTIONS, {
    setControl:    { desc: 'Switch a creature between Player mode (you pick its moves) and Auto mode (the engine plays its turns).', fields: { id: ['string', true, 'Creature id'], control: ['string', true, '"player" or "auto"'] } },
    advance:       { desc: 'End the current turn, then let the engine play every Auto creature (monsters and Auto party members) until a Player-mode character is up or one side is down.', fields: {} },
    attack:        { desc: "Attack roll with one of the attacker's attacks; rolls damage on a hit and applies it.", fields: { actor: ['string', true, 'Attacker id'], target: ['string', true, 'Target id'], attack: ['string|object', true, 'Attack name, or {name,toHit,damage:[{dice,type}],kind}'], adv: ['boolean', false, ''], dis: ['boolean', false, ''], cover: ['string', false, '"half" or "three-quarters"'], within5: ['boolean', false, 'Attacker within 5 ft of target (default true for melee)'], hostileNearby: ['boolean', false, 'Ranged attacker has an enemy within 5 ft'], longRange: ['boolean', false, 'Ranged attack at long range'], bonusDamage: ['array', false, 'Extra damage on a hit: [{dice,type}]'], useConditional: ['boolean', false, 'Apply the attack\'s "if..." damage (e.g. two hands, charge)'], nonlethal: ['boolean', false, 'Melee: knock out instead of kill at 0 HP (capture)'], as: ['string', false, 'action (default on your turn), bonus or reaction (default off your turn)'], free: ['boolean', false, 'Spend nothing (an attack a feature grants)'] } },
    deathSave:     { desc: 'Roll a Death Saving Throw for a creature at 0 HP.', fields: { actor: ['string', true, ''] } },
    move:          { desc: 'Move some feet (uses movement; Prone crawling costs double). Frightened creatures cannot move toward the source.', fields: { actor: ['string', true, ''], feet: ['integer', true, 'Distance in feet'], toward: ['string', false, 'Id of a creature it moves closer to'] } },
    standUp:       { desc: 'Stand up from Prone (costs half Speed).', fields: { actor: ['string', true, ''] } },
    escape:        { desc: 'Use an action to escape a grapple: Athletics or Acrobatics check vs the escape DC.', fields: { actor: ['string', true, ''], skill: ['string', false, '"athletics" (default) or "acrobatics"'] } },
    takeAction:    { desc: 'Take a standard action: dash, disengage, dodge, help, hide, influence, magic, ready, search, study, utilize.', fields: { actor: ['string', true, ''], action: ['string', true, ''], target: ['string', false, 'For help: the ally who gains Advantage'], as: ['string', false, '"action" (default) or "bonus"'] } },
    monsterAction: { desc: "Use an action from a monster's stat block (attacks, saves like breath weapons, Multiattack).", fields: { actor: ['string', true, ''], action: ['string', true, 'Action name, e.g. "Fire Breath"'], targets: ['array', false, 'Target ids'], adv: ['boolean', false, ''], dis: ['boolean', false, ''] } },
    autoTurn:      { desc: "Let the engine play a monster's turn (simple tactics), then optionally end the turn.", fields: { actor: ['string', false, 'Default: current creature'], endTurn: ['boolean', false, 'Also advance to the next turn'] } },
    nextTurn:      { desc: 'End the current turn and start the next one.', fields: {} },
    stabilize:     { desc: 'Stabilize a dying creature: Medicine check DC 10 (default), a healer\'s kit use, or a spell like Spare the Dying.', fields: { actor: ['string', false, 'Who helps (Medicine check)'], target: ['string', true, ''], method: ['string', false, '"medicine" (default), "kit" or "spell"'] } },
    cast:          { desc: 'Cast a spell: spends the slot and the action/bonus action/reaction, rolls attacks or the targets\' saves, damage or healing, and applies effects (Bless...). Uses SRDEngine.SPELLS when loaded; otherwise give the spell fields here.', fields: { actor: ['string', true, ''], spell: ['string', true, 'Spell name or slug'], slot: ['integer', false, 'Slot level (default: the spell level; 0 for cantrips)'], targets: ['array', false, 'Target ids'], as: ['string', false, 'action, bonus or reaction (default: the spell\'s casting time)'], level: ['integer', false, 'Inline: spell level'], attack: ['string', false, 'Inline: melee or ranged spell attack'], save: ['string', false, 'Inline: save ability (dex, wis...)'], damage: ['array', false, 'Inline: [{dice, type}]'], heal: ['object', false, 'Inline: {dice, addMod}'], halfOnSave: ['boolean', false, 'Inline: half damage on a save'], effect: ['object', false, 'Inline: {mods, turns} applied to targets'], concentration: ['boolean', false, 'Inline'], condition: ['string', false, 'Inline: condition on a failed save'], free: ['boolean', false, 'Cast without a slot (feature, item, scroll)'], near: ['array', false, 'Ice Knife: ids of the other creatures within 5 ft of the target (they save against the burst too)'] } },
  });
  E.ACTIONS.startCombat.fields.runAuto = ['boolean', false, 'Also play Auto creatures until a Player-mode character is up'];

  E.extensions = E.extensions || [];
  E.extensions.push(api => {
    const { get, emit, roll, d20, describeD20, applyDamage, heal, setCondition, die, sideAlive, current, rng, consumeUses, breakConcentration, startTurn, tick, validate, H } = api;
    const S = () => api.state;   // read it each time: undo and a failed action swap the state object
    function durationSecs(sp) {
      const m = String(sp.duration || '').match(/(\d+)\s*(round|minute|hour|day)/i);
      if (m) return Number(m[1]) * ({ round: 6, minute: 60, hour: 3600, day: 86400 })[m[2].toLowerCase()];
      if (sp.durationMinutes) return sp.durationMinutes * 60;
      if (sp.effect && sp.effect.turns) return sp.effect.turns * 6;
      return null;
    }
    // Finds an attack on a creature by name (attacks list, then stat-block actions).
    function findAttack(c, a) {
      if (a && typeof a === 'object') return Object.assign({ name: 'Attack', toHit: 0, damage: [] }, a);
      const name = String(a || '').toLowerCase();
      const all = (c.attacks || []);
      const found = all.find(x => x.name.toLowerCase() === name) || all.find(x => x.name.toLowerCase().includes(name));
      if (!found) throw new Error(`${c.name} has no attack "${a}". Attacks: ${all.map(x => x.name).join(', ') || '(none)'}`);
      return found;
    }

    function doAttack(a) {
      const att = get(a.actor), tgt = get(a.target);
      need(att, 'attack', 'attack');
      if (a.as === 'reaction') need(att, 'reaction', 'take a Reaction');
      if (tgt.dead) throw new Error(`${tgt.name} is already dead.`);
      notGone(tgt);
      if (tgt.id === att.id) throw new Error(`${att.name} can't attack itself.`);
      if (att.conditions.charmed && att.conditions.charmed.source === tgt.id) throw new Error(`${att.name} is charmed by ${tgt.name} and can't attack it.`);
      const atk = findAttack(att, a.attack);
      if (a.as) spendAttack(att, atk.as && a.as === 'action' ? atk.as : a.as);
      const ranged = a.ranged ?? (atk.kind === 'ranged');
      const within5 = a.within5 ?? !ranged;
      // feature hooks (engine/features.js): extra Advantage/Disadvantage reasons and to-hit
      const fm = E.features && E.features.attackMods ? (E.features.attackMods(api, att, tgt, atk, a) || {}) : {};
      const advR = [].concat(a.adv || [], fm.adv || []).filter(Boolean), disR = [].concat(a.dis || [], fm.dis || []).filter(Boolean);
      const ac = R.acOf(tgt, a.cover);
      const r = d20('attack', att, atk.toHit + (fm.toHit || 0), { target: tgt, ranged, within5, hostileNearby: a.hostileNearby, longRange: a.longRange, adv: advR.length ? advR.join(', ') : undefined, dis: disR.length ? disR.join(', ') : undefined, dc: ac, attack: true, spell: !!(a.spell || atk.fromSpell) });
      consumeUses(tgt, 'attack', true);
      const nat20 = r.d20 === 20, nat1 = r.d20 === 1;
      const hit = !!r.forceHit || (!nat1 && (nat20 || r.total >= ac));   // forceHit: a feature turned the miss into a hit (Peerless Aim), natural 1 or not
      const crit = hit && (nat20 || r.d20 >= (att.critRange || 20) || !!r.autoCrit);
      const head = `⚔️ ${att.name} attacks ${tgt.name} with ${atk.name}: ${describeD20(r)} vs AC ${ac}${a.cover ? ` (${a.cover} cover)` : ''}.`;
      if (!hit) {
        emit('attackMissed', `${head} ${nat1 ? 'Natural 1, miss!' : 'Miss.'}`, { actor: att.id, target: tgt.id, attack: atk.name, roll: r.d20, total: r.total, ac });
        // features on a miss (Weapon Mastery Graze, Studied Attacks)
        if (E.features && E.features.onMiss) { const mp = E.features.onMiss(api, att, tgt, atk, { r, ac, action: a }); if (Array.isArray(mp) && mp.length) applyDamage(tgt, mp, { source: att.id }); }
        return;
      }
      // damage
      let comps = (atk.damage || []).slice();
      const alt = comps.find(d => d.alt);
      if (a.useConditional) comps = alt ? [alt].concat(comps.slice(1).filter(d => !d.alt)) : comps;
      else comps = comps.filter(d => !d.alt && (!d.if || (/advantage/i.test(d.if) && r.mode === 'adv')));
      comps = comps.concat(a.bonusDamage || []);
      const parts = comps.map(d => { const x = roll(d.dice, { crit }); return { amount: Math.max(0, x.total), type: d.type, text: `${x.text}${d.type ? ' ' + d.type : ''}` }; });
      if (E.features && E.features.onHit) (E.features.onHit(api, att, tgt, atk, { crit, r, parts, action: a }) || []).forEach(p => parts.push(p));
      const dmgTotal = parts.reduce((s, p) => s + p.amount, 0);
      emit('attackHit', `${head} ${crit ? `CRITICAL HIT${r.autoCrit && !nat20 ? ` (${r.autoCrit})` : ''}!` : 'Hit!'}${parts.length ? ` Damage: ${parts.map(p => p.text).join(' + ')} = ${dmgTotal}.` : ''}`,
        { actor: att.id, target: tgt.id, attack: atk.name, roll: r.d20, total: r.total, ac, crit, damage: dmgTotal });
      if (parts.length) applyDamage(tgt, parts, { crit, source: att.id, nonlethal: a.nonlethal && !ranged });
      // on-hit riders from stat blocks (e.g. "it has the Grappled condition", "Constitution Saving Throw: DC 10")
      if (!tgt.dead) {
        let apply = true;
        if (atk.onHitSave) {
          const sv = atk.onHitSave;
          const sr = d20('save', tgt, R.saveBonus(tgt, sv.abil), { ability: sv.abil, dc: sv.dc });
          apply = !!sr.autoFail || sr.total < sv.dc;
          emit('save', `${tgt.name} ${sv.abil.toUpperCase()} save vs DC ${sv.dc} (${atk.name}): ${sr.autoFail || describeD20(sr)}. ${apply ? 'Failure.' : 'Success.'}`, { actor: tgt.id, ability: sv.abil, dc: sv.dc, total: sr.total, success: !apply });
        }
        const conds = (atk.conditions || []).filter(cn => R.CONDITIONS[cn]);
        if (apply) conds.forEach(cn => setCondition(tgt, cn, true, Object.assign({ source: att.id }, atk.escapeDC ? { escapeDC: atk.escapeDC } : {}, atk.condTurns ? { turns: atk.condTurns, tick: 'end', of: tgt.id } : {})));
        const riderText = String(atk.onHit || '').replace(/^[\s,;]*(and\s+)?/i, '').replace(/^./, ch => ch.toUpperCase());
        // "the next attack roll made against the target ... has Advantage" (worg, wolf...): applied as a one-use effect
        if (apply && /next attack roll (made )?against the target.*has Advantage/i.test(riderText)) {
          tgt.effects = tgt.effects.filter(e => e.name !== `${att.name}'s ${atk.name}`);
          tgt.effects.push({ name: `${att.name}'s ${atk.name}`, mods: { name: `${att.name}'s ${atk.name}`, attackersAdv: true }, uses: 1, turns: 1, tick: 'start', of: att.id, source: att.id });
          emit('hitEffect', `${atk.name}: the next attack roll against ${tgt.name} before ${att.name}'s next turn has Advantage.`, { actor: att.id, target: tgt.id });
        }
        else if (atk.onHit && !conds.length && apply) emit('hitEffect', `${atk.name} also: ${riderText}`, { actor: att.id, target: tgt.id, manual: true });
        else if (atk.onHit && apply && /First Failure|Subsequent|Second Failure/.test(atk.onHit)) emit('hitEffect', `Note: ${atk.onHit}`, { actor: att.id, target: tgt.id, manual: true });
      }
      return true;      // a hit (doCast: Acid Arrow's later damage)
    }

    function spendEconomy(c, as) {
      if (!S().combat.active || !c.turn || as === 'none') return;
      const key = as === 'bonus' ? 'bonus' : as === 'reaction' ? 'reaction' : 'action';
      const label = key === 'bonus' ? 'Bonus Action' : key === 'reaction' ? 'Reaction' : 'action';
      need(c, key, `take a ${label}`);
      if (!c.turn[key]) throw new Error(`${c.name} has already used ${c.kind === 'pc' ? 'their' : 'its'} ${label} this ${key === 'reaction' ? 'round' : 'turn'}.`);
      c.turn[key] = false; c.turn.touched = true;
    }
    // Attack action with Extra Attack: the first attack spends the action, the rest are free.
    function spendAttack(c, as) {
      if (as === 'action' && S().combat.active && c.turn) {
        if (c.turn.attacksLeft > 0) { c.turn.attacksLeft -= 1; return; }
        spendEconomy(c, 'action');
        c.turn.attacksLeft = (c.attacksPerAction || 1) - 1;
        if (c.turn.attacksLeft) emit('info', `${c.name} can make ${c.turn.attacksLeft} more attack${c.turn.attacksLeft > 1 ? 's' : ''} with this Attack action.`, { actor: c.id });
        return;
      }
      if (as) spendEconomy(c, as);
    }
    // Throws a clear error if a condition blocks something.
    function need(c, key, verb) {
      const why = R.restrictions(c).blocked[key];
      if (why) throw new Error(`${c.name} can't ${verb}: ${why}.`);
    }

    function nextTurn() {
      const cb = S().combat;
      if (!cb.active) throw new Error('No combat is running. Use startCombat first.');
      const cur = current();
      if (cb.leftOnTurn) { delete cb.leftOnTurn; }
      else if (cur) { tick(cur.id, 'end'); if (E.features && E.features.onTurn) E.features.onTurn(api, cur, 'end'); emit('turnEnded', cur.kind === 'pc' ? `${cur.name}'s turn ends.` : `${cur.name} ends its turn.`, { actor: cur.id }); autoLegendary(cur); }
      for (let i = 0; i < cb.order.length; i++) {
        cb.turn += 1;
        if (cb.turn >= cb.order.length) { cb.turn = 0; cb.round += 1; S().time += 6; emit('roundStarted', `— Round ${cb.round} —`, { round: cb.round }); api.round(cb.round); }
        const c = S().creatures[cb.order[cb.turn]];
        if (!c) continue;
        if (c.dead && c.kind !== 'pc') continue; // dead monsters are skipped
        if (c.dead || c.gone) continue;
        startTurn(c);
        return;
      }
      emit('info', 'Nobody is left who can take a turn.');
    }

    // Auto creatures with Legendary Actions use one at the end of another creature's turn
    // (only the ones that are simple attacks: "makes one Rend attack").
    function autoLegendary(after) {
      Object.values(S().creatures).forEach(c => {
        if (c.id === after.id || !c.legendary || c.legendary.used >= c.legendary.max || controlOf(c) !== 'auto') return;
        if (c.dead || c.hp <= 0 || R.isIncapacitated(c) || !S().combat.order.includes(c.id)) return;
        const rs = R.restrictions(c);
        const foes = sideAlive(c.side === 'party' ? 'enemy' : 'party').filter(f => !rs.cantAttack.includes(f.id));
        if (!foes.length) return;
        for (const la of c.legendaryActions || []) {
          const m = /makes one ([\w' -]+?) attack/i.exec(la.text || '');
          if (!m) continue;
          const atk = (c.actions || []).find(x => x.name.toLowerCase() === m[1].toLowerCase());
          if (!atk) continue;
          const target = foes.slice().sort((x, y) => (x.hp / x.maxHp) - (y.hp / y.maxHp))[0];
          emit('legendary', `${c.name} uses a Legendary Action: ${la.name}.`, { actor: c.id, action: la.name });
          c.legendary.used += 1;
          doMonsterAction({ actor: c.id, action: atk.name, targets: [target.id], legendaryFree: true });
          return;
        }
      });
    }
    // fled or surrendered creatures are out of the fight: no attacks, spells or new combats
    function notGone(t) { if (t && t.gone) throw new Error(`${t.name} ${t.gone === 'surrendered' ? 'has surrendered (a prisoner)' : 'has fled'} and is out of the fight.`); }

    // Uses a stat-block action. Returns nothing; emits events.
    function doMonsterAction(a) {
      const c = get(a.actor);
      const all = (c.actions || []).concat(c.bonusActions || [], c.reactions || [], c.legendaryActions || []);
      const name = String(a.action).toLowerCase();
      const act = all.find(x => x.name.toLowerCase() === name) || all.find(x => x.name.toLowerCase().includes(name));
      if (!act) throw new Error(`${c.name} has no action "${a.action}". Actions: ${all.map(x => x.name).join(', ')}`);
      need(c, 'action', `use ${act.name}`);
      if (act.recharge && c.usage[act.name] === 'spent') throw new Error(`${act.name} hasn't recharged yet.`);
      if (act.perDay && (c.usage[act.name] || 0) >= act.perDay) throw new Error(`${act.name} has no uses left today.`);
      let targets = (a.targets || []).map(get);
      targets.forEach(notGone);
      const isLegendary = (c.legendaryActions || []).includes(act);
      const slot = isLegendary ? 'legendary' : (c.bonusActions || []).includes(act) ? 'bonus' : (c.reactions || []).includes(act) ? 'reaction' : 'action';
      if (slot !== 'legendary' && !a.legendaryFree) spendEconomy(c, slot);
      if (isLegendary && c.legendary) {
        if (c.legendary.used >= c.legendary.max) throw new Error(`${c.name} has no Legendary Actions left this round.`);
        c.legendary.used += 1;
      }

      if (act.name === 'Multiattack') {
        const names = (c.attacks || []).map(x => x.name).filter(n => act.text.includes(n));
        const pick = names[0] || (c.attacks[0] && c.attacks[0].name);
        if (!pick) throw new Error(`${c.name}'s Multiattack needs you to pick its attacks: ${act.text}`);
        if (!targets.length) throw new Error('Multiattack needs a target in targets.');
        emit('monsterAction', `${c.name} uses Multiattack: ${act.text}`, { actor: c.id, action: act.name });
        for (let i = 0; i < (act.count || 2); i++) {
          const t = targets[Math.min(i, targets.length - 1)];
          if (t.dead || (t.hp <= 0 && t.kind !== 'pc')) { const alt = sideAlive(t.side)[0]; if (!alt) break; targets[Math.min(i, targets.length - 1)] = alt; }
          doAttack({ actor: c.id, target: targets[Math.min(i, targets.length - 1)].id, attack: pick, adv: a.adv, dis: a.dis });
        }
      } else if (act.toHit !== undefined) {
        if (!targets.length) throw new Error(`${act.name} needs a target in targets.`);
        targets.forEach(t => doAttack({ actor: c.id, target: t.id, attack: act.name, adv: a.adv, dis: a.dis }));
      } else if (act.kind === 'save' && act.save) {
        if (!targets.length) throw new Error(`${act.name} needs targets (everyone in the area).`);
        emit('monsterAction', `${c.name} uses ${act.name}${act.tag ? ` (${act.tag})` : ''}! ${R.ABILITIES.includes(act.save.abil) ? act.save.abil.toUpperCase() : ''} save DC ${act.save.dc}.`, { actor: c.id, action: act.name });
        const rolled = (act.damage || []).map(d => ({ ...roll(d.dice), type: d.type }));
        if (rolled.length) emit('roll', `${act.name} damage: ${rolled.map(x => `${x.text} ${x.type}`).join(' + ')} = ${rolled.reduce((s, x) => s + x.total, 0)}.`, { total: rolled.reduce((s, x) => s + x.total, 0) });
        targets.forEach(t => {
          const r = d20('save', t, R.saveBonus(t, act.save.abil), { ability: act.save.abil, dc: act.save.dc });
          const ok = !r.autoFail && r.total >= act.save.dc;
          emit('save', `${t.name} ${act.save.abil.toUpperCase()} save vs DC ${act.save.dc}: ${r.autoFail ? r.autoFail : describeD20(r)}. ${ok ? 'Success.' : 'Failure.'}`, { actor: t.id, ability: act.save.abil, dc: act.save.dc, total: r.total, success: ok });
          if (rolled.length && (!ok || act.save.half)) {
            applyDamage(t, rolled.map(x => ({ amount: ok ? Math.floor(x.total / 2) : x.total, type: x.type })), { source: c.id });
          }
          if (!ok) (act.conditions || []).forEach(cn => { if (!t.dead && R.CONDITIONS[cn]) setCondition(t, cn, true, { source: c.id }); });
        });
        if (!rolled.length && !(act.conditions || []).length) emit('info', `Apply the rest by hand: ${act.text}`, { actor: c.id });
      } else {
        emit('monsterAction', `${c.name} uses ${act.name}: ${act.text}`, { actor: c.id, action: act.name, manual: true });
      }
      if (act.recharge) c.usage[act.name] = 'spent';
      if (act.perDay) c.usage[act.name] = (c.usage[act.name] || 0) + 1;
    }

    // Plays Auto creatures one after another until a Player-mode character is up or a side is down.
    function runAutos() {
      for (let guard = 0; guard < 400 && S().combat.active; guard++) {
        const c = current();
        if (!c) return;
        if (!sideAlive('party').length) { emit('sideDown', '☠️ Every party member is down.', { side: 'party' }); return; }
        if (!sideAlive('enemy').length) { emit('sideDown', `🏆 All enemies are down.${S().campaign && S().campaign.leveling !== 'xp' ? '' : ' End combat to collect XP.'}`, { side: 'enemy' }); return; }
        const passive = c.hp <= 0 && (c.stable || c.kind !== 'pc');
        if (controlOf(c) === 'player' && !passive) return;
        doAutoTurn({ actor: c.id });
        nextTurn();
      }
    }

    // Very simple monster tactics: use a ready recharge/save attack on foes, else Multiattack, else best attack.
    function doAutoTurn(a) {
      const c = a.actor ? get(a.actor) : current();
      if (!c) throw new Error('No current creature. Pass actor.');
      if (c.turn) c.turn.autoDone = true;
      if (c.kind === 'pc' && c.hp <= 0 && !c.dead && !c.stable) H.deathSave({ actor: c.id });
      else if (c.dead || c.hp <= 0) { emit('info', `${c.name} can't act.`); }
      else if (R.isIncapacitated(c)) { emit('info', `${c.name} is incapacitated and loses its turn.`); }
      else if (runPolicy(c)) { /* a tactics policy (e.g. the solo systems' intentions) played the turn */ }
      else {
        const foeSide = c.side === 'party' ? 'enemy' : 'party';
        const rs = R.restrictions(c);
        const foes = sideAlive(foeSide).filter(f => !rs.cantAttack.includes(f.id));
        if (R.hasCond(c, 'prone') && !rs.blocked.standUp && (!c.turn || c.turn.movement >= Math.ceil(R.speedOf(c) / 2))) H.standUp({ actor: c.id });
        if (!foes.length && sideAlive(foeSide).length) { emit('info', `${c.name} is Charmed and won't attack its charmer.`); if (!rs.blocked.action) H.takeAction({ actor: c.id, action: 'dodge' }); }
        else if (!foes.length) emit('info', `${c.name} has no one to fight.`);
        else {
          // focus the most hurt foe, ties broken by order
          const target = foes.slice().sort((x, y) => (x.hp / x.maxHp) - (y.hp / y.maxHp))[0];
          const big = (c.actions || []).find(x => x.kind === 'save' && x.damage && x.recharge && c.usage[x.name] !== 'spent');
          const multi = (c.actions || []).find(x => x.name === 'Multiattack');
          // a spent Recharge or used-up per-day attack isn't usable this turn
          const ready = y => !(y.recharge && c.usage[y.name] === 'spent') && !(y.perDay && (c.usage[y.name] || 0) >= y.perDay);
          const usable = c.kind === 'monster' ? (c.attacks || []).filter(x => (c.actions || []).some(y => y.name === x.name && ready(y))) : (c.attacks || []).filter(x => (x.damage || []).length);
          const best = usable.slice().sort((x, y) => (avgDmg(y) + y.toHit) - (avgDmg(x) + x.toHit))[0];
          if (rs.blocked.action) emit('info', `${c.name} can't act: ${rs.blocked.action}.`);
          else if (big) doMonsterAction({ actor: c.id, action: big.name, targets: foes.map(f => f.id) });
          else if (multi && (c.attacks || []).length) doMonsterAction({ actor: c.id, action: 'Multiattack', targets: [target.id] });
          else if (c.kind === 'pc' && E.features && E.features.autoTurn && E.features.autoTurn(api, c, foes)) { /* features played the turn */ }
          else if (best && c.kind !== 'monster') {
            doAttack({ actor: c.id, target: target.id, attack: best.name, as: 'action' });
            for (let i = 1; i < (c.attacksPerAction || 1); i++) {
              const t2 = sideAlive(foeSide).filter(f => !rs.cantAttack.includes(f.id)).sort((x, y) => (x.hp / x.maxHp) - (y.hp / y.maxHp))[0];
              if (!t2 || c.hp <= 0) break;
              doAttack({ actor: c.id, target: t2.id, attack: best.name, as: 'action' });
            }
          }
          else if (best) doMonsterAction({ actor: c.id, action: best.name, targets: [target.id] });
          else { const other = (c.actions || [])[0]; emit('info', other ? `${c.name} could use ${other.name}: ${other.text}` : `${c.name} has nothing to do.`); }
        }
      }
      if (a.endTurn && S().combat.active) nextTurn();
    }
    // Tactics policy hook: fn(creature, ctx) returns a list of actions to play for this
    // Auto turn, or null to use the default tactics. Set per game (game.setTacticsPolicy)
    // or for every game (SRDEngine.tacticsPolicy). ctx.intention is the creature's
    // "intention" field (set with updateCreature), e.g. "flee", "protect:boss", "parley".
    function runPolicy(c) {
      const pol = api.tacticsPolicy || E.tacticsPolicy;
      if (!pol) return false;
      const foeSide = c.side === 'party' ? 'enemy' : 'party';
      let plan = null;
      try {
        plan = pol(clone(c), { intention: c.intention || null, foes: sideAlive(foeSide).map(clone), allies: sideAlive(c.side).filter(x => x.id !== c.id).map(clone), restrictions: R.restrictions(c), round: S().combat.round, flags: clone(S().flags || {}), campaign: S().campaign ? clone(S().campaign) : null, roll: expr => E.dice.roll(rng, expr).total });
      } catch (e) { emit('info', `Tactics policy error: ${e.message}. Using default tactics.`); return false; }
      if (!Array.isArray(plan) || !plan.length) return false;
      plan.forEach(x => { const act = Object.assign({ actor: c.id }, x); validate(act); if (['autoTurn', 'nextTurn', 'startCombat', 'endCombat'].includes(act.type)) throw new Error(`A tactics policy can't use "${act.type}".`); H[act.type](act); });
      return true;
    }

    // ---- spellcasting ----
    function lookupSpell(name) {
      const S = E.SPELLS || {}; const key = String(name || '').toLowerCase();
      const sp = S[key] || S[key.replace(/[^a-z0-9]+/g, '-')] || Object.values(S).find(x => String(x.name).toLowerCase() === key) || null;
      // rules the spell data doesn't carry yet (its own fields win)
      const extra = SPELL_EXTRAS[String((sp && sp.name) || name || '').toLowerCase()];
      return extra ? Object.assign({}, clone(extra), sp || { name }) : sp;
    }
    // repeat: the spell leaves an attack the caster can reuse while concentrating ('bonus' = as a Bonus Action)
    const SPELL_EXTRAS = {
      'spiritual weapon': { repeat: 'bonus', damage: [{ dice: '1d8', type: 'Force', addMod: true }], upcast: { dice: '1d8', per: 1 } },
      'prayer of healing': { heal: { dice: '2d8', addMod: false }, upcast: { dice: '1d8', per: 1 }, maxTargets: 5 },
      'flaming sphere': { repeat: 'bonus' },
      'moonbeam': { repeat: 'action' },
      'call lightning': { repeat: 'action' }
    };
    function scaleDice(dice, times) { return times > 1 ? String(dice).replace(/^(\d*)d(\d+)/, (m, n, d) => `${(parseInt(n) || 1) * times}d${d}`) : dice; }
    function addDice(dice, extra, n) { if (!extra || n <= 0) return dice; return `${dice}+${scaleDice(extra, n)}`; }
    function doCast(a) {
      const c = get(a.actor);
      const base = lookupSpell(a.spell) || {};
      const inline = {};
      ['level', 'attack', 'save', 'damage', 'heal', 'halfOnSave', 'effect', 'concentration', 'condition', 'castTime', 'upcast', 'cantripScale', 'text', 'needsSight'].forEach(k => { if (a[k] !== undefined) inline[k] = a[k]; });
      const sp = Object.assign({ name: base.name || a.spell }, base, inline);
      const level = parseInt(sp.level) || 0;
      const slot = a.slot !== undefined ? parseInt(a.slot) : level;
      if (level > 0 && slot < level) throw new Error(`${sp.name} is a level ${level} spell; it needs a slot of level ${level} or higher.`);
      const as = a.as || (/bonus/i.test(sp.castTime || '') ? 'bonus' : /reaction/i.test(sp.castTime || '') ? 'reaction' : 'action');
      const longCast = String(sp.castTime || '').match(/(\d+)\s*(minute|hour)/i);
      if (longCast && S().combat.active && !a.as) throw new Error(`${sp.name} takes ${longCast[0]} to cast: not during combat.`);
      if (sp.maxTargets && (a.targets || []).length > sp.maxTargets) throw new Error(`${sp.name} affects at most ${sp.maxTargets} creatures.`);
      const rs = R.restrictions(c);
      if (rs.blocked.action && as !== 'none') throw new Error(`${c.name} can't cast: ${rs.blocked.action}.`);
      const inTurn = S().combat.active && c.turn;
      if (inTurn) {
        const key = as === 'bonus' ? 'bonus' : as === 'reaction' ? 'reaction' : 'action';
        if (!c.turn[key]) throw new Error(`${c.name} has already used its ${key === 'bonus' ? 'Bonus Action' : key === 'reaction' ? 'Reaction' : 'action'} this turn.`);
        if (slot > 0 && !a.free && c.turn.slotSpell && as !== 'reaction') throw new Error(`${c.name} already cast a spell with a slot this turn (only one slot per turn).`);
      }
      if (slot > 0 && !a.free) {
        const s2 = c.slots && c.slots[slot];
        if (!s2 || s2.used >= s2.max) throw new Error(`${c.name} has no level ${slot} spell slots left.`);
        s2.used += 1;
      }
      if (inTurn) { spendEconomy(c, as); if (slot > 0 && !a.free && as !== 'reaction') c.turn.slotSpell = true; }
      const mod = R.abilityMod(c, c.spellAbility || 'wis'); const pb = c.pb || 2;
      const dc = sp.dc || c.spellDC || 8 + pb + mod; const toHit = sp.toHit ?? c.spellAttack ?? pb + mod;
      emit('cast', `✨ ${c.name} casts ${sp.name}${level ? ` (level ${slot} slot${slot > 0 && c.slots && c.slots[slot] ? `, ${c.slots[slot].max - c.slots[slot].used} left` : ''})` : ''}${as !== 'action' ? ` as a ${as === 'bonus' ? 'Bonus Action' : 'Reaction'}` : ''}.`, { actor: c.id, spell: sp.name, slot, as });
      if (sp.concentration) { if (c.concentration) breakConcentration(c, `starts concentrating on ${sp.name}`); c.concentration = { spell: sp.name, effects: !!sp.effect, until: durationSecs(sp) ? (S().time || 0) + durationSecs(sp) : null }; emit('concentrating', `${c.name} is concentrating on ${sp.name}.`, { actor: c.id, spell: sp.name }); }
      const targets = (a.targets || []).map(get);
      targets.forEach(notGone);
      // spells that say "a creature you can see" need to see the target (2024 rules)
      const needsSight = sp.needsSight ?? /\b(creature|target|humanoid|beast|undead|ally|allies|creatures)\b[^.]{0,60}\byou can see\b/i.test(String(sp.text || ''));
      if (needsSight) targets.forEach(t => { if (t.id === c.id) return; const why = R.sightBlocker(c, t); if (why) throw new Error(`${sp.name} needs a target ${c.name} can see: ${why}.`); });
      const tier = level === 0 ? 1 + ((c.level || 1) >= 5) + ((c.level || 1) >= 11) + ((c.level || 1) >= 17) : 1;
      const up = Math.max(0, slot - level);
      const upN = sp.upcast ? Math.floor(up / (sp.upcast.per || 1)) : 0;
      const dmgParts = (sp.damage || []).map((d, i) => ({ dice: addDice(level === 0 && sp.cantripScale !== false ? scaleDice(d.dice, tier) : d.dice, i === 0 && sp.upcast && !sp.upcast.targets ? sp.upcast.dice : null, upN) + (d.addMod && mod ? (mod > 0 ? '+' : '') + mod : ''), type: d.evilType && /\bevil\b/i.test(c.alignment || '') ? d.evilType : d.type }));   // Spirit Guardians: Necrotic for an evil caster
      // Acid Arrow, Vitriolic Sphere: more damage at the end of the target's next turn (spell data: later)
      const later = t => { if (!sp.later || t.dead) return; const dice = sp.later.upcast ? addDice(sp.later.dice, sp.upcast && sp.upcast.dice, upN) : sp.later.dice;
        t.effects.push({ name: sp.name, mods: { name: sp.name }, laterDamage: { dice, type: sp.later.type }, turns: 1, tick: 'end', of: t.id, source: c.id });
        emit('info', `${t.name} takes ${dice} ${sp.later.type} more from ${sp.name} at the end of its next turn.`, { target: t.id }); };
      const featDmg = E.features && E.features.spellDamageBonus ? (E.features.spellDamageBonus(api, c, { spell: sp, level, slotLevel: slot }) || 0) : 0;
      if (featDmg && dmgParts.length) dmgParts.push({ dice: String(featDmg), type: dmgParts[0].type });
      if ((sp.attack || sp.save || sp.damage) && !targets.length && !sp.selfOnly) throw new Error(`${sp.name} needs targets.`);
      if (sp.attack) {
        targets.forEach(t => {
          const hit = doAttack({ actor: c.id, target: t.id, attack: { name: sp.name, toHit, kind: /melee/i.test(sp.attack) ? 'melee' : 'ranged', damage: dmgParts }, ranged: !/melee/i.test(sp.attack), spell: true });
          if (hit) later(t);
          else if (sp.missHalf && dmgParts.length && !t.dead) { const rr = dmgParts.map(d => roll(d.dice)); emit('roll', `🎲 ${sp.name} misses: half of ${rr.map(r => r.text).join(' + ')}.`, {}); applyDamage(t, dmgParts.map((d, i) => ({ amount: Math.floor(rr[i].total / 2), type: d.type })), { source: c.id }); }
          if (sp.burst && !t.dead) {     // Ice Knife: hit or miss, the shard explodes; the target and the creatures in a.near save
            const b = sp.burst, abil = b.save, br = roll(addDice(b.dice, b.upcast, up)), near = [...new Set(a.near || [])].filter(id => id !== t.id).map(get);
            emit('roll', `🎲 ${sp.name}'s shard explodes: ${br.text} ${b.type} = ${br.total}.`, { total: br.total });
            [t].concat(near).forEach(o => {
              if (o.dead || o.gone) return;
              const r = d20('save', o, R.saveBonus(o, abil), { ability: abil, dc, against: 'spell' }), ok = !r.autoFail && r.total >= dc;
              emit('save', `${o.name} ${abil.toUpperCase()} save vs ${sp.name}'s burst DC ${dc}: ${r.autoFail || describeD20(r)}. ${ok ? 'Success' : 'Failure'}.`, { actor: o.id, ability: abil, dc, total: r.total, success: ok });
              if (!ok) applyDamage(o, [{ amount: br.total, type: b.type }], { source: c.id });
            });
            if (!(a.near || []).length) emit('info', `${sp.name}: each other creature within 5 feet of ${t.name} makes the same save or takes ${br.total} ${b.type} (name them in near to roll it).`, { target: t.id });
          }
        });
        if (sp.repeat && sp.concentration && c.concentration && c.concentration.spell === sp.name) {
          c.attacks = (c.attacks || []).filter(x => x.fromSpell !== sp.name);
          c.attacks.push({ name: sp.name, toHit, kind: /melee/i.test(sp.attack) ? 'melee' : 'ranged', damage: dmgParts, fromSpell: sp.name, as: sp.repeat });
          emit('info', `${sp.name} stays: ${c.name} can attack with it again as a ${sp.repeat === 'bonus' ? 'Bonus Action' : 'action'} on later turns.`, { actor: c.id });
        }
      } else if (sp.save) {
        const abil = String(sp.save).slice(0, 3).toLowerCase();
        const dmgRoll = sp.prismatic ? [] : dmgParts.map(d => roll(d.dice));
        // Prismatic Spray: a d8 per target picks its ray (8: two rays, rerolling 8s)
        const prismaticRays = (t, ok) => {
          const r8 = rng.die(8), got = r8 === 8 ? [rng.die(7), rng.die(7)] : [r8];
          got.forEach(n => { const x = sp.prismatic[n - 1]; if (t.dead) return;
            if (/^[A-Z]/.test(x)) { const r = roll(dmgParts[0].dice); emit('roll', `🌈 ${t.name}: ${x} ray, ${r.text} = ${r.total}${ok ? ', half' : ''}.`, { total: r.total }); applyDamage(t, [{ amount: ok ? Math.floor(r.total / 2) : r.total, type: x }], { source: c.id }); }
            else {
              const indigo = x === 'restrained'; emit('info', `🌈 ${t.name}: ${indigo ? 'Indigo' : 'Violet'} ray${ok ? ', no effect' : ''}.`, { target: t.id });
              if (!ok && setCondition(t, x, true, { source: c.id }) !== false) t.effects.push({ name: `Prismatic Spray (${indigo ? 'Indigo' : 'Violet'})`, mods: { name: 'Prismatic Spray' }, source: c.id,
                of: indigo ? t.id : c.id, repeatSave: indigo ? { save: 'con', dc, when: 'end', cond: x, three: true } : { save: 'wis', dc, when: 'start', cond: x, away: true } });
            } });
        };
        const total = dmgRoll.reduce((x, r) => x + r.total, 0);
        if (dmgRoll.length) emit('roll', `🎲 ${sp.name} damage: ${dmgRoll.map(r => r.text).join(' + ')} = ${total}.`, { total });
        targets.forEach(t => {
          if (t.dead) return;
          const r = d20('save', t, R.saveBonus(t, abil), { ability: abil, dc, against: 'spell' });
          const ok = !r.autoFail && r.total >= dc;
          emit('save', `${t.name} ${abil.toUpperCase()} save vs ${sp.name} DC ${dc}: ${r.autoFail || describeD20(r)}. ${ok ? 'Success' : 'Failure'}.`, { actor: t.id, ability: abil, dc, total: r.total, success: ok });
          const half = sp.halfOnSave ?? !!sp.saveHalf, rider = !!sp.saveRider;     // the spell data says whether a success halves (Disintegrate, Contagion: no)
          if (sp.prismatic) { prismaticRays(t, ok); return; }
          if (dmgParts.length && (!ok || half || rider)) applyDamage(t, dmgParts.map((d, i) => ({ amount: ok && !rider ? Math.floor(dmgRoll[i].total / 2) : dmgRoll[i].total, type: d.type })), { source: c.id });
          if (!ok && !t.dead) later(t);
          if (!ok && sp.condition && !t.dead) setCondition(t, sp.condition, true, Object.assign({ source: c.id }, sp.concentration ? { concentration: true } : {}));
          if (!ok && sp.repeatDamage && !t.dead && (!sp.condition || t.conditions[sp.condition])) {     // Weird: a WIS save at the end of each of its turns
            t.effects.push({ name: sp.name, mods: { name: sp.name }, source: c.id, concentration: !!sp.concentration, of: t.id, repeatSave: { save: abil, dc, when: 'end', cond: sp.condition, damage: sp.repeatDamage } });
            emit('info', `${sp.name}: ${t.name} repeats the save at the end of each of its turns, taking ${sp.repeatDamage.dice} ${sp.repeatDamage.type} on a failure.`, { target: t.id });
          }
          if (!ok && sp.effect && !t.dead) addSpellEffect(c, t, sp);
        });
      } else if (dmgParts.length) {
        // automatic damage (Magic Missile style)
        targets.forEach(t => {
          if (sp.killAt && !t.dead && t.hp <= sp.killAt) { emit('info', `${sp.name}: ${t.name} has ${t.hp} Hit Points (${sp.killAt} or fewer) and dies.`, { target: t.id }); die(t, sp.name); return; }   // Power Word Kill
          const rr = dmgParts.map(d => roll(d.dice)); applyDamage(t, dmgParts.map((d, i) => ({ amount: rr[i].total, type: d.type })), { source: c.id });
        });
      }
      if (sp.heal) {
        const who = targets.length ? targets : [c];
        const hd = addDice(sp.heal.dice || '0', sp.upcast ? sp.upcast.dice : null, upN);
        who.forEach(t => {
          if (t.dead) { emit('info', `${t.name} is dead; ${sp.name} can't heal them.`); return; }
          const r = roll(hd); const bonus = (sp.heal.addMod ? mod : 0) + (E.features && E.features.healBonus ? (E.features.healBonus(api, c, t, { spell: sp, level, slotLevel: slot, dice: hd, rolled: r.total }) || 0) : 0);
          emit('roll', `🎲 ${sp.name}: ${r.text}${bonus ? ` ${fmt(bonus)}` : ''} = ${r.total + bonus}.`, { total: r.total + bonus });
          heal(t, Math.max(0, r.total + bonus));
        });
      }
      if (sp.effect && !sp.save) (targets.length ? targets : [c]).forEach(t => addSpellEffect(c, t, sp));
      if (sp.condition && !sp.save && !sp.attack) targets.forEach(t => setCondition(t, sp.condition, true, { source: c.id }));
      if (longCast) S().time = (S().time || 0) + Number(longCast[1]) * (/hour/i.test(longCast[2]) ? 3600 : 60);
      if (sp.text && !sp.attack && !sp.save && !sp.heal && !sp.effect && !sp.damage) emit('info', `${sp.name}: ${String(sp.text).slice(0, 300)}`);
    }
    function addSpellEffect(c, t, sp) {
      const ef = sp.effect || {};
      t.effects = t.effects.filter(e => e.name !== sp.name);
      const e = { name: sp.name, mods: Object.assign({ name: sp.name }, ef.mods || {}), source: c.id, concentration: !!sp.concentration };
      if (ef.uses) e.uses = ef.uses;
      if (ef.turns) Object.assign(e, { turns: ef.turns, tick: ef.tick || 'end', of: ef.of === 'target' ? t.id : c.id });
      t.effects.push(e);
      emit('effectAdded', `${t.name} gains ${sp.name}.`, { target: t.id, name: sp.name });
    }
    const avgDmg = atk => (atk.damage || []).filter(d => !d.if && !d.alt).reduce((s, d) => s + E.dice.average(d.dice), 0);

    return {
      handlers: {
        setControl(a) {
          const c = get(a.id);
          if (!['player', 'auto'].includes(a.control)) throw new Error('control must be "player" or "auto".');
          c.control = a.control;
          emit('control', `${c.name} is now in ${a.control === 'auto' ? 'Auto mode (the engine plays its turns)' : 'Player mode (you choose its moves)'}.`, { id: c.id, control: a.control });
        },
        advance() {
          // if an Auto creature is up and hasn't acted yet (combat started with runAuto false), play it first
          const cur = current();
          if (cur && controlOf(cur) === 'auto' && cur.turn && !cur.turn.autoDone && !cur.turn.touched) doAutoTurn({ actor: cur.id });
          nextTurn(); runAutos();
        },
        stabilize(a) {
          const t = get(a.target); const m = a.method || 'medicine';
          if (t.dead) throw new Error(`${t.name} is dead.`);
          if (t.hp > 0) throw new Error(`${t.name} isn't dying.`);
          if (t.stable) throw new Error(`${t.name} is already stable.`);
          let ok = true;
          if (m === 'medicine') {
            const h = a.actor ? get(a.actor) : null;
            if (!h) throw new Error('A Medicine check needs an actor.');
            if (S().combat.active && h.turn) need(h, 'action', 'stabilize');
            const r = d20('check', h, R.checkBonus(h, 'wis', 'medicine'), { ability: 'wis', skill: 'medicine', dc: 10 });
            ok = r.total >= 10;
            emit('check', `🎲 ${h.name} WIS (medicine) check to stabilize ${t.name}: ${describeD20(r)} vs DC 10: ${ok ? 'Success' : 'Failure'}.`, { actor: h.id, skill: 'medicine', dc: 10, total: r.total, success: ok });
            if (S().combat.active && h.turn) spendEconomy(h, 'action');
          }
          if (ok) { t.stable = true; t.deathSaves = { successes: 0, failures: 0 }; emit('stabilized', `${t.name} is stable (Unconscious at 0 HP, no more Death Saves).`, { target: t.id }); }
        },
        deathSave(a) {
          const c = get(a.actor);
          if (c.dead) throw new Error(`${c.name} is dead.`);
          if (c.hp > 0) throw new Error(`${c.name} isn't at 0 HP.`);
          if (c.stable) throw new Error(`${c.name} is already stable.`);
          const r = d20('death', c, 0, { dc: 10 });
          const ds = c.deathSaves;
          let text;
          if (r.d20 === 20) { text = 'Natural 20! Regains 1 HP.'; emit('deathSave', `💀 ${c.name} Death Save: ${describeD20(r)}. ${text}`, { actor: c.id, d20: r.d20 }); heal(c, 1); return; }
          if (r.d20 === 1) { ds.failures += 2; text = 'Natural 1: two failures.'; }
          else if (r.total >= 10) { ds.successes += 1; text = 'Success.'; }
          else { ds.failures += 1; text = 'Failure.'; }
          emit('deathSave', `💀 ${c.name} Death Save: ${describeD20(r)}. ${text} (${Math.min(3, ds.successes)}✓ ${Math.min(3, ds.failures)}✗)`, { actor: c.id, d20: r.d20, successes: ds.successes, failures: ds.failures });
          if (ds.failures >= 3) die(c, 'three Death Save failures');
          else if (ds.successes >= 3) { c.stable = true; c.deathSaves = { successes: 0, failures: 0 }; emit('stabilized', `${c.name} is stable (still Unconscious at 0 HP; regains 1 HP after 1d4 hours).`, { actor: c.id }); }
        },
        cast(a) { doCast(a); },
        takeAction(a) {
          const c = get(a.actor); const act = String(a.action).toLowerCase();
          if (!R.STANDARD_ACTIONS[act]) throw new Error(`Unknown action "${a.action}". Options: ${Object.keys(R.STANDARD_ACTIONS).join(', ')}`);
          need(c, a.as === 'bonus' ? 'bonus' : 'action', `take the ${act} action`);
          if (act === 'influence') need(c, 'speak', 'Influence');
          if (act === 'dash') need(c, 'move', 'Dash');
          spendEconomy(c, a.as || 'action');
          if (act === 'dodge') { c.effects = c.effects.filter(e => e.name !== 'Dodge'); c.effects.push({ name: 'Dodge', mods: { name: 'dodging', attackersDis: true, advSaves: ['dex'] }, turns: 1, tick: 'start', of: c.id }); }
          if (act === 'dash' && c.turn) c.turn.movement += R.speedOf(c);
          if (act === 'disengage' && c.turn) c.turn.disengaged = true;
          if (act === 'help' && a.target) { const t = get(a.target); t.effects.push({ name: `Help from ${c.name}`, mods: { name: `help from ${c.name}`, adv: ['attack', 'check'] }, turns: 1, tick: 'start', of: c.id }); }
          emit('tookAction', `${c.name} takes the ${act[0].toUpperCase() + act.slice(1)} action. ${R.STANDARD_ACTIONS[act]}`, { actor: c.id, action: act });
          if (act === 'hide') {
            const before = api.pending().length; H.check({ actor: c.id, skill: 'stealth', dc: 15 });
            const res = api.pending().slice(before).find(e => e.type === 'check');
            if (res && res.success) setCondition(c, 'invisible', true, { source: 'hidden' });
          }
        },
        move(a) {
          const c = get(a.actor);
          need(c, 'move', 'move');
          const rs = R.restrictions(c);
          if (a.toward && rs.cantApproach.includes(a.toward)) throw new Error(`${c.name} is Frightened of ${get(a.toward).name} and can't move closer to it.`);
          const crawl = R.hasCond(c, 'prone');
          const cost = (parseInt(a.feet) || 0) * (crawl ? 2 : 1);
          if (S().combat.active && c.turn) {
            if (cost > c.turn.movement) throw new Error(`${c.name} has only ${c.turn.movement} ft of movement left${crawl ? ' (crawling while Prone costs double)' : ''}.`);
            c.turn.movement -= cost;
          }
          emit('moved', `${c.name} ${crawl ? 'crawls' : 'moves'} ${a.feet} ft${a.toward ? ` toward ${get(a.toward).name}` : ''}${S().combat.active && c.turn ? ` (${c.turn.movement} ft left)` : ''}.`, { actor: c.id, feet: a.feet });
        },
        standUp(a) {
          const c = get(a.actor);
          need(c, 'standUp', 'stand up');
          const half = Math.ceil(R.speedOf(c) / 2);
          if (S().combat.active && c.turn) {
            if (c.turn.movement < half) throw new Error(`${c.name} needs ${half} ft of movement to stand up and has ${c.turn.movement} ft.`);
            c.turn.movement -= half;
          }
          setCondition(c, 'prone', false);
          emit('stoodUp', `${c.name} stands up (costs ${half} ft of movement).`, { actor: c.id });
        },
        escape(a) {
          const c = get(a.actor);
          if (!c.conditions.grappled) throw new Error(`${c.name} isn't grappled.`);
          need(c, 'action', 'try to escape');
          spendEconomy(c, 'action');
          const g = c.conditions.grappled;
          let dc = g.escapeDC;
          if (!dc) { const src = g.source && S().creatures[g.source]; dc = src ? 8 + R.abilityMod(src, 'str') + (src.pb || 2) : 10; }
          const skill = a.skill === 'acrobatics' ? 'acrobatics' : 'athletics';
          const r = d20('check', c, R.checkBonus(c, null, skill), { skill, dc });
          const ok = r.total >= dc;
          emit('check', `🎲 ${c.name} tries to escape the grapple, ${skill} check: ${describeD20(r)} vs DC ${dc}: ${ok ? 'Success' : 'Failure'}.`, { actor: c.id, skill, dc, total: r.total, success: ok });
          if (ok) setCondition(c, 'grappled', false);
        },
        nextTurn() { nextTurn(); },
        attack: doAttack,
        monsterAction: doMonsterAction,
        autoTurn: doAutoTurn
      },
      fight: {
        runAutos, nextTurn,
        // an attack the player makes spends the Attack action on its own turn (Extra Attack counts),
        // or its Reaction on someone else's; "free": true for attacks a feature grants
        prepare(action) {
          if (action.type === 'attack' && action.as === undefined && !action.free && S().combat.active) {
            const who = S().creatures[action.actor]; const cur = current();
            if (who && S().combat.order.includes(who.id)) return Object.assign({}, action, { as: cur && cur.id === who.id ? 'action' : 'reaction' });
          }
          return action;
        }
      }
    };
  });

  // What a creature could do right now (for menus and for an LLM).
  function availableActions(g, id) {
  const S = () => g.view(); const get = x => { const c = S().creatures[x]; if (!c) throw new Error(`No creature with id "${x}".`); return c; };
    const c = get(id);
    if (c.dead) return [];
    if (c.hp <= 0) return c.kind === 'pc' && !c.stable ? [{ type: 'deathSave', actor: id }] : [];
    const rs = R.restrictions(c);
    if (rs.blocked.action) return [];
    const foes = Object.values(S().creatures).filter(x => x.side !== c.side && !x.dead && !x.gone && x.hp > 0 && !rs.cantAttack.includes(x.id)).map(x => x.id);
    const out = [];
    (c.attacks || []).forEach(atk => foes.forEach(t => out.push({ type: 'attack', actor: id, target: t, attack: atk.name })));
    if (c.kind === 'monster') (c.actions || []).concat(c.bonusActions || []).forEach(x => {
      if (x.toHit !== undefined) return;
      if (x.recharge && c.usage[x.name] === 'spent') return;
      if (x.perDay && (c.usage[x.name] || 0) >= x.perDay) return;
      out.push({ type: 'monsterAction', actor: id, action: x.name, targets: foes });
    });
    Object.keys(R.STANDARD_ACTIONS).filter(k => k !== 'attack' && !(k === 'influence' && rs.blocked.speak) && !(k === 'dash' && rs.blocked.move)).forEach(k => out.push({ type: 'takeAction', actor: id, action: k }));
    if (!rs.blocked.standUp) out.push({ type: 'standUp', actor: id });
    if (c.conditions.grappled) out.push({ type: 'escape', actor: id });
    return out;
  }

  E.fightHarness = { availableActions };
})(typeof window !== 'undefined' ? window : globalThis);
