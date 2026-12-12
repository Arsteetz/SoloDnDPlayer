// =====================================================================
// CHARACTER: abilities, skills, saves, species/class/background,
// feature sync, resource trackers, and rests.
// =====================================================================

// --- SETUP ---
function initCharacterUI() {
  // Ability score boxes (built here so every box gets a Check and a Save roll)
  $('statGrid').innerHTML = ABILS.map(a => `
    <div class="stat-box">
      <button class="abil-roll" id="rollCheck${cap(a)}" title="Roll a ${ABILITY_NAMES[a]} check" onclick="quickRoll('${a}')"><span class="abil-k">${a.toUpperCase()}</span> <span id="mod${cap(a)}" class="mod-out">+0</span></button>
      <input type="number" id="stat${cap(a)}" class="sheet-fixed" aria-label="${ABILITY_NAMES[a]} score" value="10" min="1" max="30" onchange="refreshSheet()">
      <div class="save-row">
        <input type="checkbox" id="save${a.toUpperCase()}" class="edit-only" title="Proficient in ${ABILITY_NAMES[a]} saves" aria-label="Proficient in ${ABILITY_NAMES[a]} saves" onchange="refreshSheet()">
        <button class="mini-btn" id="rollSave${cap(a)}" title="Roll a ${ABILITY_NAMES[a]} saving throw" onclick="quickRoll('${a}', true)"><span id="saveDot${cap(a)}" class="prof-dot read-only" aria-hidden="true"></span>Save <span id="saveBonus${cap(a)}">+0</span></button>
      </div>
    </div>`).join('');

  Object.keys(CLASSES).forEach(c => $('charClass').add(new Option(c, c)));
  Object.keys(BACKGROUNDS).forEach(b => $('charBackground').add(new Option(b, b)));
  Object.keys(SPECIES).forEach(r => $('charRace').add(new Option(r, r)));
}

function fillSubclasses() {
  const cls = CLASSES[$('charClass').value];
  const sel = $('charSubclass');
  const keep = sel.value;
  sel.innerHTML = '<option value="">-- Subclass --</option>';
  (cls?.subclasses || []).forEach(s => sel.add(new Option(s, s)));
  // Keep the chosen subclass unless it belongs to another class (a Ranger is never a Berserker).
  // One that no class lists (typed in an older save, or from a pack that isn't loaded) is kept.
  if (keep && !subclassOfOtherClass(keep, $('charClass').value)) { ensureOption(sel, keep); sel.value = keep; }
}

function subclassOfOtherClass(sub, clsName) {
  if ((CLASSES[clsName]?.subclasses || []).includes(sub)) return false;
  const known = window.SRDEngine && SRDEngine.features && SRDEngine.features.SUBCLASSES && SRDEngine.features.SUBCLASSES[sub];
  if (known && known.cls) return known.cls !== clsName;
  return Object.keys(CLASSES).some(c => c !== clsName && (CLASSES[c].subclasses || []).includes(sub));
}

// The header's read-only "Level 2 · Prof +2" (UI-01): set level by hand is under More.
function drawHeaderLevel() {
  $('charProfOut').textContent = `+${profBonus()}`;
  if ($('charLevelOut')) $('charLevelOut').textContent = charLevel();
  CharSheet.band();
}

// The Character tab's identity band and its sub-tabs: Sheet, Spells, Inventory, Story and notes (UI-06).
const CharSheet = {
  sub: 'sheet',
  tab(sub) {
    if (!$('charPanel-' + sub)) sub = 'sheet';
    this.sub = sub;
    document.querySelectorAll('#charTabs [role=tab]').forEach(t => {
      const on = t.dataset.sub === sub;
      t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; t.classList.toggle('active', on);
      const panel = $(t.getAttribute('aria-controls')); if (panel) panel.hidden = !on;
    });
    try { localStorage.setItem('soloDndCharSub', sub); } catch (e) {}
  },
  // Read and edit modes (Character-Tab-Redesign Phase 3): one class on the tab, CSS hides the build-only controls;
  // fields that stay on screen as text (.sheet-fixed) are read-only and out of the Tab order. Not saved: the tab opens in read mode,
  // except for a character with no class yet, so a first-time player sees the menus.
  editing: false,
  edit(on = !this.editing) {
    this.editing = !!on;
    const tab = $('tab-character'), btn = $('editSheetBtn');
    tab.classList.toggle('editing', this.editing);
    if (btn) { btn.setAttribute('aria-pressed', this.editing); btn.textContent = this.editing ? 'Done editing' : 'Edit sheet'; }
    tab.querySelectorAll('.sheet-fixed').forEach(el => { el.readOnly = !this.editing; if (this.editing) el.removeAttribute('tabindex'); else el.tabIndex = -1; });
  },
  band() {
    if (!this._applied) { this._applied = true; this.edit(false); }   // the first draw: read-only fields out of the Tab order
    if (!$('charClass').value) { if (!this._newEdit) { this._newEdit = true; this.edit(true); } } else this._newEdit = false;
    const lvl = charLevel(), cls = $('charClass').value, sub = $('charSubclass').value, sp = $('charRace').value, bg = $('charBackground').value;
    const line = $('classLine'), multi = line && line.style.display !== 'none' && line.textContent.trim();
    const who = [sp, multi ? '' : cls].filter(Boolean).join(' ') + (!multi && sub ? ` (${sub})` : '');
    $('charSubtitle').textContent = `Level ${lvl}${who ? ' ' + who : ''}${bg ? ' · ' + bg : ''}` + (!cls ? ' · no class yet' : '');
    const name = ($('charName').value || '').trim();
    $('charPortrait').textContent = name ? name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase() : '?';
    $('charLevelShow').textContent = charLevel();
    $('charProfShow').textContent = `+${profBonus()}`;
    $('levelUpBtn').disabled = charLevel() >= 20;
  },
  levelUp() {
    const cur = charLevel(); if (cur >= 20) return;
    const who = esc(($('charName').value || '').trim() || 'this character');
    openModal('Level up', `<p style="margin-bottom:10px">Raise ${who} to level ${cur + 1}? New features ask their questions next. The usual way is a Milestone on the Adventure page.</p>
      <div class="inline-group"><button class="primary" onclick="closeModal(); if (charLevel() === ${cur}) { $('charLevelNum').value = ${cur + 1}; handleLevelChange(); }">Level up to ${cur + 1}</button><button onclick="closeModal()">Not now</button></div>`);
  },
};
// --- RECALCULATION ---
// Call after anything that changes numbers on the sheet.
function refreshSheet() {
  applyAutoHP();
  renderAutoHPHint();
  const pb = profBonus();
  drawHeaderLevel();
  ABILS.forEach(a => {
    $(`mod${cap(a)}`).textContent = fmtMod(abilMod(a));
    $(`saveBonus${cap(a)}`).textContent = fmtMod(saveBonus(a));
    const sp = $(`save${a.toUpperCase()}`).checked, n = ABILITY_NAMES[a];
    $(`saveDot${cap(a)}`).textContent = sp ? '●' : '○';
    $(`rollCheck${cap(a)}`).setAttribute('aria-label', `Roll ${a.toUpperCase()} ${fmtMod(abilMod(a))}, ${n} check, score ${abilScore(a)}`);
    $(`rollSave${cap(a)}`).setAttribute('aria-label', `Roll ${n} Save ${fmtMod(saveBonus(a))}${sp ? ', proficient' : ''}`);
  });
  $('charInit').textContent = fmtMod(initiativeBonus());
  S.trackers.forEach(t => { if (t.usesSpec !== undefined) t.max = window.MC ? MC.scaleFor(t, t.usesSpec) : scaleValue(t.usesSpec); if (t.used > t.max) t.used = t.max; });   // a multiclass tracker scales with its class's level
  if (window.Equip && Equip.acFollowDex) Equip.acFollowDex();   // armor worn: the AC box follows a Dexterity change (js/equipment.js)
  if (window.FX) FX.renderHints();
  requestSheetPanels(); updateSpellStats(); renderHitDice(); renderPlay();
  if (window.MC) MC.render();   // "Rogue 3 / Fighter 2" and each class's spell DC (js/multiclass.js)
  saveData();
}

