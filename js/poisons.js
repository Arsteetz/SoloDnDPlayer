// =====================================================================
// POISONS (gap analysis nice-to-have; DMG chapter 3 "Poison", pages 90-91, and the PHB's Basic Poison).
// The 14 sample poisons of the Dungeon Master's Guide, with their save DCs, damage and conditions, plus Basic Poison.
// A dose is a line in the Inventory with the poison's name ("Serpent Venom", "Basic Poison"). While a character
// carries one, their buttons offer it:
//   Injury poisons and Basic Poison   Bonus Action: coat a weapon that deals Piercing or Slashing damage. The next hit
//                                     with it delivers the poison (a ranged weapon: the next shot, hit or miss, because
//                                     it is the ammunition that was coated). Basic Poison adds 1d4 Poison damage with no
//                                     save, covers three shots of a ranged weapon, and dries when the fight ends.
//   Contact, ingested, inhaled        Action: the selected foe is subjected to it. How it got there (a smeared handle,
//                                     a drink, a blown powder) is yours to tell.
// The foe makes the Constitution save; damage, half damage and the Poisoned condition with whatever rides on it
// (Unconscious, Paralyzed, Blinded) are applied. A foe immune to Poison damage or to the Poisoned condition shrugs that
// part off, and Resistance or Vulnerability to Poison counts (stat block, typed by hand, an effect, Petrified).
// Repeated saves are rolled: Burnt Othur Fumes at the start of each of the creature's turns (1d6 on a failure, three
// successes end it; rolled out when the fight ends), Carrion Crawler Mucus at the end of each turn (a success or the
// minute ends it; it wears off when the fight ends), Pale Tincture every 24 hours of rests and passing time (1d6 on a
// failure, seven successes end it). For a foe and for the character on screen (Poisons.subjectMe: a failed harvest).
// Buying: 🛒 Shop › ☠️ Poisons, a dose at the DMG price (Crafter's 20% off counts). Harvesting: a dead or Incapacitated
// carrion crawler, wyvern, purple worm or snake, outside a fight: 1d6 minutes, Intelligence (Nature) DC 20 (Poisoner's
// Kit proficiency counts without Nature), failing by 5 or more subjects the character to the poison; once per creature.
// Sleep (Essence of Ether, Lolth's Sting, Oil of Taggit): Prone too; damage wakes the creature (not the hit that brought the poison), so
// does another's action where the text says so (a foe's ally, the Wake button for a character), and the poison's time runs out with
// rests and the clock (Monsters.wear), for every party member. A rest alone doesn't wake them. Waking ends Unconscious only: Poisoned
// and Prone stay.
// Told in the log, not tracked: how long the other conditions last, Midnight Tears waiting for midnight, Torpor's halved Speed,
// Pale Tincture's damage that can't be healed while Poisoned.
//   Poisons.LIST            the catalogue, by lower-case name
//   Poisons.doses()         [{ key, p, item }] the doses the character on screen carries
//   Poisons.coat(key, weaponId), Poisons.use(key, foeId), Poisons.coated(weaponId)
//   Poisons.buy(key, n), Poisons.shop(), Poisons.harvest(foeId), Poisons.subjectMe(key, how), Poisons.passTime(minutes)
// =====================================================================
(function () {
  const Z = window.Poisons = {};
  const WAKE = 'It wakes if it takes damage or another creature takes an action to shake it awake.';
  const LIST = Z.LIST = {
    'basic poison': { name: 'Basic Poison', gp: 100, type: 'injury', basic: true },
    "assassin's blood": { name: "Assassin's Blood", gp: 150, type: 'ingested', dc: 10, dmg: '1d12', half: true, cond: ['poisoned'], dur: '24 hours' },
    'burnt othur fumes': { name: 'Burnt Othur Fumes', gp: 500, type: 'inhaled', dc: 13, dmg: '3d6', note: 'It repeats the save at the start of each of its turns, taking 1d6 Poison damage on each failure; after three successful saves the poison ends.' },
    'carrion crawler mucus': { name: 'Carrion Crawler Mucus', gp: 200, type: 'contact', dc: 13, cond: ['poisoned', 'paralyzed'], dur: '1 minute', note: 'It repeats the save at the end of each of its turns, ending the effect on a success.' },
    'essence of ether': { name: 'Essence of Ether', gp: 300, type: 'inhaled', dc: 15, cond: ['poisoned', 'unconscious'], dur: '8 hours', note: WAKE },
    "lolth's sting": { name: "Lolth's Sting", gp: 200, type: 'injury', dc: 13, cond: ['poisoned'], by5: ['unconscious'], dur: '1 hour', note: WAKE },
    'malice': { name: 'Malice', gp: 250, type: 'inhaled', dc: 15, cond: ['poisoned', 'blinded'], dur: '1 hour' },
    'midnight tears': { name: 'Midnight Tears', gp: 1500, type: 'ingested', dc: 17, dmg: '9d6', half: true, note: 'By the book it does nothing until the stroke of midnight, and anything that ends the Poisoned condition neutralizes it before then.' },
    'oil of taggit': { name: 'Oil of Taggit', gp: 400, type: 'contact', dc: 13, cond: ['poisoned', 'unconscious'], dur: '24 hours', note: 'It wakes up if it takes damage.' },
    'pale tincture': { name: 'Pale Tincture', gp: 250, type: 'ingested', dc: 16, dmg: '1d6', cond: ['poisoned'], note: 'It repeats the save every 24 hours, taking 1d6 Poison damage on a failure; that damage can\'t be healed while it is Poisoned, and seven successful saves end the poison.' },
    'purple worm poison': { name: 'Purple Worm Poison', gp: 2000, type: 'injury', dc: 21, dmg: '10d6', half: true },
    'serpent venom': { name: 'Serpent Venom', gp: 200, type: 'injury', dc: 11, dmg: '3d6', half: true },
    'torpor': { name: 'Torpor', gp: 600, type: 'ingested', dc: 15, cond: ['poisoned'], dur: '4d6 hours', note: 'Its Speed is halved while it is Poisoned in this way.' },
    'truth serum': { name: 'Truth Serum', gp: 150, type: 'ingested', dc: 11, cond: ['poisoned'], dur: '1 hour', note: 'While Poisoned it can\'t knowingly communicate a lie.' },
    'wyvern poison': { name: 'Wyvern Poison', gp: 1200, type: 'injury', dc: 14, dmg: '7d6', half: true }
  };
  const who = () => $('charName').value || 'You';
  const norm = t => String(t || '').toLowerCase().replace(/[’`]/g, "'").replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const capW = t => String(t).replace(/^./, c => c.toUpperCase());
  const keyOf = name => { const n = norm(name).replace(/^(a |an )?(vial|dose|flask) of /, '').replace(/^poison, basic$/, 'basic poison'); return LIST[n] ? n : ''; };
  Z.doses = () => (S.inventory || []).map(item => ({ key: keyOf(item.name), item })).filter(x => x.key && (parseInt(x.item.qty) || 0) > 0).map(x => ({ key: x.key, p: LIST[x.key], item: x.item }));
  const coats = () => { if (!S.fx) S.fx = {}; return S.fx.coats || (S.fx.coats = {}); };
  Z.coated = wid => { const c = (S.fx && S.fx.coats) || {}; return c[wid] ? Object.assign({ p: LIST[c[wid].key] }, c[wid]) : null; };
  const sharp = w => /piercing|slashing/i.test(String((w && w.dmgType) || ''));
  const inHand = w => typeof weaponsInHand !== 'function' || weaponsInHand(w) > 0;
  const redraw = () => { if (typeof saveData === 'function') saveData(); if (typeof renderInventory === 'function') renderInventory(); if (typeof renderEnemies === 'function') renderEnemies(); if (typeof renderPlay === 'function') renderPlay(); if (window.Battle && Battle.render) Battle.render(); };
  function takeDose(key) { const d = Z.doses().find(x => x.key === key); if (!d) return false; d.item.qty = (parseInt(d.item.qty) || 0) - 1; if (d.item.qty <= 0) S.inventory = S.inventory.filter(i => i !== d.item); return true; }
  function spend(cost) { if (!S.combat || !S.combat.active || !window.Battle) return; const t = Battle.turn(); if (cost === 'bonus') t.bonus = true; else if (cost === 'action') { if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; } }

  // ---------- what a poison does to a foe ----------
  // The foe's stat block: SRD, pack monsters and their overrides (SRDEngine.lookupMonster); the SRD list alone on an older engine.
  const rec = e => { try { if (!e || !e.monster || !window.SRDEngine) return {}; return (SRDEngine.lookupMonster ? SRDEngine.lookupMonster(e.monster) : (SRDEngine.MONSTERS || {})[e.monster]) || {}; } catch (x) { return {}; } };
  const has = (list, k) => [].concat(list || []).map(x => String(x).toLowerCase()).includes(k);
  // The damage after the foe's Immunity, Resistance or Vulnerability to Poison. With js/situations.js: the same typed path as all
  // foe damage (stat block, hand-typed lists, effects, Petrified; Resistance then Vulnerability, so both cancel out). Else the stat block.
  function adjust(e, n) {
    if (n > 0 && window.Situations && Situations.foeDamage) {
      const r = Situations.foeDamage(e, n, 'poison', {}), t = String(r.note || '').slice(String(e.name || 'The foe').length);
      return { n: r.amount, why: /is immune to Poison/.test(t) ? 'immune to Poison damage' : /resists.*vulnerable to Poison/.test(t) ? 'Resistance and Vulnerability to Poison' : /resists Poison/.test(t) ? 'Resistance to Poison' : /vulnerable to Poison/.test(t) ? 'Vulnerability to Poison' : '' };
    }
    const m = rec(e); if (has(m.immune, 'poison')) return { n: 0, why: 'immune to Poison damage' }; if (has(m.resist, 'poison')) return { n: Math.floor(n / 2), why: 'Resistance to Poison' }; if (has(m.vuln, 'poison')) return { n: n * 2, why: 'Vulnerability to Poison' }; return { n, why: '' }; }
  const condImmune = (e, c) => window.Situations && Situations.condImmune ? Situations.condImmune(e, c) : has(rec(e).conditionImmune, c);
  // Poison damage brought down to 0: by Immunity, or by Resistance (1 halved is 0)
  const unhurt = (e, a) => `${e.name} ${/^immune/.test(a.why) ? 'is immune to Poison damage' : 'resists Poison'}`;
  function save(e, dc) {
    const roll = die(20), bonus = window.Spells && Spells.enemySaveBonus ? Spells.enemySaveBonus(e, 'con') : 0, total = roll + bonus; let ok = total >= dc, lr = '';
    if (!ok && window.Monsters && Monsters.legendaryResist) { lr = Monsters.legendaryResist(e, 'poison') || ''; if (lr) ok = true; }
    return { ok, total, by5: !ok && total <= dc - 5, line: `🎯 ${e.name} CON save: d20(${roll}) ${fmtMod(bonus)} = **${total}** vs DC ${dc}: ${total >= dc ? 'success' : '**fail**'}${lr ? '\n' + lr : ''}` };
  }
  // A sleep poison: what it puts on, with how it ends. wake 1: damage or another's action; 'damage': damage only.
  const sleepy = p => (p.cond || []).concat(p.by5 || []).includes('unconscious');
  const condOf = (p, c) => { const d = /^(\d+) hour/.exec(p.dur || ''); return Object.assign({ source: p.name }, sleepy(p) && d ? { mins: d[1] * 60 } : {}, c === 'unconscious' ? { wake: p.note === WAKE ? 1 : 'damage' } : {}); };
  // Returns { lines, damage } and sets the conditions. The caller deals the damage (alone, or as part of a weapon hit).
  function subject(p, e, crit) {
    const lines = [], out = { lines, damage: 0, text: '' };
    if (p.basic) { const r = rollDice('1d4', !!crit), a = adjust(e, r.total); out.damage = a.n; out.text = `${r.text} Poison (Basic Poison${a.why ? ', ' + a.why : ''})`; if (!a.n) lines.push(`${unhurt(e, a)}: the Basic Poison does nothing.`); return out; }
    const sv = save(e, p.dc); lines.push(`☠️ **${p.name}** (${p.type} poison): ${sv.line.replace(/^🎯 /, '')}`);
    if (p.dmg) {
      const r = rollDice(p.dmg), raw = sv.ok ? (p.half ? Math.floor(r.total / 2) : 0) : r.total, a = adjust(e, raw);
      out.damage = a.n; out.text = `${r.text}${sv.ok && p.half ? ' halved' : ''} Poison (${p.name}${a.why ? ', ' + a.why : ''})`;
      if (!raw) out.text = '';
      else if (!a.n) { lines.push(`${unhurt(e, a)}: no damage from ${p.name}.`); out.text = ''; }
    }
    if (!sv.ok && p.cond) {
      if (condImmune(e, 'poisoned')) lines.push(`${e.name} is immune to the Poisoned condition: ${p.name} does nothing more to it.`);
      else {
        const set = p.cond.concat(sv.by5 && p.by5 ? p.by5 : []).filter(c => !condImmune(e, c));
        e.conditions = e.conditions || {}; set.forEach(c => { if (!e.conditions[c]) e.conditions[c] = condOf(p, c); });
        if (set.includes('unconscious')) foeProne(e, 'Unconscious');
        lines.push(`🎯 ${e.name} is **${set.map(capW).join('** and **')}**${p.dur ? ` for ${p.dur}` : ''}${sv.by5 && p.by5 ? ' (it failed by 5 or more)' : ''}.`);
      }
    }
    if (p.note && (!sv.ok || p.half)) lines.push(`*${p.note}*`);
    if (!sv.ok && REP[keyOfP(p)] && !(p.cond && condImmune(e, 'poisoned'))) e.poisonRep = { key: keyOfP(p), ok: 0, left: REP[keyOfP(p)].rounds || null, mins: 0 };
    return out;
  }

  // ---------- injury poisons: coating a weapon ----------
  Z.weapons = () => (S.weapons || []).filter(w => sharp(w) && inHand(w) && !(w.beast));
  Z.coat = (key, wid) => {
    const p = LIST[key], w = (S.weapons || []).find(x => String(x.id) === String(wid));
    if (!p || p.type !== 'injury' || !w) return false;
    if (!sharp(w)) { logMsg(`🚫 ${w.name} deals no Piercing or Slashing damage: an injury poison needs a wound.`); return false; }
    if (!takeDose(key)) { logMsg(`🚫 ${who()} ${verbFor(who(), 'has')} no ${p.name} in the Inventory.`); return false; }
    const ranged = w.range === 'ranged', shots = p.basic && ranged ? 3 : 1;
    coats()[w.id] = { key, shots, ranged };
    spend('bonus');
    logMsg(`☠️ **${who()}** ${verbFor(who(), 'coats')} ${ranged ? `${shots === 1 ? 'a piece' : shots + ' pieces'} of ${w.name} ammunition` : `the ${w.name}`} with **${p.name}** (Bonus Action). ${p.basic ? `A hit that deals Piercing or Slashing damage adds 1d4 Poison damage; it stays potent for 1 minute (until the fight ends).` : `The next ${ranged ? 'shot that hits' : 'hit'} delivers it: DC ${p.dc} Constitution save.`}`);
    redraw(); return true;
  };
  Z.coatUI = key => {
    const p = LIST[key], ws = Z.weapons();
    if (!ws.length) { logMsg(`🚫 ${who()} ${verbFor(who(), 'holds')} no weapon that deals Piercing or Slashing damage to coat with ${p.name}.`); return false; }
    if (ws.length === 1) return Z.coat(key, ws[0].id);
    openModal(`☠️ ${p.name}: which weapon?`, `<p class="muted">The poison goes on one weapon${p.basic ? ', or on three pieces of a ranged weapon\'s ammunition' : ', or on one piece of ammunition'}.</p>` + ws.map(w => `<button class="modal-choice-btn" data-w="${esc(String(w.id))}"><strong>${esc(w.name)}</strong><span>${esc(w.dmgType || '')}${Z.coated(w.id) ? ' · already coated with ' + esc(Z.coated(w.id).p.name) + ' (replaced)' : ''}</span></button>`).join(''));
    document.querySelectorAll('#modalContent button[data-w]').forEach(b => { b.onclick = () => { closeModal(); Z.coat(key, b.dataset.w); }; });
    return true;
  };
  // js/features-ui.js: a weapon hit. Adds the poison's damage to the hit and its lines to the attack's log entry.
  Z.onHit = (w, wp, target, crit, parts, lines) => {
    const c = w && Z.coated(w.id); if (!c || !c.p || !target) return;
    if (!/piercing|slashing/i.test(String((wp && wp.dmgType) || w.dmgType || ''))) return;
    const was = isOn((target.conditions || {}).unconscious), r = subject(c.p, target, crit), u = (target.conditions || {}).unconscious;
    if (!was && u && u.wake) u.fresh = 1;      // this hit's own damage comes next and doesn't wake it
    r.lines.forEach(l => lines.push(l));
    if (r.damage > 0 && r.text) parts.push({ amount: r.damage, type: 'poison', text: r.text, adjusted: true });   // adjust() already applied the foe's Poison Immunity/Resistance/Vulnerability
    used(w);
  };
  // A coated arrow that misses is gone with its poison; a blade keeps its coat until it wounds.
  Z.onMiss = (w, wp, lines) => { const c = w && Z.coated(w.id); if (!c || !c.ranged) return; used(w); if (lines) lines.push(`*The ${c.p.name} on that shot is lost with it.*`); };
  function used(w) { const c = coats()[w.id]; if (!c) return; c.shots = (parseInt(c.shots) || 1) - 1; if (c.shots <= 0) delete coats()[w.id]; }

  // ---------- contact, ingested and inhaled poisons: the selected foe ----------
  Z.use = (key, foeId) => {
    const p = LIST[key]; if (!p || p.type === 'injury') return false;
    const e = foeId !== undefined && foeId !== null ? (S.enemies || []).find(x => String(x.id) === String(foeId)) : (typeof currentTarget === 'function' ? currentTarget() : null);
    if (!e || e.hp <= 0) { logMsg(`🚫 Select the foe that is subjected to the ${p.name} first.`); return false; }
    if (!takeDose(key)) { logMsg(`🚫 ${who()} ${verbFor(who(), 'has')} no ${p.name} in the Inventory.`); return false; }
    spend('action');
    const r = subject(p, e), lines = [`☠️ **${who()}** ${verbFor(who(), 'subjects')} ${e.name} to **${p.name}**.`].concat(r.lines);
    if (r.damage > 0) lines.push(`Damage: ${r.text} = **${r.damage} Poison**`, damageEnemy(e, r.damage));
    logMsg(lines.join('\n'));
    if (window.Monsters) Monsters.concCheck();      // the conditions are set directly: Incapacitated ends its Concentration
    redraw(); return true;
  };

  // ---------- repeated saves: Burnt Othur Fumes, Carrion Crawler Mucus, Pale Tincture ----------
  // The state rides on the poisoned creature: e.poisonRep on a foe, S.fx.poisonRep on the character on screen.
  // { key, ok: successful saves so far, left: turns left (Carrion Crawler Mucus lasts 1 minute), mins: time toward the next day }
  // when: 'start' or 'end' of the creature's turn, or 'day' (every 24 hours of rests and time passing)
  const REP = Z.REP = { 'burnt othur fumes': { when: 'start', need: 3, dmg: '1d6' }, 'carrion crawler mucus': { when: 'end', need: 1, rounds: 10 }, 'pale tincture': { when: 'day', need: 7, dmg: '1d6' } };
  function keyOfP(p) { return Object.keys(LIST).find(k => LIST[k] === p) || ''; }
  // a creature, foe or character: how it saves, takes the damage and loses the poison's conditions
  const foeSide = e => ({
    name: e.name, up: () => e.hp > 0, state: () => e.poisonRep, clear: () => { delete e.poisonRep; },
    save: dc => save(e, dc),
    hurt: (d, p) => { const a = adjust(e, d.total); return a.n ? [`Damage: ${d.text} = **${a.n} Poison** (${p.name}${a.why ? ', ' + a.why : ''})`, damageEnemy(e, a.n)] : [`${unhurt(e, a)}: no damage from ${p.name}.`]; },
    unset: p => { const c = e.conditions || {}, gone = Object.keys(c).filter(k => c[k] && c[k].source === p.name); gone.forEach(k => delete c[k]); return gone; }
  });
  function pcSave(dc) {
    const v = pcSaveRoll('con', dc);
    return { ok: v.ok, total: v.total, by5: !v.ok && v.total <= dc - 5, line: `${who()} CON save: ${v.autoFail ? '**automatic failure**' : `${v.math}: ${v.ok ? 'success' : '**fail**'}`}${v.notes.length ? `\n*${v.notes.join('; ')}*` : ''}` };
  }
  // Poison damage to the character: Resistance, Immunity, temporary HP and the rest go through FX.incoming like any hit
  function pcHurt(n, label) {
    const parts = [{ amount: n, type: 'poison' }], inc = window.FX && FX.incoming ? FX.incoming(parts, { attack: false, source: null }) : null, take = inc ? inc.total : n;
    if (take > 0) damagePlayer(take, label);
    return { take, notes: inc ? [].concat(inc.lines || [], inc.notes || []) : [] };
  }
  const fxOf = () => { if (!S.fx) S.fx = {}; return S.fx; };
  const pcSide = () => ({
    name: who(), up: () => (parseInt($('charHP').value) || 0) > 0, state: () => fxOf().poisonRep, clear: () => { delete fxOf().poisonRep; },
    save: dc => pcSave(dc),
    hurt: (d, p) => { const h = pcHurt(d.total, p.name); return [`Damage: ${d.text}${h.take !== d.total ? ` → **${h.take}**` : ''} = **${h.take} Poison** (${p.name})`].concat(h.notes.length ? [`*${h.notes.join('; ')}*`] : []); },
    unset: p => { const c = S.conditions || {}, gone = Object.keys(c).filter(k => c[k] && c[k].source === p.name); gone.forEach(k => delete c[k]); if (gone.length && typeof renderConditions === 'function') renderConditions(); return gone; }
  });
  // One repeated save, if the poison on this creature repeats at this moment. Returns true when it rolled.
  // Its block comes first in the log, then the damage it dealt and a Concentration save that forced (js/utils.js logHeadFirst).
  function repeat(side, when) { return logHeadFirst(/^☠️ \*\*/, () => repeat0(side, when)); }
  function repeat0(side, when) {
    const r = side.state(), p = r && LIST[r.key], R = p && REP[r.key];
    if (!R || R.when !== when || !side.up()) return false;
    const sv = side.save(p.dc), lines = [`☠️ **${p.name}**, the repeated save: ${sv.line.replace(/^🎯 /, '')}`];
    if (sv.ok) r.ok = (r.ok || 0) + 1;
    else if (R.dmg) side.hurt(rollDice(R.dmg), p).forEach(l => lines.push(l));
    if (r.left) r.left--;
    const done = r.ok >= R.need, out = !done && r.left === 0;
    if (done || out) { const gone = side.unset(p); side.clear(); lines.push(`✅ ${side.name} is free of ${p.name}${done ? (R.need > 1 ? ` (${R.need} successful saves)` : '') : ' (its minute is up)'}${gone.length ? `: no longer ${gone.map(capW).join(' or ')}` : ''}.`); }
    else if (R.need > 1) lines.push(`*${r.ok} of ${R.need} successful saves.*`);
    logMsg(lines.join('\n'));
    return true;
  }
  // The character is subjected to a poison (a failed harvest, a trap, a foe's drink): save, damage, conditions, repeated saves.
  Z.subjectMe = (key, how) => logHeadFirst(/^☠️ \*\*/, () => subjectMe0(key, how));
  function subjectMe0(key, how) {
    const p = LIST[key]; if (!p || p.basic) return false;
    const sv = pcSave(p.dc), lines = [`☠️ **${who()}** ${verbFor(who(), 'is')} subjected to **${p.name}**${how ? ` (${how})` : ''}: ${sv.line}`];
    if (p.dmg) {
      const d = rollDice(p.dmg), raw = sv.ok ? (p.half ? Math.floor(d.total / 2) : 0) : d.total;
      if (raw) { const h = pcHurt(raw, p.name); lines.push(`Damage: ${d.text}${sv.ok ? ' halved' : ''} = **${h.take} Poison**`); if (h.notes.length) lines.push(`*${h.notes.join('; ')}*`); }
    }
    let poisoned = false;
    if (!sv.ok && p.cond) {
      const set = p.cond.concat(sv.by5 && p.by5 ? p.by5 : []);
      const got = set.filter(c => !(window.FX && FX.immuneTo && FX.immuneTo(c)));
      got.forEach(c => { if (S.conditions[c]) return; const x = S.conditions[c] = Object.assign({ rounds: null }, condOf(p, c)); if (x.wake) { x.mon = { src: p.name, srcName: p.name, by: p.name, grp: `poison|${p.name}`, of: P.activeId, link: 'poisoned', wake: x.wake }; delete x.wake; } });     // one already on from elsewhere keeps its source
      if (got.includes('unconscious') && window.Monsters) Monsters.fallProne('Unconscious');
      poisoned = got.includes('poisoned');
      lines.push(got.length ? `⚠️ ${who()} ${verbFor(who(), 'is')} **${got.map(capW).join('** and **')}**${p.dur ? ` for ${p.dur}` : ''}.` : `🛡️ ${who()} ${verbFor(who(), 'is')} immune to what ${p.name} would do.`);
      if (typeof renderConditions === 'function') renderConditions();
    }
    if (p.note && (!sv.ok || p.half)) lines.push(`*${p.note.replace(/^It /, 'They ').replace(/\bits\b/g, 'their')}*`);
    if (!sv.ok && REP[key] && (poisoned || !p.cond)) fxOf().poisonRep = { key, ok: 0, left: REP[key].rounds || null, mins: 0 };
    logMsg(lines.join('\n'));
    if (window.Spells) Spells.incapCheck();         // the conditions are set directly: Incapacitated ends Concentration
    redraw(); return true;
  }
  // Damage wakes a foe from a sleep poison.
  wrap('damageEnemy', function (o, a) {
    const e = a[0], res = o.apply(this, a), u = e && (e.conditions || {}).unconscious; if (!u || !u.wake) return res;
    if (u.fresh) { delete u.fresh; return res; }
    if (!(a[1] > 0)) return res;
    delete e.conditions.unconscious; return e.hp > 0 ? `${res} ${e.name} **wakes up** (${u.source}).` : res;
  });
  // Time passing (rests, the campaign's clock, copying spells), for the whole party and the foes: every 24 hours, a Pale Tincture
  // save; sleep poisons run out
  function days(minutes) { daySaves(minutes); wear(minutes); }
  function daySaves(minutes) {
    const step = side => { const r = side.state(); if (!r || !REP[r.key] || REP[r.key].when !== 'day') return; r.mins = (r.mins || 0) + minutes; while (r.mins >= 1440 && side.state()) { r.mins -= 1440; if (!repeat(side, 'day')) break; } };
    const back = P.activeId, off = P.members.filter(m => m.id !== back && m.data);
    step(pcSide());
    asEach(off.filter(m => m.data.fx && m.data.fx.poisonRep).map(m => m.id), () => step(pcSide()));      // the save and its damage need their sheet on screen
    (S.enemies || []).forEach(e => step(foeSide(e)));
  }
  function wear(minutes) {
    if (!window.Monsters || !Monsters.wear) return;
    P.members.forEach(m => Monsters.wear(m.id === P.activeId ? S.conditions : (m.data || {}).conditions, m.id === P.activeId ? who() : memberName(m), minutes));
    (S.enemies || []).forEach(e => Monsters.wear(e.conditions, e.name, minutes)); Monsters.sweep(); if (typeof renderConditions === 'function') renderConditions();
  }
  Z.passTime = days;

  // ---------- buying doses ----------
  // DMG prices per dose; Basic Poison is in the Shop's equipment list. The Crafter feat's 20% off a nonmagical item counts.
  Z.price = key => { const p = LIST[key]; if (!p) return 0; const it = { name: p.name, cp: p.gp * 100 }; return window.Gear && Gear.cost ? Gear.cost(it) : it.cp; };
  Z.buy = (key, n) => {
    const p = LIST[key]; n = Math.max(1, parseInt(n) || 1); if (!p || !window.Gear) return false;
    const cost = Z.price(key) * n;
    if (!Gear.pay(cost)) { logMsg(`🚫 ${who()} can't afford ${n > 1 ? n + ' doses' : 'a dose'} of ${p.name} (${Gear.price(cost)}).`); return false; }
    const line = (S.inventory || []).find(i => !i.fast && keyOf(i.name) === key);
    if (line) line.qty = (parseInt(line.qty) || 0) + n; else S.inventory.push({ id: newId(), name: p.name, qty: n });
    logMsg(`🛒 **${who()}** ${verbFor(who(), 'buys')} ${n > 1 ? n + ' doses' : 'a dose'} of **${p.name}** for ${Gear.price(cost)}${cost < p.gp * 100 * n ? ' (20% off: Crafter)' : ''}.`);
    redraw(); return true;
  };
  Z.shop = () => {
    const rows = Object.keys(LIST).filter(k => !LIST[k].basic).map(k => { const p = LIST[k]; return `<div class="tracker-item"><span style="flex:2">${esc(p.name)} <span class="tiny muted">${p.type}, DC ${p.dc}</span></span><span class="tiny" style="flex:1;text-align:right">${Gear.price(Z.price(k))}</span><button class="mini-btn" data-pbuy="${esc(k)}">Buy</button></div>`; });
    openModal('☠️ Poisons', `<p class="muted tiny">A dose each, at the Dungeon Master's Guide price. Poisons are often illegal: only where someone sells them. Basic Poison is in the Shop's list.</p><div style="max-height:55vh;overflow:auto">${rows.join('')}</div><div class="inline-group" style="margin-top:6px"><button class="mini-btn ghost" id="poisonBack">🛒 Back to the Shop</button></div>`);
    document.querySelectorAll('#modalContent [data-pbuy]').forEach(b => { b.onclick = () => { Z.buy(b.dataset.pbuy, 1); Z.shop(); }; });
    $('poisonBack').onclick = () => Gear.shop();
  };

  // ---------- harvesting from a creature ----------
  // A dead or Incapacitated poisonous creature: 1d6 minutes, then an Intelligence (Nature) check, DC 20 (proficiency with a
  // Poisoner's Kit counts if the character isn't proficient in Nature). A failure gets nothing; failing by 5 or more
  // subjects the character to the poison. One try per creature.
  const SOURCES = [[/carrion crawler/i, 'carrion crawler mucus'], [/wyvern/i, 'wyvern poison'], [/purple worm/i, 'purple worm poison'], [/snake|serpent|viper|cobra|yuan-ti/i, 'serpent venom']];
  Z.sourceOf = e => { const s = e && SOURCES.find(([re]) => re.test(String(e.monster || '') + ' ' + String(e.name || ''))); return s ? s[1] : ''; };
  const helpless = e => e.hp <= 0 || INCAP_CONDITIONS.some(c => isOn((e.conditions || {})[c]));     // js/utils.js
  Z.harvestable = () => (S.enemies || []).filter(e => Z.sourceOf(e) && !e.harvested && helpless(e));
  Z.harvest = foeId => {
    const e = (S.enemies || []).find(x => String(x.id) === String(foeId)), key = Z.sourceOf(e), p = LIST[key];
    if (!e || !p) return false;
    if (S.combat && S.combat.active) { logMsg(`🚫 Harvesting poison takes minutes: not during a fight.`); return false; }
    if (e.harvested) { logMsg(`🚫 ${e.name} has already been harvested.`); return false; }
    if (!helpless(e)) { logMsg(`🚫 ${e.name} has to be dead or Incapacitated to harvest its poison.`); return false; }
    const nature = !!(S.skills && S.skills.nature), kit = !nature && !!(window.Tools && Tools.isProf && Tools.isProf("Poisoner's Kit"));
    const st = skillTotal('nature'), bonus = st.total + (kit ? profBonus() : 0);
    const reasons = advSources('check_int'), r = d20Test('check', 'int', { adv: reasons.length > 0, reasons });
    const ex = r.extra && r.extra.total ? r.extra : null; let total = r.roll + bonus - r.penalty + (ex ? ex.total : 0);
    const fx = window.FX && !r.autoFail ? FX.adjustD20('check', r, total, { ability: 'int', proficient: nature || kit, dc: 20 }) : null;
    if (fx) { total = fx.total; r.notes.push(fx.note); }
    const ok = !r.autoFail && total >= 20, mins = die(6);
    e.harvested = true;
    if (window.Spells && Spells.passTime) Spells.passTime(mins, `harvesting poison`);
    logMsg(`🧪 **${who()}** ${verbFor(who(), 'harvests')} poison from ${e.name} (${mins} minute${mins === 1 ? '' : 's'}): Intelligence (Nature)${kit ? ", Poisoner's Kit proficiency" : ''} ${r.autoFail ? '**automatic failure**' : `d20${r.raw} ${fmtMod(bonus)}${ex ? ex.text : ''}${r.penalty ? ` -${r.penalty}` : ''} = **${total}**`} vs DC 20: ${ok ? `**success**: a dose of **${p.name}**.` : '**failure**: no dose.'}` + (r.notes.length ? `\n*${r.notes.join('; ')}*` : ''));
    if (ok) { const line = (S.inventory || []).find(i => !i.fast && keyOf(i.name) === key); if (line) line.qty = (parseInt(line.qty) || 0) + 1; else S.inventory.push({ id: newId(), name: p.name, qty: 1 }); }
    else if (r.autoFail || total <= 15) Z.subjectMe(key, 'it failed by 5 or more');
    redraw(); return { ok, total };
  };

  const HOW = { contact: 'It works through bare skin: on something the foe touches.', ingested: 'The foe has to swallow the whole dose, in food or drink.', inhaled: 'Blown or released, it fills a 5-foot Cube.' };
  Z.extras = () => {
    const seen = {}, out = [], t = typeof currentTarget === 'function' ? currentTarget() : null;
    Z.doses().forEach(d => {
      if (seen[d.key]) return; seen[d.key] = true; const p = d.p, n = Z.doses().filter(x => x.key === d.key).reduce((s, x) => s + (parseInt(x.item.qty) || 0), 0);
      if (p.type === 'injury') out.push({ id: `fx:Poison ${d.key}`, name: `Coat a weapon: ${p.name}`, cost: 'bonus', own: true, spends: true, icon: '☠️', text: `${p.basic ? 'A hit that deals Piercing or Slashing damage adds 1d4 Poison damage.' : `The next hit delivers it: DC ${p.dc} Constitution save${p.dmg ? `, ${p.dmg} Poison damage${p.half ? ' (half on a success)' : ''}` : ''}${p.cond ? `, ${p.cond.map(capW).join(' and ')} on a failure` : ''}.`} ${n} dose${n === 1 ? '' : 's'}.`, run: () => Z.coatUI(d.key) });
      else out.push({ id: `fx:Poison ${d.key}`, name: `${p.name}${t && t.hp > 0 ? ' on ' + t.name : ''}`, cost: 'action', own: true, spends: true, icon: '☠️', text: `${HOW[p.type]} DC ${p.dc} Constitution save${p.dmg ? `, ${p.dmg} Poison damage${p.half ? ' (half on a success)' : ''}` : ''}${p.cond ? `, ${p.cond.map(capW).join(' and ')} on a failure` : ''}. ${n} dose${n === 1 ? '' : 's'}.`, run: () => Z.use(d.key) });
    });
    if (!(S.combat && S.combat.active)) Z.harvestable().forEach(e => { const p = LIST[Z.sourceOf(e)]; out.push({ id: `fx:Harvest ${e.id}`, name: `Harvest ${p.name}: ${e.name}`, cost: 'free', own: true, spends: false, icon: '🧪', text: `1d6 minutes, then an Intelligence (Nature) check, DC 20 (Poisoner's Kit proficiency counts). Success: a dose. Failing by 5 or more: ${who()} ${verbFor(who(), 'is')} subjected to it.`, run: () => Z.harvest(e.id) }); });
    return out;
  };

  // Basic Poison stays potent for 1 minute: it is gone when the fight ends, and after a rest.
  function dryIn(c) { if (!c) return; Object.keys(c).forEach(k => { if (LIST[c[k].key] && LIST[c[k].key].basic) delete c[k]; }); }
  function dry() { dryIn(S.fx && S.fx.coats); (P.members || []).forEach(m => { if (m.id !== P.activeId && m.data && m.data.fx) dryIn(m.data.fx.coats); }); }
  ['endCombat', 'takeShortRest', 'takeLongRest'].forEach(n => wrap(n, function (o, a) { try { dry(); } catch (e) {} return o.apply(this, a); }));
  // Repeated saves at the end of the turn that ends and the start of the turn that begins (the character on screen, or a foe).
  // shortcut: the first turn of a fight has no start-of-turn save (nextTurn doesn't run for it); rare, the next round catches up.
  const sideOf = c => !c ? null : String(c.id) === String(P.activeId) ? pcSide() : isMemberId(c.id) ? null : ((e => e ? foeSide(e) : null)((S.enemies || []).find(x => String(x.id) === String(c.id))));
  // a hero off screen with a repeating poison: their sheet comes on screen for the save and its damage, then the one who was
  const offRep = () => P.members.filter(m => m.id !== P.activeId && m.data && m.data.fx && m.data.fx.poisonRep);
  function onSheet(id, f) { return asMember(id, () => { try { return f(); } finally { saveData(); } }); }
  function repeatOf(c, when) {
    const s = sideOf(c); if (s) return repeat(s, when);
    return !!c && offRep().some(m => String(m.id) === String(c.id)) && onSheet(c.id, () => repeat(pcSide(), when));
  }
  wrap('nextTurn', function (o, a) {
    try { if (S.combat && S.combat.active) repeatOf(S.combat.order[S.combat.turn], 'end'); } catch (e) { console.error(e); }
    const res = o.apply(this, a);
    try { if (S.combat && S.combat.active && repeatOf(S.combat.order[S.combat.turn], 'start')) redraw(); } catch (e) { console.error(e); }
    return res;
  });
  // When the fight ends, the turns go on: Burnt Othur Fumes is rolled out to its end. Carrion Crawler Mucus wears off
  // (shortcut: treated as the minute being up when the fight ends, like the monsters' repeated saves in js/monsters.js).
  wrap('endCombat', function (o, a) {
    const out = s => {
      const r = s.state(); if (!r || !REP[r.key]) return; const p = LIST[r.key];
      if (REP[r.key].when === 'start') { for (let k = 0; k < 50 && s.state() && s.up(); k++) repeat(s, 'start'); if (!s.up()) s.clear(); }
      else if (REP[r.key].when === 'end') { const gone = s.unset(p); s.clear(); logMsg(`⌛ ${s.name}: ${p.name} wears off as the fight ends${gone.length ? `: no longer ${gone.map(capW).join(' or ')}` : ''}.`); }
    };
    try {
      [pcSide()].concat((S.enemies || []).map(foeSide)).forEach(out);
      offRep().forEach(m => onSheet(m.id, () => out(pcSide())));
    } catch (e) { console.error(e); }
    return o.apply(this, a);
  });
  // Pale Tincture counts days: rests and the clock (Spells.passTime: the campaign's time, copying spells, harvesting)
  if (window.Spells && Spells.passTime) { const pt = Spells.passTime; Spells.passTime = function (minutes, why) { const r = pt.apply(this, arguments); try { days(parseInt(minutes) || 0); } catch (e) { console.error(e); } return r; }; }
  // A rest: a sleep poison's hours pass before the sleepers get up (Spells.wakeUp), Pale Tincture's damage comes after the healing.
  // A party rest is one rest, so its hours count once for everyone.
  // shortcut: characters who rest one by one each pass their own hours for the whole party; use the party's rest buttons for one rest together
  let party = null;
  const quiet = (f, minutes) => { try { f(minutes); } catch (e) { console.error(e); } };
  const partyDone = () => { const m = party.mins; party = null; if (m) quiet(daySaves, m); };
  const rest = minutes => function (o, a) { if (!party || !party.mins) quiet(wear, minutes); if (party) party.mins = minutes; const r = o.apply(this, a); if (!party) quiet(daySaves, minutes); return r; };
  wrap('partyLongRest', function (o, a) { party = {}; try { return o.apply(this, a); } finally { partyDone(); } });
  wrap('partyShortRest', function (o, a) { party = {}; return Promise.resolve(o.apply(this, a)).finally(partyDone); });
  wrap('takeShortRest', rest(60));
  wrap('takeLongRest', rest(480));
})();
