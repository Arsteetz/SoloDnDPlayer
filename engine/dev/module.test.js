// Run from the SoloPlay folder: node engine/dev/module.test.js
// Tests the campaign framework (Free play, scene packs, old scripted saves) with tiny made-up modules (no book content).
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..');
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'dev/fight.js', 'module.js', 'world.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));
const E = globalThis.SRDEngine;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };
const must = r => { if (!r.ok) throw new Error(r.error); return r; };

const hero = { name: 'Tara', level: 1, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true }, skills: { athletics: true, perception: true, investigation: true }, ac: 18, hp: 12, maxHp: 12, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] };

const TEST = {
  id: 'test-vale', title: 'The Test Vale', version: '1', start: 'gate', levels: [1, 3],
  capture: { scene: 'cell', text: 'You wake in a cell.' },
  chapters: [{ id: 'c1', title: 'Part 1', milestones: [{ level: 2, text: 'Cleared the gate', when: 'encounter:rats' }, { level: 3, text: 'Found the key', when: { all: ['clue:key', 'choice:help-miller'] } }] }],
  npcs: [{ id: 'miller', name: 'Old Miller', attitude: 'indifferent' }],
  clues: [{ id: 'key', text: 'The key is under the millstone.' }],
  quests: [{ id: 'mill', title: 'Help the miller', steps: [{ id: 'talk', text: 'Talk to him', doneWhen: 'choice:help-miller' }, { id: 'key', text: 'Find the key', doneWhen: 'clue:key' }], reward: '10 gp' }],
  bestiary: [{ id: 'big-rat', srd: 'giant-rat', overrides: { name: 'Big Rat', hp: 3 } }],
  tables: [{ id: 'weather', title: 'Weather', dice: 'd4', rows: [{ min: 1, max: 2, result: 'Rain' }, { min: 3, max: 4, result: 'Sun' }] }],
  scenes: [
    { id: 'gate', chapter: 'c1', title: 'Village gate', summary: 'A gate.', environment: 'village', tags: ['settlement'], exits: ['mill', { to: 'tower', when: 'tower.open', lockedText: 'locked' }],
      encounters: [{ id: 'rats', title: 'Rats', creatures: [{ ref: 'big-rat', count: 2 }], onDefeat: { setFlags: ['rats.dead'] } }] },
    { id: 'mill', title: 'Mill', npcs: ['miller'], exits: ['gate'],
      checks: [{ id: 'search', label: 'Search the mill', skill: 'investigation', dc: 5, onSuccess: { clues: ['key'], gold: 5 }, onFailure: { note: 'nothing' } }],
      choices: [{ id: 'help-miller', label: 'Agree to help', group: 'miller', effects: { startQuests: ['mill'], attitude: { miller: 'friendly' } } }, { id: 'rob-miller', label: 'Rob him', group: 'miller', effects: { attitude: { miller: 'hostile' } } }] },
    { id: 'tower', title: 'Tower', exits: ['gate'] },
    { id: 'cell', title: 'Cell', exits: ['gate'] }
  ]
};

function newGame(seed = 'vale') {
  const g = E.createGame({ seed });
  must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' }));
  return g;
}


// Free play with places of its own: the first one is gone to (addScene), the rest are linked from it.
function freePlay(g, ...scenes) {
  must(g.dispatch({ type: 'loadModule' }));
  scenes.forEach((sc, i) => must(g.dispatch({ type: 'addScene', scene: sc, go: i === 0 })));
  return g;
}
const sceneOf = id => JSON.parse(JSON.stringify(TEST.scenes.find(s => s.id === id)));

