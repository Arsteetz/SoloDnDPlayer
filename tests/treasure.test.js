// Treasure after a fight (js/treasure.js). Run: node tests/treasure.test.js
//   1. when there is something to search      2. individual treasure      3. a hoard      4. nothing, campaign foes, the save
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); p.on('dialog', d => d.accept());
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);


  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Human', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [], currency: { gp: 5 } });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const t = TT.answer(); applyCharData(TT.hero('Bram', 'Fighter', 5)); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal();
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.fearless = true; if (hp !== undefined) e.hp = hp; return e; };
    TT.fought = names => { if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; const es = names.map(n => TT.foe(n)); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.hp = 0; }); return es; };
    TT.purse = () => ['gp', 'pp'].map(c => parseInt($('cur-' + c).value) || 0);
    TT.setPurse = (g, p) => { $('cur-gp').value = g; $('cur-pp').value = p; };
  });

  // ---------- 1: when there is something to search ----------
  let r = await ev(async () => {
    const out = {}; const es = TT.fought(['Goblin Warrior', 'Goblin Warrior', 'Ogre']); es[2].hp = 30;
    out.during = [Treasure.pending().length, Treasure.buttonHTML()];
    const m0 = TT.mark(); endCombat(); await settled(); out.l = TT.log(m0); out.after = Treasure.pending().map(e => e.name).join();
    showTab('play'); SoloFlow.tab('items'); await settled(); const tb = document.querySelector('button[onclick="Treasure.open()"]'); /* UI-04: on the Attacks, spells and items tab */ out.play = !!tb && tb.offsetParent !== null; out.battleShown = $('battle') ? getComputedStyle($('battle')).display : 'none';
    out.bar = [...document.querySelectorAll('#battle button')].filter(b => /Treasure|Dash/.test(b.textContent)).map(b => (/Treasure|Dash/.exec(b.textContent) || [])[0]).join();
    out.cr = es.map(e => Treasure.crOf(e)); out.bands = [0, 4, 5, 10, 11, 16, 17, 30].map(Treasure.bandOf).join('');
    return out;
  });
  ok(r.during[0] === 0 && r.during[1] === '', 'nothing to search while the fight goes on', r.during);
  ok(/2 defeated foes can be searched: press Treasure/.test(r.l) && r.after === 'Goblin Warrior,Goblin Warrior', 'after the fight the two fallen goblins can be searched (the Ogre still stands)', [r.l.slice(-80), r.after]);
  ok(r.play, 'the Treasure button is offered and visible', [r.play, r.battleShown, r.bar]);
  ok(r.bands === '00112233' && r.cr[0] === 0.25 && r.cr[2] === 2, 'Challenge Rating bands: 0-4, 5-10, 11-16, 17+', [r.bands, r.cr]);

  // ---------- 2: individual treasure ----------
  r = await ev(async () => {
    const out = {}; TT.setPurse(5, 0); Treasure.open(); await settled();
    out.modal = [$('modalOverlay').style.display, !!$('trInd'), !!$('trHoard'), !!$('trNone'), $('trInd').textContent.replace(/\s+/g, ' ')];
    TT.rig(0.5); const m0 = TT.mark(); $('trInd').click(); await settled(); TT.rig(null);
    out.l = TT.log(m0); out.purse = TT.purse(); out.pending = Treasure.pending().length; out.looted = S.enemies.map(e => !!e.looted).join();
    out.again = Treasure.individual(); out.purse2 = TT.purse(); out.btn = Treasure.buttonHTML();
    // by Challenge Rating: 3d6 GP · 2d8 x 10 GP · 2d10 x 10 PP · 2d8 x 100 PP, minimum and maximum
    const range = name => { TT.fought([name]); endCombat(); TT.setPurse(0, 0); TT.rig(0); Treasure.individual(); const lo = TT.purse(); S.enemies[0].looted = false; TT.setPurse(0, 0); TT.rig(0.999); Treasure.individual(); const hi = TT.purse(); TT.rig(null); return [lo, hi].join('|'); };
    out.goblin = range('Goblin Warrior'); out.giant = range('Hill Giant'); out.dragon = range('Adult Black Dragon'); out.lich = range('Lich');
    return out;
  });
  ok(r.modal[0] === 'flex' && r.modal[1] && r.modal[2] && r.modal[3] && /CR 0-4: 3d6 GP/.test(r.modal[4]), 'the choice: individual treasure, a hoard or nothing', r.modal);
  ok(/Goblin Warrior: 3d6\[4,4,4\] = 12 GP; Goblin Warrior: 3d6\[4,4,4\] = 12 GP/.test(r.l) && /24 GP to Bram's purse/.test(r.l) && r.purse.join() === '29,0', 'each goblin\'s 3d6 GP goes to the purse', [r.l, r.purse]);
  ok(r.pending === 0 && r.looted === 'true,true,false' && r.again === false && r.purse2.join() === '29,0' && r.btn === '', 'a foe is searched once', [r.looted, r.again, r.purse2]);
  ok(r.goblin === '3,0|18,0' && r.giant === '20,0|160,0' && r.dragon === '0,20|0,200' && r.lich === '0,200|0,1600', 'coins by Challenge Rating: 3d6 GP, 2d8 x 10 GP, 2d10 x 10 PP, 2d8 x 100 PP', [r.goblin, r.giant, r.dragon, r.lich]);

  // ---------- 3: a hoard ----------
  r = await ev(async () => {
    const out = {}; TT.fought(['Goblin Warrior', 'Ogre']); endCombat(); TT.setPurse(0, 0); S.inventory = []; const w0 = S.weapons.length;
    Treasure.open(); await settled(); out.band = $('trBand').value; out.opts = [...$('trBand').options].map(o => o.textContent).join(' | ');
    TT.rig(0.999); const m0 = TT.mark(); $('trHoard').click(); await settled(); TT.rig(null);
    out.l = TT.log(m0); out.purse = TT.purse(); out.inv = S.inventory.map(i => [i.name, i.qty, !!i.itemId, (SRDEngine.ITEMS[i.itemId] || {}).rarity]); out.pending = Treasure.pending().length;
    // the fewest: 2d4 x 100 = 200 GP and 1d4-1 = 0 magic items
    TT.fought(['Goblin Warrior']); endCombat(); TT.setPurse(0, 0); S.inventory = []; TT.rig(0); const m1 = TT.mark(); Treasure.hoard(); TT.rig(null); out.low = [TT.purse().join(), S.inventory.length, /No magic item this time/.test(TT.log(m1))];
    // the band can be changed: CR 17+
    TT.fought(['Goblin Warrior']); endCombat(); TT.setPurse(0, 0); S.inventory = []; TT.rig(0); Treasure.hoard(3); TT.rig(null); out.top = [TT.purse().join(), S.inventory.reduce((n, i) => n + i.qty, 0)];
    // rarity by the party's level: d100 on the Magic Item Rarities table
    const rar = (lvl, v) => { TT.rig(v); const x = Treasure.rarity(lvl); TT.rig(null); return x; };
    out.rar = [[1, 0.53], [1, 0.54], [1, 0.91], [4, 0.99], [5, 0.29], [5, 0.30], [10, 0.98], [11, 0.10], [11, 0.93], [17, 0.19], [17, 0.20], [20, 0.63], [20, 0.64], [20, 0.99]].map(([l, v]) => rar(l, v)).join();
    out.items = ['common', 'uncommon', 'rare', 'very rare', 'legendary'].map(k => { const it = Treasure.item(k); return it && String(it.rarity).toLowerCase() === k; }).join();
    S.inventory = []; S.weapons = S.weapons.slice(0, w0);
    return out;
  });
  ok(r.band === '0' && /CR 0-4: 2d4 x 100 GP, 1d4-1 magic items \| CR 5-10: 8d10 x 100 GP, 1d3 magic items \| CR 11-16: 8d8 x 10,000 GP, 1d4 magic items \| CR 17\+: 6d10 x 10,000 GP, 1d6 magic items/.test(r.opts), 'the hoard is offered for the strongest foe\'s band, with the four rows of the table', [r.band, r.opts]);
  ok(/Treasure hoard \(CR 0-4\): 2d4\[4,4\] x 100 = 800 GP/.test(r.l) && r.purse.join() === '800,0' && r.inv.reduce((n, i) => n + i[1], 0) === 3 && r.inv.every(i => i[2]) && r.pending === 0, 'the most at CR 0-4: 800 GP and three magic items in the inventory', [r.l.slice(0, 260), r.inv]);
  ok(r.inv.every(i => i[3] === 'very rare'), 'at level 5 a roll of 100 is a Very Rare item', r.inv);
  ok(r.low.join('|') === '200,0|0|true', 'the fewest: 200 GP and no magic item', r.low);
  ok(r.top.join('|') === '60000,0|1', 'the band can be changed: CR 17+ gives 6d10 x 10,000 GP and 1d6 magic items', r.top);
  ok(r.rar === 'common,uncommon,rare,rare,common,uncommon,very rare,common,legendary,rare,very rare,very rare,legendary,legendary', 'rarity by level follows the Magic Item Rarities table', r.rar);
  ok(r.items === 'true,true,true,true,true', 'an item of each rarity can be drawn', r.items);

  // ---------- 4: nothing, a campaign's foes, the save ----------
  r = await ev(async () => {
    const out = {}; TT.fought(['Wolf', 'Wolf']); endCombat(); TT.setPurse(7, 0); const m0 = TT.mark(); Treasure.open(); await settled(); $('trNone').click(); await settled();
    out.none = [TT.log(m0), TT.purse().join(), Treasure.pending().length];
    TT.fought(['Goblin Warrior', 'Goblin Warrior']); S.enemies[0].campaign = 'c1'; endCombat(); out.camp = Treasure.pending().length;
    Treasure.open(); await settled(); $('trLater').click(); await settled(); out.later = Treasure.pending().length;
    Treasure.individual(); saveNow(); const d = JSON.parse(JSON.stringify(gatherCharData({ log: false }))); out.saved = [d.currency && d.currency.gp, (d.enemies || S.enemies).map(e => !!e.looted).join()];
    return out;
  });
  ok(/Nothing of value on the fallen \(Wolf, Wolf\)/.test(r.none[0]) && r.none[1] === '7,0' && r.none[2] === 0, 'Nothing: no coins, and the foes count as searched', r.none);
  ok(r.camp === 1 && r.later === 1, 'a campaign\'s foe is left to the adventure; Later keeps the choice open', [r.camp, r.later]);
  ok(+r.saved[0] > 7 && r.saved[1] === 'false,true', 'the coins and the searched mark are in the save', r.saved);

  // ---------- treasure themes ----------
  r = await ev(() => {
    const out = {}; const I = Object.values(SRDEngine.ITEMS), th = n => Treasure.themeOf(I.find(i => i.name === n));
    out.sort = [th('Frost Brand'), th('Wand of Magic Missiles'), th('Mace of Disruption'), th('Bag of Holding'), th('Potion of Healing')].join();
    out.counts = ['arcana', 'armaments', 'implements', 'relics'].map(t => I.filter(i => Treasure.themeOf(i) === t).length);
    out.pick = [0, 1, 2, 3].map(() => { const it = Treasure.themedItem('rare', 'armaments'); return it && Treasure.themeOf(it); }).every(x => x === 'armaments');
    TT.fought(['Ogre']); endCombat(); S.inventory = []; TT.rig(0.99); const m = TT.mark(); Treasure.hoard(3, 'armaments'); TT.rig(null);
    out.log = /Armaments\)/.test(TT.log(m)) && !/Arcana\)|Relics\)|Implements\)/.test(TT.log(m));
    TT.fought(['Ogre']); endCombat(); Treasure.open(); out.ui = $('trTheme').options.length === 5; closeModal(); Treasure.nothing();
    return out;
  });
  ok(r.sort === 'armaments,arcana,relics,implements,implements', 'items sort into the themes: Frost Brand Armaments, a wand Arcana, Mace of Disruption Relics, the rest Implements', r.sort);
  ok(r.counts.every(n => n > 10), 'each theme has items to draw from', r.counts);
  ok(r.pick && r.log, 'a hoard with a theme draws its items from that theme, and the log names it', r);
  ok(r.ui, 'the hoard choice offers Any theme and the four themes', r.ui);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
