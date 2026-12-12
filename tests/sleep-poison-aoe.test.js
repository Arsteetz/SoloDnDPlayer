// Sleep, poison and area attacks (js/poisons.js, js/spellcast.js, js/combat.js, js/monsters.js, js/areas.js, js/range.js, engine/bridge.js):
//   1. time passes for every party member, on screen or not      2. a rest doesn't end a sleep that has time of its own left
//   3. a bottled sleep poison ends Concentration                 4. Paralyzing Breath is not used on heroes who can't act
//   5. Unconscious adds Prone: by hand, Eyebite, knocked out     6. no grid map: a foe must get next to the ally it shakes awake
//   7. a monster's area catches its own side on the grid map     8. old saves and a linked campaign
// Run: node tests/sleep-poison-aoe.test.js [app folder]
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

  // ---------- 1. time, for the whole party ----------
  r = await ev(() => { TT.quiet(); TT.poison(TT.cora, "lolth's sting"); TT.poison(TT.dain, 'oil of taggit'); const was = TT.mins(TT.dain); Spells.passTime(30, 'test'); const half = TT.conds(TT.cora); Spells.passTime(30, 'test'); const out = { was, half, cora: TT.conds(TT.cora), dain: TT.mins(TT.dain), on: P.activeId === TT.bram }; switchMember(TT.cora, true); out.shown = TT.conds(TT.cora); return out; });
  test(r, r => r.was === 1440 && /unconscious/.test(r.half) && r.cora === 'prone' && r.dain === 1380 && r.on && r.shown === 'prone', 'two heroes off screen: an hour ends one\'s sleep and takes an hour off the other\'s; the sheet on screen stays');
  r = await ev(() => { TT.quiet(); TT.poison(TT.bram, "lolth's sting"); Spells.passTime(60, 'test'); return TT.conds(TT.bram); });
  test(r, r => r === 'prone', 'the hero on screen as before');
  r = await ev(() => { TT.quiet(); TT.poison(TT.cora, 'pale tincture'); const rep = !!(memberById(TT.cora).data.fx || {}).poisonRep, hp = TT.hp(TT.cora), b = TT.hp(TT.bram); TT.rig(0.001); Spells.passTime(1440, 'test'); TT.rig(null); return { rep, lost: hp - TT.hp(TT.cora), b: b - TT.hp(TT.bram), on: P.activeId === TT.bram }; });
  test(r, r => r.rep && r.lost > 0 && r.b === 0 && r.on, 'Pale Tincture\'s daily save and damage, for a hero off screen');
  r = await ev(() => { TT.quiet(); TT.poison(TT.cora, 'oil of taggit'); partyLongRest(); const long = TT.mins(TT.cora); return { long, on: P.activeId === TT.bram }; });
  test(r, r => r.long === 960 && r.on, 'a party Long Rest is one rest: 8 hours, not 8 for each member');
  r = await ev(async () => { TT.quiet(); TT.poison(TT.cora, 'oil of taggit'); await TT.finish(partyShortRest); return TT.mins(TT.cora); });
  test(r, r => r === 1380, 'so is a party Short Rest: 1 hour');

  // ---------- 2. rests ----------
  r = await ev(async () => { const out = {}, go = async (key, f) => { TT.quiet(); TT.poison(TT.cora, key); switchMember(TT.cora, true); await f(); return TT.conds(TT.cora); };
    out.long = await go('oil of taggit', takeLongRest); out.short = await go('oil of taggit', () => TT.finish(takeShortRest)); damagePlayer(1, 'a test'); out.hurt = TT.conds(TT.cora);
    out.over = await go("lolth's sting", takeLongRest); TT.quiet(); setCondition('unconscious', true); takeLongRest(); out.other = TT.conds(P.activeId); return out; });
  test(r, r => /unconscious/.test(r.long) && /unconscious/.test(r.short) && /prone/.test(r.short), 'Oil of Taggit (24 hours): a Long or a Short Rest doesn\'t wake the hero');
  test(r, r => r.hurt && !/unconscious/.test(r.hurt), 'damage still does');
  test(r, r => !/unconscious|prone/.test(r.over), 'Lolth\'s Sting (1 hour) runs out during a Long Rest, and the hero gets up');
  test(r, r => r.other === '', 'Unconscious without a time of its own ends with a Long Rest as before');
  r = await ev(() => { TT.fight(['Pseudodragon'], 5, 'foe'); const d = S.enemies[0]; TT.rig(0.001); Monsters.use(d.id, 'Sting', [TT.cora]); TT.rig(null); endCombat(); switchMember(TT.cora, true); const before = TT.conds(TT.cora); Spells.wakeUp(); const still = TT.conds(TT.cora); Spells.passTime(60, 'test'); return { before, still, after: TT.conds(TT.cora) }; });
  test(r, r => /unconscious/.test(r.before) && /unconscious/.test(r.still) && r.after === 'prone', 'a stat block\'s poison (Pseudodragon Sting) is kept by its own hour too');

  // ---------- 3. Concentration ----------
  r = await ev(() => { const go = (key, v) => { TT.quiet(); switchMember(TT.cora, true); S.concentration = { spell: 'Bless', rounds: 10 }; TT.rig(v); Poisons.subjectMe(key); TT.rig(null); return { c: TT.conds(TT.cora), conc: !!S.concentration }; }; return { ether: go('essence of ether', 0.001), oil: go('oil of taggit', 0.001), saved: go('essence of ether', 0.99) }; });
  test(r, r => /unconscious/.test(r.ether.c) && !r.ether.conc && /unconscious/.test(r.oil.c) && !r.oil.conc, 'a bottled sleep poison ends the hero\'s Concentration');
  test(r, r => r.saved.c === '' && r.saved.conc, 'a successful save doesn\'t');
  r = await ev(() => { const [m] = TT.fight(['Mage'], 5, TT.bram); m.conc = { spell: 'Fly' }; S.inventory = [{ id: 5, name: 'Essence of Ether', qty: 1 }]; TT.rig(0.001); Poisons.use('essence of ether', m.id); TT.rig(null); return { c: TT.foeConds(m), conc: !!m.conc }; });
  test(r, r => /unconscious/.test(r.c) && !r.conc, 'a poisoned foe loses its own Concentration');

  // ---------- 4. Paralyzing Breath ----------
  await ev(() => { TT.breath = (cond, ids) => { const [d] = TT.fight(['Adult Silver Dragon'], 10, 'foe'); d.uses = {}; Monsters.abilities(d).forEach(a => { if (a.name === 'Paralyzing Breath') return; if (a.recharge) d.uses[a.name] = 'spent'; else if (a.perDay) d.uses[a.name] = a.perDay; }); d.conc = { spell: 'test' };
    ids.forEach(id => { TT.condsOf(id)[cond] = { source: 'test' }; }); const m = TT.mark(); const x = TT.play(d, 'engine', 0.5); return { log: x.log, n: x.at.reduce((a, b) => a + b, 0), who: ['Bram', 'Cora', 'Dain'].filter(n => new RegExp(n + ': Constitution Save').test(x.log)).join() }; }; });
  r = await ev(() => TT.breath('stunned', []));
  test(r, r => /Paralyzing Breath/.test(r.log) && r.who === 'Bram,Cora,Dain', 'three heroes who can act: a silver dragon breathes on them');
  r = await ev(() => Object.fromEntries(['incapacitated', 'paralyzed', 'unconscious', 'petrified', 'stunned'].map(c => [c, TT.breath(c, P.members.map(m => m.id))])));
  test(r, r => Object.keys(r).length === 5 && Object.values(r).every(x => !/Paralyzing Breath/.test(x.log) && x.n > 0), 'none when all are Incapacitated, Paralyzed, Unconscious, Petrified or Stunned: it attacks instead');
  r = await ev(() => TT.breath('paralyzed', [TT.bram, TT.cora]));
  test(r, r => !/Paralyzing Breath/.test(r.log) || r.who === 'Dain', 'with one hero left who can act it is aimed at that one only');

  // ---------- 5. Prone ----------
  r = await ev(() => { const [w] = TT.fight(['Worg'], 5, TT.bram); setCondition('unconscious', true); setEnemyCondition(w.id, 'unconscious', true); const out = { h: TT.conds(TT.bram), e: TT.foeConds(w) }; setCondition('unconscious', false); setEnemyCondition(w.id, 'unconscious', false); out.h2 = TT.conds(TT.bram); out.e2 = TT.foeConds(w); return out; });
  test(r, r => r.h === 'prone,unconscious' && r.e === 'prone,unconscious' && r.h2 === 'prone' && r.e2 === 'prone', 'set by hand, on a hero and a foe: Prone too, and still Prone afterwards');
  r = await ev(async () => { const [w] = TT.fight(['Worg'], 5, TT.cora); $('spellAbility').value = 'int'; S.spells = [{ id: 9801, name: 'Eyebite', level: 6 }]; const t = setInterval(() => { const x = [...document.querySelectorAll('#modalContent button')].find(y => /Asleep/.test(y.textContent)); if (x && $('modalOverlay').style.display === 'flex') x.click(); }, 5); TT.rig(0.01); castSpell(9801, { targets: [w.id] }); await TT.wait(150); clearInterval(t); TT.rig(null); const c = TT.foeConds(w); damageEnemy(w, 1); return { c, after: TT.foeConds(w) }; });
  test(r, r => r.c === 'prone,unconscious' && r.after === 'prone', 'Eyebite\'s Asleep: the same');
  r = await ev(() => { const [o] = TT.fight(['Ooze', 'Gray Ooze'], 5, TT.bram).slice(1); const im = Situations.condImmune(o, 'prone'); o.conditions = {}; foeProne(o, 'x'); return { im, c: TT.foeConds(o) }; });
  test(r, r => r.im && r.c === '', 'a foe immune to Prone doesn\'t get it');

  // ---------- 6. shaking awake off the grid map ----------
  await ev(() => { TT.shake = (d1, d2, f) => { const [w, u] = TT.fight(['Worg', 'Worg'], 5, TT.bram); S.inventory = [{ id: 5, name: 'Essence of Ether', qty: 1 }]; TT.rig(0.001); Poisons.use('essence of ether', w.id); TT.rig(0.5); TT.turnTo(u.id); TT.rig(null); w.dist = d1; u.dist = d2; if (f) f(u); const m = TT.mark(), did = Monsters.shakeAwake(u); return { did, c: TT.foeConds(w), dist: u.dist, log: TT.log(m) }; }; });
  r = await ev(() => ({ near: TT.shake(60, 60), walk: TT.shake(60, 30), far: TT.shake(120, 30) }));
  test(r, r => r.near.did && r.near.dist === 60 && !/moves/.test(r.near.log) && !/unconscious/.test(r.near.c), 'next to it: no movement');
  test(r, r => r.walk.did && r.walk.dist === 55 && /moves 25 ft toward Worg/.test(r.walk.log) && !/unconscious/.test(r.walk.c), '30 ft apart: it walks 25 ft first');
  test(r, r => !r.far.did && r.far.dist === 30 && /unconscious/.test(r.far.c), '90 ft apart (Speed 50): it can\'t');

  // ---------- 7. areas and the monster's own side ----------
  // the Young Red Dragon's 30-foot Cone (DEX save, half); foes at 300 HP
  await ev(() => { TT.cone = async (heroes, worg, f) => { const [d, w] = TT.two('Young Red Dragon', 'Worg', 10); await TT.onGrid(d, Object.assign({ ['e:' + w.id]: worg }, heroes(TT))); if (f) f(w); const m = TT.mark(); TT.rig(0.5); const pre = Monsters.autoBefore(d, P.members, TT.bram); TT.rig(null); const log = TT.log(m); const out = { pre, log, worg: 300 - w.hp, self: 300 - d.hp, who: ['Bram', 'Cora', 'Dain'].filter(x => new RegExp(x + ': Dexterity Save').test(log)).join() }; BattleMap.toggle(); return out; }; });
  r = await ev(() => TT.cone(T => ({ [T.bram]: [13, 8], [T.cora]: [14, 8], [T.dain]: [13, 9] }), [12, 8]));
  test(r, r => /Fire Breath/.test(r.log) && r.who === 'Bram,Cora,Dain' && /Worg DEX save/.test(r.log) && r.worg > 0 && r.self === 0, 'grid map: the Worg between the dragon and three heroes is in its Fire Breath, the dragon isn\'t');
  r = await ev(() => TT.cone(T => ({ [T.bram]: [13, 8], [T.cora]: [14, 8], [T.dain]: [13, 9] }), [3, 14]));
  test(r, r => /Fire Breath/.test(r.log) && r.who === 'Bram,Cora,Dain' && r.worg === 0 && !/Worg/.test(r.log), 'one outside it is not');
  r = await ev(async () => { const [d, ...ws] = TT.fight(['Young Red Dragon'].concat(Array(8).fill('Wolf')), 10, 'foe'); await TT.onGrid(d, Object.assign({ [TT.bram]: [14, 8] }, ...[[13, 7], [13, 8], [13, 9], [14, 7], [14, 9], [15, 7], [15, 8], [15, 9]].map((xy, i) => ({ ['e:' + ws[i].id]: xy })))); const m = TT.mark(); Monsters.autoBefore(d, [memberById(TT.bram)], TT.bram); const log = TT.log(m); BattleMap.toggle(); return { log, hurt: ws.reduce((n, w) => n + 300 - w.hp, 0) }; });
  test(r, r => !/Fire Breath/.test(r.log) && r.hurt === 0, 'it doesn\'t breathe over several allies to catch one hero');
  r = await ev(() => { const [d, w] = TT.two('Young Red Dragon', 'Worg', 10); const m = TT.mark(); Monsters.autoBefore(d, P.members, TT.bram); return { log: TT.log(m), worg: 300 - w.hp }; });
  test(r, r => /Fire Breath/.test(r.log) && r.worg === 0, 'no grid map: nobody can be placed next to an ally, so (as for a hero\'s area spells) only the other side is hit');
  // conditions: Paralyzing Breath on an ally: Incapacitated, then Paralyzed on a second failed save, a save each turn
  r = await ev(async () => { const [d, w] = TT.two('Adult Silver Dragon', 'Worg', 10); await TT.onGrid(d, { ['e:' + w.id]: [12, 8] }); TT.rig(0.001); Monsters.use(d.id, 'Paralyzing Breath', [w.id]); const a = TT.foeConds(w), holds = (w.spellHolds || []).length; TT.turnTo(w.id); nextTurn(); clearTimeout(autoTimer); const b = TT.foeConds(w); TT.rig(0.99); TT.turnTo(w.id); nextTurn(); clearTimeout(autoTimer); TT.rig(null); const c = TT.foeConds(w); BattleMap.toggle(); return { a, holds, b, c }; });
  test(r, r => r.a === 'incapacitated' && r.holds === 1 && r.b === 'paralyzed' && r.c === '', 'an ally caught in Paralyzing Breath: Incapacitated, then Paralyzed, until it saves');
  // a spell's condition ends with the caster's Concentration
  r = await ev(async () => { const [l, w] = TT.two('Adult Black Dragon', 'Worg', 10); await TT.onGrid(l, { ['e:' + w.id]: [12, 8], [TT.bram]: [13, 8] }); TT.rig(0.001); const did = Monsters.use(l.id, 'Fear', [TT.bram, w.id]); TT.rig(null); const a = TT.foeConds(w), conc = !!l.conc; TT.rig(0.001); l.conditions = { stunned: { source: 'x' } }; Monsters.concCheck(); TT.rig(null); const b = TT.foeConds(w); BattleMap.toggle(); return { did, a, conc, b }; });
  test(r, r => r.did && /frightened/.test(r.a) && r.conc && !/frightened/.test(r.b), 'Fear on an ally ends with the dragon\'s Concentration');
  // by hand: the picker
  r = await ev(async () => { const [d, w, u] = TT.fight(['Young Red Dragon', 'Worg', 'Worg'], 10, 'foe'); await TT.onGrid(d, { [TT.bram]: [13, 8], ['e:' + w.id]: [12, 8], ['e:' + u.id]: [8, 12] }); const i = Monsters.abilities(d).findIndex(a => a.name === 'Fire Breath'); Monsters.click(d.id, i, TT.bram); const ids = Monsters.picking.ids.map(String); Battle.render(); await settled(); const html = [...document.querySelectorAll('.bt-abil-pick button')].map(x => x.textContent); Monsters.togglePick(w.id); const off = Monsters.picking.ids.includes(w.id); Monsters.togglePick(w.id); TT.rig(0.5); Monsters.firePick(); TT.rig(null); const out = { start: [ids.includes(TT.bram + ''), ids.includes(w.id + ''), ids.includes(u.id + '')], html, off, hurt: [300 - w.hp, 300 - u.hp] }; BattleMap.toggle(); return out; });
  test(r, r => r.start.join() === 'true,true,false' && r.html.filter(x => /👹/.test(x)).length === 2 && !r.off && r.hurt[0] > 0 && r.hurt[1] === 0, 'by hand: the allies in reach are listed, those in the area are ticked, and a tick can be taken off');
  // Emanations: a damage aura and a Death Burst
  r = await ev(async () => { const [b, w, u] = TT.fight(['Balor', 'Worg', 'Worg'], 10, 'foe'); await TT.onGrid(b, { ['e:' + w.id]: [11, 8], ['e:' + u.id]: [26, 15] }); Monsters.tick(b.id, 'end'); const aura = [300 - w.hp, 300 - u.hp]; w.hp = u.hp = 300; damageEnemy(b, 999); await TT.wait(60); const out = { aura, burst: [300 - w.hp, 300 - u.hp] }; BattleMap.toggle(); return out; });
  test(r, r => r.aura[0] > 0 && r.aura[1] === 0 && r.burst[0] > 0, 'a Balor\'s Fire Aura and Death Throes burn the Worg next to it');

  // ---------- 8. saves and the campaign ----------
  r = await ev(() => { TT.quiet(); TT.poison(TT.cora, 'oil of taggit'); const d = memberById(TT.cora).data, c = d.conditions; const go = conds => SoloBridge.campaignToSheet(d, { hp: 10, uses: {}, slots: {}, conditions: conds }).conditions; const both = go({ unconscious: { source: 'x' }, poisoned: { source: 'x' } }), gone = go({ blinded: { source: 'x' } }); return { was: c.unconscious.mins, both: both.unconscious.mins, gone: Object.keys(gone).join() }; });
  test(r, r => r.was === 1440 && r.both === 1440 && r.gone === 'blinded', 'a linked campaign keeps how long the sleep lasts, and still ends or adds conditions');
  r = await ev(() => { TT.quiet(); memberById(TT.cora).data.conditions = { unconscious: { source: 'Oil of Taggit' }, poisoned: { source: 'x' } }; delete memberById(TT.dain).data.conditions; delete memberById(TT.dain).data.fx; Spells.passTime(60, 'test'); switchMember(TT.cora, true); const kept = TT.conds(TT.cora); takeLongRest(); return { kept, rest: TT.conds(TT.cora) }; });
  test(r, r => /unconscious/.test(r.kept) && !/unconscious/.test(r.rest), 'an old save, without times or with no conditions at all: nothing breaks, and a Long Rest wakes as it did');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();