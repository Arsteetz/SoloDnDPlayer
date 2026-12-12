// A foe or hero kept for a new fight starts it with no "this turn" marks from the last one. Those marks are keyed round:turn,
// and a new fight's Round 1 repeats the numbers: a foe that used its action in Round 1 of the last fight, in the same initiative
// slot, was refused ("it used X as its action this turn"). js/combat.js startCombat, js/feats.js turn stamp.
// Run: node tests/fight-turn-marks.test.js [folder of another copy of the app]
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
    $('newEnemyName').value = 'Goblin'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1];
    e.hp = e.maxHp = 500; e.dist = 5;
    const ab = { name: ((e.attacks || [])[0] || {}).name || 'Scimitar' };
    // the foe's slot in Round 1 of the last fight, its action spent there
    const toSlot = slot => { const o = S.combat.order, i = o.findIndex(x => String(x.id) === String(e.id)); o.splice(slot, 0, o.splice(i, 1)[0]); S.combat.round = 1; S.combat.turn = slot; };
    startCombat(); clearTimeout(autoTimer); toSlot(0);
    Monsters.spendAttack(e, ab); Monsters.useAction(e, 'Dodge');
    out.before = Monsters.actionWhy(e, ab);
    S.deathSaves.rolledAt = '1.1'; Battle.foeActed = `1:0:${e.id}`;
    endCombat();
    // a new fight with the same foe in the same slot
    startCombat(); clearTimeout(autoTimer); toSlot(0);
    out.after = Monsters.actionWhy(e, ab);
    out.rolledAt = S.deathSaves.rolledAt || null; out.acted = Battle.acted(e.id);
    // and it still spends its action within the new fight
    Monsters.spendAttack(e, ab); Monsters.useAction(e, 'Dodge'); out.spent = Monsters.actionWhy(e, ab);
    endCombat();
    return out;
  });
  ok(!!r.before, 'last fight: the foe has used its action', r.before);
  ok(r.after === null, 'new fight, same slot in Round 1: the foe may act', r.after);
  ok(r.rolledAt === null, 'new fight: the hero\'s death save mark is gone', r.rolledAt);
  ok(r.acted === false, 'new fight: the battle bar does not think the foe has acted', r.acted);
  ok(!!r.spent, 'new fight: spending its action still blocks a second one', r.spent);
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