// The skills list and the feature cards live on the Character tab. They are redrawn once per
// click while that tab is showing, and otherwise when you open it (see showTab in play.js).
let sheetPanelsQueued = false, sheetPanelsStale = true;
function requestSheetPanels() {
  sheetPanelsStale = true;
  if (!$('tab-character')?.classList.contains('active') || sheetPanelsQueued) return;
  sheetPanelsQueued = true;
  queueMicrotask(() => { sheetPanelsQueued = false; drawSheetPanelsIfStale(); });
}
function drawSheetPanelsIfStale() {
  if (!sheetPanelsStale) return;
  sheetPanelsStale = false;
  renderSkills(); renderTrackers();
}

const spoken = n => `${n < 0 ? 'minus' : 'plus'} ${Math.abs(n)}`;   // a bonus as a screen reader should say it

function hasJack() { return getActiveBuffs().some(b => b.type === 'jack'); }

function saveBonus(a) { return FX.saveBonus(a); }         // proficiency, Aura of Protection, feats...

function initiativeBonus() { return FX.initBonus(); }    // Alert, Feral Instinct... from engine/features.js

function getActiveBuffs() {
  let buffs = [...S.passiveBuffs];
  S.trackers.forEach(t => { if (t.isToggledOn && t.toggleEffects) buffs = buffs.concat(t.toggleEffects); });
  return buffs;
}

function skillTotal(key) {
  const stat = SKILLS[key];
  const pb = profBonus();
  let total = abilMod(stat);
  const labels = [];
  if (S.expertise[key] && S.skills[key]) total += pb * 2;
  else if (S.skills[key]) total += pb;
  else if (hasJack()) { total += Math.floor(pb / 2); labels.push('JoAT'); }
  getActiveBuffs().forEach(b => {
    if (b.type === 'passiveBuff' && b.target === `skill_${key}`) { total += Math.max(1, abilMod(b.mod)); labels.push(`+${b.mod.toUpperCase()}`); }
  });
  if (window.FX) total += FX.skillExtra(key, labels);
  return { total, labels: labels.length ? ` (${labels.join(', ')})` : '' };
}

function renderSkills() {
  $('skills').innerHTML = Object.keys(SKILLS).map(key => {
    const st = skillTotal(key), n = NAMES[key], tot = st.total, prof = !!S.skills[key], exp = prof && !!S.expertise[key];
    return `<div class="skill-item">
      <input type="checkbox" class="edit-only" title="Proficient" aria-label="Proficient in ${n}" ${S.skills[key] ? 'checked' : ''} onchange="setSkillProf('${key}', this.checked)">
      <input type="checkbox" class="exp-box edit-only" title="Expertise (double proficiency)" aria-label="Expertise in ${n}" ${S.expertise[key] ? 'checked' : ''} onchange="setSkillExpertise('${key}', this.checked)">
      <button type="button" class="skill-name" aria-label="Roll ${n}, ${spoken(tot)}${exp ? ', expertise' : prof ? ', proficient' : ''}" onclick="quickRoll('${SKILLS[key]}', false, '${key}')"><span class="prof-dot read-only" aria-hidden="true">${exp ? '◎' : prof ? '●' : ''}</span>${n} <span class="muted">(${SKILLS[key].toUpperCase()})</span></button>
      <strong aria-hidden="true">${fmtMod(tot)}</strong><span class="muted">${st.labels}</span>
    </div>`;
  }).join('');
  $('passivePerception').textContent = 10 + skillTotal('perception').total;
  $('passiveInsight').textContent = 10 + skillTotal('insight').total;
  $('passiveInvestigation').textContent = 10 + skillTotal('investigation').total;
}

function setSkillProf(key, on) { S.skills[key] = on; if (!on) S.expertise[key] = false; refreshSheet(); }
function setSkillExpertise(key, on) { S.expertise[key] = on; if (on) S.skills[key] = true; refreshSheet(); }

// --- ROLLS ---
// Names of the features currently giving advantage on a roll type, e.g. 'save_dex', 'attack_str', 'initiative'.
function advSources(key) {
  const out = [];
  S.passiveBuffs.forEach(b => { if (b.type === 'adv' && b.target === key) out.push(b.source || 'feature'); });
  S.trackers.forEach(t => { if (t.isToggledOn) (t.toggleEffects || []).forEach(e => { if (e.type === 'adv' && e.target === key) out.push(t.name); }); });
  if (window.FX) FX.advExtra(key).forEach(s => out.push(s));
  return [...new Set(out)];
}

