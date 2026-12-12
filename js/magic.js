// =====================================================================
// MAGIC: spellcasting stats, spell slots, spells (casting uses a slot).
// =====================================================================

function updateSpellStats() {
  const ability = $('spellAbility').value;
  if (!ability) { $('spellDC').textContent = '—'; $('spellAtk').textContent = '—'; return; }
  $('spellDC').textContent = spellDC();
  $('spellAtk').textContent = fmtMod(profBonus() + abilMod(ability) + spellAtkBonus());
}

// Items that add to spell attack rolls (Wand of the War Mage, Rod of the Pact Keeper...): profile effects "spellAtk" (js/itemfx.js)
function spellAtkBonus() { try { if (!window.FX || !FX.profile) return 0; const p = FX.profile(); return p.of('spellAtk').reduce((t, x) => t + p.val(x), 0); } catch (e) { return 0; } }
// Spell save DC bonuses: the sheet's own (passive buffs, switched-on trackers that carry the effect), then the feature profile's
// "spellDC" effects (engine/features.js: Innate Sorcery while on, Robe of the Archmagi +2, Rod of the Pact Keeper +N) that the
// sheet does not already count, so a switch-on that both carry adds once.
// With no arguments: the character on screen. spellDCBonus(data, profile): another party member's saved sheet and its feature
// profile (FX.profileFor(data)); without a profile only the sheet's own bonuses count.
function spellDCBonus(d, prof) {
  const src = d || S;
  let b = 0; const own = new Set(); const base = n => String(n || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '');
  (src.passiveBuffs || []).forEach(e => { if (e.type === 'spellDC') { b += e.value || 0; if (e.source) own.add(base(e.source)); } });
  (src.trackers || []).forEach(t => { if (t.isToggledOn && t.toggleEffects) t.toggleEffects.forEach(e => { if (e.type === 'spellDC') { b += e.value || 0; own.add(base(t.name)); } }); });
  try { const p = prof || (!d && window.FX && FX.profile ? FX.profile() : null); if (p) p.of('spellDC').forEach(x => { if (!own.has(base(x.src))) b += p.val(x); }); } catch (e) { /* no profile */ }
  return b;
}
function spellDC() { const ab = (window.MC && MC.castAbility()) || $('spellAbility').value; return ab ? 8 + profBonus() + abilMod(ab) + spellDCBonus() : 0; }   // a multiclass spell: its class's ability (js/multiclass.js)

function setSlotsForClass(type, level, table) {
  const slots = emptySlots();
  if (Array.isArray(table) && table.length) (table[Math.min(20, Math.max(1, level)) - 1] || []).forEach((n, i) => { slots[i + 1].max = n; });   // a class's own table (Tasha's Spellcaster sidekick)
  else if (type === 'pact') {
    const [count, lvl] = PACT_SLOTS[level - 1];
    slots[lvl].max = count;
  } else {
    // third: Eldritch Knight / Arcane Trickster (subclass at level 3), the full-caster row of a third of the level, rounded up
    const row = type === 'third' ? (level >= 3 ? FULL_CASTER_SLOTS[Math.ceil(level / 3) - 1] : []) : type === 'half' ? FULL_CASTER_SLOTS[Math.ceil(level / 2) - 1] : FULL_CASTER_SLOTS[level - 1];
    row.forEach((n, i) => { slots[i + 1].max = n; });
  }
  for (let i = 1; i <= 9; i++) slots[i].used = Math.min(S.spellSlots[i]?.used || 0, slots[i].max);
  S.spellSlots = slots;
  S.pactSlots = type === 'pact';
  renderSpellSlots();
}

