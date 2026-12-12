// node tools/solo-tables-pack.js <SoloPlay/solo/tables-private.js> <out folder>
// Turns the desktop app's solo table file (window.SoloTables.packs) into one pack folder per table pack:
// <out>/<name>/pack.json with a soloTables section. Book tables stay on your device: never commit the output.
const fs = require('fs'), path = require('path'), vm = require('vm');
const [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node tools/solo-tables-pack.js <tables file> <out folder>'); process.exit(1); }
const g = {}; vm.runInNewContext(fs.readFileSync(src, 'utf8'), { window: g, globalThis: g, self: g });
Object.entries((g.SoloTables || {}).packs || {}).forEach(([id, p]) => {
  const dir = path.join(out, p.name.replace(/[\\/:*?"<>|]/g, '').trim()); fs.mkdirSync(dir, { recursive: true });
  const pack = { id: 'solo-' + id, name: p.name, private: !!p.private, soloTables: { oracles: p.oracles || {}, tables: p.tables || {} } };
  fs.writeFileSync(path.join(dir, 'pack.json'), JSON.stringify(pack));
  console.log(dir, Object.keys(pack.soloTables.tables).length, 'tables', Object.keys(pack.soloTables.oracles).length, 'oracles');
});
