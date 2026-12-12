// Starting equipment of the classes that come from content packs (kits: [...] on the class, engine/content.js):
//   1. the creator's Equipment step offers Zephyr, Magus and Thaumaturge the book's choice A or B (it showed none)
//   2. every item named is one the app knows: a weapon, an armor or a line of the gear catalogue
//   3. a level 1 Zephyr built with A has the weapons, worn Leather Armor, the pack and the gold; with B only the gold
//   4. Magus A: bow, arrows, rapier and the diamond; Thaumaturge A: staff, robe, pouch and pack
//   5. the core classes keep their own choices (Fighter still has three); a kits list that is wrong is refused
//   6. a level 2 Zephyr built with A keeps the Leather Armor unworn: Sinuous Defense (13 + DEX) beats it; Monk and
//      Barbarian are as before; the Thaumaturge's "any one tool" is asked for and the Tools window reads it
// Skipped (and passes) when the private packs are not installed.
// Run: node tests/pack-class-kits.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
const IDS = ['3p-svac-thaumaturge', '3p-svac-zephyr', '3p-svac-magus'];
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html?packs=all`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  const have = await ev(ids => ids.every(id => SRDEngine.content.packs().some(x => x.id === id)), IDS);
  if (!have) { console.log('SKIP: the private Sterling Vermin packs are not installed'); console.log('ALL PASS (0)'); await b.close(); process.exit(0); }

  // ---------- 1. the Equipment step ----------
  let r = await ev(() => {
    const out = {};
    ['Zephyr', 'Magus', 'Thaumaturge', 'Fighter'].forEach(c => {
      Builder.open(); Builder.set('cls', c); Builder.go(5);
      out[c] = [...document.querySelectorAll('#builder input[name=kit]')].map(i => i.closest('label').innerText.replace(/\s+/g, ' ').trim());
      Builder.close();
    });
    return out;
  });
  ok(r.Zephyr.length === 2 && r.Zephyr[0] === "A Leather Armor, Scimitar, Whip, 3 Dagger, Entertainer's Pack, 17 GP" && r.Zephyr[1] === 'B 100 GP', 'Zephyr: A or B as in the book', r.Zephyr);
  ok(r.Magus.length === 2 && r.Magus[0] === 'A Studded Leather Armor, Longbow, 20 Arrows, Quiver, Rapier, Component Pouch, Diamond (50 GP), 4 GP' && r.Magus[1] === 'B 200 GP', 'Magus: A or B as in the book', r.Magus);
  ok(r.Thaumaturge.length === 2 && r.Thaumaturge[0] === "A Component Pouch, Quarterstaff, Robe, Scholar's Pack, 8 GP" && r.Thaumaturge[1] === 'B 75 GP', 'Thaumaturge: A or B as in the book', r.Thaumaturge);
  ok(r.Fighter.length === 3 && /^A Chain Mail, Greatsword/.test(r.Fighter[0]) && r.Fighter[2] === 'C 155 GP', 'Fighter keeps its three choices', r.Fighter);

  // ---------- 2. every item is known ----------
  r = await ev(() => ['Zephyr', 'Magus', 'Thaumaturge'].flatMap(c => CLASSES[c].kits.flatMap(k => k.items.map(x => x[1])))
    .filter(nm => !SRDEngine.features.WEAPONS[nm] && !Builder.rules.ARMOR[nm] && !Gear.find(nm) && !/^Diamond \(50 GP\)$/.test(nm)));
  ok(Array.isArray(r) && !r.length, 'every item is a weapon, an armor or in the gear catalogue (the diamond is a priced material)', r);

  // ---------- 3, 4. built characters ----------
  r = await ev(async () => {
    const answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    const build = async (cls, kit, level) => {
      Builder.open({ level }); Builder.set('cls', cls); Builder.set('kit', kit); Builder.set('bgKit', false);
      const t = answer();
      const res = await Promise.race([Builder.finish(), new Promise(r2 => setTimeout(() => r2('timeout'), 15000))]);
      await new Promise(r2 => setTimeout(r2, 300));
      if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      return { res: res === 'timeout' ? 'timeout' : 'ok', cls: $('charClass').value, gp: +$('cur-gp').value, ac: +$('charAC').value, armor: S.armor,
        weapons: S.weapons.map(w => `${w.qty > 1 ? w.qty + ' ' : ''}${w.name}`), inv: S.inventory.map(i => `${i.qty > 1 ? i.qty + ' ' : ''}${i.name}${i.worn ? ' (worn)' : ''}`),
        dex: Math.floor((+$('statDex').value - 10) / 2), unknown: Gear.load ? (Gear.load().unknown || []) : [],
        eff: FX.profile().ac, piece: Armor.piece(S), tool: (S.trackers.find(t => /^Tool Proficiency/.test(t.name)) || {}).name, profs: Tools.profs(), log: $('log') ? $('log').innerText.slice(-600) : '',
        mods: Object.fromEntries(['con', 'wis'].map(a => [a, Math.floor((+$(`stat${a[0].toUpperCase()}${a.slice(1)}`).value - 10) / 2)])) };
    };
    return { zA: await build('Zephyr', 0), zB: await build('Zephyr', 1), mA: await build('Magus', 0), tA: await build('Thaumaturge', 0),
      z2: await build('Zephyr', 0, 2), z5: await build('Zephyr', 0, 5), z2B: await build('Zephyr', 1, 2), mk: await build('Monk', 0), bb: await build('Barbarian', 0), rg: await build('Rogue', 0, 2) };
  });
  ok(r.zA.res === 'ok' && r.zA.cls === 'Zephyr' && r.zA.weapons.join() === 'Scimitar,Whip,3 Dagger' && r.zA.inv.join() === "Leather Armor (worn),Entertainer's Pack" && r.zA.gp === 67 && r.zA.armor === 'light' && r.zA.ac === 11 + r.zA.dex,
    'Zephyr A: Scimitar, Whip, 3 Daggers, worn Leather Armor, Entertainer\'s Pack, 17 GP (+50 for the background)', r.zA);
  ok(r.zB.res === 'ok' && r.zB.gp === 150 && !r.zB.inv.length && r.zB.armor === 'none' && r.zB.weapons.join() === 'Scimitar',
    'Zephyr B: 100 GP (+50), no gear; Sync adds the class\'s starting Scimitar as for any class with no weapon', r.zB);
  ok(r.mA.res === 'ok' && r.mA.weapons.join() === 'Longbow,Rapier' && r.mA.inv.join() === 'Studded Leather Armor (worn),20 Arrows,Quiver,Component Pouch,Diamond (50 GP)' && r.mA.gp === 54 && r.mA.armor === 'light',
    'Magus A: Longbow, Rapier, worn Studded Leather, 20 Arrows, Quiver, Component Pouch, the diamond, 4 GP (+50)', r.mA);
  ok(r.tA.res === 'ok' && r.tA.weapons.join() === 'Quarterstaff' && r.tA.inv.join() === "Component Pouch,Robe (worn),Scholar's Pack" && r.tA.gp === 58 && r.tA.armor === 'none',
    'Thaumaturge A: Quarterstaff, Component Pouch, Robe, Scholar\'s Pack, 8 GP (+50)', r.tA);
  ok(!r.zA.unknown.length && !r.tA.unknown.length && r.mA.unknown.join() === 'Diamond (50 GP)', 'the Inventory knows the weight of everything but the diamond', [r.zA.unknown, r.mA.unknown, r.tA.unknown]);

  // ---------- 6. unarmored defense against the kit's armor; the Thaumaturge's tool ----------
  ok(r.zA.eff === 11 + r.zA.dex && r.zA.piece && r.zA.piece.name === 'Leather Armor', 'a level 1 Zephyr (no Sinuous Defense yet) wears the Leather Armor: AC 11 + DEX', [r.zA.eff, r.zA.piece]);
  ok(r.z2.res === 'ok' && r.z2.inv.join() === "Leather Armor,Entertainer's Pack" && r.z2.armor === 'none' && !r.z2.piece && r.z2.eff === 13 + r.z2.dex && r.z2.ac === 10 + r.z2.dex && r.z2.gp === 67,
    'a level 2 Zephyr with A keeps the Leather Armor in the pack, unworn: AC 13 + DEX from Sinuous Defense (the AC box stays 10 + DEX, the engine adds it)', r.z2);
  ok(r.z5.eff === 14 + r.z5.dex && r.z5.armor === 'none' && r.z5.inv[0] === 'Leather Armor', 'at level 5: 14 + DEX', [r.z5.eff, r.z5.inv]);
  ok(r.z2B.eff === 13 + r.z2B.dex && r.z2B.ac === 10 + r.z2B.dex && r.z2B.armor === 'none', 'a level 2 Zephyr with B (no armor) is as before: box 10 + DEX, AC 13 + DEX', [r.z2B.ac, r.z2B.eff]);
  ok(r.mk.armor === 'none' && r.mk.ac === 10 + r.mk.dex + r.mk.mods.wis && r.mk.eff === r.mk.ac, 'Monk as before: Unarmored Defense 10 + DEX + WIS in the AC box', [r.mk.ac, r.mk.eff]);
  ok(r.bb.armor === 'none' && r.bb.ac === 10 + r.bb.dex + r.bb.mods.con && r.bb.eff === r.bb.ac, 'Barbarian as before: Unarmored Defense 10 + DEX + CON in the AC box', [r.bb.ac, r.bb.eff]);
  ok(r.rg.armor === 'light' && r.rg.inv.includes('Leather Armor (worn)') && r.rg.ac === 11 + r.rg.dex, 'a class with no unarmored defense still wears its armor (Rogue 2: Leather)', [r.rg.ac, r.rg.inv]);
  ok(r.tA.tool === "Tool Proficiency (Alchemist's Supplies)" && r.tA.profs.length === 1 && /^Alchemist.s Supplies$/.test(r.tA.profs[0]), 'Thaumaturge: the "any one tool" choice is asked for, kept, and read by the Tools window', [r.tA.tool, r.tA.profs]);
  ok(!r.zA.tool && !r.mA.tool, 'no other class is asked for a tool', [r.zA.tool, r.mA.tool]);

  // ---------- 5. a wrong kits list is refused ----------
  r = await ev(() => {
    const cls = kits => ({ id: 'kit-test', name: 'Kit test', version: 1, classes: { 'Kit Tester': { hitDie: 8, saves: ['dex', 'cha'], caster: null, kits, features: [{ name: 'X', level: 1, text: 'x' }] } } });
    const bad = SRDEngine.content.register(cls([{ items: [['one', 'Dagger']], gp: 5 }])).problems.map(x => x.message), had = !!CLASSES['Kit Tester'];
    SRDEngine.content.unregister('kit-test');
    return { bad, had };
  });
  ok(r.bad.some(m => /kits must be/.test(m)) && !r.had, 'a kits list in the wrong shape is reported and the class is not added', r);

  ok(!errs.length, 'no page errors', errs);
  console.log(fails ? `${fails} of ${n} FAILED` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
