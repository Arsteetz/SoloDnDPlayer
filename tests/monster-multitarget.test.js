// A foe's spell that targets several creatures (SRD 5.2.1 text): "Each creature of your choice" (Compulsion), "Up to three creatures"
// (Bane), "one additional Humanoid for each spell slot level above 2" (Hold Person, level 3 version). The AI targets every hero it may,
// the DM ticks them on the card (up to the count). js/monsters.js targetCount, pick, M.click, M.togglePick.
// Run: node tests/monster-multitarget.test.js [folder of another copy of the app]
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  const r = await ev(async () => {
    const out = {}, wait = ms => new Promise(r => setTimeout(r, ms));
    // how many each spell's text lets it target, at its own level and one level up
    const tc = (nm, up = 0) => { const s = SRDEngine.findSpell(nm); return s && Monsters.targetCount ? Monsters.targetCount(s.text, up) : undefined; };
    out.counts = [['Compulsion'], ['Enthrall'], ['Divine Word'], ['Bane'], ['Bane', 2], ['Mass Suggestion'], ['Chain Lightning'], ['Hold Person'], ['Hold Person', 1], ['Command', 1],
      ['Hold Monster', 1], ['Charm Person', 2], ['Dissonant Whispers'], ['Eyebite'], ['Hideous Laughter'], ['Banishment'], ['Phantasmal Killer']].map(([nm, up]) => [nm + (up ? `+${up}` : ''), tc(nm, up)]);

    const hero = name => ({ version: 3, name, level: '5', appliedLevel: 5, className: 'Fighter', subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    const answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    applyCharData(hero('Bram')); await sync();
    addAlly(); applyCharData(hero('Cora'), { keepShared: true }); await sync();
    addAlly(); applyCharData(hero('Dain'), { keepShared: true }); await sync(); saveNow();
    const ids = P.members.map(m => m.id); switchMember(ids[0], true);
    const rnd = Math.random, rig = v => { Math.random = v === null ? rnd : () => v; };
    const mark = () => $('log').children.length, log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    const cur = () => String((S.combat.order[S.combat.turn] || {}).id);
    const condOn = (id, k) => { const d = String(id) === String(P.activeId) ? S : memberById(id).data; return isOn((d.conditions || {})[k]); };
    const who = k => ids.filter(id => condOn(id, k)).map(id => memberName(memberById(id))).join();

    // a Mage whose Spellcasting is only these (no SRD stat block has them all)
    if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false;
    $('newEnemyName').value = 'Mage'; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1], d = Monsters.def(e);
    const sc = (d.actions || []).find(y => /^Spellcasting/i.test(y.name)); if (!sc) return { none: true };
    sc.text = 'The mage casts one of the following spells, using Intelligence as the spellcasting ability (spell save DC 14): 1/Day Each: Compulsion, Hold Person (level 3 version), Bane.';
    e.hp = e.maxHp = 900; e.dist = 20; e.attacks = [];
    const abs = Monsters.abilities(e), ab = nm => abs.find(a => a.name === nm);
    out.who = ['Compulsion', 'Hold Person', 'Bane'].map(nm => ab(nm) && [ab(nm).count, ab(nm).who]);

    startCombat(); clearTimeout(autoTimer);
    const foeTurn = () => { for (let k = 0; k < 12 && cur() !== String(e.id); k++) { nextTurn(); clearTimeout(autoTimer); } };
    const spend = keep => abs.forEach(a => { e.uses = e.uses || {}; if (a.name !== keep && a.perDay) e.uses[a.name] = a.perDay; });
    const members = () => P.members.filter(m => memberUp(m));
    // the AI on its turn: Compulsion on every hero in range, all fail
    foeTurn(); spend('Compulsion'); let m0 = mark(); rig(0); Monsters.autoBefore(e, members(), ids[1]); rig(null); await settled();
    out.comp = [who('charmed'), (log(m0).match(/Wisdom Save \(Compulsion\)/g) || []).length];
    // its next turn: Hold Person (level 3 version), two of them, the one it picked first
    endCombat(); ids.forEach(id => { switchMember(id, true); S.conditions = {}; }); switchMember(ids[0], true); delete e.conc; e.uses = {}; delete e._atk; delete e._ab;      // a foe kept for a new fight keeps its turn marks (Round 1, same turn slot): cleared here
    startCombat(); clearTimeout(autoTimer);
    foeTurn(); spend('Hold Person'); m0 = mark(); rig(0); Monsters.autoBefore(e, members(), ids[2]); rig(null); await settled();
    out.hold = [who('paralyzed'), condOn(ids[2], 'paralyzed'), (log(m0).match(/Wisdom Save \(Hold Person\)/g) || []).length];
    // by hand: Bane on the card ticks up to three; a fourth hero is not there to add, so untick one and tick it again; a 4th tick is refused
    endCombat(); ids.forEach(id => { switchMember(id, true); S.conditions = {}; }); switchMember(ids[0], true); delete e.conc; e.uses = {}; delete e._atk; delete e._ab;      // a foe kept for a new fight keeps its turn marks (Round 1, same turn slot): cleared here
    startCombat(); clearTimeout(autoTimer); foeTurn();
    const bi = abs.indexOf(ab('Bane')); Monsters.click(e.id, bi, ids[2]);
    out.bane = [Monsters.picking ? Monsters.picking.ids.slice() : [], ids[2]]; if (!Monsters.picking) return out;      // an old copy: no ticks
    const html = Monsters.buttonsHTML(e, ids[2]); out.row = /Bane: who does it target \(up to 3\)\?/.test(html);
    Monsters.togglePick(ids[0]); out.untick = Monsters.picking.ids.length;
    Monsters.togglePick(ids[0]); out.retick = Monsters.picking.ids.length;
    m0 = mark(); rig(0); Monsters.firePick(); rig(null); await settled();
    out.baneLog = (log(m0).match(/Charisma Save \(Bane\)/g) || []).length;
    // Hold Person (level 3 version) by hand: two ticked, a third is refused
    endCombat(); ids.forEach(id => { switchMember(id, true); S.conditions = {}; }); switchMember(ids[0], true); delete e.conc; e.uses = {}; delete e._atk; delete e._ab;      // a foe kept for a new fight keeps its turn marks (Round 1, same turn slot): cleared here
    startCombat(); clearTimeout(autoTimer); foeTurn();
    Monsters.click(e.id, abs.indexOf(ab('Hold Person')), ids[1]); const third = ids.find(id => !Monsters.picking.ids.includes(id));
    m0 = mark(); Monsters.togglePick(third); out.cap = [Monsters.picking.ids.length, Monsters.picking.ids[0] === ids[1], /targets up to 2 creatures/.test(log(m0))];
    Monsters.picking = null; endCombat();
    return out;
  });
  if (r.none) ok(false, 'a Mage with Spellcasting');
  else {
    const c = Object.fromEntries(r.counts), inf = null;      // Infinity comes back as null
    ok(c.Compulsion === inf && c.Enthrall === inf && c['Divine Word'] === inf, '"Each creature of your choice": any number (Compulsion, Enthrall, Divine Word)', r.counts);
    ok(c.Bane === 3 && c['Bane+2'] === 5 && c['Mass Suggestion'] === 12 && c['Chain Lightning'] === 4, 'Bane 3 (+1 a level), Mass Suggestion 12, Chain Lightning 1 + 3', r.counts);
    ok(c['Hold Person'] === 1 && c['Hold Person+1'] === 2 && c['Command+1'] === 2 && c['Hold Monster+1'] === 2 && c['Charm Person+2'] === 3, 'one more creature for each level above (Hold Person, Command, Hold Monster, Charm Person)', r.counts);
    ok(['Dissonant Whispers', 'Eyebite', 'Hideous Laughter', 'Banishment', 'Phantasmal Killer'].every(k => c[k] === 1), 'one-creature spells stay single', r.counts);
    ok(r.who[0][1] === 'any creatures of its choice within 30 feet' && r.who[1][0] === 2 && /up to 2 creatures/.test(r.who[1][1]) && r.who[2][0] === 3, 'the log and tooltip say how many it targets', r.who);
    ok(r.comp[0] === 'Bram,Cora,Dain' && r.comp[1] === 3, 'the AI casts Compulsion: all three heroes in range save, all three fail and are Charmed', r.comp);
    ok(r.hold[0].split(',').length === 2 && r.hold[1] && r.hold[2] === 2, 'Hold Person (level 3 version): two heroes, the one it picked among them', r.hold);
    ok(r.bane[0].length === 3 && r.bane[0][0] === r.bane[1] && r.row, 'by hand, Bane ticks the three heroes in range on its card, the one picked first', r.bane);
    ok(r.untick === 2 && r.retick === 3 && r.baneLog === 3, 'unticking and ticking again works; three Charisma saves are rolled', [r.untick, r.retick, r.baneLog]);
    ok(r.cap[0] === 2 && r.cap[1] && r.cap[2], 'Hold Person (level 3 version) by hand: a third hero is refused', r.cap);
  }
  ok(!errs.length, 'no page errors', errs);
  console.log(`\n${n - fails}/${n} passed`);
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
