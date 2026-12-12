// The odds shown before a save spell is cast, the save a foe picks against a Grapple or Shove, and the Dodging chip
// (js/spellcast.js saveEdge, failChance; js/grapple.js save; js/features-ui.js chipsHTML).
// Run: node tests/save-odds-grapple.test.js [folder of another copy of the app]
const settled = require('./settled');
const puppeteer = require('puppeteer-core');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  const near = (a, b) => Math.abs(a - b) < 1e-9;
  let r = await ev(async () => {
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Human', hp: '900', maxHp: '900', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    const t = setInterval(() => { if ($('modalOverlay').style.display === 'flex') { const b = document.querySelector('#modalContent button:not([disabled])'); if (b) b.click(); } }, 5);
    await syncFeatures(); clearInterval(t); saveNow();
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 300; e.dist = 5;
    startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); }
    const out = {}, f = (a, spell) => Spells.failChance(e, a, 15, spell);
    e.saveBonuses = { str: -1, dex: 4, con: 0, int: 0, wis: 0, cha: 0 };          // DC 15: DEX fails on 10 or less (0.5), STR on 15 or less (0.75)
    out.plain = [f('dex'), f('str')];
    e.conditions = { restrained: true }; out.restr = [f('dex'), f('str')];
    e.effects = [{ name: 'Haste', mods: { advSaves: ['dex'] } }]; out.cancel = f('dex');
    e.effects = []; e.conditions = {}; foeDodge(e); out.dodge = f('dex'); e.conditions = { restrained: true }; out.dodgeHeld = f('dex'); e.conditions = {}; foeDodgeEnd(e);
    e.effects = [{ name: 'Enlarge/Reduce', mods: { advSaves: ['str'] } }]; out.enl = f('str');
    e.effects = [{ name: 'Enlarge/Reduce', mods: { disSaves: ['str'] } }]; out.red = f('str'); e.effects = [];
    e.conditions = { stunned: true }; out.auto = f('dex'); e.conditions = {};
    // the roll agrees with the odds: 4000 Restrained DEX saves against DC 15
    e.conditions = { restrained: true }; let n = 0; for (let k = 0; k < 4000; k++) if (!Spells.enemySave(e, 'dex', 15, 'damage', false).ok) n++; out.rolled = n / 4000; e.conditions = {};
    // Grapple (Bram's DC 15): which save the foe takes
    const grab = async () => { delete e.conditions.grappled; Object.assign(Battle.turn(), { action: false, attacks: 0 }); const m0 = $('log').children.length;
      Grapple.attempt('grapple', e, { auto: true }); await settled(); clearTimeout(autoTimer); delete e.conditions.grappled;
      return ([...$('log').children].slice(m0).map(x => x.textContent).join('\n').split('\n').find(l => /save:/.test(l)) || '').slice(0, 220); };
    out.gPlain = await grab();
    e.conditions = { restrained: true }; out.gRestr = await grab();                 // DEX +4 with Disadvantage (fail 0.75) against STR -1 (0.75): a tie, the higher bonus
    e.saveBonuses.dex = 2; out.gRestrLow = await grab();                           // DEX +2 with Disadvantage (0.84): STR is better
    e.saveBonuses.dex = 8; out.gRestrHigh = await grab(); e.conditions = {};       // DEX +8 with Disadvantage (0.51): still DEX
    e.saveBonuses = { str: 2, dex: 3 }; e.effects = [{ name: 'Enlarge/Reduce', mods: { advSaves: ['str'] } }]; out.gEnl = await grab(); e.effects = [];
    // the chip
    const chip = () => { const m = FX.chipsHTML().match(/<span class="chip[^>]*>[^<]*Dodging[^<]*<\/span>/); return m ? m[0] : ''; };
    out.c0 = chip(); S.fx.dodging = true; out.c1 = chip(); S.conditions.restrained = true; out.c2 = chip(); delete S.conditions.restrained; out.c3 = chip(); S.fx.dodging = false;
    return out;
  });
  ok(near(r.plain[0].p, 0.5) && near(r.plain[1].p, 0.75) && !r.plain[0].why, 'a free foe: the odds of one d20 (as before)', r.plain);
  ok(near(r.restr[0].p, 0.75) && /Disadvantage: Restrained/.test(r.restr[0].why) && near(r.restr[1].p, 0.75) && !r.restr[1].why, 'a Restrained foe: the Dexterity odds count Disadvantage, the Strength odds do not', r.restr);
  ok(Math.abs(r.rolled - 0.75) < 0.035, 'and 4000 rolled saves agree with the odds shown', r.rolled);
  ok(near(r.cancel.p, 0.5) && !r.cancel.why, 'Advantage and Disadvantage cancel out', r.cancel);
  ok(near(r.dodge.p, 0.25) && /Advantage: Dodge/.test(r.dodge.why) && near(r.dodgeHeld.p, 0.75), 'a Dodging foe: Advantage on Dexterity; lost while it is Restrained', [r.dodge, r.dodgeHeld]);
  ok(near(r.enl.p, 0.5625) && /Advantage/.test(r.enl.why) && near(r.red.p, 0.9375) && /Disadvantage/.test(r.red.why), 'Enlarged: Advantage on Strength; Reduced: Disadvantage', [r.enl, r.red]);
  ok(r.auto.p === 1 && r.auto.why === 'fails automatically', 'a Stunned foe fails automatically (as before)', r.auto);
  ok(/DEX save: d20\(/.test(r.gPlain), 'Grapple on a free foe: its higher save (as before)', r.gPlain);
  ok(/DEX save: d20\[/.test(r.gRestr), 'Restrained, even odds: the higher bonus (as before)', r.gRestr);
  ok(/STR save: d20\(/.test(r.gRestrLow), 'Restrained, Dexterity with Disadvantage the worse one: it takes Strength', r.gRestrLow);
  ok(/DEX save: d20\[/.test(r.gRestrHigh) && /Disadvantage: Restrained/.test(r.gRestrHigh), 'Restrained, Dexterity still the better one: Dexterity with Disadvantage', r.gRestrHigh);
  ok(/STR save: d20\[/.test(r.gEnl) && /Advantage: Enlarge/.test(r.gEnl), 'Enlarged with a slightly lower Strength bonus: Strength with Advantage', r.gEnl);
  ok(r.c0 === '' && /chip-good/.test(r.c1) && />🛡️ Dodging</.test(r.c1) && /chip-good/.test(r.c3), 'the Dodging chip: none when not Dodging, green while it works (as before)', [r.c0, r.c1]);
  ok(!/chip-good/.test(r.c2) && /Dodging \(no effect\)/.test(r.c2) && /title=/.test(r.c2), 'grey "Dodging (no effect)" with a reason while the hero is Restrained', r.c2);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
