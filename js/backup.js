// =====================================================================
// FULL BACKUP (shared by index.html and engine.html, NP-11): one file with every app key in localStorage and the
// map pictures (IndexedDB 'soloDndMap'), and putting one back. Moved here from js/party.js so the Adventure page
// offers the same backup as Play. Play's buttons (exportBackup, importBackup, the backup offer) stay in js/party.js.
// =====================================================================
const LOG_ARCHIVE_KEY = 'logArchive';    // the log's archived older days: IndexedDB (map pictures' store), in Full Backups too
// The sheet's autosave is held while a restore writes (js/state.js); the Adventure page saves only on an action.
function blockSaves(on) { if (typeof saveBlocked === 'undefined') return; saveBlocked = on; if (on) clearTimeout(saveTimer); }
const BACKUP_KIND = 'soloDndBackup', LAST_BACKUP_KEY = 'soloDndLastBackup';
const NOT_BACKED_UP = ['soloDndFightRequest', 'soloDndPlayHello', 'soloDndPlayHere', 'soloDndPlayBye', LAST_BACKUP_KEY];   // one-shot messages
const isAppKey = k => (k.startsWith('soloDnd') || k === 'srd.contentPacks') && !NOT_BACKED_UP.includes(k);
const isBackupFile = d => !!d && typeof d === 'object' && d.kind === BACKUP_KIND && !!d.storage && typeof d.storage === 'object';
function mapPictures(mode, fn) {
  return new Promise((res, rej) => {
    if (!window.indexedDB) return rej(new Error('no IndexedDB'));
    const r = indexedDB.open('soloDndMap', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files');
    r.onerror = () => rej(r.error);
    r.onsuccess = () => {
      const d = r.result, tx = d.transaction('files', mode), q = fn(tx.objectStore('files'));
      tx.oncomplete = () => { d.close(); res(q && q.result); }; tx.onerror = tx.onabort = () => { d.close(); rej(tx.error); };
    };
  });
}
async function makeBackup() {
  if (typeof saveNow === 'function') saveNow();   // the sheet's pending save first (the Adventure page saves its game itself: engBackup)
  const storage = {};
  Object.keys(localStorage).filter(isAppKey).forEach(k => { storage[k] = localStorage.getItem(k); });
  const pictures = {};
  try {
    const keys = await mapPictures('readonly', s => s.getAllKeys()), vals = await mapPictures('readonly', s => s.getAll());
    (keys || []).forEach((k, i) => { if (typeof k === 'string' && typeof vals[i] === 'string') pictures[k] = vals[i]; });
  } catch (e) { console.warn('map pictures not in the backup', e); }
  return { kind: BACKUP_KIND, version: 1, savedAt: new Date().toISOString(), storage, pictures };
}
// Put a backup back: map pictures first (one transaction: all or none), then localStorage. If writing fails
// part-way, the browser's data from before is put back, so a failed restore loses nothing. Then the page reloads.
async function restoreBackupData(raw, fileName) {
  if (typeof isPartyFile === 'function' && isPartyFile(raw)) return importPartyData(raw, fileName);          // an Export Whole Party file still loads
  if (!isBackupFile(raw)) throw new Error("this isn't a backup file (use Import Save for one character)");
  const storage = {}; Object.keys(raw.storage).forEach(k => { if (isAppKey(k) && typeof raw.storage[k] === 'string') storage[k] = raw.storage[k]; });
  const pictures = {}; Object.keys(raw.pictures || {}).forEach(k => { if (typeof raw.pictures[k] === 'string' && (raw.pictures[k].startsWith('data:image/') || k === LOG_ARCHIVE_KEY)) pictures[k] = raw.pictures[k]; });   // + the archived log (js/state.js)
  const when = raw.savedAt ? new Date(raw.savedAt).toLocaleString() : 'an unknown date';
  if (!confirm(`Restore the backup from ${when}${fileName ? ` (${fileName})` : ''}?\nIt replaces everything in this browser: characters, the fight, the log, journal, maps and Adventure progress. Back up first if you want to keep them.`)) return false;
  blockSaves(true);
  const before = {}; Object.keys(localStorage).filter(isAppKey).forEach(k => { before[k] = localStorage.getItem(k); });
  const putPics = o => mapPictures('readwrite', s => { s.clear(); Object.keys(o).forEach(k => s.put(o[k], k)); });
  let oldPics = null;
  try {
    const keys = await mapPictures('readonly', s => s.getAllKeys()), vals = await mapPictures('readonly', s => s.getAll());
    oldPics = {}; (keys || []).forEach((k, i) => { oldPics[k] = vals[i]; });
    await putPics(pictures);
  } catch (e) { if (Object.keys(pictures).length) { blockSaves(false); throw new Error('the map pictures could not be stored: ' + e.message); } }
  const put = o => { Object.keys(localStorage).filter(isAppKey).forEach(k => localStorage.removeItem(k)); Object.keys(o).forEach(k => localStorage.setItem(k, o[k])); };
  try { put(storage); }
  catch (e) {
    try { put(before); } catch (x) { console.error(x); }
    if (oldPics) await putPics(oldPics).catch(x => console.error(x));
    blockSaves(false); throw new Error('the browser could not store it (' + e.message + '). Nothing was changed.');
  }
  try { localStorage.setItem(LAST_BACKUP_KEY, raw.savedAt || new Date().toISOString()); } catch (e) {}
  location.reload();
  return true;
}
