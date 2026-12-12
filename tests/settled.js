// Waits for the app's state instead of for a fixed number of milliseconds.
//   const p = await settled.page(browser)   a new page (grid map hidden; { grid: true } shows it, see below) whose frames, timers, file reads and storage events are counted
//   await settled(p)          (in the page: await settled())  until nothing is queued: no frame to draw, no timer of up to 400 ms
//                             (saves, redraws), no file being read, no window a test's clicker still has to answer
//   await settled(p, 1100)    also the longer timers (automatic turns, the campaign's level-up). Not while a window is open: those wait for it
//   await settled.all(b)      every page of the browser, and everything they tell each other through localStorage
// Like waitForFunction it fails (after 15 s) when that never happens.
function tracker() {
  const T = window.setTimeout, C = window.clearTimeout, F = window.requestAnimationFrame, CF = window.cancelAnimationFrame, I = window.setInterval, CI = window.clearInterval;
  const open = new Map(), frames = new Set(), clickers = new Set(); let ran = 0, seen = '';
  window.setTimeout = (f, ms, ...a) => { const id = T(() => { open.delete(id); ran++; f(...a); }, ms); open.set(id, +ms || 0); return id; };
  window.clearTimeout = id => { open.delete(id); C(id); };
  window.requestAnimationFrame = f => { const id = F(t => { frames.delete(id); ran++; f(t); }); frames.add(id); return id; };
  window.cancelAnimationFrame = id => { frames.delete(id); CF(id); };
  window.setInterval = (...a) => { const id = I(...a); clickers.add(id); return id; };   // the app has none: a test answering windows
  window.clearInterval = id => { clickers.delete(id); CI(id); };
  ['readAsText', 'readAsDataURL'].forEach(k => { const o = FileReader.prototype[k]; FileReader.prototype[k] = function (...a) { open.set(this, 0); this.addEventListener('loadend', () => { open.delete(this); ran++; }); return o.apply(this, a); }; });
  window.addEventListener('storage', e => { if (e.key === '__ping') seen = e.newValue || seen; else ran++; });
  const modal = () => { const m = document.getElementById('modalOverlay'); return !!m && m.style.display === 'flex'; };
  const until = async (ok, what) => { const t0 = Date.now(); do { await new Promise(r => T(r, 0)); if (Date.now() - t0 > 15000) throw new Error(`not settled after 15 s: ${what()}`); } while (!ok()); };
  const busy = max => [...open.values()].some(ms => ms <= (modal() ? 400 : max)) || (frames.size > 0 && !document.hidden) || (clickers.size > 0 && modal());
  window.settled = (max = 400) => until(() => !busy(max), () => `timers ${[...open.values()]}, frames ${frames.size}, window open ${modal()}`);
  window.settled.ran = () => ran;
  window.settled.ping = id => { localStorage.setItem('__ping', id); localStorage.removeItem('__ping'); };
  window.settled.heard = id => until(() => seen === id, () => 'a storage event did not arrive');
}
const settled = module.exports = (page, max) => page.evaluate(m => window.settled(m), max);
// The grid map is the main battle view and shows by default (js/map.js). Tests written before that start with it hidden, as the
// app did then (a fight read from the foe cards): settled.page(browser, { grid: true }) starts the way a new player does.
// It reads a missing map save as a hidden map; nothing is written, so no storage event reaches the other pages.
function mapHidden() {
  const get = Storage.prototype.getItem;
  Storage.prototype.getItem = function (k) { const v = get.call(this, k); return v === null && k === 'soloDndMap' ? '{"on":false,"gridMain":true}' : v; };
}
// A browser that ends in the middle of a test, or a tab that crashes, ends the test and says how. Without this every later check fails with
// "Target closed" (the browser) or waits for minutes (the tab), and the cause is lost. Exit code 3758096392 (0xE0000008): out of memory; 1: killed.
function watch(p) {
  const b = p.browser(), pr = b.process(), end = why => { console.log(`FAIL ${why}`); process.exit(1); };
  p.on('error', e => end(`the tab ended by itself: ${e.message}`));
  if (!pr || b.watched) return;
  b.watched = true; let closing = false; const close = b.close; b.close = function () { closing = true; return close.call(this); };
  pr.on('exit', (code, sig) => { if (!closing) end(`the browser ended by itself: exit code ${code}${sig ? `, ${sig}` : ''}`); });
}
settled.page = async (browser, o = {}) => { const p = await browser.newPage(); watch(p); await p.evaluateOnNewDocument(tracker); if (!o.grid) await p.evaluateOnNewDocument(mapHidden); return p; };
let n = 0;
settled.all = async (browser, max = 1100) => {
  const pages = []; for (const p of await browser.pages()) if (await p.evaluate(() => !!window.settled && location.protocol !== 'about:')) pages.push(p);
  const ran = async () => (await Promise.all(pages.map(p => p.evaluate(() => window.settled.ran())))).join();
  for (let k = 0; k < 50; k++) {
    const before = await ran();
    for (const p of pages) await settled(p, max);
    // events of one page arrive in order: once its ping is there, so is everything it stored before
    for (const p of pages) { const id = String(++n); await p.evaluate(i => window.settled.ping(i), id); for (const q of pages) if (q !== p) await q.evaluate(i => window.settled.heard(i), id); }
    for (const p of pages) await settled(p, max);
    if (await ran() === before) return;
  }
  throw new Error('the pages never stop updating each other');
};
