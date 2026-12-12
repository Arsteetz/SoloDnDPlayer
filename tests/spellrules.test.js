// Base-game rules, batch 3 (SRD 5.2.1 spells): Haste, Slow, Power Word Stun, Banishment, Hideous Laughter, Blindness/Deafness
// (js/spellrules.js, the Haste action in js/battle.js). Run: node tests/spellrules.test.js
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
    S.spells = []; TT.sp = {}; ['Fire Bolt', 'Haste', 'Slow', 'Power Word Stun', 'Banishment', 'Hideous Laughter', 'Blindness/Deafness', 'Beacon of Hope', 'Cure Wounds', 'Resistance', 'Protection from Evil and Good', 'Warding Bond', 'Enlarge/Reduce', 'Blink', 'Divine Word'].forEach(n => { TT.sp[n] = add(n); });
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
    TT.pickAny = list => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const bs = [...document.querySelectorAll('#modalContent button')]; for (const txt of list) { const b = bs.find(x => x.textContent.trim() === txt); if (b) { b.click(); return; } } }, 5);
    TT.slots = () => { for (let i = 1; i <= 9; i++) if (S.spellSlots[i]) S.spellSlots[i].used = 0; };
  });

  // ---------- Haste ----------
  let r = await ev(async () => {
    const out = {}; TT.slots(); TT.fight(['Ogre']);
    const sp0 = Battle.speedNow(), ac0 = FX.ac ? FX.ac() : null;
    let m0 = TT.mark(); castSpell(TT.sp['Haste'], { targets: [TT.sela] }); out.cast = TT.log(m0);
    TT.fresh(); out.speed = [sp0, Battle.speedNow()]; out.ac = [ac0, FX.ac ? FX.ac() : null];
    // the main action attacks, the Haste action Dashes; a third action is refused
    TT.rig(0.6); rollAttack(11); Battle.standard('dash'); const t = Battle.turn(); out.after = [t.action, t.haste, t.dashes];
    m0 = TT.mark(); Battle.standard('disengage'); out.third = TT.log(m0);
    m0 = TT.mark(); rollAttack(11); out.third2 = TT.log(m0);
    // Dash first, then the Attack: the Dash counts as the Haste action
    TT.fresh(); Battle.standard('dash'); m0 = TT.mark(); rollAttack(11); out.swap = TT.log(m0); out.swapT = [Battle.turn().haste, Battle.turn().attacks];
    m0 = TT.mark(); Battle.standard('dash'); out.swapThird = TT.log(m0);
    // no spell with the Haste action
    TT.fresh(); rollAttack(11); m0 = TT.mark(); castSpell(TT.sp['Fire Bolt']); out.spell = TT.log(m0);
    // Bram, hasted by Sela
    TT.fresh(); castSpell(TT.sp['Haste'], { targets: [TT.bram] }); out.bram = FX.speedOf(TT.bram); out.selaAfter = Battle.speedNow();
    // it ends: lethargy until the end of Bram's next turn
    m0 = TT.mark(); Spells.endConcentration('test'); out.end = TT.log(m0);
    const bc = () => !!((memberById(TT.bram).data.conditions || {}).incapacitated);
    out.leth = [bc(), FX.speedOf(TT.bram)];
    TT.rig(null); TT.to(TT.bram); out.lethTurn = [bc(), Battle.speedNow()];
    nextTurn(); clearTimeout(autoTimer); out.lethAfter = [bc(), FX.speedOf(TT.bram)];
    TT.rig(null);
    return out;
  });
  ok(/hasted/.test(r.cast) && r.speed[1] === 2 * r.speed[0] && (r.ac[0] == null || r.ac[1] === r.ac[0] + 2), 'Haste: Speed doubled, +2 AC', [r.speed, r.ac]);
  ok(r.after[0] === true && r.after[1] === true && r.after[2] === 1 && /Can't|can't|already/.test(r.third) && /Can't|can't|already/.test(r.third2), 'one more action: Attack, then Dash with the Haste action; a third one is refused', [r.after, r.third, r.third2]);
  ok(r.swapT[0] === true && !/one attack only/.test(r.swap) && /Can't|can't|already/.test(r.swapThird), 'Dash first, then the Attack action: the Dash was the Haste action', [r.swap, r.swapT, r.swapThird]);
  ok(/Can't|can't|already/.test(r.spell), 'the Haste action can\'t cast a spell', r.spell);
  ok(r.bram === 60 && r.selaAfter === 0, 'Haste on a companion doubles its Speed; recast, the first Haste ends and its target (Sela) gets the lethargy', [r.bram, r.selaAfter]);
  ok(/lethargy/.test(r.end) && r.leth[0] && r.leth[1] === 0 && r.lethTurn[0] && r.lethTurn[1] === 0 && !r.lethAfter[0] && r.lethAfter[1] === 30, 'when it ends: Incapacitated, Speed 0 until the end of the target\'s next turn', [r.end, r.leth, r.lethTurn, r.lethAfter]);

  // ---------- Slow, Power Word Stun ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); const es = TT.fight(['Ogre', 'Ogre']);
    const ac0 = es[0].ac, sp0 = Range.foeSpeed(es[0]);
    TT.rig(0.01); let m0 = TT.mark(); castSpell(TT.sp['Slow'], { targets: es.map(e => e.id) }); out.cast = TT.log(m0);
    out.ac = [ac0, es[0].ac]; out.speed = [sp0, Range.foeSpeed(es[0])]; out.react = enemyRestrictions(es[0]).blocked.reaction;
    const sv = Spells.enemySave(es[0], 'dex', 10); out.dexSave = sv.line;
    // the end of its turn: a new save (passed)
    TT.rig(0.01); TT.to(es[0].id); TT.rig(0.99); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.save = TT.log(m0); out.ac2 = es[0].ac; out.speed2 = Range.foeSpeed(es[0]);
    out.other = [es[1].ac, (es[1].spellHolds || []).length];
    TT.rig(0.01); TT.to(TT.sela); TT.rig(null); Spells.endConcentration('test'); out.other2 = [es[1].ac, (es[1].spellHolds || []).length, (es[1].effects || []).length];
    // Power Word Stun
    TT.fresh(); TT.slots(); es[0].hp = 120; m0 = TT.mark(); castSpell(TT.sp['Power Word Stun'], { targets: [es[0].id] }); out.pws = TT.log(m0); out.stun = !!(es[0].conditions || {}).stunned;
    TT.fresh(); es[1].hp = 180; m0 = TT.mark(); castSpell(TT.sp['Power Word Stun'], { targets: [es[1].id] }); out.pws2 = TT.log(m0); out.stun2 = [!!(es[1].conditions || {}).stunned, Range.foeSpeed(es[1])];
    TT.rig(0.99); TT.to(es[0].id); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.pwsSave = TT.log(m0); out.stunAfter = !!(es[0].conditions || {}).stunned;
    TT.to(TT.sela); out.speedBack = Range.foeSpeed(es[1]); TT.rig(null);
    return out;
  });
  ok(r.ac[1] === r.ac[0] - 2 && r.speed[1] === Math.floor(r.speed[0] / 2) && !!r.react && /− 2 \(Slow\)/.test(r.dexSave), 'Slow: −2 AC, half Speed, no Reactions, −2 to DEX saves', [r.ac, r.speed, r.react, r.dexSave]);
  ok(/shakes off \*?\*?Slow|shakes off Slow/.test(r.save) && r.ac2 === r.ac[0] && r.speed2 === r.speed[0], 'a passed save at the end of its turn ends it, and the AC comes back', [r.save, r.ac2, r.speed2]);
  ok(r.other[0] === r.ac[0] - 2 && r.other[1] === 1 && r.other2[0] === r.ac[0] && r.other2[1] === 0 && r.other2[2] === 0, 'the end of Concentration frees the others', [r.other, r.other2]);
  ok(r.stun && /Stunned/.test(r.pws) && !r.stun2[0] && r.stun2[1] === 0 && /over 150/.test(r.pws2), 'Power Word Stun: Stunned at 150 HP or fewer, else Speed 0', [r.pws, r.pws2, r.stun2]);
  ok(!r.stunAfter && /shakes off/.test(r.pwsSave) && r.speedBack > 0, 'the Stunned foe saves at the end of its turn; the Speed comes back at the start of your turn', [r.pwsSave, r.speedBack]);

  // ---------- Banishment, Hideous Laughter, Blindness/Deafness ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); let es = TT.fight(['Imp', 'Bandit']);
    TT.rig(0.01); let m0 = TT.mark(); castSpell(TT.sp['Banishment'], { targets: [es[0].id] }); out.ban = TT.log(m0); out.inc = !!(es[0].conditions || {}).incapacitated;
    TT.fresh(); S.targetId = es[0].id; m0 = TT.mark(); out.fb = castSpell(TT.sp['Fire Bolt'], { targets: [es[0].id] }); out.fbLog = TT.log(m0); out.atk = pcAttackBlock(es[0].id);
    // a full minute: the Imp (a Fiend) doesn't come back
    S.concentration.rounds = 0; m0 = TT.mark(); Spells.endConcentration('duration over'); out.gone = TT.log(m0); out.left = S.enemies.map(e => e.name);
    // the Bandit (a Humanoid) comes back when it ends early
    es = TT.fight(['Bandit']); TT.rig(0.01); castSpell(TT.sp['Banishment'], { targets: [es[0].id] }); m0 = TT.mark(); Spells.endConcentration('test'); out.back = TT.log(m0); out.backInc = !!(es[0].conditions || {}).incapacitated; out.left2 = S.enemies.length;
    // Hideous Laughter: Prone and Incapacitated; damage gives a save with Advantage
    TT.slots(); es = TT.fight(['Ogre']); TT.rig(0.01); m0 = TT.mark(); castSpell(TT.sp['Hideous Laughter'], { targets: [es[0].id] }); out.hl = TT.log(m0);
    out.hlc = Object.keys(es[0].conditions || {}).sort();
    TT.rig(0.99); m0 = TT.mark(); damageEnemy(es[0], 3); out.hlDmg = TT.log(m0); out.hlc2 = Object.keys(es[0].conditions || {}).sort(); out.concLeft = !!S.concentration;
    // Blindness/Deafness: the window asks; Deafened picked
    TT.fresh(); TT.slots(); TT.rig(0.01); const t = TT.answer(); m0 = TT.mark(); castSpell(TT.sp['Blindness/Deafness'], { targets: [es[0].id] }); await wait(80); clearInterval(t); out.bd = TT.log(m0);
    out.bdc = !!(es[0].conditions || {}).deafened; out.bdHold = (es[0].spellHolds || []).map(h => `${h.spell}:${h.rounds}`);
    TT.rig(0.01); TT.to(es[0].id); nextTurn(); clearTimeout(autoTimer); out.bdHold2 = (es[0].spellHolds || []).map(h => `${h.spell}:${h.rounds}`);
    TT.rig(null);
    return out;
  });
  ok(r.inc && /demiplane/.test(r.ban) && r.fb === false && /another plane/.test(r.fbLog) && /another plane/.test(String(r.atk)), 'Banishment: Incapacitated and out of reach of spells and attacks', [r.ban, r.fbLog, r.atk]);
  ok(/doesn't come back/.test(r.gone) && !r.left.includes('Imp') && /comes back/.test(r.back) && !r.backInc && r.left2 === 1, 'a Fiend held a full minute is gone; a Humanoid comes back', [r.gone, r.left, r.back]);
  ok(/Prone/.test(r.hl) && r.hlc.join() === 'incapacitated,prone' && /Advantage: damage|snaps/.test(r.hlDmg) && r.hlc2.join() === 'prone', 'Hideous Laughter: Prone and Incapacitated; damage gives a save, and Prone stays after it', [r.hlc, r.hlDmg, r.hlc2]);
  ok(r.bdc && r.bdHold.join() === 'Blindness/Deafness:10' && r.bdHold2.join() === 'Blindness/Deafness:9' && /Deafened/.test(r.bd + ''), 'Blindness/Deafness: the condition picked, for 1 minute, a save each turn', [r.bd, r.bdHold, r.bdHold2]);

  // ---------- batch 4: Beacon of Hope, Resistance, Protection from Evil and Good, Warding Bond ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); const es = TT.fight(['Imp', 'Bandit']);
    castSpell(TT.sp['Beacon of Hope'], { targets: [TT.sela, TT.bram] });
    const bd = memberById(TT.bram).data; bd.hp = '10';
    TT.fresh(); TT.rig(0.01); let m0 = TT.mark(); castSpell(TT.sp['Cure Wounds'], { targets: [TT.bram] }); out.heal = [TT.log(m0), bd.hp];
    $('charHP').value = 0; S.deathSaves = { successes: 0, failures: 0 }; TT.rig(0.01); m0 = TT.mark(); rollDeathSave(); out.death = TT.log(m0); TT.rig(null);
    $('charHP').value = 90; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); Spells.endConcentration('test');
    // Resistance: Slashing picked
    TT.fresh(); let t = TT.pick('Slashing'); castSpell(TT.sp['Resistance'], { targets: [TT.sela] }); await wait(60); clearInterval(t);
    TT.rig(0.99); out.res1 = FX.incoming([{ amount: 10, type: 'slashing' }], {}); out.res2 = FX.incoming([{ amount: 10, type: 'slashing' }], {}); out.res3 = FX.incoming([{ amount: 10, type: 'fire' }], {}); TT.rig(null);
    Spells.endConcentration('test');
    // Protection from Evil and Good
    S.inventory = (S.inventory || []).concat({ id: 990, name: 'Holy Water', qty: 1 }); TT.fresh(); m0 = TT.mark(); castSpell(TT.sp['Protection from Evil and Good'], { targets: [TT.sela] }); out.pfCast = TT.log(m0);
    out.pfDis = [FX.defenseReasons(es[0]).dis, FX.defenseReasons(es[1]).dis];
    m0 = TT.mark(); setCondition('frightened', true, es[0].id); out.fr1 = [!!S.conditions.frightened, TT.log(m0)]; setCondition('frightened', true, es[1].id); out.fr2 = !!S.conditions.frightened; setCondition('frightened', false);
    Spells.endConcentration('test');
    // Warding Bond on Bram
    TT.fresh(); const hpS = +$('charHP').value; m0 = TT.mark(); out.wbSelf = castSpell(TT.sp['Warding Bond'], { targets: [TT.sela] }); out.wbSelfLog = TT.log(m0);
    castSpell(TT.sp['Warding Bond'], { targets: [TT.bram] });
    switchMember(TT.bram, true); const ac1 = FX.ac(); out.wbInc = FX.incoming([{ amount: 10, type: 'slashing' }], {}); await wait(50);
    out.wbAc = ac1; out.selaHp = [hpS, +memberById(TT.sela).data.hp]; out.active = P.activeId === TT.bram; out.wbSave = FX.saveBonus('wis');
    Spells.effectsOf(TT.bram).splice(0); out.save0 = FX.saveBonus('wis'); out.ac0 = FX.ac(); switchMember(TT.sela, true);
    return out;
  });
  ok(+r.heal[1] === 10 + 16 + 4 && /maximum \(Beacon of Hope\)/.test(r.heal[0]) && /Advantage: Beacon of Hope/.test(r.death) && (!/failed a/.test(r.death) || /failed a Death Save \(1 vs 10\)/.test(r.death)), 'Beacon of Hope: healing at its maximum, Advantage on Death Saves', [r.heal, r.death]);
  ok(r.res1.total === 6 && r.res2.total === 10 && r.res3.total === 10, 'Resistance: −1d4 from the chosen type, once a turn', [r.res1, r.res2.total, r.res3.total]);
  ok(r.pfDis[0].includes('Protection from Evil and Good') && !r.pfDis[1].includes('Protection from Evil and Good') && !r.fr1[0] && /can't be Frightened/.test(r.fr1[1]) && r.fr2, 'Protection from Evil and Good: a Fiend attacks with Disadvantage and can\'t Frighten; a Humanoid can', [r.pfDis, r.fr1, r.fr2, r.pfCast]);
  ok(r.wbSelf === false && r.wbInc.total === 5 && r.selaHp[1] === r.selaHp[0] - 5 && r.active && r.wbAc === r.ac0 + 1 && r.wbSave === r.save0 + 1, 'Warding Bond: +1 AC and saves, half damage, the caster takes the same', [r.wbSelfLog, r.wbInc, r.selaHp, r.wbAc, r.ac0, r.wbSave, r.save0]);

  // ---------- Enlarge/Reduce, Blink, Divine Word ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); let es = TT.fight(['Ogre']);
    let t = TT.pickAny(['Sela', 'Enlarge']); castSpell(TT.sp['Enlarge/Reduce'], { targets: [TT.sela] }); await wait(80); clearInterval(t);
    TT.fresh(); TT.rig(0.6); let m0 = TT.mark(); rollAttack(11); out.big = TT.log(m0); out.bigFx = (Spells.effectsOf(TT.sela).find(x => x.name === 'Enlarge/Reduce') || {}).mods;
    Spells.endConcentration('test'); TT.fresh(); t = TT.pickAny(['Sela', 'Reduce']); castSpell(TT.sp['Enlarge/Reduce'], { targets: [TT.sela] }); await wait(80); clearInterval(t);
    TT.fresh(); m0 = TT.mark(); rollAttack(11); out.small = TT.log(m0); Spells.endConcentration('test'); TT.rig(null);
    // on a foe: a CON save, then its attack hits deal 1d4 less (Reduce) or more (Enlarge)
    TT.fresh(); TT.rig(0.01); t = TT.pickAny(['Ogre (foe, CON save)', 'Reduce']); m0 = TT.mark(); castSpell(TT.sp['Enlarge/Reduce']); await wait(80); clearInterval(t); out.foeCast = TT.log(m0);
    out.foeFx = ((es[0].effects || []).find(x => x.name === 'Enlarge/Reduce') || {}).mods;
    TT.rig(0.99); m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.sela); out.foeHit = TT.log(m0);
    Spells.endConcentration('test'); out.foeEnd = (es[0].effects || []).length;
    TT.fresh(); TT.rig(0.01); t = TT.pickAny(['Ogre (foe, CON save)', 'Enlarge']); castSpell(TT.sp['Enlarge/Reduce']); await wait(80); clearInterval(t);
    TT.rig(0.99); m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.sela); out.foeBig = TT.log(m0); Spells.endConcentration('test'); TT.rig(null);
    // Blink: a 6 at the end of the turn
    TT.fresh(); castSpell(TT.sp['Blink']); TT.rig(0.99); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.blink = TT.log(m0); out.cant = (enemyRestrictions(es[0]).cantAttack || []).map(String).includes(String(TT.sela));
    m0 = TT.mark(); enemyAttack(es[0].id, 0, TT.sela); out.blinkAtk = TT.log(m0);
    { const all = P.members; P.members = all.filter(m => String(m.id) === String(TT.sela)); m0 = TT.mark(); try { autoMonsterTurn(es[0]); } finally { P.members = all; clearTimeout(autoTimer); } out.blinkAi = TT.log(m0); }
    TT.rig(0.01); TT.to(TT.sela); out.back = (enemyRestrictions(es[0]).cantAttack || []).map(String).includes(String(TT.sela)); TT.rig(null);
    // Divine Word
    TT.slots(); es = TT.fight(['Bandit', 'Ogre', 'Ogre', 'Ogre', 'Imp']); es[0].hp = 15; es[1].hp = 25; es[2].hp = 45; es[3].hp = 60; es[4].hp = 100;
    TT.rig(0.01); m0 = TT.mark(); castSpell(TT.sp['Divine Word'], { targets: es.map(e => e.id) }); await wait(50); out.dw = TT.log(m0); TT.rig(null);
    const cs = e => Object.keys(e.conditions || {}).sort().join();
    out.dwc = [es[0].hp, cs(es[1]), cs(es[2]), cs(es[3]), S.enemies.some(e => e.name === 'Imp'), (es[1].spellHolds || []).map(h => h.rounds).join()];
    return out;
  });
  ok(/Enlarged/.test(r.big) && r.bigFx && (r.bigFx.advSaves || []).includes('str') && /Reduced/.test(r.small), 'Enlarge/Reduce: weapon hits +1d4 or −1d4, Advantage on STR saves', [r.big, r.bigFx, r.small]);
  ok(/CON save/.test(r.foeCast) && r.foeFx && (r.foeFx.disSaves || []).includes('str') && /Reduced -/.test(r.foeHit) && r.foeEnd === 0 && /Enlarged \+/.test(r.foeBig), 'Enlarge/Reduce on a foe: a CON save, then its attack hits deal 1d4 less or more; it ends with Concentration', [r.foeCast, r.foeFx, r.foeHit, r.foeBig]);
  ok(/vanishes/.test(r.blink) && r.cant && !r.back, 'Blink: on 4–6 no foe can attack the caster until the start of their next turn', [r.blink, r.cant, r.back]);
  ok(/can't attack: on the Ethereal Plane \(Blink\)/.test(r.blinkAtk) && !/charmed/.test(r.blinkAtk), 'Blink: a foe swinging at the blinked-away caster logs the Ethereal Plane, not a charm', [r.blinkAtk]);
  ok(/can't attack: on the Ethereal Plane \(Blink\)\. It holds its turn/.test(r.blinkAi) && !/charm/.test(r.blinkAi), 'Blink: a foe on auto with no one else to hit holds its turn for the Ethereal Plane, not a charm', [r.blinkAi]);
  ok(r.dwc[0] === 0 && r.dwc[1] === 'blinded,deafened,stunned' && r.dwc[2] === 'deafened' && r.dwc[3] === '' && r.dwc[4] === false && r.dwc[5] === '600', 'Divine Word: by Hit Points, and a Fiend is sent home', [r.dwc, r.dw]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
