// node tests/solo.test.js : the solo rules (engine/solo.js) on the site's engine, and a pack's soloTables section
const assert = require('assert'), vm = require('vm'), fs = require('fs'), path = require('path');
globalThis.window = globalThis;
const mem = {}; globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
globalThis.document = { addEventListener() {}, getElementById: () => null };
for (const f of ['engine/monsters.js', 'js/data.js', 'engine/spells.js', 'engine/rules.js', 'engine/features.js', 'engine/content.js', 'engine/solo.js', 'tracker/solo.js'])
  vm.runInThisContext(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), { filename: f });
const E = globalThis.SRDEngine, log = [];
globalThis.TrackerApp = { state: () => ({ roster: [{ char: { level: 5 } }], log: [], enemies: [] }), log: t => log.push(t), budgetParty: () => [{ name: 'Hero', level: 5 }], surprise() {} };   // budgetParty: the heroes only, no familiar

// generic tables only: the oracle answers, the generators run, results reach the log
const s = globalThis.SoloUI.solo();
assert.ok(/Yes|No|Maybe/.test(s.ask('Locked?', 'likely').answer));
s.npc(); s.quest(); s.travelDay(); s.dungeonStart();
assert.equal(log.length, s.state.journal.length); assert.ok(/🔮/.test(log[0]));
assert.ok(s.buildEncounter('hard', { env: 'forest' }).monsters.length, 'SRD monsters for a level 5 party');
// a built encounter stays inside the budget asked for: one level 5 hero is 500 / 750 / 1,100 XP
{ const R = E.rules, cap = { low: 500, moderate: 750, high: 1100 };
  for (const d of Object.keys(cap)) for (let i = 0; i < 100; i++) { const e = s.buildEncounter(d, { env: 'forest' }), xp = e.monsters.reduce((n, m) => n + m.count * R.XP_BY_CR[String(m.cr)], 0); assert.ok(xp <= cap[d], `${d}: ${xp} XP`); } }

// the oracle takes a die the player rolled; a flat % chance; keywords from one category
assert.ok(/your roll\) \+ 0 = 20/.test(s.ask('?', 'possible', { raw: 20 }).entry.data.dice));
assert.equal(s.chance('?', 60, { raw: 60 }).answer, 'Yes'); assert.equal(s.chance('?', 60, { raw: 61 }).answer, 'No');
const acts = s.table('generic.kw.action').list; assert.ok(s.keywords(6, { list: 'generic.kw.action' }).words.every(w => acts.includes(w)));

// story prompts: a twist touches a thread still in play, never one on hold; threads take a status and notes
const th = s.thread('quest', 'Find the bell'); s.updateThread(th.id, { status: 'hold', notes: 'ask the miller' });
s.state.threads.forEach(t => { if (t.id !== th.id) t.status = 'done'; });
assert.equal(s.story('twist').thread, null); assert.equal(s.state.threads.find(t => t.id === th.id).notes, 'ask the miller');
s.updateThread(th.id, { status: 'open' }); assert.equal(s.story('twist').thread.name, 'Find the bell'); assert.ok(/Keywords/.test(s.story('discovery').text));

// a published adventure on the table: every area comes up once, the final one last
const order = []; for (let i = 0; i < 6; i++) order.push(s.book('next', { n: 6, last: 2 }).book.visited.at(-1));
assert.deepEqual([...order].sort(), [1, 2, 3, 4, 5, 6]); assert.equal(order[5], 2); assert.ok(/Every area/.test(s.book('next', { n: 6, last: 2 }).text));
['written', 'creatures', 'wander'].forEach(k => assert.ok(s.book(k).text)); s.book('reset'); assert.equal(s.state.book, null);

// with no book loaded, every "describe the place" button has a table of the site's own to roll
const flat = r => [r, ...(r.children || []).flatMap(flat)];
for (let i = 0; i < 40; i++) {
  ['room', 'passage', 'door', 'stairs'].forEach(k => s.dungeonStep(k).results.forEach(r => flat(r).forEach(x => assert.ok(!x.missing, `${k}: ${x.id}`))));
  ['tunnel', 'cavern'].forEach(k => assert.ok(!s.caveStep(k).missing, k));
  assert.ok(/^A /.test(s.cityStep().text), 'a street is described');
}
['forest', 'grassland', 'hills', 'mountain', 'arctic', 'desert', 'swamp', 'coastal', 'underdark'].forEach(t => { s.state.world.terrain = t; assert.ok(!s.wildStep().missing && s.state.journal.at(-1).title.includes(t), t); });

// a pack's soloTables adds its tables and oracles, and takes them away when it is removed
const r = E.content.register({ id: 'solo-test', name: 'Test tables', soloTables: { oracles: { mine: { name: 'Mine', die: 'd20', mods: {}, results: [[-99, 99, 'Always yes']] } }, tables: { 'my.t': { name: 'Mine', die: 'd4', rows: [[1, 4, 'A goat']] } } } });
assert.equal(r.problems.length, 0); assert.equal(s.roll('my.t').text, 'A goat'); assert.equal(s.ask('?', 'possible', { oracle: 'mine' }).answer, 'Always yes');
E.content.unregister('solo-test'); assert.ok(s.roll('my.t').missing);
console.log('solo tests passed');
