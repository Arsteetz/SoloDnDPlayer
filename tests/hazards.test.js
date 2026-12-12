// Hazards from the Rules Glossary (js/hazards.js). Run: node tests/hazards.test.js
//   1. the box   2. burning   3. suffocation   4. dehydration and malnutrition   5. a Long Rest and held Exhaustion
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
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

  await ev(() => {
    TT.clean = () => { switchMember(TT.bram, true); if (S.fx) delete S.fx.haz; S.exhaustion = 0; S.conditions = {}; $('charHP').value = 60; $('charTempHP').value = 0; hpChanged(true); };
    TT.hp = () => +$('charHP').value;
    TT.btns = () => [...document.querySelectorAll('#modalContent button[data-h]')].map(b => b.dataset.h).join();
    TT.press = async k => { Hazards.open(); await settled(); const b = document.querySelector(`#modalContent button[data-h="${k}"]`); if (!b) { closeModal(); return false; } b.click(); await settled(); return true; };
    TT.toBram = () => { for (let k = 0; k < 12; k++) { nextTurn(); clearTimeout(autoTimer); if (String((S.combat.order[S.combat.turn] || {}).id) === String(TT.bram)) break; } if (P.activeId !== TT.bram) switchMember(TT.bram, true); };
  });

  // ---------- 1: the box ----------
  let r = await ev(async () => {
    const out = {}; TT.clean(); const es = TT.fight(['Ogre'], 5, TT.bram); es[0].hp = es[0].maxHp = 300;
    out.x = FX.extraActions().filter(x => /Hazards|fire/.test(x.id)).map(x => `${x.name}|${x.cost}`).join(';');
    Battle.extra('fx:Hazards'); await settled(); out.open = $('modalOverlay').style.display === 'flex'; out.btns = TT.btns(); out.text = $('modalContent').innerText; closeModal(); out.act = Battle.turn().action;
    S.targetId = null; Hazards.open(); await settled(); out.noFoe = TT.btns(); closeModal(); S.targetId = es[0].id;
    return out;
  });
  ok(r.x === 'Hazards|free' && r.open && r.act === false && r.btns === 'ignite,igniteFoe,choke,water,food,nofood,fear,env' && r.noFoe === 'ignite,choke,water,food,nofood,fear,env', 'the Hazards button is free and lists what can happen to the character and the selected foe', [r.x, r.btns, r.noFoe]);
  ok(/Holding breath lasts 3 minutes first/.test(r.text) && /1 gallon a day/.test(r.text) && /1 pound a day/.test(r.text), 'it says how long the breath holds (1 + CON modifier minutes) and what a day needs', r.text.slice(0, 80));

  // ---------- 2: burning ----------
  r = await ev(async () => {
    const out = {}; const e = S.enemies[0];
    await TT.press('ignite'); out.on = [Hazards.burning(), Hazards.chipHTML().includes('Burning'), FX.extraActions().some(x => x.id === 'fx:Put out the fire')];
    TT.rig(0.6); let m0 = TT.mark(); const hp0 = TT.hp(); TT.toBram(); TT.rig(null); out.tick = [hp0 - TT.hp(), /Bram is burning: [^=]*= \*?\*?3 Fire/.test(TT.log(m0))];
    TT.fresh(); m0 = TT.mark(); Battle.extra('fx:Put out the fire'); out.out = [Hazards.burning(), !!S.conditions.prone, Battle.turn().action, /drops Prone and rolls on the ground/.test(TT.log(m0))];
    const hp1 = TT.hp(); TT.toBram(); out.noTick = hp1 - TT.hp() <= 0 || !/burning/.test(TT.log(TT.mark() - 3));
    // the foe
    await TT.press('igniteFoe'); out.foeOn = Hazards.burning(e.id); TT.rig(0.6); m0 = TT.mark(); const f0 = e.hp; P.autoMonsters = false; TT.toBram(); TT.rig(null); out.foe = [f0 - e.hp >= 3, /Ogre is burning: [^=]*= \*?\*?3 Fire/.test(TT.log(m0))];
    Hazards.open(); await settled(); out.foeBtn = TT.btns(); closeModal(); await TT.press('douseFoe'); out.foeOff = Hazards.burning(e.id);
    // a foe the fire kills does not get its turn
    Hazards.ignite(e.id); e.hp = 1; m0 = TT.mark(); for (let k = 0; k < 3 && e.hp > 0; k++) { nextTurn(); clearTimeout(autoTimer); } out.dead = [e.hp, /defeated/.test(TT.log(m0)), !/Ogre's turn/.test(TT.log(m0))];
    return out;
  });
  ok(r.on.every(Boolean) && r.tick[0] === 3 && r.tick[1], 'a burning character takes 1d4 Fire damage at the start of their turn', [r.on, r.tick]);
  ok(r.out[0] === false && r.out[1] && r.out[2] === true && r.out[3], 'putting the fire out is an action that leaves the character Prone', r.out);
  ok(r.foeOn && r.foe[0] && r.foe[1] && /douseFoe/.test(r.foeBtn) && r.foeOff === false, 'the selected foe can burn too, and the fire can be doused', [r.foe, r.foeBtn]);
  ok(r.dead[0] === 0 && r.dead[1] && r.dead[2], 'a foe killed by the fire does not take its turn', r.dead);

  // ---------- 3: suffocation ----------
  r = await ev(async () => {
    const out = {}; TT.clean(); const es = TT.fight(['Ogre'], 30, TT.bram); es[0].hp = 300; P.autoMonsters = false;
    S.exhaustion = 1; await TT.press('choke'); out.chip = Hazards.chipHTML().includes('Suffocating');
    const m0 = TT.mark(); TT.toBram(); out.one = S.exhaustion; TT.toBram(); out.two = S.exhaustion; out.l = TT.log(m0);
    Hazards.open(); await settled(); out.btns = TT.btns(); closeModal(); await TT.press('breathe'); out.after = [S.exhaustion, Hazards.chipHTML()]; TT.toBram(); out.still = S.exhaustion;
    return out;
  });
  ok(r.chip && r.one === 2 && r.two === 3 && /suffocating: 1 Exhaustion level at the end of the turn/.test(r.l), 'out of breath: 1 Exhaustion level at the end of each of the character\'s turns', [r.one, r.two]);
  ok(/breathe/.test(r.btns) && r.after[0] === 1 && r.after[1] === '' && r.still === 1, 'breathing again removes the levels gained from suffocating, and only those', [r.after, r.still]);

  // ---------- 4: dehydration and malnutrition ----------
  r = await ev(async () => {
    const out = {}; if (S.combat.active) endCombat(); S.enemies = []; TT.clean();
    await TT.press('water'); out.water = [S.exhaustion, S.fx.haz.thirst];
    TT.rig(0.9); let m0 = TT.mark(); await TT.press('food'); out.foodOk = [S.exhaustion, /gets through a day on short rations/.test(TT.log(m0))];
    TT.rig(0.05); m0 = TT.mark(); await TT.press('food'); TT.rig(null); out.foodFail = [S.exhaustion, S.fx.haz.hunger, /Constitution Save/.test(TT.log(m0))];
    S.exhaustion = 0; delete S.fx.haz; const days = []; for (let d = 1; d <= 6; d++) { await TT.press('nofood'); days.push(S.exhaustion); } out.days = days.join();
    Hazards.open(); await settled(); out.btns = TT.btns(); closeModal();
    return out;
  });
  ok(r.water.join() === '1,1', 'a day on less than half the water: 1 Exhaustion level', r.water);
  ok(r.foodOk[0] === 1 && r.foodOk[1] && r.foodFail[0] === 2 && r.foodFail[1] === 1 && r.foodFail[2], 'a day on less than half the food: a DC 10 Constitution save, or 1 Exhaustion level', [r.foodOk, r.foodFail]);
  ok(r.days === '0,0,0,0,1,2' && /ate/.test(r.btns), 'no food at all: nothing for four days, then 1 Exhaustion level at the end of the fifth and each later day', r.days);

  // ---------- 5: a Long Rest ----------
  r = await ev(async () => {
    const out = {}; TT.clean(); await TT.press('water'); await TT.press('water'); changeExhaustion(1); out.start = S.exhaustion;      // 2 from thirst, 1 from something else
    let m0 = TT.mark(); takeLongRest(); out.rest1 = S.exhaustion; takeLongRest(); out.rest2 = S.exhaustion; out.l = TT.log(m0);
    await TT.press('drank'); takeLongRest(); out.rest3 = S.exhaustion; takeLongRest(); out.rest4 = S.exhaustion;
    switchMember(TT.cora, true); out.other = [S.exhaustion, Hazards.locked()];
    return out;
  });
  ok(r.start === 3 && r.rest1 === 2 && r.rest2 === 2 && /stays at 2: it comes from thirst or hunger/.test(r.l), 'a Long Rest does not remove Exhaustion that thirst still holds', [r.start, r.rest1, r.rest2]);
  ok(r.rest3 === 1 && r.rest4 === 0 && r.other.join() === '0,0', 'after a full day\'s water, rests remove it again; other characters are not touched', [r.rest3, r.rest4, r.other]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
