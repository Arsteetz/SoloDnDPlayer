// =====================================================================
// BASTIONS (gap analysis nice-to-have; DMG 2024 chapter 8, pp. 332-353)
// From level 5 a character can have a Bastion: the 🏰 Bastion button among their buttons opens it. It is kept with
// the character (S.fx.bastion). You are the DM: the window does the bookkeeping and the dice, the stories are yours.
//   Founding        a name, two basic facilities (one Cramped, one Roomy; Bedroom, Courtyard, Dining Room, Kitchen,
//                   Parlor, Storage) and the special facilities the character's level allows: 2 at level 5, 4 at 9,
//                   5 at 13, 6 at 17. A facility needs its level and prerequisite (Arcane Focus users: Sorcerer,
//                   Warlock, Wizard; Holy Symbol or Druidic Focus: Cleric, Druid, Paladin, Ranger; any Spellcasting
//                   Focus: those and the Bard; Expertise in a skill; Fighting Style or Unarmored Defense: Barbarian,
//                   Fighter, Monk, Paladin, Ranger). Each new level adds the new slots and lets one facility be swapped.
//   Building        basic facilities added (Cramped 500 GP / 20 days, Roomy 1,000 / 45, Vast 3,000 / 125) or
//                   enlarged (Cramped to Roomy 500 / 25, Roomy to Vast 2,000 / 80); defensive walls 250 GP and 10 days
//                   a 5-foot square; enlarging an Archive, Barrack, Garden, Pub, Stable or Workshop to Vast, 2,000 GP.
//   Bastion turns   one every 7 days ("A day passes" in 🎁 Gifts and Day's end in 🧭 Travel count the days and say when
//                   one is due). On a turn the character gives each special facility its order (Craft, Empower,
//                   Harvest, Recruit, Research, Trade, with the facility's options), or the Maintain order to the whole
//                   Bastion, which rolls on the Bastion Events table; a character away from the Bastion maintains it.
//                   Work longer than 7 days (crafting a magic item, a Theater's 14 days of rehearsals, changing a
//                   Garden) goes on over the next turns, and the facility takes no other order meanwhile.
//   What orders give   items into the Bastion's storage (claim them into the Inventory), gold into the purse, Bastion
//                   Defenders (Barracks hold 12, 25 when Vast; Menagerie creatures and a mercenary guest count too),
//                   the Armory's stock (d8s instead of d6s for losses), lieutenants (each one fewer loss die), Charms
//                   from the Observatory (🎁 Gifts), a Theater die (a d6, d8 at 15, d10 at 17, used like Bardic
//                   Inspiration), 7 days of a Training Area's Skills Expert proficiency or Battle Expert's 1d4 off a
//                   weapon hit (a Reaction), the Meditation Chamber's Advantage on two saves, the Sanctum's Temporary
//                   Hit Points after each Long Rest. Magic items: Common or Uncommon, from the facility's own DMG tables
//                   (Arcane Study: Arcana, Smithy: Armaments, Workshop: Implements, Sacristy: Relics; an item's themes
//                   field in its pack), Common 5 days and 50 GP, Uncommon 10 days and 200 GP, half for a consumable;
//                   level 9 for the Arcane Study, Smithy and Workshop. An item with no themes (a pack of your own) goes
//                   by its kind: weapons, armor, shields and ammunition in the Smithy, the rest in the other three.
//   Resting there   "Long Rest in the Bastion" gives the Arcane Study (Identify), Sanctuary (Healing Word), Reliquary
//                   (Greater Restoration), Sanctum (Heal) and Observatory (Contact Other Plane) Charms for 7 days or
//                   one cast (no slot, no components), and the Demiplane's runes their Temporary Hit Points. "Short Rest
//                   in the Bastion": the Workshop's Heroic Inspiration and the Sacristy's spell slot (level 5 or lower),
//                   each once per Long Rest. The Greenhouse's three fruits a day end Blinded, Deafened, Paralyzed or
//                   Poisoned (Lesser Restoration). A Pub's beverage lasts 24 hours.
//   Events          All Is Well, Attack (6d6, a defender lost on each 1; fewer dice for enclosing walls and lieutenants;
//                   with no defenders a facility shuts down for a turn), Criminal Hireling (a 1d6 x 100 GP bribe, or the
//                   facility is shut for a turn), Extraordinary Opportunity (500 GP and roll again), Friendly Visitors and
//                   Refugees (1d6 x 100 GP), Guest (d4), Lost Hirelings, Magical Discovery (an Uncommon potion or
//                   scroll), Request for Aid (send defenders: 1d6 each, 10+ for the full 1d6 x 100 GP reward), Treasure.
// Not covered: the map of the Bastion, Stable and Storehouse prices for animals and trade goods the catalogue lacks
// (the hireling's sale bonus is applied to goods it knows), the Guildhall's assignments beyond their gold and goods,
// a Bastion lost to neglect, combining Bastions.
//   Bastion.FAC, Bastion.BASIC, Bastion.state(), Bastion.found(name, basic, special), Bastion.slots(level),
//   Bastion.qualifies(key), Bastion.addSpecial(key, opt), Bastion.swap(i, key, opt), Bastion.build(kind, space),
//   Bastion.enlargeBasic(i), Bastion.enlarge(i), Bastion.walls(n), Bastion.turn(orders, { maintain }), Bastion.event(roll,
//   choice), Bastion.claim(i), Bastion.longRest(), Bastion.shortRest(), Bastion.charm(spell), Bastion.fruit(cond),
//   Bastion.drink(), Bastion.day(), Bastion.open(), Bastion.extras()
// =====================================================================
(function () {
  if (typeof P === 'undefined' || !window.SRDEngine) return;
  const B = window.Bastion = {};
  const E = window.SRDEngine;
  const who = () => ($('charName') && $('charName').value) || 'You';
  const gp = n => (window.Gear ? Gear.price(n * 100) : `${n} GP`);
  const pay = (n, what) => { if (!n) return true; if (window.Gear && Gear.pay(n * 100)) return true; logMsg(`🚫 ${who()} can't afford ${what} (${gp(n)}).`); return false; };
  const gain = n => { if (n > 0 && window.Gear) Gear.gain(n * 100); };
  const roll = x => rollDice(x);
  const d = n => die(n);
  const lvl = () => (typeof charLevel === 'function' ? charLevel() : 1);
  const norm = s => String(s || '').toLowerCase().replace(/[’`]/g, "'").replace(/[^a-z0-9+']+/g, ' ').trim();
  const inFight = () => !!(S.combat && S.combat.active);

  // ---------- facilities ----------
  B.BASIC = ['Bedroom', 'Courtyard', 'Dining Room', 'Kitchen', 'Parlor', 'Storage'];
  const BUILD = { Cramped: [500, 20], Roomy: [1000, 45], Vast: [3000, 125] }, GROW = { Cramped: ['Roomy', 500, 25], Roomy: ['Vast', 2000, 80] };
  const GARDEN = {
    Decorative: [['Ten exquisite floral bouquets (5 GP each)', 1, 'Floral bouquet', 10], ['Ten vials of Perfume', 1, 'Perfume', 10], ['Ten Candles', 1, 'Candle', 10]],
    Food: [['100 days of Rations', 1, 'Rations', 100]],
    Herb: [["Ten Healer's Kits", 1, 'Healer’s Kit', 10], ['One Potion of Healing', 1, 'Potion of Healing', 1]],
    Poison: [['Two vials of Antitoxin', 1, 'Antitoxin', 2], ['One vial of Basic Poison', 1, 'Poison, Basic', 1]]
  };
  const GUILDS = {
    "Adventurers' Guild": 'Adventurers track down a Beast of Challenge Rating 2 or lower that lairs within 50 miles and slay or capture it in 1d6 + 1 days (a trophy for a Trophy Room, a captive for a Menagerie with room).',
    "Bakers' Guild": 'Bakers make baked goods for a prestigious event in the next 7 days: 500 GP (or a favor from the host instead, if you prefer).',
    "Brewers' Guild": 'Brewers deliver fifty 40-gallon barrels of ale (10 GP each) to your Bastion in 7 days.',
    "Masons' Guild": 'Masons add defensive walls to your Bastion at no cost, 1 day per 5-foot square instead of 10 (or to another character\'s Bastion within 1 mile).',
    "Shipbuilders' Guild": "Shipbuilders build an airborne or waterborne vehicle from the Player's Handbook: you pay its full cost, 1 day per 1,000 GP of it.",
    "Thieves' Guild": 'Thieves steal a nonmagical object no bigger than 5 feet from a place within 50 miles, delivered in 1d6 + 1 days; the law or the victim may retaliate.'
  };
  const TRAINERS = {
    'Battle Expert': 'When an attack with an Unarmed Strike or a weapon damages you, you can take a Reaction to reduce the damage by 1d4.',
    'Skills Expert': 'Proficiency in one of Acrobatics, Athletics, Performance, Sleight of Hand or Stealth.',
    'Tools Expert': 'Proficiency with one tool of your choice.',
    'Unarmed Combat Expert': 'Your Unarmed Strikes that hit deal an extra 1d4 Bludgeoning damage.',
    'Weapon Expert': "A kind of Simple or Martial weapon: proficiency with it, or if you have it, use of its mastery property."
  };
  const BOOKS = ["Bigby's Handy Arcana Codex (Arcana)", 'The Chronepsis Chronicles (History)', 'Investigations of the Inquisitive (Investigation)', 'Material Musings on the Nature of the World (Nature)', 'The Old Faith and Other Religions (Religion)'];
  const BEVERAGES = {
    "Bigby's Burden": 'the "enlarge" effect of Enlarge/Reduce for 24 hours (no save)',
    'Kiss of the Spider Queen': 'the effect of Spider Climb for 24 hours',
    'Moonlight Serenade': 'Darkvision 60 ft for 24 hours (or 60 ft more)',
    'Positive Reinforcement': 'Resistance to Necrotic damage for 24 hours',
    'Sterner Stuff': 'for 24 hours, automatic success on saves to avoid or end the Frightened condition'
  };
  const BEASTS = { Ape: ['M', 500], 'Black Bear': ['M', 500], 'Brown Bear': ['L', 1000], 'Constrictor Snake': ['L', 250], Crocodile: ['L', 500], 'Dire Wolf': ['L', 1000], 'Giant Vulture': ['L', 1000], Hyena: ['M', 50], Jackal: ['S', 50], Lion: ['L', 1000], Owlbear: ['L', 3500], Panther: ['M', 250], Tiger: ['L', 1000] };
  const TOOLS6 = ["Carpenter's Tools", "Cobbler's Tools", "Glassblower's Tools", "Jeweler's Tools", "Leatherworker's Tools", "Mason's Tools", "Painter's Tools", "Potter's Tools", "Tinker's Tools", "Weaver's Tools", "Woodcarver's Tools"];
  B.GARDEN = GARDEN; B.GUILDS = GUILDS; B.TRAINERS = TRAINERS; B.BEVERAGES = BEVERAGES; B.BEASTS = BEASTS;
  const F = (name, level, req, space, hire, order, o = {}) => Object.assign({ name, level, req, space, hire, order }, o);
  const FAC = B.FAC = {
    arcaneStudy: F('Arcane Study', 5, 'arcane', 'Roomy', 1, 'Craft', { charm: 'Identify', text: 'Arcane Study Charm: after a Long Rest in your Bastion, cast Identify once (7 days) with no slot and no Material components.' }),
    armory: F('Armory', 5, null, 'Roomy', 1, 'Trade', { text: 'While stocked, your Bastion Defenders roll d8s instead of d6s when losses are rolled; an event that rolls them uses the stock up.' }),
    barrack: F('Barrack', 5, null, 'Roomy', 1, 'Recruit', { multi: true, grow: 'Sleeps up to 25 Bastion Defenders instead of 12.', text: 'Sleeping quarters for up to twelve Bastion Defenders.' }),
    garden: F('Garden', 5, null, 'Roomy', 1, 'Harvest', { multi: true, grow: 'Two gardens in one (each harvests), one more hireling.', choose: 'garden', text: 'Decorative, Food, Herb or Poison; changing the type takes 21 days.' }),
    library: F('Library', 5, null, 'Roomy', 1, 'Research', { text: 'Books, desks and reading chairs.' }),
    sanctuary: F('Sanctuary', 5, 'holy', 'Roomy', 1, 'Craft', { charm: 'Healing Word', text: 'Sanctuary Charm: after a Long Rest in your Bastion, cast Healing Word once (7 days) with no slot.' }),
    smithy: F('Smithy', 5, null, 'Roomy', 2, 'Craft', { text: "A forge and an anvil: the hirelings craft what Smith's Tools make." }),
    storehouse: F('Storehouse', 5, null, 'Roomy', 1, 'Trade', { text: 'Buys goods (up to 500 GP, 2,000 at level 9, 5,000 at 13) and sells them for 10% more (20% at 9, 50% at 13, 100% at 17).' }),
    workshop: F('Workshop', 5, null, 'Roomy', 3, 'Craft', { grow: 'Two more hirelings and three more kinds of tools.', choose: 'tools', text: 'Six kinds of Artisan\'s Tools. Source of Inspiration: Heroic Inspiration after a Short Rest here, once per Long Rest.' }),
    gamingHall: F('Gaming Hall', 9, null, 'Vast', 4, 'Trade', { text: 'Chess, darts, cards and dice; for 7 days a gambling den.' }),
    greenhouse: F('Greenhouse', 9, null, 'Roomy', 1, 'Harvest', { text: 'Fruit of Restoration: three fruits a day, each the benefit of Lesser Restoration.' }),
    laboratory: F('Laboratory', 9, null, 'Roomy', 1, 'Craft', { text: "Alchemical supplies: what Alchemist's Supplies make, and poisons." }),
    sacristy: F('Sacristy', 9, 'holy', 'Roomy', 1, 'Craft', { text: 'Spell Refreshment: one expended spell slot of level 5 or lower back after a Short Rest here, once per Long Rest.' }),
    scriptorium: F('Scriptorium', 9, null, 'Roomy', 1, 'Craft', { text: 'Desks and writing supplies for books, scrolls and paperwork.' }),
    stable: F('Stable', 9, null, 'Roomy', 1, 'Trade', { multi: true, grow: 'Room for six Large animals.', text: 'Comes with a Riding Horse or Camel and two Ponies or Mules; room for three Large animals. After 14 days here a mount gives Advantage on Animal Handling checks.' }),
    teleportationCircle: F('Teleportation Circle', 9, null, 'Roomy', 1, 'Recruit', { text: 'A permanent teleportation circle.' }),
    theater: F('Theater', 9, null, 'Vast', 4, 'Empower', { text: 'A stage, a backstage and seats.' }),
    trainingArea: F('Training Area', 9, null, 'Vast', 4, 'Empower', { multi: true, choose: 'trainer', text: 'An expert trainer (changed on any Bastion turn) and training partners.' }),
    trophyRoom: F('Trophy Room', 9, null, 'Roomy', 1, 'Research', { text: 'Mementos of old battles and slain creatures.' }),
    archive: F('Archive', 13, null, 'Roomy', 1, 'Research', { grow: 'Two more reference books.', choose: 'book', text: 'A reference book: Advantage on that Intelligence check when you Study to recall its lore, while you and the book are in the Bastion.' }),
    meditationChamber: F('Meditation Chamber', 13, null, 'Cramped', 1, 'Empower', { text: 'Fortify Self: 7 days of meditation here give Advantage on two kinds of saving throws (rolled) for 7 days.' }),
    menagerie: F('Menagerie', 13, null, 'Vast', 2, 'Recruit', { text: 'Enclosures for four Large creatures (four Small or Medium in the space of one Large); they count as Bastion Defenders.' }),
    observatory: F('Observatory', 13, 'focus', 'Roomy', 1, 'Empower', { charm: 'Contact Other Plane', text: 'Observatory Charm: after a Long Rest in the Observatory, cast Contact Other Plane once (7 days) with no slot.' }),
    pub: F('Pub', 13, null, 'Roomy', 1, 'Research', { grow: 'Two beverages on tap and three more hirelings (servers).', choose: 'beverage', text: 'A bartender with a network of spies, and a magical beverage on tap.' }),
    reliquary: F('Reliquary', 13, 'holy', 'Cramped', 1, 'Harvest', { charm: 'Greater Restoration', text: 'Reliquary Charm: after a Long Rest in your Bastion, cast Greater Restoration once (7 days) with no slot and no Material components.' }),
    demiplane: F('Demiplane', 17, 'arcane', 'Vast', 1, 'Empower', { text: 'Fabrication: a Magic action in the Demiplane makes a nonmagical object of up to 5 GP (wood, stone, glass...), once per Long Rest.' }),
    guildhall: F('Guildhall', 17, 'expertise', 'Vast', 1, 'Recruit', { choose: 'guild', text: 'You are the master of a guild of about fifty members.' }),
    sanctum: F('Sanctum', 17, 'holy', 'Roomy', 4, 'Empower', { charm: 'Heal', text: 'Sanctum Charm: after a Long Rest in your Bastion, cast Heal once (7 days) with no slot. Sanctum Recall: Word of Recall always prepared, with the Sanctum as its destination.' }),
    warRoom: F('War Room', 17, 'fighting', 'Vast', 2, 'Recruit', { text: 'Your lieutenants (Veteran Warriors) plan your campaigns; you start with two, up to ten.' })
  };
  // orders: id -> [label, days, extra]
  const ORD = B.ORDERS = {
    arcaneStudy: [['focus', 'Craft: Arcane Focus'], ['book', 'Craft: Book (10 GP)'], ['magic', 'Craft: Magic Item (Arcana), level 9+']],
    armory: [['stock', 'Trade: Stock Armory']], barrack: [['recruit', 'Recruit: Bastion Defenders (up to 4)']],
    garden: [['harvest', 'Harvest: Garden Growth'], ['change', 'Change the Garden type (21 days)']],
    library: [['lore', 'Research: Topical Lore']], sanctuary: [['focus', 'Craft: Sacred Focus']],
    smithy: [['tools', "Craft: what Smith's Tools make"], ['magic', 'Craft: Magic Item (Armament), level 9+']],
    storehouse: [['buy', 'Trade: buy goods'], ['sell', 'Trade: sell goods from storage']],
    workshop: [['gear', 'Craft: Adventuring Gear (the six tools)'], ['magic', 'Craft: Magic Item (Implement), level 9+']],
    gamingHall: [['gamble', 'Trade: Gambling Hall']], greenhouse: [['herbs', 'Harvest: Healing Herbs (Potion of Greater Healing)'], ['poison', 'Harvest: Poison']],
    laboratory: [['alch', "Craft: what Alchemist's Supplies make"], ['poison', 'Craft: Poison (half its cost)']],
    sacristy: [['water', 'Craft: Holy Water'], ['magic', 'Craft: Magic Item (Relic)']],
    scriptorium: [['replica', 'Craft: Book Replica'], ['scroll', 'Craft: Spell Scroll (Cleric or Wizard, level 5 or lower)'], ['paper', 'Craft: Paperwork (1 GP a copy)']],
    stable: [['animals', 'Trade: Animals']], teleportationCircle: [['caster', 'Recruit: Spellcaster']], theater: [['show', 'Empower: Theatrical Event (14 days)']],
    trainingArea: [['train', 'Empower: Training']], trophyRoom: [['lore', 'Research: Lore'], ['trinket', 'Research: Trinket Trophy']],
    archive: [['lore', 'Research: Helpful Lore']], meditationChamber: [['peace', 'Empower: Inner Peace'], ['fortify', 'Fortify Self (7 days of meditation)']],
    menagerie: [['creature', 'Recruit: Creature']], observatory: [['discovery', 'Empower: Eldritch Discovery']], pub: [['spies', 'Research: Information Gathering']],
    reliquary: [['talisman', 'Harvest: Talisman']], demiplane: [['runes', 'Empower: Arcane Resilience']], guildhall: [['assign', 'Recruit: Guild Assignment']],
    sanctum: [['rites', 'Empower: Fortifying Rites']], warRoom: [['lieutenant', 'Recruit: Lieutenant'], ['soldiers', 'Recruit: Soldiers']]
  };
  B.slots = L => (L >= 17 ? 6 : L >= 13 ? 5 : L >= 9 ? 4 : L >= 5 ? 2 : 0);

  // ---------- state ----------
  const st = () => { S.fx = S.fx || {}; return S.fx.bastion || null; };
  B.state = st;
  const fresh = (name, basic) => ({ name: name || `${whose(who(), 'Your')} Bastion`, basic, special: [], defenders: 0, mercs: 0, beasts: [], lieutenants: 0, armory: false, walls: 0, enclosed: false, storage: [], build: [], turn: 0, days: 0, charms: {}, timers: {}, level: lvl(), swaps: 0, history: [] });
  const has = key => (st() ? st().special.some(f => f.key === key) : false);
  const facs = key => (st() ? st().special.filter(f => f.key === key) : []);
  // every class the character has (multiclass: "Fighter Wizard"), for the facilities' requirements
  const cls = () => (window.MC && MC.multi() ? MC.classes().map(c => c.className).join(' ') : ($('charClass') && $('charClass').value) || '');
  B.qualifies = key => {
    const f = FAC[key]; if (!f) return 'no such facility';
    if (lvl() < f.level) return `level ${f.level}`;
    const c = cls();
    if (f.req === 'arcane' && !/Sorcerer|Warlock|Wizard/.test(c)) return 'the ability to use an Arcane Focus (Sorcerer, Warlock, Wizard)';
    if (f.req === 'holy' && !/Cleric|Druid|Paladin|Ranger/.test(c)) return 'the ability to use a Holy Symbol or Druidic Focus (Cleric, Druid, Paladin, Ranger)';
    if (f.req === 'focus' && !/Bard|Cleric|Druid|Paladin|Ranger|Sorcerer|Warlock|Wizard/.test(c)) return 'the ability to use a Spellcasting Focus';
    if (f.req === 'expertise' && !Object.keys(S.expertise || {}).some(k => S.expertise[k] && (S.skills || {})[k])) return 'Expertise in a skill';
    if (f.req === 'fighting' && !/Barbarian|Fighter|Monk|Paladin|Ranger/.test(c)) return 'the Fighting Style or Unarmored Defense feature';
    if (!f.multi && has(key)) return 'already in the Bastion';
    return '';
  };
  const DEFOPT = { garden: () => ({ garden: 'Food' }), tools: () => ({ tools: TOOLS6.slice(0, 6) }), trainer: () => ({ trainer: 'Skills Expert' }), book: () => ({ books: [BOOKS[0]] }), beverage: () => ({ beverage: ['Positive Reinforcement'] }), guild: () => ({ guild: "Adventurers' Guild" }) };
  function newFac(key, opt) {
    const f = { key, opt: Object.assign(FAC[key].choose ? DEFOPT[FAC[key].choose]() : {}, opt || {}), work: null };
    if (key === 'barrack') f.housed = 0;
    if (key === 'warRoom' && st()) st().lieutenants = Math.max(st().lieutenants || 0, 2);
    if (key === 'stable') f.animals = ['Riding Horse', 'Pony', 'Pony'];
    return f;
  }
  const save = () => { if (window.FX && FX.invalidate) FX.invalidate(); if (typeof saveData === 'function') saveData(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); };
  const say = (lines, head) => { const t = [].concat(lines).filter(Boolean); if (!t.length) return; logMsg(`🏰 **${head || st().name}**: ${t.join('\n')}`); };
  const fname = f => FAC[f.key].name + (FAC[f.key].multi && facs(f.key).length > 1 ? ` ${facs(f.key).indexOf(f) + 1}` : '');

  B.found = (name, basic, special) => {
    if (st()) { logMsg(`🚫 ${who()} already ${verbFor(who(), 'has')} a Bastion.`); return false; }
    if (lvl() < 5) { logMsg(`🚫 A character gets a Bastion at level 5 (${who()} ${verbFor(who(), 'is')} level ${lvl()}).`); return false; }
    basic = [].concat(basic || ['Bedroom', 'Kitchen']).slice(0, 2);
    if (basic.length < 2 || basic.some(k => !B.BASIC.includes(k))) { logMsg('🚫 Pick two basic facilities.'); return false; }
    special = [].concat(special || []);
    if (special.length > B.slots(lvl())) { logMsg(`🚫 At level ${lvl()} a Bastion has ${B.slots(lvl())} special facilities.`); return false; }
    S.fx = S.fx || {}; S.fx.bastion = fresh(name, [{ kind: basic[0], space: 'Cramped' }, { kind: basic[1], space: 'Roomy' }]);
    const bad = [];
    special.forEach(s => { const k = typeof s === 'string' ? s : s.key, why = B.qualifies(k); if (why) bad.push(`${FAC[k] ? FAC[k].name : k}: needs ${why}`); else st().special.push(newFac(k, s.opt)); });
    say([`founded by ${who()}: ${basic[0]} (Cramped) and ${basic[1]} (Roomy)${st().special.length ? `; special facilities: ${st().special.map(fname).join(', ')}` : ''}.`].concat(bad.length ? [`⚠️ Not added: ${bad.join('; ')}.`] : []));
    save(); return true;
  };
  // new levels: their special facility slots, and one swap per level gained
  B.sync = () => { const b = st(); if (!b) return; const L = lvl(); if (L > (b.level || L)) b.swaps = (b.swaps || 0) + (L - b.level); b.level = Math.max(b.level || 0, L); };
  B.free = () => { const b = st(); return b ? Math.max(0, B.slots(lvl()) - b.special.length) : 0; };
  B.addSpecial = (key, opt) => {
    const b = st(); if (!b) return false; B.sync();
    if (!B.free()) { logMsg(`🚫 ${b.name} has all ${B.slots(lvl())} special facilities level ${lvl()} allows.`); return false; }
    const why = B.qualifies(key); if (why) { logMsg(`🚫 ${FAC[key] ? FAC[key].name : key} needs ${why}.`); return false; }
    const f = newFac(key, opt); b.special.push(f); say(`new special facility: **${fname(f)}** (${FAC[key].space}, ${FAC[key].hire} hireling${FAC[key].hire > 1 ? 's' : ''}).`); save(); return true;
  };
  B.swap = (i, key, opt) => {
    const b = st(); if (!b) return false; B.sync();
    const old = b.special[i]; if (!old) return false;
    if (!(b.swaps > 0)) { logMsg('🚫 A special facility can be replaced only when the character gains a level (one each time).'); return false; }
    b.special.splice(i, 1); const why = B.qualifies(key);
    if (why) { b.special.splice(i, 0, old); logMsg(`🚫 ${FAC[key] ? FAC[key].name : key} needs ${why}.`); return false; }
    if (old.key === 'barrack') { b.defenders = 0; }
    b.special.splice(i, 0, newFac(key, opt)); b.swaps--;
    say(`${FAC[old.key].name} is replaced by **${FAC[key].name}**.`); save(); return true;
  };

  // ---------- building ----------
  B.build = (kind, space) => {
    const b = st(); if (!b) return false; const c = BUILD[space];
    if (!B.BASIC.includes(kind) || !c) return false;
    if (!pay(c[0], `a ${space} ${kind}`)) return false;
    b.build.push({ what: `${kind} (${space})`, add: { kind, space }, left: c[1] });
    say(`building a ${space} ${kind}: ${gp(c[0])} paid, ${c[1]} days of work (it is ready after ${Math.ceil(c[1] / 7)} Bastion turn${c[1] > 7 ? 's' : ''}).`); save(); return true;
  };
  B.enlargeBasic = i => {
    const b = st(); if (!b) return false; const f = b.basic[i]; if (!f) return false; const g = GROW[f.space];
    if (!g) { logMsg(`🚫 The ${f.kind} is already Vast.`); return false; }
    if (b.build.some(x => x.grow === i)) { logMsg(`🚫 The ${f.kind} is already being enlarged.`); return false; }
    if (!pay(g[1], `enlarging the ${f.kind}`)) return false;
    b.build.push({ what: `${f.kind}: ${f.space} to ${g[0]}`, grow: i, to: g[0], left: g[2] });
    say(`enlarging the ${f.kind} to ${g[0]}: ${gp(g[1])}, ${g[2]} days.`); save(); return true;
  };
  B.enlarge = i => {
    const b = st(); if (!b) return false; const f = b.special[i]; if (!f) return false; const D = FAC[f.key];
    if (!D.grow) { logMsg(`🚫 A ${D.name} can't be enlarged.`); return false; }
    if (f.vast) { logMsg(`🚫 The ${D.name} is already Vast.`); return false; }
    if (!pay(2000, `enlarging the ${D.name}`)) return false;
    f.vast = true;
    if (f.key === 'workshop') f.opt.tools = f.opt.tools.concat(TOOLS6.filter(t => !f.opt.tools.includes(t)).slice(0, 3));
    if (f.key === 'archive') f.opt.books = f.opt.books.concat(BOOKS.filter(t => !f.opt.books.includes(t)).slice(0, 2));
    if (f.key === 'garden') f.opt.garden2 = f.opt.garden2 || f.opt.garden;
    say(`the ${fname(f)} is now Vast (${gp(2000)}): ${D.grow}`); save(); return true;
  };
  B.walls = (n, free) => {
    const b = st(); if (!b) return false; n = Math.max(1, parseInt(n) || 1);
    if (!free && !pay(250 * n, `${n} squares of defensive wall`)) return false;
    b.build.push({ what: `${n} square${n > 1 ? 's' : ''} of defensive wall`, walls: n, left: n * (free ? 1 : 10) });
    say(`${n} five-foot square${n > 1 ? 's' : ''} of defensive wall${free ? ' (the Masons\' Guild, no cost, a day each)' : `: ${gp(250 * n)}, ${n * 10} days`}.`); save(); return true;
  };

  // ---------- storage ----------
  const itemByName = n => Object.values(E.ITEMS || {}).find(x => norm(x.name) === norm(n)) || null;
  const store = (name, qty = 1, extra = {}) => {
    const b = st(), it = b.storage.find(x => norm(x.name) === norm(name) && !extra.dc);
    if (it) it.qty += qty; else b.storage.push(Object.assign({ name, qty }, extra));
    return `${qty > 1 ? qty + ' × ' : ''}${name}`;
  };
  B.store = store;
  B.claim = (i, n) => {
    const b = st(); if (!b) return false; const it = b.storage[i]; if (!it) return false;
    n = Math.min(it.qty, Math.max(1, parseInt(n) || it.qty));
    const def = itemByName(it.name), have = S.inventory.find(x => norm(x.name) === norm(it.name) && !it.dc && !x.fast);
    if (have) have.qty = (parseInt(have.qty) || 0) + n;
    else { const line = { id: newId(), name: it.name, qty: n }; if (def && def.id) line.itemId = def.id; if (it.dc) { line.dc = it.dc; line.atk = it.atk; } S.inventory.push(line); if (def && def.type === 'weapon' && typeof addMagicWeapon === 'function') addMagicWeapon(def); }
    it.qty -= n; if (it.qty <= 0) b.storage.splice(i, 1);
    logMsg(`🏰 ${who()} ${verbFor(who(), 'takes')} ${n > 1 ? n + ' × ' : ''}**${it.name}** from ${b.name}'s storage.`);
    if (typeof renderInventory === 'function') renderInventory(); save(); return true;
  };

  // ---------- magic items the facilities craft ----------
  const ARMAMENT = /^(armor|weapon|shield|ammunition)$/;
  const THEME = { arcaneStudy: 'arcana', smithy: 'armaments', workshop: 'implements', sacristy: 'relics' };
  B.craftable = key => Object.values(E.ITEMS || {}).filter(x => /^(common|uncommon)$/i.test(x.rarity || '') && x.type !== 'gift' && (x.themes ? x.themes.includes(THEME[key]) : (key === 'smithy') === ARMAMENT.test(x.type))).sort((a, b) => a.name.localeCompare(b.name));
  const craftCost = def => { const u = /uncommon/i.test(def.rarity), half = def.type === 'potion' || def.type === 'ammunition' || !!(def.use && def.use.consumable && def.type !== 'scroll'); const c = u ? [10, 200] : [5, 50]; return half ? [Math.ceil(c[0] / 2), c[1] / 2] : c; };
  B.craftCost = craftCost;
  // what a tool makes (js/tools.js), at half the price, a day per 10 GP
  const toolItems = tool => (window.Tools && Tools.craftable ? Tools.craftable(tool).map(x => x.name) : []);
  // goods by their catalogue name only (Gear.find also guesses, and would take "Iron Spike" for a Pike)
  const gear = n => { if (!window.Gear || !n) return null; const it = Gear.find(n); return it && norm(it.name) === norm(n) ? it : (Gear.LIST || []).find(x => norm(x.name) === norm(n)) || null; };

  // ---------- orders ----------
  const work = (f, label, days, done) => { f.work = { label, left: days, done }; return `${label}: ${days} days of work (${Math.ceil(days / 7) > 1 ? `ready in ${Math.ceil(days / 7)} Bastion turns` : 'ready at the end of this turn'}).`; };
  const defenders = () => { const b = st(); return (b.defenders || 0) + (b.mercs || 0) + (b.beasts || []).filter(x => x.def !== false).length; };
  B.defenders = () => (st() ? defenders() : 0);
  const barrackRoom = () => facs('barrack').reduce((t, f) => t + (f.vast ? 25 : 12), 0);
  B.room = barrackRoom;
  const lose = n => {                                     // Bastion Defenders lost: housed ones first, then mercenaries, then beasts
    const b = st(); let k = n, out = 0;
    while (k > 0 && b.defenders > 0) { b.defenders--; k--; out++; }
    while (k > 0 && b.mercs > 0) { b.mercs--; k--; out++; }
    while (k > 0 && b.beasts.some(x => x.def !== false)) { const i = b.beasts.findIndex(x => x.def !== false); b.beasts.splice(i, 1); k--; out++; }
    return out;
  };
  // run one order on facility f; o: the choices. Returns a log line ('' when nothing happened) or throws a refusal string.
  function run(f, id, o = {}) {
    const b = st(), L = lvl(), D = FAC[f.key];
    const magic = () => {
      if (f.key !== 'sacristy' && L < 9) throw `crafting a magic item here takes level 9 (${who()} ${verbFor(who(), 'is')} ${L})`;
      const def = (o.itemId && E.ITEMS[o.itemId]) || itemByName(o.item); if (!def) throw 'choose the magic item';
      if (!B.craftable(f.key).includes(def)) throw `the ${D.name} can't craft ${def.name} (Common or Uncommon ${THEME[f.key]} only)`;
      // DMG: an item that casts spells is crafted by the character, who has all those spells prepared every day of the work
      const miss = window.Tools && Tools.unprepared ? Tools.unprepared(def) : []; if (miss.length) throw `${def.name} casts ${miss.join(', ')}: ${who()} ${verbFor(who(), 'needs')} ${miss.length > 1 ? 'them' : 'it'} prepared every day of the crafting`;
      const [days, cost] = craftCost(def); if (!pay(cost, def.name)) throw '';
      return `${gp(cost)} paid. ` + work(f, `Crafting ${def.name}`, days, { item: def.name });
    };
    const tool = t => {
      const it = gear(o.item); if (!it || !toolItems(t).includes(it.name)) throw `choose something ${t} make (by its catalogue name)`;
      const n = Math.max(1, parseInt(o.qty) || 1), price = it.cp * n / (it.per || 1), cost = Math.ceil(price / 2) / 100, days = Math.max(1, Math.ceil(price / 1000));
      if (!pay(cost, `the materials for ${it.name}`)) throw '';
      return `materials ${gp(cost)} (half the price). ` + work(f, `Crafting ${n > 1 ? n + ' × ' : ''}${it.name}`, days, { item: it.name, qty: n * (it.per || 1) });
    };
    switch (`${f.key}:${id}`) {
      case 'arcaneStudy:focus': return work(f, 'Crafting an Arcane Focus', 7, { item: gear(o.item) && /Arcane Focus/.test(gear(o.item).name) ? gear(o.item).name : 'Crystal (Arcane Focus)' });
      case 'arcaneStudy:book': if (!pay(10, 'a blank book')) throw ''; return work(f, 'Crafting a blank book', 7, { item: 'Book' });
      case 'arcaneStudy:magic': case 'smithy:magic': case 'workshop:magic': case 'sacristy:magic': return magic();
      case 'armory:stock': {
        if (b.armory) throw 'the Armory is already stocked';
        const cost = (100 + 100 * defenders()) / (has('smithy') ? 2 : 1);
        if (!pay(cost, 'stocking the Armory')) throw '';
        b.armory = true; return `the Armory is stocked (${gp(cost)}${has('smithy') ? ', halved by the Smithy' : ''}): Bastion Defenders roll d8s instead of d6s for losses until an event uses the stock.`;
      }
      case 'barrack:recruit': {
        const room = barrackRoom() - b.defenders; if (room <= 0) throw 'the Barracks are full';
        const n = Math.min(4, room); b.defenders += n; return `**${n} Bastion Defender${n > 1 ? 's' : ''}** recruited (${b.defenders} housed, room for ${barrackRoom()}).`;
      }
      case 'garden:harvest': {
        const out = [];
        [f.opt.garden].concat(f.vast ? [f.opt.garden2 || f.opt.garden] : []).forEach((t, k) => {
          const opts = GARDEN[t] || GARDEN.Food, pick = opts[Math.min(opts.length - 1, parseInt(k ? o.pick2 : o.pick) || 0)];
          out.push(store(pick[2], pick[3]));
        });
        return `the ${f.opt.garden}${f.vast && f.opt.garden2 !== f.opt.garden ? ` and ${f.opt.garden2}` : ''} Garden yields ${out.join(' and ')} (7 days, into storage).`;
      }
      case 'garden:change': { const t = GARDEN[o.garden] ? o.garden : null; if (!t || t === f.opt.garden) throw 'choose another Garden type'; return work(f, `Turning the Garden into a ${t} Garden`, 21, { garden: t }); }
      case 'library:lore': case 'trophyRoom:lore': return `the hireling researches ${o.topic ? `"${o.topic}"` : 'a topic of your choice'} for 7 days and learns up to three accurate facts you didn't know (the DM, or the 🔮 oracle, decides what they are).`;
      case 'archive:lore': return `the hireling searches the Archive for 7 days and learns about ${o.topic ? `"${o.topic}"` : 'a topic of your choice'} as if casting Legend Lore, and tells you when next you speak.`;
      case 'sanctuary:focus': return work(f, 'Crafting a sacred focus', 7, { item: /druid/i.test(o.item || '') ? 'Wooden Staff (Druidic Focus)' : 'Amulet (Holy Symbol)' });
      case 'smithy:tools': return tool("Smith's Tools");
      case 'workshop:gear': { const it = gear(o.item), t = (f.opt.tools || []).find(x => it && toolItems(x).includes(it.name)); if (!t) throw `choose something the Workshop's tools make (${(f.opt.tools || []).join(', ')})`; return tool(t); }
      case 'laboratory:alch': return tool("Alchemist's Supplies");
      case 'storehouse:buy': {
        const it = gear(o.item); if (!it) throw 'choose goods by their catalogue name (the list offers them)';
        const n = Math.max(1, parseInt(o.qty) || 1), cost = it.cp * n / (it.per || 1) / 100, cap = L >= 13 ? 5000 : L >= 9 ? 2000 : 500;
        if (cost > cap) throw `the Storehouse buys up to ${gp(cap)} of goods a turn at level ${L}`;
        if (!pay(cost, `${n} × ${it.name}`)) throw '';
        return `the hireling buys ${store(it.name, n * (it.per || 1))} for ${gp(cost)} (into storage).`;
      }
      case 'storehouse:sell': {
        const i = parseInt(o.slot); const it = b.storage[i]; const g = it && gear(it.name); if (!g) throw 'choose stored goods the catalogue prices';
        const n = Math.min(it.qty, Math.max(1, parseInt(o.qty) || it.qty)), bonus = L >= 17 ? 1 : L >= 13 ? 0.5 : L >= 9 ? 0.2 : 0.1, price = Math.floor(g.cp * n / (g.per || 1) * (1 + bonus)) / 100;
        it.qty -= n; if (it.qty <= 0) b.storage.splice(i, 1); gain(price);
        return `the hireling sells ${n} × ${g.name} for ${gp(price)} (the standard price +${Math.round(bonus * 100)}%).`;
      }
      case 'gamingHall:gamble': {
        const r = d(100), dice = r <= 50 ? '1d6' : r <= 85 ? '2d6' : r <= 95 ? '4d6' : '10d6', w = roll(dice), n = w.total * 10; gain(n);
        return `7 days as a gambling den: d100 ${r}, ${dice} × 10 = ${w.text} × 10: **${gp(n)}** of the house's winnings.`;
      }
      case 'greenhouse:herbs': return work(f, 'Brewing a Potion of Healing (greater)', 7, { item: 'Potion of Healing (Greater)' });
      case 'greenhouse:poison': { const p = ["Assassin's Blood", 'Malice', 'Pale Tincture', 'Truth Serum'].find(x => norm(x) === norm(o.item)) || "Assassin's Blood"; return work(f, `Extracting ${p}`, 7, { item: p }); }
      case 'laboratory:poison': {
        const p = ['Burnt Othur Fumes', 'Essence of Ether', 'Torpor'].find(x => norm(x) === norm(o.item)) || 'Torpor';
        const z = window.Poisons && Poisons.LIST ? Poisons.LIST[norm(p)] : null, cost = z ? z.gp / 2 : 0;
        if (!pay(cost, `half the cost of ${p}`)) throw '';
        return `${cost ? gp(cost) + ' paid. ' : ''}` + work(f, `Crafting ${p}`, 7, { item: p });
      }
      case 'sacristy:water': { const extra = Math.max(0, Math.min(500, Math.floor((parseInt(o.gp) || 0) / 100) * 100)); if (!pay(extra, 'potent Holy Water')) throw ''; return work(f, `Crafting Holy Water${extra ? ` (+${extra / 100}d8 damage)` : ''}`, 7, { item: extra ? `Holy Water (+${extra / 100}d8)` : 'Holy Water' }); }
      case 'scriptorium:replica': {
        const k = b.storage.findIndex(x => norm(x.name) === 'book'), inv = S.inventory.find(x => norm(x.name) === 'book' && (parseInt(x.qty) || 0) > 0);
        if (k < 0 && !inv) throw 'a blank Book is needed (in storage or the Inventory)';
        if (k >= 0) { b.storage[k].qty--; if (b.storage[k].qty <= 0) b.storage.splice(k, 1); } else { inv.qty--; if (inv.qty <= 0) S.inventory = S.inventory.filter(x => x !== inv); }
        return work(f, `Copying ${o.title ? `"${o.title}"` : 'a book'}`, 7, { item: o.title ? `Book: ${o.title}` : 'Book (copy)' });
      }
      case 'scriptorium:scroll': {
        const sp = o.spell && E.findSpell(o.spell); if (!sp) throw 'choose the spell';
        const lv = parseInt(sp.level) || 0, onList = [].concat(sp.classes || sp.lists || []).some(c => /cleric|wizard/i.test(c)) || !(sp.classes || sp.lists);
        if (lv > 5) throw 'level 5 or lower'; if (!onList) throw `${sp.name} is not a Cleric or Wizard spell`;
        const c = window.Tools && Tools.scrollCost ? Tools.scrollCost(lv) : { days: 1, gp: 25 };
        if (!pay(c.gp, `the Spell Scroll of ${sp.name}`)) throw '';
        return `${gp(c.gp)} paid. ` + work(f, `Scribing a Spell Scroll of ${sp.name}`, c.days, { item: `Spell Scroll (${sp.name})` });
      }
      case 'scriptorium:paper': { const n = Math.max(1, Math.min(50, parseInt(o.qty) || 50)); if (!pay(n, `${n} copies`)) throw ''; return `${n} copies of ${o.title ? `"${o.title}"` : 'a broadsheet or pamphlet'} (${gp(n)}), handed out within 50 miles if you wish.`; }
      case 'stable:animals': return `the hireling spends 7 days buying or selling mounts${o.text ? `: ${o.text}` : ''}. Buy at the Player's Handbook price; a sale fetches ${L >= 17 ? '100' : L >= 15 ? '50' : '20'}% more than it. (Prices of mounts aren't in the app: settle them in the purse.)`;
      case 'teleportationCircle:caster': {
        const r = d(6);
        if (r % 2) return `the invitation goes out, but the spellcaster declines (d6 ${r}).`;
        b.timers.caster = 14; return `a Friendly spellcaster accepts (d6 ${r}) and arrives through the circle: while you are in the Bastion they will cast one Wizard spell of level ${L >= 17 ? 8 : 4} or lower for you (you pay costly components). They stay 14 days or until they cast it.`;
      }
      case 'theater:show': return work(f, 'Rehearsing a production', 14, { show: true });
      case 'trainingArea:train': {
        const t = TRAINERS[o.trainer] ? o.trainer : f.opt.trainer; f.opt.trainer = t;
        if (t === 'Skills Expert') {
          const k = ['acrobatics', 'athletics', 'performance', 'sleight', 'stealth'].find(x => x === o.skill) || 'athletics';
          const had = !!(S.skills || {})[k]; if (!had) S.skills[k] = true;
          b.timers.skill = { days: 7, key: k, had };
          return `7 days with the Skills Expert: ${who()} ${verbFor(who(), 'is')} proficient in ${NAMES[k]} for 7 days${had ? ' (already was)' : ''}.`;
        }
        if (t === 'Battle Expert') { b.timers.battle = 7; return '7 days with the Battle Expert: for 7 days, a Reaction takes 1d4 off the damage of an Unarmed Strike or weapon attack that hits (applied when a monster hits you).'; }
        b.timers.trainer = { name: t, days: 7 }; return `7 days with the ${t}: for 7 days, ${TRAINERS[t]} (applied by you).`;
      }
      case 'trophyRoom:trinket': {
        const r = d(6); if (r % 2) return `the hireling searches the trophies for 7 days but finds nothing useful (d6 ${r}).`;
        const pool = B.craftable('workshop').filter(x => /^common$/i.test(x.rarity)), it = pool.length ? pool[d(pool.length) - 1] : null;
        return it ? `the hireling finds a magic item among the trophies (d6 ${r}): **${store(it.name)}** (into storage).` : 'the hireling finds a Common magic item (no Common items are loaded: choose one).';
      }
      case 'meditationChamber:peace': b.innerPeace = true; return "the hirelings find inner peace: the next Bastion event is rolled twice and you choose.";
      case 'meditationChamber:fortify': {
        const AB = ['str', 'dex', 'con', 'int', 'wis', 'cha'], a = AB[d(6) - 1]; let c = a; while (c === a) c = AB[d(6) - 1];
        b.timers.fortify = { days: 7, saves: [a, c] }; return `${who()} ${verbFor(who(), 'meditates')} for 7 days: Advantage on ${ABILITY_NAMES[a]} and ${ABILITY_NAMES[c]} saving throws for the next 7 days.`;
      }
      case 'menagerie:creature': {
        const n = Object.keys(BEASTS).find(x => norm(x) === norm(o.creature)); if (!n) throw 'choose a creature';
        const [size, cost] = BEASTS[n], used = b.beasts.reduce((t, x) => t + (x.size === 'L' ? 1 : 0.25), 0), need = size === 'L' ? 1 : 0.25;
        if (used + need > 4) throw 'the Menagerie is full (four Large creatures, or four Small or Medium for each Large)';
        if (!pay(cost, `a ${n}`)) throw '';
        b.beasts.push({ name: n, size, def: o.def !== false }); return `a **${n}** joins the Menagerie (${gp(cost)})${o.def !== false ? ' and counts as a Bastion Defender' : ''}.`;
      }
      case 'observatory:discovery': {
        const r = d(6); if (!(r % 2)) return `7 nights at the telescope: nothing is gained (d6 ${r}).`;
        const k = ['darkvision', 'heroism', 'vitality'][d(3) - 1];
        if (window.Gifts && Gifts.grant && !Gifts.has(k)) { Gifts.grant(k); return `7 nights at the telescope (d6 ${r}): an unknown power grants the **${Gifts.LIST[k].name}**.`; }
        return `7 nights at the telescope (d6 ${r}): an unknown power offers the Charm of ${cap(k)} (${who()} already ${verbFor(who(), 'has')} it: give it to another creature).`;
      }
      case 'pub:spies': return `for 7 days the bartender's spies watch within 10 miles: they can find a creature familiar to you within 50 miles${o.topic ? ` ("${o.topic}")` : ''}, and where it has been for 7 days, unless magic hides it.`;
      case 'reliquary:talisman': return work(f, 'Preparing a talisman', 7, { item: 'Reliquary Talisman' });
      case 'demiplane:runes': b.timers.runes = 7; return `runes glow on the Demiplane's walls for 7 days: a Long Rest spent there gives ${5 * L} Temporary Hit Points.`;
      case 'guildhall:assign': {
        const g = GUILDS[f.opt.guild] ? f.opt.guild : "Adventurers' Guild";
        if (g === "Bakers' Guild") { gain(500); return `the Bakers' Guild caters a prestigious event: **${gp(500)}** (or a favor from the host instead, if you prefer: take the gold back by hand).`; }
        if (g === "Brewers' Guild") return `the Brewers' Guild delivers ${store('Barrel of ale (40 gallons, 10 GP)', 50)} (into storage).`;
        if (g === "Masons' Guild") { B.walls(Math.max(1, parseInt(o.qty) || 10), true); return 'the Masons\' Guild builds defensive walls at no cost.'; }
        return `${g}: ${GUILDS[g]}`;
      }
      case 'sanctum:rites': b.timers.rites = { days: 7, to: o.to || who(), level: L }; return `the hirelings perform Fortifying Rites for ${o.to || who()}: for 7 days, each Long Rest gives ${L} Temporary Hit Points.`;
      case 'warRoom:lieutenant': if ((b.lieutenants || 0) >= 10) throw 'ten lieutenants already'; b.lieutenants = (b.lieutenants || 0) + 1; return `a new lieutenant (Veteran Warrior) joins: ${b.lieutenants} in all.`;
      case 'warRoom:soldiers': { if (b.army) throw 'an army is already mustered'; const n = Math.max(1, Math.min(b.lieutenants || 0, parseInt(o.qty) || (b.lieutenants || 0))), mounted = !!o.mounted; b.army = { guards: n * (mounted ? 20 : 100), mounted }; return `${n} lieutenant${n > 1 ? 's' : ''} muster${n > 1 ? '' : 's'} **${b.army.guards} Guards**${mounted ? ' on Riding Horses' : ''} in 7 days: 1 GP a day for each guard${mounted ? ' and horse' : ''}; led by you or a lieutenant, or it disbands.`; }
    }
    throw 'no such order';
  }
  function finish(f) {
    const w = f.work, dn = w.done || {}; f.work = null;
    if (dn.garden) { f.opt.garden = dn.garden; return `the ${FAC[f.key].name} is now a ${dn.garden} Garden.`; }
    if (dn.show) {
      const r = d20Test('check', 'cha', { adv: false }), sk = typeof skillTotal === 'function' ? skillTotal('performance').total : abilMod('cha'), t = r.roll + sk - (r.penalty || 0) + ((r.extra && r.extra.total) || 0);
      if (t >= 15) { const L = lvl(), dieX = L >= 17 ? 'd10' : L >= 15 ? 'd8' : 'd6'; if (window.FX && FX.giveInspiration) FX.giveInspiration(P.activeId, dieX, 'Theater'); st().theater = dieX; return `the production opens: ${whose(who())} Charisma (Performance) d20${r.raw} ${fmtMod(sk)} = ${t} vs DC 15, a success: **a Theater die (${dieX})**, added to a d20 Test like Bardic Inspiration. Performances go on until a new production.`; }
      return `the production opens, but ${whose(who())} Charisma (Performance) d20${r.raw} ${fmtMod(sk)} = ${t} misses DC 15: no Theater die.`;
    }
    if (dn.item) return `${w.label} is done: ${store(dn.item, dn.qty || 1)} into storage.`;
    return `${w.label} is done.`;
  }

  // ---------- the Bastion turn ----------
  // orders: [{ i: facility index, id: order id, ...choices }]; opts.maintain: the Maintain order (or the character is away)
  B.turn = (orders = [], opts = {}) => {
    const b = st(); if (!b) { logMsg(`🚫 ${who()} ${verbFor(who(), 'has')} no Bastion.`); return false; }
    if (inFight()) { logMsg('🚫 Not in a fight.'); return false; }
    B.sync();
    b.turn = (b.turn || 0) + 1; const T = b.turn, lines = [];
    // 7 days for the day-counted effects, minus those already counted day by day
    tick(Math.max(0, 7 - (b.days || 0))); b.days = Math.max(0, (b.days || 0) - 7);
    // work in progress
    b.special.forEach(f => { if (f.work) { f.work.left -= 7; if (f.work.left <= 0) lines.push(`${fname(f)}: ${finish(f)}`); } });
    b.build = (b.build || []).filter(x => { x.left -= 7; if (x.left > 0) return true; if (x.add) b.basic.push(x.add); if (x.grow !== undefined && b.basic[x.grow]) b.basic[x.grow].space = x.to; if (x.walls) b.walls += x.walls; lines.push(`🧱 ${x.what} is finished.`); return false; });
    if (opts.maintain || !orders.length) {
      lines.push(`**Maintain** (turn ${T}): the hirelings keep the Bastion running.`);
      const ev = B.event(null, opts.choice || {}, true); if (ev) lines.push(ev);
    } else {
      orders.forEach(o => {
        const f = b.special[o.i]; if (!f) return;
        const D = FAC[f.key], label = (ORD[f.key].find(x => x[0] === o.id) || [])[1] || o.id;
        if (f.shut === T) { lines.push(`${fname(f)}: shut this turn, no order.`); return; }
        if (f.work) { lines.push(`${fname(f)}: still busy (${f.work.label}, ${f.work.left} days left).`); return; }
        try { const r = run(f, o.id, o); if (r) lines.push(`${fname(f)} · ${label}: ${r}`); }
        catch (e) { if (typeof e === 'string') { if (e) lines.push(`🚫 ${fname(f)} · ${label}: ${e}.`); } else { console.error('Bastion order', e); lines.push(`🚫 ${fname(f)}: ${e.message}`); } }
        if (f.work) { if (f.work.left <= 7) { f.work.left = 0; lines.push(`${fname(f)}: ${finish(f)}`); } else f.work.left -= 7; }   // this turn's 7 days
        if (D.order === 'Craft' || D.order === 'Harvest') f.last = T;
      });
    }
    b.special.forEach(f => { if (f.shut && f.shut <= T) delete f.shut; });
    b.history = (b.history || []).concat([{ turn: T, orders: opts.maintain || !orders.length ? 'Maintain' : orders.map(o => `${fname(b.special[o.i] || { key: 'library' })}: ${o.id}`).join(', ') }]).slice(-20);
    say(lines, `${b.name}, Bastion turn ${T}`);
    save(); return true;
  };

  // ---------- events ----------
  const EVENTS = [[50, 'All Is Well'], [55, 'Attack'], [58, 'Criminal Hireling'], [63, 'Extraordinary Opportunity'], [72, 'Friendly Visitors'], [76, 'Guest'], [79, 'Lost Hirelings'], [83, 'Magical Discovery'], [91, 'Refugees'], [98, 'Request for Aid'], [100, 'Treasure']];
  const WELL = ['Accident reports are way down.', 'The leak in the roof has been fixed.', 'No vermin infestations to report.', 'You-Know-Who lost their spectacles again.', 'One of your hirelings adopted a stray dog.', 'You received a lovely letter from a friend.', 'Some practical joker has been putting rotten eggs in people\'s boots.', 'Someone thought they saw a ghost.'];
  const PREF = ['Treasure', 'Magical Discovery', 'Friendly Visitors', 'Refugees', 'Guest', 'All Is Well', 'Extraordinary Opportunity', 'Request for Aid', 'Lost Hirelings', 'Criminal Hireling', 'Attack'];
  const eventOf = r => EVENTS.find(x => r <= x[0])[1];
  B.eventOf = eventOf;
  const shutRandom = why => { const b = st(), open = b.special.filter(f => f.shut !== b.turn + 1); if (!open.length) return ''; const f = open[d(open.length) - 1]; f.shut = b.turn + 1; return `the **${fname(f)}** ${why} and can't be used next turn`; };
  // r: a d100 roll (rolled when null); choice: { bribe, seize, send (defenders), pick (0/1 with Inner Peace) }
  B.event = (r, choice = {}, inner) => {
    const b = st(); if (!b) return '';
    let note = '';
    if (r == null) {
      r = d(100);
      if (b.innerPeace) { const r2 = d(100); delete b.innerPeace; const a = eventOf(r), c = eventOf(r2); const k = choice.pick !== undefined ? +choice.pick : (PREF.indexOf(c) < PREF.indexOf(a) ? 1 : 0); note = ` (Inner Peace: ${r} ${a} or ${r2} ${c}, ${k ? c : a} chosen)`; r = k ? r2 : r; }
    }
    const ev = eventOf(r), out = [];
    const lossDice = () => { const n = Math.max(0, 6 - (b.enclosed && b.walls > 0 ? 2 : 0) - (b.lieutenants || 0)), sides = b.armory ? 8 : 6; return { n, sides }; };
    switch (ev) {
      case 'All Is Well': out.push(WELL[d(8) - 1]); break;
      case 'Attack': {
        if (b.guestMonster) { out.push(`a hostile force attacks, but your guest, ${b.guestMonster}, defends the Bastion: no Bastion Defenders are lost. The guest leaves.`); delete b.guestMonster; break; }
        const had = defenders(), { n, sides } = lossDice(), rr = n ? roll(`${n}d${sides}`) : { text: 'no dice', total: 0 };
        const ones = n ? (String(rr.text).match(/\[([\d,]+)\]/) || [, ''])[1].split(',').filter(x => x === '1').length : 0;
        const lost = had ? lose(ones) : 0;
        out.push(`a hostile force attacks and is defeated. ${n}d${sides}${n < 6 ? ` (6 dice${b.enclosed && b.walls ? ', 2 fewer for the walls' : ''}${b.lieutenants ? `, ${b.lieutenants} fewer for the lieutenants` : ''})` : ''}: ${rr.text}: ${had ? `**${lost} Bastion Defender${lost === 1 ? '' : 's'} killed** (${defenders()} left)` : 'no Bastion Defenders'}.`);
        if (!had) { const s = shutRandom('is damaged'); if (s) out.push(s + '.'); }
        if (b.armory) { b.armory = false; out.push('The Armory\'s stock is used up.'); }
        if (b.refugees) { delete b.refugees; out.push('The refugees move on.'); }
        break;
      }
      case 'Criminal Hireling': {
        const cost = d(6) * 100;
        if (choice.bribe && pay(cost, 'the bribe')) out.push(`officials come for a hireling with a criminal past: ${who()} ${verbFor(who(), 'pays')} a **${gp(cost)}** bribe and ${verbFor(who(), 'keeps')} them.`);
        else { const one = b.special.filter(f => FAC[f.key].hire === 1); const f = (one.length ? one : b.special)[d((one.length ? one : b.special).length) - 1]; if (f) { if (FAC[f.key].hire === 1) f.shut = b.turn + 1; out.push(`officials arrest a hireling of the ${fname(f)} (the bribe would have been ${gp(cost)})${FAC[f.key].hire === 1 ? ': it can\'t be used next turn' : ''}; a new one is hired at no cost.`); } else out.push('officials come for a hireling with a criminal past, who is arrested.'); }
        break;
      }
      case 'Extraordinary Opportunity': {
        if (choice.seize && pay(500, 'the opportunity')) { let r2 = d(100); while (eventOf(r2) === 'Extraordinary Opportunity') r2 = d(100); out.push(`a chance to host a festival, fund a great spellcaster or please a noble: ${who()} ${verbFor(who(), 'pays')} **${gp(500)}**, and the attention brings another event (d100 ${r2}):`); out.push(B.event(r2, Object.assign({}, choice, { seize: false }), true)); }
        else out.push('a chance to host a festival, fund a great spellcaster or please a noble (500 GP): declined, nothing happens.');
        break;
      }
      case 'Friendly Visitors': { const n = d(6) * 100; gain(n); out.push(`friendly visitors pay **${gp(n)}** for the brief use of a special facility (orders go on).`); break; }
      case 'Guest': {
        const g = d(4);
        if (g === 1) out.push(`a renowned guest stays 7 days and leaves ${store('Letter of recommendation')} (into storage).`);
        else if (g === 2) { const n = d(6) * 100; gain(n); out.push(`a guest seeks sanctuary from persecution and leaves after 7 days with a gift of **${gp(n)}**.`); }
        else if (g === 3) { b.mercs = (b.mercs || 0) + 1; out.push('a mercenary guest becomes **one more Bastion Defender** (no housing needed) until sent away or killed.'); }
        else { b.guestMonster = choice.monster || 'a Friendly monster'; out.push(`${b.guestMonster} stays as a guest: if the Bastion is attacked it defends it and no Bastion Defenders are lost; then it leaves.`); }
        break;
      }
      case 'Lost Hirelings': { const s = shutRandom('loses its hirelings'); out.push(s ? `${s}; then new ones are hired at no cost.` : 'no special facility to lose.'); break; }
      case 'Magical Discovery': {
        const pool = Object.values(E.ITEMS || {}).filter(x => /^uncommon$/i.test(x.rarity || '') && /potion|scroll/.test(x.type));
        const it = pool.length ? pool[d(pool.length) - 1] : null;
        out.push(it ? `the hirelings discover or create **${store(it.name)}** (an Uncommon potion or scroll; into storage — swap it for another of your choice if you like).` : 'the hirelings discover an Uncommon potion or scroll of your choice.');
        break;
      }
      case 'Refugees': { const n = roll('2d4').total, g = d(6) * 100; gain(g); b.refugees = n; out.push(`${n} refugees seek shelter${b.basic.some(x => x.space !== 'Cramped') ? '' : ' (camped outside: no basic facility is big enough)'} and pay **${gp(g)}** for protection. They stay until you find them a home or the Bastion is attacked.`); break; }
      case 'Request for Aid': {
        const n = Math.min(defenders(), Math.max(0, parseInt(choice.send) || 0));
        if (!n) { out.push('a local leader asks for help (a missing person, brigands...): no Bastion Defenders sent.'); break; }
        const rr = roll(`${n}d6`), full = rr.total >= 10, g = d(6) * 100, got = full ? g : Math.floor(g / 2);
        gain(got); if (!full) lose(1);
        out.push(`a local leader asks for help: ${n} Bastion Defender${n > 1 ? 's' : ''} sent, ${n}d6 ${rr.text} = ${rr.total}: ${full ? `solved, a reward of **${gp(got)}**` : `solved, but the reward is halved to **${gp(got)}** and one Bastion Defender is killed`}.`);
        break;
      }
      case 'Treasure': {
        const t = d(100); let line;
        if (t <= 75) { const v = t <= 40 ? 25 : t <= 63 ? 250 : t <= 73 ? 750 : 2500; line = `an art object worth ${gp(v)}: ${store(`Art object (${v} GP)`)}`; }
        else { const rar = t <= 90 ? 'common' : t <= 98 ? 'uncommon' : 'rare'; const pool = Object.values(E.ITEMS || {}).filter(x => String(x.rarity || '').toLowerCase() === rar && x.type !== 'gift'); const it = pool.length ? pool[d(pool.length) - 1] : null; line = it ? `a ${rar} magic item: ${store(it.name)}` : `a ${rar} magic item of your choice`; }
        out.push(`treasure comes to the Bastion (d100 ${t}): ${line} (into storage).`);
        break;
      }
    }
    const text = `🎲 Bastion event, d100 ${r}${note}: **${ev}**: ${out.join(' ')}`;
    if (!inner) { say(text); save(); }
    return text;
  };

  // ---------- time ----------
  // n days pass for the Bastion's day-counted effects (Charms, Fortify Self, training, the visiting spellcaster...)
  function tick(n) {
    const b = st(); if (!b || n <= 0) return;
    const out = [], t = b.timers || (b.timers = {});
    Object.keys(b.charms || {}).forEach(k => { b.charms[k] -= n; if (b.charms[k] <= 0) { delete b.charms[k]; out.push(`the ${k} Charm fades`); } });
    ['caster', 'battle', 'runes'].forEach(k => { if (t[k]) { t[k] -= n; if (t[k] <= 0) { delete t[k]; out.push(k === 'caster' ? 'the visiting spellcaster leaves' : k === 'battle' ? "the Battle Expert's training wears off" : "the Demiplane's runes fade"); } } });
    ['fortify', 'rites', 'trainer', 'drink'].forEach(k => { if (t[k]) { t[k].days -= n; if (t[k].days <= 0) { const x = t[k]; delete t[k]; out.push(k === 'fortify' ? 'Fortify Self wears off' : k === 'rites' ? 'the Fortifying Rites end' : k === 'drink' ? `${x.name} wears off` : `the ${x.name}'s training wears off`); } } });
    if (t.skill) { t.skill.days -= n; if (t.skill.days <= 0) { if (!t.skill.had && S.skills) S.skills[t.skill.key] = false; out.push(`the Skills Expert's ${NAMES[t.skill.key]} proficiency wears off`); delete t.skill; } }
    b.fruit = 3;
    if (out.length) say(out.join('; ') + '.');
    if (out.length && typeof refreshSheet === 'function') try { refreshSheet(); } catch (e) {}
  }
  B.day = () => { const b = st(); if (!b) return; b.days = (b.days || 0) + 1; tick(1); if (b.days === 7) logMsg(`🏰 7 days have passed since ${b.name}'s last Bastion turn: one is due (🏰 Bastion).`); save(); };
  if (window.Gifts && Gifts.day) { const day = Gifts.day; Gifts.day = function () { const r = day.apply(this, arguments); try { B.day(); } catch (e) { console.error('Bastion.day', e); } return r; }; }

  // ---------- resting in the Bastion ----------
  const CHARMS = { arcaneStudy: 'Identify', sanctuary: 'Healing Word', reliquary: 'Greater Restoration', sanctum: 'Heal', observatory: 'Contact Other Plane' };
  const CHARM_OF = { Identify: 'Arcane Study', 'Healing Word': 'Sanctuary', 'Greater Restoration': 'Reliquary', Heal: 'Sanctum', 'Contact Other Plane': 'Observatory' };
  B.longRest = () => {
    const b = st(); if (!b) return false; if (inFight()) { logMsg('🚫 Not in a fight.'); return false; }
    takeLongRest();
    const got = [];
    Object.entries(CHARMS).forEach(([k, sp]) => { if (has(k) && !b.charms[sp]) { b.charms[sp] = 7; got.push(sp); } });
    if (b.timers.runes && has('demiplane')) { const n = 5 * lvl(), el = $('charTempHP'); if ((parseInt(el.value) || 0) < n) { el.value = n; if (typeof hpChanged === 'function') hpChanged(true); } got.push(`${n} Temporary Hit Points from the Demiplane's runes`); }
    b.rested = { short: false };
    say(`${who()} ${verbFor(who(), 'finishes')} a Long Rest in the Bastion${got.length ? `: ${got.map(x => /Temporary/.test(x) ? x : `the ${CHARM_OF[x]} Charm (${x}, once in 7 days, no slot)`).join('; ')}` : ''}.`);
    save(); return true;
  };
  B.shortRest = () => {
    const b = st(); if (!b) return false; if (inFight()) { logMsg('🚫 Not in a fight.'); return false; }
    const after = () => {
      const got = [], rs = b.rested || (b.rested = {});
      if (has('workshop') && !rs.workshop) { rs.workshop = true; S.fx.heroic = true; got.push('Heroic Inspiration (Workshop)'); }
      if (has('sacristy') && !rs.sacristy) { for (let L = 5; L >= 1; L--) { const sl = S.spellSlots && S.spellSlots[L]; if (sl && (parseInt(sl.used) || 0) > 0) { sl.used--; rs.sacristy = true; got.push(`a level ${L} spell slot (Sacristy)`); if (typeof renderSpellSlots === 'function') renderSpellSlots(); break; } } }
      say(`${who()} ${verbFor(who(), 'finishes')} a Short Rest in the Bastion${got.length ? `: ${got.join(', ')}` : ''}.`); save();
    };
    const p = takeShortRest(); if (p && p.then) return p.then(after); after(); return true;
  };
  if (window.FX && FX.rest) {               // a Long Rest anywhere: the Sanctum's rites; the once-per-Long-Rest benefits come back
    const rest = FX.rest;
    FX.rest = function (kind) {
      const r = rest.apply(this, arguments);
      try {
        const b = st();
        if (b && kind === 'long') {
          b.rested = {};
          const ri = b.timers && b.timers.rites;
          if (ri && ri.to === who()) { const el = $('charTempHP'); if ((parseInt(el.value) || 0) < ri.level) { el.value = ri.level; if (typeof hpChanged === 'function') hpChanged(true); } logMsg(`🕯️ Fortifying Rites (${b.name}'s Sanctum): ${ri.level} Temporary Hit Points.`); }
        }
      } catch (e) { console.error('Bastion rest', e); }
      return r;
    };
  }
  // the Charms: cast with no slot (ItemFX.castFree, js/itemfx.js)
  B.charm = sp => {
    const b = st(); if (!b || !b.charms[sp]) { logMsg(`🚫 ${who()} ${verbFor(who(), 'has')} no ${sp} Charm from a Bastion.`); return false; }
    if (!window.ItemFX || !ItemFX.castFree) return false;
    return ItemFX.castFree(sp, { from: `the ${CHARM_OF[sp]} Charm`, done: () => { delete b.charms[sp]; save(); } });
  };
  B.fruit = cond => {
    const b = st(); if (!b || !has('greenhouse')) return false;
    if (b.fruit === undefined) b.fruit = 3;
    if (b.fruit <= 0) { logMsg('🚫 No Fruit of Restoration left today (three grow back at dawn).'); return false; }
    const list = ['blinded', 'deafened', 'paralyzed', 'poisoned'], c = list.includes(cond) ? cond : list.find(x => S.conditions && S.conditions[x]);
    b.fruit--;
    if (c && S.conditions[c]) setCondition(c, false, 'manual', null, true);
    say(`${who()} ${verbFor(who(), 'eats')} a Fruit of Restoration (Lesser Restoration)${c && !S.conditions[c] ? `: no longer ${cap(c)}` : ''}. ${b.fruit} left today.`); save(); return true;
  };
  B.drink = name => {
    const b = st(), pub = facs('pub')[0]; if (!b || !pub) return false;
    const on = [].concat(pub.opt.beverage || []); const n = on.find(x => x === name) || on[0]; if (!n) return false;
    b.timers.drink = { name: n, days: 1 };
    say(`${who()} ${verbFor(who(), 'drinks')} a pint of **${n}**: ${BEVERAGES[n]}.`); save(); return true;
  };
  // the Meditation Chamber's saves, the Pub's Positive Reinforcement, the Battle Expert's Reaction
  if (typeof window.advSources === 'function') {
    const adv = window.advSources;
    window.advSources = function (key) {
      const out = adv.apply(this, arguments);
      try { const f = st() && st().timers && st().timers.fortify; if (f && f.saves.some(a => key === `save_${a}`) && !out.includes('Fortify Self')) out.push('Fortify Self'); } catch (e) {}
      return out;
    };
  }
  if (window.SpellFX && SpellFX.resist) { const res = SpellFX.resist; SpellFX.resist = function () { const out = res.apply(this, arguments); try { const t = st() && st().timers && st().timers.drink; if (t && t.name === 'Positive Reinforcement') out.push('necrotic'); } catch (e) {} return out; }; }
  if (window.FX && FX.incoming) {
    const inc = FX.incoming;
    FX.incoming = function (parts, ctx, ...rest) {
      const out = inc.call(this, parts, ctx, ...rest);
      try {
        const t = st() && st().timers;
        if (t && t.battle && ctx && ctx.attack && out && out.total > 0 && FX.reactionFree && FX.reactionFree()) {
          const r = d(4), cut = Math.min(out.total, r); FX.useReaction(); out.total -= cut; out.notes.push(`Battle Expert training: a Reaction takes ${cut} off (1d4 ${r})`);
        }
      } catch (e) { console.error(e); }
      return out;
    };
  }
  B.claimAll = () => { const b = st(); if (!b) return; while (b.storage.length) B.claim(0); };
  B.divest = () => { if (!st()) return false; const n = st().name; delete S.fx.bastion; logMsg(`🏚️ ${who()} ${verbFor(who(), 'gives')} up ${n}: the hirelings are released and the place is abandoned.`); save(); return true; };

  // ---------- the window ----------
  const opt = (v, l, sel) => `<option value="${esc(String(v))}" ${sel ? 'selected' : ''}>${esc(l)}</option>`;
  const orderUI = (f, i) => {
    const b = st();
    if (f.shut === b.turn + 1) return '<span class="tiny muted">shut on the next turn</span>';
    if (f.work) return `<span class="tiny muted">${esc(f.work.label)}: ${f.work.left} days left</span>`;
    const early = f.key !== 'sacristy' && lvl() < 9;      // crafting a magic item takes level 9 (run() checks it too)
    const os = ORD[f.key].filter(o => !(o[0] === 'magic' && early)).map(o => opt(o[0], o[1]));
    let x = '';
    const items = key => B.craftable(key).map(def => opt(def.id, `${def.name} (${def.rarity}; ${craftCost(def)[0]} days, ${craftCost(def)[1]} GP)`)).join('');
    if (['arcaneStudy', 'smithy', 'workshop', 'sacristy'].includes(f.key) && !early) x += ` <select data-o="itemId" title="Magic item to craft">${opt('', '(magic item)')}${items(f.key)}</select>`;
    if (f.key === 'smithy') x += ` <select data-o="item">${opt('', "(Smith's Tools item)")}${toolItems("Smith's Tools").map(n => opt(n, n)).join('')}</select>`;
    if (f.key === 'workshop') x += ` <select data-o="item">${opt('', '(gear)')}${[...new Set((f.opt.tools || []).flatMap(toolItems))].map(n => opt(n, n)).join('')}</select>`;
    if (f.key === 'laboratory') x += ` <select data-o="item">${['Burnt Othur Fumes', 'Essence of Ether', 'Torpor'].concat(toolItems("Alchemist's Supplies")).map(n => opt(n, n)).join('')}</select>`;
    if (f.key === 'greenhouse') x += ` <select data-o="item">${["Assassin's Blood", 'Malice', 'Pale Tincture', 'Truth Serum'].map(n => opt(n, n)).join('')}</select>`;
    if (f.key === 'garden') x += ` <select data-o="pick">${(GARDEN[f.opt.garden] || []).map((g, k) => opt(k, g[0])).join('')}</select> <select data-o="garden" title="new type (Change)">${Object.keys(GARDEN).map(g => opt(g, g, g === f.opt.garden)).join('')}</select>`;
    if (f.key === 'storehouse') x += ` <input data-o="item" placeholder="goods (buy)" list="itemNames" style="width:110px"> <select data-o="slot">${opt('', '(stored goods to sell)')}${b.storage.map((s, k) => gear(s.name) ? opt(k, `${s.qty} × ${s.name}`) : '').join('')}</select> <input data-o="qty" type="number" min="1" value="1" style="width:46px">`;
    if (f.key === 'menagerie') x += ` <select data-o="creature">${Object.entries(BEASTS).map(([n, v]) => opt(n, `${n} (${v[0] === 'L' ? 'Large' : v[0] === 'M' ? 'Medium' : 'Small'}, ${v[1]} GP)`)).join('')}</select>`;
    if (f.key === 'trainingArea') x += ` <select data-o="trainer">${Object.keys(TRAINERS).map(n => opt(n, n, n === f.opt.trainer)).join('')}</select> <select data-o="skill">${['acrobatics', 'athletics', 'performance', 'sleight', 'stealth'].map(k => opt(k, NAMES[k])).join('')}</select>`;
    if (f.key === 'scriptorium') x += ` <input data-o="spell" placeholder="spell (scroll)" style="width:100px"> <input data-o="title" placeholder="title" style="width:80px">`;
    if (f.key === 'sacristy') x += ` <select data-o="gp">${[0, 100, 200, 300, 400, 500].map(n => opt(n, n ? `+${n} GP (+${n / 100}d8)` : 'plain Holy Water')).join('')}</select>`;
    if (f.key === 'sanctuary') x += ` <select data-o="item">${opt('holy', 'Holy Symbol')}${opt('druid', 'Druidic Focus')}</select>`;
    if (['library', 'trophyRoom', 'archive', 'pub'].includes(f.key)) x += ` <input data-o="topic" placeholder="topic" style="width:110px">`;
    return `<select data-ord="${i}">${opt('', '(no order)')}${os.join('')}</select>${x}`;
  };
  B.open = () => {
    const b = st();
    if (!b) {
      const L = lvl(), n = B.slots(L);
      openModal('🏰 Bastion', L < 5 ? `<p>${esc(who())} ${verbFor(who(), 'is')} level ${L}. A character gets a Bastion at <strong>level 5</strong> (DMG chapter 8), if the DM allows Bastions.</p>` : `
        <p class="tiny muted">A Bastion is ${esc(whose(who()))} home and stronghold: two basic facilities, ${n} special facilities at level ${L}, hirelings who carry out orders every 7 days.</p>
        <div class="tiny"><label>Name <input id="bsName" value="${esc(whose(who(), 'Your'))} Bastion"></label></div>
        <div class="tiny" style="margin-top:4px">Basic facilities: <select id="bsB1">${B.BASIC.map(k => opt(k, k + ' (Cramped)', k === 'Bedroom')).join('')}</select> <select id="bsB2">${B.BASIC.map(k => opt(k, k + ' (Roomy)', k === 'Kitchen')).join('')}</select></div>
        <div class="tiny" style="margin-top:4px">Special facilities (${n}): ${Array.from({ length: n }, (_, k) => `<select class="bsS">${opt('', '(choose)')}${Object.entries(FAC).filter(([key]) => !B.qualifies(key)).map(([key, f]) => opt(key, `${f.name} (level ${f.level}, ${f.order})`)).join('')}</select>`).join(' ')}</div>
        <div style="margin-top:8px"><button class="mini-btn" id="bsFound">🏰 Found the Bastion</button></div>`);
      const fb = $('bsFound'); if (fb) fb.onclick = () => { const sp = [...document.querySelectorAll('#modalContent .bsS')].map(s => s.value).filter(Boolean); const nm = $('bsName').value, b1 = $('bsB1').value, b2 = $('bsB2').value; closeModal(); if (B.found(nm, [b1, b2], sp)) B.open(); };
      return;
    }
    B.sync();
    const due = (b.days || 0) >= 7 ? ` · <strong>a Bastion turn is due</strong>` : '';
    const fac = b.special.map((f, i) => { const D = FAC[f.key]; return `<div class="tracker-item" style="display:block"><strong>${esc(fname(f))}</strong> <span class="tiny muted">${D.order} · ${f.vast ? 'Vast' : D.space} · ${D.hire} hireling${D.hire > 1 ? 's' : ''}${f.key === 'barrack' ? ` · ${b.defenders}/${barrackRoom()} defenders housed` : ''}${f.key === 'garden' ? ` · ${f.opt.garden}${f.vast ? ' + ' + (f.opt.garden2 || f.opt.garden) : ''}` : ''}${f.key === 'trainingArea' ? ` · ${f.opt.trainer}` : ''}${f.key === 'guildhall' ? ` · ${f.opt.guild}` : ''}${f.key === 'pub' ? ` · on tap: ${[].concat(f.opt.beverage).join(', ')}` : ''}</span>
      <div class="tiny">${esc(D.text || '')}</div><div class="tiny" style="margin-top:3px">${orderUI(f, i)}${D.grow && !f.vast ? ` <button class="mini-btn ghost" data-bs="enlarge:${i}" title="${esc(D.grow)}">Enlarge (2,000 GP)</button>` : ''}${b.swaps > 0 ? ` <button class="mini-btn ghost" data-bs="swapui:${i}">Replace</button>` : ''}</div></div>`; }).join('');
    const charms = Object.keys(b.charms || {}).map(sp => `<button class="mini-btn" data-bs="charm:${esc(sp)}">✨ ${esc(sp)} (${b.charms[sp]} days)</button>`).join(' ');
    const t = b.timers || {};
    const effects = [t.fortify ? `Fortify Self: Advantage on ${t.fortify.saves.map(a => a.toUpperCase()).join(' and ')} saves (${t.fortify.days} days)` : '', t.skill ? `Skills Expert: ${NAMES[t.skill.key]} (${t.skill.days} days)` : '', t.battle ? `Battle Expert (${t.battle} days)` : '', t.trainer ? `${t.trainer.name} (${t.trainer.days} days)` : '', t.rites ? `Fortifying Rites for ${t.rites.to} (${t.rites.days} days)` : '', t.runes ? `Demiplane runes (${t.runes} days)` : '', t.caster ? `a visiting spellcaster (${t.caster} days)` : '', t.drink ? `${t.drink.name} (today)` : '', b.army ? `an army of ${b.army.guards} Guards` : '', b.guestMonster ? `guest: ${b.guestMonster}` : '', b.refugees ? `${b.refugees} refugees` : ''].filter(Boolean);
    openModal(`🏰 ${b.name}`, `
      <p class="tiny muted">${b.turn ? `Bastion turn ${b.turn}` : 'No Bastion turn yet'} · ${b.days || 0} day${b.days === 1 ? '' : 's'} since ${b.turn ? 'the last turn' : 'it was founded'} (a turn every 7 days)${due} · Bastion Defenders: <strong>${defenders()}</strong>${b.mercs ? ` (${b.mercs} mercenary)` : ''}${b.beasts.length ? ` · Menagerie: ${b.beasts.map(x => x.name).join(', ')}` : ''}${b.lieutenants ? ` · ${b.lieutenants} lieutenants` : ''}${b.armory ? ' · Armory stocked' : ''}${b.walls ? ` · ${b.walls} squares of wall${b.enclosed ? ' (enclosing)' : ''}` : ''}</p>
      <div class="tiny">Basic: ${b.basic.map((x, i) => `${esc(x.kind)} (${x.space})${GROW[x.space] ? ` <a href="#" data-bs="growb:${i}">enlarge to ${GROW[x.space][0]} (${GROW[x.space][1].toLocaleString('en-US')} GP, ${GROW[x.space][2]} days)</a>` : ''}`).join(', ')}${b.build.length ? ` · Building: ${b.build.map(x => `${esc(x.what)} (${x.left} days)`).join(', ')}` : ''}</div>
      ${fac}
      ${B.free() ? `<div class="tiny" style="margin-top:4px">New special facility (${B.free()} free): <select id="bsAdd">${Object.entries(FAC).filter(([k]) => !B.qualifies(k)).map(([k, f]) => opt(k, `${f.name} (level ${f.level})`)).join('')}</select> <button class="mini-btn" data-bs="add">Add</button></div>` : ''}
      <div style="margin-top:6px"><button class="mini-btn" data-bs="turn">▶ Take the Bastion turn (the orders above)</button> <button class="mini-btn" data-bs="maintain">🛠 Maintain (or away): roll an event</button></div>
      <div class="tiny" style="margin-top:6px"><button class="mini-btn ghost" data-bs="long">⛺ Long Rest in the Bastion</button> <button class="mini-btn ghost" data-bs="short">🏕️ Short Rest in the Bastion</button>${has('greenhouse') ? ` <button class="mini-btn ghost" data-bs="fruit">🍎 Fruit of Restoration (${b.fruit === undefined ? 3 : b.fruit} today)</button>` : ''}${has('pub') ? ` <button class="mini-btn ghost" data-bs="drink">🍺 A pint of ${esc([].concat(facs('pub')[0].opt.beverage)[0])}</button>` : ''} ${charms}</div>
      ${effects.length ? `<div class="tiny" style="margin-top:4px">Now: ${esc(effects.join(' · '))}</div>` : ''}
      ${b.storage.length ? `<div class="tiny" style="margin-top:6px"><strong>Storage</strong>: ${b.storage.map((s, i) => `${s.qty > 1 ? s.qty + ' × ' : ''}${esc(s.name)} <a href="#" data-bs="claim:${i}">take</a>`).join(' · ')} <button class="mini-btn ghost" data-bs="claimall">Take all</button></div>` : ''}
      <div class="tiny" style="margin-top:6px">Build: <select id="bsBK">${B.BASIC.map(k => opt(k, k)).join('')}</select> <select id="bsBS">${Object.entries(BUILD).map(([s, c]) => opt(s, `${s} (${c[0]} GP, ${c[1]} days)`)).join('')}</select> <button class="mini-btn ghost" data-bs="build">Build</button> · walls <input id="bsW" type="number" min="1" value="4" style="width:44px"> squares (250 GP, 10 days each) <button class="mini-btn ghost" data-bs="walls">Build walls</button> <label><input type="checkbox" id="bsEnc" ${b.enclosed ? 'checked' : ''}> the walls enclose the Bastion</label></div>
      <p class="tiny muted" style="margin-top:6px">Events from Maintain may ask: <label><input type="checkbox" id="bsBribe"> pay a criminal hireling's bribe</label> <label><input type="checkbox" id="bsSeize"> seize an extraordinary opportunity (500 GP)</label> <label>send <input id="bsSend" type="number" min="0" value="${Math.min(2, defenders())}" style="width:40px"> defenders to a request for aid</label>.</p>
      <div class="tiny" style="margin-top:10px;text-align:right"><a href="#" data-bs="divest" style="color:var(--accent)">🏚️ Give up the Bastion</a></div>`);
    document.querySelectorAll('#modalContent [data-bs]').forEach(el => {
      el.onclick = ev => {
        ev.preventDefault(); const [cmd, a] = el.dataset.bs.split(':');
        const choice = { bribe: $('bsBribe') && $('bsBribe').checked, seize: $('bsSeize') && $('bsSeize').checked, send: $('bsSend') ? +$('bsSend').value : 0 };
        if ($('bsEnc')) b.enclosed = $('bsEnc').checked;
        const orders = [...document.querySelectorAll('#modalContent [data-ord]')].map(sel => { if (!sel.value) return null; const o = { i: +sel.dataset.ord, id: sel.value }; sel.parentElement.querySelectorAll('[data-o]').forEach(x => { if (x.value !== '') o[x.dataset.o] = x.value; }); return o; }).filter(Boolean);
        const addK = $('bsAdd') ? $('bsAdd').value : null, bk = $('bsBK') && $('bsBK').value, bsz = $('bsBS') && $('bsBS').value, w = $('bsW') && $('bsW').value;
        closeModal();
        if (cmd === 'turn') { if (!orders.length) { logMsg('🏰 No order chosen: use Maintain to keep the Bastion running.'); } else B.turn(orders); }
        else if (cmd === 'maintain') B.turn([], { maintain: true, choice });
        else if (cmd === 'enlarge') B.enlarge(+a); else if (cmd === 'growb') B.enlargeBasic(+a);
        else if (cmd === 'add') B.addSpecial(addK);
        else if (cmd === 'swapui') { const k = prompt(`Replace the ${fname(b.special[+a])} with which facility? (${Object.entries(FAC).filter(([key]) => !B.qualifies(key)).map(([, f]) => f.name).join(', ')})`, ''); const key = k && Object.keys(FAC).find(x => norm(FAC[x].name) === norm(k)); if (key) B.swap(+a, key); }
        else if (cmd === 'long') B.longRest(); else if (cmd === 'short') B.shortRest(); else if (cmd === 'fruit') B.fruit(); else if (cmd === 'drink') B.drink();
        else if (cmd === 'charm') B.charm(a); else if (cmd === 'claim') B.claim(+a); else if (cmd === 'claimall') B.claimAll();
        else if (cmd === 'build') B.build(bk, bsz); else if (cmd === 'walls') B.walls(w);
        else if (cmd === 'divest') { if (confirm(`Give up ${b.name}? This can't be undone.`)) B.divest(); return; }
        if (!['charm'].includes(cmd)) setTimeout(() => { if ($('modalOverlay').style.display !== 'flex') B.open(); }, 0);
      };
    });
  };
  B.extras = () => {
    const out = [];
    try {
      const b = st();
      if (!b && lvl() < 5) return out;
      out.push({ id: 'fx:Bastion', name: 'Bastion', cost: 'free', own: true, icon: '🏰', text: b ? `${b.name}: orders, events, storage, resting there.${(b.days || 0) >= 7 ? ' A Bastion turn is due.' : ''}` : 'Found a Bastion (DMG chapter 8): from level 5.', run: B.open });
      if (b) Object.keys(b.charms || {}).forEach(sp => { const s = E.findSpell(sp), c = s && s.castTime; if (!s || !['action', 'bonus'].includes(c)) return; out.push({ id: `fx:Bastion charm ${sp}`, name: `Charm: ${sp}`, cost: c, own: true, spends: true, icon: '✨', text: `${CHARM_OF[sp]} Charm: cast ${sp} with no spell slot (${b.charms[sp]} days left).`, run: () => B.charm(sp) }); });
    } catch (e) { console.error('Bastion.extras', e); }
    return out;
  };
})();
