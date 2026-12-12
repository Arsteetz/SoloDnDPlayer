// Spell damage as the spell says (engine/spells.js data; js/spellcast.js on the sheet, engine/core.js doCast in the engine):
// no damage from mishap/later text (Dimension Door...), Acid Arrow's later 2d4, Ice Knife's burst save, Spirit Guardians' one type,
// Power Word Kill, Holy Aura (no save), Heat Metal (damage whatever the save), the engine's saveHalf, Prismatic Spray's rays.
//   node tests/spell-damage.test.js [path to SoloPlay]
const path = require('path'), fs = require('fs'), vm = require('vm');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x) => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && !c ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

// ---------------- the data ----------------
const ctx = {}; vm.createContext(ctx); ctx.globalThis = ctx;
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', 'spells.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, 'engine', f), 'utf8'), ctx, { filename: f }));
const E = ctx.SRDEngine, SP = E.SPELLS;
['dimension-door', 'teleport', 'fire-shield', 'wish', 'meld-into-stone', 'giant-insect', 'divine-favor', 'bestow-curse', 'geas', 'web', 'dream', 'contact-other-plane'].forEach(k => ok(!SP[k].damage, `${SP[k].name}: no damage when cast`));
ok(Object.values(SP).every(s => !s.damage || s.damage.length === 1 || ['flame-strike', 'ice-storm', 'meteor-swarm', 'wall-of-ice', 'wall-of-thorns', 'prismatic-wall'].includes(Object.keys(SP).find(k => SP[k] === s))), 'two damage entries only where both land together (Flame Strike, Ice Storm, Meteor Swarm) or a rule of its own handles them');
ok(!SP['contact-other-plane'].save && !SP['holy-aura'].save && !SP['storm-of-vengeance'].saveHalf, 'Contact Other Plane and Holy Aura: no foe save; Storm of Vengeance: nothing on a success');

// ---------------- the engine ----------------
const wiz = { name: 'Ilsa', level: 17, spellAbility: 'int', stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: { int: true, wis: true }, skills: {},
  spellSlots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(l => [l, { max: 9, used: 0 }])) };
const game = (seed, hp, extra) => { const g = E.createGame({ seed }); g.dispatch({ type: 'addCharacter', character: Object.assign({}, wiz, extra || {}) }); g.dispatch({ type: 'spawn', monster: 'ogre', count: 2 });
  if (hp) ['ogre-1', 'ogre-2'].forEach(id => g.dispatch({ type: 'updateCreature', id, patch: { hp, maxHp: hp }, quiet: true })); return g; };
const cast = (g, spell, targets, slot) => g.dispatch(Object.assign({ type: 'cast', actor: 'pc-1', spell, targets }, slot ? { slot } : {}));
const hp = (g, id) => g.getCreature(id).hp;
{ const g = game('dd', 200); const r = cast(g, 'Dimension Door', ['ogre-1']); ok(r.ok && hp(g, 'ogre-1') === 200, 'engine: Dimension Door hurts nobody', r.error || hp(g, 'ogre-1')); }
{ const g = game('fs', 200); cast(g, 'Fire Shield', ['ogre-1']); cast(g, 'Wish', ['ogre-1']); cast(g, 'Teleport', ['ogre-1']); ok(hp(g, 'ogre-1') === 200, 'engine: Fire Shield, Wish and Teleport hurt nobody', hp(g, 'ogre-1')); }
// Power Word Kill
{ const g = game('pwk', 100); const r = cast(g, 'Power Word Kill', ['ogre-1']); ok(r.ok && g.getCreature('ogre-1').dead, 'engine: Power Word Kill kills a creature with 100 HP', r.error); }
{ const g = game('pwk2', 300); cast(g, 'Power Word Kill', ['ogre-1']); const c = g.getCreature('ogre-1'); ok(!c.dead && c.hp < 300 && c.hp >= 300 - 144, 'engine: above 100 HP it takes 12d12 instead', c.hp); }
// Holy Aura: an effect on allies, no save
{ const g = game('ha', 200); const r = cast(g, 'Holy Aura', ['pc-1']); const ef = (g.getCreature('pc-1').effects || []).find(e => e.name === 'Holy Aura');
  ok(r.ok && ef && ef.mods.advSaves.length === 6 && ef.mods.attackersDis && !r.events.some(e => e.type === 'save'), 'engine: Holy Aura gives Advantage on saves, no foe save', r.error || r.events.map(e => e.type)); }
