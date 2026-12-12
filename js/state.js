// =====================================================================
// STATE & SAVING
// S holds everything that isn't a plain form field. Plain fields are listed
// in FIELDS and read straight from the page when saving.
// Saves go to the browser's localStorage under 'soloDndSave'
// (the same key the original SoloD&D.html used, so old saves still load).
// The adventure log is stored on its own under 'soloDndLog' and only
// rewritten when it changes. Exports still put everything in one file.
// =====================================================================

const SAVE_KEY = 'soloDndSave';
const LOG_KEY = 'soloDndLog';

function emptySlots() { const s = {}; for (let i = 1; i <= 9; i++) s[i] = { max: 0, used: 0 }; return s; }

const S = {
  skills: {}, expertise: {}, trackers: [], passiveBuffs: [],
  weapons: [], deathSaves: { successes: 0, failures: 0 }, conditions: {}, exhaustion: 0,
  spellSlots: emptySlots(), pactSlots: false, spells: [],
  inventory: [], enemies: [], targetId: null, hitDiceUsed: 0,
  appliedLevel: 1, asi: {}, autoHP: true,
  classLog: null, classSubs: {}, hitDiceBy: {},   // multiclassing: the class of each level, later classes' subclasses, Hit Dice spent per die (js/multiclass.js)
  effects: [], concentration: null,   // spell effects on you and your Concentration (js/spellcast.js)
  feats: [], choices: {}, armor: '', shield: false, fx: {},   // feats, feature choices, armor, per-turn feature state (js/features-ui.js)
  charId: null,                       // names this character in the saved characters list (js/party.js)
  combat: { active: false, round: 0, turn: 0, order: [] }
};

// Plain inputs: [element id, save key]. Checkboxes are handled automatically.
const FIELDS = [
  ['charName','name'], ['charLevelNum','level'], ['charRace','race'], ['charBackground','bg'],
  ['charAlignment','alignment'], ['charNotes','notes'], ['charSenses','senses'], ['spellAbility','spellAbility'],
  ['charAC','ac'], ['charSpeed','speed'], ['charHitDice','hitDice'], ['charHP','hp'], ['charMaxHP','maxHp'], ['charTempHP','tempHp'],
  ['traitP','traits.p'], ['traitI','traits.i'], ['traitB','traits.b'], ['traitF','traits.f'],
  ['cur-cp','currency.cp'], ['cur-sp','currency.sp'], ['cur-ep','currency.ep'], ['cur-gp','currency.gp'], ['cur-pp','currency.pp']
];

function setPath(obj, path, val) { const k = path.split('.'); let o = obj; while (k.length > 1) { const p = k.shift(); o = o[p] = o[p] || {}; } o[k[0]] = val; }
function getPath(obj, path) { return path.split('.').reduce((o, p) => (o == null ? undefined : o[p]), obj); }

// opts.log === false leaves out the log (it's large; saves store it separately).
function gatherCharData(opts = {}) {
  const d = { version: 3 };
  FIELDS.forEach(([id, key]) => { const el = $(id); if (el) setPath(d, key, el.type === 'checkbox' ? el.checked : el.value); });
  d.className = $('charClass').value;
  d.subClass = $('charSubclass').value;
  d.stats = {}; d.saves = {};
  ABILS.forEach(a => { d.stats[a] = $(`stat${cap(a)}`).value; d.saves[a] = $(`save${a.toUpperCase()}`).checked; });
  Object.assign(d, {
    skills: S.skills, expertise: S.expertise, trackers: S.trackers, passiveBuffs: S.passiveBuffs,
    weapons: S.weapons, deathSaves: S.deathSaves, conditions: S.conditions, exhaustion: S.exhaustion,
    spellSlots: S.spellSlots, pactSlots: S.pactSlots, spells: S.spells,
    inventory: S.inventory, enemies: S.enemies, targetId: S.targetId, hitDiceUsed: S.hitDiceUsed, combat: S.combat, appliedLevel: S.appliedLevel, asi: S.asi, autoHP: S.autoHP,
    feats: S.feats, choices: S.choices, armor: S.armor, shield: S.shield, fx: S.fx, effects: S.effects, concentration: S.concentration
  });
  if (S.equip) d.equip = S.equip;   // worn slots and weapon sets (js/equipment.js)
  if (S.charId) d.charId = S.charId;
  if (S.hitDiceTyped) d.hitDiceTyped = true;   // a multiclass Hit Dice box set by hand (js/character.js)
  // multiclassing: d.classes (for engine/features.js), d.classLog, d.classSubs, d.hitDiceBy; nothing for one class
  if (window.MC) MC.gather(d); else if (S.classLog) Object.assign(d, { classLog: S.classLog, classSubs: S.classSubs, hitDiceBy: S.hitDiceBy });
  if (opts.log !== false) d.log = $('log').innerHTML;
  return d;
}

