// Content packs: extra classes, subclasses, species, backgrounds, feats, spells and monsters in the format of
// engine/content.js. Packs made from books you own are NOT part of this site: you load the files from your own
// device, and they are kept in this browser only (IndexedDB), never uploaded.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const C = window.SRDEngine.content;
  let files = [], failed = [], off = new Set(), made = {};   // files: [{ name, text }] in load order; off: file names the user turned off; made: file name -> packs it registered

  const db = () => new Promise((ok, no) => { const r = indexedDB.open('trackerPacks', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const kv = (mode, fn) => db().then(d => new Promise((ok, no) => { const t = d.transaction('kv', mode), q = fn(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = () => no(t.error); }));

  // A pack file is a .json pack, or a script that calls SRDEngine.content.register. Every file is read into its packs first,
  // then they load in whatever order works (C.registerAll): no load-order file. One broken file doesn't stop the rest.
  function read(f) {
    const got = [];
    try {
      const j = /\.json$/i.test(f.name) ? JSON.parse(f.text) : null;
      if (j && j.spellClasses && !j.id) got.patch = j.spellClasses;   // an older bundle's last file: which classes' lists existing spells are on
      else if (j) got.push(j);
      else { const reg = C.register; C.register = p => { got.push(p); return { id: p && p.id, counts: {}, problems: [] }; };
        try { (0, eval)(f.text); } finally { C.register = reg; } }   // the user's own pack file, picked by them on this device
    } catch (e) { failed.push(`${f.name}: ${e.message}`); }
    return got;
  }
  // One row per source (book) in the bundle; the spell-list patch is not a source and always loads.
  const isSource = f => !/(^|\/)spell-classes\.json$/.test(f.name);
  function label(f) {
    if (made[f.name] && made[f.name].length) return made[f.name].map(p => p.name).join(', ');
    if (/\.json$/i.test(f.name)) { try { return JSON.parse(f.text).name || f.name; } catch (e) { return f.name; } }
    const m = f.text.match(/\bid:\s*(['"])[^'"]+\1,\s*name:\s*(['"`])((?:(?!\2).)+)\2/);   // a .js pack that is turned off was never run: read its name from the source
    return m ? m[3] : f.name;
  }
  const sort = list => list.filter(f => !/\.test\.js$/.test(f.name) && /(pack\.js|\.json)$/i.test(f.name));   // a packs.js load-order file from an older folder is not a pack: left out
  function apply(list) {
    files = list; failed = [];
    const got = files.filter(f => !off.has(f.name)).map(f => [f, read(f)]);
    C.registerAll(got.flatMap(([, ps]) => ps));
    got.forEach(([f, ps]) => { const ids = ps.map(p => p && p.id); made[f.name] = C.packs().filter(p => ids.includes(p.id)); const bad = C.problems().find(x => ids.includes(x.pack) && x.type === 'pack' && x.level === 'error'); if (bad) failed.push(`${f.name}: ${bad.message}`); });
    got.forEach(([, ps]) => Object.entries(ps.patch || {}).forEach(([k, v]) => { const sp = window.SRDEngine.SPELLS[k]; if (sp && Array.isArray(v)) sp.classes = v.map(String); }));
    if (window.TrackerApp) window.TrackerApp.render();
  }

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
    const srcs = files.filter(isSource), mine = new Set(Object.values(made).flat().map(p => p.id)), others = C.packs().filter(p => !mine.has(p.id));
    const packs = C.packs(), probs = C.problems().filter(x => x.level === 'error');   // a broken entry is skipped, the rest of its pack loads
    $('dlgBody').innerHTML = `<div data-packs><h2>Content packs</h2>
      <p class="small muted">The site ships with the free SRD rules only. Packs you made from books you own stay on your device: load them here and they are kept in this browser, not uploaded anywhere. Only load pack files you trust, because a pack is a script.</p>
      <label class="button">Pick the packs folder (computer)<input type="file" id="pkDir" webkitdirectory multiple hidden></label>
      <label class="button">Pick pack files or a bundle<input type="file" id="pkFiles" accept=".js,.json" multiple hidden></label>
      <p class="small muted">Each source is one file. To add one, put its file in your packs folder and pick the folder again (or pick the files): nothing else to edit, and the order doesn't matter. For a phone, tap Save bundle on a computer and pick that one file on the phone.</p>
      ${srcs.length ? `<h3>Sources (${srcs.filter(f => !off.has(f.name)).length} of ${srcs.length} on)</h3>
        <p class="small muted">Untick a book to leave it out of the creator and the lists. Heroes already made keep their sheets.</p>
        <div class="row gap"><button class="ghost" data-pk="all">All on</button><button class="ghost" data-pk="none">All off</button></div>
        ${srcs.map(f => `<label class="small" style="display:block"><input type="checkbox" data-src="${esc(f.name)}"${off.has(f.name) ? '' : ' checked'}> <b>${esc(label(f))}</b> <span class="muted">${esc(off.has(f.name) ? 'off' : (made[f.name] || []).map(p => Object.entries(p.counts || {}).map(([k, v]) => `${v} ${k}`).join(', ')).join('; '))}</span></label>`).join('')}
        <div class="row end gap"><button data-pk="apply">Save and reload</button></div>` : ''}
      ${others.length ? `<h3>Other packs (${others.length})</h3>${others.map(p => `<p class="small"><b>${esc(p.name)}</b> <span class="muted">${esc(Object.entries(p.counts || {}).map(([k, v]) => `${v} ${k}`).join(', '))}</span></p>`).join('')}` : ''}
      ${!packs.length && !srcs.length ? '<p>No packs loaded.</p>' : ''}
      ${probs.length ? `<details><summary>Entries skipped by the checks (${probs.length})</summary>${probs.slice(0, 200).map(x => `<p class="small miss">${esc(x.pack)} · ${esc(x.type)} · ${esc(x.entry)}: ${esc(x.message)}</p>`).join('')}</details>` : ''}
      ${failed.length ? `<h3>Could not load</h3>${failed.map(f => `<p class="small miss">${esc(f)}</p>`).join('')}` : ''}
      <div class="row end gap">${files.length ? '<button class="ghost danger" data-pk="clear">Remove all</button><button data-pk="bundle">Save bundle</button>' : ''}<button class="ghost" data-pk="close">Close</button></div></div>`;
    $('dlg').showModal();
  }
  document.addEventListener('click', ev => {
    const b = ev.target.closest('[data-pk]'); if (!b) return;
    if (b.dataset.pk === 'close') $('dlg').close();
    if (b.dataset.pk === 'bundle') bundle();
    if (b.dataset.pk === 'all' || b.dataset.pk === 'none') document.querySelectorAll('[data-src]').forEach(x => { x.checked = b.dataset.pk === 'all'; });
    if (b.dataset.pk === 'apply') { const o = [...document.querySelectorAll('[data-src]')].filter(x => !x.checked).map(x => x.dataset.src); kv('readwrite', s => s.put(o, 'off')).then(() => location.reload()); }
    if (b.dataset.pk === 'clear' && confirm('Remove all loaded packs from this browser? Heroes already made keep their sheets.')) kv('readwrite', s => { s.delete('off'); return s.delete('files'); }).then(() => location.reload());
  });
  document.addEventListener('change', ev => { if ((ev.target.id === 'pkDir' || ev.target.id === 'pkFiles') && ev.target.files.length) add(ev.target.files); });

  window.Packs = { open, count: () => C.packs().length };
  // the off list is kept by file name, so a rebuilt bundle keeps the same books off
  Promise.all([kv('readonly', s => s.get('files')), kv('readonly', s => s.get('off'))]).then(([list, o]) => { off = new Set(o || []); if (list && list.length) apply(list); }).catch(() => { /* no storage (private mode): run without packs */ });
})();
