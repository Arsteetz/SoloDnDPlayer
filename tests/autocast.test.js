// Auto companions cast levelled spells (js/autocast.js). Run: node tests/autocast.test.js
//   1. a cleric: Healing Word for a companion who is down, then its weapon; Cure Wounds when Healing Word is not known
//   2. Bless in the first rounds, not later, not while concentrating      3. Spiritual Weapon, and its later attacks
//   4. a wizard: Fireball at two foes, a cantrip at one weak foe, Scorching Ray / Magic Missile at one strong foe
//   5. Hold Person on a strong Humanoid only      6. limits: no slots, Silence, one slot spell a turn, a Player character never
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, ab) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd8', autoHP: false,
      stats: { str: 14, dex: 12, con: 14, int: 16, wis: 16, cha: 10 }, saves: {}, spellAbility: ab, weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5, '')); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5, 'wis'), { keepShared: true }); await sync();
    addAlly(); applyCharData(TT.hero('Wil', 'Wizard', 5, 'int'), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora, TT.wil] = P.members.map(m => m.id);
    setControl(TT.cora, 'auto'); setControl(TT.wil, 'auto');
    TT.spells = names => { let id = 9000; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); return { id: ++id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 4 : 0; S.spellSlots[l].used = 0; } };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    // a fight with the given foes [name, hp]; the turn goes to member id, whose sheet is set by prep()
    TT.fight = (id, foes, prep, round) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; $('charTempHP').value = 0; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); });
      switchMember(id, true); if (prep) prep();
      const es = foes.map(f => TT.foe(f[0], f[1])); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; });
      startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 30; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true);
      if (round) S.combat.round = round; S.targetId = es[0] ? es[0].id : null; const t = Battle.turn(); t.action = false; t.bonus = false; t.slotSpell = false; t.attacks = 0;
      return es; };
    TT.turn = v => { const m0 = TT.mark(); TT.rig(v === undefined ? 0.6 : v); autoPCTurn(); clearTimeout(autoTimer); TT.rig(null); if (FX.flushAfter) FX.flushAfter(); return TT.log(m0); };
    TT.again = v => { const t = Battle.turn(); t.action = false; t.bonus = false; t.slotSpell = false; t.attacks = 0; t.move = 0; if (S.fx) S.fx.turn = {}; return TT.turn(v); };
    TT.down = id => { const d = memberById(id).data; d.hp = '0'; d.conditions = { unconscious: { source: 'damage' } }; d.deathSaves = { successes: 0, failures: 0 }; };
    TT.used = () => [1, 2, 3].map(l => S.spellSlots[l].used).join('');
    TT.mace = () => { S.weapons = [{ id: 77, name: 'Mace', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }]; };
  });

  // ---------- 1. healing ----------
  let r = await ev(() => {
    const out = {};
    TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Healing Word', 'Cure Wounds', 'Sacred Flame']); TT.mace(); }); TT.down(TT.bram);
    out.l = TT.turn(); out.bram = parseInt(memberById(TT.bram).data.hp); out.used = TT.used(); out.t = [Battle.turn().bonus, Battle.turn().action];
    TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Cure Wounds', 'Sacred Flame']); TT.mace(); }); memberById(TT.wil).data.hp = '10';
    out.l2 = TT.turn(); out.wil = parseInt(memberById(TT.wil).data.hp); out.used2 = TT.used();
    TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Healing Word', 'Cure Wounds', 'Sacred Flame']); TT.mace(); }); memberById(TT.wil).data.hp = '40';
    out.l3 = TT.turn(); out.used3 = TT.used();
    return out;
  });
  ok(/Bram is down/.test(r.l) && /casts Healing Word/.test(r.l) && r.bram > 0 && r.used === '100' && /Mace → Ogre/.test(r.l) && r.t.join() === 'true,true', 'a cleric heals a companion who is down with Healing Word (Bonus Action), then still attacks', [r.l, r.bram, r.used]);
  ok(/Wil is badly hurt/.test(r.l2) && /casts Cure Wounds/.test(r.l2) && r.wil > 10 && r.used2 === '100' && !/Mace → Ogre/.test(r.l2), 'without Healing Word it uses its action on Cure Wounds for a companion at 30% or less', [r.l2, r.wil]);
  ok(r.used3 === '000' && /Mace → Ogre/.test(r.l3) && !/Healing Word|Cure Wounds/.test(r.l3), 'nobody badly hurt: no slot is spent on healing', [r.l3, r.used3]);

  // ---------- 2. Bless ----------
  r = await ev(() => {
    const out = {};
    TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Bless', 'Sacred Flame']); TT.mace(); }, 1);
    out.l = TT.turn(); out.conc = S.concentration && S.concentration.spell; out.onMe = (S.effects || []).map(x => x.name).join(); out.onBram = (memberById(TT.bram).data.effects || []).map(x => x.name).join(); out.used = TT.used();
    out.l2 = TT.again(); out.used2 = TT.used();
    TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Bless', 'Sacred Flame']); TT.mace(); }, 4); out.l3 = TT.turn(); out.used3 = TT.used();
    TT.fight(TT.cora, [['Goblin Warrior', 10]], () => { TT.spells(['Bless', 'Sacred Flame']); TT.mace(); }, 1); out.l4 = TT.turn(); out.used4 = TT.used();
    return out;
  });
  ok(/casts Bless on the party/.test(r.l) && r.conc === 'Bless' && r.onMe === 'Bless' && r.onBram === 'Bless' && r.used === '100', 'round 1 of a real fight: Bless on the party', [r.l, r.conc, r.onBram]);
  ok(r.used2 === '100' && /Mace → Ogre/.test(r.l2), 'while concentrating on it, the next turn is a weapon attack', [r.l2, r.used2]);
  ok(r.used3 === '000' && r.used4 === '000' && /Mace/.test(r.l3) && /Mace/.test(r.l4), 'no Bless late in the fight or against one weak foe', [r.used3, r.used4]);

  // ---------- 3. Spiritual Weapon ----------
  r = await ev(() => {
    const out = {};
    const es = TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Spiritual Weapon', 'Sacred Flame']); TT.mace(); }, 3); es[0].dist = 5;
    const h0 = es[0].hp; out.l = TT.turn(0.9); out.conc = S.concentration && S.concentration.spell; out.used = TT.used(); out.dmg1 = h0 - es[0].hp;
    out.l2 = TT.again(0.9); out.used2 = TT.used();
    return out;
  });
  ok(/casts Spiritual Weapon at Ogre/.test(r.l) && r.conc === 'Spiritual Weapon' && r.used === '010' && /Mace → Ogre/.test(r.l), 'Spiritual Weapon on the Bonus Action, the weapon on the action', [r.l, r.used]);
  ok(/attacks Ogre with the Spiritual Weapon/.test(r.l2) && /attacks again/.test(r.l2) && r.used2 === '010' && /Mace → Ogre/.test(r.l2), 'on later turns the Spiritual Weapon attacks again without a slot', [r.l2, r.used2]);

  // ---------- 4. a wizard's damage ----------
  r = await ev(() => {
    const out = {}; const book = ['Fire Bolt', 'Magic Missile', 'Scorching Ray', 'Fireball'];
    let es = TT.fight(TT.wil, [['Ogre', 200], ['Ogre', 200], ['Ogre', 200]], () => { TT.spells(book); S.weapons = []; }, 3);
    out.l = TT.turn(0.3); out.used = TT.used(); out.hurt = es.map(e => 200 - e.hp);
    es = TT.fight(TT.wil, [['Ogre', 200]], () => { TT.spells(book); S.weapons = []; }, 3);
    out.l2 = TT.turn(0.6); out.used2 = TT.used();
    es = TT.fight(TT.wil, [['Goblin Warrior', 4]], () => { TT.spells(book); S.weapons = []; }, 3);
    out.l3 = TT.turn(0.6); out.used3 = TT.used();
    es = TT.fight(TT.wil, [['Ogre', 200]], () => { TT.spells(['Fire Bolt', 'Magic Missile']); S.weapons = []; }, 3);
    out.l4 = TT.turn(0.6); out.used4 = TT.used();
    return out;
  });
  ok(/casts Fireball at 3 foes/.test(r.l) && r.used === '001' && r.hurt.every(x => x > 0) && !/Fire Bolt/.test(r.l), 'three foes in reach: Fireball at all of them', [r.l.slice(0, 300), r.used, r.hurt]);
  ok(/casts Scorching Ray at Ogre/.test(r.l2) && r.used2 === '010', 'one strong foe: the single-target spell with the most damage (Scorching Ray), not Fireball', [r.l2.slice(0, 200), r.used2]);
  ok(r.used3 === '000' && /Fire Bolt/.test(r.l3), 'a foe the cantrip would finish gets the cantrip: no slot', [r.l3, r.used3]);
  ok(r.used4 === '000' && /Fire Bolt/.test(r.l4), 'a spell that does not clearly beat the cantrip is not worth a slot (Magic Missile against a level 5 Fire Bolt)', [r.l4.slice(0, 300), r.used4]);

  // ---------- 5. Hold Person ----------
  r = await ev(() => {
    const out = {};
    let es = TT.fight(TT.cora, [['Mage', 81]], () => { TT.spells(['Hold Person', 'Sacred Flame']); TT.mace(); }, 3);
    es[0].reacted = true;   // its Reaction (Counterspell) is spent: this case is about the choice to cast
    out.l = TT.turn(0.001); out.used = TT.used(); out.par = !!(es[0].conditions || {}).paralyzed; out.conc = S.concentration && S.concentration.spell;
    es = TT.fight(TT.cora, [['Mage', 81]], () => { TT.spells(['Hold Person', 'Sacred Flame']); TT.mace(); }, 3);
    out.lc = TT.turn(0.001); out.usedc = TT.used();
    es = TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Hold Person', 'Sacred Flame']); TT.mace(); }, 3);
    out.l2 = TT.turn(0.001); out.used2 = TT.used();
    return out;
  });
  ok(/casts Hold Person on Mage/.test(r.l) && r.used === '010' && r.par && r.conc === 'Hold Person', 'Hold Person on a strong Humanoid that is still fresh', [r.l, r.used, r.par]);
  ok(/casts \*?\*?Counterspell/.test(r.lc) && r.usedc === '000' && !/Action already used/.test(r.lc), 'a Mage counters it: no slot spent, and the wasted action is not tried again', [r.lc, r.usedc]);
  ok(r.used2 === '000' && !/Hold Person/.test(r.l2), 'not on a Giant: Hold Person only works on Humanoids', [r.l2, r.used2]);

  // ---------- 6. limits ----------
  r = await ev(() => {
    const out = {}; const book = ['Fire Bolt', 'Magic Missile', 'Scorching Ray', 'Fireball'];
    TT.fight(TT.wil, [['Ogre', 200], ['Ogre', 200]], () => { TT.spells(book); S.weapons = []; for (let l = 1; l <= 9; l++) S.spellSlots[l].used = S.spellSlots[l].max; }, 3);
    out.l = TT.turn(0.6); out.noSlots = /Fire Bolt/.test(out.l) && !/Fireball|Scorching|Magic Missile/.test(out.l);
    TT.fight(TT.wil, [['Ogre', 200], ['Ogre', 200]], () => { TT.spells(book); S.weapons = []; S.effects = [{ name: 'Silence', mods: { silenced: true }, source: TT.cora, conc: true, rounds: null }]; }, 3);
    out.l2 = TT.turn(0.6); out.used2 = TT.used(); out.lines2 = out.l2.split('\n').filter(x => /^🤖/.test(x)).length;
    TT.fight(TT.cora, [['Ogre', 200]], () => { TT.spells(['Healing Word', 'Guiding Bolt', 'Sacred Flame']); S.weapons = []; }, 3); TT.down(TT.bram);
    out.l3 = TT.turn(0.6); out.used3 = TT.used();
    setControl(TT.wil, 'player'); TT.fight(TT.wil, [['Ogre', 200], ['Ogre', 200]], () => { TT.spells(book); S.weapons = []; }, 3); out.l4 = TT.turn(0.6); out.used4 = TT.used(); setControl(TT.wil, 'auto');
    return out;
  });
  ok(r.noSlots, 'with no slots left it falls back on the cantrip', r.l.slice(0, 200));
  ok(r.used2 === '000' && !/casts (Fireball|Scorching Ray|Magic Missile)/.test(r.l2), 'in a Silence it casts nothing with a Verbal component and says nothing about trying', [r.l2, r.used2]);
  ok(/casts Healing Word/.test(r.l3) && r.used3 === '100' && /Sacred Flame/.test(r.l3) && !/Guiding Bolt/.test(r.l3), 'one spell with a slot each turn: after Healing Word the action is a cantrip', [r.l3, r.used3]);
  ok(r.used4 === '000' && r.l4 === '', 'a Player-controlled character is never played by the computer', [r.l4, r.used4]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
