// Monster turns played by hand (js/battle.js foeItems, foeArm, foeHit, aiTurn) unless 🤖 Monsters play themselves is on (once Auto attack).
// Run: node tests/monster-turns.test.js [app folder]
//   1. Monsters play themselves is on in a fresh browser (UI overhaul Phase 3, NP-08); the Battle bar has the switch; this test then turns it off
//   2. a monster's turn: its attacks and abilities fill the bottom bar, the banner says what to do
//   3. pick an attack, then click a hero card: it attacks that hero; the cards show its chance; it stays picked; Esc drops it
//   4. Let the AI decide: it plays that one turn and the turn passes; Space does not skip ahead; off once it has acted by hand
//   5. End its turn with no attack;  6. number keys pick its attacks;  7. a hero's armed attack does not carry over (End turn)
//   8. Auto attack on: the computer plays it; switched off before its turn runs, it waits for you
//   9. the classic Play bar says Monsters play themselves
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.make = async (name, cls, lvl) => { const t = TT.answer(); applyCharData(TT.hero(name, cls, lvl)); await Promise.race([syncFeatures(), wait(30000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = [{ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; $('charHP').value = 60; hpChanged(true); saveNow(); };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fight = async (name = 'Goblin Warrior') => {
      clearTimeout(autoTimer); if (S.combat.active) endCombat(); S.enemies = []; $('charHP').value = 60; hpChanged(true);
      $('newEnemyName').value = name; onEnemyNameInput(); addEnemy();
      const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 300; e.fearless = true; e.dist = 5; e.initBonus = -40; S.targetId = e.id;
      startCombat(); clearTimeout(autoTimer); await settled(); return e;
    };
    // Battle.render() draws on the next animation frame (slow under load): a frame asked for after it runs after that draw
    TT.drawn = () => new Promise(r => requestAnimationFrame(() => r()));
    TT.toFoe = async e => { for (let k = 0; k < 6 && S.combat.order[S.combat.turn].id !== e.id; k++) nextTurn(); clearTimeout(autoTimer); Battle.render(); await TT.drawn(); await settled(); };
    TT.cur = () => S.combat.order[S.combat.turn].id;
    TT.bar = () => [...document.querySelectorAll('#btBottom .bt-act')].map(x => x.querySelector('.a-name').textContent + (x.classList.contains('armed') ? ' [armed]' : '') + (x.classList.contains('blocked') ? ' [off]' : ''));
    TT.act = name => [...document.querySelectorAll('#btBottom .bt-act')].find(x => x.querySelector('.a-name').textContent === name);
    TT.banner = () => (document.querySelector('#btStageBody .bt-banner') || {}).textContent || '';
    TT.heroCard = () => document.querySelector(`#btParty .bt-pc[data-member="${P.activeId}"]`);
    TT.redraw = async () => { Battle.render(); await TT.drawn(); await settled(); };
  });
  await ev(() => TT.make('Bram', 'Fighter', 3));

  // ---------- 1 ----------
  let r = await ev(async () => { const auto = P.autoMonsters; P.autoMonsters = false; const e = await TT.fight(); await TT.redraw(); const box = document.querySelector('.bt-top-btns .bt-automon'); return { auto, box: box && box.textContent.trim(), on: box && box.querySelector('input').checked }; });
  ok(r.auto === true && r.box === '🤖 Monsters play themselves' && r.on === false, 'Monsters play themselves is on in a fresh browser, and the Battle bar has the switch (off here)', r);

  // ---------- 2 ----------
  r = await ev(async () => {
    const e = S.enemies[0]; const out = { heroBar: TT.bar().includes('Scimitar') };
    await TT.toFoe(e);
    out.bar = TT.bar(); out.banner = TT.banner(); out.end = (document.querySelector('#btBottom .bt-end') || {}).textContent;
    out.filters = !!document.querySelector('#btBottom .bt-filters'); out.hud = (document.querySelector('#btBottom .foe-hud') || {}).textContent;
    return out;
  });
  ok(!r.heroBar, 'the hero\'s bar has no monster attacks');
  ok(r.bar.join() === 'Scimitar,Shortbow,Let the AI decide', 'its turn: its attacks fill the bar, with Let the AI decide', r.bar);
  ok(/Goblin Warrior's turn: pick its attack in the bar below, then click the hero it goes for/.test(r.banner) && /End its turn/.test(r.end || '') && !r.filters, 'the banner says what to do; End its turn', [r.banner, r.end]);

  // ---------- 3 ----------
  r = await ev(async () => {
    const e = S.enemies[0], out = {};
    TT.act('Scimitar').click(); await TT.redraw();
    out.bar = TT.bar(); out.banner = TT.banner(); const c = TT.heroCard(); out.valid = c.classList.contains('valid'); out.odds = (c.querySelector('.bt-foe-odds') || {}).textContent;
    const m0 = TT.mark(); c.click(); await TT.redraw();
    out.log = TT.log(m0); out.still = TT.bar(); out.turn = TT.cur() === e.id;
    const m1 = TT.mark(); TT.heroCard().click(); await TT.redraw(); out.second = (TT.log(m1).match(/Scimitar → Bram/g) || []).length; out.secondWhy = /🚫 Goblin Warrior can't attack: it has already attacked this turn/.test(TT.log(m1));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await TT.redraw();
    out.esc = [TT.bar().join(), TT.heroCard().classList.contains('valid')];
    out.ai = Battle.aiTurn(e.id);
    nextTurn(); clearTimeout(autoTimer); out.passed = isMemberId(TT.cur());
    return out;
  });
  ok(r.bar[0] === 'Scimitar [armed]' && /Goblin Warrior: Scimitar: click the hero it goes for/.test(r.banner), 'picking Scimitar arms it', [r.bar, r.banner]);
  ok(r.valid && /🎯 \d+%/.test(r.odds || ''), 'the hero card is a target and shows its chance to hit', r.odds);
  ok(/Goblin Warrior: Scimitar → Bram/.test(r.log) && r.turn, 'clicking the hero makes the attack; still its turn', r.log.slice(0, 120));
  // a Goblin Warrior has no Multiattack: one attack on its turn, a second click is refused and its attacks grey out
  ok(r.still[0] === 'Scimitar [armed] [off]' && r.second === 0 && r.secondWhy, 'it stays picked; a second attack in the same turn is refused (no Multiattack)', [r.still, r.second]);
  ok(r.esc[0] === 'Scimitar [off],Shortbow [off],Let the AI decide [off]' && !r.esc[1], 'Esc puts it down; the AI is off once it has acted', r.esc);
  ok(r.ai === false && r.passed, 'Let the AI decide does nothing after a hand-played attack; End passes the turn');

  // ---------- 4 ----------
  r = await ev(async () => {
    const e = S.enemies[0]; await TT.toFoe(e); const m0 = TT.mark();
    TT.act('Let the AI decide').click(); await TT.redraw();
    const out = { banner: TT.banner(), bar: TT.bar() };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true })); out.spaceHeld = TT.cur() === e.id;
    out.again = Battle.aiTurn(e.id);
    await settled(1100); out.log = TT.log(m0); out.passed = isMemberId(TT.cur());
    return out;
  });
  ok(/The AI is playing Goblin Warrior's turn/.test(r.banner) && r.bar.every(x => /\[off\]/.test(x)), 'while the AI plays, the banner says so and the bar is off', r);
  ok(r.spaceHeld && r.again === false, 'Space and a second click do not skip ahead while it plays');
  ok(/The AI plays Goblin Warrior's turn/.test(r.log) && (r.log.match(/Goblin Warrior: (Scimitar|Shortbow) → Bram/g) || []).length === 1 && r.passed, 'the AI attacks once and the turn passes', r.log.slice(0, 300));

  // ---------- 5, 6, 7 ----------
  r = await ev(async () => {
    const e = S.enemies[0], out = {};
    Battle.arm('weapon', 77); out.heroArmed = !!Battle.armed;
    Battle.endTurn(); clearTimeout(autoTimer); await TT.toFoe(e); out.carried = !!Battle.armed; out.cardValid = document.querySelector(`[data-enemy="${e.id}"]`).classList.contains('valid');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true })); await TT.redraw(); out.key = TT.bar()[1];
    const m0 = TT.mark(); document.querySelector('#btBottom .bt-end').click(); clearTimeout(autoTimer);
    out.skip = [isMemberId(TT.cur()), /→ Bram/.test(TT.log(m0))];
    return out;
  });
  ok(r.heroArmed && !r.carried && !r.cardValid, 'a hero\'s armed attack does not carry over into the monster\'s turn', r);
  ok(r.key === 'Shortbow [armed]', 'number keys pick its attacks', r.key);
  ok(r.skip.join() === 'true,false', 'End its turn with no attack passes the turn', r.skip);

  // ---------- abilities ----------
  r = await ev(async () => { const e = await TT.fight('Young Red Dragon'); await TT.toFoe(e); const bar = TT.bar(); nextTurn(); clearTimeout(autoTimer); return bar; });
  ok(r.includes('Fire Breath') && r.includes('Rend'), 'its abilities are in the bar too', r);

  // ---------- 8 ----------
  r = await ev(async () => {
    const e = await TT.fight(); setAutoMonsters(true); const m0 = TT.mark();
    nextTurn(); await TT.redraw(); const out = { bar: TT.bar(), banner: TT.banner() };
    await settled(1100); out.log = TT.log(m0); out.passed = isMemberId(TT.cur());
    nextTurn(); setAutoMonsters(false); const m1 = TT.mark(); await settled(1100); await TT.redraw();
    out.off = [TT.cur() === e.id, /→ Bram/.test(TT.log(m1)), TT.bar().join()];
    nextTurn(); clearTimeout(autoTimer); endCombat();
    return out;
  });
  ok(!r.bar.includes('Scimitar') && /Goblin Warrior's turn…/.test(r.banner), 'Auto attack: no bar to pick from', r);
  ok(/Goblin Warrior: (Scimitar|Shortbow) → Bram/.test(r.log) && r.passed, 'Auto attack: the computer plays it and the turn passes', r.log.slice(0, 200));
  ok(r.off[0] && !r.off[1] && r.off[2] === 'Scimitar,Shortbow,Let the AI decide', 'switched off before its turn ran: it waits for you', r.off);

  // ---------- review fixes ----------
  r = await ev(async () => {
    const out = {};
    // ticking Auto attack after a hand-played attack: no second turn
    let e = await TT.fight(); await TT.toFoe(e);
    TT.act('Scimitar').click(); await TT.redraw(); const m0 = TT.mark(); TT.heroCard().click(); await TT.redraw();
    setAutoMonsters(true); await settled(1100); out.once = (TT.log(m0).match(/Goblin Warrior: (Scimitar|Shortbow) → Bram/g) || []).length;
    setAutoMonsters(false); clearTimeout(autoTimer);
    // a greyed-out button and its number key do nothing (Let the AI decide is 3, off once it acted)
    out.offRun = TT.act('Let the AI decide').getAttribute('onclick');
    // a stale picked attack does not eat Esc on the next turn
    TT.act('Scimitar').click(); await TT.redraw(); nextTurn(); clearTimeout(autoTimer); await TT.redraw();
    let seen = 0; const l = ev => { if (ev.key === 'Escape') seen++; }; document.addEventListener('keydown', l);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); document.removeEventListener('keydown', l); out.escSeen = seen;
    // a monster's name is text, not HTML
    e = await TT.fight(); e.name = '<img src=x onerror="window.__xss=1">'; await TT.toFoe(e); await settled();
    out.xss = [!!document.querySelector('#btBottom .bt-glabel img'), !!window.__xss];
    nextTurn(); clearTimeout(autoTimer); endCombat();
    return out;
  });
  ok(r.once === 1, 'ticking Auto attack after a hand-played attack does not give it a second turn', r.once);
  ok(!r.offRun, 'a greyed-out monster button does nothing', r.offRun);
  ok(r.escSeen === 1, 'a picked attack left from an ended turn does not eat Esc', r.escSeen);
  ok(r.xss.join() === 'false,false', "a monster's name is not run as HTML in the bar", r.xss);

  // ---------- 9 ----------
  r = await ev(() => { renderCombatBar(); return ($('combatBar').querySelector('.auto-mon') || {}).textContent; });
  ok(/🤖 Monsters play themselves/.test(r || ''), 'the classic bar says Monsters play themselves', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
