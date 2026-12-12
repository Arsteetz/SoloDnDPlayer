// Knocking a creature out (js/knockout.js). Run: node tests/knockout.test.js
//   1. the switch and the knock-out      2. the knocked-out foe in the fight      3. first aid, healing, the end of the fight
//   4. first aid is the sheet's own Medicine check (d20Test): proficiency, the dice override, Guidance, Heroic Inspiration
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
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.held = e => { const c = (e.conditions || {}).grappled; return c ? `${c.source}:${c.dc}` : ''; };
    TT.click = id => { const t = setInterval(() => { const b = $(id); if ($('modalOverlay').style.display === 'flex' && b) { clearInterval(t); b.click(); } }, 5); return t; };
  });


  await ev(() => { TT.sword = () => ({ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }); TT.bow = () => ({ id: 78, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' });
    TT.arm = () => { P.members.forEach(m => { const d = m.id === P.activeId ? S : m.data; d.weapons = [TT.sword(), TT.bow()]; }); }; });

  // ---------- 1: the switch and the knock-out ----------
  let r = await ev(async () => {
    const out = {}; TT.arm(); const [gob, ogre] = TT.fight(['Goblin Warrior', 'Ogre']); TT.arm(); gob.hp = 3;
    out.ex0 = FX.extraActions().filter(x => x.name === 'Knock out').map(x => `${x.cost}:${x.on}`).join();
    // off: the foe is defeated as always
    TT.rig(0.8); let m0 = TT.mark(); S.targetId = gob.id; rollAttack(77); out.off = [TT.log(m0), gob.hp, !!gob.ko];
    gob.hp = 3; TT.fresh(); m0 = TT.mark(); Battle.extra('fx:Knock out'); out.on = [KnockOut.on(), TT.log(m0), Battle.turn().action, Battle.turn().bonus];
    // a ranged attack does not knock out
    S.targetId = gob.id; m0 = TT.mark(); rollAttack(78); out.bow = [TT.log(m0), gob.hp, !!gob.ko];
    gob.hp = 3; TT.fresh(); S.targetId = gob.id; m0 = TT.mark(); rollAttack(77); out.ko = [TT.log(m0), gob.hp, Object.keys(gob.conditions).join(), KnockOut.is(gob), S.targetId === ogre.id];
    // a hit that does not drop the foe is a normal hit
    TT.fresh(); ogre.hp = 200; m0 = TT.mark(); rollAttack(77); out.ogre = [ogre.hp < 200, KnockOut.is(ogre)];
    await settled(); out.card = /Knocked out/.test($('battle').textContent);
    out.saved = JSON.parse(JSON.stringify(gatherCharData({ log: false }))).fx.knock;
    TT.rig(null); return out;
  });
  ok(r.ex0 === 'free:false', 'Knock out is a free switch, off to begin with', r.ex0);
  ok(/defeated/.test(r.off[0]) && r.off[1] === 0 && !r.off[2], 'off: a melee hit defeats the foe as before', r.off[0].slice(-60));
  ok(r.on[0] && /fights to knock out/.test(r.on[1]) && r.on[2] === false && r.on[3] === false && r.saved === true, 'switching it on costs no action and is saved with the character', r.on);
  ok(/defeated/.test(r.bow[0]) && r.bow[1] === 0 && !r.bow[2], 'a ranged attack does not knock out', r.bow[0].slice(-60));
  ok(/knocked out 💤 \(1 HP, Unconscious\)/.test(r.ko[0]) && r.ko[1] === 1 && r.ko[2] === 'unconscious,prone' && r.ko[3] && r.ko[4], 'on: the melee hit leaves the foe at 1 Hit Point, Unconscious and Prone, and the target moves on', r.ko);
  ok(r.ogre[0] && !r.ogre[1] && r.card, 'a hit that does not drop a foe is a normal hit; the card says Knocked out', [r.ogre, r.card]);

  // ---------- 2: the knocked-out foe in the fight ----------
  r = await ev(async () => {
    const out = {}; const [gob, ogre] = S.enemies;
    // its turn: nothing
    P.autoMonsters = true; let m0 = TT.mark(); for (let k = 0; k < 8 && String(S.combat.order[S.combat.turn].id) !== String(gob.id); k++) { nextTurn(); clearTimeout(autoTimer); } enemyAttack && 0; await settled(1100); clearTimeout(autoTimer); P.autoMonsters = false;
    out.turn = /Goblin Warrior (attacks|→)|Scimitar|Shortbow/.test(TT.log(m0));
    // an Auto companion leaves it alone
    for (let k = 0; k < 8 && String(S.combat.order[S.combat.turn].id) !== String(TT.cora); k++) { nextTurn(); clearTimeout(autoTimer); }
    switchMember(TT.cora, true); TT.fresh(); S.targetId = gob.id; ogre.dist = 5; gob.dist = 5; TT.rig(0.7); m0 = TT.mark(); memberById(TT.cora).control = 'auto';
    const t = TT.answer(); await Promise.race([Promise.resolve(FX.autoTurn(pcRestrictions())), wait(3000)]); clearInterval(t); await settled(); memberById(TT.cora).control = 'player'; TT.rig(null);
    out.auto = [TT.log(m0).slice(0, 200), gob.hp, S.targetId === ogre.id];
    // you can still finish it: Unconscious, so a melee hit within 5 ft is a critical hit
    for (let k = 0; k < 8 && String(S.combat.order[S.combat.turn].id) !== String(TT.bram); k++) { nextTurn(); clearTimeout(autoTimer); }
    switchMember(TT.bram, true); TT.fresh(); Battle.extra('fx:Knock out'); out.offAgain = KnockOut.on(); gob.hp = 1; S.targetId = gob.id; TT.rig(0.8); m0 = TT.mark(); rollAttack(77); TT.rig(null); out.finish = [/automatic critical/.test(TT.log(m0)), gob.hp, KnockOut.is(gob), TT.log(m0).slice(0, 160)];
    return out;
  });
  ok(r.turn === false, 'a knocked-out foe does nothing on its turn', r.turn);
  ok(!/Goblin/.test(r.auto[0]) && r.auto[1] === 1 && r.auto[2], 'an Auto companion attacks someone else', r.auto);
  ok(r.offAgain === false && r.finish[0] && r.finish[1] === 0 && !r.finish[2], 'with the switch off you can still finish it', r.finish);

  // ---------- 3: first aid, healing, the end of the fight ----------
  r = await ev(async () => {
    const out = {}; TT.arm(); let [gob, ogre] = TT.fight(['Goblin Warrior', 'Ogre']); TT.arm(); gob.hp = 3; Battle.extra('fx:Knock out'); TT.rig(0.8); S.targetId = gob.id; rollAttack(77);
    TT.fresh(); TT.rig(0.1); let m0 = TT.mark(); out.fail = [KnockOut.rouse(gob.id), TT.log(m0), KnockOut.is(gob), Battle.turn().action];
    m0 = TT.mark(); out.noAct = [KnockOut.rouse(gob.id), TT.log(m0)];
    TT.fresh(); TT.rig(0.9); m0 = TT.mark(); out.okk = [KnockOut.rouse(gob.id), TT.log(m0), KnockOut.is(gob), gob.hp, Object.keys(gob.conditions).join()];
    // healing wakes it too
    gob.hp = 3; TT.fresh(); TT.rig(0.8); S.targetId = gob.id; rollAttack(77); out.again = KnockOut.is(gob); gob.hp = 4; out.healed = KnockOut.is(gob);
    // the fight ends when only knocked-out foes are left
    gob.hp = 3; TT.fresh(); S.targetId = gob.id; rollAttack(77); ogre.hp = 0; TT.rig(null); m0 = TT.mark(); nextTurn(); clearTimeout(autoTimer); out.end = [S.combat.active, /Combat over/.test(TT.log(m0)), gob.hp];
    return out;
  });
  ok(r.fail[0] === false && /Medicine Check: d20\(3\)/.test(r.fail[1]) && /Wisdom \(Medicine\) \d+ vs DC 10/.test(r.fail[1]) && /stays Unconscious/.test(r.fail[1]) && r.fail[2] && r.fail[3] === true, 'first aid is an action and a DC 10 Wisdom (Medicine) check; a failure changes nothing', r.fail);
  ok(r.noAct[0] === false && /already used the action/.test(r.noAct[1]), 'no second try without an action', r.noAct);
  ok(r.okk[0] === true && /comes to, with 1 Hit Point/.test(r.okk[1]) && !r.okk[2] && r.okk[3] === 1 && r.okk[4] === 'prone', 'a success wakes it with 1 Hit Point, still Prone', r.okk);
  ok(r.again && !r.healed, 'regaining Hit Points ends the knock-out as well', [r.again, r.healed]);
  ok(r.end[0] === false && r.end[1] && r.end[2] === 1, 'the fight ends when only knocked-out foes are left', r.end);

  // ---------- 4: first aid rolls the sheet's Medicine check (d20Test), not a bare d20 ----------
  r = await ev(async () => {
    const out = {};
    const ko = () => { const [gob] = TT.fight(['Goblin Warrior']); TT.arm(); S.fx = S.fx || {}; S.fx.knock = true; gob.hp = 3; TT.rig(0.8); S.targetId = gob.id; rollAttack(77); TT.fresh(); return gob; };
    const tr = (S.trackers || []).find(t => t.name === 'Heroic Inspiration'); if (tr) tr.used = tr.uses;   // no reroll in 4a-4c
    // a: proficiency counts (Fighter 5, Wis 10, PB +3): d20 7 + 3 = 10 succeeds; the old roll added only the Wisdom modifier
    let gob = ko(); S.skills.medicine = true; TT.rig(0.3); let m0 = TT.mark(); out.prof = [KnockOut.rouse(gob.id), TT.log(m0), KnockOut.is(gob)]; S.skills.medicine = false;
    // b: the one-roll dice override (Advantage) is used and used up
    gob = ko(); TT.rig(0.05); setMode('adv'); m0 = TT.mark(); KnockOut.rouse(gob.id); out.adv = [TT.log(m0), rollMode];
    // c: Guidance adds its d4
    gob = ko(); S.effects = [{ name: 'Guidance', mods: { checkBonusDice: '1d4' } }]; TT.rig(0.05); m0 = TT.mark(); KnockOut.rouse(gob.id); out.guid = TT.log(m0); S.effects = [];
    // d: a failed check is offered Heroic Inspiration (it knows the DC)
    gob = ko(); if (tr) tr.used = 0; S.fx.heroic = true; TT.rig(0.05); m0 = TT.mark(); KnockOut.rouse(gob.id); out.heroic = [TT.log(m0), !!tr];
    TT.rig(null); return out;
  });
  ok(r.prof[0] === true && /Medicine Check: d20\(7\) \+3 = 10/.test(r.prof[1]) && !r.prof[2], 'first aid adds Medicine proficiency (d20 7 + 3 = 10 wakes the foe)', r.prof);
  ok(/Advantage: manual override/.test(r.adv[0]) && /d20\[2,2\]/.test(r.adv[0]) && r.adv[1] === 'normal', 'first aid uses the dice override (Advantage) and uses it up', r.adv);
  ok(/\(Guidance\)/.test(r.guid), 'Guidance adds its d4 to the first-aid check', r.guid);
  ok(/Heroic Inspiration/.test(r.heroic[0]), 'a failed first-aid check is offered Heroic Inspiration', r.heroic);

  // ---------- a melee spell attack (Shocking Grasp) knocks out; a ranged one (Fire Bolt) does not ----------
  r = await ev(() => {
    const out = {}; const [gob, g2] = TT.fight(['Goblin Warrior', 'Goblin Warrior']); S.fx = S.fx || {}; S.fx.knock = true; $('spellAbility').value = 'int';
    S.spells = [{ id: 9701, name: 'Shocking Grasp', level: 'C' }, { id: 9702, name: 'Fire Bolt', level: 'C' }];
    gob.hp = 1; S.targetId = gob.id; TT.rig(0.9); Battle.castUI(9701); if (Battle.armed) Battle.pick(gob.id); TT.rig(null);
    out.sg = [gob.hp, KnockOut.is(gob)];
    TT.fresh(); Battle.turn().slotSpell = false; g2.hp = 1; S.targetId = g2.id; TT.rig(0.9); Battle.castUI(9702); if (Battle.armed) Battle.pick(g2.id); TT.rig(null);
    out.fb = [g2.hp, KnockOut.is(g2)]; out.flag = KnockOut.melee;
    S.fx.knock = false; return out;
  });
  ok(r.sg[0] === 1 && r.sg[1], 'Shocking Grasp (a melee spell attack) knocks the goblin out', r);
  ok(r.fb[0] === 0 && !r.fb[1] && r.flag === false, 'Fire Bolt (a ranged spell attack) drops it as usual', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
