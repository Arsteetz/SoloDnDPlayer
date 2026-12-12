// Run from the SoloPlay folder: node engine/dev/setting.test.js
// Tests the setting document (engine/setting.js): capture from play, solo results,
// the DM drawer harvest, edits, import/export and exact replay.
const path = require('path'), fs = require('fs'), vm = require('vm');
const dir = path.join(__dirname, '..');
['rng.js', 'rules.js', 'monsters.js', 'core.js', 'module.js', 'world.js'].forEach(f => vm.runInThisContext(fs.readFileSync(path.join(dir, f), 'utf8'), { filename: f }));
vm.runInThisContext(fs.readFileSync(path.join(dir, '..', 'solo', 'solo.js'), 'utf8'), { filename: 'solo.js' });
vm.runInThisContext(fs.readFileSync(path.join(dir, 'setting.js'), 'utf8'), { filename: 'setting.js' });
const E = globalThis.SRDEngine; const S = E.setting;
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log('FAIL', name, '\n  ', e.stack.split('\n').slice(0, 3).join('\n   ')); } };
const eq = (a, b, m) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${m || ''} expected ${JSON.stringify(b)} got ${JSON.stringify(a)}`); };
const ok = (v, m) => { if (!v) throw new Error(m || 'not ok'); };
const must = r => { if (!r.ok) throw new Error(r.error); return r; };

const hero = { name: 'Tara', level: 1, className: 'Fighter', stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true }, skills: { athletics: true, investigation: true }, ac: 18, hp: 12, maxHp: 12, hitDice: 'd10', weapons: [{ name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true }] };
E.registerModule({
  id: 'set-vale', title: 'The Setting Vale', version: '1', start: 'gate', levels: [1, 3],
  npcs: [{ id: 'miller', name: 'Old Miller', role: 'miller', attitude: 'indifferent', knows: ['where the key is'] }],
  factions: [{ id: 'guild', name: "Millers' Guild", start: 0 }],
  items: [{ id: 'mill-key', name: 'Mill key', notable: true, text: 'Opens the mill.' }],
  scenes: [
    { id: 'gate', title: 'Village gate', summary: 'A wooden gate.', environment: 'village', exits: ['mill'], dmNotes: 'Bandits watch it.', encounters: [{ id: 'rats', title: 'Rats in the hay', creatures: [{ ref: 'giant-rat', count: 2 }] }] },
    { id: 'mill', title: 'Mill', summary: 'A creaking mill.', npcs: ['miller'], factions: ['guild'], exits: ['gate'],
      checks: [{ id: 'search', label: 'Search', skill: 'investigation', dc: 1, onSuccess: { clues: ['key'] } }] },
    { id: 'raid', type: 'event', title: 'Event: Raiders at dawn', summary: 'Raiders ride in.' }
  ]
});
// Free play with the Setting Vale's places as a scene pack, at the Village gate
function play(seed = 'set-1') {
  const g = E.createGame({ seed });
  must(g.dispatch({ type: 'addCharacter', character: hero, control: 'auto' }));
  must(g.dispatch({ type: 'loadModule' }));
  must(g.dispatch({ type: 'useScenePack', module: 'set-vale', site: 'places', go: true }));
  return g;
}
const go = (g, id) => must(g.dispatch({ type: 'goTo', scene: 'pack.set-vale.' + id, force: true }));
const doc = g => g.view().setting;
const byName = (g, n) => doc(g).entries.find(e => e.name === n);

t('scene pack play builds places, factions, events and notable items', () => {
  const g = play();
  go(g, 'mill');
  must(g.dispatch({ type: 'sceneCheck', check: 'pack.set-vale.search' }));
  must(g.dispatch({ type: 'giveItem', item: 'mill-key' }));
  go(g, 'raid');
  const d = doc(g);
  eq(d.title, 'Untitled world', 'a scene pack does not name the world');
  eq(d.campaigns.length, 1);
  ok(byName(g, 'Village gate') && byName(g, 'Village gate').secrets === 'Bandits watch it.', 'gate + DM notes');
  ok(byName(g, 'Mill'), 'mill');
  const guild = byName(g, "Millers' Guild"); ok(guild && guild.type === 'faction' && guild.source === 'module', 'the scene brings in its faction, described by the module');
  ok(!byName(g, 'Event: Raiders at dawn') && d.log.some(l => /⚡ Raiders at dawn/.test(l.text)), 'an event is on the timeline, not a place');
  const key = byName(g, 'Mill key'); ok(key && key.type === 'item' && key.source === 'module', 'a module item is a notable item');
  eq(g.view().campaign.world.items[0].name, 'Mill key', 'the module names its item');
  ok(!d.entries.some(e => e.type === 'quest' || e.type === 'lore'), 'no scripted quests or clues');
  const miller = byName(g, 'Old Miller'); ok(miller && miller.type === 'npc' && miller.role === 'miller' && miller.source === 'module' && /where the key is/.test(miller.secrets), 'a scene pack area brings its module NPC: ' + JSON.stringify(miller));
});

t('fights: creatures met', () => {
  const g = play('set-2');
  ok(byName(g, 'Village gate'));
  const g2 = play('set-3');
  must(g2.dispatch({ type: 'startEncounter', encounter: 'pack.set-vale.rats' }));
  g2.creatures().filter(c => c.side === 'enemy').forEach(c => must(g2.dispatch({ type: 'damage', target: c.id, amount: 99 })));
  const rat = byName(g2, 'Giant Rat'); ok(rat, 'creature entry'); eq(rat.type, 'creature'); ok(/Fought 2 at Village gate/.test(rat.notes[0].text), rat.notes[0].text);
  ok(doc(g2).log.some(l => /defeated Rats in the hay/.test(l.text)));
});

t('free play: oracle, generators and threads become entries; replay is exact', () => {
  const g = E.createGame({ seed: 'free' });
  must(g.dispatch({ type: 'addCharacter', character: hero }));
  must(g.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(g.dispatch({ type: 'askOracle', question: 'Is the inn busy?', likelihood: 'likely' }));
  must(g.dispatch({ type: 'soloNpc', name: 'Wenna Vale' }));
  must(g.dispatch({ type: 'soloQuest' }));
  must(g.dispatch({ type: 'soloThread', kind: 'place', name: 'Blackwater Keep', notes: 'A ruined keep on the lake.' }));
  must(g.dispatch({ type: 'addScene', scene: { title: 'Mossy Shrine', summary: 'An old shrine.' }, go: true }));
  must(g.dispatch({ type: 'journal', kind: 'rumor', text: 'The Drowned King: wakes when the lake freezes.' }));
  must(g.dispatch({ type: 'soloThread', kind: 'npc', name: 'Wenna Vale', status: 'closed' }));
  const d = doc(g);
  eq(d.title, 'Untitled world');
  ok(!byName(g, 'Where the story begins'), 'free play placeholder start is not a place');
  const w = byName(g, 'Wenna Vale'); ok(w && w.type === 'npc' && w.fields && w.fields.race, 'generated NPC with fields'); eq(w.status, 'closed');
  eq(d.entries.filter(e => e.name === 'Wenna Vale').length, 1, 'one Wenna');
  ok(!/^Wenna Vale:/.test(w.summary), 'name not repeated in summary');
  ok(d.entries.some(e => e.type === 'quest' && e.source === 'generator'), 'quest from generator');
  ok(byName(g, 'Blackwater Keep') && byName(g, 'Blackwater Keep').type === 'place');
  ok(byName(g, 'Mossy Shrine') && byName(g, 'Mossy Shrine').source === 'play');
  const lore = byName(g, 'The Drowned King'); ok(lore && lore.type === 'lore' && lore.tags.includes('rumour'), 'player rumour');
  const orc = d.log.filter(l => l.kind === 'oracle'); eq(orc.length, 1); eq(orc[0].q, 'Is the inn busy?');
  eq(JSON.stringify(g.replay().view().setting), JSON.stringify(d), 'replay');
});

t('your edits stick; automatic updates only fill gaps and add notes', () => {
  const g = play('set-4');
  const gate = byName(g, 'Village gate');
  must(g.dispatch({ type: 'settingEntry', entry: { id: gate.id, summary: 'The gate my way.', region: 'North Vale', tags: ['home'], replaceTags: true } }));
  go(g, 'mill'); go(g, 'gate');
  const after = byName(g, 'Village gate');
  eq(after.summary, 'The gate my way.'); eq(after.region, 'North Vale'); ok(after.edited);
  must(g.dispatch({ type: 'settingEntry', entry: { id: gate.id, note: 'Rebuilt in stone.' } }));
  eq(byName(g, 'Village gate').notes.slice(-1)[0].text, 'Rebuilt in stone.');
  ok(!g.dispatch({ type: 'settingEntry', entry: { type: 'spaceship', name: 'X' } }).ok, 'bad type refused');
  ok(!g.dispatch({ type: 'settingEntry', entry: { type: 'npc' } }).ok, 'name needed');
});

t('merge, hide, remove, random, events, rename', () => {
  const g = play('set-5');
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'npc', name: 'Brother Aldric', summary: 'A hermit.' } }));
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'npc', name: 'Aldric the Grey', summary: 'Grey-robed.', tags: ['monk'] } }));
  const a = byName(g, 'Brother Aldric'), b = byName(g, 'Aldric the Grey');
  must(g.dispatch({ type: 'settingMerge', from: b.id, into: a.id }));
  const m = byName(g, 'Brother Aldric'); ok(!byName(g, 'Aldric the Grey')); ok(m.aliases.includes('Aldric the Grey')); ok(m.tags.includes('monk')); ok(m.notes.some(n => n.text === 'Grey-robed.'));
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'npc', name: 'aldric the grey', note: 'Seen again.' } }));
  eq(doc(g).entries.filter(e => e.type === 'npc' && /Aldric/.test(e.name)).length, 1, 'alias finds the merged entry');
  must(g.dispatch({ type: 'settingRandom', of: 'npc' }));
  ok(g.log().slice(-1)[0].text.startsWith('🎲 From the setting'));
  ok(!g.dispatch({ type: 'settingRandom', of: 'item' }).ok, 'empty type refused');
  must(g.dispatch({ type: 'settingEntry', entry: { id: m.id, hidden: true } }));
  ok(!S.toMarkdown(doc(g)).includes('Brother Aldric'), 'hidden left out of exports');
  must(g.dispatch({ type: 'settingRemove', id: m.id })); ok(!byName(g, 'Brother Aldric'));
  must(g.dispatch({ type: 'settingEvent', text: 'Long ago the vale was a lake.' }));
  must(g.dispatch({ type: 'settingMeta', title: 'Valemark', summary: 'Green hills and old water.' }));
  eq(doc(g).title, 'Valemark'); ok(doc(g).log.some(l => l.text === 'Long ago the vale was a lake.'));
});

t('visit: a setting place becomes a scene (or you go to its scene)', () => {
  const g = play('set-6');
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'place', name: 'Hollow Oak', summary: 'A huge hollow tree.', details: '• A rope ladder' } }));
  must(g.dispatch({ type: 'settingVisit', entry: byName(g, 'Hollow Oak').id }));
  eq(g.context().scene.title, 'Hollow Oak'); ok(g.context().scene.generated);
  ok(byName(g, 'Hollow Oak').keys.some(k => k.startsWith('scene:')), 'entry linked to its scene');
  eq(doc(g).entries.filter(e => e.name === 'Hollow Oak').length, 1);
  must(g.dispatch({ type: 'settingVisit', entry: byName(g, 'Village gate').id }));
  eq(g.context().scene.title, 'Village gate');
  ok(!g.dispatch({ type: 'settingVisit', entry: byName(g, 'Village gate').id }).ok, 'already there');
});

t('restarting a campaign keeps the setting and records the new run', () => {
  const g = play('set-7');
  go(g, 'mill');
  must(g.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(g.dispatch({ type: 'addScene', scene: { title: 'Far Isle' }, go: true }));
  const d = doc(g); eq(d.campaigns.length, 2); ok(byName(g, 'Mill')); eq(byName(g, 'Far Isle').c, 1);
  ok(S.toMarkdown(d).includes('Free play (no module), Day 1'), 'timeline names campaigns');
});

t('export and import: merge into another game, replace, game export', () => {
  const g = play('set-8');
  go(g, 'mill');
  must(g.dispatch({ type: 'settingMeta', title: 'The Setting Vale' }));
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'npc', name: 'Old Miller', summary: 'The miller.' } }));
  must(g.dispatch({ type: 'settingEntry', entry: { id: byName(g, 'Old Miller').id, note: 'Hums while he works.' } }));
  const file = JSON.parse(JSON.stringify(doc(g)));
  const h = E.createGame({ seed: 'other' });
  must(h.dispatch({ type: 'addCharacter', character: hero }));
  must(h.dispatch({ type: 'loadModule', module: 'sandbox' }));
  must(h.dispatch({ type: 'settingEntry', entry: { type: 'npc', name: 'Old Miller', summary: 'Retired now.' } }));
  must(h.dispatch({ type: 'settingImport', doc: file }));
  const hd = doc(h);
  eq(hd.entries.filter(e => e.name === 'Old Miller').length, 1, 'matched by name');
  const om = hd.entries.find(e => e.name === 'Old Miller'); eq(om.summary, 'Retired now.', 'your text kept'); ok(om.notes.some(n => n.text === 'Hums while he works.'));
  ok(hd.entries.find(e => e.name === 'Village gate').imported, 'imported marked');
  eq(hd.title, 'The Setting Vale'); ok(hd.campaigns.length >= 2);
  ok(hd.log.findIndex(l => /Arrived at Village gate/.test(l.text)) < hd.log.findLastIndex(l => /Free play/.test(l.text)), 'older history first (the imported game before this one)');
  must(h.dispatch({ type: 'settingImport', doc: file }));
  eq(doc(h).entries.length, hd.entries.length, 'importing twice adds nothing');
  must(h.dispatch({ type: 'settingImport', doc: { setting: file }, mode: 'replace' }));
  ok(!doc(h).entries.some(e => e.summary === 'Retired now.'), 'replaced');
  must(h.dispatch({ type: 'settingEntry', entry: { type: 'item', name: 'Brass key' } }));
  ok(!h.dispatch({ type: 'settingImport', doc: { nope: 1 } }).ok, 'bad file refused');
  const md = S.toMarkdown(doc(g)); ok(md.startsWith('# The Setting Vale')); ok(md.includes('## Places')); ok(md.includes('## People')); ok(md.includes('## Timeline'));
  const html = S.toHTML(doc(g), { date: 'today' }); ok(html.startsWith('<!DOCTYPE html>')); ok(/<a href="#e\d+">Old Miller<\/a>/.test(html) || html.includes('Old Miller'), 'cross links');
  ok(!S.toHTML({ title: '<script>x</script>', entries: [{ id: 'e1', type: 'npc', name: '<b>x</b>' }], log: [], campaigns: [] }).includes('<script>x'), 'escaped');
});

t('DM drawer harvest: baseline, new results, older results on request', () => {
  const g = play('set-9');
  const sheet = E.createSolo({ seed: 'sheet-1' });
  sheet.ask('Is the bridge out?', 'likely'); sheet.npc({ name: 'Old Pell' });
  let p = S.soloPending(null, sheet.toJSON(), { full: true });
  must(g.dispatch({ type: 'settingHarvest', key: 'sheet-1', baseline: true, top: p.top, threads: p.threads }));
  ok(!byName(g, 'Old Pell'), 'baseline takes nothing in');
  sheet.npc({ name: 'Mara Quill' }); sheet.ask('Does Mara know the way?', 'possible');
  p = S.soloPending(doc(g).seen.sheet, sheet.toJSON());
  eq(p.journal.length, 2); eq(p.threads.length, 1);
  must(g.dispatch({ type: 'settingHarvest', key: 'sheet-1', journal: p.journal, threads: p.threads, top: p.top }));
  ok(byName(g, 'Mara Quill'), 'new NPC'); ok(doc(g).log.some(l => l.q === 'Does Mara know the way?'));
  eq(S.soloPending(doc(g).seen.sheet, sheet.toJSON()).journal.length, 0, 'nothing pending');
  const all = S.soloPending(null, sheet.toJSON(), { full: true });
  must(g.dispatch({ type: 'settingHarvest', key: 'sheet-1', journal: all.journal.filter(e => +e.id.slice(1) <= doc(g).seen.sheet.base), threads: all.threads, older: true }));
  ok(byName(g, 'Old Pell'), 'older pulled in'); eq(doc(g).entries.filter(e => e.name === 'Mara Quill').length, 1);
  ok(doc(g).log.findIndex(l => l.q === 'Is the bridge out?') < doc(g).log.findIndex(l => l.q === 'Does Mara know the way?'), 'older first');
  ok(doc(g).seen.sheet.pulled);
});

t('works with no campaign at all, and the LLM context', () => {
  const g = E.createGame({ seed: 'bare' });
  must(g.dispatch({ type: 'settingEntry', entry: { type: 'faction', name: 'The Grey Hand', summary: 'Smugglers.' } }));
  must(g.dispatch({ type: 'askOracle', question: 'Do they pay well?' }));
  ok(byName(g, 'The Grey Hand')); ok(doc(g).log.some(l => l.kind === 'oracle'));
  const ctx = E.moduleContext(g).systems.setting; eq(ctx.counts.faction, 1); ok(ctx.facts.length === 1);
  ok(E.ACTIONS.settingEntry && E.toolSchemas().some(x => (x.name || (x.function || {}).name) === 'settingEntry'), 'LLM tool');
});

console.log(`${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
