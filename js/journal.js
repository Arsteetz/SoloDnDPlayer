// =====================================================================
// JOURNAL: the adventure log by in-game day, with a Markdown export.
// ---------------------------------------------------------------------
// - Every log line carries its day and kind: <div class="log-entry" data-day="3" data-kind="mech|story">.
//   Lines the app writes (logMsg) are mechanics; lines the player types in the log are story.
//   Lines from before the journal existed have no day: they form one "Undated" entry.
// - P.journal = { day, days: { [day]: { date, title, location, links } } } is saved with the party
//   (localStorage 'soloDndParty' and Export Whole Party). day is the current in-game day (📅 in the log head).
// - Journal tab: pick a day, fill its header, edit, retype or move its lines, add story, export it as Markdown:
//   front matter (day, date, location, party as [[links]]), a title, story as plain text, mechanics in italics,
//   and [[links]] for the party, the foes of that day and the names in Links.
// Journal.today(), .tag(div, kind), .nextDay(), .setDay(n), .markdown(day), .exportDay(day), .render()
// =====================================================================
(function () {
  const J = () => {
    if (!P.journal || typeof P.journal !== 'object') P.journal = { day: 1, days: {} };
    const j = P.journal; j.day = Math.max(1, parseInt(j.day) || 1); if (!j.days || typeof j.days !== 'object') j.days = {};
    return j;
  };
  const dayInfo = d => { const j = J(); return (j.days[d] = j.days[d] && typeof j.days[d] === 'object' ? j.days[d] : {}); };
  const today = () => J().day;
  const log = () => $('log');
  const baseName = n => String(n || '').replace(/\s+\d+$/, '').trim();
  let shown = null;   // the day on the Journal tab: a number, or 'undated'

  // Tags a new log line. Mechanics lines also note the foes of the day, for [[links]] in the export.
  function tag(div, kind) {
    div.dataset.day = today(); div.dataset.kind = kind;
    if (kind === 'mech' && typeof S !== 'undefined' && S.enemies && S.enemies.length && typeof P !== 'undefined') {
      const info = dayInfo(today()), foes = new Set(info.foes || []);
      const n = foes.size; S.enemies.forEach(e => { const b = baseName(e.name); if (b) foes.add(b); });
      if (foes.size !== n) info.foes = [...foes];
    }
  }

  // --- typing in the log: what the player types is story, on today's day ---
  const blockAt = () => {
    const sel = window.getSelection(); if (!sel || !sel.rangeCount) return null;
    let n = sel.anchorNode; const l = log();
    while (n && n.parentNode !== l) n = n.parentNode;
    return n;
  };
  function wire() {
    const l = log(); if (!l || l.dataset.journal) return; l.dataset.journal = '1';
    l.addEventListener('input', e => {
      let b = blockAt(); if (!b) return;
      let fresh = false;
      if (b.nodeType === 3) {   // text typed straight into the log: put it in a line of its own
        const sel = window.getSelection(), off = sel.anchorOffset, div = document.createElement('div');
        div.className = 'log-entry'; l.insertBefore(div, b); div.appendChild(b);
        try { sel.collapse(b, Math.min(off, b.length)); } catch (err) {}
        b = div; fresh = true;
      }
      if (b.nodeType !== 1) return;
      if (!b.classList.contains('log-entry')) b.classList.add('log-entry');
      // a new line (Enter copies the line above, mechanics tag and all), an untagged one, or one that holds only what
      // was just typed becomes today's story; fixing a typo in a line keeps its kind and day
      const text = (b.textContent || '').trim();
      if (fresh || !b.dataset.kind || e.inputType === 'insertParagraph' || !text || (typeof e.data === 'string' && text === e.data.trim())) { b.dataset.kind = 'story'; b.dataset.day = today(); }
      if (visible()) renderSoon();
    });
  }

  // --- days ---
  function setDay(n) {
    const j = J(), d = Math.max(1, parseInt(n) || 1); if (d === j.day) return;
    j.day = d; drawDayBadge(); saveData(); if (visible()) { shown = d; render(); }
  }
  function nextDay() {
    setDay(today() + 1);
    logMsg(`📅 **Day ${today()} begins.**`);
  }
  function drawDayBadge() {
    const b = $('journalDayBadge'); if (b) { b.textContent = `Day ${today()}`; b.setAttribute('aria-label', `Day ${today()}. Start day ${today() + 1}`); }
    // UI-04: the Play log reads as the day's page, "Day 12: The drowned chapel"
    const t = $('logTitle'); if (t) { const info = (J().days || {})[today()] || {}; t.textContent = `Day ${today()}${info.title ? ': ' + info.title : ''}`; }
  }

  // --- reading the log ---
  function entries() {
    const l = log(); if (!l) return [];
    return [...l.childNodes].filter(n => (n.nodeType === 1 || n.nodeType === 3) && (n.textContent || '').trim()).map(n => {
      const el = n.nodeType === 1 ? n : null;
      const d = el && /^\d+$/.test(el.dataset.day || '') ? parseInt(el.dataset.day) : null;
      return { node: n, day: d, kind: el && el.dataset.kind === 'story' ? 'story' : el && el.dataset.kind === 'mech' ? 'mech' : (d === null ? 'story' : 'mech') };
    });
  }
  function days() {
    const set = new Set(entries().map(e => e.day === null ? 'undated' : e.day));
    set.add(today());
    return [...set].sort((a, b) => a === 'undated' ? -1 : b === 'undated' ? 1 : a - b);
  }
  // the text of a log line: <br> and lines inside it become new lines
  function textOf(n) {
    if (n.nodeType === 3) return n.textContent.trim();
    const c = n.cloneNode(true); c.querySelectorAll('br').forEach(b => b.replaceWith('\n'));
    c.querySelectorAll('div,p').forEach(x => x.prepend('\n'));
    return c.textContent.replace(/ /g, ' ').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // --- Markdown ---
  const reEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function linker(names) {
    const list = [...new Set(names.map(n => String(n || '').trim()).filter(n => n && n.length > 1))].sort((a, b) => b.length - a.length);
    if (!list.length) return s => s;
    const re = new RegExp(`(?<![\\w\\[|])(${list.map(reEsc).join('|')})(?:\\s(\\d+))?(?![\\w\\]])`, 'g');
    // text already inside [[...]] stays as it is
    return s => s.split(/(\[\[[^\]]*\]\])/).map((part, i) => i % 2 ? part : part.replace(re, (m, name, num) => num ? `[[${name}|${name} ${num}]]` : `[[${name}]]`)).join('');
  }
  const yamlStr = s => `"${String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  const partyNames = () => (typeof P !== 'undefined' && Array.isArray(P.members) ? P.members.map(m => typeof memberName === 'function' ? memberName(m) : '') : []).filter(n => n && n !== 'Unnamed');
  function markdown(day) {
    const und = day === 'undated', info = und ? {} : (J().days[day] || {});
    const list = entries().filter(e => und ? e.day === null : e.day === day);
    const extra = String(info.links || '').split(',').map(s => s.trim()).filter(Boolean);
    const party = partyNames();
    const link = linker([...party, ...(info.foes || []), ...extra]);
    const out = ['---'];
    if (!und) out.push(`day: ${day}`);
    out.push(`date: ${info.date ? yamlStr(info.date) : ''}`);
    out.push(`location: ${info.location && info.location.trim() ? yamlStr(`[[${info.location.trim()}]]`) : ''}`);
    out.push('party:'); party.forEach(n => out.push(`  - ${yamlStr(`[[${n}]]`)}`));
    out.push('---', '', `# ${und ? 'Undated' : `Day ${day}`}${info.title ? `: ${info.title}` : ''}`, '');
    // story lines are paragraphs; a run of mechanics lines is one paragraph of italic lines
    let run = [];
    const flush = () => { if (run.length) { out.push(run.join('  \n'), ''); run = []; } };
    list.forEach(e => {
      const t = textOf(e.node); if (!t) return;
      if (e.kind === 'story') { flush(); out.push(link(t), ''); }
      else t.split('\n').map(x => x.trim()).filter(Boolean).forEach(x => run.push(`*${link(x.replace(/\*/g, '\\*'))}*`));
    });
    flush();
    return out.join('\n').replace(/\n+$/, '\n');
  }
  const fileName = day => {
    const info = day === 'undated' ? {} : (J().days[day] || {});
    return `${day === 'undated' ? 'Undated' : `Day ${day}`}${info.title ? ` - ${info.title}` : ''}`.replace(/[\\/:*?"<>|]/g, '_') + '.md';
  };
  function exportDay(day) {
    const d = day === undefined ? (shown ?? today()) : day;
    downloadFile(fileName(d), markdown(d), 'text/markdown');
  }

  // --- the Journal tab ---
  const visible = () => { const t = $('tab-journal'); return !!t && t.classList.contains('active'); };
  let soon = null;
  const renderSoon = () => { if (soon) return; soon = setTimeout(() => { soon = null; if (visible()) render(true); }, 250); };
  let rows = [];
  function render(keepFocus) {
    const root = $('journalPane'); if (!root) return;
    const ds = days();
    if (shown === null || !ds.includes(shown)) shown = ds.includes(today()) ? today() : ds[ds.length - 1];
    const und = shown === 'undated', info = und ? {} : dayInfo(shown);
    const list = entries().filter(e => und ? e.day === null : e.day === shown);
    rows = list.map(e => e.node);
    // typing in the open day's fields or lines: only the preview changes, so the caret stays
    if (keepFocus && root.contains(document.activeElement) && document.activeElement.closest('.jr-entry, .jr-head')) { $('journalMd').value = markdown(shown); return; }
    const count = d => entries().filter(e => d === 'undated' ? e.day === null : e.day === d).length;
    // UI-08: left the days (a nav list, the open one aria-current), centre the day as one page, right the Markdown preview
    const links = String(info.links || '').split(',').map(x => x.trim()).filter(Boolean);
    const chip = (name, kind) => `<button type="button" class="jr-chip" onclick='Journal.unlink(${JSON.stringify(kind)}, ${esc(JSON.stringify(name))})' aria-label="Remove link to ${esc(name)}" title="Remove the link to ${esc(name)}">${esc(name)} <span aria-hidden="true">×</span></button>`;
    root.innerHTML = `
      <aside class="panel jr-days" aria-labelledby="jrDaysH">
        <h2 class="panel-title" id="jrDaysH">In-game days</h2>
        <button class="primary jr-next" onclick="Journal.nextDay()" title="New log lines go to the new day. Undo goes back.">Start day ${today() + 1}</button>
        <label class="muted jr-today">Today is day <input type="number" min="1" id="journalToday" value="${today()}" onchange="Journal.setDay(this.value)"></label>
        <nav aria-label="Days"><ol class="jr-daylist">${ds.slice().reverse().map(d => { const t = d !== 'undated' && (J().days[d] || {}).title; const n = count(d);
          return `<li><button class="jr-day${d === shown ? ' active' : ''}"${d === shown ? ' aria-current="page"' : ''} onclick="Journal.show(${d === 'undated' ? "'undated'" : d})"><span class="jr-dnum" aria-hidden="true">${d === 'undated' ? '–' : d}</span> <span class="jr-dtext"><span class="jr-dtitle">${d === 'undated' ? 'Undated' : `<span class="sr-only">Day ${d}: </span>${t ? esc(t) : 'No title yet'}`}${d === today() ? ' <span class="jr-todaymark">today</span>' : ''}</span> <span class="muted">${d === 'undated' ? 'Lines from before the journal, ' : ''}${n} line${n === 1 ? '' : 's'}</span></span></button></li>`; }).join('')}</ol></nav>
      </aside>
      <section class="panel jr-main" aria-labelledby="jrDayH">
        <h2 class="panel-title jr-dayno" id="jrDayH">${und ? 'Undated: the log from before the journal' : `Day ${shown}`}</h2>
        ${und ? '' : `<div class="jr-head">
          <label class="jr-title-l"><span class="sr-only">Title</span><input type="text" class="jr-title" value="${esc(info.title || '')}" oninput="Journal.field('title', this.value)" placeholder="Give this day a title"></label>
          <div class="jr-meta">
            <label>In-game date <input type="text" value="${esc(info.date || '')}" oninput="Journal.field('date', this.value)" placeholder="e.g. 12 Ches 1491 DR"></label>
            <label>At <input type="text" value="${esc(info.location || '')}" oninput="Journal.field('location', this.value)" placeholder="e.g. Triboar"></label>
          </div>
          <div class="jr-links" role="group" aria-label="Linked names">${partyNames().map(n => `<span class="jr-chip party" title="The party is always linked">${esc(n)}</span>`).join('')}${(info.foes || []).map(n => chip(n, 'foes')).join('')}${links.map(n => chip(n, 'links')).join('')}
            <input type="text" class="jr-addlink" aria-label="Add a name to link" placeholder="Add a name to link" onkeydown="if(event.key==='Enter'){event.preventDefault();Journal.addLink(this.value)}" onchange="Journal.addLink(this.value)"></div>
        </div>`}
        <p class="muted jr-hint">Click a line to edit it. Its tools show when you point at it or tab into it.</p>
        <ol class="jr-entries">${list.map((e, i) => `<li class="jr-row ${e.kind}">
            <div class="jr-entry" contenteditable="true" role="textbox" aria-multiline="true" aria-label="${e.kind === 'story' ? 'Story line' : 'Dice line'} ${i + 1}" oninput="Journal.edit(${i}, this)">${e.node.nodeType === 1 ? e.node.innerHTML : esc(e.node.textContent)}</div>
            <div class="jr-tools">
              <button class="mini-btn" onclick="Journal.kind(${i})" aria-label="${e.kind === 'story' ? `Make line ${i + 1} a dice line` : `Make line ${i + 1} a story line`}" title="${e.kind === 'story' ? 'Story: plain text in the export' : 'Dice line: italics in the export'}">${e.kind === 'story' ? 'Make it a dice line' : 'Make it a story line'}</button>
              <label class="jr-move">Move to day <input type="number" min="1" aria-label="Move line ${i + 1} to day" value="${e.day ?? ''}" placeholder="day" onchange="Journal.move(${i}, this.value)"></label>
              <button class="mini-btn ghost" onclick="Journal.remove(${i})" title="Delete this line from the log (Undo brings it back)" aria-label="Delete line ${i + 1}">Delete</button>
            </div>
          </li>`).join('') || '<li class="muted">Nothing on this day yet.</li>'}</ol>
        ${und ? '' : `<div class="jr-add"><label class="sr-only" for="journalStory">Add a story line</label><textarea id="journalStory" rows="2" placeholder="Add a story line…"></textarea><button onclick="Journal.addStory()">Add story line</button></div>`}
      </section>
      <aside class="panel jr-export" aria-labelledby="jrMdH">
        <h2 class="panel-title" id="jrMdH">Export this day</h2>
        <p class="muted jr-hint">Markdown with links, ready for Obsidian or any notes app.</p>
        <textarea id="journalMd" aria-label="This day as Markdown" class="jr-md" readonly>${esc(markdown(shown))}</textarea>
        <button class="primary jr-dl" onclick="Journal.exportDay()" title="${esc(fileName(shown))}">Download Markdown</button>
      </aside>`;
  }
  // The linked names (UI-08): a chip removes its name; the box adds one to the day's Links
  function unlink(kind, name) {
    if (shown === 'undated') return; const info = dayInfo(shown);
    if (kind === 'foes') info.foes = (info.foes || []).filter(n => n !== name);
    else info.links = String(info.links || '').split(',').map(x => x.trim()).filter(x => x && x !== name).join(', ');
    saveData(); render(); const box = document.querySelector('#journalPane .jr-addlink'); if (box) box.focus();
  }
  function addLink(v) {
    const name = String(v || '').trim(); if (!name || shown === 'undated') return; const info = dayInfo(shown);
    const have = String(info.links || '').split(',').map(x => x.trim()).filter(Boolean);
    if (!have.includes(name)) { have.push(name); info.links = have.join(', '); saveData(); }
    render(); const box = document.querySelector('#journalPane .jr-addlink'); if (box) box.focus();
  }
  function show(d) { shown = d === 'undated' ? 'undated' : parseInt(d); render(); }
  function field(k, v) { if (shown === 'undated') return; dayInfo(shown)[k] = v; saveData(); renderSoon(); if (k === 'title') drawDayBadge(); }
  function edit(i, el) {
    const n = rows[i]; if (!n) return;
    if (n.nodeType === 3) n.textContent = el.textContent; else n.innerHTML = sanitizeLogHtml(el.innerHTML);
    saveData(); renderSoon();
  }
  function upgrade(i) {   // a bare text line of an old log becomes a line of its own
    let n = rows[i]; if (!n) return null;
    if (n.nodeType === 3) { const d = document.createElement('div'); d.className = 'log-entry'; n.parentNode.insertBefore(d, n); d.appendChild(n); rows[i] = n = d; }
    return n;
  }
  // After a redraw the keyboard focus goes back to the same place: the line's tool, or the line that took its place (UI-08)
  function refocus(i, sel) {
    const kb = document.activeElement && document.activeElement !== document.body && $('journalPane').contains(document.activeElement);
    render(); if (!kb) return;
    const rowsEl = document.querySelectorAll('#journalPane .jr-row'), row = rowsEl[Math.min(i, rowsEl.length - 1)];
    const t = row ? (sel && row.querySelector(sel)) || row.querySelector('.jr-entry') : $('journalStory');
    if (t) t.focus({ preventScroll: false });
  }
  function kind(i) { const n = upgrade(i); if (!n) return; const was = entries().find(e => e.node === n); n.dataset.kind = was && was.kind === 'story' ? 'mech' : 'story'; saveData(); refocus(i, '.jr-tools button'); }
  function move(i, v) { const n = upgrade(i); if (!n) return; const d = parseInt(v); if (d >= 1) { if (!n.dataset.kind) n.dataset.kind = 'story'; n.dataset.day = d; } else delete n.dataset.day; saveData(); refocus(i); if (typeof announce === 'function' && d >= 1 && d !== shown) announce(`Moved to day ${d}.`); }
  function remove(i) { const n = rows[i]; if (!n) return; n.remove(); saveData(); refocus(i); if (typeof announce === 'function') announce('Line deleted. Undo brings it back.'); }
  function addStory() {
    const t = ($('journalStory') || {}).value; if (!t || !t.trim()) return;
    const div = document.createElement('div'); div.className = 'log-entry'; div.innerHTML = esc(t.trim()).replace(/\n/g, '<br>');
    div.dataset.kind = 'story'; div.dataset.day = shown === 'undated' ? today() : shown;
    // a story line for an earlier day goes after that day's last line, so the log stays in order
    const last = entries().filter(e => e.day !== null && e.day <= parseInt(div.dataset.day)).pop();
    const l = log(); if (last && last.node.nextSibling) l.insertBefore(div, last.node.nextSibling); else l.appendChild(div);
    saveData(); render();
  }

  window.Journal = { today, tag, nextDay, setDay, markdown, exportDay, render, show, field, edit, kind, move, remove, addStory, days, entries, drawDayBadge, unlink, addLink };

  document.addEventListener('DOMContentLoaded', () => { wire(); drawDayBadge(); });
  // opening the Journal tab shows the current day
  const showTab0 = window.showTab;
  if (typeof showTab0 === 'function') window.showTab = function (name) { const r = showTab0.apply(this, arguments); if (name === 'journal') { shown = null; render(); } return r; };
})();
