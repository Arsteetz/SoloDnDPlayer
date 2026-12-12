// =====================================================================
// THE READY ACTION (gap analysis nice-to-have, PHB "Ready [Action]").
// Pressing Ready in a fight spends the action and asks what the character will do when the trigger comes:
//   an attack with a weapon   rolled with the Reaction against the selected foe when you press the trigger button
//   a spell                   one with a casting time of an action. It is cast now: the slot (or its free cast, when it has one left) is spent and holding it
//                             takes Concentration (a spell you were concentrating on ends). The trigger button
//                             releases it with the Reaction: you pick the targets and it resolves as always.
//                             If Concentration breaks first, or the trigger never comes, the spell is lost.
//   something else            moving up to your Speed, using an object: the trigger button notes it and spends the Reaction
// The readied action waits until the start of that character's next turn, then lapses. The buttons "Trigger: ..."
// and "Drop the readied action" sit among the character's buttons; a ⏳ chip shows on the card.
//   Ready.choose()  set(kind, id, trigger)  trigger()  drop()  state()  extras()  chipHTML(memberId)
//   Ready.releasing  the spell being released (js/battle.js charges the Reaction for it instead of the action)
// State: S.fx.ready = { kind, id, name, trigger, slot, free, releasing } (saved with the character).
// =====================================================================
(function () {
  if (!window.Battle || !window.FX) return;
  const R = window.Ready = { releasing: null };
  const who = () => $('charName').value || 'You';
  const st = () => (S.fx && S.fx.ready) || null;
  R.state = st;
  const redraw = () => { saveData(); if (typeof renderMagic === 'function') { try { renderMagic(); } catch (e) {} } if (typeof renderPlay === 'function') renderPlay(); Battle.render(); };
  const lvlOf = s => (typeof spellLevelNum === 'function' ? spellLevelNum(s.level) : parseInt(s.level) || 0);
  const slotFor = s => { const l = lvlOf(s); if (!l) return 0; if (window.Spells && Spells.noSlot && Spells.noSlot(s)) return -1;   /* a cast without a slot only (Geomantic Invocation): not readied */ for (let i = l; i <= 9; i++) if (S.spellSlots[i] && S.spellSlots[i].max - S.spellSlots[i].used > 0) return i; return -1; };
  const freeOf = s => !!(lvlOf(s) && window.Spells && Spells.freeCast && Spells.spendFree && Spells.freeCast(s));   // its free cast goes before a slot, as in castSpell
  const isAction = s => { const d = Battle.spellData ? Battle.spellData(s) : null; return !d || !d.castTime || d.castTime === 'action'; };
  const held = () => !!(S.concentration && S.concentration.ready);
  const label = r => (r.kind === 'weapon' ? `attack with ${r.name}` : r.kind === 'spell' ? `release ${r.name}` : r.name || 'act');

  R.options = () => {
    const out = [];
    ((window.Equip ? Equip.usable() : S.weapons) || []).forEach(w => { if (w.placeholder) return; if (typeof weaponsInHand === 'function' && weaponsInHand(w) <= 0) return; if (window.Ammo && Ammo.why(w)) return; out.push({ kind: 'weapon', id: w.id, name: w.name, text: 'One attack with your Reaction when the trigger comes.' }); });
    (S.spells || []).forEach(s => { if (window.WildShape && WildShape.blocked(s)) return; if (!isAction(s)) return; const free = freeOf(s), sl = free ? 0 : slotFor(s); if (sl < 0) return; if (lvlOf(s) && s.prepared === false) return;
      out.push({ kind: 'spell', id: s.id, name: s.name, text: free ? 'Cast now with its free cast (no spell slot) and held with Concentration; released with your Reaction.' : lvlOf(s) ? `Cast now with a level ${sl} slot and held with Concentration; released with your Reaction.` : 'A cantrip, held with Concentration; released with your Reaction.' }); });
    out.push({ kind: 'other', id: 0, name: 'Something else', text: 'Move up to your Speed, use an object or another action. The trigger button notes it and spends the Reaction.' });
    return out;
  };
  R.choose = () => {
    const opts = R.options();
    openModal('⏳ Ready: what will happen on the trigger?', `<p class="muted">Name what you are waiting for, then pick what ${esc(who())} ${verbFor(who(), 'does')} when it happens.</p>
      <input id="rdTrigger" type="text" placeholder="The trigger, for example: the ogre comes within reach" style="width:100%;margin-bottom:8px;">
      <div style="max-height:50vh;overflow:auto">${opts.map((o, i) => `<button class="modal-choice-btn" data-i="${i}"><strong>${esc(o.kind === 'weapon' ? 'Attack: ' + o.name : o.kind === 'spell' ? 'Spell: ' + o.name : o.name)}</strong><span>${esc(o.text)}</span></button>`).join('')}</div>`);
    document.querySelectorAll('#modalContent button[data-i]').forEach(b => { b.onclick = () => { const o = opts[parseInt(b.dataset.i)], tr = ($('rdTrigger') || {}).value || ''; closeModal(); if (o) R.set(o.kind, o.id, tr); }; });
  };
  R.set = (kind, id, trigger) => {
    if (!S.fx) S.fx = {};
    if (st()) R.drop(true);
    const r = { kind, id, trigger: String(trigger || '').trim(), name: '', slot: 0 };
    if (kind === 'weapon') { const w = (S.weapons || []).find(x => x.id === id); if (!w) return false; r.name = w.name; }
    else if (kind === 'spell') {
      const s = (S.spells || []).find(x => x.id === id); if (!s) return false;
      const free = freeOf(s), sl = free ? 0 : slotFor(s); if (sl < 0) { logMsg(`⚠️ No spell slot left for ${s.name}.`); return false; }
      r.name = s.name; r.slot = sl; if (free) r.free = true;
      if (S.concentration && window.Spells && Spells.endConcentration) Spells.endConcentration(`readying ${s.name}`);
      if (free) Spells.spendFree(s); else if (sl) S.spellSlots[sl].used++;
      S.concentration = { spell: `${s.name} (held)`, ready: true };
    } else r.name = 'the readied action';
    S.fx.ready = r;
    logMsg(`⏳ **${who()}** ${verbFor(who(), 'readies')}: ${label(r)}${r.trigger ? `, when *${r.trigger}*` : ''}.${kind === 'spell' ? ` ${r.free ? 'Its free cast is spent and the' : r.slot ? `The level ${r.slot} slot is spent and the` : 'The'} spell is held with Concentration.` : ''} It waits until the start of ${whose(who())} next turn.`);
    redraw(); return true;
  };
  function clear(d) { const fx = (d || S).fx; if (fx) delete fx.ready; }
  // The readied action is given up or runs out. A held spell is lost with its slot.
  R.drop = (quiet, why) => {
    const r = st(); if (!r) return false;
    if (r.kind === 'spell') { if (r.releasing && r.slot && S.spellSlots[r.slot]) S.spellSlots[r.slot].used = Math.min(S.spellSlots[r.slot].max, S.spellSlots[r.slot].used + 1); if (r.releasing && r.free) { const s = (S.spells || []).find(x => x.id === r.id); if (s) Spells.spendFree(s); } if (held()) S.concentration = null; }
    if (R.releasing === r.id) { R.releasing = null; if (Battle.armed && Battle.armed.kind === 'spell' && Battle.armed.id === r.id) Battle.armed = null; }
    clear();
    if (!quiet) logMsg(`⏳ ${whose(who(), 'Your')} readied action (${label(r)}) ${why || 'is dropped'}${r.kind === 'spell' ? (/lost/.test(why || '') ? '' : ': the spell is lost') + (r.slot ? ', its slot spent' : r.free ? ', its free cast spent' : '') : ''}.`);
    redraw(); return true;
  };
  R.trigger = () => {
    const r = st(); if (!r) return false;
    if (!FX.reactionFree()) { logMsg(`⚠️ ${who()} ${verbFor(who(), 'has')} no Reaction left for the readied action.`); return false; }
    const tr = r.trigger ? ` (*${r.trigger}*)` : '';
    if (r.kind === 'weapon') {
      const w = (S.weapons || []).find(x => x.id === r.id), e = typeof currentTarget === 'function' ? currentTarget() : null;
      if (!w) { R.drop(false, 'is lost: the weapon is gone'); return false; }
      if (!e || e.hp <= 0) { logMsg('⚠️ Select the foe the readied attack is for, then press the trigger again.'); return false; }
      const no = (window.Ammo && Ammo.why(w)) || (window.Range && Range.weaponCheck && !Range.weaponCheck(w, e).ok ? `${e.name} is out of reach` : '');
      if (no) { logMsg(`⚠️ The readied attack can't be made: ${no}.`); return false; }
      logMsg(`⏳ The trigger comes${tr}: **${who()}** ${verbFor(who(), 'attacks')} with the Reaction.`);
      FX.attackWith(w, { target: e, keepTurn: true, reaction: true }); if (FX.flushAfter) FX.flushAfter();
      if (FX.reactionFree()) FX.useReaction();
      clear(); redraw(); return true;
    }
    if (r.kind === 'spell') {
      const s = (S.spells || []).find(x => x.id === r.id);
      if (!s || (!r.releasing && !held())) { R.drop(false, 'is lost: Concentration on it broke'); return false; }
      if (!r.releasing) { if (r.slot && S.spellSlots[r.slot]) S.spellSlots[r.slot].used = Math.max(0, S.spellSlots[r.slot].used - 1); if (r.free) Spells.spendFree(s, true); S.concentration = null; r.releasing = true; logMsg(`⏳ The trigger comes${tr}: **${who()}** ${verbFor(who(), 'releases')} ${s.name} with the Reaction. Pick its target.`); }
      R.releasing = s.id; Battle.armed = null;
      Battle.castUI(s.id); return true;
    }
    logMsg(`⏳ The trigger comes${tr}: **${who()}** ${verbFor(who(), 'acts')} with the Reaction.`);
    FX.useReaction(); clear(); redraw(); return true;
  };
  R.extras = () => {
    const r = st(); if (!r || !S.combat.active) return [];
    const lost = r.kind === 'spell' && !r.releasing && !held();
    return [{ id: 'fx:Ready trigger', name: `Trigger: ${label(r)}`, cost: 'reaction', own: true, spends: true, icon: '⏳', text: `${r.trigger ? 'When ' + r.trigger + ': ' : ''}${label(r)} with your Reaction.${lost ? ' Concentration broke: the spell is lost.' : ''}`, run: R.trigger },
      { id: 'fx:Ready drop', name: 'Drop the readied action', cost: 'free', own: true, icon: '⏳', text: 'Give the readied action up.', run: () => R.drop() }];
  };
  R.chipHTML = id => {
    let r = null;
    if (id === undefined || id === null || String(id) === String(P.activeId)) r = st();
    else { const m = typeof memberById === 'function' ? memberById(id) : null; r = m && m.data && m.data.fx ? m.data.fx.ready : null; }
    return r ? `<span class="chip chip-good" title="Readied${r.trigger ? ' for: ' + esc(r.trigger) : ''}. Waits until the start of their next turn; the Trigger button is among their buttons.">⏳ Ready: ${esc(label(r))}</span>` : '';
  };

  // ---------- hooks ----------
  const std = Battle.standard;
  Battle.standard = function (key) {
    if (key !== 'ready' || !S.combat.active) return std.apply(this, arguments);
    const t = Battle.turn(), a0 = t.action, x0 = t.extraActions || 0;
    const res = std.apply(this, arguments);
    const t2 = Battle.turn();
    if (t2.action !== a0 || (t2.extraActions || 0) !== x0) R.choose();
    return res;
  };
  // The start of the character's next turn: what was readied and not used lapses.
  const ts = FX.turnStart;
  FX.turnStart = function () { try { if (st()) R.drop(false, 'was not triggered'); } catch (e) { console.error(e); } return ts.apply(this, arguments); };
  wrap('castSpell', function (o, a) {
    const r = st(); if (!r || r.kind !== 'spell' || R.releasing !== a[0]) return o.apply(this, a);
    const res = o.apply(this, a);
    if (res !== false) { R.releasing = null; clear(); redraw(); }
    return res;
  });
  wrap('endCombat', function (o, a) { try { R.releasing = null; P.members.forEach(m => clear(m.id === P.activeId ? S : (m.data || {}))); if (held()) S.concentration = null; } catch (e) {} return o.apply(this, a); });
  wrap('switchMember', function (o, a) { R.releasing = null; return o.apply(this, a); });
})();
