// Spells cast "once per Long Rest without a slot" (Magic Initiate, species lineage spells, Fey-Touched...).
//   node tests/free-spells.test.js [path to SoloPlay]
// - the first cast spends no slot; the next one uses a slot; a character with no slots can still cast it once
// - Magic Initiate's free cast is its "Feat: Magic Initiate (...)" card (one count, not two)
// - a Long Rest gives the free cast back; an old save (only the note on the spell) gets it too
// - in a fight: the free cast spends the Action, and is not the turn's one spell with a slot
// - a spell without the note is exactly as before
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const ROOT = process.argv[2] || require('path').resolve(__dirname, '..');
let fails = 0; const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => { d.accept(); });
  await p.setViewport({ width: 1500, height: 900 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  const used = () => ev(() => Object.values(S.spellSlots).reduce((n, q) => n + (q.used || 0), 0));
  const lastLog = () => ev(() => [...document.querySelectorAll('.log-entry')].slice(-1)[0].innerText);
  // a Fighter with no slots, a level 1 spell with the note (as features-ui.js writes it), one without
  await ev(() => {
    $('charName').value = 'Vex'; $('charClass').value = 'Fighter'; handleClassChange(); $('spellAbility').value = 'cha';
    for (let i = 1; i <= 9; i++) S.spellSlots[i] = { max: 0, used: 0 };
    S.spells.push({ id: 7001, name: 'Hellish Rebuke', slug: 'hellish-rebuke', level: '1', damage: '', notes: 'Fiendish Legacy (Infernal): always prepared; once per Long Rest without a slot' });
    S.spells.push({ id: 7002, name: 'False Life', slug: 'false-life', level: '1', damage: '', notes: 'Fiendish Legacy (Chthonic): always prepared; once per Long Rest without a slot' });
    S.spells.push({ id: 7003, name: 'Cure Wounds', slug: 'cure-wounds', level: '1', damage: '' });
    renderSpells();
  });
  ok(await ev(() => Spells.freeCast(S.spells.find(x => x.id === 7002)) && !Spells.freeCast(S.spells.find(x => x.id === 7003))), 'the note marks a free cast; a plain spell has none');
  ok(await ev(() => /free cast/.test($('spellList').innerText)), 'the Spells page shows the free cast');
  ok(await ev(() => castSpell(7002)) === true, 'no slots at all: the free cast still works');
  ok(/free: once per Long Rest, no slot/.test(await lastLog()), 'the log says it was free');
  ok(await ev(() => S.spells.find(x => x.id === 7002).freeUsed === true && !Spells.freeCast(S.spells.find(x => x.id === 7002))), 'the free use is spent');
  ok(await ev(() => castSpell(7002)) === false, 'second cast with no slots: refused');
  ok(await ev(() => castSpell(7003)) === false, 'a spell without the note still needs a slot');
  // with slots: the free cast first, then the slot
  await ev(() => { S.spellSlots[1] = { max: 2, used: 0 }; });
  ok(await ev(() => castSpell(7002)) === true && await used() === 1, 'free use gone: the next cast uses a slot');
  await ev(() => takeLongRest());
  ok(await ev(() => S.spellSlots[1].used === 0 && Spells.freeCast(S.spells.find(x => x.id === 7002))), 'a Long Rest gives the free cast back');
  ok(await ev(() => castSpell(7002)) === true && await used() === 0, 'after the rest: free first, no slot spent');
  ok(await ev(() => castSpell(7002, { slot: 1 })) === true && await used() === 1, 'a chosen slot uses the slot');
  // save and load: the spent free use is kept, and an old save without freeUsed has it ready
  await ev(() => { saveData(); }); await p.reload(); await settled(p);
  ok(await ev(() => S.spells.find(x => x.id === 7002).freeUsed === true && Spells.freeCast(S.spells.find(x => x.id === 7001))), 'reload: the spent use stays spent; the other spell is ready (old saves: the note is enough)');
  await ev(() => takeLongRest());
  // Magic Initiate: the feat card counts the use
  await ev(() => {
    S.trackers.push({ id: 7100, name: 'Feat: Magic Initiate (Cleric)', max: 1, used: 0, recharge: 'long' });
    S.spells.push({ id: 7004, name: 'Bless', slug: 'bless', level: '1', damage: '', notes: 'Magic Initiate (Cleric): once per Long Rest without a slot (Magic Initiate tracker)' });
  });
  ok(await ev(() => castSpell(7004)) === true && await used() === 0, 'Magic Initiate spell: cast free');
  ok(await ev(() => S.trackers.find(t => t.id === 7100).used === 1 && !S.spells.find(x => x.id === 7004).freeUsed), 'it spent the Magic Initiate card, not a second count');
  await ev(() => { if (S.concentration) Spells.endConcentration('test'); });
  ok(await ev(() => castSpell(7004)) === true && await used() === 1, 'card used: Bless takes a slot');
  await ev(() => { if (S.concentration) Spells.endConcentration('test'); takeLongRest(); });
  ok(await ev(() => S.trackers.find(t => t.id === 7100).used === 0 && Spells.freeCast(S.spells.find(x => x.id === 7004))), 'Long Rest: the card is back, so is the free cast');
  // Fey-Touched by hand: the 🆓 switch on the Spells page (no note needed); switched off, the spell is plain again
  ok(await ev(() => { toggleFreeSpell(7003); return Spells.freeCast(S.spells.find(x => x.id === 7003)); }), 'the 🆓 switch makes a hand-added spell a free cast');
  ok(await ev(() => castSpell(7003)) === true && await used() === 0 && /🆓 used/.test(await ev(() => $('spellList').innerText)), 'cast free; the Spells page says used');
  ok(await ev(() => { toggleFreeSpell(7003); const s = S.spells.find(x => x.id === 7003); return s.free === false && !Spells.isFree(s) && !s.freeUsed; }), 'switched off again');
  ok(await ev(() => { toggleFreeSpell(7001); return !Spells.isFree(S.spells.find(x => x.id === 7001)); }), 'the switch also turns off a spell the notes mark');
  await ev(() => { toggleFreeSpell(7001); });
  // in a fight
  await ev(() => { $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); });
  await ev(() => { startCombat(); clearTimeout(autoTimer); const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; announceTurn(); clearTimeout(autoTimer); showTab('play'); });
  await settled(p);
  await ev(() => { S.spellSlots[1].used = 0; });
  const tip = await ev(() => [...document.querySelectorAll('#battle .bt-act')].filter(e => /False Life/.test(e.innerText)).map(e => Battle.detailOf(e.dataset.uid)).join(' '));
  ok(/free cast/.test(tip), 'the action bar says False Life is a free cast: ' + tip.slice(0, 120));
  ok(await ev(() => castSpell(7002)) === true, 'free cast in a fight');
  ok(await ev(() => Battle.turn().action === true && !Battle.turn().slotSpell && S.spellSlots[1].used === 0), 'it spent the Action, no slot, and is not the turn\'s slot spell');
  await ev(() => { Battle.turn().action = false; });
  ok(await ev(() => castSpell(7003)) === true && await used() === 1, 'a slotted spell is still allowed after the free cast this turn');
  // Shield from Magic Initiate (Wizard), no slots left: the Reaction is still offered, free
  await ev(() => {
    S.spellSlots[1] = { max: 0, used: 0 }; S.fx = S.fx || {}; S.fx.spend = Object.assign(S.fx.spend || {}, { Shield: 'ask' }); Reactions.ask = () => true;
    S.trackers.push({ id: 7101, name: 'Feat: Magic Initiate (Wizard)', max: 1, used: 0, recharge: 'long' });
    S.spells.push({ id: 7005, name: 'Shield', slug: 'shield', level: '1', damage: '', prepared: true, notes: 'Magic Initiate (Wizard): once per Long Rest without a slot (Magic Initiate tracker)' });
    P.battleTurns = {}; Battle.turn();
  });
  const sh = await ev(() => { const r = Reactions.onHit({ foe: S.enemies[0], attack: { name: 'Scimitar' }, total: 15, ac: 14, roll: 12 }); return r && r.line; });
  ok(/Shield/.test(sh || '') && await ev(() => S.trackers.find(t => t.id === 7101).used === 1 && S.trackers.find(t => t.id === 7100).used === 0), 'Shield (Magic Initiate) cast as a Reaction with no slots: its Wizard card spent, the Cleric one kept');
  const hit = () => ev(() => { S.fx.reactionUsed = false; P.battleTurns = {}; Battle.turn(); const r = Reactions.onHit({ foe: S.enemies[0], attack: { name: 'Scimitar' }, total: 15, ac: 14, roll: 12 }); return r && r.line; });
  ok(!(await hit()), 'free use spent and no slots: Shield is not offered again');
  await ev(() => { S.spellSlots[1] = { max: 1, used: 0 }; });
  ok(/Shield/.test((await hit()) || '') && await ev(() => S.spellSlots[1].used === 1), 'with a slot: offered again, and the slot is spent');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
})();
