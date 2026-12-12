// =====================================================================
// CURSES AND MAGICAL CONTAGIONS (gap analysis nice-to-have, DMG 2024 chapter 3, pp. 60-61).
// The 🦠 Curses & contagions button among a character's buttons, for the character on screen:
//   Demonic Possession  DC 15 Charisma save or possessed. Whenever the character rolls a 1 on a d20 Test, the demon
//                       takes control (you or the oracle decide what it does); at the end of each of the character's
//                       later turns, a DC 15 Charisma save regains control. After a Long Rest, a DC 15 Charisma save
//                       ends it. Remove Curse, Dispel Evil and Good or similar magic ends it (a button).
//   Cackle Fever        Humanoids, not gnomes. 1d4 days after infection: 1 Exhaustion level that lasts until the
//                       contagion ends (a Long Rest does not take it off). While Exhausted, damage other than Psychic
//                       calls for a DC 15 Constitution save: on a failure 1d10 Psychic damage and Incapacitated with
//                       laughter, a new save at the end of each of the character's turns, over after 1 minute (10
//                       turns, or the end of the fight). After each Long Rest a DC 15 Constitution save; three
//                       successes end it, and the character is then immune for a year. Catching it from someone:
//                       DC 10 Constitution save.
//   Sewer Plague        DC 11 Constitution save when exposed. 1d4 days later: 1 Exhaustion level. While Exhausted,
//                       Hit Dice heal half, and a Long Rest neither restores Hit Points nor removes Exhaustion. Each
//                       dawn a DC 11 Constitution save: failure +1 Exhaustion, success -1; at 0 the plague ends.
//   Sight Rot           DC 15 Constitution save or Blinded until it ends. Heal, Lesser Restoration or similar magic
//                       ends it (a button). Ointment (Herbalism Kit proficiency, 1 hour) suppresses it for 24 hours;
//                       three doses end it.
//   Rest and recuperation: 5 days of rest, then a DC 15 Constitution save: Advantage on the saves against contagions
//   until the next dawn has passed.
// Days are yours to call ("A day passes, dawn"): onsets count down, the plague's dawn save is rolled and ointment wears
// off. Kept per character in S.fx.aff. Spreading the contagions between creatures is yours to call (the Exposed buttons).
//   Afflictions.state()      the character's afflictions
//   Afflictions.expose(key, opts)   key: possession | cackle | plague | sightrot; opts.noSave: infected outright
//   Afflictions.cure(key, why), Afflictions.day(), Afflictions.recuperate(), Afflictions.ointment(), Afflictions.open()
// =====================================================================
(function () {
  if (!window.FX) return;
  const A = window.Afflictions = {};
  const who = () => $('charName').value || 'You';
  const st = () => { if (!S.fx) S.fx = {}; return S.fx.aff || (S.fx.aff = {}); };
  const peek = () => (S.fx && S.fx.aff) || {};
  A.state = () => peek();
  const exh = () => parseInt(S.exhaustion) || 0;
  const redraw = () => { if (typeof saveData === 'function') saveData(); if (typeof renderConditions === 'function') renderConditions(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render && S.combat && S.combat.active) Battle.render(); };
  const NAME = { possession: 'Demonic Possession', cackle: 'Cackle Fever', plague: 'Sewer Plague', sightrot: 'Sight Rot' };
  const CONTAGION = ['cackle', 'plague', 'sightrot'];

  // a saving throw of the character on screen, with extra Advantage reasons
  function save(abil, dc, label, extra) { return pcSaveLog(abil, dc, label, { reasons: extra || [] }).ok; }
  const recup = () => peek().recup ? ['rest and recuperation'] : [];
  const conSave = (dc, what) => save('con', dc, what, recup());
  const isGnome = () => /gnome/i.test(($('charRace') || {}).value || '');

  // ---------- catching one ----------
  A.expose = (key, opts = {}) => {
    const s = st();
    if (!NAME[key]) return false;
    if (s[key]) { logMsg(`🦠 ${who()} already ${verbFor(who(), 'has')} ${NAME[key]}.`); return false; }
    if (key === 'cackle' && (isGnome() || s.cackleImmune)) { logMsg(`🦠 ${who()} can't catch Cackle Fever (${isGnome() ? 'gnomes are strangely immune' : 'immune for a year after beating it'}).`); return false; }
    if (!opts.noSave) {
      const ok = key === 'possession' ? save('cha', 15, 'Demonic Possession') : conSave(key === 'cackle' ? 10 : key === 'plague' ? 11 : 15, NAME[key]);
      if (ok) { logMsg(`✅ ${who()} ${verbFor(who(), 'resists')} ${NAME[key]}.`); redraw(); return false; }
    }
    if (key === 'possession') { s.possession = { control: false }; logMsg(`😈 **${who()} ${verbFor(who(), 'is')} possessed** by a bodiless demonic entity. On any natural 1 on a d20 Test it takes control. A Long Rest brings a DC 15 Charisma save to end it; Remove Curse or Dispel Evil and Good ends it.`); }
    else if (key === 'sightrot') { s.sightrot = { doses: 0, hidden: 0 }; setCondition('blinded', true, 'Sight Rot'); logMsg(`👁️ **${who()} ${verbFor(who(), 'has')} Sight Rot**: Blinded until it ends (Heal, Lesser Restoration, or three doses of ointment).`); }
    else { const d = rollDice('1d4').total; s[key] = { onset: d, saves: 0 }; logMsg(`🦠 **${who()} ${verbFor(who(), 'is')} infected with ${NAME[key]}**: it shows in ${d} day${d === 1 ? '' : 's'} (A day passes, in 🦠 Curses & contagions).`); }
    redraw(); return true;
  };
  function onset(key) {
    const s = st(), c = s[key]; if (!c || !c.onset) return;
    c.onset--; if (c.onset > 0) return;
    delete c.onset; changeExhaustion(1); if (key === 'plague') c.fresh = true;            // its first dawn save is the next dawn
    if (key === 'cackle') { c.fever = 1; logMsg(`🤒 ${NAME.cackle} shows: **${who()}** ${verbFor(who(), 'gains')} 1 Exhaustion level that lasts until the fever ends, and damage other than Psychic may set off uncontrollable laughter.`); }
    else logMsg(`🤢 ${NAME.plague} shows: **${who()}** ${verbFor(who(), 'gains')} 1 Exhaustion level. While Exhausted, Hit Dice heal half and a Long Rest neither restores Hit Points nor removes Exhaustion.`);
  }
  const active = key => { const c = peek()[key]; return !!c && !c.onset; };
  A.cure = (key, why) => {
    const s = st(), c = s[key]; if (!c) return false;
    if (key === 'cackle' && c.fever && exh() > 0) changeExhaustion(-1);
    if (key === 'cackle' && c.laughing) setCondition('incapacitated', false);
    if (key === 'sightrot' && S.conditions.blinded && S.conditions.blinded.source === 'Sight Rot') setCondition('blinded', false);
    delete s[key];
    logMsg(`✨ ${NAME[key]} ends on ${who()}${why ? ` (${why})` : ''}.`);
    redraw(); return true;
  };

  // ---------- days ----------
  A.day = () => {
    const s = st();
    logMsg(`🌅 **A day passes for ${who()}** (dawn).`);
    ['cackle', 'plague'].forEach(k => { if (s[k] && s[k].onset) onset(k); });
    if (active('plague') && !s.plague.fresh) {
      if (conSave(11, 'Sewer Plague, at dawn')) { if (exh() > 0) changeExhaustion(-1); if (exh() === 0) A.cure('plague', 'fought off'); }
      else changeExhaustion(1);
    }
    if (s.plague) delete s.plague.fresh;
    if (s.sightrot && s.sightrot.hidden) {
      s.sightrot.hidden--;
      if (!s.sightrot.hidden) { if (s.sightrot.doses >= 3) A.cure('sightrot', 'three doses of ointment, 72 hours'); else { setCondition('blinded', true, 'Sight Rot'); logMsg(`👁️ The ointment wears off: ${who()} ${verbFor(who(), 'is')} Blinded by Sight Rot again (${s.sightrot.doses} of 3 doses).`); } }
    }
    if (s.recup) { if (s.recup > 1) s.recup--; else delete s.recup; }
    redraw();
  };
  A.recuperate = () => { const ok = conSave(15, 'rest and recuperation, 5 days'); if (ok) { st().recup = 2; logMsg(`🛏️ ${who()} ${verbFor(who(), 'has')} Advantage on saves against magical contagions until the next dawn has passed.`); } redraw(); return ok; };
  A.ointment = () => {
    const c = peek().sightrot; if (!c) return false;
    if (!(window.Tools && Tools.isProf('Herbalism Kit'))) { logMsg(`🚫 Making the ointment takes proficiency with the Herbalism Kit (🧰 Tools).`); return false; }
    if (!(Tools.carries && Tools.carries('Herbalism Kit'))) { logMsg(`🚫 ${who()} ${verbFor(who(), 'needs')} a Herbalism Kit in the Inventory.`); return false; }
    if (c.hidden) { logMsg(`🚫 The last dose still works (until the next dawn).`); return false; }
    c.doses++; c.hidden = 1; if (S.conditions.blinded && S.conditions.blinded.source === 'Sight Rot') setCondition('blinded', false);
    logMsg(`🌿 **${who()}** ${verbFor(who(), 'makes')} and ${verbFor(who(), 'applies')} a dose of ointment (1 hour): Sight Rot is suppressed for 24 hours (dose ${c.doses} of 3).`);
    redraw(); return true;
  };

  // ---------- hooks ----------
  // a natural 1 on any d20 Test of a possessed character: the demon takes control
  wrap('d20Test', function (o, a) {
    const r = o.apply(this, a);
    try { const p = peek().possession; if (p && !p.control && r && r.roll === 1 && !r.autoFail) { p.control = true; p.fresh = !!(S.combat && S.combat.active && String((S.combat.order[S.combat.turn] || {}).id) === String(P.activeId)); r.notes.push('😈 a natural 1: the demon takes control'); setTimeout(() => { logMsg(`😈 **The demon takes control of ${pron(who(), 'you', who())}**: it decides what ${pron(who(), 'you', 'they')} do (you or the 🔮 oracle). A DC 15 Charisma save at the end of each of ${pron(who(), 'your', 'their')} turns regains control.`); redraw(); }, 0); } } catch (e) {}
    return r;
  });
  // the end of the character's turn: possession and laughter
  wrap('nextTurn', function (o, a) {
    try {
      const cur = S.combat && S.combat.active ? S.combat.order[S.combat.turn] : null, me = cur && String(cur.id) === String(P.activeId) && (parseInt($('charHP').value) || 0) > 0;
      if (me) {
        const s = peek();
        if (s.possession && s.possession.control && s.possession.fresh) delete s.possession.fresh;
        else if (s.possession && s.possession.control && save('cha', 15, 'Demonic Possession, regain control')) { s.possession.control = false; logMsg(`🙂 ${who()} ${verbFor(who(), 'regains')} control from the demon.`); }
        const c = s.cackle;
        if (c && c.laughing) {
          c.laughing--;
          if (!c.laughing) { setCondition('incapacitated', false); logMsg(`😮‍💨 ${who()} ${verbFor(who(), 'stops')} laughing (1 minute).`); }
          else if (conSave(15, 'Cackle Fever, laughter')) { c.laughing = 0; setCondition('incapacitated', false); }
        }
      }
    } catch (e) { console.error(e); }
    return o.apply(this, a);
  });
  wrap('endCombat', function (o, a) { try { const c = peek().cackle; if (c && c.laughing) { c.laughing = 0; if (S.conditions.incapacitated) setCondition('incapacitated', false); } } catch (e) {} return o.apply(this, a); });
  // damage other than Psychic while the fever has the character Exhausted: laughter
  let lastTypes = null, inLaugh = false;
  const inc = FX.incoming;
  if (typeof inc === 'function') FX.incoming = function (parts) { try { lastTypes = (parts || []).filter(x => x && x.amount > 0).map(x => String(x.type || '').toLowerCase()); Promise.resolve().then(() => { lastTypes = null; }); } catch (e) {} return inc.apply(this, arguments); };
  wrap('damagePlayer', function (o, a) {
    const res = o.apply(this, a);
    try {
      const c = peek().cackle, psychic = (lastTypes && lastTypes.length && lastTypes.every(t => t === 'psychic')) || /psychic/i.test(String(a[1] || ''));
      if (!inLaugh && c && c.fever && !c.laughing && exh() > 0 && (parseInt(a[0]) || 0) > 0 && !psychic && (parseInt($('charHP').value) || 0) > 0) {
        if (!conSave(15, 'Cackle Fever, laughter')) {
          const r = rollDice('1d10'); logMsg(`🤣 **${who()} ${verbFor(who(), 'laughs')} uncontrollably**: ${r.text} = ${r.total} Psychic damage, Incapacitated (a DC 15 Constitution save at the end of each turn ends it; 1 minute at most).`);
          inLaugh = true; try { o.call(this, r.total, 'Cackle Fever (Psychic)'); } finally { inLaugh = false; }
          c.laughing = 10; setCondition('incapacitated', true, 'Cackle Fever'); redraw();
        }
      }
    } catch (e) { console.error(e); }
    return res;
  });
  // Sewer Plague: Hit Dice heal half while Exhausted (the Short Rest window)
  let resting = false;
  wrap('takeShortRest', function (o, a) { resting = true; const p = o.apply(this, a); if (p && p.then) p.then(() => { resting = false; }, () => { resting = false; }); else resting = false; return p; });
  wrap('healHP', function (o, a) { if (resting && active('plague') && exh() > 0) { const n = Math.floor((parseInt(a[0]) || 0) / 2); logMsg(`🤢 Sewer Plague: the Hit Die heals half (${n}).`); return o.call(this, n); } return o.apply(this, a); });
  // Long Rest: the plague's restlessness, the fever's held level, and the saves
  wrap('takeLongRest', function (o, a) {
    const s = peek(), before = exh(), hp = $('charHP').value, temp = $('charTempHP').value, restless = active('plague') && before > 0;
    const res = o.apply(this, a);
    try {
      if (restless) { S.exhaustion = before; $('charHP').value = hp; $('charTempHP').value = temp; logMsg(`🤢 Sewer Plague: the rest restores no Hit Points and removes no Exhaustion for ${who()} (Exhaustion ${before}).`); }
      else if (s.cackle && s.cackle.fever) { const held = Math.min(before, 1 + (window.Hazards && Hazards.locked ? Hazards.locked() : 0)); if (exh() < held) { S.exhaustion = held; logMsg(`🤒 Cackle Fever holds 1 Exhaustion level until the fever ends (Exhaustion ${held}).`); } }
      if (s.cackle && s.cackle.fever) { if (conSave(15, 'Cackle Fever, after a Long Rest')) { s.cackle.saves = (s.cackle.saves || 0) + 1; if (s.cackle.saves >= 3) { A.cure('cackle', 'three successful saves'); st().cackleImmune = true; logMsg(`🛡️ ${who()} ${verbFor(who(), 'is')} immune to Cackle Fever for a year.`); } else logMsg(`🤒 ${s.cackle.saves} of 3 saves against Cackle Fever.`); } }
      if (s.possession && save('cha', 15, 'Demonic Possession, after a Long Rest')) A.cure('possession', 'a successful save after a Long Rest');
      redraw();
    } catch (e) { console.error(e); }
    return res;
  });

  // ---------- the window ----------
  A.open = () => {
    const s = peek(), B = [];
    const b = (k, title, text) => B.push(`<button class="modal-choice-btn" data-a="${k}"><strong>${title}</strong><span>${text}</span></button>`);
    const line = k => { const c = s[k]; if (!c) return ''; if (c.onset) return `incubating, shows in ${c.onset} day${c.onset === 1 ? '' : 's'}`; if (k === 'possession') return c.control ? 'the demon is in control' : 'possessed, in control'; if (k === 'cackle') return `${c.saves || 0} of 3 saves${c.laughing ? ', laughing' : ''}`; if (k === 'sightrot') return `${c.doses} of 3 doses${c.hidden ? ', suppressed' : ''}`; return 'active'; };
    const now = Object.keys(NAME).filter(k => s[k]).map(k => `${NAME[k]} (${line(k)})`);
    Object.keys(NAME).forEach(k => {
      if (s[k]) b(`cure:${k}`, `✨ ${NAME[k]} ends`, k === 'possession' ? 'Remove Curse, Dispel Evil and Good, or any magic that removes a curse.' : k === 'sightrot' ? 'Heal, Lesser Restoration or similar magic.' : 'Magic that ends a disease, or you say so.');
      else { b(`exp:${k}`, `🦠 Exposed to ${NAME[k]}`, k === 'possession' ? 'A DC 15 Charisma save or possessed.' : k === 'cackle' ? 'Near an infected creature: DC 10 Constitution save (gnomes are immune).' : k === 'plague' ? 'Wounded by a carrier or touching filth: DC 11 Constitution save.' : 'Tainted water: DC 15 Constitution save or Blinded.'); if (k !== 'possession') b(`inf:${k}`, `☣️ Infected with ${NAME[k]}`, 'No save (a tainted potion, or it was decided).'); }
    });
    if (s.sightrot) b('oint', '🌿 Apply ointment', 'Herbalism Kit proficiency, 1 hour: suppresses Sight Rot for 24 hours. Three doses end it.');
    if (CONTAGION.some(k => s[k])) b('recup', '🛏️ 5 days of rest and recuperation', 'DC 15 Constitution save: Advantage on saves against contagions until the next dawn has passed.');
    b('day', '🌅 A day passes (dawn)', 'Incubation counts down, the Sewer Plague dawn save, ointment wears off.');
    openModal('🦠 Curses & contagions', `<p class="muted">For ${esc(who())}. ${now.length ? esc(now.join('; ')) : 'Nothing at the moment.'}${s.recup ? ' Advantage on contagion saves (recuperation).' : ''}</p>` + B.join(''));
    document.querySelectorAll('#modalContent button[data-a]').forEach(x => { x.onclick = () => { closeModal(); const [k, v] = x.dataset.a.split(':');
      if (k === 'cure') A.cure(v, 'by magic or as you decided'); else if (k === 'exp') A.expose(v); else if (k === 'inf') A.expose(v, { noSave: true }); else if (k === 'oint') A.ointment(); else if (k === 'recup') A.recuperate(); else if (k === 'day') A.day(); }; });
  };
  A.extras = () => {
    const s = peek(), on = Object.keys(NAME).filter(k => s[k]);
    return [{ id: 'fx:Afflictions', name: on.length ? `Curses & contagions (${on.length})` : 'Curses & contagions', cost: 'free', own: true, icon: '🦠', text: on.length ? on.map(k => NAME[k]).join(', ') + '.' : 'Demonic Possession, Cackle Fever, Sewer Plague, Sight Rot.', run: A.open }];
  };
})();
