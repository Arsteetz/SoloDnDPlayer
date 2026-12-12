// Base-game rules, batch 9: Spell Sniper, Elemental Adept, Poisoner (js/feats.js, js/range.js, js/spellcast.js, js/situations.js). Run: node tests/spell-feats.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    const dagger = { id: 11, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' };
    TT.hero = (name, cls, lvl, more) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '90', maxHp: '90', ac: '14', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 10, wis: 10, cha: 18 }, saves: {}, spellAbility: 'cha', weapons: [dagger], trackers: [] }, more || {});
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(TT.hero('Vera', 'Wizard', 5, { subClass: 'Evoker', spellAbility: 'int', stats: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 } })); await sync();
    const W = (id, name, dice, type, ab, range) => ({ id, name, ability: ab || 'str', dmgDice: dice, dmgType: type, isProf: true, range: range || 'melee' });
    addAlly(); applyCharData(TT.hero('Ivo', 'Wizard', 8, { subClass: 'Evoker', spellAbility: 'int', stats: { str: 10, dex: 14, con: 14, int: 18, wis: 10, cha: 10 },
      feats: ['Spell Sniper', 'Elemental Adept', 'Poisoner'].map(name => ({ name })), choices: { 'Elemental Adept': 'Fire' },
      weapons: [W(41, 'Dagger', '1d4', 'Piercing', 'dex')] }), { keepShared: true }); await sync();
    [TT.vera, TT.ivo] = P.members.map(m => m.id); TT.sela = TT.ivo; switchMember(TT.ivo, true);
    const add = n => { const d = SRDEngine.findSpell(n); S.spells.push({ id: 900 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    TT.spells = () => { S.spells = []; TT.sp = {}; ['Fire Bolt', 'Burning Hands', 'Fireball'].forEach(n => { TT.sp[n] = add(n); }); };
    switchMember(TT.vera, true); TT.spells(); switchMember(TT.ivo, true); TT.spells();
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.addTo = (who, n) => { switchMember(who, true); const d = SRDEngine.findSpell(n); S.spells.push({ id: 950 + S.spells.length, name: d.name, level: d.level ? String(d.level) : 'C', slug: SRDEngine.spellSlug(d.name) }); return S.spells[S.spells.length - 1].id; };
    TT.fight = (foes, hp) => {
      if (S.combat.active) endCombat(); if (S.concentration) Spells.endConcentration('test'); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer); switchMember(TT.sela, true);
      P.members.forEach(m => { switchMember(m.id, true); S.conditions = {}; S.effects = []; }); switchMember(TT.sela, true);
      const es = foes.map(f => TT.foe(f, hp)); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = 5; });
      TT.to(TT.sela); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.to = id => { for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } if (isMemberId(id) && P.activeId !== id) switchMember(id, true); };
    TT.fresh = () => { const t = Battle.turn(); Object.assign(t, { action: false, bonus: false, attacks: 0, slotSpell: false, haste: false, mainHaste: false, move: 0, dashes: 0 }); };
    TT.pick = txt => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => x.textContent.trim() === txt); if (b) b.click(); }, 5);
    TT.pickAll = list => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => list.some(t => x.textContent.trim().startsWith(t))); if (b) b.click(); }, 5);
    TT.pickSeq = list => { let k = 0; const t = setInterval(() => { if (k >= list.length) return clearInterval(t); if ($('modalOverlay').style.display !== 'flex') return; const b = [...document.querySelectorAll('#modalContent button')].find(x => x.textContent.trim().startsWith(list[k])); if (b) { k++; b.click(); } }, 5); return t; };
    TT.slots = () => { for (let i = 1; i <= 9; i++) if (S.spellSlots[i]) S.spellSlots[i].used = 0; };
  });



  const run = async (name, f) => { try { return await ev(f); } catch (e) { ok(false, name + ' threw', e.message); return {}; } };
  let r = await run('setup', () => ({ ivo: ['Spell Sniper', 'Elemental Adept', 'Poisoner'].map(n => Feats.has(n)), types: Feats.adeptTypes() }));
  ok(r.ivo && r.ivo.every(Boolean) && r.types.join() === 'fire', 'Ivo has the three feats, Elemental Adept: Fire', r);
  // ---------- Spell Sniper: range ----------
  r = await run('range', () => { const a = Range.spellReach(S.spells.find(s => s.id === TT.sp['Fire Bolt'])), b = Range.spellReach(S.spells.find(s => s.id === TT.sp['Fireball']));
    switchMember(TT.vera, true); const c = Range.spellReach(S.spells.find(s => s.id === TT.sp['Fire Bolt'])); switchMember(TT.ivo, true); return { a, b, c }; });
  ok(r.a === 180 && r.c === 120, 'Spell Sniper: Fire Bolt reaches 180 ft (120 without the feat)', r);
  ok(r.b === 150, 'Spell Sniper: a spell without an attack roll keeps its range (Fireball 150 ft)', r);
  // ---------- Spell Sniper: an enemy within 5 ft ----------
  const near = who => ev((who) => {
    const es = TT.fight(['Ogre', 'Ogre']); switchMember(who, true); TT.to(who); es[0].dist = 60; es[1].dist = 5; S.targetId = es[0].id; TT.fresh(); TT.slots && TT.slots();
    const m0 = TT.mark(); castSpell(S.spells.find(s => s.name === 'Fire Bolt').id, { targets: [es[0].id] }); return TT.log(m0); }, who).catch(e => 'threw ' + e.message);
  const ivoNear = await near(await ev(() => TT.ivo)), veraNear = await near(await ev(() => TT.vera));
  ok(/Disadvantage/.test(veraNear) && !/Disadvantage/.test(ivoNear), 'Spell Sniper: no Disadvantage from an enemy within 5 ft (Vera without it has it)', { ivoNear, veraNear });
  // ---------- Elemental Adept: Resistance, 1s ----------
  r = await run('adept', () => {
    const es = TT.fight(['Ogre']); switchMember(TT.ivo, true); es[0].resist = ['fire']; TT.slots && TT.slots();
    TT.rig(0.999); let m0 = TT.mark(); castSpell(TT.sp['Fire Bolt'], { targets: [es[0].id] }); const a = [TT.log(m0), 200 - es[0].hp];
    TT.fresh(); es[0].hp = 200; TT.rig(0.0); m0 = TT.mark(); const d = Spells.rollDamage(Object.assign({}, SRDEngine.SPELLS['burning-hands'], { upcast: undefined }), 1, S.spells.find(s => s.id === TT.sp['Burning Hands']), false); TT.rig(null);
    return { a, d }; });
  ok(r.a && /HIT/.test(r.a[0]) && !/resists Fire/.test(r.a[0]) && r.a[1] >= 20, 'Elemental Adept: Fire Bolt ignores the Ogre\'s Fire Resistance', r.a);
  ok(r.d && r.d.total === 6 && /1→2/.test(r.d.text) && /Elemental Adept/.test(r.d.text), 'Elemental Adept: 1s on Fire damage dice count as 2s (3d6 of 1s = 6)', r.d);
  r = await run('adept-off', () => { const es = TT.fight(['Ogre']); switchMember(TT.vera, true); TT.to(TT.vera); es[0].resist = ['fire']; TT.rig(0.999); const m0 = TT.mark(); castSpell(S.spells.find(s => s.name === 'Fire Bolt').id, { targets: [es[0].id] }); TT.rig(null); return TT.log(m0); });
  ok(/resists Fire/.test(r || ''), 'without the feat the Resistance still halves it', r);
  // ---------- Poisoner ----------
  r = await run('poisoner', () => { const es = TT.fight(['Ogre']); switchMember(TT.ivo, true); es[0].resist = ['poison']; const a = Situations.foeDamage(es[0], 10, { poison: 10 }, {});
    switchMember(TT.vera, true); TT.to(TT.vera); const b = Situations.foeDamage(es[0], 10, { poison: 10 }, {}); return { a: a.amount, b: b.amount }; });
  ok(r.a === 10 && r.b === 5, 'Poisoner: your Poison damage ignores Resistance', r);
  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  console.log(fails ? `${fails}/${n} failed` : `${n}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