// Makes sure a <select> has an option for a saved value (e.g. a background from an older version).
function ensureOption(sel, val) {
  if (val && ![...sel.options].some(o => o.value === val)) sel.add(new Option(val, val));
}

// opts.keepShared: keep the current enemies, combat and log (used when switching party members).
function applyCharData(d, opts = {}) {
  if (!d) return;
  // Reset the sheet first, so nothing from the previous character is left behind.
  FIELDS.forEach(([id]) => { const el = $(id); if (!el) return; if (el.tagName === 'SELECT') el.selectedIndex = 0; else el.value = el.defaultValue; });
  ABILS.forEach(a => { $(`stat${cap(a)}`).value = 10; $(`save${a.toUpperCase()}`).checked = false; });
  $('charClass').selectedIndex = 0; $('charSubclass').selectedIndex = 0;
  if (d.className) { ensureOption($('charClass'), d.className); $('charClass').value = d.className; }
  fillSubclasses();
  if (d.subClass) { ensureOption($('charSubclass'), d.subClass); $('charSubclass').value = d.subClass; }
  if (d.race) ensureOption($('charRace'), d.race);
  if (d.bg) ensureOption($('charBackground'), d.bg);

  FIELDS.forEach(([id, key]) => {
    const el = $(id); const v = getPath(d, key);
    if (!el || v === undefined || v === null) return;
    if (el.type === 'checkbox') el.checked = !!v; else el.value = v;
  });
  if (d.stats) ABILS.forEach(a => { if (d.stats[a] !== undefined) $(`stat${cap(a)}`).value = d.stats[a]; });
  if (d.saves) ABILS.forEach(a => { $(`save${a.toUpperCase()}`).checked = !!d.saves[a]; });

  S.skills = d.skills || {};
  S.expertise = d.expertise || {};
  S.trackers = (d.trackers || []).map(t => ({ recharge: 'long', ...t }));
  S.passiveBuffs = d.passiveBuffs || [];
  S.weapons = (d.weapons || []).map(w => ({ range: 'melee', ...w }));
  S.deathSaves = d.deathSaves || { successes: 0, failures: 0 };
  S.conditions = {};
  Object.entries(d.conditions || {}).forEach(([k, v]) => { if (v) S.conditions[k] = typeof v === 'object' ? v : { source: 'manual' }; });
  S.exhaustion = parseInt(d.exhaustion) || 0;
  S.spellSlots = Object.assign(emptySlots(), d.spellSlots || {});
  S.pactSlots = !!d.pactSlots;
  S.spells = (d.spells || []).map(fixSpellDamage);
  S.inventory = d.inventory || [];
  if (!opts.keepShared) {
    S.enemies = (d.enemies || []).map(e => ({ conditions: {}, initBonus: 0, ...e }));
    S.combat = d.combat && d.combat.active ? d.combat : { active: false, round: 0, turn: 0, order: [] };
    S.combat.order.forEach(o => { if (o.id === 'player') o.id = 'pc-1'; });   // older saves
    S.targetId = d.targetId || null;
    $('log').innerHTML = sanitizeLogHtml(d.log || '').replace(/⚡ Sync Features/g, '↻ Re-sync');   // older logs name the button by its old label
  }
  S.hitDiceUsed = parseInt(d.hitDiceUsed) || 0; S.hitDiceTyped = !!d.hitDiceTyped;
  S.classLog = Array.isArray(d.classLog) ? d.classLog.slice() : null; S.classSubs = d.classSubs || {}; S.hitDiceBy = d.hitDiceBy || {};
  if (window.MC) MC.apply(d);   // multiclassing (also from a save that only has d.classes); one class: nothing
  S.appliedLevel = parseInt(d.appliedLevel) || clampLevel(d.level);
  S.asi = d.asi || {};
  // older saves kept a feature's increase (Primal Champion) at S.asi[level], where it blocked a chosen ASI: move it to "level:feature"
  Object.keys(S.asi).forEach(k => { const v = S.asi[k]; if (/^\d+$/.test(k) && v && v.feature) { if (!S.asi[`${k}:${v.feature}`]) S.asi[`${k}:${v.feature}`] = v; delete S.asi[k]; } });
  S.feats = Array.isArray(d.feats) ? d.feats : [];
  S.choices = d.choices && typeof d.choices === 'object' ? d.choices : {};
  S.armor = d.armor || ''; S.shield = !!d.shield;
  S.equip = d.equip && typeof d.equip === 'object' ? d.equip : null;   // null: js/equipment.js sets it up from the weapons and items
  S.fx = d.fx && typeof d.fx === 'object' ? d.fx : {};
  S.effects = Array.isArray(d.effects) ? d.effects : [];          // spell effects on you (Bless...), js/spellcast.js
  S.concentration = window.Spells && Spells.migrateHeld ? Spells.migrateHeld(d.concentration || null) : d.concentration || null;
  // an older save's held spell whose creatures were all freed before the marker existed: it ends now, as it would have then
  if (S.concentration && S.concentration.held && window.Spells && Spells.concFreed) { const id = P.activeId, sp = S.concentration.spell; Promise.resolve().then(() => { try { Spells.concFreed(id, sp); } catch (e) { console.warn(e); } }); }
  S.charId = d.charId || null;
  if (window.FX) FX.invalidate();
  // Older saves (no autoHP): use the rules value unless the saved Max HP is higher (e.g. rolled HP or a
  // magic item). A lower saved value is almost always stale from before leveling was automatic.
  if (d.autoHP !== undefined) S.autoHP = d.autoHP;
  else { const want = computedMaxHP(), had = parseInt(d.maxHp) || 0;
    S.autoHP = d.version >= 3 || want === null || had <= want;
    /* applyAutoHP logs the change (Max HP old → new) */ }
  if ($('autoHP')) $('autoHP').checked = S.autoHP;

  renderAll();
}

