// Run from the SoloPlay folder: node engine/dev/worlds.test.js
// Tests the settings library (engine/setting.js): ready-made worlds from content packs
// ("settings" section), modules that belong to a world, sharing one world between
// campaigns (sync), deleted entries that stay deleted, and pack load order.
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..');
const run = f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f });
const dataJs = path.join(dir, '..', 'js', 'data.js');
const withContent = fs.existsSync(dataJs);
if (withContent) vm.runInThisContext(fs.readFileSync(dataJs, 'utf8'), { filename: 'data.js' });
['rng.js', 'rules.js', 'monsters.js', 'core.js'].concat(withContent ? ['spells.js', 'features.js', 'content.js'] : []).concat(['module.js', 'world.js']).forEach(run);
const E = globalThis.SRDEngine;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };
const must = r => { if (!r.ok) throw new Error(r.error); return r; };

// A setting pack that loads BEFORE setting.js (as content packs do on the page).
const PACK = { id: 'test-worlds', name: 'Test worlds', version: 1, settings: {
  'green-isles': { title: 'The Green Isles', summary: 'Islands of mist.', modules: ['isle-mod'],
    entries: [
      { type: 'place', name: 'Port Mire', region: 'West Isle', page: 12, summary: 'A wet harbor town.', tags: ['town'] },
      { type: 'npc', name: 'Captain Vell', role: 'harbor master', summary: 'Gruff.', secrets: 'Smuggles for the Tide Court.' },
      { type: 'faction', name: 'Tide Court', summary: 'Smugglers.' },
      { type: 'monster', name: 'Mist drake' },
      { type: 'bogus', name: 'Nope' }, { type: 'lore' }
    ],
    history: [{ when: 'Long ago', text: 'The isles rose from the sea.' }, 'The first lighthouse was lit.'] },
  'Bad Id': { title: 'x' }, 'no-title': {}
} };
if (withContent) E.content.register(PACK); else (E.settingPacks = []).push(PACK);
run(path.join('..', 'solo', 'solo.js'));
run('setting.js');
const S = E.setting;

const hero = { name: 'Tara', level: 1, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true }, skills: { athletics: true }, ac: 18, hp: 12, maxHp: 12, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] };
E.registerModule({ id: 'isle-mod', title: 'Mist over Port Mire', version: '1', start: 'dock', levels: [1, 3],
  npcs: [{ id: 'vell', name: 'Captain Vell', role: 'harbor master', attitude: 'indifferent' }],
  scenes: [{ id: 'dock', title: 'The docks', summary: 'Fog and rope.', npcs: ['vell'], exits: [] }, { id: 'light', title: 'The lighthouse', exits: [] }] });
