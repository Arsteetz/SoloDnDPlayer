// The known bugs from the gap analysis (PHB, DMG and SRD).
//   node tests/gap-bugs.test.js [path to SoloPlay]
//   1. an Auto companion casts a cantrip the spell list knows even when its damage box is empty
//   2. an Auto companion next to a foe avoids a ranged attack roll (Disadvantage) when it has something better:
//      a melee weapon, a saving-throw cantrip, a melee spell attack; with nothing better it still shoots
//   3. an Auto companion's attacks respect range: it walks into reach, Dashes when it can't get there, and a
//      Touch cantrip is not cast from across the room
//   4. a foe whose intention says it flees does flee on its first turn (any round); when it attacks instead
//      (fearless, or rolled by hand) the label changes with it
//   5. Player's Handbook names for SRD spells find the SRD spell (Evard's Black Tentacles...)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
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
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '400', maxHp: '400', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 14, con: 14, int: 16, wis: 16, cha: 16 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] });
    TT.make = async (name, cls, lvl) => {
      if (S.combat.active) endCombat();
      S.enemies = []; applyCharData(TT.hero(name, cls, lvl));
      const t = TT.answer();
      await Promise.race([syncFeatures().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 8000))]);
      clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
      S.weapons = []; S.effects = []; S.spells = [];
    };
    TT.foe = o => { $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; Object.assign(e, { hp: 300, maxHp: 300 }, o || {}); return e; };
    // One Auto turn of the character on screen against foes at the given distances (the first is the target). Returns the log lines of the turn.
    TT.autoTurn = async (dists, o = {}) => {
      if (S.combat.active) endCombat(); S.enemies = [];
      const es = dists.map((d, i) => TT.foe({ name: i ? `Goblin Warrior ${i + 1}` : 'Goblin Warrior' }));
      activeMember().control = 'auto'; P.autoMonsters = false;
      startCombat(); es.forEach((e, i) => { e.dist = dists[i]; }); S.targetId = es[0].id;
      if (o.before) o.before(es);
      clearTimeout(autoTimer);
      for (let i = 0; i < 8 && !isPlayerTurn(); i++) { nextTurn(); clearTimeout(autoTimer); }
      const from = $('log').children.length;
      autoPCTurn(); clearTimeout(autoTimer);
      const lines = [...$('log').children].slice(from).map(x => x.textContent);
      const res = { lines, text: lines.join('\n'), dists: es.map(e => e.dist), target: es.findIndex(e => e.id === S.targetId), dashes: (Battle.turn().dashes || 0) };
      endCombat(); activeMember().control = 'player';
      return res;
    };
    TT.spell = (name, damage) => ({ id: newId(), name, level: 'C', damage: damage || '' });
    TT.weapon = (name, range, dice) => ({ id: newId(), name, ability: range === 'ranged' ? 'dex' : 'str', dmgDice: dice || '1d8', dmgType: 'Piercing', isProf: true, range });
  });

  // ---------- 1. cantrip with an empty damage box ----------
  await ev(() => TT.make('Wiz', 'Wizard', 5));
  let r = await ev(async () => { S.spells = [TT.spell('Fire Bolt')]; return TT.autoTurn([30]); });
  ok(/Fire Bolt → Goblin Warrior/.test(r.text) && !/Dodge/.test(r.text), 'Auto wizard casts Fire Bolt though its damage box is empty', r.lines[0]);
  ok(!/Disadvantage/.test(r.text), 'at 30 ft the Fire Bolt has no Disadvantage');
  r = await ev(async () => { S.spells = [TT.spell('Sacred Flame')]; return TT.autoTurn([30]); });
  ok(/Sacred Flame → Goblin Warrior/.test(r.text) && /DEX save/.test(r.text), 'a saving-throw cantrip with an empty damage box is cast too (the target saves)');
  r = await ev(async () => { S.spells = [TT.spell('Homebrew Zap', '2d6 Lightning')]; return TT.autoTurn([30]); });
  ok(/Homebrew Zap → Goblin Warrior/.test(r.text), 'a homebrew cantrip with typed damage is still cast');
  r = await ev(async () => { S.spells = [TT.spell('Light'), TT.spell('Unknown Trick')]; return TT.autoTurn([30]); });
  ok(/takes the Dodge action/.test(r.text), 'with no damage cantrip and no weapon the companion still Dodges');

  // ---------- 2. next to a foe ----------
  r = await ev(async () => { S.spells = [TT.spell('Fire Bolt')]; return TT.autoTurn([5]); });
  ok(/Fire Bolt/.test(r.text) && /Disadvantage: ranged attack with an enemy within 5 ft/.test(r.text), 'with only Fire Bolt it shoots anyway, at Disadvantage');
  r = await ev(async () => { S.spells = [TT.spell('Fire Bolt'), TT.spell('Acid Splash')]; return TT.autoTurn([5]); });
  ok(/Acid Splash → Goblin Warrior/.test(r.text) && !/Fire Bolt →/.test(r.text) && /needs no attack roll/.test(r.text), 'next to a foe it uses the saving-throw cantrip instead of Fire Bolt', r.lines[0]);
  r = await ev(async () => { S.spells = [TT.spell('Fire Bolt'), TT.spell('Acid Splash')]; return TT.autoTurn([30]); });
  ok(/Fire Bolt →/.test(r.text) && !/Acid Splash/.test(r.text), 'with no foe within 5 ft it keeps to its first cantrip');
  r = await ev(async () => { S.spells = [TT.spell('Fire Bolt'), TT.spell('Shocking Grasp')]; return TT.autoTurn([40, 5]); });
  ok(/Shocking Grasp → Goblin Warrior 2/.test(r.text) && r.target === 1 && !/Disadvantage: ranged/.test(r.text), 'a melee spell attack on the foe next to it instead of shooting past it', r.lines[0]);
  r = await ev(async () => { S.spells = []; S.weapons = [TT.weapon('Longbow', 'ranged'), TT.weapon('Dagger', 'melee', '1d4')]; return TT.autoTurn([60, 5]); });
  ok(/Dagger → Goblin Warrior 2/.test(r.text) && !/Longbow →/.test(r.text), 'a melee weapon in hand is used on the foe within 5 ft instead of the bow', r.lines[0]);
  r = await ev(async () => { S.weapons = [TT.weapon('Longbow', 'ranged'), TT.weapon('Dagger', 'melee', '1d4')]; return TT.autoTurn([60, 30]); });
  ok(/Longbow → Goblin Warrior(?! 2)/.test(r.text) && !/Dagger/.test(r.text), 'with nobody within 5 ft the bow is used as before');
  r = await ev(async () => { S.weapons = [TT.weapon('Longbow', 'ranged')]; return TT.autoTurn([5]); });
  ok(/Longbow →/.test(r.text) && /Disadvantage/.test(r.text), 'a bow and nothing else: it shoots at Disadvantage');
  r = await ev(async () => { S.weapons = [TT.weapon('Longbow', 'ranged'), TT.weapon('Dagger', 'melee', '1d4')]; return TT.autoTurn([60, 5], { before: es => { es[1].conditions = { stunned: { source: 'test' } }; } }); });
  ok(/Longbow → Goblin Warrior(?! 2)/.test(r.text) && !/Disadvantage: ranged/.test(r.text), 'a Stunned foe within 5 ft is no threat: the bow is used, without Disadvantage');

  // ---------- 3. range ----------
  await ev(() => TT.make('Fig', 'Fighter', 5));
  r = await ev(async () => { S.weapons = [TT.weapon('Longsword', 'melee')]; return TT.autoTurn([20]); });
  ok(/moves 15 ft toward/.test(r.text) && /Longsword →/.test(r.text) && r.dists[0] === 5, 'Auto fighter 20 ft away walks into reach, then attacks', r.dists);
  r = await ev(async () => { S.weapons = [TT.weapon('Longsword', 'melee')]; return TT.autoTurn([90]); });
  ok(!/Longsword →/.test(r.text) && /Dashes toward/.test(r.text) && r.dists[0] === 30 && r.dashes === 1 && !/Action Surge/.test(r.text), '90 ft away: no attack from across the field; it moves, Dashes (60 ft in all) and keeps Action Surge', r.dists);
  r = await ev(async () => { S.weapons = [TT.weapon('Longsword', 'melee')]; return TT.autoTurn([5]); });
  ok((r.text.match(/Longsword →/g) || []).length >= 2 && !/moves/.test(r.text), 'in reach: Extra Attack as before, no movement');
  await ev(() => TT.make('Wiz', 'Wizard', 5));
  r = await ev(async () => { S.spells = [TT.spell('Shocking Grasp'), TT.spell('Fire Bolt')]; return TT.autoTurn([60]); });
  ok(/Fire Bolt →/.test(r.text) && !/Shocking Grasp/.test(r.text), 'a Touch cantrip is not cast at 60 ft when another cantrip reaches');
  r = await ev(async () => { S.spells = [TT.spell('Shocking Grasp')]; return TT.autoTurn([20]); });
  ok(/moves 15 ft/.test(r.text) && /Shocking Grasp →/.test(r.text), 'with only a Touch cantrip it walks up and casts it');
  r = await ev(async () => { S.spells = [TT.spell('Shocking Grasp')]; return TT.autoTurn([90]); });
  ok(!/Shocking Grasp →/.test(r.text) && r.dists[0] === 30, 'too far for a Touch cantrip even with a Dash: it closes in and does not cast', r.dists);

  // ---------- 4. intentions ----------
  const mind = (label, setup) => ev(async (label, setup) => {
    const solo = SoloDM.solo; if (S.combat.active) endCombat(); S.enemies = [];
    activeMember().control = 'player'; P.autoMonsters = false;
    const e = TT.foe(); startCombat(); e.dist = 5; clearTimeout(autoTimer);
    const toFoe = () => { for (let i = 0; i < 6 && (S.combat.order[S.combat.turn] || {}).id !== e.id; i++) { nextTurn(); clearTimeout(autoTimer); } };
    const m = solo.mind(e.id);
    if (setup === 'round3') { m.tag = 'flee'; S.combat.round = 3; toFoe(); autoMonsterTurn(e); }
    if (setup === 'fearless') { e.fearless = true; m.tag = 'flee'; toFoe(); autoMonsterTurn(e); }
    if (setup === 'hand') { m.tag = 'flee'; toFoe(); enemyAttack(e.id, 0); }
    if (setup === 'offTurn') { m.tag = 'flee'; for (let i = 0; i < 6 && !isPlayerTurn(); i++) { nextTurn(); clearTimeout(autoTimer); } enemyAttack(e.id, 0); }
    if (setup === 'sheet') { solo.settings.tactics = 'engine'; m.tag = 'flee'; toFoe(); autoMonsterTurn(e); solo.settings.tactics = 'toolbox'; }
    clearTimeout(autoTimer);
    const res = { tag: (solo.mind(e.id) || {}).tag, gone: !S.enemies.includes(e), attacked: /Scimitar → |Shortbow → /.test([...$('log').children].slice(-6).map(x => x.textContent).join('\n')) };
    if (S.combat.active) endCombat();
    return res;
  }, label, setup);
  r = await mind('a', 'round3'); ok(r.gone && !r.attacked, 'a foe that means to flee and first acts in round 3 flees (it used to attack)', r);
  r = await mind('b', 'fearless'); ok(!r.gone && r.attacked && r.tag === 'attack', 'a fearless foe fights on, and its label changes from Flees to Attacks', r);
  r = await mind('c', 'hand'); ok(!r.gone && r.tag === 'attack', 'an attack rolled by hand on its own turn changes the Flees label to Attacks', r);
  r = await mind('d', 'offTurn'); ok(r.tag === 'flee', 'an attack off its turn (an Opportunity Attack) leaves the intention alone', r);
  r = await mind('e', 'sheet'); ok(r.gone && !r.attacked, 'with the sheet-default tactics a foe that means to flee still flees', r);
  r = await ev(() => { const s = SRDEngine.solo.create ? null : null; return typeof SoloDM.solo.attacked; });
  ok(r === 'function', 'solo.attacked is part of the solo API');

  // ---------- 5. spell names ----------
  r = await ev(() => ({ a: (SRDEngine.findSpell("Evard's Black Tentacles") || {}).name, b: (SRDEngine.findSpell("Rary’s Telepathic Bond") || {}).name, c: (SRDEngine.findSpell("Tasha's Hideous Laughter") || {}).name,
    d: (SRDEngine.findSpell('Black Tentacles') || {}).name, e: SRDEngine.findSpell('No Such Spell'), n: Object.keys(SRDEngine.SPELLS).filter(k => !SRDEngine.SPELLS[k].pack).length, slug: SRDEngine.spellSlug("Hunter's Mark") }));
  ok(r.a === 'Black Tentacles' && r.b === 'Telepathic Bond' && r.c === 'Hideous Laughter', "the Player's Handbook names find the SRD spells", r);
  ok(r.d === 'Black Tentacles' && r.e === null && r.n === 339 && r.slug === 'hunters-mark', 'SRD names, unknown names and the count of SRD spells are as before', r);
  r = await ev(() => { const i = Spells.info({ name: "Tasha's Hideous Laughter", level: '1' }); return { known: i.known, save: i.save }; });
  ok(r.known && r.save === 'wis', "a spell typed under its Player's Handbook name casts as the SRD spell", r);
  const subs = await ev(() => Object.keys(SRDEngine.ALWAYS_PREPARED || {}));
  const always = (cls, sub, lvl) => ev(async (cls, sub, lvl) => { applyCharData({ ...TT.hero('Caster', cls, lvl), subClass: sub, spellAbility: 'cha' }); const t = TT.answer(); await Promise.race([syncFeatures(), wait(8000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); if (window.Builder && Builder.syncAlways) Builder.syncAlways(); return S.spells.filter(s => s.always).map(s => s.name); }, cls, sub, lvl);
  const goo = subs.find(s => /Great Old One/.test(s)), ab = subs.find(s => /Aberrant/.test(s));
  if (goo && ab) {
    r = await always('Warlock', goo, 9);
    ok(r.includes('Hideous Laughter'), `${goo}: Tasha's Hideous Laughter is always prepared (as Hideous Laughter)`, r);
    r = await always('Sorcerer', ab, 9);
    ok(r.includes('Black Tentacles') && r.includes('Telepathic Bond'), `${ab}: Evard's Black Tentacles and Rary's Telepathic Bond are always prepared`, r);
  } else console.log('SKIP  the private PHB pack is not loaded: always-prepared names not checked');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