function quickRoll(ability, isSave = false, skillKey = null, dc = null) {   // dc: when known, a failed roll is offered Heroic Inspiration, Lucky...
  const reasons = advSources(`${isSave ? 'save' : 'check'}_${ability}`);
  const spName = $('charRace').value, sp = SPECIES[spName];
  if (isSave && sp?.saveAdv?.includes(ability)) reasons.push(`${spName} trait`);
  if (skillKey && window.FX) FX.advExtra(`skill_${skillKey}`).forEach(s => { if (!reasons.includes(s)) reasons.push(s); });
  // the Help action (js/battle.js): Advantage on the next check with the skill the helper picked, used up by it
  const help = !isSave && skillKey ? (S.effects || []).find(x => x && x.help && x.helpSkill === skillKey) : null;
  if (help) { reasons.push(help.name); S.effects = S.effects.filter(x => x !== help); }

  let bonus, label;
  if (skillKey) { bonus = skillTotal(skillKey).total; label = `${NAMES[skillKey]} Check`; }
  else if (isSave) { bonus = saveBonus(ability); label = `${ABILITY_NAMES[ability]} Save`; }
  else { bonus = abilMod(ability) + (hasJack() ? Math.floor(profBonus() / 2) : 0); label = `${ABILITY_NAMES[ability]} Check`; }

  const disWhy = skillKey && window.FX ? FX.disFor(`skill_${skillKey}`) : [];   // e.g. Stealth in heavy armor
  const r = d20Test(isSave ? 'save' : 'check', ability, { adv: reasons.length > 0, reasons, dis: disWhy.length ? disWhy.join(', ') : false });
  const ex = r.extra && r.extra.total ? r.extra : null;            // Bless, Guidance... (spell effects)
  let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
  // Features that change a rolled d20 (Halfling Luck, Reliable Talent, Indomitable Might...)
  const fx = window.FX && !r.autoFail ? FX.adjustD20(isSave ? 'save' : 'check', r, total, { ability, proficient: skillKey ? !!S.skills[skillKey] : isSave ? $(`save${ability.toUpperCase()}`).checked : false, dc, skill: skillKey }) : null;
  if (fx) { total = fx.total; r.notes.push(fx.note); r.nat20 = fx.roll === 20; r.nat1 = fx.roll === 1; }
  let line = r.autoFail ? `🎲 **${label}**: **automatic FAIL**` : `🎲 **${label}**: d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**`;
  if (r.nat20 && !r.autoFail) line += '  ✨ natural 20';
  if (r.nat1 && !r.autoFail) line += '  💀 natural 1';
  logMsg(line + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
  return r.autoFail ? -99 : total;   // an automatic failure (Paralyzed, Stunned... on a STR/DEX save) can't meet any DC, as in js/chase.js pcCheck
}

function rollPlayerInitiative(silent = false, dis = false) {
  const reasons = advSources('initiative');
  const r = d20Test('initiative', 'dex', { adv: reasons.length > 0, reasons, dis });
  const bonus = initiativeBonus();
  const total = r.roll + bonus - r.penalty;
  if (!silent) logMsg(`⏱️ **Initiative**: d20${r.raw} ${fmtMod(bonus)}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**` + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
  return { total, r, bonus };
}
function rollInitiative() { rollPlayerInitiative(); }

// --- SPECIES / BACKGROUND / CLASS CHANGES ---
function handleRaceChange() {
  const name = $('charRace').value; const sp = SPECIES[name];
  if (sp) {
    $('charSpeed').value = sp.speed;
    $('charSenses').value = sp.senses;
    logMsg(`🧬 **Species: ${name}** (${sp.size}, speed ${sp.speed}${sp.senses ? ', ' + sp.senses : ''})\n${sp.traits}`);
  }
  refreshSheet();
  autoSync();
}

function handleBackgroundChange() {
  const name = $('charBackground').value; const bg = BACKGROUNDS[name];
  if (bg) logMsg(`📜 **Background: ${name}**\nSkills: ${bg.skills.map(s => NAMES[s]).join(', ')}. Origin feat: ${bg.feat}. Tool: ${bg.tool}.\nAbility scores: +2/+1 or +1/+1/+1 among ${bg.abilities.map(a => a.toUpperCase()).join(', ')} (apply these yourself).`);
  refreshSheet();
  autoSync();
}

function handleClassChange() {
  fillSubclasses();
  const name = $('charClass').value; const cls = CLASSES[name];
  if (cls) logMsg(`🛡️ **Class: ${name}** (Hit Die d${cls.hitDie}, saves ${cls.saves.map(s => s.toUpperCase()).join(' & ')})`);
  refreshSheet();
  autoSync();
}

// Species, class and background changes sync features by themselves, once the choice settles (arrowing through the
// list syncs only the last one). A sync already asking its questions, or a level change, goes first.
let autoSyncTimer = null, autoSyncBusy = false;
function autoSync() {
  clearTimeout(autoSyncTimer);
  const who = typeof P !== 'undefined' ? P.activeId : null;   // another party member put on the sheet meanwhile: not theirs to sync
  autoSyncTimer = setTimeout(async () => {
    if ((typeof P !== 'undefined' ? P.activeId : null) !== who) return;
    if (autoSyncBusy || levelBusy) { autoSync(); return; }
    autoSyncBusy = true;
    try { await syncFeatures(); saveData(); } finally { autoSyncBusy = false; }
  }, 400);
}

// Trackers (and the skills they gave) of a class, species or background the sheet no longer has: switching class takes the
// old class's features off. Returns the removed trackers.
function dropStaleSources(className, spName, bgName) {
  const keepCls = window.MC && MC.multi() ? MC.classes().map(c => c.className) : [className];
  const gone = S.trackers.filter(t => t.source && ((className && CLASSES[t.source] && !keepCls.includes(t.source)) ||
    (spName && SPECIES[t.source] && t.source !== spName) || (bgName && BACKGROUNDS[t.source] && t.source !== bgName)));
  if (!gone.length) return gone;
  S.trackers = S.trackers.filter(t => !gone.includes(t));
  const KEY = Object.fromEntries(Object.entries(NAMES).map(([k, v]) => [v, k]));
  const grants = ts => ts.flatMap(t => (((t.desc || '').match(/^Proficient in (.+)\.$/) || [])[1] || '').split(', ').map(n => KEY[n]).filter(Boolean));
  const lost = new Set([...grants(gone), ...gone.flatMap(t => (BACKGROUNDS[t.source] || {}).skills || [])]);
  const kept = new Set([...((BACKGROUNDS[bgName] || {}).skills || []), ...grants(S.trackers), ...Object.values(S.choices || {}).flat().filter(v => typeof v === 'string' && NAMES[v])]);
  lost.forEach(k => { if (!kept.has(k)) { S.skills[k] = false; if (S.expertise) S.expertise[k] = false; } });
  return gone;
}

// --- LEVELING ---
// Level changes are handled like a video game level-up: HP goes up (fixed average per level),
// new features and spell slots are added, and you're asked for subclass and Ability Score
// Improvement choices at the right levels. Lowering the level undoes those.
let levelBusy = false;
// More → Set level by hand… (UI-01, NP-09): the Level box left the header. Same level-up as before, behind a dialog.
function setLevelByHand() {
  const cur = charLevel();
  openModal('Set level by hand', `<p class="muted" style="margin-bottom:10px">The usual way to level up is a Milestone on the Adventure page. This sets the level of the character on screen straight away; new features ask their questions as usual.</p>
    <label class="inline-group"><span style="flex:0 0 auto">Level</span><input type="number" id="levelHandIn" min="1" max="20" value="${cur}" aria-label="New level" onkeydown="if(event.key==='Enter')document.getElementById('levelHandGo').click()"></label>
    <div class="inline-group"><button id="levelHandGo" class="primary" onclick="const v=clampLevel(document.getElementById('levelHandIn').value); closeModal(); if (v !== charLevel()) { $('charLevelNum').value = v; handleLevelChange(); }">Set level</button><button onclick="closeModal()">Keep level ${cur}</button></div>`);
}
async function handleLevelChange() {
  const newL = charLevel();
  $('charLevelNum').value = newL;
  const oldL = S.appliedLevel || newL;
  if (levelBusy || newL === oldL || !CLASSES[$('charClass').value]) { S.appliedLevel = newL; refreshSheet(); return; }
  levelBusy = true;
  const release = window.Undo && Undo.hold ? Undo.hold() : null;   // the level change and its windows are one Undo step
  // Max HP typed by hand (auto off) still moves with the level: by what the rules give for the levels gained or lost (Andrew)
  const rulesAt = L => { const box = $('charLevelNum'), keep = box.value; box.value = L; try { return computedMaxHP(); } finally { box.value = keep; } };
  const hpBefore = S.autoHP === false ? rulesAt(oldL) : null;
  try {
    if (newL > oldL) {
      if (!levelLogged(`${oldL}>${newL}`, true)) logMsg(`🎉 **Level up! ${oldL} → ${newL}**`);
      // Multiclassing: which class gets the new level(s), asked when another class is open to you (js/multiclass.js)
      if (window.MC) { await MC.pickClassFor(oldL, newL); if (MC.multi()) logMsg(`🧭 Class levels: **${MC.line()}**.`); }
    } else {
      // Undo Ability Score Improvements from the levels being removed
      const undone = [];
      Object.keys(S.asi).filter(k => parseInt(k) > newL).forEach(k => {   // "20" (a chosen ASI) and "20:Primal Champion" (a feature's)
        undone.push(`level ${parseInt(k)}${S.asi[k].feature ? ` (${S.asi[k].feature})` : ''}`); undoASI(k);
      });
      // the levels come off the class(es) that gained them last (multiclassing)
      const lost = window.MC ? MC.lowered(oldL, newL) : [];
      logMsg(`⬇️ **Level lowered ${oldL} → ${newL}.**${undone.length ? ` Undid ability score increases from ${undone.join(', ')}.` : ''}${lost.length ? ` No more levels in ${lost.join(', ')}.` : ''}${window.MC && MC.multi() ? ` Class levels: ${MC.line()}.` : ''}`);
    }
    S.appliedLevel = newL;
    await syncFeatures();
    const hpAfter = hpBefore === null || S.autoHP !== false ? null : computedMaxHP();
    if (hpAfter !== null && hpAfter !== hpBefore) {
      const max = parseInt($('charMaxHP').value) || 0, cur = parseInt($('charHP').value) || 0, next = Math.max(1, max + hpAfter - hpBefore);
      $('charMaxHP').value = next; $('charHP').value = Math.max(0, Math.min(next, cur + (next - max)));   // gaining max HP heals by the same amount
      logMsg(`❤️ Max HP ${max} → **${next}** (${hpAfter > hpBefore ? '+' : ''}${next - max} for the level${Math.abs(newL - oldL) === 1 ? '' : 's'}; the Max HP box is set by hand).`);
      refreshSheet();
    }
  } finally { levelBusy = false; levelLogged(null); if (release) release(); drawHeaderLevel(); }
}
// A level-up's opening lines are written once: a reload while its windows are still open runs it again (the level it was
// applied for is saved at the end) without writing them twice (ADVENTURE3-3). P.levelLogged = { memberId: 'old>new' }, saved
// with the party. levelLogged(key, mark): was it written already? (mark: note it now); levelLogged(null): the level-up is over.
function levelLogged(key, mark) {
  if (typeof P === 'undefined' || !P.activeId) return false;
  const o = P.levelLogged = P.levelLogged && typeof P.levelLogged === 'object' ? P.levelLogged : {};
  if (key === null) { delete o[P.activeId]; if (!Object.keys(o).length) delete P.levelLogged; return false; }
  const was = o[P.activeId] === key; if (mark) o[P.activeId] = key; return was;
}

// Takes a recorded ability increase back off the scores.
function undoASI(k) {
  Object.entries(S.asi[k].bonus || {}).forEach(([a, v]) => { $(`stat${cap(a)}`).value = abilScore(a) - v; });
  delete S.asi[k];
}
// A feature's increase (Primal Champion) goes when the class that gave it does.
function undoLostFeatureASIs() {
  const keys = Object.keys(S.asi).filter(k => S.asi[k].feature); if (!keys.length || !window.FX) return;
  FX.invalidate(); const have = FX.profile().list.map(e => `${e.def.level}:${e.def.name}`);
  keys.filter(k => !have.includes(k)).forEach(k => {
    const { feature, bonus } = S.asi[k]; undoASI(k);
    logMsg(`↩️ **${feature}** no longer applies: ${Object.entries(bonus || {}).map(([a, v]) => `${a.toUpperCase()} -${v}`).join(', ')}.`);
  });
}

// A chosen increase or feat at a level the class no longer grants one (a Fighter's 6 and 14, a Rogue's 10) goes when the class changes.
function undoLostClassASIs() {
  const ok = window.MC && MC.multi() ? MC.asiPlan().map(a => a.at) : asiLevels();
  Object.keys(S.asi).filter(k => ['6', '10', '14'].includes(k) && !ok.includes(parseInt(k))).forEach(k => {
    const { bonus, feat } = S.asi[k]; undoASI(k);
    if (feat && Array.isArray(S.feats)) S.feats = S.feats.filter(f => !(f.source === 'asi' && f.level === parseInt(k)));
    if (window.FX) FX.invalidate();
    logMsg(`↩️ Level ${k} no longer gives an Ability Score Improvement: ${[typeof feat === 'string' ? feat : '', ...Object.entries(bonus || {}).filter(([, v]) => v).map(([a, v]) => `${a.toUpperCase()} -${v}`)].filter(Boolean).join(', ') || 'undone'}.`);
  });
}

function asiLevels() {
  const c = $('charClass').value;
  if (typeof CLASSES !== 'undefined' && CLASSES[c] && Array.isArray(CLASSES[c].asi)) return CLASSES[c].asi.slice().sort((a, b) => a - b);   // a class's own levels (Tasha's sidekicks)
  const extra = c === 'Fighter' ? [6, 14] : c === 'Rogue' ? [10] : [];
  return [4, 8, 12, 16, 19, ...extra].sort((a, b) => a - b);
}

function promptSubclass() {
  const cls = CLASSES[$('charClass').value];
  if (!cls || $('charSubclass').value || !(cls.subclasses || []).length) return Promise.resolve();   // a class with no subclass (Tasha's sidekicks): nothing to ask
  return promptFeatureChoice({ name: 'Subclass', level: 3, choices: cls.subclasses.map(n => { const sc = window.SRDEngine && SRDEngine.features && SRDEngine.features.SUBCLASSES[n], from = sc && sc.pack ? `From ${sc.pack}.` : 'SRD subclass.', blurb = subclassBlurb(n); return { name: n, text: `${blurb ? blurb + ' ' : ''}${from} ${window.FX ? 'Its features are added and applied automatically.' : 'Its features are not automated yet: add them as custom features.'}` }; }) })
    .then(i => { if (i >= 0) { $('charSubclass').value = cls.subclasses[i]; logMsg(`🏅 **Subclass: ${cls.subclasses[i]}**`); if (window.Builder && Builder.subclassChosen) Builder.subclassChosen(); } });   // its always-prepared spells (js/builder.js)
}

// 2024 rules: Ability Score Improvement feat (+2 to one or +1 to two, max 20) or another feat.
// Level 19 is the Epic Boon: +1 to one ability (max 30) plus a boon feat.
function promptASI(level, epicIn) { return FX.promptASI(level, epicIn); }   // feat picker with every SRD feat and Epic Boon (js/features-ui.js)

// Max HP (2024 fixed value): max Hit Die at level 1, then the average (half die + 1) per level,
// plus CON mod per level and any species bonus. Recalculated when level or CON changes.
function computedMaxHP() {
  const cls = CLASSES[$('charClass').value]; if (!cls) return null;
  const L = charLevel(), con = scoreMod(abilScore('con'));     // the character's own, also in a Beast form (Wild Shape keeps Hit Points)
  const sp = SPECIES[$('charRace').value];
  // multiclass: the first class's die at level 1, then each level's own class average (js/multiclass.js)
  const base = window.MC && MC.multi() ? MC.hitPointsBase() : null;
  // Tasha's sidekick (js/sidekick.js): the stat block's Hit Points at level 1, then its Hit Die's average + CON per level
  const sk = S.fx && S.fx.sidekick;
  if (sk && cls.sidekick && sk.hp0 > 0) { const hd = hitDieSize(); return Math.max(1, sk.hp0 + (L - 1) * (Math.floor(hd / 2) + 1 + con) + (window.FX ? FX.hpBonus() : 0)); }
  return Math.max(1, (base !== null ? base : cls.hitDie + (L - 1) * (Math.floor(cls.hitDie / 2) + 1)) + L * con + (sp?.hpPerLevel || 0) * L + (window.FX ? FX.hpBonus() : 0));
}
function applyAutoHP(silent = false) {
  if (S.autoHP === false) return;
  const want = computedMaxHP(); if (want === null) return;
  const max = parseInt($('charMaxHP').value) || 0;
  if (want === max) return;
  const cur = parseInt($('charHP').value) || 0;
  $('charMaxHP').value = want;
  $('charHP').value = Math.max(0, Math.min(want, cur + (want - max)));   // gaining max HP heals by the same amount
  if (!silent && !(window.Builder && Builder.quietHP)) logMsg(`❤️ Max HP ${max} → **${want}**.`);   // the character creator fills the sheet step by step: its last line gives the HP
}
function maxHPEdited() {
  const typed = parseInt($('charMaxHP').value) || 0, want = computedMaxHP();
  if (want !== null && typed === want) { S.autoHP = true; $('autoHP').checked = true; refreshSheet(); return; }
  S.autoHP = false; $('autoHP').checked = false;
  if ((parseInt($('charHP').value) || 0) > typed) $('charHP').value = typed;
  logMsg(`✏️ Max HP set by hand to ${typed}. Automatic Max HP is off${want !== null ? ` (the rules give **${want}** at this level)` : ''}. Tick "auto" to turn it back on.`);
  refreshSheet();
}
function toggleAutoHP(on) { S.autoHP = on; if (on) applyAutoHP(); refreshSheet(); }
// Next to Max HP: the rules value when Max HP is set by hand, so a stale number is easy to spot.
function renderAutoHPHint() {
  const el = $('autoHPHint'); if (!el) return;
  const want = computedMaxHP(), have = parseInt($('charMaxHP').value) || 0;
  const show = S.autoHP === false && want !== null && want !== have;
  el.innerHTML = show ? `<button class="link-btn" title="Use the rules value (fixed average per level)" onclick="$('autoHP').checked=true;toggleAutoHP(true)">rules: ${want}</button>` : '';
  $('charMaxHP').classList.toggle('hp-low', show && have < want);
}

// --- FEATURE SYNC ---
function promptFeatureChoice(feature) {
  return new Promise(resolve => {
    const html = `<p style="margin-bottom:15px;">Choose an option for <strong>${esc(feature.name)}</strong>:</p>` +
      feature.choices.map((c, i) => `<button class="modal-choice-btn" data-index="${i}"><strong>${esc(c.name)}</strong><span>${esc(c.text)}</span></button>`).join('') +
      `<button class="modal-skip" data-index="-1">Skip for now</button>`;
    openModal(`Level ${feature.level} Feature`, html, () => resolve(-1));
    document.querySelectorAll('#modalContent button').forEach(btn => {
      btn.onclick = () => { closeModal(); resolve(parseInt(btn.dataset.index)); };
    });
  });
}

// The 2024 rules have no "swap a duplicate" rule: you simply pick from the list the skills you lack.
// If the list has fewer skills left than you may pick (you already have them from elsewhere), the rest
// of the picks open up to any other skill, so a pick is never wasted.
function skillOptionsFor(count, options, have = S.skills) {
  const free = options.filter(o => !have[o]);
  if (free.length >= count) return { options, widened: false };
  return { options: [...options, ...Object.keys(SKILLS).filter(k => !options.includes(k))], widened: true };
}
function promptSkillChoices(count, options, title) {
  return new Promise(resolve => {
    const wide = skillOptionsFor(count, options); options = wide.options;
    const html = `<p style="margin-bottom:15px;">Choose <strong>${count}</strong> skill${count > 1 ? 's' : ''}:</p>
      ${wide.widened ? '<p class="muted" style="margin-bottom:10px;">You already have most of the skills on this list, so any other skill can be picked instead.</p>' : ''}
      <div class="modal-skill-grid">${options.map(o => `<label><input type="checkbox" class="skill-modal-cb" value="${o}" ${S.skills[o] ? 'disabled' : ''}> ${NAMES[o]}${S.skills[o] ? ' <span class="muted">(have)</span>' : ''}</label>`).join('')}</div>
      <button id="btnConfirmSkills" disabled style="width:100%; padding:12px;">Confirm</button>
      <button class="modal-skip" id="btnSkipSkills">Skip for now</button>`;
    openModal(title, html, () => resolve(null));
    const cbs = [...document.querySelectorAll('.skill-modal-cb')].filter(c => !c.disabled);
    const btn = $('btnConfirmSkills');
    cbs.forEach(cb => cb.addEventListener('change', () => {
      const n = cbs.filter(c => c.checked).length;
      cbs.forEach(c => { if (!c.checked) c.disabled = n >= count; });
      btn.disabled = n < Math.min(count, cbs.length);
      btn.classList.toggle('primary', !btn.disabled);
    }));
    btn.onclick = () => { closeModal(); resolve(cbs.filter(c => c.checked).map(c => c.value)); };
    $('btnSkipSkills').onclick = () => { closeModal(); resolve(null); };
  });
}

function applyEffects(effects, source = '') {
  (effects || []).forEach(e => {
    if (e.type === 'adv') { if (!S.passiveBuffs.some(p => p.type === 'adv' && p.target === e.target)) S.passiveBuffs.push({ ...e, source }); return; }
    if (e.type === 'addNote') {
      const n = $('charNotes');
      if (!n.value.includes(e.value)) n.value += (n.value ? '\n' : '') + `• ${e.value}`;
    } else if (e.type === 'passiveBuff' || e.type === 'jack') {
      if (!S.passiveBuffs.some(p => p.type === e.type && p.target === e.target && p.mod === e.mod)) S.passiveBuffs.push(e);
    }
  });
}

function findTracker(name) { return S.trackers.find(t => t.name === name || t.name.startsWith(name + ' (')); }

// Adds a tracker for a feature from data.js (or updates its max if it's already there).
function addFeatureTracker(f, source, nameOverride = null, descOverride = null) {
  const name = nameOverride || f.name;
  const existing = findTracker(f.name);
  if (existing) {
    if (f.uses !== undefined) existing.usesSpec = f.uses;
    if (f.toggleEffects) existing.toggleEffects = f.toggleEffects;
    if (f.endsOn) existing.endsOn = f.endsOn;
    if (f.heals) existing.heals = true;
    applyEffects(f.effects, f.name);
    return false;
  }
  addResourceTracker({
    name, usesSpec: f.uses, desc: descOverride || f.text, toggleEffects: f.toggleEffects || null,
    minLevel: f.level || 1, recharge: f.recharge || (f.uses !== undefined ? 'long' : null), pool: !!f.pool, roll: f.roll || null, endsOn: f.endsOn || null, heals: !!f.heals, source
  });
  return true;
}

// force (the ↻ Re-sync button): also puts saves, hit die and spellcasting ability back to the class's, after hand edits.
async function syncFeatures(force = false) {
  clearTimeout(autoSyncTimer);   // a sync started some other way (level change, the creator) covers a pending auto one
  const className = $('charClass').value, bgName = $('charBackground').value, spName = $('charRace').value;
  const level = charLevel();
  const done = [];
  const stale = dropStaleSources(className, spName, bgName);

  // Background: skills + origin feat
  const bg = BACKGROUNDS[bgName];
  if (bg) {
    bg.skills.forEach(s => { S.skills[s] = true; });
    if (addFeatureTracker({ name: `Feat: ${bg.feat}`, text: `Origin feat from the ${bgName} background.` }, bgName)) done.push(`${bg.feat} feat`);
  }

  // Species: skill choice + trackers
  const sp = SPECIES[spName];
  // Asked after the class skills, so a free pick (Human Skillful) isn't spent on one the class gives anyway.
  const speciesSkill = async () => {
    if (!sp || !sp.skillChoice || findTracker(`${spName}: ${sp.skillChoice.label}`)) return;
    const picks = await promptSkillChoices(sp.skillChoice.count, sp.skillChoice.options, `${spName}: ${sp.skillChoice.label}`);
    if (picks?.length) {
      picks.forEach(p => { S.skills[p] = true; });
      addResourceTracker({ name: `${spName}: ${sp.skillChoice.label}`, desc: `Proficient in ${picks.map(p => NAMES[p]).join(', ')}.`, source: spName });
    }
  };
  if (sp) {
    (sp.trackers || []).forEach(t => { if ((t.level || 1) <= level && addFeatureTracker(t, spName)) done.push(t.name); });
  }

  const cls = CLASSES[className];
  if (!cls) {
    await speciesSkill();
    refreshSheet();
    logMsg(`✨ Synced ${[bgName, spName].filter(Boolean).join(' and ') || 'nothing'}${done.length ? ': added ' + done.join(', ') : ''}${stale.length ? `. Removed: ${stale.map(t => t.name).join(', ')}` : ''}. *Pick a class to sync class features.*`);
    return;
  }

  // Starting weapon if there's none (or only the placeholder longsword from a new sheet)
  if (cls.startWeapon && (!S.weapons.length || S.weapons.every(w => w.placeholder))) {
    S.weapons = [{ id: newId(), isProf: true, ...cls.startWeapon }];
    renderWeapons(); done.push(`${cls.startWeapon.name} (starting weapon)`);
  }

  // Class basics: saves, hit die, spellcasting ability. Only when the class is new to the sheet (or on ↻ Re-sync),
  // so a species/background change or a level-up keeps hand edits.
  const oldCls = stale.filter(t => CLASSES[t.source]).map(t => t.source);
  if (force || oldCls.length || !S.trackers.some(t => t.source === className)) {
    ABILS.forEach(a => { $(`save${a.toUpperCase()}`).checked = cls.saves.includes(a); });
    if (!(S.hitDiceTyped && window.MC && MC.multi()) && !cls.sidekick) $('charHitDice').value = `d${cls.hitDie}`;   // a sidekick keeps its stat block's die
    if (cls.caster) $('spellAbility').value = cls.caster.ability;
  }
  if (!cls.caster && window.MC && MC.multi() && !$('spellAbility').value) { const a = MC.firstCasterAbility(); if (a) $('spellAbility').value = a; }   // a Fighter who took Wizard levels
  // switched from a casting class to one that doesn't cast: no slots left
  if (!cls.caster && !(window.MC && MC.multi()) && oldCls.some(c => CLASSES[c].caster)) { S.spellSlots = emptySlots(); S.pactSlots = false; renderSpellSlots(); }

  // Class skills (asked once)
  const skillTrackerName = `${className} Class Skills`;
  if (cls.skillChoices && !findTracker(skillTrackerName)) {
    const picks = await promptSkillChoices(cls.skillChoices.count, cls.skillChoices.options, `${className} Skills`);
    if (picks?.length) {
      picks.forEach(p => { S.skills[p] = true; });
      addResourceTracker({ name: skillTrackerName, desc: `Proficient in ${picks.map(p => NAMES[p]).join(', ')}.`, source: className });
    }
  }
  await speciesSkill();

  undoLostFeatureASIs();   // before the ASI questions: their maximum of 20 counts the scores without the old capstone
  undoLostClassASIs();

  // Subclass at level 3, Ability Score Improvements at their levels (asked once each)
  // Multiclassing (js/multiclass.js): subclasses at each class's level 3, ASIs at each class's ASI levels
  const multi = !!(window.MC && MC.multi());
  if ((multi ? MC.levelOf(className) : level) >= 3) await promptSubclass();
  if (multi) await MC.promptSubclasses();
  if (multi) { for (const a of MC.asiPlan()) if (a.at <= level && !S.asi[a.at]) await promptASI(a.at, a.epic); }
  else for (const L of asiLevels()) if (L <= level && !S.asi[L]) await promptASI(L);
  S.appliedLevel = level;

  // Class features up to the current level (each class up to its own level)
  for (const [cn, cl] of multi ? MC.classes().map(c => [c.className, c.level]) : [[className, level]]) {
    const cd = CLASSES[cn]; if (!cd) continue;
    for (const f of [...cd.features].sort((a, b) => a.level - b.level)) {
      if (f.level > cl) continue;
      if (f.choices) {
        if (f.distinct && window.FX) continue;   // asked by FX.sync, which leaves out what the others in its group picked
        if (findTracker(f.name)) continue;
        const i = await promptFeatureChoice(f);
        if (i >= 0) {
          const c = f.choices[i];
          applyEffects(c.effects, `${f.name} (${c.name})`);
          addResourceTracker({ name: `${f.name} (${c.name})`, desc: c.text, source: cn, minLevel: f.level });
          done.push(`${f.name} (${c.name})`);
        }
      } else {
        if (addFeatureTracker(f, cn)) { applyEffects(f.effects, f.name); done.push(f.name); }
      }
    }
  }

  // Subclass, species and feat features, choices (Fighting Style, Invocations...) from engine/features.js
  if (window.FX) await FX.sync(done, { force });

  // Unarmored Defense left with the old class (Barbarian/Monk switched away): an AC it filled in goes back to 10 + DEX
  // (the new class's own formula if it has Unarmored Defense too). A shield's +2 stays; a hand-typed AC is kept.
  const udGone = stale.find(t => t.name === 'Unarmored Defense');
  if (udGone) {
    const sh = S.shield ? 2 : 0, base = 10 + abilMod('dex') + sh, udOf = c => abilMod(c === 'Monk' ? 'wis' : 'con');
    if ((parseInt($('charAC').value) || 10) === base + udOf(udGone.source)) {
      $('charAC').value = findTracker('Unarmored Defense') ? base + udOf(className) : base;
      done.push(`AC ${$('charAC').value}`);
    }
  }
  // Unarmored Defense: fill in AC if it's still the default 10
  if (findTracker('Unarmored Defense') && (parseInt($('charAC').value) || 10) === 10) {
    const udFrom = multi ? (MC.log().find(c => c === 'Barbarian' || c === 'Monk') || className) : className;   // the class that gave it
    const second = udFrom === 'Monk' ? 'wis' : 'con';
    $('charAC').value = 10 + abilMod('dex') + abilMod(second);
    done.push(`AC ${$('charAC').value} (Unarmored Defense)`);
  }

  // Spell slots
  // a lone Eldritch Knight or Arcane Trickster casts through its subclass (engine/features.js casterOf)
  const third = !cls.caster && !multi && window.SRDEngine && SRDEngine.features && SRDEngine.features.casterOf ? SRDEngine.features.casterOf(className, $('charSubclass').value) : null;
  if (multi || (window.MC && MC.droppedCaster() && !cls.caster)) MC.setSlots();   // the Multiclass Spellcaster table, Pact Magic slots apart (none left after the casting class went)
  else if (cls.caster) setSlotsForClass(cls.caster.type, level, cls.caster.slots);
  else if (third && third.type === 'third') { setSlotsForClass('third', level); if (!$('spellAbility').value) $('spellAbility').value = third.ability; }
  else if (!cls.caster && !multi && !S.pactSlots) {
    // no longer an Eldritch Knight / Arcane Trickster (another subclass): drop the slots it left
    // shortcut: slots typed by hand that match a third-caster row are cleared too, store who set the slots if that ever matters
    const maxes = Object.keys(S.spellSlots).map(i => S.spellSlots[i].max).filter(n => n > 0).join();
    if (maxes && FULL_CASTER_SLOTS.slice(0, 7).some(r => r.join() === maxes)) { S.spellSlots = emptySlots(); renderSpellSlots(); }
  }

  // Remove features from levels you no longer have (after lowering the level)
  const removed = window.MC ? MC.lostTrackers(level, spName, className) : S.trackers.filter(t => t.minLevel > level && [className, spName].includes(t.source)).map(t => t.name);
  if (removed.length) S.trackers = S.trackers.filter(t => !removed.includes(t.name));
  if (window.MC) MC.synced();   // the classes a lowering took away are dealt with

  // Max HP (fixed average per level) unless set by hand
  const before = $('charMaxHP').value;
  applyAutoHP(true);
  const hpNote = S.autoHP === false ? `Max HP is set by hand (${before}; the rules give **${computedMaxHP()}**, tick "auto" to use it).` : `Max HP **${$('charMaxHP').value}**.`;

  refreshSheet();
  logMsg(`✨ **Synced ${multi ? `${MC.line()} (level ${level})` : `${className} level ${level}`}.** ${hpNote}${cls.caster || multi || third ? ' Spell slots updated.' : ''}` +
         (done.length ? `\nAdded: ${done.join(', ')}.` : '') + (removed.length || stale.length ? `\nRemoved: ${[...stale.map(t => t.name), ...removed].join(', ')}.` : ''));
}

// --- TRACKERS ---
function addResourceTracker(opts = {}) {
  const t = {
    id: newId(), name: opts.name || 'Feature', usesSpec: opts.usesSpec, max: 0, used: 0, minLevel: opts.minLevel || 1,
    desc: opts.desc || '', toggleEffects: opts.toggleEffects || null, isToggledOn: false,
    recharge: opts.recharge || null, pool: !!opts.pool, roll: opts.roll || null, endsOn: opts.endsOn || null, heals: !!opts.heals, source: opts.source || ''
  };
  if (opts.max !== undefined) t.max = opts.max; else if (t.usesSpec !== undefined) t.max = window.MC ? MC.scaleFor(t, t.usesSpec) : scaleValue(t.usesSpec);
  S.trackers.push(t);
  return t;
}

function addCustomTracker() {
  const name = $('newTrackerName').value.trim(); if (!name) return;
  const max = parseInt($('newTrackerMax').value) || 0;
  addResourceTracker({ name, max, recharge: max ? $('newTrackerRecharge').value : null, pool: max > 20 });
  $('newTrackerName').value = ''; $('newTrackerMax').value = '';
  renderTrackers(); saveData();
}

const trackerById = id => S.trackers.find(t => t.id === id);
function toggleTrackerBubble(id, idx) { const t = trackerById(id); if (t) { t.used = t.used === idx + 1 ? idx : idx + 1; renderTrackers(); saveData(); } }
function setPoolRemaining(id, val) { const t = trackerById(id); if (t) { t.used = Math.max(0, Math.min(t.max, t.max - (parseInt(val) || 0))); renderTrackers(); saveData(); } }
function toggleTrackerState(id) {
  const t = trackerById(id); if (!t) return;
  if (!t.isToggledOn && t.max > 0) {
    if (t.used >= t.max) { logMsg(`⚠️ No uses of **${t.name}** left.`); return; }
    t.used++;
  }
  t.isToggledOn = !t.isToggledOn;
  logMsg(t.isToggledOn ? `⚡ **${t.name}** is active.` : `💤 **${t.name}** ended.`);
  refreshSheet();
}
function resetTracker(id) { const t = trackerById(id); if (t) { t.used = 0; renderTrackers(); saveData(); } }
function removeTracker(id) { S.trackers = S.trackers.filter(t => t.id !== id); refreshSheet(); }
function rollTracker(id) {
  const t = trackerById(id); if (!t) return;
  const expr = expandRoll(t.roll); const r = rollDice(expr);
  logMsg(`🎲 **${t.name}**: ${r.text} = **${r.total}**`);
}

function rechargeLabel(t) {
  const rc = typeof t.recharge === 'object' && t.recharge ? (window.MC ? MC.scaleFor(t, t.recharge) : scaleValue(t.recharge)) : t.recharge;
  if (t.regain && rc === 'long') return `${t.regain} on a Long Rest (dawn)`;   // a magic item's charges (engine/features.js)
  return { long: 'Long Rest', short: 'Short Rest', shortOne: '1 on Short, all on Long Rest' }[rc] || '';
}

function renderTrackers() {
  $('resourceTrackers').innerHTML = S.trackers.map(t => {
    let uses = '';
    if (t.max > 0 && (t.pool || t.max > 20)) {
      uses = `<div class="inline-group" style="margin:6px 0 0;"><span class="muted">Remaining</span><input type="number" value="${t.max - t.used}" min="0" max="${t.max}" onchange="setPoolRemaining(${t.id}, this.value)"><span class="muted">/ ${t.max}</span></div>`;
    } else if (t.max > 0) {
      uses = `<div class="bubble-wrap" role="group" aria-label="${esc(t.name)}, ${t.max - t.used} of ${t.max} left">` + Array.from({ length: t.max }, (_, i) => `<div class="track-bubble ${i < t.used ? 'used' : ''}" title="Mark used" role="button" tabindex="0" aria-pressed="${i < t.used}" aria-label="${esc(t.name)} use ${i + 1} of ${t.max}, ${i < t.used ? 'used' : 'unused'}" onclick="toggleTrackerBubble(${t.id}, ${i})"></div>`).join('') + `<span class="muted" aria-hidden="true">${t.max - t.used} of ${t.max} left</span></div>`;
    }
    const rc = rechargeLabel(t);
    const rollBtn = t.roll ? `<button class="mini-btn" onclick="rollTracker(${t.id})">🎲 ${esc(expandRoll(t.roll))}</button>` : '';
    const toggleBtn = t.toggleEffects ? `<button class="mini-btn ${t.isToggledOn ? 'toggleActive' : ''}" onclick="toggleTrackerState(${t.id})">⚡ ${t.isToggledOn ? 'Active' : 'Activate'}</button>` : '';
    const resetBtn = t.max > 0 ? `<button class="mini-btn" onclick="resetTracker(${t.id})">Reset</button>` : '';
    return `<div class="tracker-card ${t.isToggledOn ? 'is-active' : ''}">
      <div class="tracker-head"><strong>${esc(t.name)}</strong><div class="tracker-btns">${rollBtn}${toggleBtn}${resetBtn}<button class="mini-btn ghost edit-only" title="Remove" onclick="removeTracker(${t.id})" aria-label="Remove ${esc(t.name)}">✕</button></div></div>
      ${uses}
      ${t.desc ? `<div class="muted" style="margin-top:6px;">${esc(t.desc)}</div>` : ''}
      ${rc ? `<div class="muted recharge">↻ ${rc}</div>` : ''}
    </div>`;
  }).join('') || '<div class="muted">No features yet. Pick a class, species and background: their features are added automatically.</div>';
}

// --- HIT DICE & RESTS ---
function hitDieSize() { const m = String($('charHitDice').value).match(/d(\d+)/i); return m ? parseInt(m[1]) : 8; }
// The whole multiclass pool by die ("3d10 + 2d8"), the first class's die first so hitDieSize() and saves still read that die.
function poolDice() {
  const ps = MC.pools(), f = (CLASSES[$('charClass').value] || {}).hitDie;
  return ps.filter(p => p.die === f).concat(ps.filter(p => p.die !== f)).map(p => `${p.max}d${p.die}`).join(' + ');
}
// Multiclass: a value typed in the box stays until the box is cleared (or the pool itself is typed).
function hitDiceEdited() {
  const v = $('charHitDice').value.trim();
  S.hitDiceTyped = !!(v && window.MC && MC.multi() && v !== poolDice());
  if (S.hitDiceTyped) logMsg(`✏️ Hit Dice set by hand to ${v}. Clear the box to go back to ${poolDice()}.`);
  refreshSheet();
}
// Hit Dice: one a level; a Tasha's sidekick also keeps the extra ones of its stat block (S.fx.sidekick.hd0, js/sidekick.js)
function hitDiceTotal() { const sk = S.fx && S.fx.sidekick; return charLevel() + (sk && sk.hd0 > 1 && CLASSES[$('charClass').value] && CLASSES[$('charClass').value].sidekick ? sk.hd0 - 1 : 0); }
function renderHitDice() {
  if (S.hitDiceUsed > hitDiceTotal()) S.hitDiceUsed = hitDiceTotal();
  if (window.MC && MC.multi()) {   // one pool per die size (multiclass)
    if (!S.hitDiceTyped) $('charHitDice').value = poolDice();
    $('hitDiceLeft').textContent = S.hitDiceTyped ? `${charLevel() - S.hitDiceUsed}/${charLevel()} left` : MC.poolText(); return;
  }
  S.hitDiceTyped = false;
  if (/\+/.test($('charHitDice').value)) $('charHitDice').value = `d${hitDieSize()}`;   // back to one class: its die, as before
  $('hitDiceLeft').textContent = `${hitDiceTotal() - S.hitDiceUsed}/${hitDiceTotal()} left`;
}

function healHP(amount) {
  const max = parseInt($('charMaxHP').value) || 0;
  const cur = parseInt($('charHP').value) || 0;
  const next = Math.min(max, cur + amount);
  $('charHP').value = next;
  hpChanged();
  return next - cur;
}

function takeShortRest() {
  return new Promise(resolveRest => {
  const left = hitDiceTotal() - S.hitDiceUsed;
  // multiclass: a pool per die size, spent separately; a Hit Dice box typed by hand rolls its (first) die instead
  // shortcut: a typed "4d10 + 1d8" rolls only the d10, upgrade to per-term pools if mixed typed dice are wanted
  const pools = window.MC && MC.multi() && !S.hitDiceTyped ? MC.pools() : null;
  openModal(`🏕️ Short Rest: ${$('charName').value || 'Character'}`, `
    <p>Spend Hit Dice to heal. Each one rolls ${pools ? 'its die' : `d${hitDieSize()}`} ${fmtMod(abilMod('con'))} (CON).</p>
    <p class="muted" style="margin:8px 0;">Hit Dice left: <strong id="srLeft">${left}</strong> · HP: <strong id="srHP">${$('charHP').value}/${$('charMaxHP').value}</strong></p>
    <div id="srRolls" class="muted" style="margin-bottom:10px;"></div>
    ${pools ? pools.map(p => `<button class="primary sr-die" data-die="${p.die}" style="width:100%; margin-bottom:8px;">🎲 Spend 1 d${p.die} (<span class="sr-die-left">${p.max - p.used}</span>/${p.max} left)</button>`).join('') : '<button id="srSpend" class="primary" style="width:100%; margin-bottom:8px;">🎲 Spend 1 Hit Die</button>'}
    <div id="srWhy" class="muted" style="margin-bottom:8px;"></div>
    <button id="srDone" style="width:100%;">Finish Short Rest</button>`, () => $('srDone').click());   // closed by Escape or outside: the rest still ends
  // A Hit Die spent at full HP heals nothing and is lost, so the button is off then (and when none are left).
  const srWhy = () => {
    const hp = parseInt($('charHP').value) || 0, max = parseInt($('charMaxHP').value) || 0;
    return hitDiceTotal() - S.hitDiceUsed <= 0 ? 'No Hit Dice left.' : hp >= max ? 'HP is full: a Hit Die would heal nothing, so none is spent.' : '';
  };
  const dieBtns = () => [...document.querySelectorAll('#modalContent .sr-die')];
  const srCheck = () => {
    const why = srWhy(); $('srWhy').textContent = why;
    if (!pools) { $('srSpend').disabled = !!why; return; }
    const now = MC.pools();
    dieBtns().forEach(b => { const p = now.find(x => x.die === +b.dataset.die); const n = p ? p.max - p.used : 0; b.disabled = !!why || n <= 0; b.querySelector('.sr-die-left').textContent = n; });
  };
  srCheck();
  const spendOne = size => {
    if (srWhy()) { srCheck(); return; }
    if (pools) { if (!MC.spendDie(size)) { srCheck(); return; } } else S.hitDiceUsed++;
    const roll = die(size); const gain = Math.max(0, roll + abilMod('con'));
    const healed = healHP(gain);
    $('srRolls').innerHTML += `d${size}(${roll}) ${fmtMod(abilMod('con'))} = +${healed} HP<br>`;
    $('srLeft').textContent = hitDiceTotal() - S.hitDiceUsed;
    $('srHP').textContent = `${$('charHP').value}/${$('charMaxHP').value}`;
    srCheck();
    renderHitDice(); saveData();
  };
  if (pools) dieBtns().forEach(b => { b.onclick = () => spendOne(+b.dataset.die); });
  else $('srSpend').onclick = () => spendOne(hitDieSize());
  $('srDone').onclick = () => {
    const spent = $('srRolls').innerHTML.split('<br>').filter(Boolean).length;
    closeModal();
    const restored = [];
    S.trackers.forEach(t => {
      const rc = typeof t.recharge === 'object' && t.recharge ? (window.MC ? MC.scaleFor(t, t.recharge) : scaleValue(t.recharge)) : t.recharge;
      if (!t.used) return;
      if (rc === 'short') { t.used = 0; restored.push(t.name); }
      else if (rc === 'shortOne') { t.used--; restored.push(`${t.name} (1 use)`); }
    });
    if (S.pactSlots) { for (let i = 1; i <= 9; i++) S.spellSlots[i].used = 0; restored.push('Pact Magic slots'); }
    else { let pr = 0; for (let i = 1; i <= 9; i++) { const s = S.spellSlots[i]; if (s && s.pact && s.used) { const k = Math.min(s.used, s.pact); s.used -= k; pr += k; } } if (pr) restored.push(`${pr} Pact Magic slot${pr > 1 ? 's' : ''}`); }   // multiclass: Pact slots among the others
    S.trackers.forEach(t => { if (t.isToggledOn) t.isToggledOn = false; });
    if (window.FX) FX.rest('short');
    refreshSheet(); renderSpellSlots();
    logMsg(`🏕️ **Short Rest (${$('charName').value || 'Character'}).** Spent ${spent} Hit Di${spent === 1 ? 'e' : 'ce'}. HP ${$('charHP').value}/${$('charMaxHP').value}.` +
           (restored.length ? `\nRecovered: ${restored.join(', ')}.` : ''));
    resolveRest();
  };
  });
}

function takeLongRest() {
  $('charHP').value = $('charMaxHP').value;
  $('charTempHP').value = 0;
  S.hitDiceUsed = 0;                          // 2024: regain all spent Hit Dice
  if (window.MC) MC.restoreDice();
  // a magic item's charges: all back, the item's dice of them (t.regain, "1d6+1 at dawn"), or none (recharge 'never')
  const regained = [];
  S.trackers.forEach(t => {
    t.isToggledOn = false;
    if (t.recharge === 'never') return;
    if (!t.regain || !(t.used > 0)) { t.used = 0; return; }
    const r = rollDice(t.regain), n = Math.min(t.used, Math.max(0, r.total)); t.used -= n;
    regained.push(`${t.name} regains ${n} charge${n === 1 ? '' : 's'} (${r.text}): ${t.max - t.used}/${t.max}`);
  });
  for (let i = 1; i <= 9; i++) S.spellSlots[i].used = 0;
  S.deathSaves = { successes: 0, failures: 0 };
  const hadExh = S.exhaustion > 0;
  if (hadExh) S.exhaustion--;
  if (window.FX) FX.rest('long');
  renderSpellSlots(); renderDeathSaves(); renderConditions(); refreshSheet();
  logMsg(`⛺ **Long Rest (${$('charName').value || 'Character'}).** HP, Hit Dice, spell slots and all features restored.${hadExh ? ` Exhaustion is now ${S.exhaustion}.` : ''}${regained.length ? `\n🔋 ${regained.join('; ')}.` : ''}`);
}
