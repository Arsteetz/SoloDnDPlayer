// =====================================================================
// CONTENT PACK LIST: the pack files the app loads, in order, from the
// modules/ folder. Add a line for each new pack; a file that isn't there
// is skipped. Pack format: see engine/content.js and modules/PACKS.md.
// Packs from books you own go in modules/private/ (never share that folder).
// JSON packs can also be imported from the Rules Browser (📦 Content tab).
// =====================================================================
SRDEngine.content.load([
  'srd/items.js',                // SRD magic items (starter set)
  'private/phb/pack.js',         // Player's Handbook 2024: the feats, 36 subclasses and 12 backgrounds that aren't in the SRD
  'private/dmg/pack.js',         // Dungeon Master's Guide 2024: magic items
  'private/fr/pack.js',          // Forgotten Realms (the North): a ready-made world for the Setting tab
  'private/skt/pack.js',         // Storm King's Thunder, chapter 1: an adventure module (needs engine/module.js, loaded before engine/content.js)
  'private/tce/pack.js',         // Tasha's Cauldron of Everything: sidekick classes (Expert, Spellcaster, Warrior) for js/sidekick.js; plus pack tce-options: 2014 feats, spells, items
  'private/3p-svac-thaumaturge/pack.js', // The Thaumaturge (Sterling Vermin, 3rd party): class, 6 subclasses, 72 spells
  'private/3p-svac-zephyr/pack.js',      // Zephyr (Sterling Vermin, 3rd party): class and 9 subclasses (after the Thaumaturge: shares its spells)
  'private/3p-svac-baabaa/pack.js',      // Fantasy Folk: Baabaa (Sterling Vermin, 3rd party): species, feats, spells, 3 subclasses (after the two above)
  'private/3p-svac-magus/pack.js',       // Magus (Sterling Vermin, 3rd party): class, 6 subclasses, appendix spells (after the Thaumaturge: shares its spells)
  'private/3p-svac-dungeonborn/pack.js', // Fantasy Folk: Dungeonborn (Sterling Vermin, 3rd party): species, feats, spells, 2 subclasses
  'private/3p-svac-grimalkin/pack.js',   // Fantasy Folk: Grimalkin (Sterling Vermin, 3rd party): species, feats, spells, 2 subclasses (after the Magus: Coven Sworn)
  'private/3p-dmsw-issue30/pack.js',     // DM's Secret Weapon #30 (Will Earl, 3rd party): Death Caller Bard, spells, feats, items, 3 monsters
  'private/3p-gmsw-issue46/pack.js',     // GM's Secret Weapon #46 (Will Earl, 3rd party): Spiritfarer Cleric, spells, Eidolon Stones
  'private/3p-gs-subclasses/pack.js',    // Griffon's Saddlebag (3rd party, hand-made, not generator-built): Oath of the Moon, Path of Blood, Rancher; Dragon Domain (homebrew)
  'private/frhof/pack.js',               // Forgotten Realms: Heroes of Faerûn (2025): 8 subclasses, 34 feats, 18 backgrounds, 19 spells, 2 items
  'private/hotb/pack.js',               // Heroes of the Borderlands (2025): 11 monsters
  'private/abh/pack.js',                // Astarion's Book of Hungers (2025): 16 feats, 3 backgrounds, 5 monsters
  'private/nf/pack.js',                 // Netheril's Fall (2025): 6 monsters, 8 magic items
  'private/lfl/pack.js',                // Lorwyn: First Light (2025): 2 feats, 2 backgrounds, 2 items, 8 monsters
  'private/bariaur/pack.js',            // Bariaur (D&D Beyond Drops, Nov 2026): 1 species
  'private/aud/pack.js',                // Arcana Unleashed: Deadfall (2026): 6 monsters, 9 magic items
  'private/au/pack.js',                 // Arcana Unleashed (2026): 8 subclasses, 29 feats, 10 backgrounds, 33 spells, 66 items, 19 monsters
  'private/fraif/pack.js',              // Forgotten Realms: Adventures in Faerûn (2025): 40 monsters, 11 magic items
  'private/rhw/pack.js',                // Ravenloft: The Horrors Within (2026)
  'private/mm-2024/pack.js',            // Monster Manual (2024): the 173 non-SRD monsters
  // 2014-era content the 2024 books didn't replace (Dec 2026), converted to 2024 form; after the 2024 packs so those own shared names
  'private/mpmm/pack.js',               // 2014: Mordenkainen Presents: Monsters of the Multiverse: 260 monsters (2014 species left out)
  'private/bmt/pack.js',                // 2014: The Book of Many Things: 1 feat, 3 spells, 68 items, 35 monsters
  'private/ftd/pack.js',                // 2014: Fizban's Treasury of Dragons: 3 feats, 6 spells, 24 items, 79 monsters
  'private/bgg/pack.js',                // 2014: Bigby Presents: Glory of the Giants: 8 feats, 28 items, 72 monsters
  'private/xge/pack.js',                // 2014: Xanathar's Guide to Everything: 15 feats, 79 spells, 3 items
  'private/phb14/pack.js',              // 2014: Player's Handbook (2014): 3 feats
  'private/vgm/pack.js',                // 2014: Volo's Guide to Monsters: 2 items, 12 monsters
  'private/mtf/pack.js',                // 2014: Mordenkainen's Tome of Foes: 2 items, 1 monster
  'private/coa/pack.js',                // 2014: Chains of Asmodeus: 23 items, 52 monsters
  'private/wdmm/pack.js',               // 2014: Waterdeep: Dungeon of the Mad Mage: 16 items, 13 monsters
  'private/wdh/pack.js',                // 2014: Waterdeep: Dragon Heist: 11 items, 55 monsters
  'private/skt-content/pack.js',        // 2014: Storm King's Thunder: creatures and items: 16 items, 22 monsters
  'private/oota/pack.js',               // 2014: Out of the Abyss: 15 items, 26 monsters
  'private/toa/pack.js',                // 2014: Tomb of Annihilation: 19 items, 45 monsters
  'private/idrotf/pack.js',             // 2014: Icewind Dale: Rime of the Frostmaiden: 2 spells, 18 items, 52 monsters
  'private/pota/pack.js',               // 2014: Princes of the Apocalypse: 18 items, 38 monsters
  'private/pabtso/pack.js',             // 2014: Phandelver and Below: The Shattered Obelisk: 21 items, 38 monsters
  'private/bgdia/pack.js',              // 2014: Baldur's Gate: Descent into Avernus: 11 items, 31 monsters
  'private/cm/pack.js',                 // 2014: Candlekeep Mysteries: 9 items, 34 monsters
  'private/hotdq/pack.js',              // 2014: Hoard of the Dragon Queen: 5 items, 15 monsters
  'private/rot/pack.js',                // 2014: The Rise of Tiamat: 3 items, 9 monsters
  'private/lmop/pack.js',               // 2014: Lost Mine of Phandelver: 1 monster
  'private/dosi/pack.js',               // 2014: Dragons of Stormwreck Isle: 7 monsters
  'private/ek/pack.js',                 // 2014: Essentials Kit adventures: 3 items, 11 monsters
  'private/aitfr/pack.js',              // 2014: Adventures in the Forgotten Realms (DMs Guild adventures): 1 spell, 1 item, 11 monsters
  'private/rtg/pack.js'                 // 2014: Return to the Glory: 2 monsters
]);
