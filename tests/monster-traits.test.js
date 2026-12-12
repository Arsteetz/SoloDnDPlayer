// Base-game rules, batch 11: monster traits, reactions and hit riders (js/monsters.js, js/montraits.js). Run: node tests/monster-traits.test.js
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
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    const W = (id, name, dice, type, ab, range) => ({ id, name, ability: ab || 'str', dmgDice: dice, dmgType: type, isProf: true, range: range || 'melee' });
    const hero = (name, more) => Object.assign({ version: 3, name, level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '14', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 18, dex: 16, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [W(31, 'Greatsword', '2d6', 'Slashing'), W(36, 'Longbow', '1d8', 'Piercing', 'dex', 'ranged')], trackers: [] }, more || {});
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(hero('Kara')); addAlly(); applyCharData(hero('Bren'), { keepShared: true });
    [TT.kara, TT.bren] = P.members.map(m => m.id); switchMember(TT.kara, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; if (hp) e.hp = e.maxHp = hp; e.fearless = true; return e; };
    TT.fight = (foes) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); S.conditions = {}; S.effects = []; $('charHP').value = 60; $('charMaxHP').value = 60; S.fx = S.fx || {}; delete S.fx.drained; S.deathSaves = { successes: 0, failures: 0 }; });
      switchMember(TT.kara, true);
      const es = foes.map(f => TT.foe(...[].concat(f))); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 5; });
      TT.to(TT.kara); S.targetId = es[0].id; return es; };
    TT.to = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (isMemberId(id) && P.activeId !== id) switchMember(id, true); };
  });
  const run = async (name, f) => { try { return await ev(f); } catch (e) { ok(false, name + ' threw', e.message); return {}; } };

  // ---------- Undead Fortitude ----------
  let r = await run('fortitude', async () => {
    const [z] = TT.fight([['Zombie', 15]]); z.hp = 5; TT.rig(0.99); let m0 = TT.mark();
    logMsg(damageEnemy(z, 7)); const out = { saved: z.hp, log: TT.log(m0) };
    z.hp = 5; m0 = TT.mark(); logMsg(damageEnemyTyped(z, 7, 'radiant')); out.radiant = z.hp; out.rlog = TT.log(m0);
    z.hp = 5; SpellFX.hitParts(z, true, { ranged: false }); logMsg(damageEnemy(z, 7)); out.crit = z.hp;
    await wait(5); z.hp = 5; TT.rig(0.01); logMsg(damageEnemy(z, 7)); out.failed = z.hp; TT.rig(null);
    return out; });
  ok(r.saved === 1 && /Undead Fortitude/.test(r.log) && /DC 12/.test(r.log), 'Undead Fortitude: a made CON save (DC 5 + 7) keeps the zombie at 1 HP', r.log);
  ok(r.radiant === 0 && /Radiant/.test(r.rlog || ''), 'Undead Fortitude: no save against Radiant damage', r.rlog);
  ok(r.crit === 0, 'Undead Fortitude: no save against a Critical Hit', r.crit);
  ok(r.failed === 0, 'Undead Fortitude: a failed save drops it', r.failed);

  // ---------- damage absorption ----------
  r = await run('absorb', () => {
    const [ig, cg, fg] = TT.fight([['Iron Golem', 200], ['Clay Golem', 120], ['Flesh Golem', 120]]); ig.hp = 100; cg.hp = 50; fg.hp = 50;
    const m0 = TT.mark(); logMsg(damageEnemyTyped(ig, 20, 'fire')); logMsg(damageEnemyTyped(cg, 10, { acid: 10, slashing: 6 })); logMsg(damageEnemyTyped(fg, 12, 'lightning'));
    return { ig: ig.hp, cg: cg.hp, fg: fg.hp, log: TT.log(m0) }; });
  ok(r.ig === 120 && /Fire Absorption/.test(r.log), 'Fire Absorption: 20 fire heals the iron golem by 20', r);
  ok(r.cg < 60 && r.cg >= 50 + 10 - 6 - 1 && /Acid Absorption/.test(r.log), 'Acid Absorption: the acid part heals, the slashing part still hurts', r.cg);
  ok(r.fg === 62, 'Lightning Absorption: the flesh golem heals 12', r.fg);

  // ---------- Flyby, Agile: no Opportunity Attacks ----------
  r = await run('flyby', () => { const [g, d, o] = TT.fight(['Gargoyle', 'Deer', 'Ogre']); return { g: Reactions.threats('e:' + g.id).length, d: Reactions.threats('e:' + d.id).length, o: Reactions.threats('e:' + o.id).length }; });
  ok(r.g === 0 && r.d === 0 && r.o > 0, 'Flyby (gargoyle) and Agile (deer) provoke no Opportunity Attacks; an ogre does', r);

  // ---------- Aura of Authority, Bloodied Frenzy ----------
  r = await run('authority', () => {
    const [cap, war, bers] = TT.fight(['Hobgoblin Captain', 'Hobgoblin Warrior', 'Berserker']);
    const out = { atk: Monsters.attackMods(war, war.attacks[0], TT.kara).adv, save: Monsters.saveAdv(war), bers0: Monsters.saveAdv(bers) };
    setEnemyCondition(cap.id, 'stunned', true); out.after = Monsters.attackMods(war, war.attacks[0], TT.kara).adv.filter(x => /Authority/.test(x)); out.saveAfter = Monsters.saveAdv(war);
    const [b2] = TT.fight(['Berserker']); out.bers0 = Monsters.saveAdv(b2); b2.hp = 10; out.bers = Monsters.saveAdv(b2);
    TT.rig(0.4); out.line = Spells.enemySave(b2, 'wis', 10, 'effect').line; TT.rig(null);
    return out; });
  ok(r.atk.some(x => /Aura of Authority/.test(x)) && r.save.some(x => /Aura of Authority/.test(x)), 'Aura of Authority: allies get Advantage on attacks and saves', r);
  ok(!r.after.length && !r.saveAfter.length, 'Aura of Authority: not while the captain is Incapacitated', r.after);
  ok(!r.bers0.length && r.bers.some(x => /Bloodied Frenzy/.test(x)) && /Advantage: Bloodied Frenzy/.test(r.line || ''), 'Bloodied Frenzy: Advantage on saves only while Bloodied', r);

  // ---------- Berserk ----------
  r = await run('berserk', () => {
    const [g] = TT.fight([['Clay Golem', 120]]); g.hp = 40; g.dist = 5; TT.rig(0.99); const m0 = TT.mark(); Monsters.tick(g.id, 'start'); TT.rig(null);
    S.enemies.forEach(e => { e.dist = 5; }); const all = P.members.slice(); const before = Grapple.targetsFor(g, all).length;
    return { b: !!g.berserk, log: TT.log(m0), before, card: Monsters.cardHTML ? /Berserk/.test(Monsters.cardHTML(g) || '') : null }; });
  ok(r.b && /goes berserk/.test(r.log), 'Berserk: a 6 at the start of a Bloodied turn sends the clay golem berserk', r.log);
  ok(r.before === 1, 'Berserk: it goes for one (the nearest) hero', r.before);

  // ---------- Corrosive Form, Split ----------
  r = await run('pudding', async () => {
    const [pd] = TT.fight([['Black Pudding', 68]]); TT.rig(0.95); const m0 = TT.mark(); const hp0 = parseInt($('charHP').value);
    rollAttack(31); TT.rig(null); await wait(30);
    return { hp0, hp: parseInt($('charHP').value), n: S.enemies.length, hps: S.enemies.map(e => [e.name, e.hp, e.maxHp, e.sizeNow]), order: S.combat.order.length, log: TT.log(m0) }; });
  ok(r.hp < r.hp0 && /Corrosive Form/.test(r.log), 'Corrosive Form: a melee hit on the pudding burns the attacker with acid', r.log && r.log.slice(-400));
  ok(r.n === 2 && r.hps[0][1] === r.hps[1][1] && r.hps[1][3] === 'Medium' && /splits/.test(r.log), 'Split: slashing damage splits the pudding into two Medium puddings with half the HP', r.hps);
  ok(r.order === 4, 'Split: the new pudding joins the Initiative order', r.order);

  // ---------- Deflect Missile ----------
  r = await run('deflect', async () => {
    const [g] = TT.fight([['Stone Giant', 126]]); TT.rig(0.99); const m0 = TT.mark(); const hp0 = g.hp, me0 = parseInt($('charHP').value);
    SpellFX.hitParts(g, false, { ranged: true }); logMsg(damageEnemyTyped(g, 12, 'piercing')); await wait(30);
    const out = { cut: hp0 - g.hp, log: TT.log(m0), reacted: g.reacted, spent: (g.uses || {})['Deflect Missile'], me: parseInt($('charHP').value), me0 };
    TT.rig(null); return out; });
  ok(r.cut === 0 && /Deflect Missile/.test(r.log) && r.reacted && r.spent === 'spent', 'Deflect Missile: 1d10 + 6 off a ranged hit, its Reaction and recharge spent', r);
  ok(/turns the missile back/.test(r.log) && /Dexterity save/i.test(r.log), 'Deflect Missile: reduced to 0, the force goes back at the attacker (DEX save)', r.log && r.log.slice(-300));

  // ---------- Redirect Attack ----------
  r = await run('redirect', () => {
    const [boss, gob] = TT.fight(['Goblin Boss', ['Goblin Warrior', 100]]); S.targetId = boss.id; TT.rig(0.5); const m0 = TT.mark(); rollAttack(31); TT.rig(null);
    return { t: S.targetId === gob.id, log: TT.log(m0), reacted: boss.reacted }; });
  ok(r.t && r.reacted && /Redirect Attack/.test(r.log), 'Redirect Attack: the goblin boss swaps with an ally, who becomes the target', r.log && r.log.slice(0, 300));

  // ---------- Burst of Ingenuity ----------
  r = await run('burst', () => { const [s, o] = TT.fight(['Sphinx of Wonder', 'Ogre']); const a = Monsters.burst(o, 2); const b2 = Monsters.burst(o, 3); s.reacted = false; const c = Monsters.burst(s, 1); s.reacted = false; const d = Monsters.burst(s, 1); return { a, b2, c, d }; });
  ok(/Burst of Ingenuity/.test(r.a) && !r.b2 && /Burst of Ingenuity/.test(r.c) && !r.d, 'Burst of Ingenuity: +2 turns a save that missed by 2 into a success, twice a day', r);

  // ---------- Unnerving Gaze (a reaction at the start of a hero's turn) ----------
  r = await run('gaze', () => {
    const [d] = TT.fight(['Chain Devil']); d.dist = 20; d.reacted = false; d.immuneTo = {}; S.conditions = {}; TT.rig(0.01); const m0 = TT.mark(); Monsters.tick(TT.kara, 'start'); TT.rig(null);
    const out = { fr: !!(S.conditions.frightened), log: TT.log(m0), reacted: d.reacted };
    Monsters.tick(TT.kara, 'end'); out.after = !!(S.conditions.frightened); return out; });
  ok(r.fr && r.reacted && /Unnerving Gaze/.test(r.log), 'Unnerving Gaze: a failed WIS save at the start of the turn: Frightened, the devil\'s Reaction spent', r.log);
  ok(!r.after, 'Unnerving Gaze: the Frightened condition ends with that turn', r.after);

  // ---------- Life Drain: the Hit Point maximum ----------
  r = await run('drain', () => {
    const [w] = TT.fight(['Wight']); TT.rig(0.01); const m0 = TT.mark(); Monsters.use(w.id, 'Life Drain', [TT.kara]); TT.rig(null);
    const out = { max: parseInt($('charMaxHP').value), hp: parseInt($('charHP').value), log: TT.log(m0), drained: S.fx.drained };
    endCombat(); takeLongRest(); out.after = parseInt($('charMaxHP').value); out.hpAfter = parseInt($('charHP').value); return out; });
  ok(r.max === 60 - r.drained && r.drained > 0 && r.hp === r.max && /Hit Point maximum drops/.test(r.log) && !/by hand:[^\n]*Hit Point maximum/.test(r.log), 'Life Drain: the maximum drops by the necrotic damage taken, not left "by hand"', r);
  ok(r.after === 60 && r.hpAfter === 60, 'Life Drain: a Long Rest brings the maximum back', r);
  r = await run('drain-auto', () => {
    const [w] = TT.fight(['Wight']); S.autoHP = true; applyAutoHP(true); refreshSheet(); const max0 = parseInt($('charMaxHP').value); $('charHP').value = max0;
    TT.rig(0.01); Monsters.use(w.id, 'Life Drain', [TT.kara]); TT.rig(null); refreshSheet(); applyAutoHP();
    const out = { max0, max: parseInt($('charMaxHP').value), hp: parseInt($('charHP').value), drained: S.fx.drained };
    endCombat(); takeLongRest(); refreshSheet(); out.after = parseInt($('charMaxHP').value); S.autoHP = false; return out; });
  ok(r.drained > 0 && r.max === r.max0 - r.drained && r.hp === r.max && r.after === r.max0, 'Life Drain: an automatic Max HP keeps the drain until the Long Rest', r);

  // ---------- Repulsion Breath: a push ----------
  r = await run('push', () => {
    const [d] = TT.fight(['Bronze Dragon Wyrmling']); d.dist = 10; TT.rig(0.01); const m0 = TT.mark(); Monsters.use(d.id, 'Repulsion Breath', [TT.kara]); TT.rig(null);
    return { dist: d.dist, prone: !!S.conditions.prone, log: TT.log(m0) }; });
  ok(r.dist === 40 && r.prone && /pushed \*\*30 ft\*\*|pushed 30 ft/.test(r.log) && !/by hand/.test(r.log), 'Repulsion Breath: pushed 30 ft and Prone, nothing left "by hand"', r);

  // ---------- Barbed Hide ----------
  r = await run('barbed', () => {
    const [d] = TT.fight(['Barbed Devil']); S.conditions.grappled = { source: d.id, mon: { src: d.id, srcName: d.name, by: 'Claws', link: null } }; const hp0 = parseInt($('charHP').value);
    const m0 = TT.mark(); Monsters.tick(d.id, 'start'); return { hp0, hp: parseInt($('charHP').value), log: TT.log(m0) }; });
  ok(r.hp < r.hp0 && /Barbed Hide/.test(r.log), 'Barbed Hide: a hero it grapples takes 1d10 piercing at the start of its turn', r.log);

  // ---------- an attack's push (Hammer Throw) and a drain that heals the vampire (Bite) ----------
  r = await run('hammer', () => {
    const [g] = TT.fight([['Fire Giant', 300]]); g.dist = 60; $('charHP').value = 300; $('charMaxHP').value = 300; const i = g.attacks.findIndex(a => /Hammer Throw/.test(a.name));
    TT.rig(0.97); const m0 = TT.mark(); enemyAttack(g.id, i, TT.kara); TT.rig(null);
    const out = { i, dist: g.dist, log: TT.log(m0) };
    const [v] = TT.fight(['Vampire']); v.hp = 100; S.conditions.grappled = { source: v.id, mon: { src: v.id, srcName: v.name, by: 'Grab' } }; $('charHP').value = 300; $('charMaxHP').value = 300;
    TT.rig(0.01); const m1 = TT.mark(); Monsters.use(v.id, 'Bite', [TT.kara]); TT.rig(null);
    out.vhp = v.hp; out.max = parseInt($('charMaxHP').value); out.vlog = TT.log(m1); return out; });
  ok(r.i >= 0 && r.dist === 75 && /pushed \*\*15 ft\*\*|pushed 15 ft/.test(r.log) && /by hand:.*Disadvantage/.test(r.log) && !/by hand:[^\n]*pushed/.test(r.log), 'Hammer Throw: the hit pushes 15 ft; only the Disadvantage stays "by hand"', r.log);
  ok(r.max < 300 && r.vhp === 100 + (300 - r.max) && /regains/.test(r.vlog || ''), "Vampire's Bite: the maximum drops by the necrotic damage and the vampire regains as much", r);

  // ================= batch 12 =================
  // ---------- later damage: Acid Arrow ----------
  r = await run('acid arrow', () => {
    const [d] = TT.fight([['Adult Black Dragon', 400]]); d.dist = 30; $('charHP').value = 300; $('charMaxHP').value = 300;
    TT.rig(0.97); const m0 = TT.mark(); Monsters.use(d.id, 'Acid Arrow', [TT.kara]); TT.rig(null);
    const out = { later: (d.later || []).length, log: TT.log(m0) }; const hp1 = parseInt($('charHP').value);
    Monsters.tick(TT.kara, 'end'); out.skip = parseInt($('charHP').value) === hp1; const m1 = TT.mark(); Monsters.tick(TT.kara, 'end'); out.hp2 = parseInt($('charHP').value); out.hp1 = hp1; out.log2 = TT.log(m1); out.left = (d.later || []).length;
    return out; });
  ok(r.later === 1 && /at the end of their next turn/.test(r.log) && !/by hand:[^\n]*end of its next turn/.test(r.log), "Acid Arrow: a hit leaves 2d4+ Acid for the end of the target's next turn", r.log);
  ok(r.skip && r.hp2 < r.hp1 && /Acid Arrow/.test(r.log2) && r.left === 0, 'Acid Arrow: cast on the hero\'s own turn, it lands at the end of their next turn, once', r);

  // ---------- lasting areas: Spirit Guardians (around the caster), Moonbeam (where it was cast) ----------
  r = await run('zones', () => {
    const [pr] = TT.fight([['Priest', 200]]); pr.dist = 10; $('charHP').value = 300; $('charMaxHP').value = 300;
    TT.rig(0.01); Monsters.use(pr.id, 'Spirit Guardians', [TT.kara]); TT.rig(null);
    const out = { zone: pr.conc && pr.conc.zone && pr.conc.zone.radius };
    let hp = parseInt($('charHP').value); TT.rig(0.01); let m0 = TT.mark(); Monsters.tick(TT.kara, 'end'); TT.rig(null); out.near = parseInt($('charHP').value) < hp; out.log = TT.log(m0);
    pr.dist = 30; hp = parseInt($('charHP').value); Monsters.tick(TT.kara, 'end'); out.far = parseInt($('charHP').value) === hp;
    const [dr] = TT.fight([['Druid', 200]]); dr.dist = 30; $('charHP').value = 300; $('charMaxHP').value = 300;
    TT.rig(0.01); Monsters.use(dr.id, 'Moonbeam', [TT.kara]); TT.rig(null);
    out.inside = dr.conc && dr.conc.zone && dr.conc.zone.inside.slice(); out.chip = /Moonbeam ✕/.test(Monsters.cardHTML ? Monsters.cardHTML(dr) || '' : '');
    hp = parseInt($('charHP').value); TT.rig(0.01); Monsters.tick(TT.kara, 'end'); TT.rig(null); out.moon = parseInt($('charHP').value) < hp;
    Monsters.leaveZone(dr.id, TT.kara); hp = parseInt($('charHP').value); Monsters.tick(TT.kara, 'end'); out.left = parseInt($('charHP').value) === hp;
    return out; });
  ok(r.zone === 15 && r.near && /ends their turn in Priest's Spirit Guardians/.test(r.log) && r.far, 'Spirit Guardians: a hero within 15 ft at the end of their turn saves again; farther away, nothing', r);
  ok(r.inside && r.inside.length === 1 && r.moon && r.left, 'Moonbeam: the hero it caught takes it again until they leave it (✕)', r);

  // ---------- a foe's Counterspell; a hero countering a Legendary Action spell ----------
  r = await run('counter', () => {
    const [l] = TT.fight([['Lich', 300]]); l.dist = 30;
    S.spells = [{ id: 970, name: 'Magic Missile', level: '1', slug: 'magic-missile', prepared: true }]; S.spellSlots[1] = { max: 2, used: 0 }; TT.fresh && TT.fresh();
    const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, slotSpell: false });
    TT.rig(0.01); const m0 = TT.mark(); const res = castSpell(970, { targets: [l.id] }); TT.rig(null);
    const out = { res, used: S.spellSlots[1].used, reacted: l.reacted, action: Battle.turn().action, log: TT.log(m0) };
    const [rd] = TT.fight([['Adult Red Dragon', 400]]); rd.dist = 30; rd.uses = Object.assign({}, rd.uses, { 'Legendary Resistance': 3 });
    switchMember(TT.bren, true); S.spells = [{ id: 971, name: 'Counterspell', level: '3', slug: 'counterspell', prepared: true }]; S.spellSlots[3] = { max: 2, used: 0 }; P.members.find(m => m.id === TT.bren).control = 'auto'; switchMember(TT.kara, true);
    const idx = SRDEngine.MONSTERS['adult-red-dragon'].legendaryActions.findIndex(a => a.name === 'Fiery Rays');
    TT.rig(0.01); const m1 = TT.mark(); Monsters.legendary(rd.id, idx, [TT.kara]); TT.rig(null); out.leg = TT.log(m1);
    P.members.find(m => m.id === TT.bren).control = 'player'; return out; });
  ok(r.res === false && r.used === 0 && r.reacted && /Counterspell/.test(r.log) && /dissipates/.test(r.log), "Lich's Counterspell: the hero's spell fails and the slot is kept", r);
  ok(r.action === true, 'Lich\'s Counterspell: the hero\'s action is still spent', r.action);
  ok(/Counterspell/.test(r.leg) && /Fiery Rays|Scorching Ray/.test(r.leg) && /dissipates/.test(r.leg), "A hero's Counterspell stops a spell cast as a Legendary Action", r.leg && r.leg.slice(0, 400));

  // ---------- swallowed ----------
  r = await run('swallow', () => {
    const [w] = TT.fight([['Purple Worm', 400]]); w.dist = 5; $('charHP').value = 300; $('charMaxHP').value = 300;
    S.conditions.grappled = { source: w.id, mon: { src: w.id, srcName: w.name, by: 'Bite', escapeDC: 19 } };
    TT.rig(0.01); const m0 = TT.mark(); Monsters.use(w.id, 'Swallow', [TT.kara]); TT.rig(null);
    const out = { bl: isOn(S.conditions.blinded), re: isOn(S.conditions.restrained), gr: isOn(S.conditions.grappled), ids: (w.swallow || {}).ids, log: TT.log(m0) };
    const hp = parseInt($('charHP').value); const m1 = TT.mark(); Monsters.tick(w.id, 'start'); out.acid = hp - parseInt($('charHP').value); out.alog = TT.log(m1);
    TT.to(TT.kara); damageEnemy(w, 35); TT.rig(0.01); const m2 = TT.mark(); Monsters.tick(TT.kara, 'end'); TT.rig(null);
    out.out = !isOn(S.conditions.restrained) && !isOn(S.conditions.blinded) && isOn(S.conditions.prone); out.rlog = TT.log(m2); return out; });
  ok(r.bl && r.re && !r.gr && r.ids && r.ids.length === 1 && !/by hand:[^\n]*swallow/i.test(r.log), 'Swallow: a failed save leaves the hero Blinded and Restrained inside, the grapple over', r);
  ok(r.acid > 0 && /digested/.test(r.alog), 'Swallow: acid at the start of the worm\'s turn', r.alog);
  ok(r.out && /regurgitates/.test(r.rlog), 'Swallow: 30+ damage from inside and a failed CON save spit the hero out Prone', r.rlog);

  // ---------- summons: Command, or the Dodge action ----------
  r = await run('command', () => {
    if (S.combat.active) endCombat(); switchMember(TT.kara, true);
    const z = Summons.summon('Animate Dead', { slug: 'zombie', n: 1 }, { slot: 3, owner: TT.kara, atk: 5, dc: 13, mod: 3 })[0];
    const es = TT.fight(['Ogre']); z.control = 'auto'; const ex = FX.extraActions().find(x => x.id === 'fx:Command summons');
    TT.to(z.id); const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, dodging: false }); const m0 = TT.mark(); clearTimeout(autoTimer); autoPCTurn(); clearTimeout(autoTimer);
    const out = { btn: !!ex, dodge: !!Battle.turn().dodging, log: TT.log(m0) };
    switchMember(TT.kara, true); Summons.command(); TT.to(TT.kara); TT.to(z.id); Object.assign(Battle.turn(), { action: false, bonus: false, dodging: false }); const m1 = TT.mark(); TT.rig(0.6); autoPCTurn(); TT.rig(null); clearTimeout(autoTimer);
    out.log2 = TT.log(m1); out.cmd = z.summon.cmd; switchMember(TT.kara, true); Summons.dismiss(z.id, 'test'); return out; });
  ok(r.btn && r.dodge && /no command/.test(r.log), 'Animate Dead: an uncommanded zombie takes the Dodge action', r);
  ok(!/no command/.test(r.log2 || '') && /Ogre|attack|Slam/i.test(r.log2 || '') && !r.cmd, 'Animate Dead: after the Bonus Action command it attacks (the command is used up)', r.log2 && r.log2.slice(0, 300));

  // ---------- an independent mount ----------
  r = await run('mount', () => {
    if (S.combat.active) endCombat(); switchMember(TT.kara, true); Gear.gain(20000); const h = Mounts.buy('riding-horse', true);
    const hid = String(h.id || h); Mounts.mount(hid); Mounts.setIndependent(hid, true);
    const es = TT.fight(['Ogre']); const ord = S.combat.order.map(o => String(o.id)), ri = ord.indexOf(String(TT.kara)), mi = ord.indexOf(hid);
    const out = { free: Mounts.independent(hid), speed: Mounts.rideSpeed(), ownTurn: S.combat.order.find(o => String(o.id) === hid).init !== S.combat.order.find(o => String(o.id) === String(TT.kara)).init || mi !== ri + 1 };
    const ex = FX.extraActions().map(x => x.name); out.noDash = !ex.includes('🐎 Dash'); out.ctl = ex.some(n => /Control/.test(n));
    Mounts.setIndependent(hid, false); out.back = Mounts.rideSpeed() > 0; Mounts.dismount({ rider: String(TT.kara), free: true }); endCombat(); Summons.dismiss(hid, 'test'); return out; });
  ok(r.free && r.speed === 0 && r.noDash && r.ctl && r.back, 'Independent mount: the rider moves only with it, no mount actions on the rider\'s turn, and it can be controlled again', r);

  await ev(() => { TT.rig(null); if (S.combat.active) endCombat(); });
  const bad = errs.filter(e => !/favicon|ERR_FILE_NOT_FOUND|net::/.test(e));
  ok(!bad.length, 'no page errors', bad.slice(0, 5));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