// saveHalf from the data (Disintegrate: nothing on a success), saveRider (Heat Metal: damage whatever the save)
{ let seen = 0, wrong = 0, rs = 0, rwrong = 0;
  for (let s = 0; s < 60; s++) {
    const g = game('dis' + s, 300); const r = cast(g, 'Disintegrate', ['ogre-1']); const sv = r.events.find(e => e.type === 'save');
    if (sv && sv.success) { seen++; if (hp(g, 'ogre-1') !== 300) wrong++; }
    const g2 = game('hm' + s, 300); const r2 = cast(g2, 'Heat Metal', ['ogre-1']); const sv2 = r2.events.find(e => e.type === 'save');
    if (sv2 && sv2.success) { rs++; if (300 - hp(g2, 'ogre-1') < 2) rwrong++; }
  }
  ok(seen > 0 && !wrong, `engine: a successful save against Disintegrate deals no damage (${seen} successes)`, { seen, wrong });
  ok(rs > 0 && !rwrong, `engine: Heat Metal deals its damage on a successful save too (${rs} successes)`, { rs, rwrong }); }
// Spirit Guardians: one 3d8, Radiant or (evil caster) Necrotic
{ const g = game('sg', 300); const r = cast(g, 'Spirit Guardians', ['ogre-1']); const roll = r.events.find(e => e.type === 'roll');
  ok(roll && (roll.text.match(/3d8/g) || []).length === 1, 'engine: Spirit Guardians rolls one 3d8', roll && roll.text);
  const g2 = game('sg', 300, { alignment: 'Neutral Evil' }); const r2 = cast(g2, 'Spirit Guardians', ['ogre-1']);
  ok(JSON.stringify(r2.events).toLowerCase().includes('necrotic') && !JSON.stringify(r2.events).toLowerCase().includes('radiant'), 'engine: an evil caster\'s Spirit Guardians deals Necrotic', r2.events.map(e => e.text).join(' | ').slice(0, 300)); }
// Acid Arrow: 4d4 on a hit, 2d4 at the end of the target's next turn
{ let done = false;
  for (let s = 0; s < 40 && !done; s++) {
    const g = game('aa' + s, 300); g.dispatch({ type: 'startCombat' }); let k = 0; while (g.current().id !== 'pc-1' && k++ < 6) g.dispatch({ type: 'nextTurn' });
    const r = cast(g, 'Acid Arrow', ['ogre-1']); if (!r.events.some(e => e.type === 'attackHit')) continue; done = true;
    const after = hp(g, 'ogre-1'); ok(300 - after >= 4 && 300 - after <= 32, 'engine: Acid Arrow deals 4d4 (crit 8d4) on the hit, not 6d4', 300 - after);
    ok((g.getCreature('ogre-1').effects || []).some(e => e.laterDamage), 'engine: its 2d4 waits for the end of the target\'s next turn');
    let ev = []; for (k = 0; k < 6 && !ev.some(e => /Acid Arrow on/.test(e.text || '')); k++) ev = ev.concat(g.dispatch({ type: 'nextTurn' }).events || []);
    ok(ev.some(e => /Acid Arrow on Ogre/.test(e.text || '')) && hp(g, 'ogre-1') < after, 'engine: the 2d4 lands at the end of the ogre\'s turn', ev.map(e => e.text).join(' | ').slice(0, 300));
  }
  ok(done, 'engine: an Acid Arrow hit was rolled'); }
