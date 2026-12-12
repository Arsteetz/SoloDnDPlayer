// A hero's Dodge at Speed 0, a Restrained foe's Dexterity saves, the save against a Grapple or Shove, Blur and Holy Aura on a
// held creature, a feature's save on a foe (js/features-ui.js advExtra, defenseReasons, enemySave; js/spellcast.js enemySave,
// saveDice; js/grapple.js save; engine/rules.js d20Modifiers).
// Run: node tests/held-saves-dodge.test.js [folder of another copy of the app]
//   1. a hero's Dodge gives nothing while the hero is held at Speed 0 or Incapacitated; it works again after
//   2. a Restrained foe rolls Dexterity saves with Disadvantage (not its other saves)
//   3. the save against a Grapple or Shove counts the foe's Dodge, Restrained, Enlarge and Bane
//   4. Blur and Holy Aura keep protecting a held creature; only a Dodge is lost
//   5. a feature's save on a foe (Breath Weapon) counts its other effects, Bane's dice and cover
const settled = require('./settled');
const puppeteer = require('puppeteer-core');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[0].click();
    }, 5);
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    applyCharData({ version: 3, name: 'Bram', level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dragonborn', hp: '900', maxHp: '900', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [{ id: 'w1', name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }], trackers: [] });
    await TT.run(() => syncFeatures()); saveNow(); TT.bram = P.activeId;
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 300; e.fearless = true; return e; };
    TT.rnd = Math.random; TT.dice = v => { Math.random = v === null ? TT.rnd : () => v; };
    TT.turnOf = id => { for (let k = 0; k < 20 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    // a new fight with one foe 5 ft away, on Bram's turn
    TT.fight = name => {
      if (S.combat.active) endCombat(); S.enemies = []; S.conditions = {}; P.autoMonsters = false;
      const e = TT.foe(name || 'Goblin Warrior'); e.dist = 5; startCombat(); clearTimeout(autoTimer);
      TT.turnOf(TT.bram); S.targetId = e.id; e.dist = 5; Object.assign(Battle.turn(), { action: false, bonus: false, attacks: 0, move: 0 });
      return e;
    };
    TT.save = (e, abil) => { TT.dice(0.5); try { return Spells.enemySave(e, abil, 10, 'damage', false).line; } finally { TT.dice(null); } };
    // Bram's Dodge as the rules read it: what a foe's attack on him gets, and his Dexterity save
    TT.dodge = e => `${FX.defenseReasons(e).dis.includes('you are Dodging') ? 'dis' : 'normal'}|${FX.advExtra('save_dex').includes('Dodge') ? 'adv' : 'normal'}`;
    // the save line of a Grapple (or Shove) on e
    TT.grab = async (e, kind) => {
      delete (e.conditions || {}).grappled; Object.assign(Battle.turn(), { action: false, attacks: 0 }); const m0 = TT.mark(); TT.dice(0.5);
      try { await TT.run(async () => { Grapple.attempt(kind || 'grapple', e, { auto: true }); await settled(); }); } finally { TT.dice(null); } clearTimeout(autoTimer);
      delete (e.conditions || {}).grappled; delete (e.conditions || {}).prone;
      return (TT.log(m0).split('\n').find(l => /save:/.test(l)) || TT.log(m0)).slice(0, 170);
    };
    TT.breath = async e => {
      const card = S.trackers.find(t => t.name === 'Breath Weapon'); card.used = 0; S.targetId = e.id; Object.assign(Battle.turn(), { action: false, attacks: 0 });
      const m0 = TT.mark(); TT.dice(0.5); try { useFeature(card.id); await settled(); } finally { TT.dice(null); } clearTimeout(autoTimer);
      return (TT.log(m0).split('\n').find(l => /DEX save DC/.test(l)) || TT.log(m0)).slice(0, 190);
    };
  });
  const two = s => /d20\[\d+,\d+\]/.test(s);          // two d20s were rolled

  // ---------- 1. a hero's Dodge ----------
  let r = await ev(() => {
    const e = TT.fight(), out = {}; S.fx.dodging = true;
    out.free = TT.dodge(e);
    S.conditions.grappled = { source: e.id }; out.held = TT.dodge(e); delete S.conditions.grappled;
    S.conditions.restrained = true; out.restrained = TT.dodge(e); delete S.conditions.restrained;
    S.conditions.stunned = true; out.stunned = TT.dodge(e); delete S.conditions.stunned;
    $('charSpeed').value = '0'; out.zero = TT.dodge(e); $('charSpeed').value = '0ft, fly 40'; out.flyer = TT.dodge(e); $('charSpeed').value = '30';
    out.again = TT.dodge(e);
    S.fx.dodging = false; out.off = TT.dodge(e);
    return out;
  });
  ok(r.free === 'dis|adv' && r.again === 'dis|adv', 'a Dodging hero: attacks against him have Disadvantage and he has Advantage on Dexterity saves (as before)', [r.free, r.again]);
  ok(r.held === 'normal|normal' && r.restrained === 'normal|normal', 'held or Restrained (Speed 0), his Dodge gives nothing', [r.held, r.restrained]);
  ok(r.stunned === 'normal|normal', 'nor while he is Incapacitated (the save too)', r.stunned);
  ok(r.zero === 'normal|normal' && r.flyer === 'dis|adv', 'nor with a Speed typed as 0; a form that flies keeps it', [r.zero, r.flyer]);
  ok(r.off === 'normal|normal', 'a hero who is not Dodging gets nothing (as before)', r.off);

  // ---------- 2. a Restrained foe's saves ----------
  r = await ev(() => {
    const e = TT.fight(), out = {};
    out.plain = [TT.save(e, 'dex'), TT.save(e, 'str')];
    e.conditions = { restrained: true }; out.dex = TT.save(e, 'dex'); out.str = TT.save(e, 'str'); out.con = TT.save(e, 'con');
    e.effects = [{ name: 'Haste', mods: { advSaves: ['dex'] } }]; out.cancel = TT.save(e, 'dex');
    e.effects = []; foeDodge(e); out.dodge = TT.save(e, 'dex');       // Restrained is Speed 0: the Dodge is lost, the Disadvantage stays
    e.conditions = {}; out.after = TT.save(e, 'dex');
    return out;
  });
  ok(!two(r.plain[0]) && !two(r.plain[1]), 'a free foe saves with one d20 (as before)', r.plain);
  ok(two(r.dex) && /Disadvantage: Restrained/.test(r.dex), 'a Restrained foe rolls a Dexterity save with Disadvantage', r.dex);
  ok(!two(r.str) && !two(r.con), 'not its Strength or Constitution save', [r.str, r.con]);
  ok(/cancel out/.test(r.cancel), 'Advantage from an effect (Haste) cancels it', r.cancel);
  ok(/Disadvantage: Restrained/.test(r.dodge) && /Advantage: Dodge/.test(r.after), 'its Dodge does not (lost at Speed 0); free again, the Dodge gives Advantage', [r.dodge, r.after]);

  // ---------- 3. Grapple and Shove ----------
  r = await ev(async () => {
    const out = {}; let e = TT.fight();                      // Goblin Warrior: Dexterity is its better save
    out.plain = await TT.grab(e);
    foeDodge(e); out.dodge = await TT.grab(e); out.shove = await TT.grab(e, 'shove'); foeDodgeEnd(e);
    e.conditions = { restrained: true }; out.restrained = await TT.grab(e); e.conditions = {};
    e.effects = [{ name: 'Bane', mods: { saveBonusDice: '-1d4' } }]; out.bane = await TT.grab(e); e.effects = [];
    e.conditions = { stunned: true }; out.auto = await TT.grab(e); e.conditions = {};
    e = TT.fight('Ogre');                                    // Strength is its better save
    out.ogre = await TT.grab(e);
    e.effects = [{ name: 'Enlarge/Reduce', mods: { advSaves: ['str'] } }]; out.enlarged = await TT.grab(e);
    e.effects = [{ name: 'Enlarge/Reduce', mods: { disSaves: ['str'] } }]; out.reduced = await TT.grab(e);
    return out;
  });
  ok(/DEX save: d20\(\d+\)/.test(r.plain) && /STR save: d20\(\d+\)/.test(r.ogre), 'a Grapple on a foe with nothing on it: one d20, its better save (as before)', [r.plain, r.ogre]);
  ok(two(r.dodge) && /Advantage: Dodge/.test(r.dodge) && two(r.shove) && /Advantage: Dodge/.test(r.shove), 'a Dodging foe saves against a Grapple and a Shove with Advantage', [r.dodge, r.shove]);
  ok(/STR save: d20\(\d+\)/.test(r.restrained), 'a Restrained Goblin takes the Strength save: its Dexterity save with Disadvantage is the worse one (tests/save-odds-grapple.test.js)', r.restrained);
  ok(/1d4\[\d\] \(Bane\)/.test(r.bane), "Bane's die comes off the save", r.bane);
  ok(/automatic failure/.test(r.auto), 'a Stunned foe fails automatically (as before)', r.auto);
  ok(two(r.enlarged) && /Advantage: Enlarge/.test(r.enlarged) && two(r.reduced) && /Disadvantage: Enlarge/.test(r.reduced), 'an Enlarged foe has Advantage on the Strength save, a Reduced one Disadvantage', [r.enlarged, r.reduced]);

  // ---------- 4. Blur and Holy Aura on a held creature ----------
  r = await ev(() => {
    const R = SRDEngine.rules, held = { grappled: { source: 'x' } };
    const atk = (name, conditions) => { const m = R.d20Modifiers('attack', { id: 'a' }, { target: { id: 't', conditions, effects: [{ name, mods: { name, attackersDis: true } }] } }); return m.dis.join(); };
    const sv = (name, conditions, ability) => R.d20Modifiers('save', { id: 't', conditions, effects: [{ name, mods: { name, advSaves: ['str', 'dex', 'con', 'int', 'wis', 'cha'] } }] }, { ability }).adv.join();
    const out = { blur: [atk('Blur', {}), atk('Blur', held), atk('Blur', { incapacitated: true })], aura: [sv('Holy Aura', {}, 'wis'), sv('Holy Aura', held, 'wis'), sv('Holy Aura', { incapacitated: true }, 'con')],
      dodge: [atk('Dodge', {}), atk('Dodge', held), atk('dodging', held), atk('Dodge', { incapacitated: true }), sv('dodging', {}, 'dex'), sv('dodging', held, 'dex')] };
    // on the sheet: Blur on Bram, held by the foe that attacks him
    const e = TT.fight(); S.effects = [{ name: 'Blur', mods: { attackersDis: true } }]; S.conditions.grappled = { source: e.id };
    out.sheet = R.d20Modifiers('attack', { id: e.id, conditions: {}, effects: [] }, { target: { id: P.activeId, conditions: rulesConds(S.conditions), effects: effectsForRules(S.effects) } }).dis.join();
    S.effects = []; S.conditions = {};
    return out;
  });
  ok(r.blur.every(x => x === 'target Blur') && r.sheet === 'target Blur', 'Blur: attacks have Disadvantage against a free, a held and an Incapacitated creature', [r.blur, r.sheet]);
  ok(r.aura.every(x => x === 'Holy Aura'), 'Holy Aura: Advantage on saves, held or Incapacitated too', r.aura);
  ok(r.dodge.join('|') === 'target Dodge||||dodging|', 'a Dodge is still lost when held or Incapacitated', r.dodge);

  // ---------- 5. a feature's save on a foe ----------
  r = await ev(async () => {
    const e = TT.fight(), out = {};
    out.plain = await TT.breath(e);
    e.effects = [{ name: 'Haste', mods: { advSaves: ['dex'] } }]; out.haste = await TT.breath(e);
    e.effects = [{ name: 'Slowed', mods: { disSaves: ['dex'] } }]; out.dis = await TT.breath(e);
    e.effects = [{ name: 'Bane', mods: { saveBonusDice: '-1d4' } }]; out.bane = await TT.breath(e); e.effects = [];
    e.conditions = { restrained: true }; out.restrained = await TT.breath(e); e.conditions = {};
    Terrain.setCover(e, 'half'); out.cover = await TT.breath(e); Terrain.setCover(e, '');
    return out;
  });
  ok(/d20\(\d+\) \+2 = 13:/.test(r.plain), 'Breath Weapon on a foe with nothing on it: one d20 and its bonus (as before)', r.plain);
  ok(two(r.haste) && /Advantage: Haste/.test(r.haste) && two(r.dis) && /Disadvantage: Slowed/.test(r.dis), "an effect's Advantage or Disadvantage on Dexterity saves counts", [r.haste, r.dis]);
  ok(/1d4\[\d\] \(Bane\)/.test(r.bane), "Bane's die comes off it", r.bane);
  ok(two(r.restrained) && /Disadvantage: restrained/i.test(r.restrained), 'a Restrained foe has Disadvantage (as before), and the log says why', r.restrained);
  ok(/\+4 \(cover \+2\) = 15/.test(r.cover), 'Half Cover adds 2 to the Dexterity save', r.cover);

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'all passed'); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
