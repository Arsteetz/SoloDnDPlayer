// A party member's own name in the condition and 0 HP lines, and a stat block's pounce on both sides of the fight.
// Run: node tests/pounce-ally-messages.test.js
//   1. "Mira is Prone", "Mira drops to 0 HP", "Mira regains consciousness"; a sheet with no name is still "You"
//   2. a Giant Lynx sidekick: a 20 ft run-up and a hit make the foe save or fall Prone, and a Prone foe takes one more Claws (Bonus Action)
//   3. a Giant Lynx foe: the same against a hero; no run-up, no save
//   4. the packs' "DC N save or Prone" hits roll the save (a Grinning Cat only when it was Invisible)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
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
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    await TT.run(() => Sidekick.recruit('giant-lynx', { cls: 'Warrior Sidekick', level: 1, name: 'Mira' })); TT.mira = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };   // 0.99: every d20 is a 20
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // a fight with Mira on the sheet at her turn's start, the foe `far` ft away
    TT.fight = (foeName, far, auto) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = auto && m.id === TT.mira ? 'auto' : 'player'; });
      const e = TT.foe(foeName, 300); startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.mira);
      if (P.activeId !== TT.mira) switchMember(TT.mira, true);
      S.targetId = e.id; e.dist = far; delete e.conditions.prone; const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: 0 }); delete t.runFrom; delete t.pounce;
      return e;
    };
  });

  // ---------- 1. the member's own name ----------
  let r = await ev(async () => {
    const out = { mira: P.activeId === TT.mira && $('charName').value };
    let m0 = TT.mark(); setCondition('prone', true, 'manual'); setCondition('prone', false); out.cond = TT.log(m0);
    m0 = TT.mark(); const hp = $('charHP').value; $('charHP').value = 0; hpChanged(); $('charHP').value = hp; hpChanged(); delete S.conditions.prone; out.hp = TT.log(m0);
    switchMember(TT.bram, true); const nm = $('charName').value; $('charName').value = '';
    m0 = TT.mark(); setCondition('prone', true, 'manual'); setCondition('prone', false); $('charHP').value = 0; hpChanged(); $('charHP').value = 60; hpChanged(); delete S.conditions.prone; out.you = TT.log(m0);
    $('charName').value = nm; saveNow(); switchMember(TT.mira, true);
    return out;
  });
  ok(r.mira === 'Mira' && /Mira is Prone/.test(r.cond) && /Mira is no longer Prone/.test(r.cond) && !/You are/.test(r.cond), 'a condition on a party member names them, not "You"', r.cond);
  ok(/Mira drops to 0 HP and falls Unconscious and Prone\. Roll death saves on their turns/.test(r.hp) && /Mira regains consciousness \(still Prone until they stand up\)/.test(r.hp), '0 HP and waking name the member too', r.hp);
  ok(/You are Prone/.test(r.you) && /You are no longer Prone/.test(r.you) && /You drop to 0 HP and fall Unconscious and Prone\. Roll death saves on your turns/.test(r.you) && /You regain consciousness \(still Prone until you stand up\)/.test(r.you), 'a sheet with no name still reads "You are", "You drop", "You regain"', r.you);

  // ---------- 2. the sidekick's pounce ----------
  r = await ev(async () => {
    const out = {}, claws = S.weapons.find(w => w.beast && w.name === 'Claws'); out.note = claws ? claws.beast.note : '';
    const dcOf = n => { claws.beast.note = out.note.replace(/DC \d+/, `DC ${n}`); };
    const go = async (far, auto) => { const e = TT.fight('Goblin Warrior', far, auto); const m0 = TT.mark(); TT.dice(0.99); try { if (auto) autoPCTurn(); else rollAttack(claws.id); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer);
      const log = TT.log(m0); return { log, prone: isOn(e.conditions.prone), swings: (log.match(/Claws →/g) || []).length, bonus: !!Battle.turn().bonus, button: WildShape.extras().some(x => x.id === 'fx:Pounce') }; };
    dcOf(40); out.fail = await go(30, true);          // a 20 on the save still fails DC 40
    dcOf(12); out.pass = await go(30, true);          // a 20 passes DC 12
    dcOf(40); out.near = await go(5, true);           // no run-up
    out.hand = await go(30, false);                   // played by hand: the Bonus Action is offered, not taken
    if (out.hand.button) { const m0 = TT.mark(); TT.dice(0.99); try { WildShape.extras().find(x => x.id === 'fx:Pounce').run(); await settled(); } finally { TT.dice(null); } out.handRun = TT.log(m0); out.handAfter = WildShape.extras().some(x => x.id === 'fx:Pounce'); }
    claws.beast.note = out.note; endCombat(); return out;
  });
  ok(/moved at least 20 ft straight toward/.test(r.note), "the Lynx's Claws carry the stat block's pounce text", r.note);
  ok(r.fail.prone && /Pounce \(25 ft run-up\)/.test(r.fail.log) && /knocked Prone/.test(r.fail.log) && r.fail.swings === 2 && r.fail.bonus && /one more Claws attack against the Prone Goblin Warrior as a Bonus Action/.test(r.fail.log),
    'Auto: a 25 ft run-up and a hit, the foe fails the save, falls Prone and takes one more Claws as a Bonus Action', r.fail.log.slice(0, 900));
  ok(!r.pass.prone && /Pounce \(25 ft run-up\)/.test(r.pass.log) && r.pass.swings === 1 && !r.pass.bonus, 'a foe that makes the save stays up, and there is no Bonus Action attack', r.pass.log.slice(0, 600));
  ok(!r.near.prone && !/Pounce/.test(r.near.log) && r.near.swings === 1, 'next to the foe already (no run-up): no save, no Prone', r.near.log.slice(0, 500));
  ok(r.hand.prone && r.hand.swings === 1 && r.hand.button && !r.hand.bonus && /one more Claws attack/.test(r.handRun || '') && r.handAfter === false, 'played by hand: a "Pounce: Claws" Bonus Action button appears, attacks once and goes away', [r.hand.log.slice(0, 300), r.handRun]);

  // ---------- 3. a Giant Lynx foe, and 4. the packs' "DC N save or" hits ----------
  r = await ev(async () => {
    const out = {}; const bram = P.members.find(m => m.id === TT.bram);
    const setup = (foeName, moved, stunned) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      switchMember(TT.bram, true); S.conditions = stunned ? { stunned: { source: 'manual' } } : {}; $('charHP').value = 60; saveNow();
      const e = TT.foe(foeName, 300); e.dist = 5; startCombat(); clearTimeout(autoTimer); TT.turnOf(e.id); switchMember(TT.bram, true);
      e._mv = { key: `${S.combat.round}:${S.combat.turn}`, moved, dashed: false }; return e;
    };
    const hit = async (e, i) => { const m0 = TT.mark(); TT.dice(0.99); try { enemyAttack(e.id, i, TT.bram); await settled(); } finally { TT.dice(null); } return TT.log(m0); };
    const idx = (e, n) => e.attacks.findIndex(a => a.name === n);
    // a run-up, and a hero who can't make the save (Stunned: Strength saves fail)
    let e = setup('Giant Lynx', 25, true); out.lynx = await hit(e, idx(e, 'Claws')); out.lynxProne = isOn(S.conditions.prone);
    out.again = !Monsters.attackWhy(e, e.attacks[idx(e, 'Claws')]);
    let m0 = TT.mark(); TT.dice(0.99); try { out.did = Monsters.autoAfter(e, [bram], TT.bram); await settled(); } finally { TT.dice(null); } out.bonusLog = TT.log(m0);
    out.spent = Monsters.attackWhy(e, e.attacks[idx(e, 'Claws')]) || '';
    // a run-up, and a hero who rolls a 20 on the save
    e = setup('Giant Lynx', 25, false); out.saved = await hit(e, idx(e, 'Claws')); out.savedProne = isOn(S.conditions.prone);
    // no run-up
    e = setup('Giant Lynx', 0, true); out.still = await hit(e, idx(e, 'Claws')); out.stillProne = isOn(S.conditions.prone);
    // a Grinning Cat's Claws: only when it was Invisible
    e = setup('Grinning Cat', 25, true); out.cat = await hit(e, idx(e, 'Claws')); out.catProne = isOn(S.conditions.prone);
    e = setup('Grinning Cat', 0, true); e.conditions.invisible = { source: 'manual' }; out.catInv = await hit(e, idx(e, 'Claws')); out.catInvProne = isOn(S.conditions.prone);
    // "If the target is a creature, it makes a DC 25 STR save or be pushed ... and has the Prone condition": the save is rolled
    e = setup('Baphomet', 0, false); out.bap = await hit(e, idx(e, 'Gore'));
    endCombat(); S.conditions = {}; saveNow(); return out;
  });
  ok(r.lynxProne && /Bram is Prone/.test(r.lynx) && r.again, 'a Giant Lynx foe that ran 25 ft and hit: the hero fails the save and is Prone, and it may attack once more', r.lynx.slice(0, 700));
  ok(r.did && /one more Claws attack as a Bonus Action/.test(r.bonusLog) && /Claws/.test(r.bonusLog.split('\n').slice(1).join('\n')) && r.spent, 'the computer makes that Claws attack as its Bonus Action, once', [r.bonusLog.slice(0, 400), r.spent]);
  ok(!r.savedProne && /save/i.test(r.saved), 'a hero who makes the DC 12 Strength save is not knocked Prone', r.saved.slice(0, 600));
  ok(!r.stillProne && !/Strength Save|STR save/i.test(r.still), 'no run-up: no save and no Prone', r.still.slice(0, 500));
  ok(!r.catProne && r.catInvProne, "a Grinning Cat's Claws knock Prone only when it was Invisible before it attacked", [r.cat.slice(0, 300), r.catInv.slice(0, 300)]);
  ok(/DC 25/.test(r.bap) || /Strength Save/i.test(r.bap), "a pack monster's \"DC 25 STR save or ... Prone\" hit rolls the save", r.bap.slice(0, 700));

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
