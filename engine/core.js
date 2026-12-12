// =====================================================================
// ENGINE CORE: game state + action API
//
//   const game = SRDEngine.createGame({ seed: 'my campaign' });
//   game.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });
//   game.dispatch({ type: 'damage', target: 'goblin-warrior-1', dice: '1d8', damageType: 'slashing' });
//
// Every change goes through dispatch(action). An action is plain JSON; the
// result is { ok, events, error }. A failed action changes nothing.
// game.getState() is plain JSON (save it anywhere); createGame({ state })
// loads it back. The dice are seeded and their state is saved too, so the
// same seed + the same actions always give the same results.
// SRDEngine.ACTIONS describes every action and its fields (for an LLM's tools).
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  const R = E.rules;
  const STATE_VERSION = 1;
  const MAX_PARTY = 4; // player characters in a party (allies built on the character sheet)
  const clone = o => JSON.parse(JSON.stringify(o));
  const fmt = n => (n >= 0 ? `+${n}` : `${n}`);
  const slugify = s => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

  // ------------------------------------------------------------------
  // CREATURES
  // ------------------------------------------------------------------
  // Multiclassing: each class's Hit Die (the others are d8), and Hit Dice pools [{ die, max, used }], biggest die first.
  // used per die from `by` ({ 10: 1 }), then matched to the total `used`: Hit Dice spent without a die count on the
  // biggest dice, regained ones come back to the smallest (as js/multiclass.js does on the sheet).
  const HIT_DIE = { Barbarian: 12, Fighter: 10, Paladin: 10, Ranger: 10, Sorcerer: 6, Wizard: 6 };
  function poolsOf(count, by, used) {
    const out = Object.keys(count).map(Number).filter(d => count[d] > 0).sort((a, b) => b - a).map(d => ({ die: d, max: count[d], used: Math.min(count[d], parseInt((by || {})[d]) || 0) }));
    let extra = Math.min(out.reduce((t, p) => t + p.max, 0), parseInt(used) || 0) - out.reduce((t, p) => t + p.used, 0);
    for (const p of out) { if (extra <= 0) break; const k = Math.min(extra, p.max - p.used); p.used += k; extra -= k; }
    for (const p of [...out].reverse()) { if (extra >= 0) break; const k = Math.min(-extra, p.used); p.used -= k; extra += k; }
    return out;
  }
  function hitDicePools(classes, by = {}, used = 0) {
    const n = {}; (classes || []).forEach(x => { const d = HIT_DIE[x.className] || 8; n[d] = (n[d] || 0) + (parseInt(x.level) || 0); });
    return poolsOf(n, by, used);
  }
  // A creature's pools matched again to its Hit Dice total (changed by a sheet sync or a rest)
  function syncPools(hd) {
    if (!hd || !hd.pools) return null;
    const n = {}, by = {}; hd.pools.forEach(p => { n[p.die] = p.max; by[p.die] = p.used; });
    hd.pools = poolsOf(n, by, hd.used); return hd.pools;
  }

  // One shape for player characters, NPCs and monsters.
  function makeCreature(p = {}) {
    const c = Object.assign({
      id: null, name: 'Creature', kind: 'npc', side: 'enemy', control: null,
      level: null, cr: null, pb: 2,
      abilities: { str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 },
      saveProf: [], saveBonuses: null, skillProf: {}, skillBonuses: null, saveAdv: [],
      ac: 10, hp: 10, maxHp: 10, tempHp: 0, speed: { walk: 30 }, initBonus: undefined,
      resist: [], immune: [], vuln: [], conditionImmune: [],
      conditions: {}, effects: [], exhaustion: 0,
      deathSaves: { successes: 0, failures: 0 }, stable: false, dead: false,
      concentration: null, hitDice: null, slots: null, resources: {},
      attacks: [], traits: [], actions: [], bonusActions: [], reactions: [], legendaryActions: [],
      legendary: null, usage: {}, turn: null, initiative: null, monster: null, xp: 0, notes: ''
    }, clone(p));
    c.abilities = Object.assign({ str: 10, dex: 10, con: 10, int: 10, wis: 10, cha: 10 }, c.abilities);
    return c;
  }

  // Builds a creature from an SRD monster (slug from SRDEngine.MONSTERS).
  // Finds a stat block: "goblin-warrior", "srd:goblin-warrior", or a module creature (see module.js).
  function lookupMonster(ref) {
    if (!ref) return null;
    if (E.lookupModuleMonster) { const x = E.lookupModuleMonster(ref); if (x) return x; }
    return (E.MONSTERS || {})[String(ref).replace(/^srd:/, '')] || null;
  }
  function creatureFromMonster(slug, opts = {}, rng = null) {
    const m = lookupMonster(slug);
    if (!m) throw new Error(`Unknown monster "${slug}". Use SRDEngine.findMonsters("name") to search.`);
    let hp = m.hp;
    if (opts.hp === 'roll' && rng && m.hpDice) hp = Math.max(1, E.dice.roll(rng, m.hpDice).total);
    else if (typeof opts.hp === 'number') hp = opts.hp;
    const attacks = [];
    (m.actions || []).concat(m.bonusActions || []).forEach(a => {
      if (a.toHit !== undefined) { const x = clone(a); delete x.text; x.damage = x.damage || []; attacks.push(x); }
    });
    return makeCreature({
      name: opts.name || m.name, kind: 'monster', side: opts.side || 'enemy', monster: slug,
      cr: m.cr, pb: m.pb || R.pbForCR(m.cr), xp: m.xp || R.XP_BY_CR[m.cr] || 0,
      abilities: m.abilities, saveBonuses: Object.assign({}, ...R.ABILITIES.map(a => ({ [a]: (m.saves || {})[a] ?? R.mod(m.abilities[a]) }))),
      skillBonuses: Object.fromEntries(Object.entries(m.skills || {}).map(([k, v]) => [R.normSkill(k), v])),
      ac: m.ac, hp, maxHp: hp, speed: m.speed || { walk: 30 }, initBonus: m.initBonus,
      resist: m.resist || [], immune: m.immune || [], vuln: m.vuln || [], conditionImmune: m.conditionImmune || [],
      attacks, traits: m.traits || [], npc: opts.npc || null, actions: m.actions || [], bonusActions: m.bonusActions || [],
      reactions: m.reactions || [], legendaryActions: m.legendaryActions || [],
      legendary: m.legendaryUses ? { max: m.legendaryUses, used: 0 } : null,
      senses: m.senses, languages: m.languages, size: m.size, type: m.type
    });
  }

  // Builds a creature from the character sheet's saved JSON (window.SoloEngine.getState()).
  function creatureFromCharacter(d = {}, opts = {}) {
    const level = Math.max(1, Math.min(20, parseInt(d.level) || 1));
    const pb = R.pbForLevel(level);
    const abilities = {}; R.ABILITIES.forEach(a => { abilities[a] = parseInt((d.stats || {})[a]) || 10; });
    const skillProf = {}; Object.keys(R.SKILLS).forEach(k => { if ((d.skills || {})[k]) skillProf[k] = (d.expertise || {})[k] ? 2 : 1; });
    const conditions = {};
    Object.entries(d.conditions || {}).forEach(([k, v]) => { if (v) conditions[k] = typeof v === 'object' ? v : { source: 'sheet' }; });
    const die = parseInt(String(d.hitDice || 'd8').match(/d(\d+)/i)?.[1]) || 8;
    const held = E.features && E.features.heldWeapons ? E.features.heldWeapons(d) : (d.weapons || []);   // the weapon sets (engine/features.js)
    const attacks = held.map(w => {
      const m = R.mod(abilities[w.ability] || 10);
      const dice = (w.dmgDice || '1d4') + (m ? (m > 0 ? `+${m}` : `${m}`) : '');
      return { name: w.name || 'Weapon', prof: !!w.isProf, toHit: m + (w.isProf ? pb : 0), kind: /bow|sling|dart|crossbow|ranged/i.test(w.name || '') ? 'ranged' : 'melee', damage: [{ dice, type: String(w.dmgType || 'bludgeoning').toLowerCase() }] };
    });
    if (d.spellAbility) {
      const sm = R.mod(abilities[d.spellAbility]);
      attacks.push({ name: 'Spell Attack', prof: true, toHit: sm + pb, kind: 'spell', damage: [] });
    }
    const slots = {}; Object.entries(d.spellSlots || {}).forEach(([l, s]) => { if (s && s.max) slots[l] = Object.assign({ max: +s.max, used: +s.used || 0 }, s.pact ? { pact: +s.pact } : {}); });   // pact: Pact slots among them (multiclass)
    const maxHp = parseInt(d.maxHp) || 10;
    // a Tasha's sidekick keeps its stat block's extra Hit Dice (js/sidekick.js, S.fx.sidekick.hd0; the sheet's hitDiceTotal)
    const skD = d.fx && d.fx.sidekick, hdX = skD && parseInt(skD.hd0) > 1 && ((typeof CLASSES !== 'undefined' ? CLASSES : root.CLASSES || {})[d.className] || {}).sidekick ? parseInt(skD.hd0) - 1 : 0;
    // Extra Attack by class level; with several classes (d.classes) the best one counts, they don't add up.
    const classList = E.features && E.features.classesOf ? E.features.classesOf(d) : [{ className: d.className, level }];
    const attacksPerAction = Math.max(1, ...classList.map(x => { const cls = String(x.className || '').toLowerCase(), L = x.level;
      return cls === 'fighter' ? (L >= 20 ? 4 : L >= 11 ? 3 : L >= 5 ? 2 : 1) : ['barbarian', 'paladin', 'ranger', 'monk'].includes(cls) && L >= 5 ? 2 : 1; }));
    const multi = classList.length > 1;   // multiclass: the classes, and a Hit Dice pool per die size
    const species = d.race || d.species || null;
    const spData = (root.SPECIES || {})[species] || null;
    const hpPerLevel = spData && spData.hpPerLevel !== undefined ? spData.hpPerLevel : /dwarf/i.test(species || '') ? 1 : 0;
    const c = makeCreature({
      className: d.className || null, attacksPerAction, species, hpPerLevel, currency: d.currency || null, senses: d.senses || '',
      charId: d.charId || null,   // which saved character this is (js/party.js), so a party slot given to someone else is noticed
      name: d.name || 'Hero', kind: 'pc', side: 'party', level, pb, abilities, alignment: d.alignment || '',   // alignment: Spirit Guardians' damage type
      saveProf: R.ABILITIES.filter(a => (d.saves || {})[a]), skillProf,
      ac: parseInt(d.ac) || 10, hp: d.hp === undefined || d.hp === '' ? maxHp : parseInt(d.hp), maxHp, tempHp: parseInt(d.tempHp) || 0,
      speed: R.sheetSpeed(d.speed), conditions, exhaustion: parseInt(d.exhaustion) || 0,
      deathSaves: Object.assign({ successes: 0, failures: 0 }, d.deathSaves || {}),
      hitDice: Object.assign({ die, max: level + hdX, used: parseInt(d.hitDiceUsed) || 0 }, hdX ? { extra: hdX } : {}, multi ? { pools: hitDicePools(classList, d.hitDiceBy, d.hitDiceUsed) } : {}), slots: Object.keys(slots).length ? slots : null,
      spellAbility: d.spellAbility || null, attacks, ...(multi ? { classes: classList.map(x => ({ className: x.className, level: x.level, subClass: x.subClass || '' })) } : {}), ...opts
    });
    if (E.features && E.features.applyToCreature) E.features.applyToCreature(c, d);
    return c;
  }
  // Is the sheet data `d` a DIFFERENT character from `a` (a party creature, or a member the campaign published)?
  // A party slot (pc-1...) can be given to someone else on the sheet: a new character from the creator, or a
  // swap in the Characters window. Both ids known: they decide. Otherwise (older saves have no id) it is someone
  // else only when the name AND the class or species differ, so a renamed character stays who they were.
  function sheetReplaced(a, d) {
    if (!a || !d) return false;
    if (a.charId && d.charId) return a.charId !== d.charId;
    const n = s => String(s || '').trim().toLowerCase();
    if (n(a.name) === n(d.name || 'Hero')) return false;
    if (a.className === undefined && a.species === undefined) return !!d.charId;   // published before classes were sent
    return n(a.className) !== n(d.className) || n(a.species) !== n(d.race || d.species);
  }
  // Max HP by the rules (fixed average per level), the same formula as the character sheet.
  function rulesMaxHp(c, level) {
    const die = (c.hitDice && c.hitDice.die) || 8; const L = level || c.level || 1;
    // multiclass: the first class's die at level 1, then each class's average (levels not given to a class yet: the first class's)
    if (c.classes && c.classes.length > 1 && E.features && E.features.classesOf) {
      const list = E.features.classesOf({ className: c.classes[0].className, level: L, classes: c.classes });
      const base = list.reduce((t, x, i) => { const hd = HIT_DIE[x.className] || 8, avg = Math.floor(hd / 2) + 1; return t + (i === 0 ? hd + (x.level - 1) * avg : x.level * avg); }, 0);
      return Math.max(1, base + L * R.abilityMod(c, 'con') + L * (c.hpPerLevel || 0));
    }
    return Math.max(1, die + (L - 1) * (Math.floor(die / 2) + 1) + L * R.abilityMod(c, 'con') + L * (c.hpPerLevel || 0));
  }

  // Shape the character sheet's enemy tracker uses: {id,name,hp,maxHp,ac,initBonus,init,conditions} + extras.
  function monsterToEnemy(slug, opts = {}) {
    const m = lookupMonster(slug);
    if (!m) return null;
    return {
      id: opts.id ?? (Date.now() + Math.floor(Math.random() * 1000)), name: opts.name || m.name,
      hp: m.hp, maxHp: m.hp, ac: m.ac, initBonus: m.initBonus ?? R.mod(m.abilities.dex), init: null, conditions: {},
      monster: slug, cr: m.cr, xp: m.xp, speed: m.speed,
      attacks: (m.actions || []).filter(a => a.toHit !== undefined).map(a => Object.assign({ name: a.name, toHit: a.toHit, kind: a.kind, damage: a.damage || [] }, a.reach ? { reach: a.reach } : {}, a.range ? { range: a.range } : {})),   // reach 10 ft, range 150/600
      actions: m.actions || []
    };
  }

  // A sheet tracker's engine resource name: "Feat: Magic Initiate (Cleric)" -> "Magic Initiate" (as features.js names it)
  const trackerKey = n => { const s = String(n || ''); return /^Feat:\s*/.test(s) ? s.replace(/^Feat:\s*/, '').replace(/\s*\([^)]*\)\s*$/, '') : s; };
  // Turns an engine creature back into character-sheet fields, to write results into a sheet.
  function characterPatch(c) {
    const conditions = {};
    Object.entries(c.conditions || {}).forEach(([k, v]) => { conditions[k] = v && v.source !== 'sheet' ? v : true; });
    const spellSlots = {};
    Object.entries(c.slots || {}).forEach(([l, sl]) => { spellSlots[l] = { max: sl.max, used: sl.used }; });
    return {
      hp: c.hp, maxHp: c.maxHp, tempHp: c.tempHp || 0, conditions, exhaustion: c.exhaustion || 0,
      deathSaves: Object.assign({}, c.deathSaves), hitDiceUsed: c.hitDice ? c.hitDice.used : 0,
      spellSlots, dead: !!c.dead, stable: !!c.stable
    };
  }
  const EFFECT_MODS = ['name', 'acBonus', 'attackBonus', 'saveBonus', 'checkBonus', 'attackBonusDice', 'saveBonusDice', 'checkBonusDice', 'adv', 'dis', 'advSaves', 'disSaves', 'advSkills', 'disSkills', 'attackersDis', 'attackersAdv', 'useOn', 'speedBonus', 'resist', 'immune', 'vuln', 'damageBonus', 'note', 'seeInvisible', 'senseDarkvision', 'senseTruesight', 'senseBlindsight'];
  const controlOf = c => c.control || (c.kind === 'pc' ? 'player' : 'auto');

  function findMonsters(query = '', opts = {}) {
    const q = String(query).toLowerCase();
    return Object.entries(E.MONSTERS || {})
      .filter(([k, m]) => (!q || k.includes(slugify(q)) || m.name.toLowerCase().includes(q) || (m.type || '').toLowerCase().includes(q))
        && (opts.maxCR === undefined || R.crValue(m.cr) <= opts.maxCR) && (opts.minCR === undefined || R.crValue(m.cr) >= opts.minCR))
      .map(([k, m]) => ({ slug: k, name: m.name, cr: m.cr, type: m.type, size: m.size, ac: m.ac, hp: m.hp }))
      .sort((a, b) => R.crValue(a.cr) - R.crValue(b.cr) || a.name.localeCompare(b.name));
  }

  // ------------------------------------------------------------------
  // ACTION CATALOG (also used to validate actions and to describe them to an LLM)
  // field spec: [type, required?, description]
  // ------------------------------------------------------------------
  const ACTIONS = {
    note:          { desc: 'Write a narration or DM note to the log.', fields: { text: ['string', true, 'Text to log'] } },
    roll:          { desc: 'Roll any dice expression, e.g. "2d6+3" or "4d6kh3".', fields: { expr: ['string', true, 'Dice expression'], label: ['string', false, 'What the roll is for'] } },
    lighting:      { desc: 'Light and obscurement where creatures stand: bright (default), dim (lightly obscured: Disadvantage on sight-based Perception), dark (darkness: unseen without Darkvision, Blindsight or Truesight) or heavy (heavily obscured: fog, foliage, magical darkness; unseen without Blindsight or Truesight). Leave out ids for everyone in the scene.', fields: { level: ['string', true, 'bright, dim, dark or heavy'], ids: ['array', false, 'Creature ids (default: everyone in the scene)'] } },
    underwater:    { desc: 'The fight is underwater, or no longer is: there a creature with a walking Speed of 0 and a Swim Speed moves on its Swim Speed (out of the water it is at Speed 0). Leave out ids for everyone in the scene; a creature that joins later is not marked.', fields: { on: ['boolean', false, 'true (default): underwater; false: out of the water'], ids: ['array', false, 'Creature ids (default: everyone in the scene)'] } },
    spawn:         { desc: 'Add SRD monsters to the scene.', fields: { monster: ['string', true, 'Monster slug, e.g. "goblin-warrior"'], count: ['integer', false, 'How many (default 1)'], name: ['string', false, 'Custom name'], side: ['string', false, '"enemy" (default), "party" or "neutral"'], hp: ['string', false, '"average" (default) or "roll"'], encounter: ['string', false, 'Encounter id this creature belongs to'] } },
    addCharacter:  { desc: "Add a party member (up to 4) from a character sheet's saved JSON.", fields: { character: ['object', true, 'window.SoloEngine.getState() output'], id: ['string', false, 'Id to use (default pc-N)'], control: ['string', false, '"player" (default: you choose its moves) or "auto" (the engine plays it)'] } },
    syncCharacter: { desc: "Refresh a party member from its character sheet (stats, attacks, features), keeping its place in combat, its current HP, what it has spent since the last rest, and a higher campaign level.", fields: { id: ['string', true, 'Creature id'], character: ['object', true, 'Sheet JSON'], takeHp: ['boolean', false, "Use the sheet's current HP"], replace: ['boolean', false, 'The slot holds a different character now: take everything from the sheet (automatic when the sheet names another character)'] } },
    addCreature:   { desc: 'Add a custom creature (any makeCreature fields).', fields: { creature: ['object', true, 'Creature fields: name, ac, hp, abilities, attacks...'] } },
    updateCreature:{ desc: 'DM override: change fields on a creature.', fields: { id: ['string', true, 'Creature id'], patch: ['object', true, 'Fields to set, e.g. {"ac":15}'], quiet: ['boolean', false, 'No log line (for bookkeeping fields like intention)'] } },
    remove:        { desc: 'Remove a creature from the scene.', fields: { id: ['string', true, 'Creature id'] } },
    check:         { desc: 'Ability check, optionally with a skill and a DC.', fields: { actor: ['string', true, 'Creature id'], ability: ['string', false, 'str/dex/con/int/wis/cha'], skill: ['string', false, 'Skill key, e.g. "stealth"'], dc: ['integer', false, 'Difficulty Class'], adv: ['boolean', false, 'Force Advantage'], dis: ['boolean', false, 'Force Disadvantage'], requiresSight: ['boolean', false, 'Check needs sight (Blinded fails)'], requiresHearing: ['boolean', false, 'Check needs hearing (Deafened fails)'] } },
    save:          { desc: 'Saving throw.', fields: { actor: ['string', true, 'Creature id'], ability: ['string', true, 'str/dex/con/int/wis/cha'], dc: ['integer', false, 'Difficulty Class'], adv: ['boolean', false, ''], dis: ['boolean', false, ''], against: ['string', false, 'What it is against, e.g. "poisoned" (for trait advantages)'] } },
    damage:        { desc: 'Deal damage directly (spells, traps, falling).', fields: { target: ['string', true, 'Creature id'], amount: ['integer', false, 'Fixed amount'], dice: ['string', false, 'Or dice to roll'], damageType: ['string', false, 'Damage type, e.g. fire'], crit: ['boolean', false, 'Critical hit (doubles dice)'], source: ['string', false, 'Where it came from'], nonlethal: ['boolean', false, 'Knock out instead of kill at 0 HP'] } },
    heal:          { desc: 'Restore Hit Points.', fields: { target: ['string', true, ''], amount: ['integer', false, ''], dice: ['string', false, ''] } },
    tempHp:        { desc: 'Grant Temporary Hit Points (they do not stack; the higher value is kept).', fields: { target: ['string', true, ''], amount: ['integer', true, ''] } },
    condition:     { desc: 'Add or remove a condition.', fields: { target: ['string', true, ''], condition: ['string', true, 'blinded, charmed, deafened, frightened, grappled, incapacitated, invisible, paralyzed, petrified, poisoned, prone, restrained, stunned, unconscious'], on: ['boolean', false, 'true adds (default), false removes'], source: ['string', false, 'Id of the creature causing it'], turns: ['integer', false, 'Ends after this many turns of "of"'], tick: ['string', false, '"start" or "end" (default end) of that turn'], of: ['string', false, 'Whose turns count down the duration (default: the target)'] } },
    exhaustion:    { desc: 'Change Exhaustion level (0-6; 6 is death).', fields: { target: ['string', true, ''], delta: ['integer', false, 'e.g. 1 or -1'], level: ['integer', false, 'Set an exact level'] } },
    effect:        { desc: 'Add a named effect with modifiers (e.g. Bless, Shield). uses: ends after that many matching rolls (Guidance, Guiding Bolt).', fields: { target: ['string', true, ''], name: ['string', true, ''], uses: ['integer', false, 'Ends after this many uses'], mods: ['object', false, '{acBonus, attackBonus, saveBonus, checkBonus, attackBonusDice, saveBonusDice, adv:[kinds], dis:[kinds], advSaves:[abils], attackersDis, attackersAdv}'], turns: ['integer', false, ''], tick: ['string', false, ''], of: ['string', false, ''], concentration: ['boolean', false, 'Ends when the source stops concentrating'], source: ['string', false, ''] } },
    removeEffect:  { desc: 'Remove an effect by name.', fields: { target: ['string', true, ''], name: ['string', true, ''] } },
    concentrate:   { desc: 'Start concentrating on a spell (ends any previous concentration).', fields: { actor: ['string', true, ''], spell: ['string', true, ''] } },
    endConcentration: { desc: 'Stop concentrating.', fields: { actor: ['string', true, ''] } },
    spendSlot:     { desc: 'Use a spell slot.', fields: { actor: ['string', true, ''], level: ['integer', true, '1-9'] } },
    useResource:   { desc: 'Use one charge of a tracked resource (e.g. "Rage").', fields: { actor: ['string', true, ''], name: ['string', true, ''], amount: ['integer', false, 'default 1'] } },
    startCombat:   { desc: 'Roll Initiative for everyone in the scene (or the given ids) and start round 1.', fields: { ids: ['array', false, 'Creature ids to include'], surprised: ['array', false, 'Ids with Disadvantage on Initiative'] } },
    endCombat:     { desc: 'End combat and report XP from defeated enemies.', fields: {} },
    leaveFight:    { desc: 'A creature flees or surrenders: it leaves the fight but stays in the game (a surrendered foe is a prisoner).', fields: { id: ['string', true, 'Creature id'], why: ['string', false, '"fled" (default) or "surrendered"'] } },
    shortRest:     { desc: 'Short Rest: spend Hit Dice to heal, short-rest resources recharge.', fields: { actor: ['string', false, 'Leave out to rest the whole party'], actors: ['array', false, 'Ids of the party members who rest together (the clock moves once)'], hitDice: ['integer', false, 'How many Hit Dice to spend (each)'] } },
    setFlag:       { desc: 'Store a campaign/story flag (quest progress, milestones, NPC attitudes).', fields: { key: ['string', true, 'Flag name, e.g. "quest.giants.started"'], value: ['any', false, 'Any JSON value (default true); null deletes it'] } },
    longRest:      { desc: 'Long Rest: full HP, Hit Dice and spell slots back, Exhaustion -1. Not within 16 hours of the last one.', fields: { actor: ['string', false, 'Leave out to rest the whole party'], actors: ['array', false, 'Ids of the party members who rest together (the clock moves once)'], force: ['boolean', false, 'DM override of the 16-hour rule'] } }
  };

  // JSON-Schema style tool list for LLM tool calling.
  function toolSchemas() {
    return Object.entries(ACTIONS).map(([type, a]) => {
      const properties = {}, required = [];
      Object.entries(a.fields).forEach(([k, [t, req, d]]) => {
        properties[k] = (t.includes('|') || t === 'any') ? { description: d } : { type: t, description: d };
        if (req) required.push(k);
      });
      return { name: type, description: a.desc, input_schema: { type: 'object', properties, required } };
    });
  }

  // ------------------------------------------------------------------
  // GAME
  // ------------------------------------------------------------------
  function newState(seed) {
    return {
      version: STATE_VERSION, seed: String(seed), rng: null, nextId: 1, time: 0,
      creatures: {}, order: [], flags: {},
      combat: { active: false, round: 0, turn: -1, order: [] },
      history: [], log: []
    };
  }

  function createGame(opts = {}) {
    const seed = opts.state ? opts.state.seed : (opts.seed ?? Date.now());
    let state = opts.state ? clone(opts.state) : newState(seed);
    const rng = E.createRng(state.seed);
    if (state.rng !== null && state.rng !== undefined) rng.setState(state.rng);
    const listeners = [];
    const undoStack = []; // in-memory snapshots for fast undo (lost on reload; replay covers that)
    const SHEET_ONLY = ['log', 'enemies', 'combat', 'targetId'];
    const maxLog = opts.maxLog || 1000;
    // actions kept for undo after a reload (a replay from the seed); older ones are dropped and counted in historyTrimmed,
    // which ends that replay (the last 50 steps still undo from memory). Each character sync is ~6,500 characters.
    const maxHistory = opts.maxHistory || 200;

    // --- helpers bound to this game ---
    const get = id => { const c = state.creatures[id]; if (!c) throw new Error(`No creature with id "${id}". Ids: ${Object.keys(state.creatures).join(', ') || '(none)'}`); return c; };
    const current = () => state.combat.active ? state.creatures[state.combat.order[state.combat.turn]] || null : null;
    const roll = (expr, o) => E.dice.roll(rng, expr, o);
    let events = [];
    const emit = (type, text, data = {}) => { const ev = Object.assign({ type, text, round: state.combat.active ? state.combat.round : null }, data); events.push(ev); return ev; };

    function addCreature(c, preferredId) {
      let id = preferredId || c.id;
      if (!id || state.creatures[id]) {
        const base = c.kind === 'pc' ? 'pc' : slugify(String(c.monster || c.name || 'creature').replace(/^[a-z0-9-]+:/, ''));
        let n = 1; while (state.creatures[`${base}-${n}`]) n++;
        id = `${base}-${n}`;
      }
      c.id = id;
      state.creatures[id] = c; state.order.push(id);
      return c;
    }

    function setCondition(c, name, on, extra = {}) {
      name = String(name).toLowerCase();
      if (on) {
        if (name !== 'exhaustion' && !R.CONDITIONS[name]) throw new Error(`Unknown condition "${name}".`);
        if (name === 'poisoned' && R.hasCond(c, 'petrified')) { emit('conditionBlocked', `${c.name} is Petrified and immune to Poisoned.`, { target: c.id, condition: name }); return false; }
        if ((c.conditionImmune || []).includes(name)) { emit('conditionBlocked', `${c.name} is immune to ${name}.`, { target: c.id, condition: name }); return false; }
        const aura = E.features && E.features.auraImmune ? E.features.auraImmune(api, c, name) : '';
        if (aura) { emit('conditionBlocked', `${c.name} is immune to ${name} (${aura}).`, { target: c.id, condition: name }); return false; }
        const had = !!c.conditions[name];
        c.conditions[name] = Object.assign({ source: null }, extra);
        if (!had) emit('conditionAdded', `${c.name} is now ${name}.`, { target: c.id, condition: name, ...extra });
        if (R.isIncapacitated(c) && c.concentration) breakConcentration(c, `${c.name} is incapacitated`);
        return true;
      }
      if (c.conditions[name]) { delete c.conditions[name]; emit('conditionRemoved', `${c.name} is no longer ${name}.`, { target: c.id, condition: name }); return true; }
      return false;
    }

    function breakConcentration(c, why) {
      if (!c.concentration) return;
      const spell = c.concentration.spell;
      c.concentration = null;
      if ((c.attacks || []).some(x => x.fromSpell === spell)) c.attacks = c.attacks.filter(x => x.fromSpell !== spell);
      emit('concentrationEnded', `${c.name} loses concentration on ${spell}${why ? ` (${why})` : ''}.`, { actor: c.id, spell });
      // effects that depend on it end too
      Object.values(state.creatures).forEach(o => {
        const before = o.effects.length;
        o.effects = o.effects.filter(e => !(e.concentration && e.source === c.id));
        if (o.effects.length !== before) emit('effectEnded', `${spell} ends on ${o.name}.`, { target: o.id });
      });
    }

    // Durations follow game time, not only combat turns: anything with "turns" gets an end
    // time (a turn is a 6-second round, plus one round of slack so in-combat ticking wins),
    // and concentration ends when its spell's duration has passed. Runs after every action,
    // so rests, travel and campaign time end Bless, Shield of Faith and the like.
    function expireByTime() {
      const now = state.time || 0;
      Object.values(state.creatures).forEach(c => {
        (c.effects || []).forEach(e => { if (e.turns && e.until === undefined) e.until = now + (e.turns + 1) * 6; });
        Object.values(c.conditions || {}).forEach(cd => { if (cd && cd.turns && cd.until === undefined) cd.until = now + (cd.turns + 1) * 6; });
        if (c.stable && c.hp === 0 && !c.dead) {
          if (c.wakeAt === undefined) c.wakeAt = now + rng.die(4) * 3600;
          else if (now >= c.wakeAt) { c.hp = 1; c.stable = false; delete c.wakeAt; c.deathSaves = { successes: 0, failures: 0 }; if (c.conditions.unconscious) setCondition(c, 'unconscious', false); emit('healed', `${c.name} wakes up with 1 HP.`, { target: c.id, amount: 1 }); }
        } else if (c.wakeAt !== undefined) delete c.wakeAt;
        if (c.concentration && c.concentration.until !== undefined && c.concentration.until !== null && now >= c.concentration.until) breakConcentration(c, 'its duration ran out');
        const before = c.effects || [];
        c.effects = before.filter(e => {
          if (e.until === undefined || now < e.until) return true;
          emit('effectEnded', `${e.name} ends on ${c.name} (time ran out).`, { target: c.id, name: e.name }); return false;
        });
        Object.entries(c.conditions || {}).forEach(([k, cd]) => { if (cd && cd.until !== undefined && now >= cd.until) setCondition(c, k, false); });
      });
    }

    // d20 test with all modifiers. Returns a result object (and emits nothing).
    function d20(kind, c, bonus, opts = {}) {
      const mods = R.d20Modifiers(kind, c, opts);
      const r = R.rollD20(rng, mods.mode);
      let extra = 0, extraText = '';
      (c.effects || []).forEach(e => {
        const dice = kind === 'attack' ? e.mods?.attackBonusDice : (kind === 'save' || kind === 'death') ? e.mods?.saveBonusDice : kind === 'check' ? e.mods?.checkBonusDice : null;
        if (dice) { const x = roll(dice); extra += x.total; extraText += ` ${fmt(x.total)} ${e.name}`; }
        const flat = kind === 'attack' ? e.mods?.attackBonus : kind === 'save' ? e.mods?.saveBonus : kind === 'check' ? e.mods?.checkBonus : 0;
        if (flat) { extra += flat; extraText += ` ${fmt(flat)} ${e.name}`; }
      });
      const total = r.d20 + bonus + extra - mods.penalty;
      consumeUses(c, kind);
      let result = Object.assign({}, r, { bonus, extra, penalty: mods.penalty, total, adv: mods.adv, dis: mods.dis, autoFail: mods.autoFail, autoCrit: mods.autoCrit, extraText });
      // feature rerolls (Halfling Luck, Indomitable, Bardic Inspiration...): opts.dc is the number to beat
      if (E.features && E.features.onD20) { const x = E.features.onD20(api, c, kind, result, opts); if (x) result = x; }
      return result;
    }
    // Effects with "uses" end after that many rolls: kinds:[...] on the roller (e.g. Guidance: checks),
    // or attackersAdv/attackersDis on a target (e.g. Guiding Bolt: the next attack against it).
    function consumeUses(c, kind, asTarget) {
      (c.effects || []).slice().forEach(e => {
        if (!e.uses) return;
        const m = e.mods || {};
        const hits = asTarget ? (m.attackersAdv || m.attackersDis) : (m.useOn ? [].concat(m.useOn).includes(kind)
          : (kind === 'attack' && (m.attackBonusDice || m.attackBonus || (m.adv || []).includes('attack'))) || (kind === 'check' && (m.checkBonusDice || m.checkBonus)) || ((kind === 'save' || kind === 'death') && (m.saveBonusDice || m.saveBonus)));
        if (!hits) return;
        e.uses -= 1;
        if (e.uses <= 0) { c.effects = c.effects.filter(x => x !== e); emit('effectEnded', `${e.name} on ${c.name} is used up.`, { target: c.id }); }
      });
    }
    function describeD20(r) {
      const dice = r.rolls.length > 1 ? `[${r.rolls.join(',')}]${r.mode === 'adv' ? ' adv' : r.mode === 'dis' ? ' dis' : ''}` : `(${r.d20})`;
      let s = `${dice} ${fmt(r.bonus)}${r.extraText}${r.penalty ? ` -${r.penalty} exhaustion` : ''} = ${r.total}`;
      const why = [];
      if (r.adv.length) why.push(`Advantage: ${r.adv.join(', ')}`);
      if (r.dis.length) why.push(`Disadvantage: ${r.dis.join(', ')}`);
      if (r.adv.length && r.dis.length) why.push('they cancel');
      return why.length ? `${s} (${why.join('; ')})` : s;
    }

    // Applies damage to a creature (after resistances). Returns the HP actually lost.
    function applyDamage(c, parts, opts = {}) {
      if (c.dead) { emit('info', `${c.name} is already dead.`, { target: c.id }); return 0; }
      let total = 0; const notes = [];
      if (E.features && E.features.onDamage) { const np = E.features.onDamage(api, c, parts, opts); if (Array.isArray(np)) parts = np; }
      parts.forEach(p => { const adj = R.adjustDamage(c, p.amount, p.type); total += adj.amount; if (adj.note) notes.push(adj.note); });
      const typeText = [...new Set(parts.map(p => p.type).filter(Boolean))].join('/');
      let toTemp = Math.min(c.tempHp || 0, total);
      c.tempHp = (c.tempHp || 0) - toTemp;
      const rest = total - toTemp;
      const wasAtZero = c.hp <= 0;
      const before = c.hp;
      c.hp = Math.max(0, c.hp - rest);
      emit('damaged', `${c.name} takes ${total} ${typeText} damage${notes.length ? ` (${notes.join(', ')})` : ''}${toTemp ? ` (${toTemp} to temp HP)` : ''}. HP ${c.hp}/${c.maxHp}.`,
        { target: c.id, amount: total, toTemp, types: parts.map(p => p.type), hp: c.hp, source: opts.source || null, crit: !!opts.crit });

      if (total > 0 && c.concentration && c.hp > 0) {
        const dc = R.concentrationDC(total);
        const r = d20('save', c, R.saveBonus(c, 'con'), { ability: 'con', dc, concentration: true });
        const ok = !r.autoFail && r.total >= dc;
        emit('concentrationCheck', `${c.name} Constitution save to keep concentration (DC ${dc}): ${describeD20(r)}. ${ok ? 'Holds.' : 'Fails.'}`, { actor: c.id, dc, total: r.total, success: ok });
        if (!ok) breakConcentration(c);
      }

      if (c.hp === 0 && rest > 0 && E.features && E.features.onDropToZero && E.features.onDropToZero(api, c)) { c.hp = Math.max(c.hp, 1); return rest; }
      if (c.hp === 0 && rest > 0) {
        if (opts.nonlethal && !wasAtZero) {
          emit('knockedOut', `${c.name} is knocked out (Unconscious and stable at 0 HP) instead of killed.`, { target: c.id });
          setCondition(c, 'unconscious', true, { source: '0 HP' });
          c.stable = true; c.deathSaves = { successes: 0, failures: 0 };
          return rest;
        }
        // allies on the party's side (guards, hirelings, NPCs) are knocked out, not killed; summoned or expendable ones die
        if (c.kind !== 'pc' && c.side === 'party' && !c.summoned && !c.expendable && !wasAtZero && rest - before < c.maxHp) {
          emit('knockedOut', `${c.name} drops to 0 HP and is knocked out (Unconscious, stable).`, { target: c.id });
          setCondition(c, 'unconscious', true, { source: '0 HP' });
          c.stable = true; c.deathSaves = { successes: 0, failures: 0 };
          return rest;
        }
        if (c.kind === 'pc') {
          const overflow = rest - before;
          if (wasAtZero) {
            const n = opts.crit ? 2 : 1;
            c.deathSaves.failures = Math.min(3, c.deathSaves.failures + n);
            c.stable = false;
            emit('deathSaveFailed', `${c.name} takes damage at 0 HP: ${n} Death Save failure${n > 1 ? 's' : ''} (${c.deathSaves.failures}/3).`, { actor: c.id });
            if (c.deathSaves.failures >= 3) die(c, 'three Death Save failures');
          } else if (overflow >= c.maxHp) {
            die(c, `massive damage (${overflow} left over ≥ max HP ${c.maxHp})`);
          } else {
            emit('downed', `${c.name} drops to 0 HP and falls Unconscious!`, { target: c.id });
            setCondition(c, 'unconscious', true, { source: '0 HP' });
            c.deathSaves = { successes: 0, failures: 0 }; c.stable = false;
          }
        } else {
          const fort = (c.traits || []).find(t => t.name === 'Undead Fortitude');
          const radiant = parts.some(p => p.type === 'radiant');
          if (fort && !radiant && !opts.crit) {
            const dc = 5 + rest;
            const r = d20('save', c, R.saveBonus(c, 'con'), { ability: 'con', dc });
            if (!r.autoFail && r.total >= dc) { c.hp = 1; emit('undeadFortitude', `${c.name}'s Undead Fortitude (DC ${dc}): ${describeD20(r)}. It stays up at 1 HP!`, { target: c.id }); return rest; }
            emit('undeadFortitude', `${c.name}'s Undead Fortitude (DC ${dc}): ${describeD20(r)}. Fails.`, { target: c.id });
          }
          die(c, null);
        }
      }
      return rest;
    }

    function die(c, why) {
      c.dead = true; c.hp = 0;
      if (c.concentration) breakConcentration(c, 'died');
      // a concentration spell whose every target is now dead ends (no more pointless saves)
      const lost = (c.effects || []).filter(e => e.concentration && e.source).map(e => e.source);
      c.effects = (c.effects || []).filter(e => !e.concentration);
      [...new Set(lost)].forEach(src => {
        const caster = state.creatures[src];
        if (!caster || !caster.concentration || !caster.concentration.effects) return;
        const still = Object.values(state.creatures).some(o => !o.dead && (o.effects || []).some(e => e.concentration && e.source === src));
        if (!still) breakConcentration(caster, 'no one is affected anymore');
      });
      emit(c.kind === 'pc' ? 'died' : 'defeated', c.kind === 'pc' ? `☠️ ${c.name} dies${why ? ` (${why})` : ''}.` : `💀 ${c.name} is defeated${why ? ` (${why})` : ''}.`, { target: c.id, xp: c.xp || 0 });
    }

    function heal(c, amount) {
      if (c.dead) throw new Error(`${c.name} is dead; healing has no effect.`);
      const before = c.hp;
      c.hp = Math.min(c.maxHp, c.hp + amount);
      emit('healed', `${c.name} regains ${c.hp - before} HP. HP ${c.hp}/${c.maxHp}.`, { target: c.id, amount: c.hp - before, hp: c.hp });
      if (before === 0 && c.hp > 0) {
        c.deathSaves = { successes: 0, failures: 0 }; c.stable = false;
        if (c.conditions.unconscious && c.conditions.unconscious.source === '0 HP') setCondition(c, 'unconscious', false);
      }
    }


    function rollInitiative(c, extraDis) {
      const r = d20('initiative', c, R.initiativeBonus(c), { dis: extraDis ? 'surprised' : false });
      c.initiative = r.total;
      emit('initiative', `${c.name} rolls Initiative: ${describeD20(r)}.`, { actor: c.id, total: r.total });
    }

    // Duration bookkeeping at the start/end of a creature's turn.
    function tick(whoseId, when) {
      const due = [], saves = [];
      Object.values(state.creatures).forEach(c => {
        Object.entries(c.conditions).forEach(([name, cd]) => {
          if (cd.turns && (cd.of || c.id) === whoseId && (cd.tick || 'end') === when) {
            cd.turns -= 1;
            if (cd.turns <= 0) setCondition(c, name, false);
          }
        });
        c.effects.forEach(e => { if (e.repeatSave && e.of === whoseId && e.repeatSave.when === when) saves.push([c, e]); });
        c.effects = c.effects.filter(e => {
          if (e.turns && (e.of || c.id) === whoseId && (e.tick || 'end') === when) {
            e.turns -= 1;
            if (e.turns <= 0) { if (e.laterDamage) due.push([c, e]); else emit('effectEnded', `${e.name} ends on ${c.name}.`, { target: c.id, name: e.name }); return false; }
          }
          return true;
        });
      });
      // Acid Arrow, Vitriolic Sphere: the damage that comes at the end of the target's next turn
      due.forEach(([c, e]) => { if (c.dead) return; const r = roll(e.laterDamage.dice); emit('roll', `🎲 ${e.name} on ${c.name}: ${r.text} ${e.laterDamage.type} = ${r.total}.`, { total: r.total }); applyDamage(c, [{ amount: r.total, type: e.laterDamage.type }], { source: e.source }); });
      saves.forEach(([c, e]) => repeatSave(c, e));
    }
    // Weird (a WIS save at the end of each of its turns: 5d10 on a failure, the spell ends on it on a success) and Prismatic Spray's
    // Indigo ray (CON save at the end of each of its turns: three successes end it, three failures petrify) and Violet ray (WIS save
    // at the start of the caster's next turn: the Blinded ends either way; a failure sends it to another plane).
    function repeatSave(c, e) {
      const x = e.repeatSave, drop = () => { c.effects = c.effects.filter(o => o !== e); if (x.cond && c.conditions[x.cond]) setCondition(c, x.cond, false); };
      if (c.dead || c.gone || !c.effects.includes(e)) return;
      if (x.cond && !c.conditions[x.cond]) { c.effects = c.effects.filter(o => o !== e); return; }     // the condition already ended
      const r = d20('save', c, R.saveBonus(c, x.save), { ability: x.save, dc: x.dc, against: 'spell' }), ok = !r.autoFail && r.total >= x.dc;
      emit('save', `${c.name} ${x.save.toUpperCase()} save vs ${e.name} DC ${x.dc}: ${r.autoFail || describeD20(r)}. ${ok ? 'Success' : 'Failure'}.`, { actor: c.id, ability: x.save, dc: x.dc, total: r.total, success: ok });
      if (x.three) {
        x[ok ? 'ok' : 'fail'] = (x[ok ? 'ok' : 'fail'] || 0) + 1;
        if (x.ok >= 3) { drop(); emit('effectEnded', `${c.name} breaks free of ${e.name} (three successes).`, { target: c.id, name: e.name }); }
        else if (x.fail >= 3) { drop(); setCondition(c, 'petrified', true, { source: e.source }); emit('info', `${c.name} fails a third time against ${e.name} and is Petrified.`, { target: c.id }); }
        return;
      }
      if (x.away) {
        drop();
        if (ok) { emit('effectEnded', `${c.name} is no longer Blinded by ${e.name}.`, { target: c.id, name: e.name }); return; }
        c.gone = 'fled';
        const cb = state.combat, idx = cb.order.indexOf(c.id);
        if (cb.active && idx >= 0) { if (idx === cb.turn) cb.leftOnTurn = true; cb.order.splice(idx, 1); if (idx <= cb.turn) cb.turn -= 1; }
        emit('fled', `🌀 ${e.name} sends ${c.name} to another plane of existence: it leaves the fight.`, { id: c.id, why: 'fled', encounter: c.encounter || null, npc: c.npc || null });
        return;
      }
      if (ok) { drop(); emit('effectEnded', `${e.name} ends on ${c.name}.`, { target: c.id, name: e.name }); return; }
      const d = roll(x.damage.dice); emit('roll', `🎲 ${e.name} on ${c.name}: ${d.text} ${x.damage.type} = ${d.total}.`, { total: d.total });
      applyDamage(c, [{ amount: d.total, type: x.damage.type }], { source: e.source });
    }

    function startTurn(c) {
      c.turn = { action: true, bonus: true, reaction: true, movement: R.speedOf(c), disengaged: false };
      tick(c.id, 'start');
      if (E.features && E.features.onTurn) E.features.onTurn(api, c, 'start');
      if (c.legendary) c.legendary.used = 0;
      // monster recharge abilities
      (c.actions || []).concat(c.bonusActions || []).forEach(x => {
        if (x.recharge && c.usage[x.name] === 'spent') {
          const d = rng.die(6);
          if (d >= x.recharge) { delete c.usage[x.name]; emit('recharged', `${c.name}'s ${x.name} recharges (rolled ${d}).`, { actor: c.id, action: x.name }); }
          else emit('rechargeFailed', `${c.name}'s ${x.name} doesn't recharge (rolled ${d}, needs ${x.recharge}+).`, { actor: c.id, action: x.name });
        }
      });
      const rs = R.restrictions(c);
      const blockedWhy = rs.blocked.action && c.hp > 0 ? ` ${rs.blocked.action}: it can't act this turn.` : '';
      const tag = c.dead ? ' (dead)' : c.hp <= 0 ? (c.stable ? ' (stable at 0 HP)' : ' (dying: roll a Death Save)') : '';
      emit('turnStarted', `▶️ Round ${state.combat.round}: ${c.name}'s turn${tag}.${blockedWhy}`, { actor: c.id, needsDeathSave: c.kind === 'pc' && c.hp <= 0 && !c.dead && !c.stable });
    }

    function sideAlive(side) { return Object.values(state.creatures).filter(c => c.side === side && !c.dead && c.hp > 0 && !c.gone); }
    // the whole party, or a.actors (part of it): each rests from the same start, so the clock moves once and every
    // Long Rest ends at the same time (lastLongRest)
    function restParty(a, type, secs) {
      const pcs = (a.actors && a.actors.length ? a.actors.map(get) : state.order.map(id => state.creatures[id])).filter(c => c.kind === 'pc' && !c.dead);
      if (!pcs.length) throw new Error('No one to rest.');
      const t0 = state.time;
      pcs.forEach(c => { state.time = t0; H[type](Object.assign({}, a, { actor: c.id, actors: undefined })); });
      state.time = t0 + secs;
    }

    // --- action handlers ---
    const H = {
      note(a) { emit('note', String(a.text)); },
      setFlag(a) {
        state.flags = state.flags || {};
        const v = a.value === undefined ? true : a.value;
        if (v === null) delete state.flags[a.key]; else state.flags[a.key] = clone(v);
        emit('flag', `Flag ${a.key} = ${JSON.stringify(v)}.`, { key: a.key, value: v });
      },
      roll(a) { const r = roll(a.expr); emit('roll', `🎲 ${a.label ? a.label + ': ' : ''}${r.text} = ${r.total}`, { expr: a.expr, total: r.total, label: a.label || null }); },
      spawn(a) {
        const n = Math.max(1, Math.min(20, parseInt(a.count) || 1));
        for (let i = 0; i < n; i++) {
          const c = creatureFromMonster(a.monster, { name: a.name ? (n > 1 ? `${a.name} ${i + 1}` : a.name) : undefined, side: a.side, hp: a.hp }, rng);
          addCreature(c);
          if (a.encounter) c.encounter = a.encounter;
          if (!a.name && n > 1) c.name = `${c.name} ${i + 1}`;
          emit('spawned', `${c.name} appears (AC ${c.ac}, HP ${c.hp}, CR ${c.cr}).`, { id: c.id, monster: a.monster });
          if (state.combat.active) { rollInitiative(c); insertIntoOrder(c); }
        }
      },
      addCharacter(a) {
        if (a.id && state.creatures[a.id]) throw new Error(`Id "${a.id}" is already used. Use syncCharacter to update it.`);
        const pcs = Object.values(state.creatures).filter(x => x.kind === 'pc');
        if (pcs.length >= MAX_PARTY) throw new Error(`The party is full (${MAX_PARTY} characters): ${pcs.map(x => x.name).join(', ')}. Remove one first.`);
        if (a.control && !['player', 'auto'].includes(a.control)) throw new Error('control must be "player" or "auto".');
        const c = addCreature(creatureFromCharacter(a.character, { control: a.control || 'player' }), a.id);
        emit('joined', `${c.name} joins the party (level ${c.level}, AC ${c.ac}, HP ${c.hp}/${c.maxHp}, ${c.control === 'auto' ? 'Auto mode' : 'Player mode'}).`, { id: c.id, control: c.control });
        if (state.combat.active) { rollInitiative(c); insertIntoOrder(c); }
      },
      syncCharacter(a) {
        const old = get(a.id);
        if (old.kind !== 'pc') throw new Error(`${old.name} isn't a party member.`);
        const fresh = creatureFromCharacter(a.character);
        // The slot now holds someone else (a new character, or a swap from the saved characters): the newcomer
        // comes in as their sheet says. Only the slot itself is kept (its place in the party and in a fight);
        // nothing of the character who left (HP, conditions, effects, spent uses, a higher level) carries over.
        if (a.replace || sheetReplaced(old, a.character)) {
          ['id', 'side', 'control', 'initiative', 'turn', 'away'].forEach(k => { if (old[k] !== undefined) fresh[k] = clone(old[k]); });
          state.creatures[a.id] = fresh;
          emit('updated', `${fresh.name} takes ${old.name}'s place in the party (level ${fresh.level}, AC ${fresh.ac}, HP ${fresh.hp}/${fresh.maxHp}).`, { id: a.id, replaced: true });
          return;
        }
        const freshRes = fresh.resources || {};
        ['id', 'side', 'control', 'initiative', 'turn', 'effects', 'usage', 'concentration', 'stable', 'dead', 'lastLongRest', 'fx', 'away', 'conditions', 'exhaustion', 'deathSaves', 'tempHp', 'rests'].forEach(k => { if (old[k] !== undefined) fresh[k] = clone(old[k]); });
        // the engine rested since the last sync: its counts are newer than the sheet's (stale "used" on the sheet loses)
        const restedSince = (old.rests || 0) !== (old.syncedRests || 0) && !a.takeUses;
        if (a.takeUses) { const sc = creatureFromCharacter(a.character); fresh.conditions = sc.conditions; fresh.exhaustion = sc.exhaustion; fresh.tempHp = sc.tempHp; fresh.deathSaves = sc.deathSaves || fresh.deathSaves; }
        fresh.syncedRests = old.rests || 0;
        // the engine is ahead of the sheet (campaign level-up not yet applied there): keep the engine's level
        if ((old.level || 1) > (fresh.level || 1)) ['level', 'pb', 'maxHp', 'attacks', 'attacksPerAction', 'hitDice'].forEach(k => { fresh[k] = clone(old[k]); });
        // keep what was spent since the last rest: current HP (unless asked), Hit Dice and slot use
        if (!a.takeHp) fresh.hp = Math.min(fresh.maxHp, old.hp);
        if (old.hitDice && fresh.hitDice && !a.takeUses) fresh.hitDice.used = Math.min(fresh.hitDice.max, restedSince ? old.hitDice.used : Math.max(fresh.hitDice.used, old.hitDice.used));
        syncPools(fresh.hitDice);   // multiclass Hit Dice pools follow the total
        // feature uses: the sheet's list (new features appear), with what the engine already spent
        fresh.resources = freshRes;
        Object.entries(old.resources || {}).forEach(([k, r]) => { if (freshRes[k]) { if (!a.takeUses) freshRes[k].used = Math.min(freshRes[k].max, restedSince ? (r.used || 0) : Math.max(freshRes[k].used || 0, r.used || 0)); } else if (!Object.keys(freshRes).length) freshRes[k] = clone(r); });
        // the sheet's tracker counts (it was edited last)
        if (a.takeUses) (a.character.trackers || []).forEach(t => { const k = t && trackerKey(t.name); const r = fresh.resources[k]; if (r) r.used = Math.max(0, Math.min(r.max, parseInt(t.used) || 0)); });
        if (old.slots && fresh.slots && !a.takeUses) Object.keys(fresh.slots).forEach(l => { if (old.slots[l]) fresh.slots[l].used = Math.min(fresh.slots[l].max, old.slots[l].used); });
        if (fresh.hp > 0 && old.hp <= 0) { fresh.stable = false; fresh.deathSaves = { successes: 0, failures: 0 }; if (fresh.conditions.unconscious && (!fresh.conditions.unconscious.source || ['0 HP', 'sheet', 'campaign', 'manual'].includes(fresh.conditions.unconscious.source))) delete fresh.conditions.unconscious; }
        state.creatures[a.id] = fresh;
        emit('updated', `${fresh.name} updated from the character sheet (HP ${fresh.hp}/${fresh.maxHp}).`, { id: a.id });
      },
      addCreature(a) {
        const c = addCreature(makeCreature(a.creature));
        emit('joined', `${c.name} joins the scene.`, { id: c.id });
        if (state.combat.active) { rollInitiative(c); insertIntoOrder(c); }
      },
      updateCreature(a) {
        const c = get(a.id); const p = a.patch || {};
        if ('id' in p) throw new Error("Can't change a creature's id.");
        Object.assign(c, clone(p));
        if (c.hp > c.maxHp) c.hp = c.maxHp;
        const meta = ['intention', 'boss', 'fx', 'notes', 'tactics'];
        if (!a.quiet && !Object.keys(p).every(k => meta.includes(k))) emit('updated', `${c.name} updated (${Object.keys(p).join(', ')}).`, { id: c.id, fields: Object.keys(p) });
      },
      lighting(a) {
        const lv = String(a.level || 'bright').toLowerCase();
        if (!['bright', 'dim', 'dark', 'heavy'].includes(lv)) throw new Error('Lighting must be bright, dim, dark or heavy.');
        const ids = a.ids && a.ids.length ? a.ids : state.order;
        ids.forEach(id => { const c = get(id); if (lv === 'bright') delete c.obscured; else c.obscured = lv; });
        const label = { bright: 'bright light', dim: 'dim light (lightly obscured)', dark: 'darkness', heavy: 'heavy obscurement' }[lv];
        emit('lighting', `💡 ${a.ids && a.ids.length ? ids.map(id => get(id).name).join(', ') + (ids.length > 1 ? ' are' : ' is') : 'The scene is'} in ${label}.`, { level: lv, ids });
      },
      // Underwater: only what Speed needs (engine/rules.js speedOf). The sheet's fights have the rest (js/situations.js).
      underwater(a) {
        const on = a.on !== false, ids = a.ids && a.ids.length ? a.ids : state.order;
        ids.forEach(id => { const c = get(id); if (on) c.underwater = true; else delete c.underwater; });
        emit('underwater', `🌊 ${a.ids && a.ids.length ? ids.map(id => get(id).name).join(', ') + (ids.length > 1 ? ' are' : ' is') : 'The scene is'} ${on ? 'underwater: a swimmer with no walking Speed moves on its Swim Speed' : 'out of the water'}.`, { on, ids });
      },
      leaveFight(a) {
        const c = get(a.id); const why = a.why === 'surrendered' ? 'surrendered' : 'fled';
        if (c.dead) throw new Error(`${c.name} is dead.`);
        c.gone = why;
        if (why === 'surrendered') { c.prisoner = true; c.conditions = {}; c.concentration = null; }
        const cb = state.combat; const idx = cb.order.indexOf(c.id);
        if (cb.active && idx >= 0) { if (idx === cb.turn) cb.leftOnTurn = true; cb.order.splice(idx, 1); if (idx <= cb.turn) cb.turn -= 1; }
        emit(why === 'surrendered' ? 'surrendered' : 'fled', why === 'surrendered' ? `🏳️ ${c.name} surrenders and is now a prisoner.` : `🏃 ${c.name} flees the fight.`, { id: c.id, why, encounter: c.encounter || null, npc: c.npc || null });
      },
      remove(a) {
        const c = get(a.id);
        delete state.creatures[c.id]; state.order = state.order.filter(x => x !== c.id);
        const cb = state.combat; const idx = cb.order.indexOf(c.id);
        if (idx >= 0) { if (idx === cb.turn) cb.leftOnTurn = true; cb.order.splice(idx, 1); if (idx <= cb.turn) cb.turn -= 1; }
        if (c.encounter && c.side === 'enemy') { state.goneFromEncounters = state.goneFromEncounters || {}; (state.goneFromEncounters[c.encounter] = state.goneFromEncounters[c.encounter] || []).push({ id: c.id, name: c.name, why: 'removed' }); }
        emit('removed', `${c.name} leaves the scene.`, { id: c.id });
      },
      check(a) {
        const c = get(a.actor);
        const skill = R.normSkill(a.skill);
        const ability = a.ability || (skill && R.SKILLS[skill]);
        if (!ability) throw new Error('check needs ability or skill.');
        const rs = R.restrictions(c);
        const senseFail = a.requiresSight && rs.failsSight ? 'Blinded: fails checks that need sight' : a.requiresHearing && rs.failsHearing ? 'Deafened: fails checks that need hearing' : null;
        if (senseFail) { emit('check', `🎲 ${c.name} ${ability.toUpperCase()}${skill ? ` (${skill})` : ''} check: automatic failure (${senseFail}).`, { actor: c.id, ability, skill, dc: a.dc ?? null, total: null, success: false }); return; }
        const r = d20('check', c, R.checkBonus(c, ability, skill), { ability, skill, adv: a.adv, dis: a.dis, dc: a.dc });
        const ok = a.dc !== undefined ? r.total >= a.dc : null;
        emit('check', `🎲 ${c.name} ${ability.toUpperCase()}${skill ? ` (${skill})` : ''} check: ${describeD20(r)}${a.dc !== undefined ? ` vs DC ${a.dc}: ${ok ? 'Success' : 'Failure'}` : ''}.`, { actor: c.id, ability, skill, dc: a.dc ?? null, total: r.total, d20: r.d20, success: ok });
      },
      save(a) {
        const c = get(a.actor);
        const r = d20('save', c, R.saveBonus(c, a.ability), { ability: a.ability, adv: a.adv, dis: a.dis, against: a.against, dc: a.dc });
        const ok = r.autoFail ? false : a.dc !== undefined ? r.total >= a.dc : null;
        emit('save', `🛡️ ${c.name} ${a.ability.toUpperCase()} save: ${r.autoFail ? r.autoFail : describeD20(r)}${a.dc !== undefined ? ` vs DC ${a.dc}: ${ok ? 'Success' : 'Failure'}` : ''}.`, { actor: c.id, ability: a.ability, dc: a.dc ?? null, total: r.total, d20: r.d20, success: ok });
      },
      damage(a) {
        const c = get(a.target);
        let amount = a.amount, text = '';
        if (amount === undefined) { if (!a.dice) throw new Error('damage needs amount or dice.'); const r = roll(a.dice, { crit: a.crit }); amount = r.total; text = ` (${r.text})`; }
        if (text) emit('roll', `🎲 ${a.source ? a.source + ' ' : ''}damage${text} = ${amount}.`, { total: amount });
        applyDamage(c, [{ amount: Math.max(0, amount), type: a.damageType ? String(a.damageType).toLowerCase() : '' }], { crit: a.crit, source: a.source, nonlethal: a.nonlethal });
      },
      heal(a) {
        const c = get(a.target);
        let amount = a.amount;
        if (amount === undefined) { if (!a.dice) throw new Error('heal needs amount or dice.'); const r = roll(a.dice); amount = r.total; emit('roll', `🎲 Healing ${r.text} = ${amount}.`, { total: amount }); }
        heal(c, Math.max(0, amount));
      },
      tempHp(a) {
        const c = get(a.target);
        const n = Math.max(0, parseInt(a.amount) || 0);
        if (n > (c.tempHp || 0)) { c.tempHp = n; emit('tempHp', `${c.name} gains ${n} Temporary HP.`, { target: c.id, amount: n }); }
        else emit('info', `${c.name} keeps its current ${c.tempHp} Temporary HP (they don't stack).`, { target: c.id });
      },
      condition(a) {
        const c = get(a.target);
        const extra = { source: a.source || null };
        if (a.turns) Object.assign(extra, { turns: a.turns, tick: a.tick || 'end', of: a.of || c.id });
        if (a.condition === 'exhaustion') return H.exhaustion({ target: a.target, delta: a.on === false ? -1 : 1 });
        setCondition(c, a.condition, a.on !== false, extra);
        if (a.condition === 'unconscious' && a.on !== false && c.concentration) breakConcentration(c, 'unconscious');
      },
      exhaustion(a) {
        const c = get(a.target);
        const lvl = a.level !== undefined ? a.level : (c.exhaustion || 0) + (a.delta ?? 1);
        c.exhaustion = Math.max(0, Math.min(6, lvl));
        emit('exhaustion', `${c.name} Exhaustion level ${c.exhaustion}${c.exhaustion ? ` (d20 Tests -${2 * c.exhaustion}, Speed -${5 * c.exhaustion} ft)` : ''}.`, { target: c.id, level: c.exhaustion });
        if (c.exhaustion >= 6) die(c, 'Exhaustion level 6');
      },
      effect(a) {
        const c = get(a.target);
        const bad = Object.keys(a.mods || {}).filter(k => !EFFECT_MODS.includes(k));
        if (bad.length) throw new Error(`Unknown effect mod${bad.length > 1 ? 's' : ''}: ${bad.join(', ')}. Known: ${EFFECT_MODS.join(', ')}.`);
        c.effects = c.effects.filter(e => e.name !== a.name);
        const e = { name: a.name, mods: Object.assign({ name: a.name }, a.mods || {}), source: a.source || null, concentration: !!a.concentration };
        if (a.uses) e.uses = a.uses;
        if (a.turns) Object.assign(e, { turns: a.turns, tick: a.tick || 'end', of: a.of || c.id });
        c.effects.push(e);
        emit('effectAdded', `${c.name} gains ${a.name}.`, { target: c.id, name: a.name });
      },
      removeEffect(a) {
        const c = get(a.target);
        const n = c.effects.length; c.effects = c.effects.filter(e => e.name !== a.name);
        if (c.effects.length === n) throw new Error(`${c.name} has no effect "${a.name}".`);
        emit('effectEnded', `${a.name} ends on ${c.name}.`, { target: c.id, name: a.name });
      },
      concentrate(a) {
        const c = get(a.actor);
        if (c.concentration) breakConcentration(c, `starts concentrating on ${a.spell}`);
        c.concentration = { spell: a.spell };
        emit('concentrating', `${c.name} is concentrating on ${a.spell}.`, { actor: c.id, spell: a.spell });
      },
      endConcentration(a) { const c = get(a.actor); if (!c.concentration) throw new Error(`${c.name} isn't concentrating.`); breakConcentration(c, null); },
      spendSlot(a) {
        const c = get(a.actor); const s = c.slots && c.slots[a.level];
        if (!s || s.used >= s.max) throw new Error(`${c.name} has no level ${a.level} spell slots left.`);
        s.used += 1; emit('slotUsed', `${c.name} uses a level ${a.level} spell slot (${s.max - s.used}/${s.max} left).`, { actor: c.id, level: a.level });
      },
      useResource(a) {
        const c = get(a.actor); const r = c.resources[a.name];
        if (!r) throw new Error(`${c.name} has no resource "${a.name}". Resources: ${Object.keys(c.resources).join(', ') || '(none)'}`);
        const n = a.amount || 1;
        if (r.max - r.used < n) throw new Error(`${c.name} has no ${a.name} left.`);
        r.used += n; emit('resourceUsed', `${c.name} uses ${a.name} (${r.max - r.used}/${r.max} left).`, { actor: c.id, name: a.name });
      },
      startCombat(a) {
        // fled, surrendered (prisoners) and Away creatures never join a new combat
        const ids = (a.ids && a.ids.length ? a.ids : state.order.filter(id => !state.creatures[id].dead)).filter(id => { const x = get(id); return !x.gone && !x.away && !x.prisoner; });
        if (!ids.length) throw new Error('Nobody is in the scene.');
        const surprised = a.surprised || [];
        emit('combatStarted', '⚔️ Combat begins! Rolling Initiative.');
        ids.forEach(id => rollInitiative(get(id), surprised.includes(id)));
        const order = ids.slice().sort((x, y) => {
          const X = state.creatures[x], Y = state.creatures[y];
          return (Y.initiative - X.initiative) || (R.initiativeBonus(Y) - R.initiativeBonus(X)) || (X.kind === 'pc' ? -1 : Y.kind === 'pc' ? 1 : 0);
        });
        state.combat = { active: true, round: 1, turn: -1, order };
        emit('order', `Turn order: ${order.map(id => `${state.creatures[id].name} (${state.creatures[id].initiative})`).join(', ')}.`, { order });
        emit('roundStarted', '— Round 1 —', { round: 1 });
        state.combat.turn = -1;
        // first living creature
        for (let i = 0; i < order.length; i++) { const c = state.creatures[order[i]]; if (!c.dead) { state.combat.turn = i; startTurn(c); break; } }
        if (a.runAuto && fight.runAutos) fight.runAutos();
      },
      endCombat() {
        if (!state.combat.active) throw new Error('No combat is running.');
        const xp = state.combat.order.map(id => state.creatures[id]).filter(c => c && c.dead && c.side === 'enemy').reduce((s, c) => s + (c.xp || 0), 0);
        const pcs = Object.values(state.creatures).filter(c => c.kind === 'pc');
        state.combat = { active: false, round: 0, turn: -1, order: [] };
        Object.values(state.creatures).forEach(c => { c.turn = null; c.initiative = null; });
        // creatures that fled or surrendered leave the scene (prisoners are kept in the campaign's prisoner list)
        const left = state.order.filter(id => state.creatures[id] && state.creatures[id].gone);
        if (left.length) state.order = state.order.filter(id => !left.includes(id));
        const milestone = state.campaign && state.campaign.leveling !== 'xp';
        emit('combatEnded', `🏁 Combat ends.${xp && !milestone ? ` Defeated enemies are worth ${xp} XP${pcs.length > 1 ? ` (${Math.floor(xp / pcs.length)} each)` : ''}.` : ''}`, { xp });
      },
      shortRest(a) {
        if (!a.actor) return restParty(a, 'shortRest', 3600);
        const c = get(a.actor);
        if (state.combat.active) throw new Error("Can't rest during combat.");
        if (c.dead) throw new Error(`${c.name} is dead.`);
        if (a.hitDice !== undefined && a.hitDice !== '' && !/^\d+$/.test(String(a.hitDice))) throw new Error(`Hit Dice to spend must be a whole number (got "${a.hitDice}").`);
        let n = Math.max(0, parseInt(a.hitDice) || 0);
        const hd = c.hitDice;
        if (n && (!hd || hd.max - hd.used <= 0)) throw new Error(`${c.name} has no Hit Dice left.`);
        n = hd ? Math.min(n, hd.max - hd.used) : 0;
        emit('rest', `🏕️ ${c.name} takes a Short Rest (1 hour).`, { actor: c.id, kind: 'short' });
        if (n && c.hp >= c.maxHp) { emit('info', `${c.name} is at full HP and keeps their Hit Dice.`); n = 0; }
        for (let i = 0; i < n; i++) {
          if (c.hp >= c.maxHp) break;
          const pool = hd.pools ? (syncPools(hd) || []).find(p => p.used < p.max) : null;   // multiclass: the biggest die left
          const dieN = pool ? pool.die : hd.die;
          const r = rng.die(dieN); const gain = Math.max(1, r + R.abilityMod(c, 'con'));
          hd.used += 1; if (pool) pool.used += 1;
          emit('hitDie', `${c.name} spends a Hit Die: d${dieN}(${r}) ${fmt(R.abilityMod(c, 'con'))} = ${gain}.`, { actor: c.id, amount: gain });
          if (c.hp <= 0) { c.hp = 0; }
          heal(c, gain);
        }
        Object.entries(c.resources).forEach(([k, r]) => { if (r.recharge === 'short' && r.used) { r.used = 0; emit('recharged', `${k} recharges.`, { actor: c.id }); } if (r.recharge === 'shortOne' && r.used) { r.used -= 1; emit('recharged', `${k} regains one use.`, { actor: c.id }); } });
        if (c.pactSlots && c.slots) Object.values(c.slots).forEach(s => { s.used = 0; });
        else if (c.slots) Object.values(c.slots).forEach(s => { if (s.pact && s.used) s.used = Math.max(0, s.used - s.pact); });   // multiclass: the Pact slots among the others
        if (E.features && E.features.onRest) E.features.onRest(api, c, 'short');
        c.rests = (c.rests || 0) + 1;
        state.time += 3600;
      },
      longRest(a) {
        if (!a.actor) return restParty(a, 'longRest', 8 * 3600);
        const c = get(a.actor);
        if (state.combat.active) throw new Error("Can't rest during combat.");
        if (c.dead) throw new Error(`${c.name} is dead.`);
        if (c.lastLongRest !== undefined && !a.force && state.time - c.lastLongRest < 16 * 3600) throw new Error(`${c.name} finished a Long Rest ${Math.round((state.time - c.lastLongRest) / 3600)} hours ago; the next one can start 16 hours after the last ended.`);
        if (c.concentration) breakConcentration(c, 'a Long Rest');
        c.hp = c.maxHp; c.tempHp = 0; c.stable = false; c.deathSaves = { successes: 0, failures: 0 };
        if (c.hitDice) { c.hitDice.used = 0; (c.hitDice.pools || []).forEach(p => { p.used = 0; }); }
        if (c.slots) Object.values(c.slots).forEach(s => { s.used = 0; });
        Object.values(c.resources).forEach(r => { r.used = 0; });
        if (c.conditions.unconscious && c.conditions.unconscious.source === '0 HP') delete c.conditions.unconscious;
        delete c.conditions.prone; delete c.wakeAt;
        c.usage = {};
        if (c.exhaustion > 0) c.exhaustion -= 1;
        c.lastLongRest = state.time + 8 * 3600;
        if (E.features && E.features.onRest) E.features.onRest(api, c, 'long');
        c.rests = (c.rests || 0) + 1;
        emit('rest', `⛺ ${c.name} finishes a Long Rest: HP ${c.hp}/${c.maxHp}, Hit Dice and spell slots restored${c.exhaustion ? `, Exhaustion now ${c.exhaustion}` : ''}.`, { actor: c.id, kind: 'long' });
        state.time += 8 * 3600;
      }
    };

    // Extensions (module.js) add action handlers and after-action hooks that share this game's internals.
    const afterHooks = [], roundHooks = [];
    let tacticsPolicy = null;
    // Turn-by-turn fights (attack, cast, nextTurn, Auto turns...) are not part of the app: fights are played on the sheet's
    // 🎲 Play screen. engine/dev/fight.js adds them back for the tests that prove class rules through an engine fight.
    let fight = {};
    const api = {
      get state() { return state; }, emit, get, roll, d20, describeD20, H, applyDamage, heal, setCondition, addCreature,
      runAutos: () => fight.runAutos && fight.runAutos(), validate: a => validate(a), nextTurn: () => fight.nextTurn && fight.nextTurn(), current, sideAlive, die, rng, pending: () => events,
      consumeUses, breakConcentration, startTurn, tick, round: n => roundHooks.forEach(f => f(n)), get tacticsPolicy() { return tacticsPolicy; }
    };
    (E.extensions || []).forEach(ext => { const x = ext(api) || {}; Object.assign(H, x.handlers || {}); if (x.after) afterHooks.push(x.after); if (x.round) roundHooks.push(x.round); if (x.fight) fight = x.fight; });

    function insertIntoOrder(c) {
      const cb = state.combat;
      let i = cb.order.findIndex(id => state.creatures[id].initiative < c.initiative);
      if (i < 0) i = cb.order.length;
      cb.order.splice(i, 0, c.id);
      if (i <= cb.turn) cb.turn += 1;
    }

    function validate(a) {
      if (!a || typeof a !== 'object') throw new Error('An action must be an object with a "type".');
      const spec = ACTIONS[a.type];
      if (!spec) throw new Error(`Unknown action type "${a.type}". Types: ${Object.keys(ACTIONS).join(', ')}`);
      Object.entries(spec.fields).forEach(([k, [t, req]]) => {
        if (req && (a[k] === undefined || a[k] === null || a[k] === '')) throw new Error(`"${a.type}" needs "${k}".`);
      });
    }

    // The one way to change the game.
    function dispatch(action) {
      const snapshot = clone(state), rngBefore = rng.getState();
      events = [];
      try {
        validate(action);
        if (fight.prepare) action = fight.prepare(action);
        if ((action.type === 'addCharacter' || action.type === 'syncCharacter') && action.character) {
          // keep only character data: the sheet's log and its own combat would bloat every save
          action = Object.assign({}, action, { character: Object.assign({}, action.character) });
          SHEET_ONLY.forEach(k => delete action.character[k]);
        }
        if (H[action.type]) H[action.type](action);
        else if (ACTIONS[action.type] && ACTIONS[action.type].system && H.__system) H.__system(action);
        else throw new Error(`No handler for "${action.type}".`);
        afterHooks.forEach(f => f(action));
        expireByTime();
        state.rng = rng.getState();
        state.history.push(clone(action));
        if (state.history.length > maxHistory) { const cut = state.history.length - maxHistory; state.history.splice(0, cut); state.historyTrimmed = (state.historyTrimmed || 0) + cut; }
        undoStack.push({ state: snapshot, rng: rngBefore });
        if (undoStack.length > 50) undoStack.shift();
        state.log.push(...events);
        if (state.log.length > maxLog) state.log.splice(0, state.log.length - maxLog);
        const out = { ok: true, events };
        listeners.forEach(fn => { try { fn(out, action); } catch (e) { console.error(e); } });
        return out;
      } catch (err) {
        state = snapshot; rng.setState(rngBefore);
        return { ok: false, error: err.message, events: [] };
      }
    }

    // A short plain-text picture of the scene (for an LLM prompt or a status bar).
    function summary() {
      const cb = state.combat;
      const lines = [];
      lines.push(cb.active ? `Combat: round ${cb.round}, ${current() ? current().name + "'s turn" : ''}.` : 'Not in combat.');
      const ids = cb.active ? cb.order.concat(state.order.filter(id => !cb.order.includes(id))) : state.order;
      ids.forEach(id => {
        const c = state.creatures[id];
        const conds = Object.keys(c.conditions).concat(c.exhaustion ? [`exhaustion ${c.exhaustion}`] : [], c.effects.map(e => e.name));
        lines.push(`- ${c.id}: ${c.name} [${c.side}${c.kind === 'pc' ? `, ${controlOf(c)}` : ''}] HP ${c.hp}/${c.maxHp}${c.tempHp ? `+${c.tempHp}` : ''} AC ${R.acOf(c)}${c.dead ? ' DEAD' : c.hp <= 0 ? (c.stable ? ' STABLE' : ' DYING') : ''}${conds.length ? ` (${conds.join(', ')})` : ''}${c.concentration ? ` concentrating on ${c.concentration.spell}` : ''}${cb.active && c.initiative !== null ? ` init ${c.initiative}` : ''}; attacks: ${(c.attacks || []).map(x => `${x.name} ${fmt(x.toHit)}`).join(', ') || '-'}`);
      });
      const flags = Object.entries(state.flags || {});
      if (flags.length) lines.push('Flags: ' + flags.map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', '));
      return lines.join('\n');
    }


    // What conditions stop this creature from doing right now, plus what's left of its turn.
    function restrictionsOf(id) {
      const c = get(id); const rs = R.restrictions(c);
      if (state.combat.active && c.turn) {
        if (!c.turn.action && !rs.blocked.action) rs.blocked.action = 'already used its action';
        if (!c.turn.bonus && !rs.blocked.bonus) rs.blocked.bonus = 'already used its Bonus Action';
        if (!c.turn.reaction && !rs.blocked.reaction) rs.blocked.reaction = 'already used its Reaction';
        rs.movementLeft = c.turn.movement; rs.attacksLeft = c.turn.attacksLeft || 0;
      }
      return rs;
    }

    return {
      dispatch,
      // Run a list of actions; stops at the first failure.
      dispatchAll(list) { const all = []; for (const a of list) { const r = dispatch(a); all.push(r); if (!r.ok) break; } return all; },
      getState: () => clone(state),
      toJSON: () => JSON.stringify(state),           // fast save without an extra copy
      view: () => state,                              // live state for drawing a screen: read only, never change it
      // Undo the last action. Returns false when nothing is left in memory (use SRDEngine.undo then).
      undo() { const u = undoStack.pop(); if (!u) return false; state = u.state; rng.setState(u.rng); state.rng = u.rng; return true; },
      getCreature: id => clone(get(id)),
      creatures: () => state.order.map(id => clone(state.creatures[id])),
      current: () => (current() ? clone(current()) : null),
      party: () => state.order.map(id => state.creatures[id]).filter(c => c.kind === 'pc').map(c => clone(c)),
      summary, restrictions: restrictionsOf,
      // fn(creature, ctx) => [actions] | null. Pass null to go back to the default tactics.
      setTacticsPolicy(fn) { tacticsPolicy = typeof fn === 'function' ? fn : null; },
      context() { return E.moduleContext ? E.moduleContext(this) : null; },
      log: () => state.log.slice(),
      on(fn) { listeners.push(fn); return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); }; },
      // Replays the saved action history from the seed (used to verify a save, or to undo).
      replay(n = state.history.length) { const g = createGame({ seed: state.seed }); state.history.slice(0, n).forEach(a => g.dispatch(a)); return g; }
    };
  }

  // Undo = rebuild without the last action.
  // After a reload undo replays the history from the seed; a trimmed history (tidyUp, a save turned into Free play)
  // cannot be replayed, so the game is returned as it is (replaying it would start from an empty table).
  // A history with an action this engine no longer has (an old save's engine-fight attack, advance or cast) can't be replayed either.
  function undo(game) { if (game.undo && game.undo()) return game; const s = game.getState(); if (s.historyTrimmed || s.history.some(a => !ACTIONS[a.type])) return game; return game.replay(Math.max(0, s.history.length - 1)); }

  Object.assign(E, {
    VERSION: '0.2.0', MAX_PARTY, ACTIONS, toolSchemas, createGame, undo, characterPatch, trackerKey, controlOf,
    makeCreature, rulesMaxHp, hitDicePools, sheetReplaced, creatureFromMonster, creatureFromCharacter, lookupMonster, monsterToEnemy, findMonsters
  });
})(typeof window !== 'undefined' ? window : globalThis);
