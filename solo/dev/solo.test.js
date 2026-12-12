// Run from the SoloPlay folder: node solo/dev/solo.test.js
// Tests the solo-play systems (with and without the private tables) and the engine hooks.
const path = require('path'), fs = require('fs'), vm = require('vm');
const root = path.join(__dirname, '..', '..');
const load = f => { const p = path.join(root, f); if (fs.existsSync(p)) { vm.runInThisContext(fs.readFileSync(p, 'utf8'), { filename: f }); return true; } return false; };
['engine/rng.js', 'engine/rules.js', 'engine/monsters.js', 'engine/core.js', 'engine/dev/fight.js', 'engine/module.js'].forEach(load);
load('engine/world.js');
load('solo/solo.js');
const E = globalThis.SRDEngine;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };
const must = r => { if (!r.ok) throw new Error(r.error); return r; };
const hero = { name: 'Tara', level: 3, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true }, skills: { athletics: true, survival: true }, ac: 18, hp: 28, maxHp: 28, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] };

function suite(label) {
  t(`${label}: oracle answers and logs`, () => {
    const s = E.createSolo({ seed: 'a' });
    for (const l of ['impossible', 'possible', 'certain']) { const r = s.ask('Q?', l); ok(r.answer && r.entry, 'no answer'); }
    ok(s.state.journal.length === 3);
  });
  t(`${label}: likelihood shifts answers`, () => {
    const s = E.createSolo({ seed: 'b' });
    let yesC = 0, yesI = 0;
    for (let i = 0; i < 200; i++) { if (/^Yes/.test(s.ask('', 'certain', { log: false }).answer)) yesC++; if (/^Yes/.test(s.ask('', 'impossible', { log: false }).answer)) yesI++; }
    ok(yesC > 150 && yesI < 50, `certain ${yesC} impossible ${yesI}`);
  });
  t(`${label}: same seed, same results`, () => {
    const a = E.createSolo({ seed: 'same' }), b = E.createSolo({ seed: 'same' });
    ok(JSON.stringify([a.npc().summary, a.quest().title, a.explore('room').text]) === JSON.stringify([b.npc().summary, b.quest().title, b.explore('room').text]));
  });
  t(`${label}: save and reload continue the dice`, () => {
    const a = E.createSolo({ seed: 'c' }); a.ask('x'); const saved = a.getState();
    const b = E.createSolo({ state: saved }); ok(JSON.stringify(a.ask('y').raw) === JSON.stringify(b.ask('y').raw));
  });
  t(`${label}: every table rolls`, () => {
    const s = E.createSolo({ seed: 'd' });
    Object.keys(s.tables()).forEach(id => { for (let i = 0; i < 20; i++) { const r = s.roll(id); ok(typeof r.text === 'string' && !r.missing, id); } });
  });
  t(`${label}: generators run`, () => {
    const s = E.createSolo({ seed: 'e' });
    for (let i = 0; i < 15; i++) { s.randomEvent({ env: ['wilderness', 'urban', 'dungeon'][i % 3] }); s.npc(); s.quest(); s.villain(); s.explore(['room', 'roomSpecial', 'passage', 'wild', 'wildSpecial'][i % 5]); s.travelDay({ terrain: 'hills' }); s.cityStep({ district: 'arcane' }); s.tavern(); s.skillChallenge(); s.sceneCheck(); }
    s.dungeonStart(); for (let i = 0; i < 20; i++) s.dungeonStep(i % 2 ? 'room' : 'passage');
    ok(s.state.threads.length > 10);
    ok(s.recap().text.startsWith('Previously'));
  });
  t(`${label}: encounters fit the budget`, () => {
    const s = E.createSolo({ seed: 'f' });
    for (const lv of [1, 3, 5, 10]) for (const d of ['easy', 'medium', 'hard', 'deadly']) for (const env of ['forest', 'dungeon', 'urban', 'desert', 'swamp']) {
      const enc = s.buildEncounter(d, { env, levels: [lv] }); ok(enc.monsters.length, `${lv} ${d} ${env}`);
      enc.monsters.forEach(m => ok(E.MONSTERS[m.slug], m.slug));
    }
  });
  t(`${label}: monster minds`, () => {
    const s = E.createSolo({ seed: 'g' });
    const foes = [1, 2, 3].map(i => ({ id: 'm' + i, name: 'Bandit ' + i, hp: 11, maxHp: 11, cr: '1/8', type: 'Humanoid' }));
    s.startCombat(foes);
    foes.forEach(f => ok(s.mind(f.id).tag));
    const kinds = new Set();
    for (let r = 0; r < 40; r++) { s.newRound(); foes.forEach(f => { s.monsterHurt(f, 2, false); const p = s.monsterTurn({ ...f, hp: Math.max(1, 11 - r) }, { attacks: [{ name: 'Scimitar', avg: 4 }, { name: 'Light Crossbow', avg: 5, ranged: true }], targets: [{ id: 'pc-1', hp: 20, maxHp: 28 }] }); kinds.add(p.action); }); }
    ok(kinds.has('attack'), [...kinds].join());
    s.endCombat(); ok(!s.mind('m1'));
  });
  t(`${label}: Dungeon Oracle draws every location once, boss last`, () => {
    const s = E.createSolo({ seed: 'h' });
    const mod = { id: 'm', title: 'M', locations: [1, 2, 3, 4, 5, 6].map(i => ({ id: String(i), name: 'L' + i, features: ['f' + i], creatures: [{ name: 'c' + i, mobility: 50 }] })).concat([{ id: 'B', name: 'Boss', boss: true }]) };
    s.startModule(mod); const seen = [];
    for (let i = 0; i < 8; i++) { const r = s.enterLocation(mod); if (r) seen.push(r.location.id); }
    ok(seen.length === 7 && seen[6] === 'B' && new Set(seen).size === 7, seen.join());
  });
  t(`${label}: finds rollable checks in text`, () => {
    const s = E.createSolo({ seed: 'i' });
    const a = s.findActions('Make a DC 13 + tier Strength (Athletics) check or take 2d6 bludgeoning damage. DC 12 Wisdom saving throw.');
    ok(a.find(x => x.type === 'check' && x.skill === 'athletics' && x.dc === 14) && a.find(x => x.type === 'save' && x.ability === 'wis') && a.find(x => x.type === 'damage'), JSON.stringify(a));
  });
}
const packs = globalThis.SoloTables;
globalThis.SoloTables = { packs: {} };
suite('generic tables');
if (load('solo/tables-private.js')) { suite('private tables'); } else console.log('(solo/tables-private.js not found: private suite skipped)');