t('validate catches bad packs', () => {
  const v = E.validateModule({ id: 'x', scenes: [{ id: 'a', exits: ['nope'] }] });
  ok(!v.ok && v.errors.some(e => e.includes('nope')));
  ok(E.validateModule(TEST).ok, JSON.stringify(E.validateModule(TEST).errors));
  E.registerModule(TEST);
});
t('a module is not played as a script: Free play is the campaign', () => {
  const g = newGame();
  const r = g.dispatch({ type: 'loadModule', module: 'test-vale' });
  ok(!r.ok && /scene pack/.test(r.error), r.error);
  must(g.dispatch({ type: 'loadModule' }));
  const c = g.context(); eq(c.scene.id, 'start'); eq(g.view().campaign.module, 'sandbox');
  ['quests', 'clues', 'choices', 'milestonesLeft', 'tidy', 'upcoming', 'tables', 'flags', 'chapter'].forEach(k => ok(!(k in c), `no ${k} in the context`));
  ['choose', 'quest', 'clue', 'rollTable', 'endModule'].forEach(type => ok(!E.ACTIONS[type] && !g.dispatch({ type }).ok, `no ${type} action`));
  ok(!E.evalCond && !E.CONDITIONS, 'no script conditions');
});
t('checks are rolled once each and only recorded (no scripted effects)', () => {
  const g = freePlay(newGame(), sceneOf('mill'));
  eq(g.context().scene.id, 'mill');
  must(g.dispatch({ type: 'sceneCheck', check: 'search' }));
  const st = g.view().campaign;
  ok(['success', 'failure'].includes(st.checks.search)); ok(!st.clues && !st.quests, 'no clue or quest'); eq(g.context().systems.world.gold, 0, 'no gold from the script');
  eq(st.level, 1, 'no chapter milestone'); eq(Object.keys(g.view().flags), []);
  ok(!g.dispatch({ type: 'sceneCheck', check: 'search' }).ok, 'once');
});
t('encounters spawn module creatures and win (no flags, no level)', () => {
  const g = freePlay(newGame('rats'), sceneOf('gate'));
  must(g.dispatch({ type: 'startEncounter', encounter: 'rats', runAuto: false }));
  const rats = g.creatures().filter(x => x.encounter === 'rats');
  eq(rats.length, 2); eq(rats[0].name.startsWith('Big Rat'), true); eq(rats[0].maxHp, 3);
  rats.forEach(x => must(g.dispatch({ type: 'damage', target: x.id, amount: 99 })));
  eq(g.view().campaign.encounters.rats, 'defeated'); ok(!g.view().flags['rats.dead'], 'onDefeat is not run'); eq(g.view().campaign.level, 1);
  ok(!g.view().combat.active, 'combat ends by itself');
});
t('a total defeat: no capture or retreat, the party makes its death saves', () => {
  const g = freePlay(newGame('cap'), sceneOf('gate'));
  must(g.dispatch({ type: 'startEncounter', encounter: 'rats', runAuto: false }));
  must(g.dispatch({ type: 'damage', target: 'pc-1', amount: 12 }));
  const v = g.view(); ok(!v.campaign.captured); eq(v.campaign.scene, 'gate'); eq(g.party()[0].hp, 0); ok(v.combat.active); eq(v.campaign.encounters.rats, 'active');
});
t('campaign systems: events, own saved slot, actions, context', () => {
  const seen = [];
  E.registerCampaignSystem({
    id: 'test-oracle',
    actions: { askTest: { desc: 'Ask a yes/no question.', fields: { question: ['string', true, ''] } } },
    handlers: { askTest(a, ctx) { const r = ctx.roll('1d6').total; ctx.data.asked = (ctx.data.asked || 0) + 1; ctx.emit('oracle', `${a.question} → ${r >= 4 ? 'Yes' : 'No'}`, { roll: r }); ctx.journal(`Asked: ${a.question}`, 'oracle'); } },
    on: { enterScene(d, ctx) { seen.push('enter:' + d.scene); ctx.data.places = (ctx.data.places || 0) + 1; }, rest(d) { seen.push('rest:' + d.kind); }, time(d) { seen.push('time:' + d.hours); } },
    context(ctx) { return { asked: ctx.data.asked || 0 }; }
  });
  const g = newGame(); must(g.dispatch({ type: 'loadModule' }));
  must(g.dispatch({ type: 'addScene', scene: { id: 'mill', title: 'Mill' }, go: true }));
  must(g.dispatch({ type: 'askTest', question: 'Is the miller home?' }));
  must(g.dispatch({ type: 'longRest' }));
  must(g.dispatch({ type: 'advanceTime', hours: 2 }));
  ok(seen.includes('enter:start') && seen.includes('enter:mill') && seen.includes('rest:long') && seen.includes('time:2'), seen.join(','));
  eq(g.view().campaign.solo['test-oracle'].places, 2); eq(g.context().systems['test-oracle'].asked, 1);
  ok(E.toolSchemas().some(s => s.name === 'askTest'), 'system actions become LLM tools');
  // deterministic + undo-safe
  const g2 = g.replay(); eq(g2.view().campaign.solo, g.view().campaign.solo);
  g.undo(); g.undo(); g.undo(); eq(g.view().campaign.solo['test-oracle'].asked, undefined);
  // works without a campaign
  const g3 = newGame(); must(g3.dispatch({ type: 'askTest', question: 'Free play?' })); eq(g3.view().solo['test-oracle'].asked, 1);
  delete E.CAMPAIGN_SYSTEMS['test-oracle'];
});
t('sandbox + addScene', () => {
  const g = newGame(); must(g.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(g.dispatch({ type: 'addScene', scene: { title: 'Ruined chapel', summary: 'Moss and bones.', environment: 'ruins' }, hours: 1 }));
  const c = g.context(); ok(c.exits.some(x => x.title === 'Ruined chapel' && x.open));
  must(g.dispatch({ type: 'goTo', scene: 'gen.1' })); eq(g.context().scene.title, 'Ruined chapel');
  ok(g.context().exits.some(x => x.scene === 'start'), 'way back');
  must(g.dispatch({ type: 'journal', text: 'Found a silver holy symbol.' }));
  ok(g.context().journal.some(j => j.text.includes('silver')));
  const saved = g.toJSON(); const g2 = E.createGame({ state: JSON.parse(saved) }); eq(g2.context().scene.title, 'Ruined chapel');
});
t('tactics policy hook + intention', () => {
  const g = newGame('pol');
  must(g.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 1 }));
  must(g.dispatch({ type: 'updateCreature', id: 'goblin-warrior-1', patch: { intention: 'flee' } }));
  g.setTacticsPolicy((c, ctx) => ctx.intention === 'flee' ? [{ type: 'takeAction', action: 'disengage' }] : null);
  must(g.dispatch({ type: 'startCombat', runAuto: false }));
  let n = 0; while (g.current() && g.current().id !== 'goblin-warrior-1' && n++ < 4) g.dispatch({ type: 'nextTurn' });
  const r = must(g.dispatch({ type: 'autoTurn' }));
  ok(r.events.some(e => e.type === 'tookAction' && e.action === 'disengage'), 'policy played the turn');
  g.setTacticsPolicy(null);
});

