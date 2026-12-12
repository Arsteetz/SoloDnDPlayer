// Turns a folder of loose pack files (the older layout) into pack folders: <out>/<Pack name>/pack.json, plus pack.js when
// the pack has code. A .js pack's content goes into pack.json; its source is kept whole as pack.js, and the loader takes
// only the code (hooks, on) from it. Usage: node tools/pack-folders.js <folder of pack files> <out folder>
// The packs may hold book content: keep the output off GitHub.
const vm = require('vm'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..') + path.sep, [IN, OUT] = process.argv.slice(2).map(p => path.resolve(p));
if (!IN || !OUT) { console.error('Usage: node tools/pack-folders.js <folder of pack files> <out folder>'); process.exit(1); }
function env() {
  const g = vm.createContext({ console: { log() {}, warn() {}, error() {} } }); g.window = g; g.globalThis = g;
  ['js/data.js', 'engine/monsters.js', 'engine/spells.js', 'engine/features.js', 'engine/content.js'].forEach(f => vm.runInContext(fs.readFileSync(R + f, 'utf8'), g, { filename: f }));
  return g;
}
// reads files the way tracker/packs.js does: [{ name, text }] -> { C, results }
function load(files) {
  const g = env(), C = vm.runInContext('SRDEngine.content', g), json = [], code = [];
  files.forEach(f => { if (/\.json$/i.test(f.name)) return json.push(JSON.parse(f.text));
    const reg = C.register; C.register = p => { code.push(p); f.packs = (f.packs || []).concat(p); return {}; }; try { vm.runInContext(f.text, g, { filename: f.name }); } finally { C.register = reg; } });
  C.registerAll(C.joinCode(json, code));
  return { files, packs: C.packs().map(p => `${p.id} ${JSON.stringify(p.counts)}`).sort(), errors: C.problems().filter(p => p.level === 'error').length, warnings: C.problems().filter(p => p.level !== 'error').length };
}
const fnsOutsideHooks = (o, at) => Object.entries(o || {}).flatMap(([k, v]) => typeof v === 'function' ? [`${at}.${k}`] : v && typeof v === 'object' && !(at === '' && (k === 'hooks' || k === 'on')) ? fnsOutsideHooks(v, `${at}.${k}`) : []);
const src = fs.readdirSync(IN).filter(n => /\.(json|js)$/i.test(n) && n !== 'packs.js').map(n => ({ name: n, text: fs.readFileSync(path.join(IN, n), 'utf8') }));
const before = load(src), out = [];
for (const f of src) {
  const dir = f.name.replace(/( pack)?\.(json|js)$/i, '');
  if (/\.json$/i.test(f.name)) { out.push({ name: `${dir}/pack.json`, text: f.text }); continue; }
  if ((f.packs || []).length !== 1) { console.error(`${f.name}: holds ${(f.packs || []).length} packs; a pack folder holds one. Left out.`); continue; }
  const lost = fnsOutsideHooks(f.packs[0], ''); if (lost.length) console.error(`${f.name}: code outside hooks stays in pack.js only: ${lost.join(', ')}`);
  out.push({ name: `${dir}/pack.json`, text: JSON.stringify(Object.assign({}, f.packs[0], { hooks: undefined, on: undefined }), null, 1) }, { name: `${dir}/pack.js`, text: f.text });
}
const after = load(out.map(f => Object.assign({}, f)));
const same = JSON.stringify(before.packs) === JSON.stringify(after.packs) && before.errors === after.errors;
console.log(`${src.length} files in: ${before.packs.length} packs, ${before.errors} errors, ${before.warnings} warnings`);
console.log(`${out.length} files out: ${after.packs.length} packs, ${after.errors} errors, ${after.warnings} warnings`);
if (!same) { console.error('The converted packs do not load the same as the originals. Nothing written.'); before.packs.forEach((p, i) => { if (p !== after.packs[i]) console.error(`  was ${p}\n  now ${after.packs[i]}`); }); process.exit(1); }
out.forEach(f => { const p = path.join(OUT, f.name); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, f.text); });
console.log(`Written to ${OUT}`);
