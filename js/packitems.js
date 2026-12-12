// =====================================================================
// ADVENTURE ITEMS ON THE SHEET
// ---------------------------------------------------------------------
// Magic items that an adventure pack hands out (pack.items in modules/, for
// example pixie dust) are added to the item list the sheet already uses
// (SRDEngine.ITEMS), so the Inventory shows their rarity, a Use button and
// their charges, like any SRD item. Plain supplies (rarity "mundane") and
// items the sheet already knows by name are left alone.
//   - Charges are kept on the inventory entry (item.charges). The last one
//     removes the item, which also takes it off the campaign's party items.
//   - use.effects.rollTable rolls on the pack's table and logs the result.
// =====================================================================
(function () {
  const E = window.SRDEngine; if (!E) return;
  const norm = n => String(n || '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
  function register() {
    E.ITEMS = E.ITEMS || {};
    const have = new Set(Object.values(E.ITEMS).map(x => norm(x.name)));
    let added = 0;
    Object.values(E.MODULES || {}).forEach(pack => (pack.items || []).forEach(it => {
      const rarity = String((it && it.rarity) || '').toLowerCase();
      if (!it || !it.id || !it.name || !rarity || rarity === 'mundane') return;
      const id = `${pack.id}:${it.id}`;
      if (E.ITEMS[id] || have.has(norm(it.name))) return;
      const u = it.use || null; const table = u && u.effects && u.effects.rollTable;
      const use = u || it.charges ? Object.assign({ text: (u && u.text) || it.text || '' }, u && u.heal ? { heal: u.heal } : {}, u && u.tempHp ? { tempHp: u.tempHp } : {}, u && u.consumable ? { consumable: true } : {}, table ? { rollTable: table } : {}) : null;
      E.ITEMS[id] = Object.assign({ id, name: it.name, rarity: it.rarity, type: it.type || (/^potion/i.test(it.name) ? 'potion' : 'wondrous'), text: (u && u.text) || it.text || '', pack: pack.title || pack.id, adventure: pack.id },
        it.attune ? { attune: true } : {}, it.charges ? { charges: it.charges } : {}, use ? { use } : {}, it.mods ? { mods: it.mods } : {});
      have.add(norm(it.name)); added++;
    }));
    return added;
  }
  const chargesLeft = (entry, def) => (entry.charges === undefined || entry.charges === null ? def.charges : entry.charges);
  // Use one charge of an adventure item (or just use it), and roll its table.
  function useAdventureItem(entry, def) {
    const who = ($('charName') && $('charName').value) || 'You';
    if (def.attune && !entry.attuned) { logMsg(`⚠️ **${def.name}** needs Attunement first (Attune in the Inventory, then a Short Rest).`); return false; }
    const left = def.charges ? chargesLeft(entry, def) : null;
    if (def.charges && left <= 0) { logMsg(`⚠️ **${def.name}** has no charges left.`); return false; }
    if (S.combat.active && window.Battle && Battle.myTurn && Battle.myTurn()) {
      const tu = Battle.turn();
      if (tu.action) { logMsg(`⚠️ ${who} ${verbFor(who, 'has')} already used the action this turn.`); return false; }
      tu.action = true;
    }
    if (def.charges) entry.charges = left - 1;
    logMsg(`✨ ${who} ${verbFor(who, 'uses')} **${def.name}**${def.charges ? ` (${entry.charges} of ${def.charges} charges left)` : ''}: ${def.use.text || def.text || ''}`);
    const pack = (E.MODULES || {})[def.adventure]; const t = def.use.rollTable && pack && (pack.tables || []).find(x => x.id === def.use.rollTable);
    if (t) {
      const sides = parseInt(String(t.dice || 'd100').replace(/^\d*d/i, '')) || 100;
      const v = 1 + Math.floor(Math.random() * sides);
      const row = (t.rows || []).find(r => v >= r.min && v <= r.max);
      logMsg(`🎲 ${t.title || t.id}: d${sides} = **${v}** → ${row ? row.result || row.text : 'no result'}`);
    }
    if (def.charges && entry.charges <= 0) { S.inventory = S.inventory.filter(i => i !== entry); logMsg(`*${def.name} is used up.*`); }
    if (window.FX && FX.invalidate) FX.invalidate();
    if (typeof renderInventory === 'function') renderInventory();
    if (window.Battle && Battle.render) Battle.render();
    saveData();
    return true;
  }
  if (window.FX && FX.useItem) {
    const use0 = FX.useItem;
    FX.useItem = id => {
      const entry = (S.inventory || []).find(i => String(i.id) === String(id)); const def = entry && FX.itemDef ? FX.itemDef(entry) : null;
      if (!def || !def.adventure || !def.use || !(def.charges || def.use.rollTable)) return use0(id);
      return useAdventureItem(entry, def);
    };
  }
  window.PackItems = { register, chargesLeft };
  register();
  // packs imported later (engine.html keeps them in this browser) and the first draw
  document.addEventListener('DOMContentLoaded', () => { if (register() && typeof renderInventory === 'function') { try { renderInventory(); } catch (e) {} } });
})();
