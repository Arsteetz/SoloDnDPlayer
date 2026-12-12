// Crafting magic items, the Crafter feat (js/tools.js, js/gear.js), the spellbook and Reaction spells from scrolls
// (js/scrolls.js, js/reactions.js, js/counterspell.js). Run: node tests/crafting.test.js
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html?packs=all`);
  await p.evaluate(() => localStorage.clear()); await p.reload(); await settled(p);
  let fails = 0, n = 0; const ok = (c, m, x = '') => { n++; console.log((c ? 'PASS ' : 'FAIL ') + m + (x !== '' && x !== undefined ? ': ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); if (!c) fails++; };
  const ev = (f, ...a) => p.evaluate(f, ...a);

  await ev(async () => {
    window.TT = {}; window.wait = ms => new Promise(r => setTimeout(r, ms));
    TT.hero = (name, cls, lvl) => ({ version: 3, name, level: String(lvl), appliedLevel: lvl, className: cls, subClass: '', race: 'Dwarf', hp: '60', maxHp: '60', ac: '16', speed: '30', hitDice: 'd10', autoHP: false,
      stats: { str: 16, dex: 12, con: 14, int: 10, wis: 10, cha: 10 }, saves: {}, spellAbility: '', weapons: [], trackers: [] });
    TT.answer = () => setInterval(() => { if ($('modalOverlay').style.display !== 'flex') return; const any = [...document.querySelectorAll('#modalContent button')].filter(x => !x.disabled); if (any.length) any[any.length - 1].click(); }, 5);
    const sync = async () => { const t = TT.answer(); await Promise.race([syncFeatures(), wait(6000)]); clearInterval(t); if ($('modalOverlay').style.display === 'flex') closeModal(); };
    if (S.combat.active) endCombat(); S.enemies = [];
    applyCharData(Object.assign(TT.hero('Mira', 'Wizard', 5), { spellAbility: 'int', stats: { str: 10, dex: 12, con: 14, int: 16, wis: 10, cha: 10 } })); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.mira, TT.cora] = P.members.map(m => m.id); TT.bram = TT.mira; switchMember(TT.mira, true);
    TT.rnd0 = Math.random; TT.rig = v => { Math.random = v === null ? TT.rnd0 : () => v; };
    TT.mark = () => $('log').children.length; TT.log = from => [...$('log').children].slice(from).map(x => x.textContent).join('\n');
    TT.foe = (name, hp) => { $('newEnemyName').value = name; onEnemyNameInput(); addEnemy(); const e = S.enemies[S.enemies.length - 1]; e.hp = e.maxHp = hp || 200; e.fearless = true; return e; };
    TT.fight = (foes, dist, id) => {
      if (S.combat.active) endCombat(); S.enemies = []; P.autoMonsters = false; clearTimeout(autoTimer);
      P.members.forEach(m => { switchMember(m.id, true); $('charHP').value = 60; S.conditions = {}; S.effects = []; S.concentration = null; hpChanged(true); });
      id = id || TT.bram; switchMember(id, true);
      const es = foes.map(f => TT.foe(f)); TT.rig(null); const cm = P.members.map(m => m.control); P.members.forEach(m => { m.control = 'player'; }); startCombat(); clearTimeout(autoTimer); es.forEach(e => { e.dist = dist === undefined ? 5 : dist; });
      for (let k = 0; k < 12 && String((S.combat.order[S.combat.turn] || {}).id) !== String(id); k++) { nextTurn(); clearTimeout(autoTimer); }
      P.members.forEach((m, k) => { m.control = cm[k]; }); if (P.activeId !== id) switchMember(id, true); S.targetId = es[0].id; TT.fresh(); return es; };
    TT.fresh = () => { const t = Battle.turn(); t.action = false; t.bonus = false; t.attacks = 0; t.move = 0; t.dashes = 0; if (S.fx) S.fx.turn = {}; };
    TT.held = e => { const c = (e.conditions || {}).grappled; return c ? `${c.source}:${c.dc}` : ''; };
    TT.click = id => { const t = setInterval(() => { const b = $(id); if ($('modalOverlay').style.display === 'flex' && b) { clearInterval(t); b.click(); } }, 5); return t; };
  });

  const purse = gp => ev(g => { ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { $(`cur-${c}`).value = 0; }); $('cur-gp').value = g; }, gp);
  const gpLeft = () => ev(() => ['cp', 'sp', 'ep', 'gp', 'pp'].reduce((t, c) => t + (parseInt($(`cur-${c}`).value) || 0) * { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 }[c], 0) / 100);
  await ev(() => {
    TT.reset = () => { switchMember(TT.mira, true); if (S.combat.active) endCombat(); S.inventory = []; S.spells = []; S.feats = []; S.fx.crafts = []; S.fx.toolProfs = []; delete S.fx.fastCraft; S.fx.spellbook = []; S.skills.arcana = false;
      for (let l = 1; l <= 9; l++) { S.spellSlots[l].max = l <= 3 ? 2 : 0; S.spellSlots[l].used = 0; } $('spellAbility').value = 'int'; S.effects = []; S.concentration = null; };
    TT.give = (name, qty) => { const l = { id: newId(), name, qty: qty || 1 }; S.inventory.push(l); return l; };
  });

  // ---------- magic items: the list, cost and time ----------
  let r = await ev(() => {
    const L = Tools.magicItems(), by = n => L.find(x => x.name === n);
    const c = n => { const x = Tools.magicCost(by(n)); return `${x.days}/${x.gp}`; };
    return { n: L.length, bag: c('Bag of Holding'), potion: c('Potion of Fire Breath'), legend: c('Armor of Invulnerability'), rare: c('Ring of Protection'), plus: c('+3 Armor'), ammo: c('+1 Ammunition'),
      wand: Tools.magicSpells(by('Wand of Magic Missiles')), art: L.some(x => x.rarity === 'artifact'), scroll: L.some(x => x.type === 'scroll'),
      bases: Tools.magicBases(by('+1 Weapon')).includes('Longsword') && !Tools.magicBases(by('+1 Armor')).includes('Shield') && Tools.magicBases(by('+1 Shield')).join() === 'Shield' };
  });
  ok(r.n > 200 && !r.art && !r.scroll, 'magic items from the packs are offered (no artifacts; Spell Scrolls keep their own scribing)', r.n);
  ok(r.bag === '10/200' && r.rare === '50/2000' && r.legend === '250/100000' && r.plus === '250/100000', 'time and cost by rarity: Uncommon 10 days 200 GP, Rare 50/2,000, Legendary 250/100,000', r);
  ok(r.potion === '5/100' && r.ammo === '5/100', 'a consumable (potion, ammunition) takes half the time and cost', r);
  ok(r.wand.join() === 'Magic Missile', 'the spells an item casts are read from its text', r.wand);
  ok(r.bases, 'the base item list fits the item (a weapon, armor without the Shield, the Shield)', r.bases);

  // ---------- requirements ----------
  await purse(1000);
  r = await ev(() => {
    TT.reset(); const out = {};
    out.noArc = !!Tools.startMagic('bag-of-holding', "Tinker's Tools");
    S.skills.arcana = true; out.noProf = !!Tools.startMagic('bag-of-holding', "Tinker's Tools");
    Tools.setProf("Tinker's Tools", true); out.noTool = !!Tools.startMagic('bag-of-holding', "Tinker's Tools");
    TT.give("Tinker's Tools"); out.wrongTool = !!Tools.startMagic('ring-of-protection', "Tinker's Tools");
    const p = Tools.startMagic('bag-of-holding', "Tinker's Tools"); out.p = p && `${p.item}/${p.days}/${p.raw}`;
    return out;
  });
  ok(!r.noArc && !r.noProf && !r.noTool && !r.wrongTool, 'refused without Arcana, without the tool proficiency, without the tool, or with the wrong tool', r);
  ok(r.p === 'Bag of Holding/10/20000' && await gpLeft() === 800, 'a Bag of Holding: 200 GP paid, 10 days of work', [r.p, await gpLeft()]);

  // ---------- base items ----------
  await purse(3000);
  r = await ev(() => {
    TT.reset(); S.skills.arcana = true; Tools.setProf("Smith's Tools", true); TT.give("Smith's Tools"); const out = {};
    const a = Tools.startMagic('plus-weapon-1', "Smith's Tools", 'Longsword'); out.bought = a && `${a.item}/${a.raw}`;
    const sw = TT.give('Longsword'); const b = Tools.startMagic('plus-weapon-1', "Smith's Tools", 'Longsword'); out.used = b && `${b.item}/${b.raw}`; out.left = S.inventory.includes(sw);
    out.dov = (Tools.startMagic('dagger-of-venom', "Smith's Tools") || {}).base;
    return out;
  });
  ok(r.bought === '+1 Longsword/21500', 'a +1 weapon with no Longsword carried: 200 GP plus the Longsword\'s 15 GP', r.bought);
  ok(r.used === '+1 Longsword/20000' && !r.left, 'a carried Longsword is used up instead', r);
  ok(r.dov === 'Dagger', "an item's own base weapon (Dagger of Venom) is chosen for it", r.dov);

  // ---------- spells prepared each day, finishing, a helper ----------
  await purse(1000);
  r = await ev(() => {
    TT.reset(); S.skills.arcana = true; Tools.setProf("Woodcarver's Tools", true); TT.give("Woodcarver's Tools"); const out = {};
    out.noSpell = !!Tools.startMagic('wand-of-magic-missiles', "Woodcarver's Tools");
    S.spells = [{ id: 9601, name: 'Magic Missile', level: '1', prepared: true }];
    const p = Tools.startMagic('wand-of-magic-missiles', "Woodcarver's Tools"); out.p = p && p.days;
    S.spells = []; out.dayNo = Tools.work(p.id);
    S.spells = [{ id: 9601, name: 'Magic Missile', level: '1', prepared: true }]; out.day = Tools.work(p.id) && Tools.projects()[0].done;
    const cora = P.members.find(m => m.id === TT.cora); cora.data.skills = { arcana: true }; cora.data.fx = Object.assign(cora.data.fx || {}, { toolProfs: ['Woodcarver’s Tools'] });
    out.helpers = Tools.helpersFor(p).join(); Tools.work(p.id, true); out.helped = Tools.projects()[0].done;
    Tools.projects()[0].done = 9; Tools.work(p.id); out.done = S.inventory.some(i => i.name === 'Wand of Magic Missiles') && !Tools.projects().length;
    cora.data.skills = {}; out.noHelp = Tools.helpersFor({ kind: 'magic', tool: 'Woodcarver’s Tools' }).length;
    return out;
  });
  ok(!r.noSpell && r.p === 10, 'a Wand of Magic Missiles needs Magic Missile prepared to start', r);
  ok(!r.dayNo && r.day === 1, 'and on every day of work', r);
  ok(r.helpers === 'Cora' && r.helped === 3 && r.noHelp === 0, 'a helper with Arcana and the tool makes a day count twice; without Arcana, no help', r);
  ok(r.done, 'the finished wand goes to the Inventory', r.done);

  // ---------- the Crafter feat ----------
  await purse(100);
  r = await ev(() => {
    TT.reset(); const out = {};
    Gear.buy('Rope'); out.plain = 100 - parseInt($('cur-gp').value);
    S.feats = ['Crafter']; const before = ['cp', 'sp', 'gp'].map(c => $(`cur-${c}`).value).join();
    Gear.buy('Rope'); out.after = ['cp', 'sp', 'gp'].map(c => $(`cur-${c}`).value).join(); out.before = before;
    const gp0 = parseInt($('cur-gp').value); Gear.buy('Potion of Healing'); out.potion = gp0 - parseInt($('cur-gp').value);
    out.shop = (() => { Gear.shop('buy', 'Rope'); const t = $('modalContent').textContent; closeModal(); return /8 SP/.test(t); })();
    return out;
  });
  ok(r.plain === 1 && r.after === '0,2,98', 'with Crafter, Rope costs 8 SP instead of 1 GP', r);
  ok(r.potion === 50 && r.shop, 'a Potion of Healing (magic) keeps its 50 GP price; the Shop shows the discount', r);

  r = await ev(() => {
    TT.reset(); S.feats = ['Crafter']; const out = {};
    out.noProf = !!Tools.fastCraft('Rope', "Weaver's Tools");
    Tools.setProf("Weaver's Tools", true); TT.give("Weaver's Tools");
    out.notTable = !!Tools.fastCraft('Bedroll', "Weaver's Tools");
    const l = Tools.fastCraft('Rope', "Weaver's Tools"); out.line = l && `${l.name}/${l.qty}/${!!l.fast}`;
    out.again = !!Tools.fastCraft('Net', "Weaver's Tools");
    $('cur-gp').value = 10; Gear.buy('Rope'); out.lines = S.inventory.filter(i => i.name === 'Rope').length;
    out.sell = Gear.sellPrice(l, 1);
    takeLongRest(); out.after = S.inventory.filter(i => i.name === 'Rope').map(i => !!i.fast).join();
    out.ready = !Tools.fastWhy();
    S.feats = []; out.noFeat = /Crafter/.test(Tools.fastWhy());
    return out;
  });
  ok(!r.noProf && !r.notTable && r.line === 'Rope/1/true' && !r.again, 'Fast Crafting: a Rope with Weaver\'s Tools, once until the next Long Rest, only from its table', r);
  ok(r.lines === 2 && r.sell === null, 'a bought Rope is a separate line; the crafted one can\'t be sold', r);
  ok(r.after === 'false' && r.ready && r.noFeat, 'the next Long Rest: the crafted Rope falls apart, the bought one stays, Fast Crafting is back', r);

  // ---------- the spellbook ----------
  await purse(1000);
  r = await ev(() => {
    TT.reset(); S.skills.arcana = true; const out = {};
    S.spells = [{ id: 9611, name: 'Magic Missile', level: '1', prepared: true }, { id: 9612, name: 'Cure Wounds', level: '1', prepared: true }];
    out.max = Scrolls.bookMax(); out.wiz = Scrolls.wizard(); out.book = Scrolls.book().map(s => s.name).join();
    const fb = TT.give('Spell Scroll: Fireball'), cw = TT.give('Scroll of Healing Word'), hi = TT.give('Scroll of Greater Invisibility');
    out.copyable = Scrolls.copyableScrolls().map(d => d.spell.name).join();
    TT.rig(0.99); out.ok = Scrolls.copy('scroll', fb.id); TT.rig(null);
    out.inBook = Scrolls.book().some(s => s.name === 'Fireball'); out.fbGone = !S.inventory.includes(fb);
    const fb2 = TT.give('Spell Scroll: Fireball'); out.twice = Scrolls.copy('scroll', fb2.id);
    const lb = TT.give('Spell Scroll: Lightning Bolt'); TT.rig(0); out.fail = Scrolls.copy('scroll', lb.id); TT.rig(null);
    out.lbGone = !S.inventory.includes(lb) && !Scrolls.book().some(s => s.name === 'Lightning Bolt');
    out.found = Scrolls.copy('book', 'Sleep'); out.high = Scrolls.copy('book', 'Greater Invisibility'); out.notWiz = Scrolls.copy('book', 'Cure Wounds');
    out.findable = Scrolls.findable().some(s => s.name === 'Haste') && !Scrolls.findable().some(s => s.name === 'Sleep');
    out.prep = Scrolls.prepare('Sleep') && S.spells.some(s => s.name === 'Sleep');
    out.backup = Scrolls.backupCost(); Scrolls.backup(); out.copy = (S.inventory.find(i => i.name === 'Spellbook (copy)') || {}).qty;
    out.saved = gatherCharData({ log: false }).fx.spellbook.join();
    Tools.open('book'); out.tab = $('modalContent').textContent.length; closeModal();
    return out;
  });
  ok(r.wiz && r.max === 3 && r.book === 'Magic Missile', 'a level 5 Wizard copies up to level 3; the book holds the Wizard spells on the sheet', r);
  ok(r.copyable === 'Fireball', 'only a Wizard scroll of a level it can prepare can be copied', r.copyable);
  ok(r.ok && r.inBook && r.fbGone && !r.twice, 'Fireball copied from a scroll: the check passes, the scroll is destroyed, it is not copied twice', r);
  ok(!r.fail && r.lbGone, 'a failed Arcana check destroys the scroll too', r);
  ok(r.found && !r.high && !r.notWiz && r.findable, 'from a found spellbook: a Wizard spell of a level it can prepare', r);
  ok(r.prep, 'a spell in the book can be prepared onto the sheet', r.prep);
  ok(r.backup.hours === 1 + 3 + 1 && r.backup.gp === 50 && r.copy === 1, 'a backup copy: 1 hour and 10 GP per spell level', r);
  ok(/Fireball/.test(r.saved) && r.tab > 100, 'the book is saved and the Spellbook tab draws', r);
  ok(await gpLeft() === 1000 - 150 - 150 - 50 - 50, 'the gold: 50 GP per level for each copy (passed or failed), the backup', await gpLeft());

  // ---------- Reaction spells from scrolls ----------
  r = await ev(() => {
    TT.reset(); const out = {}; const e = TT.fight(['Ogre'], 5, TT.mira)[0];
    const sh = TT.give('Scroll of Shield');
    const t = Battle.turn(); t.reaction = false; S.fx.reactionUsed = false;
    const ask0 = Reactions.ask; let asked = ''; Reactions.ask = (text, kind) => { asked = kind + ': ' + text; return true; };
    const m0 = TT.mark(); const res = Reactions.onHit({ foe: e, attack: { name: 'Greatclub' }, total: 15, ac: 13, roll: 12 }); Reactions.ask = ask0; out.asked = /Read a Shield scroll/.test(asked);
    out.line = res && res.line; out.logged = TT.log(m0); out.gone = !S.inventory.includes(sh); out.shield = S.effects.some(x => /Shield/.test(x.name)); out.rx = FX.reactionFree();
    out.slots = [1, 2, 3].map(l => S.spellSlots[l].used).join();
    const ff = TT.give('Scroll of Feather Fall'); out.ffNo = Scrolls.read(ff.id); out.ffKept = S.inventory.includes(ff);
    t.reaction = false; S.fx.reactionUsed = false; const c0 = Spells.castCount || 0; Scrolls.read(ff.id); out.ff = (Spells.castCount || 0) > c0 && !S.inventory.includes(ff) && !FX.reactionFree();
    out.extra = (() => { const ff2 = TT.give('Scroll of Feather Fall'); const x = FX.extraActions().find(a => a.id === `fx:Scroll ${ff2.id}`); return x && x.cost; })();
    return out;
  });
  ok(/Shield is up/.test(r.line) && /casts Shield \(from a scroll.*· Reaction/.test(r.logged) && /scroll crumbles/.test(r.logged) && r.asked && r.gone && r.shield && !r.rx && r.slots === '0,0,0', 'a hit with no Shield prepared: a Shield scroll is read as the Reaction (+5 AC, no slot, the scroll crumbles)', r);
  ok(!r.ffNo && r.ffKept && r.ff, 'Feather Fall from a scroll: refused with the Reaction used, read with it free', r);
  ok(r.extra === 'reaction', 'a Reaction scroll sits in the Reaction group', r.extra);

  r = await ev(() => {
    TT.reset(); const out = {}; const e = TT.fight(['Mage'], 30, TT.mira)[0];
    out.none = Counter.who(e).length;
    const cs = TT.give('Scroll of Counterspell'); S.fx.reactionUsed = false; Battle.turn().reaction = false;
    out.who = Counter.who(e).map(m => m.id === TT.mira).join();
    TT.rig(0.01); out.countered = Counter.attempt(e, { name: 'Fireball', level: 3, spell: true }); TT.rig(null);
    out.gone = !S.inventory.includes(cs); out.slots = [3].map(l => S.spellSlots[l].used).join(); out.rx = FX.reactionFree();
    return out;
  });
  ok(r.none === 0 && r.who === 'true', 'with no Counterspell prepared, a Counterspell scroll lets the Wizard counter', r);
  ok(r.countered && r.gone && r.slots === '0' && !r.rx, 'the scroll is read with the Reaction, no slot spent, and the spell is countered', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
