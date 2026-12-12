// Campaign loot stays with the party when the character who carries it leaves the table.
//  1. 👥 Characters > Play (a saved character takes the slot): the newcomer carries the campaign items.
//  2. Swapping back: the items follow the slot again; the saved copies never hold them.
//  3. To saved (a member leaves the party): the items go to the first member who stays.
//  4. 🧝 New Character: the new character carries them.
//  5. Nothing is reported to the campaign as used up (P.usedItems), so engine.html keeps every item.
//  6. Import Save (one character) over a sheet: the loaded character carries them.
//  7. An item that really is used up or removed on a sheet is still dropped from the campaign.
//   node tests/campaign-loot-swap.test.js [path to SoloPlay]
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

  // ---------- Tara and Bren in the party, Mira in the saved characters ----------
  await ev(() => { $('charName').value = 'Tara'; ABILS.forEach((a, i) => { $(`stat${cap(a)}`).value = [16, 14, 14, 10, 12, 8][i]; }); $('charRace').value = 'Human'; $('charClass').value = 'Fighter'; handleClassChange(); });
  let s = ev(() => syncFeatures()); await answer(); await s;
  await ev(() => { $('charHP').value = $('charMaxHP').value; S.inventory.push({ id: newId(), name: 'Tara\'s Rope', qty: 1 }); saveNow();
    const base = JSON.parse(JSON.stringify(memberById('pc-1').data));
    const bren = JSON.parse(JSON.stringify(base)); bren.name = 'Bren'; delete bren.charId; bren.inventory = [{ id: 501, name: 'Bren\'s Lantern', qty: 1 }];
    P.members.push({ id: 'pc-2', control: 'player', data: bren });
    const mira = JSON.parse(JSON.stringify(base)); mira.name = 'Mira'; mira.race = 'Elf'; mira.charId = 'ch-mira'; mira.inventory = [{ id: 601, name: 'Mira\'s Flute', qty: 1 }];
    writeSavedChars([{ id: 'ch-mira', savedAt: Date.now(), portrait: null, data: mira }]);
    saveNow(); showTab('play'); });

  // ---------- a campaign that hands out three items ----------
  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  let r = await ee(() => {
    SRDEngine.MODULES['loot-test'] = { id: 'loot-test', title: 'Loot test', version: '1', start: 'gate',
      chapters: [{ id: 'c1', title: 'Part 1', levels: [1, 5] }], scenes: [{ id: 'gate', chapter: 'c1', title: 'Gate', exits: [] }] };
    game = SRDEngine.createGame({ seed: 'loot' }); game.on(() => save()); game.on(() => { if (game.view().campaign) SoloBridge.publish(game); });
    addMyCharacter();
    const x = game.dispatch({ type: 'loadModule' }); save(); render(); SoloBridge.publish(game);
    return { ok: x.ok || x.error, party: game.party().map(p => p.name) };
  });
  ok(r.ok === true && r.party.join() === 'Tara,Bren', 'the campaign starts with Tara and Bren', r);
  await settled.all(b);
  await ee(() => { game.dispatch({ type: 'giveItem', item: 'Silver Key', to: 'pc-1' }); game.dispatch({ type: 'giveItem', item: 'Old Map' }); game.dispatch({ type: 'giveItem', item: 'Lucky Coin', to: 'pc-2' }); SoloBridge.publish(game); });
  await settled.all(b);
  const loot = () => ev(() => { saveNow(); const names = inv => (inv || []).filter(i => i.campaign).map(i => i.name).sort().join(', '); const own = inv => (inv || []).filter(i => !i.campaign).map(i => i.name).sort().join(', ');
    const out = { used: (P.usedItems || []).map(x => x.name), party: {}, own: {}, saved: {}, savedOwn: {} };
    P.members.forEach(m => { const d = memberData(m); out.party[d.name] = names(d.inventory); out.own[d.name] = own(d.inventory); });
    readSavedChars().forEach(c => { out.saved[c.data.name] = names(c.data.inventory); out.savedOwn[c.data.name] = own(c.data.inventory); }); return out; });
  const camp = () => ee(() => ({ items: SoloBridge.snapshot(game).items.map(i => i.name).sort().join(', '), party: game.party().map(p => p.name).join() }));
  const settle = async () => { await ev(() => { saveData(); }); await settled.all(b); await ev(() => { saveData(); }); await settled.all(b); };   // a save on the sheet, the campaign's pull, its publish back
  r = await loot();
  ok(r.party.Tara === 'Old Map, Silver Key' && r.party.Bren === 'Lucky Coin', 'the campaign\'s items are on the sheets of their holders', r.party);
  await ev(() => { const k = S.inventory.find(i => i.name === 'Silver Key'); k.attuned = true; k.charges = 2; saveNow(); });

  // ---------- (1) Play: Mira takes Tara's place ----------
  ok(await ev(() => playSavedCharacter('ch-mira')), 'Mira is swapped in for Tara');
  await settle();
  r = await loot();
  ok(r.party.Mira === 'Old Map, Silver Key', 'Mira\*\* now carries|Mira now carries the campaign items Tara had', r.party);
  ok(r.own.Mira === 'Mira\'s Flute', 'and still has her own gear, not Tara\'s', r.own);
  ok(r.saved.Tara === '' && /Tara's Rope/.test(r.savedOwn.Tara), 'Tara waits in the saved characters with her own gear and none of the party\'s loot', { loot: r.saved.Tara, own: r.savedOwn.Tara });
  ok(!r.used.length, 'nothing is reported to the campaign as used up', r.used);
  ok(await ev(() => { const k = S.inventory.find(i => i.name === 'Silver Key'); return k && !k.attuned && k.charges === 2 && k.qty === 1; }), 'the item keeps its charges; Attunement does not pass to the newcomer');
  ok(await ev(() => /Mira\*\* now carries|Mira now carries/.test($('log').innerText)), 'the log says who carries the loot now');
  r = await camp();
  ok(r.items === 'Lucky Coin, Old Map, Silver Key', 'the campaign still has all three items', r.items);
  ok(r.party === 'Mira,Bren', 'and its first slot is Mira now', r.party);

  // ---------- (2) swap back ----------
  ok(await ev(() => playSavedCharacter(savedChars().find(c => c.data.name === 'Tara').id)), 'Tara is swapped back in');
  await settle();
  r = await loot();
  ok(r.party.Tara === 'Old Map, Silver Key' && /Tara's Rope/.test(r.own.Tara) && r.saved.Mira === '' && r.savedOwn.Mira === 'Mira\'s Flute' && !r.used.length, 'the loot follows the slot back to Tara; Mira keeps only her own gear', r);
  ok(await ev(() => S.inventory.filter(i => i.campaign).length === 2 && new Set(S.inventory.map(i => i.id)).size === S.inventory.length), 'no item is doubled and every inventory row keeps its own id');
  r = await camp(); ok(r.items === 'Lucky Coin, Old Map, Silver Key' && r.party === 'Tara,Bren', 'the campaign still has all three items', r);

  // ---------- (3) To saved: Tara (on screen) leaves, Bren stays ----------
  ok(await ev(() => benchMember('pc-1')), 'Tara goes to the saved characters');
  await settle();
  r = await loot();
  ok(r.party.Bren === 'Lucky Coin, Old Map, Silver Key' && r.own.Bren === 'Bren\'s Lantern', 'Bren, who stays, carries all the campaign items', r.party);
  ok(r.saved.Tara === '' && !r.used.length, 'Tara\'s saved copy holds none of them and nothing is reported used', r);
  r = await camp(); ok(r.items === 'Lucky Coin, Old Map, Silver Key', 'the campaign still has all three items', r.items);
  // a member who is not on screen leaves
  await ev(() => { addSavedToParty(savedChars().find(c => c.data.name === 'Tara').id); }); await settle();
  ok(await ev(() => $('charName').value === 'Tara' && benchMember('pc-2')), 'Tara rejoins and Bren (not on screen) goes to the saved characters');
  await settle();
  r = await loot();
  ok(r.party.Tara === 'Lucky Coin, Old Map, Silver Key' && r.saved.Bren === '' && r.savedOwn.Bren === 'Bren\'s Lantern' && !r.used.length, 'Tara carries the loot now; Bren\'s saved copy has only his own gear', r);
  ok(await ev(() => $('inventoryList').textContent.includes('Lucky Coin')), 'the Inventory on screen shows the item that was handed over');
  r = await camp(); ok(r.items === 'Lucky Coin, Old Map, Silver Key', 'the campaign still has all three items', r.items);

  // ---------- (4) New Character ----------
  r = await ev(async () => {
    Builder.open(); Builder.set('species', 'Dwarf'); Builder.set('cls', 'Cleric'); Builder.set('bg', 'Acolyte'); Builder.state().name = 'Dorn';
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; }
      [...document.querySelectorAll('#modalContent input[type=checkbox]')].forEach(x => { if (!x.disabled && !x.checked) x.click(); });
      const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) (any.find(x => x.id === 'btnConfirmSkills') || any[any.length - 1]).click(); }, 5);
    const done = await Promise.race([Builder.finish(), new Promise(res => setTimeout(() => res('timeout'), 15000))]);
    await settled();
    if (Builder.state() && Builder.state().mode === 'picker') Builder.savePicked();
    clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    return { done, who: $('charName').value, cls: $('charClass').value, gear: S.inventory.filter(i => !i.campaign).length };
  });
  ok(r.done === true && r.who === 'Dorn' && r.cls === 'Cleric' && r.gear > 0, 'a new character is made with the creator and has their starting gear', r);
  await settle();
  r = await loot();
  ok(r.party.Dorn === 'Lucky Coin, Old Map, Silver Key', 'the new character carries the party\'s campaign items', r.party);
  ok(r.saved.Tara === '' && /Tara's Rope/.test(r.savedOwn.Tara) && !r.used.length, 'Tara is kept without them and nothing is reported used', r);
  r = await camp(); ok(r.items === 'Lucky Coin, Old Map, Silver Key' && r.party.split(',')[0] === 'Dorn', 'the campaign still has all three items and Dorn in the slot', r);

  // ---------- (6) what is really used up still leaves the campaign ----------
  await ev(() => { removeItem(S.inventory.find(i => i.name === 'Lucky Coin').id); }); await settle();
  r = await camp(); ok(r.items === 'Old Map, Silver Key', 'an item removed on the sheet is dropped from the campaign as before', r.items);
  r = await loot(); ok(r.party.Dorn === 'Old Map, Silver Key' && !r.used.length, 'and the sheet forgets the report once the campaign has taken it', r);
  // the campaign takes one away: it leaves the sheet
  await ee(() => { game.dispatch({ type: 'dropItem', item: 'Old Map' }); SoloBridge.publish(game); }); await settled.all(b);
  r = await loot(); ok(r.party.Dorn === 'Silver Key', 'an item the campaign removes leaves the sheet as before', r.party);

  // ---------- Import Save (one character) over the sheet: the same swap by another door ----------
  const importOne = d => ev(d => new Promise(res => { importCharacter({ target: { files: [new File([JSON.stringify(d)], 'Zed_Export.json')], value: '' } }); settled().then(res); }), d);
  const zed = await ev(() => { const d = JSON.parse(JSON.stringify(memberOnly(gatherCharData({ log: false })))); d.name = 'Zed'; d.charId = 'ch-zed'; d.inventory = [{ id: 701, name: 'Zed\'s Dice', qty: 1 }]; return d; });
  await importOne(zed); await settle();
  r = await loot();
  ok(r.party.Zed === 'Silver Key' && r.own.Zed === 'Zed\'s Dice' && !r.used.length, 'a character loaded with Import Save carries the campaign item of the one it replaced', r);
  r = await camp(); ok(r.items === 'Silver Key', 'the campaign keeps it', r.items);
  // loading a file that already holds the item (the same character's own export) does not double it
  await importOne(await ev(() => JSON.parse(JSON.stringify(gatherCharData())))); await settle();
  r = await loot(); ok(r.party.Zed === 'Silver Key' && !r.used.length, 'loading a save that already has the item does not double it', r.party);
  r = await camp(); ok(r.items === 'Silver Key', 'and the campaign still has exactly one', r.items);

  // ---------- without a campaign nothing changes hands ----------
  r = await ev(() => { const keep = P.campaignModule; const withIt = CampaignSync.lootOf(S.inventory).length; P.campaignModule = null; const without = CampaignSync.lootOf(S.inventory).length; P.campaignModule = keep; return { withIt, without }; });
  ok(r.withIt === 1 && r.without === 0, 'only items the linked campaign still holds count as party loot', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
