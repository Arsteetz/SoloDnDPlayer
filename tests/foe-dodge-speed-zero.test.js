// A foe's Dodge, a foe's Speed for the rules when it is attacked or saves, the engine's underwater setting, a sheet Speed of 0
// (solo/dm.js; js/combat.js foeDodge, foeDodgeLost, sheetRulesSpeed; js/battle.js attackMods; js/utils.js d20Mods;
// js/features-ui.js and js/spellcast.js enemySave; engine/rules.js speedOf; engine/core.js `underwater`).
// Run: node tests/foe-dodge-speed-zero.test.js [folder of another copy of the app]
//   1. a foe the Solo DM's AI has Dodge: attacks against it have Disadvantage (the roll and the odds on the card), it has Advantage
//      on Dexterity saves (a spell's and a feature's), until its next turn starts or the fight ends
//   2. the Dodge gives nothing while the foe is at Speed 0 (held, a fish on land) or Incapacitated; a fish underwater has it
//   3. as before: a foe that does not Dodge, a held action, its other saves
//   4. the engine's `underwater` action: a swimmer with no walking Speed moves on its Swim Speed there
//   5. a sheet Speed typed as 0 is Speed 0; flyers, swimmers underwater and every other Speed as before
const settled = require('./settled');
const puppeteer = require('puppeteer-core');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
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
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dragonborn', hp: '900', maxHp: '900', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // a new fight with one foe 5 ft away; the Solo DM's AI plays its turn with the plan given ('dodge', 'hold'), then it is Bram's turn
    TT.fight = plan => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; if (Situations.underwater()) Situations.setUnderwater(false);
      const e = TT.foe('Goblin Warrior'); e.dist = 5; startCombat(); clearTimeout(autoTimer);
      if (plan) TT.foeTurn(e, plan);
      TT.turnOf(TT.bram); S.targetId = e.id; e.dist = 5; Object.assign(Battle.turn(), { action: false, bonus: false, attacks: 0, move: 0 });
      return e;
    };
    TT.foeTurn = (e, plan) => {
      const s = SoloDM.solo, was = s.settings.tactics, mt = s.monsterTurn, m0 = TT.mark(); s.settings.tactics = 'auto';
      s.monsterTurn = c => ({ action: plan, text: plan === 'dodge' ? `${c.name} takes the Dodge action.` : `${c.name} holds.` });
      try { TT.turnOf(e.id); autoMonsterTurn(e); } finally { s.monsterTurn = mt; s.settings.tactics = was; clearTimeout(autoTimer); }
      TT.planLog = TT.log(m0);
    };
    // what the rules give Bram's attack on e, and e's saves
    TT.atk = e => { const m = d20Mods('attack', 'str', { target: e }); return `${m.mode}|${m.dis.join()}`; };
    TT.odds = e => { Battle.armed = { kind: 'weapon', id: 'w1' }; try { const o = Battle.oddsFor(e); return o ? `${o.mode}|${(o.dis || []).join()}` : 'no odds'; } finally { Battle.armed = null; } };
    TT.swing = async () => { Object.assign(Battle.turn(), { action: false, attacks: 0 }); const m0 = TT.mark(); TT.dice(0.5); try { rollAttack('w1'); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer); Object.assign(Battle.turn(), { action: false, attacks: 0 }); return TT.log(m0); };
    TT.save = (e, abil) => { TT.dice(0.5); try { return Spells.enemySave(e, abil, 10, 'damage', false).line; } finally { TT.dice(null); } };
    TT.breath = async e => {
      const card = S.trackers.find(t => t.name === 'Breath Weapon'); card.used = 0; S.targetId = e.id; Object.assign(Battle.turn(), { action: false, attacks: 0 });
      const m0 = TT.mark(); TT.dice(0.5); try { useFeature(card.id); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer);
      return (TT.log(m0).split('\n').find(l => /DEX save DC/.test(l)) || TT.log(m0)).slice(0, 160);
    };
    TT.all = async e => ({ atk: TT.atk(e), odds: TT.odds(e), swing: await TT.swing(), dex: TT.save(e, 'dex'), str: TT.save(e, 'str'), breath: await TT.breath(e) });
  });
  const two = s => /d20\[\d+,\d+\]/.test(s);          // two d20s were rolled

  // ---------- 1. a foe Dodges ----------
  let r = await ev(async () => {
    const e = TT.fight('dodge'), out = { plan: TT.planLog, fx: (e.effects || []).map(x => x.name).join(), used: Monsters.actionWhy ? Monsters.actionWhy(e) : '' };
    Battle.render(); await settled(); out.chip = [...document.querySelectorAll('.bt-effects .chip')].map(x => x.textContent.trim()).join('|');
    Object.assign(out, await TT.all(e));
    out.saved = (JSON.parse(JSON.stringify(S.enemies[0])).effects || []).some(x => x.dodge);
    // it lasts through the round, and ends when its own next turn starts
    nextTurn(); clearTimeout(autoTimer); out.atStart = (e.effects || []).some(x => x.dodge); out.whose = String((S.combat.order[S.combat.turn] || {}).id) === String(e.id);
    out.after = TT.atk(e);
    return out;
  });
  ok(/takes the Dodge action\..*attack rolls against it have Disadvantage and it has Advantage on Dexterity saves/.test(r.plan) && r.fx === 'Dodge', 'the AI has a foe Dodge: the log says what that does and the foe carries the Dodge', [r.plan, r.fx]);
  ok(/Dodge/.test(r.chip), 'its card shows the Dodge', r.chip);
  ok(r.atk === 'dis|target Dodge' && /^dis\|/.test(r.odds) && /Dodge/.test(r.odds), 'attacks against it have Disadvantage, and the odds on its card count it', [r.atk, r.odds]);
  ok(two(r.swing) && /Disadvantage[^\n]*Dodge/.test(r.swing), 'the attack roll is two d20s and the log names the Dodge', r.swing.slice(0, 220));
  ok(two(r.dex) && /Advantage: Dodge/.test(r.dex) && !two(r.str) && !/Dodge/.test(r.str), 'it has Advantage on a Dexterity save, not on a Strength save', [r.dex, r.str]);
  ok(two(r.breath), "a feature's Dexterity save (Breath Weapon) is rolled with Advantage too", r.breath);
  ok(r.saved, 'the Dodge is saved with the foe');
  ok(r.whose && !r.atStart && r.after === 'normal|', 'it ends when its next turn starts', [r.whose, r.atStart, r.after]);

  r = await ev(async () => {
    const out = {}; let e = TT.fight('dodge'); out.on = (e.effects || []).some(x => x.dodge);
    endCombat(); out.end = (e.effects || []).some(x => x.dodge);
    // a Dodge can't be left on a foe outside a fight
    if (typeof foeDodge === 'function') foeDodge(e); out.noFight = (e.effects || []).some(x => x.dodge);
    // other effects on the foe are kept when the Dodge ends
    e = TT.fight('dodge'); e.effects.push({ name: 'Bane', mods: { saveBonusDice: '-1d4' } }); TT.turnOf(e.id); out.kept = (e.effects || []).map(x => x.name).join();
    return out;
  });
  ok(r.on && !r.end && !r.noFight && r.kept === 'Bane', 'it ends with the fight, is not set outside one, and leaves the foe\'s other effects alone', r);

  // ---------- 2. nothing from it at Speed 0 or while Incapacitated ----------
  r = await ev(async () => {
    const out = {}; let e = TT.fight('dodge');
    e.conditions = { grappled: { source: TT.bram } }; out.held = await TT.all(e);
    e.conditions = {}; e.speed = { walk: 0, swim: 60 }; out.fish = await TT.all(e);
    Situations.setUnderwater(true); out.fishWet = { atk: TT.atk(e), dex: TT.save(e, 'dex'), odds: TT.odds(e) }; Situations.setUnderwater(false);
    e.speed = { walk: 0, fly: 40 }; out.flyer = { atk: TT.atk(e), dex: TT.save(e, 'dex') };
    e.speed = { walk: 30 }; e.conditions = { incapacitated: true }; out.incap = { atk: TT.atk(e), dex: TT.save(e, 'dex'), breath: await TT.breath(e) };
    e.conditions = { stunned: true }; out.stun = { atk: TT.atk(e), dex: TT.save(e, 'dex') };
    e.conditions = {}; out.back = { atk: TT.atk(e), dex: TT.save(e, 'dex') };
    return out;
  });
  const none = x => !/Dodge/.test(x.atk) && !/Dodge/.test(x.dex) && (!x.odds || !/Dodge/.test(x.odds)) && (!x.swing || !/Dodge/.test(x.swing)) && (!x.breath || !two(x.breath));
  ok(none(r.held) && !two(r.held.dex), 'a held foe (Speed 0) gets nothing from its Dodge: the attack, the odds, its DEX saves', r.held);
  ok(none(r.fish) && !two(r.fish.dex), 'a fish on land (walking Speed 0) gets nothing from it', r.fish);
  ok(r.fishWet.atk === 'dis|target Dodge' && /Advantage: Dodge/.test(r.fishWet.dex) && /Dodge/.test(r.fishWet.odds), 'underwater the fish swims, so its Dodge works', r.fishWet);
  ok(r.flyer.atk === 'dis|target Dodge' && /Advantage: Dodge/.test(r.flyer.dex), 'a flyer with no walking Speed has it', r.flyer);
  ok(none(r.incap) && none(r.stun) && /automatic failure/.test(r.stun.dex), 'an Incapacitated or Stunned foe gets nothing from it', [r.incap, r.stun]);
  ok(r.back.atk === 'dis|target Dodge' && /Advantage: Dodge/.test(r.back.dex), 'and it works again once that has passed', r.back);

  // ---------- 3. as before ----------
  r = await ev(async () => {
    const out = {}; let e = TT.fight(); out.plain = await TT.all(e); out.plainFx = (e.effects || []).length;
    e = TT.fight('hold'); out.hold = { plan: TT.planLog, fx: (e.effects || []).length, atk: TT.atk(e) };
    e = TT.fight(); e.effects = [{ name: 'Enlarge', mods: { advSaves: ['str'] } }]; e.conditions = { grappled: { source: TT.bram } }; out.enlarge = TT.save(e, 'str');
    e.conditions = { restrained: true }; out.restrained = TT.atk(e);
    return out;
  });
  ok(r.plain.atk === 'normal|' && !two(r.plain.swing) && !two(r.plain.dex) && !two(r.plain.breath) && r.plainFx === 0, 'a foe that did not Dodge is attacked and saves as before', r.plain);
  ok(/holds\.$/.test(r.hold.plan.trim()) && r.hold.fx === 0 && r.hold.atk === 'normal|', 'a foe that holds its action is not Dodging', r.hold);
  ok(/Advantage: Enlarge/.test(r.enlarge), "another effect's Advantage on a save is not tied to Speed (Enlarge on a held foe)", r.enlarge);
  ok(/^adv\|/.test(r.restrained), 'a Restrained foe is still attacked with Advantage', r.restrained);

  // ---------- 4. the engine's underwater setting ----------
  r = await ev(() => {
    const g = SRDEngine.createGame({ seed: 'wet' }), add = (name, speed) => { g.dispatch({ type: 'addCreature', creature: { name, speed, hp: 20, maxHp: 20 } }); return g.creatures().slice(-1)[0].id; };
    const fish = add('Fish', { walk: 0, swim: 60 }), wolf = add('Wolf', { walk: 40 }), eel = add('Eel', { walk: 5, swim: 30 }), bat = add('Bat', { walk: 0, fly: 30 }), rock = add('Rock', { walk: 0 });
    const sp = () => [fish, wolf, eel, bat, rock].map(id => { const x = g.restrictions(id); return `${x.speed}${x.blocked.move ? '!' : ''}`; }).join();
    const out = { land: sp() };
    const res = g.dispatch({ type: 'underwater' }); out.ok = res.ok; out.text = res.ok ? res.events.map(x => x.text).join(' ') : res.error; out.wet = sp();
    g.dispatch({ type: 'startCombat', ids: [fish] }); out.move = ((g.current() || {}).turn || {}).movement; g.dispatch({ type: 'endCombat' });
    out.kept = SRDEngine.createGame({ state: JSON.parse(g.toJSON()) }).restrictions(fish).speed;
    g.dispatch({ type: 'underwater', on: false, ids: [fish] }); out.one = sp(); out.oneText = g.log().slice(-1)[0].text;
    g.dispatch({ type: 'underwater', ids: [fish] }); g.dispatch({ type: 'underwater', on: false }); out.dry = sp();
    out.bad = g.dispatch({ type: 'underwater', ids: ['nobody'] }).ok;
    out.schema = SRDEngine.toolSchemas().some(t => (t.name || (t.function && t.function.name)) === 'underwater');
    return out;
  });
  ok(r.land === '0!,40,5,30,0!', 'engine, on land: a swimmer with no walking Speed is at Speed 0 (as before)', r.land);
  ok(r.ok && r.wet === '60,40,5,30,0!' && /underwater/.test(r.text), 'engine, `underwater`: it moves on its Swim Speed; walkers, a flyer and a creature with no Swim Speed are unchanged', [r.wet, r.text]);
  ok(r.move === 60, 'its movement for the turn is its Swim Speed', r.move);
  ok(r.kept === 60, 'the setting is kept in the saved game', r.kept);
  ok(r.one === '0!,40,5,30,0!' && /Fish is out of the water/.test(r.oneText) && r.dry === '0!,40,5,30,0!', 'it can be turned off for one creature or for everyone', [r.one, r.oneText, r.dry]);
  ok(r.bad === false && r.schema, 'an unknown creature is refused; the action is in the tool list', [r.bad, r.schema]);

  // ---------- 5. the sheet's Speed ----------
  r = await ev(() => {
    if (S.combat.active) endCombat(); S.enemies = [];
    const was = $('charSpeed').value, sp = (text, water) => { $('charSpeed').value = text; if (water) Situations.setUnderwater(true); try { const x = pcRestrictions(); return `${x.speed}${x.blocked.move ? '!' : ''}/${Battle.speedNow()}`; } finally { if (water) Situations.setUnderwater(false); } };
    const out = { zero: [sp('0'), sp('0ft'), sp('0 ft')], same: [sp('30'), sp('30ft'), sp('25'), sp(''), sp('fast'), sp('40ft, fly 60')], fly: sp('0ft, fly 40'), fish: sp('0ft, swim 60'), fishWet: sp('0ft, swim 60', true), walkWet: sp('30ft, swim 30', true) };
    $('charSpeed').value = '0'; out.why = pcRestrictions().blocked.move;
    $('charSpeed').value = '30'; S.exhaustion = 6; out.exh = pcRestrictions().blocked.move; S.exhaustion = 0;
    S.conditions = { grappled: true }; out.held = pcRestrictions().blocked.move; S.conditions = {};
    $('charSpeed').value = was; return out;
  });
  ok(r.zero.join() === '0!/0,0!/0,0!/0' && r.why === 'Speed 0', 'a sheet Speed typed as 0 is Speed 0: no movement (it was read as 30)', [r.zero, r.why]);
  ok(r.same.join() === '30/30,30/30,25/25,30/30,30/30,40/40', 'every other Speed as before: typed with or without "ft", empty or unreadable (30)', r.same);
  ok(/^40\//.test(r.fly) && /^0!\//.test(r.fish) && /^60\//.test(r.fishWet) && /^30\//.test(r.walkWet), 'a form with no walking Speed flies, or swims in a fight underwater; on land the fish is at Speed 0', [r.fly, r.fish, r.fishWet, r.walkWet]);
  ok(/Exhaustion 6/.test(r.exh) && /grappled/.test(r.held), 'Exhaustion and being held set Speed 0 as before', [r.exh, r.held]);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
