// UI and Accessibility Overhaul, Phase 1: the app shell (UI-01, UI-02) and the unblockers (NP-01, NP-03, NP-04, NP-09,
// A11Y-05, A11Y-06, A11Y-07, A11Y-11). Run: node tests/ui-shell.test.js [app folder]
//   1. the sheet's header: a skip link first, one <main>, text tabs with aria-current, at most 6 header controls, Rest and More
//      menus that work with the keyboard, Undo (play), the read-only level and Set level by hand…, panel headings, a focus ring
//   2. the Adventure page: no New scene in the header, Undo (campaign), Seed and the JSON console only with Developer tools
//   3. NP-01: a fresh browser offers "Turn on my book packs", and one click (plus the reload it does) lists the scene packs
//   4. NP-03: with a hero on the sheet, one click begins the adventure; with none, the button sends you to make one
//   5. NP-04: Erase this campaign… sits in the folded Start over box and asks in the page's own dialog; Cancel keeps it, Erase erases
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
  await p.setViewport({ width: 1600, height: 1000 });
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const visible = 'n => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== "hidden"';

  // ---------- 1: the sheet's header ----------
  await p.goto(`file://${ROOT}/index.html`); await ev(() => localStorage.clear()); await p.reload(); await settled(p);
  await p.keyboard.press('Tab');
  let r = await ev(() => ({ cls: document.activeElement.className, href: document.activeElement.getAttribute('href'), top: document.activeElement.getBoundingClientRect().top }));
  ok(r.cls === 'skip-link' && r.href === '#appMain' && r.top >= 0, 'the first Tab reaches "Skip to game", and it shows', r);
  await p.keyboard.press('Enter'); await p.keyboard.press('Tab');
  r = await ev(() => document.getElementById('appMain').contains(document.activeElement));
  ok(r, 'Skip to game: the next Tab is inside the game, past the header');
  r = await ev(() => ({ mains: document.querySelectorAll('main').length, wraps: !!document.querySelector('main#appMain #tab-play') && !!document.querySelector('main#appMain #tab-character') }));
  ok(r.mains === 1 && r.wraps, 'one <main>, around the tab pages', r);
  r = await ev(() => [...document.querySelectorAll('.header .tabs .tab-btn')].map(t => t.textContent.trim()));
  ok(r.join('|') === 'Adventure|Play|Character|Map Prep|Journal', 'text-only tabs, no emoji', r);
  r = await ev(() => { showTab('character'); const a = [...document.querySelectorAll('[aria-current="page"]')].map(x => x.dataset.tab); showTab('play'); return a; });
  ok(r.join() === 'character', 'the open tab has aria-current="page", and only it', r);
  r = await ev(new Function(`const v = ${visible}; return [...document.querySelectorAll('.header-controls button, .header-controls a, .header-controls input, .header-controls select')].filter(v).map(x => x.textContent.trim() || x.id);`));
  ok(r.length <= 6 && ['Day 1', 'Rest', 'Undo', 'More'].every(t => r.some(x => x.startsWith(t))), 'the first-load header has at most 6 controls: Day, Rest, Undo, More (and DM tools)', r);
  r = await ev(() => ({ status: $('saveStatus').getAttribute('role'), undo: $('undoBtn').getAttribute('aria-label'), lvl: $('charLevelOut').textContent, boxHidden: $('charLevelNum').hidden }));
  ok(r.status === 'status' && r.undo === 'Undo (play)' && r.lvl === '1' && r.boxHidden, 'Saved is a status, Undo says "(play)", the level is read-only text', r);
  // the Rest menu by keyboard
  await ev(() => $('restBtn').focus()); await p.keyboard.press('Enter');
  r = await ev(() => ({ exp: $('restBtn').getAttribute('aria-expanded'), open: !$('restMenu').hidden, focus: document.activeElement.textContent.trim() }));
  ok(r.exp === 'true' && r.open && r.focus === 'Short rest', 'Enter opens Rest with the focus on Short rest', r);
  await p.keyboard.press('ArrowDown'); r = await ev(() => document.activeElement.textContent.trim());
  ok(r === 'Long rest', 'ArrowDown moves to Long rest', r);
  await p.keyboard.press('ArrowDown'); r = await ev(() => document.activeElement.textContent.trim());
  ok(r === 'Short rest', 'and wraps round', r);
  await p.keyboard.press('Escape');
  r = await ev(() => ({ open: !$('restMenu').hidden, exp: $('restBtn').getAttribute('aria-expanded'), focus: document.activeElement.id }));
  ok(!r.open && r.exp === 'false' && r.focus === 'restBtn', 'Escape closes it and gives the focus back to Rest', r);
  // More holds Re-sync, the backup, the Rules Browser and Set level by hand…
  await ev(() => $('moreBtn').click());
  r = await ev(() => [...$('moreMenu').querySelectorAll('[role="menuitem"]')].map(x => x.textContent.trim()));
  ok(['Set level by hand…', 'Re-sync features', 'Download backup (last: never)', 'Rules Browser'].every(t => r.includes(t)), 'More holds Set level by hand…, Re-sync, the backup and the Rules Browser', r);
  await ev(() => document.body.click());
  ok(await ev(() => $('moreMenu').hidden), 'a click elsewhere closes the menu');
  // Set level by hand… is a dialog and levels the sheet like the old box did
  await ev(async () => { applyCharData({ version: 3, name: 'Bram', level: '1', appliedLevel: 1, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }); saveNow(); await settled(); });
  await ev(() => setLevelByHand()); await settled(p);
  r = await ev(() => ({ title: $('modalTitle').textContent, focus: document.activeElement.id }));
  ok(r.title === 'Set level by hand' && r.focus === 'levelHandIn', 'Set level by hand… opens a dialog with the focus on the level', r);
  await ev(() => { $('levelHandIn').value = 2; $('levelHandGo').click(); }); await settled(p);
  for (let i = 0; i < 6 && await ev(() => $('modalOverlay').style.display === 'flex'); i++) { await ev(() => { const bs = [...$('modalContent').querySelectorAll('button')]; (/Level 2 Feature/.test($('modalTitle').textContent) ? bs[0] : bs.find(x => /Skip for now/.test(x.textContent)) || bs[0]).click(); }); await settled(p); }   // the level-up questions: Fighter 2, then skip the rest
  await settled(p, 1100);
  r = await ev(() => ({ lvl: charLevel(), out: $('charLevelOut').textContent, applied: S.appliedLevel }));
  ok(r.lvl === 2 && r.out === '2' && r.applied === 2, 'and sets the level (the header follows)', r);
  await ev(() => { if ($('modalOverlay').style.display === 'flex') closeModal(); });
  // headings and focus ring
  r = await ev(() => ({ h2: [...document.querySelectorAll('#tab-character h2')].map(h => h.textContent.trim()), h3: document.querySelectorAll('#tab-play h3.section-label').length, logH: !!document.querySelector('#tab-play .log-head h2') }));
  ok(['Identity', 'Summary', 'Abilities and saves', 'Skills', 'Attacks', 'Features with uses', 'Wealth', 'Inventory', 'Spellcasting', 'Story and notes'].every(t => r.h2.includes(t)) && r.h3 >= 4 && r.logH, 'panel titles are <h2>, section labels <h3>', r);
  await ev(() => $('log').focus()); await p.keyboard.press('Shift');
  r = await ev(() => { const s = getComputedStyle($('log')); return s.outlineStyle + ' ' + s.outlineWidth; });
  ok(/solid 2px/.test(r), 'the log shows a focus ring (A11Y-07)', r);
  r = await ev(() => [...document.querySelectorAll('#tab-play button')].filter(x => x.getClientRects().length && !x.textContent.replace(/[\p{Extended_Pictographic}️‍\s✕×＋]/gu, '') && !x.getAttribute('aria-label')).map(x => x.outerHTML.slice(0, 80)));
  ok(!r.length, 'no emoji-only button on Play without a name (A11Y-11)', r);

  // ---------- 2: the Adventure page header ----------
  await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  r = await ev(() => ({ newScene: [...document.querySelectorAll('.header button')].some(x => /New scene/i.test(x.textContent)), undo: [...document.querySelectorAll('.header button')].find(x => x.textContent.trim() === 'Undo').getAttribute('aria-label'),
    seed: $('seedOut').closest('.dev-only').getClientRects().length, json: $('jsonIn').closest('details').getClientRects().length, mains: document.querySelectorAll('main').length, cur: document.querySelector('.tabs [aria-current="page"]').textContent }));
  ok(!r.newScene && r.undo === 'Undo (campaign)' && r.mains === 1 && r.cur === 'Adventure', 'no New scene in the header; Undo says "(campaign)"; one <main>', r);
  ok(r.seed === 0 && r.json === 0, 'Seed and the JSON console are hidden without Developer tools', r);
  await p.goto(`file://${ROOT}/engine.html?dev=1`); await settled(p);
  r = await ev(() => ({ seed: $('seedOut').closest('.dev-only').getClientRects().length, json: $('jsonIn').closest('details').getClientRects().length, kept: localStorage.getItem('soloDndDevTools') }));
  ok(r.seed > 0 && r.json > 0 && r.kept === '1', '?dev=1 shows them, and the switch is kept', r);
  await p.goto(`file://${ROOT}/engine.html?dev=0`); await settled(p);
  ok(await ev(() => $('seedOut').closest('.dev-only').getClientRects().length === 0), '?dev=0 hides them again');

  // ---------- 3: NP-01 book packs on a fresh browser ----------
  await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  r = await ev(() => ({ btn: !!$('packsOnBtn'), txt: (document.querySelector('.adv-packs-off') || {}).textContent || '', choose: !!document.querySelector('.adv-packs-off a[href="rules.html#content"]'), pick: !!$('packPick') }));
  const packsListed = await ev(() => SRDEngine.content.listed().some(x => x.private));
  if (packsListed) {
    ok(r.btn && /switched off/.test(r.txt) && r.choose && !r.pick, 'a fresh browser says the ready-made adventures are switched off, with Turn on my book packs and Choose which…', r);
    await ev(() => $('packsOnBtn').click()); await p.waitForNavigation({ waitUntil: 'load' }).catch(() => {}); await settled(p);
    r = await ev(() => ({ pick: $('packPick') ? $('packPick').options.length : 0, off: !!$('packsOnBtn') }));
    ok(r.pick >= 1 && !r.off, 'one click (and its reload) lists the scene packs', r);
  } else ok(!r.btn, 'no book packs on disk: no switch offered');

  // ---------- 4: NP-03 Begin adventure ----------
  await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  r = await ev(() => ($('beginAdventure') || {}).textContent);
  ok(r === 'Make a character first', 'with no character, the first button is "Make a character first"', r);
  await ev(() => { window.location.assign = () => {}; });
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => $('beginAdventure').click())]); await settled(p);
  r = await ev(() => ({ url: location.pathname.split('/').pop(), tab: document.querySelector('.tab-btn.active').dataset.tab, builder: !!document.querySelector('#builder') && getComputedStyle(document.querySelector('#builder')).display !== 'none', flag: localStorage.getItem('soloDndOpenBuilder') }));
  ok(r.url === 'index.html' && r.tab === 'character' && r.builder && r.flag === null, 'it opens the Character tab with the character builder (once)', r);
  await ev(async () => { if (window.Builder && Builder.close) Builder.close();
    applyCharData({ version: 3, name: 'Tess', level: '1', appliedLevel: 1, className: 'Fighter', subClass: '', race: 'Human', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 14, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }); saveNow(); await settled(); });
  await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  r = await ev(() => ($('beginAdventure') || {}).textContent);
  ok(r === 'Begin adventure with Tess', 'with a hero on the sheet the button names them', r);
  await ev(() => $('beginAdventure').click()); await settled(p);
  r = await ev(() => ({ camp: !!game.view().campaign, party: game.party().map(x => x.name) }));
  ok(r.camp && r.party.join() === 'Tess', 'one click adds the party and starts Free play (NP-03)', r);

  // ---------- 5: NP-04 Erase this campaign… ----------
  r = await ev(() => ({ inBox: !!document.querySelector('details.adv-again #eraseCampaignBtn'), header: !!document.querySelector('.header #eraseCampaignBtn') }));
  ok(r.inBox && !r.header, 'Erase this campaign… is in the folded Start over box, not the header', r);
  await ev(() => { document.querySelector('details.adv-again').open = true; $('eraseCampaignBtn').click(); });
  r = await ev(() => ({ open: $('engDialog').open, text: $('engDialogBody').textContent, btns: [...$('engDialogBody').querySelectorAll('button')].map(x => x.textContent), focus: document.activeElement.textContent }));
  ok(r.open && /Free play with Tess/.test(r.text) && /Milestones, places, the campaign journal and scene-pack progress/.test(r.text) && r.btns.join('|') === 'Download backup|Erase|Cancel' && r.focus === 'Cancel', 'the dialog names what goes, offers Download backup / Erase / Cancel, and starts on Cancel', r);
  await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => !$('engDialog').open && !!game.view().campaign), 'Escape closes it and keeps the campaign');
  await ev(() => $('eraseCampaignBtn').click()); await ev(() => [...$('engDialogBody').querySelectorAll('button')].find(x => x.textContent === 'Cancel').click()); await settled(p);
  ok(await ev(() => !$('engDialog').open && !!game.view().campaign), 'Cancel keeps it');
  await ev(() => $('eraseCampaignBtn').click()); await ev(() => $('eraseGo').click()); await settled(p);
  r = await ev(() => ({ open: $('engDialog').open, camp: !!game.view().campaign, party: game.party().length, begin: ($('beginAdventure') || {}).textContent }));
  ok(!r.open && !r.camp && !r.party && r.begin === 'Begin adventure with Tess', 'Erase erases the campaign; the hero is still on the sheet to begin again', r);

  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
