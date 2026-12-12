# Character Tracker

A phone-first D&D character tracker. Open `index.html` (or the GitHub Pages site); no install or server needed. Everything saves in the browser.

## What it does
- **Play**: one page for a fight and the story. Your AC, Initiative, Speed, HP and death saves; weapon attacks and spells side by side; feature uses, switches (Rage) and magic item buttons; spell slots; enemy cards (SRD stat block, HP bar, notes); abilities and saves, conditions, rests; a Story box with the rolls listed under it.
- **Character**: party, skills, inventory and magic items, situational features, the feature list.
- **Effects are applied for you**: the old engine's `derive` works out AC, saves, Advantage (marked ▲ and rolled for you in Auto mode), resistances, crit range, attacks per action, and each weapon's to-hit and damage from your features, the switches that are on, and the magic items you have equipped and attuned.
- **Magic items**: add one from the list on the Character page, tap Equipped and Attune. Items with a use or charges get a button on the Play page; weapon items get an Add attack button. The SRD starter set ships in `modules/srd/items.js`; packs can bring more.
- **Concentration**: casting a Concentration spell marks it on the Play page; take damage and the CON save is rolled (or asked for) with the right DC, and it ends on a failure, at 0 HP, on a rest, or when you cast another.
- **Spell lists**: the creator offers the spells on the class's list (a pack class names its lists, cantrip and prepared counts). For a class whose list is "the spells of your chosen schools", the picker can be limited to schools. A feature's own options (the ones you learned) are buttons on the Play page.
- **Class features**: subclass spells that are always prepared are added for you; one-third casters (a subclass with its own Spellcasting) get slots and a spell step from level 3; features that make you pick several things (maneuvers, Expertise, extra skills, Metamagic, Eldritch Invocations, Weapon Mastery) are asked in the creator's Features step; on-hit features (Stunning Strike, Brutal Strike, maneuvers, Divine Fury and the like) are offered when you hit and spend what they cost; a feature that forces a save or deals damage rolls it and shows the DC; big pools (Lay on Hands) are a number you can type.
- **Programmed effects run on the phone** (`tracker/host.js`): the engine's own rules for rolls, hits and damage, as on the desktop. Halfling Luck, Reliable Talent, Indomitable, Lucky and other rerolls; Uncanny Dodge, Deflect Attacks, Cutting Words and the like when an attack hits you (tick "from an attack" by the Damage box); Relentless Rage and Relentless Endurance at 0 HP; Savage Attacker, Great Weapon Fighting, Weapon Mastery (Topple's save, Sap, Vex, Graze on a miss), Goliath boons on a hit; Persistent Rage on Initiative; Arcane Recovery and Portent on rests. A pack's own code (Arcane Ward, Portent...) runs too, so the bundle keeps the source of packs that have it.
- **Class extras**: Cunning Strike options take dice off Sneak Attack; Divine Smite marks its slot (or uses the free Paladin's Smite); Eldritch Invocation prerequisites are checked, and Pact of the Tome and Lessons of the First Ones ask their spells and feat; a feature or feat that asks which spell (Mystic Insights, Spell Surge, Fey-Touched) asks it; a class whose list is "your chosen schools" (Thaumaturge, Weave Dancer) asks the schools; Highcast; party auras (Aura of Protection) add to the others' saves; "or spend a Rage use / a spell slot to use it again" is paid for you when the uses run out.
- **Wild Shape and companions**: Wild Shape (Play page) picks a Beast your level allows and opens it as a sheet with your HP, mind and uses, plus Temporary HP; Leave the form hands HP and uses back. Add companion (Party) adds any creature at its stat block: a familiar, a Primal Companion, a steed, a summon.
- **Enemies**: damage is applied per type after each side's resistances, immunities and vulnerabilities (yours too, from the HP box or an enemy's attack). An enemy's Roll button runs its action on the party: pick the target, the attack against their AC (or Hit/Miss/Crit in I roll), or everyone's saves with half on a success (Evasion counted), then the damage, Concentration saves and the conditions it lands. Conditional damage ("+1d4 if it had Advantage") is a tick box; crits double the dice. Multiattack rolls its attacks in order. Recharge, N/Day and legendary action pools are tracked, with a Start of its turn button (recharge rolls, legendary actions back, Regeneration). Legendary Resistance and Magic Resistance work against your spells, Undead Fortitude and absorption traits run, conditions sit on enemy cards (immunities checked), and Roll initiative orders the cards.
- **Sidekicks**: the creator asks its skills, Ability Score Improvements, Expertise and choices when it joins and at each level up (then its new spells). Its stat block's immunities and vulnerabilities count, conditional damage is an on-hit option, Multiattack shows, and Focused Casting keeps Concentration.
- **Your own spells**: Add spell on the Play page takes any spell the app knows by name, or one you describe (attack roll or save, dice, type).
- **Feats**: at an Ability Score Improvement level the creator offers a feat instead, and the background's Origin feat can be swapped. Feats with uses (Lucky, Chef) get a tracker; feats that ask something (Magic Initiate's list and spells, Skilled's skills, Resilient's ability) ask it; repeatable feats can be taken again; level 19 grants an Epic Boon, which can raise a score to 30.
- **Species and backgrounds**: species and lineage spells (High Elf, Drow, Tiefling, Gnome) are added at the right level, with their once-per-Long-Rest free cast offered first in the cast dialog; Breath Weapon and similar traits open the target and save dialog with their DC and damage type; Senses show on the Play page; the creator asks size, tool and languages where the origin leaves them open.
- **Spells**: tap a spell on the Play page: pick the target and the slot, then it rolls the spell attack or the target's save, the damage or healing (cantrip scaling and higher slots counted), and spends the slot.
- **Spell effects**: Bless, Bane, Shield, Shield of Faith, Mage Armor, Barkskin, Haste, Blur, Faerie Fire, Heroism and the other spells with an effect go on the creatures you pick and count in AC, saves, attack rolls (the d4s are rolled for you) and Advantage, for their duration or until your Concentration ends. A spell that holds an enemy (Hold Person) sets the condition and has it repeat its save at the end of each turn. Area and multi-target spells take several targets and roll each one's save; two-type spells (Flame Strike) roll each type. A spell that asks a choice (Chromatic Orb's or Spirit Guardians' damage type, Hex's ability) asks it in the cast dialog, and Aid or Magic Weapon grow with the slot. Smites, Divine Favor, Hex and Hunter's Mark become on-hit options while they last; False Life and Armor of Agathys give Temporary HP; Vampiric Touch heals you; Use again recasts an ongoing Concentration spell without a slot; summoning spells offer to add the creatures (Animate Dead's count by slot) and Polymorph-like spells a form, both gone with your Concentration; a granted spell casts with its own ability, free or at will when it is.
- **Item spells and charges**: a wand's or staff's spell opens the cast dialog with the item's DC; a Spell Scroll named for its spell ("Spell Scroll (Fireball)") is read with the scroll's DC and attack bonus; "+N to spell attack rolls" counts; charges that come back as dice (1d6+1) are rolled at a Long Rest, and the last-charge rule (d20, on a 1 it is destroyed) is rolled.
- **Import / Export**: a JSON file. Save files from the old Solo Adventurer's Dashboard import too (see `saves/`).

