# Writing your own mechanics in a content pack

A content pack is a folder with one `.json` file in it. Besides classes, feats, species, spells and monsters, the `.json` can bring **mechanics**: rules of your own that the tracker runs when the pack is loaded. Nothing in the site changes; you only load the pack (Character page, Party, **Content packs**).

```
My Packs/                 pick this folder under Content packs
  Ember Folk/
    pack.json             the content, and mechanics written as data
  Rune Forge/
    pack.json
    pack.js               only when the pack needs code (section 6)
```

To add a pack, drop its folder in and pick the top folder again. Folders inside folders are read, the order doesn't matter, and a loose `.json` file still loads as a pack. The file names are up to you. If a pack builds on another one, say so in its `.json` with `"needs": ["other-pack-id"]` and you are told when that pack is missing.

A `.json` pack is data only. It never runs code, so a pack someone shares with you can't do anything but what is listed in sections 1 to 5. `docs/example-pack.json` is a complete pack you can copy. A pack with a `.js` file does run code: the site names those packs and asks before loading any code, and answering no loads their content without it.

## 1. What needs no mechanic

Most features are covered by fields the app already knows (see the top of `engine/features.js`):

| You want | Write on the feature |
| --- | --- |
| A number of uses | `"uses": 3` (or `"pb"`, `"wisMod"`, `"2*wisMod"`, `{ "1": 2, "9": 3 }` by level) and `"recharge": "long"` or `"short"`. `"recharge": "empty"` is a pool you fill during play (with `restore`): it starts empty and a Long Rest empties it |
| An always-on bonus | `"fx": [{ "type": "ac", "value": 1 }]` (types: `engine/features.js`, EFFECTS) |
| A switch (Rage) | `"toggle": { "fx": [...] }` |
| Switches you choose up to N of ("choose boons up to your INT modifier + 1") | on each: `"toggle": { "group": "Shared Sentience", "most": "intRaw+1", "fx": [...] }` (another of the group won't go on past `most`) |
| A button that heals, deals damage or forces a save | `"act": "bonus", "use": { "heal": "1d10+LEVEL" }` |
| What it costs in a fight (counted once combat is started on the Play page) | `"act": "action"`, `"bonus"`, `"reaction"`, `"magic"` (an action), `"attack"` (replaces one attack of the Attack action) or `"free"`; on an option too |
| More attacks per Attack action, or another action this turn | `"fx": [{ "type": "attacks", "value": 2 }]`; `"use": { "extraAction": true }` (Action Surge) |
| Extra damage on a hit | `"rider": { "dice": "1d6", "type": "fire", "once": "turn" }` |
| A magic weapon's extra damage, or its damage of another type (items) | `"weapon": { "base": "Musket", "dmgType": "Radiant", "extraDamage": [{ "dice": "1d6", "type": "fire", "vs": ["giant"] }] }` (`vs`: only against those creature types) |
| A choice that grants things | `"choices": [{ "name": "Attacker", "fx": [...] }, ...]` (one) or `"pick": { "key": "Maneuvers", "count": 3 }` with `"options"` (several) |
| Spells it gives | `"spells": { "3": ["Bless"] }` |
| A pick of any loaded subclass's spells ("choose a Cleric domain") | `"domains": "Cleric"`: its choices are every loaded Cleric subclass, each giving that subclass's spells |
| The same pick as another feature, not asked again | `"choiceFrom": { "key": "Spirit Bond" }` with `choices` of the same names |
| A button that makes an attack roll with your spell attack modifier | `"use": { "attack": "ranged", "damage": { "dice": "1d6+3+CHA", "type": "Fire" } }` (`"melee"` for a melee one) |
| A button that brings the feature's creature (section 4) | `"use": { "summon": true }` |
| Armor or weapon training | `"training": "light shield"` (words: `simple martial light medium heavy shield`) |
| A better Unarmed Strike | `"unarmed": { "dice": "1d4" }` |
| Proficiency with improvised weapons | `"fx": [{ "type": "improvisedProf" }]` |
| A use that makes a spell slot count one level higher | `"slotBoost": true` on a feature with `uses` |
| A change to Wild Shape | `"wildShape": { "crThird": true, "tempHp": 3, "acBase": 13 }` |
| An effect only while in a Wild Shape form | `"fx": [{ "type": "save", "target": "con", "value": "wisRaw", "whenOn": "Wild Shape" }]` (the form's sheet counts as Wild Shape being on) |
| Healing spells that heal more | `"hook": "discipleOfLife"` (a slot spell heals 2 + slot level more), `"hook": "blessedHealer"` (a slot spell that heals someone else heals you 2 + slot level), `"fx": [{ "type": "maxHealing" }]` (spell and Channel Divinity healing dice use their maximum) |
| A button that puts a condition on you | `"use": { "condition": "invisible", "turns": 1 }`: until the end of your next turn (`turns`: how many of your turns from now; leave it out to keep it until it is ended by hand) |
| Ability modifier on the damage of a Light weapon's extra (Bonus Action) attack | `"fx": [{ "type": "twf" }]` (without it, a positive modifier is left off, as the rules say) |
| A bonus to one skill's checks | `"fx": [{ "type": "passiveBuff", "target": "skill_deception", "value": 5 }]` (`"mod": "wis"` instead adds that ability's modifier, at least +1); it shows on the skill and its Passive score |
| A button that brings back Pact slots | `"use": { "pactRecover": true }`: half of them, rounded up (all with the SRD's Eldritch Master) |
| A button that shows only in its situation | `"when": { "creature": "Vestige Companion" }` on the feature or an option: its buttons appear only while it holds (a switch shows its Turn on only then). `creature`: a creature that summon or spell brought is up in the party (a list: all of them); `"on": "Rage"` (`"Wild Shape"`: in a form); `"bloodied": true`; `"concentrating": true` (or a spell's name); `"tempHp": true`. A use's `whenOn` and `whenEmpty` hide their button the same way |

More button fields (`"use": {...}` unless the row says otherwise):

| You want | Write |
| --- | --- |
| A button with several choices | `"options": [{ "name": "...", "text": "...", "use": {...}, "act": "reaction", "free": true }]` (`free`: it costs none of the feature's uses). A feature with options shows only them, so put its main use in an option too. A `choices` entry can carry its own `"options"` too: the buttons for that pick |
| Weapon attacks that don't take the Attack action | `"attacks": 1` (or by level, `{ "3": 1, "18": 2 }`) |
| A save DC other than your spell DC | `"save": { "abil": "wis", "dc": "12+PB" }` (also `"8+2*PB"`, `"spell"`, a number, or abilities such as `"str\|dex"`: 8 + PB + the higher) |
| An attack roll with another ability | `"attack": "ranged", "atkAbil": "str\|con\|wis"` (PB + the highest of them) |
| Temporary HP from the damage dealt | `"drainTemp": 0.5` (half of it) |
| A mark on the target | `"foe": { "name": "Love Bites", "cond": "charmed", "turns": 1, "rounds": 1, "text": "..." }` |
| An effect on the party | `"party": { "name": "...", "mods": { "acBonus": 2 }, "rounds": 10, "self": false, "type": "undead", "companions": true, "max": 1 }` (`companions`: only creatures you brought; `max`: only the first so many) |
| An effect on you | `"self": { "name": "...", "mods": { "resist": ["fire"], "attackersDis": true }, "rounds": 1 }` |
| A choice asked when pressed | `"pickType": ["Fire", "Cold"]` (the pick replaces `TYPE` in the use; `"pickRoll": true` adds a chip that rolls for it); `"pickType": "longRest"` lists your spent Long Rest uses |
| Uses, slots or Hit Dice back | `"restore": { "res": "Ki", "n": 1 }`, `"slotBack": "pb"` (a spent slot up to that level), `"hdBack": "conMod"` (`true`: the level of the slot `spendSlot` just spent) |
| Spend a spell slot | `"spendSlot": 4` (the lowest free slot of at least that level) |
| Spend a Hit Die and heal | `"hitDie": {}` (your largest Hit Die, its roll + CON; `"n": 2` dice, `"bonus": "PB"`, `"noCon": true`: the roll alone) |
| Temporary HP spent | `"tempSpend": 12` (`TEMP` in the use: how many were spent) |
| Exhaustion off | `"exhaustion": 1` (`"all"` for every level) |
| A roll for you to use | `"roll": "1d6"`, by level, or a list of dice |
| A weapon that the feature makes | `"weapon": { "base": "Dagger", "name": "Filiform Needle", "dice": "1d6", "ability": "finesse" }` (or `"pick": { "range": "melee", "not": ["H"] }` to choose one) |
| An item that the feature makes | `"item": { "pick": ["Potion of Healing", "Antitoxin"], "until": "long" }`. With a `pick` on the feature ("these, plus two of your choice"), `item.pick` is the ones always known and the Make button adds the options picked |
| A creature kept, summoned or recruited | `"stock": "store"`, `"summon"` or `"recruit"` with `"type": "undead"`, `"maxCr": "level"` (recruit: a live enemy of that type joins the party) |
| A boost to a creature you already have | `"upgrade": { "monster": "Homunculus", "weapons": [...], "hp": "5", "note": "..." }` (the fields of `summonBoost`, section 4) |
| The Wild Shape picker | `"wildShape": true` |
| Cast a spell you pick | `"castPick": { "prepared": true, "minLevel": 1, "maxLevel": "halfIntMod" }` |

Numbers in a use can also say `LAST` (the damage you just dealt), `SLOT` (the slot level of your last spell, `SLOTd8`), `TYPE` and `TEMP` (above).

| On the feature | Write |
| --- | --- |
| A damage type you may deal instead | `"dmgSwap": { "types": ["Radiant"], "on": "weapon" }` (`"spell"`, `"unarmed"`, `"any"`) |
| Disadvantage on saves against your spells | `"saveDis": { "target": "frightened" }` (targets with that condition) |
| Dash as a Bonus Action | `"bonusDash": "Rage"` (while that switch is on; `true`: always) |
| Spells cast without Concentration | `"noConcSpells": { "names": [...], "summon": true, "whenOn": "Ghost Summoner" }` (`whenOn`: once, while that switch is on, and the switch goes off) |
| Its own Metamagic | `"metaOptions": ["Extended"]` names options whose `cost` joins the cast dialog's Metamagic list |
| A boost to the creatures you bring | `"summonBoost": { "monster": "Living Effigy", "weapons": [{ "name": "Rend", "toHit": "PB+CHA", "dmgDice": "1d10+CHA", "dmgType": "slashing" }] }` |
| Offered when another feature is used | `"alsoOn": ["Action Surge", "Second Wind"]` |
| A Wild Shape change | `"wildShape": { "crDiv": 4, "formFx": [{ "type": "adv", "target": "save_con" }] }` (CR up to a quarter of the level; effects in a form) |
| A picked option's own trigger | `"hook"` on an option of a `pick` (it runs only when that option is picked) |

More effect types (`"fx"`): `noCrit` (a Critical Hit on you is a normal hit), `critDice` (a weapon crit rolls the dice this many times), `critRange` with `"unarmed": true`, `unarmedDie` (`"1d10"`), `rerollOnes` (`"dtype": "fire"`: a spell's dice of that type that roll 1 are rolled again), `dieFloor` (`"label": "Hit Die"`: on Hit Dice rolled to heal), `dieMax`, `maxDie` (`"explode": "once"`, `"pierce": true`), `maxHealing` (`"atZero": true`), `healBonus`, `tempHpBonus`, `hdMax`, `potionMax`, `freeCunning` (`"value": "Poison", "types": ["poison"]`), `resistSpells`, `keepConcentration`, `attackers` (`"adv"` or `"dis"`), `d20Dice`, `acMin`.

The site's own code holds only the free SRD rules. Everything else about a class, subclass, feat or spell comes from its pack, so these fields on the entry itself cover what would otherwise need a site change:

| On | Write |
| --- | --- |
| A class or subclass | `"desc": "One line for the creator's card."` |
| A class or species | `"icon": "🧪"`: the emoji on its creator card. Without one, a class gets ✨ (it casts spells) or ⚔️, and a species 👤. |
| A class or subclass whose list is "every spell of the schools you chose" | `"spellSchools": { "count": { "1": 2, "3": 3 }, "also": ["Prestidigitation"] }` (how many schools by level, and cantrips any of them may take) |
| A subclass that casts as a one-third caster | `"caster": { "type": "third", "ability": "int", "list": "Wizard" }` |
| A spell that works on its caster (immunities, a Fly Speed, more attacks) | `"effect": { "who": "self", "turns": 100, "mods": { "immune": ["cold"], "flySpeed": 60, "fx": [{ "type": "attacks", "value": 2 }] } }` (`turns`: rounds, 10 a minute). It lands when the spell is cast, and also when the spell also forces a save (a cone it breathes on cast), once per casting |
| A spell that gives its caster Temporary HP | `"onCast": { "tempHp": "5", "up": 5, "note": "..." }` (`up`: more per slot level above the spell's) |
| A spell that brings a creature but names no stat block | `"summon": {}` (the player picks the creature; section 4 covers named ones) |

## 2. A mechanic: when something happens, do something

```json
"mechanics": {
  "emberBrand": {
    "onHit": [
      { "if":   { "melee": true },
        "cost": { "res": "Ember Brand", "once": "turn" },
        "do":   [ { "damage": "1d6+PB", "type": "fire" } ] }
    ]
  }
},
"feats": {
  "Ember Brand": { "cat": "origin", "text": "...", "uses": "pb", "recharge": "long", "hook": "emberBrand" }
}
```

- The mechanic has a name (`emberBrand`). A feature, feat, trait or chosen option switches it on for whoever has it with `"hook": "emberBrand"`. A button runs its `onUse` list with `"use": { "run": "emberBrand" }`.
- Under each **event** is a list of **steps**, run in order. A step is either one action, or `if` / `cost` / `do` / `else`: when everything in `if` is true and the `cost` can be paid, the cost is paid and `do` runs; otherwise `else` runs.

### Events

| Event | When |
| --- | --- |
| `onHit`, `onMiss` | your attack hits or misses |
| `onRoll` | any d20 Test of yours (attack, check, save, initiative, death) |
| `onFail` | a d20 Test of yours that failed |
| `onDamaged` | you take damage |
| `onDropToZero` | you would drop to 0 HP |
| `onInitiative`, `onTurnStart`, `onTurnEnd` | a fight starts, your turn starts or ends |
| `onRest` | a Short or Long Rest |
| `onCast` | you cast a spell (once its slot is paid) |
| `onFeature` | any feature's button was pressed, or its switch turned off |
| `onUse` | the feature's button is pressed |

### Conditions (`if`)

All of them must be true. `"any": [ {...}, {...} ]` needs one of several; `"not": {...}` turns one around.

| Condition | True when |
| --- | --- |
| `"melee": true`, `"ranged": true`, `"spell": true` | the kind of attack |
| `"crit": true`, `"natural": 19` | a Critical Hit; the d20 shows this or more |
| `"attack": true` | (onDamaged) the damage came from an attack |
| `"damageType": ["fire", "cold"]` | the damage coming in (or your weapon's) has one of these types |
| `"on": "Rage"`, `"off": "Rage"` | a switch is on or off |
| `"armed": true` | the feature's button was pressed to ready it (`"use": { "arm": true }`) |
| `"has": "Ki"` or `{ "res": "Ki", "n": 2 }` | that many uses are left |
| `"rest": "long"` | (onRest) the kind of rest |
| `"kind": ["save"]`, `"ability": ["wis"]`, `"skill": ["stealth"]` | (onRoll, onFail) what was rolled |
| `"missBy": 4` | (onFail) it failed by this much or less |
| `"hpBelow": "half"`, `"max"` or a number | your Hit Points are at or under it (`"max"`: you are missing any Hit Points) |
| `"targetType": ["undead", "fiend"]`, `"targetHas": "prone"`, `"selfHas": "poisoned"` | creature type; a condition on the target or on you (`selfHas` can be a list) |
| `"spellName": ["Fireball"]` | (onCast) one of these spells |
| `"flag": "marked"` or `{ "stacks": 3 }` | a value you set is on, or a counter is at least 3 |
| `"level": 11` | the feature's class level (character level for a feat) is at least this |
| `"inCombat": true` | enemies are up |
| `"weapon": "heavy"` | (onHit) the weapon has that property, or that word in its name (`"whip"`); a list means any one |
| `"bonusAttack": false` | (onHit) the hit is not a Bonus Action attack |
| `"slot": 1` | (onCast) cast with a slot of at least this level, so not a cantrip or a free cast |
| `"school": "Abjuration"` | (onCast) the spell's school; a list means any one |
| `"spellClass": "Wizard"` | (onCast) the class the spell is cast as |
| `"feature": "Rage"` | (onFeature) the feature or option that was used; a list means any one |
| `"ended": true` | (onFeature) its switch was turned off (`false`: it was used or turned on) |

### Costs (`cost`)

`"res": "Ember Brand"` spends a use of that feature or resource (`"SELF"`: the feature that names the mechanic) (`"n": 2` for more), `"reaction": true` takes your Reaction, `"once": "turn"` lets the step run once a turn. If a cost can't be paid the step doesn't run.

### Actions (`do`)

| Action | Does |
| --- | --- |
| `{ "damage": "1d6+PB", "type": "fire" }` | on a hit: added to the hit (dice doubled on a crit). Elsewhere: dealt to the target, or with `"to": "foes"` to every enemy |
| `{ "heal": "1d8" }`, `{ "tempHp": "LEVEL" }` | Hit Points or Temporary Hit Points for you |
| `{ "spend": "Ki" }`, `{ "restore": "Ki", "n": 1 }` | uses of a resource (`"n": "all"` restores all, or spends whatever is left) |
| `{ "save": "con", "dc": "wis", "fail": [...], "pass": [...] }` | the target saves (`"to": "self"`: you do). `dc`: a number, `"spell"`, `"weapon"`, an ability (8 + PB + that modifier), `"13+PB"`, or a sum with `DAMAGE` |
| `{ "condition": "prone" }` | on the target; `"to": "self"` on you; `"end": true` removes it |
| `{ "exhaustion": 1 }` | Exhaustion levels on you (`-1` takes one off, `"all"` all of them) |
| `{ "switch": "Rage", "on": false }` | turns a switch on or off |
| `{ "set": "marked", "to": true }`, `{ "add": "stacks", "n": 1, "max": 5 }` | your own values and counters, kept on the hero |
| `{ "say": "Text for the log." }` | a line in the log |
| `{ "reduce": "PB" }` or `"half"` | (onDamaged) less damage |
| `{ "bonus": "1d4" }`, `{ "reroll": true }`, `{ "minRoll": 10 }`, `{ "succeed": true }` | (onRoll, onFail) change the d20 Test. `"reroll": "higher"` keeps the better die |
| `{ "stayAt": 1 }` | (onDropToZero) stay up with this many Hit Points |

### Numbers

Anywhere a number goes you can write `3`, dice (`"2d6+3"`), or words: `PB`, `LEVEL`, `HALFUP`, `HALFDOWN`, `STR` to `CHA` (the modifier, at least 1), `HALFHP` (half your Hit Point maximum), `SLOT` (in onCast, the level of the slot spent), `$stacks` (one of your counters) and, in onDamaged, `DAMAGE`. Example: `"1d8+$stacks"`. A whole number can multiply (`"1+3*LEVEL"`), and dice can grow with level: `{ "3": "1d6", "5": "1d8", "11": "1d10" }`.

## 3. Sidekick-style rules

A class a creature can take levels in is a class with a `sidekick` rule. **Add sidekick** only appears when a loaded pack has one:

```json
"classes": {
  "Squire": { "sidekick": { "maxCR": "1/2", "speaks": true, "text": "A creature of CR 1/2 or lower that speaks a language." },
              "hitDie": 8, "saves": [], "asi": [4, 8, 12], "features": [ ... ] }
}
```

`maxCR` and `speaks` decide which creatures are offered; `"sidekick": true` allows any. Its features, choices, Ability Score Improvements (`asi`), skills and spell slots are the same fields a hero's class uses.

## 4. Creatures a spell or feature brings

List the creature under `monsters`, then tie it to the spell or feature under `summons`:

```json
"monsters": {
  "Ember Wisp": { "cr": "0", "ac": 12, "hp": 20, "size": "Small", "type": "Elemental",
    "abilities": { "str": 8, "dex": 16, "con": 12, "int": 6, "wis": 10, "cha": 8 },
    "summoned": { "ac": "11+SLOT", "hp": "20+5*(SLOT-2)", "multiattack": "SLOT/2", "toHit": "ATK", "dc": "DC",
                  "damage": { "Scorch": ["1d8+{2+SLOT}"] } },
    "actions": [{ "name": "Scorch", "kind": "ranged", "toHit": 5, "damage": [{ "dice": "1d8+4", "type": "fire" }], "text": "..." }] }
},
"summons": {
  "Summon Wisp": { "monster": ["Ember Wisp"] },
  "Wisp Bond":   { "feature": true, "monster": ["Ember Wisp"] }
}
```

- A **spell** named in `summons` (yours, another pack's or an SRD spell) opens its creatures when it is cast, and adds the creature at once when there is only one. A **feature** (`"feature": true`) gets a button in the Party list of whoever has it. Several names mean a choice (one entry per form: "Ember Wisp (Blue)", "Ember Wisp (Red)").
- On a feature's entry, `"choice": "Spirit Bond"` offers only the creatures whose type is the option picked for that feature (an option named "Dragon" keeps creatures of type Dragon), and `"slot": "LEVEL/2"` with `"level": "Warlock"` is the spell level its stat block is made at (half that class's level, at most 9).
- `summoned` is for a stat block that depends on its summoner. `ac`, `hp`, `multiattack`, `toHit` and `dc` are sums; under `damage`, each action gets its dice, one per damage part, with the sum in `{ }`. The words: `SLOT` (the spell slot's level), `ATK` and `DC` (the summoner's spell attack bonus and save DC), `MOD` (their spellcasting modifier), `PB`, and `LEVEL` (their level; with `"level": "Ranger"`, their level in that class). The plain numbers on the stat block are what it shows when nobody summoned it.
- The creature joins as a Companion: its own sheet, at its stat block, and it leaves with your Concentration when the spell needs it.

Enemies run from their stat block's text too: a trait that deals "an extra 7 (2d6) damage" is a tick on its attacks, a reaction that "adds 2 to its AC" (or his, her, their) is offered against a hit, and a reaction that cuts an attack's damage ("halves the damage that she takes from an attack", "reduces the damage it takes from an attack to 0", "reduce the damage by 11 (2d6+4)", "melee attack" for melee only) is used on your hit while its Reaction and its daily uses last. A Regeneration trait may say "regains 10 HP" or "10 Hit Points".

More enemy text the tracker reads:

- A trait that keeps it up with no save ("takes 7 damage or less that would reduce it to 0 HP, it is reduced to 1 HP instead", "drops to 1 HP instead") does so, once per its tag (`Recharge after a Short or Long Rest`, `Recharge after a Long Rest`, `1/Day`).
- An attack's `onHitSave` whose `onHit` text says "Failure: 10 (3d6) Poison damage. ... Success: Half damage." rolls that damage on the save (half on a success). Or give it as data: `"onHitSave": { "abil": "con", "dc": 11, "damage": { "dice": "3d6", "type": "poison" }, "half": true }`. Its `conditions` land on every failed save, so leave out ones that need more (dropping to 0 HP).
- "Advantage on Intelligence, Wisdom, and Charisma saves against magic" gives Advantage on those saves against your spells, like Magic Resistance.
- "Advantage on melee attack rolls against any creature that doesn't have all its HP" sets Advantage when its target is hurt.

## 5. Checking your pack

Load it under **Content packs**. Anything the checks found is listed there with the reason ("unknown condition "meele""), and the rest of the pack still loads. A pack can't replace SRD content or another pack's entries, so give yours their own names.

## 6. A pack with code (`pack.js`)

When the vocabulary above can't say what you need (a picker on every weapon, say), put a `.js` file beside the `.json`. `docs/example-code-pack/Rune Forge` is a complete one: a Rune picker on each weapon in the inventory, and the rune's damage on a hit.

```js
SRDEngine.content.code('rune-forge', {          // the id in your pack.json
  on: {
    itemControls(x) {
      if (!x.isWeapon) return [];
      const mine = x.itemData(x.item);
      return [{ label: 'Rune', value: mine.rune, options: ['Ember', 'Frost'], set(v) { mine.rune = v; } }];
    },
    hit(x) { if (x.item && x.itemData(x.item).rune === 'Ember') x.add('1d4', 'fire', 'Ember rune'); }
  }
});
```

The `.json` keeps all the content; the `.js` holds only code. Under `on` you name the moments of the site your code joins:

| Moment | Your code gets | What it can do |
|---|---|---|
| `hit` | `hero`, `weapon` (the attack), `item` (the inventory item the attack is named after, if any), `target`, `crit` | `x.add(dice, type, label)`: extra damage |
| `turnStart` | `hero` | `x.say(text)`: a line in the log |
| `rest` | `hero`, `kind` (`'short'` or `'long'`) | `x.say(text)` |
| `itemControls` | `hero`, `item`, `isWeapon` | return a list of `{ label, value, options, set(v) }`: a picker on that item (leave `options` out for a text box) |
| `status` | `hero` | return a list of short texts: shown as tags under the hero on the Play page (a ward's HP, dice you hold) |
| `spells` | `build`, `cls`, `sub`, `level` (that class's level), `cantrips`, `spells` (the names picked) | return `{ notes: [texts], problem: text }`: notes show on the creator's Spells step; a problem keeps it from going on (a class's own limits, such as spells per school) |

Rules that keep packs from stepping on each other:

- **Every pack's code runs.** At each moment the site calls every loaded pack's handler in turn. Your code adds its piece; it can't replace another pack's or the site's.
- **Your own storage.** `x.data` is your pack's storage on the hero and `x.itemData(item)` its storage on an item, both kept under your pack's id and saved with the hero. Keep your values there and two packs can both have a "rune" without mixing them up.
- **Clashes are shown, not hidden.** If two packs put a control with the same label on an item, both appear with their pack's name, and Content packs lists the clash.
- **A mistake doesn't break play.** If your code fails, that step is skipped and the error is listed under Content packs.

`hooks: { myHook: { onHit(h, ctx, parts) {...} } }` in the same `code(...)` call programs a trigger that a feature in your `.json` names with `"hook": "myHook"`, for what a `mechanics` entry can't express.

## Not covered yet

Asking the player before a mechanic spends something (use `"armed": true` with a ready button, or a switch, until then), mechanics on spells, items and monsters, effects that last a number of rounds on other creatures, and new steps in the character creator. More moments for code (a miss, damage taken, new pages) are added as packs need them.
