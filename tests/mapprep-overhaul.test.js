// The Map Prep restyle (UI overhaul phase 5, UI-09). Run: node tests/mapprep-overhaul.test.js
//   1. the plan's acceptance, keys only: place a party start and a trap, set the trap's party level and Hidden, Play this map
//   2. the tool rows are radio groups (arrow keys), the Layout row paints walls and wall lines from the keyboard too
//   3. marker counts in words, the marker list, Delete in the app's own dialog naming the map
//   4. every control has a name; a phone-width screen does not scroll sideways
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
  await p.setViewport({ width: 1600, height: 1000 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const key = async (k, times = 1) => { for (let i = 0; i < times; i++) await p.keyboard.press(k); await settled(p); };
  const focusOn = async sel => { await ev(s => document.querySelector(s).focus(), sel); await settled(p); };
  const active = () => ev(() => { const a = document.activeElement; return a ? (a.getAttribute('data-f') || a.id || a.textContent.trim()) : ''; });

  await ev(() => { $('charName').value = 'Torva'; saveNow(); showTab('mapprep'); }); await settled(p);
  const id = await ev(() => MapPrep.create({ name: 'Goblin Cave', cols: 10, rows: 8 }));
  await ev(id => { MapPrep.render(); document.querySelector('#mapPrepLib .mp-card').focus(); }, id);
  await key('Enter');   // the card opens the map in the editor

  // ---------- 1: the acceptance, keys only ----------
  let r = await ev(() => ({ editing: MapPrep.editing(), lay: document.querySelector('[aria-labelledby="mpLayL"] [aria-checked="true"]').textContent, focus: document.activeElement.className, cur: document.activeElement.getAttribute('aria-current') }));
  ok(!!r.editing && r.lay === 'Picture and grid' && /mp-card on/.test(r.focus) && r.cur === 'true', 'Enter on a library card opens it (focus stays on the card); Picture and grid is the tool', r);
  await focusOn('[data-f="mpPrepL-pc"]'); await key('Enter');
  await focusOn('#prepMapSlot #bmBoard'); await key('ArrowRight', 2); await key('ArrowDown', 3); await key('Enter');
  r = await ev(() => ({ marks: MapPrep.get(MapPrep.editing()).marks, said: $('srAnnounce').textContent, focus: document.activeElement.id }));
  ok(r.marks['2,3'] && r.marks['2,3'].k === 'pc', 'arrow keys move the square cursor; Enter places a party start there', r.marks);
  ok(/C4: Party start/.test(r.said) && r.focus === 'bmBoard', 'the square is announced and the map keeps focus', r);
  await focusOn('[data-f="mpPrepL-pc"]'); await key('ArrowRight', 2);   // radio group: the arrows pick Trap
  r = await ev(() => ({ tool: MapPrep.tool(), focus: document.activeElement.getAttribute('data-f') }));
  ok(r.tool === 'trap' && r.focus === 'mpPrepL-trap', 'arrow keys move along the Prep row and pick the tool', r);
  await focusOn('#prepMapSlot #bmBoard'); await key('ArrowRight', 3); await key('Enter');
  r = await ev(() => ({ mk: MapPrep.get(MapPrep.editing()).marks['5,3'], detail: (document.querySelector('#mapPrepSide .mp-dname') || {}).textContent }));
  ok(r.mk && r.mk.k === 'trap' && /Hidden Pit at F4/.test(r.detail || ''), 'Enter places a trap, and the side panel shows it', r);
  await focusOn('[data-f="mk-tier-0"]'); await key('ArrowRight');   // Party level 5–10
  ok(await active() === 'mk-tier-1', 'the Party level row keeps focus as it changes', await active());
  await focusOn('[data-f="mk-hidden"]'); const hid0 = await ev(() => MapPrep.get(MapPrep.editing()).marks['5,3'].hidden); await key('Space');
  r = await ev(() => ({ mk: MapPrep.get(MapPrep.editing()).marks['5,3'], sw: document.querySelector('[data-f="mk-hidden"]').getAttribute('aria-checked'), role: document.querySelector('[data-f="mk-hidden"]').getAttribute('role'), focus: document.activeElement.getAttribute('data-f') }));
  ok(r.mk.tier === 1 && r.mk.hidden === !hid0 && r.sw === String(!hid0) && r.role === 'switch' && r.focus === 'mk-hidden', 'the trap\'s party level and Hidden switch change from the keyboard', r);
  await focusOn('#mapPrepSide .mp-play'); await key('Enter');
  r = await ev(id => ({ cur: BattleMap.all().current, tab: document.querySelector('#tab-play').classList.contains('active') }), id);
  ok(r.cur === 'prep:' + id && r.tab, 'Play this map loads it on Play', r);

  // ---------- 2: the tool rows ----------
  await ev(id => { showTab('mapprep'); MapPrep.edit(id); }, id); await settled(p);
  r = await ev(() => [...document.querySelectorAll('#prepMapSlot [role="radiogroup"]')].map(g => [document.getElementById(g.getAttribute('aria-labelledby')).textContent, g.querySelectorAll('[role="radio"]').length, g.querySelectorAll('[tabindex="0"]').length]));
  ok(JSON.stringify(r) === '[["Layout",9,1],["Prep",6,1]]', 'two named radio groups, one Tab stop each', r);
  await focusOn('[data-f="mpLayL-grid"]'); await key('ArrowRight', 2);   // Walls
  r = await ev(() => ({ brush: Terrain.brush(), settings: !!document.querySelector('#prepMapSlot .bm-settings'), focus: document.activeElement.getAttribute('data-f'),
    gold: getComputedStyle(document.activeElement).backgroundColor, text: getComputedStyle(document.activeElement).color }));
  ok(r.brush === 'wall' && !r.settings && r.focus === 'mpLayL-wall', 'the Layout row picks the wall brush (the grid fields go away)', r);
  ok(r.gold === 'rgb(212, 166, 74)' && r.text === 'rgb(26, 20, 8)', 'the picked tool is gold with dark text', r);
  await focusOn('#prepMapSlot #bmBoard'); await key('Enter');
  r = await ev(() => { const m = MapPrep.get(MapPrep.editing()); return { cur: m.terrain }; });
  const wallAt = Object.keys(r.cur).find(k => r.cur[k] === 'wall');
  ok(!!wallAt, 'Enter paints a wall under the cursor', r.cur);
  await focusOn('[data-f="mpLayL-wall"]'); await key('ArrowRight'); await focusOn('#prepMapSlot #bmBoard'); await key('Enter');
  r = await ev(() => ({ edges: Object.keys(MapPrep.get(MapPrep.editing()).edges || {}), hint: $('mpHint').textContent }));
  ok(r.edges.length === 1 && /,h$/.test(r.edges[0]) && /top side/.test(r.hint), 'Enter with Wall lines puts one on the top side of the square', r);
  await focusOn('[data-f="mpLayL-edge"]'); await key('Home');
  ok(await ev(() => !!document.querySelector('#prepMapSlot .bm-settings button.bm-upload')), 'Picture and grid shows the set-up, with a real Upload map picture button');

  // ---------- 3: counts, list, delete ----------
  r = await ev(() => ({ card: document.querySelector('#mapPrepLib .mp-card.on .mp-counts').textContent, list: [...document.querySelectorAll('#mapPrepSide .mp-marks button')].map(x => x.textContent) }));
  ok(r.card === '1 party start, 1 trap', 'the library card counts markers in words', r.card);
  ok(r.list.join('|') === 'Party start 1, C4|Hidden Pit (levels 5-10' + (hid0 ? '' : ', hidden') + '), F4', 'every marker is listed with its square', r.list);
  await ev(() => document.querySelectorAll('#mapPrepSide .mp-marks button')[0].click()); await settled(p);
  await ev(() => document.querySelector('#mapPrepSide .mp-detail button.mini-btn').click()); await settled(p);
  r = await ev(() => ({ marks: Object.keys(MapPrep.get(MapPrep.editing()).marks), focus: document.activeElement.closest('#mapPrepSide') ? 'side' : document.activeElement.tagName }));
  ok(r.marks.join() === '5,3' && r.focus === 'side', 'Remove takes the marker away and focus stays in the panel', r);
  await ev(() => [...document.querySelectorAll('#mapPrepSide .mp-act3 button')].find(x => x.textContent === 'Delete').click()); await settled(p);
  r = await ev(() => ({ open: $('modalOverlay').style.display, title: $('modalTitle').textContent, body: $('modalContent').textContent, btns: [...$('modalContent').querySelectorAll('button')].map(x => x.textContent) }));
  ok(dialogs === 0 && r.open === 'flex' && /Goblin Cave/.test(r.body) && r.btns.includes('Delete Goblin Cave') && r.btns.includes('Keep it'), 'Delete asks in the app\'s own dialog, naming the map', r);
  await ev(() => [...$('modalContent').querySelectorAll('button')].find(x => x.textContent === 'Keep it').click()); await settled(p);
  ok(await ev(id => !!MapPrep.get(id), id), 'Keep it keeps the map');

  // ---------- 4: names and narrow screens ----------
  r = await ev(() => [...document.querySelectorAll('#tab-mapprep :is(input:not([type="file"]), select, textarea, button)')]
    .filter(el => !(el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || (el.labels && el.labels.length) || (el.tagName === 'BUTTON' && el.textContent.trim())))
    .map(el => el.outerHTML.slice(0, 90)));
  ok(r.length === 0, 'every Map Prep control has a name', r);
  await p.setViewport({ width: 420, height: 900 }); await settled(p);
  r = await ev(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  ok(r.sw <= r.cw, 'on a phone the page does not scroll sideways', r);

  ok(errs.length === 0, 'no page errors', errs);
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