## Character Creator
**New hero** (Character page, under Party) walks through Species, Class and level, Background, Abilities (standard array, point buy, roll or manual, plus the background bonus and level-up improvements), Skills, feature choices (Fighting Style, Divine Order, lineages...), Equipment, Spells and Name. It fills the sheet: HP, AC from armor, saves, attacks from the weapons, feature uses, spell slots, spells and gear. **Level up** on a hero made this way asks only what the new level adds. Content is the SRD 5.2.1: 12 classes with one subclass each, 9 species, 4 backgrounds.

**Add sidekick** builds a companion from any SRD creature of Challenge Rating 1/2 or lower: its scores, AC, attacks, traits and skills, with Hit Points that grow per level. Sidekick class features come from a content pack (below); without one, add them under Edit.

The Party chips switch between heroes and sidekicks; each keeps its own sheet and situational features.

## Content packs
The site ships with the free SRD rules only. Packs in the format of `engine/content.js` (extra classes, subclasses, species, backgrounds, feats, spells, monsters, sidekick classes) are loaded from your own device: Sheet, Party, **Content packs**. They are kept in that browser only and never uploaded. Packs made from books you own must not be committed here, because the repo and its Pages site are public (`modules/private/` is git-ignored).

- On a computer: pick your `modules` folder, then **Save bundle** to get one file.
- On the phone: open Content packs and pick that bundle file.

`node tools/make-bundle.js <path to SoloPlay/modules>` builds the same bundle from the desktop app's pack files, trimmed to the parts the tracker reads (no settings or adventures) and checked for errors. Rebuild and re-pick it only when the packs themselves change; a site update keeps the packs already loaded. Content packs lists every loaded pack and any entry the checks skipped.

With a pack that brings sidekick classes loaded, **Add sidekick** offers them and adds their features, spell slots and spells.

## Dice mode (top right)
- **Auto roll**: the app rolls attacks, checks and damage, and takes the damage off the enemy you targeted.
- **I roll**: the app tells you which dice to roll. You tap Hit, Miss or Crit, then type in the damage you rolled, and it comes off the enemy.

## Situational features ("riders")
Feats like Charger depend on things the app can't see (did you move 10 ft?). Add them on the Character page under **Situational features**. When an attack hits, each one that fits the weapon shows up with its question and its choices (Charger: +1d8 damage, or push 10 ft). Using a once-a-turn rider hides it until you tap **End turn**; rest-limited ones come back on a rest.

Ready-made: Charger, Sneak Attack, Great Weapon Master, Divine Smite (Hunter's Mark comes from casting it). Custom riders take a name, a question, melee/ranged/any weapon/spells/both, a limit, an optional number of uses per Long Rest, extra damage dice and/or a text effect. Dice can use `PB`, `LVL`, `HALFLVL` and `STR`..`CHA`.

## Code
- `tracker/logic.js`: rules helpers (dice, modifiers, riders, damage). `npm test` runs `tests/tracker.test.js` against it.
- `tracker/build.js`: the Character Creator's rules (choices in, sheet out) and sidekicks; `tests/build.test.js`.
- `tracker/creator.js`: the creator's screens.
- `tracker/host.js`: the engine's host around a sheet, so `F.rules` (onD20, onHit, onDamaged, onRest...) and pack hook code run; `tests/host.test.js`.
- `tracker/packs.js`: loads content packs from the device (IndexedDB); `engine/content.js` checks and registers them.
- `tracker/app.js`, `tracker/app.css`: the page.
- `js/data.js`, `engine/features.js`, `engine/rules.js`, `engine/spells.js`, `modules/srd/items.js`: SRD species, backgrounds, classes, features, weapons and spells, kept from the old dashboard.
- `engine/monsters.js`: SRD 5.2.1 monsters (System Reference Document 5.2.1 by Wizards of the Coast, CC-BY-4.0).
