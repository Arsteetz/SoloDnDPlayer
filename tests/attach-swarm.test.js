// Several creatures attached to one hero (a swarm of stirges). Each one that hits attaches: its own chip, its own drain on its own
// turn, its own Detach (the hero's, an ally's, an Auto companion's) and its own ✕, and each lets go on its own (pulled off, defeated).
// A Blinded that two Darkmantles bring ends only when the last of them lets go. A Cloaker stays one per hero. Old single-attach saves
// read as before, and the swarm survives a reload.
// Run: node tests/attach-swarm.test.js [folder of another copy of the app]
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
    addAlly(); await settled(); TT.cass = activeMember().id; switchMember(TT.bram); await settled();
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.setup = (...names) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; P.members.forEach(m => { m.control = 'player'; });
      switchMember(TT.bram); S.conditions = {}; S.effects = []; $('charHP').value = 400; saveNow();
      if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = 'engine';
      names.forEach((n, i) => { $('newEnemyName').value = n; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.name = `${n} ${i + 1}`; e.fearless = true; e.dist = 5; e.hp = e.maxHp = 200; });
      startCombat(); clearTimeout(autoTimer); TT.turnOf(S.enemies[0].id); return S.enemies.slice();
    };
    TT.cond = k => isOn(S.conditions[k]);
    TT.ids = () => { const a = S.conditions.attached; return a && typeof a === 'object' ? [a, ...(a.more || [])].map(x => String(x.source)) : []; };
    TT.idx = (e, n) => e.attacks.findIndex(a => a.name === n);
    TT.hit = async (e, n, v) => { switchMember(TT.bram); await settled(); TT.dice(v); $('charAC').value = 1;
      const hp = +$('charHP').value, m0 = TT.mark(); enemyAttack(e.id, TT.idx(e, n), TT.bram); await settled(); TT.dice(null);
      const out = { log: TT.log(m0), lost: hp - +$('charHP').value }; $('charAC').value = 16; return out; };
    // the start of one creature's turn only: the turn before it, then one step (nextTurn: Monsters.tick)
    TT.startOf = async (id, v) => { const o = S.combat.order, i = o.findIndex(x => String(x.id) === String(id)); TT.turnOf(o[(i - 1 + o.length) % o.length].id); await settled(); switchMember(TT.bram); await settled();
      const hp = +$('charHP').value, m0 = TT.mark(); TT.dice(v); nextTurn(); clearTimeout(autoTimer); await settled(); TT.dice(null); switchMember(TT.bram); await settled(); return { log: TT.log(m0), lost: hp - +$('charHP').value }; };
    TT.btns = () => Monsters.pcActions().filter(x => /^detach/.test(x.id));
    TT.chips = () => [...$('playerConditions').querySelectorAll('.chip')].map(c => c.textContent.replace('✕', '').trim()).filter(t => /^Attached/.test(t));
  });

  // 1. three stirges hit Bram: each attaches, each has its chip, its Detach button, and its Proboscis refused
  let r = await ev(async () => {
    const st = TT.setup('Stirge', 'Stirge', 'Stirge'); const logs = [];
    for (const s of st) logs.push((await TT.hit(s, 'Proboscis', 0.5)).log);
    renderConditions();
    return { ids: TT.ids(), want: st.map(s => String(s.id)), log: logs.join('\n'), chips: TT.chips(), btns: TT.btns().map(x => [x.id, x.name]),
      why: st.map(s => Monsters.holdWhy(s, s.attacks[TT.idx(s, 'Proboscis')], TT.bram) || '') };
  });
  ok(r.ids.join() === r.want.join() && !/can't attach/.test(r.log), 'three stirges: all three attach', r);
  ok(r.chips.join('|') === 'Attached (Stirge 1)|Attached (Stirge 2)|Attached (Stirge 3)', 'a chip for each', r.chips);
  ok(r.btns.length === 3 && r.btns[0][0] === 'detach' && r.btns[1][0] === `detach@${r.want[1]}` && r.btns.map(x => x[1]).join() === 'Detach Stirge 1,Detach Stirge 2,Detach Stirge 3', 'a Detach button for each', r.btns);
  ok(r.why.every(w => /can't use it while it is attached to Bram/.test(w)), "each one's Proboscis is refused", r.why);

  // 2. the drain: each on its own turn, only its own
  r = await ev(async () => { const own = await TT.startOf(TT.bram, 0.5); const two = await TT.startOf(S.enemies[1].id, 0.5); return { own, two }; });
  ok(r.own.lost === 0, "Bram's own turn: no drain", r.own);
  ok(r.two.lost === 6 && /Stirge 2 is attached to Bram/.test(r.two.log) && !/Stirge [13] is attached to Bram/.test(r.two.log), "Stirge 2's turn: its drain only (6)", r.two);

  // 3. Detach the second (its own button): the others stay; then the first: the third takes its place
  r = await ev(async () => {
    const [s1, s2, s3] = S.enemies, id2 = TT.btns()[1].id, m0 = TT.mark(); Monsters.pcAct(id2); await settled(); const a = { ids: TT.ids(), log: TT.log(m0), chips: TT.chips() };
    Monsters.pcAct('detach'); await settled(); const b = { ids: TT.ids(), chips: TT.chips(), btns: TT.btns().map(x => x.id), mods: Monsters.holdWhy(s3, s3.attacks[TT.idx(s3, 'Proboscis')], TT.bram) };
    return { a, b, s: [s1, s2, s3].map(s => String(s.id)) };
  });
  ok(r.a.ids.join() === [r.s[0], r.s[2]].join() && /Bram pulls Stirge 2 off/.test(r.a.log) && r.a.chips.length === 2, 'Detach Stirge 2: only it comes off', r.a);
  ok(r.b.ids.join() === r.s[2] && r.b.chips.join() === 'Attached (Stirge 3)' && r.b.btns.join() === 'detach' && /attached to Bram/.test(r.b.mods || ''), 'Detach Stirge 1: Stirge 3 is left, as the only one', r.b);

  // 4. ✕ on one chip, one defeated, and an ally's Detach: one each
  r = await ev(async () => {
    const st = TT.setup('Stirge', 'Stirge', 'Stirge', 'Stirge'); for (const s of st) await TT.hit(s, 'Proboscis', 0.5); renderConditions();
    const x = [...$('playerConditions').querySelectorAll('.chip')].find(c => /Stirge 3/.test(c.textContent)).querySelector('button'); x.click(); await settled(); const chip = TT.ids();
    st[0].hp = 1; damageEnemy(st[0], 5); await settled(); const dead = TT.ids();
    switchMember(TT.cass); await settled(); const cb = Monsters.pcActions().filter(a => /^detach/.test(a.id)).map(a => [a.id, a.name]);
    const id4 = (cb.find(a => /Stirge 4/.test(a[1])) || [])[0]; Monsters.pcAct(id4, true); await settled(); switchMember(TT.bram); await settled();
    return { chip, dead, cb, ally: TT.ids(), s: st.map(s => String(s.id)), bram: String(TT.bram) };
  });
  ok(r.chip.join() === [r.s[0], r.s[1], r.s[3]].join(), '✕ on the Stirge 3 chip: it lets go, the rest stay', r);
  ok(r.dead.join() === [r.s[1], r.s[3]].join(), 'Stirge 1 defeated: only it comes off', r);
  ok(r.cb.length === 2 && r.cb[0][0] === `detach:${r.bram}` && r.cb[1][0] === `detach:${r.bram}@${r.s[3]}`, "Cass sees a Detach for each stirge on Bram", r.cb);
  ok(r.ally.join() === r.s[1], "Cass pulls Stirge 4 off Bram: Stirge 2 stays", r.ally);

  // 5. an Auto companion pulls one off per action; the fight's end takes them all
  r = await ev(async () => {
    const st = TT.setup('Stirge', 'Stirge'); for (const s of st) await TT.hit(s, 'Proboscis', 0.5);
    TT.turnOf(TT.cass); await settled(); memberById(TT.cass).control = 'auto'; const m0 = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); await settled();
    const log = TT.log(m0); memberById(TT.cass).control = 'player'; switchMember(TT.bram); await settled(); const left = TT.ids();
    endCombat(); await settled(); return { log, left, over: TT.cond('attached'), s: st.map(s => String(s.id)) };
  });
  ok(r.left.join() === r.s[1] && /pulls Stirge 1 off Bram/.test(r.log), 'an Auto Cass pulls one stirge off Bram; the other stays', r);
  ok(!r.over, 'the fight ends: none left', r);

  // 6. two Darkmantles with Advantage (Bram Prone): Blinded stays until the last one lets go
  r = await ev(async () => {
    const [d1, d2] = TT.setup('Darkmantle', 'Darkmantle'); switchMember(TT.bram); await settled(); S.conditions.prone = { source: 'test' };
    await TT.hit(d1, 'Crush', 0.5); await TT.hit(d2, 'Crush', 0.5); delete S.conditions.prone;
    const both = { ids: TT.ids(), blind: TT.cond('blinded'), src: String((S.conditions.blinded || {}).source), adv: Monsters.attackMods(d2, d2.attacks[TT.idx(d2, 'Crush')], TT.bram).adv };
    TT.dice(0.9); Monsters.pcAct('detach'); TT.dice(null); await settled();
    const one = { ids: TT.ids(), blind: TT.cond('blinded'), src: String((S.conditions.blinded || {}).source), link: ((S.conditions.blinded || {}).mon || {}).link };
    TT.dice(0.9); Monsters.pcAct('detach'); TT.dice(null); await settled();
    return { both, one, last: ['attached', 'blinded'].filter(k => TT.cond(k)), d: [d1, d2].map(d => String(d.id)) };
  });
  ok(r.both.ids.join() === r.d.join() && r.both.blind && r.both.src === r.d[0] && r.both.adv.includes('Darkmantle 2 is attached'), 'two Darkmantles: both attached, Blinded, each with Advantage', r.both);
  ok(r.one.ids.join() === r.d[1] && r.one.blind && r.one.src === r.d[1] && r.one.link === 'attached', 'the first pulled off: still Blinded, now by the second', r.one);
  ok(!r.last.length, 'the second pulled off: no longer Attached or Blinded', r.last);

  // 7. a Darkmantle (Blinded) and a Stirge: the stirge leaving keeps Blinded; the Darkmantle leaving ends it
  r = await ev(async () => {
    const [d, s] = TT.setup('Darkmantle', 'Stirge'); switchMember(TT.bram); await settled(); S.conditions.prone = { source: 'test' }; await TT.hit(s, 'Proboscis', 0.5); await TT.hit(d, 'Crush', 0.5); delete S.conditions.prone;
    const a = { ids: TT.ids(), blind: TT.cond('blinded') };
    Monsters.letGo(s.id); await settled(); const b = { ids: TT.ids(), blind: TT.cond('blinded') };
    Monsters.letGo(d.id); await settled(); return { a, b, c: ['attached', 'blinded'].filter(k => TT.cond(k)), d: String(d.id), s: String(s.id) };
  });
  ok(r.a.ids.join() === [r.s, r.d].join() && r.a.blind, 'a stirge, then a Darkmantle that blinds: both attached, Blinded', r.a);
  ok(r.b.ids.join() === r.d && r.b.blind && !r.c.length, 'the stirge lets go: still Blinded; the Darkmantle lets go: nothing left', [r.b, r.c]);

  // 8. Cloakers: one per hero; a stirge can still attach beside one
  r = await ev(async () => {
    const [c1, c2, s] = TT.setup('Cloaker', 'Cloaker', 'Stirge'); await TT.hit(c1, 'Attach', 0.5); const out = await TT.hit(c2, 'Attach', 0.5); await TT.hit(s, 'Proboscis', 0.5);
    return { ids: TT.ids(), log: out.log, blind: String((S.conditions.blinded || {}).source), c: [c1, c2, s].map(x => String(x.id)) };
  });
  ok(r.ids.join() === [r.c[0], r.c[2]].join() && /Cloaker 2 can't attach to Bram: Cloaker 1 already wraps them \(one per hero\)/.test(r.log), 'a second Cloaker attaches nothing; a stirge does', r);
  ok(r.blind === r.c[0], 'the second Cloaker brings no Blinded of its own', r.blind);

  // 9. saves: an old single-attach record works as before, and a swarm survives a reload
  r = await ev(async () => {
    const [s] = TT.setup('Stirge'); TT.turnOf(TT.bram);
    S.conditions.attached = { source: s.id, rounds: null, mon: { src: s.id, srcName: s.name, by: 'Proboscis', grp: `${s.id}|Proboscis`, detachFree: 1, drain: { of: 'source', dmg: [{ dice: '2d4', type: 'necrotic' }] } } };
    renderConditions(); const btns = TT.btns().map(x => x.id), chips = TT.chips(), its = await TT.startOf(s.id, 0.5);
    Monsters.pcAct('detach'); await settled(); return { btns, chips, lost: its.lost, off: !TT.cond('attached') };
  });
  ok(r.btns.join() === 'detach' && r.chips.join() === 'Attached (Stirge 1)' && r.lost === 6 && r.off, 'an old save: one chip, one Detach, its drain, pulled off', r);
  const saved = await ev(async () => { const st = TT.setup('Stirge', 'Stirge'); for (const s of st) await TT.hit(s, 'Proboscis', 0.5); saveNow(); return TT.ids(); });
  await p.reload(); await settled(p);
  r = await ev(() => { const a = S.conditions.attached; return { ids: a ? [a, ...(a.more || [])].map(x => String(x.source)) : [], btns: Monsters.pcActions().filter(x => /^detach/.test(x.id)).length }; });
  ok(r.ids.join() === saved.join() && r.btns === 2, 'after a reload: both still attached, two Detach buttons', [r, saved]);

  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
