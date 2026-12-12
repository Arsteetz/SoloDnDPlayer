// Bugs from the design critique: the oracle's likelihoods show the chosen oracle's real odds (Solo flow and the Adventure page),
// the combat screen at 1280 x 720 (the grid keeps its room, Action / Bonus Action / Reaction all show), the welcome line and the
// log's scroll, old "⚡ Sync Features" lines, Map Prep's labels, and Start Combat with only foes at 0 HP.
// Run: node tests/critique-fixes.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b, { grid: true }); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
  await p.setViewport({ width: 1280, height: 720 });
  await p.goto(`file://${ROOT}/index.html`);
  await ev(() => { localStorage.clear(); localStorage.setItem('soloDndPacksOn', JSON.stringify({ all: true })); }); await p.reload(); await settled(p);

  // ---------- the oracle's odds ----------
  const odds = await ev(() => { const s = SoloDM.solo, o = s.oracles(); return Object.keys(o).filter(k => k !== 'npc').map(k => { const orc = o[k];
    let y = 0; for (let r = 1; r <= 20; r++) { const t = r + (orc.mods.possible || 0); const res = (orc.results.find(x => x[0] <= t && t <= x[1]) || orc.results[orc.results.length - 1])[2]; if (/^Yes/.test(res)) y++; }
    return [k, y * 5, SRDEngine.solo.likeLabels(k).find(x => x[0] === 'possible')[1]]; }); });
  ok(odds.length > 1 && odds.every(([, y, l]) => l === `Possible · ${y}% yes`), 'each oracle labels Possible with its own Yes odds', odds);
  const flow = await ev(() => { SoloFlow.draw(); return { opts: [...document.querySelectorAll('#sfLike option')].map(o => o.textContent), oracle: SoloDM.solo.settings.oracle }; });
  ok(flow.opts.length === 7 && !flow.opts.some(t => /50\/50/.test(t)) && flow.opts.join() === (await ev(k => SRDEngine.solo.likeLabels(k).map(x => x[1]).join(), flow.oracle)), 'the Solo flow lists the active oracle\'s odds', flow);
  await ev(() => { SoloDM.open(); if (!document.querySelector('[data-set="oracle"]')) document.querySelector('[data-act="settings"]').click(); }); await settled(p);
  await ev(() => { const s = document.querySelector('[data-set="oracle"]'); s.value = 'tsat1'; s.dispatchEvent(new Event('change', { bubbles: true })); SoloDM.close(); });
  ok(await ev(() => document.querySelector('#sfLike option[value="possible"]').textContent === SRDEngine.solo.likeLabels('tsat1').find(x => x[0] === 'possible')[1]), 'changing the oracle in the DM drawer redraws the Solo flow');

  // ---------- Start Combat with only foes at 0 HP ----------
  const zero = await ev(() => { showTab('play'); $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy();
    S.enemies.forEach(e => { e.hp = 0; }); const n0 = $('log').children.length; startCombat(); return { active: S.combat.active, log: [...$('log').children].slice(n0).map(x => x.textContent).join(' ') }; });
  ok(!zero.active && /at 0 HP/.test(zero.log), 'only foes at 0 HP: no fight, and the log says why', zero);

  // ---------- combat at 1280 x 720 ----------
  const pal = { version: 3, name: 'Aldric', level: '5', appliedLevel: 5, className: 'Paladin', race: 'Human', hp: '44', maxHp: '44', ac: '18', speed: '30', hitDice: 'd10', autoHP: false, spellAbility: 'cha',
    stats: { str: 16, dex: 10, con: 14, int: 8, wis: 12, cha: 16 }, saves: { wis: true, cha: true },
    weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 12, name: 'Shortbow', ability: 'dex', dmgDice: '1d6', dmgType: 'Piercing', isProf: true, range: 'ranged' }],
    trackers: [{ id: 21, name: 'Lay on Hands', max: 25, used: 0, recharge: 'long' }],
    spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 2, used: 0 } },
    spells: ['Bless', 'Cure Wounds', 'Heroism', 'Aid', 'Zone of Truth', 'Find Steed'].map((n, i) => ({ id: 31 + i, name: n, level: i < 3 ? '1' : '2' })) };
  await ev(d => { applyCharData(d); saveNow(); showTab('play'); S.enemies = []; $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy();
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o => o.id === P.activeId); if (i >= 0) S.combat.turn = i; Battle.render(); }, pal);
  await settled(p);
  const lay = await ev(() => { const r = s => document.querySelector(s).getBoundingClientRect(); const bar = document.querySelector('#btBottom .bt-bar');
    const g = k => r(`#btBottom .bt-group.g-${k}`); const help = document.querySelector('#btMapSlot .bm-help');
    return { mapShown: Math.round(r('#btStage').bottom - r('#btMapSlot .bm-scroll').top), help: Math.round(help.getBoundingClientRect().height), title: help.title,
      reactRight: Math.round(g('reaction').right), barRight: Math.round(bar.getBoundingClientRect().right), rows3: bar.classList.contains('rows3'), bottom: Math.round(r('#btBottom').height) }; });
  ok(lay.help < 20 && /Each square is 5 ft/.test(lay.title), 'the map help is one line, the whole text in its tooltip', lay);
  ok(lay.mapShown >= 140, 'the grid gets real height at 1280 x 720', lay);
  ok(lay.rows3 && lay.reactRight <= lay.barRight, 'Action, Bonus Action and Reaction all show (three slim rows)', lay);
  ok(lay.bottom <= 290, 'the bar is not much taller for it', lay);
  await p.setViewport({ width: 1600, height: 950 }); await new Promise(r => setTimeout(r, 400)); await settled(p);
  ok(await ev(() => !document.querySelector('#btBottom .bt-bar').classList.contains('rows3')), 'a wider window goes back to two rows by itself');
  await ev(() => endCombat()); await settled(p);

  // ---------- the log: welcome line, newest line on view, old button name ----------
  await ev(() => { $('log').insertAdjacentHTML('afterbegin', '<div class="log-entry">👋 <strong>Welcome!</strong> Press 🧝 New Character at the top.</div>');
    for (let i = 0; i < 60; i++) logMsg('line ' + i); logMsg('*Press ⚡ Sync Features to add its trackers and pick its skill.*'); saveNow(); localStorage.setItem('soloDndTab', 'character'); });
  await p.reload(); await settled(p);
  const lg = await ev(() => { const t = $('log').textContent; showTab('play'); const l = $('log'); return { welcome: /Welcome!/.test(t), old: /⚡ Sync Features/.test(t), now: /Press ↻ Re-sync/.test(t), gap: l.scrollHeight - l.clientHeight - l.scrollTop }; });
  ok(!lg.welcome, 'with a character made, the welcome line leaves the log', lg);
  ok(!lg.old && lg.now, 'an old line naming ⚡ Sync Features names the ↻ Re-sync button', lg);
  ok(lg.gap <= 1, 'Play opens the log at its newest line', lg);

  // ---------- Map Prep ----------
  const mp = await ev(() => { showTab('mapprep'); const lab = id => { const e = $(id); const l = e && e.closest('label'); return l ? l.textContent.trim() : ''; }; return { cols: lab('mpNewCols'), rows: lab('mpNewRows'), from: lab('mpFromPlay') }; });
  ok(mp.cols === 'Width' && mp.rows === 'Height', 'the new map\'s width and height boxes are labelled', mp);
  ok(!mp.from || /Play map/.test(mp.from), 'the Play map list says what it is', mp);

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
