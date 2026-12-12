// =====================================================================
// TRAPS (gap analysis nice-to-have, DMG 2024 chapter 3 "Traps", pp. 100-103).
// The 🪤 Traps button among a character's buttons opens the eight sample traps as rules, scaled by the levels table
// of each trap (the tier follows the level of the character on screen; you can pick another):
//   Collapsing Roof, Falling Net, Fire-Casting Statue, Hidden Pit, Poisoned Darts, Poisoned Needle, Rolling Stone,
//   Spiked Pit.
//   - Search / Study: the character on screen makes the trap's check (Perception or Investigation, the DC from the
//     book). In a fight it is the Search or Study action. A success says how to get past it.
//   - Disarm: the trap's own way (cut the trip wire, wedge an Iron Spike, which uses one from the Inventory, deface the
//     glyph, plug the dart holes); the Poisoned Needle is a DC 15 Dexterity (Sleight of Hand) check, and a failure
//     springs it on the one who tried.
//   - Spring it: on the party members you tick (at first the front of the marching order, js/travel.js). Each one makes the save (Evasion, Bless, cover from nothing) and takes
//     the damage (resistances apply), and the conditions are set: Restrained under the Net (an "Escape the net"
//     button: an action, DC 10+ Strength (Athletics)), Prone under the Rolling Stone, Poisoned by the needle. A pit
//     has no save: the creature falls in (Feather Falling, js/gifts.js: no falling damage; a Spiked Pit's spikes still hurt).
//   - Foes on the table can be ticked too: they make the save with their own bonus (Spells.enemySave) and take the damage with
//     their resistances; the net, the stone and the needle set Restrained, Prone or Poisoned on them.
//   - Resetting: the Fire-Casting Statue resets every turn; the Poisoned Darts reset up to three times (four volleys);
//     every other trap is spent once sprung (the net is down, the pit's lid stays open), as is a disarmed one. The window
//     shows the state; "New trap" starts another of the same kind. Kept with the party (P.traps).
// The stone's 60-foot rolls and Initiative are yours to play.
//   Traps.LIST                         the traps, each with tiers [1-4, 5-10, 11-16, 17-20]
//   Traps.tier(level)                  0..3
//   Traps.search(key, tier), Traps.disarm(key, tier), Traps.spring(key, tier, memberIds)
//   Traps.open(key, tier)              the window
// =====================================================================
(function () {
  const TR = window.Traps = {};
  const who = () => $('charName').value || 'You';
  const tiers = rows => rows.map(r => Object.assign({}, r));
  // levels 1-4, 5-10, 11-16, 17-20
  TR.LIST = {
    roof: { name: 'Collapsing Roof', sev: 'Deadly', trigger: 'A creature crosses a trip wire', save: 'dex', half: true,
      tiers: tiers([{ dc: 13, dmg: [['2d10', 'Bludgeoning']] }, { dc: 15, dmg: [['4d10', 'Bludgeoning']] }, { dc: 17, dmg: [['10d10', 'Bludgeoning']] }, { dc: 19, dmg: [['18d10', 'Bludgeoning']] }]),
      after: 'Rubble turns the area into Difficult Terrain (by hand).', find: { act: 'Search', skill: 'perception', dc: 11, what: 'the trip wire and the unstable ceiling' }, fix: { how: 'cut the trip wire or step over it (no check)' } },
    net: { name: 'Falling Net', sev: 'Nuisance', trigger: 'A creature crosses a trip wire', save: 'dex', cond: 'restrained', escape: true,
      tiers: tiers([{ dc: 10 }, { dc: 12 }, { dc: 14 }, { dc: 16 }]), after: 'A Huge or larger creature succeeds automatically. An action and a Strength (Athletics) check against the same DC frees yourself or a creature within reach.',
      find: { act: 'Search', skill: 'perception', dc: 11, what: 'the trip wire and the suspended Net' }, fix: { how: 'cut the trip wire or step over it (no check)' } },
    statue: { name: 'Fire-Casting Statue', sev: 'Deadly', trigger: 'A creature moves onto a pressure plate (or starts its turn there); resets each turn', save: 'dex', half: true,
      tiers: tiers([{ dc: 15, dmg: [['2d10', 'Fire']], area: '15-foot Cone' }, { dc: 15, dmg: [['4d10', 'Fire']], area: '30-foot Cone' }, { dc: 15, dmg: [['10d10', 'Fire']], area: '60-foot Cone' }, { dc: 15, dmg: [['18d10', 'Fire']], area: '120-foot Cone' }]),
      find: { act: 'Search', skill: 'perception', dc: 15, what: 'the pressure plate (or, within 5 feet of the statue, DC 10: a tiny glyph; Detect Magic shows Evocation)' }, fix: { how: 'wedge an Iron Spike under the pressure plate, or deface the found glyph with a sharp tool (an action)', spike: true } },
    pit: { name: 'Hidden Pit', sev: 'Nuisance', trigger: "A creature moves onto the pit's lid", fall: true,
      tiers: tiers([{ dmg: [['1d6', 'Bludgeoning']], depth: 10 }, { dmg: [['3d6', 'Bludgeoning']], depth: 30 }, { dmg: [['6d6', 'Bludgeoning']], depth: 60 }, { dmg: [['12d6', 'Bludgeoning']], depth: 120 }]),
      after: 'The lid stays open. Climbing out takes a Climb Speed, climbing gear or magic such as Spider Climb.', find: { act: 'Study', skill: 'investigation', dc: 15, what: 'the lid of the pit' }, fix: { how: 'wedge an Iron Spike between the lid and the floor (or hold it shut with Arcane Lock)', spike: true } },
    darts: { name: 'Poisoned Darts', sev: 'Deadly', trigger: 'A creature moves onto a pressure plate; resets up to three times', save: 'dex', darts: true,
      tiers: tiers([{ dc: 13, dmg: [['1d6', 'Poison']] }, { dc: 13, dmg: [['2d6', 'Poison']] }, { dc: 13, dmg: [['4d6', 'Poison']] }, { dc: 13, dmg: [['7d6', 'Poison']] }]),
      find: { act: 'Search', skill: 'perception', dc: 15, what: 'the dart holes in the walls, or the pressure plate' }, fix: { how: 'plug the holes with wax, cloth or detritus, or wedge an Iron Spike under the pressure plate' } },
    needle: { name: 'Poisoned Needle', sev: 'Nuisance', trigger: "A creature opens the lock improperly or fails to disarm it", save: 'con', half: true, cond: 'poisoned', condOnFail: true,
      tiers: tiers([{ dc: 11, dmg: [['1d10', 'Poison']] }, { dc: 13, dmg: [['2d10', 'Poison']] }, { dc: 15, dmg: [['4d10', 'Poison']] }, { dc: 17, dmg: [['10d10', 'Poison']] }]),
      after: 'Poisoned for 1 hour on a failure. A Knock spell opens the lock without triggering it.', find: { act: 'Search', skill: 'perception', dc: 15, what: 'the needle in the lock' }, fix: { how: 'a DC 15 Dexterity (Sleight of Hand) check, an action; a failure springs it', check: { skill: 'sleight', dc: 15 } } },
    stone: { name: 'Rolling Stone', sev: 'Deadly (levels 11-16), nuisance (17-20)', trigger: 'A creature moves onto a hidden pressure plate', save: 'dex', cond: 'prone', condOnFail: true,
      tiers: tiers([{ dc: 15, dmg: [['10d10', 'Bludgeoning']] }, { dc: 15, dmg: [['10d10', 'Bludgeoning']] }, { dc: 15, dmg: [['10d10', 'Bludgeoning']] }, { dc: 15, dmg: [['10d10', 'Bludgeoning']] }]),
      after: 'The stone (Initiative +8) rolls 60 feet a turn until it hits a wall; a creature it enters, or that enters it, saves again. An action and a DC 20 Strength (Athletics) check slow it by 15 feet. AC 17, HP 100, Damage Threshold 10.',
      find: { act: 'Study', skill: 'investigation', dc: 15, what: "the pressure plate's purpose" }, fix: { how: 'wedge an Iron Spike under the pressure plate', spike: true }, slow: true },
    spiked: { name: 'Spiked Pit', sev: 'Deadly', trigger: "A creature moves onto the pit's lid", fall: true,
      tiers: tiers([{ dmg: [['1d6', 'Bludgeoning'], ['2d8', 'Piercing']], depth: 10 }, { dmg: [['3d6', 'Bludgeoning'], ['3d8', 'Piercing']], depth: 30 }, { dmg: [['6d6', 'Bludgeoning'], ['8d8', 'Piercing']], depth: 60 }, { dmg: [['12d6', 'Bludgeoning'], ['13d8', 'Piercing']], depth: 120 }]),
      after: 'The lid stays open. Climbing out takes a Climb Speed, climbing gear or magic such as Spider Climb.', find: { act: 'Study', skill: 'investigation', dc: 15, what: 'the lid of the pit' }, fix: { how: 'wedge an Iron Spike between the lid and the floor (or hold it shut with Arcane Lock)', spike: true } },
  };
  // ---------- state: sprung, disarmed, resets left ----------
  const RESETS = { statue: Infinity, darts: 3 };
  const st = key => { P.traps = P.traps && typeof P.traps === 'object' ? P.traps : {}; P.traps[key] = P.traps[key] || { sprung: 0 }; return P.traps[key]; };
  TR.state = key => { const x = st(key); const left = RESETS[key] === undefined ? 0 : RESETS[key] - Math.max(0, x.sprung - 1);
    return { sprung: x.sprung, disarmed: !!x.disarmed, spent: !!x.disarmed || (x.sprung > 0 && left <= 0), resetsLeft: x.sprung ? Math.max(0, left) : RESETS[key] || 0 }; };
  TR.reset = key => { if (key) { if (P.traps) delete P.traps[key]; } else delete P.traps; if (typeof saveData === 'function') saveData(); return true; };
  const stateText = key => { const z = TR.state(key); if (z.disarmed) return 'disarmed'; if (!z.sprung) return 'armed'; if (!z.spent) return `sprung ${z.sprung}×, ${z.resetsLeft === Infinity ? 'resets every turn' : `${z.resetsLeft} reset${z.resetsLeft === 1 ? '' : 's'} left`}`; return RESETS[key] ? `sprung ${z.sprung}×: no resets left` : 'sprung: it does not reset'; };
  TR.tier = lvl => { lvl = parseInt(lvl) || 1; return lvl >= 17 ? 3 : lvl >= 11 ? 2 : lvl >= 5 ? 1 : 0; };
  const TIER_LABEL = ['levels 1-4', 'levels 5-10', 'levels 11-16', 'levels 17-20'];
  const myLevel = () => { try { return charLevel(); } catch (e) { return 1; } };
  const row = (t, k) => t.tiers[Math.max(0, Math.min(3, k === undefined || k === null ? TR.tier(myLevel()) : parseInt(k) || 0))];
  const SK = { perception: 'wis', investigation: 'int', sleight: 'dex', athletics: 'str' };

  // ---------- turns ----------
  const inFight = () => S.combat && S.combat.active && window.Battle;
  const actionWhy = () => { if (!inFight()) return ''; const t = Battle.turn(); if (String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId)) return 'it is not your turn'; return t.action && !(t.extraActions > 0) ? 'no action left this turn' : ''; };
  const spendAction = () => { if (!inFight()) return; const t = Battle.turn(); if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; };
  const redraw = () => { if (typeof saveData === 'function') saveData(); if (typeof renderPlay === 'function') renderPlay(); if (typeof refreshSheet === 'function') { try { refreshSheet(); } catch (e) {} } if (window.Battle && Battle.render && inFight()) Battle.render(); };

  // a skill check of the character on screen; returns the total (quickRoll logs it)
  const check = skill => quickRoll(SK[skill], false, skill);

  TR.search = (key, k) => {
    const t = TR.LIST[key]; if (!t) return null;
    const why = actionWhy(); if (why) { logMsg(`🚫 Can't ${t.find.act.toLowerCase()} now: ${why}.`); return null; }
    logMsg(`🔎 **${who()}** ${verbFor(who(), t.find.act === 'Study' ? 'studies' : 'searches')} for a trap (${t.name}): ${NAMES[t.find.skill]} DC ${t.find.dc}.`);
    const total = check(t.find.skill), ok = total >= t.find.dc; spendAction();
    logMsg(ok ? `✅ Found: ${t.find.what}. To get past it: ${t.fix.how}.` : `❌ Nothing found.`);
    redraw(); return ok;
  };
  const spikeLine = () => (S.inventory || []).find(i => (parseInt(i.qty) || 0) > 0 && /\b(iron )?spikes?\b/i.test(i.name) && !/spiked/i.test(i.name));
  TR.disarm = (key, k) => {
    const t = TR.LIST[key]; if (!t) return null;
    if (t.fix.check) {
      const why = actionWhy(); if (why) { logMsg(`🚫 Can't disarm now: ${why}.`); return null; }
      const hasTools = window.Tools && Tools.carries && Tools.carries("Thieves' Tools");
      logMsg(`🧷 **${who()}** ${verbFor(who(), 'tries')} to disarm the ${t.name}: Dexterity (${NAMES[t.fix.check.skill]}) DC ${t.fix.check.dc}${hasTools ? '' : ''}.`);
      const total = check(t.fix.check.skill), ok = total >= t.fix.check.dc; spendAction();
      if (ok) { st(key).disarmed = true; logMsg(`✅ The ${t.name} is disarmed.`); redraw(); return true; }
      logMsg(`❌ The attempt fails and springs the trap on ${who()}.`);
      TR.spring(key, k, [P.activeId]); return false;
    }
    if (t.fix.spike) {
      const s = spikeLine();
      if (s) { s.qty = (parseInt(s.qty) || 0) - 1; if (s.qty <= 0) S.inventory = S.inventory.filter(i => i !== s); if (typeof renderInventory === 'function') renderInventory(); st(key).disarmed = true; logMsg(`🔩 **${who()}** ${verbFor(who(), 'wedges')} an Iron Spike in place: the ${t.name} can't trigger.`); redraw(); return true; }
    }
    logMsg(`🛠️ ${t.name}: ${t.fix.how}.${t.fix.spike && !spikeLine() ? ' (No Iron Spikes in the Inventory.)' : ''}`);
    if (!(t.fix.spike && !spikeLine())) st(key).disarmed = true;
    redraw(); return true;
  };

  // ---------- springing it ----------
  function pcSave(abil, dc, label) { return pcSaveLog(abil, dc, label).ok; }
  function hurt(parts, label) {
    parts = parts.filter(x => x.amount > 0); const full = parts.reduce((s, x) => s + x.amount, 0); if (!full) return 0;
    const inc = window.FX && FX.incoming ? FX.incoming(parts, { attack: false, source: null }) : null;
    const take = inc ? inc.total : full;
    if (inc && inc.lines && inc.lines.length) logMsg(inc.lines.join('\n'));
    if (inc && (inc.notes || []).length) logMsg(`*${inc.notes.join('; ')}: ${who()} ${verbFor(who(), 'takes')} **${take}***`);
    if (take > 0) damagePlayer(take, label);
    return take;
  }
  TR.spring = (key, k, ids) => {
    const t = TR.LIST[key]; if (!t) return false;
    const r = row(t, k), mid = P.activeId, z = TR.state(key);
    if (z.spent) { logMsg(`🚫 The ${t.name} is ${z.disarmed ? 'disarmed' : 'already sprung and does not reset'}: "New trap" starts another one.`); return false; }
    const wanted = ids && ids.length ? ids : [mid];
    const foes = wanted.filter(id => /^e:/.test(String(id))).map(id => (S.enemies || []).find(e => 'e:' + e.id === String(id))).filter(e => e && e.hp > 0);
    const list = wanted.filter(id => !/^e:/.test(String(id))).map(id => memberById(id)).filter(m => m && !(typeof memberDead === 'function' && memberDead(m)));
    if (!list.length && !foes.length) { logMsg('🚫 Nobody to spring the trap on.'); return false; }
    st(key).sprung++;
    // one roll of the damage for everyone (as for an area); darts roll per creature
    const rolled = (r.dmg || []).map(([d, type]) => { const x = rollDice(d); return { total: x.total, text: x.text, type }; });
    logMsg(`🪤 **${t.name}** (${t.sev.toLowerCase()} trap, ${TIER_LABEL[t.tiers.indexOf(r)]}): ${t.trigger.toLowerCase()}.` +
      (t.fall ? ` A ${r.depth}-foot fall: ${rolled.map(x => `${x.text} ${x.type}`).join(' + ')}.` : t.darts ? ` DC ${r.dc} Dexterity save or 1d3 darts, ${r.dmg[0][0]} Poison each.` : ` DC ${r.dc} ${ABILITY_NAMES[t.save]} save${rolled.length ? `; ${rolled.map(x => `${x.text} ${x.type}`).join(' + ')} = **${rolled.reduce((s, x) => s + x.total, 0)}**${t.half ? ' (half on a success)' : ''}` : ''}${t.cond ? `; ${cap(t.cond)} on a failure` : ''}${r.area ? ` (${r.area})` : ''}.`));
    list.forEach(m => {
      if (P.activeId !== m.id) switchMember(m.id, true);
      const label = `the ${t.name}`;
      if (t.fall) {
        let parts = rolled.map(x => ({ amount: x.total, type: x.type.toLowerCase() }));
        const ff = window.Gifts && Gifts.featherFall ? Gifts.featherFall() : '';     // Charm or Ring of Feather Falling (js/gifts.js): no falling damage; spikes still hurt
        if (ff) { parts = parts.filter(x => x.type !== 'bludgeoning'); logMsg(`🪶 ${who()} ${verbFor(who(), 'drifts')} down into the pit (${ff}): no falling damage${parts.length ? ', but the spikes still hurt' : ''}.`); }
        if (parts.length) hurt(parts, label); return;
      }
      const ok = pcSave(t.save, r.dc, t.name);
      let prof = null; try { prof = window.FX && FX.profile ? FX.profile() : null; } catch (e) {}
      const evade = t.save === 'dex' && t.half && prof && prof.evasion && !(S.conditions && (S.conditions.incapacitated || S.conditions.stunned || S.conditions.paralyzed || S.conditions.unconscious));
      if (t.darts) {
        if (!ok) { const n = rollDice('1d3').total, parts = []; for (let i = 0; i < n; i++) { const x = rollDice(r.dmg[0][0]); parts.push({ amount: x.total, type: 'poison' }); } logMsg(`🎯 ${who()} ${verbFor(who(), 'is')} struck by ${n} dart${n === 1 ? '' : 's'}: ${parts.map(p => p.amount).join(' + ')} Poison.`); hurt([{ amount: parts.reduce((s, p) => s + p.amount, 0), type: 'poison' }], label); }
        return;
      }
      if (rolled.length) {
        const factor = evade ? (ok ? 0 : 0.5) : ok ? (t.half ? 0.5 : 0) : 1;
        if (evade) logMsg(`*Evasion: ${ok ? 'no damage' : 'half damage'}*`);
        hurt(rolled.map(x => ({ amount: Math.floor(x.total * factor), type: x.type.toLowerCase() })), label);
      }
      if (!ok && t.cond && (parseInt($('charHP').value) || 0) > 0) {
        setCondition(t.cond, true, t.name);
        if (t.escape && S.conditions[t.cond]) S.conditions[t.cond].trapDC = r.dc;
        if (t.cond === 'poisoned') logMsg(`☠️ ${who()} ${verbFor(who(), 'is')} Poisoned for 1 hour (remove it when the hour has passed).`);
      }
    });
    if (P.activeId !== mid) switchMember(mid, true);
    foes.forEach(e => springFoe(t, r, rolled, e));
    if (t.after) logMsg(`*${t.after}*`);
    const z2 = TR.state(key); if (RESETS[key]) logMsg(`*🔁 ${z2.spent ? `The ${t.name} is spent: no resets left.` : z2.resetsLeft === Infinity ? 'It resets for the next turn.' : `It resets (${z2.resetsLeft} reset${z2.resetsLeft === 1 ? '' : 's'} left).`}*`);
    redraw(); return true;
  };
  // a foe on the table: its own save, its resistances, the condition on a failure
  function springFoe(t, r, rolled, e) {
    const typed = parts => parts.reduce((o, x) => { if (x.amount > 0) o[x.type] = (o[x.type] || 0) + x.amount; return o; }, {});
    const deal = parts => { const by = typed(parts), n = Object.values(by).reduce((a, b) => a + b, 0); if (n > 0) logMsg(`💥 ${typeof damageEnemyTyped === 'function' ? damageEnemyTyped(e, n, by) : damageEnemy(e, n)}`); };
    if (t.fall) { logMsg(`🕳️ ${e.name} falls into the pit.`); deal(rolled.map(x => ({ amount: x.total, type: x.type.toLowerCase() }))); return; }
    const sv = window.Spells && Spells.enemySave ? Spells.enemySave(e, t.save, r.dc, 'damage', false) : { ok: false, line: '' };
    if (sv.line) logMsg(sv.line);
    if (t.darts) { if (!sv.ok) { const n = rollDice('1d3').total; let sum = 0; for (let i = 0; i < n; i++) sum += rollDice(r.dmg[0][0]).total; logMsg(`🎯 ${e.name} is struck by ${n} dart${n === 1 ? '' : 's'}.`); deal([{ amount: sum, type: 'poison' }]); } return; }
    if (rolled.length) { const f = sv.ok ? (t.half ? 0.5 : 0) : 1; deal(rolled.map(x => ({ amount: Math.floor(x.total * f), type: x.type.toLowerCase() }))); }
    if (!sv.ok && t.cond && e.hp > 0) {
      if (t.cond === 'restrained' && /huge|gargantuan/i.test(String(e.size || ((window.SRDEngine && SRDEngine.MONSTERS && SRDEngine.MONSTERS[e.monster]) || {}).size || ''))) { logMsg(`${e.name} is too big for the net.`); return; }
      if (window.Situations && Situations.condImmune && Situations.condImmune(e, t.cond)) { logMsg(`${e.name} is immune to the ${t.cond} condition.`); return; }
      e.conditions = e.conditions || {}; e.conditions[t.cond] = { source: t.name }; logMsg(`${e.name} has the ${t.cond.charAt(0).toUpperCase() + t.cond.slice(1)} condition (${t.name}).`);
    }
    if (typeof renderEnemies === 'function') renderEnemies();
  }
  // under the Falling Net: an action and a Strength (Athletics) check against the net's DC
  const netOn = () => { const c = S.conditions && S.conditions.restrained; return c && c.source === 'Falling Net' ? c : null; };
  TR.escape = () => {
    const c = netOn(); if (!c) return false;
    const why = actionWhy(); if (why) { logMsg(`🚫 Can't escape now: ${why}.`); return false; }
    const dc = parseInt(c.trapDC) || 10;
    logMsg(`🕸️ **${who()}** ${verbFor(who(), 'struggles')} against the net: Strength (Athletics) DC ${dc}.`);
    const ok = check('athletics') >= dc; spendAction();
    if (ok) setCondition('restrained', false); else logMsg('❌ Still caught in the net.');
    redraw(); return ok;
  };
  TR.slow = () => {
    const why = actionWhy(); if (why) { logMsg(`🚫 Can't slow the stone now: ${why}.`); return false; }
    logMsg(`🪨 **${who()}** ${verbFor(who(), 'braces')} against the rolling stone: Strength (Athletics) DC 20.`);
    const ok = check('athletics') >= 20; spendAction();
    logMsg(ok ? '✅ The stone moves 15 feet less on its turn (it stops when that reaches 0).' : '❌ The stone rolls on.');
    redraw(); return ok;
  };

  // ---------- the window ----------
  TR.open = (key, k) => {
    key = TR.LIST[key] ? key : 'roof'; const t = TR.LIST[key]; const kk = k === undefined || k === null || k === '' ? TR.tier(myLevel()) : parseInt(k) || 0; const r = t.tiers[kk];
    const alive = P.members.filter(m => !(typeof memberDead === 'function' && memberDead(m))), front = window.Travel && Travel.front ? Travel.front() : P.activeId;     // the front of the marching order (js/travel.js)
    const effect = t.fall ? `A ${r.depth}-foot fall: ${r.dmg.map(d => `${d[0]} ${d[1]}`).join(' plus ')}. No save.` : t.darts ? `DC ${r.dc} Dexterity save or struck by 1d3 darts, ${r.dmg[0][0]} Poison each.` : `DC ${r.dc} ${ABILITY_NAMES[t.save]} save${r.dmg ? `, ${r.dmg.map(d => `${d[0]} ${d[1]}`).join(' plus ')}${t.half ? ' (half on a success)' : ' on a failure'}` : ''}${t.cond ? `; ${cap(t.cond)} on a failure` : ''}${r.area ? `; ${r.area}` : ''}.`;
    openModal('🪤 Traps', `<div class="inline-group" style="margin-bottom:6px;flex-wrap:wrap">
        <select id="trapKey">${Object.keys(TR.LIST).map(x => `<option value="${x}"${x === key ? ' selected' : ''}>${esc(TR.LIST[x].name)}</option>`).join('')}</select>
        <select id="trapTier">${TIER_LABEL.map((l, i) => `<option value="${i}"${i === kk ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
      <p class="tiny"><strong>${esc(t.name)}</strong> · ${esc(t.sev)} trap · Trigger: ${esc(t.trigger)}.<br>${esc(effect)}${t.after ? `<br><span class="muted">${esc(t.after)}</span>` : ''}</p>
      <p class="tiny">Find it: ${t.find.act} action, ${NAMES[t.find.skill]} DC ${t.find.dc} (${esc(t.find.what)}). Get past it: ${esc(t.fix.how)}.</p>
      <div class="inline-group" style="flex-wrap:wrap;margin-bottom:6px"><button class="mini-btn" id="trapSearch">🔎 ${t.find.act}</button><button class="mini-btn" id="trapDisarm">🛠️ Disarm</button>${t.slow ? '<button class="mini-btn" id="trapSlow">🪨 Slow the stone</button>' : ''}</div>
      <div class="tiny">Spring it on: ${alive.map(m => `<label><input type="checkbox" data-trapwho="${esc(String(m.id))}"${m.id === front ? ' checked' : ''}> ${esc(memberName(m))}</label>`).join(' ')}${(S.enemies || []).filter(e => e.hp > 0).map(e => ` <label><input type="checkbox" data-trapwho="${esc('e:' + e.id)}"> 👹 ${esc(e.name)}</label>`).join('')}</div>
      <p class="tiny" style="margin:6px 0 0">State: <strong>${esc(stateText(key))}</strong></p>
      <div class="inline-group" style="margin-top:6px"><button class="mini-btn" id="trapSpring"${TR.state(key).spent ? ' disabled' : ''}>🪤 Spring the trap</button><button class="mini-btn ghost" id="trapNew" title="Another trap of this kind, armed">🔁 New trap</button></div>`);
    $('trapNew').onclick = () => { TR.reset(key); TR.open(key, kk); };
    $('trapKey').onchange = () => TR.open($('trapKey').value, $('trapTier').value);
    $('trapTier').onchange = () => TR.open($('trapKey').value, $('trapTier').value);
    $('trapSearch').onclick = () => { closeModal(); TR.search(key, kk); };
    $('trapDisarm').onclick = () => { closeModal(); TR.disarm(key, kk); };
    if ($('trapSlow')) $('trapSlow').onclick = () => { closeModal(); TR.slow(); };
    $('trapSpring').onclick = () => { const ids = [...document.querySelectorAll('#modalContent [data-trapwho]')].filter(x => x.checked).map(x => /^e:/.test(x.dataset.trapwho) ? x.dataset.trapwho : P.members.find(m => String(m.id) === x.dataset.trapwho).id); closeModal(); TR.spring(key, kk, ids); };
  };

  TR.extras = () => {
    const out = [{ id: 'fx:Traps', name: 'Traps', cost: 'free', own: true, icon: '🪤', text: 'The DMG sample traps: search for one, disarm it, or spring it on the party.', run: () => TR.open() }];
    const c = netOn(); if (c) out.push({ id: 'fx:Escape the net', name: 'Escape the net', cost: 'action', own: true, spends: true, icon: '🕸️', text: `Strength (Athletics) DC ${parseInt(c.trapDC) || 10}: free yourself from the net.`, run: TR.escape });
    return out;
  };
})();
