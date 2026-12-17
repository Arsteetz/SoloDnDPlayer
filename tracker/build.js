// Character Creator rules: turns the choices made in the creator (tracker/creator.js) into a sheet.
// Data comes from js/data.js (species, backgrounds, class basics), engine/features.js (class, subclass and
// species features, weapons, feats) and engine/spells.js. No DOM here: tests/build.test.js runs it under node.
/* global SPECIES, BACKGROUNDS, CLASSES, FULL_CASTER_SLOTS, PACT_SLOTS */
(function (root) {
  const T = root.Tracker, E = root.SRDEngine, F = E.features;
  const ARRAY = [15, 14, 13, 12, 10, 8];
  const PB_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 }, PB_BUDGET = 27;
  // Which abilities matter most for each class (suggests scores and the background bonus).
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
  const ARMOR = T.ARMOR;
  // 2024 cantrips known ([at level 1, +1 at, +1 at]) and prepared spells by level (index 0 = level 1).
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
  // Well-loved picks, offered by the "Suggest" button.
  const STAPLES = {
    Bard: ['Vicious Mockery', 'Minor Illusion', 'Healing Word', 'Dissonant Whispers', 'Faerie Fire', 'Charm Person', 'Heroism', 'Hold Person', 'Shatter', 'Invisibility'],
    Cleric: ['Sacred Flame', 'Guidance', 'Thaumaturgy', 'Healing Word', 'Bless', 'Cure Wounds', 'Guiding Bolt', 'Shield of Faith', 'Spiritual Weapon', 'Aid', 'Hold Person', 'Lesser Restoration', 'Spirit Guardians', 'Revivify'],
    Druid: ['Produce Flame', 'Guidance', 'Healing Word', 'Cure Wounds', 'Entangle', 'Faerie Fire', 'Moonbeam', 'Lesser Restoration', 'Call Lightning'],
    Paladin: ['Bless', 'Cure Wounds', 'Shield of Faith', 'Heroism', 'Aid', 'Find Steed'],
    Ranger: ["Hunter's Mark", 'Cure Wounds', 'Goodberry', 'Ensnaring Strike', 'Pass without Trace', 'Lesser Restoration'],
    Sorcerer: ['Fire Bolt', 'Ray of Frost', 'Mage Hand', 'Prestidigitation', 'Light', 'Magic Missile', 'Shield', 'Burning Hands', 'Scorching Ray', 'Misty Step', 'Fireball'],
    Warlock: ['Eldritch Blast', 'Minor Illusion', 'Hex', 'Hellish Rebuke', 'Misty Step', 'Hold Person'],
    Wizard: ['Fire Bolt', 'Mage Hand', 'Ray of Frost', 'Light', 'Magic Missile', 'Shield', 'Mage Armor', 'Sleep', 'Detect Magic', 'Burning Hands', 'Misty Step', 'Scorching Ray', 'Hold Person', 'Invisibility', 'Fireball', 'Counterspell']
  };
  // Subclass spells that are always prepared and don't count against your prepared spells (SRD 5.2).
  const SUBCLASS_SPELLS = {
    'Life Domain': { 3: ['Aid', 'Bless', 'Cure Wounds', 'Lesser Restoration'], 5: ['Mass Healing Word', 'Revivify'], 7: ['Aura of Life', 'Death Ward'], 9: ['Greater Restoration', 'Mass Cure Wounds'] },
    'Oath of Devotion': { 3: ['Protection from Evil and Good', 'Shield of Faith'], 5: ['Aid', 'Zone of Truth'], 9: ['Beacon of Hope', 'Dispel Magic'], 13: ['Freedom of Movement', 'Guardian of Faith'], 17: ['Commune', 'Flame Strike'] },
    'Fiend Patron': { 3: ['Burning Hands', 'Command', 'Scorching Ray', 'Suggestion'], 5: ['Fireball', 'Stinking Cloud'], 7: ['Fire Shield', 'Wall of Fire'], 9: ['Geas', 'Insect Plague'] },
    'Draconic Sorcery': { 3: ['Alter Self', 'Chromatic Orb', 'Command', "Dragon's Breath"], 5: ['Fear', 'Fly'], 7: ['Arcane Eye', 'Charm Monster'], 9: ['Legend Lore', 'Summon Dragon'] }
  };
  // Ability Score Improvement levels; 19 is the Epic Boon (an epic feat, or an improvement).
  const ASI_LEVELS = { Fighter: [4, 6, 8, 12, 14, 16, 19], Rogue: [4, 8, 10, 12, 16, 19] };
  const asiCount = (cls, L) => ((CLASSES[cls] || {}).asi || ASI_LEVELS[cls] || [4, 8, 12, 16, 19]).filter(n => n <= L).length;
  const RIDERS = { Rogue: 'Sneak Attack', Paladin: 'Divine Smite', Ranger: "Hunter's Mark" };

  const clampL = L => Math.max(1, Math.min(20, parseInt(L, 10) || 1));
  // Multiclassing (PHB 2024). b.more = [{ cls, sub, level, cantrips, spells }]: the classes after the first, each with its own level
  // and spells. b.level stays the character level; the first class has the levels the others don't.
  // partsOf: every class of the build, the first one first; src is where its cantrips and spells are kept.
  const partsOf = b => { const more = (b.more || []).filter(m => m.cls && +m.level > 0);
    return [{ cls: b.cls, sub: b.sub || '', level: Math.max(1, clampL(b.level) - more.reduce((n, m) => n + +m.level, 0)), src: b }].concat(more.map(m => ({ cls: m.cls, sub: m.sub || '', level: +m.level, src: m }))); };
  const partOf = (b, cls) => { const ps = partsOf(b); return ps.find(x => x.cls === cls) || ps[0]; };
  // The level a feature counts with: its class's, or the character's (species traits, feats).
  const lvIn = (b, cls) => { const x = cls && partsOf(b).find(y => y.cls === cls); return x ? x.level : clampL(b.level); };
  const asiTotal = b => partsOf(b).reduce((n, x) => n + asiCount(x.cls, x.level), 0);
  // 13 or more in the primary ability of every class you have and of the new one ('str|dex': either). A pack's class: its most important ability.
  const MC_REQ = { Barbarian: ['str'], Bard: ['cha'], Cleric: ['wis'], Druid: ['wis'], Fighter: ['str|dex'], Monk: ['dex', 'wis'], Paladin: ['str', 'cha'], Ranger: ['dex', 'wis'], Rogue: ['dex'], Sorcerer: ['cha'], Warlock: ['cha'], Wizard: ['int'] };
  // What stops the build from taking a first level in cls ('' when nothing does).
  function multiclassProblem(b, cls) {
    const s = finalScores(b), miss = [...new Set(partsOf(b).map(x => x.cls).concat(cls).flatMap(k => MC_REQ[k] || [priorityOf(k)[0]]))].filter(r => !r.split('|').some(a => s[a] >= 13));
    return miss.length ? `Needs ${miss.map(r => r.split('|').map(a => a.toUpperCase()).join(' or ')).join(' and ')} 13` : '';
  }
  // The skill a class gives when it is not your first (the other classes give none).
  const MC_SKILL = { Bard: 1, Ranger: 1, Rogue: 1 };
  // One-third casters (a pack subclass with caster: { type: 'third' }): spells from level 3.
  // shortcut: every one-third caster gets the same cantrip and prepared numbers, upgrade if a pack's differ
  const THIRD_PREPARED = [0, 0, 3, 4, 4, 4, 5, 6, 6, 7, 8, 8, 9, 10, 10, 11, 11, 11, 12, 13];
  const casterOf = (cls, sub) => (CLASSES[cls] || {}).caster || (sub && F.casterOf(cls, sub)) || null;
  function maxSpellLevel(cls, L, sub) {
    const c = casterOf(cls, sub); if (!c) return 0;
    if (Array.isArray(c.slots)) return (c.slots[clampL(L) - 1] || []).length;   // a pack class's own slot table (sidekick Spellcaster)
    if (c.type === 'third') return L < 3 ? 0 : (FULL_CASTER_SLOTS[Math.ceil(L / 3) - 1] || []).length;
    if (c.type === 'full') return Math.min(9, Math.ceil(L / 2));
    if (c.type === 'pact') return Math.min(5, Math.ceil(L / 2));
    return Math.min(5, Math.ceil(L / 4));   // half casters (2024: slots from level 1)
  }
  const third = (cls, sub) => !(CLASSES[cls] || {}).caster && !!casterOf(cls, sub);
  // picks: the build's, for an option that adds cantrips (Divine Order: Thaumaturge, cantrips: 1)
  const cantripCount = (cls, L, sub, picks) => { const t = third(cls, sub) ? (L >= 3 ? [2, 10, 99] : null) : CANTRIPS[cls] || (CLASSES[cls] || {}).cantrips;
    return (t ? t[0] + (L >= t[1] ? 1 : 0) + (L >= t[2] ? 1 : 0) : 0) + (picks ? featuresOf({ cls, sub, level: L }).reduce((n, f) => n + (+(optOf(f, picks) || {}).cantrips || 0), 0) : 0); };
  const preparedCount = (cls, L, sub) => (third(cls, sub) ? THIRD_PREPARED : PREPARED[cls] || (CLASSES[cls] || {}).known || [])[clampL(L) - 1] || 0;
  // The spells a build picks from. A one-third caster's Spellcasting feature names the class whose list it uses
  // ("Wizard spells with INT"); when it names none (a list made of schools), every spell is offered and the school filter narrows it.
  // A class or subclass whose list is "every spell of your chosen schools" says so itself (a pack's field):
  // spellSchools: { count: { level: how many schools }, also: [cantrips any of them may take] }
  const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
  // prepared: [[primary, secondary, ...] for levels 1-20]: the most level 1+ spells from each school (Thaumaturge); alsoCount: how many of the also cantrips you may know
  const schoolList = (cls, sub) => { const x = (F.SUBCLASSES[sub] || {}).spellSchools || (CLASSES[cls] || {}).spellSchools; return x ? { count: x.count || { 1: 1 }, also: x.also || [], prepared: x.prepared, alsoCount: x.alsoCount } : null; };
  // the build's schools (picks['Spell schools'], in order) with the most level 1+ spells each may have at level L; [] when the class sets no such limit
  const schoolCaps = (cls, sub, L, schools) => { const row = ((schoolList(cls, sub) || {}).prepared || [])[clampL(L) - 1]; return row ? [].concat(schools || []).map((school, i) => ({ school, max: row[i] || 0 })) : []; };
  // schools: the build's picks['Spell schools'], for a class above (others ignore it). L: the level, for a feature that opens
  // other classes' lists (Magical Secrets: spellLists ['Cleric', 'Druid', 'Wizard']).
  function spellList(cls, sub, maxL, schools, L) {
    const sl = schoolList(cls, sub), more = L ? featuresOf({ cls, sub, level: L }).flatMap(f => f.spellLists || []) : [];
    const all = [...new Map(spellListAll(cls, sub, maxL).concat(...more.map(l => E.spellsFor(l, maxL))).map(x => [x.name, x])).values()];
    return sl && (schools || []).length ? all.filter(x => schools.includes(x.school) || sl.also.includes(x.name)) : all;
  }
  function spellListAll(cls, sub, maxL) {
    if (!third(cls, sub)) return E.spellsFor(cls, maxL);
    const m = /^(\w+) spells/.exec((F.subclassFeatures(sub).find(f => f.name === 'Spellcasting') || {}).text || ''), from = m && CLASSES[m[1]] ? m[1] : ((F.SUBCLASSES[sub] || {}).caster || {}).list || '';
    return from ? E.spellsFor(from, maxL) : Object.entries(E.SPELLS).filter(([, x]) => x.level <= maxL).map(([slug, x]) => Object.assign({ slug }, x));
  }
  const kitsOf = cls => CLASS_KITS[cls] || (CLASSES[cls] || {}).kits || [];   // a content pack's class brings its own
  // Spells a build always has prepared: the table above, and any feature that brings spells (a pack's "Light Domain Spells": spells: { level: [names] }).
  // SRD 5.2 lineage and legacy spells (the species' options only name them in their text): { option: { level: [spells] } }
  const SPECIES_SPELLS = {
    Drow: { 1: ['Dancing Lights'], 3: ['Faerie Fire'], 5: ['Darkness'] }, 'High Elf': { 1: ['Prestidigitation'], 3: ['Detect Magic'], 5: ['Misty Step'] }, 'Wood Elf': { 1: ['Druidcraft'], 3: ['Longstrider'], 5: ['Pass without Trace'] },
    'Forest Gnome': { 1: ['Minor Illusion', 'Speak with Animals'] }, 'Rock Gnome': { 1: ['Mending', 'Prestidigitation'] },
    Abyssal: { 1: ['Poison Spray'], 3: ['Ray of Sickness'], 5: ['Hold Person'] }, Chthonic: { 1: ['Chill Touch'], 3: ['False Life'], 5: ['Ray of Enfeeblement'] }, Infernal: { 1: ['Fire Bolt'], 3: ['Hellish Rebuke'], 5: ['Darkness'] },
  };
  // Every spell a species trait, a feature, the option picked for it, a feat or an invocation gives, and how it is cast:
  // name -> { ability, free, res (the tracker that counts the free casts; '' = once per Long Rest each), atWill, cost, share, needSlot }.
  // Species traits and feats cast free by default; a class feature when it says so (spellsFree, spellsCard: its uses count them, spellsAtWill, spellsShare).
  function grantedSpells(b) {
    b = withFrom(b);
    const at = (o, L) => Object.entries(o || {}).filter(([lv]) => +lv <= L).flatMap(([, s]) => s), out = {}, picks = b.picks || {}, multi = multiOf(b);
    const mine = m => [].concat(picks[m.key] || []).filter(x => m.options.some(o => o.name === x));
    const picked = f => multi.filter(m => m.name === f.name && /: spells( \d+)?$/.test(m.key)).flatMap(mine);
    const inv = multi.filter(m => m.key === 'Eldritch Invocations' || /: invocations$/.test(m.key)).flatMap(mine).map(n => Object.assign({ name: n, source: 'Invocation' }, F.INVOCATIONS[n]));
    featuresOf(b).concat(featFeatures(b), inv).forEach(f => {
      const o = optOf(f, picks) || {}, g = k => (o[k] !== undefined ? o[k] : f[k]), lin = SPECIES_SPELLS[o.name], feat = f.source === 'Feat', sp = !!f.species;   // F.speciesTraits tags its traits
      const L = lvIn(b, f.cls), names = at(f.spells, L).concat(at(o.spells, L), at(lin, L), picked(f)); if (!names.length) return;
      const sf = g('spellsFree'), share = g('spellsShare'), aw = g('spellsAtWill'), need = !!g('spellsNeedSlot'), uses = o.uses || f.uses;
      const free = sf !== false && !need && !!(sp || feat || sf || g('spellsCard') || share || aw);
      const card = o.uses ? `${f.name}: ${o.name}` : feat ? `Feat: ${f.full}` : f.name;   // the tracker derive makes for it
      const res = share || (feat ? (g('spellsCard') ? card : '') : sp ? (uses || g('spellsCard') ? card : '') : (g('spellsCard') || typeof sf === 'object' ? f.spellsRes || card : ''));
      let ab = o.spellAbility || f.spellAbility || (lin ? 'choose' : '');
      // a feat that raises INT, WIS or CHA casts its spells with that ability (Fey-Touched)
      if (!ab && feat && f.asi && (f.asi.options || []).every(a => ['int', 'wis', 'cha'].includes(a))) ab = (b.featAsi || {})[f.full] || '';
      if (ab === 'choose') ab = [].concat(picks[`${f.name}: ability`] || [])[0] || '';
      names.forEach(n => { if (out[n] && (out[n].free || !free)) return;   // a spell two sources give: the free one, else the first
        out[n] = { ability: ab || undefined, free, res, atWill: aw === true || [].concat(aw || []).includes(n), cost: (g('spellCost') || {})[n], share: share || undefined, needSlot: need }; });
    });
    return out;
  }
  // spellsNeedSlot: only once you have slots of the spell's level
  const alwaysPrepared = b => { const parts = partsOf(b), at = x => Object.entries((x.level >= 3 && SUBCLASS_SPELLS[x.sub]) || {}).filter(([lv]) => +lv <= x.level).flatMap(([, s]) => s), g = grantedSpells(b), top = Math.max(...parts.map(x => maxSpellLevel(x.cls, x.level, x.sub)));
    return [...new Set(parts.flatMap(at).concat(Object.keys(g).filter(n => !g[n].needSlot || (E.findSpell(n) || {}).level <= top)))].filter(n => E.findSpell(n)); };
  const byLevel = (spec, L) => { if (spec === null || typeof spec !== 'object') return spec; let v; Object.keys(spec).map(Number).sort((a, b) => a - b).forEach(k => { if (L >= k) v = spec[k]; }); return v; };
  const ordinal = n => n + (Math.floor(n % 100 / 10) === 1 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');

  // Every feature the build has at its level, each with the option picked for it (b.picks[feature name]).
  function featuresOf(b) {
    const L = clampL(b.level);
    const traits = F.speciesTraits(b.species);
    // js/data.js lists a few species features with uses that engine/features.js leaves out (Stonecunning, Heroic Inspiration)
    const more = ((SPECIES[b.species] || {}).trackers || []).filter(t => !traits.some(f => f.name === t.name)).map(t => Object.assign({ source: b.species }, t));
    // A feature two classes give (Extra Attack, Channel Divinity) counts once: the copy of the class with more levels.
    // One that asks its own picks (Fighting Style, Expertise) is kept apart, as "Fighting Style (Paladin)".
    // shortcut: the engine reads one option per feature name, upgrade if two classes share a feature with options
    const parts = partsOf(b), own = [];
    parts.forEach(x => [].concat(F.classFeatures(x.cls), x.sub && x.level >= 3 ? F.subclassFeatures(x.sub) : []).filter(f => (f.level || 1) <= x.level).forEach(f => {
      const i = own.findIndex(g => g.name === f.name && g.cls !== f.cls);
      if (i < 0) own.push(f); else if (f.style || f.expertise || f.skillChoice) own.push(Object.assign(f, { name: `${f.name} (${x.cls})`, dup: true }));
      else if (x.level > lvIn(b, own[i].cls)) own[i] = f; }));
    // extraTraits: { from: 'Variable Trait', count }: a feat or feature that gives more picks of a species trait, "Variable Trait (4th)"...
    const extra = []; own.concat(featFeatures(b)).filter(f => f.extraTraits).forEach(f => { const x = f.extraTraits, like = traits.filter(t => t.distinct === x.from || t.name.startsWith(x.from)); if (!like.length) return;
      for (let i = 0; i < (x.count || 1); i++) extra.push(Object.assign({}, like[0], { name: `${x.from} (${ordinal(like.length + extra.length + 1)})`, level: 1, source: f.name })); });
    return [].concat(traits, more, extra, own).filter(f => (f.level || 1) <= L);
  }
  // choiceFrom: { key, index }: the feature's option is not asked; it is the index-th pick of b.picks[key]
  // (a "primary school" feature: the 1st of 'Spell schools', in the order they were tapped). Returns the build with those picks filled in.
  function withFrom(b) {
    const fs = featuresOf(b).filter(f => f.choiceFrom); if (!fs.length) return b;
    const picks = Object.assign({}, b.picks); fs.forEach(f => { picks[f.name] = [].concat(picks[f.choiceFrom.key] || [])[f.choiceFrom.index || 0]; });
    return Object.assign({}, b, { picks });
  }
  // The option picked for a feature; a Fighting Style feature's is the style feat (or class style) itself.
  const optOf = (f, picks) => { const v = picks[f.name], s = f.style && (F.FEATS[v] || F.CLASS_STYLES[v]); return s ? Object.assign({ name: v }, s) : (f.choices || []).find(o => o.name === v) || null; };
  // A prerequisite the build can be checked against: species (a word of it), feat(s) taken, choice (any pick), level.
  // (featOptions checks ability scores and spellcasting.)
  const words = x => ` ${String(x || '').toLowerCase().trim().replace(/\s+/g, ' ')} `;
  function meets(b, pr) {
    if (!pr) return true; const any = v => [].concat(v), vals = [].concat(...Object.values(b.picks || {}));
    return (pr.species === undefined || any(pr.species).some(s => words(b.species).includes(words(s)))) && (pr.feat === undefined || any(pr.feat).some(n => featsOfBuild(b).includes(baseFeat(n))))
      && (pr.choice === undefined || any(pr.choice).some(n => vals.includes(n))) && (pr.level === undefined || clampL(b.level) >= pr.level);
  }
  const featAllowed = (b, name) => meets(b, (F.FEATS[baseFeat(name)] || {}).prereq);
  // The choices the creator must ask: features with options, and Fighting Style. A choiceFrom one is shown, not asked (fixed).
  function choicesOf(b) {
    b = withFrom(b);
    const all = featuresOf(b).concat(featFeatures(b)), picks = b.picks || {};
    // Fighting Style: the style feats (a pack's class-only one carries cls) and the class's own (Blessed Warrior), less a style taken on another one
    const styles = f => Object.keys(F.FEATS).filter(k => F.FEATS[k].cat === 'fightingStyle' && (!F.FEATS[k].cls || (f.source !== 'Feat' && [].concat(F.FEATS[k].cls).includes(f.cls))))
      .concat(f.source === 'Feat' ? [] : Object.keys(F.CLASS_STYLES).filter(k => F.CLASS_STYLES[k].cls === f.cls))
      .filter(k => !all.some(g => g !== f && g.style && picks[g.name] === k)).map(k => ({ name: k, text: (F.FEATS[k] || F.CLASS_STYLES[k]).text }));
    // distinct: features sharing the key (three Variable Traits) can't take the same option twice
    const taken = f => all.filter(g => g !== f && f.distinct && g.distinct === f.distinct).map(g => picks[g.name]).filter(Boolean);
    return all.filter(f => f.choices || f.style).map(f => f.choiceFrom ? { name: f.name, source: f.source, fixed: true, from: f.choiceFrom, options: f.choices.filter(o => o.name === picks[f.name]) }
      : { name: f.name, source: f.source, options: f.choices ? f.choices.filter(o => !taken(f).includes(o.name) && meets(b, o.prereq)) : styles(f) });
  }
  // The features that make you pick several things: maneuvers and the like (pick), extra skills, Expertise, Metamagic,
  // Eldritch Invocations, Weapon Mastery. Picks are lists in b.picks[key]; the engine reads the same keys from sheet.choices.
  // Spells a spellPick spec offers: { count, level, lists, schools, names, ritual, maxLevel } (Fey-Touched, Mystic Insights, Spell Surge, Pact of the Tome).
  // maxLevel: a level, or 'slots' (up to the highest level of slot the build has: Magical Discoveries).
  const spellsFor = (spec, b) => { const top = spec.maxLevel === 'slots' ? (b ? maxSpellLevel(b.cls, b.level, b.sub) : 9) : spec.maxLevel == null ? 9 : spec.maxLevel;
    return Object.values(E.SPELLS).filter(x => (spec.level == null || x.level === spec.level) && x.level <= top && (!spec.lists || spec.lists.some(l => (x.classes || []).includes(l)))
    && (!spec.schools || spec.schools.includes(x.school)) && (!spec.names || spec.names.includes(x.name)) && (!spec.ritual || x.ritual)).map(x => ({ name: x.name, label: `${x.name}${x.level ? '' : ' (cantrip)'}` })).sort((x, y) => x.name.localeCompare(y.name)); };
  // Pact of the Tome's Book of Shadows: three cantrips and two level 1 rituals from any class
  const TOME = [{ count: 3, level: 0, label: 'Book of Shadows cantrips' }, { count: 2, level: 1, ritual: true, label: 'Book of Shadows rituals' }];
  // The feats the build has: the background's (or its swap), Human Versatile, those taken at improvements, and Lessons of the First Ones.
  const baseFeat = n => String(n).replace(/\s*\(.*\)$/, '');
  const featsFull = b => [b.bgFeat || (BACKGROUNDS[b.bg] || {}).feat, b.originFeat].concat(b.feats || [], [].concat((b.picks || {})['Lessons of the First Ones'] || [])).filter(Boolean);
  const featsOfBuild = b => featsFull(b).map(baseFeat);
  // A feat as a feature, so its choices, skill picks and spell picks are asked like a class feature's:
  // Magic Initiate (its list from the name, "Magic Initiate (Wizard)", or asked; INT, WIS or CHA asked), Skilled (three skills), Elemental Adept (a type).
  function featFeatures(b) {
    const seen = {};
    return featsFull(b).map(full => {
      const name = baseFeat(full), d = F.FEATS[name]; if (!d) return null;
      const k = seen[name] = (seen[name] || 0) + 1, key = k > 1 ? `${name} #${k}` : name;   // a repeatable feat taken twice asks twice
      const f = Object.assign({ name: key, full, source: 'Feat', level: 1 }, d);
      if (d.choose && d.choose.list) { const list = (/\((\w+)\)/.exec(full) || [])[1] || ((b.picks || {})[key]);
        if (!/\(/.test(full)) f.choices = d.choose.list.map(l => ({ name: l, text: `Spells from the ${l} list.` }));
        f.spellPick = list ? [{ count: 2, level: 0, lists: [list] }, { count: 1, level: 1, lists: [list] }] : []; f.spellAbility = d.spellAbility || 'choose'; }
      if (d.choose && d.choose.skills) f.skillChoice = { count: d.choose.skills, options: 'all' };
      return f;
    }).filter(Boolean);
  }
  // Skills a feature, its option or a feat gives outright (skills: ['stealth'] or 'all'; skillOrExpertise: ['arcana'] too, as known skills).
  const fixedSkills = (all, picks, key = 'skills') => [...new Set(all.flatMap(f => [].concat(f[key] || [], (optOf(f, picks) || {})[key] || [])).flatMap(s => (s === 'all' ? Object.keys(T.SKILLS) : [s])))];
  const ABIL_ASK = ['int', 'wis', 'cha'].map(a => ({ name: a, label: a.toUpperCase() }));
  function multiOf(b) {
    b = withFrom(b);
    const picks = b.picks || {}, all = featuresOf(b).concat(featFeatures(b)), parts = partsOf(b);
    const named = o => Object.entries(o).map(([name, v]) => ({ name, text: v.text || v }));
    const skill = ks => ks.filter(k => T.SKILLS[k]).map(k => ({ name: k, label: T.SKILL_NAMES[k] }));
    const base = [].concat((BACKGROUNDS[b.bg] || {}).skills || [], b.skillsClass || [], b.skillsSpecies || [], fixedSkills(all, picks), fixedSkills(all, picks, 'skillOrExpertise'));
    const got = (end, not) => Object.keys(picks).filter(k => k.endsWith(end) && k !== not).flatMap(k => picks[k]);
    const inv = Object.keys(picks).filter(k => k === 'Eldritch Invocations' || /: invocations$/.test(k)).flatMap(k => [].concat(picks[k]));
    // a pick of school options: only those of the primary school (the option's school, or its text's first word)
    const prim = [].concat(picks['Spell schools'] || [])[0], school = o => o.school || SCHOOLS.find(s => String(o.text || '').startsWith(s + '.'));
    // addSpellPick: { to, names }: another feature's spell pick offers more names (the Magus subclasses' "Spell Surge can also cast X or Y")
    const adds = to => all.flatMap(h => [].concat(h.addSpellPick || [], (optOf(h, picks) || {}).addSpellPick || [])).filter(a => a.to === to).flatMap(a => a.names);
    const base0 = () => base.concat(Object.keys(picks).filter(k => k.endsWith(': skills')).flatMap(k => picks[k]));
    // a class that is not your first gives one of its skills (Bard: any), not the class's usual picks
    const mc = parts.slice(1).filter(x => MC_SKILL[x.cls]).map(x => { const key = `${x.cls} multiclass: skills`, mine = [].concat(picks[key] || []);
      return { name: `${x.cls} multiclass`, source: x.cls, key, count: MC_SKILL[x.cls], options: skill(((CLASSES[x.cls].skillChoices || {}).options || []).filter(k => mine.includes(k) || !base0().includes(k))) }; });
    return mc.concat(all.flatMap(f => {
      const L = lvIn(b, f.cls), n = v => byLevel(v, L) || 0;   // counts and option levels go by the feature's own class level
      const out = [], o = optOf(f, picks) || {}, g = k => f[k] || o[k], feat = f.source === 'Feat';
      // ordered: a choiceFrom reads this pick by position, so the tap order counts (1st, 2nd...)
      const add = (key, count, options, more) => { if (count > 0 && options.length) out.push(Object.assign({ name: f.name, source: f.source, key, count: Math.min(count, options.length), options }, all.some(h => h.choiceFrom && h.choiceFrom.key === key) ? { ordered: true } : {}, more)); };
      if (f.pick) add(f.pick.key, n(f.pick.count), (f.options || []).filter(x => (x.level || x.min || 1) <= L && (!prim || !school(x) || school(x) === prim)));
      if (f.name === 'Spellcasting' && schoolList(f.cls, f.sub || '')) add('Spell schools', n(schoolList(f.cls, f.sub || '').count), SCHOOLS.map(x => ({ name: x, label: x })));
      // skillChoice (the feature's or its option's). orExpertise / expertiseFrom 'self': a skill you have may be picked (Expertise then);
      // orElse: [skills] to fill the count when the listed ones are known already ("or another skill")
      const sc = g('skillChoice');
      if (sc) { const key = f.name + ': skills', keep = sc.orExpertise || f.expertiseFrom === 'self', ok = k => keep || (!base.includes(k) && !got(': skills', key).includes(k)), list = s => (s === 'all' ? Object.keys(T.SKILLS) : s || []);
        const opts = list(sc.options).filter(ok);
        add(key, n(sc.count), skill(opts.length < n(sc.count) ? opts.concat(list(sc.orElse).filter(k => ok(k) && !opts.includes(k))) : opts), sc.orExpertise ? { orExpertise: true } : undefined); }
      const ex = g('expertise');
      if (ex) { const key = f.name + ': expertise', self = f.expertiseFrom === 'self' && [].concat(picks[f.name + ': skills'] || [], fixedSkills([f], picks), fixedSkills([f], picks, 'skillOrExpertise'));
        add(key, n(ex), skill([...new Set(self || base.concat(got(': skills')))].filter(k => (self || !f.expertiseFrom || f.expertiseFrom.includes(k)) && !got(': expertise', key).includes(k)))); }
      // a feat's Metamagic or invocations (Metamagic Adept, Eldritch Adept) are its own picks, under '<feat>: metamagic' / '<feat>: invocations'
      if (g('metamagic')) add(feat ? f.name + ': metamagic' : 'Metamagic', n(g('metamagic')), named(F.METAMAGIC));
      if (f.invocations) { const key = feat ? f.name + ': invocations' : 'Eldritch Invocations', own = [].concat(picks[key] || []);
        // a prerequisite (Pact of the Blade, Thirsting Blade) must be picked too; a feat's, for a non-Warlock: only those with none
        add(key, n(f.invocations), named(F.INVOCATIONS).filter(o => { const iv = F.INVOCATIONS[o.name]; return feat && !parts.some(x => x.cls === 'Warlock') ? !iv.needs && (iv.min || 1) <= 1 : (iv.min || 1) <= L && (!iv.needs || inv.includes(iv.needs) || inv.includes(o.name)); })
          .filter(o => !feat || !(picks['Eldritch Invocations'] || []).includes(o.name)).map(o => Object.assign(o, F.INVOCATIONS[o.name].needs ? { text: `Needs ${F.INVOCATIONS[o.name].needs}. ${o.text}` } : {})));
        if (own.includes('Pact of the Tome')) TOME.forEach((x, i) => add(`Pact of the Tome: spells ${i + 1}`, x.count, spellsFor(x)));
        const lessons = own.filter(x => x === 'Lessons of the First Ones').length;
        if (lessons) add('Lessons of the First Ones', lessons, Object.keys(F.FEATS).filter(k => F.FEATS[k].cat === 'origin' && meets(b, F.FEATS[k].prereq)).map(k => ({ name: k, text: F.FEATS[k].text }))); }
      // a feature (or the option picked for it) that asks which spell(s): Mystic Insights, Spell Surge; count: a number, by level ({1:1, 5:2}) or 'pb'
      const extra = adds(f.name);
      // lists '$pick:<feat>': that feat's list (Magic Initiate (Wizard), or its pick); schools '$choice': the school picked for this feature
      const from = x => Object.assign({}, x, extra.length && x.names ? { names: x.names.concat(extra) } : {}, /^\$pick:/.test(x.lists) ? { lists: [(/\((\w+)\)/.exec(featsFull(b).find(n => baseFeat(n) === x.lists.slice(6)) || '') || [])[1] || picks[x.lists.slice(6)]].filter(Boolean) } : {},
        x.schools === '$choice' ? { schools: [].concat(picks[f.name] || []) } : {});
      [].concat(f.spellPick || [], o.spellPick || []).filter(x => (x.from || 1) <= L).forEach((x, i) => add(`${f.name}: spells${i ? ' ' + (i + 1) : ''}`, F.scale(x.count, { level: L }), spellsFor(from(x), partOf(b, f.cls))));
      // spellAbility 'choose' (and the lineages' "INT, WIS or CHA"): asked once per source
      if ((o.spellAbility || f.spellAbility || (SPECIES_SPELLS[o.name] ? 'choose' : '')) === 'choose') add(f.name + ': ability', 1, ABIL_ASK);
      const m = (f.fx || []).find(x => x.type === 'mastery');
      if (m) add('Weapon Mastery', n(m.value), Object.keys(F.WEAPONS).filter(k => F.WEAPONS[k].mastery && (!/melee/.test(f.text) || F.WEAPONS[k].range === 'melee')).map(k => ({ name: k, label: `${k} (${F.WEAPONS[k].mastery})` })));
      return out;
    }));
  }
  const pointBuyCost = base => T.ABILS.reduce((n, a) => n + (PB_COST[base[a]] === undefined ? 99 : PB_COST[base[a]]), 0);
  // a pack class: its own priority, else its casting ability, then its saves, then the rest
  const priorityOf = cls => PRIORITY[cls] || (CLASSES[cls] || {}).priority || [...new Set([((CLASSES[cls] || {}).caster || {}).ability].concat((CLASSES[cls] || {}).saves || [], T.ABILS).filter(a => T.ABILS.includes(a)))];
  const suggestScores = cls => Object.fromEntries(priorityOf(cls).map((a, i) => [a, ARRAY[i]]));
  function finalScores(b) {
    // a feat taken at a level-up can raise one ability (b.featAsi: feat -> ability)
    const epic = a => (b.feats || []).reduce((n, f) => n + ((b.featAsi || {})[f] === a && (((F.FEATS[f] || {}).asi || {}).max || 20) > 20 ? ((F.FEATS[f] || {}).asi || {}).amount || 1 : 0), 0);
    const fromFeats = a => (b.feats || []).reduce((n, f) => n + ((b.featAsi || {})[f] === a ? ((F.FEATS[f] || {}).asi || {}).amount || 1 : 0), 0);
    // an Epic Boon raises a score up to 30 (its asi.max); everything else stops at 20
    const cap = a => Math.max(20, ...(b.feats || []).filter(f => (b.featAsi || {})[f] === a).map(f => ((F.FEATS[f] || {}).asi || {}).max || 20));
    const s = Object.fromEntries(T.ABILS.map(a => { const plain = Math.min(20, (+b.base[a] || 10) + ((b.bgBonus || {})[a] || 0) + ((b.asi || {})[a] || 0) + fromFeats(a) - epic(a)); return [a, Math.min(cap(a), plain + epic(a))]; }));
    // abil effects of features and their options (Primal Champion: STR and CON +4, max 25), on top of the usual cap
    const bb = withFrom(b), picks = bb.picks || {};
    featuresOf(bb).forEach(f => [].concat(f.fx || [], (optOf(f, picks) || {}).fx || []).forEach(x => { if (x.type === 'abil' && s[x.target] !== undefined) s[x.target] = Math.max(s[x.target], Math.min(x.max || 20, s[x.target] + (+x.value || 0))); }));
    return s;
  }

  // The sheet for a build. prev (the sheet being levelled up) keeps its used counts, HP lost, notes and gear.
  function derive(b0, prev) {
    const b = withFrom(b0), L = clampL(b.level), cls = CLASSES[b.cls] || {}, sp = SPECIES[b.species] || {}, bg = BACKGROUNDS[b.bg] || {};
    const stats = finalScores(b), mods = Object.fromEntries(T.ABILS.map(a => [a, T.mod(stats[a])])), pb = Math.ceil(L / 4) + 1;
    const ctx = { level: L, pb, mods }, picks = b.picks || {}, parts = partsOf(b), isA = k => parts.some(x => x.cls === k);
    const cxOf = f => { const lv = lvIn(b, f.cls); return lv === L ? ctx : { level: lv, pb, mods }; };   // a class feature scales with its class's level
    const speed = parseInt(sp.speed, 10) || 30, senses = sp.senses || ''; let hpBonus = 0;
    const fxHp = (fx, cx = ctx) => (fx || []).forEach(x => { if (x.type === 'hp') hpBonus += F.scale(x.value, cx) || 0; });   // Tough and the like
    const old = Object.fromEntries(((prev && prev.trackers) || []).map(t => [t.name, t]));
    const tracker = (name, o) => Object.assign({ id: (old[name] || {}).id || uid(), name, max: 0, used: old[name] ? Math.min(old[name].used || 0, o.max || 0) : o.recharge === 'empty' ? o.max || 0 : 0, recharge: null, desc: '' }, o);   // a pool you fill in play starts empty
    const multi = multiOf(b), mine = m => [].concat(picks[m.key] || []).filter(x => m.options.some(o => o.name === x)), all = featuresOf(b).concat(featFeatures(b));
    // a picked option's sense, speed and the like are the engine's to add (F.derive): the sheet keeps the species' own
    const trackers = featuresOf(b).map(f => {
      const pick = optOf(f, picks), cx = cxOf(f), L = cx.level;
      fxHp(f.fx, cx); fxHp(pick && pick.fx, cx);
      // an option with its own uses (Variable Traits); spellsFree: { uses, recharge }: the feature's card counts its free casts
      const sf = typeof f.spellsFree === 'object' ? f.spellsFree : {}, roll = byLevel((pick && pick.roll) || f.roll, L), uses = (pick && pick.uses) || f.uses || sf.uses;
      return tracker(pick ? `${f.name}: ${pick.name}` : f.name, { max: uses ? F.scale(uses, cx) : 0, recharge: byLevel((pick && pick.uses && pick.recharge) || f.recharge || sf.recharge, L) || null,
        desc: [f.text, pick && pick.text, roll && `Roll ${roll}.`].concat(multi.filter(m => m.name === f.name && mine(m).length).map(m => `Chosen: ${mine(m).map(x => { const o = m.options.find(y => y.name === x); return o.label || (o.text ? `${x} (${o.text})` : x); }).join('; ')}.`)).filter(Boolean).join(' '), source: f.source });
    });
    const feat = (name, why) => { const d = F.FEATS[String(name).replace(/\s*\(.*\)$/, '')] || {}, ch = picks[baseFeat(name)], opt = (d.choices || []).find(o => o.name === ch);
      fxHp(d.fx); trackers.push(tracker(`Feat: ${name}`, { max: d.uses ? F.scale(d.uses, ctx) || 0 : 0, recharge: byLevel(d.recharge, L) || null,
        desc: [d.text, opt && `Chosen: ${opt.name}. ${opt.text || ''}`, (b.featAsi || {})[name] && `+1 ${String(b.featAsi[name]).toUpperCase()}.`, why].filter(Boolean).join(' '), source: why })); };
    if (b.bgFeat || bg.feat) feat(b.bgFeat || bg.feat, `Origin feat from the ${b.bg} background.`);
    (b.feats || []).forEach(n => feat(n, 'Feat taken in place of an Ability Score Improvement.'));
    if (b.originFeat) feat(b.originFeat, 'Origin feat from Human (Versatile).');
    [].concat(picks['Lessons of the First Ones'] || []).forEach(n => feat(n, 'Origin feat from Lessons of the First Ones.'));
    (prev ? prev.trackers : []).filter(t => t.custom).forEach(t => trackers.push(t));

    const skills = {}, expertise = Object.assign({}, prev && prev.expertise), ends = e => multi.filter(m => m.key.endsWith(e) && !m.orExpertise).flatMap(mine);
    [].concat(bg.skills || [], b.skillsClass || [], b.skillsSpecies || [], ends(': skills'), fixedSkills(all, picks)).forEach(s => { skills[s] = true; });
    // proficiency, or Expertise when you have it already (skillOrExpertise, skillChoice.orExpertise)
    multi.filter(m => m.orExpertise).flatMap(mine).concat(fixedSkills(all, picks, 'skillOrExpertise')).forEach(s => { if (skills[s]) expertise[s] = true; else skills[s] = true; });
    ends(': expertise').forEach(s => { expertise[s] = true; });
    const kit = kitsOf(b.cls)[b.kit || 0] || { items: [], gp: 0 };
    const bgKit = b.bgKit === 'gp' || !bg.kit ? { items: [], gp: 50 } : bg.kit;
    const items = prev ? null : kit.items.concat(bgKit.items);
    const inventory = prev ? prev.inventory.slice() : items.map(([qty, name]) => ({ id: uid(), name, qty }));
    const has = n => inventory.some(i => i.name === n);
    const weapons = prev ? prev.weapons.slice() : [...new Set(items.map(i => i[1]))].filter(n => F.WEAPONS[n]).map(n => weapon(n, mods, b.cls));
    if (!prev && !weapons.length && cls.startWeapon) weapons.push(Object.assign({ id: uid(), isProf: true }, cls.startWeapon));
    // what features, their options and feats bring: unarmed (true, or { dice, type, ability, dex: the better of STR and DEX }: Claws 1d4 Slashing), weapon
    // ({ name, dmgDice, dmgType, ability ('finesse': the better of STR and DEX), range }: Psychic Blade), items ([[qty, name]]: a gained feature's kit)
    const gives = k => all.flatMap(f => [].concat(f[k] || [], (optOf(f, picks) || {})[k] || []).map(v => [v, f]));
    const best = mods.dex > mods.str ? 'dex' : 'str', ab = a => (a === 'finesse' ? best : a || 'str');
    gives('items').forEach(([[qty, name], f]) => { if ((!prev || (f.level || 1) > +prev.level) && !has(name)) inventory.push({ id: uid(), name, qty }); });
    gives('weapon').forEach(([w]) => { if (!weapons.some(x => x.name === w.name)) weapons.push(Object.assign({ id: uid(), isProf: true, range: 'melee' }, w, { ability: ab(w.ability) })); });
    // an Unarmed Strike row when it is worth a button: Monk (Martial Arts die), or a feature, feat or option with unarmed: { dice } (a natural weapon, a pack's feat)
    const ua = gives('unarmed').map(([u]) => (u === true ? {} : u)).sort((x, y) => F.diceMax(y.dice || '1') - F.diceMax(x.dice || '1'))[0];
    if ((isA('Monk') || ua) && !weapons.some(w => /^Unarmed Strike/.test(w.name))) weapons.push({ id: uid(), name: 'Unarmed Strike', ability: isA('Monk') || (ua && ua.dex) ? best : ab(ua && ua.ability),
      dmgDice: ua && ua.dice ? ua.dice : '1', dmgType: (ua && ua.type) || 'Bludgeoning', isProf: true, range: 'melee' });

    // Level up keeps the armor the hero has on (prev.armorName; '' is none); a new hero wears the best armor in the kit.
    const armor = prev && prev.armorName != null ? (has(prev.armorName) ? T.wornArmor(prev) : null) : Object.keys(ARMOR).filter(has).map(n => ARMOR[n]).sort((x, y) => y.base - x.base)[0];
    // Unarmored Defense: the first class that has it (a second one's is not gained)
    const ud = (parts.find(x => x.cls === 'Barbarian' || x.cls === 'Monk') || {}).cls;
    const shield = prev && prev.armorName != null ? !!prev.shield : has('Shield') && ud !== 'Monk';
    let ac = armor ? armor.base + Math.min(mods.dex, armor.dex) : 10 + mods.dex + (ud === 'Barbarian' ? mods.con : ud === 'Monk' ? mods.wis : parts.some(x => x.sub === 'Draconic Sorcery' && x.level >= 3) ? mods.cha : 0);
    if (shield) ac += 2;

    // the first class's first level is its whole Hit Die; every other level is the average of its class's die
    const hd = cls.hitDie || 8, per = x => (CLASSES[x.cls] || {}).hitDie || 8;
    const maxHp = Math.max(L, hd / 2 - 1 + parts.reduce((n, x) => n + x.level * (per(x) / 2 + 1 + mods.con), 0) + (sp.hpPerLevel || 0) * L + hpBonus);
    const casters = parts.map(x => Object.assign({ c: casterOf(x.cls, x.level >= 3 && x.sub) }, x)).filter(x => x.c), c = casters.length ? casters[0].c : null;
    const classes = parts.map(x => ({ className: x.cls, level: x.level, subClass: x.level >= 3 ? x.sub : '' }));
    const spellSlots = slotsFor(c, L, prev, parts.length > 1 && classes);
    const spells = spellRows(parts.flatMap(x => [].concat(x.src.cantrips || [], x.src.spells || [])).concat(alwaysPrepared(b))).concat(((prev && prev.spells) || []).filter(s => s.custom));   // spells you added yourself stay
    // another class's spells are cast with that class's ability
    casters.filter(x => x.c.ability !== c.ability).forEach(x => spells.forEach(r => { if ([].concat(x.src.cantrips || [], x.src.spells || []).includes(r.name)) r.ability = x.c.ability; }));
    // each spell's own casting ability (row.ability) and free cast: row.free = { res, used, cost } (res: the tracker it spends,
    // else once per Long Rest), row.atWill. spellsShare: one tracker of that name, 1 per Long Rest, counts them all.
    const free = grantedSpells(b), was = Object.fromEntries(((prev && prev.spells) || []).map(x => [x.name, x.free]));
    spells.forEach(x => { const g = free[x.name]; if (!g) return; if (g.ability) x.ability = g.ability; if (!g.free || !+x.level) return;
      x.free = Object.assign({ res: g.res || undefined, used: Math.min(1, ((was[x.name] || {}).used) || 0) }, g.cost > 1 ? { cost: g.cost } : {}); if (g.atWill) x.atWill = true; });
    [...new Set(Object.values(free).map(g => g.share).filter(Boolean))].forEach(s => trackers.push(tracker(s, { max: 1, recharge: 'long', desc: `One free cast of: ${Object.keys(free).filter(n => free[n].share === s).join(', ')}.` })));
    // the engine reads the keys of the build's current features only (a Fighting Style left from another class must not count);
    // an Eldritch Adept's invocation joins the Warlock's list
    const keys = new Set(choicesOf(b).map(x => x.name).concat(multi.map(m => m.key))), choices = Object.fromEntries(Object.entries(picks).filter(([k]) => keys.has(k)));
    const inv = multi.filter(m => m.key === 'Eldritch Invocations' || /: invocations$/.test(m.key)).flatMap(mine); if (inv.length) choices['Eldritch Invocations'] = inv;
    // feats, a repeatable one once per copy (n: its copy, with its own choice "Elemental Adept #2"), and a feat's Fighting Style (Fighting Initiate)
    const feats = featFeatures(b).map(f => { const k = +(/#(\d+)$/.exec(f.name) || [])[1] || 1, n = baseFeat(f.full); return { name: n, n: k > 1 ? k : undefined, choice: (b.featAsi || {})[f.full] || picks[f.name] || undefined }; })
      .concat(featFeatures(b).concat(featuresOf(b).filter(f => f.dup)).filter(f => f.style && F.FEATS[picks[f.name]]).map(f => ({ name: picks[f.name] })));   // and a second class's style

    const lost = prev ? Math.max(0, (+prev.maxHp || 0) - (+prev.hp || 0)) : 0;
    return Object.assign({}, prev || {}, {
      version: 3, name: b.name || (prev && prev.name) || '', className: b.cls, subClass: classes[0].subClass, race: b.species, level: String(L),
      classes: parts.length > 1 ? classes : undefined,   // the engine reads each class's level from it
      bg: b.bgFeat && b.bgFeat !== bg.feat ? `${b.bg} (${b.bgFeat})` : b.bg,   // a swapped feat: the engine must not add the background's usual one
      stats, saves: Object.fromEntries((cls.saves || []).map(a => [a, true])), skills, expertise,
      ac: String(ac), speed: `${speed}ft`, senses, hitDice: `d${hd}`, maxHp: String(maxHp), hp: String(Math.max(0, maxHp - lost)), tempHp: prev ? prev.tempHp : '0',
      trackers, weapons, inventory, spells, spellSlots, choices, feats,
      armor: armor ? armor.kind : 'none', armorName: armor ? (prev && prev.armorName) || armor.name : '', armorIs: (armor && prev && prev.armorIs) || null, shield,   // the engine (F.derive) adds Defense, items and toggles on top
      spellAbility: c ? c.ability : '', pactMagic: casters.length > 0 && casters.every(x => x.c.type === 'pact'),
      currency: prev ? prev.currency : { cp: 0, sp: 0, ep: 0, gp: kit.gp + bgKit.gp, pp: 0 },
      notes: prev ? prev.notes : [bg.tool && `Tool: ${(b.origin || {}).tool || bg.tool}.`, sp.size && `Size: ${(b.origin || {}).size || sp.size}.`, (b.origin || {}).languages && `Languages: ${b.origin.languages}.`].filter(Boolean).join(' '),
      deathSaves: (prev && prev.deathSaves) || { successes: 0, failures: 0 }, conditions: (prev && prev.conditions) || {}, build: JSON.parse(JSON.stringify(b0)),
    });
  }
  // classes: a multiclass hero's (the Multiclass Spellcaster table, from the engine).
  // shortcut: a Warlock's Pact Magic slots join the others and come back on a Long Rest, upgrade if the sheet gets a pact pool of its own
  function slotsFor(c, L, prev, classes) {
    const slots = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { max: 0, used: 0 }]));
    if (classes) { const si = F.castingOf(classes).slotInfo; (si.slots || []).forEach((n, i) => { slots[i + 1].max = n; }); if (si.pact) slots[si.pact.level].max += si.pact.count; }
    else if (c && Array.isArray(c.slots)) (c.slots[L - 1] || []).forEach((n, i) => { slots[i + 1].max = n; });
    else if (c && c.type === 'third') (L >= 3 ? FULL_CASTER_SLOTS[Math.ceil(L / 3) - 1] : []).forEach((n, i) => { slots[i + 1].max = n; });
    else if (c && c.type === 'pact') { const [n, lv] = PACT_SLOTS[L - 1]; slots[lv].max = n; }
    else if (c) (FULL_CASTER_SLOTS[(c.type === 'full' ? L : Math.ceil(L / 2)) - 1] || []).forEach((n, i) => { slots[i + 1].max = n; });
    if (prev && prev.spellSlots) Object.keys(slots).forEach(n => { slots[n].used = Math.min((prev.spellSlots[n] || {}).used || 0, slots[n].max); });
    return slots;
  }
  const spellRows = names => [...new Set(names)].map(n => E.findSpell(n)).filter(Boolean).sort((x, y) => x.level - y.level || x.name.localeCompare(y.name))
    .map(s => ({ id: uid(), name: s.name, level: String(s.level), damage: (s.damage || []).map(d => `${d.dice} ${d.type || ''}`.trim()).join(' + ') }));
  let seq = 0; const uid = () => Date.now() * 1000 + (seq++ % 1000);

  function weapon(name, mods, cls) {
    const w = F.WEAPONS[name], fin = w.props.includes('F') || cls === 'Monk';
    const ability = w.range !== 'melee' ? 'dex' : fin && mods.dex > mods.str ? 'dex' : 'str';
    return { id: uid(), name, ability, dmgDice: w.dice, dmgType: w.type, isProf: true, range: w.range === 'melee' ? 'melee' : 'ranged' };
  }
  // Riders (situational on-hit features) a build brings: the class presets, features the engine resolves in its own
  // combat code (T.HOOK_RIDERS), and every feature or learned option with a rider in its data (maneuvers, Divine Fury).
  function ridersFor(b, sheet) {
    const L = clampL(b.level), p = F.derive(sheet || derive(b)), out = [];
    partsOf(b).map(x => RIDERS[x.cls]).filter(Boolean).filter(n => n !== 'Divine Smite' || lvIn(b, 'Paladin') >= 2).map(n => T.RIDER_PRESETS.find(x => x.name === n)).filter(Boolean).forEach(r => out.push(r));   // Hunter's Mark has no preset any more: casting it adds its rider
    Object.keys(T.HOOK_RIDERS).filter(h => p.hooks[h]).forEach(h => { const r = T.HOOK_RIDERS[h]; const e = p.hooks[h], dice = o => String(F.dice(o.dice, e.ctx || p.ctx));
      const lv = (e.ctx || p.ctx).level || L;   // options that arrive at a higher level (min), and a multi that grows with it ({ 17: 2 })
      out.push(Object.assign({ limit: 'turn', appliesTo: 'any' }, r, { name: e.choice ? e.choice.name : e.name, ask: String((e.choice || e.def).text || '').replace(/ ?(Applied|Used) automatically[^.]*\./, ''),
        multi: typeof r.multi === 'object' ? F.scale(r.multi, { level: lv }) || undefined : r.multi,
        options: r.options.filter(o => !o.min || lv >= o.min).map(o => Object.assign({}, o, o.dice ? { label: `${o.label} +${dice(o)}`.trim(), dice: dice(o) } : {})) })); });
    // Cunning Strike: trade Sneak Attack dice for an effect (two at Rogue 11), DC 8 + DEX + PB
    if (p.hooks.cunningStrike) { const dc = 8 + p.pb + p.mods.dex, rl = p.classLevel ? p.classLevel('Rogue') : L;
      out.push({ name: 'Cunning Strike', appliesTo: 'any', limit: 'none', multi: rl >= 11 ? 2 : 1, ask: `With Sneak Attack only: each effect costs Sneak Attack dice. Save DC ${dc}.${rl >= 11 ? ' Up to two effects.' : ''}`,
        options: F.cunningOptions(p).map(o => ({ label: `${o.name} (-${o.cost}d6)`, sneakCost: o.cost, note: `${o.text} DC ${dc}.` })) }); }
    p.riders.forEach(({ e, r, name, option }) => {
      const ctx = e.ctx || p.ctx, dice = r.dice ? String(F.dice(r.dice, ctx)) : '', type = r.type && r.type !== 'weapon' ? ' ' + r.type : '';
      const dc = r.save && 8 + p.pb + (r.save.dc === 'spell' ? p.mods[(casterOf(partOf(b, e.def.cls).cls, partOf(b, e.def.cls).sub) || {}).ability] || 0 : Math.max(...String(r.save.dc).split('|').map(a => p.mods[a] || 0)));
      const note = [r.save && `${r.save.abil.toUpperCase()} save DC ${dc}${r.cond ? `, or ${r.cond.join(', ')}` : ''}.`, !r.save && r.cond && `Target: ${r.cond.join(', ')}.`, r.push && `Push ${r.push} ft.`, r.log, (r.effect && r.effect.mods && r.effect.mods.note), !dice && (option || e.def).text].filter(Boolean).join(' ');
      const opt = Object.assign({ label: (option ? name : '') + (dice ? `${option ? ' ' : ''}+${String(dice).replace(/^(\d*)WDIE$/, (_, n) => `${n || 1} weapon die`)}${type}` : option ? '' : 'Use it') }, dice ? { dice } : {}, note ? { note } : {});
      const group = option ? e.name : name, had = out.find(x => x.name === group);
      if (had) return had.options.push(opt);
      // spell: on a spell's hit; anyHit: a spell's or a weapon's
      out.push({ name: group, auto: true, appliesTo: r.spell ? 'spell' : r.anyHit ? 'all' : r.ranged ? 'ranged' : r.melee || r.unarmed ? 'melee' : 'any', limit: r.once === 'turn' && !option ? 'turn' : 'none', options: [opt],
        cost: r.cost || undefined, whenOn: r.whenOn || undefined,
        ask: [r.unarmed && 'Unarmed Strike only.', r.whenOn && `Only while ${r.whenOn} is on.`, r.cost && `Costs ${r.cost.n} ${r.cost.res}.`, !option && e.def.text].filter(Boolean).join(' ') });
    });
    return out.filter(Boolean).map(r => Object.assign({ auto: true }, r));
  }

  // ---------- Sidekicks: a creature that takes levels in a class ----------
  // The rules for it come from a content pack: a class with sidekick: { maxCR: '1/2', speaks: true, text } (or true: any creature).
  // Without such a pack there are no sidekicks, only companions at their stat block.
  // What a sidekick class asks you to choose at this level (Martial Role: Attacker or Defender).
  const sidekickChoices = (cls, L) => ((CLASSES[cls] || {}).sidekick ? F.classFeatures(cls).filter(f => f.choices && (f.level || 1) <= clampL(L)) : []);
  // A companion is a creature at its stat block (a familiar, a steed, a summon): it never takes levels. A sidekick has a class.
  const kindOf = c => (!c.sidekick || c.form ? 'hero' : c.className === 'Companion' ? 'companion' : 'sidekick');
  const sidekickClasses = () => Object.keys(CLASSES).filter(k => CLASSES[k].sidekick);
  const sidekickRule = cls => { const r = (CLASSES[cls] || {}).sidekick; return r && typeof r === 'object' ? r : {}; };
  const sidekickFits = (M, cls) => { const r = sidekickRule(cls); return (r.maxCR === undefined || crNum(M.cr) <= crNum(r.maxCR)) && (!r.speaks || speaks(M)); };
  // The sidekick class's features for the level, as sheet rows; options a feature offers are listed in its text.
  function sidekickClassBits(c) {
    const K = CLASSES[c.className], L = clampL(c.level); if (!K || !K.sidekick) return;
    const ctx = { level: L, pb: Math.ceil(L / 4) + 1, mods: Object.fromEntries(T.ABILS.map(a => [a, T.mod(c.stats[a])])) };
    const old = Object.fromEntries(c.trackers.map(t => [t.name, t]));
    c.trackers = c.trackers.filter(t => t.source !== c.className).concat(F.classFeatures(c.className).filter(f => (f.level || 1) <= L).map(f => {
      const max = f.uses ? F.scale(f.uses, ctx) : 0;
      const pick = f.choices && f.choices.find(o => o.name === (c.choices || {})[f.name]);
      return { id: (old[f.name] || {}).id || uid(), name: f.name, max, used: Math.min((old[f.name] || {}).used || 0, max), recharge: byLevel(f.recharge, L) || null, source: c.className,
        desc: [f.text, pick ? `Chosen: ${pick.name}. ${pick.text || ''}` : f.choices && `Options: ${f.choices.map(o => `${o.name} (${o.text || ''})`).join('; ')}`].filter(Boolean).join(' ') };
    }));
    c.spellSlots = slotsFor(K.caster, L, c); c.spellAbility = K.caster ? K.caster.ability : '';
  }
  // A feature can change Wild Shape (a pack's): wildShape: { crThird: true (CR up to a third of the Druid level), tempHp: 3 (times the
  // Druid level), acBase: 13 (AC acBase + WIS if higher than the Beast's), crDiv: 4 (CR up to a quarter of the level), formFx: [effects you have in a form] }.
  // Several features' rules add up (the higher CR limit wins).
  const wildShapeRule = druid => Object.assign({}, ...F.derive(druid).list.filter(e => e.def && e.def.wildShape).map(e => e.def.wildShape));
  // Wild Shape: the highest CR of beast form at this Druid level.
  const wildShapeCR = (L, ws = {}) => Math.max(L >= 8 ? 1 : L >= 4 ? 0.5 : 0.25, ws.crThird ? Math.max(1, Math.floor(L / 3)) : 0, ws.crDiv ? Math.floor(L / ws.crDiv) : 0);
  // A Wild Shape form on a druid's sheet (2024): the beast's body (STR, DEX, CON, AC, Speed, attacks with the beast's own
  // Proficiency Bonus, senses), your own mind (INT, WIS, CHA, skill and save proficiencies, HP), your class features and feats,
  // and Temporary HP equal to your Druid level (a wildShape rule can raise both, see above).
  // Spells: only those a feature lets you cast in a form (formCast), or all of them with Beast Spells.
  function wildShape(key, druid) {
    const L = clampL(druid.level), M = E.MONSTERS[key] || {}, f = sidekick(key, { any: true, cls: 'Wild Shape', level: 1, name: `${druid.name || 'Druid'} (${M.name || 'form'})` }); if (!f) return null;
    const pd = F.derive(druid), dl = F.classLevelOf(pd, 'Druid') || L, ws = wildShapeRule(druid), shift = T.foePB(M) - pd.pb;
    f.weapons.forEach(w => { w.atkBonus += shift; });   // the sheet's level gives your PB: the beast's attacks keep its own
    const fc = new Set(pd.list.filter(e => e.def && e.def.formCast).flatMap(e => Object.entries(e.def.spells || {}).filter(([l]) => +l <= dl).flatMap(([, xs]) => xs)));
    const spells = (druid.spells || []).filter(x => pd.has('Beast Spells') || fc.has(x.name));
    ['int', 'wis', 'cha'].forEach(a => { f.stats[a] = druid.stats[a]; });
    Object.assign(f, { level: String(L), className: druid.className, subClass: druid.subClass || '', classes: druid.classes, choices: Object.assign({}, druid.choices), feats: druid.feats,
      hp: druid.hp, maxHp: druid.maxHp, tempHp: String(Math.max(+druid.tempHp || 0, (+ws.tempHp || 1) * dl)), ac: String(ws.acBase ? Math.max(+f.ac, +ws.acBase + pd.mods.wis) : f.ac),
      saves: Object.assign({}, f.saves, druid.saves), skills: Object.assign({}, f.skills, druid.skills), expertise: Object.assign({}, druid.expertise), conditions: Object.assign({}, druid.conditions),
      spells, spellAbility: spells.length ? druid.spellAbility || 'wis' : '', spellSlots: JSON.parse(JSON.stringify(druid.spellSlots || f.spellSlots)), concentrating: druid.concentrating, form: { of: druid.name || 'Druid', key } });
    if (ws.formFx) f.spellFx = (f.spellFx || []).concat({ name: 'Wild Shape', mods: { fx: ws.formFx } });   // Superior Shapeshifter: Advantage on CON saves in a form
    f.trackers = f.trackers.concat((druid.trackers || []).filter(t => +t.max > 0));   // your uses stay yours (the same objects: spending one in form spends it)
    return f;
  }
  const crNum = cr => { const m = /^(\d+)\/(\d+)$/.exec(String(cr)); return m ? m[1] / m[2] : +cr; };
  const speaks = M => { const l = String(M.languages || '').trim(); return !!l && !/^(none|—|-)$/i.test(l) && !/can.?t speak|cannot speak/i.test(l); };
  const sidekickCreatures = cls => Object.entries(E.MONSTERS).map(([key, M]) => Object.assign({ key }, M))
    .filter(M => !M.summoned && sidekickFits(M, cls)).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));

  // What a summoned stat block reads from its summoner (engine/content.js summoned): the slot, their spell attack, DC, modifier, PB, level.
  // slot: a number, or a sum for a feature's summons ("LEVEL/2": half that class's level); lvCls: the class whose level LEVEL is (the summons entry's level)
  function summonVars(c, slot, M, lvCls) {
    const p = F.derive(c), MOD = p.mods[c.spellAbility] || 0, cls = lvCls || ((M || {}).summoned || {}).level;
    const v = { SLOT: 0, MOD, PB: p.pb, ATK: p.pb + MOD, DC: 8 + p.pb + MOD, LEVEL: (cls && F.classLevelOf(p, cls)) || clampL(c.level) };
    v.SLOT = typeof slot === 'string' && isNaN(slot) ? Math.min(9, E.content.sumOf(slot, v)) : +slot || 0;
    return v;
  }
  // o: { cls, level, name }. Stat block at level 1; each level after adds the Hit Die's average + CON.
  // o.any: any creature, at its stat block (a familiar, a Primal Companion, a summon, a Wild Shape form): no CR limit, no class.
  function sidekick(key, o) {
    const M0 = E.MONSTERS[key], M = M0 && o.by && E.content ? E.content.summoned(M0, summonVars(o.by, o.slot, M0, o.lvCls)) : M0; if (!M || (!o.any && !sidekickFits(M, o.cls))) return null;   // o.by: the summoner's sheet
    const L = clampL(o.level), ab = Object.assign({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, M.abilities), md = a => T.mod(ab[a]), pb0 = T.foePB(M);
    const hd = /^(\d+)d(\d+)/.exec(String(M.hpDice || '')) || [0, 1, 8];
    const skills = {}, expertise = {};
    Object.entries(M.skills || {}).forEach(([k, v]) => { const s = k === 'sleight of hand' ? 'sleight' : k === 'animal handling' ? 'animal' : k; if (!T.SKILLS[s]) return; skills[s] = true; if (v >= md(T.SKILLS[s]) + 2 * pb0) expertise[s] = true; });
    // which ability an attack uses: its bonus less the creature's Proficiency Bonus
    // a part that only counts sometimes ("plus 1d4 if it had Advantage", "or 1d4 if Bloodied") is a rider, not part of every hit
    const riders = [];
    const weapons = (M.actions || []).filter(a => a.toHit != null && a.damage && a.damage.length).map(a => {
      const want = a.toHit - pb0, order = a.kind === 'ranged' ? ['dex', 'str'] : ['str', 'dex'];
      const ability = order.concat(T.ABILS).find(k => md(k) === want) || order[0];
      a.damage.filter(d => d.if && !d.alt).forEach(d => riders.push({ name: a.name, weapon: a.name, appliesTo: 'all', limit: 'none', ask: `Only if ${d.if}.`, options: [{ label: `+${d.dice} ${d.type}`, dice: d.dice.replace(/\s+/g, ''), type: d.type }] }));
      const base = a.damage.filter(d => !d.if), [d0, ...rest] = base.length ? base : a.damage.slice(0, 1), m = /^([^+-]+)([+-]\d+)?$/.exec(d0.dice.replace(/\s+/g, '')) || [0, d0.dice, 0];
      return { id: uid(), name: a.name, ability, isProf: true, atkBonus: want - md(ability), dmgBonus: (+m[2] || 0) - md(ability),
        dmgDice: [m[1]].concat(rest.map(x => x.dice.replace(/\s+/g, ''))).join('+'), dmgType: d0.type + (rest.length ? ` + ${rest.map(x => x.type).join(', ')}` : ''), range: a.kind === 'ranged' ? 'ranged' : 'melee' };
    });
    const line = (xs, label) => (xs || []).length ? `${label}: ${xs.map(x => `${x.name}. ${x.text || ''}`.trim()).join(' ')}` : '';
    // N/Day and "Recharge after a Short or Long Rest" entries get uses; Recharge 5-6 gets one use you tick back on a d6
    const feature = x => { const l = T.foeLimit ? T.foeLimit(x) : null;
      return { id: uid(), name: x.name, max: l ? l.n : 0, used: 0, recharge: !l ? null : l.per === 'day' ? 'long' : l.per === 'rest' ? 'short' : null, desc: (l && l.per === 'recharge' ? `Recharge ${l.min}–6: roll a d6 at the start of its turn. ` : '') + (x.text || ''), source: M.name }; };
    const caster = !o.any && (CLASSES[o.cls] || {}).caster, ma = (M.actions || []).find(a => a.name === 'Multiattack');
    const hp = M.hp + (L - 1) * Math.max(1, hd[2] / 2 + 1 + md('con'));
    const sheet = {
      version: 3, sidekick: { key, creature: M.name, riders, multi: M.multi || (ma ? (T.multiattack ? T.multiattack(M).length : 0) || ma.count || 0 : 0) }, name: o.name || M.name, className: o.cls, subClass: '', race: M.name, bg: '', level: String(o.any ? Math.max(L, 4 * pb0 - 7) : L),   // a creature at its stat block: the level that gives its own PB
      stats: ab, saves: Object.fromEntries(Object.keys(M.saves || {}).map(a => [a, true])), skills, expertise,
      ac: String(M.ac), speed: Object.entries(M.speed || {}).map(([k, v]) => k === 'walk' ? `${v}ft` : `${k} ${v}ft`).join(', '), senses: M.senses || '', hitDice: `d${hd[2]}`,
      hp: String(hp), maxHp: String(hp), tempHp: '0', weapons, spells: [], inventory: [], currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
      trackers: [].concat(M.traits || [], (M.actions || []).filter(a => a.toHit == null), M.bonusActions || [], M.reactions || []).filter(x => !(caster && /^Spellcasting/.test(x.name))).map(feature),
      resist: (M.resist || []).slice(), immune: (M.immune || []).slice(), vuln: (M.vuln || []).slice(), condImmune: (M.conditionImmune || []).map(x => String(x).toLowerCase()),
      spellSlots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { max: 0, used: 0 }])), spellAbility: '',
      notes: [o.any ? `${o.cls}: the ${M.name} stat block (${M.size} ${M.type}, CR ${M.cr}).` : `Sidekick: ${o.cls}, built on the ${M.name} stat block (${M.size} ${M.type}, CR ${M.cr}).`, M.languages && `Languages: ${M.languages}.`, M.gear && `Gear: ${M.gear}.`,
].filter(Boolean).join('\n'),
      deathSaves: { successes: 0, failures: 0 }, conditions: {}, choices: Object.assign({}, o.picks),
    };
    sidekickClassBits(sheet); sidekickApply(sheet, o); return sheet;
  }
  // What a sidekick asks between two levels (from 0: at creation): new choices, Ability Score Improvements, skills, Expertise.
  function sidekickAsks(cls, from, to) {
    const K = CLASSES[cls] || {}, fs = K.sidekick ? F.classFeatures(cls) : [], inR = l => l > from && l <= to, ex = fs.find(f => f.expertise);
    return { choices: fs.filter(f => f.choices && inR(f.level || 1)), asi: (K.asi || []).filter(inR).length, skills: from ? 0 : ((K.skillChoices || {}).count || 0),
      skillOptions: (K.skillChoices || {}).options || [], expertise: ex ? Math.max(0, (byLevel(ex.expertise, to) || 0) - (from ? byLevel(ex.expertise, from) || 0 : 0)) : 0 };
  }
  // The answers: o.picks (feature -> option), o.asi (ability -> +n, max 20), o.skills and o.expertise (skill keys).
  function sidekickApply(c, o = {}) {
    c.choices = Object.assign(c.choices || {}, o.picks);
    Object.entries(o.asi || {}).forEach(([a, n]) => { c.stats[a] = Math.min(20, (+c.stats[a] || 10) + (+n || 0)); });
    (o.skills || []).forEach(k => { c.skills[k] = true; }); (o.expertise || []).forEach(k => { c.expertise[k] = true; });
    sidekickClassBits(c);
    // its class features' riders (Coordinated Strike), as a hero's; the stat block's own stay
    if ((CLASSES[c.className] || {}).sidekick) c.sidekick.riders = c.sidekick.riders.filter(r => !r.cls).concat(ridersFor({ cls: c.className, level: c.level }, c).map(r => Object.assign(r, { cls: true })));
  }
  // A sidekick's level-up: Hit Points and its class features (o: the answers to sidekickAsks).
  function sidekickLevel(c, L, o) {
    const d = clampL(L) - clampL(c.level), per = Math.max(1, (parseInt(String(c.hitDice).slice(1), 10) || 8) / 2 + 1 + T.mod(c.stats.con));
    c.maxHp = String(Math.max(1, +c.maxHp + d * per)); c.hp = String(Math.max(0, Math.min(+c.maxHp, +c.hp + d * per))); c.level = String(clampL(L)); sidekickApply(c, o);
  }

  // The species picker's card (tracker/creator.js): the facts as short labels, then the traits one by one.
  function speciesInfo(n) {
    const sp = SPECIES[n] || {}, known = (F.SPECIES[n] || []).concat(sp.trackers || []).map(t => t.name), seen = new Set();
    const clean = s => String(s || '').replace(/\s*\(pp?\. [^)]*\)/g, '').trim();   // page numbers stay on the sheet
    const traits = sp.pack ? (F.SPECIES[n] || []).map(t => ({ name: t.name, text: clean(t.text), level: t.level, options: (t.choices || []).map(c => c.name) }))
      // an SRD species is one line of text: a sentence per trait, named by the trait it starts with or by its "Name:"
      : String(sp.traits || '').split(/(?<=\.)\s+(?=[A-Z])/).filter(Boolean).map(s => {
        const i = s.indexOf(':'), name = known.find(k => s.startsWith(k)) || (i > 0 && i < 30 && !s.slice(0, i).includes('(') ? s.slice(0, i) : '');
        return { name, text: s.slice(name.length).replace(/^:?\s*/, ''), options: [] }; });
    // the same list of options (Variable Trait 1st, 2nd, 3rd) is shown once
    traits.forEach(t => { const k = t.options.join('|'); if (seen.has(k)) t.options = []; seen.add(k); });
    const intro = traits[0] && traits[0].name === n ? traits.shift().text : '';
    return { facts: [sp.size, sp.speed && `Speed ${sp.speed}`, sp.senses].filter(Boolean), intro, traits };
  }

  root.Build = { speciesInfo, wildShape, wildShapeCR, wildShapeRule, crNum, SCHOOLS, schoolList, ARRAY, PB_COST, PB_BUDGET, PRIORITY, kitsOf, STAPLES, sidekickClasses, spellRows, asiCount, asiTotal, partsOf, multiclassProblem, casterOf, maxSpellLevel, cantripCount, preparedCount, spellList, schoolCaps, multiOf,
    alwaysPrepared, grantedSpells, featuresOf, choicesOf, featAllowed, ordinal, priorityOf, pointBuyCost, suggestScores, finalScores, derive, ridersFor, kindOf, summonVars, sidekickCreatures, sidekickRule, sidekickChoices, sidekick, sidekickLevel, sidekickAsks, sidekickApply };
})(typeof window !== 'undefined' ? window : globalThis);
