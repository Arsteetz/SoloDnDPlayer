// Campaign gold after a party file is loaded, and engine.html New scene leaving the campaign behind.
//  G. ⬆️ Import Whole Party of a party file that was never linked to the running campaign:
//     1. the sheets' coins are brought to the campaign purse (the purse is the party's coins together);
//     2. gold the campaign hands out or spends afterwards keeps purse and sheets equal;
//     3. a different party with more coins also ends up at the purse, and the log says what changed;
//     4. a rest the loaded party took before it was linked is not told to the campaign (the clock does not move);
//     5. the normal start (the purse is made from the sheets' coins) changes no coins.
//  N. engine.html New scene / ⬆️ Import of a game without a campaign:
//     1. the old campaign's published state is gone, so the sheet no longer treats its items as campaign loot;
//     2. a fight report waiting for the old campaign is dropped;
//     3. a new campaign of the same module links the sheet again and its items reach the sheet;
//     4. engine.html opened with a game that has no campaign clears a stale published state left by an older version.
//   node tests/campaign-gold-new.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => d.accept()); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}`); return p; };
 
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(() => localStorage.clear()); await sh.reload(); await settled.all(b);
  const ev = (f, ...a) => sh.evaluate(f, ...a);
  const answer = async (rounds = 14) => { for (let i = 0; i < rounds; i++) { await settled.all(b); const open = await ev(() => $('modalOverlay').style.display === 'flex'); if (!open) continue;
    await ev(() => { if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('#modalContent .modal-choice-btn'); if (c) { c.click(); return; }
      const cbs = [...document.querySelectorAll('.skill-modal-cb')].filter(x => !x.disabled); if (cbs.length) { cbs.slice(0, 4).forEach(x => { if (!x.checked) x.click(); }); const okb = [...document.querySelectorAll('#modalContent button')].find(x => /confirm|ok|done|apply/i.test(x.textContent)); if (okb) { okb.click(); return; } }
      const skip = document.querySelector('#modalContent .modal-skip'); if (skip) { skip.click(); return; } closeModal(); }); } };

  // ---------- Tara (10 gp, 20 sp) and Bren (5 gp) ----------
  await ev(() => { $('charName').value = 'Tara'; ABILS.forEach((a, i) => { $(`stat${cap(a)}`).value = [16, 14, 14, 10, 12, 8][i]; }); $('charRace').value = 'Human'; $('charClass').value = 'Fighter'; handleClassChange(); });
  let s = ev(() => syncFeatures()); await answer(); await s;
  await ev(() => { $('charHP').value = $('charMaxHP').value; saveNow();
    const t = memberById('pc-1').data; t.currency = { cp: '0', sp: '20', ep: '0', gp: '10', pp: '0' };
    const bren = JSON.parse(JSON.stringify(t)); bren.name = 'Bren'; delete bren.charId; bren.currency = { cp: '0', sp: '0', ep: '0', gp: '5', pp: '0' };
    P.members.push({ id: 'pc-2', control: 'player', data: bren });
    applyCharData(t, { keepShared: true }); saveNow(); showTab('play'); });
  const unlinked = await ev(() => JSON.parse(JSON.stringify(partyWithLog())));   // the party before any campaign

  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  const MODULE = () => { SRDEngine.MODULES['gold-test'] = { id: 'gold-test', title: 'Gold test', version: '1', start: 'gate',
    chapters: [{ id: 'c1', title: 'Part 1', levels: [1, 5] }], scenes: [{ id: 'gate', chapter: 'c1', title: 'Gate', exits: [] }] }; };
  await ee(MODULE);
  const start = () => ee(() => { addMyCharacter(); const x = run({ type: 'loadModule' }); return { ok: x.ok || x.error, party: game.party().map(p => p.name) }; });
  let r = await start();
  ok(r.ok === true && r.party.join() === 'Tara,Bren', 'the campaign starts with Tara and Bren', r);
  await settled.all(b);
  const purse = () => ee(() => game.view().campaign.world.gold);
  const TO_GP = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
  const coins = () => ev(TO => { saveNow(); let t = 0; P.members.forEach(m => { Object.entries(memberData(m).currency || {}).forEach(([k, v]) => { t += (parseFloat(v) || 0) * (TO[k] || 0); }); }); return Math.round(t * 100) / 100; }, TO_GP);
  const settle = async () => { await ev(() => { saveData(); }); await settled.all(b); await ev(() => { saveData(); }); await settled.all(b); };
  const importParty = (d, name) => ev((d, name) => importPartyData(d, name), d, name);

  // (G5) the normal start: purse made from the sheets, no coins changed
  ok(await purse() === 17, 'G5: the purse starts with the sheets\' coins (10 gp + 20 sp + 5 gp)', await purse());
  r = await ev(() => memberData(memberById('pc-1')).currency);
  ok(r.gp === '10' && r.sp === '20', 'G5: linking at the start changes no coins on the sheet', r);
  await ee(() => run({ type: 'gold', amount: 25 })); await settled.all(b);
  ok(await coins() === 42 && await purse() === 42, 'G5: gold found reaches the sheets', { sheets: await coins(), purse: await purse() });

  // (G1) the same characters from a file saved before the campaign (never linked)
  ok(await importParty(unlinked, 'Unlinked_Party.json') === true, 'G1: a party file that was never linked is loaded');
  await settle();
  r = { sheets: await coins(), purse: await purse() };
  ok(r.sheets === r.purse, 'G1: the sheets\' coins equal the campaign purse', r);
  // (G2) gold after that
  await ee(() => run({ type: 'gold', amount: -30 })); await settled.all(b);
  r = { sheets: await coins(), purse: await purse() };
  ok(r.purse === 12 && r.sheets === r.purse, 'G2: gold spent in the campaign keeps sheets and purse equal', r);
  await ee(() => run({ type: 'gold', amount: 8 })); await settled.all(b);
  r = { sheets: await coins(), purse: await purse() };
  ok(r.purse === 20 && r.sheets === r.purse, 'G2: gold found keeps sheets and purse equal', r);

  // (G3) a different, richer party never linked
  const rich = JSON.parse(JSON.stringify(unlinked)); rich.members.forEach((m, i) => { m.data.currency = { cp: '0', sp: '0', ep: '0', gp: String(100 + i), pp: '1' }; });
  ok(await importParty(rich, 'Rich_Party.json') === true, 'G3: a richer party file that was never linked is loaded');
  await settle();
  r = { sheets: await coins(), purse: await purse() };
  ok(r.sheets === r.purse && r.purse === 20, 'G3: its coins are brought to the purse', r);
  ok(await ev(() => /coins/i.test($('log').textContent) && /20 gp/.test($('log').textContent)), 'G3: the log says the coins were matched to the purse');

  // (G4) a rest taken before the party was linked
  const rested = JSON.parse(JSON.stringify(unlinked)); rested.lastRest = { kind: 'long', ids: ['pc-1', 'pc-2'], at: Date.now() };
  const t0 = await ee(() => game.view().time);
  ok(await importParty(rested, 'Rested_Party.json') === true, 'G4: a party file with a rest from before the link is loaded');
  await settle();
  const t1 = await ee(() => game.view().time);
  ok(t1 === t0, 'G4: the campaign does not take that rest (the clock has not moved)', { before: t0, after: t1 });
  // a rest after the link still reaches the campaign
  await ev(() => { P.lastRest = { kind: 'short', ids: ['pc-1', 'pc-2'], at: Date.now() }; saveData(); }); await settle();
  const t2 = await ee(() => game.view().time);
  ok(t2 > t1, 'G4: a rest taken after the link still moves the campaign clock', { before: t1, after: t2 });

  // (G6) matchPurse on its own: less than the gp on the sheets is taken from other coins, changed into gp
  r = await ev(() => { const ms = [{ data: { currency: { cp: '0', sp: '5', ep: '0', gp: '2', pp: '1' } } }, { data: { currency: { gp: '1' } } }];
    const x = SoloBridge.matchPurse(ms, 6.5); return { x, a: ms[0].data.currency, b: ms[1].data.currency }; });
  ok(r.x && r.x.from === 13.5 && r.x.to === 6.5 && r.b.gp === '0' && r.a.pp === '0' && r.a.sp === '0' && r.a.gp === '6.5', 'G6: coins below the gp on hand are changed into gp and the total equals the purse', r);
  r = await ev(() => { const ms = [{ data: { currency: { gp: '3' } } }, { data: {} }]; const x = SoloBridge.matchPurse(ms, 3); const y = SoloBridge.matchPurse(ms, 10.25); return { x, y, a: ms[0].data.currency.gp }; });
  ok(r.x === null && r.y.to === 10.25 && r.a === '10.25', 'G6: equal coins change nothing; more goes to the first member', r);

  // ---------- (N) New scene ----------
  await ee(() => { run({ type: 'giveItem', item: 'Silver Key', to: 'pc-1' }); }); await settled.all(b);
  r = await ev(() => { saveNow(); return CampaignSync.lootOf(memberData(memberById('pc-1')).inventory).map(i => i.name); });
  ok(r.join() === 'Silver Key', 'N: before New, the Silver Key is campaign loot on the sheet', r);
  // a report queued for the old campaign that it has not taken yet (set on the engine page: no storage event, so it is not drained)
  await ee(() => { localStorage.setItem('soloDndSheetFights', JSON.stringify([{ at: Date.now(), report: { stale: true } }])); });
  await ee(() => newGame()); await settled.all(b);
  r = await ee(() => ({ campaign: !!game.view().campaign, out: localStorage.getItem('soloDndCampaignParty'), fights: JSON.parse(localStorage.getItem('soloDndSheetFights') || '[]').length }));
  ok(!r.campaign && r.out === null, 'N1: after New the old campaign\'s published state is gone', r);
  ok(r.fights === 0, 'N2: a fight report waiting for the old campaign is dropped', r);
  r = await ev(() => { saveNow(); return { loot: CampaignSync.lootOf(memberData(memberById('pc-1')).inventory).map(i => i.name), key: (memberData(memberById('pc-1')).inventory || []).some(i => i.name === 'Silver Key') }; });
  ok(!r.loot.length && r.key, 'N1: the sheet keeps the Silver Key but no longer counts it as campaign loot', r);
  // the same module again
  await ee(MODULE);
  r = await start(); ok(r.ok === true, 'N3: a new campaign of the same module starts', r);
  await settled.all(b);
  await ee(() => { run({ type: 'giveItem', item: 'Brass Bell', to: 'pc-2' }); }); await settled.all(b);
  r = await ev(() => { saveNow(); const pub = JSON.parse(localStorage.getItem('soloDndCampaignParty')); return { rev: P.campaignRev, pub: pub.rev, epoch: P.campaignEpoch === pub.epoch, bell: (memberData(memberById('pc-2')).inventory || []).filter(i => i.name === 'Brass Bell' && i.campaign).length }; });
  ok(r.rev === r.pub && r.epoch && r.bell === 1, 'N3: the sheet links to the new campaign and gets its items', r);
  r = { sheets: await coins(), purse: await purse() };
  ok(r.sheets === r.purse, 'N3: purse and sheets agree in the new campaign', r);
  // (N1b) Import of a game without a campaign
  await ee(() => new Promise(res => { importGame({ target: { files: [new File([JSON.stringify(SRDEngine.createGame({ seed: 'x' }).getState())], 'encounter.json')], value: '' } }); settled().then(res); }));
  ok(await ee(() => localStorage.getItem('soloDndCampaignParty')) === null, 'N1: ⬆️ Import of a game without a campaign also clears the published state');
  // (N4) a stale published state at start-up
  await ee(() => { localStorage.setItem('soloDndCampaignParty', JSON.stringify({ module: 'gold-test', rev: 5, members: {}, items: [], gold: 0 })); });
  await en.reload(); await settled.all(b);
  ok(await ee(() => localStorage.getItem('soloDndCampaignParty')) === null, 'N4: engine.html with no campaign clears a stale published state at start-up');

  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
