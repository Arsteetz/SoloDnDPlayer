// Ranged crits and "creatures of your choice". Run: node tests/ranged-crit-creature-choice.test.js [folder of another copy of the app]
//   1. a hit from within 5 ft on a Paralyzed or Unconscious target is a Critical Hit, with a bow and a spell attack too; a Reach
//      weapon from 10 ft is not (engine/rules.js, js/features-ui.js, js/magic.js)
//   2. a harmful spell that can pick a party member (Bane) shows its save on their card (js/battle.js)
//   3. Compulsion, Dissonant Whispers, Enthrall, Sleep and Slow can pick a party member; Hold Person can't (engine/spells.js;
//      what Sleep and Slow do to them: tests/party-repeat-saves.test.js)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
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
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 9), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; t.slotSpell = false; if (S.fx) S.fx.turn = {}; };
    TT.weapons = () => [{ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }, { id: 78, name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true, range: 'ranged' },
      { id: 79, name: 'Glaive', ability: 'str', dmgDice: '1d10', dmgType: 'Slashing', isProf: true, range: 'melee' }];
    // two Ogres, `dist` ft away, on the turn of member `id`
    TT.fight = (dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; S.weapons = TT.weapons(); hpChanged(true); });
      switchMember(id, true);
      const es = [0, 1].map(() => { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 900; e.fearless = true; return e; });
      TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.spells = names => { let id = 9000; TT.ids = {}; S.spells = names.map(nm => { const d = SRDEngine.findSpell(nm); TT.ids[d.name] = ++id; return { id, name: d.name, level: d.level ? String(d.level) : 'C', prepared: true }; }); for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 5 ? 4 : 0; S.spellSlots[l].used = 0; } };
    TT.card = id => document.querySelector(`.bt-pc[data-member="${id}"]`);
    TT.badge = id => { const x = TT.card(id).querySelector('.bt-odds'); return x ? x.textContent.replace(/\s+/g, ' ').trim() : ''; };
    TT.conds = id => Object.keys((String(id) === String(P.activeId) ? S.conditions : memberById(id).data.conditions) || {}).join();
    TT.hp = id => parseInt(String(id) === String(P.activeId) ? $('charHP').value : memberById(id).data.hp);
  });

  // ---------- 1: the Critical Hit ----------
  let r = await ev(async () => {
    const out = {}, R = SRDEngine.rules, a = { id: 'a', conditions: {} }, crit = (cond, o) => !!R.d20Modifiers('attack', a, { target: { id: 't', conditions: { [cond]: true } }, ...o }).autoCrit;
    out.eng = [crit('paralyzed', { ranged: true, within5: true }), crit('unconscious', { ranged: true, within5: true }), crit('paralyzed', { ranged: true, within5: false }), crit('paralyzed', { within5: true }), crit('paralyzed', { within5: false }), crit('stunned', { ranged: true, within5: true })].join();
    // a 17 on the d20 with each weapon, Ogre Paralyzed
    const es = TT.fight(5, TT.bram), e = es[0]; es[1].dist = 60; setEnemyCondition(e.id, 'paralyzed', true);
    const hit = async (wid, dist) => { e.dist = dist; e.hp = 900; TT.fresh(); S.targetId = e.id; const m0 = TT.mark(), t = TT.answer(); TT.rig(0.8); rollAttack(wid); await settled(); TT.rig(null); clearInterval(t); const l = TT.log(m0); return [/CRITICAL HIT/.test(l), /automatic critical/.test(l), /HIT/.test(l)].join(); };
    out.bow5 = await hit(78, 5); out.bow30 = await hit(78, 30); out.sword5 = await hit(77, 5); out.glaive10 = await hit(79, 10); out.glaive5 = await hit(79, 5);
    // the foe's side: an archer next to an Unconscious hero, then 30 ft away
    const bow = { name: 'Shortbow', kind: 'ranged', range: '80/320' }, foe = d => { e.dist = d; return !!R.d20Modifiers('attack', { id: e.id, conditions: {} }, { target: { id: P.activeId, conditions: { unconscious: true } }, ranged: true, within5: false, ...Range.foeCtx(e, bow, P.activeId) }).autoCrit; };
    out.foe = [foe(5), foe(30)].join();
    // spell attacks: Cora's Fire Bolt (ranged) and Shocking Grasp (melee)
    const es2 = TT.fight(5, TT.cora), f = es2[0]; es2[1].dist = 60; setEnemyCondition(f.id, 'paralyzed', true); TT.spells(['Fire Bolt', 'Shocking Grasp']); out.ability = $('spellAbility').value;
    const zap = async (name, dist) => { f.dist = dist; f.hp = 900; TT.fresh(); S.targetId = f.id; const m0 = TT.mark(), t = TT.answer(); TT.rig(0.8); castSpell(TT.ids[name], { targets: [f.id] }); await settled(); TT.rig(null); clearInterval(t); const l = TT.log(m0); return [/CRITICAL HIT/.test(l), /automatic critical/.test(l), /HIT/.test(l), f.hp < 900].join(); };
    out.bolt5 = await zap('Fire Bolt', 5); out.bolt30 = await zap('Fire Bolt', 30); out.grasp5 = await zap('Shocking Grasp', 5);
    // the badge before the click says so too
    f.dist = 5; TT.fresh(); Battle.castUI(TT.ids['Fire Bolt']); await settled(); out.badge = /Hit is a critical/.test(document.querySelector(`.bt-card[data-enemy="${f.id}"]`).textContent); Battle.disarm();
    return out;
  });
  ok(r.eng === 'true,true,false,true,false,false', 'engine: any attack from within 5 ft of a Paralyzed or Unconscious target crits, none from farther', r.eng);
  ok(r.bow5 === 'true,true,true', 'a Longbow hit from 5 ft on a Paralyzed foe is a Critical Hit', r.bow5);
  ok(r.bow30 === 'false,false,true', 'the same shot from 30 ft is a plain hit', r.bow30);
  ok(r.sword5 === 'true,true,true' && r.glaive5 === 'true,true,true', 'a melee hit from 5 ft still crits', [r.sword5, r.glaive5]);
  ok(r.glaive10 === 'false,false,true', 'a Reach weapon from 10 ft is a plain hit', r.glaive10);
  ok(r.foe === 'true,false', "a foe's ranged attack from 5 ft at an Unconscious hero crits, from 30 ft it doesn't", r.foe);
  ok(r.bolt5 === 'true,true,true,true' && r.grasp5 === 'true,true,true,true', 'a spell attack that hits from 5 ft crits (Fire Bolt, Shocking Grasp)', [r.bolt5, r.grasp5, r.ability]);
  ok(r.bolt30 === 'false,false,true,true', 'Fire Bolt from 30 ft is a plain hit', r.bolt30);
  ok(r.badge, 'the odds badge of a ranged spell attack at 5 ft says the hit is a critical');

  // ---------- 2: the save on a party member's card ----------
  r = await ev(async () => {
    const out = {}; TT.fight(30, TT.cora); TT.spells(['Bane', 'Bless', 'Hold Person', 'Compulsion', 'Dissonant Whispers', 'Enthrall', 'Sleep', 'Slow']);
    const arm = async nm => { Battle.disarm(); TT.fresh(); Battle.castUI(TT.ids[nm]); await settled(); };
    await arm('Bane'); out.bane = TT.badge(TT.bram); out.dc = spellDC();
    await arm('Bless'); out.bless = TT.badge(TT.bram);
    await arm('Hold Person'); out.hold = TT.badge(TT.bram);
    Battle.disarm(); await settled(); out.none = TT.badge(TT.bram);
    return out;
  });
  ok(new RegExp(`CHA save vs DC ${r.dc}`).test(r.bane) && /Fail: −1d4 attacks, −1d4 saves/.test(r.bane), "Bane armed: a party member's card shows the save and what failing does", r.bane);
  ok(/\+1d4 attacks/.test(r.bless), "Bless armed: the party member's badge is as before", r.bless);
  ok(r.hold === '' && r.none === '', 'a foes-only spell, or nothing armed: no badge on the party member', [r.hold, r.none]);

  // ---------- 3: creatures of your choice ----------
  r = await ev(async () => {
    const out = {}; const es = TT.fight(30, TT.cora);
    const arm = async nm => { Battle.disarm(); TT.fresh(); Battle.castUI(TT.ids[nm]); await settled(); };
    out.any = []; for (const nm of ['Bane', 'Compulsion', 'Dissonant Whispers', 'Enthrall', 'Sleep', 'Slow', 'Hold Person', 'Bless']) { await arm(nm); out.any.push(`${nm}:${!!Battle.armed.any}:${Battle.spellTargetWhy(Battle.armed, TT.bram) || 'ok'}`); }
    // Dissonant Whispers on Bram: he fails the save and takes the damage
    await arm('Dissonant Whispers'); out.banner = document.querySelector('.bt-banner.armed').textContent.replace(/\s+/g, ' '); out.dw = TT.badge(TT.bram);
    let m0 = TT.mark(), t = TT.answer(); TT.rig(0); TT.card(TT.bram).click(); await settled(); TT.rig(null); clearInterval(t);
    out.dwLog = TT.log(m0); out.dwHp = TT.hp(TT.bram); out.dwFoes = es.map(e => e.hp).join(); out.dwSlot = S.spellSlots[1].used; out.dwArmed = !!Battle.armed;
    // Compulsion on Bram: Charmed until Cora's Concentration ends
    await arm('Compulsion'); m0 = TT.mark(); t = TT.answer(); TT.rig(0); TT.card(TT.bram).click(); await settled(); TT.rig(null); clearInterval(t);
    out.coLog = TT.log(m0); out.co = [TT.conds(TT.bram), (S.concentration || {}).spell, S.spellSlots[4].used]; Battle.endConc(); await settled(); out.coAfter = TT.conds(TT.bram);
    // foes stay the default: the same key twice casts at the current foe
    TT.fresh(); S.targetId = es[1].id; es[1].hp = 900; TT.rig(0); Battle.castUI(TT.ids['Dissonant Whispers']); Battle.castUI(TT.ids['Dissonant Whispers']); await settled(); TT.rig(null);
    out.dflt = [es[1].hp < 900, TT.hp(TT.bram) === out.dwHp, !!Battle.armed];
    // a foes-only spell still refuses the party member
    await arm('Hold Person'); m0 = TT.mark(); TT.card(TT.bram).click(); await settled(); out.sleep = [TT.log(m0), Battle.armed && Battle.armed.picked.length]; Battle.disarm();
    return out;
  });
  ok(r.any.join() === 'Bane:true:ok,Compulsion:true:ok,Dissonant Whispers:true:ok,Enthrall:true:ok,Sleep:true:ok,Slow:true:ok,Hold Person:false:This spell targets enemies,Bless:false:ok', 'who can pick a party member: Bane, Compulsion, Dissonant Whispers, Enthrall, Sleep, Slow', r.any);
  ok(/a enemy \(or a party member\)/.test(r.banner) && /WIS save vs DC \d+/.test(r.dw) && /Fail: damage/.test(r.dw), 'Dissonant Whispers armed: the banner and the card say a party member can be picked', [r.banner, r.dw]);
  ok(/Bram: Wisdom Save\*{0,2} \(Dissonant Whispers\)/.test(r.dwLog) && !/in the area/.test(r.dwLog) && /Bram is hit by Dissonant Whispers/.test(r.dwLog) && r.dwHp < 60 && r.dwFoes === '900,900' && r.dwSlot === 1 && !r.dwArmed, 'cast on Bram: he rolls the save, fails and takes the damage; no foe is touched, one slot', [r.dwHp, r.dwFoes, r.dwSlot, r.dwLog.replace(/\n/g, ' // ').slice(0, 300)]);
  ok(/Bram: Wisdom Save/.test(r.coLog) && r.co[0] === 'charmed' && r.co[1] === 'Compulsion' && r.co[2] === 1 && r.coAfter === '', 'Compulsion on Bram: Charmed, and it ends with the Concentration', [r.co, r.coAfter, r.coLog.replace(/\n/g, ' // ').slice(0, 300)]);
  ok(r.dflt[0] && r.dflt[1] && !r.dflt[2], 'pressing the spell twice still casts it at the current foe only', r.dflt);
  ok(/Can't target Bram with Hold Person: This spell targets enemies/.test(r.sleep[0]) && r.sleep[1] === 0, 'Hold Person still refuses a party member', r.sleep);

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
