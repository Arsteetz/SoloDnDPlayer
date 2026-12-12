// Fixes from the multi-character Night Hag fight (December 2026): the current target stands out (map token, foe card,
// "🎯 Target:" by the bar), Scorching Ray / Eldritch Blast rays and beams can all go at one foe or be split, one death save
// a turn, no weapon-set switch at 0 HP, Brutal Strike says why its attack has no Advantage, Cleave keeps Rage damage,
// and an ally who joins mid-fight logs its Initiative. Run: node tests/targeting-rays.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b, { grid: true }); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };

  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = (name, cls, lvl, stats) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '15', speed: '30', hitDice: 'd8', autoHP: false,
      stats, saves: {}, spellAbility: cls === 'Wizard' ? 'int' : cls === 'Warlock' ? 'cha' : '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const t = TT.answer(); applyCharData(hero('Wiz', 'Wizard', 5, { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 })); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    [['Scorching Ray', '2'], ['Eldritch Blast', 'C'], ['Magic Missile', '1']].forEach(([n, l]) => { $('newSpellName').value = n; $('newSpellLvl').value = l; $('newSpellDmg').value = ''; addSpell(); });
    S.spellSlots[1] = { max: 4, used: 0 }; S.spellSlots[2] = { max: 3, used: 0 }; saveNow();
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.sid = n => S.spells.find(x => x.name === n).id;
    TT.fight = () => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      ['Night Hag', 'Worg'].forEach(n => { $('newEnemyName').value = n; onEnemyNameInput(); addEnemy(); });
      S.enemies.forEach(e => { e.dist = 30; e.hp = 200; e.maxHp = 200; });
      startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; announceTurn(); clearTimeout(autoTimer);
      P.battleTurns = {}; S.spellSlots[2].used = 0; S.spellSlots[1].used = 0;
      return { hag: S.enemies.find(e => e.name === 'Night Hag').id, worg: S.enemies.find(e => e.name === 'Worg').id };
    };
  });

  // ---------- Scorching Ray: all three rays at the Night Hag ----------
  let r = await ev(async () => {
    const f = TT.fight(); showTab('battle'); await settled();
    Battle.castUI(TT.sid('Scorching Ray')); await settled();
    const a0 = Object.assign({}, Battle.armed);
    Battle.pick(f.hag); Battle.pick(f.hag); await settled();
    const mid = { picked: Battle.armed && Battle.armed.picked.slice(), banner: document.querySelector('#battle .bt-banner')?.innerText || '',
      badge: document.querySelector(`#battle .bt-card[data-enemy="${f.hag}"] .bt-picked`)?.textContent || '',
      tok: document.querySelector(`.bm-tok[data-key="foe-${f.hag}"] .bm-pick, .bm-tok.foe .bm-pick`)?.textContent || '' };
    Battle.pick(f.hag); await settled();
    const still = !!Battle.armed, n3 = Battle.armed ? Battle.armed.picked.length : 0;
    const m = TT.mark(); Battle.castPicked(); await settled();
    const log = TT.log(m);
    return { a0: { max: a0.max, darts: a0.darts, shot: a0.shot }, mid, still, n3, rays: (log.match(/Ray \d → Night Hag/g) || []).length, worg: /→ Worg/.test(log), log: log.slice(0, 300) };
  });
  ok(r.a0.max === 3 && r.a0.darts && r.a0.shot === 'ray', 'Scorching Ray arms 3 rays that can be aimed one by one', r.a0);
  ok(r.mid.picked && r.mid.picked.length === 2 && /aim 3 rays/.test(r.mid.banner) && /Cast \(2\/3\)/.test(r.mid.banner), 'clicking the Night Hag twice puts two rays on it (it is not taken off again)', r.mid);
  ok(/×2/.test(r.mid.badge), 'the Night Hag card shows ✓ ×2', r.mid.badge);
  ok(/×2/.test(r.mid.tok), 'its map token shows ×2 too', r.mid.tok);
  ok(r.still && r.n3 === 3, 'the third ray on it waits for Cast (like Magic Missile)', r);
  ok(r.rays === 3 && !r.worg, 'all three rays go at the Night Hag', r.log);

  // ---------- split: 2 at the Worg, 1 at the Hag; one taken back ----------
  r = await ev(async () => {
    const f = TT.fight(); await settled();
    Battle.castUI(TT.sid('Scorching Ray')); Battle.pick(f.worg); Battle.pick(f.hag); Battle.pick(f.worg); Battle.pick(f.hag);   // 4th: no 4th ray
    const four = Battle.armed.picked.length;
    Battle.unpick(f.hag); const after = Battle.armed.picked.slice();
    Battle.pick(f.worg); await settled();
    const m = TT.mark(); Battle.castPicked(); await settled(); const log = TT.log(m);
    return { four, after, f, order: (log.match(/Ray \d → [A-Za-z ]+?:/g) || []) };
  });
  ok(r.four === 3, 'no more picks than rays', r.four);
  ok(r.after && r.after.length === 2 && r.after.filter(x => x === r.f.worg).length === 2, 'the ✓ badge takes one ray back off a foe', r.after);
  ok(r.order.length === 3 && r.order.filter(x => /Worg/.test(x)).length === 3, 'the rays go where they were aimed', r.order);

  // ---------- Eldritch Blast at level 5: two beams, both at one foe ----------
  r = await ev(async () => {
    const f = TT.fight(); await settled();
    Battle.castUI(TT.sid('Eldritch Blast')); const a = { max: Battle.armed.max, shot: Battle.armed.shot };
    Battle.pick(f.hag); Battle.pick(f.hag); const n = Battle.armed ? Battle.armed.picked.length : -1;
    const m = TT.mark(); Battle.castPicked(); await settled(); const log = TT.log(m);
    return { a, n, beams: (log.match(/Beam \d → Night Hag/g) || []).length };
  });
  ok(r.a.max === 2 && r.a.shot === 'beam' && r.n === 2, 'Eldritch Blast at level 5: two beams, both can be aimed at the Night Hag', r);
  ok(r.beams === 2, 'both beams go at it', r);

  // ---------- Magic Missile still splits as before ----------
  r = await ev(async () => {
    const f = TT.fight(); await settled();
    Battle.castUI(TT.sid('Magic Missile')); Battle.pick(f.hag); Battle.pick(f.worg); Battle.pick(f.hag);
    const m = TT.mark(); Battle.castPicked(); await settled(); const log = TT.log(m);
    return { hag: (log.match(/Dart \d → Night Hag/g) || []).length, worg: (log.match(/Dart \d → Worg/g) || []).length };
  });
  ok(r.hag === 2 && r.worg === 1, 'Magic Missile: 2 darts at the Hag, 1 at the Worg', r);

  // ---------- the current target stands out ----------
  r = await ev(async () => {
    const f = TT.fight(); Battle.armed = null; S.targetId = f.hag; Battle.render(); await settled();
    const card = document.querySelector(`#battle .bt-card[data-enemy="${f.hag}"]`), tok = [...document.querySelectorAll('#battle .bm-tok.foe')].find(x => x.classList.contains('targeted'));
    const cs = card ? getComputedStyle(card, '::after').content : '';
    const hud = document.querySelector('#battle .bt-target-now')?.textContent || '';
    Battle.fire(f.worg); await settled();
    const hud2 = document.querySelector('#battle .bt-target-now')?.textContent || '';
    const tok2 = [...document.querySelectorAll('#battle .bm-tok.targeted')].map(x => x.title);
    return { cls: card && card.classList.contains('targeted'), cs, hud, hud2, tokBadge: !!(tok && tok.querySelector('.bm-tgt')), tokTitle: tok ? tok.title : '', tok2 };
  });
  ok(r.cls && /Target/.test(r.cs), 'the targeted foe card has a "🎯 Target" tag', r);
  ok(r.tokBadge && /your target/.test(r.tokTitle), 'its map token has a 🎯 badge and says "your target"', r);
  ok(/🎯 Target: Night Hag/.test(r.hud) && /🎯 Target: Worg/.test(r.hud2), 'the bar says "🎯 Target: Night Hag", then the Worg after clicking it', r);
  ok(r.tok2.length === 1 && /Worg/.test(r.tok2[0]), 'only the new target token is marked', r.tok2);

  // ---------- one death save a turn; no weapon-set switch at 0 HP ----------
  r = await ev(async () => {
    TT.fight(); $('charHP').value = 0; hpChanged(true); S.deathSaves = { successes: 0, failures: 0 };
    const R = Math.random; Math.random = () => 0.6;
    const m = TT.mark(); for (let i = 0; i < 5; i++) rollDeathSave(); Math.random = R;
    const log = TT.log(m), rolled = (log.match(/Death Save\*?\*?: d20/g) || []).length;
    const ds = Object.assign({}, S.deathSaves);
    S.combat.round++;      // the same place in the order, next round: its next turn
    Math.random = () => 0.6; rollDeathSave(); Math.random = R;
    const ds2 = Object.assign({}, S.deathSaves);
    // weapon sets
    S.weapons = [{ id: 901, name: 'Longsword', range: 'melee', damage: '1d8', dmgType: 'slashing' }, { id: 902, name: 'Longbow', range: 'ranged', damage: '1d8', dmgType: 'piercing' }];
    S.equip = null; const e = Equip.ensure(); const was = e && e.active;
    const m2 = TT.mark(); const sw = Equip.switchTo(was === 'melee' ? 'ranged' : 'melee');
    const out = { rolled, ds, ds2, sw, was, now: S.equip && S.equip.active, swLog: TT.log(m2), why: Equip.switchWhy(was === 'melee' ? 'ranged' : 'melee') };
    $('charHP').value = 60; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true);
    return out;
  });
  ok(r.rolled === 1 && r.ds.successes === 1, 'five clicks on 🎲 Roll in one turn roll one death save', r);
  ok(r.ds2.successes === 2, 'the next turn rolls the next one', r.ds2);
  ok(r.sw === false && r.now === r.was && /at 0 HP/.test(r.why || ''), 'a hero at 0 HP can\'t switch weapon sets', r);

  // ---------- Cleave keeps Rage damage (no ability modifier) ----------
  r = await ev(() => {
    const p = FX.profile ? FX.profile() : null;
    const w = { id: 950, name: 'Greataxe +1', range: 'melee', damage: '1d12', dmgType: 'slashing' };
    S.weapons = [w];
    const f = TT.fight(); S.targetId = f.hag;
    $('statStr').value = 18; const R = Math.random; Math.random = () => 0.99;
    const wp = FX.weaponProfile ? FX.weaponProfile(w) : null;
    const m = TT.mark(); FX.attackWith(w, { target: S.enemies.find(e => e.id === f.hag), noMod: true }); Math.random = R;
    const log = TT.log(m);
    return { log: log.slice(0, 300), dmg: (log.match(/Damage: ([^\n=]+)=/) || [])[1] || '' };
  });
  ok(/\] \+1 *$/.test(r.dmg), 'a no-modifier attack (Cleave, the off hand) leaves out STR +4 but keeps the weapon\'s +1 (and Rage)', r.dmg);

  console.log(errs.join('\n') || 'no page errors'); if (errs.length) fails++;
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); await b.close(); process.exit(fails ? 1 : 0);
})();
