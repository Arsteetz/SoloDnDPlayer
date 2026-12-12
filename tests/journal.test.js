// The journal by in-game day and its Markdown export (js/journal.js). Run: node tests/journal.test.js
//   1. log lines carry their day and kind; Next day      2. typed lines are story, typo fixes keep their kind
//   3. an old log (no days) is one Undated entry and loads unchanged      4. the Journal tab: header, edit, move, kind, add story
//   5. the Markdown: front matter, [[links]], plain story, italic mechanics      6. saves: reload, Export Whole Party and back
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  // ---------- 1 ----------
  let r = await ev(async () => {
    $('charName').value = 'Vex'; renderPlay(); saveNow();
    $('log').innerHTML = '';
    logMsg('⚔️ **Attack** hits for 7'); const a = $('log').lastElementChild;
    Journal.nextDay(); const c = $('log').lastElementChild;
    logMsg('🎲 A roll'); const d = $('log').lastElementChild;
    await settled();
    return { a: [a.dataset.day, a.dataset.kind], c: [c.dataset.day, c.textContent], d: [d.dataset.day, d.dataset.kind], today: Journal.today(), badge: $('journalDayBadge').textContent, saved: JSON.parse(localStorage.getItem('soloDndParty')).journal.day };
  });
  ok(r.a.join() === '1,mech', 'an app line is mechanics on day 1', r.a);
  ok(r.c[0] === '2' && /Day 2 begins/.test(r.c[1]), 'Next day starts day 2 with a line', r.c);
  ok(r.d.join() === '2,mech' && r.today === 2 && r.badge === 'Day 2' && r.saved === 2, 'new lines go to day 2; the badge and the save say so', r);

  // ---------- 2: typing in the log ----------
  r = await ev(async () => {
    const l = $('log'); l.focus();
    const sel = getSelection(); sel.selectAllChildren(l); sel.collapseToEnd();
    document.execCommand('insertParagraph'); document.execCommand('insertText', false, 'We climb the tower stairs.');
    const typed = [...l.children].find(x => /tower stairs/.test(x.textContent));
    // a typo fix in an app line keeps it mechanics
    const mech = [...l.children].find(x => /A roll/.test(x.textContent));
    sel.collapse(mech.firstChild, mech.firstChild.length); document.execCommand('insertText', false, 's');
    // text typed into an empty log gets a line of its own
    await settled();
    return { typed: typed ? [typed.dataset.day, typed.dataset.kind, typed.className] : null, mech: [mech.dataset.kind, mech.textContent] };
  });
  ok(r.typed && r.typed.join() === '2,story,log-entry', 'a line typed in the log is story on today', r.typed);
  ok(r.mech[0] === 'mech' && /rolls$/.test(r.mech[1]), 'fixing a typo in an app line keeps it mechanics', r.mech);
  r = await ev(async () => {
    const l = $('log'); const keep = l.innerHTML; l.innerHTML = ''; l.focus();
    document.execCommand('insertText', false, 'Fresh start');
    await settled(); const out = [...l.childNodes].map(x => x.nodeType === 1 ? `${x.className}:${x.dataset.kind}:${x.textContent}` : 'TEXT'); l.innerHTML = keep; return out;
  });
  ok(r.length === 1 && r[0] === 'log-entry:story:Fresh start', 'text typed straight into an empty log becomes a story line', r);

  // ---------- 3: an old log ----------
  r = await ev(async () => {
    const old = '<div class="log-entry">Old line one</div><div class="log-entry"><strong>Old</strong> line two</div>Loose text';
    saveNow(); const now = $('log').innerHTML;
    localStorage.setItem('soloDndLog', old + now);
  });
  await p.reload(); await settled(p);
  r = await ev(() => ({ days: Journal.days(), und: Journal.markdown('undated'), html: $('log').innerHTML.slice(0, 120), today: Journal.today() }));
  ok(r.days[0] === 'undated' && r.days.includes(1) && r.days.includes(2), 'an old log shows as Undated, before the dated days', r.days);
  ok(/# Undated/.test(r.und) && /Old line one\n\n\*\*Old\*\* line two|Old line one\n\nOld line two/.test(r.und) && /Loose text/.test(r.und), 'the undated entry has every old line, as story', r.und);
  ok(r.html.startsWith('<div class="log-entry">Old line one</div>'), 'the old log loads unchanged', r.html);
  ok(r.today === 2, 'the current day survives a reload', r.today);

  // ---------- 4: the Journal tab ----------
  r = await ev(async () => {
    showTab('journal'); await settled();
    const out = { title: document.querySelector('#journalPane .jr-main .panel-title').textContent, rows: document.querySelectorAll('.jr-row').length };
    Journal.field('title', 'The tower fight'); Journal.field('date', '12 Ches 1491 DR'); Journal.field('location', 'Triboar'); Journal.field('links', 'Zephyros, Lion');
    await settled();
    Journal.show(2); await settled();
    const rows = [...document.querySelectorAll('.jr-row')];
    // edit a line in the journal: the log changes
    const i = rows.findIndex(x => /tower stairs/.test(x.textContent));
    const ed = rows[i].querySelector('.jr-entry'); ed.textContent = 'We climb the tower stairs with the Lion.'; ed.dispatchEvent(new Event('input'));
    out.edited = [...$('log').children].some(x => x.textContent === 'We climb the tower stairs with the Lion.');
    // switch a line's kind, move a line to day 1
    const j = [...document.querySelectorAll('.jr-row')].findIndex(x => /rolls/.test(x.textContent)); Journal.kind(j);
    out.kind = [...$('log').children].find(x => /rolls/.test(x.textContent)).dataset.kind;
    const k = [...document.querySelectorAll('.jr-row')].findIndex(x => /rolls/.test(x.textContent)); Journal.move(k, 1);
    out.moved = [...$('log').children].find(x => /rolls/.test(x.textContent)).dataset.day;
    // add a story line to day 1: it goes after day 1's lines, not at the end of the log
    Journal.show(1); await settled(); $('journalStory').value = 'Back at camp.'; Journal.addStory();
    const kids = [...$('log').children], at = kids.findIndex(x => x.textContent === 'Back at camp.');
    out.added = [kids[at].dataset.day, kids[at].dataset.kind, kids[at + 1] ? kids[at + 1].dataset.day : 'end'];
    out.daylist = [...document.querySelectorAll('.jr-day')].map(x => x.textContent.replace(/\s+/g, ' ').trim());
    await settled();
    return out;
  });
  ok(r.rows === 3 && /Day 2/.test(r.title), 'the Journal tab opens on today', r);
  ok(r.edited, 'editing a line in the Journal changes the log', r.edited);
  ok(r.kind === 'story' && r.moved === '1', 'a line can be retyped (mechanics/story) and moved to another day', [r.kind, r.moved]);
  ok(r.added.join() === '1,story,2', 'a story line added to day 1 goes after day 1, before day 2', r.added);
  ok(r.daylist.some(x => /^2 Day 2: The tower fight today \d+ lines?$/.test(x)) && /^– Undated/.test(r.daylist[r.daylist.length - 1]), 'the day list shows titles and today, newest first', r.daylist);

  // ---------- 5: the Markdown ----------
  r = await ev(async () => {
    addAlly(); applyCharData({ version: 3, name: 'Zephyros', level: '5', className: 'Wizard' }, { keepShared: true }); saveNow(); switchMember('pc-1', true);
    $('newEnemyName').value = 'Cultist'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy();
    logMsg(`${S.enemies[1].name} hits Vex for 4 (*2 + 2*).`);
    logMsg('Vex hits Cultist for 5.');
    return { md: Journal.markdown(2), names: S.enemies.map(e => e.name) };
  });
  const md = r.md;
  ok(md.startsWith('---\nday: 2\ndate: "12 Ches 1491 DR"\nlocation: "[[Triboar]]"\nparty:\n  - "[[Vex]]"\n  - "[[Zephyros]]"\n---\n\n# Day 2: The tower fight\n'), 'front matter and title', md.slice(0, 200));
  ok(/\n\*📅 \*\*Day 2 begins.\*\*\*\n|\n\*📅 Day 2 begins.\*/.test(md), 'mechanics lines are italic', md);
  ok(/\nWe climb the tower stairs with the \[\[Lion\]\]\.\n/.test(md), 'story is plain text, with names from Links linked', md);
  ok(/\*\[\[Cultist\|Cultist 2\]\] hits \[\[Vex\]\] for 4 \(\\\*2 \+ 2\\\*\)\.\*/.test(md) || /\[\[Cultist\|Cultist 2\]\] hits \[\[Vex\]\]/.test(md), 'foes and the party are [[links]]; a numbered foe links to its kind', r);
  ok(/\[\[Vex\]\] hits \[\[Cultist\]\] for 5/.test(md), 'a foe without a number links by name', md);
  ok(!/\[\[\[\[/.test(md), 'no double links', md);
  ok(/  \n\*/.test(md), 'a run of mechanics lines keeps one line per log line', md);
  r = await ev(() => Journal.markdown(1));
  ok(/^---\nday: 1\ndate: \nlocation: \n/.test(r) && /# Day 1\n/.test(r) && /\*⚔️ Attack hits for 7\*/.test(r) && /Back at camp\./.test(r), 'a day with no header still exports', r);

  // the download
  const dl = fs.mkdtempSync(path.join(os.tmpdir(), 'jr-'));
  const cdp = await p.target().createCDPSession(); await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  await ev(() => { Journal.show(2); Journal.exportDay(); });
  for (let k = 0; k < 50 && !fs.readdirSync(dl).some(f => f.endsWith('.md')); k++) await new Promise(res => setTimeout(res, 100));
  const file = fs.readdirSync(dl).find(f => f.endsWith('.md'));
  ok(file === 'Day 2 - The tower fight.md' && fs.readFileSync(path.join(dl, file), 'utf8') === md.replace(/\n$/, '') + '\n', 'Export downloads the day as a .md file', file);

  // ---------- 6: saves ----------
  r = await ev(() => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); });
  ok(r.journal && r.journal.day === 2 && r.journal.days[2].title === 'The tower fight' && /data-day="2"/.test(r.shared.log), 'Export Whole Party holds the journal and the days of the log', r.journal);
  await ev(() => { saveNow(); localStorage.clear(); });
  await p.reload(); await settled(p);
  r = await ev(async party => { importPartyData(party, 'x.json'); await settled(); return { day: Journal.today(), title: (P.journal.days[2] || {}).title, md: Journal.markdown(2), badge: $('journalDayBadge').textContent }; }, r);
  ok(r.day === 2 && r.title === 'The tower fight' && r.badge === 'Day 2' && /\[\[Cultist\|Cultist 2\]\]/.test(r.md), 'Import Whole Party brings the journal back', r);
  r = await ev(async () => { const old = { version: 1, activeId: 'pc-1', members: [{ id: 'pc-1', control: 'player', data: { version: 3, name: 'Old' } }], shared: { log: '<div class="log-entry">old file</div>' } };
    importPartyData(old, 'old.json'); await settled(); return { day: Journal.today(), days: Journal.days(), badge: $('journalDayBadge').textContent }; });
  ok(r.day === 1 && r.days[0] === 'undated' && r.badge === 'Day 1', 'an old party file (no journal) loads on day 1 with its log undated', r);
  // the sanitizer keeps only safe day/kind values
  r = await ev(() => sanitizeLogHtml('<div class="log-entry" data-day="3" data-kind="story" onclick="x()">a</div><div class="log-entry" data-day="x" data-kind="evil">b</div><span data-day="4">c</span>'));
  ok(r === '<div class="log-entry" data-day="3" data-kind="story">a</div><div class="log-entry">b</div><span>c</span>', 'the log sanitizer keeps a valid day and kind only', r);

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
