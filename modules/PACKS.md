# Content packs

A content pack adds feats, subclasses, classes, species, backgrounds, spells, magic items, monsters and ready-made worlds (settings) to the app as data.
To add a new book or your own homebrew, you write a data file. You don't need to change any code.

## Adding a pack

You can add a pack in two ways:

- **As a file.**
  1. Put the pack in `modules/`. Use `modules/private/<name>/pack.js` for books you own, and never share that folder.
  2. Add a line for it to `modules/packs.js`.
  3. Reload the page.
- **As JSON, without editing anything.** Open the Rules Browser, go to the 📦 Content tab and press **Import pack**. The app saves an imported pack and loads it again next time.

The app checks every entry before it uses it:

- A broken entry is skipped, and the rest of the pack still loads.
- Each problem is listed in the Rules Browser and in the browser console, with what to fix.
- A pack can't replace SRD content. Give your version a different name.

## Pack layout

```js
SRDEngine.content.register({
  id: 'my-book',              // lowercase letters, digits and dashes
  name: 'My Book',            // shown in the app
  private: true,              // from a book you own
  version: 1,
  feats:      { 'Feat Name': { ... } },
  subclasses: { 'Subclass Name': { cls: 'Fighter', features: [ ... ] } },
  classes:    { 'Class Name': { ... } },
  species:    { 'Species Name': { ... } },
  backgrounds: { 'Background Name': { ... } },
  spells:     { 'Spell Name': { ... } },
  items:      { 'item-id': { ... } },
  monsters:   { 'Monster Name': { ... } },
  hooks:      { hookName: { onHit(h, ctx, parts) { ... } } },   // .js packs only, see "Hooks with code"
  settings:   { 'world-id': { ... } }   // ready-made worlds for the Setting tab
});
```

A JSON pack is the same object without the `SRDEngine.content.register(...)` call around it.

## Features

Feats, class features, subclass features and species traits all share this format.

| Field | Meaning |
|---|---|
| `name`, `text` | Required. Keep `text` to a sentence or two in your own words. End it with "Applied automatically." when the app does the work. |
| `level` | The level the feature arrives at, 1-20. Required for class and subclass features. |
| `uses`, `recharge` | A resource the sheet tracks. `uses` is a number spec. `recharge` is `long`, `short` or `shortOne`. |
| `act` | How the feature's button is used: `action`, `bonus`, `reaction`, `free`, `magic`, or `attack` (it replaces one attack). |
| `fx` | Always-on effects. See the table below. |
| `toggle` | `{ endsOn, fx }`. The effects apply while the feature is switched on, for example Rage. |
| `choices` | `[{ name, text, fx, hook, uses, recharge, training, dmgType }]`. The player picks one at Sync. A choice with `uses` gives the feature that resource (a species trait choice that works once per rest). A species choice with `dmgType: 'force'` sets the damage of a `use.damage.type: 'ancestry'` feature (Breath Weapon) of that species. |
| `hook` | Points the feature at a programmed rule, for example `heavyWeaponMastery` or `lucky`. `SRDEngine.content.HOOKS` lists them all. |
| `roll` | Dice shown on the feature's card. Can be a level table, for example `{1: '1d6', 5: '1d8'}`. |
| `pool`, `poolDie` | `pool: true` makes `uses` a pool of points spent a few at a time (Lay on Hands, Focus Points). `poolDie: 'd8'` makes it a pool of dice. |
| `options` | `[{ name, text, cost, act, min, free, use, rider, fx }]`. Ways to use the feature, shown as a pick list. `cost` is how many points of the feature's own pool the option spends; without `cost`, an option of a feature with `uses` spends one use; `free: true` spends nothing; `min` is the level the option arrives at. |
| `pick` | `{ key: 'Maneuvers', count: 3 }` (count can be a level table). The player learns that many of the `options` at Sync. An option with `always: true` needs no pick. A named option the character has not learned is refused. The `fx` of the options learned (and of `always` ones) apply. |
| `cdOption` | `true` on a subclass feature: it is offered as an option of Channel Divinity and spends one. |
| `use` | What pressing the button does. See the table below. |
| `rider` | Extra damage or an effect added to a hit. See "Riders" below. |
| `spells` | `{ 3: ['Spell name'], 5: [...] }`. On a subclass feature: always-prepared spells by class level (the builder adds them). On a feat, a species trait, a class feature or a `choices` option: Sync puts them on the Spells page (key: the character level they arrive at, `1` for at once); a cantrip is simply known, a leveled spell is always prepared and cast once per Long Rest without a slot. A character with no spellcasting ability gets the best of INT, WIS and CHA. |
| `spellsFree`, `spellsCard`, `spellCost`, `spellsShare`, `spellLabel`, `spellsAtWill`, `spellsNeedSlot`, `spellAbility` | How the spells above are cast. `spellsFree: false`: with your slots only. `spellsCard: true`: the casts without a slot are counted by the feature's own `uses` card. `spellCost: { 'Calm Emotions': 2 }` (with `spellsCard`): that spell takes 2 of the card's uses. `spellsShare: 'Geomantic Invocation'`: the spells share one cast per Long Rest and are never cast with a slot. `spellLabel: { 'Blur': 'Arid' }`: a word added to the spell's note. `spellsAtWill: ['Detect Magic']`: never a slot. `spellsNeedSlot: true`: a spell arrives once you have slots of its level. `spellAbility: 'cha'` or a list: the ability when the character has none yet. |
| `spellPick` | `[{ count, level, lists: ['Wizard'], schools: ['Necromancy'], names: [...], label, free, from }]`. Spells the player chooses at Sync, from the loaded spells that fit (`level: 0` for cantrips; `names` instead of the filters for a fixed list; `from: 9` asks from character level 9 on). Cast like `spells` above. |
| `skillChoice` | `{ count, options }` (`options` can be `'all'`). The player picks skill proficiencies at Sync. |
| `expertise`, `expertiseFrom` | `expertise` is how many skills get Expertise (a number spec). The player chooses among the skills they are proficient in at Sync; `expertiseFrom` limits the list, for example `['arcana', 'history']`. |
| `training` | Weapon and armor training the feature (or a chosen option) gives, as a string: `'light shield'`, `'martial'`. Keys as in a class's `training`. |
| `aura` | `{ save, condImmune, resist }`. Allies of this character get the save bonus (a number spec), the condition immunities and the damage Resistances while the character is conscious. Distance is not checked. |

