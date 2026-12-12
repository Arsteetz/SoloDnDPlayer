// Monsters that attach, besides the Cloaker: the Stirge (SRD 5.2.1), the Darkmantle (SRD), a Giant Tick (Bigby Presents: Glory of the
// Giants), the Wretched Sorrowsworn (Mordenkainen Presents: Monsters of the Multiverse) and Chishinix' Head (Phandelver and Below: The
// Shattered Obelisk; the Encephalon Gemmule reads the same). They were "by hand" notes. Now they give the hero the Attached state, as the
// Cloaker does, with what each stat block says: the damage at the start of each of the monster's (or the hero's) turns, what it may
// attack while attached, the Darkmantle's Advantage and its Blinded with Advantage, and how it is pulled off (an action, with or without
// a check; the Darkmantle's only by the hero it is on). Also: the hero's half of a Cloaker's split damage keeps the damage's type.
// Run: node tests/attachers.test.js [folder of another copy of the app]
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
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [], choices: {} });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.setup = (...names) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      S.conditions = {}; S.effects = []; $('charHP').value = 400; saveNow();
      if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      names.forEach(n => { $('newEnemyName').value = n; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.fearless = true; e.dist = 5; e.hp = e.maxHp = 200; });
      startCombat(); clearTimeout(autoTimer); TT.turnOf(S.enemies[0].id); return S.enemies.slice();
    };
    TT.cond = k => isOn(S.conditions[k]);
    TT.att = () => S.conditions.attached || {};
    TT.idx = (e, n) => e.attacks.findIndex(a => a.name === n);
    TT.hit = async (e, n, v) => { switchMember(TT.bram); await settled(); TT.dice(v); $('charAC').value = 1;
      const hp = +$('charHP').value, m0 = TT.mark(); enemyAttack(e.id, TT.idx(e, n), TT.bram); await settled(); TT.dice(null);
      const out = { log: TT.log(m0), lost: hp - +$('charHP').value }; $('charAC').value = 16; return out; };
    // the start of a creature's turn, as the turn order brings it (nextTurn: Monsters.tick)
    TT.startOf = async (id, v) => { const hp = +$('charHP').value, m0 = TT.mark(); TT.dice(v); TT.turnOf(id === TT.bram ? S.enemies[0].id : TT.bram); TT.turnOf(id); await settled(); TT.dice(null); switchMember(TT.bram); await settled(); return { log: TT.log(m0), lost: hp - +$('charHP').value }; };
    TT.btn = () => Monsters.pcActions().find(x => /^detach/.test(x.id));
  });

  // 1. Stirge: the hit attaches, nothing by hand; Proboscis can't be used while attached; 2d4 Necrotic at the start of each of the
  //    stirge's turns (not of Bram's); no check to pull it off; a second stirge attaches too
  let r = await ev(async () => {
    const [s, s2] = TT.setup('Stirge', 'Stirge'); s2.name = 'Stirge 2'; const out = await TT.hit(s, 'Proboscis', 0.5); const a = TT.att();
    return { log: out.log, lost: out.lost, on: TT.cond('attached'), src: String(a.source) === String(s.id), why: Monsters.holdWhy(s, s.attacks[TT.idx(s, 'Proboscis')], TT.bram), btn: TT.btn(), chip: $('playerConditions').textContent, sid: s.id, s2: s2.id };
  });
  ok(r.on && r.src && r.lost === 7, 'Stirge: the hit (1d6 + 3 = 7, not + 2d4) attaches it', r.lost);
  ok(!/by hand/.test(r.log) && /2d4 Necrotic at the start of each of Stirge's turns/.test(r.log) && /no check/.test(r.log), 'its log tells the drain and the detach, nothing by hand', r.log);
  ok(/can't use it while it is attached to Bram/.test(r.why || ''), 'Proboscis is refused while it is attached', r.why);
  ok(r.btn && r.btn.name === 'Detach Stirge' && r.btn.sub === 'no check', 'a "Detach Stirge" button, no check', r.btn);
  r = await ev(async () => { const own = await TT.startOf(TT.bram, 0.5); const its = await TT.startOf(S.enemies[0].id, 0.5); return { own, its }; });
  ok(r.own.lost === 0, "Bram's own turn: no drain", r.own);
  ok(r.its.lost === 6 && /Stirge is attached to Bram \(Proboscis\): 2d4\[3,3\] necrotic = \*?\*?6/.test(r.its.log), "the stirge's turn: 2d4 Necrotic (6) drained", r.its);
  r = await ev(async () => { const s2 = S.enemies[1]; const out = await TT.hit(s2, 'Proboscis', 0.5); const more = (TT.att().more || []).map(x => String(x.source)); Monsters.letGo(s2.id); await settled();
    return { log: out.log, src: String(TT.att().source) === String(S.enemies[0].id), more, s2: String(s2.id), after: (TT.att().more || []).length, on: TT.cond('attached') }; });
  ok(r.src && r.more.join() === r.s2 && /Bram is Attached\*?\*? \(Stirge 2, with Stirge\)/.test(r.log) && !/can't attach/.test(r.log), 'a second stirge attaches too (tests/attach-swarm.test.js)', r);
  ok(r.on && r.src && !r.after, '✕ on its chip: Stirge 2 lets go, the first stays', r);
  r = await ev(async () => { const m0 = TT.mark(); const done = Monsters.pcAct('detach'); await settled(); return { done, on: TT.cond('attached'), log: TT.log(m0) }; });
  ok(r.done && !r.on && /Bram pulls Stirge off/.test(r.log) && !/Check/.test(r.log), 'Detach: off, no roll', r.log);

  // 2. Darkmantle: attached; Advantage on its attacks against Bram; Crush only at Bram; only Bram can pull it off (DC 13 Athletics);
  //    Blinded (with the suffocating told) only when the hit had Advantage
  r = await ev(async () => {
    const [d] = TT.setup('Darkmantle'); const out = await TT.hit(d, 'Crush', 0.5); addAlly(); await settled(); TT.cass = activeMember().id; switchMember(TT.bram); await settled();
    return { log: out.log, on: TT.cond('attached'), blind: TT.cond('blinded'), adv: Monsters.attackMods(d, d.attacks[TT.idx(d, 'Crush')], TT.bram).adv, other: Monsters.holdWhy(d, d.attacks[TT.idx(d, 'Crush')], TT.cass), same: Monsters.holdWhy(d, d.attacks[TT.idx(d, 'Crush')], TT.bram), btn: TT.btn() };
  });
  ok(r.on && !r.blind && !/covers/.test(r.log) && !/by hand/.test(r.log), 'Darkmantle without Advantage: attached, not Blinded, nothing by hand', r);
  ok(r.adv.includes('Darkmantle is attached'), 'Advantage on its attack rolls against Bram', r.adv);
  ok(/attached to Bram and can't use it on another target/.test(r.other || '') && !r.same, 'Crush: Bram only', [r.other, r.same]);
  ok(r.btn && r.btn.name === 'Detach Darkmantle' && r.btn.sub === 'DC 13' && /Strength \(Athletics\)/.test(r.btn.text), 'Detach: DC 13 Strength (Athletics)', r.btn);
  r = await ev(async () => { switchMember(TT.cass); await settled(); const n = Monsters.pcActions().filter(x => /^detach/.test(x.id)).length; switchMember(TT.bram); await settled(); return n; });
  ok(r === 0, "Cass gets no Detach button: only the hero it is on can pull it off", r);
  // Cass's turn can come between Bram's and the Darkmantle's (initiative) and show her sheet: Prone goes on Bram's
  r = await ev(async () => { const d = S.enemies[0]; setCondition('attached', false); TT.turnOf(TT.bram); TT.turnOf(d.id); await settled(); switchMember(TT.bram); await settled(); S.conditions.prone = { source: 'test' }; const out = await TT.hit(d, 'Crush', 0.5); delete S.conditions.prone;
    return { log: out.log, conds: ['attached', 'blinded'].filter(k => TT.cond(k)), link: ((S.conditions.blinded || {}).mon || {}).link }; });
  ok(r.conds.join() === 'attached,blinded' && r.link === 'attached' && /covers Bram: suffocating/.test(r.log), 'with Advantage (Bram Prone): Blinded too, ending with it; the suffocating is told', r);
  r = await ev(async () => { TT.dice(0.9); Monsters.pcAct('detach'); TT.dice(null); await settled(); return ['attached', 'blinded'].filter(k => TT.cond(k)); });
  ok(!r.length, 'a made Athletics check: no longer Attached or Blinded', r);

  // 3. Wretched Sorrowsworn: "it can't attack" while attached; 1d10 + 1 Necrotic at the start of its turns; anyone can pull it off, no check
  r = await ev(async () => {
    const [w] = TT.setup('Wretched Sorrowsworn'); const out = await TT.hit(w, 'Bite', 0.5); const its = await TT.startOf(w.id, 0.5);
    switchMember(TT.cass); await settled(); const btn = TT.btn(); switchMember(TT.bram); await settled();
    return { log: out.log, on: TT.cond('attached'), why: Monsters.holdWhy(w, w.attacks[TT.idx(w, 'Bite')], TT.bram), its, btn };
  });
  ok(r.on && !/by hand/.test(r.log), 'Wretched Sorrowsworn: attached, nothing by hand', r.log);
  ok(/can't use it while it is attached to Bram/.test(r.why || ''), 'its Bite is refused, Bram included', r.why);
  ok(r.its.lost === 7 && /1d10\[6\] \+1 necrotic = 7/.test(r.its.log), 'its turn: 1d10 + 1 Necrotic (7)', r.its);
  ok(r.btn && r.btn.name === 'Detach Wretched Sorrowsworn from Bram' && r.btn.sub === 'no check', 'Cass can pull it off Bram, no check', r.btn);

  // 4. Giant Tick: a plain Strength check, DC 13 (not Athletics)
  r = await ev(async () => {
    const [t] = TT.setup('Giant Tick'); await TT.hit(t, 'Proboscis', 0.5); const btn = TT.btn(), m0 = TT.mark(); TT.dice(0.05); Monsters.pcAct('detach'); TT.dice(null); await settled();
    return { btn, log: TT.log(m0), on: TT.cond('attached') };
  });
  ok(r.btn && r.btn.sub === 'DC 13' && !/Athletics/.test(r.btn.text) && /Strength check/.test(r.btn.text), 'Giant Tick: Detach is a plain Strength check, DC 13', r.btn);
  ok(r.on && /Strength Check/.test(r.log) && /stays attached/.test(r.log), 'a failed Strength check: still attached', r.log);

  // 5. Chishinix' Head's Leech (a save): attached on a failed save; 3d4 Piercing at the start of each of Bram's turns; no Leech again
  //    while attached; DC 15 Strength to pull it off
  r = await ev(async () => {
    const [h] = TT.setup("Chishinix' Head"); const i = Monsters.abilities(h).findIndex(x => x.name === 'Leech');
    const m0 = TT.mark(); TT.dice(0.05); Monsters.click(h.id, i, TT.bram); TT.dice(null); await settled(); const log = TT.log(m0), on = TT.cond('attached');
    const m1 = TT.mark(); Monsters.click(h.id, i, TT.bram); await settled(); const again = TT.log(m1);
    const own = await TT.startOf(TT.bram, 0.5); const its = await TT.startOf(h.id, 0.5);
    return { log, on, again, own, its, btn: TT.btn() };
  });
  ok(r.on && !/by hand/.test(r.log) && /3d4 Piercing at the start of each of Bram's turns/.test(r.log), "Chishinix' Head: a failed save attaches it; the drain is on Bram's turns", r.log);
  ok(/can't use Leech: it is attached to Bram/.test(r.again), 'no Leech again while attached', r.again);
  ok(r.own.lost === 9 && r.its.lost === 0, "3d4 Piercing (9) at the start of Bram's turn, nothing on its own", [r.own, r.its]);
  ok(r.btn && r.btn.sub === 'DC 15' && /Strength check/.test(r.btn.text), 'Detach: DC 15 Strength', r.btn);

  // 6. it all ends with the fight, and with the monster
  r = await ev(async () => {
    let [s] = TT.setup('Stirge'); await TT.hit(s, 'Proboscis', 0.5); const a = TT.cond('attached'); s.hp = 1; damageEnemy(s, 5); await settled(); const dead = TT.cond('attached');
    [s] = TT.setup('Stirge'); await TT.hit(s, 'Proboscis', 0.5); endCombat(); await settled();
    return { a, dead, over: TT.cond('attached') };
  });
  ok(r.a && !r.dead && !r.over, 'it ends when the stirge is defeated and when the fight ends', r);

  // 7. a Cloaker's split: Bram's half keeps the damage's type, so his Resistance counts (20 Slashing: 10 to it, 10 → 5 to Bram);
  //    a hit with two types splits by them; untyped damage stays as it was
  r = await ev(async () => {
    const [c] = TT.setup('Cloaker'); await TT.hit(c, 'Attach', 0.5); S.effects = [{ name: 'Test hide', mods: { resist: ['slashing'] }, source: TT.bram, rounds: null }];
    const hp = () => +$('charHP').value; let h0 = hp(), c0 = c.hp; damageEnemyTyped(c, 20, 'slashing'); await settled(); const one = { foe: c0 - c.hp, bram: h0 - hp() };
    h0 = hp(); c0 = c.hp; damageEnemyTyped(c, 20, { slashing: 10, fire: 10 }); await settled(); const two = { foe: c0 - c.hp, bram: h0 - hp() };
    h0 = hp(); c0 = c.hp; damageEnemy(c, 15); await settled(); const none = { foe: c0 - c.hp, bram: h0 - hp() };
    S.effects = []; return { one, two, none };
  });
  ok(r.one.foe === 10 && r.one.bram === 5, 'Slashing: the cloaker takes 10, Bram (Resistant) 5', r.one);
  ok(r.two.foe === 10 && r.two.bram === 7, 'Slashing 10 + Fire 10: the cloaker takes 10; Bram 5 Slashing (Resistant: 2) + 5 Fire = 7', r.two);
  ok(r.none.foe === 7 && r.none.bram === 7, 'untyped damage: 7 and 7, as before', r.none);

  r = await ev(async () => { if (S.combat.active) endCombat(); removeMember && removeMember(TT.cass); await settled(); return { n: P.members.length, btns: Monsters.pcActions().filter(x => /^detach/.test(x.id)).length }; });
  ok(r.n === 1 && r.btns === 0, 'cleanup: one hero, no Detach button', r);
  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