// Free play with the module's places as a scene pack
const isle = g => { must(g.dispatch({ type: 'loadModule' })); must(g.dispatch({ type: 'useScenePack', module: 'isle-mod', site: 'places', go: true })); };
E.registerModule({ id: 'own-world-mod', title: 'Elsewhere', version: '1', start: 'a', setting: 'green-isles', scenes: [{ id: 'a', title: 'A field', exits: [] }] });
const newGame = seed => { const g = E.createGame({ seed }); must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' })); return g; };
const doc = g => g.view().setting;
const byName = (d, n) => d.entries.find(e => e.name === n);

t('a pack that loaded before setting.js still registers its world; bad worlds are reported', () => {
  ok(S.WORLDS['green-isles'], 'registered'); ok(!S.WORLDS['Bad Id'] && !S.WORLDS['no-title']);
  const w = S.WORLDS['green-isles']; eq(w.pack, 'test-worlds'); eq(w.entries.length, 4, 'entries without a valid type or name dropped');
  if (withContent) {
    const row = E.content.packs().find(p => p.id === 'test-worlds'); ok(row, 'listed in packs');
    const probs = E.content.problems('test-worlds').map(p => p.message).join(' | ');
    ok(/lowercase/.test(probs) && /needs a title/.test(probs) && /needs a name and a type/.test(probs), probs);
    ok(!E.content.problems('test-worlds').some(p => /unknown section/i.test(p.message)), 'settings is a known section');
  }
});

t('worldDoc: entries marked as setting material, history in the timeline, spoilers kept as secrets', () => {
  const d = S.worldDoc('green-isles');
  eq(d.title, 'The Green Isles'); eq(d.world, 'green-isles');
  const vell = byName(d, 'Captain Vell'); eq(vell.source, 'setting'); eq(vell.secrets, 'Smuggles for the Tide Court.');
  ok(vell.keys.includes('world:green-isles:npc:captain-vell'));
  eq(byName(d, 'Mist drake').type, 'creature'); eq(byName(d, 'Port Mire').page, 12);
  eq(d.log.filter(l => l.kind === 'history').map(l => l.text), ['Long ago: The isles rose from the sea.', 'The first lighthouse was lit.']);
  ok(!S.toMarkdown(d, { secrets: false }).includes('Smuggles'), 'player copy hides secrets');
  ok(S.toMarkdown(d).includes('World history'), 'history labelled');
});

t('modules belong to a world: by the world\'s list or the module\'s own setting field', () => {
  eq(S.worldOfModule('isle-mod'), 'green-isles'); eq(S.worldOfModule('own-world-mod'), 'green-isles'); eq(S.worldOfModule('sandbox'), null);
});

t('a campaign started in a world: scene pack places join the world\'s entries, no duplicates', () => {
  const g = newGame('w1');
  must(g.dispatch({ type: 'settingImport', doc: S.worldDoc('green-isles'), mode: 'replace', world: 'green-isles' }));
  isle(g);
  const d = doc(g); eq(d.world, 'green-isles');
  eq(d.entries.filter(e => e.name === 'Captain Vell').length, 1, 'the world NPC is there once');
  ok(byName(d, 'The docks'), 'module place added'); ok(byName(d, 'Tide Court'));
  eq(E.moduleContext(g).systems.setting.world, 'green-isles');
});

t('sharing a world: a second campaign syncs back, edits flow both ways, ids kept', () => {
  const lib = S.worldDoc('green-isles');
  const a = newGame('w2');
  must(a.dispatch({ type: 'settingImport', doc: lib, mode: 'replace', world: 'green-isles' }));
  must(a.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(a.dispatch({ type: 'settingEntry', entry: { type: 'place', name: 'Gull Rock', summary: 'Birds.' } }));
  const vellId = byName(doc(a), 'Captain Vell').id;
  must(a.dispatch({ type: 'settingEntry', entry: { id: vellId, summary: 'Gruff, owes the party.' } }));
  // the library copy takes in game A's document
  S.importDoc(lib, JSON.parse(JSON.stringify(doc(a))), 'sync');
  ok(byName(lib, 'Gull Rock'), 'new place in the world'); eq(byName(lib, 'Captain Vell').summary, 'Gruff, owes the party.');
  eq(byName(lib, 'Captain Vell').id, vellId, 'ids kept');
  const n = lib.entries.length; S.importDoc(lib, JSON.parse(JSON.stringify(doc(a))), 'sync'); eq(lib.entries.length, n, 'syncing twice adds nothing');
  // game B starts in the same world and sees A's discoveries
  const b = newGame('w3');
  must(b.dispatch({ type: 'settingImport', doc: JSON.parse(JSON.stringify(lib)), mode: 'replace', world: 'green-isles' }));
  isle(b);
  ok(byName(doc(b), 'Gull Rock')); eq(doc(b).campaigns.length, 2, 'campaigns of both games listed');
  must(b.dispatch({ type: 'settingEntry', entry: { type: 'npc', name: 'Wren', summary: 'Lamp keeper.' } }));
  S.importDoc(lib, JSON.parse(JSON.stringify(doc(b))), 'sync');
  ok(byName(lib, 'Wren')); eq(lib.entries.filter(e => e.name === 'Captain Vell').length, 1);
  // and game A can pull B's discoveries back in
  must(a.dispatch({ type: 'settingImport', doc: JSON.parse(JSON.stringify(lib)), mode: 'merge' }));
  ok(byName(doc(a), 'Wren'), 'A sees B\'s NPC'); eq(doc(a).entries.filter(e => e.name === 'Gull Rock').length, 1);
});

t('deleted entries stay deleted across games; recreating one by hand brings it back', () => {
  const lib = S.worldDoc('green-isles');
  const a = newGame('w4');
  must(a.dispatch({ type: 'settingImport', doc: lib, mode: 'replace', world: 'green-isles' }));
  must(a.dispatch({ type: 'settingRemove', id: byName(doc(a), 'Mist drake').id }));
  ok(!byName(doc(a), 'Mist drake')); ok((doc(a).removed || []).length === 1, 'tombstone kept');
  S.importDoc(lib, JSON.parse(JSON.stringify(doc(a))), 'sync');
  ok(!byName(lib, 'Mist drake'), 'gone from the world');
  S.importDoc(lib, S.worldDoc('green-isles'), 'merge');
  ok(!byName(lib, 'Mist drake'), 'a pack update does not bring it back');
  must(a.dispatch({ type: 'settingEntry', entry: { type: 'creature', name: 'Mist drake', summary: 'Back after all.' } }));
  ok(byName(doc(a), 'Mist drake'), 'you can add it again'); ok(!(doc(a).removed || []).length, 'tombstone lifted');
  S.importDoc(lib, JSON.parse(JSON.stringify(doc(a))), 'sync'); ok(byName(lib, 'Mist drake'));
});

t('merging entries leaves a tombstone for the old name; replay of a world game is exact', () => {
  const g = newGame('w5');
  must(g.dispatch({ type: 'settingImport', doc: S.worldDoc('green-isles'), mode: 'replace', world: 'green-isles' }));
  must(g.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'faction', name: 'Tide Courts', summary: 'dupe' } }));
  must(g.dispatch({ type: 'settingMerge', from: byName(doc(g), 'Tide Courts').id, into: byName(doc(g), 'Tide Court').id }));
  ok((doc(g).removed || []).some(x => x.name === 'Tide Courts'));
  const h = E.createGame({ seed: 'w5' }); g.view().history.forEach(a => h.dispatch(a));
  eq(JSON.stringify(doc(h)), JSON.stringify(doc(g)), 'replay');
});

