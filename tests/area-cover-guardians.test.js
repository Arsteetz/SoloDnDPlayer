// Follow-ups to the 2026-12-10 playtest sweep: cover for area saves from the point of origin (MAP1-1), Spirit Guardians at the
// end of a foe's turn (MAP3-2), the Shield-scroll "keep" line, 5 ft for Lay on Hands and a potion handed over, the Resistance
// cantrip's mark in a new fight, and no Undo step for a plain Adventure visit (ADVENTURE1-2). Run: node tests/area-cover-guardians.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, o = {}) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: o.sub || '', race: o.race || 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: o.stats || { str: 16, dex: 12, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: o.abil || '', weapons: (o.weapons || []).map((w, i) => TT.wp(w, i)), trackers: [] }, o.extra || {});
    TT.wp = (n, i = 0) => ({ id: 500 + i, name: n, ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    const list = [TT.hero('Bram', 'Fighter', 2, { sub: 'Champion', race: 'Dwarf', weapons: ['Greatsword'] }), TT.hero('Cora', 'Cleric', 5, { sub: 'Life Domain', abil: 'wis' }),
      TT.hero('Vex', 'Wizard', 5, { sub: 'Evoker', abil: 'int' }), TT.hero('Aldo', 'Paladin', 5, { sub: 'Oath of Devotion', abil: 'cha', weapons: ['Longsword'] })];
    let first = true;
    for (const h of list) { if (!first) addAlly(); applyCharData(h, first ? undefined : { keepShared: true }); await TT.sync(); first = false; }
    saveNow(); [TT.bram, TT.cora, TT.vex, TT.aldo] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { if (v === null) { Math.random = TT.rnd0; return; } if (Array.isArray(v)) { const q = v.slice(); Math.random = () => (q.length > 1 ? q.shift() : q[0]); } else Math.random = () => v; };
    TT.d = k => (k - 1) / 20 + 0.001;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; if (hp) e.hp = e.maxHp = hp; e.fearless = true; return e; };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, move: 0, dashes: 0, extraActions: 0, slotSpell: false }); if (S.fx) { S.fx.turn = {}; S.fx.reactionUsed = false; } };
    TT.heal = () => P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = $('charMaxHP').value; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); });
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); TT.heal();
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => (Array.isArray(f) ? TT.foe(...f) : TT.foe(f))); TT.rig(null);
      const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      TT.turnOf(id); P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.turnOf = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.spells = names => { let id = 9000; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'Cantrip', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 4 : 0; S.spellSlots[l].used = 0; } };
    TT.atk = (wname, e) => { const w = S.weapons.find(x => x.name === wname); Battle.arm('weapon', w.id); Battle.fire(e.id); };
    TT.cast = (name, ids) => { Battle.castUI(TT.ids[name]); (ids || []).forEach(id => { if (Battle.armed) Battle.pick(id); }); if (Battle.armed && Battle.armed.picked && Battle.armed.picked.length) Battle.castPicked(); };
    TT.res = nm => { const t = S.trackers.find(x => x.name === nm); return t ? t.max - t.used : null; };
  });
  const map = async () => ev(async () => { if (!BattleMap.on()) BattleMap.toggle(); await wait(50); Terrain.clear(); });

  // ---------- MAP1-1: a placed Fireball, a wall between its point of origin and a foe and an ally ----------
  let r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Bandit', 300]], 30, TT.vex); TT.spells(['Fireball']); if (!BattleMap.on()) BattleMap.toggle(); await wait(50); Terrain.clear();
    const st = BattleMap.state(); P.members.forEach((m, k) => { st.tokens[m.id] = { x: 1, y: 1 + k * 2 }; }); st.tokens[TT.vex] = { x: 5, y: 9 }; st.tokens['e:' + e.id] = { x: 11, y: 10 }; st.tokens[TT.bram] = { x: 11, y: 7 };
    Terrain.setEdge(10, 10, 'v', true); Terrain.setEdge(10, 7, 'v', true); BattleMap.update();
    Battle.castUI(TT.ids['Fireball']); const pl = Areas.placeAt(Areas.of(S.spells[0]), 8, 9); Areas.choose(pl);
    out.picked = (Battle.armed && Battle.armed.picked || []).map(String); out.preview = Terrain.spellMapCover(TT.vex, e, S.spells[0]);
    let m = TT.mark(); TT.rig(TT.d(10)); Battle.castPicked(); TT.rig(null); out.log = TT.log(m);
    // the same cast with no wall: no cover
    Terrain.clear(); BattleMap.update(); TT.fresh(); TT.spells(['Fireball']); Battle.castUI(TT.ids['Fireball']); Areas.choose(Areas.placeAt(Areas.of(S.spells[0]), 8, 9));
    m = TT.mark(); TT.rig(TT.d(10)); Battle.castPicked(); TT.rig(null); out.open = TT.log(m);
    out.ids = [String(e.id), String(TT.bram)]; return out;
  });
  ok(r.picked.includes(r.ids[0]) && r.picked.includes(r.ids[1]) && r.preview === 'half', 'MAP1-1: the placed area holds the foe and Bram; the card already shows Half Cover from its point of origin', r);
  ok(/Bandit DEX save: d20\(10\) \+3 \(cover \+2\)/.test(r.log), 'MAP1-1: the foe behind the wall gets +2 on its Dexterity save against Fireball', r.log);
  ok(/Bram: Dexterity Save \(Fireball, in the area\): d20\(10\) \+1 \+2 cover/.test(r.log) && /Vex: Dexterity Save \(Fireball, in the area\): d20\(10\) \+1 = 11/.test(r.log), 'MAP1-1: a party member behind the wall gets it too; the caster in the open does not', r.log);
  ok(/Bandit DEX save: d20\(10\) \+1 = 11/.test(r.open) && !/cover/.test(r.open), 'MAP1-1: without the wall, no cover', r.open);

  // ---------- MAP1-1: targets picked on the cards: one point for them all, the caster's best ----------
  r = await ev(async () => {
    const out = {}; const [a, b] = TT.fight([['Bandit', 300], ['Bandit', 300]], 30, TT.vex); TT.spells(['Fireball']); if (!BattleMap.on()) BattleMap.toggle(); await wait(50); Terrain.clear();
    const st = BattleMap.state(); P.members.forEach((m, k) => { st.tokens[m.id] = { x: 1, y: 1 + k * 2 }; }); st.tokens[TT.vex] = { x: 2, y: 9 }; st.tokens['e:' + a.id] = { x: 8, y: 9 }; st.tokens['e:' + b.id] = { x: 9, y: 9 };
    Terrain.setEdge(7, 9, 'v', true); BattleMap.update();
    const pl = Areas.originFor ? Areas.originFor(S.spells[0], [a.id, b.id]) : null; out.pl = pl && [pl.ox, pl.oy];
    out.cover = pl ? [a, b].map(e => Terrain.pointCover(pl.ox, pl.oy, 'e:' + e.id, () => true)) : null;
    const m = TT.mark(); TT.rig(TT.d(10)); TT.cast('Fireball', [a.id, b.id]); TT.rig(null); out.log = TT.log(m); return out;
  });
  ok(r.pl && r.cover.join() === ',' && (r.log.match(/Bandit DEX save: d20\(10\) \+1 = 11/g) || []).length === 2, 'MAP1-1: Fireball picked on the cards takes one point of origin, where the wall gives the foes no cover (the caster chooses it)', r);

  // ---------- MAP3-2: Spirit Guardians at the end of a foe's turn ----------
  r = await ev(async () => {
    const out = {}; if (BattleMap.on()) BattleMap.toggle(); const [e, far] = TT.fight([['Bandit', 100], ['Bandit', 100]], 10, TT.cora); far.dist = 30; TT.spells(['Spirit Guardians']);
    TT.rig(TT.d(2)); TT.cast('Spirit Guardians', [e.id]); out.hp0 = e.hp;
    let m = TT.mark(); TT.turnOf(e.id); nextTurn(); clearTimeout(autoTimer); out.end = TT.log(m); out.hp = e.hp; out.far = far.hp;
    // a second end of the same turn (a repeat on the card first) makes no second save
    TT.turnOf(e.id); const k = `${S.combat.round}:${S.combat.turn}`; ((memberById(TT.cora).data.concentration || {}).sgTurn || {})[e.id] = k; const hp1 = e.hp; nextTurn(); clearTimeout(autoTimer); out.once = e.hp === hp1;
    // an evil caster deals Necrotic; Concentration ended: nothing more
    TT.turnOf(TT.cora); switchMember(TT.cora, true); Spells.endConcentration('test'); m = TT.mark(); TT.turnOf(e.id); nextTurn(); clearTimeout(autoTimer); TT.rig(null); out.after = TT.log(m);
    return out;
  });
  ok(/Bandit WIS save: d20\(2\) \+0 = 2 vs DC 14: fail/.test(r.end) && /Bandit ends its turn in Cora's \*?\*?Spirit Guardians\*?\*?: 3d8\[1,1,1\] = 3 Radiant/.test(r.end) && r.hp === r.hp0 - 3, 'MAP3-2: a foe that ends its turn within 15 ft of the caster makes the WIS save and takes 3d8 Radiant', r);
  ok(r.far === 100 && r.once, 'MAP3-2: a foe 30 ft away makes no save; a creature makes it once a turn', r);
  ok(!/Spirit Guardians/.test(r.after), 'MAP3-2: after Concentration ends, no more saves', r.after);

  // ---------- Shield from a scroll: the "keep" line names the scroll ----------
  r = await ev(() => { TT.fight([['Bandit', 100]], 5, TT.vex); S.fx = S.fx || {}; S.fx.spendHint = {}; let m = TT.mark(); FX.reactAnswer('Shield', 'Read a Shield scroll as a Reaction?', 'a Shield scroll'); const a = TT.log(m);
    S.fx.spendHint = {}; Object.keys(S.fx).forEach(k => { if (/hint/i.test(k)) S.fx[k] = {}; }); TT.fight([['Bandit', 100]], 5, TT.vex); m = TT.mark(); FX.reactAnswer('Shield', 'Cast Shield as a Reaction?'); return [a, TT.log(m)]; });
  ok(/\(a Shield scroll and your Reaction\)/.test(r[0]) && !/spell slot/.test(r[0]), 'the Shield-scroll "keep" line says a Shield scroll, not a spell slot', r[0]);
  ok(/\(a spell slot and your Reaction\)/.test(r[1]), 'Shield cast from a slot still says a spell slot', r[1]);

  // ---------- Lay on Hands and a potion handed over: within 5 ft on the map ----------
  r = await ev(async () => {
    const out = {}; TT.fight([['Bandit', 100]], 5, TT.aldo); if (!BattleMap.on()) BattleMap.toggle(); await wait(50); Terrain.clear();
    const st = BattleMap.state(); P.members.forEach((m, k) => { st.tokens[m.id] = { x: 1 + k * 4, y: 1 }; }); st.tokens[TT.aldo] = { x: 10, y: 10 }; st.tokens[TT.bram] = { x: 14, y: 10 }; BattleMap.update();
    const bd = memberById(TT.bram).data; bd.hp = '20'; const pool = TT.res('Lay on Hands'); let m = TT.mark();
    out.far = FX.use('Lay on Hands', null, { amount: 4, targetMember: TT.bram }); out.farLog = TT.log(m); out.pool = [pool, TT.res('Lay on Hands')]; out.hp = bd.hp;
    st.tokens[TT.bram] = { x: 11, y: 10 }; BattleMap.update(); TT.fresh(); FX.use('Lay on Hands', null, { amount: 4, targetMember: TT.bram }); out.near = bd.hp;
    // a potion: the ally 20 ft away isn't offered; next to you, they are
    st.tokens[TT.bram] = { x: 14, y: 10 }; BattleMap.update(); TT.fresh(); $('newItemName').value = 'Potion of Healing'; $('newItemQty').value = '1'; addItem(); bd.hp = '10';
    FX.use('Potion of Healing'); await wait(20); out.offerFar = $('modalOverlay').style.display === 'flex' ? $('modalContent').textContent : ''; if ($('modalOverlay').style.display === 'flex') closeModal(); await wait(10);
    st.tokens[TT.bram] = { x: 11, y: 11 }; BattleMap.update(); TT.fresh(); FX.use('Potion of Healing'); await wait(20); out.offerNear = $('modalOverlay').style.display === 'flex' ? $('modalContent').textContent : ''; if ($('modalOverlay').style.display === 'flex') closeModal();
    if (BattleMap.on()) BattleMap.toggle(); return out;
  });
  ok(r.far === false && /20 ft away, it needs them within 5 ft/.test(r.farLog) && r.pool[0] === r.pool[1] && r.hp === '20', 'Lay on Hands on an ally 20 ft away on the map is refused and spends nothing', r);
  ok(r.near === '24', 'Lay on Hands on an ally next to you heals them', r.near);
  ok(!/Bram/.test(r.offerFar) && /Bram/.test(r.offerNear), 'a potion is offered to an ally within 5 ft, not to one 20 ft away', r);

  // ---------- the Resistance cantrip's once-a-turn mark is cleared by a new fight ----------
  r = await ev(() => { TT.fight([['Bandit', 100]], 5, TT.bram); S.effects.push({ name: 'Resistance', mods: {}, source: TT.bram, conc: false, rounds: null, resistType: 'slashing' });     // as Resistance cast on Bram leaves it (js/spellrules.js)
    const ef = S.effects.find(x => x.resistType); ef.used = `${S.combat.round}:${S.combat.turn}`; endCombat(); S.enemies.forEach(e => { e.hp = e.maxHp; }); startCombat(); clearTimeout(autoTimer); const ef2 = ((P.activeId === TT.bram ? S : memberById(TT.bram).data).effects || []).find(x => x.resistType);   /* the fight may open on another member's turn */ return ef2 ? ef2.used === undefined : 'gone'; });
  ok(r === true, 'a new fight clears the Resistance cantrip\'s once-a-turn mark', r);

  ok(!errs.length, 'no page errors', errs);

  // ---------- ADVENTURE1-2: a plain visit to the Adventure page adds no Undo step ----------
  await ev(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  await ev(() => { applyCharData({ version: 3, name: 'Bram', level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Human', hp: '28', maxHp: '28', ac: '16', speed: '30', hitDice: 'd10', autoHP: false, stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }); saveNow(); });
  const pause = ms => new Promise(res => setTimeout(res, ms));
  await pause(1200); await p.goto(`file://${ROOT}/engine.html`); await settled(p); await ev(() => { addMyCharacter(); startCampaign(); }); await settled(p);
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200);
  await ev(() => damagePlayer(20, 'test')); await pause(1200);
  const before = await ev(() => Undo.count());
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500);
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200);
  r = await ev(() => ({ n: Undo.count(), label: Undo.label(), rev: JSON.parse(localStorage.getItem('soloDndParty')).campaignRev }));
  ok(r.n === before && /takes 20 damage/.test(r.label) && r.rev >= 2, 'ADVENTURE1-2: the visit (the campaign published again, the sheet caught up) adds no Undo step; Undo still names the damage', Object.assign(r, { before }));
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
