// =====================================================================
// ENGINE: WORLD SYSTEMS (load after module.js)
// Generic campaign pieces any module can use, all optional in a pack:
//   encounterTables [{ id, title, terrain, chance:{ dice:'1d20', min:18 }, dice:'d100',
//                      rows:[{ min, max, result, note, encounter:{ title, creatures:[{ ref, count, name }] }, effects }] }]
//              (count may be dice, '3d6+2', rolled when the row comes up)
//   items      [{ id, name, type, rarity, attune, charges, recharge:'1d6+1', mods:{acBonus, attackBonus,
//                 saveBonus, checkBonus}, use:{ text, heal, effects, consumable } }]
//   factions   [{ id, name, start }]
// Effects added: treasure {coins:'4d6*10', unit:'gp', table, rolls, items:[ids]}, gold n,
//   giveItems [ids], reputation {faction: +n}, joinParty {ref, name, id}, leaveParty id
// Map travel (📚 Adventure, 🧭 Map travel): pick a scene pack, one of its encounter tables and a number of days.
// Each day: 8 hours on the road, a 'travelDay' event for the solo tools (weather, fate), the table's encounter
// check, then camp (a long rest unless switched off). A fight pauses the trip until the player carries on.
// (Map travel between a module's locations and routes was removed in December 2026, with the scripted campaign.)
// =====================================================================
(function (root) {
  const E = root.SRDEngine;
  const R = E.rules;
  // Simple trips: miles per hour and hours of travel per day for each way of travelling.
  // Foot uses the 2024 paces; ships are SRD 5.2.1 vehicle speeds (a crewed ship sails day and
  // night); mounts and wagons are kept simple. A pack can add or change modes with pack.travelModes.
  const MODES = {
    foot: { name: 'On foot', mph: 3, perDay: 8 },
    'foot-fast': { name: 'On foot (fast pace)', mph: 4, perDay: 8 },
    'foot-slow': { name: 'On foot (slow pace)', mph: 2, perDay: 8 },
    horse: { name: 'Riding horse', mph: 4, perDay: 8 },
    wagon: { name: 'Cart or wagon', mph: 2, perDay: 8 },
    carriage: { name: 'Carriage', mph: 3, perDay: 8 },
    rowboat: { name: 'Rowboat', mph: 1.5, perDay: 8 },
    keelboat: { name: 'Keelboat', mph: 1, perDay: 24 },
    longship: { name: 'Longship', mph: 3, perDay: 24 },
    galley: { name: 'Galley', mph: 4, perDay: 24 },
    'sailing-ship': { name: 'Sailing ship', mph: 2, perDay: 24 },
    warship: { name: 'Warship', mph: 2.5, perDay: 24 },
    airship: { name: 'Airship', mph: 8, perDay: 24 }
  };
  E.TRAVEL_MODES = MODES;
  function modesOf(ctx) { const p = ctx && ctx.pack && ctx.pack(); return Object.assign({}, MODES, (p && p.travelModes) || {}); }
  function fmtTime(h) { const d = Math.floor(h / 24), r = Math.round((h - d * 24) * 10) / 10; return [d ? `${d} day${d === 1 ? '' : 's'}` : '', r ? `${r} hour${r === 1 ? '' : 's'}` : ''].filter(Boolean).join(' ') || 'no time'; }
  const by = list => Object.fromEntries((list || []).map(x => [x.id, x]));
  const W = c => { c.world = c.world || { gold: 0, items: [], factions: {}, road: null, nextUid: 1 }; return c.world; };
  const packOf = st => st.campaign && E.MODULES[st.campaign.module];
  // Free play: items, tables, factions and NPCs come from the modules it uses (scene packs, the module an old save played)
  const packsOf = st => { const c = st.campaign || {}; return [...new Set([c.module, c.convertedFrom].concat(Object.values(c.packSites || {}).map(x => x.module)))].map(id => id && E.MODULES[id]).filter(Boolean); };
  const fromPacks = (st, ...keys) => id => { for (const p of packsOf(st)) for (const k of keys) { const x = by(p[k])[id]; if (x) return x; } return null; };

  // ---------------- helpers ----------------
  function gainGold(ctx, n, why) {
    const w = W(ctx.campaign); w.gold = Math.max(0, Math.round((w.gold + n) * 100) / 100);
    ctx.emit('loot', `💰 ${n >= 0 ? '+' : ''}${n} gp${why ? ` (${why})` : ''}. Party purse: ${w.gold} gp.`, { gold: n });
  }
  function itemDef(ctx, id) { return fromPacks(ctx.state, 'items')(id) || (E.ITEMS || {})[id] || null; }
  function giveItem(ctx, id, holder) {
    const w = W(ctx.campaign); const def = itemDef(ctx, id) || { id, name: id };
    const it = { uid: 'i' + (w.nextUid++), id: def.id || id, name: def.name || id, holder: holder || null, attuned: false, charges: def.charges ?? null };
    w.items.push(it);
    ctx.emit('loot', `🎁 ${it.name}${def.rarity ? ` (${def.rarity}${def.attune ? ', requires attunement' : ''})` : ''} added to the party's gear.`, { item: it.id });
    ctx.journal(`Found: ${it.name}`, 'item');
    return it;
  }
  function itemOf(ctx, uidOrId) { const w = W(ctx.campaign); const it = w.items.find(i => i.uid === uidOrId) || w.items.find(i => i.id === uidOrId); if (!it) throw new Error(`The party has no item "${uidOrId}".`); return it; }
  function applyItemMods(ctx, it, on) {
    const def = itemDef(ctx, it.id) || {};
    if (!def.mods || !it.holder) return;
    const c = ctx.state.creatures[it.holder]; if (!c) return;
    const name = 'Item: ' + it.name;
    c.effects = c.effects.filter(e => e.name !== name);
    if (on) c.effects.push({ name, mods: Object.assign({ name }, def.mods), source: null, item: it.uid });
  }
  const modsActive = (def, it) => !def.attune || it.attuned;
  function rollCoins(ctx, expr, unit) {
    const [dice, mult] = String(expr).split('*');
    const r = ctx.roll(dice.trim());
    const total = r.total * (parseFloat(mult) || 1);
    const toGp = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 }[unit || 'gp'] || 1;
    ctx.emit('roll', `🎲 Coins: ${r.text}${mult ? ` × ${mult}` : ''} = ${total} ${unit || 'gp'}.`, { total });
    return total * toGp;
  }
  // ---------------- effects ----------------
  E.EFFECTS.treasure = (t, fx, ctx) => {
    const sys = sysFrom(ctx);
    [].concat(t).forEach(tr => {
      if (tr.coins) gainGold(sys, rollCoins(sys, tr.coins, tr.unit), ctx.source);
      if (tr.table) for (let i = 0; i < (tr.rolls || 1); i++) { const row = rollOn(sys, tr.table); if (row && row.item) giveItem(sys, row.item); }
      (tr.items || []).forEach(id => giveItem(sys, id));
    });
  };
  E.EFFECTS.giveItems = (ids, fx, ctx) => [].concat(ids).forEach(id => giveItem(sysFrom(ctx), id));
  E.EFFECTS.reputation = (rep, fx, ctx) => Object.entries(rep).forEach(([f, d]) => changeRep(sysFrom(ctx), f, d));
  E.EFFECTS.joinParty = (j, fx, ctx) => [].concat(j).forEach(x => joinParty(sysFrom(ctx), x));
  E.EFFECTS.leaveParty = (ids, fx, ctx) => [].concat(ids).forEach(id => leaveParty(sysFrom(ctx), id));
  // module.js announces a plain "gold" effect; this keeps the party purse in step
  E.EFFECTS.gold = (n, fx, ctx) => { const w = W(ctx.campaign); w.gold = Math.round((w.gold + n) * 100) / 100; };

  function sysFrom(ctx) { return { state: ctx.state, campaign: ctx.state.campaign, emit: ctx.emit, roll: e => ctx.roll(e), journal: ctx.journal, applyEffects: ctx.applyEffects, act: a => { ctx.api.validate(a); (ctx.H[a.type] || ctx.H.__system)(a); }, fire: ctx.fire }; }
  function rollOn(ctx, tableId) {
    const t = fromPacks(ctx.state, 'tables', 'encounterTables')(tableId);
    if (!t) throw new Error(`No table "${tableId}".`);
    const r = ctx.roll(t.dice || 'd100');
    const row = (t.rows || []).find(x => r.total >= x.min && r.total <= (x.max ?? x.min));
    ctx.emit('table', `🎲 ${t.title || tableId} (${t.dice || 'd100'}: ${r.total}): ${row ? row.result : 'nothing'}`, { table: tableId, roll: r.total });
    return row || null;
  }
  function changeRep(ctx, f, d) {
    const w = W(ctx.campaign); const def = fromPacks(ctx.state, 'factions')(f);
    w.factions[f] = (w.factions[f] ?? (def ? def.start || 0 : 0)) + d;
    ctx.emit('reputation', `🏳️ ${def ? def.name : f}: reputation ${d >= 0 ? '+' : ''}${d} (now ${w.factions[f]}).`, { faction: f, value: w.factions[f] });
    ctx.fire && ctx.fire('reputation', { faction: f, value: w.factions[f], delta: d });
  }
  function joinParty(ctx, x) {
    const npc = fromPacks(ctx.state, 'npcs')(x.npc);
    const ref = x.ref || (npc && npc.statblock);
    if (!ref) throw new Error('joinParty needs a ref (stat block) or an npc with a statblock.');
    const id = x.id || 'ally-' + (x.npc || String(ref).replace(/\W+/g, '-'));
    if (ctx.state.creatures[id]) return;
    ctx.act({ type: 'addCreature', creature: Object.assign(E.creatureFromMonster(ref, { name: x.name || (npc && npc.name), side: 'party' }), { id, control: 'auto', ally: true }) });
    ctx.journal(`${x.name || (npc && npc.name) || ref} joined the party.`, 'npc');
  }
  function leaveParty(ctx, id) {
    const c = ctx.state.creatures[id] || Object.values(ctx.state.creatures).find(x => x.id === 'ally-' + id);
    if (!c) return;
    ctx.act({ type: 'remove', id: c.id });
    ctx.journal(`${c.name} left the party.`, 'npc');
  }

  // ---------------- map travel: days on the road with a pack's encounter table ----------------
  function tryRest(ctx) { try { ctx.act({ type: 'longRest' }); return true; } catch (e) { ctx.emit('info', `No long rest tonight: ${e.message}`); return false; } }
  function bestAt(ctx, skill) { return Object.values(ctx.state.creatures).filter(c => c.kind === 'pc' && c.hp > 0).sort((a, b) => R.checkBonus(b, null, skill) - R.checkBonus(a, null, skill))[0]?.id; }
  function encTable(packId, tableId) {
    const p = E.MODULES[packId]; if (!p) throw new Error(`Scene pack "${packId}" isn't loaded.`);
    const t = (p.encounterTables || []).find(x => x.id === tableId);
    if (!t) throw new Error(`${p.title || p.id} has no encounter table "${tableId}".`);
    return t;
  }
  // One roll on the table: the result goes to the log and the journal; a row with creatures waits as the road fight.
  function rollEncounter(ctx, t) {
    const r = ctx.roll(t.dice || 'd100');
    const row = (t.rows || []).find(x => r.total >= x.min && r.total <= (x.max ?? x.min));
    ctx.emit('table', `🎲 ${t.title || t.id} (${t.dice || 'd100'}: ${r.total}): ${row ? row.result : 'nothing'}${row && row.note ? ` ${row.note}` : ''}`, { table: t.id, roll: r.total });
    if (!row) return false;
    ctx.journal(`${t.title || t.id}: ${row.result}`, 'encounter');
    if (row.effects) ctx.applyEffects(row.effects, t.title || t.id);
    const enc = row.encounter;
    const creatures = ((enc && enc.creatures) || []).map(cr => ({ ref: cr.ref, name: cr.name, count: typeof cr.count === 'string' ? ctx.roll(cr.count).total : (cr.count ?? 1) })).filter(cr => cr.count > 0);
    if (!creatures.length) return false;
    const fight = { title: (enc && enc.title) || row.result, creatures };
    W(ctx.campaign).roadFight = fight;
    ctx.emit('info', `⚔️ ${fight.title}: ${creatures.map(cr => `${cr.count}× ${cr.name || (E.lookupMonster(cr.ref) || {}).name || cr.ref}`).join(', ')}. Fight it from 🧭 Map travel, or ride on.`);
    return true;
  }
  function roadCamp(ctx, r) {
    // longRest already moved state.time 8 hours; the campaign clock catches up, then the rest of the night
    if (r.autoRest !== false && tryRest(ctx)) { ctx.fire('rest', { kind: 'long', hours: 8 }); ctx.campaign.hours += 8; ctx.advance(8); }
    else ctx.advance(16);
  }
  function roadDays(ctx) {
    const w = W(ctx.campaign); const r = w.road; if (!r) return;
    const t = encTable(r.pack, r.table);
    if (r.camp) { r.camp = false; roadCamp(ctx, r); }   // the night after a fight
    while (r.daysLeft > 0) {
      r.daysLeft--; r.day++;
      ctx.emit('travel', `🧭 Day ${r.day} of ${r.days} on the road (${t.title || t.id}).`, { day: r.day, days: r.days });
      ctx.advance(8);
      ctx.fire('travelDay', { terrain: t.terrain || null, daysLeft: r.daysLeft });
      const ch = t.chance || { dice: '1d20', min: 18 };
      const c = ctx.roll(ch.dice);
      const fight = c.total >= ch.min ? rollEncounter(ctx, t) : (ctx.emit('info', `🎲 Encounter check (${ch.dice}, ${ch.min}+ for an encounter): ${c.total}, a quiet day.`), false);
      if (fight && r.daysLeft) { r.camp = true; ctx.emit('info', `⏸️ The trip pauses for the encounter (${r.daysLeft} day${r.daysLeft === 1 ? '' : 's'} to go). Carry on from 🧭 Map travel.`); return; }
      if (r.daysLeft) { ctx.emit('info', '🌙 The party makes camp.'); roadCamp(ctx, r); }
    }
    w.road = null;
    ctx.emit('travel', `🏞️ ${r.days} day${r.days === 1 ? '' : 's'} on the road are over.`, { days: r.days });
    ctx.journal(`Travelled ${r.days} day${r.days === 1 ? '' : 's'} (${t.title || t.id}).`, 'place');
  }

  E.registerCampaignSystem({
    id: 'world',
    actions: {
      travelDays: { desc: 'Map travel: days on the road with one of a scene pack\'s encounter tables (an encounter check each day, camp and a long rest each night). A fight pauses the trip.', fields: { pack: ['string', true, 'Scene pack (module id)'], table: ['string', true, 'Encounter table id in that pack'], days: ['integer', true, 'Days on the road (1-60)'], autoRest: ['boolean', false, 'Long rest each night (default true)'] } },
      continueTravel: { desc: 'Map travel: carry on after an encounter (a fight not fought is left behind).', fields: {} },
      stopTravel: { desc: 'Map travel: end the trip where the party is.', fields: {} },
      rollEncounter: { desc: 'Roll once on a scene pack\'s encounter table, now (no encounter check, no time passes).', fields: { pack: ['string', true, 'Scene pack (module id)'], table: ['string', true, 'Encounter table id'] } },
      dropRoadFight: { desc: 'Map travel: leave the rolled fight unfought (avoided, talked down, ridden past).', fields: {} },
      trip: { desc: 'A simple trip: give the distance and how you travel (foot, horse, ship, airship...); the journal logs how long it took and the clock moves on.', fields: { miles: ['number', true, 'Distance in miles'], mode: ['string', true, 'foot, foot-fast, foot-slow, horse, wagon, carriage, rowboat, keelboat, longship, galley, sailing-ship, warship, airship (or a pack mode)'], to: ['string', false, 'Where to (free text, for the journal)'], mph: ['number', false, 'Your own speed in miles per hour (overrides the mode)'], hoursPerDay: ['number', false, 'Hours of travel a day (overrides the mode)'], passTime: ['boolean', false, 'Move the campaign clock (default true)'] } },
      gold: { desc: 'Add (or spend, with a negative amount) gold in the party purse.', fields: { amount: ['number', true, ''], why: ['string', false, ''] } },
      giveItem: { desc: 'Give the party an item (module item id or a free-text name).', fields: { item: ['string', true, ''], to: ['string', false, 'Creature id who carries it'] } },
      dropItem: { desc: 'Remove an item from the party (sold, used up, lost).', fields: { item: ['string', true, 'Item uid or id'] } },
      equipItem: { desc: 'Hand an item to a party member; attune to it (max 3 per creature) if it needs attunement.', fields: { item: ['string', true, 'Item uid or id'], to: ['string', true, 'Creature id'], attune: ['boolean', false, 'Default true if the item needs it'] } },
      useItem: { desc: 'Use an item: spend a charge, apply its effects (healing, etc.).', fields: { item: ['string', true, 'Item uid or id'], actor: ['string', false, ''], target: ['string', false, ''] } },
      rechargeItems: { desc: 'Recharge items at dawn (rolls each item\'s recharge dice).', fields: {} },
      reputation: { desc: 'Change reputation with a faction.', fields: { faction: ['string', true, ''], delta: ['integer', true, ''] } },
      joinParty: { desc: 'An NPC joins the party as an Auto-mode ally (uses its stat block).', fields: { npc: ['string', false, 'Module NPC id'], ref: ['string', false, 'Stat block (srd:... or module id)'], name: ['string', false, ''] } },
      leaveParty: { desc: 'An ally leaves the party.', fields: { id: ['string', true, 'Creature id'] } }
    },
    handlers: {
      trip(a, ctx) {
        const miles = Number(a.miles); if (!(miles > 0)) throw new Error('Give the distance in miles.');
        const modes = modesOf(ctx); const key = String(a.mode || 'foot').toLowerCase().replace(/[^a-z]+/g, '-');
        const m = modes[key] || Object.values(modes).find(x => x.name.toLowerCase() === String(a.mode).toLowerCase());
        if (!m && !a.mph) throw new Error(`Unknown way of travelling "${a.mode}". Known: ${Object.keys(modes).join(', ')} (or give mph).`);
        const mph = Number(a.mph) || m.mph; const perDay = Math.min(24, Number(a.hoursPerDay) || (m && m.perDay) || 8);
        const moving = miles / mph;
        // full travel days, then the rest of the last day; resting the other hours of each day
        const fullDays = Math.floor(moving / perDay - 1e-9); const total = fullDays * 24 + (moving - fullDays * perDay);
        const hours = Math.round(total * 10) / 10;
        const how = m ? m.name : `${mph} mph`;
        const text = `Travelled ${miles} miles${a.to ? ` to ${a.to}` : ''} (${how.toLowerCase()}): ${fmtTime(hours)}${perDay < 24 && moving > perDay ? ` (${Math.round(moving * 10) / 10} hours on the move, ${perDay} a day)` : ''}.`;
        ctx.emit('travel', `🧭 ${text}`, { miles, mode: key, hours });
        ctx.journal(text, 'place');
        if (a.passTime !== false) ctx.advance(hours);
        ctx.fire('trip', { miles, mode: key, hours, to: a.to || null });
      },
      travelDays(a, ctx) {
        if (!ctx.campaign) throw new Error('Start a campaign first.');
        if (ctx.state.combat.active) throw new Error("You can't travel during combat.");
        if (W(ctx.campaign).road) throw new Error('A trip is already under way: press Carry on or Stop first.');
        if (W(ctx.campaign).roadFight) throw new Error(`${W(ctx.campaign).roadFight.title} is waiting: Fight, Ambush or Avoid it first.`);   // Andrew, 2026-12-10
        const t = encTable(a.pack, a.table); const days = Math.floor(Number(a.days));
        if (!(days >= 1 && days <= 60)) throw new Error('Give 1 to 60 days.');
        const w = W(ctx.campaign); w.roadFight = null;
        w.road = { pack: a.pack, table: t.id, days, day: 0, daysLeft: days, autoRest: a.autoRest !== false };
        roadDays(ctx);
      },
      continueTravel(a, ctx) {
        const w = W(ctx.campaign); if (!w.road) throw new Error('No trip under way.');
        if (ctx.state.combat.active) throw new Error('Finish the fight first.');
        w.roadFight = null; roadDays(ctx);
      },
      stopTravel(a, ctx) { const w = W(ctx.campaign); if (!w.road) throw new Error('No trip under way.'); ctx.emit('travel', `🛑 The trip ends after ${w.road.day} of ${w.road.days} days.`); w.road = null; },
      rollEncounter(a, ctx) { if (!ctx.campaign) throw new Error('Start a campaign first.'); W(ctx.campaign).roadFight = null; rollEncounter(ctx, encTable(a.pack, a.table)); },
      dropRoadFight(a, ctx) { const w = W(ctx.campaign); if (w.roadFight) ctx.emit('info', `${w.roadFight.title}: left behind.`); w.roadFight = null; },
      gold(a, ctx) { if (!ctx.campaign) throw new Error('Start a campaign first.'); if (a.amount < 0 && W(ctx.campaign).gold + a.amount < 0) throw new Error(`Not enough gold (the party has ${W(ctx.campaign).gold} gp).`); gainGold(ctx, Number(a.amount), a.why); },
      giveItem(a, ctx) { const it = giveItem(ctx, a.item, a.to); if (a.to) { it.holder = a.to; const def = itemDef(ctx, it.id) || {}; if (!def.attune) applyItemMods(ctx, it, true); } },
      dropItem(a, ctx) { const it = itemOf(ctx, a.item); applyItemMods(ctx, it, false); const w = W(ctx.campaign); w.items = w.items.filter(i => i !== it); ctx.emit('loot', `${it.name} is gone from the party's gear.`, { item: it.id }); },
      equipItem(a, ctx) {
        const it = itemOf(ctx, a.item); const def = itemDef(ctx, it.id) || {}; const c = ctx.state.creatures[a.to];
        if (!c) throw new Error(`No creature "${a.to}".`);
        applyItemMods(ctx, it, false);
        it.holder = c.id; it.attuned = false;
        if (def.attune && a.attune !== false) {
          const n = W(ctx.campaign).items.filter(i => i.holder === c.id && i.attuned).length;
          if (n >= 3) throw new Error(`${c.name} is already attuned to 3 items. Unattune one first (equip it with attune:false).`);
          it.attuned = true;
          ctx.emit('loot', `${c.name} attunes to ${it.name} (a Short Rest) and now has ${n + 1}/3 attuned items.`, { item: it.id });
        } else ctx.emit('loot', `${c.name} now carries ${it.name}.`, { item: it.id });
        if (modsActive(def, it)) applyItemMods(ctx, it, true);
      },
      useItem(a, ctx) {
        const it = itemOf(ctx, a.item); const def = itemDef(ctx, it.id) || {}; const use = def.use || {};
        if (def.attune && !it.attuned) throw new Error(`${it.name} needs attunement first.`);
        if (it.charges !== null && it.charges !== undefined) { if (it.charges <= 0) throw new Error(`${it.name} has no charges left.`); it.charges -= 1; }
        const actor = a.actor || it.holder || bestAt(ctx, 'arcana');
        ctx.emit('item', `✨ ${(ctx.state.creatures[actor] || {}).name || 'The party'} uses ${it.name}.${use.text ? ' ' + use.text : ''}${it.charges !== null && it.charges !== undefined ? ` (${it.charges} charges left)` : ''}`, { item: it.id });
        if (use.heal) ctx.act({ type: 'heal', target: a.target || actor, dice: use.heal });
        if (use.effects) ctx.applyEffects(use.effects, it.name);
        if (use.consumable) { applyItemMods(ctx, it, false); W(ctx.campaign).items = W(ctx.campaign).items.filter(i => i !== it); }
      },
      rechargeItems(a, ctx) {
        W(ctx.campaign).items.forEach(it => { const def = itemDef(ctx, it.id) || {}; if (def.recharge && def.charges) { const n = ctx.roll(def.recharge).total; it.charges = Math.min(def.charges, (it.charges || 0) + n); ctx.emit('recharged', `${it.name} regains ${n} charges (${it.charges}/${def.charges}).`, { item: it.id }); } });
      },
      reputation(a, ctx) { changeRep(ctx, a.faction, a.delta); },
      joinParty(a, ctx) { joinParty(ctx, a); },
      leaveParty(a, ctx) { leaveParty(ctx, a.id); }
    },
    on: {
      // the rolled road fight is on the table once that encounter starts (🧭 Map travel's Fight hands it to startEncounter)
      encounterStart(d, ctx) {
        const w = ctx.campaign && ctx.campaign.world; const f = w && w.roadFight; if (!f) return;
        const e = (ctx.campaign.adhoc || {})[d.encounter];
        if (e && e.title === f.title && JSON.stringify(e.creatures) === JSON.stringify(f.creatures)) w.roadFight = null;
      },
      campaignStart(d, ctx) {
        // the party purse starts with the coins on the character sheets
        const toGp = { cp: 0.01, sp: 0.1, ep: 0.5, gp: 1, pp: 10 };
        const coins = Object.values(ctx.state.creatures).filter(c => c.kind === 'pc' && c.currency).reduce((sum, c) => sum + Object.entries(c.currency).reduce((x, [k, v]) => x + (parseFloat(v) || 0) * (toGp[k] || 0), 0), 0);
        if (coins) { W(ctx.campaign).gold = Math.round(coins * 100) / 100; ctx.emit('loot', `💰 Party purse: ${W(ctx.campaign).gold} gp (from the character sheets).`, { gold: W(ctx.campaign).gold }); }
      },
      rest(d, ctx) { if (d.kind === 'long' && ctx.campaign) W(ctx.campaign).items.forEach(it => { const def = itemDef(ctx, it.id) || {}; if (def.recharge && def.charges && it.charges < def.charges) { const n = ctx.roll(def.recharge).total; it.charges = Math.min(def.charges, it.charges + n); } }); }
    },
    context(ctx) {
      const c = ctx.campaign; if (!c) return null;
      const p = packOf(ctx.state); const w = W(c);
      return {
        modes: Object.entries(modesOf(ctx)).map(([id, x]) => ({ id, name: x.name, mph: x.mph, perDay: x.perDay })),
        road: w.road ? Object.assign({}, w.road) : null,
        roadFight: w.roadFight ? JSON.parse(JSON.stringify(w.roadFight)) : null,
        gold: w.gold,
        items: w.items.map(i => ({ uid: i.uid, id: i.id, name: i.name, holder: i.holder, attuned: i.attuned, charges: i.charges })),
        factions: Object.entries(w.factions).map(([id, v]) => ({ id, name: (by(p && p.factions)[id] || {}).name || id, reputation: v }))
      };
    }
  });
})(typeof window !== 'undefined' ? window : globalThis);
