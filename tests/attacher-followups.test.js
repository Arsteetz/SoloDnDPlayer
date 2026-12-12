// Follow-ups to tests/attachers.test.js: the Carrion Stalker (Ravenloft: The Horrors Within) attaches with its Tentacle, as its text
// now says (the pack's short text was a by-hand note); a Giant Tick's Blood Drain is rolled (its card's button, its Auto turn) and
// heals it; an attached Auto monster whose attach rules out its attacks no longer logs "🧠 ... attacks" and then does nothing; an
// Auto companion pulls an attached creature off itself or an ally.
// Run: node tests/attacher-followups.test.js [folder of another copy of the app]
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
  await ev(async () => { addAlly(); await settled(); TT.cass = activeMember().id; $('charHP').value = 300; $('charMaxHP').value = 300; saveNow(); switchMember(TT.bram); await settled(); });

  // 1. Carrion Stalker: the Tentacle hit attaches, nothing by hand; its Tentacles go for Bram only; Stinger with Advantage on Bram only;
  //    anyone within 5 ft pulls it off, no check
  let r = await ev(async () => {
    const [c] = TT.setup('Carrion Stalker'); const out = await TT.hit(c, 'Tentacle', 0.5), ten = c.attacks[TT.idx(c, 'Tentacle')], sting = c.attacks[TT.idx(c, 'Stinger')];
    switchMember(TT.cass); await settled(); const cbtn = TT.btn(); switchMember(TT.bram); await settled();
    return { log: out.log, on: TT.cond('attached'), src: String(TT.att().source) === String(c.id), bram: Monsters.holdWhy(c, ten, TT.bram), cass: Monsters.holdWhy(c, ten, TT.cass),
      advB: Monsters.attackMods(c, sting, TT.bram).adv, advC: Monsters.attackMods(c, sting, TT.cass).adv, advT: Monsters.attackMods(c, ten, TT.bram).adv, btn: TT.btn(), cbtn };
  });
  ok(r.on && r.src && !/by hand/.test(r.log), 'Carrion Stalker: its Tentacle attaches it, nothing by hand', r.log);
  ok(!r.bram && /attached to Bram and can't use it on another target/.test(r.cass || ''), 'Tentacle: Bram only', [r.bram, r.cass]);
  ok(r.advB.includes('Stinger: it is attached to the target') && !r.advC.length && !r.advT.length, 'Stinger: Advantage on Bram only; the Tentacle has none', [r.advB, r.advC, r.advT]);
  ok(r.btn && r.btn.sub === 'no check' && r.cbtn && r.cbtn.name === 'Detach Carrion Stalker from Bram', 'Detach: no check, Bram or Cass', [r.btn, r.cbtn]);

  // 2. Giant Tick: Blood Drain (2d6 + 3 Necrotic) on the hero it is attached to, and it regains as much; a button on its card,
  //    greyed when it is attached to no one; its Auto turn uses it instead of nothing
  r = await ev(async () => {
    const [t] = TT.setup('Giant Tick'); const off = { why: Monsters.drainWhy(t), html: Monsters.buttonsHTML(t, TT.bram) };
    await TT.hit(t, 'Proboscis', 0.5); t.hp = 100; const spent = Monsters.drainWhy(t); TT.turnOf(TT.bram); TT.turnOf(t.id); await settled(); switchMember(TT.bram); await settled();
    const html = Monsters.buttonsHTML(t, TT.bram), hp = +$('charHP').value, m0 = TT.mark(); TT.dice(0.5); autoMonsterTurn(t); clearTimeout(autoTimer); TT.dice(null); await settled();
    switchMember(TT.bram); await settled();
    return { off, spent, html, log: TT.log(m0), lost: hp - +$('charHP').value, thp: t.hp, on: TT.cond('attached') };
  });
  ok(/attached to no one/.test(r.off.why) && /blocked[^>]*>🦇 Blood Drain/.test(r.off.html), 'not attached: Blood Drain greyed', r.off);
  ok(/already attacked this turn/.test(r.spent), 'its Proboscis this turn: no Blood Drain on top', r.spent);
  ok(/🦇 Blood Drain · 2d6\+3/.test(r.html) && !/blocked[^>]*>🦇 Blood Drain/.test(r.html), 'attached: a Blood Drain button', r.html);
  ok(r.lost === 11 && r.thp === 111 && r.on && /Giant Tick: Blood Drain\*?\*? on Bram/.test(r.log) && /regains \*?\*?11/.test(r.log) && !/Proboscis/.test(r.log), 'its Auto turn: Blood Drain, 11 Necrotic, it regains 11', r);

  // 3. an attached Auto Stirge (Toolbox AI and sheet default): no "🧠 ... attacks" line; the log says it stays attached
  r = await ev(async () => {
    const out = [];
    for (const tac of ['toolbox', 'engine']) for (const v of [0.05, 0.5, 0.95]) {
      const [s] = TT.setup('Stirge'); await TT.hit(s, 'Proboscis', 0.5); if (window.SoloDM && SoloDM.solo) SoloDM.solo.settings.tactics = tac;
      const mind = SoloDM.solo.mind && SoloDM.solo.mind(s.id); if (mind) mind.tag = 'attack';
      TT.turnOf(s.id); await settled(); const hp = +$('charHP').value, m0 = TT.mark(); TT.dice(v); autoMonsterTurn(s); clearTimeout(autoTimer); TT.dice(null); await settled();
      out.push({ tac, v, log: TT.log(m0), lost: hp - +$('charHP').value });
    }
    SoloDM.solo.settings.tactics = 'engine'; return out;
  });
  ok(r.every(x => !/🧠[^\n]*\b(attacks|Proboscis)\b/i.test(x.log) && x.lost === 0), 'no "🧠 ... attacks" line, no damage', r.map(x => x.log));
  ok(r.every(x => /Stirge stays attached to Bram and makes no attack this turn/.test(x.log) || /🧠/.test(x.log)), 'it stays attached (or its plan was not to attack)', r.map(x => x.log));
  ok(r.filter(x => /stays attached/.test(x.log)).length >= 2, 'both tactics reach the "stays attached" line', r.map(x => x.log));
  r = await ev(async () => { const [w] = TT.setup('Wretched Sorrowsworn'); await TT.hit(w, 'Bite', 0.5); TT.turnOf(w.id); await settled(); const m0 = TT.mark(); autoMonsterTurn(w); clearTimeout(autoTimer); await settled(); return TT.log(m0); });
  ok(/Wretched Sorrowsworn stays attached to Bram/.test(r), 'a sorrowsworn too', r);
  r = await ev(async () => { const [d] = TT.setup('Darkmantle'); await TT.hit(d, 'Crush', 0.5); TT.turnOf(TT.bram); TT.turnOf(d.id); await settled(); const m0 = TT.mark(); TT.dice(0.5); autoMonsterTurn(d); clearTimeout(autoTimer); TT.dice(null); await settled(); return TT.log(m0); });
  ok(/Darkmantle: Crush → Bram/.test(r) && !/stays attached/.test(r), 'a Darkmantle still Crushes its hero', r);

  // 4. an Auto companion: pulls a stirge off Bram (off the map: it walks 25 ft first), and off itself
  r = await ev(async () => {
    const [s] = TT.setup('Stirge'); await TT.hit(s, 'Proboscis', 0.5); TT.turnOf(TT.cass); await settled(); memberById(TT.cass).control = 'auto';
    const m0 = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); await settled(); const log = TT.log(m0); memberById(TT.cass).control = 'player'; switchMember(TT.bram); await settled();
    return { log, on: TT.cond('attached') };
  });
  ok(!r.on && /moves 25 ft to reach Bram/.test(r.log) && /tries to pull Stirge off Bram/.test(r.log) && /pulls Stirge off Bram/.test(r.log), 'an Auto Cass pulls the stirge off Bram', r);
  r = await ev(async () => {
    const [s] = TT.setup('Stirge'); TT.turnOf(s.id); switchMember(TT.cass); await settled(); TT.dice(0.5); $('charAC').value = 1; enemyAttack(s.id, TT.idx(s, 'Proboscis'), TT.cass); TT.dice(null); await settled();
    const on0 = TT.cond('attached'); TT.turnOf(TT.cass); await settled(); memberById(TT.cass).control = 'auto';
    const m0 = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); await settled(); const log = TT.log(m0), on = TT.cond('attached'); memberById(TT.cass).control = 'player'; switchMember(TT.bram); await settled();
    return { on0, log, on };
  });
  ok(r.on0 && !r.on && /tries to pull Stirge off\./.test(r.log) && !/moves \d+ ft/.test(r.log), 'and off itself, without moving', r);

  r = await ev(async () => { if (S.combat.active) endCombat(); removeMember && removeMember(TT.cass); await settled(); return P.members.length; });
  ok(r === 1, 'cleanup: one hero', r);
  ok(!errs.length, 'no page errors', errs);
  await b.close(); console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})();
