// A foe's Compulsion on a party member: Charmed, and the hero repeats the Wisdom save at the end of each of their turns (SRD 5.2.1:
// "After moving in this way, a target repeats the save"; a foe is taken to name a direction every turn). js/monsters.js spellPlan.
// Run: node tests/monster-compulsion.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  const r = await ev(async () => {
    const out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = name => ({ version: 3, name, level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    const answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const t = answer(); applyCharData(hero('Bram')); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    const bram = P.activeId, rnd = Math.random, rig = v => { Math.random = v === null ? rnd : () => v; };
    const mark = () => $('log').children.length, log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    const cur = () => String((S.combat.order[S.combat.turn] || {}).id);
    // a spellcasting foe given Compulsion 1/Day (no SRD stat block has it)
    if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false;
    let e = null;
    for (const nm of ['Mage', 'Priest', 'Cult Fanatic', 'Druid', 'Archmage']) {
      S.enemies = []; $('newEnemyName').value = nm; onEnemyNameInput(); addEnemy(); const x = S.enemies[S.enemies.length - 1], d = x && Monsters.def(x);
      const a = d && (d.actions || []).find(y => /^Spellcasting/i.test(y.name) && /casts one of the following spells/i.test(y.text || ''));
      if (a) { a.text = a.text.replace(/\s*$/, ' 1/Day: Compulsion.'); e = x; break; }
    }
    if (!e) return { none: true };
    out.foe = e.name; e.hp = e.maxHp = 900; e.dist = 20;
    const ab = Monsters.abilities(e).find(a => a.name === 'Compulsion');
    out.plan = ab ? [ab.fail.repeat, ab.fail.eff.conds.map(c => c.name).join(), ab.fail.eff.notes.join(' ')] : null;
    if (!ab) return out;
    startCombat(); clearTimeout(autoTimer);
    for (let k = 0; k < 12 && cur() !== String(e.id); k++) { nextTurn(); clearTimeout(autoTimer); }
    let m0 = mark(); rig(0); Monsters.use(e.id, 'Compulsion', [bram]); await settled(); rig(null);
    const on = S.conditions.charmed;
    out.cast = [log(m0), !!on, on && on.mon && on.mon.rep && on.mon.rep.mode, on && on.mon && on.mon.when];
    // Bram's turn ends: a failed save keeps the Charm, a made one ends it
    const endBram = async v => { for (let k = 0; k < 12 && cur() !== String(bram); k++) { nextTurn(); clearTimeout(autoTimer); } rig(v); nextTurn(); clearTimeout(autoTimer); rig(null); await settled(); };
    m0 = mark(); await endBram(0); out.fail = [log(m0), isOn(S.conditions.charmed)];
    m0 = mark(); await endBram(0.99); out.made = [log(m0), isOn(S.conditions.charmed)];
    endCombat();
    return out;
  });
  if (r.none) ok(false, 'a spellcasting foe to give Compulsion to');
  else {
    ok(r.plan && r.plan[0] === 'each' && r.plan[1] === 'charmed' && /names a direction/.test(r.plan[2]), `${r.foe}'s Compulsion: Charmed, the save repeated each turn, the move told in a note`, r.plan);
    ok(/Compulsion/.test(r.cast[0]) && /names a direction/.test(r.cast[0]) && r.cast[1] && r.cast[2] === 'each' && r.cast[3] === 'end', 'Bram fails: Charmed, with a save at the end of his turns', r.cast);
    ok(/Compulsion, again/.test(r.fail[0]) && r.fail[1], 'his turn ends, he fails the repeated save: still Charmed', r.fail);
    ok(/Compulsion, again/.test(r.made[0]) && !r.made[1], 'the next turn he makes it: the Charm ends', r.made);
  }
  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
