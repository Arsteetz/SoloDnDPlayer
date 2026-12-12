// =====================================================================
// GEAR: CATALOGUE, PRICES, BUYING AND SELLING, CARRYING CAPACITY
// (gap analysis nice-to-haves; PHB chapter 6 / SRD 5.2.1 "Equipment" tables, and the Rules Glossary's Carrying Capacity).
//   Catalogue   the SRD's adventuring gear, weapons, armor, ammunition, tools, gaming sets, instruments and
//               spellcasting focuses with weight and price. Their names join the magic items in the Item Name box.
//   Weight      each Inventory line shows its weight; a line is matched by name ("+1 Longsword", "Torches",
//               "Traveler's Clothes", "Arrows" counted singly). Weapons on the Character tab count too, unless the
//               same weapon is also an Inventory line. Coins: 50 to the pound. Lines the catalogue doesn't know
//               (most magic items) count as nothing and are named in the total.
//   Capacity    Strength score x 15 lb for a Small or Medium character (Tiny x 7.5, Large x 30), one size larger with
//               Powerful Build; dragging, lifting or pushing twice that. Above what the character can carry, Speed is
//               at most 5 feet; above what they can drag, they can't move it at all (Speed 0).
//   Shop        🛒 Shop under the Items: buy at the book's price (20% off a nonmagical item with the Crafter feat) (paid from the purse, change given) and sell at half
//               the price (the book's "Equipment fetches half its cost"). Ammunition comes in its bundle (20 Arrows).
//               A weapon bought goes to the Inventory; add it on the Character tab to attack with it.
//   Containers  a line can be put in a Backpack (30 lb), Basket (40 lb), Pouch (6 lb), Sack (30 lb), Chest (no weight limit), or an
//               extradimensional Bag of Holding (500 lb, weighs 5 lb), Heward's Handy Haversack (900 lb in its three pouches,
//               5 lb) or Portable Hole: their weight limit is checked, and what an extradimensional one holds adds no weight.
//               One extradimensional space can't go into another (the DMG's gate to the Astral Plane: refused).
// Not covered: volume (cubic feet), a Bag of Holding's Utilize action to pull an item out, trade goods and gems at full value.
//   Gear.find(name)  { name, lb, cp, kind, per }      Gear.load(d)  { lb, coins, unknown: [names], carry, drag }
//   Gear.cap(speed, d)   the Speed after carrying   Gear.buy(name, n)  Gear.sell(itemId, n)
// =====================================================================
(function () {
  const G = window.Gear = {};
  const KIND = { g: 'gear', w: 'weapon', a: 'armor', m: 'ammo', t: 'tool' };
  const ROWS = [
    ["Ink Pen",0,2,"g"],
    ["Acid",1,2500,"g"],
    ["Jug",4,2,"g"],
    ["Alchemist’s Fire",1,5000,"g"],
    ["Ladder",25,10,"g"],
    ["Lamp",1,50,"g"],
    ["Antitoxin",0,5000,"g"],
    ["Lantern, Bullseye",2,1000,"g"],
    ["Lantern, Hooded",2,500,"g"],
    ["Backpack",5,200,"g"],
    ["Lock",1,1000,"g"],
    ["Ball Bearings",2,100,"g"],
    ["Magnifying Glass",0,10000,"g"],
    ["Barrel",70,200,"g"],
    ["Manacles",6,200,"g"],
    ["Basket",2,40,"g"],
    ["Map",0,100,"g"],
    ["Bedroll",7,100,"g"],
    ["Mirror",0.5,500,"g"],
    ["Bell",0,100,"g"],
    ["Net",3,100,"g"],
    ["Blanket",3,50,"g"],
    ["Oil",1,10,"g"],
    ["Block and Tackle",5,100,"g"],
    ["Paper",0,20,"g"],
    ["Book",5,2500,"g"],
    ["Parchment",0,10,"g"],
    ["Bottle, Glass",2,200,"g"],
    ["Perfume",0,500,"g"],
    ["Bucket",2,5,"g"],
    ["Poison, Basic",0,10000,"g"],
    ["Burglar’s Pack",42,1600,"g"],
    ["Pole",7,5,"g"],
    ["Caltrops",2,100,"g"],
    ["Pot, Iron",10,200,"g"],
    ["Candle",0,1,"g"],
    ["Potion of Healing",0.5,5000,"g"],
    ["Case, Crossbow Bolt",1,100,"g"],
    ["Pouch",1,50,"g"],
    ["Case, Map or Scroll",1,100,"g"],
    ["Priest’s Pack",29,3300,"g"],
    ["Chain",10,500,"g"],
    ["Quiver",1,100,"g"],
    ["Chest",25,500,"g"],
    ["Ram, Portable",35,400,"g"],
    ["Climber’s Kit",12,2500,"g"],
    ["Rations",2,50,"g"],
    ["Clothes, Fine",6,1500,"g"],
    ["Robe",4,100,"g"],
    ["Clothes, Traveler’s",4,200,"g"],
    ["Rope",5,100,"g"],
    ["Component Pouch",2,2500,"g"],
    ["Sack",0.5,1,"g"],
    ["Costume",4,500,"g"],
    ["Scholar’s Pack",22,4000,"g"],
    ["Crowbar",5,200,"g"],
    ["Shovel",5,200,"g"],
    ["Diplomat’s Pack",39,3900,"g"],
    ["Signal Whistle",0,5,"g"],
    ["Spell Scroll (Cantrip)",0,3000,"g"],
    ["Dungeoneer’s Pack",55,1200,"g"],
    ["Entertainer’s Pack",58.5,4000,"g"],
    ["Spikes, Iron",5,100,"g"],
    ["Explorer’s Pack",55,1000,"g"],
    ["Spyglass",1,100000,"g"],
    ["Flask",1,2,"g"],
    ["String",0,10,"g"],
    ["Grappling Hook",4,200,"g"],
    ["Tent",20,200,"g"],
    ["Healer’s Kit",3,500,"g"],
    ["Tinderbox",1,50,"g"],
    ["Torch",1,1,"g"],
    ["Holy Water",1,2500,"g"],
    ["Vial",0,100,"g"],
    ["Hunting Trap",25,500,"g"],
    ["Waterskin",5,20,"g"],
    ["Ink",0,1000,"g"],
    ["Club",2,10,"w"],
    ["Dagger",1,200,"w"],
    ["Greatclub",10,20,"w"],
    ["Handaxe",2,500,"w"],
    ["Javelin",2,50,"w"],
    ["Light Hammer",2,200,"w"],
    ["Mace",4,500,"w"],
    ["Quarterstaff",4,20,"w"],
    ["Sickle",2,100,"w"],
    ["Spear",3,100,"w"],
    ["Dart",0.25,5,"w"],
    ["Light Crossbow",5,2500,"w"],
    ["Shortbow",2,2500,"w"],
    ["Sling",0,10,"w"],
    ["Battleaxe",4,1000,"w"],
    ["Flail",2,1000,"w"],
    ["Glaive",6,2000,"w"],
    ["Greataxe",7,3000,"w"],
    ["Greatsword",6,5000,"w"],
    ["Halberd",6,2000,"w"],
    ["Lance",6,1000,"w"],
    ["Longsword",3,1500,"w"],
    ["Maul",10,1000,"w"],
    ["Morningstar",4,1500,"w"],
    ["Pike",18,500,"w"],
    ["Rapier",2,2500,"w"],
    ["Scimitar",3,2500,"w"],
    ["Shortsword",2,1000,"w"],
    ["Trident",4,500,"w"],
    ["Warhammer",5,1500,"w"],
    ["War Pick",2,500,"w"],
    ["Whip",3,200,"w"],
    ["Blowgun",1,1000,"w"],
    ["Hand Crossbow",3,7500,"w"],
    ["Heavy Crossbow",18,5000,"w"],
    ["Longbow",2,5000,"w"],
    ["Musket",10,50000,"w"],
    ["Pistol",3,25000,"w"],
    ["Padded Armor",8,500,"a"],
    ["Leather Armor",10,1000,"a"],
    ["Studded Leather Armor",13,4500,"a"],
    ["Hide Armor",12,1000,"a"],
    ["Chain Shirt",20,5000,"a"],
    ["Scale Mail",45,5000,"a"],
    ["Breastplate",20,40000,"a"],
    ["Half Plate Armor",40,75000,"a"],
    ["Ring Mail",40,3000,"a"],
    ["Chain Mail",55,7500,"a"],
    ["Splint Armor",60,20000,"a"],
    ["Plate Armor",65,150000,"a"],
    ["Shield",6,1000,"a"],
    ["Arrows",1,100,"m",20],
    ["Bolts",1.5,100,"m",20],
    ["Bullets, Firearm",2,300,"m",10],
    ["Bullets, Sling",1.5,4,"m",20],
    ["Needles",1,100,"m",50],
    ["Alchemist’s Supplies",8,5000,"t"],
    ["Brewer’s Supplies",9,2000,"t"],
    ["Calligrapher’s Supplies",5,1000,"t"],
    ["Carpenter’s Tools",6,800,"t"],
    ["Cartographer’s Tools",6,1500,"t"],
    ["Cobbler’s Tools",5,500,"t"],
    ["Cook’s Utensils",8,100,"t"],
    ["Glassblower’s Tools",5,3000,"t"],
    ["Jeweler’s Tools",2,2500,"t"],
    ["Leatherworker’s Tools",5,500,"t"],
    ["Mason’s Tools",8,1000,"t"],
    ["Painter’s Supplies",5,1000,"t"],
    ["Potter’s Tools",3,1000,"t"],
    ["Smith’s Tools",8,2000,"t"],
    ["Tinker’s Tools",10,5000,"t"],
    ["Weaver’s Tools",5,100,"t"],
    ["Woodcarver’s Tools",5,100,"t"],
    ["Disguise Kit",3,2500,"t"],
    ["Forgery Kit",5,1500,"t"],
    ["Herbalism Kit",3,500,"t"],
    ["Navigator’s Tools",2,2500,"t"],
    ["Poisoner’s Kit",2,5000,"t"],
    ["Thieves’ Tools",1,2500,"t"],
    ["Dice Set",0,10,"t"],
    ["Dragonchess Set",0,100,"t"],
    ["Playing Cards",0,50,"t"],
    ["Three-Dragon Ante Set",0,100,"t"],
    ["Bagpipes",6,3000,"t"],
    ["Drum",3,600,"t"],
    ["Dulcimer",10,2500,"t"],
    ["Flute",1,200,"t"],
    ["Horn",2,300,"t"],
    ["Lute",2,3500,"t"],
    ["Lyre",2,3000,"t"],
    ["Pan Flute",2,1200,"t"],
    ["Shawm",1,200,"t"],
    ["Viol",1,3000,"t"],
    ["Crystal (Arcane Focus)",1,1000,"t"],
    ["Orb (Arcane Focus)",3,2000,"t"],
    ["Rod (Arcane Focus)",2,1000,"t"],
    ["Staff (Arcane Focus)",4,500,"t"],
    ["Wand (Arcane Focus)",1,1000,"t"],
    ["Sprig of Mistletoe (Druidic Focus)",0,100,"t"],
    ["Wooden Staff (Druidic Focus)",4,500,"t"],
    ["Yew Wand (Druidic Focus)",1,1000,"t"],
    ["Amulet (Holy Symbol)",1,500,"t"],
    ["Emblem (Holy Symbol)",0,500,"t"],
    ["Reliquary (Holy Symbol)",2,500,"t"],
    ["Spell Scroll (Level 1)",0,5000,"g"]
  ];
  G.LIST = ROWS.map(([name, lb, cp, k, per]) => ({ name, lb, cp, kind: KIND[k], per: per || 1 }));
  const norm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ').trim();
  const IDX = new Map();
  const put = (k, it) => { k = norm(k); if (k && !IDX.has(k)) IDX.set(k, it); };
  G.LIST.forEach(it => {
    put(it.name, it);
    const m = /^(.+?), (.+)$/.exec(it.name); if (m) put(`${m[2]} ${m[1]}`, it);                    // Traveler's Clothes, Iron Pot, Hooded Lantern
    const f = /^(.+?) \((arcane focus|druidic focus|holy symbol)\)$/i.exec(it.name); if (f) put(f[1], it);
  });
  [['crossbow bolts', 'Bolts'], ['crossbow bolt', 'Bolts'], ['sling bullets', 'Bullets, Sling'], ['firearm bullets', 'Bullets, Firearm'], ['blowgun needles', 'Needles'], ['arrow', 'Arrows'],
   ['ration', 'Rations'], ['rations (1 day)', 'Rations'], ['iron spikes', 'Spikes, Iron'], ['iron spike', 'Spikes, Iron'], ['crossbow bolt case', 'Case, Crossbow Bolt'], ['scroll case', 'Case, Map or Scroll'], ['map case', 'Case, Map or Scroll'],
   ['potion of healing', 'Potion of Healing'], ['basic poison', 'Poison, Basic'], ['vial of basic poison', 'Poison, Basic'], ['holy water', 'Holy Water'], ['shield', 'Shield'],
   ['dice', 'Dice Set'], ['dragonchess', 'Dragonchess Set'], ['three-dragon ante', 'Three-Dragon Ante Set'], ['playing card set', 'Playing Cards'], ['common clothes', 'Clothes, Traveler\'s']]
    .forEach(([a, b]) => put(a, G.LIST.find(x => x.name === b)));
  const cache = new Map();
  // The weapon a name speaks of, as a whole word (or its plural): "Silvered Longsword" is a Longsword, but "Iron Spike" is no
  // Pike and "Clubfoot" no Club. The longest weapon name wins ("Hand Crossbow" over "Crossbow"). null when none.
  let WRE = null, WN = -1;
  function weaponIn(WF, s) {
    const names = WF.WEAPONS ? Object.keys(WF.WEAPONS) : [];
    if (!WRE || names.length !== WN) {                                  // built again when a content pack adds weapons
      WN = names.length;
      WRE = names.filter(k => k !== 'Unarmed Strike' && k !== 'Improvised Weapon').sort((a, b) => b.length - a.length)
        .map(k => ({ k, re: new RegExp(`(^|[^a-z0-9'])${norm(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(e?s)?($|[^a-z0-9'])`) }));
    }
    if (WRE.length) { const f = WRE.find(x => x.re.test(s)); return f ? f.k : null; }
    if (!WF.weaponInfo) return null;
    const w = WF.weaponInfo(s), k = w && w.name;                       // an engine without its weapon list: the same whole-word test on its pick
    if (!k || k === 'Unarmed Strike' || k === 'Improvised Weapon') return null;
    return new RegExp(`(^|[^a-z0-9'])${norm(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(e?s)?($|[^a-z0-9'])`).test(s) ? k : null;
  }
  G.find = name => {
    const raw = norm(name); if (!raw) return null; if (cache.has(raw)) return cache.get(raw);
    let s = raw.replace(/^\+\d\s+/, '').replace(/\s+\+\d$/, '').replace(/^(a|an|one) /, ''), hit = null;
    const tries = [s, s.replace(/ \(.*\)$/, ''), s.replace(/ of .*$/, ''), s.replace(/(es|s)$/, ''), s.replace(/s$/, '')];
    for (const t of tries) { if (IDX.has(t)) { hit = IDX.get(t); break; } }
    if (!hit && window.Armor && Armor.LIST) { const a = Armor.LIST.find(x => x.re.test(s)); if (a) hit = IDX.get(norm(a.name)) || null; }      // "Mithral Plate Armor", "Elven Chain Shirt"
    const WF = window.SRDEngine && SRDEngine.features;
    if (!hit && WF) { try { const w = weaponIn(WF, s); if (w) hit = IDX.get(norm(w)) || null; } catch (e) {} }     // "Silvered Longsword", "+1 Shortbow"
    cache.set(raw, hit); return hit;
  };
  const each = it => it.lb / (it.per || 1);
  // ---------- containers (SRD 5.2.1 Adventuring Gear; DMG 2024 Bag of Holding, Heward's Handy Haversack, Portable Hole) ----------
  // A line goes into a container line with line.in = its id. Gear in a Backpack, Sack... still counts toward the load; gear in an
  // extradimensional one doesn't (the bag weighs the same whatever it holds). A worn item or a weapon in a weapon set is never inside.
  const CONT = { 'backpack': { cap: 30 }, 'basket': { cap: 40 }, 'pouch': { cap: 6 }, 'sack': { cap: 30 }, 'chest': { cap: null },
    'bag of holding': { cap: 500, extra: true, lb: 5 }, "heward's handy haversack": { cap: 900, extra: true, lb: 5 }, 'handy haversack': { cap: 900, extra: true, lb: 5 }, 'portable hole': { cap: null, extra: true, lb: 0 } };
  G.container = line => (line && (parseInt(line.qty) || 0) > 0 && CONT[norm(line.name)]) || null;
  const invOf = d => (d && d.inventory) || S.inventory || [];
  const busyLine = (line, d) => {
    if (d && d !== S) return false;
    if (line.worn !== false && window.Equip && Equip.kindOf && Equip.kindOf(line) && Equip.kindOf(line) !== 'shield') return true;     // worn
    const e = S.equip; if (!e || !e.sets || !window.Equip) return false;
    const w = (S.weapons || []).find(x => x.invId != null && String(x.invId) === String(line.id));
    return Equip.SETS.some(([k]) => { const st = e.sets[k] || {}; return (w && (String(st.main) === String(w.id) || String(st.off) === String(w.id))) || String(st.off) === 'i:' + line.id; });
  };
  // the container a line is in, or null (gone, emptied, or the line is worn or held ready)
  G.inside = (line, d) => { if (!line || line.in == null || busyLine(line, d)) return null; const c = invOf(d).find(i => String(i.id) === String(line.in)); return c && c !== line && G.container(c) ? c : null; };
  const lost = (line, d, seen = new Set()) => { const c = G.inside(line, d); if (!c || seen.has(c)) return false; seen.add(c); return !!G.container(c).extra || lost(c, d, seen); };   // inside an extradimensional space, at any depth
  G.lineLb = line => { const k = CONT[norm(line.name)]; if (k && k.lb !== undefined) return k.lb * Math.max(0, parseInt(line.qty) || 0); const it = G.find(line.name); return it ? each(it) * Math.max(0, parseInt(line.qty) || 0) : null; };
  // what a container holds, by weight (nested containers with their contents; an extradimensional one weighs only itself)
  G.held = (c, d) => invOf(d).filter(i => i !== c && G.inside(i, d) === c).reduce((t, i) => t + (G.lineLb(i) || 0) + (G.container(i) && !G.container(i).extra ? G.held(i, d) : 0), 0);
  const within = (c, line, d) => { for (let x = c, n = 0; x && n < 50; x = G.inside(x, d), n++) if (x === line) return true; return false; };
  G.putIn = (itemId, contId) => {
    const line = (S.inventory || []).find(i => String(i.id) === String(itemId)); if (!line) return false;
    const no = m => { logMsg(`🚫 ${m}`); if (typeof renderInventory === 'function') renderInventory(); return false; };
    if (contId === '' || contId == null) { delete line.in; refresh(); return true; }
    const c = (S.inventory || []).find(i => String(i.id) === String(contId)), k = G.container(c);
    if (!k || c === line) return no(`${line.name} can't go in there.`);
    if (within(c, line)) return no(`${c.name} is inside ${line.name}.`);
    if (busyLine(line)) return no(`${line.name} is worn or in a weapon set: take it off or out of the set first.`);
    const deep = x => G.container(x) && G.container(x).extra || (S.inventory || []).some(i => G.inside(i) === x && deep(i));
    if (deep(line) && (k.extra || lost(c))) return no(`Putting ${line.name} into ${c.name} would tear open a gate to the Astral Plane, destroying both and everything in them (DMG). Not done.`);
    const add = (G.lineLb(line) || 0) + (G.container(line) && !G.container(line).extra ? G.held(line) : 0);
    if (k.cap != null && G.held(c) - (G.inside(line) === c ? add : 0) + add > k.cap * (parseInt(c.qty) || 1)) return no(`${c.name} holds up to ${k.cap} lb (it has ${fmtLb(G.held(c))}); ${line.name} weighs ${fmtLb(add)}.${k.extra ? ' Overloading it would destroy it.' : ''}`);
    line.in = c.id; refresh(); return true;
  };
  const fmtLb = n => { const r = Math.round(n * 100) / 100; return `${r % 1 ? r.toFixed(r * 10 % 1 ? 2 : 1) : r} lb`; };
  G.fmtLb = fmtLb;
  const COINS = ['cp', 'sp', 'ep', 'gp', 'pp'], VAL = { cp: 1, sp: 10, ep: 50, gp: 100, pp: 1000 };
  const isS = d => !d || d === S;
  const coinsOf = d => isS(d) ? COINS.reduce((n, c) => n + Math.max(0, parseInt(($(`cur-${c}`) || {}).value) || 0), 0) : COINS.reduce((n, c) => n + Math.max(0, parseInt(((d.currency || {})[c])) || 0), 0);
  const SIZE = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 4, gargantuan: 8 };
  function factor(d) {
    const race = isS(d) ? (($('charRace') || {}).value || '') : (d.race || ''), sp = (typeof SPECIES !== 'undefined' && SPECIES[race]) || {};
    const size = String(sp.size || 'Medium').toLowerCase().split(' ')[0];
    let f = SIZE[size] || 1;
    if (/powerful build/i.test(String(sp.traits || '')) || /^goliath$/i.test(race)) f *= 2;          // counts as one size larger
    return f;
  }
  const strOf = d => (isS(d) ? abilScore('str') : parseInt(((d || {}).stats || {}).str) || 10);
  const memo = new WeakMap();
  G.load = d => {
    d = d || S; const inv = d.inventory || [], ws = d.weapons || [];
    const key = inv.map(i => `${i.name}~${i.qty}~${G.inside(i, d) ? i.in : ''}`).join('|') + '#' + ws.map(w => `${w.name}~${w.qty || 1}`).join('|') + '#' + coinsOf(d) + '#' + strOf(d) + '#' + factor(d);
    const m = memo.get(inv); if (m && m.key === key) return m.val;
    let lb = 0; const unknown = [];
    inv.forEach(i => { if ((parseInt(i.qty) || 0) <= 0 || lost(i, d)) return; const w = G.lineLb(i); if (w === null) unknown.push(i.name); else lb += w; });
    const invNames = new Set(inv.map(i => { const it = G.find(i.name); return it ? it.name : norm(i.name); }));
    ws.forEach(w => { const it = G.find(w.name); if (!it || it.kind !== 'weapon' || invNames.has(it.name)) return; lb += each(it) * Math.max(1, parseInt(w.qty) || 1); });
    const coins = coinsOf(d) / 50; lb += coins;
    const f = factor(d), str = strOf(d), val = { lb, coins, unknown, carry: str * 15 * f, drag: str * 30 * f };
    memo.set(inv, { key, val }); return val;
  };
  G.cap = (v, d) => { try { d = d || S; if (window.WildShape && WildShape.formFor(d)) return v; const L = G.load(d); return L.lb > L.drag ? 0 : L.lb > L.carry ? Math.min(v, 5) : v; } catch (e) { return v; } };

  // ---------- money ----------
  const purse = () => { const o = {}; COINS.forEach(c => { o[c] = Math.max(0, parseInt(($(`cur-${c}`) || {}).value) || 0); }); return o; };
  const setPurse = o => COINS.forEach(c => { if ($(`cur-${c}`)) $(`cur-${c}`).value = o[c]; });
  const worth = o => COINS.reduce((n, c) => n + o[c] * VAL[c], 0);
  G.price = cp => { const parts = []; let r = cp; [['gp', 100], ['sp', 10], ['cp', 1]].forEach(([c, v]) => { const n = Math.floor(r / v); if (n) { parts.push(`${n.toLocaleString('en-US')} ${c.toUpperCase()}`); r -= n * v; } }); return parts.join(' ') || '0 CP'; };
  // Pays from the smallest coins up; the change for the last coin is given in Gold, Silver and Copper.
  G.pay = cost => {
    const o = purse(); if (worth(o) < cost) return false;
    let due = cost;
    for (const c of COINS) { if (due <= 0) break; const n = Math.min(o[c], Math.ceil(due / VAL[c])); o[c] -= n; due -= n * VAL[c]; }
    let back = -due; [['gp', 100], ['sp', 10], ['cp', 1]].forEach(([c, v]) => { const n = Math.floor(back / v); o[c] += n; back -= n * v; });
    setPurse(o); return true;
  };
  G.gain = cp => { const o = purse(); [['gp', 100], ['sp', 10], ['cp', 1]].forEach(([c, v]) => { const n = Math.floor(cp / v); o[c] += n; cp -= n * v; }); setPurse(o); };
  const who = () => $('charName').value || 'You';
  const refresh = () => { if (typeof renderInventory === 'function') renderInventory(); if (typeof saveData === 'function') saveData(); if (typeof renderPlay === 'function') renderPlay(); };
  // the Crafter feat: 20% off a nonmagical item (the catalogue's potions and Spell Scrolls are magic)
  const crafter = it => !!(window.Feats && Feats.has('Crafter')) && !/^(Potion of|Spell Scroll)/.test(it.name);
  G.cost = (it, n = 1) => crafter(it) ? Math.ceil(it.cp * n * 0.8) : it.cp * n;
  G.buy = (name, n) => {
    const it = G.LIST.find(x => x.name === name) || G.find(name); n = Math.max(1, parseInt(n) || 1); if (!it) return false;
    const cost = G.cost(it, n);
    if (!G.pay(cost)) { logMsg(`🚫 ${who()} can't afford ${n > 1 ? n + ' × ' : ''}${it.name} (${G.price(cost)}).`); return false; }
    const qty = n * (it.per || 1), line = (S.inventory || []).find(i => !i.fast && norm(i.name) === norm(it.name));
    if (line) line.qty = (parseInt(line.qty) || 0) + qty; else S.inventory.push({ id: newId(), name: it.name, qty });
    logMsg(`🛒 **${who()}** ${verbFor(who(), 'buys')} ${it.per > 1 ? `${qty} ${it.name}` : `${n > 1 ? n + ' × ' : ''}${it.name}`} for ${G.price(cost)}${crafter(it) ? ' (20% off: Crafter)' : ''}.${it.kind === 'weapon' ? ' To attack with it, put it in a weapon set (Weapons, Character tab).' : ''}`);
    refresh(); return true;
  };
  // Fast Crafting's gear (line.fast, js/tools.js) falls apart, so it doesn't sell
  G.sellPrice = (line, n) => { const it = G.find(line.name); if (!it || line.fast) return null; return Math.floor(it.cp * n / (it.per || 1) / 2); };
  G.sell = (itemId, n) => {
    const line = (S.inventory || []).find(i => String(i.id) === String(itemId)); if (!line) return false;
    n = Math.max(1, Math.min(parseInt(line.qty) || 0, parseInt(n) || 1)); const p = G.sellPrice(line, n); if (p === null || !n) return false;
    line.qty = (parseInt(line.qty) || 0) - n; if (line.qty <= 0) S.inventory = S.inventory.filter(i => i !== line);
    G.gain(p); logMsg(`💰 **${who()}** ${verbFor(who(), 'sells')} ${n > 1 ? n + ' × ' : ''}${line.name} for ${G.price(p)} (half the price).`);
    refresh(); return true;
  };

  // ---------- the shop ----------
  G.shop = (tab, q) => {
    tab = tab || 'buy'; q = q || '';
    const money = `${whose(who(), 'Your')} purse: ${G.price(worth(purse()))}`, rows = [];
    if (tab === 'buy') {
      const list = G.LIST.filter(it => !q || norm(it.name).includes(norm(q))).slice(0, 60);
      list.forEach(it => rows.push(`<div class="tracker-item"><span style="flex:2">${esc(it.per > 1 ? `${it.name} (${it.per})` : it.name)} <span class="tiny muted">${it.lb ? fmtLb(it.lb) : '—'}</span></span><span class="tiny" style="flex:1;text-align:right">${G.price(G.cost(it))}</span><button class="mini-btn" data-buy="${esc(it.name)}"${G.cost(it) > worth(purse()) ? ' disabled title="Not enough in the purse"' : ''}>Buy</button></div>`));
    } else {
      (S.inventory || []).forEach(line => { const p = G.sellPrice(line, 1); if (p === null || !(parseInt(line.qty) > 0)) return; rows.push(`<div class="tracker-item"><span style="flex:2">${esc(line.name)} <span class="tiny muted">×${line.qty}</span></span><span class="tiny" style="flex:1;text-align:right">${G.price(p)} each</span><button class="mini-btn" data-sell="${esc(String(line.id))}">Sell 1</button></div>`); });
    }
    openModal('🛒 Shop', `<div class="inline-group" style="margin-bottom:6px"><button class="mini-btn${tab === 'buy' ? '' : ' ghost'}" id="shopBuy">Buy</button><button class="mini-btn${tab === 'sell' ? '' : ' ghost'}" id="shopSell">Sell</button>${window.Poisons && Poisons.shop ? '<button class="mini-btn ghost" id="shopPoison" onclick="Poisons.shop()">☠️ Poisons</button>' : ''}<span class="muted tiny" style="margin-left:auto">${esc(money)}</span></div>
      ${tab === 'buy' ? `<input id="shopQ" type="text" placeholder="Search the equipment list" value="${esc(q)}" style="width:100%;margin-bottom:6px">` : '<p class="muted tiny">Equipment sells for half its price. Items the list doesn\'t know (magic items, gems) are not offered here.</p>'}
      <div style="max-height:55vh;overflow:auto">${rows.join('') || '<span class="muted">Nothing to show.</span>'}</div>`);
    $('shopBuy').onclick = () => G.shop('buy', q); $('shopSell').onclick = () => G.shop('sell');
    const qb = $('shopQ'); if (qb) { qb.oninput = () => { const v = qb.value, pos = qb.selectionStart; G.shop('buy', v); const nb = $('shopQ'); if (nb) { nb.focus(); nb.setSelectionRange(pos, pos); } }; }
    document.querySelectorAll('#modalContent [data-buy]').forEach(b => { b.onclick = () => { G.buy(b.dataset.buy, 1); G.shop('buy', q); }; });
    document.querySelectorAll('#modalContent [data-sell]').forEach(b => { b.onclick = () => { G.sell(b.dataset.sell, 1); G.shop('sell'); }; });
  };

  // ---------- the Inventory panel ----------
  G.summaryHTML = () => {
    const L = G.load(S), over = L.lb > L.drag ? 'drag' : L.lb > L.carry ? 'carry' : '';
    return `<div id="gearLoad" class="tiny ${over ? '' : 'muted'}" style="margin-top:6px;display:flex;gap:8px;align-items:center;flex-wrap:wrap">
      <span${over ? ' style="color:#dc2626"' : ''} title="Carrying capacity: Strength score × 15 lb (Small or Medium); drag, lift or push twice that.">⚖️ ${fmtLb(L.lb)} of ${fmtLb(L.carry)}${L.coins >= 0.05 ? ` (coins ${fmtLb(L.coins)})` : ''}${over === 'carry' ? ` · over what ${esc(who())} can carry: Speed at most 5 ft` : over === 'drag' ? ' · more than they can drag: Speed 0' : ''}</span>
      ${L.unknown.length ? `<span title="${esc(L.unknown.join(', '))}">· ${L.unknown.length} item${L.unknown.length === 1 ? '' : 's'} of unknown weight</span>` : ''}
      <button class="mini-btn" style="margin-left:auto" onclick="Gear.shop()">🛒 Shop</button></div>`;
  };
  function decorate() {
    const box = $('inventoryList'); if (!box) return;
    const rows = box.querySelectorAll('.tracker-item');      // the unified list (js/inventory.js) shows the weights itself
    if (!box.dataset.unified) (S.inventory || []).forEach((it, k) => { const row = rows[k]; if (!row) return; const w = G.lineLb(it); if (w === null || !w) return; const span = row.querySelector('span'); if (span && !span.querySelector('.gear-lb')) span.insertAdjacentHTML('beforeend', ` <span class="tiny muted gear-lb">${fmtLb(w)}</span>`); });
    // containers: what each holds, and a "put in" choice on every other line
    const conts = (S.inventory || []).filter(i => G.container(i));
    if (conts.length && box.dataset.unified) box.querySelectorAll('.inv-row[data-card^="i:"]').forEach(row => {
      const line = (S.inventory || []).find(i => 'i:' + i.id === row.dataset.card); if (!line || row.querySelector('.gear-in')) return;
      const k = G.container(line), span = row.querySelector('span'); if (!span) return;
      if (k) span.insertAdjacentHTML('beforeend', ` <span class="chip gear-cap" title="${k.extra ? 'Extradimensional: what it holds adds no weight' : 'What it holds still counts toward the load'}">📦 ${fmtLb(G.held(line))}${k.cap != null ? ` of ${k.cap * (parseInt(line.qty) || 1)} lb` : ''}</span>`);
      const opts = conts.filter(c => c !== line);
      if (!opts.length || busyLine(line)) return;
      const cur = G.inside(line);
      span.insertAdjacentHTML('beforeend', ` <select class="gear-in tiny" aria-label="Put ${esc(line.name)} in a container" title="Put it in a container" onchange="Gear.putIn(${JSON.stringify(String(line.id)).replace(/"/g, '&quot;')}, this.value)"><option value="">${cur ? 'take out' : 'in a container…'}</option>${opts.map(c => `<option value="${esc(String(c.id))}"${cur === c ? ' selected' : ''}>in ${esc(c.name)}</option>`).join('')}</select>`);
    });
    const old = $('gearLoad'); if (old) old.remove();
    box.insertAdjacentHTML('afterend', G.summaryHTML());
  }
  wrap('renderInventory', function (o, a) { const r = o.apply(this, a); try { decorate(); } catch (e) { console.error(e); } return r; });
  // the Item Name box suggests the equipment list too
  wrap('fillItemNames', function (o, a) {
    const r = o.apply(this, a);
    try { const dl = document.getElementById('itemNames'); if (dl && dl.dataset.gear !== (dl.dataset.n || '')) { const have = new Set([...dl.options].map(x => x.value)); dl.insertAdjacentHTML('beforeend', G.LIST.filter(x => !have.has(x.name)).map(x => `<option value="${esc(x.name)}"></option>`).join('')); dl.dataset.gear = dl.dataset.n || ''; } } catch (e) {}
    return r;
  });
  // coins typed into the purse change the load
  ['cp', 'sp', 'ep', 'gp', 'pp'].forEach(c => { const el = $(`cur-${c}`); if (el) el.addEventListener('change', () => { try { decorate(); } catch (e) {} }); });
})();
