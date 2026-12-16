// Builds the plugin into obsidian/dist/: the tracker's index.html with its stylesheet and every script inlined (obsidian/frame.js first),
// put in front of obsidian/main.js as APP_HTML. Usage: npm run obsidian. Copy the dist files to
// <vault>/.obsidian/plugins/dnd-character-tracker/.
const fs = require('fs'), path = require('path'), R = path.join(__dirname, '..'), S = path.join(R, 'obsidian'), D = path.join(S, 'dist');
const rd = f => fs.readFileSync(path.join(R, f), 'utf8'), js = f => `<script>${rd(f).replace(/<\/script/gi, '<\\/script')}</script>`;
const src = rd('index.html'), n = (src.match(/<script src=/g) || []).length;
const html = src   // function replacers: a file's own $& or $' must not be read as a pattern
  .replace(/<link rel="stylesheet" href="([^"]+)">/, (_, f) => `<style>${rd(f)}</style>`)
  .replace('</head>', () => `${`<script>${fs.readFileSync(path.join(S, 'frame.js'), 'utf8')}</script>`}\n</head>`)
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => js(f));
if (/<script src=|<link rel="stylesheet"/.test(html) || (html.match(/<script>/g) || []).length !== n + 1) throw new Error('index.html changed shape: a script or stylesheet was not inlined');
fs.mkdirSync(D, { recursive: true });
fs.writeFileSync(path.join(D, 'main.js'), `const APP_HTML = ${JSON.stringify(html)};\n${fs.readFileSync(path.join(S, 'main.js'), 'utf8')}`);
['manifest.json', 'styles.css'].forEach(f => fs.copyFileSync(path.join(S, f), path.join(D, f)));
console.log(`dist: main.js ${Math.round(fs.statSync(path.join(D, 'main.js')).size / 1024)} KB, ${n} scripts inlined`);
