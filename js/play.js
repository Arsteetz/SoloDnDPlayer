// =====================================================================
// PLAY SCREEN: tabs, the character card, the actions bar, quick checks
// and saves, and the combat bar. Everything here is display + clicks;
// the rules live in character.js / combat.js / magic.js.
// =====================================================================

// --- TABS ---
function showTab(name) {
  if (name === 'inventory' || name === 'spells') { CharSheet.tab(name); name = 'character'; }   // Inventory and Spells are sub-tabs of the Character tab now (old links and saved tabs)
  document.querySelectorAll('.tab-page').forEach(p => p.classList.toggle('active', p.id === `tab-${name}`));
  document.querySelectorAll('.tab-btn').forEach(b => { const on = b.dataset.tab === name; b.classList.toggle('active', on); if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });   // aria-current (UI-01)
  try { localStorage.setItem('soloDndTab', name); } catch (e) {}
  if (name === 'character') drawSheetPanelsIfStale();
  if (name === 'play') { const l = $('log'); if (l) l.scrollTop = l.scrollHeight; }   // the Adventure Log opens at its newest line
}

// --- FEATURE USE (from the actions bar) ---
function useFeature(id) {
  const t = trackerById(id); if (!t) return;
  if (window.FX && FX.handles(t)) { FX.use(FX.nameOf(t)); return; }   // options, targets, effects (js/features-ui.js)
  // Incapacitated (no actions or bonus actions): features can't be used, except switching one off
  // and Relentless Endurance (it triggers when you drop to 0 HP).
  const r = pcRestrictions();
  if (r.blocked.action && r.blocked.bonus && !t.isToggledOn && t.name !== 'Relentless Endurance') {
    logMsg(`🚫 Can't use ${t.name}: ${r.blocked.action}.`); return;
  }
  if (t.toggleEffects) { toggleTrackerState(id); return; }

  if (t.name === 'Relentless Endurance') {
    if (t.used >= t.max) { logMsg('⚠️ Relentless Endurance is already used.'); return; }
    if ((parseInt($('charHP').value) || 0) > 0) { logMsg('💡 Relentless Endurance works when you drop to 0 HP.'); return; }
    t.used++; $('charHP').value = 1; logMsg('💪 **Relentless Endurance!** You drop to 1 HP instead.'); hpChanged(); refreshSheet(); return;
  }

  if (window.Feats && Feats.cardUse && Feats.cardUse(t)) { refreshSheet(); return; }   // a card that arms something (Arcane Overload, js/feats.js)

  if (t.max > 0 && (t.pool || t.max > 20)) {
    const left = t.max - t.used;
    const amt = parseInt(prompt(`${t.name}: how many to spend? (${left} left)`, t.heals ? String(Math.min(left, (parseInt($('charMaxHP').value) || 0) - (parseInt($('charHP').value) || 0))) : '1'));
    if (!amt || amt < 0) return;
    if (amt > left) { logMsg(`⚠️ Only ${left} left in ${t.name}.`); return; }
    t.used += amt;
    let msg = `✋ **${t.name}**: spent ${amt} (${t.max - t.used} left).`;
    if (t.heals) msg += ` Healed **${healHP(amt)}** HP.`;
    logMsg(msg); refreshSheet(); return;
  }

  if (t.max > 0) {
    if (t.used >= t.max) { logMsg(`⚠️ No uses of **${t.name}** left (${rechargeLabel(t) || 'recharges on a rest'}).`); return; }
    t.used++;
  }
  let msg = `✨ **${window.FX && FX.labelOf ? FX.labelOf(t) : t.name}**${t.max > 0 ? ` (${t.max - t.used}/${t.max} left)` : ''}`;   // with the option picked at Sync ("Giant Ancestry: Hill's Tumble")
  if (t.roll) {
    const r = rollDice(expandRoll(t.roll));
    msg += `: ${r.text} = **${r.total}**`;
    if (t.heals) msg += `. Healed **${healHP(r.total)}** HP (${$('charHP').value}/${$('charMaxHP').value}).`;
  }
  logMsg(msg); refreshSheet();
}

function isActionable(t) { return t.max > 0 || t.toggleEffects || t.roll; }

// --- RENDER ---
// renderPlay() asks for a redraw of the play screen. The redraw runs once, right after the
// current click has finished changing things (a microtask, so it still shows in the same frame),
// however many times renderPlay() was called. drawPlay() draws immediately.
let playDrawQueued = false;
function renderPlay() {
  if (playDrawQueued) return;
  playDrawQueued = true;
  queueMicrotask(() => { playDrawQueued = false; drawPlay(); });
}

