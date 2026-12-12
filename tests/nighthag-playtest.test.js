// Fixes from the Night Hag playtest (December 2026): Bastion window (title, orders before level 9, enlarge costs, turn 0,
// Give up link), a stalking monster that is hit or engaged fights, Magic Missile's compact log, "You switch",
// and starting gold for a character made at level 5+. Run: node tests/nighthag-playtest.test.js [app folder]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox'], headless: 'new' });
  const p = await settled.page(b); const errs = [];
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); });
  p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 });
  await p.goto(`file://${ROOT}/index.html`); await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (!c && x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = async (f, ...a) => { try { return await p.evaluate(f, ...a); } catch (e) { return { threw: String(e.message).split('\n')[0] }; } };

  await ev(async () => {
    window.TT = {}; const wait = ms => new Promise(r => setTimeout(r, ms));
    const hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; if ($('asiOk')) { $('asiOk').click(); return; } const c = document.querySelector('.modal-choice-btn'); if (c) { c.click(); return; } const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const t = TT.answer(); applyCharData(hero("Bram O'Hare", 'Fighter', 8)); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); saveNow();
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
  });

  // ---------- Bastion window ----------
  let r = await ev(() => {
    $('charLevelNum').value = '8'; S.fx = S.fx || {}; delete S.fx.bastion; $('cur-gp').value = 10;
    Bastion.found(null, ['Courtyard', 'Storage'], ['workshop', 'library']); Bastion.open();
    const out = { title: $('modalTitle').textContent, html: $('modalContent').innerHTML, text: $('modalContent').textContent,
      magicOrder: !!document.querySelector('#modalContent option[value="magic"]'), magicPick: !!document.querySelector('#modalContent [data-o="itemId"]'),
      gearPick: !!document.querySelector('#modalContent [data-o="item"]'), divestInP: !!document.querySelector('#modalContent p [data-bs="divest"]'), divest: !!document.querySelector('#modalContent [data-bs="divest"]') };
    closeModal(); $('charLevelNum').value = '9'; Bastion.open();
    out.magic9 = !!document.querySelector('#modalContent option[value="magic"]') && !!document.querySelector('#modalContent [data-o="itemId"]'); closeModal(); $('charLevelNum').value = '8';
    return out;
  });
  ok(r.title === "🏰 Bram O'Hare's Bastion", 'the Bastion title shows the apostrophe, not &#39;', r.title);
  ok(!r.magicOrder && !r.magicPick && r.gearPick && r.magic9, 'the Workshop offers magic items only from level 9; Adventuring Gear before that', r);
  ok(/enlarge to Roomy \(500 GP, 25 days\)/.test(r.text) && /enlarge to Vast \(2,000 GP, 80 days\)/.test(r.text), 'basic facilities show what enlarging costs (DMG: 500 GP 25 days, 2,000 GP 80 days)', r.text.slice(0, 300));
  ok(/No Bastion turn yet · 0 days since it was founded/.test(r.text), 'a new Bastion says no turn yet instead of "Turn 0"', r.text.slice(0, 200));
  ok(r.divest && !r.divestInP, 'Give up the Bastion is on its own line, not inside the events sentence', r);

  // ---------- a stalking monster ----------
  r = await ev(() => {
    const s = SoloDM.solo, c = { id: 'stalk1', name: 'Night Hag', type: 'Fiend', hp: 112, maxHp: 112 };
    s.intention(c, { log: false }); const mind = s.mind('stalk1'); mind.tag = 'stalk'; mind.fled = false;
    const ctx = x => Object.assign({ hp: 112, maxHp: 112, attacks: [{ name: 'Claw', avg: 13 }], targets: [{ id: 1, name: 'Bram', hp: 60, maxHp: 60 }] }, x);
    const tac = s.settings.tactics; s.settings.tactics = 'engine';   // no Toolbox AI dice after the stalking check
    try { return { far: s.monsterTurn(c, ctx({})).action, near: s.monsterTurn(c, ctx({ engaged: true })).action, hurt: s.monsterTurn(c, ctx({ hp: 88 })).action }; } finally { s.settings.tactics = tac; }
  });
  ok(r.far === 'hold', 'an untouched stalker with nobody next to it circles at a distance', r);
  ok(r.near === 'attack' && r.hurt === 'attack', 'a stalker that is hit, or has a hero next to it, fights instead of "circling"', r);

  // ---------- Magic Missile: one line for the darts, one for the HP ----------
  r = await ev(() => {
    if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
    $('charHP').value = 60; S.effects = []; hpChanged(true);
    $('newEnemyName').value = 'Night Hag'; onEnemyNameInput(); addEnemy(); const h = S.enemies[S.enemies.length - 1]; h.dist = 30;
    startCombat(); clearTimeout(autoTimer);
    const m = TT.mark(); Monsters.use(h.id, 'Magic Missile', [P.activeId]); const log = TT.log(m);
    return { log, hp: +$('charHP').value };
  });
  const lost = (r.log || '').match(/Darts 1–6 → Bram O'Hare: [\d +]+= (\d+) force/);
  ok(lost && (r.log.match(/🩸/g) || []).length === 1 && new RegExp(`takes ${lost[1]} damage from Night Hag's Magic Missile \\(6 darts\\)\\. HP ${r.hp}/60`).test(r.log) && 60 - r.hp === +lost[1],
    'Magic Missile: the six darts on one line and one HP line with their total', r.log);

  // ---------- "You switch" on a sheet with no name ----------
  r = await ev(() => {
    if (S.combat.active) endCombat(); const nm = $('charName').value; $('charName').value = '';
    S.weapons = [{ id: 901, name: 'Longsword', range: 'melee', dmgDice: '1d8', dmgType: 'slashing', ability: 'str', isProf: true }, { id: 902, name: 'Longbow', range: 'ranged', dmgDice: '1d8', dmgType: 'piercing', ability: 'dex', isProf: true }];
    S.equip = null; Equip.ensure(); const to = S.equip.active === 'melee' ? 'ranged' : 'melee';
    const m = TT.mark(); Equip.switchTo(to); const log = TT.log(m); $('charName').value = nm; return log;
  });
  ok(/^🔁 You switch to the /.test(r) , 'with no name on the sheet: "You switch", not "You switches"', r);

  // ---------- starting gold at higher levels (PHB 2024) ----------
  r = await ev(async () => {
    const t = TT.answer(); Builder.open(); Builder.set('cls', 'Barbarian'); Builder.set('level', 5); Builder.state().name = 'Highstart';
    const m = TT.mark(); const fin = await Promise.race([Builder.finish(), new Promise(res => setTimeout(() => res('timeout'), 15000))]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    return { gp: +$('cur-gp').value, log: TT.log(m), fin, bg: Builder.state && Builder.state() && Builder.state().bg };
  });
  const hi = /, (\d+) GP\.\s*💰 Starting at level 5: 500 GP \+ 1d10 \((\d+)\) × 25 GP = ([\d,]+) GP/.exec(r.log || '');
  ok(hi && +hi[1] === r.gp && +hi[3].replace(',', '') === 500 + 25 * hi[2] && r.gp - (500 + 25 * hi[2]) >= 0, 'a character made at level 5 gets 500 GP + 1d10 × 25 GP on top of the starting gold', r);

  ok(!errs.length, 'no page errors', errs.join('\n'));
  console.log(`${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
