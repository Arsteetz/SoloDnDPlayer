// Redraws: the parts of the screen that did not change are left alone (setHTML in js/utils.js) and a
// redraw reads the sheet and the feature profile once (drawPass in js/party.js, FX.hold). This test
// plays fights step by step and checks, after every step, that the screen is exactly what a full
// redraw from scratch gives. Also: removing the creature whose turn it is, the map's token faces,
// the log scroll, and the Encounter Table's log.
// Run: node tests/redraw.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };

  // two characters, set straight from data (no builder needed)
  await ev(() => {
    const hero = (name, cls, extra) => Object.assign({ version: 3, name, level: '5', appliedLevel: 5, className: cls, race: 'Human', hp: '44', maxHp: '44', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true },
      weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 12, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' }],
      trackers: [{ id: 21, name: 'Second Wind', max: 2, used: 0, recharge: 'short', roll: '1d10+LEVEL', heals: true, desc: 'Bonus Action: regain HP.' }] }, extra || {});
    applyCharData(hero('Tara Vale', 'Fighter')); saveNow();
    addAlly(); applyCharData(hero('Mira Dusk', 'Cleric', { spellAbility: 'wis', stats: { str: 10, dex: 12, con: 14, int: 10, wis: 16, cha: 12 },
      spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 0 } }, spells: [{ id: 31, name: 'Sacred Flame', level: 'Cantrip', damage: '2d8' }, { id: 32, name: 'Guiding Bolt', level: '1', damage: '4d6' }] }), { keepShared: true });
    saveNow(); switchMember('pc-1'); showTab('play');
  });

  // ---------- the screen always equals a full redraw ----------
  const res = await ev(async () => {
    const IDS = ['playHP', 'playStats', 'playNotes', 'playEffects', 'actionsBar', 'saveButtons', 'checkSelect', 'partyRoster', 'btTop', 'btParty', 'btStageBody', 'btLogHead', 'btBottom', 'btHelp'];
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const norm = h => h.replace(/<div class="bt-float[^>]*>[^<]*<\/div>/g, '').replace(/ pulse/g, '').replace(/ shake/g, '').replace(/ class=""/g, '').replace(/ +"/g, '"');
    const snap = () => Object.fromEntries(IDS.map(id => [id, $(id) ? norm($(id).innerHTML) : null]));
    let checks = 0; const diffs = [];
    async function check(label) {
      await Promise.resolve(); await frame();
      const a = snap();
      IDS.forEach(id => { const el = $(id); if (el) lastHTML.delete(el); });      // forget what was drawn: the next redraw rebuilds everything
      drawPlay(); Battle.render(); await frame();
      const c = snap(); checks++;
      IDS.forEach(id => { if (a[id] !== c[id]) { let i = 0; const x = a[id] || '', y = c[id] || ''; while (i < x.length && x[i] === y[i]) i++; diffs.push(`${label} #${id}: "${x.slice(Math.max(0, i - 50), i + 60)}" vs "${y.slice(Math.max(0, i - 50), i + 60)}"`); } });
    }
    const addFoes = (name, n) => { $('newEnemyName').value = name; onEnemyNameInput(); $('newEnemyCount').value = n; addEnemy(); };
    const hp = () => parseInt($('charHP').value) || 0;
    const shut = async () => { await frame(); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    await check('loaded');
    for (const tab of ['character', 'spells', 'inventory', 'play']) { showTab(tab); await check('tab ' + tab); }
    switchMember('pc-2'); await check('switch'); switchMember('pc-1'); await check('switch');
    for (let fight = 0; fight < 3; fight++) {
      S.enemies = []; addFoes('Goblin Warrior', 3); addFoes(fight ? 'Ogre' : 'Wolf', 1); await check('add foes');
      P.members.forEach(m => setControl(m.id, fight === 1 ? 'auto' : 'player')); clearTimeout(autoTimer); P.autoMonsters = false; await check('control');
      if (fight === 2 && window.BattleMap && !BattleMap.on()) { BattleMap.toggle(); await check('map on'); }
      startCombat(); clearTimeout(autoTimer); await check('start');
      for (let t = 0; t < 40 && S.combat.active; t++) {
        clearTimeout(autoTimer);
        const o = S.combat.order[S.combat.turn];
        if (isMemberId(o.id)) {
          if (memberById(o.id).control === 'auto') { autoPCTurn(); clearTimeout(autoTimer); await check('auto character'); }
          else {
            const foe = S.enemies.find(e => e.hp > 0); if (foe) { setTarget(foe.id); await check('target'); }
            if (hp() <= 0) { rollDeathSave(); await check('death save'); }
            else {
              if (S.weapons[0]) { rollAttack(S.weapons[0].id); await check('attack'); }
              const sp = S.spells.find(s => s.damage); if (sp && t % 3 === 0) { try { castSpell(sp.id); } catch (e) {} await shut(); await check('cast'); }
              const tr = S.trackers.find(isActionable); if (tr && t % 4 === 1) { try { useFeature(tr.id); } catch (e) {} await shut(); await check('feature'); }
              if (t % 5 === 2) { Battle.standard('dodge'); await check('dodge'); }
            }
          }
        } else { autoMonsterTurn(S.enemies.find(x => x.id === o.id)); clearTimeout(autoTimer); await check('monster'); }
        if (t === 3) { const foe = S.enemies.find(e => e.hp > 0); if (foe) { setEnemyCondition(foe.id, 'prone', true); await check('foe condition'); } setCondition('poisoned', true); await check('condition'); }
        if (t === 5) { setCondition('poisoned', false); await check('condition off'); Battle.toggleLog(); await check('log drawer'); Battle.toggleLog(); Battle.help = true; Battle.render(); await check('help'); Battle.help = false; }
        if (t === 6) { Battle.setClassic(true); await check('classic'); Battle.setClassic(false); await check('battle view'); }
        if (S.combat.active) { nextTurn(); clearTimeout(autoTimer); await check('next turn'); }
      }
      if (S.combat.active) endCombat(); await check('end');
      P.members.forEach(m => { const d = m.id === P.activeId ? null : m.data; if (d ? +d.hp < 1 : +$('charHP').value < 1) { if (d) { d.hp = '1'; d.deathSaves = { successes: 0, failures: 0 }; } else { $('charHP').value = 1; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); } } });     // a Long Rest needs 1 HP (js/longrest.js)
      partyLongRest(); await check('long rest');
    }
    if (window.BattleMap && BattleMap.on()) BattleMap.toggle();
    return { checks, diffs };
  });
  ok(res.checks > 80 && res.diffs.length === 0, `after each of ${res.checks} steps of three fights, the screen equals a full redraw`, res.diffs.slice(0, 3).join(' || '));

  // ---------- unchanged parts are left alone; a changed control forces its part to redraw ----------
  const kept = await ev(async () => {
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    drawPlay(); await frame();
    const btn = document.querySelector('#actionsBar button'), save = document.querySelector('#saveButtons button');
    drawPlay(); drawPlay(); await frame();
    const sameNodes = btn === document.querySelector('#actionsBar button') && save === document.querySelector('#saveButtons button');
    $('charHP').value = 20; hpChanged(true); drawPlay(); await frame();
    const hpShown = $('playHP').textContent.includes('20/44'), stillSame = btn === document.querySelector('#actionsBar button');
    const sel = $('checkSelect'); const first = sel.options[1];
    sel.value = first.value; sel.dispatchEvent(new Event('input', { bubbles: true }));     // the user touched the control
    drawPlay(); await frame();
    return { sameNodes, hpShown, stillSame, selRedrawn: first !== $('checkSelect').options[1], selKeeps: $('checkSelect').value === first.value };
  });
  ok(kept.sameNodes, 'drawing again with nothing changed keeps the same buttons on the page');
  ok(kept.hpShown && kept.stillSame, 'an HP change redraws the HP bar and leaves the action buttons alone');
  ok(kept.selRedrawn && kept.selKeeps, 'a control the user touched is redrawn on the next draw (and keeps its value)');

  // ---------- removing the creature whose turn it is ----------
  const rm = await ev(async () => {
    const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
    const out = {};
    S.enemies = []; $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 3; addEnemy();
    P.members.forEach(m => { m.control = 'player'; }); P.autoMonsters = false;
    $('charHP').value = 44; hpChanged(true);
    startCombat(); clearTimeout(autoTimer);
    const [g1, g2, g3] = S.enemies.map(e => e.id);
    // a fixed order: Tara, goblin 1, Mira, goblin 2, goblin 3
    const set = () => { S.combat.order = [{ id: 'pc-1', init: 20 }, { id: g1, init: 18 }, { id: 'pc-2', init: 15 }, { id: g2, init: 12 }, { id: g3, init: 9 }].filter(o => isMemberId(o.id) || S.enemies.some(e => e.id === o.id)); };
    set(); S.combat.turn = 1; S.combat.round = 1;                      // goblin 1's turn
    removeEnemy(g1); clearTimeout(autoTimer); await frame();
    out.nextIsMira = S.combat.order[S.combat.turn].id === 'pc-2' && S.combat.round === 1 && P.activeId === 'pc-2';
    out.announced = /Mira Dusk's turn/.test($('log').lastElementChild.textContent);
    // removing someone else keeps the current turn where it is
    removeEnemy(g2); clearTimeout(autoTimer); await frame();
    out.staysMira = S.combat.order[S.combat.turn].id === 'pc-2' && S.combat.round === 1;
    // the last in the order is removed on its turn: the round goes up and the first creature is next
    S.combat.turn = S.combat.order.length - 1; out.lastIsGoblin = S.combat.order[S.combat.turn].id === g3;
    $('newEnemyName').value = 'Wolf'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); clearTimeout(autoTimer);
    const wolf = S.enemies.find(e => /Wolf/.test(e.name)).id;
    S.combat.order = [{ id: 'pc-1', init: 20 }, { id: 'pc-2', init: 15 }, { id: wolf, init: 12 }, { id: g3, init: 9 }]; S.combat.turn = 3; S.combat.round = 1;
    removeEnemy(g3); clearTimeout(autoTimer); await frame();
    out.wraps = S.combat.order[S.combat.turn].id === 'pc-1' && S.combat.round === 2;
    // the last foe is removed on its turn: the fight ends
    S.combat.turn = 2; removeEnemy(wolf); clearTimeout(autoTimer); await frame();
    out.ends = !S.combat.active;
    // out of combat nothing special happens
    $('newEnemyName').value = 'Wolf'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy();
    const n = S.enemies.length; removeEnemy(S.enemies[0].id); out.plain = S.enemies.length === n - 1 && !S.combat.active;
    S.enemies = []; renderEnemies(); renderPlay(); switchMember('pc-1');
    return out;
  });
  ok(rm.nextIsMira && rm.announced, "removing the creature whose turn it is passes the turn to the next in the order (not back to the top)", JSON.stringify(rm));
  ok(rm.staysMira, 'removing another creature keeps the current turn');
  ok(rm.lastIsGoblin && rm.wraps, 'removing the last creature in the order on its turn starts the next round');
  ok(rm.ends && rm.plain, 'removing the last foe on its turn ends the fight; removing a foe out of combat just removes it');

  // ---------- map tokens use the Battle view's faces ----------
  if (await ev(() => !!window.BattleMap)) {
    const faces = await ev(async () => {
      const frame = () => settled();
      $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy();
      $('newEnemyName').value = 'Wolf'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy();
      P.portraits = { 'pc-2': '🧙' };
      startCombat(); clearTimeout(autoTimer); if (!BattleMap.on()) BattleMap.toggle(); await frame(); await frame();
      const tok = k => { const t = document.querySelector(`.bm-tok[data-key="${k}"] span`); return t ? t.textContent : null; };
      const gob = S.enemies.find(e => /Goblin/.test(e.name)), wolf = S.enemies.find(e => /Wolf/.test(e.name));
      const strip = k => { const t = document.querySelector(`#btTop .bt-token[title^="${k}"] .bt-face`); return t ? t.textContent : null; };
      const out = { pc1: tok('pc-1'), pc2: tok('pc-2'), gob: tok('e:' + gob.id), wolf: tok('e:' + wolf.id), stripGob: strip('Goblin'), stripWolf: strip('Wolf') };
      BattleMap.toggle(); endCombat(); S.enemies = []; delete P.portraits; renderEnemies(); renderPlay(); await frame();
      return out;
    });
    ok(faces.pc1 === 'TV' && faces.pc2 === '🧙', "party tokens on the map show the character's initials or portrait", JSON.stringify(faces));
    ok(faces.gob === faces.stripGob && faces.wolf === faces.stripWolf && faces.gob !== faces.wolf, 'foe tokens on the map show the same icon as the turn order');
  }

  // ---------- the log scrolls to the bottom once per click ----------
  const scr = await ev(async () => {
    const l = $('log'); for (let i = 0; i < 60; i++) logMsg('line ' + i);
    await Promise.resolve(); await new Promise(r => setTimeout(r, 0));
    return { bottom: Math.abs(l.scrollHeight - l.clientHeight - l.scrollTop) < 2, n: l.children.length, last: l.lastElementChild.textContent };
  });
  ok(scr.bottom && scr.last === 'line 59', 'after a burst of log lines the log is scrolled to the newest line', JSON.stringify(scr));
  ok(errs.length === 0, 'no page errors on the sheet', errs.slice(0, 3).join(' | '));

  // ---------- Encounter Table: the log changes only what is new ----------
  const q = await settled.page(b); const errs2 = [];
  q.on('pageerror', e => errs2.push('PAGEERR ' + e.message)); q.on('dialog', d => d.accept());
  await q.goto(`file://${ROOT}/engine.html`); await q.evaluate(() => localStorage.clear()); await q.reload(); await settled(q);
  const lg = await q.evaluate(() => {
    const dom = () => [...$('engLog').children].map(d => d.className + '|' + d.textContent).join('\n');
    const want = extra => game.log().slice(-300).map(e => 'ev ev-' + e.type + '|' + e.text).concat(extra || []).join('\n');
    let bad = 0, n = 0, kept = 0; const chk = extra => { n++; if (dom() !== want(extra)) bad++; };
    game = SRDEngine.createGame({ seed: 'redraw-test' }); game.on(() => save()); render(); chk();
    run({ type: 'spawn', monster: 'goblin-warrior', count: 3 }); chk();
    const ids = game.creatures().map(c => c.id);
    for (let i = 0; i < 340; i++) {                                    // past the 300-line window, so lines leave the top
      const first = $('engLog').children[5];
      run({ type: 'heal', target: ids[i % ids.length], amount: 1 }); chk();
      if (first && [...$('engLog').children].includes(first)) kept++;
      if (i % 11 === 0) { logLine({ type: 'note', text: 'note <' + i + '> & "x"' }); chk(['ev ev-note|note <' + i + '> & "x"']); }
      if (i % 17 === 0) { run({ type: 'not-an-action' }); render(); chk(); }
    }
    undo(); chk(); undo(); chk();
    return { n, bad, kept, lines: $('engLog').children.length, logLen: game.log().length };
  });
  ok(lg.n > 300 && lg.bad === 0, `Encounter Table: the log shows the right lines after each of ${lg.n} redraws`, JSON.stringify(lg));
  ok(lg.kept > 300 && lg.lines <= 305, 'Encounter Table: lines already on the page are kept, not rebuilt, and the log stays at 300 lines', JSON.stringify(lg));
  ok(errs2.length === 0, 'no page errors on the Encounter Table', errs2.slice(0, 3).join(' | '));

  console.log(fails ? `${fails} FAILED` : 'ALL PASS');
  await b.close(); process.exit(fails ? 1 : 0);
})();
