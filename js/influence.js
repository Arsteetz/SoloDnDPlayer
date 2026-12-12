// =====================================================================
// THE INFLUENCE ACTION (gap analysis nice-to-have, PHB Rules Glossary "Influence" and "Attitude", DMG chapter 2).
// The Influence button in a fight used to roll Persuasion and stop. Now it asks how the character is urging the
// creature and what the creature's attitude is, and reads the result:
//   check      Deception, Intimidation, Performance or Persuasion (Charisma), or Animal Handling (Wisdom) for a
//              Beast or Monstrosity
//   DC         15 or the creature's Intelligence score, whichever is higher (the selected foe's stat block)
//   attitude   Friendly: Advantage. Hostile: Disadvantage. Indifferent: neither.
//   result     success: it does as urged. Failure: wait 24 hours before urging it the same way again.
// What the creature then does is yours to play: a success does not end the fight or change the foe's side by itself.
// The attitude is picked here. When the foe is one of the current adventure scene's people (Adventure tab, matched by name),
// its attitude there is picked for you (you can change it).
//   Influence.open()                         the box (the action is already spent)
//   Influence.roll(skill, attitude, foeId)   { total, dc, ok }
// =====================================================================
(function () {
  if (!window.Battle || !window.FX) return;
  const I = window.Influence = {};
  const who = () => $('charName').value || 'You';
  const SK = [['persuasion', 'Persuading a creature that understands you'], ['deception', 'Deceiving a creature that understands you'], ['intimidation', 'Intimidating a creature'], ['performance', 'Amusing a creature'], ['animal', 'Gently coaxing a Beast or Monstrosity']];
  const ATT = { friendly: 'Friendly', indifferent: 'Indifferent', hostile: 'Hostile' };
  const rec = e => { try { return e && e.monster && window.SRDEngine && SRDEngine.MONSTERS ? SRDEngine.MONSTERS[e.monster] : null; } catch (x) { return null; } };
  const foe = id => (id === undefined || id === null || id === '' ? null : (S.enemies || []).find(e => String(e.id) === String(id)) || null);
  I.intOf = e => { const m = rec(e); return m && m.abilities ? parseInt(m.abilities.int) || 0 : 0; };
  const nrm = x => String(x || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s*\(.*\)\s*$/, '').replace(/\s+\d+$/, '').trim();
  I.adventureAttitude = e => { if (!e || !Battle.campaignNpcs) return null; const n = Battle.campaignNpcs().find(x => nrm(x.name) === nrm(e.name)); return n && ATT[n.attitude] ? n.attitude : null; };
  I.dc = e => Math.max(15, I.intOf(e));
  const animalOk = e => { const m = rec(e); return !m || /beast|monstrosity/i.test(String(m.type || '')); };

  I.roll = (skill, attitude, foeId) => {
    if (!SKILLS[skill]) return null;
    const e = foe(foeId), dc = I.dc(e), n = I.intOf(e), name = e ? e.name : 'the creature';
    const adv0 = FX.advExtra, dis0 = FX.disFor; let total;
    // the attitude's Advantage or Disadvantage joins whatever else applies to this check, for this one roll
    FX.advExtra = function (k) { const out = (adv0.apply(this, arguments) || []).slice(); if (attitude === 'friendly' && k === `skill_${skill}`) out.push('a Friendly creature'); return out; };
    FX.disFor = function (k) { const out = (dis0.apply(this, arguments) || []).slice(); if (attitude === 'hostile' && k === `skill_${skill}`) out.push('a Hostile creature'); return out; };
    try {
      logMsg(`🗣️ **${who()}** ${verbFor(who(), 'urges')} ${name} (${ATT[attitude] || 'Indifferent'}): ${NAMES[skill]} against DC ${dc}${n > 15 ? ` (its Intelligence score)` : ''}.`);
      total = quickRoll(SKILLS[skill], false, skill);
    } finally { FX.advExtra = adv0; FX.disFor = dis0; }
    const ok = typeof total === 'number' && total >= dc;
    logMsg(ok ? `✅ **${total}** against DC ${dc}: ${name} does as urged, if it was only hesitant. Something repugnant to it or against its alignment fails all the same.` : `❌ **${total}** against DC ${dc}: ${name} is not moved. Wait 24 hours before urging it in the same way again.`);
    if (typeof saveData === 'function') saveData();
    return { total, dc, ok };
  };

  I.open = () => {
    const t = typeof currentTarget === 'function' ? currentTarget() : null, e = t && t.hp > 0 ? t : null, dc = I.dc(e), n = I.intOf(e), adv = I.adventureAttitude(e);
    const bonus = k => { try { return fmtMod(skillTotal(k).total); } catch (x) { return ''; } };
    openModal('🗣️ Influence', `<p class="muted">${e ? `${esc(who())} ${verbFor(who(), 'urges')} <strong>${esc(e.name)}</strong>.` : `${esc(who())} ${verbFor(who(), 'urges')} a creature.`} DC <strong>${dc}</strong>${n > 15 ? ` (its Intelligence score, ${n})` : ' (15, or its Intelligence score when that is higher)'}. A willing creature needs no check, and one asked for something repugnant to it refuses: roll only when it is hesitant.</p>
      <label class="tiny">Its attitude <select id="infAtt"><option value="friendly">Friendly: Advantage</option><option value="indifferent">Indifferent</option><option value="hostile"${e && !adv ? ' selected' : ''}>Hostile: Disadvantage</option></select></label>${adv ? ` <span class="tiny muted">(${esc(ATT[adv])} in the adventure)</span>` : ''}
      <div style="margin-top:8px">${SK.map(([k, text]) => { const no = k === 'animal' && e && !animalOk(e); return `<button class="modal-choice-btn" data-k="${k}"${no ? ' disabled title="Only a Beast or a Monstrosity"' : ''}><strong>${esc(NAMES[k])} ${bonus(k)}</strong><span>${esc(text)}${no ? ' (this one is neither)' : ''}</span></button>`; }).join('')}</div>`);
    if ($('infAtt')) $('infAtt').value = adv || (e ? 'hostile' : 'indifferent');
    document.querySelectorAll('#modalContent button[data-k]').forEach(b => { b.onclick = () => { const att = ($('infAtt') || {}).value || 'indifferent', k = b.dataset.k; closeModal(); I.roll(k, att, e ? e.id : null); if (typeof render === 'function') render(); }; });
  };

  const std = Battle.standard;
  Battle.standard = function (key) {
    if (key !== 'influence' || !S.combat.active) return std.apply(this, arguments);
    const t = Battle.turn(), a0 = t.action, x0 = t.extraActions || 0, q = window.quickRoll;
    window.quickRoll = function () { return 0; };              // the plain Persuasion roll is replaced by the box
    let res; try { res = std.apply(this, arguments); } finally { window.quickRoll = q; }
    const t2 = Battle.turn();
    if (t2.action !== a0 || (t2.extraActions || 0) !== x0) I.open();
    return res;
  };
})();
