// Five follow-ups from the area-cover/Spirit Guardians thread (2026-12-10): Undo after the Adventure page synced the step, a foe's area
// takes cover from its point of origin, the Heroic Inspiration "kept" line after the caster's own save in their Fireball, Conjure
// Animals' once-a-turn mark in a new fight, and Spirit Guardians (no save when cast; half Speed in it). Run: node tests/undo-sync-five.test.js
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

  // ---------- 2: a foe's area takes cover from its point of origin, not from the foe ----------
  // The Mage stands left of a wall that is between it and Bram; its Fireball's point of origin can be past the wall's end, where Bram has no cover.
  let r = await ev(() => { const [mage] = TT.fight([['Mage', 300]], 30, TT.bram); return mage.id; });
  await tokens({ ['e:' + r]: { x: 2, y: 10 }, [await ev(() => TT.bram)]: { x: 12, y: 10 } });
  r = await ev(id => {
    Terrain.setEdge(10, 10, 'v', true); BattleMap.update(); const e = S.enemies.find(x => x.id === id), out = {};
    out.fromFoe = Terrain.cover(e, TT.bram); const m = TT.mark(); TT.rig(TT.d(10)); Monsters.use(id, 'Fireball', [TT.bram]); TT.rig(null); out.log = TT.log(m); return out;
  }, r);
  ok(/half|three-quarters|total/.test(r.fromFoe) && /Bram: Dexterity Save \(Fireball\)/.test(r.log) && !/cover/.test(r.log.split('\n').find(l => /Bram: Dexterity Save/.test(l)) || ''), 'a foe\'s Fireball: Bram has cover from the Mage (the wall) but none from the point of origin it picks: no +2', r);
  // a wall between the only possible points and Bram: the cover counts
  r = await ev(() => { const [hh] = TT.fight([['Hell Hound', 300]], 5, TT.bram); return hh.id; });
  await tokens({ ['e:' + r]: { x: 10, y: 10 }, [await ev(() => TT.bram)]: { x: 12, y: 10 } });
  r = await ev(id => { Terrain.setEdge(12, 10, 'v', true); BattleMap.update(); const m = TT.mark(); TT.rig(TT.d(10)); Monsters.use(id, 'Fire Breath', [TT.bram]); TT.rig(null); return TT.log(m); }, r);
  ok(/Bram: Dexterity Save \(Fire Breath\)[^\n]*\+\d cover/.test(r) || /Total Cover/.test(r), 'a Cone from the foe: a wall between its origin and Bram still gives cover', r);
  await ev(() => { if (BattleMap.on()) BattleMap.toggle(); });

  // ---------- 3: the kept Heroic Inspiration line follows the caster's own save in their Fireball ----------
  r = await ev(async () => {
    const [e] = TT.fight([['Bandit', 300]], 20, TT.vex); TT.spells(['Fireball']); S.fx = S.fx || {}; S.fx.heroic = true; S.fx.spend = {}; S.fx.spendHint = {};
    if (!BattleMap.on()) BattleMap.toggle(); await wait(50); Terrain.clear();
    const st = BattleMap.state(); P.members.forEach((m, k) => { st.tokens[m.id] = { x: 1 + k * 2, y: 1 }; }); st.tokens[TT.vex] = { x: 8, y: 8 }; st.tokens[TT.bram] = { x: 9, y: 9 }; st.tokens['e:' + e.id] = { x: 10, y: 8 }; BattleMap.update();
    Battle.castUI(TT.ids['Fireball']); Areas.choose(Areas.placeAt(Areas.of(S.spells[0]), 9, 9));
    const m = TT.mark(); TT.rig(TT.d(6)); Battle.castPicked(); TT.rig(null); await wait(20); if (BattleMap.on()) BattleMap.toggle();
    return [...$('log').children].slice(m).map(x => x.textContent);
  });
  { const iv = r.findIndex(l => /Vex: Dexterity Save \(Fireball/.test(l)), ik = r.findIndex(l => /kept Heroic Inspiration/.test(l));
    ok(iv >= 0 && ik === iv + 1, 'the "kept Heroic Inspiration" line comes right after the caster\'s own save line', r.map(l => l.slice(0, 70))); }

  // ---------- 4: Conjure Animals' once-a-turn mark doesn't carry into a new fight ----------
  r = await ev(() => { const [e] = TT.fight([['Bandit', 300]], 10, TT.cora); TT.spells(['Conjure Animals']); TT.rig(TT.d(2)); TT.cast('Conjure Animals', [e.id]); TT.rig(null);
    const h = (e.spellHolds || []).find(x => x.spell === 'Conjure Animals'); if (!h) return 'no hold';
    h.hitKey = `${S.combat.round}:${S.combat.turn}`; endCombat(); startCombat(); clearTimeout(autoTimer); return h.hitKey === undefined; });
  ok(r === true, 'a new fight clears Conjure Animals\' once-a-turn mark', r);

  // ---------- 5: Spirit Guardians: no save when cast; Speed halved in it ----------
  r = await ev(() => {
    const out = {}; const [e, far] = TT.fight([['Bandit', 100], ['Bandit', 100]], 10, TT.cora); far.dist = 30; TT.spells(['Spirit Guardians']);
    out.speed0 = Range.foeSpeed(e); const m = TT.mark(); TT.rig(TT.d(2)); TT.cast('Spirit Guardians', [e.id]); out.cast = TT.log(m); out.hpCast = e.hp;
    out.speed = Range.foeSpeed(e); out.farSpeed = Range.foeSpeed(far);
    TT.turnOf(e.id); nextTurn(); clearTimeout(autoTimer); out.hpEnd = e.hp;
    e.dist = 30; TT.turnOf(e.id); nextTurn(); clearTimeout(autoTimer); out.speedOut = Range.foeSpeed(e); TT.rig(null);
    return out;
  });
  ok(r.hpCast === 100 && !/Bandit WIS save/.test(r.cast), 'Spirit Guardians: the foe already inside makes no save and takes no damage when it is cast', r);
  ok(r.speed0 === 30 && r.speed === 15 && r.farSpeed === 30, 'Spirit Guardians: a foe in the Emanation has half Speed; one outside does not', r);
  ok(r.hpEnd < 100, 'Spirit Guardians: it still deals its damage when the foe ends its turn there', r);
  ok(r.speedOut === 30, 'Spirit Guardians: a foe that has left the Emanation has its Speed back', r);
  ok(!errs.length, 'no page errors', errs);

  // ---------- 1: Undo after the Adventure page synced the step ----------
  await ev(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  await ev(() => { applyCharData({ version: 3, name: 'Bram', level: '3', appliedLevel: 3, className: 'Fighter', subClass: '', race: 'Human', hp: '28', maxHp: '28', ac: '16', speed: '30', hitDice: 'd10', autoHP: false, stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] }); saveNow(); });
  const pause = ms => new Promise(res => setTimeout(res, ms));
  const camp = () => ev(() => { const o = JSON.parse(localStorage.getItem('soloDndCampaignParty') || 'null'); return o ? Object.values(o.members).map(m => m.hp).join() : null; });
  await pause(1200); await p.goto(`file://${ROOT}/engine.html`); await settled(p); await ev(() => { addMyCharacter(); startCampaign(); }); await settled(p);
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200);
  await ev(() => damagePlayer(20, 'test')); await pause(1200);
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500);
  const hpCamp = await camp();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200);
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), ev(() => Undo.undo())]); await settled(p); await pause(1500); await settled(p);
  r = await ev(() => ({ hp: $('charHP').value, label: Undo.label(), log: [...$('log').children].slice(-3).map(x => x.textContent).join(' | ') }));
  await p.goto(`file://${ROOT}/engine.html`); await settled(p); await pause(500); const hpBack = await camp();
  await p.goto(`file://${ROOT}/index.html`); await settled(p); await pause(1200); const hpAfter = await ev(() => $('charHP').value);
  ok(hpCamp === '8', 'the Adventure visit took the damage into the campaign', hpCamp);
  ok(r.hp === '28', 'Undo after the sync takes the damage back on the sheet (it is not synced back in)', r);
  ok(hpBack === '28' && hpAfter === '28', 'the next Adventure visit takes the undone HP into the campaign, and the sheet keeps it', { hpBack, hpAfter });
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
