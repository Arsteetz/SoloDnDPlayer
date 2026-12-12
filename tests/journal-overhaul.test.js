// The Journal restyle (UI overhaul phase 5, UI-08). Run: node tests/journal-overhaul.test.js
//   1. three columns: the day list (nav, newest first, the open day marked), the day, the Markdown
//   2. the header Day badge starts the next day with no pop-up, and Undo takes it back
//   3. linked names: add one, remove one (names with quotes too), and the Markdown follows
//   4. line tools: keyboard focus stays on the line's tool after a change; tools can be reached by Tab
//   5. every control has a name; a phone-width screen does not scroll sideways
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = []; let dialogs = 0;
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { dialogs++; d.accept(); });
  await p.setViewport({ width: 1600, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  // ---------- 1: the three columns ----------
  let r = await ev(async () => {
    $('charName').value = 'Vex'; renderPlay(); saveNow();
    logMsg('🎲 A roll on day one');
    Journal.nextDay(); logMsg('🎲 A roll on day two');
    showTab('journal'); await settled();
    const pane = $('journalPane'), cols = [...pane.children].map(x => x.className);
    const days = [...pane.querySelectorAll('nav[aria-label="Days"] .jr-day')];
    const box = s => pane.querySelector(s).getBoundingClientRect();
    return { cols, days: days.map(x => x.textContent.replace(/\s+/g, ' ').trim()), cur: days.map(x => x.getAttribute('aria-current')),
      h: $('jrDayH').textContent, side: box('.jr-days').right <= box('.jr-main').left + 1 && box('.jr-main').right <= box('.jr-export').left + 1 };
  });
  ok(r.cols.length === 3 && /jr-days/.test(r.cols[0]) && /jr-main/.test(r.cols[1]) && /jr-export/.test(r.cols[2]) && r.side, 'days, the day and the export sit side by side', r);
  ok(/^2 Day 2: No title yet today \d+ lines?$/.test(r.days[0]) && /^1 Day 1/.test(r.days[1]), 'the day list is newest first and names each day', r.days);
  ok(r.cur[0] === 'page' && r.cur[1] === null && r.h === 'Day 2', 'the open day is marked aria-current', r.cur);

  // ---------- 2: the Day badge ----------
  r = await ev(async () => {
    saveNow(); await settled(); Undo.flush(); const before = Journal.today(); $('journalDayBadge').click(); await settled(); saveNow(); Undo.flush();   // copies taken now, not when the browser is idle
    const after = Journal.today(), label = $('journalDayBadge').getAttribute('aria-label');
    return { before, after, label };
  });
  await Promise.all([p.waitForNavigation(), ev(() => { Undo.undo(); })]).catch(() => {});   // Undo reloads the page
  await settled(p); await new Promise(res => setTimeout(res, 700)); await settled(p); r.undone = await ev(() => Journal.today());
  ok(r.before === 2 && r.after === 3 && dialogs === 0, 'the Day badge starts the next day with no pop-up', r);
  ok(r.label === 'Day 3. Start day 4', 'the Day badge says what it does', r.label);
  ok(r.undone === 2, 'Undo takes the new day back', r.undone);

  // ---------- 3: linked names ----------
  r = await ev(async () => {
    showTab('journal'); await settled();
    $('journalStory').value = "We reach Old Mag's Tower at dusk."; Journal.addStory(); await settled();
    const box = () => document.querySelector('#journalPane .jr-addlink');
    box().value = "Old Mag's Tower"; box().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await settled();
    const chips = () => [...document.querySelectorAll('#journalPane .jr-chip')].map(x => x.getAttribute('aria-label') || 'party:' + x.textContent.trim());
    const added = chips(), md1 = $('journalMd').value, focusAfterAdd = document.activeElement === box();
    document.querySelector(`#journalPane .jr-chip[aria-label="Remove link to Old Mag's Tower"]`).click(); await settled();
    return { added, md1, removed: chips(), md2: $('journalMd').value, focusAfterAdd, focusAfterRemove: document.activeElement === box() };
  });
  ok(r.added.includes('party:Vex') && r.added.includes("Remove link to Old Mag's Tower"), 'a typed name becomes a chip next to the party', r.added);
  ok(/We reach \[\[Old Mag's Tower\]\] at dusk/.test(r.md1) && /We reach Old Mag's Tower at dusk/.test(r.md2), 'the Markdown links the name, and stops when the chip is removed', [r.md1.slice(0, 200), r.md2.slice(0, 200)]);
  ok(!r.removed.some(x => /Old Mag/.test(x)) && r.focusAfterAdd && r.focusAfterRemove, 'removing a chip keeps focus in the names box', r);

  // ---------- 4: the line tools ----------
  r = await ev(async () => {
    const row = () => document.querySelectorAll('#journalPane .jr-row')[1];
    const kindBtn = () => row().querySelector('.jr-tools button');
    const op0 = getComputedStyle(row().querySelector('.jr-tools')).opacity;
    kindBtn().focus(); await new Promise(res => setTimeout(res, 300)); const op1 = getComputedStyle(row().querySelector('.jr-tools')).opacity;
    const was = kindBtn().getAttribute('aria-label'); kindBtn().click(); await settled();
    const now = kindBtn().getAttribute('aria-label'), stays = document.activeElement === kindBtn();
    const lines = document.querySelectorAll('#journalPane .jr-row').length;
    row().querySelector('.jr-tools button.ghost').focus(); row().querySelector('.jr-tools button.ghost').click(); await settled();
    const after = document.querySelectorAll('#journalPane .jr-row').length, onLine = !!document.activeElement.closest('#journalPane .jr-row, #journalPane .jr-add');
    return { op0, op1, was, now, stays, lines, after, onLine };
  });
  ok(r.op0 === '0' && r.op1 === '1', 'a line\'s tools hide until pointed at or tabbed into, and Tab can reach them', r);
  ok(r.was === 'Make line 2 a story line' && r.now === 'Make line 2 a dice line' && r.stays, 'changing a line\'s kind keeps focus on its button', r);
  ok(r.after === r.lines - 1 && r.onLine, 'deleting a line keeps focus in the list', r);

  // ---------- 5: names and narrow screens ----------
  r = await ev(() => [...document.querySelectorAll('#journalPane :is(input, textarea, button, [contenteditable="true"])')]
    .filter(el => !(el.getAttribute('aria-label') || (el.labels && el.labels.length) || (el.tagName === 'BUTTON' && el.textContent.trim())))
    .map(el => el.outerHTML.slice(0, 80)));
  ok(r.length === 0, 'every Journal control has a name', r);
  await p.setViewport({ width: 420, height: 900 }); await settled(p); await new Promise(res => setTimeout(res, 300));   // the tools fade in
  r = await ev(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, op: getComputedStyle(document.querySelector('#journalPane .jr-tools')).opacity }));
  ok(r.sw <= r.cw && r.op === '1', 'on a phone the Journal fits the width and the tools always show', r);

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