function drawPlay() {
  if (!$('playCard')) return;
  drawPass(drawPlayNow);
}
function drawPlayNow() {
  const lvl = charLevel();
  const mcLine = window.MC && MC.multi() ? MC.classes().map(c => `${c.className} ${c.level}${c.subClass ? ` (${c.subClass})` : ''}`).join(' / ') : '';   // multiclass (js/multiclass.js)
  const who = [$('charRace').value, mcLine || $('charClass').value].filter(Boolean).join(' ');
  $('playName').textContent = $('charName').value || 'Unnamed Adventurer';
  $('playSub').textContent = `Level ${lvl}${who ? ' ' + who : ''}${$('charSubclass').value && !mcLine ? ' · ' + $('charSubclass').value : ''}`;
  $('playInitials').textContent = initialsOf($('charName').value || '?');

  const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0, temp = parseInt($('charTempHP').value) || 0;
  const rr = pcRestrictions();
  // the Speed box as typed, and the Fly Speed a spell, a Beast form or an item gives a hero whose box says it can't move ("0ft, fly 60")
  const speedShown = () => { const t = $('charSpeed').value, s = sheetSpeeds(); return !s.walk && s.fly && !/fly/i.test(t) ? `${t}, fly ${s.fly}` : t; };
  setHTML($('playHP'), hpBarHTML(hp, max, 'big') + (temp ? `<span class="chip chip-temp">+${temp} temp</span>` : ''));
  setHTML($('playStats'), [
    ['AC', window.FX ? String(FX.ac()) : $('charAC').value], ['Init', fmtMod(initiativeBonus())], ['Speed', rr.blocked.move ? '0 ft' : (rr.speed !== undefined && rr.speed !== sheetBaseSpeed() ? `${rr.speed} ft` : speedShown())], ['Prof', `+${profBonus()}`],
    ['Hit Dice', window.MC && MC.multi() && !S.hitDiceTyped ? MC.poolText() : `${hitDiceTotal() - S.hitDiceUsed}/${hitDiceTotal()} ${$('charHitDice').value}`]
  ].map(([k, v]) => `<div class="pstat"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('') +
    ($('spellAbility').value ? `<div class="pstat"><span>Spell DC</span><strong>${spellDC()}</strong></div>` : ''));

  // Active effects (features you've switched on)
  const active = S.trackers.filter(t => t.isToggledOn);
  const blockedList = Object.entries(rr.blocked).filter(([k]) => k !== 'standUp').map(([k, why]) => `<span class="chip chip-block" title="${esc(why)}">🚫 ${({ action: 'Actions', bonus: 'Bonus Actions', reaction: 'Reactions', move: 'Moving', speak: 'Speaking', attack: 'Attacking' })[k] || k}</span>`).join('');
  const stand = isOn(S.conditions.prone) && !rr.blocked.standUp && hp > 0 ? `<button class="mini-btn" onclick="standUp()" title="Costs half your Speed">🧍 Stand up</button>` : '';
  setHTML($('playNotes'), (blockedList ? `<div class="chips">${blockedList}</div>` : '') + stand +
    (rr.notes.length ? `<ul class="cond-notes">${rr.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''));
  setHTML($('playEffects'), active.map(t => `<span class="chip chip-good" title="${esc(t.desc)}">⚡ ${esc(t.name)}<button onclick="toggleTrackerState(${t.id})" title="End" aria-label="End">✕</button></span>`).join('') + disarmedChipHTML() + (window.FX ? FX.chipsHTML() : '')
    + (S.concentration && window.Spells && Spells.endConcentration ? `<span class="chip chip-conc" title="Concentrating on ${esc(S.concentration.spell)}. Taking damage calls for a CON save.">🧠 ${esc(S.concentration.spell)}<button onclick="Spells.endConcentration('ended on purpose')" title="End ${esc(S.concentration.spell)} now (no action needed)" aria-label="End ${esc(S.concentration.spell)}">✕</button></span>` : ''));

  placeFight(); renderActions(); renderRollBar(); renderCombatBar(); renderRoster();
}

// UI-04: out of a fight the combat bar (Start Combat and the fight's options) lives in the Start a fight window and the
// right column shows the scene; in a fight (on this screen) the bar is back above the foes. The foes' cards show once there are any.
function placeFight() {
  const bar = $('combatBar'), block = $('fightBlock'), dlg = $('fightDlg'); if (!bar || !block) return;
  const on = !!S.combat.active, foes = S.enemies.length;
  const home = on ? block : $('fightDlgBar');
  if (home && bar.parentNode !== home) { if (on) block.insertBefore(bar, $('enemyTracker')); else home.appendChild(bar); }
  block.hidden = !(on || foes);
  const btn = $('startFightBtn');
  if (btn) { btn.hidden = on; btn.textContent = foes ? 'Fight these foes' : 'Start a fight'; }
  const list = $('fightFoes');
  if (list) setHTML(list, foes ? 'In this fight: ' + S.enemies.map(e => `<b>${esc(e.name)}</b>${e.hp <= 0 ? ' (down)' : ''}`).join(', ') : 'No foes yet. Type a monster above and press Add.');
  const mapBtn = $('openMapBtn'); if (mapBtn && window.BattleMap) mapBtn.textContent = BattleMap.on() ? 'Close map' : 'Open map';
  if (on && dlg && dlg.open) dlg.close();
}
window.Play = {
  fightDialog() {
    const d = $('fightDlg'); if (!d) return; placeFight();
    if (!d.dataset.wired) { d.dataset.wired = '1'; d.addEventListener('click', ev => { if (ev.target.closest('[data-close]')) d.close(); }); }
    d.showModal(); const n = $('newEnemyName'); if (n) n.focus();
  },
  toggleMap() { if (window.BattleMap) { BattleMap.toggle(); placeFight(); } }
};

// The Attacks, Features and Spells of the base Play screen: the combat bar's layout, grouped by what each costs (js/battle.js).
function renderActions() { if (window.Battle && Battle.drawPlayBar) Battle.drawPlayBar($('actionsBar')); }

function renderRollBar() {
  setHTML($('saveButtons'), ABILS.map(a => {
    const adv = advSources(`save_${a}`).length || SPECIES[$('charRace').value]?.saveAdv?.includes(a);
    return `<button class="mini-btn ${adv ? 'has-adv' : ''}" onclick="quickRoll('${a}', true)" title="${ABILITY_NAMES[a]} saving throw${adv ? ' (advantage)' : ''}">${a.toUpperCase()} ${fmtMod(saveBonus(a))}</button>`;
  }).join(''));
  const sel = $('checkSelect'); const keep = sel.value;
  if (setHTML(sel, '<option value="">Roll a check…</option>' +
    Object.keys(SKILLS).map(k => `<option value="skill:${k}">${NAMES[k]} ${fmtMod(skillTotal(k).total)}</option>`).join('') +
    ABILS.map(a => `<option value="abil:${a}">${ABILITY_NAMES[a]} (raw) ${fmtMod(abilMod(a))}</option>`).join(''))) sel.value = keep;
}
// A DC in the box beside the list: the check is scored against it and the result logged (a check has no automatic success or failure).
function rollFromSelect(v) {
  if (!v) return;
  const [kind, key] = v.split(':');
  const dc = parseInt(($('checkDC') || {}).value) || null;
  const total = kind === 'skill' ? quickRoll(SKILLS[key], false, key, dc) : quickRoll(key, false, null, dc);
  if (dc) logMsg(total >= dc ? `✅ **Success**: ${total} vs DC ${dc}` : `❌ **Failure**: ${total} vs DC ${dc}`);
  $('checkSelect').value = '';
}
function setAvgDamage(on) { P.avgDamage = !!on; saveData(); renderPlay(); }

function renderCombatBar() {
  const el = $('combatBar'); if (!el) return;
  const mapBtn = $('openMapBtn'); if (mapBtn && window.BattleMap) mapBtn.textContent = BattleMap.on() ? 'Close map' : 'Open map';   // the map's own ✕ comes through here too
  const autoBox = `<label class="muted auto-mon" title="On: the computer plays the monsters' turns. Off: you pick each monster's attack and who it goes for (its buttons on its card)."><input type="checkbox" ${P.autoMonsters ? 'checked' : ''} onchange="setAutoMonsters(this.checked)"> 🤖 Monsters play themselves</label>`;
  const avgBox = `<label class="muted auto-mon" title="On: enemies deal the average damage printed in their stat block (2d8+4 is always 13; a Critical Hit doubles the dice: 22). Off: their damage is rolled."><input type="checkbox" id="avgDamage" ${P.avgDamage ? 'checked' : ''} onchange="setAvgDamage(this.checked)"> 📊 Average enemy damage</label>`;
  if (!S.combat.active) {
    el.innerHTML = `<button class="primary" onclick="startCombat()">⚔️ Start Combat</button><button class="mini-btn" onclick="rollInitiative()">⏱️ Initiative ${fmtMod(initiativeBonus())}</button>${autoBox}${avgBox}`;
    return;
  }
  const order = S.combat.order.map((o, i) => {
    const e = isMemberId(o.id) ? null : S.enemies.find(x => x.id === o.id);
    const m = isMemberId(o.id) ? memberById(o.id) : null;
    const down = (e && e.hp <= 0) || (m && memberDead(m));
    return `<span class="turn-chip ${i === S.combat.turn ? 'current' : ''} ${m ? 'player' : ''} ${down ? 'down' : ''}">${o.init} ${esc(combatantName(o))}</span>`;
  }).join('');
  el.innerHTML = `<strong>Round ${S.combat.round}</strong><div class="turn-order">${order}</div>
    <button class="primary" onclick="nextTurn()">${isPlayerTurn() ? 'End Turn ▶' : 'Next ▶'}</button>
    <button class="mini-btn ghost" onclick="endCombat()">End Combat</button>${autoBox}${avgBox}`;
}