function renderSpellSlots() {
  let html = '';
  for (let i = 1; i <= 9; i++) {
    const s = S.spellSlots[i];
    if (s.max > 0) {
      const bubbles = Array.from({ length: s.max }, (_, j) => `<div class="track-bubble ${j < s.used ? 'used' : ''}" role="button" tabindex="0" aria-pressed="${j < s.used}" aria-label="Level ${i} slot ${j + 1} of ${s.max}, ${j < s.used ? 'used' : 'unused'}" onclick="toggleSpellSlot(${i}, ${j})"></div>`).join('');
      html += `<div class="inline-group" style="margin-bottom:4px;"><strong style="flex:0 0 48px;">Lvl ${i}</strong><div class="bubble-wrap" style="margin-top:0;">${bubbles}</div><span class="muted" style="flex:0 0 auto;">${s.max - s.used}/${s.max}</span></div>`;
    }
  }
  const pact = []; for (let i = 1; i <= 9; i++) if (S.spellSlots[i] && S.spellSlots[i].pact) pact.push(`${S.spellSlots[i].pact} at level ${i}`);   // multiclass: Pact slots among the others
  $('spellSlotsContainer').innerHTML = (S.pactSlots ? '<div class="muted" style="margin-bottom:4px;">Pact Magic: slots return on a Short Rest</div>' : '') +
    (pact.length ? `<div class="muted" style="margin-bottom:4px;">Includes Pact Magic slots (${pact.join(', ')}): they return on a Short Rest</div>` : '') +
    (html || '<span class="muted">No spell slots. Sync a spellcasting class or set them below.</span>');
}

function toggleSpellSlot(level, idx) {
  const s = S.spellSlots[level];
  s.used = s.used === idx + 1 ? idx : idx + 1;
  renderSpellSlots(); saveData();
}

function updateMaxSlots() {
  const level = parseInt($('slotLevel').value), val = parseInt($('slotMax').value) || 0;
  if (!(level >= 1 && level <= 9)) return;
  S.spellSlots[level].max = val;
  S.spellSlots[level].used = Math.min(S.spellSlots[level].used, val);
  $('slotLevel').value = ''; $('slotMax').value = '';
  renderSpellSlots(); saveData();
}

// Spell level: "C" or 0 = cantrip; 1-9 = needs a slot of that level or higher.
function spellLevelNum(lvl) { const n = parseInt(lvl); return isNaN(n) ? 0 : n; }

function addSpell() {
  const name = $('newSpellName').value.trim(); if (!name) return;
  // SRD spells fill in their own level and dice; anything else needs a level ("C" for a cantrip).
  const srd = window.SRDEngine && SRDEngine.findSpell ? SRDEngine.findSpell(name) : null;
  let lvl = $('newSpellLvl').value.trim();
  if (!lvl && !srd) { logMsg(`⚠️ **${name}** isn't in the SRD list: type its level first (C for a cantrip).`); $('newSpellLvl').focus(); return; }
  if (!lvl) lvl = srd.level ? String(srd.level) : 'C';
  const dmg = $('newSpellDmg').value.trim() || (srd && srd.damage ? srd.damage.map(d => `${d.dice} ${d.type || ''}`.trim()).join(' + ') : '');
  S.spells.push({ id: newId(), name: srd ? srd.name : name, level: lvl, damage: dmg, ...(srd ? { slug: SRDEngine.spellSlug(srd.name) } : {}) });
  $('newSpellName').value = ''; $('newSpellLvl').value = ''; $('newSpellDmg').value = '';
  renderSpells(); saveData();
}
// 🆓 on a spell row: it can be cast once per Long Rest without a slot (js/spellcast.js Spells.freeCast); the notes the app writes switch it on by themselves.
function toggleFreeSpell(id) { const s = S.spells.find(x => x.id === id); if (!s) return; s.free = !Spells.isFree(s); if (!s.free) delete s.freeUsed; renderSpells(); saveData(); }
function removeSpell(id) { S.spells = S.spells.filter(s => s.id !== id); renderSpells(); saveData(); }

function renderSpells() {
  const sorted = [...S.spells].sort((a, b) => spellLevelNum(a.level) - spellLevelNum(b.level) || a.name.localeCompare(b.name));
  $('spellList').innerHTML = sorted.map(s => `
    <div class="spell-row">
      <strong style="flex:2;">${esc(s.name)} <span class="muted">(${spellLevelNum(s.level) ? 'Lvl ' + spellLevelNum(s.level) : 'Cantrip'})</span>${s.always ? ' <span class="chip chip-good" title="' + esc(s.notes || 'Always prepared') + '">📿 always</span>' : ''}${window.MC ? MC.spellTag(s) : ''}${window.Spells && Spells.isFree && Spells.isFree(s) ? (Spells.freeCast(s) ? ' <span class="chip chip-good" title="Once per Long Rest without a spell slot">🆓 free cast</span>' : ' <span class="chip" title="The free cast comes back on a Long Rest">🆓 used</span>') : ''}</strong>
      <span class="muted" style="flex:1;">${esc(s.damage)}</span>
      ${spellLevelNum(s.level) && window.Spells && Spells.isFree ? `<button class="mini-btn${Spells.isFree(s) ? '' : ' ghost'}" onclick="toggleFreeSpell(${s.id})" title="Once per Long Rest without a spell slot (Magic Initiate, species spells, Fey-Touched, Shadow-Touched): click to switch on or off">🆓</button>` : ''}
      <button class="mini-btn" onclick="castSpell(${s.id})">✨ Cast</button>${spellLevelNum(s.level) && window.Spells && Spells.info(s).ritual ? `<button class="mini-btn ghost" onclick="castSpell(${s.id}, { ritual: true })" title="Cast it as a Ritual: 10 minutes longer, no spell slot (not in a fight)">🕯️ Ritual</button>` : ''}
      <button class="mini-btn ghost edit-only" onclick="removeSpell(${s.id})" aria-label="Remove ${esc(s.name)}">✕</button>
    </div>`).join('');
  if (window.Builder && Builder.renderSpellsBadge) Builder.renderSpellsBadge();
}

