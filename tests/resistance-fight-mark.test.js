// The Resistance cantrip's once-a-turn −1d4 is keyed round:turn, which every fight repeats. A hero whose Resistance was used in
// Round 1 of the last fight, at the same initiative slot, must still get the 1d4 in the new fight: the active hero, and a party
// member who is not on the sheet when the new fight starts. js/combat.js startCombat, js/spellrules.js FX.incoming.
// Run: node tests/resistance-fight-mark.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };

  const r = await p.evaluate(async () => {
    const out = {};
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    P.autoMonsters = false; S.enemies = [];
    $('newEnemyName').value = 'Goblin'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = 500;
    const resist = () => ({ name: 'Resistance', mods: {}, source: P.activeId, conc: true, rounds: null, resistType: 'fire' });
    const hit = () => { const o = FX.incoming([{ type: 'fire', amount: 10 }], {}); return (o.notes || []).some(n => /^Resistance −/.test(n)); };
    const toSlot = (id, slot) => { const o = S.combat.order, i = o.findIndex(x => String(x.id) === String(id)); o.splice(slot, 0, o.splice(i, 1)[0]); S.combat.round = 1; S.combat.turn = slot; };
    const hero = P.activeId;
    S.effects = [resist()];
    // fight 1: the hero's 1d4 is used in Round 1, slot 0
    startCombat(); clearTimeout(autoTimer); toSlot(e.id, 0);
    out.first = hit(); out.again = hit();          // once a turn: the second hit that turn gets none
    endCombat();
    // fight 2, same slot
    startCombat(); clearTimeout(autoTimer); toSlot(e.id, 0);
    out.newFight = hit(); out.newAgain = hit();
    endCombat();
    // a party member who holds Resistance and is off the sheet when the next fight starts
    addAlly(); const ally = P.activeId;
    S.effects = [resist()];
    switchMember(hero, true);
    startCombat(); clearTimeout(autoTimer); toSlot(e.id, 0);
    switchMember(ally, true); out.allyFirst = hit(); switchMember(hero, true);
    endCombat();
    startCombat(); clearTimeout(autoTimer); toSlot(e.id, 0);
    switchMember(ally, true); out.allyNewFight = hit(); switchMember(hero, true);
    endCombat();
    return out;
  });
  ok(r.first === true, 'fight 1: Resistance takes 1d4 off fire damage', r.first);
  ok(r.again === false, 'fight 1: only once a turn', r.again);
  ok(r.newFight === true, 'new fight, same slot in Round 1: Resistance works again', r.newFight);
  ok(r.newAgain === false, 'new fight: still only once a turn', r.newAgain);
  ok(r.allyFirst === true, 'party member off the sheet: Resistance works in fight 1', r.allyFirst);
  ok(r.allyNewFight === true, 'party member off the sheet at the new fight\'s start: Resistance works again', r.allyNewFight);
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