// Items from a content pack (E.ITEMS): charges, mods and uses work in Free play.
t('world: purse, items with charges, mods and uses; treasure taken once', () => {
  E.ITEMS = Object.assign(E.ITEMS || {}, { ring: { id: 'ring', name: 'Ring of Protection', rarity: 'rare', attune: true, mods: { acBonus: 1, saveBonus: 1 } }, potion: { id: 'potion', name: 'Potion of Healing', use: { heal: '2d4+2', consumable: true } }, wand: { id: 'wand', name: 'Wand', charges: 3, recharge: '1d3', use: { text: 'Zap.' } } });
  const g = freePlay(newGame('map'), { id: 'vault', title: 'Vault', treasure: [{ text: 'A chest', gold: '12d10', items: ['ring', 'potion', 'wand'] }, 'Dust'] });
  ok(g.context().treasure[0].takeable && !g.context().treasure[0].taken);
  must(g.dispatch({ type: 'takeTreasure', index: 0 }));
  ok(!g.dispatch({ type: 'takeTreasure', index: 0 }).ok, 'once');
  const w = g.context().systems.world;
  ok(w.gold >= 20, 'coins'); eq(w.items.length, 3);
  must(g.dispatch({ type: 'equipItem', item: 'ring', to: 'pc-1' }));
  eq(E.rules.acOf(g.view().creatures['pc-1']), E.rules.acOf(Object.assign({}, g.getCreature('pc-1'), { effects: [] })) + 1, 'ring +1 AC');
  must(g.dispatch({ type: 'useItem', item: 'wand' })); must(g.dispatch({ type: 'useItem', item: 'wand' })); must(g.dispatch({ type: 'useItem', item: 'wand' }));
  ok(!g.dispatch({ type: 'useItem', item: 'wand' }).ok, 'no charges');
  must(g.dispatch({ type: 'damage', target: 'pc-1', amount: 5 }));
  must(g.dispatch({ type: 'useItem', item: 'potion', target: 'pc-1' })); ok(!g.context().systems.world.items.some(i => i.id === 'potion'), 'potion used up');
  ['ring', 'potion', 'wand'].forEach(k => delete E.ITEMS[k]);
});
t('battles: waves, lair actions, legendary actions', () => {
  const g = newGame('boss');
  must(g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { hp: 200, maxHp: 200 } }));
  freePlay(g, { id: 'peak', title: 'Peak', encounters: [{ id: 'boss', title: 'Boss', creatures: [{ ref: 'srd:ogre' }], waves: [{ round: 2, creatures: [{ ref: 'srd:goblin-warrior', count: 2 }] }], lair: { actions: [{ name: 'Rockfall', save: { abil: 'dex', dc: 12, half: true }, damage: { dice: '2d6', type: 'Bludgeoning' } }] }, roundEvents: [{ round: 1, note: 'scripted' }] }] });
  must(g.dispatch({ type: 'startEncounter', encounter: 'boss', runAuto: false }));
  ok(g.log().some(e => e.type === 'lair'), 'lair action in round 1');
  ok(!g.log().some(e => /scripted/.test(e.text)), 'no scripted round events');
  for (let i = 0; i < 6 && g.view().combat.round < 2; i++) g.dispatch({ type: 'advance' });
  ok(g.log().some(e => e.type === 'wave'), 'wave at round 2');
  eq(g.creatures().filter(c => c.encounter === 'boss').length, 3);
  // legendary
  const g2 = newGame('dragon');
  must(g2.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { hp: 500, maxHp: 500 } }));
  must(g2.dispatch({ type: 'spawn', monster: 'adult-blue-dragon' }));
  must(g2.dispatch({ type: 'startCombat', runAuto: true }));
  for (let i = 0; i < 3; i++) g2.dispatch({ type: 'advance' });
  ok(g2.log().some(e => e.type === 'legendary'), 'dragon used a legendary action');
});
t('level up uses the rules Max HP (fixes a stale import, adds dwarf toughness)', () => {
  const g = E.createGame({ seed: 'hp' });
  must(g.dispatch({ type: 'addCharacter', character: Object.assign({}, hero, { maxHp: 8, hp: 8, race: 'Dwarf' }) }));
  must(g.dispatch({ type: 'loadModule' }));
  must(g.dispatch({ type: 'milestone', text: 'Helped the miller', levelUp: true })); must(g.dispatch({ type: 'milestone', text: 'Found the key', levelUp: true }));
  eq(g.party()[0].level, 3); eq(g.party()[0].maxHp, 10 + 2 * 6 + 3 * 2 + 3, 'd10, CON +2, dwarf +1/level');
  eq(g.view().campaign.milestoneLog.map(m => m.level), [2, 3]);
});
const TEMPLE = { id: 'temple', title: 'Temple', summary: 'A bell rings.', variants: [{ when: 'encounter:goblins', summary: 'The bell is silent.' }],
  encounters: [{ id: 'goblins', title: 'Beedo and Vark', creatures: [{ ref: 'srd:goblin-warrior', count: 2 }], onDefeat: { setFlags: ['bell.silenced'] } },
    { id: 'kella', title: 'Kella', creatures: [{ ref: 'srd:spy', npc: 'kella' }] },
    { id: 'orcs', title: 'Orcs', creatures: [{ ref: 'srd:warrior-infantry', count: 3 }] },
    { id: 'pack', title: 'Wolves', creatures: [{ ref: 'srd:wolf', count: 3 }] }],
  checks: [{ id: 'sneak', label: 'Listen', skill: 'perception', dc: 5 }] };
