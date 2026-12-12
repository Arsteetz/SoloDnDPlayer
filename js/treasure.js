// =====================================================================
// TREASURE AFTER A FIGHT (gap analysis must-have 14, DMG chapter 7: random treasure).
// In free play, once a fight is over, the defeated foes can be searched: a 💰 Treasure button on the Play tab
// opens the choice the Dungeon Master would make.
//   Individual treasure   each defeated foe's own coins, by its Challenge Rating:
//                         CR 0-4: 3d6 GP · CR 5-10: 2d8 x 10 GP · CR 11-16: 2d10 x 10 PP · CR 17+: 2d8 x 100 PP
//   Treasure hoard        one hoard for the fight, by the strongest foe's Challenge Rating (the band can be changed):
//                         CR 0-4: 2d4 x 100 GP and 1d4-1 magic items · CR 5-10: 8d10 x 100 GP and 1d3
//                         CR 11-16: 8d8 x 10,000 GP and 1d4 · CR 17+: 6d10 x 10,000 GP and 1d6
//                         Each magic item's rarity is rolled on the Magic Item Rarities table for the party's level,
//                         then one item of that rarity is drawn from the magic items the app knows.
//   Nothing               beasts and the like carry nothing: the foes count as searched
// Coins go to the purse of the character on screen and magic items to that character's inventory, the way an item
// added by hand does. A foe is searched once. Foes of an Adventure campaign are left alone: the adventure has its
// own treasure.
//   Treasure.pending()   the defeated foes not yet searched       Treasure.open()   the choice
//   Treasure.individual() / hoard(band) / nothing()               Treasure.buttonHTML()
//   Theme                 a hoard's magic items follow a treasure theme (DMG 2024): Arcana (eldritch or esoteric items),
//                         Armaments (useful in battle), Implements (utility), Relics (religious origins or purposes), or
//                         Any: 1d4 per item picks the theme (1 Arcana, 2 Armaments, 3 Implements, 4 Relics). A monster's
//                         theme comes from its Monster Manual entry, so you pick it.
// Not followed: the DMG's own item table for each theme. The app sorts the items it knows into the four themes itself
// (holy, divine or undead-slaying items: Relics; other weapons, armor, shields, ammunition: Armaments; wands, staffs, rods, rings,
// scrolls and items that cast spells: Arcana; the rest: Implements), and draws one of the rolled rarity from the theme.
// =====================================================================
(function () {
  const T = window.Treasure = {};
  const BANDS = [{ max: 4, label: 'CR 0-4' }, { max: 10, label: 'CR 5-10' }, { max: 16, label: 'CR 11-16' }, { max: 99, label: 'CR 17+' }];
  const IND = [{ dice: '3d6', mult: 1, coin: 'gp' }, { dice: '2d8', mult: 10, coin: 'gp' }, { dice: '2d10', mult: 10, coin: 'pp' }, { dice: '2d8', mult: 100, coin: 'pp' }];
  const HOARD = [{ dice: '2d4', mult: 100, items: [4, -1] }, { dice: '8d10', mult: 100, items: [3, 0] }, { dice: '8d8', mult: 10000, items: [4, 0] }, { dice: '6d10', mult: 10000, items: [6, 0] }];
  // Magic Item Rarities (DMG page 218): d100 by the party's level. Levels 17-20 have no Common or Uncommon row.
  const RARITY = [
    { max: 4, rows: [[54, 'common'], [91, 'uncommon'], [100, 'rare']] },
    { max: 10, rows: [[30, 'common'], [81, 'uncommon'], [98, 'rare'], [100, 'very rare']] },
    { max: 16, rows: [[11, 'common'], [34, 'uncommon'], [70, 'rare'], [93, 'very rare'], [100, 'legendary']] },
    { max: 20, rows: [[20, 'rare'], [64, 'very rare'], [100, 'legendary']] }];
  const ORDER = ['common', 'uncommon', 'rare', 'very rare', 'legendary'];
  const crNum = s => { const m = /^(\d+)\/(\d+)$/.exec(String(s)); return m ? +m[1] / +m[2] : parseFloat(s) || 0; };
  const who = () => $('charName').value || 'You';
  const d = n => Math.floor(Math.random() * n) + 1;
  const def = e => { try { return window.Monsters && Monsters.def ? Monsters.def(e) : (e.monster ? SRDEngine.lookupMonster(e.monster) : null); } catch (x) { return null; } };
  const crOf = e => { const m = def(e); return crNum(m && m.cr !== undefined ? m.cr : e.cr); };
  const bandOf = cr => BANDS.findIndex(b => cr <= b.max);
  T.bandOf = bandOf; T.crOf = crOf;
  T.pending = () => (S.combat && S.combat.active ? [] : (S.enemies || []).filter(e => e.hp <= 0 && !e.looted && !e.campaign && !e.fled && !e.gone));
  const partyLevel = () => { try { return Math.max(charLevel(), ...P.members.filter(m => m.id !== P.activeId).map(m => clampLevel((m.data || {}).level))); } catch (x) { return charLevel(); } };
  T.partyLevel = partyLevel;

  const coinText = (n, c) => `${n.toLocaleString('en-US')} ${c.toUpperCase()}`;
  function addCoins(n, coin) { const el = $(`cur-${coin}`); if (!el) return; el.value = (parseInt(el.value) || 0) + n; }
  function rollCoins(row) { const r = rollDice(row.dice); return { n: r.total * row.mult, text: `${row.dice}${r.text.replace(/^[^[]*/, '')}${row.mult > 1 ? ` x ${row.mult.toLocaleString('en-US')}` : ''}` }; }
  const done = list => { list.forEach(e => { e.looted = true; }); saveData(); if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); };

  T.individual = () => {
    const list = T.pending(); if (!list.length) return false;
    const sum = {}; const lines = list.map(e => { const row = IND[bandOf(crOf(e))]; const c = rollCoins(row); sum[row.coin] = (sum[row.coin] || 0) + c.n; return `${e.name}: ${c.text} = ${coinText(c.n, row.coin)}`; });
    Object.entries(sum).forEach(([c, n]) => addCoins(n, c));
    logMsg(`💰 **Treasure** on the fallen (${lines.join('; ')}). **${Object.entries(sum).map(([c, n]) => coinText(n, c)).join(' and ')}** to ${whose(who())} purse.`);
    done(list); return true;
  };
  T.rarity = lvl => { const t = RARITY.find(x => (lvl || partyLevel()) <= x.max) || RARITY[RARITY.length - 1]; const r = d(100); return t.rows.find(x => r <= x[0])[1]; };
  // One magic item of that rarity (the next lower one when the app knows none)
  T.item = rarity => {
    const all = Object.values(SRDEngine.ITEMS || {});
    for (let k = ORDER.indexOf(rarity); k >= 0; k--) { const pool = all.filter(i => String(i.rarity || '').toLowerCase() === ORDER[k]); if (pool.length) return pool[d(pool.length) - 1]; }
    return null;
  };
  const THEMES = ['arcana', 'armaments', 'implements', 'relics'], THEME_LABEL = { arcana: 'Arcana', armaments: 'Armaments', implements: 'Implements', relics: 'Relics' };
  T.themeOf = it => {
    const t = String(it.type || '').toLowerCase(), x = `${it.name} ${it.text || ''}`;
    if (/\b(holy|divine|deity|god|gods|sacred|cleric|paladin|celestial|undead|fiends?|prayer|temple|radiant)\b/i.test(x)) return 'relics';
    if (/^(weapon|armor|shield|ammunition)$/.test(t)) return 'armaments';
    if (/^(wand|staff|rod|ring|scroll)$/.test(t) || /\bcasts?\b|\bspells?\b/i.test(x)) return 'arcana';
    return 'implements';
  };
  // one item of that rarity and theme (when the theme has none of that rarity: any item of the rarity, as T.item)
  T.themedItem = (rarity, theme) => {
    if (!THEMES.includes(theme)) return T.item(rarity);
    const pool = Object.values(SRDEngine.ITEMS || {}).filter(i => T.themeOf(i) === theme && String(i.rarity || '').toLowerCase() === rarity);
    return pool.length ? pool[d(pool.length) - 1] : T.item(rarity);
  };
  function give(it) {
    const have = S.inventory.find(i => i.itemId === it.id || String(i.name).toLowerCase() === it.name.toLowerCase());
    if (have) have.qty = (parseInt(have.qty) || 0) + 1;
    else { S.inventory.push({ id: newId(), name: it.name, qty: 1, itemId: it.id }); if (it.type === 'weapon' && typeof addMagicWeapon === 'function') addMagicWeapon(it); }
  }
  T.hoard = (band, theme) => {
    const list = T.pending(); if (!list.length) return false;
    const b = band === undefined || band === null || isNaN(band) ? bandOf(Math.max(...list.map(crOf))) : Math.max(0, Math.min(3, parseInt(band)));
    const row = HOARD[b], c = rollCoins(row); addCoins(c.n, 'gp');
    const n = Math.max(0, d(row.items[0]) + row.items[1]), lvl = partyLevel();
    const items = []; for (let k = 0; k < n; k++) { const th = THEMES.includes(theme) ? theme : THEMES[d(4) - 1]; const it = T.themedItem(T.rarity(lvl), th); if (it) { give(it); items.push(Object.assign({ theme: T.themeOf(it) }, it)); } }
    logMsg(`💰 **Treasure hoard** (${BANDS[b].label}): ${c.text} = **${coinText(c.n, 'gp')}** to ${whose(who())} purse.${n ? ` Magic items (${n}): ${items.map(i => `**${i.name}** (${i.rarity}, ${THEME_LABEL[i.theme]})`).join(', ')}, now in ${whose(who())} inventory.` : ' No magic item this time.'}`);
    if (typeof renderInventory === 'function') renderInventory();
    done(list); return true;
  };
  T.nothing = () => { const list = T.pending(); if (!list.length) return false; logMsg(`💰 Nothing of value on the fallen (${list.map(e => e.name).join(', ')}).`); done(list); return true; };

  T.open = () => {
    const list = T.pending(); if (!list.length) { logMsg('💰 No defeated foe left to search.'); return; }
    const top = bandOf(Math.max(...list.map(crOf)));
    const fmt = row => `${row.dice}${row.mult > 1 ? ` x ${row.mult.toLocaleString('en-US')}` : ''}`;
    openModal('Treasure', `<p class="muted">Defeated: ${list.map(e => `${esc(e.name)} (CR ${esc(String((def(e) || {}).cr !== undefined ? def(e).cr : '?'))})`).join(', ')}. You are the Dungeon Master here: pick what fits these foes.</p>
      <button class="modal-choice-btn" id="trInd"><strong>Individual treasure</strong><span>The coins each one carried: ${[...new Set(list.map(e => bandOf(crOf(e))))].sort().map(k => `${BANDS[k].label}: ${fmt(IND[k])} ${IND[k].coin.toUpperCase()}`).join(' · ')}</span></button>
      <button class="modal-choice-btn" id="trHoard"><strong>Treasure hoard</strong><span>A lair's or a leader's stash, once for the fight: coins and magic items.
        <select id="trBand" onclick="event.stopPropagation()">${BANDS.map((x, k) => `<option value="${k}"${k === top ? ' selected' : ''}>${x.label}: ${fmt(HOARD[k])} GP, ${HOARD[k].items[1] ? '1d4-1' : '1d' + HOARD[k].items[0]} magic items</option>`).join('')}</select>
        <select id="trTheme" onclick="event.stopPropagation()" title="The treasure theme (the monster's Monster Manual entry)"><option value="">Any theme (1d4 per item)</option>${THEMES.map(t => `<option value="${t}">${THEME_LABEL[t]}</option>`).join('')}</select></span></button>
      <button class="modal-choice-btn" id="trNone"><strong>Nothing</strong><span>Beasts and the like carry no treasure.</span></button>
      <button class="modal-skip" id="trLater">Later</button>`);
    $('trInd').onclick = () => { closeModal(); T.individual(); };
    $('trHoard').onclick = ev => { if (ev.target && ev.target.closest && ev.target.closest('select')) return; const b = parseInt($('trBand').value), th = $('trTheme').value; closeModal(); T.hoard(b, th); };
    $('trNone').onclick = () => { closeModal(); T.nothing(); };
    $('trLater').onclick = () => closeModal();
  };
  T.buttonHTML = () => { const n = T.pending().length; return n ? `<button class="action-btn" onclick="Treasure.open()" title="Search the ${n} defeated foe${n > 1 ? 's' : ''}: individual treasure or a hoard (DMG random treasure)"><span class="a-icon">💰</span><span class="a-name">Treasure</span></button>` : ''; };

  // The end of a fight: say that the fallen can be searched.
  const o = window.endCombat;
  if (typeof o === 'function') window.endCombat = function (...a) { const res = o.apply(this, a); try { const n = T.pending().length; if (n) { logMsg(`💰 ${n} defeated foe${n > 1 ? 's' : ''} can be searched: press **Treasure**.`); if (typeof renderPlay === 'function') renderPlay(); } } catch (e) {} return res; };
})();
