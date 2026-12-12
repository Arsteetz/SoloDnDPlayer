// Builds the tracker's pack bundle from the desktop app's pack files: keeps only the sections the mobile tracker reads.
// Usage: node tools/make-bundle.js <path to SoloPlay/modules> [out file]. The bundle holds book content: keep it off GitHub.
const vm = require('vm'), fs = require('fs'), path = require('path'), R = path.join(__dirname, '..') + path.sep, U = path.resolve(process.argv[2] || '.') + path.sep, OUT = process.argv[3] || 'tracker-packs.json';
const KEEP = ['feats', 'subclasses', 'classes', 'species', 'backgrounds', 'spells', 'monsters', 'items'];
function env() {
  const g = vm.createContext({ console: { log() {}, warn() {}, error() {} } }); g.window = g; g.globalThis = g;
  ['js/data.js', 'engine/monsters.js', 'engine/spells.js', 'engine/features.js', 'engine/content.js'].forEach(f => vm.runInContext(fs.readFileSync(R + f, 'utf8'), g, { filename: f }));
  return g;
}
const order = [...fs.readFileSync(U + 'packs.js', 'utf8').matchAll(/'(private\/[^']+pack\.js)'/g)].map(m => m[1]);
const g = env(), C = vm.runInContext('SRDEngine.content', g), reg = C.register, out = [], skipped = [];
let cur = '';
const code = new Set();   // packs that program their own hooks (Arcane Ward, Portent, maneuvers): the bundle keeps their source, run like a .js pack
C.register = (pack, o) => { if (pack.hooks && Object.keys(pack.hooks).length) { if (!code.has(cur)) { code.add(cur); out.push({ name: cur, text: fs.readFileSync(U + cur, 'utf8') }); } return reg(pack, o); }
  const slim = { id: pack.id, name: pack.name, version: pack.version, private: true }; let n = 0;
  KEEP.forEach(k => { if (pack[k] && Object.keys(pack[k]).length) { slim[k] = pack[k]; n += Object.keys(pack[k]).length; } });
  const dropped = Object.keys(pack).filter(k => !KEEP.includes(k) && !['id', 'name', 'version', 'private'].includes(k));
  if (n) out.push({ name: `${pack.id}.json`, text: JSON.stringify(slim) }); else skipped.push(`${pack.id} (only ${dropped.join(', ') || 'nothing'})`);
  return reg(pack, o); };
for (const p of order) { cur = p; if (!fs.existsSync(U + p)) { skipped.push(p + ' MISSING'); continue; } try { vm.runInContext(fs.readFileSync(U + p, 'utf8'), g, { filename: p }); } catch (e) { skipped.push(`${p}: ${e.message}`); } }
// check: a clean page with only the bundle
const h = env(), C2 = vm.runInContext('SRDEngine.content', h); const errs = [];
out.forEach(f => { if (/\.js$/.test(f.name)) { try { vm.runInContext(f.text, h, { filename: f.name }); } catch (e) { errs.push(`${f.name}: ${e.message}`); } return; }
  C2.register(JSON.parse(f.text)).problems.filter(p => p.level === 'error').forEach(p => errs.push(`${f.name} ${p.type} ${p.entry}: ${p.message}`)); });
// Some packs put existing spells on their class's list in code, after registering (a Magus list). The slim packs lose that,
// so the bundle ends with a patch: the classes of every spell whose list differs (tracker/packs.js applies it).
const lists = x => JSON.parse(vm.runInContext('JSON.stringify(Object.fromEntries(Object.entries(SRDEngine.SPELLS).map(([k, s]) => [k, s.classes || []])))', x));
const want = lists(g), have = lists(h), spellClasses = Object.fromEntries(Object.entries(want).filter(([k, v]) => have[k] && String(v) !== String(have[k])));
if (Object.keys(spellClasses).length) out.push({ name: 'spell-classes.json', text: JSON.stringify({ spellClasses }) });
// A private fixes file (modules/private/interaction-fixes/pack.js) patches the registered packs in place: it runs last, as code.
const FIX = 'private/interaction-fixes/pack.js';
if (fs.existsSync(U + FIX)) out.push({ name: FIX, text: fs.readFileSync(U + FIX, 'utf8') });
fs.writeFileSync(OUT, JSON.stringify({ trackerPacks: out }));
const count = s => vm.runInContext(`Object.keys(${s}).length`, h);
console.log('packs', out.length, 'bytes', fs.statSync(OUT).size, 'skipped', skipped);
console.log({ classes: count('CLASSES'), subclasses: count('SRDEngine.features.SUBCLASSES'), species: count('SPECIES'), backgrounds: count('BACKGROUNDS'), feats: count('SRDEngine.features.FEATS'), spells: count('SRDEngine.SPELLS'), monsters: count('SRDEngine.MONSTERS') });
console.log('errors', errs.length, errs.slice(0, 15), 'spell list patches', Object.keys(spellClasses).length);
const full = s => vm.runInContext(`Object.keys(${s}).length`, g);
console.log('full app same counts:', { classes: full('CLASSES'), subclasses: full('SRDEngine.features.SUBCLASSES'), species: full('SPECIES'), backgrounds: full('BACKGROUNDS'), feats: full('SRDEngine.features.FEATS'), spells: full('SRDEngine.SPELLS'), monsters: full('SRDEngine.MONSTERS') });
