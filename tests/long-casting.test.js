// Audit batch 5: a spell with a casting time of a minute or more can't be cast in a fight (js/spellcast.js Spells.tooLong, the
// buttons in js/battle.js). Out of a fight, and as a Ritual, it is cast as before. Run: node tests/long-casting.test.js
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
  const ROWS = ['Animate Dead', 'Antipathy/Sympathy', 'Create Undead', 'Dream', 'Find Familiar', 'Geas', 'Glyph of Warding', 'Heroes’ Feast', 'Imprisonment', 'Magic Circle', 'Magic Jar',
    'Planar Binding', 'Prayer of Healing', 'Regenerate', 'Scrying', 'Symbol', 'Tsunami'];      // the 17 audit rows

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Tess', level: '20', appliedLevel: 20, className: 'Wizard', subClass: '', race: 'Human', hp: '40', maxHp: '90', ac: '14', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 20, wis: 10, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    // every spell the app knows that takes longer than an action, a Bonus Action or a Reaction (packs included), and two quick ones
    TT.long = Object.values(SRDEngine.SPELLS).filter(d => !['action', 'bonus', 'reaction'].includes(d.castTime)).map(d => d.name);
    S.spells = []; TT.id = {};
    [...TT.long, 'Fire Bolt', 'Fireball', 'Misty Step'].forEach(nm => { const d = SRDEngine.findSpell(nm); if (!d || TT.id[d.name]) return; const id = 900 + S.spells.length; S.spells.push({ id, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name), prepared: true }); TT.id[d.name] = id; });
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.slots = () => { for (let i = 1; i <= 9; i++) if (S.spellSlots[i]) S.spellSlots[i].used = 0; };
    TT.used = () => Object.values(S.spellSlots).reduce((a, x) => a + (x.used || 0), 0);
    TT.gold = n => { $('cur-gp').value = n; };
    TT.fresh = () => Object.assign(Battle.turn(), { action: false, bonus: false, attacks: 0, slotSpell: false, move: 0 });
    TT.fight = () => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 500; e.dist = 5;
      P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer);
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); }
      S.targetId = e.id; TT.fresh(); return e;
    };
    // answers a choice window (a familiar's form, a material paid from the purse) with its last button
    TT.clicker = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
  });

  // ---------- in a fight: refused, nothing spent ----------
  let r = await ev(async () => {
    const out = { rows: {}, bad: [] }; TT.slots(); TT.gold(50000); const e = TT.fight(), party0 = P.members.length, coin0 = Components.purse(); out.coin0 = coin0;
    out.count = TT.long.length;
    for (const nm of TT.long) {
      TT.fresh(); const m0 = TT.mark(), u0 = TT.used(), hp0 = e.hp;
      const res = castSpell(TT.id[nm]); await wait(0); if ($('modalOverlay').style.display === 'flex') closeModal();
      const log = TT.log(m0), t = Battle.turn();
      const good = res === false && /too long in a fight/.test(log) && !/casts/.test(log) && TT.used() === u0 && !t.action && !t.bonus && e.hp === hp0 && !S.concentration && P.members.length === party0 && Components.purse() === coin0;
      out.rows[nm] = good; if (!good) out.bad.push([nm, res, log.slice(0, 160), TT.used() - u0, t.action]);
    }
    out.sample = (() => { const m0 = TT.mark(); castSpell(TT.id['Scrying']); return TT.log(m0); })();
    return out;
  });
  ROWS.forEach(nm => ok(r.rows[nm] === true, `in a fight ${nm} is refused: no slot, action, material or effect`));
  ok(r.count >= 50 && r.coin0 === 50000 && !r.bad.length, `all ${r.count} spells with a casting time of a minute or more are refused in a fight`, r.bad.slice(0, 5));
  ok(/can't cast Scrying now: it takes 10 minutes to cast, too long in a fight/.test(r.sample), 'the log says how long it takes', r.sample);

  // ---------- in a fight: the buttons say so, quick spells still work ----------
  r = await ev(async () => {
    const out = {}; TT.slots(); TT.fresh(); Battle.render(); await settled();
    const btn = nm => document.querySelector(`#btBottom .bt-act[data-uid="s:${nm}"]`);
    out.why = [btn('Animate Dead') && btn('Animate Dead').dataset.why, btn('Fireball') && btn('Fireball').dataset.why || ''];
    let m0 = TT.mark(); Battle.castUI(TT.id['Geas']); await wait(0); out.uiOpen = $('modalOverlay').style.display === 'flex'; if (out.uiOpen) closeModal(); out.ui = TT.log(m0);
    // Ritual: still refused in a fight, as before
    m0 = TT.mark(); out.ritualRes = castSpell(TT.id['Find Familiar'], { ritual: true }); out.ritual = TT.log(m0);
    // a spell of an action and one of a Bonus Action
    const u0 = TT.used(); m0 = TT.mark(); castSpell(TT.id['Fire Bolt']); out.bolt = [TT.log(m0), Battle.turn().action, TT.used() - u0];
    TT.fresh(); m0 = TT.mark(); castSpell(TT.id['Fireball']); out.ball = [TT.log(m0), Battle.turn().action, TT.used() - u0];
    TT.fresh(); m0 = TT.mark(); castSpell(TT.id['Misty Step']); await wait(0); if ($('modalOverlay').style.display === 'flex') closeModal(); out.step = [TT.log(m0), Battle.turn().bonus];
    // Pact of the Chain (2024): Find Familiar as a Magic action
    S.choices = S.choices || {}; const inv0 = S.choices['Eldritch Invocations']; S.choices['Eldritch Invocations'] = ['Pact of the Chain'];
    out.chain = [Spells.tooLong(S.spells.find(s => s.name === 'Find Familiar')), Spells.tooLong(S.spells.find(s => s.name === 'Scrying'))];
    if (inv0 === undefined) delete S.choices['Eldritch Invocations']; else S.choices['Eldritch Invocations'] = inv0;
    return out;
  });
  ok(/^It takes 1 minute to cast, too long in a fight$/.test(r.why[0] || '') && !/too long/.test(r.why[1]), 'the fight button of Animate Dead is greyed out with the reason; Fireball\'s is not', r.why);
  ok(!r.uiOpen && /Can't cast Geas: It takes 1 minute to cast/.test(r.ui), 'clicking it opens no target window', [r.uiOpen, r.ui]);
  ok(r.ritualRes === false && /Ritual/.test(r.ritual), 'a Ritual is still refused in a fight', r.ritual);
  ok(/casts Fire Bolt/.test(r.bolt[0]) && r.bolt[1] === true && r.bolt[2] === 0, 'a cantrip of an action is cast as before', r.bolt);
  ok(/casts Fireball/.test(r.ball[0]) && r.ball[1] === true && r.ball[2] === 1, 'Fireball is cast as before: action and slot', r.ball);
  ok(/casts Misty Step/.test(r.step[0]) && r.step[1] === true, 'a Bonus Action spell is cast as before', r.step);
  ok(r.chain[0] === '' && /too long/.test(r.chain[1]), 'Pact of the Chain: Find Familiar is a Magic action, other long spells are not', r.chain);

  // ---------- out of a fight: cast as before ----------
  r = await ev(async () => {
    const out = {}; endCombat(); S.enemies = []; TT.slots(); TT.gold(50000); if (S.concentration) Spells.endConcentration('test');
    out.tooLong = TT.long.filter(nm => Spells.tooLong(S.spells.find(s => s.name === nm))).length;
    $('charHP').value = 40; let u0 = TT.used(), m0 = TT.mark(); out.prayerRes = castSpell(TT.id['Prayer of Healing']); out.prayer = [TT.log(m0), TT.used() - u0, parseInt($('charHP').value)];
    u0 = TT.used(); m0 = TT.mark(); castSpell(TT.id['Scrying']); out.scry = [TT.log(m0), TT.used() - u0, !!S.concentration]; if (S.concentration) Spells.endConcentration('test');
    // Find Familiar as a Ritual: no slot
    const c = TT.clicker(), party0 = P.members.length; u0 = TT.used(); m0 = TT.mark(); castSpell(TT.id['Find Familiar'], { ritual: true }); await wait(300); clearInterval(c); if ($('modalOverlay').style.display === 'flex') closeModal();
    out.fam = [TT.log(m0), TT.used() - u0, P.members.length - party0];
    Battle.render(); if (typeof renderPlay === 'function') renderPlay(); await settled();
    out.blocked = [...document.querySelectorAll('.bt-act[data-why]')].filter(x => x.offsetParent && /too long/.test(x.dataset.why)).length; out.shown = [...document.querySelectorAll('.bt-act')].filter(x => x.offsetParent).length;
    return out;
  });
  ok(r.tooLong === 0 && r.blocked === 0 && r.shown > 0, 'out of a fight no spell is held back for its casting time', [r.tooLong, r.blocked, r.shown]);
  ok(r.prayerRes !== false && /casts Prayer of Healing/.test(r.prayer[0]) && r.prayer[1] === 1 && r.prayer[2] > 40, 'Prayer of Healing out of a fight: slot spent, Hit Points back', r.prayer);
  ok(/casts Scrying/.test(r.scry[0]) && r.scry[1] === 1 && r.scry[2] === true, 'Scrying out of a fight: slot and Concentration', r.scry);
  ok(/as a Ritual/.test(r.fam[0]) && r.fam[1] === 0, 'Find Familiar as a Ritual out of a fight: no slot', r.fam);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
