// =====================================================================
// INVENTORY: items. (Coins are plain fields saved under "currency".)
// Magic items from content packs (modules/) are recognised by name: they show their rarity,
// an "Attuned" box when they need Attunement, and a Use button for potions and items with charges.
// Their bonuses (AC, saves, resistances, weapon damage) are applied by the effects system (js/features-ui.js).
// =====================================================================

const MAX_ATTUNED = 3;
// A feature can raise the limit (Thief's Use Magic Device: 4).
const maxAttuned = () => (window.FX && FX.attuneMax) ? FX.attuneMax() : MAX_ATTUNED;
const itemDefOf = item => (window.FX && FX.itemDef) ? FX.itemDef(item) : null;

// Name suggestions for the "Item Name" box: every magic item from the loaded content packs
function fillItemNames() {
  const box = $('newItemName'); if (!box || !window.FX || !FX.itemList) return;
  let dl = document.getElementById('itemNames');
  if (!dl) { dl = document.createElement('datalist'); dl.id = 'itemNames'; document.body.appendChild(dl); box.setAttribute('list', 'itemNames'); }
  const names = FX.itemList().map(x => x.name).sort();
  if (dl.dataset.n === String(names.length)) return;
  dl.innerHTML = names.map(n => `<option value="${esc(n)}"></option>`).join(''); dl.dataset.n = String(names.length);
}

function addItem() {
  const name = $('newItemName').value.trim(); if (!name) return;
  const qty = parseInt($('newItemQty').value) || 1;
  const def = itemDefOf({ name });
  const existing = S.inventory.find(i => !i.fast && i.name.toLowerCase() === (def ? def.name : name).toLowerCase());   // not onto a Fast Crafting line (js/tools.js), which falls apart
  if (existing) existing.qty += qty;
  else {
    const it = { id: newId(), name: def ? def.name : name, qty };
    if (def) it.itemId = def.id;
    S.inventory.push(it);
    // a short line: the whole rule text (thousands of characters for an artifact) is on the item's card in the Inventory
    if (def) logMsg(`🎁 **${def.name}** (${def.rarity || 'magic item'}) added to the Inventory.${def.attune ? ' Needs Attunement: tick "Attuned" there.' : ''}${def.text ? ' Its rules are on its card: point at it in the Inventory.' : ''}`);
    if (def && def.type === 'weapon') addMagicWeapon(def);
  }
  $('newItemName').value = ''; $('newItemQty').value = '1';
  renderInventory(); saveData();
}

// A magic weapon also gets a row in the Weapons list, so its +N and extra damage apply to attacks.
function addMagicWeapon(def) {
  if (!window.FX || !FX.weaponRowFor) return;
  if (S.weapons.some(w => !w.placeholder && (w.itemId === def.id || w.name.toLowerCase().includes(def.name.toLowerCase())))) return;
  let row = FX.weaponRowFor(def);
  if (!row) {
    const base = prompt(`${def.name}: which kind of weapon is it? (for example Longsword, Greataxe, Longbow)`, '');
    if (!base) return;
    row = FX.weaponRowFor(def, base);
    if (!row) { logMsg(`⚠️ "${base}" isn't a weapon the app knows; add the ${def.name} row under Weapons yourself.`); return; }
  }
  S.weapons = S.weapons.filter(w => !w.placeholder);
  S.weapons.push(row);
  if (typeof renderWeapons === 'function') renderWeapons();
  logMsg(`⚔️ Added **${row.name}** to your weapons.`);
}

function updateItemQty(id, delta) {
  const item = S.inventory.find(i => i.id === id); if (!item) return;
  item.qty += delta;
  if (item.qty <= 0) { S.inventory = S.inventory.filter(i => i.id !== id); if (window.Equip) Equip.dropLine(id); }   // a weapon's row goes with it
  renderInventory(); saveData();
}

function setItemAttuned(id, on) {
  const item = S.inventory.find(i => i.id === id); if (!item) return;
  const count = S.inventory.filter(i => i.attuned && i !== item).length;
  if (on && count >= maxAttuned()) { logMsg(`⚠️ You can be attuned to at most ${maxAttuned()} magic items. End Attunement to another one first.`); renderInventory(); return; }
  item.attuned = !!on;
  logMsg(on ? `✨ Attuned to **${item.name}**.` : `💤 No longer attuned to **${item.name}**.`);
  renderInventory(); saveData();
}

function useInventoryItem(id) { if (window.FX && FX.useItem && FX.useItem(id)) renderInventory(); }

function removeItem(id) { S.inventory = S.inventory.filter(i => i.id !== id); if (window.Equip) Equip.dropLine(id); renderInventory(); saveData(); }
// A weapon carried without an Inventory line (added on the Character tab): its count, and taking it away
function updateWeaponQty(id, delta) {
  const w = S.weapons.find(x => x.id === id); if (!w) return;
  const n = (parseInt(w.qty) || 1) + delta;
  if (n <= 0) return removeWeapon(id);
  w.qty = n; if (typeof renderWeapons === 'function') renderWeapons(); renderInventory(); saveData();
}
let invQuery = '';
function filterInventory(q) { invQuery = String(q || ''); renderInventory(); const b = $('invSearch'); if (b) { b.focus(); b.setSelectionRange(b.value.length, b.value.length); } }

