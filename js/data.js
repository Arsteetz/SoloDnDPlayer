// =====================================================================
// RULES DATA (2024 rules, from the System Reference Document 5.2.1, CC-BY-4.0)
// Text below is summarized; see the SRD for full wording.
//
// Number "specs" used below (read by scaleValue() in utils.js):
//   2                     -> always 2
//   {1:2, 3:3, 6:4}       -> 2 from level 1, 3 from level 3, 4 from level 6
//   "pb" / "level" / "halfUp" / "chaMod" (etc.) / "5*level"
// endsOn (for features you switch on): "combat" = ends when combat ends, "nextTurn" = ends at the start of your next turn
// Effect types: adv (target: check_<abil>, save_<abil>, attack_<abil>, attack_spell, initiative), dmgBonus, passiveBuff, jack, spellDC
// Recharge: "long", "short" (all uses back on a Short Rest),
//           "shortOne" (one use back on a Short Rest, all on a Long Rest)
// startWeapon: added by Sync Features if the character has no weapons yet (from the class's starting equipment)
// heals:true = using the feature heals you by the roll (or by the amount spent from a pool)
// Roll templates: LEVEL, HALFUP (half level, rounded up), PB
// =====================================================================

const SKILLS = { athletics:'str', acrobatics:'dex', sleight:'dex', stealth:'dex', arcana:'int', history:'int', investigation:'int', nature:'int', religion:'int', animal:'wis', insight:'wis', medicine:'wis', perception:'wis', survival:'wis', deception:'cha', intimidation:'cha', performance:'cha', persuasion:'cha' };
const NAMES = { athletics:'Athletics', acrobatics:'Acrobatics', sleight:'Sleight of Hand', stealth:'Stealth', arcana:'Arcana', history:'History', investigation:'Investigation', nature:'Nature', religion:'Religion', animal:'Animal Handling', insight:'Insight', medicine:'Medicine', perception:'Perception', survival:'Survival', deception:'Deception', intimidation:'Intimidation', performance:'Performance', persuasion:'Persuasion' };
const ABILITY_NAMES = { str:'Strength', dex:'Dexterity', con:'Constitution', int:'Intelligence', wis:'Wisdom', cha:'Charisma' };

const CONDITIONS = ['blinded','charmed','deafened','frightened','grappled','incapacitated','invisible','paralyzed','petrified','poisoned','prone','restrained','stunned','unconscious'];

// --- SPELL SLOTS ---
// Full casters by level (index 0 = level 1). Half casters (2024) use the row for ceil(level/2).
const FULL_CASTER_SLOTS = [
  [2],[3],[4,2],[4,3],[4,3,2],[4,3,3],[4,3,3,1],[4,3,3,2],[4,3,3,3,1],[4,3,3,3,2],
  [4,3,3,3,2,1],[4,3,3,3,2,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1],[4,3,3,3,2,1,1,1],[4,3,3,3,2,1,1,1],
  [4,3,3,3,2,1,1,1,1],[4,3,3,3,3,1,1,1,1],[4,3,3,3,3,2,1,1,1],[4,3,3,3,3,2,2,1,1]
];
// Warlock Pact Magic: [slot count, slot level] by warlock level. Pact slots come back on a Short Rest.
const PACT_SLOTS = [[1,1],[2,1],[2,2],[2,2],[2,3],[2,3],[2,4],[2,4],[2,5],[2,5],[3,5],[3,5],[3,5],[3,5],[3,5],[3,5],[4,5],[4,5],[4,5],[4,5]];

