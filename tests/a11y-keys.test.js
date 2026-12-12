// Keyboard and screen reader basics: in a fight, Tab / Space / Enter on a control reached by keyboard act on that control
// (they don't cycle targets or end the turn), while with nothing focused Space still ends the turn and ] cycles targets
// (Tab always moves the focus, UI overhaul Phase 3, A11Y-02); the clickable dots and names (death saves, spell slots, trackers, skills) take Enter / Space; the pop-up is a
// dialog that takes the focus, keeps Tab inside and gives the focus back; letter / number fight keys and D wait while a
// button has keyboard focus, and a pop-up a promise waits on answers when Escape closes it.
// Run: node tests/a11y-keys.test.js <path to SoloPlay>
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] || path.join(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  const ev = (f, ...a) => p.evaluate(f, ...a);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' ? ': ' + JSON.stringify(x) : '')); if (!c) fails++; };
  const kbFocus = async sel => { await p.keyboard.press('Shift'); await ev(s => document.querySelector(s).focus(), sel); };   // focus as if reached by keyboard

  // ---------- a fight ----------
  await ev(() => { showTab('play'); $('newEnemyName').value = 'Goblin Warrior'; onEnemyNameInput(); $('newEnemyCount').value = 2; addEnemy();
    P.autoMonsters = false; startCombat(); clearTimeout(autoTimer);
    const i = S.combat.order.findIndex(o => o.id === P.activeId); if (i >= 0) S.combat.turn = i; Battle.render(); window.exportBackup = () => { window.__bk = (window.__bk || 0) + 1; }; });
  await settled(p);
  const turn = () => ev(() => S.combat.turn);
  let t0 = await turn();
  // (the header's Rest button: the backup button this used moved into the More menu, UI-01)
  await kbFocus('#restBtn'); await p.keyboard.press(' '); await settled(p);
  ok(await turn() === t0, 'Space on a keyboard-focused header button does not end the turn');
  ok(await ev(() => !$('restMenu').hidden), 'Space pressed that button instead (the Rest menu opened)', await ev(() => $('restBtn').getAttribute('aria-expanded')));
  await p.keyboard.press('Escape'); await settled(p);
  ok(await turn() === t0 && await ev(() => $('restMenu').hidden && document.activeElement.id === 'restBtn'), 'Escape closes the menu (not the turn) and the focus is back on Rest');
  await kbFocus('#restBtn'); await p.keyboard.press('Tab');
  const after = await ev(() => document.activeElement === document.body ? 'body' : document.activeElement.outerHTML.slice(0, 60));
  ok(after !== 'body' && !after.includes('restBtn'), 'Tab from a keyboard-focused button moves the focus on', after);
  // letter / number shortcuts wait too while a button has keyboard focus (B, ?, the hotbar number keys, D)
  const lettersState = () => ev(() => ({ focus: document.activeElement.id, help: !!Battle.help, armed: !!Battle.armed, dm: document.body.classList.contains('dm-open'), turn: S.combat.turn }));
  await kbFocus('#restBtn'); const ls0 = await lettersState();
  for (const k of ['b', '?', '1', '2', 'd']) await p.keyboard.press(k);
  await settled(p);
  ok(JSON.stringify(await lettersState()) === JSON.stringify(ls0), 'letter / number keys do nothing while a button has keyboard focus', await lettersState());
  await ev(() => { document.activeElement.blur(); });
  await p.keyboard.press('?'); ok(await ev(() => !!Battle.help), '? with nothing focused still shows the help');
  await p.keyboard.press('Escape'); await settled(p);
  await p.keyboard.press('b'); ok(await ev(() => !!document.activeElement.closest('#btBottom')), 'B with nothing focused still puts the focus on the action bar');
  await ev(() => { document.activeElement.blur(); Battle.armed = null; Battle.render(); });
  await p.keyboard.press('1'); await settled(p);
  ok(await ev(() => !!Battle.armed || $('modalOverlay').style.display === 'flex'), '1 with nothing focused still uses hotbar slot 1', await ev(() => [Battle.armed, $('modalTitle').textContent]));
  await ev(() => { Battle.armed = null; if ($('modalOverlay').style.display === 'flex') closeModal(); Battle.render(); document.activeElement.blur(); });
  await p.keyboard.press('d'); ok(await ev(() => document.body.classList.contains('dm-open')), 'D with nothing focused still opens the DM drawer');
  await p.keyboard.press('d'); await settled(p);
  // nothing focused: the shortcuts work as before
  await ev(() => { document.activeElement.blur(); }); const tg0 = await ev(() => S.targetId);
  await p.keyboard.press(']'); await settled(p);
  ok(await ev(() => S.targetId) !== tg0 && await ev(() => document.activeElement === document.body), '] with nothing focused cycles the target');
  await p.keyboard.press('Tab'); await settled(p);
  ok(await ev(() => document.activeElement !== document.body), 'Tab with nothing focused moves the focus (it no longer cycles targets)');
  await ev(() => { document.activeElement.blur(); });
  t0 = await turn(); await p.keyboard.press(' '); await settled(p);
  ok(await turn() !== t0, 'Space with nothing focused still ends the turn');
  // after a mouse click on a header button, Space still ends the turn (old habit kept)
  await ev(() => { const i = S.combat.order.findIndex(o => o.id === P.activeId); S.combat.turn = i; Battle.render(); });
  await p.click('#restBtn'); await settled(p); t0 = await turn();
  ok(await ev(() => !$('restMenu').hidden && document.activeElement.id === 'restBtn'), 'a click on Rest opens its menu and leaves the focus on the button');
  await p.keyboard.press(' '); await settled(p);
  ok(await turn() !== t0 && await ev(() => !$('restMenu').hidden), 'after a click, Space ends the turn and does not press the button again (nor a rest in its menu)');
  await ev(() => Shell.closeMenus());
  await ev(() => endCombat()); await settled(p);
  await new Promise(r => setTimeout(r, 600));   // a person's next key comes well after the click (keyboard focus counts from 0.5 s on)

  // ---------- clickable dots and names ----------
  await ev(() => { $('charHP').value = 0; $('charMaxHP').value = 10; renderDeathSaves(); });
  await kbFocus('#ds-s-1'); await p.keyboard.press('Enter');
  ok(await ev(() => S.deathSaves.successes === 2 && $('ds-s-1').getAttribute('aria-pressed') === 'true'), 'Enter marks a death save and its state is announced', await ev(() => S.deathSaves));
  await p.keyboard.press(' ');
  ok(await ev(() => S.deathSaves.successes === 1), 'Space toggles it back');
  await ev(() => { S.spellSlots[1].max = 3; S.spellSlots[1].used = 0; showTab('spells'); renderSpellSlots(); });
  const slot = '#spellSlotsContainer .track-bubble[role=button]';
  await kbFocus(slot); await p.keyboard.press('Enter');
  ok(await ev(() => S.spellSlots[1].used === 1), 'Enter uses a spell slot');
  ok(await ev(() => document.activeElement.matches('#spellSlotsContainer .track-bubble') && document.activeElement.getAttribute('aria-label') === 'Level 1 slot 1 of 3, used'), 'the focus stays on the redrawn slot', await ev(() => document.activeElement.outerHTML.slice(0, 120)));
  await ev(() => { showTab('character'); CharSheet.tab('sheet'); }); await settled(p);   // the skills are on the Sheet sub-tab
  await ev(() => { window.__q = 0; const o = window.quickRoll; window.quickRoll = (...a) => { window.__q++; return o(...a); }; renderSkills(); });
  await kbFocus('#skills .skill-name'); await p.keyboard.press('Enter');
  ok(await ev(() => window.__q) === 1, 'Enter on a skill name rolls it');
  ok(await ev(() => ['charRace', 'charClass', 'charAC', 'statStr', 'cur-gp', 'checkSelect'].every(id => $(id).getAttribute('aria-label') || ($(id).labels && $(id).labels.length))), 'the form fields that had no name have one');

  // ---------- the pop-up ----------
  await kbFocus('#restBtn');
  await ev(() => { window.__src = undefined; pickSource('frightened', [{ id: 1, name: 'Ogre' }]).then(v => { window.__src = v; }); });
  ok(await ev(() => $('modalBox').getAttribute('role') === 'dialog' && $('modalBox').getAttribute('aria-modal') === 'true' && $('modalContent').contains(document.activeElement)), 'the pop-up is a dialog and takes the focus');
  await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => window.__src) === 'manual', 'Escape answers a waiting pop-up (no hanging promise)', await ev(() => window.__src));
  ok(await ev(() => document.activeElement.id) === 'restBtn', 'the focus goes back to where it was');
  // Tab stays inside the open pop-up: it goes round its own buttons and never reaches the page behind
  await ev(() => { promptFeatureChoice({ name: 'X', level: 3, choices: [{ name: 'A', text: '' }, { name: 'B', text: '' }] }); });
  const inBox = () => ev(() => $('modalBox').contains(document.activeElement));
  let stayed = true; for (let i = 0; i < 8; i++) { await p.keyboard.press('Tab'); stayed = stayed && await inBox(); }
  ok(stayed, 'Tab never leaves the pop-up', await ev(() => document.activeElement.outerHTML.slice(0, 60)));
  const ctl = await ev(() => [...$('modalBox').querySelectorAll('button, input, select, textarea, [href], [tabindex]:not([tabindex="-1"])')].filter(n => n.getClientRects().length).length);
  await ev(() => [...$('modalBox').querySelectorAll('button')].filter(n => n.getClientRects().length).pop().focus());
  await p.keyboard.press('Tab'); const wrapF = await ev(() => document.activeElement === [...$('modalBox').querySelectorAll('button')].filter(n => n.getClientRects().length)[0]);
  await p.keyboard.down('Shift'); await p.keyboard.press('Tab'); await p.keyboard.up('Shift');
  const wrapB = await ev(() => { const b = [...$('modalBox').querySelectorAll('button')].filter(n => n.getClientRects().length); return document.activeElement === b[b.length - 1]; });
  ok(ctl > 1 && wrapF && wrapB, 'Tab from the last control goes to the first, Shift+Tab from the first goes to the last', { ctl, wrapF, wrapB });
  await ev(() => { $('restBtn').focus(); }); await p.keyboard.press('Tab');
  ok(await inBox(), 'a Tab pressed with the focus behind the pop-up comes back into it');
  await p.keyboard.press('d'); ok(await ev(() => !document.body.classList.contains('dm-open')), 'D does not open the DM drawer behind an open pop-up');
  await p.keyboard.press('Escape'); await settled(p);
  // opened by a mouse click: the focus goes back to the page as before (so the battle keys keep working the same)
  await p.click('#restBtn'); await ev(() => { Shell.closeMenus(); pickSource('frightened', [{ id: 1, name: 'Ogre' }]); });
  await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => document.activeElement === document.body), 'after a click-opened pop-up the focus is on the page, as before');
  await ev(() => { window.__fc = undefined; promptFeatureChoice({ name: 'X', level: 3, choices: [{ name: 'A', text: '' }] }).then(v => { window.__fc = v; }); });
  await p.click('#modalOverlay', { offset: { x: 5, y: 5 } }); await settled(p);
  ok(await ev(() => window.__fc) === -1, 'a click outside answers it as Skip');
  await ev(() => { window.__fc = undefined; promptFeatureChoice({ name: 'X', level: 3, choices: [{ name: 'A', text: '' }] }).then(v => { window.__fc = v; }); });
  await ev(() => document.querySelector('#modalContent button[data-index="0"]').click()); await settled(p);
  ok(await ev(() => window.__fc) === 0, 'its own buttons still answer as before');
  // Short Rest closed by Escape still ends (it was left half done, its waiters hanging)
  await ev(() => { $('charHP').value = 5; $('charMaxHP').value = 10; window.__rest = 0; takeShortRest().then(() => { window.__rest = 1; }); });
  await p.keyboard.press('Escape'); await settled(p);
  ok(await ev(() => window.__rest) === 1 && await ev(() => $('modalOverlay').style.display) === 'none', 'Escape on Short Rest finishes it');

  ok(!errs.length, 'no page errors', errs.slice(0, 5));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
})();
