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
  const ARMOR = {
    'Padded Armor': { base: 11, dex: 99 }, 'Leather Armor': { base: 11, dex: 99 }, 'Studded Leather Armor': { base: 12, dex: 99 },
    'Hide Armor': { base: 12, dex: 2 }, 'Chain Shirt': { base: 13, dex: 2 }, 'Scale Mail': { base: 14, dex: 2 }, 'Breastplate': { base: 14, dex: 2 }, 'Half Plate Armor': { base: 15, dex: 2 },
    'Ring Mail': { base: 14, dex: 0 }, 'Chain Mail': { base: 16, dex: 0 }, 'Splint Armor': { base: 17, dex: 0 }, 'Plate Armor': { base: 18, dex: 0 }
  };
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
  // Ability Score Improvement levels; 19 is the Epic Boon (an epic feat, or an improvement).
  const ASI_LEVELS = { Fighter: [4, 6, 8, 12, 14, 16, 19], Rogue: [4, 8, 10, 12, 16, 19] };
  const asiCount = (cls, L) => ((CLASSES[cls] || {}).asi || ASI_LEVELS[cls] || [4, 8, 12, 16, 19]).filter(n => n <= L).length;
  const RIDERS = { Rogue: 'Sneak Attack', Paladin: 'Divine Smite', Ranger: "Hunter's Mark" };

  const clampL = L => Math.max(1, Math.min(20, parseInt(L, 10) || 1));
  // One-third casters (Eldritch Knight, Arcane Trickster, a pack subclass with caster: { type: 'third' }): spells from level 3.
  // shortcut: every one-third caster gets the Eldritch Knight's cantrip and prepared numbers, upgrade if a pack's differ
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
  const cantripCount = (cls, L, sub) => { const t = third(cls, sub) ? (L >= 3 ? [2, 10, 99] : null) : CANTRIPS[cls] || (CLASSES[cls] || {}).cantrips; return t ? t[0] + (L >= t[1] ? 1 : 0) + (L >= t[2] ? 1 : 0) : 0; };
  const preparedCount = (cls, L, sub) => (third(cls, sub) ? THIRD_PREPARED : PREPARED[cls] || (CLASSES[cls] || {}).known || [])[clampL(L) - 1] || 0;
  // The spells a build picks from. A one-third caster's Spellcasting feature names the class whose list it uses
  // ("Wizard spells with INT"); when it names none (a list made of schools), every spell is offered and the school filter narrows it.
  // Classes whose list is "every spell of your chosen schools": how many schools by level, and cantrips any of them may take.
  const SCHOOL_LISTS = { Thaumaturge: { count: { 1: 2, 3: 3, 5: 4, 9: 5 }, also: ['Elementalism', 'Prestidigitation', 'Thaumaturgy'] }, 'Weave Dancer': { count: { 3: 1, 7: 2, 13: 3 }, also: [] } };
  const SCHOOLS = ['Abjuration', 'Conjuration', 'Divination', 'Enchantment', 'Evocation', 'Illusion', 'Necromancy', 'Transmutation'];
  const schoolList = (cls, sub) => SCHOOL_LISTS[sub] || SCHOOL_LISTS[cls] || null;
  // schools: the build's picks['Spell schools'], for a class above (others ignore it)
  function spellList(cls, sub, maxL, schools) {
    const sl = schoolList(cls, sub), all = spellListAll(cls, sub, maxL);
    return sl && (schools || []).length ? all.filter(x => schools.includes(x.school) || sl.also.includes(x.name)) : all;
  }
  function spellListAll(cls, sub, maxL) {
    if (!third(cls, sub)) return E.spellsFor(cls, maxL);
    const m = /^(\w+) spells/.exec((F.subclassFeatures(sub).find(f => f.name === 'Spellcasting') || {}).text || ''), from = m && CLASSES[m[1]] ? m[1] : /Eldritch Knight|Arcane Trickster/.test(sub) ? 'Wizard' : '';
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
  // Spells a species trait, its option or a feat gives (cast once per Long Rest without a slot): name -> the feat tracker that counts the cast, or ''.
  function grantedSpells(b) {
    const L = clampL(b.level), at = o => Object.entries(o || {}).filter(([lv]) => +lv <= L).flatMap(([, s]) => s), out = {}, picks = b.picks || {};
    F.speciesTraits(b.species).forEach(f => { const pick = (f.choices || []).find(o => o.name === picks[f.name]);
      at(f.spells).concat(pick ? at(pick.spells).concat(at(SPECIES_SPELLS[pick.name])) : []).forEach(n => { out[n] = ''; }); });
    featFeatures(b).forEach(f => { const res = f.uses ? `Feat: ${featsFull(b).find(x => baseFeat(x) === f.name.replace(/ #\d+$/, '')) || f.name}` : '';
      at(f.spells).concat(Object.keys(picks).filter(k => k.startsWith(f.name + ': spells')).flatMap(k => [].concat(picks[k]))).forEach(n => { if (f.spellsFree !== false) out[n] = res; }); });
    return out;
  }
  const alwaysPrepared = b => { const L = clampL(b.level), at = o => Object.entries(o || {}).filter(([lv]) => +lv <= L).flatMap(([, s]) => s);
    const picked = Object.keys(b.picks || {}).filter(k => /: spells( \d+)?$/.test(k)).flatMap(k => [].concat(b.picks[k]));
    return [...new Set(at(L >= 3 && SUBCLASS_SPELLS[b.sub]).concat(b.cls ? featuresOf(b).flatMap(f => at(f.spells)) : [], featsOfBuild(b).flatMap(n => at((F.FEATS[n] || {}).spells)), picked, Object.keys(grantedSpells(b))))].filter(n => E.findSpell(n)); };
  const byLevel = (spec, L) => { if (spec === null || typeof spec !== 'object') return spec; let v; Object.keys(spec).map(Number).sort((a, b) => a - b).forEach(k => { if (L >= k) v = spec[k]; }); return v; };

  // Every feature the build has at its level, each with the option picked for it (b.picks[feature name]).
  function featuresOf(b) {
    const L = clampL(b.level);
    const traits = F.speciesTraits(b.species);
    // js/data.js lists a few species features with uses that engine/features.js leaves out (Stonecunning, Heroic Inspiration)
    const more = ((SPECIES[b.species] || {}).trackers || []).filter(t => !traits.some(f => f.name === t.name)).map(t => Object.assign({ source: b.species }, t));
    return [].concat(traits, more, F.classFeatures(b.cls), b.sub && L >= 3 ? F.subclassFeatures(b.sub) : []).filter(f => (f.level || 1) <= L);
  }
  // The choices the creator must ask: features with options, and Fighting Style.
  function choicesOf(b) {
    const styles = Object.keys(F.FEATS).filter(k => F.FEATS[k].cat === 'fightingStyle').map(k => ({ name: k, text: F.FEATS[k].text }));
    const all = featuresOf(b).concat(featFeatures(b)), picks = b.picks || {};
    // distinct: features sharing the key (three Variable Traits, Tapestry's Threads) can't take the same option twice
    const taken = f => all.filter(g => g !== f && f.distinct && g.distinct === f.distinct).map(g => picks[g.name]).filter(Boolean);
    return all.filter(f => f.choices || f.style).map(f => ({ name: f.name, source: f.source, options: f.choices ? f.choices.filter(o => !taken(f).includes(o.name)) : styles }));
  }
  // The features that make you pick several things: maneuvers and the like (pick), extra skills, Expertise, Metamagic,
  // Eldritch Invocations, Weapon Mastery. Picks are lists in b.picks[key]; the engine reads the same keys from sheet.choices.
  // Spells a spellPick spec offers: { count, level, lists, schools, names, ritual } (Fey-Touched, Mystic Insights, Spell Surge, Pact of the Tome).
  const spellsFor = spec => Object.values(E.SPELLS).filter(x => (spec.level == null || x.level === spec.level) && (!spec.lists || spec.lists.some(l => (x.classes || []).includes(l)))
    && (!spec.schools || spec.schools.includes(x.school)) && (!spec.names || spec.names.includes(x.name)) && (!spec.ritual || x.ritual)).map(x => ({ name: x.name, label: `${x.name}${x.level ? '' : ' (cantrip)'}` })).sort((x, y) => x.name.localeCompare(y.name));
  // Pact of the Tome's Book of Shadows: three cantrips and two level 1 rituals from any class
  const TOME = [{ count: 3, level: 0, label: 'Book of Shadows cantrips' }, { count: 2, level: 1, ritual: true, label: 'Book of Shadows rituals' }];
  // The feats the build has: the background's (or its swap), Human Versatile, those taken at improvements, and Lessons of the First Ones.
  const baseFeat = n => String(n).replace(/\s*\(.*\)$/, '');
  const featsFull = b => [b.bgFeat || (BACKGROUNDS[b.bg] || {}).feat, b.originFeat].concat(b.feats || [], [].concat((b.picks || {})['Lessons of the First Ones'] || [])).filter(Boolean);
  const featsOfBuild = b => featsFull(b).map(baseFeat);
  // A feat as a feature, so its choices, skill picks and spell picks are asked like a class feature's:
  // Magic Initiate (its list from the name, "Magic Initiate (Wizard)", or asked), Skilled (three skills), Elemental Adept (a type).
  function featFeatures(b) {
    const seen = {};
    return featsFull(b).map(full => {
      const name = baseFeat(full), d = F.FEATS[name]; if (!d) return null;
      const k = seen[name] = (seen[name] || 0) + 1, key = k > 1 ? `${name} #${k}` : name;   // a repeatable feat taken twice asks twice
      const f = Object.assign({ name: key, source: 'Feat', level: 1 }, d);
      if (d.choose && d.choose.list) { const list = (/\((\w+)\)/.exec(full) || [])[1] || ((b.picks || {})[key]);
        if (!/\(/.test(full)) f.choices = d.choose.list.map(l => ({ name: l, text: `Spells from the ${l} list.` }));
        f.spellPick = list ? [{ count: 2, level: 0, lists: [list] }, { count: 1, level: 1, lists: [list] }] : []; }
      if (d.choose && d.choose.skills) f.skillChoice = { count: d.choose.skills, options: 'all' };
      return f;
    }).filter(Boolean);
  }
  function multiOf(b) {
    const L = clampL(b.level), n = v => byLevel(v, L) || 0, picks = b.picks || {};
    const named = o => Object.entries(o).map(([name, v]) => ({ name, text: v.text || v }));
    const skill = ks => ks.map(k => ({ name: k, label: T.SKILL_NAMES[k] }));
    const base = [].concat((BACKGROUNDS[b.bg] || {}).skills || [], b.skillsClass || [], b.skillsSpecies || []);
    const got = (end, not) => Object.keys(picks).filter(k => k.endsWith(end) && k !== not).flatMap(k => picks[k]);
    return featuresOf(b).concat(featFeatures(b)).flatMap(f => {
      const out = [], add = (key, count, options) => { if (count > 0 && options.length) out.push({ name: f.name, source: f.source, key, count: Math.min(count, options.length), options }); };
      if (f.pick) add(f.pick.key, n(f.pick.count), (f.options || []).filter(o => (o.level || o.min || 1) <= L));
      if (f.name === 'Spellcasting' && schoolList(b.cls, f.sub ? b.sub : '')) add('Spell schools', n(schoolList(b.cls, f.sub ? b.sub : '').count), SCHOOLS.map(x => ({ name: x, label: x })));
      if (f.skillChoice) add(f.name + ': skills', n(f.skillChoice.count), skill(f.skillChoice.options === 'all' ? Object.keys(T.SKILLS) : f.skillChoice.options).filter(o => !base.includes(o.name) && !got(': skills', f.name + ': skills').includes(o.name)));
      if (f.expertise) add(f.name + ': expertise', n(f.expertise), skill([...new Set(base.concat(got(': skills')))].filter(k => (!f.expertiseFrom || f.expertiseFrom.includes(k)) && !got(': expertise', f.name + ': expertise').includes(k))));
      if (f.metamagic) add('Metamagic', n(f.metamagic), named(F.METAMAGIC));
      if (f.invocations) { const inv = [].concat(picks['Eldritch Invocations'] || []);   // a prerequisite (Pact of the Blade, Thirsting Blade) must be picked too
        add('Eldritch Invocations', n(f.invocations), named(F.INVOCATIONS).filter(o => (F.INVOCATIONS[o.name].min || 1) <= L && (!F.INVOCATIONS[o.name].needs || inv.includes(F.INVOCATIONS[o.name].needs) || inv.includes(o.name)))
          .map(o => Object.assign(o, F.INVOCATIONS[o.name].needs ? { text: `Needs ${F.INVOCATIONS[o.name].needs}. ${o.text}` } : {})));
        if (inv.includes('Pact of the Tome')) TOME.forEach((x, i) => add(`Pact of the Tome: spells ${i + 1}`, x.count, spellsFor(x)));
        const lessons = inv.filter(x => x === 'Lessons of the First Ones').length;
        if (lessons) add('Lessons of the First Ones', lessons, Object.keys(F.FEATS).filter(k => F.FEATS[k].cat === 'origin').map(k => ({ name: k, text: F.FEATS[k].text }))); }
      // a feature (or the option picked for it) that asks which spell(s): Mystic Insights, Spell Surge
      const opt = (f.choices || []).find(o => o.name === picks[f.name]);
      [].concat(f.spellPick || [], (opt && opt.spellPick) || []).filter(x => (x.from || 1) <= L).forEach((x, i) => add(`${f.name}: spells${i ? ' ' + (i + 1) : ''}`, x.count, spellsFor(x)));
      const m = (f.fx || []).find(x => x.type === 'mastery');
      if (m) add('Weapon Mastery', n(m.value), Object.keys(F.WEAPONS).filter(k => F.WEAPONS[k].mastery && (!/melee/.test(f.text) || F.WEAPONS[k].range === 'melee')).map(k => ({ name: k, label: `${k} (${F.WEAPONS[k].mastery})` })));
      return out;
    });
  }
  const pointBuyCost = base => T.ABILS.reduce((n, a) => n + (PB_COST[base[a]] === undefined ? 99 : PB_COST[base[a]]), 0);
  const suggestScores = cls => Object.fromEntries((PRIORITY[cls] || T.ABILS).map((a, i) => [a, ARRAY[i]]));
  function finalScores(b) {
    // a feat taken at a level-up can raise one ability (b.featAsi: feat -> ability)
    const epic = a => (b.feats || []).reduce((n, f) => n + ((b.featAsi || {})[f] === a && (((F.FEATS[f] || {}).asi || {}).max || 20) > 20 ? ((F.FEATS[f] || {}).asi || {}).amount || 1 : 0), 0);
    const fromFeats = a => (b.feats || []).reduce((n, f) => n + ((b.featAsi || {})[f] === a ? ((F.FEATS[f] || {}).asi || {}).amount || 1 : 0), 0);
    // an Epic Boon raises a score up to 30 (its asi.max); everything else stops at 20
    const cap = a => Math.max(20, ...(b.feats || []).filter(f => (b.featAsi || {})[f] === a).map(f => ((F.FEATS[f] || {}).asi || {}).max || 20));
    return Object.fromEntries(T.ABILS.map(a => { const plain = Math.min(20, (+b.base[a] || 10) + ((b.bgBonus || {})[a] || 0) + ((b.asi || {})[a] || 0) + fromFeats(a) - epic(a)); return [a, Math.min(cap(a), plain + epic(a))]; }));
  }

  // The sheet for a build. prev (the sheet being levelled up) keeps its used counts, HP lost, notes and gear.
  function derive(b, prev) {
    const L = clampL(b.level), cls = CLASSES[b.cls] || {}, sp = SPECIES[b.species] || {}, bg = BACKGROUNDS[b.bg] || {};
    const stats = finalScores(b), mods = Object.fromEntries(T.ABILS.map(a => [a, T.mod(stats[a])])), pb = Math.ceil(L / 4) + 1;
    const ctx = { level: L, pb, mods }, picks = b.picks || {};
    let speed = parseInt(sp.speed, 10) || 30, senses = sp.senses || '', hpBonus = 0;
    const fxHp = fx => (fx || []).forEach(x => { if (x.type === 'hp') hpBonus += F.scale(x.value, ctx) || 0; });   // Tough and the like
    const old = Object.fromEntries(((prev && prev.trackers) || []).map(t => [t.name, t]));
    const tracker = (name, o) => Object.assign({ id: (old[name] || {}).id || uid(), name, max: 0, used: Math.min((old[name] || {}).used || 0, o.max || 0), recharge: null, desc: '' }, o);
    const multi = multiOf(b), mine = m => [].concat(picks[m.key] || []).filter(x => m.options.some(o => o.name === x));
    const trackers = featuresOf(b).map(f => {
      const opts = f.choices || (f.style ? choicesOf(b).find(c => c.name === f.name).options : null);
      const pick = opts && opts.find(o => o.name === picks[f.name]);
      ((pick && pick.fx) || []).forEach(x => { if (x.type === 'sense') senses = x.value; });   // a speed effect is the engine's to add (F.derive), not the sheet's
      fxHp(f.fx); fxHp(pick && pick.fx);
      const roll = byLevel((pick && pick.roll) || f.roll, L), uses = (pick && pick.uses) || f.uses;   // an option with its own uses (Variable Traits)
      return tracker(pick ? `${f.name}: ${pick.name}` : f.name, { max: uses ? F.scale(uses, ctx) : 0, recharge: byLevel((pick && pick.uses && pick.recharge) || f.recharge, L) || null,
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

    const skills = {}, expertise = Object.assign({}, prev && prev.expertise), ends = e => multi.filter(m => m.key.endsWith(e)).flatMap(mine);
    [].concat(bg.skills || [], b.skillsClass || [], b.skillsSpecies || [], ends(': skills')).forEach(s => { skills[s] = true; });
    ends(': expertise').forEach(s => { expertise[s] = true; });
    const kit = kitsOf(b.cls)[b.kit || 0] || { items: [], gp: 0 };
    const bgKit = b.bgKit === 'gp' || !bg.kit ? { items: [], gp: 50 } : bg.kit;
    const items = prev ? null : kit.items.concat(bgKit.items);
    const inventory = prev ? prev.inventory : items.map(([qty, name]) => ({ id: uid(), name, qty }));
    const has = n => inventory.some(i => i.name === n);
    const weapons = prev ? prev.weapons : [...new Set(items.map(i => i[1]))].filter(n => F.WEAPONS[n]).map(n => weapon(n, mods, b.cls));
    if (!prev && !weapons.length && cls.startWeapon) weapons.push(Object.assign({ id: uid(), isProf: true }, cls.startWeapon));
    // an Unarmed Strike row when it is worth a button: Monk (Martial Arts die), Tavern Brawler (1d4), Unarmed Fighting (1d6)
    const fl = featsOfBuild(b), uf = picks['Fighting Style'] === 'Unarmed Fighting' || fl.includes('Unarmed Fighting'), tb = fl.includes('Tavern Brawler');
    if ((b.cls === 'Monk' || uf || tb) && !weapons.some(w => /^Unarmed Strike/.test(w.name))) weapons.push({ id: uid(), name: 'Unarmed Strike', ability: b.cls === 'Monk' && mods.dex > mods.str ? 'dex' : 'str', dmgDice: uf ? '1d6' : tb ? '1d4' : '1', dmgType: 'Bludgeoning', isProf: true, range: 'melee' });

    const armor = Object.keys(ARMOR).filter(has).map(n => ARMOR[n]).sort((x, y) => y.base - x.base)[0];
    let ac = armor ? armor.base + Math.min(mods.dex, armor.dex) : 10 + mods.dex + (b.cls === 'Barbarian' ? mods.con : b.cls === 'Monk' ? mods.wis : b.sub === 'Draconic Sorcery' && L >= 3 ? mods.cha : 0);
    if (has('Shield') && b.cls !== 'Monk') ac += 2;

    const hd = cls.hitDie || 8;
    const maxHp = Math.max(L, hd + mods.con + (L - 1) * (hd / 2 + 1 + mods.con) + (sp.hpPerLevel || 0) * L + hpBonus);
    const c = casterOf(b.cls, L >= 3 && b.sub), spellSlots = slotsFor(c, L, prev);
    const spells = spellRows([].concat(b.cantrips || [], b.spells || [], alwaysPrepared(b))).concat(((prev && prev.spells) || []).filter(s => s.custom));   // spells you added yourself stay
    const free = grantedSpells(b), was = Object.fromEntries(((prev && prev.spells) || []).map(x => [x.name, x.free]));
    spells.forEach(x => { if (x.name in free && +x.level > 0) x.free = { res: free[x.name] || undefined, used: Math.min(1, ((was[x.name] || {}).used) || 0) }; });   // once per Long Rest without a slot

    const lost = prev ? Math.max(0, (+prev.maxHp || 0) - (+prev.hp || 0)) : 0;
    return Object.assign({}, prev || {}, {
      version: 3, name: b.name || (prev && prev.name) || '', className: b.cls, subClass: L >= 3 ? b.sub || '' : '', race: b.species, level: String(L),
      bg: b.bgFeat && b.bgFeat !== bg.feat ? `${b.bg} (${b.bgFeat})` : b.bg,   // a swapped feat: the engine must not add the background's usual one
      stats, saves: Object.fromEntries((cls.saves || []).map(a => [a, true])), skills, expertise,
      ac: String(ac), speed: `${speed}ft`, senses, hitDice: `d${hd}`, maxHp: String(maxHp), hp: String(Math.max(0, maxHp - lost)), tempHp: prev ? prev.tempHp : '0',
      trackers, weapons, inventory, spells, spellSlots, choices: picks,
      feats: featsOfBuild(b).filter(n => F.FEATS[n]).map(n => ({ name: n, choice: (b.featAsi || {})[n] || picks[n] || undefined })),
      armor: armor ? (armor.dex === 99 ? 'light' : armor.dex ? 'medium' : 'heavy') : 'none', shield: has('Shield') && b.cls !== 'Monk',   // the engine (F.derive) adds Defense, items and toggles on top
      spellAbility: c ? c.ability : '', pactMagic: !!(c && c.type === 'pact'),
      currency: prev ? prev.currency : { cp: 0, sp: 0, ep: 0, gp: kit.gp + bgKit.gp, pp: 0 },
      notes: prev ? prev.notes : [bg.tool && `Tool: ${(b.origin || {}).tool || bg.tool}.`, sp.size && `Size: ${(b.origin || {}).size || sp.size}.`, (b.origin || {}).languages && `Languages: ${b.origin.languages}.`].filter(Boolean).join(' '),
      deathSaves: (prev && prev.deathSaves) || { successes: 0, failures: 0 }, conditions: (prev && prev.conditions) || {}, build: JSON.parse(JSON.stringify(b)),
    });
  }
  function slotsFor(c, L, prev) {
    const slots = Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { max: 0, used: 0 }]));
    if (c && Array.isArray(c.slots)) (c.slots[L - 1] || []).forEach((n, i) => { slots[i + 1].max = n; });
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
    [RIDERS[b.cls]].concat(featsOfBuild(b).includes('Charger') ? ['Charger'] : []).filter(Boolean).filter(n => n !== 'Divine Smite' || L >= 2).forEach(n => out.push(T.RIDER_PRESETS.find(x => x.name === n)));
    Object.keys(T.HOOK_RIDERS).filter(h => p.hooks[h]).forEach(h => { const r = T.HOOK_RIDERS[h]; const e = p.hooks[h], dice = o => String(F.dice(o.dice, e.ctx || p.ctx));
      out.push(Object.assign({ limit: 'turn', appliesTo: 'any' }, r, { name: e.choice ? e.choice.name : e.name, ask: String((e.choice || e.def).text || '').replace(/ ?(Applied|Used) automatically[^.]*\./, ''),
        options: r.options.map(o => Object.assign({}, o, o.dice ? { label: `${o.label} +${dice(o)}`.trim(), dice: dice(o) } : {})) })); });
    // Cunning Strike: trade Sneak Attack dice for an effect (two at Rogue 11), DC 8 + DEX + PB
    if (p.hooks.cunningStrike) { const dc = 8 + p.pb + p.mods.dex, rl = p.classLevel ? p.classLevel('Rogue') : L;
      out.push({ name: 'Cunning Strike', appliesTo: 'any', limit: 'none', multi: rl >= 11 ? 2 : 1, ask: `With Sneak Attack only: each effect costs Sneak Attack dice. Save DC ${dc}.${rl >= 11 ? ' Up to two effects.' : ''}`,
        options: F.cunningOptions(p).map(o => ({ label: `${o.name} (-${o.cost}d6)`, sneakCost: o.cost, note: `${o.text} DC ${dc}.` })) }); }
    p.riders.forEach(({ e, r, name, option }) => {
      const ctx = e.ctx || p.ctx, dice = r.dice ? String(F.dice(r.dice, ctx)) : '', type = r.type && r.type !== 'weapon' ? ' ' + r.type : '';
      const dc = r.save && 8 + p.pb + (r.save.dc === 'spell' ? p.mods[(casterOf(b.cls, b.sub) || {}).ability] || 0 : Math.max(...String(r.save.dc).split('|').map(a => p.mods[a] || 0)));
      const note = [r.save && `${r.save.abil.toUpperCase()} save DC ${dc}${r.cond ? `, or ${r.cond.join(', ')}` : ''}.`, !r.save && r.cond && `Target: ${r.cond.join(', ')}.`, r.push && `Push ${r.push} ft.`, r.log, (r.effect && r.effect.mods && r.effect.mods.note), !dice && (option || e.def).text].filter(Boolean).join(' ');
      const opt = Object.assign({ label: (option ? name : '') + (dice ? `${option ? ' ' : ''}+${dice}${type}` : option ? '' : 'Use it') }, dice ? { dice } : {}, note ? { note } : {});
      const group = option ? e.name : name, had = out.find(x => x.name === group);
      if (had) return had.options.push(opt);
      out.push({ name: group, auto: true, appliesTo: r.ranged ? 'ranged' : r.melee || r.unarmed ? 'melee' : 'any', limit: r.once === 'turn' && !option ? 'turn' : 'none', options: [opt],
        cost: r.cost || undefined, whenOn: r.whenOn || undefined,
        ask: [r.unarmed && 'Unarmed Strike only.', r.whenOn && `Only while ${r.whenOn} is on.`, r.cost && `Costs ${r.cost.n} ${r.cost.res}.`, !option && e.def.text].filter(Boolean).join(' ') });
    });
    return out.filter(Boolean).map(r => Object.assign({ auto: true }, r));
  }

  // ---------- Sidekicks: a creature of CR 1/2 or lower that takes levels ----------
  // With a content pack that brings sidekick classes loaded, those (and their features) are used; otherwise plain labels.
  // What a sidekick class asks you to choose at this level (Martial Role: Attacker or Defender).
  const sidekickChoices = (cls, L) => ((CLASSES[cls] || {}).sidekick ? F.classFeatures(cls).filter(f => f.choices && (f.level || 1) <= clampL(L)) : []);
  const sidekickClasses = () => { const xs = Object.keys(CLASSES).filter(k => CLASSES[k].sidekick); return xs.length ? xs : ['Warrior Sidekick', 'Expert Sidekick', 'Spellcaster Sidekick']; };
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
  // Wild Shape: the highest CR of beast form at this Druid level (Circle of the Moon: a third of the level, at least 1).
  const wildShapeCR = (L, moon) => moon ? Math.max(1, Math.floor(L / 3)) : L >= 8 ? 1 : L >= 4 ? 0.5 : 0.25;
  // A Wild Shape form on a druid's sheet (2024): the beast's body (STR, DEX, CON, AC, Speed, attacks with the beast's own
  // Proficiency Bonus, senses), your own mind (INT, WIS, CHA, skill and save proficiencies, HP), your class features and feats,
  // and Temporary HP equal to your Druid level. Circle Forms: 3 x Druid level Temporary HP and AC 13 + WIS if higher.
  // Spells: only those a feature lets you cast in a form (formCast), or all of them with Beast Spells.
  function wildShape(key, druid) {
    const L = clampL(druid.level), M = E.MONSTERS[key] || {}, f = sidekick(key, { any: true, cls: 'Wild Shape', level: 1, name: `${druid.name || 'Druid'} (${M.name || 'form'})` }); if (!f) return null;
    const pd = F.derive(druid), dl = F.classLevelOf(pd, 'Druid') || L, moon = pd.has('Circle Forms'), shift = T.foePB(M) - pd.pb;
    f.weapons.forEach(w => { w.atkBonus += shift; });   // the sheet's level gives your PB: the beast's attacks keep its own
    const fc = new Set(pd.list.filter(e => e.def && e.def.formCast).flatMap(e => Object.entries(e.def.spells || {}).filter(([l]) => +l <= dl).flatMap(([, xs]) => xs)));
    const spells = (druid.spells || []).filter(x => pd.has('Beast Spells') || fc.has(x.name));
    ['int', 'wis', 'cha'].forEach(a => { f.stats[a] = druid.stats[a]; });
    Object.assign(f, { level: String(L), className: druid.className, subClass: druid.subClass || '', classes: druid.classes, choices: Object.assign({}, druid.choices), feats: druid.feats,
      hp: druid.hp, maxHp: druid.maxHp, tempHp: String(Math.max(+druid.tempHp || 0, moon ? 3 * dl : dl)), ac: String(moon ? Math.max(+f.ac, 13 + pd.mods.wis) : f.ac),
      saves: Object.assign({}, f.saves, druid.saves), skills: Object.assign({}, f.skills, druid.skills), expertise: Object.assign({}, druid.expertise), conditions: Object.assign({}, druid.conditions),
      spells, spellAbility: spells.length ? druid.spellAbility || 'wis' : '', spellSlots: JSON.parse(JSON.stringify(druid.spellSlots || f.spellSlots)), concentrating: druid.concentrating, form: { of: druid.name || 'Druid', key } });
    f.trackers = f.trackers.concat((druid.trackers || []).filter(t => +t.max > 0));   // your uses stay yours (the same objects: spending one in form spends it)
    return f;
  }
  const crNum = cr => { const m = /^(\d+)\/(\d+)$/.exec(String(cr)); return m ? m[1] / m[2] : +cr; };
  const speaks = M => { const l = String(M.languages || '').trim(); return !!l && !/^(none|—|-)$/i.test(l) && !/can.?t speak|cannot speak/i.test(l); };
  const sidekickCreatures = cls => Object.entries(E.MONSTERS).map(([key, M]) => Object.assign({ key }, M))
    .filter(M => crNum(M.cr) <= 0.5 && (/Warrior/.test(cls) || speaks(M))).sort((a, b) => crNum(b.cr) - crNum(a.cr) || a.name.localeCompare(b.name));

  // o: { cls, level, name }. Stat block at level 1; each level after adds the Hit Die's average + CON.
  // o.any: any creature, at its stat block (a familiar, a Primal Companion, a summon, a Wild Shape form): no CR limit, no class.
  function sidekick(key, o) {
    const M = E.MONSTERS[key]; if (!M || (!o.any && crNum(M.cr) > 0.5)) return null;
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
      version: 3, sidekick: { key, creature: M.name, riders, multi: ma ? (T.multiattack ? T.multiattack(M).length : 0) || ma.count || 0 : 0 }, name: o.name || M.name, className: o.cls, subClass: '', race: M.name, bg: '', level: String(o.any ? Math.max(L, 4 * pb0 - 7) : L),   // a creature at its stat block: the level that gives its own PB
      stats: ab, saves: Object.fromEntries(Object.keys(M.saves || {}).map(a => [a, true])), skills, expertise,
      ac: String(M.ac), speed: Object.entries(M.speed || {}).map(([k, v]) => k === 'walk' ? `${v}ft` : `${k} ${v}ft`).join(', '), senses: M.senses || '', hitDice: `d${hd[2]}`,
      hp: String(hp), maxHp: String(hp), tempHp: '0', weapons, spells: [], inventory: [], currency: { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 },
      trackers: [].concat(M.traits || [], (M.actions || []).filter(a => a.toHit == null), M.bonusActions || [], M.reactions || []).filter(x => !(caster && /^Spellcasting/.test(x.name))).map(feature),
      resist: (M.resist || []).slice(), immune: (M.immune || []).slice(), vuln: (M.vuln || []).slice(), condImmune: (M.conditionImmune || []).map(x => String(x).toLowerCase()),
      spellSlots: Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8, 9].map(n => [n, { max: 0, used: 0 }])), spellAbility: '',
      notes: [o.any ? `${o.cls}: the ${M.name} stat block (${M.size} ${M.type}, CR ${M.cr}).` : `Sidekick: ${o.cls}, built on the ${M.name} stat block (${M.size} ${M.type}, CR ${M.cr}).`, M.languages && `Languages: ${M.languages}.`, M.gear && `Gear: ${M.gear}.`,
        !o.any && !(CLASSES[o.cls] || {}).sidekick && 'Add the sidekick class features for its level under Edit (Uses) or here.'].filter(Boolean).join('\n'),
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

  root.Build = { wildShape, wildShapeCR, crNum, SCHOOLS, schoolList, ARRAY, PB_COST, PB_BUDGET, PRIORITY, kitsOf, STAPLES, sidekickClasses, spellRows, asiCount, casterOf, maxSpellLevel, cantripCount, preparedCount, spellList, multiOf,
    alwaysPrepared, featuresOf, choicesOf, pointBuyCost, suggestScores, finalScores, derive, ridersFor, sidekickCreatures, sidekickChoices, sidekick, sidekickLevel, sidekickAsks, sidekickApply };
})(typeof window !== 'undefined' ? window : globalThis);
