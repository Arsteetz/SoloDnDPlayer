// =====================================================================
// CHARACTER BUILDER: a step-by-step creator in the style of BG3.
// Species → Class → Background → Abilities (standard array, point buy, roll, manual)
// with the 2024 background bonus → Skills (class and species picks) → Equipment
// (class + background kits) → Spells → Name, then it fills the sheet and runs Sync.
// Open it with Builder.open(). It always makes a NEW character on an empty sheet: the
// character that was on screen is kept in the saved characters (👥 Characters, js/party.js).
// Everything it writes stays editable on the sheet.
// =====================================================================
(function () {
  'use strict';
  const BLD = window.Builder = {};
  const ARRAY = [15, 14, 13, 12, 10, 8];
  const PB_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const PB_BUDGET = 27;
  // Which abilities matter most for each class (used to suggest scores and the background bonus).
  const PRIORITY = {
    Barbarian: ['str', 'con', 'dex', 'wis', 'cha', 'int'], Bard: ['cha', 'dex', 'con', 'wis', 'int', 'str'],
    Cleric: ['wis', 'con', 'str', 'dex', 'cha', 'int'], Druid: ['wis', 'con', 'dex', 'int', 'cha', 'str'],
    Fighter: ['str', 'con', 'dex', 'wis', 'cha', 'int'], Monk: ['dex', 'wis', 'con', 'str', 'int', 'cha'],
    Paladin: ['str', 'cha', 'con', 'wis', 'dex', 'int'], Ranger: ['dex', 'wis', 'con', 'str', 'int', 'cha'],
    Rogue: ['dex', 'con', 'int', 'wis', 'cha', 'str'], Sorcerer: ['cha', 'con', 'dex', 'wis', 'int', 'str'],
    Warlock: ['cha', 'con', 'dex', 'wis', 'int', 'str'], Wizard: ['int', 'con', 'dex', 'wis', 'cha', 'str']
  };
  // Starting equipment (SRD 5.2). Each option: items [qty, name] and gold.
  const CLASS_KITS = {
    Barbarian: [{ items: [[1, 'Greataxe'], [4, 'Handaxe'], [1, "Explorer's Pack"]], gp: 15 }, { items: [], gp: 75 }],
    Bard: [{ items: [[1, 'Leather Armor'], [2, 'Dagger'], [1, 'Musical Instrument'], [1, "Entertainer's Pack"]], gp: 19 }, { items: [], gp: 90 }],
    Cleric: [{ items: [[1, 'Chain Shirt'], [1, 'Shield'], [1, 'Mace'], [1, 'Holy Symbol'], [1, "Priest's Pack"]], gp: 7 }, { items: [], gp: 110 }],
    Druid: [{ items: [[1, 'Leather Armor'], [1, 'Shield'], [1, 'Sickle'], [1, 'Quarterstaff'], [1, "Explorer's Pack"], [1, 'Herbalism Kit']], gp: 9 }, { items: [], gp: 50 }],
    Fighter: [{ items: [[1, 'Chain Mail'], [1, 'Greatsword'], [1, 'Flail'], [8, 'Javelin'], [1, "Dungeoneer's Pack"]], gp: 4 },
      { items: [[1, 'Studded Leather Armor'], [1, 'Scimitar'], [1, 'Shortsword'], [1, 'Longbow'], [20, 'Arrows'], [1, 'Quiver'], [1, "Dungeoneer's Pack"]], gp: 11 }, { items: [], gp: 155 }],
    Monk: [{ items: [[1, 'Spear'], [5, 'Dagger'], [1, "Artisan's Tools"], [1, "Explorer's Pack"]], gp: 11 }, { items: [], gp: 50 }],
    Paladin: [{ items: [[1, 'Chain Mail'], [1, 'Shield'], [1, 'Longsword'], [6, 'Javelin'], [1, 'Holy Symbol'], [1, "Priest's Pack"]], gp: 9 }, { items: [], gp: 150 }],
    Ranger: [{ items: [[1, 'Studded Leather Armor'], [1, 'Scimitar'], [1, 'Shortsword'], [1, 'Longbow'], [20, 'Arrows'], [1, 'Quiver'], [1, 'Druidic Focus'], [1, "Explorer's Pack"]], gp: 7 }, { items: [], gp: 150 }],
    Rogue: [{ items: [[1, 'Leather Armor'], [2, 'Dagger'], [1, 'Shortsword'], [1, 'Shortbow'], [20, 'Arrows'], [1, 'Quiver'], [1, "Thieves' Tools"], [1, "Burglar's Pack"]], gp: 8 }, { items: [], gp: 100 }],
    Sorcerer: [{ items: [[1, 'Spear'], [2, 'Dagger'], [1, 'Arcane Focus'], [1, "Dungeoneer's Pack"]], gp: 28 }, { items: [], gp: 50 }],
    Warlock: [{ items: [[1, 'Leather Armor'], [1, 'Sickle'], [2, 'Dagger'], [1, 'Arcane Focus'], [1, 'Book (occult lore)'], [1, "Scholar's Pack"]], gp: 15 }, { items: [], gp: 100 }],
    Wizard: [{ items: [[2, 'Dagger'], [1, 'Quarterstaff'], [1, 'Robe'], [1, 'Spellbook'], [1, "Scholar's Pack"]], gp: 5 }, { items: [], gp: 55 }]
  };
  const kitsOf = cls => CLASS_KITS[cls] || (CLASSES[cls] || {}).kits || [];   // a content pack's class brings its own (kits: [...])
  // Background kits (option A) live with the backgrounds: js/data.js, and content packs for the rest.
  const bgKitOf = bg => (BACKGROUNDS[bg] || {}).kit || null;
  const BG_KITS = {}; Object.keys(BACKGROUNDS).forEach(k => { if (bgKitOf(k)) BG_KITS[k] = bgKitOf(k); });   // for Builder.rules
  const ARMOR = {
    'Padded Armor': { base: 11, dex: 99, cat: 'light' }, 'Leather Armor': { base: 11, dex: 99, cat: 'light' }, 'Studded Leather Armor': { base: 12, dex: 99, cat: 'light' },
    'Hide Armor': { base: 12, dex: 2, cat: 'medium' }, 'Chain Shirt': { base: 13, dex: 2, cat: 'medium' }, 'Scale Mail': { base: 14, dex: 2, cat: 'medium' },
    'Breastplate': { base: 14, dex: 2, cat: 'medium' }, 'Half Plate Armor': { base: 15, dex: 2, cat: 'medium' },
    'Ring Mail': { base: 14, dex: 0, cat: 'heavy' }, 'Chain Mail': { base: 16, dex: 0, cat: 'heavy' }, 'Splint Armor': { base: 17, dex: 0, cat: 'heavy' }, 'Plate Armor': { base: 18, dex: 0, cat: 'heavy' }
  };
  // 2024 cantrips known and prepared spells by level (index 0 = level 1).
  const CANTRIPS = { Bard: [2, 4, 10], Cleric: [3, 4, 10], Druid: [2, 4, 10], Sorcerer: [4, 4, 10], Warlock: [2, 4, 10], Wizard: [3, 4, 10] };
  const PREPARED = {
    Bard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    Cleric: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    Druid: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    Paladin: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
    Ranger: [2, 3, 4, 5, 6, 6, 7, 7, 9, 9, 10, 10, 11, 11, 12, 12, 14, 14, 15, 15],
    Sorcerer: [2, 4, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 17, 18, 18, 19, 20, 21, 22],
    Warlock: [2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15],
    Wizard: [4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 16, 17, 18, 19, 21, 22, 23, 24, 25]
  };
  // Well-loved picks offered first by default (anything can be swapped).
  const STAPLES = {
    Bard: ['Vicious Mockery', 'Minor Illusion', 'Healing Word', 'Dissonant Whispers', 'Faerie Fire', 'Charm Person', 'Heroism', 'Hold Person', 'Shatter', 'Invisibility'],
    Cleric: ['Sacred Flame', 'Guidance', 'Thaumaturgy', 'Healing Word', 'Bless', 'Cure Wounds', 'Guiding Bolt', 'Shield of Faith', 'Spiritual Weapon', 'Aid', 'Hold Person', 'Lesser Restoration', 'Spirit Guardians', 'Revivify'],
    Druid: ['Produce Flame', 'Guidance', 'Healing Word', 'Cure Wounds', 'Entangle', 'Faerie Fire', 'Moonbeam', 'Lesser Restoration', 'Call Lightning'],
    Paladin: ['Bless', 'Cure Wounds', 'Shield of Faith', 'Heroism', 'Aid', 'Find Steed'],
    Ranger: ["Hunter's Mark", 'Cure Wounds', 'Goodberry', 'Ensnaring Strike', 'Pass without Trace', 'Lesser Restoration'],
    Sorcerer: ['Fire Bolt', 'Ray of Frost', 'Mage Hand', 'Prestidigitation', 'Light', 'Magic Missile', 'Shield', 'Burning Hands', 'Scorching Ray', 'Misty Step', 'Fireball'],
    Warlock: ['Eldritch Blast', 'Minor Illusion', 'Hex', 'Hellish Rebuke', 'Armor of Agathys', 'Misty Step', 'Hold Person'],
    Wizard: ['Fire Bolt', 'Mage Hand', 'Ray of Frost', 'Light', 'Magic Missile', 'Shield', 'Mage Armor', 'Sleep', 'Detect Magic', 'Burning Hands', 'Misty Step', 'Scorching Ray', 'Hold Person', 'Invisibility', 'Fireball', 'Counterspell']
  };
  // Subclass spells that are always prepared and don't count against your prepared spells (SRD 5.2).
  const SUBCLASS_SPELLS = {
    'Life Domain': { 3: ['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration'], 5: ['Mass Healing Word', 'Revivify'], 7: ['Death Ward', 'Guardian of Faith'], 9: ['Mass Cure Wounds', 'Raise Dead'] },
    'Oath of Devotion': { 3: ['Protection from Evil and Good', 'Shield of Faith'], 5: ['Aid', 'Zone of Truth'], 9: ['Beacon of Hope', 'Dispel Magic'], 13: ['Freedom of Movement', 'Guardian of Faith'], 17: ['Commune', 'Flame Strike'] },
    'Fiend Patron': { 3: ['Burning Hands', 'Command', 'Scorching Ray', 'Suggestion'], 5: ['Fireball', 'Stinking Cloud'], 7: ['Fire Shield', 'Wall of Fire'], 9: ['Geas', 'Insect Plague'] },
    'Draconic Sorcery': { 3: ['Alter Self', 'Chromatic Orb', 'Command', "Dragon's Breath"], 5: ['Fear', 'Fly'], 7: ['Arcane Eye', 'Charm Monster'], 9: ['Legend Lore', 'Summon Dragon'] }
  };
  const ICON = { Barbarian: '🪓', Bard: '🎻', Cleric: '✝️', Druid: '🌿', Fighter: '⚔️', Monk: '👊', Paladin: '🛡️', Ranger: '🏹', Rogue: '🗡️', Sorcerer: '🔥', Warlock: '👁️', Wizard: '📘',
    Dragonborn: '🐉', Dwarf: '⛏️', Elf: '🧝', Gnome: '🔧', Goliath: '🗻', Halfling: '🍀', Human: '🧑', Orc: '💪', Tiefling: '😈', Acolyte: '🙏', Criminal: '🦹', Sage: '📜', Soldier: '🎖️',
    Artisan: '🔨', Charlatan: '🎭', Entertainer: '🎪', Farmer: '🌾', Guard: '💂', Guide: '🧭', Hermit: '🕯️', Merchant: '💰', Noble: '👑', Sailor: '⚓', Scribe: '✒️', Wayfarer: '🥾',
    // Pack classes, species and backgrounds (modules/packs.js); a name no pack loads is simply unused
    Thaumaturge: '🔮', Zephyr: '🌪️', Magus: '🪄', 'Warrior Sidekick': '🪖', 'Expert Sidekick': '🧰', 'Spellcaster Sidekick (Mage)': '✨', 'Spellcaster Sidekick (Healer)': '🩹', 'Spellcaster Sidekick (Prodigy)': '🌟',
    Aasimar: '😇', Baabaa: '🐑', Dungeonborn: '🧱', Grimalkin: '🐈‍⬛', Bariaur: '🐐', 
    Dhampir: '🧛', Hexblood: '🧙‍♀️', Lupin: '🐺', Reborn: '🧟',
    'Chondathan Freebooter': '🏴‍☠️', 'Dead Magic Dweller': '🕳️', 'Dragon Cultist': '🐲', 'Emerald Enclave Caretaker': '🌳', 'Flaming Fist Mercenary': '✊', 'Genie Touched': '🧞', Harper: '🕵️',
    'Ice Fisher': '🎣', 'Knight of the Gauntlet': '🧤', "Lords' Alliance Vassal": '🏰', 'Moonwell Pilgrim': '🌕', 'Mulhorandi Tomb Raider': '🏺', Mythalkeeper: '💠', 'Purple Dragon Squire': '🐎',
    'Rashemi Wanderer': '🐻', 'Shadowmasters Exile': '🥷', 'Spellfire Initiate': '☄️', 'Zhentarim Mercenary': '🐍', Carouser: '🍻', 'Vampire Devotee': '🩸', 'Vampire Survivor': '🧄',
    'Lorwyn Expert': '🌞', 'Shadowmoor Expert': '🌑', 'Agent of the Ninth Quill': '🪶', 'Bejeweled Conclave Spy': '💎', 'Cosmic Dawn Experiment': '🌌', 'Covenant of the Grave Recruit': '🪦',
    'Crucible Storm Chaser': '⛈️', 'Familiar Trainer': '🦉', 'Horizon Weaver Initiate': '🌅', 'Phantasmic Circus Trouper': '🤡', 'Seer Apprentice': '👁️‍🗨️', 'Ward of the Sheltering Hands': '🤲',
    'Haunted One': '👻', Investigator: '🔍', 'Mist Wanderer': '🌫️', 'Spirit Medium': '📿' };
  // Subclass icons for the Subclass list (core SRD and pack subclasses)
  const SUB_ICON = {
    'Path of the Berserker': '😤', 'Path of the Wild Heart': '🐾', 'Path of the World Tree': '🌳', 'Path of the Zealot': '⚡', 'Path of Blood': '🩸',
    'College of Lore': '📚', 'College of Dance': '💃', 'College of Glamour': '🌸', 'College of Valor': '🎺', 'College of Lullabies': '🌙', 'Death Caller': '💀', 'College of the Moon': '🌕', 'College of Spirits': '👻',
    'Life Domain': '💖', 'Light Domain': '☀️', 'Trickery Domain': '🃏', 'War Domain': '⚔️', 'Spiritfarer Domain': '⛵', 'Knowledge Domain': '📖', 'Arcana Domain': '🔯', 'Grave Domain': '⚰️', 'Dragon Domain': '🐲',
    'Circle of the Land': '🏞️', 'Circle of the Moon': '🌙', 'Circle of the Sea': '🌊', 'Circle of the Stars': '⭐',
    'Champion': '🏆', 'Battle Master': '♟️', 'Eldritch Knight': '🔮', 'Psi Warrior': '🧠', 'Banneret': '🚩', 'Arcane Archer': '🏹',
    'Warrior of the Open Hand': '✋', 'Warrior of Mercy': '🩺', 'Warrior of Shadow': '🌑', 'Warrior of the Elements': '🌀', 'Warrior of the Mystic Arts': '☯️',
    'Oath of Devotion': '🕊️', 'Oath of Glory': '🏅', 'Oath of the Ancients': '🌿', 'Oath of Vengeance': '⚖️', 'Oath of the Noble Genies': '🧞', 'Oath of the Moon': '🌗',
    'Hunter': '🎯', 'Beast Master': '🐺', 'Fey Wanderer': '🧚', 'Gloom Stalker': '🌘', 'Snare Setter': '🪤', 'Winter Walker': '❄️', 'Hollow Warden': '🌲', 'Rancher': '🤠',
    'Thief': '💰', 'Arcane Trickster': '🎩', 'Assassin': '🗡️', 'Soulknife': '🔪', 'Scion of the Three': '🔱', 'Phantom': '👤',
    'Draconic Sorcery': '🐉', 'Aberrant Sorcery': '🐙', 'Clockwork Sorcery': '⚙️', 'Wild Magic Sorcery': '🎲', 'Changeling': '🎭', 'Spellfire Sorcery': '🔥', 'Shadow Sorcery': '🌚',
    'Fiend Patron': '😈', 'Archfey Patron': '🧚', 'Celestial Patron': '😇', 'Great Old One Patron': '🦑', 'Dungeon Master Patron': '🗝️', 'Vestige Patron': '🕯️', 'Undead Patron': '💀',
    'Evoker': '💥', 'Abjurer': '🛡️', 'Diviner': '👁️', 'Illusionist': '🌈', 'Bladesinger': '🗡️', 'Conjurer': '🌀', 'Enchanter': '💫', 'Necromancer': '☠️', 'Transmuter': '⚗️',
    'Astrology': '♈', 'Cartomancy': '🃏', 'Chandlery': '🕯️', 'Crystalmancy': '💎', 'Oneiromancy': '💤', 'Tasseography': '🍵', 'Nimamancy': '🧵',
    'Adamant Arrow': '🏹', 'Battle Dancer': '💃', 'Dragoon': '🐉', 'Lashing Scourge': '🪢', 'Martial Artist': '🥋', 'Necrodancer': '💀', 'Neverlander': '🌠', 'Serpent Souled': '🐍', 'Weave Dancer': '🕸️', 'Rime Skater': '⛸️',
    'Arcane Order': '📐', "Heaven's Guard": '👼', 'Knights Stygian': '⛓️', 'Shadow Court': '🦇', 'Sidereal Cabal': '🌌', 'Sylvan Circle': '🍃', 'Coven Sworn': '🧙‍♀️' };
  BLD.icon = n => ICON[n] || '';   // also used by the sidekick picker (js/sidekick.js)
  const STEPS = [['species', 'Species'], ['class', 'Class'], ['background', 'Background'], ['abilities', 'Abilities'], ['skills', 'Skills'], ['equipment', 'Equipment'], ['spells', 'Spells'], ['name', 'Name & finish']];
  const mod = v => Math.floor((v - 10) / 2);
  const SP = () => (window.SRDEngine && SRDEngine.spellsFor) ? SRDEngine : null;
  const FW = () => (window.SRDEngine && SRDEngine.features && SRDEngine.features.WEAPONS) || {};

  let st = null;   // the build in progress

  // ---------- the rules the build follows ----------
  function casterOf(cls) { return (CLASSES[cls] || {}).caster || null; }
  function maxSpellLevel(cls, L) {
    const c = casterOf(cls); if (!c) return 0;
    if (Array.isArray(c.slots)) return (c.slots[Math.min(20, Math.max(1, L)) - 1] || []).length;   // a class's own slot table (Tasha's Spellcaster sidekick)
    if (c.type === 'full') return Math.min(9, Math.ceil(L / 2));
    if (c.type === 'pact') return Math.min(5, Math.ceil(L / 2));
    return Math.min(5, Math.ceil(L / 4));                 // half casters (2024: slots from level 1)
  }
  function cantripCount(cls, L, extra = 0) { const t = CANTRIPS[cls] || (CLASSES[cls] || {}).cantrips; if (!t) return 0; return t[0] + (L >= t[1] ? 1 : 0) + (L >= t[2] ? 1 : 0) + extra; }
  function preparedCount(cls, L) { const t = PREPARED[cls] || (CLASSES[cls] || {}).known; return t ? t[Math.min(20, Math.max(1, L)) - 1] : 0; }
  BLD.rules = { maxSpellLevel, cantripCount, preparedCount, ARRAY, PB_COST, PB_BUDGET, CLASS_KITS, BG_KITS, ARMOR };

  function suggestedScores(cls) {
    const pr = PRIORITY[cls] || ABILS, out = {};
    pr.forEach((a, i) => { out[a] = ARRAY[i]; });
    return out;
  }
  // 2024 background bonus: +2 and +1, or +1 to all three, among the background's three abilities.
  function suggestedBonus(cls, bg) {
    const opts = (BACKGROUNDS[bg] || {}).abilities || [];
    const pr = PRIORITY[cls] || ABILS;
    const sorted = [...opts].sort((a, b) => pr.indexOf(a) - pr.indexOf(b));
    return sorted.length ? { mode: '21', plus2: sorted[0], plus1: sorted[1] } : { mode: '21', plus2: null, plus1: null };
  }
  // Manual scores can override where the background's bonus goes (b.free): any abilities, or no bonus at all
  // when the typed scores already include it.
  const bgAbils = () => (BACKGROUNDS[st.bg] || {}).abilities || [];
  const bonusChoices = () => (st.bonus.free ? ABILS : bgAbils());
  function bonusOf(b) {
    const out = {}; ABILS.forEach(a => out[a] = 0);
    if (!b || b.mode === 'none') return out;
    if (b.mode === '111') [...new Set(b.free && b.three ? b.three : bgAbils())].forEach(a => { if (a in out) out[a] += 1; });
    else { if (b.plus2) out[b.plus2] += 2; if (b.plus1 && b.plus1 !== b.plus2) out[b.plus1] += 1; }
    return out;
  }
  function finalScores() { const b = bonusOf(st.bonus); const o = {}; ABILS.forEach(a => o[a] = Math.min(20, (st.scores[a] || 8) + b[a])); return o; }
  function pointsSpent() { return ABILS.reduce((n, a) => n + (PB_COST[st.scores[a]] ?? 99), 0); }

  // ---------- skills ----------
  // The background's two skills are fixed. The species (Elf Keen Senses, Human Skillful) and the class each
  // offer picks from a list. The 2024 rules have no rule for swapping a skill you'd get twice: you pick the
  // ones you lack, so a skill taken in one place is greyed out in the others.
  function skillPlan() {
    return { bg: (BACKGROUNDS[st.bg] || {}).skills || [], sp: (SPECIES[st.species] || {}).skillChoice || null, cl: (CLASSES[st.cls] || {}).skillChoices || null };
  }
  const haveMap = list => { const o = {}; list.forEach(k => { o[k] = true; }); return o; };
  function skillOptions(group) {
    const { bg, sp, cl } = skillPlan(), def = group === 'species' ? sp : cl;
    if (!def) return { def: null, options: [], taken: {}, count: 0 };
    const taken = haveMap([...bg, ...(group === 'species' ? st.skills.cls : st.skills.species)]);
    const o = skillOptionsFor(def.count, def.options, taken);
    return { def, options: o.options, widened: o.widened, taken, count: Math.min(def.count, o.options.filter(k => !taken[k]).length) };
  }
  // Keeps the picks that are still allowed and fills the rest with skills that suit the class.
  function fixSkills() {
    st.skills = st.skills || { species: [], cls: [] };
    const pr = PRIORITY[st.cls] || ABILS;
    const rank = list => [...list].sort((a, b) => pr.indexOf(SKILLS[a]) - pr.indexOf(SKILLS[b]));
    const { sp, cl } = skillPlan();
    // the class first, from its own list; then the species pick avoids those; then the class once more in case it must widen
    ['cls', 'species', 'cls'].forEach((g, n) => {
      if (n === 0) { st.skills.cls = st.skills.cls.filter(k => cl && cl.options.includes(k)); st.skills.species = st.skills.species.filter(k => sp && sp.options.includes(k)); }
      const o = skillOptions(g);
      const keep = st.skills[g].filter(k => o.options.includes(k) && !o.taken[k]).slice(0, o.count);
      st.skills[g] = [...keep, ...rank(o.options.filter(k => !o.taken[k] && !keep.includes(k)))].slice(0, o.count);
    });
  }
  BLD.toggleSkill = (group, key) => {
    if (!st || !st.skills[group]) return;
    const o = skillOptions(group), list = st.skills[group], i = list.indexOf(key);
    if (i >= 0) list.splice(i, 1);
    else if (!o.options.includes(key) || o.taken[key]) return;
    else if (list.length >= o.count) { if (o.count === 1) list.splice(0, 1, key); else return toast(`You can pick ${o.count}: untick one first`); }
    else list.push(key);
    draw();
  };

  // ---------- open / close ----------
  // Always a new level 1 character (opts.level for a higher start). Nothing is read from the sheet on
  // screen, so the last character's name, level and subclass can't leak into this one.
  BLD.open = (opts = {}) => {
    const pick = (table, want, fallback) => (table[want] ? want : table[fallback] ? fallback : Object.keys(table)[0]);
    const cls = pick(CLASSES, opts.cls, 'Fighter'), bg = pick(BACKGROUNDS, opts.bg, 'Soldier');
    st = { step: 0, species: pick(SPECIES, opts.species, 'Human'), cls, sub: '', bg, level: Math.max(1, Math.min(20, parseInt(opts.level) || 1)),
      name: '', method: 'array', scores: suggestedScores(cls), bonus: suggestedBonus(cls, bg), rolled: null,
      skills: { species: [], cls: [] }, kit: 0, bgKit: true, cantrips: [], spells: [], filter: '' };
    fixSkills();
    pickDefaultSpells();
    dialogEl().style.display = 'flex'; draw(); focusHead();
  };
  // A11Y-04: the builder is a modal dialog: named by its title, Tab stays inside, focus goes back where it came from on close.
  let opener = null;
  function dialogEl() {
    let el = $('builder');
    if (!el) { el = document.createElement('div'); el.id = 'builder'; document.body.appendChild(el); }
    if (el.style.display !== 'flex') opener = document.activeElement;
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    return el;
  }
  function focusHead() { const h = $('bldBody') && $('bldBody').querySelector('h2'); if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); } }
  document.addEventListener('keydown', e => {
    const el = $('builder');
    if (e.key !== 'Tab' || !el || el.style.display !== 'flex' || ($('modalOverlay') && $('modalOverlay').style.display === 'flex')) return;
    const f = [...el.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea, [href]')].filter(n => n.getClientRects().length);
    if (!f.length) return;
    const a = document.activeElement, i = f.indexOf(a);
    if (!el.contains(a) || (e.shiftKey && i <= 0) || (!e.shiftKey && i === f.length - 1)) { e.preventDefault(); (e.shiftKey ? f[f.length - 1] : f[0]).focus(); }
  });
  BLD.close = () => {
    const el = $('builder'), wasOpen = el && el.style.display === 'flex';
    if (el) { el.style.display = 'none'; el.innerHTML = ''; }
    const done = st && st.onClose; st = null; if (done) done();
    const back = opener; opener = null;
    if (wasOpen && back && back.isConnected && back !== document.body && back.focus && !($('modalOverlay') && $('modalOverlay').style.display === 'flex')) back.focus({ preventScroll: true });
  };
  BLD.state = () => st;
  BLD.go = i => { if (!st) return; st.step = Math.max(0, Math.min(STEPS.length - 1, i)); draw(); focusHead(); };   // focus on the step's heading, so a screen reader reads the new step (A11Y-04)
  BLD.next = () => { const why = stepWhy(st.step); if (why) return toast(why); BLD.go(st.step + 1); };
  BLD.back = () => BLD.go(st.step - 1);
  function toast(msg) { const t = $('bldMsg'); if (t) { t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2200); } }

  // ---------- choices ----------
  BLD.set = (key, val) => {
    if (!st) return;
    if (key === 'cls') {
      st.cls = val; st.sub = ''; if (st.method === 'array') st.scores = suggestedScores(val); if (!st.bonus.free) st.bonus = suggestedBonus(val, st.bg); st.kit = 0; pickDefaultSpells();
    } else if (key === 'bg') { st.bg = val; if (!st.bonus.free) st.bonus = suggestedBonus(st.cls, val); }
    else if (key === 'level') { st.level = Math.max(1, Math.min(20, parseInt(val) || 1)); if (st.level < 3) st.sub = ''; pickDefaultSpells(); }   // a subclass comes at level 3
    else st[key] = val;
    if (key === 'cls' || key === 'bg' || key === 'species') fixSkills();
    draw();
  };
  BLD.method = m => {
    st.method = m;
    if (m !== 'manual' && (st.bonus.free || st.bonus.mode === 'none')) st.bonus = suggestedBonus(st.cls, st.bg);   // the override is for manual scores only
    if (m === 'array') st.scores = suggestedScores(st.cls);
    else if (m === 'points') { st.scores = {}; ABILS.forEach(a => st.scores[a] = 8); const pr = PRIORITY[st.cls] || ABILS;
      // a good default spend: 15, 15, 15 on the top three (27 points)
      pr.slice(0, 3).forEach(a => st.scores[a] = 15); }
    else if (m === 'roll') { BLD.reroll(); return; }
    draw();
  };
  BLD.reroll = () => {
    const rolls = Array.from({ length: 6 }, () => { const d = Array.from({ length: 4 }, () => 1 + Math.floor(Math.random() * 6)).sort((a, b) => b - a); return { total: d[0] + d[1] + d[2], dice: d }; }).sort((a, b) => b.total - a.total);
    st.rolled = rolls; st.method = 'roll';
    const pr = PRIORITY[st.cls] || ABILS; st.scores = {}; pr.forEach((a, i) => st.scores[a] = rolls[i].total);
    draw();
  };
  // Standard array and rolls: swap values between two abilities so every value is used once.
  BLD.assign = (abil, val) => {
    val = parseInt(val); const other = ABILS.find(a => a !== abil && st.scores[a] === val);
    if (other !== undefined) st.scores[other] = st.scores[abil];
    st.scores[abil] = val; draw();
  };
  BLD.point = (abil, d) => {
    const v = (st.scores[abil] || 8) + d;
    if (v < 8 || v > 15) return;
    const before = st.scores[abil]; st.scores[abil] = v;
    if (pointsSpent() > PB_BUDGET) { st.scores[abil] = before; return toast(`Point buy is ${PB_BUDGET} points`); }
    draw();
  };
  BLD.manual = (abil, v) => { st.scores[abil] = Math.max(3, Math.min(20, parseInt(v) || 10)); draw(); };
  BLD.bonusMode = m => { if (m === 'none' && st.method !== 'manual') return; st.bonus.mode = m; if (m === '111' && st.bonus.free && !st.bonus.three) st.bonus.three = bgAbils().slice(0, 3); draw(); };
  // Manual scores only: let the bonus go to any ability instead of the background's three.
  BLD.bonusFree = on => {
    if (st.method !== 'manual') return;
    if (on) { st.bonus.free = true; st.bonus.three = bgAbils().slice(0, 3); }
    else st.bonus = suggestedBonus(st.cls, st.bg);
    draw();
  };
  BLD.bonusThree = (i, abil) => {
    const t = st.bonus.three = (st.bonus.three || bgAbils()).slice(0, 3), j = t.indexOf(abil);
    if (j >= 0 && j !== i) t[j] = t[i];
    t[i] = abil; draw();
  };
  BLD.bonusPick = (which, abil) => {
    if (which === 'plus2') { if (st.bonus.plus1 === abil) st.bonus.plus1 = st.bonus.plus2; st.bonus.plus2 = abil; }
    else { if (st.bonus.plus2 === abil) st.bonus.plus2 = st.bonus.plus1; st.bonus.plus1 = abil; }
    draw();
  };

  // ---------- spells ----------
  function spellList(cls, maxLvl) { const E = SP(); if (!E) return []; return E.spellsFor(cls, maxLvl).sort((a, b) => a.level - b.level || a.name.localeCompare(b.name)); }
  // A sensible default pick so "Next" always works: damage and healing first.
  function pickDefaultSpells() {
    const cls = st.cls, L = st.level, max = maxSpellLevel(cls, L);
    const all = spellList(cls, max);
    const fav = STAPLES[cls] || [];
    const score = s => (fav.includes(s.name) ? 20 - fav.indexOf(s.name) / 10 : 0) + (s.attack || s.save ? 3 : 0) + (s.heal ? 3 : 0) + (s.effect ? 2 : 0) + (s.damage && s.damage.length ? 1 : 0) + (s.ritual ? -1 : 0);
    const best = list => [...list].sort((a, b) => score(b) - score(a) || b.level - a.level || a.name.localeCompare(b.name));
    all.splice(0, all.length, ...all.filter(s => !(st.other || []).includes(s.slug)));
    const keepC = (st.cantrips || []).filter(x => all.some(s => s.slug === x && !s.level));
    const keepP = (st.spells || []).filter(x => all.some(s => s.slug === x && s.level) && !(st.always || []).includes(x));
    const cc = cantripCount(cls, L, st.extraC);
    st.cantrips = [...keepC, ...best(all.filter(s => !s.level && !keepC.includes(s.slug))).map(s => s.slug)].slice(0, cc);
    if (st.keep) {   // level-up: keep what you have, top up the rest
      const n = preparedCount(cls, L);
      st.spells = [...keepP, ...best(all.filter(s => s.level && !keepP.includes(s.slug) && !(st.always || []).includes(s.slug))).sort((a, b) => score(b) - score(a) || b.level - a.level).map(s => s.slug)].slice(0, n);
      return;
    }
    // mix levels: about an even share from each spell level, the rest from level 1
    const n = preparedCount(cls, L), out = [];
    for (let l = max; l >= 1; l--) {
      const quota = l === 1 ? n - out.length : Math.min(n - out.length, Math.ceil(n / max));
      out.push(...best(all.filter(s => s.level === l && !(st.always || []).includes(s.slug))).slice(0, quota));
    }
    st.spells = out.slice(0, n).map(s => s.slug);
  }
  BLD.toggleSpell = (slug, cantrip) => {
    const list = cantrip ? st.cantrips : st.spells, cap = cantrip ? cantripCount(st.cls, st.level, st.extraC) : preparedCount(st.cls, st.level);
    const i = list.indexOf(slug);
    if (i >= 0) list.splice(i, 1);
    else { if (list.length >= cap) return toast(cantrip ? `You know ${cap} cantrips: remove one first` : `You can prepare ${cap} spells: remove one first`); list.push(slug); }
    draw();
  };
  BLD.filter = v => { st.filter = v; drawBody(); const i = $('bldFilter'); if (i) { i.focus(); i.setSelectionRange(v.length, v.length); } };

  // ---------- validation ----------
  function stepWhy(i) {
    const k = STEPS[i][0];
    if (k === 'class' && !CLASSES[st.cls]) return 'Pick a class';
    if (k === 'abilities') {
      if (st.method === 'points' && pointsSpent() > PB_BUDGET) return `Point buy is ${PB_BUDGET} points`;
      if (st.bonus.mode === '21' && (!st.bonus.plus2 || !st.bonus.plus1 || st.bonus.plus2 === st.bonus.plus1)) return 'Pick +2 and +1 for your background';
      if (st.bonus.mode === '111' && st.bonus.free && new Set(st.bonus.three || []).size !== 3) return 'Pick three different abilities for +1 each';
    }
    if (k === 'skills') {
      for (const g of ['cls', 'species']) { const o = skillOptions(g); if (o.def && st.skills[g].length < o.count) return `Pick ${o.count - st.skills[g].length} more ${g === 'cls' ? st.cls : st.species} skill${o.count - st.skills[g].length > 1 ? 's' : ''}`; }
    }
    if (k === 'spells' && casterOf(st.cls)) {
      if (st.cantrips.length < cantripCount(st.cls, st.level, st.extraC)) return `Pick ${cantripCount(st.cls, st.level, st.extraC) - st.cantrips.length} more cantrip(s)`;
    }
    return null;
  }

  // ---------- drawing ----------
  function draw() {
    const el = $('builder'); if (!el || !st) return;
    if (st.mode === 'picker') return drawPicker(el);
    if (!el.querySelector('.bld-win')) {
      el.innerHTML = `<div class="bld-win"><nav class="bld-steps" id="bldSteps" aria-label="Character creation steps"></nav><div class="bld-main"><div class="bld-body" id="bldBody"></div>
        <div class="bld-foot"><button class="ghost" onclick="Builder.close()">Cancel</button><span id="bldMsg" class="bld-msg" role="status"></span><span style="flex:1"></span>
        <button id="bldBack" onclick="Builder.back()">◀ Back</button><button id="bldNext" class="primary" onclick="Builder.next()">Next ▶</button></div></div>
        <div class="bld-side" id="bldSide"></div></div>`;
    }
    el.setAttribute('aria-labelledby', 'bldTitle'); el.removeAttribute('aria-label');
    $('bldSteps').innerHTML = `<div class="bld-title" id="bldTitle">Create a character</div>` + STEPS.map(([k, n], i) => {
      if (k === 'spells' && !casterOf(st.cls)) return `<div class="bld-step skip">${n}<span>none for ${esc(st.cls)}</span></div>`;
      return `<button class="bld-step ${i === st.step ? 'on' : ''} ${i < st.step ? 'done' : ''}"${i === st.step ? ' aria-current="step"' : ''} onclick="Builder.go(${i})">${i < st.step ? '<span aria-hidden="true">✓ </span><span class="sr-only">done: </span>' : ''}${n}</button>`;
    }).join('');
    drawBody(); drawSide();
    $('bldBack').disabled = st.step === 0;
    const last = st.step === STEPS.length - 1;
    $('bldNext').textContent = last ? '✨ Create character' : 'Next ▶';
    $('bldNext').onclick = last ? () => BLD.finish() : () => { let n = st.step + 1; if (STEPS[n] && STEPS[n][0] === 'spells' && !casterOf(st.cls)) n++; const why = stepWhy(st.step); if (why) return toast(why); BLD.go(n); };
    $('bldBack').onclick = () => { let n = st.step - 1; if (STEPS[n] && STEPS[n][0] === 'spells' && !casterOf(st.cls)) n--; BLD.go(n); };
  }
  const card = (on, onclick, icon, title, sub, extra = '') => `<button class="bld-card ${on ? 'on' : ''}" aria-pressed="${!!on}" onclick="${onclick}"><span class="bld-icon" aria-hidden="true">${icon || '•'}</span><strong>${esc(title)}</strong>${sub ? `<span class="muted">${esc(sub)}</span>` : ''}${extra}</button>`;
  function drawBody() {
    const k = STEPS[st.step][0]; let h = '';
    if (k === 'species') {
      const sp = SPECIES[st.species] || {};
      h = `<h2>Species</h2><div class="bld-grid">${Object.keys(SPECIES).map(n => card(n === st.species, `Builder.set('species','${n}')`, ICON[n], n, `${SPECIES[n].speed || ''} · ${SPECIES[n].size || ''}`)).join('')}</div>
        <div class="bld-detail"><strong>${esc(st.species)}</strong> <span class="muted">${esc(sp.senses || '')}</span><p>${esc(sp.traits || '')}</p></div>`;
    } else if (k === 'class') {
      const c = CLASSES[st.cls] || {};
      h = `<h2>Class</h2><div class="bld-grid">${Object.keys(CLASSES).filter(n => !CLASSES[n].sidekick).map(n => card(n === st.cls, `Builder.set('cls','${n}')`, ICON[n], n, `d${CLASSES[n].hitDie} · ${(CLASSES[n].saves || []).map(s => s.toUpperCase()).join('/')}${CLASSES[n].caster ? ' · spells' : ''}`)).join('')}</div>
        <div class="bld-row"><label>Starting level <input type="number" min="1" max="20" value="${st.level}" onchange="Builder.set('level', this.value)"></label>
        ${(c.subclasses || []).length && st.level >= 3 ? `<label>Subclass <select onchange="Builder.set('sub', this.value)"><option value="">Choose when the sheet asks</option>${c.subclasses.map(s => `<option value="${esc(s)}" ${s === st.sub ? 'selected' : ''}>${SUB_ICON[s] ? SUB_ICON[s] + ' ' : ''}${esc(s)}</option>`).join('')}</select></label>` : (c.subclasses || []).length ? '<span class="muted">You choose a subclass at level 3.</span>' : ''}</div>
        <div class="bld-detail bld-blurb"><p><em>${esc(classBlurb(st.cls))}</em></p><strong>${esc(st.cls)}</strong>: Hit Die d${c.hitDie}, saves ${(c.saves || []).map(s => ABILITY_NAMES[s]).join(' and ')}.${c.caster ? ` Casts spells with ${ABILITY_NAMES[c.caster.ability]}.` : ''}
          <div class="muted">Level 1: ${(c.features || []).filter(f => (f.level || 1) === 1).map(f => esc(f.name)).join(', ')}</div></div>
        ${subclassPreview(c)}`;
    } else if (k === 'background') {
      const b = BACKGROUNDS[st.bg] || {};
      h = `<h2>Background</h2><div class="bld-grid">${Object.keys(BACKGROUNDS).map(n => card(n === st.bg, `Builder.set('bg','${n}')`, ICON[n], n, BACKGROUNDS[n].feat)).join('')}</div>
        <div class="bld-detail"><strong>${esc(st.bg)}</strong><p><strong>Stat increases:</strong> ${(b.abilities || []).map(a => ABILITY_NAMES[a]).join(', ')}. You get +2 and +1, or +1 to each of the three, on the Abilities step (you can also put the bonus on any ability with Manual scores).<br>Skills: ${(b.skills || []).map(s => NAMES[s]).join(', ')}.<br>Origin feat: ${esc(b.feat || '')}. Tool: ${esc(b.tool || '')}.</p></div>`;
    } else if (k === 'abilities') h = abilitiesBody();
    else if (k === 'skills') h = skillsBody();
    else if (k === 'equipment') h = equipmentBody();
    else if (k === 'spells') h = spellsBody();
    else if (k === 'name') {
      h = `<h2>Name & finish</h2><label class="bld-name">Name <input type="text" id="bldName" value="${esc(st.name)}" placeholder="Your hero's name" oninput="Builder.state().name=this.value"></label>
        <p class="bld-next-note">After you press <strong>Create character</strong>, a few questions may follow, one at a time and numbered (Choice 1, Choice 2...), for choices your species, class and level make, such as a Fighting Style, an Origin feat or a Draconic Ancestry. Each one lists its options and waits for you to pick. Everything stays editable afterwards.</p>
        ${typeof isRealChar === 'function' && isRealChar({ className: $('charClass').value }) ? `<p class="bld-warn">💾 ${esc($('charName').value || 'The character on the sheet')} is kept: you can switch back any time with 👥 Characters.</p>` : ''}`;
    }
    $('bldBody').innerHTML = h;
  }
  // Read-only list of the subclasses this class can take (SRD plus enabled packs), so you can plan ahead.
  function subclassPreview(c) {
    const subs = c.subclasses || []; if (!subs.length) return '';
    const SC = (window.SRDEngine && SRDEngine.features && SRDEngine.features.SUBCLASSES) || {};
    return `<div class="bld-detail bld-subs"><strong>Subclasses</strong> <span class="muted">· chosen at level 3 · ${subs.length} available</span><ul>${subs.map(n => {
      const sc = SC[n] || {}, lv = [...new Set((sc.features || []).map(f => f.level || 3))].sort((a, b) => a - b);
      return `<li>${SUB_ICON[n] ? SUB_ICON[n] + ' ' : ''}<strong>${esc(n)}</strong> <span class="muted">${esc(sc.pack || 'SRD')}${lv.length ? ` · features at level ${lv.join(', ')}` : ''}</span>${subclassBlurb(n) ? `<div class="bld-blurb-sub muted">${esc(subclassBlurb(n))}</div>` : ''}</li>`; }).join('')}</ul></div>`;
  }
  function abilitiesBody() {
    const b = bonusOf(st.bonus), fin = finalScores();
    const manual = st.method === 'manual', free = !!st.bonus.free, opts = bonusChoices();
    const values = st.method === 'roll' && st.rolled ? st.rolled.map(r => r.total) : ARRAY;
    const ctrl = a => {
      if (st.method === 'array' || st.method === 'roll') return `<select onchange="Builder.assign('${a}', this.value)">${values.map(v => `<option ${v === st.scores[a] ? 'selected' : ''}>${v}</option>`).join('')}</select>`;
      if (st.method === 'points') return `<div class="bld-step-ctl"><button class="mini-btn" onclick="Builder.point('${a}',-1)">−</button><span>${st.scores[a]}</span><button class="mini-btn" onclick="Builder.point('${a}',1)">+</button></div>`;
      return `<input type="number" min="3" max="20" value="${st.scores[a]}" onchange="Builder.manual('${a}', this.value)">`;
    };
    const pr = PRIORITY[st.cls] || [];
    const sel = (call, cur) => `<select onchange="${call}">${opts.map(a => `<option value="${a}" ${a === cur ? 'selected' : ''}>${a.toUpperCase()}</option>`).join('')}</select>`;
    const three = (st.bonus.three || bgAbils()).slice(0, 3);
    return `<h2>Ability scores</h2>
      <div class="bld-tabs">${[['array', 'Standard array'], ['points', 'Point buy'], ['roll', 'Roll 4d6'], ['manual', 'Manual']].map(([m, n]) => `<button class="${st.method === m ? 'on' : ''}" onclick="Builder.method('${m}')">${n}</button>`).join('')}
        ${st.method === 'points' ? `<span class="bld-points ${pointsSpent() > PB_BUDGET ? 'bad' : ''}">${PB_BUDGET - pointsSpent()} points left</span>` : ''}
        ${st.method === 'roll' ? `<button class="mini-btn" onclick="Builder.reroll()">🎲 Reroll</button><span class="muted">${(st.rolled || []).map(r => `${r.total} [${r.dice.join(',')}]`).join(' · ')}</span>` : ''}</div>
      <table class="bld-scores"><tr><th></th><th>Base</th><th>${esc(free || st.bonus.mode === 'none' ? 'Bonus' : st.bg)}</th><th>Score</th><th>Mod</th></tr>
      ${ABILS.map(a => `<tr class="${pr[0] === a ? 'key' : ''}"><td>${ABILITY_NAMES[a]}${pr[0] === a ? ' <span class="muted">(key)</span>' : ''}</td><td>${ctrl(a)}</td>
        <td>${b[a] ? `<span class="bld-plus">+${b[a]}</span>` : opts.includes(a) && st.bonus.mode !== 'none' ? '<span class="muted">–</span>' : ''}</td><td><strong>${fin[a]}</strong></td><td>${fmtMod(mod(fin[a]))}</td></tr>`).join('')}</table>
      <div class="bld-bonus"><strong>Background bonus</strong> <span class="muted">(${free ? 'any ability' : bgAbils().map(a => a.toUpperCase()).join(', ')})</span>
        <label><input type="radio" name="bm" ${st.bonus.mode === '21' ? 'checked' : ''} onchange="Builder.bonusMode('21')"> +2 / +1</label>
        <label><input type="radio" name="bm" ${st.bonus.mode === '111' ? 'checked' : ''} onchange="Builder.bonusMode('111')"> +1 / +1 / +1</label>
        ${manual ? `<label title="Your typed scores are final: nothing is added"><input type="radio" name="bm" ${st.bonus.mode === 'none' ? 'checked' : ''} onchange="Builder.bonusMode('none')"> No bonus</label>` : ''}
        ${st.bonus.mode === '21' ? `<span>+2 ${sel("Builder.bonusPick('plus2', this.value)", st.bonus.plus2)} +1 ${sel("Builder.bonusPick('plus1', this.value)", st.bonus.plus1)}</span>` : ''}
        ${st.bonus.mode === '111' && free ? `<span>+1 ${three.map((a, i) => sel(`Builder.bonusThree(${i}, this.value)`, a)).join(' ')}</span>` : ''}
        ${manual ? `<div><label title="The ${esc(st.bg)} background gives its bonus to ${bgAbils().map(a => a.toUpperCase()).join(', ')}. Tick this to put it on any ability instead."><input type="checkbox" id="bldFree" ${free ? 'checked' : ''} onchange="Builder.bonusFree(this.checked)"> Override the background: put the bonus on any ability</label></div>` : ''}</div>
      <p class="muted">${manual ? 'Type any scores (3 to 20). The background bonus is added on top unless you pick No bonus.' : `Scores are suggested for a ${esc(st.cls)}; change anything.`} No score can go above 20.</p>`;
  }
  function skillsBody() {
    const { bg } = skillPlan();
    const fromWhere = (k, group) => (bg.includes(k) ? `from ${st.bg}` : st.skills[group === 'cls' ? 'species' : 'cls'].includes(k) ? `picked for ${group === 'cls' ? st.species : st.cls}` : '');
    const section = (group, title) => {
      const o = skillOptions(group); if (!o.def) return '';
      const list = st.skills[group];
      return `<h3>${esc(title)} <span class="muted">${list.length}/${o.count} picked</span></h3>
        ${o.widened ? '<p class="muted">You already have most of the skills on this list, so any other skill can be picked instead.</p>' : ''}
        <div class="bld-skills">${o.options.map(k => {
          const why = fromWhere(k, group), on = list.includes(k);
          return why ? `<button class="bld-skill have" disabled><span class="bld-check">●</span><strong>${NAMES[k]}</strong><span class="muted">${esc(why)}</span></button>`
            : `<button class="bld-skill ${on ? 'on' : ''}" onclick="Builder.toggleSkill('${group}','${k}')"><span class="bld-check">${on ? '✓' : ''}</span><strong>${NAMES[k]}</strong><span class="muted">${SKILLS[k].toUpperCase()}</span></button>`;
        }).join('')}</div>`;
    };
    const sp = (SPECIES[st.species] || {}).skillChoice;
    return `<h2>Skills</h2><p class="muted">Suggested picks are ticked; change them if you like. A skill you already get elsewhere is greyed out, so no pick is wasted.</p>
      <h3>${esc(st.bg)} <span class="muted">background</span></h3>
      <div class="bld-skills">${bg.map(k => `<button class="bld-skill have" disabled><span class="bld-check">●</span><strong>${NAMES[k]}</strong><span class="muted">${SKILLS[k].toUpperCase()}</span></button>`).join('') || '<span class="muted">none</span>'}</div>
      ${section('cls', `${st.cls} skills`)}${sp ? section('species', `${st.species}: ${sp.label}`) : ''}`;
  }
  function kitText(k) { return [...k.items.map(([q, n]) => q > 1 ? `${q} ${n}` : n), `${k.gp} GP`].join(', '); }
  function equipmentBody() {
    const kits = kitsOf(st.cls), bk = bgKitOf(st.bg);
    const chosen = equipmentList(), ac = acPreview(chosen);
    return `<h2>Starting equipment</h2><h3>${esc(st.cls)}</h3><div class="bld-list">${kits.map((k, i) => `<label class="bld-opt ${st.kit === i ? 'on' : ''}"><input type="radio" name="kit" ${st.kit === i ? 'checked' : ''} onchange="Builder.set('kit', ${i})"> <strong>${String.fromCharCode(65 + i)}</strong> ${esc(kitText(k))}</label>`).join('')}</div>
      ${bk ? `<h3>${esc(st.bg)}</h3><div class="bld-list"><label class="bld-opt ${st.bgKit ? 'on' : ''}"><input type="radio" name="bgk" ${st.bgKit ? 'checked' : ''} onchange="Builder.set('bgKit', true)"> <strong>A</strong> ${esc(kitText(bk))}</label>
        <label class="bld-opt ${!st.bgKit ? 'on' : ''}"><input type="radio" name="bgk" ${!st.bgKit ? 'checked' : ''} onchange="Builder.set('bgKit', false)"> <strong>B</strong> 50 GP</label></div>` : ''}
      <div class="bld-detail">Weapons: ${chosen.weapons.map(w => esc(w.name)).join(', ') || '<span class="muted">none (buy some with your gold)</span>'} · AC <strong>${ac.ac}</strong> <span class="muted">${esc(ac.why)}</span> · ${chosen.gp} GP</div>`;
  }
  function equipmentList() {
    const kit = kitsOf(st.cls)[st.kit] || { items: [], gp: 0 }, bk = bgKitOf(st.bg);
    const items = [...kit.items.map(x => [...x])];
    let gp = kit.gp;
    if (bk && st.bgKit) { bk.items.forEach(([q, n]) => { const e = items.find(x => x[1] === n); if (e) e[0] += q; else items.push([q, n]); }); gp += bk.gp; }
    else if (bk) gp += 50;
    const W = FW();
    const weapons = items.filter(([, n]) => W[n] && W[n].cat !== 'unarmed').map(([q, n]) => ({ name: n, qty: q, ...W[n] }));
    const armor = items.map(([, n]) => n).find(n => ARMOR[n]) || null;
    const shield = items.some(([, n]) => n === 'Shield');
    const gear = items.filter(([, n]) => !W[n] && !ARMOR[n] && n !== 'Shield');
    return { items, weapons, armor, shield, gear, gp };
  }
  function acPreview(eq) {
    const f = finalScores(), dex = mod(f.dex);
    // the class's unarmored AC at this level (acBase features: Barbarian, Monk, a pack class such as the Zephyr), best one
    const un = ((window.SRDEngine && SRDEngine.features && SRDEngine.features.classFeatures(st.cls)) || [])
      .filter(x => (x.level || 1) <= st.level).flatMap(x => (x.fx || []).filter(e => e.type === 'acBase' && (!eq.shield || e.shield)).map(e => ({
        ac: (e.base || 10) + e.add.reduce((s, a) => s + mod(f[a]), 0) + (eq.shield ? 2 : 0), why: `${x.name.replace(/ \(.*\)$/, '')} (${[...(e.base ? [e.base] : []), ...e.add.map(a => a.toUpperCase())].join(' + ')})`, cat: 'none',
        // the AC box: Unarmored Defense is typed in as before (js/character.js looks after it); any other such feature is added by the engine, so the box keeps 10 + DEX
        ...(x.name === 'Unarmored Defense' ? {} : { box: 10 + dex + (eq.shield ? 2 : 0) }) })))
      .sort((a, b) => b.ac - a.ac)[0];
    // armor that the unarmored AC beats stays in the pack, not worn (a level 2 Zephyr: Leather 11 + DEX against 13 + DEX)
    if (eq.armor) { const a = ARMOR[eq.armor]; const v = a.base + Math.min(dex, a.dex) + (eq.shield ? 2 : 0); if (!un || un.ac <= v) return { ac: v, why: `${eq.armor}${eq.shield ? ' + Shield' : ''}`, cat: a.cat }; }
    if (un) return eq.armor ? { ...un, why: `${un.why}; ${eq.armor} not worn` } : un;
    return { ac: 10 + dex + (eq.shield ? 2 : 0), why: 'no armor', cat: 'none' };
  }
  function spellsBody() {
    const max = maxSpellLevel(st.cls, st.level), cc = cantripCount(st.cls, st.level, st.extraC), pc = preparedCount(st.cls, st.level);
    const all = spellList(st.cls, max), f = st.filter.toLowerCase();
    if (!all.length) return `<h2>Spells</h2><p class="muted">The SRD spell list (engine/spells.js) isn't loaded, so add spells on the Spells page (🧝 Character tab) after creating.</p>`;
    const row = s => {
      const cantrip = !s.level, on = (cantrip ? st.cantrips : st.spells).includes(s.slug);
      if ((st.other || []).includes(s.slug)) return `<button class="bld-spell on always" disabled title="${esc((S.spells.find(x => sheetSlug(x) === s.slug) || {}).notes || 'Already known from another source')}"><span class="bld-check">★</span><strong>${esc(s.name)}</strong><span class="muted">from a feat</span></button>`;
      if ((st.always || []).includes(s.slug)) return `<button class="bld-spell on always" disabled title="Always prepared (class or subclass feature)"><span class="bld-check">📿</span><strong>${esc(s.name)}</strong><span class="muted">always prepared</span></button>`;
      const tag = [s.castTime === 'bonus' ? 'Bonus' : s.castTime === 'reaction' ? 'Reaction' : '', s.concentration ? 'Conc.' : '', s.ritual ? 'Ritual' : '',
        s.effect && window.Spells && Spells.effectText ? Spells.effectText(s.effect) : '', s.attack ? 'Attack' : s.save ? `${String(s.save).toUpperCase()} save` : '', s.damage && s.damage.length ? s.damage.map(d => `${d.dice} ${d.type || ''}`).join(' + ') : '', s.heal ? `heal ${s.heal.dice}` : ''].filter(Boolean).join(' · ');
      return `<button class="bld-spell ${on ? 'on' : ''}" onclick="Builder.toggleSpell('${s.slug}', ${cantrip})" title="${esc((s.text || '').slice(0, 400))}"><span class="bld-check">${on ? '✓' : ''}</span><strong>${esc(s.name)}</strong><span class="muted">${esc(tag)}</span></button>`;
    };
    const vis = all.filter(s => !f || s.name.toLowerCase().includes(f));
    const groups = [];
    for (let l = 0; l <= max; l++) { const g = vis.filter(s => s.level === l); if (g.length) groups.push(`<h3>${l ? `Level ${l}` : 'Cantrips'} ${l ? `<span class="muted">${st.spells.filter(x => g.some(s => s.slug === x)).length} picked</span>` : `<span class="muted">${st.cantrips.length}/${cc}</span>`}</h3><div class="bld-spells">${g.map(row).join('')}</div>`); }
    return `<h2>Spells</h2><p class="muted">${esc(st.cls)} level ${st.level}: ${cc ? `${cc} cantrips, ` : ''}${pc} prepared spells up to level ${max} (<strong>${st.spells.length}/${pc}</strong> picked). You can swap prepared spells after a Long Rest on the Spells page (🧝 Character tab).</p>
      <input type="text" id="bldFilter" placeholder="Search spells" value="${esc(st.filter)}" oninput="Builder.filter(this.value)">${groups.join('')}`;
  }
  function drawSide() {
    const f = finalScores(), c = CLASSES[st.cls] || {}, eq = equipmentList(), ac = acPreview(eq);
    const conMod = mod(f.con), hp = (c.hitDie || 8) + conMod + (st.level > 1 ? (st.level - 1) * (Math.floor((c.hitDie || 8) / 2) + 1 + conMod) : 0) + ((SPECIES[st.species] || {}).hpPerLevel ? st.level : 0);
    const SPD = SP(), name = slug => { const s = SPD && SPD.SPELLS[slug]; return s ? s.name : slug; };
    $('bldSide').innerHTML = `<div class="bld-hero"><div class="bld-portrait" aria-hidden="true">${ICON[st.cls] || '🧝'}</div><div><strong>${esc(st.name || 'Unnamed hero')}</strong>
      <div class="muted">${esc(st.species)} ${esc(st.cls)} ${st.level}${st.sub ? ` · ${esc(st.sub)}` : ''}</div><div class="muted">${esc(st.bg)}</div></div></div>
      <div class="bld-stats">${ABILS.map(a => `<div><span>${a.toUpperCase()}</span><strong>${f[a]}</strong><em>${fmtMod(mod(f[a]))}</em></div>`).join('')}</div>
      <div class="bld-vitals"><div>HP <strong>${Math.max(1, hp)}</strong></div><div>AC <strong>${ac.ac}</strong></div><div>Speed <strong>${esc(String((SPECIES[st.species] || {}).speed || '30ft'))}</strong></div></div>
      <div class="bld-sec"><span class="muted">Skills</span> ${[...new Set([...skillPlan().bg, ...st.skills.cls, ...st.skills.species])].map(k => esc(NAMES[k])).join(', ') || '–'}</div>
      ${eq.weapons.length ? `<div class="bld-sec"><span class="muted">Weapons</span> ${eq.weapons.map(w => esc(w.name)).join(', ')}</div>` : ''}
      ${casterOf(st.cls) ? `<div class="bld-sec"><span class="muted">Cantrips</span> ${st.cantrips.map(name).map(esc).join(', ') || '–'}</div><div class="bld-sec"><span class="muted">Spells</span> ${st.spells.map(name).map(esc).join(', ') || '–'}</div>` : ''}`;
  }

  // ---------- writing the sheet ----------
  function weaponAbility(w, f) {
    if (w.range === 'ranged') return 'dex';
    if (w.props && w.props.includes('F')) return mod(f.dex) > mod(f.str) ? 'dex' : 'str';
    return 'str';
  }
  BLD.finish = async () => { choiceSeq = 0; try { return await finishNow(); } finally { choiceSeq = null; } };
  async function finishNow() {
    for (let i = 0; i < STEPS.length; i++) { if (STEPS[i][0] === 'spells' && !casterOf(st.cls)) continue; const why = stepWhy(i); if (why) { BLD.go(i); return toast(why); } }
    const b = st, f = finalScores(), eq = equipmentList(), ac = acPreview(eq), plan = skillPlan();
    BLD.close();
    // The character on screen is kept in the saved characters, and the new one starts on an EMPTY sheet:
    // without this the old character's features, skills, feats, choices, subclass and Max HP setting stayed
    // on the sheet and the new character was written on top of them.
    let kept = null, loot = [];   // loot: the party's campaign items on this sheet stay in the slot (js/party.js giveLoot)
    try { if (typeof saveNow === 'function') saveNow(); if (typeof campaignLoot === 'function') loot = campaignLoot(S.inventory); if (typeof stashActiveCharacter === 'function') kept = stashActiveCharacter(); }
    catch (e) { console.error(e); if (!confirm('The character on the sheet could not be saved to your saved characters (' + e.message + '). Replace it anyway?')) return false; }
    applyCharData(blankCharData(), { keepShared: true });
    if (loot.length) giveLoot(loot);   // at once, so no save in between sees them gone
    if (typeof newCharId === 'function') S.charId = newCharId();
    if (typeof P !== 'undefined' && P.portraits) delete P.portraits[P.activeId];
    $('charName').value = b.name || 'Adventurer';
    BLD.quietHP = true; setTimeout(() => { BLD.quietHP = false; }, 0);   // no "Max HP 10 → 8 → 10" lines while the sheet is filled in (all of it before the first pause): the last line gives the HP
    $('charRace').value = b.species; if (typeof handleRaceChange === 'function') try { handleRaceChange(); } catch (e) {}
    $('charClass').value = b.cls; handleClassChange();
    $('charSubclass').value = '';
    if (b.sub && b.level >= 3 && $('charSubclass')) { fillSubclasses(); $('charSubclass').value = b.sub; }   // no subclass before level 3
    $('charBackground').value = b.bg;
    // skills picked in the creator: noted the way ⚡ Sync Features notes them, so it doesn't ask again
    const picked = (list, name, source) => { if (!list.length) return; list.forEach(k => { S.skills[k] = true; }); addResourceTracker({ name, desc: `Proficient in ${list.map(k => NAMES[k]).join(', ')}.`, source }); };
    plan.bg.forEach(k => { S.skills[k] = true; });
    if (plan.cl) picked(b.skills.cls, `${b.cls} Class Skills`, b.cls);
    if (plan.sp) picked(b.skills.species, `${b.species}: ${plan.sp.label}`, b.species);
    ABILS.forEach(a => { $(`stat${cap(a)}`).value = f[a]; });
    // equipment
    S.weapons = eq.weapons.map(w => ({ id: newId(), name: w.name, ability: weaponAbility(w, f), dmgDice: w.dice, dmgType: w.type, isProf: true, range: w.range === 'ranged' ? 'ranged' : 'melee', ...(w.qty > 1 ? { qty: w.qty } : {}) }));
    S.inventory = eq.gear.map(([q, n]) => ({ id: newId(), name: n, qty: q }));
    if (eq.armor) S.inventory.unshift({ id: newId(), name: eq.armor, qty: 1, ...(ac.cat !== 'none' ? { worn: true } : {}) });
    if (eq.shield) S.inventory.unshift({ id: newId(), name: 'Shield', qty: 1, worn: true });
    const given = loot.length ? giveLoot(loot) : [];   // again: the starting gear replaced the list
    S.armor = ac.cat; S.shield = eq.shield;
    $('charAC').value = ac.box || ac.ac;
    ['cp', 'sp', 'ep', 'pp'].forEach(k => { if ($(`cur-${k}`)) $(`cur-${k}`).value = 0; });
    // PHB 2024 "Starting Equipment at Higher Levels": more gold from level 5 (the DM may also give the magic items it lists)
    const hi = b.level >= 17 ? [20000, 250, '2 Common, 4 Uncommon, 3 Rare and 1 Very Rare'] : b.level >= 11 ? [5000, 250, '2 Common, 3 Uncommon and 1 Rare'] : b.level >= 5 ? [500, 25, '1 Common and 1 Uncommon'] : b.level >= 2 ? [0, 0, '1 Common'] : null;
    const hiRoll = hi && hi[1] ? die(10) : 0, hiGp = hi ? hi[0] + hiRoll * hi[1] : 0, gpTotal = eq.gp + hiGp;
    if ($('cur-gp')) $('cur-gp').value = gpTotal;
    // spells
    const c = casterOf(b.cls);
    if (c) $('spellAbility').value = c.ability;
    const D = SP() ? SRDEngine.SPELLS : {};
    S.spells = [...b.cantrips, ...b.spells].filter(s => D[s]).map(s => ({ id: newId(), name: D[s].name, slug: s, level: D[s].level ? String(D[s].level) : 'C', damage: (D[s].damage || []).map(d => `${d.dice} ${d.type || ''}`.trim()).join(' + '), src: 'class' }));
    S.effects = []; S.concentration = null;
    // level 1 first, then level up so ASIs and subclass prompts run in order
    $('charLevelNum').value = 1;
    if (typeof renderWeapons === 'function') renderWeapons();
    if (typeof renderInventory === 'function') renderInventory();
    if (typeof renderSpells === 'function') renderSpells();
    refreshSheet();
    await syncFeatures();
    // one class: the level-up doesn't ask which class gets the levels (multiclassing is for later level-ups, js/multiclass.js)
    if (b.level > 1) { $('charLevelNum').value = b.level; if (window.MC) await MC.quietly(() => handleLevelChange()); else await handleLevelChange(); }
    else await BLD.afterLevel(1, 1);     // e.g. Thaumaturge's extra cantrip, chosen during Sync
    $('charHP').value = $('charMaxHP').value;
    refreshSheet(); saveData();
    if (typeof renderRoster === 'function') renderRoster();
    logMsg(`🧝 **${b.name || 'Adventurer'}** is ready: ${b.species} ${b.cls} ${b.level}, ${b.bg}. ${ABILS.map(a => `${a.toUpperCase()} ${f[a]}`).join(' · ')}. AC ${ac.box ? ac.ac : $('charAC').value}, HP ${$('charMaxHP').value}, ${gpTotal} GP.${hiGp ? `\n💰 Starting at level ${b.level}: ${hi[0].toLocaleString('en-US')} GP + 1d10 (${hiRoll}) × ${hi[1]} GP = ${hiGp.toLocaleString('en-US')} GP on top of the starting equipment.` : ''}${hi ? `\n🎁 The PHB's guide for this level also suggests magic items (${hi[2]}), if the DM allows: add them in the Inventory on the 🧝 Character tab.` : ''}${kept ? `\n💾 ${kept.data.name || 'Your previous character'} is kept: switch back any time with **👥 Characters**.` : ''}${given.length && typeof lootNote === 'function' ? `\n${lootNote(given, b.name || 'Adventurer')}` : ''}`);
    if (typeof dropWelcome === 'function') dropWelcome();
    if (typeof showTab === 'function') showTab('character');
    return true;
  }

  // ---------- spells on the sheet: level-up picker, subclass spells, extra cantrips ----------
  const D = () => (window.SRDEngine && SRDEngine.SPELLS) || {};
  const slugOfName = n => window.SRDEngine && SRDEngine.spellSlug ? SRDEngine.spellSlug(n) : String(n).toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const sheetSlug = sp => sp.slug || (D()[slugOfName(sp.name)] ? slugOfName(sp.name) : null);
  const fxChoices = () => { try { return (window.FX && FX.data && (FX.data() || {}).choices) || {}; } catch (e) { return {}; } };
  const hasChoice = (feat, pick) => fxChoices()[feat] === pick || (S.choices && S.choices[feat] === pick) || S.trackers.some(t => t.name === `${feat} (${pick})` || t.name === `${feat}: ${pick}`);
  function extraCantrips(cls) {
    if (cls === 'Cleric' && hasChoice('Divine Order', 'Thaumaturge')) return 1;
    if (cls === 'Druid' && hasChoice('Primal Order', 'Magician')) return 1;
    return 0;
  }
  // Spells that come from a feat (Magic Initiate), the subclass, or were typed by hand and aren't on the class list.
  function isClassSpell(sp, cls) {
    if (sp.always || sp.src === 'feat' || /Magic Initiate|feat/i.test(sp.notes || '')) return false;
    const slug = sheetSlug(sp); const d = slug && D()[slug];
    const lists = (CLASSES[cls] || {}).spellLists || [cls];   // Tasha's Spellcaster sidekick casts other classes' lists
    return !!(d && d.classes && lists.some(c => d.classes.includes(c)));
  }
  // Spells a class feature keeps always prepared (2024): Paladin's Smite and Faithful Steed, Favored Enemy, Druidic.
  const CLASS_ALWAYS = {
    Paladin: { 2: ['Divine Smite'], 5: ['Find Steed'] },
    Ranger: { 1: ["Hunter's Mark"] },
    Druid: { 1: ['Speak with Animals'] }
  };
  const fromTable = (t, L) => (t ? Object.entries(t).filter(([lv]) => L >= +lv).flatMap(([, list]) => list).map(slugOfName).filter(x => D()[x]) : []);
  function alwaysFor(sub, L, cls) {
    if (cls === undefined) cls = $('charClass') ? $('charClass').value : '';
    // packs can add their own: SRDEngine.ALWAYS_PREPARED = { 'Class or Subclass name': { 3: ['Spell Name', ...], 5: [...] } }
    const X = (window.SRDEngine && SRDEngine.ALWAYS_PREPARED) || {};
    return [...new Set([...fromTable(CLASS_ALWAYS[cls], L), ...fromTable(X[cls], L), ...fromTable(SUBCLASS_SPELLS[sub], L), ...fromTable(X[sub], L)])];
  }
  // Adds the always-prepared spells of every class and subclass, each at its own class level (and drops ones from levels you no longer have).
  const myClasses = () => (window.MC && MC.multi() ? MC.classes() : [{ className: $('charClass') ? $('charClass').value : '', level: charLevel(), subClass: $('charSubclass') ? $('charSubclass').value : '' }]);
  BLD.syncAlways = () => {
    const added = [], from = {};      // slug -> the class or subclass it comes from, and (multiclass) the class it is cast as
    const X = (window.SRDEngine && SRDEngine.ALWAYS_PREPARED) || {}, list = myClasses();
    const dflt = list.length > 1 ? ((MC.casting()[0] || {}).cls || '') : '';
    list.forEach(c => {
      const own = new Set([...fromTable(CLASS_ALWAYS[c.className], c.level), ...fromTable(X[c.className], c.level)]);
      alwaysFor(c.subClass, c.level, c.className).forEach(slug => { if (!from[slug]) from[slug] = { why: own.has(slug) ? c.className : c.subClass, cls: dflt && c.className !== dflt ? c.className : '' }; });
    });
    const want = Object.keys(from), why = slug => `Always prepared (${from[slug].why})`;
    const n0 = S.spells.length; let changed = false;
    S.spells = S.spells.filter(sp => !sp.always || want.includes(sheetSlug(sp)));
    want.forEach(slug => {
      const have = S.spells.find(sp => sheetSlug(sp) === slug);
      if (have) { if (!have.always) { have.always = true; have.notes = why(slug); changed = true; } return; }   // one you had prepared no longer counts against your prepared spells
      const d = D()[slug];
      S.spells.push(Object.assign({ id: newId(), name: d.name, slug, level: d.level ? String(d.level) : 'C', damage: (d.damage || []).map(x => `${x.dice} ${x.type || ''}`.trim()).join(' + '), always: true, notes: why(slug) }, from[slug].cls ? { cls: from[slug].cls } : {}));
      added.push(d.name);
    });
    if (added.length) logMsg(`📿 Always prepared: ${added.join(', ')}.`);
    if ((added.length || changed || S.spells.length !== n0) && typeof renderSpells === 'function') { renderSpells(); BLD.renderSpellsBadge(); }
    return added;
  };
  // What the class still needs: cantrips and prepared spells short of the 2024 tables.
  BLD.spellNeeds = () => {
    const cls = $('charClass').value, L = charLevel();
    if (!casterOf(cls)) return { cls, L, cc: 0, pc: 0, haveC: 0, haveP: 0, short: 0 };
    const cc = cantripCount(cls, L, extraCantrips(cls)), pc = preparedCount(cls, L);
    const mine = S.spells.filter(sp => isClassSpell(sp, cls));
    const haveC = mine.filter(sp => !spellLevelNum(sp.level)).length, haveP = mine.filter(sp => spellLevelNum(sp.level)).length;
    return { cls, L, cc, pc, haveC, haveP, short: Math.max(0, cc - haveC) + Math.max(0, pc - haveP) };
  };
  BLD.renderSpellsBadge = () => {
    const b = $('btnChooseSpells'); if (!b) return;
    const n = BLD.spellNeeds();
    b.style.display = casterOf(n.cls) ? '' : 'none';
    b.innerHTML = n.short ? `✨ Choose spells <span class="bld-badge">${n.short}</span>` : '✨ Choose spells';
  };
  // The picker on its own (Spells page button, and after a level-up).
  BLD.pickSpells = (opts = {}) => {
    const cls = $('charClass').value, L = charLevel();
    if (!casterOf(cls)) { logMsg(`${cls || 'This class'} doesn't prepare spells.`); return Promise.resolve(false); }
    const sub = $('charSubclass') ? $('charSubclass').value : '';
    BLD.syncAlways();   // the subclass may have been chosen after the level-up
    const mine = S.spells.filter(sp => isClassSpell(sp, cls));
    const other = S.spells.filter(sp => !isClassSpell(sp, cls) && !sp.always).map(sheetSlug).filter(Boolean);
    st = { mode: 'picker', step: STEPS.findIndex(x => x[0] === 'spells'), cls, level: L, extraC: extraCantrips(cls), always: alwaysFor(sub, L), other, keep: true, filter: '', reason: opts.reason || '',
      cantrips: mine.filter(sp => !spellLevelNum(sp.level)).map(sheetSlug), spells: mine.filter(sp => spellLevelNum(sp.level)).map(sheetSlug) };
    const before = { c: st.cantrips.length, p: st.spells.length };
    pickDefaultSpells();
    st.suggested = { c: st.cantrips.length - before.c, p: st.spells.length - before.p };
    const el = dialogEl();
    el.innerHTML = ''; el.style.display = 'flex'; el.removeAttribute('aria-labelledby'); el.setAttribute('aria-label', 'Choose spells');
    return new Promise(res => { st.onClose = () => res(false); st.resolve = res; draw(); focusHead(); });
  };
  function drawPicker(el) {
    if (!el.querySelector('.bld-win.picker')) {
      el.innerHTML = `<div class="bld-win picker"><div class="bld-main"><div class="bld-body" id="bldBody"></div>
        <div class="bld-foot"><button class="ghost" onclick="Builder.close()">Not now</button><span id="bldMsg" class="bld-msg" role="status"></span><span style="flex:1"></span>
        <button class="primary" onclick="Builder.savePicked()">✓ Save spells</button></div></div></div>`;
    }
    drawBody();
    const intro = st.reason ? `<p class="bld-reason">${esc(st.reason)}</p>` : '';
    if (intro) $('bldBody').insertAdjacentHTML('afterbegin', intro);
  }
  BLD.savePicked = () => {
    if (!st || st.mode !== 'picker') return;
    const cc = cantripCount(st.cls, st.level, st.extraC);
    if (st.cantrips.length < cc) return toast(`Pick ${cc - st.cantrips.length} more cantrip(s)`);
    const cls = st.cls, picked = [...st.cantrips, ...st.spells], res = st.resolve;
    const old = S.spells.filter(sp => isClassSpell(sp, cls));
    const oldSlugs = old.map(sheetSlug);
    S.spells = S.spells.filter(sp => !isClassSpell(sp, cls) || picked.includes(sheetSlug(sp)));
    const added = [];
    picked.forEach(slug => {
      if (S.spells.some(sp => sheetSlug(sp) === slug)) return;
      const d = D()[slug]; if (!d) return;
      S.spells.push({ id: newId(), name: d.name, slug, level: d.level ? String(d.level) : 'C', damage: (d.damage || []).map(x => `${x.dice} ${x.type || ''}`.trim()).join(' + '), src: 'class' });
      added.push(d.name);
    });
    const removed = oldSlugs.filter(x => !picked.includes(x)).map(x => (D()[x] || {}).name || x);
    st.onClose = null; BLD.close();
    if (typeof renderSpells === 'function') renderSpells();
    refreshSheet(); saveData();
    if (added.length || removed.length) logMsg(`✨ **Spells updated.**${added.length ? ` Added ${added.join(', ')}.` : ''}${removed.length ? ` Removed ${removed.join(', ')}.` : ''}`);
    if (res) res(true);
  };
  BLD.spellNameHint = () => {
    const n = $('newSpellName').value, d = window.SRDEngine && SRDEngine.findSpell ? SRDEngine.findSpell(n) : null;
    if (d) { $('newSpellLvl').value = d.level ? String(d.level) : 'C'; if (!$('newSpellDmg').value && d.damage) $('newSpellDmg').value = d.damage.map(x => `${x.dice} ${x.type || ''}`.trim()).join(' + '); }
  };
  // After a level-up (and after the builder), add subclass spells and offer the picker if anything is missing.
  BLD.afterLevel = async (oldL, newL) => {
    if (!myClasses().some(c => casterOf(c.className))) return;      // a second class counts (Fighter 1 / Paladin 2: Divine Smite)
    BLD.syncAlways();
    const n = BLD.spellNeeds();
    if (typeof renderSpells === "function") renderSpells();
    if (n.short > 0 && newL >= (oldL || 0)) {
      const parts = [n.cc > n.haveC ? `${n.cc - n.haveC} cantrip${n.cc - n.haveC > 1 ? 's' : ''}` : '', n.pc > n.haveP ? `prepare ${n.pc - n.haveP} more spell${n.pc - n.haveP > 1 ? 's' : ''}` : ''].filter(Boolean).join(' and ');
      BLD.pickSpells({ reason: `Level ${newL}: you can ${parts.replace(/^(\d)/, 'learn $1')}. New picks are already ticked; change them if you like.` });
    }
  };
  if (typeof window.handleLevelChange === 'function') {
    const o = window.handleLevelChange;
    window.handleLevelChange = async function (...a) {
      const before = S.appliedLevel || charLevel();
      const r = await o.apply(this, a);
      const after = charLevel();
      if (after !== before) { try { await BLD.afterLevel(before, after); } catch (e) { console.error(e); } }
      return r;
    };
  }
  // A subclass chosen (or changed) after the level-up still gets its always-prepared spells.
  let lastSub = null;
  function subclassWatch() {
    const el = $('charSubclass'); if (!el || !myClasses().some(c => casterOf(c.className))) return;
    const key = `${$('charClass').value}|${el.value}|${charLevel()}`; if (key === lastSub) return;
    lastSub = key; try { if (BLD.syncAlways().length) saveData(); } catch (e) { console.warn(e); }
  }
  document.addEventListener('change', e => { if (e.target && e.target.id === 'charSubclass') subclassWatch(); });
  BLD.subclassChosen = subclassWatch;
  // SRD names for the Spells page's add box.
  document.addEventListener('DOMContentLoaded', () => {
    const dl = $('srdSpellList'); if (dl && window.SRDEngine && SRDEngine.SPELLS) dl.innerHTML = Object.values(SRDEngine.SPELLS).map(x => `<option value="${esc(x.name)}">`).join('');
    BLD.renderSpellsBadge();
  });

  // Escape closes the builder.
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && st && !($('modalOverlay') && $('modalOverlay').style.display === 'flex')) BLD.close(); });
})();
