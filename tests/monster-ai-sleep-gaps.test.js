// The monster AI's choices and how sleep ends (js/monsters.js, js/areas.js, js/party.js, solo/dm.js, js/poisons.js, js/spellcast.js):
//   1. (tests/shield-wake-oldsave.test.js itself: its dice are held)
//   2. an area ability counts and hits only the heroes one area can catch, on the grid map and off it
//   3. an At Will spell that only puts a condition on is weighed against the attacks
//   4. the sheet's own tactics make the whole Multiattack (one attack when slowed or confused)
//   5. foes leave a hero their side put to sleep alone while there is another
//   6. Unconscious from Sleep adds Prone, which stays after waking
//   7. sleep from a poison ends by damage, by the Wake action where the text allows it, and when its time is up
//   8. without the grid map Wake asks if the ally is within 5 feet; an Auto companion pays the movement
// Run: node tests/monster-ai-sleep-gaps.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [], asked = []; let answer = true;
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { asked.push(d.message()); if (answer) d.accept(); else d.dismiss(); });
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

  // ---------- 2. who an area catches ----------
  const lich = `TT.lich = () => { const [l] = TT.fight(['Lich'], 60, 'foe'); l.uses = { 'Chain Lightning': 1, 'Finger of Death': 1 }; l.attacks = l.attacks.filter(a => a.name === 'Paralyzing Touch'); return l; };
    TT.caught = log => ['Bram', 'Cora', 'Dain'].filter(x => new RegExp(x + ': (Dexterity|Constitution|Wisdom) Save').test(log)).join()`;
  await ev(lich);
  const cast = places => ev(async pl => { const l = TT.lich(); await TT.grid({ ['e:' + l.id]: [2, 2], [TT.bram]: pl[0], [TT.cora]: pl[1], [TT.dain]: pl[2] }); const m = TT.mark(); const pre = Monsters.autoBefore(l, P.members, TT.dain); const log = TT.log(m); BattleMap.toggle(); return { pre, log, who: TT.caught(log) }; }, places);
  let r = await cast([[14, 2], [14, 4], [16, 3]]);
  test(r, r => r.pre && r.pre.action && /Fireball/.test(r.log) && r.who === 'Bram,Cora,Dain', 'grid map: three heroes close together are all in the Lich\'s Fireball');
  r = await cast([[14, 2], [14, 4], [2, 16]]);
  test(r, r => r.pre && r.pre.action && r.who === 'Bram,Cora', 'grid map: it goes where it catches two, and the third, 50 ft off, is not hit');
  r = await ev(async () => { const [d] = TT.fight(['Young Red Dragon'], 10, 'foe'); await TT.grid({ ['e:' + d.id]: [8, 8], [TT.bram]: [12, 8], [TT.cora]: [5, 8], [TT.dain]: [13, 9] }); const m = TT.mark(); Monsters.autoBefore(d, P.members, TT.cora); const log = TT.log(m); BattleMap.toggle(); return { log, who: TT.caught(log) }; });
  test(r, r => /Fire Breath/.test(r.log) && r.who === 'Bram,Dain', 'grid map: a Cone points one way: not at the hero behind the dragon');
  r = await ev(async () => { const [d] = TT.fight(['Young Blue Dragon'], 10, 'foe'); await TT.grid({ ['e:' + d.id]: [8, 8], [TT.bram]: [13, 8], [TT.cora]: [16, 8], [TT.dain]: [13, 13] }); const m = TT.mark(); Monsters.autoBefore(d, P.members, TT.bram); const log = TT.log(m); BattleMap.toggle(); return { log, who: TT.caught(log) }; });
  test(r, r => /Lightning Breath/.test(r.log) && r.who === 'Bram,Cora', 'grid map: a "5-footwide Line" is read as a Line (two in a row, not the third)');
  r = await ev(() => { const out = {}; const go = (name, dist) => { const [d] = TT.fight([name], dist, 'foe'); const m = TT.mark(); Monsters.autoBefore(d, P.members, TT.cora); const log = TT.log(m); return TT.caught(log); };
    out.small = go('Red Dragon Wyrmling', 5); out.big = go('Adult Red Dragon', 10); const l = TT.lich(); const m = TT.mark(); Monsters.autoBefore(l, P.members, TT.cora); out.fb = TT.caught(TT.log(m)); return out; });
  test(r, r => r.small === 'Cora' && r.big === 'Bram,Cora,Dain' && r.fb === 'Bram,Cora,Dain', 'no grid map: a 15-foot Cone takes one hero (the one it picked), a 60-foot Cone and a Fireball all three');
  r = await ev(async () => { const go = async (near) => { const [l] = TT.fight(['Lich'], 5, 'foe'); l.uses = { 'Chain Lightning': 1, 'Finger of Death': 1 }; const i = l.attacks.findIndex(a => a.name === 'Paralyzing Touch'); l.attacks = [Object.assign({}, l.attacks[i], { damage: [{ dice: '10d6', type: 'cold' }] })];
      await TT.grid({ ['e:' + l.id]: [10, 10], [TT.bram]: [11, 10], [TT.cora]: near ? [12, 11] : [1, 1], [TT.dain]: near ? [12, 9] : [25, 1] }); const m = TT.mark(); const pre = Monsters.autoBefore(l, P.members, TT.bram); BattleMap.toggle(); return { pre, who: TT.caught(TT.log(m)) }; };
    return { many: await go(true), one: await go(false) }; });
  test(r, r => r.many.pre && r.many.who === 'Bram,Cora,Dain' && r.one.pre === null, 'the count decides: Fireball at three together, its attack when the area would catch only one');

  // ---------- 3. spells that only control ----------
  // 80 ft: past its Paralyzing Breath, which takes the place of one attack up close, and out of its claws' reach this turn
  await ev(() => { TT.silver = (dist, who = 'foe') => { const [d] = TT.fight(['Adult Silver Dragon'], dist, who); d.uses = {}; Monsters.abilities(d).forEach(a => { if (a.recharge) d.uses[a.name] = 'spent'; else if (a.perDay) d.uses[a.name] = a.perDay; }); return d; };
    TT.choose = (d, pref, list = P.members) => { const m = TT.mark(); const pre = Monsters.autoBefore(d, list, pref); return { pre, log: TT.log(m), on: ['Bram', 'Cora', 'Dain'].filter(x => new RegExp(x + ': Wisdom Save').test(TT.log(m))).join() }; }; });
  r = await ev(() => TT.choose(TT.silver(80), TT.bram));
  test(r, r => r.pre && r.pre.action && /Hold Monster/.test(r.log) && r.on === 'Bram', 'an Adult Silver Dragon casts Hold Monster (At Will) at a hero likely to fail');
  r = await ev(() => { const d = TT.silver(80); TT.condsOf(TT.bram).stunned = { source: 'test' }; TT.condsOf(TT.cora).stunned = { source: 'test' }; const one = TT.choose(d, TT.bram); const d2 = TT.silver(80); P.members.forEach(m => { TT.condsOf(m.id).stunned = { source: 'test' }; }); return { one, all: TT.choose(d2, TT.bram) }; });
  test(r, r => r.one.on === 'Dain' && r.all.pre === null, 'not at a hero who can\'t act anyway: another hero, or its attacks when all are');
  r = await ev(() => { const d = TT.silver(80); const was = SpellFX.immune; SpellFX.immune = c => (c === 'paralyzed' && P.activeId === TT.bram) || was(c); const a = TT.choose(d, TT.bram); const d2 = TT.silver(80); SpellFX.immune = c => c === 'paralyzed' || was(c); const b = TT.choose(d2, TT.bram); SpellFX.immune = was; return { a, b, who: P.activeId }; });
  test(r, r => r.a.on && r.a.on !== 'Bram' && r.b.pre === null, 'not at a hero immune to the condition');
  r = await ev(() => { const d = TT.silver(80); d.conc = { spell: 'Hold Monster' }; return TT.choose(d, TT.bram); });
  test(r, r => r.pre === null, 'not while it concentrates on another spell');
  r = await ev(() => { const go = ac => { const [d] = TT.fight(['Adult Black Dragon'], 5, 'foe'); d.uses = { 'Acid Breath': 'spent', 'Vitriolic Sphere': 1 }; P.members.forEach(m => TT.set(m.id, () => { $('charAC').value = ac; })); return TT.choose(d, TT.bram); }; return { low: go(16), high: go(26) }; });
  test(r, r => r.low.pre === null && r.high.pre && r.high.pre.action && /Fear/.test(r.high.log) && r.high.on === 'Bram,Cora,Dain', 'Fear (an Adult Black Dragon next to three heroes): its claws against AC 16, Fear against AC 26');

  // ---------- 4. Multiattack with the sheet's own tactics ----------
  r = await ev(() => { const go = (name, f) => { const [e] = TT.fight([name], 5, 'foe'); if (f) f(e); const x = TT.play(e, 'engine'); return { n: x.at.reduce((a, b) => a + b, 0), log: x.log }; };
    return { brown: go('Brown Bear'), glad: go('Gladiator', e => { e.uses = {}; }), vet: go('Warrior Veteran'), hydra: go('Hydra'), tar: go('Tarrasque', e => { e.uses = { 'Thunderous Bellow': 'spent' }; }), wolf: go('Wolf') }; });
  test(r, r => r.brown.n === 2 && /Bite/.test(r.brown.log) && /Claw/.test(r.brown.log), 'a Brown Bear makes its Bite and its Claw');
  test(r, r => /Shield Bash/.test(r.glad.log) ? r.glad.n === 2 : r.glad.n === 3, 'a Gladiator makes three attacks, or two and a Shield Bash');
  test(r, r => r.vet.n === 2 && r.hydra.n === 5 && r.tar.n === 4 && (r.tar.log.match(/Tarrasque: Bite →/g) || []).length === 1, 'other wordings: "two Greatsword or Heavy Crossbow attacks", the Hydra\'s heads, the Tarrasque\'s one Bite and three others');
  test(r, r => r.wolf.n === 1 && !/🚫/.test(r.wolf.log + r.brown.log), 'a Wolf has no Multiattack: one attack; nothing is refused');
  r = await ev(() => { const go = (t, f) => { for (let k = 0; k < 30; k++) { const [e] = TT.fight(['Brown Bear'], 5, 'foe'); f(e); const x = TT.play(e, t); const n = x.at.reduce((a, b) => a + b, 0); if (n) return { n, log: x.log }; } return {}; }, out = {};
    for (const t of ['engine', 'toolbox']) { out[t + 'Slow'] = go(t, e => { e.spellHolds = [{ spell: 'Slow', slowed: true, conds: [], by: TT.cora }]; });
      out[t + 'Conf'] = go(t, e => { e.spellHolds = [{ spell: 'Confusion', confused: true, conds: [], by: TT.cora }]; e.confusion = { key: `${S.combat.round}:${S.combat.turn}`, roll: 7, target: TT.bram, done: false }; }); } return out; });
  test(r, r => r.engineSlow.n === 1 && r.toolboxSlow.n === 1, 'a slowed monster still makes one attack only');
  test(r, r => r.engineConf.n === 1 && r.toolboxConf.n === 1 && !/🚫/.test(r.engineConf.log + r.toolboxConf.log), 'so does a confused one, with no refused attacks in the log');

  // ---------- 5. sleepers are left alone ----------
  r = await ev(() => { const out = { hit: [0, 0, 0], tool: [0, 0, 0] }; for (let k = 0; k < 8; k++) for (const t of ['engine', 'toolbox']) { const [e, c] = TT.fight(['Brown Bear', 'Couatl'], 5, 'foe'); TT.sleep(c, [TT.bram, TT.cora], k % 2); const x = TT.play(e, t, [0.01, 0.4, 0.7, 0.99][k % 4]); x.at.forEach((n, i) => { out[t === 'engine' ? 'hit' : 'tool'][i] += n; }); out.conds = [TT.conds(TT.bram), TT.conds(TT.cora)]; } return out; });
  test(r, r => r.hit[0] + r.hit[1] === 0 && r.hit[2] === 16 && r.tool[0] + r.tool[1] === 0 && r.tool[2] > 0 && r.conds.join() === 'prone,unconscious,prone,unconscious', 'with two heroes put to sleep by a Couatl the bear only attacks the third (both tactics)');
  r = await ev(() => { const [e, c] = TT.fight(['Brown Bear', 'Couatl'], 5, 'foe'); TT.sleep(c, [TT.bram, TT.cora, TT.dain], true); const x = TT.play(e, 'engine'); return { at: x.at, log: x.log }; });
  test(r, r => r.at.reduce((a, b) => a + b, 0) === 2 && /Advantage: target unconscious/.test(r.log) && /woken by damage/.test(r.log), 'with everyone asleep it attacks, with Advantage, and the hit wakes');
  r = await ev(() => { const [e] = TT.fight(['Brown Bear'], 5, 'foe'); TT.set(TT.bram, () => setCondition('unconscious', true)); let n = 0; for (let k = 0; k < 4; k++) { TT.fresh(e); n += TT.play(e, 'engine', 0.01).at[0]; } return { n }; });
  test(r, r => r.n === 8, 'a hero Unconscious for another reason is a target as before');
  r = await ev(async () => { const go = async places => { const [d, c] = TT.fight(['Young Red Dragon', 'Couatl'], 10, 'foe'); await TT.grid(Object.assign({ ['e:' + d.id]: [8, 8], ['e:' + c.id]: [8, 12] }, places(TT))); TT.sleep(c, [TT.cora], true); const m = TT.mark(); const pre = Monsters.autoBefore(d, Monsters.spare ? Monsters.spare(P.members) : P.members, TT.bram); const log = TT.log(m); const out = { pre, who: TT.caught(log), c: TT.conds(TT.cora) }; BattleMap.toggle(); return out; };
    return { apart: await go(T => ({ [T.bram]: [12, 8], [T.dain]: [13, 9], [T.cora]: [12, 12] })), behind: await go(T => ({ [T.bram]: [11, 8], [T.dain]: [2, 2], [T.cora]: [11, 9] })) }; });
  test(r, r => r.apart.who === 'Bram,Dain' && /unconscious/.test(r.apart.c), 'grid map: a breath weapon is aimed so that it misses the sleeper');
  test(r, r => !/Cora/.test(r.behind.who) && /unconscious/.test(r.behind.c), 'grid map: never over a sleeper next to its target');
  r = await ev(() => { const [d, c] = TT.fight(['Adult Red Dragon', 'Couatl'], 5, TT.cora); d.attacks.forEach(a => { a.reach = 15; }); TT.sleep(c, [TT.cora], true); const hp = TT.hp(TT.cora); for (let k = 0; k < 6; k++) { d.leg = { used: 0, once: {} }; TT.turnTo(TT.bram); Monsters.autoLegendary(d.id, TT.cora); } return { hp: TT.hp(TT.cora) === hp, c: TT.conds(TT.cora), used: d.leg.used }; });
  test(r, r => r.hp && r.used === 1 && /unconscious/.test(r.c), 'Legendary Actions after the sleeper\'s turn go at someone else');

  r = await ev(() => { const [i] = TT.fight(['Incubus'], 5, 'foe'); i.uses = { 'Hypnotic Pattern': 1 }; P.members.forEach(m => TT.set(m.id, () => { $('charHP').value = 18; hpChanged(true); })); const x = TT.play(i, 'engine', 0.001); const asleep = ['bram', 'cora', 'dain'].filter(k => /unconscious/.test(TT.conds(TT[k]))); return { asleep, at: x.at, log: x.log }; });
  test(r, r => /Nightmare/.test(r.log) && r.asleep.length === 1 && r.at[['bram', 'cora', 'dain'].indexOf(r.asleep[0])] === 0 && r.at.reduce((a, b) => a + b, 0) > 0, 'an Incubus attacks someone other than the hero its Nightmare put to sleep this turn');

  // ---------- 6. Prone ----------
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 30, TT.bram); TT.sleep(c, [TT.cora]); const first = TT.conds(TT.cora); TT.sleep(c, [TT.dain], true); const deep = TT.conds(TT.dain); TT.set(TT.dain, () => damagePlayer(1, 'a test')); return { first, deep, after: TT.conds(TT.dain) }; });
  test(r, r => r.first === 'incapacitated' && r.deep === 'prone,unconscious' && r.after === 'prone', 'a hero: Incapacitated only, then Unconscious and Prone; awake again, still Prone');
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 30, TT.bram); TT.sleep(c, [TT.dain], true); endCombat(); return TT.conds(TT.dain); });
  test(r, r => r === 'prone', 'the spell running out leaves Prone too');
  r = await ev(() => { const [w, u] = TT.fight(['Worg', 'Worg'], 30, TT.cora); w.conditions = { incapacitated: { source: TT.cora } }; w.spellSave = { cond: 'incapacitated', mode: 'sleep', save: 'wis', dc: 30, by: TT.cora, spell: 'Sleep' }; Spells.endTurnSave(w); const deep = TT.foeConds(w); damageEnemy(w, 1); const after = TT.foeConds(w); const t = TT.play(w, 'engine'); return { deep, after, stood: /stands up/.test(t.log), end: TT.foeConds(w) }; });
  test(r, r => r.deep === 'prone,unconscious' && r.after === 'prone', 'a foe asleep from a hero\'s Sleep: the same');

  // ---------- 7. sleep from poison ----------
  // a hero: the stat blocks
  const bite = v => ev(v => { const [h] = TT.fight(['Homunculus'], 5, 'foe'); switchMember(TT.bram, true); const m = TT.mark(); TT.rig(v); Monsters.onHit(h, h.attacks[0], {}); TT.rig(null); const c = TT.conds(TT.bram), log = TT.log(m); switchMember(TT.cora, true); const btn = !!TT.wakeBtn(TT.bram); switchMember(TT.bram, true); damagePlayer(1, 'a test'); return { c, log, btn, after: TT.conds(TT.bram) }; }, v);
  r = await bite(0.3);
  test(r, r => r.c === 'poisoned' && r.after === 'poisoned' && !/by hand/.test(r.log), 'Homunculus Bite, failed by less than 5: Poisoned only');
  r = await bite(0.001);
  test(r, r => r.c === 'poisoned,prone,unconscious' && !r.btn && r.after === 'poisoned,prone' && !/by hand/.test(r.log), 'failed by 5 or more: asleep; no Wake button (only damage wakes them), and damage leaves Poisoned and Prone');
  r = await ev(() => { const [h] = TT.fight(['Homunculus'], 5, 'foe'); switchMember(TT.bram, true); TT.rig(0.001); Monsters.onHit(h, h.attacks[0], {}); TT.rig(null); for (let k = 0; k < 12; k++) Monsters.tick(TT.bram, 'end'); return TT.conds(TT.bram); });
  test(r, r => r === 'prone', 'its minute ends both by itself');
  await ev(() => { TT.sting = (dist = 5) => { const [d] = TT.fight(['Pseudodragon'], dist, 'foe'); TT.rig(0.001); Monsters.use(d.id, 'Sting', [TT.cora]); TT.rig(null); TT.turnTo(TT.bram); Object.assign(Battle.turn(), { action: false, move: 0 }); return d; }; });
  asked.length = 0;
  r = await ev(() => { TT.sting(); const c = TT.conds(TT.cora), btn = !!TT.wakeBtn(TT.cora); Battle.monsterAct('wake:' + TT.cora); return { c, btn, after: TT.conds(TT.cora), act: Battle.turn().action }; });
  test(r, r => r.c === 'poisoned,prone,unconscious' && r.btn && r.after === 'poisoned,prone' && r.act, 'Pseudodragon Sting by 5 or more: the Wake action ends the sleep, not the poison');
  r = await ev(() => { TT.sting(); endCombat(); switchMember(TT.cora, true); const fight = TT.conds(TT.cora); Spells.passTime(30, 'test'); const half = TT.conds(TT.cora); Spells.passTime(30, 'test'); return { fight, half, hour: TT.conds(TT.cora) }; });
  test(r, r => /unconscious/.test(r.fight) && /unconscious/.test(r.half) && r.hour === 'prone', 'it lasts past the fight and ends after its hour');
  r = await ev(() => { TT.sting(); switchMember(TT.cora, true); setCondition('poisoned', false); return TT.conds(TT.cora); });
  test(r, r => r === 'prone', 'curing the Poisoned condition wakes them');
  r = await ev(() => { const was = SpellFX.immune; SpellFX.immune = c => c === 'poisoned' || was(c); TT.sting(); SpellFX.immune = was; return TT.conds(TT.cora); });
  test(r, r => r === '', 'a hero immune to Poisoned does not fall asleep');
  r = await ev(() => { const [i] = TT.fight(['Incubus'], 30, 'foe'); TT.set(TT.cora, () => { $('charHP').value = 15; hpChanged(true); }); TT.rig(0.001); Monsters.use(i.id, 'Nightmare', [TT.cora]); TT.rig(null); const c = TT.conds(TT.cora); TT.set(TT.cora, () => damagePlayer(1, 'a test')); return { c, after: TT.conds(TT.cora) }; });
  test(r, r => r.c === 'prone,unconscious' && r.after === 'prone', 'an Incubus\'s Nightmare ends on damage too');
  // a hero: a bottled poison
  r = await ev(() => { const go = key => { TT.fight(['Wolf'], 30, TT.bram); switchMember(TT.cora, true); TT.rig(0.001); Poisons.subjectMe(key); TT.rig(null); const c = TT.conds(TT.cora); switchMember(TT.bram, true); const btn = !!TT.wakeBtn(TT.cora); return { c, btn }; };
    const out = { ether: go('essence of ether') }; Battle.monsterAct('wake:' + TT.cora); out.woken = TT.conds(TT.cora); out.oil = go('oil of taggit'); switchMember(TT.cora, true); Spells.passTime(60, 'test'); out.still = TT.conds(TT.cora); damagePlayer(1, 'a test'); out.hurt = TT.conds(TT.cora);
    go("lolth's sting"); switchMember(TT.cora, true); Spells.passTime(60, 'test'); out.time = TT.conds(TT.cora); return out; });
  test(r, r => r.ether.c === 'poisoned,prone,unconscious' && r.ether.btn && r.woken === 'poisoned,prone', 'Essence of Ether on a hero: Wake ends the sleep');
  test(r, r => !r.oil.btn && /unconscious/.test(r.still) && r.hurt === 'poisoned,prone' && r.time === 'prone', 'Oil of Taggit: damage only; Lolth\'s Sting: gone after its hour');
  // a foe
  await ev(() => { TT.coat = () => { const es = TT.fight(['Worg', 'Worg', 'Crocodile'], 5, TT.bram); S.weapons = [{ id: 71, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; S.inventory = [{ id: 5, name: "Lolth's Sting", qty: 3 }]; Poisons.coat("lolth's sting", 71); Battle.turn().bonus = false;
      let v = [0.95]; Math.random = () => (v.length ? v.shift() : 0.001); FX.attackWith(S.weapons[0], { target: es[0] }); TT.rig(null); return es; }; });
  r = await ev(() => { const [w] = TT.coat(); const c = TT.foeConds(w), hurt = w.hp < 300; const line = damageEnemy(w, 1); return { c, hurt, line, after: TT.foeConds(w) }; });
  test(r, r => r.hurt && r.c === 'poisoned,prone,unconscious' && r.after === 'poisoned,prone' && /wakes up/.test(r.line), 'a foe: the hit that brings Lolth\'s Sting doesn\'t wake it, the next damage does');
  r = await ev(() => { const [w] = TT.coat(); w.conditions.unconscious.fresh = 1; damageEnemy(w, 0); const still = TT.foeConds(w); damageEnemy(w, 1); return { still, after: TT.foeConds(w) }; });
  test(r, r => /unconscious/.test(r.still) && r.after === 'poisoned,prone', 'also when that hit itself did no damage (an Immunity)');
  r = await ev(() => { const [w, u, z] = TT.coat(); const m = TT.mark(); const no = Monsters.shakeAwake(z); TT.rig(0.001); TT.turnTo(u.id); TT.rig(null); const did = Monsters.shakeAwake(u); return { no, did, c: TT.foeConds(w), log: TT.log(m), atk: Monsters.attackWhy(u, null) }; });
  test(r, r => !r.no && r.did && r.c === 'poisoned,prone' && /shake Worg awake/.test(r.log) && r.atk, 'its ally shakes it awake with an action (a Worg, not a Crocodile with Intelligence 2)');
  r = await ev(() => { const es = TT.fight(['Worg', 'Worg'], 5, TT.bram); S.inventory = [{ id: 5, name: 'Oil of Taggit', qty: 1 }]; TT.rig(0.001); Poisons.use('oil of taggit', es[0].id); TT.turnTo(es[1].id); TT.rig(null); const did = Monsters.shakeAwake(es[1]); const c = TT.foeConds(es[0]); Spells.passTime(1440, 'test'); return { did, c, day: TT.foeConds(es[0]) }; });
  test(r, r => r.c === 'poisoned,prone,unconscious' && !r.did && r.day === 'prone', 'Oil of Taggit on a foe: can\'t be shaken awake, ends after 24 hours');

  // ---------- 8. Wake without the grid map ----------
  answer = false; asked.length = 0;
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 30, TT.bram); TT.sleep(c, [TT.cora]); const before = TT.wakeBtn(TT.cora).why; Battle.monsterAct('wake:' + TT.cora); const no = { c: TT.conds(TT.cora), act: !!Battle.turn().action, why: TT.wakeBtn(TT.cora).why }; Battle.monsterAct('wake:' + TT.cora); return { before, no }; });
  test(r, r => !r.before && asked.length === 1 && /within 5 feet of Cora/.test(asked[0]) && r.no.c === 'incapacitated' && !r.no.act, 'a Player character is asked; "no" spends nothing');
  test(r, r => /more than 5 ft away/.test(r.no.why) && asked.length === 1, 'the button then shows why it is off, and doesn\'t ask again');
  answer = true;
  r = await ev(async () => { Battle.render(); await settled(); const shown = document.body.innerHTML.includes('Cora is more than 5 ft away'); Battle.turn().move += 10; const why = TT.wakeBtn(TT.cora).why; Battle.monsterAct('wake:' + TT.cora); return { shown, why, c: TT.conds(TT.cora), act: Battle.turn().action }; });
  test(r, r => r.shown && !r.why && asked.length === 2 && r.c === '' && r.act, 'after moving it can be used again: "yes" wakes Cora for the action');
  asked.length = 0;
  r = await ev(() => { const go = f => { const [c] = TT.fight(['Couatl'], 5, TT.bram); TT.sleep(c, [TT.cora]); f(); memberById(TT.bram).control = 'auto'; const m = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); memberById(TT.bram).control = 'player'; return { log: TT.log(m), c: TT.conds(TT.cora), move: Battle.turn().move }; }; return { can: go(() => {}), cant: go(() => { Battle.turn().move = 10; }) }; });
  test(r, r => r.can.c === '' && r.can.move === 25 && /moves 25 ft to reach Cora/.test(r.can.log) && !/shake Cora/.test(r.cant.log) && asked.length === 0, 'an Auto companion counts the sleeper as 30 ft away: it needs and spends the movement, and nobody is asked');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