// --- SPECIES ---
const SPECIES = {
  "Dragonborn": { speed:"30ft", size:"Medium", senses:"Darkvision 60ft",
    traits:"Draconic Ancestry (choose a dragon type: sets your breath damage and resistance). Breath Weapon replaces one attack: 15ft cone or 30ft line, DEX save (DC 8 + CON + PB), 1d10 damage (2d10 at 5, 3d10 at 11, 4d10 at 17). Damage Resistance to your ancestry type. Draconic Flight at level 5 (1/Long Rest, 10 minutes).",
    trackers:[ { name:"Breath Weapon", uses:"pb", recharge:"long", roll:{1:'1d10',5:'2d10',11:'3d10',17:'4d10'}, text:"DEX save DC 8 + CON mod + PB. Half damage on a success." },
               { name:"Draconic Flight", level:5, uses:1, recharge:"long", text:"Bonus Action: fly speed equal to your Speed for 10 minutes." } ] },
  "Dwarf": { speed:"30ft", size:"Medium", senses:"Darkvision 120ft", hpPerLevel:1,
    traits:"Dwarven Resilience: resistance to Poison damage and advantage on saves against Poisoned. Dwarven Toughness: +1 max HP per level. Stonecunning: Bonus Action Tremorsense 60ft for 10 minutes (PB uses per Long Rest).",
    trackers:[ { name:"Stonecunning", uses:"pb", recharge:"long", text:"Bonus Action: Tremorsense 60ft for 10 minutes while on or touching stone." } ] },
  "Elf": { speed:"30ft", size:"Medium", senses:"Darkvision 60ft",
    traits:"Elven Lineage (Drow, High Elf, or Wood Elf: grants spells). Fey Ancestry: advantage on saves against Charmed. Keen Senses: proficiency in Insight, Perception, or Survival. Trance: 4 hours of trance gives a Long Rest.",
    skillChoice:{ count:1, options:["insight","perception","survival"], label:"Keen Senses" } },
  "Gnome": { speed:"30ft", size:"Small", senses:"Darkvision 60ft",
    traits:"Gnomish Cunning: advantage on INT, WIS, and CHA saving throws. Gnomish Lineage (Forest or Rock Gnome: grants cantrips and spells).",
    saveAdv:["int","wis","cha"] },
  "Goliath": { speed:"35ft", size:"Medium", senses:"",
    traits:"Giant Ancestry (choose one boon: Cloud's Jaunt, Fire's Burn, Frost's Chill, Hill's Tumble, Stone's Endurance, Storm's Thunder). Large Form at level 5: become Large for 10 minutes (1/Long Rest). Powerful Build: advantage on checks to end Grappled; count as one size larger for carrying.",
    trackers:[ { name:"Giant Ancestry", uses:"pb", recharge:"long", text:"Use your chosen giant boon." },
               { name:"Large Form", level:5, uses:1, recharge:"long", text:"Bonus Action: become Large for 10 minutes. Advantage on STR checks, +10ft Speed." } ] },
  "Halfling": { speed:"30ft", size:"Small", senses:"",
    traits:"Brave: advantage on saves against Frightened. Halfling Nimbleness: move through the space of larger creatures. Luck: reroll a 1 on a d20 Test (must use the new roll). Naturally Stealthy: can Hide behind a creature at least one size larger." },
  "Human": { speed:"30ft", size:"Medium or Small", senses:"",
    traits:"Resourceful: gain Heroic Inspiration on each Long Rest. Skillful: proficiency in one skill of your choice. Versatile: gain an Origin feat of your choice.",
    skillChoice:{ count:1, options:Object.keys(SKILLS), label:"Skillful" },
    trackers:[ { name:"Heroic Inspiration", uses:1, recharge:"long", text:"Reroll any die immediately after rolling it; you must use the new roll." } ] },
  "Orc": { speed:"30ft", size:"Medium", senses:"Darkvision 120ft",
    traits:"Adrenaline Rush: Dash as a Bonus Action and gain Temp HP equal to your PB (PB uses per Short or Long Rest). Relentless Endurance: when reduced to 0 HP but not killed, drop to 1 HP instead (1/Long Rest).",
    trackers:[ { name:"Adrenaline Rush", uses:"pb", recharge:"short", text:"Bonus Action Dash and gain Temp HP equal to your PB." },
               { name:"Relentless Endurance", uses:1, recharge:"long", text:"Drop to 1 HP instead of 0 (not if killed outright)." } ] },
  "Tiefling": { speed:"30ft", size:"Medium or Small", senses:"Darkvision 60ft",
    traits:"Fiendish Legacy (Abyssal, Chthonic, or Infernal: grants resistance and spells). Otherworldly Presence: you know Thaumaturgy." }
};

