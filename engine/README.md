# SRD Game Engine

A rules engine for solo D&D, using the **System Reference Document 5.2.1** (2024 rules, CC-BY-4.0).
It has no screen of its own: it is plain JavaScript that the 📚 Adventure page (`../engine.html`),
the character sheet, or an LLM can all drive through the same action API.

**To try it:** double-click `SoloPlay/engine.html`. Add your character (from the character sheet in
the same browser) and some monsters, press **Start combat**, and use **🤖 Auto turn** on monster turns.

## Files

| File | What it is |
|---|---|
| `rng.js` | Seeded dice (`2d6+3`, `4d6kh3`, crits double dice). |
| `rules.js` | Pure SRD rules: conditions, advantage/disadvantage, saves, checks, damage resistance, concentration DC, encounter XP. |
| `monsters.js` | All 330 SRD monster stat blocks, generated from the SRD PDF. |
| `core.js` | Game state + the action API (`SRDEngine.createGame`). |
| `table.js`, `engine.css` | The 📚 Adventure page's game, log and JSON action console (`../engine.html`). Its fight table was removed in December 2026: fights are played on the sheet's 🎲 Play. |
| `dev/engine.test.js` | Tests. Run `node engine/dev/engine.test.js` from the SoloPlay folder (needs Node). |
| `dev/classes.test.js` | One test for every class feature and SRD subclass feature, levels 1-20 (247). Run `node engine/dev/classes.test.js`. Add `--json` for one line per feature. The private PHB pack has its own: `node modules/private/phb/classes.test.js` (188). |
| `dev/feature-harness.js` | What those tests are written with: a stand-in character with fixed dice (`host`), a real fight in the engine (`game`), and a check that every feature of a class or subclass has a test (`complete`). |
| `dev/parse_monsters.py` | Rebuilds `monsters.js` from the SRD PDF. |

Script order: `rng.js`, `rules.js`, `monsters.js`, `core.js`. They only define `window.SRDEngine`
and read no other globals, so they can load before or after the character sheet's scripts.

## Using it

```js
const game = SRDEngine.createGame({ seed: 'campaign-1' });           // or { state: savedJson }
game.dispatch({ type: 'addCharacter', character: SoloEngine.getState() });  // -> creature id "pc-1"
game.dispatch({ type: 'spawn', monster: 'goblin-warrior', count: 2 });     // "goblin-warrior-1", "-2"
game.dispatch({ type: 'damage', target: 'goblin-warrior-1', dice: '1d8', damageType: 'slashing' });
localStorage.setItem('x', JSON.stringify(game.getState()));          // save anywhere
```

- `dispatch(action)` returns `{ ok, events, error }`. Each event has a `type`, readable `text`, and data
  (`target`, `amount`, `success`...). **A failed action changes nothing** and `error` says why
  (for example which ids exist), so an LLM can correct itself.
- `getState()` is plain JSON, including the dice state. Same seed + same actions = same results.
  `game.undo()` steps back (last 50 actions in memory); `SRDEngine.undo(game)` also works after a reload by replaying (not when the history was trimmed or holds an action this engine no longer has).
  `game.toJSON()` saves without an extra copy; `game.view()` is the live state for drawing (read only).
- `summary()` gives a short text picture of the scene; `restrictions(id)` says what conditions block.
- `on(fn)` calls `fn(result, action)` after every successful action (for redrawing a screen).
- `SRDEngine.ACTIONS` describes every action and its fields; `SRDEngine.toolSchemas()` returns
  them as JSON-Schema tool definitions for LLM tool calling.
