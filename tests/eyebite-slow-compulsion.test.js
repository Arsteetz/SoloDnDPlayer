// Eyebite's later Magic action at a party member, Slow's 25% failure of a slowed caster's Somatic spell, Compulsion's repeated save
// after the move (SRD 5.2.1; js/spellrules.js, js/spellcast.js, js/monsters.js).
// Run: node tests/eyebite-slow-compulsion.test.js [folder of another copy of the app]
//   The Concentration ending takes it all off; foes are still the default target (js/spellrules.js, js/areas.js, js/battle.js)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, race) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: race || 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 16, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = pick => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); const want = pick && any.find(x => x.textContent.includes(pick)); if (want || any.length) (want || any[any.length - 1]).click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Wizard', 17), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.reaction = false; t.attacks = 0; t.move = 0; t.dashes = 0; t.slotSpell = false; if (S.fx) { S.fx.turn = {}; S.fx.reactionUsed = false; } };
    TT.data = id => String(id) === String(P.activeId) ? S : memberById(id).data;
    TT.conds = id => Object.keys(TT.data(id).conditions || {}).sort().join();
    TT.hp = id => parseInt(String(id) === String(P.activeId) ? $('charHP').value : memberById(id).data.hp);
    TT.holds = id => (TT.data(id).effects || []).filter(x => x.hold).map(x => x.name).join();
    TT.cur = () => String((S.combat.order[S.combat.turn] || {}).id);
    // an Ogre fight on Cora's turn, everyone at full Hit Points with nothing on them
    TT.fight = () => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { m.control = 'player'; switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); });
      switchMember(TT.cora, true);
      const es = [0, 1].map(() => { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 900; e.fearless = true; e.dist = 30; return e; });
      TT.rig(null); startCombat(); clearTimeout(autoTimer);
      for (let k = 0; k < 12 && TT.cur() !== String(TT.cora); k++) { nextTurn(); clearTimeout(autoTimer); }
      if (P.activeId !== TT.cora) switchMember(TT.cora, true); S.targetId = es[0].id; TT.fresh(); return es;
    };
    // turns go by until `id`'s turn ends; v: Math.random meanwhile (0: every d20 a 1, 0.99: a 20)
    TT.endTurnOf = async (id, v) => {
      for (let k = 0; k < 12 && TT.cur() !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      TT.rig(v); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await settled();
    };
    TT.spells = names => { let id = 9100; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 4, used: 0 }; $('spellAbility').value = 'int'; };
    TT.card = id => document.querySelector(`.bt-pc[data-member="${id}"]`);
    // Cora casts `nm` at Bram, picked on his card; v: the dice meanwhile; pick: the button to press in a window (Eyebite)
    TT.castAt = async (nm, v, pick) => {
      switchMember(TT.cora, true); TT.fresh(); Battle.disarm(); Battle.castUI(TT.ids[nm]); await settled();
      const m0 = TT.mark(), t = TT.answer(pick); TT.rig(v); TT.card(TT.bram).click(); await settled(); if (Battle.armed) { Battle.castPicked(); await settled(); }
      await settled(); TT.rig(null); clearInterval(t); return TT.log(m0);
    };
    TT.ALL = ['Sleep', 'Weird', 'Slow', 'Hideous Laughter', 'Eyebite', 'Divine Word', 'Hold Person', 'Bless'];
  });
  await ev(() => {
    TT.ALL = TT.ALL.concat(['Compulsion', 'Magic Missile', 'Healing Word']);
    TT.turnOf = id => { for (let k = 0; k < 12 && TT.cur() !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (P.activeId !== String(id)) switchMember(String(id), true); TT.fresh(); };
    TT.extra = id => { const a = FX.extraActions().find(x => x.id === id); return a ? a : null; };
  });

  // ---------- 1: Eyebite's later Magic action at a party member ----------
  let r = await ev(async () => {
    const out = {}; const es = TT.fight(); TT.spells(TT.ALL);
    const t = TT.answer('Sickened'); TT.rig(0.99); castSpell(TT.ids.Eyebite, { targets: [es[0].id] }); await settled(); TT.rig(null);
    out.btn = !!TT.extra(`fx:Eyebite:${TT.bram}`) && !TT.extra(`fx:Eyebite:${TT.cora}`);
    // Bram makes the save: he can't be targeted again by this casting
    TT.fresh(); let m0 = TT.mark(); TT.rig(0.99); Battle.extra(`fx:Eyebite:${TT.bram}`); await settled(); TT.rig(null);
    out.saved = [TT.log(m0), TT.conds(TT.bram), !!TT.extra(`fx:Eyebite:${TT.bram}`), Battle.turn().action];
    // a new casting; this time he fails: the effect is asked (Sickened), then no button for him while it lasts
    TT.fight(); TT.spells(TT.ALL); TT.rig(0.99); castSpell(TT.ids.Eyebite, { targets: [S.enemies[0].id] }); await settled(); TT.rig(null);
    TT.turnOf(TT.cora); m0 = TT.mark(); TT.rig(0); Battle.extra(`fx:Eyebite:${TT.bram}`); await settled(); TT.rig(null);
    out.failed = [TT.log(m0), TT.conds(TT.bram), !!TT.extra(`fx:Eyebite:${TT.bram}`), (S.concentration.conds || []).filter(k => k.memberId).map(k => k.cond).join()];
    switchMember(TT.cora, true); Spells.endConcentration('a test'); await settled(); out.ended = TT.conds(TT.bram);
    clearInterval(t); return out;
  });
  ok(r.btn, 'Eyebite: a Magic action button for the other party member, not for the caster');
  ok(/Wisdom Save \(Eyebite\)/.test(r.saved[0]) && /resists Eyebite/.test(r.saved[0]) && r.saved[1] === '' && !r.saved[2] && r.saved[3], 'Bram saves: no effect, the action is spent, and no button for him again', r.saved);
  ok(/FAIL/i.test(r.failed[0]) && r.failed[1] === 'poisoned' && !r.failed[2] && r.failed[3] === 'poisoned', 'Bram fails: Sickened (Poisoned), in the Concentration, no second button for him', r.failed);
  ok(r.ended === '', 'the Concentration ending takes it off him', r.ended);

  // ---------- 2: Slow on a party caster ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(); TT.spells(TT.ALL);
    await TT.castAt('Slow', 0); out.slowed = TT.holds(TT.bram);
    TT.turnOf(TT.bram); TT.spells(TT.ALL);      // Bram's own spells (the same list) and slots
    const hp0 = es[0].hp, used0 = S.spellSlots[1].used;
    let m0 = TT.mark(); TT.rig(0); const res = castSpell(TT.ids['Magic Missile'], { targets: [es[0].id] }); await settled(); TT.rig(null);
    out.fail = [res, TT.log(m0), es[0].hp === hp0, S.spellSlots[1].used - used0];
    TT.fresh(); m0 = TT.mark(); TT.rig(0.99); castSpell(TT.ids['Magic Missile'], { targets: [es[0].id] }); await settled(); TT.rig(null);
    out.pass = [TT.log(m0), es[0].hp < hp0];
    // Healing Word has no Somatic component: no roll
    TT.fresh(); m0 = TT.mark(); TT.rig(0); castSpell(TT.ids['Healing Word'], { targets: [TT.bram] }); await settled(); TT.rig(null);
    out.verbal = TT.log(m0);
    // not slowed: no roll
    TT.turnOf(TT.cora); m0 = TT.mark(); TT.rig(0); castSpell(TT.ids['Magic Missile'], { targets: [es[0].id] }); await settled(); TT.rig(null);
    out.free = TT.log(m0);
    return out;
  });
  ok(r.slowed === 'Slow', 'Bram is slowed', r.slowed);
  ok(r.fail[0] === true && /d100 = 1 .*the spell fails/.test(r.fail[1]) && r.fail[2] && r.fail[3] === 1, 'a slowed caster\'s Somatic spell fails on a 25 or lower: slot spent, no damage', r.fail);
  ok(/Magic Missile[^]*d100 = 100, the gestures[^]*Dart 1/.test(r.pass[0]) && r.pass[1], 'on a 26 or higher it goes off', r.pass);
  ok(!/d100/.test(r.verbal) && /Healing Word/.test(r.verbal), 'a spell without a Somatic component: no roll', r.verbal);
  ok(!/d100/.test(r.free) && /Magic Missile/.test(r.free), 'a caster who is not slowed: no roll', r.free);

  // ---------- 3: Slow on a foe that casts ----------
  r = await ev(async () => {
    const out = {};
    const find = () => { for (const nm of ['Mage', 'Priest', 'Cult Fanatic', 'Archmage', 'Priest Acolyte', 'Druid', 'Cultist Hierophant']) { if (S.combat.active) endCombat(); S.enemies = []; $('newEnemyName').value = nm; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; const c = e && Monsters.casting(e); const sp = c && c.spells.find(x => x.plan.somatic && x.plan.spellKind === 'save' && !x.plan.area); if (sp) return { e, sp }; } return null; };
    const f = find(); if (!f) return { none: true };
    const { e, sp } = f; out.name = `${e.name}: ${sp.name}`;
    TT.fight(); S.enemies.push(e); e.hp = e.maxHp = 900; e.dist = 30; TT.spells(TT.ALL);
    startCombat(); clearTimeout(autoTimer); TT.turnOf(TT.cora); S.targetId = e.id;
    TT.rig(0); castSpell(TT.ids.Slow, { targets: [e.id] }); await settled(); TT.rig(null);
    out.slowed = (e.spellHolds || []).some(h => h.slowed);
    TT.turnOf(e.id); switchMember(TT.bram, true);
    const ab = Monsters.abilities(e).find(a => a.name === sp.plan.name);
    const u0 = JSON.stringify(e.uses || {});
    let m0 = TT.mark(); TT.rig(0); const res = Monsters.use(e.id, ab.name, [TT.bram]); await settled(); TT.rig(null);
    out.fail = [res, TT.log(m0), ab.perDay ? JSON.stringify(e.uses || {}) !== u0 : true];
    return out;
  });
  if (r.none) ok(false, 'a foe with a Somatic save spell to test with');
  else {
    ok(r.slowed, `the foe is slowed (${r.name})`);
    ok(r.fail[0] === true && /too slow \(d100 = 1, 25 or lower\)\. The spell fails/.test(r.fail[1]) && !/Save \(/.test(r.fail[1]) && r.fail[2], 'its spell fails on a 25 or lower: the action and the use are spent, nobody saves', r.fail);
  }

  // ---------- 4: Compulsion on a foe ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(); TT.spells(TT.ALL); const e = es[0];
    TT.rig(0); castSpell(TT.ids.Compulsion, { targets: [e.id] }); await settled(); TT.rig(null);
    out.cast = [Object.keys(e.conditions || {}).join(), (e.spellSave || {}).mode];
    // its turn ends without a direction named: no save
    TT.turnOf(e.id); let m0 = TT.mark(); TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await settled();
    out.noDir = [TT.log(m0), Object.keys(e.conditions || {}).join()];
    // the caster's Bonus Action names a direction; after its next turn it repeats the save
    TT.turnOf(TT.cora); out.btn = !!TT.extra('fx:Compulsion'); m0 = TT.mark(); Battle.extra('fx:Compulsion'); out.dir = [TT.log(m0), Battle.turn().bonus];
    TT.turnOf(e.id); m0 = TT.mark(); TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await settled();
    out.save = [TT.log(m0), Object.keys(e.conditions || {}).join(), (S.concentration && P.activeId === TT.cora ? S.concentration.spell : (memberById(TT.cora).data.concentration || {}).spell) || 'none'];
    return out;
  });
  ok(r.cast[0] === 'charmed' && r.cast[1] === 'moved', 'Compulsion on an Ogre: Charmed, its save waits for a move', r.cast);
  ok(!/WIS save/.test(r.noDir[0]) && r.noDir[1] === 'charmed', 'no direction named: no save at the end of its turn', r.noDir);
  ok(r.btn && /must use as much of their movement/.test(r.dir[0]) && r.dir[1], 'the Compulsion button names a direction with the Bonus Action', r.dir);
  ok(/WIS save/.test(r.save[0]) && /shakes off/.test(r.save[0]) && r.save[1] === '' && r.save[2] === 'none', 'after that turn it repeats the save: made, the Charm ends and so does the Concentration', r.save);

  // ---------- 5: Compulsion on a party member ----------
  r = await ev(async () => {
    const out = {}; TT.fight(); TT.spells(TT.ALL);
    await TT.castAt('Compulsion', 0); out.cast = [TT.conds(TT.bram), TT.holds(TT.bram), ((memberById(TT.bram).data.effects || []).find(x => x.hold) || {}).hold.mode];
    let m0 = TT.mark(); await TT.endTurnOf(TT.bram, 0.99); out.noDir = [TT.log(m0), TT.conds(TT.bram)];
    TT.turnOf(TT.cora); Battle.extra('fx:Compulsion');
    m0 = TT.mark(); await TT.endTurnOf(TT.bram, 0.99); out.save = [TT.log(m0), TT.conds(TT.bram), TT.holds(TT.bram)];
    return out;
  });
  ok(r.cast[0] === 'charmed' && r.cast[1] === 'Compulsion' && r.cast[2] === 'moved', 'Compulsion on Bram: Charmed, a hold that waits for a move', r.cast);
  ok(!/Compulsion, again/.test(r.noDir[0]) && r.noDir[1] === 'charmed', 'no direction named: no save at the end of his turn', r.noDir);
  ok(/Compulsion, again/.test(r.save[0]) && /shakes off/.test(r.save[0]) && r.save[1] === '' && r.save[2] === '', 'after a named direction he repeats the save at the end of his turn: made, it ends', r.save);

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
