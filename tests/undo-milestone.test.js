// Undo steps and milestone level-ups (sweep 2: SAVE-2, SAVE-3, ADVENTURE3-2, ADVENTURE3-3). Run: node tests/undo-milestone.test.js
//   1. two quick actions (a press between them, no idle moment) are two Undo steps          (SAVE-3)
//   2. a slow load's save after an Undo (a tidy-up save, then 1.2 s of work) joins the copy put back: the next Undo goes a real step (SAVE-2)
//   3. a reload while a milestone's level-up window is open writes its lines once            (ADVENTURE3-3)
//   4. a linked sheet below its campaign level gets the level back on load; Undo after a milestone level-up keeps it (ADVENTURE3-2)
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.resolve(__dirname, '..');
const url = f => `file://${ROOT}/${f}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new', protocolTimeout: 120000 });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);
  await p.evaluateOnNewDocument(() => document.addEventListener('DOMContentLoaded', () => { if (!sessionStorage.getItem('testSlowLoad')) return;
    sessionStorage.removeItem('testSlowLoad');
    setTimeout(() => { const l = document.getElementById('log').firstElementChild; if (l) l.remove(); saveNow(); const t = Date.now(); while (Date.now() - t < 1200); }, 50); }));
  const fresh = async () => { await p.goto(url('index.html')); await ev(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p); };
  const idle = () => ev(() => new Promise(r => requestIdleCallback(() => r(), { timeout: 1000 })));
  const undoClick = async () => { await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.click('#undoBtn')]); await settled(p); };
  const hero = (lvl, cls = 'Fighter') => ev(async (lvl, cls) => { applyCharData({ version: 3, name: 'Vex', level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', hp: '30', maxHp: '30', ac: '16', speed: '30', hitDice: 'd10', autoHP: true, stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, trackers: [] }); saveNow(); await settled(); }, lvl, cls);
  const answer = () => ev(async () => { for (let k = 0; k < 10 && $('modalOverlay').style.display === 'flex'; k++) { const bs = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); (bs.find(x => /skip|keep going|later|done|ok|close/i.test(x.textContent)) || bs[bs.length - 1]).click(); await settled(); await new Promise(r => setTimeout(r, 200)); } });

  // ---------- 1: two quick actions are two steps ----------
  await fresh(); await hero(5); await idle(); await wait(200);
  let r = await ev(async () => {
    const hp = () => $('charHP').value, out = { hp0: hp() };
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('hpDelta').value = 3; applyHPChange(-1); out.hp1 = hp();
    await new Promise(r => setTimeout(r, 0));   // its save is written; the browser has had no idle moment for the copy yet
    out.pending = Undo.count();
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('hpDelta').value = 4; applyHPChange(-1); await settled(); out.hp2 = hp();
    return out;
  });
  await idle(); await undoClick(); await wait(300);
  r.undo1 = await ev(() => $('charHP').value);
  ok(+r.hp1 === r.hp0 - 3 && +r.hp2 === r.hp0 - 7 && r.undo1 === r.hp1, 'two quick actions: one Undo takes back only the second (SAVE-3)', r);
  await undoClick(); await wait(300);
  const hp0 = r.hp0; r = await ev(() => $('charHP').value);
  ok(r === hp0, 'and a second Undo takes back the first', [r, hp0]);

  // ---------- 2: a slow load's save after an Undo ----------
  await fresh(); await hero(5); await idle(); await wait(200);
  for (const d of [2, 5]) { await ev(async d => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('hpDelta').value = d; applyHPChange(-1); await settled(); }, d); await idle(); await wait(100); }
  // a slow load (a busy machine): its tidy-up save (here the log loses a line, as dropWelcome does) comes 900 ms after the page starts
  await ev(() => sessionStorage.setItem('testSlowLoad', '1'));
  await Promise.all([p.waitForNavigation({ waitUntil: 'load' }), p.click('#undoBtn')]);
  r = { start: hp0, after1: await ev(() => $('charHP').value) };
  await undoClick(); await wait(300);   // pressed at once, while the slow load's copy may still wait
  r.after2 = await ev(() => $('charHP').value);
  ok(+r.after1 === hp0 - 2 && r.after2 === hp0, 'a load save after the Undo joins its copy: the next Undo goes back a real step (SAVE-2)', r);

  // ---------- 3 and 4: milestone level-ups ----------
  const milestone = async (text) => {
    await p.goto(url('engine.html')); await settled(p);
    await ev(() => { if (typeof addMyCharacter === 'function' && !document.body.textContent.includes('Vex')) addMyCharacter(); }); await settled(p);
    await ev(() => { if (typeof addMyCharacter === 'function') addMyCharacter(); }).catch(() => {}); await settled(p);
    await p.$eval('#msText', el => { el.value = ''; }); await p.type('#msText', text);
    if (!await p.$eval('#msLevel', el => el.checked)) await p.click('#msLevel');
    await ev(() => [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Mark it').click()); await settled(p);
  };
  const lines = () => ev(() => [...$('log').children].map(x => x.textContent).filter(t => /Level up!|reached level|Milestone:/.test(t)));
  await fresh(); await hero(1); await wait(300);
  await milestone('Saved the miller');
  await p.goto(url('index.html')); await settled(p); await wait(1500); await settled(p);
  const open1 = await lines(); const lvlOpen = await ev(() => charLevel());
  await p.reload(); await settled(p); await wait(1500); await settled(p);   // the level-up window is still open
  const open2 = await lines();
  const cnt = (a, re) => a.filter(t => re.test(t)).length;
  ok(lvlOpen === 2 && cnt(open1, /reached level 2/) === 1 && cnt(open1, /Level up! 1 → 2/) === 1, 'the milestone raises the sheet to level 2 and writes its lines', open1);
  ok(cnt(open2, /reached level 2/) === 1 && cnt(open2, /Level up! 1 → 2/) === 1 && cnt(open2, /Milestone:/) === 1, 'a reload while the level-up window is open does not write them again (ADVENTURE3-3)', open2);
  await answer(); await idle(); await wait(300);
  r = { done: await ev(() => ({ lvl: charLevel(), applied: S.appliedLevel, marker: P.levelLogged || null })) };
  ok(r.done.lvl === 2 && r.done.applied === 2 && !r.done.marker, 'the level-up finishes and forgets its note', r.done);
  await ev(async () => { document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); $('hpDelta').value = 1; applyHPChange(-1); await settled(); }); await idle(); await wait(200);
  await undoClick(); await wait(1500); await settled(p);
  r = { afterUndo: await ev(() => charLevel()) };
  await p.reload(); await settled(p); await wait(1500); await settled(p);
  r.afterReload = await ev(() => charLevel());
  ok(r.afterUndo === 2 && r.afterReload === 2, 'Undo of the next Play step keeps the campaign level (ADVENTURE3-2)', r);
  // the state of ADVENTURE3-2: a linked sheet that is caught up with the campaign but below its level (as a copy from before the level-up)
  await answer();
  r = await ev(() => { const party = JSON.parse(localStorage.getItem('soloDndParty')); const pub = JSON.parse(localStorage.getItem('soloDndCampaignParty'));
    const m = party.members.find(x => x.id === party.activeId); m.data.level = '1'; m.data.appliedLevel = 1; m.data.maxHp = '12'; m.data.hp = '12';
    const sv = JSON.parse(localStorage.getItem('soloDndSave')); Object.assign(sv, { level: '1', appliedLevel: 1, maxHp: '12', hp: '12' });
    localStorage.setItem('soloDndParty', JSON.stringify(party)); localStorage.setItem('soloDndSave', JSON.stringify(sv));
    return { rev: party.campaignRev, pubRev: pub.rev, pubLevel: (pub.members[party.activeId] || {}).level, lines: $('log').children.length }; });
  const before = r;
  await p.reload(); await settled(p); await wait(1500); await settled(p);
  r = await ev(lines0 => ({ lvl: charLevel(), max: $('charMaxHP').value, hp: $('charHP').value, synced: [...$('log').children].slice(lines0).map(x => x.textContent).filter(t => /Synced with the campaign|reached level/.test(t)) }), before.lines);
  ok(before.rev === before.pubRev && before.pubLevel === 2 && r.lvl === 2 && +r.max > 12 && r.hp === '12' && r.synced.length === 1 && /reached level 2/.test(r.synced[0]),
    'a caught-up sheet below its campaign level: the level and Max HP come back on load (HP stays), and the level-up runs', { before, r });
  await answer();

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