- `SRDEngine.findMonsters('dragon', { maxCR: 5 })`, `SRDEngine.MONSTERS[slug]`,
  `SRDEngine.monsterToEnemy(slug)` (the character sheet's enemy shape).

### Actions

`note, roll, lighting, underwater, spawn, addCharacter, syncCharacter, addCreature, updateCreature, remove, check, save, damage,
heal, tempHp, condition, exhaustion, effect, removeEffect, concentrate, endConcentration,
spendSlot, useResource, startCombat, endCombat, leaveFight, shortRest, setFlag, longRest`. See `ACTIONS` in `core.js` for each one's fields.

**Fights are played on the character sheet's 🎲 Play screen.** The engine's own turn-by-turn fight
(`attack, cast, monsterAction, move, standUp, escape, deathSave, stabilize, takeAction, setControl, autoTurn,
advance, nextTurn`, Auto turns and tactics policies) was moved out of `core.js` in December 2026 into
`engine/dev/fight.js`, which only the tests load (after `core.js`): they still prove class features, monster turns,
spells and adventure battles through an engine fight. No page loads it, so the JSON console answers
"Unknown action type" for those actions. A save that holds them in its history still loads; Undo after a reload
then stops instead of replaying it.

## Party (1 to 4 characters)

- `addCharacter` takes `control: "player"` (you pick its moves) or `"auto"` (the engine plays it);
  at most `SRDEngine.MAX_PARTY` (4) characters. With the test fight harness (`engine/dev/fight.js`) loaded:
  `setControl` switches mode at any time, and
- `advance` ends the current turn and plays every Auto creature (monsters and Auto characters)
  until a Player-mode character is up, or one side is down. `startCombat` with `runAuto: true` does the same at the start.
  With every character on Auto, a whole fight plays itself.
- Auto characters attack the most hurt enemy with their best weapon and roll their own death saves.
- `syncCharacter` refreshes a member from its sheet; `SRDEngine.characterPatch(creature)` gives
  `{hp, tempHp, conditions, exhaustion, deathSaves, hitDiceUsed, spellSlots}` to write back into a sheet.
- The Adventure tab's **+ My party** (and **↻ Party from sheet**) reads `localStorage.soloDndParty`
  (`{ version: 1, activeId, members: [{ id, control, data }] }`, written by the character sheet),
  or falls back to the single character in `soloDndSave`.

## Conditions are enforced

Conditions don't just change dice: the engine refuses moves a condition forbids and says why.
`SRDEngine.rules.restrictions(creature)` (works on engine creatures and on the sheet's
`{conditions: {name: true}}`) returns `{ blocked: {action, bonus, reaction, move, speak, attack, standUp}: reason,
speed, cantAttack: [ids], cantApproach: [ids], failsSight, failsHearing, autoFailSaves, notes }`.
`game.restrictions(id)` adds what's left of the turn (`movementLeft`, `attacksLeft`, used action/bonus/reaction).

- Incapacitated, Stunned, Paralyzed, Petrified, Unconscious: no actions, Bonus Actions, Reactions or speech; the turn is announced as lost.
- Grappled, Restrained, Paralyzed, Petrified, Unconscious: Speed 0 (no Move, Dash or standing up). `escape` breaks a grapple.
- A walking Speed of 0 is Speed 0 (no Move; Dodge gives nothing), unless the creature has a Fly Speed, which it then moves on. No Speed written: 30 ft. A hero from the sheet (`addCharacter`) follows the same rule: a Speed box of "0ft" is Speed 0 (it was 30 ft), "0ft, fly 40" flies 40 ft, "0ft, swim 60" swims underwater (`rules.sheetSpeed`).
- **Underwater** (`underwater {on?: true|false, ids?}`; no ids = everyone in the scene) sets `underwater` on creatures: there a creature with a walking Speed of 0 and a Swim Speed moves on its Swim Speed. Only Speed is covered (the sheet's fights have the weapon and Fire rules, `js/situations.js`); a creature that joins later is not marked.
- Prone: `move` crawls at double cost, `standUp` costs half Speed. Charmed: can't attack the charmer.
  Frightened: can't `move` toward the source. Blinded/Deafened: checks with `requiresSight`/`requiresHearing` fail.
  Petrified: immune to Poisoned. Hide on a success grants Invisible.
- Turn economy is enforced in combat: one action, one Bonus Action, one Reaction, movement budget.
  Extra Attack (Fighter 5/11/20, Barbarian/Monk/Paladin/Ranger 5) lets one Attack action make several attacks.
- Auto mode follows the same rules: it stands up from Prone first, never attacks its charmer, and loses its turn when Incapacitated.
- 2024 note: Stunned and Incapacitated creatures can still move; Initiative gets Disadvantage from Frightened/Poisoned.

## Rules it handles automatically

- d20 Tests with Advantage/Disadvantage from all 15 conditions, Dodge, Help, invisibility, prone
  (within 5 ft vs. ranged), cover (+2/+5 AC), long range, Exhaustion (-2 per level, death at 6).
- Attacks: natural 20 crits (dice doubled), natural 1 misses (bonuses to the roll are not spent on it; only a reroll or a "miss becomes a hit" feature such as Peerless Aim can save it), auto-crits on a hit from within 5 ft of a paralyzed/unconscious target (ranged attacks too)
- Spell attacks are attack rolls: a cast spell's attack and a feature's spell attack (`F.spellAttack`) both go through `onD20`, so a miss gets the same rerolls and bonuses as a weapon's. They carry `spell: true` in the roll's options, which weapon-only features check.
  targets within 5 ft, "extra damage with Advantage" riders, on-hit saves and conditions from stat blocks.
- Damage: Resistance, Vulnerability, Immunity, Temporary HP, concentration saves (DC 10 or half damage).
- Dropping to 0 HP: Unconscious + death saves for characters (nat 20 = 1 HP, nat 1 = two failures,
  damage at 0 HP = failure, massive damage = death); monsters die (Undead Fortitude included).
- Combat: Initiative order (ties by DEX bonus), rounds, action/bonus action/reaction/movement per turn,
  condition and effect timers, monster Recharge rolls, X/Day uses, Legendary Action uses, XP at the end.
- Rests: Short Rest Hit Dice healing, Long Rest full recovery and -1 Exhaustion.
- Campaign pieces: story flags (`setFlag`, saved with the game), allies on your side
  (`spawn` with `side: "party"`), and capture instead of kill (`nonlethal: true` on a melee attack).

Not yet: positions/grid and Opportunity Attacks, full spell list, class features beyond what the
character sheet tracks. Some stat-block riders (curses, swallowing, shape-changes) are shown as text
in the log for the DM to apply.

## Campaigns and modules (engine/module.js, engine/adventure.js)

**The campaign is always Free play** (December 2026, Andrew's call: the scripted campaign was removed). A **module pack**
(plain JSON, or a .js file that calls `SRDEngine.registerModule(pack)`) is a **scene pack**: a box of places, fights,
monsters and items to use in your own story, never a script. A pack holds structure and short summaries with page numbers,
never a book's text. Load a JSON pack with **⬆️ Module import** (in the 🎒 Scene packs box; it is kept in this browser), or
list a pack file in `modules/packs.js`.

What a pack's fields do now:
- Read: `id, title, version, start, levels`, `scenes [{id, chapter, location, title, summary, ref {page}, dmNotes,
  environment, tags, features, type ('event'), factions, boss, encounters [{id, title, creatures [{ref, count, name, npc,
  hp, fearless, notes, conditions, intention}], difficulty, hp, surprise, note, notes, tactics, fearless, waves, lair}],
  checks [{id, label, skill|ability|save, dc, group, minutes}], treasure [text | {text, gold, items}]}]` (a scene's
  `location`, else its `chapter`, groups it into a site), `bestiary`, and `items`, `npcs`, `factions`, `tables` for the
  tools that look them up (world.js items and tables, the NPC reaction, the Setting guide).
- Ignored (packs may still carry them; `validateModule` no longer checks them): `chapters` and their milestones, `quests`,
  `clues`, `choices`, exits' `when`/`enterIf`, `onEnter`, `autoEncounter`, `trigger`, `variants`, encounter `when`,
  `onDefeat`, `onAvoid`, `onCapture`, `roundEvents`, check `when`/`adv`/`dis`/`retryWhen`/`onSuccess`/`onFailure`, treasure
  `when`, `defeat`/`capture`, `carries`, `endWhen`, `leveling`, `routes`, `startLocation`, `navDC`, `map` and `circles` (map travel
  between locations was removed; `locations` only names sites now), and every condition string. Effects are plain: `damage, condition, journal, note,
  gold, hours` plus the ones world systems add (`E.EFFECTS`).

Actions: `loadModule` (starts Free play; a module id other than `sandbox` is refused with a pointer to scene packs),
`goTo`, `sceneCheck`, `startEncounter`, `avoidEncounter`, `endEncounter`, `takeTreasure`, `attitude`, `advanceTime`,
`journal`, `addScene` (a place made during play, saved in the game), `milestone`, `useScenePack`, `tidyUp`.

**Old saves** (`toFreePlay`, run when a game is created from a saved state): a campaign whose `module` is not `sandbox`
becomes Free play. `campaign.convertedFrom` keeps the module id (the bridge publishes it, so a linked sheet is not
relinked and its loot is not matched twice). The scene the party is in is copied into `extraScenes` under its own id
(`converted: true`, fights and checks keep their ids and results); `packSites[].from` that pointed at a module scene is
cleared; chapter milestones reached go to the front of `milestoneLog` (`from: 'chapter'`). The script's state
(`chapter, quests, clues, choices, milestones, chaptersDone, timers, triggered, archive, pendingTidy, moduleDone,
defeats, captured, gearTaken, leveling, prevScene, retries, version`), the flags (`state.flags`) and the action history
move to `campaign.legacy`; `historyTrimmed` grows by the history's length, so `SRDEngine.undo` does not replay a trimmed
history (the Adventure tab says nothing more can be undone).

### Scene packs and milestones (the solo way, README "Solo play flow")
- **`milestone {text, levelUp?}`**: the player says a milestone was reached. Kept in `campaign.milestoneLog` (`{id, text, day, hour, level, levelUp}`), written to the journal (kind `milestone`) and published to the sheet (engine/bridge.js, 9.), which logs it once as a ⭐ story line. `levelUp` raises the party to the level after its highest member's. Fires `milestone`. `game.context().milestoneLog` lists them.
- **`SRDEngine.scenePack(pack)`** reads a module as a box of content: `sites` (scenes sharing a `location`, or a chapter when they have none, two or more of them; with `boss`: the tagged boss scene, else one whose title or fight says boss, else the area with the most XP of foes) and `encounters` (every scene fight, with its foes; bestiary refs prefixed `<module>:`).
- **`startEncounter {pack, encounter}`** fights one of those wherever the party is: an improvised encounter (`adhoc.N`, with `packRef`) in the running campaign. Its foes, Hit Points, surprise, waves and lair actions come along; its `when`, `onDefeat`, defeat/capture rules and flags do not.
- **`useScenePack {module, site, go?}`** copies a site's areas into the campaign (`extraScenes`, ids `pack.<module>.<scene>`, chapter `pack:<module>:<site>`, `campaign.packSites`) with their summary, DM notes, features, `type`, `factions` and `npcs`, fights (with `npc` on their creatures), checks (no scripted results) and treasure (item ids from the module become their names). A check whose `onSuccess` gave gold or items adds a treasure line with `after: <check id>`: `takeTreasure` refuses it until that check succeeded, and the context marks it `available: false` until then. The merged index (`ixFor`) adds the NPCs of every module a pack area (or a converted place) came from, and gives an area saved before areas carried `npcs` its module scene's list (the save is not changed). Once per site. `soloNextArea {chapter: 'pack:<module>:<site>'}` then plays it the Dungeon Oracle way (random order, boss last); `goTo {scene: packSites[].from, force: true}` leaves. `game.context().packSites` lists them with each area's visited state.
`shortRest` / `longRest` without an actor rest the whole party and pass campaign time. With `actors` (a list of ids) only those members rest, together: the clock moves once, as for the whole party (a sheet rest by part of the party is sent this way, `engine/bridge.js`).
`game.context()` returns the scene packet for a screen or an LLM.

### Extension points (for solo play tools)
- `SRDEngine.registerCampaignSystem({ id, actions, handlers, on, context })`: own actions (also
  LLM tools), event hooks (`campaignStart, enterScene, leaveScene, time, rest, combatStart,
  combatEnd, encounterStart, encounterWon, encounterAvoided, check, flag, attitude, levelUp,
  captured, journal, sceneAdded, milestone`, or `*`; `quest, choice, clue, chapter, chapterEnd, moduleEnd` no longer fire), a saved data slot
  (`campaign.solo[id]`, or `state.solo[id]` with no campaign) and a `game.context().systems[id]` entry.
  Hooks run inside dispatch with a seeded `ctx.roll`, so undo, replay and saves stay exact.
- `game.setTacticsPolicy(fn)` or `SRDEngine.tacticsPolicy = fn` (used by the test fight harness's Auto turns): `fn(creature, ctx)` returns the
  actions for an Auto turn (or null for the default tactics). `ctx.intention` is the creature's
  `intention` field (set it with `updateCreature`).
- `SRDEngine.adventurePanels.push({ id, title, render(ctx, game) })` adds a box to the Adventure tab.
- `engine.html` loads `solo/solo.js` if it exists.

## World systems (engine/world.js)
Free play: `items`, `tables`, `factions` and `npcs` are looked up in every module the campaign uses (its scene packs and
`convertedFrom`). Optional pack fields:
`encounterTables` (id, title, terrain, ref {page}, dice, chance {dice, min} (the daily check, default 1d20 18+), rows
{min, max, result, note, effects, encounter {title, creatures [{ref, count, name}]}}; count may be dice, rolled when the
row comes up; `validateModule` warns about unknown monsters, duplicate ids and empty tables),
`items` (rarity, attune, charges, recharge, mods {acBonus, attackBonus, saveBonus, checkBonus},
use {text, heal, effects, consumable}), `factions` (id, name, start).
Actions: 🧭 Map travel: `travelDays {pack, table, days, autoRest}` (each day 8 h on the road, `travelDay` for the solo
tools, the table's check, then camp: a long rest and 16 h; a row with creatures pauses the trip and waits as
`world.roadFight`, started with `startEncounter {title, creatures}`), `continueTravel` (camps for the night owed, then
the days left), `stopTravel`, `rollEncounter {pack, table}` (one roll now, no check, no time), `dropRoadFight`;
`trip`, `gold`, `giveItem`, `equipItem` (attunement max 3), `useItem`, `dropItem`,
`rechargeItems`, `reputation`, `joinParty` (an NPC's stat block joins in Auto mode), `leaveParty`.
Effects: `treasure {coins:'4d6*10', unit, table, rolls, items}`, `giveItems`, `reputation`,
`joinParty`, `leaveParty`. Conditions: `"item:id"`,
`{faction, gte}`, `{gold: n}`. Events for solo tools: `travelDay {terrain, daysLeft}`, `trip`, `reputation`.
Map travel between a module's `locations` along its `routes` (`travel`, `fastTravel`, `setLocation`, the pinned map) was
removed in December 2026: only the scripted campaign could reach it. Old saves keep `world.location`/`journey`, unread.

Battles (module.js): encounters can have `waves [{round, creatures}]` and `lair {actions [{name, save, damage, condition,
targets}]}` (one at the top of each round); `roundEvents` are no longer run. Auto monsters use simple Legendary Actions
("makes one Rend attack") at the end of other creatures' turns. Checks can be `group` and contested (`vs {bonus, label}`).
Encounters show the 2024 budget rating for your party (`rating`); nothing is rescaled.

Not built yet (noted for review): range bands / positioning (P2 #20) and vehicles (P2 #22).
Both can be modeled today with scenes and effects; a dedicated system can follow.

## Changes after the chapter 1 playtest
(History. The scripted parts below (flags, conditions, choices, quests, chapters, defeat and capture rules, timers, archiving, module ends) were removed in December 2026; see "Campaigns and modules".)
- `leaveFight {id, why:'fled'|'surrendered'}`: the creature leaves the fight but stays in the game (a surrendered foe is a prisoner). An encounter is won when none of its foes is still fighting (dead, 0 HP, fled, surrendered or removed); combat then ends by itself. Encounter creatures can carry `npc` (flags `<npc>.captured`, `.fled`, `.defeated`; condition `"captured:<npc>"`) and an encounter can have `onCapture`.
- `cast`: spells with slots, action/bonus/reaction, one slotted spell per turn, spell DC/attack, saves, half damage, cantrip scaling, upcasting, healing, effects like Bless with concentration. Reads `SRDEngine.SPELLS` (engine/spells.js) when loaded.
- `syncCharacter` (Refresh from sheet) keeps current HP (`takeHp` to override), spent Hit Dice, slots and feature uses, and a higher campaign level.
- `stabilize`, `setAway` (split the party), `endEncounter`, `startEncounter {surprise}`; effects `endCombat`, `endEncounter`; choice `cost {gold, items}`; scene `variants [{when, summary}]`; pack `startHour`, `leveling`; capture `hours`, `effects`; tables `when`.
- Milestones are reached in order, one level at a time. Lost fights remember survivors and their HP. Scene checks get Help (Advantage) from a proficient party member.
- Long rests: not within 16 hours of the last one. Short rests don't spend Hit Dice at full HP. Effects can have `uses` (Guiding Bolt, Guidance). Bless counts on death saves. Unknown effect mods are refused. Party allies (NPCs) are knocked out at 0 HP instead of killed. XP lines are hidden in milestone campaigns. The party purse starts with the sheets' coins.

## Changes after the verification run
(History. The scripted parts below (flags, conditions, choices, quests, chapters, defeat and capture rules, timers, archiving, module ends) were removed in December 2026; see "Campaigns and modules".)
- **Total defeat rules.** `defeat` on an encounter, a scene, a chapter or the pack (the most specific wins): `{ id, type: 'capture'|'retreat'|'death', scene, hours, effects, text, when, once, back, beaten }`, a list of those (first whose `when` holds), or `false` (real death saves). Capture moves the party to `scene` (once per rule unless `once: false`); retreat wakes the party at 1 HP after `hours` (default 1) in `scene` or the scene it came from (`back: false` stays); `beaten: true` means someone else beat the foes (a rescue), otherwise the fights are marked `lost` and their survivors return hurt. Flags: `party.captured`, `party.defeated` (count). A finished or failed quest is never restarted by `startQuests`.
- **Fled and surrendered creatures** (`gone`) can't be attacked or targeted by spells or monster actions, aren't offered as targets, leave the scene when combat ends, and `startCombat` never includes them (or prisoners or Away members), even when their ids are passed.
- **Durations follow game time.** Anything with `turns` also ends when that much time has passed (a turn is 6 s, plus one round of slack), and concentration ends when the spell's duration (`duration` text, `durationMinutes` or `effect.turns`) runs out, so rests, travel, `advanceTime` and exploring end Bless and the like. A Long Rest ends concentration. Exploring passes time quietly: `goTo` without `hours` takes `exit.minutes` or pack `exploreMinutes` (default 10), a scene check `check.minutes` or pack `checkMinutes` (default 1).
- **Spells.** Damage parts can have `addMod`. `repeat: 'bonus'|'action'` leaves a reusable attack while concentrating (Spiritual Weapon, Flaming Sphere, Moonbeam, Call Lightning; removed when concentration ends). Spells with a cast time in minutes or hours can't be cast in combat and pass that time. `maxTargets`. Core fills in rules the spell data lacks (Spiritual Weapon, Prayer of Healing) until spells.js carries them.
- **Attack economy.** A top-level `attack` without `as` spends the Attack action on the attacker's own turn (Extra Attack counts) or its Reaction off-turn; `free: true` spends nothing. An attack can carry its own `as` (a spell weapon's Bonus Action).
- **Allies.** Any non-PC on the party's side drops to 0 HP knocked out and stable, unless `summoned` or `expendable`.
- **Effects** can carry `resist`, `immune` and `vuln` lists in `mods` (a potion of invulnerability: `resist: ['all']`). Module effect `creatureEffect {npc|name|side, label, mods, turns}` puts one on creatures in the scene (from a `roundEvents` entry, for example). Effect `settleEncounters [ids]` marks fights that won't happen any more as over.
- **Choices** with `inCombat: true` can be chosen during a fight (the siege's elves).
- **Milestones** count on their own: reaching a later one first levels the party up to it, one level at a time, and the earlier ones are still reached (with their `effects`) when the story gets there.
- **syncCharacter**: once the engine has rested a character since the last sync, the engine's used counts (feature uses, Hit Dice) win over the sheet's.

- **Sheet fights reach the campaign.** `engine/bridge.js` defines `SoloBridge.sheetCombatEnded(report)` (called by js/battle.js when a Battle-view fight ends; load bridge.js in index.html). Reports wait in localStorage `soloDndSheetFights`; engine.html applies them on open and live through the storage event with the `sheetCombatResult {report}` action: the encounter is the one under way, `report.encounter`, or the scene encounter whose creature kinds match; foes are matched by name, kind, then order (dead, fled, surrendered, HP), the party HP is copied, a fight left with foes standing is `lost` (survivors kept), and a total defeat goes through the defeat rules.

- **Simple trips** (`trip {miles, mode, to?, mph?, hoursPerDay?, passTime?}`, World panel "🚶 Trip"): distance plus a way of travelling (foot at three paces, horse, wagon, carriage, rowboat, keelboat, longship, galley, sailing ship, warship, airship; `pack.travelModes` adds more). Logs "Travelled N miles (mode): X days Y hours" to the journal and moves the clock (travel hours per day: 8 overland, 24 for crewed ships and airships). `SRDEngine.TRAVEL_MODES` lists the modes.

## Changes after run 3 (sheet and campaign in step)
- **engine/bridge.js** keeps the character sheet (index.html) and the campaign (engine.html) in step through localStorage, both ways. Campaign to sheet: after every campaign action `SoloBridge.publish(game)` writes `soloDndCampaignParty` (`rev`, each member's HP, temp HP, Hit Dice used, slot and feature uses, conditions, death saves, exhaustion, the purse and items, and a loot `ledger`). The sheet calls `SoloBridge.syncSheetParty(P)` on load and on the storage event; it sets `P.campaignRev`, `P.campaignSeq` and `P.campaignModule` and returns true when it changed something. Gold goes to the first member's coins and items to their holder's inventory (`campaign: uid`). Sheet to campaign: when `soloDndParty` changes, engine.html calls `SoloBridge.pullSheet(game)`: if the sheet has caught up (`P.campaignRev` is the published rev), members whose numbers differ are synced with `syncCharacter {takeHp, takeUses}` (the sheet's counts win), and a sheet rest (`P.lastRest = {kind, ids, at}`) becomes a campaign rest, so the clock moves. Nothing is pulled while either side is in combat.
- **Levels and slot identity in the bridge.** Each published member also carries `level`, `maxHp`, `charId`, `className` and `species`. `campaignToSheet` raises a sheet's `level` and `maxHp` when the campaign's level is higher and leaves `appliedLevel` at the old level, which is what makes js/campaignsync.js run the sheet's own level-up (`handleLevelChange`) for that member when it is on screen. When a level-up or ⚡ Sync Features finishes, the sheet sets `P.leveled[memberId] = time` and `pullSheet` syncs that member once (seen times are kept in `soloDndBridgeSeen.leveled`). `SRDEngine.sheetReplaced(creatureOrPublishedMember, sheetData)` says whether a slot holds a different character (both `charId`s known: they decide; otherwise the name and the class or species must differ). The sheet then takes nothing for that member, and `pullSheet` dispatches `syncCharacter {replace: true}`: only the slot's id, side, control, initiative, turn and away flag are kept. `syncCharacter` does the same on its own when the sheet JSON names another character. Publishes and saves from before this (no level, Max HP or ids) sync as before; a member without a `charId` takes the sheet's on its next sync.
- **Runs of publishing in the bridge.** `rev` and `seq` only mean something inside one run, so every published state also carries `epoch` (the run's id, made when `soloDndCampaignParty` is first written for a module) and `since`. A party that remembers another epoch (`P.campaignEpoch`), or a `campaignRev` above the published `rev`, was loaded from a file into a browser where the campaign started publishing afresh: `syncSheetParty` links it again from the campaign's state instead of waiting for `rev` to pass the old number, matches the loot item by item (`reconcileItems`: a row tagged with a uid the campaign uses for another item loses the tag and stays on the sheet, an item no sheet carries goes to its holder or the first member) and drops a `lastRest` from before the run. `pullSheet` takes nothing from a party of another epoch, and an empty sheet (no name, no `charId`) never replaces a campaign character. `applyLedger` skips an item a sheet already carries. engine/table.js `hook(game)` gives every game object the page makes (start-up, New, Undo, Import) the autosave and the publish; Undo and Import publish at once. (test: `tests/campaign-import.test.js`.)
- `syncCharacter {takeUses: true}`: the sheet's slot, Hit Dice and tracker counts, conditions, temp HP and death saves win. Back above 0 HP clears 0-HP Unconscious and death saves (also on a milestone level-up). Rests clear Prone.
- A stable creature at 0 HP wakes with 1 HP after 1d4 hours of game time.
- Sheet fights: foes the report no longer lists left the fight (fled), so a fight where foes fled is won; a report with `encounter` uses it; otherwise encounters whose creature names match win over kind-only matches. Applying a report no longer rolls initiative or plays NPC reactions (`startEncounter(..., {quiet})`). Scene `autoEncounter` no longer plays monster turns before you can act.
- Encounter creatures can carry `hp` (a wounded boss) and `fearless` (never flees or surrenders; constructs, undead and oozes are fearless anyway); `creature.fearless` is set for the sheet's AI. Encounters can have `onAllDead` (only when every foe died, not fled).
- Milestones can use `step: 1` (one level each, capped by the chapter's levels, in any order).
- Group checks: when the group fails, everyone who failed takes the failure damage. Per-member rests move the campaign clock. `shortRest` refuses a non-whole `hitDice`. "has already used their action" for characters.

## Setting document (engine/setting.js, engine/setting-ui.js)
A world guide that play writes as it goes, kept in the game state (`state.setting`, so it survives campaign restarts in the same game and works with no campaign). Module-agnostic: it reads the campaign events and the solo tools' results, never a book.
- **Entries** `{id, type, name, summary, details, secrets, tags, region, faction, role, attitude, status, standing, fields, notes [{day, text}], keys, aliases, source, firstDay, where, c, pinned, hidden, edited}`. Types: `place, npc, faction, lore, quest, item, creature`. Entries match by `keys` (`scene:<module>:<id>`, `npc:<module>:<id>`, `loc:…`, `quest:…`, `clue:…`, `faction:…`, solo threads), then by type and name or alias.
- **Timeline** `log [{day, hour, c, place, kind, text, minor}]`; oracle answers are `kind: 'oracle'` with `q`, `a`, `keywords`. `campaigns [{cid, module, title}]` lists the runs it came from (`c` indexes it).
- **Captured automatically:** enterScene (place, its NPCs, DM notes as `secrets`), sceneAdded, attitude, clue, quest, reputation, arrive (map region/terrain), trip, chapter, choice, encounterWon (creatures met, module NPCs defeated/captured/fled), encounterAvoided, capture/defeat, levelUp, and your `journal` lines (kind `npc/place/faction/lore/rumor/item` with "Name: what it is" also makes an entry). After every action it reads the solo state (`campaign.solo.solo`): oracle answers, generated NPCs, quests, villains, cities and rumours, dungeons, events and threads.
- **Your edits stick:** automatic updates fill empty fields and add notes; they never overwrite what you typed, except live fields (attitude, status, standing).
- **Actions** (also LLM tools): `settingEntry {entry}`, `settingRemove {id}`, `settingMerge {from, into}`, `settingEvent {text}`, `settingMeta {title, summary}`, `settingImport {doc, mode: merge|replace, world, next}`, `settingHarvest` (DM drawer results, sent by the page), `settingVisit {entry}` (go to a place; makes a scene if needed), `settingRandom {of, tag}`, `settingReset {title, next}`. `game.context().systems.setting` gives the title, counts, the current place, recent people and oracle facts.
- **Helpers:** `SRDEngine.setting.toMarkdown(doc, o)`, `toHTML(doc, o)` (stand-alone guide with contents, cross-links, timeline and oracle record; `o.minor` adds minor events, `o.secrets: false` leaves out DM notes, `o.oracle: false` the oracle record), `importDoc`, `stats`, `soloPending`.
- **The page:** the 📜 Setting tab on engine.html, and a small box on the Adventure tab. DM Mode drawer results (`soloDndSolo`) come in on open and live; results from before the setting started come in with "Pull them in". 
- **Worlds (settings library).** `doc.world` names the world a game's document belongs to: a ready-made world id or your own world's id. The page keeps one copy per world in `soloDndSettings` (`{key: {title, saved, entries, campaigns, world, pack, doc}}`, the last 30) and syncs the game's document into it after each save (`importDoc(lib, doc, 'sync')`: the game's fields win, keys/tags/aliases/notes are unioned, new timeline lines are appended, entry ids are kept). Starting a campaign with the 🌍 World picker imports the world's copy (`settingImport {mode: 'replace', world, next: true}`; `next` keeps the campaign that is ending out of the new world's campaign list).
- **Deleted stays deleted:** `settingRemove` and `settingMerge` leave a marker in `doc.removed` (`{type, name, keys}`); merge and sync drop matching entries, so a world shared by several games, or a newer pack version, doesn't bring them back. Adding the entry again by hand lifts the marker.
- **Ready-made worlds** come from the `settings` section of a content pack (format: `modules/PACKS.md`). `SRDEngine.setting.WORLDS`, `registerWorlds(section, pack)`, `unregisterWorlds(packId)`, `worldDoc(id)` (a world as a document: entries `source: 'setting'`, keys `world:<id>:<type>:<slug>`, history as `kind: 'history'` timeline lines), `worldOfModule(moduleId)` (the module's `setting` field, or a world that lists it in `modules`). Packs load before setting.js, so `engine/content.js` holds sections it doesn't know yet (`LATER`) and hands them over when a file calls `SRDEngine.content.section(name, {add, remove})`. Without content.js, a pack can push itself to `SRDEngine.settingPacks`.
- Tests: `node engine/dev/setting.test.js` and `node engine/dev/worlds.test.js`.


## Multiclassing (2024 rules, engine/features.js)
- **Data:** `d.classes = [{className, level, subClass}]`, the first entry the starting class. `d.className`, `d.subClass` and `d.level` stay filled (first class, its subclass, TOTAL level). `features.classesOf(d)` gives the list; a save with no `classes` (or one entry) is one class at `d.level`. Class levels always add up to the character level: missing levels go to the first class, extra ones come off the last.
- **derive(d)** keeps one `ctx` (total level, PB) for feats, species and items, and gives each class its own `{level: class level, pb, mods}`. Profile: `p.classes`, `p.multi`, `p.classLevel(cls)` (0 if none), `p.ctxOf(cls)`, `p.subs`, `p.casting` ([{cls, sub, type, ability}]), `p.slotInfo` ({casterLevel, slots, pact}). A class feature's entry carries its class's ctx as a hidden `e.ctx` (and its effects `x._ctx`, read by `p.val`) only when it differs from the character's, so a single-class profile is exactly what it was. `features.classLevelOf(p, cls)` = that class's level when multiclassed, else `p.level`; `features.ctxOfEntry(p, e)`.
- **Hooks** read the class level (Sneak Attack, Cunning Strike, Brutal Strike, Indomitable, Deflect Attacks, Relentless Rage, Divine/Primal Strike, Hunter's Mark, Sorcerous Restoration, Arcane Recovery, Dark One's Blessing...). `spellDCOf(h, cls)`, `dcOf(h, spec, wp, cls)` and `spellAttack({cls})` use that class's spellcasting ability (`spellAbilityOf(p, cls)`); one class uses the sheet's Spellcasting Ability as before.
- **No stacking:** `attacks` effects take the best (Extra Attack, Thirsting Blade), `acBase` the best Unarmored Defense; `core.creatureFromCharacter` takes the best class for `attacksPerAction`.
- **Slots:** `spellSlotsFor(classes)` → caster level = full-caster levels + ceil(Paladin/Ranger level / 2) + floor(Eldritch Knight/Arcane Trickster level / 3), read from `SLOT_TABLE`; Warlock gives `pact` from `PACT_TABLE` apart. One class alone keeps its own table.
- **Engine resources** (Bardic Inspiration, Channel Divinity...) scale and recharge by their class's level; sheet trackers by `sourceLevel(p, tracker.source, level)`.
- **Creature (core.js):** a multiclass creature has `classes` and `hitDice.pools` ([{die, max, used}], biggest die first; `E.hitDicePools(classes, by, used)`, read from the sheet's `hitDiceBy`/`hitDiceUsed`). A Short Rest spends the biggest die left, a Long Rest empties every pool, a sheet sync matches the pools to the new total. Slots keep `pact` (Pact slots among them) and a Short Rest gives those back. `rulesMaxHp` uses the first class's die at level 1, then each class's average. One class: no `classes`, no `pools`, as before.
- **Campaign levelUp (module.js):** the new levels go to the first class (via `classesOf`) until the sheet's level-up picks; Hit Dice pools and `attacksPerAction` (best class) follow.
- Test: `node engine/dev/multiclass.test.js` (single-class equivalence for every class/subclass at 1-20, Rogue 3/Fighter 2, Paladin 2/Sorcerer 3/Warlock 1, slot table, per-class DCs, non-stacking, creature Hit Dice pools, rests, rules HP, campaign level-up).

## Sight (2024 rules)
- **Sight (2024 rules).** `rules.canSee(viewer, target)` / `rules.sightBlocker`: a creature can't see another when it is Blinded, the other is Invisible (Hide sets Invisible), or the other is `obscured: "heavy"` or `"dark"`. Blindsight sees everything, Truesight or an effect with `seeInvisible` sees the Invisible, Darkvision sees in darkness (senses text on monsters and the sheet's `senses`, or effect mods `senseDarkvision`, `senseTruesight`, `senseBlindsight`). Attacks use "unseen attackers and targets" both ways: Advantage when the target can't see the attacker, Disadvantage when the attacker can't see the target. Spells whose text targets "a creature you can see" (Sacred Flame, Magic Missile, Healing Word, Hold Person...) are refused against a target the caster can't see; `needsSight` on a spell overrides the text test.
- **Lighting** (`lighting {level: bright|dim|dark|heavy, ids?}`; no ids = everyone in the scene) sets `obscured` on creatures. (engine.html has had no fight table since December 2026, so `lighting` and `underwater` are actions for the JSON console and the tool list.) Dim light gives Disadvantage on sight-based Perception checks.

## Long campaigns (several modules)
(History. The scripted parts below (flags, conditions, choices, quests, chapters, defeat and capture rules, timers, archiving, module ends) were removed in December 2026; see "Campaigns and modules".)
- **Flags** stay plain names while a module runs (`kella.captured`). `party.*` and names with a `:` are global.
- **`chapterEnd {module, chapter, next, carries}`** fires when a chapter completes, and **`moduleEnd {module, next, carries}`** when the module ends (the `endModule {carries?, next?}` action, or `pack.endWhen`). Both fire before anything is archived, so systems can summarise first.
- **Archiving:** at the module's end, every plain flag not matched by `pack.carries` (globs: `'conch.*'`) moves to `campaign.archive[module].flags` (still in the save, no longer checked). Carried flags are renamed `<module>:<name>` (`skt:zhents.allied`), so the next module reads them by that name and its own names can't clash. A chapter with `carries` archives early, keeping its carries plus later chapters' `needs`.
- **Tidy-up:** after a chapter or module end, the Adventure tab offers 💾 Export save, then 🧹 Tidy up (`tidyUp {log?, history?}`): fallen, fled and surrendered creatures that aren't on the party's side leave the table, and the log and action history are cut to 400 and 300 entries (`state.historyTrimmed` counts what was cut). It runs by itself at the next chapter end if skipped. A `tidy` event reports the counts. Journal, setting, quests, NPC records and the archive are kept.

## Changes after run 4 (the remaining items)
(History. The scripted parts below (flags, conditions, choices, quests, chapters, defeat and capture rules, timers, archiving, module ends) were removed in December 2026; see "Campaigns and modules".)
- **Scene treasure can be taken.** A `treasure` entry may be an object: `{ text, gold, items: [ids], when, lockedText }`. `gold` is a number of gp, or dice as a string (`'12d10'`) rolled once when it is taken. The Adventure tab shows a 💰 Take button (action `takeTreasure {index}`); it gives the gold and items once, and `when` can hold it back until a fight is over.
- **A capture can take the party's gear (reminder only).** A defeat rule may carry `gearTaken: 'where the weapons and packs went'`. The campaign records it (`campaign.gearTaken = { n, text }`), logs it, and `SoloBridge.publish` passes it on as `gear`; the character sheets then show a Disarmed chip on every character that the player clears by hand. Nothing is removed from the party.
- **Conditions in modules:** `fought:<encounter id>` is true once that fight has started, been won or lost. Choices use it to close an offer of talks after it has come to blows.
- **Encounter creatures** can carry `conditions: ['blinded']`, applied when the fight starts (on the sheet too). A choice effect `settleEncounters: [ids]` marks later waves as avoided.
- **Gold** the campaign spends comes out of the first sheet's coins, then the next member's, so purse and sheets agree.
- **A party file loaded mid-campaign takes the purse.** A party that was never linked to the running campaign (js/party.js sets `P.takePurse`) has its sheets' coins matched to the purse once (`SoloBridge.matchPurse`); a first link also matches loot item by item (`reconcileItems`) and drops a rest noted before the link. Sheets that are all empty do not link. A game without a campaign (New scene, Import or Undo to one) calls `SoloBridge.unpublish()`, which removes `soloDndCampaignParty` and `soloDndSheetFights`.
- **Lucky and Tactical Mind** for a player-run character are kept, with one log line saying the roll could have used them; the feature "Lucky" (or "Tactical Mind") switches automatic use on or off. Same pattern as Heroic Inspiration.
- **Setting document:** events go on the timeline and not into Places, a scene's `factions: [ids]` (from the pack's `factions` list) are added when the party meets them, notable found items are listed, rests are on the timeline, and foes that fled are no longer lore entries.
- **Adventure items on the sheet (`js/packitems.js`):** a pack item with a rarity, charges or a table is known to the character sheet, with its charges and a Use button that rolls the table.
- **Foe AI text** describes what the foe does (switches to melee with a hero in its face, moves up for a shot), and creatures marked `fearless` never get a "flees" intention. Weather lines use campaign days.
