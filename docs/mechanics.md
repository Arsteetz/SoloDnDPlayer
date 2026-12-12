# Writing your own mechanics in a content pack

A content pack is one `.json` file. Besides classes, feats, species, spells and monsters, it can bring **mechanics**: rules of your own that the tracker runs when the pack is loaded. Nothing in the site changes; you only load the file (Character page, Party, **Content packs**).

A `.json` pack is data only. It never runs code, so a pack someone shares with you can't do anything but what is listed on this page. `docs/example-pack.json` is a complete pack you can copy.

## 1. What needs no mechanic

Most features are covered by fields the app already knows (see the top of `engine/features.js`):

| You want | Write on the feature |
| --- | --- |
| A number of uses | `"uses": 3` (or `"pb"`, `"wisMod"`, `{ "1": 2, "9": 3 }` by level) and `"recharge": "long"` or `"short"` |
| An always-on bonus | `"fx": [{ "type": "ac", "value": 1 }]` (types: `engine/features.js`, EFFECTS) |
| A switch (Rage) | `"toggle": { "fx": [...] }` |
| A button that heals, deals damage or forces a save | `"act": "bonus", "use": { "heal": "1d10+LEVEL" }` |
| Extra damage on a hit | `"rider": { "dice": "1d6", "type": "fire", "once": "turn" }` |
| A choice that grants things | `"choices": [{ "name": "Attacker", "fx": [...] }, ...]` (one) or `"pick": { "key": "Maneuvers", "count": 3 }` with `"options"` (several) |
| Spells it gives | `"spells": { "3": ["Bless"] }` |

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
| `"hpBelow": "half"` or a number | your Hit Points are at or under it |
| `"targetType": ["undead", "fiend"]`, `"targetHas": "prone"`, `"selfHas": "poisoned"` | creature type; a condition on the target or on you |
| `"flag": "marked"` or `{ "stacks": 3 }` | a value you set is on, or a counter is at least 3 |
| `"level": 11` | the feature's class level (character level for a feat) is at least this |
| `"inCombat": true` | enemies are up |

### Costs (`cost`)

`"res": "Ember Brand"` spends a use of that feature or resource (`"n": 2` for more), `"reaction": true` takes your Reaction, `"once": "turn"` lets the step run once a turn. If a cost can't be paid the step doesn't run.

### Actions (`do`)

| Action | Does |
| --- | --- |
| `{ "damage": "1d6+PB", "type": "fire" }` | on a hit: added to the hit (dice doubled on a crit). Elsewhere: dealt to the target, or with `"to": "foes"` to every enemy |
| `{ "heal": "1d8" }`, `{ "tempHp": "LEVEL" }` | Hit Points or Temporary Hit Points for you |
| `{ "spend": "Ki" }`, `{ "restore": "Ki", "n": 1 }` | uses of a resource (`"n": "all"` restores all) |
| `{ "save": "con", "dc": "wis", "fail": [...], "pass": [...] }` | the target saves. `dc`: a number, `"spell"`, `"weapon"` or an ability (8 + PB + that modifier) |
| `{ "condition": "prone" }` | on the target; `"to": "self"` on you; `"end": true` removes it |
| `{ "switch": "Rage", "on": false }` | turns a switch on or off |
| `{ "set": "marked", "to": true }`, `{ "add": "stacks", "n": 1, "max": 5 }` | your own values and counters, kept on the hero |
| `{ "say": "Text for the log." }` | a line in the log |
| `{ "reduce": "PB" }` or `"half"` | (onDamaged) less damage |
| `{ "bonus": "1d4" }`, `{ "reroll": true }`, `{ "minRoll": 10 }`, `{ "succeed": true }` | (onRoll, onFail) change the d20 Test. `"reroll": "higher"` keeps the better die |
| `{ "stayAt": 1 }` | (onDropToZero) stay up with this many Hit Points |

### Numbers

Anywhere a number goes you can write `3`, dice (`"2d6+3"`), or words: `PB`, `LEVEL`, `HALFUP`, `HALFDOWN`, `STR` to `CHA` (the modifier, at least 1), `$stacks` (one of your counters) and, in onDamaged, `DAMAGE`. Example: `"1d8+$stacks"`.

## 3. Sidekick-style rules

A class a creature can take levels in is a class with a `sidekick` rule. **Add sidekick** only appears when a loaded pack has one:

```json
"classes": {
  "Squire": { "sidekick": { "maxCR": "1/2", "speaks": true, "text": "A creature of CR 1/2 or lower that speaks a language." },
              "hitDie": 8, "saves": [], "asi": [4, 8, 12], "features": [ ... ] }
}
```

`maxCR` and `speaks` decide which creatures are offered; `"sidekick": true` allows any. Its features, choices, Ability Score Improvements (`asi`), skills and spell slots are the same fields a hero's class uses.

## 4. Checking your pack

Load it under **Content packs**. Anything the checks skipped is listed there with the reason ("unknown condition "meele""), and the rest of the pack still loads. A pack can't replace SRD content or another pack's entries, so give yours their own names.

## Not covered yet

Asking the player before a mechanic spends something (use `"armed": true` with a ready button, or a switch, until then), mechanics on spells, items and monsters, effects that last a number of rounds on other creatures, and new steps in the character creator. `.js` packs with code still load for the cases this vocabulary can't express.