**What a button does (`use`)**

| Key | Effect |
|---|---|
| `heal`, `ally`, `capHalf` | `heal` is dice. With `ally: true` the heal goes to the most hurt party member. `capHalf: true` never heals above half of the target's Hit Point maximum. |
| `tempHp`, `allyTempHp` | Temporary Hit Points for you, or for an ally. |
| `damage`, `save`, `area` | `damage: { dice, type }` against the target; `save: { abil, dc, half }` lets it save (`dc` can be `'spell'` or an ability such as `'int'`); `area: true` hits every enemy. |
| `conditions`, `turns` | Conditions put on a target that fails the save, and for how many turns. |
| `condition` | A condition on you until the end of your next turn. |
| `action` | `dodge`, `dash`, `disengage`, `hide` or `help` (or a list of them). `help` opens the Help picker without spending the action again (the feature's own `act` is the cost). |
| `push`, `teleport`, `move` | Feet the target is pushed, or you teleport or move (`move` can also be `'half'` or `'speed'`). |
| `cost`, `orCost` | `cost: { res: 'Channel Divinity', n: 1 }` spends another resource. `orCost` is what it costs once its own uses are gone. |
| `whenOn` | The name of a switch that must be on (for example `'Rage'`). |
| `arm` | `true`: the button only readies the feature's rider for the next hit; the cost is paid on that hit. |
| `once` | `'turn'`: once per turn. |
| `run` | The name of a hook with code (see "Hooks with code"): its `onFeature` does the work. |
| `note`, `effect` | `note` is text for the log. `effect: { name, mods, turns }` puts a named effect on the target. |

**Riders**

A rider adds to a hit: `rider: { dice: '1d8', type: 'radiant', once: 'turn', cost: { res: 'Superiority Dice', n: 1 }, save: { abil: 'str', dc: 'str' }, code: 'myHook' }`.
- Which hits it fits: `melee: true` or `ranged: true`; `unarmed: true` (Unarmed Strikes only); `weaponOnly: true` (not an Unarmed Strike); `meleeOrThrown: true` (a melee weapon, or a Thrown weapon thrown, as Strike of the Giants); `vs: 'Undead|Fiend'` (creature type); `firstRound: true`.
- A rider with a `cost` is used only when it has been readied (its button, with `use: { arm: true }`) or when the character is on Auto. The rider's feature or option must have the same name as the button.
- `code` names a hook whose functions shape it: `before(h, ctx)` can return `false` (not this hit) or `{ free: true, dice }`; `after(h, ctx, parts)` runs once it is applied; `unpaid(h, ctx)` runs when the cost can't be paid; `canArm(h)` says whether it can be readied.

**Number specs** can be:
- a plain number: `2`;
- `'pb'`, `'level'`, `'halfUp'` or `'halfDown'`;
- an ability modifier: `'chaMod'` (at least 1), `'strRaw'` (can be 0 or negative);
- a multiple of level: `'5*level'`;
- a level table: `{1: 2, 5: 3}`.

**Effects (`fx`)**

| Type | Fields | Effect |
|---|---|---|
| `ac` | `value`, `when` | AC bonus. `when` can be `armor`, `noArmor` or `mediumDex16`. |
| `acBase` | `add`, `shield` | Unarmored AC: 10 + `add` (a list of ability modifiers). |
| `speed` | `value`, `when` | Speed bonus. |
| `init` | `value` | Initiative bonus. |
| `hp` | `value` | Extra maximum HP. |
| `abilSet` | `target` (an ability), `value` | Sets the score to `value` when that is higher, for items like Gauntlets of Ogre Power. The sheet shows it while you're attuned and puts your own score back afterwards. |
| `save` | `target` (`all` or an ability), `value` | Saving throw bonus. |
| `saveProf` | `target` | Saving throw proficiency. In a feat, `'$choice'` means the ability picked with the feat. |
| `adv` | `target` | Advantage on one roll: `save_dex`, `check_str`, `attack_str`, `attack_spell`, `initiative`, `death`, `skill_stealth`, `save_vs_concentration`, `save_vs_spell`, or a save against a condition: `save_vs_charmed`, `save_vs_frightened`, `save_vs_poisoned`, `save_vs_prone`, `save_vs_unconscious`. |
| `resist`, `immune` | `value` | A list of damage types. |
| `condImmune` | `value` | A list of conditions. |
| `toHit` | `target`, `value` | Attack bonus. `target` is `melee`, `ranged` or `any`. |
| `dmgBonus` | `target`, `value` | Damage bonus. `target` is `weapon`, `melee`, `ranged`, `oneHanded`, `thrown`, `weapon_str` or `cantrip`. |
| `attacks` | `value` | Attacks per Attack action. |
| `critRange` | `value` | Critical hits on this roll or higher. |
| `mastery`, `masteryExtra` | `value` | Weapon Mastery kinds, or extra kinds added on top. |
| `sense` | `value` | A sense, for example `'Blindsight 10ft'`. |
| `spellDC` | `value` | Spell save DC bonus. |
| Flags | none | `evasion`, `jack`, `reliable`, `gwf`, `twf` |

## Feats

A feat uses the feature fields, plus these:

- `cat`: `origin`, `general`, `fightingStyle` or `epic`.
- `level`: the lowest level that can take it, for example `4`.
- `prereq`: for example `{ any: { str: 13, dex: 13 } }`, or `{ caster: true }` for spellcasters only. `species: 'Dwarf'` or `species: ['Elf', 'Half-Elf']` needs one of those species (a word of the species name: 'Elf' also takes 'Wood Elf'); `feat: 'Strike of the Giants'` needs that feat taken (a list: any one of them). Keys combine: all of them must be met.
- `asi`: the ability increase that comes with the feat, for example `{ options: ['str', 'dex'], amount: 1, max: 20 }` or `{ any: true, amount: 1, max: 30 }`.
- `repeatable: true`: the feat can be taken more than once.

## Classes

```js
{ hitDie: 10, saves: ['str', 'con'], caster: null /* or { type: 'full'|'half'|'pact', ability: 'int' } */,
  skillChoices: { count: 2, options: ['athletics', 'perception'] },
  startWeapon: { name: 'Longsword', ability: 'str', dmgDice: '1d8', dmgType: 'Slashing', range: 'melee' },
  kits: [{ items: [[1, 'Chain Mail'], [1, 'Longsword'], [1, "Explorer's Pack"]], gp: 10 }, { items: [], gp: 150 }],   // optional: starting equipment A, B, ... for the character creator
  features: [ { name, level, text, ... } ] }
```

Optional fields for a class with its own tables (used by the Tasha's sidekick classes, `js/sidekick.js`):
- `asi: [4, 8, 12, 16, 19]`: the levels that give an Ability Score Improvement, in place of the usual ones.
- `caster.slots`: 20 rows of spell slots by class level (`[[2], [2], [3], ..., [4, 3, 3, 3, 2]]`); a character with only this class uses it in place of the half or full caster table.
- `cantrips: [2, 4, 10]`: cantrips known at level 1, plus one more at each of the two later levels. `known`: 20 numbers, the spells known by level (the builder's count).
- `spellLists: ['Cleric', 'Druid']`: the class lists its spells come from.
- `sidekick: true`: kept out of the builder's class grid and the multiclass list. A sidekick class may give 0 to 2 saves.
- `training: ['simple martial', 'light medium shield', 'martial shield']`: weapon proficiencies and armor training when it is the first class, and armor plus weapons when multiclassing into it. Keys: `simple`, `martial`, `martialLight` (Martial with Light), `martialFL` (Finesse or Light), `martialFLT` (Finesse, Light or Thrown), `light`, `medium`, `heavy`, `shield`. Without it the app doesn't check training for the class.

## Subclasses

`{ cls: 'Fighter', features: [...] }`. The subclass is added to its class's subclass list. `caster: { type: 'third', ability: 'int' }` makes it a one-third caster like the Eldritch Knight: the sheet sets its slots and multiclassing counts a third of its level.

## Hooks with code

A `.js` pack can bring code for the features that data can't describe. JSON packs can't.

```js
hooks: {
  divineFury: {
    onHit(h, ctx, parts) {
      if (!h.isOn('Rage') || h.st.turn.fury) return;
      h.st.turn.fury = true;                                  // once per turn
      const r = h.roll('1d6', { crit: !!ctx.crit });
      parts.push({ amount: r.total + 2, type: 'radiant', text: `${r.text} +2 (Divine Fury)` });
    }
  }
}
```

A feature (or a choice, an option's rider, or `use.run`) names the hook: `hook: 'divineFury'`. A pack can't replace a hook the rules already program, and two packs can't program the same name. The functions the rules call:

| Function | Called when |
|---|---|
| `attackMods(h, ctx, out)`, `defenseMods(h, ctx, out)` | Before an attack by, or against, the character: add Advantage, Disadvantage or bonuses. |
| `onHit(h, ctx, parts)`, `onMiss(h, ctx)` | After the character's attack hits or misses. Push extra damage onto `parts`. |
| `onRoll(h, s)`, `onFail(h, s)` | On the character's d20 Test, or when it fails (`s.kind`, `s.total`, `s.notes`). A spell attack comes here too, with `s.kind === 'attack'` and `s.o.spell` true: a feature that is only for weapon attacks should return when `s.o.spell` is set. An attack that rolled a natural 1 counts as failed whatever its total: a feature that only adds to `s.total` should leave it alone (`s.nat1` is true), a reroll may set `s.d20`, and a feature that turns a miss into a hit calls `s.hit()`, which lands it even on a natural 1. |
| `asks(p)` | Lists the features this hook may spend on a failed roll, `[{ name, res }]` (`res`: the resource it costs). The sheet shows a keep / use / ask switch for each, and `h.askReroll(name, …)` in `onFail` answers from it. |
| `onDamaged(h, s, ctx)` | When the character takes damage, before Resistances (`s.parts`, `s.reduceBy`). |
| `onDropToZero(h)` | When the character would drop to 0 Hit Points. Return the Hit Points to stay at. |
| `onInitiative(h, out)`, `onTurnStart(h, out)`, `onTurnEnd(h)`, `onRest(h, kind, out)` | At those moments. |
| `canUse(h, x)`, `onUse(h, x)`, `onFeature(h, x)` | Before and when a feature's button is pressed. `x.u` is the feature, `x.opt` the option, `x.env.target` the current target. `onFeature` is also called with `x.off` true when a switch is turned off. |
| `weapon(p, out, e, w)` | When a weapon's numbers are worked out (to change its dice or type). |
| `onSneak`, `onCunning` | Sneak Attack and Cunning Strike. |
| `before`, `after`, `unpaid`, `canArm` | For riders (see "Riders"). |

`h.roll` takes one dice term (`'2d6'`); add flat bonuses yourself. Test pack code with `engine/dev/feature-harness.js` (see `modules/private/phb/classes.test.js` for examples).

## Species

`{ speed: 30, size: 'Medium', senses: 'Darkvision 60ft', traits: [ features without a level ] }`

## Backgrounds

`{ abilities: ['str', 'con', 'wis'], skills: ['animal', 'nature'], feat: 'Tough', tool: "Carpenter's Tools", kit: { items: [[1, 'Sickle'], [1, 'Shovel']], gp: 30 } }`

- `abilities`: the three abilities the background's +2/+1 or +1/+1/+1 goes to.
- `skills`: two skill keys from `js/data.js` (`athletics`, `acrobatics`, `sleight`, `stealth`, `arcana`, `history`, `investigation`, `nature`, `religion`, `animal`, `insight`, `medicine`, `perception`, `survival`, `deception`, `intimidation`, `performance`, `persuasion`).
- `feat`: its origin feat, by name (`'Magic Initiate (Druid)'` keeps the option). A feat that isn't loaded gives a warning and is only a note on the sheet.
- `tool`: text. `kit`: starting equipment option A for the character creator, as `[quantity, name]` pairs and gold (option B is always 50 GP). Weapon and armor names the rules know become weapons and worn armor.

The background shows up in the character creator, the sheet's Background list and the Rules Browser. A pack can't replace the four SRD backgrounds.

## Spells

```js
{ level: 1, school: 'Evocation', classes: ['Wizard', 'Sorcerer'], castTime: 'action' /* bonus, reaction, 1 minute... */,
  range: '120 feet', components: 'V, S', duration: 'Instantaneous', concentration: false, ritual: false,
  attack: 'ranged' /* or save: 'dex' */, damage: [{ dice: '3d6', type: 'fire' }], heal: { dice: '1d8', addMod: true },
  text: 'What it does.' }
```

More fields the caster understands (all optional): `saveHalf: true` (half damage on a successful save), `upcast: { dice: '1d6', per: 1 }` (added to the first damage entry for each slot level above the spell's), `cantripScale: true` (one more die at levels 5, 11 and 17), `area: true` (any number of targets), `condition: 'prone'` (put on a target that fails its save or is hit), `repeat: 'bonus'` (attack again on later turns while you concentrate), and:

- `saveRider: true`: the damage is dealt whatever the save; the save only decides the `condition` (the smite spells).
- `hurtDice: '1d12'`: the die used in place of the first damage entry's against a single target that is missing Hit Points (Toll the Dead).
- `strikes: 5`: one spell attack against each chosen target, up to that many, whatever the slot (Steel Wind Strike).

When the text says "At the end of each of its turns, the target repeats the save", the app rolls that save for a condition the spell put on a foe. A Self spell with an area needs its size in the text ("10-foot Emanation", "60-foot Cone") for the range check.

## Magic items

```js
'flame-tongue-longsword': { name: 'Flame Tongue Longsword', type: 'weapon', rarity: 'rare', attune: true,
  weapon: { base: 'Longsword', bonus: 0, extraDamage: [{ dice: '2d6', type: 'fire' }] },
  text: 'While it burns, +2d6 Fire damage on a hit.' }
```

| Field | Meaning |
|---|---|
| `type` | `weapon`, `armor`, `shield`, `ammunition`, `potion`, `ring`, `rod`, `scroll`, `staff`, `wand` or `wondrous`. |
| `bonus` | 1-3, for +1 to +3 weapons, armor and shields. |
| `mods` | While the item is carried, or attuned if it needs attunement: `acBonus`, `attackBonus`, `saveBonus`, `checkBonus`, `speedBonus`, `resist`, `immune`, `advSaves`, `advSkills`... `SRDEngine.content.ITEM_MODS` lists them all. |
| `fx` | Feature effects, using the same table as above. |
| `charges`, `recharge` | Charges, counted on the item's card, and when they come back: dice such as `'1d6+1'` at dawn (rolled on a Long Rest, which is the app's dawn), `dawn` or `long` (all of them), `short`, or `never`. Without `recharge` they all come back on a Long Rest. |
| `options` | What the charges do, on an item with `charges`: `[{ name, cost, text, act, cast, dc, atk, up, lvl, use }]`. Each is a button on the item's card and behind the Inventory's Use button; `cost` charges (1 if left out) are spent when it is used. `cast: 'Fireball'` casts that spell from the item with no slot and no components, at the item's `dc` and `atk` when given (else the character's own), and pays the spell's own casting time; `up: 2` lets up to 2 more charges cast it that many levels higher. Without `cast`, `act` is what it takes (`magic` if left out, or `bonus`, `reaction`, `free`) and `use` is a feature `use` block from the table above (`save` with `damage` or `conditions`, `self`, `curse`, `heal`, `tempHp`, `note`...); with no `use` the option's `text` is written in the log. One option alone needs no window. A spell the app does not have is noted in the log to be cast by hand, and still costs its charges. `cost: 0` spends nothing. `lvl: 5` casts the spell at that level. |
| `spent` | What happens when the last charge is used: `'d20'` rolls a d20 and the item is destroyed on a 1 (wands), `'gone'` destroys it. `spentText` words what becomes of it. |
| `use.apply` | On a one-use item (`use.consumable`): a feature `use` block the app runs when it is used (a `save` with `damage` or `conditions`, a `note`), after which one of them is gone. A `use` block of an item option can also hold `slotBack: 3`: one expended spell slot of that level or lower comes back, and nothing is spent when there is none (Pearl of Power). |
| `use` | `{ text, heal: '2d4+2', effects, consumable: true }` |
| `themes` | The DMG item tables a Common or Uncommon item is on: `['arcana', 'armaments', 'implements', 'relics']`, one or more. A Bastion's Arcane Study, Smithy, Workshop and Sacristy each craft from their own. Without it the item goes by its `type`: armor, weapons, shields and ammunition in the Smithy, the rest in the other three. |

## Monsters

A monster uses the same stat block shape as the 330 SRD monsters in `engine/monsters.js`, so the app's enemy list, the Battle view, Auto turns and the engine all use it like an SRD one. Its key is its name; the app finds it by the key's slug (`'Ice Troll'` → `ice-troll`, for `spawn` and module encounters).

```js
monsters: {
  'Ice Troll': { name: 'Ice Troll', size: 'Large', type: 'Giant', cr: '9', ac: 15, hp: 105, hpDice: '10d10+50',
    speed: { walk: 30 }, abilities: { str: 20, dex: 11, con: 20, int: 7, wis: 9, cha: 7 },
    senses: 'Darkvision 60 ft.; Passive Perception 12', languages: 'Giant', skills: { perception: 3 },
    resist: ['cold'], vuln: ['fire'], conditionImmune: [],
    traits: [{ name: 'Regeneration', text: 'Regains 10 Hit Points at the start of each of its turns unless it took Fire damage since its last turn.' }],
    actions: [
      { name: 'Multiattack', text: 'Makes three Claw attacks.', count: 3 },
      { name: 'Claw', text: 'Melee Attack Roll: +8, reach 10 ft. Hit: 14 (2d8 + 5) Slashing damage plus 7 (2d6) Cold damage.',
        kind: 'melee', toHit: 8, reach: 10, damage: [{ dice: '2d8+5', type: 'slashing' }, { dice: '2d6', type: 'cold' }] },
      { name: 'Frost Breath', text: 'Constitution Saving Throw: DC 16, each creature in a 30-foot Cone. Failure: 27 (6d8) Cold damage. Success: Half damage.',
        kind: 'save', save: { abil: 'con', dc: 16 }, damage: [{ dice: '6d8', type: 'cold' }], recharge: 5 }
    ] } }
```

| Field | Meaning |
|---|---|
| `cr`, `ac`, `hp`, `abilities` | Required. `cr` is `'0'`, `'1/8'`, `'1/4'`, `'1/2'` or `'1'` to `'30'`; `abilities` gives all six scores. |
| `name` | Shown in the app. Defaults to the key. |
| `size`, `type`, `alignment`, `speed`, `senses`, `languages` | Default to Medium, no type, `{ walk: 30 }` and blank. |
| `saves`, `skills` | Bonuses by ability or skill: `{ dex: 5 }`, `{ perception: 3 }`. |
| `resist`, `immune`, `vuln`, `conditionImmune` | Lists of damage types (and conditions for `conditionImmune`). The Battle view applies them. |
| `traits`, `actions`, `bonusActions`, `reactions`, `legendaryActions` | Lists of `{ name, text }`. An attack adds `kind` (`melee`, `ranged` or `melee_or_ranged`), `toHit`, `reach` or `range` (`[80, 320]`) and `damage: [{ dice, type }]`; a save adds `kind: 'save'` and `save: { abil, dc }`. `count` on Multiattack, `recharge: 5` (Recharge 5-6), `conditions: ['grappled']`, `onHit` text and `escapeDC` work as in the SRD file. `legendaryUses` sets the Legendary Action uses. |

Worked out for you when left out: `xp` and `pb` from the CR, `initBonus` from Dexterity, and `passivePerception` from the Perception skill or Wisdom. A pack can't replace an SRD monster; give yours a different name. Pack monsters are listed on the Rules Browser's 📦 Content tab. They are not added to the random encounter tables.

## Settings (ready-made worlds)

A `settings` section adds worlds to the 🌍 World list (Adventure tab, when you start a campaign) and to the Setting tab's 🌍 Worlds view. A campaign started in a world begins with the world's entries, and what it discovers goes back into your copy of that world, so several campaigns can share one world. Modules can belong to a world (shown in the 🌍 Worlds view); pick that world when you start a campaign that uses the module's scene packs.

```js
settings: {
  'forgotten-realms': {                       // world id: lowercase letters, digits and dashes
    title: 'The Forgotten Realms: the North', // required
    summary: 'One paragraph about the world.',
    modules: ['skt'],                         // modules set in this world (or put setting: 'forgotten-realms' in the module)
    entries: [
      { type: 'place', name: 'Nightstone', region: 'Sword Coast', page: 101, summary: 'Short text in your own words.', tags: ['village'], secrets: 'DM-only notes (left out of player copies).' },
      { type: 'npc', name: 'Laeral Silverhand', role: 'Open Lord of Waterdeep', faction: "Lords' Alliance", summary: '...' },
      { type: 'faction', name: 'Zhentarim', aliases: ['Black Network'], summary: '...' }
    ],
    history: [ { when: 'About 50 years ago', text: 'Mount Hotenow erupts.' }, 'A line with no date.' ]
  }
}
```

- **Entry types:** `place, npc, faction, lore, quest, item, creature` (also `person`, `location`, `monster`, `organization`, `rumor`...). An entry needs a `type` and a `name`; others are skipped with a warning.
- **Entry fields:** `summary, details, secrets, region, faction, role, attitude, status, standing, page, terrain, tags, aliases, pinned`.
- **history** lines go to the guide's timeline as "World history".
- Your copy of a world is kept in the browser (`soloDndSettings`). A newer pack version adds its new entries to your copy; entries you deleted stay deleted. ↺ on the Worlds view goes back to the pack's version.
- The private Forgotten Realms pack is `modules/private/fr/pack.js` (the North, from Storm King's Thunder chapter 3, with page numbers).

## Scene packs: Start here (optional)

An adventure module (a scene pack) can name the site a party should start at, per level. The Adventure page shows a **⭐ Start here** badge on the matching place to explore (UI overhaul Phase 4, NP-06):

```js
startHere: { site: 'nightstone', level: 1 }                      // one site
startHere: [{ site: 'nightstone', level: 1 }, { site: 'goldenfields', level: 5 }]   // the highest level the party has reached wins
```

`site` is the site's key, as the pack's sites list it. Packs without it show no badge.

