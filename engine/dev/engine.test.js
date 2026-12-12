// Run from the SoloPlay folder: node engine/dev/engine.test.js  (loads the engine like the browser does)
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..');
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.message); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const must = r => { if (!r.ok) throw new Error(r.error); return r; };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };

const hero = { name: 'Tara', level: 3, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true }, skills: { athletics: true, perception: true }, expertise: { athletics: true }, ac: 16, hp: 28, maxHp: 28, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }, { name: 'Longbow', ability: 'dex', dmgDice: '1d8', dmgType: 'Piercing', isProf: true }] };

t('dice parse and seeded determinism', () => {
  const a = E.createRng('x'), b = E.createRng('x');
  const r1 = E.dice.roll(a, '4d6kh3+2'), r2 = E.dice.roll(b, '4d6kh3+2');
  eq(r1.total, r2.total); ok(r1.total >= 5 && r1.total <= 20);
  eq(E.dice.average('2d6+3'), 10);
  ok(E.dice.roll(a, '2d6', { crit: true }).rolls[0].results.length === 4, 'crit doubles dice');
  let threw = false; try { E.dice.parse('2d6+banana'); } catch { threw = true; } ok(threw);
});
t('dice distribution sane', () => { const r = E.createRng(1); let s = 0; for (let i = 0; i < 20000; i++) s += r.die(20); const m = s / 20000; ok(m > 10.3 && m < 10.7, 'mean ' + m); });
t('monsters loaded', () => {
  ok(Object.keys(E.MONSTERS).length >= 320);
  const g = E.MONSTERS['goblin-warrior']; eq([g.ac, g.hp, g.cr], [15, 10, '1/4']);
  eq(E.MONSTERS['adult-red-dragon'].actions.map(a => a.name), ['Multiattack', 'Rend', 'Fire Breath', 'Spellcasting']);
  ok(E.findMonsters('wolf').some(m => m.slug === 'wolf'));
  ok(E.findMonsters('', { maxCR: 0.25 }).every(m => E.rules.crValue(m.cr) <= 0.25));
});
t('character conversion', () => {
  const c = E.creatureFromCharacter(hero);
  eq(c.pb, 2); eq(E.rules.saveBonus(c, 'str'), 5); eq(E.rules.saveBonus(c, 'dex'), 2);
  eq(E.rules.checkBonus(c, null, 'athletics'), 7, 'expertise'); eq(E.rules.checkBonus(c, null, 'perception'), 3);
  eq(c.attacks[0].toHit, 5); eq(c.attacks[0].damage[0].dice, '1d8+3'); eq(c.attacks[1].kind, 'ranged');
});
t('advantage/disadvantage rules', () => {
  const R = E.rules, a = E.makeCreature({}), tg = E.makeCreature({ id: 't' });
  eq(R.d20Modifiers('attack', a, { target: { ...tg, conditions: { prone: {} } }, within5: true }).mode, 'adv');
  eq(R.d20Modifiers('attack', a, { target: { ...tg, conditions: { prone: {} } }, ranged: true }).mode, 'dis');
  eq(R.d20Modifiers('attack', { ...a, conditions: { poisoned: {} } }, { target: { ...tg, conditions: { restrained: {} } } }).mode, 'normal', 'cancel');
  eq(R.d20Modifiers('save', { ...a, conditions: { stunned: {} } }, { ability: 'dex' }).autoFail !== null, true);
  eq(R.d20Modifiers('save', { ...a, conditions: { unconscious: {} } }, { ability: 'wis' }).autoFail, null);
  ok(R.d20Modifiers('attack', a, { target: { ...tg, conditions: { paralyzed: {} } }, within5: true }).autoCrit);
  eq(R.d20Modifiers('check', { ...a, exhaustion: 2 }, {}).penalty, 4);
  eq(R.d20Modifiers('initiative', { ...a, conditions: { poisoned: {} } }, {}).mode, 'dis');
  ok(R.hasCond({ conditions: { unconscious: {} } }, 'prone'));
});
t('damage adjust', () => {
  const c = E.makeCreature({ resist: ['fire'], vuln: ['cold'], immune: ['poison'] });
  eq(E.rules.adjustDamage(c, 11, 'fire').amount, 5); eq(E.rules.adjustDamage(c, 11, 'cold').amount, 22); eq(E.rules.adjustDamage(c, 11, 'poison').amount, 0);
});
t('full combat flow', () => {
  const g = E.createGame({ seed: 'test-1' });
  ok(g.dispatch({ type: 'addCharacter', character: hero }).ok);
  const sp = g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 }); ok(sp.ok, sp.error);
  eq(g.creatures().map(c => c.id), ['pc-1', 'goblin-warrior-1', 'goblin-warrior-2']);
  ok(g.dispatch({ type: 'startCombat' }).ok);
  let guard = 0;
  while (g.getState().combat.active && guard++ < 200) {
    const cur = g.current();
    if (cur.kind === 'pc') {
      if (cur.hp <= 0 && cur.stable) {} else if (cur.hp <= 0) { const r = g.dispatch({ type: 'deathSave', actor: cur.id }); ok(r.ok, r.error); }
      else { const foe = g.creatures().find(c => c.side === 'enemy' && !c.dead); if (!foe) { g.dispatch({ type: 'endCombat' }); break; } const r = g.dispatch({ type: 'attack', actor: cur.id, target: foe.id, attack: 'Longsword', as: 'action' }); ok(r.ok, r.error); }
    } else { const r = g.dispatch({ type: 'autoTurn' }); ok(r.ok, r.error); }
    const foes = g.creatures().filter(c => c.side === 'enemy' && !c.dead);
    const pc = g.getCreature('pc-1');
    if (!foes.length || pc.dead || pc.hp <= 0 && pc.stable) { g.dispatch({ type: 'endCombat' }); break; }
    if (g.getState().combat.active) ok(g.dispatch({ type: 'nextTurn' }).ok);
  }
  ok(guard < 200, 'combat ended');
  ok(g.log().some(e => e.type === 'attackHit' || e.type === 'attackMissed'));
  // replay gives identical state
  const s1 = g.getState(), s2 = g.replay().getState();
  eq(s2.creatures, s1.creatures, 'replay'); eq(s2.rng, s1.rng);
  // save/load continues identically
  const loaded = E.createGame({ state: s1 });
  const a1 = g.dispatch({ type: 'roll', expr: '1d20' }), a2 = loaded.dispatch({ type: 'roll', expr: '1d20' });
  eq(a1.events[0].total, a2.events[0].total, 'load keeps rng');
});
t('failed action changes nothing', () => {
  const g = E.createGame({ seed: 1 });
  const before = JSON.stringify(g.getState());
  const r = g.dispatch({ type: 'attack', actor: 'nobody', target: 'x', attack: 'y' });
  ok(!r.ok && /No creature/.test(r.error)); eq(JSON.stringify(g.getState()), before);
  ok(!g.dispatch({ type: 'fly' }).ok); ok(!g.dispatch({ type: 'save', actor: 'a' }).ok);
});
t('0 HP, death saves, healing, massive damage', () => {
  const g = E.createGame({ seed: 2 });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 30, damageType: 'slashing' });
  let c = g.getCreature('pc-1'); eq(c.hp, 0); ok(c.conditions.unconscious); ok(!c.dead);
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 1, crit: true });
  eq(g.getCreature('pc-1').deathSaves.failures, 2);
  g.dispatch({ type: 'heal', target: 'pc-1', amount: 5 });
  c = g.getCreature('pc-1'); eq(c.hp, 5); ok(!c.conditions.unconscious); eq(c.deathSaves.failures, 0);
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 5 + 28 });
  ok(g.getCreature('pc-1').dead, 'massive damage kills');
  ok(!g.dispatch({ type: 'heal', target: 'pc-1', amount: 5 }).ok);
});
t('temp hp, resist, concentration', () => {
  const g = E.createGame({ seed: 3 });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'tempHp', target: 'pc-1', amount: 5 });
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 7 });
  let c = g.getCreature('pc-1'); eq([c.tempHp, c.hp], [0, 26]);
  g.dispatch({ type: 'concentrate', actor: 'pc-1', spell: 'Bless' });
  g.dispatch({ type: 'effect', target: 'pc-1', name: 'Bless', mods: { attackBonusDice: '1d4', saveBonusDice: '1d4' }, concentration: true, source: 'pc-1' });
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'stunned' });
  c = g.getCreature('pc-1'); eq(c.concentration, null, 'incapacitated breaks concentration'); eq(c.effects.length, 0, 'bless ends');
});
t('monster save action & recharge & undead fortitude', () => {
  const g = E.createGame({ seed: 5 });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'spawn', monster: 'young-red-dragon' });
  const r = g.dispatch({ type: 'monsterAction', actor: 'young-red-dragon-1', action: 'Fire Breath', targets: ['pc-1'] });
  ok(r.ok, r.error); ok(r.events.some(e => e.type === 'save')); ok(r.events.some(e => e.type === 'damaged'));
  ok(!g.dispatch({ type: 'monsterAction', actor: 'young-red-dragon-1', action: 'Fire Breath', targets: ['pc-1'] }).ok, 'needs recharge');
  g.dispatch({ type: 'spawn', monster: 'zombie' });
  const z = g.dispatch({ type: 'damage', target: 'zombie-1', amount: 15, damageType: 'slashing' });
  ok(z.events.some(e => e.type === 'undeadFortitude'));
  const z2 = g.dispatch({ type: 'damage', target: 'zombie-1', amount: 50, damageType: 'radiant' });
  ok(g.getCreature('zombie-1').dead);
});
t('conditions with durations tick', () => {
  const g = E.createGame({ seed: 7 });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'spawn', monster: 'goblin-minion' });
  g.dispatch({ type: 'startCombat' });
  g.dispatch({ type: 'condition', target: 'goblin-minion-1', condition: 'frightened', source: 'pc-1', turns: 1, tick: 'end', of: 'goblin-minion-1' });
  ok(g.getCreature('goblin-minion-1').conditions.frightened);
  // advance until goblin's turn ends
  for (let i = 0; i < 3; i++) g.dispatch({ type: 'nextTurn' });
  ok(!g.getCreature('goblin-minion-1').conditions.frightened, 'expired');
});
t('dodge, rests, exhaustion', () => {
  const g = E.createGame({ seed: 8 });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'takeAction', actor: 'pc-1', action: 'dodge' });
  ok(g.getCreature('pc-1').effects.some(e => e.name === 'Dodge'));
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 20 });
  const r = g.dispatch({ type: 'shortRest', actor: 'pc-1', hitDice: 2 }); ok(r.ok, r.error);
  eq(g.getCreature('pc-1').hitDice.used, 2); ok(g.getCreature('pc-1').hp > 8);
  g.dispatch({ type: 'exhaustion', target: 'pc-1', delta: 2 });
  g.dispatch({ type: 'longRest', actor: 'pc-1' });
  const c = g.getCreature('pc-1'); eq([c.hp, c.hitDice.used, c.exhaustion], [28, 0, 1]);
  g.dispatch({ type: 'exhaustion', target: 'pc-1', level: 6 }); ok(g.getCreature('pc-1').dead);
});
t('tool schemas', () => {
  const s = E.toolSchemas(); ok(s.length === Object.keys(E.ACTIONS).length);
  ok(s.find(x => x.name === 'attack').input_schema.required.includes('target'));
});
t('every monster can spawn and autoTurn without crashing', () => {
  let bad = [];
  Object.keys(E.MONSTERS).forEach((slug, i) => {
    const g = E.createGame({ seed: i });
    g.dispatch({ type: 'addCharacter', character: hero });
    const s = g.dispatch({ type: 'spawn', monster: slug }); if (!s.ok) { bad.push(slug + ': ' + s.error); return; }
    const id = s.events[0].id;
    const r = g.dispatch({ type: 'autoTurn', actor: id }); if (!r.ok) bad.push(slug + ': ' + r.error);
    E.fightHarness.availableActions(g, id);
  });
  eq(bad, []);
});
t('encounter difficulty', () => { const d = E.rules.encounterDifficulty([3], ['1/4', '1/4', '1']); eq(d.xp, 300); eq(d.rating, 'High'); });
t('flags, nonlethal capture, SKT monsters', () => {
  const g = E.createGame({ seed: 9 });
  g.dispatch({ type: 'setFlag', key: 'quest.giants', value: { stage: 1 } }); eq(g.getState().flags['quest.giants'], { stage: 1 });
  g.dispatch({ type: 'setFlag', key: 'quest.giants', value: null }); eq(g.getState().flags['quest.giants'], undefined);
  g.dispatch({ type: 'spawn', monster: 'bandit' });
  g.dispatch({ type: 'damage', target: 'bandit-1', amount: 99, nonlethal: true });
  const b = g.getCreature('bandit-1'); ok(!b.dead && b.stable && b.conditions.unconscious, 'captured');
  ['hill-giant', 'stone-giant', 'frost-giant', 'fire-giant', 'cloud-giant', 'storm-giant', 'adult-blue-dragon', 'kraken'].forEach(k => ok(E.MONSTERS[k], k));
  g.dispatch({ type: 'spawn', monster: 'wolf', side: 'party', name: 'Fang' }); eq(g.getCreature('wolf-1').side, 'party');
});
t('party of 4, modes, advance', () => {
  const g = E.createGame({ seed: 'party' });
  const mk = (name, w) => ({ ...hero, name, weapons: [w] });
  ok(g.dispatch({ type: 'addCharacter', character: mk('Tara', hero.weapons[0]) }).ok);
  ok(g.dispatch({ type: 'addCharacter', character: mk('Bran', hero.weapons[1]), control: 'auto' }).ok);
  ok(g.dispatch({ type: 'addCharacter', character: mk('Cora', hero.weapons[0]), control: 'auto' }).ok);
  ok(g.dispatch({ type: 'addCharacter', character: mk('Dain', hero.weapons[0]), control: 'auto' }).ok);
  const r5 = g.dispatch({ type: 'addCharacter', character: mk('Eve', hero.weapons[0]) }); ok(!r5.ok && /full/.test(r5.error));
  eq(g.party().map(p => p.control), ['player', 'auto', 'auto', 'auto']);
  g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 4 });
  ok(g.dispatch({ type: 'startCombat', runAuto: true }).ok);
  let guard = 0;
  while (g.getState().combat.active && guard++ < 100) {
    const cur = g.current();
    const enemies = g.creatures().filter(c => c.side === 'enemy' && !c.dead);
    if (!enemies.length || !g.party().some(p => p.hp > 0)) { g.dispatch({ type: 'endCombat' }); break; }
    eq(cur.id, 'pc-1', 'advance stops only on the player character');
    if (cur.hp > 0) ok(g.dispatch({ type: 'attack', actor: 'pc-1', target: enemies[0].id, attack: 'Longsword' }).ok);
    const r = g.dispatch({ type: 'advance' }); ok(r.ok, r.error);
  }
  ok(!g.getState().combat.active, 'combat finished');
  ok(g.log().some(e => e.type === 'attackHit' && ['pc-2', 'pc-3', 'pc-4'].includes(e.actor)) || g.log().some(e => e.type === 'attackMissed' && e.actor === 'pc-2'), 'auto PCs attacked');
  g.dispatch({ type: 'setControl', id: 'pc-1', control: 'auto' }); eq(g.getCreature('pc-1').control, 'auto');
  const patch = E.characterPatch(g.getCreature('pc-2')); ok('hp' in patch && 'hitDiceUsed' in patch);
  const hpBefore = g.getCreature('pc-2').hp;
  ok(g.dispatch({ type: 'syncCharacter', id: 'pc-2', character: { ...hero, name: 'Bran', hp: 5, maxHp: 30 } }).ok);
  eq([g.getCreature('pc-2').hp, g.getCreature('pc-2').control], [Math.min(30, hpBefore), 'auto'], 'refresh keeps engine HP');
  ok(g.dispatch({ type: 'syncCharacter', id: 'pc-2', character: { ...hero, name: 'Bran', hp: 5, maxHp: 30 }, takeHp: true }).ok);
  eq(g.getCreature('pc-2').hp, 5, 'takeHp uses the sheet HP');
});
t('all-auto party fights a whole combat alone', () => {
  const g = E.createGame({ seed: 'auto' });
  g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' });
  g.dispatch({ type: 'spawn', monster: 'wolf', count: 2 });
  g.dispatch({ type: 'startCombat', runAuto: true });
  ok(g.log().some(e => e.type === 'sideDown'), 'ran to the end');
});
t('conditions are enforced', () => {
  const g = E.createGame({ seed: 'cond' });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });
  const blocked = (a, re) => { const r = g.dispatch(a); ok(!r.ok, 'should be blocked: ' + JSON.stringify(a)); if (re) ok(re.test(r.error), r.error); };
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'stunned' });
  blocked({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-1', attack: 'Longsword' }, /stunned/);
  blocked({ type: 'takeAction', actor: 'pc-1', action: 'dodge' }, /Incapacitated/);
  ok(g.dispatch({ type: 'move', actor: 'pc-1', feet: 5 }).ok, '2024: Stunned can still move');
  const sv = g.dispatch({ type: 'save', actor: 'pc-1', ability: 'dex', dc: 1 }); eq(sv.events[0].success, false, 'auto-fail dex');
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'stunned', on: false });
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'charmed', source: 'goblin-warrior-1' });
  blocked({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-1', attack: 'Longsword' }, /charmed/);
  ok(g.dispatch({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-2', attack: 'Longsword' }).ok);
  ok(!E.fightHarness.availableActions(g, 'pc-1').some(a => a.target === 'goblin-warrior-1'));
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'frightened', source: 'goblin-warrior-2' });
  blocked({ type: 'move', actor: 'pc-1', feet: 10, toward: 'goblin-warrior-2' }, /Frightened/);
  ok(g.dispatch({ type: 'move', actor: 'pc-1', feet: 10 }).ok);
  const gr = g.dispatch({ type: 'condition', target: 'pc-1', condition: 'grappled', source: 'goblin-warrior-2' }); ok(gr.ok, gr.error);
  blocked({ type: 'move', actor: 'pc-1', feet: 5 }, /Speed 0/);
  ok(g.dispatch({ type: 'escape', actor: 'pc-1' }).ok);
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'blinded' });
  eq(g.dispatch({ type: 'check', actor: 'pc-1', skill: 'perception', requiresSight: true, dc: 5 }).events[0].success, false);
  g.dispatch({ type: 'condition', target: 'goblin-warrior-1', condition: 'petrified' });
  ok(g.dispatch({ type: 'condition', target: 'goblin-warrior-1', condition: 'poisoned' }).events.some(e => e.type === 'conditionBlocked'));
  ok(g.restrictions('goblin-warrior-1').notes.length > 0);
});
t('turn economy, prone, extra attack, auto respects conditions', () => {
  const g = E.createGame({ seed: 'econ' });
  g.dispatch({ type: 'addCharacter', character: { ...hero, className: 'Fighter', level: 5 } });
  g.dispatch({ type: 'spawn', monster: 'ogre' });
  g.dispatch({ type: 'startCombat', ids: ['pc-1', 'ogre-1'] });
  while (g.current().id !== 'pc-1') g.dispatch({ type: 'nextTurn' });
  ok(g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword', as: 'action' }).ok);
  ok(g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword', as: 'action' }).ok, 'extra attack');
  ok(!g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword', as: 'action' }).ok, 'no third attack');
  ok(!g.dispatch({ type: 'takeAction', actor: 'pc-1', action: 'dodge' }).ok, 'action used');
  g.dispatch({ type: 'condition', target: 'pc-1', condition: 'prone' });
  ok(g.dispatch({ type: 'move', actor: 'pc-1', feet: 5 }).ok); eq(g.restrictions('pc-1').movementLeft, 20, 'crawl costs double');
  ok(g.dispatch({ type: 'standUp', actor: 'pc-1' }).ok); eq(g.restrictions('pc-1').movementLeft, 5);
  g.dispatch({ type: 'nextTurn' });
  g.dispatch({ type: 'condition', target: 'ogre-1', condition: 'charmed', source: 'pc-1' });
  const r = g.dispatch({ type: 'autoTurn' }); ok(r.ok, r.error);
  ok(!r.events.some(e => e.type.startsWith('attack')), 'charmed ogre does not attack');
  g.dispatch({ type: 'condition', target: 'ogre-1', condition: 'charmed', on: false });
  g.dispatch({ type: 'condition', target: 'ogre-1', condition: 'prone' });
  g.dispatch({ type: 'nextTurn' }); g.dispatch({ type: 'nextTurn' });
  const r2 = g.dispatch({ type: 'autoTurn' }); ok(r2.events.some(e => e.type === 'stoodUp'), 'auto stands up');
});
t('cast: slots, one slot per turn, bonus actions, saves, heals, Bless, cantrip scaling', () => {
  const cleric = { ...hero, name: 'Maren', level: 5, spellAbility: 'wis', stats: { ...hero.stats, wis: 16 }, spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 0 } } };
  const g = E.createGame({ seed: 'cast' });
  g.dispatch({ type: 'addCharacter', character: cleric }); g.dispatch({ type: 'addCharacter', character: { ...hero, name: 'Thora' } });
  g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });
  g.dispatch({ type: 'startCombat' });
  let n = 0; while (g.current().id !== 'pc-1' && n++ < 6) g.dispatch({ type: 'nextTurn' });
  const hw = g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Healing Word', level: 1, castTime: 'bonus', heal: { dice: '2d4', addMod: true }, targets: ['pc-2'] });
  ok(hw.ok, hw.error); eq(g.getCreature('pc-1').slots[1].used, 1);
  ok(g.restrictions('pc-1').blocked.bonus && !g.restrictions('pc-1').blocked.action, 'Healing Word used the Bonus Action only');
  const sf = g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Sacred Flame', level: 0, save: 'dex', damage: [{ dice: '1d8', type: 'radiant' }], targets: ['goblin-warrior-1'] });
  ok(sf.ok, sf.error); ok(sf.events.some(e => e.type === 'save' && e.dc === 14), 'goblin rolls DEX vs DC 14');
  ok(/2d8/.test(sf.events.find(e => e.type === 'roll').text), 'cantrip scales at level 5');
  ok(!g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Sacred Flame', level: 0, save: 'dex', damage: [{ dice: '1d8', type: 'radiant' }], targets: ['goblin-warrior-2'] }).ok, 'no second action');
  g.dispatch({ type: 'nextTurn' }); n = 0; while (g.current().id !== 'pc-1' && n++ < 6) g.dispatch({ type: 'nextTurn' });
  ok(g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Bless', level: 1, concentration: true, effect: { mods: { attackBonusDice: '1d4', saveBonusDice: '1d4' } }, targets: ['pc-1', 'pc-2'] }).ok);
  ok(!g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Healing Word', level: 1, castTime: 'bonus', heal: { dice: '2d4', addMod: true }, targets: ['pc-2'] }).ok, 'one slotted spell per turn');
  eq(g.getCreature('pc-2').effects.map(e => e.name), ['Bless']); eq(g.getCreature('pc-1').concentration.spell, 'Bless');
  // Bless helps death saves; concentration ends when every target is dead
  g.dispatch({ type: 'damage', target: 'pc-2', amount: 999 });
  ok(g.getCreature('pc-2').dead);
  g.dispatch({ type: 'damage', target: 'pc-1', amount: 999 });
  ok(!g.getCreature('pc-1').concentration, 'concentration ended');
});
t('fleeing and surrender leave the fight; stabilize; long rest limit; effects used up', () => {
  const g = E.createGame({ seed: 'flee' });
  g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });
  g.dispatch({ type: 'startCombat' });
  ok(g.dispatch({ type: 'leaveFight', id: 'goblin-warrior-1', why: 'fled' }).ok);
  ok(g.dispatch({ type: 'leaveFight', id: 'goblin-warrior-2', why: 'surrendered' }).ok);
  ok(g.getCreature('goblin-warrior-2').prisoner, 'prisoner kept');
  eq(g.view().combat.order.length, 1);
  g.dispatch({ type: 'endCombat' });
  ok(g.dispatch({ type: 'longRest', actor: 'pc-1' }).ok); ok(!g.dispatch({ type: 'longRest', actor: 'pc-1' }).ok, '16-hour rule');
  g.dispatch({ type: 'addCharacter', character: { ...hero, name: 'Bo' } });
  g.dispatch({ type: 'damage', target: 'pc-2', amount: 30 });
  ok(g.dispatch({ type: 'stabilize', actor: 'pc-1', target: 'pc-2', method: 'kit' }).ok); ok(g.getCreature('pc-2').stable);
  ok(!g.dispatch({ type: 'effect', target: 'pc-1', name: 'Oops', mods: { attackedAdv: true } }).ok, 'unknown mod key refused');
  g.dispatch({ type: 'spawn', monster: 'ogre' });
  g.dispatch({ type: 'effect', target: 'ogre-1', name: 'Guiding Bolt', mods: { attackersAdv: true }, uses: 1 });
  g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword' });
  ok(!g.getCreature('ogre-1').effects.length, 'used up by the first attack');
});
t('worg bite rider gives Advantage to the next attack only; leaving on its own turn logs right', () => {
  const g = E.createGame({ seed: 'worg2' });
  g.dispatch({ type: 'addCharacter', character: { ...hero, ac: 5 } }); g.dispatch({ type: 'spawn', monster: 'worg' });
  let r; for (let i = 0; i < 10; i++) { r = g.dispatch({ type: 'monsterAction', actor: 'worg-1', action: 'Bite', targets: ['pc-1'] }); if (r.events.some(e => e.type === 'attackHit')) break; }
  ok(r.events.some(e => /next attack roll against Tara/.test(e.text)), 'rider applied');
  ok(!r.events.some(e => /also: ,/.test(e.text)), 'no stray comma');
  ok(g.getCreature('pc-1').effects.some(e => e.mods.attackersAdv));
  g.dispatch({ type: 'startCombat' });
  let n = 0; while (g.current().id !== 'worg-1' && n++ < 4) g.dispatch({ type: 'nextTurn' });
  g.dispatch({ type: 'leaveFight', id: 'worg-1' });
  const t2 = g.dispatch({ type: 'nextTurn' });
  ok(!t2.events.some(e => e.type === 'turnEnded'), 'no wrong "ends its turn" line');
});
t('skill-specific Disadvantage (heavy armor on Stealth)', () => {
  const g = E.createGame({ seed: 'armor' }); g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'effect', target: 'pc-1', name: 'heavy armor', mods: { disSkills: ['stealth'] } });
  ok(/heavy armor/.test(g.dispatch({ type: 'check', actor: 'pc-1', skill: 'stealth' }).events[0].text), 'stealth at Disadvantage');
  ok(!/heavy armor/.test(g.dispatch({ type: 'check', actor: 'pc-1', skill: 'athletics' }).events[0].text), 'other skills unaffected');
});

