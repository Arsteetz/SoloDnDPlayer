// Counterspell against a monster's spell (js/counterspell.js). Run: node tests/counterspell.test.js
//   1. countering a monster's spell      2. the save succeeds, saying no, when it is not possible
const puppeteer = require('puppeteer-core');
const settled = require('./settled');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
(async () => {
  const b = await puppeteer.launch({ executablePath: require('./chrome'), args: ['--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], headless: 'new' });
  const errs = [];
  const p = await settled.page(b);
  p.on('pageerror', e => errs.push('PAGEERR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push('CONSOLE ' + m.text()); }); let sayYes = true; const asked = []; p.on('dialog', d => { asked.push(d.message()); if (sayYes) d.accept(); else d.dismiss(); });
  await p.setViewport({ width: 1500, height: 950 }); await p.goto(`file://${ROOT}/index.html`);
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
    applyCharData(TT.hero('Bram', 'Fighter', 5)); await sync();
    addAlly(); applyCharData(TT.hero('Cora', 'Cleric', 5), { keepShared: true }); await sync(); saveNow();
    [TT.bram, TT.cora] = P.members.map(m => m.id); switchMember(TT.bram, true);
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
  // ---------- the list ----------
  let r = await ev(() => {
    const names = l => l.map(x => x.name);
    return { n: Tools.LIST.length, smith: names(Tools.craftable("Smith's Tools")), wood: names(Tools.craftable("Woodcarver's Tools")), leather: names(Tools.craftable("Leatherworker's Tools")), jew: names(Tools.craftable("Jeweler's Tools")), thief: Tools.tool("thieves' tools") && Tools.tool("thieves' tools").name };
  });
  ok(r.n === 37, '37 tools (17 Artisan\'s Tools, 6 other tools, 4 gaming sets, 10 instruments)', r.n);
  ok(['Longsword', 'Chain Mail', 'Plate Armor', 'Breastplate', 'Crowbar', 'Bullets, Sling'].every(x => r.smith.includes(x)) && !['Club', 'Whip', 'Hide Armor', 'Longbow', 'Leather Armor'].some(x => r.smith.includes(x)), "Smith's Tools make melee weapons (not Club, Greatclub, Quarterstaff, Whip), medium and heavy armor but Hide, and iron goods", r.smith);
  ok(['Longbow', 'Arrows', 'Wand (Arcane Focus)', 'Club', 'Yew Wand (Druidic Focus)'].every(x => r.wood.includes(x)) && !['Sling', 'Pistol', 'Musket', 'Longsword'].some(x => r.wood.includes(x)), "Woodcarver's Tools make ranged weapons but Pistol, Musket and Sling, foci and arrows", r.wood);
  ok(r.leather.includes('Hide Armor') && r.leather.includes('Sling') && r.leather.includes('Case, Crossbow Bolt'), "Leatherworker's Tools make Hide Armor, Sling and bolt cases", r.leather);
  ok(r.jew.includes('Orb (Arcane Focus)') && r.jew.includes('Amulet (Holy Symbol)'), "Jeweler's Tools make arcane foci and holy symbols", r.jew);
  ok(r.thief === 'Thieves’ Tools', 'tool names are found with either apostrophe', r.thief);

  // ---------- proficiency ----------
  r = await ev(() => {
    const out = {}; delete S.fx.toolProfs;
    out.none = Tools.profs();
    $('charBackground').value = 'Criminal'; out.bg = Tools.profs();
    $('charBackground').value = ''; const cls = $('charClass').value; $('charClass').value = 'Druid'; out.cls = Tools.profs(); $('charClass').value = cls;
    const nt = $('charNotes').value; $('charNotes').value = 'Tools: cooks utensils, Smith’s Tools'; out.notes = Tools.profs(); $('charNotes').value = nt;
    $('charNotes').value = 'An absolute violet hornet'; out.words = Tools.profs();
    Tools.setProf("Thieves' Tools", true); out.set = Tools.profs(); $('charNotes').value = 'Herbalism Kit'; out.after = Tools.profs(); $('charNotes').value = nt;
    return out;
  });
  ok(r.none.length === 0, 'a Fighter with no background has no tool proficiency', r.none);
  ok(r.bg.join() === 'Thieves’ Tools', "the Criminal background gives Thieves' Tools", r.bg);
  ok(r.cls.join() === 'Herbalism Kit', 'a Druid has the Herbalism Kit', r.cls);
  ok(r.notes.includes('Cook’s Utensils') && r.notes.includes('Smith’s Tools'), 'tools named in the Notes count', r.notes);
  ok(r.words.length === 0, 'only whole words count (no Lute in "absolute", no Viol in "violet")', r.words);
  ok(r.set.join() === 'Thieves’ Tools' && r.after.join() === 'Thieves’ Tools', 'once ticked, the list is yours (Notes no longer change it)', r);

  // ---------- checks ----------
  r = await ev(() => {
    const m = TT.mark(); TT.rig(0.5); const a = Tools.check("Thieves' Tools", 0); Tools.setProf("Thieves' Tools", false); const b = Tools.check("Thieves' Tools", 0); TT.rig(null);
    return { a, b, log: TT.log(m) };
  });
  ok(r.a && r.a.total === 15 && r.a.ok && r.a.dc === 15, "picking a lock: d20 11 + DEX +1 + PB +3 = 15 against DC 15", r.a);
  ok(r.b && r.b.total === 12 && !r.b.ok && /not proficient/.test(r.log), 'without proficiency no Proficiency Bonus', r.b);
  ok(/🧰 \*\*Bram\*\* uses Thieves’ Tools: Pick a lock \(DC 15\)/.test(r.log) || /Bram uses Thieves’ Tools: Pick a lock \(DC 15\)/.test(r.log), 'the log names the tool, the use and the DC', r.log);
  r = await ev(() => { Tools.setProf("Thieves' Tools", true); const m = TT.mark(); TT.rig(0.5); const x = Tools.check("Thieves' Tools", 1, true); TT.rig(null); return { x, log: TT.log(m) }; });
  ok(/Advantage: a proficient skill applies too/.test(r.log), 'a proficient skill that applies gives Advantage', r.log);
  r = await ev(() => {
    TT.fight(['Goblin Warrior'], 30); const m = TT.mark(); TT.rig(0.5);
    const a = Tools.check("Thieves' Tools", 1); const act = Battle.turn().action; const b = Tools.check("Thieves' Tools", 1); TT.rig(null);
    const ex = FX.extraActions().some(x => x.id === 'fx:Tools'); const cr = Tools.startPotion(); endCombat(); return { a: !!a, act, b, ex, cr, log: TT.log(m) };
  });
  ok(r.a && r.act === true, 'in a fight a tool check is the Utilize action', r);
  ok(r.b === null && /no action left/.test(r.log), 'with the action spent there is no second check', r.log);
  ok(r.ex, 'the 🧰 Tools button is among the character\'s actions', r.ex);
  ok(r.cr === null && /takes days/.test(r.log), 'no crafting in a fight', r.log);

  // ---------- crafting ----------
  await purse(100);
  r = await ev(() => {
    const m = TT.mark(); S.inventory = []; S.fx.crafts = [];
    const noProf = Tools.start('Longsword', "Smith's Tools");
    Tools.setProf("Smith's Tools", true);
    const noTool = Tools.start('Longsword', "Smith's Tools");
    S.inventory.push({ id: 'st', name: "Smith's Tools", qty: 1 });
    const wrong = Tools.start('Longbow', "Smith's Tools");
    const p = Tools.start('Longsword', "Smith's Tools"); const gp = ['gp', 'sp', 'cp'].map(c => +$(`cur-${c}`).value);
    const w1 = Tools.work(p.id); const mid = Tools.projects()[0] && Tools.projects()[0].done; const w2 = Tools.work(p.id);
    return { noTool, noProf, wrong, days: p.days, raw: p.raw, gp, mid, w2, sword: (S.inventory.find(i => i.name === 'Longsword') || {}).qty, left: Tools.projects().length, log: TT.log(m) };
  });
  ok(r.noTool === null && /needs Smith’s Tools in the Inventory/.test(r.log), 'crafting needs the tool in the Inventory', r.log);
  ok(r.noProf === null && /isn't proficient/.test(r.log), 'and proficiency with it', r.log);
  ok(r.wrong === null && /can't make Longbow/.test(r.log), "and the tool's own list", r.log);
  ok(r.raw === 750 && r.days === 2 && r.gp.join() === '92,5,0', 'a Longsword: raw materials 7 GP 5 SP (half of 15 GP), 2 days', r);
  ok(r.mid === 1 && r.w2 && r.sword === 1 && r.left === 0, 'after two days of work the Longsword is in the Inventory', r);
  r = await ev(() => {
    Tools.setProf("Woodcarver's Tools", true); S.inventory.push({ id: 'wt', name: "Woodcarver's Tools", qty: 1 });
    const p = Tools.start('Arrows', "Woodcarver's Tools"); Tools.work(p.id); return { days: p.days, raw: p.raw, arrows: (S.inventory.find(i => i.name === 'Arrows') || {}).qty };
  });
  ok(r.days === 1 && r.raw === 50 && r.arrows === 20, 'a bundle of 20 Arrows: 5 SP and 1 day', r);
  r = await ev(() => {
    const cora = P.members.find(m => m.id === TT.cora); cora.data.fx = cora.data.fx || {}; cora.data.fx.toolProfs = ['Smith’s Tools'];
    const p = Tools.start('Chain Mail', "Smith's Tools"); const days = p.days; const hs = Tools.helpersFor(p);
    for (let k = 0; k < 4; k++) Tools.work(p.id, true);
    const done = Tools.projects().find(x => x.id === p.id); cora.data.fx.toolProfs = []; const none = Tools.helpersFor({ kind: 'item', tool: "Smith’s Tools" });
    return { days, hs, left: done ? done.done : 'finished', chain: (S.inventory.find(i => i.name === 'Chain Mail') || {}).qty, none };
  });
  ok(r.days === 8 && r.hs.join() === 'Cora' && r.left === 'finished' && r.chain === 1, 'with a proficient companion helping, 8 days of Chain Mail take 4', r);
  ok(r.none.length === 0, 'a companion without the proficiency cannot help', r.none);
  r = await ev(() => { const m = TT.mark(); const p = Tools.start('Plate Armor', "Smith's Tools"); return { p, log: TT.log(m) }; });
  ok(r.p === null && /can't afford/.test(r.log), "raw materials the purse can't cover stop it", r.log);
  r = await ev(() => { const p = Tools.start('Shield', "Smith's Tools") || Tools.start('Mace', "Smith's Tools"); const m = TT.mark(); const ok1 = Tools.abandon(p.id); return { ok1, left: Tools.projects().length, log: TT.log(m) }; });
  ok(r.ok1 && r.left === 0 && /materials are spent/.test(r.log), 'a project can be abandoned', r);

  // ---------- potions and scrolls ----------
  await purse(300);
  r = await ev(() => {
    const m = TT.mark(); const no = Tools.startPotion();
    Tools.setProf('Herbalism Kit', true); const noKit = Tools.startPotion(); S.inventory.push({ id: 'hk', name: 'Herbalism Kit', qty: 1 });
    const p = Tools.startPotion(); const gp = +$('cur-gp').value; Tools.work(p.id);
    return { no, noKit, days: p.days, gp, pot: (S.inventory.find(i => i.name === 'Potion of Healing') || {}).qty, log: TT.log(m) };
  });
  ok(r.no === null && r.noKit === null && /takes proficiency with the Herbalism Kit/.test(r.log), 'brewing needs the Herbalism Kit proficiency and the kit', r.log);
  ok(r.days === 1 && r.gp === 275 && r.pot === 1, 'a Potion of Healing: 25 GP and 1 day', r);
  r = await ev(() => {
    const m = TT.mark(); S.skills.arcana = false; Tools.setProf("Calligrapher's Supplies", false);
    $('spellAbility').value = 'wis'; S.spells = [{ id: 501, name: 'Cure Wounds', level: '1' }, { id: 502, name: 'Revivify', level: '3' }, { id: 503, name: 'Bless', level: '1', prepared: false }];
    const no = Tools.startScroll('Cure Wounds'); S.skills.arcana = true;
    const unprep = Tools.startScroll('Bless');
    const p = Tools.startScroll('Cure Wounds'); const gp = +$('cur-gp').value; Tools.work(p.id);
    const item = S.inventory.find(i => i.name === 'Spell Scroll: Cure Wounds');
    return { no, unprep, days: p.days, gp, item, nums: item ? Scrolls.numbersFor(item, 1) : null, listed: Scrolls.list().some(d => d.item === item), log: TT.log(m) };
  });
  ok(r.no === null && /Arcana or with Calligrapher/.test(r.log), 'scribing needs Arcana or Calligrapher\'s Supplies', r.log);
  ok(r.unprep === null && /has prepared/.test(r.log), 'and the spell prepared', r.log);
  ok(r.days === 1 && r.gp === 250, 'a level 1 scroll: 25 GP and 1 day', r);
  ok(r.item && r.item.dc === 11 && r.item.atk === 3 && r.nums.dc === 11 && r.nums.atk === 3, "the scroll keeps the scribe's save DC 11 and attack +3 (WIS 10, PB +3)", r.nums);
  r = await ev(() => {
    const m = TT.mark(); S.inventory.push({ id: 'dia', name: 'Diamond (300 GP)', qty: 1 });
    $('cur-gp').value = 200; const p = Tools.startScroll('Revivify'); const gp = +$('cur-gp').value;
    for (let k = 0; k < 4; k++) Tools.work(p.id); const mid = (Tools.projects().find(x => x.id === p.id) || {}).done;
    const dia1 = !!S.inventory.find(i => i.id === 'dia'); Tools.work(p.id);
    return { days: p.days, gp, mid, dia1, dia2: !!S.inventory.find(i => i.id === 'dia' && i.qty > 0), scroll: !!S.inventory.find(i => i.name === 'Spell Scroll: Revivify'), log: TT.log(m) };
  });
  ok(r.days === 5 && r.gp === 50 && r.mid === 4, 'a level 3 scroll: 150 GP and 5 days', r);
  ok(r.dia1 && !r.dia2 && r.scroll, "Revivify's diamond is used up only when the scroll is finished", r);

  // ---------- the window and saving ----------
  r = await ev(async () => {
    showTab('character'); renderInventory(); const btn = document.querySelector('#gearLoad .tools-btn');
    const p = Tools.start('Mace', "Smith's Tools");
    const tabs = {}; for (const t of ['check', 'craft', 'work', 'prof']) { Tools.open(t); await settled(); tabs[t] = $('modalContent').textContent.length; }
    Tools.open('craft'); const starts = document.querySelectorAll('#modalContent [data-craft]').length;
    Tools.open('work'); const workBtn = document.querySelector('#modalContent [data-work]'); workBtn.click(); await settled(); closeModal();
    const saved = gatherCharData({ log: false }).fx; return { btn: !!btn, tabs, starts, mace: (S.inventory.find(i => i.name === 'Mace') || {}).qty, profs: saved.toolProfs, crafts: Array.isArray(saved.crafts) };
  });
  ok(r.btn, 'a 🧰 Tools button sits next to the Shop', r.btn);
  ok(Object.values(r.tabs).every(n => n > 40), 'the four tabs draw', r.tabs);
  ok(r.starts > 10 && r.mace === 1, 'the window lists what can be made and works on a project', r);
  ok(r.profs && r.profs.includes('Smith’s Tools') && r.crafts, 'proficiencies and projects are saved with the character', r);

  ok(!errs.length, 'no page errors', errs.slice(0, 3));
  console.log(fails ? `${fails} FAILED of ${n}` : `ALL PASS (${n})`);
  await b.close(); process.exit(fails ? 1 : 0);
})();
