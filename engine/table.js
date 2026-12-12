// =====================================================================
// THE CAMPAIGN GAME (engine.html, the 📚 Adventure page): the engine game
// the Adventure and Setting tabs, the log and the JSON action console run on.
// Every button just builds an action and calls run(action), the same API
// an LLM or the play screen would use. The game autosaves in this browser
// under 'soloDndEngineGame'. Fights are played on 🎲 Play (engine/layout.js):
// the old fight table (Creatures & fight table tab) was removed in December 2026.
// =====================================================================
const GAME_KEY = 'soloDndEngineGame';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let game;

// Every game object this page makes (start-up, New, Undo, Import) autosaves and tells the character sheet
// what changed (engine/bridge.js publish). Without the second, a game loaded with Import stopped reaching the sheet.
function hook(g) {
  g.on(() => save());
  if (window.SoloBridge) g.on(() => { if (game === g && g.view().campaign) SoloBridge.publish(g); });
  return g;
}
// After the game object was replaced: the sheet hears about the game that is on screen now.
// A game without a campaign (New scene, an Import or Undo without one) takes the old campaign's published state away,
// so the sheet does not stay linked to a campaign this page no longer has (engine/bridge.js unpublish).
function republish() { try { if (!window.SoloBridge) return; if (game.view().campaign) { SoloBridge.publish(game); const r = SoloBridge.pullSheet(game); if (r.rested || r.synced.length) render(); } else SoloBridge.unpublish(); } catch (e) { console.error(e); } }

function boot() {
  let state = null;
  try { state = JSON.parse(localStorage.getItem(GAME_KEY) || 'null'); } catch (e) { console.error(e); }
  game = hook(SRDEngine.createGame(state ? { state } : { seed: 'table-' + Date.now() }));
  render();
  // fights played in the character sheet's Battle view (engine/bridge.js) reach the campaign
  // and the sheet and the campaign keep HP, rests, slots, uses and loot in step both ways
  const drain = () => { if (window.SoloBridge && game.view().campaign && SoloBridge.drain(game)) render(); };
  const pull = () => { if (!window.SoloBridge || !game.view().campaign) return; const r = SoloBridge.pullSheet(game); if (r.rested || r.synced.length) render(); };
  drain(); if (window.SoloBridge && game.view().campaign) SoloBridge.publish(game); else if (window.SoloBridge) SoloBridge.unpublish(); pull();
  window.addEventListener('storage', e => { if (e.key === 'soloDndSheetFights') drain(); if (e.key === 'soloDndParty') pull(); });
  if (!state) logLine({ type: 'note', text: '👋 Make your party on the character sheet, then press Begin adventure. Fights are played on Play.' });
}
let saveWarned = false;
function save() {
  try { localStorage.setItem(GAME_KEY, game.toJSON()); saveWarned = false; }
  catch (e) {
    console.error(e);
    logLine({ type: 'error', text: `⚠️ Not saved: ${e.message}. The browser's storage may be full: Export this scene to keep it, then free space.` });
    if (!saveWarned) { saveWarned = true; alert(`Saving this scene failed: ${e.message}\nThe browser's storage may be full. Export it (or download a Full Backup on the character sheet) to keep it.`); }
  }
}

function run(action) {
  const res = game.dispatch(action);
  if (!res.ok) { logLine({ type: 'error', text: '⚠️ ' + res.error }); return res; }
  render();
  return res;
}

// A new, empty game on this page. newGame() is the old header button's action, kept for scripts and tests; on the page it is
// Start over → Erase this campaign… (NP-04), which names what is lost and offers a backup first.
function resetGame() {
  game = hook(SRDEngine.createGame({ seed: 'table-' + Date.now() })); save();
  render(); republish();
}
function newGame() {
  if (!confirm('Start a new, empty scene? (Export first to keep this one.)')) return;
  resetGame();
}
// The page's own dialog (engine.html #engDialog, a native <dialog>: it keeps the focus inside, Escape closes it, and the focus
// goes back where it was). html holds the buttons; data-close on a button closes the dialog before its onclick runs.
function engDialog(title, html) {
  const d = $('engDialog'); if (!d) return null;
  $('engDialogTitle').textContent = title; $('engDialogBody').innerHTML = html;
  d.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => d.close(), { capture: true }));
  if (!d.open) d.showModal();
  const f = d.querySelector('[autofocus]') || d.querySelector('button'); if (f) f.focus();
  return d;
}
function eraseCampaign() {
  const names = game.party().map(p => p.name).filter(Boolean);
  const what = game.view().campaign ? `the campaign “Free play${names.length ? ' with ' + names.join(', ') : ''}”` : 'this game';
  engDialog('Erase this campaign?', `<p>Erase ${esc(what)}? Milestones, places, the campaign journal and scene-pack progress will be deleted. Your characters stay on the character sheet.</p>
    <p>Download a backup first?</p>
    <div class="dlg-btns"><button onclick="exportGame()">Download backup</button><button class="btn-danger-solid" id="eraseGo" data-close onclick="resetGame()">Erase</button><button data-close autofocus>Cancel</button></div>`);
}
function undo() {
  if (!game.undo()) { const g = SRDEngine.undo(game); if (g === game) logLine({ type: 'info', text: '↩️ Nothing more to undo here: this save\'s earlier steps were trimmed or came from a scripted campaign.' }); else game = hook(g); }
  save(); render(); republish();
}
function downloadJson(name, text) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function exportGame() { downloadJson('encounter.json', JSON.stringify(game.getState(), null, 2)); }
// NP-11: More → Download full backup / Restore full backup… make the same file as Play's Full Backup (js/backup.js).
async function engBackup() {
  save();
  const b = await makeBackup();
  downloadJson(`SoloPlay_Backup_${b.savedAt.slice(0, 10)}.json`, JSON.stringify(b));
  try { localStorage.setItem(LAST_BACKUP_KEY, b.savedAt); } catch (e) { /* the date of the last backup only */ }
  return b;
}
function engRestore(e) {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = async ev => { try { await restoreBackupData(JSON.parse(ev.target.result), f.name); } catch (err) { alert('Restore failed: ' + err.message); } e.target.value = ''; };
  r.readAsText(f);
}
function importGame(e) {
  const f = e.target.files[0]; if (!f) return;
  const r = new FileReader();
  r.onload = ev => { try { game = hook(SRDEngine.createGame({ state: JSON.parse(ev.target.result) })); save(); render(); republish(); } catch (err) { alert('Import failed: ' + err.message); } e.target.value = ''; };
  r.readAsText(f);
}

