// Base-game rules, batch 8: combat feats (js/feats.js, js/reactions.js, js/equipment.js). Run: node tests/combat-feats.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    const dagger = { id: 11, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' };
    TT.hero = (name, cls, lvl, more) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '90', maxHp: '90', ac: '14', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18 }, saves: {}, spellAbility: 'cha', weapons: [dagger], trackers: [] }, more || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Vera', 'Wizard', 5, { subClass: 'Evoker', spellAbility: 'int', stats: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 } })); await sync();
    const W = (id, name, dice, type, ab, range) => ({ id, name, ability: ab || 'str', dmgDice: dice, dmgType: type, isProf: true, range: range || 'melee' });
    addAlly(); applyCharData(TT.hero('Kara', 'Fighter', 10, { hitDice: 'd10', spellAbility: '', stats: { str: 18, dex: 16, con: 14, int: 10, wis: 10, cha: 10 },
      feats: ['Great Weapon Master', 'Polearm Master', 'Shield Master', 'Charger', 'Sentinel', 'Speedy', 'Mage Slayer', 'Defensive Duelist', 'Dual Wielder'].map(name => ({ name })),
      weapons: [W(31, 'Greatsword', '2d6', 'Slashing'), W(32, 'Glaive', '1d10', 'Slashing'), W(33, 'Longsword', '1d8', 'Slashing'), W(34, 'Dagger', '1d4', 'Piercing', 'dex'), W(35, 'Rapier', '1d8', 'Piercing', 'dex')] }), { keepShared: true }); await sync();
    [TT.vera, TT.kara] = P.members.map(m => m.id); TT.sela = TT.kara; switchMember(TT.kara, true);
    const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: 900 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    S.spells = []; TT.sp = {}; ['Fire Bolt', 'Sacred Flame', 'Fireball'].forEach(n => { TT.sp[n] = add(n); });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.addTo = (who, n) => { switchMember(who, true); const d = SRDEngine.findSpell(n); S.spells.push({ id: 950 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    TT.fight = (foes, hp) => {
      if (S.combat.active) endCombat(); if (S.concentration) Spells.endConcentration('test'); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); switchMember(TT.sela, true);
      P.members.forEach(m => { switchMember(m.id, true); S.conditions = {}; S.effects = []; }); switchMember(TT.sela, true);
      const es = foes.map(f => TT.foe(f, hp)); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 5; });
      TT.to(TT.sela); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.to = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (isMemberId(id) && P.activeId !== id) switchMember(id, true); };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, slotSpell: false, haste: false, mainHaste: false, move: 0, dashes: 0 }); };
    TT.pick = txt => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => x.textContent.trim() === txt); if (b) b.click(); }, 5);
    TT.pickAll = list => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => list.some(t => x.textContent.trim().startsWith(t))); if (b) b.click(); }, 5);
    TT.pickSeq = list => { let k = 0; const t = setInterval(() => { if (k >= list.length) return clearInterval(t); if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => x.textContent.trim().startsWith(list[k])); if (b) { k++; b.click(); } }, 5); return t; };
    TT.slots = () => { for (let i = 1; i <= 9; i++) if (S.spellSlots[i]) S.spellSlots[i].used = 0; };
  });



  const run = async (name, f) => { try { return await ev(f); } catch (e) { ok(false, name + ' threw', e.message); return {}; } };
  // ---------- Polearm Master: Pole Strike ----------
  let r = await run('pole', () => {
    const es = TT.fight(['Ogre', 'Ogre']); TT.rig(0.9); let m0 = TT.mark(); rollAttack(32);
    const b = SpellFX.extras(es[0]).find(x => x.id === 'fx:Pole Strike'); const out = { has: Feats.has('Polearm Master'), btn: b && [b.cost, b.why] };
    m0 = TT.mark(); Battle.extra('fx:Pole Strike'); TT.rig(null); out.log = TT.log(m0); out.bonus = Battle.turn().bonus;
    out.again = !!SpellFX.extras(es[0]).find(x => x.id === 'fx:Pole Strike');
    return out; });
  ok(r.has && r.btn && r.btn[0] === 'bonus' && !r.btn[1], 'Polearm Master: Pole Strike appears after the Attack action with a Glaive', r.btn);
  ok(/Pole Strike/.test(r.log || '') && /1d4/.test(r.log || '') && /Bludgeoning/i.test(r.log || '') && r.bonus && !r.again, 'Pole Strike: 1d4 Bludgeoning with the Bonus Action, once', r.log);
  r = await run('pole2', () => { const es = TT.fight(['Ogre']); TT.rig(0.9); rollAttack(33); TT.rig(null); return !!SpellFX.extras(es[0]).find(x => x.id === 'fx:Pole Strike'); });
  ok(r === false, 'no Pole Strike after a Longsword attack');

  // ---------- Great Weapon Master: Hew ----------
  r = await run('hew', () => {
    const es = TT.fight(['Ogre', 'Ogre']); TT.rig(0.999); rollAttack(31);
    const b = SpellFX.extras(es[0]).find(x => x.id === 'fx:Hew'); const out = { btn: b && b.cost, text: b && b.text };
    const m0 = TT.mark(); Battle.extra('fx:Hew'); TT.rig(null); out.log = TT.log(m0); out.bonus = Battle.turn().bonus; return out; });
  ok(r.btn === 'bonus' && /Critical/.test(r.text || ''), 'Hew appears after a Greatsword critical', r.text);
  ok(/Hew/.test(r.log || '') && !/Heavy Weapon Mastery/.test(r.log || '') && r.bonus, 'Hew: a Bonus Action attack, without the +PB of the Attack action', r.log);
  r = await run('hew-kill', () => {
    const es = TT.fight(['Ogre', 'Ogre']); es[0].hp = 1; TT.rig(0.7); const m0 = TT.mark(); rollAttack(31); TT.rig(null);
    const b = SpellFX.extras(es[1]).find(x => x.id === 'fx:Hew'); return { hp: es[0].hp, text: b && b.text, log: TT.log(m0), pv: /Heavy Weapon Mastery/.test(TT.log(m0)) }; });
  ok(r.hp <= 0 && /0 HP/.test(r.text || ''), 'Hew appears after dropping a foe to 0 HP', r);
  ok(r.pv, 'the Attack action keeps Heavy Weapon Mastery damage', r.log);

  // ---------- Shield Master: Shield Bash ----------
  r = await run('bash', () => {
    const es = TT.fight(['Ogre']); Equip.hold('melee', 'main', '33'); FX.setShield(true); TT.rig(0.9); rollAttack(33); TT.rig(null);
    const bs = SpellFX.extras(es[0]).filter(x => /^fx:Shield Bash/.test(x.id)); const out = { n: bs.length, shield: !!S.shield };
    TT.rig(0.01); const m0 = TT.mark(); Battle.extra('fx:Shield Bash Prone'); TT.rig(null);
    out.log = TT.log(m0); out.prone = !!(es[0].conditions && es[0].conditions.prone); out.again = SpellFX.extras(es[0]).filter(x => /^fx:Shield Bash/.test(x.id)).length;
    FX.setShield(false); return out; });
  ok(r.n === 2 && r.shield, 'Shield Bash (Prone, Push) after a melee hit with a Shield', r);
  ok(r.prone && /STR save/.test(r.log || '') && r.again === 0, 'Shield Bash: a failed STR save knocks the foe Prone, once a turn', r.log);
  r = await run('bash2', () => { const es = TT.fight(['Ogre']); TT.rig(0.9); rollAttack(33); TT.rig(null); return SpellFX.extras(es[0]).filter(x => /^fx:Shield Bash/.test(x.id)).length; });
  ok(r === 0, 'no Shield Bash without a Shield');

  // ---------- Charger ----------
  r = await run('charge', () => {
    const es = TT.fight(['Ogre']); Battle.extra('fx:Charge'); TT.rig(0.9); let m0 = TT.mark(); rollAttack(33); const a = TT.log(m0);
    TT.fresh(); Battle.turn().attacks = 1; m0 = TT.mark(); rollAttack(33); TT.rig(null); return { a, b: TT.log(m0) }; });
  ok(/Charger/.test(r.a || '') && !/Charger/.test(r.b || ''), 'Charger: +1d8 on the next melee hit, once a turn', r.a);

  // ---------- Tactical Master ----------
  r = await run('tm', () => {
    const w = S.weapons.find(x => x.id === 33), pv0 = FX.attackPreview(w).notes.join('; ');
    const es = TT.fight(['Ogre']); const has = Feats.has('Tactical Master'); Battle.extra('fx:Tactical Master');
    const pv1 = FX.attackPreview(w).notes.join('; ');
    Battle.extra('fx:Tactical Master'); Battle.extra('fx:Tactical Master'); Battle.extra('fx:Tactical Master'); const pv2 = FX.attackPreview(w).notes.join('; ');
    return { has, pv0, pv1, pv2, st: S.fx.feats.tactical }; });
  ok(r.has && /Mastery: Push/.test(r.pv1 || '') && r.pv0 === r.pv2 && !r.st, 'Tactical Master: the switch swaps the mastery for Push, Sap, Slow, then back', r);

  // ---------- Defensive Duelist ----------
  r = await run('dd', () => {
    const es = TT.fight(['Ogre']); Equip.hold('melee', 'main', '35'); S.fx.reactionUsed = false; Battle.turn().reaction = false;
    const ac = FX.ac(), a = es[0].attacks.find(x => !/multi/i.test(x.name)) || es[0].attacks[0];
    const res = Reactions.onHit({ foe: es[0], attack: a, total: ac + 1, ac, roll: 10 });
    return { line: res && res.line, ac0: ac, ac1: FX.ac(), rng: ItemFX.defense(es[0], a, true).ac, mel: ItemFX.defense(es[0], a, false).ac, rx: !FX.reactionFree() }; });
  ok(/Defensive Duelist/.test(r.line || '') && r.ac1 > r.ac0 && r.rx, 'Defensive Duelist: Reaction for +PB AC when a melee hit would miss', r);
  ok(r.rng === -(r.ac1 - r.ac0) && r.mel === 0, 'Defensive Duelist AC counts only against melee attacks', r);

  // ---------- Speedy ----------
  r = await run('speedy', () => { const es = TT.fight(['Ogre']); const a = FX.defenseReasons(es[0]).dis.slice(); Reactions.inOA = true; const b = FX.defenseReasons(es[0]).dis.slice(); Reactions.inOA = false; return { a, b }; });
  ok(!r.a.includes('Speedy') && r.b.includes('Speedy'), 'Speedy: Opportunity Attacks against you have Disadvantage', r);

  // ---------- Sentinel ----------
  r = await run('sentinel', () => {
    const es = TT.fight(['Ogre']); TT.to(es[0].id); P.members.forEach(m => { if (m.data) { m.data.fx = m.data.fx || {}; m.data.fx.reactionUsed = false; } }); S.fx.reactionUsed = false;
    const idx = es[0].attacks.findIndex(x => !/multi/i.test(x.name)); TT.rig(0.95); const m0 = TT.mark(); enemyAttack(es[0].id, idx, TT.vera); TT.rig(null);
    return { log: TT.log(m0), active: P.activeId === TT.vera }; });
  ok(/Opportunity Attack \(Sentinel\)/.test(r.log || '') && /hits Vera/.test(r.log || ''), 'Sentinel: a foe next to Kara hits Vera, Kara makes an Opportunity Attack', r.log);
  ok(!/Heavy Weapon Mastery/.test(r.log || ''), 'a Reaction attack with a Heavy weapon gets no Heavy Weapon Mastery damage');
  r = await run('halt', () => {
    const es = TT.fight(['Ogre']); S.fx.reactionUsed = false; TT.rig(0.9); const m0 = TT.mark(); const held = Reactions.flees(es[0]); TT.rig(null); return { held, log: TT.log(m0) }; });
  ok(r.held === true && /Sentinel/.test(r.log || ''), 'Sentinel (Halt): an Opportunity Attack hit stops a fleeing foe', r.log);

  // ---------- Polearm Master: Reactive Strike (grid) ----------
  r = await run('reactive', () => {
    const es = TT.fight(['Ogre']); TT.to(es[0].id); switchMember(TT.kara, true); S.fx.reactionUsed = false; Equip.hold('melee', 'main', '32'); switchMember(TT.vera, true);
    TT.rig(0.9); const m0 = TT.mark(); Reactions.entering('e:' + es[0].id, { x: 0, y: 0 }, { x: 1, y: 0 }, (k, pos) => (pos.x === 0 ? 15 : 10)); TT.rig(null);
    const k = P.members.find(m => m.id === TT.kara); return { log: TT.log(m0), used: !!(k.data && k.data.fx && k.data.fx.reactionUsed) }; });
  ok(/Reactive Strike/.test(r.log || '') && /Glaive/.test(r.log || ''), 'Polearm Master: a foe entering Glaive reach draws a Reactive Strike', r.log);

  // ---------- Dual Wielder ----------
  r = await run('dw', () => {
    const es = TT.fight(['Ogre']); switchMember(TT.kara, true); Equip.hold('melee', 'main', '33'); Equip.hold('melee', 'off', '34');
    TT.rig(0.9); rollAttack(34); const bar = Equip.bar().find(x => /^oh:/.test(x.uid)); const m0 = TT.mark(); const res = Equip.offhand(); TT.rig(null);
    return { bar: bar && [bar.name, bar.why], log: TT.log(m0), bonus: Battle.turn().bonus }; });
  ok(r.bar && /Longsword/.test(r.bar[0]) && !r.bar[1], 'Dual Wielder: after the Dagger, the extra attack can use the Longsword', r.bar);
  ok(/Dual Wielder/.test(r.log || '') && r.bonus, 'Dual Wielder attack spends the Bonus Action', r.log);

  // ---------- Mage Slayer ----------
  r = await run('ms', () => { const es = TT.fight(['Ogre']); es[0].conc = { spell: 'Test' }; const a = Spells.enemySave(es[0], 'con', 10, 'damage', false).line; const b = Spells.enemySave(es[0], 'con', 10, 'effect', true).line; delete es[0].conc; return { a, b, left: (es[0].effects || []).length }; });
  ok(/Mage Slayer/.test(r.a || '') && !/Mage Slayer/.test(r.b || '') && r.left === 0, 'Mage Slayer: Disadvantage on the Concentration save only', r);

  // ---------- without the feats nothing changes ----------
  r = await run('none', () => { const es = TT.fight(['Ogre']); switchMember(TT.vera, true); const h = Feats.has('Sentinel'); TT.rig(0.999); rollAttack(11); TT.rig(null); return { h, x: SpellFX.extras(es[0]).map(x => x.id).filter(i => /Hew|Pole|Bash|Charge|Tactical/.test(i)) }; });
  ok(r.h === false && r.x && r.x.length === 0, 'a character without the feats gets no new buttons', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(fails ? `${fails}/${n} failed` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
