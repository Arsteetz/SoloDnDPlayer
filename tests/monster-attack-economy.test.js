// A monster's action economy on its own turn (js/monsters.js attackWhy / actionWhy, checked in combat.js enemyAttack):
// one Attack action, as many attacks as its Multiattack says (1 without one), on every path that rolls its attacks.
// Run: node tests/monster-attack-economy.test.js [app folder]
//   1. the bug: a Deer (no Multiattack) picked in the bar and clicked on the hero six times attacks once, then is refused
//   2. its card's attack button and a direct enemyAttack call: the same one attack
//   3. Multiattack: a Brown Bear makes two attacks (Bite, Claw), not three
//   4. the next round it attacks again
//   5. off its turn (an Opportunity Attack, a hero's turn): not limited
//   6. Let the AI decide: the Bear's two attacks (or its Dodge / held action), then nothing more by hand
//   7. an ability used as its action: an Adult Red Dragon's Scorching Ray replaces one of its three Rends
//   8. Undo of an attack gives the attack back
//   9. one Bonus Action a turn: a second use by hand is refused, it greys out, its attacks are untouched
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
  await p.evaluate(() => { P.autoMonsters = false; });   // the monsters are played by hand here (a fresh browser has them play themselves, NP-08)
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = name => ({ version: 3, name, level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '900', maxHp: '900', ac: '5', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.make = async name => { const t = TT.answer(); applyCharData(TT.hero(name)); await Promise.race([syncFeatures(), wait(30000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = [{ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; $('charMaxHP').value = 900; $('charHP').value = 900; hpChanged(true); saveNow(); };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.count = (from, re) => (TT.log(from).match(re) || []).length;
    TT.fight = async name => {
      clearTimeout(autoTimer); if (S.combat.active) endCombat(); S.enemies = []; $('charHP').value = 900; hpChanged(true);
      $('newEnemyName').value = name; onEnemyNameInput(); addEnemy();
      const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 3000; e.fearless = true; e.dist = 5; e.initBonus = -40; S.targetId = e.id;
      startCombat(); clearTimeout(autoTimer); await settled(); return e;
    };
    TT.drawn = () => new Promise(r => requestAnimationFrame(() => r()));
    TT.redraw = async () => { Battle.render(); await TT.drawn(); await settled(); };
    TT.cur = () => S.combat.order[S.combat.turn].id;
    TT.toFoe = async e => { for (let k = 0; k < 6 && TT.cur() !== e.id; k++) nextTurn(); clearTimeout(autoTimer); await TT.redraw(); };
    TT.toHero = async () => { for (let k = 0; k < 6 && !isMemberId(TT.cur()); k++) nextTurn(); clearTimeout(autoTimer); await TT.redraw(); };
    TT.bar = () => [...document.querySelectorAll('#btBottom .bt-act')].map(x => x.querySelector('.a-name').textContent + (x.classList.contains('armed') ? ' [armed]' : '') + (x.classList.contains('blocked') ? ' [off]' : ''));
    TT.act = name => [...document.querySelectorAll('#btBottom .bt-act')].find(x => x.querySelector('.a-name').textContent === name);
    TT.heroCard = () => document.querySelector(`#btParty .bt-pc[data-member="${P.activeId}"]`);
  });
  await ev(() => TT.make('Bram'));

  // ---------- 1. the reported bug ----------
  let r = await ev(async () => {
    const e = await TT.fight('Deer'); await TT.toFoe(e); const out = {};
    TT.act('Ram').click(); await TT.redraw();
    const m0 = TT.mark();
    for (let i = 0; i < 6; i++) { const c = TT.heroCard(); if (c) c.click(); await TT.redraw(); }
    out.rams = TT.count(m0, /Deer: Ram → Bram/g); out.refused = /🚫 Deer can't attack: it has already attacked this turn/.test(TT.log(m0));
    out.bar = TT.bar(); out.still = TT.cur() === e.id;
    return out;
  });
  ok(r.rams === 1, 'a Deer picked in the bar and clicked on the hero six times attacks once', r.rams);
  ok(r.refused && r.still, 'the other clicks are refused with the reason; it is still its turn', r);
  ok(r.bar.some(x => /^Ram.*\[off\]/.test(x)), 'Ram is greyed out in the bar once it has attacked', r.bar);

  // ---------- 2. its card's button and a direct call ----------
  r = await ev(async () => {
    const e = await TT.fight('Deer'); await TT.toFoe(e); const m0 = TT.mark();
    for (let i = 0; i < 3; i++) enemyAttack(e.id, 0, P.activeId);
    await TT.redraw();
    return TT.count(m0, /Deer: Ram → Bram/g);
  });
  ok(r === 1, 'enemyAttack called three times on its turn (card button, keyboard, any path) rolls once', r);

  // ---------- 3, 4, 5. Multiattack, next round, off its turn ----------
  r = await ev(async () => {
    const e = await TT.fight('Brown Bear'); await TT.toFoe(e); const out = {};
    let m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); enemyAttack(e.id, 1, P.activeId); enemyAttack(e.id, 1, P.activeId);
    out.first = TT.count(m0, /Brown Bear: (Bite|Claw) → Bram/g); out.why = /Multiattack/.test(TT.log(m0));
    await TT.toHero(); m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); enemyAttack(e.id, 0, P.activeId);
    out.offTurn = TT.count(m0, /Brown Bear: Bite → Bram/g);
    await TT.toFoe(e); m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); enemyAttack(e.id, 1, P.activeId); enemyAttack(e.id, 0, P.activeId);
    out.next = TT.count(m0, /Brown Bear: (Bite|Claw) → Bram/g);
    return out;
  });
  ok(r.first === 2 && r.why, 'a Brown Bear (Multiattack: Bite and Claw) makes two attacks, the third is refused', r);
  ok(r.offTurn === 2, 'off its own turn (Opportunity Attacks, a hero\'s turn) its attacks are not counted', r.offTurn);
  ok(r.next === 2, 'on its next turn it has its two attacks again', r.next);

  // ---------- 6. Let the AI decide ----------
  r = await ev(async () => {
    const e = await TT.fight('Brown Bear'); await TT.toFoe(e); const m0 = TT.mark();
    Battle.aiTurn(e.id); const after = TT.count(m0, /Brown Bear: (Bite|Claw) → Bram/g);
    enemyAttack(e.id, 0, P.activeId); const more = TT.count(m0, /Brown Bear: (Bite|Claw) → Bram/g);
    await settled(1100); clearTimeout(autoTimer);
    return { after, more };
  });
  // the AI may attack, Dodge or hold: either way its action is spent and nothing more comes by hand
  ok(r.after <= 2 && r.more === r.after, 'Let the AI decide: its Multiattack at most (or a Dodge / held action), nothing more by hand after', r);

  // ---------- 7. an ability as part of its action ----------
  r = await ev(async () => {
    const e = await TT.fight('Adult Red Dragon'); await TT.toFoe(e); const out = {};
    const abs = Monsters.abilities(e); const si = abs.findIndex(a => /Scorching Ray/.test(a.name));
    out.has = si >= 0; if (si < 0) return out;
    const rend = e.attacks.findIndex(a => a.name === 'Rend');
    let m0 = TT.mark(); for (let i = 0; i < 3; i++) enemyAttack(e.id, rend, P.activeId);
    Monsters.click(e.id, si, P.activeId);
    out.rends = TT.count(m0, /Adult Red Dragon: Rend → Bram/g); out.rayRefused = /🚫 Adult Red Dragon can't (use|cast) Scorching Ray/.test(TT.log(m0));
    await TT.toHero(); await TT.toFoe(e);
    m0 = TT.mark(); Monsters.click(e.id, si, P.activeId); for (let i = 0; i < 3; i++) enemyAttack(e.id, rend, P.activeId);
    out.ray = /casts \*?\*?Scorching Ray|Scorching Ray/.test(TT.log(m0)); out.rends2 = TT.count(m0, /Adult Red Dragon: Rend → Bram/g);
    return out;
  });
  ok(r.has && r.rends === 3 && r.rayRefused, 'an Adult Red Dragon: three Rends, then Scorching Ray (it replaces one attack) is refused', r);
  ok(r.ray && r.rends2 === 2, 'Scorching Ray first: two Rends are left', r);

  // ---------- 9. one Bonus Action a turn ----------
  r = await ev(async () => {
    const e = await TT.fight('Pirate Captain'); e.dist = 10; await TT.toFoe(e); const out = {};
    const ab = Monsters.abilities(e).find(x => x.slot === 'bonus'); out.name = ab && ab.name; if (!ab) return out;
    const re = new RegExp(`Pirate Captain: ${ab.name}`, 'g');
    let m0 = TT.mark(); Monsters.use(e.id, ab.name, [P.activeId]); delete (e.uses || {})[ab.name]; Monsters.use(e.id, ab.name, [P.activeId]);
    out.uses = TT.count(m0, re); out.refused = /🚫 Pirate Captain can't use .*: it has already used its Bonus Action this turn/.test(TT.log(m0));
    await TT.redraw(); out.bar = TT.bar();
    m0 = TT.mark(); enemyAttack(e.id, 0, P.activeId); out.attack = TT.count(m0, /Pirate Captain: .* → Bram/g);
    await TT.toHero(); delete (e.uses || {})[ab.name]; m0 = TT.mark(); Monsters.use(e.id, ab.name, [P.activeId]); out.offTurn = TT.count(m0, re);
    await TT.toFoe(e); delete (e.uses || {})[ab.name]; m0 = TT.mark(); Monsters.use(e.id, ab.name, [P.activeId]); out.next = TT.count(m0, re);
    return out;
  });
  ok(r.name && r.uses === 1 && r.refused, 'a Bonus Action ability (Pirate Captain) is used once on its turn, the second is refused', r);
  ok((r.bar || []).some(x => x.startsWith(r.name) && /\[off\]/.test(x)), 'it greys out in the bar once used', r.bar);
  ok(r.attack === 1, 'its Bonus Action does not use up its Attack action', r.attack);
  ok(r.offTurn === 1 && r.next === 1, 'off its turn it is not counted; on its next turn it has its Bonus Action again', r);

  // ---------- 8. Undo (it reloads the page: last) ----------
  r = await ev(async () => {
    const e = await TT.fight('Deer'); await TT.toFoe(e); saveNow(); await settled(); Undo.flush();
    enemyAttack(e.id, 0, P.activeId); saveNow(); await settled(); Undo.flush();
    return { used: (e._atk || {}).used, saved: /"_atk"/.test(localStorage.getItem('soloDndSave') || '') };
  });
  ok(r.used === 1 && r.saved, 'the attack it made this turn is kept in the save', r);
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await new Promise(res => setTimeout(res, 700)); await settled(p);
  r = await ev(() => {
    clearTimeout(autoTimer); const e = S.enemies.find(x => x.name === 'Deer'), cur = S.combat.order[S.combat.turn].id;
    if (!e || cur !== e.id) return { notTurn: true };
    const n0 = $('log').children.length; enemyAttack(e.id, 0, P.activeId);
    return { again: ([...$('log').children].slice(n0).map(x => x.textContent).join('\n').match(/Deer: Ram → Bram/g) || []).length };
  });
  ok(r.again === 1, 'Undo of its attack gives the attack back', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(`\n${n - fails}/${n} passed`);
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