// Adds the party from the character sheet: 'soloDndParty' (1-4 members), or the single 'soloDndSave'.
function addMyCharacter() {
  let party = null, single = null;
  try { party = JSON.parse(localStorage.getItem('soloDndParty') || 'null'); } catch (e) { /* ignore */ }
  try { single = JSON.parse(localStorage.getItem('soloDndSave') || 'null'); } catch (e) { /* ignore */ }
  const members = party && Array.isArray(party.members) && party.members.length ? party.members : single ? [{ id: 'pc-1', control: 'player', data: single }] : [];
  if (!members.length) { alert('No character found. Make one on the character sheet first (it saves in this browser).'); return; }
  const have = game.creatures().map(c => c.id);
  let added = 0;
  members.forEach(m => {
    if (have.includes(m.id)) { run({ type: 'syncCharacter', id: m.id, character: m.data }); return; }
    const res = run({ type: 'addCharacter', character: m.data, id: m.id, control: m.control || 'player' });
    if (res.ok) added++;
  });
  if (!added && !members.some(m => have.includes(m.id))) return;
  render();
}
// ---------- rendering ----------
// ---------- rendering ----------
function render() {
  if (typeof renderAdventure === 'function') renderAdventure();
  if ($('seedOut')) $('seedOut').textContent = game.view().seed;
  renderLog();
}

// ---------- log ----------
const extraLog = [];
function logLine(ev) { extraLog.push(ev); renderLog(); }
// The log shows the last 300 events (plus up to 5 notes that last until the next action). Every action
// redraws it, and nearly all of it is the same as before, so only the difference is changed on the
// page: lines that scrolled off the top are removed and new lines are added at the bottom.
let shownLog = [];
function renderLog() {
  const evs = game.log().slice(-300).concat(extraLog.slice(-5));
  extraLog.length = 0;
  const lines = evs.map(e => `<div class="ev ev-${e.type}">${esc(e.text)}</div>`);
  const box = $('engLog');
  // drop: how many lines to take off the top so that what is left is the start of the new list
  let drop = box.children.length === shownLog.length ? 0 : shownLog.length;
  for (; drop < shownLog.length; drop++) {
    const keep = shownLog.length - drop;
    if (keep > lines.length) continue;
    let same = true;
    for (let i = 0; i < keep && same; i++) same = shownLog[drop + i] === lines[i];
    if (same) break;
  }
  if (drop >= shownLog.length) box.innerHTML = lines.join('');          // nothing in common: redraw it all
  else {
    for (let i = 0; i < drop; i++) box.firstElementChild.remove();
    const fresh = lines.slice(shownLog.length - drop), added = fresh.join('');
    if (added) box.insertAdjacentHTML('beforeend', added);
    // A11Y-01: new lines are read out (the page's #srAnnounce, role="status"); the lines of one action together
    const a = $('srAnnounce');
    if (a && fresh.length && shownLog.length) { const t = [...box.children].slice(-fresh.length).map(x => x.textContent).join(' ').slice(0, 400); a.textContent = ''; requestAnimationFrame(() => { a.textContent = t; }); }
  }
  shownLog = lines;
  box.scrollTop = box.scrollHeight;
}

function runJson() {
  let parsed;
  try { parsed = JSON.parse($('jsonIn').value); } catch (e) { $('jsonOut').textContent = 'Not valid JSON: ' + e.message; return; }
  const list = Array.isArray(parsed) ? parsed : [parsed];
  const results = list.map(a => run(a));
  $('jsonOut').textContent = JSON.stringify(results.map(r => r.ok ? { ok: true, events: r.events.map(e => e.text) } : r), null, 2);
}
function copyText(t, msg) { navigator.clipboard.writeText(t).then(() => logLine({ type: 'note', text: '📋 ' + msg })).catch(() => { $('jsonOut').textContent = t; }); }

document.addEventListener('DOMContentLoaded', boot);
