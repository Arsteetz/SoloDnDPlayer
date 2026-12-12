// =====================================================================
// FEATURES: feats, class features (levels 1-20), SRD subclasses and
// species traits, each declaring what it changes. Shared by the
// character sheet (js/features-ui.js) and the engine (core.js hooks).
//
// Rules from the System Reference Document 5.2.1 (CC-BY-4.0), summarized.
// Defines only SRDEngine.features and reads no other globals, so it can
// load anywhere after engine/rules.js.
//
// HOW A FEATURE IS DESCRIBED
//   { name, level, text,                      // summary shown on the sheet
//     uses, recharge, pool, roll, heals,      // resource (same "specs" as js/data.js)
//     act: 'action'|'bonus'|'reaction'|'free'|'magic',   // how it's used (button)
//     toggle: {endsOn, fx:[...]},             // switch on/off; fx apply while on
//     fx: [...],                              // always-on effects (passive)
//     use: {...},                             // what pressing the button does
//     hook: 'sneakAttack',                    // programmed trigger (HOOKS below, or code a pack added with addHooks)
//     choices: [{name, text, fx, hook}],      // pick one at Sync (saved in choices)
//     distinct: 'Variable Trait',             // features with the same word each need a different pick from their choices
//     pick: {key, count},                     // pick several of its options at Sync (choices[key] = [names])
//     rider: {...},                           // extra damage / save / condition on a hit (RIDERS below)
//     spells: {3: ['Bless'], 5: [...]} }      // always-prepared spells by the level they arrive
//   On a feat, a species trait, a class feature or a chosen option, spells are put on the Spells page at Sync (js/features-ui.js
//   grantSpells): each once per Long Rest without a slot, unless spellsFree: false (your slots only), spellsCard: true (the
//   feature's own card counts the casts; spellCost: { name: uses } when one takes more than 1), spellsShare: 'label' (one cast
//   per Long Rest among them, never a slot), spellsAtWill: [names] or spellsNeedSlot: true (once you have slots of that level).
//   spellPick: [{ count, level, lists, schools, names, from }] asks which spell(s), from a character level on; spellAbility: the
//   ability when the character has none.
//
// RIDERS. rider: { dice, type, once: 'turn', whenOn, melee, ranged, unarmed, monk, flurry, spell, vs,
//                  cost: {res, n}, save: {abil, dc}, half, cond: [..], turns, effect: {name, mods, turns}, push, log }
//   A rider with no cost applies by itself. A rider with a cost is armed with its button (use: {arm: true})
//   and spends the cost on the next hit that qualifies; Auto characters use it on their own.
//   dc: 'spell' | 'weapon' (8 + the attack's ability + PB) | an ability | 'str|dex' (the better one).
//
// EFFECTS (fx). Numbers are specs: 2, {1:2, 9:3}, 'pb', 'level', 'chaMod', 'halfUp'...
//   Any effect can have whenOn: 'Rage' (or a list): it only counts while that switch is on.
//   adv {target}         Advantage: check_str, save_dex, attack_str, attack_spell, initiative,
//                        skill_athletics, death, save_vs_charmed (also "unless":"incapacitated"); save_vs_ takes charmed,
//                        frightened, poisoned, prone, unconscious, spell or concentration
//   ac {value, when}     AC bonus (when: 'armor' | 'noArmor')
//   acBase {add, shield} Unarmored AC = 10 + listed ability mods (shield allowed?)
//   speed {value, when}  init {value}   save {target:'all'|abil, value}   saveProf {target:[...]}
//   resist / immune {value:[damage types]}   condImmune {value:[conditions]}
//   attacks {value}      attacks per Attack action      critRange {value}
//   hp {value}           extra Max HP (spec, e.g. 'level')
//   toHit {target, value}   dmgBonus {target, value}   spellDC {value}
//   passiveBuff {target:'skill_x', mod}   jack   reliable   evasion   gwf   attackersAdv   noAdvAgainst
//   abil {target, value, max}  (items and effects: applied here; class features and feats: the creator puts them in the scores)
//   keepConcentration    taking damage never breaks your Concentration
//   spellAtk {value}     ignoreResist {value:[damage types]}: your damage of these types ignores Resistance
//   optionOf: 'Channel Divinity' (cd: true is the same): this feature is an option of that one's button and spends its use.
//   alsoOn: 'Second Wind' (or a list): when that feature is used, this one is offered too.
//   A chosen option's act/use/uses/recharge/training/fx count as the feature's.
// =====================================================================
(function (root) {
  const E = root.SRDEngine = root.SRDEngine || {};
  const F = E.features = E.features || {};
  const ABILS = ['str', 'dex', 'con', 'int', 'wis', 'cha'];
  const mod = s => Math.floor(((parseInt(s) || 10) - 10) / 2);
  const pbFor = l => 2 + Math.floor((Math.max(1, Math.min(20, l || 1)) - 1) / 4);
  const clone = o => JSON.parse(JSON.stringify(o));

  // ------------------------------------------------------------------
  // NUMBER SPECS
  // ------------------------------------------------------------------
  // ctx: { level, pb, mods:{str..} }
  function scale(spec, ctx) {
    if (spec === null || spec === undefined || spec === '') return 0;
    if (typeof spec === 'number') return spec;
    const level = ctx.level || 1;
    if (typeof spec === 'object') {
      let v = 0;
      Object.keys(spec).map(Number).sort((a, b) => a - b).forEach(k => { if (level >= k) v = spec[k]; });
      return typeof v === 'string' ? scale(v, ctx) : v;
    }
    const s = String(spec).trim();
    if (/^-?\d+$/.test(s)) return parseInt(s);
    if (s === 'level') return level;
    if (s === 'pb') return ctx.pb || pbFor(level);
    if (s === 'halfUp') return Math.ceil(level / 2);
    if (s === 'halfDown') return Math.floor(level / 2);
    let m = s.match(/^(str|dex|con|int|wis|cha)Mod$/);
    if (m) return Math.max(1, (ctx.mods || {})[m[1]] || 0);
    m = s.match(/^(str|dex|con|int|wis|cha)Raw$/);
    if (m) return (ctx.mods || {})[m[1]] || 0;
    m = s.match(/^(\d+)\s*\*\s*level$/);
    if (m) return parseInt(m[1]) * level;
    return 0;
  }
  // Dice templates: 'HALFUPd6', '1d10+LEVEL', {1:'1d6', 5:'1d8'}, 'PB', 'WIS'
  function dice(t, ctx) {
    if (!t) return '';
    if (typeof t === 'object') { let v = ''; Object.keys(t).map(Number).sort((a, b) => a - b).forEach(k => { if ((ctx.level || 1) >= k) v = t[k]; }); t = v; }
    const ma = ctx.ma || '1d6';
    return String(t).replace(/HALFUP/g, Math.ceil((ctx.level || 1) / 2)).replace(/HALFDOWN/g, Math.floor((ctx.level || 1) / 2)).replace(/LEVEL/g, ctx.level || 1).replace(/PB/g, ctx.pb || pbFor(ctx.level))
      .replace(/(\d+)\*MA\b/g, (_, n) => `${n}${ma.slice(ma.indexOf('d'))}`).replace(/\bMA\b/g, ma)
      .replace(/(^|[^A-Za-z])(STR|DEX|CON|INT|WIS|CHA)(?=d\d|[^A-Za-z]|$)/g, (_, pre, a) => pre + Math.max(1, (ctx.mods || {})[a.toLowerCase()] || 0))
      .replace(/\b(\d+)\*(\d+)\b(?!d)/g, (_, a, b) => String(a * b))   // "5*LEVEL" -> "30"
      .replace(/\+-/g, '-');
  }
  // The highest total a dice expression can give ("3d8+5" -> 29): Supreme Healing and the like.
  function diceMax(expr) {
    let n = 0;
    String(expr || '').replace(/\s+/g, '').replace(/([+-]?)(\d*)d(\d+)|([+-]?)(\d+)/g, (m, sg, c, s, sg2, k) => { n += s ? (sg === '-' ? -1 : 1) * (parseInt(c) || 1) * parseInt(s) : (sg2 === '-' ? -1 : 1) * parseInt(k); return ''; });
    return n;
  }

  // ------------------------------------------------------------------
  // WEAPONS (SRD 5.2.1 weapon table: damage, properties, mastery)
  // ------------------------------------------------------------------
  // props: F finesse, L light, H heavy, 2 two-handed, V versatile (die), T thrown, R reach, A ammunition, LD loading
  const W = (dice, type, props, mastery, cat, range) => ({ dice, type, props: props ? props.split(' ') : [], mastery, cat, range: range || 'melee' });
  const WEAPONS = {
    'Club': W('1d4', 'Bludgeoning', 'L', 'Slow', 'simple'),
    'Dagger': W('1d4', 'Piercing', 'F L T', 'Nick', 'simple'),
    'Greatclub': W('1d8', 'Bludgeoning', '2', 'Push', 'simple'),
    'Handaxe': W('1d6', 'Slashing', 'L T', 'Vex', 'simple'),
    'Javelin': W('1d6', 'Piercing', 'T', 'Slow', 'simple'),
    'Light Hammer': W('1d4', 'Bludgeoning', 'L T', 'Nick', 'simple'),
    'Mace': W('1d6', 'Bludgeoning', '', 'Sap', 'simple'),
    'Quarterstaff': W('1d6', 'Bludgeoning', 'V:1d8', 'Topple', 'simple'),
    'Sickle': W('1d4', 'Slashing', 'L', 'Nick', 'simple'),
    'Spear': W('1d6', 'Piercing', 'T V:1d8', 'Sap', 'simple'),
    'Dart': W('1d4', 'Piercing', 'F T', 'Vex', 'simple', 'ranged'),
    'Light Crossbow': W('1d8', 'Piercing', 'A LD 2', 'Slow', 'simple', 'ranged'),
    'Shortbow': W('1d6', 'Piercing', 'A 2', 'Vex', 'simple', 'ranged'),
    'Sling': W('1d4', 'Bludgeoning', 'A', 'Slow', 'simple', 'ranged'),
    'Battleaxe': W('1d8', 'Slashing', 'V:1d10', 'Topple', 'martial'),
    'Flail': W('1d8', 'Bludgeoning', '', 'Sap', 'martial'),
    'Glaive': W('1d10', 'Slashing', 'H R 2', 'Graze', 'martial'),
    'Greataxe': W('1d12', 'Slashing', 'H 2', 'Cleave', 'martial'),
    'Greatsword': W('2d6', 'Slashing', 'H 2', 'Graze', 'martial'),
    'Halberd': W('1d10', 'Slashing', 'H R 2', 'Cleave', 'martial'),
    'Lance': W('1d10', 'Piercing', 'H R', 'Topple', 'martial'),
    'Longsword': W('1d8', 'Slashing', 'V:1d10', 'Sap', 'martial'),
    'Maul': W('2d6', 'Bludgeoning', 'H 2', 'Topple', 'martial'),
    'Morningstar': W('1d8', 'Piercing', '', 'Sap', 'martial'),
    'Pike': W('1d10', 'Piercing', 'H R 2', 'Push', 'martial'),
    'Rapier': W('1d8', 'Piercing', 'F', 'Vex', 'martial'),
    'Scimitar': W('1d6', 'Slashing', 'F L', 'Nick', 'martial'),
    'Shortsword': W('1d6', 'Piercing', 'F L', 'Vex', 'martial'),
    'Trident': W('1d8', 'Piercing', 'T V:1d10', 'Topple', 'martial'),
    'Warhammer': W('1d8', 'Bludgeoning', 'V:1d10', 'Push', 'martial'),
    'War Pick': W('1d8', 'Piercing', 'V:1d10', 'Sap', 'martial'),
    'Whip': W('1d4', 'Slashing', 'F R', 'Slow', 'martial'),
    'Blowgun': W('1', 'Piercing', 'A LD', 'Vex', 'martial', 'ranged'),
    'Hand Crossbow': W('1d6', 'Piercing', 'A L LD', 'Vex', 'martial', 'ranged'),
    'Heavy Crossbow': W('1d10', 'Piercing', 'A H LD 2', 'Push', 'martial', 'ranged'),
    'Longbow': W('1d8', 'Piercing', 'A H 2', 'Slow', 'martial', 'ranged'),
    'Musket': W('1d12', 'Piercing', 'A LD 2', 'Slow', 'martial', 'ranged'),
    'Pistol': W('1d10', 'Piercing', 'A LD', 'Vex', 'martial', 'ranged'),
    'Unarmed Strike': W('1', 'Bludgeoning', '', null, 'unarmed'),
    // PHB 2024 "Improvised Weapons": an object wielded as a weapon (a sheet weapon named "Improvised ..."): 1d4, no Proficiency
    // Bonus (Tavern Brawler gives it), thrown 20/60. weaponProfile also treats a melee weapon without Thrown, thrown, as one.
    'Improvised Weapon': W('1d4', 'Bludgeoning', 'T', null, 'improvised')
  };
  // Firearms are optional in most campaigns: offered for Weapon Mastery only when you carry one
  WEAPONS.Musket.firearm = WEAPONS.Pistol.firearm = true;
  const MASTERY_TEXT = {
    Cleave: 'On a melee hit, make one more attack (no ability bonus to damage) against a second creature within 5 ft of the first (once per turn).',
    Graze: 'On a miss, the target still takes damage equal to your ability modifier.',
    Nick: 'The extra Light-weapon attack is part of the Attack action instead of a Bonus Action (once per turn).',
    Push: 'On a hit, push a Large or smaller target up to 10 ft away.',
    Sap: 'On a hit, the target has Disadvantage on its next attack roll before your next turn.',
    Slow: 'On a hit that deals damage, the target\'s Speed drops by 10 ft until your next turn.',
    Topple: 'On a hit, the target makes a CON save (DC 8 + ability mod + PB) or falls Prone.',
    Vex: 'On a hit that deals damage, you have Advantage on your next attack roll against that target before the end of your next turn.'
  };
  // Finds the SRD weapon for a sheet weapon name ("+1 Longsword", "longbow (silvered)").
  function weaponInfo(name) {
    const n = String(name || '').toLowerCase();
    if (/\bimprovised\b/.test(n)) return Object.assign({ name: 'Improvised Weapon' }, WEAPONS['Improvised Weapon']);
    let best = null;
    Object.keys(WEAPONS).forEach(k => { if (n.includes(k.toLowerCase()) && (!best || k.length > best.length)) best = k; });
    if (!best && /unarmed|fist|punch|kick/.test(n)) best = 'Unarmed Strike';
    return best ? Object.assign({ name: best }, WEAPONS[best]) : null;
  }
  const hasProp = (wi, p) => !!wi && wi.props.some(x => x === p || x.startsWith(p + ':'));

  // ------------------------------------------------------------------
  // FEATS (all SRD 5.2.1 feats)
  // ------------------------------------------------------------------
  // asi: ability increase that comes with the feat. choose: what the player picks.
  const FEATS = {
    // Origin
    'Alert': { cat: 'origin', text: 'Add your Proficiency Bonus to Initiative. After rolling Initiative you can swap Initiative with a willing ally.', fx: [{ type: 'init', value: 'pb' }] },
    'Magic Initiate': { cat: 'origin', repeatable: true, text: 'Learn two cantrips and one level 1 spell from the Cleric, Druid or Wizard list. Cast the spell once per Long Rest without a slot.', choose: { list: ['Cleric', 'Druid', 'Wizard'] }, spellsCard: true, uses: 1, recharge: 'long', act: 'magic' },
    'Savage Attacker': { cat: 'origin', text: 'Once per turn when you hit with a weapon, roll its damage dice twice and use the higher roll. Applied automatically.', hook: 'savageAttacker' },
    'Skilled': { cat: 'origin', repeatable: true, text: 'Gain proficiency in any three skills or tools.', choose: { skills: 3 } },
    // General
    'Ability Score Improvement': { cat: 'general', level: 4, repeatable: true, text: '+2 to one ability score or +1 to two (max 20).', asi: { any: true, amount: 2, split: true, max: 20 } },
    'Grappler': { cat: 'general', level: 4, prereq: { any: { str: 13, dex: 13 } }, text: '+1 STR or DEX. Advantage on attacks against a creature you are grappling. Unarmed hit can damage and grapple once per turn.', asi: { options: ['str', 'dex'], amount: 1, max: 20 }, hook: 'grappler' },
    // Fighting Style (need the Fighting Style feature)
    'Archery': { cat: 'fightingStyle', text: '+2 to attack rolls with Ranged weapons. Applied automatically.', fx: [{ type: 'toHit', target: 'ranged', value: 2 }] },
    'Defense': { cat: 'fightingStyle', text: '+1 AC while wearing armor. Applied automatically.', fx: [{ type: 'ac', value: 1, when: 'armor' }] },
    'Great Weapon Fighting': { cat: 'fightingStyle', text: 'Treat 1s and 2s on damage dice as 3s with a two-handed or versatile melee weapon held in two hands. Applied automatically.', fx: [{ type: 'gwf' }] },
    'Two-Weapon Fighting': { cat: 'fightingStyle', text: 'Add your ability modifier to the damage of the extra attack from a Light weapon.', fx: [{ type: 'twf' }] },
    // Epic Boons (level 19+)
    'Boon of Combat Prowess': { cat: 'epic', level: 19, text: '+1 to one ability (max 30). Peerless Aim: once per turn, turn a miss into a hit. Applied automatically.', asi: { any: true, amount: 1, max: 30 }, hook: 'peerlessAim' },
    'Boon of Dimensional Travel': { cat: 'epic', level: 19, text: '+1 to one ability (max 30). After the Attack or Magic action, teleport up to 30 ft.', asi: { any: true, amount: 1, max: 30 } },
    'Boon of Fate': { cat: 'epic', level: 19, text: '+1 to one ability (max 30). Improve Fate: add or subtract 2d4 to a d20 Test you or a nearby creature makes (recharges on Initiative or a rest).', asi: { any: true, amount: 1, max: 30 }, uses: 1, recharge: 'short', hook: 'improveFate' },
    'Boon of Irresistible Offense': { cat: 'epic', level: 19, text: '+1 STR or DEX (max 30). Your Bludgeoning, Piercing and Slashing damage ignores Resistance. On a natural 20, deal extra damage equal to the raised score. Applied automatically.', asi: { options: ['str', 'dex'], amount: 1, max: 30 }, hook: 'irresistible' },
    'Boon of Spell Recall': { cat: 'epic', level: 19, prereq: { caster: true }, text: '+1 INT, WIS or CHA (max 30). When you cast with a level 1-4 slot, roll 1d4: if it equals the slot level, the slot isn\'t spent. Applied automatically.', asi: { options: ['int', 'wis', 'cha'], amount: 1, max: 30 }, hook: 'spellRecall' },
    'Boon of the Night Spirit': { cat: 'epic', level: 19, text: '+1 to one ability (max 30). In Dim Light or Darkness: Bonus Action to become Invisible; Resistance to all damage except Psychic and Radiant.', asi: { any: true, amount: 1, max: 30 }, act: 'bonus', toggle: { endsOn: 'combat', fx: [{ type: 'resist', value: ['acid', 'bludgeoning', 'cold', 'fire', 'force', 'lightning', 'necrotic', 'piercing', 'poison', 'slashing', 'thunder'] }] } },
    'Boon of Truesight': { cat: 'epic', level: 19, text: '+1 to one ability (max 30). Truesight 60 ft.', asi: { any: true, amount: 1, max: 30 }, fx: [{ type: 'sense', value: 'Truesight 60ft' }] }
  };
  // Class-only Fighting Style options (not feats).
  const CLASS_STYLES = {
    'Blessed Warrior': { cls: 'Paladin', text: 'Learn two Cleric cantrips (CHA is your spellcasting ability for them).', spellPick: [{ count: 2, level: 0, lists: ['Cleric'] }], spellAbility: 'cha' },
    'Druidic Warrior': { cls: 'Ranger', text: 'Learn two Druid cantrips (WIS is your spellcasting ability for them).', spellPick: [{ count: 2, level: 0, lists: ['Druid'] }], spellAbility: 'wis' }
  };

  // ------------------------------------------------------------------
  // SPECIES TRAITS (adds effects to js/data.js SPECIES; trackers stay there)
  // ------------------------------------------------------------------
  const DRAGON_TYPES = { Black: 'acid', Blue: 'lightning', Brass: 'fire', Bronze: 'lightning', Copper: 'acid', Gold: 'fire', Green: 'poison', Red: 'fire', Silver: 'cold', White: 'cold' };
  const SPECIES = {
    Dragonborn: [
      { name: 'Draconic Ancestry', text: 'Your dragon type sets your Breath Weapon damage and your Resistance.', choices: Object.keys(DRAGON_TYPES).map(k => ({ name: k, text: `${DRAGON_TYPES[k][0].toUpperCase() + DRAGON_TYPES[k].slice(1)} damage and Resistance.`, fx: [{ type: 'resist', value: [DRAGON_TYPES[k]] }], dmgType: DRAGON_TYPES[k] })) },
      { name: 'Breath Weapon', uses: 'pb', recharge: 'long', act: 'attack', roll: { 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' }, text: 'Replace one attack: 15 ft cone or 30 ft line, DEX save (DC 8 + CON + PB), half on a success.', use: { save: { abil: 'dex', dc: 'con', half: true }, damage: { dice: { 1: '1d10', 5: '2d10', 11: '3d10', 17: '4d10' }, type: 'ancestry' }, area: true } },
      { name: 'Draconic Flight', level: 5, uses: 1, recharge: 'long', act: 'bonus', text: 'Fly Speed equal to your Speed for 10 minutes.', toggle: { endsOn: 'combat', fx: [{ type: 'sense', value: 'Flying' }] } }
    ],
    Dwarf: [
      { name: 'Dwarven Resilience', text: 'Resistance to Poison damage; Advantage on saves to avoid or end Poisoned. Applied automatically.', fx: [{ type: 'resist', value: ['poison'] }, { type: 'adv', target: 'save_vs_poisoned' }] },
      { name: 'Dwarven Toughness', text: '+1 Max HP per level. Applied automatically.' }
    ],
    Elf: [
      { name: 'Elven Lineage', text: 'Drow, High Elf or Wood Elf: cantrip at level 1, spells at levels 3 and 5.', choices: [
        { name: 'Drow', text: 'Darkvision 120 ft, Dancing Lights; Faerie Fire (3), Darkness (5).', fx: [{ type: 'sense', value: 'Darkvision 120ft' }] },
        { name: 'High Elf', text: 'Prestidigitation; Detect Magic (3), Misty Step (5).' },
        { name: 'Wood Elf', text: 'Speed 35 ft, Druidcraft; Longstrider (3), Pass without Trace (5).', fx: [{ type: 'speed', value: 5 }] }] },
      { name: 'Fey Ancestry', text: 'Advantage on saves to avoid or end Charmed. Applied automatically.', fx: [{ type: 'adv', target: 'save_vs_charmed' }] },
      { name: 'Trance', text: 'No sleep needed; a Long Rest takes 4 hours of trance.' }
    ],
    Gnome: [
      { name: 'Gnomish Cunning', text: 'Advantage on INT, WIS and CHA saves. Applied automatically.', fx: [{ type: 'adv', target: 'save_int' }, { type: 'adv', target: 'save_wis' }, { type: 'adv', target: 'save_cha' }] },
      { name: 'Gnomish Lineage', text: 'Forest Gnome (Minor Illusion, Speak with Animals) or Rock Gnome (Mending, Prestidigitation, clockwork devices).', choices: [{ name: 'Forest Gnome', text: 'Minor Illusion; Speak with Animals PB times per Long Rest.', uses: 'pb', recharge: 'long' }, { name: 'Rock Gnome', text: 'Mending and Prestidigitation; tiny clockwork devices.' }] }
    ],
    Goliath: [
      { name: 'Giant Ancestry', uses: 'pb', recharge: 'long', text: 'Your giant boon, PB times per Long Rest.', choices: [
        { name: "Cloud's Jaunt", text: 'Bonus Action: teleport up to 30 ft.', act: 'bonus', use: { teleport: 30 } },
        { name: "Fire's Burn", text: 'On a hit, +1d10 Fire damage. Used automatically on your first hit each turn.', hook: 'firesBurn' },
        { name: "Frost's Chill", text: 'On a hit, +1d6 Cold damage and the target\'s Speed -10 ft. Used automatically.', hook: 'frostsChill' },
        { name: "Hill's Tumble", text: 'On a hit against a Large or smaller creature, knock it Prone. Used automatically.', hook: 'hillsTumble' },
        { name: "Stone's Endurance", text: 'Reaction when you take damage: reduce it by 1d12 + CON. Used automatically on big hits.', hook: 'stonesEndurance' },
        { name: "Storm's Thunder", text: 'Reaction when a creature within 60 ft damages you: 1d8 Thunder damage to it. Used automatically.', hook: 'stormsThunder' }] },
      { name: 'Large Form', level: 5, uses: 1, recharge: 'long', act: 'bonus', text: 'Become Large for 10 minutes: Advantage on STR checks, +10 ft Speed.', toggle: { endsOn: 'combat', fx: [{ type: 'adv', target: 'check_str' }, { type: 'speed', value: 10 }] } },
      { name: 'Powerful Build', text: 'Advantage on checks to end Grappled; count as one size larger for carrying.', fx: [{ type: 'adv', target: 'escape' }] }
    ],
    Halfling: [
      { name: 'Brave', text: 'Advantage on saves to avoid or end Frightened. Applied automatically.', fx: [{ type: 'adv', target: 'save_vs_frightened' }] },
      { name: 'Luck', text: 'When you roll a 1 on a d20 Test, reroll it and use the new roll. Applied automatically.', hook: 'halflingLuck' },
      { name: 'Halfling Nimbleness', text: 'Move through the space of larger creatures.' },
      { name: 'Naturally Stealthy', text: 'Hide behind a creature at least one size larger.' }
    ],
    Human: [
      { name: 'Resourceful', text: 'Heroic Inspiration after each Long Rest.' },
      { name: 'Versatile', text: 'An Origin feat of your choice.', originFeat: true }
    ],
    Orc: [
      { name: 'Adrenaline Rush', uses: 'pb', recharge: 'short', text: 'Bonus Action Dash and gain Temp HP equal to your PB.', use: { tempHp: 'PB', action: 'dash' }, act: 'bonus' },
      { name: 'Relentless Endurance', text: 'When reduced to 0 HP but not killed, drop to 1 HP instead (1/Long Rest). Used automatically.', hook: 'relentlessEndurance', uses: 1, recharge: 'long' }
    ],
    Tiefling: [
      { name: 'Fiendish Legacy', text: 'Abyssal, Chthonic or Infernal: a Resistance, a cantrip, and spells at levels 3 and 5.', choices: [
        { name: 'Abyssal', text: 'Resistance to Poison; Poison Spray; Ray of Sickness (3), Hold Person (5).', fx: [{ type: 'resist', value: ['poison'] }] },
        { name: 'Chthonic', text: 'Resistance to Necrotic; Chill Touch; False Life (3), Ray of Enfeeblement (5).', fx: [{ type: 'resist', value: ['necrotic'] }] },
        { name: 'Infernal', text: 'Resistance to Fire; Fire Bolt; Hellish Rebuke (3), Darkness (5).', fx: [{ type: 'resist', value: ['fire'] }] }] },
      { name: 'Otherworldly Presence', text: 'You know Thaumaturgy.', spells: { 1: ['Thaumaturgy'] } }
    ]
  };

  // ------------------------------------------------------------------
  // CLASS FEATURES, LEVELS 1-20
  // ------------------------------------------------------------------
  // Ability Score Improvement, Epic Boon and "Subclass" levels are handled by the sheet's
  // level-up (feat picker), so they are not listed here.
  const RAGE_DMG = { 1: 2, 9: 3, 16: 4 };
  const MA_DIE = { 1: '1d6', 5: '1d8', 11: '1d10', 17: '1d12' };
  const BPS = ['bludgeoning', 'piercing', 'slashing'];
  const CLASSES = {
    Barbarian: [
      { name: 'Rage', level: 1, uses: { 1: 2, 3: 3, 6: 4, 12: 5, 17: 6 }, recharge: 'shortOne', act: 'bonus', endsOn: 'combat', noHeavyArmor: true,
        text: 'Bonus Action (no Heavy armor): Resistance to Bludgeoning, Piercing and Slashing; Advantage on STR checks and saves; +Rage Damage on STR attacks. Lasts the fight. Can\'t cast spells or concentrate.',
        toggle: { endsOn: 'combat', fx: [{ type: 'resist', value: BPS }, { type: 'adv', target: 'check_str' }, { type: 'adv', target: 'save_str' }, { type: 'dmgBonus', target: 'weapon_str', value: RAGE_DMG }] },
        auto: 'combatStart' },
      { name: 'Unarmored Defense', level: 1, text: 'Without armor, AC = 10 + DEX + CON (Shield allowed). Applied automatically.', fx: [{ type: 'acBase', add: ['dex', 'con'], shield: true }] },
      { name: 'Weapon Mastery', level: 1, text: 'Use the mastery properties of 2 kinds of melee weapons (3 at level 4, 4 at 10). Applied automatically to your weapons.', fx: [{ type: 'mastery', value: { 1: 2, 4: 3, 10: 4 } }] },
      { name: 'Danger Sense', level: 2, text: 'Advantage on DEX saves unless Incapacitated. Applied automatically.', fx: [{ type: 'adv', target: 'save_dex', unless: 'incapacitated' }] },
      { name: 'Reckless Attack', level: 2, act: 'free', endsOn: 'nextTurn', text: 'Advantage on STR attack rolls until your next turn; attacks against you have Advantage too.',
        toggle: { endsOn: 'nextTurn', fx: [{ type: 'adv', target: 'attack_str' }, { type: 'attackersAdv' }] }, auto: 'reckless' },
      { name: 'Primal Knowledge', level: 3, text: 'One more Barbarian skill. While raging, Acrobatics, Intimidation, Perception, Stealth and Survival checks can use STR (used automatically when better).', skillChoice: { count: 1, options: ['animal', 'athletics', 'intimidation', 'nature', 'perception', 'survival'] }, hook: 'primalKnowledge' },
      { name: 'Extra Attack', level: 5, text: 'Attack twice with the Attack action.', fx: [{ type: 'attacks', value: 2 }] },
      { name: 'Fast Movement', level: 5, text: '+10 ft Speed without Heavy armor. Applied automatically.', fx: [{ type: 'speed', value: 10, when: 'notHeavy' }] },
      { name: 'Feral Instinct', level: 7, text: 'Advantage on Initiative. Applied automatically.', fx: [{ type: 'adv', target: 'initiative' }] },
      { name: 'Instinctive Pounce', level: 7, text: 'As part of the Bonus Action to enter Rage, move up to half your Speed. Added to your movement automatically.' },
      { name: 'Brutal Strike', level: 9, text: 'With Reckless Attack, give up Advantage on one STR attack: on a hit +1d10 damage and a Brutal Strike effect: Forceful Blow (push 15 ft, then move half your Speed toward it) or Hamstring Blow (its Speed -15 ft until your next turn). Used automatically on your first reckless attack each turn (the app picks Hamstring Blow).', hook: 'brutalStrike' },
      { name: 'Relentless Rage', level: 11, text: 'Dropping to 0 HP while raging: DC 10 CON save (+5 each use, resets on a rest) to drop to twice your level in HP instead. Applied automatically.', hook: 'relentlessRage' },
      { name: 'Improved Brutal Strike', level: 13, text: 'New Brutal Strike effects: Staggering Blow (Disadvantage on its next saving throw, and no Opportunity Attacks, until your next turn) and Sundering Blow (the next attack roll by another creature against it before your next turn gets +5). The app picks Staggering Blow.' },
      { name: 'Persistent Rage', level: 15, uses: 1, recharge: 'long', text: 'When you roll Initiative, regain all Rage uses (1/Long Rest). Rage lasts 10 minutes without extending. Applied automatically.', hook: 'persistentRage' },
      { name: 'Improved Brutal Strike', level: 17, text: 'Brutal Strike deals 2d10 extra damage, and you use two different Brutal Strike effects on it. Applied automatically (Staggering Blow and Hamstring Blow).' },
      { name: 'Indomitable Might', level: 18, text: 'A STR check or save total below your STR score uses the score instead. Applied automatically.', fx: [{ type: 'minTotal', target: 'str' }] },
      { name: 'Primal Champion', level: 20, text: 'STR and CON +4 (max 25). Applied at level-up.', fx: [{ type: 'abil', target: 'str', value: 4, max: 25 }, { type: 'abil', target: 'con', value: 4, max: 25 }] }
    ],
    Bard: [
      { name: 'Bardic Inspiration', level: 1, uses: 'chaMod', recharge: { 1: 'long', 5: 'short' }, act: 'bonus', roll: { 1: '1d6', 5: '1d8', 10: '1d10', 15: '1d12' },
        text: 'Bonus Action: give an ally within 60 ft an Inspiration die to add to a failed d20 Test (used automatically when it would help).', use: { inspire: true }, auto: 'inspire' },
      { name: 'Expertise', level: 2, text: 'Expertise in 2 skills (2 more at level 9). You choose them when you gain this feature (or tick the E box).', expertise: { 2: 2, 9: 4 } },
      { name: 'Jack of All Trades', level: 2, text: 'Add half your PB to checks you aren\'t proficient in. Applied automatically.', fx: [{ type: 'jack' }] },
      { name: 'Font of Inspiration', level: 5, act: 'free', text: 'Bardic Inspiration recharges on a Short Rest. Press to spend a spell slot (no action) and regain one use.', use: { slotToRes: 'Bardic Inspiration' } },
      { name: 'Countercharm', level: 7, act: 'reaction', text: 'Reaction: you or an ally within 30 ft rerolls a failed save against Charmed or Frightened with Advantage. Used automatically for you.', hook: 'countercharm' },
      { name: 'Magical Secrets', level: 10, text: 'Prepare spells from the Bard, Cleric, Druid and Wizard lists.', spellLists: ['Cleric', 'Druid', 'Wizard'] },
      { name: 'Superior Inspiration', level: 18, text: 'When you roll Initiative, regain Bardic Inspiration up to 2 uses. Applied automatically.', hook: 'superiorInspiration' },
      { name: 'Words of Creation', level: 20, text: 'Power Word Heal and Power Word Kill always prepared; can target a second creature.', spells: { 20: ['Power Word Heal', 'Power Word Kill'] }, spellsFree: false }
    ],
    Cleric: [
      { name: 'Divine Order', level: 1, text: 'Choose a sacred role.', choices: [
        { name: 'Protector', text: 'Martial weapons and Heavy armor training.', note: 'Proficiencies: Martial Weapons, Heavy Armor' },
        { name: 'Thaumaturge', text: 'One extra cantrip. Add WIS (min +1) to Arcana and Religion checks.', note: 'Extra Cleric Cantrip', cantrips: 1, fx: [{ type: 'passiveBuff', target: 'skill_arcana', mod: 'wis' }, { type: 'passiveBuff', target: 'skill_religion', mod: 'wis' }] }] },
      { name: 'Channel Divinity', level: 2, uses: { 2: 2, 6: 3, 18: 4 }, recharge: 'shortOne', act: 'magic', text: 'Divine Spark (heal or deal Necrotic/Radiant, CON save for half) or Turn Undead (Undead make a WIS save or are Frightened and Incapacitated for 1 minute).',
        options: [
          { name: 'Divine Spark (heal)', use: { heal: { 2: '1d8+WIS', 7: '2d8+WIS', 13: '3d8+WIS', 18: '4d8+WIS' }, ally: true } },
          { name: 'Divine Spark (harm)', use: { save: { abil: 'con', dc: 'spell', half: true }, damage: { dice: { 2: '1d8+WIS', 7: '2d8+WIS', 13: '3d8+WIS', 18: '4d8+WIS' }, type: 'radiant' } } },
          { name: 'Turn Undead', use: { save: { abil: 'wis', dc: 'spell' }, conditions: ['frightened', 'incapacitated'], turns: 10, only: 'undead', area: true, sear: true } }] },
      { name: 'Sear Undead', level: 5, text: 'Turn Undead also deals WIS-mod d8 Radiant damage to Undead that fail. Applied automatically.' },
      { name: 'Blessed Strikes', level: 7, text: 'Choose Divine Strike or Potent Spellcasting.', choices: [
        { name: 'Divine Strike', text: 'Once per turn, a weapon hit deals +1d8 Necrotic or Radiant (2d8 at 14). Applied automatically.', hook: 'divineStrike' },
        { name: 'Potent Spellcasting', text: 'Add WIS to Cleric cantrip damage (and at 14, cantrips grant Temp HP = 2x WIS). Applied automatically.', fx: [{ type: 'dmgBonus', target: 'cantrip', cls: 'Cleric', value: 'wisRaw' }] }] },
      { name: 'Divine Intervention', level: 10, uses: 1, recharge: 'long', act: 'magic', text: 'Cast any Cleric spell of level 5 or lower without a slot or Material components.' },
      { name: 'Improved Blessed Strikes', level: 14, text: 'Divine Strike becomes 2d8, or Potent Spellcasting cantrips also give Temp HP. Applied automatically.' },
      { name: 'Greater Divine Intervention', level: 20, text: 'Divine Intervention can cast Wish (then 2d4 Long Rests before using it again).' }
    ],
    Druid: [
      { name: 'Druidic', level: 1, text: 'Secret language; Speak with Animals always prepared.', spells: { 1: ['Speak with Animals'] } },
      { name: 'Primal Order', level: 1, text: 'Choose a sacred role.', choices: [
        { name: 'Magician', text: 'One extra cantrip. Add WIS (min +1) to Arcana and Nature checks.', note: 'Extra Druid Cantrip', cantrips: 1, fx: [{ type: 'passiveBuff', target: 'skill_arcana', mod: 'wis' }, { type: 'passiveBuff', target: 'skill_nature', mod: 'wis' }] },
        { name: 'Warden', text: 'Martial weapons and Medium armor training.', note: 'Proficiencies: Martial Weapons, Medium Armor' }] },
      { name: 'Wild Shape', level: 2, uses: { 2: 2, 6: 3, 17: 4 }, recharge: 'shortOne', act: 'bonus', text: 'Bonus Action: take a Beast form you know for half your level in hours; gain Temp HP equal to your Druid level. You know 4 forms of CR 1/4 or lower without a Fly Speed (6 forms up to CR 1/2 at level 4; 8 forms up to CR 1, Fly Speed allowed, at level 8). You keep your HP, Hit Dice, INT, WIS, CHA, class features and proficiencies; you can\'t cast spells in the form.', use: { tempHp: 'LEVEL' } },
      { name: 'Wild Companion', level: 2, text: 'Spend a slot or a Wild Shape use to cast Find Familiar.', spells: { 2: ['Find Familiar'] }, spellsFree: false },
      { name: 'Wild Resurgence', level: 5, uses: 1, recharge: 'long', act: 'free', text: 'Once on each of your turns, with no Wild Shape uses left, spend a spell slot (no action) to gain one. Or spend a Wild Shape use (no action) for a level 1 spell slot, once per Long Rest.',
        options: [{ name: 'Spell slot to Wild Shape use', free: true, text: 'Needs no Wild Shape uses left. Once per turn.', use: { slotToRes: 'Wild Shape', whenEmpty: true, once: 'turn' } },
          { name: 'Wild Shape use to a level 1 slot', text: 'Once per Long Rest.', use: { resToSlot: { res: 'Wild Shape', level: 1 } } }] },
      { name: 'Elemental Fury', level: 7, text: 'Choose Potent Spellcasting or Primal Strike.', choices: [
        { name: 'Potent Spellcasting', text: 'Add WIS to Druid cantrip damage. Applied automatically.', fx: [{ type: 'dmgBonus', target: 'cantrip', cls: 'Druid', value: 'wisRaw' }] },
        { name: 'Primal Strike', text: 'Once per turn, a weapon or Beast-form hit deals +1d8 Cold, Fire, Lightning or Thunder (2d8 at 15). Applied automatically.', hook: 'primalStrike' }] },
      { name: 'Improved Elemental Fury', level: 15, text: 'Primal Strike becomes 2d8, or Potent Spellcasting cantrips reach 300 ft farther.' },
      { name: 'Beast Spells', level: 18, text: 'Cast spells in Beast form.' },
      { name: 'Archdruid', level: 20, uses: 1, recharge: 'long', act: 'free', text: 'Regain a Wild Shape use when you roll Initiative with none left (automatic). Press (once per Long Rest) to turn your Wild Shape uses into one spell slot, 2 slot levels per use. You age slowly.', hook: 'archdruid', use: { resToSlot: { res: 'Wild Shape', level: 2, perUse: true } } }
    ],
    Fighter: [
      { name: 'Fighting Style', level: 1, text: 'Gain a Fighting Style feat.', style: true },
      { name: 'Second Wind', level: 1, uses: { 1: 2, 4: 3, 10: 4 }, recharge: 'shortOne', act: 'bonus', roll: '1d10+LEVEL', heals: true, text: 'Bonus Action: regain 1d10 + Fighter level HP.', use: { heal: '1d10+LEVEL' }, auto: 'lowHp' },
      { name: 'Weapon Mastery', level: 1, text: 'Use the mastery properties of 3 kinds of weapons (4 at 4, 5 at 10, 6 at 16). Applied automatically.', fx: [{ type: 'mastery', value: { 1: 3, 4: 4, 10: 5, 16: 6 } }] },
      { name: 'Action Surge', level: 2, uses: { 2: 1, 17: 2 }, recharge: 'short', act: 'free', text: 'Take one additional action this turn (not the Magic action).', use: { extraAction: true, once: 'turn' }, auto: 'actionSurge' },
      { name: 'Tactical Mind', level: 2, text: 'After failing an ability check, spend a Second Wind use to add 1d10 (not spent if you still fail).', hook: 'tacticalMind' },
      { name: 'Extra Attack', level: 5, text: 'Attack twice with the Attack action (3 at 11, 4 at 20).', fx: [{ type: 'attacks', value: { 5: 2, 11: 3, 20: 4 } }] },
      { name: 'Tactical Shift', level: 5, text: 'When you use Second Wind, move up to half your Speed without Opportunity Attacks. Offered automatically.' },
      { name: 'Indomitable', level: 9, uses: { 9: 1, 13: 2, 17: 3 }, recharge: 'long', text: 'Reroll a failed save with a bonus equal to your Fighter level. Used automatically.', hook: 'indomitable' },
      { name: 'Tactical Master', level: 9, text: 'When you attack with a weapon whose mastery you use, you can swap it for Push, Sap or Slow.' },
      { name: 'Two Extra Attacks', level: 11, text: 'Attack three times with the Attack action.' },
      { name: 'Studied Attacks', level: 13, text: 'After you miss a creature, you have Advantage on your next attack against it. Applied automatically.', hook: 'studiedAttacks' },
      { name: 'Three Extra Attacks', level: 20, text: 'Attack four times with the Attack action.' }
    ],
    Monk: [
      { name: 'Martial Arts', level: 1, roll: MA_DIE, text: 'Unarmed Strikes and Monk weapons use DEX and your Martial Arts die (1d6, 1d8 at 5, 1d10 at 11, 1d12 at 17). Bonus Action Unarmed Strike. Applied automatically.', fx: [{ type: 'martialArts', value: MA_DIE }], hook: 'martialArts' },
      { name: 'Unarmored Defense', level: 1, text: 'Without armor or shield, AC = 10 + DEX + WIS. Applied automatically.', fx: [{ type: 'acBase', add: ['dex', 'wis'], shield: false }] },
      { name: "Monk's Focus", level: 2, uses: 'level', recharge: 'short', pool: true, text: 'Focus Points: Flurry of Blows, Patient Defense, Step of the Wind (1 point each).',
        options: [
          { name: 'Flurry of Blows', cost: 1, act: 'bonus', use: { flurry: { 2: 2, 10: 3 } }, text: 'Bonus Action: 2 Unarmed Strikes (3 at level 10).' },
          { name: 'Patient Defense', cost: 1, act: 'bonus', use: { action: ['disengage', 'dodge'], tempHp: { 10: '2*MA' } }, text: 'Bonus Action: Disengage and Dodge (and at 10, Temp HP = two Martial Arts dice).' },
          { name: 'Step of the Wind', cost: 1, act: 'bonus', use: { action: ['disengage', 'dash'] }, text: 'Bonus Action: Disengage and Dash; jump distance doubled.' },
          { name: 'Patient Defense (Disengage only)', act: 'bonus', use: { action: 'disengage' }, text: 'Bonus Action: Disengage. Costs no Focus.' },
          { name: 'Step of the Wind (Dash only)', act: 'bonus', use: { action: 'dash' }, text: 'Bonus Action: Dash. Costs no Focus.' }] },
      { name: 'Unarmored Movement', level: 2, text: '+10 ft Speed without armor or shield (15 at 6, 20 at 10, 25 at 14, 30 at 18). Applied automatically.', fx: [{ type: 'speed', value: { 2: 10, 6: 15, 10: 20, 14: 25, 18: 30 }, when: 'noArmor' }] },
      { name: 'Uncanny Metabolism', level: 2, uses: 1, recharge: 'long', text: 'When you roll Initiative, regain all Focus Points and heal Martial Arts die + Monk level. Used automatically.', hook: 'uncannyMetabolism' },
      { name: 'Deflect Attacks', level: 3, act: 'reaction', text: 'Reaction when hit by an attack (Bludgeoning, Piercing, Slashing; any type at 13): reduce the damage by 1d10 + DEX + Monk level. Used automatically.', hook: 'deflectAttacks' },
      { name: 'Slow Fall', level: 4, text: 'Reaction: reduce falling damage by 5 x Monk level.' },
      { name: 'Extra Attack', level: 5, text: 'Attack twice with the Attack action.', fx: [{ type: 'attacks', value: 2 }] },
      { name: 'Stunning Strike', level: 5, text: 'Once per turn on a Monk weapon or Unarmed hit, spend 1 Focus: CON save or Stunned until your next turn (on a success, half Speed and the next attack against it has Advantage). Used automatically.', hook: 'stunningStrike' },
      { name: 'Empowered Strikes', level: 6, text: 'Your Unarmed Strikes can deal Force damage.' },
      { name: 'Evasion', level: 7, text: 'DEX saves for half damage: none on a success, half on a failure. Applied automatically.', fx: [{ type: 'evasion' }] },
      { name: 'Acrobatic Movement', level: 9, text: 'Move along vertical surfaces and across liquids on your turn.' },
      { name: 'Heightened Focus', level: 10, text: 'Flurry of Blows makes 3 strikes; Patient Defense gives Temp HP; Step of the Wind can carry an ally.' },
      { name: 'Self-Restoration', level: 10, text: 'End Charmed, Frightened or Poisoned on yourself at the end of your turn. Applied automatically.', hook: 'selfRestoration' },
      { name: 'Deflect Energy', level: 13, text: 'Deflect Attacks works against any damage type.' },
      { name: 'Disciplined Survivor', level: 14, text: 'Proficiency in all saving throws; spend 1 Focus to reroll a failed save. Applied automatically.', fx: [{ type: 'saveProf', target: ABILS }], hook: 'disciplinedSurvivor' },
      { name: 'Perfect Focus', level: 15, text: 'When you roll Initiative with 3 or fewer Focus Points (and no Uncanny Metabolism), regain up to 4. Applied automatically.', hook: 'perfectFocus' },
      { name: 'Superior Defense', level: 18, act: 'free', text: 'Spend 3 Focus: Resistance to all damage except Force for 1 minute.', use: { cost: { res: "Monk's Focus", n: 3 } }, toggle: { endsOn: 'combat', fx: [{ type: 'resist', value: ['acid', 'bludgeoning', 'cold', 'fire', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'] }] } },
      { name: 'Body and Mind', level: 20, text: 'DEX and WIS +4 (max 25). Applied at level-up.', fx: [{ type: 'abil', target: 'dex', value: 4, max: 25 }, { type: 'abil', target: 'wis', value: 4, max: 25 }] }
    ],
    Paladin: [
      { name: 'Lay on Hands', level: 1, uses: '5*level', recharge: 'long', pool: true, heals: true, act: 'bonus', text: 'Bonus Action: restore HP from this pool. 5 points also end Poisoned (done automatically when the creature you touch is Poisoned).', auto: 'lowHp' },
      { name: 'Weapon Mastery', level: 1, text: 'Use the mastery properties of 2 kinds of weapons. Applied automatically.', fx: [{ type: 'mastery', value: 2 }] },
      { name: 'Fighting Style', level: 2, text: 'Gain a Fighting Style feat or Blessed Warrior.', style: true },
      { name: "Paladin's Smite", level: 2, uses: 1, recharge: 'long', text: 'Divine Smite always prepared; cast it once per Long Rest without a slot. Divine Smite: after a melee hit, +2d8 Radiant (+1d8 per slot level above 1, +1d8 vs Fiends and Undead).', spells: { 2: ['Divine Smite'] }, spellsCard: true, hook: 'divineSmite', armable: 'Divine Smite' },
      { name: 'Channel Divinity', level: 3, uses: { 3: 2, 11: 3 }, recharge: 'shortOne', act: 'magic', text: 'Divine Sense, or your Oath\'s option.', options: [{ name: 'Divine Sense', act: 'bonus', use: { sense: 'Celestial|Fiend|Undead', range: 60, note: 'For 10 minutes (or until Incapacitated) you know where Celestials, Fiends and Undead within 60 ft are, and their type; you also sense consecrated or desecrated places and objects.' } }] },
      { name: 'Extra Attack', level: 5, text: 'Attack twice with the Attack action.', fx: [{ type: 'attacks', value: 2 }] },
      { name: 'Faithful Steed', level: 5, uses: 1, recharge: 'long', text: 'Find Steed always prepared; cast it once per Long Rest without a slot. Press the card to cast it.', spells: { 5: ['Find Steed'] }, spellsCard: true, use: { cast: 'Find Steed' } },
      { name: 'Aura of Protection', level: 6, text: 'You and allies within 10 ft (30 ft at 18) add your CHA (min +1) to saving throws. Applied automatically.', fx: [{ type: 'save', target: 'all', value: 'chaMod' }], aura: { save: 'chaMod' } },
      { name: 'Abjure Foes', level: 9, text: 'Channel Divinity (Magic action): up to CHA-mod creatures (minimum 1) within 60 ft make a WIS save or are Frightened for 1 minute or until they take damage; while Frightened this way they can only move, or take an action, or take a Bonus Action on their turns.',
        cdOption: { name: 'Abjure Foes', use: { save: { abil: 'wis', dc: 'spell' }, conditions: ['frightened'], turns: 10, area: true, maxTargets: 'chaMod' } } },
      { name: 'Aura of Courage', level: 10, text: 'You and allies in your aura are immune to Frightened. Applied automatically.', fx: [{ type: 'condImmune', value: ['frightened'] }], aura: { condImmune: ['frightened'] } },
      { name: 'Radiant Strikes', level: 11, text: 'Melee weapon and Unarmed hits deal +1d8 Radiant. Applied automatically.', hook: 'radiantStrikes' },
      { name: 'Restoring Touch', level: 14, text: 'Lay on Hands can also end Blinded, Charmed, Deafened, Frightened, Paralyzed or Stunned (5 points each). Done automatically.' },
      { name: 'Aura Expansion', level: 18, text: 'Your Aura of Protection reaches 30 ft.' }
    ],
    Ranger: [
      { name: 'Favored Enemy', level: 1, uses: { 1: 2, 5: 3, 9: 4, 13: 5, 17: 6 }, recharge: 'long', act: 'bonus', text: "Hunter's Mark always prepared; cast it without a slot. Hunter's Mark: mark a creature; your weapon hits deal +1d6 Force to it (1d10 at 20).", spells: { 1: ["Hunter's Mark"] }, spellsCard: true, use: { mark: true }, hook: 'huntersMark', auto: 'mark' },
      { name: 'Weapon Mastery', level: 1, text: 'Use the mastery properties of 2 kinds of weapons. Applied automatically.', fx: [{ type: 'mastery', value: 2 }] },
      { name: 'Deft Explorer', level: 2, text: 'Expertise in one skill you are proficient in; two languages. You choose the skill when you gain this feature (or tick the E box).', expertise: { 2: 1 } },
      { name: 'Fighting Style', level: 2, text: 'Gain a Fighting Style feat or Druidic Warrior.', style: true },
      { name: 'Extra Attack', level: 5, text: 'Attack twice with the Attack action.', fx: [{ type: 'attacks', value: 2 }] },
      { name: 'Roving', level: 6, text: '+10 ft Speed without Heavy armor; Climb and Swim Speed. Applied automatically.', fx: [{ type: 'speed', value: 10, when: 'notHeavy' }] },
      { name: 'Expertise', level: 9, text: 'Expertise in two more skills. You choose them when you gain this feature (or tick the E box).', expertise: { 9: 2 } },
      { name: 'Tireless', level: 10, uses: 'wisMod', recharge: 'long', act: 'magic', text: 'Magic action: gain 1d8 + WIS Temp HP. A Short Rest removes 1 Exhaustion.', use: { tempHp: '1d8+WIS' } },
      { name: 'Relentless Hunter', level: 13, text: "Damage can't break your concentration on Hunter's Mark." },
      { name: "Nature's Veil", level: 14, uses: 'wisMod', recharge: 'long', act: 'bonus', text: 'Bonus Action: Invisible until the end of your next turn.', use: { condition: 'invisible', turns: 1 } },
      { name: 'Precise Hunter', level: 17, text: "Advantage on attacks against the creature marked by your Hunter's Mark. Applied automatically." },
      { name: 'Feral Senses', level: 18, text: 'Blindsight 30 ft.', fx: [{ type: 'sense', value: 'Blindsight 30ft' }] },
      { name: 'Foe Slayer', level: 20, text: "Hunter's Mark damage becomes 1d10. Applied automatically." }
    ],
    Rogue: [
      { name: 'Expertise', level: 1, text: 'Expertise in 2 skills (2 more at level 6). You choose them when you gain this feature (or tick the E box).', expertise: { 1: 2, 6: 4 } },
      { name: 'Sneak Attack', level: 1, roll: 'HALFUPd6', text: 'Once per turn, +Xd6 on a hit with a Finesse or Ranged weapon if you have Advantage, or an ally is next to the target and you don\'t have Disadvantage. Applied automatically.', hook: 'sneakAttack' },
      { name: "Thieves' Cant", level: 1, text: 'Secret language of rogues, plus one more language.' },
      { name: 'Weapon Mastery', level: 1, text: 'Use the mastery properties of 2 kinds of weapons. Applied automatically.', fx: [{ type: 'mastery', value: 2 }] },
      { name: 'Cunning Action', level: 2, act: 'bonus', text: 'Bonus Action: Dash, Disengage or Hide.', options: [{ name: 'Dash', use: { action: 'dash' } }, { name: 'Disengage', use: { action: 'disengage' } }, { name: 'Hide', use: { action: 'hide' } }] },
      { name: 'Steady Aim', level: 3, act: 'bonus', endsOn: 'nextTurn', text: "Bonus Action (if you haven't moved): Advantage on your next attack this turn.", toggle: { endsOn: 'nextTurn', once: 'attack', fx: [{ type: 'adv', target: 'attack_any' }] }, auto: 'steadyAim' },
      { name: 'Cunning Strike', level: 5, act: 'free', text: 'Trade Sneak Attack dice for an effect (DC 8 + DEX + PB): Poison (1d6, CON save or Poisoned for 1 minute, needs a Poisoner\'s Kit), Trip (1d6, Large or smaller: DEX save or Prone), Withdraw (1d6, move half your Speed without Opportunity Attacks). Press to choose the effect for your Sneak Attacks; left on Automatic, the app trips a standing target when you have dice to spare.', hook: 'cunningStrike',
        options: [{ name: 'Automatic', text: 'The app decides (Trip when it helps; Poison too from level 11 if you carry a Poisoner\'s Kit).', use: { cunning: 'Automatic' } }, { name: 'None', text: 'Keep all your Sneak Attack dice.', use: { cunning: 'None' } },
          { name: 'Poison', text: '1d6: CON save or Poisoned for 1 minute.', use: { cunning: 'Poison' } }, { name: 'Trip', text: '1d6: DEX save or Prone (Large or smaller).', use: { cunning: 'Trip' } }, { name: 'Withdraw', text: '1d6: move half your Speed without Opportunity Attacks.', use: { cunning: 'Withdraw' } },
          { name: 'Daze', min: 14, text: '2d6: CON save or it can only move, act or use a Bonus Action on its next turn.', use: { cunning: 'Daze' } }, { name: 'Knock Out', min: 14, text: '6d6: CON save or Unconscious for 1 minute.', use: { cunning: 'Knock Out' } }, { name: 'Obscure', min: 14, text: '3d6: DEX save or Blinded until the end of its next turn.', use: { cunning: 'Obscure' } }] },
      { name: 'Uncanny Dodge', level: 5, act: 'reaction', text: 'Reaction: halve the damage of an attack that hits you. Used automatically.', hook: 'uncannyDodge' },
      { name: 'Evasion', level: 7, text: 'DEX saves for half damage: none on a success, half on a failure. Applied automatically.', fx: [{ type: 'evasion' }] },
      { name: 'Reliable Talent', level: 7, text: 'Checks with a skill or tool you\'re proficient in treat a d20 roll of 9 or lower as 10. Applied automatically.', fx: [{ type: 'reliable' }] },
      { name: 'Improved Cunning Strike', level: 11, text: 'Use up to two Cunning Strike effects per Sneak Attack, paying the dice for each. Pick a second effect with the Cunning Strike button.' },
      { name: 'Devious Strikes', level: 14, text: 'New Cunning Strike options: Daze (2d6: CON save, or on its next turn it can do only one of move, action, Bonus Action), Knock Out (6d6: CON save or Unconscious for 1 minute or until it takes damage; it repeats the save at the end of its turns), Obscure (3d6: DEX save or Blinded until the end of its next turn). Pick them with the Cunning Strike button.' },
      { name: 'Slippery Mind', level: 15, text: 'Proficiency in WIS and CHA saves. Applied automatically.', fx: [{ type: 'saveProf', target: ['wis', 'cha'] }] },
      { name: 'Elusive', level: 18, text: 'No attack roll has Advantage against you unless you are Incapacitated. Applied automatically.', fx: [{ type: 'noAdvAgainst' }] },
      { name: 'Stroke of Luck', level: 20, uses: 1, recharge: 'short', text: 'Turn a failed d20 Test into a 20. Used automatically on a missed attack or failed save.', hook: 'strokeOfLuck' }
    ],
    Sorcerer: [
      { name: 'Innate Sorcery', level: 1, uses: 2, recharge: 'long', act: 'bonus', endsOn: 'combat', text: 'Bonus Action for 1 minute: +1 spell save DC and Advantage on Sorcerer spell attacks.', toggle: { endsOn: 'combat', fx: [{ type: 'adv', target: 'attack_spell' }, { type: 'spellDC', value: 1 }] } },
      { name: 'Font of Magic', level: 2, uses: 'level', recharge: 'long', pool: true, text: 'Sorcery Points (equal to your level): turn slots into points or points into slots (2/3/5/6/7 points for a level 1-5 slot).', options: [{ name: 'Create a spell slot', use: { makeSlot: true } }, { name: 'Turn a slot into points', use: { burnSlot: true } }] },
      { name: 'Metamagic', level: 2, text: 'Learn 2 Metamagic options (4 at 10, 6 at 17): Careful, Distant, Empowered, Extended, Heightened, Quickened, Seeking, Subtle, Transmuted, Twinned.', metamagic: { 2: 2, 10: 4, 17: 6 } },
      { name: 'Sorcerous Restoration', level: 5, uses: 1, recharge: 'long', text: 'On a Short Rest, regain Sorcery Points up to half your level (1/Long Rest). Applied automatically.', hook: 'sorcerousRestoration' },
      { name: 'Sorcery Incarnate', level: 7, text: 'Spend 2 Sorcery Points to use Innate Sorcery with no uses left; two Metamagic options per spell while it\'s active.' },
      { name: 'Arcane Apotheosis', level: 20, text: 'While Innate Sorcery is active, one Metamagic option per turn costs no points.' }
    ],
    Warlock: [
      { name: 'Eldritch Invocations', level: 1, text: 'Gain Invocations (1 at level 1, 3 at 2, 5 at 5, 6 at 7, 7 at 9, 8 at 12, 9 at 15, 10 at 18).', invocations: { 1: 1, 2: 3, 5: 5, 7: 6, 9: 7, 12: 8, 15: 9, 18: 10 } },
      { name: 'Pact Magic', level: 1, text: 'Your spell slots are all the same level and come back on a Short Rest.' },
      { name: 'Magical Cunning', level: 2, uses: 1, recharge: 'long', act: 'free', text: '1-minute rite: regain up to half your Pact slots, rounded up (all of them at level 20).', use: { pactRecover: true } },
      { name: 'Contact Patron', level: 9, uses: 1, recharge: 'long', text: 'Cast Contact Other Plane without a slot to reach your patron; you succeed on its save. Press the card to cast it.', spells: { 9: ['Contact Other Plane'] }, spellsCard: true, use: { cast: 'Contact Other Plane' } },
      { name: 'Mystic Arcanum', level: 11, text: 'One spell each of level 6 (11), 7 (13), 8 (15) and 9 (17), each castable once per Long Rest without a slot.', spellsFree: true,
        spellPick: [[6, 11], [7, 13], [8, 15], [9, 17]].map(([level, from]) => ({ count: 1, level, lists: ['Warlock'], from })) },
      { name: 'Eldritch Master', level: 20, text: 'Magical Cunning restores all your Pact slots.' }
    ],
    Wizard: [
      { name: 'Ritual Adept', level: 1, text: 'Cast any ritual spell in your spellbook as a ritual without preparing it.' },
      { name: 'Arcane Recovery', level: 1, uses: 1, recharge: 'long', text: 'On a Short Rest, recover spell slots totaling up to half your level (rounded up), none above level 5. Applied automatically.', hook: 'arcaneRecovery' },
      { name: 'Scholar', level: 2, text: 'Expertise in one of Arcana, History, Investigation, Medicine, Nature or Religion that you are proficient in. You choose it when you gain this feature (or tick the E box).', expertise: { 2: 1 }, expertiseFrom: ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'] },
      { name: 'Memorize Spell', level: 5, text: 'On a Short Rest, swap one prepared spell for another in your spellbook.' },
      { name: 'Spell Mastery', level: 18, text: 'Pick a level 1 and a level 2 spell: cast them at will at their lowest level.', spellsAtWill: true, spellPick: [{ count: 1, level: 1, lists: ['Wizard'] }, { count: 1, level: 2, lists: ['Wizard'] }] },
      { name: 'Signature Spells', level: 20, uses: 2, recharge: 'short', text: 'Two level 3 spells always prepared; cast each once per Short Rest without a slot.', spellPick: [{ count: 2, level: 3, lists: ['Wizard'] }], spellsCard: true }
    ]
  };

  // ------------------------------------------------------------------
  // SRD SUBCLASSES
  // ------------------------------------------------------------------
  const SUBCLASSES = {
    'Path of the Berserker': { cls: 'Barbarian', features: [
      { name: 'Frenzy', level: 3, text: 'With Reckless Attack while raging, your first STR hit each turn deals extra d6s equal to your Rage Damage. Applied automatically.', hook: 'frenzy' },
      { name: 'Mindless Rage', level: 6, text: 'Immune to Charmed and Frightened while raging; entering Rage ends them. Applied automatically.', hook: 'mindlessRage' },
      { name: 'Retaliation', level: 10, act: 'reaction', text: 'Reaction when a creature within 5 ft damages you: make one melee attack against it. Used automatically.', hook: 'retaliation' },
      { name: 'Intimidating Presence', level: 14, uses: 1, recharge: 'long', act: 'bonus', text: 'Bonus Action: creatures of your choice within 30 ft make a WIS save (DC 8 + STR + PB) or are Frightened for 1 minute. Spend a Rage use to restore it.', use: { save: { abil: 'wis', dc: 'str' }, conditions: ['frightened'], turns: 10, area: true, orCost: { res: 'Rage', n: 1 } } }] },
    'College of Lore': { cls: 'Bard', features: [
      { name: 'Bonus Proficiencies', level: 3, text: 'Proficiency in three skills of your choice.', skillChoice: { count: 3, options: 'all' } },
      { name: 'Cutting Words', level: 3, act: 'reaction', text: 'Reaction: spend Bardic Inspiration to subtract the die from a creature\'s damage roll, ability check or attack roll. Used automatically against damage to you.', hook: 'cuttingWords' },
      { name: 'Magical Discoveries', level: 6, text: 'Learn two spells from the Cleric, Druid or Wizard lists; always prepared.' },
      { name: 'Peerless Skill', level: 14, text: 'When you fail an ability check or attack roll, add your Bardic Inspiration die (not spent if you still fail). Used automatically.', hook: 'peerlessSkill' }] },
    'Life Domain': { cls: 'Cleric', features: [
      { name: 'Life Domain Spells', level: 3, text: 'Always prepared: Aid, Bless, Cure Wounds, Lesser Restoration (3); Mass Healing Word, Revivify (5); Aura of Life, Death Ward (7); Greater Restoration, Mass Cure Wounds (9).' },
      { name: 'Disciple of Life', level: 3, text: 'Healing spells cast with a slot restore 2 + slot level extra HP.', hook: 'discipleOfLife' },
      { name: 'Preserve Life', level: 3, text: 'Channel Divinity: split 5 x Cleric level HP among Bloodied creatures (up to half their Max HP).', cdOption: { name: 'Preserve Life', use: { heal: '5*LEVEL', ally: true, capHalf: true } } },
      { name: 'Blessed Healer', level: 6, text: 'When a slot spell heals someone else, you regain 2 + slot level HP.' },
      { name: 'Supreme Healing', level: 17, text: 'Healing dice from spells and Channel Divinity use their maximum. Applied automatically.', fx: [{ type: 'maxHealing' }] }] },
    'Circle of the Land': { cls: 'Druid', features: [
      { name: 'Circle of the Land Spells', level: 3, text: 'Choose a land (arid, polar, temperate, tropical) after each Long Rest; its spells are always prepared.', choices: [
        { name: 'Arid', text: 'Blur, Burning Hands, Fire Bolt; Fireball; Blight; Wall of Stone. Nature\'s Ward: Fire.', land: 'fire' },
        { name: 'Polar', text: 'Fog Cloud, Hold Person, Ray of Frost; Sleet Storm; Ice Storm; Cone of Cold. Nature\'s Ward: Cold.', land: 'cold' },
        { name: 'Temperate', text: 'Misty Step, Shocking Grasp, Sleep; Lightning Bolt; Freedom of Movement; Tree Stride. Nature\'s Ward: Lightning.', land: 'lightning' },
        { name: 'Tropical', text: 'Acid Splash, Ray of Sickness, Web; Stinking Cloud; Polymorph; Insect Plague. Nature\'s Ward: Poison.', land: 'poison' }] },
      { name: "Land's Aid", level: 3, act: 'magic', text: 'Spend a Wild Shape use: creatures in a 10-ft sphere make a CON save, 2d6 Necrotic (3d6 at 10, 4d6 at 14), half on a success; one creature regains the same dice in HP.', use: { cost: { res: 'Wild Shape', n: 1 }, save: { abil: 'con', dc: 'spell', half: true }, damage: { dice: { 3: '2d6', 10: '3d6', 14: '4d6' }, type: 'necrotic' }, area: true, alsoHeal: { 3: '2d6', 10: '3d6', 14: '4d6' } } },
      { name: 'Natural Recovery', level: 6, uses: 1, recharge: 'long', text: 'On a Short Rest, recover slots totaling up to half your level (rounded up), none above 5. Also cast one Circle spell free per Long Rest. Applied automatically.', hook: 'arcaneRecovery' },
      { name: "Nature's Ward", level: 10, text: 'Immune to Poisoned; Resistance to your land\'s damage type. Applied automatically.', fx: [{ type: 'condImmune', value: ['poisoned'] }], hook: 'naturesWard' },
      { name: "Nature's Sanctuary", level: 14, act: 'magic', text: 'Spend a Wild Shape use: a 15-ft cube of trees gives you and allies Half Cover and your Nature\'s Ward resistance.', use: { cost: { res: 'Wild Shape', n: 1 }, note: 'For 1 minute a 15-ft Cube of spectral trees within 120 ft gives you and your allies Half Cover and your Nature\'s Ward resistance while inside. Bonus Action: move the Cube up to 60 ft.' } }] },
    'Champion': { cls: 'Fighter', features: [
      { name: 'Improved Critical', level: 3, text: 'Weapon and Unarmed attacks crit on 19-20. Applied automatically.', fx: [{ type: 'critRange', value: 19 }] },
      { name: 'Remarkable Athlete', level: 3, text: 'Advantage on Initiative and STR (Athletics) checks; after a crit, move half your Speed. Applied automatically.', fx: [{ type: 'adv', target: 'initiative' }, { type: 'adv', target: 'skill_athletics' }] },
      { name: 'Additional Fighting Style', level: 7, text: 'Gain another Fighting Style feat.', style: true },
      { name: 'Heroic Warrior', level: 10, text: 'In combat, gain Heroic Inspiration at the start of your turn if you have none. Used automatically.', hook: 'heroicWarrior' },
      { name: 'Superior Critical', level: 15, text: 'Weapon and Unarmed attacks crit on 18-20. Applied automatically.', fx: [{ type: 'critRange', value: 18 }] },
      { name: 'Survivor', level: 18, text: 'Advantage on Death Saves (18-20 counts as 20). At the start of your turn, if Bloodied (and above 0 HP), regain 5 + CON HP. Applied automatically.', fx: [{ type: 'adv', target: 'death' }], hook: 'survivor' }] },
    'Warrior of the Open Hand': { cls: 'Monk', features: [
      { name: 'Open Hand Technique', level: 3, text: 'Flurry of Blows hits can Addle (no Opportunity Attacks), Push (STR save, 15 ft) or Topple (DEX save or Prone). Used automatically.', hook: 'openHand' },
      { name: 'Wholeness of Body', level: 6, uses: 'wisMod', recharge: 'long', act: 'bonus', heals: true, roll: { 6: '1d8+WIS', 11: '1d10+WIS', 17: '1d12+WIS' }, text: 'Bonus Action: regain Martial Arts die + WIS HP.', use: { heal: { 6: '1d8+WIS', 11: '1d10+WIS', 17: '1d12+WIS' } }, auto: 'lowHp' },
      { name: 'Fleet Step', level: 11, text: 'After another Bonus Action, also use Step of the Wind.' },
      { name: 'Quivering Palm', level: 17, text: 'On an Unarmed hit spend 4 Focus; later end it: CON save, 10d12 Force (half on a success).', use: { cost: { res: "Monk's Focus", n: 4 }, save: { abil: 'con', dc: 'wis', half: true }, damage: { dice: '10d12', type: 'force' } }, act: 'action' }] },
    'Oath of Devotion': { cls: 'Paladin', features: [
      { name: 'Oath of Devotion Spells', level: 3, text: 'Always prepared: Protection from Evil and Good, Shield of Faith (3); Aid, Zone of Truth (5); Beacon of Hope, Dispel Magic (9); Freedom of Movement, Guardian of Faith (13); Commune, Flame Strike (17).' },
      { name: 'Sacred Weapon', level: 3, act: 'free', text: 'Channel Divinity with the Attack action: add CHA (min +1) to attack rolls with a melee weapon for 10 minutes; it can deal Radiant damage.', cdOption: { name: 'Sacred Weapon', use: { toggle: true } }, toggle: { endsOn: 'combat', fx: [{ type: 'toHit', target: 'melee', value: 'chaMod' }] }, auto: 'combatStart' },
      { name: 'Aura of Devotion', level: 7, text: 'You and allies in your aura are immune to Charmed. Applied automatically.', fx: [{ type: 'condImmune', value: ['charmed'] }], aura: { condImmune: ['charmed'] } },
      { name: 'Smite of Protection', level: 15, text: 'When you cast Divine Smite, you and allies in your aura have Half Cover.' },
      { name: 'Holy Nimbus', level: 20, uses: 1, recharge: 'long', act: 'bonus', text: 'Bonus Action for 10 minutes: Advantage on saves against Fiends and Undead; enemies starting their turn in your aura take CHA + PB Radiant damage (on the sheet it is dealt at the start of your turn to every enemy that is up: heal back any that are outside the aura).', toggle: { endsOn: 'combat', fx: [] }, hook: 'holyNimbus', auto: 'combatStart' }] },
    'Hunter': { cls: 'Ranger', features: [
      { name: "Hunter's Lore", level: 3, text: "You know the Immunities, Resistances and Vulnerabilities of a creature marked by your Hunter's Mark." },
      { name: "Hunter's Prey", level: 3, text: 'Choose Colossus Slayer or Horde Breaker (swap on a rest).', choices: [
        { name: 'Colossus Slayer', text: 'Once per turn, +1d8 weapon damage to a creature missing any HP. Applied automatically.', hook: 'colossusSlayer' },
        { name: 'Horde Breaker', text: 'Once per Attack action, attack a second creature within 5 ft of the first. Applied automatically.', hook: 'hordeBreaker' }] },
      { name: 'Defensive Tactics', level: 7, text: 'Choose Escape the Horde or Multiattack Defense (swap on a rest).', choices: [
        { name: 'Escape the Horde', text: 'Opportunity Attacks against you have Disadvantage.' },
        { name: 'Multiattack Defense', text: 'After a creature hits you, its other attacks against you this turn have Disadvantage. Applied automatically.', hook: 'multiattackDefense' }] },
      { name: "Superior Hunter's Prey", level: 11, text: "Once per turn, Hunter's Mark damage also hits a second creature within 30 ft. Applied automatically.", hook: 'superiorPrey' },
      { name: "Superior Hunter's Defense", level: 15, act: 'reaction', text: 'Reaction when you take damage: Resistance to that damage type for the rest of the turn. Used automatically on big hits.', hook: 'superiorDefense' }] },
    'Thief': { cls: 'Rogue', features: [
      { name: 'Fast Hands', level: 3, act: 'bonus', text: 'Bonus Action: Sleight of Hand check, or Utilize/Magic action with an item.' },
      { name: 'Second-Story Work', level: 3, text: 'Climb Speed equal to your Speed; jump with DEX instead of STR.', fx: [{ type: 'sense', value: 'Climb Speed' }] },
      { name: 'Supreme Sneak', level: 9, text: 'Cunning Strike option Stealth Attack (1d6): attacking doesn\'t end Hide\'s Invisible if you end the turn behind Three-Quarters or Total Cover. Pick it with the Cunning Strike button.', cunning: { name: 'Stealth Attack', cost: 1, text: '1d6: this attack doesn\'t end Hide\'s Invisible condition if you end the turn behind cover.' } },
      { name: 'Use Magic Device', level: 13, text: 'Attune to 4 magic items (applied in the Inventory); when you use a charge, roll 1d6: on a 6 it isn\'t spent; use any Spell Scroll (INT; a level 2+ scroll needs an Arcana check, DC 10 + spell level).', fx: [{ type: 'attune', value: 4 }] },
      { name: "Thief's Reflexes", level: 17, text: 'Take two turns in the first round of combat (second at Initiative - 10).' }] },
    'Draconic Sorcery': { cls: 'Sorcerer', features: [
      { name: 'Draconic Resilience', level: 3, text: '+3 Max HP and +1 per Sorcerer level after 3; without armor, AC = 10 + DEX + CHA. Applied automatically.', fx: [{ type: 'hp', value: 'level' }, { type: 'acBase', add: ['dex', 'cha'], shield: true }] },
      { name: 'Draconic Spells', level: 3, text: 'Always prepared: Alter Self, Chromatic Orb, Command, Dragon\'s Breath (3); Fear, Fly (5); Arcane Eye, Charm Monster (7); Legend Lore, Summon Dragon (9).' },
      { name: 'Elemental Affinity', level: 6, text: 'Pick Acid, Cold, Fire, Lightning or Poison: Resistance to it, and add CHA to one damage roll of spells of that type.', choices: ['acid', 'cold', 'fire', 'lightning', 'poison'].map(t => ({ name: t[0].toUpperCase() + t.slice(1), text: `Resistance to ${t}; add CHA to one damage roll of spells that deal ${t} damage.`, fx: [{ type: 'resist', value: [t] }, { type: 'dmgBonus', target: 'spell', dmgType: t, value: 'chaRaw' }] })) },
      { name: 'Dragon Wings', level: 14, uses: 1, recharge: 'long', act: 'bonus', text: 'Bonus Action: Fly Speed 60 ft for 1 hour (or spend 3 Sorcery Points to use again).', toggle: { endsOn: 'combat', fx: [{ type: 'sense', value: 'Flying 60ft' }] } },
      { name: 'Dragon Companion', level: 18, uses: 1, recharge: 'long', text: 'Cast Summon Dragon once per Long Rest without a slot or Concentration (1 minute).' }] },
    'Fiend Patron': { cls: 'Warlock', features: [
      { name: "Dark One's Blessing", level: 3, text: 'When you drop an enemy to 0 HP, gain CHA + Warlock level Temp HP. Applied automatically.', hook: 'darkOnesBlessing' },
      { name: 'Fiend Spells', level: 3, text: 'Always prepared: Burning Hands, Command, Scorching Ray, Suggestion (3); Fireball, Stinking Cloud (5); Fire Shield, Wall of Fire (7); Geas, Insect Plague (9).' },
      { name: "Dark One's Own Luck", level: 6, uses: 'chaMod', recharge: 'long', text: 'Add 1d10 to an ability check or save (once per roll). Used automatically on a failed save it can fix.', hook: 'darkOnesLuck' },
      { name: 'Fiendish Resilience', level: 10, text: 'After a rest, pick a damage type other than Force: you have Resistance to it.', choices: ['acid', 'bludgeoning', 'cold', 'fire', 'lightning', 'necrotic', 'piercing', 'poison', 'psychic', 'radiant', 'slashing', 'thunder'].map(t => ({ name: t[0].toUpperCase() + t.slice(1), text: `Resistance to ${t}.`, fx: [{ type: 'resist', value: [t] }] })) },
      { name: 'Hurl Through Hell', level: 14, uses: 1, recharge: 'long', text: 'Once per turn on a hit: CHA save or the target takes 8d10 Psychic (non-Fiends) and is Incapacitated until your next turn. Used automatically on your first hit.', hook: 'hurlThroughHell' }] },
    'Evoker': { cls: 'Wizard', features: [
      { name: 'Evocation Savant', level: 3, text: 'Add two Evocation spells to your spellbook for free (one more each time you gain a spell level).' },
      { name: 'Potent Cantrip', level: 3, text: 'Your damaging cantrips deal half damage on a miss or a successful save.' },
      { name: 'Sculpt Spells', level: 6, text: 'Protect 1 + spell level creatures from your Evocation spells: they succeed on the save and take no damage.' },
      { name: 'Empowered Evocation', level: 10, text: 'Add INT to one damage roll of your Wizard Evocation spells. Applied automatically to Evocation spells that deal damage.', fx: [{ type: 'dmgBonus', target: 'spell', school: 'Evocation', cls: 'Wizard', value: 'intRaw' }] },
      { name: 'Overchannel', level: 14, text: 'A level 1-5 damage spell deals maximum damage; repeated use before a Long Rest costs 2d12 Necrotic per slot level (rising).' }] }
  };

  // Warlock Eldritch Invocations (SRD). minLevel and needs (another invocation/pact).
  const INVOCATIONS = {
    'Agonizing Blast': { min: 2, text: 'Add CHA to the damage of Eldritch Blast (your chosen Warlock cantrip).', fx: [{ type: 'dmgBonus', target: 'cantrip', spells: ['Eldritch Blast'], value: 'chaRaw' }] },
    'Armor of Shadows': { min: 1, spells: { 1: ['Mage Armor'] }, spellsAtWill: true, text: 'Cast Mage Armor on yourself at will (AC 13 + DEX without armor).', fx: [{ type: 'acBase', add: ['dex'], base: 13, shield: true }] },
    'Ascendant Step': { min: 5, spells: { 5: ['Levitate'] }, spellsAtWill: true, text: 'Cast Levitate on yourself at will.' },
    "Devil's Sight": { min: 2, text: 'See normally in magical and nonmagical Darkness within 120 ft.', fx: [{ type: 'sense', value: "Devil's Sight 120ft" }] },
    'Devouring Blade': { min: 12, needs: 'Thirsting Blade', text: 'Extra Attack from Thirsting Blade gives two extra attacks.', fx: [{ type: 'attacks', value: 3 }] },
    'Eldritch Mind': { min: 1, text: 'Advantage on CON saves to keep Concentration.', fx: [{ type: 'adv', target: 'save_vs_concentration' }] },
    'Eldritch Smite': { min: 5, needs: 'Pact of the Blade', act: 'free', text: 'Once per turn on a pact-weapon hit, spend a Pact slot: +1d8 Force + 1d8 per slot level, and knock a Huge or smaller target Prone. Press to arm it for your next hit; it is also used automatically on a critical hit.', hook: 'eldritchSmite', use: { arm: true } },
    'Eldritch Spear': { min: 2, text: 'A damage cantrip\'s range becomes 30 ft x Warlock level.' },
    'Fiendish Vigor': { min: 2, spells: { 2: ['False Life'] }, spellsAtWill: true, text: 'Cast False Life on yourself at will; you get the highest number on its dice (12 Temp HP).', act: 'magic', use: { tempHp: '12' } },
    'Gaze of Two Minds': { min: 5, text: 'Perceive through a willing creature\'s senses.' },
    'Gift of the Depths': { min: 5, spells: { 5: ['Water Breathing'] }, spellsFree: true, text: 'Breathe underwater, Swim Speed; Water Breathing once per Long Rest.' },
    'Gift of the Protectors': { min: 9, needs: 'Pact of the Tome', text: 'Creatures named in your Book of Shadows drop to 1 HP instead of 0 (once each per Long Rest).' },
    'Investment of the Chain Master': { min: 5, needs: 'Pact of the Chain', text: 'Your familiar gains a fly or swim speed, uses your save DC, and can attack as a Bonus Action.' },
    'Lessons of the First Ones': { min: 2, repeatable: true, text: 'Gain an Origin feat.' },
    'Lifedrinker': { min: 9, needs: 'Pact of the Blade', text: 'Once per turn on a pact-weapon hit, +1d6 Necrotic, Psychic or Radiant damage, and you can spend a Hit Die to heal.', hook: 'lifedrinker' },
    'Mask of Many Faces': { min: 2, spells: { 2: ['Disguise Self'] }, spellsAtWill: true, text: 'Cast Disguise Self at will.' },
    'Master of Myriad Forms': { min: 5, spells: { 5: ['Alter Self'] }, spellsAtWill: true, text: 'Cast Alter Self at will.' },
    'Misty Visions': { min: 2, spells: { 2: ['Silent Image'] }, spellsAtWill: true, text: 'Cast Silent Image at will.' },
    'One with Shadows': { min: 5, spells: { 5: ['Invisibility'] }, spellsAtWill: true, text: 'In Dim Light or Darkness, cast Invisibility on yourself without a slot.' },
    'Otherworldly Leap': { min: 2, spells: { 2: ['Jump'] }, spellsAtWill: true, text: 'Cast Jump on yourself at will.' },
    'Pact of the Blade': { min: 1, text: 'Conjure a pact weapon; use CHA for its attack and damage rolls; it can deal Necrotic, Psychic or Radiant damage.', fx: [{ type: 'pactWeapon' }] },
    'Pact of the Chain': { min: 1, spells: { 1: ['Find Familiar'] }, spellsAtWill: true, text: 'Find Familiar with special forms; the familiar can attack with its Reaction.' },
    'Pact of the Tome': { min: 1, text: 'Book of Shadows: three cantrips and two level 1 rituals.' },
    'Repelling Blast': { min: 2, text: 'A Warlock cantrip hit can push a Large or smaller creature 10 ft.' },
    'Thirsting Blade': { min: 5, needs: 'Pact of the Blade', text: 'Attack twice with your pact weapon with the Attack action.', fx: [{ type: 'attacks', value: 2 }] },
    'Visions of Distant Realms': { min: 9, spells: { 9: ['Arcane Eye'] }, spellsAtWill: true, text: 'Cast Arcane Eye at will.' },
    'Whispers of the Grave': { min: 7, spells: { 7: ['Speak with Dead'] }, spellsAtWill: true, text: 'Cast Speak with Dead at will.' },
    'Witch Sight': { min: 15, text: 'Truesight 30 ft.', fx: [{ type: 'sense', value: 'Truesight 30ft' }] }
  };
  const METAMAGIC = {
    'Careful Spell': '1 SP: chosen creatures succeed on the spell\'s save (and take no damage from half-damage spells).',
    'Distant Spell': '1 SP: double the range (touch becomes 30 ft).',
    'Empowered Spell': '1 SP: reroll up to CHA-mod damage dice.',
    'Extended Spell': '1 SP: double the duration; Advantage on Concentration saves for it.',
    'Heightened Spell': '2 SP: one target has Disadvantage on its first save.',
    'Quickened Spell': '2 SP: cast a 1-action spell as a Bonus Action.',
    'Seeking Spell': '1 SP: reroll a missed spell attack.',
    'Subtle Spell': '1 SP: no Verbal, Somatic or Material components.',
    'Transmuted Spell': '1 SP: change the damage type (acid, cold, fire, lightning, poison, thunder).',
    'Twinned Spell': '1 SP: a single-target spell gets one more target (by upcasting by one level).'
  };

  // ------------------------------------------------------------------
  // HOOK CODE FROM PACKS
  // ------------------------------------------------------------------
  // A .js pack can program its own triggers: F.addHooks({ divineFury: { onHit(h, ctx, parts, e) {...} } }, { source }).
  // A feature (or its chosen option) names one with hook: 'divineFury'. Handlers get the same host h as the
  // rules below, and e, the profile entry of the feature that named the hook. Events:
  //   attackMods(h, ctx, out)   defenseMods(h, ctx, out)   onHit(h, ctx, parts)   onMiss(h, ctx, parts)
  //   onRoll(h, s) / onFail(h, s)    any d20 Test / a failed one; s = {kind, o, d20, total, notes, fails(), nat1, hit()}
  //   onDamaged(h, s, ctx)      s = {parts, total, notes, reduceBy(n), scaleAll(fn)}
  //   onDropToZero(h, ctx) -> HP to stay at     onInitiative / onTurnStart / onTurnEnd (h, out)
  //   onRest(h, kind, out)      condImmune(h, out)      onUse(h, x)   x = {u, opt, use, label, env}
  //   derive(p, e)              extra numbers for the profile
  // A pack can't replace a hook the rules already program.
  const CODE = {};
  let clearProfiles = () => {};   // set by the engine adapter below (its profile cache)
  function addHooks(defs, meta = {}) {
    const added = [];
    Object.entries(defs || {}).forEach(([name, d]) => { if (!d || typeof d !== 'object' || (CODE[name] && CODE[name].pack !== (meta.source || 'pack'))) return; CODE[name] = Object.assign({}, d, { pack: meta.source || 'pack' }); added.push(name); });
    clearProfiles();
    return added;
  }
  // failDie: a feature with its own uses that adds a die to a failed d20 Test of yours when the die could still turn it
  // (Arcane Omens: a failed save, +1d4, a Reaction). On the feature: hook: 'failDie', failDie: { kind: 'save' | [kinds],
  // abil: [abilities], dice: '1d4' (or 'WIS': the modifier, minimum 1), reaction: true }. The feature's switch on the card
  // decides for a Player character (keep, use, ask); Auto characters use it.
  CODE.failDie = {
    asks: (p, e) => (e && e.def && e.def.failDie ? [{ name: e.name, res: e.name }] : []),
    onFail(h, s, b, e) {
      const d = e && e.def && e.def.failDie; if (!d || !s || s.o.dc === undefined) return;
      if (![].concat(d.kind || 'save').includes(s.kind) || (d.abil && ![].concat(d.abil).includes(s.o.ability))) return;
      if (left(h, e.name) < 1 || (d.reaction && !h.reactionFree())) return;
      const flat = /^(STR|DEX|CON|INT|WIS|CHA)$/.test(d.dice) ? Math.max(1, h.p.mods[d.dice.toLowerCase()] || 0) : 0;
      if (s.o.dc - s.total > (flat || diceMax(d.dice))) return;                      // out of the die's reach: kept
      if (h.askReroll ? !h.askReroll(e.name, { kind: s.kind, d20: s.d20, total: s.total, dc: s.o.dc, ability: s.o.ability }) : !h.auto) return;
      const n = flat || h.roll(d.dice).total;
      if (d.reaction) h.useReaction(); h.spend(e.name, 1); s.total += n; s.notes.push(`${e.name} +${n}${d.reaction ? ' (Reaction)' : ''}`);
    }
  };
  function removeHooks(source) { Object.keys(CODE).forEach(n => { if (CODE[n].pack === source) delete CODE[n]; }); clearProfiles(); }
  // Runs one event for every feature of the profile whose hook has code for it.
  function ext(h, ev, a, b) { const xs = h.p.ext; if (!xs || !xs.length) return; for (let i = 0; i < xs.length; i++) { const fn = xs[i].code[ev]; if (fn) fn(h, a, b, xs[i].e); } }

  // ------------------------------------------------------------------
  // LOOKUPS
  // ------------------------------------------------------------------
  const tag = (list, src) => list.map(f => Object.assign({}, f, src));
  function classFeatures(cls) { return tag(CLASSES[cls] || [], { cls, source: cls }); }
  function subclassFeatures(sub) { const s = SUBCLASSES[sub]; return s ? tag(s.features, { cls: s.cls, sub, source: sub }) : []; }
  function speciesTraits(sp) { return tag(SPECIES[sp] || [], { species: sp, source: sp }); }
  // A feat name with a parenthesis keeps its option: "Magic Initiate (Cleric)".
  function featDef(name) {
    const base = String(name || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '').trim();
    const def = FEATS[base];
    return def ? Object.assign({ name: base, feat: true }, def) : null;
  }
  // Packs (your own books, kept in modules/private/) add feats: F.addFeats({ 'Tough': {...} }, { source: 'PHB 2024' }).
  // A pack can't replace an SRD feat. Returns the names added.
  const PACKS = {};
  function addFeats(defs, meta = {}) {
    const src = meta.source || 'pack', added = [];
    Object.entries(defs || {}).forEach(([name, def]) => { if (FEATS[name] && !FEATS[name].pack) return; FEATS[name] = Object.assign({}, def, { pack: src }); added.push(name); });
    PACKS[src] = (PACKS[src] || []).concat(added.filter(n => !(PACKS[src] || []).includes(n)));
    return added;
  }
  // Which feats a character may take at a given level (category rules + prerequisites).
  function featOptions(d, level, opts = {}) {
    const lvl = level || 1, scores = abilScores(d), has = new Set(featsOf(d).map(f => f.name));
    let training;
    const epic = lvl >= 19 && opts.epic;
    return Object.entries(FEATS).filter(([name, f]) => {
      if (!f.repeatable && has.has(name)) return false;
      if (f.cat === 'fightingStyle') return !!opts.fightingStyle;
      if (f.cat === 'epic') return lvl >= 19;
      if (f.level && lvl < f.level) return false;
      if (f.prereq && f.prereq.any && !Object.entries(f.prereq.any).some(([a, v]) => scores[a] >= v)) return false;
      if (f.prereq && f.prereq.caster && !d.spellAbility) return false;
      // armor: training needed first (Heavily Armored needs Medium); no class table (homebrew) means nothing is checked
      if (f.prereq && f.prereq.armor && (training = training === undefined ? derive(d).training : training) && !training[f.prereq.armor]) return false;
      // species: one of these names as a word of d.race ('Elf' takes 'Wood Elf'); feat: one of these feats taken (Strike of the Giants)
      const anyOf = v => [].concat(v === undefined ? [] : v);
      const words = x => ` ${String(x || '').toLowerCase().trim().replace(/\s+/g, ' ')} `;
      if (f.prereq && f.prereq.species !== undefined && !anyOf(f.prereq.species).some(sp => words(d.race).includes(words(sp)))) return false;
      if (f.prereq && f.prereq.feat !== undefined && !anyOf(f.prereq.feat).some(n => has.has(baseOf(n)))) return false;
      return !epic || true;
    }).map(([name, f]) => Object.assign({ name }, f));
  }

  // ------------------------------------------------------------------
  // PROFILE: everything a character's features add up to, from the sheet's saved JSON
  // ------------------------------------------------------------------
  function abilScores(d) { const s = {}; ABILS.forEach(a => { s[a] = parseInt((d.stats || {})[a]) || 10; }); return s; }
  // Origin feat of each background (2024 SRD); js/data.js BACKGROUNDS wins when it's loaded.
  // Content packs add theirs here too (engine/content.js, backgrounds), for pages without js/data.js (engine.html).
  const BG_FEATS = { Acolyte: 'Magic Initiate (Cleric)', Criminal: 'Alert', Sage: 'Magic Initiate (Wizard)', Soldier: 'Savage Attacker' };
  function bgFeat(bg) { const B = typeof BACKGROUNDS !== 'undefined' ? BACKGROUNDS : null; return (B && B[bg] && B[bg].feat) || BG_FEATS[bg] || null; }
  // Feats the character has: d.feats (picked on the sheet), "Feat: X" trackers (background, or typed by hand),
  // and the background's origin feat. A feat taken more than once (ASI) is kept once per level.
  function featsOf(d) {
    const out = [];
    const seen = new Set();
    const add = (name, extra) => {
      const def = featDef(name); if (!def) return;
      const key = def.repeatable ? name + '|' + (extra.level || '') + '|' + (extra.n || '') : def.name;
      if (seen.has(key) || (!def.repeatable && out.some(f => f.name === def.name))) return;
      seen.add(key); out.push(Object.assign({ name: def.name, full: name, def }, extra));
    };
    (d.feats || []).forEach(f => add(typeof f === 'string' ? f : f.name, typeof f === 'string' ? {} : f));
    (d.trackers || []).forEach(t => { if (/^Feat:\s*/.test(t.name || '')) add(t.name.replace(/^Feat:\s*/, ''), { source: 'tracker' }); });
    const bf = d.bg && bgFeat(d.bg);
    // The background's feat is already there when a tracker names it, with or without its option ("Feat: Magic Initiate")
    if (bf && !out.some(f => f.full === bf || (f.name === baseOf(bf) && (!featDef(bf).repeatable || (f.source === 'tracker' && f.full === f.name))))) add(bf, { source: 'background' });
    return out;
  }
  // "Feat: X" trackers whose feat isn't in the SRD data (so nothing is automated for them).
  function unknownFeats(d) { return (d.trackers || []).map(t => (String(t.name || '').match(/^Feat:\s*(.+)$/) || [])[1]).filter(n => n && !featDef(n)).map(baseOf); }
  const baseOf = n => String(n || '').replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '').trim();
  function armorOf(d, unarmoredAC) {
    const a = String(d.armor || '').toLowerCase();
    if (['none', 'light', 'medium', 'heavy'].includes(a)) return a;
    // Not set: guess from the AC box
    const ac = parseInt(d.ac) || 10, dex = mod(abilScores(d).dex);
    if (unarmoredAC && ac <= unarmoredAC) return 'none';
    return ac > 10 + dex + (d.shield ? 2 : 0) ? 'medium' : 'none';
  }

  // ------------------------------------------------------------------
  // MAGIC ITEMS: inventory entries that match an item from a content pack (SRDEngine.ITEMS) by id or name,
  // plus "+N" weapons, armor and shields by name. An item works while carried (qty > 0, not unequipped),
  // and, if it needs attunement, while attuned; an item marked held (Frost Brand) only while in the weapon set in hand.
  // ------------------------------------------------------------------
  const normName = n => String(n || '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
  // Item lookup by name, indexed once per set of loaded items (packs can add items at any time)
  let byName = null, byNameKey = -1, byNameRef = null;
  function itemIndex() {
    const I = E.ITEMS || {}, k = Object.keys(I).length;
    if (!byName || k !== byNameKey || I !== byNameRef) { byName = new Map(); Object.values(I).forEach(x => { const n = normName(x.name); if (n && !byName.has(n)) byName.set(n, x); }); byNameKey = k; byNameRef = I; }
    return byName;
  }
  function itemDef(entry) {
    const I = E.ITEMS || {}; if (!entry) return null;
    if (entry.itemId && I[entry.itemId]) return I[entry.itemId];
    const n = normName(entry.name); if (!n) return null;
    return itemIndex().get(n) || null;
  }
  // Magic weapon items, longest name first (for "Giant Slayer Longsword" style weapon names)
  let weaponItems = null, weaponKey = -1;
  function weaponItemList() {
    const I = E.ITEMS || {}, k = Object.keys(I).length;
    // a generic one ("Vicious Weapon", "Weapon of Warning") matches by the rest of its name ("Vicious Longsword", "Dagger of Warning")
    if (!weaponItems || k !== weaponKey) { weaponItems = Object.values(I).filter(x => x.type === 'weapon' || x.weapon || x.type === 'staff' || (x.type === 'rod' && x.bonus))
      .flatMap(x => { const n = normName(x.name), stem = n.replace(/\bweapon\b/, '').replace(/\s+/g, ' ').trim(); return stem !== n && stem.length >= 4 ? [[n, x], [stem, x]] : [[n, x]]; }).sort((a, b) => b[0].length - a[0].length); weaponKey = k; }
    return weaponItems;
  }
  const itemActive = (entry, def) => (entry.qty === undefined || entry.qty > 0) && entry.equipped !== false && entry.worn !== false && (!def || !def.attune || !!entry.attuned);
  const ignites = def => !!(def && ((def.weapon && def.weapon.ignite) || /^flame tongue\b/i.test(def.name || '')));
  // A magic weapon on the sheet's weapon list: the pack item whose name it contains ("Giant Slayer Longsword").
  function weaponItem(d, w) {
    const I = E.ITEMS || {}, n = normName(w && w.name); if (!n) return null;
    const def = (w.itemId && I[w.itemId]) || (weaponItemList().find(([wn]) => n.includes(wn)) || [])[1];
    if (!def) return null;
    const inv = (d.inventory || []).find(e => itemDef(e) === def);
    const attuned = !def.attune || !!w.attuned || !!(inv && inv.attuned);
    return { def, active: attuned, inv };
  }
  // Item mods (the engine's effect format) as profile effects
  function itemFx(def) {
    const out = [].concat(def.fx || []).map(x => Object.assign({}, x)), m = def.mods || {};
    if (m.acBonus) out.push(Object.assign({ type: 'ac', value: m.acBonus }, def.type === 'shield' ? { when: 'shield' } : {}));   // a shield's own bonus only while you hold a Shield (Shield of the Cavalier)
    if (m.saveBonus) out.push({ type: 'save', target: 'all', value: m.saveBonus });
    if (m.attackBonus) out.push({ type: 'toHit', target: 'any', value: m.attackBonus });
    if (m.damageBonus) out.push({ type: 'dmgBonus', target: 'weapon', value: m.damageBonus });
    if (m.speedBonus) out.push({ type: 'speed', value: m.speedBonus });
    if (m.resist) out.push({ type: 'resist', value: [].concat(m.resist) });
    if (m.immune) out.push({ type: 'immune', value: [].concat(m.immune) });
    [].concat(m.advSaves || []).forEach(a => out.push({ type: 'adv', target: `save_${a}` }));
    [].concat(m.advSkills || []).forEach(k => out.push({ type: 'adv', target: `skill_${k}` }));
    [].concat(m.advChecks || []).forEach(a => out.push({ type: 'adv', target: `check_${a}` }));   // Enhance Ability
    // "+N to spell attack rolls" (Rod of the Pact Keeper, Wand of the War Mage): the item's DC bonus, its +N name, or its text
    if (/spell attack rolls/i.test(def.text || '')) { const v = (out.find(x => x.type === 'spellDC') || {}).value || +((/\+(\d)\b/.exec(def.name || '') || [])[1]) || +((/\+(\d) bonus to spell attack/i.exec(def.text) || [])[1]) || 0; if (v && !out.some(x => x.type === 'spellAtk')) out.push({ type: 'spellAtk', value: v }); }
    if (def.type === 'armor' && def.bonus) out.push({ type: 'ac', value: def.bonus, when: 'armor' });
    if (def.type === 'shield' && def.bonus) out.push({ type: 'ac', value: def.bonus, when: 'shield' });
    return out;
  }
  // A spell's effect mods (engine/spells.js effect.mods) as profile effects: AC, Mage Armor's base, Barkskin's floor, Max HP,
  // d20 dice (Bless, Bane, Guidance: type 'd20Dice'), condition immunity, and what attackers get (attackersAdv/Dis).
  const CONDS = ['blinded', 'charmed', 'deafened', 'frightened', 'grappled', 'incapacitated', 'invisible', 'paralyzed', 'petrified', 'poisoned', 'prone', 'restrained', 'stunned', 'unconscious', 'exhaustion'];
  function spellFx(m) {
    const imm = [].concat(m.immune || []), isC = x => CONDS.includes(String(x).toLowerCase()), dm = imm.filter(x => !isC(x)), ci = imm.filter(isC);
    const out = itemFx({ mods: Object.assign({}, m, { immune: dm.length ? dm : undefined }) });
    if (ci.length) out.push({ type: 'condImmune', value: ci });
    if (m.acBase) out.push({ type: 'acBase', add: ['dex'], base: m.acBase, shield: true });
    if (m.acMin) out.push({ type: 'acMin', value: m.acMin });
    if (m.maxHp) out.push({ type: 'hp', value: m.maxHp });
    [['attackBonusDice', 'attack'], ['saveBonusDice', 'save'], ['checkBonusDice', 'check']].forEach(([k, t]) => { if (m[k]) out.push({ type: 'd20Dice', target: t, value: m[k] }); });
    if (m.attackersAdv) out.push({ type: 'attackers', value: 'adv' }); if (m.attackersDis) out.push({ type: 'attackers', value: 'dis' });
    // a potion's or an item's effect on you: an ability score (Giant Strength), a Fly/Swim/Climb Speed ('speed': your Speed), a sense
    Object.entries(m.abilSet || {}).forEach(([a, v]) => out.push({ type: 'abilSet', target: a, value: v }));
    [['flySpeed', 'Fly'], ['swimSpeed', 'Swim'], ['climbSpeed', 'Climb']].forEach(([k, n]) => { if (m[k]) out.push({ type: 'sense', value: m[k] === 'speed' ? `${n} Speed equal to your Speed` : `${n} Speed ${m[k]} ft` }); });
    [].concat(m.sense || []).forEach(v => out.push({ type: 'sense', value: v }));
    return out;
  }
  const ARMOR_WORDS = /\b(armor|armour|mail|plate|leather|hide|breastplate|splint|scale|padded)\b/;
  // An item whose magic works only while you hold it (def.held: Frost Brand): its weapon row is in the weapon set in hand
  // (d.equip, js/equipment.js), linked to this line or the same pack item. A save without weapon sets: carried is enough.
  function inHand(d, entry, def) {
    const e = d.equip; if (!e || !e.sets) return true;
    const s = e.sets[e.active] || {}, ids = [s.main, s.off].filter(x => x != null).map(String);
    return (d.weapons || []).some(w => ids.includes(String(w.id)) && ((w.invId != null && String(w.invId) === String(entry.id)) || (weaponItem(d, w) || {}).def === def));
  }
  function itemsOf(d) {
    const out = [];
    (d.inventory || []).forEach(entry => {
      const def = itemDef(entry);
      if (def) { if (itemActive(entry, def) && (!def.held || inHand(d, entry, def))) out.push({ name: def.name, def, entry }); return; }   // a weapon's own +N and extra damage come from the weapon list
      // "+1 Chain Mail", "Shield +2": magic armor and shields without a pack entry
      const m = String(entry.name || '').match(/\+([1-3])\b/); if (!m || !itemActive(entry, null)) return;
      const n = normName(entry.name), bonus = +m[1];
      if (/\bshield\b/.test(n)) out.push({ name: entry.name, def: { name: entry.name, type: 'shield', bonus, text: `+${bonus} AC while you hold it.` }, entry });
      else if (ARMOR_WORDS.test(n)) out.push({ name: entry.name, def: { name: entry.name, type: 'armor', bonus, text: `+${bonus} AC while you wear it.` }, entry });
    });
    return out;
  }

  // ------------------------------------------------------------------
  // MULTICLASSING (2024 PHB). d.classes = [{className, level, subClass}], the first one the starting class.
  // d.className / d.subClass / d.level stay filled (first class, its subclass, TOTAL level), so a save without
  // d.classes is one class at d.level. The class levels always add up to the character level: levels missing
  // from d.classes (a campaign level-up not yet given to a class) go to the first class, extra ones come off the
  // last class.
  // ------------------------------------------------------------------
  // Weapon proficiencies and armor training of each class (SRD 5.2.1): the first class's full list, the multiclass list
  // (PHB 2024) for every other class. Weapons: simple, martial, martialLight (Monk: Martial weapons with Light),
  // martialFL (Rogue: Martial weapons with Finesse or Light), martialFLT (Finesse, Light or Thrown). Armor: light, medium, heavy, shield.
  // A pack class gives its own row as training: [weapons, armor, what multiclassing into it gives].
  const TRAIN = {
    Barbarian: ['simple martial', 'light medium shield', 'martial shield'], Bard: ['simple', 'light', 'light'],
    Cleric: ['simple', 'light medium shield', 'light medium shield'], Druid: ['simple', 'light shield', 'light shield'],
    Fighter: ['simple martial', 'light medium heavy shield', 'martial light medium shield'], Monk: ['simple martialLight', '', ''],
    Paladin: ['simple martial', 'light medium heavy shield', 'martial light medium shield'], Ranger: ['simple martial', 'light medium shield', 'martial light medium shield'],
    Rogue: ['simple martialFL', 'light', 'light'], Sorcerer: ['simple', '', ''], Warlock: ['simple', 'light', 'light'], Wizard: ['simple', '', '']
  };
  // Feats, subclass features and options that give training (matched by name; Protector and Warden are Divine and Primal Order choices)
  const TRAIN_FROM = { 'Martial Weapon Training': 'martial', 'Lightly Armored': 'light shield', 'Moderately Armored': 'medium', 'Heavily Armored': 'heavy',
    'Martial Training': 'martial medium shield', 'Protector': 'martial heavy', 'Warden': 'martial medium' };
  function trainingOf(d, classes, list) {
    const rowOf = cn => TRAIN[cn] || (PACK_CLASSES[cn] || {}).training;
    if (!classes.length || !rowOf(classes[0].className)) return null;
    const t = {}, add = s => String(s || '').split(' ').filter(Boolean).forEach(k => { t[k] = true; });
    classes.forEach((c, i) => { const row = rowOf(c.className); if (!row) return; if (i === 0) { add(row[0]); add(row[1]); } else add(row[2]); });
    // a pack feature or chosen option can name its own: training: 'light shield'
    list.forEach(e => { add(TRAIN_FROM[e.name]); add(e.def.training); if (e.choice) { add(TRAIN_FROM[e.choice.name]); add(e.choice.training); } });
    return t;
  }
  // Is the character proficient with this weapon? (unknown weapons, Unarmed Strikes and improvised ones are judged elsewhere)
  function weaponTrained(p, wi, ranged) {
    const t = p.training; if (!t || !wi || (wi.cat !== 'simple' && wi.cat !== 'martial')) return true;
    if (p.pactWeapon && !ranged) return true;          // Pact of the Blade: proficient with the pact weapon
    if (wi.cat === 'simple') return !!t.simple;
    return !!(t.martial || (t.martialBow && hasProp(wi, 'A') && /bow/i.test(wi.name || '')) || (t.martialLight && hasProp(wi, 'L')) || ((t.martialFL || t.martialFLT) && (hasProp(wi, 'L') || hasProp(wi, 'F'))) || (t.martialFLT && hasProp(wi, 'T')));
  }
  function classesOf(d = {}) {
    const total = Math.max(1, Math.min(20, parseInt(d.level) || 1));
    const raw = Array.isArray(d.classes) ? d.classes.filter(c => c && c.className && (parseInt(c.level) || 0) > 0) : [];
    if (raw.length < 2) return [{ className: d.className || (raw[0] && raw[0].className) || '', level: total, subClass: d.subClass || (raw[0] && raw[0].subClass) || '' }];
    const out = raw.map(c => ({ className: c.className, level: Math.min(20, parseInt(c.level) || 1), subClass: c.subClass || '' }));
    let sum = out.reduce((s, c) => s + c.level, 0);
    if (sum < total) out[0].level += total - sum;
    for (let i = out.length - 1; sum > total && i >= 0; i--) { const cut = Math.min(sum - total, out[i].level - (i === 0 ? 1 : 0)); out[i].level -= cut; sum -= cut; }
    return out.filter(c => c.level > 0);
  }
  // Spellcasting of each class: [progression, ability]. js/data.js CLASSES (and content packs) win when loaded.
  // Eldritch Knight and Arcane Trickster are one-third casters (Intelligence).
  const CASTERS = { Bard: ['full', 'cha'], Cleric: ['full', 'wis'], Druid: ['full', 'wis'], Sorcerer: ['full', 'cha'], Wizard: ['full', 'int'], Paladin: ['half', 'cha'], Ranger: ['half', 'wis'], Warlock: ['pact', 'cha'] };
  const THIRD_CASTERS = { 'Eldritch Knight': 'int', 'Arcane Trickster': 'int' };
  // A pack class's caster and training (engine/content.js fills it: this file's own CLASSES holds only feature lists)
  const PACK_CLASSES = F.PACK_CLASSES = F.PACK_CLASSES || {};
  function casterOf(cls, sub) {
    const C = PACK_CLASSES[cls] || null;
    if (C && C.caster) return Object.assign({ type: C.caster.type, ability: C.caster.ability }, C.caster.slots ? { slots: C.caster.slots } : {});   // slots: a class's own table (Tasha's Spellcaster sidekick)
    if (!C && CASTERS[cls]) return { type: CASTERS[cls][0], ability: CASTERS[cls][1] };
    if (sub && THIRD_CASTERS[sub]) return { type: 'third', ability: THIRD_CASTERS[sub] };
    const sc = sub && SUBCLASSES[sub];   // a pack subclass that casts as a one-third caster (caster: { type: 'third', ability })
    if (sc && sc.caster && sc.cls === cls) return { type: 'third', ability: sc.caster.ability };
    return null;
  }
  // Full-caster slot table (2024): row = caster level 1-20. The Multiclass Spellcaster table is the same table.
  const SLOT_TABLE = [[2], [3], [4, 2], [4, 3], [4, 3, 2], [4, 3, 3], [4, 3, 3, 1], [4, 3, 3, 2], [4, 3, 3, 3, 1], [4, 3, 3, 3, 2],
    [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 2, 1, 1, 1],
    [4, 3, 3, 3, 2, 1, 1, 1, 1], [4, 3, 3, 3, 3, 1, 1, 1, 1], [4, 3, 3, 3, 3, 2, 1, 1, 1], [4, 3, 3, 3, 3, 2, 2, 1, 1]];
  const PACT_TABLE = [[1, 1], [2, 1], [2, 2], [2, 2], [2, 3], [2, 3], [2, 4], [2, 4], [2, 5], [2, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [3, 5], [4, 5], [4, 5], [4, 5], [4, 5]];
  // Spell slots of a list of classes: { casterLevel, slots: [count per slot level 1..9] or null, pact: {count, level} or null }.
  // Caster level = full-caster levels + half of each Paladin/Ranger level (rounded up) + a third of each Eldritch Knight /
  // Arcane Trickster level (rounded down). A class that is the only one casting keeps its own table (2024 PHB: a lone
  // Paladin 1 has slots; an Eldritch Knight or Arcane Trickster's table is the full-caster row of a third of its level,
  // rounded up). Warlock Pact Magic is apart and never adds to the caster level.
  // The casting classes ({cls, sub, type, ability}) and the slots of all of them, in one pass (derive calls it every time).
  function castingOf(classes) {
    const casting = []; let cl = 0, pact = null;
    for (let i = 0; i < classes.length; i++) {
      const c = classes[i], k = casterOf(c.className, c.subClass); if (!k) continue;
      casting.push({ cls: c.className, sub: c.subClass, type: k.type, ability: k.ability, slots: k.slots });
      if (k.type === 'pact') { const r = PACT_TABLE[Math.min(20, c.level) - 1]; pact = { count: r[0], level: r[1] }; continue; }
      cl += k.type === 'full' ? c.level : k.type === 'half' ? Math.ceil(c.level / 2) : k.type === 'third' ? Math.floor(c.level / 3) : 0;
    }
    const solo = casting.filter(k => k.type !== 'pact');
    if (solo.length === 1 && solo[0].type === 'third') { const lv = (classes.find(c => c.className === solo[0].cls) || {}).level || 0; cl = lv >= 3 ? Math.ceil(lv / 3) : 0; }
    cl = Math.min(20, cl);
    // a lone class with its own slot table (Tasha's Spellcaster sidekick): that table's row for its level
    if (solo.length === 1 && solo[0].slots) { const lv = Math.min(20, (classes.find(c => c.className === solo[0].cls) || {}).level || 0); const row = lv > 0 ? solo[0].slots[lv - 1] : null; return { casting, slotInfo: { casterLevel: cl, slots: row && row.length ? row.slice() : null, pact } }; }
    return { casting, slotInfo: { casterLevel: cl, slots: cl > 0 ? SLOT_TABLE[cl - 1].slice() : null, pact } };
  }
  function spellSlotsFor(classes) { return castingOf(classes || []).slotInfo; }

  function derive(d = {}) {
    const level = Math.max(1, Math.min(20, parseInt(d.level) || 1));
    const pb = pbFor(level), scores = abilScores(d), mods = {};
    ABILS.forEach(a => { mods[a] = mod(scores[a]); });
    const ctx = { level, pb, mods };
    const choices = d.choices || {};
    const on = new Set((d.trackers || []).filter(t => t.isToggledOn).map(t => String(t.name).replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '')));
    (d.fxOn || []).forEach(n => on.add(n));
    const list = [];
    // Each class's features scale with that class's level (its own ctx); feats, species and items with the character level.
    // A single class uses the one ctx, so its profile is what it always was.
    const classes = classesOf(d), multi = classes.length > 1, classLv = {}, ctxs = [ctx], ctxByClass = {};
    if (!multi) { classLv[classes[0].className] = level; ctxByClass[classes[0].className] = ctx; }
    else {
      classes.forEach(c => { classLv[c.className] = (classLv[c.className] || 0) + c.level; });
      Object.keys(classLv).forEach(cn => { const lv = classLv[cn], cx = lv === level ? ctx : { level: lv, pb, mods }; if (cx !== ctx) ctxs.push(cx); ctxByClass[cn] = cx; });
    }
    const hide = (o, k, v) => { Object.defineProperty(o, k, { value: v, enumerable: false, configurable: true, writable: true }); return o; };
    // a chosen option with its own resource (a species trait choice: the feature tracks it) or its own button (Rage of the Wilds: Eagle)
    const withOpt = (f, o) => o.uses === undefined && !o.use && !o.act ? f : Object.assign({}, f, o.uses !== undefined ? { uses: o.uses, recharge: o.recharge } : {}, o.use ? { use: o.use } : {}, o.act ? { act: o.act } : {});
    const pick = (f, cx = ctx) => {
      if ((f.level || 1) > cx.level) return;
      const entry = { name: f.name, source: f.source, def: f, choice: null };
      if (f.choices) {
        const ch = choices[f.name];
        const opt = f.choices.find(c => c.name === ch);
        if (opt) entry.choice = opt;
        if (opt) entry.def = withOpt(f, opt);
      }
      list.push(cx === ctx ? entry : hide(entry, 'ctx', cx));   // only another class's level is kept (no cost for one class)
    };
    const seenCls = {};
    classes.forEach(c => {
      const cx = ctxByClass[c.className] || ctx;
      if (!seenCls[c.className]) { seenCls[c.className] = 1; classFeatures(c.className).forEach(f => pick(f, cx)); }
      if (c.subClass) subclassFeatures(c.subClass).forEach(f => pick(f, cx));
    });
    speciesTraits(d.race).forEach(f => pick(f));
    const feats = featsOf(d);
    feats.forEach(f => {
      // "the ability you raised with this feat" ($choice in a DC, $choiceMod in uses): the ability picked with it
      const def = ABILS.includes(f.choice) && /"\$choice(Mod)?"/.test(JSON.stringify(f.def)) ? JSON.parse(JSON.stringify(f.def).replace(/"\$choice"/g, `"${f.choice}"`).replace(/"\$choiceMod"/g, `"${f.choice}Mod"`)) : f.def;
      const e = { name: f.name, source: 'feat', def, choice: null, feat: f };
      if (def.choices) e.choice = def.choices.find(c => c.name === choices[f.n > 1 ? `${f.name} #${f.n}` : f.name]) || null;   // picked at Sync (a second copy: "Name #2")
      if (e.choice) e.def = withOpt(def, e.choice);
      list.push(e);
    });
    // Fighting Style picks are feats too (stored as choices), also the style a feat grants (Fighting Initiate: choices['Fighting Initiate']).
    ['Fighting Style', 'Additional Fighting Style'].concat(feats.filter(f => f.def.style).map(f => f.name)).forEach(k => { const v = choices[k]; if (v && FEATS[v] && !list.some(f => f.name === v)) list.push({ name: v, source: 'feat', def: Object.assign({ name: v, feat: true }, FEATS[v]), choice: null }); });
    // invocations: a Warlock's, and the ones a feat grants under its own name (Eldritch Adept: choices['Eldritch Adept'])
    const invs = [...new Set([].concat(choices['Eldritch Invocations'] || [], ...feats.filter(f => f.def.invocations).map(f => choices[f.name] || [])))];
    invs.forEach(n => { const iv = INVOCATIONS[n]; if (iv) list.push({ name: n, source: 'invocation', def: Object.assign({ name: n }, iv), choice: null }); });
    // Magic items you carry (and are attuned to, when they need it)
    const items = itemsOf(d);
    items.forEach(it => {
      const def = it.def, use = def.use || {};
      const fd = { name: it.name, text: def.text || '', fx: itemFx(def), item: true, training: def.training };
      // Charges come back on a Long Rest (the app's dawn): all of them, or def.recharge dice of them ('1d6+1'); 'never': they don't.
      if (def.charges) { const rc = def.recharge; fd.uses = def.charges; fd.recharge = rc === 'short' || rc === 'never' ? rc : 'long'; if (rc && !['dawn', 'long', 'short', 'never'].includes(rc)) fd.regain = String(rc); }
      if (use.heal || use.tempHp || use.self) { fd.act = use.act || (def.type === 'potion' ? 'bonus' : 'magic'); fd.use = Object.assign({}, use.heal ? { heal: use.heal } : {}, use.tempHp ? { tempHp: use.tempHp } : {}, use.self ? { self: use.self } : {}); }
      // What its charges do (def.options, modules/PACKS.md): each a button on the item's card. A spell (cast) pays its own
      // casting time when it is cast (js/features-ui.js castFromItem), so it is free here; one option alone needs no window.
      // use.apply: what a one-use item does when it is used (a feature use block: a save with damage, an effect on yourself...)
      else if (use.apply) { fd.act = use.act || (def.type === 'potion' ? 'bonus' : 'magic'); fd.use = Object.assign({}, use.apply); }
      else if (Array.isArray(def.options) && def.options.length) {
        // cost 0: at will (free: no charge is spent). lvl: the spell is cast at that level (Staff of Power's Fireball). up: up to that many
        // extra charges, a slot level each. An item without charges: each option is at will (cost 0) or has its own uses (recharge 'dawn').
        const opts = def.options.map(o => Object.assign({ name: o.name, text: o.text || '', cost: o.cost === 0 || (!def.charges && o.uses === undefined) ? 0 : o.cost || 1, act: o.cast ? 'free' : (o.act || def.act || 'magic'),
          use: o.cast ? Object.assign({ cast: o.cast, dc: o.dc, atk: o.atk, up: o.up || 0, lvl: o.lvl }, o.use || {}) : Object.assign({}, o.use || {}) }, o.cost === 0 || (!def.charges && o.uses === undefined) ? { free: true } : {}, o.uses !== undefined ? { uses: o.uses, recharge: o.recharge || 'dawn' } : {}));
        if (opts.length > 1 || !def.charges) { fd.act = opts.every(o => o.act === opts[0].act) ? opts[0].act : 'free'; fd.options = opts; }
        else { const o = opts[0]; fd.act = o.act; fd.use = Object.assign(o.text && !Object.keys(o.use).length ? { note: o.text } : {}, o.use, o.cost > 1 ? { cost: { res: it.name, n: o.cost } } : {}); }
      }
      // a one-use item with only rules text (an oil, a dust, a Spell Scroll): a Use button that spends it and shows the text
      if (!fd.use && !fd.options && use.consumable) { fd.act = use.act || (def.type === 'potion' ? 'bonus' : 'magic'); fd.use = { note: use.text || '' }; }
      // an item that asks a choice (Ioun Stone kind, Armor of Resistance type): the pick on its inventory line
      const c0 = Array.isArray(def.choices) ? def.choices.find(c => c.name === it.entry.choice) : null, ch = c0 ? Object.assign({}, c0, { fx: itemFx({ fx: c0.fx, mods: c0.mods }) }) : null;
      list.push({ name: it.name, source: 'item', def: ch ? withOpt(fd, ch) : fd, choice: ch, item: it.entry, itemDef: def });
    });

    // Spells and potions working on you now (d.spellFx [{ name, mods }], the mobile tracker's active effects): their mods as effects
    (d.spellFx || []).forEach(sf => list.push({ name: sf.name, source: 'spell', def: { name: sf.name, text: sf.text || '', fx: spellFx(sf.mods || {}) }, choice: null }));
    // Effects: passive fx + fx of chosen options + toggle fx when on (whenOn: only while that switch is on)
    const fx = [], hooks = {}, riders = [], extList = [];
    const live = x => !x.whenOn || [].concat(x.whenOn).some(n => on.has(n));
    // an effect of a class feature remembers its class's ctx (hidden, so the profile reads as before), for p.val
    const own = multi ? (e, x) => (e.ctx && e.ctx !== ctx ? hide(x, '_ctx', e.ctx) : x) : (e, x) => x;
    // effects of items and active effects are marked (hidden): their abil and Max HP aren't in the sheet's numbers yet
    const own0 = own, wornSrc = new Set(['item', 'spell']);
    list.forEach(e => {
      const own = wornSrc.has(e.source) ? (e2, x) => hide(own0(e2, x), '_worn', true) : own0;
      const src = e.choice ? `${e.name} (${e.choice.name})` : e.name;
      // a feat's "$choice" target is the ability picked with it (Resilient: the save you gain)
      (e.def.fx || []).forEach(x => { if (live(x)) fx.push(own(e, Object.assign({ src }, x, x.target === '$choice' ? { target: e.feat && e.feat.choice } : {}))); });
      if (e.choice) (e.choice.fx || []).forEach(x => { if (live(x)) fx.push(own(e, Object.assign({ src }, x))); });
      if (e.def.toggle && on.has(e.name)) (e.def.toggle.fx || []).forEach(x => fx.push(own(e, Object.assign({ src: e.name, toggled: true }, x))));
      const h = (e.choice && e.choice.hook) || e.def.hook;
      if (h) { hooks[h] = e; if (CODE[h]) extList.push({ e, code: CODE[h] }); }
      // riders of the feature, of its chosen option, and of the options you picked (maneuvers)
      if (e.def.rider) [].concat(e.def.rider).forEach(r => riders.push({ e, r, name: r.name || e.name }));
      if (e.choice && e.choice.rider) [].concat(e.choice.rider).forEach(r => riders.push({ e, r, name: r.name || `${e.name}: ${e.choice.name}` }));
      const picked = e.def.pick ? [].concat(choices[e.def.pick.key] || []) : null;
      if (e.def.options) e.def.options.forEach(o => {
        if (o.rider && (!picked || !picked.length || picked.includes(o.name))) [].concat(o.rider).forEach(r => riders.push({ e, r, name: r.name || o.name, option: o }));
        // effects of the options you learned (pick), and of those that need no pick
        if (o.fx && picked && (o.always || picked.includes(o.name))) o.fx.forEach(x => { if (live(x)) fx.push(own(e, Object.assign({ src: `${e.name} (${o.name})` }, x))); });
      });
    });
    const p = { level, pb, scores, mods, ctx, cls: d.className || '', sub: d.subClass || '', species: d.race || '', list, fx, hooks, riders, ext: extList, feats, choices, on, d, items,
      attuned: (d.inventory || []).filter(e => e.attuned && (e.qty === undefined || e.qty > 0)).length };
    p.has = name => list.some(e => e.name === name);
    // Multiclassing: the classes, the level in one class (0 if none) and that class's ctx (the character's when absent).
    p.classes = classes; p.multi = multi;   // classesOf() made these objects fresh for this profile
    p.classLevel = cn => classLv[cn] || 0;
    p.ctxOf = cn => ctxByClass[cn] || ctx;
    p.subs = classes.map(c => c.subClass).filter(Boolean);
    // Spellcasting per class (ability, save DC, attack bonus) and the spell slots of all the classes together.
    const cast = castingOf(classes);
    p.casting = cast.casting; p.slotInfo = cast.slotInfo;
    // Items that set an ability score while you're attuned (Gauntlets of Ogre Power: STR 19), when that's higher
    // +N to an ability up to a max (Belt of Dwarvenkind, Ioun Stone; abil): from items and effects only, the creator already put class and feat ones in the scores
    const con0 = mods.con;
    fx.forEach(x => { if (x.type !== 'abil' || !ABILS.includes(x.target) || !x._worn) return; const mx = x.max || 20; if (scores[x.target] < mx) { scores[x.target] = Math.min(mx, scores[x.target] + scale(x.value, ctx)); mods[x.target] = mod(scores[x.target]); } });
    p.abilSet = {};
    fx.filter(x => x.type === 'abilSet' && ABILS.includes(x.target)).forEach(x => { const v = scale(x.value, ctx); if (!p.abilSet[x.target] || v > p.abilSet[x.target].value) p.abilSet[x.target] = { value: v, src: x.src }; });
    Object.entries(p.abilSet).forEach(([a, x]) => { if (scores[a] < x.value) { scores[a] = x.value; mods[a] = mod(x.value); } });
    p.choice = name => (list.find(e => e.name === name) || {}).choice;
    // Breath Weapon's damage type 'ancestry': the dmgType of any species choice (Draconic Ancestry, a Gem Dragonborn's Gem Ancestry)
    p.ancestry = () => { const e = list.find(x => x.def && x.def.species && x.choice && x.choice.dmgType); return e ? e.choice.dmgType : null; };
    p.of = type => fx.filter(x => x.type === type);
    p.val = x => scale(x.value, x._ctx || ctx);
    // Weapon proficiencies and armor training (SRD 5.2.1 class tables; PHB 2024 multiclassing, feats and options).
    // null for a character whose class has no table (no class yet, a homebrew class): then nothing is checked.
    p.training = trainingOf(d, classes, list);
    // AC
    const bases = p.of('acBase');
    const shield = !!d.shield;
    const unarmored = bases.filter(b => !shield || b.shield).map(b => (b.base || 10) + b.add.reduce((s, a) => s + mods[a], 0) + (shield ? 2 : 0));
    const bestUnarmored = unarmored.length ? Math.max(...unarmored) : null;
    p.armor = armorOf(d, bestUnarmored);
    const typed = parseInt(d.ac) || 10;
    let ac = typed; const acWhy = [];
    if (p.armor === 'none' && bestUnarmored !== null && bestUnarmored > typed) { ac = bestUnarmored; acWhy.push(`${bases.find(b => (b.base || 10) + b.add.reduce((s, a) => s + mods[a], 0) + (shield ? 2 : 0) === bestUnarmored).src}`); }
    p.of('ac').forEach(x => { if (x.when === 'armor' && p.armor === 'none') return; if (x.when === 'noArmor' && p.armor !== 'none') return; if (x.when === 'mediumDex16' && (p.armor !== 'medium' || scores.dex < 16)) return; if (x.when === 'shield' && !shield) return; if (x.when === 'noArmorNoShield' && (p.armor !== 'none' || shield)) return; ac += p.val(x); acWhy.push(`${x.src} +${p.val(x)}`); });
    // A Shield without training gives no AC bonus (the AC box holds it, so it comes off here)
    if (shield && p.training && !p.training.shield) { ac -= 2; acWhy.push('Shield without training -2'); }
    // Armor without training: Disadvantage on Strength and Dexterity d20 Tests and no spellcasting (js/armor.js, js/utils.js d20Test)
    const worn = String(d.armor || '').toLowerCase();
    p.armorUntrained = p.training && ['light', 'medium', 'heavy'].includes(worn) && !p.training[worn]
      && !(d.inventory || []).some(i => i && i.worn && /\belven chain\b/i.test(i.name || '')) ? worn : null;   // Elven Chain: trained even without the training
    p.of('acMin').forEach(x => { if (ac < x.value) { ac = x.value; acWhy.push(`${x.src || 'effect'}: AC at least ${x.value}`); } });   // Barkskin
    p.ac = ac; p.acWhy = acWhy;
    p.acUnarmored = bestUnarmored === null ? null : { ac: bestUnarmored, src: bases.find(b => (!shield || b.shield) && (b.base || 10) + b.add.reduce((s, a) => s + mods[a], 0) + (shield ? 2 : 0) === bestUnarmored).src };   // what a feature's AC without armor would be (the sheet says so when armor is worse)
    // Speed
    // "0ft" is Speed 0 (it was read as 30). A hero that can't walk but flies ("0ft, fly 40") has its Speed built on the Fly Speed.
    const box = R().sheetSpeed(d.speed), baseSpeed = box.walk || box.fly || 0;
    let speed = baseSpeed;
    p.of('speed').forEach(x => { if (x.when === 'notHeavy' && p.armor === 'heavy') return; if (x.when === 'noArmor' && (p.armor !== 'none' || shield)) return; speed += p.val(x); });
    p.speed = speed; p.cantMove = !baseSpeed;   // cantMove: Speed 0 on the sheet; what adds to Speed doesn't get it moving (refresh)
    // Initiative
    p.initBonus = mods.dex + p.of('init').reduce((s, x) => s + p.val(x), 0);
    // Saves
    const saveProf = new Set(ABILS.filter(a => (d.saves || {})[a]));
    p.of('saveProf').forEach(x => [].concat(x.target).forEach(a => saveProf.add(a)));
    p.saveProf = [...saveProf];
    p.saveExtra = a => p.of('save').filter(x => x.target === 'all' || x.target === a).reduce((s, x) => s + p.val(x), 0);
    p.saveBonus = a => mods[a] + (saveProf.has(a) ? pb : 0) + p.saveExtra(a);
    // Advantage sources for a roll key ('save_dex', 'initiative', 'skill_athletics', 'save_vs_charmed'...)
    p.advFor = key => p.of('adv').filter(x => x.target === key).map(x => x.src);
    p.resist = [...new Set([].concat(...p.of('resist').map(x => x.value)))];
    p.immune = [...new Set([].concat(...p.of('immune').map(x => x.value)))];
    p.condImmune = [...new Set([].concat(...p.of('condImmune').map(x => x.value)))];
    p.attacks = Math.max(1, ...p.of('attacks').map(x => p.val(x)));
    p.critRange = Math.min(20, ...p.of('critRange').map(x => p.val(x)));
    p.hpBonus = p.of('hp').reduce((s, x) => s + p.val(x), 0);
    // Max HP the sheet doesn't hold yet: items' and effects' (Aid, Amulet of Health's CON): add it to the sheet's Max HP
    p.hpItems = p.of('hp').filter(x => x._worn).reduce((s, x) => s + p.val(x), 0) + level * (mods.con - con0);
    p.ignoreResist = [...new Set([].concat(...p.of('ignoreResist').map(x => x.value)).map(t => String(t).toLowerCase()))];   // Elemental Adept, Spellfire Adept: their type ignores Resistance
    p.jack = p.of('jack').length > 0;
    p.reliable = p.of('reliable').length > 0;
    p.evasion = p.of('evasion').length > 0;
    p.spellDC = p.of('spellDC').reduce((s, x) => s + p.val(x), 0);
    p.spellAtk = p.of('spellAtk').reduce((s, x) => s + p.val(x), 0);   // "+N to spell attack rolls" (Wand of the War Mage, Rod of the Pact Keeper)
    p.d20Dice = kind => p.of('d20Dice').filter(x => x.target === kind).map(x => ({ dice: x.value, src: x.src }));   // Bless +1d4, Bane -1d4
    p.attackers = p.of('attackers').map(x => ({ mode: x.value, src: x.src }));   // Blur, Holy Aura (dis); Faerie Fire on a foe (adv)
    p.masteries = Math.max(0, ...p.of('mastery').map(x => p.val(x))) + p.of('masteryExtra').reduce((s, x) => s + p.val(x), 0);
    p.senses = p.of('sense').map(x => x.value);
    p.martialArts = p.of('martialArts').length ? dice(p.of('martialArts')[0].value, p.of('martialArts')[0]._ctx || ctx) : null;
    if (p.martialArts) ctxs.forEach(cx => { cx.ma = p.martialArts; });
    // Martial Arts (DEX, the die, the Bonus Action strike) works only without armor and without a Shield (SRD 5.2.1); the die itself still feeds Deflect Attacks, Patient Defense...
    p.martialArtsOff = p.martialArts && (p.armor !== 'none' || shield) ? (p.armor === 'none' ? 'holding a Shield' : `wearing ${p.armor} armor`) : null;
    p.pactWeapon = p.of('pactWeapon').length > 0;
    p.attuneMax = 3; fx.forEach(x => { if (x.type === 'attune') p.attuneMax = Math.max(p.attuneMax, p.val(x)); });
    p.rageDamage = scale(RAGE_DMG, p.ctxOf('Barbarian'));
    if (hooks.naturesWard) { const land = p.choice('Circle of the Land Spells'); if (land && land.land && !p.resist.includes(land.land)) p.resist.push(land.land); }
    extList.forEach(x => { if (x.code.derive) x.code.derive(p, x.e); });
    return p;
  }

  // How a sheet weapon attacks with this profile: ability, to-hit, damage dice and bonus, properties.
  function weaponProfile(p, w = {}) {
    const mi = weaponItem(p.d || {}, w), base = mi && mi.def.weapon && mi.def.weapon.base;   // a magic weapon's kind (weapon.base, a staff is a Quarterstaff)
    const wi = weaponInfo(w.name) || (base && weaponInfo(base)) || (mi && (mi.def.type === 'staff') && weaponInfo('Quarterstaff')) || (w.range === 'ranged' ? { name: w.name, props: [], range: 'ranged', cat: 'unknown' } : { name: w.name, props: [], range: 'melee', cat: 'unknown' });
    const ranged = w.range ? w.range === 'ranged' : wi.range === 'ranged';
    // Improvised: an object ("Improvised ..."), or a melee weapon without the Thrown property thrown (1d4, 20/60)
    const thrownOdd = ranged && wi.range === 'melee' && wi.cat !== 'unknown' && wi.cat !== 'unarmed' && wi.cat !== 'improvised' && !hasProp(wi, 'T');
    const improvised = wi.cat === 'improvised' || thrownOdd;
    const brawler = improvised && ([].concat((p.d && p.d.feats) || []).some(f => /^(Feat:\s*)?Tavern Brawler\b/.test(typeof f === 'string' ? f : (f && f.name) || '')) || ((p.d && p.d.trackers) || []).some(t => /^(Feat:\s*)?Tavern Brawler\b/.test((t && t.name) || '')));
    const finesse = hasProp(wi, 'F') && !thrownOdd;
    let ability = w.ability || (ranged ? 'dex' : 'str');
    const why = [];
    // Monk: DEX with Unarmed Strikes and Monk weapons (Simple melee, Martial melee with Light)
    const monkWeapon = wi.cat === 'unarmed' || (!ranged && (wi.cat === 'simple' || (wi.cat === 'martial' && hasProp(wi, 'L'))));
    let dmgDice = thrownOdd ? '1d4' : (w.dmgDice || wi.dice || '1d4');
    // How it is held, from the sheet's weapon sets (js/equipment.js); null without sets (the Adventure page, old saves)
    const hands = typeof Equip !== 'undefined' && Equip.hands ? Equip.hands(p.d, w) : null;
    // Versatile: the larger die while the other hand is empty (unless the sheet's die was set by hand)
    const vDie = ((wi.props || []).find(x => x.startsWith('V:')) || '').slice(2);
    if (hands && hands.both && vDie && !ranged && dmgDice === (w.dmgDice || wi.dice) && (!w.dmgDice || w.dmgDice === wi.dice)) { dmgDice = vDie; why.push(`two-handed (Versatile ${vDie})`); }
    if (p.martialArts && monkWeapon && !p.martialArtsOff) {
      if (p.mods.dex > p.mods[ability]) { ability = 'dex'; why.push('Martial Arts: DEX'); }
      const cur = parseInt(String(dmgDice).split('d')[1]) || 1, ma = parseInt(p.martialArts.split('d')[1]);
      if (!/d/.test(dmgDice) || ma > cur) { dmgDice = p.martialArts; why.push(`Martial Arts die ${p.martialArts}`); }
    }
    if (finesse && p.mods.dex > p.mods[ability] && ability === 'str') { ability = 'dex'; why.push('Finesse: DEX'); }
    if (p.pactWeapon && !ranged && p.mods.cha > p.mods[ability] && wi.cat !== 'unarmed') { ability = 'cha'; why.push('Pact of the Blade: CHA'); }
    const untrained = !improvised && !weaponTrained(p, wi, ranged);
    let toHit = p.mods[ability] + (w.isProf === false || (improvised && !brawler) || untrained ? 0 : p.pb);
    if (untrained && w.isProf !== false) why.push(`no proficiency with ${wi.cat === 'martial' ? 'this Martial' : 'Simple'} weapon: no Proficiency Bonus`);
    if (improvised) why.push(thrownOdd ? `thrown ${wi.name}: an improvised weapon (1d4, 20/60)${brawler ? ', Tavern Brawler: proficient' : ', no Proficiency Bonus'}` : brawler ? 'improvised weapon: proficient (Tavern Brawler)' : 'improvised weapon: no Proficiency Bonus');
    p.of('toHit').forEach(x => { if ((x.target === 'ranged' && ranged) || (x.target === 'melee' && !ranged && x.toggled !== false) || x.target === 'any' || (x.target === 'unarmed' && wi.cat === 'unarmed')) { const v = p.val(x); toHit += v; why.push(`${x.src} +${v}`); } });
    let dmgBonus = p.mods[ability];
    const dmgWhy = [];
    p.of('dmgBonus').forEach(x => {
      const ok = x.target === `weapon_${ability}` || x.target === 'weapon' || (x.target === 'melee' && !ranged) || (x.target === 'ranged' && ranged)
        || (x.target === 'oneHanded' && !ranged && !hasProp(wi, '2') && !(hasProp(wi, 'V') && p.of('gwf').length && !p.d.shield)) || (x.target === 'thrown' && ranged && hasProp(wi, 'T')) || (x.target === 'unarmed' && wi.cat === 'unarmed');   // 'unarmed': Wraps of Unarmed Power (js/itemfx.js)
      if (ok) { const v = p.val(x); dmgBonus += v; dmgWhy.push(`${x.src} +${v}`); }
    });
    // Magic weapons: a pack item ("Giant Slayer Longsword") or "+N" in the name
    const plus = (mi && mi.active && (mi.def.bonus || (mi.def.weapon && mi.def.weapon.bonus))) || (+(String(w.name || '').match(/\+([1-3])\b/) || [])[1] || 0);
    if (plus) { toHit += plus; dmgBonus += plus; why.push(`magic +${plus}`); dmgWhy.push(`magic +${plus}`); }
    // a blade that has to be lit first (Flame Tongue: a Bonus Action lights it, another puts it out; js/itemfx.js): no extra damage while unlit
    const unlit = !!(mi && ignites(mi.def) && !w.lit);
    const extraDamage = mi && mi.active && !unlit ? [].concat((mi.def.weapon && mi.def.weapon.extraDamage) || []).map(x => Object.assign({ from: mi.def.name }, x)) : [];
    if (mi && mi.active && unlit) dmgWhy.push(`${mi.def.name}: not lit (no fire)`);
    if (mi && !mi.active) why.push(`${mi.def.name}: not attuned`);
    const twoHanded = hasProp(wi, '2') || (hasProp(wi, 'V') && (hands ? hands.both : !w.offHand));
    // Weapon Mastery: the weapons picked at Sync (choices['Weapon Mastery']); with no picks yet, any weapon.
    const picks = [].concat((p.choices || {})['Weapon Mastery'] || []);
    const mastery = p.masteries > 0 && wi.mastery && !improvised && (!picks.length || picks.some(n => String(n).toLowerCase() === String(wi.name).toLowerCase())) ? wi.mastery : null;
    const out = { name: w.name, info: wi, ability, ranged, finesse, light: hasProp(wi, 'L'), heavy: hasProp(wi, 'H'), twoHanded, toHit, dmgDice, dmgBonus, dmgType: w.dmgType || wi.type || 'Bludgeoning', why, dmgWhy, mastery, unarmed: wi.cat === 'unarmed', improvised, monkWeapon, magic: plus, extraDamage, item: mi && mi.def.name };
    // pack code can adjust how a weapon attacks (event "weapon": a different ability or die for some weapons)
    (p.ext || []).forEach(x => { if (x.code.weapon) x.code.weapon(p, out, x.e, w); });
    return out;
  }

  // ------------------------------------------------------------------
  // RUNTIME: triggers shared by the sheet and the engine
  // ------------------------------------------------------------------
  // Both sides pass a "host" h with:
  //   p (profile), st (saved feature state: {turn, round, combat, marks, ...}),
  //   res(name) -> {max, used} | null, spend(name, n) -> bool, restore(name, n),
  //   isOn(name), setOn(name, bool), roll(expr, {crit}) -> {total, text}, d20() -> 1..20,
  //   log(text), hp(), maxHp(), heal(n), tempHp(n), allies() -> other standing allies,
  //   save(target, abil, dc, label) -> bool, cond(target, name, on, extra), dmg(target, amount, type, label),
  //   effect(target, name, mods, turns), reactionFree() -> bool, useReaction(), bonusFree() -> bool, useBonus(), id
  // Targets: {id, name, hp, maxHp, type, size, conditions, side}
  const left = (h, name) => { const r = h.res(name); return r ? r.max - r.used : 0; };
  // Multiclassing: the level a class feature scales with is that class's level; with one class it is the character
  // level, as before. ectx: the number ctx of a profile entry (its class's), for scale() and dice().
  const clv = (p, cls) => (p.multi && p.classLevel ? p.classLevel(cls) : p.level);
  const ectx = (p, e) => (e && e.ctx) || p.ctx;
  const turnFlag = (h, k) => { h.st.turn = h.st.turn || {}; if (h.st.turn[k]) return false; h.st.turn[k] = true; return true; };
  const cap1 = s => s ? s[0].toUpperCase() + s.slice(1) : s;
  const DC = (h, abil) => 8 + h.p.pb + h.p.mods[abil];
  // Spellcasting ability for a class's feature: with several classes, that class's own (Warlock CHA, Wizard INT...);
  // otherwise (and for a class that casts no spells) the sheet's spellcasting ability, as before.
  function spellAbilityOf(p, cls) { if (p.multi && cls) { const k = (p.casting || []).find(c => c.cls === cls); if (k) return k.ability; } return (p.d || {}).spellAbility; }
  const spellDCOf = (h, cls) => 8 + h.p.pb + (h.p.mods[spellAbilityOf(h.p, cls)] || 0) + h.p.spellDC;
  const hasCond = (t, n) => !!(t && t.conditions && t.conditions[n]);
  const SIZES = ['tiny', 'small', 'medium', 'large', 'huge', 'gargantuan'];
  const sizeIdx = t => Math.max(0, SIZES.indexOf(String((t && t.size) || 'medium').toLowerCase()));
  const isType = (t, re) => re.test(String((t && t.type) || ''));

  // Extra Advantage/Disadvantage and to-hit for an attack by h (as attacker).
  function attackMods(h, ctx) {
    const p = h.p, out = { adv: [], dis: [], toHit: 0 };
    const wp = ctx.wp || {}, t = ctx.target || {};
    if (wp.ability === 'str' && h.isOn('Reckless Attack')) {
      if (p.hooks.brutalStrike && !h.st.turn?.brutal && !ctx.hasDis) { ctx.brutal = true; }
      else out.adv.push('Reckless Attack');
    }
    if (h.isOn('Steady Aim')) { out.adv.push('Steady Aim'); h.setOn('Steady Aim', false); }
    if (ctx.spell) p.advFor('attack_spell').forEach(s => out.adv.push(s));
    else p.advFor(`attack_${wp.ability}`).forEach(s => { if (s !== 'Reckless Attack') out.adv.push(s); });
    if (t.id != null) {
      const k = String(t.id);
      if (h.st.vex && h.st.vex[k]) { out.adv.push('Vex'); delete h.st.vex[k]; }
      if (h.st.studied && h.st.studied[k]) { out.adv.push('Studied Attacks'); delete h.st.studied[k]; }
      if (p.classLevel('Ranger') >= 17 && h.st.mark != null && String(h.st.mark) === k) out.adv.push('Precise Hunter');
      if (p.hooks.grappler && t.conditions && t.conditions.grappled && String(t.conditions.grappled.source) === String(h.id)) out.adv.push('Grappler');
    }
    ext(h, 'attackMods', ctx, out);
    return out;
  }
  // Mods from the DEFENDER's side (h is the creature being attacked).
  function defenseMods(h, ctx) {
    const out = { adv: [], dis: [], noAdv: false };
    if (h.isOn('Reckless Attack')) out.adv.push('target is attacking recklessly');
    if (h.p.of('noAdvAgainst').length && !ctx.incapacitated) out.noAdv = 'Elusive';
    if (h.p.hooks.multiattackDefense && h.st.mad && String(h.st.mad.by) === String(ctx.attackerId) && h.st.mad.round === h.st.round) out.dis.push('Multiattack Defense');
    if (h.st.sapped) { out.dis.push('Sap'); }
    ext(h, 'defenseMods', ctx, out);
    return out;
  }

  // Rolls extra damage. Returns {amount, type, text}.
  function part(h, expr, type, label, crit) {
    const r = h.roll(expr, { crit });
    return { amount: Math.max(0, r.total), type: String(type || '').toLowerCase(), text: `${String(r.text).replace(/^\+\s*/, '')} ${type ? String(type).toLowerCase() : ''} (${label})`.replace(/\s+\(/, ' (') };
  }
  // Parses "1d8[3,1] +2 slashing" into dice results.
  const diceResults = text => { const out = []; String(text || '').replace(/d\d+\[([\d,]+)\]/g, (_, xs) => { xs.split(',').forEach(x => out.push(parseInt(x))); return ''; }); return out; };

  // On a hit: extra damage parts and riders. ctx: {target, wp, crit, adv, dis, natural, base: first damage part, flurry, spell}
  function onHit(h, ctx) {
    const p = h.p, t = ctx.target || {}, wp = ctx.wp || {}, crit = !!ctx.crit, parts = [];
    const weaponHit = !ctx.spell;
    const melee = weaponHit && !wp.ranged;
    const typeOf = wp.dmgType || 'bludgeoning';
    // Great Weapon Fighting: 1s and 2s count as 3 (melee two-handed/versatile).
    // Savage Attacker: once per turn roll the weapon dice again and use either roll. With both, GWF applies to the
    // roll you keep, so the extra is (best of the two rolls, each with GWF) - (the dice already counted).
    const gwf = !!(p.of('gwf').length && melee && wp.twoHanded && ctx.base);
    const eff = xs => xs.reduce((sum, v) => sum + (gwf && v < 3 ? 3 : v), 0);
    if (ctx.base && (gwf || (p.hooks.savageAttacker && weaponHit))) {
      const first = diceResults(ctx.base.text), raw = first.reduce((sum, v) => sum + v, 0);
      let keep = eff(first), why = gwf && keep > raw ? 'Great Weapon Fighting' : '';
      if (p.hooks.savageAttacker && weaponHit && turnFlag(h, 'savage')) {
        const re = h.roll(wp.dmgDice || '1d4', { crit }), second = eff(diceResults(re.text));
        if (second > keep) { keep = second; why = `Savage Attacker reroll ${re.text}${gwf ? ', Great Weapon Fighting' : ''}`; }
        else if (why) why += `; Savage Attacker reroll ${re.text} wasn't better`;
      }
      if (keep > raw) parts.push({ amount: keep - raw, type: typeOf.toLowerCase(), text: `${keep - raw} (${why})` });
    }
    // Magic weapon extra damage ("+2d6 Cold"; "vs" limits it to creature types, e.g. ['giant'])
    [].concat(wp.extraDamage || []).forEach(x => {
      if (x.vs && !([].concat(x.vs).some(v => String(t.type || '').toLowerCase().includes(String(v).toLowerCase())))) return;
      parts.push(part(h, x.dice, x.type === 'weapon' || !x.type ? typeOf : x.type, x.from || 'magic weapon', crit));
    });
    // Great Weapon Master: a Heavy weapon hit as part of the Attack action deals extra damage equal to PB
    if (p.hooks.heavyWeaponMastery && weaponHit && wp.heavy && !ctx.bonusAttack) parts.push({ amount: p.pb, type: typeOf.toLowerCase(), text: `${p.pb} (Heavy Weapon Mastery)` });
    // Piercer / Slasher / Crusher (damage-type feats)
    const dt = typeOf.toLowerCase();
    if (p.hooks.piercer && dt === 'piercing') {
      const first = ctx.base ? diceResults(ctx.base.text) : [], size = parseInt(String(wp.dmgDice || '').split('d')[1]) || 0;
      const low = first.length ? Math.min(...first) : null;
      if (low !== null && size && low <= size / 2 && turnFlag(h, 'puncture')) { const r = h.roll(`1d${size}`); if (r.total !== low) parts.push({ amount: r.total - low, type: dt, text: `${r.total - low} (Puncture: rerolled a ${low} → ${r.total})` }); }
      if (crit && size) parts.push(part(h, `1d${size}`, dt, 'Piercer: extra critical die'));
    }
    if (p.hooks.slasher && dt === 'slashing') {
      if (turnFlag(h, 'hamstring')) h.effect(t, 'Hamstring (Slasher)', { speedPenalty: 10, note: 'Speed -10 ft' }, 1);
      if (crit) h.effect(t, 'Slasher critical', { dis: ['attack'] }, 1);
    }
    if (p.hooks.crusher && dt === 'bludgeoning' && crit) h.effect(t, 'Crusher critical', { attackersAdv: true }, 1);
    // Brutal Strike (gave up Reckless Advantage on this attack)
    if (ctx.brutal && weaponHit) {
      h.st.turn.brutal = true;
      const bl = clv(p, 'Barbarian');
      parts.push(part(h, bl >= 17 ? '2d10' : '1d10', typeOf, 'Brutal Strike', crit));
      // One effect (two different ones at level 17). The app picks Staggering Blow (level 13+) and Hamstring Blow.
      const effs = bl >= 17 ? ['Staggering Blow', 'Hamstring Blow'] : [bl >= 13 ? 'Staggering Blow' : 'Hamstring Blow'];
      effs.forEach(eff => {
        if (eff === 'Staggering Blow') h.effect(t, 'Staggering Blow', { dis: ['save'] }, 1); else h.effect(t, 'Hamstring Blow', { speedPenalty: 15 }, 1);
        h.log(`${eff}: ${eff === 'Staggering Blow' ? 'Disadvantage on its next save, no Opportunity Attacks' : 'Speed -15 ft'} until your next turn.`);
      });
    }
    // Rage damage is a dmgBonus effect (added by the caller with the weapon). Frenzy:
    if (p.hooks.frenzy && h.isOn('Rage') && h.isOn('Reckless Attack') && wp.ability === 'str' && turnFlag(h, 'frenzy'))
      parts.push(part(h, `${p.rageDamage}d6`, typeOf, 'Frenzy', crit));
    // Sneak Attack
    if (p.hooks.sneakAttack && weaponHit && (wp.finesse || wp.ranged) && !(h.st.turn || {}).sneak) {
      const allyNear = h.allies() > 0;
      if ((ctx.adv && !ctx.dis) || (allyNear && !ctx.dis)) {
        h.st.turn.sneak = true;
        const rl = clv(p, 'Rogue');   // Sneak Attack dice and Cunning Strike go by the Rogue level
        let n = Math.ceil(rl / 2);
        const strikes = [];
        // Cunning Strike: the effects you picked with its button (one, two from level 11), else the app's own pick.
        const want = [].concat(h.st.cunning || []);
        if (rl >= 5 && want.length) {
          if (!want.includes('None')) want.slice(0, rl >= 11 ? 2 : 1).forEach(s => { const cs = cunningOption(p, s); if (cs && n - cs.cost >= 0 && !strikes.includes(s)) { n -= cs.cost; strikes.push(s); } });
        } else {
          if (rl >= 5 && n >= 3 && !hasCond(t, 'prone') && sizeIdx(t) <= 3 && melee) { n -= 1; strikes.push('Trip'); }
          if (rl >= 11 && n >= 4 && !hasCond(t, 'poisoned') && h.hasItem && h.hasItem(/poisoner/i)) { n -= 1; strikes.push('Poison'); }
        }
        if (n > 0) parts.push(part(h, `${n}d6`, typeOf, `Sneak Attack${ctx.adv && !ctx.dis ? '' : ', ally next to the target'}`, crit));
        ext(h, 'onSneak', ctx, parts);
        strikes.forEach(s => {
          const dc = DC(h, 'dex');
          let failed = null;
          if (s === 'Trip') { if (sizeIdx(t) <= 3) { failed = !h.save(t, 'dex', dc, 'Cunning Strike: Trip'); if (failed) h.cond(t, 'prone', true, { source: h.id }); } else h.log('Cunning Strike: Trip only works on a Large or smaller creature.'); }
          if (s === 'Poison') { failed = !h.save(t, 'con', dc, 'Cunning Strike: Poison'); if (failed) h.cond(t, 'poisoned', true, { source: h.id, turns: 10 }); }
          if (s === 'Withdraw') h.log('Cunning Strike: Withdraw. Move up to half your Speed without provoking Opportunity Attacks.');
          if (s === 'Daze') { failed = !h.save(t, 'con', dc, 'Cunning Strike: Daze'); if (failed) { h.effect(t, 'Dazed', { note: 'On its next turn it can only move, or take an action, or take a Bonus Action' }, 1); h.log(`Daze: on its next turn ${t.name || 'the target'} can do only one of these: move, take an action, or take a Bonus Action.`); } }
          if (s === 'Knock Out') { failed = !h.save(t, 'con', dc, 'Cunning Strike: Knock Out'); if (failed) h.cond(t, 'unconscious', true, { source: h.id, turns: 10 }); }
          if (s === 'Obscure') { failed = !h.save(t, 'dex', dc, 'Cunning Strike: Obscure'); if (failed) h.cond(t, 'blinded', true, { source: h.id, turns: 1, tick: 'end', of: t.id }); }
          if (s === 'Stealth Attack') h.log("Cunning Strike: Stealth Attack. If you were hidden, this attack doesn't end the Invisible condition, as long as you end the turn behind Three-Quarters or Total Cover.");
          ext(h, 'onCunning', { strike: s, failed, ctx, parts });
        });
      }
    }
    // Divine Strike (Cleric) / Primal Strike (Druid): once per turn
    if (p.hooks.divineStrike && weaponHit && turnFlag(h, 'divineStrike')) parts.push(part(h, clv(p, 'Cleric') >= 14 ? '2d8' : '1d8', isType(t, /undead/i) ? 'radiant' : 'radiant', 'Divine Strike', crit));
    if (p.hooks.primalStrike && weaponHit && turnFlag(h, 'primalStrike')) parts.push(part(h, clv(p, 'Druid') >= 15 ? '2d8' : '1d8', 'thunder', 'Primal Strike', crit));
    // Radiant Strikes (Paladin 11): every melee weapon / unarmed hit
    if (p.hooks.radiantStrikes && melee) parts.push(part(h, '1d8', 'radiant', 'Radiant Strikes', crit));
    // Hunter's Mark
    if (h.st.mark != null && String(h.st.mark) === String(t.id) && weaponHit) {
      parts.push(part(h, p.classLevel('Ranger') >= 20 ? '1d10' : '1d6', 'force', "Hunter's Mark", crit));
      if (p.hooks.superiorPrey && h.other && turnFlag(h, 'superiorPrey')) { const o = h.other(t); if (o) { const x = part(h, clv(p, 'Ranger') >= 20 ? '1d10' : '1d6', 'force', "Superior Hunter's Prey", false); h.dmg(o, x.amount, 'force', "Superior Hunter's Prey"); } }
    }
    // Colossus Slayer
    if (p.hooks.colossusSlayer && weaponHit && t.hp < t.maxHp && turnFlag(h, 'colossus')) parts.push(part(h, '1d8', typeOf, 'Colossus Slayer', crit));
    // Goliath boons (spend a use)
    if (p.hooks.firesBurn && turnFlag(h, 'giant') && h.spend('Giant Ancestry', 1)) parts.push(part(h, '1d10', 'fire', "Fire's Burn", crit));
    if (p.hooks.frostsChill && turnFlag(h, 'giant') && h.spend('Giant Ancestry', 1)) { parts.push(part(h, '1d6', 'cold', "Frost's Chill", crit)); h.effect(t, "Frost's Chill", { speedPenalty: 10 }, 1); }
    if (p.hooks.hillsTumble && sizeIdx(t) <= 3 && !hasCond(t, 'prone') && turnFlag(h, 'giant') && h.spend('Giant Ancestry', 1)) { h.cond(t, 'prone', true, { source: h.id }); h.log("Hill's Tumble: the target falls Prone."); }
    // Pact of the Blade invocations
    if (p.hooks.lifedrinker && weaponHit && p.pactWeapon && turnFlag(h, 'lifedrinker')) parts.push(part(h, '1d6', 'necrotic', 'Lifedrinker', crit));
    if (p.hooks.eldritchSmite && weaponHit && p.pactWeapon && (crit || armedOn(h, 'Eldritch Smite')) && h.spendPactSlot && turnFlag(h, 'eldritchSmite')) {
      const lvl = h.spendPactSlot();
      if (h.st.armed) delete h.st.armed['Eldritch Smite'];
      if (lvl) { parts.push(part(h, `${1 + lvl}d8`, 'force', `Eldritch Smite (level ${lvl} slot)`, crit)); if (sizeIdx(t) <= 4) h.cond(t, 'prone', true, { source: h.id }); }
    }
    // Hurl Through Hell (1/Long Rest): first hit on a sturdy target
    if (p.hooks.hurlThroughHell && left(h, 'Hurl Through Hell') > 0 && t.hp > 25 && turnFlag(h, 'hurl')) {
      h.spend('Hurl Through Hell', 1);
      if (!h.save(t, 'cha', spellDCOf(h, 'Warlock'), 'Hurl Through Hell')) {
        if (!isType(t, /fiend/i)) parts.push(part(h, '8d10', 'psychic', 'Hurl Through Hell', false));
        h.cond(t, 'incapacitated', true, { source: h.id, turns: 1, tick: 'end', of: h.id });
      }
    }
    // Divine Smite (armed by the player, or chosen by the Auto rules)
    if (p.hooks.divineSmite && melee && wantSmite(h, ctx)) {
      if (!h.st.smiteFree && h.isOn('Divine Smite') && left(h, "Paladin's Smite") > 0) { h.spend("Paladin's Smite", 1); h.st.smiteFree = true; }   // armed: the free use goes first, spent on the hit
      const lvl = h.st.smiteFree ? 1 : (h.smiteSlot ? h.smiteSlot(ctx) : 0);
      if (lvl) {
        const n = Math.min(5, 1 + lvl) + (isType(t, /fiend|undead/i) ? 1 : 0);
        parts.push(part(h, `${n}d8`, 'radiant', `Divine Smite${h.st.smiteFree ? ' (free)' : `, level ${lvl} slot`}`, crit));
        h.st.smiteFree = false; h.setOn('Divine Smite', false); if (h.useBonus) h.useBonus();
      }
    }
    // Boon of Irresistible Offense: natural 20 adds the raised score
    if (p.hooks.irresistible && ctx.natural === 20) { const a = (p.feats.find(f => f.name === 'Boon of Irresistible Offense') || {}).choice || (p.scores.str >= p.scores.dex ? 'str' : 'dex'); parts.push({ amount: p.scores[a] || 0, type: typeOf.toLowerCase(), text: `+${p.scores[a]} (Overwhelming Strike)` }); }
    // Stunning Strike (Monk): once per turn, 1 Focus
    if (p.hooks.stunningStrike && weaponHit && (wp.monkWeapon || wp.unarmed) && !hasCond(t, 'stunned') && t.hp > 0 && left(h, "Monk's Focus") > 0 && !(h.st.turn || {}).stun) {
      h.st.turn.stun = true; h.spend("Monk's Focus", 1);
      if (!h.save(t, 'con', DC(h, 'wis'), 'Stunning Strike (1 Focus)')) h.cond(t, 'stunned', true, { source: h.id, turns: 1, tick: 'start', of: h.id });
      else { h.effect(t, 'Stunning Strike (resisted)', { attackersAdv: true, speedHalf: true }, 1); h.log('Stunning Strike resisted: half Speed and the next attack against it has Advantage.'); }
    }
    // Open Hand Technique (Flurry of Blows hits)
    if (p.hooks.openHand && ctx.flurry) {
      if (!hasCond(t, 'prone')) { if (!h.save(t, 'dex', DC(h, 'wis'), 'Open Hand: Topple')) h.cond(t, 'prone', true, { source: h.id }); }
      else h.log('Open Hand: Addle (no Opportunity Attacks until its next turn).');
    }
    // Remarkable Athlete (Champion): after a Critical Hit, move half your Speed without Opportunity Attacks
    if (crit && p.has('Remarkable Athlete') && h.move && turnFlag(h, 'athlete')) { const ft = Math.floor(p.speed / 2); h.move('free', ft, 'Remarkable Athlete'); h.log(`Remarkable Athlete: move up to ${ft} ft without provoking Opportunity Attacks.`); }
    // Riders declared as data (packs and the rules above share one format), then pack code
    (p.riders || []).forEach(x => applyRider(h, x, ctx, parts));
    ext(h, 'onHit', ctx, parts);
    // Weapon Mastery riders
    if (wp.mastery && weaponHit) mastery(h, wp, t, ctx);
    return parts;
  }
  // Cunning Strike effects: cost in Sneak Attack dice and the level they arrive.
  const CUNNING = { Poison: { cost: 1, min: 5, text: 'CON save or Poisoned for 1 minute (needs a Poisoner\'s Kit).' }, Trip: { cost: 1, min: 5, text: 'Large or smaller: DEX save or Prone.' }, Withdraw: { cost: 1, min: 5, text: 'Move up to half your Speed without Opportunity Attacks.' },
    Daze: { cost: 2, min: 14, text: 'CON save, or on its next turn it can only move or take an action or a Bonus Action.' }, 'Knock Out': { cost: 6, min: 14, text: 'CON save or Unconscious for 1 minute (until it takes damage; it repeats the save at the end of its turns).' }, Obscure: { cost: 3, min: 14, text: 'DEX save or Blinded until the end of its next turn.' } };
  function cunningOption(p, name) {
    const c = CUNNING[name]; if (c) return clv(p, 'Rogue') >= c.min ? c : null;
    const e = p.list.find(x => x.def.cunning && x.def.cunning.name === name);   // a subclass's own option (Thief: Stealth Attack)
    return e ? e.def.cunning : null;
  }
  function cunningOptions(p) {
    const out = Object.entries(CUNNING).filter(([, c]) => clv(p, 'Rogue') >= c.min).map(([name, c]) => ({ name, cost: c.cost, text: c.text }));
    p.list.forEach(e => { if (e.def.cunning) out.push({ name: e.def.cunning.name, cost: e.def.cunning.cost, text: e.def.cunning.text || '' }); });
    return out;
  }
  // The DC a rider or a feature's save uses: 'spell', 'weapon' (the attack's ability), an ability, or 'str|dex' (the better).
  function dcOf(h, spec, wp, cls) {
    if (typeof spec === 'number') return spec;
    if (spec === 'spell') return spellDCOf(h, cls);
    if (spec === 'weapon') return 8 + h.p.pb + (h.p.mods[(wp && wp.ability) || 'str'] || 0);
    const abils = String(spec || 'str').split('|').filter(a => ABILS.includes(a));
    return 8 + h.p.pb + Math.max(...(abils.length ? abils : ['str']).map(a => h.p.mods[a] || 0));
  }
  const armedOn = (h, name) => !!(h.st.armed && h.st.armed[name]);
  // Does a rider apply to this hit (or miss)?
  function riderFits(h, r, ctx, x) {
    const wp = ctx.wp || {}, t = ctx.target || {};
    if (r.spell ? !ctx.spell : !!ctx.spell) return false;
    if (r.whenOn && ![].concat(r.whenOn).some(n => h.isOn(n))) return false;
    if (r.melee && wp.ranged) return false;
    if (r.ranged && !wp.ranged) return false;
    if (r.unarmed && !wp.unarmed) return false;
    if (r.monk && !(wp.monkWeapon || wp.unarmed)) return false;
    if (r.weaponOnly && wp.unarmed) return false;
    // a melee weapon, or a weapon with the Thrown property thrown (Strike of the Giants); not an Unarmed Strike
    if (r.meleeOrThrown && (wp.unarmed || (wp.ranged && !(wp.info && wp.info.props && hasProp(wp.info, 'T'))))) return false;
    if (r.flurry && !ctx.flurry) return false;
    if (r.min && ((x && x.e && x.e.ctx) || h.p.ctx).level < r.min) return false;   // the rider's own class level (multiclass)
    if (r.vs && !isType(t, new RegExp(r.vs, 'i'))) return false;
    if (r.firstRound && (h.st.round || 1) > 1) return false;
    return true;
  }
  // One rider on one hit. x = {e, r, name}. Pays its cost, adds its damage to parts, rolls its save, applies what follows.
  function applyRider(h, x, ctx, parts) {
    const r = x.r, name = x.name, p = h.p, t = ctx.target || {}, wp = ctx.wp || {};
    if (r.on === 'miss' || !riderFits(h, r, ctx, x)) return false;
    const code = r.code ? CODE[r.code] : null;
    const flag = r.once === 'turn' ? `r:${r.group || name}` : null;
    if (flag && (h.st.turn || {})[flag]) return false;
    let diceSpec = r.dice;
    if (r.cost) {
      // armed by the player, or an Auto character deciding for itself (worth it on a crit or a target that will stand)
      const want = armedOn(h, name) || (h.auto && r.auto !== false && (ctx.crit || (t.hp || 0) >= (r.autoHp || 10)));
      if (!want) return false;
      // before() can refuse (false) or make this use free: {free: true, dice} (Relentless: a d8 instead of a die spent)
      const pre = code && code.before ? code.before(h, x, ctx) : undefined;
      if (pre === false) return false;
      if (pre && pre.free) { if (pre.dice) diceSpec = pre.dice; }
      else if (left(h, r.cost.res) >= (r.cost.n || 1)) h.spend(r.cost.res, r.cost.n || 1);
      else { const alt = code && code.unpaid ? code.unpaid(h, x, ctx) : null; if (!alt) { if (armedOn(h, name)) { delete h.st.armed[name]; h.log(`${name}: no ${r.cost.res} left.`); } return false; } if (alt.dice) diceSpec = alt.dice; }
      if (h.st.armed) delete h.st.armed[name];
    } else if (code && code.before && code.before(h, x, ctx) === false) return false;
    if (flag) { h.st.turn = h.st.turn || {}; h.st.turn[flag] = true; }
    const typeOf = String(wp.dmgType || 'bludgeoning').toLowerCase();
    const type = !r.type || r.type === 'weapon' ? typeOf : [].concat(r.type)[0];
    let rolled = null;
    if (diceSpec) { const ex = dice(diceSpec, ectx(p, x.e)); if (ex && ex !== '0') { rolled = part(h, ex, type, name, !!ctx.crit && r.crit !== false); parts.push(rolled); } }
    let failed = null;
    if (r.save) {
      const big = r.save.maxSize !== undefined && sizeIdx(t) > r.save.maxSize;
      if (big) h.log(`${name}: ${t.name || 'the target'} is too big for it.`);
      else { failed = !h.save(t, r.save.abil, dcOf(h, r.save.dc, wp, x.e && x.e.def && x.e.def.cls), name); if (!failed && r.save.half && rolled) rolled.amount = Math.floor(rolled.amount / 2); }
    }
    const lands = r.save ? failed === true : true;
    if (lands) {
      [].concat(r.cond || []).forEach(c => h.cond(t, c, true, Object.assign({ source: h.id }, r.turns ? { turns: r.turns, tick: r.tick || 'end', of: r.turnsOf === 'self' ? h.id : t.id } : {})));
      if (r.effect) h.effect(t, r.effect.name || name, r.effect.mods || {}, r.effect.turns || 1);
      if (r.push && h.push) h.push(t, r.push);
      if (r.log) h.log(`${name}: ${r.log}`);
    }
    if (r.tempHp) { const v = h.roll(dice(r.tempHp, ectx(p, x.e))); h.tempHp(v.total); }
    if (code && code.after) code.after(h, x, ctx, { parts, rolled, failed, lands });
    return true;
  }
  function wantSmite(h, ctx) {
    if (h.isOn('Divine Smite')) return true;                     // armed by the player
    if (!h.auto) return false;
    if (h.bonusFree && !h.bonusFree()) return false;
    const t = ctx.target || {};
    if (h.st.smiteFree === undefined) h.st.smiteFree = false;
    const free = left(h, "Paladin's Smite") > 0;
    if (free && (ctx.crit || t.hp > 10)) { h.spend("Paladin's Smite", 1); h.st.smiteFree = true; return true; }
    return !!(ctx.crit || isType(t, /fiend|undead/i) || (t.hp > 20 && h.slotsLeft && h.slotsLeft() >= 3));
  }
  function mastery(h, wp, t, ctx) {
    const m = wp.mastery, dc = 8 + h.p.mods[wp.ability] + h.p.pb;
    if (m === 'Vex') { h.st.vex = h.st.vex || {}; h.st.vex[String(t.id)] = true; }
    if (m === 'Sap') { h.effect(t, 'Sapped', { dis: ['attack'], once: 'attack' }, 1); h.log(`Sap: ${t.name} has Disadvantage on its next attack.`); }
    if (m === 'Topple' && !hasCond(t, 'prone')) { if (!h.save(t, 'con', dc, 'Topple')) h.cond(t, 'prone', true, { source: h.id }); }
    if (m === 'Slow') { h.effect(t, 'Slowed', { speedPenalty: 10 }, 1); h.log(`Slow: ${t.name}'s Speed -10 ft until your next turn.`); }
    if (m === 'Push' && sizeIdx(t) <= 3) h.log(`Push: you can push ${t.name} 10 ft away.`);
    if (m === 'Cleave' && h.cleave && turnFlag(h, 'cleave')) h.cleave(t);
  }
  function onMiss(h, ctx) {
    const wp = ctx.wp || {}, t = ctx.target || {}, out = [];
    if (h.p.hooks.studiedAttacks && t.id != null) { h.st.studied = h.st.studied || {}; h.st.studied[String(t.id)] = true; }
    if (wp.mastery === 'Graze' && h.p.mods[wp.ability] > 0) out.push({ amount: h.p.mods[wp.ability], type: String(wp.dmgType || '').toLowerCase(), text: `${h.p.mods[wp.ability]} (Graze)` });
    ext(h, 'onMiss', ctx, out);
    return out;
  }

  // A failed (or any) d20 Test: rerolls and bonuses. Returns {d20, total, note} or null.
  // r: {d20, total}; kind: attack|save|check|death|initiative; o: {dc, ability, against, spell (a spell attack, not a weapon)}
  // An attack that rolls a natural 1 misses whatever its total: it counts as failed (a reroll can still save it), but
  // nothing that only adds to the total is spent on it. A "miss becomes a hit" feature still lands it: the result
  // then carries forceHit: true, which the attack code honours even on a natural 1.
  function onD20(h, kind, r, o = {}) {
    const p = h.p; let d20 = r.d20, total = r.total, forced = false; const notes = [];
    const hasDc = o.dc !== undefined && o.dc !== null;
    const nat1 = () => kind === 'attack' && d20 === 1;
    const fails = () => hasDc && !forced && (nat1() || (total < o.dc && !(kind === 'attack' && d20 === 20)));
    const addHelps = () => fails() && !nat1();                   // a bonus to the total could still turn it around
    const out = () => notes.length ? Object.assign({ d20, total, note: notes.join('; ') }, forced ? { forceHit: true } : null) : null;
    // Halfling Luck: reroll a natural 1
    if (p.hooks.halflingLuck && d20 === 1 && kind !== 'initiative') { const n = h.d20(); total += n - d20; d20 = n; notes.push(`Luck: rerolled the 1 → ${n}`); }
    // Survivor: 18-20 on a death save counts as 20
    if (kind === 'death' && p.hooks.survivor && d20 >= 18 && d20 < 20) { total += 20 - d20; d20 = 20; notes.push('Survivor: counts as a 20'); }
    // Indomitable Might: STR checks/saves use the STR score as a minimum
    if ((kind === 'check' || kind === 'save') && o.ability === 'str' && p.of('minTotal').length && total < p.scores.str) { notes.push(`Indomitable Might: ${p.scores.str}`); total = p.scores.str; }
    // Reliable Talent
    if (kind === 'check' && p.reliable && o.proficient && d20 < 10) { total += 10 - d20; notes.push(`Reliable Talent: ${d20} → 10`); d20 = 10; }
    // Primal Knowledge: while raging, these five skills can use Strength instead of their own ability
    if (kind === 'check' && p.hooks.primalKnowledge && h.isOn('Rage') && ['acrobatics', 'intimidation', 'perception', 'stealth', 'survival'].includes(o.skill) && ABILS.includes(o.ability) && o.ability !== 'str' && p.mods.str > p.mods[o.ability]) {
      total += p.mods.str - p.mods[o.ability]; notes.push(`Primal Knowledge: Strength instead of ${o.ability.toUpperCase()} (+${p.mods.str - p.mods[o.ability]})`);
    }
    // pack code: s lets a handler read and change the roll
    // s.nat1: an attack's natural 1 (adding to s.total can't save it); s.hit(): the failed attack hits instead, natural 1 or not
    const s = p.ext && p.ext.length ? { kind, o, notes, fails, get d20() { return d20; }, set d20(v) { total += v - d20; d20 = v; }, get total() { return total; }, set total(v) { total = v; },
      get nat1() { return nat1(); }, hit() { if (kind !== 'attack' || !hasDc) return false; forced = true; total = Math.max(total, o.dc); return true; } } : null;
    if (s) ext(h, 'onRoll', s);
    if (!fails()) return out();
    // Fixed rerolls first (they don't use up dice from others)
    if (kind === 'save' && p.hooks.indomitable && left(h, 'Indomitable') > 0) {
      h.spend('Indomitable', 1); const n = h.d20(); const fl = p.classLevel ? p.classLevel('Fighter') : clv(p, 'Fighter'), nt = total - d20 + n + fl; notes.push(`Indomitable: rerolled ${n} + ${fl}`); d20 = n; total = nt;
    }
    if (fails() && kind === 'save' && p.hooks.disciplinedSurvivor && left(h, "Monk's Focus") > 0) { h.spend("Monk's Focus", 1); const n = h.d20(); total += n - d20; d20 = n; notes.push(`Disciplined Survivor (1 Focus): rerolled ${n}`); }
    if (fails() && kind === 'save' && p.hooks.countercharm && ['charmed', 'frightened'].includes(o.against) && h.reactionFree()) { h.useReaction(); const n = Math.max(h.d20(), h.d20()); total += n - d20; d20 = n; notes.push(`Countercharm: rerolled with Advantage → ${n}`); }
    if (fails() && (kind === 'save' || kind === 'check') && p.hooks.darkOnesLuck && o.dc - total <= 10 && left(h, "Dark One's Own Luck") > 0) { h.spend("Dark One's Own Luck", 1); const x = h.roll('1d10'); total += x.total; notes.push(`Dark One's Own Luck +${x.total}`); }
    if (fails() && p.hooks.tacticalMind && kind === 'check' && left(h, 'Second Wind') >= 1 && o.dc - total <= 10
      && (h.askReroll ? h.askReroll('Tactical Mind', { kind, d20, total, dc: o.dc, ability: o.ability, skill: o.skill, left: left(h, 'Second Wind') }) : left(h, 'Second Wind') >= 2)) { const x = h.roll('1d10'); if (total + x.total >= o.dc) { h.spend('Second Wind', 1); total += x.total; notes.push(`Tactical Mind +${x.total} (Second Wind use)`); } else notes.push(`Tactical Mind +${x.total} wasn't enough (no use spent)`); }
    if (addHelps() && p.hooks.peerlessSkill && (kind === 'check' || kind === 'attack') && left(h, 'Bardic Inspiration') > 0) { const die = dice({ 1: '1d6', 5: '1d8', 10: '1d10', 15: '1d12' }, p.ctxOf('Bard')); const x = h.roll(die); if (total + x.total >= o.dc) { h.spend('Bardic Inspiration', 1); total += x.total; notes.push(`Peerless Skill +${x.total}`); } else notes.push(`Peerless Skill +${x.total} wasn't enough (not spent)`); }
    if (s && fails()) ext(h, 'onFail', s);
    // Bardic Inspiration received from an ally
    if (addHelps() && h.st.inspiration && kind !== 'initiative') {      /* a death save too: it is a saving throw, so a d20 Test */ const x = h.roll(h.st.inspiration.die); notes.push(`Bardic Inspiration from ${h.st.inspiration.from || 'an ally'} +${x.total}`); total += x.total; h.st.inspiration = null; }
    // Boon of Fate (2d4), once until Initiative or a rest
    if (addHelps() && p.hooks.improveFate && o.dc - total <= 8 && left(h, 'Boon of Fate') > 0) { h.spend('Boon of Fate', 1); const x = h.roll('2d4'); total += x.total; notes.push(`Improve Fate +${x.total}`); }
    // Heroic Inspiration: reroll the d20. Only when a new d20 can turn it around, and only if the
    // host agrees (the sheet asks a player-controlled character; the engine skips it when switched off).
    if (fails() && kind !== 'initiative' && (h.st.heroic || left(h, 'Heroic Inspiration') > 0) && o.dc - (total - d20) <= 20 && o.dc - total <= 10
        && (!h.askHeroic || h.askHeroic({ kind, d20, total, dc: o.dc, ability: o.ability }))) {
      if (h.st.heroic) h.st.heroic = false; else h.spend('Heroic Inspiration', 1);
      const n = h.d20(); notes.push(`Heroic Inspiration: rerolled the ${d20} (total ${total}) → ${n} (total ${total - d20 + n})`); total += n - d20; d20 = n;
    }
    // Lucky: spend a Luck Point for Advantage (a second d20, keep the higher). Same asking rules as Heroic Inspiration.
    if (fails() && p.hooks.lucky && ['attack', 'check', 'save', 'death'].includes(kind) && left(h, 'Lucky') > 0 && o.dc - (total - d20) <= 20 && o.dc - total <= 10
        && (!h.askReroll || h.askReroll('Lucky', { kind, d20, total, dc: o.dc, ability: o.ability }))) {
      h.spend('Lucky', 1); const n = h.d20();
      notes.push(`Lucky: Advantage, second d20 ${n}${n > d20 ? ` (total ${total - d20 + n})` : ' (no better)'}`);
      if (n > d20) { total += n - d20; d20 = n; }
    }
    // Mage Slayer (Guarded Mind): a failed INT, WIS or CHA save succeeds instead, once per Short or Long Rest
    if (fails() && kind === 'save' && p.hooks.guardedMind && ['int', 'wis', 'cha'].includes(o.ability) && left(h, 'Mage Slayer') > 0) { h.spend('Mage Slayer', 1); notes.push('Guarded Mind: the failed save succeeds instead'); total = Math.max(total, o.dc); }
    // Peerless Aim: a miss becomes a hit (once per turn)
    if (fails() && kind === 'attack' && p.hooks.peerlessAim && turnFlag(h, 'peerlessAim')) { notes.push('Peerless Aim: the miss becomes a hit'); total = Math.max(total, o.dc); forced = true; }
    // Stroke of Luck: treat the d20 as 20
    if (fails() && (kind === 'attack' || kind === 'check' || kind === 'save') && p.hooks.strokeOfLuck && left(h, 'Stroke of Luck') > 0) { h.spend('Stroke of Luck', 1); total += 20 - d20; d20 = 20; notes.push('Stroke of Luck: counts as a 20'); }
    return out();
  }

  // Damage coming in (h is the creature hurt). parts [{amount, type}], ctx {attack: bool, source: target-like, attackerKind, crit}
  // Returns {parts, notes}. Reactions are spent here.
  function onDamaged(h, parts, ctx = {}) {
    const p = h.p, notes = [];
    let total = parts.reduce((s, x) => s + x.amount, 0);
    if (!total) return { parts, notes };
    const scaleAll = f => { parts = parts.map(x => Object.assign({}, x, { amount: Math.max(0, Math.floor(f(x))) })); total = parts.reduce((s, x) => s + x.amount, 0); };
    const reduceBy = n => { let r = n; parts = parts.map(x => { const cut = Math.min(x.amount, r); r -= cut; return Object.assign({}, x, { amount: x.amount - cut }); }); total = parts.reduce((s, x) => s + x.amount, 0); };
    // Heavy Armor Master: in Heavy armor, an attack's Bludgeoning/Piercing/Slashing damage is cut by PB
    if (p.hooks.heavyArmorMaster && ctx.attack && p.armor === 'heavy') {
      let cut = p.pb; parts = parts.map(x => { if (!BPS.includes(x.type) || !cut) return x; const c = Math.min(cut, x.amount); cut -= c; return Object.assign({}, x, { amount: x.amount - c }); });
      const was = total; total = parts.reduce((s, x) => s + x.amount, 0); if (was > total) notes.push(`Heavy Armor Master -${was - total}`);
      if (!total) return { parts, notes };
    }
    if (p.ext && p.ext.length) {
      const s = { notes, reduceBy, scaleAll, get parts() { return parts; }, set parts(v) { parts = v; total = parts.reduce((a, x) => a + x.amount, 0); }, get total() { return total; } };
      ext(h, 'onDamaged', s, ctx);
      if (!total) return { parts, notes };
    }
    const big = !!(h.st && h.st.rxWanted) || total >= Math.max(5, Math.floor(h.hp() / 3)) || total >= h.hp();   // rxWanted: a player who said use takes any hit (js/reactions.js); the computer keeps its Reaction for a big one
    if (ctx.attack && h.reactionFree()) {
      const bps = parts.some(x => x.amount > 0 && BPS.includes(x.type));
      const ml = p.classLevel('Monk');   // Deflect Attacks: Monk 3, any damage type from Monk 13
      if (ml >= 3 && (bps || ml >= 13)) {
        const atkType = (parts.find(x => x.amount > 0) || parts[0] || {}).type || 'bludgeoning';   // a redirected attack deals the same type
        h.useReaction(); const r = h.roll(`1d10+${p.mods.dex + ml}`); reduceBy(r.total); notes.push(`Deflect Attacks -${r.total}`);
        if (total === 0 && ctx.source && left(h, "Monk's Focus") > 0) { h.spend("Monk's Focus", 1); const ma = p.martialArts || '1d6'; const dmg = h.roll(`2${ma.slice(1)}+${p.mods.dex}`); if (!h.save(ctx.source, 'dex', DC(h, 'wis'), 'Deflect Attacks redirect')) h.dmg(ctx.source, dmg.total, atkType, 'Deflect Attacks (redirected, 1 Focus)'); }
      } else if (p.hooks.uncannyDodge && big) { h.useReaction(); scaleAll(x => x.amount / 2); notes.push('Uncanny Dodge: half damage'); }
      else if (p.hooks.cuttingWords && left(h, 'Bardic Inspiration') > 0 && total >= 6) { h.useReaction(); h.spend('Bardic Inspiration', 1); const r = h.roll(dice({ 1: '1d6', 5: '1d8', 10: '1d10', 15: '1d12' }, p.ctxOf('Bard'))); reduceBy(r.total); notes.push(`Cutting Words -${r.total}`); }
      else if (p.hooks.stonesEndurance && big && h.spend('Giant Ancestry', 1)) { h.useReaction(); const r = h.roll(`1d12+${p.mods.con}`); reduceBy(Math.max(0, r.total)); notes.push(`Stone's Endurance -${r.total}`); }
      else if (p.hooks.superiorDefense && big) { h.useReaction(); scaleAll(x => x.amount / 2); notes.push("Superior Hunter's Defense: Resistance"); }
      else if (p.hooks.stormsThunder && ctx.source && h.spend('Giant Ancestry', 1)) { h.useReaction(); const r = h.roll('1d8'); h.dmg(ctx.source, r.total, 'thunder', "Storm's Thunder"); }
      else if (p.hooks.retaliation && ctx.source && ctx.melee && h.retaliate) { h.useReaction(); h.retaliate(ctx.source); }
    }
    if (p.hooks.multiattackDefense && ctx.attack && ctx.source) h.st.mad = { by: ctx.source.id, round: h.st.round };
    // Superior Defense (Monk 18) and the like are plain resistances (handled by the profile).
    return { parts, notes };
  }

  // About to drop to 0 HP. Returns HP to stay at (1+) or 0.
  function onDropToZero(h, ctx = {}) {
    const p = h.p;
    if (ctx.killed) return 0;
    if (p.hooks.relentlessRage && h.isOn('Rage')) {
      h.st.rrCount = h.st.rrCount || 0;
      const dc = 10 + 5 * h.st.rrCount; h.st.rrCount += 1;
      const ok = h.selfSave('con', dc, 'Relentless Rage');
      if (ok) return 2 * clv(p, 'Barbarian');
    }
    for (const x of (p.ext || [])) { if (x.code.onDropToZero) { const v = x.code.onDropToZero(h, ctx, null, x.e); if (v > 0) return v; } }
    if (p.hooks.lastStand && left(h, 'Boon of Recovery') > 0) { h.spend('Boon of Recovery', 1); const n = 1 + Math.floor(h.maxHp() / 2); h.log(`Last Stand: drops to 1 HP instead and regains ${n - 1} HP.`); return Math.min(h.maxHp(), n); }
    if (p.hooks.relentlessEndurance && left(h, 'Relentless Endurance') > 0) { h.spend('Relentless Endurance', 1); h.log('Relentless Endurance: drops to 1 HP instead.'); return 1; }
    return 0;
  }

  // Turn and combat events.
  function onInitiative(h) {
    const p = h.p, out = [];
    h.st.combat = true; h.st.round = 1;
    if (p.hooks.persistentRage && left(h, 'Persistent Rage') > 0) { const r = h.res('Rage'); if (r && r.used > 0) { h.spend('Persistent Rage', 1); h.restore('Rage', r.used); out.push('Persistent Rage: all Rage uses back'); } }
    if (p.hooks.uncannyMetabolism && left(h, 'Uncanny Metabolism') > 0) { const r = h.res("Monk's Focus"); if ((r && r.used > 0) || h.hp() < h.maxHp()) { h.spend('Uncanny Metabolism', 1); if (r) h.restore("Monk's Focus", r.used); const x = h.roll(`${p.martialArts || '1d6'}+${clv(p, 'Monk')}`); h.heal(x.total); out.push(`Uncanny Metabolism: Focus Points back, healed ${x.total}`); } }
    else if (p.hooks.perfectFocus) { const r = h.res("Monk's Focus"); if (r && r.max - r.used <= 3) { const want = Math.min(r.max, 4); h.restore("Monk's Focus", want - (r.max - r.used)); out.push('Perfect Focus: 4 Focus Points'); } }
    if (p.hooks.superiorInspiration) { const r = h.res('Bardic Inspiration'); if (r && r.max - r.used < 2) { h.restore('Bardic Inspiration', Math.min(r.used, 2 - (r.max - r.used))); out.push('Superior Inspiration: 2 Bardic Inspiration'); } }
    if (p.hooks.archdruid) { const r = h.res('Wild Shape'); if (r && r.used >= r.max) { h.restore('Wild Shape', 1); out.push('Archdruid: a Wild Shape use back'); } }
    const fate = h.res('Boon of Fate'); if (fate && fate.used) h.restore('Boon of Fate', fate.used);
    ext(h, 'onInitiative', out);
    return out;
  }
  function onTurnStart(h) {
    const p = h.p, out = [];
    h.st.turn = {};
    h.st.sapped = false;
    if (p.hooks.heroicWarrior && h.st.combat && !h.st.heroic) { h.st.heroic = true; out.push('Heroic Warrior: Heroic Inspiration'); }
    if (p.hooks.survivor && h.hp() > 0 && h.hp() <= h.maxHp() / 2) { const n = 5 + p.mods.con; h.heal(n); out.push(`Survivor: Heroic Rally heals ${n}`); }
    // Holy Nimbus: enemies that start their turn in your aura take CHA + PB Radiant. The engine deals it on each
    // enemy's own turn (onTurnEngine). A host without enemy turns (the sheet) deals it once a round here, at the
    // start of your turn, to every enemy that is up.
    if (p.hooks.holyNimbus && h.isOn('Holy Nimbus') && h.foes && !h.enemyTurns && h.st.combat) { const n = Math.max(1, p.mods.cha) + p.pb; h.foes().forEach(t => h.dmg(t, n, 'radiant', 'Holy Nimbus')); if (h.foes().length) out.push(`Holy Nimbus: ${n} Radiant to enemies in your aura`); }
    ext(h, 'onTurnStart', out);
    return out;
  }
  function onTurnEnd(h) {
    const out = [];
    // Self-Restoration removes ONE of the three conditions at the end of each of your turns
    if (h.p.hooks.selfRestoration) { const c = ['charmed', 'frightened', 'poisoned'].find(k => h.hasCond(k)); if (c) { h.cond(h.self, c, false); out.push(`Self-Restoration ends ${c}`); } }
    ext(h, 'onTurnEnd', out);
    return out;
  }
  // Rest: special recoveries (the normal recharge rules are handled by each side's trackers).
  function onRest(h, kind) {
    const p = h.p, out = [];
    h.st.rrCount = 0; h.st.mark = null; h.st.smiteFree = false;
    if (kind === 'short') {
      if (p.hooks.sorcerousRestoration && left(h, 'Sorcerous Restoration') > 0) { const r = h.res('Font of Magic'); if (r && r.used > 0) { const n = Math.min(r.used, Math.floor(clv(p, 'Sorcerer') / 2)); h.restore('Font of Magic', n); h.spend('Sorcerous Restoration', 1); out.push(`Sorcerous Restoration: ${n} Sorcery Points`); } }
      // every slot-recovery feature runs, each on its own class level (Wizard/Magus: Arcane Recovery and Magical Recovery)
      p.list.filter(e => ((e.choice && e.choice.hook) || e.def.hook) === 'arcaneRecovery').forEach(rec => {
        const recName = rec.name;
        if (left(h, recName) > 0 && h.recoverSlots) { const got = h.recoverSlots(Math.ceil(ectx(p, rec).level / 2), 5); if (got.length) { h.spend(recName, 1); out.push(`${recName}: recovered ${slotsText(got)}`); } }
      });
    }
    if (kind === 'long' && p.species === 'Human') h.st.heroic = true;
    if (p.hooks.inspiringLeader) { const f = p.hooks.inspiringLeader.feat || {}; const ab = ['wis', 'cha'].includes(f.choice) ? f.choice : (p.mods.cha >= p.mods.wis ? 'cha' : 'wis'); const n = p.level + p.mods[ab]; if (n > 0) { h.tempHp(n); out.push(`Bolstering Performance: ${n} Temporary HP (give the same to up to five allies who watch)`); } }
    h.st.combat = false; h.st.inspiration = h.st.inspiration || null; h.st.armed = {};
    ext(h, 'onRest', kind, out);
    return out;
  }
  // [2, 1, 1] -> "1 level 2 slot and 2 level 1 slots"
  function slotsText(levels) {
    const n = {}; levels.forEach(l => { n[l] = (n[l] || 0) + 1; });
    const parts = Object.keys(n).sort((a, b) => b - a).map(l => `${n[l]} level ${l} slot${n[l] > 1 ? 's' : ''}`);
    return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0];
  }
  // Conditions this creature ignores right now (Mindless Rage, auras).
  function condImmunities(h) {
    const out = h.p.condImmune.slice();
    if (h.p.hooks.mindlessRage && h.isOn('Rage')) out.push('charmed', 'frightened');
    ext(h, 'condImmune', out);
    return out;
  }

  // ------------------------------------------------------------------
  // ACTIVATED FEATURES (buttons, and Auto mode)
  // ------------------------------------------------------------------
  // The features a character can press, with what they cost. Each: {name, src, act, uses, cost, use, toggle, options}
  function usable(p) {
    const out = [];
    p.list.forEach(e => {
      const def = e.def, ch = e.choice;
      const act = (ch && ch.act) || def.act;
      if (!act && !def.uses && !def.toggle && !def.use && !def.options) return;
      const u = { name: e.name, label: ch ? `${e.name}: ${ch.name}` : e.name, act: act || 'free', def, choice: ch, toggle: def.toggle || null, use: (ch && ch.use) || def.use || null, options: def.options || null };
      if (e.ctx) Object.defineProperty(u, 'ctx', { value: e.ctx, enumerable: false });   // its class's level (multiclass)
      out.push(u);
    });
    return out;
  }
  // Auto mode: which bonus-action / free features to use at the start of an Auto turn. Returns [{name, option?, target?}]
  function autoPlan(h, s) {
    const p = h.p, plan = [];
    const hpPct = h.hp() / Math.max(1, h.maxHp());
    const bonus = { used: false };
    const useBonus = (x) => { if (!bonus.used) { bonus.used = true; plan.push(x); } };
    if (hpPct < 0.4) {
      if (left(h, 'Second Wind') > 0) useBonus({ name: 'Second Wind' });
      else if (p.has('Wholeness of Body') && left(h, 'Wholeness of Body') > 0) useBonus({ name: 'Wholeness of Body' });
      else if (p.has('Lay on Hands') && left(h, 'Lay on Hands') > 0) useBonus({ name: 'Lay on Hands' });
    }
    if (p.has('Rage') && !h.isOn('Rage') && left(h, 'Rage') > 0 && h.armor !== 'heavy') useBonus({ name: 'Rage' });
    if (p.has('Reckless Attack') && !h.isOn('Reckless Attack') && hpPct > 0.5 && s.strWeapon) plan.push({ name: 'Reckless Attack' });
    if (p.has('Innate Sorcery') && !h.isOn('Innate Sorcery') && left(h, 'Innate Sorcery') > 0 && s.round === 1) useBonus({ name: 'Innate Sorcery' });
    if (p.has('Sacred Weapon') && !h.isOn('Sacred Weapon') && left(h, 'Channel Divinity') > 0 && s.round === 1) plan.push({ name: 'Sacred Weapon' });
    if (p.has('Holy Nimbus') && !h.isOn('Holy Nimbus') && left(h, 'Holy Nimbus') > 0 && s.foes >= 2) useBonus({ name: 'Holy Nimbus' });
    if (p.has('Favored Enemy') && s.target && String(h.st.mark) !== String(s.target.id)) {
      if (h.st.mark != null && !s.markAlive) plan.push({ name: "Move Hunter's Mark", target: s.target });
      else if (h.st.mark == null && left(h, 'Favored Enemy') > 0) useBonus({ name: 'Favored Enemy', target: s.target });
    }
    if (p.has('Bardic Inspiration') && left(h, 'Bardic Inspiration') > 0 && s.allyToInspire) useBonus({ name: 'Bardic Inspiration', target: s.allyToInspire });
    if (p.has('Steady Aim') && !s.hasAdv && !s.allyNear && s.finesseOrRanged) useBonus({ name: 'Steady Aim' });
    if (p.has('Intimidating Presence') && left(h, 'Intimidating Presence') > 0 && s.foes >= 2) useBonus({ name: 'Intimidating Presence' });
    return { plan, bonusUsed: bonus.used };
  }

  // ------------------------------------------------------------------
  // PRESSING A FEATURE: the parts the sheet and the engine share
  // ------------------------------------------------------------------
  // x = {u, opt, use, label, env: {target, amount}}. Hosts add: foes(), friends(), healT(t, n), tempHpT(t, n),
  // spendSlot(minLevel) -> level, gainSlot(level) -> bool, strike({unarmed, n, target}), move(kind, feet, label), push(t, feet).
  // Before anything is spent. Returns {done: true} when the press was only a switch (arming a rider, a Cunning
  // Strike choice), {error: '...'} when it can't be used right now, or null to carry on.
  function preUse(h, x) {
    const use = x.use || {}, p = h.p, name = (x.opt && x.opt.name) || x.u.name, shown = x.opt ? name : (x.label || name);   // name is the armed key, shown is what the log says
    if (x.u.def.noHeavyArmor && p.armor === 'heavy') return { error: `${x.u.name} can't be used in Heavy armor` };
    if (use.whenOn && ![].concat(use.whenOn).some(n => h.isOn(n))) return { error: `${[].concat(use.whenOn).join(' or ')} isn't active` };
    if (use.arm) {
      h.st.armed = h.st.armed || {};
      if (h.st.armed[name]) { delete h.st.armed[name]; h.log(`${shown} cancelled.`); return { done: true }; }
      // use.onSpell: armed for the next spell of that class (Lesser Spell Surge: js/spellcast.js spends the use with the cast)
      if (use.onSpell) { if (left(h, name) < 1) return { error: `no ${name} left` }; h.st.armed[name] = true; h.log(`${shown} ready: your next ${use.onSpell} spell of level 1 or higher is cast at your highest slot level without a slot.`); return { done: true }; }
      const r = (p.riders.find(q => q.name === name) || {}).r;
      if (r && r.cost && left(h, r.cost.res) < (r.cost.n || 1)) { const code = r.code && CODE[r.code]; if (!(code && code.canArm && code.canArm(h, r))) return { error: `no ${r.cost.res} left` }; }
      h.st.armed[name] = true; h.log(`${shown} ready: it is used on your next ${r && r.on === 'miss' ? 'miss' : 'hit'} that qualifies.`);
      return { done: true };
    }
    if (use.cunning) {
      const s = use.cunning, cur = [].concat(h.st.cunning || []).filter(n => n !== 'None');
      if (s === 'Automatic') { delete h.st.cunning; h.log('Cunning Strike: the app decides.'); }
      else if (s === 'None') { h.st.cunning = ['None']; h.log('Cunning Strike: no effect, all Sneak Attack dice kept.'); }
      else if (cur.includes(s)) { const rest = cur.filter(n => n !== s); if (rest.length) h.st.cunning = rest; else delete h.st.cunning; h.log(`Cunning Strike: ${s} off.`); }
      else { const max = clv(p, 'Rogue') >= 11 ? 2 : 1; h.st.cunning = cur.concat(s).slice(-max); h.log(`Cunning Strike: ${h.st.cunning.join(' and ')} on your Sneak Attacks (${h.st.cunning.map(n => (cunningOption(p, n) || {}).cost || 0).reduce((a, b) => a + b, 0)}d6 less damage).`); }
      return { done: true };
    }
    if (use.whenEmpty && left(h, use.slotToRes) > 0) return { error: `you still have ${use.slotToRes} uses` };
    if (use.once === 'turn' && (!h.inCombat || h.inCombat()) && (h.st.turn || {})[`u:${name}`]) return { error: 'already used this turn' };
    if (use.slotToRes && h.res(use.slotToRes) && h.res(use.slotToRes).used <= 0) return { error: `no ${use.slotToRes} use to regain` };
    if (use.slotToRes && h.slotsLeft && h.slotsLeft() < 1) return { error: 'no spell slots left' };
    if (use.resToSlot && left(h, use.resToSlot.res) < 1) return { error: `no ${use.resToSlot.res} uses left` };
    const code = use.run && CODE[use.run];
    if (code && code.canUse) { const why = code.canUse(h, x); if (why) return { error: why }; }
    return null;
  }
  // A spell attack made by a feature (a Starry Form arrow...): d20 + PB + spellcasting modifier against the
  // target's AC; a 20 doubles the dice, a 1 misses. o = {dice, type, label}. Returns true on a hit.
  // It is an attack roll like any other: a miss goes through onD20 (Heroic Inspiration, Lucky, Halfling Luck,
  // Peerless Skill, held Bardic Inspiration, Peerless Aim, Stroke of Luck...), flagged spell: true for weapon-only features.
  function spellAttack(h, t, o = {}) {
    const p = h.p, label = o.label || 'Spell attack', bonus = p.pb + (p.mods[spellAbilityOf(p, o.cls)] || 0);
    if (!t || t.id === undefined) { h.log(`${label}: needs a target.`); return false; }
    const adv = p.advFor('attack_spell').length > 0, a = h.d20(), b = adv ? h.d20() : 0, first = Math.max(a, b);
    let d = first, total = d + bonus, forced = false;
    const re = onD20(h, 'attack', { d20: d, total }, { dc: t.ac, spell: true });
    if (re) { d = re.d20; total = re.total; forced = !!re.forceHit; }
    const hit = forced || (d !== 1 && (d === 20 || t.ac === undefined || total >= t.ac));
    h.log(`${label}: spell attack ${first}${adv ? ' (Advantage)' : ''} + ${bonus} = ${first + bonus}${re ? ` [${re.note}${re.d20 !== first || re.total !== first + bonus ? `: now ${total}` : ''}]` : ''}${t.ac !== undefined ? ` vs AC ${t.ac}` : ''}: ${hit && d === 20 ? 'Critical Hit' : hit ? 'hit' : 'miss'}.`);
    if (hit && o.dice) { const r = h.roll(dice(o.dice, o.cls ? p.ctxOf(o.cls) : p.ctx), { crit: d === 20 }); h.dmg(t, r.total, o.type || 'force', label); }
    return hit;
  }
  // Lay on Hands: 5 points from the pool end Poisoned (Restoring Touch, level 14: also Blinded, Charmed, Deafened,
  // Frightened, Paralyzed, Stunned). Done automatically for every such condition the target has. Returns how many ended.
  function layOnHandsCure(h, t) {
    const p = h.p, list = ['poisoned'].concat(p.has('Restoring Touch') ? ['blinded', 'charmed', 'deafened', 'frightened', 'paralyzed', 'stunned'] : []);
    const mine = !t || t.id === undefined || String(t.id) === String(h.id);
    let n = 0;
    list.forEach(k => {
      const has = mine ? !!(h.hasCond && h.hasCond(k)) : hasCond(t, k);
      if (!has || left(h, 'Lay on Hands') < 5) return;
      h.spend('Lay on Hands', 5); h.cond(mine ? h.self : t, k, false); n++;
      h.log(`Lay on Hands: 5 points end ${cap1(k)}${mine ? '' : ` on ${t.name || 'the target'}`} (${left(h, 'Lay on Hands')} left).`);
    });
    return n;
  }
  // After the cost is paid and the usual parts (heal, save, toggle...) are done. Returns true if it did something.
  function postUse(h, x) {
    const use = x.use || {}, p = h.p, env = x.env || {}, label = x.label || x.u.name, name = (x.opt && x.opt.name) || x.u.name;
    let did = false;
    if (x.u.name === 'Rage' && !x.opt && p.has('Instinctive Pounce') && h.move && h.isOn('Rage')) { const ft = Math.floor(p.speed / 2); h.move('extra', ft, 'Instinctive Pounce'); h.log(`Instinctive Pounce: move up to ${ft} ft as part of this Bonus Action.`); did = true; }
    if (x.u.name === 'Second Wind' && p.has('Tactical Shift') && h.move) { const ft = Math.floor(p.speed / 2); h.move('free', ft, 'Tactical Shift'); h.log(`Tactical Shift: move up to ${ft} ft without provoking Opportunity Attacks.`); }
    if (use.once === 'turn') { h.st.turn = h.st.turn || {}; h.st.turn[`u:${name}`] = true; }
    if (use.slotToRes && h.spendSlot) { const lvl = h.spendSlot(1); if (lvl) { h.restore(use.slotToRes, 1); h.log(`${label}: a level ${lvl} spell slot for one ${use.slotToRes} use.`); } did = true; }
    if (use.resToSlot && h.gainSlot) {
      // perUse: any number of uses (env.amount, default all) for one slot of level x uses (Archdruid)
      const k = use.resToSlot.perUse ? Math.max(1, Math.min(left(h, use.resToSlot.res), parseInt(env.amount) || left(h, use.resToSlot.res))) : 1, lvl = (use.resToSlot.level || 1) * k;
      if (h.spend(use.resToSlot.res, k) && h.gainSlot(lvl)) h.log(`${label}: ${k} ${use.resToSlot.res} use${k > 1 ? 's' : ''} for a level ${lvl} spell slot.`); did = true;
    }
    if (use.alsoHeal && h.healT) {
      const r = h.roll(dice(use.alsoHeal, ectx(p, x.u)));
      const hurt = [h.self].concat(h.friends ? h.friends() : []).filter(t => t && t.maxHp && t.hp < t.maxHp && t.hp >= 0).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
      if (hurt) { h.healT(hurt, r.total); h.log(`${label}: ${hurt.name || 'an ally'} regains ${r.total} HP.`); }
      did = true;
    }
    const code = use.run && CODE[use.run];
    if (code && code.onUse) { code.onUse(h, x); did = true; }   // before an extra strike, so the code can prepare it
    if (use.strike && h.strike) { h.strike(Object.assign({ target: env.target, label }, use.strike === true ? {} : use.strike)); did = true; }
    if (use.teleport && h.move) { const ft = scale(use.teleport, ectx(p, x.u)); h.move('teleport', ft, label); h.log(`${label}: teleport up to ${ft} ft.`); did = true; }
    if (use.move && h.move) { const ft = use.move === 'half' ? Math.floor(p.speed / 2) : use.move === 'speed' ? p.speed : scale(use.move, ectx(p, x.u)); h.move('free', ft, label); h.log(`${label}: move up to ${ft} ft without provoking Opportunity Attacks.`); did = true; }
    if (use.allyTempHp && h.tempHpT) {
      const r = h.roll(dice(use.allyTempHp.dice, ectx(p, x.u))), max = use.allyTempHp.max !== undefined ? Math.max(1, scale(use.allyTempHp.max, ectx(p, x.u))) : 99;
      const who = (use.allyTempHp.self === false ? [] : [h.self]).concat(h.friends ? h.friends() : []).filter(Boolean).slice(0, max);
      who.forEach(t => h.tempHpT(t, r.total));
      h.log(`${label}: ${r.total} Temporary HP for ${who.map(t => t.name || 'you').join(', ') || 'no one'}.`); did = true;
    }
    ext(h, 'onFeature', x);   // any feature was used: pack code that reacts to another feature ("when you start your Rage...")
    return did;
  }

  // A switch was turned off by its button: pack code hears it as onFeature with x.off (to end what the switch brought).
  function toggledOff(h, u) { ext(h, 'onFeature', { u, opt: null, use: {}, env: {}, off: true }); }

  // ------------------------------------------------------------------
  // EXPORTS
  // ------------------------------------------------------------------
  Object.assign(F, {
    VERSION: '1.0.0', FEATS, CLASS_STYLES, SPECIES, CLASSES, SUBCLASSES, INVOCATIONS, METAMAGIC, WEAPONS, MASTERY_TEXT, DRAGON_TYPES,
    scale, dice, diceMax, weaponInfo, classFeatures, subclassFeatures, speciesTraits, featDef, featOptions, featsOf, derive, weaponProfile, addFeats, PACKS, itemDef, itemsOf, weaponItem, ignites,
    attackMods, defenseMods, onHit, onMiss, onD20, onDamaged, onDropToZero, onInitiative, onTurnStart, onTurnEnd, onRest, condImmunities,
    usable, autoPlan, spellDCOf, spellAttack, left, addHooks, removeHooks, HOOK_CODE: CODE, CUNNING, cunningOptions, dcOf, applyRider, riderFits
  });

  // ------------------------------------------------------------------
  // ENGINE ADAPTER (core.js calls these through its E.features hooks)
  // ------------------------------------------------------------------
  const R = () => E.rules;
  const SRC_KEYS = ['level', 'className', 'subClass', 'classes', 'race', 'bg', 'stats', 'saves', 'skills', 'expertise', 'choices', 'feats', 'ac', 'armor', 'shield', 'speed', 'spellAbility', 'weapons', 'inventory'];
  const cache = new Map();
  clearProfiles = () => cache.clear();
  function profileOf(c) {
    if (!c.fxSrc) return null;
    const key = JSON.stringify([c.fxSrc, Object.keys((c.fx || {}).on || {}).sort()]);
    let p = cache.get(key);
    if (!p) { p = derive(Object.assign({}, c.fxSrc, { fxOn: Object.keys((c.fx || {}).on || {}) })); if (cache.size > 200) cache.clear(); cache.set(key, p); }
    return p;
  }
  const isPC = c => c && c.kind === 'pc' && c.fxSrc;
  const T = c => c ? { id: c.id, name: c.name, hp: c.hp, maxHp: c.maxHp, ac: c.ac, type: c.type || (c.kind === 'pc' ? 'humanoid' : ''), size: c.size || 'Medium', conditions: c.conditions || {}, side: c.side } : {};

  // The weapons a character fights with: those in its two weapon sets (d.equip, js/equipment.js); one in the backpack has to be
  // put in a set first. An Unarmed Strike row always counts. A save without sets, or with nothing in them: every weapon row.
  function heldWeapons(d = {}) {
    const ws = d.weapons || [], e = d.equip;
    if (!e || !e.sets || typeof e.sets !== 'object') return ws;
    const ids = new Set();
    Object.values(e.sets).forEach(s => { if (s) [s.main, s.off].forEach(x => { if (x != null && !String(x).startsWith('i:')) ids.add(String(x)); }); });
    const out = ws.filter(w => w && (ids.has(String(w.id)) || /\bunarmed\b/i.test(w.name || '')));
    return out.some(w => !/\bunarmed\b/i.test(w.name || '')) ? out : ws;
  }
  // Called at the end of creatureFromCharacter(d).
  function applyToCreature(c, d = {}) {
    const src = {}; SRC_KEYS.forEach(k => { if (d[k] !== undefined) src[k] = clone(d[k]); });
    if (src.weapons) src.weapons = clone(heldWeapons(d));   // Adventure page companions attack only with what they hold
    src.trackers = (d.trackers || []).filter(t => /^Feat:/.test(t.name || '')).map(t => ({ name: t.name }));
    if (src.inventory) src.inventory = src.inventory.map(i => { const o = { name: i.name }; ['itemId', 'attuned', 'qty', 'equipped'].forEach(k => { if (i[k] !== undefined) o[k] = i[k]; }); return o; });
    c.fxSrc = src;
    c.fx = Object.assign({ on: {}, turn: {}, round: 0, combat: false }, clone(d.fx || {}));
    c.fx.on = c.fx.on || {};
    (d.trackers || []).forEach(t => { if (t.isToggledOn) c.fx.on[String(t.name).replace(/\s*\(.*\)$/, '')] = true; });
    c.fxBase = { resist: (c.resist || []).slice(), immune: (c.immune || []).slice(), conditionImmune: (c.conditionImmune || []).slice(), saveAdv: (c.saveAdv || []).slice(), attacksPerAction: c.attacksPerAction || 1 };
    // Resources: the sheet's trackers (same names as the features), then any feature uses not tracked there.
    c.resources = c.resources || {};
    const p = profileOf(c);
    (d.trackers || []).forEach(t => { const m = parseInt(t.max) || 0; if (m > 0) c.resources[/^Feat:/.test(t.name) ? t.name.replace(/^Feat:\s*/, '').replace(/\s*\(.*\)$/, '') : t.name] = { max: m, used: Math.min(m, parseInt(t.used) || 0), recharge: typeof t.recharge === 'object' && t.recharge ? scaleRecharge(t.recharge, sourceLevel(p, t.source, c.level)) : (t.recharge || 'long') }; });
    p.list.forEach(e => {
      const u = e.def.uses; if (u === undefined || c.resources[e.name]) return;
      const max = scale(u, ectx(p, e)); if (max > 0) c.resources[e.name] = { max, used: 0, recharge: typeof e.def.recharge === 'object' ? scaleRecharge(e.def.recharge, ectx(p, e).level) : (e.def.recharge || 'long') };
    });
    if (p.species === 'Human' && !c.resources['Heroic Inspiration']) c.resources['Heroic Inspiration'] = { max: 1, used: 0, recharge: 'long' };
    refresh(c);
    return c;
  }
  // The level a sheet tracker scales with: its class's (or its subclass's class's) level when multiclassed, else the character's.
  function sourceLevel(p, source, fallback) {
    if (!p || !p.multi || !source) return fallback;
    if (p.classLevel(source)) return p.classLevel(source);
    const sc = SUBCLASSES[source]; if (sc && p.classLevel(sc.cls)) return p.classLevel(sc.cls);
    return fallback;
  }
  function scaleRecharge(spec, level) { let v = 'long'; Object.keys(spec).map(Number).sort((a, b) => a - b).forEach(k => { if (level >= k) v = spec[k]; }); return v; }

  // Recomputes everything features change on an engine creature (after a toggle, rest, level change).
  function refresh(c) {
    const p = profileOf(c); if (!p) return;
    const b = c.fxBase || {};
    // A DM override (updateCreature ac / attacks) differs from what refresh set last time: keep it.
    const set = c.fxSet = c.fxSet || {};
    if (set.ac === undefined || c.ac === set.ac) { c.ac = p.ac; set.ac = p.ac; }
    c.speed = Object.assign({}, c.speed || {}, { walk: p.cantMove ? 0 : p.speed });
    c.initBonus = p.initBonus;
    c.saveBonuses = {}; ABILS.forEach(a => { c.saveBonuses[a] = p.saveBonus(a); });
    c.saveProf = p.saveProf.slice();
    const sa = new Set(b.saveAdv || []);
    ABILS.forEach(a => { if (p.advFor(`save_${a}`).length) sa.add(a); });
    ['charmed', 'frightened', 'poisoned', 'prone', 'unconscious', 'spell'].forEach(k => { if (p.advFor(`save_vs_${k}`).length) sa.add(k); });     // 'spell': Blessing of Magic Resistance (js/gifts.js)
    c.saveAdv = [...sa];
    c.resist = [...new Set([].concat(b.resist || [], p.resist))];
    c.immune = [...new Set([].concat(b.immune || [], p.immune))];
    c.conditionImmune = [...new Set([].concat(b.conditionImmune || [], condImmunities(engineHostLite(c, p))))];
    c.attacksPerAction = Math.max(b.attacksPerAction || 1, p.attacks);
    c.critRange = p.critRange;
    c.maxHpFeatures = p.hpBonus;
    // Skill totals with Jack of All Trades and skill buffs
    const sb = {}; const sk = R() ? R().SKILLS : {};
    Object.keys(sk).forEach(k => {
      const prof = (c.skillProf || {})[k] || 0;
      let v = p.mods[sk[k]] + Math.floor(p.pb * prof);
      if (!prof && p.jack) v += Math.floor(p.pb / 2);
      p.of('passiveBuff').forEach(x => { if (x.target === `skill_${k}`) v += Math.max(1, p.mods[x.mod]); });
      sb[k] = v;
    });
    c.skillBonuses = sb;
    // Permanent effects for kinds the rules read from effects (initiative / death save Advantage)
    c.effects = (c.effects || []).filter(e => !e.fxFeature);
    const kinds = [];
    if (p.advFor('initiative').length) kinds.push(['initiative', p.advFor('initiative')[0]]);
    if (p.advFor('death').length) kinds.push(['death', p.advFor('death')[0]]);
    kinds.forEach(([k, n]) => c.effects.push({ name: n, fxFeature: true, mods: { name: n, adv: [k] } }));
    // Heavy armor: Disadvantage on Stealth (rules.js reads mods.disSkills for checks with a skill)
    if (p.armor === 'heavy') c.effects.push({ name: 'Heavy armor', fxFeature: true, mods: { name: 'heavy armor', disSkills: ['stealth'] } });
    // Attacks from the sheet's weapons, with features applied
    const ws = (c.fxSrc.weapons || []);
    const atkKey = JSON.stringify((c.attacks || []).filter(a => a.kind !== 'spell'));
    if (ws.length && (set.attacks === undefined || set.attacks === atkKey)) {
      const spell = (c.attacks || []).filter(a => a.kind === 'spell');
      c.attacks = ws.map(w => {
        const wp = weaponProfile(p, w);
        const bonus = wp.dmgBonus;
        return { name: w.name || 'Weapon', prof: w.isProf !== false, toHit: wp.toHit, kind: wp.ranged ? 'ranged' : 'melee', damage: [{ dice: `${wp.dmgDice}${bonus ? (bonus > 0 ? '+' + bonus : bonus) : ''}`, type: String(wp.dmgType).toLowerCase() }], wp };
      }).concat(spell);
      set.attacks = JSON.stringify(c.attacks.filter(a => a.kind !== 'spell'));
    }
  }
  // A light host (no api) for things that only read state.
  // Whether the engine spends Heroic Inspiration for this creature: switched by the feature, else on for Auto mode only.
  const heroicOn = c => { const st = c.fx || {}; return st.heroicAuto !== undefined ? !!st.heroicAuto : (c.control || (c.kind === 'pc' ? 'player' : 'auto')) === 'auto'; };
  function engineHostLite(c, p) { return { p, st: c.fx || {}, isOn: n => !!((c.fx || {}).on || {})[n] }; }

  function engineHost(api, c) {
    const p = profileOf(c); if (!p) return null;
    const st = c.fx = c.fx || { on: {}, turn: {} }; st.on = st.on || {}; st.turn = st.turn || {};
    const S = api.state;
    const cr = t => (t && S.creatures[t.id]) || null;
    const rs = () => R().restrictions(c);
    const h = {
      id: c.id, p, st, self: T(c), auto: (c.control || 'player') === 'auto', armor: p.armor,
      res: n => c.resources[n] || null,
      spend: (n, k = 1) => { const r = c.resources[n]; if (!r || r.max - r.used < k) return false; r.used += k; return true; },
      restore: (n, k) => { const r = c.resources[n]; if (r) r.used = Math.max(0, r.used - k); },
      isOn: n => !!st.on[n],
      setOn: (n, v) => { if (v) st.on[n] = true; else delete st.on[n]; refresh(c); },
      roll: (e, o) => api.roll(e, o), d20: () => api.rng.die(20),
      log: t => api.emit('feature', `✨ ${c.name}: ${t}`, { actor: c.id }),
      hp: () => c.hp, maxHp: () => c.maxHp, heal: n => { if (!c.dead) api.heal(c, n); },
      tempHp: n => { if (n > (c.tempHp || 0)) { c.tempHp = n; api.emit('tempHp', `${c.name} gains ${n} Temporary HP.`, { target: c.id, amount: n }); } },
      allies: () => api.sideAlive(c.side).filter(x => x.id !== c.id && !R().isIncapacitated(x)).length,
      save: (t, abil, dc, label) => {
        const tc = cr(t); if (!tc || tc.dead) return true;
        const r = api.d20('save', tc, R().saveBonus(tc, abil), { ability: abil, dc });
        const ok = !r.autoFail && r.total >= dc;
        api.emit('save', `${tc.name} ${abil.toUpperCase()} save vs DC ${dc} (${label}): ${r.autoFail || api.describeD20(r)}. ${ok ? 'Success.' : 'Failure.'}`, { actor: tc.id, ability: abil, dc, total: r.total, success: ok });
        return ok;
      },
      selfSave: (abil, dc, label) => h.save(T(c), abil, dc, label),
      cond: (t, n, on, extra = {}) => { const tc = cr(t); if (!tc || tc.dead) return; const x = Object.assign({}, extra); if (x.turns) { x.tick = x.tick || 'end'; x.of = x.of || tc.id; } api.setCondition(tc, n, on, x); },
      hasCond: n => R().hasCond(c, n),
      dmg: (t, amount, type, label) => { const tc = cr(t); if (!tc || tc.dead || !amount) return; api.emit('feature', `✨ ${label}: ${amount} ${type} damage to ${tc.name}.`, { actor: c.id, target: tc.id }); api.applyDamage(tc, [{ amount, type }], { source: c.id }); },
      effect: (t, name, mods, turns) => { const tc = cr(t); if (!tc) return; tc.effects = (tc.effects || []).filter(e => e.name !== name); tc.effects.push({ name, mods: Object.assign({ name }, mods), source: c.id, turns: turns || 1, tick: 'start', of: c.id }); },
      reactionFree: () => !rs().blocked.reaction && (c.turn ? c.turn.reaction !== false : st.reactionRound !== S.combat.round),
      useReaction: () => { if (c.turn) c.turn.reaction = false; st.reactionRound = S.combat.round; },
      bonusFree: () => !rs().blocked.bonus && (!S.combat.active || !c.turn || c.turn.bonus !== false),
      useBonus: () => { if (S.combat.active && c.turn) c.turn.bonus = false; },
      other: t => api.sideAlive(t.side || 'enemy').find(x => x.id !== t.id) ? T(api.sideAlive(t.side || 'enemy').find(x => x.id !== t.id)) : null,
      retaliate: src => { (st.queue = st.queue || []).push({ type: 'retaliate', target: src.id }); },
      cleave: t => { (st.queue = st.queue || []).push({ type: 'cleave', from: t.id }); },
      slotsLeft: () => Object.values(c.slots || {}).reduce((s, x) => s + (x.max - x.used), 0),
      smiteSlot: () => { const lv = Object.keys(c.slots || {}).map(Number).sort((a, b) => a - b).find(l => c.slots[l].max - c.slots[l].used > 0); if (!lv) return 0; c.slots[lv].used += 1; return lv; },
      spendPactSlot: () => { const lv = Object.keys(c.slots || {}).map(Number).find(l => c.slots[l].max - c.slots[l].used > 0); if (!lv) return 0; c.slots[lv].used += 1; return lv; },
      recoverSlots: (levels, maxLvl) => { const got = []; let budget = levels; Object.keys(c.slots || {}).map(Number).filter(l => l <= maxLvl).sort((a, b) => b - a).forEach(l => { while (c.slots[l].used > 0 && l <= budget) { c.slots[l].used -= 1; budget -= l; got.push(l); } }); return got; },
      hasItem: re => (c.fxSrc.inventory || []).some(i => re.test(i.name || '')),
      foes: () => foesOf(api, c).map(T), inCombat: () => !!S.combat.active, enemyTurns: true,
      friends: () => api.sideAlive(c.side).filter(x => x.id !== c.id).map(T),
      healT: (t, n) => { const tc = cr(t); if (tc && !tc.dead && n > 0) api.heal(tc, n); },
      tempHpT: (t, n) => { const tc = cr(t); if (tc && !tc.dead && n > (tc.tempHp || 0)) { tc.tempHp = n; api.emit('tempHp', `${tc.name} gains ${n} Temporary HP.`, { target: tc.id, amount: n }); } },
      spendSlot: (min = 1) => { const lv = Object.keys(c.slots || {}).map(Number).sort((a, b) => a - b).find(l => l >= min && c.slots[l].max - c.slots[l].used > 0); if (!lv) return 0; c.slots[lv].used += 1; return lv; },
      gainSlot: lv => { c.slots = c.slots || {}; const s = c.slots[lv] = c.slots[lv] || { max: 0, used: 0 }; if (s.used > 0) s.used -= 1; else s.max += 1; return true; },
      strike: o => {
        const t0 = o.target && S.creatures[o.target.id];
        const atk = o.unarmed ? ((c.attacks || []).find(x => x.wp && x.wp.unarmed) || unarmedAttack(p)) : (o.attack || (c.attacks || []).filter(x => x.wp && (o.melee ? !x.wp.ranged : true)).sort((x, y) => E.dice.average((y.damage[0] || {}).dice) + y.toHit - E.dice.average((x.damage[0] || {}).dice) - x.toHit)[0] || unarmedAttack(p));
        for (let i = 0; i < (o.n || 1); i++) { const tt = t0 && !t0.dead && t0.hp > 0 ? t0 : foesOf(api, c)[0]; if (!tt) break; api.H.attack({ actor: c.id, target: tt.id, attack: atk }); }
      },
      // 'free' = no Opportunity Attacks; 'extra' = more movement this turn; 'teleport' costs no movement
      move: (kind, ft) => { if (kind === 'free' && c.turn) c.turn.disengaged = true; if (c.turn && ft && kind !== 'teleport') c.turn.movement += ft; },
      push: (t, ft) => api.emit('feature', `✨ ${c.name}: ${t.name} is pushed ${ft} ft.`, { actor: c.id, target: t.id }),
      // Heroic Inspiration: an Auto-mode creature spends it on a failed roll a reroll could save. A Player-mode
      // character keeps it (the engine can't stop to ask) until you switch it on with the feature "Heroic Inspiration".
      // Lucky and Tactical Mind: Auto mode spends them. A Player-mode character keeps them until switched on with the feature
      // ("Lucky", "Tactical Mind"), and the log says once that the roll could have used one.
      askReroll: (name, x = {}) => {
        const ra = st.rerollAuto || {}; if (ra[name] !== undefined) return !!ra[name];
        if (name === 'Tactical Mind' && (x.left || 0) < 2) return false;
        const on = (c.control || (c.kind === 'pc' ? 'player' : 'auto')) === 'auto';
        st.rerollHinted = st.rerollHinted || {};
        if (!on && !st.rerollHinted[name]) { st.rerollHinted[name] = true; api.emit('feature', `🍀 ${c.name} could have used ${name === 'Lucky' ? 'a Luck Point (Lucky) for Advantage on that roll' : name + ' on that check'}. It's kept for you: use the feature "${name}" to let the engine spend it on failed rolls.`, { actor: c.id }); }
        return on;
      },
      askHeroic: () => {
        const on = heroicOn(c);
        if (!on && !st.heroicHinted) { st.heroicHinted = true; api.emit('feature', `✨ ${c.name} could reroll that with Heroic Inspiration. It's kept for you: use the feature "Heroic Inspiration" to let the engine spend it on failed rolls.`, { actor: c.id }); }
        return on;
      }
    };
    if (S.combat.active) st.round = S.combat.round;
    return h;
  }
  const hostFor = (api, c) => isPC(c) ? engineHost(api, c) : null;

  function attackModsEngine(api, att, tgt, atk, a) {
    const out = { adv: [], dis: [], toHit: 0 };
    const ha = hostFor(api, att);
    let ctx = null;
    // a "Sapped" monster has Disadvantage on its next attack
    const sap = (att.effects || []).find(e => e.name === 'Sapped');
    if (sap) { out.dis.push('Sapped'); att.effects = att.effects.filter(e => e !== sap); }
    if (ha && atk.wp) {
      ctx = { wp: atk.wp, target: T(tgt), hasDis: false };   // hasDis: checked below, once the defender's side is known
      const m = attackMods(ha, ctx);
      out.adv.push(...m.adv); out.dis.push(...m.dis); out.toHit += m.toHit;
      ha.st.pending = { brutal: !!ctx.brutal };
    } else if (ha && atk.kind === 'spell') {
      ha.p.advFor('attack_spell').forEach(s => out.adv.push(s));
    }
    const ht = hostFor(api, tgt);
    const d = ht ? defenseMods(ht, { attackerId: att.id, incapacitated: R().isIncapacitated(tgt) }) : null;
    if (d) { out.adv.push(...d.adv); out.dis.push(...d.dis); }
    // Brutal Strike can't be used on a roll with Disadvantage (conditions, range, the defender's features): keep Reckless Attack's Advantage
    if (ctx && ctx.brutal) {
      const ranged = (a && a.ranged) ?? (atk.kind === 'ranged');
      const base = R().d20Modifiers('attack', att, { target: tgt, ranged, within5: (a && a.within5) ?? !ranged, hostileNearby: a && a.hostileNearby, longRange: a && a.longRange });
      if (base.dis.length || out.dis.length || [].concat((a && a.dis) || []).filter(Boolean).length) { ctx.brutal = false; ha.st.pending = { brutal: false }; out.adv.unshift('Reckless Attack'); }
    }
    if (d && d.noAdv) {
      const base = R().d20Modifiers('attack', att, { target: tgt, ranged: atk.kind === 'ranged', within5: atk.kind !== 'ranged' });
      if ((base.adv.length || out.adv.length) && !base.dis.length && !out.dis.length) { out.adv.length = 0; out.dis.push(`${d.noAdv} (no Advantage against it)`); }
    }
    return out;
  }
  function onHitEngine(api, att, tgt, atk, o) {
    const h = hostFor(api, att); if (!h) return [];
    const r = o.r || {};
    const ctx = { target: T(tgt), wp: atk.wp || { ability: 'str', dmgType: (atk.damage[0] || {}).type }, crit: o.crit, adv: r.mode === 'adv', dis: r.mode === 'dis', natural: r.d20, base: (o.parts || [])[0], brutal: (h.st.pending || {}).brutal, flurry: !!h.st.turn.flurry, spell: atk.kind === 'spell' };
    if (!atk.wp && atk.kind !== 'spell') return [];
    const parts = onHit(h, ctx);
    h.st.pending = null;
    return parts;
  }
  function onMissEngine(api, att, tgt, atk) {
    const h = hostFor(api, att); if (!h || !atk.wp) return [];
    return onMiss(h, { target: T(tgt), wp: atk.wp });
  }
  function onD20Engine(api, c, kind, result, opts = {}) {
    // Paladin auras: an ally's Aura of Protection adds to this creature's saves
    let aura = false;
    if (kind === 'save' && !result.autoFail) { const au = auraFor(api, c); if (au.save) { aura = true; result = Object.assign({}, result, { total: result.total + au.save, extraText: `${result.extraText || ''} [${au.from} +${au.save}]` }); } }
    const h = hostFor(api, c); if (!h) return aura ? result : null;
    const prof = kind === 'check' && opts.skill ? !!(c.skillProf || {})[opts.skill] : false;
    // Concentration: Relentless Hunter (damage can't break Hunter's Mark), Advantage from Eldritch Mind / War Caster
    if (kind === 'save' && opts.concentration) {
      if (h.p.has('Relentless Hunter') && c.concentration && /hunter.s mark/i.test(c.concentration.spell || '')) return Object.assign({}, result, { total: Math.max(result.total, opts.dc || 0), extraText: `${result.extraText || ''} [Relentless Hunter: damage can't break Hunter's Mark]` });
      const why = h.p.advFor('save_vs_concentration')[0];
      if (why && result.mode !== 'adv' && result.mode !== 'dis' && !result.autoFail) { const n = h.d20(); if (n > result.d20) result = Object.assign({}, result, { total: result.total + n - result.d20, d20: n, extraText: `${result.extraText || ''} [${why}: Advantage, second d20 ${n}]` }); }
    }
    const x = onD20(h, kind, result, { dc: opts.dc, ability: opts.ability, against: opts.against, proficient: prof, skill: opts.skill, concentration: !!opts.concentration, spell: !!opts.spell });
    if (!x) return opts.concentration || aura ? result : null;
    return Object.assign({}, result, { d20: x.d20, total: x.total, extraText: `${result.extraText || ''} [${x.note}]` }, x.forceHit ? { forceHit: true } : null);
  }
  // Auras of the other party members that reach this creature (Aura of Protection / Courage / Devotion).
  // The engine has no distances here: an ally who is up and not Incapacitated counts as within the aura.
  function auraFor(api, c) {
    const out = { save: 0, condImmune: [], resist: [], from: '' };
    if (!api || !api.sideAlive || !c) return out;
    api.sideAlive(c.side).forEach(x => {
      if (x.id === c.id || !isPC(x) || R().isIncapacitated(x)) return;
      const p = profileOf(x);
      p.list.forEach(e => { const a = e.def.aura; if (!a) return;
        if (a.save) { const v = Math.max(1, scale(a.save, ectx(p, e))); if (v > out.save) { out.save = v; out.from = `${x.name}'s ${e.name}`; } }
        (a.condImmune || []).forEach(k => { if (!out.condImmune.includes(k)) { out.condImmune.push(k); out[k] = `${x.name}'s ${e.name}`; } });
        (a.resist || []).forEach(k => { if (!out.resist.includes(k)) { out.resist.push(k); out.resistFrom = `${x.name}'s ${e.name}`; } }); });
    });
    return out;
  }
  // core.js asks this before it puts a condition on a creature: the name of the aura that blocks it, or ''.
  function auraImmune(api, c, name) { const au = auraFor(api, c); return au.condImmune.includes(name) ? au[name] : ''; }
  function onDamageEngine(api, c, parts, opts = {}) {
    const S = api.state;
    const src = opts.source && S.creatures[opts.source];
    let out = parts;
    // Boon of Irresistible Offense: B/P/S damage ignores Resistance
    const hs = src && hostFor(api, src);
    if (hs && hs.p.hooks.irresistible) out = out.map(x => BPS.includes(x.type) && (c.resist || []).includes(x.type) ? Object.assign({}, x, { amount: x.amount * 2 }) : x);
    else if (hs && hs.p.ignoreResist.length) out = out.map(x => hs.p.ignoreResist.includes(x.type) && (c.resist || []).includes(x.type) ? Object.assign({}, x, { amount: x.amount * 2 }) : x);   // ignoreResist fx (Elemental Adept)
    // an ally's aura that gives Resistance (a pack's Aura of Warding): halved here, unless the creature already resists or ignores that type
    if (c.side) {
      const au = auraFor(api, c);
      if (au.resist.length && out.some(x => au.resist.includes(x.type) && x.amount > 0 && !(c.resist || []).includes(x.type) && !(c.immune || []).includes(x.type))) {
        out = out.map(x => au.resist.includes(x.type) && !(c.resist || []).includes(x.type) && !(c.immune || []).includes(x.type) ? Object.assign({}, x, { amount: Math.floor(x.amount / 2) }) : x);
        api.emit('feature', `✨ ${c.name}: Resistance from ${au.resistFrom}.`, { actor: c.id });
      }
    }
    const h = hostFor(api, c);
    if (h) {
      const ev = api.pending();
      const last = ev[ev.length - 1] || {};
      const attack = last.type === 'attackHit' && last.target === c.id;
      let melee = false;
      if (attack && src) { const a = (src.attacks || []).find(x => x.name === last.attack); melee = !a || a.kind !== 'ranged'; }
      // Evasion: DEX save for half → none on a success, half on a failure
      if (h.p.evasion && !R().isIncapacitated(c)) {
        const sv = ev.slice().reverse().find(e => e.type === 'save' && e.actor === c.id);
        const ma = ev.slice().reverse().find(e => e.type === 'monsterAction');
        if (sv && sv.ability === 'dex' && ma && last.type !== 'attackHit') {
          const mc = S.creatures[ma.actor], act = mc && (mc.actions || []).find(x => x.name === ma.action);
          if (act && act.save && act.save.half) { out = out.map(x => Object.assign({}, x, { amount: sv.success ? 0 : Math.floor(x.amount / 2) })); api.emit('feature', `✨ ${c.name}: Evasion (${sv.success ? 'no damage' : 'half damage'}).`, { actor: c.id }); }
        }
      }
      const res = onDamaged(h, out, { attack, source: src ? T(src) : null, melee });
      out = res.parts;
      if (res.notes.length) api.emit('feature', `✨ ${c.name}: ${res.notes.join('; ')}.`, { actor: c.id });
    }
    // Dark One's Blessing for the attacker when this blow drops the target
    if (hs && hs.p.hooks.darkOnesBlessing && c.side !== src.side && c.hp > 0) {
      const total = out.reduce((s, x) => s + R().adjustDamage(c, x.amount, x.type).amount, 0);
      if (total >= c.hp + (c.tempHp || 0)) { const n = Math.max(1, hs.p.mods.cha + clv(hs.p, 'Warlock')); hs.log(`Dark One's Blessing: ${n} Temp HP.`); hs.tempHp(n); }
    }
    return out;
  }
  function onDropToZeroEngine(api, c) {
    const h = hostFor(api, c); if (!h) return false;
    const hp = onDropToZero(h, {});
    if (hp > 0) { c.hp = hp; api.emit('feature', `✨ ${c.name} stays up with ${hp} HP.`, { actor: c.id }); return true; }
    return false;
  }
  function onTurnEngine(api, c, when) {
    const S = api.state;
    if (when === 'start') {
      // First turn of a fight: initiative features for every party member
      if (S.combat.active) Object.values(S.creatures).forEach(x => { if (isPC(x) && x.fx && !x.fx.combat && !x.dead) { const hx = engineHost(api, x); const lines = onInitiative(hx); if (lines.length) hx.log(lines.join('; ')); } });
      // Holy Nimbus: enemies starting their turn near a paladin take radiant damage
      Object.values(S.creatures).forEach(x => { if (isPC(x) && x.side !== c.side && x.hp > 0 && x.fx && x.fx.on && x.fx.on['Holy Nimbus'] && c.hp > 0) { const hx = engineHost(api, x); hx.dmg(T(c), hx.p.mods.cha + hx.p.pb, 'radiant', 'Holy Nimbus'); } });
      // Aura of Protection: allies get the paladin's save bonus while the paladin stands
      Object.values(S.creatures).forEach(x => {
        if (!isPC(x)) return; const px = profileOf(x); if (!px || !px.has('Aura of Protection')) return;
        const val = scale('chaMod', px.ctx), up = x.hp > 0 && !x.dead && !R().isIncapacitated(x);
        api.sideAlive(x.side).forEach(al => { if (al.id === x.id) return; al.effects = (al.effects || []).filter(e => e.name !== `Aura of Protection (${x.name})`); if (up) al.effects.push({ name: `Aura of Protection (${x.name})`, mods: { name: `Aura of Protection (${x.name})`, saveBonus: val }, source: x.id }); });
      });
    }
    const h = hostFor(api, c); if (!h) return;
    if (when === 'start') {
      const ended = [];
      Object.keys(h.st.on).forEach(n => { const e = h.p.list.find(x => x.name === n); const ends = e && ((e.def.toggle || {}).endsOn || e.def.endsOn); if (ends === 'nextTurn' || n === 'Steady Aim') { delete h.st.on[n]; ended.push(n); } });
      if (ended.length) { refresh(c); h.log(`${ended.join(', ')} ended.`); }
      const lines = onTurnStart(h); if (lines.length) h.log(lines.join('; '));
    } else {
      const lines = onTurnEnd(h); if (lines.length) h.log(lines.join('; '));
    }
  }
  function onRestEngine(api, c, kind) {
    const h = hostFor(api, c); if (!h) return;
    h.st.on = {}; refresh(c);
    if (kind === 'long') Object.values(c.resources || {}).forEach(r => { r.used = 0; });
    const lines = onRest(h, kind); if (lines.length) h.log(lines.join('; '));
  }

  // --- useFeature: the one engine action for pressing a feature ---
  function findUsable(p, name, option) {
    const n = String(name || '').toLowerCase();
    const all = usable(p);
    let u = all.find(x => x.name.toLowerCase() === n) || all.find(x => x.label.toLowerCase() === n);   // a feature's own name first: "Starry Form: Archer" is a button, and also Starry Form's label once Archer is picked
    let opt = null;
    if (!u) {
      // an option name ("Flurry of Blows", "Turn Undead", "Dash")
      all.forEach(x => { const o = optionsOf(p, x).find(o => o.name.toLowerCase() === n); if (o && !u) { u = x; opt = o; } });
    }
    if (u && option) opt = optionsOf(p, u).find(o => o.name.toLowerCase() === String(option).toLowerCase()) || null;
    return u ? { u, opt } : null;
  }
  function optionsOf(p, u) {
    const lv = ectx(p, u).level;   // an option's level is its class's level
    let out = (u.options || []).filter(o => !o.min || lv >= o.min);
    // options you pick a few of (maneuvers): only the picked ones, once you have picked
    const pick = u.def && u.def.pick; const picked = pick ? [].concat((p.choices || {})[pick.key] || []) : [];
    if (picked.length) out = out.filter(o => o.always || picked.includes(o.name));
    if (u.name === 'Cunning Strike') p.list.forEach(e => { if (e.def.cunning) out.push({ name: e.def.cunning.name, text: e.def.cunning.text || '', use: { cunning: e.def.cunning.name } }); });
    return out.concat(extraOptions(p, u.name));
  }
  // Options other features add to this one: a subclass's Channel Divinity (cdOption; a feature with cd: true or optionOf: 'Channel Divinity'
  // is one, spending that feature's use), and addOption: { to: "Monk's Focus", name, cost, act, use, text }. use.toggle: the switch it turns on.
  function extraOptions(p, name) {
    const out = [], sw = (o, n) => (o.use && o.use.toggle === true ? Object.assign({}, o, { use: Object.assign({}, o.use, { toggle: n }) }) : o);
    p.list.forEach(e => {
      const d = e.def;
      if (name === 'Channel Divinity' && d.cdOption) out.push(sw(d.cdOption, e.name));
      else if (d.optionOf === name || (d.cd && name === 'Channel Divinity')) out.push(Object.assign({ name: e.name, text: d.text || '', act: d.act, use: d.toggle ? Object.assign({}, d.use, { toggle: e.name }) : d.use || { note: '' } }, d.use && d.use.cost ? { cost: d.use.cost } : {}));
      [].concat(d.addOption || []).forEach(o => { if (o.to === name) out.push(o); });
    });
    return out;
  }
  // Who may attune to an item (attuneBy: ['Wizard'] or 'spellcaster'): '' when this character may, else who may.
  function canAttune(d, def) {
    const by = def && def.attuneBy; if (!by) return '';
    if (by === 'spellcaster') return d.spellAbility || (d.spells || []).length ? '' : 'a spellcaster';
    const cls = classesOf(d).map(c => c.className); return [].concat(by).some(n => cls.includes(n)) ? '' : [].concat(by).join(' or ');
  }
  // No option named: heal a hurt ally (or the target if it's an ally), Turn Undead against undead, else harm.
  function autoOption(api, c, p, u, tgt) {
    const opts = optionsOf(p, u); if (!opts.length) return null;
    const ally = tgt ? tgt.side === c.side : false;
    const hurt = api.sideAlive(c.side).some(x => x.hp < x.maxHp / 2);
    const heal = opts.find(o => o.use && o.use.heal), harm = opts.find(o => o.use && (o.use.damage || o.use.save));
    if (heal && (ally || (!tgt && hurt))) return heal;
    const undead = opts.find(o => /turn undead/i.test(o.name));
    const foes = api.sideAlive(c.side === 'party' ? 'enemy' : 'party');
    if (undead && !tgt && foes.filter(f => /undead/i.test(f.type || '')).length >= 2) return undead;
    return harm || opts[0];
  }
  function useFeatureEngine(api, a) {
    const c = api.get(a.actor);
    const h = hostFor(api, c);
    if (!h) throw new Error(`${c.name} has no character features.`);
    const p = h.p;
    if (/^heroic inspiration$/i.test(a.feature)) { const st = c.fx = c.fx || { on: {}, turn: {} }; st.heroicAuto = !heroicOn(c); api.emit('feature', `✨ ${c.name}: Heroic Inspiration is ${st.heroicAuto ? 'used automatically on a failed d20 Test that a reroll could save' : 'kept (not used automatically)'}.`, { actor: c.id }); return; }
    if (/^(lucky|tactical mind)$/i.test(a.feature)) {
      const name = /^lucky$/i.test(a.feature) ? 'Lucky' : 'Tactical Mind'; const st = c.fx = c.fx || { on: {}, turn: {} }; st.rerollAuto = st.rerollAuto || {};
      const auto = (c.control || (c.kind === 'pc' ? 'player' : 'auto')) === 'auto';
      st.rerollAuto[name] = !(st.rerollAuto[name] !== undefined ? st.rerollAuto[name] : auto);
      api.emit('feature', `🍀 ${c.name}: ${name} is ${st.rerollAuto[name] ? 'used automatically on a failed d20 Test it could save' : 'kept (not used automatically)'}.`, { actor: c.id }); return;
    }
    if (a.feature === 'Divine Smite') { h.setOn('Divine Smite', !h.isOn('Divine Smite')); api.emit('feature', `✨ ${c.name}: Divine Smite ${h.isOn('Divine Smite') ? 'ready for the next melee hit' : 'cancelled'}.`, { actor: c.id }); return; }
    if (a.feature === "Move Hunter's Mark") { const t = api.get(a.target); h.st.mark = t.id; h.log(`Hunter's Mark moves to ${t.name}.`); return; }
    const found = findUsable(p, a.feature, a.option);
    if (!found) throw new Error(`${c.name} has no usable feature "${a.feature}". Usable: ${usable(p).map(x => x.name).join(', ') || '(none)'}`);
    const { u } = found; let opt = found.opt;
    // an option that exists but isn't yours yet (its level, or not among your picks) is refused, not swapped for another
    if (a.option && !opt && (u.options || []).some(o => o.name.toLowerCase() === String(a.option).toLowerCase())) throw new Error(`${c.name} can't use ${u.name}: ${a.option} isn't available to this character yet.`);
    if (!opt && optionsOf(p, u).length && !(u.toggle && h.isOn(u.name))) {
      opt = autoOption(api, c, p, u, a.target ? api.get(a.target) : null);
      if (opt) h.log(`${u.name}: chose ${opt.name}.`);
    }
    const use = (opt && opt.use) || u.use || {};
    const act = (opt && opt.act) || u.act;
    const rs = R().restrictions(c);
    const label = opt ? `${u.name}: ${opt.name}` : u.label;   // u.label names the option picked at Sync ("Giant Ancestry: Hill's Tumble")
    // switching a toggle off is free
    if (u.toggle && h.isOn(u.name) && !(opt && opt.use)) { h.setOn(u.name, false); h.log(`${u.name} ends.`); toggledOff(h, u); return; }
    const X = { u, opt, use, label, env: { target: a.target ? T(api.get(a.target)) : null, amount: a.amount } };
    const pre = preUse(h, X);
    if (pre && pre.error) throw new Error(`${c.name} can't use ${label}: ${pre.error}.`);
    if (pre && pre.done) return;
    if (act === 'bonus' && rs.blocked.bonus) throw new Error(`${c.name} can't use ${label}: ${rs.blocked.bonus}.`);
    if ((act === 'action' || act === 'magic') && rs.blocked.action) throw new Error(`${c.name} can't use ${label}: ${rs.blocked.action}.`);
    if (act === 'reaction' && rs.blocked.reaction) throw new Error(`${c.name} can't use ${label}: ${rs.blocked.reaction}.`);
    // cost
    const costRes = opt && opt.cost ? (u.name === 'Channel Divinity' || u.def.uses ? u.name : u.name) : (use.cost ? use.cost.res : (u.def.uses !== undefined && !u.def.pool ? u.name : null));
    const costN = opt && opt.cost ? opt.cost : use.cost ? use.cost.n : 1;
    const parentUses = opt && !opt.cost && !opt.free && u.def.uses !== undefined && !u.def.pool ? u.name : null;
    const resName = opt && opt.free ? null : (parentUses || costRes);
    // a pool (Focus Points, Sorcery Points) is spent by an option's cost or the feature's own cost; a healing pool by the amount
    const pays = !!resName && (!u.def.pool || !!(opt && opt.cost) || !!use.cost);
    const cdUse = u.def.cd || u.name === 'Sacred Weapon' || u.name === 'Preserve Life';   // spends a Channel Divinity use
    if (cdUse) { if (left(h, 'Channel Divinity') < 1) throw new Error('No Channel Divinity uses left.'); }
    else if (pays && left(h, resName) < costN) {
      if (u.name === 'Innate Sorcery' && clv(p, 'Sorcerer') >= 7 && left(h, 'Font of Magic') >= 2) { h.spend('Font of Magic', 2); }
      else if (use.orCost && left(h, use.orCost.res) >= use.orCost.n) { h.spend(use.orCost.res, use.orCost.n); h.log(`${label}: paid with ${use.orCost.n} ${use.orCost.res}.`); }
      else throw new Error(`${c.name} has no ${resName} left.`);
    }
    // action economy
    const S = api.state;
    if (S.combat.active && c.turn) {
      if (act === 'bonus') { if (c.turn.bonus === false) throw new Error(`${c.name} has already used its Bonus Action this turn.`); c.turn.bonus = false; }
      if (act === 'action' || act === 'magic') { if (c.turn.action === false) throw new Error(`${c.name} has already used its action this turn.`); c.turn.action = false; }
      if (act === 'reaction') { if (c.turn.reaction === false) throw new Error(`${c.name} has already used its Reaction.`); c.turn.reaction = false; }
    }
    if (cdUse) h.spend('Channel Divinity', 1);
    else if (pays) h.spend(resName, costN);
    const tgt = a.target ? api.get(a.target) : null;
    const ctx = ectx(p, u);   // the feature's own class level (multiclass)
    // toggles
    if (u.toggle && !(opt && opt.use && !opt.use.toggle)) {
      h.setOn(u.name, true);
      if (u.name === 'Rage' && p.hooks.mindlessRage) ['charmed', 'frightened'].forEach(k => { if (c.conditions[k]) api.setCondition(c, k, false); });
      if (u.name === 'Rage' && c.concentration) c.concentration = null;
      h.log(`${label}${resName ? ` (${left(h, resName)} left)` : ''}: ${u.def.text.split('.')[0]}.`);
      postUse(h, X);
      return;
    }
    const pool = u.def.pool;
    if (use.heal || (u.def.heals && pool)) {
      const who = tgt || c;
      let amt;
      if (pool && u.def.poolDie) {
        // a pool of dice (Warrior of the Gods, Healing Light): spend dice, roll them, heal the total
        const sides = parseInt(String(u.def.poolDie).replace(/^d/, '')) || 6, cap = u.def.poolMax !== undefined ? Math.max(1, scale(u.def.poolMax, ctx)) : 99;
        const want = Math.min(left(h, u.name), cap, a.amount || Math.max(1, Math.ceil((who.maxHp - who.hp) / ((sides + 1) / 2))));
        if (want <= 0 || who.hp >= who.maxHp) throw new Error(left(h, u.name) <= 0 ? `${c.name} has no ${u.name} dice left.` : `${who.name} is already at full HP.`);
        h.spend(u.name, want); const r = api.roll(`${want}d${sides}`); amt = r.total; h.log(`${label}: ${r.text} = ${r.total} (${left(h, u.name)} dice left).`);
      }
      else if (pool) {
        const cured = u.name === 'Lay on Hands' ? layOnHandsCure(h, T(who)) : 0;
        const want = Math.min(left(h, u.name), a.amount || (who.maxHp - who.hp));
        if (want <= 0 && !cured) throw new Error(left(h, u.name) <= 0 ? `${c.name} has no ${u.name} left.` : `${who.name} is already at full HP.`);
        if (want > 0) h.spend(u.name, want); amt = Math.max(0, want);
      }
      else { const ex = dice(use.heal, ctx); const r = p.of('maxHealing').length && u.name !== 'Second Wind' && !u.def.species ? { total: diceMax(ex), text: ex + ' (max)' } : api.roll(ex); amt = r.total; h.log(`${label}: ${r.text} = ${r.total}.`); }
      if (use.capHalf) amt = Math.min(amt, Math.max(0, Math.floor(who.maxHp / 2) - who.hp));
      api.heal(who, Math.max(0, amt));
    }
    if (use.tempHp) { const ex = typeof use.tempHp === 'object' ? dice(use.tempHp, ctx).replace('2*MA', `2${(p.martialArts || '1d6').slice(1)}`) : dice(use.tempHp, ctx); if (ex) { const r = api.roll(ex); h.tempHp(r.total); } }
    const acts = [].concat(use.action || []);
    if (acts.includes('dodge')) { c.effects = c.effects.filter(e => e.name !== 'Dodge'); c.effects.push({ name: 'Dodge', mods: { name: 'dodging', attackersDis: true, advSaves: ['dex'] }, turns: 1, tick: 'start', of: c.id }); h.log(`${label}: Dodging until the start of its next turn.`); }
    if (acts.includes('dash')) { if (c.turn) c.turn.movement += R().speedOf(c); h.log(`${label}: Dash.`); }
    if (acts.includes('disengage')) { if (c.turn) c.turn.disengaged = true; h.log(`${label}: Disengage.`); }
    if (acts.includes('hide')) api.H.check({ actor: c.id, skill: 'stealth', dc: 15 });
    // Font of Magic: a.amount is the slot level (default: level 1 to create, the lowest slot you have to convert)
    if (use.makeSlot || use.burnSlot) {
      const costs = { 1: 2, 2: 3, 3: 5, 4: 6, 5: 7 };
      if (use.makeSlot) {
        const lvl = a.amount || 1;
        if (!(lvl >= 1 && lvl <= Math.min(5, Math.ceil(clv(p, 'Sorcerer') / 2)))) throw new Error(`${c.name} can't create a level ${lvl} spell slot yet.`);
        if (!h.spend('Font of Magic', costs[lvl])) throw new Error(`${c.name} needs ${costs[lvl]} Sorcery Points for a level ${lvl} slot.`);
        h.gainSlot(lvl); h.log(`Font of Magic: a level ${lvl} spell slot for ${costs[lvl]} Sorcery Points.`);
      } else {
        const lvl = a.amount ? (c.slots && c.slots[a.amount] && c.slots[a.amount].max - c.slots[a.amount].used > 0 ? (c.slots[a.amount].used += 1, a.amount) : 0) : h.spendSlot(1);
        if (!lvl) throw new Error(`${c.name} has no spell slot to convert.`);
        h.restore('Font of Magic', lvl); h.log(`Font of Magic: a level ${lvl} slot becomes ${lvl} Sorcery Points.`);
      }
    }
    if (use.condition) { api.setCondition(c, use.condition, true, { source: c.id, turns: (use.turns || 1) + 1, tick: 'end', of: c.id }); }
    if (use.mark) { const t = tgt || foesOf(api, c)[0]; if (!t) throw new Error("Hunter's Mark needs a target."); h.st.mark = t.id; c.concentration = { spell: "Hunter's Mark" }; h.log(`Hunter's Mark on ${t.name} (${left(h, u.name)} free casts left).`); }
    if (use.inspire) { const t = tgt; if (!t || t.id === c.id) throw new Error('Bardic Inspiration needs an ally as target.'); t.fx = t.fx || { on: {}, turn: {} }; t.fx.inspiration = { die: dice(u.def.roll, ctx), from: c.name }; h.log(`gives ${t.name} Bardic Inspiration (${t.fx.inspiration.die}).`); }
    if (use.extraAction) { if (c.turn) { c.turn.action = true; c.turn.attacksLeft = 0; } h.log('Action Surge: one more action this turn.'); }
    if (use.pactRecover) { const got = []; Object.keys(c.slots || {}).forEach(l => { const s = c.slots[l]; const n = clv(p, 'Warlock') >= 20 ? s.used : Math.min(s.used, Math.ceil(s.max / 2)); s.used -= n; if (n) got.push(n); }); h.log(`Magical Cunning: ${got.reduce((a, b) => a + b, 0)} Pact slot(s) back.`); }
    if (use.flurry) {
      const n = scale(use.flurry, ctx), t = tgt || foesOf(api, c)[0];
      const unarmed = (c.attacks || []).find(x => x.wp && x.wp.unarmed) || unarmedAttack(p);
      h.st.turn.flurry = true;
      for (let i = 0; i < n; i++) { const tt = t && !t.dead && t.hp > 0 ? t : foesOf(api, c)[0]; if (!tt) break; api.H.attack({ actor: c.id, target: tt.id, attack: unarmed }); }
      h.st.turn.flurry = false;
    }
    if (use.save) {
      const dcv = dcOf(h, use.save.dc, null, u.def && u.def.cls);
      let targets = a.targets ? a.targets.map(id => api.get(id)) : tgt ? [tgt] : (use.area ? foesOf(api, c) : foesOf(api, c).slice(0, 1));
      if (use.only) targets = targets.filter(t => isType(t, new RegExp(use.only, 'i')));
      if (use.maxTargets !== undefined) targets = targets.slice(0, Math.max(1, scale(use.maxTargets, ctx)));
      if (!targets.length) throw new Error(`${label} needs a target.`);
      const dmgSpec = use.damage ? dice(use.damage.dice, ctx) : null;
      const dmgType = use.damage ? (use.damage.type === 'ancestry' ? p.ancestry() || 'fire' : use.damage.type) : null;
      const roll = dmgSpec ? api.roll(dmgSpec) : null;
      h.log(`${label}: ${use.save.abil.toUpperCase()} save DC ${dcv}${roll ? `, ${roll.text} = ${roll.total} ${dmgType}` : ''}.`);
      targets.forEach(t => {
        const ok = h.save(T(t), use.save.abil, dcv, label);
        if (roll && (!ok || use.save.half)) api.applyDamage(t, [{ amount: ok ? Math.floor(roll.total / 2) : roll.total, type: dmgType }], { source: c.id });
        if (!ok && use.conditions) use.conditions.forEach(k => { if (!t.dead) api.setCondition(t, k, true, { source: c.id, turns: use.turns || 10, tick: 'end', of: t.id }); });
        if (!ok && use.push && !t.dead) h.push(T(t), use.push);
        if (!ok && use.effect && !t.dead) h.effect(T(t), use.effect.name || label, use.effect.mods || {}, use.effect.turns || 1);
        if (!ok && use.sear && clv(p, 'Cleric') >= 5 && !t.dead) { const x = api.roll(`${Math.max(1, p.mods.wis)}d8`); api.applyDamage(t, [{ amount: x.total, type: 'radiant' }], { source: c.id }); }
      });
    }
    if (use.note) h.log(`${label}: ${use.note}`);
    const did = postUse(h, X);
    if (!did && !use.makeSlot && !use.burnSlot && !use.heal && !use.tempHp && !use.action && !use.save && !use.mark && !use.inspire && !use.extraAction && !use.flurry && !use.pactRecover && !use.note && !use.condition && !(u.def.heals && pool))
      h.log(`uses ${label}${resName && c.resources[resName] ? ` (${left(h, resName)}/${c.resources[resName].max} left)` : ''}. ${(opt && opt.text) || (u.choice && u.choice.text) || u.def.text}`);
  }
  const foesOf = (api, c) => api.sideAlive(c.side === 'party' ? 'enemy' : 'party').filter(x => !R().restrictions(c).cantAttack.includes(x.id)).sort((x, y) => (x.hp / x.maxHp) - (y.hp / y.maxHp));
  function unarmedAttack(p) { const wp = weaponProfile(p, { name: 'Unarmed Strike', ability: 'str', dmgDice: '1', dmgType: 'Bludgeoning', isProf: true }); return { name: 'Unarmed Strike', toHit: wp.toHit, kind: 'melee', damage: [{ dice: `${wp.dmgDice}${wp.dmgBonus ? (wp.dmgBonus > 0 ? '+' + wp.dmgBonus : wp.dmgBonus) : ''}`, type: 'bludgeoning' }], wp }; }

  // Auto mode for a party member: features first, then the Attack action (with Extra Attack,
  // Action Surge, Flurry / bonus Unarmed Strike). Returns true if it played the turn.
  function autoTurnEngine(api, c, foes) {
    const h = hostFor(api, c); if (!h) return false;
    const p = h.p, S = api.state;
    const weapons = (c.attacks || []).filter(x => x.wp && (x.damage || []).length);
    const avg = x => (x.damage || []).reduce((s, d) => s + E.dice.average(d.dice), 0) + x.toHit;
    const best = weapons.slice().sort((x, y) => avg(y) - avg(x))[0];
    const tryUse = act => { try { useFeatureEngine(api, Object.assign({ actor: c.id }, act)); return true; } catch (e) { return false; } };
    const alive = () => foesOf(api, c);
    let target = alive()[0];
    if (!target) return false;
    const allies = api.sideAlive(c.side).filter(x => x.id !== c.id);
    // bonus actions / free toggles
    const s = { round: S.combat.round, foes: alive().length, target: T(target), markAlive: h.st.mark != null && !!alive().find(x => x.id === h.st.mark), strWeapon: !!best && best.wp.ability === 'str' && !best.wp.ranged,
      allyToInspire: (allies.filter(x => x.fx && !x.fx.inspiration && x.hp > 0)[0] ? T(allies.filter(x => x.fx && !x.fx.inspiration && x.hp > 0)[0]) : null),
      hasAdv: false, allyNear: allies.some(x => x.hp > 0), finesseOrRanged: !!best && (best.wp.finesse || best.wp.ranged) };
    const { plan } = autoPlan(h, s);
    plan.forEach(x => tryUse({ feature: x.name, target: x.target ? x.target.id : undefined }));
    // heal a badly hurt ally with Lay on Hands / Divine Spark instead of attacking
    const hurt = allies.filter(x => x.hp > 0 && x.hp < x.maxHp * 0.3)[0] || allies.filter(x => x.hp === 0 && !x.dead)[0];
    if (hurt && p.has('Lay on Hands') && left(h, 'Lay on Hands') >= 5 && (!c.turn || c.turn.bonus !== false)) tryUse({ feature: 'Lay on Hands', target: hurt.id, amount: Math.min(left(h, 'Lay on Hands'), hurt.maxHp - hurt.hp) });
    if (!best) {
      if (hurt && p.has('Channel Divinity') && left(h, 'Channel Divinity') > 0 && p.classLevel('Cleric') > 0) { tryUse({ feature: 'Channel Divinity', option: 'Divine Spark (heal)', target: hurt.id }); return true; }
      return false;
    }
    // Breath Weapon replaces one attack when it can catch two foes
    let attacks = c.attacksPerAction || 1;
    if (p.has('Breath Weapon') && left(h, 'Breath Weapon') > 0 && alive().length >= 2) { tryUse({ feature: 'Breath Weapon', targets: alive().slice(0, 2).map(x => x.id) }); attacks -= 1; if (c.turn) c.turn.attacksLeft = 0; }
    const attackRound = (n) => {
      for (let i = 0; i < n; i++) {
        target = alive()[0]; if (!target || c.hp <= 0 || c.dead) break;
        api.H.attack({ actor: c.id, target: target.id, attack: best.name, as: 'action' });
        flushQueue(api, c);
      }
    };
    if (attacks > 0) attackRound(attacks);
    // Action Surge: another Attack action when foes are still up
    if (p.has('Action Surge') && left(h, 'Action Surge') > 0 && alive().length && (S.combat.round === 1 || alive().reduce((t, x) => t + x.hp, 0) > 20)) { if (tryUse({ feature: 'Action Surge' })) attackRound(c.attacksPerAction || 1); }
    // Bonus Action attacks: Flurry of Blows or the Martial Arts strike
    if (p.has('Martial Arts') && alive().length && c.turn && c.turn.bonus !== false && !R().restrictions(c).blocked.bonus) {
      if (clv(p, 'Monk') >= 2 && left(h, "Monk's Focus") >= 2) tryUse({ feature: 'Flurry of Blows', target: alive()[0].id });
      else if (!p.martialArtsOff) { c.turn.bonus = false; api.H.attack({ actor: c.id, target: alive()[0].id, attack: unarmedAttack(p) }); }
    }
    // Horde Breaker: one more attack against a different foe
    if (p.hooks.hordeBreaker && alive().length >= 2 && turnFlag(h, 'horde')) { const t2 = alive()[1]; api.H.attack({ actor: c.id, target: t2.id, attack: best }); }
    flushQueue(api, c);
    return true;
  }
  // Reactions queued during damage (Retaliation) and Cleave attacks.
  function flushQueue(api, c) {
    const q = (c.fx && c.fx.queue) || []; if (!q.length) return;
    c.fx.queue = [];
    q.forEach(x => {
      const S = api.state;
      if (x.type === 'retaliate') { const t = S.creatures[x.target]; const best = (c.attacks || []).filter(a => a.wp && !a.wp.ranged)[0]; if (t && !t.dead && best && c.hp > 0) { api.emit('feature', `✨ ${c.name}: Retaliation!`, { actor: c.id }); api.H.attack({ actor: c.id, target: t.id, attack: best }); } }
      if (x.type === 'cleave') { const t2 = foesOf(api, c).find(f => f.id !== x.from); const best = (c.attacks || []).find(a => a.wp && a.wp.mastery === 'Cleave'); if (t2 && best) { api.emit('feature', `✨ ${c.name}: Cleave.`, { actor: c.id }); api.H.attack({ actor: c.id, target: t2.id, attack: Object.assign({}, best, { damage: [{ dice: best.wp.dmgDice, type: best.damage[0].type }] }) }); } }
    });
  }

  // For a spell cast handler: extra healing (Disciple of Life) and cantrip damage (Agonizing Blast,
  // Potent Spellcasting, Empowered Evocation). Both return a number (0 when nothing applies).
  // o: {spell, level (spell level, 0 = cantrip), slotLevel}
  const HEAL_SPELLS = /^(cure wounds|healing word|mass cure wounds|mass healing word|prayer of healing|heal|mass heal|regenerate|aura of vitality|goodberry)$/i;
  function healBonusFor(p, o = {}) {
    if (!p) return 0;
    const slot = o.slotLevel || o.level || 0;
    if (p.hooks.discipleOfLife && slot > 0 && (!o.spell || HEAL_SPELLS.test(String(o.spell.name || o.spell)))) return 2 + slot;
    return 0;
  }
  // Supreme Healing: healing dice of a spell use their maximum. o.dice = what was rolled, o.rolled = its total.
  function maxHealTopUp(p, o = {}) {
    if (!p || !p.of('maxHealing').length || !o.dice || o.rolled === undefined || !/d/.test(String(o.dice))) return 0;
    return Math.max(0, diceMax(o.dice) - o.rolled);
  }
  // What the rules know about a spell: its school and damage types (from the spell itself, else the spell list by name).
  // the spell list's own key (apostrophes dropped, Player's Handbook names matched to their SRD spell) when engine/spells.js is loaded
  const spellSlug = n => (E.spellSlug ? E.spellSlug(n) : String(n || '').toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  function spellInfo(sp) {
    const o = sp && typeof sp === 'object' ? sp : {}, lib = (E.SPELLS || {})[spellSlug(o.name || sp)] || {};
    const dmg = Array.isArray(o.damage) ? o.damage : (lib.damage || []);
    return { name: o.name || lib.name || String(sp || ''), school: String(o.school || lib.school || '').toLowerCase(), types: [].concat(dmg).map(d => String((d && d.type) || '').toLowerCase()).filter(Boolean), classes: o.classes || lib.classes || [] };
  }
  // Extra damage on a spell: [{src, amount}]. dmgBonus effects with target 'cantrip' (damage cantrips), or target
  // 'spell' limited by school (Empowered Evocation) and/or dmgType (Elemental Affinity), for spells of any level. Either kind can be
  // limited to a class's spell list (cls: Potent Spellcasting) or to named spells (spells: Agonizing Blast's Eldritch Blast).
  function spellDamageParts(p, o = {}) {
    if (!p) return [];
    const out = []; let info = null;
    p.of('dmgBonus').forEach(x => {
      if (x.target !== 'cantrip' && x.target !== 'spell') return;
      info = info || spellInfo(o.spell);
      if (x.cls && !info.classes.includes(x.cls)) return;
      if (x.spells && !x.spells.some(n => spellSlug(n) === spellSlug(info.name))) return;
      if (x.target === 'cantrip') { if (!(o.level > 0)) out.push({ src: x.src, amount: p.val(x) }); return; }
      if (!info.types.length) return;
      if (x.school && info.school !== String(x.school).toLowerCase()) return;
      if (x.dmgType && !info.types.includes(String(x.dmgType).toLowerCase())) return;
      out.push({ src: x.src, amount: p.val(x) });
    });
    return out;
  }
  function spellDamageBonusFor(p, o = {}) { return spellDamageParts(p, o).reduce((s, x) => s + x.amount, 0); }
  function healBonus(api, caster, target, o = {}) {
    if (!isPC(caster)) return 0;
    const p = profileOf(caster), slot = o.slotLevel || o.level || 0;
    if (p.has('Blessed Healer') && slot > 0 && target && target.id !== caster.id && caster.hp > 0 && caster.hp < caster.maxHp && (!o.spell || HEAL_SPELLS.test(String(o.spell.name || o.spell)))) {
      // once per cast, even when the spell heals several creatures
      const key = api.state ? (api.state.history || []).length + (api.state.historyTrimmed || 0) : null, st = caster.fx = caster.fx || { on: {}, turn: {} };
      if (key === null || st.blessedAt !== key) { st.blessedAt = key; api.emit('feature', `✨ ${caster.name}: Blessed Healer restores ${2 + slot} HP.`, { actor: caster.id }); api.heal(caster, 2 + slot); }
    }
    return healBonusFor(p, o) + maxHealTopUp(p, o);
  }
  function spellDamageBonus(api, caster, o) { return isPC(caster) ? spellDamageBonusFor(profileOf(caster), o) : 0; }

  // Register useFeature (+ an after-hook for combat end and queued reactions) with the engine.
  if (E.ACTIONS && !E.ACTIONS.useFeature) {
    E.ACTIONS.useFeature = { desc: "Use a character feature, feat or trait (Rage, Second Wind, Action Surge, Flurry of Blows, Channel Divinity: Turn Undead, Bardic Inspiration, Divine Smite...). Toggles switch on/off.", fields: { actor: ['string', true, 'Creature id'], feature: ['string', true, 'Feature or option name'], option: ['string', false, 'Option, e.g. "Turn Undead" for Channel Divinity'], target: ['string', false, 'Target creature id'], targets: ['array', false, 'Target ids for area features'], amount: ['integer', false, 'Points to spend from a pool (Lay on Hands)'] } };
  }
  E.extensions = E.extensions || [];
  if (!E.extensions.some(x => x.fxFeatures)) {
    const ext = api => ({
      handlers: { useFeature: a => { useFeatureEngine(api, a); flushQueue(api, api.get(a.actor)); } },
      after: action => {
        const S = api.state;
        Object.values(S.creatures).forEach(c => { if (isPC(c)) flushQueue(api, c); });
        if (action.type === 'endCombat') Object.values(S.creatures).forEach(c => {
          if (!isPC(c) || !c.fx) return;
          const p = profileOf(c); const ended = [];
          Object.keys(c.fx.on || {}).forEach(n => { const e = p.list.find(x => x.name === n); const ends = e && ((e.def.toggle || {}).endsOn || e.def.endsOn); if (ends === 'combat' || ends === 'nextTurn' || n === 'Divine Smite') { delete c.fx.on[n]; ended.push(n); } });
          c.fx.combat = false; c.fx.turn = {}; c.fx.mark = null; c.fx.studied = {}; c.fx.vex = {};
          if (ended.length) { refresh(c); api.emit('feature', `✨ ${c.name}: ${ended.join(', ')} ended with the fight.`, { actor: c.id }); }
        });
        if (action.type === 'startCombat') Object.values(S.creatures).forEach(c => { if (isPC(c) && c.fx && !c.fx.combat) { c.fx.combat = false; } });
      }
    });
    ext.fxFeatures = true;
    E.extensions.push(ext);
  }

  // Mark creatures as "in combat" after their initiative features ran.
  const _onInit = onInitiative;
  function onInitiativeWrapped(h) { const out = _onInit(h); h.st.combat = true; return out; }

  Object.assign(F, {
    profileOf, applyToCreature, heldWeapons, refresh, auraFor, auraImmune, useFeature: useFeatureEngine, findUsable, optionsOf, extraOptions, canAttune, unarmedAttack, autoOption,
    healBonus, spellDamageBonus, healBonusFor, maxHealTopUp, spellDamageBonusFor, spellDamageParts, spellInfo, HEAL_SPELLS, bgFeat, BG_FEATS, unknownFeats,
    // multiclassing
    classesOf, casterOf, spellSlotsFor, spellAbilityOf, sourceLevel, classLevelOf: clv, ctxOfEntry: ectx, SLOT_TABLE, PACT_TABLE,
    // core.js hook names
    attackMods: attackModsEngine, onHit: onHitEngine, onMiss: onMissEngine, onD20: onD20Engine,
    onDamage: onDamageEngine, onDropToZero: onDropToZeroEngine, onTurn: onTurnEngine, onRest: onRestEngine, autoTurn: autoTurnEngine,
    // pure versions for the sheet
    rules: { attackMods, defenseMods, onHit, onMiss, onD20, onDamaged, onDropToZero, onInitiative: onInitiativeWrapped, onTurnStart, onTurnEnd, onRest, condImmunities, autoPlan, usable, layOnHandsCure, preUse, postUse, toggledOff }
  });
})(typeof window !== 'undefined' ? window : globalThis);
