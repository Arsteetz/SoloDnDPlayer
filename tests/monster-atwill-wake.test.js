// Monster At Will spells, split Magic Missile, waking an ally (js/monsters.js, js/battle.js, js/features-ui.js):
//   1. the AI of a monster with weapon attacks casts an At Will damage spell when it should deal more than the attacks
//   2. Magic Missile's darts can go at several heroes: the AI's split, the split by hand, Shield and Counterspell per cast
//   3. a hero or an Auto companion within 5 feet shakes an ally awake from magical sleep with an action
// Run: node tests/monster-atwill-wake.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [], asked = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { asked.push(d.message()); d.accept(); });
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  // a check that throws (an older app folder) is a failed check, not the end of the run
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };
  // darts logged at a hero: one line per hero, "Darts 1–4 → Bram: ..." (or "Dart 5 → Cora: ...")
  const darts = (log, who) => [...String(log).matchAll(new RegExp(`Darts? (\\d+)(?:–(\\d+))? → ${who}:`, 'g'))].reduce((s, x) => s + (x[2] ? x[2] - x[1] + 1 : 1), 0);
  const test = (r, f, m) => { let c = false; try { c = !r.threw && !!f(r); } catch (e) { c = false; } ok(c, m, r); };

  await ev(async () => {
    window.TT = {}; TT.wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = (name, cls) => ({ version: 3, name, level: '5', appliedLevel: 5, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 16, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    const sync = async () => { const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5); await Promise.race([syncFeatures(), TT.wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    applyCharData(hero('Bram', 'Fighter')); await sync();
    addAlly(); applyCharData(hero('Cora', 'Wizard'), { keepShared: true }); await sync();
    $('spellAbility').value = 'int'; saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.hp = id => memberHP(memberById(id)).hp;
    TT.set = (id, f) => { const back = P.activeId; switchMember(id, true); f(); saveNow(); switchMember(back, true); };
    TT.setHP = (id, hp) => TT.set(id, () => { $('charHP').value = hp; hpChanged(true); });
    TT.conds = id => Object.keys((id === P.activeId ? S.conditions : memberById(id).data.conditions) || {}).join();
    TT.turnTo = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (isMemberId(id) && P.activeId !== id) switchMember(id, true); };
    // a fight on the turn of `who` ('foe': the first foe); spells: what Cora has prepared
    TT.fight = (names, dist, who, spells = []) => {
      TT.rig(null); if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; Monsters.picking = null; clearTimeout(autoTimer);
      P.members.forEach(m => { m.control = 'player'; switchMember(m.id, true); $('charAC').value = 16; $('charMaxHP').value = 60; $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; S.spells = [];
        if (m.id === TT.cora) { spells.forEach((nm, i) => S.spells.push({ id: 9100 + i, name: nm, level: String(SRDEngine.findSpell(nm).level), prepared: true })); for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: l <= 3 ? 4 : 0, used: 0 }; }
        hpChanged(true); });
      const es = names.map(name => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 200; e.fearless = true; return e; });
      startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist; });
      TT.turnTo(who === 'foe' ? es[0].id : who); P.members.forEach(m => TT.set(m.id, () => { S.fx = S.fx || {}; S.fx.reactionUsed = false; S.fx.spend = Object.assign(S.fx.spend || {}, { Shield: 'use' }); }));
      if (who !== 'foe') Object.assign(Battle.turn(), { action: false, bonus: false, move: 0 });
      es.forEach(e => { delete e._atk; delete e._ab; delete e._mv; delete e.uses; });
      return es; };
    TT.sleep = id => { const c = S.enemies[0]; TT.rig(0.001); Monsters.use(c.id, 'Sleep', [id]); TT.rig(null); };
    TT.bar = () => Monsters.pcActions().filter(a => /^Wake/.test(a.name));
  });

  // ---------- 1. the AI's choice ----------
  const spent = h => { h.uses = { 'Phantasmal Killer': 2 }; };
  await ev(`TT.spent = ${spent}`);
  let r = await ev(() => { const [h] = TT.fight(['Night Hag'], 100, 'foe'); TT.spent(h); const m = TT.mark(); const pre = Monsters.autoBefore(h, P.members, TT.bram); return { pre, log: TT.log(m), atk: Monsters.attackWhy(h, null) }; });
  test(r, r => r.pre && r.pre.action && /casts \*?\*?Magic Missile/.test(r.log) && /Magic Missile/.test(r.atk), 'a Night Hag 100 ft away casts Magic Missile, and that is its action');
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 5, 'foe'); TT.spent(h); const hard = Monsters.autoBefore(h, P.members, TT.bram);
    const [g] = TT.fight(['Night Hag'], 5, 'foe'); TT.spent(g); P.members.forEach(m => TT.set(m.id, () => { $('charAC').value = 8; })); const easy = Monsters.autoBefore(g, P.members, TT.bram); return { hard, easy }; });
  test(r, r => r.hard && r.hard.action && r.easy === null, 'next to a hero it compares: darts against AC 16, two Claws against AC 8');
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 100, 'foe'); const m = TT.mark(); Monsters.autoBefore(h, P.members, TT.bram); return { log: TT.log(m), uses: h.uses }; });
  test(r, r => /Phantasmal Killer/.test(r.log) && !/Magic Missile/.test(r.log) && r.uses['Phantasmal Killer'] === 1, 'a limited spell (2/Day) is still used first, as before');
  r = await ev(() => { const out = {}; for (const t of ['toolbox', 'engine']) for (let k = 0; k < 30 && !/attacks|casts/.test(out[t] || ''); k++) {      // the Toolbox AI rolls its own dice: again when it chose to Dodge or hold
      const [h] = TT.fight(['Night Hag'], 100, 'foe'); TT.spent(h); SoloDM.solo.settings.tactics = t; const mind = SoloDM.solo.mind(h.id); if (mind) mind.tag = 'attack';
      const m = TT.mark(); TT.rig(0.5); autoMonsterTurn(h); TT.rig(null); clearTimeout(autoTimer); out[t] = TT.log(m); } SoloDM.solo.settings.tactics = 'toolbox'; return out; });
  test(r, r => /Magic Missile/.test(r.engine) && !/Claw →/.test(r.engine) && !/Dashes/.test(r.engine), 'a whole turn with the sheet\'s tactics: the spell, no Claw and no Dash');
  test(r, r => /Magic Missile/.test(r.toolbox) && !/Claw →/.test(r.toolbox) && !/Dashes/.test(r.toolbox), 'a whole turn with the Toolbox AI: the same');
  r = await ev(() => { const [g] = TT.fight(['Green Hag'], 60, 'foe'); const m = TT.mark(); const far = Monsters.autoBefore(g, P.members, TT.bram), log = TT.log(m); const [g2] = TT.fight(['Green Hag'], 5, 'foe'); return { far, log, near: Monsters.autoBefore(g2, P.members, TT.bram) }; });
  test(r, r => r.far && r.far.action && /Ray of Sickness/.test(r.log) && r.near === null, 'a spell attack (Green Hag, Ray of Sickness): from afar, not with a hero in its face');
  r = await ev(() => { const cast = ids => { const [l] = TT.fight(['Lich'], 60, 'foe'); l.uses = { 'Chain Lightning': 1, 'Finger of Death': 1 }; l.attacks = l.attacks.filter(a => a.name === 'Paralyzing Touch'); const m = TT.mark(); const pre = Monsters.autoBefore(l, ids.map(memberById), ids[0]); return { pre, log: TT.log(m) }; }; return cast([TT.bram, TT.cora]); });
  test(r, r => r.pre && r.pre.action && /Fireball|Lightning Bolt/.test(r.log) && /DEX|Dexterity/i.test(r.log), 'a save spell (Lich, Fireball At Will) when its touch can\'t get there');
  r = await ev(() => { const [d] = TT.fight(['Adult Black Dragon'], 5, 'foe'); d.uses = { 'Acid Breath': 'spent', 'Vitriolic Sphere': 1 }; const m = TT.mark(); const pre = Monsters.autoBefore(d, P.members, TT.bram); return { pre, log: TT.log(m) }; });
  test(r, r => r.pre === null && !/casts|Fear/.test(r.log), 'a spell without damage (Fear) doesn\'t take the place of its attacks on a hero in reach');

  // ---------- 2. splitting the darts ----------
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 100, 'foe'); TT.spent(h); TT.setHP(TT.cora, 5); const m = TT.mark(); Monsters.autoBefore(h, P.members, TT.bram); const log = TT.log(m); return { log }; });
  test(r, r => /Bram \(4\)/.test(r.log) && /Cora \(2\)/.test(r.log) && darts(r.log, 'Bram') === 4 && darts(r.log, 'Cora') >= 1, 'the AI sends 2 darts at Cora (5 HP) and the other 4 at Bram');
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 100, 'foe'); TT.spent(h); const m = TT.mark(); Monsters.autoBefore(h, P.members, TT.bram); return { log: TT.log(m), cora: TT.hp(TT.cora) }; });
  test(r, r => darts(r.log, 'Bram') === 6 && r.cora === 60, 'with nobody low, all 6 go at the hero it picked');
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 100, 'foe'); TT.spent(h); TT.set(TT.bram, () => { S.effects = [{ id: 1, name: 'Shield', mods: { ac: 5 } }]; }); const m = TT.mark(); Monsters.autoBefore(h, P.members, TT.bram); return { log: TT.log(m), bram: TT.hp(TT.bram), cora: TT.hp(TT.cora) }; });
  test(r, r => darts(r.log, 'Cora') === 6 && r.bram === 60 && r.cora < 60, 'none at a hero whose Shield is up while there is another');
  r = await ev(() => { const [h] = TT.fight(['Night Hag', 'Couatl'], 100, 'foe'); TT.spent(h); S.enemies[1].dist = 30; TT.rig(0.001); Monsters.use(S.enemies[1].id, 'Sleep', [TT.bram]); TT.rig(null); const c0 = TT.conds(TT.bram); Monsters.autoBefore(h, P.members, TT.bram); return { c0, c1: TT.conds(TT.bram), cora: TT.hp(TT.cora) }; });
  test(r, r => r.c0 === 'incapacitated' && r.c1 === 'incapacitated' && r.cora < 60, 'none at a sleeping hero (it would wake them) while there is another');

  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 30, 'foe', ['Shield']); const m = TT.mark(); Monsters.use(h.id, 'Magic Missile', [TT.bram, TT.bram, TT.cora, TT.cora, TT.cora, TT.cora]); return { log: TT.log(m), bram: TT.hp(TT.bram), cora: TT.hp(TT.cora), slots: memberData(memberById(TT.cora)).spellSlots[1].used }; });
  test(r, r => darts(r.log, 'Bram') === 2 && r.bram <= 56 && r.bram >= 50 && r.cora === 60 && r.slots === 1 && /Cora takes no damage from Magic Missile/.test(r.log), 'each target has its own Shield check: Cora blocks her 4 darts, Bram takes his 2');
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 30, 'foe', ['Shield']); const m = TT.mark(); Monsters.use(h.id, 'Magic Missile', [TT.cora, TT.bram]); return { log: TT.log(m), bram: TT.hp(TT.bram), cora: TT.hp(TT.cora) }; });
  test(r, r => /Darts 4–6 → Bram/.test(r.log) && !/→ Cora/.test(r.log) && r.cora === 60 && r.bram < 60, 'a Shield on the first target does not stop the darts at the second');
  asked.length = 0;
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 30, 'foe', ['Counterspell']); TT.rig(0.05); const m = TT.mark(); Monsters.use(h.id, 'Magic Missile', [TT.bram, TT.cora]); TT.rig(null); return { log: TT.log(m), hp: [TT.hp(TT.bram), TT.hp(TT.cora)], slots: memberData(memberById(TT.cora)).spellSlots[3].used, atk: Monsters.attackWhy(h, null) }; });
  test(r, r => asked.length === 1 && /dissipates/.test(r.log) && !/Dart/.test(r.log) && r.hp.join() === '60,60' && r.slots === 1 && /Magic Missile/.test(r.atk || ''), 'Counterspell is asked once for the cast, stops every dart, and the action is gone');
  r = await ev(() => { const [h] = TT.fight(['Night Hag'], 30, 'foe'); h.conditions = { charmed: { source: TT.cora } }; const m = TT.mark(); const res = Monsters.use(h.id, 'Magic Missile', [TT.bram, TT.cora]); return { res, log: TT.log(m), bram: TT.hp(TT.bram), atk: Monsters.attackWhy(h, null) }; });
  test(r, r => r.res === false && /can't cast Magic Missile at Cora/.test(r.log) && r.bram === 60 && !r.atk, 'one target it may not harm: refused before anything is spent');

  // by hand, on the card
  r = await ev(async () => {
    const [h] = TT.fight(['Night Hag'], 30, 'foe'); const out = {}; const i = Monsters.abilities(h).findIndex(a => a.name === 'Magic Missile');
    const row = () => { const d = document.createElement('div'); d.innerHTML = Monsters.buttonsHTML(h, TT.bram); return [...d.querySelectorAll('.bt-abil-pick button')].map(x => x.textContent).join('|'); };
    Monsters.click(h.id, i, TT.bram); out.start = row(); out.none = TT.hp(TT.bram);
    Monsters.togglePick(TT.cora); Monsters.togglePick(TT.cora); out.two = row(); Monsters.togglePick(TT.bram); out.back = row();
    const m = TT.mark(); Monsters.firePick(); out.log = TT.log(m); out.after = Monsters.picking; return out;
  });
  test(r, r => /Bram ×6\|🎯 Cora ×0/.test(r.start) && r.none === 60, 'by hand: the card opens with all 6 darts at the hero picked, nothing cast yet');
  test(r, r => /Bram ×4\|🎯 Cora ×2/.test(r.two) && /Bram ×5\|🎯 Cora ×1/.test(r.back), 'each click sends one more dart at that hero');
  test(r, r => darts(r.log, 'Bram') === 5 && darts(r.log, 'Cora') === 1 && r.after === null, 'Cast sends them as shown');
  r = await ev(async () => { const [h] = TT.fight(['Night Hag'], 30, 'foe'); Battle.render(); await settled(); const i = Monsters.abilities(h).findIndex(a => a.name === 'Magic Missile'); Battle.foeAbil(i); Battle.foeHit(TT.cora); await settled();
    const btn = [...document.querySelectorAll('.bt-abil-pick button')]; const out = { row: btn.map(x => x.textContent).join('|') }; const c = btn.find(x => /Cast/.test(x.textContent)); const m = TT.mark(); if (c) c.click(); out.log = TT.log(m); return out; });
  test(r, r => /Bram ×0\|🎯 Cora ×6/.test(r.row) && darts(r.log, 'Cora') === 6, 'from the bar at the bottom: the hero clicked gets all the darts, and the card offers the split');
  r = await ev(async () => { const [h] = TT.fight(['Night Hag'], 30, 'foe'); Battle.foesOpen = false; if (!BattleMap.active()) BattleMap.toggle(); showTab('play'); Battle.render(); await settled();
    const i = Monsters.abilities(h).findIndex(a => a.name === 'Magic Missile'), open = () => document.querySelector('.bt-foe-drawer').open; const out = { before: open() }; Battle.foeAbil(i); Battle.foeHit(TT.bram); await settled(); await TT.wait(100);
    const q = document.querySelector('.bt-abil-pick'), x = q.getBoundingClientRect(), at = document.elementFromPoint(x.left + 5, x.top + x.height / 2); out.during = open(); out.seen = !!at && q.contains(at);
    Monsters.firePick(); await settled(); await TT.wait(100); Battle.render(); await settled(); out.after = open(); BattleMap.toggle(); return out; });
  test(r, r => !r.before && r.during && r.seen && !r.after, 'on the grid map the closed enemy cards open on the split row, in view, and close again after the cast');

  // ---------- 3. waking an ally ----------
  r = await ev(() => {
    const [c] = TT.fight(['Couatl'], 30, TT.bram); const out = { before: TT.bar().length }; const m0 = TT.mark(); TT.sleep(TT.cora); out.hint = TT.log(m0); switchMember(TT.bram, true);
    out.asleep = TT.conds(TT.cora); out.conc = c.conc && c.conc.spell; out.bar = TT.bar().map(a => a.name + '/' + a.cost + '/' + a.why).join();
    const m = TT.mark(); Battle.monsterAct('wake:' + TT.cora); out.log = TT.log(m); out.awake = TT.conds(TT.cora); out.act = Battle.turn().action; out.conc2 = !!c.conc; out.after = TT.bar().length; return out;
  });
  test(r, r => r.before === 0 && r.asleep === 'incapacitated' && r.bar === 'Wake Cora/action/null' && r.after === 0, 'the Wake button is there only while an ally sleeps');
  test(r, r => /Bram uses an action to shake Cora awake/.test(r.log) && r.awake === '' && r.act === true, 'it ends the sleep and costs the action');
  test(r, r => r.conc === 'Sleep' && !r.conc2 && /no creature is under Sleep any more/.test(r.log), 'with nobody left asleep the Couatl stops concentrating on Sleep');
  test(r, r => !/by hand/.test(r.hint) && /Wake button/.test(r.hint), 'the log no longer says to clear it by hand');
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 30, TT.bram); TT.rig(0.001); Monsters.use(c.id, 'Sleep', [TT.cora]); switchMember(TT.cora, true); Monsters.tick(TT.cora, 'end'); Monsters.tick(TT.cora, 'end'); TT.rig(null); switchMember(TT.bram, true);
    const c1 = TT.conds(TT.cora); Battle.turn().action = true; Battle.monsterAct('wake:' + TT.cora); const still = TT.conds(TT.cora); Battle.turn().action = false; Battle.monsterAct('wake:' + TT.cora); return { c1, still, c2: TT.conds(TT.cora) }; });
  test(r, r => r.c1 === 'unconscious,prone' && r.still === 'unconscious,prone' && r.c2 === 'prone', 'the Unconscious stage ends too; refused when the action is already used');
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 30, TT.bram); TT.rig(0.001); Monsters.use(c.id, 'Sleep', [TT.bram, TT.cora]); TT.rig(null); switchMember(TT.bram, true); Battle.monsterAct('wake:' + TT.cora); return { both: TT.conds(TT.cora), a: Battle.turn().action }; });
  test(r, r => r.both === 'incapacitated' && !r.a, 'a sleeper can\'t wake another sleeper');
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 30, TT.bram); TT.rig(0.001); Monsters.use(c.id, 'Sleep', [TT.bram, TT.cora]); TT.rig(null); switchMember(TT.bram, true); damagePlayer(1, 'a test'); const one = !!c.conc; Battle.monsterAct('wake:' + TT.cora); return { one, two: !!c.conc, b: TT.conds(TT.bram), c: TT.conds(TT.cora) }; });
  test(r, r => r.one && !r.two && r.b === '' && r.c === '', 'its Concentration holds while one hero still sleeps, and ends with the last');
  r = await ev(() => { TT.fight(['Couatl'], 30, TT.bram); TT.setHP(TT.cora, 0); const down = TT.bar().length; TT.setHP(TT.cora, 60); TT.set(TT.cora, () => setCondition('unconscious', true)); return { down, hand: TT.bar().length }; });
  test(r, r => r.down === 0 && r.hand === 0, 'no Wake for an ally at 0 HP or Unconscious from something else');
  r = await ev(() => { const [d] = TT.fight(['Brass Dragon Wyrmling'], 10, TT.bram); const m = TT.mark(); TT.rig(0.001); Monsters.use(d.id, 'Sleep Breath', [TT.cora]); switchMember(TT.cora, true); Monsters.tick(TT.cora, 'end'); Monsters.tick(TT.cora, 'end'); TT.rig(null); const asleep = TT.conds(TT.cora), log = TT.log(m); switchMember(TT.bram, true); const n = TT.bar().length; Battle.monsterAct('wake:' + TT.cora); return { n, log, asleep, c: TT.conds(TT.cora) }; });
  test(r, r => r.asleep === 'unconscious,prone' && r.n === 1 && r.c === 'prone' && !/by hand/.test(r.log), 'Sleep Breath has the same way out');
  // an Auto companion
  r = await ev(() => { const [c] = TT.fight(['Couatl'], 5, TT.bram); TT.sleep(TT.cora); switchMember(TT.bram, true); memberById(TT.bram).control = 'auto'; const m = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); memberById(TT.bram).control = 'player'; return { log: TT.log(m), c: TT.conds(TT.cora), act: Battle.turn().action, hp: c.hp }; });
  test(r, r => /Bram uses an action to shake Cora awake/.test(r.log) && r.c === '' && r.act && r.hp === 200, 'an Auto companion wakes the sleeper instead of attacking');
  // the grid map: 5 feet
  r = await ev(async () => {
    const [c] = TT.fight(['Couatl'], 30, TT.bram); const out = {}; if (!BattleMap.active()) BattleMap.toggle(); await settled(); Terrain.clear();
    const put = (id, x, y) => { BattleMap.state().tokens[String(id)] = { x, y }; }; put(TT.bram, 2, 5); put(TT.cora, 6, 5); put('e:' + c.id, 14, 5);
    TT.sleep(TT.cora); switchMember(TT.bram, true); out.why = (TT.bar()[0] || {}).why; Battle.monsterAct('wake:' + TT.cora); out.far = TT.conds(TT.cora); out.act = Battle.turn().action;
    memberById(TT.bram).control = 'auto'; const m = TT.mark(); autoPCTurn(); clearTimeout(autoTimer); memberById(TT.bram).control = 'player'; out.log = TT.log(m); out.gap = BattleMap.between(TT.bram, TT.cora); out.c = TT.conds(TT.cora); out.move = Battle.turn().move;
    TT.sleep(TT.cora); switchMember(TT.bram, true); put(TT.bram, 5, 5); Object.assign(Battle.turn(), { action: false }); delete c._atk; delete c.uses; out.near = (TT.bar()[0] || {}).why;
    BattleMap.toggle(); return out;
  });
  test(r, r => /20 ft away/.test(r.why) && r.far === 'incapacitated' && !r.act, 'on the map a sleeper 20 ft away can\'t be woken, and nothing is spent');
  test(r, r => /Bram moves 15 ft toward Cora/.test(r.log) && r.gap === 5 && r.c === '' && r.move === 15, 'an Auto companion walks there first');
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();