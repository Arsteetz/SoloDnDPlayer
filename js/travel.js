// =====================================================================
// TRAVEL DETAIL (gap analysis nice-to-have, DMG 2024 chapter 2 "Journeys", pp. 38-40).
// The Adventure tab's 🧭 Map travel (engine/world.js travelDays) rolls the days, the daily encounter check on a scene
// pack's table, weather and camp. This is the party's side of a journey:
// the 🧭 Travel button among a character's buttons opens one window for the whole party.
//   Terrain       the Travel Terrain table: maximum pace, encounter distance (rolled by a button), Foraging,
//                 Navigation and Search DCs.
//   Foraging      each member you tick makes a Wisdom (Survival) check against the terrain's Foraging DC. A success
//                 finds 1d6 + Wisdom modifier pounds of food and, rolled again, gallons of water (per day), which go
//                 to the party's stores.
//   Navigation    one member's Wisdom (Survival) check against the Navigation DC (another member's Help gives
//                 Advantage; a Fast pace gives Disadvantage). A failure: the party goes off course, and the stage of
//                 the journey takes 1d6 × 10 percent longer.
//   A long day    hours past 8: at the end of each, every member makes a Constitution save, DC 10 + 1 per hour past 8,
//                 or gains 1 Exhaustion level.
//   Day's end     each living member eats 1 pound of food (the stores first, then a Ration from their own Inventory)
//                 and drinks 1 gallon of water (the stores, then half a gallon from each full Waterskin carried). Short
//                 of either, it is the ⚠️ Hazards day: less than half the water is Dehydration, less than half the food
//                 is Malnutrition, no food at all counts toward the fifth day. A full day's food and water lets a Long
//                 Rest remove that Exhaustion again. Curses & contagions get their dawn (js/afflictions.js),
//                 and supernatural gifts their day (js/gifts.js).
//   Marching order  front to back; the front member is the one a trap is sprung on by default (js/traps.js).
// Kept with the party (P.travel).
//   Travel.TERRAIN, Travel.state(), Travel.forage(ids), Travel.navigate(id, helped), Travel.longDay(hours),
//   Travel.endDay(), Travel.encounterDistance(), Travel.front(), Travel.open()
// =====================================================================
(function () {
  if (typeof P === 'undefined') return;
  const T = window.Travel = {};
  // Travel Terrain table (DMG 2024 p. 38)
  T.TERRAIN = {
    arctic: ['Arctic', 'Fast (with skis or similar)', '6d6', 20, 10, 10], coastal: ['Coastal', 'Normal', '2d10', 10, 5, 15], desert: ['Desert', 'Normal', '6d6', 20, 10, 10],
    forest: ['Forest', 'Normal', '2d8', 10, 15, 15], grassland: ['Grassland', 'Fast', '6d6', 15, 5, 15], hill: ['Hill', 'Normal', '2d10', 15, 10, 15],
    mountain: ['Mountain', 'Slow', '4d10', 20, 15, 20], swamp: ['Swamp', 'Slow', '2d8', 10, 15, 20], underdark: ['Underdark', 'Normal', '2d6', 20, 10, 20],
    urban: ['Urban', 'Normal', '2d6', 20, 15, 15], waterborne: ['Waterborne', 'The vessel\'s speed', '6d6', 15, 10, 15],
  };
  const TER = k => { const r = T.TERRAIN[k] || T.TERRAIN.forest; return { name: r[0], pace: r[1], dist: r[2], forage: r[3], nav: r[4], search: r[5] }; };
  T.state = () => { P.travel = P.travel || { terrain: 'forest', pace: 'normal', food: 0, water: 0, order: [] }; return P.travel; };
  const save = () => { if (typeof saveData === 'function') saveData(); };
  const alive = () => P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m)));      // summoned creatures don't eat (js/summons.js)
  const fmt = n => { const r = Math.round(n * 10) / 10; return String(r); };
  const inFight = () => S.combat && S.combat.active;
  const busy = () => inFight() ? 'not during a fight' : '';
  // run fn as each member (the sheet on screen is that member), then come back
  function asEach(ids, fn) {
    const start = P.activeId, out = [];
    ids.forEach(id => { const m = memberById(id); if (!m || (typeof memberDead === 'function' && memberDead(m))) return; if (P.activeId !== id) switchMember(id, true); out.push(fn(m)); });
    if (P.activeId !== start) switchMember(start, true);
    return out;
  }
  const name = () => $('charName').value || 'You';
  // a Wisdom (Survival) check of the member on screen, with named Advantage / Disadvantage (as js/character.js quickRoll)
  function survival(advWhy, disWhy) {
    const reasons = advSources('check_wis').concat(window.FX ? FX.advExtra('skill_survival') : []); if (advWhy) reasons.push(advWhy);
    const dis = (window.FX ? FX.disFor('skill_survival') : []).concat(disWhy ? [disWhy] : []);
    const bonus = skillTotal('survival').total;
    const r = d20Test('check', 'wis', { adv: reasons.length > 0, reasons: [...new Set(reasons)], dis: dis.length ? dis.join(', ') : false });
    const ex = r.extra && r.extra.total ? r.extra : null; let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
    const fx = window.FX && !r.autoFail ? FX.adjustD20('check', r, total, { ability: 'wis', proficient: !!(S.skills || {}).survival }) : null;
    if (fx) { total = fx.total; r.notes.push(fx.note); }
    logMsg(r.autoFail ? `🎲 **Survival Check**: **automatic FAIL**` : `🎲 **Survival Check**: d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**${r.roll === 20 ? '  ✨ natural 20' : r.roll === 1 ? '  💀 natural 1' : ''}` + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
    return r.autoFail ? -99 : total;
  }

  // ---------- marching order ----------
  T.order = () => { const st = T.state(), ids = P.members.map(m => m.id); const o = (st.order || []).filter(id => ids.includes(id)); ids.forEach(id => { if (!o.includes(id)) o.push(id); }); st.order = o; return o; };
  T.front = () => { const o = T.order().map(id => memberById(id)).filter(m => m && !(typeof memberDead === 'function' && memberDead(m))); return o.length ? o[0].id : P.activeId; };
  T.move = (id, d) => { const o = T.order(), i = o.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save(); };

  // ---------- checks ----------
  T.encounterDistance = () => { const t = TER(T.state().terrain), r = rollDice(t.dist); logMsg(`👁️ Encounter distance (${t.name}): ${r.text} × 10 = **${r.total * 10} feet**.`); return r.total * 10; };
  T.forage = ids => {
    if (busy()) { logMsg(`🚫 Foraging: ${busy()}.`); return null; }
    const st = T.state(), t = TER(st.terrain); let food = 0, water = 0;
    asEach(ids && ids.length ? ids : [P.activeId], () => {
      logMsg(`🌿 **${name()}** ${verbFor(name(), 'forages')} (${t.name}): Wisdom (Survival) DC ${t.forage}.`);
      const total = survival();
      if (total < t.forage) { logMsg(`❌ ${name()} ${verbFor(name(), 'finds')} nothing.`); return; }
      const w = abilMod('wis'), f = Math.max(0, rollDice('1d6').total + w), g = Math.max(0, rollDice('1d6').total + w);
      food += f; water += g; logMsg(`✅ ${name()} ${verbFor(name(), 'finds')} ${f} lb of food and ${g} gallon${g === 1 ? '' : 's'} of water.`);
    });
    st.food = (st.food || 0) + food; st.water = (st.water || 0) + water;
    logMsg(`🎒 The party's stores: ${fmt(st.food)} lb of food, ${fmt(st.water)} gallon${st.water === 1 ? '' : 's'} of water.`); save();
    return { food, water };
  };
  T.navigate = (id, helped) => {
    if (busy()) { logMsg(`🚫 Navigation: ${busy()}.`); return null; }
    const st = T.state(), t = TER(st.terrain); let ok = null;
    asEach([id || P.activeId], () => {
      const fast = st.pace === 'fast';
      logMsg(`🧭 **${name()}** ${verbFor(name(), 'leads')} the way (${t.name}): Wisdom (Survival) DC ${t.nav}${helped ? ', helped (Advantage)' : ''}${fast ? ', Fast pace (Disadvantage)' : ''}.`);
      const total = survival(helped ? 'Help' : '', fast ? 'Fast pace' : ''); ok = total >= t.nav;
      if (ok) logMsg('✅ The party keeps its course.');
      else { const d = rollDice('1d6').total; logMsg(`❌ **The party goes off course**: this stage of the journey takes ${d * 10}% longer (1d6 × 10%).`); }
    });
    save(); return ok;
  };
  T.longDay = hours => {
    if (busy()) { logMsg(`🚫 Travel: ${busy()}.`); return null; }
    hours = Math.max(0, parseInt(hours) || 0); if (!hours) return [];
    logMsg(`🥾 **A long day**: ${hours} hour${hours === 1 ? '' : 's'} of travel past 8.`);
    return asEach(alive().map(m => m.id), () => {
      let gained = 0;
      for (let h = 1; h <= hours; h++) {
        const dc = 10 + h, total = quickRoll('con', true, null, dc);
        if (total < dc) { if ((parseInt(S.exhaustion) || 0) < 6) { changeExhaustion(1); gained++; } logMsg(`😩 ${name()}: ${total} against DC ${dc} (hour ${8 + h}): 1 Exhaustion level.`); }
      }
      return gained;
    });
  };
  T.endDay = () => {
    if (busy()) { logMsg(`🚫 Day's end: ${busy()}.`); return null; }
    const st = T.state();
    logMsg(`🌙 **Day's end** for the party: each needs 1 lb of food and 1 gallon of water.`);
    const out = asEach(alive().map(m => m.id), m => {
      // food: the stores, then a Ration of one's own
      let food = 0;
      const take = Math.min(1, st.food || 0); st.food = Math.round(((st.food || 0) - take) * 100) / 100; food += take;
      if (food < 1) { const r = (S.inventory || []).find(i => /^rations?\b/i.test(String(i.name).trim()) && (parseInt(i.qty) || 0) > 0); if (r) { r.qty = (parseInt(r.qty) || 0) - 1; if (r.qty <= 0) S.inventory = S.inventory.filter(i => i !== r); food = 1; } }
      // water: the stores, then full Waterskins (half a gallon each), which are then empty
      let water = 0;
      const tw = Math.min(1, st.water || 0); st.water = Math.round(((st.water || 0) - tw) * 100) / 100; water += tw;
      while (water < 1) {
        const ws = (S.inventory || []).find(i => /^waterskins?\b/i.test(String(i.name).trim()) && !/\(empty\)/i.test(i.name) && (parseInt(i.qty) || 0) > 0); if (!ws) break;
        ws.qty = (parseInt(ws.qty) || 0) - 1; if (ws.qty <= 0) S.inventory = S.inventory.filter(i => i !== ws);
        const e = (S.inventory || []).find(i => /^waterskin \(empty\)$/i.test(i.name)); if (e) e.qty = (parseInt(e.qty) || 0) + 1; else S.inventory.push({ id: newId(), name: 'Waterskin (empty)', qty: 1 });
        water += 0.5;
      }
      const H = window.Hazards;
      logMsg(`🍞 ${name()}: ${fmt(food)} lb of food, ${fmt(water)} gallon${water === 1 ? '' : 's'} of water.`);
      if (H) {
        if (water < 0.5) H.dayWater(); else if (water >= 1) H.drank();
        if (food <= 0) H.dayNoFood(); else if (food < 0.5) H.dayFood(); else if (food >= 1) H.ate();
      }
      if (window.Afflictions && Afflictions.state && Object.keys(Afflictions.state()).some(k => ['possession', 'cackle', 'plague', 'sightrot', 'recup'].includes(k))) Afflictions.day();
      if (window.Gifts) Gifts.day(true);                     // Charm days, Valhalla's wait, Vitality (js/gifts.js)
      if (typeof renderInventory === 'function') renderInventory();
      return { id: m.id, food, water };
    });
    logMsg(`🎒 Left in the stores: ${fmt(st.food)} lb of food, ${fmt(st.water)} gallon${st.water === 1 ? '' : 's'} of water.`);
    save(); return out;
  };
  T.refill = () => {
    const n = asEach(alive().map(m => m.id), () => { const e = (S.inventory || []).find(i => /^waterskin \(empty\)$/i.test(i.name)); if (!e) return 0; const q = parseInt(e.qty) || 0; S.inventory = S.inventory.filter(i => i !== e); const f = S.inventory.find(i => /^waterskins?$/i.test(String(i.name).trim())); if (f) f.qty = (parseInt(f.qty) || 0) + q; else S.inventory.push({ id: newId(), name: 'Waterskin', qty: q }); if (typeof renderInventory === 'function') renderInventory(); return q; }).reduce((s, x) => s + x, 0);
    logMsg(n ? `💧 The party refills ${n} Waterskin${n === 1 ? '' : 's'}.` : '💧 No empty Waterskins to refill.'); save(); return n;
  };

  // ---------- the window ----------
  T.open = () => {
    const st = T.state(), t = TER(st.terrain), order = T.order(), mem = id => memberById(id);
    const opt = (v, cur, label) => `<option value="${v}"${v === cur ? ' selected' : ''}>${label}</option>`;
    const people = P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m)));
    openModal('🧭 Travel', `<div class="inline-group" style="flex-wrap:wrap;margin-bottom:6px">
        <label class="tiny">Terrain <select id="trTerrain">${Object.keys(T.TERRAIN).map(k => opt(k, st.terrain, T.TERRAIN[k][0])).join('')}</select></label>
        <label class="tiny">Pace <select id="trPace">${['slow', 'normal', 'fast'].map(k => opt(k, st.pace, cap(k))).join('')}</select></label></div>
      <p class="tiny">${esc(t.name)}: maximum pace ${esc(t.pace)} · encounter distance ${t.dist} × 10 ft · Foraging DC ${t.forage} · Navigation DC ${t.nav} · Search DC ${t.search}.${st.pace === 'fast' ? ' Fast: -5 to Passive Perception, Disadvantage on navigation.' : st.pace === 'slow' ? ' Slow: the party can move stealthily.' : ''}</p>
      <p class="tiny">🎒 Stores: <strong>${fmt(st.food || 0)} lb</strong> of food, <strong>${fmt(st.water || 0)} gal</strong> of water (plus each member's Rations and Waterskins).</p>
      <div class="tiny" style="margin:6px 0"><strong>Marching order</strong> (front first): ${order.map((id, k) => `<span style="white-space:nowrap">${k + 1}. ${esc(memberName(mem(id)))} <button class="mini-btn ghost" data-up="${esc(String(id))}"${k ? '' : ' disabled'}>▲</button></span>`).join(' ')}</div>
      <div class="tiny">Who: ${people.map(m => `<label><input type="checkbox" data-trwho="${esc(String(m.id))}"${m.id === P.activeId ? ' checked' : ''}> ${esc(memberName(m))}</label>`).join(' ')} <label><input type="checkbox" id="trHelp"> another member helps (navigation)</label></div>
      <div class="inline-group" style="flex-wrap:wrap;margin-top:6px">
        <button class="mini-btn" id="trForage">🌿 Forage</button><button class="mini-btn" id="trNav">🧭 Navigate</button><button class="mini-btn" id="trDist">👁️ Encounter distance</button>
        <label class="tiny">Hours past 8 <input id="trHours" type="number" min="1" max="16" value="1" style="width:44px"></label><button class="mini-btn" id="trLong">🥾 Long day</button>
        <button class="mini-btn" id="trRefill">💧 Refill Waterskins</button><button class="mini-btn" id="trEnd">🌙 Day's end: eat and drink</button></div>`);
    const who = () => [...document.querySelectorAll('#modalContent [data-trwho]')].filter(x => x.checked).map(x => P.members.find(m => String(m.id) === x.dataset.trwho).id);
    $('trTerrain').onchange = () => { st.terrain = $('trTerrain').value; save(); T.open(); };
    $('trPace').onchange = () => { st.pace = $('trPace').value; save(); T.open(); };
    document.querySelectorAll('#modalContent [data-up]').forEach(b => { b.onclick = () => { const id = P.members.find(m => String(m.id) === b.dataset.up).id; T.move(id, -1); T.open(); }; });
    $('trForage').onclick = () => { const ids = who(); closeModal(); T.forage(ids); };
    $('trNav').onclick = () => { const ids = who(), h = $('trHelp').checked; closeModal(); T.navigate(ids[0] || P.activeId, h); };
    $('trDist').onclick = () => { closeModal(); T.encounterDistance(); };
    $('trLong').onclick = () => { const h = $('trHours').value; closeModal(); T.longDay(h); };
    $('trRefill').onclick = () => { closeModal(); T.refill(); };
    $('trEnd').onclick = () => { closeModal(); T.endDay(); };
  };
  T.extras = () => [{ id: 'fx:Travel', name: 'Travel', cost: 'free', own: true, icon: '🧭', text: 'Foraging, navigation, long days, food and water at day\'s end, marching order.', run: T.open }];
})();