// --- BACKGROUNDS (SRD 5.2.1 includes these four) ---
// Content packs add more (engine/content.js, backgrounds): the Player's Handbook pack has the other twelve.
// kit: starting equipment option A for the character creator ([quantity, name] and gold); option B is 50 GP.
const BACKGROUNDS = {
  "Acolyte":  { abilities:["int","wis","cha"], skills:["insight","religion"], feat:"Magic Initiate (Cleric)", tool:"Calligrapher's Supplies",
                kit:{ items:[[1,"Calligrapher's Supplies"],[1,"Book (prayers)"],[1,"Holy Symbol"],[10,"Parchment"],[1,"Robe"]], gp:8 } },
  "Criminal": { abilities:["dex","con","int"], skills:["sleight","stealth"], feat:"Alert", tool:"Thieves' Tools",
                kit:{ items:[[2,"Dagger"],[1,"Thieves' Tools"],[1,"Crowbar"],[2,"Pouch"],[1,"Traveler's Clothes"]], gp:16 } },
  "Sage":     { abilities:["con","int","wis"], skills:["arcana","history"], feat:"Magic Initiate (Wizard)", tool:"Calligrapher's Supplies",
                kit:{ items:[[1,"Quarterstaff"],[1,"Calligrapher's Supplies"],[1,"Book (history)"],[8,"Parchment"],[1,"Robe"]], gp:8 } },
  "Soldier":  { abilities:["str","dex","con"], skills:["athletics","intimidation"], feat:"Savage Attacker", tool:"Gaming Set (one kind)",
                kit:{ items:[[1,"Spear"],[1,"Shortbow"],[20,"Arrows"],[1,"Gaming Set"],[1,"Healer's Kit"],[1,"Quiver"],[1,"Traveler's Clothes"]], gp:14 } }
};

