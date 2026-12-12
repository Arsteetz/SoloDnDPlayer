// Conjure Woodland Beings and Undo (2026-12-10): a hero's Conjure Woodland Beings rolls nothing when cast and works like Spirit Guardians
// (save on entering, when the Emanation moves onto a foe, or at the end of its turn there, once a turn; no half Speed); a foe's spares its
// own side and its note is not "by hand"; one Undo press after an Adventure visit undoes the drink. Run: node tests/cwb-undo.test.js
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
  const tokens = (o) => ev(async o => { if (!BattleMap.on()) BattleMap.toggle(); await wait(50); Terrain.clear(); const st = BattleMap.state(); P.members.forEach((m, k) => { st.tokens[m.id] = { x: 1 + k * 2, y: 1 }; }); Object.entries(o).forEach(([k, v]) => { st.tokens[k] = v; }); BattleMap.update(); }, o);
  const saves = (log, who) => (log.match(new RegExp(`${who}[^\\n]*(Wisdom Save|WIS save)[^\\n]*Spirit Guardians|${who} WIS save`, 'g')) || []).length;

  // a foe that casts Conjure Woodland Beings: the Priest's stat block with it in place of Spirit Guardians (no SRD monster has it)
  await ev(() => { const L = SRDEngine.lookupMonster; SRDEngine.lookupMonster = n => { if (n !== 'Grove Druid') return L(n); if (!TT.gd) { const m = JSON.parse(JSON.stringify(L(TT.pref))); m.name = 'Grove Druid'; (m.actions || []).forEach(a => { a.text = String(a.text || '').replace(/Spirit Guardians/g, 'Conjure Woodland Beings'); }); TT.gd = m; } return TT.gd; }; });
  const cwbSaves = (log, who) => (log.match(new RegExp(`${who}[^\\n]*(Wisdom Save|WIS save)`, 'g')) || []).length;

  // ---------- 1: a hero's Conjure Woodland Beings: nothing rolled when cast; saves on entering, once a turn; no half Speed ----------
  let r = await ev(() => { const [e] = TT.fight([['Bandit', 300]], 5, TT.vex); TT.spells(['Conjure Woodland Beings']); S.spellSlots[4].max = 1; return e.id; });
  await tokens({ [await ev(() => TT.vex)]: { x: 5, y: 5 }, ['e:' + r]: { x: 7, y: 5 }, [await ev(() => TT.bram)]: { x: 5, y: 9 } });
  r = await ev(async id => {
    const e = S.enemies.find(x => x.id === id), out = {}; let m = TT.mark(); out.hp0 = e.hp; out.speed0 = Range.foeSpeed(e);
    TT.rig(TT.d(2)); TT.cast('Conjure Woodland Beings', [id]); await settled(); out.cast = TT.log(m); out.hp = e.hp; out.speed = Range.foeSpeed(e);
    out.conc = S.concentration && S.concentration.spell; out.sg = S.concentration && S.concentration.sg;
    TT.fresh(); Terrain.drop(String(TT.vex), 2, 5, { own: true, clearFree() {} }); await settled(); TT.fresh();
    m = TT.mark(); Terrain.drop(String(TT.vex), 5, 5, { own: true, clearFree() {} }); await settled(); out.walk = TT.log(m); out.hpWalk = e.hp; out.speedIn = Range.foeSpeed(e);
    TT.fresh(); Terrain.drop(String(TT.vex), 2, 5, { own: true, clearFree() {} }); await settled(); TT.fresh();
    m = TT.mark(); Terrain.drop(String(TT.vex), 5, 5, { own: true, clearFree() {} }); await settled(); out.again = TT.log(m);
    TT.turnOf(id); await settled(); const hpT = e.hp; m = TT.mark(); TT.rig(TT.d(2)); nextTurn(); clearTimeout(autoTimer); await settled(); out.end = TT.log(m); out.hpEnd = e.hp; out.hpT = hpT; TT.rig(null);
    return out;
  }, r);
  ok(r.hp === r.hp0 && cwbSaves(r.cast, 'Bandit') === 0 && /no save now/.test(r.cast) && /Disengage/.test(r.cast), "a hero's Conjure Woodland Beings: the Bandit already in it makes no save and takes nothing at the cast", r.cast);
  ok(r.conc === 'Conjure Woodland Beings' && r.sg && r.sg.dice === '5d8' && r.sg.type === 'Force' && r.speed === r.speed0, 'it keeps DC, 5d8 Force on the Concentration, and does not halve Speed', r);
  ok(cwbSaves(r.walk, 'Bandit') === 1 && /Bandit is now in Vex's \*?\*?Conjure Woodland Beings/.test(r.walk) && r.hpWalk < r.hp0 && r.speedIn === r.speed0, 'Vex walks back up: the Emanation moves onto the Bandit, which saves at once and takes Force damage; Speed unchanged', r.walk);
  ok(cwbSaves(r.again, 'Bandit') === 0, 'once a turn: in again the same turn, no second save', r.again);
  ok(cwbSaves(r.end, 'Bandit') === 1 && r.hpEnd < r.hpT && /ends its turn in Vex's/.test(r.end), 'the Bandit ends its own turn in it: one save, damage', r.end);
  ok(!errs.length, 'no page errors (1)', errs);

  // ---------- 2: a foe's Conjure Woodland Beings: spares its own side, saves for the heroes, note not "by hand" ----------
  r = await ev(() => { const es = TT.fight([['Priest', 300], ['Bandit', 300]], 5, TT.bram); TT.pref = es[0].monster; es[0].monster = 'Grove Druid'; es[0].name = 'Grove Druid'; return es.map(e => e.id); });
  await tokens({ ['e:' + r[0]]: { x: 10, y: 5 }, ['e:' + r[1]]: { x: 15, y: 5 }, [await ev(() => TT.bram)]: { x: 15, y: 7 } });
  r = await ev(async ids => {
    const [gd, bd] = ids.map(id => S.enemies.find(x => x.id === id)), out = {}; out.has = Monsters.abilities(gd).some(a => a.name === "Conjure Woodland Beings");
    let m = TT.mark(); TT.rig(TT.d(2)); out.used = Monsters.use(gd.id, 'Conjure Woodland Beings', [TT.bram]); await settled(); out.cast = TT.log(m); out.hp0 = bd.hp;
    m = TT.mark(); const st = BattleMap.state(); st.tokens['e:' + bd.id] = { x: 12, y: 5 }; st.tokens[TT.bram] = { x: 12, y: 6 }; BattleMap.update(); BattleMap.onSave.forEach(f => f()); await settled(); out.in = TT.log(m); out.hp = bd.hp;
    m = TT.mark(); TT.turnOf(bd.id); nextTurn(); clearTimeout(autoTimer); await settled(); out.end = TT.log(m); out.hpEnd = bd.hp; TT.rig(null);
    return out;
  }, r);
  ok(r.has && r.used !== false && cwbSaves(r.cast, 'Bram') === 0 && /no save now/.test(r.cast), "a foe's Conjure Woodland Beings: no save at the cast", r.cast);
  ok(!/by hand/.test(r.cast) && /the app rolls it/.test(r.cast), 'its lasting note is not labelled "by hand"', r.cast);
  ok(cwbSaves(r.in, 'Bram') === 1 && cwbSaves(r.in, 'Bandit') === 0 && r.hp === r.hp0, 'Bram and the Bandit walk in: Bram saves, the caster\'s ally Bandit is spared', r.in);
  ok(cwbSaves(r.end, 'Bandit') === 0 && r.hpEnd === r.hp0, 'the Bandit ends its turn in it: spared', r.end);
  ok(!errs.length, 'no page errors (2)', errs);
  await ev(() => { if (BattleMap.on()) BattleMap.toggle(); if (S.combat.active) endCombat(); });

  // ---------- 3: Undo after an Adventure visit that dropped a used potion: one press ----------
  await ev(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  await ev(() => { applyCharData({ version: 3, name: 'Bram', level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Human', hp: '28', maxHp: '28', ac: '16', speed: '30', hitDice: 'd10', autoHP: false, stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }); saveNow(); });
  const pause = ms => new Promise(res => setTimeout(res, ms));
  const campItems = () => ev(() => { const o = JSON.parse(localStorage.getItem('soloDndCampaignParty') || 'null'); return o ? o.items.map(i => i.name + ':' + i.uid) : null; });
  const sheet = () => ev(() => ({ hp: $('charHP').value, rows: (S.inventory || []).filter(i => /Potion of Healing/.test(i.name)).map(i => ({ campaign: i.campaign || null, give: i.campaignGive || null })) }));
  await pause(1200); await p.goto(`file://${ROOT}/engine.html`); await settled(p);
  await ev(() => { addMyCharacter(); startCampaign(); game.dispatch({ type: 'giveItem', item: 'potion-of-healing' }); }); await settled(p); const items0 = await campItems();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200); const s0 = await sheet();
  await ev(() => damagePlayer(20, 'test')); await pause(1200);
  await ev(() => { const row = S.inventory.find(i => /Potion of Healing/.test(i.name)); useInventoryItem(row.id); }); await settled(p); await pause(1200); const s1 = await sheet();
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500); const items1 = await campItems();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200);
  const label = await ev(() => Undo.label());
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await pause(1500); await settled(p); const s2 = await sheet();
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500); const items2 = await campItems();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200); const s3 = await sheet();
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500); const items3 = await campItems();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200); const s4 = await sheet();
  ok(items0.length === 1 && s0.rows.length === 1 && s0.rows[0].campaign, 'setup: the campaign gives the party a Potion of Healing; it is on the sheet', { items0, s0 });
  ok(+s1.hp > 8 && !s1.rows.length && items1 && items1.length === 0, 'Bram drinks it (HP up); the Adventure visit drops it from the campaign', { s1, items1 });
  ok(/Potion of Healing/.test(label), 'after the visit, the Undo button names the drink (no separate sync step)', label);
  ok(s2.hp === '8' && s2.rows.length === 1 && !s2.rows[0].campaign && s2.rows[0].give, 'one Undo press: the healing comes off and the potion is back on the sheet', s2);
  ok(items2.length === 1 && /Potion of Healing/.test(items2[0]), 'the next Adventure visit gives the party the potion again', items2);
  ok(s3.rows.length === 1 && s3.rows[0].campaign === items2[0].split(':')[1] && !s3.rows[0].give && s3.hp === '8', 'the sheet\'s potion is linked to the campaign\'s again (one row, no copy)', s3);
  ok(items3.length === 1 && s4.rows.length === 1, 'later visits give it only once', { items3, s4 });
  ok(!errs.length, 'no page errors (5)', errs);
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
