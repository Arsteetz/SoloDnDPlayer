// A button spends the kind of action its rule says (audit batch 4). Each rule was read in its book:
//   1. Death Caller Bard: Dirge Dancer spends an action and rolls its save; Dirge Dancer Repeat (later turns) spends a
//      Bonus Action, rolls the same save, and still works when the action is already spent
//   2. Dungeonborn: Displacing Illusion, Gorgon's Gaze, Land Shark's Senses and Social Spores cost a Bonus Action in each
//      of the three Variable Trait slots
//   3. Chimerical Mien and Dungeon Crawler (its Detect Treasure cast) are actions, Boon of Looming Shadows (Dodge) a
//      Bonus Action, Hundred Hands Fury free (it is part of the Attack action)
// Skipped (and passes) for a pack that is not installed.
// Run: node tests/button-costs.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const has = id => ev(id => SRDEngine.content.packs().some(x => x.id === id), id);

  await ev(() => {
    window.TT = {};
    const open = () => $('modalOverlay').style.display === 'flex';
    TT.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.make = async (cls, sub, lvl, extra) => {
      if (S.combat.active) endCombat(); S.enemies = [];
      applyCharData(Object.assign({ version: 3, name: 'Tess', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 16, dex: 14, con: 14, int: 12, wis: 16, cha: 16 }, saves: {}, spellAbility: 'cha', weapons: [{ id: 11, name: 'Mace', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }], trackers: [] }, extra || {}));
      const t = setInterval(() => {   // answers every window with its first option
        if (!open()) return;
        if ($('asiOk')) { $('asiOk').click(); return; }
        const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
        const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
        const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
      }, 5);
      await Promise.race([syncFeatures(), TT.wait(8000)]); clearInterval(t); if (open()) closeModal();
      TT.me = P.activeId;
    };
    TT.fight = () => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[0]; e.hp = e.maxHp = 500;
      startCombat(); clearTimeout(autoTimer); e.dist = 5; S.targetId = e.id;
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(TT.me); k++) { nextTurn(); clearTimeout(autoTimer); }
      Object.assign(Battle.turn(), { action: false, bonus: false, reaction: false, extraActions: 0 }); const s = FX.host().st; if (s.turn) s.turn.bonusUsed = false;
    };
    TT.snap = () => { const t = Battle.turn(); return { action: !!t.action, bonus: !!t.bonus }; };
    TT.logLen = () => $('log').children.length;
    TT.logSince = k => [...$('log').children].slice(k).map(x => x.textContent).join(' ');
    TT.x = name => (FX.extraActions() || []).find(a => a.name === name);
    // the cost of a rule's button, whether it is a card (tracker) or a button with no card
    TT.cost = name => { const t = S.trackers.find(t => t.name === name || t.name === 'Feat: ' + name); if (t && FX.handles(t)) return FX.costOf(t); const x = TT.x(name); return x ? x.cost : t ? 'free' : 'no button'; };   // a card that only counts uses costs nothing
  });

  // ---------- 1. Dirge Dancer and its repeat ----------
  if (!await has('3p-dmsw-issue30')) console.log('SKIP: the private DM\'s Secret Weapon #30 pack is not installed');
  else {
    const r = await ev(async () => {
      await TT.make('Bard', 'Death Caller', 5); const out = { a: TT.x('Dirge Dancer'), b: TT.x('Dirge Dancer Repeat') }; if (!out.a || !out.b) return out;
      out.costs = [out.a.cost, out.b.cost];
      TT.fight(); let k = TT.logLen(); Battle.extra(out.a.id); await TT.wait(30); out.s1 = TT.snap(); out.l1 = TT.logSince(k);
      k = TT.logLen(); Battle.extra(out.a.id); await TT.wait(30); out.again = TT.logSince(k);            // the action is spent
      k = TT.logLen(); Battle.extra(out.b.id); await TT.wait(30); out.s2 = TT.snap(); out.l2 = TT.logSince(k);   // the repeat still works
      k = TT.logLen(); Battle.extra(out.b.id); await TT.wait(30); out.again2 = TT.logSince(k);
      endCombat(); return out;
    });
    ok(r.a && r.b && r.costs.join() === 'action,bonus', 'Dirge Dancer is an action button and Dirge Dancer Repeat a Bonus Action button', r.costs);
    ok(r.s1 && r.s1.action && !r.s1.bonus && /Dirge Dancer.*WIS save DC \d+/.test(r.l1), 'Dirge Dancer spends the action and rolls the WIS save', { s: r.s1, log: (r.l1 || '').slice(0, 160) });
    ok(/Action already used/.test(r.again || ''), 'a second Dirge Dancer in the same turn is refused', (r.again || '').slice(0, 120));
    ok(r.s2 && r.s2.bonus && /Dirge Dancer Repeat.*WIS save DC \d+/.test(r.l2), 'with the action spent, Dirge Dancer Repeat spends the Bonus Action and rolls the same save', { s: r.s2, log: (r.l2 || '').slice(0, 160) });
    ok(/Bonus Action already used/.test(r.again2 || ''), 'a second repeat in the same turn is refused', (r.again2 || '').slice(0, 120));
  }

  // ---------- 2. Dungeonborn Variable Traits ----------
  if (!await has('3p-svac-dungeonborn')) console.log('SKIP: the private Dungeonborn pack is not installed');
  else {
    const TRAITS = ['Displacing Illusion', "Gorgon's Gaze", "Land Shark's Senses", 'Social Spores'], SLOTS = ['1st', '2nd', '3rd'];
    const r = await ev(async (TRAITS, SLOTS) => {
      const bad = []; let spent = null;
      for (let i = 0; i < 3; i++) for (const tr of TRAITS) {
        const fill = ['Giantkin', 'Far Traveler'], choices = {}; SLOTS.forEach((s, j) => { choices[`Variable Trait (${s})`] = j === i ? tr : fill.shift(); });
        await TT.make('Fighter', '', 3, { race: 'Dungeonborn', choices });
        const card = S.trackers.find(t => t.name === `Variable Trait (${SLOTS[i]})`), cost = card && FX.handles(card) ? FX.costOf(card) : 'no button';
        if (cost !== 'bonus') bad.push(`${SLOTS[i]} ${tr}: ${cost}`);
        if (!spent && card) { TT.fight(); useFeature(card.id); await TT.wait(30); spent = Object.assign(TT.snap(), { used: card.used }); endCombat(); }
      }
      return { bad, spent };
    }, TRAITS, SLOTS);
    ok(!r.bad.length, 'the four Bonus Action traits cost a Bonus Action in each Variable Trait slot (12 buttons)', r.bad);
    ok(r.spent && r.spent.bonus && !r.spent.action && r.spent.used === 1, 'pressing one in a fight spends the Bonus Action and a use, not the action', r.spent);
  }

  // ---------- 3. the rules whose data already matched their book ----------
  for (const [id, pack, cls, sub, lvl, extra, name, want] of [
    ['3p-svac-grimalkin', 'Grimalkin', 'Sorcerer', 'Changeling', 14, {}, 'Chimerical Mien', 'action'],
    ['3p-svac-dungeonborn', 'Dungeonborn', 'Fighter', '', 4, { feats: [{ name: 'Dungeon Crawler', source: 'asi', level: 4 }] }, 'Dungeon Crawler', 'action'],
    ['abh', "Astarion's Book of Hungers", 'Fighter', '', 19, { feats: [{ name: 'Boon of Looming Shadows', source: 'asi', level: 19 }] }, 'Boon of Looming Shadows', 'bonus'],
    ['3p-svac-zephyr', 'Zephyr', 'Zephyr', 'Martial Artist', 15, {}, 'Hundred Hands Fury', 'free']]) {
    if (!await has(id)) { console.log(`SKIP: the private ${pack} pack is not installed`); continue; }
    const r = await ev(async (cls, sub, lvl, extra, name) => { await TT.make(cls, sub, lvl, extra); return { cost: TT.cost(name), cards: S.trackers.map(t => t.name).filter(n => n.includes(name)) }; }, cls, sub, lvl, extra, name);
    ok(r.cost === want, `${name}: ${want === 'free' ? 'costs no action of its own' : want === 'bonus' ? 'a Bonus Action' : 'an action'}`, r);
  }

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
