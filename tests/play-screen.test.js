// UI and Accessibility Overhaul, Phase 2: the Play screen while exploring (UI-04) with NP-02, NP-07, NP-13, A11Y-01, A11Y-03,
// A11Y-09. Run: node tests/play-screen.test.js [app folder]
//   1. first visit: the Start an adventure panel replaces the log, the party and the scene (no placeholder hero); "Play
//      without a class" and an older sheet already in use keep the Play screen; Start here opens the panel again
//   2. J1 New hero, new world: the panel's button, the builder's Next button to the end, then the Adventure page starts Free
//      play and comes back to Play, where Ask the oracle answers: the clicks are counted (goal ≤ 8 plus the builder's steps)
//   3. J2 Play a ready-made adventure: the pack list (or the switch-on step), a hero at the pack's level, the Adventure page
//      with that pack picked
//   4. the composer: tabs and the DC radio group follow the ARIA patterns (arrow keys), skill buttons say their bonus and
//      proficiency, the proficient ones come first; results are announced (#srAnnounce); controls have names
//   5. the log page: a roll's total in the margin (kept by a reload), story lines in serif, the Write box
//   6. Next step: the line follows the state, Hide tips hides it, the DM tools setting brings it back
//   7. the right column: the scene, threads (one typed in), Start a fight as a dialog with the fight's options, the party cards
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
  const shown = sel => ev(s => { const n = document.querySelector(s); return !!n && n.getClientRects().length > 0; }, sel);
  const fresh = async q => { await p.goto(`file://${ROOT}/index.html${q || ''}`); await ev(() => localStorage.clear()); await p.goto(`file://${ROOT}/index.html${q || ''}`); await settled(p); };
  let clicks = 0; const click = async sel => { clicks++; await p.click(sel); await settled(p); };
  // the builder to its end with the default picks, by its Next / Create button
  // then the sheet's own questions after Create (a Fighting Style...: NP-05 moves them into the builder later), first answer each
  const modalUp = () => ev(() => !!$('modalOverlay') && $('modalOverlay').style.display === 'flex').catch(() => false);
  const buildToEnd = async () => {
    for (let i = 0; i < 20 && await shown('#builder #bldNext'); i++) await click('#builder #bldNext');
    for (let i = 0; i < 10 && await modalUp(); i++) { clicks++; await ev(() => { const bs = [...document.querySelectorAll('#modalContent button:not([disabled])')]; (bs.find(x => /Confirm|Save|Done|OK|Apply/i.test(x.textContent)) || bs.find(x => !/Skip|Not now|Cancel/i.test(x.textContent)) || bs[0]).click(); }).catch(() => {}); await settled(p).catch(() => {}); await new Promise(r => setTimeout(r, 150)); }
  };
  const waitFor = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(fn).catch(() => false)) return true; await new Promise(r => setTimeout(r, 100)); } return false; };

  // ---------- 1: first visit ----------
  await fresh();
  let r = await ev(() => ({ panel: !$('onboard').hidden && document.getElementById('tab-play').classList.contains('onboarding'), title: ($('onboardTitle') || {}).textContent }));
  ok(r.panel && r.title === 'Start an adventure', 'a fresh browser opens Play on the Start an adventure panel', r);
  ok(!(await shown('#playCard')) && !(await shown('#log')) && !(await shown('#soloFlow')) && !(await shown('#scenePanel')), 'the party card, the log, the composer and the scene are hidden (no "Unnamed Adventurer", NP-13)');
  ok(await shown('#obNew') && await shown('#obPack'), 'two choices: New hero, new world and Play a ready-made adventure');
  await click('.onboard .link-btn.muted');
  ok(await shown('#log') && await shown('#playCard') && await ev(() => JSON.parse(localStorage.getItem('soloDndOnboarding')).skip === true), '"Play without a class for now" keeps the Play screen, and remembers it');
  await ev(() => Onboarding.open()); await settled(p);
  ok(await shown('#obNew') && !(await shown('#log')), 'Start here (header) opens the panel again');
  await ev(() => { localStorage.removeItem('soloDndOnboarding'); logMsg('🎲 **A roll**: d20(5) +0 = **5**'); }); await p.reload(); await settled(p);
  ok(await shown('#log') && await ev(() => $('onboard').hidden), 'a sheet already in use (a log beyond the welcome line) keeps its Play screen without a class');

  // ---------- 2: J1 ----------
  await fresh(); clicks = 0;
  await click('#obNew');
  ok(await shown('#builder'), 'New hero, new world opens the character builder', await ev(() => JSON.parse(localStorage.getItem('soloDndOnboarding') || 'null')));
  const builderStart = clicks; await buildToEnd(); const builderClicks = clicks - builderStart;
  const atAdv = await waitFor(() => /engine\.html/.test(location.href) || /index\.html/.test(location.href) && !!JSON.parse(localStorage.getItem('soloDndEngineGame') || 'null')?.campaign);
  await waitFor(() => /index\.html/.test(location.href) && document.readyState === 'complete' && !!window.SoloFlow); await settled(p);
  r = await ev(() => ({ url: location.pathname.split('/').pop(), camp: !!(JSON.parse(localStorage.getItem('soloDndEngineGame') || 'null') || {}).campaign, party: ((JSON.parse(localStorage.getItem('soloDndEngineGame') || 'null') || {}).creatures || []).length, cls: $('charClass').value, next: ($('sfNext').textContent || '').trim(), auto: localStorage.getItem('soloDndAutoStart') }));
  ok(atAdv && r.url === 'index.html' && r.camp && r.cls && r.auto === null, 'after Create, the Adventure page starts Free play with the hero and comes back to Play', r);
  ok(/Set the scene/.test(r.next), 'Next step: set the scene', r.next);
  await click('#sfTab-ask'); await p.type('#sfQ', 'Is the road clear?'); await click('#sfPanel-ask .primary');
  r = await ev(() => [...$('log').querySelectorAll('.log-entry')].map(x => x.textContent).filter(t => /Is the road clear\?/.test(t)));
  ok(r.length === 1, 'the first oracle answer is in the log', r);
  const j1 = clicks - builderClicks;
  ok(j1 <= 8, `J1: ${j1} clicks outside the builder to a first oracle answer (goal 8; the builder took ${builderClicks})`, { j1, builderClicks });

  // ---------- 3: J2 ----------
  await fresh();
  await ev(() => Onboarding.packs()); await settled(p);
  ok(await shown('#obPacksOn'), 'with the book packs off, the pack step offers to turn them on');
  await ev(() => { window.__rl = 0; Onboarding.reload = () => { window.__rl++; }; }); await click('#obPacksOn');
  ok(await ev(() => window.__rl === 1 && JSON.parse(localStorage.getItem('soloDndOnboarding')).step === 'packs' && SRDEngine.content.listed().filter(x => x.private).every(x => x.on)), 'Turn on my book packs switches them on, reloads, and the panel resumes on the pack step');
  await p.reload(); await settled(p);
  r = await ev(() => [...document.querySelectorAll('[data-pack]')].map(x => x.dataset.pack));
  ok(r.includes('skt') && await shown('[data-pack="skt"]'), 'after the reload the panel lists the scene packs', r);
  await click('[data-pack="skt"]');
  ok(await shown('#obBuild') && /level 1/.test(await ev(() => $('obBuild').textContent)), 'picking a pack: make a new hero at the level it starts', await ev(() => ($('obBuild') || {}).textContent));
  await click('#obBuild');
  ok(await ev(() => Builder.state() && Builder.state().level === 1), 'the builder opens at that level');
  await buildToEnd();
  await waitFor(() => /engine\.html/.test(location.href) && document.readyState === 'complete' && typeof game !== 'undefined' && !!game && !!game.view().campaign); await settled(p);
  r = await ev(() => ({ url: location.pathname.split('/').pop(), camp: !!game.view().campaign, party: game.party().length, pick: ($('packPick') || {}).value, auto: localStorage.getItem('soloDndAutoStart') }));
  ok(r.url === 'engine.html' && r.camp && r.party === 1 && r.pick === 'skt' && r.auto === null, 'J2 ends on the Adventure page: the hero joined, Free play started, the pack is picked', r);
  // the engine page's announcer (A11Y-01)
  await ev(() => logLine({ type: 'note', text: 'A test line' })); await new Promise(res => setTimeout(res, 100));
  ok(await ev(() => /A test line/.test($('srAnnounce').textContent) && $('srAnnounce').getAttribute('role') === 'status'), 'the Adventure page reads new log lines out (#srAnnounce)');

  // ---------- 4: the composer ----------
  await fresh();
  await ev(async () => { applyCharData({ version: 3, name: 'Aldric', level: '5', appliedLevel: 5, className: 'Paladin', race: 'Human', hp: '21', maxHp: '44', ac: '18', speed: '30', hitDice: 'd10', stats: { str: 16, dex: 10, con: 14, int: 8, wis: 12, cha: 16 }, saves: {}, skills: { athletics: true, persuasion: true }, spellAbility: 'cha', weapons: [], trackers: [] }); saveNow(); showTab('play'); await settled(); });
  r = await ev(() => ({ tabs: [...document.querySelectorAll('#sfTabs [role=tab]')].map(t => t.textContent + ':' + t.getAttribute('aria-selected')), panel: !$('sfPanel-act').hidden && $('sfItems').hidden }));
  ok(r.tabs.join('|') === 'Act:true|Ask the oracle:false|Scene:false|Attacks, spells and items:false' && r.panel, 'four composer tabs, Act open', r);
  await ev(() => $('sfTab-act').focus()); await p.keyboard.press('ArrowRight'); await settled(p);
  r = await ev(() => ({ f: document.activeElement.id, sel: $('sfTab-ask').getAttribute('aria-selected'), shown: !$('sfPanel-ask').hidden }));
  ok(r.f === 'sfTab-ask' && r.sel === 'true' && r.shown, 'ArrowRight moves to Ask the oracle and opens it', r);
  await p.keyboard.press('End'); await settled(p);
  ok(await ev(() => document.activeElement.id === 'sfTab-items' && !$('sfItems').hidden && !!$('actionsBar').querySelector('.bt-filter')), 'End: Attacks, spells and items, with the action bar');
  await ev(() => SoloFlow.tab('act')); await settled(p);
  r = await ev(() => [...document.querySelectorAll('#sfDc [role=radio]')].map(x => `${x.getAttribute('aria-label')}=${x.getAttribute('aria-checked')}`));
  ok(r.join('|') === 'Easy, DC 10=false|Medium, DC 15=true|Hard, DC 20=false|Let the oracle decide=false' && await ev(() => $('sfDc').getAttribute('role') === 'radiogroup'), 'How hard is it? is a radio group: Easy, DC 10 … Let the oracle decide', r);
  await ev(() => document.querySelector('#sfDc [aria-checked=true]').focus()); await p.keyboard.press('ArrowRight'); await settled(p);
  ok(await ev(() => document.activeElement.getAttribute('aria-label') === 'Hard, DC 20' && document.activeElement.getAttribute('aria-checked') === 'true' && JSON.parse(localStorage.getItem('soloDndFlowUi')).dc === 20), 'ArrowRight picks Hard 20 and keeps the focus on it');
  r = await ev(() => { const c = getComputedStyle(document.querySelector('#sfDc .active')); return [c.color, c.backgroundColor]; });
  ok(r[0] === 'rgb(26, 19, 6)' && r[1] === 'rgb(212, 166, 74)', 'the picked difficulty is dark text on gold (A11Y-09: 8.2:1)', r);
  r = await ev(() => [...document.querySelectorAll('#sfActs button')].map(x => x.getAttribute('aria-label')));
  ok(r.length === 9 && /^Force or climb, Athletics, \+6, proficient$/.test(r[0]) && /^Persuade, Persuasion, \+6, proficient$/.test(r[1]) && r.some(x => /^Recall lore, History, [-−]1$/.test(x)), 'skill buttons: "Force or climb, Athletics, +6, proficient" (the words on the button first), the proficient ones first', r.slice(0, 3));
  await ev(() => SoloFlow.dc(15)); await click('#sfActs button'); await new Promise(res => setTimeout(res, 120));
  r = await ev(() => $('srAnnounce').textContent);
  ok(/Athletics Check/.test(r) && /Force or climb/.test(r) && /(Success|Failure)/.test(r), 'the result is read out: the roll and its Success or Failure (#srAnnounce)', r);
  r = await ev(() => [...document.querySelectorAll('#tab-play input, #tab-play select, #tab-play textarea')].filter(x => x.type !== 'hidden' && !x.closest('[hidden]') && !(x.getAttribute('aria-label') || x.labels && x.labels.length || x.getAttribute('aria-labelledby'))).map(x => x.id || x.outerHTML.slice(0, 60)));
  ok(!r.length, 'every box on Play has a name (A11Y-03)', r);

  // ---------- 5: the log page ----------
  r = await ev(() => { const l = [...$('log').querySelectorAll('.log-entry[data-die]')].pop(); return l ? [l.dataset.die, getComputedStyle(l, '::before').content] : null; });
  ok(r && /^-?\d+$/.test(r[0]) && r[1].includes(r[0]), 'the roll line carries its total as a die in the margin', r);
  await ev(() => { $('storyIn').value = 'We cross the ford.'; SoloFlow.write(); });
  r = await ev(() => { const l = $('log').lastElementChild; return [l.textContent, l.dataset.kind, getComputedStyle(l).fontFamily]; });
  ok(r[0] === 'We cross the ford.' && r[1] === 'story' && /Georgia|Sitka/.test(r[2]) && await ev(() => $('storyIn').value === ''), 'Write what happens next adds a story line, in serif', r);
  const dies = await ev(() => { saveNow(); return $('log').querySelectorAll('[data-die]').length; });
  await p.reload(); await settled(p);
  ok(await ev(() => $('log').querySelectorAll('[data-die]').length) === dies && dies > 0, 'the dice in the margin survive a reload', dies);
  ok(await ev(() => /^Day 1/.test($('logTitle').textContent)), 'the log is headed by the day', await ev(() => $('logTitle').textContent));

  // ---------- 6: Next step ----------
  const next = () => ev(() => ($('sfNext').textContent || '').replace(/\s+/g, ' ').trim());
  ok(/Your hero is ready\. Begin the adventure/.test(await next()), 'no campaign yet: "Your hero is ready. Begin the adventure"', await next());
  await ev(() => { localStorage.setItem('soloDndEngineGame', JSON.stringify({ campaign: { module: 'sandbox' } })); window.dispatchEvent(new StorageEvent('storage', { key: 'soloDndEngineGame' })); });
  ok(/Not sure what happens\? Ask the oracle/.test(await next()), 'a campaign and a story line today: ask the oracle or act', await ev(() => $('sfNext').textContent));
  await ev(() => { logMsg('🏁 **Combat over.** 1 enemy defeated.'); SoloFlow.drawNext(); });
  ok(/Log a Milestone or take a Long rest/.test(await next()), 'after a fight: log a Milestone or take a Long rest', await next());
  await click('#sfNext .link-btn.muted');
  ok(await next() === '' && await ev(() => JSON.parse(localStorage.getItem('soloDndFlowUi')).tips === false), 'Hide tips hides the line, and remembers it');
  await ev(() => { SoloDM.show(); document.querySelector('[data-act="settings"]').click(); }); await settled(p);
  await ev(() => $('sfTipsOn').click()); await settled(p);
  ok(/Milestone/.test(await next()), 'Show next-step tips in the DM tools settings brings it back');
  await ev(() => SoloDM.close());

  // ---------- 7: the right column ----------
  await ev(() => { SoloDM.world().place = 'The drowned chapel'; SoloDM.solo.settings.sceneChaos = 5; SoloFlow.drawScene(); });
  r = await ev(() => ({ title: $('sceneTitle').textContent, facts: $('scenePanel').querySelector('.scene-facts').textContent }));
  ok(r.title === 'The drowned chapel' && /Chaos \?5 in 10/.test(r.facts) && /Terrain/.test(r.facts), 'the scene panel: where you are, terrain, time and chaos (with its glossary ?)', r);
  await p.type('#sceneThreadIn', 'Find the ferryman\'s daughter'); await p.keyboard.press('Enter'); await settled(p);
  ok(await ev(() => /Find the ferryman's daughter/.test($('scenePanel').querySelector('.scene-threads').textContent) && SoloDM.solo.state.threads.some(t => t.name === "Find the ferryman's daughter")), 'Add a thread (Enter) adds an open thread');
  ok(await ev(() => !!document.querySelector('#sceneTools .dm-open-btn') && !document.querySelector('.header-controls .dm-open-btn')), 'DM tools sits beside Open map, not in the header');
  await click('#startFightBtn');
  r = await ev(() => ({ open: $('fightDlg').open, modal: $('fightDlg').matches(':modal'), focus: document.activeElement.id, bar: !!$('fightDlg').querySelector('#combatBar button.primary') }));
  ok(r.open && r.modal && r.focus === 'newEnemyName' && r.bar, 'Start a fight opens a dialog: the foe box has the focus, the fight options are in it', r);
  await p.type('#newEnemyName', 'Goblin Warrior'); await ev(() => onEnemyNameInput()); await ev(() => { $('newEnemyCount').value = 2; }); await click('#fightDlg .inline-group button:not([data-close])');
  r = await ev(() => ({ foes: $('fightFoes').textContent, block: !$('fightBlock').hidden, btn: $('startFightBtn').textContent }));
  ok(/Goblin Warrior/.test(r.foes) && r.block && r.btn === 'Fight these foes', 'added foes are listed in the dialog and their cards show in the right column', r);
  await ev(() => { P.autoMonsters = false; Battle.toggleView && Battle.view && Battle.view(false); });
  await ev(() => $('fightDlg').querySelector('#combatBar button.primary').click()); await settled(p);
  r = await ev(() => { clearTimeout(autoTimer); return { active: S.combat.active, open: $('fightDlg').open, home: $('combatBar').parentNode.id }; });
  ok(r.active && !r.open && r.home === 'fightBlock', 'Start Combat starts the fight, closes the dialog and puts the turn bar back above the foes', r);
  await ev(() => endCombat()); await settled(p);
  ok(await ev(() => $('combatBar').parentNode.id === 'fightDlgBar'), 'after the fight the options go back into the dialog');
  // the party cards
  await ev(async () => { addAlly(); applyCharData({ version: 3, name: 'Seliria', level: '5', appliedLevel: 5, className: 'Wizard', race: 'Elf', hp: '12', maxHp: '32', ac: '12', speed: '30', hitDice: 'd6', stats: { str: 8, dex: 14, con: 12, int: 18, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, { keepShared: true }); saveNow(); switchMember(P.members[0].id); showTab('play'); await settled(); });
  r = await ev(() => [...document.querySelectorAll('#partyRoster .member-face')].map(x => x.getAttribute('aria-label')));
  ok(r.length === 1 && /^Seliria, Wizard 5, you play, \d+ of \d+ hit points\. Show on screen$/.test(r[0]), 'the other member is a card button: name, class, who plays, hit points', r);
  await click('#partyRoster .member-face');
  ok(await ev(() => $('playName').textContent === 'Seliria' && /Aldric/.test($('partyBefore').textContent)), 'clicking it brings Seliria on screen; Aldric is a card above');

  // phones: no sideways scrolling
  await p.setViewport({ width: 390, height: 844 }); await settled(p);
  ok(await ev(() => document.documentElement.scrollWidth <= 390), 'no sideways scrolling at 390 px', await ev(() => document.documentElement.scrollWidth));

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close();
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
