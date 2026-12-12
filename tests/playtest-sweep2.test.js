// Playtest sweep 2 of 2026-12-11 (SWEEP.md, sweep2-fixes/FINDINGS.md): one check per fixed candidate. Run: node tests/playtest-sweep2.test.js
// Needs the book packs (phb, 3p Zephyr): those checks are skipped when the pack is not there.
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

  // ---------- spells ----------
  let r = await ev(async () => {
    const [b1, b2] = TT.fight([['Bandit', 6], ['Bandit', 6]], 30, TT.vex); TT.spells(['Eldritch Blast', 'Magic Missile', 'Spare the Dying', 'Fire Bolt']);
    const m = TT.mark(); TT.rig(0.999); castSpell(TT.ids['Eldritch Blast'], { targets: [b1.id] }); TT.rig(null);
    const out = { eb: TT.log(m), b1: b1.hp, b2: b2.hp };
    TT.fresh(); b2.hp = 60; const m2 = TT.mark(); castSpell(TT.ids['Magic Missile'], { targets: [b2.id] }); out.mm = TT.log(m2);
    return out;
  });
  ok(r.b1 === 0 && r.b2 < 6 && /goes to Bandit/.test(r.eb) && !/already down\.$/m.test(r.eb), 'CASTER2-1: the second beam goes to the other foe when the first one drops', r.eb);
  ok(!/Save DC/.test(r.mm) && /Magic Missile/.test(r.mm), 'SHAPE3-7: Magic Missile\'s log has no Save DC line', r.mm);
  r = await ev(async () => {
    TT.fight([['Bandit', 60]], 30, TT.vex); switchMember(TT.cora, true); $('charHP').value = 0; hpChanged(true); switchMember(TT.vex, true); TT.fresh();
    const m = TT.mark(); castSpell(TT.ids['Spare the Dying'], { targets: [TT.cora] }); return TT.log(m);
  });
  ok(/Spare the Dying/.test(r) && !/Save DC/.test(r), 'DEATH2-2: Spare the Dying\'s log has no Save DC or spell attack line', r);
  r = await ev(async () => {
    const [b] = TT.fight([['Bandit', 60]], 30, TT.vex); S.choices = Object.assign({}, S.choices, { Metamagic: ['Distant Spell'] });
    S.trackers.push({ id: 777001, name: 'Font of Magic', max: 5, used: 0 }); Metamagic.toggle('Distant Spell');
    const m = TT.mark(); TT.rig(0.7); castSpell(TT.ids['Fire Bolt'], { targets: [b.id] }); TT.rig(null); const lines = [...$('log').children].slice(m).map(x => x.textContent);
    S.trackers = S.trackers.filter(t => t.id !== 777001); delete S.choices.Metamagic; Metamagic.clear();
    return { meta: lines.findIndex(l => /Metamagic/.test(l)), cast: lines.findIndex(l => /casts Fire Bolt/.test(l)), lines };
  });
  ok(r.meta >= 0 && r.cast > r.meta, 'CASTER2-3: the Metamagic line comes before its spell\'s lines', r.lines);

  // ---------- monsters ----------
  r = await ev(async () => {
    const [t, o] = TT.fight([['Troll', 2], ['Ogre', 59]], 5, TT.bram); o.dist = 80;
    const m = TT.mark(); TT.rig(0.9); TT.atk('Greatsword', t); TT.rig(null); const at0 = t.hp;
    TT.turnOf(t.id); return { at0, hp: t.hp, cur: String((S.combat.order[S.combat.turn] || {}).id) === String(t.id), active: S.combat.active, log: TT.log(m) };
  });
  ok(r.at0 === 0 && r.cur && r.hp > 0 && r.active && /not dead yet/.test(r.log) && /regenerates/.test(r.log), 'MONSTER2-2: a Troll at 0 HP gets its turn and regenerates', r);
  r = await ev(async () => {
    const [t] = TT.fight([['Troll', 2]], 30, TT.vex); const m = TT.mark();
    TT.rig(0.9); castSpell(TT.ids['Fire Bolt'], { targets: [t.id] }); TT.rig(null); const live1 = S.combat.active;
    for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(t.id); k++) nextTurn();     // its own timer ends the dead Troll's turn (not cleared here)
    await wait(900); return { live1, hp: t.hp, active: S.combat.active, log: TT.log(m) };
  });
  ok(r.live1 && r.hp === 0 && !r.active && /doesn't regenerate/.test(r.log) && /dies/.test(r.log), 'MONSTER2-2: a Troll at 0 HP that took Fire damage dies at the start of its turn, and the fight ends', r);
  r = await ev(async () => {
    const [t] = TT.fight([['Troll', 40]], 30, TT.vex); const m = TT.mark();
    TT.rig(0.9); castSpell(TT.ids['Fire Bolt'], { targets: [t.id] }); TT.rig(null); const hp = t.hp;
    TT.turnOf(t.id); await wait(50); return { hp, after: t.hp, log: TT.log(m) };
  });
  ok(r.hp < 40 && r.after === r.hp && /doesn't regenerate this turn/.test(r.log), 'MONSTER2-3: Fire damage stops the Troll\'s next regeneration by itself', r);
  r = await ev(async () => {
    const [d] = TT.fight([['Adult Red Dragon', 256]], 5, TT.vex); TT.turnOf(d.id); d.uses = { 'Fire Breath': 'spent' }; Battle.render(); await wait(50);
    const b = [...document.querySelectorAll('button.bt-act')].find(x => /Fire Breath/.test(x.textContent));
    const blocked = b ? b.className : null; delete d.uses['Fire Breath']; Battle.render(); await wait(30);
    const b2 = [...document.querySelectorAll('button.bt-act')].find(x => /Fire Breath/.test(x.textContent));
    return { blocked, why: b && b.dataset.why, ready: b2 ? b2.className : null };
  });
  ok(/blocked/.test(r.blocked || '') && /recharged/.test(r.why || '') && !/blocked/.test(r.ready || 'blocked'), 'MONSTER2-4: a spent Recharge ability is greyed on the action bar, a recharged one is not', r);
  r = await ev(async () => {
    const [e] = TT.fight([['Fire Elemental', 93]], 5, TT.aldo); TT.spells(['Divine Favor']); castSpell(TT.ids['Divine Favor']); const eff = S.effects.map(x => x.name);
    const m = TT.mark(); TT.rig(0.7); TT.atk('Longsword', e); TT.rig(null); return { eff, log: TT.log(m) };
  });
  ok(r.eff.includes('Divine Favor') && /Radiant \(Divine Favor\)/.test(r.log), 'MONSTER3-3: Divine Favor adds 1d4 Radiant to a weapon hit', r);

  // ---------- light, conditions, death ----------
  r = await ev(async () => {
    const [e] = TT.fight([['Bandit', 60]], 30, TT.cora); setEnemyCondition(e.id, 'invisible', true); TT.spells(['Faerie Fire']);
    TT.rig(0.05); castSpell(TT.ids['Faerie Fire'], { targets: [e.id] }); TT.rig(null);
    switchMember(TT.bram, true); TT.turnOf(TT.bram); TT.fresh(); e.dist = 5; const m = TT.mark(); TT.rig(0.6); TT.atk('Greatsword', e); TT.rig(null);
    return { ff: (e.effects || []).some(x => x.name === 'Faerie Fire'), log: TT.log(m) };
  });
  ok(r.ff && /Advantage/.test(r.log) && !/cancel out/.test(r.log) && !/Invisible/.test(r.log), 'MAP2-4: Faerie Fire cancels an invisible foe\'s Disadvantage: the attack has Advantage', r.log);
  r = await ev(async () => {
    TT.fight([['Bandit', 60]], 30, TT.bram); switchMember(TT.cora, true); $('charHP').value = 0; S.deathSaves = { successes: 0, failures: 3 }; hpChanged(true); switchMember(TT.bram, true); Battle.render(); await wait(30);
    const card = [...document.querySelectorAll('.bt-pc')].find(x => x.dataset.member === String(TT.cora));
    return card ? card.querySelector('.bt-pc-meta').textContent : null;
  });
  ok(/Dead/.test(r || ''), 'DEATH1-4: a dead ally\'s card says Dead (not only Unconscious)', r);
  r = await ev(async () => {
    if (S.combat.active) endCombat(); switchMember(TT.vex, true); const m = TT.mark(); for (let i = 0; i < 6; i++) changeExhaustion(1);
    const out = { hp: $('charHP').value, ds: S.deathSaves, dead: memberDead(P.members.find(x => x.id === TT.vex)), log: TT.log(m) };
    S.exhaustion = 0; TT.heal(); return out;
  });
  ok(r.hp === '0' && r.dead && /Exhaustion 6/.test(r.log), 'DEATH3-3: Exhaustion 6 kills the hero (0 HP, three failures)', r);
  r = await ev(async () => {
    const [e] = TT.fight([['Bandit', 60]], 30, TT.cora); switchMember(TT.bram, true); S.conditions.paralyzed = { source: 'manual' }; switchMember(TT.cora, true);
    setEnemyCondition(e.id, 'paralyzed', true);
    const m = TT.mark(); TT.turnOf(TT.bram); const a = TT.log(m); const m2 = TT.mark(); TT.turnOf(e.id); const b = TT.log(m2);
    switchMember(TT.bram, true); delete S.conditions.paralyzed; return { a, b };
  });
  ok(/Bram's turn.*Paralyzed.*the turn is lost/s.test(r.a), 'CONC1-1: a paralyzed hero\'s turn is announced as lost', r.a);
  ok(/Bandit\*{0,2}'s turn\..*Paralyzed.*the turn is lost/s.test(r.b), 'CONC1-1: a paralyzed foe\'s turn is announced as lost', r.b);
  r = await ev(async () => {
    const [e] = TT.fight([['Ogre', 200]], 5, TT.bram); e.conditions = Object.assign(e.conditions || {}, { grappled: { source: TT.bram, pc: true, dc: 13 } });
    TT.turnOf(TT.cora); const held = !!(e.conditions || {}).grappled; Range.push(e, 5); return { held, after: !!(e.conditions || {}).grappled, d: Range.dist(e) };
  });
  ok(r.held && !r.after, 'COND-2 (COND3): an ally\'s push out of reach ends the grapple at once', r);
  r = await ev(async () => {
    const [e] = TT.fight([['Ogre', 200]], 5, TT.bram); e.conditions = Object.assign(e.conditions || {}, { grappled: { source: TT.bram, pc: true, dc: 13 } });
    TT.turnOf(TT.cora); e.dist = 15; Grapple.check(); return !!(e.conditions || {}).grappled;   // Cora stepping back (no push): Bram still holds it
  });
  ok(r === true, 'COND-2 (COND3): the grapple is kept when only another hero moves', r);

  r = await ev(async () => {
    if (S.combat.active) endCombat(); switchMember(TT.bram, true); const out = {};
    const down = () => { $('charHP').value = 0; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); };
    down(); S.exhaustion = 2; let m = TT.mark(); TT.rig(TT.d(10)); rollDeathSave(); TT.rig(null); out.exh = { log: TT.log(m), ds: Object.assign({}, S.deathSaves) };
    S.exhaustion = 0; down(); S.fx = S.fx || {}; S.fx.inspiration = { die: '1d8', from: 'Lyra' }; m = TT.mark(); TT.rig([TT.d(8), 0.999]); rollDeathSave(); TT.rig(null);
    out.bi = { log: TT.log(m), ds: Object.assign({}, S.deathSaves), left: !!S.fx.inspiration };
    down(); m = TT.mark(); TT.rig(TT.d(20)); rollDeathSave(); TT.rig(null); out.nat20 = { log: TT.log(m), hp: $('charHP').value };
    TT.heal(); return out;
  });
  ok(r.exh.ds.failures === 1 && /-4 \(Exhaustion\) = 6/.test(r.exh.log), 'DEATH3-4: Exhaustion counts on a death save (10 - 4 = 6, a failure)', r.exh);
  ok(r.bi.ds.successes === 1 && /Bardic Inspiration from Lyra \+8/.test(r.bi.log) && !r.bi.left, 'DEATH1-5: Bardic Inspiration turns a failed death save (8 + 8) into a success', r.bi);
  ok(r.nat20.hp === '1' && /natural 20/.test(r.nat20.log), 'death save: a natural 20 still gives 1 HP', r.nat20);

  // ---------- party members: Bardic Inspiration's ally, Shapechange, Bow Prowess, Moon Druid ----------
  r = await ev(async () => {
    if (S.combat.active) endCombat(); switchMember(TT.aldo, true);
    applyCharData(TT.hero('Aldo', 'Bard', 3, { abil: 'cha' }), { keepShared: true }); await TT.sync(); switchMember(TT.aldo, true);
    const m = TT.mark(); FX.use('Bardic Inspiration'); await wait(50);
    const title = $('modalOverlay').style.display === 'flex' ? $('modalOverlay').textContent : '';
    const btn = [...document.querySelectorAll('#modalContent .modal-choice-btn')].find(x => /Cora/.test(x.textContent)); if (btn) btn.click(); await wait(50);
    if ($('modalOverlay').style.display === 'flex') closeModal();
    return { title: title.slice(0, 200), log: TT.log(m) };
  });
  ok(/which ally/.test(r.title) && /Vex/.test(r.title) && /Cora gets a 1d6/.test(r.log), 'BUFF-3: an ally Bard picks which ally gets Bardic Inspiration', r);
  r = await ev(async () => {
    switchMember(TT.vex, true); S.fx = S.fx || {}; const keep = S.fx.wild; S.fx.wild = { spell: 'Shapechange', slug: 'brown-bear', by: TT.vex };
    const m = TT.mark(); const res = WildShape.use({}, () => true); const log = TT.log(m); if (keep) S.fx.wild = keep; else delete S.fx.wild; return { res, log };
  });
  ok(r.res === false && /can't use Wild Shape while transformed by Shapechange/.test(r.log), 'SHAPE1-1: no Wild Shape on top of a Shapechange form', r);
  const zephyr = await ev(() => !!(window.PACK_CLASSES || {}).Zephyr || /Zephyr/.test(JSON.stringify(Object.keys((SRDEngine.features && SRDEngine.features.CLASSES) || {}))));
  r = await ev(async () => {
    switchMember(TT.vex, true);
    applyCharData(TT.hero('Zed', 'Zephyr', 3, { sub: 'Adamant Arrow', stats: { str: 10, dex: 16, con: 12, int: 10, wis: 12, cha: 10 } }), { keepShared: true }); await TT.sync();
    const p = FX.profile(), wp = SRDEngine.features.weaponProfile(p, { name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', range: 'ranged', isProf: true });
    const sw = SRDEngine.features.weaponProfile(p, { name: 'Greatsword', ability: 'str', dmgDice: '2d6', dmgType: 'Slashing', range: 'melee', isProf: true });
    return { tr: p.training, hit: wp.toHit, pb: p.pb, dex: p.mods.dex, why: wp.why, swWhy: sw.why };
  });
  ok(r.tr && r.tr.martialBow && r.hit === r.dex + r.pb && !r.why.some(w => /no proficiency/.test(w)) && r.swWhy.some(w => /no proficiency/.test(w)), 'HALF1-5: Bow Prowess gives proficiency with a Longbow (not with a Greatsword)', r);
  r = await ev(async () => {
    switchMember(TT.vex, true);
    applyCharData(TT.hero('Vex', 'Druid', 3, { sub: 'Circle of the Moon', abil: 'wis' }), { keepShared: true }); await TT.sync();
    if (!S.spells.some(s => s.name === 'Cure Wounds')) S.spells.push({ id: 777003, name: 'Cure Wounds', level: '1', prepared: true });
    const cw = S.spells.find(s => s.name === 'Cure Wounds'); if (!S.spells.some(s => s.name === 'Thunderwave')) S.spells.push({ id: 777002, name: 'Thunderwave', level: '1', prepared: true });
    const tw = S.spells.find(s => s.name === 'Thunderwave');
    const forms = WildShape.forms ? WildShape.forms() : []; S.fx = S.fx || {}; S.fx.wild = { slug: 'wolf', name: 'Wolf' };
    const out = { cw: !!cw, notes: cw && cw.notes, cwWhy: WildShape.blocked(cw), twWhy: WildShape.blocked(tw) }; delete S.fx.wild; return out;
  });
  ok(r.cw && r.cwWhy === '' && /no spells in Beast form/.test(r.twWhy), 'CASTER3-1: a Moon Druid casts Cure Wounds in a Beast form, other spells stay blocked', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
