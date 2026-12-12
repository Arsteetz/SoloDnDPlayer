// Runs every test file of the app (not backups/) as `node <file>`, one at a time so a home PC stays usable. npm test, or:
// node tests/run.js [--jobs N] [part of a file name ...]   (--jobs 4 runs four files at once: for a machine with nothing else to do)
const { spawn } = require('child_process');
const fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '..'), want = process.argv.slice(2);
const at = want.indexOf('--jobs'), jobs = at < 0 ? 1 : Math.max(1, parseInt(want.splice(at, 2)[1]) || 1);
const walk = d => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith('.test.js') ? [`${d}/${e.name}`] : []);
const files = ['tests', 'engine', 'solo', 'modules'].flatMap(walk)
  .filter(f => !want.length || want.some(w => f.includes(w)));
const bad = [], t0 = Date.now(); let next = 0;
const run = f => new Promise(done => {
  let out = ''; const t = Date.now(), c = spawn(process.execPath, [f], { cwd: ROOT, timeout: 600000 });
  c.stdout.on('data', d => { out += d; }); c.stderr.on('data', d => { out += d; });
  c.on('close', code => {
    const fails = out.split(/\r?\n/).filter(l => /^\s*FAIL\b/.test(l)), ok = code === 0 && !fails.length;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${f} (${((Date.now() - t) / 1000).toFixed(1)} s)`);
    if (!ok) { bad.push(f); console.log((fails.length ? fails.join('\n') : out.slice(-1500)).replace(/^/gm, '     ')); }
    done();
  });
});
(async () => {
  await Promise.all(Array.from({ length: jobs }, async () => { while (next < files.length) await run(files[next++]); }));
  console.log(`${files.length} files, ${files.length - bad.length} ok, ${bad.length} failed (${Math.round((Date.now() - t0) / 1000)} s)${bad.length ? ': ' + bad.join(', ') : ''}`);
  process.exit(bad.length || !files.length ? 1 : 0);
})();
