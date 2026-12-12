// The Hit Dice box of a multiclass character (js/character.js renderHitDice) and ability increases from features kept
// apart from chosen ASIs (js/features-ui.js, js/character.js, js/state.js).
// Run: node tests/hitdice-asi.test.js [app folder]
//   1. one class: the box is the class die ("d10"), as before; multiclass: the whole pool by die, the first class's first
//      ("3d10 + 2d6"), hitDieSize() still reads the first class's die, a save keeps it, back to one class: "d10"
//   2. Primal Champion (Barbarian 20) is stored as S.asi["20:Primal Champion"]: a chosen ASI at S.asi[20] and it both
//      apply; an older save with it at S.asi[20] loads moved (not applied twice); lowering the level undoes both
//   3. a multiclass Hit Dice box typed by hand is kept (refresh, sync, save, level-up) until it is cleared
//   4. a level 20 class change takes the old capstone's increase off and adds the new one's, once
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };

  await ev(() => {
    window.TT = {};
    TT.answer = () => setInterval(() => {
      if ($('modalOverlay').style.display !== 'flex') return;
      if ($('asiOk')) { $('asiOk').click(); return; }
      const btns = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (btns.length) { btns[0].click(); return; }
      const cb = [...document.querySelectorAll('#modalContent input[type=checkbox]')].filter(x => !x.disabled && !x.checked)[0]; if (cb) cb.click();
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click();
    }, 5);
    TT.hero = (name, cls, lvl, extra) => Object.assign({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: '', bg: '', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', autoHP: true,
      stats: { str: 16, dex: 14, con: 14, int: 14, wis: 10, cha: 8 }, saves: {}, trackers: [], weapons: [] }, extra || {});
    TT.run = async fn => { const t = TT.answer(); try { return await Promise.race([fn().then(() => 'ok'), new Promise(res => setTimeout(() => res('timeout'), 10000))]); } finally { clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); } };
    TT.make = async (name, cls, lvl, extra) => { applyCharData(TT.hero(name, cls, lvl, extra)); return TT.run(() => syncFeatures()); };
    TT.level = async to => { $('charLevelNum').value = to; return TT.run(() => handleLevelChange()); };
  });

  // ---------- 1. Hit Dice box ----------
  let r = await ev(async () => {
    const out = {};
    await TT.make('Solo', 'Fighter', 5); refreshSheet(); out.one = $('charHitDice').value;
    await TT.make('Mixa', 'Fighter', 5, { classes: [{ className: 'Fighter', level: 3, subClass: '' }, { className: 'Wizard', level: 2, subClass: '' }] }); refreshSheet();
    out.multi = $('charHitDice').value; out.size = hitDieSize(); out.left = $('hitDiceLeft').textContent; out.saved = gatherCharData({ log: false }).hitDice;
    await TT.make('Wiza', 'Wizard', 5, { hitDice: 'd6', classes: [{ className: 'Wizard', level: 3, subClass: '' }, { className: 'Fighter', level: 2, subClass: '' }] }); refreshSheet();
    out.wizFirst = $('charHitDice').value; out.wizSize = hitDieSize();
    await TT.make('Mixa', 'Fighter', 5, { classes: [{ className: 'Fighter', level: 3, subClass: '' }, { className: 'Wizard', level: 2, subClass: '' }] });
    out.res = await TT.level(3); out.back = $('charHitDice').value; out.backMulti = MC.multi();
    return out;
  });
  ok(r.one === 'd10', 'one class: the Hit Dice box is the class die, as before', r.one);
  ok(r.multi === '3d10 + 2d6' && r.size === 10 && r.saved === '3d10 + 2d6' && /d10 \d\/3/.test(r.left), 'Fighter 3 / Wizard 2: "3d10 + 2d6"; the die read from it is still d10; a save keeps it', r);
  ok(r.wizFirst === '3d6 + 2d10' && r.wizSize === 6, 'Wizard 3 / Fighter 2: the first class\'s dice come first ("3d6 + 2d10"), die d6', r);
  ok(r.res === 'ok' && !r.backMulti && r.back === 'd10', 'lowered back to one class: "d10" again', r);

  // ---------- 2. feature increases vs chosen ASIs ----------
  r = await ev(async () => {
    const out = {}, sc = () => ({ str: abilScore('str'), con: abilScore('con'), dex: abilScore('dex') });
    // a chosen ASI already at S.asi[20]: Primal Champion still applies, and both stay
    await TT.make('Grog', 'Barbarian', 19, { stats: { str: 16, dex: 14, con: 14, int: 8, wis: 10, cha: 8 } });
    S.asi[20] = { bonus: { dex: 2 } }; $('statDex').value = abilScore('dex') + 2; out.before = sc();
    out.res = await TT.level(20); out.keys = Object.keys(S.asi).filter(k => /^20/.test(k)).sort(); out.after = sc();
    out.pc = (S.asi['20:Primal Champion'] || {}).bonus; out.chosen = (S.asi[20] || {}).bonus;
    // syncing again does not add it twice
    await TT.run(() => syncFeatures()); out.again = sc();
    // lowering to 19 undoes both
    out.res2 = await TT.level(19); out.low = sc(); out.lowKeys = Object.keys(S.asi).filter(k => /^20/.test(k));
    // an older save: Primal Champion at S.asi[20]
    const feats = {}; [4, 8, 12, 16, 19].forEach(L => { feats[L] = { bonus: {}, feat: true }; });   // its ASIs were feats: nothing to ask
    applyCharData(TT.hero('Old', 'Barbarian', 20, { stats: { str: 20, dex: 14, con: 18, int: 8, wis: 10, cha: 8 }, asi: Object.assign(feats, { 20: { bonus: { str: 4, con: 4 }, feature: 'Primal Champion' } }) }));
    out.migrated = Object.keys(S.asi).filter(k => /^20/.test(k)); await TT.run(() => syncFeatures()); out.old = sc();
    return out;
  });
  const b4 = r.before, up = v => Math.min(25, v + 4);
  ok(r.res === 'ok' && r.keys.join() === '20,20:Primal Champion' && r.pc && r.pc.str === up(b4.str) - b4.str && r.pc.con === 4 && JSON.stringify(r.chosen) === '{"dex":2}', 'a chosen ASI at level 20 and Primal Champion are both kept', r);
  ok(r.after.str === up(b4.str) && r.after.con === b4.con + 4 && r.after.dex === b4.dex && JSON.stringify(r.again) === JSON.stringify(r.after), 'both apply (STR and CON +4, max 25; the chosen DEX +2 stays) and a second sync adds nothing', r);
  ok(r.res2 === 'ok' && r.low.str === b4.str && r.low.con === b4.con && r.low.dex === b4.dex - 2 && !r.lowKeys.length, 'lowering to 19 undoes both', r);
  ok(r.migrated.join() === '20:Primal Champion' && r.old.str === 20 && r.old.con === 18, 'an older save (Primal Champion at S.asi[20]) loads moved and is not applied twice', r);

  // ---------- 3. typed by hand ----------
  r = await ev(async () => {
    const out = {}, box = $('charHitDice'), type = v => { box.value = v; box.dispatchEvent(new Event('change')); };
    await TT.make('Mixa', 'Fighter', 5, { classes: [{ className: 'Fighter', level: 3, subClass: '' }, { className: 'Wizard', level: 2, subClass: '' }] });
    type('d12'); refreshSheet(); out.typed = box.value; await TT.run(() => syncFeatures()); out.synced = box.value;
    const d = JSON.parse(JSON.stringify(gatherCharData({ log: false }))); applyCharData(TT.hero('Other', 'Fighter', 5)); out.other = [box.value, 'hitDiceTyped' in gatherCharData({ log: false })];
    applyCharData(d); refreshSheet(); out.loaded = box.value;
    await TT.level(6); out.levelled = [box.value, MC.multi()];
    type(''); out.cleared = box.value; type('d8'); type(out.cleared); await TT.level(7); out.auto = box.value;
    type('d12'); await TT.level(3); out.single = [box.value, MC.multi(), !!S.hitDiceTyped];
    type('d12'); refreshSheet(); out.singleTyped = box.value;
    return out;
  });
  ok(r.typed === 'd12' && r.synced === 'd12' && r.loaded === 'd12' && r.levelled.join() === 'd12,true', 'multiclass: a die typed by hand stays after a refresh, a sync, a save and a level-up', r);
  ok(r.other.join() === 'd10,false', 'it does not leak into another character', r.other);
  ok(/^\dd10 \+ \dd6$/.test(r.cleared) && /^\dd10 \+ \dd6$/.test(r.auto) && r.auto !== r.cleared, 'clearing the box, or typing the pool itself, makes it automatic again', r);
  ok(r.single.join() === 'd10,false,false' && r.singleTyped === 'd12', 'back to one class: the class die; one class can still type a die', r);

  // ---------- 4. class change at level 20 ----------
  r = await ev(async () => {
    const out = {}, base = { str: 16, dex: 14, con: 14, int: 8, wis: 12, cha: 8 }, keys = () => Object.keys(S.asi).filter(k => /:/.test(k)).join();
    const now = () => ABILS.map(abilScore).join(), sum = () => ABILS.map(a => base[a] + Object.values(S.asi).reduce((t, x) => t + ((x.bonus || {})[a] || 0), 0)).join();   // the scores are the base plus what is recorded
    const to = async c => { $('charClass').value = c; handleClassChange(); await TT.run(() => syncFeatures()); return { keys: keys(), now: now(), sum: sum() }; };
    const asi = {}; [4, 8, 12, 16, 19].forEach(L => { asi[L] = { bonus: {}, feat: true }; });   // its ASIs were feats: nothing to ask
    await TT.make('Grog', 'Barbarian', 20, { stats: base, asi }); out.barb = { keys: keys(), now: now(), sum: sum() };
    out.same = await to('Barbarian');
    $('charClass').value = 'Monk'; handleClassChange(); out.undo = await to('Barbarian');   // changed and changed back before a sync
    const m = $('log').children.length; out.monk = await to('Monk'); out.log = [...$('log').children].slice(m).map(x => x.textContent).join(' / ').slice(0, 600);
    out.monk2 = await to('Monk'); out.fighter = await to('Fighter'); out.back = await to('Barbarian');
    return out;
  });
  const agree = ['barb', 'same', 'undo', 'monk', 'monk2', 'fighter', 'back'].every(k => r[k].now === r[k].sum);
  ok(r.barb.keys === '20:Primal Champion' && r.same.now === r.barb.now && r.undo.now === r.barb.now, 'picking the same class again (or changing back before a sync) adds nothing twice', r);
  ok(agree && r.monk.keys === '20:Body and Mind' && r.monk2.now === r.monk.now && /Primal Champion no longer applies: STR -4, CON -4/.test(r.log), 'Barbarian 20 to Monk: Primal Champion comes off, Body and Mind goes on, once', r);
  ok(agree && r.fighter.keys === '' && r.fighter.now === '20,14,14,8,12,8', 'to Fighter: no capstone increase left, and its ASIs at 6 and 14 count in full (STR 16 to 20)', r);
  ok(r.back.keys === '20:Primal Champion', 'and back to Barbarian: Primal Champion again', r.back);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
