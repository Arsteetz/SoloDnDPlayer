// Sleep on a hero, past the first save (js/monsters.js spellPlan, stageOf, M.tick, M.hurt, sweep; js/combat.js damagePlayer).
// Run: node tests/sleep-second-save.test.js [app folder]
//   1. the Sleep spell's plan: Incapacitated, the save repeated at the end of the hero's next turn, a second failure Unconscious
//   2. a Dwarf who fails twice goes from Incapacitated to Unconscious; one who makes the second save wakes up
//   3. damage wakes a sleeper (and one dropped to 0 HP stays Unconscious from 0 HP); the spell ends when its caster is out of the fight
//   4. Sleep Breath: damage wakes the Unconscious sleeper too; an Elf still succeeds automatically
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  const r = await p.evaluate(async () => {
    const answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    const t = answer();
    applyCharData({ version: 3, name: 'Ilya', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '40', maxHp: '40', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, saves: {}, weapons: [], trackers: [] });
    await Promise.race([syncFeatures(), new Promise(res => setTimeout(res, 30000))]);
    clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    const rnd0 = Math.random; const rig = v => { Math.random = v === null ? rnd0 : () => v; };
    const mark = () => $('log').children.length, log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    const conds = () => Object.keys(S.conditions).filter(k => isOn(S.conditions[k])).sort().join(',');
    const heal = () => { $('charHP').value = 40; S.deathSaves = { successes: 0, failures: 0 }; hpChanged(true); };   // 100 damage is massive damage (dead): start each case alive
    const foe = name => { if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; heal(); $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.dist = 5; e.fearless = true; return e; };
    const race = v => { $('charRace').value = v; };
    const shot = (monster, ab) => { const e = foe(monster); rig(0.001); Monsters.use(e.id, ab, [P.activeId]); rig(null); return e; };
    const endTurn = v => { const m = mark(); rig(v); Monsters.tick(P.activeId, 'end'); rig(null); return { conds: conds(), log: log(m) }; };
    const out = {};
    const sp = Monsters.abilities({ monster: 'couatl' }).find(a => a.name === 'Sleep');
    out.plan = sp ? [sp.fail.eff.conds[0].name, sp.fail.repeat, sp.fail.second && sp.fail.second.eff.conds[0].name, sp.fail.second && sp.fail.second.eff.conds[0].until.turns, sp.fail.eff.wake, sp.fail.second && sp.fail.second.eff.wake] : null;
    race('Dwarf');
    // 2. fail twice, then fail/succeed
    shot('Couatl', 'Sleep'); out.first = conds();
    out.second = endTurn(0.001); out.asleepMon = !!(S.conditions.unconscious && S.conditions.unconscious.mon && S.conditions.unconscious.mon.wake);
    shot('Couatl', 'Sleep'); out.saved = endTurn(0.999);
    // 3. damage wakes; damage to 0 HP leaves the 0 HP kind of Unconscious; the caster dropping ends the spell
    shot('Couatl', 'Sleep'); endTurn(0.001); let m = mark(); damagePlayer(3, 'a test'); out.hurt = { conds: conds(), log: log(m), hp: parseInt($('charHP').value) };
    shot('Couatl', 'Sleep'); damagePlayer(2, 'a test'); out.hurtFirst = conds();
    shot('Couatl', 'Sleep'); endTurn(0.001); damagePlayer(100, 'a test'); out.zero = { conds: conds(), src: S.conditions.unconscious && S.conditions.unconscious.source };
    const e = shot('Couatl', 'Sleep'); endTurn(0.001); e.hp = 0; Monsters.sweep(); out.casterDown = conds();
    // 4. Sleep Breath
    shot('Young Brass Dragon', 'Sleep Breath'); out.breath1 = conds(); out.breath2 = endTurn(0.001).conds; damagePlayer(3, 'a test'); out.breathHurt = conds();
    race('Elf'); shot('Couatl', 'Sleep'); out.elf = conds(); race('Dwarf');
    return out;
  });
  ok(r.plan && r.plan.join() === 'incapacitated,next,unconscious,10,true,true', 'the Sleep spell: Incapacitated, a save at the end of the next turn, then Unconscious for the duration; damage wakes', r.plan);
  ok(r.first === 'incapacitated', 'a Dwarf who fails the first save is Incapacitated', r.first);
  ok(r.second.conds === 'prone,unconscious' && /Wisdom Save.*again/.test(r.second.log) && r.asleepMon, 'failing the second save at the end of the turn: Unconscious instead', r.second);
  ok(r.saved.conds === '' && /save made/.test(r.saved.log), 'making the second save ends the spell', r.saved);
  ok(r.hurt.conds === 'prone' && /woken by damage/.test(r.hurt.log) && r.hurt.hp === 37, 'damage wakes an Unconscious sleeper, who is still Prone', r.hurt);
  ok(r.hurtFirst === '', 'damage also ends the spell while still Incapacitated', r.hurtFirst);
  ok(r.zero.conds.includes('unconscious') && r.zero.src === '0 HP', 'a sleeper dropped to 0 HP is Unconscious from 0 HP (death saves), not from the spell', r.zero);
  ok(r.casterDown === 'prone', 'the spell ends when its caster is out of the fight', r.casterDown);
  ok(r.breath1 === 'incapacitated' && r.breath2 === 'prone,unconscious' && r.breathHurt === 'prone', 'Sleep Breath: Incapacitated, then Unconscious, and damage wakes', [r.breath1, r.breath2, r.breathHurt]);
  ok(r.elf === '', 'an Elf still succeeds automatically', r.elf);
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
