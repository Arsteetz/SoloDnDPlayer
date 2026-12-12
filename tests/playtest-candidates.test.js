// Playtest candidates COND-1, BUFF-1, BUFF-2, SAVE-1. Run: node tests/playtest-candidates.test.js
//   1. a ranged attack from within 5 ft of a Prone target has Advantage (engine/rules.js, js/range.js)
//   2. a foes-only spell armed: clicking a party member's card says why (js/battle.js)
//   3. Bane: foes by default, a party member can be picked too (effect.anyone, engine/spells.js)
//   4. reloading the page adds no undo step (js/undo.js)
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
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.held = e => { const c = (e.conditions || {}).grappled; return c ? `${c.source}:${c.dc}` : ''; };
    TT.click = id => { const t = setInterval(() => { const b = $(id); if ($('modalOverlay').style.display === 'flex' && b) { clearInterval(t); b.click(); } }, 5); return t; };
  });


  await ev(() => {
    TT.spells = names => { let id = 9000; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 4 : 0; S.spellSlots[l].used = 0; } };
    { const f0 = TT.fresh; TT.fresh = () => { f0(); Battle.turn().slotSpell = false; }; }
    TT.card = id => document.querySelector(`.bt-pc[data-member="${id}"]`);
    TT.fx = id => (String(id) === String(P.activeId) ? S.effects : (memberById(id).data.effects || [])).map(x => x.name).join();
    TT.setup = (dist) => { const es = TT.fight(['Ogre', 'Ogre'], dist === undefined ? 30 : dist, TT.cora); TT.spells(['Bane', 'Bless', 'Hold Person', 'Sacred Flame']); return es; };
    TT.mods = (e, ranged) => { const r = SRDEngine.rules.d20Modifiers('attack', { id: 'pc', conditions: {} }, { target: { id: e.id, conditions: rulesConds(e.conditions) }, ranged, within5: !ranged, ...Range.pcCtx(e, ranged) }); return { mode: r.mode, adv: r.adv.join('|'), dis: r.dis.join('|'), crit: !!r.autoCrit }; };
  });

  // ---------- 1: COND-1 ----------
  let r = await ev(async () => {
    const out = {}; const es = TT.setup(5); const e = es[0]; setEnemyCondition(e.id, 'prone', true);
    out.near = TT.mods(e, true); out.melee = TT.mods(e, false);
    es.forEach(x => { x.dist = 30; }); out.far = TT.mods(e, true);
    // the foe's side: an archer 5 ft from a Prone hero, then 30 ft away
    const bow = { name: 'Shortbow', kind: 'ranged', range: '80/320' };
    e.dist = 5; out.foeNear = Range.foeCtx(e, bow, P.activeId).within5; e.dist = 30; out.foeFar = Range.foeCtx(e, bow, P.activeId).within5;
    // the engine alone
    const R = SRDEngine.rules, t = { id: 't', conditions: { prone: true } }, a = { id: 'a', conditions: {} };
    out.eng = [R.d20Modifiers('attack', a, { target: t, ranged: true, within5: true, hostileNearby: true }).mode, R.d20Modifiers('attack', a, { target: t, ranged: true, within5: true }).mode, R.d20Modifiers('attack', a, { target: t, ranged: true, within5: false }).mode, R.d20Modifiers('attack', a, { target: t, within5: true }).mode].join();
    return out;
  });
  ok(r.near.mode === 'normal' && /target prone \(within 5 ft\)/.test(r.near.adv) && /enemy within 5 ft/.test(r.near.dis) && !/prone/.test(r.near.dis), 'a ranged attack from 5 ft at a Prone foe: Advantage and Disadvantage cancel', r.near);
  ok(r.melee.mode === 'adv', 'a melee attack from 5 ft at a Prone foe keeps Advantage', r.melee);
  ok(r.far.mode === 'dis' && /not within 5 ft/.test(r.far.dis), 'a ranged attack from 30 ft at a Prone foe keeps Disadvantage', r.far);
  ok(r.foeNear === true && r.foeFar === false, "a foe's ranged attack counts as within 5 ft only when it is", [r.foeNear, r.foeFar]);
  ok(r.eng === 'normal,adv,dis,adv', 'engine: ranged within 5 ft of a Prone target is Advantage, cancelled by a foe next to the shooter', r.eng);

  // ---------- 2: BUFF-1 ----------
  r = await ev(async () => {
    const out = {}; TT.setup(); TT.fresh(); Battle.castUI(TT.ids['Hold Person']); await settled();
    const c = TT.card(TT.bram); out.cls = c.className; out.title = c.title; const m0 = TT.mark(), slots = TT.used = [1, 2, 3].map(l => S.spellSlots[l].used).join();
    c.click(); await settled();
    out.log = TT.log(m0); out.armed = !!Battle.armed && Battle.armed.name; out.picked = Battle.armed ? Battle.armed.picked.length : -1; out.spent = [1, 2, 3].map(l => S.spellSlots[l].used).join() !== slots;
    // the name on the card still only shows that character
    const m1 = TT.mark(); TT.card(TT.bram).querySelector('.bt-pc-name span').click(); await settled(); out.nameLog = TT.log(m1); switchMember(TT.cora, true);
    Battle.disarm(); return out;
  });
  ok(/invalid/.test(r.cls) && /targets enemies/.test(r.title), 'Hold Person armed: a party member card is greyed out and says why', [r.cls, r.title]);
  ok(/Can't target Bram with Hold Person: This spell targets enemies/.test(r.log), 'clicking that card now says why in the log', r.log);
  ok(r.armed === 'Hold Person' && r.picked === 0 && !r.spent, 'the spell stays armed, nothing picked, no slot spent', [r.armed, r.picked, r.spent]);
  ok(!/Can't target/.test(r.nameLog), 'clicking the name on the card adds no refusal', r.nameLog);

  // ---------- 3: BUFF-2 ----------
  r = await ev(async () => {
    const out = {}; const es = TT.setup(); TT.fresh(); Battle.castUI(TT.ids['Bane']); await settled();
    out.any = Battle.armed.any; out.who = Battle.armed.who; out.banner = (document.querySelector('.bt-banner.armed') || {}).textContent;
    out.cls = TT.card(TT.bram).className; out.why = [Battle.spellTargetWhy(Battle.armed, TT.bram), Battle.spellTargetWhy(Battle.armed, es[0].id)];
    const m0 = TT.mark(); TT.rig(0); const t = TT.answer();
    TT.card(TT.bram).click(); await settled(); out.picked1 = Battle.armed ? Battle.armed.picked.length : -1;
    Battle.pick(es[0].id); await settled(); out.picked2 = Battle.armed ? Battle.armed.picked.length : -1;
    Battle.castPicked(); await settled(); clearInterval(t); TT.rig(null);
    out.log = TT.log(m0); out.bram = TT.fx(TT.bram); out.foe = (es[0].effects || []).map(x => x.name).join(); out.foe2 = (es[1].effects || []).map(x => x.name).join(); out.conc = (S.concentration || {}).spell; out.used = S.spellSlots[1].used;
    // Bane takes 1d4 off the party member's attack rolls
    switchMember(TT.bram, true); const d = effectDice('attack', S.effects); out.dice = d && d.total; switchMember(TT.cora, true);
    Battle.endConc(); await settled(); out.after = [TT.fx(TT.bram), (es[0].effects || []).map(x => x.name).join()];
    // foes stay the default: the same key twice casts at the current target
    TT.fresh(); S.targetId = es[1].id; TT.rig(0); const m1 = TT.mark(); Battle.castUI(TT.ids['Bane']); Battle.castUI(TT.ids['Bane']); await settled(); TT.rig(null);
    out.dflt = [TT.fx(TT.bram), (es[1].effects || []).map(x => x.name).join(), !!Battle.armed]; Battle.endConc();
    // Bless is still for the party only
    TT.fresh(); Battle.castUI(TT.ids['Bless']); await settled(); out.bless = [Battle.armed.any, Battle.spellTargetWhy(Battle.armed, es[0].id)]; Battle.disarm();
    return out;
  });
  ok(r.any === true && r.who === 'foes' && /up to 3 enemies \(or party members\)/.test(r.banner), 'Bane armed: enemies first, party members allowed', [r.who, r.banner]);
  ok(/valid/.test(r.cls) && !/invalid/.test(r.cls) && r.why[0] === null && r.why[1] === null, 'a party member and a foe can both be picked', [r.cls, r.why]);
  ok(r.picked1 === 1 && r.picked2 === 2, 'one click each picks them', [r.picked1, r.picked2]);
  ok(/Bram: Charisma Save\*\* \(Bane\)|Bram: Charisma Save \(Bane\)/.test(r.log) && r.bram === 'Bane' && r.foe === 'Bane' && r.foe2 === '' && r.conc === 'Bane' && r.used === 1, 'cast: the party member and the foe roll the save, fail and get Bane; one slot', [r.bram, r.foe, r.foe2, r.conc, r.used, r.log.replace(/\n/g, ' // ').slice(0, 400)]);
  ok(r.dice < 0, "Bane lowers the party member's attack rolls", r.dice);
  ok(r.after[0] === '' && r.after[1] === '', 'ending Concentration takes Bane off both', r.after);
  ok(r.dflt[0] === '' && r.dflt[1] === 'Bane' && !r.dflt[2], 'pressing Bane twice still casts it at the current foe only', r.dflt);
  ok(!r.bless[0] && r.bless[1] === 'This spell targets your party', 'Bless still refuses a foe', r.bless);

  // ---------- 4: SAVE-1 ----------
  const idle = () => ev(() => new Promise(res => requestIdleCallback(() => res(), { timeout: 1000 })));
  await ev(async () => { TT.setup(); saveNow(); await settled(); Undo.flush(); $('hpDelta').value = 7; applyHPChange(-1); saveNow(); await settled(); Undo.flush(); });
  const snap = () => ev(() => ({ hp: $('charHP').value, count: Undo.count(), label: Undo.label(), foes: S.enemies.length, active: S.combat.active }));
  const a = await snap();
  await p.reload(); await settled(p); await new Promise(res => setTimeout(res, 1200)); await settled(p); await idle();
  const c = await snap();
  ok(a.hp === '53' && c.hp === '53' && c.count === a.count && c.label === a.label, 'reloading the page adds no undo step', { a, c });
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await new Promise(res => setTimeout(res, 800)); await settled(p); await idle();
  const d = await snap();
  ok(d.hp === '60' && d.count === a.count - 1 && d.foes === 2 && d.active, 'the first Undo after a reload takes back the last action', d);
  // a real change saved just before the reload (no copy taken yet) is still its own step
  await ev(async () => { $('hpDelta').value = 5; applyHPChange(-1); saveNow(); Undo.stop(); });
  await p.reload(); await settled(p); await new Promise(res => setTimeout(res, 1200)); await settled(p); await idle();
  const e2 = await snap();
  ok(e2.hp === '55' && e2.count === d.count + 1, 'a change not yet copied when the page reloads is still a step', e2);
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await new Promise(res => setTimeout(res, 800)); await settled(p);
  const f = await snap();
  ok(f.hp === '60' && f.count === d.count, 'and Undo takes it back', f);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