const temple = () => JSON.parse(JSON.stringify(TEMPLE));
t('playtest: fled and surrendered foes win the fight; prisoners', () => {
  const g = freePlay(newGame('pt1'), temple());
  must(g.dispatch({ type: 'startEncounter', encounter: 'goblins', runAuto: false }));
  must(g.dispatch({ type: 'leaveFight', id: 'goblin-warrior-1', why: 'fled' }));
  must(g.dispatch({ type: 'remove', id: 'goblin-warrior-2' }));
  eq(g.view().campaign.encounters.goblins, 'defeated'); ok(!g.view().combat.active, 'combat ends by itself');
  ok(!g.view().flags['bell.silenced'] && /rings/.test(g.context().scene.summary), 'no scripted flags or scene variants');
  must(g.dispatch({ type: 'startEncounter', encounter: 'kella', runAuto: false }));
  must(g.dispatch({ type: 'leaveFight', id: 'spy-1', why: 'surrendered' }));
  ok(g.view().campaign.npcs.kella.captured && g.context().prisoners.some(x => x.name.startsWith('Spy')), 'kella captured');
  must(g.dispatch({ type: 'startEncounter', encounter: 'orcs', runAuto: false }));
  must(g.dispatch({ type: 'endEncounter', encounter: 'orcs', how: 'fled' }));
  ok(!g.view().combat.active, 'ending the fight ends combat'); eq(g.view().campaign.encounters.orcs, 'defeated');
});
t('playtest: lost fights remember casualties; help, surprise, away', () => {
  const g = newGame('pt3'); must(g.dispatch({ type: 'addCharacter', character: Object.assign({}, hero, { name: 'Bo' }), control: 'auto' }));
  freePlay(g, temple());
  must(g.dispatch({ type: 'startEncounter', encounter: 'pack', runAuto: false, surprise: 'enemy' }));
  ok(g.log().some(e => /foes are surprised/.test(e.text)));
  must(g.dispatch({ type: 'damage', target: 'wolf-1', amount: 99 })); must(g.dispatch({ type: 'damage', target: 'wolf-2', amount: 3 }));
  const hurt = g.getCreature('wolf-2').hp;
  // the party walks away from the rest (a fight played on the sheet): the fight can be picked up later
  must(g.dispatch({ type: 'sheetCombatResult', report: { encounter: 'pack', enemies: [{ name: 'Wolf 1', slug: 'wolf', dead: true, hp: 0 }, { name: 'Wolf 2', slug: 'wolf', hp: hurt }, { name: 'Wolf 3', slug: 'wolf', hp: 11 }], party: [{ id: 'pc-1', hp: 5 }, { id: 'pc-2', hp: 5 }] } }));
  eq(g.view().campaign.encounters.pack, 'lost');
  must(g.dispatch({ type: 'startEncounter', encounter: 'pack', runAuto: false }));
  const wolves = g.creatures().filter(c => c.encounter === 'pack' && !c.dead);
  eq(wolves.length, 2, 'the dead wolf stays dead'); ok(wolves.some(w => w.hp === hurt), 'the hurt wolf is still hurt');
  must(g.dispatch({ type: 'endCombat' }));
  const r = must(g.dispatch({ type: 'sceneCheck', check: 'sneak' }));
  ok(r.events.some(e => /helps/.test(e.text)), 'the other member helps');
  must(g.dispatch({ type: 'setAway', id: 'pc-2' }));
  must(g.dispatch({ type: 'startEncounter', encounter: 'goblins', runAuto: false }));
  ok(!g.view().combat.order.includes('pc-2'), 'away member not in the fight');
});

const ROAD = { id: 'road', title: 'Road', encounters: [
  { id: 'goblins', title: 'Goblins', creatures: [{ ref: 'srd:goblin-warrior' }], defeat: { id: 'cap', type: 'capture', scene: 'cell' } },
  { id: 'orcs', title: 'Orcs', creatures: [{ ref: 'srd:warrior-infantry' }] }] };