// castSpell (the ✨ Cast buttons above) is js/spellcast.js.

// A spell attack's d20 once the roll boosts have had their say. A spell attack is an attack roll like a weapon's, so a
// miss is offered the same things (js/features-ui.js adjustD20): Heroic Inspiration, Lucky, Halfling Luck, Peerless Skill,
// a held Bardic Inspiration die, Peerless Aim, Stroke of Luck... A natural 1 still misses unless a reroll or a
// "miss becomes a hit" feature saves it; a 20 is a critical hit, also when a reroll or Stroke of Luck made it one.
//   r: what d20Test returned; total: the roll with every bonus; ac: the target's AC, or null when there is none to compare
// Returns {roll, total, hit, crit, nat1, note}. note is '' when no feature stepped in.
function spellAttackOutcome(r, total, ac) {
  let roll = r.roll, forceHit = false, note = '';
  if (window.FX && FX.adjustD20 && !r.autoFail) {
    const fx = FX.adjustD20('attack', r, total, { dc: ac != null ? ac : undefined, spell: true });
    if (fx) { note = fx.note + (fx.roll !== roll || fx.total !== total ? `: now ${fx.total}` : ''); roll = fx.roll; total = fx.total; forceHit = !!fx.forceHit; }
  }
  const nat20 = roll === 20, nat1 = roll === 1;
  const hit = !r.autoFail && (forceHit || nat20 || (!nat1 && (ac == null || total >= ac)));
  const auto = hit && !nat20 && !!r.autoCrit;     // a hit from within 5 ft on a Paralyzed or Unconscious target (engine/rules.js)
  if (auto) note = [note, 'Hit from within 5 ft on a paralyzed/unconscious target: automatic critical'].filter(Boolean).join('; ');
  return { roll, total, hit, crit: hit && (nat20 || auto), nat1, note };
}

// Spell attack roll (target, conditions, features and exhaustion all apply)
function rollSpellAttack() {
  const ab = $('spellAbility').value; if (!ab) { logMsg('⚠️ Pick a spellcasting ability on the Spells page (🧝 Character tab) first.'); return; }
  const why = pcAttackBlock(currentTarget()?.id);
  if (why) { logMsg(`🚫 ${$('charName').value || 'You'} can't attack: ${why}.`); return; }
  const bonus = profBonus() + abilMod(ab) + spellAtkBonus();
  const target = currentTarget();
  const reasons = advSources('attack_spell');
  const r = d20Test('attack', ab, { adv: reasons.length > 0, reasons, target, ranged: true });
  const ex = r.extra && r.extra.total ? r.extra : null;
  const total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
  const ac = target && target.ac ? parseInt(target.ac) : null;
  const o = spellAttackOutcome(r, total, ac);
  let msg = `🔮 **Spell Attack**${target ? ` → ${target.name}` : ''}: d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**${o.roll === 20 && !r.autoFail ? ' ✨ CRITICAL' : o.nat1 ? ' 💀 natural 1' : ''}`;
  if (r.notes.length) msg += `\n*${r.notes.join('; ')}*`;
  if (o.note) msg += `\n*${o.note}*`;
  if (ac != null) msg += `\n${o.hit ? '**HIT**' : '**MISS**'} (AC ${target.ac}). Use the 🩸 box on the enemy to apply spell damage.`;
  msg += '\n*Manual roll: no spell was cast and nothing was spent (a spell cast from its own button rolls its own attack).*';
  logMsg(msg);
}