t('verify run: fled and surrendered creatures are out of the fight for good', () => {
  const g = E.createGame({ seed: 'gone' });
  g.dispatch({ type: 'addCharacter', character: hero }); g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });
  g.dispatch({ type: 'startCombat' });
  g.dispatch({ type: 'leaveFight', id: 'goblin-warrior-1', why: 'surrendered' });
  ok(!g.dispatch({ type: 'attack', actor: 'pc-1', target: 'goblin-warrior-1', attack: 'Longsword', as: 'none' }).ok, 'no attacking a prisoner');
  ok(!g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Zap', level: 0, save: 'dex', damage: [{ dice: '1d6', type: 'fire' }], targets: ['goblin-warrior-1'] }).ok, 'no spells on a prisoner');
  ok(!E.fightHarness.availableActions(g, 'pc-1').some(a => a.target === 'goblin-warrior-1'), 'not offered as a target');
  g.dispatch({ type: 'endCombat' });
  ok(!g.view().order.includes('goblin-warrior-1'), 'leaves the scene when combat ends');
  g.dispatch({ type: 'startCombat', ids: ['pc-1', 'goblin-warrior-1', 'goblin-warrior-2'] });
  ok(!g.view().combat.order.includes('goblin-warrior-1'), 'never pulled into a later combat');
});
t('verify run: Bless and concentration run out as time passes', () => {
  const g = E.createGame({ seed: 'time' }); g.dispatch({ type: 'addCharacter', character: hero });
  must(g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Blessing', level: 1, slot: 1, free: true, concentration: true, effect: { mods: { attackBonusDice: '1d4' }, turns: 10 }, targets: ['pc-1'] }));
  ok(g.getCreature('pc-1').effects.some(e => e.name === 'Blessing') && g.getCreature('pc-1').concentration);
  must(g.dispatch({ type: 'shortRest', actor: 'pc-1' }));
  ok(!g.getCreature('pc-1').effects.some(e => e.name === 'Blessing'), 'effect ended after an hour');
  ok(!g.getCreature('pc-1').concentration, 'concentration ended');
  must(g.dispatch({ type: 'effect', target: 'pc-1', name: 'Short thing', mods: { acBonus: 1 }, turns: 1 }));
  must(g.dispatch({ type: 'spawn', monster: 'goblin-warrior' })); must(g.dispatch({ type: 'startCombat' }));
  ok(g.getCreature('pc-1').effects.some(e => e.name === 'Short thing'), 'in combat, turns still count');
});
t('verify run: Extra Attack is enforced for plain attack actions', () => {
  const g = E.createGame({ seed: 'xa' }); g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { attacksPerAction: 2, initBonus: 50 } });
  g.dispatch({ type: 'spawn', monster: 'ogre' }); g.dispatch({ type: 'updateCreature', id: 'ogre-1', patch: { hp: 500, maxHp: 500 } });
  must(g.dispatch({ type: 'startCombat', ids: ['pc-1', 'ogre-1'] }));
  eq(g.current().id, 'pc-1');
  must(g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword' }));
  must(g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword' }));
  ok(!g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword' }).ok, 'no third attack');
  must(g.dispatch({ type: 'attack', actor: 'pc-1', target: 'ogre-1', attack: 'Longsword', free: true }));
});
t('verify run: allies on the party side are knocked out; effect resistances count', () => {
  const g = E.createGame({ seed: 'ally' }); g.dispatch({ type: 'addCharacter', character: hero });
  g.dispatch({ type: 'spawn', monster: 'guard', side: 'party' });
  g.dispatch({ type: 'damage', target: 'guard-1', amount: g.getCreature('guard-1').hp + 2 });
  ok(!g.getCreature('guard-1').dead && g.getCreature('guard-1').conditions.unconscious, 'guard knocked out');
  g.dispatch({ type: 'spawn', monster: 'ogre' });
  g.dispatch({ type: 'effect', target: 'ogre-1', name: 'Potion of invulnerability', mods: { resist: ['all'] } });
  const hp = g.getCreature('ogre-1').hp; g.dispatch({ type: 'damage', target: 'ogre-1', amount: 10, damageType: 'slashing' });
  eq(hp - g.getCreature('ogre-1').hp, 5, 'halved');
});
t('verify run: after an engine rest, a stale used count on the sheet loses', () => {
  const g = E.createGame({ seed: 'sync' });
  const ch = Object.assign({}, hero, { resources: { 'Second Wind': { max: 2, used: 0, recharge: 'short' } } });
  g.dispatch({ type: 'addCharacter', character: ch });
  g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { resources: { 'Second Wind': { max: 2, used: 2, recharge: 'short' } } } });
  g.dispatch({ type: 'syncCharacter', id: 'pc-1', character: ch });
  eq(g.getCreature('pc-1').resources['Second Wind'].used, 2, 'engine use kept before a rest');
  must(g.dispatch({ type: 'shortRest', actor: 'pc-1' }));
  const stale = Object.assign({}, hero, { resources: { 'Second Wind': { max: 2, used: 2, recharge: 'short' } } });
  must(g.dispatch({ type: 'syncCharacter', id: 'pc-1', character: stale }));
  eq(g.getCreature('pc-1').resources['Second Wind'].used, 0, 'rest wins over the stale sheet');
});
const spellsFile = path.join(dir, 'spells.js');
if (fs.existsSync(spellsFile)) t('verify run: Spiritual Weapon adds the modifier and stays; Prayer of Healing heals', () => {
  vm.runInThisContext(fs.readFileSync(spellsFile, 'utf8'), { filename: 'spells.js' });
  const cleric = Object.assign({}, hero, { name: 'Sister', level: 3, spellAbility: 'wis', stats: { str: 10, dex: 10, con: 14, int: 10, wis: 16, cha: 10 }, slots: { 1: { max: 4, used: 0 }, 2: { max: 2, used: 0 } } });
  const g = E.createGame({ seed: 'sw' }); g.dispatch({ type: 'addCharacter', character: cleric });
  g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { slots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 } }, spellAbility: 'wis' } });
  g.dispatch({ type: 'spawn', monster: 'ogre' }); g.dispatch({ type: 'updateCreature', id: 'ogre-1', patch: { ac: 1 } });
  const r = must(g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Spiritual Weapon', slot: 2, targets: ['ogre-1'] }));
  ok(r.events.some(e => /1d8\+3/.test(e.text) || /\+3/.test(e.text)), 'damage adds WIS');
  ok(g.getCreature('pc-1').attacks.some(a => a.name === 'Spiritual Weapon' && a.as === 'bonus'), 'reusable attack');
  must(g.dispatch({ type: 'damage', target: 'pc-1', amount: 10 }));
  const before = g.getCreature('pc-1').hp; const t0 = g.view().time;
  must(g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Prayer of Healing', slot: 2, targets: ['pc-1'] }));
  ok(g.getCreature('pc-1').hp > before, 'healed'); ok(g.view().time - t0 >= 600, '10 minutes pass');
  ok(!g.getCreature('pc-1').attacks.some(a => a.name === 'Spiritual Weapon'), 'weapon gone when its 1 minute runs out');
});

