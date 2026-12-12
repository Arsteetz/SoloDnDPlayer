// Adding an item logs a short line (the rules stay on its card), a card with many charges shows a number instead of dots
// that ran over its neighbours, and pack text is whole: no spell or item ends "More in the book.", headings and the
// book's "check"/"checks" are kept (2014-content generator: condense.py, spells.py, fix_text.py).
// Run: node tests/item-log-dots-text.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0; const ok = (c, m, x = '') => { console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  // 1. The log line is short and the whole text is on the Inventory card
  let r = await ev(async () => {
    const wait = ms => new Promise(r => setTimeout(r, ms));
    applyCharData({ version: 3, name: 'Bram', level: '17', appliedLevel: 17, className: 'Monk', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd8', autoHP: false,
      stats: { str: 10, dex: 16, con: 14, int: 16, wis: 14, cha: 10 }, saves: {}, weapons: [], trackers: [] });
    const from = $('log').children.length;
    $('newItemName').value = 'Blackstaff'; addItem(); $('newItemName').value = 'Potion of Healing'; addItem();
    const it = S.inventory.find(i => i.name === 'Blackstaff'); setItemAttuned(it.id, true);
    const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    renderInventory(); const row = [...document.querySelectorAll('.inv-row[data-card]')].find(x => /Blackstaff/.test(x.textContent)); row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true })); row.focus();   // the card is made on first hover or focus
    const lines = [...$('log').children].slice(from).map(x => x.textContent), card = row.querySelector('.inv-card');
    return { gift: lines.filter(l => /^🎁/.test(l)), longest: Math.max(...lines.map(l => l.length)), card: card ? card.textContent.length : 0, def: SRDEngine.ITEMS[it.itemId].text.length,
      cardStyle: card ? getComputedStyle(card).overflowY + ' ' + getComputedStyle(card).maxHeight : '' };
  });
  ok(r.gift.length === 2 && r.gift.every(l => l.length < 200) && /Blackstaff \(legendary\) added to the Inventory\. Needs Attunement/.test(r.gift[0]) && !/Needs Attunement/.test(r.gift[1]), 'adding an item logs one short line', r.gift);
  ok(r.def > 3000 && r.card > r.def && /auto 300px/.test(r.cardStyle), 'the whole rule text is on the item card, which scrolls', [r.def, r.card, r.cardStyle]);

  // 2. Many charges: a number on the play bar, nothing wider than its button; up to 7 stay dots
  r = await ev(() => {
    const btn = n => [...document.querySelectorAll('.bt-act')].find(x => x.querySelector('.a-name') && x.querySelector('.a-name').textContent === n);
    const see = n => { const x = btn(n); if (!x) return null; const q = x.querySelector('.pips'); return { text: q ? q.textContent : null, dots: q ? q.querySelectorAll('i').length : 0, spill: q ? Math.round(q.getBoundingClientRect().right - x.getBoundingClientRect().right) : 0 }; };
    const staff = S.trackers.find(t => t.name === 'Blackstaff'); staff.used = 6; const few = S.trackers.filter(t => t.max > 0 && t.max <= 7 && !t.pool)[0]; renderTrackers(); renderActions();
    const wide = [...document.querySelectorAll('.bt-act .pips')].filter(q => q.scrollWidth > q.closest('.bt-act').clientWidth).length;
    return { staff: see('Blackstaff'), few: few ? Object.assign(see(few.name) || {}, { max: few.max }) : null, wide, sheet: document.querySelectorAll('#resourceTrackers .track-bubble').length };
  });
  ok(r.staff && r.staff.text === '14/20' && r.staff.dots === 0 && r.staff.spill <= 0, 'Blackstaff (20 charges) shows 14/20 inside its button', r.staff);
  ok(r.few && r.few.dots === r.few.max && r.few.spill <= 0, 'a card with 7 uses or fewer keeps its dots', r.few);
  ok(r.wide === 0, 'no dots are wider than their button', r.wide);
  ok(r.sheet >= 20, 'the character sheet card keeps its 20 bubbles to click', r.sheet);

  // 3. Pack text is whole and worded as the book has it
  r = await ev(() => {
    const items = Object.values(SRDEngine.ITEMS), spells = Object.entries(SRDEngine.SPELLS || {}), f = n => items.find(i => i.name === n) || {}, sp = n => (spells.find(([k, s]) => (s.name || k) === n) || [0, {}])[1];
    const all = [...items.map(i => i.text || ''), ...spells.map(([, s]) => s.text || '')];
    return { n: [items.length, spells.length], cut: all.filter(t => /More in the book/.test(t)).length, bad: all.filter(t => /\ban? (DC \d+ )?[A-Z][a-z]+ checks\b/.test(t)).map(t => t.slice(0, 40)),
      staff: f('Blackstaff').text || '', adze: f('Adze of Annam').text || '', mask: f("Jester's Mask").text || '', blade: sp('Booming Blade').text || '', devil: sp('Dust Devil').text || '' };
  });
  ok(r.n[0] > 900 && r.n[1] > 400 && r.cut === 0, 'no item or spell text ends "More in the book."', [r.n, r.cut]);
  ok(!r.bad.length, 'no "a ... checks" wording in item and spell text', r.bad);
  ok(/Power Strike\. When you hit/.test(r.staff) && /Retributive Strike\. You can use an action/.test(r.staff) && /is a sentient staff of neutral alignment, with an Intelligence of 22/.test(r.staff), 'Blackstaff has its headings and its sentience line');
  ok(/^Random Properties\. /.test(r.adze) && /is a magic weapon that grants a \+3 bonus/.test(r.adze), 'Adze of Annam keeps its heading and its +3 sentence');
  ok(/^A spellcasting focus; \+3/.test(r.mask) && /The book's text: While wearing this mask.*Topsy-Turvy When you roll a 1 on a d20/.test(r.mask), "Jester's Mask keeps its summary and has the book's text");
  ok(/At 5th level, the melee attack deals an extra 1d8/.test(r.blade) && /\(p\. 106\)$/.test(r.blade), 'Booming Blade has its higher-level damage');
  ok(/cloud heavily obscures its area\. Upcast: damage \+1d8/.test(r.devil), 'Dust Devil has its whole text, then the upcast line');

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
  await b.close(); process.exit(fails ? 1 : 0);
})();
