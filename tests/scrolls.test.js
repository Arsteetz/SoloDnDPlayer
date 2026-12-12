// Spell Scrolls (js/scrolls.js). Run: node tests/scrolls.test.js
//   1. the table and the names   2. what is offered   3. reading in a fight   4. spells above the reader's level   5. materials, cleanup, out of a fight   6. a spell that attacks again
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
    TT.priest = top => { switchMember(TT.cora, true); S.spells = [{ id: 9401, name: 'Bless', level: '1', prepared: true }]; for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= (top === undefined ? 3 : top) ? 2 : 0; S.spellSlots[l].used = 0; }
      $('spellAbility').value = 'wis'; S.inventory = []; S.concentration = null; S.effects = []; $('cur-gp').value = 0; $('cur-pp').value = 0; refreshSheet(); saveNow(); };
    TT.give = (id, name, qty) => { S.inventory.push({ id, name, qty: qty || 1 }); };
    TT.inv = () => S.inventory.map(i => `${i.id}x${i.qty}`).join();
    TT.used = () => [1, 2, 3, 4, 5].map(l => `${S.spellSlots[l].used}/${S.spellSlots[l].max}`).join();
    TT.x = () => FX.extraActions().filter(x => /^fx:Scroll /.test(x.id));
    TT.ogre = () => { const es = TT.fight(['Ogre'], 30, TT.cora); es[0].hp = es[0].maxHp = 300; return es[0]; };
    TT.turn = () => { TT.fresh(); const t = Battle.turn(); t.slotSpell = false; t.reaction = false; };
    // press the scroll's button, then pick the target like a click on the foe would
    TT.readAt = async (itemId, targets, v) => { TT.turn(); const m0 = TT.mark(); TT.rig(v === undefined ? null : v); Battle.extra(`fx:Scroll ${itemId}`); await settled(); const a = Battle.armed; let res = 'not armed'; if (a) { res = castSpell(a.id, { targets }); Battle.disarm(); } TT.rig(null); return { res, armed: a ? a.name : '', l: TT.log(m0), inv: TT.inv(), used: TT.used(), act: Battle.turn().action, bonus: Battle.turn().bonus, slotSpell: !!Battle.turn().slotSpell, temp: S.spells.filter(s => s.scroll !== undefined).length }; };
  });

  // ---------- 1: the table and the names ----------
  let r = await ev(() => ({ t: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => { const n = Scrolls.numbers(l); return `${n.dc}/${n.atk}`; }).join(' '), names: ['Spell Scroll: Fireball', 'Scroll of Cure Wounds', 'Spell Scroll (Fire Bolt)', 'Fireball scroll', 'Spell Scroll (Level 3)', 'Scroll of Protection', 'Rope'].map(n => { const s = Scrolls.spellName(n), d = s ? SRDEngine.findSpell(s) : null; return d ? d.name : '-'; }).join() }));
  ok(r.t === '13/5 13/5 13/5 15/7 15/7 17/9 17/9 18/10 18/10 19/11', 'save DC and attack bonus by the scroll\'s spell level follow the rules table', r.t);
  ok(r.names === 'Fireball,Cure Wounds,Fire Bolt,Fireball,-,-,-', 'a scroll is an Inventory line that names its spell', r.names);

  // ---------- 2: what is offered ----------
  r = await ev(async () => {
    const out = {}; TT.priest(); const e = TT.ogre(); out.none = TT.x().length;
    TT.give(11, 'Scroll of Guiding Bolt', 2); TT.give(12, 'Spell Scroll: Sacred Flame'); TT.give(13, 'Scroll of Fireball'); TT.give(14, 'Spell Scroll (Level 3)'); TT.give(15, 'Scroll of Healing Word');
    out.x = TT.x().map(x => `${x.name}|${x.cost}`).join(';'); out.own = spellDC();
    TT.turn(); const m0 = TT.mark(); Battle.extra('fx:Scroll 13'); await settled(); out.fb = [TT.log(m0), TT.inv(), Battle.turn().action, !!Battle.armed, S.spells.length];
    return out;
  });
  ok(r.none === 0 && r.x === 'Read scroll: Guiding Bolt|action;Read scroll: Sacred Flame|action;Read scroll: Fireball|action;Read scroll: Healing Word|bonus', 'each scroll that names a spell gets a button with the spell\'s casting time', r.x);
  ok(/Fireball is not on the Cleric spell list: the scroll is unintelligible/.test(r.fb[0]) && r.fb[1] === '11x2,12x1,13x1,14x1,15x1' && r.fb[2] === false && !r.fb[3] && r.fb[4] === 1, 'a spell that is not on the class list can\'t be read: nothing is spent', r.fb);

  // ---------- 3: reading in a fight ----------
  r = await ev(async () => {
    const out = {}; const e = S.enemies[0]; out.gb = await TT.readAt(11, [e.id], 0.6); out.sf = await TT.readAt(12, [e.id], 0.05);
    out.back = [spellDC(), Spells.scroll === null]; out.spells = S.spells.map(s => s.name).join();
    // the scroll is no slot spell: a slot spell can still follow on the same turn
    TT.turn(); Battle.extra('fx:Scroll 15'); await settled(); const a = Battle.armed; if (a) castSpell(a.id, { targets: [TT.bram] }); Battle.disarm(); out.hw = [Battle.turn().bonus, !!Battle.turn().slotSpell, TT.used(), TT.inv()];
    return out;
  });
  ok(r.gb.armed === 'Guiding Bolt' && /casts Guiding Bolt\*?\*? \(from a scroll, level 1\)/.test(r.gb.l) && /d20\(13\) \+5 = \*?\*?18/.test(r.gb.l) && /Read from a scroll \(save DC 13, spell attack \+5, no spell slot\)\. The scroll crumbles/.test(r.gb.l), 'the spell is cast with the scroll\'s attack bonus (+5), not the reader\'s', r.gb.l.slice(0, 260));
  ok(r.gb.inv === '11x1,12x1,13x1,14x1,15x1' && r.gb.used === '0/2,0/2,0/2,0/0,0/0' && r.gb.act === true && !r.gb.slotSpell && r.gb.temp === 0, 'it costs the action and one scroll, no spell slot, and is not the turn\'s slot spell', [r.gb.inv, r.gb.used, r.gb.act, r.gb.slotSpell]);
  ok(/vs DC 13/.test(r.sf.l) && r.back[0] === 11 && /from a scroll, cantrip/.test(r.sf.l) && r.sf.inv === '11x1,13x1,14x1,15x1', 'a save spell uses the scroll\'s DC (13) where the reader\'s own is 11', [r.back, r.sf.l.slice(0, 200)]);
  ok(r.back[0] === 11 && r.back[1] && r.spells === 'Bless', 'afterwards the reader\'s own DC is back and the scroll\'s spell is not left on the sheet', [r.back, r.spells]);
  ok(r.hw[0] === true && !r.hw[1] && r.hw[2] === '0/2,0/2,0/2,0/0,0/0' && r.hw[3] === '11x1,13x1,14x1', 'a Bonus Action spell from a scroll spends the Bonus Action', r.hw);

  // ---------- 4: above the reader's level ----------
  r = await ev(async () => {
    const out = {}; TT.priest(3); const e = TT.ogre(); TT.give(21, 'Scroll of Flame Strike', 3);
    out.text = TT.x()[0].text; out.fail = await TT.readAt(21, [e.id], 0.3); out.failAct = out.fail.act;       // d20 7 + 3 = 10 against DC 15
    out.pass = await TT.readAt(21, [e.id], 0.99);
    return out;
  });
  ok(/Above what you can cast: check against DC 15 first/.test(r.text) && /Wisdom check against DC 15/.test(r.fail.l) && /the spell disappears from the scroll/.test(r.fail.l) && r.fail.inv === '21x2' && r.fail.act === true && r.fail.armed === '' && !/casts Flame Strike/.test(r.fail.l), 'a level 5 spell for a reader with level 3 slots: a failed check loses the scroll and the action', [r.fail.l.slice(0, 220), r.fail.inv]);
  ok(/can cast it/.test(r.pass.l) && /casts Flame Strike\*?\*? \(from a scroll, level 5\)/.test(r.pass.l) && /vs DC 17/.test(r.pass.l) && r.pass.inv === '21x1' && r.pass.used === '0/2,0/2,0/2,0/0,0/0', 'on a success the spell is cast at its own level with DC 17', [r.pass.l.slice(0, 300), r.pass.used]);

  // ---------- 5: materials, cleanup, out of a fight ----------
  asked.length = 0;
  r = await ev(async () => {
    const out = {}; TT.priest(3); const e = TT.ogre(); TT.give(31, 'Scroll of Protection from Evil and Good'); TT.give(32, 'Scroll of Guiding Bolt'); TT.give(33, 'Scroll of Cure Wounds');
    out.pe = await TT.readAt(31, [TT.cora]);
    // armed and then left: the scroll is kept and the turn's end tidies the sheet
    TT.turn(); Battle.extra('fx:Scroll 32'); await settled(); out.armed = [!!Battle.armed, S.spells.length]; Battle.disarm(); nextTurn(); clearTimeout(autoTimer); out.tidy = [(P.activeId === TT.cora ? S.spells : memberById(TT.cora).data.spells).length]; switchMember(TT.cora, true); out.tidy.push(S.spells.length, TT.inv());
    endCombat(); const d = memberById(TT.bram).data; d.hp = '20'; const m0 = TT.mark(); Battle.extra('fx:Scroll 33'); await settled();
    if ($('modalOverlay').style.display === 'flex') { const cb = document.querySelector(`#modalContent .ally-pick[value="${TT.bram}"]`) || document.querySelector('#modalContent .ally-pick'); if (cb) cb.checked = true; const go = $('allyPickGo'); if (go) go.click(); }
    await settled(); out.cure = [TT.log(m0), +memberById(TT.bram).data.hp > 20, TT.inv(), TT.used(), S.spells.length];
    return out;
  });
  ok(/casts Protection from Evil and Good/.test(r.pe.l) && !/consumes its material/.test(r.pe.l) && asked.length === 0 && r.pe.inv === '32x1,33x1', 'a scroll needs no Material components: no Holy Water, no question', [r.pe.l.slice(0, 120), asked.length]);
  ok(r.armed[0] && r.armed[1] === 2 && r.tidy[1] === 1 && r.tidy[2] === '32x1,33x1', 'picking a scroll and then doing something else keeps the scroll', [r.armed, r.tidy]);
  ok(/casts Cure Wounds\*?\*? \(from a scroll, level 1\)/.test(r.cure[0]) && r.cure[1] && r.cure[2] === '32x1' && r.cure[3] === '0/2,0/2,0/2,0/0,0/0' && r.cure[4] === 1, 'out of a fight a healing scroll works the same: a companion is healed, no slot is used', r.cure);

  // ---------- 6: a spell that attacks again ----------
  r = await ev(async () => {
    const out = {}; TT.priest(3); const e = TT.ogre(); e.dist = 5; TT.give(41, 'Scroll of Spiritual Weapon');
    out.cast = await TT.readAt(41, [e.id], 0.6); const s = S.spells.find(x => x.fromScroll); out.kept = !!s && S.spells.length === 2 && !!S.concentration;
    if (s) { TT.turn(); TT.rig(0.6); let m0 = TT.mark(); castSpell(s.id, { repeat: true, targets: [e.id] }); TT.rig(null); out.again = TT.log(m0); out.used = TT.used();
      TT.turn(); m0 = TT.mark(); out.plain = castSpell(s.id, { targets: [e.id] }); out.plainLog = TT.log(m0); out.left = S.spells.length; }
    return out;
  });
  ok(r.kept && /\+5 = /.test(r.cast.l) && /attacks again/.test(r.again || '') && /\+5 = /.test(r.again || '') && r.used === '0/2,0/2,0/2,0/0,0/0', 'Spiritual Weapon from a scroll keeps attacking with the scroll\'s bonus', [r.kept, (r.again || '').slice(0, 160)]);
  ok(r.plain === false && /used up/.test(r.plainLog || '') && r.used === '0/2,0/2,0/2,0/0,0/0', 'it can\'t be cast a second time from the used scroll', [r.plain, r.plainLog, r.left]);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
