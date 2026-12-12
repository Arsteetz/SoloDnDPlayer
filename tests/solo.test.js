// node tests/solo.test.js : the solo rules (engine/solo.js) on the site's engine, and a pack's soloTables section
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path');
globalThis.window = globalThis;
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.document = { addEventListener() {}, getElementById: () => null };
for (const f of ['engine/monsters.js', 'js/data.js', 'engine/spells.js', 'engine/rules.js', 'engine/features.js', 'engine/content.js', 'engine/solo.js', 'tracker/solo.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const E = globalThis.SRDEngine, log = [];
globalThis.TrackerApp = { state: () => ({ roster: [{ char: { level: 5 } }], log: [], enemies: [] }), log: t => log.push(t) };

// generic tables only: the oracle answers, the generators run, results reach the log
const s = globalThis.SoloUI.solo();
assert.ok(/Yes|No|Maybe/.test(s.ask('Locked?', 'likely').answer));
s.npc(); s.quest(); s.travelDay(); s.dungeonStart();
assert.equal(log.length, s.state.journal.length); assert.ok(/🔮/.test(log[0]));
assert.ok(s.buildEncounter('hard', { env: 'forest' }).monsters.length, 'SRD monsters for a level 5 party');

// a pack's soloTables adds its tables and oracles, and takes them away when it is removed
const r = E.content.register({ id: 'solo-test', name: 'Test tables', soloTables: { oracles: { mine: { name: 'Mine', die: 'd20', mods: {}, results: [[-99, 99, 'Always yes']] } }, tables: { 'my.t': { name: 'Mine', die: 'd4', rows: [[1, 4, 'A goat']] } } } });
assert.equal(r.problems.length, 0); assert.equal(s.roll('my.t').text, 'A goat'); assert.equal(s.ask('?', 'possible', { oracle: 'mine' }).answer, 'Always yes');
E.content.unregister('solo-test'); assert.ok(s.roll('my.t').missing);
console.log('solo tests passed');