// ---- engine hooks ----
t('engine: solo actions work without a campaign', () => {
  const g = E.createGame({ seed: 'eng' });
  must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' }));
  must(g.dispatch({ type: 'askOracle', question: 'Is it raining?', likelihood: 'likely' }));
  must(g.dispatch({ type: 'soloNpc' })); must(g.dispatch({ type: 'soloQuest' })); must(g.dispatch({ type: 'soloExplore', area: 'room' }));
  must(g.dispatch({ type: 'soloTravel', terrain: 'forest' }));
  const st = g.getState(); ok(st.solo && st.solo.solo && st.solo.solo.journal.length >= 5);
  ok(E.toolSchemas().some(x => (x.name || (x.function || {}).name) === 'askOracle'));
});
t('engine: replay gives the same oracle answers', () => {
  const run = () => { const g = E.createGame({ seed: 'rep' }); g.dispatch({ type: 'askOracle', question: 'a' }); g.dispatch({ type: 'soloNpc' }); return JSON.stringify(g.getState().solo); };
  ok(run() === run());
});
t('engine: monsters get intentions and follow tactics', () => {
  let fled = 0, notes = 0;
  for (let k = 0; k < 6; k++) {
    const g = E.createGame({ seed: 'tac' + k });
    must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' }));
    must(g.dispatch({ type: 'spawn', monster: 'bandit', count: 3 }));
    must(g.dispatch({ type: 'soloEncounter', difficulty: 'easy', env: 'forest' }));
    const r = must(g.dispatch({ type: 'startCombat', runAuto: true }));
    (r.events || []).forEach(e => { if (/🧠/.test(e.text)) notes++; });
    const st = g.getState();
    Object.values(st.creatures).filter(c => c.side === 'enemy' && c.hp > 0).forEach(c => ok(c.intention, 'no intention on ' + c.name));
    for (let i = 0; i < 30 && g.getState().combat.active; i++) { const x = g.dispatch({ type: 'advance' }); if (!x.ok) break; (x.events || []).forEach(e => { if (/🧠/.test(e.text)) notes++; if (/flees/.test(e.text)) fled++; }); }
  }
  ok(notes > 0, 'policy never ran');
});
t('engine: Dungeon Oracle on a scene pack', () => {
  const pack = { id: 'tiny', title: 'Tiny', version: '1', start: 's1', scenes: [1, 2, 3, 4].map(i => ({ id: 's' + i, title: 'Room ' + i, environment: 'dungeon', features: ['Statue ' + i], exits: [] })).concat([{ id: 'boss', title: 'Lair', tags: ['boss'], exits: [] }]) };
  E.registerModule(pack);
  const g = E.createGame({ seed: 'do' });
  must(g.dispatch({ type: 'addCharacter', character: hero }));
  must(g.dispatch({ type: 'soloSettings', patch: { dungeonOracle: true } }));
  must(g.dispatch({ type: 'loadModule' }));
  must(g.dispatch({ type: 'useScenePack', module: 'tiny', site: 'places' }));
  const order = [];
  // five areas, the boss last
  for (let i = 0; i < 5; i++) { must(g.dispatch({ type: 'soloNextArea', chapter: 'pack:tiny:places' })); order.push(g.getState().campaign.scene); }
  ok(order[4] === 'pack.tiny.boss' && new Set(order).size === 5 && order.every(x => x.startsWith('pack.tiny.')), order.join());
  must(g.dispatch({ type: 'soloNextArea', chapter: 'pack:tiny:places' }));
  ok(g.getState().campaign.solo.solo.journal.slice(-1)[0].text.includes('Every area'), 'no end-of-deck note');
  ok(g.getState().campaign.solo.solo.journal.some(e => e.kind === 'module'));
});
// ---- playtest regressions (SKT chapter 1) ----
E.registerModule({ id: 'pt', title: 'Playtest', version: '1', start: 'yard',
  npcs: [{ id: 'kella', name: 'Kella Darkhope', statblock: 'srd:spy', attitude: 'indifferent' }, { id: 'zephyros', name: 'Zephyros', attitude: 'friendly' }],
  scenes: [{ id: 'yard', title: 'Yard', exits: [], encounters: [{ id: 'yard.kella', title: 'Kella', creatures: [{ ref: 'spy', name: 'Kella', npc: 'kella' }] }] }, { id: 'gate', title: 'Gate', exits: [] }] });
