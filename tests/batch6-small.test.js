// Audit batch 6: an item's Use before Sync Features, and monsters with no attack roll to make on their turn.
// Run: node tests/batch6-small.test.js
//   1. Periapt of Health: Use heals on an item only just put on (no Sync Features first), once; the second press is refused
//   2. a Marut's Unerring Slam hits automatically (no d20, 60 Force, twice a turn, no Critical Hit); its buttons say so
//   3. a Shrieker Fungus, a Seahorse and a Chwinga use what their stat block has, read out once, and deal no damage
//   4. a Trapper smothers, then keeps its hold (its damage: tests/trapper-marut-push.test.js); a monster whose only ability can't be used now still holds its turn
//   5. the log: no "features: you take N" when a reaction changes nothing; no "Max HP a → b" lines from the character creator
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

  // ---------- 1. Periapt of Health before Sync Features ----------
  let r = await ev(async () => {
    const out = {}, id = newId();
    S.inventory.push({ id, name: 'Periapt of Health', qty: 1, attuned: true }); renderInventory(); $('charHP').value = 100;
    out.cardBefore = !!findTracker('Periapt of Health');
    let m0 = TT.mark(); useInventoryItem(id); await settled(); out.first = TT.log(m0); out.hp = +$('charHP').value;
    const t = findTracker('Periapt of Health'); out.card = t ? [t.used, t.max, t.source] : null;
    m0 = TT.mark(); useInventoryItem(id); await settled(); out.second = TT.log(m0); out.hp2 = +$('charHP').value;
    await TT.run(() => syncFeatures()); out.cards = S.trackers.filter(x => x.name === 'Periapt of Health').length; out.usedAfterSync = (findTracker('Periapt of Health') || {}).used;
    // an item that needs Attunement and has none is still refused, and gets no card
    const id2 = newId(); S.inventory.push({ id: id2, name: 'Periapt of Health', qty: 1, attuned: false }); S.inventory = S.inventory.filter(i => i.id !== id); S.trackers = S.trackers.filter(x => x.name !== 'Periapt of Health'); FX.invalidate();
    m0 = TT.mark(); useInventoryItem(id2); await settled(); out.unattuned = TT.log(m0); out.cardUnattuned = !!findTracker('Periapt of Health');
    S.inventory = S.inventory.filter(i => i.id !== id2); FX.invalidate(); saveNow(); return out;
  });
  ok(!r.cardBefore && /Healed \d+ HP/.test(r.first) && r.hp > 100 && r.hp <= 110, 'Periapt of Health heals 2d4+2 on Use before any Sync Features', [r.first, r.hp]);
  ok(r.card && r.card[0] === 1 && r.card[1] === 1, 'its one use is counted on a card of its own', r.card);
  ok(/No Periapt of Health left/.test(r.second) && r.hp2 === r.hp, 'the second Use is refused and heals nothing', r.second);
  ok(r.cards === 1 && r.usedAfterSync === 1, 'Sync Features afterwards keeps the one card and its spent use', [r.cards, r.usedAfterSync]);
  ok(/needs Attunement/.test(r.unattuned) && !r.cardUnattuned, 'without Attunement it is refused as before, with no card', r.unattuned);

  // ---------- 2. Marut: Unerring Slam ----------
  r = await ev(async () => {
    const out = {}, e = TT.setup('Marut'); out.have = !!e.monster; if (!out.have) return out;
    out.attacks = e.attacks.map(a => a.name); e.uses = { 'Blazing Edict': 'spent' };   // its Recharge ability is spent, so this turn is its attacks
    TT.dice(0.001);                                                    // every d20 a natural 1: an attack roll would miss
    try { out.turn = await TT.auto(e); } finally { TT.dice(null); }
    TT.turnOf(TT.bram); TT.turnOf(e.id); e.uses = { 'Blazing Edict': 'spent' }; TT.dice(0.999);
    try { const m0 = TT.mark(), hp = +$('charHP').value; enemyAttack(e.id, 0, TT.bram); await settled(); out.high = { log: TT.log(m0), lost: hp - +$('charHP').value }; } finally { TT.dice(null); }
    Battle.render(); await settled();
    out.bar = [...document.querySelectorAll('#btBottom .bt-act')].filter(x => /Unerring Slam/.test(x.textContent)).map(x => x.querySelector('.a-sub') ? x.querySelector('.a-sub').textContent : x.textContent).join('|');
    out.odds = Battle.enemyOdds(e, e.attacks[0], P.members[0]).chance;
    $('newEnemyName').value = 'Marut'; onEnemyNameInput(); out.info = $('monsterInfo').textContent; $('newEnemyName').value = ''; onEnemyNameInput();
    endCombat(); S.conditions = {}; $('charHP').value = 400; saveNow(); return out;
  });
  if (!r.have) console.log('SKIP the Marut: the private Monsters of the Multiverse pack is not installed');
  else {
    ok(r.attacks.includes('Unerring Slam'), 'a Marut has Unerring Slam as an attack', r.attacks);
    ok(r.turn.lost === 120 && (r.turn.log.match(/hits automatically/g) || []).length === 2 && !/holds its turn|MISS|d20/.test(r.turn.log), 'on its turn it slams twice for 60 Force each with no d20, even where a roll would miss', [r.turn.lost, r.turn.log.slice(0, 500)]);
    ok(r.high.lost === 60 && !/CRITICAL/.test(r.high.log), 'no attack roll, so no Critical Hit: still 60', [r.high.lost, r.high.log.slice(0, 300)]);
    ok(/auto-hit/.test(r.bar) && !/\+0/.test(r.bar) && r.odds === 1 && /Unerring Slam \(hits automatically\)/.test(r.info), 'its button, its odds and the monster line say it hits automatically, not "+0"', [r.bar, r.odds, r.info]);
  }

  // ---------- 3. no attacks at all: Shrieker Fungus, Seahorse, Chwinga ----------
  r = await ev(async () => {
    const out = {};
    for (const [key, name] of [['shrieker', 'Shrieker Fungus'], ['seahorse', 'Seahorse'], ['chwinga', 'Chwinga']]) {
      const e = TT.setup(name); if (!e.monster) { out[key] = null; continue; }
      out[key] = await TT.auto(e, 3); endCombat();
    }
    // a Goblin still attacks: nothing changed for a monster with an attack
    const g = TT.setup('Goblin Warrior'); TT.dice(0.7); try { out.goblin = await TT.auto(g); } finally { TT.dice(null); } endCombat();
    S.conditions = {}; $('charHP').value = 400; saveNow(); return out;
  });
  const idle = (x, name, re) => x.lost === 0 && !/holds its turn/.test(x.log) && (x.log.match(/by hand:/g) || []).length === 1 && (x.log.match(new RegExp(`${name} again`, 'g')) || []).length === 2 && re.test(x.log);
  ok(idle(r.shrieker, 'Shriek', /Shrieker Fungus: Shriek \(Reaction\)[\s\S]*emits a shriek audible within 300 feet/), 'a Shrieker Fungus shrieks (its Reaction, read out once), then keeps on; no damage', r.shrieker.log.slice(0, 500));
  ok(idle(r.seahorse, 'Bubble Dash', /Seahorse: Bubble Dash📜[\s\S]*moves up to its Swim Speed/), 'a Seahorse uses Bubble Dash', r.seahorse.log.slice(0, 400));
  if (!r.chwinga) console.log('SKIP the Chwinga: the private Candlekeep Mysteries pack is not installed');
  else ok(idle(r.chwinga, 'Natural Shelter', /Chwinga: Natural Shelter📜[\s\S]*takes shelter inside a rock/) && !/Magical Gift/.test(r.chwinga.log), 'a Chwinga takes its Natural Shelter (not its 1/Day gift)', r.chwinga.log.slice(0, 400));
  ok(/Goblin Warrior: \w+ → Bram/.test(r.goblin.log) && !/by hand|again/.test(r.goblin.log), 'a monster with an attack attacks as before', r.goblin.log.slice(0, 200));

  // ---------- 4. Trapper: Smother, then its hold; an ability that is not ready ----------
  r = await ev(async () => {
    const out = {}, e = TT.setup('Trapper', { stunned: { source: 'manual' } }); out.have = !!e.monster;
    if (out.have) {
      out.first = await TT.auto(e); out.grappled = isOn(S.conditions.grappled); out.second = await TT.auto(e, 2);
      // once the hero is free it smothers again
      ['grappled', 'restrained', 'blinded'].forEach(k => setCondition(k, false, 'manual', null, true)); TT.turnOf(TT.bram); TT.turnOf(e.id); out.third = await TT.auto(e);
      endCombat();
    }
    // the Marut with its attacks taken away and Blazing Edict spent: something to roll, only not now
    const m = TT.setup('Marut'); out.marut = !!m.monster;
    if (out.marut) { m.attacks = []; m.uses = { 'Blazing Edict': 'spent' }; out.spent = await TT.auto(m); endCombat(); }
    S.conditions = {}; $('charHP').value = 400; saveNow(); return out;
  });
  if (!r.have) console.log('SKIP the Trapper: the private Monsters of the Multiverse pack is not installed');
  else {
    ok(/Trapper: Smother/.test(r.first.log) && r.grappled, 'a Trapper smothers a hero who fails the save', r.first.log.slice(0, 300));
    ok((r.second.log.match(/Trapper keeps Smother on Bram/g) || []).length === 2 && /Trapper still holds Bram \(Smother\): 3d6/.test(r.second.log) && r.second.lost > 0 && !/holds its turn/.test(r.second.log) && !/Dexterity save/.test(r.second.log),
      'while it holds them it keeps Smother on (one creature at a time) and its damage is dealt at the start of their turn (tests/trapper-marut-push.test.js)', r.second.log.slice(0, 500));
    ok(/Trapper: Smother/.test(r.third.log) && /Dexterity save/.test(r.third.log), 'once they are free it smothers again', r.third.log.slice(0, 200));
  }
  if (r.marut) ok(/holds its turn/.test(r.spent.log) && !/by hand|Plane Shift/.test(r.spent.log), 'a monster whose only ability has not recharged holds its turn as before', r.spent.log);

  // ---------- 5. the two log lines ----------
  r = await ev(async () => {
    const out = {};
    if (S.combat.active) endCombat(); S.enemies = [];
    TT.sheet('Goliath', { 'Giant Ancestry': "Storm's Thunder" }); await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    out.hook = !!FX.host().p.hooks.stormsThunder;
    const e = TT.setup('Ogre'); e.hp = e.maxHp = 300; TT.dice(0.7); const m0 = TT.mark();
    try { enemyAttack(e.id, 0, TT.bram); await settled(); } finally { TT.dice(null); }
    out.log = TT.log(m0); endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.hook && /Storm's Thunder: \d+ thunder damage/i.test(r.log) && !/you take/.test(r.log) && /Bram takes \d+ damage/.test(r.log), "Storm's Thunder answers a hit without a stray \"features: you take N\" line", r.log.slice(0, 400));

  r = await ev(async () => {
    if (!window.Builder || !Builder.open) return { skip: true };
    const m0 = TT.mark();
    Builder.open(); Builder.set('species', 'Elf'); Builder.set('cls', 'Wizard'); Builder.set('bg', 'Sage'); Builder.state().name = 'Ivy';   // a d6 class after the blank sheet's Fighter: the Max HP moves twice on the way
    const done = await TT.run(() => Builder.finish()); await settled();
    if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
    if ($('modalOverlay').style.display === 'flex') closeModal();
    return { done, log: TT.log(m0), name: $('charName').value, cls: $('charClass').value, hp: $('charMaxHP').value };
  });
  if (r.skip) console.log('SKIP the character creator: Builder.open is not there');
  else ok(r.cls === 'Wizard' && r.name === 'Ivy' && !/Max HP \d+ → /.test(r.log) && /Max HP/.test(r.log), 'the character creator leaves no "Max HP a → b" lines in the log: its last line gives the HP', [r.done, r.cls, r.hp, r.log.slice(-400)]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
