# Character Tracker

A phone-first D&D character tracker. Open `index.html` (or the GitHub Pages site); no install or server needed. Everything saves in the browser.

## What it does
- **Sheet**: HP, temp HP and death saves, AC, abilities, saves, skills, conditions, feature uses, spell slots, notes, short and long rests.
- **Fight**: your attacks, an End Turn button, and enemy cards (SRD stat block with traits and actions, an HP bar, and a notes box for anything extra).
- **Log**: every roll and HP change.
- **Import / Export**: a JSON file. Save files from the old Solo Adventurer's Dashboard import too (see `saves/`).

## Dice mode (top right)
- **Auto roll**: the app rolls attacks, checks and damage, and takes the damage off the enemy you targeted.
- **I roll**: the app tells you which dice to roll. You tap Hit, Miss or Crit, then type in the damage you rolled, and it comes off the enemy.

## Situational features ("riders")
Feats like Charger depend on things the app can't see (did you move 10 ft?). Add them on the Sheet under **Situational features**. When an attack hits, each one that fits the weapon shows up with its question and its choices (Charger: +1d8 damage, or push 10 ft). Using a once-a-turn rider hides it until you tap **End turn**; rest-limited ones come back on a rest.

Ready-made: Charger, Sneak Attack, Great Weapon Master, Hunter's Mark, Divine Smite. Custom riders take a name, a question, melee/ranged/any, a limit, extra damage dice and/or a text effect. Dice can use `PB`, `LVL`, `HALFLVL` and `STR`..`CHA`.

## Code
- `tracker/logic.js`: rules helpers (dice, modifiers, riders, damage). `npm test` runs `tests/tracker.test.js` against it.
- `tracker/app.js`, `tracker/app.css`: the page.
- `engine/monsters.js`: SRD 5.2.1 monsters (System Reference Document 5.2.1 by Wizards of the Coast, CC-BY-4.0).
