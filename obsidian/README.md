# D&D Character Tracker for Obsidian

The SoloDnDPlayer tracker in an Obsidian tab (desktop and mobile). It is the same page as the website, run inside a frame, with three changes made by `obsidian/frame.js`:

- **Saves go to the vault**: heroes, journal and Solo state live in the plugin's `data.json`, so they sync with the vault (Obsidian Sync, iCloud...). Content packs stay per device (IndexedDB), as on the website.
- **Exports become notes**: "Export day (Markdown)" and "Export whole journal" create a note in the export folder (default `D&D Tracker/`, see the plugin settings) and open it; party names are already `[[links]]`. Hero exports and campaign backups land there as `.json`. Existing files are never overwritten (`Day 1 1.md`).
- **Typed answers work on desktop**: Electron has no `prompt()`, so "I roll" mode's "type the total you rolled" boxes use an in-page dialog. On this branch the tracker (`tracker/app.js`) routes its 6 `prompt()` calls through `window.trackerAsk`; the website behaves exactly as before..

## Build and install

    npm run obsidian        # → obsidian/dist/main.js, manifest.json, styles.css

Copy the three `obsidian/dist/` files to `<vault>/.obsidian/plugins/dnd-character-tracker/`, then turn on **D&D Character Tracker** under Settings → Community plugins. Open it from the dice icon in the ribbon or the command "D&D Character Tracker: Open".

## Moving your current campaign over

On the website: Character page → **Back up campaign**. In Obsidian: Character page → **Import**, pick that file.

## Keeping it up to date

This branch is `main` plus the `obsidian/` folder and the small `prompt()` change. To pick up new mechanics: merge `main` into this branch, run `npm run obsidian`, and copy `obsidian/dist/` into the vault again.
