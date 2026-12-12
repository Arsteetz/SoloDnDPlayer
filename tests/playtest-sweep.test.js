// Playtest sweep of 2026-12-10 (CANDIDATES_REVIEW.md): one check per fixed candidate. Run: node tests/playtest-sweep.test.js
// Book packs: the Flame Tongue and Wand checks run only when modules/private/dmg/pack.js is there (skipped otherwise).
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

  // ---------- Fighter: Action Surge first, Second Wind at full HP ----------
  let r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Bandit', 100]], 5); TT.rig(TT.d(15));
    FX.use('Action Surge'); TT.atk('Greatsword', e); TT.atk('Greatsword', e); out.hp = e.hp; TT.rig(null);
    TT.fresh(); const sw = TT.res('Second Wind'), m = TT.mark(); out.ok = FX.use('Second Wind'); out.sw = [sw, TT.res('Second Wind')]; out.log = TT.log(m); out.bonus = Battle.turn().bonus;
    return out;
  });
  ok(r.hp < 100 - 10, 'FULLPLAY1-1: Action Surge pressed before the first attack still gives the second attack', r.hp);
  ok(r.ok === false && r.sw[0] === r.sw[1] && /full HP/.test(r.log) && !r.bonus, 'FULLPLAY1-2: Second Wind at full HP spends nothing', r);

  // ---------- Monsters: three Multiattack picks with the attack pressed again in between ----------
  r = await ev(async () => {
    const [e] = TT.fight([['Young Red Dragon']], 10, TT.bram); $('charHP').value = 500; $('charMaxHP').value = 500;
    TT.turnOf(e.id); const i = e.attacks.findIndex(a => a.name === 'Rend'), m = TT.mark(); TT.rig(TT.d(15));
    for (let k = 0; k < 3; k++) { Battle.foeArm(i); Battle.foeHit(TT.bram); }
    TT.rig(null); return (TT.log(m).match(/Rend → Bram/g) || []).length;
  });
  ok(r === 3, 'MONSTER1-1: pressing Rend again after its attack keeps it picked: three Rends', r);

  // ---------- spells: creature types, immunity, Thunderwave, Spirit Guardians, invisible caster, darts, cantrip dice ----------
  r = await ev(async () => {
    const out = {}; const [g, bd] = TT.fight([['Ghoul', 100], ['Bandit', 100]], 30, TT.vex); TT.spells(['Hold Person', 'Charm Person', 'Thunderwave', 'Fire Bolt', 'Magic Missile', 'Invisibility']);
    Battle.castUI(TT.ids['Hold Person']); out.ghoul = Battle.spellTargetWhy(Battle.armed, g.id); out.bandit = Battle.spellTargetWhy(Battle.armed, bd.id); Battle.disarm();
    TT.fresh(); let m = TT.mark(); TT.rig(TT.d(1)); castSpell(TT.ids['Charm Person'], { targets: [g.id] }); out.charm = TT.log(m); TT.rig(null);
    TT.fresh(); bd.dist = 5; m = TT.mark(); TT.rig(TT.d(1)); castSpell(TT.ids['Thunderwave'], { targets: [bd.id] }); await wait(30); TT.rig(null); out.tw = [bd.dist, TT.log(m)];
    out.sub = (Battle.items ? '' : '') + [...document.querySelectorAll('#btBottom .bt-act')].map(x => x.textContent).find(t => /Fire Bolt/.test(t)) || '';
    out.firebolt = (Battle.barItems ? '' : '');
    return out;
  });
  ok(/Humanoid/.test(r.ghoul || '') && !r.bandit, 'MONSTER3-1: Hold Person can\'t target an Undead (Ghoul); a Bandit is fine', r);
  ok(/immune to the Charmed condition: no save/.test(r.charm) && !/WIS save/.test(r.charm), 'MONSTER3-2: Charm Person on a Ghoul: the immunity, no save rolled', r.charm);
  ok(r.tw[0] === 15 && /pushed 10 ft/.test(r.tw[1]), 'MAP3-1: a failed Thunderwave save pushes the foe 10 ft', r.tw);

  r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Bandit', 100]], 30, TT.vex); TT.spells(['Fire Bolt', 'Magic Missile', 'Invisibility']); S.spells[0].damage = '1d10 Fire';   // as the Spells page fills it
    TT.fresh(); Battle.render(); await wait(60); out.sub = [...document.querySelectorAll('#btBottom .bt-act')].map(x => x.textContent.replace(/\s+/g, ' ')).filter(t => /Fire Bolt/.test(t)).join(' || ');
    setCondition('invisible', true, 'Invisibility', null, true); TT.fresh(); const m = TT.mark(); TT.rig(TT.d(15)); castSpell(TT.ids['Fire Bolt'], { targets: [e.id] }); TT.rig(null);
    out.inv = TT.log(m); out.after = !!(S.conditions.invisible);
    // two Bandits at 3 HP, all three darts at the first
    const [b1, b2] = TT.fight([['Bandit', 3], ['Bandit', 3]], 20, TT.vex); TT.spells(['Magic Missile']); const m2 = TT.mark(); TT.rig(0.999); castSpell(TT.ids['Magic Missile'], { targets: [b1.id] }); TT.rig(null);
    out.darts = TT.log(m2); out.b2 = b2.hp; return out;
  });
  ok(/2d10/.test(r.sub) && !/1d10/.test(r.sub), 'MAP1-6: the Fire Bolt button shows 2d10 at level 5', r.sub);
  ok(/Advantage: unseen attacker/.test(r.inv) && /Invisibility ends/.test(r.inv) && !r.after && r.inv.indexOf('Spell attack') < r.inv.indexOf('Invisibility ends'), 'MAP2-1: an invisible caster\'s Fire Bolt has Advantage, then Invisibility ends', r.inv);
  ok((r.darts.match(/already down/g) || []).length === 2 && (r.darts.match(/defeated/g) || []).length === 1 && r.b2 === 3, 'FULLPLAY2-1: darts at a foe an earlier dart dropped say so once, nothing more', r.darts);

  r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Bandit', 100]], 40, TT.cora); TT.spells(['Spirit Guardians']);
    const mv = Battle.turn().move; Battle.castUI(TT.ids['Spirit Guardians']); out.why = Battle.spellTargetWhy(Battle.armed, e.id); Battle.castUI(TT.ids['Spirit Guardians']);
    out.dist = e.dist; out.move = Battle.turn().move - mv; Battle.disarm(); return out;
  });
  ok(/move closer first/.test(r.why || '') && r.dist === 40 && r.move === 0, 'MAP3-3: Spirit Guardians doesn\'t walk the caster to a far foe; the card says why', r);

  // ---------- sight: species Darkvision, Blinded target label, cancel-out reasons ----------
  r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Bandit', 100]], 5, TT.bram); $('charSenses').value = '';
    out.senses = Light.senses(TT.bram); Light.setScene('dark');
    const m = TT.mark(); TT.rig(TT.d(15)); TT.atk('Greatsword', e); out.dark = TT.log(m); Light.setScene('bright');
    TT.fresh(); setEnemyCondition(e.id, 'blinded', true); const m2 = TT.mark(); TT.atk('Greatsword', e); out.blind = TT.log(m2); TT.rig(null);
    return out;
  });
  ok(/Darkvision/.test(r.senses) && !/can't see the target/.test(r.dark), 'MAP2-2: a Dwarf with an empty Senses box still has Darkvision in the dark', r);
  ok(/target blinded \(Bandit is Blinded\)/.test(r.blind) && !/unseen attacker/.test(r.blind), 'MAP2-3: Advantage against a Blinded foe is named for its condition', r.blind);

  // ---------- 0 HP: Spare the Dying, a foe's attack on a downed hero, massive damage, First aid resets ----------
  r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Ogre', 200]], 5, TT.cora); TT.spells(['Spare the Dying']);
    const vd = memberById(TT.vex).data; vd.hp = '0'; vd.conditions = { unconscious: { source: '0 HP' }, prone: { source: '0 HP' } }; vd.deathSaves = { successes: 0, failures: 1 };
    Battle.castUI(TT.ids['Spare the Dying']); if (Battle.armed) Battle.pick(TT.vex); out.ds = JSON.stringify(memberById(TT.vex).data.deathSaves);
    // the Ogre attacks the downed Vex
    TT.turnOf(e.id); const i = e.attacks.findIndex(a => /Greatclub/.test(a.name)); Battle.foeArm(i); const m = TT.mark(); TT.rig([TT.d(15), 0.001]); Battle.foeHit(TT.vex); TT.rig(null);
    out.hit = TT.log(m); out.ds2 = JSON.stringify((P.activeId === TT.vex ? S : memberById(TT.vex).data).deathSaves);
    // massive damage at 0 HP
    switchMember(TT.vex, true); S.deathSaves = { successes: 0, failures: 0 }; const m2 = TT.mark(); damagePlayer(70, 'Ogre'); out.massive = [TT.log(m2), S.deathSaves.failures];
    return out;
  });
  ok(r.ds === '{"successes":3,"failures":0}', 'DEATH1-1: Spare the Dying makes a dying ally Stable', r.ds);
  ok(/Greatclub → Vex/.test(r.hit) && /death save failure/.test(r.hit), 'DEATH1-2: a foe can attack a hero at 0 HP (a death save failure)', r);
  ok(r.massive[1] === 3 && /equals or exceeds/.test(r.massive[0]), 'DEATH1-2: damage at 0 HP of at least the Max HP kills', r.massive);

  r = await ev(async () => {
    const out = {}; TT.fight([['Bandit', 100]], 5, TT.bram); const m = TT.mark(); partyLongRest(); await partyShortRest(); out.log = TT.log(m); return out;
  });
  ok((r.log.match(/No (Short|Long) Rest during a fight/g) || []).length === 2, 'DEATH3-2: no rest in the middle of a fight', r.log);

  // ---------- Lay on Hands on a downed ally; a potion given to an ally ----------
  r = await ev(async () => {
    const out = {}; TT.fight([['Bandit', 100]], 5, TT.aldo); const bd = memberById(TT.bram).data; bd.hp = '0'; bd.conditions = { unconscious: { source: '0 HP' } };
    const pool = TT.res('Lay on Hands'); FX.use('Lay on Hands', null, { amount: 4 }); out.bram = memberById(TT.bram).data.hp; out.pool = [pool, TT.res('Lay on Hands')];
    // at full HP, no one hurt: nothing spent
    bd.hp = bd.maxHp; TT.fresh(); const m = TT.mark(); FX.use('Lay on Hands', null, { amount: 4 }); out.full = [TT.res('Lay on Hands'), TT.log(m)];
    return out;
  });
  ok(r.bram === '4' && r.pool[0] - r.pool[1] === 4, 'SHAPE3-1: Lay on Hands heals the downed ally', r);
  ok(r.full[0] === r.pool[1] && /full HP: nothing spent/.test(r.full[1]), 'SHAPE3-1: Lay on Hands with nobody hurt spends nothing', r.full);

  r = await ev(async () => {
    const out = {}; TT.fight([['Bandit', 100]], 5, TT.cora); $('newItemName').value = 'Potion of Healing'; $('newItemQty').value = '1'; addItem();
    const bd = memberById(TT.bram).data; bd.hp = '0'; bd.conditions = { unconscious: { source: '0 HP' } };
    const pr = FX.use('Potion of Healing'); await wait(20); out.modal = $('modalOverlay').style.display === 'flex' ? $('modalContent').textContent : '';
    const btn = [...document.querySelectorAll('#modalContent .modal-choice-btn')].find(x => x.dataset.id === TT.bram); if (btn) btn.click(); await wait(30);
    out.bram = memberById(TT.bram).data.hp; out.left = S.inventory.filter(i => /Potion of Healing/.test(i.name)).reduce((a, i) => a + (parseInt(i.qty) || 0), 0); return out;
  });
  ok(/Bram/.test(r.modal) && +r.bram > 0 && r.left === 0, 'ITEMS2-1: a Potion of Healing can be given to a downed ally', r);

  // ---------- summons: a familiar dropped by massive damage gets no "you die" line ----------
  r = await ev(async () => {
    TT.fight([['Ogre', 200]], 5, TT.vex); TT.spells(['Find Familiar']); const m0 = P.members.length;
    Summons.summon('Find Familiar', { slug: 'cat' });
    await wait(30); const f = P.members.find(m => m.summon); if (!f) return { none: true, n: P.members.length - m0 };
    switchMember(f.id, true); const m = TT.mark(); damagePlayer(50, 'Ogre', true); await wait(30); return { log: TT.log(m), gone: !memberById(f.id) };
  });
  ok(!r.none && (!/You die instantly|Roll death saves/.test(r.log) && r.gone), 'SHAPE2-1: a familiar at 0 HP disappears with no death or "you die" line', r);

  // ---------- Divine Smite: nothing spent when armed; a turn end clears it ----------
  r = await ev(async () => {
    const out = {}; const [e] = TT.fight([['Bandit', 100]], 5, TT.aldo); const free = TT.res("Paladin's Smite"), slots = S.spellSlots[1].used;
    FX.use('Divine Smite'); out.armed = !!S.fx.on['Divine Smite']; out.spent = [free - TT.res("Paladin's Smite"), S.spellSlots[1].used - slots];
    const m = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.end = TT.log(m); switchMember(TT.aldo, true); out.after = !!(S.fx.on || {})['Divine Smite'];
    return out;
  });
  ok(r.armed && r.spent[0] === 0 && r.spent[1] === 0, 'HALF1-1: arming Divine Smite spends nothing', r);
  ok(/Divine Smite was not used this turn/.test(r.end) && !r.after, 'HALF1-3: an armed smite is dropped at the end of the turn', r);

  // ---------- map: a legendary move on the grid ----------
  r = await ev(async () => {
    const [e] = TT.fight([['Adult Red Dragon']], 15, TT.vex); if (!BattleMap.active || !BattleMap.active()) BattleMap.toggle(); await wait(50);
    const st = BattleMap.state(); st.tokens[TT.vex] = { x: 3, y: 9 }; st.tokens['e:' + e.id] = { x: 8, y: 9 }; BattleMap.update();
    const d0 = BattleMap.feet(e, TT.vex); const ok1 = Range.foeShift(e, TT.vex, 10, 40, 'Pounce'); const d1 = BattleMap.feet(e, TT.vex);
    BattleMap.toggle(); return { d0, d1, ok1 };
  });
  ok(r.ok1 === true && r.d1 <= 10 && r.d0 > 10, 'MONSTER2-1: a legendary "move up to half its Speed" works on the grid map', r);

  // ---------- items from the DMG pack (skipped without it) ----------
  r = await ev(async () => {
    if (!SRDEngine.features.itemDef || !(SRDEngine.ITEMS || {})['flame-tongue']) return { skip: true };
    const out = {}; TT.fight([['Bandit', 100]], 20, TT.vex); $('newItemName').value = 'Wand of Magic Missiles'; $('newItemQty').value = '1'; addItem();
    const w = FX.extraActions().find(x => x.name === 'Wand of Magic Missiles'); const m = TT.mark(); if (w) w.run(); await wait(30);
    out.wand = TT.log(m); out.modal = $('modalOverlay').style.display === 'flex'; if (out.modal) closeModal(); Battle.disarm();
    // Flame Tongue: no fire until lit
    switchMember(TT.bram, true); TT.fresh(); S.inventory.push({ id: 'ft', name: 'Flame Tongue', qty: 1, itemId: 'flame-tongue', attuned: true }); S.weapons = [Object.assign(TT.wp('Flame Tongue Longsword'), { itemId: 'flame-tongue' })]; FX.invalidate();
    const [e] = TT.fight([['Bandit', 200]], 5, TT.bram); TT.rig(TT.d(15)); let m2 = TT.mark(); TT.atk('Flame Tongue Longsword', e); out.unlit = TT.log(m2);
    TT.fresh(); const li = FX.extraActions().find(x => /^Light Flame Tongue/.test(x.name)); if (li) li.run(); out.bonus = Battle.turn().bonus;
    m2 = TT.mark(); TT.atk('Flame Tongue Longsword', e); out.lit = TT.log(m2); TT.rig(null); return out;
  });
  if (r.skip) console.log('SKIP ITEMS1-1 / ITEMS3-1: the DMG pack is not here');
  else {
    ok(!/0 charges left/.test(r.wand) && r.modal, 'ITEMS3-1: a wand put in the Inventory has its charges', r.wand);
    ok(!/fire \(Flame Tongue\)/i.test(r.unlit) && /fire \(Flame Tongue\)/i.test(r.lit) && r.bonus, 'ITEMS1-1: Flame Tongue adds Fire only after a Bonus Action lights it', r);
  }

  // ---------- level-up with Max HP typed by hand; Undo takes the whole level-up back ----------
  r = await ev(async () => {
    if (S.combat.active) endCombat(); switchMember(TT.bram, true); await wait(1200);
    const max0 = +$('charMaxHP').value, t = TT.answer(); $('charLevelNum').value = 3; await Promise.race([handleLevelChange(), wait(8000)]); clearInterval(t);
    if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow(); await wait(1500); Undo.flush();
    return { max0, max1: +$('charMaxHP').value, lvl: charLevel() };
  });
  ok(r.lvl === 3 && r.max1 === r.max0 + 9, 'FULLPLAY1-3: a level-up raises a hand-typed Max HP by the rules\' amount (d10 average 6, CON +2, Dwarf +1)', r);
  await Promise.all([p.waitForNavigation({ timeout: 20000 }).catch(() => 0), ev(() => Undo.undo())]); await settled(p); await new Promise(res => setTimeout(res, 800));
  r = await ev(() => ({ lvl: charLevel(), max: $('charMaxHP').value }));
  ok(r.lvl === 2, 'ADVENTURE3-1: one Undo takes the whole level-up back', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