// --- CLASSES ---
const CLASSES = {
  "Barbarian": { startWeapon:{name:'Greataxe', ability:'str', dmgDice:'1d12', dmgType:'Slashing', range:'melee'}, hitDie:12, saves:["str","con"], caster:null,
    skillChoices:{ count:2, options:["animal","athletics","intimidation","nature","perception","survival"] },
    subclasses:["Path of the Berserker"],
    features:[
      { name:"Rage", level:1, uses:{1:2,3:3,6:4,12:5,17:6}, recharge:"shortOne",
        text:"Bonus Action. Resistance to Bludgeoning, Piercing, Slashing. Advantage on STR checks and saves. Bonus damage on STR attacks. Lasts 10 minutes if extended each turn.",
        endsOn:"combat",
        toggleEffects:[ {type:"adv", target:"check_str"}, {type:"adv", target:"save_str"}, {type:"dmgBonus", target:"weapon_str", value:{1:2,9:3,16:4}} ] },
      { name:"Unarmored Defense", level:1, text:"Without armor, AC = 10 + DEX mod + CON mod (Shield allowed)." },
      { name:"Weapon Mastery", level:1, text:"Use the mastery properties of 2 kinds of Simple or Martial Melee weapons (3 at level 4, 4 at level 10)." },
      { name:"Danger Sense", level:2, effects:[{type:"adv", target:"save_dex"}], text:"Advantage on DEX saving throws unless Incapacitated. Applied automatically." },
      { name:"Reckless Attack", level:2, endsOn:"nextTurn", toggleEffects:[{type:"adv", target:"attack_str"}], text:"Advantage on STR attack rolls this turn; attacks against you have advantage until your next turn." },
      { name:"Extra Attack", level:5, text:"Attack twice when you take the Attack action." },
      { name:"Fast Movement", level:5, text:"+10ft Speed while not wearing Heavy armor." },
      { name:"Feral Instinct", level:7, effects:[{type:"adv", target:"initiative"}], text:"Advantage on Initiative rolls. Applied automatically." },
      { name:"Brutal Strike", level:9, text:"Give up Reckless Attack advantage to add 1d10 damage and a Brutal Strike effect." },
      { name:"Relentless Rage", level:11, text:"At 0 HP while raging, DC 10 CON save to drop to HP = twice your level instead (DC +5 each use)." }
    ] },
  "Bard": { startWeapon:{name:'Rapier', ability:'dex', dmgDice:'1d8', dmgType:'Piercing', range:'melee'}, hitDie:8, saves:["dex","cha"], caster:{ type:"full", ability:"cha" },
    skillChoices:{ count:3, options:Object.keys(SKILLS) },
    subclasses:["College of Lore"],
    features:[
      { name:"Bardic Inspiration", level:1, uses:"chaMod", recharge:{1:"long",5:"short"}, roll:{1:'1d6',5:'1d8',10:'1d10',15:'1d12'},
        text:"Bonus Action: give a creature within 60ft an Inspiration die to add to a failed d20 Test. Recharges on a Short Rest from level 5 (Font of Inspiration)." },
      { name:"Jack of All Trades", level:2, effects:[{type:"jack"}], text:"Add half your PB (rounded down) to ability checks you aren't proficient in. Applied automatically." },
      { name:"Expertise", level:2, text:"Double proficiency in 2 skills (2 more at level 9). Tick the E box next to those skills." },
      { name:"Countercharm", level:7, text:"Reaction: a creature within 30ft rerolls a failed save against Charmed or Frightened with advantage." }
    ] },
  "Cleric": { startWeapon:{name:'Mace', ability:'str', dmgDice:'1d6', dmgType:'Bludgeoning', range:'melee'}, hitDie:8, saves:["wis","cha"], caster:{ type:"full", ability:"wis" },
    skillChoices:{ count:2, options:["history","insight","medicine","persuasion","religion"] },
    subclasses:["Life Domain"],
    features:[
      { name:"Divine Order", level:1, choices:[
          { name:"Protector", text:"Proficiency with Martial weapons and training with Heavy armor.", effects:[{type:"addNote", value:"Proficiencies: Martial Weapons, Heavy Armor"}] },
          { name:"Thaumaturge", text:"One extra cantrip. Add your WIS mod (min +1) to Arcana and Religion checks.", effects:[{type:"addNote", value:"Extra Cleric Cantrip"}, {type:"passiveBuff", target:"skill_arcana", mod:"wis"}, {type:"passiveBuff", target:"skill_religion", mod:"wis"}] }
        ] },
      { name:"Channel Divinity", level:2, uses:{2:2,6:3,18:4}, recharge:"shortOne", text:"Divine Spark (heal or deal 1d8 + WIS mod; more dice at 7, 13, 18) or Turn Undead." },
      { name:"Sear Undead", level:5, text:"When you Turn Undead, deal WIS-mod d8 Radiant damage to each undead that fails." },
      { name:"Blessed Strikes", level:7, text:"Divine Strike (+1d8 weapon damage once per turn) or Potent Spellcasting (+WIS mod to cantrip damage)." },
      { name:"Divine Intervention", level:10, uses:1, recharge:"long", text:"Cast any Cleric spell of level 5 or lower without a slot or components." }
    ] },
  "Druid": { startWeapon:{name:'Quarterstaff', ability:'str', dmgDice:'1d6', dmgType:'Bludgeoning', range:'melee'}, hitDie:8, saves:["int","wis"], caster:{ type:"full", ability:"wis" },
    skillChoices:{ count:2, options:["animal","arcana","insight","medicine","nature","perception","religion","survival"] },
    subclasses:["Circle of the Land"],
    features:[
      { name:"Primal Order", level:1, choices:[
          { name:"Magician", text:"One extra cantrip. Add your WIS mod (min +1) to Arcana and Nature checks.", effects:[{type:"addNote", value:"Extra Druid Cantrip"}, {type:"passiveBuff", target:"skill_arcana", mod:"wis"}, {type:"passiveBuff", target:"skill_nature", mod:"wis"}] },
          { name:"Warden", text:"Proficiency with Martial weapons and training with Medium armor.", effects:[{type:"addNote", value:"Proficiencies: Martial Weapons, Medium Armor"}] }
        ] },
      { name:"Wild Shape", level:2, uses:{2:2,6:3,17:4}, recharge:"shortOne", text:"Bonus Action: assume a known Beast form for hours equal to half your level. Gain Temp HP equal to your Druid level." },
      { name:"Wild Companion", level:2, text:"Spend a spell slot or Wild Shape use to cast Find Familiar without material components." },
      { name:"Wild Resurgence", level:5, text:"Trade a spell slot for a Wild Shape use, or a Wild Shape use for a level 1 slot (1/Long Rest)." }
    ] },
  "Fighter": { startWeapon:{name:'Greatsword', ability:'str', dmgDice:'2d6', dmgType:'Slashing', range:'melee'}, hitDie:10, saves:["str","con"], caster:null,
    skillChoices:{ count:2, options:["acrobatics","animal","athletics","history","insight","intimidation","persuasion","perception","survival"] },
    subclasses:["Champion"],
    features:[
      { name:"Fighting Style", level:1, text:"Gain a Fighting Style feat (Archery, Defense, Dueling, Great Weapon Fighting, Two-Weapon Fighting, ...)." },
      { name:"Second Wind", level:1, uses:{1:2,4:3,10:4}, recharge:"shortOne", roll:"1d10+LEVEL", heals:true, text:"Bonus Action: regain 1d10 + Fighter level HP." },
      { name:"Weapon Mastery", level:1, text:"Use the mastery properties of 3 kinds of Simple or Martial weapons (more at 4, 10, 16)." },
      { name:"Action Surge", level:2, uses:{2:1,17:2}, recharge:"short", text:"Take one additional action (not the Magic action)." },
      { name:"Tactical Mind", level:2, text:"On a failed ability check, spend a Second Wind use to add 1d10 (not spent if you still fail)." },
      { name:"Extra Attack", level:5, text:"Attack twice when you take the Attack action (3 at 11, 4 at 20)." },
      { name:"Tactical Shift", level:5, text:"When you use Second Wind, move up to half your Speed without Opportunity Attacks." },
      { name:"Indomitable", level:9, uses:{9:1,13:2,17:3}, recharge:"long", text:"Reroll a failed saving throw with a bonus equal to your Fighter level." }
    ] },
  "Monk": { startWeapon:{name:'Unarmed Strike', ability:'dex', dmgDice:'1d6', dmgType:'Bludgeoning', range:'melee'}, hitDie:8, saves:["str","dex"], caster:null,
    skillChoices:{ count:2, options:["acrobatics","athletics","history","insight","religion","stealth"] },
    subclasses:["Warrior of the Open Hand"],
    features:[
      { name:"Martial Arts", level:1, roll:{1:'1d6',5:'1d8',11:'1d10',17:'1d12'}, text:"Unarmed Strikes and Monk weapons use your Martial Arts die and may use DEX. Bonus Action Unarmed Strike." },
      { name:"Unarmored Defense", level:1, text:"Without armor or shield, AC = 10 + DEX mod + WIS mod." },
      { name:"Monk's Focus", level:2, uses:"level", recharge:"short", text:"Focus Points: Flurry of Blows, Patient Defense, Step of the Wind (1 point each)." },
      { name:"Uncanny Metabolism", level:2, uses:1, recharge:"long", text:"When you roll Initiative, regain all Focus Points and heal Martial Arts die + Monk level." },
      { name:"Deflect Attacks", level:3, text:"Reaction: reduce attack damage by 1d10 + DEX mod + Monk level." },
      { name:"Extra Attack", level:5, text:"Attack twice when you take the Attack action." },
      { name:"Stunning Strike", level:5, text:"Once per turn on a hit, spend 1 Focus: target makes a CON save or is Stunned." },
      { name:"Evasion", level:7, text:"DEX saves for half damage: no damage on a success, half on a failure." }
    ] },
  "Paladin": { startWeapon:{name:'Longsword', ability:'str', dmgDice:'1d8', dmgType:'Slashing', range:'melee'}, hitDie:10, saves:["wis","cha"], caster:{ type:"half", ability:"cha" },
    skillChoices:{ count:2, options:["athletics","insight","intimidation","medicine","persuasion","religion"] },
    subclasses:["Oath of Devotion"],
    features:[
      { name:"Lay on Hands", level:1, uses:"5*level", recharge:"long", pool:true, heals:true, text:"Bonus Action: restore HP from this pool, or spend 5 to remove Poisoned." },
      { name:"Weapon Mastery", level:1, text:"Use the mastery properties of 2 kinds of weapons." },
      { name:"Fighting Style", level:2, text:"Gain a Fighting Style feat or the Blessed Warrior option." },
      { name:"Paladin's Smite", level:2, uses:1, recharge:"long", text:"Cast Divine Smite once without a spell slot. Divine Smite: +2d8 Radiant (+1d8 per slot level above 1)." },
      { name:"Channel Divinity", level:3, uses:{3:2,11:3}, recharge:"shortOne", text:"Divine Sense, or your Oath's option." },
      { name:"Extra Attack", level:5, text:"Attack twice when you take the Attack action." },
      { name:"Aura of Protection", level:6, text:"You and allies within 10ft add your CHA mod (min +1) to saving throws." }
    ] },
  "Ranger": { startWeapon:{name:'Longbow', ability:'dex', dmgDice:'1d8', dmgType:'Piercing', range:'ranged'}, hitDie:10, saves:["str","dex"], caster:{ type:"half", ability:"wis" },
    skillChoices:{ count:3, options:["animal","athletics","insight","investigation","nature","perception","stealth","survival"] },
    subclasses:["Hunter"],
    features:[
      { name:"Favored Enemy", level:1, uses:{1:2,5:3,9:4,13:5,17:6}, recharge:"long", text:"Cast Hunter's Mark without a spell slot." },
      { name:"Weapon Mastery", level:1, text:"Use the mastery properties of 2 kinds of weapons." },
      { name:"Deft Explorer", level:2, text:"Expertise in one skill you're proficient in, plus two languages. Tick the E box for that skill." },
      { name:"Fighting Style", level:2, text:"Gain a Fighting Style feat or the Druidic Warrior option." },
      { name:"Extra Attack", level:5, text:"Attack twice when you take the Attack action." },
      { name:"Roving", level:6, text:"+10ft Speed (without Heavy armor) and Climb and Swim speeds equal to your Speed." }
    ] },
  "Rogue": { startWeapon:{name:'Shortsword', ability:'dex', dmgDice:'1d6', dmgType:'Piercing', range:'melee'}, hitDie:8, saves:["dex","int"], caster:null,
    skillChoices:{ count:4, options:["acrobatics","athletics","deception","insight","intimidation","investigation","perception","persuasion","sleight","stealth"] },
    subclasses:["Thief"],
    features:[
      { name:"Sneak Attack", level:1, roll:"HALFUPd6", text:"Once per turn, extra damage on a hit with a Finesse or Ranged weapon if you have advantage or an ally is next to the target." },
      { name:"Expertise", level:1, text:"Double proficiency in 2 skills (2 more at level 6). Tick the E box next to those skills." },
      { name:"Weapon Mastery", level:1, text:"Use the mastery properties of 2 kinds of weapons." },
      { name:"Cunning Action", level:2, text:"Bonus Action: Dash, Disengage, or Hide." },
      { name:"Steady Aim", level:3, text:"Bonus Action: advantage on your next attack this turn if you haven't moved." },
      { name:"Uncanny Dodge", level:5, text:"Reaction: halve the damage of an attack you can see." },
      { name:"Evasion", level:7, text:"DEX saves for half damage: no damage on a success, half on a failure." },
      { name:"Reliable Talent", level:7, text:"Treat a d20 roll of 9 or lower as a 10 on ability checks you're proficient in." }
    ] },
  "Sorcerer": { startWeapon:{name:'Dagger', ability:'dex', dmgDice:'1d4', dmgType:'Piercing', range:'melee'}, hitDie:6, saves:["con","cha"], caster:{ type:"full", ability:"cha" },
    skillChoices:{ count:2, options:["arcana","deception","insight","intimidation","persuasion","religion"] },
    subclasses:["Draconic Sorcery"],
    features:[
      { name:"Innate Sorcery", level:1, uses:2, recharge:"long", endsOn:"combat", text:"Bonus Action for 1 minute: +1 to your spell save DC and advantage on Sorcerer spell attacks.", toggleEffects:[{type:"adv", target:"attack_spell"}, {type:"spellDC", value:1}] },
      { name:"Font of Magic", level:2, uses:"level", recharge:"long", pool:true, text:"Sorcery Points: convert to and from spell slots." },
      { name:"Metamagic", level:2, text:"Learn 2 Metamagic options (more at 10 and 17)." },
      { name:"Sorcerous Restoration", level:5, text:"On a Short Rest, regain Sorcery Points up to half your level (1/Long Rest)." }
    ] },
  "Warlock": { startWeapon:{name:'Sickle', ability:'str', dmgDice:'1d4', dmgType:'Slashing', range:'melee'}, hitDie:8, saves:["wis","cha"], caster:{ type:"pact", ability:"cha" },
    skillChoices:{ count:2, options:["arcana","deception","history","intimidation","investigation","nature","religion"] },
    subclasses:["Fiend Patron"],
    features:[
      { name:"Eldritch Invocations", level:1, text:"Gain Invocations (e.g. Pact of the Blade, Agonizing Blast). More as you level." },
      { name:"Pact Magic", level:1, text:"Your spell slots are all the same level and come back on a Short Rest." },
      { name:"Magical Cunning", level:2, uses:1, recharge:"long", text:"1 minute rite: regain up to half your Pact slots (rounded up)." },
      { name:"Contact Patron", level:9, uses:1, recharge:"long", text:"Cast Contact Other Plane without a slot to reach your patron (auto-succeed the save)." }
    ] },
  "Wizard": { startWeapon:{name:'Quarterstaff', ability:'str', dmgDice:'1d6', dmgType:'Bludgeoning', range:'melee'}, hitDie:6, saves:["int","wis"], caster:{ type:"full", ability:"int" },
    skillChoices:{ count:2, options:["arcana","history","insight","investigation","medicine","nature","religion"] },
    subclasses:["Evoker"],
    features:[
      { name:"Arcane Recovery", level:1, uses:1, recharge:"long", text:"On a Short Rest, recover spell slots totaling up to half your Wizard level (rounded up), none above level 5." },
      { name:"Ritual Adept", level:1, text:"Cast any ritual spell in your spellbook as a ritual without preparing it." },
      { name:"Scholar", level:2, text:"Expertise in one of Arcana, History, Investigation, Medicine, Nature, or Religion. Tick the E box for it." },
      { name:"Memorize Spell", level:5, text:"On a Short Rest, swap one prepared spell for another in your spellbook." }
    ] }
};