// An empty level 1 sheet. The character creator starts from it, so nothing of the character that was on
// screen (features, skills, feats, choices, subclass, notes, hand-set Max HP) carries over to the new one.
function blankCharData() { return { version: 3, name: '', level: '1', appliedLevel: 1, autoHP: true }; }

// A spell's damage is text ("1d8 Lightning"). Older saves could hold the spell list's own shape
// ([{dice, type}]) for a Magic Initiate pick, which showed as "[object Object]" and couldn't be rolled.
function fixSpellDamage(sp) {
  if (!sp || sp.damage == null) return sp;
  const one = v => v && typeof v === 'object' && v.dice ? `${v.dice} ${v.type || ''}`.trim() : typeof v === 'string' ? v : '';
  if (typeof sp.damage !== 'string') sp = { ...sp, damage: [].concat(sp.damage).map(one).filter(Boolean).join(' + ') };
  // the damage box an older spell list filled in, for spells whose damage was later corrected (December 2026): it now shows
  // what the spell deals when cast. A box the player changed by hand doesn't match the old text, so it stays.
  const E = window.SRDEngine, slug = sp.slug || (E && E.spellSlug ? E.spellSlug(sp.name) : ''), d = E && E.SPELLS && E.SPELLS[slug];
  if (d && OLD_SPELL_DAMAGE[slug] === sp.damage.trim()) sp = { ...sp, damage: (d.damage || []).map(one).join(' + ') };
  return sp;
}
const OLD_SPELL_DAMAGE = { 'acid-arrow': '4d4 Acid + 2d4 Acid', 'bestow-curse': '1d8 Necrotic', 'contact-other-plane': '6d6 Psychic', 'dimension-door': '4d6 Force',
  'divine-favor': '1d4 Radiant', 'dream': '3d6 Psychic', 'fire-shield': '2d8 Fire + 2d8 Cold', 'geas': '5d10 Psychic', 'giant-insect': '1d4 Poison',
  'ice-knife': '1d10 Piercing + 2d6 Cold', 'meld-into-stone': '6d6 Force', 'prismatic-spray': '12d6 Fire + 12d6 Acid', 'spirit-guardians': '3d8 Radiant + 3d8 Necrotic',
  'storm-of-vengeance': '2d6 Thunder + 4d6 Acid', 'teleport': '3d10 Force', 'tsunami': '6d10 Bludgeoning + 5d10 Bludgeoning', 'vitriolic-sphere': '10d4 Acid + 5d4 Acid',
  'web': '2d4 Fire', 'weird': '10d10 Psychic + 5d10 Psychic', 'wish': '1d10 Necrotic', 'faithful-hound': '4d8 Force', 'conjure-animals': '3d10 Slashing',
  'phantasmal-force': '2d8 Psychic' };

