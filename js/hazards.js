// =====================================================================
// HAZARDS FROM THE RULES GLOSSARY (gap analysis nice-to-have; PHB / SRD "Burning", "Suffocation", "Dehydration",
// "Malnutrition"). Falling was already in the app. The ⚠️ Hazards button among a character's buttons opens the list.
//   Burning        1d4 Fire damage at the start of each of the creature's turns: the character on screen, or the
//                  selected foe. A character puts it out with an action by dropping Prone and rolling on the ground
//                  (the 🔥 button), or you say it was doused or submerged in the Hazards box.
//   Suffocation    out of breath or choking: 1 Exhaustion level at the end of each of the character's turns. Able to
//                  breathe again, every level gained that way goes. (Holding breath lasts 1 + CON modifier minutes,
//                  at least 30 seconds; the box says how long.)
//   Dehydration    a day's end on less than half the water needed: 1 Exhaustion level.
//   Malnutrition   a day's end on less than half the food needed: DC 10 Constitution save or 1 Exhaustion level.
//                  A day's end with no food at all: counted, and from the fifth day on 1 Exhaustion level each day.
//   Exhaustion from thirst or hunger is not taken off by a Long Rest until the character has drunk or eaten a full
//   day's amount (the box has those two buttons).
// The days are yours to call here; 🧭 Travel's Day's end counts rations and waterskins and calls them (js/travel.js).
// Kept per character in S.fx.haz.
// 🌦️ Environment (SRD 5.2.1 Environmental Effects), in the Hazards box, kept with the party in P.env:
//   Extreme cold   ⏳ An hour passes: each living member, DC 10 Constitution save or 1 Exhaustion level; Resistance or
//                  Immunity to Cold damage needs no save.
//   Extreme heat   (no drinkable water) the same with DC 5, +1 each hour after the first; Disadvantage in Medium or Heavy
//                  armor; Resistance or Immunity to Fire damage needs no save. 💧 Drinkable water found starts it again.
//   Heavy precip.  Disadvantage on Wisdom (Perception) checks (FX.disFor); open flames go out (said in the log).
//   Strong wind    Disadvantage on ranged weapon attack rolls, yours and the foes' (not spell attacks: js/situations.js);
//                  a creature still flying at the end of its turn falls (js/terrain.js); open flames and fog: by hand.
//   Sandstorm      a strong wind, and Disadvantage on Wisdom (Perception) checks.
//   High altitude  ⛰️ A day of travel: each hour counts as 2 (unless acclimated); past 8 counted hours, 🧭 Travel's long day.
//   Deep water     🌊 An hour swimming: DC 10 Constitution save or 1 Exhaustion level, unless the member has a Swim Speed.
//   Frigid water   🧊 A minute in frigid water: free for minutes equal to the Constitution score, then a DC 10 Constitution
//                  save a minute or 1 Exhaustion level; Resistance or Immunity to Cold damage needs no save.
//   Thin ice       rolls how much a 10-foot square holds (3d10 × 10 lb); slippery ice is a battle map brush (js/terrain.js).
// Each living member is exposed unless unticked in the box (P.env.skip): adapted to the climate, cold-weather gear, sheltered.
// Not covered: the foes' saves outside the map's ice and wind, the oracle's weather setting these by itself.
//   Hazards.envOpen(), Hazards.setEnv(key, on), Hazards.hour(), Hazards.deepWater(), Hazards.frigidMinute(ids),
//   Hazards.altitudeDay(hours), Hazards.thinIce(), Hazards.windy(), Hazards.perceptionDis()
// 😱 Fear and mental stress: see that section below. Hazards.fearOpen(), Hazards.fear(opts), Hazards.restore(greater)
//   Hazards.open(), Hazards.ignite(foeId?), Hazards.douse(foeId?), Hazards.extinguish(), Hazards.choke(on)
//   Hazards.dayWater(), Hazards.drank(), Hazards.dayFood(), Hazards.dayNoFood(), Hazards.ate()
// =====================================================================
(function () {
  if (!window.FX) return;
  const H = window.Hazards = {};
  const who = () => $('charName').value || 'You';
  const st = () => { if (!S.fx) S.fx = {}; return S.fx.haz || (S.fx.haz = {}); };
  const peek = () => (S.fx && S.fx.haz) || {};
  const foeOf = id => (id === undefined || id === null ? null : (S.enemies || []).find(e => String(e.id) === String(id)) || null);
  const redraw = () => { if (typeof saveData === 'function') saveData(); if (typeof renderConditions === 'function') renderConditions(); if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); };
  const exh = () => parseInt(S.exhaustion) || 0;
  const gain = why => { if (exh() >= 6) return false; changeExhaustion(1); logMsg(`⚠️ ${who()} ${verbFor(who(), 'gains')} 1 Exhaustion level: ${why}.`); return true; };

  // ---------- burning ----------
  H.burning = foeId => { const e = foeOf(foeId); return e ? !!e.burning : !!peek().burning; };
  H.ignite = foeId => { const e = foeOf(foeId); if (e) e.burning = true; else st().burning = true; logMsg(`🔥 **${e ? e.name : who()} ${verbFor(e ? e.name : who(), 'is')} burning**: 1d4 Fire damage at the start of each of ${e ? 'its' : pron(who(), 'your', 'their')} turns${e ? '' : ', until the fire is put out (an action: drop Prone and roll on the ground) or doused'}.`); redraw(); };
  H.douse = (foeId, how) => { const e = foeOf(foeId); if (e) delete e.burning; else delete st().burning; logMsg(`💧 The fire on ${e ? e.name : who()} is out${how ? ` (${how})` : ''}.`); redraw(); };
  H.extinguish = () => { if (!peek().burning) return false; delete st().burning; if (typeof setCondition === 'function') setCondition('prone', true, 'Rolling on the ground', null, true); logMsg(`🔥 **${who()}** ${verbFor(who(), 'drops')} Prone and ${verbFor(who(), 'rolls')} on the ground: the fire is out (action).`); redraw(); return true; };
  function burnFoe(e) { const r = rollDice('1d4'); logMsg(`🔥 ${e.name} is burning: ${r.text} = **${r.total} Fire** · ${typeof damageEnemyTyped === 'function' ? damageEnemyTyped(e, r.total, 'fire') : damageEnemy(e, r.total)}`); }

  // ---------- suffocation ----------
  H.breath = () => { const mod = typeof abilMod === 'function' ? abilMod('con') : 0, min = 1 + mod; return min >= 1 ? `${min} minute${min === 1 ? '' : 's'}` : '30 seconds'; };
  H.choke = on => {
    const h = st();
    if (on) { if (h.choking === undefined) h.choking = 0; logMsg(`😶‍🌫️ **${who()} ${verbFor(who(), 'is')} out of breath or choking**: 1 Exhaustion level at the end of each of ${pron(who(), 'your', 'their')} turns until ${pron(who(), 'you', 'they')} can breathe again.`); }
    else if (h.choking !== undefined) { const n = Math.min(h.choking || 0, exh()); delete h.choking; if (n) changeExhaustion(-n); logMsg(`🌬️ ${who()} can breathe again${n ? `: the ${n} Exhaustion level${n === 1 ? '' : 's'} from suffocating ${n === 1 ? 'is' : 'are'} gone` : ''}.`); }
    redraw();
  };

  // ---------- dehydration and malnutrition ----------
  H.dayWater = () => { if (gain('a day on less than half the water they need (dehydration)')) st().thirst = (st().thirst || 0) + 1; redraw(); };
  H.drank = () => { const h = st(); if (h.thirst) { delete h.thirst; logMsg(`💧 ${who()} ${verbFor(who(), 'has')} drunk a full day's water: the Exhaustion from dehydration can be removed again.`); redraw(); } };
  H.dayFood = () => {
    const total = quickRoll('con', true, null, 10), ok = total >= 10;
    if (ok) logMsg(`🍞 **${total}** against DC 10: ${who()} ${verbFor(who(), 'gets')} through a day on short rations.`);
    else if (gain(`a day on less than half the food they need, and **${total}** against DC 10 (malnutrition)`)) st().hunger = (st().hunger || 0) + 1;
    redraw(); return ok;
  };
  H.dayNoFood = () => { const h = st(); h.noFood = (h.noFood || 0) + 1; if (h.noFood >= 5) { if (gain(`day ${h.noFood} with no food at all (malnutrition)`)) h.hunger = (h.hunger || 0) + 1; } else logMsg(`🍞 ${who()} ${verbFor(who(), 'has')} eaten nothing for ${h.noFood} day${h.noFood === 1 ? '' : 's'}. At the end of the fifth day, and each day after, that costs 1 Exhaustion level.`); redraw(); };
  H.ate = () => { const h = st(); if (h.hunger || h.noFood) { delete h.hunger; delete h.noFood; logMsg(`🍞 ${who()} ${verbFor(who(), 'has')} eaten a full day's food: the Exhaustion from malnutrition can be removed again.`); redraw(); } };
  H.locked = () => (peek().thirst || 0) + (peek().hunger || 0);

  // ---------- the environment (SRD 5.2.1 "Environmental Effects", DMG 2024) ----------
  // Kept with the party in P.env: { cold, heat, heatHours, rain, wind, sand, alt, acclim, frigid: { memberId: minutes } }.
  const env = () => P.env || (P.env = {});
  const E = () => P.env || {};
  H.env = E;
  H.save = (abil, dc, label, disWhy) => save(abil, dc, label, disWhy);     // a save of the member on screen (js/terrain.js slippery ice)
  const living = () => P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m)) && !(E().skip || {})[m.id]);   // a summon is not kept by the app between fights; unticked: not exposed
  // the member on screen: damage types they resist or are immune to (sheet, features, spells)
  function shrugs(type) {
    const p = window.FX && FX.profile ? FX.profile() : { resist: [], immune: [] };
    const l = [].concat(p.resist || [], p.immune || [], window.SpellFX ? SpellFX.resist().concat(SpellFX.immuneDmg()) : []).map(x => String(x).toLowerCase());
    return l.includes(type) || l.includes('all') || (l.includes('all but force') && type !== 'force');
  }
  // a saving throw of the member on screen, with a named Disadvantage (as js/traps.js pcSave)
  function save(abil, dc, label, disWhy) { return pcSaveLog(abil, dc, label, { dis: disWhy }).ok; }
  // one hour's Constitution save for each living member; fail: 1 Exhaustion level
  function hourSaves(label, dcOf, skip, disOf) {
    return asEach(living().map(m => m.id), () => {
      const why = skip(); if (why) { logMsg(`✅ ${who()}: ${why}, no save against ${label}.`); return true; }
      const dis = disOf ? disOf() : '';
      const ok = save('con', dcOf(), label, dis);
      if (!ok) gain(label);
      return ok;
    });
  }
  const EFFECTS = {
    cold: ['❄️ Extreme cold', '0°F or colder: at the end of each hour, a DC 10 Constitution save or 1 Exhaustion level. Resistance or Immunity to Cold damage: no save.'],
    heat: ['🔥 Extreme heat, no drinkable water', '100°F or hotter: at the end of each hour, a Constitution save (DC 5, +1 for each hour after the first) or 1 Exhaustion level; Disadvantage in Medium or Heavy armor. Resistance or Immunity to Fire damage: no save.'],
    rain: ['🌧️ Heavy precipitation', 'Heavy rain or snow: the area is Lightly Obscured, Disadvantage on Wisdom (Perception) checks. Heavy rain puts out open flames.'],
    wind: ['🌬️ Strong wind', 'Disadvantage on ranged weapon attack rolls. Puts out open flames and disperses fog. A flying creature must land at the end of its turn or fall.'],
    sand: ['🏜️ Sandstorm', 'A strong wind in a desert: Disadvantage on Wisdom (Perception) checks (and the strong wind\'s own effects).'],
    alt: ['⛰️ High altitude', '10,000 feet or higher: each hour of travel counts as 2 hours for how long the party can travel (a long day), until acclimated (30 days there; never above 20,000 feet unless native).'],
  };
  H.EFFECTS = EFFECTS;
  H.setEnv = (k, on) => {
    if (!EFFECTS[k]) return; on = !!on; const v = env();
    if (!!v[k] === on) return;
    if (on) v[k] = true; else delete v[k];
    if (k === 'sand' && on && !v.wind) v.wind = true;                  // a sandstorm is a strong wind
    if (k === 'wind' && !on) delete v.sand;
    if (k === 'heat') delete v.heatHours;                               // the count starts again
    logMsg(on ? `${EFFECTS[k][0]}: ${EFFECTS[k][1]}` : `${EFFECTS[k][0]} is over.`);
    if (on && (k === 'wind' || k === 'rain')) logMsg(`🕯️ Open flames (torches, candles, campfires) go out${k === 'wind' ? ', and fog disperses: end a Fog Cloud or a fog on the map by hand' : ''}. A hooded lantern is not an open flame.`);
    redraw();
  };
  H.windy = () => !!E().wind;
  H.perceptionDis = () => [E().rain && 'heavy precipitation', E().sand && 'sandstorm'].filter(Boolean);
  // an hour passes in the cold or the heat
  H.hour = () => {
    const v = env(); if (!v.cold && !v.heat) { logMsg('🌡️ Neither extreme cold nor extreme heat is set (⚠️ Hazards → 🌦️ Environment).'); return []; }
    const out = [];
    if (v.cold) { logMsg('❄️ **An hour in extreme cold.**'); out.push(...hourSaves('extreme cold', () => 10, () => shrugs('cold') ? 'Resistance or Immunity to Cold damage' : '')); }
    if (v.heat) {
      v.heatHours = (v.heatHours || 0) + 1; const dc = 4 + v.heatHours;
      logMsg(`🔥 **Hour ${v.heatHours} in extreme heat** without drinkable water: DC ${dc}.`);
      out.push(...hourSaves('extreme heat', () => dc, () => shrugs('fire') ? 'Resistance or Immunity to Fire damage' : '', () => { const a = window.FX && FX.profile ? FX.profile().armor : ''; return a === 'medium' || a === 'heavy' ? `${a} armor` : ''; }));
    }
    redraw(); return out;
  };
  H.drinkInHeat = () => { if (E().heatHours) { delete env().heatHours; logMsg('💧 The party has drinkable water: the extreme heat\'s DC starts again from 5.'); redraw(); } };
  // an hour of swimming in deep water (more than 100 feet deep)
  H.deepWater = () => {
    logMsg('🌊 **An hour swimming in deep water.**');
    const r = hourSaves('swimming in deep water', () => 10, () => window.Situations && Situations.swims(P.activeId) ? 'a Swim Speed' : '');
    redraw(); return r;
  };
  // a minute immersed in frigid water: free for minutes equal to the Constitution score, then a DC 10 Constitution save each minute
  H.frigidMinute = (ids) => {
    const v = env(); v.frigid = v.frigid || {};
    const r = asEach((ids || living().map(m => m.id)), m => {
      const n = v.frigid[m.id] = (v.frigid[m.id] || 0) + 1, con = window.WildShape ? WildShape.score('con', abilScore('con')) : abilScore('con');
      if (shrugs('cold')) { logMsg(`✅ ${who()}: minute ${n} in frigid water, Resistance or Immunity to Cold damage, no save.`); return true; }
      if (n <= con) { logMsg(`🧊 ${who()}: minute ${n} in frigid water (no save for ${con} minutes, the Constitution score).`); return true; }
      const ok = save('con', 10, `frigid water, minute ${n}`); if (!ok) gain('frigid water'); return ok;
    });
    redraw(); return r;
  };
  H.outOfWater = () => { if (E().frigid) { delete env().frigid; logMsg('🧊 Out of the frigid water: the minutes start again from 0 next time.'); redraw(); } };
  // a day of travel at high altitude: each hour counts as 2 (js/travel.js long day: a save for each counted hour past 8)
  H.altitudeDay = hours => {
    hours = Math.max(0, parseInt(hours) || 0); if (!hours) return null;
    const v = E(), counted = v.alt && !v.acclim ? hours * 2 : hours;
    logMsg(`⛰️ **${hours} hour${hours === 1 ? '' : 's'} of travel**${v.alt && !v.acclim ? ` at high altitude count as **${counted}**` : ''}.`);
    if (counted <= 8) { logMsg('🥾 Not more than 8 hours: no Constitution saves for a long day.'); return []; }
    return window.Travel && Travel.longDay ? Travel.longDay(counted - 8) : null;
  };
  H.setAcclim = on => { if (on) env().acclim = true; else delete env().acclim; redraw(); };
  // thin ice: 3d10 × 10 pounds per 10-foot square before it breaks
  H.thinIce = () => { const r = rollDice('3d10'); logMsg(`🧊 **Thin ice** holds ${r.text} × 10 = **${r.total * 10} lb** per 10-foot square. More weight than that on a square and it breaks: everyone on it falls into frigid water.`); return r.total * 10; };
  H.envOpen = () => {
    const v = E();
    const box = k => `<label class="modal-choice-btn" style="display:flex;gap:8px;align-items:flex-start"><input type="checkbox" data-env="${k}" ${v[k] ? 'checked' : ''}><span><strong>${EFFECTS[k][0]}</strong><br><span class="muted">${EFFECTS[k][1]}</span></span></label>`;
    const fr = v.frigid ? Object.entries(v.frigid).map(([id, n]) => { const m = memberById(id); return m ? `${esc(memberName(m))} ${n}` : ''; }).filter(Boolean).join(', ') : '';
    const all = P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m)));
    const exposed = `<p class="muted">Exposed (unticked: adapted, cold-weather gear or sheltered): ${all.map(m => `<label><input type="checkbox" data-exp="${esc(String(m.id))}" ${(v.skip || {})[m.id] ? '' : 'checked'}> ${esc(memberName(m))}</label>`).join(' ')}</p>`;
    openModal('🌦️ Environment', `<p class="muted">Kept with the party until you untick it. Weather from the solo oracle is not set here by itself.</p>` + Object.keys(EFFECTS).map(box).join('') + exposed +
      (v.alt ? `<label class="muted"><input type="checkbox" id="envAcclim" ${v.acclim ? 'checked' : ''}> acclimated to the altitude</label>` : '') +
      `<div class="modal-choices">` +
      `<button class="modal-choice-btn" data-ea="hour"><strong>⏳ An hour passes</strong><span>Saves for extreme cold or heat${v.heatHours ? ` (heat: hour ${v.heatHours + 1}, DC ${5 + v.heatHours})` : ''}.</span></button>` +
      (v.heatHours ? `<button class="modal-choice-btn" data-ea="drink"><strong>💧 Drinkable water found</strong><span>The heat's DC starts again from 5.</span></button>` : '') +
      `<button class="modal-choice-btn" data-ea="deep"><strong>🌊 An hour swimming in deep water</strong><span>More than 100 feet deep: DC 10 Constitution save or 1 Exhaustion level, unless the member has a Swim Speed.</span></button>` +
      `<button class="modal-choice-btn" data-ea="frigid"><strong>🧊 A minute in frigid water</strong><span>Each member: free for minutes equal to their Constitution score, then a DC 10 Constitution save each minute or 1 Exhaustion level.${fr ? ` So far: ${fr}.` : ''}</span></button>` +
      (v.frigid ? `<button class="modal-choice-btn" data-ea="out"><strong>🏖️ Out of the frigid water</strong><span>The minutes start again.</span></button>` : '') +
      `<button class="modal-choice-btn" data-ea="ice"><strong>🧊 How much weight the thin ice holds</strong><span>3d10 × 10 lb per 10-foot square. Slippery ice is a 🧊 brush on the battle map.</span></button>` +
      `<div class="modal-choice-btn"><strong>⛰️ A day of travel</strong> <input id="envHours" type="number" min="1" max="24" value="8" style="width:4em"> hours <button class="mini-btn" data-ea="alt">Go</button><span class="muted">At high altitude each hour counts as 2; more than 8 counted hours is a long day (🧭 Travel).</span></div>` +
      `</div>`);
    document.querySelectorAll('#modalContent input[data-env]').forEach(x => { x.onchange = () => { H.setEnv(x.dataset.env, x.checked); H.envOpen(); }; });
    const ac = $('envAcclim'); if (ac) ac.onchange = () => H.setAcclim(ac.checked);
    document.querySelectorAll('#modalContent input[data-exp]').forEach(x => { x.onchange = () => { const v2 = env(); v2.skip = v2.skip || {}; if (x.checked) delete v2.skip[x.dataset.exp]; else v2.skip[x.dataset.exp] = true; if (!Object.keys(v2.skip).length) delete v2.skip; redraw(); }; });
    const run = { hour: H.hour, drink: H.drinkInHeat, deep: () => H.deepWater(), frigid: () => H.frigidMinute(), out: H.outOfWater, ice: H.thinIce, alt: h => H.altitudeDay(h) };
    document.querySelectorAll('#modalContent button[data-ea]').forEach(x => { x.onclick = () => { const h = $('envHours') ? $('envHours').value : 8; closeModal(); run[x.dataset.ea](h); }; });
  };
  H.envChips = () => Object.keys(EFFECTS).filter(k => E()[k]).map(k => `<span class="chip" title="${esc(EFFECTS[k][1])}">${EFFECTS[k][0]}</span>`).join('');

  // ---------- fear and mental stress (SRD 5.2.1 "Fear and Mental Stress", DMG 2024) ----------
  // Fear: a save (usually Wisdom) or Frightened; in a fight the save is repeated at the end of each of the creature's turns
  // (js/monsters.js's repeated saves). Mental stress: Psychic damage on a failed save (half on a success, if you say so).
  // A prolonged effect on a failed save: short-term (Frightened, Incapacitated or Stunned for 1d10 minutes: a condition
  // counted in rounds, ended by any rest), long-term (Disadvantage on ability checks for 1d10 × 10 hours: an effect that
  // rests count down and a Long Rest does not wipe) or indefinite (until Greater Restoration). Lesser Restoration ends the
  // short and long ones, Greater Restoration all three: the box's buttons. Calm Emotions' suppression is by hand.
  const STRESS = 'Mental stress';
  const FEAR_DC = { 10: '1d6', 15: '3d6', 20: '9d6' };
  H.FEAR_DC = FEAR_DC;
  const alive = () => P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m)));    // fear reaches everyone, not only those out in the weather
  const stressFx = () => (S.effects || []).filter(x => x && x.stress);
  function prolonged(kind, cond, label) {
    if (kind === 'short') { const r = rollDice('1d10'), c = ['frightened', 'incapacitated', 'stunned'].includes(cond) ? cond : 'frightened';
      setCondition(c, true, STRESS, r.total * 10, true);
      if (isOn(S.conditions[c])) logMsg(`🌀 ${who()} ${verbFor(who(), 'is')} **${cap(c)}** for ${r.text} = **${r.total} minute${r.total === 1 ? '' : 's'}** (${label}, short-term). Any rest ends it; so does Lesser Restoration.`);
      return; }
    if (kind === 'long') { const r = rollDice('1d10'), h = r.total * 10;
      S.effects = (S.effects || []).filter(x => !(x.stress === 'long')); S.effects.push({ name: `${STRESS} (long-term)`, mods: { dis: ['check'] }, source: STRESS, conc: false, rounds: h * 600, stress: 'long' });
      logMsg(`🌀 ${who()} ${verbFor(who(), 'has')} **Disadvantage on ability checks** for ${r.text} × 10 = **${h} hours** (${label}, long-term). Lesser Restoration ends it.`); return; }
    if (kind === 'indef') { S.effects = (S.effects || []).filter(x => !(x.stress === 'indef'));
      S.effects.push({ name: `${STRESS} (indefinite)`, mods: { dis: ['check'] }, source: STRESS, conc: false, rounds: null, stress: 'indef' });
      logMsg(`🌀 ${who()} ${verbFor(who(), 'has')} **Disadvantage on ability checks** until Greater Restoration removes it (${label}, indefinite).`); }
  }
  // o: { kind: 'fear' | 'stress', dc, abil, dice, half, ids, after: '' | 'short' | 'long' | 'indef', cond, label }
  H.fear = o => {
    o = Object.assign({ kind: 'fear', dc: 15, abil: 'wis', half: true, after: '', cond: 'frightened' }, o || {});
    const dc = Math.max(1, parseInt(o.dc) || 15), abil = ['str', 'dex', 'con', 'int', 'wis', 'cha'].includes(o.abil) ? o.abil : 'wis';
    const label = o.label || (o.kind === 'fear' ? 'a fear effect' : 'mental stress');
    const ids = (o.ids && o.ids.length ? o.ids : alive().map(m => m.id)).filter(id => memberById(id));
    const fight = S.combat && S.combat.active;
    let dmg = null;
    if (o.kind === 'stress') { dmg = rollDice(o.dice || FEAR_DC[dc] || '3d6'); logMsg(`🌀 **${label}**: ${ABILITY_NAMES[abil]} save, DC ${dc}; ${dmg.text} = **${dmg.total} Psychic** damage on a failure${o.half ? ', half on a success' : ''}.`); }
    else logMsg(`😱 **${label}**: ${ABILITY_NAMES[abil]} save, DC ${dc}, or Frightened${fight ? ' (the save is repeated at the end of each of their turns)' : ' (until the fear passes: take it off by hand)'}.`);
    return asEach(ids, m => {
      const ok = save(abil, dc, label);
      if (o.kind === 'stress') {
        const amt = ok ? (o.half ? Math.floor(dmg.total / 2) : 0) : dmg.total;
        if (amt > 0) { const inc = window.FX && FX.incoming ? FX.incoming([{ amount: amt, type: 'psychic' }], { attack: false, source: null }) : null; const take = inc ? inc.total : amt;
          if (inc && inc.notes && inc.notes.length) logMsg(`*${inc.notes.join('; ')}*`);
          if (take > 0) damagePlayer(take, label); else logMsg(`🛡️ ${who()} ${verbFor(who(), 'takes')} no Psychic damage.`); }
      } else if (!ok) {
        setCondition('frightened', true, STRESS, null, true);
        const on = S.conditions.frightened;
        if (on && typeof on === 'object' && on.source === STRESS) {
          if (fight) on.mon = { src: 'fear', srcName: label, by: label, grp: `fear|${label}`, when: 'end', of: m.id, rep: { abil, dc, mode: 'each', left: 10, spell: false } };
          logMsg(`😱 ${who()} ${verbFor(who(), 'is')} **Frightened** (${label}).`);
        } else logMsg(`🛡️ ${who()} can't be Frightened.`);
      }
      if (!ok && o.after) prolonged(o.after, o.cond, label);
      if (typeof renderConditions === 'function') renderConditions();
      return ok;
    });
  };
  // Lesser Restoration ends the short- and long-term effects, Greater Restoration the indefinite one too
  H.restore = greater => {
    const gone = [];
    Object.keys(S.conditions || {}).forEach(k => { const c = S.conditions[k]; if (c && typeof c === 'object' && c.source === STRESS) { delete S.conditions[k]; gone.push(cap(k)); } });
    const keep = x => !(x.stress === 'long' || (greater && x.stress === 'indef'));
    stressFx().filter(x => !keep(x)).forEach(x => gone.push(x.name)); S.effects = (S.effects || []).filter(x => !x.stress || keep(x));
    logMsg(gone.length ? `✨ ${greater ? 'Greater' : 'Lesser'} Restoration on ${who()}: ${gone.join(', ')} ends.` : `✨ No mental stress effect on ${who()} that ${greater ? 'Greater' : 'Lesser'} Restoration ends.`);
    redraw(); return gone;
  };
  H.fearOpen = () => {
    const all = alive(), fx = stressFx(), sc = Object.keys(S.conditions || {}).filter(k => { const c = S.conditions[k]; return c && typeof c === 'object' && c.source === STRESS && !c.mon; });
    const opt = (v, t, on) => `<option value="${v}" ${on ? 'selected' : ''}>${t}</option>`;
    openModal('😱 Fear and mental stress', `<p class="muted">For the ticked members. The DM's sample DCs: 10, 15, 20; mental stress deals 1d6, 3d6 or 9d6 Psychic damage at those DCs.</p>
      <div class="modal-choices">
        <label>What <select id="fsKind">${opt('fear', '😱 Fear: Frightened on a failure', true)}${opt('stress', '🌀 Mental stress: Psychic damage')}</select></label>
        <label>DC <select id="fsDC">${opt(10, '10')}${opt(15, '15', true)}${opt(20, '20')}</select></label>
        <label>Save <select id="fsAbil">${opt('wis', 'Wisdom', true)}${opt('int', 'Intelligence')}${opt('cha', 'Charisma')}</select></label>
        <label>Damage <input id="fsDice" value="3d6" style="width:5em"></label> <label><input type="checkbox" id="fsHalf" checked> half on a success</label>
        <label>On a failure, also <select id="fsAfter">${opt('', 'nothing more', true)}${opt('short', 'short-term: 1d10 minutes')}${opt('long', 'long-term: Disadvantage on checks, 1d10 × 10 hours')}${opt('indef', 'indefinite: until Greater Restoration')}</select></label>
        <label>Short-term condition <select id="fsCond">${opt('frightened', 'Frightened', true)}${opt('incapacitated', 'Incapacitated')}${opt('stunned', 'Stunned')}</select></label>
        <label>What causes it <input id="fsLabel" placeholder="the haunted chapel" style="width:14em"></label>
        <p class="muted">${all.map(m => `<label><input type="checkbox" data-fs="${esc(String(m.id))}" checked> ${esc(memberName(m))}</label>`).join(' ')}</p>
        <button class="modal-choice-btn" id="fsGo"><strong>🎲 Roll the saves</strong></button>
        ${fx.length || sc.length ? `<p class="muted">On ${esc(who())}: ${sc.map(cap).concat(fx.map(x => x.name)).map(esc).join(', ')}.</p>
        <button class="modal-choice-btn" id="fsLesser"><strong>✨ Lesser Restoration</strong><span>Ends the short- and long-term effects.</span></button>
        <button class="modal-choice-btn" id="fsGreater"><strong>✨ Greater Restoration</strong><span>Ends the indefinite one too.</span></button>` : ''}
      </div>`);
    const dcSel = $('fsDC'); dcSel.onchange = () => { $('fsDice').value = FEAR_DC[dcSel.value] || $('fsDice').value; };
    $('fsGo').onclick = () => { const o = { kind: $('fsKind').value, dc: +dcSel.value, abil: $('fsAbil').value, dice: $('fsDice').value, half: $('fsHalf').checked, after: $('fsAfter').value, cond: $('fsCond').value, label: $('fsLabel').value.trim() || '', ids: [...document.querySelectorAll('#modalContent input[data-fs]')].filter(x => x.checked).map(x => x.dataset.fs) };
      if (!o.ids.length) return; closeModal(); H.fear(o); redraw(); };
    if ($('fsLesser')) $('fsLesser').onclick = () => { closeModal(); H.restore(false); };
    if ($('fsGreater')) $('fsGreater').onclick = () => { closeModal(); H.restore(true); };
  };

  // ---------- the box ----------
  H.open = () => {
    const h = peek(), t = typeof currentTarget === 'function' ? currentTarget() : null, e = t && t.hp > 0 ? t : null, B = [];
    const b = (k, title, text) => B.push(`<button class="modal-choice-btn" data-h="${k}"><strong>${title}</strong><span>${text}</span></button>`);
    if (h.burning) b('douse', `💧 The fire on ${esc(who())} is doused`, 'Doused, submerged or smothered. Rolling on the ground is the 🔥 button (an action).'); else b('ignite', `🔥 ${esc(who())} ${verbFor(who(), 'catches')} fire`, 'Burning: 1d4 Fire damage at the start of each of their turns.');
    if (e) { if (e.burning) b('douseFoe', `💧 The fire on ${esc(e.name)} goes out`, 'Doused, submerged or smothered.'); else b('igniteFoe', `🔥 ${esc(e.name)} catches fire`, 'Burning: 1d4 Fire damage at the start of each of its turns.'); }
    if (h.choking !== undefined) b('breathe', `🌬️ ${esc(who())} can breathe again`, `Removes the Exhaustion gained from suffocating (${h.choking || 0} so far).`); else b('choke', `😶‍🌫️ ${esc(who())} ${verbFor(who(), 'is')} out of breath or choking`, `Suffocation: 1 Exhaustion level at the end of each of their turns. Holding breath lasts ${H.breath()} first.`);
    b('water', '🚱 Day\'s end: less than half the water needed', 'Dehydration: 1 Exhaustion level. A Medium creature needs 1 gallon a day.');
    if (h.thirst) b('drank', '💧 Drank a full day\'s water', 'The Exhaustion from dehydration can be removed by a Long Rest again.');
    b('food', '🍞 Day\'s end: less than half the food needed', 'Malnutrition: DC 10 Constitution save or 1 Exhaustion level. A Medium creature needs 1 pound a day.');
    b('nofood', `🍽️ Day's end: nothing to eat${h.noFood ? ` (${h.noFood} day${h.noFood === 1 ? '' : 's'} so far)` : ''}`, 'From the end of the fifth day without food: 1 Exhaustion level each day.');
    b('fear', '😱 Fear and mental stress…', 'A save or Frightened (repeated each turn in a fight), or Psychic damage; short-term, long-term or indefinite effects; Lesser and Greater Restoration.');
    b('env', '🌦️ Environment…', `Extreme cold or heat, heavy rain or snow, strong wind, high altitude, deep, frigid or frozen water.${H.envChips() ? ' Now: ' + Object.keys(EFFECTS).filter(k => E()[k]).map(k => EFFECTS[k][0]).join(', ') + '.' : ''}`);
    if (h.hunger || h.noFood) b('ate', '🍞 Ate a full day\'s food', 'Ends the count of days without food; the Exhaustion from malnutrition can be removed again.');
    openModal('⚠️ Hazards', `<p class="muted">For ${esc(who())}${e ? ` and the selected foe, ${esc(e.name)}` : ''}. Exhaustion: ${exh()}${H.locked() ? ` (${Math.min(H.locked(), exh())} held by thirst or hunger)` : ''}.</p>` + B.join(''));
    const run = { ignite: () => H.ignite(), douse: () => H.douse(null, 'doused'), igniteFoe: () => H.ignite(e.id), douseFoe: () => H.douse(e.id, 'doused'), choke: () => H.choke(true), breathe: () => H.choke(false), env: H.envOpen, fear: H.fearOpen, water: H.dayWater, drank: H.drank, food: H.dayFood, nofood: H.dayNoFood, ate: H.ate };
    document.querySelectorAll('#modalContent button[data-h]').forEach(x => { x.onclick = () => { closeModal(); run[x.dataset.h](); }; });   // the environment box opens in its place
  };
  H.extras = () => {
    const h = peek(), out = [{ id: 'fx:Hazards', name: 'Hazards', cost: 'free', own: true, icon: '⚠️', text: 'Burning, suffocation, a day without enough water or food; the environment (cold, heat, wind, rain, altitude, deep or frigid water).', run: H.open }];
    if (h.burning) out.push({ id: 'fx:Put out the fire', name: 'Put out the fire', cost: 'action', own: true, icon: '🔥', text: 'Drop Prone and roll on the ground. Until then: 1d4 Fire damage at the start of each of your turns.', run: H.extinguish });
    return out;
  };
  H.chipHTML = id => { const m = id === undefined || id === null || String(id) === String(P.activeId) ? peek() : (((memberById(id) || {}).data || {}).fx || {}).haz || {}; return (m.burning ? '<span class="chip chip-bad" title="Burning: 1d4 Fire damage at the start of each turn">🔥 Burning</span>' : '') + (m.choking !== undefined ? '<span class="chip chip-bad" title="Suffocating: 1 Exhaustion level at the end of each turn">😶‍🌫️ Suffocating</span>' : ''); };

  // ---------- hooks ----------
  // the start of the character's turn: burning
  const ts = FX.turnStart;
  FX.turnStart = function () {
    try { if (peek().burning && (parseInt($('charHP').value) || 0) > 0) { const r = rollDice('1d4'); logMsg(`🔥 ${who()} ${verbFor(who(), 'is')} burning: ${r.text} = **${r.total} Fire** damage.`); damagePlayer(r.total, 'burning'); } } catch (e) { console.error(e); }
    return ts.apply(this, arguments);
  };
  // a burning foe's turn comes up: it burns first, and a foe the fire kills does not act
  wrap('announceTurn', function (o, a) {
    try { const cur = S.combat.active ? S.combat.order[S.combat.turn] : null; if (cur && window.Terrain && Terrain.iceStart) Terrain.iceStart(cur.id); } catch (e) { console.error(e); }   // slippery ice (js/terrain.js)
    try { const cur = S.combat.active ? S.combat.order[S.combat.turn] : null, e = cur && !isMemberId(cur.id) ? foeOf(cur.id) : null; if (e && e.burning && e.hp > 0) { burnFoe(e); if (e.hp <= 0) { delete e.burning; renderEnemies(); return nextTurn(); } } } catch (e) { console.error(e); }
    return o.apply(this, a);
  });
  // the end of anyone's turn in a strong wind: still flying, it falls (a mount the rider controls ends its flight with the rider's turn)
  function windFall(cur) {
    if (!H.windy() || !cur || !window.Terrain || !Terrain.airborne) return;
    let id = cur.id;
    if (isMemberId(id) && window.Mounts && Mounts.mountOf) { const mt = Mounts.mountOf(id); if (mt) { if (Mounts.independent && Mounts.independent(mt)) return; id = mt; } }
    if (Terrain.airborne(id)) Terrain.fall(id, 'a strong wind: a flying creature must land at the end of its turn');
  }
  // the end of the character's turn: suffocation
  wrap('nextTurn', function (o, a) {
    try { if (S.combat.active) windFall(S.combat.order[S.combat.turn]); } catch (e) { console.error(e); }
    try { const cur = S.combat.active ? S.combat.order[S.combat.turn] : null; if (cur && String(cur.id) === String(P.activeId) && peek().choking !== undefined && (parseInt($('charHP').value) || 0) > 0 && exh() < 6) { changeExhaustion(1); st().choking = (st().choking || 0) + 1; logMsg(`😶‍🌫️ ${who()} ${verbFor(who(), 'is')} suffocating: 1 Exhaustion level at the end of the turn (${st().choking} from suffocating).`); } } catch (e) { console.error(e); }
    return o.apply(this, a);
  });
  // a Long Rest does not take off Exhaustion that thirst or hunger still holds
  wrap('takeLongRest', function (o, a) {
    const before = exh(), held = Math.min(H.locked(), before);
    const keep = stressFx().map(x => Object.assign({}, x, { rounds: x.rounds == null ? null : x.rounds - 8 * 600 })).filter(x => x.rounds == null || x.rounds > 0);
    const res = o.apply(this, a);
    try { stressEnd('the rest'); keep.forEach(x => { if (!(S.effects || []).some(y => y.stress === x.stress)) (S.effects = S.effects || []).push(x); }); } catch (e) { console.error(e); }   // 8 hours of a long-term effect pass
    try { if (held && exh() < held) { S.exhaustion = held; logMsg(`⚠️ ${whose(who(), 'Your')} Exhaustion stays at ${held}: it comes from thirst or hunger, and a rest does not remove it until they drink or eat a full day's amount (⚠️ Hazards).`); redraw(); } } catch (e) { console.error(e); }
    return res;
  });
  wrap('endCombat', function (o, a) { try { (S.enemies || []).forEach(e => { if (e.hp <= 0) delete e.burning; }); } catch (e) {} return o.apply(this, a); });
  // a short-term mental stress effect lasts 1d10 minutes: any rest outlasts it
  function stressEnd(why) { const gone = []; Object.keys(S.conditions || {}).forEach(k => { const c = S.conditions[k]; if (c && typeof c === 'object' && c.source === STRESS && !c.mon) { delete S.conditions[k]; gone.push(cap(k)); } }); if (gone.length) logMsg(`⌛ ${who()}: ${gone.join(', ')} from mental stress ends (${why}).`); }
  wrap('takeShortRest', function (o, a) { try { stressEnd('the rest'); } catch (e) { console.error(e); } return o.apply(this, a); });
  // heavy precipitation or a sandstorm: Disadvantage on Wisdom (Perception) checks (js/character.js quickRoll asks FX.disFor)
  if (FX.disFor) { const d0 = FX.disFor; FX.disFor = function (k) { const out = (d0.apply(this, arguments) || []).slice(); if (k === 'skill_perception') H.perceptionDis().forEach(x => { if (!out.includes(x)) out.push(x); }); return out; }; }
})();
