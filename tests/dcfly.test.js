// Spell save DC bonuses from features and items (js/magic.js), the Fly spell's speed on the battle map (js/terrain.js),
// and whole-word weapon names in the equipment list (js/gear.js). Run: node tests/dcfly.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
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
    TT.give = (name, att, qty) => { $('newItemName').value = name; $('newItemQty').value = String(qty || 1); addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    TT.drop = name => { S.inventory.filter(i => i.name === name || String(i.name).startsWith(name + ' (')).forEach(i => removeItem(i.id)); };
    TT.castItem = (name, i, n, foes) => { const m = TT.mark(); const c0 = Spells.castCount || 0; ItemFX.cast(name, i, n); if (Battle.armed && Battle.armed.kind === 'spell') { (foes || []).forEach(id => { if (Battle.armed && Battle.armed.kind === 'spell') Battle.pick(id); }); if (Battle.armed && Battle.armed.kind === 'spell') Battle.castPicked(); } if ($('modalOverlay').style.display === 'flex') { const b = [...document.querySelectorAll('#modalContent button')].find(x => /^(Cast|Confirm|OK)/i.test(x.textContent) && !x.disabled); if (b) b.click(); } return { log: TT.log(m), cast: (Spells.castCount || 0) > c0 }; };
    TT.idx = (e, re) => (e.attacks || []).findIndex(a => re.test(a.name));
  });

  // ---------- 1. spell save DC ----------
  let r = await ev(() => { switchMember(TT.cora, true); $('spellAbility').value = 'wis'; updateSpellStats(); const a = spellDC();
    TT.give('Rod of the Pact Keeper +2', true); updateSpellStats(); const b = spellDC(), bs = parseInt($('spellDC').textContent); TT.drop('Rod of the Pact Keeper +2');
    TT.give('Robe of the Archmagi', true); updateSpellStats(); const c = spellDC(); TT.give('Rod of the Pact Keeper +1', true); const d = spellDC(); TT.drop('Robe of the Archmagi'); TT.drop('Rod of the Pact Keeper +1');
    TT.give('Rod of the Pact Keeper +3'); const u = spellDC(); TT.drop('Rod of the Pact Keeper +3'); updateSpellStats(); return { a, b, bs, c, d, u, e: spellDC() }; });
  ok(r.a === 8 + 3 + 0 && r.b === r.a + 2 && r.bs === r.b, 'Rod of the Pact Keeper +2 (attuned): spell save DC +2, on the sheet too', r);
  ok(r.c === r.a + 2 && r.d === r.a + 3, 'Robe of the Archmagi +2, and with a Rod +1 on top +3', r);
  ok(r.u === r.a && r.e === r.a, 'not attuned: no bonus; and back to the base once dropped', r);
  r = await ev(async () => {
    const hero = TT.hero('Syl', 'Sorcerer', 3); hero.stats.cha = 16; hero.spellAbility = 'cha';
    applyCharData(hero); const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    const a = spellDC(); const tr = S.trackers.find(x => /^Innate Sorcery/.test(x.name)); if (!tr) return { a, none: S.trackers.map(x => x.name) };
    toggleTrackerState(tr.id); const b = spellDC(); toggleTrackerState(tr.id); const c = spellDC();
    // a sheet tracker that carries the +1 itself (the older class list, js/data.js) still counts once
    const had = tr.toggleEffects; tr.toggleEffects = [{ type: 'adv', target: 'attack_spell' }, { type: 'spellDC', value: 1 }]; tr.isToggledOn = true; if (window.FX && FX.invalidate) FX.invalidate(); const d = spellDC(); tr.isToggledOn = false; tr.toggleEffects = had; if (window.FX && FX.invalidate) FX.invalidate();
    const s = SRDEngine.findSpell('Hold Person'); S.spells.push({ id: 9901, name: s.name, level: '2', prepared: true }); const e = TT.foe('Bandit'); tr.isToggledOn = true; if (window.FX && FX.invalidate) FX.invalidate();
    const pv = Spells.preview(S.spells.find(x => x.id === 9901), e.id); tr.isToggledOn = false; if (window.FX && FX.invalidate) FX.invalidate(); S.enemies = [];
    return { a, b, c, d, pv: pv && pv.dc }; });
  ok(r.a === 8 + 2 + 3 && r.b === r.a + 1 && r.c === r.a, 'Innate Sorcery switched on: spell save DC +1, off again: back', r);
  ok(r.d === r.a + 1, 'a tracker that carries the +1 itself does not add it twice', r);
  ok(r.pv === r.a + 1, 'a cast spell uses the raised DC', r);

  // ---------- 2. the Fly spell on the battle map ----------
  r = await ev(async () => {
    switchMember(TT.bram, true); const es = TT.fight(['Goblin Warrior'], 30); if (!BattleMap.on()) BattleMap.toggle(); await settled();
    const st = BattleMap.state(), me = String(TT.bram); st.tokens[me] = { x: 2, y: 2 }; st.tokens['e:' + es[0].id] = { x: 12, y: 12 }; if (!st.tokens[String(TT.cora)]) st.tokens[String(TT.cora)] = { x: 3, y: 3 };
    const out = { before: Terrain.speedsOf(me).fly, opts0: /Fly \d+ ft/.test(Terrain.headHTML()) };
    Terrain.setMode('fly'); out.mode0 = Terrain.mode();
    S.concentration = { spell: 'Fly', rounds: 100 }; Spells.addEffect(P.activeId, { name: 'Fly', mods: { flySpeed: 60 }, source: P.activeId, conc: true, rounds: null });
    Spells.addEffect(TT.cora, { name: 'Fly', mods: { flySpeed: 60 }, source: P.activeId, conc: true, rounds: null }); if (window.FX && FX.invalidate) FX.invalidate();
    out.fly = Terrain.speedsOf(me).fly; out.ally = Terrain.speedsOf(String(TT.cora)).fly; out.walkBox = parseInt($('charSpeed').value);
    Terrain.setMode('fly'); out.mode = Terrain.mode(); out.budget = Terrain.budget(); out.head = (/Fly (\d+) ft/.exec(Terrain.headHTML()) || [])[1];
    setCondition('grappled', true, 'test', null, true); out.grappled = Terrain.budget().total; setCondition('grappled', false, 'test', null, true);
    TT.fresh(); S.turnUse.disengaged = true; Terrain.rise(1); Terrain.rise(1); out.z = st.tokens[me].z; out.flying = !!st.tokens[me].flying; out.moved = Battle.turn().move;
    const m = TT.mark(); Spells.endConcentration('test'); out.after = Terrain.speedsOf(me).fly; out.zAfter = st.tokens[me].z || 0; out.fell = /no Fly Speed any more/.test(TT.log(m)); out.flog = TT.log(m).slice(0, 300); out.modeAfter = Terrain.mode(); out.allyAfter = Terrain.speedsOf(String(TT.cora)).fly;
    endCombat(); return out; });
  ok(r.before === 0 && !r.opts0 && r.mode0 === 'walk', 'no Fly Speed: no fly mode', r);
  ok(r.fly === 60 && r.ally === 60 && r.walkBox === 30, 'the Fly spell gives a Fly Speed of 60 on the map (the caster and an ally), the Speed box unchanged', r);
  ok(r.mode === 'fly' && r.budget && r.budget.total === 60 && r.head === '60', 'fly mode can be picked, and the flying budget is 60 ft, not counted twice', r);
  ok(r.z === 10 && r.flying && r.moved === 10, 'flying up 10 ft spends 10 ft', r);
  ok(r.grappled === 0, 'Grappled: no flying either', r);
  ok(r.after === 0 && r.allyAfter === 0 && r.zAfter === 0 && r.fell && r.modeAfter !== 'fly', 'when the spell ends the Fly Speed goes, and a flier in the air falls', r);

  // ---------- 3. weapon names in the equipment list ----------
  r = await ev(() => ['Iron Spike', 'Iron Spikes', 'Pike', 'Silvered Pike', '+1 Pike', 'Pikes', 'Longsword', 'Flame Tongue Longsword', 'Longsword of Sharpness', 'Hand Crossbow', 'Greatclub', 'Clubfoot', 'Spiked Shield'].map(n => { const it = Gear.find(n); return [n, it ? it.name : null]; }));
  const F = Object.fromEntries(r);
  ok(F['Iron Spike'] === 'Spikes, Iron' && F['Iron Spikes'] === 'Spikes, Iron', 'an "Iron Spike" line is the Iron Spikes, not a Pike', F);
  ok(F['Pike'] === 'Pike' && F['Silvered Pike'] === 'Pike' && F['+1 Pike'] === 'Pike' && F['Pikes'] === 'Pike', 'a Pike is still a Pike', F);
  ok(F['Longsword'] === 'Longsword' && F['Flame Tongue Longsword'] === 'Longsword' && F['Longsword of Sharpness'] === 'Longsword' && /Crossbow, Hand|Hand Crossbow/.test(F['Hand Crossbow'] || '') && F['Greatclub'] === 'Greatclub', 'magic and named weapons still find their weapon', F);
  ok(F['Clubfoot'] === null, 'a weapon name inside another word is no match', F);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
