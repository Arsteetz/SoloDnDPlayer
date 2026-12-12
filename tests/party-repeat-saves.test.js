// A party member picked for a spell of "creatures of your choice" makes the same saves as a foe would.
// Run: node tests/party-repeat-saves.test.js [folder of another copy of the app]
//   Sleep      Incapacitated, a second save at the end of their next turn: Unconscious; damage or an ally's action wakes them
//   Weird      10d10 and Frightened; at the end of each of their turns a save: 5d10 on a failure, the end of it on a success
//   Slow       −2 AC and DEX saves, half Speed, no Reactions, an action or a Bonus Action; a save at the end of each turn
//   Hideous Laughter  Prone and Incapacitated; a save at the end of each turn and, with Advantage, when they take damage
//   Eyebite    the effect is asked; Asleep wakes on damage. Divine Word: by Hit Points (dies at 20 or fewer)
//   The Concentration ending takes it all off; foes are still the default target (js/spellrules.js, js/areas.js, js/battle.js)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, race) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: race || 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 16, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = pick => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); const want = pick && any.find(x => x.textContent.includes(pick)); if (want || any.length) (want || any[any.length - 1]).click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Wizard', 17), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.reaction = false; t.attacks = 0; t.move = 0; t.dashes = 0; t.slotSpell = false; if (S.fx) { S.fx.turn = {}; S.fx.reactionUsed = false; } };
    TT.data = id => String(id) === String(P.activeId) ? S : memberById(id).data;
    TT.conds = id => Object.keys(TT.data(id).conditions || {}).sort().join();
    TT.hp = id => parseInt(String(id) === String(P.activeId) ? $('charHP').value : memberById(id).data.hp);
    TT.holds = id => (TT.data(id).effects || []).filter(x => x.hold).map(x => x.name).join();
    TT.cur = () => String((S.combat.order[S.combat.turn] || {}).id);
    // an Ogre fight on Cora's turn, everyone at full Hit Points with nothing on them
    TT.fight = () => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { m.control = 'player'; switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); });
      switchMember(TT.cora, true);
      const es = [0, 1].map(() => { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 900; e.fearless = true; e.dist = 30; return e; });
      TT.rig(null); startCombat(); clearTimeout(autoTimer);
      for (let k = 0; k < 12 && TT.cur() !== String(TT.cora); k++) { nextTurn(); clearTimeout(autoTimer); }
      if (P.activeId !== TT.cora) switchMember(TT.cora, true); S.targetId = es[0].id; TT.fresh(); return es;
    };
    // turns go by until `id`'s turn ends; v: Math.random meanwhile (0: every d20 a 1, 0.99: a 20)
    TT.endTurnOf = async (id, v) => {
      for (let k = 0; k < 12 && TT.cur() !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      TT.rig(v); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await settled();
    };
    TT.spells = names => { let id = 9100; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 4, used: 0 }; $('spellAbility').value = 'int'; };
    TT.card = id => document.querySelector(`.bt-pc[data-member="${id}"]`);
    // Cora casts `nm` at Bram, picked on his card; v: the dice meanwhile; pick: the button to press in a window (Eyebite)
    TT.castAt = async (nm, v, pick) => {
      switchMember(TT.cora, true); TT.fresh(); Battle.disarm(); Battle.castUI(TT.ids[nm]); await settled();
      const m0 = TT.mark(), t = TT.answer(pick); TT.rig(v); TT.card(TT.bram).click(); await settled(); if (Battle.armed) { Battle.castPicked(); await settled(); }
      await settled(); TT.rig(null); clearInterval(t); return TT.log(m0);
    };
    TT.ALL = ['Sleep', 'Weird', 'Slow', 'Hideous Laughter', 'Eyebite', 'Divine Word', 'Hold Person', 'Bless'];
  });

  // ---------- 1: Sleep ----------
  let r = await ev(async () => {
    const out = {}; TT.fight(); TT.spells(TT.ALL);
    out.log1 = await TT.castAt('Sleep', 0);
    out.after1 = [TT.conds(TT.bram), TT.holds(TT.bram), (S.concentration || {}).spell, (S.concentration.conds || []).map(x => x.memberId ? 'm:' + x.cond : 'e:' + x.cond).join()];
    let m0 = TT.mark(); await TT.endTurnOf(TT.bram, 0); out.log2 = TT.log(m0);
    out.after2 = [TT.conds(TT.bram), TT.holds(TT.bram)];
    // an ally's 👋 Wake: Cora is on the sheet, Bram is a sleeper she can shake (no grid map: she is asked, the dialog says yes)
    switchMember(TT.cora, true); TT.fresh(); out.wakeBtn = Monsters.pcActions().map(a => a.name).join();
    out.woke = Monsters.pcAct(`wake:${TT.bram}`); await settled();
    out.after3 = [TT.conds(TT.bram), TT.holds(TT.bram), (S.concentration || {}).spell || 'none'];
    // again, and this time damage wakes him
    TT.fight(); TT.spells(TT.ALL); await TT.castAt('Sleep', 0); await TT.endTurnOf(TT.bram, 0);
    m0 = TT.mark(); asMember(TT.bram, () => damagePlayer(3, 'a test')); await settled(); out.dmgLog = TT.log(m0);
    out.after4 = [TT.conds(TT.bram), TT.holds(TT.bram), (S.concentration || {}).spell || 'none'];
    // the second save made: he shakes it off
    TT.fight(); TT.spells(TT.ALL); await TT.castAt('Sleep', 0); m0 = TT.mark(); await TT.endTurnOf(TT.bram, 0.99); out.saveLog = TT.log(m0);
    out.after5 = [TT.conds(TT.bram), TT.holds(TT.bram)];
    // an elf: Trance
    switchMember(TT.bram, true); $('charRace').value = 'Elf'; saveNow();
    TT.fight(); TT.spells(TT.ALL); out.elf = await TT.castAt('Sleep', 0); out.elfAfter = TT.conds(TT.bram);
    switchMember(TT.bram, true); $('charRace').value = 'Dwarf'; saveNow();
    return out;
  });
  ok(/Bram: Wisdom Save/.test(r.log1) && r.after1[0] === 'incapacitated' && r.after1[1] === 'Sleep' && r.after1[2] === 'Sleep' && r.after1[3] === 'm:incapacitated', 'Sleep on Bram: Incapacitated, a hold on him, in Cora\'s Concentration', [r.after1, r.log1.replace(/\n/g, ' // ').slice(0, 400)]);
  ok(/Sleep, again/.test(r.log2) && /falls \*{0,2}Unconscious/.test(r.log2) && r.after2[0] === 'prone,unconscious' && r.after2[1] === 'Sleep', 'the second save fails at the end of his turn: Unconscious and Prone', [r.after2, r.log2.replace(/\n/g, ' // ').slice(0, 400)]);
  ok(/Wake Bram/.test(r.wakeBtn) && r.woke && r.after3[0] === 'prone' && r.after3[1] === '' && r.after3[2] === 'none', 'Cora\'s Wake action ends it (still Prone); nobody is left asleep, so her Concentration ends', [r.wakeBtn, r.after3]);
  ok(/woken by damage/.test(r.dmgLog) && r.after4[0] === 'prone' && r.after4[1] === '' && r.after4[2] === 'none', 'damage wakes him the same way', [r.after4, r.dmgLog.replace(/\n/g, ' // ').slice(0, 300)]);
  ok(/Sleep, again/.test(r.saveLog) && /shakes off/.test(r.saveLog) && r.after5.join('|') === '|', 'the second save made: Sleep ends on him', [r.after5, r.saveLog.replace(/\n/g, ' // ').slice(0, 300)]);
  ok(/elf \(Trance\)/.test(r.elf) && r.elfAfter === '', 'an elf succeeds automatically', [r.elfAfter, r.elf.replace(/\n/g, ' // ').slice(0, 300)]);

  // ---------- 2: Weird ----------
  r = await ev(async () => {
    const out = {}; TT.fight(); TT.spells(TT.ALL);
    out.log1 = await TT.castAt('Weird', 0); out.hp1 = TT.hp(TT.bram); out.after1 = [TT.conds(TT.bram), TT.holds(TT.bram)];
    asMember(TT.bram, () => { $('charHP').value = 60; hpChanged(true); });
    let m0 = TT.mark(); await TT.endTurnOf(TT.bram, 0); out.log2 = TT.log(m0); out.hp2 = TT.hp(TT.bram); out.after2 = TT.conds(TT.bram);
    m0 = TT.mark(); await TT.endTurnOf(TT.bram, 0.99); out.log3 = TT.log(m0); out.after3 = [TT.conds(TT.bram), TT.holds(TT.bram)];
    return out;
  });
  ok(r.hp1 === 50 && r.after1[0] === 'frightened' && r.after1[1] === 'Weird', 'Weird on Bram: 10d10 Psychic (all 1s: 10) and Frightened', [r.hp1, r.after1]);
  ok(/Weird, again/.test(r.log2) && /takes 5d10.*= \*{0,2}5/.test(r.log2.replace(/\n/g, ' ')) && r.hp2 === 55 && r.after2 === 'frightened', 'a failed save at the end of his turn: 5d10 more, still Frightened', [r.hp2, r.log2.replace(/\n/g, ' // ').slice(0, 400)]);
  ok(/shakes off/.test(r.log3) && r.after3.join('|') === '|', 'a save made: Weird ends on him', r.after3);

  // ---------- 3: Slow ----------
  r = await ev(async () => {
    const out = {}; TT.fight(); TT.spells(TT.ALL);
    switchMember(TT.bram, true); out.ac0 = FX.acOf ? FX.acOf(TT.bram) : null; out.sp0 = FX.speedOf ? FX.speedOf(TT.bram) : null; switchMember(TT.cora, true);
    out.log1 = await TT.castAt('Slow', 0);
    out.rxOff = Reactions && Reactions.memberReactionFree ? null : 'n/a';
    out.hold = TT.holds(TT.bram);
    // on Bram's turn
    for (let k = 0; k < 12 && TT.cur() !== String(TT.bram); k++) { nextTurn(); clearTimeout(autoTimer); }
    if (P.activeId !== TT.bram) switchMember(TT.bram, true); TT.fresh();
    out.ac1 = FX.acOf ? FX.acOf(TT.bram) : null; out.sp1 = FX.speedOf ? FX.speedOf(TT.bram) : null;
    out.rx = pcRestrictions().blocked.reaction || ''; out.rxCost = Battle.costWhy('reaction') || '';
    Battle.spend('action'); out.bonus = Battle.costWhy('bonus') || '';
    TT.rig(0); out.dex = pcSaveRoll('dex', 10).math; TT.rig(null);
    out.ext = S.trackers.some(t => /^Extra Attack/.test(t.name));
    TT.fresh(); TT.rig(0.8); rollAttack((S.weapons[0] || {}).id); await settled(); TT.rig(null); out.attacks = Battle.turn().attacks;
    let m0 = TT.mark(); TT.rig(0.99); nextTurn(); clearTimeout(autoTimer); TT.rig(null); await settled(); out.log2 = TT.log(m0);
    out.after = [TT.holds(TT.bram), FX.acOf ? FX.acOf(TT.bram) : null];
    return out;
  });
  ok(r.hold === 'Slow' && r.ac1 === r.ac0 - 2 && r.sp1 === Math.floor(r.sp0 / 2), 'Slow on Bram: −2 AC and half Speed', [r.ac0, r.ac1, r.sp0, r.sp1, r.hold]);
  ok(/slowed/.test(r.rx) && /slowed/.test(r.rxCost) && /slowed \(Slow\): the action was taken/.test(r.bonus), 'no Reactions, and no Bonus Action after the action', [r.rx, r.rxCost, r.bonus]);
  ok(/− 2 \(Slow\)/.test(r.dex), 'his DEX saves take −2', r.dex);
  ok(r.ext && r.attacks === 0, 'one attack with the Attack action, Extra Attack or not', [r.ext, r.attacks]);
  ok(/Slow, again/.test(r.log2) && /shakes off/.test(r.log2) && r.after[0] === '' && r.after[1] === r.ac0, 'the save at the end of his turn ends it: AC back', [r.after, r.log2.replace(/\n/g, ' // ').slice(0, 300)]);

  // ---------- 4: Hideous Laughter, and the Concentration ending ----------
  r = await ev(async () => {
    const out = {}; TT.fight(); TT.spells(TT.ALL);
    out.log1 = await TT.castAt('Hideous Laughter', 0); out.after1 = [TT.conds(TT.bram), TT.holds(TT.bram)]; out.stand = asMember(TT.bram, () => pcRestrictions().blocked.standUp || '');
    let m0 = TT.mark(); TT.rig(0); asMember(TT.bram, () => damagePlayer(2, 'a test')); TT.rig(null); await settled(); out.log2 = TT.log(m0); out.after2 = TT.conds(TT.bram);
    m0 = TT.mark(); TT.rig(0.99); asMember(TT.bram, () => damagePlayer(2, 'a test')); TT.rig(null); await settled(); out.log3 = TT.log(m0); out.after3 = [TT.conds(TT.bram), TT.holds(TT.bram)];
    // Slow and Hideous Laughter again: the Concentration breaks, both come off
    TT.fight(); TT.spells(TT.ALL); await TT.castAt('Hideous Laughter', 0); out.mid = [TT.conds(TT.bram), TT.holds(TT.bram)];
    switchMember(TT.cora, true); Spells.endConcentration('a test'); await settled(); out.after4 = [TT.conds(TT.bram), TT.holds(TT.bram)];
    TT.fight(); TT.spells(TT.ALL); await TT.castAt('Slow', 0); out.mid5 = TT.holds(TT.bram); switchMember(TT.cora, true); Spells.endConcentration('a test'); await settled(); out.after5 = TT.holds(TT.bram);
    return out;
  });
  ok(r.after1[0] === 'incapacitated,prone' && r.after1[1] === 'Hideous Laughter' && /Hideous Laughter/.test(r.stand), 'Hideous Laughter on Bram: Prone and Incapacitated, and he can\'t stand up', [r.after1, r.stand]);
  ok(/Hideous Laughter, damage/.test(r.log2) && /keeps laughing/.test(r.log2) && r.after2 === 'incapacitated,prone', 'damage: a new save with Advantage (failed: still laughing)', [r.after2, r.log2.replace(/\n/g, ' // ').slice(0, 400)]);
  ok(/Advantage/.test(r.log3) && /pain snaps/.test(r.log3) && r.after3[0] === 'prone' && r.after3[1] === '', 'damage again, the save made: it ends; he stays Prone until he stands', [r.after3, r.log3.replace(/\n/g, ' // ').slice(0, 300)]);
  ok(r.mid[1] === 'Hideous Laughter' && r.after4[0] === 'prone' && r.after4[1] === '' && r.mid5 === 'Slow' && r.after5 === '', 'the Concentration ending takes the spell off him', [r.mid, r.after4, r.mid5, r.after5]);

  // ---------- 5: Eyebite, Divine Word ----------
  r = await ev(async () => {
    const out = {}; TT.fight(); TT.spells(TT.ALL);
    out.log1 = await TT.castAt('Eyebite', 0, 'Asleep'); out.after1 = TT.conds(TT.bram);
    asMember(TT.bram, () => damagePlayer(1, 'a test')); await settled(); out.after2 = TT.conds(TT.bram);
    TT.fight(); TT.spells(TT.ALL); await TT.castAt('Eyebite', 0, 'Sickened'); out.sick = TT.conds(TT.bram); switchMember(TT.cora, true); Spells.endConcentration('a test'); await settled(); out.sickAfter = TT.conds(TT.bram);
    const dw = async hp => { TT.fight(); TT.spells(TT.ALL); memberById(TT.bram).data.hp = String(hp); const l = await TT.castAt('Divine Word', 0); const d = memberById(TT.bram).data; return [TT.conds(TT.bram), d.hp, (d.deathSaves || {}).failures || 0, Object.values(d.conditions || {}).map(c => `${c.rounds || ''}/${c.mins || ''}`).join(), l]; };
    out.dw35 = await dw(35); out.dw45 = await dw(45); out.dw60 = await dw(60); out.dw15 = await dw(15);
    TT.fight(); TT.spells(TT.ALL); memberById(TT.bram).data.hp = '15'; memberById(TT.bram).data.effects = [{ name: 'Death Ward', mods: {}, source: TT.cora, deathWard: true, rounds: 4800 }]; out.ward = await TT.castAt('Divine Word', 0); out.wardHp = memberById(TT.bram).data.hp;
    // the foe is still the default: Divine Word with nobody picked goes at the current foe
    TT.fight(); TT.spells(TT.ALL); const e = S.enemies[0]; e.hp = 45; S.targetId = e.id; TT.fresh(); TT.rig(0); Battle.castUI(TT.ids['Divine Word']); Battle.castUI(TT.ids['Divine Word']); await settled(); TT.rig(null);
    out.foe = [Object.keys(e.conditions || {}).join(), TT.conds(TT.bram)];
    return out;
  });
  ok(r.after1 === 'prone,unconscious' && r.after2 === 'prone', 'Eyebite Asleep on Bram: Unconscious, and damage wakes him', [r.after1, r.after2]);
  ok(r.sick === 'poisoned' && r.sickAfter === '', 'Eyebite Sickened: Poisoned until the spell ends', [r.sick, r.sickAfter]);
  ok(r.dw35[0] === 'blinded,deafened' && r.dw35[3] === '100/10,100/10', 'Divine Word on Bram at 35 HP: Blinded and Deafened for 10 minutes (100 rounds, or 10 minutes outside the fight)', r.dw35.slice(0, 4));
  ok(r.dw45[0] === 'deafened' && r.dw60[0] === '' && /over 50/.test(r.dw60[4]), 'at 45 HP Deafened only; at 60 HP no effect', [r.dw45.slice(0, 4), r.dw60.slice(0, 3)]);
  ok(r.dw15[1] === '0' && r.dw15[2] === 3 && /dies/.test(r.dw15[4]), 'at 15 HP he dies', r.dw15.slice(0, 3));
  ok(/Death Ward/.test(r.ward) && r.wardHp === '15', 'Death Ward negates the killing word', [r.wardHp]);
  ok(r.foe[0] === 'deafened' && r.foe[1] === '', 'nobody picked: Divine Word goes at the current foe, not the party', r.foe);

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
