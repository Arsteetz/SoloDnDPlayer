// The Influence action: DC and attitude (js/influence.js). Run: node tests/influence.test.js
//   1. the DC   2. the box in a fight   3. attitude gives Advantage or Disadvantage   4. success and failure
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

  // ---------- 1: the DC ----------
  let r = await ev(() => { const es = TT.fight(['Mage', 'Wolf'], 30, TT.bram); TT.mage = es[0].id; TT.wolf = es[1].id; return { mage: Influence.dc(es[0]), wolf: Influence.dc(es[1]), none: Influence.dc(null), int: [Influence.intOf(es[0]), Influence.intOf(es[1])] }; });
  ok(r.mage === 17 && r.wolf === 15 && r.none === 15 && r.int.join() === '17,3', 'the DC is 15, or the creature\'s Intelligence score when that is higher', r);

  // ---------- 2: the box in a fight ----------
  r = await ev(async () => {
    const out = {}; S.targetId = TT.mage; TT.fresh(); const m0 = TT.mark(); const adv = FX.advExtra, dis = FX.disFor, q = window.quickRoll;
    Battle.standard('influence'); await settled();
    out.open = $('modalOverlay').style.display === 'flex'; out.text = $('modalContent').innerText; out.att = $('infAtt').value; out.action = Battle.turn().action; out.l = TT.log(m0);
    out.btn = [...document.querySelectorAll('#modalContent button[data-k]')].map(b => b.dataset.k + (b.disabled ? ':off' : '')).join();
    closeModal(); out.same = FX.advExtra === adv && FX.disFor === dis && window.quickRoll === q;
    S.targetId = TT.wolf; TT.fresh(); Battle.standard('influence'); await settled(); out.wolfBtn = [...document.querySelectorAll('#modalContent button[data-k]')].filter(b => b.disabled).length; out.wolfText = $('modalContent').innerText; closeModal();
    // no action left: nothing opens
    const m1 = TT.mark(); Battle.standard('influence'); await settled(); out.again = $('modalOverlay').style.display === 'flex'; closeModal(); out.l1 = TT.log(m1);
    return out;
  });
  ok(r.open && r.action === true && /urges Mage/.test(r.text) && /DC 17 \(its Intelligence score, 17\)/.test(r.text) && r.att === 'hostile', 'Influence spends the action and opens the box with the selected foe\'s DC, Hostile by default', [r.open, r.action, r.att, r.text.slice(0, 80)]);
  ok(/takes the Influence action/.test(r.l) && !/Check/.test(r.l) && r.same, 'nothing is rolled until you pick the check', r.l);
  ok(r.btn === 'persuasion,deception,intimidation,performance,animal:off' && r.wolfBtn === 0 && /DC 15 /.test(r.wolfText), 'Animal Handling is only offered for a Beast or Monstrosity', [r.btn, r.wolfBtn]);
  ok(!r.again, 'with the action already spent the box does not open', r.l1);

  // ---------- 3: attitude ----------
  r = await ev(async () => {
    const out = {}; const adv = FX.advExtra, dis = FX.disFor;
    const go = (k, att, id, v) => { TT.rig(v); const m0 = TT.mark(); const res = Influence.roll(k, att, id); TT.rig(null); return { res, l: TT.log(m0) }; };
    out.hostile = go('persuasion', 'hostile', TT.mage, 0.5); out.friendly = go('deception', 'friendly', TT.mage, 0.5); out.ind = go('intimidation', 'indifferent', TT.mage, 0.5);
    out.same = FX.advExtra === adv && FX.disFor === dis;
    const m0 = TT.mark(); quickRoll('cha', false, 'persuasion'); out.plain = TT.log(m0);
    // through the box
    S.targetId = TT.wolf; TT.fresh(); Battle.standard('influence'); await settled(); $('infAtt').value = 'friendly'; TT.rig(0.99); const m1 = TT.mark(); document.querySelector('#modalContent button[data-k=animal]').click(); TT.rig(null); out.box = TT.log(m1); out.closed = $('modalOverlay').style.display !== 'flex';
    return out;
  });
  ok(/Disadvantage: a Hostile creature/.test(r.hostile.l) && /urges Mage \(Hostile\): Persuasion against DC 17/.test(r.hostile.l), 'a Hostile creature: the check has Disadvantage', r.hostile.l.slice(0, 220));
  ok(/Advantage: a Friendly creature/.test(r.friendly.l) && /Deception Check/.test(r.friendly.l), 'a Friendly creature: the check has Advantage', r.friendly.l.slice(0, 220));
  ok(!/Advantage|Disadvantage/.test(r.ind.l) && /Intimidation Check/.test(r.ind.l), 'an Indifferent creature: a plain roll', r.ind.l.slice(0, 200));
  ok(r.same && !/Hostile|Friendly/.test(r.plain) && /Persuasion Check/.test(r.plain), 'the attitude does not stick to later Persuasion checks', r.plain);
  ok(r.closed && /urges Wolf \(Friendly\): Animal Handling against DC 15/.test(r.box) && /Advantage: a Friendly creature/.test(r.box) && /does as urged/.test(r.box), 'picking in the box rolls that check with the chosen attitude', r.box.slice(0, 260));

  // ---------- 4: success and failure ----------
  ok(r.ind.res.total === 11 && r.ind.res.dc === 17 && r.ind.res.ok === false && /11 against DC 17: Mage is not moved. Wait 24 hours/.test(r.ind.l), 'below the DC: not moved, and 24 hours before trying the same way again', [r.ind.res, r.ind.l.slice(-90)]);
  r = await ev(() => { TT.rig(0.99); const m0 = TT.mark(); const res = Influence.roll('persuasion', 'indifferent', TT.mage); const none = Influence.roll('persuasion', 'indifferent', null); TT.rig(null); return { res, none, l: TT.log(m0) }; });
  ok(r.res.ok === true && r.res.total === 20 && /20 against DC 17: Mage does as urged/.test(r.l) && r.none.dc === 15 && /urges the creature/.test(r.l), 'at or above the DC: it does as urged; with no foe selected the DC is 15', [r.res, r.none]);

  // ---------- the adventure's attitude ----------
  r = await ev(() => {
    const es = TT.fight(['Bandit Captain', 'Wolf'], 30, TT.bram); const npcs0 = Battle.campaignNpcs;
    Battle.campaignNpcs = () => [{ id: 'cap', name: 'Bandit Captain', attitude: 'friendly' }];
    const out = { att: Influence.adventureAttitude(es[0]), wolf: Influence.adventureAttitude(es[1]) };
    S.targetId = es[0].id; Influence.open(); out.sel = $('infAtt').value; out.note = /Friendly in the adventure/.test($('modalContent').textContent); closeModal();
    S.targetId = es[1].id; Influence.open(); out.sel2 = $('infAtt').value; closeModal();
    Battle.campaignNpcs = npcs0; out.real = Array.isArray(Battle.campaignNpcs()); return out;
  });
  ok(r.att === 'friendly' && r.wolf === null && r.sel === 'friendly' && r.note, "a foe that is one of the scene's people takes its attitude from the adventure", r);
  ok(r.sel2 === 'hostile' && r.real, 'another foe is still Hostile by default; with no adventure the list is empty', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