const road = () => JSON.parse(JSON.stringify(ROAD));
t('sheet Battle view fights reach the campaign (sheetCombatResult)', () => {
  const g = freePlay(newGame('sheet'), road());
  // no encounter started: matched by creature kind in this scene; one goblin died
  must(g.dispatch({ type: 'sheetCombatResult', report: { round: 3, enemies: [{ name: 'Goblin Warrior', slug: 'goblin-warrior', hp: 0, maxHp: 10, dead: true }], party: [{ name: 'Tara', hp: 7, maxHp: 12 }] } }));
  eq(g.view().campaign.encounters.goblins, 'defeated'); eq(g.party()[0].hp, 7); ok(!g.view().combat.active);
  // walking away from the orcs leaves them for later, hurt
  must(g.dispatch({ type: 'sheetCombatResult', report: { encounter: 'orcs', round: 2, enemies: [{ name: 'Warrior', slug: 'warrior-infantry', hp: 3, maxHp: 9 }], party: [{ name: 'Tara', hp: 5 }] } }));
  eq(g.view().campaign.encounters.orcs, 'lost'); eq(g.view().campaign.survivors.orcs[0].hp, 3);
  // losing on the sheet: no rescue rule, the party is down and makes its death saves
  must(g.dispatch({ type: 'sheetCombatResult', report: { encounter: 'orcs', enemies: [{ name: 'Warrior', hp: 3 }], party: [{ name: 'Tara', hp: 0 }] } }));
  eq(g.party()[0].hp, 0); ok(!g.view().flags['party.defeated'] && !g.view().campaign.captured); eq(g.view().campaign.scene, 'road');
});
t('bridge queues sheet fights and drains them into a game', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  vm.runInThisContext(fs.readFileSync(path.join(dir, 'bridge.js'), 'utf8'), { filename: 'bridge.js' });
  ok(!SoloBridge.sheetCombatEnded({ enemies: [] }), 'no campaign, nothing queued');
  const g = freePlay(newGame('bridge'), road());
  store.soloDndEngineGame = g.toJSON();
  ok(SoloBridge.sheetCombatEnded({ round: 1, enemies: [{ name: 'Goblin Warrior', slug: 'goblin-warrior', dead: true, hp: 0 }], party: [] }));
  eq(SoloBridge.drain(g), 1); eq(g.view().campaign.encounters.goblins, 'defeated'); eq(SoloBridge.pending().length, 0);
  delete globalThis.localStorage; delete globalThis.SoloBridge;
});
t('simple trips: distance and way of travelling, logged with the time taken', () => {
  const g = newGame('trip'); must(g.dispatch({ type: 'loadModule' }));
  const h0 = g.view().campaign.hours;
  const r = must(g.dispatch({ type: 'trip', miles: 30, mode: 'foot' }));
  ok(/1 day 2 hours/.test(r.events.find(e => e.type === 'travel').text), '10 hours on foot at 8 a day: 1 day + 2 h');
  eq(g.view().campaign.hours - h0, 26);
  must(g.dispatch({ type: 'trip', miles: 96, mode: 'airship', to: 'Waterdeep' }));
  ok(g.view().campaign.journal.some(j => /96 miles to Waterdeep \(airship\): 12 hours/.test(j.text)), 'journal entry');
  must(g.dispatch({ type: 'trip', miles: 10, mode: 'griffon', mph: 10 }));
  ok(!g.dispatch({ type: 'trip', miles: 10, mode: 'teleport' }).ok, 'unknown mode without mph');
  ok(g.context().systems.world.modes.some(m => m.id === 'sailing-ship'));
});

