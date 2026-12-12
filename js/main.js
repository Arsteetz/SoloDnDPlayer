// =====================================================================
// MAIN: start-up, autosave wiring, and a small read/write API
// (window.SoloEngine) so a future game engine or LLM driver can read
// and change the character without touching the page.
// =====================================================================

function renderAll() {
  renderWeapons(); renderEnemies(); renderDeathSaves(); renderConditions();
  renderSpellSlots(); renderSpells(); renderInventory();
  refreshSheet();   // also redraws the play screen
  if (window.Journal) Journal.drawDayBadge();   // a loaded party brings its own day
}

function clearLog() {
  if (!confirm('Clear the adventure log? (Export a save first to keep it.)')) return;
  $('log').innerHTML = ''; saveData();
}

// Any typing in a field (or in the log) saves automatically, 300 ms after you stop.
document.addEventListener('input', e => {
  const t = e.target;
  if (['INPUT','SELECT','TEXTAREA'].includes(t.tagName) || t.id === 'log') requestSave(300);
});
// Write anything still waiting when the page is closed, reloaded or hidden.
window.addEventListener('pagehide', () => { if (savePending()) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && savePending()) saveNow(); });
// Close pop-ups with Escape.
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('modalOverlay').style.display === 'flex') dismissModal(); });

document.addEventListener('DOMContentLoaded', () => {
  initCharacterUI();
  populateMonsterList();
  if (!loadParty()) {
    S.weapons.push({ id: newId(), name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee', placeholder: true });
    renderAll();
    logMsg('👋 **Welcome!** Press **Start here** at the top (or **New Character** on the **Character** tab) to build your hero step by step, then begin an adventure. Everything saves automatically in this browser.');
  } else { dropWelcome(); fixPartyAC(); }
  let tab = 'play', sub = 'sheet'; try { tab = localStorage.getItem('soloDndTab') || 'play'; sub = localStorage.getItem('soloDndCharSub') || 'sheet'; } catch (e) {}
  CharSheet.tab(sub);   // the Character tab's last sub-tab (UI-06)
  showTab(tab);
  // The Adventure page's "Make a character first" (NP-03) opens the builder here, once
  try { if (localStorage.getItem('soloDndOpenBuilder')) { localStorage.removeItem('soloDndOpenBuilder'); showTab('character'); if (window.Builder) Builder.open(); } } catch (e) { console.warn(e); }
});

// The welcome line is for an empty sheet: once the character has a class it leaves the log (logs saved before this too)
function dropWelcome() {
  if ($('charClass').value) document.querySelectorAll('#log .log-entry').forEach(e => { if (/^\s*👋 Welcome!/.test(e.textContent)) e.remove(); });
}

// Structured access for automation (e.g. an LLM-driven engine later).
window.SoloEngine = {
  getState: () => gatherCharData(),           // full character as plain JSON
  setState: d => { applyCharData(d); saveData(); },
  rules: { SKILLS, CLASSES, SPECIES, BACKGROUNDS, CONDITIONS },
  log: msg => logMsg(msg),
  roll: expr => rollDice(expr),
  check: (ability, skillKey = null) => quickRoll(ability, false, skillKey),
  save: ability => quickRoll(ability, true),
  combat: { start: () => startCombat(), next: () => nextTurn(), end: () => endCombat(), addEnemy: e => { S.enemies.push({ id: newId(), conditions: {}, initBonus: 0, init: '', ...e, maxHp: e.maxHp ?? e.hp }); renderEnemies(); renderPlay(); saveData(); } },
  setCondition: (name, on, source) => setCondition(name, on, source),
  party: { get: () => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); }, switchTo: id => switchMember(id), add: () => addAlly(), setControl: (id, c) => setControl(id, c) }
};
