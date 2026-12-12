// Leftovers of the Trapper/Marut thread: linked conditions, ranges written "ft", whose turn ends a condition, holds kept to one target, more pushes.
// Run: node tests/smother-ranges-holds.test.js
//   1. a Trapper's Smother also gives Restrained and Blinded ("While Grappled in this way, ..."), and both end with the grapple;
//      a Vargouille's shriek Stuns while it Frightens; an Eidolon's "unless ..., in which case it also has the Stunned condition" does not
//   2. sizes and ranges the packs write "ft" limit an ability (it was unlimited): the target text, the sentence before the save, a point
//      and what goes on from it; a distance from somewhere else stays unlimited; the SRD's "foot" wording is as before
//   3. a Marut's Blazing Edict Stuns until the end of the Marut's next turn, not the hero's
//   4. a hold that comes with an attack is for one target: the attack is refused on a second hero and the automatic turn makes it
//      against the held one; "can grapple only one creature at a time" still attacks but grabs nobody new; a Rug of Smothering
//      can't Smother at all while it holds someone
//   5. pushes in other words: active voice (Satyr), no "up to" (Lhammaruntosz), "and be pushed" on a failed save (Fire Giant Dreadnought);
//      one ray of several (Gauth) and a longer text (Poltergeist) stay by hand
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


  await ev(async () => {
    TT.cond = k => isOn(S.conditions[k]);
    TT.range = (name, re) => { const e = TT.setup(name); if (!e.monster) return null; const ab = TT.ab(e, re); return ab ? (ab.range === Infinity ? 'INF' : ab.range) : 'none'; };
    TT.hit = async (e, i, mid) => { switchMember(mid); await settled(); TT.dice(0.5); $('charAC').value = 1;      // the target on screen first: the AC field is theirs
      const m0 = TT.mark(); enemyAttack(e.id, i, mid); await settled(); TT.dice(null); switchMember(TT.bram); await settled(); $('charAC').value = 16; return TT.log(m0); };
    TT.ally = async () => { addAlly(); await settled(); const a = activeMember(); $('charName').value = 'Cass'; $('charHP').value = 300; $('charMaxHP').value = 300; $('charAC').value = 1; saveNow(); switchMember(TT.bram); await settled(); return a.id; };
    TT.condOf = (mid, k) => { const m = memberById(mid); return mid === P.activeId ? isOn(S.conditions[k]) : isOn(((m.data || {}).conditions || {})[k]); };
  });
  const have = await ev(() => { const e = TT.setup('Trapper'); return !!e.monster; });
  if (!have) console.log('SKIP the pack monsters: the private 2014 packs are not installed');

  // ---------- 1. Conditions that come with another one ----------
  let r;
  if (have) {
    r = await ev(async () => {
      const out = {}, e = TT.setup('Trapper'); TT.dice(0.05); const m0 = TT.mark(); Monsters.use(e.id, 'Smother', [TT.bram]); await settled(); TT.dice(null); out.log = TT.log(m0);
      out.on = ['grappled', 'restrained', 'blinded'].map(TT.cond); out.link = [S.conditions.restrained, S.conditions.blinded].map(c => c && c.mon && c.mon.link);
      setCondition('grappled', false); await settled(); TT.turnOf(TT.bram); await settled(); out.after = ['grappled', 'restrained', 'blinded'].map(TT.cond);
      const v = TT.setup('Vargouille'); TT.dice(0.05); Monsters.use(v.id, 'Stunning Shriek', [TT.bram]); await settled(); TT.dice(null); out.varg = ['frightened', 'stunned'].map(TT.cond);
      const d = TT.setup('Eidolon'); TT.dice(0.05); const m1 = TT.mark(); Monsters.use(d.id, 'Divine Dread', [TT.bram]); await settled(); TT.dice(null); out.eid = ['frightened', 'stunned'].map(TT.cond); out.eidLog = TT.log(m1);
      TT.setup('Trapper'); return out;
    });
    ok(r.on.every(Boolean) && r.link.every(l => l === 'grappled'), 'a Trapper\'s Smother: Grappled, and with it Restrained and Blinded', { on: r.on, link: r.link, log: r.log.slice(0, 400) });
    ok(/deprived of air/.test(r.log), 'the part left to the table (deprived of air) is still read out', r.log.slice(-260));
    ok(r.after.every(x => !x), 'Restrained and Blinded end when the grapple ends', r.after);
    ok(r.varg[0] && r.varg[1], 'a Vargouille\'s Stunning Shriek: Stunned while Frightened', r.varg);
    ok(r.eid[0] && !r.eid[1] && /in which case it also has the Stunned condition/.test(r.eidLog), 'an Eidolon\'s Divine Dread: Frightened only, the "unless ..., in which case" Stun stays a note', { eid: r.eid, log: r.eidLog.slice(0, 500) });
  }

  // ---------- 2. Ranges ----------
  r = await ev(async () => {
    const out = {};
    out.srd = [TT.range('Young Bronze Dragon', /^Repulsion Breath$/), TT.range('Adult Red Dragon', /^Fire Breath$/)];
    out.pack = { trapper: TT.range('Trapper', /^Smother$/), marut: TT.range('Marut', /^Blazing Edict$/), cone: TT.range('Ghost Dragon', /^Terrifying Breath$/), line: TT.range('Derro Savant', /^Chromatic Beam$/),
      point: TT.range('King Hekaton', /^Lightning Strike$/), sphere: TT.range('Scion of Memnor', /^Fog of Deception$/), self: TT.range('Metallic Warbler', /^Calming Mist$/), grenade: TT.range('Giff', /^Fragmentation Grenade$/),
      elsewhere: TT.range('Death Giant Reaper', /^Frightening Teleport$/), moving: TT.range('Dhergoloth', /^Flailing Claws$/), rays: TT.range('Gauth', /^Eye Rays$/), short: TT.range('Poltergeist', /^Telekinetic Thrust$/) };
    const e = TT.setup('Trapper'); if (!e.monster) return out;
    const i = Monsters.abilities(e).findIndex(a => a.name === 'Smother');
    e.dist = 200; let m0 = TT.mark(); Monsters.click(e.id, i, TT.bram); await settled(); out.far = { log: TT.log(m0), held: TT.cond('grappled') };
    const e2 = TT.setup('Trapper'); e2.dist = 10; TT.dice(0.05); m0 = TT.mark(); Monsters.click(e2.id, i, TT.bram); await settled(); TT.dice(null); out.near = { log: TT.log(m0), held: TT.cond('grappled') };
    TT.setup('Trapper'); return out;
  });
  ok(r.srd[0] === 30 && r.srd[1] === 60, 'the SRD\'s "foot" wording reads as before (30-foot and 60-foot Cones)', r.srd);
  if (have) {
    const want = { trapper: 10, marut: 60, cone: 90, line: 60, point: 510, sphere: 120, self: 5, grenade: 80, elsewhere: 'INF', moving: 'INF', rays: 120, short: 30 };
    Object.keys(want).forEach(k => { if (r.pack[k] !== null) ok(r.pack[k] === want[k], `range read from the "ft" wording (${k}): ${want[k]}`, r.pack[k]); });
    ok(/can't reach Bram with Smother: \d+ ft away, it reaches 10 ft/.test(r.far.log) && !r.far.held, 'a Trapper 200 ft away can\'t Smother (it was unlimited)', r.far);
    ok(r.near.held && /Trapper: Smother/.test(r.near.log), 'at 10 ft it can', r.near.log.slice(0, 200));
  }

  // ---------- 3. Whose turn ends Blazing Edict ----------
  if (have) {
    r = await ev(async () => {
      const out = {}, e = TT.setup('Marut'); TT.dice(0.05); Monsters.use(e.id, 'Blazing Edict', [TT.bram]); await settled(); TT.dice(null);
      out.mon = JSON.parse(JSON.stringify((S.conditions.stunned || {}).mon || {})); out.of = String(out.mon.of) === String(e.id);
      TT.next(); await settled(); out.heroTurn = TT.cond('stunned');            // the Marut's turn ended, the hero's began
      TT.next(); await settled(); out.heroDone = TT.cond('stunned');            // the hero's turn ended: still Stunned
      TT.next(); await settled(); out.marutDone = TT.cond('stunned');           // the Marut's next turn ended
      TT.setup('Trapper'); return out;
    });
    ok(r.of && r.mon.when === 'end', 'Blazing Edict\'s Stunned is counted on the Marut\'s turns', r.mon);
    ok(r.heroTurn && r.heroDone && !r.marutDone, 'it lasts through the hero\'s turn and ends at the end of the Marut\'s next turn', [r.heroTurn, r.heroDone, r.marutDone]);
  }

  // ---------- 4. Holds from attacks, one target ----------
  r = await ev(async () => {
    const out = {}, cass = await TT.ally(); out.cass = !!cass;
    // SRD: a Rug of Smothering can't Smother while it holds someone
    const rug = TT.setup('Animated Rug of Smothering'); out.rugHit = await TT.hit(rug, 0, TT.bram); out.rugHeld = TT.cond('grappled');
    TT.turnOf(TT.bram); TT.turnOf(cass); TT.turnOf(rug.id);
    let m0 = TT.mark(); enemyAttack(rug.id, 0, TT.bram); await settled(); out.rugAgain = TT.log(m0);
    m0 = TT.mark(); enemyAttack(rug.id, 0, cass); await settled(); switchMember(TT.bram); await settled(); out.rugOther = TT.log(m0);
    out.rugWhy = Monsters.attackWhy(rug, rug.attacks[0]);
    switchMember(TT.bram); await settled(); setCondition('grappled', false); await settled(); out.rugFree = Monsters.attackWhy(rug, rug.attacks[0], cass);
    // 2014: "it cannot constrict another target"
    const s = TT.setup('Giant Zombie Constrictor Snake'); out.snake = !!s.monster;
    if (out.snake) {
      const c = s.attacks.findIndex(a => a.name === 'Constrict'); out.first = await TT.hit(s, c, TT.bram); out.held = TT.cond('grappled');
      TT.turnOf(TT.bram); TT.turnOf(cass); TT.turnOf(s.id);
      m0 = TT.mark(); enemyAttack(s.id, c, cass); await settled(); switchMember(TT.bram); await settled(); out.refused = TT.log(m0); out.cassHeld = TT.condOf(cass, 'grappled');
      out.other = s.attacks.map(a => a.name).filter(n => n !== 'Constrict').map(n => Monsters.attackWhy(s, s.attacks.find(a => a.name === n), cass));
      out.onHeld = Monsters.attackWhy(s, s.attacks[c], TT.bram);
      setCondition('grappled', false); await settled(); out.free = Monsters.attackWhy(s, s.attacks[c], cass);
    }
    // an Ice Toad ("can't bite another target") has the one attack: its automatic Bite, sent at Cass, goes to Bram, whom it holds
    const t = TT.setup('Ice Toad'); out.toad = !!t.monster;
    if (out.toad) {
      await TT.hit(t, 0, TT.bram); out.toadHeld = TT.cond('grappled'); TT.turnOf(TT.bram); TT.turnOf(cass); TT.turnOf(t.id);
      switchMember(TT.bram); await settled(); m0 = TT.mark(); TT.dice(0.5); $('charAC').value = 1; Monsters.routine(t, 0, P.members.slice(), cass); await settled(); TT.dice(null); switchMember(TT.bram); await settled(); $('charAC').value = 16; out.auto = TT.log(m0);
      // Bram is down: it has no other attack, so it makes none (it does not bite Cass)
      TT.turnOf(TT.bram); TT.turnOf(cass); TT.turnOf(t.id); switchMember(TT.bram); await settled(); $('charHP').value = 0; hpChanged(true); saveNow(); await settled(); out.bramUp = memberUp(memberById(TT.bram));
      m0 = TT.mark(); Monsters.routine(t, 0, P.members.slice(), cass); await settled(); switchMember(TT.bram); await settled(); out.down = TT.log(m0); out.stillHeld = TT.cond('grappled');
      $('charHP').value = 400; hpChanged(true); S.deathSaves = { successes: 0, failures: 0 }; delete S.conditions.prone; saveNow(); await settled();
    }
    // 2014: "it can grapple only one creature at a time with its harpoon"
    const b = TT.setup('Clockwork Oaken Bolter'); out.bolter = !!b.monster;
    if (out.bolter) {
      const h = b.attacks.findIndex(a => a.name === 'Harpoon'); await TT.hit(b, h, TT.bram); out.bHeld = TT.cond('grappled');
      TT.turnOf(TT.bram); TT.turnOf(cass); TT.turnOf(b.id);
      out.bWhy = Monsters.attackWhy(b, b.attacks[h], cass); out.second = await TT.hit(b, h, cass); out.bCass = TT.condOf(cass, 'grappled');
    }
    switchMember(TT.bram); await settled(); if (S.combat.active) endCombat(); removeMember(cass); await settled(); out.left = P.members.length;
    return out;
  });
  ok(r.cass && r.rugHeld, 'setup: a second hero, and the Rug holds Bram', r.rugHit.slice(0, 200));
  ok(/can't attack: Smother: it can't use it while it holds Bram/.test(r.rugAgain) && /can't attack: Smother: it can't use it while it holds Bram/.test(r.rugOther) && /while it holds Bram/.test(r.rugWhy || ''), 'a Rug of Smothering can\'t Smother anyone while it holds a hero (its button says why)', [r.rugAgain, r.rugOther, r.rugWhy]);
  ok(r.rugFree === null, 'once the hero is free it can again', r.rugFree);
  if (r.snake) {
    ok(r.held && /can't attack: Constrict: it holds Bram with it and can't use it on another target/.test(r.refused) && !r.cassHeld, 'a constrictor that holds Bram can\'t Constrict Cass', r.refused);
    ok(r.other.every(x => x === null) && r.onHeld === null, 'its other attacks are free, and Constrict on the held hero too', [r.other, r.onHeld]);
    ok(r.free === null, 'once Bram is free it can Constrict Cass', r.free);
  }
  if (r.toad) {
    ok(r.toadHeld && /Bite → Bram/.test(r.auto) && !/→ Cass/.test(r.auto) && !/can't attack/.test(r.auto), 'an Ice Toad\'s automatic Bite, sent at Cass, goes to the hero it holds', r.auto.slice(0, 300));
    ok(r.bramUp === false && r.stillHeld && r.down === '', 'with the held hero down (still held) it makes no Bite: not on another, and it has no other attack', [r.bramUp, r.stillHeld, r.down.slice(0, 300)]);
  }
  if (r.bolter) ok(r.bHeld && r.bWhy === null && /already holds Bram with its Harpoon: one at a time, so nobody new is Grappled/.test(r.second) && /HIT/.test(r.second) && !r.bCass, 'a harpoon that grapples one at a time still hits a second hero, but does not grab them', r.second.slice(0, 400));
  ok(r.left === 1, 'cleanup: one hero again', r.left);

  // ---------- 5. Pushes in other words ----------
  r = await ev(async () => {
    const out = {};
    const sat = TT.setup('Satyr'), i = sat.attacks.findIndex(a => /Hooves/.test(a.name)); out.satyr = { log: await TT.hit(sat, i, TT.bram), dist: sat.dist };
    const save = async (name, abil, v) => { const e = TT.setup(name); if (!e.monster) return null; TT.dice(v); const hp = TT.hp(), m0 = TT.mark(); Monsters.use(e.id, abil, [TT.bram]); await settled(); TT.dice(null); return { log: TT.log(m0), dist: e.dist, prone: TT.cond('prone'), lost: hp - TT.hp() }; };
    out.lham = await save('Lhammaruntosz', 'Repulsion Breath', 0.05); out.lhamMade = await save('Lhammaruntosz', 'Repulsion Breath', 0.95);
    out.dread = await save('Fire Giant Dreadnought', 'Shield Charge', 0.05); out.dreadMade = await save('Fire Giant Dreadnought', 'Shield Charge', 0.95);
    out.polt = await save('Poltergeist', 'Telekinetic Thrust', 0.05); out.gauth = await save('Gauth', 'Eye Rays', 0.05);
    TT.setup('Satyr'); return out;
  });
  ok(r.satyr.dist === 15 && /Bram is pushed 10 ft away from Satyr/.test(r.satyr.log) && !/by hand/.test(r.satyr.log), 'a Satyr\'s Hooves push 10 ft ("the satyr pushes the target up to 10 feet"), no by-hand note', r.satyr);
  if (have) {
    if (r.lham) ok(r.lham.dist === 65 && !/by hand/.test(r.lham.log) && r.lhamMade.dist === 5, 'Repulsion Breath "is pushed 60 ft away": pushed on a failure, not on a success', [r.lham, r.lhamMade.dist]);
    if (r.dread) ok(r.dread.dist === 35 && r.dread.prone && r.dread.lost > 0 && !/by hand/.test(r.dread.log) && r.dreadMade.dist === 5 && !r.dreadMade.prone, 'a Dreadnought\'s Shield Charge: damage, pushed 30 ft and Prone on a failure; nothing on a success', [r.dread, r.dreadMade]);
    if (r.polt) ok(r.polt.dist === 5 && /by hand/.test(r.polt.log) && /pushed 30 ft/.test(r.polt.log), 'a push inside a longer text stays by hand, read out in full (Poltergeist)', r.polt);
    if (r.gauth) ok(r.gauth.dist === 5 && !/Bram is pushed/.test(r.gauth.log), 'one ray of several does not push by itself (Gauth)', r.gauth.log.slice(0, 200));
  }

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} FAILED` : 'all passed');
  await b.close(); process.exit(fails ? 1 : 0);
})();
