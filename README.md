# Character Tracker

A phone-first D&D character tracker. Open `index.html` (or the GitHub Pages site); no install or server needed. Everything saves in the browser.

## What it does
- **Sheet**: HP, temp HP and death saves, AC, abilities, saves, skills, conditions, feature uses, spell slots, notes, short and long rests.
- **Fight**: your attacks, an End Turn button, and enemy cards (SRD stat block with traits and actions, an HP bar, and a notes box for anything extra).
- **Log**: every roll and HP change.
- **Import / Export**: a JSON file. Save files from the old Solo Adventurer's Dashboard import too (see `saves/`).

## Character Creator
**New hero** (Sheet, under Party) walks through Species, Class and level, Background, Abilities (standard array, point buy, roll or manual, plus the background bonus and level-up improvements), Skills, feature choices (Fighting Style, Divine Order, lineages...), Equipment, Spells and Name. It fills the sheet: HP, AC from armor, saves, attacks from the weapons, feature uses, spell slots, spells and gear. **Level up** on a hero made this way asks only what the new level adds. Content is the SRD 5.2.1: 12 classes with one subclass each, 9 species, 4 backgrounds.

**Add sidekick** builds a companion from any SRD creature of Challenge Rating 1/2 or lower: its scores, AC, attacks, traits and skills, with Hit Points that grow per level. Sidekick class features come from a content pack (below); without one, add them under Edit.

The Party chips switch between heroes and sidekicks; each keeps its own sheet and situational features.

## Content packs
The site ships with the free SRD rules only. Packs in the format of `engine/content.js` (extra classes, subclasses, species, backgrounds, feats, spells, monsters, sidekick classes) are loaded from your own device: Sheet, Party, **Content packs**. They are kept in that browser only and never uploaded. Packs made from books you own must not be committed here, because the repo and its Pages site are public (`modules/private/` is git-ignored).

- On a computer: pick your `modules` folder, then **Save bundle** to get one file.
- On the phone: open Content packs and pick that bundle file.

`node tools/make-bundle.js <path to SoloPlay/modules>` builds the same bundle from the desktop app's pack files, trimmed to the parts the tracker reads (no items, settings or adventures) and checked for errors. Rebuild and re-pick it only when the packs themselves change; a site update keeps the packs already loaded. Content packs lists every loaded pack and any entry the checks skipped.

With a pack that brings sidekick classes loaded, **Add sidekick** offers them and adds their features, spell slots and spells.

## Dice mode (top right)
- **Auto roll**: the app rolls attacks, checks and damage, and takes the damage off the enemy you targeted.
- **I roll**: the app tells you which dice to roll. You tap Hit, Miss or Crit, then type in the damage you rolled, and it comes off the enemy.

## Situational features ("riders")
Feats like Charger depend on things the app can't see (did you move 10 ft?). Add them on the Sheet under **Situational features**. When an attack hits, each one that fits the weapon shows up with its question and its choices (Charger: +1d8 damage, or push 10 ft). Using a once-a-turn rider hides it until you tap **End turn**; rest-limited ones come back on a rest.

Ready-made: Charger, Sneak Attack, Great Weapon Master, Hunter's Mark, Divine Smite. Custom riders take a name, a question, melee/ranged/any, a limit, extra damage dice and/or a text effect. Dice can use `PB`, `LVL`, `HALFLVL` and `STR`..`CHA`.

## Code
- `tracker/logic.js`: rules helpers (dice, modifiers, riders, damage). `npm test` runs `tests/tracker.test.js` against it.
- `tracker/build.js`: the Character Creator's rules (choices in, sheet out) and sidekicks; `tests/build.test.js`.
- `tracker/creator.js`: the creator's screens.
- `tracker/packs.js`: loads content packs from the device (IndexedDB); `engine/content.js` checks and registers them.
- `tracker/app.js`, `tracker/app.css`: the page.
- `js/data.js`, `engine/features.js`, `engine/spells.js`: SRD species, backgrounds, classes, features, weapons and spells, kept from the old dashboard.
- `engine/monsters.js`: SRD 5.2.1 monsters (System Reference Document 5.2.1 by Wizards of the Coast, CC-BY-4.0).
