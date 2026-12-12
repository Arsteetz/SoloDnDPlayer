// Falling damage and a poison's damage against a foe's stat-block lists, Wild Shape speeds on the battle map, the walking
// Speed while flying, and a companion's Counterspell DC. Run: node tests/fallresist.test.js [app folder]
//   1. falls (js/terrain.js): Resistance, Immunity, Vulnerability from the stat block (SRD and pack monsters); the hero unchanged
//   2. poisons (js/poisons.js): a pack monster's Poison Resistance, Poison Immunity and Poisoned immunity; hand-typed lists, effects, Resistance + Vulnerability,
//      Petrified; 1 damage halved to 0 reads "resists Poison"
//   3. Wild Shape (js/terrain.js, js/wildshape.js): the form's fly/swim speeds on the map; leaving a flying form in the air falls
//   4. the Fly spell: walking on the map stays at the walking Speed; Fly mode is 60 ft
//   5. Counterspell (js/counterspell.js): a companion's DC counts its Rod of the Pact Keeper
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  const asked = []; p.on('dialog', d => { asked.push(d.message()); d.accept(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 16, wis: 16, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(30000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await TT.sync();
    addAlly(); const cora = TT.hero('Cora', 'Wizard', 5); cora.spellAbility = 'int'; applyCharData(cora, { keepShared: true }); await TT.sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.seq = (list, rest) => { let k = 0; Math.random = () => (k < list.length ? list[k++] : rest); };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.give = (name, att, qty) => { $('newItemName').value = name; $('newItemQty').value = String(qty || 1); addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    // a pack ("sandbox") with test stat blocks built on SRD ones, found through SRDEngine.lookupMonster
    const sb = SRDEngine.MODULES.sandbox; TT.sbBest = sb.bestiary; sb.bestiary = (sb.bestiary || []).concat([
      { id: 'zt-stone', srd: 'goblin-warrior', overrides: { name: 'Test Stone', immune: ['bludgeoning'] } },
      { id: 'zt-clay', srd: 'goblin-warrior', overrides: { name: 'Test Clay', resist: ['bludgeoning'] } },
      { id: 'zt-golem', srd: 'goblin-warrior', overrides: { name: 'Test Golem', immune: ['poison'], conditionImmune: ['poisoned'] } },
      { id: 'zt-calm', srd: 'goblin-warrior', overrides: { name: 'Test Calm', conditionImmune: ['poisoned'] } },
      { id: 'zt-both', srd: 'goblin-warrior', overrides: { name: 'Test Both', resist: ['poison'], vuln: ['poison'] } }]);
  });

  // ---------- 1. falling ----------
  let r = await ev(async () => {
    const es = TT.fight(['Goblin Warrior', 'Goblin Warrior', 'Goblin Warrior', 'Goblin Warrior', 'Goblin Warrior', 'Skeleton'], 30); if (!BattleMap.on()) BattleMap.toggle(); await settled();
    es[1].monster = 'sandbox:zt-clay'; es[2].monster = 'zt-stone'; es[3].monster = 'awakened-tree'; es[4].immune = ['bludgeoning'];     // es[4]: a list typed by hand
    const st = BattleMap.state(), me = String(TT.bram); st.tokens[me] = { x: 2, y: 2 };
    es.forEach((e, i) => { st.tokens['e:' + e.id] = { x: 6 + 2 * i, y: 8, z: 30, flying: true }; });
    const out = { hp: [], prone: [], logs: [] };
    for (const e of es) { const h = e.hp, m = TT.mark(); TT.rig(0.999); Terrain.fall('e:' + e.id, 'test'); TT.rig(null); out.hp.push(h - e.hp); out.prone.push(!!(e.conditions || {}).prone); out.logs.push(TT.log(m).replace(/\n/g, ' // ').slice(0, 220)); }
    // the hero: 3d6 = 18 Bludgeoning, Prone (unchanged)
    st.tokens[me].z = 30; st.tokens[me].flying = true; $('charHP').value = 60; S.conditions = {};
    TT.rig(0.999); Terrain.fall(me, 'test'); TT.rig(null); out.pc = 60 - parseInt($('charHP').value); out.pcProne = !!S.conditions.prone; out.pcZ = st.tokens[me].z || 0;
    // with Situations missing, the fallback still reads the stat block
    const sit = window.Situations; window.Situations = undefined; out.fb = !Terrain.foeFall ? null : [Terrain.foeFall({ monster: 'sandbox:zt-clay', name: 'x', conditions: {} }, 18).amount, Terrain.foeFall({ monster: 'zt-stone', name: 'x', conditions: {} }, 18).amount, Terrain.foeFall({ name: 'x', conditions: {} }, 18).amount]; window.Situations = sit;
    endCombat(); return out; });
  ok(r.hp[0] === 18 && r.prone[0], 'a plain foe falling 30 ft takes 18 (3d6 all sixes) and is Prone', r);
  ok(r.hp[1] === 9 && /resists Bludgeoning \(18 becomes 9\)/.test(r.logs[1]), 'a pack monster resistant to Bludgeoning takes half', [r.hp[1], r.logs[1]]);
  ok(r.hp[2] === 0 && !r.prone[2] && /immune to Bludgeoning/.test(r.logs[2]), 'a pack monster immune to Bludgeoning takes none and is not Prone', [r.hp[2], r.logs[2]]);
  ok(r.hp[3] === 9, 'an SRD stat block (Awakened Tree) resistant to Bludgeoning takes half', [r.hp[3], r.logs[3]]);
  ok(r.hp[4] === 0, 'a hand-typed Bludgeoning immunity still counts', [r.hp[4], r.logs[4]]);
  ok(r.hp[5] === 36 && /vulnerable to Bludgeoning/.test(r.logs[5]), 'a Skeleton (vulnerable) takes double', [r.hp[5], r.logs[5]]);
  ok(r.pc === 18 && r.pcProne && r.pcZ === 0, 'the hero still takes the full fall and lands Prone', r);
  ok(JSON.stringify(r.fb) === '[9,0,18]', 'without js/situations.js the fall still uses the stat block', r.fb);

  // ---------- 2. poisons ----------
  r = await ev(() => {
    if (S.combat.active) endCombat(); S.enemies = []; switchMember(TT.bram, true);
    const out = {};
    const run = (slug, poison, set, face = 0.999) => { const e = TT.foe('Goblin Warrior', 100); if (slug) e.monster = slug; e.conditions = {}; if (set) set(e); TT.give(poison, false, 1);
      const m = TT.mark(); TT.seq([0.001], face); Poisons.use(poison.toLowerCase(), e.id); TT.rig(null); return { dmg: 100 - e.hp, poisoned: !!e.conditions.poisoned, log: TT.log(m).replace(/\n/g, ' // ').slice(0, 500) }; };
    out.plain = run('', "Assassin's Blood");                 // 1d12 = 12, Poisoned
    out.dwarf = run('skt:strike-dwarf', "Assassin's Blood"); // Storm King's Thunder Shield Dwarf: Poison Resistance from the pack override
    out.golem = run('zt-golem', "Assassin's Blood");         // immune to Poison damage and the Poisoned condition
    out.calm = run('zt-calm', "Assassin's Blood");           // immune to the condition only: the damage still lands
    out.srd = run('animated-armor', "Assassin's Blood");     // an SRD stat block, as before
    out.typed = run('', "Assassin's Blood", e => { e.resist = ['poison']; });                                          // a list typed by hand
    out.fxRes = run('', "Assassin's Blood", e => { e.effects = [{ name: 'Test Ward', mods: { resist: ['poison'] } }]; });   // an effect on the foe
    out.fxImm = run('', "Assassin's Blood", e => { e.effects = [{ name: 'Test Ward', mods: { immune: ['poison'] } }]; });
    out.both = run('zt-both', "Assassin's Blood");                                                                     // Resistance then Vulnerability: 12
    out.allRes = run('', "Assassin's Blood", e => { e.effects = [{ name: 'Potion of Invulnerability', mods: { resist: ['all'] } }]; });   // halved once, by damageEnemy
    // the Poisoned condition: a typed list (or text), an effect, Petrified; Charmed immunity doesn't count
    out.cond = [e => { e.conditionImmune = ['Poisoned']; }, e => { e.conditionImmune = 'charmed, poisoned'; }, e => { e.effects = [{ name: 'Test Ward', mods: { immune: ['poisoned'] } }]; }, e => { e.conditions.petrified = { source: 'test' }; }, e => { e.conditionImmune = ['charmed']; }].map(f => run('', "Assassin's Blood", f));
    // 1 damage: Resistance makes it 0
    const res = e => { e.resist = ['poison']; };
    out.one = run('', "Assassin's Blood", res, 0); out.oneImm = run('', "Assassin's Blood", e => { e.immune = ['poison']; }, 0);
    const e = TT.foe('Goblin Warrior', 100), parts = [], lines = []; res(e); S.fx.coats = { 77: { key: 'basic poison', shots: 1 } };
    TT.rig(0); Poisons.onHit({ id: 77, dmgType: 'Slashing' }, null, e, false, parts, lines); TT.rig(null); out.basic = [parts.length, lines.join()];
    // a Petrified hero
    S.conditions = { petrified: { source: 'test' } }; const m = TT.mark(); setCondition('poisoned', true); out.hero = [!!S.conditions.poisoned, TT.log(m)];
    S.conditions = {}; setCondition('poisoned', true); out.hero.push(!!S.conditions.poisoned); S.conditions = {};
    S.enemies = []; return out; });
  ok(r.cond.map(x => x.poisoned).join() === 'false,false,false,false,true' && r.cond.slice(0, 4).every(x => /immune to the Poisoned condition/.test(x.log)), 'Poisoned immunity from a typed list, typed text, an effect and Petrified; another condition does not count', r.cond);
  ok(r.cond[3].dmg === 6, 'a Petrified foe has Resistance to the Poison damage (2024), not Immunity', r.cond[3]);
  ok(r.one.dmg === 0 && /Goblin Warrior resists Poison: no damage/.test(r.one.log) && /Goblin Warrior is immune to Poison damage: no damage/.test(r.oneImm.log), '1 damage halved to 0: "resists Poison"; Immunity still reads "is immune to Poison damage"', [r.one.log, r.oneImm.log]);
  ok(r.basic[0] === 0 && r.basic[1] === 'Goblin Warrior resists Poison: the Basic Poison does nothing.', 'the same for Basic Poison (it said "is immune")', r.basic);
  ok(r.hero[0] === false && /Petrified gives immunity/.test(r.hero[1]) && r.hero[2] === true, "a Petrified hero can't be Poisoned", r.hero);
  ok(r.typed.dmg === 6 && r.typed.poisoned && /Resistance to Poison/.test(r.typed.log), 'a hand-typed Poison Resistance halves it', r.typed);
  ok(r.fxRes.dmg === 6 && r.fxImm.dmg === 0 && r.fxImm.poisoned && /immune to Poison damage/.test(r.fxImm.log), 'an effect giving Poison Resistance halves it; one giving Poison Immunity stops the damage (not the condition)', [r.fxRes, r.fxImm]);
  ok(r.both.dmg === 12 && /Resistance and Vulnerability to Poison/.test(r.both.log), 'Resistance and Vulnerability to Poison cancel out: 12', r.both);
  ok(r.allRes.dmg === 6, 'Resistance to all damage halves it once (6, not 3)', r.allRes);
  ok(r.plain.dmg === 12 && r.plain.poisoned, "a plain foe: Assassin's Blood deals 12 and Poisons", r.plain);
  ok(r.dwarf.dmg === 6 && r.dwarf.poisoned && /Resistance to Poison/.test(r.dwarf.log), "a pack monster's Poison Resistance (SKT Shield Dwarf) halves it", r.dwarf);
  ok(r.golem.dmg === 0 && !r.golem.poisoned && /immune to Poison damage/.test(r.golem.log) && /immune to the Poisoned condition/.test(r.golem.log), 'a pack monster immune to Poison damage and the Poisoned condition: nothing', r.golem);
  ok(r.calm.dmg === 12 && !r.calm.poisoned, 'immune to the Poisoned condition only: full damage, no condition', r.calm);
  ok(r.srd.dmg === 0 && !r.srd.poisoned, 'an SRD stat block (Animated Armor) is still immune', r.srd);

  // ---------- 3. Wild Shape speeds on the map ----------
  r = await ev(async () => {
    const hero = TT.hero('Wren', 'Druid', 8); hero.spellAbility = 'wis'; switchMember(TT.bram, true); applyCharData(hero); await TT.sync();
    const es = TT.fight(['Goblin Warrior'], 30); if (!BattleMap.on()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(), me = String(TT.bram); st.tokens[me] = { x: 2, y: 2 }; st.tokens['e:' + es[0].id] = { x: 14, y: 14 };
    const out = {};
    WildShape.enter('bat'); if (window.FX && FX.invalidate) FX.invalidate(); TT.fresh();
    out.box = $('charSpeed').value; out.sheet = FX.speed(); out.walkSp = FX.walkSpeed ? FX.walkSpeed() : null;
    Terrain.setMode('walk'); out.walk = Terrain.budget().total; Terrain.setMode('fly'); out.mode = Terrain.mode(); out.fly = Terrain.budget().total;
    out.head = (/Walk (\d+) ft.*Fly (\d+) ft/.exec(Terrain.headHTML().replace(/<[^>]+>/g, ' ')) || []).slice(1).join(',');
    // the Speed box edited by hand: the form's Fly Speed still counts
    $('charSpeed').value = '5ft'; out.edited = Terrain.speedsOf(me).fly; $('charSpeed').value = out.box;
    // another member in the form
    switchMember(TT.cora, true); out.other = Terrain.speedsOf(me).fly; switchMember(TT.bram, true); TT.fresh();
    // up in the air, then leaving the form: falls
    Terrain.setMode('fly'); S.turnUse.disengaged = true; Terrain.rise(1); Terrain.rise(1); out.z = st.tokens[me].z; out.moved = Battle.turn().move;
    const m = TT.mark(); TT.rig(0.001); WildShape.leave('test'); TT.rig(null); out.zAfter = st.tokens[me].z || 0; out.fell = /falls 10 ft/.test(TT.log(m)) && /no Fly Speed any more/.test(TT.log(m)); out.flyAfter = Terrain.speedsOf(me).fly;
    // a swimming form: swim speed on the map
    WildShape.enter('crocodile'); if (window.FX && FX.invalidate) FX.invalidate(); TT.fresh(); out.croc = [Terrain.speedsOf(me).swim, Terrain.left('swim'), Terrain.left('walk')]; WildShape.leave('test');
    endCombat(); return out; });
  ok(r.box === '5ft, fly 30' && r.sheet === 30 && r.walkSp === 5, 'Bat form: the sheet Speed still shows 30 (Battle view), the walking Speed is 5', r);
  ok(r.walk === 5 && r.mode === 'fly' && r.fly === 30 && r.head === '5,30', 'on the map: Walk 5 ft and Fly 30 ft (was Walk 30, Fly 55)', r);
  ok(r.edited === 30 && r.other === 30, "the form's Fly Speed counts even with the Speed box edited, and for a member not on screen", r);
  ok(r.z === 10 && r.moved === 10 && r.zAfter === 0 && r.fell && r.flyAfter === 0, 'leaving the flying form 10 ft up: the druid falls', r);
  ok(r.croc.join() === '30,30,20', 'Crocodile form: Swim 30 on the map, Walk 20', r.croc);

  // ---------- 4. the Fly spell: walking stays at the walking Speed ----------
  r = await ev(async () => {
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await TT.sync();
    const es = TT.fight(['Goblin Warrior'], 30); if (!BattleMap.on()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(), me = String(TT.bram); st.tokens[me] = { x: 2, y: 2 }; st.tokens['e:' + es[0].id] = { x: 14, y: 14 };
    S.concentration = { spell: 'Fly', rounds: 100 }; Spells.addEffect(P.activeId, { name: 'Fly', mods: { flySpeed: 60 }, source: P.activeId, conc: true, rounds: null }); if (window.FX && FX.invalidate) FX.invalidate(); TT.fresh();
    const out = { sheet: FX.speed(), battle: Battle.speedNow() };
    Terrain.setMode('walk'); out.walk = Terrain.budget().total; Terrain.setMode('fly'); out.fly = Terrain.budget().total; Terrain.setMode('jump'); out.mode = Terrain.mode();
    Terrain.setMode('walk'); Battle.turn().dashes = 1; out.dash = Terrain.budget().total; Battle.turn().dashes = 0;
    Spells.endConcentration('test'); out.after = [FX.speed(), Terrain.budget().total];
    endCombat(); return out; });
  ok(r.sheet === 60 && r.battle === 60, 'with Fly the sheet and Battle view Speed stay 60', r);
  ok(r.walk === 30 && r.fly === 60 && r.dash === 60, 'on the map walking is 30 ft (60 with a Dash), flying 60 ft', r);
  ok(r.after.join() === '30,30', 'after Fly ends: 30 everywhere', r.after);

  // ---------- 5. a companion's Counterspell DC ----------
  r = await ev(async () => {
    if (S.combat.active) endCombat();
    switchMember(TT.cora, true); $('spellAbility').value = 'int'; S.spells = [{ id: 9911, name: 'Counterspell', level: '3', prepared: true }];
    TT.give('Rod of the Pact Keeper +2', true); updateSpellStats(); const own = spellDC(); saveNow();
    switchMember(TT.bram, true);
    const es = TT.fight(['Mage'], 30, TT.bram); const e = es[0];
    const who = Counter.who(e).map(m => m.id);
    TT.rig(0.001); const m = TT.mark(); const countered = Counter.attempt(e, { spell: true, name: 'Fireball', level: 3 }); TT.rig(null);
    const log = TT.log(m); endCombat();
    return { own, who: who.includes(TT.cora), countered, dc: parseInt((/vs DC (\d+)/.exec(log) || [])[1]), log: log.slice(0, 300) };
  });
  ok(r.who && r.own === 8 + 3 + 3 + 2, 'Cora (Wizard 5, INT 16) with an attuned Rod of the Pact Keeper +2: spell save DC 16 on her sheet', r);
  ok(r.dc === r.own && /DC 16/.test(asked.join('\n')), 'her Counterspell from off screen uses the same DC 16 (was 14)', [r.dc, asked.slice(-1)[0]]);

  // ---------- 6. names with & < > " ' in the turn and initiative log lines (js/combat.js): escaped once, by logMsg ----------
  r = await ev(() => {
    if (S.combat.active) endCombat(); S.enemies = [];
    switchMember(TT.cora, true); const odd = `Cora & "Kit" <b>O'Neil</b>`; $('charName').value = odd; saveNow(); switchMember(TT.bram, true);
    const m = TT.mark(); TT.fight(['Goblin Warrior'], 30, TT.cora);
    const entries = [...$('log').children].slice(m), text = entries.map(x => x.textContent).join('\n'), html = entries.map(x => x.innerHTML).join('\n');
    endCombat(); switchMember(TT.cora, true); $('charName').value = 'Cora'; saveNow(); switchMember(TT.bram, true);
    return { init: text.includes(`• ${odd}: d20`) ? `• ${odd}` : (/• Cora[^•]*/.exec(text) || [''])[0], turn: ([...text.matchAll(/Round \d+: (.*)'s turn/g)].map(x => x[1]).find(n => /^Cora/.test(n)) || ''), amp: /&amp;amp;|&amp;quot;|&amp;lt;|&amp;#39;/.test(html), tag: entries.some(x => x.querySelector('b')), odd };
  });
  ok(r.init.startsWith(`• ${r.odd}`) && r.turn === r.odd, 'a name with & < > " \' shows as typed in the initiative and turn lines (no &amp;amp;)', r);
  ok(!r.amp && !r.tag, 'still escaped once: no double escapes and no HTML from the name', r);

  await ev(() => { SRDEngine.MODULES.sandbox.bestiary = TT.sbBest; });
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
