// Campaign sync after a whole party or a whole game is loaded from a file.
//  A. ⬆️ Import Whole Party while a campaign is linked:
//     1. a party file without the campaign's items: the items stay with the party, nothing is reported as used
//        and the campaign keeps every item;
//     2. an older export of the same party (from before the loot): the sheets catch up at once, no item doubled;
//     3. a party file that was never linked: the loot is carried by the loaded party;
//     4. an item that really is used up on a sheet is still dropped from the campaign.
//  B. engine.html ⬆️ Import, ↶ Undo and New keep the campaign publishing to the sheet (no reload needed).
//  C. A party save and an engine save restored into a fresh browser: the campaign starts publishing from 1 while the
//     party file remembers an old, higher number (88 in SKT_Run4). The sheet follows the campaign from the first
//     update, the loot is on the sheets once, and sheet edits reach the campaign.
//  D. The same with the real saves/SKT_Run4_engine.json and saves/SKT_Run4_party.json.
//   node tests/campaign-import.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const fs = require('fs');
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

  // ---------- Tara and Bren in the party ----------
  await ev(() => { $('charName').value = 'Tara'; ABILS.forEach((a, i) => { $(`stat${cap(a)}`).value = [16, 14, 14, 10, 12, 8][i]; }); $('charRace').value = 'Human'; $('charClass').value = 'Fighter'; handleClassChange(); });
  let s = ev(() => syncFeatures()); await answer(); await s;
  await ev(() => { $('charHP').value = $('charMaxHP').value; S.inventory.push({ id: newId(), name: 'Tara\'s Rope', qty: 1 }); saveNow();
    const base = JSON.parse(JSON.stringify(memberById('pc-1').data));
    const bren = JSON.parse(JSON.stringify(base)); bren.name = 'Bren'; delete bren.charId; bren.inventory = [{ id: 501, name: 'Bren\'s Lantern', qty: 1 }];
    P.members.push({ id: 'pc-2', control: 'player', data: bren });
    saveNow(); showTab('play'); });
  const unlinked = await ev(() => JSON.parse(JSON.stringify(partyWithLog())));   // the party before any campaign

  // ---------- a campaign that hands out three items ----------
  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  const MODULE = () => { SRDEngine.MODULES['loot-test'] = { id: 'loot-test', title: 'Loot test', version: '1', start: 'gate',
    chapters: [{ id: 'c1', title: 'Part 1', levels: [1, 5] }], scenes: [{ id: 'gate', chapter: 'c1', title: 'Gate', exits: [] }] }; };
  await ee(MODULE);
  let r = await ee(() => {
    game = SRDEngine.createGame({ seed: 'loot' }); game.on(() => save()); game.on(() => { if (game.view().campaign) SoloBridge.publish(game); });
    addMyCharacter();
    const x = game.dispatch({ type: 'loadModule' }); save(); render(); SoloBridge.publish(game);
    return { ok: x.ok || x.error, party: game.party().map(p => p.name) };
  });
  ok(r.ok === true && r.party.join() === 'Tara,Bren', 'the campaign starts with Tara and Bren', r);
  await settled.all(b);
  const before = await ev(() => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); });   // linked, before the loot
  await ee(() => { game.dispatch({ type: 'giveItem', item: 'Silver Key', to: 'pc-1' }); game.dispatch({ type: 'giveItem', item: 'Old Map' }); game.dispatch({ type: 'giveItem', item: 'Lucky Coin', to: 'pc-2' }); game.dispatch({ type: 'gold', amount: 25 }); SoloBridge.publish(game); });
  await settled.all(b);
  const loot = () => ev(() => { saveNow(); const names = inv => (inv || []).filter(i => i.campaign).map(i => i.name).sort().join(', ');
    const out = { used: (P.usedItems || []).map(x => x.name), party: {}, all: [], gp: 0, rev: P.campaignRev, seq: P.campaignSeq };
    P.members.forEach(m => { const d = memberData(m); out.party[d.name] = names(d.inventory); (d.inventory || []).filter(i => i.campaign).forEach(i => out.all.push(i.name)); out.gp += parseFloat((d.currency || {}).gp) || 0; });
    out.all = out.all.sort().join(', '); return out; });
  const camp = () => ee(() => ({ items: SoloBridge.snapshot(game).items.map(i => i.name).sort().join(', '), party: game.party().map(p => p.name).join(), rev: (JSON.parse(localStorage.getItem('soloDndCampaignParty') || 'null') || { rev: 0 }).rev }));
  const settle = async () => { await ev(() => { saveData(); }); await settled.all(b); await ev(() => { saveData(); }); await settled.all(b); };   // a save on the sheet, the campaign's pull, its publish back
  const ALL = 'Lucky Coin, Old Map, Silver Key';
  r = await loot();
  ok(r.party.Tara === 'Old Map, Silver Key' && r.party.Bren === 'Lucky Coin', 'the campaign\'s items are on the sheets of their holders', r.party);
  const gp0 = r.gp;
  const importParty = (d, name) => ev((d, name) => importPartyData(d, name), d, name);

  // ---------- (A1) a party file that lacks the campaign items ----------
  const lacking = await ev(() => { saveNow(); const d = JSON.parse(JSON.stringify(partyWithLog())); d.members.forEach(m => { m.data.inventory = (m.data.inventory || []).filter(i => !i.campaign); }); return d; });
  ok(await importParty(lacking, 'NoLoot_Party.json') === true, 'a party file without the campaign\'s items is loaded');
  await settle();
  r = await camp(); ok(r.items === ALL, 'A1: the campaign still has all three items', r.items);
  r = await loot();
  ok(!r.used.length, 'A1: nothing is reported to the campaign as used up', r.used);
  ok(r.all === ALL, 'A1: the loaded party carries the campaign items, each once', r.party);
  ok(/Tara's Rope/.test(await ev(() => S.inventory.map(i => i.name).join())), 'A1: the loaded character keeps their own gear');
  ok(r.gp === gp0, 'A1: the party\'s gold is unchanged', { before: gp0, now: r.gp });

  // ---------- (A2) an older export of the same party, from before the loot ----------
  ok(await importParty(before, 'Older_Party.json') === true, 'an older export of the party (before the loot) is loaded');
  await settled.all(b);
  r = await loot();
  ok(r.all === ALL, 'A2: the sheets have the campaign items at once, each once', r.party);
  ok(r.rev === (await camp()).rev, 'A2: the loaded party is brought up to the campaign straight away', r.rev);
  ok(r.gp === gp0, 'A2: gold the campaign handed out since that export is on the sheets, once', { before: gp0, now: r.gp });
  await settle();
  r = await loot(); ok(r.all === ALL && !r.used.length, 'A2: still each once after the campaign has answered, nothing reported used', r);
  r = await camp(); ok(r.items === ALL, 'A2: the campaign still has all three items', r.items);

  // ---------- (A3) a party file that was never linked to a campaign ----------
  ok(await importParty(unlinked, 'Unlinked_Party.json') === true, 'a party file from before the campaign is loaded');
  await settle();
  r = await loot(); ok(r.all === ALL && !r.used.length, 'A3: the loaded party carries the loot, nothing reported used', r);
  r = await camp(); ok(r.items === ALL && r.party === 'Tara,Bren', 'A3: the campaign still has all three items and the same party', r);

  // ---------- (A4) what is really used up still leaves the campaign ----------
  await ev(() => { const m = P.members.find(m => (memberData(m).inventory || []).some(i => i.name === 'Lucky Coin')); if (!m) return; if (m.id !== P.activeId) switchMember(m.id); removeItem(S.inventory.find(i => i.name === 'Lucky Coin').id); }); await settle();
  r = await camp(); ok(r.items === 'Old Map, Silver Key', 'A4: an item removed on the sheet is dropped from the campaign as before', r.items);
  r = await loot(); ok(r.all === 'Old Map, Silver Key' && !r.used.length, 'A4: and the sheet forgets the report once the campaign has taken it', r);
  // loading the party's own export changes nothing
  const gpA = (await loot()).gp;
  ok(await importParty(await ev(() => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); }), 'Same_Party.json') === true, 'the party\'s own export is loaded back');
  await settle();
  r = await loot(); ok(r.all === 'Old Map, Silver Key' && !r.used.length && r.gp === gpA, 'A4: loading the party\'s own export doubles nothing', r);
  r = await camp(); ok(r.items === 'Old Map, Silver Key', 'A4: and the campaign keeps both items', r.items);

  // ---------- (B) engine.html Import / Undo keep publishing ----------
  const engineFile = await ee(() => JSON.parse(JSON.stringify(game.getState())));
  const partyFile = await ev(() => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); });
  const importGame = st => ee(st => new Promise(res => { importGame({ target: { files: [new File([JSON.stringify(st)], 'encounter.json')], value: '' } }); settled().then(res); }), st);
  await importGame(engineFile);
  let rev0 = (await camp()).rev;
  await ee(() => { run({ type: 'giveItem', item: 'Brass Bell', to: 'pc-1' }); });
  await settled.all(b);
  r = await camp(); ok(r.rev > rev0, 'B: after ⬆️ Import in engine.html the campaign still publishes to the sheet', { before: rev0, now: r.rev });
  r = await loot(); ok(/Brass Bell/.test(r.all), 'B: an item given after the Import reaches the sheet', r.party);
  rev0 = (await camp()).rev;
  await ee(() => { undo(); }); await settled.all(b);
  await ee(() => { run({ type: 'giveItem', item: 'Tin Whistle', to: 'pc-1' }); }); await settled.all(b);
  r = await camp(); ok(r.rev > rev0 && /Tin Whistle/.test(r.items), 'B: after ↶ Undo the campaign still publishes', { before: rev0, now: r.rev, items: r.items });
  r = await loot(); ok(/Tin Whistle/.test(r.all) && !/Brass Bell/.test(r.all), 'B: the sheet follows the Undo (the undone item is gone, the new one is there)', r.party);
  await settle();
  r = await loot(); const lootNow = r.all; const gpNow = r.gp;
  ok(lootNow === 'Old Map, Silver Key, Tin Whistle' && (await camp()).items === lootNow, 'B: sheet and campaign agree on the loot', { sheet: lootNow, campaign: (await camp()).items });

  // ---------- (C) both saves restored into a fresh browser ----------
  const restore = async (pf, label, rev) => {
    const eng = await ee(() => JSON.parse(JSON.stringify(game.getState())));
    const file = JSON.parse(JSON.stringify(pf)); if (rev !== undefined) file.campaignRev = rev;
    await ev(() => { localStorage.clear(); }); await en.reload(); await settled.all(b); await sh.reload(); await settled.all(b);
    await ee(MODULE);
    await importGame(eng);
    ok(await importParty(file, 'Restored_Party.json') === true, `${label}: the party file is loaded into the fresh browser`);
    await settled.all(b);
    let r = await camp();
    ok(r.rev < (file.campaignRev || 0) || rev === 1, `${label}: the campaign publishes from the start again (party file ${file.campaignRev}, campaign ${r.rev})`);
    // the campaign changes something: the sheet has to follow
    await ee(() => { run({ type: 'damage', target: 'pc-1', amount: 3 }); run({ type: 'giveItem', item: 'Glass Eye', to: 'pc-2' }); });
    await settled.all(b);
    const hp = await ee(() => game.getCreature('pc-1').hp);
    r = await ev(() => { saveNow(); return { hp: parseInt(memberData(memberById('pc-1')).hp), rev: P.campaignRev }; });
    ok(r.hp === hp, `${label}: damage dealt in the campaign reaches the sheet`, { sheet: r.hp, campaign: hp });
    ok(r.rev === (await camp()).rev, `${label}: the sheet is in step with the campaign`, { sheet: r.rev, campaign: (await camp()).rev });
    r = await loot();
    ok(r.all === 'Glass Eye, ' + lootNow.replace(/, Glass Eye/g, '').replace(/^Glass Eye, /, ''), `${label}: the loot is on the sheets once, with the new item`, r.party);
    ok(!r.used.length, `${label}: nothing is reported used`, r.used);
    ok(r.gp === gpNow, `${label}: the party's gold is unchanged`, { before: gpNow, now: r.gp });
    // the sheet changes something: the campaign has to follow
    await ev(() => { if (P.activeId !== 'pc-1') switchMember('pc-1'); $('charHP').value = String((parseInt($('charHP').value) || 0) - 2); saveNow(); });
    await settle();
    const after = await ee(() => game.getCreature('pc-1').hp);
    ok(after === hp - 2, `${label}: an HP change on the sheet reaches the campaign`, { campaign: after, expected: hp - 2 });
    r = await camp(); ok(r.items === 'Glass Eye, ' + lootNow.replace(/, Glass Eye/g, '').replace(/^Glass Eye, /, ''), `${label}: the campaign keeps every item`, r.items);
    // put things back for the next round
    await ee(() => { run({ type: 'dropItem', item: 'Glass Eye' }); run({ type: 'heal', target: 'pc-1', amount: 50 }); }); await settle();
  };
  await restore(partyFile, 'C1 (party file at 88, like SKT_Run4)', 88);
  const again = await ev(() => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); });
  await restore(again, 'C2 (party file as exported)');
  const third = await ev(() => { saveNow(); return JSON.parse(JSON.stringify(partyWithLog())); });
  await restore(third, 'C3 (party file at 1: the numbers happen to match)', 1);

  // ---------- (D) the real SKT_Run4 saves ----------
  const f4e = path.join(ROOT, 'saves', 'SKT_Run4_engine.json'), f4p = path.join(ROOT, 'saves', 'SKT_Run4_party.json');
  if (fs.existsSync(f4e) && fs.existsSync(f4p) && await ee(() => !!SRDEngine.MODULES.skt)) {
    const g4 = JSON.parse(fs.readFileSync(f4e, 'utf8')), p4 = JSON.parse(fs.readFileSync(f4p, 'utf8'));
    await ev(() => { localStorage.clear(); }); await en.reload(); await settled.all(b); await sh.reload(); await settled.all(b);
    await importGame(g4);
    if (process.env.RELOAD_ENGINE) { await en.reload(); await settled.all(b); }   // shows the old counter problem on its own, apart from (B)
    // the sheet is still empty: it must not take Aldric's place in the campaign
    await settled.all(b);
    r = await ee(() => ({ party: game.party().map(p => `${p.name} ${p.level}`).join(), time: game.view().time }));
    ok(r.party === Object.values(g4.creatures).filter(c => c.kind === "pc").map(c => `${c.name} ${c.level}`).join(), 'D: the empty sheet of the fresh browser replaces no one in the restored campaign', r.party);
    ok(await ev(() => !$('charName').value && !(S.inventory || []).some(i => i.campaign)), 'D: and the empty sheet takes nothing from the campaign');
    ok(await importParty(p4, 'SKT_Run4_party.json') === true, 'D: SKT_Run4_party.json is loaded into a fresh browser');
    await settled.all(b);
    r = await camp(); ok(r.rev < p4.campaignRev, `D: the campaign publishes from the start (party file ${p4.campaignRev}, campaign ${r.rev})`);
    const id = p4.members[0].id;
    const want = lst => lst.slice().sort().join(', ');
    const had = want(p4.members.flatMap(m => (m.data.inventory || []).filter(i => i.campaign).map(i => i.name)));
    const gp4 = p4.members.reduce((a, m) => a + (parseFloat((m.data.currency || {}).gp) || 0), 0);
    await ee(id => { run({ type: 'damage', target: id, amount: 4 }); run({ type: 'giveItem', item: 'Glass Eye', to: id }); }, id);
    await settled.all(b);
    const hp = await ee(id => game.getCreature(id).hp, id);
    r = await ev(id => { saveNow(); return { hp: parseInt(memberData(memberById(id)).hp), rev: P.campaignRev, name: memberData(memberById(id)).name }; }, id);
    ok(r.hp === hp, `D: damage to ${r.name} in the campaign reaches the sheet`, { sheet: r.hp, campaign: hp });
    r = await loot();
    ok(r.all === want(had.split(', ').concat(['Glass Eye'])), 'D: the Run 4 loot is on the sheets once, with the new item', r.party);
    ok(!r.used.length && r.gp === gp4, 'D: nothing reported used, gold unchanged', { used: r.used, gp: r.gp, was: gp4 });
    await settle();
    r = await camp(); ok(r.items === want(g4.campaign.world.items.map(i => i.name).concat(['Glass Eye'])), 'D: the campaign keeps every Run 4 item', r.items);
    r = await ee(() => ({ time: game.view().time, party: game.party().map(p => `${p.name} ${p.level}`).join() }));
    ok(r.time === g4.time, 'D: the long rest noted in the party file is not taken a second time (the clock has not moved)', { time: r.time, was: g4.time });
    ok(r.party === Object.values(g4.creatures).filter(c => c.kind === "pc").map(c => `${c.name} ${c.level}`).join(), 'D: the campaign party is who it was', r.party);
    // the engine page reopened later (a normal start-up) keeps counting where it was
    const revBefore = (await camp()).rev;
    await en.reload(); await settled.all(b);
    await ee(id => { run({ type: 'heal', target: id, amount: 1 }); }, id); await settled.all(b);
    const hp2 = await ee(id => game.getCreature(id).hp, id);
    r = await ev(id => { saveNow(); return { hp: parseInt(memberData(memberById(id)).hp), rev: P.campaignRev }; }, id);
    ok(r.hp === hp2 && r.rev > revBefore, 'D: after engine.html is reopened the sheet still follows', { sheet: r.hp, campaign: hp2, rev: r.rev });
  } else console.log('SKIP D: the SKT pack or the Run 4 saves are not here');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
