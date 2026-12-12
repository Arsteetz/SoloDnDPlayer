// The combat screen's layout (Product Definition, Page structure > Combat screen): turn order over the party and the grid, the log
// down the right with a "Write what happens" box, the grid in the middle in place of the foe cards (they fold into a drawer under
// it), a "Left this turn" strip across the screen, then the Active combatant, Action | Bonus Action | Reaction side by side and
// End turn, with the filters under the groups. Also: the detail box keeps to the focused button through a redraw under a resting mouse.
// Run: node tests/combat-screen.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b, { grid: true }); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };

  const sorcerer = { version: 3, name: 'Ash', level: '5', appliedLevel: 5, className: 'Sorcerer', race: 'Human', hp: '32', maxHp: '32', ac: '13', speed: '30', hitDice: 'd6', autoHP: false, spellAbility: 'cha',
    stats: { str: 8, dex: 14, con: 14, int: 10, wis: 12, cha: 18 }, saves: { con: true, cha: true },
    weapons: [{ id: 11, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee', thrown: true }],
    trackers: [{ id: 21, name: 'Sorcery Points', max: 5, used: 1, recharge: 'long', desc: 'Font of Magic.' }],
    spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 0 } },
    spells: [{ id: 31, name: 'Fire Bolt', level: 'Cantrip', damage: '2d10 Fire' }, { id: 32, name: 'Shield', level: '1' }, { id: 33, name: 'Flame Blade', level: '2', damage: '3d6 Fire' },
      { id: 34, name: 'Hold Person', level: '2' }, { id: 35, name: 'Fireball', level: '3', damage: '8d6 Fire' }] };
  await ev(d => { applyCharData(d); saveNow(); showTab('play');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy();
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer);
    const i = S.combat.order.findIndex(o => o.id === P.activeId); if (i >= 0) S.combat.turn = i; Battle.render(); }, sorcerer);
  await settled(p);
  const box = s => ev(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) }; }, s);

  // ---------- the regions ----------
  const top = await box('#btTop'), log = await box('#btLog'), party = await box('#btParty'), stage = await box('#btStage'), bottom = await box('#btBottom');
  ok(log.t === top.t && log.l >= top.r && log.b === stage.b, 'the log runs down the right beside the turn order and the grid', { top, log, stage });
  ok(party.r <= stage.l && party.t === stage.t && party.t >= top.b, 'party on the left, grid in the middle, under the turn order');
  ok(bottom.t >= stage.b && bottom.l === 0 && bottom.w === 1600 && bottom.b <= 950, 'the bar spans the bottom and fits in the window', bottom);

  // ---------- the grid in place of the cards ----------
  ok(await ev(() => $('btStage').classList.contains('map-main') && !!document.querySelector('#btStageBody details.bt-foe-drawer:not([open]) .bt-card')), 'with the grid on, the foe cards sit in a closed drawer');
  const sc = await box('#btMapSlot .bm-scroll');
  ok(sc.b <= stage.b && sc.h >= 250 && await ev(() => $('btStage').scrollHeight <= $('btStage').clientHeight + 1), 'the grid fits the middle: no second scrollbar around it', { sc, stage });
  ok(await ev(() => getComputedStyle(document.querySelector('#btMapSlot .bm-scroll')).maxHeight) === 'none', 'the grid grows with the window (no fixed cap)');
  await ev(() => { const d = document.querySelector('.bt-foe-drawer'); d.open = true; }); await settled(p);
  ok(await ev(() => Battle.foesOpen === true), 'opening the drawer is remembered');
  await ev(() => { lastHTML.delete($('btStageBody')); Battle.render(); }); await settled(p);
  ok(await ev(() => document.querySelector('.bt-foe-drawer').open && document.querySelector('.bt-foe-drawer .bt-card').offsetHeight > 0), 'it stays open through a redraw, cards showing');
  await ev(() => { document.querySelector('.bt-foe-drawer').open = false; }); await settled(p);
  // the token whose turn it is is scrolled into view on a new turn
  await ev(() => { const st = BattleMap.state(); st.tokens[String(P.activeId)].y = st.rows - 4; const s = document.querySelector('#btMapSlot .bm-scroll'); s.scrollTop = 0;
    const i = S.combat.order.findIndex(o => !isMemberId(o.id)); S.combat.turn = i; Battle.render(); }); await settled(p);
  await ev(() => { document.querySelector('#btMapSlot .bm-scroll').scrollTop = 0; const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; Battle.render(); }); await settled(p);
  const vis = await ev(() => { const t = document.querySelector('#btMapSlot .bm-tok.current').getBoundingClientRect(), s = document.querySelector('#btMapSlot .bm-scroll').getBoundingClientRect(); return t.top >= s.top && t.bottom <= s.bottom; });
  ok(vis, 'a new turn scrolls the grid to the token whose turn it is');

  // ---------- Left this turn (named "Ash's turn" on your own turn since UI overhaul Phase 3) ----------
  const left = await box('#btBottom .bt-left'), row = await box('#btBottom .bt-hotrow');
  ok(left && left.b <= row.t && left.w >= 1500, '"Left this turn" is one strip across the screen, above the bar', left);
  const lt = await ev(() => document.querySelector('#btBottom .bt-left').textContent.replace(/\s+/g, ' '));
  ok(/Ash's turn/.test(lt) && /30 \/ 30 ft/.test(lt) && /Sorcery Points 4\/5/.test(lt) && await ev(() => document.querySelectorAll('#btBottom .bt-left .bt-mark').length === 3 && document.querySelectorAll('#btBottom .bt-left .bt-slotgrp').length === 3),
    'it holds action, bonus action, reaction, movement, spell slots and class resources', lt);

  // ---------- Active | Action | Bonus Action | Reaction | End turn, filters under ----------
  const act = await box('#btBottom .bt-active');
  ok(act && act.l < 30 && /Ash/.test(await ev(() => document.querySelector('.bt-active').textContent)) && /AC 13/.test(await ev(() => document.querySelector('.bt-active').textContent)) && await ev(() => !!document.querySelector('.bt-active .hp-bar, .bt-active [class*=hp]')), 'the Active box at the bottom left: portrait, name, HP and AC');
  const gs = await ev(() => [...document.querySelectorAll('#btBottom .bt-group')].map(g => { const r = g.getBoundingClientRect(); return [g.querySelector('.bt-glabel').textContent.trim(), Math.round(r.left), Math.round(r.top)]; }));
  ok(gs.slice(0, 3).map(g => g[0]).join('|') === 'Action|Bonus Action|Reaction' && gs[0][2] === gs[1][2] && gs[1][2] === gs[2][2] && gs[0][1] < gs[1][1] && gs[1][1] < gs[2][1], 'Action, Bonus Action and Reaction side by side', gs);
  const end = await box('#btBottom .bt-end'), fl = await box('#btBottom .bt-filters'), bar = await box('#btBottom .bt-bar');
  ok(end.l > bar.r - 2 && fl.t >= bar.b && /Show/.test(await ev(() => document.querySelector('.bt-filters').textContent)), 'End turn on the right, the filters under the groups', { end, fl, bar });
  ok(await ev(() => [...document.querySelectorAll('#btBottom .bt-group')].every(g => g.scrollHeight <= g.clientHeight + 1)), 'no group needs scrolling up and down: two rows of buttons');
  ok(await ev(() => { const n = [...document.querySelectorAll('#btBottom .bt-act[data-uid]')]; const k = n.map(x => (x.querySelector('.bt-key') || { dataset: {} }).dataset.key).filter(Boolean); return k.slice(0, 3).join(''); }) === '123', 'number keys still follow the order on screen');
  // a fighter-like turn with no reaction: the Reaction group still stands, and says so
  await ev(() => Battle.setFilter('common')); await settled(p);
  ok(await ev(() => { const g = document.querySelector('#btBottom .bt-group.g-reaction'); return !!g && g.classList.contains('empty') && /No reaction/.test(g.textContent); }), 'an empty Reaction group stays and says "No reaction"');
  await ev(() => Battle.setFilter('all')); await settled(p);

  // ---------- an enemy's turn played by hand: the same places show the enemy ----------
  await ev(() => { const i = S.combat.order.findIndex(o => !isMemberId(o.id)); S.combat.turn = i; Battle.render(); }); await settled(p);
  const fa = await ev(() => document.querySelector('#btBottom .bt-active').textContent.replace(/\s+/g, ' '));
  ok(/Goblin/.test(fa) && /AC 15/.test(fa) && await ev(() => document.querySelector('#btBottom .bt-active').classList.contains('foe')), 'on its turn the Active box shows the enemy', fa);
  ok(await ev(() => !!document.querySelector('#btBottom .bt-left.foe-hud') && !document.querySelector('#btBottom .bt-filters')), 'the strip names it, and there are no filters on its turn');
  await ev(() => { const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; Battle.render(); }); await settled(p);

  // ---------- Write what happens ----------
  const before = await ev(() => document.querySelectorAll('#log .log-entry').length);
  await p.click('#btLogWrite'); await p.keyboard.type('Ash ducks behind the altar. 1'); await p.keyboard.press('Enter'); await settled(p);
  const last = await ev(() => { const e = [...document.querySelectorAll('#log .log-entry')].pop(); return { t: e.textContent, k: e.dataset.kind, d: e.dataset.day, n: document.querySelectorAll('#log .log-entry').length, box: $('btLogWrite').value }; });
  ok(last.n === before + 1 && last.t === 'Ash ducks behind the altar. 1' && last.k === 'story' && last.d === String(await ev(() => Journal.today())) && last.box === '', 'Enter in the write box adds a story line for today and empties the box', last);
  ok(await ev(() => !Battle.armed), 'typing a 1 in the box does not press bar button 1');
  await ev(() => { $('btLogWrite').value = '<img src=x onerror="window.__xss=1">'; Battle.writeLog(); }); await settled(p);
  ok(await ev(() => !window.__xss && !document.querySelector('#log img')), 'what is typed is shown as text');
  await ev(() => saveNow && saveNow()); await p.reload(); await settled(p);
  ok(await ev(() => /Ash ducks behind the altar/.test($('log').textContent)), 'the line is saved');

  // ---------- the detail box stays with the focused button when the bar is redrawn under a resting mouse ----------
  await ev(() => { Battle.setFilter('spells'); }); await settled(p);
  const tag = n => ev(n => { const x = [...document.querySelectorAll('#btBottom .bt-act')].find(b => b.querySelector('.a-name').textContent === n); x.dataset.t = n; }, n);
  await tag('Fire Bolt'); await p.hover('#btBottom .bt-act[data-t="Fire Bolt"]');
  await tag('Hold Person'); await p.focus('#btBottom .bt-act[data-t="Hold Person"]');
  await ev(() => { lastHTML.delete($('btBottom')); Battle.render(); }); await settled(p);
  await new Promise(r => setTimeout(r, 400));          // the browser's own mouseover after a redraw comes on a timer
  const det = await ev(() => { const d = $('btDetail'); return d && d.style.display !== 'none' ? d.textContent : ''; });
  ok(/Hold Person/.test(det) && /DC 15 WIS/.test(det), 'a redraw under a resting mouse leaves the box on the focused button', det.slice(0, 60));
  await p.mouse.move(5, 5); await tag('Fire Bolt'); await p.hover('#btBottom .bt-act[data-t="Fire Bolt"]');
  ok(/Fire Bolt/.test(await ev(() => $('btDetail').textContent)), 'moving the mouse onto another button still shows that one');

  // ---------- no grid: cards back in the middle ----------
  await ev(() => { document.activeElement.blur(); BattleMap.toggle(); }); await settled(p);
  ok(await ev(() => !document.querySelector('.bt-foe-drawer') && document.querySelectorAll('#btStageBody > .bt-cards .bt-card').length === 2), 'without the grid the foe cards fill the middle as before');
  await p.setViewport({ width: 1366, height: 768 }); await settled(p);
  const small = await box('#btBottom');
  ok(small.b <= 768 && await ev(() => document.querySelector('#btBottom .bt-end').getBoundingClientRect().bottom <= 768), 'a 1366 x 768 laptop: the bar and End turn are on screen', small);

  ok(!errs.length, 'no page errors', errs.join(' | '));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('TEST CRASHED', e); process.exit(1); });
