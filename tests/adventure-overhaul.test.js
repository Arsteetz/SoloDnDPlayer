// UI and Accessibility Overhaul, Phase 4: the Adventure page (UI-07) with NP-06, NP-10, NP-11 and A11Y-12.
// Run: node tests/adventure-overhaul.test.js [app folder]
//   1. three columns: campaign (left), scene packs and where you are (centre), Travel and What happened (right);
//      Campaign / Setting guide are ARIA tabs with arrow keys, and Travel stays on the Setting guide tab
//   2. no campaign yet: Begin adventure with … is the left column's first control
//   3. the campaign facts (party level, day, time); Milestone reached? with a visible label and "Level up with it (to 2)"
//   4. a level 1 party: encounters sorted Low → Moderate → High, Beyond High folded into "Too dangerous for your party now (n)";
//      rows are list items with a heading, the difficulty as a word, buttons named "Fight …" / "Ambush …"; a Start here badge
//   5. Fight on a Beyond High fight asks once in the page's dialog; Pick another fight starts nothing, Fight anyway does
//   6. the glossary ? opens one shared help box; Escape closes it and the focus is back on the ?
//   7. More → Download full backup makes Play's Full Backup file; Restore full backup puts one back
//   8. Start a new Free play over a campaign asks in the page's dialog, not confirm()
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = []; let dialogs = 0;
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { dialogs++; d.accept(); });
  await p.setViewport({ width: 1600, height: 1000 });
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const done = () => { console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0); };

  // a level 1 Fighter on the sheet, then the Adventure page
  await p.goto(`file://${ROOT}/index.html?packs=all`); await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/index.html?packs=all`); await settled(p);
  await ev(() => { $('charName').value = 'Aldric'; $('charClass').value = 'Fighter'; $('charMaxHP').value = 12; $('charHP').value = 12; saveNow(); });
  await p.goto(`file://${ROOT}/engine.html?packs=all`); await settled(p);
  const hasSkt = await ev(() => !!(SRDEngine.MODULES || {}).skt);

  // 1 + 2. columns, tabs, Begin adventure first
  let r = await ev(() => ({ side: !!document.querySelector('#advPane > .adv-side'), centre: !!document.querySelector('#advPane > .adv-centre'), travel: !!document.querySelector('.adv-right #advTravel'),
    log: !!document.querySelector('.adv-right #engLog'), first: document.querySelector('.adv-side').querySelector('button, input:not([type=hidden]), select').id,
    tabs: [...document.querySelectorAll('[role=tablist] [role=tab]')].map(t => [t.textContent, t.getAttribute('aria-selected'), t.tabIndex]) }));
  ok(r.side && r.centre && r.travel && r.log, 'three columns: campaign, scene packs, Travel with What happened', r);
  ok(r.first === 'beginAdventure', 'with no campaign, Begin adventure is the left column\'s first control', r.first);
  ok(JSON.stringify(r.tabs) === '[["Campaign","true",0],["Setting guide","false",-1]]', 'Campaign and Setting guide are tabs, one tab stop', r.tabs);
  await ev(() => $('advTab-adventure').focus()); await p.keyboard.press('ArrowRight'); await settled(p);
  r = await ev(() => ({ a: document.activeElement.id, sel: $('advTab-setting').getAttribute('aria-selected'), setting: $('settingPane').style.display !== 'none', adv: $('advPane').style.display === 'none', travel: !!$('advTravel').textContent.trim() }));
  ok(r.a === 'advTab-setting' && r.sel === 'true' && r.setting && r.adv && r.travel, 'Arrow right opens the Setting guide; Travel stays', r);
  await p.keyboard.press('ArrowLeft'); await settled(p);
  ok(await ev(() => document.activeElement.id === 'advTab-adventure' && $('advPane').style.display !== 'none'), 'Arrow left goes back to Campaign');

  // 3. facts and milestone
  await ev(() => $('beginAdventure').click()); await settled(p);
  r = await ev(() => ({ facts: [...document.querySelectorAll('.adv-fact-row > div')].map(d => d.querySelector('dt').textContent + '=' + d.querySelector('dd').textContent),
    label: (document.querySelector('label[for="msText"]') || {}).textContent, lvl: document.querySelector('.adv-ms-level').textContent.trim(), btn: [...document.querySelectorAll('.adv-milestones button')].map(x => x.textContent).join() }));
  ok(r.facts.join('|') === 'Party level=1|In-game day=1|Time=08:00', 'the campaign facts: party level, day and time', r.facts);
  ok(r.label === 'What did the party do?' && r.lvl === 'Level up with it (to 2)' && r.btn === 'Mark it', 'Milestone reached? has a visible label, Level up with it (to 2) and Mark it', r);
  await ev(() => { $('msText').value = 'Saved the miller'; document.querySelector('.adv-milestones button.primary').click(); }); await settled(p);
  ok(await ev(() => /Saved the miller/.test(document.querySelector('.adv-ms-list').textContent) && /Day 1/.test(document.querySelector('.adv-ms-sub').textContent)), 'the milestone is listed with its day');

  if (!hasSkt) { console.log('SKIP the scene pack part: the Storm King\'s Thunder pack is not in this copy'); ok(!errs.length, 'no page errors', errs.slice(0, 5)); await b.close(); return done(); }

  // 4. sorted encounters for a level 1 party
  r = await ev(async () => {
    window.__went = []; fightOnPlay.go = u => { __went.push(u); };
    window.__packPick = 'skt'; window.__packFightsOpen = true;
    const sp = SRDEngine.scenePack(SRDEngine.MODULES.skt), ns = sp.sites.find(s => /Nightstone/.test(s.title));
    SRDEngine.MODULES.skt.startHere = { site: ns.key, level: 1 };   // a pack's optional Start here (modules/PACKS.md)
    renderAdventure(); await settled();
    const groups = [...document.querySelectorAll('.adv-pack-list > .adv-enc-list')].map(ul => [...ul.querySelectorAll(':scope > li')].map(li => (li.querySelector('.adv-diff') || {}).textContent || ''));
    const order = t => ['Low', 'Moderate', 'High'].findIndex(w => t.startsWith(w + ' '));
    const det = document.querySelector('.adv-too-strong');
    const li = document.querySelector('.adv-pack-list li.adv-enc');
    const out = { sorted: groups.every(g => g.every((t, i) => i === 0 || order(g[i - 1]) <= order(t) || order(t) < 0 || order(g[i - 1]) < 0)),
      beyondOutside: groups.flat().filter(t => /Beyond High/.test(t)).length,
      first: groups[0] && groups[0][0], det: det && det.querySelector('summary').textContent, detN: det ? det.querySelectorAll('li').length : 0,
      allBeyond: det ? [...det.querySelectorAll('.adv-diff')].every(x => /Beyond High/.test(x.textContent)) : true,
      row: li && { h: li.querySelector('h4').textContent, btns: [...li.querySelectorAll('button')].map(x => x.getAttribute('aria-label')) },
      badge: [...document.querySelectorAll('.adv-site')].filter(x => x.querySelector('.adv-start')).map(x => x.querySelector('h4').textContent) };
    delete SRDEngine.MODULES.skt.startHere;
    return out;
  });
  ok(r.sorted && r.beyondOutside === 0, 'each group is sorted Low → Moderate → High, with no Beyond High fight in them', r);
  ok(/^(Low|Moderate) /.test(r.first || ''), 'a level 1 party sees a Low or Moderate fight first', r.first);
  ok(r.det === `Too dangerous for your party now (${r.detN})` && r.detN > 0 && r.allBeyond, 'Beyond High fights are folded into "Too dangerous for your party now (n)"', r.det);
  ok(r.row && r.row.btns.join('|') === `Ambush ${r.row.h}|Fight ${r.row.h}`, 'a row is a list item with a heading and buttons named "Ambush …" and "Fight …"', r.row);
  ok(r.badge.length === 1 && /Nightstone/.test(r.badge[0]), 'the pack\'s Start here site has the badge', r.badge);

  // 5. Fight on a Beyond High fight asks once
  r = await ev(async () => {
    window.__tooStrongOpen = true; renderAdventure(); await settled();
    const btn = document.querySelector('.adv-too-strong li .act-btn.primary'); const name = btn.getAttribute('aria-label').replace(/^Fight /, '');
    localStorage.removeItem('soloDndFightRequest'); const n0 = __went.length;
    btn.click(); await settled();
    const d = $('engDialog'), out = { open: d.open, text: d.textContent, focus: document.activeElement.textContent };
    [...d.querySelectorAll('button')].find(x => /Pick another fight/.test(x.textContent)).click(); await settled();
    out.after = [d.open, localStorage.getItem('soloDndFightRequest'), __went.length - n0];
    document.querySelector('.adv-too-strong li .act-btn.primary').click(); await settled();
    [...d.querySelectorAll('button')].find(x => /Fight anyway/.test(x.textContent)).click(); await settled();
    out.go = [d.open, !!localStorage.getItem('soloDndFightRequest'), __went.length - n0, name];
    return out;
  });
  ok(r.open && /far too strong for a level 1 hero and will probably kill them/.test(r.text) && r.focus === 'Pick another fight', 'Fight on a Beyond High fight asks first, with the focus on Pick another fight', r);
  ok(!r.after[0] && r.after[1] === null && r.after[2] === 0, 'Pick another fight starts nothing', r.after);
  ok(!r.go[0] && r.go[1] && r.go[2] === 1, 'Fight anyway hands the fight to Play', r.go);
  await ev(() => { if (game.view().combat.active) run({ type: 'endCombat' }); });

  // 6. glossary
  await p.goto(`file://${ROOT}/engine.html?packs=all`); await settled(p);
  await ev(() => document.querySelector('.adv-h2 .gloss-q').focus()); await p.keyboard.press('Enter'); await settled(p);
  r = await ev(() => ({ open: $('glossaryDlg').open, t: $('glossaryTitle').textContent, name: document.querySelector('.adv-h2 .gloss-q').getAttribute('aria-label') }));
  ok(r.open && r.t === 'Milestone' && r.name === 'What is Milestone?', 'the ? beside Milestone reached? opens the glossary box', r);
  await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => !$('glossaryDlg').open && document.activeElement.classList.contains('gloss-q')), 'Escape closes it and the focus is back on the ?');

  // 7. full backup on the Adventure page
  r = await ev(async () => { window.__dl = null; const o = window.downloadJson; window.downloadJson = (n, t) => { window.__dl = [n, t.length]; }; const bk = await engBackup(); window.downloadJson = o;
    window.__bk = bk; return { kind: bk.kind, keys: Object.keys(bk.storage), dl: window.__dl, last: localStorage.getItem('soloDndLastBackup') === bk.savedAt }; });
  ok(r.kind === 'soloDndBackup' && r.keys.includes('soloDndEngineGame') && r.keys.includes('soloDndSave') && /^SoloPlay_Backup_/.test(r.dl[0]) && r.last, 'Download full backup makes the same Full Backup file as Play, with the campaign and the sheet', r);
  dialogs = 0;
  await ev(() => { const bk = window.__bk; bk.storage.soloDndEngineGame = JSON.stringify(Object.assign(JSON.parse(bk.storage.soloDndEngineGame), {})); bk.storage.soloDndRestoreMark = 'yes'; localStorage.setItem('__bkFile', JSON.stringify(bk)); });
  await Promise.all([p.waitForNavigation({ timeout: 15000 }).catch(() => null), ev(() => restoreBackupData(JSON.parse(localStorage.getItem('__bkFile')), 'test.json')).catch(() => null)]);   // the restore reloads the page
  await settled(p);
  ok(dialogs === 1 && await ev(() => localStorage.getItem('soloDndRestoreMark') === 'yes' && !!game.view().campaign), 'Restore full backup puts it back (after one question) and the campaign loads', dialogs);

  // 8. Start a new Free play asks in the page's dialog
  dialogs = 0;
  r = await ev(async () => { const det = document.querySelector('.adv-again'); det.open = true; const btn = [...det.querySelectorAll('button')].find(x => /Start a new Free play/.test(x.textContent)); const before = JSON.stringify(game.view().campaign.milestoneLog || []);
    btn.click(); await settled(); const d = $('engDialog'); const out = { open: d.open, title: $('engDialogTitle').textContent, btns: [...d.querySelectorAll('button')].map(x => x.textContent) };
    [...d.querySelectorAll('button')].find(x => /Keep this campaign/.test(x.textContent)).click(); await settled();
    out.kept = JSON.stringify(game.view().campaign.milestoneLog || []) === before && before !== '[]'; return out; });
  ok(r.open && r.title === 'Start a new Free play?' && r.btns.join('|') === 'Download this campaign|Start a new Free play|Keep this campaign' && r.kept && dialogs === 0, 'Start a new Free play asks in the page\'s dialog; Keep this campaign keeps it', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close(); done();
})();