// Older saves may contain backgrounds or classes not listed above; they still load, just without automation.

// --- CLASS AND SUBCLASS BLURBS (original wording) ---
// A short play-style line for the character creator's class cards and the subclass lists and level-up pickers.
// A class or subclass not listed here uses the desc its content pack gives it, if any.
const CLASS_BLURBS = {
  "Barbarian": "A storm of muscle and fury. You wade into the thick of the fight, shrug off blows that would fell anyone else, and hit back harder while your rage burns.",
  "Bard": "A silver-tongued jack of all trades. Your songs and stories bend minds, mend wounds and lift your allies, and there is hardly a skill you can't fake.",
  "Cleric": "A chosen voice of the divine. Armored in faith, you heal and protect your friends, then call down holy power on anything that threatens them.",
  "Druid": "A keeper of the wild. You speak for nature, wield its storms and thorns, and can take the shape of a beast when words and spells won't do.",
  "Fighter": "The master of arms. Steady, tough and adaptable, you know every weapon and every armor, and you keep swinging long after others tire.",
  "Monk": "A blur of fists and focus. Disciplined inner energy lets you strike several times a turn, dodge arrows and run up walls, no weapon needed.",
  "Paladin": "A holy knight bound by an oath. Heavy armor, a righteous smite and an aura that shields your friends make you the shining wall of the party.",
  "Ranger": "A hunter of the borderlands. You track your quarry across any terrain, strike from bow range, and back your blade with a touch of nature magic.",
  "Rogue": "A shadow with a knife. You slip past guards, disarm traps and talk your way out of trouble, and a well-placed Sneak Attack ends fights fast.",
  "Sorcerer": "Magic is in your blood. Fewer spells than a wizard, but you can twist, quicken and amplify each one with raw power that answers your will.",
  "Warlock": "You made a pact with something vast and strange. Short-rest spell slots, a deadly Eldritch Blast and eerie gifts from your patron set you apart.",
  "Wizard": "A scholar of the arcane. Your spellbook holds the widest range of magic in the game, and careful preparation lets you answer almost any problem.",
};
const SUBCLASS_BLURBS = {
  // Barbarian
  "Path of the Berserker": "Pure, reckless violence: your rage lets you throw in extra damage and shrug off fear while you tear through the enemy.",
  // Bard
  "College of Lore": "The collector of secrets: extra skills, cutting words to spoil enemy rolls, and spells borrowed from any class.",
  // Cleric
  "Life Domain": "The healer's healer. Your restoring spells are stronger, and few foes can outlast a party you keep standing.",
  // Druid
  "Circle of the Land": "A druid tied to one landscape, recovering spells on the go and drawing extra magic from your home terrain.",
  // Fighter
  "Champion": "Simple and deadly: you score critical hits more often and keep getting tougher and more athletic.",
  // Monk
  "Warrior of the Open Hand": "The classic martial artist: your flurry of blows knocks foes prone, pushes them away or takes their reactions.",
  // Paladin
  "Oath of Devotion": "The shining knight of honor and duty: a sacred weapon, protection from charm, and a halo of holy light.",
  // Ranger
  "Hunter": "The monster slayer: extra damage on wounded prey, defenses against hordes, and tricks for big game.",
  // Rogue
  "Thief": "The classic burglar: fast hands, climbing like a spider, and using magic items you shouldn't understand.",
  // Sorcerer
  "Draconic Sorcery": "Dragon blood in your veins: tough scales, elemental affinity and, in time, wings.",
  // Warlock
  "Fiend Patron": "A pact with a demon or devil: temporary hit points from each kill and fiery spells of destruction.",
  // Wizard
  "Evoker": "The blaster. You sculpt fireballs around your allies and pour more force into every damaging spell.",
};
// The blurb for a class or subclass: the list above, else the pack's own desc, else ''.
function classBlurb(n) { return CLASS_BLURBS[n] || (CLASSES[n] || {}).desc || ''; }
function subclassBlurb(n) { const sc = window.SRDEngine && SRDEngine.features && SRDEngine.features.SUBCLASSES && SRDEngine.features.SUBCLASSES[n]; return SUBCLASS_BLURBS[n] || (sc && sc.desc) || ''; }
