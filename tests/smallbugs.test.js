// Small-bug fixes: whole-party import, Short Rest at full HP, the map's set-up boxes, and the Low
// issues of the Run 4 playtest for the sheet and Battle view (turn banner of a fallen foe, Stable
// heroes and death saves, damage labels by type, "[object Object]" spell damage, one Magic Initiate
// button, both surprise dice, fearless creatures, area-spell wording, species spells, map tokens).
// Run: node tests/smallbugs.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path'), fs = require('fs'), os = require('os');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  let accept = true; const dialogs = [];
  p.on('dialog', d => { dialogs.push(d.message()); return accept ? d.accept() : d.dismiss(); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload();
  await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + x : '')); if (!c) fails++; };
  const fresh = async () => { await ev(() => { saveBlocked = true; localStorage.clear(); }); await p.reload(); await settled(p); };
  const HERO = `(name, cls, extra) => Object.assign({ version: 3, name, level: '5', appliedLevel: 5, className: cls, race: 'Human', hp: '44', maxHp: '44', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 14, con: 14, int: 10, wis: 12, cha: 14 }, saves: { str: true, con: true },
      weapons: [{ id: 11, name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', isProf: true, range: 'melee' }] }, extra || {})`;
  const party2 = () => ev(new Function(`const hero = ${HERO};
    applyCharData(hero('Tara Vale', 'Fighter', { inventory: [{ id: 5, name: 'Rope', qty: 1 }] })); saveNow();
    addAlly(); applyCharData(hero('Mira Dusk', 'Cleric', { spellAbility: 'wis', spellSlots: { 1: { max: 4, used: 1 } }, spells: [{ id: 31, name: 'Sacred Flame', level: 'C', damage: '1d8 Radiant' }] }), { keepShared: true });
    saveNow(); switchMember('pc-1'); showTab('play');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy(); S.enemies[0].hp = 3; logMsg('A line in the log.'); setControl('pc-2', 'auto'); saveNow();`));

  // ---------- 1. Export Whole Party -> Import Whole Party ----------
  await party2();
  const file = await ev(() => JSON.stringify(partyWithLog()));
  const before = await ev(() => { saveNow(); return JSON.stringify({ members: P.members, enemies: S.enemies, active: P.activeId }); });
  const tmp = path.join(os.tmpdir(), `party-${Date.now()}.json`); fs.writeFileSync(tmp, file);
  const one = path.join(os.tmpdir(), `single-${Date.now()}.json`); fs.writeFileSync(one, await ev(() => JSON.stringify(gatherCharData())));
  ok(await ev(() => !!document.querySelector('#importPartyFile') && /Import Whole Party/.test(document.querySelector('#importPartyFile').closest('label').textContent)), 'the Character tab has an Import Whole Party button');
  await fresh();
  ok(await ev(() => P.members.length === 1 && !S.enemies.length), 'starting from an empty app');
  dialogs.length = 0;
  await (await p.$('#importPartyFile')).uploadFile(tmp); await settled(p);
  const after = await ev(() => { saveNow(); return JSON.stringify({ members: P.members, enemies: S.enemies, active: P.activeId }); });
  ok(dialogs.some(d => /Tara Vale, Mira Dusk/.test(d)), 'the import asks first and names the characters', dialogs[0] || 'no dialog');
  const diff = (a, b, at, acc) => { if (JSON.stringify(a) === JSON.stringify(b)) return acc; if (a && b && typeof a === 'object' && typeof b === 'object') new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => diff(a[k], b[k], `${at}.${k}`, acc)); else acc.push(`${at}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`); return acc; };
  const lost = diff(JSON.parse(before), JSON.parse(after), '', []);
  ok(!lost.length, 'the imported party is the exported one (both characters, their sheets, the enemies)', lost.slice(0, 8).join('; '));
  ok(await ev(() => /A line in the log\./.test($('log').textContent) && /Loaded party/.test($('log').textContent)), 'the log came back, with a "Loaded party" line');
  ok(await ev(() => memberById('pc-2').control === 'auto' && $('charName').value === 'Tara Vale'), 'control modes and the active character are kept');
  await p.reload(); await settled(p);
  ok(await ev(() => P.members.length === 2 && memberName(memberById('pc-2')) === 'Mira Dusk' && S.enemies.length === 2 && S.enemies[0].hp === 3 && /A line in the log\./.test($('log').textContent)), 'the imported party is still there after a reload');
  // cancel keeps what is on screen
  await ev(() => { $('charName').value = 'Changed Name'; saveNow(); }); accept = false;
  await (await p.$('#importPartyFile')).uploadFile(tmp); await settled(p); accept = true;
  ok(await ev(() => $('charName').value === 'Changed Name'), 'answering Cancel leaves the party alone');
  // wrong kind of file in each box
  dialogs.length = 0; await (await p.$('#importPartyFile')).uploadFile(one); await settled(p);
  ok(dialogs.some(d => /Import failed/.test(d) && /single character/.test(d)) && await ev(() => P.members.length === 2), 'a single-character file in Import Whole Party is refused with a reason', dialogs.join(' | '));
  dialogs.length = 0; await (await p.$('label.btn-import input[onchange="importAsAlly(event)"]')).uploadFile(tmp); await settled(p);
  ok(dialogs.some(d => /whole party/.test(d)) && await ev(() => P.members.length === 2), 'a party file in "Import a Save as New Ally" is refused with a reason', dialogs.join(' | '));
  dialogs.length = 0; await (await p.$('#importFile')).uploadFile(tmp); await settled(p);
  ok(dialogs.some(d => /Load the party/.test(d)) && await ev(() => P.members.length === 2 && $('charName').value === 'Tara Vale' && $('charClass').value === 'Fighter'), 'a party file in Import Save loads the party (it used to blank the sheet)', dialogs.join(' | '));
  await (await p.$('#importFile')).uploadFile(one); await settled(p);
  ok(await ev(() => $('charName').value === 'Tara Vale' && P.members.length === 2 && /Loaded save/.test($('log').lastElementChild.textContent)), 'Import Save still loads a single character');
  // a file with a fight in progress, and odd member ids
  const fightFile = await ev(() => { startCombat(); clearTimeout(autoTimer); saveNow(); const f = JSON.parse(JSON.stringify(partyWithLog())); endCombat(); return JSON.stringify(f); });
  fs.writeFileSync(tmp, fightFile); await fresh();
  await (await p.$('#importPartyFile')).uploadFile(tmp); await settled(p);
  ok(await ev(() => S.combat.active && S.combat.order.length === 4 && Battle.on), 'a party exported in the middle of a fight comes back in that fight');
  await ev(() => { clearTimeout(autoTimer); endCombat(); });
  const odd = JSON.parse(file); odd.members[0].id = 'hero'; odd.members[1].id = 'pc-1'; odd.members.push({ id: 'pc-1', data: { name: 'Twin' } }, null, { id: 'pc-9' });
  fs.writeFileSync(tmp, JSON.stringify(odd)); await fresh();
  await (await p.$('#importPartyFile')).uploadFile(tmp); await settled(p);
  ok(await ev(() => P.members.length === 3 && new Set(P.members.map(m => m.id)).size === 3 && P.members.every(m => /^pc-\d+$/.test(m.id)) && !!activeMember()), 'broken or repeated member ids are repaired and empty entries dropped', await ev(() => P.members.map(m => m.id + ':' + memberName(m)).join(', ')));
  fs.unlinkSync(tmp); fs.unlinkSync(one);

  // ---------- 2. Short Rest at full HP ----------
  await fresh(); await party2();
  await ev(() => { removeMember('pc-2'); });
  let rest = ev(() => takeShortRest()); await settled(p);
  ok(await ev(() => $('srSpend').disabled && /HP is full/.test($('srWhy').textContent)), 'at full HP the Spend 1 Hit Die button is off and says why', await ev(() => $('srWhy').textContent));
  await ev(() => $('srSpend').click());
  ok(await ev(() => S.hitDiceUsed === 0), 'no Hit Die is spent at full HP');
  await ev(() => $('srDone').click()); await rest;
  await ev(() => { $('charHP').value = 40; hpChanged(true); });
  rest = ev(() => takeShortRest()); await settled(p);
  ok(await ev(() => !$('srSpend').disabled && !$('srWhy').textContent), 'when hurt the button works');
  const spent = await ev(() => { let n = 0; while (!$('srSpend').disabled && n < 9) { $('srSpend').click(); n++; } return { n, used: S.hitDiceUsed, hp: $('charHP').value, why: $('srWhy').textContent }; });
  ok(spent.n >= 1 && spent.used === spent.n && spent.hp === '44' && /HP is full/.test(spent.why), 'spending stops by itself once HP is full', JSON.stringify(spent));
  await ev(() => $('srDone').click()); await rest;
  ok(await ev(() => new RegExp(`Spent ${S.hitDiceUsed} Hit Di`).test($('log').lastElementChild.textContent)), 'the rest line counts the dice spent', await ev(() => $('log').lastElementChild.textContent));
  await ev(() => { S.hitDiceUsed = 5; $('charHP').value = 10; hpChanged(true); });
  rest = ev(() => takeShortRest()); await settled(p);
  ok(await ev(() => $('srSpend').disabled && /No Hit Dice left/.test($('srWhy').textContent)), 'with no Hit Dice left the button says so');
  await ev(() => $('srDone').click()); await rest;

  // ---------- 3. map set-up boxes ----------
  await fresh(); await party2();
  const zoomSel = '.bm-settings input[onchange*="zoom"]';
  const typeIn = async (sel, v) => { await p.click(sel); await p.keyboard.down('Control'); await p.keyboard.press('a'); await p.keyboard.up('Control'); await p.keyboard.type(v); };
  await ev(() => { if (!BattleMap.on()) BattleMap.toggle(); BattleMap.toggleSettings(); }); await settled(p);
  const e0 = errs.length;
  await typeIn(zoomSel, '1.5');
  let threw = await ev(() => { try { BattleMap.toggleSettings(); return ''; } catch (e) { return e.message; } }); await settled(p);
  ok(!threw && errs.length === e0 && await ev(() => BattleMap.state().zoom === 1.5), 'a typed Zoom that was not confirmed yet is taken when the map redraws, with no error', threw || errs.slice(e0).join(' | '));
  await ev(() => BattleMap.toggleSettings()); await settled(p);
  await typeIn(zoomSel, '2');
  threw = await ev(() => { try { BattleMap.toggle(); BattleMap.toggle(); return ''; } catch (e) { return e.message; } }); await settled(p);
  ok(!threw && errs.length === e0 && await ev(() => BattleMap.state().zoom === 2), 'the same when the map is hidden and shown', threw || errs.slice(e0).join(' | '));
  await typeIn(zoomSel, '1'); await p.keyboard.press('Enter'); await settled(p);
  for (let i = 0; i < 3; i++) { await p.keyboard.press('ArrowUp'); await settled(p); }
  ok(await ev(() => Math.abs(BattleMap.state().zoom - 1.3) < 1e-9), 'the Zoom box keeps the keyboard after a change (three arrow presses are three steps)', String(await ev(() => BattleMap.state().zoom)));
  await typeIn(zoomSel, '1.2');
  const done = await ev(() => { const x = [...document.querySelectorAll('.bm-head button')].find(q => /Done/.test(q.textContent)).getBoundingClientRect(); return [x.x + 5, x.y + 5]; });
  await p.mouse.click(done[0], done[1]); await settled(p);
  ok(await ev(() => BattleMap.state().zoom === 1.2 && !BattleMap.all().open), 'typing a value and clicking Done takes the value and closes set-up in one click');
  ok(errs.length === e0, 'no console errors from the map set-up', errs.slice(e0).join(' | '));
  await ev(() => BattleMap.set('zoom', 1));

  // ---------- 4. Battle view: a fallen foe has no turn banner ----------
  await ev(() => { if (BattleMap.on()) BattleMap.toggle(); P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); }); await settled(p);
  const banner = () => ev(() => { const x = document.querySelector('#btStageBody .bt-banner'); return x ? x.textContent : ''; });
  await ev(() => { const i = S.combat.order.findIndex(o => !isMemberId(o.id)); S.combat.turn = i; Battle.render(); }); await settled(p);
  const foeName = await ev(() => S.enemies.find(e => e.id === S.combat.order[S.combat.turn].id).name);
  ok(new RegExp(`${foeName}'s turn`).test(await banner()), 'a living foe gets its turn banner', await banner());
  await ev(() => { const e = S.enemies.find(x => x.id === S.combat.order[S.combat.turn].id); e.hp = 0; Battle.render(); }); await settled(p);
  ok(!/'s turn/.test(await banner()) && /out of the fight: press Next/.test(await banner()), 'once it is down the banner says so, not "its turn"', await banner());
  await ev(() => { P.autoMonsters = true; Battle.render(); }); await settled(p);
  ok(!/'s turn/.test(await banner()) && /next turn/.test(await banner()), 'with computer-run monsters it just moves on', await banner());
  await ev(() => { P.autoMonsters = false; clearTimeout(autoTimer); nextTurn(); clearTimeout(autoTimer); }); await settled(p);
  ok(await ev(() => { const o = S.combat.order[S.combat.turn]; const e = S.enemies.find(x => x.id === o.id); return isMemberId(o.id) || e.hp > 0; }), 'Next goes to someone who is still up');

  // ---------- 5. Stable at 0 HP ----------
  await ev(() => { switchMember('pc-1'); $('charHP').value = 0; hpChanged(true); S.deathSaves = { successes: 2, failures: 2 }; Math.random0 = Math.random; Math.random = () => 0.6; rollDeathSave(); Math.random = Math.random0; Battle.render(); }); await settled(p);
  ok(await ev(() => S.deathSaves.successes === 3 && S.deathSaves.failures === 0 && /Stable/.test($('log').lastElementChild.textContent)), 'the third success makes the hero Stable (earlier failures are wiped, as the rules say)');
  ok(await ev(() => { const x = document.querySelector('#btParty .bt-ds'); return x && /Stable at 0 HP/.test(x.textContent) && !x.querySelector('button'); }), 'the Battle view shows "Stable" and no Roll button');
  const ds = await ev(() => { const b4 = JSON.stringify(S.deathSaves); for (let i = 0; i < 5; i++) rollDeathSave(); return [b4, JSON.stringify(S.deathSaves), $('log').lastElementChild.textContent]; });
  ok(ds[0] === ds[1] && /no death save to roll/.test(ds[2]), 'rolling again changes nothing and says why', ds[2]);
  ok(await ev(() => { const m = activeMember(); m.control = 'auto'; const n = document.querySelectorAll('.log-entry').length; const i = S.combat.order.findIndex(o => o.id === 'pc-1'); S.combat.turn = i; autoPCTurn(); clearTimeout(autoTimer); m.control = 'player'; return document.querySelectorAll('.log-entry').length === n && S.deathSaves.successes === 3; }), 'a computer-run Stable hero rolls no death save on its turn');
  ok(await ev(() => { const i = S.combat.order.findIndex(o => o.id === 'pc-1'); S.combat.turn = i; announceTurn(); clearTimeout(autoTimer); const t = [...document.querySelectorAll('.log-entry')].slice(-3).map(x => x.textContent).join('\n'); return /Stable at 0 HP: no death save/.test(t) && !/roll a death save/.test(t); }), 'the turn line says Stable instead of asking for a death save');
  ok(await ev(() => { damagePlayer(3, 'a test'); return S.deathSaves.successes === 0 && S.deathSaves.failures === 1 && /No longer Stable/.test([...document.querySelectorAll('.log-entry')].slice(-3).map(x => x.textContent).join('\n')); }), 'damage ends Stable: death saves start again', await ev(() => JSON.stringify(S.deathSaves)));
  await ev(() => Battle.render()); await settled(p);
  ok(await ev(() => { const x = document.querySelector('#btParty .bt-ds'); return !!(x && x.querySelector('button')); }), 'and the Roll button is back');
  ok(await ev(() => { S.deathSaves = { successes: 0, failures: 3 }; const n = JSON.stringify(S.deathSaves); rollDeathSave(); return JSON.stringify(S.deathSaves) === n && /is dead/.test($('log').lastElementChild.textContent); }), 'a dead hero rolls no death save either');
  await ev(() => { S.deathSaves = { successes: 0, failures: 0 }; $('charHP').value = 44; hpChanged(true); clearTimeout(autoTimer); endCombat(); });

  // ---------- 6. surprise shows both dice ----------
  await ev(() => { S.enemies.forEach(e => { e.hp = e.maxHp; }); startCombat({ surprise: 'foes' }); clearTimeout(autoTimer); });
  const init = await ev(() => [...document.querySelectorAll('.log-entry')].map(x => x.innerText).reverse().find(t => /Combat starts/.test(t)));
  ok((init.match(/Goblin Warrior \d: d20\[\d+,\d+\] dis/g) || []).length === 2, 'surprised foes show both Initiative dice', init.replace(/\n/g, ' / '));
  ok(await ev(() => { const m = /Goblin Warrior 1: d20\[(\d+),(\d+)\] dis ([+-]\d+) = (\d+)/.exec([...document.querySelectorAll('.log-entry')].map(x => x.innerText).reverse().find(t => /Combat starts/.test(t))); return m && Math.min(+m[1], +m[2]) + parseInt(m[3]) === +m[4]; }), 'and the lower die is the one used');
  await ev(() => { clearTimeout(autoTimer); endCombat(); startCombat(); clearTimeout(autoTimer); });
  ok(/Goblin Warrior 1: d20\(\d+\) /.test(await ev(() => [...document.querySelectorAll('.log-entry')].map(x => x.innerText).reverse().find(t => /Combat starts/.test(t)))), 'without surprise it is one die, as before');
  await ev(() => { clearTimeout(autoTimer); endCombat(); });

  // ---------- 7. Smite damage is labelled by type ----------
  await fresh();
  await ev(new Function(`const hero = ${HERO};
    applyCharData(hero('Aldric', 'Paladin', { spellAbility: 'cha', spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 2, used: 0 } } })); saveNow(); showTab('play');
    $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); $('newEnemyCount').value = 1; addEnemy(); S.enemies[0].hp = S.enemies[0].maxHp = 500; S.enemies[0].ac = 5; S.targetId = S.enemies[0].id;`));
  // an attack on a living foe outside a fight is a surprise strike that starts one (js/initiative.js): make both attacks inside a fight, on Aldric's turn
  await ev(() => { P.autoMonsters = false; startCombat(); clearTimeout(autoTimer); for (let k = 0; k < 12 && !Battle.myTurn(); k++) { nextTurn(); clearTimeout(autoTimer); } S.enemies[0].dist = 5; S.targetId = S.enemies[0].id; });
  const smite = await ev(() => { const r = Math.random; Math.random = () => 0.55; const hit = n0 => [...$('log').children].slice(n0).map(x => x.innerText).find(t => /Damage:/.test(t)) || ''; try { let n0 = $('log').children.length; rollAttack(11); const plain = hit(n0); const t = Battle.turn(); t.action = false; t.attacks = 0; t.bonus = false; FX.use('Divine Smite'); n0 = $('log').children.length; rollAttack(11); const sm = hit(n0); return { plain, sm }; } finally { Math.random = r; clearTimeout(autoTimer); } });
  ok(/= \d+ Slashing/.test(smite.plain), 'a plain sword hit still reads "N Slashing"', (smite.plain.match(/Damage:.*/) || [''])[0]);
  const sl = (smite.sm.match(/Damage:.*/) || [''])[0];
  ok(/radiant \(Divine Smite/i.test(sl) && /= \d+ \(\d+ Slashing \+ \d+ Radiant\)/.test(sl), 'a Smite hit gives the total, then Slashing and Radiant apart', sl);
  ok((() => { const m = /= (\d+) \((\d+) Slashing \+ (\d+) Radiant\)/.exec(sl); return m && +m[1] === +m[2] + +m[3]; })(), 'and the parts add up to the total');

  // ---------- 8. spell damage text, one Magic Initiate button, area spells ----------
  await fresh();
  await ev(new Function(`const hero = ${HERO};
    applyCharData(hero('Seliria', 'Wizard', { race: 'Elf', bg: 'Sage', spellAbility: 'int', stats: { str: 8, dex: 14, con: 14, int: 18, wis: 12, cha: 10 }, spellSlots: { 1: { max: 4, used: 0 }, 2: { max: 3, used: 0 }, 3: { max: 2, used: 0 } },
      choices: { 'Elven Lineage': 'High Elf', 'Magic Initiate: Magic Initiate (Wizard)': { list: 'Wizard', cantrips: ['Light', 'Shocking Grasp'], spell: 'Burning Hands' } },
      trackers: [{ id: 41, name: 'Feat: Magic Initiate (Wizard)', max: 1, used: 0, recharge: 'long', desc: 'Two cantrips and a level 1 spell.' }],
      spells: [{ id: 51, name: 'Shocking Grasp', level: '0', damage: [{ dice: '1d8', type: 'Lightning' }], notes: 'Magic Initiate (Wizard)' }, { id: 52, name: 'Burning Hands', level: '1', damage: [{ dice: '3d6', type: 'Fire' }], notes: 'Magic Initiate (Wizard)' },
        { id: 53, name: 'Sleep', slug: 'sleep', level: '1', damage: '' }, { id: 54, name: 'Fire Bolt', slug: 'fire-bolt', level: 'C', damage: '1d10 Fire' }, { id: 55, name: 'Detect Magic', slug: 'detect-magic', level: '1', damage: '', src: 'class' }] })); saveNow(); showTab('play');
    $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 3; addEnemy(); startCombat(); clearTimeout(autoTimer);
    S.combat.turn = S.combat.order.findIndex(o => o.id === 'pc-1'); announceTurn(); clearTimeout(autoTimer);`)); await settled(p);
  ok(await ev(() => S.spells.find(s => s.name === 'Shocking Grasp').damage === '1d8 Lightning' && S.spells.find(s => s.name === 'Burning Hands').damage === '3d6 Fire' && S.spells.find(s => s.name === 'Fire Bolt').damage === '1d10 Fire'), 'spell damage saved as a list is read back as text', await ev(() => JSON.stringify(S.spells.map(s => s.damage))));
  const hot = await ev(() => [...document.querySelectorAll('#btBottom .bt-act')].map(x => x.querySelector('.a-name').textContent + '|' + ((x.querySelector('.a-sub') || {}).textContent || '')));
  ok(!hot.some(h => /\[object/.test(h)) && hot.includes('Shocking Grasp|Cantrip · 2d8 Lightning'), 'the hotbar shows "Cantrip · 2d8 Lightning" (scaled at level 5), not "[object"', hot.filter(h => /Shocking|Burning/.test(h)).join(', '));
  ok(hot.filter(h => /Magic Initiate/.test(h)).length === 1, 'Magic Initiate has one hotbar button', hot.filter(h => /Magic Initiate/.test(h)).join(', '));
  await ev(() => Battle.castUI(53)); await settled(p);
  ok(!/99/.test(await banner()) && /pick the enemies in its area/.test(await banner()), 'Sleep asks for "the enemies in its area", not "up to 99"', await banner());
  await ev(() => { Battle.pick(S.enemies[0].id); Battle.pick(S.enemies[1].id); }); await settled(p);
  ok(/Cast \(2\)/.test(await banner()), 'its Cast button counts the picks', await banner());
  await ev(() => { Battle.disarm(); clearTimeout(autoTimer); endCombat(); });

  // ---------- 9. species spells ----------
  const answer = async () => { for (let i = 0; i < 30; i++) { await settled(p); if (!await ev(() => $('modalOverlay').style.display === 'flex')) continue;
    await ev(() => { const skip = document.querySelector('#modalContent .modal-skip'); if (skip) { skip.click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const any = [...document.querySelectorAll('#modalContent button')].pop(); if (any) any.click(); }); } };
  let s = ev(() => syncFeatures().then(() => 'done')); await answer(); await s;
  ok(await ev(() => ['Prestidigitation', 'Misty Step'].every(n => S.spells.some(x => x.name === n)) && S.spells.filter(x => x.name === 'Detect Magic').length === 1), 'a level 5 High Elf gets Prestidigitation and Misty Step (Detect Magic was there already, once)', await ev(() => S.spells.map(x => `${x.name}(${x.level})`).join(', ')));
  ok(await ev(() => { const a = S.spells.find(x => x.name === 'Prestidigitation'), m = S.spells.find(x => x.name === 'Misty Step'); return a.level === 'C' && m.level === '2' && /Elven Lineage \(High Elf\)/.test(m.notes) && m.src === 'feat'; }), 'with the right levels and a note saying where they come from');
  s = ev(() => syncFeatures().then(() => S.spells.length)); await answer(); const n1 = await s; s = ev(() => syncFeatures().then(() => S.spells.length)); await answer();
  ok(n1 === await s, 'syncing again adds nothing twice');
  await ev(() => { if ($('modalOverlay').style.display === 'flex') closeModal(); });

  // ---------- 10. fearless creatures never roll a flee ----------
  const fear = await ev(() => {
    if (!window.SoloDM || !SoloDM.solo) return null;
    const solo = SoloDM.solo;
    const run = fearless => { const c = { id: 'tst-' + Math.random(), name: 'Worg', hp: 5, maxHp: 26, type: 'monstrosity', abilities: { wis: 1 } }; const m = solo.intention(c, { log: false }); m.tag = 'flee'; m.boss = false;   // "Panics and flees" in the first round
      const j0 = solo.state.journal.length;
      const plan = solo.monsterTurn(c, { hp: 5, maxHp: 26, attacks: [{ name: 'Bite', avg: 7 }], targets: [{ id: 'pc-1', name: 'Hero', hp: 10, maxHp: 10 }], fearless });
      return { plan, lines: solo.state.journal.slice(j0).map(x => x.title).join(' | '), fled: !!m.fled }; };
    const a = run(false), b = run(true);
    return { a: [a.plan.action, a.lines, a.fled], b: [b.plan.action, b.plan.text, b.lines, b.fled] };
  });
  if (fear) {
    ok(fear.a[0] === 'flee' && /flees!/.test(fear.a[1]), 'a creature that panics flees', JSON.stringify(fear.a));
    ok(fear.b[0] === 'attack' && !/flees/.test(fear.b[2]) && !fear.b[3] && /fearless, fights on/.test(fear.b[1]), 'a fearless one attacks, and no "flees!" line is written first', JSON.stringify(fear.b));
  } else console.log('SKIP fearless (DM Mode not loaded)');

  // ---------- 11. map tokens between fights ----------
  await fresh(); await party2();
  await ev(() => { if (!BattleMap.on()) BattleMap.toggle(); startCombat(); clearTimeout(autoTimer); }); await settled(p);
  const start = await ev(() => JSON.stringify([BattleMap.state().tokens['pc-1'], BattleMap.state().tokens['pc-2']]));
  await ev(() => { BattleMap.moveTo('pc-1', 27, 3); clearTimeout(autoTimer); endCombat(); }); await settled(p);
  ok(await ev(() => BattleMap.state().stale === true && BattleMap.state().tokens['pc-1'].x === 27), 'after a fight the tokens stay where they are (and are marked as leftovers)');
  await ev(() => { S.enemies = []; $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy(); }); await settled(p);
  ok(await ev(() => { const st = BattleMap.state(); return S.enemies.every(e => { const t = st.tokens['e:' + e.id]; return t && t.x < 27 && t.x >= 0; }); }), 'new foes are placed on the side of the party that has room, at their distance', await ev(() => JSON.stringify(S.enemies.map(e => BattleMap.state().tokens['e:' + e.id]))));
  ok(await ev(() => BattleMap.regroup() === true) && await ev(() => JSON.stringify([BattleMap.state().tokens['pc-1'], BattleMap.state().tokens['pc-2']])) === start, 'a campaign fight loaded on a plain grid puts the party back at its starting places');
  ok(await ev(() => /back at its starting places/.test($('log').lastElementChild.textContent) && !BattleMap.state().stale), 'and says so in the log');
  await ev(() => { startCombat(); clearTimeout(autoTimer); endCombat(); BattleMap.drop('pc-2', 10, 10); }); await settled(p);
  ok(await ev(() => BattleMap.regroup() === false && BattleMap.state().tokens['pc-2'].x === 10), 'tokens you placed yourself after the fight are kept');
  await ev(() => { startCombat(); clearTimeout(autoTimer); endCombat(); BattleMap.paint(1, 1, 'dim'); });
  ok(await ev(() => BattleMap.regroup() === false), 'a map with painted squares (a real place) is left alone');

  ok(errs.length === 0, 'no page or console errors', errs.join(' | '));
  console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
