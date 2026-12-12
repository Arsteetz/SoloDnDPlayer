// Off-screen timers, Whelm and poison saves (js/monsters.js, js/spellrules.js, js/spellcast.js, js/party.js, js/campaignsync.js, js/poisons.js):
//   1. Whelm doesn't hold the monster's own side          2. a sheet rest and the campaign's clock count its hours once
//   3. time passing counts down off-screen heroes' effects and Concentration (a hero resting alone too)
//   4. a foe shakes an ally awake from Eyebite and a Sleep Breath   5. Moonbeam and a Stench reach the monster's own side on later turns
//   6. repeated poison saves for a hero off screen        7. a poison's block comes before its damage and Concentration lines
// Run: node tests/offscreen-timers.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  // a check that throws (an older app folder) is a failed check, not the end of the run
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };
  const test = (r, f, m) => { let c = false; try { c = !r.threw && !!f(r); } catch (e) { c = false; } ok(c, m, r); };

  await ev(async () => {
    window.TT = {}; TT.wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = (name, cls) => ({ version: 3, name, level: '5', appliedLevel: 5, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 10, int: 16, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    const sync = async () => { const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5); await Promise.race([syncFeatures(), TT.wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    applyCharData(hero('Bram', 'Fighter')); await sync();
    addAlly(); applyCharData(hero('Cora', 'Wizard'), { keepShared: true }); await sync(); $('spellAbility').value = 'int';
    addAlly(); applyCharData(hero('Dain', 'Fighter'), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora, TT.dain] = P.members.map(m => m.id);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.hp = id => memberHP(memberById(id)).hp;
    TT.set = (id, f) => { const back = P.activeId; switchMember(id, true); f(); saveNow(); switchMember(back, true); };
    TT.condsOf = id => (id === P.activeId ? S.conditions : memberById(id).data.conditions) || {};
    TT.conds = id => Object.keys(TT.condsOf(id)).sort().join();
    TT.foeConds = e => Object.keys(e.conditions || {}).sort().join();
    TT.turnTo = id => { for (let k = 0; k < 14 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (isMemberId(id) && P.activeId !== id) switchMember(id, true); };
    TT.fresh = e => { delete e._atk; delete e._ab; delete e._mv; delete e.uses; e.conc = undefined; };
    // a fight on the turn of `who` ('foe': the first foe)
    TT.fight = (names, dist, who) => {
      TT.rig(null); if (S.combat.active) endCombat(); if (BattleMap.active()) BattleMap.toggle(); S.enemies = []; P.autoMonsters = false; Monsters.picking = null; clearTimeout(autoTimer);
      P.members.forEach(m => { m.control = 'player'; switchMember(m.id, true); $('charAC').value = 16; $('charMaxHP').value = 300; $('charHP').value = 300; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; S.spells = []; S.inventory = [];
        for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 4, used: 0 }; hpChanged(true); });
      const es = names.map(name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 300; e.fearless = true; return e; });
      TT.rig(0.5); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist; }); TT.turnTo(who === 'foe' ? es[0].id : who); TT.rig(null);
      if (who !== 'foe') Object.assign(Battle.turn(), { action: false, bonus: false, move: 0 }); es.forEach(TT.fresh);
      return es; };
    TT.grid = async places => { if (!BattleMap.active()) BattleMap.toggle(); await settled(); Terrain.clear(); Object.entries(places).forEach(([k, [x, y]]) => { BattleMap.state().tokens[k] = { x, y }; }); };
    // whole turn of foe e with tactics t; the hits: [attacks at Bram, Cora, Dain]
    TT.play = (e, t, rnd = 0.5) => { SoloDM.solo.settings.tactics = t; const mind = SoloDM.solo.mind(e.id); if (mind) mind.tag = 'attack'; const m = TT.mark(); TT.rig(rnd); autoMonsterTurn(e); TT.rig(null); clearTimeout(autoTimer); SoloDM.solo.settings.tactics = 'toolbox'; const log = TT.log(m); return { log, at: ['Bram', 'Cora', 'Dain'].map(x => (log.match(new RegExp(`👹 [^\\n]*→ ${x}`, 'g')) || []).length) }; };
    // c: the Couatl that puts them to sleep, all the way to Unconscious when deep
    TT.sleep = (c, ids, deep) => { const back = P.activeId; TT.rig(0.001); ids.forEach(id => { delete c._atk; c.uses = {}; const k = c.conc; Monsters.use(c.id, 'Sleep', [id]); if (deep) { Monsters.tick(id, 'end'); if (!/unconscious/.test(TT.conds(id))) Monsters.tick(id, 'end'); } }); TT.rig(null); if (P.activeId !== back) switchMember(back, true); delete c._atk; };
    TT.wakeBtn = id => Monsters.pcActions().find(a => a.id === 'wake:' + id);
  });
  await ev(() => {
    // a bottled poison on a hero who fails the save; then back to Bram
    TT.poison = (id, key) => { switchMember(id, true); TT.rig(0.001); Poisons.subjectMe(key); TT.rig(null); saveNow(); switchMember(TT.bram, true); };
    TT.mins = id => (TT.condsOf(id).unconscious || {}).mins;
    TT.quiet = () => { TT.fight(['Wolf'], 30, TT.bram); endCombat(); S.enemies = []; };
    TT.finish = async f => { const t = setInterval(() => { const x = $('srDone'); if (x && $('modalOverlay').style.display === 'flex') x.click(); }, 5); await Promise.race([f(), TT.wait(6000)]); clearInterval(t); };
    TT.two = (a, b, dist = 5) => TT.fight([a, b], dist, 'foe');
    TT.onGrid = async (e, places) => { await TT.grid(Object.assign({ ['e:' + e.id]: [8, 8], [TT.bram]: [28, 1], [TT.cora]: [28, 3], [TT.dain]: [28, 5] }, places)); };
  });
  let r;

  // ---------- 1. Whelm ----------
  r = await ev(async () => { const [el, w] = TT.two('Water Elemental', 'Worg', 10); await TT.onGrid(el, { ['e:' + w.id]: [8, 8] }); const m = TT.mark(); TT.rig(0.001); Monsters.use(el.id, 'Whelm', [TT.bram, w.id]); TT.rig(null); const out = { worg: TT.foeConds(w), hurt: 300 - w.hp, bram: TT.conds(TT.bram), log: TT.log(m) }; BattleMap.toggle(); return out; });
  test(r, r => r.hurt > 0 && !/grappled|restrained/.test(r.worg) && /lets go of Worg/.test(r.log) && /grappled/.test(r.bram) && /restrained/.test(r.bram), 'Whelm: the Worg in its space takes the damage but isn\'t held; the hero still is');

  // ---------- 3. time for heroes off screen ----------
  r = await ev(() => { TT.quiet(); const d = id => memberById(id).data;
    TT.set(TT.cora, () => { S.effects = [{ name: 'Test Ward', rounds: 900 }]; S.concentration = { spell: 'Test Hold', rounds: 900 }; });
    TT.set(TT.dain, () => { S.effects = [{ name: 'Long Ward', rounds: 6000 }]; });
    const m = TT.mark(); Spells.passTime(60, 'test'); const one = { e: d(TT.cora).effects[0].rounds, c: d(TT.cora).concentration.rounds, dain: d(TT.dain).effects[0].rounds, on: P.activeId === TT.bram };
    Spells.passTime(60, 'test'); return { one, two: { e: d(TT.cora).effects.length, c: d(TT.cora).concentration, dain: d(TT.dain).effects[0].rounds, on: P.activeId === TT.bram }, log: TT.log(m) }; });
  test(r, r => r.one.e === 300 && r.one.c === 300 && r.one.dain === 5400 && r.one.on && r.two.e === 0 && !r.two.c && r.two.dain === 4800 && r.two.on && /Test Hold/.test(r.log), 'an hour passes: off-screen heroes\' effects and Concentration count down, and end; the sheet on screen stays');

  // ---------- 2. a sheet rest and the campaign's clock ----------
  r = await ev(async () => { TT.quiet(); const d = id => memberById(id).data, ward = () => d(TT.dain).effects[0].rounds;
    TT.set(TT.dain, () => { S.effects = [{ name: 'Long Ward', rounds: 6000 }]; });
    const br = SoloBridge.syncSheetParty; SoloBridge.syncSheetParty = () => false; P.campaignModule = 'tt-mod'; P.campaignTime = 0; delete P.restAhead;
    const pub = t => { localStorage.setItem('soloDndCampaignParty', JSON.stringify({ module: 'tt-mod', time: t, rev: 1, members: {}, items: [] })); CampaignSync.sync('test'); };
    try {
      await TT.finish(() => takeShortRest()); const rest = { ahead: P.restAhead, dain: ward() };
      pub(3600); const synced = { dain: ward(), time: P.campaignTime, ahead: P.restAhead };
      pub(7200); const later = ward();
      await TT.finish(() => partyShortRest()); const party = { ahead: P.restAhead, dain: ward() };
      return { rest, synced, later, party };
    } finally { SoloBridge.syncSheetParty = br; localStorage.removeItem('soloDndCampaignParty'); ['campaignModule', 'campaignTime', 'restAhead', 'lastRest'].forEach(k => delete P[k]); saveNow(); } });
  test(r, r => r.rest.ahead === 60 && r.rest.dain === 5400 && r.synced.dain === 5400 && r.synced.time === 3600 && !r.synced.ahead && r.later === 4800 && r.party.ahead === 60 && r.party.dain === 4200,
    'a hero resting alone: the hour passes for the others too; the campaign\'s clock moving for that rest doesn\'t count it again, a later hour does; a party rest counts once');

  // ---------- 4. shaking an ally awake ----------
  r = await ev(async () => { const [w, u] = TT.fight(['Worg', 'Worg'], 5, TT.cora); $('spellAbility').value = 'int'; S.spells = [{ id: 9801, name: 'Eyebite', level: 6 }];
    const t = setInterval(() => { const x = [...document.querySelectorAll('#modalContent button')].find(y => /Asleep/.test(y.textContent)); if (x && $('modalOverlay').style.display === 'flex') x.click(); }, 5);
    TT.rig(0.01); castSpell(9801, { targets: [w.id] }); await TT.wait(150); clearInterval(t); TT.rig(null);
    const a = TT.foeConds(w); TT.turnTo(u.id); TT.fresh(u); w.dist = u.dist = 5; const m = TT.mark(), did = Monsters.shakeAwake(u);
    return { a, did, c: TT.foeConds(w), holds: (w.spellHolds || []).length, log: TT.log(m) }; });
  test(r, r => /unconscious/.test(r.a) && r.did && !/unconscious/.test(r.c) && !r.holds && /shake Worg awake: Eyebite ends/.test(r.log), 'a Worg shakes the other awake from Eyebite');
  test(await ev(() => ((TT.cora === P.activeId ? S.concentration : memberById(TT.cora).data.concentration) || {}).spell || ''), c => c === 'Eyebite', 'Eyebite goes on: its caster can still use it on the next foe');
  r = await ev(async () => { const [d, w, u] = TT.fight(['Adult Brass Dragon', 'Worg', 'Worg'], 10, 'foe'); await TT.onGrid(d, { ['e:' + w.id]: [12, 8], ['e:' + u.id]: [14, 8] });
    TT.rig(0.001); Monsters.use(d.id, 'Sleep Breath', [w.id]); TT.turnTo(w.id); nextTurn(); clearTimeout(autoTimer); TT.rig(null);
    const a = TT.foeConds(w); TT.turnTo(u.id); TT.fresh(u); const m = TT.mark(), did = Monsters.shakeAwake(u); const out = { a, did, c: TT.foeConds(w), holds: (w.spellHolds || []).length, log: TT.log(m) }; BattleMap.toggle(); return out; });
  test(r, r => /unconscious/.test(r.a) && r.did && !/unconscious/.test(r.c) && !r.holds && /Sleep Breath ends/.test(r.log), 'and from a dragon\'s Sleep Breath');

  // ---------- 5. lasting areas on the monster's own side ----------
  r = await ev(async () => { const [d, w] = TT.fight(['Druid', 'Worg'], 30, 'foe'); TT.rig(0.01); Monsters.use(d.id, 'Moonbeam', [TT.bram, w.id]); TT.rig(null);
    const hp0 = w.hp, chip = /Worg in Moonbeam ✕/.test(Monsters.cardHTML(d) || ''); TT.rig(0.01); const m = TT.mark(); Monsters.tick(w.id, 'end'); TT.rig(null);
    const out = { inside: d.conc.zone.inside.map(String).includes(String(w.id)), chip, hurt: hp0 - w.hp, log: TT.log(m) };
    Monsters.leaveZone(d.id, String(w.id)); const hp1 = w.hp; Monsters.tick(w.id, 'end'); out.left = w.hp === hp1; return out; });
  test(r, r => r.inside && r.chip && r.hurt > 0 && /Worg ends its turn in Druid's Moonbeam/.test(r.log) && r.left, 'Moonbeam: the Worg it caught takes it again at the end of its turn, until its chip\'s ✕ takes it out');
  r = await ev(async () => { const [pr, w] = TT.fight(['Priest', 'Worg'], 10, 'foe'); await TT.onGrid(pr, { ['e:' + w.id]: [10, 8] }); TT.rig(0.01); Monsters.use(pr.id, 'Spirit Guardians', [TT.bram]); const hp = w.hp; Monsters.tick(w.id, 'end'); TT.rig(null); const out = { zone: !!(pr.conc && pr.conc.zone), same: w.hp === hp }; BattleMap.toggle(); return out; });
  test(r, r => r.zone && r.same, 'Spirit Guardians spares the Priest\'s companions');
  r = await ev(async () => { const [g, w, u] = TT.fight(['Ghast', 'Worg', 'Worg'], 10, 'foe'); await TT.onGrid(g, { ['e:' + w.id]: [9, 8], ['e:' + u.id]: [20, 14] });
    TT.rig(0.001); const m = TT.mark(); Monsters.tick(w.id, 'start'); Monsters.tick(u.id, 'start'); TT.rig(null); const near = TT.foeConds(w), far = TT.foeConds(u);
    delete w.conditions.poisoned; TT.rig(0.99); Monsters.tick(w.id, 'start'); TT.rig(0.001); Monsters.tick(w.id, 'start'); TT.rig(null);
    const out = { near, far, immune: TT.foeConds(w), log: TT.log(m) }; BattleMap.toggle(); return out; });
  test(r, r => /poisoned/.test(r.near) && !/poisoned/.test(r.far) && /Stench/.test(r.log) && !/poisoned/.test(r.immune) && /immune to Ghast's Stench/.test(r.log), 'a Ghast\'s Stench: the Worg next to it is Poisoned, one far off isn\'t; after a save it is immune');

  // ---------- 6. repeated poison saves off screen ----------
  r = await ev(() => { TT.fight(['Worg'], 30, TT.bram); TT.poison(TT.cora, 'burnt othur fumes'); const hp0 = TT.hp(TT.cora), m = TT.mark(); TT.rig(0.001);
    for (let k = 0; k < 14 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.cora); k++) { nextTurn(); clearTimeout(autoTimer); }
    TT.rig(null); const log = TT.log(m), i = log.indexOf('☠️ Burnt Othur Fumes, the repeated save: Cora'); return { i, dmg: log.indexOf('🩸 Cora takes'), hurt: hp0 - TT.hp(TT.cora), log, rep: !!memberById(TT.cora).data.fx.poisonRep || (P.activeId === TT.cora && !!S.fx.poisonRep) }; });
  test(r, r => r.i >= 0 && r.dmg > r.i && r.hurt > 0 && r.rep, 'Burnt Othur Fumes: Cora, off screen, repeats the save at the start of her turn and takes its damage (its block first)');
  r = await ev(() => { TT.fight(['Worg'], 30, TT.bram); TT.poison(TT.cora, 'burnt othur fumes'); const was = !!memberById(TT.cora).data.fx.poisonRep; TT.rig(0.99); endCombat(); TT.rig(null); return { was, rep: !!(memberById(TT.cora).data.fx || {}).poisonRep, on: P.activeId === TT.bram }; });
  test(r, r => r.was && !r.rep && r.on, 'the fight ends: her fumes are rolled out to their end as the sheet on screen\'s are');

  // ---------- 7. the poison's block first ----------
  r = await ev(() => { TT.quiet(); S.concentration = { spell: 'Bless', rounds: 10 }; const m = TT.mark(); TT.rig(0.001); Poisons.subjectMe('serpent venom'); TT.rig(null); const lines = [...$('log').children].slice(m).map(x => x.textContent); S.concentration = null; return { first: lines[0] || '', n: lines.length, all: lines.join('\n') }; });
  test(r, r => /^☠️ Bram/.test(r.first) && r.n > 1 && /Concentration|Bless/.test(r.all), 'a poison on the hero: its block, then the damage and the Concentration save');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
