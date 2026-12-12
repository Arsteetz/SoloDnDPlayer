// Character tab redesign, Phase 3 (Docs/Character-Tab-Redesign.md): read and edit modes.
// Run: node tests/character-modes.test.js [app folder]
//   1. a brand new character (no class) opens in edit mode; a saved one with a class opens in read mode; the mode is not saved
//   2. Edit sheet / Done editing: aria-pressed, the focus stays on the button
//   3. read mode: Tab reaches no hidden or build-only control, and the play controls (current and temp HP, rolls, feature uses,
//      weapon set choice, coins) still work; the identity is one subtitle line
//   4. roll buttons say their bonus and "proficient" / "expertise"
//   5. edit mode: the menus, boxes and add buttons are there and real clicks on them work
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
  await p.setViewport({ width: 1366, height: 768 });
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const drain = async () => { for (let i = 0; i < 20; i++) { await settled(p); const open = await ev(() => { if ($('modalOverlay').style.display !== 'flex') return false; const s = document.querySelector('#modalContent .modal-skip, #btnSkipSkills') || document.querySelector('#modalContent .modal-choice-btn') || document.querySelector('#modalContent button'); if (s) s.click(); return true; }); if (!open) { await new Promise(r => setTimeout(r, 150)); if (await ev(() => $('modalOverlay').style.display !== 'flex')) return; } } };
  const mode = () => ev(() => ({ editing: $('tab-character').classList.contains('editing'), pressed: $('editSheetBtn').getAttribute('aria-pressed'), text: $('editSheetBtn').textContent }));

  // 1. new character: edit mode
  await p.goto(`file://${ROOT}/index.html`); await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/index.html`); await settled(p);
  await ev(() => { if (window.hideNotice) hideNotice('backupOffer'); showTab('character'); }); await settled(p);
  let r = await mode();
  ok(r.editing && r.pressed === 'true' && r.text === 'Done editing' && await ev(() => !!$('charClass').getClientRects().length), 'a character with no class opens in edit mode, menus showing', r);
  await ev(() => { $('charName').value = 'Brakka Stone'; $('charClass').value = 'Fighter'; handleClassChange(); }); await drain();
  await ev(() => { $('statStr').value = 16; refreshSheet(); S.skills.athletics = true; S.expertise.athletics = false; S.skills.stealth = true; S.expertise.stealth = true; refreshSheet(); saveNow && saveNow(); }); await settled(p);
  ok((await mode()).editing, 'picking a class keeps edit mode on');
  await p.reload(); await settled(p); await ev(() => { if (window.hideNotice) hideNotice('backupOffer'); showTab('character'); CharSheet.tab('sheet'); }); await settled(p);
  r = await mode();
  ok(!r.editing && r.pressed === 'false' && r.text === 'Edit sheet', 'a saved character with a class opens in read mode', r);
  r = await ev(() => ({ sub: $('charSubtitle').textContent, sel: !!$('charClass').getClientRects().length, ac: [$('charAC').readOnly, $('charAC').tabIndex] }));
  ok(/^Level 1 .*Fighter/.test(r.sub) && !r.sel && r.ac[0] && r.ac[1] === -1, 'read mode: one subtitle line, no menus, AC is read-only text out of the Tab order', r);

  // 2. the toggle
  await p.keyboard.press('Shift'); await ev(() => $('editSheetBtn').focus()); await p.keyboard.press('Enter'); await settled(p);
  r = { ...(await mode()), focus: await ev(() => document.activeElement.id) };
  ok(r.editing && r.pressed === 'true' && r.text === 'Done editing' && r.focus === 'editSheetBtn', 'Enter turns edit mode on and the focus stays on the button', r);
  await p.keyboard.press('Enter'); await settled(p);
  r = { ...(await mode()), focus: await ev(() => document.activeElement.id) };
  ok(!r.editing && r.pressed === 'false' && r.focus === 'editSheetBtn', 'and off again', r);

  // 3. read mode: Tab order
  const tabWalk = async () => {
    await ev(() => $('charPortrait').closest('.char-band').querySelector('#editSheetBtn').focus());
    const seen = [];
    for (let i = 0; i < 160; i++) {
      await p.keyboard.press('Tab');
      const x = await ev(() => { const a = document.activeElement; if (!$('tab-character').contains(a)) return null;
        const hidden = !a.getClientRects().length || !!a.closest('.edit-only') || !!a.closest('[hidden]');
        const build = a.matches('select:not([data-hand]), input[type=checkbox]:not(#autoHP), .sheet-fixed') || /^(Add weapon|Add improvised weapon|Add feature|Add spell)$/.test(a.textContent.trim()) || a.matches('[onclick^="remove"]');
        return { id: a.id || a.tagName + ':' + (a.getAttribute('aria-label') || a.textContent || '').trim().slice(0, 30), hidden, build, bad: hidden || build }; });
      if (!x) break; seen.push(x);
    }
    return seen;
  };
  let seen = await tabWalk();
  ok(seen.length > 20 && !seen.some(x => x.bad), 'read mode (Sheet): Tab reaches no hidden or build-only control', seen.filter(x => x.bad).map(x => x.id).concat([seen.length]));
  ok(['charHP', 'charTempHP', 'cur-gp'].every(id => seen.some(x => x.id === id)) && seen.some(x => /^BUTTON:Roll Athletics/.test(x.id)) && seen.some(x => /^SELECT/.test(x.id)), 'read mode keeps current and temp HP, coins and the rolls in the Tab order', seen.map(x => x.id).slice(0, 12));
  r = await ev(() => ({ hand: !!document.querySelector('#equipPanel select[data-hand]')?.getClientRects().length, bubble: !!document.querySelector('#resourceTrackers .track-bubble')?.getClientRects().length }));
  ok(r.hand && r.bubble, 'read mode shows the weapon set menus and the feature use dots', r);
  for (const sub of ['spells', 'inventory', 'story']) {
    await ev(s => CharSheet.tab(s), sub); await settled(p);
    seen = await tabWalk();
    const bad = seen.filter(x => x.hidden || x.id === 'spellAbility' || x.id === 'btnChooseSpells' || /^(newSpell|slotLevel|slotMax)/.test(x.id));   // Inventory and notes stay usable in read mode
    ok(seen.length > 0 && !bad.length, `read mode (${sub}): no hidden or build-only control in the Tab order`, bad.map(x => x.id));
  }
  await ev(() => CharSheet.tab('sheet')); await settled(p);

  // 4. roll names
  r = await ev(() => ({ ath: document.querySelector('#skills .skill-name[aria-label^="Roll Athletics"]').getAttribute('aria-label'), st: document.querySelector('#skills .skill-name[aria-label^="Roll Stealth"]').getAttribute('aria-label'),
    arc: document.querySelector('#skills .skill-name[aria-label^="Roll Arcana"]').getAttribute('aria-label'), chk: $('rollCheckStr').getAttribute('aria-label'), sv: $('rollSaveStr').getAttribute('aria-label'), svW: $('rollSaveWis').getAttribute('aria-label'),
    dot: document.querySelector('#skills .skill-name[aria-label^="Roll Stealth"] .prof-dot').textContent }));
  ok(r.ath === 'Roll Athletics, plus 5, proficient' && /^Roll Stealth, plus \d+, expertise$/.test(r.st) && /^Roll Arcana, (plus|minus) \d+$/.test(r.arc) && r.dot === '◎', 'skill buttons say the bonus and proficient or expertise', r);
  ok(r.chk === 'Roll STR +3, Strength check, score 16' && r.sv === 'Roll Strength Save +5, proficient' && /^Roll Wisdom Save [+-]\d+$/.test(r.svW), 'ability and save buttons say the bonus (and proficient)', r);
  const n0 = await ev(() => $('log').children.length);
  await p.click('#skills .skill-item:first-child > strong'); await settled(p);
  ok(await ev(n => $('log').children.length > n, n0), 'a click anywhere on a skill row rolls it');

  // 5. edit mode: real clicks on the boxes and typing in AC
  await p.click('#editSheetBtn'); await settled(p);
  await p.click('#skills input[aria-label="Proficient in Arcana"]'); await settled(p);
  ok(await ev(() => S.skills.arcana === true && /proficient$/.test(document.querySelector('#skills .skill-name[aria-label^="Roll Arcana"]').getAttribute('aria-label'))), 'edit mode: clicking the Prof. box makes Arcana proficient');
  await p.click('#charAC', { clickCount: 3 }); await p.keyboard.type('17'); await p.keyboard.press('Tab'); await settled(p);
  ok(await ev(() => $('charAC').value === '17' && !$('charAC').readOnly), 'edit mode: AC can be typed in', await ev(() => $('charAC').value));
  r = await ev(() => ['addQuickWeapon()', 'addCustomTracker()', 'Situations.improvised()'].map(f => !!document.querySelector(`#tab-character button[onclick="${f}"]`).getClientRects().length));
  ok(r.every(Boolean), 'edit mode shows the add buttons', r);
  await p.click('#editSheetBtn'); await settled(p);
  r = await ev(() => ({ ac: $('charAC').value, ro: $('charAC').readOnly, w: [...document.querySelectorAll('#quickWeapons .wpn-read')].filter(x => x.getClientRects().length).map(x => x.textContent.replace(/\s+/g, ' ').trim()) }));
  ok(r.ac === '17' && r.ro && r.w.length && r.w.every(t => /to hit · .* · (melee|ranged)$/.test(t)), 'back in read mode: AC 17 as text; each weapon is one line: name, to hit, damage, range', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
