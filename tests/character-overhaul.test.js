// UI and Accessibility Overhaul, Phase 4: the Character tab (UI-06) and the character builder (A11Y-04, NP-05).
// Run: node tests/character-overhaul.test.js [app folder]
//   1. identity band (initials, level, proficiency), summary strip, sub-tabs Sheet / Spells / Inventory / Story and notes
//      as an ARIA tablist with arrow keys; the old "spells" and "inventory" tab names open their sub-tab; the sub-tab is remembered
//   2. Level up… asks first, then raises the level by one
//   3. skills are real buttons named "Roll Athletics, plus 5"; their boxes and the save boxes have names; feature dots are a named group
//   4. the armor box sits in the Armor and senses panel
//   5. the builder is a modal dialog: title, steps nav with aria-current, cards with aria-pressed, focus on the step heading,
//      Tab stays inside, focus goes back to New character on close
//   6. after Create the questions are numbered "Choice 1", "Choice 2" and open with the focus on the dialog, not an option
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1440, height: 900 });
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(fn).catch(() => false)) return true; await new Promise(r => setTimeout(r, 100)); } return false; };
  const drain = async () => { for (let i = 0; i < 20; i++) { await settled(p); const open = await ev(() => { if ($('modalOverlay').style.display !== 'flex') return false; const s = document.querySelector('#modalContent .modal-skip, #btnSkipSkills') || document.querySelector('#modalContent .modal-choice-btn') || document.querySelector('#modalContent button'); if (s) s.click(); return true; }); if (!open) { await new Promise(r => setTimeout(r, 150)); if (await ev(() => $('modalOverlay').style.display !== 'flex')) return; } } };   // answer whatever the feature sync asks
  const active = () => ev(() => { const a = document.activeElement; return a === document.body ? 'body' : (a.id || a.tagName) + ' ' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 40); });

  await p.goto(`file://${ROOT}/index.html`); await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/index.html`); await settled(p);
  await ev(() => { $('charName').value = 'Aldric Vane'; $('charClass').value = 'Fighter'; handleClassChange(); });
  await drain(); await ev(() => { $('statStr').value = 16; refreshSheet(); showTab('character'); }); await settled(p);

  // 1. band, summary, sub-tabs
  let r = await ev(() => ({ init: $('charPortrait').textContent, lvl: $('charLevelShow').textContent, prof: $('charProfShow').textContent,
    tabs: [...document.querySelectorAll('#charTabs [role=tab]')].map(t => [t.textContent, t.getAttribute('aria-selected'), t.tabIndex]),
    shown: [...document.querySelectorAll('#tab-character [role=tabpanel]')].filter(x => !x.hidden).map(x => x.id) }));
  ok(r.init === 'AV' && r.lvl === '1' && r.prof === '+2', 'the band shows initials, level and proficiency', r);
  ok(JSON.stringify(r.tabs) === JSON.stringify([['Sheet', 'true', 0], ['Spells', 'false', -1], ['Inventory', 'false', -1], ['Story and notes', 'false', -1]]) && r.shown.join() === 'charPanel-sheet', 'four sub-tabs, Sheet open, one tab stop', r);
  await p.keyboard.press('Shift'); await ev(() => $('charTab-sheet').focus()); await p.keyboard.press('ArrowRight'); await settled(p);
  r = await ev(() => ({ a: document.activeElement.id, open: [...document.querySelectorAll('#tab-character [role=tabpanel]')].filter(x => !x.hidden).map(x => x.id).join() }));
  ok(r.a === 'charTab-spells' && r.open === 'charPanel-spells', 'Arrow right moves to Spells and opens it', r);
  await p.keyboard.press('End'); await settled(p);
  ok(await ev(() => document.activeElement.id === 'charTab-story' && !$('charPanel-story').hidden), 'End goes to Story and notes');
  await ev(() => { showTab('play'); showTab('inventory'); }); await settled(p);
  ok(await ev(() => $('tab-character').classList.contains('active') && !$('charPanel-inventory').hidden && localStorage.getItem('soloDndTab') === 'character'), 'the old "inventory" tab name opens the Inventory sub-tab');
  await ev(() => showTab('spells')); await settled(p);
  ok(await ev(() => !$('charPanel-spells').hidden && document.querySelector('.tab-btn.active').dataset.tab === 'character'), 'the old "spells" tab name opens the Spells sub-tab, Character lit');
  await ev(() => saveNow && saveNow()); await p.reload(); await settled(p);
  ok(await ev(() => $('tab-character').classList.contains('active') && !$('charPanel-spells').hidden && $('charPanel-sheet').hidden), 'a reload keeps the tab and the sub-tab');
  await ev(() => CharSheet.tab('sheet')); await settled(p);

  // 2. Level up…
  await ev(() => $('levelUpBtn').click()); await settled(p);
  r = await ev(() => ({ open: $('modalOverlay').style.display === 'flex', text: $('modalContent').innerText, lvl: charLevel() }));
  ok(r.open && /Raise Aldric Vane to level 2/.test(r.text) && r.lvl === 1, 'Level up… asks first and changes nothing yet', r);
  await ev(() => [...document.querySelectorAll('#modalContent button')].find(x => /Level up to 2/.test(x.textContent)).click());
  await drain();
  ok(await ev(() => charLevel() === 2 && $('charLevelShow').textContent === '2' && $('charLevelOut').textContent === '2'), 'it raises the level to 2; band and header follow');

  // 3. names for skills, boxes and dots
  r = await ev(() => { const s = document.querySelector('#skills .skill-name'); return { tag: s.tagName, name: s.getAttribute('aria-label'), h: s.getBoundingClientRect().height,
    boxes: [...document.querySelectorAll('#skills .skill-item')][0].querySelectorAll('input[aria-label^="Proficient in Athletics"], input[aria-label^="Expertise in Athletics"]').length,
    save: $('saveSTR').getAttribute('aria-label') }; });
  ok(r.tag === 'BUTTON' && r.name === 'Roll Athletics, plus 3' && r.h >= 24 && r.boxes === 2 && r.save === 'Proficient in Strength saves', 'a skill is a button "Roll Athletics, plus 3", 24 px tall, with named boxes; saves too', r);
  r = await ev(() => { const g = document.querySelector('#resourceTrackers .bubble-wrap[role=group]'); const d = g && g.querySelector('.track-bubble'); return { label: g && g.getAttribute('aria-label'), w: d && d.getBoundingClientRect().width }; });
  ok(/^Second Wind, \d+ of \d+ left$/.test(r.label || '') && r.w >= 24, 'a feature\'s dots are a group named "Second Wind, N of M left", 24 px', r);
  await p.keyboard.press('Shift'); await ev(() => document.querySelector('#skills .skill-name').focus());
  const n0 = await ev(() => $('log').children.length); await p.keyboard.press('Enter'); await settled(p);
  ok(await ev(n => $('log').children.length > n, n0), 'Enter on a skill rolls it');

  // 4. armor box
  ok(await ev(() => !!document.querySelector('#fxArmorHost #fxArmorBox #fxArmor')), 'the armor box is in Armor and senses');

  // 5. builder dialog
  await p.keyboard.press('Shift'); await ev(() => document.querySelector('#tab-character .char-tools .bld-open').focus()); await p.keyboard.press('Enter'); await settled(p);
  r = await ev(() => { const el = $('builder'); return { role: el.getAttribute('role'), modal: el.getAttribute('aria-modal'), lab: $(el.getAttribute('aria-labelledby'))?.textContent,
    nav: !!el.querySelector('nav[aria-label="Character creation steps"]'), cur: el.querySelector('[aria-current=step]')?.textContent, pressed: el.querySelectorAll('.bld-card[aria-pressed=true]').length,
    cards: el.querySelectorAll('.bld-card').length === el.querySelectorAll('.bld-card[aria-pressed]').length, focus: document.activeElement.tagName + ' ' + document.activeElement.textContent }; });
  ok(r.role === 'dialog' && r.modal === 'true' && r.lab === 'Create a character' && r.nav && r.cur === 'Species' && r.pressed === 1 && r.cards && r.focus === 'H2 Species', 'the builder is a named modal dialog with a steps nav, the current step, pressed cards and the focus on its heading', r);
  await ev(() => $('bldNext').click()); await settled(p);
  ok(await ev(() => document.activeElement.tagName === 'H2' && document.activeElement.textContent.startsWith('Class') && document.querySelector('#builder [aria-current=step]').textContent === 'Class'), 'Next moves the focus to the new step\'s heading', await active());
  for (let i = 0; i < 60; i++) await p.keyboard.press('Tab');
  ok(await ev(() => $('builder').contains(document.activeElement)), 'Tab stays inside the builder', await active());
  await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => $('builder').style.display === 'none' && document.activeElement.classList.contains('bld-open')), 'Escape closes it and the focus is back on New character', await active());

  // 6. numbered choices after Create
  await ev(() => { Builder.open({ species: 'Human', cls: 'Fighter' }); Builder.go(7); });
  ok(await ev(() => /Choice 1, Choice 2/.test($('bldBody').innerText)), 'the finish step says what comes after Create');
  await ev(() => { window.__fin = Builder.finish(); });
  await waitFor(() => $('modalOverlay').style.display === 'flex');
  r = await ev(() => ({ t: $('modalTitle').textContent, f: document.activeElement.id }));
  ok(/^Choice 1: /.test(r.t) && r.f === 'modalBox', 'the first question is "Choice 1" and the focus is on the dialog, not an option', r);
  await ev(() => document.querySelector('#modalContent .modal-choice-btn').click());
  await waitFor(() => $('modalOverlay').style.display === 'flex' && /^Choice 2: /.test($('modalTitle').textContent));
  ok(await ev(() => /^Choice 2: /.test($('modalTitle').textContent)), 'the next one is "Choice 2"', await ev(() => $('modalTitle').textContent));
  await ev(() => document.querySelector('#modalContent .modal-choice-btn').click());
  await ev(() => window.__fin); await settled(p);
  await ev(() => openModal('Test', '<button>x</button>'));
  ok(await ev(() => $('modalTitle').textContent === 'Test'), 'pop-ups after the builder are not numbered');
  await ev(() => closeModal());

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