t('bridge: campaign and sheet keep HP, rests, uses and loot in step', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  vm.runInThisContext(fs.readFileSync(path.join(dir, 'bridge.js'), 'utf8'), { filename: 'bridge.js' });
  const sheetChar = Object.assign({}, hero, { hp: '12', maxHp: '12', currency: { gp: '10' }, inventory: [], trackers: [{ name: 'Second Wind', max: 2, used: 0, recharge: 'short' }], spellSlots: { 1: { max: 2, used: 0 } } });
  const g = E.createGame({ seed: 'br' });
  must(g.dispatch({ type: 'addCharacter', character: sheetChar }));
  must(g.dispatch({ type: 'updateCreature', id: 'pc-1', patch: { resources: { 'Second Wind': { max: 2, used: 0, recharge: 'short' } } } }));
  must(g.dispatch({ type: 'loadModule' }));
  const P = { members: [{ id: 'pc-1', data: JSON.parse(JSON.stringify(sheetChar)) }], shared: {} };
  // campaign -> sheet: damage and loot
  must(g.dispatch({ type: 'damage', target: 'pc-1', amount: 5 })); must(g.dispatch({ type: 'gold', amount: 25 })); must(g.dispatch({ type: 'giveItem', item: 'Silver key' }));
  SoloBridge.publish(g);
  ok(SoloBridge.syncSheetParty(P), 'applied'); eq(P.members[0].data.hp, '7'); eq(P.members[0].data.currency.gp, '10', 'first link: purse already counted');
  ok(P.members[0].data.inventory.some(i => i.name === 'Silver key' && i.campaign), 'first link: an item found before the link reaches the sheet');
  must(g.dispatch({ type: 'gold', amount: 5 })); SoloBridge.publish(g); SoloBridge.syncSheetParty(P);
  eq(P.members[0].data.currency.gp, '15', 'later gold reaches the sheet'); 
  must(g.dispatch({ type: 'giveItem', item: 'Rope' })); SoloBridge.publish(g); SoloBridge.syncSheetParty(P);
  ok(P.members[0].data.inventory.some(i => i.name === 'Rope'), 'new items reach the sheet');
  // sheet -> campaign: an edit on the caught-up sheet wins
  P.members[0].data.hp = '3'; P.members[0].data.trackers[0].used = 1; store.soloDndParty = JSON.stringify(P);
  const r = SoloBridge.pullSheet(g); eq(r.synced, ['pc-1']); eq(g.getCreature('pc-1').hp, 3); eq(g.getCreature('pc-1').resources['Second Wind'].used, 1);
  // a stale sheet (behind the campaign) is not pulled
  must(g.dispatch({ type: 'heal', target: 'pc-1', amount: 2 })); SoloBridge.publish(g);
  eq(SoloBridge.pullSheet(g).synced, [], 'stale sheet ignored'); eq(g.getCreature('pc-1').hp, 5);
  SoloBridge.syncSheetParty(P); eq(P.members[0].data.hp, '5');
  // a rest on the sheet becomes a campaign rest (the clock moves)
  const h0 = g.view().campaign.hours; P.lastRest = { kind: 'long', ids: ['pc-1'], at: 123 }; store.soloDndParty = JSON.stringify(P);
  eq(SoloBridge.pullSheet(g).rested, 'long'); eq(g.view().campaign.hours - h0, 8); eq(g.getCreature('pc-1').hp, 12);
  eq(SoloBridge.pullSheet(g).rested, null, 'the same rest only once');
  delete globalThis.localStorage; delete globalThis.SoloBridge;
});
t('a rest by part of the party moves the clock once (sheet rest of 2 of 3, engine actors)', () => {
  const store = {}; globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } };
  vm.runInThisContext(fs.readFileSync(path.join(dir, 'bridge.js'), 'utf8'), { filename: 'bridge.js' });
  const g = E.createGame({ seed: 'part' }); ['A', 'B', 'C'].forEach(name => must(g.dispatch({ type: 'addCharacter', character: Object.assign({}, hero, { name }) })));
  must(g.dispatch({ type: 'loadModule' })); ['pc-1', 'pc-2', 'pc-3'].forEach(id => must(g.dispatch({ type: 'damage', target: id, amount: 10 })));
  const clock = () => [g.view().time, g.view().campaign.hours];
  SoloBridge.publish(g); const P = { members: ['pc-1', 'pc-2', 'pc-3'].map((id, i) => ({ id, data: Object.assign({}, hero, { name: 'ABC'[i], hp: '18', inventory: [] }) })), shared: {} }; ok(SoloBridge.syncSheetParty(P), 'linked');
  let [t0, h0] = clock(); P.lastRest = { kind: 'long', ids: ['pc-1', 'pc-2'], at: 7 }; store.soloDndParty = JSON.stringify(P);
  eq(SoloBridge.pullSheet(g).rested, 'long'); let [t1, h1] = clock();
  eq([t1 - t0, h1 - h0], [8 * 3600, 8], 'the campaign passes 8 hours, not 16');
  eq(['pc-1', 'pc-2', 'pc-3'].map(id => g.getCreature(id).hp), [12, 12, 2], 'the two who rested heal, the third does not');
  eq(g.getCreature('pc-2').lastLongRest, g.getCreature('pc-1').lastLongRest, 'both Long Rests end at the same time');
  ok(!g.dispatch({ type: 'longRest', actors: ['pc-1', 'pc-2'] }).ok, 'the 16-hour rule still applies to them');
  [t0, h0] = clock(); must(g.dispatch({ type: 'shortRest', actors: ['pc-2', 'pc-3'] })); [t1, h1] = clock();
  eq([t1 - t0, h1 - h0], [3600, 1], 'a Short Rest of two: 1 hour');
  [t0, h0] = clock(); must(g.dispatch({ type: 'shortRest' })); [t1, h1] = clock(); eq([t1 - t0, h1 - h0], [3600, 1], 'the whole party: 1 hour, as before');
  [t0, h0] = clock(); must(g.dispatch({ type: 'shortRest', actor: 'pc-1' })); [t1, h1] = clock(); eq([t1 - t0, h1 - h0], [3600, 1], 'one hero: 1 hour, as before');
  delete globalThis.localStorage; delete globalThis.SoloBridge;
});
t('run 3: a sheet report without the foes that fled still wins the fight', () => {
  const g = freePlay(newGame('r3'), temple());
  must(g.dispatch({ type: 'sheetCombatResult', report: { encounter: 'goblins', round: 3, enemies: [{ name: 'Goblin Warrior 1', slug: 'goblin-warrior', hp: 0, dead: true }], party: [{ id: 'pc-1', hp: 4 }] } }));
  eq(g.view().campaign.encounters.goblins, 'defeated', 'the unlisted goblin fled');
  ok(!g.log().some(e => e.type === 'order'), 'no phantom initiative');
});
t('run 3: a stable character wakes with 1 HP after 1d4 hours', () => {
  const g = E.createGame({ seed: 'wake' }); must(g.dispatch({ type: 'addCharacter', character: hero }));
  must(g.dispatch({ type: 'damage', target: 'pc-1', amount: 12 })); must(g.dispatch({ type: 'stabilize', target: 'pc-1', method: 'spare' }));
  must(g.dispatch({ type: 'loadModule' })); must(g.dispatch({ type: 'advanceTime', hours: 4 }));
  eq(g.getCreature('pc-1').hp, 1); ok(!g.getCreature('pc-1').conditions.unconscious);
});
t('tidy up: fallen foes leave the table, the log and history are trimmed', () => {
  const g = freePlay(newGame('tidy'), sceneOf('gate'));
  must(g.dispatch({ type: 'startEncounter', encounter: 'rats', runAuto: false }));
  g.creatures().filter(c => c.encounter === 'rats').forEach(c => must(g.dispatch({ type: 'damage', target: c.id, amount: 99 })));
  must(g.dispatch({ type: 'tidyUp', history: 2 }));
  ok(!g.creatures().some(c => c.encounter === 'rats'), 'dead rats gone'); eq(g.view().history.length, 3); ok(g.view().historyTrimmed > 0);
  ok(E.undo(Object.assign(Object.create(g), { undo: () => false })) !== undefined, 'undo after a reload does not replay a trimmed history');
});
t('campaign level is the party level, not the pack start level', () => {
  const g = E.createGame({ seed: 'lv' }); must(g.dispatch({ type: 'addCharacter', character: Object.assign({}, hero, { level: 3 }), control: 'auto' }));
  must(g.dispatch({ type: 'loadModule', module: 'sandbox' })); eq(g.view().campaign.level, 3, 'free play keeps level 3');
  const g2 = E.createGame({ seed: 'lv' }); must(g2.dispatch({ type: 'loadModule' })); eq(g2.view().campaign.level, 1, 'no party: level 1');
  const g3 = E.createGame({ seed: 'lv' }); ['A', 'B'].forEach((name, i) => must(g3.dispatch({ type: 'addCharacter', character: Object.assign({}, hero, { name, level: 2 + 2 * i }), control: 'auto' })));
  must(g3.dispatch({ type: 'loadModule' })); eq(g3.view().campaign.level, 4, 'mixed party: the highest level, as milestones use');
});