// Free play at the Yard (a scene pack area)
function ptGame(seed) { const g = E.createGame({ seed }); must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' })); must(g.dispatch({ type: 'loadModule' })); must(g.dispatch({ type: 'useScenePack', module: 'pt', site: 'places', go: true })); return g; }
t('playtest: a foe that surrenders stays as a prisoner (leaveFight)', () => {
  const c = { id: 'm9', name: 'Kella', kind: 'npc', side: 'enemy', monster: 'srd:spy', intention: 'surrendered', hp: 3, maxHp: 27 };
  const plan = E.solo.policy(c, { campaign: { module: 'pt' }, foes: [], allies: [], round: 2, roll: () => 10 });
  ok(!plan.some(a => a.type === 'remove'), 'surrender must not delete the creature: ' + JSON.stringify(plan));
  const fled = E.solo.policy(Object.assign({}, c, { intention: 'fled' }), { campaign: { module: 'pt' }, foes: [], allies: [], round: 2, roll: () => 10 });
  ok(plan.some(a => a.type === 'leaveFight' && a.why === 'surrendered'), JSON.stringify(plan)); ok(fled.some(a => a.type === 'leaveFight' && a.why === 'fled'), JSON.stringify(fled));
});
t('playtest: an all-surrendered encounter ends (engine leaveFight) or leaves a prisoner', () => {
  const g = ptGame('pt1');
  must(g.dispatch({ type: 'startEncounter', encounter: 'pack.pt.yard.kella', runAuto: false }));
  const foe = Object.values(g.getState().creatures).find(x => x.side === 'enemy');
  must(g.dispatch({ type: 'updateCreature', id: foe.id, patch: { intention: 'surrendered' } }));
  for (let i = 0; i < 6 && g.getState().combat.active; i++) { const x = g.dispatch({ type: 'advance' }); if (!x.ok) break; }
  const st = g.getState(); const k = st.creatures[foe.id];
  ok((st.campaign.npcs.kella || {}).captured, 'Kella not marked captured');
  ok(st.campaign.encounters['pack.pt.yard.kella'] === 'defeated', 'encounter still ' + st.campaign.encounters['pack.pt.yard.kella']); ok(k && k.gone === 'surrendered', 'prisoner missing'); ok(!st.combat.active, 'combat still running');
});
t('playtest: engine oracle lines show the d20 roll', () => {
  const g = ptGame('pt2');
  const r = must(g.dispatch({ type: 'askOracle', question: 'Did we surprise Gwerk?', likelihood: 'likely' }));
  const line = (r.events || []).map(e => e.text).join('\n');
  ok(/d20 \d+/.test(line), line);
});
t('playtest: NPC reaction questions use names and grammar', () => {
  const g = ptGame('pt3');
  must(g.dispatch({ type: 'soloReaction', npc: 'zephyros' }));
  const j = g.getState().campaign.solo.solo.journal; ok(j[j.length - 1].title === 'Does Zephyros agree?', j[j.length - 1].title);
  const s = E.createSolo({ seed: 'q' }); ok(s.npcReaction({ name: 'The goblin cooks' }).entry.title === 'Do the goblin cooks agree?');
});
t('soloReaction: the NPC\'s attitude in this campaign sets the emotion modifier', () => {
  const g = ptGame('pt5'); const last = () => { const j = g.getState().campaign.solo.solo.journal; return j[j.length - 1].data.dice; };
  must(g.dispatch({ type: 'soloReaction', npc: 'zephyros' })); ok(/emotion 2 /.test(last()), 'module attitude (friendly): ' + last());
  must(g.dispatch({ type: 'attitude', npc: 'zephyros', attitude: 'hostile' }));
  must(g.dispatch({ type: 'soloReaction', npc: 'zephyros' })); ok(/emotion -4 /.test(last()), 'now hostile: ' + last());
  must(g.dispatch({ type: 'soloReaction', npc: 'zephyros', emotionMod: 1 })); ok(/emotion 1 /.test(last()), 'an explicit modifier wins: ' + last());
});
t('playtest: intentions are set without "updated (intention, boss)" lines', () => {
  const g = ptGame('pt4');
  const r = must(g.dispatch({ type: 'startEncounter', encounter: 'pack.pt.yard.kella' }));
  const st = g.getState(); const foe = Object.values(st.creatures).find(x => x.monster && x.side !== 'party');
  ok(foe && foe.intention, 'no intention');
  ok(!(r.events || []).some(e => /updated \(intention/.test(e.text)), (r.events || []).map(e => e.text).join('\n'));
});
t('playtest: long time jumps get weather and fate', () => {
  const g = ptGame('pt5');
  must(g.dispatch({ type: 'advanceTime', hours: 48 }));
  const j = g.getState().campaign.solo.solo.journal; ok(j.some(e => e.title === '2 days pass' && /Day 2:/.test(e.text)), JSON.stringify(j.map(e => e.title)));
});
t('playtest: tactics never error over many fights', () => {
  let errs = [];
  for (let k = 0; k < 8; k++) {
    const g = E.createGame({ seed: 'many' + k });
    must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' }));
    must(g.dispatch({ type: 'spawn', monster: k % 2 ? 'goblin-warrior' : 'bandit', count: 3 }));
    const r = g.dispatch({ type: 'startCombat', runAuto: true }); let ev = r.events || [];
    for (let i = 0; i < 40 && g.getState().combat.active; i++) { const x = g.dispatch({ type: 'advance' }); if (!x.ok) break; ev = ev.concat(x.events || []); }
    errs = errs.concat(ev.filter(e => /policy error/i.test(e.text)).map(e => e.text));
  }
  ok(!errs.length, errs.join('\n'));
});
// ---- long campaigns: chapter upkeep ----
t('upkeep: compact folds old entries into a story-so-far and archives closed threads', () => {
  const s = E.createSolo({ seed: 'cmp' });
  for (let i = 0; i < 30; i++) s.note('Note ' + i, 'text ' + i);
  const q = s.quest(); s.npc({ name: 'Kella' });
  const t1 = s.state.threads.find(x => x.kind === 'quest'); s.updateThread(t1.id, { status: 'closed' });
  s.ask('Is it raining?');
  const sum = s.compact({ keep: 5, title: 'Chapter 1' });
  ok(sum && sum.kind === 'chapter' && /Your notes/.test(sum.text) && /Finished threads/.test(sum.text) && /^Day 1 · Chapter 1/.test(sum.text), sum && sum.text);
  ok(s.state.journal.length === 6 && s.state.journal[0].kind === 'chapter', s.state.journal.length);
  ok(!s.state.threads.some(x => x.status !== 'open') && s.state.archive.length === 1);
  ok(s.recap().recent[0].kind === 'chapter');
  for (let i = 0; i < 30; i++) s.note('More ' + i, 'x');
  s.compact({ keep: 5 }); ok(s.state.journal.filter(e => e.kind === 'chapter').length === 2, 'earlier summaries must stay');
});
t('upkeep: a full journal summarises instead of dropping entries', () => {
  const s = E.createSolo({ seed: 'cap', journalCap: 50 });
  for (let i = 0; i < 120; i++) s.note('N' + i, 'n');
  ok(s.state.journal.length <= 50 && s.state.journal.some(e => e.kind === 'chapter'), s.state.journal.length);
  ok(JSON.stringify(s.toJSON()).length < 20000);
});
console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