t('starting a new campaign in a world (next) records only the new campaign', () => {
  const g = newGame('w6');
  must(g.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(g.dispatch({ type: 'settingImport', doc: S.worldDoc('green-isles'), mode: 'replace', world: 'green-isles', next: true }));
  isle(g);
  eq(doc(g).campaigns.map(c => c.module), ['sandbox']);
  must(g.dispatch({ type: 'settingReset', title: 'Fresh', next: true }));
  must(g.dispatch({ type: 'loadModule', module: 'sandbox' }));
  eq(doc(g).campaigns.map(c => c.module), ['sandbox']); eq(doc(g).title, 'Fresh');
  must(g.dispatch({ type: 'settingImport', doc: S.worldDoc('green-isles'), mode: 'replace', world: 'green-isles' }));
  eq(doc(g).campaigns.map(c => c.module), ['sandbox'], 'without next the running campaign is recorded in the new world');
});

t('unregistering a pack removes its worlds', () => {
  if (!withContent) return;
  E.content.register({ id: 'tmp-world', name: 'tmp', version: 1, settings: { 'tmp-land': { title: 'Tmp land', entries: [] } } });
  ok(S.WORLDS['tmp-land']); E.content.unregister('tmp-world'); ok(!S.WORLDS['tmp-land']);
  E.content.register({ id: 'tmp-world2', name: 'tmp2', version: 1, settings: { 'late-land': { title: 'Late', entries: [] } } });
  ok(S.WORLDS['late-land'], 'packs registered after setting.js load straight away');
});

t('the private Forgotten Realms pack (when present) loads cleanly and claims Storm King\'s Thunder', () => {
  const fr = path.join(dir, '..', 'modules', 'private', 'fr', 'pack.js');
  if (!fs.existsSync(fr)) return;
  vm.runInThisContext(fs.readFileSync(fr, 'utf8'), { filename: 'fr/pack.js' });
  const w = S.WORLDS['forgotten-realms']; ok(w, 'registered');
  if (withContent) eq(E.content.problems('forgotten-realms').filter(p => p.level === 'error').length, 0, 'no errors');
  eq(S.worldOfModule('skt'), 'forgotten-realms');
  const d = S.worldDoc('forgotten-realms');
  const names = d.entries.map(e => e.name); eq(new Set(names.map(n => n.toLowerCase())).size, names.length, 'no duplicate names');
  ok(d.entries.length > 100); ok(byName(d, 'Nightstone') && byName(d, 'Waterdeep') && byName(d, 'Lords\' Alliance'));
  ok(d.entries.filter(e => e.type === 'place').every(e => e.region && e.summary), 'every place has a region and summary');
});

console.log(`${pass} passed, ${fail} failed${withContent ? '' : ' (js/data.js missing: content.js not loaded)'}`);
if (fail) process.exit(1);
