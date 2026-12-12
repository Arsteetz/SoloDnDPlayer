// Audit batch 10: eight spells that left part of their work to the player (js/spellcast.js, js/spellrules.js, engine/spells.js, two packs).
// Vampiric Touch heals; Conjure Fey frightens until your next turn; Grave Grasp restrains; Stygian Blast heals Undead; Bestow Curse's
// four curses; Antipathy/Sympathy's condition; Create Monstrosity's Charmed; Arcane Hand's push, grapple and crush.
//   node tests/batch10-spells.test.js [path to SoloPlay]
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
let fails = 0, n = 0; const ok = (c, m, x) => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== undefined && !c ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
(async () => {
  const puppeteer = require('puppeteer-core'), settled = require('./settled');
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'], headless: 'new' });
  const errs = []; const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const run = (f, ...a) => p.evaluate(f, ...a);
  await run(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = { version: 3, name: 'Ilsa', level: '17', appliedLevel: 17, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '90', maxHp: '90', ac: '15', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 8, dex: 14, con: 14, int: 20, wis: 12, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] };
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    if (S.combat.active) endCombat(); S.enemies = []; applyCharData(hero); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    $('spellAbility').value = 'int'; S.spells = []; let id = 7000; TT.ids = {}; TT.missing = [];
    ['Vampiric Touch', 'Conjure Fey', 'Grave Grasp', 'Stygian Blast', 'Bestow Curse', 'Antipathy/Sympathy', 'Create Monstrosity', 'Arcane Hand', 'Fire Bolt', 'Fireball', 'Magic Missile'].forEach(nm => {
      const d = SRDEngine.SPELLS[SRDEngine.spellSlug(nm)]; if (!d) { TT.missing.push(nm); return; } S.spells.push({ id: ++id, name: nm, level: String(d.level), prepared: true, slug: SRDEngine.spellSlug(nm) }); TT.ids[nm] = id; });
    TT.reslots = () => { for (let l = 1; l <= 9; l++) S.spellSlots[l] = { max: 9, used: 0 }; };
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };      // 0.01: a 1 on the d20, 0.6: a 13, 0.99: a 20
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.fight = (hp, names = ['Ogre', 'Ogre'], start = true) => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; S.concentration = null; S.effects = [];
      names.forEach(nm => { $('newEnemyName').value = nm; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.maxHp = hp; e.hp = hp; e.fearless = true; e.dist = 5; });
      if (start) { startCombat(); clearTimeout(autoTimer); TT.toMe(); } TT.reslots(); TT.fresh(); return S.enemies; };
    TT.toMe = () => { for (let k = 0; k < 8 && String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId); k++) { nextTurn(); clearTimeout(autoTimer); } };
    TT.round = () => { nextTurn(); clearTimeout(autoTimer); TT.toMe(); TT.fresh(); };      // around to the caster's next turn
    TT.fresh = () => { if (window.Battle && Battle.turn) Object.assign(Battle.turn(), { action: false, bonus: false, slotSpell: false }); TT.reslots(); };
    TT.extra = name => (window.FX && FX.extraActions ? FX.extraActions() : []).find(x => x.name === name);
    TT.pick = label => { const bt = [...document.querySelectorAll('#modalContent button.modal-choice-btn')].find(x => x.textContent.includes(label)); if (bt && $('modalOverlay').style.display === 'flex') { bt.click(); return true; } return false; };
    TT.hp = v => { if (v !== undefined) { $('charHP').value = String(v); } return parseInt($('charHP').value) || 0; };
    TT.fx = (e, nm) => (e.effects || []).find(x => x.name === nm);
  });
  let r = await run(() => TT.missing);
  ok(!r.length, 'the eight spells and the helpers are in the spell list (packs loaded)', r);

  // Vampiric Touch: half the Necrotic damage dealt comes back; the attack again as a Magic action
  r = await run(() => { const [o] = TT.fight(300); TT.hp(40); const m = TT.mark(); TT.rig(0.6); castSpell(TT.ids['Vampiric Touch'], { targets: [o.id] }); const dealt = 300 - o.hp, hp1 = TT.hp(), act = Battle.turn().action;
    TT.round(); TT.rig(0.6); const bar = (SRDEngine.SPELLS['vampiric-touch'] || {}).repeat; castSpell(TT.ids['Vampiric Touch'], { repeat: true, targets: [o.id] }); const d2 = 300 - o.hp - dealt, hp2 = TT.hp(), act2 = Battle.turn().action, slots = S.spellSlots[3].used;
    TT.rig(0.01); TT.round(); const hp3 = TT.hp(); castSpell(TT.ids['Vampiric Touch'], { repeat: true, targets: [o.id] }); TT.rig(null); return { dealt, hp1, act, bar, d2, hp2, act2, slots, hp3, hp4: TT.hp(), log: TT.log(m) }; });
  ok(r.dealt > 0 && r.hp1 === 40 + Math.floor(r.dealt / 2) && /regains \d+ HP \(half of the \d+ Necrotic/.test(r.log.replace(/\*/g, '')), 'Vampiric Touch: a hit heals the caster for half the Necrotic damage dealt', r);
  ok(r.bar === 'action' && r.d2 > 0 && r.hp2 === r.hp1 + Math.floor(r.d2 / 2) && r.act2 && r.slots === 0, 'Vampiric Touch: the attack again on a later turn is a Magic action with no slot, and heals too', r);
  ok(r.hp4 === r.hp3, 'Vampiric Touch: a miss heals nothing', r);
  r = await run(() => { const [o] = TT.fight(300); o.immune = 'Necrotic'; o.dmgImmune = ['necrotic']; TT.hp(40); TT.rig(0.6); const m = TT.mark(); castSpell(TT.ids['Vampiric Touch'], { targets: [o.id] }); TT.rig(null); return { hp: TT.hp(), foe: o.hp, log: TT.log(m).slice(-300) }; });
  ok(r.foe < 300 ? r.hp > 40 : r.hp === 40, 'Vampiric Touch: the healing follows the damage the foe really took', r);

  // Conjure Fey: Frightened until the start of your next turn; the Bonus Action attack on later turns
  r = await run(() => { const [o] = TT.fight(300); TT.rig(0.6); castSpell(TT.ids['Conjure Fey'], { targets: [o.id] }); const c1 = JSON.stringify(o.conditions.frightened || null), hp1 = o.hp;
    TT.round(); const c2 = !!(o.conditions || {}).frightened, conc = (S.concentration || {}).spell; castSpell(TT.ids['Conjure Fey'], { repeat: true, targets: [o.id] }); const c3 = !!(o.conditions || {}).frightened, bonus = Battle.turn().bonus, hp2 = o.hp;
    endCombat(); TT.rig(null); return { c1, hp1, c2, conc, c3, bonus, hp2, c4: !!(o.conditions || {}).frightened }; });
  ok(r.hp1 < 300 && /"turn":true/.test(r.c1), 'Conjure Fey: a hit deals its damage and the target is Frightened', r);
  ok(!r.c2 && r.conc === 'Conjure Fey', 'Conjure Fey: the Frightened condition ends at the start of your next turn, the spell goes on', r);
  ok(r.c3 && r.bonus && r.hp2 < r.hp1 && !r.c4, 'Conjure Fey: the Bonus Action attack on a later turn frightens again; the mark does not outlast the fight', r);
  r = await run(() => { const [o] = TT.fight(300); setEnemyCondition(o.id, 'frightened', true, 'manual'); TT.rig(0.6); castSpell(TT.ids['Conjure Fey'], { targets: [o.id] }); TT.rig(null); TT.round(); return !!(o.conditions || {}).frightened; });
  ok(r, 'Conjure Fey: a Frightened condition from something else is not cut short');

  // Grave Grasp (pack): Restrained on a hit, though it deals no damage; it ends with the Concentration
  r = await run(() => { const [o, o2] = TT.fight(300); TT.rig(0.6); castSpell(TT.ids['Grave Grasp'], { targets: [o.id] }); const on = !!(o.conditions || {}).restrained, conds = ((S.concentration || {}).conds || []).length;
    Spells.endConcentration('test'); const off = !(o.conditions || {}).restrained; TT.fresh(); TT.rig(0.01); castSpell(TT.ids['Grave Grasp'], { targets: [o2.id] }); TT.rig(null); return { on, conds, off, miss: !!(o2.conditions || {}).restrained, hp: o.hp }; });
  ok(r.on && r.conds === 1 && r.hp === 300, 'Grave Grasp: a hit restrains the target', r);
  ok(r.off && !r.miss, 'Grave Grasp: it ends with the Concentration, and a miss restrains nobody', r);

  // Stygian Blast (pack): an Undead makes no save and regains 3d8; the others save
  r = await run(() => { const es = TT.fight(300, ['Ogre', 'Zombie']); const [o, z] = es; z.maxHp = 300; z.hp = 100; TT.rig(0.01); const m = TT.mark(); castSpell(TT.ids['Stygian Blast'], { targets: [o.id, z.id] }); TT.rig(null);
    return { ogre: o.hp, zombie: z.hp, log: TT.log(m) }; });
  ok(r.ogre < 300 && r.zombie > 100 && r.zombie <= 124 && /Zombie is Undead: no save, it regains/.test(r.log.replace(/\*/g, '')) && !/Zombie CON save/.test(r.log), 'Stygian Blast: the Undead regains 3d8 Hit Points, the Ogre saves and takes the damage', r);

  // Bestow Curse: the curse is asked after a failed save
  r = await run(() => { const [o] = TT.fight(900); TT.rig(0.01); castSpell(TT.ids['Bestow Curse'], { targets: [o.id] }); const asked = TT.pick('Extra damage'); const fx = TT.fx(o, 'Bestow Curse'); TT.fresh();
    let m = TT.mark(); TT.rig(0.6); castSpell(TT.ids['Fire Bolt'], { targets: [o.id] }); const bolt = TT.log(m); TT.fresh();
    m = TT.mark(); castSpell(TT.ids['Fireball'], { targets: [o.id] }); const ball = TT.log(m); const conc = (S.concentration || {}).spell; TT.fresh();
    m = TT.mark(); castSpell(TT.ids['Magic Missile'], { targets: [o.id] }); const darts = TT.log(m); TT.rig(null);
    Spells.endConcentration('test'); return { asked, fx: fx && fx.mods, conc, bolt: /Necrotic \(Bestow Curse\)/.test(bolt), ball: /Necrotic \(Bestow Curse\)/.test(ball), darts: (darts.match(/Necrotic \(Bestow Curse\)/g) || []).length, gone: !TT.fx(o, 'Bestow Curse'), ballLog: ball }; });
  ok(r.asked && r.fx && r.fx.targetDamageDice === '1d8' && r.conc === 'Bestow Curse', 'Bestow Curse: the curse is asked; the extra damage one marks the target while you concentrate', r);
  ok(r.bolt && r.ball && r.darts === 1, 'Bestow Curse: +1d8 Necrotic with a spell attack, a save spell and Magic Missile (once a target)', r);
  ok(r.gone, 'Bestow Curse: it ends with the Concentration', r);
  r = await run(() => { const [o] = TT.fight(900); TT.rig(0.01); castSpell(TT.ids['Bestow Curse'], { targets: [o.id] }); TT.pick('attack rolls against you'); const dis = (FX.defenseReasons(o).dis || []).includes('Bestow Curse'); Spells.endConcentration('test');
    const dis2 = (FX.defenseReasons(o).dis || []).includes('Bestow Curse'); TT.fresh(); castSpell(TT.ids['Bestow Curse'], { targets: [o.id] }); const a = TT.pick('one ability'), b2 = TT.pick('Wisdom'); const fx = TT.fx(o, 'Bestow Curse');
    const why = Spells.failChance(o, 'wis').why; TT.rig(null); return { dis, dis2, a, b2, mods: fx && fx.mods, why }; });
  ok(r.dis && !r.dis2, 'Bestow Curse: Disadvantage on its attack rolls against the caster, gone with the spell', r);
  ok(r.a && r.b2 && r.mods && (r.mods.disSaves || [])[0] === 'wis' && /Disadvantage: Bestow Curse/.test(r.why || ''), 'Bestow Curse: Disadvantage on saves with the chosen ability', r);
  r = await run(() => { const [o, o2] = TT.fight(900); TT.rig(0.01); castSpell(TT.ids['Bestow Curse'], { targets: [o.id], slot: 5 }); TT.pick('Extra damage'); const conc = S.concentration, fx = TT.fx(o, 'Bestow Curse'); TT.fresh();
    TT.rig(0.99); o2.saveBonuses = { wis: 10 }; castSpell(TT.ids['Bestow Curse'], { targets: [o2.id] }); const open = $('modalOverlay').style.display === 'flex' ? $('modalContent').textContent.slice(0, 200) : ''; TT.rig(null); return { conc, fx: !!fx, fxConc: fx && fx.conc, used5: 1, open, saved: !TT.fx(o2, 'Bestow Curse'), conc2: S.concentration && S.concentration.spell }; });
  ok(!r.conc && r.fx && r.fxConc === false, 'Bestow Curse: a level 5 slot needs no Concentration', r);
  ok(!r.open && r.saved && r.conc2 === 'Bestow Curse', 'Bestow Curse: a successful save: no curse and no question; Concentration starts all the same (tests/eyebite-conc.test.js)', r);

  // Antipathy/Sympathy: 1 hour to cast, so outside a fight; which one is asked, then the saves
  r = await run(() => { const es = TT.fight(300); const inFight = castSpell(TT.ids['Antipathy/Sympathy'], { targets: [es[0].id] }); const [o, o2] = TT.fight(300, ['Ogre', 'Ogre'], false);
    TT.rig(0.01); const m = TT.mark(); castSpell(TT.ids['Antipathy/Sympathy'], { targets: [o.id, o2.id] }); const asked = TT.pick('Sympathy'); TT.rig(null);
    return { inFight, asked, charmed: [o, o2].map(e => !!(e.conditions || {}).charmed), fright: !!(o.conditions || {}).frightened, used: S.spellSlots[8].used, log: TT.log(m) }; });
  ok(r.inFight === false && r.asked && r.charmed.every(Boolean) && !r.fright && r.used === 1 && /WIS save/.test(r.log), 'Antipathy/Sympathy: Sympathy charms the creatures that fail the save (not in a fight: 1 hour to cast)', r);
  r = await run(() => { const [o] = TT.fight(300, ['Ogre'], false); TT.rig(0.01); castSpell(TT.ids['Antipathy/Sympathy'], { targets: [o.id] }); const asked = TT.pick('Antipathy'); TT.rig(null); return { asked, c: Object.keys(o.conditions || {}) }; });
  ok(r.asked && r.c.includes('frightened') && !r.c.includes('charmed'), 'Antipathy/Sympathy: Antipathy frightens', r);

  // Create Monstrosity (pack): two Beasts that fail are Charmed for 1d6 + 1 days
  r = await run(() => { const [o, o2] = TT.fight(300, ['Wolf', 'Wolf'], false); S.inventory = (S.inventory || []); TT.rig(0.01); const m = TT.mark(); const res = castSpell(TT.ids['Create Monstrosity'], { targets: [o.id, o2.id] }); TT.rig(null);
    return { res, charmed: [o, o2].map(e => !!(e.conditions || {}).charmed), log: TT.log(m) }; });
  ok(r.res === false ? /can't cast Create Monstrosity/.test(r.log) : r.charmed.every(Boolean) && /Charmed by Ilsa for .* days/.test(r.log.replace(/\*/g, '')), 'Create Monstrosity: the Beasts that fail merge, Charmed for the rolled days (or the cast is refused for its material)', r);

  // Arcane Hand: the Clenched Fist when cast and again; Forceful Hand, Grasping Hand and the crush are Bonus Action buttons
  r = await run(() => { const [o] = TT.fight(900); S.targetId = o.id; TT.rig(0.6); let m = TT.mark(); castSpell(TT.ids['Arcane Hand'], { targets: [o.id], slot: 6 }); const cast = TT.log(m), hp1 = o.hp; TT.fresh();
    const names = ['Arcane Hand: Forceful Hand', 'Arcane Hand: Grasping Hand', 'Arcane Hand: Crush'].map(nm => !!TT.extra(nm));
    TT.rig(0.01); m = TT.mark(); Battle.extra(TT.extra('Arcane Hand: Forceful Hand').id); const push = TT.log(m), bonus = Battle.turn().bonus; TT.fresh();
    Battle.extra(TT.extra('Arcane Hand: Grasping Hand').id); const held = JSON.stringify((o.conditions || {}).grappled || null), bonus2 = Battle.turn().bonus; TT.fresh();
    const names2 = ['Arcane Hand: Grasping Hand', 'Arcane Hand: Crush'].map(nm => !!TT.extra(nm)); const tip = (TT.extra('Arcane Hand: Crush') || {}).text;
    TT.rig(0.6); Battle.extra(TT.extra('Arcane Hand: Crush').id); const hp2 = o.hp; TT.round();
    castSpell(TT.ids['Arcane Hand'], { repeat: true, targets: [o.id] }); const hp3 = o.hp, bonus3 = Battle.turn().bonus; TT.rig(null);
    Spells.endConcentration('test'); return { cast, hp1, names, push, bonus, held, bonus2, names2, tip, hp2, hp3, bonus3, free: !(o.conditions || {}).grappled, after: !!TT.extra('Arcane Hand: Forceful Hand') }; });
  ok(r.hp1 < 900 && /7d8/.test(r.cast), 'Arcane Hand: the Clenched Fist hits when cast, 2d8 more with a level 6 slot', r.cast);
  ok(r.names[0] && r.names[1] && !r.names[2] && /STR save/.test(r.push) && /pushed up to 30 feet/.test(r.push.replace(/\*/g, '')) && r.bonus, 'Arcane Hand: Forceful Hand is a Bonus Action: a Strength save or pushed 5 + 5 × the spellcasting modifier feet', r);
  ok(/"hand":true/.test(r.held) && r.bonus2 && !r.names2[0] && r.names2[1] && /6d6\+5/.test(r.tip || ''), 'Arcane Hand: Grasping Hand grapples on a failed Dexterity save; the crush button follows (4d6 + 2d6 for the slot + modifier)', r);
  ok(r.hp2 < r.hp1 && r.hp3 < r.hp2 && r.bonus3, 'Arcane Hand: the crush deals its damage, and the fist attacks again with a Bonus Action on a later turn', r);
  ok(r.free && !r.after, 'Arcane Hand: the grapple and the buttons end with the Concentration', r);

  ok(!errs.length, 'no page errors', errs.join('\n'));
  await b.close();
  console.log(`${n - fails}/${n} passed`); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL TEST CRASHED', e); process.exit(1); });
