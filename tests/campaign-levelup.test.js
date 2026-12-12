// Campaign level-ups reach the character sheets, and a party slot given to another character is re-keyed.
//  1. A milestone on the Adventure page (engine.html) raises level and Max HP on every sheet; each sheet then
//     runs its own level-up (features, choices) when it is on screen; the campaign takes the new features back.
//  2. A slot whose character is replaced (new character, or a swap from the saved characters) takes nothing the
//     campaign holds for the one who left, and the campaign's slot becomes the newcomer.
//  3. Old publishes and old campaign saves (no level, Max HP or character id) still sync as before.
//   node tests/campaign-levelup.test.js [path to SoloPlay]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const open = async (file) => { const p = await settled.page(b); p.on('pageerror', e => errs.push('PAGEERR ' + file + ' ' + e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_FILE_NOT_FOUND/.test(m.text())) errs.push('CONSOLE ' + file + ' ' + m.text()); }); p.on('dialog', d => d.accept()); await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/${file}`); return p; };
 
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const sh = await open('index.html'); await sh.evaluate(() => localStorage.clear()); await sh.reload(); await settled.all(b);
  const ev = (f, ...a) => sh.evaluate(f, ...a);
  // answers whatever level-up window is open (ability scores, a choice, skills), until none is left
  const answer = async (rounds = 14) => { for (let i = 0; i < rounds; i++) { await settled.all(b); const open = await ev(() => $('modalOverlay').style.display === 'flex'); if (!open) continue;
    await ev(() => { if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('#modalContent .modal-choice-btn'); if (c) { c.click(); return; }
      const cbs = [...document.querySelectorAll('.skill-modal-cb')].filter(x => !x.disabled); if (cbs.length) { cbs.slice(0, 4).forEach(x => { if (!x.checked) x.click(); }); const okb = [...document.querySelectorAll('#modalContent button')].find(x => /confirm|ok|done|apply/i.test(x.textContent)); if (okb) { okb.click(); return; } }
      const skip = document.querySelector('#modalContent .modal-skip'); if (skip) { skip.click(); return; } closeModal(); }); } };

  // ---------- a party of two level 1 fighters, built by the sheet's own Sync ----------
  await ev(() => { $('charName').value = 'Tara'; ABILS.forEach((a, i) => { $(`stat${cap(a)}`).value = [16, 14, 14, 10, 12, 8][i]; }); $('charRace').value = 'Human'; $('charClass').value = 'Fighter'; handleClassChange(); });
  let s = ev(() => syncFeatures()); await answer(); await s;
  await ev(() => { $('charHP').value = $('charMaxHP').value; saveNow();
    const d = JSON.parse(JSON.stringify(memberById('pc-1').data)); d.name = 'Bren'; delete d.charId;
    P.members.push({ id: 'pc-2', control: 'player', data: d }); saveNow(); showTab('play'); });
  let r = await ev(() => ({ lvl: $('charLevelNum').value, max: $('charMaxHP').value, hp: $('charHP').value, applied: S.appliedLevel, as: !!findTracker('Action Surge') }));
  ok(r.lvl === '1' && r.max === '12' && r.hp === '12' && !r.as, 'two level 1 fighters on the sheet (Max HP 12, no Action Surge yet)', r);

  // ---------- the campaign: a small module with two milestones ----------
  const en = await open('engine.html'); await settled.all(b);
  const ee = (f, ...a) => en.evaluate(f, ...a);
  r = await ee(() => {
    game = SRDEngine.createGame({ seed: 'lvl' }); game.on(() => save()); game.on(() => { if (game.view().campaign) SoloBridge.publish(game); });
    addMyCharacter();
    const x = game.dispatch({ type: 'loadModule' }); save(); render(); SoloBridge.publish(game);
    return { ok: x.ok || x.error, party: game.party().map(p => ({ id: p.id, name: p.name, level: p.level, hp: p.hp, maxHp: p.maxHp, charId: p.charId })) };
  });
  ok(r.ok === true && r.party.length === 2 && r.party[0].maxHp === 12, 'the campaign starts with both sheet characters', r);
  await settled.all(b);
  ok(await ev(() => P.campaignModule === 'sandbox' && P.campaignRev >= 1), 'the sheet is linked to the campaign');
  r = await ev(() => JSON.parse(localStorage.getItem('soloDndCampaignParty')).members['pc-1']);
  ok(r.level === 1 && r.maxHp === 12 && r.className === 'Fighter' && 'charId' in r, 'the campaign publishes each member\'s level, Max HP, class and character id', r);

  // Tara took 5 damage in the campaign before the milestone
  await ee(() => { game.dispatch({ type: 'damage', target: 'pc-1', amount: 5 }); }); await settled.all(b);
  ok(await ev(() => $('charHP').value === '7'), 'campaign damage shows on the sheet', await ev(() => $('charHP').value));

  // ---------- (1) milestone: level 2 (⭐ Milestone reached with Level up) ----------
  r = await ee(() => { const x = game.dispatch({ type: 'milestone', text: 'Reached the hall', levelUp: true }); return { ok: x.ok || x.error, party: game.party().map(p => ({ level: p.level, hp: p.hp, maxHp: p.maxHp })), log: game.view().log.slice(-4).map(l => l.text).join(' || ') }; });
  ok(r.ok === true && r.party[0].level === 2 && r.party[0].maxHp === 20 && r.party[0].hp === 15, 'the milestone raises the campaign copy to level 2 (HP 15/20)', r.party);
  ok(/level up with the campaign/.test(r.log), 'the campaign log says the sheets level up with it', r.log.slice(-200));
  await settled.all(b); await answer(); await settled.all(b);
  r = await ev(() => ({ lvl: $('charLevelNum').value, max: $('charMaxHP').value, hp: $('charHP').value, applied: S.appliedLevel, as: !!findTracker('Action Surge'), hd: $('hitDiceLeft').textContent, log: [...$('log').children].slice(-6).map(x => x.innerText).join(' || ') }));
  ok(r.lvl === '2', 'the sheet\'s level follows the campaign', r.lvl);
  ok(r.max === '20' && r.hp === '15', 'Max HP rises on the sheet and current HP matches the campaign (no double heal)', r.hp + '/' + r.max);
  ok(r.applied === 2 && r.as, 'the sheet ran its own level-up: Action Surge is there', { applied: r.applied, as: r.as });
  ok(/reached level 2 in the campaign/.test(r.log) && /Level up! 1 → 2/.test(r.log), 'the sheet log says why it leveled', r.log.slice(0, 200));
  ok(await ev(() => { const bar = document.querySelector('#rosterBar, .roster'); const h = memberHP(memberById('pc-1')); return h.max === 20 && h.hp === 15; }), 'the party bar reads the new Max HP for the HP bar');
  // the other member: level and Max HP now, the choices when they come on screen
  r = await ev(() => { const d = memberById('pc-2').data; return { lvl: d.level, max: d.maxHp, hp: d.hp, applied: d.appliedLevel, as: (d.trackers || []).some(t => t.name === 'Action Surge') }; });
  ok(r.lvl === '2' && r.max === '20' && r.hp === '20' && r.applied === 1 && !r.as, 'the member off screen has the level and Max HP already; their level-up waits', r);
  ok(await ev(() => JSON.parse(localStorage.getItem('soloDndParty')).members[1].data.maxHp === '20'), 'and that is saved');
  await ev(() => { switchMember('pc-2'); }); await settled.all(b); await answer(); await settled.all(b);
  r = await ev(() => ({ who: $('charName').value, lvl: $('charLevelNum').value, max: $('charMaxHP').value, hp: $('charHP').value, applied: S.appliedLevel, as: !!findTracker('Action Surge') }));
  ok(r.who === 'Bren' && r.applied === 2 && r.as && r.max === '20' && r.hp === '20', 'switching to them runs their level-up', r);
  ok(await ev(() => CampaignSync.levelUpDue() === false), 'nothing is left waiting on that sheet');
  await ev(() => { switchMember('pc-1'); saveNow(); }); await settled.all(b);
  ok(await ev(() => $('modalOverlay').style.display !== 'flex' && S.appliedLevel === 2), 'coming back to a sheet that is done asks nothing again');
  // sheet -> campaign: the new features
  r = await ee(() => game.party().map(p => ({ id: p.id, level: p.level, hp: p.hp, maxHp: p.maxHp, surge: !!(p.resources && p.resources['Action Surge']) })));
  ok(r[0].surge && r[1].surge && r[0].level === 2 && r[0].hp === 15 && r[0].maxHp === 20, 'the campaign copies take the new features (Action Surge) and keep level and HP', r);
  const pub0 = await ee(() => localStorage.getItem('soloDndCampaignParty')); await settled.all(b);
  r = await ee(a => ({ same: a === localStorage.getItem('soloDndCampaignParty'), log: game.view().log.filter(l => /updated from the character sheet/.test(l.text)).length }), pub0);
  ok(r.same && r.log <= 4, 'the two sides settle: no endless back-and-forth', r);

  // ---------- two levels at once (2 -> 4): the Ability Score Improvement is asked ----------
  r = await ee(() => { const x0 = game.dispatch({ type: 'milestone', text: 'Took the gate', levelUp: true }), x1 = game.dispatch({ type: 'milestone', text: 'Took the keep', levelUp: true }); const x = x0.ok ? x1 : x0; return { ok: x.ok || x.error, p: game.party().map(p => ({ level: p.level, hp: p.hp, maxHp: p.maxHp })) }; });
  ok(r.ok === true && r.p[0].level === 4 && r.p[0].maxHp === 36, 'two milestones in a row take the campaign to level 4 (Max HP 36)', r.p);
  await settled.all(b); await answer(20); await settled.all(b);
  r = await ev(() => ({ lvl: $('charLevelNum').value, max: parseInt($('charMaxHP').value), hp: parseInt($('charHP').value), applied: S.appliedLevel, asi: Object.keys(S.asi), sub: $('charSubclass').value, con: abilMod('con') }));
  ok(r.lvl === '4' && r.applied === 4 && r.asi.includes('4') && !!r.sub, 'the sheet goes to level 4 and asks for the subclass and the level 4 Ability Score Improvement', r);
  ok(r.max >= 36 && r.max - r.hp === 5, 'Max HP follows (and still 5 short of full, as in the campaign)', r.hp + '/' + r.max);
  await settled.all(b);
  r = await ee(() => game.party().map(p => ({ level: p.level, hp: p.hp, maxHp: p.maxHp })));
  const shHp = await ev(() => ({ hp: parseInt($('charHP').value), max: parseInt($('charMaxHP').value) }));
  ok(r[0].level === 4 && r[0].maxHp === shHp.max && r[0].hp === shHp.hp, 'sheet and campaign agree afterwards', { campaign: r[0], sheet: shHp });

  // ---------- a sheet with Max HP set by hand keeps its extra ----------
  await ev(() => { switchMember('pc-2'); }); await settled.all(b); await answer(20); await settled.all(b);
  r = await ev(() => ({ lvl: $('charLevelNum').value, applied: S.appliedLevel, max: $('charMaxHP').value }));
  ok(r.lvl === '4' && r.applied === 4, 'the second member catches up to level 4 when shown', r);

  // ---------- leveling on the sheet itself still works and reaches the campaign ----------
  s = ev(() => { $('charLevelNum').value = 5; return handleLevelChange(); }); await answer(); await s; await ev(() => saveNow()); await settled.all(b);
  r = await ee(() => { const p = game.getCreature('pc-2'); return { level: p.level, maxHp: p.maxHp, apa: p.attacksPerAction }; });
  const m5 = await ev(() => parseInt($('charMaxHP').value));
  ok(r.level === 5 && r.maxHp === m5 && r.apa === 2, 'a level-up made on the sheet reaches the campaign (level 5, Extra Attack)', { r, sheetMax: m5 });
  await settled.all(b);
  ok(await ev(() => $('charLevelNum').value === '5' && S.appliedLevel === 5 && $('modalOverlay').style.display !== 'flex'), 'and the campaign does not push it back down or ask again');
  ok(await ev(() => memberById('pc-1').data.level === '4'), 'the other character stays at the campaign level');

  // ---------- (2) the slot gets a different character ----------
  await ev(() => { switchMember('pc-1'); }); await settled.all(b);
  await ee(() => { game.dispatch({ type: 'damage', target: 'pc-1', amount: 3 }); game.dispatch({ type: 'applyCondition', target: 'pc-1', condition: 'poisoned' }); }); await settled.all(b);
  const before = await ev(() => ({ hp: $('charHP').value, id: S.charId || null, name: $('charName').value, cond: Object.keys(S.conditions) }));
  // a saved level 1 wizard waits in the saved characters; she takes Tara's place
  await ev(() => {
    const wiz = { version: 3, name: 'Elowen', level: '1', appliedLevel: 1, className: 'Wizard', race: 'Elf', bg: 'Sage', hp: '6', maxHp: '8', ac: '12', speed: '30', hitDice: 'd6', autoHP: true, stats: { str: 8, dex: 14, con: 14, int: 16, wis: 12, cha: 10 }, saves: { int: true, wis: true }, skills: {}, trackers: [], weapons: [{ id: 1, name: 'Dagger', ability: 'dex', dmgDice: '1d4', dmgType: 'Piercing', isProf: true, range: 'melee' }], spellSlots: { 1: { max: 2, used: 0 } }, spellAbility: 'int', conditions: {}, inventory: [], charId: 'ch-elowen' };
    writeSavedChars([{ id: 'ch-elowen', savedAt: Date.now(), portrait: null, data: wiz }, ...readSavedChars()]);
  });
  r = await ev(() => playSavedCharacter('ch-elowen')); await settled.all(b);
  r = await ev(() => ({ who: $('charName').value, hp: $('charHP').value, max: $('charMaxHP').value, lvl: $('charLevelNum').value, cond: Object.keys(S.conditions), id: S.charId, modal: $('modalOverlay').style.display === 'flex', saved: readSavedChars().map(c => c.data.name + ':' + c.data.hp + ':' + c.data.level) }));
  ok(r.who === 'Elowen' && r.id === 'ch-elowen', 'a saved character is swapped onto the sheet', r.who);
  ok(r.hp === '6' && r.max === '8' && r.lvl === '1' && !r.cond.includes('poisoned') && !r.modal, 'she keeps her own HP, level and conditions: nothing of the one who left crosses over', r);
  ok(r.saved.some(x => x === `Tara:${before.hp}:4`), 'the one who left is in the saved characters with their own HP and level', r.saved);
  r = await ee(() => { const p = game.getCreature('pc-1'); return { name: p.name, level: p.level, hp: p.hp, maxHp: p.maxHp, charId: p.charId, cls: p.className, cond: Object.keys(p.conditions || {}), slots: p.slots, order: game.party().map(x => x.id), camp: game.view().campaign.level, log: game.view().log.slice(-3).map(l => l.text).join(' || ') }; });
  ok(r.name === 'Elowen' && r.charId === 'ch-elowen' && r.cls === 'Wizard', 'the campaign\'s slot is re-keyed to the new character', r);
  ok(r.level === 1 && r.hp === 6 && r.maxHp === 8 && !r.cond.includes('poisoned') && r.slots && r.slots[1].max === 2, 'with her own level, HP, spell slots and no leftover condition', r);
  ok(r.order.join() === 'pc-1,pc-2' && r.camp === 4 && /takes Tara's place/.test(r.log), 'the slot keeps its place in the party, the campaign level stays, and the log says who came in', r.log.slice(-160));
  r = await ev(() => JSON.parse(localStorage.getItem('soloDndCampaignParty')).members['pc-1']);
  ok(r.name === 'Elowen' && r.charId === 'ch-elowen' && r.hp === 6, 'and the campaign publishes the newcomer', r);
  // HP sync works for the newcomer afterwards
  await ee(() => { game.dispatch({ type: 'damage', target: 'pc-1', amount: 2 }); }); await settled.all(b);
  ok(await ev(() => $('charHP').value === '4' && $('charName').value === 'Elowen'), 'HP sync then works for the newcomer', await ev(() => $('charHP').value));
  // swap back: Tara returns as she left
  r = await ev(() => { const t = readSavedChars().find(c => c.data.name === 'Tara'); return playSavedCharacter(t.id); }); await settled.all(b);
  r = await ev(() => ({ who: $('charName').value, hp: $('charHP').value, lvl: $('charLevelNum').value, saved: readSavedChars().map(c => c.data.name + ':' + c.data.hp) }));
  const back = await ee(() => { const p = game.getCreature('pc-1'); return { name: p.name, level: p.level, hp: p.hp }; });
  ok(r.who === 'Tara' && r.hp === before.hp && r.lvl === '4' && r.saved.includes('Elowen:4'), 'swapping back brings Tara as she left, and Elowen keeps her own HP in the saved list', r);
  ok(back.name === 'Tara' && back.level === 4 && String(back.hp) === before.hp, 'and the campaign has Tara again', back);

  // ---------- a member the campaign published for someone else is not applied (engine page closed) ----------
  await en.close(); await settled.all(b);
  r = await ev(() => {
    const pub = JSON.parse(localStorage.getItem('soloDndCampaignParty'));
    const P2 = { members: [{ id: 'pc-1', data: { name: 'Zed', className: 'Rogue', race: 'Halfling', level: '1', hp: '9', maxHp: '9', charId: 'ch-zed', conditions: {} } }, { id: 'pc-2', data: JSON.parse(JSON.stringify(memberById('pc-2').data)) }], campaignModule: pub.module, campaignRev: pub.rev - 1, campaignSeq: pub.seq };
    pub.members['pc-2'].hp = 3;
    localStorage.setItem('soloDndCampaignParty', JSON.stringify(pub));
    const changed = SoloBridge.syncSheetParty(P2);
    pub.members['pc-2'].hp = parseInt(memberById('pc-2').data.hp); localStorage.setItem('soloDndCampaignParty', JSON.stringify(pub));
    return { changed, zed: P2.members[0].data.hp + '/' + P2.members[0].data.level, bren: P2.members[1].data.hp, rev: P2.campaignRev === pub.rev };
  });
  ok(r.changed && r.zed === '9/1' && r.bren === '3' && r.rev, 'with the campaign page closed, the newcomer still takes nothing of the old slot; the others sync', r);

  // ---------- (3) older data ----------
  r = await ev(() => {
    const E = SRDEngine, out = {};
    // a publish from before this change: no level, Max HP or ids
    const d = { name: 'Old', className: 'Fighter', race: 'Human', level: '3', appliedLevel: 3, hp: '20', maxHp: '28', spellSlots: {}, trackers: [], conditions: {} };
    const m = { name: 'Old', hp: 11, tempHp: 2, hitDiceUsed: 1, slots: {}, uses: {}, conditions: {}, deathSaves: { successes: 0, failures: 0 }, exhaustion: 0 };
    const o = SoloBridge.campaignToSheet(d, m);
    out.old = o.hp === '11' && o.maxHp === '28' && o.level === '3' && o.appliedLevel === 3 && o.tempHp === '2';
    // renamed character, no ids anywhere: still the same person
    out.renamed = E.sheetReplaced({ name: 'Old', className: 'Fighter', species: 'Human' }, { name: 'Older', className: 'Fighter', race: 'Human' }) === false;
    out.other = E.sheetReplaced({ name: 'Old', className: 'Fighter', species: 'Human' }, { name: 'Zed', className: 'Rogue', race: 'Human' }) === true;
    out.ids = E.sheetReplaced({ name: 'Old', charId: 'a' }, { name: 'Old', charId: 'b' }) === true && E.sheetReplaced({ name: 'A', charId: 'a', className: 'Fighter' }, { name: 'B', className: 'Rogue', charId: 'a' }) === false;
    out.oldPub = E.sheetReplaced({ name: 'Old' }, { name: 'Renamed' }) === false && E.sheetReplaced({ name: 'Old' }, { name: 'New', charId: 'x' }) === true;
    // the campaign is at a lower level than the sheet: the sheet is not pulled down
    const o2 = SoloBridge.campaignToSheet(d, Object.assign({}, m, { level: 2, maxHp: 20 }));
    out.notDown = o2.level === '3' && o2.maxHp === '28';
    // an old campaign save (creatures without charId or the new fields) loads, publishes and syncs
    const g = E.createGame({ seed: 'old' });
    g.dispatch({ type: 'addCharacter', character: { name: 'Old', level: 3, className: 'Fighter', race: 'Human', hp: 20, maxHp: 28, hitDice: 'd10', stats: { con: 14 } } });
    const st = JSON.parse(g.toJSON()); delete st.creatures['pc-1'].charId;
    const g2 = E.createGame({ state: st }); const c = g2.getCreature('pc-1');
    out.loads = c.name === 'Old' && c.maxHp === 28 && c.charId === undefined;
    const rr = g2.dispatch({ type: 'syncCharacter', id: 'pc-1', character: { name: 'Old', level: 3, className: 'Fighter', race: 'Human', hp: 9, maxHp: 28, hitDice: 'd10', stats: { con: 14 }, charId: 'ch-old' }, takeHp: true });
    const c2 = g2.getCreature('pc-1');
    out.adopts = rr.ok && c2.charId === 'ch-old' && c2.hp === 9 && !/takes .* place/.test(g2.view().log.slice(-1)[0].text);
    return out;
  });
  ok(r.old, 'a publish without level or Max HP syncs as before (HP, temp HP; level and Max HP untouched)');
  ok(r.renamed && r.other && r.ids && r.oldPub, 'who-is-who: ids decide; without ids a renamed character stays, a different name and class is someone else', r);
  ok(r.notDown, 'a sheet above the campaign level is never pulled down');
  ok(r.loads && r.adopts, 'an older campaign save loads, and its member takes the sheet\'s character id on the next sync without being replaced', r);

  // ---------- a game that was already out of step before this change ----------
  // (the campaign reached level 2 with the old version: the sheet stayed level 1, 12 Max HP, and counted as caught up)
  {
    await sh.goto('about:blank');
    const e3 = await open('engine.html'); await settled.all(b);
    await e3.evaluate(() => {
      localStorage.clear();
      const hero = { version: 3, name: 'Stuck', level: '1', appliedLevel: 1, className: 'Fighter', race: 'Human', hp: '12', maxHp: '12', ac: '16', speed: '30', hitDice: 'd10', autoHP: true, stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 8 }, saves: { str: true, con: true }, skills: {}, trackers: [], weapons: [], conditions: {}, inventory: [], asi: {} };
      game = SRDEngine.createGame({ seed: 'stuck' });
      game.dispatch({ type: 'addCharacter', character: hero, id: 'pc-1' }); game.dispatch({ type: 'loadModule' }); game.dispatch({ type: 'milestone', text: 'Reached the hall', levelUp: true });
      const st = JSON.parse(game.toJSON()); delete st.creatures['pc-1'].charId;       // as the old version saved it
      localStorage.setItem('soloDndEngineGame', JSON.stringify(st));
      const pub = SoloBridge.snapshot(game); Object.values(pub.members).forEach(m => { delete m.level; delete m.maxHp; delete m.charId; delete m.className; delete m.species; });
      Object.assign(pub, { rev: 7, at: Date.now(), seq: 0, ledger: [] }); localStorage.setItem('soloDndCampaignParty', JSON.stringify(pub));
      localStorage.setItem('soloDndParty', JSON.stringify({ version: 1, activeId: 'pc-1', members: [{ id: 'pc-1', control: 'player', data: hero }], shared: {}, campaignModule: 'sandbox', campaignRev: 7, campaignSeq: 0 }));
    });
    await e3.close();
    const e4 = await open('engine.html'); await settled.all(b);
    const c0 = await e4.evaluate(() => { const p = game.getCreature('pc-1'); return { level: p.level, hp: p.hp, maxHp: p.maxHp, rev: JSON.parse(localStorage.getItem('soloDndCampaignParty')).rev }; });
    await sh.goto(`file://${ROOT}/index.html`); await settled.all(b); await answer(20); await settled.all(b);
    r = await ev(() => ({ lvl: $('charLevelNum').value, hp: $('charHP').value, max: $('charMaxHP').value, applied: S.appliedLevel, as: !!findTracker('Action Surge'), bar: memberHP(memberById('pc-1')) }));
    ok(c0.level === 2 && c0.maxHp === 20 && c0.rev === 8, 'an older game where the campaign was already level 2: opening the Adventure page publishes the level', c0);
    ok(r.lvl === '2' && r.max === '20' && r.hp === '20' && r.bar.max === 20 && r.applied === 2 && r.as, 'and the level 1 sheet that was left behind catches up: level 2, Max HP 20 on the HP bar, level 2 features', r);
    await e4.close();
  }

  // the shipped campaign saves: published by the PREVIOUS version first (argv[3] = a copy of the app from before
  // this change), then opened with this one, the way an existing game meets the update
  const OLD = process.argv[3] && fs.existsSync(path.join(process.argv[3], 'engine.html')) ? process.argv[3] : null;
  for (const name of ['SKT_Run4', 'SKT_Run3']) {
    const eg = path.join(ROOT, 'saves', `${name}_engine.json`), pg = path.join(ROOT, 'saves', `${name}_party.json`);
    if (!fs.existsSync(eg) || !fs.existsSync(pg)) continue;
    await sh.goto('about:blank');                                  // so the sheet's closing save doesn't write over the save files
    const st = await open('rules.html'); await settled.all(b);
    await st.evaluate((e, p) => { localStorage.clear(); localStorage.setItem('soloDndEngineGame', e); const P0 = JSON.parse(p); if (P0.shared) delete P0.shared.log; P0.campaignRev = 1; delete P0.campaignSeq; localStorage.setItem('soloDndParty', JSON.stringify(P0)); }, fs.readFileSync(eg, 'utf8'), fs.readFileSync(pg, 'utf8'));
    await st.close();
    const was = JSON.parse(fs.readFileSync(pg, 'utf8')).members.map(m => ({ id: m.id, name: m.data.name, level: parseInt(m.data.level), maxHp: parseInt(m.data.maxHp), items: (m.data.inventory || []).length, gp: (m.data.currency || {}).gp }));
    // The sheet in the save was caught up with the campaign: its loot counter (campaignSeq) belongs to what the Adventure
    // page had published in that browser. Here the page publishes afresh, so the sheet is marked caught up with that.
    // Without argv[3] this version does the first publish too; skipping the step left a sheet with no counter facing a
    // fresh loot list, which no real save has, and its three campaign items were then counted as added twice.
    { const e0 = await settled.page(b); await e0.goto(`file://${OLD || ROOT}/engine.html`); await settled.all(b);
      await e0.evaluate(() => { const pub = JSON.parse(localStorage.getItem('soloDndCampaignParty')); const P0 = JSON.parse(localStorage.getItem('soloDndParty')); P0.campaignRev = pub.rev; P0.campaignSeq = pub.seq; P0.campaignModule = pub.module; localStorage.setItem('soloDndParty', JSON.stringify(P0)); });
      await e0.close(); }
    const e2 = await open('engine.html'); await settled.all(b);
    const g = await e2.evaluate(() => ({ party: game.party().map(p => ({ id: p.id, name: p.name, level: p.level, hp: p.hp, maxHp: p.maxHp })), camp: (game.view().campaign || {}).level, pub: JSON.parse(localStorage.getItem('soloDndCampaignParty') || 'null') }));
    await sh.goto(`file://${ROOT}/index.html`); await settled.all(b); await answer(40); await settled.all(b);
    for (const id of await ev(() => P.members.map(m => m.id))) { await ev(i => switchMember(i), id); await settled.all(b); await answer(40); await settled.all(b); }
    await ev(() => saveNow()); await settled.all(b);
    const sheet = await ev(() => ({ rev: P.campaignRev, due: CampaignSync.levelUpDue(), members: P.members.map(m => { const d = memberData(m); return { id: m.id, name: d.name, level: parseInt(d.level), applied: d.appliedLevel, hp: parseInt(d.hp), maxHp: parseInt(d.maxHp), items: (d.inventory || []).length, gp: (d.currency || {}).gp }; }) }));
    const g3 = await e2.evaluate(() => ({ party: game.party().map(p => ({ id: p.id, name: p.name, level: p.level, hp: p.hp, maxHp: p.maxHp })), rev: JSON.parse(localStorage.getItem('soloDndCampaignParty')).rev, replaced: game.view().log.filter(l => /takes .* place in the party/.test(l.text)).length }));
    const line = L => L.map(p => `${p.name} L${p.level} ${p.hp}/${p.maxHp}`).join(', ');
    ok(g.party.length > 0 && g.pub && g.pub.members[g.party[0].id].level === g.party[0].level, `${name}: the saved campaign loads and publishes`, line(g.party));
    ok(sheet.rev === g3.rev && sheet.members.length === was.length, `${name}: the saved party loads and catches up with it`, line(sheet.members));
    ok(g3.replaced === 0 && g3.party.every(c => g.party.find(x => x.id === c.id).name === c.name) && sheet.members.every(m => was.find(w => w.id === m.id).name === m.name), `${name}: nobody is taken for a different character`);
    ok(sheet.members.every(m => { const c = g3.party.find(x => x.id === m.id), w = was.find(x => x.id === m.id); return m.level >= w.level && (!c || (m.level === Math.max(w.level, g.party.find(x => x.id === m.id).level) && c.level === m.level && c.maxHp === m.maxHp)); }) && !sheet.due,
      `${name}: every sheet is at least at the campaign's level, never lower than it was, and level and Max HP agree on both sides`, { was: was.map(w => `${w.name} L${w.level} max ${w.maxHp}`), now: line(sheet.members), campaign: line(g3.party) });
    ok(sheet.members.every(m => { const w = was.find(x => x.id === m.id); return m.items === w.items && String(m.gp) === String(w.gp); }), `${name}: no loot or gold was added twice`, sheet.members.map(m => `${m.name}: ${m.items} items, ${m.gp} gp`).join('; '));
    await e2.close();
  }

  const real = errs.filter(e => !/favicon/.test(e));
  ok(real.length === 0, 'no page errors', real.slice(0, 4).join(' | '));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
