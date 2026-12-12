// Base-game rules, batch 5 (SRD 5.2.1 spells): Polymorph, True Polymorph, Shapechange, Animal Shapes (js/polymorph.js), Confusion and
// Eyebite (js/spellrules.js). Run: node tests/polymorph.test.js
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
    applyCharData(TT.hero('Sela', 'Sorcerer', 17)); await sync();
    addAlly(); applyCharData(TT.hero('Bram', 'Fighter', 10, { hitDice: 'd10', spellAbility: '', stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 } }), { keepShared: true }); await sync(); saveNow();
    [TT.sela, TT.bram] = P.members.map(m => m.id); switchMember(TT.sela, true);
    const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: 900 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    S.spells = []; TT.sp = {}; ['Fire Bolt', 'Polymorph', 'True Polymorph', 'Shapechange', 'Animal Shapes', 'Confusion', 'Eyebite'].forEach(n => { TT.sp[n] = add(n); });
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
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


  // ---------- Polymorph on a foe ----------
  let r = await ev(async () => {
    const out = {}; TT.slots(); const es = TT.fight(['Ogre', 'Bandit']); const e = es[0];
    TT.rig(0.01); let t = TT.pickSeq(['Ogre', 'Giant Boar']); let m0 = TT.mark(); castSpell(TT.sp['Polymorph']); await settled(); clearInterval(t); TT.rig(null);
    out.cast = TT.log(m0); out.form = [e.monster, e.name, e.ac, e.poly && e.poly.temp, (e.attacks || []).map(a => a.name).join()];
    out.conc = S.concentration && S.concentration.spell;
    m0 = TT.mark(); out.hit1 = damageEnemy(e, 30); out.hp1 = [e.hp, e.poly && e.poly.temp];
    out.hit2 = damageEnemy(e, 20); out.back = [e.monster, e.name, e.ac, e.hp, !!e.poly, (e.effects || []).length]; await wait(30); out.concAfter = !!S.concentration;
    // a passed save: nothing happens
    TT.fresh(); TT.slots(); TT.rig(0.99); t = TT.pickSeq(['Bandit', 'Frog']); m0 = TT.mark(); castSpell(TT.sp['Polymorph']); await settled(); clearInterval(t); TT.rig(null);
    out.saved = [es[1].monster, TT.log(m0)];
    // True Polymorph: any creature; held the full hour, it stays
    Spells.endConcentration('test'); TT.fresh(); TT.slots(); TT.rig(0.01); t = TT.pickSeq(['Ogre', 'Imp']); castSpell(TT.sp['True Polymorph']); await settled(); clearInterval(t); TT.rig(null);
    out.tp = [e.monster, e.name];
    S.concentration.rounds = 0; m0 = TT.mark(); Spells.endConcentration('duration over'); out.tpKeep = [e.monster, TT.log(m0), e.poly && e.poly.by];
    return out;
  });
  ok(r.form[0] === 'giant-boar' && r.form[1] === 'Ogre (Giant Boar)' && r.form[3] === 42 && /Gore/.test(r.form[4]) && r.conc === 'Polymorph', 'Polymorph: a failed save turns the foe into the Beast picked, with its Hit Points as Temporary Hit Points', [r.form, r.cast]);
  ok(r.hp1[0] === 200 && r.hp1[1] === 12 && /Temporary Hit Points/.test(r.hit1), 'damage takes the Temporary Hit Points first', [r.hp1, r.hit1]);
  ok(r.back[0] === 'ogre' && r.back[1] === 'Ogre' && r.back[2] === 11 && r.back[3] === 192 && !r.back[4] && r.back[5] === 0 && !r.concAfter, 'when they are gone it returns to its shape, the rest of the damage carries over, and Concentration ends', [r.back, r.hit2, r.concAfter]);
  ok(r.saved[0] === 'bandit' && /resists/.test(r.saved[1]), 'a passed Wisdom save: no change', r.saved);
  ok(r.tp[0] === 'imp' && r.tpKeep[0] === 'imp' && /stays/.test(r.tpKeep[1]) && r.tpKeep[2] === null, 'True Polymorph: any creature of its CR or lower; held the full hour, the form stays', [r.tp, r.tpKeep]);

  // ---------- Polymorph on a companion, Shapechange, Animal Shapes ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); TT.fight(['Ogre']);
    let t = TT.pickSeq(['Bram', 'Tyrannosaurus Rex']); castSpell(TT.sp['Polymorph']); await settled(); clearInterval(t);
    const bw = () => (memberById(TT.bram).data.fx || {}).wild;
    out.bram = [bw() && bw().slug, bw() && bw().spell, memberById(TT.bram).data.tempHp];
    switchMember(TT.bram, true);
    out.stats = [abilMod('str'), abilMod('int'), WildShape.blocked(), FX.extraActions().some(x => x.id === 'fx:Leave Beast form'), S.weapons.map(w => w.name).join()];
    switchMember(TT.sela, true); Spells.endConcentration('test');
    out.end = [!!bw(), parseInt(memberById(TT.bram).data.tempHp) || 0, memberById(TT.bram).data.weapons.map(w => w.name).join()];
    // the Temporary Hit Points run out: the form ends and so does Sela's Concentration
    TT.fresh(); TT.slots(); t = TT.pickSeq(['Bram', 'Brown Bear']); castSpell(TT.sp['Polymorph']); await settled(); clearInterval(t);
    switchMember(TT.bram, true); const hp0 = parseInt($('charHP').value); out.tmp0 = $('charTempHP').value; damagePlayer(30, 'test'); switchMember(TT.sela, true); await wait(30);
    out.out = [!!bw(), hp0 - parseInt(memberById(TT.bram).data.hp), !!S.concentration, out.tmp0];
    // Shapechange: keeps INT and spellcasting, a Magic action changes the form
    TT.fresh(); TT.slots(); const int0 = abilMod('int'); t = TT.pickAll(['Young Red Dragon']); castSpell(TT.sp['Shapechange']); await settled(); clearInterval(t);
    out.sc = [S.fx.wild && S.fx.wild.slug, parseInt($('charTempHP').value), abilMod('int') === int0, WildShape.blocked(), FX.extraActions().map(x => x.id).filter(x => /Leave Beast|Shapechange/.test(x)).join()];
    out.lich = Polymorph.forms(30, m => !/^(construct|undead)/i.test(m.type)).some(m => m.slug === 'lich');
    Spells.endConcentration('test'); out.scEnd = [!!S.fx.wild, parseInt($('charTempHP').value) || 0];
    // Animal Shapes: both, a Bonus Action ends it
    TT.fresh(); TT.slots(); t = TT.pickAll(['Brown Bear']); castSpell(TT.sp['Animal Shapes'], { targets: [TT.sela, TT.bram] }); await settled(); clearInterval(t);
    out.as = [S.fx.wild && S.fx.wild.slug, bw() && bw().slug, WildShape.blocked(), FX.extraActions().some(x => x.id === 'fx:Leave Beast form')];
    WildShape.leave('test'); out.asEnd = [!!S.fx.wild, parseInt($('charTempHP').value) || 0];
    return out;
  });
  ok(r.bram[0] === 'tyrannosaurus-rex' && r.bram[1] === 'Polymorph' && +r.bram[2] === 136, 'Polymorph on a companion: a Beast up to its level, Temporary Hit Points', r.bram);
  ok(r.stats[0] === 7 && r.stats[1] === -4 && /transformed/.test(r.stats[2]) && !r.stats[3] && /Bite/.test(r.stats[4]), 'its scores (INT too) and attacks are the Beast\'s; no spells; it can\'t end the form itself', r.stats);
  ok(!r.end[0] && r.end[1] === 0 && /Dagger/.test(r.end[2]), 'when Concentration ends: back to itself, the Temporary Hit Points vanish, its weapons come back', r.end);
  ok(!r.out[0] && r.out[1] === 8 && !r.out[2], 'Temporary Hit Points gone: the form ends, the rest of the damage carries over, Concentration ends', r.out);
  ok(r.sc[0] === 'young-red-dragon' && r.sc[1] === 178 && r.sc[2] && r.sc[3] === '' && r.sc[4] === 'fx:Shapechange form', 'Shapechange: any eligible form, Temporary Hit Points, INT and spellcasting kept, a Magic action changes form', r.sc);
  ok(!r.lich && !r.scEnd[0] && r.scEnd[1] === 0, 'no Undead or Construct forms; the form and its Temporary Hit Points end with the spell', [r.lich, r.scEnd]);
  ok(r.as[0] === 'brown-bear' && r.as[1] === 'brown-bear' && /transformed/.test(r.as[2]) && r.as[3] && !r.asEnd[0] && r.asEnd[1] === 0, 'Animal Shapes: each target a Beast, no spells, a Bonus Action ends it', [r.as, r.asEnd]);

  // ---------- Confusion, Eyebite ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); TT.fight(['Ogre']); const es = TT.fight(['Ogre', 'Bandit', 'Bandit']);
    TT.rig(0.01); castSpell(TT.sp['Confusion'], { targets: [es[0].id] }); TT.rig(null);
    out.hold = (es[0].spellHolds || []).map(h => h.spell).join(); const rr = enemyRestrictions(es[0]).blocked; out.always = [!!rr.bonus, !!rr.reaction];
    TT.rig(0.35); let m0 = TT.mark(); TT.to(es[0].id); TT.rig(null); out.d4 = TT.log(m0); const b4 = enemyRestrictions(es[0]).blocked; out.b4 = [!!b4.action, !!b4.move, Range.foeSpeed(es[0])];
    TT.rig(0.01); nextTurn(); clearTimeout(autoTimer); TT.to(es[0].id); TT.rig(null);
    es[0].confusion = { key: `${S.combat.round}:${S.combat.turn}`, roll: 8, target: TT.bram, done: false };
    const r8 = enemyRestrictions(es[0]); out.b8 = [!!r8.blocked.action, !!r8.blocked.move, canAttackTarget(r8, TT.bram), canAttackTarget(r8, TT.sela)];
    out.why8 = cantAttackWhy(r8, TT.sela);
    m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.sela); out.wrong = TT.log(m0);
    enemyAttack(es[0].id, 0, TT.bram); out.after8 = !!enemyRestrictions(es[0]).blocked.action;
    TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); TT.rig(null); out.freed = (es[0].spellHolds || []).length;
    // Eyebite: Asleep, damage wakes it; a Magic action for the next target; one that saved can't be picked again
    TT.to(TT.sela); TT.fresh(); TT.slots(); TT.rig(0.01); let t = TT.pickAll(['Asleep']); castSpell(TT.sp['Eyebite'], { targets: [es[0].id] }); await settled(); clearInterval(t); TT.rig(null);
    out.sleep = !!(es[0].conditions || {}).unconscious; damageEnemy(es[0], 1); out.woke = !(es[0].conditions || {}).unconscious;
    const eb = SpellFX.extras(es[1]).find(x => x.id === 'fx:Eyebite'); out.btn = eb && eb.cost;
    TT.rig(0.01); t = TT.pickAll(['Sickened']); eb.run(); await settled(); clearInterval(t); TT.rig(null); out.sick = !!(es[1].conditions || {}).poisoned;
    TT.rig(0.99); SpellFX.extras(es[2]).find(x => x.id === 'fx:Eyebite').run(); await wait(30); TT.rig(null);
    out.again = [!!SpellFX.extras(es[2]).find(x => x.id === 'fx:Eyebite'), !!SpellFX.extras(es[1]).find(x => x.id === 'fx:Eyebite')];
    Spells.endConcentration('test'); out.endSick = !!(es[1].conditions || {}).poisoned;
    return out;
  });
  ok(r.hold === 'Confusion' && r.always[0] && r.always[1], 'Confusion: a failed save, no Bonus Actions or Reactions', [r.hold, r.always]);
  ok(/d10\(4\)/.test(r.d4) && r.b4[0] && r.b4[1] && r.b4[2] === 0, 'd10 2–6 at the start of its turn: no move, no action', [r.d4, r.b4]);
  ok(!r.b8[0] && r.b8[1] && r.b8[2] && !r.b8[3] && /goes at/.test(r.wrong) && r.after8, 'd10 7–8: one attack at the random creature in reach, no move, nothing after it', [r.b8, r.wrong, r.after8]);
  ok(/^confused \(Confusion d10 = 8\): its one attack goes at /.test(r.why8 || ''), 'd10 7–8: why it can\'t attack the others names Confusion, not a charm', r.why8);
  ok(r.freed === 0, 'a passed save at the end of its turn ends it', r.freed);
  ok(r.sleep && r.woke, 'Eyebite Asleep: Unconscious, damage wakes it', [r.sleep, r.woke]);
  ok(r.btn === 'action' && r.sick && !r.again[0] && !r.again[1] && !r.endSick, 'a Magic action targets another; Sickened is Poisoned; a creature that saved (or is affected) is not offered again; it ends with Concentration', [r.btn, r.sick, r.again, r.endSick]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
