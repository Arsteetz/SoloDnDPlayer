// =====================================================================
// DOWNTIME, LIFESTYLE AND SERVICES (gap analysis nice-to-have, PHB 2024 chapter 6 "Lifestyle Expenses" and
// "Services", p. 230-231; DMG 2024 p. 49 "Training to Gain Levels").
// The 🏠 Downtime button among a character's buttons opens one window; costs come out of each character's own purse
// (with change, js/gear.js), and a character who can't pay is named and skipped.
//   Lifestyle   Wretched (free), Squalid 1 SP, Poor 2 SP, Modest 1 GP, Comfortable 2 GP, Wealthy 4 GP,
//               Aristocratic 10 GP a day, for the members you tick and the days you give. The lifestyle chosen is
//               kept on the sheet.
//   Food, drink and lodging   meals and an inn's night by lifestyle, ale, bread, cheese, wine.
//   Travel      coach between towns 3 CP a mile, within a city 1 CP a mile, a toll 1 CP, ship's passage 1 SP a mile.
//   Hirelings   skilled 2 GP a day, untrained 2 SP a day, a messenger 2 CP a mile.
//   Spellcasting services   by spell level: cantrip 30 GP, 1st 50 GP, 2nd 200 GP, 3rd 300 GP, 4th-5th 2,000 GP,
//               6th-8th 20,000 GP, 9th 100,000 GP, plus the price of any costly component; the window says where
//               such a caster is found. For the character on screen, Remove Curse or Dispel Evil and Good ends
//               Demonic Possession, and Heal or Lesser Restoration ends Sight Rot (js/afflictions.js); other spells'
//               effects are yours to apply.
//   Training to gain levels (DMG variant)   2-4: 10 days, 20 GP; 5-10: 20 days, 40 GP; 11-16: 30 days, 60 GP;
//               17-20: 40 days, 80 GP. Paid and logged; the level-up itself stays on the Character tab.
//   Downtime.LIFESTYLE, Downtime.spellCost(level), Downtime.lifestyle(key, days, ids), Downtime.buy(key, n),
//   Downtime.service(key, n, m), Downtime.spellcasting(spellName), Downtime.train(level), Downtime.open()
// =====================================================================
(function () {
  if (!window.Gear || typeof P === 'undefined') return;
  const D = window.Downtime = {};
  const who = () => $('charName').value || 'You';
  D.LIFESTYLE = { wretched: ['Wretched', 0], squalid: ['Squalid', 10], poor: ['Poor', 20], modest: ['Modest', 100], comfortable: ['Comfortable', 200], wealthy: ['Wealthy', 400], aristocratic: ['Aristocratic', 1000] };
  // Food, Drink and Lodging (cp)
  D.GOODS = {
    ale: ['Ale (mug)', 4], bread: ['Bread (loaf)', 2], cheese: ['Cheese (wedge)', 10], wine: ['Wine (bottle), common', 20], fineWine: ['Wine (bottle), fine', 1000],
    innSqualid: ['Inn stay (a day), squalid', 7], innPoor: ['Inn stay (a day), poor', 10], innModest: ['Inn stay (a day), modest', 50], innComfortable: ['Inn stay (a day), comfortable', 80], innWealthy: ['Inn stay (a day), wealthy', 200], innAristocratic: ['Inn stay (a day), aristocratic', 400],
    mealSqualid: ['Meal, squalid', 1], mealPoor: ['Meal, poor', 2], mealModest: ['Meal, modest', 10], mealComfortable: ['Meal, comfortable', 20], mealWealthy: ['Meal, wealthy', 30], mealAristocratic: ['Meal, aristocratic', 60],
  };
  // Travel and Hirelings (cp per unit): [label, cp, unit, per-day?]
  D.SERVICES = {
    coach: ['Coach ride between towns', 3, 'mile'], coachCity: ['Coach ride within a city', 1, 'mile'], toll: ['Road or gate toll', 1, 'toll'], ship: ["Ship's passage", 10, 'mile'],
    skilled: ['Skilled hireling', 200, 'day', true], untrained: ['Untrained hireling', 20, 'day', true], messenger: ['Messenger', 2, 'mile'],
  };
  const SPELL = [[0, 'Village, town, or city', 3000], [1, 'Village, town, or city', 5000], [2, 'Village, town, or city', 20000], [3, 'Town or city only', 30000], [4, 'Town or city only', 200000], [5, 'Town or city only', 200000], [6, 'City only', 2000000], [7, 'City only', 2000000], [8, 'City only', 2000000], [9, 'City only', 10000000]];
  D.spellCost = lvl => { const r = SPELL[Math.max(0, Math.min(9, parseInt(lvl) || 0))]; return { where: r[1], cp: r[2] }; };
  const TRAIN = [[2, 4, 10, 2000], [5, 10, 20, 4000], [11, 16, 30, 6000], [17, 20, 40, 8000]];
  D.training = lvl => { lvl = parseInt(lvl) || 2; const r = TRAIN.find(t => lvl >= t[0] && lvl <= t[1]); return r ? { days: r[2], cp: r[3] } : null; };
  const busy = () => S.combat && S.combat.active ? 'not during a fight' : '';
  const refresh = () => { if (typeof saveData === 'function') saveData(); if (typeof renderInventory === 'function') renderInventory(); if (typeof renderPlay === 'function') renderPlay(); };
  // pay as the character on screen; logs a refusal
  const pay = (cp, what) => { if (Gear.pay(cp)) return true; logMsg(`🚫 ${who()} can't afford ${what} (${Gear.price(cp)}).`); return false; };

  D.lifestyle = (key, days, ids) => {
    if (busy()) { logMsg(`🚫 Lifestyle: ${busy()}.`); return null; }
    const L = D.LIFESTYLE[key]; days = Math.max(1, parseInt(days) || 1); if (!L) return null;
    ids = ids && ids.length ? ids : [P.activeId];
    const paid = ids.map(id => asMember(id, () => {
      if (!S.fx) S.fx = {};
      const cp = L[1] * days;
      if (cp && !pay(cp, `${days} day${days === 1 ? '' : 's'} of a ${L[0]} lifestyle`)) return false;
      S.fx.lifestyle = key; logMsg(`🏠 **${who()}** ${verbFor(who(), 'lives')} a ${L[0]} lifestyle for ${days} day${days === 1 ? '' : 's'}${cp ? `: ${Gear.price(cp)}` : ' (free: chance and charity)'}.`);
      refresh(); return true;
    }));
    return paid;
  };
  D.buy = (key, n) => {
    const g = D.GOODS[key]; n = Math.max(1, parseInt(n) || 1); if (!g) return false;
    if (!pay(g[1] * n, `${n > 1 ? n + ' × ' : ''}${g[0]}`)) return false;
    logMsg(`🍺 **${who()}** ${verbFor(who(), 'pays')} ${Gear.price(g[1] * n)} for ${n > 1 ? n + ' × ' : ''}${g[0]}.`); refresh(); return true;
  };
  D.service = (key, n, days) => {
    const s = D.SERVICES[key]; if (!s) return false; n = Math.max(1, parseInt(n) || 1); days = s[3] ? Math.max(1, parseInt(days) || 1) : 1;
    const cp = s[1] * n * days, what = s[3] ? `${n} ${s[0].toLowerCase()}${n === 1 ? '' : 's'} for ${days} day${days === 1 ? '' : 's'}` : `${s[0]} (${n} ${s[2]}${n === 1 ? '' : 's'})`;
    if (!pay(cp, what)) return false;
    logMsg(`🧾 **${who()}** ${verbFor(who(), 'pays')} ${Gear.price(cp)}: ${what}.`); refresh(); return true;
  };
  D.spellcasting = spellName => {
    if (busy()) { logMsg(`🚫 Spellcasting services: ${busy()}.`); return false; }
    let info = null; try { info = SRDEngine.findSpell(spellName); } catch (e) {}
    if (!info) { logMsg(`🚫 ${spellName || 'That'} isn't a spell the app knows.`); return false; }
    const lvl = parseInt(info.level) || 0, c = D.spellCost(lvl);
    const comp = window.Components && Components.costly ? Components.costly(info).reduce((t, p) => t + (p.gp || 0), 0) * 100 : 0;
    const cp = c.cp + comp;
    if (!pay(cp, `a casting of ${info.name}`)) return false;
    logMsg(`✨ **${who()}** ${verbFor(who(), 'pays')} ${Gear.price(cp)} to have ${info.name} cast (${lvl ? 'level ' + lvl : 'cantrip'}: ${Gear.price(c.cp)}${comp ? ` plus ${Gear.price(comp)} of components` : ''}; ${c.where.toLowerCase()}).`);
    const A = window.Afflictions, st = A && A.state ? A.state() : {};
    if (/^(remove curse|dispel evil and good)$/i.test(info.name) && st.possession) A.cure('possession', info.name);
    if (/^(heal|lesser restoration)$/i.test(info.name) && st.sightrot) A.cure('sightrot', info.name);
    refresh(); return true;
  };
  D.train = level => {
    if (busy()) { logMsg(`🚫 Training: ${busy()}.`); return false; }
    const t = D.training(level); if (!t) return false;
    if (!pay(t.cp, `training for level ${level}`)) return false;
    logMsg(`📚 **${who()}** ${verbFor(who(), 'trains')} for level ${level}: ${t.days} days, ${Gear.price(t.cp)} (DMG variant: Training to Gain Levels). Take the level on the Character tab when it is done.`);
    refresh(); return true;
  };

  // ---------- the window ----------
  D.open = () => {
    const people = P.members.filter(m => !m.summon && !(typeof memberDead === 'function' && memberDead(m))), cur = (S.fx || {}).lifestyle || 'modest';
    const opt = (o, sel) => Object.keys(o).map(k => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(o[k][0])} (${Gear.price(o[k][1])}${o === D.SERVICES ? ' a ' + o[k][2] : o === D.LIFESTYLE ? ' a day' : ''})</option>`).join('');
    let lvl = 2; try { lvl = Math.min(20, charLevel() + 1); } catch (e) {}
    openModal('🏠 Downtime', `
      <div class="tiny"><strong>Lifestyle</strong> <select id="dtLife">${opt(D.LIFESTYLE, cur)}</select> for <input id="dtDays" type="number" min="1" value="7" style="width:50px"> days, for ${people.map(m => `<label><input type="checkbox" data-dtwho="${esc(String(m.id))}" checked> ${esc(memberName(m))}</label>`).join(' ')} <button class="mini-btn" id="dtLifeGo">Pay</button></div>
      <div class="tiny" style="margin-top:6px"><strong>Food, drink and lodging</strong> <select id="dtGood">${opt(D.GOODS, 'ale')}</select> × <input id="dtGoodN" type="number" min="1" value="1" style="width:44px"> <button class="mini-btn" id="dtGoodGo">Buy</button></div>
      <div class="tiny" style="margin-top:6px"><strong>Travel and hirelings</strong> <select id="dtSvc">${opt(D.SERVICES, 'coach')}</select> × <input id="dtSvcN" type="number" min="1" value="1" style="width:50px"> <span id="dtSvcDays">for <input id="dtSvcD" type="number" min="1" value="1" style="width:44px"> days</span> <button class="mini-btn" id="dtSvcGo">Pay</button></div>
      <div class="tiny" style="margin-top:6px"><strong>Spellcasting services</strong> <input id="dtSpell" list="dtSpells" placeholder="Spell name" style="width:160px"><datalist id="dtSpells">${(SRDEngine.SPELLS ? Object.values(SRDEngine.SPELLS) : []).map(s => `<option value="${esc(s.name)}"></option>`).join('')}</datalist> <button class="mini-btn" id="dtSpellGo">Pay a caster</button> <span class="muted">Cantrip 30 GP, 1st 50, 2nd 200, 3rd 300, 4th-5th 2,000, 6th-8th 20,000, 9th 100,000, plus costly components.</span></div>
      <div class="tiny" style="margin-top:6px"><strong>Training to gain a level</strong> (DMG variant) level <input id="dtLvl" type="number" min="2" max="20" value="${lvl}" style="width:44px"> <button class="mini-btn" id="dtTrain">Pay and train</button></div>
      <p class="tiny muted" style="margin-top:6px">Everything is paid from ${esc(whose(who()))} purse, except the lifestyle, which each ticked member pays from their own.</p>`);
    const showDays = () => { const s = D.SERVICES[$('dtSvc').value]; $('dtSvcDays').style.display = s && s[3] ? '' : 'none'; };
    $('dtSvc').onchange = showDays; showDays();
    $('dtLifeGo').onclick = () => { const ids = [...document.querySelectorAll('#modalContent [data-dtwho]')].filter(x => x.checked).map(x => P.members.find(m => String(m.id) === x.dataset.dtwho).id), k = $('dtLife').value, d = $('dtDays').value; closeModal(); D.lifestyle(k, d, ids); };
    $('dtGoodGo').onclick = () => { const k = $('dtGood').value, n = $('dtGoodN').value; closeModal(); D.buy(k, n); };
    $('dtSvcGo').onclick = () => { const k = $('dtSvc').value, n = $('dtSvcN').value, d = $('dtSvcD').value; closeModal(); D.service(k, n, d); };
    $('dtSpellGo').onclick = () => { const s = $('dtSpell').value; closeModal(); D.spellcasting(s); };
    $('dtTrain').onclick = () => { const l = $('dtLvl').value; closeModal(); D.train(l); };
  };
  D.extras = () => [{ id: 'fx:Downtime', name: 'Downtime', cost: 'free', own: true, icon: '🏠', text: 'Lifestyle expenses, food and lodging, travel, hirelings, paid spellcasting, training.', run: D.open }];
})();
