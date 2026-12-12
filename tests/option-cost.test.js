// A feature button that opens an option window (Channel Divinity, Celestial Revelation...) pays its action or Bonus
// Action when the option is picked, once, and not at all when the window is cancelled (audit batch 1).
//   1. Cleric, Channel Divinity: the pick spends the action and one use; a second press is refused
//   2. Cancel: no action, no use
//   3. With an Action Surge action in hand the pick spends exactly one action
//   4. Outside a fight nothing is spent but the use
//   5. A button with no tracker (Battle.extra) that opens a window: the pick pays once, Cancel is free
//   6. Aasimar, Celestial Revelation (a switch with options): the pick spends the Bonus Action (private pack; skipped without it)
// Run: node tests/option-cost.test.js <path to SoloPlay>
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

  await ev(() => {
    window.TT = {};
    const open = () => $('modalOverlay').style.display === 'flex';
    TT.wait = ms => new Promise(r => setTimeout(r, ms));
    // waits for a window, then clicks the option with that name ('' = the first one, null = Cancel)
    TT.pick = async name => {
      for (let k = 0; k < 40 && !open(); k++) await TT.wait(5);
      if (!open()) return 'no window';
      const cs = [...document.querySelectorAll('#modalContent .modal-choice-btn')];
      const c = name === null ? document.querySelector('#modalContent .modal-skip') : cs.find(x => x.querySelector('strong').textContent === name) || cs[0];
      const said = c.querySelector('strong') ? c.querySelector('strong').textContent : 'Cancel'; c.click(); await TT.wait(20); return said;
    };
    TT.make = async (cls, sub, lvl, extra) => {
      if (S.combat.active) endCombat(); S.enemies = [];
      applyCharData(Object.assign({ version: 3, name: 'Tess', level: String(lvl), appliedLevel: lvl, className: cls, subClass: sub || '', race: 'Human', hp: '20', maxHp: '60', ac: '16', speed: '30', hitDice: 'd8', autoHP: false,
        stats: { str: 16, dex: 14, con: 14, int: 12, wis: 16, cha: 16 }, saves: {}, spellAbility: 'wis', weapons: [{ id: 11, name: 'Mace', ability: 'str', dmgDice: '1d6', dmgType: 'Bludgeoning', isProf: true, range: 'melee' }], trackers: [] }, extra || {}));
      const t = setInterval(() => {   // answers every choice window with its first option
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
    TT.tr = name => S.trackers.find(t => t.name.replace(/\s*\(.*\)$/, '') === name);
    TT.snap = name => { const t = Battle.turn(), x = TT.tr(name); return { action: !!t.action, bonus: !!t.bonus, extra: t.extraActions || 0, used: x ? x.used : null, on: x ? !!x.isToggledOn : null }; };
    TT.last = () => { const l = $('log').lastElementChild; return l ? l.textContent : ''; };
  });

  // ---------- 1 to 4: Cleric, Channel Divinity ----------
  let r = await ev(async () => {
    await TT.make('Cleric', 'Life Domain', 5); const cd = TT.tr('Channel Divinity'); if (!cd) return null;
    const out = { cost: FX.costOf(cd) };
    TT.fight(); out.a0 = TT.snap('Channel Divinity'); useFeature(cd.id); out.a0b = TT.snap('Channel Divinity'); out.picked = await TT.pick(''); out.a1 = TT.snap('Channel Divinity');
    useFeature(cd.id); await TT.wait(20); out.again = TT.last(); out.againOpen = $('modalOverlay').style.display === 'flex'; out.a2 = TT.snap('Channel Divinity');
    TT.fight(); cd.used = 0; useFeature(cd.id); await TT.pick(null); out.c = TT.snap('Channel Divinity');
    TT.fight(); cd.used = 0; Object.assign(Battle.turn(), { action: true, extraActions: 1 }); useFeature(cd.id); await TT.pick(''); out.s = TT.snap('Channel Divinity');
    endCombat(); cd.used = 0; useFeature(cd.id); await TT.pick(''); out.o = { used: cd.used, fight: !!S.combat.active };
    return out;
  });
  ok(r && r.cost === 'action', 'Channel Divinity is an action button with an option window', r && { cost: r.cost, picked: r.picked });
  ok(r.a0b.action === false && r.a0b.used === 0, 'nothing is spent while the window is open', r.a0b);
  ok(r.a1.action === true && r.a1.used === 1 && r.a1.extra === 0, 'the pick spends the action and one use', r.a1);
  ok(/Action already used/.test(r.again) && !r.againOpen && r.a2.used === 1, 'a second press in the same turn is refused', r.again);
  ok(r.c.action === false && r.c.used === 0, 'Cancel spends no action and no use', r.c);
  ok(r.s.action === true && r.s.extra === 0 && r.s.used === 1, 'with an Action Surge action in hand, exactly one action is spent', r.s);
  ok(r.o.used === 1, 'outside a fight the pick still spends the use', r.o);

  // ---------- 5. a button with no tracker that opens a window ----------
  r = await ev(async () => {
    for (const [cls, sub, lvl] of [['Rogue', 'Thief', 5], ['Fighter', 'Champion', 5], ['Monk', 'Warrior of the Open Hand', 5], ['Paladin', 'Oath of Devotion', 5], ['Druid', 'Circle of the Land', 5], ['Sorcerer', 'Draconic Sorcery', 5], ['Warlock', 'Fiend Patron', 5]]) {
      await TT.make(cls, sub, lvl); TT.fight();
      const x = (FX.extraActions() || []).find(a => a.spends && /^fx:/.test(a.id) && !a.own && a.cost !== 'free'); if (!x) continue;
      const out = { who: cls, name: x.name, cost: x.cost };
      Battle.extra(x.id); out.picked = await TT.pick(null); out.cancel = TT.snap('');
      Battle.extra(x.id); out.picked = await TT.pick(''); out.pick = TT.snap(''); out.log = TT.last();
      return out;
    }
    return null;
  });
  if (!r) console.log('SKIP: no trackerless button with an option window and a cost among the SRD classes');
  else {
    ok(!r.cancel.action && !r.cancel.bonus, `${r.who}, ${r.name}: Cancel is free`, r.cancel);
    ok(r.pick[r.cost] === true && r.pick.extra === 0 && !r.pick[r.cost === 'action' ? 'bonus' : 'action'], `${r.who}, ${r.name}: the pick spends the ${r.cost} once`, r);
  }

  // ---------- 6. Aasimar, Celestial Revelation ----------
  const has = await ev(() => !!(SRDEngine.content && SRDEngine.content.packs().some(x => x.id === 'phb-2024')));
  if (!has) console.log("SKIP: the private Player's Handbook pack is not installed");
  else {
    r = await ev(async () => {
      await TT.make('Fighter', 'Champion', 5, { race: 'Aasimar' }); const cr = TT.tr('Celestial Revelation'); if (!cr) return null;
      TT.fight(); useFeature(cr.id); const picked = await TT.pick('Heavenly Wings'); const s1 = TT.snap('Celestial Revelation');
      Battle.turn().bonus = false; FX.host().st.turn.bonusUsed = false; useFeature(cr.id); await TT.wait(20); const s2 = TT.snap('Celestial Revelation');   // switching it off is free
      return { cost: FX.costOf(cr), picked, s1, s2, open: $('modalOverlay').style.display === 'flex' };
    });
    ok(r && r.cost === 'bonus' && r.s1.bonus === true && r.s1.action === false && r.s1.used === 1, 'Celestial Revelation: the pick spends the Bonus Action and the use', r);
    ok(r && !r.open && r.s2.bonus === false, 'ending it opens no window and costs nothing', r && r.s2);
  }

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
