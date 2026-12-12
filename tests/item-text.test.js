// Magic item text restored in full (it used to be cut at 520 characters) and the charges of the items whose rules were past
// the cut (2014-content generator: item_text.py, item_charges.py). Run: node tests/item-text.test.js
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
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = extra => Object.assign({ version: 3, name: 'Bram', level: '9', appliedLevel: 9, className: 'Wizard', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd6', autoHP: false,
      stats: { str: 10, dex: 12, con: 14, int: 16, wis: 10, cha: 10 }, saves: {}, spellAbility: 'int', weapons: [], trackers: [] }, extra);
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    TT.sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    TT.reset = async extra => { if (S.combat.active) endCombat(); S.enemies = []; applyCharData(TT.hero(extra)); await TT.sync(); };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.give = (name, att, qty) => { $('newItemName').value = name; $('newItemQty').value = String(qty || 1); addItem(); const it = S.inventory.find(i => i.name === name); if (att && it) setItemAttuned(it.id, true); return it; };
    TT.foe = hp => { $('newEnemyName').value = 'Ogre'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.dist = 20; return e; };
    TT.pick = i => new Promise(r => { const t = setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const bs = [...document.querySelectorAll('#modalContent .modal-choice-btn')]; if (!bs.length) return; clearInterval(t); const txt = bs.map(x => x.textContent); bs[i].click(); r(txt); }, 5); });
    TT.card = name => S.trackers.find(x => x.name === name);
    TT.left = name => { const t = TT.card(name); return t ? t.max - t.used : null; };
    TT.has = name => S.inventory.some(i => i.name === name);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    await TT.reset();
  });

  // 1. No magic item's text is cut short any more, and the rules that were past the cut are there
  let r = await ev(() => { const all = Object.values(SRDEngine.ITEMS), f = n => all.find(i => i.name === n) || {};
    return { n: all.length, cut: all.filter(i => /\(More in the book\.\)/.test(i.text || '')).map(i => i.name), staff: f('Blackstaff').text || '', ring: f('Ring of Winter').text || '', orb: f('Devastation Orb of Earth').text || '', air: f('Devastation Orb of Air').text || '' }; });
  ok(r.n > 900 && !r.cut.length, 'no item text ends in "(More in the book.)"', r.cut);
  ok(/20 charges/.test(r.staff) && /Wall of Force \(5 charges\)/.test(r.staff) && /applied automatically\.\) \(p\. 190\)$/.test(r.staff), 'Blackstaff has its charge rules and keeps its closing notes', r.staff.slice(-80));
  ok(/12 charges/.test(r.ring) && /Wall of Ice \(2 charges\)/.test(r.ring), 'Ring of Winter has its charge rules');
  ok(/Earthquake/.test(r.orb) && !/Earthquake/.test(r.air) && r.air.length > 600, 'each Devastation Orb has its own ending', r.air.slice(-120));

  // 2. Blackstaff: a spell from the staff spends its charges, at the stated level, with no spell slot
  r = await ev(async () => {
    TT.give('Blackstaff', true); TT.give('Ring of Winter', true); TT.give('Hazirawn', true); await TT.sync();
    const c = n => { const t = TT.card(n); return t && { max: t.max, regain: t.regain, recharge: t.recharge }; };
    const foe = TT.foe(), slots = JSON.stringify(S.spellSlots), m = TT.mark(), pk = TT.pick(2);
    FX.use('Blackstaff'); const picks = await pk; await wait(1200);
    return { staff: c('Blackstaff'), ring: c('Ring of Winter'), sword: c('Hazirawn'), picks, log: TT.log(m), left: TT.left('Blackstaff'), slotsSame: slots === JSON.stringify(S.spellSlots), hp: foe.hp };
  });
  ok(r.staff && r.staff.max === 20 && r.staff.regain === '2d8+4' && r.ring && r.ring.max === 12 && r.sword && r.sword.regain === '1d4', 'cards: Blackstaff 20 (2d8+4), Ring of Winter 12, Hazirawn regains 1d4', [r.staff, r.ring, r.sword]);
  ok(r.picks.length === 13 && /Fireball/.test(r.picks[2]), 'Blackstaff offers its 13 uses', r.picks);
  ok(/Fireball \(from the Blackstaff, level 5\)/.test(r.log) && /10d6/.test(r.log) && r.left === 15 && r.slotsSame && r.hp < 200, 'Fireball at level 5 for 5 charges, no spell slot', { left: r.left, log: r.log.slice(0, 160) });

  // 3. Ring of Winter casts at its own DC 17
  r = await ev(async () => {
    if (S.combat.active) endCombat(); S.enemies = []; TT.foe(); const m = TT.mark(), pk = TT.pick(2);
    FX.use('Ring of Winter'); const picks = await pk; await wait(1200); if (S.combat.active) endCombat();
    return { picks, log: TT.log(m), left: TT.left('Ring of Winter') };
  });
  ok(/Cone of Cold/.test(r.picks[2]) && /DC 17/.test(r.log) && r.left === 10, 'Cone of Cold from the ring: DC 17, 2 charges', { left: r.left, log: r.log.slice(0, 160) });

  ok(!errs.length, 'no page errors', errs.join(' | '));
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
