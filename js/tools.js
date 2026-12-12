// =====================================================================
// TOOLS AND CRAFTING (gap analysis nice-to-have, PHB chapter 6 "Tools" and "Crafting Equipment").
// The 🧰 Tools button (next to the 🛒 Shop under the Inventory, and among a character's buttons) opens one window:
//   - Proficiency: which tools the character is proficient with. Until you tick them yourself, they are read from the
//     background (Criminal: Thieves' Tools), the class (Rogue: Thieves' Tools, Druid: Herbalism Kit; a pack class's
//     "Tool Proficiency" choice, such as the Thaumaturge's one tool) and tool names
//     written in the Notes box. Generic grants ("one kind of Artisan's Tools", Bard instruments) are yours to tick.
//   - Checks: each tool's Utilize uses with their DC. The check is d20 + the tool's ability modifier, + Proficiency Bonus
//     when proficient (Jack of All Trades adds half otherwise), with Advantage when a skill you are proficient in applies
//     too (tick the box). Reliable Talent, Bless/Guidance, Exhaustion and conditions apply as for any check.
//     In a fight it is the Utilize action.
//   - Crafting: a tool you are proficient with and carry makes the items its entry lists. Raw materials cost half the
//     price (paid from the purse when you start); it takes a day of 8 hours per 10 GP of price (at least 1 day). A
//     proficient party member can help: each day of work then counts twice. A Potion of Healing takes a Herbalism Kit,
//     25 GP and 1 day. A Spell Scroll takes Arcana or Calligrapher's Supplies, the spell prepared, and the Spell Scroll
//     Costs table; a costly Material component the spell consumes is used up when the scroll is finished
//     (js/components.js). The scroll keeps the scribe's spell save DC and attack bonus (js/scrolls.js reads them).
//   - Projects: unfinished work, one "Work a day" at a time. The days need not be consecutive.
//   - Magic items (DMG 2024 "Crafting Magic Items"): Arcana proficiency and a tool for the item's category (armor and shields:
//     Leatherworker's, Smith's or Weaver's Tools; weapons and ammunition: Leatherworker's, Smith's or Woodcarver's Tools;
//     potions: Alchemist's Supplies or Herbalism Kit; rings: Jeweler's Tools; rods, staffs, wands: Woodcarver's Tools;
//     Wondrous Items: Tinker's Tools or the base item's Artisan's Tools). Time and cost by rarity: Common 5 days, 50 GP;
//     Uncommon 10, 200; Rare 50, 2,000; Very Rare 125, 20,000; Legendary 250, 100,000; a consumable (potion, ammunition) half.
//     A weapon, armor, shield or ammunition needs its base item: one carried is used up, otherwise its price is paid.
//     A spell the item casts (read from its text) has to be prepared on every day of work. +1 to +3 weapons, armor, shields and
//     ammunition are offered too. A helper needs Arcana and the same tool.
//   - Crafter feat: 20% off nonmagical gear bought in the 🛒 Shop (js/gear.js); Fast Crafting once after each Long Rest: one
//     piece of gear from its table, which falls apart at the end of the next Long Rest (can't be sold).
//   - Spellbook tab (a Wizard): copying spells, preparing from the book and a backup copy (js/scrolls.js).
// Not covered: materials' availability in a settlement (the DM's call), tool checks for party members other than the one on
// screen.
//   Tools.LIST                    [{ name, ability, use: [[what, dc]], craft: [catalogue names] }]
//   Tools.profs(data?)            catalogue names of the tools the character is proficient with
//   Tools.check(tool, k, adv)     rolls use k of the tool (k may be a DC number); returns { total, dc, ok } or null
//   Tools.craftable(tool)         catalogue items the tool makes
//   Tools.start(item, tool, qty)  pays the raw materials and opens a project; Tools.startPotion(), Tools.startScroll(spell)
//   Tools.work(projectId, help)   one day of work; finishes the item when the days are done
//   Tools.open(tab)               the window
// =====================================================================
(function () {
  if (!window.Gear) return;
  const T = window.Tools = {};
  const norm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  const g = n => { const it = Gear.find(n); return it ? it.name : null; };
  const who = () => $('charName').value || 'You';
  const ABN = { str: 'Strength', dex: 'Dexterity', con: 'Constitution', int: 'Intelligence', wis: 'Wisdom', cha: 'Charisma' };
  const FOCI = { arcane: /\(Arcane Focus\)$/, druidic: /\(Druidic Focus\)$/, holy: /\(Holy Symbol\)$/ };
  const all = re => Gear.LIST.filter(x => re.test(x.name)).map(x => x.name);
  const WF = () => window.SRDEngine && SRDEngine.features && SRDEngine.features.WEAPONS || {};
  const weapons = test => Gear.LIST.filter(x => x.kind === 'weapon' && WF()[x.name] && test(WF()[x.name], x.name)).map(x => x.name);
  const armors = test => (window.Armor && Armor.LIST ? Armor.LIST : []).filter(test).map(a => g(a.name)).filter(Boolean);
  const names = list => list.map(n => g(n)).filter(Boolean);
  // PHB 2024 chapter 6 (pp. 220-221)
  const DEF = [
    ["Alchemist's Supplies", 'int', [['Identify a substance', 15], ['Start a fire', 15]], () => names(['Acid', "Alchemist's Fire", 'Component Pouch', 'Oil', 'Paper', 'Perfume'])],
    ["Brewer's Supplies", 'int', [['Detect poisoned drink', 15], ['Identify alcohol', 10]], () => names(['Antitoxin'])],
    ["Calligrapher's Supplies", 'dex', [['Write text with impressive flourishes that guard against forgery', 15]], () => names(['Ink'])],
    ["Carpenter's Tools", 'str', [['Seal or pry open a door or container', 20]], () => names(['Club', 'Greatclub', 'Quarterstaff', 'Barrel', 'Chest', 'Ladder', 'Pole', 'Portable Ram', 'Torch'])],
    ["Cartographer's Tools", 'wis', [['Draft a map of a small area', 15]], () => names(['Map'])],
    ["Cobbler's Tools", 'dex', [["Modify footwear to give Advantage on the wearer's next Dexterity (Acrobatics) check", 10]], () => names(["Climber's Kit"])],
    ["Cook's Utensils", 'wis', [["Improve food's flavor", 10], ['Detect spoiled or poisoned food', 15]], () => names(['Rations'])],
    ["Glassblower's Tools", 'int', [['Discern what a glass object held in the past 24 hours', 15]], () => names(['Glass Bottle', 'Magnifying Glass', 'Spyglass', 'Vial'])],
    ["Jeweler's Tools", 'int', [["Discern a gem's value", 15]], () => all(FOCI.arcane).concat(all(FOCI.holy))],
    ["Leatherworker's Tools", 'dex', [['Add a design to a leather item', 10]], () => names(['Sling', 'Whip', 'Hide Armor', 'Leather Armor', 'Studded Leather Armor', 'Backpack', 'Crossbow Bolt Case', 'Map or Scroll Case', 'Parchment', 'Pouch', 'Quiver', 'Waterskin'])],
    ["Mason's Tools", 'str', [['Chisel a symbol or hole in stone', 10]], () => names(['Block and Tackle'])],
    ["Painter's Supplies", 'wis', [["Paint a recognizable image of something you've seen", 10]], () => all(FOCI.druidic).concat(all(FOCI.holy))],
    ["Potter's Tools", 'int', [['Discern what a ceramic object held in the past 24 hours', 15]], () => names(['Jug', 'Lamp'])],
    ["Smith's Tools", 'str', [['Pry open a door or container', 20]], () => weapons((w, n) => w.range === 'melee' && !['Club', 'Greatclub', 'Quarterstaff', 'Whip'].includes(n))
      .concat(armors(a => (a.cat === 'medium' && !/hide/i.test(a.name)) || a.cat === 'heavy'), names(['Ball Bearings', 'Bucket', 'Caltrops', 'Chain', 'Crowbar', 'Firearm Bullets', 'Grappling Hook', 'Iron Pot', 'Iron Spikes', 'Sling Bullets']))],
    ["Tinker's Tools", 'dex', [['Assemble a Tiny item composed of scrap, which falls apart in 1 minute', 20]], () => names(['Musket', 'Pistol', 'Bell', 'Bullseye Lantern', 'Flask', 'Hooded Lantern', 'Hunting Trap', 'Lock', 'Manacles', 'Mirror', 'Shovel', 'Signal Whistle', 'Tinderbox'])],
    ["Weaver's Tools", 'dex', [['Mend a tear in clothing', 10], ['Sew a Tiny design', 10]], () => names(['Padded Armor', 'Basket', 'Bedroll', 'Blanket', 'Fine Clothes', 'Net', 'Robe', 'Rope', 'Sack', 'String', 'Tent', "Traveler's Clothes"])],
    ["Woodcarver's Tools", 'dex', [['Carve a pattern in wood', 10]], () => names(['Club', 'Greatclub', 'Quarterstaff']).concat(weapons((w, n) => w.range === 'ranged' && !['Pistol', 'Musket', 'Sling'].includes(n)), all(FOCI.arcane), names(['Arrows', 'Bolts']), all(FOCI.druidic), names(['Ink Pen', 'Needles']))],
    ['Disguise Kit', 'cha', [['Apply makeup', 10]], () => names(['Costume'])],
    ['Forgery Kit', 'dex', [["Mimic 10 or fewer words of someone else's handwriting", 15], ['Duplicate a wax seal', 20]], () => []],
    ['Herbalism Kit', 'int', [['Identify a plant', 10]], () => names(['Antitoxin', 'Candle', "Healer's Kit"])],
    ["Navigator's Tools", 'wis', [['Plot a course', 10], ['Determine position by stargazing', 15]], () => []],
    ["Poisoner's Kit", 'int', [['Detect a poisoned object', 10]], () => names(['Basic Poison'])],
    ["Thieves' Tools", 'dex', [['Pick a lock', 15], ['Disarm a trap', 15]], () => []],
  ];
  const GAMING = ['Dice Set', 'Dragonchess Set', 'Playing Cards', 'Three-Dragon Ante Set'], MUSIC = ['Bagpipes', 'Drum', 'Dulcimer', 'Flute', 'Horn', 'Lute', 'Lyre', 'Pan Flute', 'Shawm', 'Viol'];
  T.LIST = DEF.map(([n, ability, use, craft]) => ({ name: g(n) || n, ability, use, craftFn: craft, group: DEF.indexOf(DEF.find(x => x[0] === n)) < 17 ? "Artisan's Tools" : 'Other tools' }))
    .concat(GAMING.map(n => ({ name: g(n) || n, ability: 'wis', use: [['Discern whether someone is cheating', 10], ['Win the game', 20]], craftFn: () => [], group: 'Gaming sets' })))
    .concat(MUSIC.map(n => ({ name: g(n) || n, ability: 'cha', use: [['Play a known tune', 10], ['Improvise a song', 15]], craftFn: () => [], group: 'Musical instruments' })));
  const BY = new Map(T.LIST.map(t => [norm(t.name), t]));
  T.tool = name => { const n = g(name); return (n && BY.get(norm(n))) || BY.get(norm(name)) || null; };
  const crafted = new Map();
  T.craftable = name => { const t = T.tool(name); if (!t) return []; if (!crafted.has(t.name)) crafted.set(t.name, [...new Set(t.craftFn())].map(n => Gear.LIST.find(x => x.name === n)).filter(Boolean)); return crafted.get(t.name); };

  // ---------- proficiency ----------
  const CLASS = { Rogue: ["Thieves' Tools"], Druid: ['Herbalism Kit'] };
  const isMe = d => !d || d === S;
  const fxOf = d => { if (isMe(d)) { if (!S.fx) S.fx = {}; return S.fx; } d.fx = d.fx || {}; return d.fx; };
  T.inferred = d => {
    const bg = isMe(d) ? (($('charBackground') || {}).value || '') : (d.bg || ''), cls = isMe(d) ? (($('charClass') || {}).value || '') : (d.className || ''), notes = norm(isMe(d) ? (($('charNotes') || {}).value || '') : (d.notes || ''));
    const out = new Set();
    const b = typeof BACKGROUNDS !== 'undefined' && BACKGROUNDS[bg]; if (b && b.tool) { const t = T.tool(b.tool); if (t) out.add(t.name); }
    (CLASS[cls] || []).forEach(n => { const t = T.tool(n); if (t) out.add(t.name); });
    // a class feature named "Tool Proficiency..." whose choice is a tool (a pack class: the Thaumaturge's "any one tool").
    // The pick is the feature's card, "Tool Proficiency (Lute)" (Sync Features), or its entry in the saved choices.
    const src = isMe(d) ? S : d, picks = (src.trackers || []).map(t => (String(t.name || '').match(/^Tool Proficienc[^(]*\((.+)\)$/) || [])[1]);
    Object.entries(src.choices || {}).forEach(([k, v]) => { if (/^Tool Proficienc/.test(k)) picks.push(...[].concat(v)); });
    picks.forEach(n => { const t = typeof n === 'string' && T.tool(n); if (t) out.add(t.name); });
    // multiclass: Rogue as a later class brings Thieves' Tools too (Druid's Herbalism Kit is a first-class proficiency only)
    const more = isMe(d) ? (window.MC && MC.multi() ? MC.classes().map(c => c.className) : []) : (Array.isArray(d.classes) ? d.classes.map(c => c && c.className) : []);
    if (more.includes('Rogue') && cls !== 'Rogue') { const t = T.tool("Thieves' Tools"); if (t) out.add(t.name); }
    if (notes) { const flat = notes.replace(/'/g, ''); T.LIST.forEach(t => { const k = norm(t.name).replace(/'/g, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (new RegExp(`(^|[^a-z])${k}([^a-z]|$)`).test(flat)) out.add(t.name); }); }      // whole words: "lute" is not in "absolute"
    return [...out];
  };
  T.profs = d => { const f = fxOf(d); return Array.isArray(f.toolProfs) ? f.toolProfs.slice() : T.inferred(d); };
  T.setProf = (name, on) => { const t = T.tool(name); if (!t) return; const cur = new Set(T.profs()); if (on) cur.add(t.name); else cur.delete(t.name); fxOf().toolProfs = [...cur]; if (typeof saveData === 'function') saveData(); };
  T.isProf = (name, d) => { const t = T.tool(name); return !!t && T.profs(d).some(n => norm(n) === norm(t.name)); };   // "Thieves' Tools" typed with a straight apostrophe counts too
  T.carries = (name, d) => { const t = T.tool(name); if (!t) return false; const inv = isMe(d) ? (S.inventory || []) : ((d || {}).inventory || []); return inv.some(i => (parseInt(i.qty) || 0) > 0 && Gear.find(i.name) && Gear.find(i.name).name === t.name); };
  const helpers = (test) => (typeof P !== 'undefined' ? P.members : []).filter(m => m.id !== P.activeId && m.data && test(m.data)).map(m => m.data.name || 'Companion');

  // ---------- checks ----------
  const inFight = () => S.combat && S.combat.active && window.Battle;
  const actionWhy = () => { if (!inFight()) return ''; const t = Battle.turn(); if (String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId)) return 'it is not your turn'; return t.action && !(t.extraActions > 0) ? 'no action left this turn' : ''; };
  const spendAction = () => { if (!inFight()) return; const t = Battle.turn(); if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; };
  T.check = (name, k, adv) => {
    const t = T.tool(name); if (!t) return null;
    const why = actionWhy(); if (why) { logMsg(`🚫 Can't use ${t.name}: ${why}.`); return null; }
    const use = typeof k === 'number' && !t.use[k] ? ['a check', k] : t.use[k || 0] || t.use[0], dc = use[1];
    const prof = T.isProf(t.name), ab = t.ability;
    const bonus = abilMod(ab) + (prof ? profBonus() : (typeof hasJack === 'function' && hasJack() ? Math.floor(profBonus() / 2) : 0));
    const reasons = advSources(`check_${ab}`); if (adv && prof) reasons.push('a proficient skill applies too');
    const r = d20Test('check', ab, { adv: reasons.length > 0, reasons });
    const ex = r.extra && r.extra.total ? r.extra : null; let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
    const fx = window.FX && !r.autoFail ? FX.adjustD20('check', r, total, { ability: ab, proficient: prof, dc }) : null;
    if (fx) { total = fx.total; r.notes.push(fx.note); }
    const ok = !r.autoFail && total >= dc;
    spendAction();
    logMsg(`🧰 **${who()}** ${verbFor(who(), 'uses')} ${t.name}: ${use[0]} (DC ${dc}). ${r.autoFail ? '**automatic failure**' : `d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**`}: **${ok ? 'success' : 'failure'}**.${prof ? '' : ' (not proficient)'}${inFight() ? ' (Utilize action)' : ''}` + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
    if (typeof saveData === 'function') saveData(); if (window.Battle && Battle.render && inFight()) Battle.render();
    return { total, dc, ok };
  };

  // ---------- crafting ----------
  const projects = () => { const f = fxOf(); f.crafts = f.crafts || []; return f.crafts; };
  T.projects = () => projects().slice();
  const refresh = () => { if (typeof renderInventory === 'function') renderInventory(); if (typeof saveData === 'function') saveData(); if (typeof renderPlay === 'function') renderPlay(); };
  const busy = () => inFight() ? 'crafting takes days, not a fight' : '';
  const addProject = p => { p.id = 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e4); p.done = 0; projects().push(p); refresh(); return p; };
  T.start = (itemName, toolName, qty) => {
    const it = Gear.LIST.find(x => x.name === itemName) || Gear.find(itemName), t = T.tool(toolName); qty = Math.max(1, parseInt(qty) || 1);
    const no = m => { logMsg(`🚫 ${m}`); return null; };
    if (busy()) return no(`Can't craft now: ${busy()}.`);
    if (!it || !t) return no(`${itemName || 'That'} can't be crafted with ${toolName || 'that'}.`);
    if (!T.craftable(t.name).some(x => x.name === it.name)) return no(`${t.name} can't make ${it.name}.`);
    if (!T.isProf(t.name)) return no(`${who()} ${verbFor(who(), "isn't")} proficient with ${t.name}.`);
    if (!T.carries(t.name)) return no(`${who()} ${verbFor(who(), 'needs')} ${t.name} in the Inventory to craft.`);
    const raw = Math.floor(it.cp * qty / 2), days = Math.max(1, Math.ceil(it.cp * qty / 1000));
    if (!Gear.pay(raw)) return no(`${who()} can't afford the raw materials for ${it.name} (${Gear.price(raw)}).`);
    const p = addProject({ kind: 'item', item: it.name, tool: t.name, qty, days, raw });
    logMsg(`🔨 **${who()}** ${verbFor(who(), 'starts')} crafting ${qty > 1 ? qty + ' × ' : ''}${it.per > 1 ? `${it.name} (${it.per})` : it.name} with ${t.name}: raw materials ${Gear.price(raw)} (half the price), ${days} day${days === 1 ? '' : 's'} of 8 hours' work.`);
    return p;
  };
  T.startPotion = () => {
    const no = m => { logMsg(`🚫 ${m}`); return null; };
    if (busy()) return no(`Can't brew now: ${busy()}.`);
    if (!T.isProf('Herbalism Kit')) return no(`Brewing a Potion of Healing takes proficiency with the Herbalism Kit.`);
    if (!T.carries('Herbalism Kit')) return no(`${who()} ${verbFor(who(), 'needs')} a Herbalism Kit in the Inventory to brew.`);
    if (!Gear.pay(2500)) return no(`${who()} can't afford the 25 GP of raw materials.`);
    const p = addProject({ kind: 'potion', item: 'Potion of Healing', tool: g('Herbalism Kit'), qty: 1, days: 1, raw: 2500 });
    logMsg(`⚗️ **${who()}** ${verbFor(who(), 'starts')} brewing a Potion of Healing: 25 GP of raw materials, 1 day of 8 hours' work.`);
    return p;
  };
  const SCROLL = { 0: [1, 15], 1: [1, 25], 2: [3, 100], 3: [5, 150], 4: [10, 1000], 5: [25, 1500], 6: [40, 10000], 7: [50, 12500], 8: [60, 15000], 9: [120, 50000] };    // PHB Spell Scroll Costs
  T.scrollCost = lvl => { const r = SCROLL[Math.max(0, Math.min(9, parseInt(lvl) || 0))]; return { days: r[0], gp: r[1] }; };
  const levelOf = s => s.level === 'C' ? 0 : parseInt(s.level) || 0;
  const scribe = d => isMe(d) ? (!!(S.skills || {}).arcana || T.isProf("Calligrapher's Supplies")) : (!!((d || {}).skills || {}).arcana || T.isProf("Calligrapher's Supplies", d));
  const prepared = name => (S.spells || []).find(s => norm(s.name) === norm(name) && s.prepared !== false && s.scroll === undefined && !s.fromScroll);
  T.scribable = () => scribe() && $('spellAbility').value ? (S.spells || []).filter(s => s.prepared !== false && s.scroll === undefined && !s.fromScroll && s.name) : [];
  const dcAtk = () => { const ab = $('spellAbility').value; const atk = profBonus() + abilMod(ab); return { dc: 8 + atk, atk }; };
  T.startScroll = spellName => {
    const no = m => { logMsg(`🚫 ${m}`); return null; };
    if (busy()) return no(`Can't scribe now: ${busy()}.`);
    if (!scribe()) return no(`Scribing a scroll takes proficiency in Arcana or with Calligrapher's Supplies.`);
    if (!$('spellAbility').value) return no(`Pick a spellcasting ability on the Spells page (🧝 Character tab) first.`);
    const s = prepared(spellName); if (!s) return no(`${spellName} has to be a spell ${who()} ${verbFor(who(), 'has')} prepared.`);
    const lvl = levelOf(s), c = T.scrollCost(lvl);
    if (!Gear.pay(c.gp * 100)) return no(`${who()} can't afford the ${c.gp.toLocaleString('en-US')} GP a level ${lvl} scroll costs.`);
    const p = addProject({ kind: 'scroll', item: `Spell Scroll: ${s.name}`, spell: s.name, level: lvl, qty: 1, days: c.days, raw: c.gp * 100 });
    logMsg(`✒️ **${who()}** ${verbFor(who(), 'starts')} scribing a scroll of ${s.name} (${lvl ? 'level ' + lvl : 'cantrip'}): ${c.gp.toLocaleString('en-US')} GP, ${c.days} day${c.days === 1 ? '' : 's'} of 8 hours' work with the spell prepared each day.`);
    return p;
  };
  // ---------- magic items (DMG 2024 "Crafting Magic Items") ----------
  // Arcana proficiency, a tool for the item's category, the rarity's time and cost (half for a consumable other than a Spell
  // Scroll), the base item (a carried one is used up, otherwise bought at its price) and every spell it casts prepared on each
  // day of work. A helper needs Arcana and the same tool; each day then counts twice.
  const MAGIC_COST = { common: [5, 50], uncommon: [10, 200], rare: [50, 2000], 'very rare': [125, 20000], legendary: [250, 100000] };
  const MAGIC_TOOLS = { armor: ["Leatherworker's Tools", "Smith's Tools", "Weaver's Tools"], shield: ["Leatherworker's Tools", "Smith's Tools", "Weaver's Tools"],
    weapon: ["Leatherworker's Tools", "Smith's Tools", "Woodcarver's Tools"], ammunition: ["Leatherworker's Tools", "Smith's Tools", "Woodcarver's Tools"],
    potion: ["Alchemist's Supplies", 'Herbalism Kit'], ring: ["Jeweler's Tools"], rod: ["Woodcarver's Tools"], staff: ["Woodcarver's Tools"], wand: ["Woodcarver's Tools"] };
  // a Wondrous Item: Tinker's Tools, or the tool that makes its base item (any Artisan's Tools)
  const magicTools = def => (def.type === 'wondrous' ? T.LIST.filter(t => t.group === "Artisan's Tools").map(t => t.name).sort((a, b) => (/^Tinker/.test(b) ? 1 : 0) - (/^Tinker/.test(a) ? 1 : 0)) : (MAGIC_TOOLS[def.type] || []).map(n => g(n) || n));
  // +1/+2/+3 weapons, armor, shields and ammunition (the app reads them by name: "+1 Longsword")
  const PLUS = [['weapon', ['uncommon', 'rare', 'very rare']], ['armor', ['rare', 'very rare', 'legendary']], ['shield', ['uncommon', 'rare', 'very rare']], ['ammunition', ['uncommon', 'rare', 'very rare']]]
    .flatMap(([type, r]) => r.map((rarity, i) => {
      const n = i + 1, label = type === 'ammunition' ? 'Ammunition' : type.charAt(0).toUpperCase() + type.slice(1), eg = { weapon: 'Longsword', armor: 'Chain Mail', shield: 'Shield', ammunition: 'Arrow' }[type];
      return { id: `plus-${type}-${n}`, name: `+${n} ${label}`, type, rarity, plus: n, text: `+${n} to ${type === 'armor' || type === 'shield' ? 'AC' : 'attack and damage rolls'}. The finished item is named after its base, such as +${n} ${eg}.` };
    }));
  T.magicItems = () => Object.entries((window.SRDEngine && SRDEngine.ITEMS) || {}).map(([id, x]) => Object.assign({ id }, x))
    .filter(x => MAGIC_COST[String(x.rarity || '').toLowerCase()] && (MAGIC_TOOLS[x.type] || x.type === 'wondrous')).concat(PLUS).sort((a, b) => a.name.localeCompare(b.name));
  const magicDef = id => T.magicItems().find(x => x.id === id || x.name === id) || null;
  const consumable = def => def.type === 'potion' || def.type === 'ammunition' || !!(def.use && def.use.consumable);
  T.magicCost = def => { const c = MAGIC_COST[String(def.rarity).toLowerCase()]; if (!c) return null; return consumable(def) ? { days: Math.ceil(c[0] / 2), gp: c[1] / 2 } : { days: c[0], gp: c[1] }; };
  // the base item: weapons, armor, shields and ammunition from the catalogue
  const BASE_KIND = { weapon: x => x.kind === 'weapon', armor: x => x.kind === 'armor' && x.name !== 'Shield', shield: x => x.name === 'Shield', ammunition: x => x.kind === 'ammo' };
  T.magicBases = def => BASE_KIND[def.type] ? Gear.LIST.filter(BASE_KIND[def.type]).map(x => x.name) : [];
  const defaultBase = def => { const b = def.weapon && def.weapon.base && g(def.weapon.base); return b && T.magicBases(def).includes(b) ? b : null; };
  // the spells the item casts, read from its text ("cast Magic Missile")
  T.magicSpells = def => {
    const out = [], re = /\b[Cc]asts?\s+(?:the\s+)?([A-Z][\w'’-]*(?:\s+(?:of|the|and|from|with|[A-Z][\w'’-]*))*)/g; let m;
    while ((m = re.exec(def.text || ''))) {
      const words = m[1].split(/\s+/);
      for (let n = words.length; n > 0; n--) { const s = (() => { try { return SRDEngine.findSpell(words.slice(0, n).join(' ')); } catch (e) { return null; } })(); if (s && norm(s.name) === norm(words.slice(0, n).join(' '))) { if (!out.includes(s.name)) out.push(s.name); break; } }
    }
    return out;
  };
  const arcana = d => isMe(d) ? !!(S.skills || {}).arcana : !!((d || {}).skills || {}).arcana;
  const knowsAll = list => list.filter(n => !prepared(n));
  T.unprepared = def => knowsAll(T.magicSpells(def));      // js/bastion.js: a facility's crafter needs them prepared too
  T.startMagic = (id, toolName, baseName) => {
    const no = m => { logMsg(`🚫 ${m}`); return null; };
    const def = magicDef(id); if (!def) return no(`${id || 'That'} is not a magic item the app knows.`);
    if (busy()) return no(`Can't craft now: ${busy()}.`);
    if (!arcana()) return no(`Crafting a magic item takes proficiency in Arcana.`);
    const t = T.tool(toolName); if (!t || !magicTools(def).includes(t.name)) return no(`${def.name} is made with ${magicTools(def).join(' or ')}.`);
    if (!T.isProf(t.name)) return no(`${who()} ${verbFor(who(), "isn't")} proficient with ${t.name}.`);
    if (!T.carries(t.name)) return no(`${who()} ${verbFor(who(), 'needs')} ${t.name} in the Inventory to craft.`);
    const bases = T.magicBases(def), base = bases.length ? (bases.includes(baseName) ? baseName : defaultBase(def)) : null;
    if (bases.length && !base) return no(`Choose the base ${def.type === 'ammunition' ? 'ammunition' : def.type} for ${def.name}.`);
    const missing = knowsAll(T.magicSpells(def)); if (missing.length) return no(`${def.name} casts ${missing.join(', ')}: ${who()} ${verbFor(who(), 'needs')} ${missing.length > 1 ? 'them' : 'it'} prepared every day of the work.`);
    const c = T.magicCost(def); let cost = c.gp * 100, baseLine = null, baseNote = '';
    if (base) {
      const bi = Gear.LIST.find(x => x.name === base);
      baseLine = (S.inventory || []).find(i => !i.fast && !i.dc && (parseInt(i.qty) || 0) > 0 && norm(i.name) === norm(base)) || null;
      if (!baseLine) { const each = Math.ceil(bi.cp / (bi.per || 1)); cost += each; baseNote = `, plus ${Gear.price(each)} for the ${base}`; } else baseNote = `, using a ${base} from the Inventory`;
    }
    if (!Gear.pay(cost)) return no(`${who()} can't afford ${def.name}: ${c.gp.toLocaleString('en-US')} GP${baseNote}.`);
    if (baseLine) { baseLine.qty = (parseInt(baseLine.qty) || 0) - 1; if (baseLine.qty <= 0) S.inventory = S.inventory.filter(i => i !== baseLine); }
    const item = def.plus ? `+${def.plus} ${def.type === 'ammunition' ? base.replace(/s$/, '') : base}` : def.name;
    const p = addProject({ kind: 'magic', item, tool: t.name, qty: 1, days: c.days, raw: cost, spells: T.magicSpells(def), base });
    logMsg(`✨ **${who()}** ${verbFor(who(), 'starts')} crafting **${item}** (${def.rarity}) with ${t.name}: ${c.gp.toLocaleString('en-US')} GP${baseNote}, ${c.days} day${c.days === 1 ? '' : 's'} of 8 hours' work${p.spells.length ? `, with ${p.spells.join(', ')} prepared each day` : ''}.`);
    return p;
  };
  // ---------- the Crafter feat's Fast Crafting (PHB 2024) ----------
  // After a Long Rest: one piece of gear from the table, with its Artisan's Tools carried and proficient. It falls apart at the
  // end of the next Long Rest (the line is marked fast; it can't be sold, and nothing else is stacked onto it).
  const FAST = { "Carpenter's Tools": ['Ladder', 'Torch'], "Leatherworker's Tools": ['Case, Crossbow Bolt', 'Case, Map or Scroll', 'Pouch'], "Mason's Tools": ['Block and Tackle'],
    "Potter's Tools": ['Jug', 'Lamp'], "Smith's Tools": ['Ball Bearings', 'Bucket', 'Caltrops', 'Grappling Hook', 'Pot, Iron'], "Tinker's Tools": ['Bell', 'Shovel', 'Tinderbox'],
    "Weaver's Tools": ['Basket', 'Rope', 'Net', 'Tent'], "Woodcarver's Tools": ['Club', 'Greatclub', 'Quarterstaff'] };
  const crafter = () => !!(window.Feats && Feats.has('Crafter'));
  T.fastList = () => Object.entries(FAST).map(([tool, items]) => ({ tool: g(tool) || tool, items: items.map(n => g(n)).filter(Boolean) }));
  T.fastWhy = () => !crafter() ? `${who()} ${verbFor(who(), "doesn't")} have the Crafter feat` : busy() ? busy() : (fxOf().fastCraft ? 'Fast Crafting is used until the next Long Rest' : '');
  T.fastCraft = (itemName, toolName) => {
    const no = m => { logMsg(`🚫 ${m}`); return null; };
    const why = T.fastWhy(); if (why) return no(`Can't use Fast Crafting: ${why}.`);
    const t = T.tool(toolName), row = t && T.fastList().find(r => r.tool === t.name), it = row && Gear.LIST.find(x => x.name === itemName && row.items.includes(x.name));
    if (!it) return no(`${itemName || 'That'} is not on the Fast Crafting table for ${toolName || 'that tool'}.`);
    if (!T.isProf(t.name)) return no(`${who()} ${verbFor(who(), "isn't")} proficient with ${t.name}.`);
    if (!T.carries(t.name)) return no(`${who()} ${verbFor(who(), 'needs')} ${t.name} in the Inventory.`);
    const line = { id: newId(), name: it.name, qty: it.per || 1, fast: true };
    S.inventory.push(line); fxOf().fastCraft = true;
    logMsg(`🔨 **${who()}** ${verbFor(who(), 'uses')} Fast Crafting (Crafter) and ${verbFor(who(), 'makes')} ${it.per > 1 ? `${it.name} (${it.per})` : `a ${it.name}`} with ${t.name}. It falls apart at the end of the next Long Rest.${it.kind === 'weapon' ? ' To attack with it, add it on the Character tab.' : ''}`);
    refresh(); return line;
  };
  T.helpersFor = p => p.kind === 'scroll' ? helpers(d => scribe(d)) : p.kind === 'magic' ? helpers(d => arcana(d) && T.isProf(p.tool, d)) : helpers(d => T.isProf(p.tool, d));
  T.work = (id, help) => {
    const p = projects().find(x => x.id === id); if (!p) return false;
    const no = m => { logMsg(`🚫 ${m}`); return false; };
    if (busy()) return no(`Can't work on ${p.item} now: ${busy()}.`);
    if (p.kind === 'scroll') { if (!prepared(p.spell)) return no(`${who()} ${verbFor(who(), 'needs')} ${p.spell} prepared to work on the scroll.`); }
    else if (!T.carries(p.tool)) return no(`${who()} ${verbFor(who(), 'needs')} ${p.tool} in the Inventory to work on ${p.item}.`);
    if (p.kind === 'magic') { const missing = knowsAll(p.spells || []); if (missing.length) return no(`${who()} ${verbFor(who(), 'needs')} ${missing.join(', ')} prepared to work on ${p.item}.`); }
    const hs = help ? T.helpersFor(p) : [], step = hs.length ? 2 : 1;
    if (p.done + step >= p.days && !finish(p)) return false;
    p.done = Math.min(p.days, p.done + step);
    if (p.done < p.days) logMsg(`🔨 ${who()}${hs.length ? ` and ${hs[0]}` : ''} ${hs.length ? 'work' : verbFor(who(), 'works')} a day on ${p.item}: ${p.done} of ${p.days} days done.`);
    refresh(); return true;
  };
  function finish(p) {
    if (p.kind === 'scroll') {
      const info = (() => { try { return SRDEngine.findSpell(p.spell); } catch (e) { return null; } })();
      if (info && window.Components) { const c = Components.check(info, [{}]); if (c && c.no) { logMsg(`🚫 The scroll of ${p.spell} can't be finished: ${c.no}.`); return false; } if (c && c.pay) { const line = c.pay(); if (line) logMsg(line); } }
      const n = dcAtk(); S.inventory.push({ id: newId(), name: p.item, qty: 1, dc: n.dc, atk: n.atk });
      logMsg(`📜 **${who()}** ${verbFor(who(), 'finishes')} a scroll of ${p.spell} (save DC ${n.dc}, spell attack ${fmtMod(n.atk)}).`);
    } else {
      const it = Gear.LIST.find(x => x.name === p.item), qty = p.qty * ((it && it.per) || 1);
      const line = (S.inventory || []).find(i => !i.dc && !i.fast && norm(i.name) === norm(p.item));
      if (line) line.qty = (parseInt(line.qty) || 0) + qty; else S.inventory.push({ id: newId(), name: p.item, qty });
      logMsg(`${p.kind === 'potion' ? '⚗️' : p.kind === 'magic' ? '✨' : '🔨'} **${who()}** ${verbFor(who(), 'finishes')} ${qty > 1 ? qty + ' × ' : ''}${p.item}.${(it && it.kind === 'weapon') || (p.kind === 'magic' && p.base && Gear.LIST.some(x => x.name === p.base && x.kind === 'weapon')) ? ' To attack with it, add it on the Character tab.' : ''}`);
    }
    S.fx.crafts = projects().filter(x => x !== p);
    return true;
  }
  T.abandon = id => { const p = projects().find(x => x.id === id); if (!p) return false; S.fx.crafts = projects().filter(x => x !== p); logMsg(`🗑️ ${who()} ${verbFor(who(), 'abandons')} ${p.item}; the materials are spent.`); refresh(); return true; };

  // ---------- the window ----------
  T.open = (tab, sel) => {
    tab = tab || 'check'; const profs = T.profs(), tabs = [['check', 'Checks'], ['craft', 'Craft'], ['work', `Projects${projects().length ? ' (' + projects().length + ')' : ''}`], ['prof', 'Proficiency']].concat(window.Scrolls && Scrolls.wizard && Scrolls.wizard() ? [['book', 'Spellbook']] : []);
    let body = '';
    if (tab === 'prof') {
      const set = Array.isArray(fxOf().toolProfs);
      const groups = [...new Set(T.LIST.map(t => t.group))];
      body = `<p class="muted tiny">${set ? 'Ticked by you.' : 'Read from the background, the class and the Notes box until you tick them yourself.'} Generic grants (one kind of Artisan's Tools, a Bard's three instruments, the Crafter or Musician feat) are yours to tick.</p>` +
        groups.map(gr => `<div class="tiny" style="margin-top:6px"><strong>${esc(gr)}</strong></div><div style="display:flex;flex-wrap:wrap;gap:4px 12px">${T.LIST.filter(t => t.group === gr).map(t => `<label class="tiny"><input type="checkbox" data-prof="${esc(t.name)}"${profs.includes(t.name) ? ' checked' : ''}> ${esc(t.name)}</label>`).join('')}</div>`).join('');
    } else if (tab === 'check') {
      const list = T.LIST.filter(t => profs.includes(t.name) || T.carries(t.name));
      body = `<label class="tiny"><input type="checkbox" id="toolAdv"> A skill ${esc(who())} ${verbFor(who(), 'is')} proficient in applies too (Advantage)</label>` + (list.length ? list.map(t => `<div class="tracker-item" style="flex-wrap:wrap"><span style="flex:1 1 100%"><strong>${esc(t.name)}</strong> <span class="tiny muted">${ABN[t.ability]}${profs.includes(t.name) ? ` · proficient ${fmtMod(abilMod(t.ability) + profBonus())}` : ` · not proficient ${fmtMod(abilMod(t.ability))}`}${T.carries(t.name) ? '' : ' · not in the Inventory'}</span></span>${t.use.map((u, k) => `<button class="mini-btn" data-use="${esc(t.name)}" data-k="${k}">${esc(u[0])} (DC ${u[1]})</button>`).join('')}</div>`).join('')
        : '<p class="muted">No tool proficiencies and no tools in the Inventory. Tick proficiencies on the Proficiency tab, or buy tools in the 🛒 Shop.</p>');
    } else if (tab === 'craft') {
      const mine = T.LIST.filter(t => profs.includes(t.name) && T.craftable(t.name).length);
      const cur = sel && mine.find(t => t.name === sel) ? sel : (mine[0] || {}).name;
      body = (mine.length ? `<div class="inline-group" style="margin-bottom:6px;flex-wrap:wrap">${mine.map(t => `<button class="mini-btn${t.name === cur ? '' : ' ghost'}" data-tool="${esc(t.name)}">${esc(t.name)}${T.carries(t.name) ? '' : ' ⚠️'}</button>`).join('')}</div>` +
        (cur && !T.carries(cur) ? `<p class="tiny" style="color:#dc2626">${esc(cur)} is not in the Inventory.</p>` : '') +
        `<div style="max-height:40vh;overflow:auto">${T.craftable(cur).map(it => { const raw = Math.floor(it.cp / 2), days = Math.max(1, Math.ceil(it.cp / 1000)); return `<div class="tracker-item"><span style="flex:2">${esc(it.per > 1 ? `${it.name} (${it.per})` : it.name)}</span><span class="tiny" style="flex:2;text-align:right">${G2(raw)} · ${days} day${days === 1 ? '' : 's'}</span><button class="mini-btn" data-craft="${esc(it.name)}" data-tool="${esc(cur)}">Start</button></div>`; }).join('')}</div>`
        : '<p class="muted">No Artisan\'s Tools proficiency that makes items.</p>') +
        `<div class="tiny" style="margin-top:8px"><strong>⚗️ Potion of Healing</strong> · Herbalism Kit, 25 GP, 1 day <button class="mini-btn" id="toolPotion"${T.isProf('Herbalism Kit') ? '' : ' disabled title="Needs proficiency with the Herbalism Kit"'}>Start</button></div>` +
        `<div class="tiny" style="margin-top:6px"><strong>✒️ Spell Scroll</strong> · Arcana or Calligrapher's Supplies, the spell prepared${scribe() ? `: <select id="toolScroll">${T.scribable().map(s => { const c = T.scrollCost(levelOf(s)); return `<option value="${esc(s.name)}">${esc(s.name)} (${c.gp.toLocaleString('en-US')} GP, ${c.days} day${c.days === 1 ? '' : 's'})</option>`; }).join('')}</select> <button class="mini-btn" id="toolScrollGo"${T.scribable().length ? '' : ' disabled'}>Start</button>` : ' (not proficient)'}</div>` + magicHTML() + fastHTML();
    } else if (tab === 'book') {
      body = window.Scrolls && Scrolls.bookHTML ? Scrolls.bookHTML() : '';
    } else {
      body = projects().length ? projects().map(p => { const hs = T.helpersFor(p); return `<div class="tracker-item" style="flex-wrap:wrap"><span style="flex:2">${esc(p.qty > 1 ? p.qty + ' × ' + p.item : p.item)} <span class="tiny muted">${p.done} of ${p.days} days${p.tool ? ' · ' + esc(p.tool) : ''}</span></span><button class="mini-btn" data-work="${esc(p.id)}">Work a day</button>${hs.length ? `<button class="mini-btn" data-work="${esc(p.id)}" data-help="1" title="Counts as two days">Work a day with ${esc(hs[0])}</button>` : ''}<button class="mini-btn ghost" data-drop="${esc(p.id)}" title="The materials are spent">Abandon</button></div>`; }).join('') : '<p class="muted">Nothing being made.</p>';
    }
    openModal('🧰 Tools and crafting', `<div class="inline-group" style="margin-bottom:6px">${tabs.map(([k, l]) => `<button class="mini-btn${k === tab ? '' : ' ghost'}" data-tab="${k}">${l}</button>`).join('')}<span class="muted tiny" style="margin-left:auto">${esc(who())}</span></div><div>${body}</div>`);
    const q = s => document.querySelectorAll(`#modalContent ${s}`);
    q('[data-tab]').forEach(b => { b.onclick = () => T.open(b.dataset.tab); });
    q('[data-prof]').forEach(b => { b.onchange = () => { T.setProf(b.dataset.prof, b.checked); T.open('prof'); }; });
    q('[data-use]').forEach(b => { b.onclick = () => { const adv = ($('toolAdv') || {}).checked; closeModal(); T.check(b.dataset.use, parseInt(b.dataset.k) || 0, adv); }; });
    q('[data-tool]:not([data-craft])').forEach(b => { b.onclick = () => T.open('craft', b.dataset.tool); });
    q('[data-craft]').forEach(b => { b.onclick = () => { if (T.start(b.dataset.craft, b.dataset.tool, 1)) T.open('work'); else T.open('craft', b.dataset.tool); }; });
    if ($('toolPotion')) $('toolPotion').onclick = () => { if (T.startPotion()) T.open('work'); };
    if ($('toolScrollGo')) $('toolScrollGo').onclick = () => { if (T.startScroll($('toolScroll').value)) T.open('work'); };
    if ($('toolMagic')) $('toolMagic').onchange = () => { magicSel = $('toolMagic').value; T.open('craft', sel); };
    if ($('toolMagicGo')) $('toolMagicGo').onclick = () => { if (T.startMagic(magicSel, ($('toolMagicTool') || {}).value, ($('toolMagicBase') || {}).value)) T.open('work'); else T.open('craft', sel); };
    q('[data-fast]').forEach(b => { b.onclick = () => { T.fastCraft(b.dataset.fast, b.dataset.ftool); T.open('craft', sel); }; });
    if (tab === 'book' && window.Scrolls && Scrolls.bindBook) Scrolls.bindBook(() => T.open('book'));
    q('[data-work]').forEach(b => { b.onclick = () => { T.work(b.dataset.work, !!b.dataset.help); T.open('work'); }; });
    q('[data-drop]').forEach(b => { b.onclick = () => { T.abandon(b.dataset.drop); T.open('work'); }; });
  };
  const G2 = cp => Gear.price(cp);
  let magicSel = '';
  function magicHTML() {
    const def = magicDef(magicSel), c = def && T.magicCost(def), tools = def ? magicTools(def) : [], bases = def ? T.magicBases(def) : [], spells = def ? T.magicSpells(def) : [];
    const mine = tools.filter(n => T.isProf(n)), why = !arcana() ? 'needs proficiency in Arcana' : !def ? '' : !mine.length ? `needs proficiency with ${tools.join(' or ')}` : !mine.some(n => T.carries(n)) ? `needs ${mine.join(' or ')} in the Inventory` : knowsAll(spells).length ? `needs ${knowsAll(spells).join(', ')} prepared` : '';
    return `<div class="tiny" style="margin-top:6px"><strong>✨ Magic item</strong> · Arcana and the item's tool. Common 5 days, 50 GP · Uncommon 10, 200 · Rare 50, 2,000 · Very Rare 125, 20,000 · Legendary 250, 100,000 (a consumable: half)<br>
      <select id="toolMagic" style="max-width:100%"><option value="">Choose an item…</option>${T.magicItems().map(x => `<option value="${esc(x.id)}"${def && x.id === def.id ? ' selected' : ''}>${esc(x.name)} (${esc(x.rarity)})</option>`).join('')}</select>
      ${def ? `<div style="margin-top:4px">${esc(def.text || '')}</div><div style="margin-top:4px">${c.gp.toLocaleString('en-US')} GP · ${c.days} day${c.days === 1 ? '' : 's'} · <select id="toolMagicTool">${(mine.length ? mine : tools).map(n => `<option>${esc(n)}</option>`).join('')}</select>${bases.length ? ` on <select id="toolMagicBase">${bases.map(n => `<option${n === defaultBase(def) ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select> (a carried one is used, or it is bought)` : ''}${spells.length ? ` · prepared each day: ${esc(spells.join(', '))}` : ''} <button class="mini-btn" id="toolMagicGo"${why ? ` disabled title="${esc(why)}"` : ''}>Start</button>${why ? ` <span class="muted">(${esc(why)})</span>` : ''}</div>` : ''}</div>`;
  }
  function fastHTML() {
    if (!crafter()) return '';
    const why = T.fastWhy(), rows = T.fastList().filter(r => T.isProf(r.tool));
    return `<div class="tiny" style="margin-top:6px"><strong>🔨 Fast Crafting</strong> (Crafter) · once after each Long Rest; it falls apart at the end of the next one${why ? ` <span class="muted">(${esc(why)})</span>` : ''}<br>${rows.length ? rows.map(r => `<span style="white-space:nowrap">${esc(r.tool)}${T.carries(r.tool) ? '' : ' ⚠️'}: ${r.items.map(n => `<button class="mini-btn" data-fast="${esc(n)}" data-ftool="${esc(r.tool)}"${why || !T.carries(r.tool) ? ' disabled' : ''}>${esc(n)}</button>`).join('')}</span>`).join(' ') : '<span class="muted">No proficiency with a tool on its table (tick it on the Proficiency tab).</span>'}</div>`;
  }

  // a button among the character's actions, and one next to the Shop
  T.extras = () => [{ id: 'fx:Tools', name: 'Tools and crafting', cost: 'free', own: true, icon: '🧰', text: 'Tool checks (the Utilize action in a fight), crafting, brewing Potions of Healing and scribing Spell Scrolls.', run: () => T.open('check') }];
  // Fast Crafting: what it made falls apart when the next Long Rest ends, and it can be used again
  wrap('takeLongRest', function (o, a) {
    const r = o.apply(this, a);
    try {
      const gone = (S.inventory || []).filter(i => i.fast);
      gone.forEach(i => removeItem(i.id));
      if (gone.length) logMsg(`🧺 What ${who()} made with Fast Crafting falls apart: ${gone.map(i => i.name).join(', ')}.`);
      if (S.fx) delete S.fx.fastCraft;
    } catch (e) { console.error(e); }
    return r;
  });
  wrap('renderInventory', function (o, a) {
    const r = o.apply(this, a);
    try { const bar = $('gearLoad'); if (bar && !bar.querySelector('.tools-btn')) bar.insertAdjacentHTML('beforeend', `<button class="mini-btn tools-btn" onclick="Tools.open()">🧰 Tools${projects().length ? ` (${projects().length})` : ''}</button>`); } catch (e) {}
    return r;
  });
})();
