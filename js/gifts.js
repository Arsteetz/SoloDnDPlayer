// =====================================================================
// SUPERNATURAL GIFTS (gap analysis nice-to-have; DMG 2024 chapter 3, "Supernatural Gifts", pp. 98-99)
// A Blessing (from a god) or a Charm (from a powerful spirit) is a line in the character's Inventory, so the
// magic item rules (engine/features.js) pick up what it gives: no Attunement, never sold, not in treasure rolls.
// The 🎁 Gifts button among a character's buttons grants, uses and removes them. You are the DM: you decide when
// a gift is earned. A character can't have two of the same Blessing or Charm.
//   Blessing of Health / Understanding   CON / WIS +2, up to 22 (the score on the sheet; taken back when the
//                                        Blessing goes, also when its Inventory line is deleted)
//   Blessing of Magic Resistance         Advantage on saves against spells: a monster's spell (js/monsters.js,
//                                        also the save it repeats) and a spell in the Encounter Table engine
//   Blessing of Protection               +1 AC and saving throws
//   Blessing of Valhalla                 Magic action: 2 warrior spirits (Berserkers), as a silver Horn of
//                                        Valhalla; then not again for 7 days. The spirits are not put on the map.
//   Blessing of Weapon Enhancement       one nonmagical weapon becomes +1 (its name gets " +1", which the
//                                        weapon rules read; the name is put back when the Blessing goes)
//   Blessing of Wound Closure            as a Periapt of Wound Closure (which now works too, while attuned): a
//                                        Death Saving Throw of 9 or lower becomes a 10, and a Hit Point Die
//                                        rolled to regain Hit Points restores double
//   Charm of Animal Conjuring / Darkvision   cast Conjure Animals / Darkvision three times
//   Charm of Restoration                 3 charges: Greater Restoration (2) or Lesser Restoration (1)
//                                        A Charm's spell uses no spell slot and no components (like a scroll,
//                                        js/scrolls.js), its normal casting time, range and duration, and the
//                                        character's spell save DC and attack bonus. A character with no
//                                        spellcasting ability uses 8 + Proficiency Bonus + the best of INT, WIS
//                                        and CHA (the book doesn't say; this is the app's ruling).
//   Charm of Feather Falling             as a Ring of Feather Falling (which now works too, while attuned) for
//                                        10 days: a fall on the map, or into a pit trap, deals no falling damage
//   Charm of Heroism                     Magic action, once: a Potion of Heroism (10 Temporary Hit Points, Bless
//                                        without Concentration for 1 hour)
//   Charm of the Slayer                  one weapon becomes a Dragon Slayer or Giant Slayer for 9 days
//   Charm of Vitality                    Magic action, once: a Potion of Vitality (Exhaustion gone, Poisoned
//                                        ends, Hit Point Dice restore their maximum until the next day passes)
// Days: "A day passes" in the 🎁 window (the whole party), and Day's end in 🧭 Travel (js/travel.js), count down
// the Feather Falling and Slayer Charms, the Valhalla wait and the Vitality day.
// State: S.fx.gifts[key] = { left, days, cool, abil, gain, weapon: { id, was, now } }, S.fx.vitality (a day of it).
//   Gifts.LIST, Gifts.has(key, data), Gifts.grant(key), Gifts.remove(key), Gifts.bind(key, weaponId, slayer),
//   Gifts.use(key), Gifts.cast(key, spellName), Gifts.day(quiet), Gifts.partyDay(), Gifts.featherFall(data),
//   Gifts.woundClosure(data), Gifts.reconcile(), Gifts.open(), Gifts.extras()
// =====================================================================
(function () {
  const E = window.SRDEngine; if (!E || typeof P === 'undefined') return;
  const G = window.Gifts = {};
  const PACK = 'Supernatural gifts (DMG)';
  const who = () => ($('charName') && $('charName').value) || 'You';
  const B = 'Blessing', C = 'Charm';
  G.LIST = {
    health: { kind: B, name: 'Blessing of Health', abil: 'con', text: 'Your Constitution score increases by 2, up to a maximum of 22.' },
    magicRes: { kind: B, name: 'Blessing of Magic Resistance', fx: [{ type: 'adv', target: 'save_vs_spell' }], text: 'You have Advantage on saving throws against spells and other magical effects.' },
    protection: { kind: B, name: 'Blessing of Protection', mods: { acBonus: 1, saveBonus: 1 }, text: 'You gain a +1 bonus to AC and saving throws.' },
    understanding: { kind: B, name: 'Blessing of Understanding', abil: 'wis', text: 'Your Wisdom score increases by 2, up to a maximum of 22.' },
    valhalla: { kind: B, name: 'Blessing of Valhalla', act: true, text: 'A Magic action: summon spirit warriors as if blowing a silver Horn of Valhalla (2 Berserkers, Friendly to you and your allies, for 1 hour or until they drop to 0 Hit Points). Then not again until 7 days have passed.' },
    weapon: { kind: B, name: 'Blessing of Weapon Enhancement', weapon: 'plus', text: 'One nonmagical weapon in your possession becomes a +1 Weapon while you wield it.' },
    wound: { kind: B, name: 'Blessing of Wound Closure', text: 'The benefits of a Periapt of Wound Closure: a Death Saving Throw of 9 or lower counts as a 10, and a Hit Point Die you roll to regain Hit Points restores double.' },
    animals: { kind: C, name: 'Charm of Animal Conjuring', spells: { 'Conjure Animals': 1 }, uses: 3, text: 'You can cast Conjure Animals. Once used three times, the Charm vanishes.' },
    darkvision: { kind: C, name: 'Charm of Darkvision', spells: { Darkvision: 1 }, uses: 3, text: 'You can cast Darkvision. Once used three times, the Charm vanishes.' },
    feather: { kind: C, name: 'Charm of Feather Falling', days: 10, text: 'The benefits of a Ring of Feather Falling (you descend 60 feet per round and take no damage from falling) for 10 days; then the Charm vanishes.' },
    heroism: { kind: C, name: 'Charm of Heroism', act: true, text: 'A Magic action, once: the benefit of a Potion of Heroism (10 Temporary Hit Points, and Bless without Concentration, for 1 hour). Then the Charm vanishes.' },
    restoration: { kind: C, name: 'Charm of Restoration', spells: { 'Greater Restoration': 2, 'Lesser Restoration': 1 }, uses: 3, text: '3 charges: cast Greater Restoration (2 charges) or Lesser Restoration (1 charge). Once all are spent, the Charm vanishes.' },
    slayer: { kind: C, name: 'Charm of the Slayer', weapon: 'slayer', days: 9, text: 'One weapon in your possession becomes a Dragon Slayer or Giant Slayer (the DM\'s choice) for 9 days; then the Charm vanishes and the weapon returns to normal.' },
    vitality: { kind: C, name: 'Charm of Vitality', act: true, text: 'A Magic action, once: the benefit of a Potion of Vitality (all Exhaustion removed, the Poisoned condition ends, and for 24 hours each Hit Point Die you spend restores its maximum). Then the Charm vanishes.' },
  };
  E.ITEMS = E.ITEMS || {};
  Object.entries(G.LIST).forEach(([k, g]) => {
    const id = 'gift:' + k;
    if (!E.ITEMS[id]) E.ITEMS[id] = Object.assign({ id, name: g.name, type: 'gift', rarity: `Supernatural gift (${g.kind})`, text: g.text, pack: PACK }, g.fx ? { fx: g.fx } : {}, g.mods ? { mods: g.mods } : {});
  });

  // ---------- reading ----------
  const norm = n => String(n || '').toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
  const BYNAME = {}; Object.entries(G.LIST).forEach(([k, g]) => { BYNAME[norm(g.name)] = k; });
  const keyOf = i => { if (!i) return null; if (i.gift && G.LIST[i.gift]) return i.gift; const id = String(i.itemId || ''); if (id.startsWith('gift:') && G.LIST[id.slice(5)]) return id.slice(5); return BYNAME[norm(i.name)] || null; };
  const isMe = d => !d || d === S;
  const invOf = d => (isMe(d) ? S.inventory : d.inventory) || [];
  const carried = i => i && (i.qty === undefined || (parseInt(i.qty) || 0) > 0);
  const entryOf = (k, d) => invOf(d).find(i => carried(i) && keyOf(i) === k) || null;
  G.has = (k, d) => !!entryOf(k, d);
  const fxOf = d => { const o = isMe(d) ? S : d; o.fx = o.fx || {}; return o.fx; };
  const state = d => { const f = fxOf(d); return f.gifts || (f.gifts = {}); };
  G.state = state;
  // a magic item worn (and attuned when it needs it)
  const itemByName = n => Object.values(E.ITEMS || {}).find(x => norm(x.name) === norm(n)) || null;
  const wears = (d, n) => { const def = itemByName(n); return invOf(d).some(i => carried(i) && norm(i.name) === norm(n) && i.equipped !== false && i.worn !== false && (!def || !def.attune || !!i.attuned)); };
  G.featherFall = d => G.has('feather', d) ? 'Charm of Feather Falling' : wears(d, 'Ring of Feather Falling') ? 'Ring of Feather Falling' : '';
  G.woundClosure = d => G.has('wound', d) ? 'Blessing of Wound Closure' : wears(d, 'Periapt of Wound Closure') ? 'Periapt of Wound Closure' : '';

  const refresh = () => {
    if (window.FX && FX.invalidate) FX.invalidate();
    if (typeof renderInventory === 'function') renderInventory();
    if (typeof renderSpells === 'function') renderSpells();
    if (typeof renderPlay === 'function') renderPlay();
    if (typeof saveData === 'function') saveData();
    if (window.Battle && Battle.render) Battle.render();
  };

  // ---------- ability scores (Health, Understanding) ----------
  function raise(k, a) {
    const el = $(`stat${cap(a)}`); if (!el) return;
    const cur = parseInt(el.value) || 10, n = Math.max(0, Math.min(2, 22 - cur));
    const s = state()[k]; s.abil = a; s.gain = n;
    if (n) { el.value = cur + n; logMsg(`💪 ${ABILITY_NAMES[a]} ${cur} → **${cur + n}** (${G.LIST[k].name}).`); }
    else logMsg(`💪 ${ABILITY_NAMES[a]} is already ${cur}: the ${G.LIST[k].name} can't raise it past 22.`);
    if (typeof refreshSheet === 'function') try { refreshSheet(); } catch (e) {}
  }
  function lower(k, s) {
    if (!s || !s.abil || !s.gain) return;
    const el = $(`stat${cap(s.abil)}`); if (!el) return;
    const cur = parseInt(el.value) || 10, to = Math.max(1, cur - s.gain);
    el.value = to; logMsg(`💪 ${ABILITY_NAMES[s.abil]} ${cur} → **${to}**: the ${G.LIST[k].name} is gone.`); s.gain = 0;
    if (typeof refreshSheet === 'function') try { refreshSheet(); } catch (e) {}
  }

  // ---------- weapons (Weapon Enhancement, the Slayer) ----------
  const weapons = () => S.weapons || [];
  const magicWeapon = w => /\+[1-3]\b/.test(String(w.name || '')) || !!(w.itemId && E.ITEMS[w.itemId]) || Object.values(E.ITEMS || {}).some(x => x.type === 'weapon' && norm(w.name).includes(norm(x.name)));
  const boundTo = (k, d) => { const s = state(d)[k]; return s && s.weapon ? (isMe(d) ? weapons() : (d.weapons || [])).find(w => String(w.id) === String(s.weapon.id)) || null : null; };
  G.choices = k => weapons().filter(w => !magicWeapon(w) && w.name && !/^unarmed/i.test(w.name));
  G.bind = (k, wid, slayer) => {
    const g = G.LIST[k]; if (!g || !g.weapon || !G.has(k)) return false;
    const s = state()[k] || (state()[k] = {});
    if (boundTo(k)) { logMsg(`🚫 The ${g.name} is already on ${boundTo(k).name}.`); return false; }
    const w = weapons().find(x => String(x.id) === String(wid)); if (!w) return false;
    if (magicWeapon(w)) { logMsg(`🚫 ${w.name} is already a magic weapon: the ${g.name} needs a nonmagical one.`); return false; }
    let now;
    if (g.weapon === 'plus') now = `${w.name} +1`;
    else {
      const kind = /giant/i.test(String(slayer || '')) ? 'Giant Slayer' : 'Dragon Slayer';
      if (!itemByName(kind)) { logMsg(`🚫 ${kind} is not in the item list.`); return false; }
      now = `${kind} ${w.name}`;
    }
    s.weapon = { id: w.id, was: w.name, now }; w.name = now;
    logMsg(`⚔️ ${whose(who(), 'Your')} **${s.weapon.was}** becomes **${now}** (${g.name})${g.weapon === 'plus' ? ': +1 to attack and damage rolls.' : `: a ${now.replace(' ' + s.weapon.was, '')}, +1 to attack and damage rolls and extra damage against ${/Giant/.test(now) ? 'Giants' : 'Dragons'}, for ${s.days === undefined ? g.days : s.days} days.`}`);
    refresh(); return true;
  };
  function unbind(k, s, d) {
    if (!s || !s.weapon) return;
    const list = isMe(d) ? weapons() : (d.weapons || []), w = list.find(x => String(x.id) === String(s.weapon.id));
    if (w) {
      if (w.name === s.weapon.now) w.name = s.weapon.was;
      else if (G.LIST[k].weapon === 'plus') w.name = String(w.name).replace(/\s*\+1$/, '');
      else w.name = String(w.name).replace(/^(Dragon|Giant) Slayer\s+/i, '');
      logMsg(`⚔️ ${w.name} is a normal weapon again (the ${G.LIST[k].name} is gone).`);
    }
    delete s.weapon;
  }

  // ---------- granting and removing ----------
  function setUp(k, e) {
    const g = G.LIST[k], s = state()[k] = {};
    e.gift = k; e.itemId = 'gift:' + k; e.name = g.name; e.qty = 1;
    if (g.uses) s.left = g.uses;
    if (g.days) s.days = g.days;
    if (g.abil) raise(k, g.abil);
    return s;
  }
  G.grant = k => {
    const g = G.LIST[k]; if (!g) return false;
    if (G.has(k)) { logMsg(`🚫 ${who()} already ${verbFor(who(), 'has')} the ${g.name}: a character can't benefit from two of the same ${g.kind}.`); return false; }
    const e = { id: newId(), name: g.name, qty: 1 }; S.inventory.push(e);
    logMsg(`🎁 **${who()} ${verbFor(who(), 'receives')} the ${g.name}** (Supernatural Gift, ${g.kind}): ${g.text}${g.weapon ? ' Choose the weapon in 🎁 Gifts.' : ''}`);
    setUp(k, e); refresh(); return true;
  };
  function vanish(k, why, d) {
    const s = state(d)[k];
    if (s) { if (isMe(d)) lower(k, s); unbind(k, s, d); }
    delete state(d)[k];
    if (isMe(d)) S.inventory = S.inventory.filter(i => keyOf(i) !== k); else d.inventory = (d.inventory || []).filter(i => keyOf(i) !== k);
    if (why) logMsg(`🎁 The **${G.LIST[k].name}** ${why}.`);
  }
  G.remove = k => { if (!G.has(k) && !state()[k]) return false; vanish(k, `is taken away from ${who()}`); refresh(); return true; };
  // The Inventory is where gifts live: one typed or deleted there is set up or taken back here (before each redraw).
  let reconciling = false;
  G.reconcile = () => {
    if (reconciling || typeof S === 'undefined' || !S || !Array.isArray(S.inventory)) return;
    reconciling = true;
    try {
      const st = state(), seen = new Set();
      S.inventory.slice().forEach(i => {
        const k = keyOf(i); if (!k) return;
        if (seen.has(k)) { S.inventory = S.inventory.filter(x => x !== i); logMsg(`🎁 ${who()} already ${verbFor(who(), 'has')} the ${G.LIST[k].name}: the second one is removed (no two of the same gift).`); return; }
        seen.add(k);
        if ((parseInt(i.qty) || 0) !== 1 && carried(i)) i.qty = 1;
        if (!st[k] && carried(i)) { logMsg(`🎁 **${who()} ${verbFor(who(), 'has')} the ${G.LIST[k].name}** (Supernatural Gift, ${G.LIST[k].kind}): ${G.LIST[k].text}`); setUp(k, i); }
        else { i.gift = k; i.itemId = 'gift:' + k; }
      });
      Object.keys(st).forEach(k => { if (!G.LIST[k]) { delete st[k]; return; } if (!G.has(k)) vanish(k, `is gone from ${whose(who())} Inventory`); });
    } finally { reconciling = false; }
  };

  // ---------- using ----------
  const inFight = () => S.combat && S.combat.active && window.Battle;
  const actWhy = () => {
    if (typeof pcRestrictions === 'function' && typeof blockReason === 'function') { const r = blockReason(pcRestrictions(), ['action']); if (r) return r; }
    if (!inFight()) return '';
    if (String((S.combat.order[S.combat.turn] || {}).id) !== String(P.activeId)) return 'it is not your turn';
    const t = Battle.turn(); return t.action && !(t.extraActions > 0) ? 'no action left this turn' : '';
  };
  const spendAction = () => { if (!inFight()) return; const t = Battle.turn(); if (!t.action) t.action = true; else if (t.extraActions > 0) t.extraActions--; };
  G.use = k => {
    const g = G.LIST[k]; if (!g || !g.act || !G.has(k)) return false;
    const s = state()[k] || {};
    if (k === 'valhalla' && s.cool > 0) { logMsg(`🚫 The Blessing of Valhalla can't be used again for ${s.cool} more day${s.cool === 1 ? '' : 's'}.`); return false; }
    const why = actWhy(); if (why) { logMsg(`🚫 ${who()} can't use the ${g.name}: ${why}.`); return false; }
    spendAction();
    if (k === 'valhalla') {
      s.cool = 7;
      logMsg(`📯 **${who()} ${verbFor(who(), 'calls')} on the Blessing of Valhalla** (Magic action): **2 warrior spirits** from Ysgard appear in unoccupied spaces within 60 feet. Each uses the **Berserker** stat block, is Friendly to ${who()} and their allies, follows commands, has Immunity to the Charmed and Frightened conditions, and returns to Ysgard after 1 hour or at 0 Hit Points.\n*The app doesn't put summoned creatures on the map: run the two Berserkers by hand. The Blessing can be used again in 7 days.*`);
    } else if (k === 'heroism') {
      const el = $('charTempHP'), had = parseInt(el && el.value) || 0;
      if (el && had < 10) el.value = 10;
      if (window.Spells && Spells.addEffect) Spells.addEffect(P.activeId, { name: 'Bless (Charm of Heroism)', mods: { attackBonusDice: '1d4', saveBonusDice: '1d4' }, source: P.activeId, conc: false, rounds: 600 });
      vanish(k, '');
      logMsg(`🦸 **${who()} ${verbFor(who(), 'uses')} the Charm of Heroism** (Magic action), as a Potion of Heroism: ${had < 10 ? '**10 Temporary Hit Points**' : `${verbFor(who(), 'keeps')} ${had} Temporary Hit Points (no more than 10 from the Charm)`} and **Bless** (+1d4 to attack rolls and saving throws) for 1 hour, without Concentration. The Charm vanishes.`);
      if (typeof hpChanged === 'function') try { hpChanged(); } catch (e) {}
    } else if (k === 'vitality') {
      const ex = parseInt(S.exhaustion) || 0, pois = S.conditions && isOn(S.conditions.poisoned);
      vanish(k, '');
      fxOf().vitality = 1;
      logMsg(`💗 **${who()} ${verbFor(who(), 'uses')} the Charm of Vitality** (Magic action), as a Potion of Vitality: ${ex ? `Exhaustion ${ex} → 0` : 'no Exhaustion to remove'}, ${pois ? 'the Poisoned condition ends' : 'not Poisoned'}, and for 24 hours each Hit Point Die spent restores its maximum. The Charm vanishes.`);
      if (ex && typeof changeExhaustion === 'function') changeExhaustion(-ex);
      if (pois) setCondition('poisoned', false);
    }
    refresh(); return true;
  };
  const isOn = c => !!c && (typeof c !== 'object' || c.on !== false);

  // Casting a Charm's spell: a temporary spell entry and no slot, as a scroll does (js/scrolls.js).
  const findSpell = n => { try { return n ? SRDEngine.findSpell(n) : null; } catch (e) { return null; } };
  const numbers = () => {
    const pb = typeof profBonus === 'function' ? profBonus() : 2;
    const own = typeof spellDC === 'function' ? spellDC() : 0, ab = ($('spellAbility') || {}).value || '';
    if (own && ab) return { dc: own, atk: pb + abilMod(ab) };
    const m = Math.max(abilMod('int'), abilMod('wis'), abilMod('cha'));
    return { dc: 8 + pb + m, atk: pb + m };
  };
  const stale = s => s.charm !== undefined || (s.fromCharm && !(S.concentration && S.concentration.spell === s.name));
  G.cleanup = () => { if ((S.spells || []).some(stale)) { S.spells = S.spells.filter(s => !stale(s)); if (typeof renderSpells === 'function') renderSpells(); } };
  const costOf = sp => (['action', 'bonus'].includes(sp.castTime) ? sp.castTime : sp.castTime === 'reaction' ? 'reaction' : 'long');
  G.cast = (k, name) => {
    const g = G.LIST[k]; if (!g || !g.spells || !G.has(k)) return false;
    const need = g.spells[name], s = state()[k] || {}; if (!need) return false;
    if ((s.left || 0) < need) { logMsg(`🚫 The ${g.name} has ${s.left || 0} charge${s.left === 1 ? '' : 's'} left; ${name} needs ${need}.`); return false; }
    const sp = findSpell(name); if (!sp) { logMsg(`🚫 ${name} is not in the app's spell list.`); return false; }
    const cost = costOf(sp);
    if (cost === 'long' && inFight()) { logMsg(`🚫 ${sp.name} takes ${sp.castTimeText || sp.castTime} to cast: not in a fight.`); return false; }
    G.cleanup();
    const lvl = parseInt(sp.level) || 0, id = 9900000 + Math.floor(Math.random() * 90000);
    S.spells.push({ id, name: sp.name, level: lvl ? String(lvl) : 'C', prepared: true, charm: k });
    if (inFight() && Battle.castUI) {
      const sl = lvl ? S.spellSlots[lvl] : null, keep = sl ? { max: sl.max, used: sl.used } : null, t = Battle.turn(), ss = t.slotSpell;
      try { if (sl) { sl.used = parseInt(sl.used) || 0; sl.max = sl.used + 1; } t.slotSpell = false; Battle.castUI(id); } finally { if (sl) { sl.max = keep.max; sl.used = keep.used; } t.slotSpell = ss; }
    } else window.castSpell(id);
    return true;
  };
  wrap('castSpell', function (o, a) {
    const id = a[0], s = (S.spells || []).find(x => x.id === id);
    if (s && s.fromCharm) {                                                        // a Charm's spell that attacks again later: the same numbers
      if (!(a[1] && a[1].repeat) || !(S.concentration && S.concentration.spell === s.name)) { G.cleanup(); return false; }
      const dcR = window.spellDC; try { window.spellDC = () => s.fromCharm.dc; Spells.scroll = s.fromCharm; return o.apply(this, a); } finally { window.spellDC = dcR; Spells.scroll = null; }
    }
    if (!s || s.charm === undefined) return o.apply(this, a);
    const k = s.charm, g = G.LIST[k], st = state()[k];
    if (!g || !G.has(k) || !st) { G.cleanup(); logMsg(`🚫 The Charm is gone.`); return false; }
    const need = (g.spells || {})[s.name] || 1;
    if ((st.left || 0) < need) { G.cleanup(); logMsg(`🚫 The ${g.name} has too few charges left for ${s.name}.`); return false; }
    const lvl = s.level === 'C' ? 0 : parseInt(s.level) || 0, n = numbers();
    const sl = lvl ? S.spellSlots[lvl] : null, keep = sl ? { max: sl.max, used: sl.used } : null;
    const t = inFight() ? Battle.turn() : null, ss = t ? t.slotSpell : undefined;
    const dc0 = window.spellDC, c0 = Spells.castCount || 0; let res;
    try {
      if (sl) { sl.used = parseInt(sl.used) || 0; sl.max = sl.used + 1; }        // the Charm stands in for the slot
      if (t) t.slotSpell = false;                                                 // and is not the turn's one spell with a slot
      window.spellDC = () => n.dc; Spells.scroll = { dc: n.dc, atk: n.atk, name: s.name, from: `the ${g.name}` };
      res = o.call(this, id, Object.assign({}, a[1] || {}, lvl ? { slot: lvl } : {}));
    } finally {
      window.spellDC = dc0; Spells.scroll = null;
      if (sl) { sl.max = keep.max; sl.used = keep.used; }
      if (t) t.slotSpell = ss;
    }
    if ((Spells.castCount || 0) > c0) {                                           // really cast (not only a target picker opened)
      st.left = (st.left || 0) - need;
      const inf = Spells.info ? Spells.info(s) : null;
      if (inf && inf.repeat && S.concentration && S.concentration.spell === s.name) { delete s.charm; s.fromCharm = { dc: n.dc, atk: n.atk, name: s.name, from: `the ${g.name}` }; }
      else S.spells = S.spells.filter(x => x !== s);
      logMsg(`🎁 Cast with the ${g.name} (save DC ${n.dc}, spell attack ${fmtMod(n.atk)}, no spell slot, no components): ${st.left > 0 ? `${st.left} charge${st.left === 1 ? '' : 's'} left` : 'the Charm vanishes'}.`);
      if (st.left <= 0) vanish(k, '');
      if (typeof renderSpellSlots === 'function') renderSpellSlots();
      refresh();
    }
    return res;
  });
  ['nextTurn', 'endCombat', 'switchMember', 'takeLongRest'].forEach(nm => wrap(nm, function (o, a) { try { G.cleanup(); } catch (e) {} return o.apply(this, a); }));

  // ---------- days ----------
  G.day = quiet => {
    const st = state(), f = fxOf(), out = [];
    if (f.vitality) { delete f.vitality; out.push('the Charm of Vitality\'s day is over'); }
    Object.keys(st).forEach(k => {
      const s = st[k], g = G.LIST[k]; if (!g) return;
      if (s.cool > 0) { s.cool--; out.push(s.cool ? `Valhalla in ${s.cool} day${s.cool === 1 ? '' : 's'}` : 'the Blessing of Valhalla can be used again'); }
      if (s.days !== undefined) { s.days--; if (s.days <= 0) { vanish(k, 'vanishes: its days are over'); } else out.push(`${g.name}: ${s.days} day${s.days === 1 ? '' : 's'} left`); }
    });
    if (out.length || !quiet) logMsg(`🌅 A day passes for ${who()}${out.length ? `: ${out.join('; ')}` : ''}.`);
    refresh();
  };
  G.partyDay = () => { P.members.forEach(m => asMember(m.id, () => G.day(true))); logMsg('🌅 **A day passes** for the party (supernatural gifts).'); };

  // ---------- hooks ----------
  // the Inventory redraw sets up a gift typed there, or takes back one deleted there
  wrap('renderInventory', function (o, a) { try { G.reconcile(); } catch (e) { console.error('Gifts.reconcile', e); } return o.apply(this, a); });
  // Wound Closure (Blessing or Periapt): a Death Saving Throw of 9 or lower becomes a 10
  if (window.FX && FX.adjustD20) {
    const adj = FX.adjustD20;
    FX.adjustD20 = function (kind, r, total, o) {
      const x = adj.apply(this, arguments);
      if (kind !== 'death') return x;
      const src = G.woundClosure(); if (!src) return x;
      const cur = x ? x.roll : r.roll; if (cur >= 10) return x;
      return { roll: 10, total: 10, note: [x && x.note, `${src}: ${cur} counts as 10`].filter(Boolean).join('; '), forceHit: false };
    };
  }
  // Hit Point Dice in a Short Rest: Vitality makes the die its maximum, Wound Closure doubles what it restores
  let resting = false;
  wrap('takeShortRest', function (o, a) { resting = true; const p = o.apply(this, a); if (p && p.then) p.then(() => { resting = false; }, () => { resting = false; }); else resting = false; return p; });
  wrap('healHP', function (o, a) {
    if (!resting) return o.apply(this, a);
    const vit = !!fxOf().vitality, wc = G.woundClosure(); if (!vit && !wc) return o.apply(this, a);
    let n = parseInt(a[0]) || 0; const notes = [];
    if (vit && typeof hitDieSize === 'function') { n = Math.max(0, hitDieSize() + abilMod('con')); notes.push(`Vitality: the die counts as ${hitDieSize()}`); }
    if (wc) { n *= 2; notes.push(`${wc}: doubled`); }
    queueMicrotask(() => { const el = document.getElementById('srRolls'); if (el && /<br>$/.test(el.innerHTML)) el.innerHTML = el.innerHTML.replace(/<br>$/, ` <i>(${esc(notes.join('; '))})</i><br>`); });
    return o.call(this, n);
  });
  // Feather Falling (Charm or Ring): a fall on the map deals no damage and leaves you standing
  if (window.Terrain && Terrain.fall && window.BattleMap && BattleMap._) {
    const fall = Terrain.fall;
    Terrain.fall = function (x, why) {
      let k = null; try { k = BattleMap._.keyOf(x); } catch (e) {}
      const m = k && !String(k).startsWith('e:') ? memberById(k) : null;
      const src = m ? G.featherFall(m.id === P.activeId ? S : memberData(m)) : '';
      const p = src ? (BattleMap.state().tokens || {})[k] : null;
      if (!p || !p.z) return fall.apply(this, arguments);
      const ft = p.z; Terrain.setHeight(k, 0);
      logMsg(`🪶 **${memberName(m)}** falls ${ft} ft${why ? ` (${why})` : ''} but drifts down at 60 feet a round (${src}): no falling damage, not Prone.`);
      if (typeof saveData === 'function') saveData();
      return 0;
    };
  }

  // ---------- the window ----------
  G.open = () => {
    G.reconcile();
    const st = state(), have = Object.keys(G.LIST).filter(k => G.has(k)), f = fxOf();
    const line = k => {
      const g = G.LIST[k], s = st[k] || {}, bits = [], btn = [];
      if (s.left !== undefined) bits.push(`${s.left} charge${s.left === 1 ? '' : 's'} left`);
      if (s.days !== undefined) bits.push(`${s.days} day${s.days === 1 ? '' : 's'} left`);
      if (s.cool) bits.push(`usable again in ${s.cool} day${s.cool === 1 ? '' : 's'}`);
      if (s.gain !== undefined && s.abil) bits.push(`${ABILITY_NAMES[s.abil]} +${s.gain}`);
      if (g.weapon) { const w = boundTo(k); if (w) bits.push(`on ${w.name}`); else { const ch = G.choices(k); btn.push(ch.length ? `<select id="gfW_${k}">${ch.map(w => `<option value="${esc(String(w.id))}">${esc(w.name)}</option>`).join('')}</select>${g.weapon === 'slayer' ? ` <select id="gfS_${k}"><option value="dragon">Dragon Slayer</option><option value="giant">Giant Slayer</option></select>` : ''} <button class="mini-btn" data-gf="bind:${k}">Choose weapon</button>` : '<span class="muted">no nonmagical weapon on the Weapons list</span>'); } }
      if (g.act) btn.push(`<button class="mini-btn" data-gf="use:${k}">Use (Magic action)</button>`);
      if (g.spells) Object.entries(g.spells).forEach(([n, c]) => btn.push(`<button class="mini-btn" data-gf="cast:${k}:${esc(n)}">Cast ${esc(n)}${c > 1 ? ` (${c} charges)` : ''}</button>`));
      btn.push(`<button class="mini-btn ghost" data-gf="rm:${k}">Remove</button>`);
      return `<div class="tracker-item" style="display:block"><strong>${esc(g.name)}</strong> <span class="tiny muted">${g.kind}${bits.length ? ' · ' + esc(bits.join(' · ')) : ''}</span><div class="tiny">${esc(g.text)}</div><div class="tiny" style="margin-top:3px">${btn.join(' ')}</div></div>`;
    };
    const free = Object.keys(G.LIST).filter(k => !G.has(k));
    openModal('🎁 Supernatural gifts', `
      <p class="tiny muted">A Blessing comes from a god, a Charm from a powerful spirit or mythic creature (DMG chapter 3). Neither is an object or needs Attunement. You decide, as the DM, when one is earned. No two of the same gift on one character.</p>
      ${have.length ? have.map(line).join('') : `<p class="tiny">${esc(who())} ${verbFor(who(), 'has')} no supernatural gift.</p>`}
      ${f.vitality ? '<p class="tiny">💗 Charm of Vitality: each Hit Point Die spent restores its maximum until the next day passes.</p>' : ''}
      ${free.length ? `<div class="tiny" style="margin-top:6px"><strong>Grant</strong> <select id="gfGrant">${free.map(k => `<option value="${k}">${esc(G.LIST[k].name)} (${G.LIST[k].kind})</option>`).join('')}</select> <button class="mini-btn" data-gf="grant">Grant to ${esc(who())}</button></div>` : ''}
      <div class="tiny" style="margin-top:6px"><button class="mini-btn" data-gf="day">🌅 A day passes (whole party)</button> <span class="muted">Counts down Feather Falling, the Slayer, Valhalla's wait and Vitality. Day's end in 🧭 Travel does too.</span></div>`);
    document.querySelectorAll('#modalContent [data-gf]').forEach(b => {
      b.onclick = () => {
        const [cmd, k, n] = b.dataset.gf.split(':');
        const w = k && $(`gfW_${k}`) ? $(`gfW_${k}`).value : null, sl = k && $(`gfS_${k}`) ? $(`gfS_${k}`).value : null, gk = $('gfGrant') ? $('gfGrant').value : null;
        closeModal();
        if (cmd === 'grant') G.grant(gk); else if (cmd === 'bind') G.bind(k, w, sl); else if (cmd === 'use') G.use(k); else if (cmd === 'cast') G.cast(k, n); else if (cmd === 'rm') G.remove(k); else if (cmd === 'day') G.partyDay();
      };
    });
  };
  G.extras = () => {
    const out = [{ id: 'fx:Gifts', name: 'Gifts', cost: 'free', own: true, icon: '🎁', text: 'Supernatural gifts: Blessings and Charms (DMG chapter 3). Grant, use, remove; a day passes.', run: G.open }];
    try {
      const st = state();
      Object.keys(G.LIST).filter(k => G.has(k)).forEach(k => {
        const g = G.LIST[k], s = st[k] || {};
        if (g.act && !(k === 'valhalla' && s.cool > 0)) out.push({ id: `fx:Gift ${k}`, name: g.name.replace(/^(Blessing|Charm) of (the )?/, ''), cost: 'action', own: true, spends: true, icon: '🎁', text: g.text, run: () => G.use(k) });
        if (g.spells) Object.entries(g.spells).forEach(([n, c]) => {
          if ((s.left || 0) < c) return;
          const sp = findSpell(n), cost = sp ? costOf(sp) : 'action';
          out.push({ id: `fx:Gift ${k} ${n}`, name: `Charm: ${n}`, cost: cost === 'long' || cost === 'reaction' ? 'free' : cost, own: true, spends: true, icon: '🎁', text: `${g.name}: cast ${n} with no spell slot and no components (${c} charge${c === 1 ? '' : 's'}; ${s.left} left).`, run: () => G.cast(k, n) });
        });
      });
    } catch (e) {}
    return out;
  };
})();