// One inventory: every carried line, with the weapon row that attacks with it, and the weapons added on the Character
// tab without a line. Searchable; each row shows its item card (effect, rarity, weight, value) on hover or keyboard focus.
function renderInventory() {
  fillItemNames();
  const eq = window.Equip ? Equip.ensure() : null;
  const panel = $('equipPanel'); if (panel && eq) { const h = Equip.panelHTML(); if (panel._html !== h || !panel.firstChild) { panel.innerHTML = h; panel._html = h; } }   // unchanged: keep the DOM (and a focused select)
  const attuned = S.inventory.filter(i => i.attuned).length;
  const head = S.inventory.some(i => { const d = itemDefOf(i); return d && d.attune; })
    ? `<div class="muted tiny" style="margin-bottom:4px;">Attuned: ${attuned}/${maxAttuned()}</div>` : '';
  const search = `<input type="search" id="invSearch" class="inv-search" placeholder="Search the inventory" value="${esc(invQuery)}" oninput="filterInventory(this.value)" aria-label="Search the inventory">`;
  const entries = S.inventory.map(item => ({ item, w: S.weapons.find(w => w.invId != null && String(w.invId) === String(item.id)) || null }))
    .concat(S.weapons.filter(w => w.invId == null || !S.inventory.some(i => String(i.id) === String(w.invId))).map(w => ({ item: null, w })));
  const q = invQuery.trim().toLowerCase();
  const shown = q ? entries.filter(x => ((x.item || x.w).name || '').toLowerCase().includes(q)) : entries;
  const rows = shown.map(({ item, w }) => {
    const name = (item || w).name, def = item ? itemDefOf(item) : null;
    const g = window.Gear && Gear.find ? Gear.find(name) : null;
    const qty = item ? item.qty : (parseInt(w.qty) || 1);
    const lb = item ? (window.Gear && Gear.lineLb ? Gear.lineLb(item) : null) : (g ? g.lb / (g.per || 1) * qty : null);
    const where = window.Equip ? invWhere(item, w) : '';
    const badge = def ? ` <span class="tiny muted" title="${esc(def.text || '')}">✨ ${esc(def.rarity || 'magic')}</span>` : '';
    const card = def && def.charges && item.charges == null ? (S.trackers || []).find(t => t.source === 'item' && t.name === def.name && t.max > 0) : null;   // its card counts them
    const charges = def && def.charges ? ` <span class="tiny muted" title="Charges left">${card ? card.max - card.used : item.charges === undefined || item.charges === null ? def.charges : item.charges}/${def.charges} charges</span>` : '';
    const pend = item && item.attunePending, attuneOn = item && (pend ? pend === 'on' : !!item.attuned);
    const attune = def && def.attune ? `<label class="tiny" title="Attunement takes a Short Rest focused on this item alone (SRD); ending it too">${window.Equip ? `<input type="checkbox" ${attuneOn ? 'checked' : ''} onchange="Equip.attune(${item.id}, this.checked)">` : `<input type="checkbox" ${item.attuned ? 'checked' : ''} onchange="setItemAttuned(${item.id}, this.checked)">`} Attuned${pend ? ` <span class="muted">(${pend === 'on' ? 'at' : 'ends at'} the next Short Rest)</span>` : ''}</label>` : '';
    const useBtn = def && (def.use || def.options) ? `<button class="mini-btn" title="${esc(def.text || '')}" onclick="useInventoryItem(${item.id})">${def.type === 'potion' ? 'Drink' : 'Use'}</button>` : '';
    const minus = item ? `updateItemQty(${item.id}, -1)` : `updateWeaponQty(${w.id}, -1)`, plus = item ? `updateItemQty(${item.id}, 1)` : `updateWeaponQty(${w.id}, 1)`;
    const del = item ? `removeItem(${item.id})` : `removeWeapon(${w.id})`;
    const icon = w ? (w.range === 'ranged' ? '🏹 ' : '⚔️ ') : '';
    return `
    <div class="tracker-item inv-row" tabindex="0" aria-label="${esc(name)}" data-card="${item ? 'i:' + item.id : 'w:' + w.id}">
      <span style="flex:2;">${icon}${esc(name)}${badge}${charges}${lb ? ` <span class="tiny muted gear-lb">${Gear.fmtLb(lb)}</span>` : ''}${where}</span>
      <div class="inline-group" style="flex:1; margin:0; justify-content:flex-end; flex-wrap:nowrap; gap:4px;">
        ${attune}${useBtn}
        <button class="mini-btn" onclick="${minus}" aria-label="One fewer ${esc(name)}">-</button>
        <span style="width:30px; text-align:center; flex:0 0 30px;">${qty}</span>
        <button class="mini-btn" onclick="${plus}" aria-label="One more ${esc(name)}">+</button>
        <button class="mini-btn ghost" onclick="${del}" aria-label="Remove ${esc(name)}">✕</button>
      </div>
    </div>`;
  }).join('');
  const box = $('inventoryList'); box.dataset.unified = '1';
  if (!box.dataset.cards) { box.dataset.cards = '1'; box.addEventListener('focusin', invShowCard); box.addEventListener('mouseover', invShowCard); }
  box.innerHTML = head + search + (rows || `<span class="muted">${q ? 'Nothing matches.' : 'No items yet.'}</span>`);
  if (typeof refreshSheet === 'function' && window.FX && FX.invalidate) { FX.invalidate(); try { refreshSheet(); } catch (e) {} }
}
// Where an item is: in a weapon set, worn (a Worn box), or in the backpack
function invWhere(item, w) {
  const e = S.equip; if (!e) return '';
  const tag = t => ` <span class="chip inv-where">${t}</span>`;
  if (w) {
    for (const [k, l] of Equip.SETS) { const s = e.sets[k]; if (String(s.main) === String(w.id)) return tag(`${l} set, main hand${e.active === k ? ' · in hand' : ''}`); if (String(s.off) === String(w.id)) return tag(`${l} set, off hand${e.active === k ? ' · in hand' : ''}`); }
    return /\bimprovised\b/i.test(w.name) ? tag('in hand') : tag('backpack');
  }
  for (const [k, l] of Equip.SETS) if (String(e.sets[k].off) === 'i:' + item.id) return tag(`${l} set, off hand${e.active === k ? ' · in hand' : ''}`);
  const kind = Equip.kindOf(item);
  // a worn item: a Worn box (SRD: one suit of armor, headwear, cloak, footwear, gloves, bracers at a time)
  if (kind && kind !== 'shield') { const lock = kind === 'armor' && S.combat && S.combat.active;
    return ` <label class="tiny inv-worn" title="${lock ? 'Armor takes minutes to put on or take off: not during a fight' : Equip.ONE[kind] ? `Only one ${Equip.ONE[kind]} is worn at a time` : 'Worn: its magic works'}"><input type="checkbox" ${item.worn !== false ? 'checked' : ''} ${lock ? 'disabled' : ''} onchange="Equip.setWorn(${item.id}, this.checked)"> Worn</label>`; }
  if (kind || Equip.isWeaponLine(item)) return tag('backpack');
  return '';
}
// The item card, made when a row is first hovered or focused (60 cards on every redraw cost more than the list)
function invShowCard(ev) {
  const row = ev.target.closest && ev.target.closest('.inv-row[data-card]'); if (!row || row.querySelector('.inv-card')) return;
  const [k, id] = [row.dataset.card.slice(0, 1), row.dataset.card.slice(2)];
  const item = k === 'i' ? S.inventory.find(i => String(i.id) === id) : null;
  const w = item ? S.weapons.find(x => x.invId != null && String(x.invId) === id) || null : S.weapons.find(x => String(x.id) === id);
  if (!item && !w) return;
  const name = (item || w).name, def = item ? itemDefOf(item) : null, g = window.Gear && Gear.find ? Gear.find(name) : null;
  const qty = item ? item.qty : (parseInt(w.qty) || 1);
  const lb = item ? (window.Gear && Gear.lineLb ? Gear.lineLb(item) : null) : (g ? g.lb / (g.per || 1) * qty : null);
  row.insertAdjacentHTML('beforeend', invCard(item, w, def, g, lb, qty));
}
// The item card: effect, rarity, weight and value (shown on hover or keyboard focus)
function invCard(item, w, def, g, lb, qty) {
  let effect = def && def.text ? def.text : '';
  if (!effect && w) { try { const p = FX.attackPreview(w, null); effect = `Weapon: ${fmtMod(p.toHit)} to hit, ${p.dmg}.`; } catch (e) { effect = `Weapon: ${w.dmgDice} ${w.dmgType}.`; } }
  if (!effect && item && window.Equip) { const k = Equip.kindOf(item); effect = k === 'shield' ? '+2 AC while held in the off hand.' : k === 'armor' ? 'Armor: worn in the Armor slot.' : k ? `Worn (${k}).` : ''; }
  const plus = /\+([1-3])\b/.exec((item || w).name);
  // a pack item whose book gives no rarity stays unrated (so treasure and Bastion rolls skip it), but it isn't mundane
  const rarity = def && def.rarity ? def.rarity : plus ? ['', 'uncommon', 'rare', 'very rare'][+plus[1]] : def ? 'not given' : 'mundane';
  const value = g && window.Gear && Gear.price ? `${Gear.price(g.cp / (g.per || 1))}${qty > 1 ? ' each' : ''}` : '—';
  const weight = lb != null && window.Gear ? Gear.fmtLb(lb) : '—';
  return `<div class="inv-card" role="tooltip" tabindex="0"><strong>${esc((item || w).name)}</strong>${effect ? `<div>${esc(effect)}</div>` : ''}<div class="tiny"><span>Rarity: ${esc(rarity)}</span> · <span>Weight: ${esc(weight)}</span> · <span>Value: ${esc(value)}</span></div></div>`;
}
