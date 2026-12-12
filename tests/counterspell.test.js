// Counterspell against a monster's spell (js/counterspell.js). Run: node tests/counterspell.test.js
//   1. countering a monster's spell      2. the save succeeds, saying no, when it is not possible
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
    TT.wiz = () => { switchMember(TT.cora, true); S.spells = [{ id: 9101, name: 'Counterspell', level: '3', prepared: true }, { id: 9102, name: 'Fire Bolt', level: 'C', prepared: true }]; for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 4 ? 2 : 0; S.spellSlots[l].used = 0; } $('spellAbility').value = 'wis'; $('statWis').value = 16; refreshSheet(); saveNow(); };
    TT.used = id => { const sl = id === P.activeId ? S.spellSlots : memberById(id).data.spellSlots; return [3, 4].map(l => sl[l].used).join(); };
    TT.rx = id => (id === P.activeId ? !FX.reactionFree() : !!((memberById(id).data.fx || {}).reactionUsed));
    TT.mage = dist => { const es = TT.fight(['Mage'], dist === undefined ? 30 : dist, TT.cora); es[0].hp = 300; delete es[0].uses; return es[0]; };
    TT.hp = id => +(id === P.activeId ? $('charHP').value : memberById(id).data.hp);
  });

  // ---------- 1: countering a monster's spell ----------
  let r = await ev(async () => {
    const out = {}; TT.wiz(); const mage = TT.mage(); out.who = Counter.who(mage).map(m => memberName(m)).join(); out.dc = spellDC();
    P.members.forEach(m => { if (m.id === P.activeId) { $('charHP').value = 60; hpChanged(true); } else m.data.hp = '60'; });
    TT.rig(0.05); let m0 = TT.mark(); out.res = Monsters.use(mage.id, 'Fireball', [TT.bram, TT.cora]); TT.rig(null);
    out.l = TT.log(m0); out.used = TT.used(TT.cora); out.rx = TT.rx(TT.cora); out.hp = [TT.hp(TT.bram), TT.hp(TT.cora)]; out.uses = JSON.stringify(mage.uses || {});
    // the Reaction is spent: the next spell goes through
    m0 = TT.mark(); TT.rig(0.5); Monsters.use(mage.id, 'Fireball', [TT.bram, TT.cora]); TT.rig(null); out.l2 = TT.log(m0); out.used2 = TT.used(TT.cora); out.hp2 = [TT.hp(TT.bram), TT.hp(TT.cora)]; out.uses2 = JSON.stringify(mage.uses || {});
    return out;
  });
  ok(r.who === 'Cora' && r.dc === 14, 'the character with Counterspell prepared can counter', [r.who, r.dc]);
  ok(asked.length === 1 && /Mage is casting Fireball \(a level 4 spell\)/.test(asked[0]) && /Cora's Reaction and a level 3 slot/.test(asked[0]) && /DC 14/.test(asked[0]), 'the player is asked, with the slot and the DC', asked[0]);
  ok(r.res === true && /Cora casts Counterspell as a Reaction \(level 3 slot\) against Mage's Fireball/.test(r.l) && /Mage CON save/.test(r.l) && /Fireball dissipates/.test(r.l), 'a failed Constitution save: the spell dissipates', r.l);
  ok(r.used === '1,0' && r.rx === true && r.hp.join() === '60,60' && r.uses === '{}', 'it costs the Reaction and a level 3 slot; nobody is hurt and the Mage keeps its use', [r.used, r.rx, r.hp, r.uses]);
  ok(asked.length === 1 && !/Counterspell/.test(r.l2) && r.used2 === '1,0' && (r.hp2[0] < 60 || r.hp2[1] < 60) && /Fireball/.test(r.uses2), 'with the Reaction spent the next Fireball goes off', [r.l2.slice(0, 120), r.hp2, r.uses2]);

  // ---------- 2: the save succeeds; saying no; when it is not possible ----------
  sayYes = true; asked.length = 0;
  r = await ev(async () => {
    const out = {}; TT.wiz(); const mage = TT.mage(); P.members.forEach(m => { if (m.id === P.activeId) { $('charHP').value = 60; hpChanged(true); } else m.data.hp = '60'; });
    TT.rig(0.95); let m0 = TT.mark(); Monsters.use(mage.id, 'Fireball', [TT.bram]); TT.rig(null); out.l = TT.log(m0); out.used = TT.used(TT.cora); out.hp = TT.hp(TT.bram);
    return out;
  });
  ok(/goes off all the same/.test(r.l) && r.used === '1,0' && r.hp < 60, 'a successful save: the slot and Reaction are spent and the spell goes off', [r.l.slice(0, 260), r.hp]);
  sayYes = false; asked.length = 0;
  r = await ev(async () => {
    const out = {}; TT.wiz(); const mage = TT.mage(); let m0 = TT.mark(); TT.rig(0.5); Monsters.use(mage.id, 'Fireball', [TT.bram]); TT.rig(null); out.no = [/Counterspell/.test(TT.log(m0)), TT.used(TT.cora), TT.rx(TT.cora)];
    return out;
  });
  ok(asked.length === 1 && r.no.join() === 'false,0,0,false', 'saying no keeps the slot and the Reaction', r.no);
  sayYes = true; asked.length = 0;
  r = await ev(async () => {
    const out = {}; TT.wiz(); let mage = TT.mage(90); out.far = Counter.who(mage).length;
    mage = TT.mage(30); S.spellSlots[3].used = 2; S.spellSlots[4].used = 2; out.noSlot = Counter.who(mage).length; S.spellSlots[4].used = 1; out.slot4 = Counter.who(mage).length;
    TT.rig(0.05); let m0 = TT.mark(); Monsters.use(mage.id, 'Fireball', [TT.bram]); TT.rig(null); out.up = [/level 4 slot/.test(TT.log(m0)), TT.used(TT.cora)];
    TT.wiz(); mage = TT.mage(30); S.spells[0].prepared = false; out.unprep = Counter.who(mage).length; S.spells[0].prepared = true;
    setCondition('stunned', true, 'test', null, true); out.stunned = Counter.who(mage).length; setCondition('stunned', false, 'test', null, true);
    // the counterspeller is not the character on screen; an Auto companion decides alone
    saveNow(); switchMember(TT.bram, true); out.other = Counter.who(mage).map(m => memberName(m)).join(); memberById(TT.cora).control = 'auto';
    TT.rig(0.05); m0 = TT.mark(); out.res = Monsters.use(mage.id, 'Fireball', [TT.bram]); TT.rig(null); out.auto = [TT.log(m0).slice(0, 160), TT.used(TT.cora), TT.rx(TT.cora), TT.used(TT.bram)]; memberById(TT.cora).control = 'player';
    return out;
  });
  ok(r.far === 0 && r.noSlot === 0 && r.slot4 === 1 && r.up[0] && r.up[1] === '2,2', 'not beyond 60 ft, not without a slot of level 3 or more; a higher slot is used when it is the lowest left', [r.far, r.noSlot, r.slot4, r.up]);
  ok(r.unprep === 0 && r.stunned === 0, 'not when unprepared or unable to act', [r.unprep, r.stunned]);
  ok(asked.length === 1 && r.other === 'Cora' && r.res === true && /Cora casts Counterspell/.test(r.auto[0]) && r.auto[1] === '1,0' && r.auto[2] === true && r.auto[3] === '0,0', 'an Auto companion counters by itself, from its own slots and Reaction, while another character is on screen', r.auto);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
