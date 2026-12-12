// Feature powers that harm a foe are surprise strikes, like a weapon attack (js/features-ui.js hostileFoe, js/initiative.js).
// Run: node tests/feature-initiative.test.js [app folder]
//   1. Breath Weapon on a loaded foe is used at once, then Initiative is rolled; the hero keeps their turn
//   2. a foe wins Initiative: the strike still landed, the foe acts first; refused or fight-ending strikes start nothing
//   3. Turn Undead: no fight with no Undead on the table, a surprise strike against one
//   4. Flurry of Blows and Hunter's Mark (Favored Enemy) are surprise strikes
//   5. powers that do not touch a foe (Second Wind, Rage) stay free
//   6. a poison used on a foe is a surprise strike; with no dose nothing starts
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(() => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl, race, stats) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: race || 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: stats || { str: 16, dex: 14, con: 14, int: 10, wis: 14, cha: 10 }, saves: {}, spellAbility: ['Cleric', 'Ranger', 'Monk'].includes(cls) ? 'wis' : '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click(); }, 5);
    TT.make = async (name, cls, lvl, race) => { if (S.combat.active) endCombat(); const t = TT.answer(); applyCharData(TT.hero(name, cls, lvl, race)); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = [{ id: 77, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }]; $('charHP').value = 60; hpChanged(true); saveNow(); };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.lines = from => [...$('log').children].slice(from).map(x => x.textContent); TT.log = from => TT.lines(from).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 500; e.fearless = true; e.dist = 5; return e; };
    TT.table = (names, init) => { clearTimeout(autoTimer); if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.conditions = {}; $('charHP').value = 60; hpChanged(true);
      const es = names.map(x => TT.foe(x)); es.forEach(e => { e.initBonus = init || 0; }); S.targetId = es[0].id; renderEnemies(); renderPlay(); return es; };
    TT.tr = name => S.trackers.find(t => t.name.replace(/\s*\(.*\)$/, '') === name);
    TT.stop = () => { clearTimeout(autoTimer); };
  });

  // ---------- 1: Breath Weapon on a loaded foe ----------
  let r = await ev(async () => {
    await TT.make('Vex', 'Fighter', 1, 'Dragonborn');
    const out = {}; const [a] = TT.table(['Worg', 'Worg'], -30); TT.rig(0.1);
    const bw = TT.tr('Breath Weapon'); out.has = !!bw; if (!bw) { TT.rig(null); return out; }
    const m0 = TT.mark(), u0 = bw.used, hp0 = a.hp;
    useFeature(bw.id); TT.stop();
    out.first = [bw.used - u0, S.combat.active, Battle.myTurn(), !!Battle.turn().action, a.hp < hp0];
    useFeature(bw.id); TT.stop(); out.second = [bw.used - u0, !!Battle.turn().action];
    useFeature(bw.id); TT.stop(); TT.rig(null); out.third = bw.used - u0;
    out.log = TT.log(m0);
    return out;
  });
  ok(r.has, 'a Dragonborn has a Breath Weapon button');
  ok(/Surprise strike! Vex uses Breath Weapon on Worg before anyone could react\. Roll Initiative!/.test(r.log) && /Combat starts!/.test(r.log), 'Breath Weapon on a living foe is a surprise strike: used at once, then Initiative is rolled', (r.log || '').slice(0, 220));
  ok(r.first && r.first.join() === '1,true,true,false,true', 'the strike landed and spent one use; the fight runs and the hero still has their Action', r.first);
  ok(r.second && r.second.join() === '2,true', 'inside the fight Breath Weapon spends the Action', r.second);
  ok(r.third === 2, 'a third press is refused (the Action is used)', r.third);

  // ---------- 2: a foe wins Initiative; refused or fight-ending strikes ----------
  r = await ev(() => {
    const out = {}; const [w] = TT.table(['Worg'], 40); TT.rig(0.1);
    const bw = TT.tr('Breath Weapon'); bw.used = 0; const m0 = TT.mark(), hp0 = w.hp;
    FX.use('Breath Weapon'); TT.stop();
    out.won = [bw.used, S.combat.active, Battle.myTurn(), w.hp < hp0]; out.log = TT.log(m0);
    TT.table(['Worg'], -30); bw.used = bw.max; let m1 = TT.mark(); FX.use('Breath Weapon'); TT.stop();
    out.spent = [S.combat.active, /Surprise strike/.test(TT.log(m1))];
    const [k] = TT.table(['Worg'], -30); k.hp = 1; bw.used = 0; m1 = TT.mark(); TT.rig(0.99); FX.use('Breath Weapon'); TT.stop(); TT.rig(null);
    out.kill = [S.combat.active, k.hp, /no foe is left standing/.test(TT.log(m1))];
    return out;
  });
  ok(r.won.join() === '1,true,false,true', 'a foe wins Initiative: the strike still landed, and the foe acts first', r.won);
  ok(/Surprise strike!/.test(r.log), 'the log names the surprise strike', r.log.slice(0, 120));
  ok(r.spent.join() === 'false,false', 'no Breath Weapon uses left: the press is refused and no fight starts', r.spent);
  ok(r.kill[0] === false && r.kill[1] <= 0 && r.kill[2], 'a strike that leaves no foe standing starts no fight', r.kill);

  // ---------- 3: Turn Undead ----------
  r = await ev(async () => {
    await TT.make('Ilsa', 'Cleric', 3);
    const out = {}; TT.table(['Worg'], -30); TT.rig(0.1);
    const m0 = TT.mark(); FX.use('Turn Undead'); TT.stop();
    out.free = [S.combat.active, /Surprise strike|Roll Initiative/.test(TT.log(m0))];
    TT.table(['Zombie', 'Worg'], -30); TT.rig(0.1); S.targetId = S.enemies[1].id;   // the selected foe is not Undead: the fight starts with the Zombie
    const m1 = TT.mark(); FX.use('Turn Undead'); TT.stop(); TT.rig(null);
    out.log = TT.log(m1); out.active = S.combat.active;
    return out;
  });
  ok(r.free.join() === 'false,false', 'Turn Undead with no Undead on the table: no fight starts', r.free);
  ok(r.active && /Surprise strike! Ilsa uses (Channel Divinity: )?Turn Undead on Zombie before anyone could react/.test(r.log), 'Turn Undead with a Zombie on the table is a surprise strike on the Zombie', r.log.slice(0, 200));

  // ---------- 4: Flurry of Blows, Hunter's Mark ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Kai', 'Monk', 2); TT.table(['Worg'], -30); TT.rig(0.1);
    let m0 = TT.mark(); FX.use("Monk's Focus", 'Flurry of Blows'); TT.stop();
    out.flurry = [S.combat.active, /Surprise strike! Kai uses .*Flurry of Blows on Worg before anyone could react/.test(TT.log(m0)), TT.log(m0).slice(0, 160)];
    await TT.make('Rin', 'Ranger', 1); TT.table(['Worg'], -30); TT.rig(0.1);
    m0 = TT.mark(); FX.use('Favored Enemy'); TT.stop(); TT.rig(null);
    out.mark = [S.combat.active, /Surprise strike! Rin uses Favored Enemy on Worg before anyone could react/.test(TT.log(m0)), TT.log(m0).slice(0, 160)];
    return out;
  });
  ok(r.flurry[0] && r.flurry[1], 'Flurry of Blows at a loaded foe is a surprise strike', r.flurry);
  ok(r.mark[0] && r.mark[1], "Hunter's Mark (Favored Enemy) on a loaded foe is a surprise strike", r.mark);

  // ---------- 5: powers that don't touch a foe stay free ----------
  r = await ev(async () => {
    const out = {};
    await TT.make('Bram', 'Fighter', 1); TT.table(['Worg'], -30); $('charHP').value = 20; hpChanged(true);
    let m0 = TT.mark(); FX.use('Second Wind'); TT.stop();
    out.sw = [S.combat.active, /Second Wind/.test(TT.log(m0)), /Surprise strike|Roll Initiative/.test(TT.log(m0))];
    await TT.make('Ulf', 'Barbarian', 1); TT.table(['Worg'], -30);
    m0 = TT.mark(); FX.use('Rage'); TT.stop();
    out.rage = [S.combat.active, /Rage/.test(TT.log(m0)), /Surprise strike|Roll Initiative/.test(TT.log(m0))];
    if (FX.host().isOn('Rage')) FX.use('Rage');
    return out;
  });
  ok(r.sw.join() === 'false,true,false', 'Second Wind with foes on the table: used, no fight', r.sw);
  ok(r.rage.join() === 'false,true,false', 'Rage with foes on the table: used, no fight', r.rage);

  // ---------- 6: a poison used on a foe ----------
  r = await ev(() => {
    const out = {}; TT.table(['Worg'], -30); TT.rig(0.1);
    S.inventory = (S.inventory || []).filter(x => !/malice/i.test(x.name));
    let m0 = TT.mark(); Poisons.use('malice'); TT.stop();
    out.none = [S.combat.active, /Surprise strike|Roll Initiative/.test(TT.log(m0))];
    S.inventory.push({ id: 9901, name: 'Malice', qty: 1 });
    m0 = TT.mark(); Poisons.use('malice'); TT.stop(); TT.rig(null);
    out.log = TT.log(m0); out.active = S.combat.active; out.left = (S.inventory.find(x => x.id === 9901) || { qty: 0 }).qty;
    return out;
  });
  ok(r.none.join() === 'false,false', 'no dose of the poison: no fight starts', r.none);
  ok(r.active && /Surprise strike! Ulf uses Malice on Worg before anyone could react/.test(r.log) && /subjects Worg to \*?\*?Malice|subjects Worg to Malice/.test(r.log), 'a poison used on a loaded foe is a surprise strike: used, then Initiative is rolled', r.log.slice(0, 220));

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
