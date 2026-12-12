// Splits a tracker bundle (tools/make-bundle.js, or Save bundle in the app) into one file per source, plus packs.js with
// their load order (some packs build on earlier ones). Usage: node tools/split-bundle.js <bundle.json> [out folder].
// Pick the whole folder (or all its files, packs.js included) in Content packs. The files hold book content: keep them off GitHub.
const fs = require('fs'), path = require('path');
const [IN, OUT = 'tracker-packs'] = process.argv.slice(2);
if (!IN) { console.error('Usage: node tools/split-bundle.js <bundle.json> [out folder]'); process.exit(1); }
const list = JSON.parse(fs.readFileSync(IN, 'utf8')).trackerPacks;
if (!Array.isArray(list)) { console.error(IN + ' is not a tracker bundle (no trackerPacks)'); process.exit(1); }
// private/phb/pack.js -> phb-pack.js: the app only loads .js files whose name ends in pack.js
const flat = n => /\.json$/i.test(n) ? path.basename(n) : n.replace(/^private\//, '').replace(/\/pack\.js$/, '-pack.js').replace(/\//g, '-');
const names = list.map(f => flat(f.name));
if (new Set(names).size !== names.length) { console.error('two sources would get the same file name'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
list.forEach((f, i) => fs.writeFileSync(path.join(OUT, names[i]), f.text));
fs.writeFileSync(path.join(OUT, 'packs.js'), `// Load order for the tracker (tools/split-bundle.js). Add each new source file here, before spell-classes.json.\nconst TRACKER_PACKS = [\n${names.map(n => `  '${n}',`).join('\n')}\n];\n`);
console.log(`${names.length} files and packs.js in ${OUT}`);
