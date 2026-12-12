// "Melee or Ranged" monster attacks (kind melee_or_ranged: Spear, Dagger, Javelin, Handaxe...): melee within reach, thrown beyond it.
//   node tests/melee-or-ranged.test.js [path to SoloPlay]
//   1. Range.foeReach reads them as a melee attack that can be thrown; melee and ranged attacks read as before
//   2. a Gladiator at 5 ft attacks in melee: no Disadvantage, Advantage on a Prone hero, the odds on its card agree
//   3. beyond its reach the Spear is thrown: a ranged attack, Disadvantage at long range, out of range past the long range
//   4. a ranged-only attack with a hero next to it still has Disadvantage
//   5. a foe whose only weapon is a Spear holds heroes in its reach (Opportunity Attacks)
//   6. DM Mode: with a hero next to it a Spear is not "fired at point-blank range"; a real shot still switches to melee
//   7. a thrown hit is not a melee hit for the features that answer one
//   8. DM Mode's planner counts a thrown weapon as something to shoot with, and the log says thrown or melee
//   9. on the map any hero within 5 ft of the foe gives its ranged attack Disadvantage, not only the target
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const answer = async () => { for (let i = 0; i < 10; i++) { await settled(p); const open = await ev(() => $('modalOverlay').style.display === 'flex'); if (!open) continue;
    await ev(() => { if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const cbs = [...document.querySelectorAll('.skill-modal-cb')].filter(c => !c.disabled); if (cbs.length) { cbs.slice(0, 4).forEach(c => { if (!c.checked) c.click(); }); const okb = document.querySelector('#modalContent button'); if (okb) okb.click(); } }); } };

  await ev(() => { $('charName').value = 'Brakka'; ABILS.forEach((a, i) => $(`stat${cap(a)}`).value = [16, 14, 14, 8, 10, 10][i]); $('charClass').value = 'Fighter'; handleClassChange(); });
  const s = ev(() => syncFeatures()); await answer(); await s;
  await ev(() => { if ($('modalOverlay').style.display === 'flex' && typeof closeModal === 'function') closeModal(); });
  await ev(() => { $('newEnemyName').value = 'Gladiator'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); });
  await ev(() => { S.enemies.forEach(e => { e.hp = e.maxHp = 300; }); $('charMaxHP').value = 500; $('charHP').value = 500; });
  await ev(() => { startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o => o.id === 'pc-1'); S.combat.turn = i; announceTurn(); clearTimeout(autoTimer); });
  await settled(p);

  // ---------- 1. how the attack is read ----------
  const g = await ev(() => { const e = S.enemies[0]; const i = e.attacks.findIndex(a => a.name === 'Spear'); return { i, kind: e.attacks[i] && e.attacks[i].kind, r: Range.foeReach(e.attacks[i]) }; });
  ok(g.i >= 0 && g.kind === 'melee_or_ranged', 'the Gladiator\'s Spear is a "melee_or_ranged" attack', g.kind);
  ok(g.r.ranged === false && g.r.reach === 5 && g.r.thrown === true && g.r.normal === 20 && g.r.long === 60, 'read as a melee attack (reach 5 ft) that can be thrown 20/60 ft', g.r);
  const rd = await ev(() => ({
    melee: Range.foeReach({ name: 'Scimitar', kind: 'melee', reach: 5 }), ranged: Range.foeReach({ name: 'Shortbow', kind: 'ranged', range: [80, 320] }),
    jav: Range.foeReach({ name: 'Javelin', kind: 'melee_or_ranged', reach: 10, range: [30, 120] }), none: Range.foeReach(null), save: Range.foeReach({ name: 'Bash', kind: 'save' }) }));
  ok(rd.melee.ranged === false && rd.melee.reach === 5 && !rd.melee.thrown, 'a melee attack reads as before', rd.melee);
  ok(rd.ranged.ranged === true && rd.ranged.normal === 80 && rd.ranged.long === 320, 'a ranged attack reads as before', rd.ranged);
  ok(rd.jav.ranged === false && rd.jav.reach === 10 && rd.jav.thrown && rd.jav.long === 120, 'a Bugbear\'s Javelin: reach 10 ft, thrown 30/120 ft', rd.jav);
  ok(rd.none.ranged === false && rd.none.reach === 5 && rd.save.ranged === false, 'no attack and a save ability read as before');

  // ---------- 2. at 5 ft: melee ----------
  const logsAfter = f => ev(async f => { const n0 = $('log').children.length; await (0, eval)(`(${f})`)(); clearTimeout(autoTimer); return [...$('log').children].slice(n0).map(x => x.innerText).join(' || '); }, f.toString());
  const ctx5 = await ev(i => { const e = S.enemies[0]; e.dist = 5; return Range.foeCtx(e, e.attacks[i]); }, g.i);
  ok(ctx5.ranged === false && ctx5.within5 === true && !ctx5.hostileNearby && !ctx5.longRange, 'at 5 ft the Spear is a melee attack (no "enemy within 5 ft")', ctx5);
  let dis = 0, text = '';
  for (let k = 0; k < 6; k++) { text = await logsAfter(`() => { const e = S.enemies[0]; e.dist = 5; $('charHP').value = 500; S.conditions = {}; enemyAttack(e.id, ${g.i}); }`); if (/Disadvantage/.test(text)) dis++; }
  ok(/Gladiator: Spear/.test(text) && dis === 0, 'enemyAttack at 5 ft rolls without Disadvantage', text.slice(0, 160));
  const prone = await ev(i => { const e = S.enemies[0]; e.dist = 5; const m = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: {} }, { target: { id: 'pc-1', conditions: { prone: true } }, ranged: false, within5: true, ...Range.foeCtx(e, e.attacks[i]), reasons: [], dis: false }); return { adv: m.adv, dis: m.dis }; }, g.i);
  ok(prone.adv.some(x => /prone/.test(x)) && !prone.dis.length, 'a Prone hero within 5 ft is hit with Advantage, as by any melee attack', prone);
  const odds = await ev(i => { Battle.render(); const e = S.enemies[0]; e.dist = 5; const a = e.attacks[i];
    const m = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: {} }, { target: { id: 'pc-1', conditions: {} }, ranged: a.kind === 'ranged', within5: true, ...Range.foeCtx(e, a, 'pc-1'), reasons: [], dis: false }); return m.mode || 'normal'; }, g.i);
  ok(odds !== 'dis', 'the odds for it are not at Disadvantage', odds);

  // ---------- 3. beyond reach: thrown ----------
  const c15 = await ev(i => { const e = S.enemies[0]; e.dist = 15; return { ctx: Range.foeCtx(e, e.attacks[i]), inR: Range.foeInRange(e, e.attacks[i]) }; }, g.i);
  ok(c15.ctx.ranged === true && !c15.ctx.within5 && !c15.ctx.hostileNearby && !c15.ctx.longRange && c15.inR, 'at 15 ft it is thrown: a ranged attack at normal range', c15);
  const c40 = await ev(i => { const e = S.enemies[0]; e.dist = 40; return { ctx: Range.foeCtx(e, e.attacks[i]), inR: Range.foeInRange(e, e.attacks[i]) }; }, g.i);
  ok(c40.ctx.ranged === true && !!c40.ctx.longRange && c40.inR, 'at 40 ft it is thrown at long range', c40);
  text = await logsAfter(`() => { const e = S.enemies[0]; e.dist = 40; $('charHP').value = 500; enemyAttack(e.id, ${g.i}); }`);
  ok(/Gladiator: Spear/.test(text) && /Disadvantage: .*long range/.test(text), 'enemyAttack at 40 ft rolls with Disadvantage (long range)', text.slice(0, 200));
  text = await logsAfter(`() => { const e = S.enemies[0]; e.dist = 100; enemyAttack(e.id, ${g.i}); }`);
  ok(/can't reach: 100 ft away, Spear reaches 60 ft/.test(text), 'past its long range it can\'t reach, and the log names the 60 ft', text.slice(0, 160));

  // ---------- 4. a ranged-only attack up close ----------
  const bow = await ev(() => { const e = S.enemies[0]; e.dist = 5; const a = { name: 'Shortbow', kind: 'ranged', toHit: 4, range: [80, 320], damage: [{ dice: '1d6+2', type: 'piercing' }] };
    const c = Range.foeCtx(e, a); const m = SRDEngine.rules.d20Modifiers('attack', { id: e.id, conditions: {} }, { target: { id: 'pc-1', conditions: {} }, ranged: true, within5: false, ...c, reasons: [], dis: false }); return { c, dis: m.dis }; });
  ok(bow.c.ranged === true && bow.c.hostileNearby === true && bow.dis.some(x => /within 5 ft/.test(x)), 'a Shortbow with a hero within 5 ft still has Disadvantage', bow);

  // ---------- 5. reach: Opportunity Attacks ----------
  const reach = await ev(i => { const e = S.enemies[0]; const all = e.attacks; e.attacks = [all[i]]; e.dist = 5; const near = Range.reachersOf('pc-1').length; e.dist = 15; const far = Range.reachersOf('pc-1').length; e.attacks = all; e.dist = 5; return { near, far }; }, g.i);
  ok(reach.near === 1 && reach.far === 0, 'a foe armed only with a Spear holds a hero within 5 ft in its reach, and not one 15 ft away', reach);

  // ---------- 6. DM Mode: what the log says ----------
  const ai = await ev(i => {
    if (!window.SoloDM) return null;
    const e = S.enemies[0]; e.fearless = true; const all = e.attacks; const spear = all[i];
    const solo = SoloDM.solo; const mt = solo.monsterTurn; const out = {};
    const t = S.combat.order.findIndex(o => o.id === e.id); S.combat.turn = t;
    const run = (d, idx) => { e.dist = d; e._mv = null; delete e._atk; $('charHP').value = 500; S.conditions = {}; if (S.deathSaves) S.deathSaves = { successes: 0, failures: 0 };
      solo.monsterTurn = c => ({ action: 'attack', attackIndex: idx, targetId: 'pc-1', why: 'backs off and fires', text: `${c.name} attacks (backs off and fires) [AI 80].` });
      const n0 = $('log').children.length; autoMonsterTurn(e); clearTimeout(autoTimer); return [...$('log').children].slice(n0).map(x => x.innerText).join(' || '); };
    try {
      e.attacks = [spear]; out.spear = run(5, 0);
      e.attacks = [spear, { name: 'Pistol', kind: 'ranged', toHit: 4, range: [30, 90], damage: [{ dice: '1d10+2', type: 'piercing' }] }]; out.pistol = run(5, 1);
      out.pistolFar = run(20, 1);
    } finally { solo.monsterTurn = mt; e.attacks = all; }
    S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); Battle.render();
    return out; }, g.i);
  if (!ai) ok(false, 'DM Mode is loaded');
  else {
    ok(!/point-blank|instead of shooting/.test(ai.spear) && /Gladiator: Spear/.test(ai.spear) && !/Disadvantage/.test(ai.spear), 'a Spear with a hero next to it is not "fired at point-blank range": it attacks in melee', ai.spear.slice(0, 200));
    ok(/in its face and uses Spear instead of shooting/.test(ai.pistol) && /Gladiator: Spear/.test(ai.pistol), 'a foe told to shoot with a hero next to it switches to its Spear as its melee attack', ai.pistol.slice(0, 200));
    ok(/keeps its distance and fires Pistol/.test(ai.pistolFar), 'at range it still "keeps its distance and fires"', ai.pistolFar.slice(0, 160));
  }

  // ---------- 7. a thrown hit is not a melee hit (features that answer a melee hit: retaliation, "hit by a melee attack roll") ----------
  const inc = await ev(i => {
    if (!window.FX || !FX.incoming) return null;
    const e = S.enemies[0]; const real = FX.incoming; const seen = { near: null, far: null }; let key = 'near';
    FX.incoming = function (typed, ctx) { if (ctx && ctx.attack && ctx.source === e) seen[key] = !!ctx.melee; return real.apply(this, arguments); };
    try {
      for (const [k, d] of [['near', 5], ['far', 15]]) { key = k; for (let n = 0; n < 40 && seen[k] === null; n++) { e.dist = d; $('charHP').value = 500; S.conditions = {}; enemyAttack(e.id, i); clearTimeout(autoTimer); } }
    } finally { FX.incoming = real; e.dist = 5; $('charHP').value = 500; }
    return seen; }, g.i);
  if (!inc) ok(false, 'the features layer is loaded');
  else {
    ok(inc.near === true, 'a Spear hit from 5 ft reaches your features as a melee hit', inc);
    ok(inc.far === false, 'a Spear thrown from 15 ft does not count as a melee hit', inc);
  }

  // ---------- 8. DM Mode planner: a thrown weapon is something to shoot with ----------
  const pl = await ev(i => {
    if (!window.SoloDM) return null;
    const e = S.enemies[0]; e.fearless = true; const all = e.attacks; const spear = all[i];
    const solo = SoloDM.solo; const mt = solo.monsterTurn; const out = {}; let seen = null;
    const t = S.combat.order.findIndex(o => o.id === e.id); S.combat.turn = t;
    const run = (d, idx, why) => { e.dist = d; e._mv = null; delete e._atk; $('charHP').value = 500; S.conditions = {}; if (S.deathSaves) S.deathSaves = { successes: 0, failures: 0 };
      solo.monsterTurn = (c, ctx) => { seen = ctx.attacks.map(a => a.name + ':' + !!a.ranged).join(','); return { action: 'attack', attackIndex: idx, targetId: 'pc-1', why, text: `${c.name} attacks (${why}) [AI 80].` }; };
      const n0 = $('log').children.length; autoMonsterTurn(e); clearTimeout(autoTimer); return [...$('log').children].slice(n0).map(x => x.innerText).join(' || '); };
    try {
      e.attacks = [spear, { name: 'Club', kind: 'melee', toHit: 4, reach: 5, damage: [{ dice: '1d4+2', type: 'bludgeoning' }] }];
      out.far = run(15, 0, 'keeps its distance'); out.flagsSpear = seen;
      out.near = run(5, 0, 'keeps its distance');
      out.out = run(200, 0, 'keeps its distance');
      out.plain = run(5, 0, '');
      e.attacks = [spear, { name: 'Shortbow', kind: 'ranged', toHit: 4, range: [80, 320], damage: [{ dice: '1d6+2', type: 'piercing' }] }];
      run(30, 1, 'keeps its distance'); out.flagsBow = seen;
    } finally { solo.monsterTurn = mt; e.attacks = all; e.dist = 5; }
    S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); Battle.render();
    return out; }, g.i);
  if (!pl) ok(false, 'DM Mode is loaded');
  else {
    ok(pl.flagsSpear === 'Spear:true,Club:false', 'the planner is told a foe with a Spear has something to throw (a Club is not)', pl.flagsSpear);
    ok(pl.flagsBow === 'Spear:false,Shortbow:true', 'with a bow as well, the bow is its ranged attack, not the Spear', pl.flagsBow);
    ok(/keeps its distance and throws Spear \[AI 80\]/.test(pl.far) && /Gladiator: Spear/.test(pl.far) && !/Nothing to shoot with/.test(pl.far), 'from 15 ft it "keeps its distance and throws Spear"', pl.far.slice(0, 200));
    ok(/within reach and uses Spear in melee \[AI 80\]/.test(pl.near) && !/Disadvantage/.test(pl.near), 'with the hero in reach the log says it uses the Spear in melee', pl.near.slice(0, 200));
    ok(/moves up to throw Spear/.test(pl.out), 'out of range it "moves up to throw"', pl.out.slice(0, 200));
    ok(/Gladiator attacks \(\) \[AI 80\]|Gladiator attacks/.test(pl.plain) && !/throws|in melee/.test(pl.plain.split('||')[0]), 'a plain attack with the Spear keeps its plain line', pl.plain.slice(0, 120));
  }

  // ---------- 9. on the map: any hero within 5 ft gives a ranged attack Disadvantage ----------
  const near = await ev(async i => {
    if (!window.BattleMap) return null;
    const e = S.enemies[0]; const bow = { name: 'Shortbow', kind: 'ranged', toHit: 4, range: [80, 320], damage: [{ dice: '1d6+2', type: 'piercing' }] };
    const wasOn = BattleMap.on(); if (!wasOn) BattleMap.toggle(); await settled();
    const st = BattleMap.state(); const keep = JSON.stringify(st.tokens); const out = {};
    const ally = { id: 'pc-test-2', data: { hp: 20, maxHp: 20, conditions: {} } };
    try {
      st.tokens['pc-1'] = { x: 1, y: 1 }; st.tokens['e:' + e.id] = { x: 6, y: 1 };           // 25 ft from the target
      out.d = BattleMap.feet(e, 'pc-1');
      out.alone = Range.foeCtx(e, bow, 'pc-1').hostileNearby;
      P.members.push(ally); st.tokens[ally.id] = { x: 7, y: 1 };                              // an ally next to the foe
      out.dAlly = BattleMap.feet(e, ally.id);
      out.withAlly = Range.foeCtx(e, bow, 'pc-1').hostileNearby;
      out.spear = Range.foeCtx(e, e.attacks[i], 'pc-1');                                       // thrown at the far hero
      out.atAlly = Range.foeCtx(e, e.attacks[i], ally.id);                                     // the ally itself: melee
      ally.data.hp = 0; out.allyDown = Range.foeCtx(e, bow, 'pc-1').hostileNearby; ally.data.hp = 20;
      ally.data.conditions = { stunned: true }; out.allyStunned = Range.foeCtx(e, bow, 'pc-1').hostileNearby; ally.data.conditions = {};
      st.tokens[ally.id] = { x: 9, y: 1 }; out.allyAway = Range.foeCtx(e, bow, 'pc-1').hostileNearby;
    } finally {
      const k = P.members.indexOf(ally); if (k >= 0) P.members.splice(k, 1);
      Object.keys(st.tokens).forEach(k2 => delete st.tokens[k2]); Object.assign(st.tokens, JSON.parse(keep));
      if (!wasOn) BattleMap.toggle();
    }
    return out; }, g.i);
  if (!near) ok(false, 'the map is loaded');
  else {
    ok(near.d === 25 && near.alone === false, 'a foe 25 ft from its target with nobody next to it shoots normally', near);
    ok(near.dAlly === 5 && near.withAlly === true, 'another hero within 5 ft of it gives the shot Disadvantage');
    ok(near.spear.ranged === true && near.spear.hostileNearby === true, 'the same for a Spear thrown past that hero', near.spear);
    ok(near.atAlly.ranged === false && near.atAlly.within5 === true && !near.atAlly.hostileNearby, 'attacking the adjacent hero itself is plain melee', near.atAlly);
    ok(near.allyDown === false && near.allyStunned === false && near.allyAway === false, 'a hero at 0 HP, a Stunned one or one 15 ft away does not count', [near.allyDown, near.allyStunned, near.allyAway]);
  }

  ok(errs.length === 0, 'no page errors', errs.slice(0, 3).join(' | '));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