// The log is stored as HTML. Only keep simple formatting tags when loading it back.
function sanitizeLogHtml(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html');
  const allowed = ['DIV','BR','STRONG','EM','B','I','P','SPAN'];
  const clean = node => {
    [...node.childNodes].forEach(ch => {
      if (ch.nodeType === 3) return;
      if (ch.nodeType !== 1 || !allowed.includes(ch.tagName)) {
        if (ch.nodeType === 1) ch.replaceWith(document.createTextNode(ch.textContent)); else ch.remove();
        return;
      }
      const keepClass = ch.className === 'log-entry' ? 'log-entry' : '';
      // a log line's in-game day and kind (js/journal.js)
      const day = keepClass && /^\d+$/.test(ch.getAttribute('data-day') || '') ? ch.getAttribute('data-day') : '';
      const kind = keepClass && /^(story|mech)$/.test(ch.getAttribute('data-kind') || '') ? ch.getAttribute('data-kind') : '';
      const die = keepClass && /^-?\d{1,3}$/.test(ch.getAttribute('data-die') || '') ? ch.getAttribute('data-die') : '';   // a roll's total in the margin (UI-04)
      [...ch.attributes].forEach(a => ch.removeAttribute(a.name));
      if (keepClass) ch.className = keepClass;
      if (day) ch.setAttribute('data-day', day);
      if (kind) ch.setAttribute('data-kind', kind);
      if (die) ch.setAttribute('data-die', die);
      clean(ch);
    });
  };
  const root = doc.body.firstChild; clean(root); return root.innerHTML;
}

// --- SAVING ---
// saveData() asks for a save; the actual write happens once, right after the current click or
// change has finished (so a click that changes five things saves once, not five times), or
// 300 ms after typing stops. saveNow() writes immediately (switching party members needs that).
// Anything still waiting is written when the page is closed or hidden (see main.js).
let saveTimer = null, saveSoon = false, saveBlocked = false, logDirty = false;
const LOG_CAP = 1000000;                 // characters of log kept in the browser store (it holds about 5 million in all)
// LOG_ARCHIVE_KEY ('logArchive', the log's archived older days in the map pictures' store) is in js/backup.js
const logWatch = new MutationObserver(() => { logDirty = true; });
logWatch.observe($('log'), { childList: true, subtree: true, characterData: true });

function saveData() { requestSave(0); }
function requestSave(ms = 0) {
  if (saveBlocked) return;
  if (saveTimer !== null) { if (saveSoon) return; clearTimeout(saveTimer); }
  saveSoon = ms === 0;
  saveTimer = setTimeout(saveNow, ms);
}
const savePending = () => saveTimer !== null;

