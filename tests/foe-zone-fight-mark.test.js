// A foe kept concentrating on Spirit Guardians into a new fight: its zone's once-a-turn save marks (e.conc.zone.once, keyed round:turn)
// must not carry over, or a hero entering it in the same Round 1 slot of the new fight is skipped. js/combat.js startCombat.
// Run: node tests/foe-zone-fight-mark.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };

  const r = await p.evaluate(async () => {
    const out = {}, log = () => $('log').children.length, since = k => [...$('log').children].slice(k).map(x => x.textContent).join('\n');
    const saved = t => (t.match(/Bram[^\n]*(Wisdom Save|WIS save)/g) || []).length;
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '200', maxHp: '200', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    P.autoMonsters = false; S.enemies = [];
    $('newEnemyName').value = 'Priest'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1];
    e.hp = e.maxHp = 300; e.fearless = true; e.dist = 10;
    const toSlot = slot => { const o = S.combat.order, i = o.findIndex(x => String(x.id) === String(P.activeId)); o.splice(slot, 0, o.splice(i, 1)[0]); S.combat.round = 1; S.combat.turn = slot; };
    const walkIn = async () => { e.dist = 30; saveData(); await settled(); const k = log(); Math.random = () => 0.05; e.dist = 10; saveData(); await settled(); return since(k); };
    const rnd = Math.random;
    startCombat(); clearTimeout(autoTimer); toSlot(0);
    Monsters.use(e.id, 'Spirit Guardians', [P.activeId]); await settled();
    out.first = saved(await walkIn());          // Round 1, slot 0 of the first fight: a save, the mark is set
    out.firstAgain = saved(await walkIn());     // same turn: no second save
    endCombat(); await settled();
    out.kept = !!(e.conc && e.conc.zone);
    startCombat(); clearTimeout(autoTimer); toSlot(0);
    out.marks = JSON.stringify((e.conc && e.conc.zone && e.conc.zone.once) || {});
    out.second = saved(await walkIn());         // Round 1, slot 0 of the new fight: a save again
    out.secondAgain = saved(await walkIn());    // and still once a turn in it
    Math.random = rnd; endCombat();
    return out;
  });
  ok(r.first === 1 && r.firstAgain === 0, 'first fight: Bram walks into the Priest\'s Spirit Guardians, saves once that turn', r);
  ok(r.kept, 'the Priest keeps concentrating after the fight (setup)', r.kept);
  ok(r.second === 1, 'new fight, same Round 1 slot: Bram walking in saves again', r);
  ok(r.secondAgain === 0, 'new fight: still once a turn', r);
  ok(!errs.length, 'no page errors', errs);
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(x => { console.error('FAIL', x); process.exit(1); });
