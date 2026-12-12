// =====================================================================
// SITUATIONS: underwater combat and improvised weapons (PHB 2024 "Playing the Game" and the Rules Glossary)
// ---------------------------------------------------------------------
//   Underwater    🌊 in the Battle view's top bar (kept with the party, like the scene's light) says the fight is underwater:
//                 - a melee weapon attack by a creature without a Swim Speed has Disadvantage unless the weapon deals
//                   Piercing damage (your weapons, and a monster's melee attacks by their first damage type);
//                 - a ranged weapon attack (a thrown weapon too) has Disadvantage within its normal range and automatically
//                   misses beyond it;
//                 - everything underwater has Resistance to Fire damage: you (with your other resistances) and the foes you
//                   hit with a weapon or a spell.
//   Foe damage    Situations.foeDamage applies a foe's own Immunities, Resistances and Vulnerabilities (its stat block, its
//                 effects, Petrified) to damage the party deals, type by type, with the underwater Fire Resistance counted
//                 once. js/combat.js damageEnemyTyped(e, amount, byType, opts) runs it and then damageEnemy.
//                 Situations.condImmune(e, 'poisoned'): is the foe immune to a condition (the same sources)?
//                 A Swim Speed is the one in the Speed box ("30ft, swim 30") or from a magic item (Ring of Swimming,
//                 Mariner's Armor); the Ring of Water Walking's is not one. A monster's comes from its stat block.
//                 Unarmed Strikes and spell attacks are not weapon attacks and are not affected.
//   Improvised    "+ Improvised Weapon" under the Weapons (and 🪑 among the buttons in a fight) adds a row named
//   weapons       "Improvised Weapon (frying pan)": 1d4 of the type you choose, no Proficiency Bonus (the Tavern Brawler
//                 feat, as a "Feat: Tavern Brawler" tracker, gives it), thrown 20/60. A melee weapon without the Thrown
//                 property set to Ranged is thrown as an improvised weapon too (1d4, 20/60). engine/features.js
//                 (weaponProfile) and js/range.js do the rules; this file adds the button.
//   Squeezing     js/terrain.js: a Large or bigger creature can move through, and stop in, a gap one square narrower than
//                 itself; each foot there costs 1 extra foot (Difficult Terrain).
// Not covered: an object or creature only partly in the water (the whole fight is underwater or not), holding breath and
// suffocation (js/hazards.js), a weapon that "resembles" another (name the row after that weapon instead), damage typed
// by hand in a foe's 🩸 box (no type), a stat-block entry with a condition the app can't check ("from weapons wielded by
// creatures under a Bless spell"), falling damage (js/terrain.js has its own).
//   Situations.underwater(), Situations.setUnderwater(on), Situations.swims(memberId | foe), Situations.pcAttack(w, wp, target),
//   Situations.foeAttack(e, a, ranged), Situations.foeDamage(e, amount, byType, opts), Situations.addImprovised(object, type),
//   Situations.improvised(), Situations.sceneHTML(), Situations.extras()
// =====================================================================
(function () {
  if (typeof P === 'undefined' || !window.SRDEngine) return;
  const X = window.Situations = {};
  const who = () => ($('charName') && $('charName').value) || 'You';
  const render = () => { if (window.Battle && Battle.render) Battle.render(); if (typeof renderPlay === 'function') renderPlay(); };

  // ---------- underwater ----------
  X.underwater = () => !!P.underwater;
  X.setUnderwater = on => {
    on = !!on; if (!!P.underwater === on) return;
    if (on) P.underwater = true; else delete P.underwater;
    logMsg(on ? '🌊 **The fight is underwater.** Melee weapon attacks without a Swim Speed have Disadvantage unless the weapon deals Piercing damage; ranged weapon attacks have Disadvantage, and miss beyond their normal range; everything has Resistance to Fire damage.' : '🌊 The fight is no longer underwater.');
    if (typeof saveData === 'function') saveData(); render();
  };
  // A Swim Speed: a member's Speed box and magic items (not the Ring of Water Walking), a foe's stat block.
  const foeOf = x => (x && typeof x === 'object' && S.enemies.includes(x) ? x : S.enemies.find(e => String(e.id) === String(x)) || null);
  X.swims = x => {
    const e = foeOf(x);
    if (e) {
      const sp = e.speed && typeof e.speed === 'object' ? e.speed : null, M = window.Terrain && Terrain.monsterOf ? Terrain.monsterOf(e) : null;
      return (parseInt(sp && sp.swim) || 0) > 0 || (parseInt(M && M.speed && M.speed.swim) || 0) > 0;
    }
    const k = String(x == null ? P.activeId : x), m = typeof memberById === 'function' ? memberById(k) : null;
    const text = k === String(P.activeId) ? ($('charSpeed') ? $('charSpeed').value : '') : (m && m.data && m.data.speed) || '';
    if (/swim\D{0,3}[1-9]/i.test(String(text))) return true;
    if (window.ItemFX && ItemFX.speeds) { try { return (ItemFX.speeds(k, { walk: 30, swim: 0 }, true).swim || 0) > 0; } catch (e) {} }
    return false;
  };
  // Your weapon attack: { dis } or { miss }, or null. wp: the weapon's profile; a thrown weapon is a ranged attack (js/range.js).
  // Strong wind (⚠️ Hazards → 🌦️ Environment, js/hazards.js): Disadvantage on ranged weapon attack rolls, with or without water.
  const windy = () => !!(window.Hazards && Hazards.windy && Hazards.windy());
  X.pcAttack = (w, wp, target) => {
    const r = pcUnder(w, wp, target); if (r && r.miss) return r;
    const ranged = wp && !wp.unarmed && (wp.ranged || !!(window.Range && Range.pending && Range.pending.thrown));
    return windy() && ranged ? { dis: [r && r.dis, 'strong wind (ranged weapon)'].filter(Boolean).join(', ') } : r;
  };
  function pcUnder(w, wp, target) {
    if (!P.underwater || !wp || wp.unarmed) return null;
    const pend = window.Range && Range.pending, ranged = wp.ranged || !!(pend && pend.thrown);
    if (ranged) {
      if (pend && pend.longRange) return { miss: 'Underwater: a ranged weapon attack beyond its normal range automatically misses' };
      return { dis: 'underwater (ranged weapon)' };
    }
    if (X.swims(P.activeId)) return null;
    if (/piercing/i.test(String(wp.dmgType || ''))) return null;
    return { dis: 'underwater (no Swim Speed, not a Piercing weapon)' };
  }
  // A monster's attack on you: { dis: [], miss }.
  X.foeAttack = (e, a, ranged) => {
    const r = foeUnder(e, a, ranged); if (r && r.miss) return r;
    return windy() && ranged && a && !a.spell ? { dis: ((r && r.dis) || []).concat('strong wind (ranged weapon)') } : r;   // a spell attack is not a weapon attack
  };
  function foeUnder(e, a, ranged) {
    if (!P.underwater || !e || !a) return null;
    if (ranged) {
      const c = window.Range && Range.foeCtx ? Range.foeCtx(e, a) : {};
      if (c.longRange) return { dis: [], miss: 'Underwater: a ranged attack beyond its normal range automatically misses' };
      return { dis: ['underwater (ranged attack)'] };
    }
    if (X.swims(e)) return null;
    const d0 = (a.damage || []).find(d => !d.alt && !d.if) || (a.damage || [])[0];
    if (d0 && /piercing/i.test(String(d0.type || ''))) return null;
    return { dis: [`underwater (${e.name} has no Swim Speed${d0 ? `; ${String(d0.type).toLowerCase()}, not piercing` : ''})`] };
  }
  // ---------- a foe's own Resistances, Immunities and Vulnerabilities (its stat block) ----------
  // Damage you (or a companion, a summon, a feature, a spell) deal to a foe, by type ({ fire: 6, slashing: 4 }), or one type
  // as a string ('fire'). opts: { magical, silvered, adamantine, spell }: a magic weapon or a spell gets past a Resistance
  // "from nonmagical attacks" (older or homebrew stat blocks; the SRD 5.2.1 ones have none). Per type (PHB 2024 order):
  // Immunity: 0; Resistance: half, rounded down (several Resistances count once: the stat block, Petrified, underwater Fire);
  // then Vulnerability: double. A type's share is scaled to `amount` when that is less than the roll (half on a save), each
  // type rounded on its own; damage not in byType (already adjusted, such as a coated weapon's poison) is left as it is.
  // A Resistance to all damage from an effect (Potion of Invulnerability) is left to damageEnemy (js/combat.js), so it is not
  // applied twice. Returns { amount, note, byType }.
  const lc = x => String(x == null ? '' : x).toLowerCase().trim();
  const capT = s => s.charAt(0).toUpperCase() + s.slice(1);
  const recOf = e => { try { const k = e && (e.monster || e.slug); if (!k) return null; return (SRDEngine.lookupMonster && SRDEngine.lookupMonster(k)) || (window.Terrain && Terrain.monsterOf ? Terrain.monsterOf(e) : null); } catch (x) { return null; } };
  const listsOf = e => {
    const M = recOf(e) || {}, out = { resist: [], immune: [], vuln: [], allRes: false };
    const fx = [].concat(e.effects || [], e.fxEffects || []).filter(x => x && x.mods);
    const own = (e.effects || []).filter(x => x && x.mods && [].concat(x.mods.resist || []).includes('all'));
    out.allRes = own.length > 0;   // damageEnemy (js/combat.js) halves it
    [['resist', ['resist']], ['immune', ['immune']], ['vuln', ['vuln', 'vulnerable']]].forEach(([k, keys]) => keys.forEach(kk => {
      [].concat(M[kk] || [], Array.isArray(e[kk]) ? e[kk] : [], ...fx.filter(x => !(k === 'resist' && own.includes(x))).map(x => x.mods[kk] || [])).forEach(v => out[k].push(v));
    }));
    out.petrified = (() => { const c = (e.conditions || {}).petrified; return typeof isOn === 'function' ? isOn(c) : !!c; })();
    return out;
  };
  // Does a stat-block entry ("fire", "all", "bludgeoning, piercing, and slashing from nonmagical attacks") cover this damage?
  const covers = (entry, t, o) => {
    const s = lc(entry); if (!s || !t) return false;
    if (s === t || s === 'all') return true;
    if (!new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s)) return false;
    const silver = /silver/.test(s) && o.silvered, adam = /adamantine/.test(s) && o.adamantine;
    if (/non-?magical|aren'?t magical|not magical/.test(s)) return !(o.magical || o.spell || silver || adam);
    if (/silver|adamantine/.test(s)) return !(silver || adam);
    return false;   // another condition the app can't check (a Bless spell on the attacker, a type chosen in play): not applied
  };
  X.foeDamage = (e, amount, byType, opts) => {
    const n = Math.max(0, parseInt(amount) || 0), o = opts || {};
    if (typeof byType === 'string') byType = { [byType]: n };
    const raw = {}; Object.keys(byType || {}).forEach(k => { const t = lc(k), v = Math.max(0, parseInt(byType[k]) || 0); if (t && v) raw[t] = (raw[t] || 0) + v; });
    const sum = Object.keys(raw).reduce((t, k) => t + raw[k], 0);
    if (!n || !sum || !e || typeof e !== 'object') return { amount: n, note: '' };
    // each type's share of `amount`: rounded down, the points left over to the biggest fractions
    let share = raw;
    if (sum > n) {
      share = {}; let used = 0; const ks = Object.keys(raw), fr = k => raw[k] * n / sum;
      ks.forEach(k => { share[k] = Math.floor(fr(k)); used += share[k]; });
      ks.slice().sort((a, b) => (fr(b) - share[b]) - (fr(a) - share[a])).slice(0, n - used).forEach(k => { share[k]++; });
    }
    const L = listsOf(e), uw = !!P.underwater, mine = [], wet = [], out = {};
    let total = n - Object.keys(share).reduce((t, k) => t + share[k], 0);
    Object.keys(share).forEach(t => {
      const v = share[t]; let a = v;
      if (!v) { out[t] = 0; return; }
      if (L.immune.some(x => covers(x, t, o))) { a = 0; mine.push(`is immune to ${capT(t)} (${v} becomes 0)`); }
      else {
        // opts.ignoreRes: types whose Resistance doesn't count (Elemental Adept, Poisoner: js/feats.js)
        const res = !L.allRes && !(o.ignoreRes || []).includes(t) && (L.resist.some(x => covers(x, t, o)) || L.petrified), water = uw && t === 'fire' && !L.allRes && !res;
        const vul = L.vuln.some(x => covers(x, t, o));
        if (res || water) a = Math.floor(a / 2);
        if (vul) a *= 2;
        if (water) wet.push(`Resistance to Fire${vul ? ', then Vulnerability' : ''} (${v} becomes ${a})`);
        else if (res && vul) mine.push(`resists${L.petrified ? ' (Petrified)' : ''} and is vulnerable to ${capT(t)} (${v} becomes ${a})`);
        else if (res) mine.push(`resists ${capT(t)}${L.petrified && !L.resist.some(x => covers(x, t, o)) ? ' (Petrified)' : ''} (${v} becomes ${a})`);
        else if (vul) mine.push(`is vulnerable to ${capT(t)} (${v} becomes ${a})`);
      }
      out[t] = a; total += a;
    });
    const rgn = total > 0 && window.Monsters && Monsters.regenHit ? Monsters.regenHit(e, out).trim() : '';      // a Troll's Acid or Fire: no regeneration on its next turn
    const note = [mine.length ? `${e.name || 'The foe'} ${mine.join(', ')}` : '', wet.length ? `underwater: ${wet.join(', ')}` : '', rgn].filter(Boolean).join('; ');
    return { amount: Math.max(0, total), note, byType: out };
  };
  // Immune to a condition: the stat block, a list typed on the foe, an effect on it (mods.immune, as Heroism), and Petrified for Poisoned.
  X.condImmune = (e, cond) => {
    const c = lc(cond), M = recOf(e) || {}, lists = x => [x.conditionImmune, x.condImmune];
    const fx = [].concat(e.effects || [], e.fxEffects || []).filter(x => x && x.mods);
    return (c === 'poisoned' && listsOf(e).petrified) || [].concat(...lists(M), ...lists(e), ...fx.map(x => [].concat(x.mods.immune, ...lists(x.mods)))).some(v => lc(v).split(/\s*[,;]\s*/).includes(c));
  };
  if (window.SpellFX && SpellFX.resist) {
    const res = SpellFX.resist;
    SpellFX.resist = function () { const out = res.apply(this, arguments); if (P.underwater && !out.includes('fire')) out.push('fire'); if (isOn(S.conditions.petrified) && !out.includes('all')) out.push('all'); return out; };   // Petrified: Resistance to all damage
  }
  X.sceneHTML = () => `<label class="muted bt-underwater" title="The fight is underwater: Disadvantage on many weapon attacks, Resistance to Fire (PHB Underwater Combat)"><input type="checkbox" ${P.underwater ? 'checked' : ''} onchange="Situations.setUnderwater(this.checked)"> 🌊 Underwater</label>` + (window.Hazards && Hazards.envChips ? Hazards.envChips() : '');   // the environment (js/hazards.js)

  // ---------- improvised weapons ----------
  const TYPES = ['Bludgeoning', 'Piercing', 'Slashing'];
  X.addImprovised = (object, type) => {
    const obj = String(object || '').trim().replace(/[()]/g, '').slice(0, 40);
    const t = TYPES.find(x => x.toLowerCase() === String(type || '').toLowerCase()) || 'Bludgeoning';
    const name = `Improvised Weapon${obj ? ` (${obj})` : ''}`;
    S.weapons = S.weapons.filter(w => !w.placeholder);
    const row = { id: newId(), name, ability: 'str', dmgDice: '1d4', dmgType: t, isProf: true, range: 'melee' };
    S.weapons.push(row);
    if (typeof renderWeapons === 'function') renderWeapons();
    if (typeof saveData === 'function') saveData(); render();
    logMsg(`🪑 ${who()} ${verbFor(who(), 'picks')} up an **${name}**: 1d4 ${t}, no Proficiency Bonus${hasBrawler() ? ' (Tavern Brawler: proficient)' : ''}, thrown 20/60.`);
    return row;
  };
  const hasBrawler = () => (S.trackers || []).some(t => /^(Feat:\s*)?Tavern Brawler\b/.test(t.name || '')) || [].concat(S.feats || []).some(f => /^(Feat:\s*)?Tavern Brawler\b/.test(typeof f === 'string' ? f : (f && f.name) || ''));
  X.improvised = () => {
    openModal('🪑 Improvised weapon', `<p class="tiny muted">An object used as a weapon (a table leg, a frying pan, broken glass): 1d4 damage of a fitting type, no Proficiency Bonus${hasBrawler() ? ' (Tavern Brawler makes you proficient)' : ''}, thrown 20/60. If it is just like a real weapon, add that weapon instead.</p>
      <div class="tiny"><label>Object <input id="impObj" placeholder="chair leg" style="width:140px"></label> <select id="impType">${TYPES.map(t => `<option value="${t}">${t}</option>`).join('')}</select></div>
      <div style="margin-top:8px"><button class="mini-btn" id="impAdd">🪑 Add to the weapons</button></div>`);
    const b = $('impAdd'); if (b) b.onclick = () => { const o = $('impObj').value, t = $('impType').value; closeModal(); X.addImprovised(o, t); };
  };
  X.extras = () => (S.combat && S.combat.active ? [{ id: 'fx:Improvised weapon', name: 'Improvised weapon', cost: 'free', own: true, icon: '🪑', text: 'Pick up an object to fight with: 1d4, no Proficiency Bonus, thrown 20/60.', run: X.improvised }] : []);
})();