// Ice Knife: 1d10 on a hit, then a DEX save for the burst, hit or miss
{ const g = game('ik', 300); const r = cast(g, 'Ice Knife', ['ogre-1']); ok(r.events.some(e => e.type === 'save' && /burst/.test(e.text)), 'engine: Ice Knife\'s burst asks a DEX save', r.events.map(e => e.text).join(' | ').slice(0, 300)); }
// Prismatic Spray: a ray per target
{ const g = game('ps', 300); const r = cast(g, 'Prismatic Spray', ['ogre-1', 'ogre-2']); ok(r.ok && r.events.filter(e => /🌈/.test(e.text || '')).length >= 2, 'engine: Prismatic Spray rolls a ray for each target', r.error || r.events.map(e => e.text).join(' | ').slice(0, 300)); }

// ---------------- the sheet ----------------
(async () => {
  const puppeteer = require('puppeteer-core'), settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], headless: 'new' });
  const errs = []; const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Ilsa', level: '17', appliedLevel: 17, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '90', maxHp: '90', ac: '15', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 5000; TT.ids = {};
    ['Dimension Door', 'Acid Arrow', 'Spirit Guardians', 'Power Word Kill', 'Holy Aura', 'Heat Metal', 'Prismatic Spray', 'Ice Knife', 'Fireball'].forEach(nm => { S.spells.push({ id: ++id, name: nm, level: String(SRDEngine.findSpell(nm).level), prepared: true, slug: SRDEngine.spellSlug(nm) }); TT.ids[nm] = id; });
    S.spells.push({ id: ++id, name: 'Dimension Door', level: '4', prepared: true, damage: '4d6 Force' }); TT.ids.oldDD = id;      // an old save: the damage box filled from the old data
    TT.reslots = () => { for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 9, used: 0 }; };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fight = (hp) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = [];
      ['Ogre', 'Ogre'].forEach(nm => { $('newEnemyName').value = nm; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp; e.fearless = true; e.dist = 30; });
      startCombat(); clearTimeout(autoTimer); for (let k = 0; k < 6 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); }
      TT.reslots(); if (window.Battle && Battle.turn) Object.assign(Battle.turn(), { action: false, bonus: false, slotSpell: false }); return S.enemies; };
    TT.fresh = () => { if (window.Battle && Battle.turn) Object.assign(Battle.turn(), { action: false, bonus: false, slotSpell: false }); TT.reslots(); };
  });
  const run = (f, ...a) => ev(f, ...a);
  let r = await run(() => { const [o] = TT.fight(200); const m = TT.mark(); castSpell(TT.ids['Dimension Door'], { targets: [o.id] }); TT.fresh(); castSpell(TT.ids.oldDD, { targets: [o.id] }); return { hp: o.hp, log: TT.log(m) }; });
  ok(r.hp === 200, 'sheet: Dimension Door (and an old save\'s typed 4d6) hurts nobody', r);
  r = await run(() => { const [o] = TT.fight(59); TT.rig(0.5); const m = TT.mark(); castSpell(TT.ids['Power Word Kill'], { targets: [o.id] }); TT.rig(null); return { hp: o.hp, log: TT.log(m) }; });
  ok(r.hp === 0 && /dies/.test(r.log), 'sheet: Power Word Kill kills a creature with 100 HP or fewer', r);
  r = await run(() => { const [o] = TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Power Word Kill'], { targets: [o.id] }); return { hp: o.hp, log: TT.log(m) }; });
  ok(r.hp < 300 && r.hp >= 156, 'sheet: above 100 HP it takes 12d12', r.hp);
  r = await run(() => { const [o] = TT.fight(300); TT.rig(0.6); const m = TT.mark(); castSpell(TT.ids['Acid Arrow'], { targets: [o.id] }); TT.rig(null); const mid = o.hp, l1 = TT.log(m);
    for (let k = 0; k < 6 && o.spellLater; k++) { nextTurn(); clearTimeout(autoTimer); } return { mid, end: o.hp, l1, l2: TT.log(m), left: !!o.spellLater }; });
  ok(/HIT/.test(r.l1) && 300 - r.mid >= 4 && 300 - r.mid <= 16 && /end of its next turn/.test(r.l1), 'sheet: Acid Arrow deals 4d4 on the hit and promises 2d4 later', r.l1);
  if (process.env.SHOW) console.log('AA', JSON.stringify(r));
  ok(!r.left && r.end < r.mid && /Acid Arrow\*\* on|Acid Arrow on/.test(r.l2.replace(/\*/g, '')), 'sheet: the 2d4 lands at the end of the ogre\'s next turn', r.l2.slice(-300));
  r = await run(() => { const [o] = TT.fight(300); TT.rig(0.01); const m = TT.mark(); castSpell(TT.ids['Acid Arrow'], { targets: [o.id] }); TT.rig(null); return { hp: o.hp, log: TT.log(m), later: !!o.spellLater }; });
  ok(/MISS/.test(r.log) && r.hp < 300 && !r.later, 'sheet: an Acid Arrow miss deals half the 4d4 only', r);
  r = await run(() => { const [o] = TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Ice Knife'], { targets: [o.id] }); return TT.log(m); });
  if (process.env.SHOW) console.log('ICE', r);
  ok(/explodes/.test(r) && /DEX/i.test(r), 'sheet: Ice Knife\'s shard explodes with a DEX save, hit or miss', r);
  r = await run(() => { const [o] = TT.fight(300); $('charAlignment').value = 'Lawful Good'; const m = TT.mark(); castSpell(TT.ids['Spirit Guardians'], { targets: [o.id] }); const a = TT.log(m);
    TT.fight(300); $('charAlignment').value = 'Neutral Evil'; const m2 = TT.mark(); castSpell(TT.ids['Spirit Guardians'], { targets: [S.enemies[0].id] }); const b2 = TT.log(m2); $('charAlignment').value = ''; return { a, b: b2 }; });
  if (process.env.SHOW) console.log('SG', JSON.stringify(r));
  ok((r.a.match(/3d8/g) || []).length === 1 && !/Necrotic/i.test(r.a.split('\n').find(l => /Damage roll/.test(l)) || ''), 'sheet: Spirit Guardians rolls one 3d8 (Radiant)', r.a);
  r.b && ok(/3d8/.test(r.b), 'sheet: an evil caster\'s Spirit Guardians still rolls one 3d8', r.b);
  r = await run(() => { const [o] = TT.fight(300); TT.rig(0.99); const m = TT.mark(); castSpell(TT.ids['Heat Metal'], { targets: [o.id] }); TT.rig(null); return { hp: o.hp, log: TT.log(m) }; });
  ok(/success/i.test(r.log) && r.hp < 300, 'sheet: Heat Metal burns even on a successful save', r);
  r = await run(() => { TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Holy Aura'], { targets: [P.activeId] }); return { log: TT.log(m), ef: (S.effects || []).some(e => e.name === 'Holy Aura'), adv: advSources('save_wis') }; });
  if (process.env.SHOW) console.log('HA', JSON.stringify(r));
  ok(r.ef && !/Ogre.*save/i.test(r.log) && /Advantage on saving throws/.test(r.log), 'sheet: Holy Aura goes on the caster, no foe save or Blinded', r);
  ok(r.adv.includes('Holy Aura'), 'sheet: Holy Aura gives Advantage on the caster\'s saves', r.adv);
  r = await run(() => { const es = TT.fight(300); const m = TT.mark(); castSpell(TT.ids['Prismatic Spray'], { targets: es.map(e => e.id) }); return TT.log(m); });
  if (process.env.SHOW) console.log('PS', r);
  ok((r.match(/🌈/g) || []).length === 2 && !/Damage roll/.test(r), 'sheet: Prismatic Spray rolls a ray for each target', r);
  r = await run(() => { const es = TT.fight(300); const m = TT.mark(); castSpell(TT.ids.Fireball, { targets: es.map(e => e.id) }); return { log: TT.log(m), hp: es.map(e => e.hp) }; });
  ok(r.hp.every(h => h < 300) && /half on a success/.test(r.log), 'sheet: Fireball still works as before', r.hp);
  if (process.env.SHOW) console.log(JSON.stringify(r));
  ok(!errs.length, 'no page errors', errs.join('\n'));
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL TEST CRASHED', e); process.exit(1); });
