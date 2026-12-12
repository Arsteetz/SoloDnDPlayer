// Four follow-ups from the Undo-after-sync thread (2026-12-10): a foe's Spirit Guardians (no save when cast, half Speed), the save when a
// creature enters Spirit Guardians or it moves onto one (once a turn, SRD 5.2.1), half Speed ending as soon as a creature is out of it,
// and Undo of a campaign potion drunk before an Adventure visit. Run: node tests/foe-guardians-undo.test.js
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

  // ---------- 1: a foe's Spirit Guardians: no save when cast, half Speed for the heroes in it (off the map) ----------
  let r = await ev(async () => {
    const out = {}; const [pr] = TT.fight([['Priest', 300]], 10, TT.bram); out.speed0 = Battle.speedNow(); out.hp0 = $('charHP').value;
    const m = TT.mark(); TT.rig(TT.d(2)); Monsters.use(pr.id, 'Spirit Guardians', [TT.bram]); TT.rig(null); out.cast = TT.log(m); out.hp = $('charHP').value;
    out.speed = Battle.speedNow(); out.cora = (memberById(TT.cora).data.effects || []).some(x => x.foeZone && x.mods.speedMult === 0.5);
    await settled();
    // it walks away (off the map: its distance), then back: the heroes are in it again and save, once this turn
    pr.dist = 30; saveData(); await settled(); out.speedOut = Battle.speedNow(); let m2 = TT.mark();
    TT.rig(TT.d(2)); pr.dist = 10; saveData(); await settled(); out.back = TT.log(m2); out.speedBack = Battle.speedNow(); out.hpBack = $('charHP').value;
    pr.dist = 30; saveData(); await settled(); pr.dist = 10; saveData(); await settled(); m2 = TT.mark(); out.again = TT.log(m2);
    const m3 = TT.mark(); nextTurn(); clearTimeout(autoTimer); await settled(); out.end = TT.log(m3); TT.rig(null);
    return out;
  });
  ok(r.hp === r.hp0 && !/Wisdom Save|WIS save/.test(r.cast) && /no save now/.test(r.cast), "a foe's Spirit Guardians: no save and no damage for the heroes already in it when it is cast", r.cast);
  ok(r.speed0 === 30 && r.speed === 15 && r.cora, "a foe's Spirit Guardians: the heroes in it have half Speed", r);
  ok(r.speedOut === 30, "a foe's Spirit Guardians: out of it, a hero's Speed is back", r.speedOut);
  ok(saves(r.back, 'Bram') === 1 && /Bram is now in Priest's Spirit Guardians/.test(r.back) && r.speedBack === 15 && +r.hpBack < +r.hp0, "a foe's Spirit Guardians moves onto the heroes: they save at once (Bram takes the damage) and have half Speed again", r.back);
  ok(saves(r.again, 'Bram') === 0 && saves(r.end, 'Bram') === 0, 'once a turn: in again the same turn, and at the end of that turn, no second save', { again: r.again, end: r.end });
  ok(!errs.length, 'no page errors (1)', errs);

  // ---------- 2: a hero's Spirit Guardians moves onto a foe; once a turn ----------
  r = await ev(() => { const [e] = TT.fight([['Bandit', 300]], 30, TT.cora); TT.spells(['Spirit Guardians']); return e.id; });
  await tokens({ [await ev(() => TT.cora)]: { x: 5, y: 5 }, ['e:' + r]: { x: 12, y: 5 } });
  r = await ev(async id => {
    const e = S.enemies.find(x => x.id === id), out = {}; let m = TT.mark();
    castSpell(TT.ids['Spirit Guardians'], { targets: [] }); await settled(); out.cast = TT.log(m); out.hp0 = e.hp;
    m = TT.mark(); TT.rig(TT.d(2)); Terrain.drop(String(TT.cora), 9, 5, { own: true, clearFree() {} }); await settled(); out.walk = TT.log(m); out.hp = e.hp; out.speed = Range.foeSpeed(e);
    TT.fresh(); Terrain.drop(String(TT.cora), 6, 5, { own: true, clearFree() {} }); await settled(); out.speedOut = Range.foeSpeed(e); TT.fresh();
    m = TT.mark(); Terrain.drop(String(TT.cora), 9, 5, { own: true, clearFree() {} }); await settled(); out.again = TT.log(m); TT.rig(null);
    return out;
  }, r);
  ok(!/Bandit WIS save/.test(r.cast), "a hero's Spirit Guardians with no foe in it: nothing rolled at the cast", r.cast);
  ok(saves(r.walk, 'Bandit') === 1 && /Bandit is now in Cora's Spirit Guardians/.test(r.walk) && r.hp < r.hp0 && r.speed === 15, "Cora walks up: the Emanation moves onto the Bandit, which saves at once, takes the damage and has half Speed", r);
  ok(r.speedOut === 30 && saves(r.again, 'Bandit') === 0, 'the Bandit out of it has its Speed back; in it again the same turn, no second save', r);
  ok(!errs.length, 'no page errors (2)', errs);

  // ---------- 3/4: a foe starts its turn in a hero's Spirit Guardians and walks out: its Speed is back for the rest of the turn ----------
  r = await ev(() => { const [e] = TT.fight([['Bandit', 300]], 10, TT.cora); TT.spells(['Spirit Guardians']); return e.id; });
  await tokens({ [await ev(() => TT.cora)]: { x: 5, y: 5 }, ['e:' + r]: { x: 7, y: 5 }, [await ev(() => TT.bram)]: { x: 11, y: 5 } });
  r = await ev(async id => {
    const e = S.enemies.find(x => x.id === id), out = {};
    TT.cast('Spirit Guardians', [id]); await settled(); out.start = Range.foeSpeed(e);
    TT.turnOf(id); await settled(); out.turnStart = Range.foeSpeed(e); const m = TT.mark(); const hp = e.hp;
    TT.rig(TT.d(2)); enemyAttack(id, 0, TT.bram); await settled(); TT.rig(null); out.log = TT.log(m);
    out.speed = Range.foeSpeed(e); out.moved = e._mv && e._mv.moved; out.saved = e.hp < hp;
    return out;
  }, r);
  ok(r.start === 15 && r.turnStart === 15, 'the Bandit starts its turn in Cora\'s Spirit Guardians at half Speed', r);
  ok(/out of Cora's \*?\*?Spirit Guardians|out of Cora's Spirit Guardians/.test(r.log) && r.speed === 30 && r.moved === 20 && !r.saved, 'it walks 15 ft out (5 in it, cost 10; 10 outside): Speed 30 again, 20 ft spent, 10 ft left; no save leaving', r);
  ok(!errs.length, 'no page errors (3)', errs);

  // ---------- a hero in a foe's Spirit Guardians walks out, and walks in, on their own turn ----------
  r = await ev(() => { const [pr] = TT.fight([['Priest', 300]], 10, TT.bram); return pr.id; });
  await tokens({ ['e:' + r]: { x: 12, y: 5 }, [await ev(() => TT.bram)]: { x: 10, y: 5 } });
  r = await ev(async id => {
    const out = {}; TT.rig(TT.d(18)); Monsters.use(id, 'Spirit Guardians', [TT.bram]); await settled(); TT.fresh(); out.left0 = Battle.moveLeft();
    const m = TT.mark(); Terrain.drop(String(TT.bram), 7, 5, { own: true, clearFree() {} }); await settled(); out.out = TT.log(m); out.left = Battle.moveLeft(); out.speed = Battle.speedNow();
    TT.fresh(); const st = BattleMap.state(); st.tokens[TT.bram] = { x: 4, y: 5 }; BattleMap.update(); await settled();
    const m2 = TT.mark(); Terrain.drop(String(TT.bram), 9, 5, { own: true, clearFree() {} }); await settled(); out.in = TT.log(m2); out.leftIn = Battle.moveLeft();
    const m3 = TT.mark(); nextTurn(); clearTimeout(autoTimer); await settled(); out.end = TT.log(m3); TT.rig(null);
    return out;
  }, r);
  ok(r.left0 === 15 && /Bram is out of Priest's/.test(r.out) && r.speed === 30 && r.left === 10, 'Bram walks 15 ft out of the Priest\'s Spirit Guardians (5 in it): Speed 30 again, 10 ft left', r);
  ok(saves(r.in, 'Bram') === 1 && r.leftIn === 0 && saves(r.end, 'Bram') === 0, 'Bram walks 25 ft into it: one save at once, no movement left (half Speed), no second save at the end of the turn', r);
  ok(!errs.length, 'no page errors (4)', errs);
  await ev(() => { if (BattleMap.on()) BattleMap.toggle(); if (S.combat.active) endCombat(); });

  // ---------- 3: Undo of a campaign potion drunk before an Adventure visit ----------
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
  const undos = [];
  for (let k = 0; k < 3; k++) { await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await pause(1500); await settled(p); const s = await sheet(); undos.push(s); if (s.rows.length) break; }
  const s2 = undos[undos.length - 1];
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500); const items2 = await campItems();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200); const s3 = await sheet();
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500); const items3 = await campItems();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200); const s4 = await sheet();
  ok(items0.length === 1 && s0.rows.length === 1 && s0.rows[0].campaign, 'setup: the campaign gives the party a Potion of Healing; it is on the sheet', { items0, s0 });
  ok(+s1.hp > 8 && !s1.rows.length && items1 && items1.length === 0, 'Bram drinks it (HP up); the Adventure visit drops it from the campaign', { s1, items1 });
  ok(s2.hp === '8' && s2.rows.length === 1 && !s2.rows[0].campaign && s2.rows[0].give, 'Undo of the drink: the healing comes off and the potion is back on the sheet', undos);
  ok(items2.length === 1 && /Potion of Healing/.test(items2[0]), 'the next Adventure visit gives the party the potion again', items2);
  ok(s3.rows.length === 1 && s3.rows[0].campaign === items2[0].split(':')[1] && !s3.rows[0].give && s3.hp === '8', 'the sheet\'s potion is linked to the campaign\'s again (one row, no copy)', s3);
  ok(items3.length === 1 && s4.rows.length === 1, 'later visits give it only once', { items3, s4 });
  ok(!errs.length, 'no page errors (5)', errs);
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