// A save made while test-vale ran scene by scene (as the scripted engine wrote it), at the mill.
function scriptedSave() {
  const g = newGame('old'); must(g.dispatch({ type: 'gold', amount: 0 }) && { ok: true });
  const st = JSON.parse(g.toJSON());
  st.flags = { 'rats.dead': true, 'party.captured': true };
  st.history = [{ type: 'addCharacter', character: hero }, { type: 'loadModule', module: 'test-vale' }, { type: 'goTo', scene: 'mill' }];
  st.campaign = { module: 'test-vale', version: '1', chapter: 'c1', scene: 'mill', prevScene: 'gate', visited: { gate: true, mill: true }, encounters: { rats: 'defeated' }, checks: { search: 'success' },
    choices: { 'help-miller': true }, quests: { mill: { status: 'done', steps: { talk: true, key: true } } }, npcs: { miller: { attitude: 'friendly', met: true } }, clues: ['key'],
    milestones: ['c1#0', 'c1#1'], chaptersDone: [], level: 3, hours: 30, leveling: 'milestone', captured: true, gearTaken: { n: 1, text: 'gone' }, timers: { tower: 40 }, pendingTidy: { kind: 'chapter', id: 'c1' },
    journal: [{ day: 1, hour: 10, scene: 'gate', kind: 'milestone', text: 'Reached level 2: Cleared the gate' }, { day: 2, hour: 6, scene: 'mill', kind: 'note', text: 'The miller smiles.' }],
    milestoneLog: [{ id: 'ms1', text: 'Saved the mill', day: 2, hour: 6, level: 3 }], looted: {}, extraScenes: [{ id: 'gen.1', title: 'Hut', generated: true, exits: [{ to: 'mill', label: 'Back' }] }], extraRev: 1,
    links: { mill: [{ to: 'gen.1', label: 'Hut', hours: 1 }], gate: [{ to: 'gen.1', label: 'Hut' }] }, world: { location: null, gold: 42, items: [{ uid: 'i1', id: 'rope', name: 'Rope' }], factions: {}, journey: null, nextUid: 2 }, solo: { solo: { x: 1 } } };
  return st;
}
t('an old scripted save loads as Free play: party, journal, milestones, purse and place kept', () => {
  const st = scriptedSave();
  const g = E.createGame({ state: st });
  const v = g.view(), c = v.campaign;
  eq(c.module, 'sandbox'); eq(c.convertedFrom, 'test-vale'); eq(c.scene, 'mill'); eq(c.level, 3); eq(c.hours, 30);
  eq(g.party().map(p => p.name), ['Tara']); eq(c.world.gold, 42); eq(c.world.items.length, 1); eq(c.solo.solo.x, 1);
  ok(c.journal.some(j => /miller smiles/.test(j.text)) && /Now Free play: The Test Vale/.test(c.journal[c.journal.length - 1].text), 'journal kept, with a note');
  eq(c.milestoneLog.map(m => m.text), ['Cleared the gate', 'Found the key', 'Saved the mill'], 'the chapter milestones join the ⭐ list');
  eq(c.milestoneLog[0].day, 1, 'with the day the journal gives'); eq(c.milestoneLog[1].day, null);
  ['quests', 'clues', 'choices', 'milestones', 'chapter', 'captured', 'gearTaken', 'timers', 'pendingTidy', 'prevScene'].forEach(k => ok(!c[k] || k === 'chapter', `${k} gone`));
  eq(c.legacy.quests.mill.status, 'done'); eq(c.legacy.flags['rats.dead'], true); eq(c.legacy.history.length, 3); eq(c.legacy.sceneTitle, 'Mill');
  eq(v.flags, {}); eq(v.history, []); eq(v.historyTrimmed, 3);
  // the mill is a place of its own now: its check keeps its result, no exits or script come with it
  const ctx = g.context(); eq(ctx.scene.title, 'Mill'); eq(ctx.checks.find(k => k.id === 'search').result, 'success');
  const mill = c.extraScenes.find(x => x.id === 'mill'); ok(mill.converted && !mill.choices && !mill.exits.length); eq(mill.npcs, ['miller'], 'its people stay');
  eq(ctx.npcs.map(n => n.name), ['Old Miller'], 'People here: the module NPC');
  const loot = ctx.treasure.find(x => x.after === 'search'); ok(loot && loot.gold === 5 && loot.taken, 'the check\'s loot is a treasure line, already taken (the script gave it): ' + JSON.stringify(ctx.treasure));
  eq(ctx.exits.map(x => x.scene), ['gen.1'], 'a link made in play still works');
  must(g.dispatch({ type: 'goTo', scene: 'gen.1' })); eq(g.context().exits.map(x => x.scene), ['mill'], 'and leads back');
  must(g.dispatch({ type: 'milestone', text: 'New one' })); eq(g.view().campaign.milestoneLog.length, 4);
  ok(E.undo(Object.assign(Object.create(g), { undo: () => false })).view().campaign, 'undo after a reload keeps the game (nothing to replay)');
  // loading it again changes nothing more
  const again = E.createGame({ state: JSON.parse(g.toJSON()) }); eq(again.view().campaign.legacy.module, 'test-vale'); eq(again.view().campaign.milestoneLog.length, 4);
});
t('an old scripted save whose module is not loaded starts at the open start', () => {
  const st = scriptedSave(); st.campaign.module = 'gone-module'; st.campaign.scene = 'somewhere';
  const g = E.createGame({ state: st }); const c = g.view().campaign;
  eq(c.module, 'sandbox'); eq(c.scene, 'start'); eq(c.legacy.title, 'gone-module'); eq(c.milestoneLog.map(m => m.text), ['c1#0', 'c1#1', 'Saved the mill']);
  eq(g.context().scene.id, 'start'); eq(g.context().exits, [], 'links from a module scene are gone');
});
t('scene pack areas bring their people and a check\'s loot (taken once the check succeeds)', () => {
  let g, seed = 0, okRun = null, badRun = null;
  for (; seed < 40 && !(okRun && badRun); seed++) {
    g = newGame('pk' + seed); must(g.dispatch({ type: 'loadModule' }));
    must(g.dispatch({ type: 'useScenePack', module: 'test-vale', site: 'places', go: true }));
    if (g.context().scene.id !== 'pack.test-vale.mill') must(g.dispatch({ type: 'goTo', scene: 'pack.test-vale.mill', force: true }));
    const ctx = g.context(); eq(ctx.npcs.map(n => [n.id, n.name, n.attitude]), [['miller', 'Old Miller', 'indifferent']], 'People here');
    ok(g.view().campaign.npcs.miller.met, 'met');
    const i = ctx.treasure.findIndex(x => x.after === 'pack.test-vale.search'); ok(i >= 0 && ctx.treasure[i].gold === 5 && ctx.treasure[i].available === false, JSON.stringify(ctx.treasure));
    ok(!g.dispatch({ type: 'takeTreasure', index: i }).ok, 'locked before the check');
    must(g.dispatch({ type: 'sceneCheck', check: 'pack.test-vale.search' }));
    const won = g.view().campaign.checks['pack.test-vale.search'] === 'success', r = g.dispatch({ type: 'takeTreasure', index: i });
    if (won) { ok(r.ok && g.context().systems.world.gold === 5 && g.context().treasure[i].taken, 'taken after the check'); okRun = g; }
    else { ok(!r.ok && g.context().treasure[i].available === false, 'a failed check keeps it locked'); badRun = g; }
  }
  ok(okRun, 'a seed where the check succeeds');
  // an area added before areas carried their people still shows them (from the module), without changing the save
  const st = JSON.parse(okRun.toJSON()); st.campaign.extraScenes.forEach(x => delete x.npcs);
  const old = E.createGame({ state: st }); eq(old.context().npcs.map(n => n.name), ['Old Miller']); ok(!old.view().campaign.extraScenes.some(x => x.npcs), 'save unchanged');
});
if (process.env.DBG) globalThis.__dbg = 1;
console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
