// Three fixes after the second Night Hag playtest (December 2026): the log's verbs with a nameless hero ("You take", js/utils.js),
// Bastion facilities craft only from their own DMG tables (js/bastion.js), a stalking monster moves away (js/range.js, js/terrain.js).
// Run: node tests/you-themes-stalking.test.js [app folder]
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
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };

  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 901, name: 'Longsword', range: 'melee', dmgDice: '1d8', dmgType: 'slashing', ability: 'str', isProf: true }], trackers: [] });
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    applyCharData(TT.hero('Bram', 'Fighter', 9)); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
  });

  // ---------- "You take", "Bob takes" ----------
  let r = await ev(() => {
    const v = { is: 'are', has: 'have', was: 'were', does: 'do', goes: 'go', takes: 'take', uses: 'use', loses: 'lose', passes: 'pass', misses: 'miss', tries: 'try', dies: 'die', catches: 'catch', reaches: 'reach',
      finishes: 'finish', switches: 'switch', Dashes: 'Dash', "isn't": "aren't", "doesn't": "don't", "hasn't": "haven't", 'tries to grapple': 'try to grapple', 'casts Fire Bolt at': 'cast Fire Bolt at', 'is an elf (Trance)': 'are an elf (Trance)', pass: 'pass' };
    return Object.entries(v).filter(([a, w]) => verbFor('You', a) !== w || verbFor('', a) !== w || verbFor('Bob', a) !== a).map(([a]) => `${a}: ${verbFor('You', a)}`)
      .concat([whose('You'), whose('', 'Your'), whose('Bob')].join() === "your,Your,Bob's" ? [] : ['whose']);
  });
  ok(Array.isArray(r) && !r.length, 'verbFor and whose: plain verbs and "your" for You, unchanged for a name', r);
  r = await ev(() => {
    const run = name => { $('charName').value = name; const m = TT.mark(); Hazards.ignite(); Hazards.douse(); Gear.gain(5000); Gear.buy && Gear.buy('Torch', 1); Equip.switchTo(S.equip.active === 'melee' ? 'ranged' : 'melee'); setCondition('prone', true, 'manual', null, true); standUp(); return TT.log(m); };
    const you = run(''), bob = run('Bob'); $('charName').value = 'Bram'; return { you, bob };
  });
  ok(/You are burning/.test(r.you) && /You stand up/.test(r.you) && !/(^|[^n] )You \w+s\b|You's/m.test(r.you), 'a sheet with no name: "You are burning", "You stand up"', r);
  ok(/Bob is burning/.test(r.bob) && /Bob stands up/.test(r.bob), 'a named hero: "Bob is burning", "Bob stands up"', r);

  // ---------- Bastion: each facility its own tables ----------
  r = await ev(() => {
    const names = k => Bastion.craftable(k).map(x => x.name), THEME = { arcaneStudy: 'arcana', smithy: 'armaments', workshop: 'implements', sacristy: 'relics' };
    const out = { arc: names('arcaneStudy'), smi: names('smithy'), wor: names('workshop'), sac: names('sacristy') };
    out.untagged = Object.values(SRDEngine.ITEMS).filter(x => /^(un)?common$/i.test(x.rarity || '') && x.type !== 'gift' && /^(SRD 5\.2\.1 magic items|Dungeon Master's Guide 2024)$/.test(x.pack) && !(x.themes || []).length).map(x => x.name);
    out.wrong = Object.keys(THEME).flatMap(k => Bastion.craftable(k).filter(x => x.themes && !x.themes.includes(THEME[k])).map(x => `${k}: ${x.name}`));
    SRDEngine.ITEMS['tt-homebrew'] = { id: 'tt-homebrew', name: 'TT Homebrew Ring', type: 'ring', rarity: 'common' };
    out.home = ['arcaneStudy', 'smithy', 'workshop', 'sacristy'].map(k => names(k).includes('TT Homebrew Ring')).join(); delete SRDEngine.ITEMS['tt-homebrew'];
    return out;
  });
  ok(r.untagged && !r.untagged.length && !r.wrong.length, 'every Common and Uncommon item has its tables, and no facility lists an item off its own', { u: r.untagged, w: r.wrong });
  const has = (l, y, no) => y.every(x => l.includes(x)) && !no.some(x => l.includes(x));
  ok(has(r.arc, ['Brooch of Shielding', 'Cloak of Protection'], ['Stone of Good Luck', 'Potion of Healing', 'Adamantine Armor']), 'Arcane Study: arcana only', r.arc);
  ok(has(r.wor, ['Stone of Good Luck', 'Boots of Elvenkind', 'Potion of Healing'], ['Brooch of Shielding', 'Periapt of Wound Closure', 'Sentinel Shield']), 'Workshop: implements only', r.wor);
  ok(has(r.sac, ['Periapt of Wound Closure', 'Periapt of Health', 'Potion of Healing'], ['Cloak of Protection', 'Stone of Good Luck']), 'Sacristy: relics only', r.sac);
  ok(has(r.smi, ['Sentinel Shield', 'Adamantine Armor'], ['Cloak of Protection', 'Potion of Healing']), 'Smithy: armaments only', r.smi);
  ok(r.home === 'true,false,true,true', "an item with no tables (a pack of one's own) still goes by its kind", r.home);
  r = await ev(() => {
    $('charLevelNum').value = '9'; $('cur-gp').value = 5000; Bastion.found('Keep', ['Bedroom', 'Kitchen'], ['workshop', 'library']); const st = Bastion.state(), w = st.special.findIndex(f => f.key === 'workshop');
    let m = TT.mark(); Bastion.turn([{ i: w, id: 'magic', item: 'Brooch of Shielding' }]); const no = TT.log(m), busy = !!st.special[w].work;
    // a save from before the fix: the Workshop is half way through an item it can't start any more
    st.special[w].work = { label: 'Crafting Brooch of Shielding', left: 3, done: { item: 'Brooch of Shielding' } }; saveNow();
    const data = JSON.parse(JSON.stringify(gatherCharData())); applyCharData(data); const st2 = Bastion.state(), kept = !!st2.special[w].work;
    m = TT.mark(); Bastion.turn([]); return { no, busy, kept, log: TT.log(m), stored: st2.storage.map(x => x.name), free: !st2.special[w].work };
  });
  ok(/can't craft Brooch of Shielding \(Common or Uncommon implements only\)/.test(r.no) && !r.busy, 'the Workshop refuses an item that is not on its tables', r);
  ok(r.kept && r.free && r.stored.includes('Brooch of Shielding'), 'an item already being crafted in an older save loads and is finished', r);

  // ---------- a stalking monster ----------
  await ev(async () => {
    TT.setup = (dist, reach) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); $('charHP').value = 60; S.conditions = {}; S.effects = []; hpChanged(true);
      S.weapons = [{ id: 901, name: reach ? 'Glaive' : 'Longsword', range: 'melee', dmgDice: '1d8', dmgType: 'slashing', ability: 'str', isProf: true }]; S.equip = null; Equip.ensure();
      $('newEnemyName').value = 'Night Hag'; onEnemyNameInput(); addEnemy(); const e = S.enemies[0]; e.hp = e.maxHp = 112; e.fearless = false; startCombat(); clearTimeout(autoTimer); e.dist = dist;
      for (let k = 0; k < 4 && String((S.combat.order[S.combat.turn] || {}).id) !== String(e.id); k++) { nextTurn(); clearTimeout(autoTimer); }
      S.combat.round = 1; if (S.fx) S.fx.reactionUsed = false; delete e._mv; return e;
    };
    TT.stalk = e => { const s = SoloDM.solo; s.settings.tactics = 'auto'; if (s.state.combat) s.state.combat.round = 1; if (!s.mind(e.id)) s.intention({ id: e.id, name: e.name, type: 'Fiend', hp: 112, maxHp: 112 }, { log: false }); Object.assign(s.mind(e.id), { tag: 'stalk', fled: false, surrendered: false });
      const m = TT.mark(); autoMonsterTurn(e); clearTimeout(autoTimer); return TT.log(m); };
    TT.put = (e, hero, foe, walls) => { const st = BattleMap.state(); Terrain.clear(); (walls || []).forEach(([x, y, k]) => Terrain.set(x, y, k || 'wall')); st.tokens = { [String(P.activeId)]: { x: hero[0], y: hero[1] }, ['e:' + e.id]: { x: foe[0], y: foe[1] } }; BattleMap.update(); };
  });
  r = await ev(() => { let e = TT.setup(20); const near = { log: TT.stalk(e), d: e.dist }; e = TT.setup(60); const far = { log: TT.stalk(e), d: e.dist }; return { near, far }; });
  ok(r.near && /circles at a distance/.test(r.near.log) && /👣 Night Hag moves 20 ft away \(now 40 ft away\)/.test(r.near.log) && r.near.d === 40, 'off the map: a stalker 20 ft away backs off to 40 ft, past reach 5 + Speed 30', r);
  ok(r.far && r.far.d === 60 && !/👣/.test(r.far.log), 'off the map: one already out of reach keeps its distance', r);
  await ev(async () => { if (!BattleMap.on()) BattleMap.toggle(); await settled(); });
  r = await ev(() => { const e = TT.setup(30); TT.put(e, [2, 5], [6, 5]); const a = Range.dist(e), log = TT.stalk(e); return { a, b: Range.dist(e), log, moved: e._mv.moved, size: [BattleMap.state().cols, BattleMap.state().rows] }; });
  ok(r.b === 40 && r.b > r.a && r.moved <= 30 && /👣 Night Hag moves \d+ ft away \(now 40 ft away\)/.test(r.log), 'on the map: it moves away to just outside reach + movement', r);
  r = await ev(() => { const e = TT.setup(30); TT.put(e, [2, 5], [12, 5]); const st = BattleMap.state(), at = () => JSON.stringify(st.tokens['e:' + e.id]), p0 = at(), a = Range.dist(e), log = TT.stalk(e); return { a, b: Range.dist(e), log, went: at() !== p0 }; });
  ok(r.a === r.b && r.went && /circles \d+ ft \(still/.test(r.log), 'on the map: already safe, it circles and does not close in', r);
  r = await ev(() => { const e = TT.setup(30); const mud = []; for (let x = 0; x < 20; x++) for (let y = 0; y < 14; y++) mud.push([x, y, 'difficult']); TT.put(e, [2, 5], [5, 5], mud); const a = Range.dist(e); TT.stalk(e); return { a, b: Range.dist(e), moved: e._mv.moved }; });
  ok(r.b - r.a === 15 && r.moved === 30, 'difficult terrain: 30 ft of Speed takes it 15 ft', r);
  r = await ev(() => { const e = TT.setup(30); const ring = []; for (let x = 5; x <= 9; x++) for (let y = 3; y <= 7; y++) if (x === 5 || x === 9 || y === 3 || y === 7) ring.push([x, y]); TT.put(e, [2, 5], [8, 5], ring); const st = BattleMap.state(); TT.stalk(e); const t = st.tokens['e:' + e.id]; return { t, d: Range.dist(e) }; });
  ok(r.t && r.t.x > 5 && r.t.x < 9 && r.t.y > 3 && r.t.y < 7 && r.d >= 30, 'walls: it stays inside a closed room', r);
  r = await ev(() => { FX.reactAnswer = () => true; const e = TT.setup(30, true); e.ac = 1; e.hp = e.maxHp = 500; TT.put(e, [2, 5], [4, 5]); const a = Range.dist(e), log = TT.stalk(e); return { a, b: Range.dist(e), log, hp: e.hp }; });
  ok(r.a === 10 && /Opportunity Attack/.test(r.log) && r.b > 10, "leaving a Glaive's 10 ft reach provokes an Opportunity Attack", r);
  r = await ev(() => {     // anywhere on a map with random walls and mud: never closer, never over its Speed
    const bad = []; const e = TT.setup(30), st = BattleMap.state(), rnd = k => Math.floor(Math.random() * k); let moved = 0;
    for (let i = 0; i < 150; i++) {
      const hero = [rnd(st.cols), rnd(st.rows)], foe = [rnd(st.cols), rnd(st.rows)]; if (Math.abs(hero[0] - foe[0]) < 2 && Math.abs(hero[1] - foe[1]) < 2) continue;
      const w = []; for (let k = 0; k < 40; k++) { const c = [rnd(st.cols), rnd(st.rows), k % 2 ? 'wall' : 'difficult']; if (String(c.slice(0, 2)) !== String(hero) && String(c.slice(0, 2)) !== String(foe)) w.push(c); }
      TT.put(e, hero, foe, w); delete e._mv; if (S.fx) S.fx.reactionUsed = true; const a = Range.dist(e), ft = Range.foeStalk(e), d = Range.dist(e); if (ft) moved++;
      if (d < a || ft > Range.foeSpeed(e) || (a >= 40 && d !== a)) bad.push({ hero, foe, a, d, ft });
    }
    return { bad, moved };
  });
  ok(r.bad && !r.bad.length && r.moved > 100, '150 random maps: a stalker never ends closer and never outruns its Speed', r);
  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
