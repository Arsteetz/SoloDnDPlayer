// Leftovers of audit batch 6: what a monster's hold deals each turn, one hero at a time, pushes written "ft", automatic hits.
// Run: node tests/trapper-marut-push.test.js
//   1. a Trapper's Smother deals its 3d6+3 Bludgeoning + 1d6 Acid at the start of each of the held hero's turns, until they are free
//      or it is dead; a grapple from an older save (no damage kept with it) deals none
//   2. it smothers one hero at a time: its own turn keeps its hold, and the button is refused for a second hero
//   3. a hold that comes with an attack does the same (Animated Rug of Smothering), and a Shambling Mound engulfs one at a time
//   4. pushes the packs write "ft": on a failed save (Force Blast), after a hit's save (Baphomet's Gore), with a hit (Unerring Slam);
//      none when the save is made; the SRD's "feet" wording still pushes
//   5. Mirror Image does not answer an automatic hit, and still answers an attack roll
//   6. a Marut's Blazing Edict deals its 45 Radiant whatever the save; only a failure Stuns
//   7. the Rules Browser shows "auto-hit" for Unerring Slam, not "+0"
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    TT.sheet = (race, choices) => applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race, hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [], choices: choices || {} });
    TT.sheet('Dwarf'); await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // a fight with one foe, 5 ft away, on its turn; the monsters are played by hand unless a test calls autoMonsterTurn itself
    TT.setup = (foeName, conds) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      S.conditions = conds || {}; $('charHP').value = 400; saveNow();
      if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';      // the sheet's own monster turns, not the Toolbox's moods (it may Dodge)
      $('newEnemyName').value = foeName; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.fearless = true; e.dist = 5;
      startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); return e;
    };
    // the monster's own automatic turn, n rounds in a row; the log and the HP the hero lost
    TT.auto = async (e, rounds = 1) => {
      const m0 = TT.mark(), hp = +$('charHP').value;
      for (let k = 0; k < rounds; k++) { if (k) { TT.turnOf(TT.bram); TT.turnOf(e.id); } autoMonsterTurn(e); clearTimeout(autoTimer); await settled(); }
      return { log: TT.log(m0), lost: hp - +$('charHP').value };
    };
  });


  await ev(() => {
    TT.hp = () => +$('charHP').value;
    TT.next = () => { nextTurn(); clearTimeout(autoTimer); };
    TT.ab = (e, re) => Monsters.abilities(e).find(a => re.test(a.name) || re.test(a.text));
  });

  // ---------- 1. Trapper: Smother's damage at the start of the held hero's turns ----------
  let r = await ev(async () => {
    const out = {}, e = TT.setup('Trapper', { stunned: { source: 'manual' } }); out.have = !!e.monster; if (!out.have) return out;
    let m0 = TT.mark(); Monsters.use(e.id, 'Smother', [TT.bram]); await settled(); out.use = TT.log(m0);
    out.kept = JSON.parse(JSON.stringify((S.conditions.grappled || {}).mon || {})).dmg;
    TT.dice(0.5); let hp = TT.hp(); m0 = TT.mark(); TT.turnOf(TT.bram); await settled(); out.first = { log: TT.log(m0), lost: hp - TT.hp() };
    hp = TT.hp(); m0 = TT.mark(); TT.turnOf(e.id); out.foeTurn = hp - TT.hp(); TT.turnOf(TT.bram); await settled(); out.second = { log: TT.log(m0), lost: hp - TT.hp() };
    // an older save's grapple: nothing kept with it
    delete S.conditions.grappled.mon.dmg; hp = TT.hp(); m0 = TT.mark(); TT.turnOf(e.id); TT.turnOf(TT.bram); await settled(); out.old = { log: TT.log(m0), lost: hp - TT.hp() };
    // free: no more
    const e2 = TT.setup('Trapper', { stunned: { source: 'manual' } }); Monsters.use(e2.id, 'Smother', [TT.bram]); await settled();
    delete S.conditions.grappled; renderConditions(); hp = TT.hp(); TT.turnOf(TT.bram); TT.turnOf(e2.id); TT.turnOf(TT.bram); await settled(); out.free = hp - TT.hp();
    // the Trapper is dead: no more
    const e3 = TT.setup('Trapper', { stunned: { source: 'manual' } }); Monsters.use(e3.id, 'Smother', [TT.bram]); await settled();
    e3.hp = 0; hp = TT.hp(); m0 = TT.mark(); TT.turnOf(TT.bram); await settled(); out.dead = { log: TT.log(m0), lost: hp - TT.hp() };
    TT.dice(null); return out;
  });
  const packs = r.have;
  if (!packs) console.log('SKIP the Trapper and the Marut: the private Monsters of the Multiverse pack is not installed');
  else {
    ok(/Bram is Grappled/.test(r.use) && !/3d6\+3/.test(r.use) && /deprived of air/.test(r.use), 'Smother grapples; its by-hand note no longer lists the damage, and keeps the rest', r.use.slice(0, 500));
    ok(JSON.stringify(r.kept) === JSON.stringify([{ dice: '3d6+3', type: 'bludgeoning' }, { dice: '1d6', type: 'acid' }]), 'the damage is kept with the Grappled condition (it is saved with the character)', r.kept);
    ok(r.first.lost === 19 && /Trapper still holds Bram \(Smother\)/.test(r.first.log) && /bludgeoning/.test(r.first.log) && /acid/.test(r.first.log), 'at the start of the held hero\'s turn it deals 3d6+3 Bludgeoning + 1d6 Acid (19 with every die a 4)', r.first);
    ok(r.second.lost === 19 && r.foeTurn === 0 && (r.second.log.match(/still holds Bram/g) || []).length === 1, 'again on their next turn, once a round, and not on the Trapper\'s own turn', r.second);
    ok(r.old.lost === 0 && !/still holds/.test(r.old.log), 'a grapple from an older save (no damage kept) deals none', r.old);
    ok(r.free === 0, 'a hero who got free takes no more', r.free);
    ok(r.dead.lost === 0 && !/still holds/.test(r.dead.log), 'a dead Trapper deals none', r.dead);
  }

  // ---------- 2. One hero at a time ----------
  if (packs) {
    r = await ev(async () => {
      const out = {}, e = TT.setup('Trapper', { stunned: { source: 'manual' } });
      addAlly(); await settled(); const ally = activeMember(); TT.ally = ally.id; $('charName').value = 'Cass'; $('charHP').value = 50; $('charMaxHP').value = 50; saveNow(); switchMember(TT.bram); await settled();
      TT.turnOf(e.id);
      Monsters.use(e.id, 'Smother', [TT.bram]); await settled();
      TT.turnOf(TT.bram); TT.turnOf(TT.ally); TT.turnOf(e.id);      // its next turn: a new action
      let m0 = TT.mark(); TT.dice(0.05); autoMonsterTurn(e); clearTimeout(autoTimer); await settled(); TT.dice(null); out.auto = TT.log(m0);
      const a = memberById(TT.ally); out.allyHeld = isOn(((a.data || {}).conditions || {}).grappled) || (P.activeId === TT.ally && isOn(S.conditions.grappled));
      m0 = TT.mark(); out.byHand = Monsters.use(e.id, 'Smother', [TT.ally]); await settled(); out.refused = TT.log(m0);
      // Bram gets free: now it may smother Cass
      switchMember(TT.bram); await settled(); delete S.conditions.grappled; renderConditions(); saveNow();
      TT.turnOf(TT.bram); TT.turnOf(e.id);      // its next turn: a new action
      m0 = TT.mark(); TT.dice(0.05); out.after = Monsters.use(e.id, 'Smother', [TT.ally]); await settled(); TT.dice(null); out.afterLog = TT.log(m0);
      switchMember(TT.bram); await settled(); if (S.combat.active) endCombat(); removeMember(TT.ally); await settled(); out.left = P.members.length;
      return out;
    });
    ok(/Trapper keeps Smother on Bram/.test(r.auto) && !/Dexterity save/.test(r.auto) && !r.allyHeld, 'holding one hero, its own turn keeps the hold and does not smother a second', r.auto.slice(0, 300));
    ok(r.byHand === false && /already holds Bram \(one creature at a time\)/.test(r.refused), 'the Smother button is refused for a second hero, with the reason', r.refused);
    ok(r.after === true && /Trapper: Smother/.test(r.afterLog), 'once the first is free it can smother another', r.afterLog.slice(0, 200));
  }

  // ---------- 3. A hold that comes with an attack; Shambling Mound ----------
  r = await ev(async () => {
    const out = {}, e = TT.setup('Animated Rug of Smothering'); out.have = !!e.monster;
    TT.dice(0.5); $('charAC').value = 1; enemyAttack(e.id, 0, TT.bram); await settled(); out.held = isOn(S.conditions.grappled);
    let hp = TT.hp(), m0 = TT.mark(); TT.turnOf(TT.bram); await settled(); out.turn = { log: TT.log(m0), lost: hp - TT.hp() }; TT.dice(null); $('charAC').value = 16;
    const sm = TT.setup('Shambling Mound'), ab = TT.ab(sm, /^Engulf$/); out.mound = ab ? [!!ab.one, ab.fail.eff.held] : null;
    return out;
  });
  ok(r.have && r.held && r.turn.lost === 11 && /Animated Rug of Smothering still holds Bram \(Smother\)/.test(r.turn.log), 'an Animated Rug of Smothering\'s hold deals its 2d6+3 at the start of the hero\'s turn (11 with every die a 4)', r.turn);
  ok(r.mound && r.mound[0] === true && JSON.stringify(r.mound[1]) === JSON.stringify([{ dice: '3d6', type: 'lightning' }]), 'a Shambling Mound engulfs one creature at a time and its hold deals 3d6 Lightning a turn', r.mound);

  // ---------- 4. Pushes written "ft" ----------
  if (packs) {
    r = await ev(async () => {
      const out = {};
      const blast = async v => { const e = TT.setup('Abjurer Wizard'); TT.dice(v); const m0 = TT.mark(); Monsters.use(e.id, 'Force Blast', [TT.bram]); await settled(); TT.dice(null); return { log: TT.log(m0), dist: e.dist }; };
      out.fail = await blast(0.05); out.made = await blast(0.95);
      const gore = async v => { const e = TT.setup('Baphomet'), i = e.attacks.findIndex(a => a.name === 'Gore'); TT.dice(v); const m0 = TT.mark(); enemyAttack(e.id, i, TT.bram); await settled(); TT.dice(null);
        const res = { log: TT.log(m0), dist: e.dist, prone: isOn(S.conditions.prone) }; return res; };
      out.goreFail = await gore(0.05); out.goreMade = await gore(0.95);
      const m = TT.setup('Marut'); const m0 = TT.mark(); enemyAttack(m.id, 0, TT.bram); await settled(); out.slam = { log: TT.log(m0), dist: m.dist };
      return out;
    });
    ok(r.fail.dist === 15 && /Bram is pushed 10 ft away from Abjurer Wizard/.test(r.fail.log) && !/by hand/.test(r.fail.log), 'Force Blast, save failed: pushed 10 ft, and no by-hand note for it', r.fail);
    ok(r.made.dist === 5 && !/pushed/.test(r.made.log), 'Force Blast, save made: not pushed', r.made);
    ok(r.goreFail.dist === 15 && r.goreFail.prone && /Strength Save/.test(r.goreFail.log) && /pushed 10 ft/.test(r.goreFail.log) && !/by hand/.test(r.goreFail.log), 'Baphomet\'s Gore, save failed: pushed 10 ft and Prone', r.goreFail);
    ok(r.goreMade.dist === 5 && !r.goreMade.prone && /Strength Save/.test(r.goreMade.log) && !/pushed/.test(r.goreMade.log), 'Baphomet\'s Gore, save made: neither', r.goreMade);
    ok(r.slam.dist === 10 && /Bram is pushed 5 ft away from Marut/.test(r.slam.log) && !/by hand/.test(r.slam.log), 'a Marut\'s Unerring Slam pushes 5 ft', r.slam);
  }
  r = await ev(async () => {
    const e = TT.setup('Young Bronze Dragon'), ab = TT.ab(e, /pushed up to \d+ feet/); if (!ab) return { none: true };
    TT.dice(0.05); const m0 = TT.mark(); Monsters.use(e.id, ab.name, [TT.bram]); await settled(); TT.dice(null); return { log: TT.log(m0), dist: e.dist, name: ab.name };
  });
  ok(!r.none && r.dist > 5 && /Bram is pushed \d+ ft away from Young Bronze Dragon/.test(r.log), 'the SRD\'s "feet" wording still pushes (a Young Bronze Dragon\'s Repulsion Breath)', r);

  // ---------- 5. Mirror Image and an automatic hit ----------
  r = await ev(async () => {
    const out = {}, img = () => ((S.effects || []).find(x => x.name === 'Mirror Image') || {}).images || 0;
    const up = () => { S.effects = (S.effects || []).filter(x => x.name !== 'Mirror Image'); S.effects.push({ name: 'Mirror Image', mods: {}, source: P.activeId, rounds: 10, images: 3 }); };
    const o = TT.setup('Ogre'); up(); TT.dice(0.9); let m0 = TT.mark(), hp = TT.hp(); enemyAttack(o.id, 0, TT.bram); await settled(); out.ogre = { log: TT.log(m0), images: img(), lost: hp - TT.hp() };
    const m = TT.setup('Marut'); out.marut = !!m.monster;
    if (out.marut) { up(); m0 = TT.mark(); hp = TT.hp(); enemyAttack(m.id, 0, TT.bram); await settled(); out.slam = { log: TT.log(m0), images: img(), lost: hp - TT.hp() }; }
    TT.dice(null); S.effects = (S.effects || []).filter(x => x.name !== 'Mirror Image'); return out;
  });
  ok(r.ogre.images === 2 && r.ogre.lost === 0 && /Mirror Image/.test(r.ogre.log), 'Mirror Image still answers an attack roll that hits (a duplicate takes an Ogre\'s hit)', r.ogre);
  if (r.marut) ok(r.slam.images === 3 && r.slam.lost === 60 && !/Mirror Image/.test(r.slam.log), 'an automatic hit is no attack roll: no d6 for the duplicates, the Marut\'s Slam deals its 60', r.slam);

  // ---------- 6. Blazing Edict ----------
  if (packs) {
    r = await ev(async () => {
      const edict = async v => { const e = TT.setup('Marut'); TT.dice(v); const m0 = TT.mark(), hp = TT.hp(); Monsters.use(e.id, 'Blazing Edict', [TT.bram]); await settled(); TT.dice(null); return { log: TT.log(m0), lost: hp - TT.hp(), stunned: isOn(S.conditions.stunned) }; };
      return { made: await edict(0.99), fail: await edict(0.05) };
    });
    ok(r.made.lost === 45 && !r.made.stunned && /: success/.test(r.made.log), 'Blazing Edict, save made: the 45 Radiant all the same, not Stunned', r.made);
    ok(r.fail.lost === 45 && r.fail.stunned, 'Blazing Edict, save failed: 45 Radiant and Stunned', r.fail);
  }

  // ---------- 7. The Rules Browser ----------
  await p.goto(`file://${ROOT}/rules.html?packs=all#content`); await settled(p);
  r = await ev(() => { const tr = [...document.querySelectorAll('tr')].find(x => /^Marut/.test(x.textContent.trim())); return tr ? tr.textContent.replace(/\s+/g, ' ') : null; });
  if (r) ok(/Unerring Slam auto-hit/.test(r) && !/Unerring Slam \+0/.test(r), 'the Rules Browser shows Unerring Slam as "auto-hit", not "+0"', r.slice(0, 200));

  ok(errs.length === 0, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