function saveNow() {
  if (saveTimer !== null) { clearTimeout(saveTimer); saveTimer = null; }
  if (saveBlocked) return;
  try {
    if (logWatch.takeRecords().length) logDirty = true;
    const logHtml = logDirty ? $('log').innerHTML : null;
    if (logHtml !== null && logHtml.length > LOG_CAP) archiveOldLog();
    const d = gatherCharData({ log: false });
    localStorage.setItem(SAVE_KEY, JSON.stringify(d));
    if (typeof saveParty === 'function' && P.members.length) saveParty(d);
    if (logHtml !== null) { localStorage.setItem(LOG_KEY, logHtml); logDirty = false; }
    saveOk('sheet');
    if (window.Undo) Undo.soon();   // a copy for ↶ Undo (js/undo.js)
  } catch (err) { saveFailed('sheet', err); }
}

// A failed save shows "⚠️ Not saved!" in the header every time, and a window the first time it fails after working
// (again after the next good save). what: 'sheet', 'map' or 'DM Mode' (js/map.js, solo/dm.js), each warned on its own.
const saveWarned = new Set();
function saveOk(what) {
  saveWarned.delete(what);
  if (!saveWarned.size) { $('saveStatus').textContent = 'Saved ✓'; $('saveStatus').title = ''; }
}
function saveFailed(what, err) {
  console.error(err);
  const st = $('saveStatus'); st.textContent = '⚠️ Not saved!'; st.title = `The ${what} could not be saved: ${err.message}`;
  if (saveWarned.has(what)) return;
  saveWarned.add(what);
  alert(`Saving the ${what} failed: ${err.message}\nThe browser's storage may be full. Download a Full Backup (More → Download backup) to keep everything, then free space (Delete All Data, or remove old maps or characters).`);
}

// The log past LOG_CAP: its oldest lines, up to the end of a day (the newest day stays), move to the archive and one
// line says so. ⬇️ Download Log Archive (Save Files) gets them back. Written there first, removed from the log after.
// shortcut: an ↶ Undo across an archiving brings those lines back and the next archiving stores them again (no loss, a
// repeat in the archive); de-duplicate if that ever matters.
let archiving = false;
async function archiveOldLog() {
  if (archiving || typeof mapPictures !== 'function') return;
  archiving = true;
  try {
    const l = $('log'), rows = [...l.childNodes], size = n => n.nodeType === 1 ? n.outerHTML.length : (n.textContent || '').length;
    const day = n => (n && n.nodeType === 1 && n.getAttribute('data-day')) || null, lastDay = day(rows[rows.length - 1]);
    let left = rows.reduce((t, n) => t + size(n), 0), i = 0;
    while (i < rows.length - 1 && left > LOG_CAP / 2) left -= size(rows[i++]);
    while (i > 0 && i < rows.length - 1 && day(rows[i]) && day(rows[i]) === day(rows[i - 1]) && day(rows[i]) !== lastDay) i++;   // finish that day
    const cut = rows.slice(0, i); if (!cut.length) return;
    const box = document.createElement('div'); cut.forEach(n => box.appendChild(n.cloneNode(true)));
    try {
      const old = await mapPictures('readonly', s => s.get(LOG_ARCHIVE_KEY));
      await mapPictures('readwrite', s => s.put((typeof old === 'string' ? old : '') + box.innerHTML, LOG_ARCHIVE_KEY));
    } catch (e) {   // no IndexedDB: the lines go to a downloaded file instead, never nowhere
      console.error(e); downloadFile(`SoloPlay_Log_Archive_${new Date().toISOString().slice(0, 10)}.html`, archivePage(box.innerHTML), 'text/html');
    }
    cut.forEach(n => n.remove());
    const days = [...new Set(cut.map(day).filter(Boolean))];
    logMsg(`📦 **Log archived:** ${cut.length} older line${cut.length === 1 ? '' : 's'}${days.length ? ` (day ${days[0]}${days.length > 1 ? ' to ' + days[days.length - 1] : ''})` : ''} moved out of the log so it keeps saving. ⬇️ Download Log Archive in Save Files gets them back; Full Backups keep them too.`);
  } catch (e) { console.error('log not archived', e); }
  finally { archiving = false; }
}
const archivePage = html => `<!DOCTYPE html><html><head><meta charset="utf-8"><title>SoloPlay log archive</title></head><body>${html}</body></html>`;
async function exportLogArchive() {
  let html = null; try { html = await mapPictures('readonly', s => s.get(LOG_ARCHIVE_KEY)); } catch (e) { console.error(e); }
  if (typeof html !== 'string' || !html) { alert('Nothing archived yet. When the log grows very long, its oldest days move to the archive so saving keeps working.'); return; }
  downloadFile(`SoloPlay_Log_Archive_${new Date().toISOString().slice(0, 10)}.html`, archivePage(html), 'text/html');
}

