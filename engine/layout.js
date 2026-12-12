// =====================================================================
// LAYOUT (engine.html): one place to play.
// ---------------------------------------------------------------------
// The app used to have two play screens: the sheet's Play tab and this
// page's Turn column (Start combat, turns, attacks, checks, rests). Play
// now lives on the sheet's Play tab. This page is the Adventure tab of
// the same tab row and shows the campaign and its log.
//
// Fights are played on 🎲 Play, never here:
//   * Fight / Ambush on an encounter (fightOnPlay) put its creatures on the
//     table, hand the fight to Play (localStorage 'soloDndFightRequest',
//     read by js/initiative.js) and open Play, which rolls Initiative.
//   * A fight the story starts by itself (a scene's ambush, a random
//     encounter) shows a "Play this fight" button that does the same.
//   * Nobody takes a turn on this page for a campaign fight
//     (SRDEngine.fightsOnSheet, read by startEncounter in engine/module.js).
// The old fight table (the "Creatures & fight table" tab: Start combat,
// End turn, Next, End and the actor panel) was removed in December 2026, so
// fights have one home. A save made while a quick fight was running on it
// still loads: a line offers to end that fight and clear its creatures
// (endOldFight). Its stat block notes moved to the foe cards on 🎲 Play (⋯).
// Loaded last: wraps render() (engine/table.js) and setLeftTab()
// (engine/adventure.js, engine/setting-ui.js).
// =====================================================================
// The sheet opens on the tab it was last on (localStorage soloDndTab): a tab link here sets that first.
function openSheetTab(name) { try { localStorage.setItem('soloDndTab', name); } catch (e) { /* the sheet opens on its last tab */ } }
if (typeof SRDEngine !== 'undefined') SRDEngine.fightsOnSheet = true;
// The surprise an adventure pack wrote on an encounter ('party' or 'enemy'), if any.
function encounterSurprise(id) {
  try {
    const c = game.view().campaign || {}; const pack = (SRDEngine.MODULES || {})[c.module] || {};
    const all = (pack.scenes || []).concat(c.extraScenes || []).flatMap(s => (s && s.encounters) || []);
    const def = all.find(e => e && e.id === id) || (c.adhoc || {})[id] || null;
    return (def && def.surprise) || null;
  } catch (e) { return null; }
}
// Starts the encounter in the campaign (if it is not under way yet), hands it to the sheet and opens 🎲 Play.
// surprise: 'enemy' (the foes are surprised), 'party', or nothing (the pack's own, if it has one).
function fightOnPlay(id, surprise) {
  let status = null;
  try { status = ((game.view().campaign || {}).encounters || {})[id] || null; } catch (e) { return false; }
  if (status !== 'active') {
    const r = run({ type: 'startEncounter', encounter: id, runAuto: false, ...(surprise ? { surprise } : {}) });
    if (!r || !r.ok) return false;
  }
  const sur = surprise || encounterSurprise(id);
  try { localStorage.setItem('soloDndFightRequest', JSON.stringify({ encounter: id, surprise: sur === 'enemy' ? 'foes' : sur === 'party' ? 'party' : null, at: Date.now() })); }
  catch (e) { logLine({ type: 'error', text: '⚠️ Could not hand the fight to 🎲 Play. Open Play and pick it under 📜, then press Load foes.' }); return false; }
  openSheetTab('play');
  fightOnPlay.go('index.html');
  return true;
}
fightOnPlay.go = url => { window.location.href = url; };   // a test replaces this to stay on the page
// A save from before December 2026 can hold a quick fight from the removed fight table: end it, and remove the creatures
// no campaign encounter brought (the party, allies, neutral creatures and encounter foes stay). Undo brings them back.
function endOldFight() {
  try { if (game.view().combat.active) run({ type: 'endCombat' }); } catch (e) { console.warn(e); }
  game.creatures().filter(c => c.kind !== 'pc' && c.side === 'enemy' && !c.encounter).forEach(c => run({ type: 'remove', id: c.id }));
}
(function () {
  const grid = document.querySelector('.eng-grid'); if (!grid) return;
  function sync() {
    let fighting = false, enc = null;
    try { fighting = !!game.view().combat.active; } catch (e) { /* no game yet */ }
    try { enc = ((game.context() || {}).encounters || []).find(e => e.status === 'active') || null; } catch (e) { /* no campaign */ }
    if (!enc && fighting) { try { const c = game.view().campaign; const id = c && Object.keys(c.encounters || {}).find(k => c.encounters[k] === 'active'); if (id) enc = { id, title: ((c.adhoc || {})[id] || {}).title || id }; } catch (e) { /* no campaign */ } }
    grid.classList.add('no-turn');
    const hint = document.getElementById('fightHint'); if (!hint) return;
    const html = enc ? `<div class="sub-card fight-hint">⚔️ <b>${esc(enc.title || 'A fight')}</b> is under way. <button class="act-btn primary" onclick='fightOnPlay(${esc(JSON.stringify(enc.id))})' title="Opens 🎲 Play with this fight's foes and rolls Initiative">▶ Play this fight on 🎲 Play</button></div>`
      : fighting ? `<div class="sub-card fight-hint">⚔️ A quick fight that is not a campaign encounter is running in this save (the old fight table, or the JSON console). Fights are played on 🎲 Play now. <button class="act-btn" onclick="endOldFight()" title="Ends that fight and takes its creatures (the ones no campaign encounter brought) off this page. ↶ Undo brings them back.">🏁 End it and clear its creatures</button></div>` : '';
    if (hint.innerHTML !== html) hint.innerHTML = html;
    hint.style.display = html && typeof leftTab !== 'undefined' && leftTab !== 'setting' ? '' : 'none';
  }
  // The Campaign / Setting guide tabs (UI-07): ARIA tabs, one tab stop, arrows move between them
  const tabs = () => document.querySelectorAll('[data-left-tab]');
  const marks = () => tabs().forEach(b => { const on = b.dataset.leftTab === (typeof leftTab !== 'undefined' ? leftTab : 'adventure'); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; });
  window.advTabsKeys = ev => {
    const list = [...tabs()], i = list.indexOf(document.activeElement); if (i < 0) return;
    const k = ev.key, j = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % list.length : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + list.length) % list.length : k === 'Home' ? 0 : k === 'End' ? list.length - 1 : -1;
    if (j < 0) return; ev.preventDefault(); setLeftTab(list[j].dataset.leftTab); list[j].focus();
  };
  const wrap = name => { const o = window[name]; if (typeof o !== 'function') return; window[name] = function () { const r = o.apply(this, arguments); try { sync(); } catch (e) { console.warn(e); } return r; }; };
  wrap('render'); wrap('setLeftTab');
  const baseTab = window.setLeftTab; window.setLeftTab = function () { const r = baseTab.apply(this, arguments); marks(); return r; };
  try { sync(); marks(); } catch (e) { console.warn(e); }
})();
