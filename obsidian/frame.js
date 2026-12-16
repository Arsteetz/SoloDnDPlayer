// Runs first inside the plugin's frame, before the tracker's scripts. The tracker is the same page as the website;
// this points its saves at the vault (the plugin's data.json, so they sync with the vault), turns its downloads
// (journal Markdown, hero and campaign backups) into vault files, and gives it a typed-answer box (Electron has no prompt()).
(() => {
  const host = window.frameElement && window.frameElement.dndHost; if (!host) return;
  const data = host.store, has = k => Object.prototype.hasOwnProperty.call(data, k);
  const store = {
    getItem: k => has(k) ? data[k] : null,
    setItem: (k, v) => { data[k] = String(v); host.changed(); },
    removeItem: k => { delete data[k]; host.changed(); },
    clear: () => { Object.keys(data).forEach(k => delete data[k]); host.changed(); },
    key: i => Object.keys(data)[i] ?? null,
    get length() { return Object.keys(data).length; }
  };
  Object.defineProperty(window, 'localStorage', { value: store, configurable: true });

  const blobs = new Map(), mk = URL.createObjectURL.bind(URL), click = HTMLAnchorElement.prototype.click;
  URL.createObjectURL = b => { const u = mk(b); if (b instanceof Blob) blobs.set(u, b); return u; };
  HTMLAnchorElement.prototype.click = function () {
    const b = this.download && blobs.get(this.href); if (!b) return click.call(this);
    const name = this.download; b.text().then(t => host.save(name, t));
  };

  window.trackerAsk = (msg, done) => {
    const d = document.createElement('dialog');
    d.innerHTML = '<form method="dialog"><p style="white-space:pre-line;margin:0 0 12px"></p><input style="width:100%" autocomplete="off">'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button value="ok" class="primary">OK</button><button value="">Cancel</button></div></form>';
    d.querySelector('p').textContent = msg;
    d.addEventListener('close', () => { const v = d.returnValue === 'ok' ? d.querySelector('input').value : null; d.remove(); done(v); });
    document.body.appendChild(d); d.showModal(); d.querySelector('input').focus();
  };
})();