t('sight (2024): unseen attackers and targets; spells that need to see the target', () => {
  const R = E.rules;
  const a = E.makeCreature({ name: 'A' }), b = E.makeCreature({ id: 'b', name: 'B' });
  eq(R.d20Modifiers('attack', { ...a, conditions: { invisible: {} } }, { target: b }).mode, 'adv', 'invisible attacker');
  eq(R.d20Modifiers('attack', a, { target: { ...b, conditions: { invisible: {} } } }).mode, 'dis', 'invisible target');
  eq(R.d20Modifiers('attack', { ...a, senses: 'Truesight 120 ft.' }, { target: { ...b, conditions: { invisible: {} } } }).mode, 'normal', 'truesight sees it');
  eq(R.d20Modifiers('attack', a, { target: { ...b, conditions: { blinded: {} } } }).mode, 'adv', 'blinded target cannot see the attacker');
  eq(R.d20Modifiers('attack', { ...a, conditions: { blinded: {} }, senses: 'Blindsight 30 ft.' }, { target: b }).mode, 'normal', 'blindsight');
  eq(R.d20Modifiers('attack', a, { target: { ...b, obscured: 'dark' } }).mode, 'dis', 'darkness');
  eq(R.d20Modifiers('attack', { ...a, senses: 'Darkvision 60 ft.' }, { target: { ...b, obscured: 'dark' } }).mode, 'normal', 'darkvision');
  const g = E.createGame({ seed: 'see' }); g.dispatch({ type: 'addCharacter', character: Object.assign({}, hero, { spellAbility: 'wis' }) });
  g.dispatch({ type: 'spawn', monster: 'invisible-stalker' }); g.dispatch({ type: 'condition', target: 'invisible-stalker-1', condition: 'invisible' });
  const r = g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Flame', level: 0, save: 'dex', damage: [{ dice: '1d8', type: 'Radiant' }], text: 'Flame-like radiance descends on a creature that you can see within range.', targets: ['invisible-stalker-1'] });
  ok(!r.ok && /can see/.test(r.error), 'Sacred Flame-style spell refused: ' + r.error);
  must(g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Bolt', level: 0, attack: 'ranged', damage: [{ dice: '1d10', type: 'Fire' }], text: 'You hurl a mote of fire at a creature or an object within range.', targets: ['invisible-stalker-1'] }));
  must(g.dispatch({ type: 'effect', target: 'pc-1', name: 'See Invisibility', mods: { seeInvisible: true } }));
  must(g.dispatch({ type: 'cast', actor: 'pc-1', spell: 'Flame', level: 0, save: 'dex', damage: [{ dice: '1d8', type: 'Radiant' }], text: 'Flame-like radiance descends on a creature that you can see within range.', targets: ['invisible-stalker-1'] }));
});

t('lighting action: darkness hides a creature from those without Darkvision', () => {
  const g = E.createGame({ seed: 'light' }); g.dispatch({ type: 'addCharacter', character: hero }); g.dispatch({ type: 'spawn', monster: 'goblin-warrior' });
  must(g.dispatch({ type: 'lighting', level: 'dark' }));
  eq(g.getCreature('goblin-warrior-1').obscured, 'dark');
  const R = E.rules; ok(!R.canSee(g.getCreature('pc-1'), g.getCreature('goblin-warrior-1')), 'human hero cannot see the goblin');
  ok(R.canSee(g.getCreature('goblin-warrior-1'), g.getCreature('pc-1')), 'goblin darkvision sees the hero');
  must(g.dispatch({ type: 'lighting', level: 'bright', ids: ['goblin-warrior-1'] })); ok(!g.getCreature('goblin-warrior-1').obscured);
  ok(!g.dispatch({ type: 'lighting', level: 'murky' }).ok);
});
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