// The saved log: its own key, or (older saves) the log stored inside the save itself.
function storedLog(fallback) {
  let l = null; try { l = localStorage.getItem(LOG_KEY); } catch (e) {}
  return l !== null ? l : (fallback || '');
}

// Delete All Data: every key of SoloPlay and the Adventure page, the map pictures (IndexedDB) and this tab's Undo copies.
// Kept: preferences only (book pack switches, layout/display choices, the last-backup date), so the app looks the same after.
const KEEP_ON_DELETE = ['soloDndPacksOn', 'soloDndClassic', 'soloDndBattleLog', 'soloDndTab', 'soloDndSettingUi', 'soloDndSoloUi', 'soloDndFlowUi', 'soloDndBarFilter', 'soloDndLastBackup'];
async function clearSaveData() {
  if (!confirm('Delete ALL SoloPlay data in this browser? This cannot be undone.\n\n' +
    'Deleted: every character (the party and saved characters), the fight and enemies, the log, the journal, all maps and map pictures, ' +
    'the solo DM journal and oracle notes, Adventure and campaign progress, your worlds, and imported modules and content packs.\n' +
    'Kept: your settings (book pack switches, layout and display choices).\n\n' +
    'Download a Full Backup first (More → Download backup) if you might want any of it back. Close SoloPlay and Adventure in other tabs too, or they can save their data again.')) return false;
  saveBlocked = true; clearTimeout(saveTimer);
  if (window.Undo) Undo.stop();
  Object.keys(localStorage).filter(k => (k.startsWith('soloDnd') || k === 'srd.contentPacks') && !KEEP_ON_DELETE.includes(k)).forEach(k => localStorage.removeItem(k));
  Object.keys(sessionStorage).filter(k => k.startsWith('soloDndUndo')).forEach(k => sessionStorage.removeItem(k));   // Undo must not bring it back
  try { await mapPictures('readwrite', s => s.clear()); } catch (e) { console.warn('map pictures not deleted', e); }
  location.reload();
  return true;
}

function exportCharacter() {
  downloadFile(($('charName').value || 'Character').replace(/[\\/:*?"<>|]/g, '_') + '_Export.json', JSON.stringify(gatherCharData(), null, 2));
}

function importCharacter(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    try {
      const d = JSON.parse(ev.target.result);
      // a file from Export Whole Party loads as a party (js/party.js), not as one blank character
      if (typeof isPartyFile === 'function' && isPartyFile(d)) importPartyData(d, file.name);
      else {
        const bad = typeof charFileError === 'function' ? charFileError(d) : ''; if (bad) throw new Error(bad);
        const now = $('charName').value.trim() || 'the character on the sheet';
        if (!confirm(`Load ${d.name || 'this character'} from ${file.name}?\nIt replaces ${now}. Export Save first if you want to keep a copy.`)) { e.target.value = ''; return; }
        // the party's campaign items on the sheet that is replaced stay with the party (js/party.js giveLoot)
        const loot = typeof campaignLoot === 'function' ? campaignLoot(S.inventory) : [];
        applyCharData(d);
        const given = loot.length ? giveLoot(loot) : [];
        saveData(); logMsg(`📂 **Loaded save:** ${file.name}`);
        if (given.length) logMsg(lootNote(given, d.name));
      }
    }
    catch (err) { alert('Import failed: ' + err.message); }
    e.target.value = '';
  };
  r.readAsText(file);
}
