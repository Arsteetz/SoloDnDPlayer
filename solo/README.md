# Solo play (oracle, events, monster minds, journal)

The solo-play systems from *The Solo Adventurer's Toolbox* 1 & 2 and *The Dungeon Oracle*,
built so they work with **any** campaign module, not just Storm King's Thunder.
The computer rolls and applies the results; you read them and decide.

| File | What it is |
|---|---|
| `solo.js` | The rules: `SRDEngine.createSolo()`, plus the engine plug-in (campaign system `solo`, monster tactics, Adventure-tab panel). No page code. |
| `tables-private.js` | **Private.** 106 tables and the oracles from the three books, for your own copy. Delete it (or leave it out) before you share the app: `solo.js` then uses its own generic tables. |
| `dm.js`, `dm.css` | The **DM Mode** drawer on the character sheet (`index.html`). Press **D** or the 🔮 DM button. |
| `dev/solo.test.js` | Tests: `node solo/dev/solo.test.js` from the SoloPlay folder. |

## DM Mode drawer (character sheet)

- **Oracle**: ask a yes/no question. Each likelihood button shows the chance of a Yes. Choose the
  Improved oracle (TSAT2, 7 answers), the Basic oracle (TSAT1), or the Alternate oracle (a natural 1
  or 20 interrupts) under ⚙️. "and/but" answers add two keywords. You can also let a skill
  check set the odds (TSAT2), roll keywords, ask "Do I notice anything?", or check NPC reactions
  (d20 + the NPC's mood + your Persuasion, Deception or Intimidation).
- **Events**: set where you are (wilderness and terrain, town, or dungeon). Then roll a random event,
  roll on the encounter table, start a new scene (the chaos roll may alter or interrupt it), or explore
  an area with the TSAT2 6d12 roll. The encounter builder picks SRD monsters for your party's
  level and the terrain. **Add to combat** puts them on the tracker and rolls how far away they are.
- **Monsters**: when combat starts, every monster rolls an intention (Flees, Curious, Territorial,
  Wants you alive…). Bosses get the boss bonus. With 🤖 *Computer plays monsters* on, each turn
  follows the **Toolbox AI**: the Random Monster AI with Menace, and the reaction table every other
  round. Monsters use Multiattack, may call reinforcements, and with *Morale* on they flee or
  surrender. Monsters that flee or surrender leave the fight and become threads. *Ask the oracle* is
  a lighter alternative. *Sheet default* goes back to random attacks.
  **The label and the turn agree:** a monster whose intention is *Flees* runs on its first turn,
  whichever round that is and whatever the tactics setting. When a monster attacks after all (a
  fearless one, a curious one that has seen enough, a "ranged harasser" with nothing to shoot, or an
  attack you roll for it on its turn), its label changes to *Attacks*.
- **Generators**: travel days (weather, fate, road encounters, unmarked settlements, camp and night
  disturbances), dungeons (room by room, with doors, stairs, secret doors and traps), caverns, city
  streets and district disturbances, taverns with rumours, NPCs, quests, villains, relics, skill
  challenges, boons, banes, items, and **any table** by name.
- **Journal**: a "Previously…" recap (it can be posted to the Adventure Log), threads (quests, NPCs,
  clues, places, villains, fled monsters) that you can pin or close, and the full journal with notes.
  You can also export or import it.

**🧭 Solo flow bar** (🎲 Play, under the adventure log; `js/soloflow.js`): the drawer's most used rolls without opening it.
🔮 Ask (question, odds, keywords, *Anything here?*), 🎬 Scene (new scene, event, explore, encounter) and 🎲 Act: nine everyday
checks for the character on screen against DC 10, 15 or 20, or 🔮 Oracle (the total sets the odds, TSAT2). It runs the drawer's
rules through `SoloDM.run(fn)`, so its results always go to the Adventure Log, even with *Write results to the Adventure Log* off.

Results with something to roll get buttons. That covers "DC 13 Athletics check", "2d6 fire damage",
"a hard encounter", "roll a boon" and similar. Checks and saves roll for the character on screen,
and damage goes to that character.

**One clock and one journal.** If a campaign is running on the Encounter Table, the drawer uses that
campaign's day, time and scene. Its Journal and Oracle tabs show the campaign's oracle answers and threads
(marked 📚) next to the sheet's own. The Adventure tab's solo box shows the sheet's latest rolls in return.
To keep them separate, turn off *Follow the Adventure campaign* under ⚙️.

**Closing a chapter** (Journal tab, 📖) folds the older journal into one "Story so far" entry. That entry lists
quests, people, places, the last oracle answers, your notes and finished threads. Finished threads move to an
archive. The drawer offers to download the full journal first. (The engine used to do this by itself when a scripted module
entered a new chapter; Free play has no chapters, so it is your call now.) A journal that reaches its cap is summarised the same way
instead of losing its oldest entries. On Andrew's chapter 1 playtest save, the solo slot went from 31 KB to 5 KB.

Settings (⚙️): which oracle to use, scene chaos, keywords on twists, fate rolls after a Long Rest,
whether results are written to the Adventure Log, and a **player view** that hides enemy HP.
Everything is saved in this browser under `soloDndSolo`.

## Engine and modules (engine.html, or any game made with `SRDEngine.createGame`)

`solo.js` registers a campaign system, so every module gets these actions (they are also LLM tools):

`askOracle {question, likelihood, oracle}`, `soloKeywords`, `soloTable {table}`, `soloEvent`,
`soloNpc`, `soloReaction`, `soloQuest`, `soloExplore {area}`, `soloTravel`, `soloEncounter {difficulty, env}`
(spawns the monsters), `soloNextArea` (Dungeon Oracle), `soloSettings {patch}`, `soloThread`.

It also hooks these events:
- **enterScene**: the solo tools learn the place and environment. With `dungeonOracle` on, the first
  visit changes a scene's features by keywords and may move monsters, as in the Dungeon Oracle.
  With `sceneEvents` on, every new scene gets a chaos check.
- **encounterStart / combatStart**: monsters get intentions before anyone acts. They are written straight onto the creatures, with no "updated" log line.
- **time**: jumps of a day or more (advanceTime 24, 48, 168…) get each day's weather and fate rolls.
- **rest** (long): fate rolls.
- **travelDay** (world.js 🧭 Map travel, each day on the road): weather, fate, and sometimes a road event. world.js
  makes the encounter checks on the scene pack's table.

**Dungeon Oracle** (`soloNextArea {chapter: 'pack:<module>:<site>'}`): plays a scene pack site unspoiled. It visits each unvisited scene
in random order, saves boss scenes for last, and says so when every area has been visited.

**Fleeing and surrendering**: a monster that flees or surrenders leaves the fight (the engine's `leaveFight`), so a fight
where every foe fled or gave up counts as won. A surrendered foe stays in the scene as a prisoner; an NPC foe is marked
`campaign.npcs[<npc id>].captured` or `.fled`. (Story flags such as `kella.captured` went with the scripted campaign.)

**Shove**: the Toolbox AI's "shove so an ally can strike" is a real 2024 Shove. The target makes a Strength or
Dexterity save against 8 + the monster's Str modifier + its proficiency bonus, and is knocked Prone on a failure.

**Monster tactics**: `SRDEngine.solo.policy` is set as `SRDEngine.tacticsPolicy` (unless something
else set one). Auto monsters then follow their intention and the Toolbox AI. Set
`soloSettings {patch:{tactics:'engine'}}` to switch it off.

The solo state is saved in the campaign (`campaign.solo.solo`), or in `state.solo.solo` without a
campaign, and it replays exactly with the game's seed.

## Notes and gaps

- Menace per hit is 20 ÷ total CR, as in TSAT2, but capped at 20 so a lone CR 1/4 monster doesn't
  go berserk after one hit.
- The TSAT1 wilderness encounter table has no row 10 (the book skips it), and the TSAT2 residential
  district table ends at 9. A roll that lands in a gap uses the row just below it.
- "Wants you alive" monsters say so in the log. The sheet still applies damage normally, so treat a
  drop to 0 HP from one as being knocked out.
