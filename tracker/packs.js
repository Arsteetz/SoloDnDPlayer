// Content packs: extra classes, subclasses, species, backgrounds, feats, spells and monsters in the format of
// engine/content.js. Packs made from books you own are NOT part of this site: you load the files from your own
// device, and they are kept in this browser only (IndexedDB), never uploaded.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const C = window.SRDEngine.content;
  let files = [], failed = [];   // [{ name, text }] in load order

  const db = () => new Promise((ok, no) => { const r = indexedDB.open('trackerPacks', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = (mode, fn) => db().then(d => new Promise((ok, no) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); }));

  // A pack file is a script that calls SRDEngine.content.register (or a JSON pack). One broken pack doesn't stop the rest.
  function run(f) {
    try {
      const j = /\.json$/i.test(f.name) ? JSON.parse(f.text) : null;
      // a bundle's last file: which classes' lists existing spells are on (tools/make-bundle.js)
      if (j && j.spellClasses) Object.entries(j.spellClasses).forEach(([k, v]) => { const sp = window.SRDEngine.SPELLS[k]; if (sp && Array.isArray(v)) sp.classes = v.map(String); });
      else if (j) { const bad = C.register(j).problems.find(p => p.type === 'pack' && p.level === 'error'); if (bad) throw new Error(bad.message); }
      else (0, eval)(f.text);   // the user's own pack file, picked by them on this device
    } catch (e) { failed.push(`${f.name}: ${e.message}`); }
  }
  // Order: as modules/packs.js lists them when that file was picked too (some packs build on earlier ones), else as given.
  function sort(list) {
    const idx = list.find(f => /(^|\/)packs\.js$/.test(f.name));
    const order = idx ? [...idx.text.matchAll(/'([^']+pack\.js)'/g)].map(m => m[1]) : [];
    const rank = f => { const i = order.findIndex(o => f.name.endsWith(o)); return i < 0 ? order.length : i; };
    return list.filter(f => f !== idx && !/\.test\.js$/.test(f.name) && /(pack\.js|\.json)$/i.test(f.name)).sort((a, b) => rank(a) - rank(b));   // stable: a bundle keeps its own order
  }
  function apply(list) { files = list; failed = []; files.forEach(run); if (window.TrackerApp) window.TrackerApp.render(); }

  async function add(fileList) {
    const picked = await Promise.all([...fileList].map(async f => ({ name: f.webkitRelativePath || f.name, text: await f.text() })));
    let list = [];
    for (const f of picked) {   // a bundle made by Save bundle holds many packs in one file
      let b = null; if (/\.json$/i.test(f.name)) { try { b = JSON.parse(f.text); } catch (e) { b = null; } }
      if (b && Array.isArray(b.trackerPacks)) list = list.concat(b.trackerPacks); else list.push(f);
    }
    list = sort(list); if (!list.length) return window.TrackerApp.toast('No pack files in that selection (pack.js or .json).');
    await kv('readwrite', s => s.put(list, 'files'));
    location.reload();   // packs register once, in order, on a clean page
  }
  function bundle() {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ trackerPacks: files })], { type: 'application/json' }));
    a.download = 'tracker-packs.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function open() {
    const packs = C.packs(), probs = C.problems().filter(x => x.level === 'error');   // a broken entry is skipped, the rest of its pack loads
    $('dlgBody').innerHTML = `<div data-packs><h2>Content packs</h2>
      <p class="small muted">The site ships with the free SRD rules only. Packs you made from books you own stay on your device: load them here and they are kept in this browser, not uploaded anywhere. Only load pack files you trust, because a pack is a script.</p>
      <label class="button">Pick the packs folder (computer)<input type="file" id="pkDir" webkitdirectory multiple hidden></label>
      <label class="button">Pick pack files or a bundle<input type="file" id="pkFiles" accept=".js,.json" multiple hidden></label>
      <p class="small muted">On a computer, pick your <b>modules</b> folder, then tap Save bundle and send that one file to your phone. On the phone, pick the bundle.</p>
      ${packs.length ? `<h3>Loaded (${packs.length})</h3>${packs.map(p => `<p class="small"><b>${esc(p.name)}</b> <span class="muted">${esc(Object.entries(p.counts || {}).map(([k, v]) => `${v} ${k}`).join(', '))}</span></p>`).join('')}` : '<p>No packs loaded.</p>'}
      ${probs.length ? `<details><summary>Entries skipped by the checks (${probs.length})</summary>${probs.slice(0, 200).map(x => `<p class="small miss">${esc(x.pack)} · ${esc(x.type)} · ${esc(x.entry)}: ${esc(x.message)}</p>`).join('')}</details>` : ''}
      ${failed.length ? `<h3>Could not load</h3>${failed.map(f => `<p class="small miss">${esc(f)}</p>`).join('')}` : ''}
      <div class="row end gap">${files.length ? '<button class="ghost danger" data-pk="clear">Remove all</button><button data-pk="bundle">Save bundle</button>' : ''}<button class="ghost" data-pk="close">Close</button></div></div>`;
    $('dlg').showModal();
  }
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-pk]'); if (!b) return;
    if (b.dataset.pk === 'close') $('dlg').close();
    if (b.dataset.pk === 'bundle') bundle();
    if (b.dataset.pk === 'clear' && confirm('Remove all loaded packs from this browser? Heroes already made keep their sheets.')) kv('readwrite', s => s.delete('files')).then(() => location.reload());
  });
  document.addEventListener('change', ev => { if ((ev.target.id === 'pkDir' || ev.target.id === 'pkFiles') && ev.target.files.length) add(ev.target.files); });

  window.Packs = { open, count: () => C.packs().length };
  kv('readonly', s => s.get('files')).then(list => { if (list && list.length) apply(list); }).catch(() => { /* no storage (private mode): run without packs */ });
})();
